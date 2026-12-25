// The brief's answers (cases.js) held to what Home Assistant did (truth.json): node --test tests/judge/truth.js
const { test } = require('node:test');
const assert = require('node:assert');
const C = require('./cases');
const { facts } = require('./facts');
const truth = require('./truth.json');

for (const s of [...C.SCENARIOS, ...C.SEALED]) test(`${s.id}: ${s.name}`, () => { assert.deepStrictEqual(facts(s, truth), s.want); });
