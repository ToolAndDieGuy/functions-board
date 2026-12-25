import { btn, cssColor, esc, feltBy, functionMap, layered, mapEnts, P, page, row, section, T } from '../lib/index.js';

const W = 184, H = 58, PAD = 24;

export const mapPart = {
    /* ======================================================================================================
       part: map: how the functions depend on each other (0.39.0; the page /-/map). Each function a box, an arrow from one to
       another where something the first does is something the second goes by (lib/fnmap.js; read as Home health reads the home,
       _usesRead). An arrow picked says exactly what makes it: which automation sets what, and which goes by it, and how; a function
       picked, what it does for others and what it goes by; an entity picked, every function that feels a change to it, near and
       far, and the way there. The list beside the picture says all of it in words (on a phone it is what is used). It reads only.
       Owns _fm (PARTS): { busy, err, m: the map, o: what it was worked out from, missed: what couldn't be read, sel: { kind: fn |
       link | ent, id } | null, at: when }
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._fm = null; },
        actions: {
          'fm-open': () => { this._showPage({ page: 'map', parts: [] }); },
          'fm-fn': (el) => { this._fmPick('fn', el.dataset.id); },
          'fm-link': (el) => { this._fmPick('link', el.dataset.id); },
          'fm-all': () => { this._fmPick(null); },
          'fm-again': () => { this._fm = null; this._fmPage(); },
          'fm-go': (el) => { this._findGo(el.dataset.key, el.dataset.label); },
          'fm-into': (el) => { this._open(el.dataset.id); },
        },
        change: (t) => { if (!t.classList || !t.classList.contains('fment')) return false; this._fmPick(t.value ? 'ent' : null, t.value); return true; },
        pages: { map: { draw: () => this._fmPage(), title: () => ({ icon: 'mdi:map-outline', text: T('fm_title') }), left: () => { this._fm = null; } } },
      };
    },
    // the page, from its address: all of it, or one function (/-/map/<label>)
    _fmPage() {
      const f = this._fm || (this._fm = { busy: false, err: '', m: null, o: null, sel: null }), lid = this._page.parts[0];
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
      if (kind === 'fn' || (was && was.kind === 'fn')) { this._showPage({ page: 'map', parts: f.sel && f.sel.kind === 'fn' ? [id] : [] }, { replace: true }); if (this._fm) { this._fm.sel = f.sel; this._fmDraw(); } } else this._fmDraw();
    },
    _fmDraw() {
      const f = this._fm;
      if (!f || !this._page || this._page.page !== 'map') return;
      const m = f.m;
      let body;
      if (f.err) body = `<p class="lgerr" role="alert">${esc(T('fm_err', { e: f.err }))}</p>${btn({ act: 'fm-again', icon: 'mdi:refresh', text: T('fm_again') })}`;
      else if (!m) body = `<p class="muted" role="status">${T('hh_reading')}</p>`;
      else if (!m.nodes.length) body = `<p class="muted">${T('fm_no_fns')}</p>`;
      else {
        const ents = mapEnts(m), sel = f.sel, on = sel && sel.kind === 'ent' ? sel.id : '', names = ents.map((k) => [k, this._boxName(k)]).sort((a, b) => a[1].localeCompare(b[1]));
        const pick = ents.length ? `<label class="fmpick"><span>${T('fm_pick')}</span><select class="fment"><option value="">${T('fm_pick_none')}</option>${names.map(([k, n]) => `<option value="${esc(k)}"${k === on ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : '';
        body = `${f.missed ? `<p class="hhbad" role="status">${esc(T('fm_missed', { what: f.missed }))}</p>` : ''}${pick}<div class="fmcols"><div class="fmpic" data-key="pic">${this._fmPicture(f)}</div><div class="fmside" data-key="side">${this._fmSide(f)}</div></div>`;
      }
      this._put(this._$.page, page({ help: 'map', cls: 'fmap', lead: T('fm_lead'), body }));
    },
    // which functions and arrows what is picked is about (null: nothing is, so all are as they are)
    _fmHot(f) {
      const s = f.sel, m = f.m;
      if (!s) return null;
      if (s.kind === 'link') { const l = m.links.find((x) => x.id === s.id); return l ? { fns: new Set([l.from, l.to]), links: new Set([l.id]) } : null; }
      if (s.kind === 'fn') { const ls = m.links.filter((l) => l.from === s.id || l.to === s.id); return { fns: new Set([s.id, ...ls.flatMap((l) => [l.from, l.to])]), links: new Set(ls.map((l) => l.id)) }; }
      const felt = feltBy(s.id, f.o), fns = new Set(felt.all.map((x) => x.label).concat(felt.direct.flatMap((d) => d.labels)));
      return { fns, links: new Set(m.links.filter((l) => l.why.some((y) => y.ent === s.id || y.as === s.id)).map((l) => l.id)), far: new Set(felt.all.filter((x) => x.steps > 1).map((x) => x.label)) };
    },
    _fmPicture(f) {
      const m = f.m, wired = m.nodes.filter((n) => !n.lone).map((n) => n.label), lone = m.nodes.filter((n) => n.lone).map((n) => n.label);
      if (!wired.length) return `<p class="muted fmnone">${T('fm_none')}</p>`;
      // left to right or top to bottom, whichever shows larger in the room there is; drawn smaller to fit, down to where the
      // names can still be read. Past that it scrolls
      const pg = this._$.page, small = !!this._compact, room = [(pg.clientWidth || 1000) * (small ? 1 : 0.6) - 60, (pg.clientHeight || 800) * (small ? 0.5 : 0.7)];
      const lay = (down) => { const at = layered(wired, m.links, () => ({ w: W, h: H }), () => '', down), w = Math.max(...wired.map((k) => at.get(k).x + W)) + PAD * 2, h = Math.max(...wired.map((k) => at.get(k).y + H)) + PAD * 2 + 30; return { down, at, w, h, z: Math.min(1, room[0] / w, room[1] / h) }; };
      if (!f.pos || f.pos.small !== small) { const a = lay(false), b = lay(true); f.pos = Object.assign(b.z > a.z + 0.02 ? b : a, { small }); }
      const { down, at: pos, w, h } = f.pos, z = Math.max(0.8, f.pos.z), hot = this._fmHot(f), X = (k) => pos.get(k).x + PAD, Y = (k) => pos.get(k).y + PAD;
      const twice = new Set(m.links.filter((l) => m.links.some((x) => x.from === l.to && x.to === l.from)).map((l) => l.id));
      // forward, through where the layout left room for a long one (past the boxes between)
      const through = (pts) => pts.slice(1).reduce((d, q, i) => { const p = pts[i], a = down ? 1 : 0, k = Math.max(24, Math.abs(q[a] - p[a]) / 2); return d + (down ? `C${p[0]} ${p[1] + k} ${q[0]} ${q[1] - k} ${q[0]} ${q[1]}` : `C${p[0] + k} ${p[1]} ${q[0] - k} ${q[1]} ${q[0]} ${q[1]}`); }, `M${pts[0][0]} ${pts[0][1]}`);
      const ways = (l) => ((pos.routes && pos.routes.get(l.id)) || []).map((q) => (down ? [q[1] + PAD, q[0] + PAD] : [q[0] + PAD, q[1] + PAD]));
      // back against the flow: past every box it runs beside (a curve like this one reaches three quarters of the way to its handles)
      const back = (l) => {
        const [A, B] = down ? [Y, X] : [X, Y], [a, b] = down ? [H, W] : [W, H], lo = Math.min(A(l.from), A(l.to)), hi = Math.max(A(l.from), A(l.to)) + a;
        const far = Math.max(...wired.filter((k) => A(k) < hi && A(k) + a > lo).map((k) => B(k) + b)) + 16, p = [A(l.from) + a / 2, B(l.from) + b], q = [A(l.to) + a / 2, B(l.to) + b], c = far + Math.max(14, (far - Math.min(p[1], q[1])) / 3), xy = (u, v) => (down ? `${v} ${u}` : `${u} ${v}`);
        return `M${xy(p[0], p[1])}C${xy(p[0], c)} ${xy(q[0], c)} ${xy(q[0], q[1])}`;
      };
      const line = (l) => {
        // out of one side and into the other; back against the flow, round the outside
        const off = twice.has(l.id) ? 10 : 0;
        if (down) {
          const x1 = X(l.from) + W / 2 + off, y1 = Y(l.from) + H, x2 = X(l.to) + W / 2 + off, y2 = Y(l.to);
          return y2 >= y1 ? through([[x1, y1], ...ways(l).filter((q) => q[1] > y1 && q[1] < y2), [x2, y2]]) : back(l);
        }
        const x1 = X(l.from) + W, y1 = Y(l.from) + H / 2 + off, x2 = X(l.to), y2 = Y(l.to) + H / 2 + off;
        if (x2 >= x1) return through([[x1, y1], ...ways(l).filter((q) => q[0] > x1 && q[0] < x2), [x2, y2]]);
        return back(l);
      };
      const lines = m.links.map((l) => { const d = line(l), c = hot ? (hot.links.has(l.id) ? ' hot' : ' dim') : ''; return `<g class="fml${l.starts ? '' : ' weak'}${c}" data-act="fm-link" data-id="${esc(l.id)}"><title>${esc(this._fmLinkName(l))}</title><path class="hit" d="${d}"/><path class="ln" d="${d}" marker-end="url(#fmarr${c.trim()})"/></g>`; }).join('');
      const arr = ['', 'hot', 'dim'].map((c) => `<marker id="fmarr${c}" class="fmarr ${c}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z"/></marker>`).join('');
      const box = (k) => { const l = this._labelMap.get(k) || {}, n = m.nodes.find((x) => x.label === k), c = hot ? (hot.fns.has(k) ? (hot.far && hot.far.has(k) ? ' far' : ' hot') : ' dim') : ''; return `<button class="fmn${c}" data-key="n-${esc(k)}" data-act="fm-fn" data-id="${esc(k)}" aria-pressed="${!!(f.sel && f.sel.kind === 'fn' && f.sel.id === k)}" style="left:${X(k)}px;top:${Y(k)}px;width:${W}px;height:${H}px"><ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}" aria-hidden="true"></ha-icon><span><b>${esc(this._fnName(k))}</b><small>${esc(T('fm_box', { out: n.out, into: n.into }))}</small></span></button>`; };
      return `<div class="fmscroll" tabindex="0" role="group" aria-label="${esc(T('fm_pic_a', { n: wired.length, links: m.links.length }))}"><div class="fmfit" style="width:${Math.ceil(w * z)}px;height:${Math.ceil(h * z)}px"><div class="fmin" style="width:${w}px;height:${h}px;transform:scale(${z.toFixed(3)})"><svg width="${w}" height="${h}" aria-hidden="true"><defs>${arr}</defs>${lines}</svg>${wired.map(box).join('')}</div></div></div>`
        + `<p class="fmkey muted"><span class="fmk1"></span>${T('fm_key_starts')} <span class="fmk2"></span>${T('fm_key_asks')}</p>`
        + (lone.length ? `<p class="muted fmlone">${P('fm_lone', lone.length, { list: esc(lone.map((k) => this._fnName(k)).join(', ')) })}</p>` : '');
    },
    _fmLinkName(l) { return `${this._fnName(l.from)} → ${this._fnName(l.to)}`; },
    /* ---------- in words */
    _fmWho(id, label) { return `<button class="lnk" data-act="fm-go" data-key="${esc(id)}" data-label="${esc(label || '')}" title="${esc(id)}">${esc(this._boxName(id))}</button>`; },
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
    _fmSide(f) {
      const m = f.m, s = f.sel, back = btn({ kind: 'text', act: 'fm-all', icon: 'mdi:arrow-left', text: T('fm_all') });
      if (s && s.kind === 'link') { const l = m.links.find((x) => x.id === s.id); if (l) return back + section({ key: 'link', title: esc(this._fmLinkName(l)), body: `<p class="muted">${l.starts ? T('fm_link_starts', { a: esc(this._fnName(l.from)), b: esc(this._fnName(l.to)) }) : T('fm_link_asks', { a: esc(this._fnName(l.from)), b: esc(this._fnName(l.to)) })}</p>${this._fmLink(l, true)}` }); }
      if (s && s.kind === 'fn') {
        const out = m.links.filter((l) => l.from === s.id), into = m.links.filter((l) => l.to === s.id), nm = esc(this._fnName(s.id)), part = (key, title, ls, none) => section({ key, title, body: ls.length ? ls.map((l) => this._fmLink(l)).join('') : `<p class="muted">${none}</p>` });
        return back + `<div class="fmhead"><h3>${nm}</h3>${btn({ act: 'fm-into', icon: 'mdi:sitemap-outline', text: T('fm_into'), data: { id: s.id }, label: T('fm_into_a', { name: this._fnName(s.id) }) })}</div>` + part('into', T('fm_h_into'), into, T('fm_into_none')) + part('out', T('fm_h_out'), out, T('fm_out_none'));
      }
      if (s && s.kind === 'ent') {
        const felt = feltBy(s.id, f.o), nm = esc(this._boxName(s.id)), way = (x) => x.path.slice(1).map((k) => esc(this._boxName(k))).join(' → '), HOW = { starts: T('fm_d_starts'), asks: T('fm_d_asks'), sets: T('fm_d_sets') };
        return back + section({ key: 'felt', title: T('fm_h_felt', { name: nm }), body: felt.all.length ? felt.all.map((x) => row({ key: 'ft-' + x.label, act: 'fm-fn', data: { id: x.label }, title: esc(this._fnName(x.label)), sub: `${x.steps > 1 ? P('fm_far', x.steps - 1) + ' ' : ''}${way(x)}` })).join('') : `<p class="muted">${T('fm_felt_none')}</p>` })
          + section({ key: 'direct', title: T('fm_h_direct'), body: `<ul class="fmdir">${felt.direct.map((d) => `<li>${this._fmWho(d.id, d.labels[0])} ${HOW[d.how]}${d.labels.length ? ` · ${esc(d.labels.map((l) => this._fnName(l)).join(', '))}` : ''}</li>`).join('')}</ul>` });
      }
      const all = section({ key: 'links', title: T('fm_h_links', { n: m.links.length }), body: m.links.length ? m.links.map((l) => this._fmLink(l)).join('') : `<p class="muted">${T('fm_none')}</p>` });
      const both = m.both.length ? section({ key: 'both', title: T('fm_h_both'), body: `<p class="muted">${T('fm_both_lead')}</p><ul class="fmdir">${m.both.flatMap((b) => b.ents.map((e) => `<li data-key="${esc(b.a + b.b + e.ent)}"><b title="${esc(e.ent)}">${esc(this._boxName(e.ent))}</b>: ${e.a.map((x) => this._fmWho(x, b.a)).join(', ')} (${esc(this._fnName(b.a))}), ${e.b.map((x) => this._fmWho(x, b.b)).join(', ')} (${esc(this._fnName(b.b))})</li>`)).join('')}</ul>` }) : '';
      return all + both;
    },
};
