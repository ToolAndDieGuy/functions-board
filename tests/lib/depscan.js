// The board's own dependencies, read from its code (0.37.0, the registry): which part each method of the board's
// class is in, and every use one part makes of another's method. A use is `this._name` where `_name` is a method (a
// call, or the method handed on). An action table in core is the part's whose view it is (PARTS[part].table), as the
// rule on a part's state reads it. Also the library's imports, module by module.
// Used by scripts/gen_registry.js (which writes the map) and tests/static.test.js (which holds the code to it).
const fs = require('fs');
const path = require('path');

const FRONT = path.join(__dirname, '..', '..', 'custom_components', 'functions_board', 'frontend');
const METHOD = /^ {4}(?:async |get |set |static )?([_a-zA-Z$][\w$]*)\s*\([^)]*\)\s*\{/;

function boardFiles() {
  const ui = fs.readdirSync(path.join(FRONT, 'ui')).filter((f) => f.endsWith('.js') && f !== 'mix.js').sort();
  return [{ rel: 'board-core.js', part: 'core', text: fs.readFileSync(path.join(FRONT, 'board-core.js'), 'utf8') },
    ...ui.map((f) => ({ rel: 'ui/' + f, part: f.slice(0, -3), text: fs.readFileSync(path.join(FRONT, 'ui', f), 'utf8') }))];
}

// { partOf: Map(method → part), uses: { part: { other: [methods] } }, sites: [{ from, to, method, at }] }
function scanParts(files, PARTS) {
  const tablePart = new Map(Object.entries(PARTS).filter(([, d]) => d.table).map(([p, d]) => [d.table, p]));
  const partOf = new Map();
  for (const f of files) for (const l of f.text.split('\n')) { const m = METHOD.exec(l); if (m && m[1].startsWith('_') && !partOf.has(m[1])) partOf.set(m[1], f.part); }
  const uses = {}, sites = [];
  for (const f of files) {
    let method = null, table = null;
    f.text.split('\n').forEach((l, i) => {
      const m = METHOD.exec(l);
      if (m) { method = m[1]; table = null; }
      if (method === '_actionTables') { const t = /^ {8}([a-z]+): \{$/.exec(l); if (t) table = t[1]; }
      if (!method) return;
      const who = method === '_actionTables' && table ? tablePart.get(table) || 'core' : f.part;
      for (const x of l.matchAll(/this\.(_[a-zA-Z$][\w$]*)\b/g)) {
        const to = partOf.get(x[1]);
        if (!to || to === who) continue;
        ((uses[who] = uses[who] || {})[to] = uses[who][to] || new Set()).add(x[1]);
        sites.push({ from: who, to, method: x[1], at: `${f.rel}:${i + 1}` });
      }
    });
  }
  const out = {};
  Object.keys(uses).sort().forEach((p) => { out[p] = {}; Object.keys(uses[p]).sort().forEach((t) => { out[p][t] = [...uses[p][t]].sort(); }); });
  return { partOf, uses: out, sites };
}

// the library's modules and what each imports from the library: { 'link': ['clock'], 'tpl/probe': ['tpl/explain'] }
function scanLibs() {
  const out = {}, root = path.join(FRONT, 'lib');
  const walk = (dir, pre) => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach((e) => {
    if (e.isDirectory()) { walk(path.join(dir, e.name), pre + e.name + '/'); return; }
    if (!e.name.endsWith('.js')) return;
    const text = fs.readFileSync(path.join(dir, e.name), 'utf8'), name = pre + e.name.slice(0, -3);
    const imps = [...text.matchAll(/^(?:import|export)\b[^'"\n]*?from\s+'([^']+)'/gm)].map((m) => path.posix.normalize(path.posix.join(pre, m[1])).replace(/\.js$/, ''));
    out[name] = [...new Set(imps)].sort();
  });
  walk(root, '');
  return out;
}

// the cycles among imports (each once, starting from its first name in order)
function cycles(graph) {
  const found = new Map();
  const go = (n, trail) => {
    const at = trail.indexOf(n);
    if (at >= 0) { const c = trail.slice(at), k = c.slice().sort().join('>'); if (!found.has(k)) found.set(k, c.slice().sort()); return; }
    if (trail.length > 40) return;
    (graph[n] || []).forEach((d) => go(d, trail.concat(n)));
  };
  Object.keys(graph).filter((n) => n !== 'index').forEach((n) => go(n, []));
  return [...found.values()];
}

module.exports = { FRONT, boardFiles, scanParts, scanLibs, cycles };
