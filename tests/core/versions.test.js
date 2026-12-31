// Versions of a function: saving, making one active, what a version doesn't have. On a real core (the test system's trial).
const { test, suite } = require('./fixtures');
const { garage, same } = require('./home');
const { check, done } = suite('core-versions');
const LEFT = 'automation.garage_left_open', START = 'automation.garage_start_open_timer', STOP = 'automation.garage_closed_stop_timer';
const names = (l) => l.map((v) => v.name + (v.active ? '*' : '')).join(', ');
const alias = async (home, id, a, more) => home.store(id, { ...(await home.stored(id)), alias: a, ...more });

test('Save as a new version, Save over and Make active: a version is written over only by Save over', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Good');
  await alias(home, LEFT, 'Garage: left open (broken)', { actions: [] });
  let l = await board.versions();
  check('a change made in Home Assistant shows in the open list: Running now first, over Good, and what it is from', names(l) === 'Running now, Good' && /Good/.test(l[0].note) && l[0].can.includes('Save over…'), l);
  await board.saveAs('Throwaway');
  l = await board.versions();
  check('Save as a new version makes one, first and active, with no Make active on it', names(l) === 'Throwaway*, Good' && l[0].can.includes('Save as a new version') && l[0].off.includes('Save over…') && !l[0].can.includes('Make active…') && l[1].can.includes('Make active…'), l);

  await board.layoutMenu('Top to bottom');
  l = await board.versions();
  check('only the layout changed: said so, and Save over is there', names(l) === 'Running now, Throwaway, Good' && /but for the layout/.test(l[0].note) && l[0].can.includes('Save over…'), l);
  const asks = await board.save();
  l = await board.versions();
  check('Save over asks, naming what it replaces and offering a new version instead', /Save over "Throwaway"\?/.test(asks) && /Save as a new version/.test(asks), asks);
  const id = async (n) => (await home.versions('Garage')).find((v) => v.name === n).id;
  const kept = async (n) => (await home.version('Garage', await id(n))).snapshot;
  check('... and puts the layout in it: active again', names(l) === 'Throwaway*, Good' && (await kept('Throwaway')).layout.dir === 'down', l);

  // a place kept for a box that is gone (another board's save) is no change
  const at = await home.conn.ask({ type: 'functions_board/get' }), label = home.labelOf.Garage, layout = at.data.layouts[label];
  await home.conn.ask({ type: 'functions_board/set_layout', label, layout: { ...layout, nodes: { ...layout.nodes, 'automation.gone_long_ago': { x: 5, y: 5 } } }, rev: at.revs[label], client: 'another' });
  await home.settled();
  l = await board.versions();
  check('a place left over from a box that is gone isn\'t a change', names(l) === 'Throwaway*, Good', l);

  const said = await board.review('Good');
  check('making Good active says how to go back, by the version that is what\'s there', /To go back afterwards, press Undo in the message that says it is done, or make "Throwaway" active: it is what's there now\./.test(said) && !/snapshot/i.test(said), said);
  await board.go();
  l = await board.versions();
  check('Good is active and in Home Assistant; the throwaway is as it was saved', names(l) === 'Good*, Throwaway' && (await home.stored(LEFT)).alias === 'Garage: left open' && (await kept('Throwaway')).items[LEFT].cfg.alias === 'Garage: left open (broken)', l);

  await alias(home, LEFT, 'Garage: left open (unsaved)');
  const saves = await board.review('Throwaway');
  check('with something changed since it says that is saved first, and how to go back to it', /To go back afterwards, press Undo in the message that says it is done, or make "Auto-save 1" active: what's there now is saved as that first\./.test(saves), saves);
  await board.go();
  l = await board.versions();
  check('... and they are', names(l).startsWith('Throwaway*') && (await kept('Auto-save 1, before "Throwaway"')).items[LEFT].cfg.alias === 'Garage: left open (unsaved)', l);
});

test('The version it was made from deleted: Save over goes over the newest version', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Old');
  await alias(home, LEFT, 'Garage: left open (tried)');
  await board.saveAs('Tried');
  await board.deleteVersion('Tried');   // (the one it was made from: gone)
  await alias(home, LEFT, 'Garage: left open (rewired)');
  const l = await board.versions();
  check('Running now is no version, with Save over for Old', names(l) === 'Running now, Old' && l[0].can.includes('Save over…') && /Old/.test(l[0].note), l);
});

