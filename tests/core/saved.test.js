// What is saved with a function (its checks, its rules, how they came out) with a second board writing in between: nothing is written
// over what somebody else saved without asking, nothing is called saved that isn't, and every board says the same.
const { test, suite } = require('./fixtures');
const { garage, same, diff } = require('./home');
const { check, done } = suite('core-saved');
const LAMP = 'light.porch', AWAY = 'input_boolean.away', DOOR = 'cover.garage_door';
const HOME = (more = {}) => garage({ entities: { [LAMP]: { state: 'off', name: 'Porch lamp' } }, helpers: { [AWAY]: { name: 'Away' } }, ...more });
const st = (state) => ({ state, attributes: {} });
const START = { [DOOR]: st('closed'), 'timer.garage_open': st('idle'), 'input_boolean.garage_auto_close': st('off') };
const CK = (id, name, more = {}) => ({ id, name: name || id, at: Date.parse('2026-01-12T17:00:00Z'), items: [], answers: [], start: START, steps: [{ op: 'set', id: DOOR, state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }], ...more });
const RULES = (list) => CK('fn-rules', 'Rules', { start: {}, steps: [{ op: 'next' }], expect: list });
const names = (l) => l.map((c) => c.name).join();

test('A check edited here while another board saved it: asked, nothing written over, and either answer is what is kept', async ({ start }) => {
  const { home, board, another } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens')); await home.saveCheck('Garage', CK('c2', 'Second'));
  await board.open('Garage'); await board.checks();
  await board.editCheck('Opens'); await board.nameCheck('Mine');
  await home.saveCheck('Garage', CK('c1', 'Theirs'));
  check('it is said, with what was written still there', /changed somewhere else while you had it open/.test((await board.saveCheck()) || '') && names(await home.checks('Garage')) === 'Theirs,Second', [await board.asksNewer(), names(await home.checks('Garage'))]);
  await board.answerNewer('Show what is there now');
  check('... theirs shown; saved again it is an edit of theirs', (await board.saveCheck()) === null && names(await home.checks('Garage')) === 'Theirs,Second', names(await home.checks('Garage')));
  await board.editCheck('Theirs'); await board.nameCheck('Mine');
  await home.saveCheck('Garage', CK('c1', 'Theirs again'));
  await board.saveCheck(); await board.answerNewer('Save mine over it');
  check('... or mine, asked for by name', names(await home.checks('Garage')) === 'Mine,Second' && !(await board.dialog()), names(await home.checks('Garage')));
  await board.editCheck('Mine'); await board.nameCheck('Kept all the same');
  await home.dropCheck('Garage', 'c1');
  check('one deleted there meanwhile is said to be, and nothing is saved', /deleted somewhere else/.test((await board.saveCheck()) || '') && names(await home.checks('Garage')) === 'Second');
  await board.answerNewer('Save it as a new check');
  const now = await home.checks('Garage'), two = await another();
  await two.board.open('Garage');
  check('... and saved as a new one it is on every board', names(now) === 'Second,Kept all the same' && now[1].id !== 'c1' && names(await two.board.checks()) === 'Second,Kept all the same', [now.map((c) => [c.id, c.name]), await two.board.checksShown()]);
});

test('Saving, editing and deleting a check are steps of Undo, which leaves what another board saved since', async ({ start }) => {
  const { home, board } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens')); await home.saveCheck('Garage', CK('c2', 'Second'));
  await board.open('Garage'); await board.checks();
  await board.editCheck('Opens'); await board.nameCheck('Opens wide'); await board.saveCheck();
  await board.deleteCheck('Second');
  check('both are named by Undo', /Delete the check "Second"/.test((await board.steps()).undo || '') && names(await home.checks('Garage')) === 'Opens wide', [await board.steps(), names(await home.checks('Garage'))]);
  await home.saveCheck('Garage', CK('c3', 'From a phone'));
  await board.undo();
  check('the one deleted is back in its place, and the one from the phone stays', names(await home.checks('Garage')) === 'Opens wide,Second,From a phone', names(await home.checks('Garage')));
  await board.undo();
  check('the edit is taken back', names(await home.checks('Garage')) === 'Opens,Second,From a phone', names(await home.checks('Garage')));
  await board.redo();
  await home.saveCheck('Garage', CK('c1', 'Opens, says the phone'));
  await board.undo();
  check('one changed since is asked about', /changed since, somewhere else/.test((await board.said()) || '') && names(await home.checks('Garage')).startsWith('Opens, says the phone'), await board.said());
});

test('How a check stands is of what it says now, on every board', async ({ start }) => {
  const { home, board, another } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens'));
  await board.open('Garage');
  check('it passes', (await board.checks())[0].how === 'passes', await board.checksShown());
  const two = await another();
  check('a second board says so too, without the function having been opened there', JSON.stringify((await home.conn.ask({ type: 'functions_board/checks', label: home.labelOf.Garage })).results.c1.how) === '"ok"');
  await two.board.open('Garage'); await two.board.checks();
  // changed on the second: it expects another thing now, which doesn't come
  await home.saveCheck('Garage', CK('c1', 'Opens', { expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] }));
  const here = await board.checksShown(), there = await two.board.checksShown();
  check('changed on another board: "Passes" is of the one before; both boards say how it is now', here[0].how === 'fails' && there[0].how === 'fails', { here, there });
  // the function's own rules are part of it
  await home.saveCheck('Garage', CK('c1', 'Opens'));
  const ok = (await board.checksShown())[0].how;
  await home.saveCheck('Garage', RULES([{ k: 'atmost', id: 'timer.garage_open', is: 'active', secs: 0 }]));
  check('a rule added on another board: the same check is held to it', ok === 'passes' && (await board.checksShown())[0].how === 'fails' && (await board.rules()).length === 1, [ok, await board.checksShown(), await board.rules()]);
});

