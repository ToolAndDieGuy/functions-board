// The rules a saved check can hold its run to, made in its editor and broken by Explore; and a conflict looked into: tried in
// the sandbox, looked for in the logbook, and said to be meant. (What a rule or a search comes to is tests/rules.test.js.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece, toastSaid } = require('./common');
const L = require('../lib/board-lib');
const { check, done } = suite('board-rules');
const LAMP = 'light.bed_light', MOTION = 'binary_sensor.fb_hall', AWAY = 'input_boolean.fb_away', EV = 'automation.fb_evening', NI = 'automation.fb_night', T0 = Date.parse('2026-01-12T17:00:00Z');
const cfg = (alias, svc, conditions = [], first = []) => ({ alias, description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: MOTION, to: 'on' }], conditions, actions: [...first, { action: 'light.' + svc, target: { entity_id: LAMP } }] });
const ifAway = [{ condition: 'state', entity_id: AWAY, state: 'on' }];
const st = (state) => ({ state, attributes: {} });
const SUN = { state: 'below_horizon', attributes: {} };

// the garage with two more automations that start from the same motion and pull the lamp two ways, when away is on
async function ready(browser, fake, opts, o = {}) {
  const { ctx, page } = await imported(browser, opts), lid = await openFn(page, /garage/i);
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true });
  await fake.setState(MOTION, 'off', { friendly_name: 'Hall motion', device_class: 'motion' });
  await fake.setState(LAMP, 'off', { friendly_name: 'Bed Light' });
  await addPiece(page, fake, EV, cfg('Evening light', 'turn_on'), [lid]);
  if (!o.one) await addPiece(page, fake, NI, cfg('Night light off', 'turn_off', ifAway, [{ delay: 3 }]), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  // (0.39.0b10: with what their configs bring: one that comes to the board before its state does is read again once that is there)
  await until(() => el(page, (b, k) => (b._model && k.every((x) => b._model.nodes.has(x))) || null, o.one ? [EV, LAMP] : [EV, NI, LAMP, AWAY]), 15000);
  return { ctx, page, lid };
}
const saw = (page, where, sel) => el(page, (b, [w, s]) => [...b._$[w].querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), [where, sel]);
const says = (page) => el(page, (b) => { const r = [...b._$.modal.querySelectorAll('.ckrl')].pop(); return r ? r.querySelector('.cket').textContent.replace(/\s+/g, ' ') : null; });
const pick = (page, f, v) => fbq(page, `.modal .ckrl >> nth=-1 >> [data-f="${f}"]`).selectOption(v);

// (0.39.0b10) a check that passes is a line until it is opened: what is said of it closed, and every row opened
const weakOf = (page) => el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.ckr')].map((r) => [r.querySelector('.ckn').textContent, (r.querySelector('.ckweak') || { textContent: '' }).textContent])));
// (0.39.0b16) something kept where the judge, asked how it would come out as it is kept, can't tell → { n: what fn gives, said: the message }
const unheard = async (page, fn, arg) => {
  await el(page, (b) => { b.fbOwnJudge = b._judge; b._judge = { open: async () => ({ hear: async () => ({ says: 'cant', unsure: 'since when it was so', rows: [] }) }) }; });
  const n = await el(page, fn, arg);
  return { n, said: await el(page, (b) => { b._judge = b.fbOwnJudge; return b._$.toast.textContent.trim(); }) };
};
const openRows = (page) => el(page, (b) => { [...b._$.drawer.querySelectorAll('.ckr:not(.open) .rst')].map((x) => x.dataset.id).forEach((id) => b._chkFold(id, true)); });

test('0.39.0 Rules: each kind in the check\'s editor, kept, held to and said', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._openChecks(); }, { id: 'hall', name: 'Someone in the hall', at: T0, items: [EV, NI], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 7200000 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
  await fbq(page, '.drawer .ckr [data-act="chk-more"]').click();
  await fbq(page, '.menu [data-act="chk-rule"]').click();
  await fbq(page, '.modal .ckrl').waitFor();
  const kinds = await el(page, (b) => [...b._$.modal.querySelectorAll('.ckrl select[data-f="k"] option')].map((x) => x.textContent));
  check('0.39.0 a rule is one of five kinds, picked where it stands, by name', kinds.join() === 'Never together,Not for too long,Left alone,Answered in time,How many times', kinds);
  // (0.39.0b8) it starts with nothing said, and can't be kept so
  const blank = await el(page, (b) => { const m = b._$.modal, r = m.querySelector('.ckrl'), go = m.querySelector('[data-act="chk-edit-go"]'); return { id: r.querySelector('[data-f="id"]').value, picks: r.querySelector('[data-f="id"]').selectedOptions[0].textContent, other: (r.querySelector('[data-f="other"]') || {}).value, off: go.disabled, why: (m.querySelector('.dreason') || { textContent: '' }).textContent }; });
  check('0.39.0b8 a rule starts with nothing said, and Save says what is missing', blank.id === '' && blank.other === '' && blank.off && /\S/.test(blank.why), blank);
  await pick(page, 'k', 'atmost'); await pick(page, 'id', LAMP); await pick(page, 'is', 'on');
  const one = await says(page), cut = { other: await fbq(page, '.modal .ckrl [data-f="other"]').count(), secs: await fbq(page, '.modal .ckrl input[data-f="secs"]').inputValue(), unit: await fbq(page, '.modal .ckrl [data-f="unit"]').inputValue() };
  check('0.39.0 ... another kind is another sentence, with the parts it has, and its time in the unit it is whole in', /must not stay/.test(one) && cut.other === 0 && cut.secs === '1' && cut.unit === '3600', { one, cut });
  await pick(page, 'unit', '60');
  await fbq(page, '.modal .ckrl input[data-f="secs"]').fill('30');
  await fbq(page, '.modal [data-act="chk-r-add"]').click();
  await pick(page, 'k', 'within'); await pick(page, 'id', LAMP); await pick(page, 'is', 'on'); await pick(page, 'other', MOTION); await pick(page, 'otherIs', 'on');
  await fbq(page, '.modal [data-act="chk-r-add"]').click();
  await pick(page, 'k', 'times'); await pick(page, 'id', EV);
  const tm = await says(page);
  check('0.39.0 ... of an automation it counts its runs, and asks for no state', /must run/.test(tm) && await fbq(page, '.modal .ckrl >> nth=-1 >> [data-f="is"]').count() === 0, tm);
  await fbq(page, '.modal [data-act="chk-r-add"]').click();
  await pick(page, 'k', 'hold'); await pick(page, 'id', LAMP); await pick(page, 'other', MOTION); await pick(page, 'otherIs', 'on');
  // (0.39.0b11) under each an example with the things picked: by when, whether exactly then is in time, what is counted
  const eg = await saw(page, 'modal', '.ckrl .ckedge');
  check('0.39.0b11 under each rule an example of it with what was picked, and what is counted', eg.length === 4 && eg[0] === 'For example, Bed Light becomes on at 12:00: it has to change by 12:30. Exactly 30 min is still allowed.'
    && eg[1] === 'For example, Hall motion becomes on at 12:00: Bed Light has to be on by 12:00:10, or be so already. Exactly 10 s is still in time.' && eg[2] === 'Counts each run of Evening light that gets past its conditions, however it ends.'
    && /^For example, an automation here changes Bed Light while Hall motion is on: that breaks it\./.test(eg[3]), eg);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.ckr'); return r && r.classList.contains('ck-bad') ? true : null; }), 10000);
  const kept = await el(page, (b, l) => b._checksOf(l)[0].expect.slice(1), lid);
  check('0.39.0 ... kept with the check, each as it was made', JSON.stringify(kept) === JSON.stringify([{ k: 'atmost', id: LAMP, is: 'on', secs: 1800 }, { k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 10 }, { k: 'times', id: EV, how: 'eq', n: 1 }, { k: 'hold', id: LAMP, other: MOTION, otherIs: 'on' }]), kept);
  const row = (await saw(page, 'drawer', '.ckr'))[0], lines = await saw(page, 'drawer', '.ckrule');
  // (0.39.0b11) what it starts from: when, and the states its run went by, what stays as it is first. (0.39.0b16: those Home Assistant read:
  // nothing here asks the sun, and a light told to turn on isn't asked what it was)
  const from = (await saw(page, 'drawer', '.ckr .ckfrom1'))[0] || '';
  check('0.39.0b11 a check opened says what it starts from: when, and what its run went by', /^Starts \w{3}, \w{3} \d+(, \d{4})?, \d\d:\d\d with Away: off$/.test(from), from);
  const order = await el(page, (b) => { const at = {}, k = ['light.a', 'light.b', 'light.c', 'light.d', 'automation.e']; k.forEach((id) => { at[id] = { state: 'off' }; });
    return b._checkFrom({ start: at, steps: [{ op: 'set', id: 'light.c' }] }, { eng: { reads: new Set(k.filter((id) => id !== 'light.d')) }, log: [{ kind: 'state', key: 'light.a' }] }).join(); });
  check('0.39.0b16 ... of what its run read, what stays as it is before what moved; nothing a step sets, and no automation', order === 'light.b,light.a', order);
  check('0.39.0 ... each is said under its check, in words', lines.length === 4 && lines[0] === 'Bed Light must not stay on for longer than 30 min' && /^When Hall motion becomes .+, Bed Light must be on within 10 s/.test(lines[1]) && /^Evening light must run exactly once/.test(lines[2]) && /^Nothing here may change Bed Light while Hall motion is/.test(lines[3]), lines);
  // (0.39.0b3) ... and each that isn't broken says what its answer rests on: how often it came up, what was counted
  check('0.39.0 ... one that held says how often it came up; a count says what was counted; a broken one says only how', lines[0] === 'Bed Light must not stay on for longer than 30 min' && / within 10 s Came up once, and held\.$/.test(lines[1]) && lines[2] === 'Evening light must run exactly once It happened once.', lines);
  check('0.39.0 ... and a run that breaks one says which, from when and for how long', /Bed Light must not stay on for longer than 30 min \(broken from \d\d:\d\d, for 2 h\)/.test(row), row);
  done();
});

test('0.39.0 Rules are the function\'s own: made with no saved check, and held on every check', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  await el(page, (b) => b._openChecks());
  const lead = (await saw(page, 'drawer', '.fnrules'))[0];
  check('0.39.0 fn rules: the Checks tab says in a line what a rule is, with the way to one', /^Rules none yet\. What must always hold here, whatever is tried ?Add a rule$/.test(lead), lead);
  await fbq(page, '.drawer .fnrules [data-act="rules-edit"][data-add="1"]').click();
  await fbq(page, '.modal .ckrl').waitFor();
  const kinds = await el(page, (b) => [...b._$.modal.querySelectorAll('.ckrl select[data-f="k"] option')].map((x) => x.textContent));
  check('0.39.0 fn rules: its kinds, how many times left to a check to say', kinds.join() === 'Never together,Not for too long,Left alone,Answered in time', kinds);
  await pick(page, 'k', 'atmost'); await pick(page, 'id', LAMP); await pick(page, 'is', 'on'); await pick(page, 'unit', '60');
  await fbq(page, '.modal .ckrl input[data-f="secs"]').fill('30');
  // (0.39.0b10) the function gets a piece more while the editor is open (another device, a config that came in late): the thing it goes by is
  // in the list, and what was picked and typed is as it was. The list was the one it opened with
  const lists = () => el(page, (b) => { const m = b._$.modal, s = m.querySelector('.ckrl select[data-f="id"]'), n = m.querySelector('.ckrl input[data-f="secs"]'); return s && n ? { ids: [...s.options].map((x) => x.value), id: s.value, secs: n.value, held: b.shadowRoot.activeElement === n } : null; });
  const l0 = await lists();
  await addPiece(page, fake, NI, cfg('Night light off', 'turn_off', ifAway), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(async () => { const x = await lists(); return x && x.ids.includes(AWAY); }, 8000);
  const l1 = await lists();
  check('0.39.0b10 ... a thing the function has since is in the list, with what was picked and typed as it was', !!l0 && !l0.ids.includes(AWAY) && !!l1 && l1.ids.includes(AWAY) && l1.id === LAMP && l1.secs === '30' && l1.held, { l0, l1 });
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const kept = await until(() => el(page, (b, l) => (b._fnRules(l).length ? { rules: b._fnRules(l), checks: b._checksOf(l).length, all: b._checksAll(l).map((c) => c.id), lines: [...b._$.drawer.querySelectorAll('.fnrl .ckrule')].map((x) => x.textContent.trim()) } : null), lid), 8000);
  check('0.39.0 fn rules: kept as the function\'s, never one of its checks, and said on the tab', kept && JSON.stringify(kept.rules) === JSON.stringify([{ k: 'atmost', id: LAMP, is: 'on', secs: 1800 }]) && kept.checks === 0 && kept.all.join() === 'fn-rules' && kept.lines.join() === 'Bed Light must not stay on for longer than 30 min', kept);
  // a check saved after it holds no rule of its own, and is held to the function's
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._runChecks(b._data.ui.current, null, true); }, { id: 'hall', name: 'Someone in the hall', at: T0, items: [EV], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 7200000 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
  await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.ckr'); return r && r.classList.contains('ck-bad') ? true : null; }), 10000);
  const row = (await saw(page, 'drawer', '.ckr'))[0], after = await el(page, (b, l) => ({ rules: b._fnRules(l).length, own: b._checksOf(l)[0].expect.length, of: b._rulesOf(l).length }), lid);
  check('0.39.0 fn rules: a saving of checks leaves them be, and a check that breaks one fails by it', after.rules === 1 && after.own === 1 && after.of === 1 && /Bed Light must not stay on for longer than 30 min \(broken from \d\d:\d\d, for 2 h\)/.test(row), { after, row });
  done();
});

