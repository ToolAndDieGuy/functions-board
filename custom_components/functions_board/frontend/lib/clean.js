import { EXACT_RE, SAFE_ID, cleanTest } from './constants.js';
import { T } from './i18n.js';
import { LAYOUT_MAX } from './limits.js';
import { cleanCheck } from './sandbox/checks.js';
import { AUTO_RECIPE_KINDS, cleanAutoRecipe, cleanNotify } from './builders.js';
import { tplCleanSpec } from './tpl/blocks.js';
import { TPL_KINDS } from './tpl/helper.js';
import { cleanPanel, cleanPins } from './tune.js';

// drawn to numbers, short strings and safe ids, and leave keys this version doesn't know alone
export function cleanLayout(L) {
  const src = L && typeof L === 'object' && !Array.isArray(L) ? L : {};
  const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.round(+v) : d);
  const out = Object.assign({}, src, { nodes: {}, frames: [], notes: [] });
  Object.entries(src.nodes && typeof src.nodes === 'object' ? src.nodes : {}).forEach(([k, p]) => {
    if (p && typeof p === 'object' && k.length < 300) out.nodes[k] = { x: num(p.x, 0), y: num(p.y, 0) };
  });
  const listed = new Set();
  (Array.isArray(src.frames) ? src.frames : []).forEach((f) => {
    if (!f || !SAFE_ID.test(String(f.id))) return;
    const fr = { id: String(f.id), title: String(f.title == null ? T('frame') : f.title).slice(0, 200), x: num(f.x, 0), y: num(f.y, 0), w: Math.max(200, num(f.w, 540)), h: Math.max(120, num(f.h, 340)) };
    // a section (0.30.0): its list of pieces, each piece in one section at most (the first that lists it)
    if (f.section && typeof f.section === 'object' && Array.isArray(f.section.members)) {
      const ms = [...new Set(f.section.members.filter((k) => typeof k === 'string' && k && k.length < 300 && !listed.has(k)))].slice(0, 500);
      ms.forEach((k) => listed.add(k));
      fr.section = { members: ms };
      // its own places for when it's open
      const vn = f.section.view && typeof f.section.view === 'object' && f.section.view.nodes && typeof f.section.view.nodes === 'object' ? f.section.view.nodes : null;
      if (vn) {
        const nodes = {};
        Object.entries(vn).slice(0, 1000).forEach(([k, p]) => { if (p && typeof p === 'object' && k.length < 300) nodes[k] = { x: num(p.x, 0), y: num(p.y, 0) }; });
        fr.section.view = { nodes };
      }
    }
    out.frames.push(fr);
  });
  (Array.isArray(src.notes) ? src.notes : []).forEach((n) => {
    if (!n || !SAFE_ID.test(String(n.id))) return;
    out.notes.push({ id: String(n.id), text: String(n.text == null ? '' : n.text).slice(0, 10000), x: num(n.x, 0), y: num(n.y, 0), w: Math.max(120, num(n.w, 240)) });
  });
  // which way the function flows: left to right (the default) or top to bottom
  if (src.dir != null) out.dir = src.dir === 'down' ? 'down' : 'right';
  // boxes Auto-arrange leaves where they are
  // pinned Tune values (0.24.0): which component, and the value's identity in it (lib/tune.js)
  if (src.pins != null) out.pins = cleanPins(src.pins);
  // the function's panel (0.31.0): its groups and presets
  if (src.panel != null) { const pn = cleanPanel(src.panel); if (pn) out.panel = pn; else delete out.panel; }
  if (src.keep != null) out.keep = Array.isArray(src.keep) ? src.keep.filter((k) => typeof k === 'string' && k.length < 300).slice(0, 2000) : [];
  // (0.38.0rc11) a pause is the integration's (pause.py): what older boards kept of one in a layout is let go
  ['paused', 'pausedIds', 'holds', 'holdTokens'].forEach((k) => delete out[k]);
  if (out.categories != null && typeof out.categories !== 'object') out.categories = null;
  // (0.38.0) the areas the function is filed under on Home, by Home Assistant's ids (under the key Home Assistant uses, so
  // a diagnostics file anonymises them as it does everywhere)
  if (src.area_id != null) { out.area_id = [...new Set((Array.isArray(src.area_id) ? src.area_id : [src.area_id]).filter((a) => typeof a === 'string' && a && a.length < 200))].slice(0, 20); if (!out.area_id.length) delete out.area_id; }
  // dismissed problems (0.9.0): what, when, and since when it's been gone
  if (src.dismissed != null) {
    out.dismissed = (Array.isArray(src.dismissed) ? src.dismissed : []).filter((d) => d && typeof d.k === 'string' && d.k.length < 400).slice(0, LAYOUT_MAX.dismissed)
      .map((d) => Object.assign({ k: d.k, at: num(d.at, 0) }, d.gone ? { gone: num(d.gone, 0) } : {}, d.ever ? { ever: true } : {}));
  }
  // saved sandbox checks (0.9.0)
  if (src.checks != null) out.checks = (Array.isArray(src.checks) ? src.checks : []).slice(0, 50).map((x) => cleanCheck(x, { stored: true })).filter(Boolean);
  // test buttons and monitor boxes (Phase 9): only what they can be
  if (src.tools != null) {
    out.tools = [];
    (Array.isArray(src.tools) ? src.tools : []).slice(0, LAYOUT_MAX.tools).forEach((t) => {
      if (!t || !SAFE_ID.test(String(t.id)) || (t.type !== 'inject' && t.type !== 'monitor')) return;
      const o = { id: String(t.id), type: t.type, title: String(t.title == null ? '' : t.title).slice(0, 160) };
      if (t.type === 'inject') { o.test = cleanTest(t.test); if (!o.test) return; }
      else {
        o.what = t.what === 'mqtt' ? 'mqtt' : 'event';
        o.topic = String(t.topic == null ? '' : t.topic).slice(0, 255);
        o.target = typeof t.target === 'string' && t.target.length < 300 ? t.target : null;
        if (!o.topic) return;
      }
      out.tools.push(o);
    });
  }
  // builders (0.11.3 / 0.15.0): the spec each recipe item (notification script, template helper, automation recipe) was made from
  if (src.builders != null) {
    out.builders = {};
    Object.entries(src.builders && typeof src.builders === 'object' && !Array.isArray(src.builders) ? src.builders : {}).slice(0, 200).forEach(([k, b]) => {
      if (!EXACT_RE.test(k) || !b || typeof b !== 'object') return;
      if (k.startsWith('script.') && b.kind === 'notify') out.builders[k] = { kind: 'notify', spec: cleanNotify(b.spec) };
      // (0.37.1b5) every kind of helper Template Studio makes (a switch, a light, a cover …), not only sensors
      else if (b.kind === 'blocks' && Object.hasOwn(TPL_KINDS, k.slice(0, k.indexOf('.')))) out.builders[k] = { kind: 'blocks', spec: tplCleanSpec(b.spec) };
      else if (k.startsWith('automation.') && AUTO_RECIPE_KINDS.has(b.kind)) out.builders[k] = { kind: b.kind, spec: cleanAutoRecipe(b.kind, b.spec) };
    });
  }
  return out;
}
