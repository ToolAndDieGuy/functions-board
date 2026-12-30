// On and off after Home Assistant starts (0.38.2): what a version or the board set last, and nobody switched since, is so
// again. Home Assistant stopped for real and started on the same folder; with { cut: true } the power went, so its own
// record of what was on is an old one.
const { test, suite } = require('./fixtures');
const { garage } = require('./home');
const { check, done } = suite('core-restart');
const [START, OPEN, STOP] = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer'];
const ALL = [START, OPEN, STOP];
const on = (home) => ALL.filter((id) => home.isOn(id)).map((id) => ({ [START]: 'start', [OPEN]: 'open', [STOP]: 'stop' })[id]).join(' ');
const ask = (home, what, data = {}) => home.act('functions_board', what, null, { function: 'Garage', ...data });
const said = (home) => { const s = home.states.get('event.garage_changes'); return s && s.attributes.event_type === 'corrected_after_start' ? s.attributes : null; };
// "Night": only STOP on; everything on again after it is saved, and in Home Assistant's record
const night = async (start, more) => {
  const { home, board } = await start(garage(more));
  await home.act('automation', 'turn_off', START); await home.act('automation', 'turn_off', OPEN);
  await ask(home, 'save_version', { name: 'Night' });
  await home.act('automation', 'turn_on', START); await home.act('automation', 'turn_on', OPEN);
  await home.recorded();
  return { home, board };
};

// (0.39.0b16) the tests' own ground: a Home Assistant that is stopped here is gone, as one whose process ended is. Its looks now and then
// and its writes a while after a change stayed due, so it went on working beside the one started on its folder, and beside every test after it
test('A Home Assistant that was stopped does nothing more', async ({ start }) => {
  const { home } = await start(garage());
  await home.restart();
  const left = await home.stopped();
  check('nothing that the one before the restart had still to do is left to happen', left === 0, left);
  check('... and the one started after it is there, with its automations on', on(home) === 'start open stop', on(home));
  // (the page asks each one something, and the web server in Home Assistant remembers every app it was asked through, without limit: that held
  // each stopped one with all it was, 15 MB and more, until GitHub's machine had no memory left under four hundred of them)
  await home.restart(); await home.restart();
  const kept = await home.cores();
  check('... nor is what it was kept: after three restarts there is the one in use, and at most one more', kept <= 2, kept);
});

test('A version made active just before a power cut is so after it', async ({ start }) => {
  const { home } = await night(start);
  await ask(home, 'make_version_active', { version: 'Night' });
  check('made active: only one on', on(home) === 'stop', on(home));
  await home.restart({ cut: true });
  check('... and after the cut too, though Home Assistant\'s record has all three on', on(home) === 'stop', on(home));
  const s = said(home);
  check('Changes says what was put right, in words', s && s.count === 2 && s.why === 'Turned off again: Garage: left open, Garage: start open timer', s);
  const at = home.states.get('event.garage_changes').state;
  await home.restart();
  check('a plain restart after it has nothing to put right, and says nothing', on(home) === 'stop' && home.states.get('event.garage_changes').state === at, [on(home), at, home.states.get('event.garage_changes')]);
});

test('Switched by hand since, it stays as it was left', async ({ start }) => {
  const { home } = await night(start);
  await ask(home, 'make_version_active', { version: 'Night' });
  await home.act('automation', 'turn_on', OPEN);
  await home.recorded();
  await home.restart({ cut: true });
  check('the one turned on by hand is on, the version\'s other one off', on(home) === 'open stop', on(home));
  check('... and nothing was put right', !said(home), said(home));
});

test('One whose own config turns it on at every start is as the version has it', async ({ start }) => {
  const { home } = await start(garage());
  await home.store(OPEN, { ...(await home.stored(OPEN)), initial_state: true });
  await home.act('automation', 'turn_off', OPEN);
  await home.restart();
  check('turned off by hand, its config still has the say', on(home) === 'start open stop' && !said(home), [on(home), said(home)]);
  await home.act('automation', 'turn_off', OPEN);
  await ask(home, 'save_version', { name: 'Off' });
  await home.act('automation', 'turn_on', OPEN);
  await ask(home, 'make_version_active', { version: 'Off' });
  for (const n of [1, 2]) {
    await home.restart();
    check(`off after start ${n}`, on(home) === 'start stop', on(home));
  }
});

test('A pause ended just before a power cut stays ended', async ({ start }) => {
  const { home } = await start(garage());
  await ask(home, 'pause');
  await home.recorded();
  await ask(home, 'resume');
  check('resumed: all on', on(home) === 'start open stop', on(home));
  await home.restart({ cut: true });
  check('... and still, though Home Assistant\'s record has them off', on(home) === 'start open stop' && !(await home.pause('Garage')).paused, on(home));
});

test('A paused function comes back paused, and the pause says what is on', async ({ start }) => {
  const { home } = await night(start);
  await ask(home, 'make_version_active', { version: 'Night' });
  await home.recorded();
  await ask(home, 'pause');
  await home.restart({ cut: true });
  check('all off, and paused', on(home) === '' && (await home.pause('Garage')).paused, on(home));
  check('... with nothing said of the version', !said(home), said(home));
  await ask(home, 'resume');
  check('resumed: as the version has it', on(home) === 'stop', on(home));
});

test('One parked by a version stays off, and one in no function any more is left alone', async ({ start }) => {
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Garage: extra', triggers: [], actions: [] } } }));
  await ask(home, 'save_version', { name: 'Without' });
  await board.open('Garage');
  await home.edit('automation.garage_extra', { labels: [home.labelOf.Garage] });
  await home.recorded();
  await ask(home, 'make_version_active', { version: 'Without', not_in_version: 'park' });
  check('parked: off', home.isOn('automation.garage_extra') === false, await home.labels('automation.garage_extra'));
  await home.restart({ cut: true });
  check('... and off after the cut', home.isOn('automation.garage_extra') === false);
  await home.edit('automation.garage_extra', { labels: [] });
  await home.store('automation.garage_extra', { ...(await home.stored('automation.garage_extra')), initial_state: true });
  await home.act('automation', 'turn_off', 'automation.garage_extra');
  await home.restart();
  check('out of the board\'s hands, its config has the say', home.isOn('automation.garage_extra') === true);
});

test.afterAll(done);
