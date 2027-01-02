// part: tune (ui/tune.js, which joins its files): the function's own Edit: what is pinned and what isn't, found, linked, its presets, and Arrange.
import { btn, esc, helpBtn, lead, linkSets, P, panelBuckets, pathKey, pinIndex, presetMatch, row, section, T, tag, tuneGet, tuneKindOf, tuneLike, tuneMain, tuneNorm, tunePut, tuneSame, uid } from '../../lib/index.js';

// how many of a part's values the function's Tune shows before any is pinned
const TUNE_MAIN = 4;
// how many steps and values the function's Find lists at most
const FIND_MAX = 12;

export const tunePartFn = {
    // ---- the function's panel: find a step or a value to pin, and drag what's pinned into order (0.37.0)
    _tuneFindHtml(c, ents, steps) {
      const S = this._tuneState(), q = String(S.findq || '').trim().toLowerCase();
      const field = `<div class="tfind"><ha-icon icon="mdi:magnify"></ha-icon><input class="tfindq" type="search" value="${esc(S.findq || '')}" placeholder="${T('tune_find_ph')}" aria-label="${T('tune_find_ph')}"></div>`;
      if (q.length < 2) return [field, ''];
      const hits = [];
      const add = (t, sig, text, byName) => { if (hits.length < FIND_MAX + 1 && (text.toLowerCase().includes(q) || (byName && t.name.toLowerCase().includes(q)))) hits.push({ t, sig, text }); };
      steps.forEach(({ t, r }) => { if (!t.ro) add(t, r.sig, this._tuneSentence(r), true); });
      ents.forEach(({ t, x }) => { if (!t.ro && x.f.sig) add(t, x.f.sig, this._tuneSay(t, x), false); });
      const rows = hits.slice(0, FIND_MAX).map((h) => {
        const on = this._tunePinned(c.label, h.t.key, h.sig);
        return row({ key: 'f|' + h.t.key + '|' + h.sig, title: esc(h.text), sub: esc(h.t.name), actions: [btn({ kind: 'text', act: 'tune-pin', icon: on ? 'mdi:pin' : 'mdi:pin-outline', data: { k: h.t.key, sig: h.sig }, text: on ? T('tune_unpin') : T('tune_find_pin') })] });
      });
      return [field, (rows.length ? `<div class="tcrows tfound">${rows.join('')}</div>${hits.length > FIND_MAX ? `<p class="muted">${T('tune_find_more')}</p>` : ''}` : `<p class="muted tfound">${T('tune_find_none')}</p>`)];
    },
    // a component's main values for the function's Tune: a step's numbers and times, the likeliest first (lib/tune.js
    // tuneMain); a blueprint's first inputs; a timer's duration, a counter's start
    _tuneMainOf(t, m) {
      if (t.kind === 'helper') return m.fields.filter((x) => ['duration', 'initial'].includes(x.f.key));
      if (t.bp) return m.fields.filter((x) => !x.set).slice(0, TUNE_MAIN);
      const byF = new Map(m.fields.map((x) => [x.f, x]));
      return tuneMain(m.rows, TUNE_MAIN).map((y) => byF.get(y.f)).filter(Boolean);
    },
    // every pinned value the open items have, by 'key|sig': { t, x } (x: the model's field entry)
    _tuneFnEntries(c) {
      const out = new Map();
      c.items.forEach((t) => {
        if (!t.base) return;
        const m = this._tuneModel(t), byF = new Map(m.fields.map((x) => [x.f, x]));
        pinIndex(m.fields.map((x) => x.f)).forEach((f, sig) => out.set(t.key + '|' + sig, { t, x: byF.get(f) }));
      });
      return out;
    },
    // a value's place said under it in the function's panel: its component, and its step (or Settings)
    // ... and the steps that can be pinned whole (0.37.0): key | step identity -> { t, r }
    _tuneFnSteps(c) {
      const out = new Map();
      c.items.forEach((t) => { if (!t.base || t.kind === 'helper') return; const n = this._tuneStepSigs(t); this._tuneModel(t).rows.forEach((r) => { if (r.sig && n.get(r.sig) === 1) out.set(t.key + '|' + r.sig, { t, r }); }); });
      return out;
    },
    // a pinned step in the function's panel: its line (its values in place), or Home Assistant's editor when it's open
    _tuneModHtml(t, at, o) {
      // (the step as this reading of the model has it: its values are told apart by which object they are)
      const m = this._tuneModel(t), r = m.rows.find((x) => pathKey(x.path) === pathKey(at.path)) || at;
      const open = !t.ro && this._tuneOpen(t.key).has(pathKey(r.path));
      const byF = new Map(m.fields.map((x) => [x.f, x])), shows = this._tuneShows(t, o.label);
      const body = open ? this._tuneStepHtml(t, r) : this._tuneLineHtml(t, r, { shown: (f) => shows(byF.get(f)), off: !!t.ro, pins: !t.ro, pin: 'step', steps: !t.ro, label: o.label });
      const head = o.name || o.ctx ? `<div class="tvh">${o.name ? `<span class="fbl">${esc(o.name)}</span>` : ''}${o.ctx ? `<span class="tctx">${esc(o.ctx)}</span>` : ''}</div>` : '';
      return `<div class="tvc tmod" data-key="${esc('m|' + t.key + '|' + r.sig)}">${head}${body}</div>`;
    },
    _tuneFnCtx(t, x) { return `${t.name} · ${x.ctx || (x.set && t.kind !== 'helper' ? T('tune_s_settings') : this._tuneLabel(t, x.f))}`; },
    // the function's control panel (0.37.0: never empty): presets and what's pinned, in its groups (or a heading per
    // component), each value once (a linked set as one control, where its first pin is); then, from each part with
    // nothing pinned, its main values, each with a pin and the way to the rest
    // (0.39.0b10) nothing pinned, and nothing here has a number or a time: each part with one of its steps, to pin, and its own Edit
    _tuneStartsHtml(c) {
      return c.items.filter((t) => t.base && t.ro !== 'yaml').map((t) => {
        const m = this._tuneModel(t), of = (k) => ((m.st && m.st.groups) || []).filter((g) => !k || g.key === k).flatMap((g) => g.rows).find((r) => !r.head), r = of('actions') || of();
        const line = r && !(m.st && m.st.bp) ? `<div class="tvals">${this._tuneLineHtml(t, r, { shown: () => false, off: !!t.ro, pins: !t.ro, label: c.label })}</div>` : '';
        return `<section class="fbsec tfn tpart" data-key="${esc('start|' + t.key)}"><div class="tsech tfnh"><h4>${esc(t.name)}</h4>${btn({ kind: 'text', act: 'tune-open', data: { k: t.key }, text: T('tune_open_all') })}</div>${line}</section>`;
      }).join('');
    },
    _tuneDrawFn() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer, pins = this._tunePins(c.label);
      if (S.cfg) { this._tuneDrawFnCfg(); return; }
      const byKey = new Map(c.items.map((t) => [t.key, t])), ents = this._tuneFnEntries(c), steps = this._tuneFnSteps(c), sets = linkSets(pins), done = new Set();
      const unpin = (p) => btn({ kind: 'text', act: 'tune-pin', data: { k: p.k, sig: p.sig }, text: T('tune_unpin') });
      const buckets = panelBuckets(pins, this._tunePanel(c.label).groups);
      const secs = buckets.map((b) => {
        const parts = [];
        b.pins.forEach((p) => {
          if (p.link && sets.has(p.link)) {
            if (done.has(p.link)) return;
            done.add(p.link);
            const h = this._tuneLinkHtml(p.link, sets.get(p.link), ents);
            parts.push(h.startsWith('<div class="tlink') ? { v: h } : h);
            return;
          }
          const e = ents.get(p.k + '|' + p.sig), st = e ? null : steps.get(p.k + '|' + p.sig);
          const wrap = (html, what) => (pins.length > 1 ? `<div class="tpinw" data-key="${esc('w|' + p.k + '|' + p.sig)}" data-pin="${esc(p.k + '|' + p.sig)}">${this._tuneGrip(p, what)}${html}</div>` : html);
          if (st) { parts.push({ v: wrap(this._tuneModHtml(st.t, st.r, { label: c.label, name: p.name || '', ctx: b.k ? '' : st.t.name }), p.name || this._tuneSentence(st.r)) }); return; }
          if (!e) { parts.push(row({ key: 'g|' + p.k + '|' + p.sig, title: byKey.has(p.k) ? T('tune_pin_gone') : esc(T('tune_pin_off_board_v', { name: this._boxName(p.k) })), actions: [unpin(p)] })); return; }
          const ctx = e.x.r ? (b.k ? '' : e.t.name) : b.k ? (e.x.set && e.t.kind !== 'helper' ? T('tune_s_settings') : '') : this._tuneFnCtx(e.t, e.x);
          parts.push({ v: wrap(this._tuneValHtml(e.t, e.x, { label: c.label, name: p.name || '', ctx }), p.name || this._tuneSay(e.t, e.x)) });
        });
        // values next to each other share one list
        const html = parts.reduce((o, x) => { if (typeof x === 'string') o.push(x); else if (Array.isArray(o[o.length - 1])) o[o.length - 1].push(x.v); else o.push([x.v]); return o; }, [])
          .map((x) => (Array.isArray(x) ? `<div class="tvals">${x.join('')}</div>` : x)).join('');
        // a part whose values are all shown elsewhere (in a linked control under another heading) has no heading of its own
        if (b.k && !parts.length) return '';
        if (b.k) {
          const t = byKey.get(b.k);
          const open = btn({ kind: 'text', act: 'tune-open', data: { k: b.k }, text: T('tune_open_all') });
          return `<section class="fbsec tfn" data-key="${esc(b.k)}"><div class="tsech tfnh"><h4>${esc(t ? t.name : this._boxName(b.k))}</h4>${t ? open : ''}</div>${t ? this._tuneNotes(t) : ''}${html}</section>`;
        }
        const head = b.other ? T('tune_g_other') : esc(b.name || T('tune_g_unnamed'));
        return `<section class="fbsec tfn tgrpd" data-key="${esc('g|' + b.id)}"><div class="tsech"><h4>${head}</h4></div>${html}</section>`;
      }).filter(Boolean);
      // from each part with nothing pinned: its main values (a step's share its line)
      const mine = new Set(pins.map((p) => p.k));
      // (0.37.0) ... which are the board's guesses, out of the function's context: they can be hidden (per person, per
      // function), leaving only what was pinned
      const sug = this._flt(c.label).tunesug;
      const restAll = c.items.filter((t) => t.base && !t.gone && !mine.has(t.key) && t.ro !== 'yaml').map((t) => {
        const main = this._tuneMainOf(t, this._tuneModel(t)), rows = [], seen = new Set();
        if (!main.length) return '';
        main.forEach((x) => {
          if (!x.r) { rows.push(this._tuneField(t, x.f, !!t.ro, '', '', '', t.ro ? '' : this._tunePinBtn(t, x.f, c.label, this._tuneLabel(t, x.f)))); return; }
          if (seen.has(x.r)) return;
          seen.add(x.r);
          const here = new Set(main.filter((y) => y.r === x.r).map((y) => y.f));
          rows.push(this._tuneLineHtml(t, x.r, { shown: (f) => here.has(f), off: !!t.ro, pins: !t.ro, label: c.label }));
        });
        const open = btn({ kind: 'text', act: 'tune-open', data: { k: t.key }, text: T('tune_open_all') });
        return `<section class="fbsec tfn tpart" data-key="${esc('part|' + t.key)}"><div class="tsech tfnh"><h4>${esc(t.name)}</h4>${open}</div><div class="tvals">${rows.join('')}</div></section>`;
      }).filter(Boolean);
      // with groups, what can't be saved is said once at the top, by name
      const notes = buckets.some((b) => b.k) ? '' : c.items.filter((t) => mine.has(t.key)).map((t) => this._tuneNotes(t, true)).join('');
      // (0.39.0b10) Arrange is about what is pinned: it comes with the first pin (or with groups made before)
      const cfg = pins.length || (this._tunePanel(c.label).groups || []).length ? btn({ kind: 'text', act: 'tune-cfg', icon: 'mdi:tune-variant', text: T('tune_cfg'), title: T('tune_fn_cfg_t') }) : '';
      const rest = sug ? restAll : [];
      const sugBtn = btn({ kind: 'text', act: 'tune-sug', icon: sug ? 'mdi:eye-off-outline' : 'mdi:eye-outline', text: sug ? T('tune_sug_hide') : T('tune_sug_show'), title: T('tune_sug_t') }).replace('<button ', `<button aria-pressed="${!sug}" `);
      // (0.39.0b8) on a phone the head is a line of words and a line of tools, and the values come right after: hiding the
      // suggestions is under ⋮ there (hidden, the way to have them back is said where they were)
      const tucked = !!this._compact && sug && restAll.length > 0;
      const sugHead = restAll.length ? `<div class="tsech tsugh"><h3 class="tsup">${!sug ? P('tune_sug_hidden', restAll.length) : secs.length ? T('tune_fn_parts') : T('tune_sug_all')}</h3>${tucked ? '' : sugBtn}</div>` : '';
      const tools = cfg + (tucked ? btn({ kind: 'icon', act: 'tune-more', icon: 'mdi:dots-vertical', label: T('tune_more_a') }).replace('<button ', '<button aria-haspopup="menu" ') : '');
      const [find, found] = this._tuneFindHtml(c, ents, steps), say = !sug ? (pins.length ? T('tune_fn_lead_hid') : T('tune_fn_lead_none_hid')) : pins.length ? T('tune_fn_lead') : T('tune_fn_lead_none');
      const body = secs.length || restAll.length
        ? (secs.length && restAll.length ? `<h3 class="tsup">${T('tune_fn_yours')}</h3>` : '') + secs.join('') + sugHead + rest.join('')
        : `<p class="muted">${T('tune_fn_none')}</p>` + this._tuneStartsHtml(c);
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(this._fnName(c.label))}</span>${helpBtn('edit#the-functions-edit', T('tune_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspFnBarHtml('tune')
        + `<div class="tune">${secs.length || restAll.length ? lead(say, { phone: this._compact, cls: 'tlead' }) : ''}<div class="tfindr">${find}${tools}</div>${found}${pins.length ? this._tunePresetsHtml(c, ents) : ''}${this._draftGoneHtml(this._draftOf(c.label).filter((t) => t.gone))}${notes}${body}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      this._tuneMount();
      this._tuneDragOn();
      if (S.pname) { const i = d.querySelector('.tprename'); if (i && this.shadowRoot.activeElement !== i) i.focus(); }
    },
    // a linked value: one control (on its first place's value) setting every place, the places listed under it, and Out
    // of step with Make them the same when their values differ
    _tuneLinkHtml(id, ps, ents) {
      const mem = ps.map((p) => ({ p, e: ents.get(p.k + '|' + p.sig) })).filter((m) => m.e);
      if (!mem.length) return row({ key: 'link|' + id, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-unlink', data: { link: id }, text: T('tune_unlink') })] });
      const first = mem[0], f0 = first.e.x.f, kind = tuneKindOf(f0);
      const vals = mem.map(({ e }) => { const v = tuneGet(e.t.draft, e.x.f.path); return v === undefined ? e.x.f.dflt : v; });
      const same = vals.every((v) => tuneSame(kind, v, vals[0])), ro = mem.every(({ e }) => e.t.ro);
      const name = first.p.name || this._tuneLabel(first.e.t, f0);
      const ctl = this._tuneField(first.e.t, f0, ro, P('tune_link_n', mem.length), name, id);
      const places = mem.map(({ p, e }, i) => `<li data-key="${esc(p.k + '|' + p.sig)}"><span>${esc(this._tuneFnCtx(e.t, e.x))}</span>${same ? '' : `<span class="tlv">${esc(this._tuneVal(e.x.f, vals[i]))}</span>`}</li>`).join('');
      const off = same ? '' : `<div class="tlinkoff">${tag(T('tune_out_of_step'), 'amber')}${btn({ kind: 'text', act: 'tune-link-same', data: { link: id }, text: T('tune_link_same', { v: this._tuneVal(f0, vals[0]) }), disabled: ro })}</div>`;
      return `<div class="tlink${same ? '' : ' oos'}" data-key="${esc('link|' + id)}">${ctl}<ul class="tlinks" aria-label="${esc(T('tune_link_places', { what: name }))}">${places}</ul>${off}</div>`;
    },
    _tuneLinkMembers(link) {
      const c = this._tune.cur, ents = this._tuneFnEntries(c);
      return (linkSets(this._tunePins(c.label)).get(link) || []).map((p) => ents.get(p.k + '|' + p.sig)).filter(Boolean);
    },
    // one value set in every place it's linked to, each written in its own form
    _tuneLinkSet(link, kind, v) {
      const norm = tuneNorm(kind, v);
      this._tuneLinkMembers(link).forEach(({ t, x }) => {
        if (t.ro) return;
        t.draft = tunePut(t.draft, t.base, x.f.path, tuneLike(kind, norm, tuneGet(t.base, x.f.path)), x.f.dflt);
      });
      this._tuneDraw();
    },
    _tuneLinkSame(el) {
      const mem = this._tuneLinkMembers(el.dataset.link);
      if (!mem.length) return;
      const { t, x } = mem[0], v = tuneGet(t.draft, x.f.path);
      this._tuneLinkSet(el.dataset.link, tuneKindOf(x.f), v === undefined ? x.f.dflt : v);
    },
    // ---- presets
    _tuneValueOf(ents) {
      return (k, sig) => {
        const e = ents.get(k + '|' + sig), kind = e && tuneKindOf(e.x.f);
        if (!kind) return null;
        const v = tuneGet(e.t.draft, e.x.f.path);
        return { kind, v: v === undefined ? e.x.f.dflt : v };
      };
    },
    // the values a preset keeps: every pinned value that has a kind, as it's shown now
    _tunePresetVals(c) {
      const vo = this._tuneValueOf(this._tuneFnEntries(c));
      return this._tunePins(c.label).map((p) => { const now = vo(p.k, p.sig); return now && now.v !== undefined ? { k: p.k, sig: p.sig, v: tuneNorm(now.kind, now.v) } : null; }).filter(Boolean);
    },
    _tunePresetsHtml(c, ents) {
      const S = this._tuneState(), ps = this._tunePanel(c.label).presets || [], vo = this._tuneValueOf(ents);
      const chips = ps.map((p) => {
        const on = presetMatch(p, vo);
        return btn({ kind: 'secondary', act: 'tune-pre', cls: 'tpre' + (on ? ' on' : ''), data: { id: p.id }, icon: on ? 'mdi:check-circle' : 'mdi:playlist-check', text: p.name || T('tune_pre_unnamed'), title: on ? T('tune_pre_on_t') : T('tune_pre_t') })
          .replace('<button ', `<button aria-haspopup="menu" aria-describedby="${on ? 'tpreon' : ''}" `).replace(' aria-describedby=""', '');
      }).join('');
      const can = this._tunePresetVals(c).length > 0;
      const naming = S.pname
        ? `<span class="tprenm"><input class="tprename" maxlength="60" value="${esc(S.pname.name || '')}" placeholder="${esc(T('tune_pre_ph'))}" aria-label="${esc(T('tune_pre_name'))}">${btn({ kind: 'text', act: 'tune-pre-ok', text: T('save') })}${btn({ kind: 'text', act: 'tune-pre-cancel', text: T('cancel') })}</span>`
        : btn({ kind: 'text', act: 'tune-pre-new', icon: 'mdi:plus', text: T('tune_pre_new'), disabled: !can });
      return `<section class="fbsec tpres" data-key="presets"><div class="tsech"><h4>${T('tune_presets')}</h4></div>`
        + `<div class="tprow">${chips}${naming}</div><span class="srt" id="tpreon">${T('tune_pre_on_t')}</span>${ps.length ? '' : `<p class="tsub">${T('tune_pre_lead')}</p>`}</section>`;
    },
    _tunePresetNew() { this._tune.pname = { id: '', name: '' }; this._tuneDraw(); },
    _tunePresetCancel() { this._tune.pname = null; this._tuneDraw(); const b = this._$.drawer.querySelector('[data-act="tune-pre-new"]'); if (b) b.focus(); },
    // Save in the naming field: a new preset of the values shown now, or a preset renamed
    _tunePresetOk() {
      const S = this._tuneState(), c = S.cur, i = this._$.drawer.querySelector('.tprename'), name = i ? i.value.trim().slice(0, 60) : '';
      if (!c || !S.pname) return;
      if (!name) { if (i) i.focus(); return; }
      const id = S.pname.id || uid();
      const vals = S.pname.id ? null : this._tunePresetVals(c);
      S.pname = null;
      this._tunePanelEdit(vals ? T('tune_pre_step_new', { name }) : T('tune_pre_step_rename', { name }), (pins, pn) => {
        if (vals) { pn.presets.push({ id, name, vals }); return; }
        const p = pn.presets.find((x) => x.id === id);
        if (!p) return false;
        p.name = name;
      }, { sel: '[data-act="tune-pre"]', is: (b) => b.dataset.id === id });
    },
    _tunePresetMenu(el) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === el.dataset.id);
      if (!p) return;
      const data = { id: p.id };
      this._menu(el, [
        { act: 'tune-pre-apply', data, icon: 'mdi:check', text: T('tune_pre_apply') },
        { act: 'tune-pre-update', data, icon: 'mdi:content-save-outline', text: T('tune_pre_update') },
        { act: 'tune-pre-rename', data, icon: 'mdi:pencil-outline', text: T('tune_pre_rename') },
        { sep: true },
        { act: 'tune-pre-del', data, icon: 'mdi:delete-outline', text: T('tune_pre_del') },
      ], p.name || T('tune_pre_unnamed'));
    },
    // Apply: the preset's values into the unsaved changes (each written in its place's own form); what's not pinned any
    // more, or can't be saved here, is left as it is and said
    _tunePresetApply(id) {
      const S = this._tuneState(), c = S.cur, p = c && (this._tunePanel(c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      const ents = this._tuneFnEntries(c);
      let left = 0;
      p.vals.forEach((x) => {
        const e = ents.get(x.k + '|' + x.sig), kind = e && tuneKindOf(e.x.f);
        if (!kind || e.t.ro) { left++; return; }
        e.t.draft = tunePut(e.t.draft, e.t.base, e.x.f.path, tuneLike(kind, x.v, tuneGet(e.t.base, e.x.f.path)), e.x.f.dflt);
      });
      // (0.39.3) what it came to: deployed from the board as just that, the step is named for it
      S.preset = { label: c.label, name: p.name, of: this._draftMark(c.label) };
      S.review = c.items.some((t) => this._tuneDirty(t));
      this._tuneDraw();
      this._toast(left ? T('tune_pre_applied_left', { name: p.name, n: left }) : T('tune_pre_applied', { name: p.name }));
      const to = this._$.drawer.querySelector(S.review ? '.tfoot [data-act="tune-keep"]' : `[data-act="tune-pre"][data-id="${CSS.escape(id)}"]`);
      if (to && !to.disabled) to.focus();
    },
    _tunePresetUpdate(id) {
      const c = this._tune.cur, vals = c && this._tunePresetVals(c);
      this._closeMenu();
      if (!vals || !vals.length) return;
      const p = (this._tunePanel(c.label).presets || []).find((x) => x.id === id);
      this._tunePanelEdit(T('tune_pre_step_update', { name: p ? p.name : '' }), (pins, pn) => {
        const q = pn.presets.find((x) => x.id === id);
        if (!q) return false;
        q.vals = vals;
      }, { sel: '[data-act="tune-pre"]', is: (b) => b.dataset.id === id });
      this._toast(T('tune_pre_updated', { name: p ? p.name : '' }));
    },
    _tunePresetRename(id) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      this._tune.pname = { id, name: p.name };
      this._tuneDraw();
    },
    _tunePresetDel(id) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      this._tunePanelEdit(T('tune_pre_step_del', { name: p.name }), (pins, pn) => { pn.presets = pn.presets.filter((x) => x.id !== id); }, { sel: '[data-act="tune-pre-new"]', is: () => true });
      this._toast(T('tune_pre_deleted', { name: p.name }), [{ text: T('undo'), fn: this._undoLast() }]);
    },
    // ---- the function's Configure: its groups, then its values (order, name, group, link), then values to add
    _tuneDrawFnCfg() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer, pins = this._tunePins(c.label), groups = this._tunePanel(c.label).groups || [];
      const ents = this._tuneFnEntries(c), steps = this._tuneFnSteps(c), byKey = new Map(c.items.map((t) => [t.key, t])), sets = linkSets(pins);
      const grows = groups.map((g, i) => {
        const word = g.name || T('tune_g_unnamed');
        const data = { g: g.id };
        const up = btn({ kind: 'icon', act: 'tune-gup', icon: 'mdi:arrow-up', data, label: T('tune_up', { what: word }), disabled: i === 0 });
        const dn = btn({ kind: 'icon', act: 'tune-gdown', icon: 'mdi:arrow-down', data, label: T('tune_down', { what: word }), disabled: i === groups.length - 1 });
        const nm = `<input class="tgname" data-g="${esc(g.id)}" maxlength="60" value="${esc(g.name)}" placeholder="${esc(T('tune_g_unnamed'))}" aria-label="${esc(T('tune_g_name_aria', { n: i + 1 }))}">`;
        const n = pins.filter((p) => p.g === g.id).length;
        return row({ key: 'grp|' + g.id, lead: `<span class="tord">${up}${dn}</span>`, title: nm, sub: P('tune_g_count', n), actions: [btn({ kind: 'icon', act: 'tune-gdel', icon: 'mdi:delete-outline', data, label: T('tune_g_del', { what: word }) })] });
      });
      const secsHere = this._secFrames().filter((f) => (f.section.members || []).some((k) => pins.some((p) => p.k === k)));
      const gacts = btn({ kind: 'text', act: 'tune-gadd', icon: 'mdi:plus', text: T('tune_g_add') })
        + (secsHere.length ? btn({ kind: 'text', act: 'tune-gsec', icon: 'mdi:select-group', text: T('tune_g_secs'), title: T('tune_g_secs_t') }) : '');
      const gsec = section({ key: 'cg', title: T('tune_cfg_groups'), body: `${grows.length ? `<div class="tcrows">${grows.join('')}</div>` : `<p class="muted">${T('tune_g_none')}</p>`}<div class="tcacts">${gacts}</div>` });
      // the values, under their headings, in the panel's order
      const vrows = panelBuckets(pins, groups).map((b) => {
        const head = b.k ? esc((byKey.get(b.k) || {}).name || this._boxName(b.k)) : b.other ? T('tune_g_other') : esc(b.name || T('tune_g_unnamed'));
        const rows = b.pins.map((p, i) => {
          // a whole step pinned stands here as a value does (it has no kind to link by)
          const st = steps.get(p.k + '|' + p.sig), e = ents.get(p.k + '|' + p.sig) || (st ? { t: st.t, x: { r: st.r, f: null, ctx: this._tuneSentence(st.r) } } : null), data = { k: p.k, sig: p.sig };
          if (!e) return row({ key: 'p|' + p.k + '|' + p.sig, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-pin', data, text: T('tune_unpin') })] });
          const word = this._tuneSay(e.t, e.x);
          const up = btn({ kind: 'icon', act: 'tune-up', icon: 'mdi:arrow-up', data, label: T('tune_up', { what: word }), disabled: i === 0 });
          const dn = btn({ kind: 'icon', act: 'tune-down', icon: 'mdi:arrow-down', data, label: T('tune_down', { what: word }), disabled: i === b.pins.length - 1 });
          const nm = `<input class="tpname" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}" value="${esc(p.name || '')}" placeholder="${esc(word)}" aria-label="${esc(T('tune_name_aria', { what: word }))}">`;
          const sel = (cls, label, opts, val) => `<label class="tpsel"><span>${label}</span><select class="${cls}" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
          const gsel = groups.length ? sel('tpgrp', T('tune_g_of'), [['', T('tune_g_other')]].concat(groups.map((g) => [g.id, g.name || T('tune_g_unnamed')])), p.g && groups.some((g) => g.id === p.g) ? p.g : '') : '';
          // linked to: another pinned value of the same kind that can be saved (joining its link, if it has one)
          const kind = e.x.f ? tuneKindOf(e.x.f) : null, mine = p.link && sets.has(p.link) ? sets.get(p.link) : [];
          let lsel = '';
          if (kind && !e.t.ro) {
            const others = pins.filter((q) => q !== p && !mine.includes(q)).map((q) => ({ q, o: ents.get(q.k + '|' + q.sig) })).filter(({ o }) => o && !o.t.ro && tuneKindOf(o.x.f) === kind);
            const seen = new Set(), opts = [['', T('tune_link_none')]];
            if (mine.length) opts.push(['@', T('tune_link_with', { what: mine.filter((q) => q !== p).map((q) => { const o = ents.get(q.k + '|' + q.sig); return o ? (q.name || `${o.t.name} · ${this._tuneSay(o.t, o.x)}`) : ''; }).filter(Boolean).join(', ') })]);
            others.forEach(({ q, o }) => {
              if (q.link && sets.has(q.link)) { if (seen.has(q.link)) return; seen.add(q.link); }
              opts.push([q.k + '|' + q.sig, T('tune_link_to', { what: q.name || `${o.t.name} · ${this._tuneSay(o.t, o.x)}` })]);
            });
            if (opts.length > 1) lsel = sel('tplink', T('tune_link_of'), opts, mine.length ? '@' : '');
          }
          return row({ key: 'p|' + p.k + '|' + p.sig, lead: `<span class="tord">${up}${dn}</span>`, title: nm, sub: esc(e.x.r ? (b.k ? '' : e.t.name) : this._tuneFnCtx(e.t, e.x)) + (gsel || lsel ? `<span class="tpsels">${gsel}${lsel}</span>` : ''),
            actions: [btn({ kind: 'icon', act: 'tune-pin', icon: 'mdi:pin-off-outline', data, label: T('tune_unpin_t', { what: word }) })] });
        });
        return `<div class="tcgrp" data-key="${esc('b|' + b.id)}"><h5 class="tsubh">${head}</h5><div class="tcrows">${rows.join('')}</div></div>`;
      }).join('');
      const vsec = section({ key: 'cv', title: T('tune_cfg_pinned', { n: pins.length }), body: pins.length ? vrows : `<p class="muted">${T('tune_cfg_none')}</p>` });
      // Add values: one of the function's components, then its values not pinned yet
      const nodes = this._model ? [...this._model.nodes.values()].filter((n) => this._canTune(n)) : [];
      const pick = `<label class="tpsel"><span>${T('tune_add_from')}</span><select class="tpadd"><option value="">${esc(T('tune_add_pick'))}</option>${nodes.map((n) => `<option value="${esc(n.key)}"${S.add === n.key ? ' selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>`;
      let free = '';
      const t = S.add && byKey.get(S.add);
      if (S.add && !t) free = `<p class="muted">${T('reading_configs')}</p>`;
      else if (t && !t.base) free = `<p class="muted">${T('tune_unreadable')}</p>`;
      else if (t) {
        const m = this._tuneModel(t), mine = new Set(pins.filter((p) => p.k === t.key).map((p) => p.sig));
        const avail = m.fields.filter((x) => !x.f.sig || !mine.has(x.f.sig));
        free = avail.length ? `<div class="tcrows">${avail.map((x) => row({ key: 'a|' + pathKey(x.f.path), title: esc(this._tuneSay(t, x)), sub: esc(x.set ? T('tune_s_settings') : '') + (x.f.sig ? '' : `${x.set ? ' · ' : ''}${T('tune_cfg_twins')}`),
          actions: x.f.sig ? [btn({ kind: 'text', act: 'tune-pin', icon: 'mdi:pin-outline', data: { k: t.key, sig: x.f.sig }, text: T('tune_pin') })] : [] })).join('')}</div>` : `<p class="muted">${T('tune_cfg_all')}</p>`;
      }
      const asec = section({ key: 'ca', title: T('tune_add_h'), body: pick + free });
      const reset = pins.length ? `<div class="dftl">${btn({ kind: 'text', act: 'tune-cfg-reset', icon: 'mdi:pin-off-outline', text: T('tune_cfg_reset') })}</div>` : '';
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'tune-cfg-back', icon: 'mdi:arrow-left', label: T('tune_cfg_back') })}<span class="dtitle">${esc(T('tune_cfg_title', { name: this._fnName(c.label) }))}</span>${helpBtn('edit#arrange', T('tune_cfg'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune tcfg tfcfg"><p class="tlead">${T('tune_fn_cfg_lead')}</p>${gsec}${vsec}${asec}</div><footer class="dft tfoot"><div class="tfrow">${reset}<div class="dftr">${btn({ kind: 'primary', act: 'tune-cfg-back', text: T('tune_done') })}</div></div></footer>`);
    },
    // a component picked in Add values: read (once), then its values listed
    async _tuneAddPick(key) {
      const S = this._tuneState(), c = S.cur;
      if (!c) return;
      S.add = key || null;
      this._tuneDraw();
      const n = key && this._model && this._model.nodes.get(key);
      if (!n || c.items.some((t) => t.key === key)) return;
      const t = await this._tuneItem(n);
      if (S.cur !== c || c.items.some((x) => x.key === key)) return;
      c.items.push(t);
      if (S.add === key) this._tuneDraw();
    },
    _tuneGroupAdd() {
      const id = uid();
      this._tunePanelEdit(T('tune_g_step_add'), (pins, pn) => { pn.groups.push({ id, name: T('tune_g_new', { n: pn.groups.length + 1 }) }); }, { sel: '.tgname', is: (i) => i.dataset.g === id });
    },
    _tuneGroupName(el) {
      const id = el.dataset.g, name = el.value.trim().slice(0, 60), g = (this._tunePanel(this._tune.cur && this._tune.cur.label).groups || []).find((x) => x.id === id);
      if (!g || g.name === name) return;
      this._tunePanelEdit(T('tune_g_step_name'), (pins, pn) => { pn.groups.find((x) => x.id === id).name = name; }, null);
    },
    _tuneGroupMove(el, dir) {
      const id = el.dataset.g, act = el.dataset.act;
      this._tunePanelEdit(T('tune_g_step_move'), (pins, pn) => {
        const i = pn.groups.findIndex((g) => g.id === id), j = i + dir;
        if (i < 0 || j < 0 || j >= pn.groups.length) return false;
        [pn.groups[i], pn.groups[j]] = [pn.groups[j], pn.groups[i]];
      }, { sel: '[data-act="tune-gup"],[data-act="tune-gdown"]', is: (b) => b.dataset.g === id && !b.disabled && (b.dataset.act === act || !this._$.drawer.querySelector(`[data-act="${act}"][data-g="${CSS.escape(id)}"]:not(:disabled)`)) });
    },
    // a group deleted: its values go back under Other values (still pinned)
    _tuneGroupDel(el) {
      const id = el.dataset.g;
      this._tunePanelEdit(T('tune_g_step_del'), (pins, pn) => { pn.groups = pn.groups.filter((g) => g.id !== id); pins.forEach((p) => { if (p.g === id) delete p.g; }); }, { sel: '[data-act="tune-gadd"]', is: () => true });
    },
    // Group by sections: a group for each section the pinned values' components are in (named as it is), each value in it
    _tuneGroupSecs() {
      const secs = this._secFrames();
      this._tunePanelEdit(T('tune_g_step_secs'), (pins, pn) => {
        let any = false;
        secs.forEach((f) => {
          const mem = new Set(f.section.members || []), mine = pins.filter((p) => mem.has(p.k));
          if (!mine.length) return;
          let g = pn.groups.find((x) => x.sec === f.id) || pn.groups.find((x) => x.name === f.title);
          if (!g) { g = { id: uid(), name: String(f.title || '').slice(0, 60) }; pn.groups.push(g); }
          mine.forEach((p) => { p.g = g.id; });
          any = true;
        });
        pn.groups.forEach((g) => { delete g.sec; });
        return any ? undefined : false;
      }, { sel: '[data-act="tune-gsec"]', is: () => true });
    },
    // a value put in a group (a linked set moves together: one control, one place)
    _tunePinGroup(el) {
      const k = el.dataset.k, sig = el.dataset.sig, g = el.value;
      this._tunePanelEdit(T('tune_g_step_put'), (pins) => {
        const p = pins.find((x) => x.k === k && x.sig === sig);
        if (!p) return false;
        const set = p.link ? pins.filter((x) => x.link === p.link) : [p];
        set.forEach((x) => { if (g) x.g = g; else delete x.g; });
      }, { sel: '.tpgrp', is: (s) => s.dataset.k === k && s.dataset.sig === sig });
    },
    // a value linked to another (joining its link, or a new one) or let go
    _tunePinLink(el) {
      const k = el.dataset.k, sig = el.dataset.sig, to = el.value;
      if (to === '@') return;
      this._tunePanelEdit(to ? T('tune_link_step') : T('tune_unlink_step'), (pins) => {
        const p = pins.find((x) => x.k === k && x.sig === sig);
        if (!p) return false;
        if (!to) { delete p.link; return; }
        const at = to.indexOf('|'), q = pins.find((x) => x.k === to.slice(0, at) && x.sig === to.slice(at + 1));
        if (!q) return false;
        const id = q.link || p.link || uid();
        const old = p.link;
        q.link = id;
        p.link = id;
        if (old && old !== id) pins.forEach((x) => { if (x.link === old) x.link = id; });
        // one control, one place: the set takes the group of the value it joined
        pins.forEach((x) => { if (x.link === id) { if (q.g) x.g = q.g; else delete x.g; } });
      }, { sel: '.tplink', is: (s) => s.dataset.k === k && s.dataset.sig === sig });
    },
    _tuneUnlink(el) {
      const id = el.dataset.link;
      this._tunePanelEdit(T('tune_unlink_step'), (pins) => { pins.forEach((p) => { if (p.link === id) delete p.link; }); }, null);
    },
};
