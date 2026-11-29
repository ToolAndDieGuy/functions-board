// Every preset of tests/tpl/presets.json compiled by the blocks (lib/tpl/blocks.js), as JSON, for
// tests/tpl/test_blocks.py to render in Home Assistant's core.
const lib = require('../lib/board-lib');
const presets = require('./presets.json');
const out = {};
for (const [k, p] of Object.entries(presets)) out[k] = lib.tplCompile(p.spec);
process.stdout.write(JSON.stringify(out));
