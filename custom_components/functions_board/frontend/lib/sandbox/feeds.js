// The sandbox: what follows something else: template, min/max, threshold and group helpers, and MQTT (an entity's state from
import { toList } from '../constants.js';
import { T } from '../i18n.js';
import { PYNUM_RE, pyFloat, pyNumber, pyRound } from './values.js';

// a message, a device's own MQTT triggers, topics and payloads).
// helpers that follow what they read (0.11.2): Home Assistant's own rules, copied from its integrations, for a
// min/max sensor (min_max), a threshold sensor (threshold) and a binary sensor, light or switch group (group). A
// template helper is rendered by the engine. The rule comes from functions_board/sources; mem is the helper's own
// memory (a threshold's last side, the numbers a min/max holds). [state, attributes], or null to leave it as it is.
export const SBX_FOLLOW = new Set(['template', 'min_max', 'threshold', 'group']);
export function sbxFollow(rule, get, mem, changed) {
  if (!rule) return null;
  if (rule.kind === 'min_max') {
    const ents = toList(rule.entities).map(String), dig = rule.round != null ? +rule.round : 2;
    // as its state listener: unknown or unavailable is unknown, a number is kept (and is the last), anything else
    // leaves what it held
    const take = (id) => {
      const st = get(id);
      if (!st || st.state == null || st.state === 'unknown' || st.state === 'unavailable') { mem.vals.set(id, 'unknown'); return; }
      if (!PYNUM_RE.test(String(st.state))) return;
      const n = Number(st.state);
      mem.vals.set(id, n); mem.last = n; mem.lastId = id;
    };
    if (!mem.vals) { mem.vals = new Map(); ents.forEach((id) => { if (get(id)) take(id); }); }
    else if (changed) take(changed);
    const vals = ents.filter((id) => mem.vals.has(id)).map((id) => [id, mem.vals.get(id)]), ok = vals.filter(([, v]) => v !== 'unknown');
    let v = null, side = null;
    const pick = (better) => { ok.forEach(([id, x]) => { if (v == null || better(x, v)) { v = x; side = id; } }); };
    const nums = ok.map(([, x]) => x).sort((a, b) => a - b);
    switch (rule.type) {
      case 'min': pick((x, y) => x < y); break;
      case 'max': pick((x, y) => x > y); break;
      case 'last': v = mem.last != null ? mem.last : null; side = mem.lastId || null; break;
      case 'mean': v = nums.length ? pyRound(nums.reduce((a, b) => a + b, 0) / nums.length, dig) : null; break;
      case 'median': v = nums.length ? pyRound(nums.length % 2 ? nums[(nums.length - 1) / 2] : (nums[nums.length / 2 - 1] + nums[nums.length / 2]) / 2, dig) : null; break;
      case 'range': v = nums.length ? pyRound(nums[nums.length - 1] - nums[0], dig) : null; break;
      case 'sum': v = vals.some(([, x]) => x === 'unknown') ? null : pyRound(vals.reduce((a, [, x]) => a + x, 0), dig); break;
      default: return null;
    }
    const A = { entity_id: ents };
    if (rule.type === 'min') A.min_entity_id = side;
    if (rule.type === 'max') A.max_entity_id = side;
    if (rule.type === 'last') A.last_entity_id = side;
    return [v == null ? 'unknown' : pyFloat(v), A];
  }
  if (rule.kind === 'threshold') {
    const st = get(rule.entity);
    if (!st) return null;
    const v = st.state !== 'unknown' && st.state !== 'unavailable' && PYNUM_RE.test(String(st.state)) ? Number(st.state) : null;
    const h = +rule.hysteresis || 0, lo = rule.lower == null ? null : +rule.lower, up = rule.upper == null ? null : +rule.upper;
    const below = (x, t) => x < t - h, above = (x, t) => x > t + h;
    const type = lo != null && up != null ? 'range' : lo != null ? 'lower' : 'upper';
    if (v == null) { mem.pos = 'unknown'; mem.on = null; }
    else if (type === 'lower') {
      if (mem.on == null) { mem.on = false; mem.pos = 'above'; }
      if (below(v, lo)) { mem.pos = 'below'; mem.on = true; } else if (above(v, lo)) { mem.pos = 'above'; mem.on = false; }
    } else if (type === 'upper') {
      if (mem.on == null) { mem.on = false; mem.pos = 'below'; }
      if (above(v, up)) { mem.pos = 'above'; mem.on = true; } else if (below(v, up)) { mem.pos = 'below'; mem.on = false; }
    } else {
      if (mem.on == null) { mem.on = true; mem.pos = 'in_range'; }
      if (below(v, lo)) { mem.pos = 'below'; mem.on = false; }
      if (above(v, up)) { mem.pos = 'above'; mem.on = false; } else if (above(v, lo) && below(v, up)) { mem.pos = 'in_range'; mem.on = true; }
    }
    return [mem.on == null ? 'unknown' : mem.on ? 'on' : 'off', { entity_id: rule.entity, hysteresis: h, lower: lo, upper: up, position: mem.pos, sensor_value: v, type }];
  }
  if (rule.kind === 'group') {
    const sts = toList(rule.entities).map((id) => get(String(id))).filter(Boolean).map((x) => x.state);
    const mode = rule.all ? (f) => sts.every(f) : (f) => sts.some(f);
    const avail = sts.some((x) => x !== 'unavailable'), valid = mode((x) => x !== 'unknown' && x !== 'unavailable');
    const on = valid ? mode((x) => x === 'on') : null;
    return [!avail ? 'unavailable' : on == null ? 'unknown' : on ? 'on' : 'off', { entity_id: toList(rule.entities) }];
  }
  return null;
}
// MQTT entities that follow their topics (0.11.3): what a message does to one, as Home Assistant's MQTT platforms do
// it (the rule comes from functions_board/sources). sub: the rule's state subscription; p: the payload after its
// template; cur: the entity's state as the entity holds it. [state, attributes] or null (the message changes
// nothing: Home Assistant ignores it or logs it as invalid)
export const SBX_MQ_BLOCKED = new Set(['available', 'device_info', 'entity_category', 'entity_id', 'entity_registry_enabled_default', 'extra_state_attributes', 'force_update', 'should_poll', 'state', 'unique_id', 'group_entities', 'assumed_state', 'device_class', 'entity_picture', 'friendly_name', 'icon', 'supported_features', 'unit_of_measurement']);
export const SBX_MQ_BAD = '\u0000not a number';
export function sbxMqttState(sub, p, cur, msg) {
  const blank = !String(p).trim(), st = cur ? cur.state : null;
  switch (sub.how) {
    case 'sensor': {
      if (p === 'None') return ['unknown', {}];
      // a number expected and something else sent: the sensor keeps it, and every write fails until a number comes
      // (found by the differential test)
      if (sub.numeric) return p === '' ? null : pyNumber(p) == null ? [SBX_MQ_BAD, {}] : [p, {}];
      if (sub.options && sub.options.length && !sub.options.includes(p)) return null;
      return [p.length > 255 ? 'unknown' : p, {}];
    }
    case 'map': {
      if (sub.blank === 'skip' && blank) return null;
      return Object.prototype.hasOwnProperty.call(sub.map, p) ? [sub.map[p], {}] : null;
    }
    case 'cover': {
      if (!p) return null;
      if (p === sub.stopped) {
        if (sub.position) return [cur && (cur.attributes || {}).current_position === 0 ? 'closed' : 'open', {}];
        return [st === 'closed' || st === 'closing' ? 'closed' : 'open', {}];
      }
      return Object.prototype.hasOwnProperty.call(sub.map, p) ? [sub.map[p], {}] : null;
    }
    case 'select': {
      if (blank) return null;
      if (p.toLowerCase() === 'none') return ['unknown', {}];
      return toList(sub.options).includes(p) ? [p, {}] : null;
    }
    case 'number': {
      if (blank) return null;
      if (p === sub.reset) return ['unknown', {}];
      const isInt = /^\d+$/.test(p), n = isInt ? Number(p) : pyNumber(p);
      if (n == null || !isFinite(n)) return null;
      if (n < sub.min || n > sub.max) return null;
      return [isInt ? String(BigInt(p)) : pyFloat(n), {}];
    }
    case 'text': return p.length < sub.min || p.length > sub.max ? null : [p, {}];
    case 'tracker': {
      if (blank) return null;
      return Object.prototype.hasOwnProperty.call(sub.map, p) ? [sub.map[p], {}] : [String(msg.payload), {}];
    }
    case 'json_light': {
      let v = null;
      try { v = JSON.parse(String(msg.payload)); } catch (e) { return null; }
      if (!v || typeof v !== 'object' || Array.isArray(v) || !('state' in v)) return null;
      return v.state === 'ON' ? ['on', {}] : v.state === 'OFF' ? ['off', {}] : v.state == null ? ['unknown', {}] : null;
    }
    default: return null;
  }
}
// an MQTT event entity's message: [event type, its other data] or null
export function sbxMqttEvent(sub, p, msg) {
  if (msg.retain || !p || p === 'None' || p === '{}') return null;
  let v = null;
  try { v = JSON.parse(p); } catch (e) { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.event_type == null) return null;
  const type = String(v.event_type), rest = Object.assign({}, v);
  delete rest.event_type;
  return toList(sub.types).includes(type) ? [type, rest] : null;
}
// what a followed helper reads
export const sbxFeeds = (d) => (d.rule.kind === 'template' ? toList(d.reads) : d.rule.kind === 'threshold' ? [d.rule.entity] : toList(d.rule.entities)).map(String);
// an MQTT device trigger, as Home Assistant listens for it: an MQTT trigger on the topic and payload of its discovery
// config (defs: [{ device_id, type, subtype, discovery_id, topic, payload, value_template }], from the device's
// MQTT debug info). So a message on the topic starts it, and pressing it sends the message, which everything else on
// the topic hears too. Found as Home Assistant finds it: by its discovery id when the trigger names one, else by
// device, type and subtype
export const sbxMqKey = (d) => `${d.device_id}|${d.type}|${d.subtype}`;
export function sbxMqDef(t, defs) {
  const list = (defs || []).filter((x) => x && x.topic);
  return (t.discovery_id != null && list.find((x) => x.discovery_id === t.discovery_id)) || list.find((x) => x.device_id === t.device_id && x.type === t.type && x.subtype === t.subtype) || null;
}
export function sbxDevMqtt(t, defs) {
  if (!t || typeof t !== 'object' || (t.trigger || t.platform) !== 'device' || t.domain !== 'mqtt') return null;
  const d = sbxMqDef(t, defs);
  if (!d) return null;
  const out = { trigger: 'mqtt', topic: d.topic, _dev: t, _mq: sbxMqKey(d) };
  if (d.payload) out.payload = d.payload;
  if (d.value_template) out.value_template = d.value_template;
  ['id', 'enabled', 'variables'].forEach((k) => { if (t[k] !== undefined) out[k] = t[k]; });
  return out;
}
// the message an MQTT device trigger's press sends: its payload, where its value template reads it ({{ value }},
// {{ value_json.action }}, {{ value_json['Button1'].Action }}). exact: false when the template does more than read
// a value: the payload goes as it is, and the trigger is started anyway
export function sbxMqttSend(payload, tpl) {
  const p = payload == null ? '' : String(payload);
  if (!tpl || /^\s*\{\{\s*value\s*\}\}\s*$/.test(String(tpl))) return { payload: p, exact: true };
  const m = /^\s*\{\{\s*value_json((?:\s*\.\s*[A-Za-z_]\w*|\s*\[\s*(?:'[^']*'|"[^"]*")\s*\])+)\s*\}\}\s*$/.exec(String(tpl));
  if (!m) return { payload: p, exact: false };
  const keys = [...m[1].matchAll(/\.\s*([A-Za-z_]\w*)|\[\s*(?:'([^']*)'|"([^"]*)")\s*\]/g)].map((x) => (x[1] != null ? x[1] : x[2] != null ? x[2] : x[3]));
  const out = keys.reduceRight((v, k) => ({ [k]: v }), p);
  return { payload: JSON.stringify(out), exact: true };
}
// the message an MQTT trigger fires on (0.11.2): its payload, or, when it compares a value_template's field with
// it (Zigbee2MQTT's {{ value_json.action }}), the JSON with that field: {"action": "single"}
export function sbxPayloadFor(t) {
  const p = String(t.payload), vt = typeof t.value_template === 'string' ? t.value_template : '';
  const m = vt.match(/^\s*\{\{\s*value_json(?:\.([A-Za-z_][\w]*)|\[\s*['"]([^'"]+)['"]\s*\])\s*\}\}\s*$/);
  return m ? JSON.stringify({ [m[1] || m[2]]: p }) : p;
}
// what well-known integrations publish on a topic (0.11.2): Frigate's events (a person or a car seen, and gone), the
// count of a label on a camera, and its motion. [{ v: payload, what: words }]
export function sbxKnownPayloads(topic) {
  const p = String(topic || '').split('/');
  if (p[0] !== 'frigate') return [];
  if (p[1] === 'events') {
    const ev = (type, label) => JSON.stringify({ type, before: { label, camera: 'camera', current_zones: [] }, after: { label, camera: 'camera', current_zones: [], score: 0.82, has_snapshot: true } });
    return [{ v: ev('new', 'person'), what: T('sbx_fr_person') }, { v: ev('new', 'car'), what: T('sbx_fr_car') }, { v: ev('end', 'person'), what: T('sbx_fr_end') }];
  }
  if (p.length === 3 && p[2] === 'motion') return [{ v: 'ON', what: T('sbx_fr_motion_on') }, { v: 'OFF', what: T('sbx_fr_motion_off') }];
  if (p.length === 3 && /^[a-z_]+$/.test(p[2])) return [{ v: '1', what: T('sbx_fr_count', { label: p[2] }) }, { v: '0', what: T('sbx_fr_none', { label: p[2] }) }];
  return [];
}
export const sbxTopic = (pat, topic) => {
  const p = String(pat).split('/'), t = String(topic).split('/');
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '#') return true;
    if (i >= t.length || (p[i] !== '+' && p[i] !== t[i])) return false;
  }
  return p.length === t.length;
};
