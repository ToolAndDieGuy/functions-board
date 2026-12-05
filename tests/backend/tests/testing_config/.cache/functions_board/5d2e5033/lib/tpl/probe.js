// Template Studio (0.17.0): the value of every step, rendered by Home Assistant. Each step's own text, cut out of the
// template by its place, is rendered after the statements before it (everything up to its anchor), so it sees the
// names they set. Steps that share an anchor share one render: each value is set to a name of its own, and all of
// them come back as JSON between two marks (whatever the statements before them write is left aside).
//
// tplProbes(parsed, steps) → [{ template, ids }]; tplProbeRead(result, ids) → { id: { type, text } } or null when
// the marks aren't there (the render failed part way). One render per probe; when a probe fails, tplProbeOne gives a
// template for each of its steps, so the others still show and the one that fails shows Home Assistant's error.

import { tplSteps } from './explain.js';

export const TPL_MARK_A = '⟪fbv⟫';
export const TPL_MARK_B = '⟪/fbv⟫';
const MAX = 400; // characters of a value shown
export const NOT_REACHED = 'not_reached';

// a value as text the view can show: what kind it is, and the value (a state object as its entity and state)
const read = (v) => `[(${v} | typeof), (((${v} | list | string) if (${v} | typeof) == 'generator' else ((${v}.entity_id ~ ' = ' ~ ${v}.state) if 'TemplateState' in (${v} | typeof) else (${v} | string)))[:${MAX}])]`;

// a step inside a branch (a if t else b) is rendered only when its branch is taken; otherwise it says it isn't reached
function probeText(src, anchor, items) {
  const sets = items.map((it, i) => (it.guard ? `{% set fb__g${i} = (${it.guard}) %}{% set fb__v${i} = (${it.code}) if fb__g${i} else none %}` : `{% set fb__v${i} = (${it.code}) %}`)).join('');
  const out = '{{ {' + items.map((it, i) => `${JSON.stringify(it.id)}: ${it.guard ? `(${read('fb__v' + i)} if fb__g${i} else ['${NOT_REACHED}', ''])` : read('fb__v' + i)}`).join(', ') + '} | tojson }}';
  return src.slice(0, anchor) + TPL_MARK_A + sets + out + TPL_MARK_B;
}

export function tplProbes(parsed, steps) {
  if (!parsed || !parsed.ok) return [];
  const src = parsed.source;
  const by = new Map();
  tplSteps(steps).forEach((s) => {
    if (!s.probe || !s.span) return;
    const code = src.slice(s.span[0], s.span[1]);
    if (!code.trim()) return;
    const a = s.anchor || 0;
    if (!by.has(a)) by.set(a, []);
    by.get(a).push(s.guard ? { id: s.id, code, guard: s.guard } : { id: s.id, code });
  });
  return [...by.entries()].map(([anchor, items]) => ({ template: probeText(src, anchor, items), ids: items.map((x) => x.id), anchor, items }));
}

// a probe for one step alone (when its group's render failed)
export function tplProbeOne(parsed, probe, id) {
  const it = probe.items.find((x) => x.id === id);
  return it ? probeText(parsed.source, probe.anchor, [it]) : null;
}

// what came back: the JSON between the marks, read into { id: { type, text } }
export function tplProbeRead(result) {
  const s = typeof result === 'string' ? result : JSON.stringify(result);
  const a = s.lastIndexOf(TPL_MARK_A), b = s.lastIndexOf(TPL_MARK_B);
  if (a < 0 || b < a) return null;
  try {
    const obj = JSON.parse(s.slice(a + TPL_MARK_A.length, b));
    const out = {};
    Object.entries(obj).forEach(([id, v]) => { out[id] = { type: String(v[0]), text: String(v[1]) }; });
    return out;
  } catch (e) {
    return null;
  }
}
