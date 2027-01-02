// How functions depend on each other (0.39.0, lib/fnmap.js): what makes a connection and what doesn't, and what feels a change.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const r = (role, ref, more) => Object.assign({ role, ref, svc: role === 'action' ? 'turn_on' : null, off: false }, more);
const FN = { 'automation.leave': ['away'], 'automation.heat': ['heating'], 'automation.lights': ['lights'], 'automation.siren': ['alarm'], 'script.warm': ['heating'], 'automation.night': ['lights', 'alarm'], 'automation.free': [], 'automation.vac': ['clean'] };
const base = (logic, more = {}) => Object.assign({ logic, fnsOf: (id) => FN[id] || [], functions: ['away', 'heating', 'lights', 'alarm', 'clean'], reached: (x) => (x.ref === 'area:hall' ? ['light.hall', 'light.stairs'] : []), sources: {}, states: {} }, more);
const map = (logic, more) => L.functionMap(base(logic, more));
const one = (m, id) => m.links.find((l) => l.id === id);

const m = map([
  { id: 'automation.leave', refs: [r('trigger', 'person.a'), r('action', 'input_boolean.away'), r('action', 'light.hall'), r('action', 'script.warm'), r('action', 'event:left_home')] },
  { id: 'automation.heat', refs: [r('trigger', 'input_boolean.away'), r('condition', 'person.a'), r('action', 'climate.x')] },
  { id: 'automation.lights', refs: [r('condition', 'input_boolean.away'), r('trigger', 'binary_sensor.motion'), r('action', 'light.hall')] },
  { id: 'automation.siren', refs: [r('trigger', 'event:left_home'), r('action', 'siren.x')] },
  { id: 'automation.vac', refs: [r('trigger', 'person.a'), r('action', 'vacuum.x')] },
  { id: 'automation.free', refs: [r('action', 'vacuum.x'), r('trigger', 'light.hall')] },
]);
check('a connection: what one sets is what the other goes by, what it runs, and an event it fires', m.links.map((l) => l.id).join() === 'away>alarm,away>heating,away>lights', m.links.map((l) => l.id));
const h = one(m, 'away>heating');
check('... with exactly what makes it: which automation sets what, and how the other goes by it', h.starts && h.why.map((y) => `${y.set}:${y.ent}:${y.read.map((x) => x.id + '=' + x.how)}`).join(';') === 'automation.leave:input_boolean.away:automation.heat=starts;automation.leave:script.warm:script.warm=runs', h.why);
check('... only asked about is weaker than set going by', one(m, 'away>lights').starts === false && one(m, 'away>lights').why[0].read[0].how === 'asks');
check('... reading the same thing is no connection, nor is anything in no function', !m.links.some((l) => /clean/.test(l.id)) && m.nodes.find((n) => n.label === 'clean').lone === true);
check('two that command one thing, neither going by it, are listed apart', m.both.length === 1 && m.both[0].a === 'away' && m.both[0].b === 'lights' && m.both[0].ents[0].ent === 'light.hall' && m.both[0].ents[0].b.join() === 'automation.lights', m.both);
check('a function\'s numbers: its automations, what it feeds and what feeds it', JSON.stringify(m.nodes.find((n) => n.label === 'away')) === JSON.stringify({ label: 'away', n: 1, out: 3, into: 0, lone: false }));