test('A name is one version\'s: a save or a rename to one that is taken is refused where it was typed', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Winter'); await board.saveAs('Summer');
  page.allowFail = [/^functions_board\/version_(save|edit)$/];
  const no = await board.saveAs('  winter ');
  check('saved under a name it has, in other capitals: refused, saying why', /named "winter" already/.test(no || ''), no);
  check('... and another name typed there is saved', (await board.saveAs('Spring')) === null && (await home.versions('Garage')).map((v) => v.name).sort().join() === 'Spring,Summer,Winter');
  const re = await board.rename('Summer', 'WINTER');
  check('renamed to one that is taken: refused, and nothing renamed', /already/.test(re || '') && (await home.versions('Garage')).map((v) => v.name).sort().join() === 'Spring,Summer,Winter', re);
});

test('What only a deleted version had is offered for deleting too, unticked, and Undo brings it back', async ({ start }) => {
  const KEY = 'script.only_in_a_version';
  const { home, board } = await start(garage({ scripts: { only_in_a_version: { alias: 'Only in a version', sequence: [{ delay: 1 }] } }, garage: [KEY] }));
  const inIt = (on) => home.edit(KEY, { labels: on ? [home.labelOf.Garage] : [] });
  await board.open('Garage');
  await board.saveAs('With it');
  await inIt(false);
  let offers = await board.deleteVersion('With it');
  check('it lists the script no function has, unticked, and not what a function still has', offers.length === 1 && /Only in a version/.test(offers[0].says) && !offers[0].on, offers);
  check('... left unticked, it stays', !!(await home.stored(KEY)) && !(await home.versions('Garage')).length);
  await inIt(true); await board.saveAs('With it again'); await inIt(false);
  await board.deleteVersion('With it again', ['Only in a version']);
  check('... ticked, it goes with the version', !(await home.stored(KEY)) && !(await home.versions('Garage')).length);
  await board.undo();
  check('... and Undo puts it back', ((await home.stored(KEY)) || {}).alias === 'Only in a version', await home.stored(KEY));
  await board.saveAs('Plain');
  offers = await board.deleteVersion('Plain');
  check('a version whose pieces a function has offers nothing more', !offers.length, offers);
});

