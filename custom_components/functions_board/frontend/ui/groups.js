import { esc, findFunctions, HELPER_DOMAINS, HELPER_PLATFORMS, P, T, TGT_RE, TYPE } from '../lib/index.js';

export const groupsPart = {
    /* ======================================================================================================
       part: groups: what goes together: a label's items and categories, how pieces are wired across the home, and the groups the
       import offers and makes. Used by Sort into functions and Home.
       ====================================================================================================== */

    /* ---------- types ---------- */
    _scopeOf(id) {
      const d = id.split('.')[0];
      if (d === 'automation') return 'automation';
      if (d === 'script') return 'script';
      const reg = this._entMap.get(id);
      if (HELPER_DOMAINS.has(d) || (reg && HELPER_PLATFORMS.has(reg.platform))) return 'helpers';
      return null;
    },
    _tagOf(key) {
      if (key.startsWith('device:')) return T('device');
      if (key.startsWith('svc:')) return T('action');
      if (key.startsWith('event:')) return T('event');
      if (key.startsWith('mqtt:')) return T('mqtt');
      if (key.startsWith('nact:')) return T('button');
      if (key.startsWith('nr:')) return T('node_red');
      if (TGT_RE.test(key)) return TYPE[key.slice(0, key.indexOf(':'))];
      const s = this._scopeOf(key);
      if (s === 'automation') return T('automation');
      if (s === 'script') return T('script');
      if (s === 'helpers') return T('helper');
      const d = key.split('.')[0];
      return TYPE[d] || d.replace(/_/g, ' ');
    },
    _countText(ids) {
      const c = { a: 0, s: 0, h: 0, o: 0 };
      ids.forEach((id) => { const t = this._scopeOf(id); if (t === 'automation') c.a++; else if (t === 'script') c.s++; else if (t === 'helpers') c.h++; else c.o++; });
      const p = [];
      if (c.a) p.push(P('n_automations', c.a));
      if (c.s) p.push(P('n_scripts', c.s));
      if (c.h) p.push(P('n_helpers', c.h));
      if (c.o) p.push(c.o + ' other');
      return p.join(' · ');
    },
    _memRow(i, c, id) {
      const st = this._hass.states[id], e = this._entMap.get(id), can = this._canLabel(id);
      const name = (st && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id;
      const other = ((e && e.labels) || []).filter((l) => this._data.functions.includes(l) && l !== c.fn).map((l) => this._fnName(l));
      const inFn = c.fn && can && !c.missing.includes(id);
      return `<label class="mrow ${can ? '' : 'nolab'}"><input type="checkbox" data-cmem="${i}" data-id="${esc(id)}" ${can && c.keep.has(id) ? 'checked' : ''} ${inFn || !can ? 'disabled' : ''}>`
        + `<span class="tag">${esc(this._tagOf(id))}</span><span class="mn"><b>${esc(name)}</b>`
        + `<small>${esc(id)}${can ? '' : T('can_t_be_added_no')}${other.length && !inFn ? ` ${c.both ? T('also_in_keep', { other: esc(other.join(', ')) }) : T('in_fn_move', { other: esc(other.join(', ')) })}` : other.length ? ` ${T('already_in', { other: esc(other.join(', ')) })}` : ''}</small></span></label>`;
    },
    // only items in the entity or device registry can carry a label (a YAML automation without id: can't)
    _canLabel(id) { return id.startsWith('device:') || this._entMap.has(id); },
    async _catGroups() {
      const scopes = ['automation', 'script', 'helpers'];
      const lists = await Promise.all(scopes.map((s) => this._ws({ type: 'config/category_registry/list', scope: s }, { fallback: [] })));
      const byId = new Map();
      scopes.forEach((s, i) => (lists[i] || []).forEach((c) => byId.set(s + ':' + c.category_id, c)));
      const byName = new Map();
      this._ents.forEach((e) => Object.entries(e.categories || {}).forEach(([scope, cid]) => {
        const c = byId.get(scope + ':' + cid);
        if (!c) return;
        const k = String(c.name).toLowerCase();
        if (!byName.has(k)) byName.set(k, { name: c.name, icon: c.icon || null, members: new Set() });
        byName.get(k).members.add(e.entity_id);
      }));
      return [...byName.values()];
    },
    // The import's grouping (0.11.0): the parts findFunctions makes of every automation, script and Node-RED flow,
    // with the functions already on the board and your categories, and the offers to merge parts into one function
    // (two parts tied, or a category several parts are filed under). Nothing is merged until the person says so.
    // opt.nodered: Node-RED groups (nrGroups), when the board reads Node-RED.
    _cluster(roles, cats, opt = {}) {
      const catOf = new Map();
      cats.forEach((c) => c.members.forEach((id) => catOf.set(id, String(c.name).toLowerCase())));
      const all = new Map(roles), nrOf = new Map();
      (opt.nodered || []).forEach((g) => {
        const id = 'nr:' + g.id, m = new Map(), put = (ref, role) => (m.get(ref) || m.set(ref, new Set()).get(ref)).add(role);
        g.trig.forEach((x) => put(x, 'trigger')); g.read.forEach((x) => put(x, 'condition')); g.change.forEach((x) => put(x, 'action')); g.calls.forEach((x) => put(x, 'call'));
        all.set(id, m); nrOf.set(id, g);
      });
      const kind = (id) => {
        if (nrOf.has(id)) return 'nodered';
        const sc = this._scopeOf(id);
        return sc === 'helpers' ? 'helper' : sc || (id.startsWith('scene.') ? 'scene' : null);
      };
      const { parts, ties } = findFunctions(all, {
        kind, name: (id) => (nrOf.has(id) ? nrOf.get(id).tabLabel : this._nameOf(id)), cat: (id) => catOf.get(id) || '',
        tab: (id) => (nrOf.get(id) || {}).tabLabel || '', source: (ref) => this._sourceOf(ref),
      });
      const fset = new Set(this._data.functions);
      const fnOf = (id) => { const e = this._entMap.get(id); return ((e && e.labels) || []).filter((l) => fset.has(l)); };
      // 1. a part that's mostly a function already is that function (with the rest of it); parts of one function are one
      const out = [], byFn = new Map(), at = new Map();
      parts.forEach((ids, pi) => {
        const own = ids.filter((id) => !nrOf.has(id)), nr = ids.filter((id) => nrOf.has(id)).map((id) => nrOf.get(id));
        const tally = new Map();
        own.forEach((id) => fnOf(id).forEach((l) => tally.set(l, (tally.get(l) || 0) + 1)));
        let best = null, bn = 0;
        tally.forEach((n, l) => { if (n > bn) { bn = n; best = l; } });
        if (best && bn >= own.length / 2) {
          if (!byFn.has(best)) { byFn.set(best, out.length); out.push({ ids: new Set(), fn: best, source: 'function', nr: [] }); }
          const o = out[byFn.get(best)];
          own.forEach((id) => o.ids.add(id)); o.nr.push(...nr); at.set(pi, byFn.get(best));
        } else { at.set(pi, out.length); out.push({ ids: new Set(own), source: nr.length ? 'nodered' : 'wiring', nr }); }
      });
      byFn.forEach((oi, l) => this._ents.forEach((e) => { if ((e.labels || []).includes(l)) out[oi].ids.add(e.entity_id); }));
      // 2. categories: a part filed under one keeps it; one category holding a single part brings the rest of what's
      //    filed there into it, as before; a category over several parts is an offer to merge them (what's filed
      //    there and in no part is a part of its own); a category over none is a part of its own
      const offers = [];
      const catC = cats.filter((c) => c.members.size >= 2 && [...c.members].some((id) => id.startsWith('automation.') || id.startsWith('script.')));
      const inC = new Map();
      out.forEach((o, oi) => {
        if (o.fn) return;
        let bi = -1, bo = 0;
        catC.forEach((c, ci) => { let ov = 0; o.ids.forEach((id) => { if (c.members.has(id)) ov++; }); if (ov > bo) { bo = ov; bi = ci; } });
        if (bi >= 0 && (bo >= o.ids.size / 2 || bo >= catC[bi].members.size / 2)) inC.set(oi, bi);
      });
      const used = new Set(out.flatMap((o) => [...o.ids]));
      catC.forEach((c, ci) => {
        const ps = [...inC.entries()].filter(([, x]) => x === ci).map(([oi]) => oi);
        const rest = [...c.members].filter((id) => !used.has(id) && !fnOf(id).length);
        if (ps.length === 1) {
          const o = out[ps[0]];
          rest.forEach((id) => o.ids.add(id));
          Object.assign(o, { name: c.name, cat: c.name, icon: c.icon, source: 'both' });
          return;
        }
        const mine = ps.slice();
        if (rest.length >= 2 && rest.some((id) => id.startsWith('automation.') || id.startsWith('script.'))) {
          mine.push(out.length);
          out.push({ ids: new Set(rest), source: 'category', name: c.name, cat: c.name, icon: c.icon, nr: [] });
        }
        mine.forEach((oi) => { out[oi].cat = out[oi].cat || c.name; });
        if (mine.length >= 2) offers.push({ parts: mine.sort((x, y) => x - y), why: 'category', byPart: null, byName: '', viaName: c.name });
      });
      // 3. the ties between parts, except between two functions already made
      const nm = (id) => (!id ? '' : nrOf.has(id) ? T('node_red_named', { name: nrOf.get(id).name }) : this._nameOf(id));
      const devName = (id) => { const e = this._entMap.get(id), d = e && this._devMap.get(e.device_id); return d ? d.name_by_user || d.name || nm(id) : nm(id); };
      ties.forEach((t) => {
        const a = at.get(t.a), b = at.get(t.b);
        if (a === b || (out[a].fn && out[b].fn)) return;
        const byPart = t.by == null ? null : parts[t.a].includes(t.by) ? a : b;
        offers.push({ parts: [a, b].sort((x, y) => x - y), why: t.why, byPart, byName: nm(t.by), viaName: t.why === 'device' ? devName(t.via) : nm(t.via) });
      });
      return { parts: out, offers };
    },
    // what a trigger on ref starts from, for the import (findFunctions): a device's buttons (its event entities, its
    // MQTT topic), an actuator's own state (a light, a switch), or the device; nothing for what everything listens to
    // (people, phones, zones, the sun, speakers) or for helpers (they link pieces their own way)
    _sourceOf(ref) {
      const mq = /^mqtt:([^/]+)\/([^/]+)/.exec(ref);
      if (mq) { const d = this._devs.find((x) => (x.name_by_user || x.name) === mq[2]); return 'buttons:' + (d ? d.id : mq[1] + '/' + mq[2]); }
      if (ref.includes(':') || !ref.includes('.')) return null;
      const dom = ref.split('.')[0], e = this._entMap.get(ref);
      if (/^(person|device_tracker|zone|sun|weather|media_player|tts|notify|calendar|scene|automation|script|conversation|stt|wake_word|assist_satellite)$/.test(dom)) return null;
      if (!e || !e.device_id || e.platform === 'mobile_app' || this._scopeOf(ref) === 'helpers') return null;
      if (dom === 'event') return 'buttons:' + e.device_id;
      return /^(light|switch|fan|siren|valve)$/.test(dom) ? ref : 'dev:' + e.device_id;
    },
    // one row of the import from its pieces: its name, the function it already is (if any), what's missing from that
    // function, what it overlaps; o: { fn, name, cat, icon, source }; names: the names taken so far (lower case)
    _candOf(ids, o, names) {
      const fset = new Set(this._data.functions);
      const fnOf = (id) => { const e = this._entMap.get(id); return ((e && e.labels) || []).filter((l) => fset.has(l)); };
      const rank = (id) => { const t = this._scopeOf(id); return t === 'automation' ? 0 : t === 'script' ? 1 : t === 'helpers' ? 2 : 3; };
      const can = (id) => this._canLabel(id);
      const members = [...ids].filter((id) => this._hass.states[id] || this._entMap.has(id)).sort((x, y) => rank(x) - rank(y) || x.localeCompare(y));
      const tally = new Map();
      members.forEach((id) => fnOf(id).forEach((l) => tally.set(l, (tally.get(l) || 0) + 1)));
      let fn = o.fn || null;
      if (!fn) tally.forEach((n, l) => { if (!fn && n >= members.length * 0.8) fn = l; });
      if (!fn && o.name) this._data.functions.forEach((l) => { if (!fn && this._fnName(l).toLowerCase() === o.name.toLowerCase()) fn = l; });
      const missing = fn ? members.filter((id) => can(id) && !fnOf(id).includes(fn)) : [];
      let name;
      if (fn) name = this._fnName(fn);
      else {
        name = o.name || this._suggestName(members);
        const base = name;
        for (let k = 2; names.has(name.toLowerCase()); k++) name = base + ' ' + k;
        names.add(name.toLowerCase());
      }
      const lab = fn ? this._labelMap.get(fn) : null;
      return {
        name, cat: o.cat || null, fn, missing, members, keep: new Set(members.filter(can)), source: fn && o.source === 'function' ? 'function' : o.source,
        icon: (lab && lab.icon) || o.icon || this._pickIcon(members),
        overlap: fn ? [] : [...tally.entries()].map(([l, n]) => ({ l, n })).sort((x, y) => y.n - x.n),
      };
    },
    _suggestName(members) {
      const STOP = new Set(['the', 'a', 'an', 'of', 'on', 'off', 'to', 'and', 'for', 'in', 'at', 'by', 'with', 'is', 'when', 'if', 'then',
        'set', 'turn', 'new', 'auto', 'automation', 'script', 'input', 'boolean', 'number', 'text', 'select', 'button', 'counter', 'timer',
        'sensor', 'binary', 'switch', 'notify', 'notification', 'run', 'do', 'my']);
      const ACR = new Set(['led', 'ups', 'hvac', 'tv', 'ac', 'pc', 'ha', 'mqtt', 'ir', 'rf', 'ev', 'pv', 'dns', 'vpn', 'wan', 'lan', 'usb', 'nas', 'erv', 'co2', 'voc', 'ai']);
      // 1. the user's own system name: "Garage: left open", "Garage - close", "[Garage] lights"
      const fname = (id) => { const e = this._entMap.get(id), st = this._hass.states[id]; return ((e && e.name) || (st && st.attributes.friendly_name) || '').trim(); };
      const logic = members.filter((id) => /^(automation|script)\./.test(id)).map(fname).filter(Boolean);
      const pre = new Map();
      logic.forEach((n) => {
        const m = n.match(/^\[([^\]]{2,40})\]/) || n.match(/^(.{2,40}?)\s*(?::|\s[-\u2013\u2014|]\s)/);
        if (!m || !/[a-z]{2}/i.test(m[1])) return;
        const k = m[1].trim().toLowerCase(), p = pre.get(k) || { name: m[1].trim(), n: 0 };
        p.n++; pre.set(k, p);
      });
      const best = [...pre.values()].sort((a, b) => b.n - a.n)[0];
      if (best && best.n >= 2 && best.n >= logic.length / 2) return best.name;
      // 2. leading words every automation and script name shares: "Morning lights...", "Morning briefing"
      if (logic.length >= 2) {
        const words = logic.map((n) => n.replace(/[:|\[\]\u2013\u2014]|\s-\s/g, ' ').split(/\s+/).filter(Boolean));
        let k = 0;
        while (k < 4 && words.every((w) => w[k] && w[k].toLowerCase() === words[0][k].toLowerCase())) k++;
        const lead = words[0].slice(0, k).join(' ').replace(/[,.;]+$/, '');
        if (k && /[a-z]{3}/i.test(lead) && !STOP.has(lead.toLowerCase())) return lead;
      }
      // 3. words the entity ids share
      const counts = new Map(), first = new Map();
      members.forEach((id, idx) => {
        const obj = id.split('.')[1] || id;
        new Set(obj.split('_').filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t))).forEach((t) => {
          counts.set(t, (counts.get(t) || 0) + 1);
          if (!first.has(t)) first.set(t, idx * 1000 + obj.indexOf(t));
        });
      });
      const need = Math.max(2, Math.ceil(members.length * 0.34));
      const top = [...counts.entries()].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
      if (top.length) {
        const ref = members.find((id) => top.every((t) => id.includes(t)));
        top.sort((a, b) => (ref ? ref.indexOf(a) - ref.indexOf(b) : first.get(a) - first.get(b)));
        return top.map((t) => (ACR.has(t) ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1))).join(' ');
      }
      const lead = members.find((id) => this._scopeOf(id) === 'helpers') || members[0];
      const st = this._hass.states[lead];
      return (st && st.attributes.friendly_name) || lead;
    },
    // Create (or reuse) the label, file under categories, label every piece that can take a label, and put the
    // function on the board even when some pieces are skipped. Returns { label, done, skipped }.
    // (0.37.1b6, one undo path) one change set: the label and categories made, each piece labelled and filed, all
    // through the Recorder, so Undo takes back each write (checked first: a piece given the label or filed under the
    // category elsewhere since stops it), and Redo makes them again (the pieces follow the label's and categories' new
    // ids). The board's own data (the function on the list, its layout) goes with the step. Before, Undo and Redo were
    // written here: failures quieted, the label counted, Redo running the whole import again
    // (0.39.0b5) opt.keep: a piece that is in another function stays there too; else it moves (r.moved)
    async _importGroup(name, icon, color, ids, withCats, catName, opt = {}) {
      const rec = this._rec(), had = this._labels.find((l) => String(l.name).toLowerCase() === name.toLowerCase());
      const done = [], skipped = [], moved = [];
      let lid = had ? had.label_id : null, cats = null, wasOn = false, layout = null;
      // the board's own data under the label's id as it is now (made again by Redo: another)
      const put = () => {
        const id = rec.idOf(lid);
        if (layout && !this._data.layouts[id]) this._data.layouts[id] = layout;
        if (cats) { const L = this._layout(id); L.categories = Object.fromEntries(Object.entries(cats).map(([sc, c]) => [sc, rec.idOf(c)])); }
        if (!this._data.functions.includes(id)) this._data.functions.push(id);
        this._save();
      };
      const off = () => {
        const id = rec.idOf(lid);
        if (!wasOn) this._takeOff(id);
        if (!had) { layout = this._data.layouts[id] || null; delete this._data.layouts[id]; }
        this._save();
      };
      try {
        if (!had) {
          const msg = { name, icon: icon || 'mdi:puzzle-outline' };
          if (color) msg.color = color;
          const label = await rec.registry('label', 'create', msg);
          this._labels.push(label); this._labelMap.set(label.label_id, label);
          lid = label.label_id;
        }
        wasOn = this._data.functions.includes(lid);
        const L = this._layout(lid);
        if (withCats && !L.categories) {
          const scopes = [...new Set(ids.map((id) => this._scopeOf(id)).filter(Boolean))];
          cats = await this._categories(catName || name, icon || 'mdi:puzzle-outline', scopes, rec);
        }
        put();
        for (const id of ids) {
          try { const r = await this._label(id, lid, true, withCats, rec, opt); done.push(id); if (r && r.from && r.from.length) moved.push({ id, from: r.from }); }
          catch (e) { if (e && e.code === 'no_snapshot') throw e; skipped.push({ id, why: this._noLabelWhy(id, e) }); }
        }
      } finally {
        if (lid) {
          // (a label already there, and nothing to label: putting it on the board is the step)
          if (!rec.steps.length && !wasOn) rec.note({ undo: async () => {}, redo: async () => {}, check: async () => true });
          this._keep(rec, {
            label: { get: () => rec.idOf(lid) }, text: T('import', { name }),
            onUndo: async () => { off(); await this._loadRegistries(); },
            onRedo: async () => { put(); if (!this._data.ui.current) this._data.ui.current = rec.idOf(lid); await this._loadRegistries(); },
          });
        }
      }
      return { label: lid, done, skipped, moved };
    },
    _noLabelWhy(id, e) {
      if (!this._canLabel(id)) return T('no_unique_id_add_id');
      return (e && (e.message || e.code)) || T('could_not_be_labelled');
    },
};
