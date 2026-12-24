// Playwright Test for the board on Home Assistant's own core (layer 3, tests/core/README.md): the integration for real, a new
// Home Assistant for every test, as many at once as the machine has cores. tests/run.sh runs each suite (FB_SUITE=<name>)
// as core-<name>; FB_ONLY keeps the tests whose names match.
const os = require('os');
const path = require('path');
const { defineConfig } = require('@playwright/test');

const results = process.env.FB_RESULTS || path.join(__dirname, '.results');
const suite = process.env.FB_SUITE || 'all';
module.exports = defineConfig({
  globalSetup: require.resolve('./lib/pw-setup'),
  globalTeardown: require.resolve('./lib/pw-teardown'),
  testDir: path.join(__dirname, 'core'),
  testMatch: process.env.FB_SUITE ? new RegExp(`(^|/)${process.env.FB_SUITE}\\.test\\.js$`) : /\.test\.js$/,
  ...(process.env.FB_ONLY ? { grep: new RegExp(process.env.FB_ONLY) } : {}),
  workers: process.env.CI ? '100%' : Math.max(1, os.cpus().length),
  fullyParallel: true,
  // (as for the board on the fake: a failed test once more in CI, and one that passes then is reported as flaky)
  retries: +(process.env.FB_RETRIES || (process.env.CI ? 1 : 0)),
  timeout: 90 * 1000,
  outputDir: path.join(results, 'pwc-' + suite),
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(results, 'htmlc-' + suite) }]],
  // everything is settled before the next step, so what isn't there now won't come: a click has only to find it drawn
  use: { headless: true, actionTimeout: 5 * 1000 },
});
