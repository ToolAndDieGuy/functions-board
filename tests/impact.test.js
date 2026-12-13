// What a change reaches (0.27.0, lib/impact.js): who uses what's deleted or changed, outside what goes with it, by
// function; what keeps a piece of a deleted function (automations, scripts, helpers, groups, Node-RED) and what only
// asks (a dashboard).
const { analyze, buildUses, impactOf, KEEP_KINDS, ASK_KINDS } = require('./lib/board-lib');
const { check } = require('./lib/check');

const known = (x) => x;
const logic = (id, cfg) => ({ id, refs: analyze(cfg, id.startsWith('script.'), known).refs });
const uses = buildUses({
  logic: [
    logic('automation.garage_left_open', { triggers: [{ trigger: 'state', entity_id: 'timer.garage_open', to: 'idle' }], actions: [{ action: 'notify.notify' }] }),
    logic('automation.garage_start', { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'timer.start', target: { entity_id: 'timer.garage_open' } }] }),
    logic('automation.porch_light', { triggers: [{ trigger: 'state', entity_id: 'timer.garage_open' }], actions: [{ action: 'switch.turn_on', target: { device_id: 'relay1' } }] }),
  ],
  reached: (r) => (r.ref === 'device:relay1' && r.role === 'action' ? ['switch.relay1'] : []),
  states: { 'group.outside': { entity_id: 'group.outside', attributes: { entity_id: ['switch.relay1'] } } },
  sources: { 'sensor.open_minutes': { entities: ['timer.garage_open'], how: 'template' } },
  nodered: [{ id: 'g', name: 'Porch flow', trig: ['switch.relay1'], read: [], change: [], calls: [] }],
  dashboards: [{ id: 'wall', title: 'Wall tablet', cfg: { cards: [{ entity: 'timer.garage_open' }, { entity: 'input_boolean.only_shown' }] } }],
  known,
});
const FNS = { 'automation.garage_left_open': ['garage'], 'automation.garage_start': ['garage'], 'automation.porch_light': ['porch'], 'sensor.open_minutes': ['garage', 'porch'] };
const fnsOf = (k) => FNS[k] || [];

{
  const imp = impactOf(['timer.garage_open'], uses, { fnsOf });
  check('everything that uses it: automations, a helper reading it, a dashboard', imp.total === 5 && imp.counts.logic === 3 && imp.counts.helper === 1 && imp.counts.dashboard === 1, imp.counts);
  check('... by the function each is in, functions first, the rest last', imp.byFn.map(([k, us]) => k + ':' + us.length).join() === 'garage:3,porch:1,:1', imp.byFn.map(([k, us]) => k + ':' + us.length));
  check('... a helper in two functions is listed under its first, and says both', imp.users.find((u) => u.who === 'sensor.open_minutes').fns.join() === 'garage,porch', null);
  check('... a dashboard is in no function', imp.byFn[imp.byFn.length - 1][1][0].kind === 'dashboard', null);
  check('what keeps a piece: the automations and the helper; what asks: the dashboard', imp.keep.length === 4 && imp.ask.length === 1 && imp.ask[0].title === 'Wall tablet', { keep: imp.keep.length, ask: imp.ask.length });
}
{
  // deleting the garage with its items: their uses of each other don't count
  const imp = impactOf(['timer.garage_open'], uses, { fnsOf, skip: new Set(['automation.garage_left_open', 'automation.garage_start', 'timer.garage_open']) });
  check('what goes with it doesn\'t count: only the porch automation, the helper and the dashboard', imp.users.map((u) => u.who).sort().join() === 'automation.porch_light,dash:wall,sensor.open_minutes', imp.users.map((u) => u.who));
}
{
  const imp = impactOf(['device:relay1', 'switch.relay1'], uses, { fnsOf });
  check('a device with its entities: an action on the device, the group and the flow, each once', imp.users.map((u) => u.kind + ':' + u.who).sort().join() === 'group:group.outside,logic:automation.porch_light,nodered:nr:g', imp.users.map((u) => u.who));
  check('... a Node-RED flow keeps a piece, as since 0.11.0', imp.keep.some((u) => u.kind === 'nodered') && KEEP_KINDS.has('nodered') && !ASK_KINDS.has('nodered'), null);
}
{
  const imp = impactOf(['input_boolean.only_shown'], uses, { fnsOf });
  check('only a dashboard shows it: nothing keeps it, the dashboard asks', imp.keep.length === 0 && imp.ask.length === 1, imp);
  const none = impactOf(['input_number.nothing'], uses, { fnsOf });
  check('nothing uses it: nothing at all', none.total === 0 && none.byFn.length === 0 && none.keep.length === 0 && none.ask.length === 0, none);
}