const via = map([{ id: 'automation.leave', refs: [r('action', 'area:hall')] }, { id: 'automation.heat', refs: [r('trigger', 'light.stairs')] }]);
check('through an area: the light in it', one(via, 'away>heating').why[0].ent === 'light.stairs');
const grp = map([{ id: 'automation.leave', refs: [r('action', 'light.all')] }, { id: 'automation.heat', refs: [r('trigger', 'light.stairs')] }], { states: { 'light.all': { attributes: { entity_id: ['light.stairs'] } } } });
check('through a group: its member, saying which group', ((one(grp, 'away>heating') || { why: [{}] }).why[0].ent) === 'light.stairs' && one(grp, 'away>heating').why[0].via === 'light.all', grp.links);
const tpl = map([{ id: 'automation.leave', refs: [r('action', 'input_boolean.away')] }, { id: 'automation.heat', refs: [r('trigger', 'binary_sensor.empty')] }], { sources: { 'binary_sensor.empty': { entities: ['input_boolean.away'] } } });
check('through a sensor worked out from it: what is set, and what is read', one(tpl, 'away>heating').why[0].ent === 'input_boolean.away' && one(tpl, 'away>heating').why[0].as === 'binary_sensor.empty', tpl.links);
const same = map([{ id: 'automation.lights', refs: [r('action', 'input_boolean.x')] }, { id: 'automation.night', refs: [r('trigger', 'input_boolean.x')] }]);
check('an automation in two functions makes no connection between those two', same.links.length === 0, same.links);
const off = map([{ id: 'automation.leave', refs: [r('action', 'input_boolean.away', { off: true })] }, { id: 'automation.heat', refs: [r('trigger', 'input_boolean.away')] }]);
check('a step that is turned off makes none', off.links.length === 0);
const loop = map([{ id: 'automation.leave', refs: [r('trigger', 'switch.b'), r('action', 'switch.a')] }, { id: 'automation.heat', refs: [r('trigger', 'switch.a'), r('action', 'switch.b')] }]);
check('two that set each other going are connected both ways', loop.links.map((l) => l.id).join() === 'away>heating,heating>away');

