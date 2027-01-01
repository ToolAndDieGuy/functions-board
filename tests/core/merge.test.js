// Two functions made one in Sort into functions, on Home Assistant's own core: what the dialog says before, what is there after, and
// Undo and Redo, with another board saving in between.
const { test, suite } = require('./fixtures');
const { garage, same, diff } = require('./home');
const { Driver } = require('../judge/driver');
const { check, done } = suite('core-merge');
const LAMP = 'light.porch', AUTO = 'automation.porch_light', BOTH = 'automation.garage_left_open';
const TWO = (more = {}) => garage({
  automations: { porch: { alias: 'Porch light', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }] } },
  entities: { [LAMP]: { state: 'off', name: 'Porch lamp' } }, functions: { Porch: [AUTO, LAMP, BOTH] }, ...more,
});
const CK = (id, name, more = {}) => ({ id, name: name || id, at: 0, items: [], steps: [{ op: 'next' }], answers: [], start: { 'cover.garage_door': { state: 'closed', attributes: {} } }, expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }], ...more });
const RULES = (...secs) => CK('fn-rules', 'Rules', { start: {}, expect: secs.map((s) => ({ k: 'atmost', id: LAMP, is: 'on', secs: s })) });
const ids = (l) => l.map((c) => c.id).sort().join();

test('Merged, one function has everything; Undo gives both back as they were, and Redo merges them again', async ({ start }) => {
  const { home, board } = await start(TWO());
  await home.saveCheck('Garage', CK('c1', 'Closes')); await home.saveCheck('Porch', CK('c1', 'Closes')); await home.saveCheck('Porch', CK('c2', 'Lamp')); await home.saveCheck('Porch', RULES(5));
  // (a check with a part no board from here knows: it can't be shown whole, and it comes along whole)
  const odd = CK('odd', 'From a later board', { steps: [{ op: 'next' }, { op: 'of_a_later_board', what: 7 }] }), hidden = CK('dark', 'Not for here', { steps: [{ op: 'of_a_later_board' }] });
  await home.saveCheck('Porch', odd); await home.saveCheck('Porch', hidden);
  // (each looked at once: a function's board is made the first time it is opened)
  await board.open('Porch'); await board.layoutMenu('Top to bottom'); await board.open('Garage');
  const was = await home.picture();
  const says = await board.askMerge('Garage', 'Porch');
  check('the larger one is to stay, and the dialog counts what comes', says.stays === 'Garage' && says.list.length === 1 && /^Porch: 3 pieces move into Garage\. With them: 4 saved checks, 1 rule\./.test(says.list[0]) && says.can, says);
  await board.merge();
  const now = await home.picture(), kept = await home.checks('Garage');
  check('one function, one label; every piece has it, one both had once', now.functions.join() === 'Garage' && !now.labels.some((l) => l.startsWith('Porch|')) && [AUTO, LAMP, BOTH].every((k) => now.entities[k].labels.join() === 'Garage'), { fns: now.functions, labels: now.labels, e: [AUTO, LAMP, BOTH].map((k) => now.entities[k].labels) });
  check('every saved check is there once, one named alike told apart, the rule with them', ids(kept) === 'c1,c1-2,c2,dark,fn-rules,odd' && kept.find((c) => c.id === 'c1-2').name === 'Closes (Porch)' && kept.find((c) => c.id === 'fn-rules').expect.length === 1, kept.map((c) => [c.id, c.name]));
  check('... what this board can\'t read of one came whole', same(kept.find((c) => c.id === 'odd').steps, odd.steps) && same(kept.find((c) => c.id === 'dark').steps, hidden.steps), kept.filter((c) => /odd|dark/.test(c.id)));
  check('it is said, with one Undo', /Merged into Garage: 3 pieces moved/.test((await board.said()) || '') && /Merge Porch into Garage/.test((await board.steps()).undo || ''), [await board.said(), await board.steps()]);
  check('0.39.0b11 ... and with the way to its saved checks, which run on all of it now', /Its [3-5] saved checks run on all of it now\./.test((await board.said()) || '') && /See its checks/.test((await board.said()) || ''), await board.said());
  await board.undo();
  const back = await home.picture();
  check('Undo: both as they were, each check where it was', same(back, was), diff(was, back));
  await board.redo();
  const again = await home.picture();
  check('Redo: merged as it was the first time', same(again, now), diff(now, again));
});

