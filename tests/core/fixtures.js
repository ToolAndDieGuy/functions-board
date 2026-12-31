// A test on a real core (tests/core/README.md): `start(home)` gives it a Home Assistant of its own on that home, and the
// board open on it, as { home, board, page }. After it, whatever went wrong and wasn't asked for fails it: an error on the
// page, a call that failed (page.allowFail names the ones a test means to), an error of ours in Home Assistant's log, or its word
// that we use what it is about to drop.
const base = require('@playwright/test');
const lib = require('../e2e/lib');
const { FakeHA } = require('../board/fake-ha');
const { Core, Host } = require('./core');
const { Board } = require('./board');

lib.hooks.soft = (ok, msg) => base.expect.soft(ok, msg).toBe(true);
const OURS = /functions_board|Error doing job/, GOING = /custom integration 'functions_board'/;

const test = base.test.extend({
  host: [async ({}, use) => { const h = new Host(); await use(h); h.stop(); }, { scope: 'worker' }],
  start: async ({ browser, host }, use, info) => {
    const own = lib.suiteOf(info.file), title = info.titlePath.slice(1).join(' › '), open = [];
    // FB_JITTER=<seed>: answers late and out of turn, the same way for the same seed
    FakeHA.defaults.jitter = process.env.FB_JITTER ? `${process.env.FB_JITTER}:${title}` : null;
    lib.hooks.attempt = { test: title, retry: info.retry };
    const from = own.results.length;
    host.log.length = 0;
    await use(async (spec, opts = {}) => {
      const home = await Core.start(host, spec), { page } = await home.open(browser, opts);
      open.push([home, page]);
      await home.settled();
      // another: the same home in a second browser, as the same person on a phone or another admin has it
      const another = async (o = opts) => { const two = (await home.open(browser, o)).page; open.push([null, two]); await home.settled(); return { page: two, board: new Board(home, two) }; };
      return { home, page, board: new Board(home, page), another };
    });
    // (one that stopped where no check failed is a failed check of its own, by the test's name, so the report has it)
    if (info.status !== info.expectedStatus && info.error && !own.results.slice(from).some((r) => !r.ok)) own.check('ran to the end', false, String(info.error.message || info.error).split('\n')[0]);
    if (info.status !== info.expectedStatus) {
      for (const [i, [home, page]] of open.entries()) {
        await info.attach(`page-${i + 1}`, { body: await page.screenshot().catch(() => Buffer.from('')), contentType: 'image/png' });
        if (home) await info.attach(`asked-${i + 1}`, { body: home.calls.slice(-80).map((c) => JSON.stringify(c).slice(0, 400)).join('\n'), contentType: 'text/plain' });
      }
      await info.attach('home-assistant-log', { body: host.log.join('\n'), contentType: 'text/plain' });
    } else {
      const wrong = open.flatMap(([, page]) => page.logs).concat(host.log.filter((l) => (/^(ERROR|CRITICAL)/.test(l) && OURS.test(l)) || GOING.test(l)));
      if (wrong.length) own.check('nothing went wrong on the page or in Home Assistant\'s log', false, wrong);
    }
    for (const [home] of open) if (home) await home.stop();
  },
});
// a check is named by its test too: "... and it stays" says nothing in a report by itself
const suite = (name) => { const s = lib.suite(name), plain = s.check; s.check = (n, ...a) => plain((lib.hooks.attempt ? lib.hooks.attempt.test + ' › ' : '') + n, ...a); return s; };
module.exports = { test, suite };
