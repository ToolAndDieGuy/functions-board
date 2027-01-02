// Explore (0.39.0): what the sandbox can do to a function (lib/sandbox/engine_you.js inputs()), the search for a way to start
// each piece (lib/sandbox/reach.js, on the one search of seek.js), a shake over what was seen to change (lib/sandbox/shake.js),
// and what is offered to keep (lib/sandbox/suggest.js). The cases are the ones an audit found Explore wrong about: something
// already in the state its trigger names, something that needs two things, a template, a trigger on any change.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { benched } = require('./lib/bench');

const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-01-12T00:00:00Z', last_updated: '2026-01-12T00:00:00Z' });
// (a Monday, at noon in New York)
const TZ = 'America/New_York', T0 = Date.parse('2026-01-12T17:00:00Z');
const MOTION = 'binary_sensor.motion', LAMP = 'light.hall', GUEST = 'input_boolean.guest', TEMP = 'sensor.temp', FAN = 'fan.hall', POWER = 'sensor.power', DOOR = 'cover.door';
const auto = (id, cfg) => ({ id: 'automation.' + id, cfg });
const on = (id, to, more) => Object.assign({ trigger: 'state', entity_id: id, to }, more);
const call = (svc, id) => ({ action: svc, target: { entity_id: id } });
const opts = (states, items, more) => benched(Object.assign({ states, items, now: T0, tz: TZ, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: () => Promise.resolve(false) }, more));
const home = { [MOTION]: S('off'), [LAMP]: S('off'), [GUEST]: S('off'), [TEMP]: S('20'), [FAN]: S('off'), [POWER]: S('3'), [DOOR]: S('closed'), 'sun.sun': S('above_horizon') };
const withOn = (items, states = home) => Object.assign(Object.fromEntries(items.map((x) => [x.id, S('on')])), states);
const mkOf = (items, states, more, o = opts(withOn(items, states), items, more)) => () => new L.Sandbox(o);
const did = (steps) => steps.filter((s) => s.op !== 'advance').map((s) => `${s.id}=${s.state}`).join(',');

