// Compare among what else is done on the board, on Home Assistant's own core: it answers whatever came before it, asks for
// nothing to be changed, leaves the home, the saved checks and Undo's steps as they were, and what was done around it is
// undone as if nobody had compared. (What it must answer, case by case, is tests/judge; any order of steps, by chance, is
// sequences.test.js.)
const { test, suite } = require('./fixtures');
const { same, diff } = require('./home');
const { HOME, comparing } = require('./comparing');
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
test.afterAll(done);
