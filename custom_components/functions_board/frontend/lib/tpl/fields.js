// Template Studio (0.17.0): the templates in an automation's or script's config, each with its place (the keys that
// lead to it, for writing it back later) and a name for that place a person can read ("Action 3 › data › message").
// A template under trigger_variables is a limited one: Home Assistant allows only some functions there.

import { T } from '../i18n.js';

const TPL = /\{\{|\{%/;
const FIRST = {
  triggers: (i) => T('tx_place_trigger', { i }), trigger: (i) => T('tx_place_trigger', { i }),
  conditions: (i) => T('tx_place_condition', { i }), condition: (i) => T('tx_place_condition', { i }),
  actions: (i) => T('tx_place_action', { i }), action: (i) => T('tx_place_action', { i }), sequence: (i) => T('tx_place_action', { i }),
};

export function tplPlace(path) {
  const parts = [];
  let i = 0;
  if (FIRST[path[0]] && typeof path[1] === 'number') { parts.push(FIRST[path[0]](path[1] + 1)); i = 2; }
  for (; i < path.length; i++) parts.push(typeof path[i] === 'number' ? String(path[i] + 1) : String(path[i]));
  return parts.join(' › ');
}

// (0.36.6, D34) text Home Assistant never renders: names and descriptions (an automation's, a step's), and a script's
// field definitions (their names, descriptions and examples)
// (0.36.8, C04) only where they are that: inside what an action is given (its data, target, an event's data) or a
// variables block, every key is rendered, whatever it's called (a calendar event's description, a variable named alias)
const NOT_RENDERED = new Set(['alias', 'description']);
const RENDERED_ALL = new Set(['data', 'data_template', 'service_data', 'target', 'event_data', 'variables', 'trigger_variables']);
export function tplFields(cfg) {
  const out = [];
  (function walk(v, path) {
    const k = path[path.length - 1];
    if (path.length === 1 && k === 'fields') return;
    if (NOT_RENDERED.has(k) && !path.slice(0, -1).some((x) => RENDERED_ALL.has(x))) return;
    if (typeof v === 'string') {
      if (TPL.test(v)) out.push({ path, template: v, place: tplPlace(path), limited: path[0] === 'trigger_variables' });
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path.concat(i))); return; }
    if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, path.concat(k)));
  })(cfg || {}, []);
  return out;
}

// an automation's config with a template put in it (a copy; the config given is left as it is):
//   condition  a template condition, after its own            trigger   a template trigger, after its own
//   wait       its actions first wait until it's true         variable  a variable its actions can read
//   replace    in place of the template at that path
// The keys follow the config's own (conditions or condition, triggers or trigger, actions, action or sequence).
export function tplPut(cfg, where, template, alias, isScript = false) {
  const out = JSON.parse(JSON.stringify(cfg || {}));
  const script = !!(isScript || (out.sequence !== undefined && out.actions === undefined && out.action === undefined));
  const list = (k1, k2) => {
    const k = out[k2] !== undefined && out[k1] === undefined ? k2 : k1;
    out[k] = Array.isArray(out[k]) ? out[k] : out[k] ? [out[k]] : [];
    return out[k];
  };
  const named = (o) => (alias ? Object.assign(o, { alias }) : o);
  if (where.as === 'condition') {
    // scripts have a sequence (no top-level conditions key): prepend a condition step in sequence
    if (script && out.conditions === undefined && out.condition === undefined) {
      out.sequence = [named({ condition: 'template', value_template: template }), ...(Array.isArray(out.sequence) ? out.sequence : out.sequence ? [out.sequence] : [])];
    } else list('conditions', 'condition').push(named({ condition: 'template', value_template: template }));
  } else if (where.as === 'trigger') {
    if (script) throw new Error('scripts have no triggers');
    const k = out.trigger !== undefined && out.triggers === undefined;
    list('triggers', 'trigger').push(named(k ? { platform: 'template', value_template: template } : { trigger: 'template', value_template: template }));
  } else if (where.as === 'wait') {
    const k = script ? 'sequence' : (out.actions !== undefined ? 'actions' : out.action !== undefined ? 'action' : out.sequence !== undefined ? 'sequence' : 'actions');
    out[k] = [named({ wait_template: template }), ...(Array.isArray(out[k]) ? out[k] : out[k] ? [out[k]] : [])];
  } else if (where.as === 'variable') {
    const name = String(where.name || '').trim();
    if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('a variable needs a name of letters, digits and _');
    out.variables = Object.assign({}, out.variables || {}, { [name]: template });
  } else if (where.as === 'replace') {
    const path = where.path || [];
    if (!path.length) throw new Error('no place to put it');
    let o = out;
    for (let i = 0; i < path.length - 1; i++) {
      o = o == null ? undefined : o[path[i]];
      if (o == null || typeof o !== 'object') throw new Error('that place is gone');
    }
    const was = o[path[path.length - 1]];
    if (typeof was !== 'string' || !TPL.test(was)) throw new Error('that place has no template');
    // (0.36.5, D22) only the template that was picked: another one at that place now is left alone
    if (where.was != null && was !== where.was) throw new Error('that place has another template now');
    o[path[path.length - 1]] = template;
  } else throw new Error('nowhere to put it');
  return out;
}
