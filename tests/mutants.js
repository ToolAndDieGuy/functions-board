// Mutants: each entry in tests/mutants.json breaks the code in one exact place, on purpose, and names the check
// that must catch it. This runner makes each break in turn, runs that one suite (only the cases named), puts the
// code back, and passes the mutant only if the named check failed. So every check listed is proven able to fail,
// and a test that goes quietly blind (it stops looking, or looks at the wrong thing) shows up here.
//   node tests/mutants.js [--ha] [--shard=i/n] [--changed=base] [pattern]
//     --ha     also the mutants checked on the real Home Assistant (started fresh once, then kept)
//     --changed=base  only the mutants of what is new since base (a commit or a branch): one written or altered since,
//              and one whose text is in lines changed since. At most FB_MUTANTS_MAX of them (40): the new ones first, the
//              rest spread evenly, and it says how many are left to the weekly run
//     pattern  only the mutants whose names match (a regular expression)
// Writes tests/.results/mutants.xml (one case per mutant) and mutants.log; exits 1 if a mutant went uncaught,
// or its text isn't in the file any more (the list must follow the code).
// Each entry: { name, file, find (exact text, once in the file), replace, suite, only (FB_ONLY, optional),
// expect (a regular expression matched against the names of the failed checks), fresh (optional: the break
// leaves Home Assistant changed, so start a fresh one after it), env (optional: what its suite is run with. A break that a claim about every
// case sees only in a rare one names how many pairs it takes, FB_CLAIMS, rather than be seen by luck) }.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { write, read } = require('./lib/junit');

const root = path.join(__dirname, '..');
// --shard=i/n (0.36.11): the i-th of n parts of the list (every n-th mutant, so each part has its share of the slow
// ones). The weekly job runs the parts side by side: all 800 in one job passed its 90 minutes and was cancelled.
const args = process.argv.slice(2), ha = args.includes('--ha'), pat = args.find((a) => !a.startsWith('--'));
const shardArg = args.find((a) => /^--shard=\d+\/\d+$/.test(a)), shard = shardArg ? shardArg.slice(8).split('/').map(Number) : null;
// an option it doesn't know is a mistake, not a reason to run every mutant (each run breaks the code for minutes)
const sinceArg = args.find((a) => /^--changed=.+$/.test(a));
const odd = args.filter((a) => a.startsWith('--') && a !== '--ha' && a !== shardArg && a !== sinceArg);
if (odd.length || (shard && !(shard[0] >= 1 && shard[0] <= shard[1]))) { console.error(`mutants.js: no option ${odd.join(', ') || shardArg} (usage: node tests/mutants.js [--ha] [--shard=i/n] [--changed=base] [pattern])`); process.exit(2); }
const R = process.env.FB_RESULTS || path.join(__dirname, '.results');
const work = path.join(R, 'mutants'), keep = path.join(work, 'originals');
fs.mkdirSync(keep, { recursive: true });
// one run at a time: a second one put back the break the first was looking at, and the first then left its own in the code
const lock = path.join(work, 'running');
const other = (() => { try { const pid = Number(fs.readFileSync(lock, 'utf8')); process.kill(pid, 0); return pid; } catch (e) { return 0; } })();
if (other) { console.error(`mutants.js: another run is going (process ${other}); wait for it, or stop it and what it runs`); process.exit(2); }
fs.writeFileSync(lock, String(process.pid));
process.on('exit', () => fs.rmSync(lock, { force: true }));
const log = fs.openSync(path.join(R, 'mutants.log'), 'w');
const say = (s) => { console.log(s); fs.writeSync(log, s + '\n'); };

// a run stopped half way leaves the code broken: put back anything an earlier run kept
for (const f of fs.readdirSync(keep)) {
  const orig = Buffer.from(f, 'base64url').toString();
  fs.copyFileSync(path.join(keep, f), path.join(root, orig)); fs.rmSync(path.join(keep, f));
  say('put back ' + orig + ' (a run before this one stopped half way)');
}
const put = { file: null, text: null };
const restore = () => { if (put.file) { fs.writeFileSync(put.file, put.text); fs.rmSync(path.join(keep, Buffer.from(path.relative(root, put.file)).toString('base64url')), { force: true }); put.file = null; } };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { restore(); process.exit(130); });

