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
  button: { types: ['action'], form: null, yaml: null, acts: ['press'], need: 1, noPreview: true },
  // "Other" entity types (shown under Other… menu in Template Studio; all supported by HA config flow & YAML)
  alarm_control_panel: { types: ['text'], other: true, form: 'value_template', yaml: 'state', acts: ['disarm', 'arm_away', 'arm_home', 'arm_night', 'arm_vacation', 'arm_custom_bypass', 'trigger'], need: 0, extras: ['code_format', 'code_arm_required'] },
  vacuum: { types: ['text'], other: true, form: 'state', yaml: 'state', acts: ['start', 'stop', 'pause', 'return_to_base', 'clean_spot', 'locate', 'set_fan_speed'], need: 1, extras: ['fan_speed', 'fan_speeds'] },
  weather: { types: ['text'], other: true, form: 'condition', yaml: 'condition', acts: [], extras: ['temperature', 'humidity', 'temperature_unit', 'forecast_daily', 'forecast_hourly'], needExtras: ['temperature', 'humidity'] },
  image: { types: ['text'], other: true, form: 'url', yaml: 'url', acts: [], extras: ['verify_ssl'], noPreview: true },
  event: { types: ['text'], other: true, form: 'event_type', yaml: 'event_type', acts: [], extras: ['event_types'], needExtras: ['event_types'] },
};
export const TPL_OTHER_KINDS = Object.keys(TPL_KINDS).filter((k) => TPL_KINDS[k].other);
// the core kinds a template of this type can be
export const tplKindsFor = (type) => Object.keys(TPL_KINDS).filter((k) => !TPL_KINDS[k].other && TPL_KINDS[k].types.includes(type));

