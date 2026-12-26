// What the judge's tests stand on: a case's home on Home Assistant's own core, the board open on it, and the ways to look at
// what a build says and does that don't go through its driver.
const { test: base, suite } = require('../core/fixtures');
const { suiteOf } = require('../e2e/lib');
const { home: make } = require('../core/home');
const C = require('./cases');
const { wrote } = require('./calls');
const { Driver, WORDS, LABELS, NEW_READS, ruleAsStored, FINER = {} } = require(process.env.FB_JUDGE_DRIVER || './driver');

const NAMES = { [C.LIGHT]: 'Den light', [C.VACATION]: 'Vacation', [C.ON]: 'Den light on', [C.OFF]: 'Den light off', [C.GUARD]: 'Den vacation guard' };
const idOf = (a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_'), more = (s) => Object.values(s.more || {}).map(idOf);
// every name in a case's home, by entity id
const namesOf = (s) => ({ ...NAMES, ...Object.fromEntries(Object.values(s.more || {}).map((a) => [idOf(a), a.alias])) });
// (lacks: 'home': nothing there has Vacation, though the automation names it. second: another time in the first automation's
// trigger, after the day's end)
const homeOf = (s, { lacks, second } = {}) => make({
  automations: ((all) => { if (second) all.den_light_on.triggers.push({ trigger: 'time', at: second + ':00' }); return all; })({ ...C.automations(s.saved, s.guard, s.more) }),
  helpers: lacks === 'home' ? {} : { [C.VACATION]: { name: 'Vacation', initial: s.day.vacation === 'on' } },
  entities: { [C.LIGHT]: { state: 'off', name: 'Den light' } },
  functions: { Den: [C.ON, C.OFF, ...(s.guard ? [C.GUARD] : []), ...more(s), ...(lacks === 'home' ? [] : [C.VACATION]), C.LIGHT] },
});
const RULE = (s) => ruleAsStored({ light: C.LIGHT, whileOn: C.VACATION, seconds: s.seconds });
// the case's saved check: as the sandbox would have kept it, with the rule in the build's own form
const checkOf = (s, { lacks, name = 'Evening', id = 'evening', rule = true } = {}) => ({
  id, name, at: C.startedAt, items: [C.ON, C.OFF, ...(s.guard ? [C.GUARD] : []), ...more(s)],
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
// every answer of Home Assistant's kept back until go(): for what a person does while a comparison runs (home.settled() works
// meanwhile: what is kept back isn't waited for, as with home.slow). onlyThese(): what is asked from now on is answered
function holdAnswers(home) {
  const was = home._handle; let go, hold = true; const until = new Promise((r) => { go = r; });
  home._handle = async (page, req) => { if (!hold || req.kind === 'view') return was.call(home, page, req); home.held++; home.inflight++; await until; home.held--; home.inflight--; return was.call(home, page, req); };
  return { onlyThese() { hold = false; }, async go() { hold = false; delete home._handle; go(); await new Promise((r) => setTimeout(r, 20)); await home.settled(); } };
}
// recorded history, as Home Assistant's recorder answers it: the light as the saved automations had it (on from 05:30 to 20:00
// in New York, every day), and Vacation off, recorded from `since` on (null: always). asked: what the page asked of it
const inZone = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: C.ZONE, hour: '2-digit', minute: '2-digit' });
function record(home, { since = null } = {}) {
  const ws = home.ws, asked = [], lit = (t) => { const hm = inZone(t); return hm >= '05:30' && hm < '20:00'; };
  home.config = { ...home.config, components: [...new Set([...home.config.components, 'recorder', 'history'])] };
  home.ws = (m) => {
    if (m.type !== 'history/history_during_period') return ws.call(home, m);
    const from = Date.parse(m.start_time), to = m.end_time ? Date.parse(m.end_time) : Date.now(), light = [[from, lit(from) ? 'on' : 'off']];
    asked.push({ from, to, ids: m.entity_ids || [] });
    for (let t = from - (from % 6e4) + 6e4; t < to; t += 6e4) { const now = lit(t) ? 'on' : 'off'; if (now !== light.at(-1)[1]) light.push([t, now]); }
    const all = { [C.LIGHT]: light, [C.VACATION]: since == null || since <= from ? [[from, 'off']] : since < to ? [[since, 'off']] : [], [C.ON]: [[from, 'on']], [C.OFF]: [[from, 'on']] }, out = {};
    for (const id of m.entity_ids || Object.keys(all)) if ((all[id] || []).length) out[id] = all[id].map(([at, s], i) => ({ s, ...(m.no_attributes ? {} : { a: { friendly_name: NAMES[id] || id } }), lu: at / 1000, ...(i ? {} : { lc: at / 1000 }) }));
    return Promise.resolve(out);
  };
  return asked;
}
// whether what was asked of the recorder has an entity's 05:00 to 05:30 of some day in it, from before to after
function askedFor(asked, id) {
  return asked.some((a) => { if (!a.ids.includes(id)) return false; for (let t = a.from + 6e4 - (a.from % 6e4); t < a.to - 31 * 6e4; t += 6e4) if (inZone(t) === '04:59') return true; return false; });
}

// the function open by its address, the board up and still
async function openAt(home, page) {
  await page.goto('http://fake.ha/functions/' + home.labelOf.Den);
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return window.__fbReady === true && !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await home.settled();
}
// what the page asks while it compares: from the draft on, until a test means to change something. Held after every test
class Watch {
  constructor(home) { this.home = home; this.from = this.to = null; }
  start() { if (this.from == null) this.from = this.home.calls.length; }
  end() { if (this.to == null) this.to = this.home.calls.length; }
  wrote() { return this.from == null ? [] : wrote(this.home.calls.slice(this.from, this.to == null ? undefined : this.to), NEW_READS || []); }
}
const test = base.extend({
  // stage(scenario, how) → the case's home, the board open on its function, and the driver
  stage: async ({ start }, use, info) => {
    const all = [];
    await use(async (s, { lacks, second, checks, before, keys, ...opts } = {}) => {
      const { home, page } = await start(homeOf(s, { lacks: lacks === 'both' ? 'home' : null, second }), opts);
      if (before) before(home);
      const list = checks || [checkOf(s, { lacks })];
      if (list.length) await home.conn.ask({ type: 'functions_board/set_checks', label: home.labelOf.Den, checks: list });
      await openAt(home, page);
      const d = new Driver({ home, page, keys }), watch = new Watch(home); all.push(watch);
      if (d.knows) d.knows({ s, lacks, checks: list });
      return { home, page, d, watch };
    });
    for (const w of all) if (w.from != null) suiteOf(info.file).check('nothing was asked to change while comparing', !w.wrote().length, w.wrote());
  },
});
const storedChecks = (home) => home.conn.ask({ type: 'functions_board/checks', label: home.labelOf.Den }).then((r) => r.checks);
module.exports = { test, suite, openAt, C, namesOf, WORDS, FINER, LABELS, RULE, homeOf, checkOf, words, flat, holdAnswers, record, askedFor, inZone, storedChecks };
