// wizard: what more than one of its files says or goes by.

// what the person wants the template for, first; each goal starts from a spec the blocks compile
export const GOALS = [
  { id: 'count', icon: 'mdi:counter', spec: { combine: 'count', state: ['on'] } },
  { id: 'yesno', icon: 'mdi:check-decagram-outline', spec: { combine: 'any', state: ['on'] } },
  { id: 'names', icon: 'mdi:format-list-bulleted', spec: { combine: 'names', state: ['on'] } },
  { id: 'number', icon: 'mdi:sigma', spec: { combine: 'average' } },
  { id: 'value', icon: 'mdi:numeric', spec: { src: { by: 'entity', id: '' } } },
  { id: 'above', icon: 'mdi:arrow-collapse-up', spec: { src: { by: 'entity', id: '' }, cmp: { op: 'gt', value: 0 } } },
  { id: 'words', icon: 'mdi:message-text-outline', spec: { src: { by: 'entity', id: '' }, combine: 'words' } },
  { id: 'since', icon: 'mdi:timer-sand', spec: { src: { by: 'entity', id: '' }, combine: 'since', state: ['on'] } },
  { id: 'until', icon: 'mdi:calendar-clock', spec: { src: { by: 'entity', id: '' }, combine: 'until' } },
  { id: 'window', icon: 'mdi:clock-time-four-outline', spec: { src: { by: 'clock' }, combine: 'window', from: '22:00', to: '06:00' } },
  { id: 'logic', icon: 'mdi:set-center', spec: { src: { by: 'conds', conds: [] }, combine: 'logic' } },
  { id: 'message', icon: 'mdi:text-box-edit-outline', spec: { src: { by: 'message', parts: [] }, combine: 'message' } },
  { id: 'sun', icon: 'mdi:weather-sunset', spec: { src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: -1800 } },
  { id: 'remember', icon: 'mdi:history', spec: { src: { by: 'entity', id: '' }, combine: 'remember' } },
];
export const WEEK = [0, 1, 2, 3, 4, 5, 6];
export const COMMON_STATES = { binary_sensor: ['on', 'off'], input_boolean: ['on', 'off'], automation: ['on', 'off'], alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'triggered'], vacuum: ['cleaning', 'docked', 'returning'], sun: ['above_horizon', 'below_horizon'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked'], person: ['home', 'not_home'], device_tracker: ['home', 'not_home'], light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], media_player: ['playing', 'paused', 'idle', 'off'], climate: ['heat', 'cool', 'off'] };
export const isNum = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(+v);
// normalize condition rows for the upgraded logic builder
export const toCrow = (c) => {
  if (Array.isArray(c)) return { kind: 'state', id: c[0] || '', state: c[1] || 'on', not: false };
  if (c && c.kind === 'group') return { kind: 'group', op: c.op === 'or' ? 'or' : 'and', items: (c.items || []).map(toCrow) };
  return Object.assign({ kind: 'state' }, c);
};
export const badWindow = (s) => s.combine === 'window' && (
  (typeof s.from === 'string' && typeof s.to === 'string' && s.from === s.to)
  || (s.from && typeof s.from === 'object' && s.from.by === 'entity' && !s.from.id)
  || (s.to && typeof s.to === 'object' && s.to.by === 'entity' && !s.to.id)
);
