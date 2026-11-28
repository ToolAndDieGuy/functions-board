import { toYaml } from './wiring.js';
import { slugify } from './builders.js';
import { T, VERSION } from './i18n.js';

/* ---------- Share and import a function as a Home Assistant package (0.16.0; rebuilt in 0.16.2) ----------
   A package is ordinary Home Assistant YAML (https://www.home-assistant.io/docs/configuration/packages/): the
   function's automations, scripts, scenes, helpers and template helpers, as Home Assistant would read them from a
   packages folder. Sharing swaps what it knows is personal (people, places, phones, links and addresses) for stand-ins
   unless the person says not to, and lists every name and id from the home the file holds, each with what it becomes,
   so they can change any of them. The file's top says, in comments, what it uses from a home and what it couldn't
   carry; one comment line holds the same for the board's import (`# functions-board: {...}`). Importing reads a
   package (Home Assistant parses it: functions_board/parse_package), finds what it makes and what it uses, and places
   it in a home: each thing it uses pointed at one of the home's own, each thing it makes given the id it gets. */

// helpers a package can make. Home Assistant's helper lists hold only those made in the UI, and 0.16.0 left the
// others out of the package while its automations still used them: one set up in YAML is read back from its state
export const PKG_HELPERS = ['input_boolean', 'input_button', 'input_number', 'input_select', 'input_text', 'input_datetime', 'counter', 'timer', 'schedule'];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
// what each helper's <domain>/create takes (its STORAGE_FIELDS in Home Assistant 2026.11)
export const HELPER_FIELDS = {
  input_boolean: ['name', 'icon', 'initial'],
  input_button: ['name', 'icon'],
  input_number: ['name', 'icon', 'min', 'max', 'step', 'initial', 'unit_of_measurement', 'device_class', 'mode'],
  input_select: ['name', 'icon', 'options', 'initial'],
  input_text: ['name', 'icon', 'min', 'max', 'initial', 'pattern', 'mode'],
  input_datetime: ['name', 'icon', 'has_date', 'has_time', 'initial'],
  counter: ['name', 'icon', 'initial', 'restore', 'step', 'minimum', 'maximum'],
  timer: ['name', 'icon', 'duration', 'restore'],
  schedule: ['name', 'icon', ...DAYS],
};
// the state attributes a YAML helper's own settings can be read back from (a schedule's times aren't among them)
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
// one helper as its <domain>/create message: only the fields it takes, with the name it must have
export function helperCreate(dom, key, cfg) {
  const fields = HELPER_FIELDS[dom], c = cfg || {}, msg = { type: dom + '/create' };
  if (!fields) return null;
  fields.forEach((f) => { if (c[f] !== undefined && c[f] !== null && c[f] !== '') msg[f] = c[f]; });
  if (!msg.name) msg.name = String(key || dom).replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  if (dom === 'input_number') { if (msg.min === undefined) msg.min = 0; if (msg.max === undefined) msg.max = 100; }
  if (dom === 'input_select' && !Array.isArray(msg.options)) msg.options = [];
  return msg;
}

// what a package's configs point at: entities (in any text, templates included, and a scene's entities by key),
// devices, areas, floors, labels and notify services (a phone's notify service names someone's phone, like an id)
const ENTITY_DOMAINS = new Set(('air_quality alarm_control_panel assist_satellite automation binary_sensor button calendar camera climate '
  + 'conversation counter cover date datetime device_tracker event fan group humidifier image input_boolean input_button '
  + 'input_datetime input_number input_select input_text lawn_mower light lock media_player notify number person plant remote '
  + 'scene schedule script select sensor siren stt sun switch tag text time timer todo tts update vacuum valve wake_word '
  + 'water_heater weather zone').split(' '));
const SCRIPT_SVCS = new Set(['turn_on', 'turn_off', 'toggle', 'reload']);
const NOTIFY_SVCS = new Set(['send_message', 'persistent_notification', 'notify']);
const ID_KEYS = { device_id: 'devices', area_id: 'areas', floor_id: 'floors', label_id: 'labels' };
const ID_RE = /([a-z_][a-z0-9_]*)\.([a-z0-9_]+)/g;
const WHOLE_ID = /^[a-z_]+\.[a-z0-9_]+$/;
// keys whose texts are never ids or names: kept as written
const AS_WRITTEN = new Set(['icon', 'event_type', 'mode', 'trigger', 'condition', 'platform', 'id']);