// 0.39.0b3 a verdict carries what it rests on: a rule that had nothing to say in a check didn't come up, which is no pass; a
// function's rule says in how many of its saved checks it came up
test('0.39.0b13 Rules in the sandbox: its Checks tab lists them, and leads to their editor', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, undefined, { one: true });
  await el(page, async (b, x) => { await fbRules(b, b._data.ui.current, [x]); }, { k: 'atmost', id: LAMP, is: 'on', secs: 1800 });
  await el(page, (b) => b._openSandbox());
  await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click();
  const said = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.sbchk .fnrules'); return s ? { rules: s.querySelectorAll('.ckrule').length, acts: [...s.querySelectorAll('[data-act]')].map((x) => x.dataset.act) } : null; }), 5000).catch(() => null);
  check('0.39.0b13 the sandbox\'s Checks tab lists the function\'s rules too, with Edit rules and Add a rule', !!said && said.rules === 1 && said.acts.filter((x) => x === 'rules-edit').length === 2, said);
  if (said) await fbq(page, '.drawer .sbchk .fnrules [data-act="rules-edit"]').first().click();
  check('0.39.0b13 ... and Edit rules opens on the rule', await until(() => el(page, (b) => b._$.modal.querySelectorAll('.ckrl').length === 1 || null), 5000).catch(() => false));
  done();
});

test('0.39.0 Rules: a rule that didn\'t come up is said so, and a check of nothing else is no pass', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  const soon = { k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 10 }, base = { at: T0, items: [EV], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, answers: [] };
  const still = Object.assign({ id: 'still', name: 'Nobody in the hall', steps: [{ op: 'advance', ms: 11000 }], expect: [soon] }, base);
  const moved = Object.assign({ id: 'moved', name: 'Someone in the hall', steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 11000 }], expect: [soon] }, base);
  const ends = Object.assign({ id: 'ends', name: 'Nobody, and it stays dark', steps: [{ op: 'advance', ms: 11000 }], expect: [{ k: 'state', id: LAMP, state: 'off' }, soon] }, base);
  await el(page, async (b, [l, cs, fr]) => { await fbSeed(b, l, cs); await fbRules(b, l, [fr]); b._save(); b._openChecks(); return b._runChecks(l, null, true); }, [lid, [still, moved, ends], { k: 'apart', id: LAMP, is: 'on', other: AWAY, otherIs: 'on', secs: 5 }]);
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.ckr.ck-ok, .ckr.ck-unsure, .ckr.ck-bad').length === 3 ? true : null)), 15000);
  const weak = await weakOf(page);
  check('0.39.0b10 closed, a pass that rests on less than it seems says so in a word: a rule that didn\'t come up', weak['Nobody, and it stays dark'] === "1 rule didn't come up" && weak['Someone in the hall'] === '', weak);
  await openRows(page);
  const rows = await el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.ckr')].map((r) => [r.querySelector('.ckn').textContent, { how: [...r.classList].find((c) => /^ck-/.test(c)), says: r.querySelector('.ckhow').textContent.replace(/\s+/g, ' ').trim(), rest: [...r.querySelectorAll('.ckrest')].map((x) => [x.textContent.trim(), x.classList.contains('idle')]) }])));
  const a = rows['Nobody in the hall'], b2 = rows['Someone in the hall'], c = rows['Nobody, and it stays dark'];
  check('0.39.0 a check whose only rule had nothing to wait for is no pass: it couldn\'t be told, and it says why', !!a && a.how === 'ck-unsure' && /Couldn.t tell: nothing it expects came up/.test(a.says) && a.rest.length === 1 && /^Didn.t come up in this check/.test(a.rest[0][0]) && a.rest[0][1] === true, a);
  check('0.39.0 ... the same rule with the motion it waits for came up once and held: a pass', !!b2 && b2.how === 'ck-ok' && b2.rest.length === 1 && b2.rest[0][0] === 'Came up once, and held.' && b2.rest[0][1] === false, b2);
  check('0.39.0 ... a check that ends as it expects passes on that, its rule still said not to have come up', !!c && c.how === 'ck-ok' && c.rest.some(([t, idle]) => /^Didn.t come up/.test(t) && idle), c);
  const cover = await el(page, (b) => [...b._$.drawer.querySelectorAll('.fnrl .ckrule')].map((x) => [x.textContent.replace(/\s+/g, ' ').trim(), !!x.querySelector('.ckrest.idle')]));
  check('0.39.0 the function\'s own rule says in how many of the saved checks it came up: in none, nothing here tests it yet', cover.length === 1 && /must not be on while Away is on.*Didn.t come up in any of the 3 saved checks: nothing here tests it yet\.$/.test(cover[0][0]) && cover[0][1] === true, cover);
  // (0.39.0b8) a rule made since the checks last ran hasn't been tried on them: that isn't that it didn't come up
  const LATER = { k: 'atmost', id: LAMP, is: 'on', secs: 7200 }, of2 = () => el(page, (b) => ([...b._$.drawer.querySelectorAll('.fnrl .ckrule')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).find((x) => /longer than 2 h/.test(x)) || ''));
  await el(page, async (b, [l, x]) => { await fbRules(b, l, b._fnRules(l).concat([x])); b._checksDraw(); }, [lid, LATER]);
  const before = await of2();
  check('0.39.0b8 a rule no check has been run with says it hasn\'t been tried, not that nothing tests it', /Not tried on the saved checks yet\.$/.test(before), before);
  // (with the list of checks closed, as it is from Explore: opening it runs what hasn't been)
  await el(page, async (b, l) => { b._closeDrawer(); await fbRules(b, l, b._fnRules(l)); }, lid);
  const ran = await until(() => el(page, (b, l) => (b._checkResOf(l).size === 3 ? 3 : null), lid), 15000).catch(() => null);
  await el(page, (b) => b._openChecks());
  const tried = await until(async () => { const v = await of2(); return /Came up/.test(v) ? v : null; }, 15000).catch(() => null) || await of2();
  check('0.39.0b8 ... and changing the rules runs the checks with them, whoever changed them', ran === 3 && /Came up in 1 of the 3 saved checks\.$/.test(tried), { ran, tried });
  await el(page, (b, l) => fbRules(b, l, b._fnRules(l).slice(0, 1)), lid);
  // one more check in which Away is on: it comes up in that one
  const away = Object.assign({ id: 'away', name: 'Away for a while', steps: [{ op: 'set', id: AWAY, state: 'on' }, { op: 'advance', ms: 30000 }], expect: [{ k: 'state', id: LAMP, state: 'off' }] }, base);
  await el(page, async (b, [l, cs]) => { await fbSeed(b, l, cs); b._save(); return b._runChecks(l, null, true); }, [lid, [still, moved, ends, away]]);
  const cover2 = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.fnrl .ckrule .ckrest'); return x && /of the 4/.test(x.textContent) ? [x.textContent.trim(), x.classList.contains('idle')] : null; }), 15000).catch(() => null);
  check('0.39.0 ... with a check in which it does, it says in how many', !!cover2 && cover2[0] === 'Came up in 1 of the 4 saved checks.' && cover2[1] === false, cover2);
  const sum = await el(page, (b, l) => { const r = b._checkResOf(l); return [...r].map(([id, x]) => [id, x.ok, !!x.unsure]); }, lid);
  check('0.39.0 ... and what is counted as passing leaves out the one nothing came up in', JSON.stringify(sum.sort()) === JSON.stringify([['away', true, false], ['ends', true, false], ['moved', true, false], ['still', false, true]]), sum);
  done();
});

// 0.39.0b9 a rule came up only where it was put to the test (Astra's review of b8: A9): a light nobody ever knew the state of isn't that
test('0.39.0 Rules: came up, didn\'t, can\'t be told and not tried are four different words', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  const FN = { k: 'atmost', id: LAMP, is: 'on', secs: 5 }, base = { at: T0, items: [EV], answers: [], expect: [{ k: 'state', id: AWAY, state: 'off' }] }, start = (lamp) => ({ 'sun.sun': SUN, [LAMP]: st(lamp), [AWAY]: st('off'), [MOTION]: st('off') });
  const blind = Object.assign({ id: 'blind', name: 'Nobody knows the light', start: start('unknown'), steps: [{ op: 'advance', ms: 10000 }] }, base);
  const dark = Object.assign({ id: 'dark', name: 'Dark all along', start: start('off'), steps: [{ op: 'advance', ms: 10000 }] }, base);
  const breach = Object.assign({ id: 'breach', name: 'On too long', start: start('off'), steps: [{ op: 'set', id: LAMP, state: 'on' }, { op: 'advance', ms: 10000 }] }, base);
  const cover = async (list, until0) => {
    await el(page, async (b, [l, cs, fr]) => { b._chkConfs.clear(); await fbSeed(b, l, cs); await fbRules(b, l, [fr]); if (!b._dw.is('checks')) b._openChecks(); return b._runChecks(l, null, true); }, [lid, list, FN]);
    const read = () => el(page, (b) => { const x = b._$.drawer.querySelector('.fnrl .ckrule .ckrest'); return x ? x.textContent.trim() : ''; });
    return await until(async () => { const v = await read(); return until0.test(v) ? v : null; }, 8000).catch(() => null) || read();
  };
  const a = await cover([blind], /told/);
  check('0.39.0b9 in the one check nobody knew its light: it can\'t be told whether it came up', /^In 1 saved check it can.t be told whether it came up/.test(a) && !/Came up in/.test(a), a);
  const b2 = await cover([breach], /Came up/);
  check('0.39.0b9 in the one check it is broken: it came up there', b2 === 'Came up in the saved check.', b2);
  const c = await cover([blind, dark, breach], /of the 3/);
  check('0.39.0b9 one of each: where it came up is counted, and where it can\'t be told is said beside it', /^Came up in 1 of the 3 saved checks\. In 1 saved check it can.t be told/.test(c), c);
  const d = await cover([dark], /Didn/);
  check('0.39.0b9 only where it had nothing to say: it didn\'t come up', /^Didn.t come up in the saved check/.test(d), d);
  done();
});

// 0.39.0b9 rules this board couldn't take in whole (made by a later one): what is held to them can't be told, and never passes
test('0.39.0 Rules made by a later version: a check held to them says it can\'t tell', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  const moved = { id: 'moved', name: 'Someone in the hall', at: T0, items: [EV], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 11000 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] };
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); await fbRules(b, l, [{ k: 'apart', id: 'light.bed_light', is: 'on', other: 'input_boolean.fb_away', otherIs: 'on', secs: 5 }]); return b._runChecks(l, null, true); }, [lid, moved]);
  const how = () => el(page, (b, l) => { const r = b._checkResOf(l).get('moved'); return r ? { ok: r.ok, unsure: r.unsure || '' } : null; }, lid);
  const a = await until(how, 8000).catch(() => null);
  // another board, of a later version, gives the function a kind of rule this one has never heard of
  fake.checks[lid] = fake.checks[lid].map((c) => (c.id === 'fn-rules' ? Object.assign({}, c, { expect: c.expect.concat([{ k: 'quieter', id: 'light.bed_light', than: 3 }]) }) : c));
  fake.checkRevs[lid] = (fake.checkRevs[lid] || 0) + 1;
  await fake.notifyStore({ what: 'checks', label: lid, client: 'later' });
  // (that answer isn't of these rules, so the board runs it again by itself)
  const b2 = await until(async () => { const r = await how(); return r && r.unsure ? r : null; }, 10000);
  check('0.39.0b9 with rules it knows a check passes; with one of a later version among them it is run again, and says it can\'t be told', !!a && a.ok === true && !!b2 && !b2.ok && /newer/i.test(b2.unsure), { a, b2, last: b2 ? null : await how() });
  done();
});

