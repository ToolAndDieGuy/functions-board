// The trigger bench's settings: one valid config for every trigger Home Assistant gives a kind of entity, found by asking a
// running Home Assistant what it takes (its own validate_config, the automation editor's). Writes tests/reference/bench.json,
// which home.js reads; --check only compares. Run it against the test Home Assistant when Home Assistant adds triggers:
//   sh tests/start-ha.sh && node tests/e2e/hasetup.js && node tests/reference/gen_bench.js
const fs = require('fs');
const path = require('path');
const { ws } = require('../e2e/ha-api');
const { ETRIG } = require('./home');

const FILE = path.join(__dirname, 'bench.json');
const GUESS = { event_type: ['pressed'], hvac_mode: ['heat'], mode: ['auto'], preset_mode: ['eco'], option: ['a'] };
async function settle(name) {
  const e = ETRIG[name], conf = { trigger: name, target: { entity_id: 'sensor.x' } }, tried = [];
  for (let i = 0; i < 8; i++) {
    const r = await ws({ type: 'validate_config', triggers: [conf] });
    if (r.triggers.valid) return { options: conf.options || null, target: !!conf.target };
    const err = String(r.triggers.error || ''); tried.push(err);
    const key = (/options'?\]?\[?'?\.?(\w+)'?\]?\s*$/.exec(err.replace(/\. Got .*$/, '')) || /@ data\['options'\]\['(\w+)'\]/.exec(err) || [])[1];
    const unit = /Missing unit_of_measurement, expected one of \[(.*)\]/.exec(err);
    if (/not a valid option at '\[0\]\.target'/.test(err) && conf.target) { delete conf.target; continue; }
    if (unit && conf.options && conf.options.threshold && conf.options.threshold.value) { const u = /'([^']*)'/.exec(unit[1]); conf.options.threshold.value.unit_of_measurement = u ? u[1] : null; continue; }
    if (/threshold/.test(err) && !(conf.options && conf.options.threshold)) { conf.options = Object.assign({}, conf.options, { threshold: e.k === 'num_changed' ? { type: 'any' } : { type: 'above', value: { number: 50 } } }); continue; }
    if (/required key not provided/.test(err) && !conf.options) { conf.options = {}; continue; }
    if (/required key not provided/.test(err) && key && key !== 'options' && !(key in conf.options)) { conf.options[key] = GUESS[key] || ['on']; continue; }
    break;
  }
  return { error: tried[tried.length - 1] };
}
(async () => {
  const out = {}, bad = {};
  for (const name of Object.keys(ETRIG).sort()) { const r = await settle(name); if (r.error) bad[name] = r.error; else if (r.options || !r.target) out[name] = Object.assign({}, r.options ? { options: r.options } : {}, r.target ? {} : { target: false }); }
  const text = JSON.stringify(out, null, 1) + '\n';
  if (Object.keys(bad).length) { console.error('no valid config found for:', JSON.stringify(bad, null, 1)); process.exitCode = 1; }
  if (process.argv.includes('--check')) { if (fs.readFileSync(FILE, 'utf8') !== text) { console.error('tests/reference/bench.json is not what this Home Assistant takes: node tests/reference/gen_bench.js'); process.exitCode = 1; } else console.log('bench.json is current'); return; }
  fs.writeFileSync(FILE, text);
  console.log(`bench.json: ${Object.keys(out).length} triggers with settings of their own, ${Object.keys(ETRIG).length - Object.keys(out).length - Object.keys(bad).length} with none, ${Object.keys(bad).length} not settled`);
})();