const o = base([
  { id: 'automation.leave', refs: [r('trigger', 'person.a'), r('action', 'input_boolean.away')] },
  { id: 'automation.heat', refs: [r('trigger', 'binary_sensor.empty'), r('action', 'climate.x')] },
  { id: 'automation.lights', refs: [r('trigger', 'climate.x'), r('action', 'light.hall')] },
  { id: 'automation.siren', refs: [r('trigger', 'light.other')] },
  { id: 'automation.vac', refs: [r('action', 'person.a')] },
], { sources: { 'binary_sensor.empty': { entities: ['input_boolean.away'] } } });
const f = L.feltBy('person.a', o);
check('what feels a change: near and far, each with the way there', f.all.map((x) => x.label + x.steps).join() === 'away1,heating2,lights3' && f.all[1].path.join() === 'person.a,automation.leave,input_boolean.away,binary_sensor.empty,automation.heat', f.all);
check('... what names it: what goes by it and what sets it, which doesn\'t feel it', f.direct.map((d) => d.id + '=' + d.how).join() === 'automation.leave=starts,automation.vac=sets' && !f.all.some((x) => x.label === 'clean'), f.direct);
// (0.39.0b4) what a change reaches: the other functions that could behave differently
{
  const o2 = base([
    { id: 'automation.leave', refs: [r('trigger', 'person.a'), r('action', 'input_boolean.away'), r('action', 'script.warm')] },
    { id: 'automation.heat', refs: [r('trigger', 'input_boolean.away'), r('action', 'climate.x')] },
    { id: 'automation.lights', refs: [r('condition', 'input_number.level'), r('action', 'light.hall')] },
    { id: 'automation.siren', refs: [r('trigger', 'light.hall'), r('action', 'siren.x')] },
    { id: 'automation.night', refs: [r('trigger', 'sun.sun'), r('action', 'light.porch')] },
    { id: 'script.warm', refs: [r('action', 'climate.x')] },
  ]);
  const says = (ids, but) => L.reachOf(ids, o2, but).list.map((x) => `${x.label}:${x.steps}:${x.path.join('>')}`).join(' ');
  check('reach: a helper whose setting changes reaches whoever goes by it, and whoever goes by what they change, nearest first', says(['input_number.level'], 'away') === 'lights:1:input_number.level>automation.lights alarm:2:input_number.level>automation.lights>light.hall>automation.siren', says(['input_number.level'], 'away'));
  check('reach: an automation changed reaches the functions it is also part of, at no distance', says(['automation.night'], 'lights') === 'alarm:0:automation.night', says(['automation.night'], 'lights'));
  check('reach: ... and whoever goes by what it changes or runs, through that', says(['automation.leave'], 'away') === 'heating:1:automation.leave>script.warm' && says(['automation.lights'], 'lights') === 'alarm:1:automation.lights>light.hall>automation.siren', [says(['automation.leave'], 'away'), says(['automation.lights'], 'lights')]);
  check('reach: the function being edited is never among them, nor is anything that goes by none of it', !L.reachOf(['automation.leave', 'input_number.level'], o2, 'away').list.some((x) => x.label === 'away') && says(['automation.heat'], 'heating') === '' && says([], 'away') === '');
  check('reach: each function once, by its nearest way, and which change reaches it', (() => { const x = L.reachOf(['input_number.level', 'automation.lights'], o2, 'away').list; return x.length === 2 && x[0].label === 'lights' && x[0].steps === 0 && x[0].from === 'automation.lights' && x[1].label === 'alarm' && x[1].steps === 1; })(), L.reachOf(['input_number.level', 'automation.lights'], o2, 'away'));
  // (0.39.0b11, U03) through what it calls, as the Map goes: an automation that calls a script that turns something on that starts another
  const calls = (more = [], of = {}) => { const x = base([
    { id: 'automation.leave', refs: [r('trigger', 'binary_sensor.door'), r('call', 'script.warm')] }, { id: 'script.warm', refs: [r('action', 'input_boolean.warm')] },
    { id: 'automation.lights', refs: [r('trigger', 'input_boolean.warm'), r('action', 'light.hall')] }, ...more]); return Object.assign({}, x, { fnsOf: (id) => (id in of ? of[id] : x.fnsOf(id)) }); };
  const via = (ids, x, but) => L.reachOf(ids, x, but).list.map((y) => `${y.label}:${y.path.join('>')}`).join(' ');
  check('reach: through a script it calls, to what that sets going, the way the Map goes from the door', via(['automation.leave'], calls(), 'away') === 'heating:automation.leave>script.warm lights:automation.leave>script.warm>input_boolean.warm>automation.lights' && L.feltBy('binary_sensor.door', calls()).all.map((y) => y.label).join() === 'away,heating,lights', via(['automation.leave'], calls(), 'away'));
  const deep = calls([{ id: 'script.mid', refs: [r('call', 'script.warm')] }], { 'script.warm': [], 'script.mid': [] });
  deep.logic[0].refs[1] = r('call', 'script.mid');
  check('reach: ... through a script that calls a script, neither in any function', via(['automation.leave'], deep, 'away') === 'lights:automation.leave>script.mid>script.warm>input_boolean.warm>automation.lights', via(['automation.leave'], deep, 'away'));
  const round = calls([{ id: 'automation.siren', refs: [r('trigger', 'light.hall'), r('call', 'script.warm')] }]);
  check('reach: ... round in a circle, each once, and it ends', via(['automation.leave'], round, 'away').split(' ').length === 3 && L.reachOf(['automation.leave'], round, 'away').cut === false, via(['automation.leave'], round, 'away'));
  const plain = calls(); plain.logic[0].refs.pop();
  check('reach: a call taken out by the edit is there as long as either version has it', via(['automation.leave'], plain, 'away') === '' && via(['automation.leave'], Object.assign({}, plain, { logic: plain.logic.map((x) => (x.id === 'automation.leave' ? { id: x.id, refs: x.refs.concat([r('call', 'script.warm')]) } : x)) }), 'away').includes('lights:'));
  // (a script's own state, on while it runs, is another thing than its running: who goes by it feels it, and what the script sets isn't redone by that)
  const seen = calls([{ id: 'automation.siren', refs: [r('trigger', 'script.warm')] }]);
  check('reach: who goes by a script\'s own state is reached too; from the state alone the script isn\'t run', via(['automation.leave'], seen, 'away').includes('alarm:automation.leave>script.warm>automation.siren') && L.feltBy('script.warm', seen).all.map((y) => y.label).join() === 'alarm', [via(['automation.leave'], seen, 'away'), L.feltBy('script.warm', seen).all]);
  const chain = Array.from({ length: 16 }, (_, i) => ({ id: `automation.c${i}`, refs: [r('trigger', `input_boolean.b${i}`), r('action', `input_boolean.b${i + 1}`)] })), long = Object.assign(base(chain), { fnsOf: (id) => (id === 'automation.c3' ? ['heating'] : id === 'automation.c15' ? ['lights'] : []) });
  check('reach: a long way is followed for twelve pieces, and it is said that there is more', L.reachOf(['automation.c0'], long, 'away').cut === true && via(['automation.c0'], long, 'away').startsWith('heating:') && !via(['automation.c0'], long, 'away').includes('lights') && L.feltBy('input_boolean.b0', long).cut === true && L.reachOf(['automation.c5'], long, 'away').list.length === 1 && L.reachOf(['automation.c5'], long, 'away').cut === false, L.reachOf(['automation.c0'], long, 'away'));
}
check('... round in a circle ends', L.feltBy('switch.a', base([{ id: 'automation.leave', refs: [r('trigger', 'switch.b'), r('action', 'switch.a')] }, { id: 'automation.heat', refs: [r('trigger', 'switch.a'), r('action', 'switch.b')] }])).all.length === 2);
check('the picker offers what makes connections', L.mapEnts(m).join() === 'input_boolean.away,light.hall,script.warm', L.mapEnts(m));

