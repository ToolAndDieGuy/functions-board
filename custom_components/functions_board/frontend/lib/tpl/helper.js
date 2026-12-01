// Template Studio (0.17.0): the helper a template is saved as. Its fields for Home Assistant's template helper flow
// (the UI's own form), and the same helper as YAML for configuration.yaml's template: section. A helper you can
// control (a switch, a light, a lock…) carries what it does: Home Assistant's own action lists.
//
// tplHelper(made, o) → { domain, kinds, flow: { field: value, … }, availability, yaml }
//   made: tplCompile's result; o: { kind, name, unit, dc, sc, acts: { key: [actions] }, min, max, step, uid }
// A trigger-based helper (made.yaml: remember what happened) has no UI form: Home Assistant makes it only from YAML.

// what each kind is made with: its state field in the form, in YAML, and the actions it needs (the first ones must
// be there; the rest may be)
export const TPL_KINDS = {
  binary_sensor: { types: ['bool'], form: 'state', yaml: 'state', acts: [] },
  sensor: { types: ['number', 'text', 'timestamp'], form: 'state', yaml: 'state', acts: [] },
  switch: { types: ['bool'], form: 'value_template', yaml: 'state', acts: ['turn_on', 'turn_off'], need: 2 },
  light: { types: ['bool'], form: 'state', yaml: 'state', acts: ['turn_on', 'turn_off', 'set_level'], need: 2, extras: ['level'] },
  fan: { types: ['bool'], form: 'state', yaml: 'state', acts: ['turn_on', 'turn_off'], need: 2 },
  lock: { types: ['bool'], form: 'state', yaml: 'state', acts: ['lock', 'unlock'], need: 2 },
  cover: { types: ['bool'], form: 'state', yaml: 'state', acts: ['open_cover', 'close_cover', 'stop_cover', 'set_cover_position'], need: 2, extras: ['position'] },
  number: { types: ['number'], form: 'state', yaml: 'state', acts: ['set_value'], need: 1 },
  select: { types: ['text'], form: 'state', yaml: 'state', acts: ['select_option'], need: 1, extras: ['options'], needExtras: ['options'] },
  button: { types: ['action'], form: null, yaml: null, acts: ['press'], need: 1 },
};
// the kinds a template of this type can be
export const tplKindsFor = (type) => Object.keys(TPL_KINDS).filter((k) => TPL_KINDS[k].types.includes(type));

// an action list for "do this to that entity" ({ id, service }), with the value/option/position for setter actions
export function tplAction(id, service, forValue) {
  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(String(id || '')) || !/^[a-z_]+$/.test(String(service || ''))) return null;
  const a = { action: `${id.split('.')[0]}.${service}`, target: { entity_id: id } };
  if (forValue === true || forValue === 'value') a.data = { value: '{{ value }}' };
  else if (forValue === 'option') a.data = { option: '{{ option }}' };
  else if (forValue === 'position') a.data = { position: '{{ position }}' };
  else if (forValue === 'brightness') a.data = { brightness: '{{ brightness }}' };
  return [a];
}
// the other way: an action list the studio can show as one entity and its service, or null
export function tplActionRead(list) {
  if (!Array.isArray(list) || list.length !== 1) return null;
  const a = list[0] || {};
  const act = a.action || a.service, t = a.target && a.target.entity_id;
  if (typeof act !== 'string' || typeof t !== 'string' || !act.includes('.') || Object.keys(a).some((k) => !['action', 'service', 'target', 'data'].includes(k))) return null;
  const extra = a.data && Object.entries(a.data).some(([k, v]) => !['value', 'option', 'position', 'brightness'].includes(k) || String(v).trim() !== `{{ ${k} }}`);
  if (extra || act.split('.')[0] !== t.split('.')[0]) return null;
  return { id: t, service: act.split('.')[1] };
}

