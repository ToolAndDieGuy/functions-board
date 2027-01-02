// The sandbox: the way to the bench (0.39.0b16): Home Assistant's own core, run by the integration in a process of its own (bench/). A service,
// one for the board, asked by everyone who simulates: the open sandbox, saved checks, Compare, Explore, a shake, a template tried.
//
// A scenario is a set of configs on a home, and the steps done to it: played again it is the same, line for line. So nothing is kept there
// that couldn't be made again, and whoever asks says all of it:
//   set    the configs, the clock, and every state the configs name or that isn't as the home has it now. Sent once, then named by its key
//   home   the rest of the home (its registries, its services, the states nobody named), put together by the integration and kept for as
//          long as one set after another is of the same home. What changed since is told with each set; that its settings, its areas,
//          devices, labels or services are others the integration sees for itself (host.py)
//   past   what led up to it, which no state says (a trigger that was counting, a run in the middle, what a sensor was before): told back with the
//          answer. The integration looks it up by itself, of each state that is one of the home's own as Home Assistant has it (live). One somebody
//          made up, or that was kept with a check, isn't one of those, whatever it looks like: only what this has seen to be the home's is (mine)
//   steps  or a plan (scenario.py follows it), the answers the person gave, and how much of the log is here already
// What is asked in one turn of the page goes in one message, so scenarios played side by side share a round trip.
import { ENTITY_RE, canon } from '../constants.js';
import { T } from '../i18n.js';

// (0.39.0b16) a message of more than 4 MB ends the page's connection to Home Assistant, whatever it was for: what is asked is told in messages well
// under it, and one scenario that is more by itself isn't sent
const HOME_MS = 300000, HOME_MOVED = 400, BATCH = 64, BYTES = 1300000, MOST = 3900000; // (a character is 3 bytes at most)
const sizeOf = (x) => { const s = JSON.stringify(x); return s.length * 3 > MOST ? new TextEncoder().encode(s).length : s.length; };
export const benchId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

// (0.39.3) a recorded change is all that a thing was then, so a day of a thermostat says its list of modes a thousand times. Each says what of it is another than in the one
// before it (attrs, and less: what is gone), with like: 1; the bench puts it together again (child.py whole_steps). A day is a tenth of what it was, each time it is played
export function packed(what) {
  if (!what.steps) return what;
  const last = new Map();
  return Object.assign({}, what, { steps: what.steps.map((s) => {
    if (s.do !== 'set' || !s.whole || !s.recorded) return s;
    const was = last.get(s.id), now = s.attrs || {};
    last.set(s.id, now);
    if (!was) return s;
    const less = Object.keys(was).filter((k) => !(k in now)), out = Object.assign({}, s, { attrs: Object.fromEntries(Object.entries(now).filter(([k, v]) => !(k in was) || (was[k] !== v && canon(was[k]) !== canon(v)))), like: 1 });
    if (less.length) out.less = less;
    return out;
  }) });
}

