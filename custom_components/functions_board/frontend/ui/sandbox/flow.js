// part: sandbox (ui/sandbox.js, which joins its files): what one thing set off, step by step on the board: the arrows lit, the bar that steps through it.
import { clock, esc, flowCrossings, flowPath, fmtDur, lessMotion, newsOf, OUTCOME, sbxTopic, shorten, SVC_RE, T, tlLit, tlLitAt, tlStep } from '../../lib/index.js';

export const sandboxPartFlow = {
    // ---- the flow view: what one thing you did set off, step by step on the board. Each step lights its arrow (or
    // its box), gets a number, and a dot runs along it; what isn't on the board gets a temporary dashed box
    _sbxLight(id, auto) {
      const g = this._sbx;
      if (!g) return;
      g.sel = id;
      g.selYou = !auto;
      const act = (g.acts || []).find((x) => id >= x.a && id <= x.b);
      const f = act && (this._flow && this._flow.act === act ? this._flow : this._flowBuild(act));
      if (!f || !f.steps.length) { if (!auto) this._renderSbx(); return; }
      const fresh = f !== this._flow;
      this._clock.cancel('lit');
      this._flow = f;
      this._sel = null;
      // the whole run in view if it reads at that size; otherwise the view follows the steps as they play
      if (fresh) { const all = this._flowRects(f, f.steps.map((x, i) => i)); if (all && this._fitK(all) >= 0.6) this._frameKeys(f.keys, [...f.ghosts.values()]); }
      this._renderSbx();
      if (auto) { this._flowPlay(); return; }
      let i = f.steps.findIndex((x) => x.e.id === id);
      if (i < 0) i = Math.max(0, f.steps.filter((x) => x.e.id < id).length - 1);
      this._flowGo(i, true);
    },
    _flowBuild(act) {
      const g = this._sbx, eng = g.eng, vis = this._visibleKeys(), E = this._visEdges();
      const by = new Map(eng.log.map((e) => [e.id, e])), es = newsOf(eng.log).filter((e) => e.id >= act.a && e.id <= act.b && e.kind !== 'note');
      // a board box for a key: itself, the MQTT box a topic is under (zigbee2mqtt/lamp for zigbee2mqtt/lamp/set), the
      // device box of an entity the board shows only as its device (an action on a device runs on its entities,
      // 0.11.1), the area, floor or label box it was reached through, or a temporary one
      const res = (k) => {
        if (!k) return null;
        if (vis.has(k)) return k;
        if (k.startsWith('mqtt:')) {
          const t = k.slice(5);
          for (const n of vis) if (n.startsWith('mqtt:')) { const b = n.slice(5); if (b === t || t.startsWith(b + '/') || sbxTopic(b, t)) return n; }
        }
        const reg = this._entMap.get(k);
        if (reg && reg.device_id && vis.has('device:' + reg.device_id)) return 'device:' + reg.device_id;
        for (const n of vis) if (/^(area|floor|label):/.test(n)) { const t = this._tgt.get(n); if (t && t.entities.includes(k)) return n; }
        return '~' + k;
      };
      const edgeFor = (a, b, role) => {
        const c = E.filter((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
        return c.find((x) => x.role === role && x.from === a) || c.find((x) => x.from === a) || c[0] || null;
      };
      // a call's MQTT messages and events are drawn as its arrows
      const kids = new Map();
      es.forEach((e) => { const c = by.get(e.cause); if ((e.kind === 'mqtt' || e.kind === 'event') && c && c.kind === 'call') { if (!kids.has(c.id)) kids.set(c.id, []); kids.get(c.id).push(e.key); } });
      const ghosts = new Map(), keys = new Set(), steps = [];
      const ghost = (gk, anchor, before) => {
        if (gk[0] !== '~' || ghosts.has(gk)) return;
        const k = gk.slice(1), p = k.indexOf(':'), pre = p > 0 && !k.slice(0, p).includes('.') ? k.slice(0, p) : '';
        const name = pre === 'mqtt' || pre === 'event' || pre === 'svc' ? k.slice(p + 1) : pre === 'device' ? T('sbx_g_device') : this._boxName(k);
        const kind = pre === 'mqtt' ? T('sbx_g_mqtt') : pre === 'event' ? T('sbx_g_event') : pre === 'svc' ? T('sbx_g_svc') : T('sbx_g_out');
        const icon = pre === 'mqtt' ? 'mdi:access-point' : pre === 'event' ? 'mdi:lightning-bolt-outline' : pre === 'svc' ? (k.startsWith('svc:notify.') ? 'mdi:bell-outline' : 'mdi:cog-outline') : pre === 'device' ? 'mdi:devices' : 'mdi:shape-outline';
        ghosts.set(gk, { key: gk, k, name, kind, icon, title: T('sbx_g_title', { k }), anchor: anchor && anchor[0] !== '~' ? anchor : null, before, w: Math.round(Math.max(140, Math.min(260, 58 + Math.max(name.length * 7.4, kind.length * 6)))), h: 46 });
      };
      es.forEach((e) => {
        const c = by.get(e.cause), links = [];
        let box = null, from = [], to = [];
        // something you did that isn't a box (Home Assistant starting, a webhook): the step is on what it started; a
        // device's button pressed comes from the device's box when it's on the board
        if (e.kind === 'trigger') { const src = e.src || (c && ['state', 'event', 'mqtt'].includes(c.kind) ? c.key : c && c.kind === 'did' ? (vis.has(c.key) ? c.key : null) : e.ent); if (src) from = [src]; else box = e.key; to = [e.key]; }
        else if (e.kind === 'cond') { from = e.ents || []; to = [e.key]; if (!from.length) box = e.key; }
        else if (e.kind === 'call') {
          to = [...new Set((e.ents || []).concat(kids.get(e.id) || []))];
          if (!to.length && SVC_RE.test(e.svc || '')) to = ['svc:' + e.svc];
          if (e.key) from = [e.key]; else { box = to[0] || null; to = []; }
          if (!to.length) box = e.key;
        } else box = e.key;
        const role = { trigger: 'trigger', cond: 'condition', call: 'call' }[e.kind];
        from.forEach((x) => to.forEach((y) => {
          const a = res(x), b = res(y);
          if (!a || !b || a === b) return;
          // a box that stands in for what was reached (a device for its entity, an area for its lights) says which
          const via = b !== y && b[0] !== '~' && !y.startsWith('mqtt:') ? y : null, old = links.find((l) => l.a === a && l.b === b);
          if (old) { if (via && !old.via.includes(via)) old.via.push(via); return; }
          const ed = a[0] !== '~' && b[0] !== '~' ? edgeFor(a, b, role) : null;
          links.push({ a, b, edge: ed ? ed.id : null, rev: !!ed && ed.from !== a, via: via ? [via] : [] });
          ghost(a, b, true); ghost(b, a, false);
          [a, b].forEach((k) => { if (k[0] !== '~') keys.add(k); });
        }));
        const was = box;
        if (box) { box = res(box); ghost(box, links.length ? links[0].a : null, false); if (box[0] !== '~') keys.add(box); }
        if (!links.length && !box) return;
        steps.push({ e, links, box: links.length ? null : box, via: box && box !== was && box[0] !== '~' && !was.startsWith('mqtt:') ? [was] : [] });
      });
      const f = { act, steps, ghosts, keys: [...keys], at: -1, cond: new Map(), reached: new Set() };
      this._flowPlace(f);
      return f;
    },
    // temporary boxes go next to what they touch: sources before it, the rest after, clear of the board's boxes, at the
    // nearest spot whose arrow runs through the fewest of them
    _flowPlace(f) {
      const m = this._model, V = this._vert(), M = 14;
      const rects = [...this._visibleKeys()].map((k) => m.nodes.get(k)).filter(Boolean).map((n) => ({ k: n.key, x: n.x, y: n.y, w: n.w, h: n.h }));
      const hit = (r) => rects.some((o) => r.x < o.x + o.w + M && o.x < r.x + r.w + M && r.y < o.y + o.h + M && o.y < r.y + r.h + M);
      const first = f.keys.length ? m.nodes.get(f.keys[0]) : null;
      f.ghosts.forEach((g) => {
        const n = (g.anchor && m.nodes.get(g.anchor)) || first || { key: null, x: 0, y: 0, w: 0, h: 0 };
        const others = rects.filter((o) => o.k !== n.key);
        let best = null;
        // across the flow (beside it, then a step further out) and along it, above and below
        for (const gap of [64, 200]) for (const before of [true, false]) for (let i = 0; i < 13; i++) {
          const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (V ? g.w + 16 : g.h + 14);
          const r = V ? { x: n.x + (n.w - g.w) / 2 + off, y: before ? n.y - gap - g.h : n.y + n.h + gap, w: g.w, h: g.h }
            : { x: before ? n.x - gap - g.w : n.x + n.w + gap, y: n.y + (n.h - g.h) / 2 + off, w: g.w, h: g.h };
          if (hit(r)) continue;
          const p = g.before ? flowPath(r, n, V) : flowPath(n, r, V);
          const score = Math.hypot(r.x + r.w / 2 - n.x - n.w / 2, r.y + r.h / 2 - n.y - n.h / 2) + 600 * flowCrossings(p.segs, others) + (before !== g.before ? 160 : 0);
          if (!best || score < best.score) best = { r, score };
        }
        const r = best ? best.r : V ? { x: n.x, y: n.y + n.h + 64, w: g.w, h: g.h } : { x: n.x + n.w + 64, y: n.y, w: g.w, h: g.h };
        Object.assign(g, { x: Math.round(r.x), y: Math.round(r.y) });
        rects.push({ k: g.key, x: g.x, y: g.y, w: g.w, h: g.h });
      });
    },
    _flowPlay() {
      const f = this._flow;
      if (!f) return;
      this._clock.cancel('lit');
      if (lessMotion()) { this._flowGo(f.steps.length - 1, false); return; }
      let i = 0;
      const tick = () => {
        if (this._flow !== f) return;
        this._flowGo(i, true);
        // a long flow plays a little faster: ten seconds or so in all. A step with words over a box waits long enough
        // to read them (0.11.1)
        const words = this._flowSays(f.steps[i]).reduce((n, [, t]) => n + t.length, 0);
        const ms = Math.max(450, Math.min(850, 10000 / f.steps.length), words ? Math.min(5000, 1200 + 45 * words) : 0);
        if (++i < f.steps.length) this._clock.after('lit', ms, tick);
      };
      tick();
    },
    _flowGo(i, anim) {
      const f = this._flow;
      if (!f || !f.steps.length) return;
      f.at = Math.max(0, Math.min(f.steps.length - 1, i));
      f.anim = !!anim;
      const keys = new Set(), edges = new Set();
      f.cond = new Map(); f.reached = new Set();
      f.steps.slice(0, f.at + 1).forEach((s) => {
        const touch = (k) => { if (!k) return; if (k[0] === '~') f.reached.add(k); else keys.add(k); };
        touch(s.box);
        s.links.forEach((l) => {
          touch(l.a); touch(l.b);
          if (l.edge) edges.add(l.edge);
          if (s.e.kind === 'cond') f.cond.set(l.edge || l.a + '>' + l.b, { ok: s.e.ok, title: T('sbx_cond_mark', { text: s.e.text, res: s.e.ok ? T('sbx_true') : T('sbx_false') }) + (s.e.why ? '\n' + s.e.why : '') });
        });
      });
      const cur = f.steps[f.at];
      f.now = cur.box || cur.links[cur.links.length - 1].b;
      this._lit = { keys, edges, now: f.now[0] === '~' ? null : f.now };
      if (this._sbx) this._sbx.sel = cur.e.id;
      this._applyFocus();
      this._flowBar();
      this._flowFollow(f, f.at);
      this._flowRows();
      if (anim) {
        const el = f.now[0] === '~' ? this._$.flow.querySelector(`.ghost[data-g="${CSS.escape(f.now)}"]`) : this._els.get(f.now);
        if (el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
      }
    },
    // a step in words, by name: who called what, who waits
    _flowText(e) {
      const nm = (k) => this._boxName(k), t = this._sbxText(e).main;
      if (e.kind === 'call' && e.key) {
        const to = (e.ents || []).map(nm).join(', ');
        if (/^script\./.test(e.svc || '') || ((e.svc || '').startsWith('script.turn_on') && to)) return T('sbx_f_runs', { a: nm(e.key), b: to || nm(e.svc) });
        return T('sbx_f_calls', { a: nm(e.key), svc: e.svc, to: to ? ' → ' + to : '' });
      }
      if (e.kind === 'wait' && e.key) return T('sbx_f_waits', { a: nm(e.key), w: String(e.text || '').replace(/^./, (c) => c.toLowerCase()) });
      if (e.kind === 'cond' && e.key) return T('sbx_f_checks', { a: nm(e.key), c: t });
      return t;
    },
    // a step's words over the boxes that stand in for what it reached: [[box, words]]
    _flowSays(st) {
      return st.links.filter((l) => l.via.length).map((l) => [l.b, l.via]).concat(st.box && st.via.length ? [[st.box, st.via]] : [])
        .map(([k, via]) => [k, this._flowSay(st.e, via)]).filter(([, t]) => t);
    },
    // what a step did to the entities a box stands in for: the call, to which of them, with its settings; or the change
    _flowSay(e, via) {
      const nm = (k) => this._boxName(k);
      if (e.kind === 'call') {
        const set = Object.entries(e.data || {}).filter(([k, v]) => !/^(entity_id|device_id|area_id|floor_id|label_id)$/.test(k) && v != null && typeof v !== 'object').slice(0, 2).map(([k, v]) => `${k}: ${v}`);
        return `${e.svc} → ${via.map(nm).join(', ')}${set.length ? ' (' + set.join(', ') + ')' : ''}`;
      }
      return this._sbxText(e).main;
    },
    // the boxes of some steps, as one rectangle on the board
    _flowRects(f, idx) {
      const m = this._model, rs = [];
      idx.forEach((i) => { const s = f.steps[i]; [s.box, ...s.links.flatMap((l) => [l.a, l.b])].forEach((k) => { const r = k && (k[0] === '~' ? f.ghosts.get(k) : m.nodes.get(k)); if (r) rs.push(r); }); });
      if (!rs.length) return null;
      const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
      return { x0, y0, x1: Math.max(...rs.map((r) => r.x + r.w)), y1: Math.max(...rs.map((r) => r.y + r.h)) };
    },
    // the part of the board left free by the drawer and the bar along its foot, and the zoom a rectangle fits at
    _flowArea() { return { W: this._openWidth(), H: this._openHeight() - (this._$.litbar.hidden ? 20 : this._$.litbar.offsetHeight + 30), pad: 50 }; },
    // a step out of view: glide to it, at the same zoom unless it doesn't fit
    _flowFollow(f, i) {
      let R = this._flowRects(f, [i]);
      if (!R) return;
      // a step too long to fit even zoomed out: the box it reaches
      if (this._fitK(R) < 0.35 && f.now) { const n = f.now[0] === '~' ? f.ghosts.get(f.now) : this._model.nodes.get(f.now); if (n) R = { x0: n.x, y0: n.y, x1: n.x + n.w, y1: n.y + n.h }; }
      const a = this._flowArea(), v = this._view;
      if (R.x0 * v.k + v.x >= a.pad / 2 && R.y0 * v.k + v.y >= a.pad / 2 && R.x1 * v.k + v.x <= a.W - a.pad / 2 && R.y1 * v.k + v.y <= a.H - a.pad / 2) return;
      const k = Math.max(0.35, Math.min(v.k, this._fitK(R)));
      const to = { k, x: a.W / 2 - ((R.x0 + R.x1) / 2) * k, y: a.H / 2 - ((R.y0 + R.y1) / 2) * k }, from = { ...v }, t0 = performance.now(), ms = lessMotion() ? 0 : 380;
      this._clock.cancel('follow');
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        this._view = { k: from.k + (to.k - from.k) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
        this._applyView();
        if (t < 1) this._clock.frame('follow', step);
        // (a comparison's visit to the sandbox is a look: the board goes back to where it was, so where it went isn't kept)
        else if (!(this._sbx && this._sbx.cmp)) this._saveView();
      };
      this._clock.frame('follow', step);
    },
    // a step of the bar (the timeline's: first, back, forward, last) along the flow's steps
    _flowStep(dir) {
      const f = this._flow;
      if (!f) return;
      const at = tlStep(f.steps.map((x, i) => i), f.at, dir);
      if (at.id != null && at.id !== f.at) this._flowGo(at.id, true);
    },
    _flowBar() {
      const f = this._flow, b = this._$.litbar;
      if (!f) return;
      const cur = f.steps[f.at], ct = { main: this._flowText(cur.e), sub: this._sbxText(cur.e).sub };
      const chips = f.steps.map((s, i) => { const t = this._flowText(s.e); return `<button class="lstep fstep ${i <= f.at ? 'on' : ''} ${i === f.at ? 'cur' : ''}" data-act="flow-go" data-i="${i}" title="${esc(t)}"><i class="fsn">${i + 1}</i>${esc(shorten(t, 34))}</button>`; }).join('<span class="larr">→</span>');
      b.classList.add('flowbar');
      b.innerHTML = `<div class="fhead">${this._tlBarHtml('flow', { n: f.at + 1, of: f.steps.length }, ct.main)}<span class="fcur" title="${esc(ct.main + (ct.sub ? '\n' + ct.sub : ''))}">${esc(ct.main)}</span><span class="fbtns"><button data-act="flow-play">${T('replay')}</button>${this._sbx && f.act && f.act.step0 != null ? `<button data-act="flow-undo" title="${T('sbx_flow_undo_t')}">${T('sbx_flow_undo')}</button>` : ''}<button data-act="lit-clear">${T('clear')}</button></span></div><div class="fsteps">${chips}</div>`;
      b.hidden = false;
      this._litSteps = null; this._litRun = null;
      this._fitLitbar();
      const c = b.querySelector('.fstep.cur'), row = b.querySelector('.fsteps');
      if (c && row) { const l = c.offsetLeft - row.offsetLeft; if (l < row.scrollLeft || l + c.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = Math.max(0, l - row.clientWidth / 3); }
    },
    // the timeline in the drawer follows: the current step's row, and the flow's rows numbered
    _flowRows() {
      const f = this._flow, box = this._$.drawer.querySelector('.sbtl');
      if (!f || !box) return;
      const cur = f.steps[f.at] && f.steps[f.at].e.id;
      box.querySelectorAll('.dbrow').forEach((r) => {
        const on = +r.dataset.id === cur;
        r.classList.toggle('on', on);
        if (on) { const top = r.offsetTop - box.offsetTop; if (top < box.scrollTop || top + r.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - box.clientHeight / 3); }
      });
    },
    // the parts of the flow drawn over the board: temporary boxes and their arrows, step numbers, and what's waiting
    _paintFlow() {
      const box = this._$.flow, svg = this._$.flowx, g = this._sbx, f = this._flow, m = this._model;
      if (!box || !svg) return;
      if (!g || !m || !this._sbxOn()) { box.innerHTML = ''; svg.innerHTML = ''; return; }
      const rect = (k) => (k && k[0] === '~' ? f && f.ghosts.get(k) : m.nodes.get(k));
      const html = [], arr = [], spots = new Map();
      const spot = (x, y, i, cur) => {
        const id = Math.round(x / 4) + ',' + Math.round(y / 4), s = spots.get(id) || { x, y, ns: [], cur: false };
        s.ns.push(i); s.cur = s.cur || cur; spots.set(id, s);
      };
      const mark = (ok, x, y, title) => `<g class="cres ${ok === true ? 'ok' : ok === false ? 'bad' : 'unk'}" transform="translate(${x},${y})"><circle r="8"></circle>${ok === true ? '<path d="M-3.6,0.2 L-1.1,2.8 L3.8,-2.6"></path>' : ok === false ? '<path d="M-3,-3 L3,3 M3,-3 L-3,3"></path>' : '<text y="3.6" text-anchor="middle">?</text>'}<title>${esc(title)}</title></g>`;
      if (f && f.at >= 0) {
        f.ghosts.forEach((gh) => html.push(`<div class="ghost${f.reached.has(gh.key) ? '' : ' far'}${f.now === gh.key ? ' now' : ''}" data-act="flow-ghost" data-g="${esc(gh.key)}" style="left:${gh.x}px;top:${gh.y}px;width:${gh.w}px;height:${gh.h}px" title="${esc(gh.title)}"><ha-icon icon="${gh.icon}"></ha-icon><span class="gt"><b>${esc(gh.name)}</b><small>${esc(gh.kind)}</small></span></div>`));
        f.steps.slice(0, f.at + 1).forEach((s, i) => {
          const cur = i === f.at;
          s.links.forEach((l, j) => {
            let mid = l.edge && this._edgeMid ? this._edgeMid.get(l.edge) : null;
            if (!l.edge) {
              const A = rect(l.a), B = rect(l.b);
              if (!A || !B) return;
              const p = flowPath(A, B, this._vert());
              arr.push(`<path class="fx${cur ? ' cur' : ''}${s.e.kind === 'cond' ? ' cond' : ''}" d="${p.d}" marker-end="url(#fb-amber)"></path>`);
              if (cur && f.anim && j === 0) arr.push(`<circle class="fdot" r="5.5"><animateMotion begin="indefinite" dur="0.65s" fill="freeze" path="${p.d}"></animateMotion></circle>`);
              const c = s.e.kind === 'cond' && f.cond.get(l.a + '>' + l.b);
              if (c) arr.push(mark(c.ok, p.mid[0], p.mid[1], c.title));
              mid = p.mid;
            }
            if (mid && j === 0) spot(mid[0] + 15, mid[1] + 15, i + 1, cur);
          });
          if (!s.links.length && s.box) { const R = rect(s.box); if (R) spot(R.x, R.y, i + 1, cur); }
        });
      }
      // steps in words over a box that stands in for what they reached: which of a device's entities was called and
      // with what, or changed to what (0.11.1). Each box keeps the words of the last step to reach it until a later
      // one does; the current step's are marked
      if (f && f.at >= 0) {
        const say = new Map();
        f.steps.slice(0, f.at + 1).forEach((st, i) => this._flowSays(st).forEach(([k, t]) => say.set(k, { t, now: i === f.at })));
        say.forEach(({ t, now }, k) => { const R = rect(k); if (R) html.push(`<div class="fsay${now ? ' now' : ''}" data-key="${esc(k)}" style="left:${R.x + R.w / 2}px;top:${R.y - 12}px" title="${esc(t)}">${esc(t)}</div>`); });
      }
      // what's waiting in the sandbox, and for how long on its clock
      const due = new Map();
      g.eng.pending().forEach((p) => { if (p.key && !due.has(p.key) && m.nodes.has(p.key)) due.set(p.key, p); });
      due.forEach((p, k) => { const R = m.nodes.get(k); html.push(`<div class="fwait" style="left:${R.x + R.w - 6}px;top:${R.y}px" title="${esc(p.label)}"><ha-icon icon="mdi:timer-sand"></ha-icon>${esc(fmtDur(Math.max(0, p.at - g.eng.now)))}</div>`); });
      spots.forEach((s) => html.push(`<div class="fnum${s.cur ? ' cur' : ''}" data-act="flow-go" data-i="${s.ns[0] - 1}" style="left:${s.x}px;top:${s.y}px">${s.ns.length > 3 ? `${s.ns[0]} ${s.ns[1]} … ${s.ns[s.ns.length - 1]}` : s.ns.join(' ')}</div>`));
      box.innerHTML = html.join('');
      svg.innerHTML = arr.join('');
      if (f && f.anim) svg.querySelectorAll('animateMotion').forEach((x) => { try { x.beginElement(); } catch (er) { /* no SMIL */ } });
    },
    // o.atOnce: everything lit at once, with no replay (a step along a timeline)
    _lightSteps(steps, run, o) {
      const m = this._model;
      if (!m) return;
      // (0.37.0) which boxes light, in what order, and the arrow for each move: the timeline's rule (lib/timeline.js)
      const lit = tlLit(steps, (k) => m.nodes.has(k), m.edges), keys = lit.keys;
      this._clock.cancel('lit');
      if (!keys.length && !(run && run.keys.length)) { this._toast(T('nothing_in_this_step_is')); return; }
      this._sel = null;
      this._frameKeys(keys.concat(run ? run.keys : []));
      let i = o && o.atOnce ? Math.max(0, keys.length - 1) : 0;
      const tick = () => {
        const at = tlLitAt(lit, i + 1, run);
        i = at.at;
        this._lit = { keys: at.keys, edges: at.edges, now: at.now };
        this._applyFocus();
        this._litBar(steps, i, run);
        if (i < keys.length) this._clock.after('lit', 650, tick);
      };
      tick();
    },
    _litBar(steps, at, run) {
      const b = this._$.litbar;
      const runPart = run && run.tr ? `<span class="lrun"><b>${esc(this._boxName(run.e.key))}</b> · ${esc(clock(run.tr.timestamp && run.tr.timestamp.start))} · ${esc((run.tr.not_triggered ? { text: T('didn_t_fire') } : OUTCOME(run.tr)).text)}</span>` : '';
      b.classList.remove('flowbar');
      b.innerHTML = `<div class="lsteps">${steps.map((s, i) => `<span class="lstep ${i < at ? 'on' : ''}">${esc(this._stepText(s))}</span>`).join('<span class="larr">→</span>')}</div><div class="lbtns">${runPart}${steps.length > 1 ? `<button data-act="lit-replay">${T('replay')}</button>` : ''}${run && run.e && run.e.run && !run.e.gone ? `<button data-act="lit-trace">${T('open_trace')}</button>` : ''}${run && run.tr && run.tr.timestamp && run.tr.timestamp.start && !this._ver && !this._sbxOn() ? `<button data-act="lit-sbx" title="${esc(T('lit_sbx_t'))}">${T('lit_sbx')}</button>` : ''}<button data-act="lit-clear">${T('clear')}</button></div>`;
      b.hidden = false;
      this._litSteps = steps; this._litRun = run || null;
      this._fitLitbar();
    },
    _clearLit(quiet) {
      this._clock.cancel('lit');
      const was = !!this._lit, fl = !!this._flow;
      this._lit = null; this._litSteps = null; this._litRun = null; this._flow = null;
      this._$.litbar.hidden = true;
      this._$.litbar.classList.remove('flowbar');
      if (was && !quiet) this._applyFocus();
      else if (fl) { this._paintFlow(); this._drawEdges(); }
    },
    _openLitTrace() {
      const run = this._litRun, r = run && run.e && run.e.run;
      if (!r) return;
      this._openDrawer(`/config/${r.domain}/trace/${encodeURIComponent(r.item_id)}?run_id=${encodeURIComponent(r.run_id)}`,
        T('trace', { boxName: this._boxName(run.e.key), extra: run.tr ? ' · ' + clock(run.tr.timestamp && run.tr.timestamp.start) : '' }), { from: { word: T('go_back_run'), at: { fn: this._data.ui.current, panel: 'history', keep: true, item: run.e.id } } });
    },
};