test('What a version doesn\'t have is parked, and can be put back or deleted from Problems', async ({ start }) => {
  const AUTO = 'automation.extra_automation', SCRIPT = 'script.extra';
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } }, scripts: { extra: { alias: 'Extra script', sequence: [] } } }));
  await board.open('Garage');
  await board.saveAs('Winter');
  for (const id of [AUTO, SCRIPT]) await home.edit(id, { labels: [home.labelOf.Garage] });
  // (in a window with less room than the dialog takes: the list isn't what gives way)
  await board.window(1280, 420);
  await board.review('Winter');
  check('each piece it doesn\'t have is there to choose for, in sight', (await board.listHeight()) >= 60, await board.listHeight());
  await board.window(1440, 900);
  await board.go();
  const labels = async () => [await home.labels(AUTO), await home.labels(SCRIPT)].join(' | ');
  check('nothing chosen: both are parked, the automation off, and off the board', (await labels()) === 'Garage (parked) | Garage (parked)' && !home.isOn(AUTO) && !(await board.boxes()).some((x) => x === AUTO || x === SCRIPT), await labels());
  await board.problems();
  let l = await board.parked();
  check('Problems lists both, with the version that has them', l.length === 2 && l.every((r) => /In: Auto-save 1, before "Winter"/.test(r.says) && !r.marked), l);
  await home.act('automation', 'turn_on', AUTO);
  l = await board.parked();
  check('one turned on while parked is marked, the list following by itself', l.find((r) => r.name === 'Extra automation').marked && !l.find((r) => r.name === 'Extra script').marked, l);

  await board.putBack('Extra automation');
  l = await board.parked();
  check('Put it back: in the function again, and off the list', (await labels()) === 'Garage | Garage (parked)' && /Extra automation is back in Garage/.test((await board.said()) || '') && l.length === 1, [await labels(), await board.said(), l]);

  // Home Assistant makes the version active again (an automation would), and another board puts it back: the open list follows
  await home.act('functions_board', 'make_version_active', null, { function: 'Garage', version: 'Winter', not_in_version: 'park' });
  check('parked again by Home Assistant: on the open list', ((await board.parked()) || []).length === 2 && !home.isOn(AUTO), await board.parked());
  await home.conn.ask({ type: 'functions_board/parked_back', label: home.labelOf.Garage, entity_id: AUTO, client: 'another' });
  await home.settled();
  check('... and put back by another board: off it', ((await board.parked()) || []).length === 1 && (await labels()) === 'Garage | Garage (parked)', await board.parked());

  const asks = await board.askDelete('Extra script');
  check('Delete asks in the row first, saying a copy is kept', /A copy is kept/.test(asks) && !!(await home.stored(SCRIPT)), asks);
  const slow = home.slow('functions_board/kept');
  await board.yesDelete('Extra script');
  check('deleted, and nothing said while its Undo couldn\'t act yet', !(await home.stored(SCRIPT)) && !/was deleted/.test((await board.said()) || ''), await board.said());
  await slow.go();
  check('... then said, and the section goes with nothing left in it', /Extra script was deleted\. A copy is kept/.test((await board.said()) || '') && (await board.parked()) === null, await board.said());
  await board.press('Undo');
  check('its Undo makes it again, parked as it was', ((await home.stored(SCRIPT)) || {}).alias === 'Extra script' && (await labels()) === 'Garage | Garage (parked)', await labels());
});
test('A version\'s tab and its sandbox have the automations on and off as it was saved', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await home.act('automation', 'turn_off', START);
  await board.saveAs('Winter');
  let [v] = await board.versions();
  check('with nothing changed Save is off, saying why', v.off.includes('Save over…') && /nothing has changed/i.test(await board.whyOff('Save over…')), v);
  check('what is used less is under one menu', same(await board.menuOf('Winter'), ['Rename or describe', 'Download for debugging', 'Delete this version']), await board.menuOf('Winter'));
  const reads = () => home.asks(/versions$|version_get/), n = reads();
  await home.act('automation', 'turn_off', STOP); await home.act('automation', 'turn_on', STOP);
  await home.act('automation', 'turn_on', START);
  check('the open list follows a switch, with no version read again', reads() === n, reads() - n);
  [v] = await board.versions();
  check('only on and off differing is said, and Save can keep it', v.active && /are on differs/.test((await board.onOffNote()) || '') && v.can.includes('Save over…'), [v, await board.onOffNote()]);
  await board.showOnBoard('Winter');
  check('its tab shows the automation off, though it is on now', /^Off/.test(await board.stateOf(START)) && home.isOn(START), await board.stateOf(START));
  const notes = await board.sandbox();
  check('its sandbox starts with it off, and says so', /This version has 1 automation off/.test(notes) && /^Off/.test(await board.stateOf(START)), [notes, await board.stateOf(START)]);
});