// 0.39.0b4 a check that ends while an automation is still running (a second into a three-second delay): how that run ends
// isn't known, so what is expected of the run can't be told, and what the check does say is said to be of the time before
test('0.39.0 A check that ends with a run not over: not told what the run comes to, and said beside what it does tell', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  const base = { at: T0, items: [EV, NI], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, answers: [] };
  const cut = [{ op: 'set', id: AWAY, state: 'on' }, { op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 1000 }];
  const mid = Object.assign({ id: 'mid', name: 'A second in', steps: cut, expect: [{ k: 'state', id: LAMP, state: 'on' }] }, base);
  const ranq = Object.assign({ id: 'ranq', name: 'Runs to the end', steps: cut, expect: [{ k: 'ran', id: NI }] }, base);
  const notq = Object.assign({ id: 'notq', name: 'Does not run', steps: cut, expect: [{ k: 'notran', id: NI }] }, base);
  const whole = Object.assign({ id: 'whole', name: 'Four seconds in', steps: cut.slice(0, 2).concat([{ op: 'advance', ms: 4000 }]), expect: [{ k: 'ran', id: NI }, { k: 'state', id: LAMP, state: 'off' }] }, base);
  // off within 2 s of motion: so already at the first, 3 s at the second (late), 1 s at the third
  const set = (id, state) => ({ op: 'set', id, state }), wait = (ms) => ({ op: 'advance', ms });
  const late = Object.assign({ id: 'late', name: 'Off soon after', steps: [set(AWAY, 'on'), set(MOTION, 'on'), wait(5000), set(MOTION, 'off'), set(LAMP, 'on'), wait(1000), set(MOTION, 'on'), wait(1000), set(MOTION, 'off'), wait(1000), set(MOTION, 'on'), wait(3000)],
    expect: [{ k: 'within', id: LAMP, is: 'off', other: MOTION, otherIs: 'on', secs: 2 }] }, base);
  await el(page, async (b, [l, cs]) => { await fbSeed(b, l, cs); b._save(); b._openChecks(); return b._runChecks(l, null, true); }, [lid, [mid, ranq, notq, whole, late]]);
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.ckr.ck-ok, .ckr.ck-unsure, .ckr.ck-bad').length === 5 ? true : null)), 15000).catch(() => null);
  const weak = await weakOf(page);
  check('0.39.0b10 ... nor does a closed one hide that something was still running', weak['A second in'] === 'something was still running when it ended' && weak['Four seconds in'] === '', weak);
  await openRows(page);
  const rows = await el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.ckr')].map((r) => [r.querySelector('.ckn').textContent, { how: [...r.classList].find((c) => /^ck-/.test(c)) || '', says: r.querySelector('.ckhow').textContent.replace(/\s+/g, ' ').trim(), go: [...r.querySelectorAll('.ckgo')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join('|') }])));
  const r = (n) => rows[n] || { how: '', says: '', go: '' };
  check('0.39.0b4 to run to the end, with its run not over as the check ends: it couldn\'t be told, and it says the run was still going', r('Runs to the end').how === 'ck-unsure' && /Couldn.t tell: Night light off was still running when it ended/.test(r('Runs to the end').says), r('Runs to the end'));
  check('0.39.0b12 (B07) ... not to run: it began, so that is false, and it fails', r('Does not run').how === 'ck-bad' && /Night light off shouldn't run/.test(r('Does not run').says), r('Does not run'));
  check('0.39.0b4 what something is as the check ends still passes, with the run that wasn\'t over said beside it', r('A second in').how === 'ck-ok' && /^Still running when it ended: Night light off\. What comes after isn.t in this check\.$/.test(r('A second in').go), r('A second in'));
  check('0.39.0b4 ... one that lets the run end says none of that', r('Four seconds in').how === 'ck-ok' && r('Four seconds in').go === '' && r('Runs to the end').go === '', [r('Four seconds in'), r('Runs to the end').go]);
  check('0.39.0b4 a deadline missed once of three: the one it missed with how long it took, and each time it was met with its own', r('Off soon after').how === 'ck-bad' && /and it took 3 s \(1 of the 3 times it was due\); at .+ it was so already; from .+ it took 1 s\)?$/.test(r('Off soon after').says), r('Off soon after'));
  // saved from the sandbox with the run still going: nothing is proposed of that run, and it is said why
  await el(page, (b) => b._checkPlay('mid', 0));
  await el(page, (b) => b._checkSaveDlg());
  const dlg = await el(page, (b) => ({ sug: [...b._$.modal.querySelectorAll('label.chk')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), note: (b._$.modal.querySelector('.ckgoing') || { textContent: '' }).textContent.trim() }));
  check('0.39.0b4 saved with a run still going: nothing is proposed of that run, not even that it doesn\'t run, and why is said', dlg.sug.length > 0 && !dlg.sug.some((t) => /Night light off/.test(t)) && dlg.sug.some((t) => /Evening light runs to the end/.test(t)) && /^Still running: Night light off\. Step on until it is over/.test(dlg.note), dlg);
  await fbq(page, '.modal .dft [data-act="modal-cancel"]').click();
  // a check shared from a newer board, with a part of a rule this one doesn't know: said, and not added half read
  await el(page, (b) => { b._closeDrawer(); b._openChecks(); b._checkImportDlg(); });
  const newer = { functions_board_check: 1, name: 'From a newer board', at: T0, start: base.start, items: [EV], answers: [], steps: cut, expect: [{ k: 'state', id: LAMP, state: 'on' }, { k: 'atmost', id: LAMP, is: 'on', secs: 60, unless: AWAY }] };
  await fbq(page, '.modal textarea.ckjson').fill(JSON.stringify(newer));
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  const said = await until(() => el(page, (b) => { const d = b._$.modal.querySelector('.dval'); return d && d.textContent ? d.textContent : null; }), 5000).catch(() => null);
  const n = await el(page, (b, l) => b._checksOf(l).length, lid);
  check('0.39.0b4 a shared check with a part this board doesn\'t know isn\'t added half read: it says it is from a newer board', /made on a newer one/.test(said || '') && n === 5, { said, n });
  delete newer.expect[1].unless;
  await fbq(page, '.modal textarea.ckjson').fill(JSON.stringify(newer));
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  const n2 = await until(() => el(page, (b, l) => (b._checksOf(l).length === 6 ? 6 : null), lid), 5000).catch(() => null);
  check('0.39.0b4 ... without that part it is one this board knows, and is added', n2 === 6, n2);
  done();
});

// 0.39.0b4 the same check with one thing changed each time: which changes make it come out differently, shown and kept
test('0.39.0 Variations of a saved check: what makes it come out differently, shortened, shown and kept', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  const base = { id: 'base', name: 'Motion, light on', at: T0, items: [EV, NI], answers: [], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') },
    steps: [{ op: 'advance', ms: 1000 }, { op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 5000 }], expect: [{ k: 'state', id: LAMP, state: 'on' }] };
  await el(page, async (b, [l, cs]) => { await fbSeed(b, l, cs); b._save(); b._openChecks(); return b._runChecks(l, null, true); }, [lid, [base]]);
  await fbq(page, '.drawer .ckr').first().waitFor();
  const menu = await el(page, (b) => (b._chkMore.get('base') || []).map((x) => x.act || ''));
  check('0.39.0b4 a saved check\'s menu has Try variations', menu.includes('chk-vary'), menu);
  const mark = fake.calls.length;
  await el(page, (b) => { b._varyOpen('base'); });
  const done1 = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.varysay'); return x && x.dataset.phase !== 'run' ? { phase: x.dataset.phase, out: x.dataset.out, say: x.textContent.replace(/\s+/g, ' ').trim() } : null; }), 20000).catch(() => null);
  const rows = await el(page, (b) => [...b._$.modal.querySelectorAll('.varyr')].map((r) => ({ tag: (r.querySelector('.fbtag') || { textContent: '' }).textContent.trim(), what: (r.querySelector('.varyw') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), sub: (r.querySelector('.cmprows') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), short: (r.querySelector('.varyshort') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act).join() })));
  const same = await el(page, (b) => [...b._$.modal.querySelectorAll('.varysame li')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  const awayRow = rows.find((r) => /^Away starts on instead of off$/.test(r.what)), dropRow = rows.find((r) => /^Without step 2/.test(r.what));
  check('0.39.0b4 it says how many it tried and what came of them, the worst first', !!done1 && done1.phase === 'done' && done1.out === 'hangs' && /^Tried \d+ variations, each with one thing changed: \d+ change what comes of it, \d+ come out the same\.$/.test(done1.say), done1);
  check('0.39.0b4 one that comes out otherwise says what was changed and what that did, on both sides: what the check depends on, and no fault', !!awayRow && awayRow.tag === 'Depends on it' && /^Bed Light ends on\s*As it is: holds With this change: ends off/.test(awayRow.sub) && awayRow.acts === 'vary-show,vary-keep', rows);
  check('0.39.0b4 ... it depends on a step it needs too, and one that changes nothing is among those that come out the same', !!dropRow && dropRow.tag === 'Depends on it' && dropRow.short === '' && same.some((t) => /^Step 1 waits 0\.5 s instead of 1 s$/.test(t)) && same.some((t) => /^Step 3 waits 10 s instead of 5 s$/.test(t)), { dropRow, same: same.slice(0, 8) });
  check('0.39.0b4 ... and trying them wrote nothing', fake.calls.slice(mark).map((c) => c.type || '').filter((t) => /set_|call_service|config\/automation/.test(t)).length === 0);
  // kept as a check of its own: the shortened scenario, this check's expectation, a name that says what was changed
  const key = await el(page, (b) => b._vary.list.find((x) => x.what.kind === 'start' && /away/.test(x.what.id)).key);
  // (0.39.0b16) heard first as it would be kept: one that can't tell then isn't saved, and why is said
  const untold = await unheard(page, async (b, [l, k]) => { await b._varyKeep(k); return b._checksOf(l).length; }, [lid, key]);
  check('0.39.0b16 a variation that can\'t tell as it would be kept isn\'t saved, and why is said', untold.n === 1 && /^Nothing saved\. .*can.t tell: since when it was so$/.test(untold.said), untold);
  await el(page, (b, k) => b._varyKeep(k), key);
  const kept = await until(() => el(page, (b, l) => { const c = b._checksOf(l).find((x) => x.id !== 'base'); return c ? { name: c.name, steps: c.steps.length, away: c.start['input_boolean.fb_away'].state, expect: c.expect, n: b._checksOf(l).length, src: b._checksOf(l).find((x) => x.id === 'base').steps.length, btn: [...b._$.modal.querySelectorAll('.varyr')].some((r) => /Kept/.test(r.textContent)) } : null; }, lid), 5000).catch(() => null);
  check('0.39.0b4 Keep as a check saves the variation as a check of its own, and the one it came from is as it was', !!kept && kept.name === 'Motion, light on: Away starts on instead of off' && kept.steps === 3 && kept.away === 'on' && kept.expect.length === 1 && kept.n === 2 && kept.src === 3 && kept.btn, kept);
  // (0.39.0b11) it expects what came of it: the light stays off with Away on. (With the other's words it failed from the first)
  const keptOk = await until(() => el(page, (b, l) => { const c = b._checksOf(l).find((x) => x.id !== 'base'), r = c && b._checkResOf(l).get(c.id); return r ? r.ok : null; }, lid), 8000).catch(() => null);
  check('0.39.0b11 ... which expects what came of it there, and passes', !!kept && kept.expect[0].state === 'off' && keptOk === true, { kept, keptOk });
  // Show plays it in the sandbox; asked for again, what it found is there without being tried again
  await el(page, (b, k) => b._varyShow(k), key);
  const shown = await until(() => el(page, (b, k) => (b._sbx && b._sbx.eng && b._$.modal.hidden && b._sbx.eng.log.some((e) => e.kind === 'state' && e.key === k) ? b._sbx.eng.get('input_boolean.fb_away').state : null), LAMP), 10000).catch(() => null);
  check('0.39.0b4 Show plays the variation in the sandbox, from what it starts from', shown === 'on', shown);
  const way = await el(page, (b) => { b._varyHad = b._vary.list; const x = b._$.drawer.querySelector('.dhead [data-act="go-back"]'); return x ? x.getAttribute('aria-label') : ''; });
  if (way) await fbq(page, '.drawer .dhead [data-act="go-back"]').click(); else await el(page, (b) => { b._closeDrawer(); b._openChecks(); return b._varyOpen('base'); });
  const again = await until(() => el(page, (b) => { const x = !b._$.modal.hidden && b._$.modal.querySelector('.varysay'); return x ? (b._vary.list === b._varyHad ? x.dataset.phase : 'tried again') : null; }), 8000).catch(() => null);
  check('0.39.0b4 ... and back from there, what was found is still there', again === 'done', again);
  check('0.39.0b10 ... by its ←, which says so, with the function\'s checks under it', way === 'Back to its variations' && (await el(page, (b) => b._dw.state && b._dw.state.mode)) === 'checks', way);
  // (0.39.0b11) a rule of the function's holds whatever happens: broken by a variation, it is a fault, and that one is shortened
  await el(page, async (b, [l, r]) => { await fbRules(b, l, [r]); await b._varyOpen('base'); }, [lid, { k: 'apart', id: LAMP, is: 'on', other: AWAY, otherIs: 'on', secs: 1 }]);
  const ruled = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.varysay'), r = [...b._$.modal.querySelectorAll('.varyr')].find((y) => /Away starts on/.test(y.textContent)), t = (q) => ((r && r.querySelector(q)) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim();
    return x && x.dataset.phase === 'done' && x.dataset.out === 'rule' ? { say: x.textContent, tag: t('.varyw') && r.querySelector('.fbtag').textContent, sub: t('.cmprows'), short: t('.varyshort') } : null; }), 20000).catch(() => null);
  check('0.39.0b11 a rule broken with one thing changed is said as that, the rule first counted, and is shortened to the steps it needs', !!ruled && /\d+ breaks? a rule, \d+ changes? what comes of it, /.test(ruled.say) && ruled.tag === 'Breaks a rule' && /Newly broken.*Bed Light must not be on while Away is on, for longer than 1 s/.test(ruled.sub) && /^2 steps of 3 are enough for it: Set Hall motion to on → Clock \+0:05$/.test(ruled.short), ruled);
  await el(page, async (b, l) => { await fbRules(b, l, []); await b._varyOpen('base'); }, lid);
  await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.varysay'); return x && x.dataset.phase === 'done' && x.dataset.out === 'hangs' ? true : null; }), 20000).catch(() => null);
  // (0.39.0b9) the check changed on another board while its variations show: tried again, of what it is now; deleted there: closed
  const own = Object.assign({}, base, { expect: [{ k: 'state', id: LAMP, state: 'off' }] }), says0 = await el(page, (b) => b._vary.sig);
  await fake.boardChange([{ op: 'check', label: lid, id: 'base', on: fake.marksOf(lid).base, to: own }]);
  const redone = await until(() => el(page, (b, was) => { const v = b._vary, x = b._$.modal.querySelector('.varysay'); return v && v.sig !== was && x && x.dataset.phase === 'done' ? { own: !!b._$.modal.querySelector('.varyown'), fixed: v.list.some((y) => y.outcome === 'fixed') } : null; }, says0), 20000).catch(() => null);
  check('0.39.0b9 the check changed on another board: its variations are tried again, of what it expects now', !!redone && redone.own && redone.fixed, redone);
  await fake.boardChange([{ op: 'check', label: lid, id: 'base', on: fake.marksOf(lid).base, to: null }]);
  check('0.39.0b9 ... and deleted there, the dialog closes', (await until(() => el(page, (b) => b._$.modal.hidden || null), 5000).catch(() => null)) === true);
  done();
});

