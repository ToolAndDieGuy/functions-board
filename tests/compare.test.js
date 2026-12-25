// An edit compared with what is saved (lib/sandbox/compare.js), and the rule a check can hold its run to (lib/sandbox/rules.js):
// first held to what Home Assistant's own core did in the same homes (tests/judge/truth.json), then the edges of each.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const C = require('./judge/cases');
const { truth, actor } = require('./judge/facts');

const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-01-12T00:00:00Z', last_updated: '2026-01-12T00:00:00Z' });
const { LIGHT, VACATION, ON, OFF, GUARD } = C, HOME = { [LIGHT]: S('off'), [VACATION]: S('off'), [ON]: S('on'), [OFF]: S('on'), [GUARD]: S('on') };
const idOf = (a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_');
const items = (all) => Object.values(all).map((a) => ({ id: idOf(a), cfg: a }));
const hm = (ms) => { const p = L.tzParts(ms, C.ZONE); return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };
const opts = (states) => ({ states, tz: C.ZONE, tpl: async () => ({ ok: false, err: 'none here' }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' });
const rule = (secs, more) => Object.assign({ k: 'apart', id: LIGHT, is: 'on', other: VACATION, otherIs: 'on', secs }, more);
const WORD = { broken: 'newly broken', already: 'already broken', fixed: 'fixed', same: 'unchanged', cant: "can't tell" };
const checkOf = (s, expect) => L.cleanCheck({ id: s.id, name: s.name, at: C.startedAt, items: [ON, OFF], start: { [LIGHT]: S('off'), [VACATION]: S(s.day.vacation) }, steps: C.steps(s.day), answers: [], expect: expect || [{ k: 'state', id: LIGHT, state: 'off' }, rule(s.seconds)] });
async function compare(s, { c = checkOf(s), home = HOME } = {}) {
  const more = Object.fromEntries(Object.values(s.more || {}).map((a) => [idOf(a), S('on')])), o = opts(Object.assign({}, home, more));
  const [a, b] = [await L.cmpRun(c, o, { items: items(C.automations(s.saved, s.guard, s.more)) }), await L.cmpRun(c, o, { items: items(C.automations(s.edited, s.guard, s.more)) })];
  return L.cmpPut(c, a, b);
}
const by = (id) => C.SCENARIOS.find((s) => s.id === id);

(async () => {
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
  const E = (t, key, sig, lid) => ({ t, key, sig, lid });
  check('one thing after another in the same moment is compared in its order', L.cmpDiffs([E(1, 'a', 'on', 1), E(1, 'a', 'off', 2)], [E(1, 'a', 'off', 1), E(1, 'a', 'on', 2)]).length === 1 && L.cmpDiffs([E(1, 'a', 'on', 1), E(1, 'b', 'on', 2)], [E(1, 'b', 'on', 1), E(1, 'a', 'on', 2)]).length === 0);
  check('the worst of several outcomes is what is said of them all', L.cmpWorst(['same', 'cant', 'fixed']) === 'cant' && L.cmpWorst(['cant', 'broken']) === 'broken' && L.cmpWorst(['same', 'fixed']) === 'fixed' && L.cmpWorst(['already', 'fixed', 'same']) === 'already' && L.cmpWorst([]) === null);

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

  // the sun: when it rose and set is recorded, when it next would isn't
  const sunNow = S('above_horizon', { next_rising: '2026-01-13T12:16:00Z', next_setting: '2026-01-12T21:45:00Z' }), sr = (t, s) => ({ s, a: {}, lu: Date.parse(t) / 1000 }), f0 = Date.parse('2026-01-10T05:00:00Z');
  const sun = L.cmpSun([sr('2026-01-10T05:00:00Z', 'below_horizon'), sr('2026-01-10T12:18:00Z', 'above_horizon'), sr('2026-01-10T21:42:00Z', 'below_horizon')], sunNow, f0), sun2 = L.cmpSun([], sunNow, f0);
  check('history: the sun starts as it was, and its next rising and setting are when it did', sun.state === 'below_horizon' && sun.attributes.next_rising === '2026-01-10T12:18:00.000Z' && sun.attributes.next_setting === '2026-01-10T21:42:00.000Z', sun);
  check('history: ... with none of it recorded, a day apart from how it is now', sun2.state === 'below_horizon' && sun2.attributes.next_rising === '2026-01-10T12:16:00.000Z' && sun2.attributes.next_setting === '2026-01-10T21:45:00.000Z' && L.cmpSun([], null, f0) === null, sun2);

  // ---- where a period starts
  const now = Date.parse('2026-01-12T17:00:00Z'), st = (times, tz = C.ZONE, n = now, d = 1) => new Date(L.cmpStart(n, d, times, tz)).toISOString();
  check('a period starts at midnight, or at another hour where the times being changed lie around it', st([['05:30:00', '05:00:00']]) === '2026-01-11T05:00:00.000Z' && st([['23:50', '00:10']]) === '2026-01-11T08:00:00.000Z' && st([]) === '2026-01-11T05:00:00.000Z' && st([['input_datetime.x', '05:00']]) === '2026-01-11T05:00:00.000Z', [st([['23:50', '00:10']])]);
  check('... on the right day where the clocks changed in between', st([], C.ZONE, Date.parse('2026-03-09T03:30:00Z'), 1) === '2026-03-07T05:00:00.000Z' && st([], C.ZONE, Date.parse('2026-11-02T04:30:00Z'), 1) === '2026-10-31T04:00:00.000Z', [st([], C.ZONE, Date.parse('2026-03-09T03:30:00Z'), 1), st([], C.ZONE, Date.parse('2026-11-02T04:30:00Z'), 1)]);
  // a helper whose settings are part of the edit: the check's captured ones are the old
  const ch = checkOf(R3); ch.start['input_number.n'] = { state: '5', attributes: { max: 10, step: 1 } };
  const rh = await L.cmpRun(ch, opts(HOME), { items: items(C.automations('05:00')), attrs: { 'input_number.n': { max: 20 } } });
  check('a helper\'s edited settings are what the edited run has, over what the check captured, and the check is left as it is', rh.eng.get('input_number.n').attributes.max === 20 && rh.eng.get('input_number.n').attributes.step === 1 && ch.start['input_number.n'].attributes.max === 10, rh.eng.get('input_number.n'));
})();
