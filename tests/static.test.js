// Static checks on the board's ES modules. Run: node --test tests/static.test.js
// 1. A class the code switches on at runtime must not also be the start of a top-level style rule:
//    v0.3.0 put "run" on running boxes, which also styled rows of the Runs list (grid, full width, no background).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FRONT = path.join(ROOT, 'custom_components', 'functions_board', 'frontend');
const readFront = (rel) => fs.readFileSync(path.join(FRONT, rel), 'utf8');

function walkJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(p));
    else if (ent.name.endsWith('.js')) out.push({ rel: path.relative(FRONT, p).replace(/\\/g, '/'), text: fs.readFileSync(p, 'utf8') });
  }
  return out;
}

const allFiles = walkJs(FRONT);
const mainFiles = allFiles.filter((f) => f.rel !== 'card-loader.js');
const entrySrc = readFront('functions-board.js');
const i18nSrc = readFront('lib/i18n.js');
const stylesSrc = readFront('lib/styles.js');
const coreSrc = readFront('board-core.js');
const uiFiles = allFiles.filter((f) => f.rel.startsWith('ui/') && f.rel !== 'ui/mix.js');
const src = mainFiles.map((f) => f.text).join('\n');
const boardFiles = [{ rel: 'board-core.js', part: 'core', text: coreSrc }, ...uiFiles.map((f) => ({ rel: f.rel, part: f.rel.slice(3).split('/')[0].replace(/\.js$/, ''), text: f.text }))]; // (a part's files: ui/<part>.js, and what it joins from ui/<part>/)
const cls = boardFiles.map((f) => f.text).join('\n');
const { check } = require('./lib/check');