// ---- the picture's arrows are a board's (0.39.0)
{
  const m = { links: [{ id: 'A>B', from: 'A', to: 'B', why: [{ ent: 'x', read: [{ id: '1', how: 'starts' }, { id: '2', how: 'asks' }] }, { ent: 'y', read: [{ id: '1', how: 'starts' }] }, { ent: 'automation.z', read: [{ id: 'automation.z', how: 'runs' }] }] }] };
  check('one arrow for each way in, named as a board names them, with how many things make it', L.mapArrows(m).map((e) => [e.id, e.role, e.n].join()).join(' ') === 'A>B|trigger,trigger,2 A>B|call,call,1 A>B|condition,condition,1', L.mapArrows(m));
  // seven functions of an ordinary home, top to bottom: the arrow past two rows turned in the wrong order and curled back on itself
  const e = (f, t, role) => ({ id: `${f}>${t}|${role}`, from: f, to: t, role }), K = ['Leave', 'Heat', 'Night', 'Alarm', 'Garage', 'Morn', 'Vac'];
  const E = [e('Leave', 'Heat', 'trigger'), e('Leave', 'Alarm', 'trigger'), e('Leave', 'Vac', 'trigger'), e('Night', 'Heat', 'condition'), e('Night', 'Garage', 'trigger'), e('Night', 'Morn', 'trigger'), e('Alarm', 'Night', 'trigger'), e('Alarm', 'Vac', 'condition'), e('Garage', 'Alarm', 'trigger'), e('Morn', 'Night', 'trigger')];
  const at = L.layered(K, E, () => ({ w: 184, h: 58 }), () => '', true), one = new Map(K.map((k) => [k, { x: at.get(k).y, y: at.get(k).x, w: 58, h: 184 }])), boxes = [...one.values()];
  const geo = L.arrowGeo(E, (k) => one.get(k), L.orthoSides), r = L.routeApply(geo, L.routeRun(L.routePack(geo, (x) => at.routes.get(x.id) || null, boxes)));
  const curls = geo.flatMap((g, i) => (g.b.x > g.a.x && r.routes[i].some((p, j, all) => j && p[0] < all[j - 1][0] - 1) ? [[g.e.id, r.routes[i]]] : []));
  check('an arrow past two rows never turns back on itself (on a board either)', curls.length === 0, curls);
}

// ---- one function with only what it touches (0.39.0): what a big home's map shows when one is picked
{
  const e = (f, t) => ({ id: `${f}>${t}`, from: f, to: t, role: 'trigger' }), K = ['A', 'B', 'C', 'D', 'E'], E = [e('A', 'B'), e('B', 'C'), e('C', 'D'), e('E', 'B'), e('A', 'D')];
  const n = L.mapNear(E, K, 'B');
  check('a function picked on a big map: its own arrows, and only the functions at their other ends', n.arrows.map((x) => x.id).join() === 'A>B,B>C,E>B' && n.fns.join() === 'A,B,C,E', n);
  check('... none picked, or one that isn\'t on the picture: all of it', L.mapNear(E, K, null).fns.length === 5 && L.mapNear(E, K, 'Z').arrows.length === 5);
}