// each entity id in a piece of text, even inside a template (states.sensor.x finds sensor.x, not states.sensor)
export function scanIds(s, domains, fn) {
  const str = String(s), doms = domains || ENTITY_DOMAINS;
  ID_RE.lastIndex = 0;
  let m;
  while ((m = ID_RE.exec(str))) {
    const before = m.index > 0 ? str[m.index - 1] : '';
    if (doms.has(m[1]) && !/[\w]/.test(before)) fn(m[0], m.index);
    else ID_RE.lastIndex = m.index + m[1].length + 1;
  }
}

export function pkgRefs(v, domains, key, out) {
  const o = out || { ents: new Set(), devices: new Set(), areas: new Set(), floors: new Set(), labels: new Set(), notify: new Set() };
  if (Array.isArray(v)) { v.forEach((x) => pkgRefs(x, domains, key, o)); return o; }
  if (v && typeof v === 'object') {
    // a scene's entities and its editor's metadata: the keys are the ids
    if (key === 'entities' || key === 'metadata') Object.keys(v).forEach((k) => { if (WHOLE_ID.test(k) && (domains || ENTITY_DOMAINS).has(k.split('.')[0])) o.ents.add(k); });
    if (key !== 'metadata') Object.entries(v).forEach(([k, x]) => pkgRefs(x, domains, key === 'entities' ? null : k, o));
    return o;
  }
  if (typeof v !== 'string' || !v) return o;
  if (ID_KEYS[key]) { o[ID_KEYS[key]].add(v); return o; }
  if (AS_WRITTEN.has(key) || key === 'topic') return o;
  if (key === 'action' || key === 'service') {
    const [dom, svc] = v.split('.');
    if (dom === 'script' && svc && !SCRIPT_SVCS.has(svc)) o.ents.add(v);
    else if (dom === 'notify' && svc && !NOTIFY_SVCS.has(svc)) o.notify.add(v);
    return o;
  }
  scanIds(v, domains, (id) => o.ents.add(id));
  return o;
}

// put one id for another everywhere in a config: whole values, a scene's keys, and inside text (templates) as whole ids
export function swapIds(v, map, key) {
  if (Array.isArray(v)) return v.map((x) => swapIds(x, map, key));
  if (v && typeof v === 'object') {
    const keys = key === 'entities' || key === 'metadata';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [keys && map.has(k) ? map.get(k) : k, keys ? swapIds(x, map, null) : swapIds(x, map, k)]));
  }
  if (typeof v !== 'string' || !v || AS_WRITTEN.has(key)) return v;
  if (map.has(v)) return map.get(v);
  if (key === 'action' || key === 'service' || ID_KEYS[key]) return v;
  let out = '', at = 0;
  scanIds(v, null, (id, i) => { if (map.has(id)) { out += v.slice(at, i) + map.get(id); at = i + id.length; } });
  return at ? out + v.slice(at) : v;
}

