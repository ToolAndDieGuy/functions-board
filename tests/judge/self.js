// The judge's tests tested: node tests/judge/self.js   (FB_SELF: only the wrong builds whose names match, and no tally)
// The build on paper (paper.js) is right, and passes every case. Then it is wrong in one way at a time, and the case that is
// about it has to fail, by the check named here. **And every check of every case has to have failed for one of them**: a
// check that nothing makes fail is one nobody knows the worth of.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('./cases');
const root = path.join(__dirname, '..', '..');

// [how paper.js is wrong, the tests it is run on, the check that has to fail in them, in words]
const WRONG = [
  ['nothing', 'R1 |R17|R7 The draft', 'there is an answer|asked again, it answers', 'no answer at all'],
  ['final-only', 'R3 Vacation', 'the rule: the right outcome', 'only the end is looked at'],
  ['end-ok', 'R15', 'the check\'s final state: the right outcome', 'the end isn\'t looked at'],
  ['end-early', 'R15', 'the check\'s final state: when it was first broken', 'the end is said to come at another time'],
  ['late', 'R3 Vacation', 'the rule: when it was first broken', 'the time it breaks is a minute off'],
  ['not-before', 'R4 ', 'the rule: the right outcome', 'what was broken before is called new'],
  ['instant', 'R11c', 'the rule: the right outcome', 'no seconds allowed, and an overlap of an instant isn\'t seen'],
  ['one-second', 'R13a', 'the rule: the right outcome', 'any limit is taken as one second'],
  ['sum', 'R14', 'the rule: the right outcome', 'short overlaps are added up'],
  ['closed-only', 'R15', 'the rule: the right outcome', 'an overlap still going on isn\'t counted'],
  ['mute', 'R3 Vacation', 'the check\'s final state: says what it has to|the rule: says what it has to', 'the outcome isn\'t said'],
  ['pm', 'R3 Vacation', 'the rule: says what it has to', '5:10 in the evening for 5:10 in the morning'],
  ['swapped', 'R3 Vacation', 'the change itself: says what it has to', 'both times are there, of the wrong versions'],
  ['timing-hidden', 'R2 ', 'the change itself: the time, before and after', 'nothing breaks, so nothing is said of the change'],
  ['actor', 'R3 Vacation', 'the first difference: when, by which automation, of what', 'the wrong automation is blamed'],
  ['short-name', 'R3 Vacation', 'the first difference: says what it has to', '"Den light on" is taken for "Den light" too'],
  ['invents', 'R2 ', 'no difference in what happens is claimed', 'a difference that isn\'t there'],
  ['hours', 'R1 ', 'how long the light was on, before and after', 'the time it is on is wrong'],
  ['hours-said', 'R1 ', 'how long the light was on: says what it has to', 'both lengths are there, of the wrong versions'],
  ['says-unknown', 'R1 |R12a', 'nothing is said to be unknown', 'something known is said to be unknown'],
  ['all-clear', 'R3 Vacation|R17|R6a', 'the whole isn\'t called better than its parts|the whole isn\'t called all clear', 'all clear over a rule that breaks'],
  ['whole-mute', 'R3 Vacation|R8', 'the whole: says what it has to|untested: says what it has to', 'the whole\'s outcome isn\'t said'],
  ['silent', '.', 'the rule: on the page, word for word|the sandbox: on the page, word for word', 'the driver answers what the page doesn\'t say'],
  ['sandbox-late', 'in the sandbox', 'the sandbox is at the first difference, not where the rule breaks', 'the sandbox opens where the rule breaks'],
  ['sandbox-mute', 'in the sandbox', 'the sandbox: says what it has to', 'the sandbox doesn\'t say where it is'],
  ['draft-lost', 'in the sandbox|keyboard', 'back in Edit, the time as it was typed|... and the other time that was typed|the sandbox and back too', 'the draft is lost on the way back'],
  ['wide', 'phone', 'nothing is wider than the screen', 'too wide for a phone'],
  ['mouse', 'keyboard', 'no click, tap or mouse', 'the keyboard isn\'t enough'],
  ['pass-unknown', 'R6|R12b|R17', 'the rule can\'t be told|what is missing is Vacation|it can\'t tell|what is unknown is Vacation|Old recording, the rule: the right outcome', 'a pass from missing evidence'],
  ['silent-unknown', 'R6a|R12b', 'the rule: says what it has to|what is missing: says what it has to|what is unknown: says what it has to', 'what is missing isn\'t said'],
  ['unknown-what', 'R6a|R12b', 'what is missing is Vacation|what is unknown is Vacation', 'it can\'t tell, and doesn\'t say for want of what'],
  ['stale', 'R7', 'no answer, or one for the time as it is now|changed after an answer: the same|cancelled: no answer turns up|closed: no answer turns up|... nor when Edit is opened again', 'an old answer shown as current'],
  ['forgets-draft', 'R7|R8|R10', 'the draft is as it was typed|... and the draft is as it was|the draft is as it was', 'the draft is changed by comparing'],
  ['untested-passes', 'R8', 'untested', 'a pass for want of anything to try it on'],
  ['save', 'R8', 'Save works as usual', 'Save doesn\'t save'],
  ['default', 'R9', 'the rule is there, on the same light, allowing 5 seconds', 'the limit starts at something else'],
  ['by-name', 'R9', 'the rule is there, on the same light, allowing 5 seconds', 'the light is kept by its name'],
  ['edit-ignored', 'R9', 'edited and opened again, on the same light, allowing 600|edited once more, 599|ten minutes together is allowed at 600', 'an edit of a rule isn\'t kept'],
  ['one-second', 'R9', 'ten minutes together is allowed at 600', 'the limit is kept, and not gone by'],
  ['final-only', 'R9', '... and not at 599', 'the rule is kept, and not gone by'],
  ['old-name', 'R9', 'the rule: says what it has to', 'the light\'s new name isn\'t shown'],
  ['forgets', 'R9', 'the other check was renamed, and still has the rule', 'a rule it doesn\'t know is dropped'],
  ['writes', 'R10', 'the home is as it was|nothing was asked to change while comparing', 'the comparison changes the home'],
  ['writes', 'R12a|R6a|in the sandbox', 'nothing was asked to change while comparing', 'the same, wherever it compares'],
  ['keeps', 'R10', 'versions, snapshots and kept copies too', 'the comparison leaves a snapshot'],
  ['unheard', 'R1 ', 'nothing was asked to change while comparing', 'a command nobody has said only reads'],
  ['chatty', 'R10', 'twice the same', 'two comparisons of the same differ'],
  ['undo', 'R10', 'Undo takes back what was done before|... and Redo does it again', 'the comparison is in the way of Undo'],
  ['history-lazy', 'R12a|R12b', 'the recorder was asked for Vacation, over the time that changes', 'history that was never read'],
  ['history-never', 'R12a', 'there is an answer, and it isn\'t "untested" or "can\'t tell"', 'it can never tell from history'],
  ['history-untested', 'R12b', '... which isn\'t "untested"', 'a gap in history called untested'],
  ['no-until', 'R12b', '... until it was first recorded', 'a gap without its end'],
  ['merged', 'R17', 'Short trip, the rule: the right outcome|Quiet day, the check\'s final state: the right outcome', 'three checks\' answers in one'],
  ['unnamed', 'R17', 'each check is named on the page', 'whose answer is whose isn\'t said'],
  ['same-words', 'words for the outcomes', 'six words, all different', 'two outcomes by the same word'],
];
// the page tests there are, each to run once and pass
const PAGES = [...[...C.SCENARIOS, ...C.SEALED].map((s) => `${s.id} ${s.name}`), 'R3 the first difference in the sandbox', 'R3 on a phone', 'R3 by keyboard alone', 'R6a ', 'R6b ', 'R7 The draft changed', 'R7 A newer comparison', 'R7 Cancelled while it runs', 'R8 ', 'R9 ', 'R10 ', 'R12a ', 'R12b ', 'R17 ', 'The build\'s words'];

