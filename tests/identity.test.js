// Who a saved thing is now (0.37.1, lib/identity.js): by its domain, platform and unique id; its entity id only when
// there is nothing else to go by. Run: node --test tests/identity.test.js
const { identify, liveId, isIdentity, namesId } = require('./lib/board-lib');
const { check } = require('./lib/check');

const ents = [
  { entity_id: 'automation.night', platform: 'automation', unique_id: '100' },
  { entity_id: 'automation.morning_renamed', platform: 'automation', unique_id: '200' },
  { entity_id: 'automation.morning', platform: 'automation', unique_id: '900' },       // another one took the old id
  { entity_id: 'input_boolean.guest', platform: 'input_boolean', unique_id: 'guest' },
  { entity_id: 'sensor.power', platform: 'acme', unique_id: 'p1' },
  { entity_id: 'binary_sensor.power', platform: 'acme', unique_id: 'p1' },              // one unique id, two domains
  { entity_id: 'scene.evening', platform: 'homeassistant', unique_id: 's1' },
  { entity_id: 'switch.twin_a', platform: 'acme', unique_id: 'tw' }, { entity_id: 'switch.twin_b', platform: 'acme', unique_id: 'tw' },
];
const states = new Set(ents.map((e) => e.entity_id).concat(['automation.yaml_one', 'automation.no_registry']));
const has = (id) => states.has(id);
const of = (saved) => identify(saved, ents, has);