// YAML for the helper: a small writer for the shapes it has (maps, lists, text, numbers, yes or no)
const plain = /^[A-Za-z0-9_.\-/]+$/;
const ys = (v) => (typeof v === 'string' ? (plain.test(v) && !/^(on|off|yes|no|true|false|null|~|\d[\d.e+-]*)$/i.test(v) ? v : JSON.stringify(v)) : JSON.stringify(v));
function yaml(v, ind) {
  const pad = ' '.repeat(ind);
  if (Array.isArray(v)) {
    return v.map((x) => {
      if (x && typeof x === 'object' && !Array.isArray(x)) {
        const inner = yaml(x, ind + 2).replace(/^ +/, '');
        return `${pad}- ${inner}`;
      }
      return `${pad}- ${ys(x)}`;
    }).join('\n');
  }
  return Object.entries(v).filter(([, x]) => x !== undefined && x !== '').map(([k, x]) => {
    if (x && typeof x === 'object') return `${pad}${k}:\n${yaml(x, ind + 2)}`;
    return `${pad}${k}: ${ys(x)}`;
  }).join('\n');
}

const VALID_SC = new Set(['measurement', 'total', 'total_increasing']);
export function tplHelper(made, o = {}) {
  const kinds = tplKindsFor(made.type);
  const kind = made.yaml ? (made.outKind === 'binary_sensor' || o.kind === 'binary_sensor' ? 'binary_sensor' : 'sensor') : (o.kind === 'button' || kinds.includes(o.kind) ? o.kind : kinds[0]);
  const K = TPL_KINDS[kind];
  const name = String(o.name || '').trim() || 'Template helper';
  const fields = {};
  const dc = made.type === 'timestamp' ? 'timestamp' : (['sensor', 'binary_sensor', 'number'].includes(kind) && made.type !== 'text' ? (o.dc || '') : '');
  if ((kind === 'sensor' && made.type === 'number') || kind === 'number') { if (o.unit) fields.unit_of_measurement = o.unit; }
  if (dc) fields.device_class = dc;
  if (kind === 'sensor' && made.type === 'number' && VALID_SC.has(o.sc)) fields.state_class = o.sc;
  if (kind === 'number') {
    fields.min = Number.isFinite(+o.min) && o.min !== '' && o.min !== null ? +o.min : 0;
    fields.max = Number.isFinite(+o.max) && o.max !== '' && o.max !== null ? +o.max : 100;
    fields.step = Number.isFinite(+o.step) && +o.step > 0 ? +o.step : 1;
  }
  const icon = typeof o.icon === 'string' && o.icon.trim() ? o.icon.trim() : '';
  const availability = typeof o.avail === 'string' && o.avail.trim() ? o.avail.trim() : (made.availability || null);
  const extraFields = {};
  (K.extras || []).forEach((ek) => {
    const v = o.extra && typeof o.extra[ek] === 'string' ? o.extra[ek].trim() : '';
    if (v) extraFields[ek] = v;
  });
  const acts = {};
  K.acts.forEach((k) => { if (o.acts && Array.isArray(o.acts[k]) && o.acts[k].length) acts[k] = o.acts[k]; });
  const missing = K.acts.slice(0, K.need || 0).filter((k) => !acts[k]).concat((K.needExtras || []).filter((k) => !extraFields[k]));
  const flow = Object.assign({ name }, K.form ? { [K.form]: made.state } : {}, fields, extraFields, acts);
  // YAML: Home Assistant's template: section, its keys (state, not value_template), a unique_id to find it by
  const attrsRaw = (Array.isArray(o.attrs) && o.attrs.length ? o.attrs : made.extraAttrs) || [];
  const attrs = {};
  attrsRaw.forEach(([k, v]) => { if (k && v) attrs[k] = v; });
  const one = Object.assign(
    { name },
    o.uid ? { unique_id: o.uid } : {},
    fields,
    K.yaml ? { [K.yaml]: made.state } : {},
    extraFields,
    icon ? { icon } : {},
    availability ? { availability } : {},
    Object.keys(attrs).length ? { attributes: attrs } : {},
    acts,
  );
  const trigs = made.triggers && made.triggers.length ? made.triggers : (made.trigger ? [made.trigger] : null);
  const block = made.yaml && trigs ? { triggers: trigs, [kind]: [one] } : { [kind]: [one] };
  const text = 'template:\n' + yaml([block], 2) + '\n';
  return { domain: kind, kinds, flow, availability, yaml: text, missing };
}
