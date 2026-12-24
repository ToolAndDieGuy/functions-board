// Pausing a function, from the board, from Home Assistant, and both at once. On a real core (the test system's trial).
const { test, suite } = require('./fixtures');
const { garage } = require('./home');
const { check, done } = suite('core-pause');
const [START, OPEN, STOP] = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer'];
const ALL = [START, OPEN, STOP];
const on = (home) => ALL.filter((id) => home.isOn(id)).map((id) => ({ [START]: 'start', [OPEN]: 'open', [STOP]: 'stop' })[id]).join(' ');
// an automation pausing it with a hold of its own, as the blueprints do
const hold = async (home, what, name = 'maintenance') => { await home.act('functions_board', what, null, { function: 'Garage', hold: name }); };

test('Pause turns every automation off, and Resume turns the same ones back on', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  check('everything on: a plain Pause button', (await board.button()).text === 'Pause' && !(await board.button()).menu, await board.button());
  const asks = await board.pause();
  check('Pause asks once more, saying how many it turns off', /3 automations/.test(asks), asks);
  check('paused: all off, and the button is Resume', on(home) === '' && (await board.button()).text === 'Resume' && (await home.pause('Garage')).waiting.length === 3, [on(home), await board.button()]);
  check('the question answered leaves nothing behind to take the next one back early', (await home.waits(4)) === 0, await home.waits(4));
  await board.resume();
  check('resumed: all on again, and nobody holds it', on(home) === 'start open stop' && !(await home.pause('Garage')).paused, on(home));
});

test('Undo of a pause lets go of that pause, and of no other', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.pause();
  await home.act('automation', 'turn_on', START);
  await board.undo();
  check('one turned on by hand meanwhile stays on, the others come back', on(home) === 'start open stop' && !(await home.pause('Garage')).paused, on(home));
  await board.redo();
  check('Redo pauses all of it again', on(home) === '' && (await home.pause('Garage')).waiting.length === 3, on(home));
  // ended and taken again since, from Home Assistant: not the pause that Undo is about
  await home.act('functions_board', 'resume', null, { function: 'Garage' }); await home.act('functions_board', 'pause', null, { function: 'Garage' });
  await board.undo();
  const said = await board.said();
  check('a pause ended and taken again since: Undo asks first', /changed since|somewhere else/i.test(said || ''), said);
  await board.press('Undo anyway');
  check('... and never ends the new one', on(home) === '' && (await home.pause('Garage')).paused, on(home));
});

test('Undo of a pause that something else holds too leaves it paused, and says who holds it', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.pause();
  await hold(home, 'pause');
  await board.undo();
  check('still off, held by the other', on(home) === '' && (await home.pause('Garage')).holds.join() === 'maintenance', await home.pause('Garage'));
  check('... and the board says who', /Still paused by maintenance/.test((await board.said()) || ''), await board.said());
});

test('A hold with nothing waiting is still a pause: shown, said whose, and ended by Resume', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  for (const id of ALL) await home.meanwhile('automation', 'turn_off', id);
  await hold(home, 'pause');
  let b = await board.button();
  check('Resume is offered, saying nothing waits and who holds it', b.text === 'Resume' && /nothing is waiting/.test(b.title) && /Paused by maintenance/.test(b.title), b);
  await hold(home, 'pause', 'vacation');
  b = await board.button();
  check('another holding it too is said at once', /Paused by maintenance, vacation/.test(b.title), b);
  await hold(home, 'resume', 'maintenance');
  b = await board.button();
  check('... and one letting go', /Paused by vacation/.test(b.title) && !/maintenance/.test(b.title), b);
  await board.resume();
  check('Resume ends the hold and turns on nothing that wasn\'t waiting', !(await home.pause('Garage')).paused && on(home) === '', on(home));
});

test('What Home Assistant refuses, or can\'t do yet, is said and done later', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.pause();
  await home.refuse('automation.turn_on');
  page.allowFail = [/fn_onoff/];
  await board.undo();
  let p = await home.pause('Garage');
  check('refused: said, and that it will be tried again; no longer paused, each still to come on', /will be tried again/.test((await board.said()) || '') && !p.paused && p.pending.length === 3 && on(home) === '', [await board.said(), p]);
  await home.fine('automation.turn_on');
  await home.later(120);
  p = await home.pause('Garage');
  check('... and tried again, they are on, with nothing left to do', on(home) === 'start open stop' && !p.pending.length, [on(home), p]);
  // one unavailable when it is resumed
  await board.pause();
  await home.report(OPEN, 'unavailable');
  await board.resume();
  p = await home.pause('Garage');
  check('Resume with one unavailable turns on the others and says that one waits', /Unavailable just now/.test((await board.said()) || '') && on(home) === 'start stop' && !p.paused && p.pending.join() === OPEN, [await board.said(), p]);
});

test('A paused function can\'t be hidden from the board', async ({ start }) => {
  const { home, board } = await start(garage());
  await hold(home, 'pause');
  await board.hide('Garage');
  check('Hide says who paused it and to resume first, and it stays', /is paused by .*resume it first/i.test((await board.said()) || '') && (await board.functions()).includes('Garage'), [await board.said(), await board.functions()]);
  await hold(home, 'resume');
  await board.hide('Garage');
  check('resumed, it is hidden', !(await board.functions()).includes('Garage'), await board.functions());
});