// (0.39.0b10: "The saved checks come back too." was all it said, and those saved since the version went)
test('Make active says which saved checks come back, which change and which go, by name, and what becomes of the rules', async ({ start }) => {
  const { home, board } = await start(garage()), DOOR = 'cover.garage_door';
  const ck = (id, name, state = 'closed') => ({ id, name, at: 0, items: [], steps: [{ op: 'next' }], answers: [], start: { [DOOR]: { state: 'closed', attributes: {} } }, expect: [{ k: 'state', id: DOOR, state }] }), ids = async () => (await home.checks('Garage')).map((c) => c.id).sort().join();
  await home.saveCheck('Garage', ck('c1', 'Closes')); await home.saveCheck('Garage', ck('c2', 'Opens'));
  await board.open('Garage'); await board.saveAs('Winter');
  await home.dropCheck('Garage', 'c2'); await home.saveCheck('Garage', ck('c1', 'Closes', 'open')); await home.saveCheck('Garage', ck('c3', 'Added since'));
  await home.saveCheck('Garage', { ...ck('fn-rules', 'Rules'), start: {}, expect: [{ k: 'atmost', id: DOOR, is: 'open', secs: 300 }] });
  await alias(home, LEFT, 'Garage: left open, changed');
  const says = await board.review('Winter');
  check('each by name, and the rules', [/1 saved check comes back: Opens/, /1 saved check is put back as the version has it: Closes/, /1 saved check goes, as the version doesn't have it: Added since/, /The function's rules go: the version has none\./].every((re) => re.test(says)), says);
  await board.go();
  check('... and that is what is done', (await ids()) === 'c1,c2', await ids());
  await board.press('Undo'); await board.go();
  check('its Undo gives back what was there', (await ids()) === 'c1,c3,fn-rules', await ids());
});

test('A version\'s tab says whether it is what is there now, and follows a change', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Winter');
  await board.showOnBoard('Winter');
  let b = await board.banner();
  check('nothing changed since: it is active, and there is nothing to make active', /active, it's what's there now/.test(b.says) && !/Changed since/.test(b.says) && b.off.join() === 'Make active…' && b.can.includes('Try in sandbox'), b);
  await board.now();
  await home.store(LEFT, { ...(await home.stored(LEFT)), alias: 'Edited since' });
  b = await board.banner();
  check('changed somewhere else, with only the tab open: not active, what differs is counted, and it can be made active', /not active/.test(b.says) && /Changed since: 1/.test(b.says) && b.can.includes('Make active…') && !b.off.length, b);
  await home.store(LEFT, { ...(await home.stored(LEFT)), alias: 'Garage: left open' });
  b = await board.banner();
  check('changed back: active again', /active, it's what's there now/.test(b.says) && b.off.join() === 'Make active…', b);
});
test('Save over a version someone else saved over meanwhile is refused, and theirs stays', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Shared');
  await board.layoutMenu('Top to bottom');
  await board.askSave();
  const [v] = await home.versions('Garage');
  await home.conn.ask({ type: 'functions_board/version_overwrite', label: home.labelOf.Garage, version_id: v.id, desc: 'theirs', client: 'another' });
  page.allowFail = [/version_overwrite/];
  await board.yesSave();
  check('said where it was asked, and theirs is kept', /saved over/.test((await board.dialog()) || '') && (await home.versions('Garage'))[0].desc === 'theirs', [await board.dialog(), await home.versions('Garage')]);
});

test('Made active: planned again when something changed since the review; done in part is a list with the way back', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Winter');
  await alias(home, LEFT, 'Garage: left open (edited)');
  const says = await board.review('Winter');
  check('the review names what gets its saved config back', /Garage: left open/.test(says), says);
  await alias(home, STOP, 'Garage: closed (edited too)');
  await board.go();
  const again = await board.dialog();
  check('changed since: a new review, saying so, and nothing written or saved', /drawn up again/.test(again || '') && /2 get their saved configs or settings back/.test(again) && (await home.stored(LEFT)).alias === 'Garage: left open (edited)' && (await home.versions('Garage')).length === 1, again);
  page.allowFail = [/version_apply/];
  await home.refuse('store automation', 1);
  await board.go();
  const r = await board.result(), lead = await board.dialog();
  check('done in part: what wasn\'t and why, what was, and the way back by name', !!r && r.not.length === 1 && /Not now/.test(r.not[0]) && r.done.length >= 1 && /To go back, make "Auto-save 1, before "Winter"" active/.test(lead), r || lead);
  const l = await board.listed();
  check('... and the version isn\'t called active', !l.find((v) => v.name === 'Winter').active, l);
  const left = /left open/i.test(r.not[0]) ? LEFT : STOP;
  await home.fine('store automation');
  await alias(home, left, left === LEFT ? 'Garage: left open' : 'Garage: closed, stop timer');
  const c = await board.checkAgain();
  check('put right by hand, Check again finds it done', !c.not && c.done.length === 2, c);
  await board.close();
  await board.press('Undo');
  check('Undo opens the review of the automatic save', /Make "Auto-save 1, before "Winter"" active/.test((await board.dialog()) || ''), await board.dialog());
});

