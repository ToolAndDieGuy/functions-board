// The brief's answers (cases.js) held to what Home Assistant did (truth.json): node --test tests/judge/truth.js
const { test } = require('node:test');
const assert = require('node:assert');
const C = require('./cases');
const { facts, actor, truth } = require('./facts');

for (const s of [...C.SCENARIOS, ...C.SEALED]) test(`${s.id}: ${s.name}`, () => {
  assert.deepStrictEqual(facts(s, truth), s.want);
  // (who made the first difference is Home Assistant's to say; that it says somebody is what is held here)
  assert.ok(!s.want.first || /^automation\./.test(actor(s, truth) || ''), `the first difference is ${actor(s, truth)}'s`);
});
test('Home Assistant says whose doing each change of the light was', () => {
  const by = (k) => truth[k].changes.filter(([, id]) => id === C.LIGHT).map((x) => x[3]), s = C.SCENARIOS.find((x) => x.id === 'R11a');
  assert.deepStrictEqual(by(C.runKey(s.edited, s)), [C.ON, C.GUARD]);
});
