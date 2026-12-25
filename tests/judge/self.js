// The judge's tests tested: node tests/judge/self.js
// The build on paper (paper.js) is right, and passes every case. Then it is wrong in one way at a time, and the case that is
// about it has to fail, by the check named here.
const { spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..', '..');

const WRONG = [
  ['final-only', 'R3 Vacation comes', 'the rule: newly broken', 'only the end is looked at'],
  ['late', 'R3 Vacation comes', 'when it was first broken', 'the time it breaks is a minute off'],
  ['not-before', 'R4 Vacation', 'the rule: already broken', 'what was broken before is called new'],
  ['instant', 'R11c', 'the rule: newly broken', 'no seconds allowed, and an overlap of an instant isn\'t seen'],
  ['hours', 'R1 Vacation', 'how long the light was on', 'the time it is on is wrong'],
  ['timing-hidden', 'R2 Vacation', 'the change itself is said', 'nothing breaks, so nothing is said of the change'],
  ['silent', 'R3 Vacation comes', 'said on the page, in full', 'the driver answers what the page doesn\'t say'],
  ['draft-lost', 'back to Edit', 'the draft as it was', 'the draft is lost on the way back'],
  ['mouse', 'keyboard', 'no click, tap or mouse', 'the keyboard isn\'t enough'],
  ['pass-unknown', 'R6a', 'can\'t tell', 'a pass from missing evidence'],
  ['pass-unknown', 'R6b', 'can\'t tell', 'the same, with nothing in the home either'],
  ['pass-unknown', 'R12', 'it can\'t tell', 'history that isn\'t there counted as the same'],
  ['stale', 'R7 The draft', 'no answer, or one for the time as it is now', 'an old answer shown as current'],
  ['stale', 'R7 Cancelled', 'no answer turns up', 'an answer turning up after Cancel'],
  ['forgets', 'R9', 'still has the rule of a kind', 'a rule it doesn\'t know is dropped'],
  ['by-name', 'R9', 'the rule is there, on the same light', 'the light is kept by its name'],
  ['writes', 'R10', 'nothing was asked to change', 'the comparison writes'],
];
const run = (env) => { const r = spawnSync('npx', ['playwright', 'test', '-c', 'tests/judge/config.js'], { cwd: root, encoding: 'utf8', env: { ...process.env, FB_JUDGE_DRIVER: './paper', ...env }, maxBuffer: 1 << 28 }); return { ok: r.status === 0, fails: [...new Set((r.stdout + r.stderr).split('\n').filter((l) => /^FAIL /.test(l)))], n: +((/(\d+) passed/.exec(r.stdout) || [])[1] || 0) }; };

let bad = 0;
const right = run({ FB_JUDGE_WRONG: '' });
console.log(`${right.ok ? 'ok  ' : 'BAD '} right: every case passes (${right.n})`); if (!right.ok) { bad++; console.log(right.fails.join('\n')); }
for (const [how, only, by, what] of WRONG) {
  const r = run({ FB_JUDGE_WRONG: how, FB_ONLY: only }), hit = r.fails.some((l) => l.includes(by));
  if (!hit) bad++;
  console.log(`${hit ? 'ok  ' : 'BAD '} ${what}: ${hit ? 'caught' : 'NOT caught by "' + by + '"'}${hit ? '' : '\n' + (r.fails.join('\n') || '(nothing failed)')}`);
}
console.log(bad ? `${bad} wrong` : 'the judge\'s tests hold'); process.exitCode = bad ? 1 : 0;
