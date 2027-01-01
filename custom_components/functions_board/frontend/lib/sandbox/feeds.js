// The sandbox: MQTT, read for what could be sent: a device's own triggers, topics, and what is published on them.
import { T } from '../i18n.js';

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
// the message an MQTT trigger waits for: its payload, or, when it reads that out of JSON with a value_template (Zigbee2MQTT's
// {{ value_json.action | default('') }}), the JSON it reads it from: {"action": "single"}. null: only the template knows.
// The one place that says so, for what Explore tries, what the MQTT row offers and what a device's button sends (given to the
// bench as `said`): three readers of a template each knew another part of it, and Explore's passed over every one. Whether
// it starts the trigger is still Home Assistant's to say
const LIT = '(?:\'[^\']*\'|"[^"]*"|-?\\d+(?:\\.\\d+)?|[Tt]rue|[Ff]alse|[Nn]one)';
const STEP = `\\s*(?:\\.\\s*get\\(\\s*(?:'([^']*)'|"([^"]*)")\\s*(?:,\\s*${LIT}\\s*)?\\)|\\.\\s*([A-Za-z_]\\w*)(?!\\w|\\s*\\()|\\[\\s*(?:'([^']*)'|"([^"]*)")\\s*\\])`;
const FILTER = `\\s*\\|\\s*([a-z]+)\\s*(?:\\(\\s*((?:${LIT}(?:\\s*,\\s*${LIT})*)?)\\s*\\))?`;
const READS = new RegExp(`^\\s*\\{\\{-?\\s*(?<of>value_json|value)(?<path>(?:${STEP})*)(?<filters>(?:${FILTER})*)\\s*-?\\}\\}\\s*$`);
// the filters that hand this text on as it is
const KEEPS = { default: (p, args) => p !== '' || !args.includes(','), string: () => true, trim: (p) => p === p.trim(), lower: (p) => p === p.toLowerCase(), upper: (p) => p === p.toUpperCase(), int: (p) => /^(0|-?[1-9]\d{0,14})$/.test(p) };
KEEPS.d = KEEPS.default;
export function sbxPayloadFor(t) {
  const p = t.payload == null ? '' : String(t.payload);
  if (t.value_template == null || t.value_template === '') return p;
  const m = READS.exec(String(t.value_template));
  if (!m) return null;
  const path = [...m.groups.path.matchAll(new RegExp(STEP, 'g'))].map((x) => x.slice(1).find((k) => k !== undefined));
  if ((m.groups.of === 'value') !== !path.length) return null;
  const filters = [...m.groups.filters.matchAll(new RegExp(FILTER, 'g'))];
  if (!filters.every(([, name, args]) => Object.hasOwn(KEEPS, name) && KEEPS[name](p, args || ''))) return null;
  return path.length ? JSON.stringify(path.reduceRight((v, k) => ({ [k]: v }), p)) : p;
}
// a button's press, as a message says it: Zigbee2MQTT's "action" (or that alone, on a topic that ends in /action), such as "down_double",
// "config_held", "1_single" or "button_2_long_press": how it was pressed, and what is left of it, which of its buttons. null: not one
// that can be read for sure ("on" may be a button or what something is), and the message is then shown as it came
const PRESSES = {
  single: () => T('sbx_pr_single'), double: () => T('sbx_pr_double'), triple: () => T('sbx_pr_triple'), quadruple: () => T('sbx_pr_quadruple'), quintuple: () => T('sbx_pr_quintuple'),
  hold: () => T('sbx_pr_hold'), held: () => T('sbx_pr_held'), long: () => T('sbx_pr_long'), release: () => T('sbx_pr_release'), released: () => T('sbx_pr_released'), press: () => T('sbx_pr_press'), pressed: () => T('sbx_pr_pressed'),
  short_press: () => T('sbx_pr_short'), long_press: () => T('sbx_pr_long'), double_press: () => T('sbx_pr_double'), short_release: () => T('sbx_pr_short_release'), long_release: () => T('sbx_pr_long_release'), hold_release: () => T('sbx_pr_hold_release'), press_release: () => T('sbx_pr_press_release'),
};
export function sbxPressIn(topic, payload) {
  const raw = String(payload == null ? '' : payload);
  let a = /\/action$/.test(String(topic || '')) ? raw : null;
  if (/^\s*\{/.test(raw)) { try { a = JSON.parse(raw).action; } catch (e) { return null; } }
  if (typeof a !== 'string' || !/^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*$/.test(a)) return null;
  const w = a.split('_');
  // (its longest way of being pressed, at its end or at its beginning; the rest names the button, so it may not be a press as well)
  for (let n = Math.min(2, w.length); n > 0; n--) for (const end of [true, false]) {
    const how = (end ? w.slice(-n) : w.slice(0, n)).join('_').toLowerCase(), rest = end ? w.slice(0, -n) : w.slice(n);
    if (Object.hasOwn(PRESSES, how)) return rest.some((x) => Object.hasOwn(PRESSES, x.toLowerCase())) ? null : [PRESSES[how](), rest.join(' ')].filter(Boolean).join(' · ');
  }
  return null;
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