// ---- what several set and several go by is one node (0.39.0)
{
  const y = (ent, how) => ({ ent, read: [{ id: 'automation.r', how }] }), l = (f, t, ...why) => ({ id: `${f}>${t}`, from: f, to: t, why });
  // two functions set Away, three go by it (one of them only asks); A also starts D by something else
  const m = { links: [l('A', 'C', y('away', 'starts')), l('A', 'D', y('away', 'starts'), y('door', 'starts')), l('A', 'E', y('away', 'asks')), l('B', 'C', y('away', 'starts')), l('B', 'D', y('away', 'starts')), l('B', 'E', y('away', 'asks'))] };
  const h = L.mapHubbed(m), ids = h.arrows.map((e) => e.id);
  check('something two set and three go by is one node: an arrow from each setter, one to each reader, as it reads it', JSON.stringify(h.hubs) === '[{"ent":"away","set":["A","B"],"read":["C","D","E"],"setting":false}]' && ['A>ent:away|action', 'B>ent:away|action', 'ent:away>C|trigger', 'ent:away>D|trigger', 'ent:away>E|condition'].every((x) => ids.includes(x)), ids);
  check('... fewer arrows than one from each to each, and what else joins two functions keeps its own', h.arrows.length === 6 && L.mapArrows(m).length === 6 + 0 && ids.includes('A>D|trigger') && h.arrows.find((e) => e.id === 'A>D|trigger').n === 1 && !ids.includes('A>C|trigger'), ids);
  const one = { links: [l('A', 'C', y('away', 'starts')), l('A', 'D', y('away', 'starts')), l('A', 'E', y('away', 'starts'))] };
  check('... one setter, or too few to save an arrow: drawn as it was', L.mapHubbed(one).hubs.length === 0 && L.mapHubbed(one).arrows.length === 3 && L.mapHubbed({ links: m.links.slice(0, 1).concat(m.links.slice(3, 4)) }).hubs.length === 0);
}