test('Made active by Home Assistant while the board is open: it reads again, and says so', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.saveAs('Winter');
  await alias(home, LEFT, 'Garage: left open (edited)');
  await board.versions();
  await home.act('functions_board', 'make_version_active', null, { function: 'Garage', version: 'Winter' });
  check('said, and the open list has it active', /made active somewhere else/.test((await board.said()) || '') && names(await board.versions()).startsWith('Winter*'), [await board.said(), await board.versions()]);
  check('... and the box has its name again', /Garage: left open(?! \(edited)/.test(await board.nameOf(LEFT)), await board.nameOf(LEFT));
});

test('What is done with a piece the version doesn\'t have is the function\'s own setting, picked first in the review', async ({ start }) => {
  const EXTRA = 'automation.extra_automation';
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } } }));
  await board.open('Garage');
  await board.saveAs('Winter');
  await board.extraIs('Take it out of the function');
  await home.edit(EXTRA, { labels: [home.labelOf.Garage] });
  await board.review('Winter');
  check('the review picks it first', /Take/.test(await board.extraChoice('Extra automation')), await board.extraChoice('Extra automation'));
  await board.go();
  check('... and it is only taken out: on, in no function, not parked', same(await home.labels(EXTRA), []) && home.isOn(EXTRA), await home.labels(EXTRA));
});

test('Each piece a version doesn\'t have gets what you choose for it, and what is set up in YAML can\'t be deleted', async ({ start }) => {
  const A = (n) => ({ alias: n, triggers: [], actions: [] }), id = (n) => 'automation.' + n.toLowerCase().replace(/ /g, '_');
  const { home, board } = await start(garage({ automations: { a: A('To park'), b: A('To take out'), c: A('To delete') }, yaml: ['script yaml:', '  by_hand:', '    alias: By hand', '    sequence: []'] }));
  await board.open('Garage');
  await board.saveAs('Winter');
  for (const x of [id('To park'), id('To take out'), id('To delete'), 'script.by_hand']) await home.edit(x, { labels: [home.labelOf.Garage] });
  await board.review('Winter');
  const all = ['To park', 'To take out', 'To delete'], c = Object.fromEntries(await Promise.all([...all, 'By hand'].map(async (n) => [n, await board.extraChoices(n)])));
  check('park, take out or delete for each, park picked first; never delete for what no copy brings back', all.every((n) => c[n].length === 3) && c['By hand'].length === 2 && !c['By hand'].some((x) => /delete/i.test(x)) && /park/i.test(await board.extraChoice('To park')), c);
  await board.pickExtra('To take out', /take|leave/i); await board.pickExtra('To delete', /delete/i);
  await board.go();
  check('parked: off, under the parking label; taken out: on, with no label; deleted: gone, a copy kept', same(await home.labels(id('To park')), ['Garage (parked)']) && !home.isOn(id('To park')) && same(await home.labels(id('To take out')), []) && home.isOn(id('To take out'))
    && !(await home.entity(id('To delete'))) && same((await home.kept()).map((k) => k.name), ['To delete']) && same(await home.labels('script.by_hand'), ['Garage (parked)']), [await home.labels(id('To park')), await home.kept()]);
  const said = (await board.said()) || '';
  check('... said, with when the snapshot of before was taken', /2 pieces it doesn't have were parked/.test(said) && /1 was deleted \(a copy is kept\)/.test(said) && /A snapshot from/.test(said), said);
});

test('Parked pieces and kept copies are on Home health, counted on Home, and their label is left alone on Labels', async ({ start }) => {
  const AUTO = 'automation.extra_automation', SCRIPT = 'script.extra';
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } }, scripts: { extra: { alias: 'Extra script', sequence: [] } } }));
  await board.open('Garage');
  await board.saveAs('Winter');
  for (const id of [AUTO, SCRIPT]) await home.edit(id, { labels: [home.labelOf.Garage] });
  await board.makeActive('Winter');
  await board.deleteVersion('Auto-save 1, before "Winter"');   // (no version has them now)
  await board.health('Parked and kept');
  let l = await board.pieces();
  check('each parked piece with whose it is and why it is marked', l.length === 2 && l.every((r) => r.marked && /Parked for Garage · No saved version has it/.test(r.says)), l);
  await board.piece('Extra script', 'Delete'); await board.piece('Extra script', 'Delete');
  l = await board.pieces();
  const kept = l.find((r) => r.name === 'Extra script') || { says: '' };
  check('deleted, its copy is there with why it was kept', l.length === 2 && /Garage · Deleted from parking/.test(kept.says) && /1 of 500 copies/.test(await board.words()), l);
  await board.piece('Extra script', 'Throw away');
  check('Throw away asks first', (await home.kept()).length === 1 && /can't be made again after that/.test((await board.pieces()).find((r) => r.name === 'Extra script').says), await board.pieces());
  await board.piece('Extra script', 'Throw away');
  check('... then the copy is gone', !(await home.kept()).length && /No copies are kept/.test(await board.words()), await board.words());
  await board.goTo('Home');
  await board.look(5);
  const words = await board.words();
  check('Home counts the parked piece to look at, and doesn\'t call it in no function yet', /1 parked piece to look at/.test(words) && !/Extra automation/.test(words), words);
  await board.goTo('Labels');
  const labels = await board.words();
  check('Labels says whose the parking label is', /Parked for Garage/.test(labels), labels);
});