test('More saved checks than one function can have: refused before anything is done, in numbers', async ({ start }) => {
  const { home, board } = await start(TWO());
  for (let i = 0; i < 26; i++) await home.saveCheck('Garage', CK('g' + i));
  for (let i = 0; i < 25; i++) await home.saveCheck('Porch', CK('p' + i));
  await home.saveCheck('Garage', RULES(5));
  const was = await home.picture(), says = await board.askMerge('Garage', 'Porch');
  check('said in numbers, and the button is off (rules take no check\'s place)', !says.can && says.why.join() === 'Merged, there would be 51 saved checks, and a function can have 50. Delete some first.', says);
  check('nothing was done', same(await home.picture(), was));
  await board.close();
  await home.dropCheck('Porch', 'p0');
  const ok = await board.askMerge('Garage', 'Porch');
  check('with one fewer they fit: 50, and the rules', ok.can && !ok.why.length, ok);
  await board.merge();
  const kept = await home.checks('Garage');
  check('all fifty are there, and the rule', kept.length === 51 && kept.some((c) => c.id === 'fn-rules') && new Set(kept.map((c) => c.id)).size === 51, kept.length);
});

test('A check another board saves after a merge outlives its Undo and its Redo', async ({ start, }) => {
  const { home, board, another } = await start(TWO());
  await home.saveCheck('Garage', CK('c1', 'Closes')); await home.saveCheck('Porch', CK('c2', 'Lamp'));
  await board.askMerge('Garage', 'Porch'); await board.merge();
  const two = await another();
  await two.board.open('Garage');
  await home.saveCheck('Garage', CK('late', 'Added since'));
  check('the second board shows it at once', (await two.board.checks()).some((c) => c.name === 'Added since'), await two.board.checksShown());
  await board.undo();
  check('Undo puts back what it moved, and leaves the new one where it was saved', ids(await home.checks('Garage')) === 'c1,late' && ids(await home.checks('Porch')) === 'c2', [ids(await home.checks('Garage')), ids(await home.checks('Porch')), await board.said()]);
  await home.saveCheck('Porch', CK('porch-new', 'And one here'));
  await board.redo();
  check('Redo asks: something is kept with the function that would go that it wasn\'t merged with', /changed since|somewhere else/.test((await board.said()) || '') && ids(await home.checks('Porch')) === 'c2,porch-new', await board.said());
  await board.press('Redo anyway');
  check('Redo anyway merges what is there now: every check, once', ids(await home.checks('Garage')) === 'c1,c2,late,porch-new' && (await home.functions()).join() === 'Garage', [ids(await home.checks('Garage')), await home.functions()]);
});

