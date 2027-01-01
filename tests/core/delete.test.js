// Deleting an item, a function, a function with its items, and what only a deleted version had: what stays, and Undo.
const { test, suite } = require('./fixtures');
const { garage, same, diff } = require('./home');
const { DAWN, HOME } = require('./comparing');
const { Driver } = require('../judge/driver');
const { check, done } = suite('core-delete');
const LEFT = 'automation.garage_left_open', START = 'automation.garage_start_open_timer', STOP = 'automation.garage_closed_stop_timer', CLOSE = 'script.close_garage';
const CHECK = (name) => ({ id: 'c1', name, at: 0, items: [], steps: [{ op: 'next' }], answers: [], start: { 'cover.garage_door': { state: 'closed', attributes: {} } }, expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }] });

test('An item is deleted as it was reviewed, and Undo makes the same one again', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  const was = await home.picture();
  const says = await board.deleteItem(LEFT);
  check('the dialog says what it is and what it deletes', /Garage: left open/.test(says), says);
  await home.store(LEFT, { ...(await home.stored(LEFT)), description: 'edited meanwhile' });
  await board.yes();
  check('edited since the review: left, and said', !!(await home.stored(LEFT)) && /edited since/.test((await board.said()) || ''), await board.said());
  await home.store(LEFT, was.configs[LEFT]);
  await board.deleteItem(LEFT); await board.yes();
  check('0.39.2 reviewed again, it waits for Deploy: still at home, kept with the function\'s changes, and the bar says so', !!(await home.stored(LEFT)) && !!(await home.entity(LEFT)) && /1 change/.test((await board.notDeployed()) || ''), await board.notDeployed());
  await board.deploy();
  check('reviewed again and deployed, it is deleted, a copy kept', !(await home.entity(LEFT)) && (await home.kept()).some((k) => k.entity_id === LEFT));

  page.allowFail = [/kept_restore/, /automation/];
  await home.refuse('store automation', 1);
  await board.undo();
  check('Undo that Home Assistant refuses says it isn\'t back, and stays to undo again', /Not put back/.test((await board.said()) || '') && !(await home.entity(LEFT)) && /Delete/.test((await board.steps()).undo || ''), [await board.said(), await board.steps()]);
  await board.undo();
  let now = await home.picture();
  check('Undo again: everything as it was, and the copy let go', same(now, was) && !(await home.kept()).length, diff(was, now));

  // moved, and another automation has its entity id
  await home.edit(LEFT, { new_entity_id: LEFT + '_moved' });
  await home.store(LEFT, { alias: 'Garage: left open', triggers: [], actions: [] });
  await board.redo();
  check('Redo asks when it has moved since, and deletes nothing', /changed since|somewhere else/.test((await board.said()) || '') && !!(await home.entity(LEFT)) && !!(await home.entity(LEFT + '_moved')), await board.said());
  await board.press('Redo anyway');
  now = await home.picture();
  check('Redo anyway deletes that one where it is now, never what has its old entity id', !!now.entities[LEFT] && !now.entities[LEFT + '_moved'], Object.keys(now.entities));
});

test('0.39.2 A piece deleted and another edited go live together with Deploy, as one step: undone, and done again', async ({ start }) => {
  const { home, page, board } = await start(HOME()), d = new Driver({ home, page });
  await board.open('Garage');
  const was = await home.picture();
  await board.deleteItem('script.close_garage'); await board.yes();
  await d.openEdit(DAWN); await d.setTime('05:00'); await d.closeEdit();
  check('0.39.2 two changes wait, and the home is as it was', /^2 changes/.test((await board.notDeployed()) || '') && same(await home.picture(), was), [await board.notDeployed(), diff(was, await home.picture())]);
  await board.deploy();
  const now = await home.picture();
  check('0.39.2 Deploy does both', !now.entities['script.close_garage'] && /^05:00/.test((await home.stored(DAWN)).triggers[0].at) && !(await board.notDeployed()), [await board.notDeployed(), await board.said()]);
  await board.undo();
  check('0.39.2 ... one Undo takes back both', same(await home.picture(), was), diff(was, await home.picture()));
  await board.redo();
  check('0.39.2 ... and Redo does both again', same(await home.picture(), now), diff(now, await home.picture()));
});

