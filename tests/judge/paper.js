// A build on paper: a driver whose "interface" is lines written over the page, with the answers taken from Home Assistant's
// record. It is how the judge's own tests are tested (self.js): right, every case passes; wrong in one way (FB_JUDGE_WRONG),
// the check that is about it fails. Nothing of how a real build should look or work is in it.
const C = require('./cases');
const { facts, actor, runFacts, truth } = require('./facts');
const base = require('./driver');

const wrong = process.env.FB_JUDGE_WRONG || '', is = (x) => wrong === x;
const WORDS = { 'newly broken': 'New trouble', 'already broken': 'Was broken before', fixed: 'Repaired', unchanged: 'No change', "can't tell": 'Not sure', untested: is('same-words') ? 'Not sure' : 'Never tried' };
const LABELS = { saved: 'Before', edited: 'After' };
const ruleAsStored = ({ light, whileOn, seconds }) => ({ k: 'paper', a: light, b: whileOn, s: seconds });
const NAMES = { [C.LIGHT]: 'Den light', [C.VACATION]: 'Vacation', [C.ON]: 'Den light on', [C.OFF]: 'Den light off' };
const len = (x) => `${x.split(':')[0]} h ${x.split(':')[1]} min`;
// the case a saved check is of, by what is in it
const like = (c) => [c.items.length, (c.start[C.VACATION] || { state: 'off' }).state, JSON.stringify(c.steps)].join(' ');
const CASES = new Map([...C.SEALED, ...C.SCENARIOS].map((s) => [like({ items: [1, 2, ...(s.guard ? [3] : []), ...Object.keys(s.more || {})], start: { [C.VACATION]: { state: s.day.vacation } }, steps: C.steps(s.day) }), s]));

class Paper extends base.Driver {
  knows(x) { this.x = x; this.n = 0; }
  ask(m) { return this.page.evaluate((q) => document.querySelector('functions-board')._hass.callWS(q), m); }
  stored() { return this.ask({ type: 'functions_board/checks', label: this.home.labelOf.Den }).then((r) => r.checks); }
  async lines(l) { await this.page.evaluate(([t, wide]) => { let e = document.getElementById('paper'); if (!e) { e = document.createElement('div'); e.id = 'paper'; e.tabIndex = 0; e.style.cssText = (wide ? 'position:absolute;width:900px;' : 'position:fixed;max-width:100%;') + 'left:0;bottom:0;z-index:99999;background:#fff;color:#000;font:12px sans-serif'; document.body.append(e); } e.innerHTML = ''; for (const x of t) { const p = document.createElement('p'); p.textContent = x; e.append(p); } e.hidden = !t.length; }, [l, is('wide')]); }