// (0.39.0b10: it went to the first function of the list without a word)
test('Another board with the function open that goes: merged, it is where the pieces went; off the list, on Home; it says why each time', async ({ start }) => {
  const { board, another } = await start(TWO({ entities: { [LAMP]: { state: 'off', name: 'Porch lamp' }, 'light.attic': { state: 'off', name: 'Attic lamp' } }, functions: { Porch: [AUTO, LAMP, BOTH], Attic: ['light.attic'] } }));
  const two = (await another()).board;
  await two.open('Attic');
  const into = /^Attic isn't a function any more\. What was in it is in Porch\./, gone = (n) => new RegExp(`^${n} isn't a function any more\\.$`);
  const merged = await two.hears(async () => { await board.askMerge('Porch', 'Attic'); await board.merge(); }, into);
  check('merged: it is in the one that has its pieces now, not the first of the list', (await two.title()) === 'Porch' && into.test(merged || ''), [await two.title(), merged]);
  const off = await two.hears(() => board.hide('Porch'), gone('Porch'));
  check('off the list: on Home. One piece that another function has too isn\'t where the rest went', (await two.title()) === 'Home' && gone('Porch').test(off || ''), [await two.title(), off]);
  await two.open('Garage');
  const last = await two.hears(() => board.hide('Garage'), gone('Garage'));
  check('the last one: the first screen, and why', (await two.firstScreen()) && gone('Garage').test(last || ''), [await two.firstScreen(), await two.title(), last]);
});

// (0.39.0b10: what was said of the change was gone as soon as where the function went was)
test('A change not saved yet, on another board, in the function that is merged away: it is kept with the function that has its pieces now, not deployed, and Edit has it', async ({ start }) => {
  const DAWN = 'automation.dawn_light', { home, board, another } = await start(TWO({ automations: {
    porch: { alias: 'Porch light', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }] },
    dawn: { alias: 'Dawn light', triggers: [{ trigger: 'time', at: '05:30:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }] },
  }, functions: { Porch: [AUTO, LAMP, BOTH], Attic: [DAWN] } }));
  const { page, board: two } = await another(), d = new Driver({ home, page });
  await two.open('Attic'); await d.openEdit(DAWN); await d.setTime('06:20');
  await board.askMerge('Porch', 'Attic'); await board.merge();
  await two.look(3);
  check('why, and where its pieces are', (await two.title()) === 'Porch' && /^Attic isn't a function any more\. What was in it is in Porch\./.test((await two.said()) || ''), [await two.title(), await two.said()]);
  check('... and the change is there, not deployed', /^1 change not deployed/.test((await two.notDeployed()) || ''), await two.notDeployed());
  await d.openEdit(DAWN);
  check('Edit has it, as it was typed', (await d.time()) === '06:20', [await d.time(), await two.title()]);
});

test('A check that came with the merge and was changed since: Undo asks before it takes that back', async ({ start }) => {
  const { home, board } = await start(TWO());
  await home.saveCheck('Porch', CK('c2', 'Lamp'));
  await board.askMerge('Garage', 'Porch'); await board.merge();
  await home.saveCheck('Garage', CK('c2', 'Lamp, better'));
  await board.undo();
  check('asked, nothing taken back', /changed since|somewhere else/.test((await board.said()) || '') && (await home.functions()).join() === 'Garage', [await board.said(), await home.functions()]);
  await board.press('Undo anyway');
  check('Undo anyway: it goes home as it is now', (await home.checks('Porch')).map((c) => c.name).join() === 'Lamp, better' && !(await home.checks('Garage')).length, [await home.checks('Porch'), await home.checks('Garage')]);
});

test('Home Assistant refuses in the middle of a merge: all of it is as it was, and why is said', async ({ start }) => {
  const { home, page, board } = await start(TWO());
  await home.saveCheck('Garage', CK('c1', 'Closes')); await home.saveCheck('Porch', CK('c2', 'Lamp'));
  const was = await home.picture();
  await board.askMerge('Garage', 'Porch');
  page.allowFail = [/fn_merge/];
  await home.refuse('change entity', 1);
  await board.merge();
  const says = await board.mergeSays();
  check('the dialog stays, with why', !!says && says.why.length === 1 && /^Nothing was merged: /.test(says.why[0]) && says.can, says);
  check('the home is as it was', same(await home.picture(), was), diff(was, await home.picture()));
  await board.merge();
  check('pressed again, it is merged', (await home.functions()).join() === 'Garage' && ids(await home.checks('Garage')) === 'c1,c2', [await home.functions(), await board.said()]);
});

test('What stands in the way is said by name: a pause, and what acts on the label', async ({ start }) => {
  const { home, board } = await start(TWO({ scripts: { night: { alias: 'Good night', sequence: [{ action: 'light.turn_off', target: { label_id: 'porch' } }] } } }));
  await home.act('functions_board', 'pause', null, { function: home.labelOf.Porch, hold: 'maintenance' });
  const says = await board.askMerge('Garage', 'Porch');
  check('both are said, the button is off', !says.can && says.why.length === 2 && /^Porch is paused\. Resume it first/.test(says.why[0]) && /^Good night acts on everything with the label Porch/.test(says.why[1]), says);
  const other = await board.letStay('Porch');
  check('the other way round neither stands in the way', other.can && !other.why.length && other.stays === 'Porch', other);
});

test('Changed while the dialog was open: nothing is merged, and it is shown as it is now', async ({ start }) => {
  const { home, board } = await start(TWO());
  await home.saveCheck('Porch', CK('c2', 'Lamp'));
  await board.askMerge('Garage', 'Porch');
  await home.saveCheck('Porch', CK('c3', 'One more'));
  await board.merge();
  const says = await board.mergeSays();
  check('said, with what it comes to now', !!says && /changed since this was read\. Nothing was merged/.test(says.why.join()) && /2 saved checks/.test(says.list[0]) && says.can && (await home.functions()).length === 2, says);
  await board.merge();
  check('looked at again, it is merged with both', ids(await home.checks('Garage')) === 'c2,c3', ids(await home.checks('Garage')));
});

test.afterAll(done);
