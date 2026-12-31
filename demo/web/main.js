// The demo's page: starts the home (core.js) and its sandbox (bench.js), each a web worker, and then shows Home Assistant's own screens on it
// (ha/index.html, in a frame). What the screens ask is handed on from here (`demo`, which ha/in-page.js finds as the topmost window's).
const $ = (id) => document.getElementById(id), BASE = new URL('./', window.location.href).pathname;
const core = new Worker('core.js', { type: 'module' }), lines = new Map(), asked = new Map();
let n = 0, bench = null;

function sandbox() {
  if (bench) bench.terminate();
  const { port1, port2 } = new MessageChannel();
  bench = new Worker('bench.js', { type: 'module' });
  bench.postMessage({ start: true, port: port2 }, [port2]);
  return port1;
}

window.demo = {
  version: '', kept: new Map([['selectedLanguage', '"en"'], ['hassTokens', JSON.stringify({ access_token: 'demo', token_type: 'Bearer', expires_in: 1e9, refresh_token: 'demo', hassUrl: window.location.origin, clientId: window.location.origin + '/', expires: Date.now() + 1e12 })]]),
  open(got) { const id = ++n; lines.set(id, got); core.postMessage({ kind: 'connect', n: id }); return { send: (text) => core.postMessage({ kind: 'take', n: id, text }), close: () => { lines.delete(id); core.postMessage({ kind: 'close', n: id }); } }; },
  fetch(method, path, body, headers) { return new Promise((ok) => { const id = ++n; asked.set(id, ok); core.postMessage({ kind: 'fetch', n: id, method, path, body, headers }); }); },
};

const step = (what, share) => { $('step').textContent = what; $('bar').style.width = `${Math.round(share * 100)}%`; };
function failed(why) {
  $('start').classList.add('failed'); step('The demo couldn’t start', 1);
  $('why').textContent = why; $('why').hidden = false;
}

core.onerror = (e) => failed(e.message || 'Its worker didn’t load.');
core.onmessage = ({ data }) => {
  if (data.kind === 'said') { const got = lines.get(data.n); if (got) got(data.text); }
  else if (data.kind === 'answer') { const ok = asked.get(data.n); asked.delete(data.n); if (ok) ok(data); }
  else if (data.kind === 'step') step(data.what, data.share);
  else if (data.kind === 'again') { const port = sandbox(); core.postMessage({ kind: 'bench', port }, [port]); }
  else if (data.kind === 'failed') failed(data.what);
  else if (data.kind === 'ready') { window.demo.version = data.version; show(); }
};

function show() {
  step('Opening the board', 0.95);
  const frame = document.createElement('iframe');
  frame.id = 'home'; frame.title = 'Home Assistant'; frame.allow = 'clipboard-write; fullscreen';
  const at = (to) => `${BASE}ha/?to=${encodeURIComponent(to)}`;
  // (it went somewhere by itself, as Home Assistant's own pages do now and then: there it is again, in the demo)
  frame.addEventListener('load', () => { let to = null; try { const l = frame.contentWindow.location; if (!frame.contentWindow.__demo) to = l.pathname + l.search; } catch (e) { to = '/functions'; } if (to) frame.src = at(to); });
  frame.src = at(new URLSearchParams(window.location.search).get('to') || '/functions');
  $('stage').appendChild(frame);
  // the page is there once Home Assistant's own launch screen has gone
  const began = Date.now(), look = setInterval(() => {
    const d = frame.contentDocument, up = d && d.querySelector('home-assistant') && !d.getElementById('ha-launch-screen');
    if (up || Date.now() - began > 30000) { clearInterval(look); $('start').hidden = true; frame.focus(); }
  }, 100);
}

(async () => {
  if (!('serviceWorker' in navigator) || typeof WebAssembly !== 'object') { failed('It needs a browser with service workers and WebAssembly (a private window of some browsers has none).'); return; }
  const port = sandbox();
  core.postMessage({ kind: 'start', now: Date.now(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', port }, [port]);
  try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; } catch (e) { failed(`Its service worker couldn’t be set up: ${e.message}`); }
})();
$('again').addEventListener('click', () => window.location.reload());
