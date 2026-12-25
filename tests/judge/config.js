// The judge's page tests: Playwright Test on Home Assistant's own core, as tests/core.config.js.
//   npx playwright test -c tests/judge/config.js            (FB_JUDGE_DRIVER: a driver other than driver.js)
const path = require('path');
const core = require('../core.config');

module.exports = { ...core, testDir: __dirname, testMatch: /round1\.test\.js$|sealed\/.*\.test\.js$/, outputDir: path.join(__dirname, '..', '.results', 'judge'), reporter: [['list']], retries: 0, timeout: 120 * 1000 };