// 0.39.0b11 a pump restarts while a sensor drops out: it started twice, which is known, and what the flow did isn't. The check says what
// it fails on and, beside it, what can't be told; shortened and kept, both are still said
test('0.39.0b11 A pump that restarts while a sensor drops out: what is known to be wrong, beside what can\'t be told, shortened and kept', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  const DRY = 'binary_sensor.fb_dry', FLOW = 'binary_sensor.fb_flow', SW = 'switch.fb_pump', P1 = 'automation.fb_pump';
  await fake.setState(DRY, 'off', { friendly_name: 'Dry' }); await fake.setState(FLOW, 'off', { friendly_name: 'Flow' }); await fake.setState(SW, 'off', { friendly_name: 'Pump switch' });
  await addPiece(page, fake, P1, { alias: 'Pump', description: '', mode: 'restart', triggers: [{ trigger: 'state', entity_id: DRY, to: 'on' }], conditions: [], actions: [{ action: 'switch.turn_on', target: { entity_id: SW } }, { delay: '00:10:00' }, { action: 'switch.turn_off', target: { entity_id: SW } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, P1), 15000);
  const set = (id, state) => ({ op: 'set', id, state }), wait = (s) => ({ op: 'advance', ms: s * 1000 });
  const pump = { id: 'pump', name: 'Dry twice', at: T0, items: [P1], answers: [], start: { 'sun.sun': SUN, [DRY]: st('off'), [FLOW]: st('off'), [SW]: st('off'), [LAMP]: st('off'), [MOTION]: st('off') },
    steps: [wait(1), set(DRY, 'on'), wait(5), set(FLOW, 'unavailable'), wait(55), set(DRY, 'off'), wait(10), set(DRY, 'on'), wait(60), set(FLOW, 'on'), wait(1200)], expect: [{ k: 'within', id: FLOW, is: 'on', other: SW, otherIs: 'on', secs: 30 }, { k: 'times', id: P1, how: 'eq', n: 1 }] };
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); b._save(); b._openChecks(); return b._runChecks(l, null, true); }, [lid, pump]);
  await fbq(page, '.drawer .ckr').first().waitFor();
  const row = (name) => el(page, (b, n) => { const r = [...b._$.drawer.querySelectorAll('.ckr')].find((x) => x.querySelector('.ckn').textContent === n), T1 = (x) => x.textContent.replace(/\s+/g, ' ').trim(); return r ? { bad: r.classList.contains('ck-bad'), how: T1(r.querySelector('.ckhow')), rules: [...r.querySelectorAll('.ckrule')].map(T1) } : null; }, name);
  const a = await row('Dry twice');
  check('0.39.0b11 the check fails on what is known: it ran twice, one run stopped on its way', !!a && a.bad && /Pump must run exactly once \(.*twice|2 times/i.test(a.how) && !/Flow/.test(a.how), a);
  check('0.39.0b11 ... and beside it says what can\'t be told, and from when to when', !!a && a.rules.length === 2 && /Flow must be on within 30 s Can't be told: what Flow was isn't known from 12:00:06 to 12:02:11/.test(a.rules[0]), a);
  // shortened (Try variations shows the steps the failure needs), and kept as a check of its own
  await el(page, (b) => { b._varyOpen('pump'); });
  const own = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.varysay'), r = b._$.modal.querySelector('.varyown .varyr'); return x && x.dataset.phase === 'done' && r ? r.textContent.replace(/\s+/g, ' ').trim() : null; }), 30000).catch(() => null);
  check('0.39.0b11 ... shortened to the steps that failure needs, the one the sensor drops out in among them', /^\d steps of 11 are enough for it: /.test(own || '') && /Set Flow to unavailable/i.test(own || '') && (own.match(/Set Dry to/g) || []).length === 3, own);
  await fbq(page, '.modal .varyown [data-act="vary-keep"]').click();
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 2 && b._checkResOf(l).get(b._checksOf(l)[1].id) ? true : null), lid), 10000).catch(() => null);
  await el(page, (b) => b._closeModal());
  const k = await until(() => row('Dry twice (shortest)'), 8000).catch(() => null);
  check('0.39.0b11 ... kept, it says both still: failed on its two starts, the flow not known', !!k && k.bad && /Pump must run exactly once/.test(k.how) && k.rules.some((r) => /Can't be told: what Flow was isn't known/.test(r)), k);
  await fbq(page, '.drawer .ckr').filter({ hasText: 'Dry twice (shortest)' }).locator('[data-act="chk-replay"]').click();
  const rp = await until(() => el(page, (b, [au]) => { const g = b._sbx; if (!g || g.busy || !g.eng || g.rec.steps.length < 5) return null; const runs = g.eng.log.filter((e) => e.kind === 'run' && e.key === au).length + (g.eng.runs ? [...g.eng.runs.values()].filter((r) => r.item && r.item.id === au).length : 0); return { starts: g.eng.log.filter((e) => e.kind === 'trigger' && e.key === au).length, runs }; }, [P1]), 20000).catch(() => null);
  check('0.39.0b11 ... and played again from Checks, it starts twice', !!rp && rp.starts === 2, rp);
  check('0.39.0b11 the pump: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b3 another editor (a second tab, another person) saves while a dialog is open here: the dialog saves over what it
// opened on, never over what was saved since. What was written stays, and both ways out are offered
test('0.39.0 A check or the rules changed elsewhere while their dialog is open: not saved over, the draft kept', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._openChecks(); }, { id: 'hall', name: 'Someone in the hall', at: T0, items: [EV, NI], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 7200000 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 1 && !b._sync.flying.size ? true : null), lid), 8000);
  await page.waitForTimeout(800);
  const mine = await el(page, (b, l) => b._checksOf(l)[0], lid);
  const other = async (checks) => { const got = await fake.ws({ type: 'functions_board/checks', label: lid }); await fake.ws({ type: 'functions_board/set_checks', label: lid, checks, client: 'another', rev: got.rev }); };
  const stored = async () => ((await fake.ws({ type: 'functions_board/checks', label: lid })).checks || []).map((c) => [c.id, c.name, c.expect.length]);
  const openEdit = async () => { await fbq(page, '.drawer .ckr [data-act="chk-more"]').first().click(); await fbq(page, '.menu [data-act="chk-edit"]').click(); await fbq(page, '.modal [data-act="chk-edit-go"]').waitFor(); };
  const newer = () => el(page, (b) => { const n = b._$.modal.querySelector('.cknewer'); return n ? { text: n.querySelector('p').textContent, btns: [...n.querySelectorAll('button')].map((x) => x.textContent.trim()), name: b._$.modal.querySelector('input[name="ckname"]').value, open: !b._$.modal.hidden } : null; });
  const theirs = Object.assign({}, mine, { expect: mine.expect.concat([{ k: 'atmost', id: LAMP, is: 'on', secs: 77 }]) }), second = Object.assign({}, mine, { id: 'second', name: 'Second, by the other editor' });

  // the same check changed by the other editor, with one more beside it
  await openEdit();
  await fbq(page, '.modal input[name="ckname"]').fill('Mine, renamed');
  await other([theirs, second]);
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 2 ? true : null), lid), 8000);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const n1 = await until(newer, 5000).catch(() => null), s1 = await stored();
  check('0.39.0 saved elsewhere since it was opened: Save doesn\'t save over it, says so, and what was written is still there', !!n1 && /changed somewhere else while you had it open/.test(n1.text) && n1.btns.join() === 'Save mine over it,Show what is there now' && n1.name === 'Mine, renamed' && n1.open, n1);
  check('0.39.0 ... the other editor\'s save is what is kept, their own check beside it too', JSON.stringify(s1) === JSON.stringify([['hall', mine.name, 2], ['second', 'Second, by the other editor', 1]]), s1);
  await fbq(page, '.modal [data-act="chk-edit-theirs"]').click();
  const t1 = await el(page, (b) => ({ name: b._$.modal.querySelector('input[name="ckname"]').value, rules: b._$.modal.querySelectorAll('.ckrl').length, newer: !!b._$.modal.querySelector('.cknewer') }));
  check('0.39.0 ... Show what is there now: the dialog is of their save, and saves on that', t1.name === mine.name && t1.rules === 1 && !t1.newer, t1);
  await fbq(page, '.modal input[name="ckname"]').fill('Mine, on theirs');
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(async () => ((await stored())[0] || [])[1] === 'Mine, on theirs' || null, 8000).catch(() => null);
  const s2 = await stored();
  check('0.39.0 ... saved then, it keeps what they added and what was written after', JSON.stringify(s2) === JSON.stringify([['hall', 'Mine, on theirs', 2], ['second', 'Second, by the other editor', 1]]), s2);

  // changed again elsewhere, and this time: mine over it, asked for by name
  await page.waitForTimeout(600);
  await openEdit();
  await fbq(page, '.modal input[name="ckname"]').fill('Mine, over it');
  await other([Object.assign({}, theirs, { name: 'Theirs again' }), second]);
  await until(() => el(page, (b, l) => (b._checksOf(l)[0].name === 'Theirs again' ? true : null), lid), 8000);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(newer, 5000).catch(() => null);
  await fbq(page, '.modal [data-act="chk-edit-mine"]').click();
  await until(async () => ((await stored())[0] || [])[1] === 'Mine, over it' || null, 8000).catch(() => null);
  const s3 = await stored();
  check('0.39.0 Save mine over it does that, knowingly; the other check stays', s3[0][1] === 'Mine, over it' && s3[1][0] === 'second' && s3.length === 2, s3);

  // a change to another check only: nothing to ask
  await page.waitForTimeout(600);
  await openEdit();
  await fbq(page, '.modal input[name="ckname"]').fill('Mine, undisturbed');
  const cur = await el(page, (b, l) => b._checksOf(l), lid);
  await other([cur[0], Object.assign({}, second, { name: 'Second, renamed elsewhere' })]);
  await until(() => el(page, (b, l) => (b._checksOf(l)[1].name === 'Second, renamed elsewhere' ? true : null), lid), 8000);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(async () => ((await stored())[0] || [])[1] === 'Mine, undisturbed' || null, 8000).catch(() => null);
  const s4 = await stored();
  check('0.39.0 another check changed elsewhere is no reason to ask: both saves are kept', JSON.stringify(s4.map((x) => x[1])) === JSON.stringify(['Mine, undisturbed', 'Second, renamed elsewhere']), s4);

  // deleted elsewhere while open: said, and saved as a new one if asked
  await page.waitForTimeout(600);
  await openEdit();
  await fbq(page, '.modal input[name="ckname"]').fill('Mine, after it was deleted');
  const cur2 = await el(page, (b, l) => b._checksOf(l), lid);
  await other([cur2[1]]);
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 1 ? true : null), lid), 8000);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const n5 = await until(newer, 5000).catch(() => null);
  check('0.39.0 deleted elsewhere while it was open: said, with the way to keep what was written as a new check', !!n5 && /was deleted somewhere else/.test(n5.text) && n5.btns.join() === 'Save it as a new check,Let it go', n5);
  await fbq(page, '.modal [data-act="chk-edit-mine"]').click();
  await until(async () => (await stored()).length === 2 || null, 8000).catch(() => null);
  const s5 = await stored();
  check('0.39.0 ... saved as a new check beside what is there, under an id of its own', s5.length === 2 && s5[0][0] === 'second' && s5[1][1] === 'Mine, after it was deleted' && s5[1][0] !== 'hall', s5);

  // the function's own rules, the same way
  await page.waitForTimeout(600);
  await fbq(page, '.drawer .fnrules [data-act="rules-edit"][data-add="1"]').click();
  await fbq(page, '.modal .ckrl').waitFor();
  await pick(page, 'k', 'atmost'); await pick(page, 'id', LAMP); await pick(page, 'is', 'on');
  const cur3 = await el(page, (b, l) => b._checksAll(l), lid);
  await other(cur3.filter((c) => c.id !== 'fn-rules').concat([{ id: 'fn-rules', name: 'Rules', at: 0, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'atmost', id: LAMP, is: 'on', secs: 99 }] }]));
  await until(() => el(page, (b, l) => (b._fnRules(l).length === 1 ? true : null), lid), 8000);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const n6 = await until(() => el(page, (b) => { const n = b._$.modal.querySelector('.cknewer'); return n ? n.querySelector('p').textContent : null; }), 5000).catch(() => null);
  const r6 = await el(page, (b, l) => b._fnRules(l), lid);
  check('0.39.0 the function\'s rules changed elsewhere while their dialog is open: not saved over either', /These rules were changed somewhere else/.test(n6 || '') && JSON.stringify(r6) === JSON.stringify([{ k: 'atmost', id: LAMP, is: 'on', secs: 99 }]), { n6, r6 });
  done();
});

