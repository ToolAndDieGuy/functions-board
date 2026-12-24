// Playwright Test for the board on the fake Home Assistant (layer 3): no Home Assistant, every test its own fake,
// as many at once as the machine has cores. tests/run.sh runs each suite (FB_SUITE=<name>) as board-<name>.
const os = require('os');
const path = require('path');
const { defineConfig } = require('@playwright/test');

const results = process.env.FB_RESULTS || path.join(__dirname, '.results');
const suite = process.env.FB_SUITE || 'all';
module.exports = defineConfig({
  globalSetup: require.resolve('./lib/pw-setup'),
  globalTeardown: require.resolve('./lib/pw-teardown'),
  testDir: path.join(__dirname, 'board'),
  testMatch: process.env.FB_SUITE ? new RegExp(`(^|/)${process.env.FB_SUITE}\\.test\\.js$`) : /\.test\.js$/,
  // FB_ONLY=<pattern>: only the tests whose names match (layout and hostile are one test each, and read it for their parts)
  ...(process.env.FB_ONLY ? { grep: new RegExp(`${process.env.FB_ONLY}|\\b(layout|hostile)\\.test\\.js`, 'i') } : {}),
  workers: process.env.CI ? '100%' : Math.max(1, os.cpus().length),
  fullyParallel: true,
  // a test that fails is run once more in CI, and one that passes then is reported as flaky (tests/lib/checks.js)
  retries: +(process.env.FB_RETRIES || (process.env.CI ? 1 : 0)),
  timeout: 5 * 60 * 1000,
  expect: { timeout: 10000 },
  outputDir: path.join(results, 'pwb-' + suite),
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(results, 'htmlb-' + suite) }]],
  // every click, fill and wait has its own limit (the fake answers at once): an element that's gone fails the test
  // in minutes instead of waiting out the whole test's limit (and CI's retry) as one did in 0.24.0's first run
  use: { headless: true, actionTimeout: 60 * 1000 },
});
