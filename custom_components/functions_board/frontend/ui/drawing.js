import { arrowGeo, BADGES, cssColor, DEFS, docUrl, edgeGeom, errText, esc, focusSet, HOP, isSection, jobKey, lessMotion, orthoSides, P, portYs, PROTO, roundPath, routeApply, routePack, routeRun, setCurved, sides, T, TGT_RE, TYPE } from '../lib/index.js';

export const drawingPart = {
    /* ======================================================================================================
       part: drawing: the board drawn from the model: boxes, frames, notes, arrows, the states kept up, what is lit, traced or
       selected, the box's handle, the header and the Key. It reads and draws; what is selected and lit is core's state.
       ====================================================================================================== */

    _clearWorld() {
      ['nodes', 'frames', 'notes'].forEach((k) => { this._$[k].innerHTML = ''; });
      this._$.edges.innerHTML = '';
      this._$.frameov.hidden = true;
      this._$.framebar.hidden = true;
      this._els = new Map();
      this._olApply(true);
    },

    /* ---------- rendering ---------- */
    _render() {
      if (!this._model) return;
      if (!this._secViewOn() && !this._$.secbar.hidden) this._$.secbar.hidden = true;
      const m = this._model, vis = this._visibleKeys(), shown = this._visEdges(), f = this._flt(m.label);
      // a box with arrows, all of them filtered out, says so (7.2)
      const cnt = new Map(), vis2 = new Set();
      m.edges.forEach((e) => { if (vis.has(e.from) && vis.has(e.to) && f[e.role] === false) { cnt.set(e.from, (cnt.get(e.from) || 0) + 1); cnt.set(e.to, (cnt.get(e.to) || 0) + 1); } });
      shown.forEach((e) => { vis2.add(e.from); vis2.add(e.to); });
      m.nodes.forEach((n, k) => { n.hidden = cnt.has(k) && !vis2.has(k) ? cnt.get(k) : 0; });
      // lookups on (0.30.0): what each box looks up in a table (on the box that reads it) and is looked up by
      const lk = new Map(), lkBy = new Map();
      if (f.lookups) m.edges.forEach((e) => { if (e.lookup && vis.has(e.from) && vis.has(e.to) && f[e.role] !== false) { (lk.get(e.to) || lk.set(e.to, []).get(e.to)).push(e.from); (lkBy.get(e.from) || lkBy.set(e.from, []).get(e.from)).push(e.to); } });
      m.nodes.forEach((n, k) => { n.looks = lk.get(k) || null; n.lookedBy = lkBy.get(k) || null; });
      // connectors on (0.30.0): each box's long arrows, out and in, marked on it
      const cxs = f.connectors ? this._isLong() : null;
      m.nodes.forEach((n) => { n.cxOut = null; n.cxIn = null; });
      if (cxs) this._visEdges({ keepLong: true }).forEach((e) => { if (!cxs(e)) return; const a = m.nodes.get(e.from), b = m.nodes.get(e.to); (a.cxOut = a.cxOut || []).push(e.to); (b.cxIn = b.cxIn || []).push(e.from); });
      this._renderFrames();
      // drawn in place (0.10.0): a box still there is the same element, so the one with focus keeps it
      this._put(this._$.nodes, [...vis].map((k) => this._nodeHTML(m.nodes.get(k))).join(''));
      this._els = new Map();
      this._$.nodes.querySelectorAll('.node').forEach((el) => this._els.set(el.dataset.key, el));
      this._renderNotes();
      this._renderMons();
      this._conn = this._connText();
      this._rove(this._sel || (this._roveKey && vis.has(this._roveKey) ? this._roveKey : [...vis][0]));
      this._applyView();
      // (0.37.0) the same model as a list, when that's the view chosen
      this._olApply(true);
      this._refreshStates();
      this._applyFocus();
      this._setEmpty();
    },

    _nodeHTML(n) {
      if (n.kind === 'tool') return this._toolHTML(n);
      const b = [...n.badges].filter((x) => BADGES[x]).map((x) => `<ha-icon icon="${BADGES[x][0]}" title="${BADGES[x][1]}"></ha-icon>`).join('')
        + (n.writers > 1 ? `<span class="wr" title="${T('changed_by_automations_or_scripts', { writers: n.writers })}">&#9998;${n.writers}</span>` : '')
        + (n.prob ? `<ha-icon class="prob p-${n.prob}" icon="${n.prob === 'error' ? 'mdi:alert-circle' : 'mdi:alert'}" title="${esc(this._probTitle(n.key))}"></ha-icon>` : '')
        + (n.unref ? `<ha-icon class="unref" icon="mdi:link-variant-off" title="${T('it_may_be_used_by', { extra: n.domain === 'script' ? T('no_automation_or_script_runs') : T('no_automation_or_script_refers') })}"></ha-icon>` : '')
        + (n.hidden ? `<span class="wr hid" title="${T('its_arrows_are_hidden_by')}">${P('n_hidden', n.hidden)}</span>` : '')
        + (n.looks ? `<span class="wr lku" title="${esc(T('lookups_t', { names: this._lookNames(n.looks) }))}"><ha-icon icon="mdi:table-search"></ha-icon>${n.looks.length}<span class="srt">${esc(P('lookups_n', n.looks.length))}</span></span>` : '')
        + (n.lookedBy && !n.looks ? `<ha-icon class="lkby" icon="mdi:table-arrow-right" title="${esc(T('looked_up_by_t', { names: this._lookNames(n.lookedBy) }))}"></ha-icon>` : '')
        + (n.cxIn ? `<span class="wr cxm cxi" title="${esc(T('cx_in_t', { names: this._lookNames(n.cxIn) }))}"><ha-icon icon="mdi:arrow-collapse-right"></ha-icon>${n.cxIn.length}<span class="srt">${esc(P('cx_in_n', n.cxIn.length))}</span></span>` : '')
        + (n.cxOut ? `<span class="wr cxm cxo" title="${esc(T('cx_out_t', { names: this._lookNames(n.cxOut) }))}"><ha-icon icon="mdi:arrow-expand-right"></ha-icon>${n.cxOut.length}<span class="srt">${esc(P('cx_out_n', n.cxOut.length))}</span></span>` : '')
        + ((this._layout(this._model.label).keep || []).includes(n.key) ? `<ha-icon class="kept" icon="mdi:pin" title="${T('kept_in_place_auto_arrange')}"></ha-icon>` : '');
      const vd = this._ver && this._ver.diff ? (this._ver.diff.changed.has(n.key) ? 'chg' : this._ver.diff.only.has(n.key) ? 'only' : '') : '';
      return `<div class="node ${n.kind} d-${esc(n.domain)}${vd ? ' vd-' + vd : ''}" data-key="${esc(n.key)}" role="button" tabindex="-1" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px">`
        + (vd ? `<span class="vdtag" title="${vd === 'chg' ? T('ver_changed_t') : T('ver_only_t')}">${vd === 'chg' ? T('ver_changed_tag') : T('ver_only_tag')}</span>` : '')
        + `<span class="tag">${esc(this._tagOf(n.key))}</span> <ha-icon class="ic" icon="${esc(n.icon)}"></ha-icon> <div class="txt"><div class="name">${esc(n.name)}</div> `
        + (n.kind === 'outside' ? '' : '<div class="sub"></div>') + '</div> '
        + (b ? `<div class="badges">${b}</div>` : '')
        // the points arrows leave from (right) and enter by (left); drag from one to draw an arrow
        // (top to bottom: in by the top edge, out by the bottom one)
        + (PROTO().ortho ? (() => { const V = this._vert(), at = V ? 'left' : 'top'; return portYs(V ? n.w : n.h).map((y) => `<span class="port pl" data-y="${y - 4}" style="${at}:${y - 4}px"></span><span class="port pr" data-y="${y - 4}" style="${at}:${y - 4}px"></span>`).join(''); })() : '') + '</div>';
    },

    _renderFrames() {
      if (!this._model) return;
      const L = this._layout(this._model.label);
      if (this._selFrame && !L.frames.some((f) => f.id === this._selFrame)) { this._selFrame = null; this._frameAlone = false; }
      const heads = (this._heads || []).map((h) => `<div class="khead" style="left:${+h.x}px;top:${+h.y}px">${esc(h.text)}</div>`).join('');
      this._$.frames.innerHTML = L.frames.filter((f) => this._secFrameShown(f)).map((f) => { const id = esc(f.id), sel = f.id === this._selFrame ? ' sel' : ''; if (isSection(f)) return this._secFrameHtml(f, sel); return `<div class="frame${sel}" data-fid="${id}" style="left:${+f.x}px;top:${+f.y}px;width:${+f.w}px;height:${+f.h}px"><div class="fhead" data-fid="${id}"><span class="ftitle" data-fid="${id}" title="${T('double_click_to_rename')}">${esc(f.title)}</span><button class="fdel" data-act="fdel" data-fid="${id}" title="${T('delete_frame_keeps_what_is')}">&times;</button></div></div>`; }).join('') + heads;
      this._renderFrameOv();
    },

    _renderNotes() {
      if (!this._model) return;
      const L = this._layout(this._model.label);
      this._$.notes.innerHTML = (this._secViewOn() ? [] : L.notes).map((n) => { const id = esc(n.id); return `<div class="note" data-nid="${id}" style="left:${+n.x}px;top:${+n.y}px;width:${+n.w || 240}px"><div class="nhead" data-nid="${id}"><ha-icon icon="mdi:note-text-outline"></ha-icon><button class="ndel" data-act="ndel" data-nid="${id}" title="${T('delete_note')}">&times;</button></div><textarea class="nbody" data-nid="${id}" rows="2" placeholder="${T('write_a_note')}">${esc(n.text)}</textarea></div>`; }).join('');
      this._$.notes.querySelectorAll('textarea').forEach((t) => this._autosize(t));
    },
    _autosize(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; },

    _status(n) {
      if (n.kind === 'tool') return { text: n.tool.type === 'inject' ? T('test_button') : T('monitor') };
      if (n.kind === 'nodered') {
        const tabLabel = n.nr.tabLabel, count = P('n_nodes', n.nr.size);
        return n.nr.off ? { text: T('node_red_off', { tabLabel, count }), off: true } : { text: T('node_red_3', { tabLabel, count }) };
      }
      const tn = TYPE[n.domain] || n.domain.replace(/_/g, ' ');
      let r;
      if (n.domain === 'device') {
        const d = this._devMap.get(n.key.slice(7));
        r = { text: T('device_2', { extra: d && d.model ? ' · ' + d.model : '' }) };
      } else if (n.domain === 'service') r = { text: T('action_2', { split: n.name.split('.')[0] }) };
      else if (n.domain === 'event') r = { text: T('event') };
      else if (n.domain === 'button_press') r = { text: T('notification_button_action', { extra: n.title ? ' "' + n.title + '"' : '', key: n.key.slice(5) }) };
      else if (TGT_RE.test(n.key)) {
        const names = (n.targets || []).map((id) => { const st = this._hass.states[id]; return (st && st.attributes.friendly_name) || id; });
        r = { text: T('target', { type: TYPE[n.domain], count: P('n_entities', names.length), n: names.length ? ': ' + names.slice(0, 8).join(', ') + (names.length > 8 ? '…' : '') : '' }) };
      }
      else if (n.domain === 'mqtt') r = { text: T('mqtt_topic') };
      else {
        const st = this._stOf(n.key);
        if (!st) r = { text: T('not_found', { tn }), warn: true };
        else if (st.state === 'unavailable') r = { text: T('unavailable_2', { tn }), warn: true };
        else if (n.domain === 'automation') {
          const run = (st.attributes.current || 0) > 0;
          r = { text: `${(st.state === 'on' ? T('on') : T('off')) + (run ? T('running_3') : '')} · ${this._ranText(st)}`, off: st.state !== 'on', run };
        } else if (n.domain === 'script') {
          const run = st.state === 'on';
          r = { text: `${run ? T('running_2') : T('idle')} · ${this._ranText(st)}`, run };
        } else {
          let v;
          try { v = this._hass.formatEntityState ? this._hass.formatEntityState(st) : st.state; } catch (e) { v = st.state; }
          r = { text: tn + ' · ' + v };
        }
      }
      if (n.setN) r.text += ' · ' + P('sets_n', n.setN);
      if (n.memN) r.text += ' · ' + P('members_n', n.memN);
      if (n.kind === 'suggest') r.text = T('related', { text: r.text });
      if (this._sbxOn()) {
        // the sandbox: what runs there, and what it changed from the real state
        const eng = this._sbx.eng;
        if (/^(automation|script)\./.test(n.key)) {
          // its runs in the sandbox, not its last real run
          r.run = eng.running(n.key);
          const runs = eng.log.filter((e) => e.kind === 'run' && e.key === n.key).length, st = this._stOf(n.key);
          const on = n.domain === 'automation' ? (st && st.state === 'off' ? T('off') : T('on')) + ' · ' : '';
          r.text = on + (r.run ? T('sbx_running') : runs ? P('sbx_ran_n', runs) : T('sbx_not_run'));
          r.off = n.domain === 'automation' && !!st && st.state === 'off';
        }
        const was = this._hass.states[n.key], now = eng.changed.get(n.key);
        r.sbch = !!(now && (!was || String(was.state) !== String(now.state)));
        return r;
      }
      // a simulated state stays marked until the device or its integration reports again (9.2)
      if (this._sim.has(n.key)) {
        const st = this._hass.states[n.key];
        const at = this._simAt.get(n.key);
        if (st && st.context && st.context.id === this._sim.get(n.key)) { r.text += T('simulated_2'); r.sim = true; }
        // Home Assistant's word of the simulated state may come after its answer to setting it: until then the
        // state here is the one from before, which is no report from the device (0.9.1: this cleared the mark)
        else if (st && at && Date.parse(st.last_updated) < at) { /* not yet */ }
        else { this._sim.delete(n.key); this._simAt.delete(n.key); }
      }
      return r;
    },

    _refreshStates() {
      if (!this._model || !this._els) return;
      const m = this._model;
      // a box turned off, gone or unavailable since the board was built changes its problems: build it again
      if (m.probSig != null && !this._ver && this._probSig(m, this._hass.states) !== m.probSig) { m.probSig = null; this._clock.after('reprob', 300, () => this._open(m.label, true)); }
      this._els.forEach((el, k) => {
        const n = m.nodes.get(k);
        if (!n) return;
        const s = this._status(n);
        const sub = el.querySelector('.sub');
        if (sub && sub.textContent !== s.text) sub.textContent = s.text;
        const tip = n.name + (s.text ? ' — ' + s.text : '') + (n.kind === 'suggest' ? T('related_not_in_this_function_3') : n.kind === 'outside' ? T('outside_this_function_2') : '');
        if (el.title !== tip) el.title = tip;
        // what a screen reader says: first exactly what the box shows (so a voice command naming it finds it), then
        // what kind of box it is and what it's wired to (4.8)
        const shown = [...el.querySelectorAll('.vdtag,.tag,.name,.sub,.badges .wr')].map((x) => x.textContent.trim()).filter(Boolean).join(' ');
        const al = `${shown}${n.kind === 'suggest' ? T('related_not_in_this_function_2') : n.kind === 'outside' ? T('outside_this_function') : ''}${this._conn && this._conn.get(k) ? '. ' + this._conn.get(k) : ''}${n.prob ? '. ' + this._probTitle(k).replace(/\n/g, '. ') : ''}`;
        if (el.getAttribute('aria-label') !== al) el.setAttribute('aria-label', al);
        const pressed = String(k === this._sel);
        if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed', pressed);
        el.classList.toggle('off', !!s.off);
        el.classList.toggle('warn', !!s.warn);
        el.classList.toggle('running', !!s.run);
        el.classList.toggle('err', this._errKeys.has(k));
        el.classList.toggle('sim', !!s.sim);
        el.classList.toggle('sbch', !!s.sbch);
        // outside boxes have no state line: in the sandbox, a tag with the state
        if (this._sbxOn() && n.kind === 'outside') { const so = this._stOf(k), v = so ? this._fmtState(k, so.state) : ''; if (el.dataset.sbx !== v) el.dataset.sbx = v; }
        else if (el.dataset.sbx) delete el.dataset.sbx;
        const w = this._watching(k);
        el.classList.toggle('watching', !!w);
        if (w) { const t = 'watching' + (w.hits ? ' · ' + w.hits : ''); if (el.dataset.watch !== t) el.dataset.watch = t; } else if (el.dataset.watch) delete el.dataset.watch;
        const st = this._stOf(k);
        if (st && n.domain !== 'automation' && n.domain !== 'script' && n.kind !== 'outside') {
          const prev = this._prev.get(k);
          if (prev && prev !== st.last_changed) this._pulse(k);
          this._prev.set(k, st.last_changed);
        }
      });
      // (0.37.0) the list's rows say what the boxes say, in the same pass
      this._olStates();
      if (this._sel) {
        // the panel's actions say what the box's state allows (Turn off, Turn on)
        this._inspBarRefresh();
      }
      this._renderPause();
      // the checks' results follow the states they read (9.3); the debugger lists what the logbook leaves out (9.4)
      if (this._condKeys && this._condKeys.size) {
        const sig = [...this._condKeys].map((k) => { const s = this._hass.states[k]; return s ? s.state + s.last_changed : ''; }).join('|');
        if (sig !== this._condSig) { this._condSig = sig; this._testCondsSoon(); }
      }
      this._dbgStates();
    },

    // a big function's routes asked of the worker. The newest ask wins: one still waiting its turn gives way to it,
    // and an answer that isn't the newest's is kept but not drawn
    _routeAsk(key, job) {
      if (this._routeWant === key) return;
      this._routeWant = key;
      this._$.edges.classList.add('stale');
      this._ha.soft(this._off.run('route', job, { slot: 'route' }), 'arrows', false).then((res) => {
        if (res) this._ways.set(key, res);
        // (it failed there: worked out here from now on, where its error shows as it always did)
        else if (res === false) this._offMode = 'never';
        if (this._routeWant !== key) return;
        this._routeWant = null;
        if (res !== undefined && this._model && this.isConnected) this._drawEdges();
      });
    },
    _drawEdges() {
      const m = this._model;
      if (!m) { this._$.edges.innerHTML = ''; return; }
      setCurved(this._data.ui.curved === true);
      const E = this._bundleArrows(this._visEdges()), F = this._focus, out = [DEFS], labels = [], hits = [], now = Date.now(), PR = PROTO();
      const trayOf = new Map((this._trays || []).map((t) => [t.id, t]));
      this._renderTrays();
      this._secMark();
      this._$.board.classList.toggle('pc', !!PR.color);
      const light = !(this._hass && this._hass.themes && this._hass.themes.darkMode);
      this._$.board.classList.toggle('light', light);
      this._$.modal.classList.toggle('light', light);
      // top to bottom: the arrows are routed left to right between the boxes turned a quarter turn (proxies with x and
      // y, width and height swapped), then drawn in a group reflected across the diagonal, which turns them back.
      // Text and check marks are put outside it, at the turned-back point, so they aren't mirrored
      const V = this._vert();
      this._$.board.classList.toggle('vert', V);
      const prox = new Map(), boxOf = (k) => {
        const n = m.nodes.get(k) || trayOf.get(k);
        if (!V || !n) return n;
        if (!prox.has(k)) prox.set(k, { key: n.key, kind: n.kind, x: n.y, y: n.x, w: n.h, h: n.w });
        return prox.get(k);
      };
      const tp = (x, y) => (V ? [y, x] : [x, y]);
      // a tray is one box to the arrows: its members are inside it
      const boxes = [...this._visibleKeys()].filter((k) => !this._trayOf.has(k)).map(boxOf).concat([...trayOf.keys()].map(boxOf));
      const marks = [], condOn = this._data.ui.condres !== false, mids = new Map(), fl = this._flow && this._sbxOn() ? this._flow : null;
      const dot = fl && fl.anim && fl.steps[fl.at] ? fl.steps[fl.at].links.find((l) => l.edge) : null;
      const geo = arrowGeo(E, boxOf, PR.ortho ? orthoSides : sides);
      let dots = [];
      const chev = [];
      if (PR.ortho) {
        // (0.37.0) the routes as a job (lib/laywork.js), kept by what they were worked out from: drawn again with
        // nothing moved, they aren't worked out again. A big function's are worked out off the page: the arrows
        // drawn stay, dimmed, until the new ones are in (_routeAsk draws again then)
        const job = routePack(geo, (e) => this._routeFor(e, ['r', 'l']), boxes), jk = jobKey(job);
        let kept = this._ways.get(jk);
        if (!kept && this._routeIsBig(job) && this._offOn()) {
          // (arrows drawn for another function are not this one's to keep meanwhile)
          if (this._orthoFor !== m.label) { this._ortho = null; this._$.edges.innerHTML = ''; }
          this._routeAsk(jk, job);
          return;
        }
        if (!kept) kept = this._ways.set(jk, routeRun(job));
        this._routeWant = null;
        this._$.edges.classList.remove('stale');
        const r = routeApply(geo, kept);
        this._orthoFor = m.label;
        this._ortho = { ids: geo.map((g) => g.e.id), routes: r.routes, owners: r.owners, hops: r.hops.map((m) => [...m]), boxes: geo.map((g) => [g.e.from, g.e.to]), vert: V };
        geo.forEach((g, i) => { const rp = roundPath(r.routes[i], r.hops[i]); g.gm = { d: rp.d, mx: rp.mid[0], my: rp.mid[1] }; });
        // a bus's dots light with it
        // a branch lights with its arrow
        dots = r.dots.map((dt) => Object.assign({ lit: !F || (dt.tag == null ? geo.some((g, i) => (r.owners[i] || []).includes(dt.own) && this._focusEdges.has(g.e.id)) : this._focusEdges.has(geo[dt.ri].e.id)) }, dt));
        // each arrow's direction, on runs that go back (right to left)
        geo.forEach((g, i) => {
          const pts = r.routes[i], hi = !!F && this._focusEdges.has(g.e.id), hp = r.hops[i] || new Map();
          for (let j = 1; j < pts.length; j++) {
            const u = pts[j - 1], v = pts[j], len = u[0] - v[0];
            if (Math.abs(u[1] - v[1]) > 0.5 || len < 70) continue;
            const n = Math.max(1, Math.floor(len / 320));
            for (let q = 1; q <= n; q++) {
              let x = u[0] - (len * q) / (n + 1);
              // (not on a hop)
              (hp.get(j) || []).forEach(([h0, h1]) => { if (x > Math.min(h0, h1) - HOP - 6 && x < Math.max(h0, h1) + HOP + 6) x = Math.min(h0, h1) - HOP - 8; });
              chev.push(`<path class="chev role-${esc(g.e.role)}${F && !hi ? ' dim' : ''}" d="M${x - 4},${u[1]} L${x + 4},${u[1] - 4.5} L${x + 4},${u[1] + 4.5} z"></path>`);
            }
          }
        });
      }
      for (const g of geo) {
        const e = g.e, way = g.gm ? null : this._routeFor(e, g.s), of = e.of || null;
        const gm = g.gm || edgeGeom(g.a, g.b, { sides: g.s, fa: g.fa, fb: g.fb, way, boxes: way ? null : boxes });
        // a bundle's arrow stands for its members' arrows: lit, live or with a problem when any of them is
        const any = (f) => (of ? of.some(f) : f(e));
        const hi = !!F && any((x) => this._focusEdges.has(x.id)), live = any((x) => (this._live.get(x.from) || 0) > now || (this._liveE.get(x.id) || 0) > now);
        const cls = ['e', 'role-' + e.role];
        if (of) cls.push('bdl');
        if (any((x) => x.loop)) cls.push('loop');
        if (any((x) => x.prob)) cls.push('prob');
        if (F) cls.push(hi ? 'hi' : 'dim');
        if (live) cls.push('live');
        if (this._selEdge === e.id) cls.push('esel');
        const RC = { trigger: 'trig', action: 'act', call: 'call' };
        const mk = PR.color ? (live ? 'hi' : RC[e.role] || (hi ? 'hi' : 'n')) : live ? 'blue' : e.loop ? 'amber' : hi ? 'hi' : 'n';
        const ms = e.role === 'trigger' ? ` marker-start="url(#fb-${PR.color && !live ? 'dottrig' : hi ? 'dothi' : 'dot'})"` : '';
        if (of) {
          // one arrow for many: it says how many, and points to the tray's boxes for the rest (no bar of its own)
          out.push(`<path class="${cls.join(' ')}" data-edge="${esc(e.id)}" d="${gm.d}" marker-end="url(#fb-${mk})"${ms}></path>`);
          hits.push(`<path class="hit" d="${gm.d}"><title>${esc(this._edgeTitle(of[0]) + ' · ' + P('bdl_and_more', of.length - 1))}</title></path>`);
          const r = this._ortho && this._ortho.routes[geo.indexOf(g)], end = r && (trayOf.has(e.from) ? r[0] : r[r.length - 1]);
          if (end) { const near = trayOf.has(e.from) ? r[1] : r[r.length - 2], dir = near && near[0] < end[0] ? -1 : 1, [cx, cy] = tp(end[0] + dir * 14, end[1] - 7); labels.push(`<text class="bcount${F && !hi ? ' dim' : ''}" x="${cx}" y="${cy}" text-anchor="middle">${of.length}</text>`); }
          if (dot && of.some((x) => x.id === dot.edge)) out.push(`<circle class="fdot" r="5.5"><animateMotion begin="indefinite" dur="0.65s" fill="freeze" path="${gm.d}"${dot.rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}></animateMotion></circle>`);
          continue;
        }
        const title = e.tpls && e.tpls.size ? '' : `<title>${esc(this._edgeTitle(e))}</title>`;
        out.push(`<path class="${cls.join(' ')}" data-edge="${esc(e.id)}" d="${gm.d}" marker-end="url(#fb-${mk})"${ms}></path>`);
        // a wider, invisible copy that is easier to hover; arrows from templates show their live value instead of a title
        hits.push(`<path class="hit${e.tpls && e.tpls.size ? ' tpl' : ''}" data-act="edge" data-e="${esc(e.id)}" d="${gm.d}">${title}</path>`);
        const [lx, ly] = tp(gm.mx, gm.my);
        mids.set(e.id, [lx, ly]);
        // the sandbox's flow: a dot runs along the step's arrow (in the same frame as the arrow)
        if (dot && dot.edge === e.id) out.push(`<circle class="fdot" r="5.5"><animateMotion begin="indefinite" dur="0.65s" fill="freeze" path="${gm.d}"${dot.rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}></animateMotion></circle>`);
        if (hi && e.svcs.size) labels.push(`<text x="${lx}" y="${ly - 6}" text-anchor="middle">${esc([...e.svcs].join(', '))}</text>`);
        // whether its check passes right now (9.3), or, in the sandbox's flow, whether it passed there
        // (0.25.0) live results are never drawn in the sandbox, even before _testConds clears what it had
        const fc = fl && fl.cond.get(e.id), c = !fc && condOn && !this._sbxOn() && this._cond.get(e.id);
        if (fc || c) {
          const ok = fc ? fc.ok : c.ok, kind = ok === true ? 'ok' : ok === false ? 'bad' : 'unk';
          const glyph = kind === 'ok' ? '<path d="M-3.6,0.2 L-1.1,2.8 L3.8,-2.6"></path>' : kind === 'bad' ? '<path d="M-3,-3 L3,3 M3,-3 L-3,3"></path>' : '<text y="3.6" text-anchor="middle">?</text>';
          marks.push(`<g class="cres ${kind}${fc ? ' sbxc' : ''}${F && !hi ? ' dim' : ''}" data-edge="${esc(e.id)}" transform="translate(${lx},${ly})"><circle r="8"></circle>${glyph}<title>${esc(fc ? fc.title : this._condTitle(e, c))}</title></g>`);
        }
      }
      // where a shared line splits, and where an arrow leaves it: a plain dot (joined here, not crossing)
      const jd = dots.map((dt) => `<circle class="jd split role-${esc(dt.role)}${dt.lit ? '' : ' dim'}" cx="${dt.x}" cy="${dt.y}" r="${dt.tag == null ? 3.6 : 3.2}"></circle>`);
      const drawn = out.slice(1).join('') + chev.join('') + jd.join('') + hits.join('');
      this._$.edges.innerHTML = DEFS + (V ? `<g transform="matrix(0 1 1 0 0 0)">${drawn}</g>` : drawn) + labels.join('') + marks.join('');
      this._applyTrace();
      this._edgeMid = mids;
      if (dot && !lessMotion()) this._$.edges.querySelectorAll('animateMotion').forEach((x) => { try { x.beginElement(); } catch (er) { /* no SMIL */ } });
      this._paintFlow();
      if (fl) fl.anim = false;
    },

    // tracing arrows through a shared line: pointing at a box, or selecting it, draws that box's arrows on shared
    // lines end to end on top, and fades the others on the same lines
    _busEdgesOf(key) {
      const o = this._ortho;
      if (!o || !key) return null;
      // (0.28.0) a box in a tray: its tray's arrows are its own
      const t = this._trayOf && this._trayOf.get(key);
      if (t) { const ids = o.ids.filter((id, i) => o.boxes[i][0] === t || o.boxes[i][1] === t); return ids.length ? new Set(ids) : null; }
      const ids = o.ids.filter((id, i) => (o.owners[i] || []).some(Boolean) && (o.boxes[i][0] === key || o.boxes[i][1] === key));
      return ids.length ? new Set(ids) : null;
    },
    _setTrace(ids, sticky) {
      if (sticky !== undefined) this._traceKeep = sticky ? ids : null;
      const next = ids || this._traceKeep || null;
      const same = (a, b) => (!a && !b) || (a && b && a.size === b.size && [...a].every((x) => b.has(x)));
      if (same(next, this._trace)) return;
      this._trace = next;
      this._applyTrace();
    },
    _applyTrace() {
      const svg = this._$.edges, o = this._ortho, tr = this._trace;
      if (!svg) return;
      svg.querySelectorAll('.trc').forEach((x) => x.remove());
      svg.querySelectorAll('.trdim, .trhi').forEach((x) => x.classList.remove('trdim', 'trhi'));
      const on = !!(tr && tr.size && o);
      this._$.board.classList.toggle('tracing', on);
      if (!on) return;
      const owns = new Set();
      o.ids.forEach((id, i) => { if (tr.has(id)) (o.owners[i] || []).forEach((w) => { if (w) owns.add(w); }); });
      const mates = new Set(o.ids.filter((id, i) => (o.owners[i] || []).some((w) => w && owns.has(w))));
      svg.querySelectorAll('path.e').forEach((p) => { if (mates.has(p.dataset.edge) && !tr.has(p.dataset.edge)) p.classList.add('trdim'); });
      tr.forEach((id) => {
        const p = svg.querySelector(`path.e[data-edge="${CSS.escape(id)}"]`);
        if (!p) return;
        const c = p.cloneNode(false);
        c.removeAttribute('data-edge');
        c.setAttribute('class', 'trc ' + [...p.classList].filter((x) => x.startsWith('role-')).join(' '));
        // on top of everything in its frame, letters included
        p.parentNode.appendChild(c);
      });
    },

    /* ---------- the Arrows menu: highlight modes (7.1) and filters (7.2) ---------- */
    _setHl(change) {
      const u = this._data.ui;
      u.hl = Object.assign({ mode: 'chain', depth: 0 }, u.hl || {}, change);
      this._save();
      this._applyFocus();
      this._refreshHl();
    },
    _refreshHl() { if (this._menuEl && this._menuEl.classList.contains('hlm') && this._menuAnchor) this._hlMenu(this._menuAnchor, true); },
    _hlMenu(btn, again) {
      const hl = Object.assign({ mode: 'chain', depth: 0 }, this._data.ui.hl || {}), f = this._model ? this._flt(this._model.label) : null;
      const modes = [['chain', T('chain'), T('what_sets_it_off_and')], ['up', T('upstream'), T('only_what_leads_to_it')],
        ['down', T('downstream'), T('only_what_it_leads_to')], ['both', T('both_ways'), T('upstream_and_downstream')], ['off', T('off'), T('only_the_selected_box')]];
      const tick = (on) => `<ha-icon icon="mdi:check"${on ? '' : ' style="visibility:hidden"'}></ha-icon>`;
      const html = `<div class="mtitle">${T('highlight_around_a_selected_box')}</div>${modes.map(([k, t, d]) => `<button class="mi" data-act="hl-mode" data-mode="${k}" title="${esc(d)}">${tick(hl.mode === k)}<span>${t}</span></button>`).join('')}<div class="mdepth ${['up', 'down', 'both'].includes(hl.mode) ? '' : 'off'}"><span>${T('reach')}</span>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip ${hl.depth === d ? 'on' : ''}" data-act="hl-depth" data-depth="${d}" title="${d ? T('key_2', { d: P('n_arrows_away', d), d2: d }) : T('all_the_way_key_0')}">${d || T('all')}</button>`).join('')}</div>${f ? `<div class="msep"></div><div class="mtitle">${T('show_in_this_function')}</div>${[['trigger', T('triggers_2')], ['condition', T('checked_by')], ['source', T('read_by_helper_inputs')], ['action', T('changes')], ['call', T('runs_script_calls')], ['outside', T('outside_items')], ['suggest', T('related_suggestions')]]
            .map(([k, t]) => `<button class="mi" data-act="hl-flt" data-key="${k}">${tick(f[k])}<span>${t}</span></button>`).join('')}` : ''}<div class="msep"></div><div class="mtitle">${T('arrow_style')}</div><button class="mi" data-act="hl-curved" title="${T('curved_arrows_take_the_shortest')}">${tick(this._data.ui.curved === true)}<span>${T('curved_arrows')}</span></button><div class="msep"></div><div class="mtitle">${T('live')}</div><button class="mi" data-act="hl-cond" title="${T('a_tick_or_a_cross')}">${tick(this._data.ui.condres !== false)}<span>${T('whether_each_check_passes_now')}</span></button>`;
      if (again && this._menuEl) { this._menuEl.innerHTML = html; return; }
      this._menu(btn, [], null);
      this._menuEl.classList.add('hlm');
      this._menuEl.innerHTML = html;
      this._placeMenu(this._menuEl, btn);
    },

    /* ---------- focus: causal chain through the selected item ---------- */
    _computeFocus() {
      const m = this._model, k = this._sel;
      this._focus = null; this._focusEdges = new Set(); this._focusDist = null;
      // a run or a chain from the debugger, lit step by step (9.4)
      if (m && this._lit && !k) { this._focus = new Set(this._lit.keys); this._focusEdges = new Set(this._lit.edges); return; }
      if (!m || !k || !m.nodes.has(k)) return;
      const hl = this._data.ui.hl || {};
      const r = focusSet(this._visEdges({ keepLong: true }), k, hl.mode || 'chain', hl.depth || 0);
      this._focus = new Set(r.dist.keys()); this._focusEdges = r.edges; this._focusDist = r.dist;
    },
    _select(key) {
      if (key) this._secReveal(key);
      const was = this._sel;
      this._sel = key && this._model && this._model.nodes.has(key) ? key : null;
      if (this._selFrame) this._selectFrame(null);
      // a selected box's arrows stay traced through the shared lines they're on (how a touch screen traces them)
      this._setTrace(this._sel ? this._busEdgesOf(this._sel) : null, !!this._sel);
      if (this._lit) this._clearLit(true);
      if (this._selEdge || !this._$.edgebar.hidden) { this._selEdge = null; this._$.edgebar.hidden = true; }
      this._applyFocus();
      if (this._dw.state && this._dw.state.mode === 'debug') this._renderWhy();
      if (this._sbxOn() && this._sel && !this._sel.includes(':') && this._sbx.eng.get(this._sel)) this._sbxPick(this._sel);
      // the panel keeps to the selection: a box's panel moves with it and closes when it's let go (a click or a key
      // on a box also opens it: _inspFollow(true) where those are handled)
      this._inspFollow(false, was);
    },
    _applyFocus() {
      this._computeFocus();
      const F = this._focus, into = this._secInto();
      this._els.forEach((el, k) => {
        el.classList.toggle('infold', into.has(k));
        el.classList.toggle('secport', this._secIsPort(k));
        el.classList.toggle('sel', k === this._sel);
        el.classList.toggle('now', !!this._lit && this._lit.now === k);
        el.classList.toggle('dim', !!F && !F.has(k));
        // lit boxes fade a little with distance, so the layers read at a glance
        const d = F && F.has(k) && this._focusDist ? this._focusDist.get(k) : 0;
        el.style.opacity = d > 1 ? String(Math.max(0.55, 1 - (d - 1) * 0.12)) : '';
      });
      this._drawEdges();
      this._olMark();
      this._renderNodebar();
    },
    _hover(key) {
      if (this._hov === key) return;
      const old = this._hov && this._els.get(this._hov);
      if (old) old.classList.remove('hov');
      this._hov = key;
      const el = key && this._els.get(key);
      if (el) el.classList.add('hov');
    },
    _pulse(k) {
      const el = this._els.get(k);
      if (el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
      this._live.set(k, Date.now() + 2500);
      this._drawEdges();
      this._clock.after('live', 2600, () => this._drawEdges());
    },

    // (0.37.0, the rebuild's fourth phase) A box has no floating bar: its actions are the panel's (ui/inspector.js).
    // What is drawn here is only the handle to draw an arrow from; the panel's own row of actions follows the
    // selection and the states (_inspBarRefresh).
    _renderNodebar() {
      this._positionNodebar();
      this._inspBarRefresh();
    },
    _positionNodebar() {
      // the handle to draw an arrow from (7.5), on the selected box's right edge (not in the list, which has no arrows)
      const lh = this._$.lh, n = this._model && this._sel && !this._olOn() ? this._model.nodes.get(this._sel) : null;
      const show = !!n && this._canLink(n);
      lh.hidden = !show;
      if (!show) return;
      // out by the right edge, or the bottom one top to bottom
      const v = this._view, V = this._vert();
      lh.style.left = ((V ? n.x + n.w / 2 : n.x + n.w) * v.k + v.x) + 'px'; lh.style.top = ((V ? n.y + n.h : n.y + n.h / 2) * v.k + v.y) + 'px';
    },

    _setEmpty() {
      const e = this._$.empty;
      e.classList.remove('wel');
      this._$.board.classList.toggle('firstrun', !this._data.functions.length);
      if (!this._data.functions.length) {
        // (0.38.1) nothing is left for a drawer to be about: left open, Versions went on asking for the versions of nothing
        if (this._dw.state) this._closeDrawer();
        e.hidden = false;
        e.classList.add('wel');
        e.innerHTML = `<div class="welcome"><ha-icon icon="mdi:sitemap-outline"></ha-icon><h2>${T('welcome_to_functions')}</h2><p>${T('a_function_is_everything_that')}</p><ol><li><b>${T('import_2')}</b> ${T('finds_the_functions_already_in')}</li><li>${T('or_start_a')} <b>${T('new_function_3')}</b> ${T('and_build_it_with_home')}</li><li>${T('open_a_function_to_see')}</li></ol><div class="wbtns"><button class="primary" data-act="import">${T('import_from_my_setup')}</button><button data-act="newfn">${T('new_function_2')}</button></div><p class="wdocs"><a class="lnk" href="${esc(docUrl('getting-started'))}" target="_blank" rel="noopener">${T('help_welcome')}</a></p><p class="safe"><ha-icon icon="mdi:shield-check-outline"></ha-icon><span>${T('a_function_is_a_home')}</span></p></div>`;
        return;
      }
      if (this._model && !this._visibleKeys().size) {
        e.hidden = false;
        e.innerHTML = `<div><b>${T('nothing_in_this_function_yet')}</b><br>${T('add_pieces_with_automation_script')}</div>`;
        return;
      }
      e.hidden = true;
    },

    _renderHeader() {
      const vb = this._$.tools && this._$.tools.querySelector('[data-act="lens"][data-v="versions"]');
      if (vb) vb.hidden = !this._verOK();
      const l = this._labelMap.get(this._data && this._data.ui.current);
      const t = this._$.title;
      const pt = this._page && this._pageTitle(this._page.page);
      this._$.urtop.hidden = !!pt;
      this._$.viewsw.hidden = !!pt || !l;
      if (pt) { this._put(t, `<ha-icon icon="${esc(pt.icon)}"></ha-icon><div class="tt"><h1 class="ttl">${esc(pt.text)}</h1></div>`); this._$.tools.hidden = true; return; }
      if (!l) { this._put(t, `<span class="muted">${T('functions')}</span>`); this._$.tools.hidden = true; return; }
      this._$.tools.hidden = false;
      this._olSwitch();
      this._put(t, `<ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}"></ha-icon><div class="tt"><div class="ttl">${esc(l.name)}</div>${l.description ? `<div class="desc">${esc(l.description)}</div>` : ''}</div><button class="ib" data-act="fn-menu" data-label="${esc(l.label_id)}" title="${T('hide_or_delete_this_function')}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button><span class="hbrk"></span><span class="hchips">${this._offChip()}${this._probChip()}</span>`);
      this._renderPause();
    },

    _renderLegend() {
      const u0 = (this._data && this._data.ui) || { legend: false, outside: true, suggest: true };
      const u = this._model ? Object.assign({}, u0, this._flt(this._model.label)) : u0;
      const open = this._compact ? !!this._legendOpen : u.legend;
      const line = (cls) => `<svg width="38" height="10"><path class="${cls}" d="M4,5 L30,5"></path><path class="ah ${cls}" d="M30,1 L37,5 L30,9 z"></path>${cls === 'role-trigger' ? '<circle class="ah trig" cx="4" cy="5" r="3.5"></circle>' : ''}</svg>`;
      this._put(this._$.legend, `<button class="lgt" data-act="legend"><ha-icon icon="mdi:map-legend"></ha-icon>${open ? T('hide_key') : T('key')}</button>`
        + (open ? `<div class="lg">${line('role-trigger')}<span>${T('triggers')}</span>${line('role-condition')}<span>${T('is_checked_or_read_by')}</span>${line('role-action')}<span>${T('changes_2')}</span>${line('role-call')}<span>${T('runs_script_call')}</span>${line('role-source')}<span>${T('is_read_by_a_helper')}</span>${line('loop')}<span>${T('loop_can_retrigger_itself')}</span>${line('role-tool')}<span>${T('a_test_button_or_a')}</span>`
          + `<svg width="38" height="14"><path d="M4,3 L16,3 L16,11 L30,11"></path><path d="M16,3 L30,3"></path><circle cx="16" cy="3" r="2.6" style="fill:var(--fb-edge)"></circle></svg><span>${T('one_line_that_branches_dot')}</span>`
          + `<svg width="38" height="14"><path d="M19,1 L19,13"></path><path d="M4,8 L15,8 A4,4 0 0 1 23,8 L34,8"></path></svg><span>${T('crosses_without_meeting')}</span>`
          + `<svg width="38" height="14"><path d="M4,7 L34,7"></path><path class="ah" d="M15,7 L23,2.5 L23,11.5 z"></path></svg><span>${T('runs_back')}</span></div><div class="lgn"><span class="sw dashed"></span>${T('related_not_in_this_function')}<br><span class="sw pill"></span>${T('outside_item_it_touches')}<br><span class="sw st amber"></span>${T('unavailable')}<span class="sw st red"></span>${T('last_run_failed')}<span class="sw st blue"></span>${T('running')}<br><span class="cres-k ok">✓</span><span class="cres-k bad">✕</span> ${T('a_check_passes_or_fails')}${u.lookups ? `<br><ha-icon class="lgi" icon="mdi:table-search"></ha-icon> ${T('key_lookups')}` : ''}${u.connectors ? `<br><ha-icon class="lgi" icon="mdi:arrow-expand-right"></ha-icon><ha-icon class="lgi" icon="mdi:arrow-collapse-right"></ha-icon> ${T('key_connectors')}` : ''}<br><span class="sw dashed2"></span>${T('simulated_state')}${this._sbxOn() ? `<br><span class="sw sbk"></span>${T('sbx_changed_key')}<br><span class="sw sbg"></span>${T('sbx_ghost_key')}` : ''}</div>` : ''));
    },
    // what to say when it wasn't all done; null when it was
    _applyWhy(r) {
      const nm = (w) => w.name || w.id;
      // (0.37.1) not known: said as that, with the way back (its step is in Undo)
      if (r.unsure && r.unsure.length) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_unsure', { name: nm(r.unsure[0]) });
      if (r.taken.length) return T('chg_taken', { name: nm(r.taken[0]), id: r.taken[0].id });
      if (r.stale.length) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_stale', { name: r.stale.map(nm).join(', ') });
      if (r.failed) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_failed', { name: nm(r.failed), e: errText(r.error) });
      return null;
    },

    /* ---------- keyboard and screen readers (4.8) ---------- */
    // what each box is wired to, in words, for its accessible description
    _connText() {
      const m = this._model, out = new Map();
      if (!m) return out;
      const IN = { trigger: T('set_off_by'), condition: T('checks'), source: T('reads'), action: T('changed_by'), call: T('run_by'), tool: T('tested_or_listened_to_by') };
      const OUT = { trigger: T('sets_off'), condition: T('is_checked_by'), source: T('is_read_by'), action: T('changes'), call: T('runs'), tool: T('tests') };
      const list = (names) => (names.length > 4 ? T('and_more_2', { names: names.slice(0, 4).join(', '), n: names.length - 4 }) : names.join(', '));
      const vis = this._visibleKeys(), E = this._visEdges({ all: true });
      vis.forEach((k) => {
        const parts = [];
        const group = (edges, other, words) => {
          const by = new Map();
          edges.forEach((e) => { const n = m.nodes.get(other(e)); if (n) (by.get(e.role) || by.set(e.role, []).get(e.role)).push(n.name); });
          by.forEach((names, role) => parts.push(`${words[role] || role} ${list([...new Set(names)])}`));
        };
        // a check points into the automation: from the automation's side it checks the box
        group(E.filter((e) => e.to === k), (e) => e.from, Object.assign({}, IN, { condition: T('checks') }));
        group(E.filter((e) => e.from === k), (e) => e.to, OUT);
        if (parts.length) out.set(k, parts.join('. '));
      });
      return out;
    },
};
