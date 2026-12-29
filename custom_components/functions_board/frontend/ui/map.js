import { wayShort, arrowGeo, arrowLook, backMarks, btn, countMark, cssColor, DEFS, esc, feltBy, focusSet, functionMap, helpBtn, keyLine, layered, looked, HUB, mapArrows, mapEnts, mapHubbed, mapNear, markersOf, orthoSides, P, page, portMarks, PROTO, routeApply, routePack, routeRun, row, section, seg, shapeCurved, shapeRoutes, sides, splitDots, T } from '../lib/index.js';

const W = 184, H = 58, PAD = 24, BIG = 12, FIT_MIN = 0.5, HW = 150, HH = 40, BAR = 52;
const sizeOf = (k) => (k.startsWith(HUB) ? { w: HW, h: HH } : { w: W, h: H });

export const mapPart = {
    /* ======================================================================================================
       part: map: how the functions depend on each other (0.39.0; the page /-/map). Each function a box, an arrow from one to
       another where something the first does is something the second goes by (lib/fnmap.js; read as Home health reads the home,
       _usesRead). An arrow picked says exactly what makes it: which automation sets what, and which goes by it, and how; a function
       picked, what it does for others and what it goes by; an entity picked, every function that feels a change to it, near and
       far, and the way there. (0.39.0b3) The picture is the page, as a function's board is: all of the page under one bar. What
       is picked, and the whole list in words, are in the drawer (a sheet on a phone), opened by picking something or with List;
       before, the words came first and filled a phone's screen, with the picture under them. It reads only.
       Its arrows are a board's own: laid out, routed and drawn by the same code (lib/arrows.js), lit by the same rule (the Arrows menu's).
       Owns _fm (PARTS): { busy, err, m: the map, o: what it was worked out from, missed: what couldn't be read, sel: { kind: fn |
       link | ent, id } | null, list: the drawer opened on the whole list, keep: a pick is drawing (the drawer isn't let go) }
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._fm = null; },
        actions: {
          'fm-open': () => { this._showPage({ page: 'map', parts: [] }); },
          'fm-fn': (el) => { this._fmPick('fn', el.dataset.id); },
          'fm-link': (el) => { this._fmPick('link', el.dataset.id); },
          'fm-all': () => { const f = this._fm; if (f) f.list = true; this._fmPick(null); },
          // the whole of it in words, in the drawer: opened, and closed again
          'fm-list': () => { const f = this._fm; if (!f || !f.m) return; if (this._dw.is('map')) { this._closeDrawer(); return; } f.list = true; this._fmDraw(); },
          'fm-ent': (el) => { this._fmPick('ent', el.dataset.id); },
          // (0.39.0) the picture nearer or further, or as much as fits; and one function with only what it touches
          'fm-zoom': (el) => { const f = this._fm; if (!f) return; f.zoom = el.dataset.v === 'fit' ? null : Math.max(0.3, Math.min(1.6, (f.zNow || 1) * (el.dataset.v === 'in' ? 1.25 : 0.8))); this._fmDraw(); },
          'fm-near': (el) => { const f = this._fm; if (!f) return; f.near = el.dataset.v === 'near'; f.zoom = null; this._fmDraw(); },
          'fm-again': () => { this._fm = null; this._fmPage(); },
          'fm-into': (el) => { this._open(el.dataset.id); },
        },
        change: (t) => { if (!t.classList || !t.classList.contains('fment')) return false; this._fmPick(t.value ? 'ent' : null, t.value); return true; },
        pages: { map: { drawer: true, draw: () => this._fmPage(), title: () => ({ icon: 'mdi:map-outline', text: T('fm_title') }), left: () => { const f = this._fm; this._fm = null; if (f && this._dw.is('map')) this._closeDrawer(); } } },
        // its drawer closed (the ✕, Escape, another drawer opened over it): nothing is picked any more
        leave: { map: () => {
          this._$.drawer.classList.remove('mapd');
          const f = this._fm;
          if (!f || f.keep) return;
          const wasFn = !!(f.sel && f.sel.kind === 'fn');
          f.sel = null; f.list = false;
          this._clock.frame('fm-closed', () => { if (this._fm !== f || !this._page || this._page.page !== 'map') return; if (wasFn) this._showPage({ page: 'map', parts: [] }, { replace: true }); else this._fmDraw(); });
        } },
      };
    },
    // the page, from its address: all of it, or one function (/-/map/<label>)
    _fmPage() {
      const f = this._fm || (this._fm = { busy: false, err: '', m: null, o: null, sel: null, list: !!this._compact && !this._page.parts[0] }), lid = this._page.parts[0];
      // (0.39.0b8) on a phone it opens on the list, as a function does: the whole picture there is names too small to read
      if (lid && this._data.functions.includes(lid)) f.sel = { kind: 'fn', id: lid }; else if (f.sel && f.sel.kind === 'fn') f.sel = null;
      this._fmDraw();
      if (!f.m && !f.busy) this._ha.quiet(this._fmRead(f), 'the page says what went wrong', null);
    },
    async _fmRead(f) {
      f.busy = true;
      this._fmDraw();
      try {
        const live = () => this._fm === f, read = await this._usesRead({ live });
        if (!live()) return;
        if (read) {
          const fset = new Set(this._data.functions);
          f.o = { logic: read.logic.filter((x) => !x.dormant), fnsOf: (id) => ((this._entMap.get(id) || {}).labels || []).filter((l) => fset.has(l)), reached: (r) => this._reached(r), sources: read.sources, states: this._hass.states, functions: this._data.functions.slice() };
          f.m = functionMap(f.o);
          f.missed = read.looked.complete ? '' : this._lookedMissed(read.looked);
        }
      } catch (e) { f.err = String((e && e.message) || e); }
      f.busy = false;
      if (this._fm === f) this._fmDraw();
    },
    _fmPick(kind, id) {
      const f = this._fm;
      if (!f || !f.m) return;
      const was = f.sel;
      f.sel = !kind || (was && was.kind === kind && was.id === id && kind !== 'ent') ? null : { kind, id };
      // (showing a page closes whatever drawer is open: the map's own is kept through it)
      if (kind === 'fn' || (was && was.kind === 'fn')) { f.keep = true; this._showPage({ page: 'map', parts: f.sel && f.sel.kind === 'fn' ? [id] : [] }, { replace: true }); f.keep = false; if (this._fm) { this._fm.sel = f.sel; this._fm.list = f.list; this._fmDraw(); } } else this._fmDraw();
    },
    _fmDraw() {
      const f = this._fm;
      if (!f || !this._page || this._page.page !== 'map') return;
      const m = f.m;
      let body, full = false;
      if (f.err) body = `<p class="lgerr" role="alert">${esc(T('fm_err', { e: f.err }))}</p>${btn({ act: 'fm-again', icon: 'mdi:refresh', text: T('fm_again') })}`;
      else if (!m) body = `<p class="muted" role="status">${T('hh_reading')}</p>`;
      else if (!m.nodes.length) body = `<p class="muted">${T('fm_no_fns')}</p>`;
      else {
        const pic = this._fmPicture(f);
        // (nothing joins any two functions: a sentence saying so, on a page like any other)
        full = pic.includes('class="fmscroll');
        body = `${this._fmMissed(f)}<div class="fmpic" data-key="pic">${pic}</div>`;
      }
      this._put(this._$.page, page({ cls: 'fmap' + (full ? ' fmfull' : ''), body }));
      this._fmDrawer(f);
      // (0.39.0) the picture is moved by dragging it, and brought nearer with Ctrl and the wheel, as a board is
      const sc = this._$.page.querySelector('.fmscroll');
      if (sc && !sc._fmOn) { sc._fmOn = true; sc.addEventListener('pointerdown', (e) => this._fmDown(e, sc)); sc.addEventListener('wheel', (e) => this._fmWheel(e, sc), { passive: false }); }
    },
    // the drawer: what is picked in words, or (List) all of it. Open while something is picked or the list was asked for
    _fmDrawer(f) {
      const d = this._$.drawer, m = f.m, want = !!(m && m.nodes.length && (f.sel || f.list));
      if (!want) { if (this._dw.is('map')) { f.keep = true; this._closeDrawer(); f.keep = false; } return; }
      if (!this._dw.is('map')) { this._capture = null; d.classList.add('mapd'); this._dw.open('map', {}); d.hidden = false; }
      const s = f.sel, l = s && s.kind === 'link' ? m.links.find((x) => x.id === s.id) : null;
      const title = l ? this._fmLinkName(l) : s && s.kind === 'fn' ? this._fnName(s.id) : s && s.kind === 'ent' ? this._boxName(s.id) : T('fm_dw_all');
      this._put(d, `<div class="dhead"><ha-icon icon="mdi:map-outline" aria-hidden="true"></ha-icon><span class="dtitle">${esc(title)}</span>${helpBtn('map', T('help_this_page'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="dtl fmap fmside" data-key="side">${this._fmSide(f)}</div>`);
      // what was picked stays in sight in the room the drawer leaves (a phone's sheet covers the lower part of the picture)
      const key = s ? s.kind + s.id : '';
      if (key && f.seen !== key) this._clock.frame('fm-see', () => {
        const sc = this._$.page.querySelector('.fmscroll'), on = sc && (sc.querySelector('.fmn[aria-pressed="true"]') || sc.querySelector('.edges path.esel'));
        if (!on) return;
        const a = sc.getBoundingClientRect(), b = on.getBoundingClientRect(), dx = b.left < a.left ? b.left - a.left - PAD : b.right > a.right ? b.right - a.right + PAD : 0, dy = b.top < a.top ? b.top - a.top - PAD : b.bottom > a.bottom ? b.bottom - a.bottom + PAD : 0;
        sc.scrollLeft += dx; sc.scrollTop += dy;
      });
      f.seen = key;
    },
    _fmDown(e, sc) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button, .hit')) return;
      const at = [e.clientX, e.clientY, sc.scrollLeft, sc.scrollTop], move = (m) => { sc.scrollLeft = at[2] - (m.clientX - at[0]); sc.scrollTop = at[3] - (m.clientY - at[1]); };
      const up = () => { sc.removeEventListener('pointermove', move); sc.removeEventListener('pointerup', up); sc.removeEventListener('pointercancel', up); sc.classList.remove('drag'); };
      sc.setPointerCapture(e.pointerId); sc.classList.add('drag');
      sc.addEventListener('pointermove', move); sc.addEventListener('pointerup', up); sc.addEventListener('pointercancel', up);
      e.preventDefault();
    },
    _fmWheel(e, sc) {
      const f = this._fm;
      if (!f || !(e.ctrlKey || e.metaKey) || !e.deltaY) return;
      e.preventDefault();
      const was = f.zNow || 1, z = Math.max(0.3, Math.min(1.6, was * (e.deltaY < 0 ? 1.1 : 1 / 1.1))), r = sc.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, k = z / was, to = [(sc.scrollLeft + px) * k - px, (sc.scrollTop + py) * k - py];
      f.zoom = z;
      this._fmDraw();
      const now = this._$.page.querySelector('.fmscroll');
      if (now) { now.scrollLeft = to[0]; now.scrollTop = to[1]; }
    },
    // which functions and arrows what is picked is about (null: nothing is, so all are as they are). A function lights as a box on a
    // board does, as far and either way as the Arrows menu says; an arrow picked is only marked, and what it joins
    _fmHot(f, E) {
      const s = f.sel, m = f.m, hl = this._data.ui.hl || {};
      if (!s) return null;
      if (s.kind === 'link') { const l = m.links.find((x) => x.id === s.id); return l ? { fns: new Set([l.from, l.to]), arrows: null } : null; }
      if (s.kind === 'fn') { const r = focusSet(E, s.id, hl.mode || 'chain', hl.depth || 0); return (hl.mode || 'chain') === 'off' ? { fns: new Set([s.id]), arrows: null } : { fns: new Set(r.dist.keys()), arrows: r.edges, far: new Set([...r.dist].filter(([, d]) => d > 1).map(([k]) => k)) }; }
      const felt = feltBy(s.id, f.o), fns = new Set(felt.all.map((x) => x.label).concat(felt.direct.flatMap((d) => d.labels))), ls = new Set(m.links.filter((l) => l.why.some((y) => y.ent === s.id || y.as === s.id)).map((l) => l.id));
      return { fns, arrows: new Set(E.filter((e) => ls.has(e.link) || e.hub === s.id).map((e) => e.id)), far: new Set(felt.all.filter((x) => x.steps > 1).map((x) => x.label)) };
    },
    // the functions nothing joins to another (one that goes by a shared setting is joined by that)
    _fmLone(m) {
      const sets = new Set((m.settings || []).flatMap((s) => s.read.map((r) => r.label)));
      return m.nodes.filter((n) => n.lone && !sets.has(n.label)).map((n) => n.label);
    },
    _fmPicture(f) {
      const m = f.m, lone = this._fmLone(m), every = m.nodes.map((n) => n.label).filter((k) => !lone.includes(k));
      if (!every.length) return `<p class="muted fmnone">${this._fmNone(f, T('fm_none'))}</p>`;
      // (0.39.0) a big home: one function picked is shown with only what it touches (the whole is a button away): a dozen
      // boxes can be read, fifty lines between twenty can't
      const big = every.length > BIG, one = f.sel && f.sel.kind === 'fn' && every.includes(f.sel.id) ? f.sel.id : null, near = !!one && (f.near == null ? big : f.near);
      // (the whole map: what several functions set and several go by is one node; one function and what it touches is few enough without)
      const hubbed = near ? { arrows: mapArrows(m), hubs: [] } : mapHubbed(m), hubOf = new Map(hubbed.hubs.map((h) => [HUB + h.ent, h]));
      const { arrows: E, fns: wired } = near ? mapNear(hubbed.arrows, every, one) : { arrows: hubbed.arrows, fns: every.concat([...hubOf.keys()]) };
      // left to right or top to bottom, whichever shows larger in the room there is; drawn smaller to fit, down to where the
      // names can still be read. Past that it scrolls
      const pg = this._$.page, small = !!this._compact, room = [(pg.clientWidth || 1000) - 2 * PAD, (pg.clientHeight || 800) - BAR - 2 * PAD];
      this._drawnIn();
      const ortho = PROTO().ortho, key = [small, ortho, near ? one : ''].join();
      // laid out as a board is, and the arrows' room (a run back goes outside the boxes) with it
      const lay = (down) => {
        const at = layered(wired, E, sizeOf, () => '', down), one = new Map(wired.map((k) => { const q = at.get(k), z = sizeOf(k); return [k, down ? { x: q.y, y: q.x, w: z.h, h: z.w } : { x: q.x, y: q.y, w: z.w, h: z.h }]; }));
        const boxes = [...one.values()], geo = arrowGeo(E, (k) => one.get(k), ortho ? orthoSides : sides), way = (e, sd) => (sd[0] === 'r' && sd[1] === 'l' && at.routes && at.routes.get(e.id)) || null;
        let r = null;
        if (ortho) { r = routeApply(geo, routeRun(routePack(geo, (e) => way(e, ['r', 'l']), boxes))); shapeRoutes(geo, r); } else shapeCurved(geo, way, boxes);
        const xs = boxes.flatMap((b) => [b.x, b.x + b.w]), ys = boxes.flatMap((b) => [b.y, b.y + b.h]);
        if (r) r.routes.forEach((pts) => pts.forEach(([x, y]) => { xs.push(x); ys.push(y); }));
        const x0 = Math.min(...xs) - PAD, y0 = Math.min(...ys) - PAD, w = Math.max(...xs) + PAD - x0, h = Math.max(...ys) + PAD - y0;
        const v = down ? { x0: y0, y0: x0, w: h, h: w } : { x0, y0, w, h };
        return Object.assign(v, { down, at, geo, r, key, z: Math.min(1, room[0] / v.w, room[1] / v.h) });
      };
      if (!f.pos || f.pos.key !== key) { const a = lay(false), b = lay(true); f.pos = b.z > a.z + 0.02 ? b : a; }
      const { down, at: pos, geo, r, x0, y0, w, h } = f.pos, z = f.zNow = f.zoom || Math.max(FIT_MIN, f.pos.z), hot = this._fmHot(f, E), picked = f.sel && f.sel.kind === 'link' ? f.sel.id : null;
      const lit = hot && hot.arrows, litOf = (e) => (lit ? lit.has(e.id) : null), tp = (x, y) => (down ? [y, x] : [x, y]), counts = [];
      const lines = geo.map((g, i) => {
        const e = g.e, hi = !!lit && lit.has(e.id), look = arrowLook(e, { hi, focus: !!lit, sel: e.link === picked, many: e.n > 1, ids: 'fbm-' });
        if (e.n > 1 && r) counts.push(countMark(r.routes[i], false, e.n, !!lit && !hi, tp));
        return `<path class="${look.cls}" data-edge="${esc(e.id)}" d="${g.gm.d}"${look.ends}></path>`;
      }).join('') + (r ? backMarks(geo, r, litOf) + splitDots(geo, r, litOf) : '')
        + geo.map(({ e, gm }) => `<path class="hit" data-act="${e.hub ? 'fm-ent' : 'fm-link'}" data-id="${esc(e.hub || e.link)}" d="${gm.d}"><title>${esc(this._fmArrowName(e))}</title></path>`).join('');
      const hubBox = (k) => { const h = hubOf.get(k), on = f.sel && f.sel.kind === 'ent' && f.sel.id === h.ent, c = hot ? (hot.fns.has(k) || on ? ' hot' : ' dim') : ''; return `<button class="fmn fmhub${h.setting ? ' fmset' : ''}${c}" data-key="n-${esc(k)}" data-act="fm-ent" data-id="${esc(h.ent)}" aria-pressed="${!!on}" title="${esc(h.ent)}" style="left:${pos.get(k).x}px;top:${pos.get(k).y}px;width:${HW}px;height:${HH}px"><span class="fmt"><b>${esc(this._boxName(h.ent))}</b><small>${esc(h.setting ? T('fm_setting', { n: h.read.length }) : T('fm_hub', { set: h.set.length, read: h.read.length }))}</small></span></button>`; };
      const box = (k) => { if (hubOf.has(k)) return hubBox(k); const l = this._labelMap.get(k) || {}, n = m.nodes.find((x) => x.label === k), sets = (m.settings || []).filter((x) => x.read.some((y) => y.label === k)).length, c = hot ? (hot.fns.has(k) ? (hot.far && hot.far.has(k) ? ' far' : ' hot') : ' dim') : ''; return `<button class="fmn${c}" data-key="n-${esc(k)}" data-act="fm-fn" data-id="${esc(k)}" aria-pressed="${!!(f.sel && f.sel.kind === 'fn' && f.sel.id === k)}" style="left:${pos.get(k).x}px;top:${pos.get(k).y}px;width:${W}px;height:${H}px"><ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}" aria-hidden="true"></ha-icon><span class="fmt"><b>${esc(this._fnName(k))}</b><small>${esc(!sets ? T('fm_box', { out: n.out, into: n.into }) : n.out + n.into ? P('fm_box_and', sets, { out: n.out, into: n.into }) : P('fm_box_set', sets))}</small></span>${portMarks(W, H, down)}</button>`; };
      const zb = (v, icon, label) => btn({ kind: 'icon', act: 'fm-zoom', icon, label, data: { v } });
      const listed = this._dw.is('map') || !!(f.sel || f.list);
      const bar = `<div class="fmbar" data-key="bar">${btn({ act: 'fm-list', icon: 'mdi:format-list-bulleted', text: T('fm_list'), title: T('fm_list_t'), cls: listed ? 'on' : '', pressed: listed })}${one && every.length > 3 ? seg({ act: 'fm-near', value: near ? 'near' : 'all', label: T('fm_scope_a'), options: [['near', T('fm_near')], ['all', T('fm_whole')]] }) : big ? `<span class="muted">${T('fm_big_hint')}</span>` : '<span></span>'}<span class="fmzoom">${zb('out', 'mdi:minus', T('zoom_out'))}${btn({ kind: 'text', act: 'fm-zoom', text: Math.round(z * 100) + '%', data: { v: 'fit' }, title: T('fm_fit_t'), label: T('fm_fit_t') })}${zb('in', 'mdi:plus', T('zoom_in'))}</span>${helpBtn('map', T('help_this_page'))}</div>`;
      return bar + `<div class="fmscroll${down ? ' vert' : ''}" tabindex="0" role="group" aria-label="${esc(T('fm_pic_a', { n: wired.filter((k) => !hubOf.has(k)).length, links: E.length }))}"><div class="fmfit" style="width:${Math.ceil(w * z)}px;height:${Math.ceil(h * z)}px"><div class="fmin" style="width:${w}px;height:${h}px;transform:scale(${z.toFixed(3)})"><div class="fmat" style="left:${-x0}px;top:${-y0}px">`
        + `<svg class="edges" aria-hidden="true">${markersOf(DEFS, 'fbm-')}${down ? `<g transform="matrix(0 1 1 0 0 0)">${lines}</g>` : lines}${counts.join('')}</svg>${wired.map(box).join('')}</div></div></div></div>`;
      // (what the arrows mean and the functions on their own are words: said with the list, in the drawer)
    },
    // what each kind of arrow that is drawn means, and the functions nothing joins to another
    _fmKey(f) {
      const m = f.m, lone = this._fmLone(m);
      const drawn = mapHubbed(m).arrows, roles = new Set(drawn.map((e) => e.role)), keys = [['trigger', T('fm_key_starts')], ['call', T('fm_key_runs')], ['condition', T('fm_key_asks')], ['action', T('fm_key_sets')]].filter(([x]) => roles.has(x));
      return (keys.length ? section({ key: 'key', title: T('fm_h_key'), body: `<div class="lg fmkey">${keys.map(([x, t]) => `${keyLine('role-' + x)}<span>${t}</span>`).join('')}${drawn.some((e) => e.n > 1) ? `<b class="fmcount" aria-hidden="true">3</b><span>${T('fm_key_many')}</span>` : ''}</div>` }) : '')
        + (lone.length ? `<p class="muted fmlone">${P('fm_lone', lone.length, { list: esc(lone.map((k) => this._fnName(k)).join(', ')) })}</p>` : '');
    },
    _fmArrowName(e) {
      if (e.hub) return e.role === 'action' ? `${this._fnName(e.from)} → ${this._boxName(e.hub)}: ${T('fm_key_sets')}` : `${this._boxName(e.hub)} → ${this._fnName(e.to)}: ${e.role === 'trigger' ? T('fm_key_starts') : T('fm_key_asks')}`;
      return `${this._fnName(e.from)} → ${this._fnName(e.to)}: ${e.role === 'trigger' ? T('fm_key_starts') : e.role === 'call' ? T('fm_key_runs') : T('fm_key_asks')}${e.n > 1 ? ` (${e.n})` : ''}`; },
    // the things on a way, by name; the middle of a long one is a number, with all of it on a tap or under the pointer
    _fmWay(path) {
      const l = wayShort(path), nm = (k) => esc(this._boxName(k));
      return l.length === path.length ? l.map(nm).join(' → ') : `<span title="${path.map(nm).join(' → ')}">${l.map((k) => (typeof k === 'number' ? T('fm_way_more', { n: k }) : nm(k))).join(' → ')}</span>`;
    },
    _fmLinkName(l) { return `${this._fnName(l.from)} → ${this._fnName(l.to)}`; },
    /* ---------- in words */
    _fmWho(id, label) { return `<button class="lnk" data-act="go" data-key="${esc(id)}" data-label="${esc(label || '')}" title="${esc(id)}">${esc(this._boxName(id))}</button>`; },
    // one thing that makes a connection: what it is, who sets it, who goes by it and how
    _fmWhy(l, y) {
      const who = (ids, lab) => ids.map((id) => this._fmWho(id, lab)).join(', '), of = (how) => y.read.filter((r) => r.how === how).map((r) => r.id), ev = y.ent.startsWith('event:'), runs = of('runs');
      const name = ev ? T('conf_event', { ev: esc(y.ent.slice(6)) }) : `<b title="${esc(y.ent)}">${esc(this._boxName(y.ent))}</b>`;
      const says = [runs.length ? T('fm_y_runs', { set: who(y.set, l.from) }) : ev ? T('fm_y_fires', { set: who(y.set, l.from) }) : T('fm_y_set', { set: who(y.set, l.from) }), y.via ? T('fm_y_via', { name: esc(this._boxName(y.via)) }) : '', y.as ? T('fm_y_as', { name: esc(this._boxName(y.as)) }) : '',
        of('starts').length ? T('fm_y_starts', { who: who(of('starts'), l.to) }) : '', of('asks').length ? T('fm_y_asks', { who: who(of('asks'), l.to) }) : ''].filter(Boolean);
      return `<li data-key="${esc(l.id + '|' + y.ent + '|' + (y.as || ''))}"><span class="fmyn">${name}</span><span class="fmys">${says.join(' ')}</span></li>`;
    },
    _fmLink(l, open) {
      const head = open ? '' : `<button class="lnk fmlh" data-act="fm-link" data-id="${esc(l.id)}">${esc(this._fmLinkName(l))}</button>`;
      return `<div class="fmlk" data-key="${esc(l.id)}">${head}<ul>${(open ? l.why : l.why.slice(0, 3)).map((y) => this._fmWhy(l, y)).join('')}${!open && l.why.length > 3 ? `<li class="muted">${esc(T('and_more', { n: l.why.length - 3 }))}</li>` : ''}</ul></div>`;
    },
    // a shared setting picked: its one value, changed here for every function that goes by it (the control Edit has for a
    // setting; a helper that isn't a number or a time says what it is and where it is changed)
    _fmLive(m, ent) {
      const s = (m.settings || []).find((x) => x.ent === ent), st = this._hass.states[ent];
      if (!s || !st) return '';
      // (0.39.0b8) "Change X here" only over a control that does; (0.39.0b9) and only while it can: title, text and control are one answer
      const name = esc(this._boxName(ent)), can = this._tuneLiveCan(ent), state = esc(this._stLow(ent, st.state)), n = s.read.length;
      if (can !== 'yes') return section({ key: 'live', title: name, body: `<p>${can === 'other' ? T('fm_live_other', { state, n }) : T('fm_live_cant', { state, n })}</p>` });
      return section({ key: 'live', title: P('fm_h_live', n), body: `<span class="fbfld tlivew fmlive">${this._tuneLiveCtl(ent, name, `data-eid="${esc(ent)}"`)}</span><p class="muted">${T('fm_live_lead')}</p>` });
    },
    // what is missing of it, said over whatever the drawer lists: on a phone it is all there is to see (0.39.0b9: it was over the picture
    // alone). And none found is then none of what could be read
    _fmMissed(f) { return f.missed ? `<p class="hhbad" role="status">${esc(T('fm_missed', { what: f.missed }))}</p>` : ''; },
    _fmNone(f, text) { return looked({ of: 1, failed: !!f.missed }) === 'cant' ? T('hh_none_read') : text; },
    _fmSide(f) { return this._fmMissed(f) + this._fmSideOf(f); },
    _fmSideOf(f) {
      const m = f.m, s = f.sel, back = btn({ kind: 'text', act: 'fm-all', icon: 'mdi:arrow-left', text: T('fm_all') });
      if (s && s.kind === 'link') { const l = m.links.find((x) => x.id === s.id); if (l) return back + section({ key: 'link', title: esc(this._fmLinkName(l)), body: `<p class="muted">${l.starts ? T('fm_link_starts', { a: esc(this._fnName(l.from)), b: esc(this._fnName(l.to)) }) : T('fm_link_asks', { a: esc(this._fnName(l.from)), b: esc(this._fnName(l.to)) })}</p>${this._fmLink(l, true)}` }); }
      if (s && s.kind === 'fn') {
        const out = m.links.filter((l) => l.from === s.id), into = m.links.filter((l) => l.to === s.id), nm = esc(this._fnName(s.id)), part = (key, title, ls, none) => section({ key, title, body: ls.length ? ls.map((l) => this._fmLink(l)).join('') : `<p class="muted">${this._fmNone(f, none)}</p>` });
        // (its name is the drawer's title)
        return `<div class="fmhead">${back}${btn({ act: 'fm-into', icon: 'mdi:sitemap-outline', text: T('fm_into'), data: { id: s.id }, label: T('fm_into_a', { name: this._fnName(s.id) }) })}</div>` + part('into', T('fm_h_into'), into, T('fm_into_none')) + part('out', T('fm_h_out'), out, T('fm_out_none'));
      }
      if (s && s.kind === 'ent') {
        const felt = feltBy(s.id, f.o), way = (x) => this._fmWay(x.path.slice(1)), HOW = { starts: T('fm_d_starts'), asks: T('fm_d_asks'), sets: T('fm_d_sets') };
        // (0.39.0b10) who uses it is one list, by function, with what each does with it; what is only reached through something else is
        // apart, and says what it is: what could follow, not what did
        const use = (d) => `<li>${this._fmWho(d.id, d.labels[0])} ${HOW[d.how]}</li>`, goes = new Set(felt.direct.filter((d) => d.how !== 'sets').flatMap((d) => d.labels));
        const fns = [...new Set(felt.direct.flatMap((d) => d.labels))].sort((a, b) => this._fnName(a).localeCompare(this._fnName(b))), loose = felt.direct.filter((d) => !d.labels.length);
        const uses = fns.map((l) => `<div class="fmuse" data-key="u-${esc(l)}"><button class="lnk fmlh" data-act="fm-fn" data-id="${esc(l)}">${esc(this._fnName(l))}</button><ul class="fmdir">${felt.direct.filter((d) => d.labels.includes(l)).map(use).join('')}</ul></div>`).join('')
          + (loose.length ? `<div class="fmuse" data-key="u-"><span class="muted">${T('fm_no_fn')}</span><ul class="fmdir">${loose.map(use).join('')}</ul></div>` : '');
        const far = felt.all.filter((x) => x.steps > 1 || !goes.has(x.label));
        return back + this._fmLive(m, s.id) + section({ key: 'direct', title: T('fm_h_direct'), body: uses || `<p class="muted">${this._fmNone(f, T('fm_felt_none'))}</p>` })
          + (far.length ? section({ key: 'felt', title: T('fm_h_felt'), body: `<p class="muted">${T('fm_felt_lead')}</p>` + far.map((x) => row({ key: 'ft-' + x.label, act: 'fm-fn', data: { id: x.label }, title: esc(this._fnName(x.label)), sub: `${x.steps > 1 ? P('fm_far', x.steps - 1) + ' ' : ''}${way(x)}` })).join('') + (felt.cut ? `<p class="muted">${T('cmp_far_cut')}</p>` : '') }) : '');
      }
      const ents = mapEnts(m), names = ents.map((k) => [k, this._boxName(k)]).sort((a, b) => a[1].localeCompare(b[1]));
      const pick = ents.length ? `<label class="fmpick"><span>${T('fm_pick')}</span><select class="fment"><option value="">${T('fm_pick_none')}</option>${names.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select></label>` : '';
      const all = `<p class="muted fmlead">${T('fm_lead')}</p>${pick}` + section({ key: 'links', title: T('fm_h_links', { n: m.links.length }), body: m.links.length ? m.links.map((l) => this._fmLink(l)).join('') : `<p class="muted">${(m.settings || []).length ? T('fm_none_but') : this._fmNone(f, T('fm_none'))}</p>` })
        // (0.39.0b8) the settings several functions share, which are arrows of the picture like the rest: the list said there was nothing
        + ((m.settings || []).length ? section({ key: 'sets', title: P('fm_h_sets', m.settings.length), body: `<p class="muted">${T('fm_sets_lead')}</p>` + m.settings.map((x) => row({ key: 'set-' + x.ent, act: 'fm-ent', data: { id: x.ent }, title: esc(this._boxName(x.ent)), sub: esc(x.read.map((y) => this._fnName(y.label)).join(', ')) })).join('') }) : '');
      const both = m.both.length ? section({ key: 'both', title: T('fm_h_both'), body: `<p class="muted">${T('fm_both_lead')}</p><ul class="fmdir">${m.both.flatMap((b) => b.ents.map((e) => `<li data-key="${esc(b.a + b.b + e.ent)}"><b title="${esc(e.ent)}">${esc(this._boxName(e.ent))}</b>: ${e.a.map((x) => this._fmWho(x, b.a)).join(', ')} (${esc(this._fnName(b.a))}), ${e.b.map((x) => this._fmWho(x, b.b)).join(', ')} (${esc(this._fnName(b.b))})</li>`)).join('')}</ul>` }) : '';
      return all + both + this._fmKey(f);
    },
};