test('Deleting what is gone already says it is gone, not that it is set up in YAML', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  const slow = home.slow('config/entity_registry/get');
  await board.deleteItem(LEFT);
  await home.erase(LEFT);
  await slow.go();
  let says = await board.dialog();
  check('deleted somewhere else while the dialog was being made: said', /it isn't there any more/.test(says) && !/YAML/.test(says), says);
  await board.close();

  page.allowFail = [/config\/entity_registry\/get/];
  const bad = home.slow('config/entity_registry/get', 'Not now');
  await board.deleteItem(START);
  await bad.go();
  says = await board.dialog();
  check('one that couldn\'t be read is neither gone nor in YAML: said, to try again', /couldn't be read \(Not now\)/.test(says) && !/YAML|isn't there/.test(says) && !!(await home.stored(START)), says);
});

test('An item made again without all of its settings says so, and its copy stays kept', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.deleteItem(LEFT); await board.yes(); await board.deploy();
  page.allowFail = [/kept_restore/];
  await home.refuse('change entity', 1);
  await board.undo();
  check('it is back, what isn\'t is said, and the copy is still there', !!(await home.stored(LEFT)) && /not all of its settings were put back/.test((await board.said()) || '') && (await home.kept()).some((k) => k.entity_id === LEFT), [await board.said(), await home.labels(LEFT)]);
});

test('Edited since a function\'s delete was looked over: that one stays, and it is said', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.deleteFunction();
  await home.store(LEFT, { ...(await home.stored(LEFT)), description: 'edited meanwhile' });
  await board.yes();
  const now = await home.picture();
  check('an item edited since the function\'s dialog is left, and said', !!now.entities[LEFT] && !now.entities[START], Object.keys(now.entities));
});

const TWO = (more = {}) => garage({
  automations: { ask: { alias: 'Ask the garage', triggers: [{ trigger: 'time', at: '09:00:00' }], actions: [{ action: 'script.close_garage' }] }, both: { alias: 'Shared one', triggers: [], actions: [] }, held: { alias: 'Held by a group', triggers: [], actions: [] } },
  yaml: ['group:', '  upkeep:', '    name: Upkeep rules', '    entities: [automation.held_by_a_group]'],
  garage: ['automation.shared_one', 'automation.held_by_a_group'],
  functions: { House: ['automation.shared_one', 'automation.ask_the_garage'] }, ...more,
});