test('A piece set up in YAML stays as it is, and can be moved out by way of a kept copy', async ({ start }) => {
  const Y = 'automation.by_hand', LINES = (mode) => ['automation manual:', '  - id: yaml1', '    alias: By hand', `    mode: ${mode}`, '    triggers: []', '    actions: []'];
  const spec = garage({ yaml: LINES('single'), garage: [Y] });
  const { home, page, board } = await start(spec);
  await board.open('Garage');
  const conf = (lines) => home.rewrite('configuration.yaml', spec.files['configuration.yaml'].replace(LINES('single').join('\n'), lines.join('\n')), 'automation');
  await board.askSaveAs();
  check('saving says what it can\'t change back', /Set up in YAML: By hand\. The board never edits YAML/.test((await board.dialog()) || ''), await board.dialog());
  await board.cancel();
  await board.saveAs('With the YAML one');
  await conf(LINES('queued'));
  const says = await board.review('With the YAML one');
  check('edited in the file since: the review says it stays as it is, and lists no change of it', /Set up in YAML and not as the version has it\. The board never edits YAML, so it stays as it is now: By hand/.test(says) && !/Run mode changed/.test(says), says);
  await board.moveOutOfYaml();
  check('with no copy kept there is nothing to make it from: that step waits', !(await board.canMakeFromCopy()), await board.dialog());
  await board.keepCopy();
  check('step one keeps a copy and changes nothing, and it can be made from that', (await home.kept()).length === 1 && home.isOn(Y) && (await board.canMakeFromCopy()), await board.dialog());
  // (out of the file and not made again yet, it isn't there to be read)
  page.allowFail = [/kept_restore/, /automation\/config/, /version_now/];
  await board.makeFromCopy();
  check('while it is still in the file it isn\'t made again', /still/i.test((await board.dialog()) || '') && !(await home.stored(Y)) && (await home.kept()).length === 1, await board.dialog());
  await conf([]);
  await board.makeFromCopy();
  const cfg = await home.stored(Y);
  check('once it is out, it is the same automation in Home Assistant\'s own storage, in the function, the copy let go', !!cfg && cfg.mode === 'queued' && same(await home.labels(Y), ['Garage']) && !(await home.kept()).length, [cfg, await home.labels(Y), await board.dialog()]);
  check('... and that is said', /is in Home Assistant's own storage now/.test((await board.dialog()) || ''), await board.dialog());
});
test.afterAll(done);
