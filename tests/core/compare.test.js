// Compare among what else is done on the board, on Home Assistant's own core: it answers whatever came before it, asks for
// nothing to be changed, leaves the home, the saved checks and Undo's steps as they were, and what was done around it is
// undone as if nobody had compared. (What it must answer, case by case, is tests/judge; any order of steps, by chance, is
// sequences.test.js.)
const { test, suite } = require('./fixtures');
const { same, diff } = require('./home');
const { DAWN, HOME, comparing } = require('./comparing');
const { Driver } = require('../judge/driver');
const { check, done } = suite('core-compare');

test('0.39.0 A comparison between a pause, a rename and a delete changes nothing, and each is undone after as if nobody had compared', async ({ start }) => {
  const { home, page, board } = await start(HOME()), { compare, list } = await comparing({ home, page, board });
  await board.open('Garage');
  const pics = [await home.picture()];
  const a = await compare('06:20');
  check('0.39.0b4 a comparison answers: half past five moved past the end of the check, and its light doesn\'t come on', a.answer === 'newly broken', a);
  await board.pause(); pics.push(await home.picture());
  const b = await compare('05:00');
  check('0.39.0b4 ... also while the function is paused: its automations are off as saved and as edited, and that is what it says', b.answer === 'already broken', b);
  await board.resume(); pics.push(await home.picture());
  await board.renameFunction('Garage 2'); pics.push(await home.picture());
  const c = await compare('05:45');
  await board.deleteItem('script.close_garage'); await board.yes(); pics.push(await home.picture());
  const e = await compare('05:30'), f = await compare('05:10');
  check('0.39.0b4 ... after a rename and a delete, and nothing to compare when the edit is taken back', c.answer === 'unchanged' && e.answer === null && f.answer === 'unchanged', list.map((x) => [x.to, x.answer]));
  check('0.39.0b4 a comparison asks Home Assistant to change nothing', list.every((x) => !x.asked.length), list.map((x) => x.asked));
  check('0.39.0b4 ... leaves every config, setting, helper, label, function and saved check as it was', list.every((x) => !x.home), list.filter((x) => x.home).map((x) => x.home));
  check('0.39.0b4 ... and takes no step of Undo\'s or Redo\'s', list.every((x) => x.undo), list.map((x) => x.undo));
  const wrong = [];
  for (let k = pics.length - 2; k >= 0 && !wrong.length; k--) { await board.undo(); const now = await home.picture(); if (!same(now, pics[k])) wrong.push(k, diff(pics[k], now), await board.said()); }
  check('0.39.0b4 the delete, the rename, the resume and the pause are then undone one by one, each as it was', !wrong.length, wrong);
});

// what Undo goes by, decided in 0.38.1 (#301) and asked about in a weekly audit since: how things are, not who touched them meanwhile. A
// configuration that is another now is never written over unasked; one that is as the board left it is taken back, whatever was in between
test('0.39.0b11 Undo goes by how things are now: a configuration another editor changed since is asked about, one changed and changed back is not', async ({ start }) => {
  const { home, page, board } = await start(HOME()), d = new Driver({ home, page });
  await board.open('Garage');
  const was = await home.stored(DAWN), at = async () => (await home.stored(DAWN)).triggers[0].at, asks = async () => /changed since, somewhere else/.test((await board.said()) || '');
  const saveAt = async (t) => { await d.openEdit(DAWN); await d.setTime(t); await d.save(); await d.closeEdit(); await home.settled(); };
  await saveAt('06:20');
  const mine = await home.stored(DAWN);
  // another administrator, in Home Assistant's own editor: another time
  await home.store(DAWN, { ...mine, triggers: [{ trigger: 'time', at: '07:45:00' }] });
  await board.undo();
  check('changed since in Home Assistant\'s editor: Undo asks, and what they saved is what runs', (await asks()) && (await at()) === '07:45:00', [await board.said(), await at()]);
  // they put it back as this board left it, and turn it off and on: it is as the board left it, so Undo is of the board's own change
  await home.store(DAWN, mine);
  await home.act('automation', 'turn_off', DAWN); await home.act('automation', 'turn_on', DAWN);
  await board.undo();
  check('... changed back, and turned off and on again: as the board left it, so Undo takes the board\'s own change back without asking', !(await asks()) && same((await home.stored(DAWN)).triggers, was.triggers) && home.isOn(DAWN), [await board.said(), await at()]);
  // the other way round for its Redo
  await home.store(DAWN, { ...was, description: 'By hand' });
  await board.redo();
  check('... and Redo asks the same way', (await asks()) && (await home.stored(DAWN)).description === 'By hand', [await board.said(), await home.stored(DAWN)]);
});
test.afterAll(done);
