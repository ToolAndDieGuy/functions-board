// What the reference home took this time beside what it took the last time, as a table for the weekly run's summary:
//   node tests/reference/trend.js <last reference.json> <this reference.json>
// It says, and never fails: how much these figures move by themselves has to be seen over some weeks before any of them is a gate.
const fs = require('fs');

const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
// the figures of one run, flat: { name: ms }
function figures(r) {
  const out = {};
  Object.entries((r && r.open) || {}).forEach(([n, x]) => { out[`open ${n}`] = x.cold; out[`open again ${n}`] = x.warm; });
  Object.entries((r && r.whole) || {}).forEach(([k, v]) => { out[k] = v; });
  Object.entries((r && r.sandbox) || {}).forEach(([n, x]) => { out[`explore ${n}`] = x.ms; });
  return out;
}
// → [{ name, was, now, slower }] where it took at least half as long again and 100 ms more, the worst first
function slower(last, now) {
  const a = figures(last), b = figures(now);
  return Object.keys(b).filter((k) => a[k] != null && b[k] > a[k] * 1.5 && b[k] - a[k] >= 100).map((k) => ({ name: k, was: a[k], now: b[k], slower: b[k] - a[k] })).sort((x, y) => y.slower - x.slower);
}
module.exports = { figures, slower };

if (require.main === module) {
  const [, , lastFile, nowFile] = process.argv, last = read(lastFile), now = read(nowFile);
  if (!now) { console.log('\nThe reference home left no figures this time.'); process.exit(0); }
  if (!last) { console.log('\nNo figures from an earlier run to hold these up to.'); process.exit(0); }
  const s = slower(last, now), n = Object.keys(figures(now)).length;
  console.log(`\n### Beside the last run (${last.at})\n`);
  if (!s.length) console.log(`None of the ${n} figures took half as long again and 100 ms more.`);
  else console.log(['| Slower than last time | Then | Now |', '|---|---|---|', ...s.slice(0, 20).map((x) => `| ${x.name} | ${x.was} ms | ${x.now} ms |`)].join('\n'));
}