test('Deleting a function with its items never deletes what something else has; Undo brings all of it back', async ({ start }) => {
  const { home, board } = await start(TWO());
  await board.open('Garage');
  // (named otherwise since it was made: its label, made again by Undo, gets another id)
  await board.renameFunction('Car port');
  const was = await home.picture();
  const says = await board.deleteFunction();
  const rows = await board.rows(), row = (n) => rows.find((r) => r.name === n) || {};
  check('it says what is shared is never deleted, and that a snapshot of now is taken first', /What's shared is never deleted/.test(says) && /snapshot/i.test(says), says);
  check('one also in another function stays, saying which', row('Shared one').off && /also in House/.test(row('Shared one').says), rows);
  check('a script something outside runs stays, saying what', row('Close garage').off && /used outside this function by Ask the garage/.test(row('Close garage').says), rows);
  check('one a group holds stays', row('Held by a group').off && /Upkeep rules/.test(row('Held by a group').says), rows);
  check('one nothing else has is ticked to go', row('Garage: left open').on, rows);
  await board.yes();
  const gone = await home.picture();
  check('its own are deleted, the shared stay where else they are, and the function is gone', !gone.entities[LEFT] && !gone.entities[START] && !!gone.entities[CLOSE] && same(gone.entities['automation.shared_one'].labels, ['House']) && same(gone.functions, ['House']) && !gone.labels.some((l) => l.startsWith('Car port')), gone.functions);
  check('each copy kept says it went with its function', (await home.kept()).length > 3 && (await home.kept()).every((k) => k.cause === 'function'), (await home.kept()).map((k) => k.cause));
  check('... and the message says when the snapshot was taken', /snapshot/i.test((await board.said()) || ''), await board.said());
  await board.undo();
  const back = await home.picture();
  check('Undo: everything as it was', same(back, was), diff(was, back));
  await board.redo();
  const again = await home.picture();
  check('Redo with nothing changed doesn\'t ask, and deletes the same again', !/changed since|somewhere else/.test((await board.said()) || '') && same(again, gone), diff(gone, again));
});

test('Undo of a deleted function that Home Assistant refuses in part puts the rest back, and Undo again finishes', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  const label = home.labelOf.Garage, set = async (l, name) => { await home.conn.ask({ type: 'functions_board/set_checks', label: l, checks: [CHECK(name)], client: 'another' }); await home.settled(); };
  await set(label, 'Original');
  await board.deleteFunction(); await board.tick('Garage: left open'); await board.yes();
  check('only what was ticked went with it', !(await home.entity(LEFT)) && !!(await home.entity(START)) && !(await home.functions()).length);
  page.allowFail = [/kept_restore/, /automation/];
  await home.refuse('store automation', 1);
  await board.undo();
  check('the function is back, the item not, said, and still the step to undo', same(await home.functions(), ['Garage']) && !(await home.entity(LEFT)) && !/^Undone/.test((await board.said()) || '') && /Delete Garage/.test((await board.steps()).undo || ''), [await board.said(), await board.steps()]);
  // a check changed on another board between the two
  await set(await home.label('Garage'), 'Second editor');
  await board.undo();
  const now = await home.picture();
  check('Undo again puts the item back, and leaves what another board changed meanwhile', !!now.configs[LEFT] && now.checks.Garage[0].name === 'Second editor' && now.labels.filter((l) => l.startsWith('Garage|')).length === 1, now.checks);
  await board.redo();
  check('Redo sees that change: it asks', /changed since|somewhere else/.test((await board.said()) || '') && !!(await home.entity(LEFT)), await board.said());
});

test('The label can\'t be deleted after the items were: said, and what was deleted can be undone', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  const was = await home.picture();
  page.allowFail = [/label_registry\/delete/];
  await home.refuse('delete label', 1);
  await board.deleteFunction(); await board.yes();
  check('the function stays, and the message says its items were deleted', same(await home.functions(), ['Garage']) && !(await home.entity(LEFT)) && /deleted, but the function itself could not be/.test((await board.said()) || ''), await board.said());
  await board.undo();
  const now = await home.picture();
  check('Undo puts them back', same(now, was), diff(was, now));
  await board.redo();
  page.allowFail.push(/kept_restore/);
  await home.refuse('change entity', 1);
  await board.undo();
  check('... and says what of an item didn\'t come back', /not all of its settings were put back/.test((await board.said()) || ''), await board.said());
});

test('Part of a function deleted: what something you keep uses stays too', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.deleteFunction(); await board.tick('Garage auto close');
  await board.yes();
  const row = (await board.rows()).find((r) => r.name === 'Garage auto close') || {};
  check('an automation you keep uses the helper: shown again with it kept, nothing deleted', /Looked at again/.test((await board.dialog()) || '') && row.off && /Garage: left open/.test(row.says) && !!(await home.helper('input_boolean.garage_auto_close')), [await board.dialog(), row]);
  await board.cancel();
  await board.deleteFunction(); await board.tick('Garage auto close', 'Garage: left open');
  page.allowFail = [/item_delete/, /label_registry\/delete/];
  await home.refuse('delete automation', 1);
  await board.yes();
  check('both ticked and the automation refused: the helper it uses stays as well', !!(await home.stored(LEFT)) && !!(await home.helper('input_boolean.garage_auto_close')), await board.said());
});

