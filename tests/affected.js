// What a change needs run: the layers of tests that look at what it touches, for a pull request or a branch's push.
// Everything still runs on main (so before every release), by hand, on a version of its own, and whenever this can't tell.
//   node tests/affected.js [base]        the suites, and why (base: origin/main; the change is what is new since)
//   node tests/affected.js --ci [base]   the same as outputs for .github/workflows/validate.yml ("all": everything)
//   sh tests/run.sh --changed [base]     runs them
// By layer, not by view: picking single suites by the breaks in tests/mutants.json was tried on the last 45 changes and
// saved nothing, since nearly every one touches the board's core. The breaks of a change are run by themselves instead
// (node tests/mutants.js --changed=<base>). A file this doesn't know is everything.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// every suite by layer, as tests/run.sh has them. rules: always (seconds)
function layers() {
  const run = read('tests/run.sh'), words = (re) => (run.match(re) || ['', ''])[1].split(' ').filter(Boolean);
  return { rules: words(/^for s in (.*?); do want/m), python: ['backend', 'diff', 'tplha'],
    board: words(/^BOARD="(.*)"$/m).map((s) => 'board-' + s), core: words(/^CORE="(.*)"$/m).map((s) => 'core-' + s),
    real: ['apitest', ...words(/^ {2}SUITES="(isolation.*)"$/m).map((s) => 'e2e-' + s)] };
}
const FB = 'custom_components/functions_board/';
// (0.39.0b11, W04) what the sandbox is made of: its own modules and everything they import, read from the imports themselves. A list
// written by hand had missed four of them. (The words are left out: they are what it says, not what it does)
function sandboxFiles() {
  const front = FB + 'frontend/', out = new Set(fs.readdirSync(path.join(root, front, 'lib/sandbox')).map((f) => front + 'lib/sandbox/' + f)), todo = [...out];
  while (todo.length) {
    const f = todo.pop();
    for (const m of read(f).matchAll(/^(?:import \{[^{}]*\}|export \*) from '(\.[^']+)';/gm)) { const g = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])); if (!out.has(g)) { out.add(g); todo.push(g); } }
  }
  out.delete(front + 'lib/i18n.js');
  return out;
}
const SANDBOX = sandboxFiles();
// [the files, the layers that look at them]: the first line that matches a file
const TOUCHES = [
  [/^(docs\/|\.github\/ISSUE_TEMPLATE\/|LICENSE$|\.gitignore$|[^/]+\.md$|tests\/(\w+\/)*README\.md$|tests\/mutants\.js(on)?$|tests\/\w+\.test\.js$)/, []],
  [/^(\.github\/workflows\/(release|weekly|demo)\.yml|scripts\/(?!demo_requirements)[\w-]+\.\w+)$/, []],
  [/^tests\/(board|core|e2e)\/(\w+)\.test\.js$/, 'itself'],
  [/^tests\/board\/snapshots\//, ['board-snapshots']],
  [/^tests\/board\//, ['board', 'core', 'e2e-contract']], // the fake, which the core layer's page is too
  [/^tests\/core\//, ['core']],
  [/^tests\/(e2e|home|netguard)\//, ['real']],
  [/^tests\/(backend|shared)\//, ['backend']],
  [/^tests\/diff\//, ['diff']],
  [/^tests\/tpl\//, ['tplha']],
  [/^demo\//, []], // the website: it is built and tried by a workflow of its own (.github/workflows/demo.yml)
  [/^tests\/judge\//, []], // the contest's: run by hand (its README), not part of any layer
  [new RegExp(`^${FB}manifest\\.json$`), 'all'], // a version of its own: it is about to be released
  // (one that is gone too: it isn't there to be read)
  [{ test: (f) => SANDBOX.has(f) || f.startsWith(`${FB}frontend/lib/sandbox/`) || f === `${FB}frontend/lib/wiring.js` }, ['diff', 'board', 'core', 'real']],
  [new RegExp(`^${FB}frontend/lib/tpl/`), ['tplha', 'board', 'core', 'real']],
  [new RegExp(`^${FB}frontend/`), ['board', 'core', 'real']],
  [new RegExp(`^${FB}`), ['python', 'core', 'real']],
];

function affected(files) {
  const L = layers(), every = [].concat(...Object.values(L)), why = new Map(L.rules.map((s) => [s, 'always']));
  for (const f of files) {
    const hit = TOUCHES.find(([re]) => re.test(f)), to = hit ? hit[1] : 'all';
    if (to === 'all') return { all: true, why: f, suites: every };
    const m = f.match(/^tests\/(\w+)\/(\w+)\.test\.js$/);
    for (const x of to === 'itself' ? [`${m[1]}-${m[2]}`] : to) for (const s of L[x] || [x]) if (every.includes(s) && !why.has(s)) why.set(s, f);
  }
  return { all: false, why, suites: [...why.keys()] };
}

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const names = (s) => s.split('\n').filter(Boolean);
// where the change begins, and its files: what isn't committed yet too; a file moved counts under both its names
const since = (base) => git('merge-base', base, 'HEAD').trim();
const changed = (from) => [...new Set([...names(git('diff', '--name-only', '--no-renames', from)), ...names(git('ls-files', '--others', '--exclude-standard'))])];
module.exports = { affected, layers, since, changed, git, SANDBOX };

if (require.main === module) {
  const args = process.argv.slice(2), base = args.find((a) => !a.startsWith('--')) || 'origin/main', L = layers();
  const from = base === 'all' ? '' : since(base), files = from ? changed(from) : [];
  const r = from ? affected(files) : { all: true, why: 'everything was asked for', suites: [].concat(...Object.values(L)) };
  const rest = r.suites.filter((s) => !L.rules.includes(s));
  if (args.includes('--ci')) {
    const jobs = { python: L.python, board: L.board, core: L.core, real: L.real };
    const out = [`suites=${r.all ? '' : r.suites.join(' ')}`, `from=${from}`, ...Object.entries(jobs).map(([j, l]) => `${j}=${rest.some((s) => l.includes(s))}`),
      `breaks=${files.some((f) => f.startsWith('custom_components/') || /^tests\/mutants\.js(on)?$/.test(f))}`];
    fs.appendFileSync(process.env.GITHUB_OUTPUT || '/dev/stdout', out.join('\n') + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### What this change needs run\n\n${r.all ? `Everything: ${r.why}` : rest.length ? '| Suite | Because of |\n|---|---|\n' + rest.map((s) => `| ${s} | ${r.why.get(s)} |`).join('\n') : 'The rules and the library only'}\n`);
  } else if (args.includes('--names')) console.log(r.suites.join(' '));
  else if (r.all) console.log(`everything: ${r.why}`);
  else console.log(rest.map((s) => `${s.padEnd(18)} ${r.why.get(s)}`).join('\n') || 'the rules and the library only');
}