(async () => {
  {
    const pump = 'input_boolean.pump', states = { ...home, [pump]: S('off'), [LAMP]: S('on', { supported_color_modes: ['hs'], color_mode: 'hs', brightness: 20, hs_color: [10, 10] }) };
    const go = { op: 'set', id: MOTION, state: 'on' }, plans = [[go], [{ wait: 15000 }, go]];
    const run = async (data, loop = false) => {  // (null: an action of its maker's, that nobody here knows)
      const items = [auto('watch', { triggers: [on(MOTION, 'on')], actions: [data ? { ...call('light.turn_on', LAMP), data } : { ...call('lamps.mood', LAMP), data: { mood: 'relax' } }, { condition: 'numeric_state', entity_id: LAMP, attribute: 'brightness', below: 50 }, call('input_boolean.turn_on', pump), ...(loop ? [call('input_boolean.turn_on', GUEST)] : [])] })];
      if (loop) items.push(auto('loop', { mode: 'parallel', max: 1000, triggers: [{ trigger: 'state', entity_id: GUEST }], actions: [call('input_boolean.toggle', GUEST)] }));
      const ex = L.reachNew(items.map((x) => x.id));
      await L.sbxShakeRun(mkOf(items, states), ex, plans, { tz: TZ });
      const r = L.reachResult(ex), scenario = r.incomplete[0] || r.all.get(r.outcomes[0].key);
      const c = L.cleanCheck({ id: 'c', name: 'Example', at: T0, items: items.map((x) => x.id), start: states, steps: scenario.steps, answers: [], expect: [{ k: 'state', id: pump, state: 'on' }] });
      const check = await L.runCheck(c, opts(withOn(items, states), items));
      return { runs: ex.runs, uncertain: scenario.out.uncertain, offered: L.outcomeExpect(scenario.out), check: check.unsure, ok: check.ok, outcomes: r.outcomes.length, loops: r.loops.length };
    };
    const yes = await run({ brightness: 20 }), dim = await run(null), cut = await run({ brightness: 20 }, true);
    const pumpRule = (rows) => L.suggestRules(rows, states).find((s) => s.x.id === pump);
    check('0.39.0b16 Evidence permits a known decision and its suggestion', yes.ok && yes.outcomes && yes.offered.some((x) => x.id === pump) && pumpRule(yes.runs)?.n === 2, yes.check);
    check('0.39.0b16 Evidence excludes a decision on unknown brightness and a truncated run', /brightness/.test(dim.uncertain) && cut.loops && [dim, cut].every((x) => x.check === x.uncertain && !x.outcomes && !x.offered.length && !pumpRule(x.runs)), [dim.check, dim.uncertain, cut.check, cut.uncertain]);
    check('0.39.0b16 Evidence missing from a reduced trace cannot support a suggestion', !pumpRule(yes.runs.map(({ evidence, ...rest }) => rest)) && !L.outcomeExpect({ states: [{ id: pump, state: 'on' }] }).length);
    const mixed = pumpRule([...yes.runs, ...dim.runs, ...cut.runs]);
    check('0.39.0b16 Evidence counts incomplete support as open', mixed && mixed.n === 2 && mixed.of === 6 && mixed.open === 4, mixed);
  }
  {
    // (0.39.0b16) a run something isn't known of is certain up to there: who had been started by then was started, whatever came after
    const items = [
      auto('early', { triggers: [on(MOTION, 'on')], actions: [call('fan.turn_on', FAN), { delay: 60 }, call('lamps.mood', LAMP), { condition: 'state', entity_id: LAMP, state: 'off' }, call('script.turn_on', 'script.late')] }),
      auto('seen', { triggers: [on(FAN, 'on')], actions: [call('input_boolean.turn_on', GUEST)] }), auto('after', { triggers: [on('script.late', 'on')], actions: [call('fan.turn_off', FAN)] }),
      { id: 'script.late', cfg: { sequence: [{ delay: 5 }] } },
    ];
    const states = { ...withOn(items), 'script.late': S('off') }, o = opts(states, items), sb = new L.Sandbox(o);
    await sb.start(); await sb.follow([{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 120000 }]);
    const { sure } = L.runEvidence(sb), look = L.reachLook(sb), at = (id) => L.reachedBy(look, id).level, cond = sb.log.find((e) => e.kind === 'cond');
    check('0.39.0b16 what had happened before something was gone by that isn\'t known is certain, and nothing after it is', sure && cond && sure.line <= cond.id && sure.t === T0 + 60000 && at('automation.early') === 2 && at('automation.seen') === 2 && !at('script.late') && !at('automation.after'), [sure, cond && cond.id]);
    const ex = L.reachNew(items.map((x) => x.id));
    await L.sbxReach(() => new L.Sandbox(o), ex, { budget: 8000, cfgs: items.map((x) => x.cfg), tz: TZ });
    const r = L.reachResult(ex), of = (id) => r.pieces.find((p) => p.id === id);
    check('0.39.0b16 ... Explore finds a way to each of those, one that ends before what isn\'t known', ['automation.early', 'automation.seen'].every((id) => of(id).level === 2 && r.scenarios.some((s) => s.out.ran.includes(id) && !s.out.uncertain && s.steps.reduce((n, x) => n + (x.ms || 0), 0) < 60000)), r.scenarios.map((s) => [s.steps, s.out.ran, s.out.uncertain]));
  }
  const lightOn = auto('light_on', { triggers: [on(MOTION, 'on')], actions: [call('light.turn_on', LAMP)] });
  const lightOff = auto('light_off', { triggers: [on(MOTION, 'off', { for: '00:05:00' })], actions: [call('light.turn_off', LAMP)] });
  const guest = auto('guest', { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'state', entity_id: GUEST, state: 'on' }], actions: [call('fan.turn_on', FAN)] });
  const closed = auto('closed', { triggers: [on(DOOR, 'closed')], actions: [call('fan.turn_off', FAN)] });
  const washer = auto('washer', { triggers: [{ trigger: 'state', entity_id: POWER }], conditions: [{ condition: 'numeric_state', entity_id: POWER, below: 5 }], actions: [call('light.turn_on', LAMP)] });
  const never = auto('never', { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'state', entity_id: GUEST, state: ['on', 'off'] }, { condition: 'numeric_state', entity_id: TEMP, above: 10, below: 5 }], actions: [call('fan.turn_on', FAN)] });
  const items = [lightOn, lightOff, guest, closed];

  // ---- what there is to do
  const probe = mkOf(items.concat([washer]))();
  await probe.start();
  const ins = probe.inputs(), vals = (id) => ((ins.ents.find((x) => x.id === id && !x.attr) || {}).vals || []).map((v) => v.v);
  {
    const only = auto('only', { triggers: [{ trigger: 'event', event_type: 'x' }], conditions: ["{{ states('input_boolean.away') == states('lock.front') }}"], actions: [] });
    const p1 = mkOf([only], Object.assign({ 'input_boolean.away': S('off'), 'lock.front': S('locked') }, home))(); await p1.start();
    const v1 = (id) => ((p1.inputs().ents.find((x) => x.id === id) || {}).vals || []).map((v) => v.v).sort().join();
    check('0.39.0b12 inputs: something only read, with no state of it named anywhere, can be put in each of its two', v1('input_boolean.away') === 'off,on' && v1('lock.front') === 'locked,unlocked', [v1('input_boolean.away'), v1('lock.front')]);
  }
  check('inputs: something a config only ever names in one state can be put in its other one too', vals(GUEST).join() === 'on,off' && vals(DOOR).join() === 'closed,open', [vals(GUEST), vals(DOOR)]);
  check('inputs: ... and what is named both ways is left as it is', vals(MOTION).join() === 'on,off', vals(MOTION));
  const tp = mkOf([auto('warm', { triggers: [{ trigger: 'template', value_template: "{{ states('sensor.temp')|float(0) > 25 }}" }], actions: [] }), auto('wash', { triggers: [{ trigger: 'state', entity_id: POWER }], conditions: [{ condition: 'template', value_template: '{{ trigger.to_state.state|float(0) < 5 and trigger.from_state.state|float(0) > 50 }}' }], actions: [] })])();
  await tp.start();
  const tv = (id) => ((tp.inputs().ents.find((x) => x.id === id) || {}).vals || []).map((v) => v.v);
  check('inputs: a number a template compares with is worth being on either side of, for what the template reads', tv(TEMP).join() === '26,24', tv(TEMP));
  check('inputs: ... and for what starts an automation on any change; a default given to float() is not such a number', tv(POWER).join() === '6,4,51,49', tv(POWER));
  check('inputs: the states a template asks an entity for', JSON.stringify(L.sbxTplStates("{{ is_state('light.hall', 'on') and states('input_select.mode') == 'away' and states.cover.door.state != 'open' }}")) === JSON.stringify([['light.hall', 'on'], ['input_select.mode', 'away'], ['cover.door', 'open']]));
  const seen = mkOf([auto('any', { triggers: [{ trigger: 'state', entity_id: 'input_select.mode' }], actions: [] })], Object.assign({ 'input_select.mode': S('home') }, home), { seen: { 'input_select.mode': ['away', 'night'], [LAMP]: ['on'] } })();
  await seen.start();
  check('inputs: what an entity was lately is offered for what the function reads, and for nothing else', seen.inputs().ents.map((x) => x.id + ':' + x.vals.map((v) => v.v)).join(';') === 'input_select.mode:away,night', seen.inputs().ents);

  // ---- a way to start each piece
  const ex = L.reachNew(items.map((x) => x.id));
  await L.sbxReach(mkOf(items), ex, { budget: 20000, tz: TZ });
  const res = L.reachResult(ex), piece = (id) => res.pieces.find((p) => p.id === 'automation.' + id), stepsOf = (id) => (piece(id).key ? res.all.get(piece(id).key).steps : []);
  check('reach: every piece of a sound function is started, none said to be unreachable', res.pieces.every((p) => p.level === 2), res.pieces);
  check('reach: one already in the state its trigger names is come to from the other state', did(stepsOf('closed')) === `${DOOR}=open,${DOOR}=closed`, stepsOf('closed'));
  check('reach: one that waits (off for five minutes) is come to with the wait, and the scenario runs on until it has done its work', did(stepsOf('light_off')) === `${MOTION}=on,${MOTION}=off` && stepsOf('light_off').filter((s) => s.op === 'advance').reduce((a, s) => a + s.ms, 0) >= 300000, stepsOf('light_off'));
  check('reach: one that needs two things gets both, and no more', did(stepsOf('guest')) === `${GUEST}=on,${MOTION}=on`, stepsOf('guest'));
  check('reach: one thing alone is enough where it is', did(stepsOf('light_on')) === `${MOTION}=on`, stepsOf('light_on'));
  check('reach: a scenario is listed once, with every piece it runs', res.scenarios.length <= 4 && res.scenarios.every((s) => s.covers.length >= 1) && res.scenarios.some((s) => s.covers.includes('automation.light_on')), res.scenarios.map((s) => s.covers));
  const sc = res.all.get(piece('guest').key);
  // (0.39.0b11) beside saved checks: first the fewest that run what none of those runs, each with what it adds; the others add nothing
  {
    const sc = (key, ...ran) => ({ key, out: { ran } }), P1 = ['a.1', 'a.2', 'a.3', 'a.4'], l = [sc('w', 'a.1'), sc('x', 'a.1', 'a.2'), sc('y', 'a.2', 'a.3', 'a.4'), sc('z', 'a.4', 'b.other')];
    const say = (had, pieces = P1) => L.reachFirst(l, pieces, new Set(had)).map((r) => r.s.key + ':' + r.adds.join('+')).join(' ');
    check('reach: what no saved check runs comes first, by the fewest scenarios, each with the pieces it adds', say([]) === 'y:a.2+a.3+a.4 w:a.1 x: z:' && say(['a.3', 'a.4', 'a.1']) === 'x:a.2 w: y: z:', [say([]), say(['a.3', 'a.4', 'a.1'])]);
    check('reach: ... with all of them run already none adds anything, and a piece of another function is no addition', say(P1) === 'w: x: y: z:' && say(['a.1', 'a.2', 'a.3', 'a.4', 'a.9'], P1.concat('a.9')) === 'w: x: y: z:', say(P1));
  }
  check('reach: what a scenario came to is what a check of it expects', JSON.stringify(L.outcomeExpect(sc.out)) === JSON.stringify([{ k: 'state', id: FAN, state: 'on' }, { k: 'state', id: LAMP, state: 'on' }, { k: 'ran', id: 'automation.guest' }, { k: 'ran', id: 'automation.light_on' }]), L.outcomeExpect(sc.out));
  // one that can't run, and one that can only be started
  const ex2 = L.reachNew([never.id, washer.id]);
  await L.sbxReach(mkOf([never, washer, lightOn]), ex2, { budget: 10000, tz: TZ });
  const r2 = L.reachResult(ex2), p2 = (id) => r2.pieces.find((p) => p.id === id);
  check('reach: one whose condition can never be true is started and stopped, and it is said which condition was never true', p2(never.id).level === 1 && p2(never.id).never.join() === '1' && r2.tried > 5, p2(never.id));
  check('reach: a trigger on any change is tried with the numbers its conditions name', p2(washer.id).level === 2 && /sensor\.power=4/.test(did(r2.all.get(p2(washer.id).key).steps)), r2.all.get(p2(washer.id).key || '') && r2.all.get(p2(washer.id).key).steps);
  // looking again goes on from what is known; one piece alone
  const tried = ex.tried;
  await L.sbxReach(mkOf(items), ex, { budget: 30000, tz: TZ });
  check('reach: looking again with nothing left to find does nothing over', ex.tried - tried <= 1, [tried, ex.tried]);
  // (with one that can't run beside it: looking for everything would go on to the end of its tries)
  const one = L.reachNew([guest.id, never.id]);
  await L.sbxReach(mkOf(items.concat([never])), one, { budget: 30000, tz: TZ, only: guest.id });
  check('reach: aimed at one piece, that one is found and the search is over', L.reachResult(one).pieces[0].level === 2 && one.tried < 300, one.tried);
  // from what was already done (with no time for more than each thing by itself: only what was done first gets it there)
  // (0.39.0b12: looked at as it is played: the search finds its way there without being helped, and cuts what it found to what it takes)
  const from = L.reachNew([guest.id]), engs = [], mkF = mkOf(items);
  await L.sbxReach(() => { const e = mkF(); engs.push(e); return e; }, from, { budget: 1500, tz: TZ, prefix: [{ op: 'set', id: POWER, state: '9' }, { op: 'set', id: GUEST, state: 'on' }, { op: 'advance', ms: 60000 }] });
  const fp = L.reachResult(from).pieces[0], first = engs.map((e) => e.log.filter((x) => x.kind === 'state' && x.by === 'you').slice(0, 2).map((x) => x.key).join()).filter(Boolean).slice(0, 6);
  check('reach: started from what was done already, each thing by itself is done after it', fp.level === 2 && first.length === 6 && first.every((x) => x === `${POWER},${GUEST}`), [fp.level, first]);
  // goals looked for in the same scenarios: a rule, with what it is about
  const rule = L.cleanRule({ k: 'apart', id: FAN, is: 'on', other: DOOR, otherIs: 'open', secs: 5 });
  const exr = L.reachNew(items.map((x) => x.id), [{ key: 'r0', kind: 'rule', x: rule, goal: L.seekRule(rule), sets: L.seekSets(rule, home) }]);
  await L.sbxReach(mkOf(items), exr, { budget: 20000, tz: TZ });
  const g = L.reachResult(exr).goals[0] || {};
  check('reach: a rule is looked for in every scenario, and what breaks it is cut to what it takes', !!g.found && did(g.found.steps).split(',').sort().join() === [`${DOOR}=open`, `${GUEST}=on`, `${MOTION}=on`].sort().join(), g.found && g.found.steps);
  // a day of the week, and the sun
  const weekend = auto('weekend', { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'time', weekday: ['sat'] }], actions: [call('light.turn_on', LAMP)] });
  const exw = L.reachNew([weekend.id]);
  await L.sbxReach(mkOf([weekend]), exw, { budget: 20000, tz: TZ });
  check('reach: a condition on the day of the week is come to by waiting for the day', L.reachResult(exw).pieces[0].level === 2, L.reachResult(exw).pieces[0]);
  check('reach: other days are waited for only when a config asks for one', L.reachSeekOf([weekend.cfg], TZ, home).waits.includes(3 * 864e5) && !L.reachSeekOf([lightOn.cfg], TZ, home).waits.some((w) => w >= 864e5));

  // ---- beside the same time with nothing done
  {
    const run = (key, t, id) => [{ kind: 'call', key, t, id, svc: 'x.y' }], set = (key, from, to, t, cause) => ({ kind: 'state', key, from, to, t, id: 'e' + t + key, cause, by: 'x' });
    const eng = { log: [...run('automation.a', 5, 'c1'), set('light.l', 'off', 'on', 6, 'c1'), set('light.l', 'on', 'off', 7, 'c1')], get: () => ({ state: 'off' }) }, d = L.didBy(eng);
    check('did: each piece with when, and what it took each thing through', d.length === 1 && d[0].id === 'automation.a' && d[0].t === 5 && d[0].sets[0].path.join() === 'off,on,off', d);
    const did = (...ids) => ids.map((id) => ({ id, n: 1, t: 0, sets: [] })), st = (state, attrs = {}) => ({ state, attrs });
    const idle = { did: did('automation.day', 'automation.low'), out: { states: [{ id: 'counter.a', state: '64' }, { id: 'counter.b', state: '7' }], attrs: [] }, end: { 'counter.a': st('64'), 'counter.b': st('7') } };
    const mine = { did: did('automation.day', 'script.r'), out: { states: [{ id: 'counter.b', state: '7' }, { id: 'light.l', state: 'on' }], attrs: [{ id: 'climate.z', attrs: { fan_mode: 'on' } }] }, end: { 'counter.a': st('0'), 'counter.b': st('7'), 'light.l': st('on'), 'climate.z': st('heat', { fan_mode: 'on' }) } };
    const real = { 'light.l': { state: 'off' }, 'climate.z': { state: 'heat', attributes: { fan_mode: 'auto' } } }, q = L.outcomeDiff(mine, idle, real);
    check('diff: what only the one runs, what it doesn\'t, and only what ends otherwise, with whether that changes anyway', q.more.join() === 'script.r' && q.fewer.join() === 'automation.low' && !q.times.length && JSON.stringify(q.ends) === JSON.stringify([{ id: 'light.l', state: 'on', was: 'off', idle: false }, { id: 'counter.a', state: '0', was: '64', idle: true }, { id: 'climate.z', attr: 'fan_mode', state: 'on', was: 'auto', idle: false }]), q);
    check('reach: each scenario found has the same length of time with nothing done to be told beside', res.scenarios.length > 0 && res.scenarios.every((s) => s.idle && s.idle.ms === s.ms) && !!res.idle, res.scenarios.map((s) => [s.ms, !!s.idle]));
  }
  // (after 0.39.0b13, an outside audit, D02) what ends alike may have gone otherwise on the way: for how long, when, how many times, in what words
  {
    const dawn = auto('dawn', { triggers: [on(MOTION, 'on'), { trigger: 'time', at: '06:00:00' }], conditions: [{ condition: 'state', entity_id: LAMP, state: 'off' }], actions: [call('light.turn_on', LAMP)] }), seven = auto('seven', { triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [call('light.turn_off', LAMP)] });
    const its = [dawn, seven], mk = mkOf(its), H = 36e5, at = (id, state) => ({ op: 'set', id, state }), w = (ms) => ({ op: 'advance', ms }), exd = L.reachNew(its.map((x) => x.id));
    await L.sbxShakeRun(mk, exd, [[at(MOTION, 'on'), w(24 * H)], [w(6 * H), at(MOTION, 'on'), w(18 * H)], [w(10 * H), at(MOTION, 'on'), w(14 * H)], [w(18.5 * H), at(MOTION, 'on'), w(5.5 * H)]], { tz: TZ });
    const rd = L.reachResult(exd), all = [...rd.all.values()], first = (h) => all.find((x) => x.steps.length && x.held['light.hall'] && Math.round(x.held['light.hall'].in.on.ms / 36e4) / 10 === h);
    const ends = rd.outcomes[0], eg = rd.all.get(ends.key), far = ends.wide && rd.all.get(ends.wide.far), long = first(19), d = long && long.idle && L.outcomeDiff(long, long.idle, home), hours = (x) => Math.round(x.held['light.hall'].in.on.ms / 36e4) / 10;
    check('0.39.0b14 (D02) a lamp on for nineteen hours isn\'t as a day with nothing done, though both end off: for how long, and from when', !!d && !d.ends.length && !d.more.length && d.held.length === 1 && d.held[0].id === LAMP && d.held[0].state === 'on' && Math.abs(d.held[0].ms - 19 * H) < 2000 && Math.abs(d.held[0].was - H) < 2000 && d.held[0].t < d.held[0].t0, [d, all.map((x) => x.held)]);
    check('0.39.0b14 (D02) ... those that end alike are one line, which says how far their times lie apart, of the lamp, and which is furthest from its example', rd.outcomes.length === 1 && ends.n === 4 && !!ends.wide && ends.wide.id === LAMP && ends.wide.state === 'on' && Math.abs(ends.wide.lo - H) < 2000 && Math.abs(ends.wide.hi - 19 * H) < 2000 && ends.wide.n === 4 && !!far && Math.abs(hours(far) - hours(eg)) >= 9, [ends, eg && hours(eg), far && hours(far)]);
    const same = async (steps, a, b, more = []) => { const e1 = L.reachNew(a.map((x) => x.id)); await L.sbxShakeRun(mkOf(a), e1, [steps], { tz: TZ }); const s1 = [...L.reachResult(e1).all.values()].find((x) => x.idle); return s1 && L.outcomeDiff(s1, s1.idle, home); };
    const quiet = await same([at(TEMP, '25'), w(24 * H)], its), q = quiet && [quiet.held, quiet.moved, quiet.said, quiet.more, quiet.fewer, quiet.times, quiet.ends].map((x) => x.length).join('');
    check('0.39.0b14 (D02) ... and one that did nothing to it has nothing to say', q === '0000000', [q, quiet]);
    // (0.39.0b16) a run that begins as on a day with nothing done, and waits: what it waited for came, so its words went out an hour and a half
    // sooner. Nothing else is different, and that is no day with nothing done. (The generated pairs found it; here it is held by one case)
    {
      const tells = auto('tells', { triggers: [{ trigger: 'time', at: '06:00:00' }], actions: [{ wait_for_trigger: [on(MOTION, 'on')], timeout: '02:00:00', continue_on_timeout: true }, { action: 'notify.notify', data: { message: 'Up' } }] });
      const d = await same([w(18.5 * H), at(MOTION, 'on'), w(5.5 * H)], [tells]), rest = d && [d.held, d.moved, d.said, d.more, d.fewer, d.times, d.ends].map((x) => x.length).join('');
      check('0.39.0b16 words sent sooner than on a day with nothing done, by a run that began just the same, are told: when, and when otherwise', !!d && rest === '0000000' && d.sent.length === 1 && d.sent[0].id === tells.id && Math.round((d.sent[0].was - d.sent[0].t) / 6e4) === 90, [rest, d && d.sent, d]);
    }
    // (after 0.39.0b14, an outside audit, E03, E04) who set it is one thing, and how long it was so another; and it is shown for as long as it is said to be
    {
      const only = [dawn], play = async (acts, more) => { const e1 = L.reachNew([dawn.id]); await L.sbxShakeRun(mkOf(only, more), e1, [acts], { tz: TZ }); const s1 = [...L.reachResult(e1).all.values()].find((x) => x.steps.some((y) => y.op === 'set')); return { s: s1, d: L.outcomeDiff(s1, s1.idle, home), ms: s1.steps.reduce((a, y) => a + (y.ms || 0), 0) }; }, hrs = (n) => Math.round(n / 36e4) / 10;
      const hand = await play([at(LAMP, 'on'), w(24 * H)]), mot = await play([at(MOTION, 'on'), w(24 * H)]), x = hand.d.held[0], y = mot.d.held[0], idleH = (z) => hrs(z.s.ms) - 18;
      check('0.39.0b15 (E03) a lamp put on by hand was on all day, though what puts it on didn\'t run', !!x && x.id === LAMP && x.state === 'on' && hrs(x.ms) === hrs(hand.s.ms) && hrs(x.was) === idleH(hand) && hand.d.fewer.join() === dawn.id, [x, hand.s && hand.s.ms, hand.d]);
      check('0.39.0b15 (E04) ... and what is played to show it lasts as long as what is said of it', hrs(y.ms) === hrs(mot.s.ms) && mot.ms === mot.s.ms && hand.ms === hand.s.ms && hrs(mot.ms) >= 24, [mot.ms, mot.s.ms, hand.ms]);
      const long = L.cleanCheck({ id: 'c', name: 'c', at: T0, items: [dawn.id], start: withOn(only), steps: mot.s.steps, answers: [], expect: [{ k: 'atmost', id: LAMP, is: 'on', secs: 20 * 3600 }] }), r20 = await L.runCheck(long, opts(withOn(only), only));
      check('0.39.0b15 (E04) ... so a rule that is broken in its twentieth hour is, when it is kept as a check', !r20.ok && Math.round((r20.res[0].at - T0) / H) >= 0 && r20.res[0].to - r20.res[0].at > 20 * H, r20.res);
      // the other way about: on at first, and off by hand before what turns it off
      const lit = Object.assign({}, home, { [LAMP]: S('on') }), e2 = L.reachNew([seven.id]); await L.sbxShakeRun(mkOf([seven], lit), e2, [[at(LAMP, 'off'), w(24 * H)]], { tz: TZ });
      const s2 = [...L.reachResult(e2).all.values()].find((q) => q.steps.some((z) => z.op === 'set')), d2 = L.outcomeDiff(s2, s2.idle, lit).held[0];
      check('0.39.0b15 (E03) ... and one put off by hand was off all day, where it is off from seven on', !!d2 && d2.state === 'off' && hrs(d2.ms) === hrs(s2.ms) && hrs(d2.was) === hrs(s2.ms) - 19, [d2, s2 && s2.ms]);
      const short = [...rd.all.values()].filter((q) => q.steps.length), len = (q) => q.steps.reduce((a, z) => a + (z.ms || 0), 0);
      check('0.39.0b15 (E04) ... one in which all is over before the end still ends a minute after', short.length > 0 && short.every((q) => len(q) < q.ms), short.map((q) => [len(q), q.ms]));
    }
    // once or twice on, both ending off
    const flick = auto('flick', { triggers: [on(MOTION, 'on')], actions: [call('light.turn_on', LAMP), { delay: 1800 }, call('light.turn_off', LAMP)] }), noon = auto('noon', { triggers: [{ trigger: 'time', at: '13:00:00' }], actions: [call('light.turn_on', LAMP), { delay: 1800 }, call('light.turn_off', LAMP)] });
    const twice = await same([w(5 * H), at(MOTION, 'on'), w(19 * H)], [flick, noon]);
    check('0.39.0b14 (D02) ... on twice instead of once, ending off both times, is that', !!twice && twice.held.length === 1 && twice.held[0].n === twice.held[0].n0 + 1 && Math.abs(twice.held[0].ms - twice.held[0].was - H / 2) < 2000, twice);
  }
  // ---- a shake
  const hist = { [MOTION]: ['off', 'on', 'off', 'on'].map((s) => ({ s })), [GUEST]: ['off', 'on'].map((s) => ({ s })), [DOOR]: ['closed', 'open', 'closed', 'unavailable'].map((s) => ({ s })), [LAMP]: ['off', 'on'].map((s) => ({ s })), [TEMP]: ['20'].map((s) => ({ s })) };
  const sv = L.shakeVars(hist, ins);
  check('shake: what the function reads and was seen to change is a variable, with the states it was in; the most changed first', sv.vars.map((v) => v.id + ':' + v.vals.join('/')).join(' ') === `${MOTION}:off/on ${DOOR}:closed/open ${GUEST}:off/on`, sv.vars);
  const rnd = L.sbxRandom(7), all = L.shakeCombos(sv.vars, 100, rnd);
  check('shake: few enough, every combination is tried', all.total === 8 && all.whole && all.combos.length === 8 && new Set(all.combos.map(String)).size === 8, all);
  const big = Array.from({ length: 8 }, (_, i) => ({ id: 'input_select.v' + i, vals: ['a', 'b', 'c'] })), part = L.shakeCombos(big, 40, L.sbxRandom(3));
  const pairsMet = () => { for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (!part.combos.some((c) => c[i] === a && c[j] === b)) return false; return true; };
  check('shake: too many, every two states of every two variables still meet, and it says it is not all of them', part.total === 6561 && !part.whole && part.pairs && part.combos.length === 40 && pairsMet(), [part.total, part.combos.length, part.pairs]);
  const few = L.shakeCombos(big, 5, L.sbxRandom(3));
  check('shake: with room for too few it says the pairs aren\'t all there', !few.pairs && few.combos.length === 5);
  const now = (id) => home[id].state, plans = L.shakePlans(sv.vars, all.combos, now, L.sbxRandom(7), [300000], 100), again = L.shakePlans(sv.vars, all.combos, now, L.sbxRandom(7), [300000], 100);
  check('shake: a combination is come to by setting only what differs; the same seed gives the same shake', plans.plans.every((p) => p.filter((s) => s.op === 'set').every((s) => String(home[s.id].state) !== s.state)) && JSON.stringify(plans) === JSON.stringify(again) && plans.of.length === plans.plans.length, plans.of);
  // (0.39.0b11, U13) what it says it tried is what was played: the one that is how things are now is none of the scenarios
  const cv = (n) => L.shakeCover(sv.vars, all.combos, plans, n), full = cv(plans.plans.length);
  check('shake: with room, those that set several things are played in more than one order', plans.plans.length > 7 && full.orders >= 2 && full.seqs === plans.plans.length, [plans.plans.length, full]);
  check('shake: every combination counts the one that is how things are now, for which nothing is set', plans.now.length === 1 && new Set(plans.of).size === 7 && full.whole && full.combos === 8 && full.total === 8 && full.pairs, [plans.now, full]);
  check('shake: stopped early, it is of what was played: not every combination, nor every two states', cv(3).seqs === 3 && !cv(3).whole && cv(3).combos === 4 && !cv(3).pairs && cv(3).orders === 1 && cv(0).combos === 1 && cv(0).orders === 0, [cv(3), cv(0)]);
  const single = plans.plans.map((p) => p.filter((s) => s.op === 'set').length).filter((n) => n === 1).length;
  check('shake: one that sets a single thing is one sequence, whatever the others have', single === 3, plans.plans.map((p) => p.filter((s) => s.op === 'set').map((s) => s.id).join('+')));
  // what was seen, and what was only named; an attribute that changed while its state didn't
  const CL = 'climate.t', ents = { ents: [{ id: CL, vals: [{ v: 'heat' }, { v: 'off' }] }, { id: CL, attr: 'fan_mode', vals: [{ v: 'low' }] }, { id: TEMP, vals: [{ v: '20' }] }] };
  const va = L.shakeVars({ [CL]: [{ s: 'heat', a: { fan_mode: 'high' } }, { s: 'heat', a: { fan_mode: 'low' } }, { s: 'heat' }], [TEMP]: [{ s: '17' }, { s: '24' }] }, ents).vars;
  check('shake: an attribute something goes by is an input like a state, and the value in between that is only named is told from those seen', va.map((v) => `${L.setKey(v)}:${v.vals.join('/')}:${v.made.join()}`).join(' ') === `${CL}|fan_mode:low/high: ${TEMP}:17/20/24:20`, va);
  const pa = L.shakePlans(va, L.shakeCombos(va, 100, L.sbxRandom(1)).combos, (id, attr) => (attr ? 'low' : '17'), L.sbxRandom(1), [], 100);
  check('shake: ... set as that attribute, and left alone where it is so already', pa.plans.flat().filter((s) => s.id === CL).every((s) => s.op === 'set' && s.state === null && s.attrs.fan_mode === 'high') && pa.plans.flat().some((s) => s.id === CL) && pa.now.length === 1, pa.plans);
  const exs = L.reachNew(items.map((x) => x.id));
  const n = await L.sbxShakeRun(mkOf(items), exs, plans.plans, { tz: TZ });
  const rs = L.reachResult(exs);
  check('shake: every scenario is played and gathered by how it ended; what it reaches counts like any other', n === plans.plans.length && rs.outcomes.reduce((a, o) => a + o.n, 0) === n && rs.outcomes.length >= 3 && ['light_on', 'guest'].every((k) => rs.pieces.find((p) => p.id === 'automation.' + k).level === 2), [n, rs.outcomes.map((o) => o.n), rs.pieces.map((p) => p.level)]);

  // two values of one attribute are two combinations, though neither says a state
  const fanny = auto('fanny', { triggers: [{ trigger: 'state', entity_id: TEMP, attribute: 'mode', to: 'high' }], actions: [call('fan.turn_on', FAN)] }), exa = L.reachNew([fanny.id]), at2 = (v) => [{ op: 'set', id: TEMP, state: null, attrs: { mode: v } }];
  await L.sbxShakeRun(mkOf([fanny]), exa, [at2('high'), at2('low')], { tz: TZ });
  check('shake: two values of an attribute are two combinations, and end two ways', exa.byCombo.size === 2 && L.reachResult(exa).outcomes.length === 2 && L.reachResult(exa).orders.length === 0, [[...exa.byCombo.keys()], L.reachResult(exa).outcomes.length]);

  // what made no difference, and what the order decided
  const idle = auto('idle', { triggers: [{ trigger: 'state', entity_id: TEMP }], conditions: [{ condition: 'numeric_state', entity_id: TEMP, above: 10, below: 5 }], actions: [call('fan.turn_on', FAN)] });
  const items3 = [lightOn, guest, idle], p3 = mkOf(items3)();
  await p3.start();
  const v3 = L.shakeVars({ [MOTION]: ['off', 'on'].map((s) => ({ s })), [GUEST]: ['off', 'on'].map((s) => ({ s })), [TEMP]: ['21', '22', '21'].map((s) => ({ s })) }, p3.inputs()).vars;
  const c3 = L.shakeCombos(v3, 100, L.sbxRandom(5)), pl3 = L.shakePlans(v3, c3.combos, now, L.sbxRandom(5), [], 100), ex3 = L.reachNew(items3.map((x) => x.id));
  await L.sbxShakeRun(mkOf(items3), ex3, pl3.plans, { tz: TZ, ids: v3.map((v) => v.id) });
  const r3 = L.reachResult(ex3), ord = r3.orders.map((pair) => pair.map((x) => did(r3.all.get(x.key).steps)));
  check('shake: what made no difference is found by playing scenarios again without it', v3.map((v) => v.id).sort().join() === [MOTION, GUEST, TEMP].sort().join() && r3.inert.join() === TEMP, [v3, r3.inert]);
  check('shake: every combination here sets the temperature, which is one of two states it was in and neither is what it is now', pl3.plans.every((p) => p.some((s) => s.id === TEMP)));
  check('shake: the same things set ending two ways is one finding, cut to what decides it: guest mode before motion or after', ord.length === 1 && ord[0].slice().sort().join(' | ') === [`${GUEST}=on,${MOTION}=on`, `${MOTION}=on,${GUEST}=on`].sort().join(' | ') && r3.orders[0][0].out.ran.join() !== r3.orders[0][1].out.ran.join() && r3.ordersIn >= 0, [ord, r3.ordersIn]);
  // two combinations that differ only in what makes no difference: one finding
  const st = (id, state) => ({ op: 'set', id, state }), ex4 = L.reachNew(items3.map((x) => x.id));
  await L.sbxShakeRun(mkOf(items3), ex4, ['21', '22'].flatMap((t) => [[st(GUEST, 'on'), st(TEMP, t), st(MOTION, 'on')], [st(MOTION, 'on'), st(TEMP, t), st(GUEST, 'on')]]), { tz: TZ, ids: [GUEST, TEMP, MOTION] });
  check('shake: two combinations that come to the same thing once cut down are one finding', ex4.orders.of === 2 && L.reachResult(ex4).orders.length === 1 && L.reachResult(ex4).ordersIn === 1, [ex4.orders.of, ex4.orders.list.map((f) => f.ids)]);

  // ---- rules it seems to keep
  {
    // (0.39.0b13) every piece found by the first few scenarios, a script by hand among them: the search still plays enough to read rules from
    const hand = { id: 'script.by_hand', cfg: { sequence: [call('fan.turn_on', FAN)] } }, press = auto('press', { triggers: [{ trigger: 'state', entity_id: 'input_button.go' }], actions: [call('fan.toggle', FAN)] });
    const its = [lightOn, hand, press], hm = Object.assign({}, home, { 'input_button.go': S('2026-01-01T00:00:00+00:00') }), exR = L.reachNew(its.map((x) => x.id));
    await L.sbxReach(mkOf(its, hm), exR, { budget: 20000, tz: TZ });
    const got = L.suggestRules(exR.runs, withOn(its, hm), []);
    check('0.39.0b13 suggest: rules are offered though every piece was found at once', L.reachResult(exR).pieces.every((p) => p.level === 2) && got.some((s) => s.x.k === 'within' && s.x.id === LAMP && s.x.other === MOTION), [exR.tried, got.map((s) => s.x)]);
    check('0.39.0b13 suggest: the moment a button was pressed is nothing to make a rule of', exR.runs.some((r) => r.log.some((e) => e.key === 'input_button.go')) && !got.some((s) => s.x.other === 'input_button.go'), got.map((s) => s.x));
  }
  const sug = L.suggestRules(ex.runs, withOn(items), []);
  const has = (x) => sug.some((s) => Object.entries(x).every(([k, v]) => s.x[k] === v));
  check('suggest: what answers what, read from the scenarios: the light comes on with motion', has({ k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 10 }), sug.map((s) => s.x));
  check('suggest: each is shown by at least two scenarios and broken by none', sug.every((s) => s.n >= 2 && s.of === ex.runs.length) && sug.length <= 8, sug);
  const evidence = { asked: null, gaps: [] }; // Synthetic, complete scenario traces below.
  const once = (t0) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: MOTION, from: 'off', to: 'on', you: true, set: false }, { id: 2, t: t0 + 1500, key: LAMP, from: 'off', to: 'on', you: false, set: true }] });
  {
    // (0.39.0b16, an outside audit, F) motion again two seconds before the scenario ends: whether the lamp answers that in time isn't known. Each of
    // these was counted as showing the rule, by its first answer: "shown by 2 scenarios of 2"
    const cut = (t0) => ({ evidence, t0, end: t0 + 100000, log: [...once(t0).log, { id: 3, t: t0 + 50000, key: LAMP, from: 'on', to: 'off', you: false, set: true }, { id: 4, t: t0 + 60000, key: MOTION, from: 'on', to: 'off', you: true, set: false }, { id: 5, t: t0 + 98000, key: MOTION, from: 'off', to: 'on', you: true, set: false }] });
    const lit = (l) => L.suggestRules(l, home, []).find((x) => x.x.k === 'within' && x.x.id === LAMP && x.x.other === MOTION), none = lit([cut(0), cut(500000)]), lone = lit([cut(0), once(500000)]), some = lit([cut(0), cut(500000), once(1000000), once(1500000)]), all = lit([once(0), once(500000)]);
    check('0.39.0b16 (F) a scenario that ends before the rule\'s time is up shows nothing of the rule: two of those offer none, nor does one beside a single scenario that shows it, and beside two that do show it they are counted apart', !none && !lone && !!some && [some.n, some.of, some.open].join() === '2,4,2' && [all.n, all.of, all.open].join() === '2,2,0', [none, lone, some, all]);
  }
  check('suggest: one scenario alone doesn\'t make a rule; two that show it do', L.suggestRules([once(0)], home, []).length === 0 && L.suggestRules([once(0), once(500000)], home, []).some((x) => x.x.k === 'within' && x.x.id === LAMP && x.n === 2), L.suggestRules([once(0)], home, []));
  // (after 0.39.0b13, an outside audit, D04) scenarios are counted, not how often it happened in them
  {
    const stays = (t0, secs) => { let t = t0 + 1000; const log = []; secs.forEach((n, i) => { log.push({ id: 2 * i + 1, t, key: LAMP, from: 'off', to: 'on', you: false, set: true }, { id: 2 * i + 2, t: t + n * 1000, key: LAMP, from: 'on', to: 'off', you: false, set: true }); t += n * 1000 + 60000; }); return { evidence, t0, end: t0 + 2e6, log }; }, of = (...runs) => { const x = L.suggestRules(runs, home, []).find((q) => q.x.k === 'atmost' && q.x.id === LAMP); return x ? [x.n, x.of, x.x.secs].join() : null; };
    const one = of(stays(0, [100, 300, 200])), two = of(stays(0, [100, 300, 200]), stays(5e6, [50])), three = of(stays(0, [100, 300, 200]), stays(5e6, [50]), { evidence, t0: 1e7, end: 1.1e7, log: [] }), least = of(stays(0, [50]), stays(5e6, [300]));
    check('0.39.0b14 (D04) suggest: three times in one scenario is one scenario, and no rule; with another it is 2 of 2, and 2 of 3 beside one without it, for as long as the longest', one === null && two === three.replace(',3,', ',2,') && two.startsWith('2,2,') && two === least, [one, two, three, least]);
    // (0.39.0b16) how many show it is counted by holding the rule to each scenario; in which of them the function was seen doing it is what
    // the scenarios kept here say. A lamp somebody turned on, which the function turned off, shows nothing of how long the function leaves it on
    const hand = (t0, n) => ({ evidence, t0, end: t0 + 2e6, log: [{ id: 1, t: t0 + 1000, key: LAMP, from: 'off', to: 'on', you: true, set: false }, { id: 2, t: t0 + 1000 + n * 1000, key: LAMP, from: 'on', to: 'off', you: false, set: true }] });
    const lone = of(stays(0, [100, 300]), hand(5e6, 50)), beside = of(stays(0, [100, 300]), hand(5e6, 50), stays(1e7, [50]));
    check('0.39.0b16 suggest: twice in one scenario, beside one in which somebody else turned it on, is one scenario of the function\'s and no rule; with another of its own it is 2 of 3', lone === null && !!beside && beside.startsWith('2,3,'), [lone, beside]);
  }
  // (0.39.0b8) two things answer motion: a light coming on, seen twice, and a fan's mode, seen every time: the state comes first
  const fan = 'fan.f', lit = (t0, on) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: MOTION, from: 'off', to: 'on', you: true, set: false }, { id: 2, t: t0 + 1400, key: fan, from: 'on', to: 'on', attrs: { preset_mode: 'high' }, you: false, set: true }]
    .concat(on ? [{ id: 3, t: t0 + 1500, key: LAMP, from: 'off', to: 'on', you: false, set: true }] : []) });
  const dark = (a) => [once(0), once(500000), Object.assign(once(900000), { vague: (id, attr) => id === LAMP && attr === a })];
  check('0.39.0b16 suggest: a rule about what wasn\'t known in one of the scenarios isn\'t offered, and one about the rest of it is', !L.suggestRules(dark(''), home, []).some((x) => x.x.id === LAMP) && L.suggestRules(dark('brightness'), home, []).some((x) => x.x.id === LAMP && x.n === 3), [dark('')].map((r) => L.suggestRules(r, home, [])));
  const both = L.suggestRules([lit(0, true), lit(500000, true), lit(1000000), lit(1500000)], Object.assign({}, home, { [LAMP]: S('on'), [fan]: S('on', { preset_mode: 'low' }) }), []).filter((y) => y.x.k === 'within');
  check('0.39.0b8 suggest: rules about states come before those about an attribute, however often each was seen', both.length === 2 && both[0].x.id === LAMP && !both[0].x.attr && both[1].x.attr === 'preset_mode' && both[1].n > both[0].n, both.map((y) => [y.x.id, y.x.attr, y.n]));
  check('suggest: a rule the function has already is not offered again', !L.suggestRules(ex.runs, withOn(items), [{ k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 30 }]).some((s) => s.x.k === 'within' && s.x.id === LAMP && s.x.otherIs === 'on'));
  check('suggest: nothing is offered that a scenario breaks', !L.suggestRules(ex.runs.concat([{ evidence, t0: 0, end: 100000, log: [{ id: 1, t: 1000, key: MOTION, from: 'off', to: 'on', you: true, set: false }] }]), withOn(items), []).some((s) => s.x.k === 'within' && s.x.id === LAMP && s.x.otherIs === 'on'));

  // ---- (0.39.0b3) a change that leaves the state as it was: an attribute set (a thermostat's fan, a light's brightness).
  // Found on a real home: stove on → the thermostat's fan on was offered as "the thermostat must be heat within 10 s"
  {
    const HOB = 'binary_sensor.hob', ZONE = 'climate.zone', AIR = 'sensor.air', fan = (m) => ({ action: 'climate.set_fan_mode', target: { entity_id: ZONE }, data: { fan_mode: m } });
    const its = [auto('hob_on', { triggers: [on(HOB, 'on')], actions: [fan('on')] }), auto('hob_off', { triggers: [on(HOB, 'off', { for: '00:03:00' })], actions: [fan('auto')] }),
      auto('air', { triggers: [{ trigger: 'numeric_state', entity_id: AIR, above: 1100 }], actions: [call('light.turn_on', LAMP)] })];
    const hm = { [HOB]: S('off'), [ZONE]: S('heat', { fan_mode: 'auto', fan_modes: ['auto', 'on'] }), [AIR]: S('700', { unit_of_measurement: 'ppm' }), [LAMP]: S('off'), 'sun.sun': S('above_horizon') };
    const e1 = mkOf(its, hm)(); await e1.start(); await e1.userSet(HOB, 'on'); await e1.advance(1000);
    const ent = e1.log.find((x) => x.kind === 'state' && x.key === ZONE), look = L.reachLook(e1);
    check('engine: a change that leaves the state as it was records which attributes changed, and to what', !!ent && ent.from === 'heat' && ent.to === 'heat' && JSON.stringify(ent.attrs) === '{"fan_mode":"on"}', ent);
    check('engine: ... and a change of state with nothing else changed records none', !('attrs' in e1.log.find((x) => x.kind === 'state' && x.key === HOB)), e1.log.find((x) => x.kind === 'state' && x.key === HOB));
    check('reach: what a scenario set of something whose state stayed is said as that, not as a state it left', JSON.stringify(look.out.attrs) === JSON.stringify([{ id: ZONE, attrs: { fan_mode: 'on' } }]) && !look.out.states.some((x) => x.id === ZONE), look.out);
    check('reach: ... so a check kept of it expects nothing of that state (it would pass whatever the fan did)', !L.outcomeExpect(look.out).some((x) => x.id === ZONE && x.k === 'state') && L.outcomeExpect(look.out).some((x) => x.k === 'ran' && x.id === 'automation.hob_on'), L.outcomeExpect(look.out));
    check('reach: ... it expects the attribute as the function left it: the fan mode on', JSON.stringify(L.outcomeExpect(look.out).filter((x) => x.id === ZONE)) === JSON.stringify([{ k: 'attr', id: ZONE, attr: 'fan_mode', state: 'on' }]), L.outcomeExpect(look.out));
    const ex5 = L.reachNew(its.map((x) => x.id)); await L.sbxReach(mkOf(its, hm), ex5, { budget: 30000, tz: TZ });
    const sg = L.suggestRules(ex5.runs, withOn(its, hm), []);
    // (the hob off and on again within the three minutes: no fan on auto then, and so no such rule. Whether a scenario tried that is Explore's draw)
    const flap = ex5.runs.some((r) => r.log.some((e, i) => e.key === HOB && e.to === 'off' && r.log.slice(i).some((f) => f.key === HOB && f.to === 'on' && f.t - e.t < 180000)));
    check('suggest: a state left as it was while an attribute was set makes no rule ("must be heat" of a fan turned on)', ex5.runs.some((r) => r.log.some((e) => e.key === ZONE && e.set)) && !sg.some((x) => x.x.id === ZONE && !x.x.attr), sg.map((x) => x.x));
    check('suggest: ... the rule is of what did change: the fan mode on within 10 s of the hob coming on', sg.some((x) => JSON.stringify(x.x) === JSON.stringify({ k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: HOB, otherIs: 'on', secs: 10 })) && sg.some((x) => x.x.attr === 'fan_mode' && x.x.is === 'auto' && x.x.otherIs === 'off' && x.x.secs === 300) === !flap, [flap, sg.map((x) => x.x)]);
    const e2 = mkOf(its, Object.assign({}, hm, { [ZONE]: S('heat', { fan_mode: 'on', fan_modes: ['auto', 'on'] }), [HOB]: S('on') }))(); await e2.start(); await e2.userSet(HOB, 'off', null, null, true); await e2.advance(200000);
    const look2 = L.reachLook(e2);
    check('reach: scenarios that end with another fan mode end another way', JSON.stringify(look2.out.attrs) === JSON.stringify([{ id: ZONE, attrs: { fan_mode: 'auto' } }]) && L.sigOf(look.out) !== L.sigOf(Object.assign({}, look.out, { attrs: look2.out.attrs })) && L.sigOf(look.out) === L.sigOf(JSON.parse(JSON.stringify(look.out))), [look.out, look2.out]);
    // a measurement at one exact number is no start for a rule, and no answer to one
    const num = (t0, v) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: AIR, from: '700', to: v, you: true, set: false }, { id: 2, t: t0 + 1500, key: LAMP, from: 'off', to: 'on', you: false, set: true }] });
    check('suggest: a measurement at one exact number is no start for a rule ("when it becomes 1,101 ppm")', L.suggestRules([num(0, '1101'), num(500000, '1101')], hm, []).length === 0, L.suggestRules([num(0, '1101'), num(500000, '1101')], hm, []).map((x) => x.x));
    const same = (t0) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: HOB, from: 'off', to: 'on', you: true, set: false }, { id: 2, t: t0 + 1500, key: ZONE, from: 'heat', to: 'heat', you: false, set: true, attrs: { fan_mode: 'on' } }, { id: 3, t: t0 + 2000, key: LAMP, from: 'off', to: 'on', you: false, set: true }] });
    const sg2 = L.suggestRules([same(0), same(500000)], hm, []);
    check('suggest: ... while what did change state right after it is still read', sg2.length === 2 && sg2.some((q) => q.x.id === LAMP && !q.x.attr && q.x.other === HOB) && sg2.some((q) => q.x.id === ZONE && q.x.attr === 'fan_mode'), sg2.map((x) => x.x));
    // a brightness is a number: no rule of it, as of no measurement
    const dim = (t0) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: HOB, from: 'off', to: 'on', you: true, set: false }, { id: 2, t: t0 + 1500, key: LAMP, from: 'on', to: 'on', you: false, set: true, attrs: { brightness: 80, effect: 'calm' } }] });
    const sg4 = L.suggestRules([dim(0), dim(500000)], Object.assign({}, hm, { [LAMP]: S('on', { brightness: 255, effect: 'none' }) }), []);
    check('suggest: of the attributes set, one that is a number makes no rule; one that is a word does', sg4.length === 1 && sg4[0].x.attr === 'effect' && sg4[0].x.is === 'calm', sg4.map((x) => x.x));
    // what the scenario itself set of an attribute can be what a rule starts from
    const mode = (t0) => ({ evidence, t0, end: t0 + 100000, log: [{ id: 1, t: t0 + 1000, key: ZONE, from: 'heat', to: 'heat', you: true, set: false, attrs: { preset_mode: 'away' } }, { id: 2, t: t0 + 1500, key: LAMP, from: 'on', to: 'off', you: false, set: true }] });
    const sg5 = L.suggestRules([mode(0), mode(500000)], Object.assign({}, hm, { [LAMP]: S('on') }), []);
    check('suggest: an attribute the scenario set can be what a rule starts from', sg5.some((q) => JSON.stringify(q.x) === JSON.stringify({ k: 'within', id: LAMP, is: 'off', other: ZONE, otherAttr: 'preset_mode', otherIs: 'away', secs: 10 })), sg5.map((x) => x.x));
    // how long something stays as an automation put it isn't cut short by an attribute set meanwhile
    const stay = (t0) => ({ evidence, t0, end: t0 + 400000, log: [{ id: 1, t: t0 + 1000, key: LAMP, from: 'off', to: 'on', you: false, set: true }, { id: 2, t: t0 + 100000, key: LAMP, from: 'on', to: 'on', you: false, set: true, attrs: { brightness: 80 } }, { id: 3, t: t0 + 200000, key: LAMP, from: 'on', to: 'off', you: false, set: true }] });
    const sg3 = L.suggestRules([stay(0), stay(1000000)], hm, []).find((x) => x.x.k === 'atmost' && x.x.id === LAMP);
    check('suggest: how long something stays on isn\'t cut short by its brightness being set meanwhile', !!sg3 && sg3.x.secs === 300 && sg3.n === 2, sg3);
  }

  // ---- 0.39.0b12: what it never tried, and called a fault
  {
    const BTN = 'input_button.go', NUM = 'input_number.level', SEL = 'input_select.season', GRP = 'group.leaks', CL = 'climate.hall';
    const st = Object.assign({}, home, { [BTN]: S('2026-01-01T00:00:00+00:00'), [NUM]: S('20.0', { min: 5, max: 20, step: 0.5 }), [SEL]: S('winter', { options: ['winter', 'spring', 'summer'] }), [GRP]: S('off'), [CL]: S('off', { hvac_modes: ['off', 'heat', 'cool'] }), 'sensor.gone': S('5') });
    const seqOf = (id) => [call('light.toggle', id || LAMP)], script = (id, cfg) => ({ id: 'script.' + id, cfg });
    const its = [
      auto('pressed', { triggers: [{ trigger: 'state', entity_id: BTN }], actions: seqOf() }),
      auto('level', { triggers: [{ trigger: 'state', entity_id: NUM }], actions: seqOf() }),
      auto('event', { triggers: [{ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'CLOSE' } }], actions: seqOf() }),
      auto('mqtt', { triggers: [{ trigger: 'mqtt', topic: 'home/+/alarm', payload: 'wet' }], actions: seqOf() }),
      auto('dry', { triggers: [on(GRP, 'off', { for: { hours: 1 } })], actions: seqOf() }),
      auto('mode', { triggers: [{ trigger: 'climate.hvac_mode_changed', target: { entity_id: CL }, options: { hvac_mode: ['heat'] } }], actions: seqOf() }),
      auto('gone', { triggers: [{ trigger: 'time_pattern', minutes: '/30' }], conditions: ["{{ states('sensor.gone') in ['unknown', 'unavailable'] }}"], actions: seqOf() }),
      script('alone', { fields: { who: { example: 'me' }, n: { selector: { number: { min: 3 } } } }, sequence: seqOf() }),
    ];
    const T = async (t, v, e) => ({ ok: true, value: /sensor\.gone/.test(t) ? ['unknown', 'unavailable'].includes(e.get('sensor.gone').state) : false });
    const eng = mkOf(its, st, { tpl: T })(); await eng.start();
    const ins = eng.inputs(), v = (id) => ((ins.ents.find((x) => x.id === id && !x.attr) || {}).vals || []).map((x) => x.v);
    check('0.39.0b12 inputs: a button watched for any change can be pressed; a number is a step on, as far as it goes', v(BTN).length === 1 && v(BTN)[0].startsWith('\u0000') === L.SBX_PRESS.startsWith('\u0000') && v(BTN)[0] === L.SBX_PRESS && v(NUM).join() === '19.5', [v(BTN), v(NUM)]);
    check('0.39.0b12 inputs: what is named in one state only has another, whatever it is', v(GRP).join() === 'off,on' && v(CL).join() === 'heat,off' && v('sensor.gone').includes('unavailable'), [v(GRP), v(CL), v('sensor.gone')]);
    check('0.39.0b12 inputs: an event, a message and a script nothing here calls can be sent and run, with what they ask for', JSON.stringify(ins.events.map((x) => [x.type, x.data])) === '[["mobile_app_notification_action",{"action":"CLOSE"}]]' && JSON.stringify(ins.mqtt.map((x) => [x.topic, x.payload])) === '[["home/x/alarm","wet"]]' && JSON.stringify(ins.runs.map((x) => [x.id, x.vars, x.inner])) === '[["script.alone",{"who":"me","n":3},false]]', [ins.events, ins.mqtt, ins.runs]);
    const ex = L.reachNew(its.map((x) => x.id)); await L.sbxReach(mkOf(its, st, { tpl: T }), ex, { budget: 30000, tz: TZ });
    const p = Object.fromEntries(L.reachResult(ex).pieces.map((x) => [x.id.split('.')[1], x.level]));
    check('0.39.0b12 reach: each of these is started, by what a person or a device would do', Object.values(p).every((l) => l === 2), p);
  }
  // looked for by what its conditions ask for, not by chance; a script through who calls it
  {
    const st = Object.assign({}, home, { 'input_select.season': S('winter', { options: ['winter', 'spring', 'summer'] }), 'switch.heater': S('on'), 'binary_sensor.window': S('on'), [FAN]: S('off') });
    const four = auto('four', { triggers: [{ trigger: 'numeric_state', entity_id: TEMP, above: 26, for: { minutes: 10 } }], conditions: [{ condition: 'state', entity_id: 'input_select.season', state: 'summer' }, { condition: 'and', conditions: [{ condition: 'state', entity_id: 'switch.heater', state: 'off' }, { condition: 'not', conditions: [{ condition: 'state', entity_id: 'binary_sensor.window', state: 'on' }] }] }, { condition: 'numeric_state', entity_id: POWER, below: 2 }, { condition: 'time', after: '20:00:00', weekday: ['wed'] }], actions: [call('fan.turn_on', FAN)] });
    const ex = L.reachNew([four.id]); await L.sbxReach(mkOf([four], st), ex, { budget: 30000, tz: TZ });
    const r = L.reachResult(ex);
    check('0.39.0b12 reach: one with six conditions is found by setting what they ask for, in a handful of scenarios', r.pieces[0].level === 2 && r.tried < 120, [r.pieces, r.tried]);
    const n = L.reachNeeds(four.cfg, (id) => st[id], { now: T0, tz: TZ });
    check('0.39.0b12 needs: each condition said outright is a step, a "not" the other state, and the day and hour a wait', JSON.stringify(n) === JSON.stringify([{ wait: 2 * 864e5 }, { wait: 1201 * 60000, clock: true }, { op: 'set', id: 'input_select.season', state: 'summer' }, { op: 'set', id: 'switch.heater', state: 'off' }, { op: 'set', id: 'binary_sensor.window', state: 'off' }, { op: 'set', id: POWER, state: '1' }]), n);
    const close = { id: 'script.close', cfg: { sequence: [call('cover.close_cover', DOOR)] } };
    const left = auto('left', { triggers: [on(DOOR, 'open', { for: '00:15:00' })], actions: [{ if: [{ condition: 'state', entity_id: GUEST, state: 'on' }, { condition: 'state', entity_id: 'input_select.season', state: 'summer' }, { condition: 'numeric_state', entity_id: TEMP, above: 30 }, { condition: 'state', entity_id: 'binary_sensor.window', state: 'off' }], then: [{ action: 'script.close' }] }] });
    const c = L.reachCallers('script.close', new Map([[left.id, left], ['script.close_all', { id: 'script.close_all', cfg: { sequence: [{ action: 'script.close_all' }] } }]]));
    check('0.39.0b12 callers: who calls a script, with what has to be so on the way to the call; one whose name only begins alike is no caller', c.length === 1 && c[0].id === left.id && c[0].cfg.conditions.length === 4 && c[0].cfg.conditions[0].entity_id === GUEST, c);
    const ex2 = L.reachNew([left.id, close.id]); await L.sbxReach(mkOf([left, close], st), ex2, { budget: 30000, tz: TZ });
    const r2 = L.reachResult(ex2), way = r2.all.get(r2.pieces.find((x) => x.id === close.id).key).steps;
    check('0.39.0b12 reach: a script called here is found through its caller (four things so, and the door left open), not run by hand', did(way).split(',').sort().join() === ['binary_sensor.window=off', `${DOOR}=open`, `${GUEST}=on`, 'input_select.season=summer', `${TEMP}=31`].join() && r2.tried < 200, [did(way), r2.tried]);
    // nothing that starts it can be done here: said as that, and not as stuck
    const sun = auto('sun', { triggers: [{ trigger: 'sun.elevation_changed', options: { threshold: { type: 'any' } } }], actions: [] });
    const ex3 = L.reachNew([sun.id, closed.id]); await L.sbxReach(mkOf([sun, closed]), ex3, { budget: 1500, tz: TZ });
    const p3 = L.reachResult(ex3).pieces.find((x) => x.id === sun.id);
    check('0.39.0b12 reach: one that nothing here can start is said to be that, and not to have been looked for', p3.level === 0 && p3.none && !p3.looked, p3);
  }
  // several side by side find what one by one does, and a search out of time goes on from where it was
  {
    const mk = mkOf(items), goal = (eng) => { const l = L.reachLook(eng); return l.ran.has(guest.id) ? { t: l.last, until: l.last } : null; };
    const go = async (wide) => { const seen = [], r = await L.sbxSeek(mk, goal, Object.assign({ wide, budget: 30000, shrink: 30000, max: 300, onRun: (x) => seen.push(did(x.steps)) }, L.sbxSeekOf(items.map((x) => x.cfg), TZ))); return { steps: r.found && did(r.found.steps), tried: r.tried, seen: seen.slice(0, r.tried) }; };
    const a = await go(1), b = await go(9);
    check('0.39.0b12 seek: scenarios played side by side are taken in in their order: the same is found, after as many', a.steps === `${GUEST}=on,${MOTION}=on` && JSON.stringify(a) === JSON.stringify(b), [a.steps, a.tried, b.steps, b.tried]);
    // (after 0.39.0b16: found on a machine of GitHub's that was slow. With time left, what was found is cut all the way down, however long that takes)
    const cutTo = async (shrink) => (await L.sbxSeek(mk, goal, { singles: false, random: false, bare: true, plans: [[{ op: 'set', id: TEMP, state: '25' }, { wait: 1000 }, { op: 'set', id: GUEST, state: 'on' }, { wait: 1000 }, { op: 'set', id: MOTION, state: 'on' }]], budget: 30000, shrink })).found, all = await cutTo(30000), brief = await cutTo(1);
    check('0.39.0b17 seek: with time left, what was found is cut down to the fewest steps, however slow each is', all && brief && did(all.steps) === `${GUEST}=on,${MOTION}=on` && JSON.stringify(all.steps) === JSON.stringify(brief.steps), [all && all.steps, brief && brief.steps]);
    // (a bench that is far away: every answer of it a while later)
    const far = (ms, seen = () => {}) => { const o = opts(withOn(items), items), ask = o.bench.o.ask; o.bench.o.ask = async (m) => { seen(m.plays.length); await new Promise((q) => setTimeout(q, ms)); return ask(m); }; return mkOf(items, home, null, o); };
    const plain = (await L.sbxSeek(far(900), goal, { singles: false, random: false, bare: true, budget: 3000, plans: [[...['25', '26', '27', '28'].flatMap((state) => [{ op: 'set', id: TEMP, state }, { wait: 1000 }]), { op: 'set', id: GUEST, state: 'on' }, { wait: 1000 }, { op: 'set', id: MOTION, state: 'on' }]] })).found;
    check('0.39.1 seek: with no time to keep, what was found is cut all the way down on a Home Assistant that takes a second for each answer', !!(plain && all) && JSON.stringify(plain.steps) === JSON.stringify(all.steps), plain && plain.steps);
    // (a few are together whatever one search does: the times of a day it runs with nothing done go side by side)
    let most = 0;
    const slow = far(60, (n) => { most = Math.max(most, n); });
    const ex = L.reachNew([guest.id]), t0 = Date.now();
    await L.sbxReach(slow, ex, { budget: 2000, tz: TZ, breathe: (ms) => new Promise((q) => setTimeout(q, ms || 0)) });
    check('0.39.0b12 seek: several are on their way at once, in one message', most >= 12 && ex.tried > 20, [most, ex.tried]);
    check('0.39.0b12 reach: it ends in about the time it was given', Date.now() - t0 < 9000, Date.now() - t0);
    // (a bench that comes to one after another, a second and a half each)
    const cut = L.reachNew([guest.id]), nap = (ms) => new Promise((q) => setTimeout(q, ms || 0)), o1 = opts(withOn(items), items), play = o1.bench.play.bind(o1.bench), never1 = mkOf(items, home, null, o1);
    let nth = 0;
    o1.bench.play = async (...x) => { const n = nth++, r = await play(...x); await nap(n * 1500); return r; };
    await L.sbxReach(never1, cut, { budget: 300, tz: TZ, breathe: nap });
    const first = Object.assign({}, cut.singles), pc = L.reachResult(cut).pieces[0];
    await L.sbxReach(slow, cut, { budget: 4000, tz: TZ, breathe: nap });
    check('0.39.0b12 reach: out of time it says how many of the single things were done, and calls nothing looked for', !first.all && first.done < first.n && !pc.looked && !pc.none, [first, pc]);
    check('0.39.0b12 ... and looking further goes on from there', cut.singles.all && cut.singles.done === cut.singles.n && L.reachResult(cut).pieces[0].level === 2, cut.singles);
    // (after 0.39.2: on a slow machine of GitHub's, where the time was up after some thirty. What the fortieth scenario finds a way for isn't stuck after twenty)
    const shut = Object.assign({}, guest, { cfg: Object.assign({}, guest.cfg, { conditions: [{ condition: 'template', value_template: '{{ false }}' }] }) }), its = items.filter((i) => i.id !== guest.id).concat(shut), at = L.reachNew([shut.id]), mk2 = mkOf(its, home);
    await L.sbxReach(mk2, at, { budget: 60000, tz: TZ, stopped: () => at.singles && at.singles.all && at.targets.get(shut.id).tried > 0 || at.tried >= (at.singles ? at.singles.n : 1e9) + 40 });
    const some = L.reachResult(at).pieces[0], own = at.targets.get(shut.id).tried;
    await L.sbxReach(mk2, at, { budget: 60000, tz: TZ });
    const more = L.reachResult(at).pieces[0];
    check('0.39.3 reach: after some thirty scenarios of its own a piece isn\'t said to be stuck, and once looked further for it is', own >= 20 && own < 60 && !some.looked && more.looked && more.level < 2, [own, some, at.targets.get(shut.id).tried, more]);
  }
  // 0.39.0b16: searches that are nothing to each other go side by side, and what they come to is taken in in their order
  {
    const nap = (ms) => new Promise((q) => setTimeout(q, ms)), took = [];
    let now = 0, most = 0;
    await L.abreast([50, 5, 30, 1, 20, 5, 1, 10], async (ms, i, take) => {
      most = Math.max(most, ++now);
      for (let k = 0; k < 2; k++) { await nap(ms); take(() => took.push(`${i}.${k}`)); }
      now--; return ms;
    }, (ms, what, i) => took.push(`${i}=${what}`));
    check('0.39.0b16 side by side: what each comes to is taken in in the order of the list, whichever was over first', took.join(' ') === [50, 5, 30, 1, 20, 5, 1, 10].map((ms, i) => `${i}.0 ${i}.1 ${i}=${ms}`).join(' ') && most > 3 && most < 8, [took.join(' '), most]);
    const did = [], failed = await L.abreast([0, 1, 2, 3, 4, 5, 6, 7, 8], async (x) => { did.push(x); await nap(x === 1 ? 1 : 30); if (x === 1) throw new Error('no bench'); did.push('over ' + x); }).then(() => 'none', (e) => e.message);
    check('0.39.0b16 side by side: one that fails fails them all, when those on their way are over, and no more are begun', failed === 'no bench' && did.filter((x) => typeof x === 'number').length === 6 && did.filter((x) => typeof x !== 'number').length === 5, [failed, did]);
    // eight pieces, each with two conditions to be met first: over a bench that is far away as many are looked for at once, and what is found is the same
    const NAMES = [...'abcdefgh'], its = NAMES.map((n) => auto('p' + n, { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'state', entity_id: 'input_boolean.' + n, state: 'on' }, { condition: 'state', entity_id: GUEST, state: 'on' }], actions: [call('fan.turn_on', FAN)] }));
    const st = Object.assign(Object.fromEntries(NAMES.map((n) => ['input_boolean.' + n, S('off')])), home), looked = async (wait) => {
      const o = opts(withOn(its, st), its), ask = o.bench.o.ask, on1 = { now: 0, most: 0, all: 0, bare: 0 };
      o.bench.o.ask = async (m) => { on1.all++; on1.bare += m.plays.filter((p) => !p.plan && !(p.steps || []).length).length; on1.most = Math.max(on1.most, ++on1.now); await nap(wait(on1.all)); const r = await ask(m); on1.now--; return r; };
      const ex = L.reachNew(its.map((x) => x.id));
      await L.sbxReach(mkOf(its, st, null, o), ex, { budget: 20000, tz: TZ, breathe: (ms) => nap(ms || 0) });
      return { on1, found: L.reachResult(ex).pieces.map((p) => [p.id, p.level, p.key]), tried: ex.tried };
    };
    const near = await looked(() => 0), far = await looked((n) => 20 + (n * 37) % 50);
    check('0.39.0b16 reach: pieces are looked for side by side, and over a far and uneven connection the same is found, after as many scenarios', far.on1.most >= 4 && near.found.length === 8 && near.found.every(([, l]) => l === 2) && JSON.stringify([near.found, near.tried]) === JSON.stringify([far.found, far.tried]), [near, far]);
    check('0.39.0b16 reach: what can be done there is asked once, not by every search again', near.on1.bare === 1 && far.on1.bare === 1, [near.on1, far.on1]);
  }
  // a shake of what never changed: the states the configs name
  {
    const pr = mkOf([guest, auto('t', { triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: 'timer.x' } }], conditions: [{ condition: 'state', entity_id: 'timer.x', state: 'active' }], actions: [] })], Object.assign({ 'timer.x': S('idle') }, home))(); await pr.start();
    const h = { [MOTION]: ['off', 'on', 'off'].map((s) => ({ s })), [GUEST]: [{ s: 'off' }], 'timer.x': [{ s: 'idle' }] }, a = L.shakeVars(h, pr.inputs(), { named: true }).vars, b = L.shakeVars(h, pr.inputs()).vars;
    check('0.39.0b12 shake: what didn\'t change in the week is shaken through the states the configs name, after what did, and said to be only named; never a timer', JSON.stringify(a.map((x) => [x.id, x.vals, x.made])) === JSON.stringify([[MOTION, ['off', 'on'], []], [GUEST, ['off', 'on'], ['on']]]) && b.length === 1, a);
  }
  // 0.39.0b12, an outside audit (B07): what is offered to be kept of a scenario is what a check of it comes to, however its runs ended
  {
    const PUMP = 'switch.pump', RGB = 'light.strip', turn = { action: 'switch.toggle', target: { entity_id: PUMP } }, st = Object.assign({ [PUMP]: S('off'), [RGB]: S('off', { supported_color_modes: ['rgb'] }) }, home);
    const ways = { finished: [turn], stopped: [turn, { stop: 'Done' }], 'stopped at once': [{ stop: 'Done' }], error: [turn, { stop: 'No', error: true }], waiting: [turn, { delay: '02:00:00' }], condition: [turn, { condition: 'state', entity_id: MOTION, state: 'off' }], color: [{ action: 'light.turn_on', target: { entity_id: RGB }, data: { rgb_color: [20, 30, 40] } }] };
    const got = {};
    for (const [k, actions] of Object.entries(ways)) {
      const its = [auto('p', { mode: 'restart', triggers: [on(MOTION, 'on'), on(GUEST, 'on')], actions })], mk = mkOf(its, st), ex = L.reachNew(['automation.p']);
      await L.sbxReach(mk, ex, { budget: 1500, tz: TZ });
      const r = L.reachResult(ex), all = [...r.all.values()];
      let bad = 0, kinds = new Set();
      for (const s of all) {
        const expect = L.outcomeExpect(s.out); expect.forEach((x) => kinds.add(x.k + (x.attr ? ':' + x.attr + '=' + x.state : '')));
        if (!expect.length) continue;
        const states = withOn(its, st), c = L.cleanCheck({ id: 'c', name: 'c', at: T0, items: its.map((x) => x.id), start: states, steps: s.steps, answers: [], expect }), res = await L.runCheck(c, opts(states, its));
        if (!res.ok || c.expect.length !== expect.length) bad++;
      }
      got[k] = [all.length > 0, bad, [...kinds].sort().join('+')].join();
    }
    check('0.39.0b12 (B07) each scenario found, kept as a check, passes on what it was found on', Object.values(got).every((x) => x.startsWith('true,0,')), got);
    check('0.39.0b12 (B07) ... of a run that was stopped it expects that, and of one that ended in an error nothing; a color is a value like any other', got.finished === 'true,0,ran+state' && got.stopped === 'true,0,state+stopped' && got['stopped at once'] === 'true,0,stopped' && got.error === 'true,0,state' && got.waiting === 'true,0,ran+state' && got.condition === 'true,0,state+stopped' && got.color === 'true,0,attr:rgb_color=[20,30,40]+ran+state', got);
  }
  // 0.39.0b12: a threshold in °C on a sensor in °F, which the weekly reference home has: it called this stuck
  {
    const T = 'sensor.attic', hot = auto('hot', { triggers: [{ trigger: 'temperature.crossed_threshold', target: { entity_id: T }, options: { threshold: { type: 'above', value: { number: 50, unit_of_measurement: '°C' } } } }], actions: [call('fan.turn_on', FAN)] });
    const st = Object.assign({ [T]: S('70', { device_class: 'temperature', unit_of_measurement: '°F' }) }, home), more = { haVersion: '2026.12.3' }, mk = mkOf([hot], st, more), e = mk();
    await e.start(); await e.userSet(T, '105'); const cool = e.log.filter((x) => x.kind === 'trigger').length; await e.userSet(T, '123');
    check('0.39.0b12 a threshold in another unit is compared as Home Assistant does: 105 °F isn\'t above 50 °C, and 123 °F is', cool === 0 && e.log.filter((x) => x.kind === 'trigger').length === 1, [cool, e.log.filter((x) => x.kind === 'trigger').length]);
    const ex = L.reachNew([hot.id]); await L.sbxReach(mk, ex, { budget: 30000, tz: TZ });
    const p = L.reachResult(ex).pieces[0], vals = mk().inputs().ents.find((x) => x.id === T).vals.map((x) => x.v);
    check('0.39.0b12 ... and Explore tries either side of it in the unit the sensor has', p.level === 2 && vals.join() === '123,122', [p, vals]);
    // 0.39.0b13 (an outside audit): the same limit as another entity's, and every other number a trigger compares in a way of its own
    const LIM = 'sensor.lim', C = { device_class: 'temperature', unit_of_measurement: '°C' };
    const tries = async (trigger, id, own, value, lim, type = 'above') => {
      const it = auto('x', { triggers: [{ trigger, target: { entity_id: id }, options: { threshold: { type, value } } }], actions: [call('fan.turn_on', FAN)] }), make = mkOf([it], Object.assign({ [id]: own }, lim ? { [LIM]: lim } : null, home), more), one = make(), in1 = one.inputs(), x = L.reachNew([it.id]);
      await L.sbxReach(make, x, { budget: 2500, tz: TZ });
      const l = in1.lims.find((y) => y.by === it.id);
      return { vals: (in1.ents.find((y) => y.id === id) || { vals: [] }).vals.map((v) => v.v).join(), level: L.reachResult(x).pieces[0].level, why: l && (l.above || l.below).why, unfit: l && l.unfit, tried: l && l.tried.join(), own: l && (l.above || l.below).own, at: in1.ents.some((y) => y.id === LIM) };
    };
    const F = S('70', { device_class: 'temperature', unit_of_measurement: '°F' }), cross = 'temperature.crossed_threshold', of = { entity: LIM };
    const lit = await tries(cross, T, F, { number: 50, unit_of_measurement: '°C' }), by = await tries(cross, T, F, of, S('50', C));
    check('0.39.0b13 (C03) a limit that is another entity\'s is tried in the sensor\'s own unit, just as one written there; and it is something to set too', lit.vals === '123,122' && by.vals === lit.vals && by.level === 2 && by.tried === '123,122' && by.own === 50 && by.at && !lit.at, [lit, by]);
    const no = { gone: await tries(cross, T, F, of, null), nan: await tries(cross, T, F, of, S('unknown', C)), unit: await tries(cross, T, F, of, S('50', { unit_of_measurement: '%' })), own: await tries(cross, T, S('70', { device_class: 'temperature' }), { number: 50, unit_of_measurement: '°C' }) };
    check('0.39.0b13 (C03) ... one that can\'t be told says why, and nothing is made up to try', no.gone.why === 'gone' && no.nan.why === 'nan' && no.unit.why === 'unit' && no.own.unfit === true && Object.values(no).every((x) => !x.vals && x.level === 0), no);
    const lamp = await tries('light.brightness_crossed_threshold', 'light.den', S('on', { brightness: 20 }), { number: 50 }), tv = await tries('media_player.volume_crossed_threshold', 'media_player.den', S('playing', { volume_level: 0.9 }), { number: 40 }, null, 'below'), full = await tries('light.brightness_crossed_threshold', 'light.den', S('on', { brightness: 20 }), { number: 100 });
    check('0.39.0b13 a light\'s brightness and how loud something plays are tried as they have them, for a limit in percent; past 100 % there is nothing', lamp.vals === '128' && lamp.level === 2 && tv.vals === '0.3,0.4' && tv.level === 2 && full.vals === '255' && full.level === 0, [lamp, tv, full]);
    const need = L.reachNeeds({ conditions: [{ condition: 'numeric_state', entity_id: T, above: LIM }] }, (id) => (id === LIM ? S('50', {}) : null));
    check('0.39.0b13 what a condition asks for goes by another entity\'s number too', need.length === 1 && need[0].state === '51', need);
    // to the degree: met isn't crossed, in whatever unit
    const exact = await Promise.all([['°F', '122', 50], ['°F', '68', 20], ['K', '323.15', 50]].map(async ([u, v, n]) => { const it = auto('x', { triggers: [{ trigger: cross, target: { entity_id: T }, options: { threshold: { type: 'above', value: { number: n, unit_of_measurement: '°C' } } } }], actions: [] }), q = mkOf([it], { [T]: S('1', { device_class: 'temperature', unit_of_measurement: u }) }, more)(); await q.start(); await q.userSet(T, v); return q.log.filter((x) => x.kind === 'trigger').length; }));
    check('0.39.0b13 (C05) a limit met to the degree in another unit isn\'t passed', exact.join() === '0,0,0', exact);
  }
})();
