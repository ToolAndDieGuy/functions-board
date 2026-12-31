// Runs before anything of Home Assistant's in each of its screens in the demo (the one in the page, and an editor the board opens inside it). A
// screen thinks it is at its server's address: its socket, its requests, its storage and what it opens are led to the home in the page from here.
// The page that has the home is the topmost one (main.js, `demo`).
(() => {
  const demo = window.top.demo, BASE = new URL('../', document.currentScript.src).pathname, screen = (to) => `${BASE}ha/?to=${encodeURIComponent(to)}`;
  window.__demo = true;
  if (window.parent === window.top) window.name = 'ha-main-window';

  // its websocket: signed in here, as there is nobody else
  class HomeSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
    readyState = 0; bufferedAmount = 0; extensions = ''; protocol = ''; binaryType = 'blob';
    constructor(url) {
      super(); this.url = String(url);
      queueMicrotask(() => { this.readyState = 1; this._say('open', new Event('open')); this._got('{"type":"auth_required","ha_version":"' + demo.version + '"}'); });
      this._off = () => this.close();
      window.addEventListener('pagehide', this._off);
    }
    _say(kind, e) { this.dispatchEvent(e); const f = this['on' + kind]; if (typeof f === 'function') f.call(this, e); }
    _got(data) { if (this.readyState === 1) this._say('message', new MessageEvent('message', { data })); }
    send(text) {
      if (this.line) { this.line.send(text); return; }
      if (JSON.parse(text).type !== 'auth') return;
      this.line = demo.open((t) => this._got(t));
      queueMicrotask(() => this._got('{"type":"auth_ok","ha_version":"' + demo.version + '"}'));
    }
    close() {
      if (this.readyState > 1) return;
      this.readyState = 3; window.removeEventListener('pagehide', this._off);
      if (this.line) this.line.close();
      queueMicrotask(() => this._say('close', new CloseEvent('close', { code: 1000, wasClean: true })));
    }
  }
  window.WebSocket = HomeSocket;

  // its requests come by the service worker
  navigator.serviceWorker.addEventListener('message', async ({ data, ports }) => {
    if (!data || !data.ask) return;
    const { method, path, body, headers } = data.ask;
    ports[0].postMessage(await demo.fetch(method, path, body, headers));
  });
  navigator.serviceWorker.startMessages();
  navigator.serviceWorker.register = () => new Promise(() => {});

  // what it keeps in the browser is kept for as long as the visit
  const kept = demo.kept, storage = new Proxy({
    getItem: (k) => (kept.has(String(k)) ? kept.get(String(k)) : null), setItem: (k, v) => { kept.set(String(k), String(v)); }, removeItem: (k) => { kept.delete(String(k)); },
    clear: () => kept.clear(), key: (n) => [...kept.keys()][n] ?? null,
  }, {
    get: (o, k) => (k === 'length' ? kept.size : k in o ? o[k] : typeof k === 'string' && kept.has(k) ? kept.get(k) : undefined),
    set: (o, k, v) => { kept.set(String(k), String(v)); return true; }, deleteProperty: (o, k) => { kept.delete(String(k)); return true; },
    has: (o, k) => k in o || kept.has(String(k)), ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: (o, k) => (kept.has(String(k)) ? { value: kept.get(String(k)), writable: true, enumerable: true, configurable: true } : undefined),
  });
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });

  // what it opens: a worker's file from the demo's folder, another of its pages in a screen like this one
  const rooted = (u) => { const x = new URL(u, window.location.href); return x.origin === window.location.origin && !x.pathname.startsWith(BASE) ? x : null; };
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker { constructor(url, o) { const x = rooted(url); super(x ? `${BASE}ha${x.pathname}${x.search}` : url, o); } };
  for (const proto of [Element.prototype, ShadowRoot.prototype]) {
    const d = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
    Object.defineProperty(proto, 'innerHTML', { ...d, set(html) { d.set.call(this, typeof html === 'string' && html.includes('<iframe') ? html.replace(/(<iframe\b[^>]*?\ssrc=")(\/[^"]*)"/g, (all, a, to) => `${a}${to.startsWith(BASE) ? to : screen(to.replace(/&amp;/g, '&'))}"`) : html); } });
  }
  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', { ...src, set(u) { const x = u && !/^(blob|data|about):/.test(u) && rooted(u); src.set.call(this, x ? screen(x.pathname + x.search + x.hash) : u); } });
  const open = window.open.bind(window);
  window.open = (u, name, how) => { const x = u && rooted(u); return open(x ? `${BASE}?to=${encodeURIComponent(x.pathname + x.search)}` : u, name, how); };
  const to = new URLSearchParams(window.location.search).get('to') || '/functions';
  demo.fetch('GET', '/', null, {}).then(({ body }) => {
    window.history.replaceState(null, '', to.startsWith('/') ? to : '/functions');
    document.open();   // (which takes every listener off, so this one is put on after it)
    document.addEventListener('click', (e) => {
      const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement), x = a && a.href && a.target === '_blank' && !a.download && rooted(a.href);
      if (x) { e.preventDefault(); window.open(x.href, '_blank'); }
    });
    document.write(new TextDecoder().decode(body)); document.close();
  });
})();
