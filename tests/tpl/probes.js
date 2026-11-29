// The probes of every corpus template, as JSON, for tests/tpl/test_probes.py to render in Home Assistant's core.
const lib = require('../lib/board-lib');
const parsed = require('./parsed.json');
const out = {};
for (const [k, p] of Object.entries(parsed)) {
  if (k.startsWith('trap_')) continue; // made to fail: tests/tpl/test_traps.py
  const ex = lib.tplExplain(p, {});
  out[k] = { source: p.source, probes: lib.tplProbes(p, ex.steps), alone: {} };
  out[k].probes.forEach((pr) => pr.ids.forEach((id) => { out[k].alone[id] = lib.tplProbeOne(p, pr, id); }));
  out[k].steps = lib.tplSteps(ex.steps).map((s) => ({ id: s.id, kind: s.kind, code: s.code, probe: !!s.probe }));
}
process.stdout.write(JSON.stringify({ marks: [lib.TPL_MARK_A, lib.TPL_MARK_B], corpus: out }));
