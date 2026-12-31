// Pass or fail for a whole run, from the JUnit files the runners wrote, not from their screen output.
//   node tests/lib/report.js <results dir> <expected suite> ...
// A suite with no report, an empty one, or any failure fails the run. Prints one line per suite.
//  - Flaky tests (failed, then passed when Playwright ran them again: <suite>.flaky.json) pass, and are listed, with what the
//    first try failed for; so is what an earlier try of a test that failed again had failed for (<suite>.tried.json).
//  - Quarantined checks (tests/quarantine.json, or $FB_QUARANTINE) still run and are shown, but their failures
//    don't fail the run. Each entry says which suite and check, why, and since when.
//  - FB_STRICT=1 (the weekly run): a flaky test fails the run, and so does a quarantine entry older than 30 days
//    or one whose check isn't there any more, so the list can't grow quietly.
// Writes <results dir>/summary.md (and appends it to $GITHUB_STEP_SUMMARY in CI).
const fs = require('fs');
const path = require('path');
const { read } = require('./junit');

const [dir, ...want] = process.argv.slice(2);
const strict = !!process.env.FB_STRICT;
const qfile = process.env.FB_QUARANTINE || path.join(__dirname, '..', 'quarantine.json');
let bad = 0;
const md = ['| Suite | Result |', '|---|---|'], notes = [];
const secs = (n) => { try { return +fs.readFileSync(path.join(dir, n + '.secs'), 'utf8'); } catch (e) { return null; } };
const out = (n, s) => { const t = secs(n); if (t != null) s += ` (${t} s)`; console.log(n.padEnd(15) + ' ' + s); md.push(`| ${n} | ${s.replace(/\|/g, '\\|')} |`); };
const note = (s) => { console.log('    ' + s); notes.push('- ' + s); };

let quarantine = [];
if (fs.existsSync(qfile)) {
  try { quarantine = JSON.parse(fs.readFileSync(qfile, 'utf8')); } catch (e) { bad++; console.log(`quarantine     FAILED: ${qfile} doesn't parse: ${e.message}`); }
  for (const q of quarantine) {
    if (!q || !q.suite || !q.check || !q.why || !/^\d{4}-\d\d-\d\d$/.test(q.since || '')) { bad++; console.log('quarantine     FAILED: an entry needs suite, check, why and since (YYYY-MM-DD): ' + JSON.stringify(q)); }
  }
}
const quarantined = (suite, name) => quarantine.find((q) => q.suite === suite && name.includes(q.check));
const seen = new Set();
// a layer (board-*, core-*) runs as one Playwright run with one exit code (board.exit): it's judged with all of
// its suites at once, after them, so a quarantined check failing in one of its suites doesn't fail the others
const layers = ['board', 'core'].map((of) => ({ of, code: (() => { try { return +fs.readFileSync(path.join(dir, of + '.exit'), 'utf8').trim(); } catch (e) { return 0; } })(), failed: 0, held: 0, n: 0 }));

