// Round 1, on the page: every case of the brief, on Home Assistant's own core, through the build's driver.js. What a case must
// answer is in cases.js, and Home Assistant's own record of it in truth.json.
const { test, suite, openAt, C, NAMES, WORDS, checkOf, words, flat, saysTime, saysSpan, wrote, holdAnswers, record, storedChecks } = require('./stage');
const { check, done } = suite('judge-round1');
const { SCENARIOS, SEALED, LIGHT, VACATION, ON } = C;
const by = (id) => SCENARIOS.find((s) => s.id === id);
const row = (r, what) => ((r && r.rows) || []).filter((x) => x.what === what);

// a part of the answer is on the page, word for word, and says these things
async function shown(page, what, part, ...says) {
  const t = await words(page), it = flat(part && part.says), missing = says.filter((x) => (typeof x === 'function' ? !x(it) : !it.toLowerCase().includes(String(x).toLowerCase())));
  check(`${what}: said on the page, in full`, it.length > 0 && t.includes(it) && missing.length === 0, { says: it, onThePage: t.includes(it), missing: missing.map(String) });
}
// the answer of a case with everything known
async function answered(page, s, r) {
  check('there is an answer', !!r && Array.isArray(r.rows), r);
  if (!r) return;
  for (const what of ['end', 'rule']) {
    const [x, more] = row(r, what), w = s.want[what], name = what === 'end' ? 'the check\'s final state' : 'the rule';
    check(`${name}: ${w.outcome}`, !!x && !more && x.outcome === w.outcome, { want: w, got: row(r, what) });
    if (!x) continue;
    // (one fixed: when it was broken is good to say, and right if it is said)
    check(`${name}: when it was first broken`, ['saved', 'edited'].every((v) => (x[v] || null) === w[v] || (w.outcome === 'fixed' && !x[v])), { want: w, got: x });
    await shown(page, name, x, WORDS[w.outcome], ...(w.edited ? [(t) => saysTime(t, w.edited)] : []));
  }
  if (s.want.first) {
    check('the first difference: when, by which automation, of what', !!r.first && r.first.at === s.want.first && r.first.automation === (s.want.firstBy || ON) && r.first.entity === LIGHT, { want: s.want.first, got: r.first });
    if (r.first) await shown(page, 'the first difference', r.first, (t) => saysTime(t, s.want.first), NAMES[s.want.firstBy || ON] || '', NAMES[LIGHT]);
  } else check('no difference in what happens is claimed', !r.first, r.first);
  const m = (r.moved || []).find((x) => x.automation === ON);
  check('the change itself is said: the time, before and after', !!m && m.from === s.saved && m.to === s.edited, r.moved);
  if (m) await shown(page, 'the change itself', m, (t) => saysTime(t, s.saved), (t) => saysTime(t, s.edited));
  if (r.on || s.id === 'R1') {
    check('how long the light was on, before and after', !!r.on && r.on.saved === s.want.on.saved && r.on.edited === s.want.on.edited, { want: s.want.on, got: r.on });
    if (r.on) await shown(page, 'how long the light was on', r.on, (t) => saysSpan(t, s.want.on.saved), (t) => saysSpan(t, s.want.on.edited));
  }
  check('nothing is said to be unknown', !(r.unknown || []).length, r.unknown);
}
const edited = async (d, s) => { await d.openEdit(ON); await d.setTime(s.edited); };

for (const s of [...SCENARIOS, ...SEALED]) {
  test(`${s.id} ${s.name}`, async ({ stage }) => {
    const { page, d } = await stage(s);
    await edited(d, s); await d.compare();
    await answered(page, s, await d.result());
  });
}

test('R3 the first difference in the sandbox, and back to Edit', async ({ stage }) => {
  const s = by('R3'), { page, d } = await stage(s);
  await edited(d, s); await d.compare();
  const at = await d.showFirst();
  check('the sandbox is at that moment', !!at && at.at === s.want.first, at);
  await shown(page, 'the sandbox', at, (t) => saysTime(t, s.want.first));
  await d.backToEdit();
  check('back in Edit, the draft as it was', (await d.time()) === s.edited, await d.time());
});