// what still names someone after the swaps: links, addresses, phone numbers, long tokens
const PII = [
  [/\b(?:https?|wss?|ftp|rtsp|mqtts?):\/\/[^\s'"<>]+/gi, '[link]'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]'],
  [/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[mac]'],
  [/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, '[ip]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  // (a sentence's full stop may follow one)
  [/(?<![\w.:+-])(?:\+\d[\d .-]{7,}\d|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4})(?![\w:-]|\.\d)/g, '[phone]'],
  [/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}\b/g, '[token]'],
];
export const scrubText = (s) => { let o = String(s); PII.forEach(([re, r]) => { o = o.replace(re, r); }); return o; };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the stand-in for a personal word, by what it names (literal keys: the board's words are checked)
const STAND = {
  person: (n) => T('sh_w_person', { n }),
  place: (n) => T('sh_w_place', { n }),
  phone: (n) => T('sh_w_phone', { n }),
};
// what a row of the swaps list is, in a word
export function swapKind(kind) {
  return ({
    person: () => T('sh_k_person'), place: () => T('sh_k_place'), phone: () => T('sh_k_phone'), entity: () => T('sh_k_entity'),
    own: () => T('sh_k_own'), notify: () => T('sh_k_notify'), device: () => T('sh_k_device'), area: () => T('sh_k_area'),
    floor: () => T('sh_k_floor'), label: () => T('sh_k_label'),
  }[kind] || (() => kind))();
}
// a row's own stand-in, as the person typed it, if it can be one: an id stays an id of the same kind
export function swapOk(kind, from, to) {
  const t = String(to == null ? '' : to).trim();
  if (!t) return false;
  if (kind === 'entity' || kind === 'own' || kind === 'notify') return WHOLE_ID.test(t) && t.split('.')[0] === from.split('.')[0];
  if (kind === 'device' || kind === 'area' || kind === 'floor' || kind === 'label') return /^[A-Za-z0-9_-]+$/.test(t);
  return !/[\n\r]/.test(t);
}

/* ---------- sharing ----------
   pkg: { name, automations: [{ entity_id, cfg }], scripts: [{ entity_id, cfg }], scenes: [{ entity_id, cfg }],
          helpers: [{ entity_id, dom, cfg }],
          templates: [{ entity_id, dom, name, state, availability, icon, attributes, unit_of_measurement, device_class, state_class }],
          left: [{ entity_id, why }], notes: [text],
          home: { entities: [{ entity_id, name, device_class }], devices: [{ id, name, phone }], areas: [{ id, name }],
                  floors: [{ id, name }], labels: [{ id, name }], people: [name], places: [name] } }
   opts: { anonymize (default true), swaps: { from (or 'word:<text>'): to } (the person's own, kept only if swapOk) }
   gives: { yaml, filename, stats, swaps: [{ kind, from, to, auto, why, hint }], uses, left, notes, bad: [from] } */
export function exportPackage(pkg, opts = {}) {
  const anon = opts.anonymize !== false, mine = opts.swaps || {}, H = pkg.home || {};
  const autos = (pkg.automations || []).filter((x) => x && x.cfg), scripts = (pkg.scripts || []).filter((x) => x && x.cfg);
  const scenes = (pkg.scenes || []).filter((x) => x && x.cfg);
  const helpers = (pkg.helpers || []).filter((x) => x && x.dom && x.cfg), tpls = (pkg.templates || []).filter((x) => x && x.state);
  const made = [...autos, ...scripts, ...scenes, ...helpers, ...tpls];
  const own = new Set(made.map((x) => x.entity_id).filter(Boolean));
  const ents = new Map((H.entities || []).map((e) => [e.entity_id, e]));
  const domains = new Set([...ENTITY_DOMAINS, ...[...ents.keys()].map((k) => k.split('.')[0])]);

  // the pieces as Home Assistant keeps them, before any swap
  const tplCfg = (t) => Object.fromEntries(Object.entries({ name: t.name || t.entity_id, default_entity_id: t.entity_id, state: t.state,
    availability: t.availability, icon: t.icon, attributes: t.attributes, unit_of_measurement: t.unit_of_measurement,
    device_class: t.device_class, state_class: t.state_class }).filter(([, v]) => v != null && v !== ''));
  const cfgs = [...autos, ...scripts, ...scenes, ...helpers].map((x) => x.cfg).concat(tpls.map(tplCfg));
  const refs = { ents: new Set(), devices: new Set(), areas: new Set(), floors: new Set(), labels: new Set(), notify: new Set() };
  cfgs.forEach((c) => pkgRefs(c, domains, null, refs));
  const uses = [...refs.ents].filter((k) => !own.has(k)).sort();
  const hintOf = (id) => {
    const e = ents.get(id), dom = id.split('.')[0], dc = e && e.device_class;
    return dc ? T('sh_hint_dc', { dom: dom.replace(/_/g, ' '), dc: String(dc).replace(/_/g, ' ') }) : dom.replace(/_/g, ' ');
  };

  // the personal words: people (whole names and each part), places, phones; longest first, so "Ann Lee" before "Ann"
  const words = new Map(), count = {};
  if (anon) {
    const learn = (text, kind, stand) => { const t = String(text || '').trim(); if (t.length >= 2 && !words.has(t.toLowerCase())) words.set(t.toLowerCase(), { text: t, kind, stand }); };
    const named = (list, kind) => (list || []).forEach((nm) => {
      const t = String(nm || '').trim();
      if (t.length < 2 || words.has(t.toLowerCase()) || (kind === 'place' && /^home$/i.test(t))) return;
      count[kind] = (count[kind] || 0) + 1;
      const stand = STAND[kind](count[kind]);
      learn(t, kind, stand);
      if (kind === 'person') t.split(/\s+/).filter((p) => p.length >= 3).forEach((p) => learn(p, kind, stand));
    });
    named(H.people, 'person');
    named(H.places, 'place');
    named((H.devices || []).filter((d) => d.phone).map((d) => d.name), 'phone');
  }
  const wordList = [...words.values()].sort((a, b) => b.text.length - a.text.length);
  const wordTo = (w) => (mine['word:' + w.text] !== undefined && swapOk('word', w.text, mine['word:' + w.text]) ? String(mine['word:' + w.text]).trim() : w.stand);
  const wordRe = wordList.length ? new RegExp(`(?<![\\w])(?:${wordList.map((w) => escRe(w.text)).join('|')})(?![\\w])`, 'gi') : null;
  const usedWords = new Set();
  const words_ = (s) => (wordRe ? String(s).replace(wordRe, (m) => { const w = words.get(m.toLowerCase()); if (!w) return m; usedWords.add(w.text.toLowerCase()); return wordTo(w); }) : String(s));
  // an id holds a personal word when a word's slug is one of its parts ("tom" in sensor.toms_phone_battery)
  const slugs = wordList.map((w) => ({ w, s: slugify(w.text) })).filter((x) => x.s);
  const swapSlug = (obj) => {
    let toks = String(obj).split('_'), kind = '';
    slugs.forEach(({ w, s }) => {
      const want = s.split('_'), out = [];
      for (let i = 0; i < toks.length;) {
        const hit = want.every((t, j) => toks[i + j] === t || (j === want.length - 1 && toks[i + j] === t + 's'));
        if (!hit) { out.push(toks[i]); i++; continue; }
        kind = kind || w.kind; usedWords.add(w.text.toLowerCase());
        // what replaced a word is never looked at again (a stand-in may hold the word: "person" in person_1)
        out.push({ put: slugify(wordTo(w)) });
        i += want.length;
      }
      toks = out;
    });
    return kind ? { obj: toks.map((t) => (typeof t === 'string' ? t : t.put)).join('_').replace(/_+/g, '_').replace(/^_|_$/g, ''), kind } : null;
  };

  // every name and id from the home the file holds, each with what it becomes
  const swaps = [], idMap = new Map(), taken = new Set(), bad = [];
  const row = (kind, from, auto, why, hint) => {
    let to = auto;
    if (mine[from] !== undefined && String(mine[from]).trim() !== '') {
      if (swapOk(kind, from, mine[from])) to = String(mine[from]).trim(); else bad.push(from);
    }
    if (kind === 'entity' || kind === 'own' || kind === 'notify') {
      const base = to;
      for (let n = 2; taken.has(to) && to !== from; n++) to = `${base}_${n}`;
      taken.add(to);
    }
    swaps.push({ kind, from, to, auto, why: why || '', hint: hint || '' });
    idMap.set(from, to);
    return to;
  };
  const perDom = {};
  const nth = (dom, word) => { perDom[dom] = (perDom[dom] || 0) + 1; return `${dom}.${word}_${perDom[dom]}`; };
  // an id as it goes in the file, and why it changed ('' when it didn't)
  const idFor = (id) => {
    const dom = id.split('.')[0], obj = id.slice(dom.length + 1), sw = anon ? swapSlug(obj) : null;
    // people, their phones and places name someone wherever they're written
    if (anon && dom === 'person') return [sw ? `person.${sw.obj}` : nth('person', 'person'), 'person'];
    if (anon && dom === 'device_tracker') return [sw ? `device_tracker.${sw.obj}` : nth('device_tracker', 'phone'), 'phone'];
    if (anon && dom === 'zone' && obj !== 'home') return [sw ? `zone.${sw.obj}` : nth('zone', 'place'), 'place'];
    if (anon && dom === 'notify' && obj.startsWith('mobile_app_')) { const rest = swapSlug(obj.slice(11)); return [rest ? `notify.mobile_app_${rest.obj}` : nth('notify', 'mobile_app_phone'), 'phone']; }
    return sw ? [`${dom}.${sw.obj}`, sw.kind] : [id, ''];
  };
  made.forEach((x) => { if (x.entity_id) { const [to, why] = idFor(x.entity_id); if (to !== x.entity_id || mine[x.entity_id] !== undefined) row('own', x.entity_id, to, why, ''); else taken.add(to); } });
  uses.forEach((id) => { const [to, why] = idFor(id); row('entity', id, to, why, hintOf(id)); });
  [...refs.notify].sort().forEach((svc) => { const [to, why] = idFor(svc); row('notify', svc, to, why, T('sh_hint_notify')); });
  // a device's id is its own, and means nothing in another home: always a stand-in (its name says which it is)
  const devName = new Map((H.devices || []).map((d) => [d.id, d.name]));
  [...refs.devices].sort().forEach((d, i) => row('device', d, anon ? `device_${i + 1}` : d, anon ? 'device' : '', words_(devName.get(d) || '')));
  [['areas', 'area', H.areas], ['floors', 'floor', H.floors], ['labels', 'label', H.labels]].forEach(([set, kind, list]) => {
    const nm = new Map((list || []).map((a) => [a.id, a.name]));
    [...refs[set]].sort().forEach((id) => { const sw = anon ? swapSlug(id) : null; row(kind, id, sw ? sw.obj : id, sw ? sw.kind : '', words_(nm.get(id) || '')); });
  });

  // a value as it goes in the file
  const clean = (v, key) => {
    if (Array.isArray(v)) return v.map((x) => clean(x, key));
    if (v && typeof v === 'object') {
      const keys = key === 'entities' || key === 'metadata';
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [keys && idMap.has(k) ? idMap.get(k) : k, clean(x, keys ? null : k)]));
    }
    if (typeof v !== 'string' || AS_WRITTEN.has(key)) return v;
    if (idMap.has(v)) return idMap.get(v);
    if (!anon) return swapIds(v, idMap, key);
    return scrubText(words_(swapIds(v, idMap, key)));
  };

  const doc = {}, stats = { automations: autos.length, scripts: scripts.length, scenes: scenes.length, helpers: helpers.length, templates: tpls.length };
  const keyOf = (x, dom) => (idMap.get(x.entity_id) || x.entity_id || `${dom}.${dom}`).split('.')[1];
  if (autos.length) doc.automation = autos.map((a) => { const c = clean(a.cfg); delete c.use_blueprint; return c; });
  if (scripts.length) { doc.script = {}; scripts.forEach((s) => { const c = clean(s.cfg); delete c.use_blueprint; doc.script[keyOf(s, 'script')] = c; }); }
  if (scenes.length) doc.scene = scenes.map((s) => clean(s.cfg));
  helpers.forEach((h) => {
    const c = clean(h.cfg);
    delete c.id;
    doc[h.dom] = doc[h.dom] || {};
    doc[h.dom][keyOf(h, h.dom)] = Object.keys(c).length ? c : null;
  });
  if (tpls.length) {
    const blk = {};
    tpls.forEach((t) => { const dom = t.dom === 'binary_sensor' ? 'binary_sensor' : 'sensor'; (blk[dom] = blk[dom] || []).push(clean(tplCfg(t))); });
    doc.template = [blk];
  }

  // what the file says about itself
  const title = anon ? scrubText(words_(pkg.name)) : pkg.name;
  const slug = slugify(title) || 'shared_function';
  const useRows = uses.map((id) => ({ id: idMap.get(id) || id, hint: hintOf(id) }));
  const notifyRows = [...refs.notify].sort().map((s) => idMap.get(s) || s);
  const devRows = [...refs.devices].sort().map((d) => idMap.get(d) || d);
  const left = (pkg.left || []).map((x) => ({ entity_id: idMap.get(x.entity_id) || (anon ? idFor(x.entity_id)[0] : x.entity_id), why: x.why }));
  const notes = (pkg.notes || []).map((n) => (anon ? scrubText(words_(n)) : n));
  const meta = { v: 1, name: title, made: VERSION, uses: useRows, notify: notifyRows, devices: devRows,
    areas: [...refs.areas].sort().map((a) => idMap.get(a) || a), left: left.map((x) => x.entity_id),
    // what it makes, by the id each has in the file: an automation's or a scene's comes from its name, which may say otherwise
    own: [...autos.map((a) => ['automation', a]), ...scenes.map((s) => ['scene', s])]
      .filter(([, x]) => x.entity_id).map(([k, x]) => ({ kind: k, id: idMap.get(x.entity_id) || x.entity_id })) };
  const head = [`# ${T('sh_f_title', { name: title })}`, `# ${T('sh_f_made', { v: VERSION })}`, `# ${T('sh_f_how', { file: slug })}`];
  if (useRows.length || notifyRows.length) {
    head.push('#', `# ${T('sh_f_uses')}`);
    useRows.forEach((u) => head.push(`#   ${u.id}  (${u.hint})`));
    notifyRows.forEach((n) => head.push(`#   ${n}  (${T('sh_hint_notify')})`));
  }
  if (devRows.length) head.push('#', `# ${T('sh_f_devices', { list: devRows.join(', ') })}`);
  if (left.length) {
    head.push('#', `# ${T('sh_f_left')}`);
    left.forEach((x) => head.push(`#   ${x.entity_id}: ${x.why}`));
  }
  notes.forEach((n) => head.push('#', `# ${n}`));
  if (anon) head.push('#', `# ${T('sh_f_check')}`);
  head.push(`# functions-board: ${JSON.stringify(meta)}`, '');
  const body = Object.keys(doc).length ? toYaml(doc) : `# ${T('sh_f_empty')}`;

  const wordRows = wordList.filter((w) => usedWords.has(w.text.toLowerCase()))
    .map((w) => ({ kind: 'word', from: w.text, to: wordTo(w), auto: w.stand, why: w.kind, hint: swapKind(w.kind) }));
  Object.keys(mine).filter((k) => k.startsWith('word:') && String(mine[k]).trim() !== '' && !swapOk('word', k.slice(5), mine[k])).forEach((k) => bad.push(k));
  return { yaml: head.join('\n') + body + '\n', filename: `${slug}.yaml`, stats, swaps: swaps.concat(wordRows), uses: useRows, left, notes, devices: devRows, notify: notifyRows, bad };
}

