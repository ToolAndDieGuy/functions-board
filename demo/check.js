// The demo, tried as a visitor would: node demo/check.js <the built website's folder> [a folder for pictures]
// It is served as GitHub Pages does (in a folder, /functions-board/), and opened in Chromium: the home starts, Home has every function, a function's board,
// History and a box's panel open, its saved checks pass in the sandbox, Home Assistant's own editor opens, an edit is saved and taken back. On a phone's width too.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');
const { demoHome } = require('./home');

const [site, shots] = process.argv.slice(2), AT = '/functions-board/';
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((q, a) => {
  const p = decodeURIComponent(q.url.split('?')[0]), f = path.join(site, p.slice(AT.length) + (p.endsWith('/') ? 'index.html' : ''));
  if (!p.startsWith(AT) || path.relative(site, f).startsWith('..') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(a);
});

const failed = [];
function check(name, ok, got) { console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(got)); if (!ok) failed.push(name); }

async function visit(browser, url, wide) {
  const page = await browser.newPage({ viewport: wide ? { width: 1440, height: 900 } : { width: 360, height: 780 }, timezoneId: wide ? 'America/New_York' : 'Asia/Tokyo' }), said = wide ? 'wide' : 'phone';
  const wrong = [], away = [];
  page.on('pageerror', (e) => wrong.push(String(e).slice(0, 400)));
  page.on('request', (r) => { if (!r.url().startsWith(new URL(url).origin) && !/^(data|blob):/.test(r.url())) away.push(r.url()); });
  page.on('response', (r) => { if (r.status() >= 400) wrong.push(`${r.status()} ${r.url()}`); });
  const picture = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${said}-${name}.png`) }); } };
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('start').hidden || document.querySelector('.failed'), null, { timeout: 120000 }).catch(() => {});
  if (!await page.evaluate(() => document.getElementById('start').hidden)) { check(`${said}: the home starts`, false, await page.innerText('body')); await picture('start'); return; }
  console.log(`${said}: up in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const ha = page.frames()[1], board = ha.locator('functions-board');
  const seen = (l) => l.locator('visible=true').first(), press = (text) => seen(board.getByText(text, { exact: true })).click({ timeout: 15000 });
  const there = (l, ms = 20000) => seen(l).waitFor({ timeout: ms }).then(() => true, () => false);
  try {
    const { counts } = demoHome();
    check(`${said}: Home has every function`, await there(board.getByText(`${counts.functions} functions`)), await board.innerText());
    await picture('home');
    await press('Garage');
    check(`${said}: a function opens, with its pieces`, await there(board.getByText('Garage: left open')), await board.innerText());
    await picture('function');
    await press('History');
    check(`${said}: History has what happened before the visit`, await there(board.locator('.drawer').getByText(/Garage: (opened starts the timer|closed stops the timer)/)), await board.locator('.drawer').innerText());
    // (the home's past is moved to end at the visit: nothing in it may be later)
    const late = await ha.evaluate(async () => {
      const hass = document.querySelector('home-assistant').hass, to = new Date(Date.now() + 9e7).toISOString(), from = new Date(Date.now() - 8 * 864e5).toISOString();
      const rows = await hass.callWS({ type: 'logbook/get_events', start_time: from, end_time: to });
      return { rows: rows.length, late: rows.filter((r) => r.when * 1000 > Date.now() + 1000).length };
    });
    check(`${said}: a week of it, and none of it in the future`, late.rows > 500 && late.late === 0, late);
    await picture('history');
    if (wide) {
      await press('Edit');
      await seen(board.locator('.drawer [role="tab"], .drawer button', { hasText: /^\s*Checks/ })).click({ timeout: 15000 });
      check('wide: its saved checks pass, run in the sandbox', await there(board.getByText('All 2 pass'), 40000), await board.locator('.drawer').innerText());
      await picture('checks');
      await seen(board.locator('.drawer').getByText('Edit', { exact: true })).click();
      // (a panel is drawn again a moment after what it shows was changed)
      const value = async (v) => { for (let n = 0; n < 20; n++) { for (const i of await board.locator('.drawer input').all()) if (await i.inputValue().catch(() => '') === v) return i; await page.waitForTimeout(250); } return null; };
      await board.locator('.drawer').getByText('Suggested').first().waitFor();
      const field = await value('45');
      check('wide: Edit has the script’s wait to change', !!field);
      if (field) {
        await field.fill('50'); await field.press('Tab');
        await seen(board.locator('.drawer .tfoot').getByText('Save', { exact: true })).click();
        await seen(board.locator('.dftbar').getByText('Deploy', { exact: true })).click();
        check('wide: an edit is deployed', await there(board.getByText('Deployed Close the garage')));
        await seen(board.locator('[data-act="undo"]')).click();
        check('wide: and taken back', await there(board.getByText('Undone: Edit Close the garage')));
      }
      if (await board.locator('.drawer [data-act="close"]').isVisible()) await board.locator('.drawer [data-act="close"]').click();
      await seen(board.locator('.node', { hasText: 'Garage: left open' })).click();
      await seen(board.locator('[data-act="open"]')).click();
      const editor = async () => { for (let i = 0; i < 40; i++) { const f = page.frames().find((x) => x.url().includes('/config/automation/edit/')); if (f && await f.getByText('Garage: left open').first().isVisible().catch(() => false)) return true; await page.waitForTimeout(500); } return false; };
      check('wide: Home Assistant’s own editor opens on it', await editor(), page.frames().map((f) => f.url()));
      await picture('editor');
    }
  } catch (e) { check(`${said}: every step could be taken`, false, String(e).slice(0, 600)); await picture('failed'); }
  check(`${said}: nothing went wrong on the way`, wrong.length === 0, wrong.slice(0, 8));
  check(`${said}: nothing was asked of any other server`, away.length === 0, away.slice(0, 8));
  await page.close();
}

(async () => {
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const browser = await chromium.launch(), url = `http://127.0.0.1:${server.address().port}${AT}`;
  for (const wide of [true, false]) await visit(browser, url, wide);
  await browser.close();
  server.close();
  console.log(failed.length ? `${failed.length} failed` : 'the demo works');
  process.exit(failed.length ? 1 : 0);
})();
