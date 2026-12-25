// A build on paper: a driver whose "interface" is lines written over the page, with the answers taken from truth.json. It is
// how the judge's own tests are tested (self.js): right, every case passes; wrong in one way (FB_JUDGE_WRONG), the case
// that is about it fails. Nothing of how a real build should look or work is in it.
const fs = require('fs');
const path = require('path');
const C = require('./cases');
const { facts } = require('./facts');
const base = require('./driver');
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'truth.json'), 'utf8'));

const wrong = process.env.FB_JUDGE_WRONG || '';
const WORDS = { 'newly broken': 'New trouble', 'already broken': 'Was broken before', fixed: 'Repaired', unchanged: 'No change', "can't tell": 'Not sure', untested: 'Never tried' };
const ruleAsStored = ({ light, whileOn, seconds }) => ({ k: 'paper', a: light, b: whileOn, s: seconds });
const NAMES = { [C.LIGHT]: 'Den light', [C.VACATION]: 'Vacation', [C.ON]: 'Den light on' };

class Paper extends base.Driver {
  knows(x) { this.x = x; this.n = 0; }
  async lines(l) { await this.page.evaluate((t) => { let e = document.getElementById('paper'); if (!e) { e = document.createElement('div'); e.id = 'paper'; e.tabIndex = 0; e.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999;background:#fff;color:#000;font:12px sans-serif;max-width:100%'; document.body.append(e); } e.innerHTML = ''; for (const x of t) { const p = document.createElement('p'); p.textContent = x; e.append(p); } e.hidden = !t.length; }, l); }
  answer(to) {
    const { s, lacks, checks } = this.x, key = { ...s, edited: to };
    if (!checks.length && !this.history) return { overall: 'untested', says: 'Never tried on anything', rows: [] };
    if (this.history || lacks) {
      if (wrong === 'pass-unknown') return { overall: 'unchanged', says: 'No change', rows: [{ what: 'rule', outcome: 'unchanged', says: 'No change to the rule' }], unknown: [] };
      return { overall: "can't tell", says: 'Not sure about all of it', rows: [{ what: 'rule', outcome: "can't tell", says: 'The rule: Not sure' }], unknown: [{ entity: C.VACATION, says: 'Vacation isn\'t known' }], moved: [this.moved(s, to)] };
    }
    if (!truth[C.runKey(to, s)]) return { overall: 'unchanged', says: '', rows: [], moved: [this.moved(s, to)] };
    const f = facts(wrong === 'instant' && !s.seconds ? { ...key, seconds: 1 } : key, truth);
    if (wrong === 'final-only') f.rule = { outcome: 'unchanged', saved: null, edited: null };
    if (wrong === 'not-before' && f.rule.outcome === 'already broken') f.rule = { ...f.rule, outcome: 'newly broken', saved: null };
    if (wrong === 'late' && f.rule.edited) f.rule.edited = f.rule.edited.replace(/.$/, '1');
    const say = (w) => `${WORDS[w.outcome]}${w.edited ? ` from ${w.edited}` : ''}`;
    const out = { rows: [{ what: 'end', ...f.end, says: `At the end: ${say(f.end)}` }, { what: 'rule', ...f.rule, says: `The rule: ${say(f.rule)}` }],
      first: f.first && { at: f.first, automation: C.ON, entity: C.LIGHT, says: `First at ${f.first}: Den light on turns Den light on` }, moved: [this.moved(s, to)],
      on: { ...f.on, says: `On for ${f.on.saved.replace(':', ' h ')} min, then ${f.on.edited.replace(':', ' h ')} min` }, unknown: [] };
    if (wrong === 'silent') out.rows[1].says = 'The rule: something not on the page';
    if (wrong === 'timing-hidden') out.moved = [];
    if (wrong === 'hours' ) { out.on.edited = '14:59'; out.on.says = 'On for 14 h 30 min, then 14 h 59 min'; }
    return out;
  }
  moved(s, to) { return { automation: C.ON, from: s.saved, to, says: `The time went from ${s.saved} to ${to}` }; }
  async show(r) { this.r = r; await this.lines(r ? [r.says, ...r.rows.map((x) => x.says), r.first && r.first.says, ...(r.moved || []).map((x) => x.says), r.on && r.on.says, ...(r.unknown || []).map((x) => x.says)].filter((x) => x && !/not on the page/.test(x)) : []); }
  // (asks Home Assistant something first, so there is a while in which it runs)
  async start() {
    const mine = ++this.n, to = await this.time();
    if (this.keys && wrong !== 'mouse') await this.page.keyboard.press('Tab'); else if (this.keys) await this.page.mouse.click(5, 5);
    if (wrong === 'writes') await this.page.evaluate(() => document.querySelector('functions-board')._hass.callWS({ type: 'config/label_registry/create', name: 'Paper' + Math.random() }));
    this.running = this.page.evaluate(() => document.querySelector('functions-board')._hass.callWS({ type: 'functions_board/checks' })).then(() => { if (mine === this.n || wrong === 'stale') return this.show(this.answer(to)); }, () => {});
  }
  async compare() { await this.start(); await this.running; await this.home.settled(); }
  async compareHistory() { this.history = true; await this.compare(); }
  async setTime(to) {
    if (this.keys) { await this.board.$('.drawer input[type="time"]').first().focus(); await this.page.keyboard.type((to + 'AM').replace(':', '')); await this.home.settled(); } else await super.setTime(to);
    if (wrong !== 'stale') { this.n++; await this.show(null); }
  }
  async cancel() { if (wrong !== 'stale') this.n++; await this.show(null); }
  async closeEdit() { await this.cancel(); await super.closeEdit(); }
  async result() { return this.r || null; }
  async showFirst() { const at = this.r.first.at; this.back = this.r; await this.lines([`The sandbox at ${at}`]); return { at, says: `The sandbox at ${at}` }; }
  async backToEdit() { await this.show(this.back); if (wrong === 'draft-lost') await super.setTime('05:30'); }
  async checks(f) { await this.page.evaluate(async ([l, src]) => { const h = document.querySelector('functions-board')._hass, r = await h.callWS({ type: 'functions_board/checks', label: l }); await h.callWS({ type: 'functions_board/set_checks', label: l, checks: r.checks.map(new Function('c', src)) }); }, [this.home.labelOf.Den, f]); await this.home.settled(); }
  async addRule(check, r) { const stored = wrong === 'by-name' ? { ...ruleAsStored(r), a: NAMES[r.light] } : ruleAsStored(r); await this.checks(`if (c.name === ${JSON.stringify(check)}) c.expect.push(${JSON.stringify(stored)}); return c;`); }
  async renameCheck(check, to) { await this.checks(`if (c.name === ${JSON.stringify(check)}) { c.name = ${JSON.stringify(to)}; ${wrong === 'forgets' ? 'c.expect = c.expect.filter((e) => e.k === "state");' : ''} } return c;`); }
  async rules(check) {
    const names = (id) => { const s = this.home.states.get(id); return s ? s.attributes.friendly_name : id; };
    const c = (await this.home.conn.ask({ type: 'functions_board/checks', label: this.home.labelOf.Den })).checks.find((x) => x.name === check);
    const l = c.expect.filter((e) => e.k === 'paper').map((e) => ({ light: e.a, whileOn: e.b, seconds: e.s, says: `${names(e.a)} not while ${names(e.b)}, ${e.s} s` }));
    await this.lines(l.map((x) => x.says)); return l;
  }
}
module.exports = { LOOKS: base.LOOKS, WORDS, ruleAsStored, Driver: Paper };