/* ---------- importing ----------
   data: the package as Home Assistant parsed it; text: the file as written (for its functions-board line)
   gives: { name, items: [{ kind, dom, key, id, name, cfg, needs }], uses: [{ id, dom, hint }], devices, areas, floors,
            labels, notify, skipped: [{ what, why }] } */
export function readPackage(data, text) {
  const out = { name: '', items: [], uses: [], devices: [], areas: [], floors: [], labels: [], notify: [], skipped: [] };
  let meta = null;
  const line = String(text || '').split('\n').find((l) => /^#\s*functions-board:\s*\{/.test(l));
  if (line) { try { meta = JSON.parse(line.replace(/^#\s*functions-board:\s*/, '')); } catch (e) { meta = null; } }
  if (meta && typeof meta.name === 'string') out.name = meta.name.trim();
  if (!data || typeof data !== 'object' || Array.isArray(data)) { out.skipped.push({ what: T('sh_i_file'), why: T('sh_i_not_pkg') }); return out; }
  const hints = new Map(((meta && meta.uses) || []).filter((u) => u && u.id).map((u) => [u.id, String(u.hint || '')]));
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
  const list = (val) => (Array.isArray(val) ? val : obj(val) ? [val] : []);
  Object.entries(data).forEach(([top, val]) => {
    // Home Assistant reads "automation old:" and "automation 2:" as more automations (its config's labelled keys)
    const dom = top.split(' ')[0];
    if (dom === 'automation') {
      list(val).forEach((c, i) => {
        if (!obj(c)) return;
        const nm = String(c.alias || c.id || T('sh_i_auto_n', { n: i + 1 }));
        const bp = obj(c.use_blueprint) && c.use_blueprint.path ? String(c.use_blueprint.path) : null;
        out.items.push({ kind: 'automation', dom, key: null, id: `automation.${slugify(nm) || 'automation_' + (i + 1)}`, name: nm, cfg: c, needs: bp });
      });
    } else if (dom === 'script') {
      Object.entries(obj(val) || {}).forEach(([k, c]) => {
        if (!obj(c) || !/^[a-z0-9_]+$/.test(k)) { out.skipped.push({ what: `script.${k}`, why: T('sh_i_bad') }); return; }
        const bp = obj(c.use_blueprint) && c.use_blueprint.path ? String(c.use_blueprint.path) : null;
        out.items.push({ kind: 'script', dom, key: k, id: `script.${k}`, name: String(c.alias || k), cfg: c, needs: bp });
      });
    } else if (dom === 'scene') {
      list(val).forEach((c, i) => {
        if (!obj(c) || !obj(c.entities)) { out.skipped.push({ what: T('sh_i_scene_n', { n: i + 1 }), why: T('sh_i_bad') }); return; }
        const nm = String(c.name || c.id || T('sh_i_scene_n', { n: i + 1 }));
        out.items.push({ kind: 'scene', dom, key: null, id: `scene.${slugify(nm) || 'scene_' + (i + 1)}`, name: nm, cfg: c, needs: null });
      });
    } else if (PKG_HELPERS.includes(dom)) {
      Object.entries(obj(val) || {}).forEach(([k, c]) => {
        if ((c !== null && !obj(c)) || !/^[a-z0-9_]+$/.test(k)) { out.skipped.push({ what: `${dom}.${k}`, why: T('sh_i_bad') }); return; }
        out.items.push({ kind: 'helper', dom, key: k, id: `${dom}.${k}`, name: String((c && c.name) || k.replace(/_/g, ' ')), cfg: c || {}, needs: null });
      });
    } else if (dom === 'template') {
      list(val).forEach((blk) => {
        if (!obj(blk)) return;
        if (blk.trigger || blk.triggers) { out.skipped.push({ what: T('sh_i_tpl_trig'), why: T('sh_i_tpl_trig_why') }); return; }
        Object.entries(blk).forEach(([tdom, tl]) => {
          if (tdom !== 'sensor' && tdom !== 'binary_sensor') { out.skipped.push({ what: T('sh_i_tpl_what', { kind: tdom }), why: T('sh_i_tpl_kind') }); return; }
          list(tl).forEach((c) => {
            if (!obj(c) || typeof c.state !== 'string') { out.skipped.push({ what: T('sh_i_tpl_what', { kind: tdom }), why: T('sh_i_bad') }); return; }
            const nm = String(c.name || `${tdom} ${out.items.length + 1}`);
            const want = typeof c.default_entity_id === 'string' && WHOLE_ID.test(c.default_entity_id) && c.default_entity_id.startsWith(tdom + '.') ? c.default_entity_id : `${tdom}.${slugify(nm)}`;
            out.items.push({ kind: 'template', dom: tdom, key: null, id: want, name: nm, cfg: c, needs: null });
          });
        });
      });
    } else {
      out.skipped.push({ what: top, why: T('sh_i_domain') });
    }
  });
  // the ids the file gives what it makes, in order (an automation's or a scene's name may not say it)
  const ownMeta = ((meta && meta.own) || []).filter((o) => o && typeof o.id === 'string' && WHOLE_ID.test(o.id));
  ['automation', 'scene'].forEach((kind) => {
    const ids = ownMeta.filter((o) => o.kind === kind).map((o) => o.id), its = out.items.filter((x) => x.kind === kind);
    if (ids.length === its.length) its.forEach((x, i) => { if (ids[i].startsWith(x.dom + '.')) x.id = ids[i]; });
  });
  const own = new Set(out.items.map((x) => x.id));
  const refs = pkgRefs(out.items.map((x) => x.cfg), null, null);
  out.uses = [...refs.ents].filter((k) => !own.has(k)).sort().map((id) => ({ id, dom: id.split('.')[0], hint: hints.get(id) || '' }));
  ['devices', 'areas', 'floors', 'labels', 'notify'].forEach((k) => { out[k] = [...refs[k]].sort(); });
  if (!out.name) out.name = T('sh_i_default_name');
  return out;
}

// a package's item ready to make in a home: what it uses swapped for the home's own, what it makes for the ids they got
export function placeItem(item, map) {
  const m = map instanceof Map ? map : new Map(Object.entries(map || {}));
  return swapIds(JSON.parse(JSON.stringify(item.cfg)), m, null);
}

// the home's entities that could stand in for one a package uses: of its kind, those with the device class its hint
// names first, then by id
export function pkgCandidates(use, states) {
  const want = String(use.hint || '').toLowerCase();
  const dcOf = (st) => String((st && st.attributes && st.attributes.device_class) || '').replace(/_/g, ' ');
  return Object.entries(states || {}).filter(([k]) => k.split('.')[0] === use.dom)
    .map(([k, st]) => [k, dcOf(st) && want.includes(dcOf(st)) ? 0 : 1])
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}