// 0.39.0b3 a number typed into a rule or a wait is taken as it is or said to be wrong, where it is typed: never rounded into
// another rule (0.4 s was saved as 0 s), never swapped for the one before (nothing typed kept the old number, and said saved)
test('0.39.0 A number in a check\'s editor that can\'t be taken is said where it is typed, and nothing is saved', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  await fake.setState('light.fb_twin', 'off', { friendly_name: 'Bed Light' });
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._openChecks(); }, { id: 'hall', name: 'Someone in the hall', at: T0, items: [EV, NI], start: { 'sun.sun': SUN, 'light.fb_twin': { state: 'off', attributes: { friendly_name: 'Bed Light' } }, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 500 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }, { k: 'atmost', id: LAMP, is: 'on', secs: 600 }, { k: 'times', id: EV, how: 'eq', n: 1 }] });
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 1 && !b._sync.flying.size ? true : null), lid), 8000);
  await page.waitForTimeout(800);
  const stored = async () => { const c = ((await fake.ws({ type: 'functions_board/checks', label: lid })).checks || [])[0]; return c ? { name: c.name, wait: c.steps[1].ms, secs: c.expect[1].secs, n: c.expect[2].n } : null; };
  const form = () => el(page, (b) => { const m = b._$.modal, q = (s) => m.querySelector(s), v = (s) => (q(s) ? q(s).value : null); return { open: !m.hidden && !!q('[data-act="chk-edit-go"]'), secs: v('[data-f="secs"]'), unit: v('[data-f="unit"]'), n: v('[data-f="n"]'), wait: v('input[data-ckst][type="number"]'),
    bad: [...m.querySelectorAll('.ckbad')].map((x) => x.textContent).filter(Boolean), marked: [...m.querySelectorAll('input[aria-invalid="true"]')].map((x) => x.dataset.f || 'wait'), dval: q('.dval') ? q('.dval').textContent : '', focus: (b.shadowRoot.activeElement && (b.shadowRoot.activeElement.dataset.f || b.shadowRoot.activeElement.dataset.act)) || null }; });
  const type = async (sel, v) => { const f = fbq(page, `.modal ${sel}`); await f.fill(v); await f.dispatchEvent('change'); };
  await fbq(page, '.drawer .ckr [data-act="chk-more"]').first().click(); await fbq(page, '.menu [data-act="chk-edit"]').click(); await fbq(page, '.modal [data-act="chk-edit-go"]').waitFor();
  const f0 = await form();
  const waitSaid = await el(page, (b) => [...b._$.modal.querySelectorAll('.cksteps .cket')].map((x) => x.textContent.trim())[1]);
  check('0.39.0 a wait of half a second is shown as it is (0.5), not rounded to 1 s and saved as that', f0.wait === '0.5' && f0.secs === '10' && f0.unit === '60' && f0.n === '1' && !f0.bad.length, f0);
  check('0.39.0 ... and said as it is in the step\'s words', waitSaid === 'Clock +0.5 s', waitSaid);
  const twins = await el(page, (b) => [...b._$.modal.querySelectorAll('.ckrl [data-f="id"] option')].map((o) => o.textContent).filter((t) => /Bed Light/.test(t)));
  check('0.39.0 two things of one name are told apart in a rule\'s list by their entity ids', twins.includes(`Bed Light (${LAMP})`) && twins.includes('Bed Light (light.fb_twin)') && !twins.includes('Bed Light'), twins);

  // less than a second, in seconds
  await fbq(page, '.modal [data-f="unit"]').selectOption('1');
  await type('[data-f="secs"]', '0.4');
  const f1 = await form();
  check('0.39.0 0.4 s in a rule: said under it as it is typed, the field marked, and it stays as typed', f1.secs === '0.4' && f1.marked.join() === 'secs' && f1.bad.length === 1 && /whole seconds/.test(f1.bad[0]), f1);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await page.waitForTimeout(600);
  const f2 = await form(), s2 = await stored();
  check('0.39.0 ... Save saves nothing, says so, and goes to the number', f2.open && /can’t be taken as it is typed/.test(f2.dval) && f2.focus === 'secs' && f2.secs === '0.4' && s2.secs === 600 && s2.name === 'Someone in the hall', { f2, s2 });
  if (!f2.open) { done(); return; }
  // the same number of minutes is whole seconds
  await fbq(page, '.modal [data-f="unit"]').selectOption('60');
  const f3 = await form();
  check('0.39.0 ... 0.4 min is 24 s: nothing wrong with it', !f3.bad.length && !f3.marked.length && f3.secs === '0.4', f3);
  // nothing typed, less than none, a part of a time, a part of a wait finer than it is kept
  await type('[data-f="secs"]', '');
  const f4 = await form();
  await type('[data-f="secs"]', '-5');
  const f5 = await form();
  check('0.39.0 nothing typed and less than none are each said, not swapped for the number before', /A number is needed/.test(f4.bad[0] || '') && f4.marked.join() === 'secs' && /less than 0/.test(f5.bad[0] || '') && f5.secs === '-5', { f4, f5 });
  await type('[data-f="secs"]', '0.4');
  await type('[data-f="n"]', '1.5');
  await type('input[data-ckst][type="number"]', '0.0004');
  const f6 = await form();
  check('0.39.0 a part of a time and a wait finer than a thousandth of a second, each said at its own field', f6.marked.join() === 'wait,n' && f6.bad.length === 2 && /thousandth/.test(f6.bad[0]) && /whole number of times/.test(f6.bad[1]), f6);
  // another control changed meanwhile draws the dialog again: what was typed wrong is still there, and still said
  await fbq(page, '.modal [data-act="chk-r-add"]').click();
  await page.waitForTimeout(300);
  const f7 = await form();
  check('0.39.0 ... drawn again (a rule added), what was typed wrong is still there and still said', f7.n === '1.5' && f7.wait === '0.0004' && f7.marked.join() === 'wait,n' && f7.bad.length === 2, f7);
  await fbq(page, '.modal .ckrl >> nth=-1 >> [data-act="chk-x-del"]').click();
  await type('[data-f="n"]', '2');
  await type('input[data-ckst][type="number"]', '0.25');
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(async () => ((await stored()) || {}).n === 2 || null, 8000).catch(() => null);
  const s8 = await stored();
  check('0.39.0 put right, it is saved as typed: 0.4 min is 24 s, a wait of a quarter second is 250 ms', s8.secs === 24 && s8.n === 2 && s8.wait === 250, s8);
  done();
});

// 0.39.0b3 from a saved check into Explore: the look starts from where the check's steps leave the home
test('0.39.0 Explore from a saved check: its steps are played, and the look starts from there', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake);
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._openChecks(); }, { id: 'hall', name: 'Someone in the hall', at: T0, items: [EV, NI], start: { 'sun.sun': SUN, [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 7200000 }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 1 ? true : null), lid), 8000);
  await fbq(page, '.drawer .ckr [data-act="chk-more"]').first().click();
  const there = await fbq(page, '.menu [data-act="chk-explore-from"]').count(), item = there ? ((await fbq(page, '.menu [data-act="chk-explore-from"]').textContent()) || '').trim() : null;
  if (there) await fbq(page, '.menu [data-act="chk-explore-from"]').click();
  const got = await until(() => el(page, (b, lamp) => { const g = b._sbx; return g && g.tab === 'ex' && g.ex && !g.ex.running ? { on: b._sbxOn(), from: g.exFrom, prefix: (g.ex.prefix || []).map((s) => s.op), done: g.rec.steps.length, ran: g.eng.log.length, tried: g.ex.ex.tried } : null; }, LAMP), there ? 60000 : 1500).catch(() => null);
  check('0.39.0 a check\'s menu has Explore from here: the sandbox opens on Explore with the check played', item === 'Explore from here' && !!got && got.on && got.done === 2 && got.ran > 0, { item, got });
  check('0.39.0 ... and what it tries starts from the check\'s own steps, not from the home as it is now', !!got && got.from === 'here' && got.prefix.join() === 'set,advance' && got.tried > 0, got);
  const seg = await el(page, (b) => { const x = b._$.drawer.querySelector('.sbxfrom [aria-pressed="true"], .sbxfrom [aria-checked="true"], .sbxfrom .on'); return x ? x.textContent.trim() : null; });
  check('0.39.0 ... which the page says: Start from, the 2 things done here', /2 things done here/.test(seg || ''), seg);
  done();
});

