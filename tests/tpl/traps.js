// The traps the studio finds in every "trap_" template of the corpus, with the text its fix gives, as JSON, for
// tests/tpl/test_traps.py to hold to Home Assistant's core.
const lib = require('../lib/board-lib');
const parsed = require('./parsed.json');
const out = {};
for (const [k, p] of Object.entries(parsed)) {
  const traps = lib.tplTraps(p, { limited: k.startsWith('trap_limited'), exists: (id) => id !== 'sensor.nope' });
  out[k] = traps.map((t) => ({ id: t.id, sev: t.sev, fixed: t.fix ? lib.tplFix(p.source, t.fix.edits) : null }));
}
process.stdout.write(JSON.stringify(out));
