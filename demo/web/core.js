// The demo's home: Home Assistant's own core, with the board's integration, on Python in a web worker (py/page.py). It never waits: whatever is due is
// done in turns, and between them the page is heard.
import { loadPyodide } from './pyodide/pyodide.mjs';

const say = (what, share) => postMessage({ kind: 'step', what, share });
const file = async (url) => { const r = await fetch(new URL(url, import.meta.url)); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); };
let page, bench;

async function start({ now, zone, port }) {
  say('Getting Home Assistant', 0.05);
  const at = new Date(now), day = (at.getDay() + 6) % 7;
  const files = Promise.all(['py/python.zip', 'home/home.zip', `home/at/${day}-${at.getHours()}.zip`].map(file));
  files.catch(() => {});
  const py = await loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href, env: { HOME: '/home/pyodide', PYTHONHASHSEED: '0' } });
  await py.loadPackage((await (await fetch(new URL('py/packages.json', import.meta.url))).json()).core, { messageCallback() {}, checkIntegrity: false });
  say('Unpacking the house', 0.45);
  const [python, home, hour] = await files;
  py.unpackArchive(python, 'zip', { extractDir: '/python' });
  for (const z of [home, hour]) py.unpackArchive(z, 'zip', { extractDir: '/home/demo' });
  say('Moving three weeks of its past to today', 0.6);
  py.globals.set('ZONE', zone);
  py.runPython(`
import sys, datetime, zoneinfo
from pathlib import Path
sys.path[:0] = ["/python/demo"]
sys.path.append("/python/site")
import shims
shims.install()
import page
page.settle(Path("/home/demo"), datetime.datetime.now(zoneinfo.ZoneInfo(ZONE)))
page.house.one_thread()
`);
  say('Starting Home Assistant', 0.75);
  bench = port;
  const Page = py.globals.get('page').Page, timers = { id: 0 };
  const later = (ms) => { clearTimeout(timers.id); timers.id = setTimeout(() => page.loop.turn(), Math.min(ms, 2 ** 31 - 1)); };
  const tell = (kind, what, n, status, headers) => {
    if (kind === 'said') postMessage({ kind, n, text: what });
    else if (kind === 'answer') { const body = what.toJs(); what.destroy(); postMessage({ kind, n, status, headers: JSON.parse(headers), body }); }
    else postMessage({ kind, what, version: py.runPython('from homeassistant.const import __version__; __version__') });
  };
  page = Page('/home/demo', later, tell, (line) => bench.postMessage(line), () => postMessage({ kind: 'again' }));
  bench.onmessage = ({ data }) => page.bench(data);
  page.start();
}

onmessage = ({ data }) => {
  const { kind, n } = data;
  if (kind === 'start') start(data).catch((e) => postMessage({ kind: 'failed', what: String((e && e.message) || e) }));
  else if (kind === 'connect') page.connect(n);
  else if (kind === 'take') page.take(n, data.text);
  else if (kind === 'close') page.close(n);
  else if (kind === 'fetch') page.fetch(n, data.method, data.path, data.body ? new Uint8Array(data.body) : new Uint8Array(), JSON.stringify(data.headers || {}));
  else if (kind === 'bench') { bench = data.port; bench.onmessage = ({ data: line }) => page.bench(line); }
};