// 0.39.0b3 a rule and a check can speak of an attribute: a thermostat's fan mode, where its state (heat) says nothing of what an
// automation did. Found on a real home: a stove that turns the thermostat's fan on had no rule that could be made of it, and
// a check kept of it only expected that the automation ran
test('0.39.0 A rule and a check about an attribute: picked beside the thing, said, held to, and expected at the end', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, undefined, { one: true });
  const HOB = 'binary_sensor.fb_hob', ZONE = 'climate.fb_zone';
  await fake.setState(HOB, 'off', { friendly_name: 'Hob' });
  await fake.setState(ZONE, 'heat', { friendly_name: 'Zone', fan_mode: 'auto', fan_modes: ['auto', 'on', 'low'], temperature: 20.5 });
  await addPiece(page, fake, 'automation.fb_hob', { alias: 'Hob on, fan on', description: '', mode: 'single', conditions: [], triggers: [{ trigger: 'state', entity_id: HOB, to: 'on' }], actions: [{ action: 'climate.set_fan_mode', target: { entity_id: ZONE }, data: { fan_mode: 'on' } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_hob')) || null), 8000);
  await el(page, (b) => b._openChecks());
  await fbq(page, '.drawer .fnrules [data-act="rules-edit"][data-add="1"]').click();
  await fbq(page, '.modal .ckrl').waitFor();
  await pick(page, 'k', 'within'); await pick(page, 'id', ZONE);
  const a0 = await el(page, (b) => { const r = [...b._$.modal.querySelectorAll('.ckrl')].pop(), a = r.querySelector('[data-f="attr"]'); return a ? { opts: [...a.options].map((o) => o.value + ':' + o.textContent), on: a.value, is: [...r.querySelector('[data-f="is"]').options || []].map((o) => o.value) } : null; });
  check('0.39.0 beside the thing a rule is about: its state, or one of its attributes (not its name or the lists of what it can be)', !!a0 && a0.opts.join() === ':state,fan_mode:fan mode,temperature:temperature' && a0.on === '' && a0.is.includes('heat'), a0);
  await pick(page, 'attr', 'fan_mode');
  const a1 = await el(page, (b) => { const r = [...b._$.modal.querySelectorAll('.ckrl')].pop(), is = r.querySelector('[data-f="is"]'); return { tag: is.tagName, vals: [...(is.options || [])].map((o) => o.value), on: is.value, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.f }; });
  check('0.39.0 an attribute picked: its values are the ones the entity says it can take, the one it has first', a1.tag === 'SELECT' && a1.vals.join() === 'auto,on,low' && a1.on === 'auto' && a1.focus === 'attr', a1);
  await pick(page, 'is', 'on'); await pick(page, 'other', HOB); await pick(page, 'otherIs', 'on');
  const said = await says(page);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const kept = await until(() => el(page, (b, l) => (b._fnRules(l).length ? { rules: b._fnRules(l), lines: [...b._$.drawer.querySelectorAll('.fnrl .ckrule')].map((x) => x.firstChild.textContent.trim() || x.textContent.trim()) } : null), lid), 8000).catch(() => null);
  check('0.39.0 saved, the rule is about that attribute, and says so', !!kept && JSON.stringify(kept.rules) === JSON.stringify([{ k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: HOB, otherIs: 'on', secs: 10 }]) && /^When Hob becomes on, Zone fan mode must be on within 10 s/.test(kept.lines[0] || ''), { said, kept });
  // a check of the stove coming on: held to the rule, and its end expected of the attribute
  const mk = (id, name, want) => ({ id, name, at: T0, items: ['automation.fb_hob'], start: { 'sun.sun': SUN, [HOB]: st('off'), [ZONE]: { state: 'heat', attributes: { friendly_name: 'Zone', fan_mode: 'auto', fan_modes: ['auto', 'on', 'low'], temperature: 20.5 } } }, steps: [{ op: 'set', id: HOB, state: 'on' }, { op: 'advance', ms: 60000 }], answers: [], expect: [{ k: 'attr', id: ZONE, attr: 'fan_mode', state: want }] });
  await el(page, async (b, [l, cs]) => { await fbSeed(b, l, cs.concat(b._checksAll(l).filter((c) => c.id === 'fn-rules'))); b._save(); b._openChecks(); return b._runChecks(l, null, true); }, [lid, [mk('fan', 'Hob on', 'on'), mk('low', 'Hob on, low', 'low')]]);
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.ckr.ck-ok, .ckr.ck-unsure, .ckr.ck-bad').length === 2 ? true : null)), 15000).catch(() => null);
  const rows = await el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.ckr')].map((r) => [r.querySelector('.ckn').textContent, { how: [...r.classList].find((c) => /^ck-/.test(c)), text: r.textContent.replace(/\s+/g, ' ').trim() }])));
  const res = await el(page, (b, l) => Object.fromEntries([...b._checkResOf(l)].map(([id, r]) => [id, r.res.map((x) => [x.ok, x.got, x.asked == null ? null : x.asked])])), lid);
  check('0.39.0 a check that expects the fan mode on passes, held to the rule, which came up once', !!rows['Hob on'] && rows['Hob on'].how === 'ck-ok' && JSON.stringify(res.fan) === JSON.stringify([[true, 'on', null], [true, null, 1]]), { rows, res });
  check('0.39.0 ... one that expects another mode fails, and says what the attribute was', !!rows['Hob on, low'] && rows['Hob on, low'].how === 'ck-bad' && /Zone fan mode should end low; it ended on\./.test(rows['Hob on, low'].text), rows);
  // in a check's editor: the expectation with its value, and one added of another attribute
  await fbq(page, '.drawer .ckr [data-act="chk-more"]').first().click(); await fbq(page, '.menu [data-act="chk-edit"]').click(); await fbq(page, '.modal [data-act="chk-edit-go"]').waitFor();
  const ed = await el(page, (b) => { const m = b._$.modal, li = m.querySelector('.cked li[data-key="x0"]'); return { text: li.querySelector('.cket').textContent.trim(), value: li.querySelector('input[data-ckx]').value, attrSel: m.querySelector('select[name="ckxa"]').hidden }; });
  await fbq(page, '.modal select[name="ckxid"]').selectOption(ZONE);
  await fbq(page, '.modal select[name="ckxk"]').selectOption('attr');
  const add = await el(page, (b) => { const sel = b._$.modal.querySelector('select[name="ckxa"]'); return { hidden: sel.hidden, opts: [...sel.options].map((o) => o.value + ':' + o.textContent) }; });
  check('0.39.0 in a check\'s editor the attribute expected is said with its value, and "ends with its" offers the thing\'s attributes', ed.text === 'Zone fan mode ends' && ed.value === 'on' && ed.attrSel === true && !add.hidden && add.opts.join() === 'fan_mode:fan mode,temperature:temperature', { ed, add });
  await fbq(page, '.modal select[name="ckxa"]').selectOption('temperature');
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  const need = await el(page, (b) => b._$.modal.querySelector('.dval').textContent);
  await fbq(page, '.modal input[name="ckxs"]').fill('20.50');
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const exp = await until(() => el(page, (b, l) => { const c = b._checksOf(l).find((x) => x.id === 'fan'); return c && c.expect.length === 2 ? c.expect : null; }, lid), 8000).catch(() => null);
  check('0.39.0 ... added, with its value typed (none: asked for), it is kept as the number it is', /Type the state/.test(need) && JSON.stringify(exp) === JSON.stringify([{ k: 'attr', id: ZONE, attr: 'fan_mode', state: 'on' }, { k: 'attr', id: ZONE, attr: 'temperature', state: '20.5' }]), { need, exp });
  // an attribute the entity names no values for is typed: empty is said, not dropped with the rule
  await fbq(page, '.drawer .fnrules [data-act="rules-edit"]').first().click();
  await fbq(page, '.modal .ckrl').waitFor();
  await fbq(page, '.modal [data-act="chk-r-add"]').click();
  await pick(page, 'k', 'atmost'); await pick(page, 'id', ZONE); await pick(page, 'attr', 'temperature');
  const typed = await el(page, (b) => { const r = [...b._$.modal.querySelectorAll('.ckrl')].pop(), is = r.querySelector('[data-f="is"]'); return { tag: is.tagName, value: is.value }; });
  await fbq(page, '.modal .ckrl >> nth=-1 >> input[data-f="is"]').fill('');
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const empty = await el(page, (b) => ({ open: !b._$.modal.hidden, dval: (b._$.modal.querySelector('.dval') || {}).textContent || '', n: b._fnRules(b._data.ui.current).length }));
  check('0.39.0 a value the entity names no list for is typed, starting from what it is; left empty it is asked for, and nothing is saved', typed.tag === 'INPUT' && typed.value === '20.5' && empty.open && /value left empty/.test(empty.dval) && empty.n === 1, { typed, empty });
  await fbq(page, '.modal .ckrl >> nth=-1 >> input[data-f="is"]').fill('25.0', { timeout: 4000 }).catch(() => {});
  await fbq(page, '.modal [data-act="chk-edit-go"]').click({ timeout: 4000 }).catch(() => {});
  const two = await until(() => el(page, (b, l) => (b._fnRules(l).length === 2 ? b._fnRules(l)[1] : null), lid), 8000).catch(() => null);
  check('0.39.0 ... typed, the rule is kept with the number as it is', JSON.stringify(two) === JSON.stringify({ k: 'atmost', id: ZONE, attr: 'temperature', is: '25', secs: 3600 }), two);
  // what a run in the sandbox offers to check: the attribute the automation set, not the state it left as it was
  await el(page, (b) => { b._closeDrawer(); return b._openSandbox(); });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  await el(page, (b, h) => b._sbxDo((e) => { b._sbxRec({ op: 'set', id: h, state: 'on' }); return e.userSet(h, 'on'); }), HOB);
  const offer = await el(page, (b, z) => b._checkSuggest().filter((o) => o.x.id === z).map((o) => o.x), ZONE);
  check('0.39.0 Save as a check offers the fan mode as the automation left it, not "the thermostat ends heat"', JSON.stringify(offer) === JSON.stringify([{ k: 'attr', id: ZONE, attr: 'fan_mode', state: 'on' }]), offer);
  const sum = await el(page, (b) => b._sbxSum({ a: 0, b: Infinity }));
  check('0.39.0 ... and what the step came to is said as the fan mode changing', /changed Zone: fan mode → on/.test(sum) && !/Zone → heat/.test(sum), sum);
  check('0.39.0 attributes: no errors', page.logs.length === 0, page.logs);
  done();
});

// (0.39.0b16, an outside review of the rebuilt sandbox) what a check starts from is what the run started from, or it is said not to be
const FC = 'sensor.fb_forecast', since = (secs) => new Date(Date.now() - secs * 1000).toISOString();
const rain = (n) => ({ forecast: Array.from({ length: n }, (_, i) => ({ at: i, rain: 5, wind: 'from the west' })), friendly_name: 'Forecast' });
const wet = [{ condition: 'template', value_template: `{{ (state_attr('${FC}', 'forecast') or []) | length > 10 }}` }, { condition: 'state', entity_id: AWAY, state: 'off', for: { seconds: 30 } }];
async function saveRun(page) {
  await el(page, (b) => { b._closeDrawer(); return b._openSandbox(); });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  await el(page, (b, m) => b._sbxDo((e) => { b._sbxRec({ op: 'set', id: m, state: 'on' }); return e.userSet(m, 'on'); }), MOTION);
  await el(page, (b) => b._checkSaveDlg());
}
const lastCheck = (page, lid) => el(page, (b, l) => b._checksOf(l).slice(-1)[0] || null, lid), dval = (page) => el(page, (b) => (b._$.modal.querySelector('.dval') || { textContent: '' }).textContent);

test('0.39.0b16 A check is played again as it is kept before it is saved: what it can\'t tell then is said first', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, {}, { one: true });
  await fake.setState(FC, '1', rain(120));
  await fake.aged(3600, AWAY);
  await addPiece(page, fake, NI, Object.assign(cfg('Night light off', 'turn_on', wet), {}), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && k.every((x) => b._model.nodes.has(x))) || null, [EV, NI, FC]), 15000);
  await saveRun(page);
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const one = await until(() => lastCheck(page, lid), 15000).catch(() => null);
  check('0.39.0b16 a forecast of a few thousand characters that the run went by is kept, and since when each thing had been so', !!one && one.start[FC].attributes.forecast.length === 120 && one.start[AWAY].age >= 3600e3 && one.start[AWAY].age < 4000e3 && !one.start[FC].left, one && { start: Object.fromEntries(Object.entries(one.start).map(([k, x]) => [k, [x.state, x.age, x.left]])) });
  const ran = await until(() => el(page, (b, [l, id]) => { const r = b._checkResOf(l).get(id); return r ? r.says : null; }, [lid, one && one.id]), 15000).catch(() => null);
  check('0.39.0b16 ... so Checks says what the sandbox did: it passes', ran === 'pass', ran);
  // too long to be kept
  await fake.setState(FC, '1', rain(2000));
  await until(() => el(page, (b, k) => b._hass.states[k].attributes.forecast.length === 2000 || null, FC), 5000);
  await saveRun(page);
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const no = await until(async () => { const t = await dval(page); return /can.t tell/.test(t) ? t : null; }, 15000).catch(() => null), n = await el(page, (b, l) => b._checksOf(l).length, lid);
  check('0.39.0b16 one that goes by what is too long to keep isn\'t saved at once: that it can\'t tell, and why, is said in the dialog', /can.t tell: .*Forecast.*forecast.*Save again to keep it all the same/.test(no || '') && n === 1, { no, n });
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const two = await until(async () => { const c = await lastCheck(page, lid); return c && c.id !== one.id ? c : null; }, 15000).catch(() => null);
  check('0.39.0b16 ... saved again it is kept, and names what isn\'t in it', !!two && JSON.stringify(two.start[FC].left) === '["forecast"]', two && two.start[FC]);
  check('0.39.0b16 a check as it is kept: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0b16 A check from an earlier version doesn\'t say since when things were so: recorded again, it does', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, {}, { one: true });
  await fake.aged(3600, AWAY);
  await addPiece(page, fake, EV, cfg('Evening light', 'turn_on', wet.slice(1)), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._save(); b._openChecks(); }, { id: 'old', name: 'Someone in the hall', at: T0, items: [EV], start: { [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }], answers: [], expect: [{ k: 'state', id: LAMP, state: 'on' }] });
  const row = await until(() => el(page, (b, l) => { const r = b._checkResOf(l).get('old'); return r ? { says: r.says, why: b._$.drawer.querySelector('.ckr').textContent.replace(/\s+/g, ' ') } : null; }, lid), 15000).catch(() => null);
  check('0.39.0b16 one that goes by it can\'t tell, and says what to do', !!row && row.says === 'cant' && /recorded before that was kept\. Record it again/.test(row.why) && /Away/.test(row.why), row);
  await openRows(page);
  await fbq(page, '.drawer .ckr [data-act="chk-again"]').first().click();
  await fbq(page, '.modal [data-act="chk-save-go"]').waitFor();
  const from = (await saw(page, 'modal', '.fbsec[data-key="ckfrom"]'))[0] || '';
  check('0.39.0b16 ... recorded again, the dialog says since when is taken from the home as it is now, and of what', /since when .*taken from your home as it is now: .*Away/.test(from), from);
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const c = await until(async () => { const x = await lastCheck(page, lid); return x && x.start[AWAY].age != null ? x : null; }, 15000).catch(() => null);
  const says2 = await until(() => el(page, (b, l) => { const r = b._checkResOf(l).get('old'); return r && r.says !== 'cant' ? r.says : null; }, lid), 15000).catch(() => null);
  check('0.39.0b16 ... and then it passes', !!c && c.start[AWAY].age >= 3600e3 && says2 === 'pass', { start: c && c.start[AWAY], says2 });
  check('0.39.0b16 a check recorded again: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0b16 A stretch of history starts with things as old as they were, and a recorded call with what it handed over', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, {}, { one: true });
  const gate = { condition: 'template', value_template: "{{ room == 'hall' }}" }, at = Math.floor(Date.now() / 1000) - 7200;
  await addPiece(page, fake, EV, Object.assign(cfg('Evening light', 'turn_on', wet.slice(1), [gate]), { variables: { room: "{{ 'hall' if trigger.entity_id is defined else 'none' }}" } }), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  let whoseOf = {};
  const row = (s, t) => ({ s, a: {}, lu: at + t }), play = async (led, call) => {
    fake.history = { [AWAY]: [row('off', 0)], [MOTION]: call === undefined ? [row('off', 0), row('on', 10)] : [row('off', 0)], [LAMP]: [row('off', 0)] };
    fake.past = { events: [], starts: call === undefined ? [] : [Object.assign({ t: at + 20, id: EV, source: '' }, call ? { call } : {})], heard: { items: [], since: {} }, whose: whoseOf };
    fake.led = led;
    await el(page, (b) => { b._closeDrawer(); return b._openSandbox(); });
    await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
    return el(page, async (b, [f, l]) => {
      await b._sbxHistory('at', { from: f * 1000, to: (f + 100) * 1000 });
      const e = b._sbx.eng; await e.settle();
      return { lamp: e.get(l).state, leaned: [...e.leaned.keys()], notes: e.log.filter((x) => x.kind === 'note' && x.code === 'handed').map((x) => x.text) };
    }, [at, LAMP]);
  };
  const ago = { [AWAY]: { last_changed: at - 3600, last_updated: at - 3600, last_reported: at - 3600, whose: 0, unkept: [] } }, known = await play(ago), not = await play({});
  check('0.39.0b16 off for an hour as the stretch begins is off for thirty seconds, ten seconds in', known.lamp === 'on' && !known.leaned.length, known);
  check('0.39.0b16 ... and where the recorder doesn\'t say, that is what isn\'t known', JSON.stringify(not.leaned) === JSON.stringify([AWAY]), not);
  const hall = await play(ago, { vars: { room: 'hall' }, conds: false }), bare = await play(ago, { vars: {}, conds: false }), nobody = await play(ago, null);
  check('0.39.0b16 a recorded call is played with the variables it handed over, and one that handed over none with none', hall.lamp === 'on' && bare.lamp === 'off' && !hall.notes.length && !bare.notes.length, [hall, bare]);
  check('0.39.0b16 ... one of which that isn\'t known says so, where the run goes by a name it may have handed over', nobody.notes.length === 1 && /isn't known. It uses room/.test(nobody.notes[0]), nobody);
  // whose doing a change was is asked where one of them goes by it, and not otherwise: there can be tens of thousands
  const asked = () => fake.calls.map((c) => c.msg || c).filter((c) => c.type === 'functions_board/past_events' && !c.before).pop().entities || [], unasked = asked();
  await addPiece(page, fake, 'automation.by_a_person', { alias: 'By a person', mode: 'single', triggers: [{ trigger: 'state', entity_id: MOTION, to: 'on' }], conditions: [{ condition: 'template', value_template: '{{ trigger.to_state.context.user_id is not none }}' }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const by = async (whose) => { const led = Object.assign({}, ago, { [AWAY]: Object.assign({}, ago[AWAY], { last_changed: at - 5, last_updated: at - 5, last_reported: at - 5 }) }); whoseOf = { [MOTION]: [[at + 10, whose ? 'user' : null, null, whose]] }; const got = await play(led); whoseOf = {}; return got.lamp; };
  const person = await by(1), theirs = asked(), nobodys = await by(0);
  check('0.39.0b16 whose doing a change was is asked of what an automation reads, where one goes by that', !unasked.includes(MOTION) && theirs.includes(MOTION), [unasked, theirs]);
  check('0.39.0b16 ... and the recorded change is played as theirs: a person\'s is one, nobody\'s isn\'t', person === 'on' && nobodys === 'off', [person, nobodys]);
  check('0.39.0b16 what a stretch of history starts from: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0 Explore looks for a way to break the function\'s rules, plays it, and it can be kept as a check', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, {}, { one: true });
  const rule = (x) => ({ id: 'r' + x.k, name: x.k, at: T0, items: [EV], start: { [LAMP]: st('off'), [AWAY]: st('off') }, steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [x] });
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, c); b._save(); return b._openSandbox(); }, [rule({ k: 'apart', id: LAMP, is: 'on', other: AWAY, otherIs: 'on', secs: 5 }), rule({ k: 'atmost', id: LAMP, is: 'on', secs: 172800 })]);
  await fbq(page, '.drawer [data-act="sbx-tab"][data-tab="ex"]').click();
  await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
  await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.sbex .sbxheld'); return x ? true : null; }), 40000);
  // (it looks for twenty seconds, and on a busy machine those can be over before a rule's turn has come: it is told to look some more then, as anybody would)
  for (let i = 0; i < 4 && !(await saw(page, 'drawer', '.sbxf.k-rule')).length; i++) {
    await fbq(page, '.drawer .sbex [data-act="sbx-ex-more"]').click();
    await until(() => el(page, (b) => (b._sbx.ex && b._sbx.ex.running ? null : true)), 60000);
  }
  const f = (await saw(page, 'drawer', '.sbxf.k-rule'))[0] || '', held = (await saw(page, 'drawer', '.sbxheld'))[0];
  check('0.39.0 a way to break a rule no one thing breaks is found, and said: the rule, when, and what it takes', /A way to break a rule\. Bed Light must not be on while Away is on/.test(f) && /broken from/.test(f) && /Set Away to on/.test(f) && /Set Hall motion to on/.test(f), f);
  check('0.39.0 ... the rule it found no way to break is counted, with how many it tried, and not called safe', /No way found to break the other rule, in \d+ scenarios\. That isn't proof/.test(held), held);
  const early = await el(page, async (b) => {
    b._$.drawer.querySelector('.sbxf.k-rule [data-act="sbx-ex-show"]').click();
    const g = b._sbx;
    for (let i = 0; i < 2000 && !(g.busy && g.rec.steps.length); i++) await new Promise((q) => setTimeout(q, 1));
    b._checkSaveDlg();
    return [g.busy && g.rec.steps.length > 0, b._$.modal.hidden];
  });
  check('0.39.0b16 what is still being played can\'t be kept yet', early.join() === 'true,true', early);
  await until(() => el(page, (b, k) => (b._sbx.tab === 'tl' && b._sbx.eng.get(k[0]).state === 'on' && b._sbx.eng.get(k[1]).state === 'on') || null, [LAMP, AWAY]), 8000).catch(() => null);
  const now = await el(page, (b, k) => [b._sbx.tab, ...k.map((x) => b._sbx.eng.get(x).state)], [LAMP, AWAY]);
  check('0.39.0 ... Show plays it in the sandbox', now.join() === 'tl,on,on', now);
  await el(page, (b) => b._checkSaveDlg());
  const ticks = await el(page, (b) => [...b._$.modal.querySelectorAll('input[name="ckx"]')].map((x) => [x.checked, x.parentNode.textContent]).filter(([, t]) => /must/.test(t)));
  check('0.39.0 ... kept as a check, the rule it broke is ticked, and one it didn\'t isn\'t', ticks.length === 2 && ticks.some(([c, t]) => c && /while Away/.test(t)) && ticks.some(([c, t]) => !c && /longer than 2 d/.test(t)), ticks);
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const res = await until(() => el(page, (b, l) => { const c = b._checksOf(l).slice(-1)[0], r = b._checkResOf(l).get(c.id); return b._checksOf(l).length === 3 && r ? { ok: r.ok, unsure: r.unsure } : null; }, lid), 10000).catch(() => null);
  check('0.39.0 ... and fails until what broke it is put right', !!res && !res.ok && !res.unsure, res);
  const offered = await el(page, async (b) => {
    const save = () => { const x = b._$.drawer.querySelector('.sbchk [data-act="chk-save"]'); return x && !x.disabled; }, before = save();
    b._$.drawer.querySelector('.sbrec [data-act="sbx-again"]').click();
    return [before, b._sbx.busy, save()];
  });
  check('0.39.0b16 ... and Save as a check waits for it on the Checks tab', offered.join() === 'true,true,false', offered);
  done();
});

test('0.39.0 A conflict looked into: the sandbox, the logbook, what is meant, and every board going by it', async ({ browser, fake }) => {
  const { ctx, page, lid } = await ready(browser, fake);
  const now = Math.floor(Date.now() / 1000), by = (k, source = 'state of ' + MOTION) => ({ context_event_type: 'automation_triggered', context_entity_id: k, context_name: 'x', context_source: source });
  // (the motion sensor is one the registry knows, as most are)
  fake.entities.set(MOTION, { entity_id: MOTION, unique_id: 'fb-hall', platform: 'demo', name: null, original_name: 'Hall motion', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'reg0fbhall' });
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, (b) => b._openProblems());
  const row = '.drawer .prow[data-key^="p-x_conflict"]';
  await fbq(page, row).waitFor();
  const acts = await el(page, (b, s) => [...b._$.drawer.querySelectorAll(s.replace('.drawer ', '') + ' [data-act]')].map((x) => x.dataset.act), row);
  check('0.39.0 a conflict in Problems is looked into, or said to be meant', acts.includes('cfl-open') && acts.includes('cfl-meant') && !acts.includes('pdis'), acts);

  // nothing in the logbook yet: the sandbox makes it happen
  const mark = fake.calls.length;
  await fbq(page, `${row} [data-act="cfl-open"]`).click();
  const over = () => until(() => el(page, (b) => { const p = b._$.modal.querySelector('.cflsay'); return p && !/Looking whether/.test(p.textContent) && b._cflRes(b._cfl.c).busy === 0 ? true : null; }), 40000);
  await over();
  const a = { say: (await saw(page, 'modal', '.cflsay'))[0], why: await saw(page, 'modal', '.fbsec[data-key="why"] .fbrow') };
  check('0.39.0 ... it can happen: the sandbox made it, and what it takes, who does what, how much later and how it is left are said', /^It can happen/.test(a.say) && /Set Away to on → Set Hall motion to on/.test(a.why[1]) && /\d\d:\d\d(:\d\d)? ?Evening light turns it on \(set off by Hall motion changes to on\) ?3 s later ?Night light off turns it off \(set off by Hall motion changes to on\)/.test(a.why[1]) && /left off/.test(a.why[1]), a);
  check('0.39.0 ... what they share and that the logbook has none of it are said beside it', /Both start when Hall motion changes/.test(a.why[0]) && /hasn't happened here in the last 10 days/.test(a.why[2]), a.why);
  const wrote = fake.calls.slice(mark).map((c) => c.type || '').filter((t) => /set_|call_service|save|put/.test(t));
  check('0.39.0 ... looking changes nothing', wrote.length === 0, wrote);
  await fbq(page, '.modal [data-act="cfl-show"]').click();
  await until(() => el(page, (b, k) => (b._sbx && b._sbx.eng && b._sbx.eng.log.some((e) => e.kind === 'state' && e.key === k && e.to === 'off') ? true : null), LAMP), 10000).catch(() => null);
  const told = await el(page, (b, k) => (b._sbx && b._sbx.eng ? b._sbx.eng.log.filter((e) => e.kind === 'state' && e.key === k).map((e) => e.to) : null), LAMP);
  check('0.39.0 ... Show it plays it on the board: the lamp on, then off', !!told && told.join() === 'on,off', told);
  const way = await el(page, (b) => { const x = b._$.drawer.querySelector('.dhead [data-act="go-back"]'); return x ? x.getAttribute('aria-label') : ''; });
  if (way) await fbq(page, '.drawer .dhead [data-act="go-back"]').click(); else await el(page, (b) => { b._closeDrawer(); b._openProblems(); });
  const there = await until(() => el(page, (b) => { const a = b.shadowRoot.activeElement, r = a && a.closest('.prow'); return r && b._dw.is('problems') ? r.dataset.key : null; }), 8000).catch(() => null);
  check('0.39.0b10 ... and back to its row in Problems, by its ←', way === 'Back to Problems' && /^p-x_conflict/.test(there || ''), { way, there });

  // (0.39.0b3) one right after the other in the logbook, set off by something they don't share: said as that, never as "it has happened"
  fake.logbook = [[0, 'on', EV], [2, 'off', NI]].map(([t, state, who]) => Object.assign({ when: now - 86400 + t, entity_id: LAMP, state, name: 'Bed Light' }, by(who, who === EV ? 'state of ' + MOTION : 'state of binary_sensor.other')));
  await el(page, (b) => { b._cflGot.clear(); });
  await fbq(page, `${row} [data-act="cfl-open"]`).click(); await over();
  const nr = { say: (await saw(page, 'modal', '.cflsay'))[0], hist: (await saw(page, 'modal', '.fbsec[data-key="why"] .fbrow'))[2], asked: fake.calls.filter((c) => c.type === 'logbook/get_events').pop() };
  check('0.39.0 one right after the other in the logbook, from starts they don\'t share: it hasn\'t happened, and that is said beside it as close together', /^It can happen/.test(nr.say) && /hasn't happened here in the last 10 days/.test(nr.hist) && /Close together: one right after the other once in the last 10 days, from starts they don't share/.test(nr.hist) && /Last time: ?\w{3} \d+, \d{4}, \d\d:\d\d ?Evening light set it to on \(set off by Hall motion\) ?2 s later ?Night light off set it to off \(set off by /.test(nr.hist), nr);
  check('0.39.0 ... the logbook is asked for the two automations\' own rows too: they say when and by what each was set off', !!nr.asked && JSON.stringify((nr.asked.msg.entity_ids || []).slice().sort()) === JSON.stringify([LAMP, EV, NI].sort()), nr.asked && nr.asked.msg.entity_ids);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // seen in the logbook: surer than the sandbox. (Its answer is kept until a config changes)
  fake.logbook = [[0, 'on', EV], [2, 'off', NI], [5000, 'on', EV], [5003, 'off', NI]].map(([t, state, who]) => Object.assign({ when: now - 86400 + t, entity_id: LAMP, state, name: 'Bed Light' }, by(who)));
  await el(page, (b) => { b._cflGot.clear(); });
  await fbq(page, `${row} [data-act="cfl-open"]`).click(); await over();
  const s = { say: (await saw(page, 'modal', '.cflsay'))[0], hist: (await saw(page, 'modal', '.fbsec[data-key="why"] .fbrow'))[2] };
  check('0.39.0 seen in the logbook: how often, and the last time: who, what and how much later', /^It has happened/.test(s.say) && /happened 2 times here/.test(s.hist) && /Evening light set it to on \(set off by Hall motion\) ?3 s later ?Night light off set it to off \(set off by Hall motion\)/.test(s.hist), s);
  // (0.39.0b11) the scenario kept as a check, with the ending wanted: it fails until that one wins
  const win = await saw(page, 'modal', '.fbsec[data-key="win"] button');
  check('0.39.0b11 it asks which of the two should win, each with how it leaves the lamp', win.join('|') === 'Evening light (on)|Night light off (off)', win);
  const untold = await unheard(page, async (b, [l, who]) => { await b._cflKeep(who); return b._checksOf(l).length; }, [lid, EV]);
  check('0.39.0b16 a conflict that can\'t be told as it would be kept isn\'t saved, and why is said', untold.n === 0 && /^Nothing saved\. .*can.t tell: since when it was so$/.test(untold.said), untold);
  await fbq(page, `.modal .fbsec[data-key="win"] [data-act="cfl-keep"][data-who="${EV}"]`).click();
  const ck = await until(() => el(page, (b, l) => { const c = b._checksOf(l)[0]; return c ? { name: c.name, expect: c.expect, steps: c.steps.filter((x) => x.op === 'set').map((x) => x.id + '=' + x.state), items: c.items } : null; }, lid), 8000).catch(() => null);
  check('0.39.0b11 ... kept as a check: the scenario that makes it happen, expecting the ending wanted', !!ck && ck.name === 'Bed Light: Evening light wins' && JSON.stringify(ck.expect) === JSON.stringify([{ k: 'state', id: LAMP, state: 'on' }]) && ck.steps.join() === `${AWAY}=on,${MOTION}=on` && ck.items.includes(EV) && ck.items.includes(NI), ck);
  const ckr = await el(page, async (b, l) => { await b._runChecks(l, null, true); const r = b._checkResOf(l).get(b._checksOf(l)[0].id); return r ? { ok: r.ok, unsure: r.unsure } : null; }, lid);
  check('0.39.0b11 ... which fails while the other one wins, and could tell', !!ckr && ckr.ok === false && !ckr.unsure && /Kept as a check: Evening light wins\./.test((await saw(page, 'modal', '.fbsec[data-key="win"]'))[0] || ''), ckr);

  // meant, with a reason
  await fbq(page, '.modal input[name="cflnote"]').fill('the night one wins <b>');
  await fbq(page, '.modal .fbsec[data-key="meant"] [data-act="cfl-meant"]').click();
  await toastSaid(page, /marked as intended/);
  const key = `conflict|${LAMP}|${EV}|${NI}`, kept = (fake.aside || {})[key];
  check('0.39.0 said to be meant: kept for the home, with why', !!kept && kept.level === 'meant' && kept.note === 'the night one wins <b>' && !!kept.sig, fake.aside);
  // (0.39.0b4) ... of what they start from as the registry knows it, so that thing called something else is no other question
  const conf = await el(page, (b) => JSON.parse(JSON.stringify(b._cfl.c))), regId = (e) => (fake.entities.get(e) || {}).id || null;
  check('0.39.0b4 ... said of what they start from by what the registry knows it as, not by what it is called', !!regId(MOTION) && !!kept && kept.sig === L.conflictSig(conf, regId) && kept.sig !== L.conflictSig(conf), { sig: kept && kept.sig, reg: regId(MOTION), conf });
  await until(() => el(page, (b) => (b._$.modal.querySelector('[data-act="cfl-back"]') ? true : null)), 5000).catch(() => null);
  const dlg = (await saw(page, 'modal', '.fbsec[data-key="meant"]'))[0];
  await fbq(page, '.modal .dft [data-act="modal-cancel"]').click();
  const p1 = await el(page, (b, r) => ({ rows: b._$.drawer.querySelectorAll(r.replace('.drawer ', '')).length, hid: b._model.dismissed.filter((p) => p.conf).length, n: (b._probCount(b._data.ui.current) || {}).w }), row);
  check('0.39.0 ... it leaves the list and the counts, and the dialog says since when and why', p1.rows === 0 && p1.hid === 1 && p1.n === 0 && /Intended, since .+: the night one wins <b>/.test(dlg), { p1, dlg });
  await el(page, (b) => b._openProblems(true));
  const dis = (await saw(page, 'drawer', '.prow'))[0] || '';
  check('0.39.0 ... it is among what was dismissed, with why, and can be taken back there', /the night one wins/.test(dis) && await fbq(page, `${row} [data-act="cfl-back"]`).count() === 1, dis);

  // Home health goes by it too, and another board's word is followed
  await el(page, (b) => b._hhOpen('conf'));
  await fbq(page, '.page .hhdlg .fbsec[data-key="conf"]').waitFor({ state: 'attached', timeout: 20000 });
  const hh = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="conf"]'); return { list: x.querySelectorAll(':scope > .fbrow').length, meant: x.querySelectorAll('.fbfold .fbrow').length, n: (b._hhSummary() || { n: {} }).n.conf }; });
  const h1 = await hh();
  check('0.39.0 Home health has it under what is meant, and counts it nowhere', h1.list === 0 && h1.meant === 1 && h1.n === 0, h1);
  delete fake.aside[key];
  await fake.notifyStore({ what: 'aside', client: 'another-board' });
  await until(async () => ((await hh()).list === 1 ? true : null), 8000).catch(() => null);
  const h2 = await hh();
  check('0.39.0 ... taken back on another board, it is listed again here', h2.list === 1 && h2.meant === 0 && h2.n === 1, h2);

  // meant is of what they do now: changed, it is another question
  await fbq(page, '.page .fbsec[data-key="conf"] [data-act="cfl-meant"]').click();
  await until(async () => ((await hh()).meant === 1 ? true : null), 8000).catch(() => null);
  const h3 = await hh();
  await el(page, (b, l) => b._open(l), lid);
  fake.autoByEntity[NI] = null; const id = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Night light off');
  fake.autos[id] = Object.assign({}, fake.autos[id], { triggers: [{ trigger: 'state', entity_id: MOTION, to: ['on', 'off'] }] });
  await fake._automationSaved(id);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const again = await until(() => el(page, (b) => b._model.problems.some((p) => p.conf) || null), 8000).catch(() => false);
  check('0.39.0 ... meant, then one of them made to start from more: listed again', h3.meant === 1 && h3.list === 0 && (again === true || !!(await el(page, (b) => b._model.dismissed.some((p) => p.conf)))), { h3, again });
  await ctx.close();
  done();
});

test('0.39.0 A conflict and a rule on a phone: everything fits', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, { viewport: { width: 390, height: 780 } });
  const fits = (sel) => el(page, (b, s) => { const d = b._$.modal.querySelector(s); if (!d) return null; const w = b._$.board.getBoundingClientRect(); return [...d.querySelectorAll('*')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.right > w.right + 0.5 || r.left < w.left - 0.5); }).map((x) => x.className || x.tagName).slice(0, 5); }, sel);
  await el(page, (b) => { const p = b._model.problems.find((x) => x.conf); b._cflOpen(p.conf); });
  await until(() => el(page, (b) => (b._cflRes(b._cfl.c).busy === 0 ? true : null)), 15000);
  const one = await fits('.cfldlg');
  check('0.39.0 a conflict looked into fits a phone', !!one && one.length === 0, one);
  await el(page, (b) => b._closeModal());
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, [c]); b._checkEditDlg('hall'); }, { id: 'hall', name: 'Hall', at: T0, items: [EV], start: { [LAMP]: st('off'), [AWAY]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'advance', ms: 1000 }, { op: 'set', id: LAMP, state: 'on' }], answers: [], expect: [{ k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 10 }, { k: 'times', id: EV, how: 'eq', n: 1 }] });
  const two = await fits('.ckdlg');
  check('0.39.0 ... and so does a check\'s editor with its rules', !!two && two.length === 0, two);
  // (0.39.0b10: a field was as wide as the longest name in its list)
  await fake.setState(LAMP, 'off', Object.assign({}, fake.states.get(LAMP).attributes, { friendly_name: 'The lamp by the stairs that somebody gave a very long name in the spring' }));
  // (a box has its name as the function is read: read again once the board has heard of the new one)
  await until(() => el(page, (b, k) => (/very long name/.test(b._nameOf(k)) ? true : null), LAMP), 15000).catch(() => null);
  await el(page, (b) => { b._closeModal(); return b._reload(); });
  const named = await until(() => el(page, (b, k) => (/very long name/.test(b._boxName(k)) ? true : null), LAMP), 15000).catch(() => false);
  await el(page, (b) => b._checkEditDlg('hall'));
  const three = await fits('.ckdlg'), side = await el(page, (b) => { const d = b._$.modal.querySelector('.dbd'); return [d.scrollWidth, d.clientWidth]; });
  check('0.39.0b10 on a phone: a long name stays inside the dialog', named && !!three && three.length === 0 && side[0] <= side[1], { named, three, side });
  // (... and what a step says isn't under its value)
  const lay = await el(page, (b) => [...b._$.modal.querySelectorAll('.cked li')].map((x) => { const w = x.querySelector('.cket'), i = x.querySelector(':scope > input'), t = w.getBoundingClientRect(), q = i && i.getBoundingClientRect(); return q ? { says: w.textContent.slice(0, 40), whole: w.scrollWidth <= w.clientWidth + 1, clear: q.top >= t.bottom - 1 || q.left >= t.right - 1 } : null; }).filter(Boolean));
  check('0.39.0b10 ... and each step of a check is whole there, its value beside or under it', lay.length === 2 && lay.every((x) => x.whole && x.clear), lay);
  done();
});
