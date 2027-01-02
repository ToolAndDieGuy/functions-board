// An edit compared with what is saved (lib/sandbox/compare.js), and the rule a check can hold its run to (lib/sandbox/rules.js):
// first held to what Home Assistant's own core did in the same homes (tests/judge/truth.json), then the edges of each.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { benched } = require('./lib/bench');
const C = require('./judge/cases');
const { truth, actor } = require('./judge/facts');

const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-01-12T00:00:00Z', last_updated: '2026-01-12T00:00:00Z' });
const { LIGHT, VACATION, ON, OFF, GUARD } = C, HOME = { [LIGHT]: S('off'), [VACATION]: S('off'), [ON]: S('on'), [OFF]: S('on'), [GUARD]: S('on') };
const idOf = (a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_');
const items = (all) => Object.values(all).map((a) => ({ id: idOf(a), cfg: a }));
const hm = (ms) => { const p = L.tzParts(ms, C.ZONE); return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };
const opts = (states) => benched({ states, tz: C.ZONE, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' });
const rule = (secs, more) => Object.assign({ k: 'apart', id: LIGHT, is: 'on', other: VACATION, otherIs: 'on', secs }, more);
// (idle, 0.39.0b3: a rule that didn't come up in either version is unchanged in the judge's words: nothing is broken in either.
// That it showed nothing is the board's own, finer answer)
const WORD = { broken: 'newly broken', already: 'already broken', fixed: 'fixed', same: 'unchanged', idle: 'unchanged', cant: "can't tell" };
const checkOf = (s, expect) => L.cleanCheck({ id: s.id, name: s.name, at: C.startedAt, items: [ON, OFF], start: { [LIGHT]: S('off'), [VACATION]: S(s.day.vacation) }, steps: C.steps(s.day), answers: [], expect: expect || [{ k: 'state', id: LIGHT, state: 'off' }, rule(s.seconds)] });
async function compare(s, { c = checkOf(s), home = HOME } = {}) {
  const more = Object.fromEntries(Object.values(s.more || {}).map((a) => [idOf(a), S('on')])), o = opts(Object.assign({}, home, more));
  const [a, b] = [await L.cmpRun(c, o, { items: items(C.automations(s.saved, s.guard, s.more)) }), await L.cmpRun(c, o, { items: items(C.automations(s.edited, s.guard, s.more)) })];
  return L.cmpPut(c, a, b);
}
const by = (id) => C.SCENARIOS.find((s) => s.id === id);

(async () => {
  // ---- (0.39.0b3) a rule that didn't come up in either version is said as that: it isn't "still passes", and it isn't "can't tell"
  {
    const r1 = by('R1'), both = await compare(r1), only = await compare(r1, { c: checkOf(r1, [rule(r1.seconds)]) });
    check('compare: vacation off all day: the rule about vacation didn\'t come up in either version, and is said as that', both.rows[1].outcome === 'idle' && both.rows[0].outcome === 'same' && both.outcome === 'same' && both.unsure === null, [both.rows.map((x) => x.outcome), both.outcome, both.unsure]);
    check('compare: ... a check of that rule alone comes to "didn\'t come up", never to a pass and never to "can\'t tell"', only.outcome === 'idle' && only.unsure === null && only.saved.idle && !only.saved.ok && L.CMP_ORDER.indexOf('idle') > L.CMP_ORDER.indexOf('same') && L.cmpWorst(['idle', 'same']) === 'same' && L.cmpWorst(['idle', 'broken']) === 'broken', [only.outcome, only.unsure]);
    const brk = C.SCENARIOS.find((x) => x.want.rule.outcome === 'newly broken');
    check('compare: ... where it came up in one version and was broken there, it is that outcome as before', !!brk && (await compare(brk)).rows[1].outcome === 'broken');
  }
  // ---- (0.39.0b11, U02) what was done is a state and the values that came with it: a check that expects only the state passes both, and the values are told
  {
    const LAMP = 'light.den', MO = 'binary_sensor.mo', TH = 'climate.zone', M = 'automation.m', T1 = C.startedAt;
    const mk = (actions, more) => [{ id: M, cfg: Object.assign({ alias: 'M', triggers: [{ trigger: 'state', entity_id: MO, to: 'on' }], actions }, more) }], on = (data, id = LAMP) => ({ action: 'light.turn_on', target: { entity_id: id }, data });
    const put = async (a, b, { lamp = 'off', steps, more = {} } = {}) => {
      const st = Object.assign({ [LAMP]: S(lamp, { brightness: 30, supported_color_modes: ['brightness'], supported_features: 0 }), [MO]: S('off'), [M]: S('on'), [TH]: S('off', { temperature: 18, fan_mode: 'auto', hvac_modes: ['off', 'heat'] }) }, more), o = opts(st);
      const c = L.cleanCheck({ id: 'c', name: 'c', at: T1, items: [M], start: st, answers: [], steps: steps || [{ op: 'set', id: MO, state: 'on' }, { op: 'advance', ms: 3000 }], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
      return L.cmpPut(c, await L.cmpRun(c, o, { items: a }), await L.cmpRun(c, o, { items: b }));
    };
    {
      const a = { action: 'light.turn_off', target: { entity_id: LAMP } }, b = { action: 'input_boolean.turn_on', target: { entity_id: VACATION } };
      const day = { lamp: 'on', more: { [VACATION]: S('off') } };
      const swapped = await put(mk([a, b]), mk([b, a]), day), control = await put(mk([a, b]), mk([a, b]), day);
      check('0.39.0b16 Evidence preserves order without an overlap expectation', swapped.same === false && L.cmpDiffers(swapped) && swapped.first?.kind === 'order' && swapped.first.root === M && swapped.first.key === VACATION && control.same === true, swapped.rest);
      // (0.39.0b16, the weekly run of 20,000 pairs on it: 8 of them) the scenario's own step is part of the order. A message moved before a wait
      // goes out before what the wait is for, here at the very same time
      const X = 'input_boolean.x', wait = { wait_for_trigger: [{ trigger: 'state', entity_id: X, to: 'on' }], timeout: 30 }, note = { action: 'notify.phone', data: { message: 'm' } };
      const both = [{ op: 'set', id: MO, state: 'on' }, { op: 'set', id: X, state: 'on' }, { op: 'advance', ms: 3000 }], around = { steps: both, more: { [X]: S('off') } };
      const moved = await put(mk([wait, note, on()]), mk([note, wait, on()]), around), kept = await put(mk([wait, note, on()]), mk([wait, note, on()]), around), o1 = moved.rest[0] || moved.first;
      check('0.39.0b16 what was done before a step of the scenario and is now done after it, at the same time, is not "the same": the order is told, with that step in it', moved.same === false && L.cmpDiffers(moved) && !!o1 && o1.kind === 'order' && [o1.saved, o1.edited].every((l) => l.some((x) => x.key === X)) && kept.same === true, [moved.same, o1, kept.same]);
    }
    const vals = (r) => L.cmpValued(r).map((v) => `${v.key} ${v.attr} ${v.saved}>${v.edited}`).join(', ');
    const off = await put(mk([on({ brightness: 40 })]), mk([on({ brightness: 220 })])), was = await put(mk([on({ brightness: 40 })]), mk([on({ brightness: 220 })]), { lamp: 'on' });
    check('values: a light turned on at another brightness passes "ends on", and the brightness is told, whether it was off or on before', [off, was].every((r) => r.outcome === 'same' && r.diffs.length === 1 && vals(r) === `${LAMP} brightness 40>220` && L.cmpMoved(r).side === 'vals'), [vals(off), vals(was), off.outcome]);
    const none = await put(mk([on({ brightness: 40 })]), mk([on({})]));
    check('values: ... one version that sets none leaves what it was', vals(none) === `${LAMP} brightness 40>30`, vals(none));
    const same = await put(mk([on({ brightness: 40 })]), mk([on({ brightness: 40 })], { alias: 'Another name' }));
    check('values: ... another name for it is no difference', same.diffs.length === 0 && same.first === null, same.diffs);
    // ---- 0.39.0b16 (an outside audit, C and D) "the same" is said by all that came of the two runs, never by finding nothing in what is told of them
    {
      const W = { [LAMP]: S('off', { brightness: 20, supported_color_modes: ['rgbw'], color_mode: 'rgbw', rgbw_color: [1, 2, 3, 4] }) }, N = Object.fromEntries(['a', 'b', 'c'].map((k) => ['notify.' + k, S('unknown')]));
      const msg = (ids) => ({ action: 'notify.send_message', target: { entity_id: ids }, data: { message: 'hi' } }), restOf = (r) => r.rest.map((x) => [x.kind, x.key, x.saved.length, x.edited.length].join(' ')).join(', ');
      const mood = (m) => ({ action: 'lamps.mood', target: { entity_id: LAMP }, data: { mood: m } }), vend = await put(mk([mood('relax')]), mk([mood('energize')])), DIM = { [LAMP]: S('off', { supported_color_modes: ['brightness'], supported_features: 8 }) }, prof = await put(mk([on({ flash: 'short' })]), mk([on({ flash: 'long' })]), { more: DIM }), white = await put(mk([on({ rgbw_color: [0, 0, 0, 255] })]), mk([on({ rgbw_color: [255, 255, 255, 0] })]), { more: W });
      check('0.39.0b16 (C) a light asked to flash another way, coming on as bright as it was the last time: what comes of it isn\'t known here, so that isn\'t "the same", and what was asked is told with what it leaves unknown', same.same === true && !L.cmpDiffers(same) && prof.outcome === 'same' && prof.same === false && prof.first === null && L.cmpDiffers(prof) && restOf(prof) === `call ${M} 1 1` && /brightness/.test(L.cmpDimWords(prof.rest[0].saved)) && JSON.stringify(prof.rest[0].edited[0].what) === `["light.turn_on",["${LAMP}"],{"flash":"long"}]`, [prof.same, restOf(prof), prof.rest[0]]);
      check('0.39.0b16 (C) ... an action of its maker\'s, that nobody here knows, is a thing done, with what it was asked',  vend.same === false && vend.first && vend.first.key === LAMP && L.cmpDiffers(vend), vend.first);
      check('0.39.0b16 (D) all on its white channel, or all on its colors: one in red, green and blue, and not the same; the way that tells them apart is the one shown', white.same === false && !!white.first && vals(white) === `${LAMP} rgbw_color [0,0,0,255]>[255,255,255,0]` && Object.keys(white.first.edited[0].attrs).join() === 'rgbw_color', [white.same, vals(white), white.first && white.first.edited[0].attrs]);
      check('0.39.0b16 (D) ... two things done are the same by all they came with, not by what is shown of them', L.effectSig({ state: 'on', attrs: { a: 1 }, all: { a: 1, b: 2 } }) !== L.effectSig({ state: 'on', attrs: { a: 1 }, all: { a: 1, b: 3 } }) && L.effectSig({ state: 'on', attrs: { a: 1 }, all: { b: 2, a: 1 } }) === L.effectSig({ state: 'on', attrs: {}, all: { a: 1, b: 2 } }), L.effectSig({ state: 'on', attrs: { a: 1 }, all: { a: 1, b: 2 } }));
      const to = await put(mk([on({}), msg(['notify.a', 'notify.b'])]), mk([on({}), msg(['notify.a', 'notify.c'])]), { more: N });
      check('0.39.0b16 (D) a message to two people and one to two others: each one it is for is told, and the two that differ are what differs', to.same === false && to.diffs.map((d) => `${d.key} ${d.saved.length}>${d.edited.length}`).join() === 'notify.b 1>0,notify.c 0>1' && to.saved.effects.filter((x) => x.e.kind === 'call').map((x) => x.key).join() === 'notify.a,notify.b', to.diffs.map((d) => d.key));
      const pct = await put(mk([on({ brightness_pct: 50 })]), mk([on({ brightness: 128 })])), off = await put(mk([on({ brightness: 40 }), { action: 'automation.turn_off', target: { entity_id: M } }]), mk([on({ brightness: 40 })]));
      check('0.39.0b16 ... asked for in another way that comes to the same here is said as that, with nothing left unknown; and what only the log has (an automation turned off) is a difference', pct.same === false && !pct.first && restOf(pct) === `call ${M} 1 1` && L.cmpDimWords(pct.rest[0].saved.concat(pct.rest[0].edited)) === '' && off.same === false && !off.first && off.rest.some((x) => x.kind === 'state' && x.key === M), [restOf(pct), restOf(off)]);
      const dark = [mood('relax'), { condition: 'numeric_state', entity_id: LAMP, attribute: 'brightness', above: 10 }], blind = await put(mk(dark), mk(dark, { alias: 'Another name' })), later = await put(mk([on({ brightness: 40 }), { delay: 1 }]), mk([on({ brightness: 40 })]));
      check('0.39.0b16 ... two runs that went by what isn\'t known are not "the same" either: nothing differs that can be told', blind.same === null && !L.cmpDiffers(blind) && L.cmpSame([same]) && !L.cmpSame([same, blind]) && !L.cmpSame([]), [blind.same]);
      // (what the made-up cases found: a run that goes on for longer is busy for longer, which the next start meets)
      check('0.39.0b16 ... nor are two runs of which one takes a second longer and does nothing more: the run is told, with when each was over', later.same === false && !later.first && restOf(later) === `run ${M} 1 1` && later.rest[0].saved[0].what[1] - later.rest[0].edited[0].what[1] === 1000, [later.same, restOf(later)]);
      const A1 = L.allOf(prof.saved.log, prof.saved.going), twice = L.allDiff(A1.concat(A1.filter((x) => x.kind === 'call')), A1);
      check('0.39.0b16 ... all that came of a run: every change it made with every value, every call with all it is for, every run, and what the scenario set, in its place among them; and the same thing twice isn\'t the same thing once', A1.map((x) => x.kind).join() === 'state,call,state,run' && A1[0].key === MO && A1[1].dim[0].id === LAMP && twice.length === 1 && twice[0].saved.length === 1 && !twice[0].edited.length, A1.map((x) => x.sig));
    }
    const heat = (t, m = 'heat') => [{ action: 'climate.set_temperature', target: { entity_id: TH }, data: { temperature: t, hvac_mode: m } }], hot = await put(mk(heat(20)), mk(heat(23)));
    check('values: a thermostat set to another temperature with the same mode', vals(hot) === `${TH} temperature 20>23`, vals(hot));
    const later = await put(mk([{ delay: 5 }, on({ brightness: 40 })]), mk([on({ brightness: 220 })]), { steps: [{ op: 'set', id: MO, state: 'on' }, { op: 'advance', ms: 9000 }] }), mv = L.cmpMoved(later);
    check('values: done earlier and with another value: both are told', mv.side === 'edited' && mv.twin === T1 + 5000 && JSON.stringify(mv.vals) === '[{"attr":"brightness","saved":"40","edited":"220"}]' && vals(later) === `${LAMP} brightness 40>220`, [mv.side, mv.twin, mv.vals, vals(later)]);
    const offs = await put(mk([on({ brightness: 40 }), { delay: 1 }, { action: 'light.turn_off', target: { entity_id: LAMP } }]), mk([on({ brightness: 40 }), { delay: 1 }, { action: 'light.turn_off', target: { entity_id: LAMP } }]));
    check('values: a brightness that goes as the light goes off is no more than that', offs.diffs.length === 0 && offs.saved.effects.map((x) => x.sig).join() === 'on {"brightness":40,"color_mode":"brightness"},off' && L.effectSig(L.effectOf({ kind: 'state', key: LAMP, from: 'on', to: 'off', attrs: { brightness: null } })) === 'off', offs.saved.effects.map((x) => x.sig));
    check('values: what an effect is: not its name or picture, nor a time that only says when', JSON.stringify(L.effectOf({ kind: 'state', key: LAMP, from: 'on', to: 'on', attrs: { friendly_name: 'x', icon: 'y' } })) === 'null' && JSON.stringify(L.effectOf({ kind: 'state', key: 'timer.t', from: 'idle', to: 'active', attrs: { duration: '0:05:00', finishes_at: 'x' } }).attrs) === '{"duration":"0:05:00"}' && JSON.stringify(L.effectOf({ kind: 'state', key: LAMP, from: 'on', to: 'on', attrs: { effect: null } }).attrs) === '{"effect":null}');
    // what only says the state again: a closed cover's 0, how much of a timer is left
    const E = (key, from, to, attrs) => { const f = L.effectOf({ kind: 'state', key, from, to, attrs }); return f && Object.keys(f.attrs).join(); };
    const said = [E('cover.a', 'open', 'closed', { current_position: 0, is_closed: true }), E('cover.a', 'closed', 'open', { current_position: 100, is_closed: false }), E('cover.a', 'closed', 'open', { current_position: 40, is_closed: false }), E('fan.a', 'on', 'off', { percentage: 0 }), E('timer.a', 'idle', 'active', { remaining: '0:05:00', last_transition: 'started', duration: '0:05:00' }), E(LAMP, 'off', 'on', { brightness: 100 })];
    const end = L.leftBy([{ kind: 'state', key: 'cover.a', from: 'closed', to: 'open', attrs: { current_position: 40 } }, { kind: 'state', key: 'cover.a', from: 'open', to: 'closed', attrs: { current_position: 0 } }], () => ({ state: 'closed', attributes: { current_position: 0 } }));
    check('values: one that only says the state again is no value beside it (a closed cover at 0, a fan off at 0, a timer\'s time left); a cover\'s position while it is open (at 100 too, 0.39.0b12), a timer\'s own length and a brightness of 100 are', said.join('|') === '|current_position|current_position||duration|brightness' && JSON.stringify(end) === '[{"id":"cover.a","state":"closed","attrs":{}}]', [said, end]);
    // a start that moved and comes to the same: stopped by its conditions, or doing what is so already
    const at = (h, conds) => [{ id: M, cfg: { alias: 'M', triggers: [{ trigger: 'time', at: h }], conditions: conds || [], actions: [on({})] } }], day = [{ op: 'advance', ms: 864e5 }], no = [{ condition: 'state', entity_id: MO, state: 'on' }], hm2 = (x) => (x == null ? null : hm(x));
    const st = async (a, b, o) => { const x = L.cmpStart1(await put(a, b, Object.assign({ steps: day, lamp: 'on' }, o))); return x && [x.key, hm2(x.saved), hm2(x.edited), x.stopped]; };
    const s1 = await st(at('05:30', no), at('05:00', no)), s2 = await st(at('05:30'), at('05:00')), s3 = await st(at('05:30', no), at(['05:30', '06:00'], no)), s4 = await st(at('05:30'), at('05:30')), s5 = await st(at('05:30'), at('05:00'), { lamp: 'off' });
    check('starts: a time moved whose conditions stop it either way, or that finds the light on already: it is set off at another time, and that is told', JSON.stringify([s1, s2, s3]) === JSON.stringify([[M, '05:30', '05:00', [true, true]], [M, '05:30', '05:00', [false, false]], [M, null, '06:00', [null, true]]]), [s1, s2, s3]);
    check('starts: ... nothing moved is nothing to tell, and where something is done differently that says it', s4 === null && s5 === null, [s4, s5]);
  }
  // ---- every case of the judge's, against Home Assistant's own record of it
  for (const s of C.SCENARIOS) {
    const r = await compare(s), [end, ap] = r.rows, w = s.want;
    const on = (v) => { const m = Math.round(L.cmpTimeIn(L.cmpLane(r, v, LIGHT), ['on'], r.end) / 6e4); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
    check(`compare ${s.id}: the outcomes Home Assistant's own record gives, and when the rule was broken`, WORD[end.outcome] === w.end.outcome && WORD[ap.outcome] === w.rule.outcome && ['saved', 'edited'].every((v) => (ap[v].at == null ? null : hm(ap[v].at)) === w.rule[v]), [end.outcome, ap]);
    check(`compare ${s.id}: the first difference, when and by whom, and for how long it was on`, (r.first ? hm(r.first.t) : null) === w.first && (!r.first || (r.first.root === actor(s, truth) && r.first.key === LIGHT)) && on('saved') === w.on.saved && on('edited') === w.on.edited, [r.first && [hm(r.first.t), r.first.root], on('saved'), on('edited'), w]);
  }

  // ---- what isn't known is said, never passed
  const R3 = by('R3'), start0 = (over) => { const c = checkOf(R3); over(c); return c; };
  const a6 = await compare(R3, { c: start0((c) => { delete c.start[VACATION]; }) });
  check('compare: Vacation not in the check, though the home has it now: can\'t tell, and it is named', a6.rows.every((x) => x.outcome === 'cant') && a6.unknown.some((u) => u.id === VACATION) && /vacation/.test(a6.unsure), [a6.rows.map((x) => x.outcome), a6.unknown, a6.unsure]);
  const noVac = Object.assign({}, HOME); delete noVac[VACATION];
  const b6 = await compare(by('R2'), { home: noVac, c: start0((c) => { delete c.start[VACATION]; c.steps = [{ op: 'advance', ms: 55e6 }]; }) });
  check('compare: ... nor in the home: the same (it passed)', b6.rows.every((x) => x.outcome === 'cant') && b6.unknown.some((u) => u.id === VACATION) && /neither/.test(b6.unsure), [b6.rows.map((x) => x.outcome), b6.unsure]);
  const plain = await L.runCheck(start0((c) => { delete c.start[VACATION]; c.steps = [{ op: 'advance', ms: 55e6 }]; c.expect = [{ k: 'state', id: LIGHT, state: 'off' }]; }), Object.assign(opts(noVac), { items: items(C.automations('05:00')) }));
  check('a saved check whose condition reads what neither it nor the home has is unsure, with no rule in it', !plain.ok && /neither/.test(plain.unsure || ''), plain.unsure);

  // (only the rule is about it: nothing the automations do says it isn't known)
  const alone = await L.runCheck(start0((c) => { delete c.start[VACATION]; c.steps = [{ op: 'advance', ms: 55e6 }]; c.expect = [rule(5)]; }), Object.assign(opts(HOME), { items: [{ id: ON, cfg: { triggers: [{ trigger: 'time', at: '05:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }] } }] }));
  check('a rule about something only it reads, which the check left out: unsure, though the home has it now', !alone.ok && /vacation/.test(alone.unsure || ''), alone.unsure);

  // Vacation unavailable at noon: the saved version can't be told, the edited one broke it at ten past five for sure
  const gap = start0((c) => { c.steps = [...C.steps(R3.day).slice(0, 4), { op: 'advance', ms: 36e5 * 6 }, { op: 'set', id: VACATION, state: 'unavailable' }, { op: 'advance', ms: 36e5 }, { op: 'set', id: VACATION, state: 'off' }, { op: 'advance', ms: 36e5 * 7.75 }]; });
  const g = await compare(R3, { c: gap }), gr = g.rows[1];
  check('compare: not known for an hour: from when until when, of what; what one version did for sure is kept', gr.outcome === 'cant' && gr.told.join() === ',false' && hm(gr.edited.at) === '05:10' && g.unknown.length === 1 && hm(g.unknown[0].from) === '11:20' && hm(g.unknown[0].until) === '12:20', [gr, g.unknown]);
  check('compare: ... and how it ends, which that hour doesn\'t touch, is told', g.rows[0].outcome === 'same', g.rows[0]);

  // ---- the rule, by itself: lanes of { t, s }, seconds as ms
  const lane = (...xs) => xs.map(([t, s], i) => ({ t: t * 1000, s, lid: i ? t * 10 + i : null })), run = (x, a, b, end = 100) => L.runRule(rule(5, x), (id) => (id === LIGHT ? a : b), end * 1000);
  const lit = lane([0, 'on']);
  check('the rule: together for exactly its seconds is allowed, a moment longer isn\'t, and it is broken from when they came together', run({}, lit, lane([0, 'off'], [10, 'on'], [15, 'off'])).ok && run({}, lit, lane([0, 'off'], [10, 'on'], [15.001, 'off'])).at === 10000);
  check('the rule: short times together aren\'t added up', run({}, lit, lane([0, 'off'], [10, 'on'], [14, 'off'], [15, 'on'], [19, 'off'], [20, 'on'], [24, 'off'])).ok);
  check('the rule: still together at the end counts for as long as it has lasted', run({}, lit, lane([0, 'off'], [96, 'on'])).ok && run({}, lit, lane([0, 'off'], [94, 'on'])).at === 94000);
  check('the rule: at 0, a time together that begins and ends in one moment breaks it; at 1 it doesn\'t', run({ secs: 0 }, lane([0, 'on'], [10, 'off']), lane([0, 'off'], [10, 'on']).map((x) => Object.assign(x, { lid: x.lid && 50 }))).at === 10000 && run({ secs: 1 }, lane([0, 'on'], [10, 'off']), lane([0, 'off'], [10, 'on']).map((x) => Object.assign(x, { lid: x.lid && 50 }))).ok);
  check('the rule: ... and one that ended before the other came on, in the same moment, isn\'t a time together', run({ secs: 0 }, lane([0, 'on'], [10, 'off']).map((x) => Object.assign(x, { lid: x.lid && 40 })), lane([0, 'off'], [10, 'on']).map((x) => Object.assign(x, { lid: x.lid && 50 }))).ok);
  const late = run({}, lit, lane([0, 'unknown'], [40, 'off']));
  check('the rule: something not known for longer than it allows can\'t be told, of what and until when', !late.ok && late.at === null && JSON.stringify(late.unsure) === JSON.stringify([{ id: VACATION, from: 0, until: 40000 }]), late);
  check('the rule: ... but for less than it allows, or while the other is off, it is no matter', run({}, lit, lane([0, 'unknown'], [4, 'off'])).ok && run({}, lane([0, 'off'], [50, 'on']), lane([0, 'unavailable'], [40, 'off'])).ok);
  check('the rule: ... and broken for sure is broken, whatever isn\'t known besides', run({}, lit, lane([0, 'unknown'], [40, 'off'], [50, 'on'])).at === 50000);
  const doors = { id: LIGHT, is: 'open', otherIs: 'armed_away' };
  check('the rule: about any states, not only on', run(doors, lane([0, 'closed'], [20, 'open']), lane([0, 'armed_away'])).at === 20000 && run(doors, lane([0, 'closed'], [20, 'on']), lane([0, 'armed_away'])).ok);

  // ---- as it is kept
  const kept = (x) => { const c = L.cleanCheck(Object.assign(checkOf(R3), { expect: [x, { k: 'state', id: LIGHT, state: 'off' }] })); return [c.expect[0], c.cut || null]; };
  check('a rule is kept with its check: 5 seconds and on when it doesn\'t say, whole seconds, no less than none', JSON.stringify(kept({ k: 'apart', id: LIGHT, other: VACATION })) === JSON.stringify([rule(5), null]) && kept(rule(7.4))[0].secs === 7 && String(kept(rule(-1))[1]) === 'unknown', [kept({ k: 'apart', id: LIGHT, other: VACATION }), kept(rule(-1))]);
  check('a rule about one thing twice, or about nothing, isn\'t a rule: left out, and the check marked', String(kept(rule(5, { other: LIGHT }))[1]) === 'unknown' && String(kept(rule(5, { other: undefined }))[1]) === 'unknown');
  const moved = L.replaceInChecks([checkOf(R3)], { [VACATION]: 'input_boolean.away' }, {});
  check('Replace follows the rule\'s other half too', moved.checks[0].expect[1].other === 'input_boolean.away' && moved.checks[0].start['input_boolean.away'], moved.checks[0].expect);
  const one = L.replaceInChecks([checkOf(R3)], { [VACATION]: LIGHT }, {});
  check('... and a rule isn\'t made one of a thing and itself: the check is left, and said', one.conflicts.length === 1 && one.checks[0].expect[1].other === VACATION, one.conflicts);
  check('the states a rule offers: the likeliest first', L.ruleStates('cover.x')[0] === 'open' && L.ruleStates('light.x').join() === 'on,off' && L.ruleStates('person.x')[0] === 'home' && L.ruleStates('sensor.mode', ['Eco', 'unknown', 'Away']).join() === 'Eco,Away' && L.ruleStates('lock.x')[0] === 'unlocked');

  // ---- what counts as something it does
  const say = (at) => ({ id: 'automation.say', cfg: { triggers: [{ trigger: 'time', at }], actions: [{ action: 'script.tell' }] } }), tell = { id: 'script.tell', cfg: { sequence: [{ action: 'notify.phone', data: { message: 'Good morning' } }] } };
  const cs = L.cleanCheck({ id: 'x', name: 'x', at: C.startedAt, items: ['automation.say', 'script.tell'], start: {}, steps: [{ op: 'advance', ms: 36e5 }], answers: [], expect: [{ k: 'ran', id: 'script.tell' }] });
  const os = opts({ 'automation.say': S('on'), 'script.tell': S('off') }), told = L.cmpPut(cs, await L.cmpRun(cs, os, { items: [say('05:30:00'), tell] }), await L.cmpRun(cs, os, { items: [say('05:00:00'), tell] }));
  check('a message sent at another time is a difference, by the automation that began it, through its script', told.first && hm(told.first.t) === '05:00' && told.first.root === 'automation.say' && told.first.by === 'script.tell' && told.rows[0].outcome === 'same', told.first);
  // (0.39.0b4) a side's own configs for what the run fetches on its way (a script the check doesn't list), and its automations on or off
  {
    const tell2 = { sequence: [{ action: 'notify.tablet', data: { message: 'Good morning' } }] }, fetched = Object.assign({}, os, { fetch: async (id) => (id === 'script.tell' ? tell.cfg : null) });
    const cf = L.cleanCheck({ id: 'x', name: 'x', at: C.startedAt, items: ['automation.say'], start: {}, steps: [{ op: 'advance', ms: 36e5 }], answers: [], expect: [{ k: 'ran', id: 'automation.say' }] });
    const [fa, fb] = [await L.cmpRun(cf, fetched, { items: [say('05:30:00')] }), await L.cmpRun(cf, fetched, { items: [say('05:30:00')], cfgs: new Map([['script.tell', tell2]]) })];
    const sent = (r) => r.log.filter((e) => e.kind === 'call').map((e) => e.svc).join();
    check('a side: a script the run fetches on its way is this side\'s own where it has one, and what is saved otherwise', /notify\.phone/.test(sent(fa)) && /notify\.tablet/.test(sent(fb)) && !/notify\.phone/.test(sent(fb)), [sent(fa), sent(fb)]);
    const off = await L.cmpRun(cf, fetched, { items: [say('05:30:00')], on: { 'automation.say': 'off' } });
    check('a side: an automation it has turned off doesn\'t run on it, whatever the home has it as now', fa.res[0].ok === true && off.res[0].ok === false && sent(off) === '', [fa.res, off.res]);
  }
  // (0.39.0b3) an attribute set on something whose state stays as it was is something it does too: another fan mode is a difference
  {
    const ZONE = 'climate.zone', HOB = 'binary_sensor.hob', hob = (mode) => ({ id: 'automation.hob', cfg: { triggers: [{ trigger: 'state', entity_id: HOB, to: 'on' }], actions: [{ action: 'climate.set_fan_mode', target: { entity_id: ZONE }, data: { fan_mode: mode } }] } });
    const cz = L.cleanCheck({ id: 'z', name: 'z', at: C.startedAt, items: ['automation.hob'], start: { [HOB]: S('off'), [ZONE]: S('heat', { fan_mode: 'auto', fan_modes: ['auto', 'on', 'low'] }) }, steps: [{ op: 'set', id: HOB, state: 'on' }, { op: 'advance', ms: 5000 }], answers: [], expect: [{ k: 'ran', id: 'automation.hob' }] });
    const oz = opts({ 'automation.hob': S('on'), [HOB]: S('off'), [ZONE]: S('heat', { fan_mode: 'auto', fan_modes: ['auto', 'on', 'low'] }) });
    const [za, zb, zc] = [await L.cmpRun(cz, oz, { items: [hob('on')] }), await L.cmpRun(cz, oz, { items: [hob('low')] }), await L.cmpRun(cz, oz, { items: [hob('on')] })];
    const dz = L.cmpPut(cz, za, zb), sz = L.cmpPut(cz, za, zc);
    check('a fan mode set to another value is a difference between two versions, though the state stays as it was', !!dz.first && dz.first.key === ZONE && dz.first.root === 'automation.hob' && JSON.stringify(dz.first.edited[0].e.attrs) === '{"fan_mode":"low"}' && dz.rows[0].outcome === 'same', dz.first);
    check('... and the same one set in both is none', sz.diffs.length === 0 && za.effects.some((x) => x.key === ZONE), sz.diffs);
  }
  const E = (t, key, sig, lid) => ({ t, key, sig, lid });
  check('one thing after another in the same moment is compared in its order', L.cmpDiffs([E(1, 'a', 'on', 1), E(1, 'a', 'off', 2)], [E(1, 'a', 'off', 1), E(1, 'a', 'on', 2)]).length === 1 && L.cmpDiffs([E(1, 'a', 'on', 1), E(1, 'b', 'on', 2)], [E(1, 'b', 'on', 1), E(1, 'a', 'on', 2)]).length === 0);
  check('the worst of several outcomes is what is said of them all', L.cmpWorst(['same', 'cant', 'fixed']) === 'cant' && L.cmpWorst(['cant', 'broken']) === 'broken' && L.cmpWorst(['same', 'fixed']) === 'fixed' && L.cmpWorst(['already', 'fixed', 'same']) === 'already' && L.cmpWorst([]) === null);
  {
    const o = (id, outcome, first) => ({ id, outcome, first: first ? {} : null }), at = (...l) => (L.cmpFirst(l) || { id: null }).id;
    check('0.39.0b11 the scenario to look at first: where the change breaks, can\'t be told or fixes; else where it does something differently, before one that was broken already or stays the same', at(o('a', 'same', true), o('b', 'already'), o('c', 'broken')) === 'c' && at(o('a', 'already'), o('b', 'same', true)) === 'b' && at(o('a', 'already'), o('b', 'fixed', true)) === 'b' && at(o('a', 'same'), o('b', 'idle', true)) === 'b' && at(o('a', 'same'), o('b', 'cant')) === 'b' && at(o('a', 'same'), o('b', 'already')) === 'b' && at(o('a', null, true)) === 'a' && at() === null);
  }

  // ---- recorded history: what the function did itself isn't done again to the edited one
  const day0 = L.localAt(C.startedAt, [0, 0, 0], C.ZONE), h = (x) => (day0 + x * 36e5) / 1000, hist = (vac) => ({ [LIGHT]: [{ s: 'off', a: {}, lu: h(0) }, { s: 'on', a: {}, lu: h(5.5) }, { s: 'off', a: {}, lu: h(12) }, { s: 'on', a: {}, lu: h(13) }, { s: 'off', a: {}, lu: h(20) }], [VACATION]: vac, [ON]: [{ s: 'on', a: {}, lu: h(0) }], [OFF]: [{ s: 'on', a: {}, lu: h(0) }] });
  const replay = async (vac, expect = []) => {
    const H = L.sbxHistory(hist(vac), { inputs: [LIGHT, VACATION], outputs: [], autos: [ON, OFF], from: day0, to: day0 + 24 * 36e5 }), c0 = { id: 'h', name: '', at: day0, start: H.start, items: [ON, OFF], steps: H.steps, answers: [], expect };
    const s0 = { items: items(C.automations('05:30')) }, o = opts(HOME), c = await L.cmpOwnOut(c0, Object.assign({}, o, s0), new Set([LIGHT]));
    return { c, r: L.cmpPut(c, await L.cmpRun(c, o, s0), await L.cmpRun(c, o, { items: items(C.automations('05:00')) })) };
  };
  const hr = await replay([{ s: 'off', a: {}, lu: h(0) }]), sets = hr.c.steps.filter((x) => x.op === 'set');
  check('history: what the saved automations did themselves is taken out, what a hand did at noon and at one stays', sets.length === 2 && sets.map((x) => x.state).join() === 'off,on' && hr.c.steps.reduce((n, x) => n + (x.ms || 0), 0) === 24 * 36e5, hr.c.steps);
  check('history: ... so the edited ones differ at five, and by who does it, and nowhere else but there', hm(hr.r.first.t) === '05:00' && hr.r.first.root === ON && hr.r.diffs.map((d) => hm(d.t)).join() === '05:00,05:30' && L.cmpTimeIn(L.cmpLane(hr.r, 'edited', LIGHT), ['on'], hr.r.end) === 14 * 36e5, hr.r.diffs.map((d) => hm(d.t)));
  const hu = await replay([{ s: 'off', a: {}, lu: h(23.9) }], [rule(5)]);
  check('history: Vacation recorded only at the end: a rule about it can\'t be told, until then', hu.r.rows[0].outcome === 'cant' && hu.r.unknown.some((u) => u.id === VACATION && hm(u.until) === '23:54'), hu.r.unknown);

  // the sun: when it rose and set is recorded, when it next would isn't: that is Home Assistant's to work out (the bench has its sun)
  const sunNow = S('above_horizon', { next_rising: '2026-01-13T12:16:00Z', next_setting: '2026-01-12T21:45:00Z' }), sr = (t, s) => ({ s, a: {}, lu: Date.parse(t) / 1000 }), f0 = Date.parse('2026-01-10T05:00:00Z');
  const sun = L.cmpSun([sr('2026-01-10T05:00:00Z', 'below_horizon'), sr('2026-01-10T12:18:00Z', 'above_horizon'), sr('2026-01-10T21:42:00Z', 'below_horizon')], sunNow, f0), sun2 = L.cmpSun([], sunNow, f0), sun3 = L.cmpSun([sr('2026-01-10T06:00:00Z', 'below_horizon'), sr('2026-01-10T12:18:00Z', 'above_horizon')], null, f0);
  check('0.39.2 history: the sun starts up or down as it was, with nothing made up of when it next rises or sets', sun.state === 'below_horizon' && !Object.keys(sun.attributes).length && !!sun3 && sun3.state === 'below_horizon', [sun, sun3]);
  check('0.39.2 history: ... with none of it recorded, as it is now a day apart', sun2.state === 'below_horizon' && L.cmpSun([], null, f0) === null, sun2);
  {
    // a light that comes on fifteen hours before the sun sets, by a template helper, over two nights: first what the home did, on its own sun, then that as its
    // record compared with sixteen hours. (From when the state changed, sunset was four minutes late: its own run was taken for nobody's, and it couldn't tell)
    const TIME = 'sensor.turn_on', SW = 'switch.lamp', UP = 'automation.on', DOWN = 'automation.off', tpl = (h) => `{{ as_datetime(state_attr('sun.sun', 'next_setting')) - timedelta(hours=${h}) }}`;
    const rule = (h) => ({ [TIME]: { reads: ['sun.sun'], entities: ['sun.sun'], domains: [], all: false, rule: { kind: 'entry', domain: 'template', id: 'e', title: 'Turn on', version: [1, 1], options: { name: 'Turn on', template_type: 'sensor', state: tpl(h), device_class: 'timestamp' }, entities: ['sun.sun'], keeps: false } } });
    const its = [{ id: UP, cfg: { alias: 'on', triggers: [{ trigger: 'time', at: TIME }], actions: [{ action: 'switch.turn_on', target: { entity_id: SW } }] } }, { id: DOWN, cfg: { alias: 'off', triggers: [{ trigger: 'time', at: '09:00:00' }], actions: [{ action: 'switch.turn_off', target: { entity_id: SW } }] } }];
    const o = benched({ states: { [SW]: S('off'), [TIME]: S('unknown'), [UP]: S('on'), [DOWN]: S('on'), 'sun.sun': S('above_horizon', {}) }, tz: C.ZONE, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'c' });
    const at0 = Date.parse('2026-12-28T20:00:00Z'), from = Date.parse('2026-12-30T05:00:00Z'), to = Date.parse('2027-01-01T04:00:00Z');
    const home = (await L.cmpRun({ id: 't', name: '', at: at0, start: { [SW]: S('off') }, items: [UP, DOWN], steps: [{ op: 'advance', ms: to - at0 }], answers: [], expect: [] }, o, { items: its, made: rule(15) })).log;
    const rows = (k, s0) => { const l = home.filter((e) => e.kind === 'state' && e.key === k && e.from !== e.to), was = l.filter((e) => e.t <= from).pop(); return [{ s: was ? was.to : s0, a: {}, lu: from / 1000 - 100 }, ...l.filter((e) => e.t > from && e.t < to).map((e) => ({ s: e.to, a: {}, lu: e.t / 1000 }))]; };
    const H = L.sbxHistory({ [SW]: rows(SW, 'off'), [UP]: [{ s: 'on', a: {}, lu: from / 1000 }], [DOWN]: [{ s: 'on', a: {}, lu: from / 1000 }] }, { inputs: [SW], outputs: [], autos: [UP, DOWN], from, to });
    let t = from;
    H.steps.forEach((x) => { if (x.op === 'advance') t += x.ms; if (x.op === 'set') { const by = x.state === 'on' ? UP : DOWN; x.who = { by, run: home.filter((e) => e.kind === 'trigger' && e.key === by && e.t <= t).pop().t }; } });
    const c0 = { id: 'h', name: '', at: from, start: Object.assign({}, H.start, { 'sun.sun': Object.assign(L.cmpSun(rows('sun.sun', 'above_horizon'), null, from), { recorded: true }) }), items: [UP, DOWN], steps: H.steps, answers: [], expect: [] };
    const { own, apart, told: _t, took: _k, ...ck } = await L.cmpOwnOut(c0, Object.assign({}, o, { items: its, derived: rule(15) }), new Set([SW]));
    const r = L.cmpPut(ck, await L.cmpRun(ck, o, { items: its, made: rule(15) }), await L.cmpRun(ck, o, { items: its, made: rule(16) })), lane = (v) => L.cmpLane(r, v, SW), ons = (v) => r[v].log.filter((e) => e.kind === 'state' && e.key === SW && e.to === 'on').map((e) => e.t);
    check('0.39.2 history: a template that goes by when the sun sets comes to what it did at home: its own run, both nights, and nothing unknown', own === 4 && !apart.length && !r.unsure && !r.unknown.length, { own, apart, unsure: r.unsure, unknown: r.unknown });
    check('0.39.2 ... and with an hour more, it is an hour earlier each night', ons('saved').length === 2 && ons('edited').map((x, i) => ons('saved')[i] - x).join() === '3600000,3600000', [ons('saved'), ons('edited')]);
    const sp = ['saved', 'edited'].map((v) => L.cmpSpells(lane(v), ['on'], r.end)), all = ['saved', 'edited'].map((v) => L.cmpTimeIn(lane(v), ['on'], r.end));
    check('0.39.2 ... two nights are two stretches, an hour longer each, and the time added up is no night\'s', sp[0].n === 2 && sp[1].n === 2 && sp[1].most - sp[0].most === 36e5 && all[1] - all[0] === 72e5 && sp[1].most < 9 * 36e5 && all[1] > 15 * 36e5, { sp, all });
  }

  // ---- (0.39.2) a recorded day with much in it: taken apart in a few plays, whatever there is of it
  {
    const SW = 'switch.pump', LP = 'light.den', CO = 'sensor.air', A = 'automation.a', B = 'automation.b', at = Date.parse('2026-01-12T05:00:00Z'), auto = (id, trigger, action) => ({ id, cfg: { alias: id, triggers: [trigger], actions: [action] } });
    const its = [auto(A, { trigger: 'event', event_type: 'never' }, { action: 'switch.turn_on', target: { entity_id: SW } }), auto(B, { trigger: 'state', entity_id: SW, to: 'on', for: 60 }, { action: 'light.turn_on', target: { entity_id: LP } })];
    const took = async (steps) => {
      const o = opts({ [SW]: S('off'), [LP]: S('off'), [CO]: S('400'), [A]: S('on'), [B]: S('on') }), ask = o.bench.o.ask;
      let n = 0;
      o.bench.o.ask = (m) => { n += m.plays.length; return ask(m); };
      const r = await L.cmpOwnOut({ id: 'h', name: '', at, start: { [SW]: S('off'), [LP]: S('off'), [CO]: S('400') }, items: [A, B], steps, answers: [], expect: [] }, Object.assign({}, o, { items: its }), new Set([SW, LP]));
      return { r, n, sets: r.steps.filter((x) => x.op === 'set' && x.id !== CO).map((x) => x.id + ' ' + x.state).join() };
    };
    const day = Array.from({ length: 300 }, (_, i) => [{ op: 'advance', ms: 2e5 }, { op: 'set', id: CO, state: String(400 + (i % 90)), attrs: {}, whole: true }, ...(i % 3 ? [] : [{ op: 'set', id: SW, state: i % 2 ? 'on' : 'off', attrs: {}, whole: true }])]).flat(), many = await took(day);
    check('0.39.2 history: a day with hundreds of changes is taken apart in a few plays (it was asked about one change at a time, and took minutes)', many.n <= 4 && many.r.steps.filter((x) => x.op === 'set' && x.id === CO).length === 300, { n: many.n });
    // recorded as one of theirs, by a run that isn't known here: it stays. So the light that came on a minute later is theirs, which shows only once the first is there
    const on = await took([{ op: 'advance', ms: 1000 }, { op: 'set', id: SW, state: 'on', attrs: {}, whole: true, who: { by: A, run: at } }, { op: 'advance', ms: 60500 }, { op: 'set', id: LP, state: 'on', attrs: {}, whole: true }, { op: 'advance', ms: 1000 }]);
    check('0.39.2 history: ... whose a change was is decided from what was decided of the ones before it, as often as that takes', on.sets === SW + ' on' && on.r.apart.length === 1 && on.r.own === 1, { sets: on.sets, apart: on.r.apart, own: on.r.own, n: on.n });
    const none = await L.cmpOwnOut({ id: 'h', name: '', at, start: {}, items: [A, B], steps: [], answers: [], expect: [] }, Object.assign({}, opts({}), { items: its }), new Set(), () => false);
    check('0.39.2 history: ... and goes no further once nobody waits for it', none === null, none);
  }

  // ---- (0.39.2) an edit that deletes a piece: tried without it
  {
    const B = 'binary_sensor.button', F = 'input_boolean.flag', LP = 'light.den', A = 'automation.a', X = 'script.x', st = { [B]: S('off'), [F]: S('on'), [LP]: S('off'), [A]: S('on'), [X]: S('off'), 'binary_sensor.both': S('on') };
    const auto = (actions, conditions = []) => ({ id: A, cfg: { alias: 'a', triggers: [{ trigger: 'state', entity_id: B, to: 'on' }], conditions, actions } }), lit = { action: 'light.turn_on', target: { entity_id: LP } }, script = { id: X, cfg: { alias: 'x', sequence: [lit] } };
    const both = { 'binary_sensor.both': { reads: [F], rule: { kind: 'template', state: `{{ is_state('${F}', 'on') }}` } } };
    const put = async (its, gone, expect, more = {}) => {
      const o = Object.assign(opts(st), { derived: both }, more), c = L.cleanCheck({ id: 'c', name: 'c', at: C.startedAt, items: its.map((x) => x.id), start: { [B]: S('off'), [F]: S('on'), [LP]: S('off') }, steps: [{ op: 'set', id: B, state: 'on' }, { op: 'advance', ms: 3000 }], answers: [], expect });
      return L.cmpPut(c, await L.cmpRun(c, o, { items: its, apart: gone }), await L.cmpRun(c, o, { items: its, gone }));
    };
    const on = [{ k: 'state', id: LP, state: 'on' }];
    const r1 = await put([auto([lit])], [A], on), r2 = await put([auto([lit])], [A], [{ k: 'notran', id: A }]);
    check('0.39.2 without the automation that did it, its light stays off: newly broken, and known', r1.outcome === 'broken' && !r1.unsure, [r1.outcome, r1.unsure]);
    check('0.39.2 ... and "it doesn\'t run" holds of one that isn\'t there, never "can\'t tell"', r2.outcome === 'fixed', [r2.outcome, r2.unsure]);
    const r3 = await put([auto([{ action: X }]), script], [X], on);
    check('0.39.2 a script deleted that another calls: the call goes to nothing, as it would at home', r3.outcome === 'broken' && !r3.edited.log.some((e) => e.key === X && e.kind === 'run'), [r3.outcome, r3.unsure]);
    const cond = (id) => [{ condition: 'state', entity_id: id, state: 'on' }], r4 = await put([auto([lit], cond(F))], [F], on), r5 = await put([auto([lit], cond('binary_sensor.both'))], [F], on);
    check('0.39.2 a helper deleted that a condition goes by: the condition fails, and that is known', r4.outcome === 'broken', [r4.outcome, r4.unsure, r4.edited.gaps]);
    check('0.39.2 ... and what is worked out from it begins as it comes to without it', r5.outcome === 'broken', [r5.outcome, r5.unsure, r5.edited.gaps]);
  }

  // ---- where a period starts
  const now = Date.parse('2026-01-12T17:00:00Z'), st = (times, tz = C.ZONE, n = now, d = 1) => new Date(L.cmpStart(n, d, times, tz)).toISOString();
  check('a period starts at midnight, or at another hour where the times being changed lie around it', st([['05:30:00', '05:00:00']]) === '2026-01-11T05:00:00.000Z' && st([['23:50', '00:10']]) === '2026-01-11T08:00:00.000Z' && st([]) === '2026-01-11T05:00:00.000Z' && st([['input_datetime.x', '05:00']]) === '2026-01-11T05:00:00.000Z', [st([['23:50', '00:10']])]);
  check('... on the right day where the clocks changed in between', st([], C.ZONE, Date.parse('2026-03-09T03:30:00Z'), 1) === '2026-03-07T05:00:00.000Z' && st([], C.ZONE, Date.parse('2026-11-02T04:30:00Z'), 1) === '2026-10-31T04:00:00.000Z', [st([], C.ZONE, Date.parse('2026-03-09T03:30:00Z'), 1), st([], C.ZONE, Date.parse('2026-11-02T04:30:00Z'), 1)]);
  // a helper whose settings are part of the edit: the check's captured ones are the old
  const ch = checkOf(R3); ch.start['input_number.n'] = { state: '5', attributes: { max: 10, step: 1 } };
  const rh = await L.cmpRun(ch, opts(HOME), { items: items(C.automations('05:00')), attrs: { 'input_number.n': { max: 20 } } });
  check('a helper\'s edited settings are what the edited run has, over what the check captured, and the check is left as it is', rh.eng.get('input_number.n').attributes.max === 20 && rh.eng.get('input_number.n').attributes.step === 1 && ch.start['input_number.n'].attributes.max === 10, rh.eng.get('input_number.n'));

  // ---- presses, tags and the like on recorded history (0.39.0): what isn't a state
  const EV0 = Date.parse('2026-01-12T12:00:00Z'), sec = (n) => EV0 / 1000 + n, LAMP = 'light.hall';
  const press = { id: 'automation.press', cfg: { triggers: [{ trigger: 'event', event_type: 'remote', event_data: { button: 'a' } }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }] } };
  const mq = (more = {}) => ({ id: 'automation.mq', cfg: Object.assign({ triggers: [{ trigger: 'mqtt', topic: 'z/hall/action', payload: 'single' }, { trigger: 'state', entity_id: LAMP, to: 'on', for: 60 }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: LAMP } }] }, more) });
  const tagged = { id: 'automation.tag', cfg: { triggers: [{ trigger: 'tag', tag_id: 'door' }], actions: [{ wait_for_trigger: [{ trigger: 'event', event_type: 'answered' }] }, { action: 'light.turn_off', target: { entity_id: LAMP } }] } };
  const h1 = L.sbxHears([press, mq(), tagged]);
  check('past: what to ask the recorder: the events they listen for, a step\'s too, and a tag\'s; and the triggers that are never one', h1.types.join() === 'answered,remote,tag_scanned' && [...h1.blind.keys()].join() === 'automation.mq' && h1.blind.get('automation.mq')[0].ti === 0 && h1.blind.get('automation.mq').length === 1, [h1.types, [...h1.blind]]);
  const zw = L.sbxHears([{ id: 'automation.z', cfg: { triggers: [{ trigger: 'device', domain: 'zwave_js', device_id: 'd', type: 'event.value_notification.central_scene', value: 1 }, { trigger: 'device', domain: 'zha', device_id: 'e', type: 'remote_button_short_press' }, { trigger: 'event', event_type: '{{ x }}' }] } }]);
  check('past: a Z-Wave scene button is the event it fires; a ZHA one is a start; a templated name is said', zw.types.join() === 'zwave_js_value_notification' && zw.blind.get('automation.z').map((x) => x.ti).join() === '1' && zw.loose.join() === 'automation.z', zw);
  const past = { events: [{ t: sec(60), type: 'remote', data: { button: 'a' } }, { t: sec(70), type: 'remote', data: { button: 'b' }, by: 'automation.press' }], starts: [{ t: sec(90), id: 'automation.mq', source: 'mqtt topic z/hall/action' }, { t: sec(300), id: 'automation.mq', source: 'state of light.hall' }], left_out: [], cut: false };
  const played = async (items, rec, edited) => {
    const hs = L.sbxHears(items.concat(edited || [])), pe = L.sbxPast(rec, hs, items, edited || []), hist = { [LAMP]: [{ s: 'off', lu: EV0 / 1000 - 10 }] };
    const h = L.sbxHistory(hist, { inputs: [LAMP], outputs: [], autos: [], from: EV0, to: EV0 + 600e3, events: pe.events, starts: pe.starts });
    // (0.39.0b11) what the record has of each input, and how many starts were only known to have been
    {
      const cv = L.sbxHistory({ [LAMP]: [{ s: 'off', a: {}, lu: EV0 / 1000 }, { s: 'on', lu: EV0 / 1000 + 60 }, { s: 'off', lu: EV0 / 1000 + 90 }], 'binary_sensor.m': [{ s: 'on', a: {}, lu: EV0 / 1000 + 30 }] }, { inputs: [LAMP, 'binary_sensor.m', 'sensor.gone'], outputs: [], autos: [], from: EV0, to: EV0 + 600e3, starts: [{ t: EV0 + 5e3, id: 'automation.a', ti: 0 }, { t: EV0 + 6e3, id: 'automation.a', ti: 0 }, { t: EV0 + 700e3, id: 'automation.b', ti: 0 }] });
      check('history: what the record has of each input is told: from when, how many of its changes were played, or nothing', JSON.stringify(cv.cover) === JSON.stringify([{ id: LAMP, known: 'yes', first: EV0, n: 2 }, { id: 'binary_sensor.m', known: 'late', first: EV0 + 30e3, n: 1 }, { id: 'sensor.gone', known: 'none', first: null, n: 0 }]) && JSON.stringify(cv.startsOf) === '[{"id":"automation.a","n":2}]', { cover: cv.cover, startsOf: cv.startsOf });
      // (cut short: those that were played, not all there are: two starts and the first change)
      const few = L.sbxHistory({ [LAMP]: [{ s: 'off', a: {}, lu: EV0 / 1000 }, { s: 'on', lu: EV0 / 1000 + 60 }, { s: 'off', lu: EV0 / 1000 + 90 }], 'binary_sensor.m': [{ s: 'on', a: {}, lu: EV0 / 1000 + 30 }] }, { inputs: [LAMP, 'binary_sensor.m', 'sensor.gone'], outputs: [], autos: [], from: EV0, to: EV0 + 600e3, starts: [{ t: EV0 + 5e3, id: 'automation.a', ti: 0 }, { t: EV0 + 6e3, id: 'automation.a', ti: 0 }, { t: EV0 + 700e3, id: 'automation.b', ti: 0 }], max: 3 });
      check('history: ... of one cut short, how many were played of each', JSON.stringify(few.cover.map((x) => x.n)) === '[0,1,0]' && few.cut === true, few.cover);
    }
    const on = Object.fromEntries(items.map((x) => [x.id, S('on')])), o = opts(Object.assign({ [LAMP]: S('off') }, on));
    const c = await L.cmpOwnOut({ id: 'h', name: '', at: EV0, start: h.start, items: items.map((x) => x.id), steps: h.steps, answers: [], expect: [] }, Object.assign({}, o, { items }), new Set([LAMP]));
    const [a, b] = [await L.cmpRun(c, o, { items }), await L.cmpRun(c, o, { items: edited || items })];
    return { pe, h, c, r: L.cmpPut(c, a, b), lamp: (side) => L.cmpLane(L.cmpPut(c, a, b), side, LAMP).map((x) => `${(x.t - EV0) / 1000}:${x.s}`).join() };
  };
  {
    const target = { id: 'automation.toggle', cfg: { triggers: [{ trigger: 'time', at: '19:30:00' }], actions: [{ action: 'light.toggle', target: { entity_id: LAMP } }] } };
    const ask = L.sbxHears([target, press, tagged, mq(), target, { id: 'script.test', cfg: {} }]);
    check('0.39.0b16 Evidence requests all automation starts once per ID', ask.ask.join() === [target.id, press.id, tagged.id, mq().id].join(), ask.ask);
    const start = (at, extra) => ({ id: target.id, t: sec(at), source: '', ...extra });
    const counts = [];
    for (const delta of [0, 0.007, 0.1, 2, 3, 4]) {
      const proof = await played([target], { starts: [start(1), start(1 + delta)] });
      counts.push([proof.h.starts, proof.c.steps.filter((s) => s.op === 'run').length, proof.r.edited.log.filter((e) => e.kind === 'call' && e.svc === 'light.toggle').length]);
    }
    check('0.39.0b16 Evidence each occurrence is retained even at the same instant', counts.every((x) => x.join() === '2,2,2'), counts);
    const caller = { id: 'automation.outer', cfg: { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [{ action: 'automation.trigger', target: { entity_id: target.id } }] } };
    const nested = await played([caller, target], { events: [{ t: sec(10), type: 'go' }], starts: [start(10, { caller: caller.id }), start(10.01)] }, [{ ...caller, cfg: { ...caller.cfg, actions: [] } }, target]);
    check('0.39.0b16 Evidence replays only the external occurrence when the draft removes a nested call', nested.h.starts === 1 && nested.lamp('saved') === '0:off,10:on,10.01:off' && nested.lamp('edited') === '0:off,10.01:on', [nested.lamp('saved'), nested.lamp('edited')]);
    const unproven = [null, { starts: [start(1, { unattributed: true })] }, { left_out: ['automation_triggered'] }, { starts: [start(1, { caller: target.id, before: true })] }].map((r) => L.sbxPast(r, L.sbxHears([target]), [target]));
    check('0.39.0b16 Evidence never turns a missing source into a manual call', unproven.every((p) => p.unknown.length && !p.starts.length), unproven);
    // (0.39.0b16) a call is the replay's own to make only where all it came through is here to run, from an automation the replay starts
    {
      const script = { id: 'script.calls', cfg: { sequence: [{ action: 'automation.trigger', target: { entity_id: target.id } }] } }, through = { ...caller, cfg: { ...caller.cfg, actions: [{ action: 'script.calls' }] } };
      const of = (items, via) => { const p = L.sbxPast({ starts: [start(10, { caller: via[0], via })] }, L.sbxHears(items), items); return [p.starts.length, p.unknown.map((u) => u.why).join()].join(); };
      const got = { person: of([script, target], [script.id]), inside: of([through, script, target], [caller.id, script.id]), outside: of([through, target], [caller.id, script.id]), other: of([script, target], ['automation.elsewhere', script.id]) };
      check('0.39.0b16 a call a script made that somebody started is played: no run here makes it; one made in an automation\'s run here, through scripts that are here, is the replay\'s own', got.person === '1,' && got.other === '1,' && got.inside === '0,', got);
      check('0.39.0b16 ... and through a script that isn\'t here, who made the call isn\'t recorded: it is neither played nor passed over, it isn\'t known', got.outside === '0,called', got);
      // (0.39.0b16, an outside audit, 2: what the integration says of a run that waited for hours and then went through a script)
      const long = (more) => { const p = L.sbxPast({ starts: [start(10, { caller: caller.id, via: [caller.id, script.id], ...more })] }, L.sbxHears([through, script, target]), [through, script, target]); return [p.starts.length, p.unknown.map((u) => u.why).join()].join(); };
      const fired = (more) => { const p = L.sbxPast({ events: [{ t: sec(5), type: 'go', data: {}, ...more }], starts: [] }, L.sbxHears([caller, target]), [caller, target]); return [p.events.length, p.unknown.map((u) => u.id + ' ' + u.why).join()].join(); };
      check('0.39.0b16 ... nor is a call of a run that began before the period, or one whose beginning the recorder has cleaned away; an event of such a run isn\'t played either', long({ before: true }) === '0,called' && long({ lost: true }) === '0,called' && long({}) === '0,' && of([script, target], [script.id]) === '1,' && fired({}) === '1,' && fired({ lost: true }) === '0,go sender' && fired({ by: caller.id }) === '0,', [long({ before: true }), long({ lost: true }), long({}), fired({}), fired({ lost: true })]);
    }
  }
  const p1 = await played([press, mq()], past);
  check('past: a recorded press starts what it started; one of their own isn\'t played again; an MQTT button\'s start is, at its time', p1.lamp('saved') === '0:off,60:on,90:off' && p1.h.n === 2 && p1.pe.unknown.length === 0, [p1.lamp('saved'), p1.h.steps]);
  const slow = { id: 'automation.press', cfg: Object.assign({}, press.cfg, { triggers: [{ trigger: 'event', event_type: 'remote', event_data: { button: 'c' } }] }) };
  const p2 = await played([press, mq()], past, [slow, mq()]);
  check('past: the edited version answers the same presses: another button, and the first difference is that press', p2.lamp('edited') === '0:off' && !!p2.r.first && p2.r.first.t === EV0 + 60e3 && p2.r.first.root === 'automation.press', [p2.lamp('edited'), p2.r.first]);
  const asks = await played([press, mq()], past, [press, mq({ conditions: [{ condition: 'state', entity_id: LAMP, state: 'on' }] })]);
  check('past: an edit to what an MQTT button\'s automation asks: the times it was stopped aren\'t kept, so it says so', asks.pe.unknown.map((x) => x.id + x.why).join() === 'automation.mqstopped', asks.pe.unknown);
  const says = (cfg, rec = past, hears) => { const it = [{ id: 'automation.mq', cfg }], x = L.sbxPast(rec, hears || L.sbxHears(it), it); return x.unknown.map((u) => u.why).join() + '|' + x.starts.map((s) => s.ti).join(); };
  const two = { triggers: [{ trigger: 'mqtt', topic: 'x' }, { trigger: 'mqtt', topic: 'z/hall/action', id: 'b' }], actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: 'b' }], sequence: [] }] }] };
  const devs = Object.assign({}, two, { triggers: [{ trigger: 'device', domain: 'mqtt', device_id: 'a', type: 'action', subtype: '1' }, { trigger: 'device', domain: 'mqtt', device_id: 'a', type: 'action', subtype: '2', id: 'b' }] });
  check('past: which of its triggers a start was, by its topic; where nothing says which and it matters, that is said', says(two) === '|1' && says(devs) === 'which|0', [says(two), says(devs)]);
  check('past: what a message carried isn\'t kept: an automation that uses it says so', says(Object.assign({}, mq().cfg, { actions: [{ variables: { x: '{{ trigger.payload_json.v }}' } }] })) === 'carried|0');
  const none = L.sbxPast(null, h1, [press, mq()]), left = L.sbxPast({ events: [], starts: [], left_out: ['remote', 'automation_triggered'] }, h1, [press, mq()]);
  check('past: nobody could ask, or the recorder leaves the kind out: said, of each it matters to', none.unknown.map((x) => x.why).join() === 'unread,unread' && left.unknown.map((x) => x.id + x.why).join() === 'remoteleft,automation_triggeredleft', [none.unknown, left.unknown]);
  // ---- heard by the integration itself (heard.py): messages, webhooks, sentences
  const H = (items, since = { mqtt: sec(-10), trace: sec(-10) }) => ({ events: [], left_out: [], cut: false, from: sec(0), starts: [{ t: sec(90), id: 'automation.mq', source: 'mqtt topic z/hall/action' }], heard: { items, since: { 'automation.mq': since } } });
  const dbl = mq({ triggers: [{ trigger: 'mqtt', topic: 'z/hall/action', payload: 'double' }, { trigger: 'state', entity_id: LAMP, to: 'on', for: 60 }] }), msgs = [{ t: sec(20), k: 'mqtt', topic: 'z/hall/action', payload: 'double' }, { t: sec(89.9), k: 'mqtt', topic: 'z/hall/action', payload: 'single' }];
  const lampOn = { id: 'automation.press', cfg: Object.assign({}, press.cfg, { triggers: [{ trigger: 'time', at: '00:00:00' }, { trigger: 'mqtt', topic: 'z/hall/on' }] }) };
  const hd = await played([lampOn, mq()], { ...H([{ t: sec(10), k: 'mqtt', topic: 'z/hall/on', payload: '' }, msgs[0], { ...msgs[1], t: sec(50) }]), starts: [{ t: sec(50.1), id: 'automation.mq', source: 'mqtt topic z/hall/action' }] }, [lampOn, dbl]);
  check('heard: messages are played themselves, once, so an edit to the payload it waits for is answered by the one that started nothing', hd.lamp('saved') === '0:off,10:on,50:off' && hd.lamp('edited') === '0:off,10:on,20:off' && hd.pe.starts.length === 0 && hd.pe.unknown.length === 0, [hd.lamp('saved'), hd.lamp('edited'), hd.pe]);
  const why = (rec, cfg, edited) => { const it = [{ id: 'automation.mq', cfg }], ed = edited ? [{ id: 'automation.mq', cfg: edited }] : []; return L.sbxPast(rec, L.sbxHears(it.concat(ed)), it, ed); };
  const conds = { conditions: [{ condition: 'state', entity_id: LAMP, state: 'on' }] };
  check('heard: listening began part way, or the edit is to another topic: what its conditions stopped is still said to be missing', why(H(msgs), mq().cfg, mq(conds).cfg).unknown.length === 0 && why(H(msgs, { mqtt: sec(30) }), mq().cfg, mq(conds).cfg).unknown.map((x) => x.why).join() === 'stopped'
    && why(H(msgs), mq().cfg, { ...mq().cfg, triggers: [{ trigger: 'mqtt', topic: 'z/other' }] }).unknown.map((x) => x.why).join() === 'stopped');
  const old = why(H([msgs[0]]), mq({ actions: [{ variables: { x: '{{ trigger.payload_json.v }}' } }] }).cfg), own = why(H([{ ...msgs[1], by: 'automation.mq' }]), mq().cfg), big = why(H([{ t: sec(89.9), k: 'mqtt', topic: 'z/hall/action', big: true }]), mq().cfg);
  check('heard: a start nothing heard explains is played as recorded, and one of their own messages isn\'t played again', old.starts.length === 1 && old.unknown.map((x) => x.why).join() === 'carried' && own.events.length === 0 && big.starts.length === 1 && big.unknown[0].why === 'big', [old, own, big]);
  const hk = { id: 'automation.mq', cfg: { triggers: [{ trigger: 'webhook', webhook_id: 'w1', allowed_methods: ['PUT'] }, { trigger: 'conversation', command: 'lights out' }], conditions: '{{ trigger.platform == "conversation" or trigger.json.go }}', actions: [] } };
  const hs2 = L.sbxPast({ ...H([{ t: sec(5), k: 'webhook', id: 'w1', data: { go: true }, query: { a: '1' } }, { t: sec(6), k: 'say', text: 'lights out' }]), starts: [{ t: sec(5), id: hk.id, source: 'webhook' }] }, L.sbxHears([hk]), [hk]);
  check('heard: a webhook with what it brought, by a method its trigger takes, and a sentence, in the steps a check keeps', JSON.stringify(hs2.events.map((x) => L.pastStep(x))) === JSON.stringify([{ op: 'webhook', id: 'w1', method: 'PUT', data: { go: true }, query: { a: '1' } }, { op: 'say', text: 'lights out' }]) && hs2.starts.length === 0, hs2);
  // (0.39.0b11, U08) which of what was heard set which automation off: by whose run brought it, or its own webhook; one for one
  const hook = (id, wid, more) => ({ id, cfg: { triggers: [Object.assign({ trigger: 'webhook', webhook_id: wid }, more)], actions: [] } }), A1 = hook('automation.a', 'door'), B1 = hook('automation.b', 'door');
  const web = (t, id, who) => Object.assign({ t: sec(t), k: 'webhook', id, data: {} }, who ? { who } : {}), rec = (items, starts) => ({ events: [], left_out: [], cut: false, from: sec(0), starts: starts.map(([t, id]) => ({ t: sec(t), id, source: 'webhook' })), heard: { items, since: {} } });
  const at = (its, r, ed = []) => { const x = L.sbxPast(r, L.sbxHears(its.concat(ed)), its, ed); return [x.events.map((e) => e.step.id).join(), x.starts.map((s) => `${s.id}@${(s.t - EV0) / 1000}`).join(), x.unknown.map((u) => u.why).join()]; };
  check('heard: another automation\'s webhook a second later doesn\'t take the place of a start nothing was heard of', at([A1], rec([web(102, 'sprinkler')], [[101, 'automation.a']])).join('|') === 'sprinkler|automation.a@101|' && at([A1], rec([web(102, 'door', ['automation.other'])], [[101, 'automation.a']]))[1] === 'automation.a@101', at([A1], rec([web(102, 'sprinkler')], [[101, 'automation.a']])));
  check('heard: two quick calls are two starts, and one call that set two automations off is a start of each', at([A1], rec([web(10, 'door'), web(11, 'door')], [[10, 'automation.a'], [11.01, 'automation.a']]))[1] === '' && at([A1], rec([web(10, 'door')], [[10, 'automation.a'], [11.5, 'automation.a']]))[1] === 'automation.a@11.5'
    && at([A1, B1], rec([web(10, 'door', ['automation.a', 'automation.b'])], [[10, 'automation.a'], [10.01, 'automation.b']]))[1] === '', at([A1], rec([web(10, 'door')], [[10, 'automation.a'], [11.5, 'automation.a']])));
  const said = (who) => rec([{ t: sec(10), k: 'say', text: 'lights out', who }], []), sayer = (id) => ({ id, cfg: { triggers: [{ trigger: 'conversation', command: 'lights out' }], actions: [] } });
  check('heard: ... and a sentence said to one isn\'t another\'s', at([sayer('automation.a')], Object.assign(said(['automation.b']), { starts: [{ t: sec(10.4), id: 'automation.a', source: "sentence 'good night'" }] }))[1] === 'automation.a@10.4');
  const methods = (was, now) => { const s = hook('automation.a', 'door', was && { allowed_methods: was }), e = hook('automation.a', 'door', now && { allowed_methods: now }), x = L.sbxPast(rec([web(10, 'door')], []), L.sbxHears([s, e]), [s], [e]); return x.events[0].step.method + ':' + x.unknown.map((u) => u.why).filter((y) => y === 'method').join(); };
  check('heard: how a webhook was called isn\'t kept: it was a way the saved automation takes, and an edit that takes only some of those can\'t be told', methods(null, ['GET']) === 'POST:' && methods(['PUT'], ['PUT', 'POST']) === 'PUT:' && methods(null, ['PUT']) === 'POST:method' && methods(['GET', 'PUT'], ['GET']) === 'GET:method', [methods(null, ['GET']), methods(['PUT'], ['PUT', 'POST']), methods(null, ['PUT']), methods(['GET', 'PUT'], ['GET'])]);
  const waits = L.sbxHears([{ id: 'automation.w', cfg: { triggers: [{ trigger: 'time', at: '05:00' }], actions: [{ wait_for_trigger: [{ trigger: 'mqtt', topic: 'done' }] }] } }]);
  check('heard: a message only a step waits for is asked about too', waits.ask.join() === 'automation.w' && waits.blind.size === 0, waits);
  // a timer the automations start themselves finishes in the sandbox by itself: the record of it isn't a second one
  const TM = 'timer.hall', tm = [{ id: 'automation.press', cfg: Object.assign({}, press.cfg, { actions: [{ action: 'timer.start', target: { entity_id: TM }, data: { duration: 30 } }] }) }, { id: 'automation.done', cfg: { triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: TM } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] } }];
  const eng = new L.Sandbox(Object.assign(opts({ [TM]: S('idle', { duration: '0:00:30' }), 'counter.n': S('0', { step: 1 }), 'automation.press': S('on'), 'automation.done': S('on') }), { items: tm, now: EV0 })), taken = new Set();
  await eng.start();
  for (const s of [{ op: 'event', type: 'remote', data: { button: 'a' } }, { op: 'advance', ms: 30010 }, { op: 'event', type: 'timer.finished', data: { entity_id: TM } }, { op: 'event', type: 'timer.finished', data: { entity_id: TM } }]) if (!L.sbxOwn(eng, s, taken)) await L.sbxDoStep(eng, s);
  check('past: a timer of its own that finished isn\'t finished again by the record; another finishing is another', eng.get('counter.n').state === '2', eng.get('counter.n'));
  const cutH = L.sbxHistory({ [LAMP]: [{ s: 'off', lu: EV0 / 1000 - 10 }, { s: 'on', lu: sec(100) }] }, { inputs: [LAMP], from: EV0, to: EV0 + 600e3, events: [{ t: EV0 + 20e3, type: 'remote', data: {} }], starts: [], short: EV0 + 50e3 });
  check('past: only part of the events read: played as far as they go, and it says it was cut', cutH.cut && cutH.until === EV0 + 50e3 && cutH.steps.map((x) => x.op + (x.ms || '')).join() === 'advance20000,event,advance30000', cutH);
  check('past: a tag keeps what it was read by', JSON.stringify(L.pastStep({ t: 1, type: 'tag_scanned', data: { tag_id: 'x', device_id: 'd' } })) === JSON.stringify({ op: 'tag', tag: 'x', device: 'd' }));
  // ---- 0.39.0b10 what became of the first thing done differently, and where a rule breaks
  {
    const eff = (t, key, sig) => ({ t, key, sig, lid: 'e' + t, e: { kind: 'state', to: sig } }), of = (saved, edited) => { const d = L.cmpDiffs(saved, edited); return { diffs: d, first: d[0] || null }; };
    const moved = (a, b) => { const m = L.cmpMoved(of(a, b)); return m && [m.side, m.x && m.x.sig, m.twin].join(); };
    check('moved: the same thing done earlier than as saved, and when that was', moved([eff(30, 'l', 'on')], [eff(10, 'l', 'on')]) === 'edited,on,30', moved([eff(30, 'l', 'on')], [eff(10, 'l', 'on')]));
    check('moved: ... and later', moved([eff(10, 'l', 'on')], [eff(30, 'l', 'on')]) === 'saved,on,30', moved([eff(10, 'l', 'on')], [eff(30, 'l', 'on')]));
    check('moved: something only one of the two does has no other time', moved([], [eff(10, 'l', 'on')]) === 'edited,on,' && moved([eff(10, 'l', 'on')], []) === 'saved,on,');
    check('moved: something else done at the same moment is each version\'s own', moved([eff(10, 'l', 'off')], [eff(10, 'l', 'on')]) === 'both,,');
    check('moved: the same thing of another, or another thing of the same, isn\'t it moved; nothing different is nothing', moved([eff(30, 'k', 'on'), eff(40, 'l', 'off')], [eff(10, 'l', 'on')]) === 'edited,on,' && moved([], []) === null, moved([eff(30, 'k', 'on'), eff(40, 'l', 'off')], [eff(10, 'l', 'on')]));
    const row = (outcome, at, to) => ({ outcome, x: { k: outcome + at }, saved: null, edited: at == null ? { ok: false } : { ok: false, at, to } });
    const br = L.cmpBreak({ rows: [row('same', 5, 6), row('broken', 40, 50), row('broken', 20, 30), row('broken', null)] }, 'edited', ['broken']);
    check('break: where it breaks first, of the rows asked about that say when', !!br && br.t === 20 && br.to === 30 && L.cmpBreak({ rows: [row('broken', null)] }, 'edited', ['broken']) === null && L.cmpBreak({ rows: [row('broken', 20, 30)] }, 'saved', ['broken']) === null, br);
  }
  // ---- 0.39.0b12, an outside audit
  {
    const AWAY = 'input_boolean.away', TH = 'climate.study', A = 'automation.a', LAMP = 'light.den', T1 = C.startedAt, sec = (n) => T1 + n * 1000;
    // a period of history: rows: [[second, state, attributes]] of an entity; what the saved automation did there is left out, the rest is played on both
    // (0.39.0b16) more: other automations of the function, the same in both versions; whoseOf: whose the changes of the entities in `also` were;
    // starts: the starts Home Assistant recorded that nothing in the record brings about ([second, automation]: by hand)
    const hist = async (id, rows, acts, { start = [], expect = [], first, states = {}, cond, rec, also = {}, whose = [], more = [], whoseOf = {}, starts = [] } = {}) => {
      const R = (t, s, a) => ({ s, a: a || {}, lu: sec(t) / 1000 }), items = (x) => [{ id: A, cfg: { triggers: [{ trigger: 'time', at: hms(first) }], conditions: cond ? [cond] : [], actions: x } }, ...more];
      const who = (l) => l.map(([t, by, run]) => [sec(t) / 1000, by, run == null ? null : sec(run) / 1000]), pe = L.sbxPast({ events: [], starts: starts.map(([t, sid]) => ({ t: sec(t) / 1000, id: sid, source: '' })), heard: { items: [], since: {} } }, L.sbxHears(items(acts[0])), items(acts[0]), items(acts[1] || acts[0]));
      const H = L.sbxHistory(Object.fromEntries(Object.entries(Object.assign({ [id]: rows }, also)).map(([k, l]) => [k, l.map((r) => R(...r))])), { inputs: [id, ...Object.keys(also)], outputs: [], autos: [A, ...more.map((x) => x.id)], from: T1, to: sec(600), events: pe.events, starts: pe.starts, whose: Object.assign({ [id]: who(whose) }, Object.fromEntries(Object.entries(whoseOf).map(([k, l]) => [k, who(l)]))) }), o = opts(Object.assign({ [id]: S(rows[0][1], rows[0][2]), [A]: S('on') }, Object.fromEntries(more.map((x) => [x.id, S('on')])), Object.fromEntries(Object.entries(also).map(([k, l]) => [k, S(l[0][1], l[0][2])])), states));
      const raw = { id: 'h', name: '', at: T1, start: Object.assign({}, H.start, states), items: [A, ...more.map((x) => x.id)], steps: H.steps, answers: [], expect }, c = await L.cmpOwnOut(raw, Object.assign({}, o, { items: items(acts[0]) }), new Set([id, ...Object.keys(whoseOf)]));
      const r = L.cmpPut(c, await L.cmpRun(c, o, { items: items(acts[0]) }), await L.cmpRun(c, o, { items: items(acts[1] || acts[0]) }));
      return { own: c.own, told: c.told, took: c.took, apart: c.apart, unknown: pe.unknown, c, sets: c.steps.filter((s) => s.op === 'set').map((s) => [s.state, s.attrs]), r: rec ? L.cmpRecordPut(r, raw, c.took) : r };
    };
    const hms = (n) => { const p = L.tzParts(sec(n), C.ZONE); return [p.h, p.mi, p.s].map((x) => String(x).padStart(2, '0')).join(':'); };
    const heat = (fan, more) => Object.assign({ fan_mode: fan, fan_modes: ['auto', 'low', 'high'], temperature: 20 }, more), fanTo = (m) => [{ action: 'climate.set_fan_mode', target: { entity_id: TH }, data: { fan_mode: m } }], dim = (n) => [{ action: 'light.turn_on', target: { entity_id: LAMP }, data: { brightness: n } }];
    const rule = [{ k: 'atmost', id: TH, attr: 'fan_mode', is: 'high', secs: 5 }];
    // (0.39.0b16) whose a change was, as Home Assistant recorded it, comes before what it looks like
    {
      const J = JSON.stringify, B = 'automation.b', on = (n) => ['on', { brightness: n }], L0 = [0, ...on(0)], fan = (whose, more) => hist(TH, [[0, 'heat', heat('low')], [45, 'heat', heat('high', more)]], [fanTo('high'), fanTo('auto')], { first: 30, whose });
      const looks = await fan([]), person = await fan([[45, 'user']]), other = await fan([[45, B, 44]], { temperature: 22 });
      check('0.39.0b16 whose: a person put the fan on just what the automation had set: it stays, for both, where by its looks it was the automation\'s', looks.sets.length === 0 && looks.took[0].by === null && J(person.sets) === '[[null,{"fan_mode":"high"}]]' && person.own === 0 && !person.took.length && person.r.edited.eng.get(TH).attributes.fan_mode === 'high', [looks.sets, person]);
      check('0.39.0b16 whose: another automation\'s change is what it changed, and no more', J(other.sets) === '[[null,{"fan_mode":"high","temperature":22}]]' && other.told === 0, other.sets);
      const more = await hist(TH, [[0, 'heat', heat('low')], [30.2, 'heat', heat('high')], [60, 'heat', heat('high', { temperature: 22 })]], [fanTo('high'), fanTo('auto')], { first: 30, whose: [[30.2, A, 30.1], [60, 'user']] });
      check('0.39.0b16 whose: ... so the edited version keeps its own fan beside the setpoint a person put', J(more.sets) === '[[null,{"temperature":22}]]' && more.told === 1 && more.own === 1 && more.r.edited.eng.get(TH).attributes.fan_mode === 'auto', more.sets);
      const round = await hist(LAMP, [L0, [30.3, ...on(127)]], [dim(128)], { first: 30, whose: [[30.3, A, 30.2]] }), round0 = await hist(LAMP, [L0, [30.3, ...on(127)]], [dim(128)], { first: 30 });
      check('0.39.0b16 whose: a lamp that makes 127 of 128 did as it was told: theirs by the record, where by its looks it was somebody\'s', !round.sets.length && round.took[0].by === A && round.took[0].to === 128 && round.took[0].way && round0.sets.length === 1, [round.took, round0.sets]);
      const then = await hist(LAMP, [L0, [30.3, ...on(128)]], [dim(128)], { first: 300, whose: [[30.3, A, 30.2]] });
      check('0.39.0b16 whose: a run that doesn\'t come about here (by hand, or as the automation was then) isn\'t done again by either: what it did stays', then.sets.length === 1 && then.own === 0, then.sets);
      const byHand = await hist(LAMP, [L0, [30.3, ...on(128)], [200, ...on(90)]], [dim(128)], { first: 30, whose: [[30.3, A, 30.2], [200, A, 199.9]] }), slowly = await hist(LAMP, [L0, [52, ...on(128)]], [dim(128)], { first: 30, whose: [[52, A, 51.5]] }), far = await hist(LAMP, [L0, [200, ...on(128)]], [dim(128)], { first: 30, whose: [[200, A, 199.9]] }), twice = await hist(LAMP, [L0, [30.3, ...on(128)], [40, ...on(0)], [50, ...on(128)]], [dim(128)], { first: 30, whose: [[30.3, A, 30.2], [40, 'user'], [50, A, 49.9]] });
      // (0.39.0b16, an outside audit, E: `slowly` was taken for the run at :30, twenty seconds before it. Nothing says that it is)
      check('0.39.0b16 whose: ... nor is one more run of it, after the one that does, or one that begins twenty seconds after the only start here: each stays, and is said', J(byHand.sets) === '[[null,{"brightness":90}]]' && byHand.told === 1 && byHand.apart.length === 1 && far.sets.length === 1 && slowly.sets.length === 1 && slowly.told === 0 && slowly.apart.length === 1 && slowly.apart[0].by === A && J(twice.sets) === '[[null,{"brightness":0}],[null,{"brightness":128}]]' && !round.apart.length, [byHand.sets, far.sets, slowly.sets, slowly.apart, twice.sets]);
      // (two runs of it in the record a second apart, and one start here: one of them is that start, and the other stays)
      const pair2 = await hist(LAMP, [L0, [30.3, ...on(128)], [31.2, ...on(0)], [31.6, ...on(128)]], [dim(128)], { first: 30, whose: [[30.3, A, 30.2], [31.2, 'user'], [31.6, A, 31.5]] });
      check('0.39.0b16 whose: ... one start here stands for one run in the record, not for two that began within a moment of it', J(pair2.sets) === '[[null,{"brightness":0}],[null,{"brightness":128}]]' && pair2.told === 1 && pair2.apart.length === 1, [pair2.sets, pair2.told, pair2.apart]);
      // the audit's own: the lamp is at 128 already, so the run at :30 leaves no row. A person dims it at :45, and at 1:10 the automation is run by
      // hand, which the record has as its doing. Taken for the run at :30, that row was left out of both versions, and the lamp stayed at 10
      const E = [[0, ...on(128)], [45, ...on(10)], [70.3, ...on(128)]], EW = [[45, 'user'], [70.3, A, 70]], lampOf = (x, v) => x.r[v].eng.get(LAMP).attributes.brightness;
      const bare = await hist(LAMP, E, [dim(128), dim(200)], { first: 30, whose: EW }), hand = await hist(LAMP, E, [dim(128), dim(200)], { first: 30, whose: EW, starts: [[70, A]] });
      check('0.39.0b16 (E) what a run did that no run here is known to be stays as it was recorded, for both versions, and is said: it isn\'t given to the nearest start', J(bare.sets) === '[[null,{"brightness":10}],[null,{"brightness":128}]]' && bare.apart.length === 1 && bare.told === 0 && lampOf(bare, 'saved') === 128, [bare.sets, bare.apart, bare.told]);
      check('0.39.0b16 (E) ... and a start by hand that Home Assistant recorded is played: each version does then what it does, and the row is that run\'s', J(hand.sets) === '[[null,{"brightness":10}]]' && hand.told === 1 && !hand.apart.length && lampOf(hand, 'saved') === 128 && lampOf(hand, 'edited') === 200 && hand.c.steps.some((s) => s.op === 'run' && s.id === A && s.conds === false), [hand.sets, hand.told, hand.apart, lampOf(hand, 'saved'), lampOf(hand, 'edited')]);
      // one that is early here by as much as what set it off: a switch of theirs that the record has four seconds later starts another automation
      const SW = 'switch.s', B2 = 'automation.b2', chain = (t, run) => hist(LAMP, [[0, ...on(0)], [t, ...on(128)]], [[{ action: 'switch.turn_on', target: { entity_id: SW } }]], { first: 30, whose: [[t, B2, run]], also: { [SW]: [[0, 'off'], [34, 'on']] }, whoseOf: { [SW]: [[34, A, 30.1]] }, more: [{ id: B2, cfg: { triggers: [{ trigger: 'state', entity_id: SW, to: 'on' }], actions: dim(128) } }] });
      const slow = await chain(34.6, 34.1), not = await chain(50.5, 50);
      check('0.39.0b16 (E) ... one that begins here earlier by just as much as what set it off (a switch the record has four seconds later) is that run; by any other time it isn\'t', !slow.sets.length && slow.told === 2 && !slow.apart.length && not.sets.length === 1 && not.told === 1 && not.apart.length === 1 && not.apart[0].by === B2, [slow.sets, slow.told, slow.apart, not.sets, not.told, not.apart]);
      const conds = await hist(LAMP, E, [dim(128), dim(128)], { first: 30, whose: EW, starts: [[70, A]], cond: { condition: 'state', entity_id: LAMP, state: 'off' } }), cfg = (c2) => [{ id: A, cfg: { triggers: [{ trigger: 'time', at: '06:00:00' }], conditions: c2, actions: dim(128) } }];
      const edit = L.sbxPast({ events: [], starts: [{ t: sec(70) / 1000, id: A, source: '' }, { t: sec(30) / 1000, id: A, source: 'time' }], heard: { items: [], since: {} } }, L.sbxHears(cfg([])), cfg([]), cfg([{ condition: 'state', entity_id: LAMP, state: 'on' }]));
      check('0.39.0b16 (E) ... its conditions aren\'t asked then, as in Home Assistant (the lamp is on, and it runs all the same); where the edit is to them, that they may have been is said', !hand.unknown.length && !conds.unknown.length && lampOf(conds, 'saved') === 128 && conds.told === 1 && JSON.stringify(edit.unknown) === `[{"id":"${A}","why":"hand"}]` && edit.starts.length === 1 && edit.starts[0].hand === true && L.pastStep(edit.starts[0]).conds === false, [hand.unknown, conds.unknown, edit]);
      // (the same, of every time there is: a row of a run that began any number of seconds away from the only start here is never that start's)
      const away = [];
      for (const d of [-25, -9, -3, 3, 9, 20, 41, 59, 61, 90]) { const x = await hist(LAMP, [L0, [30.3 + d, ...on(128)]], [dim(128)], { first: 30, whose: [[30.3 + d, A, 30.2 + d]] }); if (x.sets.length !== 1 || x.apart.length !== 1 || x.told !== 0) away.push(d); }
      check('0.39.0b16 (E) ... and so for a run that began any time before or after the only start here: none of them is that start\'s', !away.length, away);
      const off = await hist(LAMP, [L0, [45, 'off', {}]], [dim(128)], { first: 30, whose: [[45, 'user']] });
      check('0.39.0b16 whose: turned off by a person, it is off in both', off.sets.length === 1 && off.sets[0][0] === 'off' && off.r.edited.eng.get(LAMP).state === 'off', off.sets);
      const side = await hist(LAMP, [L0, [30.3, 'on', { brightness: 128, effect: 'glow' }]], [dim(128)], { first: 30, whose: [[30.3, A, 30.2]] });
      check('0.39.0b16 whose: what a run brought with it that isn\'t played here is kept', J(side.sets) === '[[null,{"effect":"glow"}]]' && side.took.length === 1 && side.told === 0, [side.sets, side.told]);
      const later = await hist(LAMP, [L0, [400, ...on(128)]], [dim(128)], { first: 30, whose: [[400, A, 30.2]] });
      check('0.39.0b16 whose: known to be theirs, it is never "maybe somebody else\'s", however late', later.took.length === 1 && !later.took[0].late && later.took[0].by === A && !later.sets.length, later.took);
      check('0.39.0b16 whose: nothing of it is left in the steps that are played', !J(round.c.steps.concat(then.c.steps, person.c.steps, off.c.steps)).includes('"who"'));
      const bright = [{ k: 'atmost', id: LAMP, attr: 'brightness', is: '60', secs: 5 }], up = [L0, [31, ...on(60)], [50, ...on(200)]];
      const known = await hist(LAMP, up, [dim(200)], { first: 30, expect: bright, rec: true, whose: [[31, A, 30.2], [50, A, 30.2]] }), some = await hist(LAMP, up, [dim(200)], { first: 30, expect: bright, rec: true, whose: [[31, A, 30.2]] });
      check('0.39.0b16 whose: a rule the record had broken on the way there can\'t be told, and it is known whose doing it was only where all of it is', known.r.rows[0].outcome === 'cant' && known.r.rows[0].rec.as.by === A && some.r.rows[0].outcome === 'cant' && some.r.rows[0].rec.as.by === null, [known.r.rows, some.r.rows]);
    }
    // (B04) a fan put on high by hand, while the thermostat stays "heat" and the automation is held up by its condition
    const hand = await hist(TH, [[0, 'heat', heat('low')], [10, 'heat', heat('high')], [60, 'heat', heat('low')]], [fanTo('low')], { first: 300, expect: rule, states: { [AWAY]: S('on') }, cond: { condition: 'state', entity_id: AWAY, state: 'off' } });
    check('0.39.0b12 (B04) history: a fan put on high by hand stays, in both versions: the rule was broken already, for those fifty seconds', JSON.stringify(hand.sets) === '[[null,{"fan_mode":"high"}],[null,{"fan_mode":"low"}]]' && hand.own === 0 && hand.r.outcome === 'already' && hand.r.rows[0].saved.at === sec(10) && hand.r.rows[0].saved.to === sec(60), [hand.sets, hand.r.rows]);
    // the automation's own: gone, the attribute as it set it
    const own = await hist(TH, [[0, 'heat', heat('low')], [30.2, 'heat', heat('high')]], [fanTo('high'), fanTo('auto')], { first: 30 });
    check('0.39.0b12 (B04) ... what the automation set is its own, so the edited one sets its own instead', own.sets.length === 0 && own.own === 1 && own.r.edited.eng.get(TH).attributes.fan_mode === 'auto', [own.sets, own.own]);
    // both at once: what it set goes, what a hand did stays
    const both = await hist(TH, [[0, 'heat', heat('low')], [30.2, 'heat', heat('high', { temperature: 23 })]], [fanTo('high'), fanTo('auto')], { first: 30 });
    check('0.39.0b12 (B04) ... in one change of both, only the setpoint a hand put', JSON.stringify(both.sets) === '[[null,{"temperature":23}]]' && both.r.edited.eng.get(TH).attributes.fan_mode === 'auto', both.sets);
    const less = await hist(TH, [[0, 'heat', heat('low', { preset_mode: 'eco' })], [30, 'heat', heat('low')]], [fanTo('high')], { first: 300 });
    check('0.39.0b12 (B04) ... an attribute that went is one that went', JSON.stringify(less.sets) === '[[null,{"preset_mode":null}]]', less.sets);
    // a light that fades up reports what lies between: its own way, not a hand's; a hand's later is one
    const fade = await hist(LAMP, [[0, 'off'], [30.1, 'on', { brightness: 5 }], [31, 'on', { brightness: 60 }], [32, 'on', { brightness: 128 }], [300, 'on', { brightness: 10 }]], [dim(128), dim(220)], { first: 30 });
    check('0.39.0b12 (B04) ... a light on its way to the brightness it was given isn\'t dimmed by anybody: the edited one gets its own; a hand\'s later does it to both', JSON.stringify(fade.sets) === '[[null,{"brightness":10}]]' && fade.own === 3 && L.cmpValued(fade.r).some((v) => v.attr === 'brightness' && v.saved === '128' && v.edited === '220'), [fade.sets, fade.own, L.cmpValued(fade.r)]);
    // 0.39.0b13 (an outside audit, C02): who did it, once what the automation set was there
    const over = (last, more = []) => hist(TH, [[0, 'heat', heat('auto')], [10.1, 'heat', heat('low')], [20, 'heat', heat('high')], [last, 'heat', heat('low')], ...more], [fanTo('low'), fanTo('auto')], { first: 10, expect: rule }), late = [await over(45), await over(69), await over(71)];
    check('0.39.0b13 (C02) a fan put on high after it was on what the automation set is a hand\'s, and so is the way back, however soon', late.every((x, i) => x.own === 1 && x.r.outcome === 'already' && x.r.rows[0].saved.at === sec(20) && x.r.rows[0].saved.to === sec([45, 69, 71][i])), late.map((x) => [x.own, x.sets, x.r.outcome]));
    const first = await hist(TH, [[0, 'heat', heat('auto')], [15, 'heat', heat('high')], [30, 'heat', heat('low')]], [fanTo('low'), fanTo('auto')], { first: 10, expect: rule });
    check('0.39.0b13 (C02) ... nor is one fan mode on the way to another, before that', JSON.stringify(first.sets[0]) === '[null,{"fan_mode":"high"}]' && first.r.outcome === 'already', [first.sets, first.r.outcome]);
    const back = await hist(LAMP, [[0, 'off'], [30.1, 'on', { brightness: 128 }], [31, 'on', { brightness: 40 }], [32, 'on', { brightness: 128 }], [50, 'on', { brightness: 60 }], [55, 'on', { brightness: 128 }]], [dim(128), dim(220)], { first: 30 });
    check('0.39.0b13 (C02) a light that says at once it is there and then tells the way is on its own way; dimmed and back a while later is a hand\'s', back.own === 3 && back.sets.map((x) => x[1].brightness).join() === '60,128', [back.own, back.sets]);
    const past = await hist(LAMP, [[0, 'on', { brightness: 20 }], [31, 'on', { brightness: 250 }], [32, 'on', { brightness: 128 }]], [dim(128)], { first: 30 });
    check('0.39.0b13 (C02) ... and brighter than what it was set to isn\'t on the way there', past.sets.length === 2 && past.sets[0][1].brightness === 250, past.sets);
    const slow = await hist(LAMP, [[0, 'off'], [100, 'on', { brightness: 60 }], [330, 'on', { brightness: 128 }]], [[{ action: 'light.turn_on', target: { entity_id: LAMP }, data: { brightness: 128, transition: 300 } }]], { first: 30 });
    check('0.39.0b13 (C02) ... for as long as it was told to take', slow.sets.length === 0 && slow.own === 2, slow.sets);
    check('0.39.0b13 (C02) what is left out is said, with when, and whether it is just that or on its way', back.took.filter((x) => x.attr === 'brightness').map((x) => [(x.t - T1) / 1000, x.v, x.to, x.way].join(':')).join() === '30.1:128:128:false,31:40:128:true,32:128:128:false', back.took);
    // what the record itself says of a rule, whoever did it
    const bright = [{ k: 'atmost', id: LAMP, attr: 'brightness', is: '40', secs: 5 }], recd = await hist(LAMP, [[0, 'on', { brightness: 10 }], [31, 'on', { brightness: 40 }], [50, 'on', { brightness: 128 }]], [dim(128)], { first: 30, expect: bright, rec: true });
    check('0.39.0b13 (C02) a rule broken in the record by what was taken for the automation\'s own way can\'t be told: it never "didn\'t come up"', recd.r.outcome === 'cant' && !!recd.r.rows[0].rec && !!recd.r.rows[0].rec.as && recd.r.rows[0].rec.as.way === true && recd.r.rows[0].rec.at === sec(31) && recd.r.rows[0].rec.to === sec(50), [recd.r.outcome, recd.r.rows]);
    const other = await hist(LAMP, [[0, 'off'], [30.1, 'on', { brightness: 128 }], [31, 'on', { brightness: 40 }], [50, 'on', { brightness: 128 }]], [dim(128)], { first: 300, expect: [{ k: 'atmost', id: LAMP, is: 'on', secs: 5 }], rec: true });
    check('0.39.0b13 (C02) ... and one that a version breaks as recorded is said once', other.r.outcome === 'already' && !other.r.rows[0].rec, [other.r.outcome, other.r.rows]);
    // (after 0.39.0b13, an outside audit, D01) what the replays take for granted decides, not when the change left out was: away came on at 33
    {
      const soon = (secs) => [{ k: 'within', id: LAMP, attr: 'brightness', is: '128', other: AWAY, otherIs: 'on', secs }], away = { [AWAY]: [[0, 'off'], [33, 'on']] };
      const said = async (rows, secs, more = {}) => { const x = await hist(LAMP, [[0, 'on', { brightness: 10 }], ...rows.map(([t, b, a]) => [t, 'on', Object.assign({ brightness: b }, a)])], [more.acts || dim(128)], Object.assign({ first: 30, expect: soon(secs), rec: true, also: away }, more)), q = x.r.rows[0]; return [x.r.outcome, q.rec ? (q.rec.as ? (q.rec.as.way ? 'way' : q.rec.as.brief ? 'brief' : 'slow') : 'other') : '-', x.r.edited.res[0].ok].join(); };
      const from = { before: await said([[31, 60], [59, 128]], 5), at31: await said([[31, 40], [39, 128]], 2), at34: await said([[34, 40], [39, 128]], 2) }, end = await said([[30.2, 128], [31, 60]], 5);
      check('0.39.0b14 (D01) a value left out from before Away turned on, and still so, is what the recorded rule was broken by: it can\'t be told, as with one from after it', Object.values(from).every((x) => x === 'cant,way,true'), from);
      check('0.39.0b14 (D01) ... one that never went on to what they set is on no way there: it is played, and the rule was broken already', end === 'already,-,false', end);
      const calm = { over: await said([[31, 40], [32, 128]], 2), other: await said([[30.2, 128, { color_temp_kelvin: 3000 }], [31, 128, { color_temp_kelvin: 3500 }], [40, 128, { color_temp_kelvin: 4000 }]], 2, { acts: [{ action: 'light.turn_on', target: { entity_id: LAMP }, data: { brightness: 128, color_temp_kelvin: 4000 } }] }) };
      check('0.39.0b14 (D01) ... one that was over before Away turned on, or of something the rule isn\'t about, changes nothing', Object.values(calm).every((x) => x === 'same,-,true'), calm);
      // (after 0.39.0b14, an outside audit, E01) that moment is measured from the command, not from the rule
      const still = (secs) => [{ k: 'apart', id: LAMP, attr: 'brightness', is: '10', other: AWAY, otherIs: 'on', secs }], at90 = { [AWAY]: [[0, 'off'], [90, 'on']] };
      const far = { strict: await said([[91, 128]], 0, { expect: still(0), also: at90 }), six: await said([[96, 128]], 5, { also: at90 }), eight: await said([[98, 128]], 5, { also: at90 }), nine: await said([[39, 128]], 5), ten: await said([[595, 128]], 5, { also: { [AWAY]: [[0, 'off'], [585, 'on']] } }) };
      check('0.39.0b15 (E01) seen a minute after the command, a change within two seconds of what the rule allows is no device\'s moment: it can\'t be told', Object.values(far).every((x) => x === 'cant,slow,true'), far);
      const now = { [AWAY]: [[0, 'off'], [29, 'on']] }, soonAfter = { zero: await said([[30.4, 128]], 0, { expect: still(0), also: { [AWAY]: [[0, 'off'], [30.2, 'on']] } }), some: await said([[30.4, 128]], 1, { expect: still(1), also: now }) };
      check('0.39.0b15 (E01) ... and "not even for a moment" has none of its own, where a rule with a time has', soonAfter.zero === 'cant,slow,true' && soonAfter.some === 'same,brief,true', soonAfter);
      const took = async (t1) => (await hist(LAMP, [[0, 'on', { brightness: 10 }], [t1, 'on', { brightness: 128 }]], [dim(128)], { first: 30 })).took.filter((x) => x.attr === 'brightness').map((x) => x.late).join();
      check('0.39.0b15 (E01) ... what is left out says so when it was only seen much later', (await took(30.4)) === 'false' && (await took(500)) === 'true', [await took(30.4), await took(500)]);
      // 0.39.0b16 (an outside audit, F04) whose value the record is held to: the saved version's, which the edited one may not set, or not then
      const held = async (edited) => { const x = await hist(LAMP, [[0, 'on', { brightness: 10 }], [45, 'on', { brightness: 128 }]], [dim(128), edited], { first: 30, expect: still(5), rec: true, also: away }), as = (x.r.rows[0].rec || {}).as || {}; return [as.both, as.then, as.to].join(); };
      const whose = { same: await held(dim(128)), value: await held(dim(100)), time: await held([{ delay: 1 }, ...dim(128)]) };
      check('0.39.0b16 (F04) what the record is held to is both versions\' only where both set that value at that moment; else it is said what the edited one has then', whose.same === 'true,128,128' && whose.value === 'false,100,128' && whose.time === 'false,10,128', whose);
      { // of a lamp that comes on again and again, only the third time is another: two scenarios, though the first of everything is the same in both
        const blink = (third) => { const at = { on: [[0, 5000], [20000, 5000], [third, 5000]], off: [[5000, 15000], [25000, 15000], [45000, 5000]] }; return { t0: 0, did: [], held: { 'light.l': { id: 'light.l', own: true, in: { on: { at: at.on }, off: { at: at.off } } } } }; };
        check('0.39.0b16 what a scenario came to is every time something was so, not only the first', L.wholeSig(blink(40000)) === L.wholeSig(blink(40400)) && L.wholeSig(blink(40000)) !== L.wholeSig(blink(43000)));
      }
      const late = { slow: await said([[45, 128]], 5), brief: await said([[40.4, 128]], 0, { first: 40, also: {}, expect: [{ k: 'atmost', id: LAMP, attr: 'brightness', is: '10', secs: 40 }] }) };
      check('0.39.0b14 (D01) ... a light that only took long to get there can\'t be told either; the moment a device takes to answer decides nothing', late.slow === 'cant,slow,true' && late.brief === 'same,brief,true', late);
    }
    // (D05) a color is on its way when all of it is
    {
      const RED = [200, 0, 0], paint = (k, v) => [{ action: 'light.turn_on', target: { entity_id: LAMP }, data: { [k]: v } }];
      const seen = async (k, a, mid, b, more) => { const m = k.slice(0, -6), of = (v) => ({ [k]: v, supported_color_modes: [m], color_mode: m, brightness: 255 }), x = await hist(LAMP, [[0, 'on', of(a)], [31, 'on', of(mid)], [60, 'on', of(b)]], [paint(k, b), paint(k, more || a)], { first: 30, expect: [{ k: 'atmost', id: LAMP, attr: k, is: L.attrStr(mid), secs: 5 }], rec: true }); return [x.sets.map((q) => JSON.stringify(q[1][k])).join(' '), JSON.stringify(x.r.edited.eng.get(LAMP).attributes[k]), x.r.outcome].join(' | '); };
      const green = [await seen('rgb_color', [50, 0, 0], [0, 200, 0], RED), await seen('rgb_color', [50, 0, 0], [0, 200, 1], RED)];
      check('0.39.0b14 (D05) green isn\'t a step from red to a brighter red, whatever its blue: it stays in both versions, and the rule was broken already', green[0].startsWith('[0,200,0]') && green[1].startsWith('[0,200,1]') && green.every((x) => x.endsWith('already')), green);
      const mid = await seen('rgb_color', [50, 0, 0], [125, 0, 0], RED);
      check('0.39.0b14 (D05) ... a red between them is one: left out, and the edited version ends as it set it', mid === ' | [50,0,0] | cant', mid);
      const white = [await seen('rgbw_color', [0, 0, 0, 50], [0, 0, 0, 120], [0, 0, 0, 200]), await seen('rgbw_color', [0, 0, 0, 50], [0, 200, 0, 120], [0, 0, 0, 200])], hue = [await seen('hs_color', [350, 100], [359, 100], [10, 100]), await seen('hs_color', [350, 100], [180, 100], [10, 100])];
      check('0.39.0b14 (D05) ... so with white beside it, and with a hue that goes on past 359', white[0].startsWith(' |') && white[1].startsWith('[0,200,0,120]') && hue[0].startsWith(' |') && hue[1].startsWith('[180,100]'), [white, hue]);
    }
    // (B05) open at 45 and open at 100 are both "open"
    const CV = 'cover.blind', move = (id, n) => [{ action: `${id.split('.')[0]}.set_${id.split('.')[0]}_position`, target: { entity_id: id }, data: { position: n } }];
    const pos = async (id, from, a, b) => {
      const st = { [id]: S(from ? 'open' : 'closed', { current_position: from, supported_features: 15 }), [AWAY]: S('off'), [A]: S('on') }, o = opts(st), it = (x) => [{ id: A, cfg: { triggers: [{ trigger: 'state', entity_id: AWAY, to: 'on' }], actions: move(id, x) } }];
      const c = L.cleanCheck({ id: 'c', name: 'c', at: T1, items: [A], start: st, answers: [], steps: [{ op: 'set', id: AWAY, state: 'on' }, { op: 'advance', ms: 1000 }], expect: [{ k: 'state', id, state: 'open' }] }), r = L.cmpPut(c, await L.cmpRun(c, o, { items: it(a) }), await L.cmpRun(c, o, { items: it(b) }));
      return [r.outcome, !!r.first, L.cmpValued(r).map((v) => [v.saved, v.edited].join('>')).join(), L.reachLook(r.edited.eng).out.attrs.map((x) => x.attrs.current_position).join()].join('|');
    };
    const P = [await pos(CV, 45, 45, 100), await pos(CV, 45, 100, 45), await pos(CV, 0, 45, 100), await pos('valve.garden', 45, 45, 100), await pos(CV, 45, 100, 100)];
    check('0.39.0b12 (B05) a blind (or a valve) opened to 100 instead of 45 does another thing, though both pass "ends open", and what is kept says how far', P[0] === 'same|true|45>100|100' && P[1] === 'same|true|100>45|' && P[2] === 'same|true|45>100|100' && P[3] === 'same|true|45>100|100' && P[4] === 'same|false||100', P);
    const sig = (key, to, attrs) => Object.keys((L.effectOf({ kind: 'state', key, from: 'x', to, attrs }) || { attrs: {} }).attrs).join();
    check('0.39.0b12 (B05) ... a setpoint of 0 beside "off" says something; a light\'s brightness of 0, a fan\'s and a closed blind\'s say only that again', sig(TH, 'off', { temperature: 0 }) === 'temperature' && sig(LAMP, 'off', { brightness: 0 }) === '' && sig('fan.a', 'off', { percentage: 0 }) === '' && sig(CV, 'closed', { current_position: 0 }) === '');
    // (B10) a replay cut short plays all of the last moment, and says of each thing what of it was played
    const RW = (t, s) => ({ s, a: {}, lu: sec(t) / 1000 }), tie = (max) => L.sbxHistory({ [AWAY]: [RW(0, 'off'), RW(5, 'on'), RW(9, 'off')] }, { inputs: [AWAY], outputs: [], autos: [A], from: T1, to: sec(60), starts: [{ t: sec(5), id: A, ti: 0 }, { t: sec(20), id: A, ti: 0 }], max });
    const cut = tie(1), all = tie(100), told = (h) => [h.n, h.starts, h.startsOf.map((x) => x.n).join(), h.cover[0].n, h.cut, h.steps.filter((s) => s.op !== 'advance').length, (h.until - T1) / 1000].join('|');
    check('0.39.0b12 (B10) a change and a start at the same moment, with room for one: both are played, both are counted, and nothing else is', told(cut) === '2|1|1|1|true|2|5' && told(all) === '4|2|2|2|false|4|60', [told(cut), told(all)]);
    // (B10) ... and from when what isn't a state is kept, of each kind an automation listens for
    const mixed = { id: A, cfg: { triggers: [{ trigger: 'webhook', webhook_id: 'w' }, { trigger: 'mqtt', topic: 't' }], actions: [] } }, only = { id: 'automation.b', cfg: { triggers: [{ trigger: 'webhook', webhook_id: 'w' }], actions: [] } }, from = (since) => L.sbxHeardFrom(L.sbxHears([mixed, only]), { heard: { items: [], since } }, T1).map((x) => [x.id.slice(11), x.kind, x.t == null ? 'never' : (x.t - T1) / 1000].join()).join(' ');
    check('0.39.0b12 (B10) from when messages and calls are kept is told by kind, for those not kept all along; one nobody listens for is kept never', from({ [A]: { trace: sec(300) / 1000, mqtt: sec(600) / 1000 }, 'automation.b': { trace: sec(-5) / 1000 } }) === 'a,trace,300 a,mqtt,600' && from({ [A]: { mqtt: sec(-9) / 1000 } }) === 'a,trace,never b,trace,never', [from({ [A]: { trace: sec(300) / 1000, mqtt: sec(600) / 1000 } }), from({ [A]: { mqtt: sec(-9) / 1000 } })]);
    // (B11) a way of calling its webhook that the edit takes and the saved automation didn't left no trace
    const hook = (m, more) => ({ id: A, cfg: { triggers: [Object.assign({ trigger: 'webhook', webhook_id: 'w' }, m && { allowed_methods: m }, more)], actions: [] } });
    const opened = (was, now, calls = 0) => { const s = [was], e = [now], x = L.sbxPast({ events: [], starts: [], left_out: [], from: T1 / 1000, heard: { since: { [A]: { trace: T1 / 1000 - 9 } }, items: Array.from({ length: calls }, (_, i) => ({ t: sec(i) / 1000, k: 'webhook', id: 'w', data: {}, who: [A] })) } }, L.sbxHears(s.concat(e)), s, e); return x.unknown.map((u) => [u.why, ...(u.what || [])].join(':')).join() + '/' + x.events.length; };
    check('0.39.0b12 (B11) a webhook opened to GET: earlier GET calls weren\'t recorded, with and without a call that was', opened(hook(['POST']), hook(['POST', 'GET'])) === 'opened:GET/0' && opened(hook(['POST']), hook(['POST', 'GET']), 1) === 'opened:GET/1', [opened(hook(['POST']), hook(['POST', 'GET'])), opened(hook(['POST']), hook(['POST', 'GET']), 1)]);
    check('0.39.0b12 (B11) ... narrowed, or the default written out, nothing new is asked; another way altogether, or devices outside the home let in, is', opened(hook(['POST', 'GET']), hook(['POST'])) === '/0' && opened(hook(null), hook(['put', 'POST'])) === '/0' && opened(hook(['POST']), hook(['PUT'])) === 'opened:PUT/0' && opened(hook(null), hook(null, { local_only: false })) === 'opened:far/0', [opened(hook(['POST', 'GET']), hook(['POST'])), opened(hook(null), hook(['put', 'POST'])), opened(hook(['POST']), hook(['PUT'])), opened(hook(null), hook(null, { local_only: false }))]);
  }
  // 0.39.3: one thing that isn't known costs the rules it can reach their answer, and the others keep theirs
  {
    const at = L.localAt(Date.parse('2026-01-12T12:00:00Z'), [5, 0], C.ZONE), rec = (state, attributes = {}) => ({ state, attributes, recorded: true }), st = { 'counter.a': rec('3'), 'light.a': rec('off'), 'light.b': rec('off'), 'binary_sensor.door': rec('off') };
    const say = { id: 'automation.say', cfg: { triggers: [{ trigger: 'time', at: '05:05' }], actions: [{ action: 'counter.decrement', target: { entity_id: 'counter.a' } }, { condition: 'numeric_state', entity_id: 'counter.a', below: 9 }, { action: 'light.turn_on', target: { entity_id: 'light.b' } }] } };
    const lamp = (wait) => ({ id: 'automation.lamp', cfg: { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.a' } }, { delay: { minutes: wait } }, { action: 'light.turn_off', target: { entity_id: 'light.a' } }] } });
    const ruleA = { k: 'atmost', id: 'light.a', is: 'on', secs: 3600 }, ruleB = { k: 'atmost', id: 'light.b', is: 'on', secs: 36000 }, o = opts(st);
    const steps = [{ op: 'advance', ms: 6e5 }, { op: 'set', id: 'binary_sensor.door', state: 'on' }, { op: 'advance', ms: 3 * 36e5 }];
    const ck = (expect) => ({ id: 'h', name: '', at, start: st, items: ['automation.say', 'automation.lamp'], steps, answers: [], expect });
    const two = async (expect, wait) => L.cmpPut(ck(expect), await L.cmpRun(ck(expect), o, { items: [say, lamp(30)] }), await L.cmpRun(ck(expect), o, { items: [say, lamp(wait)] }));
    const a = await two([ruleA], 90), both = await two([ruleA, ruleB], 90), calm = await two([ruleA], 40);
    check('0.39.3 a rule that what isn\'t known can\'t reach has its answer: broken by the edit, or kept', a.saved.gaps.length > 0 && a.outcome === 'broken' && calm.outcome === 'same' && calm.same === false && !calm.unsure, [a.saved.gaps, a.outcome, calm.outcome, calm.same, calm.unsure]);
    check('0.39.3 ... and one it can reach has none', both.rows.map((r) => r.outcome).join() === 'broken,cant', both.rows.map((r) => r.outcome));
    const none = await two([ruleA], 30);
    check('0.39.3 ... two versions that come to the same aren\'t called that while part of what was gone by isn\'t known', none.same === null && none.outcome === 'same', [none.same, none.outcome]);
    // what the recorder hasn't is held to the same
    const late = (one, id) => { const r = L.cmpUnknown(Object.assign({}, one, { rows: one.rows.map((x) => Object.assign({}, x)) }), [{ id, never: true }]); return [r.outcome, r.unknown.some((u) => u.id === id)].join(); };
    check('0.39.3 what wasn\'t recorded: the rule it can reach can\'t be told, one that is broken all the same is, and the others keep theirs; it is said either way', late(calm, 'binary_sensor.door') === 'cant,true' && late(calm, 'sensor.other') === 'same,true' && late(a, 'binary_sensor.door') === 'broken,true', [late(calm, 'binary_sensor.door'), late(calm, 'sensor.other'), late(a, 'binary_sensor.door')]);
    const bare = await two([], 40), b1 = L.cmpUnknown(Object.assign({}, bare), [{ id: 'sensor.other', never: true }]), b2 = L.cmpUnknown(Object.assign({}, bare), [{ id: 'binary_sensor.door', never: true }]);
    check('0.39.3 with no rule at all, what the edit does differently is the answer where that is out of its reach', b1.outcome === null && !!b1.first && b2.outcome === 'cant', [b1.outcome, b2.outcome]);
    const held = (expect) => L.runCheck(ck(expect), Object.assign({}, o, { items: [say, lamp(30)] })), c1 = await held([ruleA]), c2 = await held([ruleA, ruleB]);
    check('0.39.3 a saved check is answered where all it expects is out of the reach of what isn\'t known, and else says what that is', c1.says === 'pass' && !c1.unsure && c1.gaps.length > 0 && c2.says === 'cant' && !!c2.unsure, [c1.says, c1.unsure, c2.says, c2.unsure]);
    // (a question nobody answered, or a run that was cut off, reaches everything)
    check('0.39.3 ... what isn\'t about a thing by name reaches all of it', L.unknownReach(c1.eng, [], [{ why: 'halted' }]) === null && L.unknownReach(c1.eng, [], [{ why: 'answer', what: 'x.y' }]) === null && L.unknownReach(c1.eng, [], []).size === 0);
  }
  // 0.39.3: a recorded day as it is sent: each change as what of it is another
  {
    const set = (attrs, state = 'heat') => ({ do: 'set', id: 'climate.a', state, attrs, whole: true, recorded: true }), much = { modes: ['a', 'b'], t: 1, x: 2 };
    const got = L.packed({ steps: [set(much), { do: 'advance', ms: 5 }, set({ modes: ['a', 'b'], t: 2 }), { do: 'set', id: 'climate.a', state: 'off', attrs: {} }, set({ modes: ['a', 'b'], t: 2 }, 'off')] }).steps;
    check('0.39.3 a recorded change is sent as what of it is another than in the one before', JSON.stringify(got.map((s) => [s.attrs, s.like, s.less])) === JSON.stringify([[much, undefined, undefined], [undefined, undefined, undefined], [{ t: 2 }, 1, ['x']], [{}, undefined, undefined], [{}, 1, undefined]]), got);
  }
})();