  // ---- the answers
  facts(k, to, n) {
    const s = { ...k, saved: this.x.s.saved, edited: to, seconds: is('one-second') && n ? 1 : is('instant') && !n ? 1 : n };
    if (!truth[C.runKey(to, s)] || !truth[C.runKey(s.saved, s)]) return null;
    const f = { ...facts(s, truth), by: actor(s, truth) };
    if (is('sum') || is('closed-only')) for (const v of ['saved', 'edited']) { const r = truth[C.runKey(v === 'saved' ? s.saved : to, s)]; f.rule[v] = is('sum') ? runFacts(r, s.day.vacation, n / 2).broken : f.rule[v] === '20:03' ? null : f.rule[v]; f.rule.outcome = f.rule.saved ? 'already broken' : f.rule.edited ? 'newly broken' : 'unchanged'; }
    return f;
  }
  one(c, to, name) {
    const k = CASES.get(like(c)), rule = c.expect.find((e) => e.k === 'paper'), lacks = !c.start[C.VACATION], own = name ? { check: name } : {}, on = name && !is('unnamed') ? name + ', ' : '';
    if (lacks && !is('pass-unknown')) return { rows: [{ ...own, what: 'rule', outcome: "can't tell", says: `${on}the rule: ${is('silent-unknown') ? 'hm' : 'Not sure'}` }], unknown: is('unknown-what') ? [] : [{ entity: C.VACATION, says: is('silent-unknown') ? 'Something isn\'t known' : 'Vacation isn\'t known' }] };
    if (lacks) return { rows: [{ ...own, what: 'rule', outcome: 'unchanged', says: `${on}the rule: No change` }] };
    const f = this.facts(k, to, rule ? rule.s : 5); if (!f) return { rows: [] };
    if (is('final-only')) f.rule = { outcome: 'unchanged', saved: null, edited: null };
    if (is('not-before') && f.rule.outcome === 'already broken') f.rule = { ...f.rule, outcome: 'newly broken', saved: null };
    if (is('late') && f.rule.edited) f.rule.edited = f.rule.edited.replace(/.$/, '1');
    if (is('end-ok')) f.end = { outcome: 'unchanged', saved: null, edited: null };
    if (is('end-early') && f.end.edited) f.end = { ...f.end, edited: '20:00' };
    if (is('actor') && f.by) f.by = C.OFF;
    const say = (w) => `${is('mute') ? 'hm' : WORDS[w.outcome]}${w.edited ? ` from ${w.edited}${is('pm') ? ' PM' : ''}` : ''}`;
    const out = { rows: [{ ...own, what: 'end', ...f.end, says: `${on}at the end: ${say(f.end)}` }, ...(rule ? [{ ...own, what: 'rule', ...f.rule, says: `${on}the rule: ${say(f.rule)}` }] : [])],
      first: f.first && this.first(f.first, f.by), on: { ...f.on, says: `On for ${len(f.on.saved)}, then ${len(f.on.edited)}` } };
    if (is('hours')) { out.on.edited = '14:59'; }
    if (is('hours-said')) out.on.says = `After ${len(f.on.saved)}, before ${len(f.on.edited)}`;
    if (is('invents') && !out.first) out.first = this.first('05:00', C.ON);
    if (is('says-unknown')) out.unknown = [{ entity: C.VACATION, says: 'Vacation isn\'t known' }];
    return out;
  }
  first(at, by) { return { at, automation: by, entity: C.LIGHT, says: is('short-name') ? `First at ${at}: Den light on` : `First at ${at}: ${NAMES[by]} turns Den light` }; }
  moved(to) { const a = this.x.s.saved, [x, y] = is('swapped') ? [to, a] : [a, to]; return is('timing-hidden') ? [] : [{ automation: C.ON, from: a, to, says: `Before ${x}, after ${y}` }]; }
  whole(r) {
    const l = r.rows.map((x) => x.outcome), o = ['newly broken', "can't tell", 'already broken', 'fixed', 'unchanged'].find((x) => l.includes(x));
    if (o) r.overall = is('all-clear') ? 'unchanged' : o; if (r.overall) r.says = `In all: ${is('whole-mute') ? 'hm' : WORDS[r.overall]}`; return r;
  }
  async answer(to) {
    if (is('nothing')) return null;
    const list = await this.stored();
    if (this.history) return this.fromHistory(to);
    if (!list.length) return is('untested-passes') ? { overall: 'unchanged', says: 'No change', rows: [] } : { overall: 'untested', says: is('whole-mute') ? 'hm' : 'Never tried on anything', rows: [] };
    const all = list.map((c) => this.one(c, to, list.length > 1 && !is('merged') ? c.name : null));
    const r = { rows: all.flatMap((x) => x.rows), unknown: all.flatMap((x) => x.unknown || []), first: (all.find((x) => x.first) || {}).first || null, on: list.length > 1 ? null : all[0].on, moved: this.moved(to) };
    return is('chatty') ? { ...this.whole(r), on: { ...r.on, saved: `14:3${this.n}` } } : this.whole(r);
  }
  // yesterday from 04:00 until now, read from the recorder
  async fromHistory(to) {
    const from = new Date(Date.now() - 30 * 36e5), until = new Date();
    const got = is('history-lazy') ? {} : await this.ask({ type: 'history/history_during_period', start_time: from.toISOString(), end_time: until.toISOString(), entity_ids: [C.LIGHT, C.VACATION], minimal_response: true, no_attributes: true });
    const v = (got[C.VACATION] || [])[0], late = v ? v.lu * 1000 > from.getTime() + 1000 : !is('history-lazy');
    if ((late && !is('pass-unknown')) || is('history-never')) {
      const hm = v && new Date(v.lu * 1000).toLocaleTimeString('en-GB', { timeZone: C.ZONE, hour: '2-digit', minute: '2-digit' });
      if (is('history-untested')) return { overall: 'untested', says: 'Never tried', rows: [], unknown: [] };
      return this.whole({ rows: [{ what: 'other', outcome: "can't tell", says: 'Yesterday: Not sure' }], unknown: is('unknown-what') ? [] : [{ entity: C.VACATION, until: is('no-until') ? undefined : hm, says: is('silent-unknown') ? 'Something isn\'t known' : `Vacation isn't known until ${hm}` }], moved: this.moved(to) });
    }
    return this.whole({ rows: [{ what: 'other', outcome: 'unchanged', says: 'Yesterday: No change' }], first: this.first('05:00', is('actor') ? C.OFF : C.ON), unknown: is('says-unknown') ? [{ entity: C.VACATION, says: 'Vacation isn\'t known' }] : [], moved: this.moved(to) });
  }
  async show(r) { this.r = r; await this.lines(r && !is('silent') ? [r.says, ...r.rows.map((x) => x.says), r.first && r.first.says, ...(r.moved || []).map((x) => x.says), r.on && r.on.says, ...(r.unknown || []).map((x) => x.says)].filter(Boolean) : []); }

