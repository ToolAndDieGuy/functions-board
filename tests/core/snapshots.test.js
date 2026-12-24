// Snapshots of the whole home: putting one back, all of it, some of it, and with someone else at work meanwhile.
const { test, suite } = require('./fixtures');
const { garage, same, diff } = require('./home');
const { check, done } = suite('core-snapshots');
const LEFT = 'automation.garage_left_open', START = 'automation.garage_start_open_timer', STOP = 'automation.garage_closed_stop_timer', CLOSE = 'script.close_garage';
const alias = async (home, id, a) => home.store(id, { ...(await home.stored(id)), alias: a });
const row = (l, re) => l.find((r) => re.test(r.name)) || {};

test('What was changed, deleted and added since is said, and only what is ticked is put back', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  const was = await home.picture();
  await alias(home, LEFT, 'Renamed since');
  await home.store('automation.added', { alias: 'Added since', triggers: [], actions: [] });
  await home.erase(START);
  await home.edit(CLOSE, { labels: [], name: 'Another name' });
  const rows = await board.reviewSnapshot('Before');
  check('changed since: ticked, saying so', row(rows, /Renamed since|left open/).on && /changed since/.test(row(rows, /Renamed since|left open/).says), rows);
  check('gone since: ticked, to make again', row(rows, /start open timer/).on && /gone since/.test(row(rows, /start open timer/).says), rows);
  check('added since: not ticked, and that ticking it deletes it', row(rows, /Added since/).on === false && /delete it/.test(row(rows, /Added since/).says), rows);
  // (how many there are says nothing: the one of opening the board can come late, and is kept beside it)
  const first = async () => (await board.snapshots()).filter((s) => /Before putting a snapshot back/.test(s.says)).length;
  const n = (await board.goTo('Home'), await first());
  await board.reviewSnapshot('Before');
  await board.putItBack();
  let now = await home.picture();
  const kept = now.configs['automation.added_since'];
  check('put back: what was ticked is as it was, and what was added is still there', now.configs[LEFT].alias === 'Garage: left open' && !!now.configs[START] && same(now.entities[CLOSE], was.entities[CLOSE]) && !!kept, diff(was, now));
  check('... and a snapshot of how things were was taken first', n === 0 && (await first()) === 1);
  await board.reviewSnapshot('Before');
  await board.tickStep('Added since'); await board.putItBack();
  now = await home.picture();
  check('ticked too, it goes, and the home is as it was', same(now, was), diff(was, now));
});

test('Changed since it was looked over: nothing of that is written, and the review is drawn again', async ({ start }) => {
  const { home, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  await alias(home, LEFT, 'Renamed since');
  await board.reviewSnapshot('Before');
  await alias(home, LEFT, 'Renamed again');
  await board.putItBack();
  check('left as it is now, and said', (await home.stored(LEFT)).alias === 'Renamed again' && /Nothing was put back: .* changed since you looked/.test((await board.words()) || ''), await board.words());
  // the review is of how it is now: Go again is enough
  await board.putItBack();
  check('looked over again, it is put back', (await home.stored(LEFT)).alias === 'Garage: left open');
});

test('Put back only in part is a list: what wasn\'t done and why, what was; Check again reads and writes nothing', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  for (const id of [LEFT, STOP, CLOSE]) await alias(home, id, 'Changed ' + id);
  await board.reviewSnapshot('Before');
  page.allowFail = [/snapshot_apply/];
  await home.refuse('store automation');
  await board.putItBack();
  const r = await board.result();
  check('two refused, with why; the script done', !!r && r.not.length === 2 && r.not.every((x) => /Not now/.test(x)) && r.done.length === 1 && /Close garage|close_garage/.test(r.done[0]), r);
  // one is put back by hand meanwhile
  await home.fine('store automation');
  await alias(home, LEFT, 'Garage: left open');
  const c = await board.checkAgain();
  check('Check again: the one put right since is done, the other still not, and says so', c.not.length === 1 && c.done.length === 2 && /1 is still not as it should be/.test(c.said) && (await home.stored(STOP)).alias === 'Changed ' + STOP, c);
});

