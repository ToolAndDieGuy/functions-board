// What the judge's tests stand on: a case's home on Home Assistant's own core, the board open on it, and the ways to look at
// what a build says and does that don't go through its driver.
const { test: base, suite } = require('../core/fixtures');
const { home: make } = require('../core/home');
const C = require('./cases');
const { Driver, WORDS, ruleAsStored } = require(process.env.FB_JUDGE_DRIVER || './driver');

const NAMES = { [C.LIGHT]: 'Den light', [C.VACATION]: 'Vacation', [C.ON]: 'Den light on', [C.OFF]: 'Den light off', [C.GUARD]: 'Den vacation guard' };
// (lacks: 'home': nothing there has Vacation, though the automation names it)
const homeOf = (s, { lacks } = {}) => make({
  automations: { ...C.automations(s.saved, s.guard, s.more) },
  helpers: lacks === 'home' ? {} : { [C.VACATION]: { name: 'Vacation', initial: s.day.vacation === 'on' } },
  entities: { [C.LIGHT]: { state: 'off', name: 'Den light' } },
  functions: { Den: [C.ON, C.OFF, ...(s.guard ? [C.GUARD] : []), ...Object.values(s.more || {}).map((a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_')), ...(lacks === 'home' ? [] : [C.VACATION]), C.LIGHT] },
});
const RULE = (s) => ruleAsStored({ light: C.LIGHT, whileOn: C.VACATION, seconds: s.seconds });
// the case's saved check: as the sandbox would have kept it, with the rule in the build's own form
const checkOf = (s, { lacks, name = 'Evening', id = 'evening', rule = true } = {}) => ({
  id, name, at: C.startedAt, items: [C.ON, C.OFF, ...(s.guard ? [C.GUARD] : []), ...Object.values(s.more || {}).map((a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_'))],
  start: { [C.LIGHT]: { state: 'off', attributes: { friendly_name: 'Den light' } }, ...(lacks ? {} : { [C.VACATION]: { state: s.day.vacation, attributes: { friendly_name: 'Vacation' } } }) },
  steps: C.steps(s.day), answers: [], expect: [{ k: 'state', id: C.LIGHT, state: 'off' }, ...(rule ? [RULE(s)] : [])],
});

// everything a person can read on the page now, shadow roots and what is in its boxes to type in included
const words = (page) => page.evaluate(() => {
  const out = [], seen = (e) => { const r = e.getClientRects(); return r.length && getComputedStyle(e).visibility !== 'hidden'; };
  const go = (root) => { for (const e of root.children) if (e.innerText) out.push(e.innerText); for (const e of root.querySelectorAll('*')) { if (e.shadowRoot && seen(e)) go(e.shadowRoot); if (e.matches('input,select,textarea') && seen(e)) out.push(e.value); } };
  go(document.body);
  return out.join('\n').replace(/\s+/g, ' ');
});
const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// does a text say this time ('05:10', '5:10 AM', '05:10:00'), this length ('14:30': '14 h 30 min', '14.5 hours')?
const saysTime = (t, hm) => { const [h, m] = hm.split(':').map(Number), p = h % 12 || 12; return new RegExp(`(^|[^\\d:])0?${h}:${String(m).padStart(2, '0')}(:00)?(?!\\d|:\\d)`).test(t) && (h < 12 || !new RegExp(`(^|[^\\d:])0?${h}:${String(m).padStart(2, '0')}(:00)?\\s*[ap]\\.?m`, 'i').test(t)) || new RegExp(`(^|[^\\d:])0?${p}:${String(m).padStart(2, '0')}(:00)?\\s*${h < 12 ? 'a' : 'p'}\\.?m`, 'i').test(t); };
const saysSpan = (t, hm) => { const [h, m] = hm.split(':').map(Number), H = `(^|[^\\d.:])${h}\\s*h(ours?|rs?)?`; return new RegExp(m ? `${H},?\\s*(and\\s*)?${m}\\s*m|(^|[^\\d:])0?${h}:${String(m).padStart(2, '0')}(?![\\d])|(^|[^\\d.])${h + m / 60}\\s*h` : `${H}(?!\\w|,?\\s*(and\\s*)?[1-9]\\d*\\s*m)|(^|[^\\d:])0?${h}:00(?![\\d])`, 'i').test(t) || (!h && new RegExp(`(^|[^\\d.:h])\\s*${m}\\s*m(in|\\b)`, 'i').test(t)) || (!h && !m && /never|not on|0\s*(s|min)/i.test(t)); };

// what the page asked Home Assistant to change since `from` (a count of its calls)
const WRITES = /(^|[/_])(set|create|update|delete|remove|save|over|add|restore|apply|pause|resume|switch|park|unpark|reorder|rename|take|put|move|on|off|make|fire|clear|dismiss|submit)([/_]|$)/;
const wrote = (home, from) => home.calls.slice(from).filter((c) => c.kind === 'svc' || (c.kind === 'api' && String(c.method).toUpperCase() !== 'GET') || ((c.kind === 'ws' || c.kind === 'sub') && WRITES.test(c.type || ''))).map((c) => c.type || `${c.method || c.domain} ${c.path || c.service}`);

// every answer of Home Assistant's kept back until go(): for what a person does while a comparison runs (home.settled() works
// meanwhile: what is kept back isn't waited for, as with home.slow)
function holdAnswers(home) {
  const was = home._handle; let go; const until = new Promise((r) => { go = r; });
  home._handle = async (page, req) => { if (req.kind === 'view') return was.call(home, page, req); home.held++; home.inflight++; await until; home.held--; home.inflight--; return was.call(home, page, req); };
  return async () => { delete home._handle; go(); await new Promise((r) => setTimeout(r, 20)); await home.settled(); };
}
// recorded history, as Home Assistant's recorder answers it. day(from, to) → { entity: [[ms, state], …] } in that period; a
// row in force at its start is at its start
function record(home, day) {
  const ws = home.ws;
  home.config = { ...home.config, components: [...new Set([...home.config.components, 'recorder', 'history'])] };
  home.ws = (m) => {
    if (m.type !== 'history/history_during_period') return ws.call(home, m);
    const from = Date.parse(m.start_time), to = m.end_time ? Date.parse(m.end_time) : Date.now(), all = day(from, to), out = {};
    for (const id of m.entity_ids || Object.keys(all)) if (all[id]) out[id] = all[id].map(([at, s], i) => ({ s, ...(m.no_attributes ? {} : { a: { friendly_name: NAMES[id] || id } }), lu: at / 1000, ...(i ? {} : { lc: at / 1000 }) }));
    return Promise.resolve(out);
  };
}

// the function open by its address, the board up and still
async function openAt(home, page) {
  await page.goto('http://fake.ha/functions/' + home.labelOf.Den);
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return window.__fbReady === true && !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await home.settled();
}
const test = base.extend({
  // stage(scenario, how) → the case's home, the board open on its function, and the driver
  stage: async ({ start }, use) => {
    await use(async (s, { lacks, checks, before, keys, ...opts } = {}) => {
      const { home, page } = await start(homeOf(s, { lacks: lacks === 'both' ? 'home' : null }), opts);
      if (before) before(home);
      const list = checks || [checkOf(s, { lacks })];
      if (list.length) await home.conn.ask({ type: 'functions_board/set_checks', label: home.labelOf.Den, checks: list });
      await openAt(home, page);
      const d = new Driver({ home, page, keys });
      if (d.knows) d.knows({ s, lacks, checks: list });
      return { home, page, d };
    });
  },
});
const storedChecks = (home) => home.conn.ask({ type: 'functions_board/checks', label: home.labelOf.Den }).then((r) => r.checks);
module.exports = { test, suite, openAt, C, NAMES, WORDS, RULE, homeOf, checkOf, words, flat, saysTime, saysSpan, wrote, holdAnswers, record, storedChecks };
