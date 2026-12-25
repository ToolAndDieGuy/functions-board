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
check('through a group: its member, saying which group', one(grp, 'away>heating').why[0].ent === 'light.stairs' && one(grp, 'away>heating').why[0].via === 'light.all', grp.links);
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
check('... round in a circle ends', L.feltBy('switch.a', base([{ id: 'automation.leave', refs: [r('trigger', 'switch.b'), r('action', 'switch.a')] }, { id: 'automation.heat', refs: [r('trigger', 'switch.a'), r('action', 'switch.b')] }])).all.length === 2);
check('the picker offers what makes connections', L.mapEnts(m).join() === 'input_boolean.away,light.hall,script.warm', L.mapEnts(m));
