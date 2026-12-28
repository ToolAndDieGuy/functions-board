// part: tune (ui/tune.js, which joins its files): a value made a setting (a helper of its own), set live, and made fixed again.
import { btn, canon, errText, esc, helpBtn, P, pathKey, section, dtInput, dtValue, settingFixed, settingHelper, settingPlan, settingRef, settingSlug, settingValue, T, tag, tuneGet, tuneSet } from '../../lib/index.js';

export const tunePartSetting = {
    // ---- settings (0.32.0)
    // (0.39.0b9) can a helper's value be changed now: the one answer, for the control, what is said beside it and what is above it, in
    // Edit and on the Map. → 'yes' | 'gone' | 'away' (it has no value now) | 'other' (a kind no control here changes)
    _tuneLiveCan(eid) {
      const st = this._hass.states[eid];
      return !/^(input_number|input_datetime)\./.test(eid) ? 'other' : !st ? 'gone' : ['unavailable', 'unknown'].includes(st.state) ? 'away' : 'yes';
    },
    _tuneLiveWhy(eid) { const can = this._tuneLiveCan(eid); return can === 'gone' ? T('set_missing') : can === 'away' ? T('set_unavail') : ''; },
    // (0.39.0b11) which helper it is, and who else goes by it: a change here is a change for all of them, so it is said before one is made
    _tuneSetSays(eid, name, key) {
      const l = this._hhReaders(eid).filter((k) => k !== key).map((k) => this._nameOf(k));
      return esc(T('set_reads', { name }) + (l.length ? ', ' + T('set_also', { list: l.length > 2 ? T('and_more_2', { names: l[0], n: l.length - 1 }) : l.join(', ') }) : ''));
    },
    // a setting: the helper's value, changed live when let go, said Live; Make it fixed again beside it
    _tuneSetField(t, f, ctx, name, link) {
      const set = f.set, a = (this._hass.states[set.eid] || {}).attributes || {}, word = esc(name);
      // (in a version tab it's shown, not changed: the tab is a version, the helper is today's)
      const can = t.ro !== 'version' && this._tuneLiveCan(set.eid) === 'yes';
      const fp = `data-fp="${esc(t.key + '|' + pathKey(f.path))}"`, dis = can ? '' : ' disabled';
      const hname = (a.friendly_name || set.eid);
      const data = `data-eid="${esc(set.eid)}" data-k="${esc(t.key)}" data-p="${esc(pathKey(f.path))}"${link ? ` data-link="${esc(link)}"` : ''}`;
      const ctl = this._tuneLiveCtl(set.eid, word, data, dis);
      const sub = `${ctx ? esc(ctx) + ' · ' : ''}${this._tuneSetSays(set.eid, hname, t.key)}`;
      const why = t.ro === 'version' ? '' : this._tuneLiveWhy(set.eid);
      const unset = t.ro ? '' : btn({ kind: 'text', act: 'tune-unset', data: { k: t.key, p: pathKey(f.path), link }, text: T('set_unset'), title: T('set_unset_t') });
      return `<div class="tfld tset" ${fp}><span class="tfl"><span class="fbl">${word} ${tag(T('set_live'), 'blue')}</span><span class="tctx">${sub}</span>${why ? `<span class="tctx">${why}</span>` : ''}</span>`
        + `<span class="tctlw"><span class="fbfld tlivew">${ctl}</span></span><span class="tsetacts">${unset}</span></div>`;
    },
    // a helper's own value as the control that changes it live, when let go: a number with its limits and unit, or a date
    // and time. data: its attributes (data-eid among them). One control wherever a setting is changed: Edit, and the map
    _tuneLiveCtl(eid, word, data, dis = '') {
      const st = this._hass.states[eid], a = (st && st.attributes) || {};
      if (eid.split('.')[0] === 'input_datetime') { const dt = dtInput(st); return `<input type="${dt.type}"${dt.type === 'date' ? '' : ' step="1"'} class="tlive" ${data} data-dt="${dt.type}" value="${esc(dt.value)}" aria-label="${word}"${dis}>`; }
      const lim = ['min', 'max', 'step'].map((k) => (a[k] != null ? ` ${k}="${esc(a[k])}"` : '')).join('');
      return `<input type="number" class="tlive tnum" ${data}${lim} value="${esc(st && Number.isFinite(+st.state) ? +st.state : '')}" aria-label="${word}"${dis}>${a.unit_of_measurement ? `<span class="tu">${esc(a.unit_of_measurement)}</span>` : ''}`;
    },
    // a setting's value changed and let go: set live through the gateway, one Undo step
    async _tuneLive(el) {
      const eid = el.dataset.eid, dom = eid.split('.')[0], st = this._hass.states[eid], c = this._tune.cur;
      if (!st || !el.value) return;
      const plan = { dom, as: dom === 'input_datetime' ? 'time' : 'num' };
      const v = dom === 'input_datetime' ? (el.dataset.dt && el.dataset.dt !== 'time' ? dtValue(el.dataset.dt, el.value) : settingValue(plan, el.value)) : +el.value;
      const was = dom === 'input_datetime' ? st.state : +st.state;
      if (String(v) === String(was) || (dom !== 'input_datetime' && !Number.isFinite(v))) return;
      const name = (st.attributes && st.attributes.friendly_name) || eid, label = c && c.label;
      // (0.37.1b6, one undo path) a helper's value is a Recorder write (setValue): compared as its state
      const rec = this._rec(), text = T('set_live_step', { name, v: String(v) });
      try { await rec.setValue(eid, v); } catch (e) { this._keep(rec, { label, text }); this._toast(T('set_live_err', { name, e: errText(e) })); el.value = String(was); return; }
      this._keep(rec, { label, text });
      this._toast(T('set_live_done', { name, v: String(v) + (st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : '') }), [{ text: T('undo'), fn: this._undoLast() }]);
    },
    // the places a Make this a setting or Make it fixed again acts on: one value, or every place of a linked set
    _tunePlaces(el) {
      const c = this._tune.cur;
      if (el.dataset.link) return this._tuneLinkMembers(el.dataset.link).map(({ t, x }) => ({ t, f: x.f, x }));
      const t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null, x = m && m.fields.find((y) => pathKey(y.f.path) === el.dataset.p);
      return x && c ? [{ t, f: x.f, x }] : [];
    },
    // Make this a setting: what changes, and the helper it makes (its name and, for a number, its range)
    _tuneMk(el) {
      const S = this._tuneState(), c = S.cur, places = this._tunePlaces(el).filter((p) => !p.t.ro && settingPlan(p.f));
      this._closeMenu();
      if (!c || !places.length) return;
      const p0 = places[0], plan = Object.assign({}, settingPlan(p0.f));
      // a linked set of durations is kept in seconds unless every place is whole minutes
      if (plan.as === 'min' && places.some((p) => (settingPlan(p.f) || {}).as !== 'min')) plan.as = 's';
      const pin = this._tunePins(c.label).find((q) => q.k === p0.t.key && q.sig === p0.f.sig);
      const name = ((pin && pin.name) || T('set_name', { name: p0.t.name, what: this._tuneLabel(p0.t, p0.f) })).slice(0, 60);
      const v = tuneGet(p0.t.base, p0.f.path);
      S.mk = { places: places.map((p) => ({ k: p.t.key, p: pathKey(p.f.path) })), plan, v, form: settingHelper(plan, v, name), backKey: c.mode === 'fn' ? '@fn' : c.items[0].key };
      this._tuneDraw();
      const i = this._$.drawer.querySelector('.tmkf [data-f="name"]');
      if (i) i.focus();
    },
    _tuneMkBack() {
      const S = this._tuneState();
      S.mk = null;
      this._tuneDraw();
    },
    // the places, read from what's open: { t, f } each (a place gone is left out)
    _tuneMkPlaces() {
      const mk = this._tune.mk;
      return mk.places.map((p) => { const t = this._tuneItemOf(p.k), m = t && t.base ? this._tuneModel(t) : null, x = m && m.fields.find((y) => pathKey(y.f.path) === p.p); return x ? { t, f: x.f } : null; }).filter(Boolean);
    },
    _tuneMkInput(el) {
      const mk = this._tune.mk, k = el.dataset.f;
      if (!mk || !k) return false;
      if (k === 'name') mk.form.name = el.value.slice(0, 60);
      else if (k === 'unit') mk.form.unit_of_measurement = el.value.slice(0, 20);
      else if (el.value !== '' && Number.isFinite(+el.value)) mk.form[k] = +el.value;
      // drawn again (the helper's id follows its name); the field typed in keeps its focus
      this._tuneDrawMk();
      return true;
    },
    // what keeps Make it a setting off, in words ('' when nothing does)
    _tuneMkWhy() {
      const S = this._tuneState(), mk = S.mk, f = mk.form, places = this._tuneMkPlaces();
      const hv = settingValue(mk.plan, mk.v);
      if (!places.length) return T('tune_pin_gone');
      const dirty = places.find((p) => this._tuneDirty(p.t) || p.t.stale);
      if (dirty) return T('set_why_dirty', { name: dirty.t.name });
      if (!String(f.name || '').trim()) return T('set_why_name');
      if (mk.plan.dom === 'input_number' && !(f.min < f.max && f.step > 0 && hv >= f.min && hv <= f.max)) return T('set_why_range', { v: String(+hv.toFixed(6)) });
      return '';
    },
    _tuneDrawMk() {
      const S = this._tuneState(), mk = S.mk, d = this._$.drawer, f = mk.form, places = this._tuneMkPlaces();
      const hv = settingValue(mk.plan, mk.v), eid = `${mk.plan.dom}.${settingSlug(f.name)}`;
      const lines = places.map((p) => {
        const now = tuneGet(p.t.base, p.f.path);
        return `<li data-key="${esc(p.t.key + '|' + pathKey(p.f.path))}">${esc(T('set_place', { where: this._tuneFnCtx(p.t, this._tuneModel(p.t).fields.find((x) => x.f === p.f) || { ctx: '', f: p.f }), was: this._tuneVal(p.f, now) }))}</li>`;
      }).join('');
      const fld = (k, label, type, extra = '') => `<label class="fbfld tmkfld"><span class="fbl">${label}</span><input type="${type}" data-f="${k}" value="${esc(k === 'unit' ? f.unit_of_measurement || '' : f[k] == null ? '' : f[k])}"${extra}></label>`;
      const num = mk.plan.dom === 'input_number'
        ? `<div class="tmkrow">${fld('min', T('tune_hp_min'), 'number', ' step="any"')}${fld('max', T('tune_hp_max'), 'number', ' step="any"')}${fld('step', T('tune_hp_step'), 'number', ' step="any" min="0"')}${mk.plan.as === 'min' || mk.plan.as === 's' ? '' : fld('unit', T('tune_hp_unit'), 'text', ' maxlength="20"')}</div>` : '';
      const unitNote = mk.plan.as === 'min' ? T('set_in_min') : mk.plan.as === 's' ? T('set_in_s') : '';
      const body = `<p class="tlead">${T('set_lead')}</p>`
        + section({ key: 'mkw', title: T('set_what'), body: `<ul class="tmkl">${lines}</ul><p class="tsub">${esc(mk.plan.direct ? T('set_direct', { eid }) : T('set_tpl', { eid, v: this._tuneVal(places[0] ? places[0].f : { kind: 'number' }, mk.v) }))}</p>` })
        + section({ key: 'mkh', title: T('set_helper_h'), body: `<div class="tmkf">${fld('name', T('tune_hp_name'), 'text', ' maxlength="60"')}${num}${unitNote ? `<p class="tsub">${esc(unitNote)}</p>` : ''}<p class="tsub">${esc(T('set_starts', { v: (mk.plan.as === 'time' ? String(hv) : String(+(+hv).toFixed(6))) + (mk.plan.as === 'min' ? ' min' : mk.plan.as === 's' ? ' s' : '') }))}</p></div>` });
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'tune-mk-back', icon: 'mdi:arrow-left', label: T('set_back') })}<span class="dtitle">${T('set_title')}</span>${helpBtn('edit#make-this-a-setting', T('set_title'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune tmk">${body}</div><footer class="dft tfoot"></footer>`);
      this._tuneMkFoot();
    },
    _tuneMkFoot() {
      const foot = this._$.drawer.querySelector('.tfoot');
      if (!foot || !this._tune.mk) return;
      const why = this._tuneMkWhy();
      this._put(foot, `<div class="tfrow"><div class="dftl">${btn({ kind: 'text', act: 'tune-mk-try', icon: 'mdi:flask-outline', text: T('tune_try') })}</div><div class="dftr">${why ? `<span class="dreason" id="mkwhy">${esc(why)}</span>` : ''}${btn({ kind: 'primary', act: 'tune-mk-ok', text: T('set_ok'), disabled: !!why, describedby: why ? 'mkwhy' : undefined })}</div></div>`);
    },
    // each place's config with its value read from the helper
    _tuneMkConfigs(eid, bases) {
      const mk = this._tune.mk, out = new Map();
      this._tuneMkPlaces().forEach((p, i) => {
        const cfg = out.get(p.t.key) || (bases ? bases.get(p.t.key) : p.t.base);
        out.set(p.t.key, tuneSet(cfg, p.f.path, settingRef(mk.plan, eid, mk.v)));
      });
      return out;
    },
    // Try in sandbox: the places read a helper that isn't made yet, there with its value; ← comes back here
    async _tuneMkTry() {
      const S = this._tuneState(), c = S.cur, mk = S.mk;
      if (!c || !mk) return;
      const eid = `${mk.plan.dom}.${settingSlug(mk.form.name)}`, hv = settingValue(mk.plan, mk.v), at = new Date().toISOString();
      const attrs = Object.assign({ friendly_name: mk.form.name, editable: true }, mk.plan.dom === 'input_number' ? { min: mk.form.min, max: mk.form.max, step: mk.form.step, mode: 'slider', unit_of_measurement: mk.form.unit_of_measurement } : { has_date: false, has_time: true });
      const extras = [...this._tuneMkConfigs(eid)].map(([k, cfg]) => { const t = this._tuneItemOf(k); return { id: k, cfg: t.dom === 'automation' && cfg.id == null && t.id ? Object.assign({ id: t.id }, cfg) : cfg }; });
      extras.push({ id: eid, state: { entity_id: eid, state: String(hv), attributes: attrs, last_changed: at, last_updated: at, context: {} } });
      S.keepMk = true;
      await this._openSandbox(Object.assign({ extra: extras }, this._tuneSbx(c)));
    },
    // Make it a setting: the helper made, given its value and the function's label, then each place reads it; one Undo step
    async _tuneMkApply() {
      const S = this._tuneState(), c = S.cur, mk = S.mk;
      if (!c || !mk || this._tuneMkWhy()) return;
      const places = this._tuneMkPlaces(), items = [...new Set(places.map((p) => p.t))];
      const rec = this._rec(), name = mk.form.name.trim(), dom = mk.plan.dom;
      let err = null, eid = null, saved = 0;
      try {
        // what's stored now: changed elsewhere since it was read, nothing is made
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        const moved = items.filter((t, i) => !now[i] || canon(now[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); S.mk = null; this._tuneDraw(); return; }
        const data = Object.assign({}, mk.form, { name });
        if (!data.unit_of_measurement) delete data.unit_of_measurement;
        await rec.helper(dom, 'create', data);
        // (0.36.6, D33) the entity Home Assistant made for it, by what it is (its helper's id), not a guess at its entity
        // id: one taken already gets another. Not there: the configs aren't touched (Undo takes the helper back)
        // (0.37.1b6, one undo path) its value and label in the same change set, on the helper by who it is (a target):
        // Redo makes it again and they go to that one (Redo's own hook did, outside any check)
        const t = rec.made(null, name);
        eid = await rec.idNow(t);
        if (!eid) throw Object.assign(new Error(T('set_not_found')), { code: 'not_found' });
        await rec.setValue(t, settingValue(mk.plan, mk.v));
        await this._label(t, c.label, true, true, rec);
        for (const [k, cfg] of this._tuneMkConfigs(eid)) {
          const t = this._tuneItemOf(k);
          await rec.saveConfig(t.dom, t.id, cfg, { on: t.base });
          t.base = cfg; t.draft = cfg;
          saved++;
        }
      } catch (e) { err = e; }
      // (0.36.11, J07) whenever anything was written, the helper alone included: its entity not found in time left it
      // there with no step to take it back
      if (rec.steps.length) this._keep(rec, { label: c.label, text: T('set_step', { name }) });
      S.mk = null;
      if (S.cur === c && this._dw.is('tune')) this._tuneDraw();
      if (err) this._toast(T('set_err', { name, e: errText(err) }), rec.steps.length ? [{ text: T('undo'), fn: this._undoLast() }] : []);
      else this._toast(P('set_done', saved, { name }), [{ text: T('undo'), fn: this._undoLast() }]);
      this._configChanged();
    },
    // Make it fixed again: every place (one, or a linked set) gets the helper's value back as a fixed value; one Undo
    // step. Then, when nothing else uses the helper, its deletion is offered (the board's Delete, with its own Undo)
    async _tuneUnset(el) {
      const S = this._tuneState(), c = S.cur, places = this._tunePlaces(el).filter((p) => p.f.kind === 'setting' && !p.t.ro);
      this._closeMenu();
      if (!c || !places.length) return;
      const dirty = places.find((p) => this._tuneDirty(p.t) || p.t.stale);
      if (dirty) { this._toast(T('set_why_dirty', { name: dirty.t.name })); return; }
      const items = [...new Set(places.map((p) => p.t))], rec = this._rec(), eids = new Set(places.map((p) => p.f.set.eid));
      const first = places[0].f.set, st = this._hass.states[first.eid], hname = (st && st.attributes.friendly_name) || first.eid;
      let err = null, done = 0;
      try {
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        const moved = items.filter((t, i) => !now[i] || canon(now[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); this._tuneDraw(); return; }
        const cfgs = new Map();
        for (const p of places) {
          const s2 = this._hass.states[p.f.set.eid], v = settingFixed(p.f.set, s2 ? s2.state : null);
          if (v == null) throw new Error(T('set_unset_none', { name: hname }));
          cfgs.set(p.t.key, tuneSet(cfgs.get(p.t.key) || p.t.base, p.f.path, v));
        }
        for (const [k, cfg] of cfgs) {
          const t = this._tuneItemOf(k);
          await rec.saveConfig(t.dom, t.id, cfg, { on: t.base });
          t.base = cfg; t.draft = cfg;
          done++;
        }
      } catch (e) { err = e; }
      // (0.37.1, N29) whenever anything was, or may have been, written
      this._keep(rec, { label: c.label, text: T('set_unset_step', { name: hname }) });
      this._tuneDraw();
      this._configChanged();
      if (err) { this._toast(T('set_err', { name: hname, e: errText(err) })); return; }
      // what else reads the helper: none, its deletion is offered
      const read = await this._ha.soft(this._impactRead(), 'what else uses the helper', null);
      const left = [...eids].filter((e) => this._hass.states[e]);
      const unused = read && read.looked.complete ? left.filter((e) => !this._impactFor(read, [e], new Set()).total) : [];
      const acts = [{ text: T('undo'), fn: this._undoLast() }];
      if (unused.length === 1) acts.push({ text: T('set_del_helper'), fn: () => this._deleteItemDialog(unused[0]) });
      this._toast(unused.length === 1 ? T('set_unset_done_free', { name: hname }) : T('set_unset_done', { name: hname }), acts);
    },
};