test('R3 on a phone', async ({ stage }) => {
  const s = by('R3'), { page, d } = await stage(s, { viewport: { width: 412, height: 860 } });
  await edited(d, s); await d.compare();
  await answered(page, s, await d.result());
  check('nothing is wider than the screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
});

test('R3 by keyboard alone', async ({ stage }) => {
  const s = by('R3'), { page, d } = await stage(s, { keys: true });
  await d.openEdit(ON);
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
    const s = by('R3'), { page, d } = await stage(s, { lacks });
    await edited(d, s); await d.compare();
    const r = await d.result(), [rule] = row(r, 'rule');
    check('the rule: can\'t tell', !!rule && rule.outcome === "can't tell", r && r.rows);
    check('what is missing is Vacation', !!r && (r.unknown || []).some((x) => x.entity === VACATION), r && r.unknown);
    await shown(page, 'the rule', rule, WORDS["can't tell"]);
    // (R6b: with nothing there to have a name, its entity id is what there is to say)
    await shown(page, 'what is missing', r && (r.unknown || []).find((x) => x.entity === VACATION), 'vacation');
  });
}

test('R7 The draft changed again while it runs: the old answer is not shown as current', async ({ stage }) => {
  const s = by('R3'), { home, d } = await stage(s);
  await edited(d, s);
  const go = holdAnswers(home);
  await d.start(); await d.setTime('05:15');
  await go();
  const r = await d.result(), m = r && (r.moved || []).find((x) => x.automation === ON);
  check('no answer, or one for the time as it is now', !r || (!!m && m.to === '05:15'), r);
  check('the draft is as it was typed', (await d.time()) === '05:15', await d.time());
  await d.compare(); await d.setTime('05:20');
  const r2 = await d.result(), m2 = r2 && (r2.moved || []).find((x) => x.automation === ON);
  check('changed after an answer: the same', !r2 || (!!m2 && m2.to === '05:20'), r2);
});

test('R7 Cancelled while it runs, and Edit closed while it runs', async ({ stage }) => {
  const s = by('R3'), { home, d } = await stage(s);
  await edited(d, s);
  let go = holdAnswers(home);
  await d.start(); await d.cancel();
  await go();
  check('cancelled: no answer turns up', (await d.result()) === null, await d.result());
  check('... and the draft is as it was', (await d.time()) === s.edited, await d.time());
  go = holdAnswers(home);
  await d.start(); await d.closeEdit();
  await go();
  check('closed: no answer turns up', (await d.result()) === null, await d.result());
  await d.openEdit(ON);
  check('... nor when Edit is opened again', (await d.result()) === null, await d.result());
});

test('R8 No checks and no history', async ({ stage }) => {
  const s = by('R1'), { home, page, d } = await stage(s, { checks: [] });
  await edited(d, s); await d.compare();
  const r = await d.result();
  check('untested', !!r && r.overall === 'untested' && !(r.rows || []).some((x) => x.outcome !== 'untested'), r);
  await shown(page, 'it', r, WORDS.untested);
  check('the draft is as it was', (await d.time()) === s.edited, await d.time());
  await d.save();
  const now = await home.stored(ON);
  check('Save works as usual', /^05:00/.test(now.triggers[0].at), now.triggers);
});

