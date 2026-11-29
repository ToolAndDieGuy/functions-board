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

export function tplFields(cfg) {
  const out = [];
  (function walk(v, path) {
    if (typeof v === 'string') {
      if (TPL.test(v)) out.push({ path, template: v, place: tplPlace(path), limited: path[0] === 'trigger_variables' });
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path.concat(i))); return; }
    if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, path.concat(k)));
  })(cfg || {}, []);
  return out;
}