for (const name of want) {
  const file = path.join(dir, name + '.xml');
  if (!fs.existsSync(file)) {
    bad++; out(name, 'FAILED: no report (it crashed or didn\'t run)');
    // (what it said last is all there is to go by, and in CI the log itself is a download away: which test hung, and what it waited for)
    const said = path.join(dir, name + '.log');
    if (fs.existsSync(said)) fs.readFileSync(said, 'utf8').trim().split('\n').slice(-40).forEach((l) => console.log('        ' + l.slice(0, 600)));
    continue;
  }
  const r = read(file), ex = path.join(dir, name + '.exit'), code = fs.existsSync(ex) ? +fs.readFileSync(ex, 'utf8').trim() : 0;
  if (!r.tests) { bad++; out(name, 'FAILED: its report has no tests'); continue; }
  r.all.forEach((n) => quarantine.forEach((q) => { if (q.suite === name && n.includes(q.check)) seen.add(q); }));
  const held = r.failed.filter((f) => quarantined(name, f)), failed = r.failed.filter((f) => !quarantined(name, f));
  const layer = layers.find((l) => name.startsWith(l.of + '-'));
  if (layer) { layer.n++; layer.failed += failed.length; layer.held += held.length; }
  const [flaky, tried] = ['flaky', 'tried'].map((k) => { const f = path.join(dir, `${name}.${k}.json`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; });
  if (failed.length) {
    bad++; out(name, `FAILED: ${failed.length} of ${r.tests}`); failed.slice(0, 15).forEach((f) => { note(f.slice(0, 300)); const y = r.why[f]; if (y) console.log('        ' + y.slice(0, 600).split('\n').join('\n        ')); });
  } else if (code && !held.length) {
    // a runner that exits with an error but reports no failure has crashed part way, or lies: either way, failed
    // (a runner whose only failures are quarantined ones exits 1 too, and that's expected)
    bad++; out(name, `FAILED: exited ${code}, with ${r.tests} tests passed in its report`);
  } else {
    out(name, `${r.tests - held.length}/${r.tests} passed` + (r.skipped ? ` (${r.skipped} skipped)` : '') + (held.length ? `, ${held.length} quarantined failing` : '') + (flaky.length ? `, ${flaky.length} flaky` : ''));
  }
  held.forEach((f) => { const q = quarantined(name, f); note(`quarantined, failed: ${f.slice(0, 200)} (${q.why}; since ${q.since})`); });
  // (a warning on GitHub's page of the run: a green run with one was taken for a clean one)
  const warn = (f) => { if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Needed two tries (${name})::${f.test} failed first for: ${f.failed.map((n) => n + ((f.why || {})[n] ? ' -- ' + f.why[n] : '')).join('; ').replace(/\s+/g, ' ').slice(0, 700)}`); };
  const saidThen = (f) => f.failed.slice(0, 3).forEach((n) => { const y = (f.why || {})[n]; if (y) console.log('        ' + y.slice(0, 600).split('\n').join('\n        ')); });
  flaky.forEach((f) => { note(`flaky: ${f.test}: failed first, passed again (${f.failed.slice(0, 3).join('; ').slice(0, 300)})`); saidThen(f); warn(f); });
  tried.forEach((f) => { note(`an earlier try of ${f.test} failed for: ${f.failed.slice(0, 3).join('; ').slice(0, 300)}`); saidThen(f); warn(f); });
  if (strict && flaky.length) { bad++; note('FAILED: the weekly run allows no flaky tests'); }
}
// a layer exited with an error while no suite of it reports a failure of its own: it crashed part way (a
// suite not on run.sh's list failed, or Playwright did); with only quarantined failures, an error exit is expected
for (const layer of layers) if (layer.n && layer.code && !layer.failed && !layer.held) { bad++; const l = `${layer.of} layer     FAILED: exited ${layer.code}, with every check of its ${layer.n} suites passed`; console.log(l); md.push(`| board layer | ${l.replace(/^board layer\s+/, '')} |`);
  // ... so say which tests Playwright itself lists as failed (a test that threw where no check failed: a click that
  // timed out), from the layer's own log: the job's output is all there is when its files can't be fetched
  let log = ''; try { log = fs.readFileSync(path.join(dir, layer.of + '.log'), 'utf8'); } catch (e) { /* no log: nothing to add */ }
  const lost = [...new Set(log.split('\n').filter((x) => /^\s+(✘|\d+\) )/.test(x)).map((x) => x.trim().replace(/^(✘\s+\d+|\d+\))\s+/, '').replace(/\s*(─+|\(\d[\d.]*(ms|s|m)\))\s*$/, '')))].slice(0, 20);
  lost.forEach((x) => { console.log('    Playwright lists as failed: ' + x.slice(0, 240)); md.push(`| | Playwright lists as failed: ${x.slice(0, 240).replace(/\|/g, '/')} |`); });
}
if (strict) {
  const old = Date.now() - 30 * 86400000;
  for (const q of quarantine) {
    if (Date.parse(q.since) < old) { bad++; note(`FAILED: quarantined for more than 30 days: ${q.suite}: ${q.check}`); }
    if (want.includes(q.suite) && !seen.has(q)) { bad++; note(`FAILED: quarantined, but no such check any more: ${q.suite}: ${q.check}`); }
  }
}
for (const { of, n } of layers) if (n && secs(of) != null) { const l = `${of} layer, all at once: ${secs(of)} s`; console.log(l); notes.push('- ' + l); }
const summary = md.join('\n') + (notes.length ? '\n\n' + notes.join('\n') : '') + '\n';
try { fs.writeFileSync(path.join(dir, 'summary.md'), summary); } catch (e) { /* the summary is extra */ }
if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary); } catch (e) { /* extra */ } }
process.exit(bad ? 1 : 0);