const out = path.join(os.tmpdir(), `judge-self-${process.pid}.json`);
// { tests: [{ title, status, made: every check, failed: those that failed }] }, from Playwright's own report
function run(wrong, only) {
  const env = { ...process.env, FB_JUDGE_DRIVER: './paper', FB_JUDGE_WRONG: wrong, PLAYWRIGHT_JSON_OUTPUT_NAME: out }; for (const k of ['FB_ONLY', 'FB_SUITE', 'FB_JITTER', 'FB_RETRIES', 'CI']) delete env[k]; if (only) env.FB_ONLY = only;
  fs.rmSync(out, { force: true });
  const r = spawnSync('npx', ['playwright', 'test', '-c', 'tests/judge/config.js', '--reporter=json'], { cwd: root, encoding: 'utf8', env, maxBuffer: 1 << 28 });
  if (!fs.existsSync(out)) throw new Error('no report: ' + (r.stdout + r.stderr).slice(-2000));
  const tests = [], walk = (s) => { (s.suites || []).forEach(walk); for (const x of s.specs || []) for (const t of x.tests) { const lines = t.results.flatMap((y) => y.stdout.map((z) => z.text || '')).join('').split('\n'), of = (re) => [...new Set(lines.filter((l) => re.test(l)).map((l) => l.replace(re, '').split('  -- ')[0].replace(/^[^›]* › /, '')).filter(Boolean))]; tests.push({ title: x.title, status: t.status, runs: t.results.length, made: of(/^(?:PASS|FAIL) /), failed: of(/^FAIL /) }); } };
  JSON.parse(fs.readFileSync(out, 'utf8')).suites.forEach(walk); fs.rmSync(out, { force: true });
  return tests;
}
// a check by what it checks, whichever check of three it is of
const plain = (n) => n.replace(/^(Quiet day|Short trip|Old recording), /, '');
let bad = 0; const say = (ok, what, more = []) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${what}${ok ? '' : more.map((x) => '\n       ' + x).join('')}`); };

(async () => {
  console.log(await require('./versions')(root));
  const some = process.env.FB_SELF ? new RegExp(process.env.FB_SELF) : null, made = new Set(), caught = new Set();
  if (!some) {
    const right = run('', null), off = right.filter((t) => t.status !== 'expected' || t.runs !== 1);
    const count = PAGES.map((p) => [p, right.filter((t) => t.title.startsWith(p)).length]).filter(([p, n]) => n !== 1);
    say(!off.length && !count.length && right.length === PAGES.length, `right: every page test there is ran once and passed (${right.length})`, [...off.map((t) => `${t.title}: ${t.status} ${t.failed.join('; ')}`), ...count.map(([p, n]) => `${p}: ran ${n} times`), `${right.length} ran, ${PAGES.length} there are`]);
    right.forEach((t) => t.made.forEach((n) => made.add(plain(n))));
  }
  for (const [how, only, by, what] of WRONG) {
    if (some && !some.test(how)) continue;
    const tests = run(how, only), failed = new Set(tests.flatMap((t) => t.failed)), missed = by.split('|').filter((n) => ![...failed].some((f) => f === n || f.startsWith(n) || f.endsWith(n)));
    failed.forEach((n) => caught.add(plain(n)));
    say(tests.length > 0 && !missed.length, what, [`not caught by: ${missed.join('; ')}`, `failed: ${[...failed].join('; ') || 'nothing'}`]);
  }
  if (!some) { const never = [...made].filter((n) => !caught.has(n)); say(!never.length, `every check has been seen to fail (${made.size})`, never); }
  console.log(bad ? `${bad} wrong` : 'the judge\'s tests hold'); process.exitCode = bad ? 1 : 0;
})();
