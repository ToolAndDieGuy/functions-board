// What is saved with a function (its checks, its rules, how they came out) with a second board writing in between: nothing is written
// over what somebody else saved without asking, nothing is called saved that isn't, and every board says the same.
const { test, suite } = require('./fixtures');
const { garage, home: plain, same, diff } = require('./home');
const { check, done } = suite('core-saved');
const LAMP = 'light.porch', AWAY = 'input_boolean.away', DOOR = 'cover.garage_door';
const HOME = (more = {}) => garage({ entities: { [LAMP]: { state: 'off', name: 'Porch lamp' } }, helpers: { [AWAY]: { name: 'Away' } }, ...more });
const st = (state) => ({ state, attributes: {} });
const START = { [DOOR]: st('closed'), 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': st('off') };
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

test('What a phone did the same of is still a step of Undo\'s: deleted here, taken back, deleted there, then Redo and Undo', async ({ start }) => {
  const { home, board } = await start(HOME());
  await home.saveCheck('Garage', CK('c1', 'Opens')); await home.saveCheck('Garage', CK('c2', 'Second'));
  await board.open('Garage'); await board.checks();
  await board.deleteCheck('Opens'); await board.undo();
  await home.dropCheck('Garage', 'c1');
  await board.redo();
  const gone = names(await home.checks('Garage'));
  await board.undo();
  check('0.39.0b16 a check a phone deleted before Redo could is back with Undo, in its place', gone === 'Second' && names(await home.checks('Garage')) === 'Opens,Second', [gone, names(await home.checks('Garage')), await board.said()]);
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

// (0.39.0b11, U01) a kitchen's morning: a blueprint's automation on an area, which calls a script of another function, turns a scene
// on, and goes by a helper worked out from a rule
const MORNING = () => {
  const h = plain({
    automations: { dawn: { alias: 'Dawn light', use_blueprint: { path: 'test/dawn.yaml', input: { bright: 40 } } } },
    scripts: { warm_up: { alias: 'Warm up', sequence: [{ action: 'input_boolean.turn_on', target: { entity_id: AWAY } }] } },
    scenes: [{ id: 'breakfast', name: 'Breakfast', entities: { 'light.table': { state: 'on', brightness: 90 } } }],
    helpers: { [AWAY]: { name: 'Away' } },
    entities: { 'sensor.lux': { state: '5', name: 'Lux' }, 'light.den': { state: 'off', name: 'Den' }, 'light.table': { state: 'off', name: 'Table' }, 'light.sink': { state: 'off', name: 'Sink' } },
    yaml: ['template:', '  - binary_sensor:', '      - name: Dark', '        unique_id: dark', '        state: "{{ states(\'sensor.lux\') | float(0) < 50 }}"', 'group:', '  lamps:', '    name: Lamps', '    entities: [light.den, light.table]'],
    functions: { Morning: ['automation.dawn_light'], Heating: ['script.warm_up'] },
  });
  h.files['blueprints/automation/test/dawn.yaml'] = JSON.stringify({
    blueprint: { name: 'Dawn', domain: 'automation', input: { bright: { name: 'How bright', default: 100 } } }, mode: 'single',
    triggers: [{ trigger: 'numeric_state', entity_id: 'sensor.lux', above: 10 }], conditions: [{ condition: 'state', entity_id: 'binary_sensor.dark', state: 'on' }],
    actions: [{ action: 'light.turn_on', target: { area_id: 'kitchen' }, data: { brightness: 'BRIGHT' } }, { action: 'script.warm_up' }, { action: 'scene.turn_on', target: { entity_id: 'scene.breakfast' } }],
  }).replace('"BRIGHT"', '!input bright');
  return h;
};
const LIT = (id, name, secs = 60) => CK(id, name, { start: { 'sensor.lux': st('5'), 'binary_sensor.dark': st('on'), 'light.den': st('off'), 'light.table': st('off'), 'light.sink': st('off'), [AWAY]: st('off') }, steps: [{ op: 'set', id: 'sensor.lux', state: '20' }, { op: 'advance', ms: secs * 1000 }], expect: [{ k: 'state', id: 'light.den', state: 'on' }] });
const kitchen = async (home) => { await home.conn.ask({ type: 'config/area_registry/create', name: 'Kitchen' }); await home.edit('light.den', { area_id: 'kitchen' }); };
const answer = async (home, id = 'c1') => ((await home.conn.ask({ type: 'functions_board/checks', label: home.labelOf.Morning })).results || {})[id] || null;

test('0.39.0b11 How a check came out is of just what its run was given, as Home Assistant has it', async ({ start }) => {
  const { home, board } = await start(MORNING());
  await kitchen(home);
  await home.saveCheck('Morning', LIT('c1', 'Den is lit'));
  await board.open('Morning');
  const one = (await board.checks())[0], a = await answer(home);
  check('it passes, and the integration, comparing for itself what the run was given (a blueprint\'s automation, a script of another function, a scene, a helper\'s rule, what an area holds), says it is of how things are', one.how === 'passes' && a && a.how === 'ok' && a.current === true, { one, a });
  // (with no board open: one that is runs its checks again by itself)
  await home.noBoards();
  const was = async () => (await answer(home)).current;
  // each of them changed on its own, away from the board, and put back
  const both = async (change, back) => { await change(); const other = await was(); await back(); return [other, await was()]; };
  const script = await home.stored('script.warm_up');
  const S = await both(() => home.store('script.warm_up', { ...script, sequence: [] }), () => home.store('script.warm_up', script));
  check('only the script it calls is changed: it is no answer any more; put back, it is one again', same(S, [false, true]), S);
  const scene = await home.stored('scene.breakfast');
  const C = await both(() => home.store('scene.breakfast', { ...scene, entities: { 'light.table': { state: 'off' } } }), () => home.store('scene.breakfast', scene));
  check('... only the scene', same(C, [false, true]), C);
  const A = await both(() => home.edit('light.sink', { area_id: 'kitchen' }), () => home.edit('light.sink', { area_id: null }));
  check('... only what the area holds', same(A, [false, true]), A);
  const conf = home.spec.files['configuration.yaml'];
  const R = await both(() => home.rewrite('configuration.yaml', conf.replace('< 50', '< 60'), 'template'), () => home.rewrite('configuration.yaml', conf, 'template'));
  check('... only the rule of the helper it goes by', same(R, [false, true]), R);
  const auto = await home.stored('automation.dawn_light');
  const I = await both(() => home.store('automation.dawn_light', { ...auto, use_blueprint: { ...auto.use_blueprint, input: { bright: 41 } } }), () => home.store('automation.dawn_light', auto));
  check('... only an input of its blueprint', same(I, [false, true]), I);
  await home.report('light.den', 'on'); await home.edit('light.den', { name: 'The den' });
  check('a state or a name is no part of it', (await was()) === true);
  await home.restart();
  check('Home Assistant started again: still an answer', (await was()) === true, await answer(home));
});

// found on a real Home Assistant: the integration looks at a change a moment after this page has run the checks again, and until then what
// it had seemed to count still, so nothing was told; every other device said "to run again" from then on
test('0.39.0b11 A configuration changed with a board open: how the check comes out then is kept for every board, each time', async ({ start }) => {
  const { home, board, another } = await start(MORNING());
  await kitchen(home);
  await home.saveCheck('Morning', LIT('c1', 'Den is lit'));
  await board.open('Morning');
  const auto = await home.stored('automation.dawn_light'), bright = (n) => home.store('automation.dawn_light', { ...auto, use_blueprint: { ...auto.use_blueprint, input: { bright: n } } }), got = [];
  check('it passes', (await board.checks())[0].how === 'passes', await board.checksShown());
  for (const n of [41, 42, 43]) { await bright(n); await home.later(15); const a = await answer(home); got.push(a && [a.how, a.current].join()); }
  check('changed three times in a row: the answer kept is of how things are, each time', same(got, ['ok,true', 'ok,true', 'ok,true']), got);
  // what an area holds is known to the integration alone: this page hears of it, and runs the check again
  await home.edit('light.sink', { area_id: 'kitchen' }); await home.later(15);
  check('... and when only what an area holds changed', same([(await answer(home)).how, (await answer(home)).current], ['ok', true]), await answer(home));
  // of a helper's other template Home Assistant says only that the helper went and came back: the check was run with the old one, for as
  // long as the page was open
  const conf = home.spec.files['configuration.yaml'], template = async (text) => { await home.rewrite('configuration.yaml', text, 'template'); await home.later(15); const a = await answer(home); return [a.how, a.current]; };
  const less = await template(conf.replace('< 50', '< 15')), back = await template(conf);
  check('... and when only a helper\'s template did: run again by the new one, by which it fails, and again with the old one put back', same([less, back], [['failed', true], ['ok', true]]), { less, back });
  const two = await another();
  check('... which a second board says, without the function having been opened there', /1 of 1 checks pass|1\/1/.test(await two.board.words()) || !/to run again/.test(await two.board.words()), await two.board.words());
});

// (0.39.0b12, an outside audit: B01, B02) a morning of two automations, and a check that names neither: it goes by what is in the function
const DAWN = 'automation.dawn_light', DEN = 'light.den';
const TWO = () => plain({
  automations: { extra: { alias: 'Extra', triggers: [{ trigger: 'time', at: '09:00:00' }], actions: [] }, dawn: { alias: 'Dawn light', triggers: [{ trigger: 'time', at: '05:30:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: DEN } }] } },
  entities: { [DEN]: { state: 'off', name: 'Den' } }, functions: { Morning: [DAWN, 'automation.extra'] },
});
const DAWNS = (id, items = []) => ({ id, name: 'Lit at dawn ' + id, at: Date.parse('2026-01-12T09:50:00Z'), items, answers: [], start: { [DEN]: st('off') }, steps: [{ op: 'advance', ms: 5400000 }], expect: [{ k: 'state', id: DEN, state: 'on' }] });

test('0.39.0b12 An automation that left the function is no part of its checks\' answers, and one held up from before says nothing', async ({ start }) => {
  const { home, board, another } = await start(TWO());
  await home.saveCheck('Morning', DAWNS('q1')); await home.saveCheck('Morning', DAWNS('q2', [DAWN]));
  await board.open('Morning'); await board.checks(); await home.settled();
  const first = await answer(home, 'q1'), old = JSON.parse(JSON.stringify(home.calls.filter((c) => c.type === 'functions_board/check_results' && c.msg.rows.some((r) => r.id === 'q1')).pop().msg));
  await home.noBoards();
  await home.edit(DAWN, { labels: [] });
  const moved = await answer(home, 'q1'), named = await answer(home, 'q2');
  check('both pass; the automation leaves the function, unchanged: what went by the function alone is no answer any more', first && first.current === true && first.how === 'ok' && moved.current !== true, { first, moved });
  check('... and a check that names it is still of the same two', named.current === true && named.how === 'ok', named);
  const two = await another();
  await two.board.open('Morning'); await two.board.checks(); await home.settled();
  const failed = await answer(home, 'q1');
  check('run again on what is left: it fails', failed.current === true && failed.how === 'failed', failed);
  await home.noBoards();
  const reply = await home.conn.ask(old), last = await answer(home, 'q1');
  check('the old pass, come only now, isn\'t taken: the failure stays', !(reply.took || []).includes('q1') && (reply.other || []).includes('q1') && last.current === true && last.how === 'failed', { reply, last });
});

test('0.39.0b12 An answer is of which automations are on, and of the home\'s time zone', async ({ start }) => {
  const { home, board, another } = await start(TWO());
  await home.saveCheck('Morning', DAWNS('q1')); await home.saveCheck('Morning', { ...DAWNS('q2'), start: { [DEN]: st('off'), [DAWN]: st('on') } });
  await board.open('Morning'); await board.checks(); await home.settled();
  const both = async () => { const x = await answer(home, 'q1'), y = await answer(home, 'q2'); return [x, y].map((r) => [r.how, r.current].join()).join(' '); };
  check('they pass', (await both()) === 'ok,true ok,true', await both());
  // seen on the page that is open, with nobody pressing anything
  await home.conn.ask({ type: 'call_service', domain: 'automation', service: 'turn_off', service_data: { entity_id: DAWN } }); await home.later(15);
  check('turned off with a board open: run again as it is; one that says it was on is as it was', (await both()) === 'failed,true ok,true', await both());
  await home.conn.ask({ type: 'call_service', domain: 'automation', service: 'turn_on', service_data: { entity_id: DAWN } }); await home.later(15);
  check('... and on again', (await both()) === 'ok,true ok,true', await both());
  await home.noBoards();
  await home.conn.ask({ type: 'call_service', domain: 'automation', service: 'turn_off', service_data: { entity_id: DAWN } });
  const off = await both();
  await home.conn.ask({ type: 'call_service', domain: 'automation', service: 'turn_on', service_data: { entity_id: DAWN } });
  check('turned off with no board open: no answer, and one again once it is on', off === 'ok,false ok,true' && (await both()) === 'ok,true ok,true', { off, on: await both() });
  await home.conn.ask({ type: 'config/core/update', time_zone: 'UTC' });
  const zone = await both();
  check('another time zone: 05:30 is another moment, for both', zone === 'ok,false ok,false', zone);
  // (pages opened from here on have the home's configuration as it is now, as Home Assistant hands it to its own)
  home.config = await home.conn.ask({ type: 'get_config' });
  const two = await another();
  await two.board.open('Morning'); await two.board.checks(); await home.settled();
  check('... and run again they say so', (await both()) === 'failed,true failed,true', await both());
});

test('0.39.0b13 The time zone changed with a board open: a template that asks for the time is asked again', async ({ start }) => {
  const TEN_TO = Date.parse('2026-01-12T09:50:00Z');
  const MOTION = 'binary_sensor.den', EARLY = { alias: 'Early', triggers: [{ trigger: 'state', entity_id: MOTION, to: 'on' }], conditions: ['{{ now().hour == 4 }}'], actions: [{ action: 'light.turn_on', target: { entity_id: DEN } }] };
  const { home, board, another } = await start(plain({ automations: { early: EARLY }, entities: { [DEN]: { state: 'off', name: 'Den' }, [MOTION]: { state: 'off', name: 'Den motion' } }, functions: { Morning: ['automation.early'] } }));
  const lit = { id: 'z1', name: 'Lit at four', answers: [], expect: [{ k: 'state', id: DEN, state: 'on' }], at: TEN_TO, items: ['automation.early'], start: { [DEN]: st('off'), [MOTION]: st('off') }, steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'advance', ms: 1000 }] };
  await home.saveCheck('Morning', lit);
  await board.open('Morning');
  const how = async () => { const r = await answer(home, 'z1'); return [r.how, r.current].join(); };
  await board.checks(); await home.settled();
  check('ten to five in the morning in New York: it runs', (await how()) === 'ok,true', await how());
  const zone = async (tz) => { await home.zone(tz); await home.later(15); return how(); };
  const utc = await zone('UTC'), shown = await board.checksShown();
  check('ten to ten where it is UTC now: run again on the page that was open, it doesn\'t', utc === 'failed,true' && shown[0].how === 'fails', { utc, shown });
  check('... and back again, it does', (await zone('America/New_York')) === 'ok,true', await how());
  await zone('UTC');
  const two = await another();
  await two.board.open('Morning');
  check('another board says the same', (await two.board.checks())[0].how === 'fails', await two.board.checksShown());
});

test('0.39.0b11 An answer that comes after the configuration changed is none, and one there is by then stays', async ({ start }) => {
  const { home, board, another } = await start(MORNING());
  await kitchen(home);
  await home.saveCheck('Morning', LIT('c1', 'Den is lit'));
  await board.open('Morning');
  // the answer is worked out, and held up on its way
  const slow = home.slow('functions_board/check_results');
  check('this board has it: it passes', (await board.checks())[0].how === 'passes', await board.checksShown());
  await board.now();
  const auto = await home.stored('automation.dawn_light');
  await home.store('automation.dawn_light', { alias: 'Dawn light', triggers: [{ trigger: 'time', at: '10:30:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.den' } }] });
  await slow.go();
  // (the board looks again by itself, the configuration being another: what it says of that one is an answer)
  const late = await answer(home);
  check('changed meanwhile: "Passes" isn\'t kept as how the check stands', !late || late.how === 'failed', late);
  // a second board runs it on what there is now; then the first one's old answer again
  const two = await another();
  await two.board.open('Morning');
  const there = (await two.board.checks())[0].how, kept = await answer(home);
  check('a second board runs it on what there is now: it fails, which is kept', there === 'fails' && kept.how === 'failed' && kept.current === true, { there, kept });
  const three = await another();
  // (this core keeps no logbook: History says so)
  three.page.allowFail = [/logbook\//];
  await three.board.open('Morning');
  check('... on the Checks tab, too, where the page is loaded anew', (await three.board.checks())[0].how === 'fails', await three.board.checksShown());
  // (a look at the function's History, and back; then Home)
  await three.board.lens('History');
  check('... after a look at History and back', (await three.board.checks())[0].how === 'fails' && (await answer(home)).current === true, await three.board.checksShown());
  await three.board.goTo('Home');
  const said = await three.board.words();
  check('... and on Home', /Its check failed/.test(said || ''), said);
  await home.store('automation.dawn_light', auto);
  const last = await answer(home);
  check('put back: what is kept from before that is no answer now (looked at again since, it passes)', last.current === false || last.how === 'ok', last);
});

// (0.39.0b16, an outside audit, A) a board that never hears of a change (the event is lost on its way) showed "Passes, run just now" for as long as
// it was open, beside the failure every other board had: what came of a check there was shown whatever the integration kept of it
test('0.39.0b16 What a board shows of its own run goes by what the integration keeps: a change it never heard of, and another board\'s run', async ({ start }) => {
  const { home, board, another } = await start(MORNING());
  await kitchen(home);
  await home.saveCheck('Morning', LIT('c1', 'Den is lit'));
  await board.open('Morning');
  const first = (await board.checks())[0];
  // (from here on this page hears of no change to a configuration)
  await board.deaf();
  const was = await home.stored('automation.dawn_light');
  await home.store('automation.dawn_light', { alias: 'Dawn light', triggers: [{ trigger: 'time', at: '10:30:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.den' } }] });
  const two = await another();
  await two.board.open('Morning');
  const there = (await two.board.checks())[0].how, here = await board.checkShows('fails');
  check('0.39.0b16 a board that missed the change shows what another board found on what there is now, not its own "passes"', first.how === 'passes' && there === 'fails' && !!here && here.how === 'fails', { first, there, shown: await board.checksShown() });
  // ... and the other way: put back, the other board finds that it passes, and this one says so
  await home.store('automation.dawn_light', was);
  const back = await board.checkShows('passes'), kept = await answer(home);
  check('0.39.0b16 ... and put back, "passes" again, on both', !!back && back.how === 'passes' && !!kept && kept.how === 'ok' && kept.current === true && typeof kept.run === 'string' && (await two.board.checksShown())[0].how === 'passes', { shown: await board.checksShown(), kept });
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
  const from = await board.recordsFrom();
  check('0.39.0b11 it says what it starts from: what it had as first recorded, and what is new as the home is now', /4 states as they were first recorded, not as they are today\./.test(from || '') && /New, as your home is now: .*Porch lamp: off/.test(from) && /Away: off/.test(from) && !/New.*Garage door/.test(from), from);
  check('saved over itself', (await board.saveCheck()) === null && names((await home.checks('Garage')).filter((c) => c.id !== 'fn-rules')) === 'Opens', await board.dialogSays());
  const kept = (await home.checks('Garage')).find((c) => c.id === 'c1');
  check('what the rule names is captured, and what it had from the first recording is as it was', !!kept.start[LAMP] && !!kept.start[AWAY] && same([kept.start['sensor.no_longer_here'].state, kept.start['sensor.no_longer_here'].attributes], ['21', { unit: 'C' }]) && kept.start[DOOR].state === 'closed', Object.keys(kept.start));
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
