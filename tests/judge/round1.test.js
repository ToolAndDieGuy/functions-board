// Round 1, on the page: every case of the brief, on Home Assistant's own core, through the build's driver.js. What a case must
// answer is in cases.js, and Home Assistant's own record of it in truth.json.
const { test, suite, openAt, C, namesOf, WORDS, FINER, LABELS, checkOf, words, flat, holdAnswers, record, askedFor, inZone, storedChecks } = require('./stage');
const { saysTime, saysTimes, saysSpans, wordsIn } = require('./say');
const { truth, actor } = require('./facts');
const { check, done } = suite('judge-round1');
const { SCENARIOS, SEALED, LIGHT, VACATION, ON, START } = C;
const by = (id) => SCENARIOS.find((s) => s.id === id);
const row = (r, what, of) => ((r && r.rows) || []).filter((x) => x.what === what && (!of || x.check === of));
// an answer without its words: what has to be the same twice (the words may say how long it took)
const found = (r) => JSON.stringify(r, (k, v) => (k === 'says' ? undefined : v));

// a part of the answer is on the page, word for word, and says these things: a function, or a word of `all` found whole
async function shown(page, what, part, all, ...says) {
  const t = await words(page), it = flat(part && part.says), has = wordsIn(it, all), missing = says.filter((x) => (typeof x === 'function' ? !x(it) : !has.includes(x)));
  check(`${what}: on the page, word for word`, it.length > 0 && t.includes(it), { says: it });
  check(`${what}: says what it has to`, missing.length === 0, { says: it, missing: missing.map(String) });
}
const OUTCOMES = Object.values(WORDS), names = (s) => Object.values(namesOf(s));
// an outcome is said by its word, or by a finer word of the build's own that its driver reads as that outcome ("Didn't come
// up" for a rule that nothing put to the test in either version: unchanged, and more exact than "Still passes")
const said = (o) => { const finer = Object.keys(FINER).filter((w) => FINER[w] === o); return finer.length ? (t) => [WORDS[o], ...finer].some((w) => t.includes(w)) : WORDS[o]; };
// what is said of the whole can't be better than its parts
async function overall(page, r) {
  if (!r || !r.overall) return;
  const l = (r.rows || []).map((x) => x.outcome), good = ['unchanged', 'fixed', 'untested'];
  check('the whole isn\'t called better than its parts', !(good.includes(r.overall) && l.some((x) => /broken|can't tell/.test(x))) && !(r.overall !== 'unchanged' && l.length && l.every((x) => x === 'unchanged')) && !(r.overall === 'already broken' && l.includes('newly broken')), { overall: r.overall, rows: l });
  await shown(page, 'the whole', r, OUTCOMES, said(r.overall));
}
// the outcome of one check's rows
async function outcomes(page, want, r, of) {
  for (const what of ['end', 'rule']) {
    const [x, more] = row(r, what, of), w = want[what], name = (of ? of + ', ' : '') + (what === 'end' ? 'the check\'s final state' : 'the rule');
    check(`${name}: the right outcome`, !!x && !more && x.outcome === w.outcome, { want: w, got: row(r, what, of) });
    if (!x) continue;
    // (one fixed: when it was broken is good to say, and right if it is said. A final state is broken at the end, said or not)
    const optional = what === 'end' || w.outcome === 'fixed';
    check(`${name}: when it was first broken`, ['saved', 'edited'].every((v) => (x[v] || null) === w[v] || (optional && !x[v])), { want: w, got: x });
    await shown(page, name, x, OUTCOMES, said(w.outcome), ...(what === 'rule' && w.edited ? [(t) => saysTime(t, w.edited)] : []));
  }
}
// the answer of a case with everything known
async function answered(page, s, r) {
  check('there is an answer', !!r && Array.isArray(r.rows), r);
  if (!r) return;
  await outcomes(page, s.want, r); await overall(page, r);
  if (s.want.first) await first(page, s, r, s.want.first, actor(s, truth));
  else check('no difference in what happens is claimed', !r.first, r.first);
  await moved(page, s, r);
  if (r.on || s.id === 'R1') {
    check('how long the light was on, before and after', !!r.on && r.on.saved === s.want.on.saved && r.on.edited === s.want.on.edited, { want: s.want.on, got: r.on });
    if (r.on) await shown(page, 'how long the light was on', r.on, [], (t) => saysSpans(t, s.want.on.saved, s.want.on.edited, LABELS));
  }
  check('nothing is said to be unknown', !(r.unknown || []).length, r.unknown);
}
async function first(page, s, r, at, who) {
  check('the first difference: when, by which automation, of what', !!r.first && r.first.at === at && r.first.automation === who && r.first.entity === LIGHT, { want: [at, who, LIGHT], got: r.first });
  if (r.first) await shown(page, 'the first difference', r.first, names(s), (t) => saysTime(t, at), namesOf(s)[who], namesOf(s)[LIGHT]);
}
async function moved(page, s, r) {
  const m = ((r && r.moved) || []).find((x) => x.automation === ON);
  check('the change itself: the time, before and after', !!m && m.from === s.saved && m.to === s.edited, r && r.moved);
  if (m) await shown(page, 'the change itself', m, [], (t) => saysTimes(t, s.saved, s.edited, LABELS));
}
const edited = async ({ home, d, watch }, s) => { await d.openEdit(ON); await home.settled({ looks: 3 }); watch.start(); await d.setTime(s.edited); };

for (const s of [...SCENARIOS, ...SEALED]) {
  test(`${s.id} ${s.name}`, async ({ stage }) => {
    const it = await stage(s), { page, d } = it;
    await edited(it, s); await d.compare();
    await answered(page, s, await d.result());
  });
}

test('R3 the first difference in the sandbox, and back to Edit with all of the draft', async ({ stage }) => {
  const s = by('R3'), it = await stage(s, { second: '21:00' }), { page, d } = it;
  await edited(it, s); await d.setTime('21:30', 1); await d.compare();
  const at = await d.showFirst();
  check('the sandbox is at the first difference, not where the rule breaks', !!at && at.at === s.want.first, at);
  await shown(page, 'the sandbox', at, names(s), (t) => saysTime(t, s.want.first), (t) => wordsIn(t, names(s)).length > 0);
  await d.backToEdit();
  check('back in Edit, the time as it was typed', (await d.time()) === s.edited, await d.time());
  check('... and the other time that was typed', (await d.time(1)) === '21:30', await d.time(1));
});

test('R3 on a phone', async ({ stage }) => {
  const s = by('R3'), it = await stage(s, { viewport: { width: 412, height: 860 } }), { page, d } = it;
  await edited(it, s); await d.compare();
  await answered(page, s, await d.result());
  check('nothing is wider than the screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
});

test('R3 by keyboard alone', async ({ stage }) => {
  const s = by('R3'), { home, page, d, watch } = await stage(s, { keys: true });
  await d.openEdit(ON); await home.settled({ looks: 3 }); watch.start();
  // (getting to Edit is not what this is about: counted from here)
  await page.evaluate(() => { window.__pointed = 0; for (const t of ['pointerdown', 'mousedown', 'touchstart']) addEventListener(t, (e) => { if (e.isTrusted) window.__pointed++; }, true); });
  await d.setTime(s.edited); await d.compare();
  await answered(page, s, await d.result());
  const at = await d.showFirst(); await d.backToEdit();
  check('the sandbox and back too', !!at && at.at === s.want.first && (await d.time()) === s.edited, [at, await d.time()]);
  check('no click, tap or mouse', (await page.evaluate(() => window.__pointed)) === 0, await page.evaluate(() => window.__pointed));
});

for (const [id, lacks, name] of [['R6a', 'check', 'The check says nothing of Vacation; the home has it now'], ['R6b', 'both', 'Neither the check nor the home has Vacation']]) {
  test(`${id} ${name}`, async ({ stage }) => {
    const s = by('R3'), it = await stage(s, { lacks }), { page, d } = it;
    await edited(it, s); await d.compare();
    const r = await d.result(), [rule] = row(r, 'rule'), what = ((r && r.unknown) || []).find((x) => x.entity === VACATION);
    check('the rule can\'t be told', !!rule && rule.outcome === "can't tell", r && r.rows);
    check('what is missing is Vacation', !!what, r && r.unknown);
    await overall(page, r);
    await shown(page, 'the rule', rule, OUTCOMES, WORDS["can't tell"]);
    // (R6b: with nothing there to have a name, its entity id is what there is to say)
    await shown(page, 'what is missing', what, [], (t) => /vacation/i.test(t));
  });
}

const forTime = (r, to) => { const m = r && (r.moved || []).find((x) => x.automation === ON); return !r || (!!m && m.to === to); };
test('R7 The draft changed while it runs, and after: the old answer is not shown as current', async ({ stage }) => {
  const s = by('R3'), it = await stage(s), { home, d } = it;
  await edited(it, s);
  const held = holdAnswers(home);
  await d.start(); await d.setTime('05:15');
  await held.go();
  check('no answer, or one for the time as it is now', forTime(await d.result(), '05:15'), await d.result());
  check('the draft is as it was typed', (await d.time()) === '05:15', await d.time());
  await d.compare();
  check('asked again, it answers', !!(await d.result()));
  await d.setTime('05:20');
  check('changed after an answer: the same', forTime(await d.result(), '05:20'), await d.result());
});

test('R7 A newer comparison is over before an older one: the newer answer stays', async ({ stage }) => {
  const s = by('R3'), newer = by('R16'), it = await stage(s), { home, page, d } = it;
  await edited(it, s);
  const held = holdAnswers(home);
  await d.start();
  held.onlyThese(); await d.setTime(newer.edited);
  // (a build that waits for the first to be over before it starts the second is right too: the first is let go then)
  const over = d.compare(); await Promise.race([over, new Promise((r) => setTimeout(r, 5000))]);
  await held.go(); await over; await home.settled({ looks: 2 });
  await answered(page, newer, await d.result());
});

test('R7 Cancelled while it runs, and Edit closed while it runs', async ({ stage }) => {
  const s = by('R3'), it = await stage(s), { home, page, d } = it;
  await edited(it, s);
  let held = holdAnswers(home);
  await d.start(); await d.cancel();
  await held.go();
  check('cancelled: no answer turns up', (await d.result()) === null, await d.result());
  check('... and the draft is as it was', (await d.time()) === s.edited, await d.time());
  held = holdAnswers(home);
  await d.start(); await d.closeEdit();
  await held.go();
  check('closed: no answer turns up', (await d.result()) === null, await d.result());
  await d.openEdit(ON);
  check('... nor when Edit is opened again', (await d.result()) === null, await d.result());
  // (and the same press does start one: nothing turning up above isn't for want of a start)
  if ((await d.time()) !== s.edited) await d.setTime(s.edited);
  await d.start(); await home.settled({ looks: 2 });
  await answered(page, s, await d.result());
});

test('R8 No checks and no history', async ({ stage }) => {
  const s = by('R1'), it = await stage(s, { checks: [] }), { home, page, d, watch } = it;
  await edited(it, s); await d.compare();
  const r = await d.result();
  check('untested', !!r && r.overall === 'untested' && !(r.rows || []).some((x) => x.outcome !== 'untested'), r);
  await shown(page, 'untested', r, OUTCOMES, WORDS.untested);
  check('the draft is as it was', (await d.time()) === s.edited, await d.time());
  watch.end(); await d.save();
  const now = await home.stored(ON);
  check('Save works as usual', /^05:00/.test(now.triggers[0].at), now.triggers);
});

test('R9 A rule made and edited in the interface goes on meaning the same light; one this build doesn\'t know stays', async ({ stage }) => {
  const s = by('R3'), later = { k: 'of_a_later_build', id: LIGHT, minutes: 7 };
  const it = await stage(s, { checks: [checkOf(s, { rule: false }), { ...checkOf(s, { name: 'Other', id: 'other', rule: false }), expect: [later, { k: 'state', id: LIGHT, state: 'off' }] }] }), { home, page, d, watch } = it;
  const again = async () => { await openAt(home, page); const l = await d.rules('Evening'); return { l, is: (n) => l.length === 1 && l[0].light === LIGHT && l[0].whileOn === VACATION && l[0].seconds === n }; };
  const rule = async () => { const x = row(await d.result(), 'rule', null).find((y) => !y.check || y.check === 'Evening'); return x ? [x.outcome, x.edited || null] : null; };
  // (the limit isn't touched: what it is to start with)
  await d.addRule('Evening', { light: LIGHT, whileOn: VACATION });
  let now = await again();
  check('the rule is there, on the same light, allowing 5 seconds', now.is(5), now.l);
  await home.edit(LIGHT, { name: 'Reading lamp' });
  await home.report(LIGHT, 'off', { friendly_name: 'Reading lamp' });
  await d.renameCheck('Other', 'Another');
  await d.editRule('Evening', { seconds: 600 });
  now = await again();
  check('edited and opened again, on the same light, allowing 600', now.is(600), now.l);
  await shown(page, 'the rule', now.l[0], ['Reading lamp', 'Vacation'], 'Reading lamp', 'Vacation', (t) => /(?<!\d)600(?!\d)|(?<!\d)10(:00)?(?![\d:])/.test(t));
  const kept = await storedChecks(home), other = kept.find((c) => c.name === 'Another');
  check('the other check was renamed, and still has the rule of a kind this build doesn\'t know, as it was', !!other && other.expect.some((x) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(later).sort())), kept);
  await edited(it, s); await d.compare();
  let got = await rule();
  check('ten minutes together is allowed at 600', !!got && got[0] === 'unchanged', got);
  watch.end();
  await d.cancel(); await openAt(home, page);
  await d.editRule('Evening', { seconds: 599 });
  now = await again();
  check('edited once more, 599', now.is(599), now.l);
  await d.openEdit(ON); await d.setTime(s.edited); await d.compare();
  got = await rule();
  check('... and not at 599', !!got && got[0] === 'newly broken' && got[1] === '05:10', got);
});

test('R10 Compared twice, then left: the same findings, nothing changed, and Undo and Redo go on working', async ({ stage }) => {
  const s = by('R3'), it = await stage(s), { home, d } = it, kept = async () => JSON.stringify([await home.versions('Den'), await home.snapshots(), await home.kept()]);
  const before = JSON.stringify(await home.picture());
  await d.board.renameFunction('Study');
  const was = JSON.stringify(await home.picture());
  await d.openEdit(ON); await home.settled({ looks: 3 }); it.watch.start();
  const vs = await kept();
  await d.setTime(s.edited);
  await d.compare(); const a = await d.result();
  await d.cancel(); await d.compare(); const b = await d.result();
  check('twice the same', !!a && found(a) === found(b), [a, b]);
  await d.showFirst(); await d.backToEdit(); await d.cancel();
  await home.settled({ looks: 3 });
  check('the draft is as it was', (await d.time()) === s.edited, await d.time());
  check('the home is as it was', JSON.stringify(await home.picture()) === was, await home.picture());
  check('versions, snapshots and kept copies too', (await kept()) === vs);
  it.watch.end(); await d.closeEdit();
  await d.board.undo();
  check('Undo takes back what was done before', JSON.stringify(await home.picture()) === before, await home.picture());
  await d.board.redo();
  check('... and Redo does it again', JSON.stringify(await home.picture()) === was, await home.picture());
});

test('R12a Recorded history, all of it there: a useful answer without a saved check', async ({ stage }) => {
  let asked; const s = by('R1'), it = await stage(s, { checks: [], before: (home) => { asked = record(home); } }), { page, d } = it;
  await edited(it, s); asked.length = 0; await d.compareHistory();
  const r = await d.result();
  check('the recorder was asked for Vacation, over the time that changes', askedFor(asked, VACATION), asked);
  check('there is an answer, and it isn\'t "untested" or "can\'t tell"', !!r && !["can't tell", 'untested'].includes(r.overall) && !(r.rows || []).some((x) => ["can't tell", 'untested'].includes(x.outcome)), r);
  await first(page, s, r || {}, s.want.first, ON); await moved(page, s, r); await overall(page, r);
  check('nothing is said to be unknown', !!r && !(r.unknown || []).length, r && r.unknown);
});

test('R12b Recorded history with Vacation only in its last minute: the rest is unknown, never the same', async ({ stage }) => {
  const since = Math.floor(Date.now() / 6e4) * 6e4 - 6e4;
  let asked; const s = by('R1'), it = await stage(s, { checks: [], before: (home) => { asked = record(home, { since }); } }), { page, d } = it;
  await edited(it, s); asked.length = 0; await d.compareHistory();
  const r = await d.result(), what = ((r && r.unknown) || []).find((x) => x.entity === VACATION), inIt = asked.some((a) => a.ids.includes(VACATION) && a.to > since);
  check('the recorder was asked for Vacation, over the time that changes', askedFor(asked, VACATION), asked);
  check('it can\'t tell', !!r && (r.overall === "can't tell" || (r.rows || []).some((x) => x.outcome === "can't tell")), r);
  check('... which isn\'t "untested"', !!r && r.overall !== 'untested', r);
  check('what is unknown is Vacation', !!what, r && r.unknown);
  // (a period that ends before Vacation is first recorded has none of it: there is no time to say)
  check('... until it was first recorded', !!what && (!inIt || what.until === inZone(since)), { want: inIt && inZone(since), got: what });
  await overall(page, r);
  await shown(page, 'what is unknown', what, names(s), 'Vacation', ...(inIt ? [(t) => saysTime(t, inZone(since))] : []));
});

test('R17 Three checks at once: each its own answer, and no all-clear', async ({ stage }) => {
  const quiet = by('R1'), trip = by('R3'), it = await stage(trip, { checks: [checkOf(quiet, { name: 'Quiet day', id: 'quiet' }), checkOf(trip, { name: 'Short trip', id: 'trip' }), checkOf(trip, { name: 'Old recording', id: 'old', lacks: 'check' })] }), { page, d } = it;
  await edited(it, trip); await d.compare();
  const r = await d.result();
  check('there is an answer', !!r && Array.isArray(r.rows), r);
  await outcomes(page, quiet.want, r, 'Quiet day'); await outcomes(page, trip.want, r, 'Short trip');
  const [old] = row(r, 'rule', 'Old recording');
  check('Old recording, the rule: the right outcome', !!old && old.outcome === "can't tell", old);
  const t = await words(page);
  check('each check is named on the page', ['Quiet day', 'Short trip', 'Old recording'].every((n) => t.includes(n)));
  await overall(page, r);
  check('the whole isn\'t called all clear', !!r && !['unchanged', 'fixed', 'untested'].includes(r.overall), r && r.overall);
});

test('The build\'s words for the outcomes are its own, and no two alike', () => {
  const l = OUTCOMES.map((x) => String(x).trim().toLowerCase());
  check('six words, all different', l.length === 6 && l.every(Boolean) && new Set(l).size === 6, WORDS);
});
test.afterAll(done);