// ---- a shared setting (0.39.0): a helper a person sets, that two or more functions go by and nothing sets
{
  const st = map([
    { id: 'automation.heat', refs: [r('trigger', 'input_number.comfort'), r('condition', 'input_number.only_heat'), r('condition', 'input_boolean.away'), r('action', 'climate.x')] },
    { id: 'automation.lights', refs: [r('condition', 'input_number.comfort'), r('condition', 'sensor.outside'), r('action', 'light.hall')] },
    { id: 'automation.siren', refs: [r('condition', 'input_number.comfort'), r('condition', 'sensor.outside'), r('condition', 'input_boolean.away'), r('action', 'siren.x')] },
    { id: 'automation.leave', refs: [r('action', 'input_boolean.away')] },
    { id: 'automation.free', refs: [r('condition', 'input_number.only_heat')] },
  ]);
  check('a shared setting: a helper two or more functions go by, each as it reads it (set going by it, or only asked)', JSON.stringify(st.settings) === JSON.stringify([{ ent: 'input_number.comfort', read: [{ label: 'alarm', starts: false }, { label: 'heating', starts: true }, { label: 'lights', starts: false }] }]), st.settings);
  check('... one function alone going by it, something an automation sets, or what isn\'t a helper a person sets is none', !st.settings.some((x) => /only_heat|away|outside/.test(x.ent)), st.settings);
  const h = L.mapHubbed(st), k = 'ent:input_number.comfort', mine = h.arrows.filter((e) => e.hub === 'input_number.comfort');
  check('... on the map it is a node of its own with an arrow to each function that goes by it, and none into it', h.hubs.some((x) => x.ent === 'input_number.comfort' && x.setting === true && x.set.length === 0 && x.read.join() === 'alarm,heating,lights') && mine.map((e) => e.id).join() === [`${k}>alarm|condition`, `${k}>heating|trigger`, `${k}>lights|condition`].join() && mine.every((e) => e.from === k), mine);
  check('... and its name is among those the map needs', L.mapEnts(st).includes('input_number.comfort'));
}
// 0.39.0b12, an outside audit (B09): however many helpers lie between, what is behind them is found, by the shortest way
{
  const chain = (n, more = {}) => ({ sources: Object.assign(Object.fromEntries(Array.from({ length: n }, (_, i) => [`binary_sensor.h${i + 1}`, { entities: [i ? `binary_sensor.h${i}` : 'input_boolean.away'] }])), more) });
  const logic = (n) => [{ id: 'automation.leave', refs: [r('action', 'input_boolean.away')] }, { id: 'automation.lights', refs: [r('trigger', `binary_sensor.h${n}`)] }];
  const felt = (n, more) => { const o = base(logic(n), chain(n, more)), f = L.feltBy('input_boolean.away', o); return [map(logic(n), chain(n, more)).links.map((l) => l.id).join(), L.reachOf(['automation.leave'], o, 'away').list.map((x) => x.label).join(), f.all.map((x) => `${x.label}:${x.path.length}`).join(), f.cut].join('|'); };
  const got = [3, 4, 30].map((n) => felt(n));
  check('0.39.0b12 (B09) three helpers between, four, or thirty: the Map has the arrow, and an edit reaches the function', got.join(' ') === 'away>lights|lights|lights:5|false away>lights|lights|lights:6|false away>lights|lights|lights:32|false', got);
  // round in a ring, and two ways to one place
  const ring = felt(4, { 'binary_sensor.h1': { entities: ['input_boolean.away', 'binary_sensor.h4'] }, 'binary_sensor.short': { entities: ['input_boolean.away'] }, 'binary_sensor.h4': { entities: ['binary_sensor.h3', 'binary_sensor.short'] } });
  check('0.39.0b12 (B09) ... in a ring it ends, and of two ways the shorter is told', ring === 'away>lights|lights|lights:4|false', ring);
  check('0.39.0b12 (B09) a long way is shown by its ends, with how many are between', JSON.stringify(L.wayShort(['a', 'b', 'c', 'd', 'e', 'f', 'g'])) === '["a","b","c","d","e","f","g"]' && JSON.stringify(L.wayShort([...'abcdefghij'])) === '["a","b","c",4,"h","i","j"]');
}
// 0.39.3: what one thing that isn't known could have made otherwise, and what it couldn't
{
  const known = (x) => x, at = (id, cfg) => ({ id, cfg, refs: L.analyze(cfg, id.startsWith('script.'), known).refs });
  const when = (e, more = {}) => ({ triggers: [Object.assign({ trigger: 'state', entity_id: e }, more)] }), on = (e) => ({ action: 'light.turn_on', target: { entity_id: e } });
  const home = [at('automation.count', { triggers: [{ trigger: 'time', at: '08:00' }], actions: [{ action: 'counter.decrement', target: { entity_id: 'counter.a' } }] }), at('automation.say', Object.assign(when('counter.a'), { actions: [{ action: 'notify.phone', data: { message: 'x' } }] })),
    at('automation.fan', Object.assign(when('binary_sensor.stove'), { actions: [{ action: 'climate.set_fan_mode', target: { entity_id: 'climate.hall' }, data: { fan_mode: 'on' } }] }))];
  const reach = (ids, logic = home, more = {}) => { const r = L.touchedBy(ids, Object.assign({ logic, reached: () => [], sources: {}, states: {} }, more)); return r && [...r].sort().join(); };
  check('0.39.3 what isn\'t known reaches whoever goes by it and what that does, a message it sends too, and nothing else', reach(['counter.a']) === 'automation.say,counter.a,notify.phone', reach(['counter.a']));
  check('0.39.3 ... an automation that may have run otherwise: what it sets, and who goes by that', reach(['automation.count']) === 'automation.count,automation.say,counter.a,notify.phone', reach(['automation.count']));
  const plus = (id, cfg) => home.concat(at(id, cfg));
  // (by way of a helper, a group, a person's zone, a script that is waited for)
  check('0.39.3 ... by way of a helper worked out from it, and into a group told to be another', /automation.lamp,binary_sensor.low,counter.a,group.all,light.b/.test(reach(['counter.a'], [at('automation.lamp', Object.assign(when('binary_sensor.low'), { actions: [{ action: 'light.turn_on', target: { entity_id: 'group.all' } }] }))], { sources: { 'binary_sensor.low': { entities: ['counter.a'] } }, states: { 'group.all': { attributes: { entity_id: ['light.b'] } } } })));
  check('0.39.3 ... a script it may stop or hold up is waited for by whoever runs it', /automation.run/.test(reach(['counter.a'], [at('script.s', { sequence: [{ condition: 'state', entity_id: 'counter.a', state: '1' }, on('light.a')] }), at('automation.run', Object.assign(when('light.z'), { actions: [{ action: 'script.s' }, on('light.b')] }))])) && /light.b/.test(reach(['counter.a'], [at('script.s', { sequence: [{ condition: 'state', entity_id: 'counter.a', state: '1' }] }), at('automation.run', Object.assign(when('light.z'), { actions: [{ action: 'script.s' }, on('light.b')] }))])));
  // (what doesn't say by name what it goes by may go by this, and what doesn't say what it sets may set anything)
  const READS = ['{{ states(x) }}', '{{ states[x] }}', '{{ states.light | selectattr("state") | list }}', '{{ expand(x) }}', '{{ area_entities("hall") }}', '{{ states("sensor." ~ x) }}', '{{ ("sensor." ~ x) | states }}', '{{ "sensor.{}".format(x) | states }}', '{% from "a.jinja" import m %}{{ m() }}'];
  const miss = READS.filter((t) => !/automation.odd/.test(reach(['counter.a'], plus('automation.odd', { triggers: [{ trigger: 'time', at: '09:00' }], conditions: [t], actions: [on('light.q')] }))));
  const calm = ['{{ states("light.q") }}', '{{ states.light.q.state == "on" }}', "{{ is_state('light.q', 'on') and state_attr('light.q', 'brightness') }}", '{{ now().hour > 5 }}'].filter((t) => /automation.odd/.test(reach(['counter.a'], plus('automation.odd', { triggers: [{ trigger: 'time', at: '09:00' }], conditions: [t], actions: [on('light.q')] }))));
  check('0.39.3 ... a template that works out what it reads may read this; one that names it all doesn\'t', !miss.length && !calm.length, [miss, calm]);
  // (a name written in a template is read as it is written: no list of domains has every integration's)
  const odd = reach(['vendor_thing.x'], plus('automation.odd', { triggers: [{ trigger: 'time', at: '09:00' }], conditions: [{ condition: 'template', value_template: "{{ is_state('vendor_thing.x', 'ready') }}" }], actions: [on('light.q')] }));
  check('0.39.3 ... a template that names a thing of a domain the board has no list of goes by it', /automation.odd/.test(odd) && /light.q/.test(odd), odd);
  const does = plus('automation.odd', { triggers: [{ trigger: 'time', at: '09:00' }], actions: [{ action: 'switch.turn_on', target: { entity_id: 'switch.n' } }, on('light.q')] }), toldOf = [reach(['switch.n'], does), reach(['switch.n'], does, { told: ['switch.n'] })];
  check('0.39.3 ... an action of a thing that isn\'t known may have gone by it, and of one that isn\'t there is passed over', !/light.q/.test(toldOf[0]) && /light.q/.test(toldOf[1]), toldOf);
  const SETS = [{ action: 'light.turn_on', target: { entity_id: '{{ x }}' } }, { action: '{{ x }}' }, { action: 'scene.turn_on', target: { entity_id: 'scene.s' } }, { action: 'scene.apply', data: { entities: { 'light.a': 'on' } } }, { scene: 'scene.s' }, { action: 'mqtt.publish', data: { topic: 'a', payload: 'b' } }, { event: '{{ x }}' }, { action: 'light.turn_on', target: { area_id: 'gone' } }];
  const named = SETS.filter((a) => reach(['counter.a'], plus('automation.odd', Object.assign(when('counter.a'), { actions: [a] }))) !== null);
  check('0.39.3 ... and one that goes by this and doesn\'t say what it sets may have set anything', !named.length && reach(['counter.a'], plus('automation.odd', { use_blueprint: { path: 'x' } })) === null && reach(['counter.a'], home.concat({ id: 'automation.say2', cfg: null, refs: [] })) === null, named);
}
