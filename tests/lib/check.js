// check(name, ok, detail): one named node:test test per check. The test runner counts, reports (spec on the
// screen, JUnit for run.sh and CI) and sets the exit code; a check made after an await still counts.
const { test } = require('node:test');
const assert = require('node:assert');

function check(name, ok, detail) {
  test(name, () => {
    if (!ok) assert.fail(name + (detail === undefined ? '' : '  -- ' + JSON.stringify(detail)));
  });
}
// (0.39.0b16) a suite that throws half way through fails a check by name: it only ended, with every check it had come to passed
process.on('unhandledRejection', (e) => { process.exitCode = 1; check('the suite ran to the end', false, String((e && e.stack) || e).slice(0, 1500)); });
module.exports = { check, test };