const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'mutants.json'), 'utf8'));
const realHA = (m) => /^(apitest|e2e-)/.test(m.suite);
const served = (m) => /^custom_components\//.test(m.file);
const picked = all.filter((m) => (!pat || new RegExp(pat).test(m.name)) && (ha || !realHA(m)));
// --changed (0.38.1): what a pull request runs of them. A mutant is the change's own when it is new or altered, or when
// the lines it breaks are among those the change wrote; one that only moved to another suite comes last
function ofChange(l, base) {
  const { since, git } = require('./affected'), from = since(base), key = (m) => JSON.stringify([m.file, m.find, m.replace, m.expect]);
  const was = JSON.parse(git('show', `${from}:tests/mutants.json`)), had = new Set(was.map(key)), same = new Set(was.map((m) => JSON.stringify(m)));
  const lines = {}, hunks = (f) => lines[f] || (lines[f] = [...git('diff', '-U0', from, '--', f).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)].map((x) => [Number(x[1]), Number(x[1]) + Math.max(1, x[2] === undefined ? 1 : Number(x[2])) - 1]));
  const touched = (m) => { const h = hunks(m.file); if (!h.length) return false; const t = fs.readFileSync(path.join(root, m.file), 'utf8'), at = t.indexOf(m.find); if (at < 0) return true;
    const a = t.slice(0, at).split('\n').length, b = a + m.find.split('\n').length - 1; return h.some(([x, y]) => x <= b && y >= a); };
  // (0.39.0b16) a break that only made-up cases see (tests/claims.test.js) is seen by the cases its generator makes: when that was changed, every
  // one of them is the change's own. Seven homes more in the generator, and two breaks went unseen until the weekly run said so
  const made = (m) => m.suite === 'claims' && hunks('tests/claims.test.js').length > 0;
  const fresh = l.filter((m) => !had.has(key(m))), near = l.filter((m) => had.has(key(m)) && (touched(m) || made(m))), moved = l.filter((m) => had.has(key(m)) && !same.has(JSON.stringify(m)) && !near.includes(m));
  const max = Number(process.env.FB_MUTANTS_MAX || 40), out = [], some = (x, n) => (x.length <= n ? x : Array.from({ length: Math.max(0, n) }, (_, i) => x[Math.floor(i * x.length / n)]));
  for (const x of [fresh, near, moved]) out.push(...some(x, max - out.length));
  const found = fresh.length + near.length + moved.length;
  say(`of this change: ${fresh.length} new or altered, ${near.length} in lines it changed, ${moved.length} moved` + (found > out.length ? `; ${out.length} run here, ${found - out.length} are left to the weekly run` : ''));
  return out;
}
const mine = sinceArg ? ofChange(picked, sinceArg.slice(10)) : picked;
const list = shard ? mine.filter((m, i) => i % shard[1] === shard[0] - 1) : mine;
say(`${list.length} of ${all.length} mutants` + (shard ? ` (part ${shard[0]} of ${shard[1]})` : '') + (ha ? '' : ' (not the real-Home Assistant ones: --ha)'));
// a fresh Home Assistant once; each mutant then uses it as it is, but one that breaks the tests' own clean-up
// ("fresh": true) leaves things behind, so a fresh one is started after it
const fresh = () => {
  const r = spawnSync('sh', ['tests/run.sh', '--ha', '--only', '^$'], { cwd: root, encoding: 'utf8', env: Object.assign({}, process.env, { FB_OUT: path.join(work, 'start') }) });
  if (r.status) { say('Home Assistant did not start:\n' + r.stdout + r.stderr); process.exit(1); }
};
if (ha && list.some(realHA)) fresh();

const cases = [];
for (const m of list) {
  const t0 = Date.now(), file = path.join(root, m.file);
  const text = fs.readFileSync(file, 'utf8'), n = text.split(m.find).length - 1;
  const name = `${m.name}: ${m.suite} catches it`;
  if (n !== 1) { cases.push({ name, ok: false, detail: `the text to break is in ${m.file} ${n} times, not once: update tests/mutants.json` }); say('STALE ' + m.name); continue; }
  fs.writeFileSync(path.join(keep, Buffer.from(m.file).toString('base64url')), text);
  put.file = file; put.text = text;
  fs.writeFileSync(file, text.replace(m.find, () => m.replace));
  const out = path.join(work, m.suite + '-' + cases.length);
  let r;
  try {
    // (0.37.0rc3) Home Assistant serves the board from a copy it makes when it starts (never the files as they are
    // now), so a break in the board's own files is only on the page of a Home Assistant started after it: such a
    // mutant gets a fresh one. Until this, every real-Home Assistant mutant in the board's files passed unseen.
    r = spawnSync('sh', ['tests/run.sh', ...(realHA(m) ? (served(m) ? ['--ha'] : ['--ha', '--keep']) : []), '--only', `^${m.suite}$`], {
      cwd: root, encoding: 'utf8',
      // (0.38.0rc24) a backend mutant that names one case by its plain name runs that case, not the whole suite
      env: Object.assign({}, process.env, { FB_OUT: out, FB_RETRIES: '0', FB_ONLY: m.only || '', FB_QUARANTINE: path.join(work, 'none.json'), FB_PY_K: m.suite === 'backend' && /^[A-Za-z0-9_|]+$/.test(m.expect) ? m.expect.split('|').join(' or ') : '' }, m.env || {}),
    });
  } finally { restore(); }
  const rep = path.join(out, m.suite + '.xml');
  const failed = fs.existsSync(rep) ? read(rep).failed : null;
  const re = new RegExp(m.expect);
  const hit = failed && failed.filter((f) => re.test(f));
  const ok = !!(hit && hit.length);
  const detail = ok ? '' : failed == null ? `${m.suite} wrote no report (it crashed): ${(r.stdout || '').split('\n').slice(-6).join(' | ')}`
    : failed.length ? `other checks failed, not /${m.expect}/: ${failed.slice(0, 5).join('; ')}` : `nothing failed: the break went unseen`;
  cases.push({ name, ok, detail, ms: Date.now() - t0 });
  say(`${ok ? 'CAUGHT' : 'MISSED'} ${m.name} (${((Date.now() - t0) / 1000).toFixed(0)} s)${detail ? '  -- ' + detail : '  by: ' + hit.slice(0, 2).join('; ').slice(0, 240)}`);
  if (ok) fs.rmSync(out, { recursive: true, force: true });
  // ... and the one after it must not be served the broken copy
  if ((m.fresh || served(m)) && realHA(m)) fresh();
}
write(path.join(R, 'mutants.xml'), 'mutants', cases);
const missed = cases.filter((c) => !c.ok).length;
say(`\nmutants: ${cases.length - missed}/${cases.length} caught`);
process.exit(missed ? 1 : 0);
