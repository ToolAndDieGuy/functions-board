// What the sandbox asks Home Assistant for in place of a template (lib/sandbox/render.js), written as JSON for
// test_sandbox_templates.py: node tests/tpl/rewrite.js <in.json: [{ t, vars }]> <states.json> <changed.json> <now ms>
const fs = require('fs');
const lib = require('../lib/board-lib');
(async () => {
  const [, , inp, states, changed, now] = process.argv, T = JSON.parse(fs.readFileSync(inp, 'utf8')), S = JSON.parse(fs.readFileSync(states, 'utf8')), C = JSON.parse(fs.readFileSync(changed, 'utf8'));
  const at = { now: +now, get: (id) => S[id], changed: new Map(C.map((id) => [id, S[id]])) }, out = [];
  for (const { t, vars } of T) {
    const R = new lib.Renders({ ask: async (m) => { out.push({ t, before: m.before, text: m.templates[0], v: m.items[0].v }); return { rows: [{ r: null }] }; }, soon: (f) => setImmediate(f), nap: async () => {} });
    const r = await R.render(t, vars || {}, at);
    out[out.length - 1].partly = r.partly; out[out.length - 1].loose = lib.tplReads(t).loose;
  }
  process.stdout.write(JSON.stringify(out));
})();
