import { toYaml } from './wiring.js';
import { T, VERSION } from './i18n.js';

/* ---------- a function as Home Assistant YAML, for a forum post (0.16.2) ----------
   The Diagnostics dialog's other format: the snapshot of the open function (its automations', scripts' and
   helpers' configs, as the versions part reads them), anonymised or not by the integration's own anonymiser as the
   person chooses, written as one YAML file in Home Assistant's package layout. It's for reading: what the function
   uses is the home's own, and nothing reads the file back. */

// Home Assistant's helper lists hold only helpers made in the UI: one set up in YAML is read back from its state
// (the attributes its settings show as; a schedule's times aren't among them)
const FROM_STATE = {
  input_boolean: [],
  input_button: [],
  input_number: ['min', 'max', 'step', 'mode', 'unit_of_measurement'],
  input_select: ['options'],
  input_text: ['min', 'max', 'pattern', 'mode'],
  input_datetime: ['has_date', 'has_time'],
  counter: ['initial', 'step', 'minimum', 'maximum'],
  timer: ['duration', 'restore'],
};
export function helperFromState(dom, st) {
  const keys = FROM_STATE[dom];
  if (!keys || !st) return null;
  const a = st.attributes || {}, out = {};
  if (a.friendly_name) out.name = String(a.friendly_name);
  if (a.icon) out.icon = String(a.icon);
  keys.forEach((k) => { if (a[k] !== undefined && a[k] !== null && !(k === 'pattern' && a[k] === '')) out[k] = a[k]; });
  return out;
}

// snap: { members, items: { entity id: { dom, id, name, cfg, yaml } } }; name: the function's (none when anonymised)
export function snapshotYaml(snap, { name, anonymised } = {}) {
  const items = (snap && snap.items) || {}, order = ((snap && snap.members) || []).filter((k) => items[k]);
  Object.keys(items).forEach((k) => { if (!order.includes(k)) order.push(k); });
  const doc = {};
  order.forEach((k) => {
    const it = items[k], obj = k.slice(k.indexOf('.') + 1);
    if (!it || !it.cfg) return;
    const cfg = JSON.parse(JSON.stringify(it.cfg));
    // made from a blueprint: shown as the automation the blueprint makes (what runs)
    delete cfg.use_blueprint;
    if (it.dom === 'automation') (doc.automation = doc.automation || []).push(cfg);
    else if (it.dom === 'script') (doc.script = doc.script || {})[obj] = cfg;
    else { delete cfg.id; (doc[it.dom] = doc[it.dom] || {})[obj] = Object.keys(cfg).length ? cfg : null; }
  });
  const head = [T('diag_y_title', { v: VERSION })];
  if (name && !anonymised) head.push(T('diag_y_name', { name }));
  if (anonymised) head.push(T('diag_y_anon'));
  head.push(T('diag_y_read'));
  return head.map((l) => '# ' + l).join('\n') + '\n' + (Object.keys(doc).length ? toYaml(doc) : '') + '\n';
}