test('A function with parked pieces deleted: they stay in Home Assistant, and are parked again on Undo', async ({ start }) => {
  const AUTO = 'automation.extra_automation';
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } } }));
  await board.open('Garage');
  await board.saveAs('Winter');
  await home.edit(AUTO, { labels: [home.labelOf.Garage] });
  await board.makeActive('Winter');
  const says = await board.deleteFunction({ items: false });
  check('the dialog says what is parked for it, and that it stays', /1 piece is parked for this function: Extra automation/.test(says) && /isn't deleted/.test(says), says);
  await board.yes();
  check('it stays, in no function, still off, and the parking label is gone', same(await home.labels(AUTO), []) && !home.isOn(AUTO) && !(await home.label('Garage (parked)')) && !(await home.functions()).length, await home.labels(AUTO));
  check('no function left: nothing stays open beside the first screen', !(await board.panelOpen()));
  await board.undo();
  check('Undo: the function back, and it parked again', same(await home.labels(AUTO), ['Garage (parked)']) && same(await home.functions(), ['Garage']), await home.labels(AUTO));
});

test('What a deleted version alone had goes by who it is, looked at again when Delete is pressed', async ({ start }) => {
  const K = 'automation.only_here', MOVED = K + '_moved';
  const { home, page, board } = await start(garage({ automations: { only: { alias: 'Only here', triggers: [], actions: [] } }, garage: [K] }));
  const inIt = (id, yes) => home.edit(id, { labels: yes ? [home.labelOf.Garage] : [] });
  await board.open('Garage');
  await board.saveAs('With it');
  await inIt(K, false);
  await home.edit(K, { new_entity_id: MOVED });
  await home.store(K, { alias: 'Only here', triggers: [], actions: [] });   // (another, with its old entity id)
  const offered = await board.askDeleteVersion('With it');
  check('offered: the one it saved, where it is now, and not the one with its old entity id', offered.length === 1 && offered[0].says.includes(MOVED), offered);
  await board.tick('Only here');
  const t = Date.now() / 1000;
  await inIt(MOVED, true);   // (in the function again before Delete is pressed)
  await board.yesVersion();
  // (or the one of opening the board, when that was taken since the last change)
  check('a snapshot of now was taken before the version went', (await home.snapshots()).some((s) => s.cause === 'version.delete' || s.at >= t), await home.snapshots());
  check('in a function by then: left and said, the version deleted', !!(await home.stored(MOVED)) && /Left in Home Assistant.*Only here/.test((await board.said()) || '') && !(await home.versions('Garage')).length, await board.said());

  await board.saveAs('Again');
  await inIt(MOVED, false);
  // an automation turned off in Home Assistant's settings still names it
  await home.store('automation.dormant', { alias: 'Dormant', triggers: [], actions: [{ action: 'automation.turn_on', target: { entity_id: MOVED } }] });
  await home.edit('automation.dormant', { disabled_by: 'user' });
  check('used by an automation that is turned off in the registry: not offered', (await board.askDeleteVersion('Again')).length === 0, await board.dialog());
  await board.cancel();
  await home.edit('automation.dormant', { disabled_by: null });
  await home.store('automation.dormant', { alias: 'Dormant', triggers: [], actions: [] });
  // a version of something the board doesn't list has it too
  const shelf = (await home.conn.ask({ type: 'config/label_registry/create', name: 'Shelf' })).label_id;
  await home.edit(MOVED, { labels: [shelf] });
  await home.conn.ask({ type: 'functions_board/version_save', label: shelf, name: 'On the shelf' });
  await home.edit(MOVED, { labels: [] });
  check('in a version of what the board doesn\'t list: not offered', (await board.askDeleteVersion('Again')).length === 0, await board.dialog());
  await board.cancel();
  await home.conn.ask({ type: 'functions_board/version_delete', label: shelf });
  // what uses it can't all be read
  page.allowFail = [/automation\/config/];
  home.faults = [{ how: 'refuse', on: (kind, m) => kind === 'ws' && m.type === 'automation/config' && m.entity_id === START }];
  await home.store(START, { ...(await home.stored(START)), description: 'so it is read again' });
  const none = await board.askDeleteVersion('Again'), said = await board.dialog();
  check('not everything that could use it could be read: nothing offered, saying so', !none.length && /Not everything that could use/.test(said), said);
});
test.afterAll(done);
