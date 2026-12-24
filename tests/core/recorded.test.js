// The integration's answers the board's own tests are given (tests/board/answers.json): recorded here from the real one, and
// held to it. FB_RECORD=1 writes them again; else every answer must still have the shape of the one kept.
const fs = require('fs');
const path = require('path');
const { test, suite } = require('./fixtures');
const { garage } = require('./home');
const { check, done } = suite('core-recorded');
const FILE = path.join(__dirname, '..', 'board', 'answers.json');
const LEFT = 'automation.garage_left_open', EXTRA = 'automation.extra_automation', SPARE = 'script.extra';
// the shape of an answer: its keys all the way down, and what kind of thing each is (a list by its first; none, null or a
// thing: any)
const shape = (x) => (Array.isArray(x) ? (x.length ? [shape(x[0])] : []) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, shape(x[k])])) : x === null ? 'null' : typeof x);
// what is there by a piece's own name, not a field: compared as a list of alike things
const BY_NAME = /^(automation|script|input_\w+|timer)\.|^garage/;
const differs = (a, b, at = '') => {
  if (a === 'null' || b === 'null') return [];
  if (Array.isArray(a) && Array.isArray(b)) return a.length && b.length ? differs(a[0], b[0], at + '[]') : [];
  if (typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return a === b ? [] : [`${at}: ${JSON.stringify(a)} | ${JSON.stringify(b)}`.slice(0, 200)];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => (k in a && k in b ? differs(a[k], b[k], at + '.' + k) : BY_NAME.test(k) ? [] : [`${at}.${k}: only ${k in a ? 'kept' : 'now'}`]));
};

test('The answers the board\'s tests are given are the integration\'s', async ({ start }) => {
  const { home, board } = await start(garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } }, scripts: { extra: { alias: 'Extra script', sequence: [] } } }));
  const label = home.labelOf.Garage, ask = (type, more = {}) => home.conn.ask({ type: 'functions_board/' + type, ...more }), got = {};
  await board.open('Garage');
  const { id } = await ask('version_save', { label, name: 'Winter', desc: '' });
  const snap = await ask('snapshot_take', { reason: 'named', name: 'Before' });
  for (const x of [EXTRA, SPARE]) await home.edit(x, { labels: [label] });
  await home.store(LEFT, { ...(await home.stored(LEFT)), alias: 'Garage: left open (edited)' });
  got.version_now = await ask('version_now', { label });
  got.version_plan = await ask('version_plan', { label, version_id: id });
  got.version_apply = await ask('version_apply', { label, version_id: id, sig: got.version_plan.sig });
  got.version_check = await ask('version_check', { label, version_id: id, rows: got.version_apply.rows, skip: got.version_apply.skip, ids: got.version_apply.ids, devmap: {} });
  got.parked = await ask('parked');
  await ask('parked_delete', { label, entity_id: SPARE });
  got.kept = await ask('kept');
  got.kept_restore = await ask('kept_restore', { kept_id: got.kept.kept[0].id });
  got.fn_onoff = await ask('fn_onoff', { label, what: 'pause' });
  got.pause_state = await ask('pause_state');
  await ask('fn_onoff', { label, what: 'resume' });
  await home.store(LEFT, { ...(await home.stored(LEFT)), alias: 'Changed since' });
  got.snapshot_plan = await ask('snapshot_plan', { snapshot_id: snap.snapshot.id });
  got.snapshot_apply = await ask('snapshot_apply', { snapshot_id: snap.snapshot.id, ticks: Object.fromEntries(got.snapshot_plan.steps.filter((x) => x.tick).map((x) => [x.key, x.sig])) });
  await home.settled();
  if (process.env.FB_RECORD) fs.writeFileSync(FILE, JSON.stringify(got, null, 1) + '\n');
  const kept = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const k of Object.keys(got)) { const d = kept[k] ? differs(shape(kept[k]), shape(got[k])) : ['not recorded']; check(`${k} answers as it was recorded`, !d.length, d); }
});
test.afterAll(done);
