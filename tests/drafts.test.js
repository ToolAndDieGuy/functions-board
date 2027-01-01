// What is edited and not deployed yet (lib/drafts.js, 0.39.2): kept by the integration, one change after another, never over what another device
// did since, and never lost by the connection. The integration here answers as undeployed.py does (tests/backend/test_undeployed.py holds that).
const { check } = require('./lib/check');
const { Drafts } = require('./lib/board-lib.js');

const row = (n) => ({ kind: 'logic', dom: 'automation', id: 'a', name: 'Night light', label: 'garage', base: { n: 0 }, draft: { n }, stale: false });
function made(more = {}) {
  const home = { items: {}, n: 0, asked: [], down: false, full: false }, said = { changed: [], theirs: [], full: [] };
  const mk = (on = true) => {
    let due = null;
    const d = new Drafts(Object.assign({
      ask: async (m) => {
        if (home.down) throw new Error('gone');
        home.asked.push(m);
        if (m.type === 'functions_board/undeployed') return { items: JSON.parse(JSON.stringify(home.items)) };
        const now = home.items[m.entity_id] || null;
        if ((now ? now.n : null) !== m.on && (now || m.draft)) return { done: false, now };
        if (!m.draft) { delete home.items[m.entity_id]; return { done: true, n: null }; }
        if (home.full) return { done: false, why: 'too_many' };
        home.items[m.entity_id] = Object.assign({}, m.draft, { n: ++home.n });
        return { done: true, n: home.n };
      },
      on: () => on, after: (name, ms, fn) => { due = fn; }, client: () => 'me', changed: (k) => said.changed.push(...k), theirs: (l) => said.theirs.push(...l.map((x) => x.draft.n)), full: (x) => said.full.push(x.name),
    }, more));
    // (the board's clock, by hand: what is waiting is done)
    d.go = async () => { const f = due; due = null; if (f) await f(); };
    return d;
  };
  return { home, said, mk };
}

(async () => {
  const { home, said, mk } = made(), a = mk(), b = mk(), K = 'automation.night';
  a.set(K, row(1)); a.set(K, row(2)); await a.go();
  check('kept a moment after the last change, once, with nothing of the page\'s own', home.asked.length === 1 && home.items[K].draft.n === 2 && !('stale' in home.items[K]), home);
  a.set(K, Object.assign(a.get(K), { stale: true })); await a.go();
  check('the same again isn\'t told', home.asked.length === 1, home.asked.length);
  await b.read();
  check('another device has it', b.get(K).draft.n === 2 && b.get(K).key === K && said.changed.join() === K, said);
  b.set(K, row(3)); await b.go();
  a.set(K, row(4)); await a.go();
  check('changed there since: theirs is taken in and not written over, and that is said of what gave way', home.items[K].draft.n === 3 && a.get(K).draft.n === 3 && said.theirs.join() === '4', { home, said });
  a.set(K, row(5)); await a.go();
  check('... and the next change is on theirs', home.items[K].draft.n === 5, home.items);
  home.down = true;
  a.delete(K); await a.go();
  check('the connection gone: it is still to be told', a.due.has(K) && !!home.items[K], [...a.due]);
  await b.read().catch(() => null);
  home.down = false;
  await a.go();
  check('... and is, by itself, once it is back', !home.items[K] && !a.due.size, home.items);
  await b.read();
  check('let go of on one, it is gone on the other', !b.has(K), [...b.keys()]);
  a.set('automation.out', Object.assign(row(7), { gone: true })); await a.go(); await b.read();
  check('0.39.2 one that is to be deleted is that on another device too, with what was edited of it', b.get('automation.out').gone === true && b.get('automation.out').draft.n === 7, b.get('automation.out'));
  a.delete('automation.out'); await a.go();
  a.set(K, row(6));
  home.items[K] = Object.assign(row(9), { n: ++home.n });
  await a.read();
  check('what is on its way isn\'t taken for what the home has', a.get(K).draft.n === 6, a.get(K));
  await a.go();
  home.full = true; said.full.length = 0;
  a.set('automation.other', row(1)); await a.go(); a.set('automation.other', row(2)); await a.go();
  check('no room for it: it stays here, and that is said once', a.get('automation.other').draft.n === 2 && said.full.length === 1, said);
  const alone = mk(false), n = home.asked.length;
  alone.set(K, row(1)); await alone.go(); await alone.flush();
  check('an integration that keeps none: they are this page\'s alone', alone.has(K) && home.asked.length === n, home.asked.length);
})();