const s0 = stylesSrc.indexOf('export const STYLE = `');
const css = stylesSrc.slice(s0 + 'export const STYLE = `'.length, stylesSrc.indexOf('`;', s0)).replace(/\/\*[\s\S]*?\*\//g, '');

const toggled = new Set();
for (const m of src.matchAll(/classList\.(?:toggle|add|remove)\(\s*'([\w-]+)'/g)) toggled.add(m[1]);
for (const m of src.matchAll(/\[((?:\s*'[\w-]+'\s*,?)+)\]\.forEach\(\((\w+)\)\s*=>\s*[\w.$]+\.classList\.toggle\(\2/g)) {
  for (const n of m[1].matchAll(/'([\w-]+)'/g)) toggled.add(n[1]);
}
check('found the runtime classes', toggled.size >= 15, [...toggled]);

// every selector of every rule, at-rule headers skipped
const selectors = [];
for (const m of css.matchAll(/([^{}]+)\{/g)) {
  const head = m[1].trim();
  if (!head || head.startsWith('@') || /^\d+%$|^(from|to)$/.test(head)) continue;
  head.split(',').forEach((x) => selectors.push(x.trim()));
}
check('found the style rules', selectors.length > 200, selectors.length);

const clashes = [];
for (const c of toggled) {
  const re = new RegExp('^\\.' + c.replace(/-/g, '\\-') + '(?![\\w-])');
  selectors.filter((sel) => re.test(sel)).forEach((sel) => clashes.push(c + ' -> ' + sel));
}
check('no runtime class is also an unscoped top-level rule', clashes.length === 0, clashes);

// 2. one version number everywhere (6.2)
const ver = (i18nSrc.match(/export const VERSION = '([^']+)'/) || [])[1];
const head = (entrySrc.match(/Functions board v([0-9][^ ]*) /) || [])[1];
const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'custom_components', 'functions_board', 'manifest.json'), 'utf8')).version;
check('board VERSION, header and manifest agree', ver && ver === head && ver === man, { ver, head, man });
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const rv = [...readme.matchAll(/(?:\?v=|\(v)([0-9][0-9A-Za-z.-]*)/g)].map((m) => m[1]);
check('README names the same version', rv.length > 0 && rv.every((x) => x === ver), rv);

// 3. the board's words (4.9): every T('id') and P('id') has an English text, every text is used, and the
//    placeholders a call fills are the ones its text has
const t0 = i18nSrc.indexOf('export const STR = {'), t1 = i18nSrc.indexOf('\n};', t0);
const STR = new Function('return ' + i18nSrc.slice(t0 + 'export const STR = '.length, t1 + 3))();
const EN = STR.en || {};
check('found the English table', Object.keys(EN).length > 500, Object.keys(EN).length);
// a key written twice keeps only its last text, silently: each key once
const keyLines = i18nSrc.slice(t0, t1).match(/^    [A-Za-z0-9_]+(?=: )/gm) || [], seenKeys = new Set(), twice = [];
keyLines.forEach((k) => { k = k.trim(); if (seenKeys.has(k)) twice.push(k); seenKeys.add(k); });
check('each text key is written once', keyLines.length > 500 && twice.length === 0, twice.length ? twice : keyLines.length);
// the source of the balanced {...} or (...) at i, with strings, templates and comments skipped
function skipQuote(s, j, q) { for (j++; j < s.length; j++) { if (s[j] === '\\') { j++; continue; } if (s[j] === q) return j; } return j; }
function skipTemplate(s, j) {
  for (j++; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '`') return j;
    if (s[j] === '$' && s[j + 1] === '{') j += balanced(s, j + 1).length;
  }
  return j;
}
function balanced(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "'" || c === '"') { j = skipQuote(s, j, c); continue; }
    if (c === '`') { j = skipTemplate(s, j); continue; }
    if (c === '/' && s[j + 1] === '/') { j = s.indexOf('\n', j); continue; }
    if (c === '/' && s[j + 1] === '*') { j = s.indexOf('*/', j) + 1; continue; }
    if ('{(['.includes(c)) depth++;
    else if ('})]'.includes(c) && --depth === 0) return s.slice(i, j + 1);
  }
  throw new Error('unbalanced at ' + i);
}
// the keys of an object literal's source: { a, b: x, c: f(y, z) }
function keysOf(obj) {
  const body = obj.slice(1, -1), keys = [];
  let depth = 0, from = 0;
  for (let j = 0; j <= body.length; j++) {
    const c = body[j];
    if (j === body.length || (c === ',' && depth === 0)) { const m = body.slice(from, j).match(/^\s*([A-Za-z_$][\w$]*)\s*(?::|$)/); if (m) keys.push(m[1]); else if (body.slice(from, j).trim()) keys.push('?'); from = j + 1; continue; }
    if (c === "'" || c === '"') { j = skipQuote(body, j, c); continue; }
    if (c === '`') { j = skipTemplate(body, j); continue; }
    if ('{(['.includes(c)) depth++;
    else if ('})]'.includes(c)) depth--;
  }
  return keys;
}
const holes = (text) => [...new Set([...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const calls = [];
for (const f of mainFiles) {
  const s = f.text;
  for (const m of s.matchAll(/\b([TP])\('([a-z0-9_]+)'/g)) {
    if (f.rel === 'lib/i18n.js' && m.index >= t0 && m.index <= t1) continue;
    if (s.slice(s.lastIndexOf('\n', m.index), m.index).includes('//')) continue;
    calls.push({ m, s });
  }
}
check('found the text calls', calls.length > 600, calls.length);
const missing = [], wrongKind = [], badHoles = [], used = new Set();
for (const { m, s } of calls) {
  const [, fn, id] = m, text = EN[id];
  used.add(id);
  if (text === undefined) { missing.push(id); continue; }
  if ((fn === 'T') !== (typeof text === 'string')) { wrongKind.push(fn + ' ' + id); continue; }
  const after = s.slice(m.index + m[0].length);
  const forms = typeof text === 'string' ? [text] : Object.values(text);
  let given = [];
  const rest = fn === 'T' ? after : after.slice(after.search(/,/) + 1);
  // P('id', n) or P('id', n, { vars }): skip the count to reach the vars
  let vars = null;
  if (fn === 'T') { const v = rest.match(/^,\s*\{/); if (v) vars = balanced(rest, rest.indexOf('{')); }
  else {
    let j = 0, depth = 0;
    for (; j < rest.length; j++) { const c = rest[j]; if (c === "'" || c === '"') { j = skipQuote(rest, j, c); continue; } if (c === '`') { j = skipTemplate(rest, j); continue; } if ('{(['.includes(c)) depth++; else if ('})]'.includes(c)) { if (depth === 0) break; depth--; } else if (c === ',' && depth === 0) break; }
    const tail = rest.slice(j); const v = tail.match(/^,\s*\{/); if (v) vars = balanced(tail, tail.indexOf('{'));
  }
  given = vars ? keysOf(vars) : [];
  const want = forms.map(holes).reduce((a, b) => [...new Set(a.concat(b))], []).filter((h) => !(fn === 'P' && h === 'n')).sort();
  // texts without vars may only be patterns the code fills itself ({a} and {b}, as in the arrow sentences)
  const ok = vars ? JSON.stringify(given.slice().sort()) === JSON.stringify(want) : want.every((h) => h === 'a' || h === 'b');
  if (!ok) badHoles.push({ id, want, given });
}
check('every text call has an English text', missing.length === 0, missing);
check('T is for texts and P for counts', wrongKind.length === 0, wrongKind);
check('each call fills exactly the placeholders its text has', badHoles.length === 0, badHoles.slice(0, 10));
const orphans = Object.keys(EN).filter((id) => !used.has(id));
check('every English text is used', orphans.length === 0, orphans);
const noN = Object.entries(EN).filter(([, v]) => typeof v !== 'string' && !(v.one !== undefined && v.other !== undefined && /\{n\}/.test(v.other)));
check('counts have one and other, and other shows {n}', noN.length === 0, noN.map(([k]) => k));

// the catalog's rule: the board never makes a Supervisor ingress session or writes its cookie
const ingress = (src.match(/ingress\/session|ingress_session/g) || []);
check('no ingress session is made, and no ingress cookie written', ingress.length === 0, ingress);

// 0.9.1 & Phase 3: a method defined twice across board-core.js + ui/*.js: mixParts refuses it, and static checks catch it too
{
  const seen = new Map();
  for (const f of boardFiles) {
    for (const m of f.text.matchAll(/^ {4}(get |set |static |async )?([_a-zA-Z$][\w$]*)\s*\([^)]*\)\s*\{/gm)) {
      const k = (m[1] === 'get ' || m[1] === 'set ' ? m[1] : '') + m[2];
      // (a part's plug() isn't a method of the board: each part has one, and core collects them)
      if (k === 'plug' && f.part !== 'core') continue;
      seen.set(k, (seen.get(k) || 0) + 1);
    }
  }
  check('found the board\'s methods', seen.size > 300, seen.size);
  const twice = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  check('no method of the board is defined twice (the later one would replace the first)', twice.length === 0, twice);
  // 0.10.0: nor is a method hidden by a property of the same name (this._link = … made every _link() call fail)
  const methods = new Set([...seen.keys()].filter((k) => !/^(get|set) /.test(k)));
  const hidden = [...new Set([...cls.matchAll(/this\.([_a-zA-Z$][\w$]*)\s*=(?![=>])/g)].map((m) => m[1]).filter((k) => methods.has(k)))];
  check('no property of the board has a method\'s name (it would hide the method)', hidden.length === 0, hidden);
  // Phase 3: mixParts refuses duplicate method names across parts
  const { mixParts } = require(path.join(FRONT, 'ui', 'mix.js'));
  class Dummy { foo() { return 1; } }
  let dupErr = null;
  try { mixParts(Dummy, [['a', { foo() { return 2; } }]]); } catch (e) { dupErr = e.message; }
  check('mixParts refuses duplicate method names across parts', /foo is defined in both core and a/.test(dupErr || ''), dupErr);
}

// ---------- privacy: the board talks to this Home Assistant and nothing else ----------
// (comments are left out, so a note about a rule doesn't trip it)
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

// A1: no way to reach another computer but Home Assistant's own connection; one fetch, guarded to a path here
// Static relative ES imports (import ... from './...' or '../...') are allowed; dynamic import() is forbidden in main board modules
// (0.37.0) one worker is allowed, written exactly so: the board's own module beside it (lib/layworker.js), for a big
// function's layout and routes. A1b holds it, and everything it loads, to no network API at all.
const WORKER = "new Worker(new URL('./lib/layworker.js', import.meta.url), { type: 'module' })";
const netApis = code.split(WORKER).join('').match(/\bnew\s+(WebSocket|EventSource|Worker|SharedWorker|XMLHttpRequest|Image|Audio)\b|sendBeacon|importScripts|\bimport\s*\(|\bsrc="(?!\$\{esc\(url\)\}")|setAttribute\(\s*'src'|navigator\.share|RTCPeerConnection|WebTransport|import\.meta|new\s+URL\s*\(/g) || [];
check('A1 no network APIs (WebSocket, EventSource, workers but the board\'s own one, XHR, beacons, dynamic import, image or iframe loads)', netApis.length === 0 && code.split(WORKER).length === 2, { netApis, workers: code.split(WORKER).length - 1 });
{
  // what the worker is: its own file and every module that reaches (static relative imports only)
  const LIBDIR = path.join(__dirname, '..', 'custom_components', 'functions_board', 'frontend', 'lib');
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const seen = new Map(), todo = ['layworker.js'];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    const t = strip(fs.readFileSync(path.join(LIBDIR, f), 'utf8'));
    seen.set(f, t);
    for (const m of t.matchAll(/\bfrom\s+['"]\.\/([A-Za-z0-9_/-]+\.js)['"]/g)) todo.push(m[1]);
  }
  const bad = [...seen].flatMap(([f, t]) => (t.match(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|importScripts|\bimport\s*\(|sendBeacon|new\s+Worker|indexedDB|caches\.|BroadcastChannel|navigator\./g) || []).map((x) => f + ': ' + x));
  const w = seen.get('layworker.js');
  check('A1b the board\'s worker and every module it loads use no network API, storage or channel: it is given data and answers data',
    bad.length === 0 && [...seen.keys()].every((f) => !f.includes('/') || f.startsWith('tpl/')) && /self\.onmessage\s*=/.test(w) && (w.match(/postMessage/g) || []).length === 2 && !seen.has('link.js') && !seen.has('writer.js'), { bad, files: [...seen.keys()] });
}
const badImports = [...code.matchAll(/\b(?:import|export)\b[^\n;]*\bfrom\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).filter((p) => !/^\.\.?\/[A-Za-z0-9_./-]+\.js$/.test(p));
check('A1 all ES module imports are local relative .js paths', badImports.length === 0, badImports);
const fetches = code.match(/(?<![\w.])fetch\s*\([^)]*\)/g) || [];
check('A1 exactly one fetch: Node-RED\'s flows, through its page in Home Assistant', fetches.length === 1 && /^fetch\(base \+ 'flows'/.test(fetches[0]), fetches);
check('A1 ... and its address must be a path on this Home Assistant before it\'s used', /if \(!base \|\| !SAME_ORIGIN\.test\(base\)\) return/.test(code) && code.indexOf('SAME_ORIGIN.test(base)') < code.indexOf("fetch(base + 'flows'") && /const SAME_ORIGIN = \/\^\\\/\(\?!\[\\\/\\\\\]\)\/;/.test(code), null);

// A2: one outside address, the project page, only ever a plain link; windows open only pages here
// (0.38.0rc9) lib/blueprints.js is data, the project's blueprint files written into a module whole: the addresses in it
// are the files' own (their source_url, the project's), never fetched by the board. It is held apart: only those, and
// nothing in it but the one list
const BP = 'export const BLUEPRINTS = [';
const bpAt = code.indexOf(BP), bpEnd = bpAt < 0 ? -1 : code.indexOf('\n];\n', bpAt);
const bpText = bpAt < 0 ? '' : code.slice(bpAt, bpEnd + 4);
const bpUrls = bpText.match(/\b(?:https?|wss?|ftp):\/\/[^\s'"`<>)\\]+/g) || [];
check('A2 the blueprints module holds only the project\'s own blueprint addresses, and nothing but its list',
  bpAt >= 0 && bpEnd > bpAt && bpUrls.length > 0 && bpUrls.every((u) => u.startsWith('https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/')) &&
  !/\b(fetch|XMLHttpRequest|WebSocket|import\s*\(|eval)\b/.test(bpText.replace(/"text": "(?:[^"\\]|\\.)*"/g, '').replace(/"description": "(?:[^"\\]|\\.)*"/g, '')), bpUrls.filter((u) => !u.startsWith('https://github.com/ToolAndDieGuy/functions-board/')));
const urls = ((bpAt < 0 ? code : code.slice(0, bpAt) + code.slice(bpEnd + 4)).match(/\b(?:https?|wss?|ftp):\/\/[^\s'"`<>)]+/g) || []);
check('A2 the only outside address is the project page', urls.length === 1 && urls[0] === 'https://github.com/ToolAndDieGuy/functions-board', urls);
const repoUses = code.match(/REPO_URL[^\n]{0,24}/g) || [];
check('A2 ... used only as a plain link, with nothing added to it', repoUses.length >= 2 && repoUses.filter((u) => !/^REPO_URL\s*(=|,|\}|;)/.test(u)).every((u) => /^REPO_URL(\s*\?|\}" target="_blank")/.test(u)), repoUses);
const opens = code.match(/window\.open\(([^,)]+)/g) || [];
check('A2 window.open only opens the board\'s or Home Assistant\'s own pages', opens.length > 0 && opens.every((o) => /window\.open\((this\._dw\.state\.url|location\.pathname \+|'\/config\/helpers\/add\?domain=' \+|'\/config\/blueprint\/dashboard\/import\?blueprint_url=' \+)/.test(o)), opens);
check('A2 ... and the drawer only takes paths here', /_openDrawer\(url, title, opt = \{\}\) \{\s*if \(!SAME_ORIGIN\.test\(String\(url\)\)\) return;/.test(code), null);
// (0.33.0) and the documentation's pages, built from REPO_URL by docUrl() for the version installed
const hrefs = (code.match(/\bhref\s*=\s*["'`]?\$?\{?[^\s>]{0,40}|\.href\s*=\s*[^;]{0,50}/g) || []).filter((h) => !/REPO_URL|URL\.createObjectURL|href="#"|href="\$\{esc\(docUrl\(/.test(h));
check('A2 no other links or downloads but the file the person saves (diagnostics)', hrefs.length === 0, hrefs);
// (0.33.0) docUrl() is the project page and a page of its docs/, nothing else
check('A2 ... the documentation\'s address is the project page\'s docs/ at the version installed', /return `\$\{REPO_URL\}\/blob\/v\$\{VERSION\}\/docs\/\$\{page\}\.md\$\{anchor \? '#' \+ anchor : ''\}`;/.test(code), null);
// every help link names a page of docs/ and, with an anchor, a heading on it (GitHub's slug of it)
{
  const slug = (h) => h.trim().toLowerCase().replace(/[`*_]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
  const docsDir = path.join(__dirname, '..', 'docs');
  const wheres = [...code.matchAll(/(?:helpBtn\(|(?<!\w)help: |docUrl\()'([^']+)'/g)].map((m) => m[1]);
  const bad = [...new Set(wheres)].filter((w) => {
    const [page, anchor] = w.split('#'), f = path.join(docsDir, page + '.md');
    if (!fs.existsSync(f)) return true;
    if (!anchor) return false;
    const heads = fs.readFileSync(f, 'utf8').split('\n').filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, '')));
    return !heads.includes(anchor);
  });
  check('docs: every help link names a page of docs/ and a heading on it', wheres.length > 30 && bad.length === 0, bad);
  // and every link between the pages (and from the README) reaches a page and a heading on it
  const files = ['README.md', ...fs.readdirSync(docsDir).filter((f) => f.endsWith('.md')).map((f) => 'docs/' + f)];
  const root = path.join(__dirname, '..'), headsOf = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, '')));
  const broken = [];
  files.forEach((f) => {
    const t = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of t.matchAll(/\]\(([^)\s]+)\)/g)) {
      const u = m[1];
      if (/^(https?:|mailto:)/.test(u)) continue;
      const [p, a] = u.split('#'), target = p ? path.join(root, path.dirname(f), p) : path.join(root, f);
      if (!fs.existsSync(target)) { broken.push(`${f} -> ${u}`); continue; }
      if (a && target.endsWith('.md') && !headsOf(target).includes(a)) broken.push(`${f} -> ${u}`);
    }
  });
  check('docs: every link between the pages, and from the README, reaches a page and a heading on it', files.length > 20 && broken.length === 0, broken);
}

// A3: nothing loaded from elsewhere
const assets = code.match(/url\(\s*['"]?(?:https?:)?\/\/|@import|<link\b|<script\b|<img\b[^>]*src=|font-face/g) || [];
check('A3 no outside fonts, images, styles or scripts', assets.length === 0, assets);

// A4: the messages it sends Home Assistant are on a list; the ones that act are pinned to their places
const WS_OK = new Set(('automation/config blueprint/list blueprint/substitute config/area_registry/list config/area_registry/update config/auth/list '
  + 'search/related config/category_registry/create config/category_registry/delete config/category_registry/list config/device_registry/list '
  + 'config/device_registry/update config/entity_registry/get config/entity_registry/list config/entity_registry/update '
  + 'config/floor_registry/list config/label_registry/create config/label_registry/delete config/label_registry/list '
  + 'config/label_registry/update config_entries/get device_automation/trigger/capabilities device_automation/trigger/list extract_from_target fire_event frontend/get_translations frontend/get_user_data '
  + 'frontend/set_user_data functions_board/checks functions_board/diagnostics functions_board/get functions_board/nodered functions_board/nodered_keep '
  + 'functions_board/set functions_board/change functions_board/check_results functions_board/fn_merge_plan functions_board/fn_merge_check functions_board/sources functions_board/subscribe '
  + 'functions_board/kept functions_board/kept_get functions_board/kept_drop functions_board/fn_onoff_check functions_board/pause_state functions_board/parked functions_board/yaml_copy functions_board/version_check functions_board/version_delete functions_board/version_edit functions_board/version_get functions_board/version_now functions_board/version_overwrite functions_board/version_plan functions_board/version_save functions_board/version_settings '
  + 'functions_board/item_delete functions_board/log_remake functions_board/snapshot_apply functions_board/snapshot_check functions_board/snapshot_current functions_board/snapshot_delete functions_board/snapshot_get functions_board/snapshot_plan functions_board/snapshot_settings functions_board/snapshot_take functions_board/snapshots functions_board/template_env functions_board/template_watch functions_board/aside functions_board/undeployed functions_board/undeployed_set functions_board/helper_with functions_board/past_events functions_board/early functions_board/activity functions_board/log functions_board/log_change functions_board/log_checks functions_board/log_keep functions_board/set_aside functions_board/template_watch_marks functions_board/template_parse functions_board/bench functions_board/versions functions_board/zwave_values history/history_during_period logbook/event_stream lovelace/config lovelace/dashboards/list logbook/get_action_calls logbook/get_events manifest/list mqtt/device/debug_info mqtt/subscribe render_template '
  + 'script/config subscribe_events subscribe_trigger supervisor/api template/start_preview test_condition trace/get trace/list validate_config').split(' '));
// Home Assistant's websocket commands without a slash, so a new one is noticed even though it looks like a word
const WS_PLAIN = /^(render_template|subscribe_trigger|fire_event|call_service|test_condition|validate_config|extract_from_target|execute_script|subscribe_events|get_states|get_config|get_services|get_panels|subscribe_entities|ping)$/;
const types = [...code.matchAll(/(?<![\w])type:\s*'([^']+)'/g)].map((m) => m[1]).filter((t) => t.includes('/') && !/^(application|text|image)\//.test(t) || WS_PLAIN.test(t));
const unlisted = [...new Set(types)].filter((t) => !WS_OK.has(t));
check('A4 every message the board sends Home Assistant is on the list', unlisted.length === 0, unlisted);
// (0.10.0: the board calls services through its link, this._svc(); Home Assistant's callService is reached in one
// place, the link's wiring, which passes on what it's given)
const svcCalls = code.match(/this\._w\.service\(\s*[^,]+/g) || [];
const hassSvc = code.match(/callService\([^)]*\)/g) || [];
// (0.17.0: and reloading templates, when the person asks Template Studio to find a helper they pasted as YAML)
check('A4 services: pausing automations, a logbook note, reloading templates, a setting\'s value (0.32.0), and the person\'s own test steps only', svcCalls.length > 0 && svcCalls.every((c) => /_w\.service\(\s*('automation'|'logbook'|'template'|'input_number'|'input_datetime'|svc\.slice\(0)/.test(c)) && hassSvc.length === 1 && /service: \(domain, service, data, target\) => this\._hass\.callService\(domain, service, data, target\)/.test(code), { svcCalls, hassSvc });
// (0.32.0) a setting's helper: given its value, and nothing else (0.37.1b6: by the Recorder's setValue, so it is in an
// undo step; the board's own code gives a helper no value)
const setSvc = code.match(/this\.w\.service\('input_(number|datetime)', '[a-z_]+'/g) || [];
check('A4 ... a setting\'s helper is only given its value (input_number.set_value, input_datetime.set_datetime), by the Recorder', setSvc.length === 2 && setSvc.includes("this.w.service('input_number', 'set_value'") && setSvc.includes("this.w.service('input_datetime', 'set_datetime'") && !/this\._w\.service\('input_/.test(code), setSvc);
const testCall = code.match(/const call = \(svc, data, target\) => \{[^\n]*_w\.service\(svc\.slice\(0, i\)/g) || [];
const toolsCode = readFront('ui/tools.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
check('A4 ... a test step\'s service is called in one place: running the person\'s test', testCall.length === 1 && toolsCode.indexOf(testCall[0]) > toolsCode.indexOf('async _execTest(t) {') && toolsCode.indexOf(testCall[0]) - toolsCode.indexOf('async _execTest(t) {') < 200, null);
// (0.22.0: through the write gateway, whose fireEvent is the only place the message is written)
const fires = code.match(/this\._w\.fireEvent\(/g) || [];
check('A4 events are fired only by the person\'s test steps', fires.length === 1 && /case 'event': return this\._w\.fireEvent\(/.test(code) && (readFront('lib/writer.js').match(/type: 'fire_event'/g) || []).length === 1, fires.length);
const sup = [...code.matchAll(/type: 'supervisor\/api'[^\n]{0,120}/g)].map((m) => m[0]);
check('A4 the Supervisor is only asked (method get), never told', sup.length > 0 && sup.every((x) => /method: 'get'/.test(x)), sup);
const pubs = code.match(/[^\n]{0,40}'mqtt\.publish'[^\n]{0,20}/g) || [];
// 0.11.3: a second mention, the wiring reading a publish's topic from a config (analyze()) to draw the arrow to it
check('A4 MQTT: the board listens; a message is published only by the person\'s own MQTT test step (and the wiring only reads one)', !/mqtt\/publish|(callService|_svc)\(\s*'mqtt'/.test(code) && pubs.length === 2 && pubs.some((p) => /case 'mqtt': return call\('mqtt\.publish'/.test(p))
  && pubs.some((p) => /^ *if \(svc === 'mqtt\.publish' && typeof data\.topi$/.test(p)), pubs);

// 0.10.0: every wait the board sets goes through its clock (class Clock), so a board taken off the page stops them
// all: no timer, interval or animation frame of its own in the board's class or UI parts
{
  const raw = [];
  for (const f of boardFiles) {
    for (const m of f.text.matchAll(/\b(setTimeout|setInterval|requestAnimationFrame|clearTimeout|clearInterval|cancelAnimationFrame)\s*\(/g)) {
      raw.push(`${f.rel}:${f.text.slice(0, m.index).split('\n').length} ${m[1]}`);
    }
  }
  check('the board sets no timer of its own: every wait goes through this._clock', raw.length === 0, raw);
}

// 0.10.0: every call to Home Assistant goes through the link (class Link), and no failure is dropped without a reason
{
  const dropped = [], opt = [], quiet = [], direct = [], outside = [], empty = [];
  const wire = coreSrc.indexOf('this._ha = new Link({'), wireEnd = coreSrc.indexOf('}, { clock: this._clock', wire);
  for (const f of boardFiles) {
    const t = f.text;
    const at = (i) => `${f.rel}:${t.slice(0, i).split('\n').length}`;
    for (const m of t.matchAll(/\.catch\(\(\)\s*=>/g)) dropped.push(at(m.index));
    for (const m of t.matchAll(/optional:\s*('(?:[^'\\]|\\.)*'|[^,}]+)/g)) {
      const v = m[1].trim();
      if (!/^'(?:[^'\\]|\\.){12,}'$/.test(v)) opt.push(v);
    }
    for (const m of t.matchAll(/this\._ha\.quiet\(/g)) {
      const line = t.slice(m.index, m.index + 400).split('\n')[0];
      if (!/^this\._ha\.quiet\([\s\S]*?,\s*'[^']{12,}'/.test(line)) quiet.push(line.slice(0, 120));
    }
    for (const m of t.matchAll(/this\._hass\.(callWS|callApi|callService|connection)\b/g)) {
      direct.push(m[1] + ' at ' + at(m.index));
      if (f.rel !== 'board-core.js' || wire < 0 || m.index < wire || m.index > wireEnd) outside.push(m[1] + ' at ' + at(m.index));
    }
    for (const m of t.matchAll(/catch \((e|err|x)\) \{\s*\}/g)) empty.push(at(m.index));
  }
  check('the board drops no error without a reason: no .catch(() => …) in its class', dropped.length === 0, dropped);
  check('every optional call gives its reason, in words (a string of 12 characters or more)', opt.length === 0, opt);
  check('every quiet task gives its reason, in words', quiet.length === 0, quiet);
  check('the board reaches Home Assistant\'s calls only through the link (its wiring in _init)', direct.length >= 4 && outside.length === 0 && /this\._ha = new Link\(\{\s*ws: \(m\) => this\._hass\.callWS\(m\),/.test(coreSrc), { outside, direct });
  check('no empty catch block in the board: one that ignores an error says why in a comment', empty.length === 0, empty);
}

// 0.37.1b6 (one undo path): every change the board makes to Home Assistant is a Recorder's write, so it is in an undo
// step that reads before it writes and checks before Undo and Redo; an undo step's own hooks change only the board's own
// data. The gateway's writes are called, and the gateway handed to a library writer, by the board's own code only in
// these engines, each taken back its own way. Before, a dozen places wrote their own Undo
{
  const ENGINES = {
    _rec: 'the Recorder is made on the gateway',
    _init: "Home Assistant's editor (EditorWatch): a change made there, recorded as it is seen",
    _deleteItems: "deleting items (0.38.0: by the integration's engine, asked through the gateway): what it deletes is kept first; its callers record it as one step",
    _undoDelete: '... a deleted item made again from its kept copy, by the engine',
    _verRestoreGo: "Versions' Make active (0.38.0: carried out by the integration's engine, asked through the gateway): taken back by the version of what was there, saved first",
    _parkedBack: '(0.38.0) a parked piece put back in its function by the engine: a label, taken back by a version that parks it',
    _parkedDelete: "... a parked piece deleted by the engine: its copy is kept first, and made again from it (the toast's Undo, Home health)",
    _keptBack: '... what the engine deleted, made again from its kept copy',
    _yamlMake: '... a piece taken out of YAML by its owner, made again from the copy kept of it',
    _flRemake: '(0.39.0) ... a piece deleted outside the board, made again by the engine from what the change log kept of it: taken back by deleting it, which keeps a copy',
    _snapGo: 'Put back a snapshot: taken back by the snapshot of now, taken first',
    _rewatch: "the label Home Assistant's save dialog took off something just made, put back under the step that added it",
    _execTest: 'a test button: a run, not a change',
    _logTest: '... its line in the logbook',
    _twReloadFind: 'reloading templates: nothing stored changes',
    _onDo: "(0.38.0rc7) the toolbar's Pause, Resume, all on and as a version has them, by the integration's engine: what it did is kept by the engine",
    _onBack: '... taken back, or done again, by the engine: only what is still as it left it, each the same automation',
    _mergeGo: '(0.39.0b9) functions merged into one, its Undo and its Redo, by the integration (merging.py): what it did is kept there',
  };
  const WRITE = /this\._w\.(saveConfig|deleteConfig|helper|registry|service|setState|fireEvent|flowWrite|flowCreate|deleteEntry|engine)\(|this\._w[,)]/g;
  const outside = [], seen = new Set();
  for (const f of boardFiles) {
    const t = f.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
    for (const m of t.matchAll(WRITE)) {
      const heads = [...t.slice(0, m.index).matchAll(/\n    (?:async )?(_[A-Za-z0-9]+)\([^\n]*\)\s*\{/g)], name = heads.length ? heads[heads.length - 1][1] : '?';
      seen.add(name);
      if (!Object.hasOwn(ENGINES, name)) outside.push(`${f.rel}:${t.slice(0, m.index).split('\n').length} ${name}: ${m[0]}`);
    }
  }
  check('0.37.1b6 the board changes Home Assistant only through a change set (the Recorder), but in the engines taken back their own way', outside.length === 0, outside);
  check('0.37.1b6 ... and every engine on that list still writes (none kept on it for nothing)', Object.keys(ENGINES).every((k) => seen.has(k)), Object.keys(ENGINES).filter((k) => !seen.has(k)));
  // a function's label given or taken off in a change set: _label names one, always, and has no default
  const labelCalls = [], args = (s) => { let d = 0, n = 1; for (const c of s) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (c === ',' && d === 0) n++; } return n; };
  for (const f of boardFiles) {
    for (const m of f.text.matchAll(/this\._label\(/g)) {
      let d = 1, i = m.index + m[0].length;
      for (; i < f.text.length && d; i++) { if (f.text[i] === '(') d++; else if (f.text[i] === ')') d--; }
      const inner = f.text.slice(m.index + m[0].length, i - 1);
      // (0.39.0b5: and may say that the piece stays in the function it is in too: a sixth, opt)
      if (![5, 6].includes(args(inner))) labelCalls.push(`${f.rel}: this._label(${inner})`);
    }
  }
  check('0.37.1b6 ... a function\'s label is given or taken off in a change set: every _label() names one (it has no default)', labelCalls.length === 0 && /async _label\(id, label, add, withCat, rec, opt = \{\}\) \{/.test(uiFiles.map((f) => f.text).join('\n')), labelCalls);
  // the Recorder's undo hooks: no write of the gateway's, nor an engine's, inside an onUndo, onRedo or a note's undo or redo
  const hooks = [];
  for (const f of boardFiles) {
    for (const m of f.text.matchAll(/\b(onUndo|onRedo|undo|redo):\s*(async\s*)?\(\)\s*=>\s*\{?/g)) {
      const from = m.index + m[0].length;
      let d = m[0].endsWith('{') ? 1 : 0, i = from;
      if (d) { for (; i < f.text.length && d; i++) { if (f.text[i] === '{') d++; else if (f.text[i] === '}') d--; } } else { const end = f.text.slice(from).search(/,\s*\n|\s*\}\)|\n/); i = from + (end < 0 ? 0 : end); }
      const body = f.text.slice(from, i);
      if (/this\._w\.(saveConfig|deleteConfig|helper|registry|service|setState|fireEvent|flowWrite|flowCreate|deleteEntry)\(|this\._(labelNow|bldLabel|label)\(|this\._tuneSetHelper\(/.test(body)) hooks.push(`${f.rel}:${f.text.slice(0, m.index).split('\n').length} ${m[1]}`);
    }
  }
  check('0.37.1b6 ... and no undo hook (onUndo, onRedo, a note\'s undo or redo) changes Home Assistant: the Recorder takes back its own writes', hooks.length === 0, hooks);
}

// 0.22.0: every change to Home Assistant goes through the write gateway (class Writer, this._w): the board's own
// calls only ask (_ws and _api refuse a write at run time, and the board has no _svc), and the link's calls are made
// in two places, the board's _ws and _api
{
  const writes = [], linkCalls = [], regs = [];
  const WRITE_SRC = /_api\(\s*'(POST|DELETE|PUT|PATCH)'|type:\s*['`][a-z_]+\/[a-z_/]*(create|update|delete|remove)['`]|\+\s*'\/(create|update|delete)'|type:\s*'fire_event'|\bthis\._svc\(|callService/g;
  for (const f of boardFiles) {
    const t = f.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
    const at = (i) => f.rel + ':' + t.slice(0, i).split('\n').length;
    for (const m of t.matchAll(WRITE_SRC)) if (!/functions_board\/|set_user_data/.test(t.slice(m.index, m.index + 60)) && !/callService\(domain, service, data, target\)/.test(t.slice(m.index, m.index + 50))) writes.push(at(m.index) + ' ' + m[0]);
    for (const m of t.matchAll(/this\._ha\.(ask|api|service)\(/g)) linkCalls.push(at(m.index));
    for (const m of t.matchAll(/this\._w\.registry\(\s*'([a-z]+)',\s*'([a-z]+)'/g)) regs.push(`config/${m[1]}_registry/${m[2]}`);
    // (0.37.1b6) and through a change set (most of them now)
    for (const m of t.matchAll(/\brec\.registry\(\s*'([a-z]+)',\s*'([a-z]+)'/g)) regs.push(`config/${m[1]}_registry/${m[2]}`);
  }
  // ... and those the Recorder makes itself (a label or category made again, what had it given it back)
  for (const m of fs.readFileSync(path.join(FRONT, 'lib/recorder.js'), 'utf8').matchAll(/this\.w\.registry\(\s*(?:'([a-z]+)'|r|reg),\s*'([a-z]+)'/g)) if (m[1]) regs.push(`config/${m[1]}_registry/${m[2]}`);
  check('no change to Home Assistant is written past the write gateway', writes.length === 0, writes);
  check('... the link is called only by the board\'s _ws and _api (both refuse a write) and by the gateway', linkCalls.length === 2
    && /_ws\(msg, o\) \{ this\._readOnly\(\{ ws: msg \}\); return this\._ha\.ask\(msg, o\); \}/.test(coreSrc)
    && /_api\(method, path, body, o\) \{ this\._readOnly\(\{ api: \[method, path, body\] \}\); return this\._ha\.api\(/.test(coreSrc)
    && /this\._w = new Writer\(this\._ha, \{ clock: this\._clock, off: \(\) => \(this\._setUp \? '' : T\('eng_not_set_up'\)\)/.test(coreSrc), linkCalls);
  const unlistedRegs = [...new Set(regs)].filter((t) => !WS_OK.has(t));
  check('... and every registry change it is asked for is on the list of messages', regs.length > 10 && unlistedRegs.length === 0, unlistedRegs);
}

// 0.22.0: every undo step is a recorder's (class Recorder): made by rec.step() or a compound one by wrap()
{
  const steps = [];
  // (0.37.1, N29) ... and a recorder's own step reaches history in one place, _keep (with the net under it,
  // _recSweep): whenever the recorder holds anything, whatever happened after. No view records `rec.step(…)` itself,
  // where it was once done only after everything had gone well
  for (const f of boardFiles) for (const m of f.text.matchAll(/this\._history\(([^\n]{0,40})/g)) if (!/^(this\._rec\(\)\.wrap\(|step\);|rec\.lost\);)/.test(m[1]) || (!/^this\._rec\(\)\.wrap\(/.test(m[1]) && f.rel !== 'board-core.js')) steps.push(f.rel + ' ' + m[1]);
  check('every undo step is made by a recorder', steps.length === 0, steps);
  const keepSrc = (coreSrc.match(/\n    _keep\(rec, def\) \{[\s\S]*?\n    \}\n/) || [''])[0], sweepSrc = (coreSrc.match(/\n    _recSweep\(now = Date\.now\(\)\) \{[\s\S]*?\n    \}\n/) || [''])[0];
  const outside = coreSrc.replace(keepSrc, '').replace(sweepSrc, '');
  check('a recorder\'s step is kept in one place (_keep), with the net under it (_recSweep)',
    /if \(!rec\.steps\.length\) return false;/.test(keepSrc) && /this\._history\(step\)/.test(keepSrc) && /this\._history\(rec\.lost\)/.test(sweepSrc) && !/this\._history\((step|rec\.lost)\)/.test(outside)
    && /this\._recs\.add\(rec\)/.test(coreSrc) && !boardFiles.some((f) => /\brec\.step\(/.test(f.rel === 'board-core.js' ? outside : f.text)), [keepSrc.length, sweepSrc.length]);
}

// 0.22.0: the board's own data (functions, layouts, saved checks, the per-person view) is written only through
// BoardSync (lib/boardsync.js): none of its messages in the board or its parts
{
  const own = [];
  for (const f of boardFiles) for (const m of f.text.matchAll(/type:\s*'(functions_board\/(set|set_functions|set_layout|set_checks|change|check_results|get|checks)|frontend\/(set|get)_user_data)'/g)) own.push(f.rel + ' ' + m[1]);
  check('the board\'s own data is read and written only through BoardSync', own.length === 0 && /this\._sync = new BoardSync\(this\._ha,/.test(coreSrc), own);
}

// 0.22.0: the integration's Python changes Home Assistant in its own ways only: Repairs raised and cleared by the
// missing-references module (and the 0.16.0 ones cleared once at start), and storage under its own name.
// 0.38.0: and through its own write gateway (gateway.py), as the board changes Home Assistant only through its
// Writer: an action called, a registry entry changed, a config or a UI helper written, anywhere else is refused
// here. The parts of Home Assistant the gateway reaches into for a config and a UI helper (its registered routes
// and commands) are reached for there and nowhere else, so one file is all a Home Assistant release can break.
{
  const PY = path.join(ROOT, 'custom_components', 'functions_board');
  const py = fs.readdirSync(PY).filter((f) => f.endsWith('.py')).map((f) => ({ f, t: fs.readFileSync(path.join(PY, f), 'utf8').replace(/#[^\n]*/g, '') }));
  const repairs = [], acts = [], reach = [], stores = [];
  for (const { f, t } of py) {
    for (const m of t.matchAll(/\bir\.async_(create|delete)_issue\(/g)) repairs.push(f + ' ' + m[1]);
    for (const m of t.matchAll(/services\.async_call\(|states\.async_(set|remove)\(|\.async_update_entity\(|\.async_remove\(\s*\w|\.async_update_device\(|\.async_update_entry\(|async_create_label|async_delete\(|async_fire\(|\.async_(create|update|delete)_item\(/g)) acts.push(f + ' ' + m[0]);
    for (const m of t.matchAll(/\.router\b|hass\.data\.get\(websocket_api\.DOMAIN\)|hass\.data\[websocket_api\.DOMAIN\]|\.storage_collection\b/g)) reach.push(f + ' ' + m[0]);
    for (const m of t.matchAll(/\b(?:\w*Store)\(|class \w+\(Store\b/g)) stores.push(f + ' ' + m[0]);
  }
  check('Python: Repairs are raised and cleared only for missing references (and 0.16.0\'s cleared once at start)', repairs.length > 0 && repairs.every((r) => /^missing\.py (create|delete)$|^__init__\.py delete$/.test(r)), repairs);
  check('Python: no service called, state set, or registry, config or helper changed outside the write gateway', acts.length > 0 && acts.every((a) => a.startsWith('gateway.py ')), acts.filter((a) => !a.startsWith('gateway.py ')));
  // (0.39.0b10) what differs between Home Assistants about its devices is known in one module
  const devs = py.filter(({ f, t }) => f !== 'devices.py' && /\.devices\b(?!\s*import)|\bdev\w*\.config_entries\b|"config_entries"/.test(t.replace(/"devices"/g, ''))).map(({ f }) => f);
  check('Python: every device, and the config entries one belongs to, are read in devices.py only', !devs.length, devs);
  check('Python: Home Assistant\'s own routes and collections are reached for in the write gateway only', reach.length > 0 && reach.every((a) => a.startsWith('gateway.py ')), reach.filter((a) => !a.startsWith('gateway.py ')));
  // (0.38.0rc13) An automation is turned on or off in one place, pause.py's reconcile(), from the facts it keeps (who
  // pauses what, and what should be on): a version, Turn on, Undo and a copy made again hand it what they decided. The
  // one other call is a piece parked, turned off as it leaves the function. Six rounds of review found faults in the
  // ways between; a new feature that switches automations makes a decision there (pauses.decided).
  {
    const flips = py.flatMap(({ f, t }) => [...t.matchAll(/\.action\(\s*["']automation["']\s*,\s*([^,]+),/g)].map((m) => f + ' ' + m[1].replace(/["']/g, '').trim()));
    check('Python: automations are turned on and off only by the pause\'s reconciler (pause.py), and off as one is parked', flips.some((x) => x.startsWith('pause.py ')) && flips.every((x) => x.startsWith('pause.py ') || x === 'switching.py turn_off') && flips.filter((x) => x.startsWith('switching.py ')).length === 1, flips);
  }
  // (0.38.0rc14) Home Assistant turns some automations on as it loads them, whoever wrote the config: the gateway asks
  // the pauses before every config it saves, so what writes one goes in by that door and no other
  const doors = py.filter(({ f, t }) => f !== 'gateway.py' && /\b_config_save\(|_view_call\(/.test(t)).map(({ f }) => f), gwSrc = (py.find(({ f }) => f === 'gateway.py') || {}).t || '';
  check('Python: every automation config is saved through the gateway\'s config_save, which asks the pauses first', doors.length === 0 && (gwSrc.match(/self\._config_save\(/g) || []).length === 4 && /self\.loads\.may_load\(/.test(gwSrc) && /self\.loads\.may_enable\(/.test(gwSrc), doors);
  // (0.38.0rc13) what a version keeps is one list, written on both sides: a kind the board doesn't know of is left out
  // of what it offers (a scene only a deleted version had stayed behind, unsaid)
  const kinds = (t, re) => ((re.exec(t) || [])[1] || '').match(/["'][a-z_]+["']/g) || [];
  const pyKinds = kinds(fs.readFileSync(path.join(PY, 'const.py'), 'utf8'), /VERSION_DOMAINS[^=\n]*=\s*frozenset\(([\s\S]*?)\)\n/), jsSrc = fs.readFileSync(path.join(FRONT, 'lib/constants.js'), 'utf8');
  const jsKinds = kinds(jsSrc, /VER_HELPERS = new Set\(\[([^\]]*)\]/).concat(kinds(jsSrc, /VER_DOMAINS = new Set\(\[([^\]]*)\]/)), norm = (l) => [...new Set(l.map((x) => x.slice(1, -1)))].sort().join();
  check('the board and the integration keep the same kinds of piece in a version', pyKinds.length > 5 && norm(pyKinds) === norm(jsKinds), { py: norm(pyKinds), js: norm(jsKinds) });
  // (0.38.0rc13) Two faults found once each, and held here. A listener on Home Assistant's bus that is a lambda runs
  // in a worker thread, where nothing may be put on its clock. And a command, an action or an entity never takes the
  // engine's lock itself: it asks the engine, whose every piece of work is whole, looked at once its turn has come
  const lambdas = py.flatMap(({ f, t }) => [...t.matchAll(/async_listen(?:_once)?\([^\n]*\blambda\b/g)].map(() => f));
  check('Python: nothing listens on Home Assistant\'s bus with a lambda', lambdas.length === 0, lambdas);
  const locks = py.filter(({ f, t }) => /^(ws_engine|websocket|services|entities|switch|select|button|sensor|binary_sensor|event)\.py$/.test(f) && /\.(?:lock|batch)\(/.test(t.replace(/\.store\.lock\b/g, ''))).map(({ f }) => f);
  check('Python: the engine\'s lock is taken by the engine only, never by a command, an action or an entity', locks.length === 0, locks);
  // (0.38.0rc4) Whatever the engine does to an entity it says who it is meant for: an action, an entity's labels, its
  // registry settings and a helper's value each name `who=` (its platform and unique id as read when the change was
  // decided, or None for one with nothing to go by), and the gateway looks once more just before the change. Three
  // rounds of review found the same mistake in new places (a thing found by its entity id, acted on after a wait);
  // the rule is held here so the next place can't forget it.
  const blind = [];
  for (const { f, t } of py) {
    if (f === 'gateway.py') continue;
    t.split('\n').forEach((line, i) => {
      if (/\b(?:gw|gateway)\.(?:action|entity_update|set_value)\(|\b(?:gw|gateway)\.relabel\(\s*"entity"/.test(line) && !/\bwho=/.test(line)) blind.push(f + ':' + (i + 1));
    });
  }
  check('Python: every action, label, registry setting and value the engine gives an entity names who it is meant for (who=)', blind.length === 0, blind);
  // (0.22.0: every store is made through storage.py's Kept, under functions_board.<name>; the board's own first
  // store, BoardStore with its migrations, is the one other)
  check('Python: storage only under the integration\'s own name, every store made in one place',
    stores.join() === 'storage.py class _Store(Store,storage.py _Store(' && /self\.key = f"\{DOMAIN\}\.\{name\}" if name else DOMAIN/.test(fs.readFileSync(path.join(PY, 'storage.py'), 'utf8')), stores);
}

// 0.22.0: every name the board and its parts call is defined: imported, declared, a parameter, or one of
// JavaScript's, the browser's or CSS's own. (A rewrite once turned esc((…) || e) into escerrText(e): no syntax error,
// and the board's start-up failure message and Versions' errors threw instead of showing.)
{
  const files = ['board-core.js', 'functions-board.js', 'card-loader.js', ...allFiles.map((f) => f.rel).filter((f) => /^(ui|lib)\//.test(f))];
const GLOBAL = new Set(('if for while switch catch function return typeof await new super import export async void delete in of with '
    + 'String Object Array Promise Math JSON Number Boolean Date Set Map WeakMap WeakSet WeakRef RegExp Error TypeError Symbol BigInt Intl '
    + 'encodeURIComponent decodeURIComponent parseInt parseFloat isNaN isFinite structuredClone queueMicrotask fetch Blob URL '
    + 'URLSearchParams Worker ResizeObserver MutationObserver IntersectionObserver CustomEvent Event KeyboardEvent PointerEvent DOMParser AbortController TextEncoder TextDecoder Image Proxy Reflect Function Uint8Array ArrayBuffer DataView Float64Array Int32Array getComputedStyle matchMedia requestAnimationFrame atob btoa alert confirm prompt escape unescape sbx calc var rgba rgb hsl hsla translate translateX translateY rotate scale matrix color-mix mix url drop-shadow min max clamp cubic-bezier steps attr not is where has nth-child').split(/\s+/));
  const out = [], caps = [];
  // (0.39.0b8) the library too, for what another of its modules exports: a name left out of an import throws where it is called
  // (a time condition's words did, and the run they were for ended in an error nothing on the page said). What else looks like a
  // call there is Jinja or CSS in a text
  const shared = new Set(allFiles.filter((f) => f.rel.startsWith('lib/')).flatMap((f) => [...fs.readFileSync(path.join(FRONT, f.rel), 'utf8').matchAll(/^export (?:async )?(?:function|const|class)\*? ([\w$]+)/gm)].map((m) => m[1])));
  for (const rel of files) {
    let t = fs.readFileSync(path.join(FRONT, rel), 'utf8');
    t = t.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1').replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''")
      .replace(/([(=,:!&|?{};]|\breturn)(\s*)\/(?![/*])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/g, '$1$2/x/');
    const known = new Set();
    for (const imp of t.matchAll(/^import \{([^}]*)\}/gm)) imp[1].split(',').forEach((x) => known.add(x.trim().split(/\s+as\s+/).pop()));
    for (const m of t.matchAll(/\b(?:const|let|var|function|class)\s+([\w$]+)/g)) known.add(m[1]);
    // (and the ones after the first on a line: const a = …, b = …)
    for (const m of t.matchAll(/\b(?:const|let|var)\s+([^\n]+)/g)) for (const x of m[1].matchAll(/,\s*([\w$]+)\s*=(?![=>])/g)) known.add(x[1]);
    for (const m of t.matchAll(/\b(?:const|let|var)\s*[{[]([^=]*)[}\]]\s*=/g)) m[1].match(/[\w$]+/g)?.forEach((x) => known.add(x));
    const params = (s) => (s.match(/[\w$]+/g) || []).forEach((x) => known.add(x));
    for (const m of t.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*=>/g)) params(m[1]);
    for (const m of t.matchAll(/([\w$]+)\s*=>/g)) known.add(m[1]);
    for (const m of t.matchAll(/function\s*[\w$]*\s*\(([^)]*)\)/g)) params(m[1]);
    for (const m of t.matchAll(/^\s+(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?[\w$]+\(([^)]*)\)\s*\{/gm)) params(m[1]);
    for (const m of t.matchAll(/([\w$]+)\s*=\s*(?:async\s*)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[\w$]+)\s*=>/g)) known.add(m[1]);
    for (const m of t.matchAll(/catch\s*\(([\w$]+)\)/g)) known.add(m[1]);
    // one read or set, where no template's words can be meant: after ( , = ? : ! or return, or before = or .
    for (const m of t.matchAll(/(?:^|[^.\w$-])([A-Z][A-Z0-9_]{2,})(?=\s*=[^=>]|\.\w|\[)|(?:[(,=?:!&|]\s?|\breturn )([A-Z][A-Z0-9_]{2,})(?=[),;\s\]])/g)) { const n = m[1] || m[2]; if (!(rel.startsWith('lib/') && !shared.has(n)) && !known.has(n) && !GLOBAL.has(n) && !caps.includes(`${rel} ${n}`)) caps.push(`${rel} ${n}`); }
    for (const m of t.matchAll(/(^|[^.\w$-])([A-Za-z_$][\w$]*)\(/g)) {
      const name = m[2];
      if (known.has(name) || GLOBAL.has(name) || (rel.startsWith('lib/') && !shared.has(name))) continue;
      if (/(^|[^|])\|\s*$/.test(t.slice(Math.max(0, m.index - 3), m.index + m[1].length))) continue;  // a filter in a template's own text
      const line = t.slice(0, m.index).split('\n').length, src = t.split('\n')[line - 1];
      if (new RegExp('^\\s+(?:static\\s+)?(?:async\\s+)?(?:get\\s+|set\\s+)?' + name.replace(/\$/g, '\\$') + '\\(').test(src)) continue;  // a method's own definition
      out.push(`${rel}:${line} ${name}(`);
    }
  }
  check('every name the board and its parts call is defined somewhere it can be reached', out.length === 0, out);
  check('... and every name in capitals they use (a variable at the top of a file is that file\'s alone)', caps.length === 0, caps);
}

// 0.10.0: what every button does is in one table per view (_actionTables): every action a button, a menu item or the
// box's bar names has a handler there, and every handler there is used. And an undo step is made in one place.
{
  // (0.37.0) a part's table is in its own plug() (ui/<part>.js, `actions: {`); core keeps its own (the canvas, the
  // drawer, dialogs) in _actionTables(), which joins them all
  const t0 = coreSrc.indexOf('    _actionTables() {'), t1 = coreSrc.indexOf('\n    }\n', t0), coreTables = coreSrc.slice(t0, t1);
  const partTables = uiFiles.map((f) => { const a = f.text.indexOf('\n        actions: {\n'), p0 = f.text.indexOf('\n    plug() {\n'); return a > p0 && p0 > 0 ? { part: f.rel.slice(3, -3), text: f.text.slice(a, f.text.indexOf('\n        },\n', a)) } : null; }).filter(Boolean);
  const tables = coreTables + partTables.map((x) => x.text).join('\n');
  const handled = [...tables.matchAll(/^ {10}'([a-z0-9-]+)': /gm)].map((m) => m[1]);
  const views = [...coreTables.matchAll(/^ {8}([a-z]+): \{$/gm)].map((m) => m[1]).concat(partTables.map((x) => x.part));
  check('found the action tables: core\'s own, and one in each part\'s plug() that has buttons', t0 > 0 && views.join().startsWith('canvas,drawer,dialogs,') && partTables.length >= 18 && handled.length > 140
    && uiFiles.every((f) => (f.text.match(/\n {8}actions: \{\n/g) || []).length <= 1) && /this\._plugs\(\)\.forEach\(\(p\) => \{ if \(p\.actions\) tables\[p\.part\] = p\.actions; \}\);/.test(coreTables), { views, handled: handled.length });
  // nothing in core names a part for what it plugs in: no part's table, state, field handler or page is listed there
  const byName = [/_(?:ol|health|lm|snaps|tune|diag|ver|tw|rep|bld|sbx|arw|fn|mgr|tx)(?:Change|Input)\(/, /\.mode\('(?:debug|sandbox|tune)'/, /_pageDraw\(name\) \{ return \(\{/].filter((re) => re.test(coreSrc)).map(String);
  check('core asks the parts\' plugs (state, actions, change, input, leave, pages) and names no part for them', byName.length === 0 && /_plugs\(\) \{ return this\._plugList/.test(coreSrc) && /BoardClass\.plugs = plugs;/.test(readFront('ui/mix.js')), byName);
  const named = new Set([
    ...[...cls.matchAll(/data-act="([a-z0-9-]+)"/g)].map((m) => m[1]),
    ...[...cls.matchAll(/\bact: '([a-z0-9-]+)'/g)].map((m) => m[1]),
    ...[...cls.matchAll(/\['([a-z][a-z0-9-]*)', [^\]\n]*?'mdi:/g)].map((m) => m[1]),
  ]);
  // (0.38.1) what a version's tab lets through is a list of names: one renamed fell out of it, and Sandbox, History, Home
  // and the panel's tabs all said "switch to the Now tab" from 0.37 on
  const okActs = readFront('lib/constants.js').match(/VER_OK_ACTS = \/\^\((.*)\)\$\/;/)[1].split('|'), nobody = okActs.filter((x) => !handled.some((h) => new RegExp(`^(${x})$`).test(h)));
  check('every action a version\'s tab lets through is one a button has', okActs.length > 20 && nobody.length === 0, nobody);
  const twice = handled.filter((h, i) => handled.indexOf(h) !== i);
  check('no action is in two tables', twice.length === 0, twice);
  const unhandled = [...named].filter((n) => !handled.includes(n));
  check('every action a button names has a handler in the tables', unhandled.length === 0, unhandled);
  const unused = handled.filter((h) => !named.has(h));
  check('every handler in the tables is named by a button, a menu item or the box\'s bar', unused.length === 0, unused);
  check('no action is dispatched outside the tables (no switch on data-act)', !/switch \(a\) \{/.test(cls) && (cls.match(/this\._acts\(\)\.get\(/g) || []).length === 1, null);
  // and when the board joins the tables, a name in two of them is refused (the later one would silently win)
  const { actionMap } = require('./lib/board-lib');
  let refused = null;
  try { actionMap({ list: { 'x-go': () => 1 }, canvas: { 'x-go': () => 2 } }); } catch (e) { refused = e.message; }
  const joined = actionMap({ list: { 'a-go': () => 1 }, canvas: { 'b-go': () => 2 } });
  check('actionMap joins the tables, and refuses a name in two of them', /x-go is in two tables \(list and canvas\)/.test(refused || '') && joined.get('b-go')() === 2 && joined.get('a-go').view === 'list', refused);
  const pushes = (cls.match(/_undoStack\.push\(/g) || []).length;
  check('an undo step is made in one place (_history)', pushes === 1 && /_history\(step\) \{[^}]*this\._undoStack\.push\(step\)/.test(readFront('ui/undo.js')), pushes);
}

// 0.10.0: the views a person works in are drawn in place (this._put, morph())
{
  const whole = [...cls.matchAll(/(?<![\w.$])(d|bar|this\._\$\.(?:list|nodes|legend|drawer|title))\.innerHTML\s*=/g)].map((m) => m[1]);
  check('the list, header, boxes, bar, Key and drawer are drawn in place (_put), not replaced (innerHTML)', whole.length === 0 && (cls.match(/this\._put\(/g) || []).length >= 25, whole);
}

// (after 0.38.2) No file of code grows past what a person (or a reviewer) can hold: the core had reached 5,000 lines and
// the sandbox's engine 3,400. What is a list, not code, is aside: words, styles, what is generated, the registry.
{
  const lists = ['lib/i18n.js', 'lib/styles.js', 'lib/registry.js', 'lib/states.js', 'lib/attrs.js', 'lib/blueprints.js', 'lib/tpl/catalog.js'];
  const sizes = allFiles.filter((f) => !lists.includes(f.rel)).map((f) => [f.rel, f.text.split('\n').length - 1])
    .concat(fs.readdirSync(path.join(FRONT, '..')).filter((f) => f.endsWith('.py')).map((f) => [f, fs.readFileSync(path.join(FRONT, '..', f), 'utf8').split('\n').length - 1]));
  const long = sizes.filter(([, n]) => n > 1450);
  check('no file of code is longer than 1,450 lines (split it by what it does)', sizes.length > 100 && long.length === 0, long);
}

// 0.10.0 & Phase 3: the board's parts (PARTS): each part lives in its own ui/<part>.js file (core in board-core.js),
// and each part's own state is used only by its own methods (and by its view's action table)
{
  const { PARTS } = require(path.join(FRONT, 'lib', 'registry.js'));
  const owner = new Map();
  Object.entries(PARTS).forEach(([p, d]) => d.owns.forEach((f) => owner.set(f, p)));
  const bad = [], outside = [], seenParts = new Set();
  for (const f of boardFiles) {
    const lines = f.text.split('\n');
    let part = f.rel.split('/').length > 2 ? f.part : null, method = null;  // (ui/<part>/: the folder says whose)
    lines.forEach((l, i) => {
      const h = /^ {7}part: ([a-z]+):/.exec(l);
      if (h) { part = h[1]; seenParts.add(part); return; }
      const m = /^ {4}(?:async |get |set |static )?([_a-zA-Z$][\w$]*)\s*\([^)]*\)\s*\{/.exec(l);
      if (m) { method = m[1]; if (!part || part !== f.part) outside.push(`${f.rel}:${method}`); }
      // (0.37.0: a part's state is made in its own plug(), so core's _init has no leave to touch it; _relang clears
      // every part's by deleting whatever the board holds)
      if (!method || method === '_relang' || method === 'constructor') return;
      const who = part;
      for (const x of l.matchAll(/this\.(_[a-zA-Z$][\w$]*)\b(?!\s*\()/g)) {
        const o = owner.get(x[1]);
        if (o && o !== who) bad.push(`${x[1]} (${o}'s) in ${method} (${who}), ${f.rel}:${i + 1}`);
      }
    });
  }
  check('the board\'s class is in parts, every method in one, each part in PARTS (or core)', outside.length === 0 && seenParts.has('core') && Object.keys(PARTS).every((p) => seenParts.has(p)) && [...seenParts].every((p) => p === 'core' || PARTS[p]), { outside, seenParts: [...seenParts] });
  check('a part\'s own state is used only by its own code (its methods and its plug: core\'s _init included)', bad.length === 0, bad.slice(0, 10));
  const twice = [...owner.keys()].filter((f) => Object.values(PARTS).filter((d) => d.owns.includes(f)).length > 1);
  check('no state is owned by two parts', twice.length === 0, twice);
}

// 0.37.0 the registry (lib/registry.js): the board's map. Every part says what it offers the others (its public
// surface, by hand); what each uses of the others is logged there by scripts/gen_registry.js. The code is held to
// both: a use of something not offered fails, an offer nobody uses fails, and a log that isn't what the code does
// fails. The library's imports are logged the same way, with its cycles named; the services are made in core's
// wiring only. (tests/lib/depscan.js reads the code for this and for the generator.)
{
  const { PARTS, CORE, USES, LIBS, SERVICES, MAKES, CYCLES } = require(path.join(FRONT, 'lib', 'registry.js'));
  const { scanParts, scanLibs, cycles, boardFiles: readBoard } = require('./lib/depscan');
  const scan = scanParts(readBoard()), libs = scanLibs();
  const offers = (p) => (p === 'core' ? CORE.offers : (PARTS[p] || {}).offers) || [];
  const names = ['core', ...Object.keys(PARTS)];
  check('the registry names every part, each with what it owns and offers', Object.values(PARTS).every((d) => Array.isArray(d.owns) && Array.isArray(d.offers)) && Array.isArray(CORE.offers) && scan.partOf.size > 1000 && scan.sites.length > 800, { methods: scan.partOf.size, uses: scan.sites.length });
  const notOffered = scan.sites.filter((x) => !offers(x.to).includes(x.method)).map((x) => `${x.from} uses ${x.to}'s ${x.method} (${x.at}): not in what ${x.to} offers`);
  check('a part uses only what another part (or core) offers: its public surface in lib/registry.js', notOffered.length === 0, notOffered.slice(0, 10));
  const used = new Set(scan.sites.map((x) => x.to + '.' + x.method));
  const stale = names.flatMap((p) => offers(p).filter((m) => scan.partOf.get(m) !== p || !used.has(p + '.' + m)).map((m) => `${p} offers ${m}: ${scan.partOf.get(m) !== p ? 'not a method of its own' : 'nothing else uses it'}`));
  check('everything a part offers is a method of its own that another part uses (a surface no wider than it is used)', stale.length === 0, stale.slice(0, 10));
  const untidy = names.filter((p) => offers(p).some((m, i, a) => i && a[i - 1] >= m));
  check('what a part offers is listed in order, each once', untidy.length === 0, untidy);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const drift = [];
  new Set([...Object.keys(USES), ...Object.keys(scan.uses)]).forEach((p) => new Set([...Object.keys(USES[p] || {}), ...Object.keys(scan.uses[p] || {})]).forEach((t) => {
    const a = (USES[p] || {})[t] || [], b = (scan.uses[p] || {})[t] || [];
    b.filter((m) => !a.includes(m)).forEach((m) => drift.push(`${p} uses ${t}'s ${m}: not in the log`));
    a.filter((m) => !b.includes(m)).forEach((m) => drift.push(`${p} no longer uses ${t}'s ${m}: still in the log`));
  }));
  check('USES in lib/registry.js is what the code does: every use one part makes of another, by name (node scripts/gen_registry.js rewrites it)', same(USES, scan.uses), drift.slice(0, 10));
  const libDrift = [...new Set([...Object.keys(LIBS), ...Object.keys(libs)])].filter((m) => !same(LIBS[m], libs[m])).map((m) => `${m}: logged ${JSON.stringify(LIBS[m])}, imports ${JSON.stringify(libs[m])}`);
  check('LIBS in lib/registry.js is what the library imports, module by module (node scripts/gen_registry.js rewrites it)', same(LIBS, libs), libDrift.slice(0, 10));
  const cyc = cycles(libs), newCyc = cyc.filter((c) => !CYCLES.some((k) => same(k, c))), goneCyc = CYCLES.filter((k) => !cyc.some((c) => same(k, c)));
  check('the library has no import cycle but the ones the registry names, and names none it no longer has', newCyc.length === 0 && goneCyc.length === 0, { newCyc, goneCyc });
  // a UI part and core import the library's index and nothing else; the library never imports the board's class
  const imports = (text) => [...text.matchAll(/^import\b[^'"\n]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  // (a part in more than one file: ui/<part>.js joins its own from ui/<part>/, which know the library and their words.js)
  const own = (f) => { const [, dir, file] = /^ui\/(?:(\w+)\/)?(\w+)\.js$/.exec(f.rel); return dir ? (x) => x === '../../lib/index.js' || x === './words.js' : (x) => x === '../lib/index.js' || new RegExp(`^\\./${file}/\\w+\\.js$`).test(x); };
  const wrongUi = uiFiles.filter((f) => !imports(f.text).every(own(f)) || (!/^ui\/\w+\/words\.js$/.test(f.rel) && !imports(f.text).some((x) => x.endsWith('lib/index.js')))).map((f) => f.rel);
  const libUp = Object.entries(libs).filter(([, d]) => d.some((x) => x.startsWith('../') || /board-core|functions-board/.test(x))).map(([m]) => m);
  check('a UI part imports the library\'s index and nothing else (never core or another part); core the same; the library imports neither',
    wrongUi.length === 0 && same(imports(coreSrc), ['./lib/index.js']) && libUp.length === 0, { wrongUi, core: imports(coreSrc), libUp });
  // the services: made in core's wiring (_init, and _rec for a Recorder), nowhere else
  const made = [];
  allFiles.forEach((f) => { for (const m of f.text.replace(/^\s*\/\/.*$/gm, '').matchAll(/\bnew (\w+)\(/g)) if (SERVICES.includes(m[1])) made.push([f.rel, m[1]]); });
  const elsewhere = made.filter(([rel, cl]) => rel !== 'board-core.js' && !((MAKES[rel.replace(/^lib\//, '').replace(/\.js$/, '')] || []).includes(cl))).map((x) => x.join(': new '));
  const i0 = coreSrc.indexOf('    _init() {'), i1 = coreSrc.indexOf('\n    }\n', i0), wiring = coreSrc.slice(i0, i1);
  const outside = SERVICES.filter((cl) => cl !== 'Recorder' && (coreSrc.match(new RegExp('\\bnew ' + cl + '\\(', 'g')) || []).length !== (wiring.match(new RegExp('\\bnew ' + cl + '\\(', 'g')) || []).length);
  check('the services are made in core\'s wiring and nowhere else (a default of a service\'s own is named in MAKES)', elsewhere.length === 0 && outside.length === 0 && i0 > 0 && SERVICES.every((cl) => made.some((x) => x[1] === cl)), { elsewhere, outside });
  check('no method of the board is reached by a computed name (so the map reads every use)', !/this\[[^\]]+\]\s*\(/.test(cls), null);
  const loads = mainFiles.filter((f) => f.rel !== 'lib/registry.js' && /registry\.js/.test(f.text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''))).map((f) => f.rel);
  check('nothing loads the registry in the browser: it is for people, the tests and the tools', loads.length === 0, loads);
}

// 0.10.0: every mutant's text is in its file exactly once, checked on every push
{
  const ms = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'mutants.json'), 'utf8'));
  const stale = ms.filter((x) => { try { return fs.readFileSync(path.join(ROOT, x.file), 'utf8').split(x.find).length !== 2; } catch (e) { return true; } }).map((x) => x.name);
  check('every mutant in tests/mutants.json still finds its text, once', ms.length > 30 && stale.length === 0, stale);
  // (0.39.0b8) the check a mutant names is a pattern: a name written as it is, with a ( in it, matches nothing, so the break
  // is reported as missed however well it is caught (the weekly run found one)
  const words = ['tests', 'tests/board', 'tests/core', 'tests/e2e', 'tests/backend'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.(js|py)$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, d, f), 'utf8'))).join('\n').replace(/\\'/g, "'");
  const mute = ms.filter((m) => { const said = m.expect.replace(/\\(.)/g, '$1'); return !new RegExp(m.expect).test(said) && words.includes(said); }).map((m) => m.name);
  check('no mutant names its check in a way that can\'t match it (a bracket not escaped)', mute.length === 0, mute);
  // (0.38.0rc25) ... and one of the backend's names a test that is there: with none of that name, none is run, and the
  // break goes unseen (five tests renamed left theirs so, and only the weekly run could say it)
  const py = fs.readdirSync(path.join(ROOT, 'tests', 'backend')).filter((f) => /^test_.*\.py$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, 'tests', 'backend', f), 'utf8')).join('\n');
  const names = [...py.matchAll(/^\s*(?:async )?def (test_\w+)/gm)].map((m) => m[1]);
  const nobody = ms.filter((x) => x.suite === 'backend' && !names.some((n) => new RegExp(x.expect.replace(/\\?\[.*$/, '')).test(n))).map((x) => `${x.name}: ${x.expect}`);
  // (0.38.1) ... and one of the browser's picks a test that is there (hostile: a part of its one test; layout's parts have made-up names)
  const none = ms.filter((x) => /^(board|core)-(?!layout$)/.test(x.suite) && x.only).filter((x) => {
    const [, dir, s] = x.suite.match(/^(\w+)-(.*)$/), src = fs.readFileSync(path.join(ROOT, 'tests', dir, s + '.test.js'), 'utf8').replace(/\\'/g, "'"), re = new RegExp(x.only, 'i');
    return !(s === 'hostile' ? re.test(src) : [...src.matchAll(/^\s*(?:for \(.*\) )?test\((['`])(.*?)\1, async/gm)].some((t) => re.test(t[2])));
  }).map((x) => `${x.name}: ${x.only}`);
  check('every mutant of the board\'s suites picks a test that is there', none.length === 0, none);
  check('every mutant of the backend names a test that is there', names.length > 500 && nobody.length === 0, nobody);
  // (0.38.2) nor one that tries things by chance: a new kind of step there changes what every seed does, and one break was no
  // longer met by any of them, though nothing was wrong with what it breaks
  const chance = ms.filter((m) => /test_a_pause_holds_whatever_the_order/.test(m.expect) || m.suite === 'core-sequences').map((m) => m.name);
  check('no mutant relies on a random sequence to be caught', chance.length === 0, chance);
}

// 0.9.1: the real-HA suites are split between two CI jobs by --only patterns
{
  const runsh = fs.readFileSync(path.join(ROOT, 'tests', 'run.sh'), 'utf8');
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const suites = ((runsh.match(/^\s*SUITES="([^"]+)"/m) || [])[1] || '').split(/\s+/).filter(Boolean).map((x) => 'e2e-' + x).concat(['apitest']);
  const pats = [...wf.matchAll(/sh tests\/run\.sh --ha --keep --only '([^']+)'/g)].map((m) => new RegExp(m[1]));
  check('found the real-HA suites and the CI jobs that run them', suites.length >= 9 && pats.length >= 2, { suites, pats: pats.map(String) });
  const wrong = suites.filter((x) => pats.filter((p) => p.test(x)).length !== 1);
  check('every real-HA suite runs in exactly one CI job', wrong.length === 0, wrong);
  const board = ((runsh.match(/^BOARD="([^"]+)"/m) || [])[1] || '').split(/\s+/).filter(Boolean).map((x) => 'board-' + x);
  const bpats = [...wf.matchAll(/sh tests\/run\.sh --only '([^']+)'/g)].map((m) => new RegExp(m[1]));
  check('every board suite runs in CI', board.length >= 4 && board.every((x) => bpats.some((p) => p.test(x))), { board, bpats: bpats.map(String) });
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'board')).filter((f) => f.endsWith('.test.js')).map((f) => 'board-' + f.replace(/\.test\.js$/, ''));
  check('every test file in tests/board is a board suite in run.sh', files.every((f) => board.includes(f)) && board.every((b) => files.includes(b)), { files, board });
  const core = ((runsh.match(/^CORE="([^"]+)"/m) || [])[1] || '').split(/\s+/).filter(Boolean).map((x) => 'core-' + x);
  const cfiles = fs.readdirSync(path.join(ROOT, 'tests', 'core')).filter((f) => f.endsWith('.test.js')).map((f) => 'core-' + f.replace(/\.test\.js$/, ''));
  check('every test file in tests/core is a core suite in run.sh, and every one runs in CI', core.length >= 2 && cfiles.every((f) => core.includes(f)) && core.every((c) => cfiles.includes(c) && bpats.some((p) => p.test(c))), { cfiles, core });
  // a test on the core says what a person does and sees: how the board is built is the driver's to know (tests/core/board.js)
  const inside = cfiles.flatMap((f) => fs.readFileSync(path.join(ROOT, 'tests', 'core', f.slice(5) + '.test.js'), 'utf8').split('\n').map((l, i) => [f + ':' + (i + 1), l]).filter(([, l]) => /\._[a-z]|\bpage\.(?!allowFail)|data-act|shadowRoot|setTimeout|waitFor/.test(l)).map(([at, l]) => at + ' ' + l.trim().slice(0, 90)));
  check('a test on the core reaches the board only through its driver, and never waits for a time', inside.length === 0, inside);
  const reach = fs.readFileSync(path.join(ROOT, 'tests', 'core', 'board.js'), 'utf8').match(/querySelector\('functions-board'\)[^;\n]*\._\w+/g) || [];
  check('the driver does only what a person can: it calls none of the board\'s own methods', reach.length === 0, reach);
  const quick = ((runsh.match(/^for s in ([\w ]+); do want "\$s" && nodetest/m) || [])[1] || '').split(/\s+/).filter(Boolean);
  const qpat = (wf.match(/run: sh tests\/run\.sh --only '(\^\(selftest\|static[^']*)'/) || [])[1];
  // (0.38.1) a job runs only what it is set up for: "home" once meant the library's suite, and then board-home too
  const stray = [['quick', qpat], ['python', (wf.match(/run: sh tests\/run\.sh --only '(\^\(selftest\|backend[^']*)'/) || [])[1]]].flatMap(([j, p]) => [...board, ...core, ...suites].filter((s) => !p || new RegExp(p).test(s)).map((s) => j + ': ' + s));
  check('the jobs with no browser are asked for no browser suite', stray.length === 0, stray);
  check('every quick node suite runs in CI', quick.length >= 5 && !!qpat && quick.every((q) => new RegExp('^(' + qpat + ')$').test(q)), { quick, qpat });
  const py = ['backend', 'diff'].filter((x) => new RegExp('^want ' + x + ' && pysuite ' + x + ' ', 'm').test(runsh));
  const ppat = (wf.match(/run: sh tests\/run\.sh --only '(\^\(selftest\|backend[^']*)'/) || [])[1];
  check('the Python suites (backend, diff) run in CI', py.length === 2 && !!ppat && py.every((q) => new RegExp('^(' + ppat + ')$').test(q)), { py, ppat });
  const named = [['board', 'board-'], ['core', 'core-'], ['e2e', '']].flatMap(([dir, pre]) => fs.readdirSync(path.join(ROOT, 'tests', dir)).filter((f) => f.endsWith('.test.js')).map((f) => {
    const s = fs.readFileSync(path.join(ROOT, 'tests', dir, f), 'utf8'), m = s.match(/\bsuite\('([^']+)'\)/);
    return { file: dir + '/' + f, want: pre + f.replace(/\.test\.js$/, ''), got: m ? m[1] : null };
  }));
  const misnamed = named.filter((x) => x.got !== x.want);
  check('every browser suite is named after its test file', named.length >= 15 && misnamed.length === 0, misnamed);
}

// (0.38.1) a pull request runs the layers its change touches (tests/affected.js); all of it for what that can't tell
{
  const { affected, layers } = require('./affected'), L = layers(), fb = 'custom_components/functions_board/', every = [].concat(...Object.values(L));
  const runsh = fs.readFileSync(path.join(ROOT, 'tests', 'run.sh'), 'utf8'), wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const named = [...runsh.matchAll(/^want ([\w-]+) && (?:pysuite|run) /gm)].map((m) => m[1]).filter((s) => s !== 'selftest');
  check('affected.js knows every suite run.sh has', Object.values(L).every((l) => l.length >= 3) && named.length >= 3 && named.every((s) => every.includes(s)), { L, named });
  const got = (f) => { const r = affected([f]), s = r.suites.filter((x) => !L.rules.includes(x)); return r.all ? 'all' : Object.keys(L).filter((k) => k !== 'rules' && L[k].every((x) => s.includes(x))).join(' ') || s.join(' '); };
  const want = { 'README.md': '', 'docs/home.md': '', 'tests/mutants.json': '', 'CHANGELOG.md': '', 'scripts/bump.js': '',
    [fb + 'pause.py']: 'python core real', [fb + 'services.yaml']: 'python core real', [fb + 'frontend/ui/home.js']: 'board core real', [fb + 'frontend/board-core.js']: 'board core real',
    'tests/board/home.test.js': 'board-home', 'tests/core/pause.test.js': 'core-pause', 'tests/board/gone.test.js': '', 'tests/core/host.py': 'core', 'tests/shared/uses.json': 'backend',
    [fb + 'manifest.json']: 'all', 'package-lock.json': 'all', 'tests/run.sh': 'all', 'tests/affected.js': 'all', 'tests/lib/report.js': 'all', '.github/workflows/validate.yml': 'all', 'something/new.txt': 'all' };
  const wrong = Object.keys(want).filter((f) => got(f) !== want[f]).map((f) => `${f}: ${got(f)}`);
  check('what a change needs run: the layers that look at it, one test file by itself, and everything for what it can\'t tell', wrong.length === 0, wrong);
  // (0.39.0b11, W02) the page is written as modules and sent as one file: once a week its whole suite runs on the one file
  const weekly = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/weekly.yml'), 'utf8'), strictJob = weekly.split(/\n(?= {2}\w+:\n)/).find((b) => /^ {2}strict:/.test(b)) || '';
  check('the board\'s suites run on the joined page once a week, all of them', /FB_JOINED: "1"\n\s+run: sh tests\/run\.sh --ha --size/.test(strictJob) && /process\.env\.FB_JOINED && joinedPage\(\)/.test(fs.readFileSync(path.join(__dirname, 'board/fake-ha.js'), 'utf8')));
  // (0.39.0b11, W04) whatever the sandbox is made of is held to Home Assistant's core, read from its imports
  const { SANDBOX } = require('./affected'), made = ['times', 'limits', 'runtime', 'builders', 'constants', 'states', 'sandbox/rules', 'sandbox/gone'].map((x) => `${fb}frontend/lib/${x}.js`);
  check('a change to anything the sandbox imports runs the differential test, its words aside', SANDBOX.size > 25 && made.every((f) => affected([f]).suites.includes('diff')) && !affected([fb + 'frontend/lib/i18n.js']).suites.includes('diff'), { n: SANDBOX.size, missed: made.filter((f) => !affected([f]).suites.includes('diff')) });
  const fake = affected(['tests/board/fake-ha.js']).suites, eng = affected([fb + 'frontend/lib/sandbox/engine.js']).suites;
  check('the fake is held to the real one when it changes, and the sandbox to Home Assistant\'s core', ['e2e-contract', 'core-pause', 'board-home'].every((s) => fake.includes(s)) && ['diff', 'board-sandbox', 'e2e-sandbox'].every((s) => eng.includes(s)), { fake, eng });
  const jobs = Object.fromEntries(wf.split(/^jobs:$/m)[1].split(/\n(?= {2}\w+:\n)/).map((b) => [(b.match(/^\s*(\w+):/) || [])[1], b]));
  const gate = { backend: 'python', fake: 'board', core: 'core', e2e: 'real', e2e2: 'real' };
  const loose = Object.keys(gate).filter((j) => !(jobs[j] || '').includes(`needs: board\n    if: needs.board.outputs.${gate[j]} == 'true'\n`) || !jobs[j].includes('FB_SUITES: ${{ needs.board.outputs.suites }}'));
  check('Validate: each job runs when its layer is needed, and only what is asked of it', loose.length === 0 && Object.keys(jobs).filter((j) => j !== 'undefined' && !gate[j]).sort().join(' ') === 'board hassfest marketplace mutants', { loose, jobs: Object.keys(jobs) });
  check('Validate: everything on main, by hand and by the clock; a pull request against its base, a branch against main',
    jobs.board.includes("BASE: ${{ github.event_name == 'pull_request' && 'HEAD^1' || (github.event_name == 'push' && github.ref != 'refs/heads/main' && startsWith(github.ref, 'refs/heads/')) && 'origin/main' || 'all' }}") && !jobs.board.includes('FB_SUITES'));
}

// 0.13.2: every op in CHECK_OPS (other than 'next', the default) has an explicit branch in _chkStepText()
{
  const { CHECK_OPS } = require('./lib/board-lib');
  const probSrc = readFront('ui/problems.js');
  const start = probSrc.indexOf('    _chkStepText(s) {');
  const body = balanced(probSrc, probSrc.indexOf('{', start));
  const missingOps = [...CHECK_OPS].filter((op) => op !== 'next' && !body.includes(`s.op === '${op}'`));
  check('every saved-check step op in CHECK_OPS is handled in _chkStepText', CHECK_OPS.size >= 10 && missingOps.length === 0, missingOps);
}

// Phase 2: lazy dashboard card loader (card-loader.js) stays tiny, local-only, admin-gated, and spec-compliant
{
  const loader = readFront('card-loader.js');
  const loaderCode = loader.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const loaderUrls = loaderCode.match(/\b(?:https?|wss?|ftp):\/\/[^\s'"`<>)]+/g) || [];
  const loaderNet = loaderCode.match(/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|Worker)\b/g) || [];
  const loaderImports = loaderCode.match(/\bimport\s*\([^)]*\)/g) || [];
  const ctorStart = loaderCode.indexOf('constructor()');
  const ctorBody = ctorStart >= 0 ? balanced(loaderCode, loaderCode.indexOf('{', ctorStart)) : '';
  check('card-loader.js is tiny (< 4 KB), has no outside URLs or network APIs, and only imports BOARD_URL',
    Buffer.byteLength(loader, 'utf8') < 4096
    && loaderUrls.length === 0
    && loaderNet.length === 0
    && loaderImports.length === 1 && loaderImports[0] === 'import(BOARD_URL)'
    && /const BOARD_URL = '\.\/functions-board\.js';/.test(loaderCode)
    && /if \(!h\.user\.is_admin\)/.test(loaderCode)
    && ctorBody.length > 0 && !/\bthis\.(style|setAttribute|classList|className|id)\b/.test(ctorBody),
    { bytes: Buffer.byteLength(loader, 'utf8'), loaderUrls, loaderNet, loaderImports, ctorBody });
}

// the notes for working on the board (CLAUDE.md, docs/dev/): each file listed in both indexes, and every file of the
// board they name is there (CLAUDE.md went on naming files that had been split)
{
  const dev = path.join(ROOT, 'docs', 'dev'), names = fs.readdirSync(dev).filter((f) => f.endsWith('.md') && f !== 'README.md'), bad = [];
  const text = { 'CLAUDE.md': fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8'), 'README.md': fs.readFileSync(path.join(dev, 'README.md'), 'utf8') };
  for (const f of names) { if (!text['CLAUDE.md'].includes(`](docs/dev/${f})`)) bad.push(`CLAUDE.md doesn't list ${f}`); if (!text['README.md'].includes(`](${f})`)) bad.push(`docs/dev/README.md doesn't list ${f}`); text[f] = fs.readFileSync(path.join(dev, f), 'utf8'); }
  for (const [f, t] of Object.entries(text)) for (const m of t.matchAll(/`((?:ui|lib)\/[\w/-]+\.js)`/g)) if (!fs.existsSync(path.join(FRONT, m[1]))) bad.push(`${f} names ${m[1]}`);
  check('the notes: each file of docs/dev/ is in both indexes, and every file of the board they name is there', names.length > 5 && bad.length === 0, [...new Set(bad)]);
}

// 0.21.0 the design scale (docs/design.md): sizes, spaces, corners, shadows and colors in the board's styles come
// from the tokens on :host (custom properties, wherever they're set, are the tokens). Nothing else is written by hand
// (enforced since 0.21.0, after every view moved onto the scale): a length in pixels (a hairline of 1 or 2 px aside;
// em and rem are relative to the text, so they're the text's own scale), a weight, a shadow or a color. The board's
// drawing (boxes, arrows, ports, hops, the minimap) keeps its geometry: its rules are left out (GEO).
{
  const strip = (v) => { let out = '', i = 0; while (i < v.length) { const k = v.indexOf('var(', i); if (k < 0) { out += v.slice(i); break; } out += v.slice(i, k); let d = 0, j = k + 3; for (; j < v.length; j++) { if (v[j] === '(') d++; else if (v[j] === ')' && --d === 0) break; } i = j + 1; } return out; };
  const KINDS = {
    type: /^font-size$/, weight: /^font-weight$/, space: /^(padding|margin|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/,
    radius: /^border(-(top|bottom)-(left|right))?-radius$/, shadow: /^box-shadow$/,
  };
  const GEO = /\.node|\.edges|\.port\b|\.mini|\.hop\b|\.fdot|\.flowx|\.grp\b|\bsvg\b/;
  const byHand = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].split('{').pop().trim();
    if (sel.startsWith(':host') || GEO.test(sel)) continue;
    for (const d of m[2].matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)) {
      const [, prop, val] = d, v = strip(val);
      if (prop.startsWith('--')) continue;
      const kind = Object.keys(KINDS).find((k) => KINDS[k].test(prop));
      const px = [...v.matchAll(/(^|[^\w.#-])-?(\d*\.?\d+)px\b/g)].filter((x) => Number(x[2]) > 2);
      const hit = kind === 'weight' ? /\b(\d{3}|bold)\b/.test(v) : kind === 'shadow' ? px.length || /rgba?\(|#[0-9a-f]{3,8}\b/i.test(v) : kind && px.length;
      if (hit || /#[0-9a-f]{3,8}\b|\brgba?\(/i.test(v)) byHand.push(`${sel.slice(0, 60)} { ${prop}:${val.trim()} }`);
    }
  }
  check('the board\'s styles are on the design scale: no size, space, corner, weight, shadow or color written by hand outside the tokens and the board\'s drawing', byHand.length === 0, byHand.slice(0, 20));
}

// 0.39.0b10 every class in the board's styles is one something draws: by its whole name, or built from its start (`d${depth}` in a class,
// `cmpr-${outcome}` anywhere). What a screen that was made over leaves behind stays in the styles for good otherwise. (A class only named in
// a :not() is one to opt out with.)
{
  const names = new Set([...css.replace(/:not\([^)]*\)/g, '').matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]));
  const drawn = allFiles.filter((f) => f.rel !== 'lib/styles.js').map((f) => f.text).join('\n'), words = new Set(drawn.match(/[a-zA-Z_][\w-]*/g));
  const starts = new Set([...drawn.matchAll(/['"` ]([a-zA-Z_]\w*-)(?:\$\{|['"] ?\+)/g)].map((m) => m[1]));
  for (const m of drawn.matchAll(/(?:class="|cls: ?[`'"]|className = [`'"])((?:[^"`$]|\$\{(?:[^{}]|\{[^{}]*\})*\})*)/g)) for (const x of m[1].matchAll(/(?:^|[\s}])([a-zA-Z_][\w-]*)\$\{/g)) starts.add(x[1]);
  const built = (c) => { for (let i = 1; i < c.length; i++) if (starts.has(c.slice(0, i))) return true; return false; };
  const left = [...names].filter((c) => !words.has(c) && !built(c));
  // (and no movement that nothing makes)
  left.push(...[...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]).filter((k) => !new RegExp('animation[^;}]*[ :,]' + k + '\\b').test(css)).map((k) => '@keyframes ' + k));
  check('0.39.0b10 every class in the board\'s styles is one something draws', names.size > 500 && left.length === 0, left);
}

// 0.39.0b10 what the board calls, it has: every this._name( is a method of core or of one of its parts, and every this._service.name( one of that
// service's. One renamed where it is and not where it is called is found by nothing until somebody presses that: coming back to Why? at the
// step that was picked. (The registry holds which part may call which, for the methods it finds.)
{
  const bare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1'), code = boardFiles.map((f) => ({ rel: f.rel, text: bare(f.text) }));
  const has = new Set(), made = new Map(), of = new Map(), gone = [];
  code.forEach((f) => {
    for (const m of f.text.matchAll(/^\s*(?:static )?(?:async )?(?:get |set )?(_\w+)\s*\(/gm)) has.add(m[1]);
    for (const m of f.text.matchAll(/this\.(_\w+)\s*=(?!=)/g)) has.add(m[1]);
    for (const m of f.text.matchAll(/this\.(_\w+)\s*=\s*new (\w+)\(/g)) made.set(m[1], m[2]);
  });
  allFiles.filter((f) => f.rel.startsWith('lib/')).forEach((f) => {
    for (const m of bare(f.text).matchAll(/^export class (\w+)[^{]*\{\n([\s\S]*?)^\}/gm)) of.set(m[1], new Set([...m[2].matchAll(/^\s*(?:static )?(?:async )?(?:get |set )?(\w+)\s*\(/gm), ...m[2].matchAll(/this\.(\w+)\s*=(?!=)/g)].map((x) => x[1])));
  });
  code.forEach((f) => {
    for (const m of f.text.matchAll(/this\.(_\w+)\(/g)) if (!has.has(m[1])) gone.push(`${m[1]} (${f.rel})`);
    for (const m of f.text.matchAll(/this\.(_\w+)\.(\w+)\(/g)) { const c = of.get(made.get(m[1])); if (c && !c.has(m[2])) gone.push(`${m[1]}.${m[2]} (${f.rel})`); }
  });
  check('0.39.0b10 every method the board calls is one it has, and every one of a service', has.size > 1500 && of.size > 8 && ['_sync', '_store', '_clock', '_dw'].every((x) => of.get(made.get(x))) && gone.length === 0, { n: has.size, classes: [...of.keys()], gone });
}

// 0.21.0 a name the components module gives (lib/kit.js) is never also a local name in a file that imports it: the edit
// check dialog's own `field` helper hid the shared one, and the dialog didn't open
{
  const KIT = ['btn', 'dialog', 'dialogFoot', 'field', 'row', 'section', 'seg', 'tabs', 'tag'];
  const hidden = [];
  boardFiles.forEach((f) => {
    const imp = ((f.text.match(/^import \{([^}]*)\} from '[^']*lib\/index\.js';/m) || [])[1] || '').split(',').map((x) => x.trim());
    KIT.filter((k) => imp.includes(k)).forEach((k) => {
      const decl = new RegExp(`(?:\\b(?:const|let|var)\\s+|,\\s*)${k}\\s*=(?!=)|\\(\\s*${k}\\s*[,)]\\s*=>|\\(\\s*[\\w\\s,]*,\\s*${k}\\s*\\)\\s*=>`);
      const code = f.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
      const m = code.match(decl);
      if (m) hidden.push(`${f.rel}: ${k} (${m[0].trim()})`);
    });
  });
  check('no local name hides one of the components the file imports from lib/kit.js', hidden.length === 0, hidden);
}

// 0.36.11 (J01) names in the components' text. A button's `text` is plain text that lib/kit.js escapes, so it is never
// escaped (or un-escaped) by hand: five buttons showed a name as markup because their callers forgot to, and one
// because unhtml() undid it. The components' other text arguments are still HTML: a name in one goes through esc() or
// an html`…` template, never as it is.
{
  const args = (text, re) => {
    const out = [];
    for (let m; (m = re.exec(text));) {
      let i = m.index + m[0].length, d = 1;
      const s = i;
      while (i < text.length && d) {
        const c = text[i];
        if (c === '{' || c === '(' || c === '[') d++;
        else if (c === '}' || c === ')' || c === ']') d--;
        else if (c === "'" || c === '"') { i++; while (text[i] !== c) { if (text[i] === '\\') i++; i++; } }
        else if (c === '`') { i++; let dd = 0; while (text[i] !== '`' || dd) { if (text[i] === '\\') i++; else if (text[i] === '$' && text[i + 1] === '{') { dd++; i++; } else if (text[i] === '}' && dd) dd--; i++; } }
        i++;
      }
      out.push({ fn: m[1], body: text.slice(s, i - 1), line: text.slice(0, m.index).split('\n').length });
    }
    return out;
  };
  // an argument's own expression: from `key:` to the next comma at its level
  const valueOf = (body, key) => {
    const m = new RegExp(`(?:^|[,{\\s])${key}:\\s*`).exec(body);
    if (!m) return null;
    let v = '', d = 0;
    for (let i = m.index + m[0].length; i < body.length; i++) {
      const c = body[i];
      if (c === "'" || c === '"' || c === '`') { const q = c; v += c; i++; while (body[i] !== q) { if (body[i] === '\\') { v += body[i]; i++; } v += body[i]; i++; } v += q; continue; }
      if ('{(['.includes(c)) d++;
      if ('})]'.includes(c)) d--;
      if ((c === ',' && d === 0) || d < 0) break;
      v += c;
    }
    return v.trim();
  };
  // what's left of an expression once everything escaped is taken out: esc(…) calls and html`…` templates
  const unescaped = (v) => {
    let out = '', i = 0;
    while (i < v.length) {
      const call = /^(esc\(|html`)/.exec(v.slice(i));
      if (!call || (i && /[\w.]/.test(v[i - 1]))) { out += v[i++]; continue; }
      i += call[0].length;
      if (call[0] === 'html`') { let dd = 0; while (i < v.length && (v[i] !== '`' || dd)) { if (v[i] === '$' && v[i + 1] === '{') dd++; else if (v[i] === '}' && dd) dd--; i++; } i++; continue; }
      let d = 1;
      while (i < v.length && d) { if (v[i] === '(') d++; else if (v[i] === ')') d--; i++; }
    }
    return out;
  };
  const NAME = /_nameOf\(|_fnName\(|_boxName\(|humanize\(|_tuneWord\(|\.(name|alias|title|friendly_name|description|name_by_user)\b(?!\()/;
  const RAW = { row: ['lead', 'title', 'sub', 'meta'], dialog: ['title', 'lead'], dialogOpen: ['title', 'lead'], dialogFoot: ['reason'], field: ['label', 'hint'], section: ['title'] };
  const byHand = [], bare = [];
  boardFiles.forEach((f) => {
    args(f.text, /\b(btn)\(\{|\b(?:primary): \{/g).forEach((c) => {
      const v = valueOf(c.body, 'text');
      if (v && /\b(esc|unhtml)\(/.test(v)) byHand.push(`${f.rel}:${c.line} text: ${v.slice(0, 90)}`);
    });
    args(f.text, /\b(row|dialog|dialogOpen|dialogFoot|field|section)\(\{/g).forEach((c) => {
      (RAW[c.fn] || []).forEach((k) => {
        const v = valueOf(c.body, k);
        if (v && NAME.test(unescaped(v))) bare.push(`${f.rel}:${c.line} ${c.fn}.${k}: ${v.slice(0, 90)}`);
      });
    });
  });
  const kit = readFront('lib/kit.js');
  check('a button\'s text is plain text, escaped by the button: no caller escapes or un-escapes it by hand', byHand.length === 0 && /markup != null \? markup : esc\(text\)/.test(kit), byHand);
  check('a name in a component\'s HTML argument (a row\'s title, a dialog\'s lead…) goes through esc() or html`…`', bare.length === 0, bare);
}

// 0.36.11 (J02, J03) one way to change things: a config saved from the board's views is saved over what its tool read.
// Every recorder save in a view names that (`{ on: … }`, checked by the Recorder on the read it takes its undo from),
// or goes through applyChanges (lib/change.js), which does. The arrow editor saved over whatever was there, and the
// notification builder over another script's config.
{
  const bare = [];
  boardFiles.forEach((f) => {
    for (const m of f.text.matchAll(/\brec\.saveConfig\(([^\n]*)/g)) if (!/\{ on: /.test(m[1])) bare.push(`${f.rel}:${f.text.slice(0, m.index).split('\n').length}`);
  });
  const change = readFront('lib/change.js');
  check('every config a view saves through a recorder is saved over what it read (on), or through applyChanges', bare.length === 0 && /rec\.saveConfig\(w\.dom, w\.id, w\.to, \{ on: w\.on \}\)/.test(change), bare);
}

// (0.37.1, a third review: 33) a release made by hand, from main as from a branch, goes out only for a commit Validate
// has passed on (from main, by hand, nothing checked it), and from main only for its tip
{
  const rel = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const block = (rel.match(/\n(\s+)if \[ "\$\{\{ github\.event_name \}\}" = "workflow_dispatch" \]; then\n([\s\S]*?)\n\1fi\n/g) || []).find((b) => !/refs\/heads\/main" \]; then/.test(b.split('\n')[1] || '')) || '';
  check('release.yml: by hand, from main or a branch, only a commit Validate passed on, and from main only its tip', /gh run list --workflow validate\.yml --commit "\$\(git rev-parse HEAD\)"/.test(block) && /select\(\.conclusion == "success"\)/.test(block) && /refs\/heads\/main" \] && \[ "\$\(git rev-parse origin\/main\)" != "\$\(git rev-parse HEAD\)" \]/.test(block), block);
}

// (0.38.0) a full release has short notes of its own, for the update Home Assistant offers; release.yml takes them
{
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'custom_components', 'functions_board', 'manifest.json'), 'utf8')).version, dir = path.join(ROOT, 'docs', 'releases');
  // (0.39.0b17: a pre-release too, which went out with a CHANGELOG section of 15,000 words.)
  const bad = [], job = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  if (!fs.existsSync(path.join(dir, v + '.md'))) bad.push('no docs/releases/' + v + '.md');
  for (const f of fs.readdirSync(dir)) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8'), ver = f.replace(/\.md$/, ''), last = s.trim().split('\n').pop();
    if (s.length > 4000) bad.push(f + ': too long (' + s.length + ')');
    if (!last.includes(`/blob/v${ver}/CHANGELOG.md`)) bad.push(f + ': its last line isn\'t the link to everything');
    // (shown outside the project: a link must be a whole address, at this version)
    for (const m of s.matchAll(/\]\(([^)]*)\)/g)) if (!m[1].startsWith(`https://github.com/ToolAndDieGuy/functions-board/blob/v${ver}/`) || !fs.existsSync(path.join(ROOT, m[1].split(`/blob/v${ver}/`)[1].split('#')[0]))) bad.push(f + ': ' + m[1]);
  }
  check('every version has its own short notes, ending in the link to everything that changed, and is published with nothing else', bad.length === 0 && /own = f"docs\/releases\/\{v\}\.md"/.test(job) && !/open\("CHANGELOG/.test(job), bad);
}

// (0.37.1b3) the oldest Home Assistant HACS offers the board to is the oldest the weekly run tests (FB_HA_MIN), and the
// docs say the same: HACS said 2026.11.0, which no run had ever tried
{
  const hacs = JSON.parse(fs.readFileSync(path.join(ROOT, 'hacs.json'), 'utf8')).homeassistant;
  const min = (fs.readFileSync(path.join(ROOT, 'tests', 'setup.sh'), 'utf8').match(/^FB_HA_MIN=(\S+)$/m) || [])[1];
  const said = ['README.md', 'docs/getting-started.md'].filter((f) => !fs.readFileSync(path.join(ROOT, f), 'utf8').includes(`Home Assistant **${min}** or newer`) && !fs.readFileSync(path.join(ROOT, f), 'utf8').includes(`Home Assistant ${min} or newer`));
  check('hacs.json\'s minimum Home Assistant is the one the weekly run tests (FB_HA_MIN), and the README and Getting started say it', !!min && hacs === min && said.length === 0, { hacs, min, said });
}

// (0.39.0b8) HACS installs a release from its zip: the one hacs.json names is the one the release job makes, and it goes up
// with the release, whichever kind it is (a version without it can't be installed). It is made from this commit here
{
  const hacs = JSON.parse(fs.readFileSync(path.join(ROOT, 'hacs.json'), 'utf8')), rel = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const made = rel.match(/gh release create "v\$v" (\S+)/g) || [];
  check('release.yml: every release is published with the zip hacs.json names, made and compared before it', hacs.zip_release === true && made.length === 2 && made.every((x) => x.endsWith(' ' + hacs.filename)) && rel.indexOf('scripts/release_zip.py') > 0 && rel.indexOf('scripts/release_zip.py') < rel.indexOf('gh release create'), { hacs, made });
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fbzip-')), cp = require('child_process');
  const ver = JSON.parse(cp.execFileSync('git', ['show', 'HEAD:custom_components/functions_board/manifest.json'], { cwd: ROOT }).toString()).version;
  const run = (v) => { try { return cp.execFileSync('python3', ['scripts/release_zip.py', v, dir], { cwd: ROOT, stdio: 'pipe' }).toString(); } catch (e) { return 'refused: ' + String(e.stderr || e).trim(); } };
  const ok = run(ver), other = run('9.9.9');
  check('the zip HACS installs is the integration\'s folder at this commit, and one of another version is refused', /^functions_board\.zip: \d+ entries/.test(ok) && /^refused: .*its manifest says/.test(other), { ok, other });
  fs.rmSync(dir, { recursive: true, force: true });
}

// (0.39.0b11) the board names days in the home's zone, so a test names one with the fake's day(): by the clock of the machine it runs on it
// was right for nineteen hours of the day, and failed on GitHub for the other five
{
  const dir = path.join(ROOT, 'tests', 'board'), own = /new Date\(\)\.toISOString\(\)\.slice\(0, ?10\)|\.getFullYear\(\)|\.getDate\(\)/;
  const bad = fs.readdirSync(dir).filter((f) => /\.test\.js$/.test(f) || f === 'fake-ha.js').filter((f) => own.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  check('no board test names a day by the clock of the machine it runs on (fake.day)', bad.length === 0, bad);
  // (0.39.0b16) ... nor a time of one with the zone's offset written out (fake.hourOf): New York's winter one stood in six tests, right until March
  const off = /T\d\d:\d\d(:\d\d)?[-+](0[1-9]|1\d):\d\d/;
  const written = fs.readdirSync(dir).filter((f) => /\.js$/.test(f)).filter((f) => off.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  check('0.39.0b16 no board test writes out how far the home is from Greenwich (fake.hourOf)', written.length === 0, written);
}

// (0.39.0b11) HACS offers the first release of GitHub's list, which goes by the day of a release's commit and, within a day, by version with
// its end as text. The job asks before it publishes. What each case came to is what GitHub did
{
  const cp = require('child_process'), rel = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const L = (...l) => JSON.stringify(l.map(([tag_name, created_at]) => ({ tag_name, created_at })));
  const ask = (v, at, list) => { try { return cp.execFileSync('python3', ['scripts/release_order.py', v, at], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'], input: list }).toString().trim(); } catch (e) { return 'refused: ' + String(e.stderr || e).trim(); } };
  const nines = [['v0.39.0b9', '2026-12-28T07:58:58Z'], ['v0.39.0b8', '2026-12-28T01:47:20Z'], ['v0.38.2', '2026-12-25T00:13:28Z']];
  const said = {
    b10: ask('0.39.0b10', '2026-12-28T12:32:07-05:00', L(...nines)),   // published on the 29th, and under b9 and b8
    evening: ask('0.39.0b10', '2026-12-28T19:05:00-05:00', L(...nines)),   // the 29th in UTC
    after: ask('0.39.0b11', '2026-12-29T10:00:00Z', L(['v0.39.0b10', '2026-12-29T00:05:00Z'], ...nines)),
    full: ask('0.39.0', '2026-12-29T12:00:00Z', L(['v0.39.0b11', '2026-12-29T10:00:00Z'])), third: ask('0.38.10', '2026-12-29T12:00:00Z', L(['v0.38.9', '2026-12-29T10:00:00Z'])),
    older: ask('0.38.3', '2026-12-29T12:00:00Z', L(['v0.39.0b11', '2026-12-29T10:00:00Z'])),
  };
  const first = (x) => / will be the first of the list$/.test(x);
  check('a version that GitHub would list under an older one is refused before it is published', /^refused: .*would be under v0\.39\.0b9, v0\.39\.0b8 /.test(said.b10) && /^refused: .*would be under v0\.39\.0b11 /.test(said.older) && [said.evening, said.after, said.full, said.third].every(first), said);
  const at = rel.indexOf('python3 scripts/release_order.py "$v" "$(git show -s --format=%cI HEAD)"');
  check('release.yml asks that before it makes anything', at > 0 && at < rel.indexOf('python3 scripts/release_zip.py') && at < rel.indexOf('gh release create') && /release_order\.py[^\n]*\|\| \{ [^\n]*exit 1; \}/.test(rel), at);
}

{
  // (0.38.0rc9) the Blueprints page's list is the blueprint files themselves: each file, whole, is in the module
  // (scripts/gen_blueprints.py writes it), and nothing else is
  const dir = path.join(ROOT, 'blueprints', 'automation', 'functions_board');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort();
  const mod = fs.readFileSync(path.join(ROOT, 'custom_components', 'functions_board', 'frontend', 'lib', 'blueprints.js'), 'utf8');
  const list = JSON.parse('[' + mod.slice(mod.indexOf('[') + 1, mod.lastIndexOf(']')).trim().replace(/,\s*$/, '') + ']');
  const off = files.filter((f) => { const b = list.find((x) => x.file === f); return !b || b.text !== fs.readFileSync(path.join(dir, f), 'utf8'); });
  check('the Blueprints page has every blueprint file as it is (run scripts/gen_blueprints.py after changing one)', files.length >= 5 && list.length === files.length && off.length === 0, { off, files: files.length, list: list.length });
}

// ---- 0.39.0b9: what ended five causes of wrong answers, kept so (docs/dev/structure.md)
{
  // a name two library modules export is one that lib/index.js passes on from neither, without a word
  const idx = readFront('lib/index.js'), by = new Map();
  [...idx.matchAll(/^export \* from '\.\/([^']+)';/gm)].map((m) => m[1]).forEach((rel) => {
    const text = readFront('lib/' + rel), names = [...text.matchAll(/^export (?:async )?(?:function\*?|class|const|let|var) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])
      .concat([...text.matchAll(/^export (?:const|let) \{([^}]*)\}/gm)].flatMap((m) => m[1].split(',').map((x) => x.split(':').pop().trim())), [...text.matchAll(/^export \{([^}]*)\}/gm)].flatMap((m) => m[1].split(',').map((x) => x.split(' as ').pop().trim())));
    names.filter(Boolean).forEach((n) => by.set(n, (by.get(n) || new Set()).add(rel)));
  });
  const twice = [...by].filter(([, l]) => l.size > 1).map(([n, l]) => `${n}: ${[...l].join(', ')}`);
  check('0.39.0b9 a name lib/index.js passes on is exported by one module (by two, it is passed on from neither)', by.size > 500 && twice.length === 0, { n: by.size, twice });

  // the limits: one set of numbers, in the page and in the integration
  const CP = path.join(ROOT, 'custom_components', 'functions_board'), py = (f) => fs.readFileSync(path.join(CP, f), 'utf8'), num = (t) => JSON.parse(t.replace(/(\w)_(?=\d)/g, '$1'));
  const ofPy = (name) => num((py('const.py').match(new RegExp(`^${name}: Final = (\\{.*\\}|[\\d_]+)`, 'm')) || [])[1] || 'null');
  const lim = readFront('lib/limits.js'), ofJs = (name) => new Function('return ' + ((lim.match(new RegExp(`^export const ${name} = (\\{.*\\});`, 'm')) || [])[1] || 'null'))();
  const L = { js: [ofJs('CHECK_MAX'), ofJs('LAYOUT_MAX')], py: [ofPy('CHECK_PARTS_MAX'), ofPy('LAYOUT_PARTS_MAX')] };
  check('0.39.0b9 how much a check and a layout may hold is the same in the page (lib/limits.js) and in the integration (const.py)', !!L.js[0] && !!L.js[1] && JSON.stringify(L.js) === JSON.stringify(L.py), L);
  const giv = { js: +((lim.match(/^export const GIVEN_MAX = (\d+);/m) || [])[1] || 0), py: ofPy('MAX_GIVEN') };
  check('0.39.0b11 ... and how much one run can have been given and still be told', giv.js > 0 && giv.js === giv.py, giv);

  // (0.39.0b11, U01) which answers the sandbox gives: one number on both sides, or no answer of a check is kept at all
  const ans = { js: (readFront('lib/sandbox/checks.js').match(/^export const ANSWERS = (\d+);/m) || [])[1], py: (py('const.py').match(/^CHECK_ANSWERS = (\d+)$/m) || [])[1] };
  check('0.39.0b11 the number of the sandbox\'s answers is the same in the page (ANSWERS) and in the integration (CHECK_ANSWERS)', !!ans.js && ans.js === ans.py, ans);

  // (0.39.0b11, U06 U08 U10) two lists of moments are paired in one place on each side (lib/pairs.js, pairs.py; one set of cases,
  // tests/shared/pairs.json): by what both name first, then the nearest one to one. Four places did it with a loop of their own, each
  // taking whatever was near enough, and a run got another's ending. What holds one moment against one other is named here, with why
  const NEAR = { 'ui/debug.js': 1 /* a test heard back from the logbook, against the tests done here */, 'heard.py': 1 /* the very same message, heard for a second automation */ };
  const nearJs = mainFiles.map((f) => [f.rel, (f.text.replace(/^\s*\/\/.*$/gm, '').match(/Math\.abs\([^;\n]*?\.(?:t|at|when)\b[^;\n]*?\)\s*<=?/g) || []).length]).filter(([f, n]) => n && f !== 'lib/pairs.js' && NEAR[f] !== n);
  const nearPy = fs.readdirSync(CP).filter((f) => f.endsWith('.py') && f !== 'pairs.py').map((f) => [f, (py(f).replace(/^\s*#.*$/gm, '').match(/\babs\([^\n]*?(?:\["t"\]|\bt\b|when)[^\n]*?\)\s*<=?/g) || []).length]).filter(([f, n]) => n && NEAR[f] !== n);
  check('0.39.0b11 moments are paired by lib/pairs.js and pairs.py alone', nearJs.length === 0 && nearPy.length === 0, { nearJs, nearPy });

  // (0.39.0b16, an outside review) whether all a run went by was known is said in one place (lib/sandbox/known.js): what the engine notes
  // of it (leaned, unanswered) is read there and nowhere else. It was the check's own, and Explore, the rules it offers and a recorded check
  // each called a run good without asking
  const knows = mainFiles.filter((f) => /\.(leaned|unanswered)\b/.test(f.text.replace(/^\s*\/\/.*$/gm, ''))).map((f) => f.rel).filter((f) => !/^lib\/sandbox\/engine(_\w+)?\.js$/.test(f));
  check('0.39.0b16 whether all a run went by was known is said by lib/sandbox/known.js alone', knows.join() === 'lib/sandbox/known.js', knows);
  // ... and what is only drawn, or offered to be done, is read with shown(): get() notes what isn't known as gone by, and that is for whoever
  // answers from it. (A panel that listed a thing's attributes made the run it showed one that couldn't be told)
  const ANSWERS_BY = ['checks', 'compare', 'engine', 'outcome'];
  const gets = mainFiles.filter((f) => /\beng\.get\(/.test(f.text.replace(/^\s*\/\/.*$/gm, '')) || (/^lib\/sandbox\/engine_/.test(f.rel) && /\bthis\.get\(/.test(f.text))).map((f) => f.rel).filter((f) => !ANSWERS_BY.some((x) => f === `lib/sandbox/${x}.js`));
  check('0.39.0b16 a screen reads the sandbox without a mark on the run: with shown(), never get()', gets.length === 0 && mainFiles.some((f) => /^ui\/sandbox\//.test(f.rel) && /\beng\.shown\(/.test(f.text)), gets);

  // (0.39.0b16) a suite that ends its own process loses the checks its runner had yet to start: two were written, and had never run
  const ends = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js') && f !== 'static.test.js' && /\bprocess\.exit\(/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
  check('0.39.0b16 no Node suite ends itself: it ends once its last check has run', ends.length === 0, ends);
  // (0.39.0b16) a run's variables are in its log only where they were asked for (full), and no search asks: what is read of a line anywhere but in the
  // sandbox's own list of them is something every line has. (What a time or an event set off was read from them, and was nobody's)
  const varsBy = mainFiles.filter((f) => /\be\.vars\b/.test(f.text.replace(/^\s*\/\/.*$/gm, ''))).map((f) => f.rel);
  check('0.39.0b16 a run\'s variables are read by the sandbox\'s own list alone', varsBy.join() === 'ui/sandbox/panes.js', varsBy);
  // (0.39.0b16) what came of a run is said by the judge (lib/sandbox/judge.js), in one word that is read and never worked out again: a screen that
  // played a check or held a run to a rule by itself forgot something another had thought of, once for each screen (an outside audit, 3 to 5)
  const HEARS = { runCheck: ['checks', 'compare', 'judge'], playCheck: ['checks', 'compare'], cmpRun: ['compare', 'judge'], runRule: ['checks', 'compare', 'judge', 'rules', 'suggest'], evidenceComplete: ['checks', 'judge', 'known', 'reach', 'suggest'], rowSays: ['checks', 'rules'] };
  const hears = mainFiles.flatMap((f) => { const t = f.text.replace(/^\s*\/\/.*$/gm, ''); return Object.entries(HEARS).filter(([w, ok]) => new RegExp('\\b' + w + '\\(').test(t) && !ok.some((x) => f.rel === `lib/sandbox/${x}.js`)).map(([w]) => f.rel + ' ' + w); });
  check('0.39.0b16 no screen says for itself what came of a run: it asks the judge', hears.length === 0 && mainFiles.some((f) => /_judge\.open\(/.test(f.text)), hears);
  const words = mainFiles.filter((f) => /^(ui\/|board-core)/.test(f.rel) && /\.ok \? '\w+' : \w+(?:\.\w+)*\.unsure\b|\.unsure(?:\.length)? \? '\w+' : \w+(?:\.\w+)*\.ok\b|!\w+\.ok && !?\w+\.unsure\b/.test(f.text)).map((f) => f.rel);
  check('0.39.0b16 ... and reads its word (says), never works one out from what else it was told', words.length === 0, words);

  // the board's own data (its functions, their layouts, saved checks and rules): one door on each side
  const oldSends = mainFiles.filter((f) => /functions_board\/(?:set_checks|set_layout|set_functions)\b/.test(f.text)).map((f) => f.rel);
  const doors = mainFiles.filter((f) => /type: 'functions_board\/change'/.test(f.text)).map((f) => f.rel);
  const setsHere = mainFiles.filter((f) => f.rel !== 'lib/boardsync.js' && /(?:_data|\bd)\.checks(?:\[[^\]]+\])?\s*=(?!=)|delete (?:this\.)?_?d(?:ata)?\.checks/.test(f.text)).map((f) => f.rel);
  check('0.39.0b9 in the page only lib/boardsync.js asks for a change of the board\'s own data, and only it touches the saved checks held', oldSends.length === 0 && doors.join() === 'lib/boardsync.js' && setsHere.length === 0, { oldSends, doors, setsHere });
  const pys = fs.readdirSync(CP).filter((f) => f.endsWith('.py')), writes = /\bboard\.data\s*=(?!=)|\bchecks\.by_label(?:\[[^\]]+\])?\s*=(?!=)|\.data\["(?:functions|layouts)"\](?:\[[^\]]+\])?\s*=(?!=)/;
  const pyDoors = pys.filter((f) => writes.test(py(f)));
  check('0.39.0b9 ... and in the integration only boarddata.py makes one (it is read, once, as it starts: __init__.py)', pyDoors.sort().join() === '__init__.py,boarddata.py', pyDoors);

  // the time an answer is given as is when it was read, never when it was drawn
  const DRAWS = /^ {4}(?:async )?(_\w*(?:Draw|Html|Sec|Pane)|_render\w*)\([^)]*\) \{([\s\S]*?)^ {4}\},?$/gm;
  const stamped = boardFiles.flatMap((f) => [...f.text.matchAll(DRAWS)].filter((m) => /\bat: Date\.now\(\)|\.(?:at|read|when) = Date\.now\(\)/.test(m[2])).map((m) => `${f.rel}: ${m[1]}`));
  const nDraws = boardFiles.reduce((n, f) => n + [...f.text.matchAll(DRAWS)].length, 0);
  check('0.39.0b9 nothing that draws stamps a time: how old an answer is comes from when it was read', nDraws > 100 && stamped.length === 0, { nDraws, stamped });

  // which day it is: lib/times.js (the sandbox has its home's own clock: lib/sandbox/values.js)
  const days = mainFiles.filter((f) => !['lib/times.js', 'lib/sandbox/values.js'].includes(f.rel) && /\.get(?:Date|Day|Month|FullYear|Hours)\(\)|toLocale(?:Date|Time)String\(/.test(f.text)).map((f) => f.rel);
  check('0.39.0b9 what day it is, today and yesterday are worked out in lib/times.js alone, in the zone they are written in', days.length === 0, days);
  // ... and none is cut out of a time's UTC text, which is another day in the evening: a snapshot's file and the diagnostics had tomorrow
  // in their names (dayList adds days to one it is given)
  const cut = mainFiles.filter((f) => !['lib/times.js', 'lib/activity.js'].includes(f.rel) && /toISOString\(\)\s*\.(?:slice|substr|split|replace)/.test(f.text)).map((f) => f.rel);
  check('0.39.0b10 no day is cut out of a time in UTC', cut.length === 0, cut);
  // a file saved on this device: four parts each had the same five lines
  const saves = mainFiles.filter((f) => /createObjectURL|\.download = /.test(f.text)).map((f) => f.rel);
  check('0.39.0b10 a file is saved on this device in one way, core\'s _saveFile', saves.join() === 'board-core.js', saves);
}

// (0.39.3) to deploy is the whole function's: one button, on the bar over its board. Every other screen that shows an edit saves it (asked for three
// times, and each time a screen had the word again)
{
  const at = boardFiles.flatMap((f) => [...f.text.matchAll(/act: 'tune-save'|data-act="tune-save"|T\('tune_save'\)/g)].map((m) => [f.rel, m[0]].join(' ')));
  check('0.39.3 Deploy is one button, on the bar over the board', at.length === 2 && at.every((x) => x.startsWith('ui/tune/deploy.js ')), at);
  const ends = ['dft_ask_h', 'dft_ask_go', 'tune_save', 'tune_saved', 'tune_saved_fn'], said = [...readFront('lib/i18n.js').matchAll(/^ {4}(\w+): (.*)$/gm)].filter((m) => /\bDeploy/.test(m[2]) && !ends.includes(m[1])).map((m) => m[1]);
  check('0.39.3 ... and no other text has the word for a button', said.length === 0, said);
}

// a view recorded in tests/board/snapshots begins with its styles, as a hash (snapshots.test.js): a style changed and the views not recorded
// again failed all of them, eleven minutes into the board's suites
{
  const { STYLE } = require('./lib/board-lib'), dir = path.join(__dirname, 'board', 'snapshots');
  let h = 2166136261;
  for (let i = 0; i < STYLE.length; i++) { h ^= STYLE.charCodeAt(i); h = Math.imul(h, 16777619); }
  const now = `style {${STYLE.length} chars, #${(h >>> 0).toString(16)}}`, views = fs.readdirSync(dir).filter((f) => f.endsWith('.txt'));
  const old = views.filter((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')[0] !== now);
  check('0.39.0b10 the recorded views have the styles as they are now (else: FB_SNAP_UPDATE=1 FB_SUITE=snapshots, and read the diff)', views.length > 30 && old.length === 0, { views: views.length, old: old.slice(0, 5) });
}