test('A check that can\'t say, recorded again, captures what it needs, keeps what it had, and is asked for once', async ({ start }) => {
  const { home, board } = await start(HOME());
  // a rule about two things that aren't on the function's board, a check from before it, and in its start a piece that has left the function
  await home.saveCheck('Garage', CK('c1', 'Opens', { start: { ...START, 'sensor.no_longer_here': { state: '21', attributes: { unit: 'C' } } } }));
  await home.saveCheck('Garage', RULES([{ k: 'apart', id: LAMP, is: 'on', other: AWAY, otherIs: 'on', secs: 5 }]));
  await board.open('Garage');
  const one = (await board.checks())[0];
  check('it can\'t say: what the rule names wasn\'t captured, and Record it again is offered', one.how === 'can\'t say' && /Porch lamp/.test(one.says) && await board.offersRecordAgain('Opens'), one);
  await board.recordAgain('Opens');
  check('saved over itself', (await board.saveCheck()) === null && names((await home.checks('Garage')).filter((c) => c.id !== 'fn-rules')) === 'Opens', await board.dialogSays());
  const kept = (await home.checks('Garage')).find((c) => c.id === 'c1');
  check('what the rule names is captured, and what it had from the first recording is as it was', !!kept.start[LAMP] && !!kept.start[AWAY] && same(kept.start['sensor.no_longer_here'], { state: '21', attributes: { unit: 'C' } }) && kept.start[DOOR].state === 'closed', Object.keys(kept.start));
  await board.now();
  const two = (await board.checks())[0];
  check('it says now, and is not asked to be recorded again', two.how === 'passes' && !(await board.offersRecordAgain('Opens')), two);
});

test('Recorded again while another board changed the check: asked, never written over unasked', async ({ start }) => {
  const { home, board } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens')); await home.saveCheck('Garage', RULES([{ k: 'atmost', id: LAMP, is: 'on', secs: 5 }]));
  await board.open('Garage'); await board.checks();
  await board.recordAgain('Opens');
  await home.saveCheck('Garage', CK('c1', 'Opens', { steps: [{ op: 'set', id: DOOR, state: 'open' }, { op: 'advance', ms: 60000 }] }));
  const says = await board.saveCheck();
  check('said, and the other board\'s is still what is kept', /changed somewhere else while you recorded it/.test(says || '') && (await home.checks('Garage'))[0].steps.length === 2, says);
  await board.answerNewer('Save it as a new check');
  const l = (await home.checks('Garage')).filter((c) => c.id !== 'fn-rules');
  check('saved as a new one, both are there', l.length === 2 && l[0].steps.length === 2 && l[1].steps.length === 1 && !!l[1].start[LAMP], l.map((c) => [c.name, c.steps.length]));
});

test('The most there can be, tried from both sides: 50 checks and a first rule, one more check, a hundred rules and one', async ({ start }) => {
  const { home, board, another } = await start(HOME());
  for (let i = 0; i < 50; i++) await home.saveCheck('Garage', CK('n' + i, 'Number ' + i));
  const rule = (i) => ({ k: 'atmost', id: LAMP, is: 'on', secs: i + 1 });
  await board.open('Garage'); await board.checks();
  await board.addRule(); const first = await board.saveRules();
  check('a first rule fits beside 50 checks', first === null && (await home.checks('Garage')).length === 51 && (await board.rules()).length === 1, [first, (await home.checks('Garage')).length]);
  await board.editCheck('Number 3'); await board.nameCheck('Number three');
  await home.dropCheck('Garage', 'n3'); await home.saveCheck('Garage', CK('late', 'Took its place'));
  await board.saveCheck(); await board.answerNewer('Save it as a new check');
  check('a 51st check is refused in numbers, and what was written is still there', (await board.dialogSays()) === 'Nothing was saved. This would make 51 saved checks, and a function can have 50.' && (await home.checks('Garage')).filter((c) => c.id !== 'fn-rules').length === 50, await board.dialogSays());
  await board.cancel();
  await home.saveCheck('Garage', RULES(Array.from({ length: 100 }, (_, i) => rule(i))));
  await board.addRule();
  const more = await board.saveRules(), kept = (await home.checks('Garage')).find((c) => c.id === 'fn-rules').expect.length;
  check('a 101st rule is refused in numbers, never "saved"', more === 'Nothing was saved. This would make 101 rules, and a function can have 100.' && kept === 100, [more, kept, await board.said()]);
  await board.cancel();
  const two = await another(); await two.board.open('Garage'); await two.board.checks();
  check('... and a board opened new shows what is kept', (await two.board.rules()).length === 100 && (await two.board.checksShown()).length === 50, [(await two.board.rules()).length, (await two.board.checksShown()).length]);
});

test('A function deleted takes its checks along and gives them back; one that is given another meanwhile asks', async ({ start }) => {
  const { home, board } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens')); await home.saveCheck('Garage', CK('odd', 'Later', { steps: [{ op: 'of_a_later_board' }] }));
  await board.open('Garage'); await board.layoutMenu('Top to bottom');
  const was = await home.picture();
  await board.deleteFunction({ items: false }); await board.yes();
  const gone = await home.conn.ask({ type: 'functions_board/checks' });
  check('its checks went with it, the one this board can\'t read too', !Object.keys(gone.checks).length, gone.checks);
  await board.undo();
  check('Undo: as it was', same(await home.picture(), was), diff(was, await home.picture()));
  await home.saveCheck('Garage', CK('new', 'From a phone'));
  await board.redo();
  check('Redo asks: a check was saved with it since', /changed since, somewhere else/.test((await board.said()) || '') && (await home.functions()).join() === 'Garage', await board.said());
});

test.afterAll(done);