{
  const r = of({ key: 'automation.night', dom: 'automation', id: '100' });
  check('same: where it was, with its identity', r.state === 'same' && r.id === 'automation.night' && r.holder === null, r);
}
{
  const r = of({ key: 'automation.morning', dom: 'automation', id: '200' });
  check('renamed, and its old entity id taken by another: it is the one with its unique id, never the one with its old name', r.state === 'renamed' && r.id === 'automation.morning_renamed' && r.holder === 'automation.morning', r);
  check('... its live id is its own', liveId({ key: 'automation.morning', dom: 'automation', id: '200' }, ents, has) === 'automation.morning_renamed');
  const free = identify({ key: 'automation.was', dom: 'automation', id: '100' }, ents, has);
  check('renamed with its old id free: no holder', free.state === 'renamed' && free.id === 'automation.night' && free.holder === null, free);
}
{
  const r = of({ key: 'automation.morning', dom: 'automation', id: '555' });
  check('gone, and its entity id another\'s now: reused, with no live id (what has the id is not it)', r.state === 'reused' && r.id === null && r.holder === 'automation.morning' && liveId({ key: 'automation.morning', dom: 'automation', id: '555' }, ents, has) === null, r);
  const n = of({ key: 'automation.no_registry', dom: 'automation', id: '556' });
  check('... also when what has the id now has no registry entry at all', n.state === 'reused', n);
  const m = of({ key: 'automation.never', dom: 'automation', id: '555' });
  check('gone, and nothing has its id: missing', m.state === 'missing' && m.id === null && m.holder === null, m);
}
{
  const r = of({ key: 'automation.yaml_one', dom: 'automation', yaml: true });
  check('set up in YAML with no id (no identity): by its entity id, and said to be by name', r.state === 'byname' && r.id === 'automation.yaml_one', r);
  // (0.37.1, a second review: B1) set up in YAML with an id: found by it like any other, never by what has its entity id
  const y = of({ key: 'automation.morning', dom: 'automation', yaml: true, id: '200' }), y2 = of({ key: 'automation.yaml_one', dom: 'automation', yaml: true, id: 'x' });
  check('B1 set up in YAML with an id: by that id (renamed: where it is now; its entity id another\'s: not it)', y.state === 'renamed' && y.id === 'automation.morning_renamed' && y2.state === 'reused' && y2.id === null, { y, y2 });
  const old = of({ key: 'automation.night', dom: 'automation' });
  check('kept without an id: by name too', old.state === 'byname' && old.id === 'automation.night', old);
  const gone = of({ key: 'automation.yaml_gone', dom: 'automation', yaml: true });
  check('... and missing when nothing has that id', gone.state === 'missing', gone);
}
{
  const s = of({ key: 'sensor.power', dom: 'sensor', platform: 'acme', id: 'p1' }), b = of({ key: 'binary_sensor.power', dom: 'binary_sensor', platform: 'acme', id: 'p1' });
  check('one unique id in two domains of one integration: each is its own (the domain is part of who it is)', s.state === 'same' && s.id === 'sensor.power' && b.state === 'same' && b.id === 'binary_sensor.power', { s, b });
  const g = of({ key: 'sensor.gone', dom: 'sensor', platform: 'acme', id: 'p1' });
  check('... a sensor renamed is found as the sensor, not the binary sensor', g.state === 'renamed' && g.id === 'sensor.power', g);
  check('isIdentity: the domain, the platform and the unique id', isIdentity(ents[4], 'sensor', 'acme', 'p1') && !isIdentity(ents[5], 'sensor', 'acme', 'p1') && !isIdentity(ents[4], 'sensor', 'other', 'p1') && !isIdentity(ents[4], 'sensor', 'acme', 'p2'));
}
{
  const r = of({ key: 'scene.evening', dom: 'scene', id: 's1' });
  check('a scene made in the UI is the homeassistant platform\'s', r.state === 'same', r);
  const h = of({ key: 'input_boolean.guest', dom: 'input_boolean', id: 'guest' });
  check('a helper by its own domain\'s platform', h.state === 'same', h);
  const a = of({ key: 'switch.twin_a', dom: 'switch', platform: 'acme', id: 'tw' });
  check('two entities answering to one identity: ambiguous, no live id', a.state === 'ambiguous' && a.id === null && a.ids.length === 2 && liveId({ key: 'switch.twin_a', dom: 'switch', platform: 'acme', id: 'tw' }, ents, has) === null, a);
  const num = identify({ key: 'automation.n', dom: 'automation', id: 100 }, [{ entity_id: 'automation.n', platform: 'automation', unique_id: '100' }], () => true);
  check('a unique id kept as a number is the same as its text', num.state === 'same', num);
}
{
  const cfg = { triggers: [{ trigger: 'state', entity_id: 'input_boolean.guest' }], actions: [{ action: 'light.turn_on', target: { entity_id: ['light.kitchen_2'] } }, { variables: { x: "{{ states('sensor.power') | float(0) + states.light.hall.attributes.brightness }}" } }] };
  check('namesId: a whole entity id, in a field or a template', namesId(cfg, 'input_boolean.guest') && namesId(cfg, 'sensor.power') && namesId(cfg, 'light.kitchen_2'));
  check('namesId: not a part of a longer id, nor one never written', !namesId(cfg, 'light.kitchen') && !namesId(cfg, 'boolean.guest') && !namesId(cfg, 'sensor.power_2') && !namesId(cfg, 'light.attic') && !namesId(null, 'light.attic'));
  check('namesId: an id written as states.<domain>.<name> is named too', namesId(cfg, 'light.hall'));
}
{
  // (0.37.1, a second review: B3) a template's subscript form names an entity too, with either quote; an id only alike doesn't
  const tpl = (t) => ({ conditions: [{ condition: 'template', value_template: t }] });
  check('B3 namesId: states.domain[\'object\'] and states.domain["object"] name it; states.domain[\'object_2\'] and a name in a longer id don\'t',
    namesId(tpl("{{ states.input_boolean['permission'].state }}"), 'input_boolean.permission') && namesId(tpl('{{ states.input_boolean["permission"].state }}'), 'input_boolean.permission')
    && namesId(tpl("{{ states.input_boolean[ 'permission' ] }}"), 'input_boolean.permission')
    && !namesId(tpl("{{ states.input_boolean['permission_2'].state }}"), 'input_boolean.permission') && !namesId(tpl("{{ states.xinput_boolean['permission'] }}"), 'input_boolean.permission')
    && namesId({ entities: { 'input_boolean.permission': { state: 'on' } } }, 'input_boolean.permission'));
}

// (0.38.0) The engine in the integration has this rule too (identity.py). One file of cases holds the two to the
// same answers: tests/shared/identity.json, which tests/backend/test_identity.py reads. Here: what the file says is
// what this side answers.
{
  const shared = require('./shared/identity.json');
  const hasShared = (id) => shared.has.includes(id);
  const wrong = shared.identify.filter((c) => JSON.stringify(identify(c.saved, shared.ents, hasShared)) !== JSON.stringify(c.expect) || liveId(c.saved, shared.ents, hasShared) !== c.live);
  check('0.38.0 the cases shared with the engine: who each saved thing is', wrong.length === 0 && shared.identify.length >= 20, wrong);
  const wrongNames = shared.names.filter((c) => namesId('cfg' in c ? c.cfg : shared.cfg, c.id) !== c.expect);
  check('0.38.0 the cases shared with the engine: what a config names', wrongNames.length === 0 && shared.names.length >= 20, wrongNames);
}
