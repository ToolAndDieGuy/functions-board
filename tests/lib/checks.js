// A browser suite's checks, from its <suite>.jsonl (one line per check, appended as they happen, so they survive
// Playwright's worker restarts and parallel workers). Each line names its test and which try of it it was.
// Playwright runs a failed test once more in CI: only a test's last try counts, and a test whose last try passed
// after an earlier one failed is flaky. Flaky tests pass the run, and are listed (report.js prints them, and the
// weekly run fails on any).
// (0.39.0b11) What an earlier try failed for is kept, whatever the last one came to, with what the check said: two weekly jobs
// showed only what the second try had failed for (the first one's leftovers), and a test that passed again showed nothing.
//   collect(entries) -> { cases: the checks that count, flaky: [{ test, failed: [check names], why: { name: detail } }],
//                         tried: the same, of a test whose last try failed too }
//   writeSuite(dir, base): <base>.xml (JUnit), <base>.flaky.json and <base>.tried.json from <base>.jsonl
const fs = require('fs');
const path = require('path');

function collect(entries) {
  const last = new Map();
  for (const e of entries) if (e.test != null) last.set(e.test, Math.max(last.get(e.test) || 0, e.retry || 0));
  const cases = entries.filter((e) => e.test == null || (e.retry || 0) === last.get(e.test));
  const flaky = [], tried = [];
  for (const [t, r] of last) {
    if (!r) continue;
    const before = entries.filter((e) => e.test === t && (e.retry || 0) < r && !e.ok);
    if (!before.length) continue;
    (cases.some((e) => e.test === t && !e.ok) ? tried : flaky).push({ test: t, failed: [...new Set(before.map((e) => e.name))], why: Object.fromEntries(before.map((e) => [e.name, e.detail || ''])) });
  }
  return { cases, flaky, tried };
}

const readLines = (file) => {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return null; }
};

function writeSuite(dir, base) {
  const entries = readLines(path.join(dir, base + '.jsonl'));
  if (!entries) return null;
  const { cases, flaky, tried } = collect(entries);
  const name = (entries.find((e) => e.suite) || {}).suite || base;
  require('./junit').write(path.join(dir, base + '.xml'), name, cases);
  for (const [what, list] of [['flaky', flaky], ['tried', tried]]) {
    const f = path.join(dir, `${base}.${what}.json`);
    if (list.length) fs.writeFileSync(f, JSON.stringify(list, null, 1)); else fs.rmSync(f, { force: true });
  }
  return { name, cases, flaky, tried };
}

module.exports = { collect, writeSuite, readLines };
