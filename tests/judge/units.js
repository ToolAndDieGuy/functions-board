// The judge's own parts, by themselves: node --test tests/judge/units.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { READS, WRITES, wrote } = require('./calls');
const S = require('./say');
const C = require('./cases');
const { runFacts, firstDiff } = require('./facts');

test('every command of the integration is known to read or to write', () => {
  const dir = path.join(__dirname, '..', '..', 'custom_components', 'functions_board'), known = [...READS, ...WRITES], all = new Map();
  for (const f of ['websocket.py', 'ws_engine.py']) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    // (one of the engine's says itself that it changes something)
    for (const m of src.matchAll(/"type"\): "(functions_board\/\w+)"/g)) all.set(m[1], /changes=True/.test(src.slice(m.index, src.indexOf('async def', m.index))));
  }
  assert.ok(all.size > 40, `${all.size} commands found`);
  assert.deepStrictEqual([...all.keys()].filter((x) => !known.includes(x)), []);
  assert.deepStrictEqual([...READS].filter((x) => WRITES.has(x)), []);
  assert.deepStrictEqual([...all].filter(([x, changes]) => changes && !WRITES.has(x)).map(([x]) => x), []);
});
test('a write is flagged, a read isn\'t, and one nobody knows is', () => {
  const ws = (type) => wrote([{ kind: 'ws', type }]).length;
  for (const x of ['fn_onoff', 'version_overwrite', 'version_settings', 'kept_drop', 'set_checks', 'made_up']) assert.strictEqual(ws('functions_board/' + x), 1, x);
  for (const x of ['pause_state', 'checks', 'version_plan']) assert.strictEqual(ws('functions_board/' + x), 0, x);
  assert.strictEqual(ws('call_service'), 1); assert.strictEqual(ws('config/label_registry/create'), 1); assert.strictEqual(ws('history/history_during_period'), 0);
  assert.strictEqual(wrote([{ kind: 'svc', domain: 'light', service: 'turn_on' }]).length, 1);
  assert.strictEqual(wrote([{ kind: 'api', method: 'POST', path: 'config/automation/config/x' }]).length, 1);
  assert.strictEqual(wrote([{ kind: 'api', method: 'GET', path: 'config/automation/config/x' }]).length, 0);
  assert.strictEqual(wrote([{ kind: 'ws', type: 'functions_board/made_up' }], ['functions_board/made_up']).length, 0);
});
test('a time is read whole', () => {
  for (const t of ['at 05:10', '5:10 AM', '05:10:00.', 'from 5:10 a.m. on', '(05:10)', 'at 05:10: on', 'at:05:10']) assert.ok(S.saysTime(t, '05:10'), t);
  for (const t of ['5:10 PM', '15:10', '05:10:30', '05:1', '105:10', '05:100']) assert.ok(!S.saysTime(t, '05:10'), t);
  assert.ok(S.saysTime('8:00 PM', '20:00') && S.saysTime('12:05 AM', '00:05') && !S.saysTime('8:00', '20:00'));
});
test('a length of time is read whole', () => {
  for (const t of ['14 h 30 min', '14h30', '14.5 hours', '14:30', '14 hours and 30 minutes', '870 min', '14:30: on', '14 hr, 30 m']) assert.ok(S.saysSpan(t, '14:30'), t);
  for (const t of ['15 h', '15 hours', '15:00', '15 h 0 min']) assert.ok(S.saysSpan(t, '15:00'), t);
  for (const t of ['15 h 01 min', '115 h', '15 min', '15:00 PM']) assert.ok(!S.saysSpan(t, '15:00'), t);
  for (const t of ['0 min', 'never', '0 s', 'not on', '0:00']) assert.ok(S.saysSpan(t, '0:00'), t);
  for (const t of ['10 min', '10 s', '1 h 0 min']) assert.ok(!S.saysSpan(t, '0:00'), t);
});
test('two values are said of the right versions', () => {
  const L = { saved: 'Saved', edited: 'Edited' }, ok = (t, l = L) => S.saysTimes(t, '05:30', '05:00', l);
  assert.ok(ok('05:30 → 05:00') && ok('Saved 05:30 Edited 05:00') && ok('Edited 05:00, saved 05:30') && ok('5:00 AM (was 5:30 AM)', { saved: 'was' }));
  assert.ok(!ok('05:00 → 05:30') && !ok('Saved 05:00 Edited 05:30') && !ok('05:30') && !ok('5:30 AM (was 5:00 AM)', { saved: 'was' }));
  assert.ok(S.saysSpans('On for 14 h 30 min, then 15 h', '14:30', '15:00', L) && !S.saysSpans('Edited 14 h 30 min, saved 15 h', '14:30', '15:00', L) && S.saysSpans('never on in either', '0:00', '0:00', L));
});
test('a longer name isn\'t the shorter one in it too', () => {
  assert.deepStrictEqual(S.wordsIn('Den light on ran', ['Den light', 'Den light on']), ['Den light on']);
  assert.deepStrictEqual(S.wordsIn('Den light on turned on Den light', ['Den light', 'Den light on']).sort(), ['Den light', 'Den light on']);
  assert.deepStrictEqual(S.wordsIn('Already broken from 06:00', ['Broken', 'Already broken']), ['Already broken']);
});
test('the rule, at its edges', () => {
  const L = C.LIGHT, V = C.VACATION, broken = (changes, n, v = 'off') => runFacts({ changes }, v, n).broken;
  const ten = [['05:00:00', L, 'on'], ['05:10:00', V, 'on'], ['05:20:00', V, 'off']];
  assert.deepStrictEqual([600, 599, 0].map((n) => broken(ten, n)), [null, '05:10', '05:10']);
  assert.strictEqual(broken([['05:00:00', L, 'on'], ['05:10:00', V, 'on'], ['05:10:00', L, 'off']], 0), '05:10');
  assert.strictEqual(broken([['20:04:00', L, 'on']], 59, 'on'), '20:04'); assert.strictEqual(broken([['20:04:00', L, 'on']], 60, 'on'), null);
});
test('a pulse that begins and ends in the same second is a difference', () => {
  assert.strictEqual(firstDiff([[18000, 'on'], [18000, 'off']], []), '05:00'); assert.strictEqual(firstDiff([[18000, 'on']], [[18000, 'on']]), null);
});
test('a case is refused where the record can\'t hold it', () => {
  const s = C.SCENARIOS[2], bad = (x) => assert.throws(() => C.valid([{ ...s, ...x }]));
  C.valid(C.SCENARIOS); assert.throws(() => C.valid([s, s]));
  for (const changes of [[['05:10', 'on'], ['05:10', 'off']], [['05:20', 'on'], ['05:10', 'off']], [['05:10:30', 'on']], [['20:05', 'on']], [['05:00', 'on']]]) bad({ day: C.day('off', changes) });
  bad({ edited: s.saved });
});
