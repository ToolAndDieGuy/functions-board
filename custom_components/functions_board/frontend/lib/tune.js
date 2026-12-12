import { canon, EXACT_RE, TPL_RE, humanize, toList } from './constants.js';
import { T } from './i18n.js';
import { actSummary, condSummary, fmtDiffDur, trigSummary } from './ver_diff.js';

/* ---------- Tune panel pure library (0.24.0) ----------
   Lossless in-place config inspection, path-based patching, blueprint input descriptors,
   and client-side !input expansion. Never mutates or re-serializes untouched keys. */

const DUR_KEYS = new Set(['days', 'hours', 'minutes', 'seconds', 'milliseconds']);
const TUNE_DATA_NUMS = new Set([
  'brightness_pct', 'brightness', 'kelvin', 'color_temp', 'temperature',
  'target_temp_high', 'target_temp_low', 'position', 'percentage',
  'volume_level', 'value', 'transition',
]);
const BRANCH_KEYS = new Set([
  'then', 'else', 'choose', 'default', 'parallel', 'sequence',
  'conditions', 'if', 'while', 'until', 'wait_for_trigger',
]);

const isObj = (v) => !!(v && typeof v === 'object' && !Array.isArray(v));
const isTpl = (v) => typeof v === 'string' && TPL_RE.test(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function pathKey(path) {
  return JSON.stringify(path);
}

export function getAt(obj, path) {
  let cur = obj;
  for (const k of path) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}

// Parse a Home Assistant duration ({days, hours, minutes, seconds}, "HH:MM:SS", or seconds) into { h, m, s, kind }.
// Returns null for templates or unparseable values so they stay untouched.
export function parseDur(v) {
  // The drawer edits whole seconds. Leave sub-second durations to the native editor
  // instead of silently rounding them when someone changes just the minutes.
  if (v == null || v === '') return null;
  let total = null;
  let kind = 'object';
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
    total = v;
    kind = 'number';
  } else if (typeof v === 'string') {
    if (TPL_RE.test(v)) return null;
    const s = v.trim();
    const m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) {
      total = (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
      kind = 'hms';
    } else if (/^\d+(\.\d+)?$/.test(s)) {
      total = +s;
      kind = 'numstr';
    } else return null;
  } else if (isObj(v)) {
    const keys = Object.keys(v);
    if (!keys.length || keys.some((k) => !DUR_KEYS.has(k))) return null;
    for (const k of keys) {
      const val = v[k];
      if (val == null || val === '') continue;
      if (typeof val === 'string' && TPL_RE.test(val)) return null;
      if (!Number.isFinite(+val) || +val < 0) return null;
    }
    const d = +(v.days || 0), h = +(v.hours || 0), mi = +(v.minutes || 0), sc = +(v.seconds || 0), ms = +(v.milliseconds || 0);
    total = d * 86400 + h * 3600 + mi * 60 + sc + ms / 1000;
    kind = 'object';
  } else return null;
  if (!Number.isSafeInteger(total) || total < 0) return null;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return { h, m, s, kind };
}

