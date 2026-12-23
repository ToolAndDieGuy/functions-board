import { toYaml } from './wiring.js';
import { inputsOnly } from './health.js';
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

// (0.36.6, D36) a comment of several lines, every line of it a comment (a name with a line break in it can't end one)
const comment = (lines) => lines.flatMap((l) => String(l).split(/\r\n|\r|\n/)).map((l) => '# ' + l).join('\n');
// snap: { members, items: { entity id: { dom, id, name, cfg, yaml } } }; name: the function's (none when anonymised)
export function snapshotYaml(snap, { name, anonymised } = {}) {
  const items = (snap && snap.items) || {}, order = ((snap && snap.members) || []).filter((k) => items[k]);
  Object.keys(items).forEach((k) => { if (!order.includes(k)) order.push(k); });
  const doc = {}, entries = [];
  order.forEach((k) => {
    const it = items[k], obj = k.slice(k.indexOf('.') + 1);
    if (!it || !it.cfg) return;
    // (0.38.0) a helper set up through a form has no YAML of its own: named in a comment
    if (it.kind === 'entry') { entries.push(`${it.name || k} (${(it.entry && it.entry.domain) || it.platform || it.dom})`); return; }
    const cfg = JSON.parse(JSON.stringify(it.cfg));
    // (0.38.0) a scene, as Home Assistant's scenes.yaml has it
    if (it.dom === 'scene') { (doc.scene = doc.scene || []).push(cfg); return; }
    // made from a blueprint: shown as the automation the blueprint makes (what runs); (0.36.6, D36) one Home Assistant
    // couldn't fill in is kept as its blueprint and inputs, which is what it is
    if (!inputsOnly(cfg)) delete cfg.use_blueprint;
    if (it.dom === 'automation') (doc.automation = doc.automation || []).push(cfg);
    else if (it.dom === 'script') (doc.script = doc.script || {})[obj] = cfg;
    else { delete cfg.id; (doc[it.dom] = doc[it.dom] || {})[obj] = Object.keys(cfg).length ? cfg : null; }
  });
  const head = [T('diag_y_title', { v: VERSION })];
  if (name && !anonymised) head.push(T('diag_y_name', { name }));
  if (anonymised) head.push(T('diag_y_anon'));
  head.push(T('diag_y_read'));
  if (entries.length) head.push(T('diag_y_entries', { list: entries.join(', ') }));
  return comment(head) + '\n' + (Object.keys(doc).length ? toYaml(doc) : '') + '\n';
}

/* ---------- a snapshot of the whole home as Home Assistant YAML (0.22.0) ----------
   For reading, or for keeping somewhere of the person's own: the automations, scripts and scenes made in the UI and
   the helpers made there, in Home Assistant's package layout. A helper set up through a form, the labels, categories
   and registry settings, and the board's own data have no YAML of their own: they're named in a comment. It's put
   back from the board's Snapshots, not by pasting this. items: a snapshot's, as functions_board/snapshot_get gives. */
export function homeYaml(items, { when } = {}) {
  const doc = {}, entries = [];
  Object.keys(items || {}).sort().forEach((key) => {
    const it = items[key], kind = key.slice(0, key.indexOf(':'));
    if (!it) return;
    if (kind === 'automation' && it.cfg) (doc.automation = doc.automation || []).push(JSON.parse(JSON.stringify(it.cfg)));
    else if (kind === 'script' && it.cfg) (doc.script = doc.script || {})[it.entity_id ? it.entity_id.slice(7) : it.id] = JSON.parse(JSON.stringify(it.cfg));
    else if (kind === 'scene' && it.cfg) (doc.scene = doc.scene || []).push(JSON.parse(JSON.stringify(it.cfg)));
    else if (kind === 'helper' && it.cfg) (doc[it.dom] = doc[it.dom] || {})[it.id] = Object.keys(it.cfg).length ? JSON.parse(JSON.stringify(it.cfg)) : null;
    else if (kind === 'entry') entries.push(`${it.title || key.slice(6)} (${it.domain})`);
  });
  const head = [T('snap_y_title', { v: VERSION })];
  if (when) head.push(T('snap_y_when', { when }));
  head.push(T('snap_y_read'));
  if (entries.length) head.push(T('snap_y_entries', { list: entries.join(', ') }));
  return comment(head) + '\n' + (Object.keys(doc).length ? toYaml(doc) : '') + '\n';
}
