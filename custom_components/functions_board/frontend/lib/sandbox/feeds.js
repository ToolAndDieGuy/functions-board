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