// Convert { h, m, s } back into the original HA duration representation so edits stay minimally invasive.
export function formatDurBack(hms, orig) {
  const rawH = Math.max(0, Math.floor(+(hms && hms.h) || 0));
  const rawM = Math.max(0, Math.floor(+(hms && hms.m) || 0));
  const rawS = Math.max(0, Math.floor(+(hms && hms.s) || 0));
  const total = rawH * 3600 + rawM * 60 + rawS;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (typeof orig === 'number') return total;
  if (typeof orig === 'string') {
    if (/^\d+(\.\d+)?$/.test(orig.trim())) return String(total);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  if (isObj(orig)) {
    const out = {};
    let rem = total;
    if ('days' in orig) {
      const days = Math.floor(rem / 86400);
      rem %= 86400;
      if (days || 'days' in orig) out.days = days;
    }
    const oh = Math.floor(rem / 3600); rem %= 3600;
    const om = Math.floor(rem / 60);
    const os = rem % 60;
    if (oh || 'hours' in orig) out.hours = oh;
    if (om || 'minutes' in orig) out.minutes = om;
    if (os || 'seconds' in orig) out.seconds = os;
    if (!Object.keys(out).length) out.seconds = 0;
    return out;
  }
  const out = {};
  if (h) out.hours = h;
  if (m) out.minutes = m;
  if (s || (!h && !m)) out.seconds = s;
  return out;
}

// Losslessly apply path-based edits onto a deep clone of origCfg.
// Empty edits return an exact structural clone of origCfg.
export function tuneApply(origCfg, edits) {
  const out = clone(origCfg);
  if (!out || typeof out !== 'object' || !edits) return out;
  const list = Array.isArray(edits) ? edits : Object.values(edits);
  for (const e of list) {
    if (!e || !Array.isArray(e.path) || !e.path.length) continue;
    let cur = out;
    let ok = true;
    for (let i = 0; i < e.path.length - 1; i++) {
      const k = e.path[i];
      if (cur == null || typeof cur !== 'object') { ok = false; break; }
      if (cur[k] == null && i === 1 && e.path[0] === 'use_blueprint' && k === 'input' && isObj(cur)) {
        cur[k] = {};
      }
      cur = cur[k];
    }
    if (!ok || cur == null || typeof cur !== 'object') continue;
    const leaf = e.path[e.path.length - 1];
    if (e.del || e.op === 'del') delete cur[leaf];
    else cur[leaf] = clone(e.value);
  }
  return out;
}

function directRefs(node, out) {
  if (!node || typeof node !== 'object') return;
  const addEnt = (v) => {
    toList(v).forEach((x) => {
      if (typeof x === 'string' && EXACT_RE.test(x) && !out.includes(x)) out.push(x);
    });
  };
  addEnt(node.entity_id);
  if (isObj(node.target)) {
    addEnt(node.target.entity_id);
    toList(node.target.device_id).forEach((d) => {
      if (typeof d === 'string' && d && !out.includes('device:' + d)) out.push('device:' + d);
    });
  }
  if (typeof node.device_id === 'string' && node.device_id && !out.includes('device:' + node.device_id)) {
    out.push('device:' + node.device_id);
  }
  if (isObj(node.data)) addEnt(node.data.entity_id);
  if (typeof node.scene === 'string' && EXACT_RE.test(node.scene) && !out.includes(node.scene)) out.push(node.scene);
  const svc = typeof node.action === 'string' ? node.action : typeof node.service === 'string' ? node.service : null;
  if (svc && svc.startsWith('script.') && svc !== 'script.turn_on' && svc !== 'script.turn_off' && svc !== 'script.reload') {
    if (!out.includes(svc)) out.push(svc);
  }
}

function directTemplates(node, prefix, out) {
  if (typeof node === 'string') {
    if (TPL_RE.test(node)) out.push({ place: prefix || T('tune_tpl'), template: node });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((x, i) => directTemplates(x, `${prefix}[${i}]`, out));
    return;
  }
  if (!isObj(node)) return;
  for (const [k, v] of Object.entries(node)) {
    if (BRANCH_KEYS.has(k)) continue;
    const place = prefix ? `${prefix} · ${k}` : k;
    if (typeof v === 'string') {
      if (TPL_RE.test(v)) out.push({ place, template: v });
    } else if (v && typeof v === 'object') {
      directTemplates(v, place, out);
    }
  }
}

const isNumVal = (v) => (typeof v === 'number' && Number.isFinite(v))
  || (typeof v === 'string' && !TPL_RE.test(v) && /^-?\d+(\.\d+)?$/.test(v.trim()));
const isScalarState = (v) => (typeof v === 'string' && !TPL_RE.test(v)) || (typeof v === 'number' && Number.isFinite(v));
const isTimeStr = (v) => typeof v === 'string' && !TPL_RE.test(v) && (/^\d{1,2}:\d{2}(:\d{2})?$/.test(v.trim()) || EXACT_RE.test(v.trim()));

function stepFields(section, node, path) {
  const fields = [];
  if (!isObj(node)) return fields;
  const push = (relPath, key, kind, label, value, orig = value) => {
    const full = path.concat(relPath);
    fields.push({ id: pathKey(full), path: full, key, kind, label, value, orig });
  };
  if (section === 'trigger') {
    const kind = node.trigger || node.platform || '';
    if (typeof node.entity_id === 'string' && EXACT_RE.test(node.entity_id)) {
      push(['entity_id'], 'entity_id', 'entity', T('tune_f_entity'), node.entity_id);
    }
    if ('from' in node && isScalarState(node.from)) push(['from'], 'from', 'state', T('tune_f_from'), String(node.from), node.from);
    if ('to' in node && isScalarState(node.to)) push(['to'], 'to', 'state', T('tune_f_to'), String(node.to), node.to);
    if ('above' in node && isNumVal(node.above)) push(['above'], 'above', 'number', T('tune_f_above'), +node.above, node.above);
    if ('below' in node && isNumVal(node.below)) push(['below'], 'below', 'number', T('tune_f_below'), +node.below, node.below);
    if ('for' in node && parseDur(node.for)) push(['for'], 'for', 'duration', T('tune_f_for'), parseDur(node.for), node.for);
    if (kind === 'time' && isTimeStr(node.at)) push(['at'], 'at', 'time', T('tune_f_at'), node.at.trim(), node.at);
    if (kind === 'sun' && typeof node.offset === 'string' && !isTpl(node.offset)) push(['offset'], 'offset', 'text', T('tune_f_offset'), node.offset, node.offset);
  } else if (section === 'condition') {
    const kind = node.condition || '';
    if (typeof node.entity_id === 'string' && EXACT_RE.test(node.entity_id)) {
      push(['entity_id'], 'entity_id', 'entity', T('tune_f_entity'), node.entity_id);
    }
    if ('state' in node && isScalarState(node.state)) push(['state'], 'state', 'state', T('tune_f_state'), String(node.state), node.state);
    if ('above' in node && isNumVal(node.above)) push(['above'], 'above', 'number', T('tune_f_above'), +node.above, node.above);
    if ('below' in node && isNumVal(node.below)) push(['below'], 'below', 'number', T('tune_f_below'), +node.below, node.below);
    if ('for' in node && parseDur(node.for)) push(['for'], 'for', 'duration', T('tune_f_for'), parseDur(node.for), node.for);
    if ((kind === 'time' || kind === 'sun') && isTimeStr(node.after)) push(['after'], 'after', 'time', T('tune_f_after'), node.after.trim(), node.after);
    if ((kind === 'time' || kind === 'sun') && isTimeStr(node.before)) push(['before'], 'before', 'time', T('tune_f_before'), node.before.trim(), node.before);
  } else if (section === 'action') {
    if ('delay' in node && parseDur(node.delay)) push(['delay'], 'delay', 'duration', T('tune_f_delay'), parseDur(node.delay), node.delay);
    if ('timeout' in node && parseDur(node.timeout)) push(['timeout'], 'timeout', 'duration', T('tune_f_timeout'), parseDur(node.timeout), node.timeout);
    if (isObj(node.target) && typeof node.target.entity_id === 'string' && EXACT_RE.test(node.target.entity_id)) {
      push(['target', 'entity_id'], 'entity_id', 'entity', T('tune_f_target'), node.target.entity_id);
    } else if (typeof node.entity_id === 'string' && EXACT_RE.test(node.entity_id)) {
      push(['entity_id'], 'entity_id', 'entity', T('tune_f_target'), node.entity_id);
    }
    if (isObj(node.data)) {
      for (const [k, v] of Object.entries(node.data)) {
        if (k === 'duration' && parseDur(v)) push(['data', k], k, 'duration', humanize(k), parseDur(v), v);
        else if (TUNE_DATA_NUMS.has(k) && isNumVal(v)) push(['data', k], k, 'number', humanize(k), +v, v);
      }
    }
    if (isObj(node.repeat) && isNumVal(node.repeat.count)) {
      push(['repeat', 'count'], 'count', 'number', T('tune_f_count'), +node.repeat.count, node.repeat.count);
    }
  }
  return fields;
}

function stepSummary(section, node, nm) {
  let base = section === 'trigger' ? trigSummary(node, nm) : section === 'condition' ? condSummary(node, nm) : actSummary(node, nm);
  if (isObj(node)) {
    if ((section === 'trigger' || section === 'condition') && node.for != null) {
      const d = fmtDiffDur(node.for);
      if (d) base = T('tune_for_tail', { what: base, dur: d });
    }
    if (section === 'action' && node.timeout != null) {
      const d = fmtDiffDur(node.timeout);
      if (d) base = T('tune_timeout_tail', { what: base, dur: d });
    }
  }
  return base;
}

// Inspect an automation or script config for the Tune panel without mutating it.
export function tuneInspect(cfg, opts = {}) {
  const c = isObj(cfg) ? cfg : {};
  const isScript = !!opts.isScript;
  const nm = opts.nameOf || ((x) => x);
  const broken = opts.brokenSet || new Set();
  const bp = isObj(c.use_blueprint) && typeof c.use_blueprint.path === 'string' ? c.use_blueprint : null;
  const steps = [];

  const visit = (section, node, path, depth, branch) => {
    const canToggle = isObj(node);
    const refs = [];
    directRefs(node, refs);
    const templates = [];
    directTemplates(node, '', templates);
    const fields = stepFields(section, node, path);
    steps.push({
      id: pathKey(path),
      section,
      path,
      depth,
      branch: branch || '',
      canToggle,
      enabled: canToggle ? node.enabled !== false : true,
      origEnabled: canToggle && 'enabled' in node ? node.enabled : undefined,
      summary: stepSummary(section, node, nm),
      refs,
      brokenRefs: refs.filter((r) => broken.has(r)),
      templates,
      fields,
    });
    if (!isObj(node)) return;
    const walkList = (subSec, val, subPath, br) => {
      if (Array.isArray(val)) val.forEach((item, i) => visit(subSec, item, subPath.concat([i]), depth + 1, br));
      else if (val != null && (typeof val === 'object' || typeof val === 'string')) visit(subSec, val, subPath, depth + 1, br);
    };
    if (section === 'condition') {
      if (node.conditions != null) walkList('condition', node.conditions, path.concat(['conditions']), '');
      return;
    }
    if (section === 'action') {
      if (node.if != null) walkList('condition', node.if, path.concat(['if']), T('tune_br_if'));
      if (node.then != null) walkList('action', node.then, path.concat(['then']), T('tune_br_then'));
      if (node.else != null) walkList('action', node.else, path.concat(['else']), T('tune_br_else'));
      if (node.choose != null) {
        const ch = Array.isArray(node.choose) ? node.choose : [node.choose];
        ch.forEach((opt, i) => {
          const optPath = Array.isArray(node.choose) ? path.concat(['choose', i]) : path.concat(['choose']);
          const br = T('tune_br_opt', { n: i + 1 });
          if (isObj(opt)) {
            if (opt.conditions != null) walkList('condition', opt.conditions, optPath.concat(['conditions']), br);
            if (opt.sequence != null) walkList('action', opt.sequence, optPath.concat(['sequence']), br);
          }
        });
      }
      if (node.default != null) walkList('action', node.default, path.concat(['default']), T('tune_br_default'));
      if (isObj(node.repeat)) {
        if (node.repeat.while != null) walkList('condition', node.repeat.while, path.concat(['repeat', 'while']), T('tune_br_while'));
        if (node.repeat.until != null) walkList('condition', node.repeat.until, path.concat(['repeat', 'until']), T('tune_br_until'));
        if (node.repeat.sequence != null) walkList('action', node.repeat.sequence, path.concat(['repeat', 'sequence']), T('tune_br_repeat'));
      }
      if (node.parallel != null) {
        const par = Array.isArray(node.parallel) ? node.parallel : [node.parallel];
        par.forEach((item, i) => {
          const ip = Array.isArray(node.parallel) ? path.concat(['parallel', i]) : path.concat(['parallel']);
          if (isObj(item) && item.sequence != null && !item.action && !item.service) {
            walkList('action', item.sequence, ip.concat(['sequence']), T('tune_br_parallel', { n: i + 1 }));
          } else {
            visit('action', item, ip, depth + 1, T('tune_br_parallel', { n: i + 1 }));
          }
        });
      }
      if (node.sequence != null) walkList('action', node.sequence, path.concat(['sequence']), '');
      if (node.wait_for_trigger != null) walkList('trigger', node.wait_for_trigger, path.concat(['wait_for_trigger']), T('tune_br_wait'));
    }
  };

  const walkRoot = (section, pluralKey, singularKey) => {
    const k = c[pluralKey] !== undefined ? pluralKey : (singularKey && c[singularKey] !== undefined ? singularKey : null);
    if (!k) return;
    const val = c[k];
    if (Array.isArray(val)) val.forEach((item, i) => visit(section, item, [k, i], 0, ''));
    else if (val != null) visit(section, val, [k], 0, '');
  };

  if (!isScript) {
    walkRoot('trigger', 'triggers', 'trigger');
    walkRoot('condition', 'conditions', 'condition');
    walkRoot('action', 'actions', 'action');
  } else {
    walkRoot('action', 'sequence', null);
  }

  return {
    isScript,
    alias: typeof c.alias === 'string' ? c.alias : '',
    description: typeof c.description === 'string' ? c.description : '',
    mode: typeof c.mode === 'string' ? c.mode : 'single',
    max: isNumVal(c.max) ? +c.max : null,
    isBlueprint: !!bp,
    blueprintPath: bp ? bp.path : '',
    blueprintInput: bp && isObj(bp.input) ? bp.input : {},
    steps,
  };
}

// Extract flat list of editable blueprint inputs from blueprint/list metadata + stored use_blueprint.input.
// Handles both top-level inputs and HA's collapsible input sections ({ name, input: { ... } }).
export function tuneBlueprintInputs(bpMeta, storedInput) {
  const stored = isObj(storedInput) ? storedInput : {};
  const metaInputs = isObj(bpMeta && bpMeta.input) ? bpMeta.input : {};
  const seen = new Set();
  const out = [];

  const pushInput = (key, def, sectionName) => {
    seen.add(key);
    const d = isObj(def) ? def : {};
    const hasDefault = 'default' in d;
    const hasValue = key in stored;
    out.push({
      key,
      name: typeof d.name === 'string' && d.name ? d.name : humanize(key),
      description: typeof d.description === 'string' ? d.description : '',
      defaultVal: hasDefault ? d.default : undefined,
      hasDefault,
      selector: isObj(d.selector) ? d.selector : null,
      value: hasValue ? stored[key] : (hasDefault ? d.default : undefined),
      hasValue,
      section: sectionName || '',
    });
  };

  for (const [k, def] of Object.entries(metaInputs)) {
    if (isObj(def) && isObj(def.input) && !('selector' in def) && !('default' in def)) {
      const secTitle = typeof def.name === 'string' && def.name ? def.name : humanize(k);
      for (const [sk, sdef] of Object.entries(def.input)) pushInput(sk, sdef, secTitle);
    } else {
      pushInput(k, def, '');
    }
  }
  for (const [k, val] of Object.entries(stored)) {
    if (seen.has(k)) continue;
    out.push({
      key: k,
      name: humanize(k),
      description: '',
      defaultVal: undefined,
      hasDefault: false,
      selector: null,
      value: val,
      hasValue: true,
      section: '',
    });
  }
  return out;
}

// Pure client-side !input expansion matching Home Assistant's blueprint substitution.
// Accepts raw blueprint object (with top-level `blueprint` metadata + triggers/conditions/actions/sequence)
// and user input overrides; resolves `{ '!input': key }` and `'!input key'` recursively with defaults.
export function expandBlueprint(rawBp, input = {}, bpMeta = null) {
  if (!isObj(rawBp)) return null;
  const vals = {};
  const collectDefaults = (inp) => {
    if (!isObj(inp)) return;
    for (const [k, def] of Object.entries(inp)) {
      if (isObj(def) && isObj(def.input) && !('selector' in def) && !('default' in def)) {
        collectDefaults(def.input);
      } else if (isObj(def) && 'default' in def) {
        vals[k] = clone(def.default);
      }
    }
  };
  if (isObj(rawBp.blueprint)) collectDefaults(rawBp.blueprint.input);
  if (isObj(bpMeta)) collectDefaults(bpMeta.input);
  if (isObj(input)) {
    for (const [k, v] of Object.entries(input)) {
      if (v !== undefined) vals[k] = clone(v);
    }
  }

  const sub = (node) => {
    if (typeof node === 'string') {
      const m = node.match(/^!input\s+([A-Za-z0-9_-]+)$/);
      return m ? clone(vals[m[1]]) : node;
    }
    if (Array.isArray(node)) {
      const arr = [];
      for (const item of node) {
        const v = sub(item);
        if (v !== undefined) arr.push(v);
      }
      return arr;
    }
    if (isObj(node)) {
      const keys = Object.keys(node);
      if (keys.length === 1 && keys[0] === '!input' && typeof node['!input'] === 'string') {
        return clone(vals[node['!input']]);
      }
      const res = {};
      for (const [k, v] of Object.entries(node)) {
        const sv = sub(v);
        if (sv !== undefined) res[k] = sv;
      }
      return res;
    }
    return node;
  };

  const body = {};
  for (const [k, v] of Object.entries(rawBp)) {
    if (k === 'blueprint') continue;
    const sv = sub(v);
    if (sv !== undefined) body[k] = sv;
  }
  return body;
}

// A path is valid only for a specific draft. Persist opaque fingerprints of the
// surrounding step, never field values or bare array indexes. Resolve only unique
// matches, so a moved step can be followed but ambiguous pins are dropped.
export function tunePinIndex(cfg, view, inputs) {
  const index = new Map(), seen = new Map();
  const put = (path, shape) => {
    let hash = 2166136261;
    for (const c of canon(shape)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const token = 'v1-' + (hash >>> 0).toString(36);
    if (seen.has(token)) index.delete(seen.get(token));
    else { seen.set(token, path); index.set(path, token); }
  };
  if (view.isBlueprint) {
    for (const inp of inputs) put(pathKey(['use_blueprint', view.blueprintPath, inp.key]), [cfg.use_blueprint.path, inp.key, inp.selector]);
  } else {
    for (const step of view.steps) {
      const node = getAt(cfg, step.path);
      for (const field of step.fields) {
        const without = { ...node };
        delete without[field.key];
        put(field.id, [step.section, step.branch, field.key, field.kind, without]);
      }
    }
  }
  return index;
}