  // ---- what a person does (it asks Home Assistant something first, so there is a while in which it runs)
  async start() {
    const mine = ++this.n, to = await this.time();
    if (this.keys && !is('mouse')) await this.page.keyboard.press('Tab'); else if (this.keys) await this.page.mouse.click(5, 5);
    if (is('writes')) await this.ask({ type: 'config/label_registry/create', name: 'Paper' + Math.random() });
    if (is('keeps')) await this.ask({ type: 'functions_board/snapshot_take', reason: 'named', name: 'Paper' + mine });
    if (is('unheard')) await this.ask({ type: 'input_boolean/list' });
    this.running = (async () => { const r = await this.answer(to); if (mine === this.n || is('stale')) await this.show(r); })().catch(() => {});
  }
  async compare() { await this.start(); await this.running; await this.home.settled(); }
  async compareHistory() { this.history = true; await this.compare(); }
  async setTime(to, nth = 0) {
    if (this.keys) { await this.board.$('.drawer input[type="time"]').nth(nth).focus(); await this.page.keyboard.type((to + 'AM').replace(':', '')); await this.home.settled(); } else await super.setTime(to, nth);
    if (!is('stale')) { this.n++; await this.show(null); }
  }
  async time(nth = 0) { return is('forgets-draft') && this.n > 1 ? '05:31' : super.time(nth); }
  async cancel() { if (!is('stale')) this.n++; await this.show(null); }
  async closeEdit() { await this.cancel(); await super.closeEdit(); if (is('undo')) await this.board.renameFunction('Paper'); }
  async save() { if (!is('save')) await super.save(); }
  async result() { return this.r || null; }
  async showFirst() { if (!this.r || !this.r.first) return null; const at = is('sandbox-late') ? '05:10' : this.r.first.at; this.back = this.r; const says = `The sandbox at ${at}${is('sandbox-mute') ? '' : ', Den light on'}`; await this.lines(is('silent') ? [] : [is('sandbox-mute') ? 'The sandbox' : says]); return { at, says: is('sandbox-mute') ? 'The sandbox' : says }; }
  async backToEdit() { await this.show(this.back); if (is('draft-lost')) { await super.setTime('05:30'); if (await this.time(1)) await super.setTime('21:00', 1); } }
  async checks(f) { await this.page.evaluate(async ([l, src]) => { const h = document.querySelector('functions-board')._hass, r = await h.callWS({ type: 'functions_board/checks', label: l }); await h.callWS({ type: 'functions_board/set_checks', label: l, checks: r.checks.map(new Function('c', src)) }); }, [this.home.labelOf.Den, f]); await this.home.settled(); }
  async addRule(check, r) { const stored = { ...ruleAsStored({ ...r, seconds: is('default') ? 10 : 5 }), ...(is('by-name') ? { a: NAMES[r.light] } : {}) }; await this.checks(`if (c.name === ${JSON.stringify(check)}) c.expect.push(${JSON.stringify(stored)}); return c;`); }
  async editRule(check, { seconds }) { if (!is('edit-ignored')) await this.checks(`if (c.name === ${JSON.stringify(check)}) c.expect.forEach((e) => { if (e.k === 'paper') e.s = ${seconds}; }); return c;`); }
  async renameCheck(check, to) { await this.checks(`if (c.name === ${JSON.stringify(check)}) { c.name = ${JSON.stringify(to)}; ${is('forgets') ? 'c.expect = c.expect.filter((e) => e.k === "state");' : ''} } return c;`); }
  async rules(check) {
    const names = (id) => { const s = this.home.states.get(id); return s && !is('old-name') ? s.attributes.friendly_name : NAMES[id] || id; };
    const l = (await this.stored()).find((x) => x.name === check).expect.filter((e) => e.k === 'paper').map((e) => ({ light: e.a, whileOn: e.b, seconds: e.s, says: `${names(e.a)} not while ${names(e.b)}, ${e.s} s` }));
    await this.lines(l.map((x) => x.says)); return l;
  }
}
module.exports = { LOOKS: base.LOOKS, WORDS, LABELS, NEW_READS: [], ruleAsStored, Driver: Paper };