export class Bench {
  // o: { ask({ home, sets, plays }) → Promise<{ plays: [what each came to], past: { a set: what led up to it } }>, states() → the home's states as the page has them }
  constructor(o) { this.o = o; this.sets = new WeakMap(); this.sent = new Set(); this.home = null; this.wait = []; this.asked = 0; this.called = new WeakMap(); this.mine = new WeakSet(); }
  // the home as it is now, for whoever starts a scenario from it, and changes some of it first
  states() { const out = Object.assign({}, this.o.states()); for (const k in out) this.mine.add(out[k]); return out; }
  _home() {
    const live = this.o.states ? this.o.states() : {}, now = Date.now(), h = this.home;
    let moved = 0;
    if (h && h.base !== live) for (const k in live) if (live[k] !== h.base[k]) moved++;
    if (!h || now - h.at > HOME_MS || moved > HOME_MOVED) this.home = { key: benchId(), base: live, at: now };
    return this.home;
  }
  // configs on a home, as they are sent. of: whoever they are of (one object for one set). make() → { items, now, states, … }
  set(of, make) {
    let s = this.sets.get(of);
    if (!s) {
      const home = this._home(), play = make(), states = play.states || {}, base = home.base, out = {}, live = this.o.states ? this.o.states() : {};
      // (a check says what it starts from: what it doesn't is told as the home has it, and nothing is looked up for it)
      const told = (k) => (states[k] && !play.own && (this.mine.has(states[k]) || states[k] === base[k] || states[k] === live[k]) ? Object.assign({}, states[k], { live: true }) : states[k]);
      const names = new Set(JSON.stringify([play.items, play.scripts, play.derived, play.scenes]).match(ENTITY_RE) || []);
      for (const k in states) if (states[k] !== base[k] || names.has(k)) out[k] = told(k);
      for (const k in base) if (!states[k]) out[k] = null;
      s = { key: benchId(), home: home.key, base, play: Object.assign({}, play, { states: out }) };
      this.sets.set(of, s);
    }
    return s;
  }
  // one scenario: { steps | plan, answers, sid, have } on a set → what came of it. What couldn't be done there is thrown, in Home Assistant's words
  play(set, what) { return new Promise((res, rej) => { this.wait.push({ set, what: packed(what), res, rej }); if (this.wait.length === 1) Promise.resolve().then(() => this._turn()).then(() => this._send()); }); }
  // (all that is made up in one turn: a microtask or two later than the first of it)
  async _turn() { for (let i = 0; i < 12; i++) await null; }
  _send() {
    const all = this.wait;
    this.wait = [];
    this._parts(all, false).forEach((part) => this._ask(part, false));
  }
  // what goes in one message each: so many scenarios at most, and so much, with the sets that have to be told along with them
  _parts(all, again) {
    const parts = [];
    let part = null, bytes = 0, told = null;
    all.forEach((x) => {
      const { set } = x, steps = sizeOf(x.what), known = !again && this.sent.has(set.key);
      if (set.bytes == null) set.bytes = sizeOf(set.play);
      if (steps + set.bytes > MOST) { x.rej(new Error(T('sbx_bench_big', { n: ((steps + set.bytes) / 1e6).toFixed(1) }))); return; }
      const more = () => steps + (known || told.has(set.key) ? 0 : set.bytes);
      if (!part || part.length === BATCH || bytes + more() > BYTES) { parts.push(part = []); bytes = 0; told = new Set(); }
      bytes += more(); told.add(set.key); part.push(x);
    });
    return parts;
  }
  // what a scenario went by that wasn't sent with it, as the home had it there: where the page has it otherwise (it changed in between, and
  // one of the two hasn't heard of it yet) the page's is sent, and all of it is played again. An answer is of what the page says it is of
  _other(set, found) {
    const ms = (s) => Date.parse(s.last_updated || s.last_changed) || 0;
    let n = 0;
    Object.entries(found || {}).forEach(([id, was]) => {
      const has = set.base[id] || null;
      if (id in set.play.states || (!has && !was) || (has && was && has.state === was[0] && Math.abs(ms(has) - was[1]) <= 1)) return;
      set.play.states[id] = has && !set.play.own ? Object.assign({}, has, { live: true }) : has; n++;
    });
    if (n) { set.key = benchId(); set.bytes = null; }
    return n > 0;
  }
  async _ask(list, again) {
    const by = new Map();
    list.forEach((x) => { if (!by.has(x.set.home)) by.set(x.set.home, []); by.get(x.set.home).push(x); });
    for (const [home, xs] of by) {
      const sets = {};
      xs.forEach(({ set }) => { if (again || !this.sent.has(set.key)) sets[set.key] = set.play; });
      this.asked++;
      let got;
      try { got = await this.o.ask({ home, sets, plays: xs.map((x) => Object.assign({ set: x.set.key }, x.what)) }); } catch (e) { xs.forEach((x) => x.rej(e)); continue; }
      Object.keys(sets).forEach((k) => this.sent.add(k));
      // (it goes with the set from here on: one that has to be told again starts from the same)
      xs.forEach(({ set }) => { const past = (got.past || {})[set.key]; if (past) set.play.past = past; });
      const lost = [];
      xs.forEach((x, i) => {
        const r = got.plays[i] || { error: 'no answer' };
        if (r.gone && !again) lost.push(x); else if (r.gone || r.error) x.rej(new Error(r.error || 'gone')); else if (this._other(x.set, r.found)) this.play(x.set, Object.assign({}, x.what, { have: 0 })).then((r2) => x.res(Object.assign(r2, { anew: true })), x.rej); else x.res(Object.assign(r, { past: x.set.play.past }));
      });
      // (it was let go of there: started again, or many sets later. All of it is said again)
      if (lost.length) { lost.forEach((x) => this.sent.delete(x.set.key)); this._parts(lost, true).forEach((part) => this._ask(part, true)); }
    }
  }
}
