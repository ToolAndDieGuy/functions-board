import { bundledGraph, clearOf, COLG, drawnLong, esc, extent, findBundles, fitInFrame, frameKeys, frameMembers, HELPER_DOMAINS, jobKey, layBig, layPack, layRun, layUnpack, longArrows, NH, NW, P, routeBig, ROWG, setCurved, T, trayGrid, trayRects, uid } from '../lib/index.js';

export const layoutPart = {
    /* ======================================================================================================
       part: layout: where the boxes go: which are shown (the filters, connectors, lookup tables), the automatic layout,
       frames and trays in it, Auto-arrange, the Layout menu and the direction. A big function's layout is worked out
       off the page first (lib/laywork.js, lib/offload.js).
       ====================================================================================================== */

    // which arrow types and kinds of box show, per function (7.2); outside and related default to the global choice
    _flt(label) {
      const u = this._data.ui, f = (u.filters && u.filters[label]) || {};
      const on = (k) => f[k] !== false;
      return { trigger: on('trigger'), condition: on('condition'), source: on('source'), action: on('action'), call: on('call'),
        outside: f.outside != null ? !!f.outside : u.outside !== false, suggest: f.suggest != null ? !!f.suggest : u.suggest !== false,
        bundles: f.bundles != null ? !!f.bundles : u.bundles !== false,
        // 0.37.0: the function's Edit panel suggests each other part's main values (on unless the person hides them)
        tunesug: f.tunesug !== false,
        // 0.30.0: a lookup table's arrows drawn only for the box selected (off unless the person turns it on)
        lookups: f.lookups != null ? !!f.lookups : u.lookups === true,
        // 0.30.0: long arrows as references at their two ends (off unless the person turns it on)
        connectors: f.connectors != null ? !!f.connectors : u.connectors === true };
    },
    _setFlt(label, key, val) {
      const u = this._data.ui;
      u.filters = Object.assign({}, u.filters || {}, { [label]: Object.assign({}, (u.filters || {})[label] || {}, { [key]: val }) });
      this._save();
    },
    _visibleKeys() {
      const m = this._model, s = new Set();
      if (!m) return s;
      const f = this._flt(m.label);
      // an outside or related box is only there for its arrows: it goes when all of them are filtered out
      const shown = new Set();
      m.edges.forEach((e) => { if (f[e.role] !== false) { shown.add(e.from); shown.add(e.to); } });
      m.nodes.forEach((n, k) => {
        if (n.kind === 'outside' && (!f.outside || !shown.has(k))) return;
        if (n.kind === 'suggest' && (!f.suggest || !shown.has(k))) return;
        s.add(k);
      });
      // a section open (0.30.0): its pieces, and the boxes outside it they're wired to (its ports)
      const sv = this._secViewKeys(s);
      return sv || s;
    },
    // the arrows drawn. With lookups on (0.30.0), an arrow that only comes from a variables table (e.lookup) is left out
    // unless one of its ends is the box selected; o.layout leaves them all out (Auto-arrange makes no room for them),
    // o.all keeps them all (what's spoken, and moving between boxes with the keyboard)
    // With connectors on (0.30.0), a long arrow (_longIds) is drawn only while an end is selected, it's lit (a chain,
    // a run from the debugger or the sandbox) or live; o.keepLong keeps them (the chain lit from a box follows them)
    _visEdges(o) {
      const m = this._model;
      if (!m) return [];
      const vis = this._visibleKeys(), f = this._flt(m.label), all = !!(o && o.all), look = f.lookups && !all, sel = o && o.layout ? null : this._sel;
      const cx = f.connectors && !all && !(o && o.keepLong), now = Date.now(), lay = !!(o && o.layout);
      const shown = (e) => !lay && (e.from === sel || e.to === sel || this._focusEdges.has(e.id) || (this._liveE.get(e.id) || 0) > now);
      // laid out: only what's long on the graph is left out (what's long where the boxes are now is drawn so)
      const long = cx ? (lay ? ((L) => (e) => L.has(e.id))(this._longIds()) : this._isLong()) : null;
      return m.edges.filter((e) => vis.has(e.from) && vis.has(e.to) && f[e.role] !== false && !(look && e.lookup && e.from !== sel && e.to !== sel)
        && !(long && long(e) && !shown(e)));
    },
    // whether an arrow is long: on the graph (_longIds), or where its boxes are now (drawn far against the flow: across
    // the fold of a wide function, or between boxes moved by hand)
    _isLong() {
      const m = this._model, L = this._longIds(), V = this._vert(), pitch = V ? NH + ROWG : NW + COLG;
      return (e) => { if (L.has(e.id)) return true; const a = m.nodes.get(e.from), b = m.nodes.get(e.to); return !!a && !!b && a.x != null && b.x != null && drawnLong(a, b, V, pitch); };
    },
    _cxOn() { return !!this._model && this._flt(this._model.label).connectors; },
    // a connector's other end: selected (so its arrows are drawn) and brought to the middle of the board
    _cxGo(k) {
      if (!this._model || !this._model.nodes.has(k)) return;
      this._select(k);
      this._centerOn(k);
      const el = this._els.get(k);
      if (el) { this._roveKey = k; el.focus({ preventScroll: true }); }
    },
    // the long arrows of the function as it's shown (lookups left out when they are), worked out once per shape, on
    // what Auto-arrange lays out: the same boxes in the same order, the bundles as one box each. Taking the long
    // arrows away can make others long (a loop closed another way), so again on what's left until none are: then
    // every arrow Auto-arrange lays out is short in its own columns
    _longIds() {
      const m = this._model, f = this._flt(m.label), vis = this._visibleKeys();
      const sig = [m.edges.length, vis.size, f.lookups, f.bundles, f.trigger, f.condition, f.source, f.action, f.call].join('|');
      if (this._longMemo && this._longMemo.m === m && this._longMemo.sig === sig) return this._longMemo.set;
      const keys = [...vis].filter((k) => !k.startsWith('tool:')).sort((a, b) => this._sortKey(a).localeCompare(this._sortKey(b)));
      const all = this._visEdges({ layout: true, keepLong: true }).filter((e) => e.role !== 'tool'), set = new Set();
      for (let round = 0; round < 6; round++) {
        const left = all.filter((e) => !set.has(e.id)), B = this._bundlesOf(keys, left);
        const G = B.length ? bundledGraph(keys, left, B) : { keys, edges: left };
        const L = longArrows(G.keys, G.edges);
        if (!L.size) break;
        G.edges.forEach((e) => { if (L.has(e.id)) (e.of || [e]).forEach((x) => set.add(x.id)); });
      }
      this._longMemo = { m, sig, set };
      return set;
    },
    // a box's long arrows: [{ k, out }], the box at the other end and whether the arrow leaves this one
    _cxOf(key) {
      if (!this._cxOn()) return [];
      const long = this._isLong();
      return this._visEdges({ keepLong: true }).filter((e) => (e.from === key || e.to === key) && long(e)).map((e) => ({ k: e.from === key ? e.to : e.from, out: e.from === key }));
    },
    _lookupsOn() { return !!this._model && this._flt(this._model.label).lookups; },
    _lookNames(keys) { const ns = keys.map((k) => this._boxName(k)); return ns.length > 8 ? T('and_more_2', { names: ns.slice(0, 8).join(', '), n: ns.length - 8 }) : ns.join(', '); },
    _kindHead(k) {
      const n = this._model.nodes.get(k);
      const kind = n.kind === 'tool' ? T('tests_and_monitors') : n.kind === 'nodered' ? T('node_red_flows') : n.kind === 'suggest' ? T('related_2') : n.kind === 'outside' ? T('outside_items') : n.domain === 'automation' ? T('automations') : n.domain === 'script' ? T('scripts')
        : this._scopeOf(k) === 'helpers' ? T('helpers') : n.domain === 'device' ? T('devices') : T('other');
      // lookups on (0.30.0): one whose only arrows are a table's isn't one with no arrows
      if (this._lookupsOn() && this._model.edges.some((e) => e.lookup && (e.from === k || e.to === k))) return T('looked_up_only', { kind });
      if (this._cxOn() && this._cxOf(k).length) return T('only_long_arrows', { kind });
      return T('with_no_arrows', { kind });
    },
    _sortKey(k) {
      const n = this._model.nodes.get(k);
      const r = n.kind === 'member' ? (n.domain === 'automation' ? 0 : n.domain === 'script' ? 1 : HELPER_DOMAINS.has(n.domain) ? 2 : 3)
        : n.kind === 'suggest' || n.kind === 'nodered' ? 4 : n.kind === 'tool' ? 6 : 5;
      // (a topic's box called by its device keeps the place it had by its topic)
      return r + ':' + (n.device ? k.slice(5) : String(n.name)).toLowerCase();
    },

    // what _place lays out, read from the model and the layout (nothing changed): also asked ahead of it (_layWarm)
    _placeIn() {
      setCurved(this._data.ui.curved === true);
      const m = this._model, L = this._layout(m.label), vis = this._visibleKeys();
      // test buttons and monitor boxes (Phase 9) take no part in the layout: adding one moves nothing else
      const tools = [...vis].filter((k) => k.startsWith('tool:')), E = this._visEdges({ layout: true }).filter((e) => e.role !== 'tool');
      const keys = [...vis].filter((k) => !k.startsWith('tool:')).sort((a, b) => this._sortKey(a).localeCompare(this._sortKey(b)));
      // (0.30.0) a section open has places of its own for what it shows (_nodesOf)
      // (0.30.0) a folded section's pieces aren't laid out: its box is, with their arrows merged into its own
      const into = this._secInto(), secIds = [...new Set(into.values())];
      const P = this._nodesOf(L), saved = keys.filter((k) => P[k] && !into.has(k)), fresh = keys.filter((k) => !P[k] && !into.has(k)), keep = new Set(L.keep || []);
      // after Auto-arrange with boxes kept in place, everything else is laid out together, clear of the kept boxes
      const around = saved.length && fresh.length && saved.every((k) => keep.has(k));
      const V = L.dir === 'down';
      const E2 = into.size ? this._secMerge(E, into) : E, freshS = new Set(fresh.concat(secIds));
      const lay = (around ? fresh : keys.filter((k) => !into.has(k))).concat(secIds), layE = E2.filter((e) => !around || (freshS.has(e.from) && freshS.has(e.to)));
      return { m, L, tools, E, keys, into, secIds, P, saved, fresh, keep, around, V, E2, lay, layE };
    },
    _place() {
      const { m, L, tools, E, keys, into, secIds, P, saved, fresh, around, V, lay, layE } = this._placeIn();
      const auto = this._layered(lay, layE, V);
      let dx = 0, dy = 0;
      if (around) {
        const sz = (k) => m.nodes.get(k), kb = saved.map((k) => [P[k].x, P[k].y, P[k].x + sz(k).w, P[k].y + sz(k).h]);
        const ab = fresh.map((k) => { const a = auto.get(k); return [a.x, a.y, a.x + sz(k).w, a.y + sz(k).h]; });
        const ext = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
        const K = ext(kb), A = ext(ab), clear = (ox, oy) => !ab.some((a) => kb.some((b) => a[0] + ox < b[2] + 40 && a[2] + ox + 40 > b[0] && a[1] + oy < b[3] + 40 && a[3] + oy + 40 > b[1]));
        const shape = (ox, oy) => { const w = Math.max(K[2], A[2] + ox) - Math.min(K[0], A[0] + ox), h = Math.max(K[3], A[3] + oy) - Math.min(K[1], A[1] + oy); return Math.abs(Math.log(w / h / 1.7)); };
        const tries = [[K[0] - A[0], K[1] - A[1]], [K[2] + 120 - A[0], K[1] - A[1]], [K[0] - A[0], K[3] + 120 - A[1]]];
        const ok = tries.filter(([ox, oy]) => clear(ox, oy));
        [dx, dy] = clear(...tries[0]) ? tries[0] : (ok.length ? ok : tries.slice(1)).sort((p, q) => shape(...p) - shape(...q))[0];
      } else if (saved.length && fresh.length) {
        dy = Math.max(...saved.map((k) => P[k].y + m.nodes.get(k).h)) + 100 - Math.min(...fresh.map((k) => auto.get(k).y));
        dx = Math.min(...saved.map((k) => P[k].x)) - Math.min(...fresh.map((k) => auto.get(k).x));
      }
      this._autoPos = new Map();
      // (0.28.0) where the layout put each bundle's tray, for the arrows' waypoints
      auto.forEach((a, k) => { if (k.startsWith('bundle:')) this._autoPos.set(k, [Math.round(a.x + dx), Math.round(a.y + dy)]); });
      // (0.30.0) right after Auto-arrange, a folded section goes where its box was laid out, its pieces moved with it
      if (this._secArranged) {
        this._secArranged = false;
        secIds.forEach((sid) => {
          const a = auto.get(sid), f = L.frames.find((g) => 'sec:' + g.id === sid);
          if (!a || !f) return;
          const x = Math.round(a.x + dx), y = Math.round(a.y + dy), mx = x - f.x, my = y - f.y;
          f.section.members.forEach((q) => { if (P[q]) P[q] = { x: P[q].x + mx, y: P[q].y + my }; });
          f.x = x; f.y = y;
          this._autoPos.set(sid, [x, y]);
        });
      }
      keys.forEach((k) => {
        const n = m.nodes.get(k), p = P[k];
        if (p) { n.x = p.x; n.y = p.y; return; }
        // a piece of a folded section without a place of its own yet: at the section's corner
        if (into.has(k)) { const f = L.frames.find((g) => 'sec:' + g.id === into.get(k)); n.x = f ? f.x : 0; n.y = f ? f.y : 0; return; }
        const a = auto.get(k);
        n.x = Math.round(a.x + dx); n.y = Math.round(a.y + dy);
        this._autoPos.set(k, [n.x, n.y]);
      });
      // a box new to an arranged function goes next to its most connected neighbour (7.4)
      if (!around && saved.length && fresh.length) {
        const placed = saved.map((k) => m.nodes.get(k));
        const overlaps = (n) => placed.some((o) => o !== n && n.x < o.x + o.w + 20 && n.x + n.w + 20 > o.x && n.y < o.y + o.h + 14 && n.y + n.h + 14 > o.y);
        fresh.forEach((k) => {
          const n = m.nodes.get(k), score = new Map();
          E.forEach((e) => {
            const other = e.from === k ? e.to : e.to === k ? e.from : null;
            // what it sets off counts double: an input reads best just left of what it triggers
            if (other && placed.includes(m.nodes.get(other))) score.set(other, (score.get(other) || 0) + (e.from === k && e.role === 'trigger' ? 2 : 1));
          });
          const best = [...score.entries()].sort((x, y) => y[1] - x[1])[0];
          if (best) {
            const b = m.nodes.get(best[0]), after = E.some((e) => e.from === best[0] && e.to === k);
            if (V) {
              // top to bottom: under what sets it off, over what it sets off
              n.y = Math.round(after ? b.y + b.h + 70 : b.y - n.h - 70); n.x = b.x;
              for (let i = 0; i < 40 && overlaps(n); i++) n.x += n.w + 20;
            } else {
              n.x = Math.round(after ? b.x + b.w + 80 : b.x - n.w - 80); n.y = b.y;
              for (let i = 0; i < 40 && overlaps(n); i++) n.y += n.h + 14;
            }
            this._autoPos.delete(k);
          }
          placed.push(n);
        });
      }
      // a tool box sits where it was put; one without a place (from another board, say) goes next to what it is for
      const all = keys.map((k) => m.nodes.get(k));
      tools.forEach((k) => {
        const n = m.nodes.get(k), p = L.nodes[k];
        if (p) { n.x = p.x; n.y = p.y; all.push(n); return; }
        const t = n.tool, tgt = m.nodes.get(t.type === 'inject' ? t.test && t.test.target : t.target);
        const hit = () => all.some((o) => n.x < o.x + o.w + 16 && n.x + n.w + 16 > o.x && n.y < o.y + o.h + 12 && n.y + n.h + 12 > o.y);
        if (tgt) { n.x = t.type === 'inject' ? tgt.x - n.w - 70 : tgt.x; n.y = t.type === 'inject' ? tgt.y : tgt.y + tgt.h + 30; }
        else { n.x = Math.min(0, ...all.map((o) => o.x)) - n.w - 80; n.y = Math.min(0, ...all.map((o) => o.y)); }
        for (let i = 0; i < 40 && hit(); i++) n.y += n.h + 12;
        all.push(n);
      });
      // the automatic layout's waypoints for arrows that skip columns, where both ends are still where it put them
      // (in the turned frame for top to bottom, where a real shift right is a shift down)
      this._routes = new Map([...(auto.routes || new Map())].map(([id, pts]) => [id, pts.map((p) => (V ? [p[0] + dy, p[1] + dx, p[2]] : [p[0] + dx, p[1] + dy, p[2]]))]));
      // a heading over unwired boxes stays only while none of them has been moved by hand
      this._heads = (auto.heads || []).filter((h) => h.keys.every((k) => !L.nodes[k])).map((h) => ({ x: Math.round(h.x + dx), y: Math.round(h.y + dy), text: h.text }));
    },
    _routeFor(e, sd) {
      const r = this._routes && this._routes.get(e.id);
      if (!r || sd[0] !== 'r' || sd[1] !== 'l') return null;
      const at = (k) => { const p = this._autoPos && this._autoPos.get(k), n = this._model.nodes.get(k) || (this._trays || []).find((t) => t.id === k); return p && n && Math.round(n.x) === p[0] && Math.round(n.y) === p[1]; };
      return at(e.from) && at(e.to) ? r : null;
    },
    // Auto-arrange: every box goes where the automatic layout puts it, boxes you moved by hand included, except
    // those you chose to keep in place
    _arrangeData(label) {
      const L = this._layout(label), keep = new Set(L.keep || []), nodes = {};
      const m = this._model;
      // (0.30.0) with only folded sections, they're laid out as boxes with the rest (_place, after this), their pieces
      // kept where they are in them
      const folded = m && m.label === label ? this._secFoldedIds() : new Set();
      if ((L.frames || []).length && L.frames.every((f) => folded.has(f.id))) {
        const into = this._secInto();
        Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k) || into.has(k)) nodes[k] = p; });
        L.nodes = nodes;
        this._secArranged = true;
        return;
      }
      // (0.23.1) with frames on the open function, Arrange keeps each framed box in its frame
      if ((L.frames || []).length && m && m.label === label) { this._arrangeFramed(L, keep); return; }
      Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k)) nodes[k] = p; });
      L.nodes = nodes;
    },
    // the boxes on the board as they are now, and the arrows between the ones laid out (not test boxes)
    _boxesNow() {
      const m = this._model, vis = [...this._visibleKeys()].filter((k) => !k.startsWith('tool:'));
      return vis.map((k) => { const n = m.nodes.get(k); return { k, x: n.x, y: n.y, w: n.w, h: n.h }; });
    },
    // into (0.30.0): boxes standing for others (a folded section's box for its pieces), their arrows merged
    _layOut(keys, into) {
      const m = this._model, L = this._layout(m.label), E0 = this._visEdges({ layout: true }).filter((e) => e.role !== 'tool');
      const ks = new Set(keys), E = into && into.size ? this._secMerge(E0, into) : E0;
      return this._layered(keys, E.filter((e) => ks.has(e.from) && ks.has(e.to)), L.dir === 'down');
    },
    // (0.28.0) bundles: boxes wired exactly alike, shown together in a tray with one arrow for each link they share
    _bundleOn() { return !!this._model && this._flt(this._model.label).bundles !== false; },
    _bundlesOf(keys, edges) { return this._bundleOn() ? findBundles(keys.filter((k) => !k.startsWith('tool:')), edges.filter((e) => e.role !== 'tool')) : []; },
    // the automatic layout with each bundle laid out as one box (its tray, its boxes in a grid in it), its boxes then
    // put in their places
    _layered(keys, edges, vert) {
      const c = this._layCall(keys, edges, vert), key = jobKey(c.job);
      // (0.37.0) kept by what it was worked out from: the same boxes, arrows, sizes and switches are not laid out twice
      const r = this._lays.get(key) || this._lays.set(key, layRun(c.job));
      return c.done(layUnpack(r));
    },
    // the layout a call comes to, as a job (lib/laywork.js), and what to make of its answer
    _layCall(keys, edges, vert) {
      const m = this._model, size = (k) => m.nodes.get(k) || this._secSize(k), kind = (k) => (m.nodes.has(k) ? this._kindHead(k) : ''), B = this._bundlesOf(keys, edges);
      if (!B.length) return { job: layPack(keys, edges, size, kind, vert), done: (auto) => auto };
      const G = bundledGraph(keys, edges, B), grids = new Map(B.map((b) => [b.id, trayGrid(b.members, size, vert)]));
      return {
        job: layPack(G.keys, G.edges, (k) => grids.get(k) || size(k), (k) => (grids.has(k) ? '' : kind(k)), vert),
        done: (auto) => {
          B.forEach((b) => {
            const p = auto.get(b.id), g = grids.get(b.id);
            if (p) b.members.forEach((k) => { const [gx, gy] = g.at.get(k); auto.set(k, { x: p.x + gx, y: p.y + gy }); });
          });
          return auto;
        },
      };
    },
    // ---- big functions: the layout worked out off the page first (0.37.0)
    // the worker may be used (it hasn't failed here; a test can say never, or always for a small function too)
    _offOn() { return !this._off.broken && this._offMode !== 'never'; },
    _layIsBig(job) { return this._offMode === 'always' || layBig(job); },
    _routeIsBig(job) { return this._offMode === 'always' || routeBig(job); },
    // a job's layout asked of the worker, unless it is kept, small, or already on its way: a promise that it's kept
    // (the page's own call then finds it), or null when there is nothing to wait for
    _layAhead(job) {
      const key = jobKey(job);
      if (this._lays.has(key) || !this._layIsBig(job) || !this._offOn()) return null;
      if (this._layFlight.has(key)) return this._layFlight.get(key);
      const p = this._ha.soft(this._off.run('lay', job), 'layout', false).then((r) => {
        this._layFlight.delete(key);
        if (r) this._lays.set(key, r);
        // (it failed there: it is worked out here from now on, where its error shows as it always did)
        else if (r === false) this._offMode = 'never';
      });
      this._layFlight.set(key, p);
      return p;
    },
    // what _place is about to lay out, asked ahead: null when it needs no waiting for
    _layWarm() {
      if (!this._model || !this._offOn()) return null;
      const i = this._placeIn();
      return this._layAhead(this._layCall(i.lay, i.layE, i.V).job);
    },
    // ... for a model about to be shown (the open function's stays on the board meanwhile)
    _layWarmFor(model) {
      const was = this._model;
      this._model = model;
      try { return this._layWarm(); } finally { this._model = was; }
    },
    // place the boxes (then: _place and what follows it) now, or, when a big layout has to be worked out first, once
    // it is in; the board answers meanwhile. A promise while it waits (its button is busy), so nothing asked twice.
    _placeSoon(then) {
      const m = this._model, w = this._layWarm();
      if (!w) return then();
      this._layWait(true);
      return w.then(() => { this._layWait(false); if (this._model === m && this.isConnected) return then(); return undefined; });
    },
    _layWait(on) {
      this._layWaits = Math.max(0, (this._layWaits || 0) + (on ? 1 : -1));
      const el = this._$.loading, busy = this._layWaits > 0;
      if (busy) { el.textContent = T('laying_out'); el.hidden = false; }
      else if (el.textContent !== T('reading_configs')) { el.textContent = T('reading_configs'); el.hidden = true; }
    },
    // the trays as the boxes are now, and the arrows with each tray's members' arrows as one
    _bundleArrows(E) {
      // bundles from the arrows laid out (a box selected doesn't leave its tray for the lookups it shows)
      // (0.30.0) a folded section's pieces are one box: bundles are found among the rest, the section's box with them
      const m = this._model, vis = [...this._visibleKeys()], into = this._secInto(), secT = this._secTrays();
      const rest = into.size ? vis.filter((k) => !into.has(k)) : vis, base = this._lookupsOn() || this._cxOn() ? this._visEdges({ layout: true }) : E;
      // (bundles among the rest are found with the section's box standing for its pieces: thirty settings read by a
      // piece in it are still wired alike)
      const B = into.size ? this._bundlesOf(rest.concat(secT.map((t) => t.id)), this._secMerge(base, into)).filter((x) => !x.members.some((k) => k.startsWith('sec:'))) : this._bundlesOf(rest, base);
      const trays = (B.length ? trayRects(B, (k) => m.nodes.get(k), rest.map((k) => m.nodes.get(k)).concat(secT)) : []).concat(secT);
      this._trays = trays;
      this._trayOf = new Map(trays.flatMap((t) => t.members.map((k) => [k, t.id])));
      return trays.length ? bundledGraph(vis, E, trays).edges.filter((e) => e.from !== e.to) : E;
    },
    _trayTitle(t) {
      const n = t.members.length, l = t.links.length === 1 ? t.links[0] : null;
      if (!l) return P('bdl_n', n);
      const name = String(l.other).startsWith('sec:') ? this._secName(l.other) : this._nameOf(l.other), reads = l.role === 'condition' || l.role === 'source';
      if (l.dir === 'out') return l.role === 'trigger' ? P('bdl_start', n, { name }) : reads ? P('bdl_read_by', n, { name }) : l.role === 'call' ? P('bdl_run', n, { name }) : P('bdl_change', n, { name });
      return l.role === 'trigger' ? P('bdl_started_by', n, { name }) : reads ? P('bdl_reading', n, { name }) : l.role === 'call' ? P('bdl_run_by', n, { name }) : P('bdl_changed_by', n, { name });
    },
    _renderTrays() {
      const el = this._$.trays;
      if (!el) return;
      const L = this._model && this._layout(this._model.label), trays = (this._trays || []).filter((t) => !t.sec);
      // a tray kept as a frame (the frame holds just its boxes) is the frame: drawn without its own border
      const fm = L && L.frames.length ? [...frameMembers(L.frames, this._boxesNow()).values()].map((ks) => ks.slice().sort().join('|')) : [];
      el.innerHTML = trays.map((t) => {
        const id = esc(t.id), title = esc(this._trayTitle(t)), framed = fm.includes(t.members.slice().sort().join('|'));
        return `<div class="tray${framed ? ' framed' : ''}" data-bid="${id}" style="left:${+t.x}px;top:${+t.y}px;width:${+t.w}px;height:${+t.h}px">`
          + (framed ? '' : `<div class="bhead" data-bid="${id}" title="${T('bdl_head_t')}"><span class="btitle">${title}</span>`
          + (this._ver ? '' : `<button class="bkeep" data-act="bdl-frame" data-bid="${id}" title="${T('keep_as_frame_t')}" aria-label="${T('keep_as_frame')}: ${title}"><ha-icon icon="mdi:select-group"></ha-icon></button>`) + '</div>')
          + '</div>';
      }).join('');
    },
    // Keep as frame: a frame of the person's own where the tray is, its boxes kept where they are
    _bundleFrame(id) {
      const t = (this._trays || []).find((x) => x.id === id), m = this._model;
      if (!t || !m || this._ver) return;
      const label = m.label, L = this._layout(label), before = this._snap(label);
      this._freeze(L);
      const f = { id: uid(), title: this._trayTitle(t), x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) };
      L.frames.push(f);
      this._save(); this._renderFrames(); this._drawEdges();
      this._layoutStep(label, before, T('keep_as_frame'));
    },
    // (0.23.1) Arrange with frames: which frame each box is in is read first (its centre, the smaller frame when in
    // two); each frame's boxes are laid out inside it (the frame grows to hold them, never shrinks); the rest is laid
    // out together, clear of the frames and of boxes kept in place. Boxes not shown and kept boxes stay put.
    _arrangeFramed(L, keep) {
      // (0.30.0) a section holds its own list; a folded one is laid out as one box with the rest, its pieces moved with it
      const m = this._model, size = (k) => m.nodes.get(k) || this._secSize(k);
      const boxes = this._boxesNow(), shown = new Set(boxes.map((b) => b.k));
      const members = frameKeys(L.frames, boxes), framed = new Set([...members.values()].flat());
      const folded = this._secFoldedIds(), into = this._secInto(), open = L.frames.filter((f) => !folded.has(f.id));
      const nodes = {};
      Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k) || !shown.has(k) || into.has(k)) nodes[k] = p; });
      open.forEach((f) => {
        const ks = members.get(f.id).filter((k) => !keep.has(k));
        if (!ks.length) return;
        const r = fitInFrame(f, ks, this._layOut(ks), size);
        r.pos.forEach(([x, y], k) => { nodes[k] = { x, y }; });
        f.w = r.w; f.h = r.h;
      });
      const out = boxes.map((b) => b.k).filter((k) => !framed.has(k) && !keep.has(k)).concat(L.frames.filter((f) => folded.has(f.id)).map((f) => 'sec:' + f.id));
      if (out.length) {
        const auto = this._layOut(out, into), e = extent(out, auto, size);
        const ox = open.length ? Math.min(...open.map((f) => f.x)) : 0, oy = open.length ? Math.min(...open.map((f) => f.y)) : 0;
        const stay = boxes.filter((b) => keep.has(b.k) && !framed.has(b.k));
        const [dx, dy] = clearOf({ x: ox, y: oy, w: e.w, h: e.h }, open.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h })).concat(stay));
        out.forEach((k) => {
          const p = auto.get(k), x = Math.round(ox + p.x - e.x + dx), y = Math.round(oy + p.y - e.y + dy);
          if (!k.startsWith('sec:')) { nodes[k] = { x, y }; return; }
          // a folded section: its frame where its box goes, its pieces moved by as much
          const f = L.frames.find((g) => 'sec:' + g.id === k), mx = x - f.x, my = y - f.y;
          f.section.members.forEach((q) => { const o = nodes[q] || L.nodes[q]; if (o) nodes[q] = { x: o.x + mx, y: o.y + my }; });
          f.x = x; f.y = y;
        });
      }
      L.nodes = nodes;
    },
    // (0.23.1) Arrange inside one frame: only its boxes move, laid out inside it; the frame grows to hold them
    _arrangeFrame(id) {
      const m = this._model;
      if (!m || this._ver) return;
      const label = m.label, L = this._layout(label), f = L.frames.find((x) => x.id === id);
      if (!f) return;
      const keep = new Set(L.keep || []);
      const ks = (frameKeys(L.frames, this._boxesNow()).get(id) || []).filter((k) => !keep.has(k));
      if (!ks.length) { this._toast(T('frame_arrange_none')); return; }
      const before = this._snap(label);
      this._freeze(L);
      const r = fitInFrame(f, ks, this._layOut(ks), (k) => m.nodes.get(k));
      r.pos.forEach(([x, y], k) => { L.nodes[k] = { x, y }; });
      f.w = r.w; f.h = r.h;
      this._place(); this._render(); this._save();
      this._layoutStep(label, before, T('arrange_frame'));
    },
    // where the boxes shown are kept: the layout's, or a section open's own (0.30.0)
    _nodesOf(L) { return this._secViewStore(L) || L.nodes; },
    _arrange() {
      const label = this._model.label, before = this._snap(label);
      // a section open: its own places laid out again, nothing on the whole board moves
      // (0.37.0: a big function is laid out off the page first, _placeSoon; its button is busy meanwhile)
      if (this._secViewOn()) { this._secViewReset(); return this._placeSoon(() => { this._place(); this._freeze(this._layout(label)); this._render(); this._fit(); this._save(); this._layoutStep(label, before, T('arrange')); }); }
      this._arrangeData(label);
      return this._placeSoon(() => {
        this._place(); this._render(); this._fit(); this._save();
        this._layoutStep(label, before, T('arrange'));
      });
    },
    // Layout: frames and notes, auto-arrange and which way the function flows, what the arrows light up
    _layoutMenu(btn) {
      const arrows = { act: 'hl', icon: 'mdi:vector-polyline', text: T('arrows') + '…', title: T('arrows_what_lights_up_around') };
      if (this._ver) { this._menu(btn, [arrows], T('layout_menu')); return; }
      // (0.39.0) the function as a list has no frames, notes or places: what lights up, and what it shows
      if (this._olOn()) { this._menu(btn, [arrows, { sep: true }, ...this._showItems()], T('layout_menu')); return; }
      const V = this._vert(), chk = (on) => (on ? 'mdi:check' : 'mdi:blank');
      this._menu(btn, [
        { act: 'frame', icon: 'mdi:selection', text: T('frame'), title: T('draw_a_frame_to_group') },
        { act: 'note', icon: 'mdi:note-plus-outline', text: T('note'), title: T('add_a_note') },
        { sep: true },
        { act: 'arr-go', icon: 'mdi:auto-fix', text: T('auto_arrange_now'), title: T('auto_arrange_resets_positions_you') },
        { act: 'arr-dir', data: { dir: 'right' }, icon: chk(!V), text: T('flow_left_to_right'), title: T('flow_switch_t') },
        { act: 'arr-dir', data: { dir: 'down' }, icon: chk(V), text: T('flow_top_to_bottom'), title: T('flow_switch_t') },
        { sep: true },
        arrows,
        // what the board shows (0.24.0: moved here from the Key, which only explains the board's marks now)
        { sep: true },
        ...this._showItems(),
      ], T('layout_menu'));
    },
    _showItems() {
      const u0 = this._data.ui, u = this._model ? Object.assign({}, u0, this._flt(this._model.label)) : u0, nr = this._nrState();
      const items = [
        { act: 'show-tog', data: { tog: 'outside' }, checked: !!u.outside, text: T('show_outside_items') },
        { act: 'show-tog', data: { tog: 'suggest' }, checked: !!u.suggest, text: T('show_related_suggestions') },
        { act: 'show-tog', data: { tog: 'bundles' }, checked: !!u.bundles, text: T('show_bundles'), title: T('show_bundles_t') },
        { act: 'show-tog', data: { tog: 'lookups' }, checked: !!u.lookups, text: T('show_lookups'), title: T('show_lookups_t') },
        { act: 'show-tog', data: { tog: 'connectors' }, checked: !!u.connectors, text: T('show_connectors'), title: T('show_connectors_t') },
        { act: 'nr-tog', checked: u0.nodered === true, text: T('show_node_red_flows'), title: T('reads_your_node_red_app') },
        { act: 'tight', checked: !!u0.tight, text: T('tight'), title: T('tight_t') },
      ];
      // Node-RED switched on but not read: why, and the way to let the board in
      if (u0.nodered === true && nr && nr.err) items.push(nr.need ? { act: 'nr-open', icon: 'mdi:login', text: T('open_node_red'), title: nr.err } : { icon: 'mdi:alert-circle-outline', text: nr.err, disabled: true });
      return items;
    },
    // what the board shows: outside items, related suggestions (for the function open, or the default)
    _setShow(key, on) {
      if (this._model) this._setFlt(this._model.label, key, on);
      else { this._data.ui[key] = on; this._save(); }
      if (key === 'suggest') this._open(this._data.ui.current, true);
      else if (this._model) this._placeSoon(() => { this._place(); this._render(); });
      // lookups on: the boxes stay where they are until Auto-arrange lays them out without those arrows
      if (key === 'lookups' || key === 'connectors') this._renderLegend();
      if (key === 'connectors' && on && this._model && this._longIds().size) this._toast(T('connectors_on'), [{ text: T('auto_arrange_now'), fn: () => this._arrange() }]);
      if (key === 'lookups' && on && this._model && this._model.edges.some((e) => e.lookup)) this._toast(T('lookups_on'), [{ text: T('auto_arrange_now'), fn: () => this._arrange() }]);
      this._refreshHl();
    },
    // a new direction lays the whole function out again: boxes kept in place are let go too, since where they were
    // kept makes no sense turned a quarter turn. Undo puts the direction, the places and what was kept back
    _setDir(dir) {
      const label = this._model.label, L = this._layout(label), want = dir === 'down' ? 'down' : 'right';
      if ((L.dir || 'right') === want) return;
      const before = this._snap(label), kept = (L.keep || []).length;
      L.dir = want;
      L.keep = [];
      L.nodes = {};
      return this._placeSoon(() => {
        this._place(); this._render(); this._fit(); this._save();
        this._layoutStep(label, before, want === 'down' ? T('flow_top_to_bottom') : T('flow_left_to_right'));
        this._toast(kept ? P('flow_switched_kept', kept) : T('flow_switched'), [{ text: T('undo'), fn: this._undoLast() }]);
      });
    },

    // moving a box by hand keeps every other box where it is now too: the function is arranged by hand from then
    // on, until Auto-arrange
    _freeze(L) {
      const m = this._model;
      const N = this._nodesOf(L);
      this._visibleKeys().forEach((k) => { const n = m.nodes.get(k); if (n && !N[k] && !k.startsWith('tool:')) N[k] = { x: n.x, y: n.y }; });
    },
};