test('Answered as done and not done: read back, and said not to be', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  await alias(home, LEFT, 'Renamed since');
  await board.reviewSnapshot('Before');
  page.allowFail = [/snapshot_apply/];
  await home.ignore('store automation');
  await board.putItBack();
  const r = await board.result();
  check('it isn\'t called put back', !!r && !(r.done || []).length && (r.not || []).length === 1, r || await board.said());
});

test('Someone else at work while it is put back: theirs stays', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  for (const id of [START, STOP]) await alias(home, id, 'Changed ' + id);
  await home.erase(LEFT);
  await board.reviewSnapshot('Before');
  page.allowFail = [/snapshot_apply/];
  // it stops at the first automation it writes; meanwhile the others are changed, and the deleted one made again
  await home.hold('store automation');
  await board.putItBack();
  for (const id of [START, STOP]) await alias(home, id, 'Theirs');
  await home.make('automation.left_open', { alias: 'Garage: left open', description: 'theirs', triggers: [], actions: [] });
  await home.fine('store automation');
  const r = await board.result(), now = await home.picture();
  check('the one it was writing is put back; what was changed meanwhile, and made again meanwhile, stays theirs', Object.values(now.configs).filter((c) => c && c.alias === 'Theirs').length === 1 && now.configs[LEFT].description === 'theirs', now.configs);
  check('... and is listed as not done', !!r && r.not.length >= 2, r);
});

test('A label made again has a new id: what names it follows, and goes with it', async ({ start }) => {
  const { home, board } = await start(garage({ automations: { zone: { alias: 'Zone off', description: 'as it was', triggers: [{ trigger: 'time', at: '23:00:00' }], actions: [{ action: 'light.turn_off', target: { label_id: 'zone' } }] } } }));
  await board.open('Garage');
  // (named otherwise since: made again, its id comes from its name now)
  const lab = await home.conn.ask({ type: 'config/label_registry/create', name: 'Zone' });
  await home.conn.ask({ type: 'config/label_registry/update', label_id: lab.label_id, name: 'Workshop' });
  await home.settled();
  await board.takeSnapshot('With the label');
  await home.conn.ask({ type: 'config/label_registry/delete', label_id: lab.label_id });
  await home.settled();
  const rows = await board.reviewSnapshot('With the label');
  check('the label is to be made again, and the automation that names it, not otherwise changed, is listed as needing it', /gone since/.test(row(rows, /Workshop/).says) && row(rows, /Zone off/).on && /names a label that is made again/.test(row(rows, /Zone off/).says) && /needs .*Workshop.* put back with it/.test(row(rows, /Zone off/).says), rows);
  await board.tickStep('Workshop', false);
  let l = await board.putBackRows();
  check('the label unticked, the automation goes with it, and it says so', !row(l, /Zone off/).on && /Unticked with it.*Zone off/.test((await board.note()) || ''), [l, await board.note()]);
  await board.tickStep('Zone off');
  l = await board.putBackRows();
  check('the automation ticked again, the label is too', row(l, /Workshop/).on && /^Ticked with it.*Workshop/.test((await board.note()) || ''), [l, await board.note()]);
  await board.putItBack();
  const id = await home.label('Workshop'), cfg = await home.stored('automation.zone_off');
  check('the automation names the new id, and nothing else of it changed', !!id && id !== lab.label_id && same([].concat(cfg.actions[0].target.label_id), [id]) && cfg.description === 'as it was', [id, cfg]);
});

test('A failure after the page was left is said', async ({ start }) => {
  const { home, page, board } = await start(garage());
  await board.open('Garage');
  await board.takeSnapshot('Before');
  await alias(home, LEFT, 'Renamed since');
  await board.reviewSnapshot('Before');
  page.allowFail = [/snapshot_/];
  const slow = home.slow('functions_board/snapshot_apply', 'Not now');
  await board.putItBack();
  await board.goTo('Home');
  await slow.go();
  check('in a message, and nothing was written', /Could not put the snapshot back/.test((await board.said()) || '') && (await home.stored(LEFT)).alias === 'Renamed since', await board.said());
});
test.afterAll(done);
