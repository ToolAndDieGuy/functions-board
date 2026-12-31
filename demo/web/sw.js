// The demo's service worker. Home Assistant's screens ask for everything at the root of their server ('/static/…', '/api/…'), and the demo is a folder
// of a website. What is a file is given from the demo's own folder; what Home Assistant answers itself is asked of the one running in the page that
// has the screen (ha/in-page.js). Nothing is kept here, and nothing goes to anyone else.
const BASE = new URL('./', self.location).pathname;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const FILES = /^\/(frontend_latest|static)\//;
const BOARD = /^\/functions_board_static(?:_v\/[^/]+)?\/(.*)$/;
const ASKED = /^\/(api|auth|manifest\.json|local)(\/|$|\?)/;

async function ask(e, path) {
  const client = await self.clients.get(e.clientId || e.resultingClientId);
  if (!client) return new Response('nobody here to answer', { status: 503 });
  const body = /^(GET|HEAD)$/.test(e.request.method) ? null : await e.request.arrayBuffer(), type = e.request.headers.get('content-type');
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => { port1.close(); done(new Response(/^(204|304)$/.test(data.status) ? null : data.body, { status: data.status, headers: data.headers })); };
    client.postMessage({ ask: { method: e.request.method, path, body, headers: type ? { 'Content-Type': type } : {} } }, [port2, ...(body ? [body] : [])]);
  });
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  // (a worker of the board's is asked for by its place in the demo's folder: in-page.js, Worker)
  const inHa = u.pathname.startsWith(BASE + 'ha/'), path = inHa ? u.pathname.slice(BASE.length + 2) : u.pathname;
  const board = BOARD.exec(path);
  if (board) e.respondWith(fetch(`${BASE}ha/board/${board[1]}`));
  else if (inHa || u.pathname.startsWith(BASE)) return;
  else if (FILES.test(path)) e.respondWith(fetch(`${BASE}ha${path}`));
  else if (ASKED.test(path)) e.respondWith(ask(e, path + u.search));
});
