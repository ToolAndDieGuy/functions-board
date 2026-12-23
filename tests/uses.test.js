// What uses each entity (0.25.0, lib/uses.js): one index from what the board read, for Where used, Home health's
// helpers nothing uses and the impact preview. Built here from analyze()'s own refs, as the board builds it.
const { buildUses, analyze } = require('./lib/board-lib');
const { check } = require('./lib/check');

const known = (x) => (/^[a-z_]+\.[a-z0-9_]+$/.test(x) ? x : null);
const logic = (id, cfg) => ({ id, refs: analyze(cfg, id.startsWith('script.'), known).refs });
const AREA = { 'area:garage': ['light.garage', 'cover.garage_door'] };
const reached = (r) => (AREA[r.ref] || []).concat(r.role === 'action' && r.ref === 'device:dev1' ? ['switch.dev1_relay'] : []);

const home = () => buildUses({
  logic: [
    logic('automation.door_left_open', { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:10:00' }], actions: [{ action: 'notify.notify', data: { message: '{{ states("sensor.garage_temp") }}' } }] }),
    logic('automation.garage_lights', { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.garage_motion', to: 'on' }], conditions: [{ condition: 'state', entity_id: 'input_boolean.guest_mode', state: 'off' }], actions: [{ action: 'light.turn_on', target: { area_id: 'garage' } }] }),
    logic('script.relay_pulse', { sequence: [{ action: 'switch.turn_on', target: { device_id: 'dev1' } }, { action: 'script.turn_off', target: { entity_id: 'script.relay_pulse' } }] }),
  ],
  reached,
  states: {
    'group.downstairs': { entity_id: 'group.downstairs', attributes: { entity_id: ['light.garage', 'light.hall'] } },
    'scene.movie': { entity_id: 'scene.movie', attributes: { entity_id: ['light.hall'] } },
    'light.all_lights': { entity_id: 'light.all_lights', attributes: { entity_id: ['light.hall', 'light.porch'] } },
    'light.hall': { entity_id: 'light.hall', attributes: {} },
  },
  isGroup: (id) => id === 'light.all_lights',
  sources: { 'sensor.garage_avg': { entities: ['sensor.garage_temp', 'sensor.porch_temp'], how: 'min_max' }, 'light.all_lights': { entities: ['light.hall'], how: 'group' } },
  nodered: [{ id: 'g1', name: 'Porch', tabLabel: 'Outside', trig: ['binary_sensor.porch_motion'], read: ['sun.sun'], change: ['light.porch'], calls: [] }],
  dashboards: [{ id: 'default', title: 'Home', cfg: { views: [{ cards: [{ type: 'tile', entity: 'input_boolean.guest_mode' }, { type: 'markdown', content: 'It is {{ states("sensor.porch_temp") }} out' }] }] } },
    { id: 'tablet', title: 'Tablet', cfg: { views: [{ cards: [{ type: 'entities', entities: ['input_boolean.guest_mode', 'light.hall'] }] }] } }],
  known,
});

{
  const u = home();
  const door = u.of('cover.garage_door');
  check('an automation that names it, with its role', door.some((e) => e.kind === 'logic' && e.who === 'automation.door_left_open' && e.roles.includes('trigger') && !e.via.length), door);
  check('... one that reaches it through its area, saying through what', door.some((e) => e.who === 'automation.garage_lights' && e.roles.includes('action') && e.via.join() === 'area:garage'), door);
  const temp = u.of('sensor.garage_temp');
  check('a template naming it counts, as a template', temp.some((e) => e.who === 'automation.door_left_open' && e.roles.includes('template')), temp);
  check('... and a helper reading it, with its kind', temp.some((e) => e.kind === 'helper' && e.who === 'sensor.garage_avg' && e.how === 'min_max'), temp);
  const hall = u.of('light.hall');
  check('groups and scenes holding it', ['group.downstairs', 'scene.movie', 'light.all_lights'].every((g) => hall.some((e) => e.kind === 'group' && e.who === g)), hall);
  check('... a group helper is listed once, as a group, not again as a helper reading it', hall.filter((e) => e.who === 'light.all_lights').length === 1, hall);
  check('a Node-RED flow, by what it does with it', u.of('light.porch').some((e) => e.kind === 'nodered' && e.name === 'Porch' && e.tab === 'Outside' && e.roles.join() === 'action'), u.of('light.porch'));
  const guest = u.of('input_boolean.guest_mode');
  check('dashboards showing it, each once, by title', guest.filter((e) => e.kind === 'dashboard').map((e) => e.title).join() === 'Home,Tablet', guest);
  check('... inside a card\'s template too', u.of('sensor.porch_temp').some((e) => e.kind === 'dashboard' && e.who === 'dash:default'), u.of('sensor.porch_temp'));
  check('automations and scripts first, dashboards last', guest[0].kind === 'logic' && guest[guest.length - 1].kind === 'dashboard', guest.map((e) => e.kind));
  check('an item using itself isn\'t a use of it', !u.of('script.relay_pulse').some((e) => e.who === 'script.relay_pulse'), u.of('script.relay_pulse'));
  check('only the kinds asked for', u.of('input_boolean.guest_mode', ['dashboard']).every((e) => e.kind === 'dashboard') && u.used('input_boolean.guest_mode', ['dashboard']), null);
  check('nothing uses it: an empty list', u.of('input_number.nothing').length === 0 && !u.used('input_number.nothing'), null);
}

{
  const u = home();
  // a device with its entities: who uses any, each once
  const dev = u.ofAny(['device:dev1', 'switch.dev1_relay']);
  const pulse = dev.filter((e) => e.who === 'script.relay_pulse');
  check('ofAny: who uses any of them, each once', pulse.length === 1, dev);
  check('... reached through one of them is a use, not "through" it', pulse[0] && pulse[0].via.length === 0, pulse);
  const area = u.ofAny(['light.garage', 'cover.garage_door']).filter((e) => e.who === 'automation.garage_lights');
  check('... roles and the references reached through, merged', area.length === 1 && area[0].via.join() === 'area:garage', area);
  check('... the items themselves aren\'t users of each other', !u.ofAny(['group.downstairs', 'light.garage']).some((e) => e.who === 'group.downstairs'), null);
}

{
  // what isn't there yet doesn't break it
  const u = buildUses({});
  check('nothing read: nothing used, no error', u.of('light.x').length === 0, null);
  const d = buildUses({ dashboards: [{ id: 'x', title: 'X', cfg: null }, null, { id: 'y', title: 'Y', cfg: { strategy: { type: 'original-states' } } }], known });
  check('a dashboard with no config, or one Home Assistant makes, names nothing', d.of('light.x').length === 0, null);
  const k = buildUses({ dashboards: [{ id: 'z', title: 'Z', cfg: { views: [{ cards: [{ entity: 'light.gone' }] }] } }], known: (x) => (x === 'light.gone' ? null : x) });
  check('a dashboard naming what isn\'t there isn\'t a use of anything', k.of('light.gone').length === 0, null);
}

// (0.38.0) The engine in the integration decides what is shared with its own, more cautious index (uses.py). One file
// of cases, tests/shared/uses.json, holds it to naming at least whoever this engine names
// (tests/backend/test_uses.py). Here: what the file says is what this engine answers.
{
  const shared = require('./shared/uses.json');
  const wrong = [];
  shared.homes.forEach((h) => {
    const ents = h.data.reg.entities, devs = new Map(h.data.reg.devices.map((d) => [d.id, d])), areas = new Map(h.data.reg.areas.map((a) => [a.area_id, a]));
    const areaOf = (e) => e.area_id || (devs.get(e.device_id) || {}).area_id || null;
    const reached2 = (r) => {
      const i = String(r.ref).indexOf(':'), kind = i < 0 ? null : r.ref.slice(0, i), id = i < 0 ? null : r.ref.slice(i + 1);
      if (kind === 'device') return ents.filter((e) => e.device_id === id).map((e) => e.entity_id);
      if (kind === 'area') return ents.filter((e) => areaOf(e) === id).map((e) => e.entity_id);
      if (kind === 'floor') return ents.filter((e) => (areas.get(areaOf(e)) || {}).floor_id === id).map((e) => e.entity_id);
      if (kind === 'label') return ents.filter((e) => (e.labels || []).includes(id)).map((e) => e.entity_id);
      return [];
    };
    const groups = new Set(ents.filter((e) => e.platform === 'group').map((e) => e.entity_id));
    const states = Object.fromEntries(h.data.holders.map((x) => [x.id, { entity_id: x.id, attributes: { entity_id: x.entities } }]));
    const u = buildUses({ logic: h.data.logic.map((x) => ({ id: x.id, refs: analyze(x.cfg, x.id.startsWith('script.'), known).refs })), reached: reached2, states, isGroup: (id) => groups.has(id), sources: h.data.sources, nodered: h.data.nodered, known });
    Object.entries(h.expect).forEach(([t, users]) => { const got = u.of(t, ['logic', 'helper', 'group', 'nodered']).map((e) => e.kind + '|' + e.who).sort(); if (JSON.stringify(got) !== JSON.stringify(users)) wrong.push([h.name, t, got, users]); });
  });
  check('0.38.0 the cases shared with the engine: who uses each entity', wrong.length === 0 && shared.homes.length >= 2, wrong);
}