test('Some on, some off: the button says so, and offers what is defined', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await home.act('automation', 'turn_off', START);
  let b = await board.button();
  check('partly on, with choices', b.text === 'Partly on' && b.menu && /2 of 3 automations are on/.test(b.title), b);
  const c = await board.choices();
  check('turn on the one off, pause the two on, or save this as a version', c.length === 3 && c[0] === 'Turn on the one that is off' && c[1] === 'Pause the 2 that are on', c);
  await board.choose(c[2]);
  await board.saveAs('Winter');
  b = await board.button();
  check('saved as a version, this is defined: Pause again, and the count says as saved', b.text === 'Pause' && /1 of 3 automations off, as saved/.test((await board.countBeside()) || ''), [b, await board.countBeside()]);
  await board.pause();
  check('paused, only the two that were on wait', (await home.pause('Garage')).waiting.slice().sort().join() === [OPEN, STOP].sort().join(), await home.pause('Garage'));
  await board.resume();
  check('resumed, as the version has them', on(home) === 'open stop', on(home));
  await home.act('automation', 'turn_off', OPEN); await home.act('automation', 'turn_off', STOP);
  b = await board.button();
  check('all off with nobody holding it isn\'t paused', b.text === 'All off' && b.menu, b);
  await board.asVersionHas();
  check('... and Versions puts them back as the version has them', on(home) === 'open stop' && (await board.button()).text === 'Pause', [on(home), await board.button()]);
});

test('Which automations a version has on goes by who each is, not by its entity id', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('As it is');
  await board.now();
  await home.act('automation', 'turn_off', OPEN);
  check('one off since: partly on, by the version as it was read', (await board.button()).text === 'Partly on', await board.button());
  // renamed since, and another automation, in the function and off, has its old entity id
  const NEW = OPEN + '_renamed';
  await home.edit(OPEN, { new_entity_id: NEW });
  await home.store(OPEN, { alias: 'Garage: left open', triggers: [], actions: [] });
  await home.act('automation', 'turn_off', OPEN);
  await home.edit(OPEN, { labels: [home.labelOf.Garage] });
  const b = await board.button();
  check('the renamed one off: partly on', b.text === 'Partly on', b);
  const c = await board.choices();
  await board.choose(/as .*As it is/i);
  check('as the version has them turns on the renamed one, never what has its old entity id', home.isOn(NEW) && home.isOn(OPEN) === false, [c, home.isOn(NEW), home.isOn(OPEN)]);
  const after = (await board.button()).menu ? await board.choices() : [];
  check('... and with that done, putting them as the version has them isn\'t offered any more', !after.some((x) => /As it is/.test(x)), after);
});
test('Off before a pause stays off after it', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await home.act('automation', 'turn_off', STOP);
  await board.choices(); await board.choose('Pause the 2 that are on');
  check('two wait', (await home.pause('Garage')).waiting.slice().sort().join() === [OPEN, START].sort().join() && (await board.button()).text === 'Resume');
  await home.act('automation', 'turn_on', START);
  check('one turned on by hand meanwhile: still paused, for the other', (await home.pause('Garage')).waiting.join() === OPEN && (await board.button()).text === 'Resume', await home.pause('Garage'));
  await board.resume();
  check('resumed: only those the pause turned off', on(home) === 'start open', on(home));
  await board.undo();
  check('Undo of Resume pauses again', on(home) === '' && (await home.pause('Garage')).paused, on(home));
  await board.undo();
  check('Undo again, of the pause: as it was before it, and nothing asked', on(home) === 'start open' && !(await home.pause('Garage')).paused && !/changed since/.test((await board.said()) || ''), [on(home), await board.said()]);
});

test('An automation replaced while paused is not the one Resume turns on', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.pause();
  await home.edit(START, { new_entity_id: START + '_old' });
  await home.edit(START + '_old', { labels: [] });
  await home.store(START, { alias: 'Garage: start open timer', triggers: [], actions: [] });
  await home.act('automation', 'turn_off', START);
  await home.edit(START, { labels: [home.labelOf.Garage] });
  await board.resume();
  check('the others are on, the new one with the old entity id as it was', on(home) === 'open stop', on(home));
});

test('As a version has them, refused half way: what was switched is a step to undo, and what wasn\'t is said', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await home.act('automation', 'turn_off', STOP);
  await board.saveAs('Winter');
  await home.act('automation', 'turn_on', STOP); await home.act('automation', 'turn_off', START);
  await home.refuse('automation.turn_off', 1);
  page.allowFail = [/fn_onoff/];
  await board.asVersionHas();
  const said = (await board.said()) || '';
  check('turned on, the turning off refused: said, naming it and why', on(home) === 'start open stop' && /1 of 2 automations switched/.test(said) && /Not switched: .*closed, stop timer/.test(said) && /Not now/.test(said), [on(home), said]);
  await board.press('Undo');
  check('Undo takes back what was done', on(home) === 'open stop', on(home));
  await home.lose('automation.turn_on', 1);
  await board.asVersionHas();
  check('an answer that never says it was done, though it was: the rest is still switched, and it is said as done', on(home) === 'start open' && !/not switched/i.test((await board.said()) || ''), [on(home), await board.said()]);
});
test.afterAll(done);