// duration helpers for binary_sensor delay_on / delay_off / auto_off
// accepts "HH:MM:SS", "MM:SS", seconds ("30"), { hours, minutes, seconds }, or a Jinja template ("{{ ... }}" for YAML)
export function tplDurObj(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object' && !Array.isArray(v)) {
    // (0.37.3, N21) seconds as written, a fraction too (it was dropped: 1.5 s became 1)
    const h = Math.max(0, Math.floor(+v.hours || 0)), m = Math.max(0, Math.floor(+v.minutes || 0)), s = Math.max(0, +v.seconds || 0);
    return h || m || s ? { hours: h, minutes: m, seconds: s } : null;
  }
  const str = String(v).trim();
  if (!str || /\{\{|\{%/.test(str)) return null;
  let total = null;
  const hms = str.match(/^(\d{1,3}):([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/);
  const ms = !hms && str.match(/^(\d{1,3}):([0-5]?\d(?:\.\d+)?)$/);
  if (hms) total = +hms[1] * 3600 + +hms[2] * 60 + +hms[3];
  else if (ms) total = +ms[1] * 60 + +ms[2];
  else if (/^\d+(?:\.\d+)?$/.test(str)) total = +str;
  if (!total || total <= 0) return null;
  const whole = Math.floor(total);
  return { hours: Math.floor(whole / 3600), minutes: Math.floor((whole % 3600) / 60), seconds: Math.round(((whole % 60) + (total - whole)) * 1000) / 1000 };
}
export function tplDurStr(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'string' && /\{\{|\{%/.test(v)) return v.trim();
  const o = tplDurObj(v);
  if (!o) return '';
  const p = (n) => String(n).padStart(2, '0');
  // (a fraction of a second as written after the seconds: 00:00:01.5)
  const sec = Math.floor(o.seconds), frac = Math.round((o.seconds - sec) * 1000) / 1000;
  return `${p(o.hours)}:${p(o.minutes)}:${p(sec)}${frac ? String(frac).slice(1) : ''}`;
}

// an action list for "do this to that entity" ({ id, service }), with the value/option/position/brightness/code/fan_speed for setter actions
export function tplAction(id, service, forValue) {
  if (!/^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/.test(String(id || '')) || !/^[a-z_][a-z0-9_]*$/.test(String(service || ''))) return null;
  const a = { action: `${id.split('.')[0]}.${service}`, target: { entity_id: id } };
  if (forValue === true || forValue === 'value') a.data = { value: '{{ value }}' };
  else if (forValue === 'option') a.data = { option: '{{ option }}' };
  else if (forValue === 'position') a.data = { position: '{{ position }}' };
  else if (forValue === 'brightness') a.data = { brightness: '{{ brightness }}' };
  else if (forValue === 'code') a.data = { code: '{{ code }}' };
  else if (forValue === 'fan_speed') a.data = { fan_speed: '{{ fan_speed }}' };
  return [a];
}
// the other way: an action list the studio can show as one entity and its service, or null
export function tplActionRead(list) {
  if (!Array.isArray(list) || list.length !== 1) return null;
  const a = list[0] || {};
  const act = a.action || a.service, t = a.target && a.target.entity_id;
  if (typeof act !== 'string' || typeof t !== 'string' || !act.includes('.') || Object.keys(a).some((k) => !['action', 'service', 'target', 'data', 'metadata'].includes(k))) return null;
  // (0.37.3, N20) one entity and nothing else: a target with an area, a device or a label too is kept as it was written
  // (read as the entity alone, it was written back without them)
  if (Object.keys(a.target).some((k) => k !== 'entity_id')) return null;
  const extra = a.data && Object.entries(a.data).some(([k, v]) => !['value', 'option', 'position', 'brightness', 'code', 'fan_speed'].includes(k) || String(v).trim() !== `{{ ${k} }}`);
  if (extra || act.split('.')[0] !== t.split('.')[0]) return null;
  return { id: t, service: act.split('.')[1] };
}

// YAML for the helper: a small writer for the shapes it has (maps, lists, text, numbers, yes or no)
const plain = /^[A-Za-z0-9_/][A-Za-z0-9_.\-/]*$/;
const YAML_SPEC = /^(?:on|off|yes|no|y|n|true|false|null|~|\d[\d._e+-]*|0x[\da-f_]+|0o[0-7_]+)$/i;
const ys = (v) => (typeof v === 'string' ? (plain.test(v) && !YAML_SPEC.test(v) ? v : JSON.stringify(v)) : JSON.stringify(v));
const yk = (k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !YAML_SPEC.test(k) ? k : JSON.stringify(k));
function yaml(v, ind) {
  const pad = ' '.repeat(ind);
  if (Array.isArray(v)) {
    if (!v.length) return `${pad}[]`;
    return v.map((x) => {
      if (x && typeof x === 'object' && !Array.isArray(x)) {
        const inner = yaml(x, ind + 2).replace(/^ +/, '');
        return inner ? `${pad}- ${inner}` : `${pad}- {}`;
      }
      if (Array.isArray(x)) return x.length ? `${pad}-\n${yaml(x, ind + 2)}` : `${pad}- []`;
      return `${pad}- ${ys(x)}`;
    }).join('\n');
  }
  return Object.entries(v).filter(([, x]) => x !== undefined && x !== '').map(([k, x]) => {
    const key = yk(k);
    if (x && typeof x === 'object') {
      if (Array.isArray(x)) return x.length ? `${pad}${key}:\n${yaml(x, ind + 2)}` : `${pad}${key}: []`;
      const sub = yaml(x, ind + 2);
      return sub ? `${pad}${key}:\n${sub}` : `${pad}${key}: {}`;
    }
    return `${pad}${key}: ${ys(x)}`;
  }).join('\n');
}

const VALID_SC = new Set(['measurement', 'total', 'total_increasing']);
const hasNum = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(+v);
export function tplHelper(made, o = {}) {
  const kinds = tplKindsFor(made.type);
  const pickedOther = o.kind && TPL_KINDS[o.kind] && TPL_KINDS[o.kind].other;
  const kind = made.yaml ? (o.kind && TPL_KINDS[o.kind] ? o.kind : (made.outKind === 'binary_sensor' ? 'binary_sensor' : 'sensor'))
    : (o.kind === 'button' || pickedOther || kinds.includes(o.kind) ? o.kind : kinds[0]);
  const K = TPL_KINDS[kind];
  const name = String(o.name || '').trim() || 'Template helper';
  const fields = {};
  const dc = made.type === 'timestamp' && !pickedOther ? 'timestamp' : (['sensor', 'binary_sensor', 'number', 'event'].includes(kind) && (kind === 'event' || made.type !== 'text') ? (o.dc || '') : '');
  if ((kind === 'sensor' && made.type === 'number') || kind === 'number') { if (o.unit) fields.unit_of_measurement = o.unit; }
  if (dc) fields.device_class = dc;
  if (kind === 'sensor' && made.type === 'number' && VALID_SC.has(o.sc)) fields.state_class = o.sc;
  if (kind === 'number') {
    fields.min = hasNum(o.min) ? +o.min : 0;
    fields.max = hasNum(o.max) ? +o.max : 100;
    fields.step = hasNum(o.step) && +o.step > 0 ? +o.step : 1;
  }
  const icon = typeof o.icon === 'string' && o.icon.trim() ? o.icon.trim() : '';
  const availability = typeof o.avail === 'string' && o.avail.trim() ? o.avail.trim() : (made.availability || null);
  const extraFields = {};
  (K.extras || []).forEach((ek) => {
    const raw = o.extra ? o.extra[ek] : undefined;
    if (ek === 'verify_ssl' || ek === 'code_arm_required') {
      if (typeof raw === 'boolean') extraFields[ek] = raw;
      else if (raw === 'true' || raw === 'false') extraFields[ek] = raw === 'true';
    } else if (ek === 'fan_speeds') {
      const list = Array.isArray(raw) ? raw.map((x) => String(x).trim()).filter(Boolean) : (typeof raw === 'string' ? raw.split(',').map((x) => x.trim()).filter(Boolean) : []);
      if (list.length) extraFields[ek] = list;
    } else if (typeof raw === 'string' && raw.trim()) {
      extraFields[ek] = raw.trim();
    }
  });
  const acts = {};
  K.acts.forEach((k) => { if (o.acts && Array.isArray(o.acts[k]) && o.acts[k].length) acts[k] = o.acts[k]; });
  const missing = K.acts.slice(0, K.need || 0).filter((k) => !acts[k]).concat((K.needExtras || []).filter((k) => !extraFields[k]));
  if (kind === 'light' && extraFields.level && !acts.set_level) missing.push('set_level');
  if (kind === 'vacuum') {
    if ((extraFields.fan_speed || acts.set_fan_speed) && !extraFields.fan_speeds) missing.push('fan_speeds');
    if (extraFields.fan_speeds && !acts.set_fan_speed) missing.push('set_fan_speed');
  }
  const flow = Object.assign({ name }, K.form ? { [K.form]: made.state } : {}, fields, extraFields, acts);
  const trigs = made.triggers && made.triggers.length ? made.triggers : (made.trigger ? [made.trigger] : null);
  const hasTrigs = !!(made.yaml && trigs);
  const yamlTiming = {};
  if (kind === 'binary_sensor') {
    const dOnObj = tplDurObj(o.delayOn), dOffObj = tplDurObj(o.delayOff);
    const dOnStr = tplDurStr(o.delayOn), dOffStr = tplDurStr(o.delayOff), aOffStr = tplDurStr(o.autoOff);
    if (dOnObj) flow.delay_on = dOnObj;
    if (dOffObj) flow.delay_off = dOffObj;
    if (dOnStr) yamlTiming.delay_on = dOnStr;
    if (dOffStr) yamlTiming.delay_off = dOffStr;
    if (aOffStr && hasTrigs) yamlTiming.auto_off = aOffStr;
  }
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
    yamlTiming,
    icon ? { icon } : {},
    availability ? { availability } : {},
    Object.keys(attrs).length ? { attributes: attrs } : {},
    acts,
  );
  const block = hasTrigs ? { triggers: trigs, [kind]: [one] } : { [kind]: [one] };
  const text = 'template:\n' + yaml([block], 2) + '\n';
  return { domain: kind, kinds, flow, availability, yaml: text, missing };
}