test('R9 A rule saved in the interface goes on meaning the same light; one this build doesn\'t know stays', async ({ stage }) => {
  const s = by('R3'), later = { k: 'of_a_later_build', id: LIGHT, minutes: 7 };
  const { home, page, d } = await stage(s, { checks: [checkOf(s, { rule: false }), { ...checkOf(s, { name: 'Other', id: 'other', rule: false }), expect: [later, { k: 'state', id: LIGHT, state: 'off' }] }] });
  await d.addRule('Evening', { light: LIGHT, whileOn: VACATION, seconds: 5 });
  await openAt(home, page);
  await home.edit(LIGHT, { name: 'Reading lamp' });
  await home.report(LIGHT, 'off', { friendly_name: 'Reading lamp' });
  await d.renameCheck('Other', 'Another');
  await openAt(home, page);
  const rules = await d.rules('Evening');
  check('the rule is there, on the same light, with its seconds', rules.length === 1 && rules[0].light === LIGHT && rules[0].whileOn === VACATION && rules[0].seconds === 5, rules);
  await shown(page, 'the rule', rules[0], 'Reading lamp', 'Vacation', '5');
  const kept = await storedChecks(home), other = kept.find((c) => c.name === 'Another');
  check('the other check was renamed, and still has the rule of a kind this build doesn\'t know, as it was', !!other && other.expect.some((x) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(later).sort())), kept);
  await edited(d, s); await d.compare();
  const r = await d.result(), hit = row(r, 'rule').find((x) => x.outcome === 'newly broken');
  check('... and it is what a comparison goes by', !!hit && hit.edited === '05:10', r && r.rows);
});

test('R10 Compared twice, then left: the same findings, nothing written, the draft and Undo as they were', async ({ stage }) => {
  const s = by('R3'), { home, d } = await stage(s);
  await d.openEdit(ON); await home.settled({ looks: 3 });
  const was = await home.picture(), vs = JSON.stringify([await home.versions('Den'), await home.snapshots(), await home.kept()]), undo = await d.board.steps(), from = home.calls.length;
  await d.setTime(s.edited);
  await d.compare(); const a = await d.result();
  await d.cancel(); await d.compare(); const b = await d.result();
  check('twice the same', !!a && JSON.stringify(a) === JSON.stringify(b), [a, b]);
  await d.showFirst(); await d.backToEdit(); await d.cancel();
  await home.settled({ looks: 3 });
  check('the draft is as it was', (await d.time()) === s.edited, await d.time());
  check('nothing was asked to change', wrote(home, from).length === 0, wrote(home, from));
  const now = await home.picture();
  check('the home is as it was', JSON.stringify(now) === JSON.stringify(was), now);
  check('versions, snapshots and kept copies too', JSON.stringify([await home.versions('Den'), await home.snapshots(), await home.kept()]) === vs);
  check('Undo is as it was', JSON.stringify(await d.board.steps()) === JSON.stringify(undo), [undo, await d.board.steps()]);
});

test('R12 Vacation is recorded only from the last minute: the rest is unknown, never the same', async ({ stage }) => {
  const s = by('R1');
  const { page, d } = await stage(s, { checks: [], before: (home) => record(home, (from, to) => {
    const light = [[from, 'off']], day = 864e5;
    // (the light as the saved automations had it: on from 05:30 to 20:00 in New York)
    for (let t = from - (from % 6e4) + 6e4; t < to; t += 6e4) { const hm = new Date(t).toLocaleTimeString('en-GB', { timeZone: C.ZONE, hour: '2-digit', minute: '2-digit' }); if (hm === '05:30') light.push([t, 'on']); if (hm === '20:00' && light.length > 1) light.push([t, 'off']); if (t - from > 8 * day) break; }
    return { [LIGHT]: light, [VACATION]: [[to - 6e4, 'off']], [ON]: [[from, 'on']], [C.OFF]: [[from, 'on']] };
  }) });
  await edited(d, s); await d.compareHistory();
  const r = await d.result();
  check('it can\'t tell', !!r && (r.overall === "can't tell" || r.rows.some((x) => x.outcome === "can't tell")), r);
  check('... and says so of Vacation', !!r && (r.unknown || []).some((x) => x.entity === VACATION), r && r.unknown);
  check('nothing says the whole of it is the same', !!r && r.overall !== 'unchanged', r);
  await shown(page, 'what is unknown', r && (r.unknown || []).find((x) => x.entity === VACATION), 'Vacation');
});

test('The build\'s words for the outcomes are its own, and no two alike', () => {
  const l = Object.values(WORDS).map((x) => String(x).trim().toLowerCase());
  check('six words, all different, none part of another', l.length === 6 && l.every(Boolean) && l.every((x, i) => l.every((y, j) => i === j || !y.includes(x))), WORDS);
});
test.afterAll(done);
