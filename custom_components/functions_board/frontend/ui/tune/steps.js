// part: tune (ui/tune.js, which joins its files): a step opened in Home Assistant's own editor, a blueprint's inputs, a setup-flow helper's form; a step dragged, added, moved.
import { actEnts, inSight, btn, canon, dragPlace, errText, esc, humanize, pathKey, settingPlan, STEP_SELECTOR, stepAdd, stepCanMove, stepMove, stepMoveTo, stepPut, stepSame, stepTake, T, tuneGet, tuneSteps, sigMoved } from '../../lib/index.js';
import { copy, BROKEN, SECS } from './words.js';

// the translations Home Assistant's own step editor reads its words from (its pages load them when they open)
const STEP_WORDS = ['services', 'triggers', 'conditions', 'device_automation', 'selector'];
// a step's value in the "not listed" menu, said for what it is
const ADD_WORDS = {
  to: () => T('tune_addw_to'), from: () => T('tune_addw_from'), state: () => T('tune_addw_state'), offset: () => T('tune_addw_offset'),
};

// how long Home Assistant's editor for a step may take to reach its height
const GROWS_MS = 3000;

export const tunePartSteps = {
    // ---- a blueprint automation (0.37.0b10): what it does with its inputs as they are now, as Home Assistant fills the
    // blueprint in (read only: the steps are the blueprint's), and Take control, which makes it an automation of its own
    _tuneBpDone(t) {
      const S = this._tuneState(), bp = t.draft.use_blueprint || {}, key = canon([bp.path, bp.input || {}]);
      if (!S.bpd) S.bpd = new Map();
      let d = S.bpd.get(t.key);
      if (d && d.key === key) return d;
      d = { key, cfg: null, busy: true };
      S.bpd.set(t.key, d);
      this._ws({ type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} }, { optional: 'a blueprint with an input missing can\'t be filled in yet: its panel says so', fallback: null }).then((r) => {
        d.busy = false;
        d.cfg = r && r.substituted_config && typeof r.substituted_config === 'object' ? r.substituted_config : null;
        if (S.bpd.get(t.key) === d && S.cur && S.cur.items.includes(t) && this._dw.is('tune')) this._tuneDraw();
      });
      return d;
    },
    _tuneBpHtml(t, off) {
      const S = this._tuneState(), d = this._tuneBpDone(t);
      let body;
      if (d.busy) body = `<p class="muted">${T('tune_bp_reading')}</p>`;
      else if (!d.cfg) body = `<p class="tnote">${T('tune_bp_cant')}</p>`;
      else {
        const tt = { key: t.key, kind: 'logic', dom: t.dom, ro: 'bp', base: d.cfg, draft: d.cfg, name: t.name };
        body = tuneSteps(d.cfg, t.dom).groups.map((g) => {
          const rows = g.rows.map((r) => (r.head ? this._tuneHeadHtml(r) : this._tuneLineHtml(tt, r, { shown: () => false, off: true, pins: false, steps: false, nomenu: true, label: null }))).join('');
          return rows ? `<h5 class="tbph">${SECS[g.sec][0]()}</h5><div class="tlines">${rows}</div>` : '';
        }).join('');
      }
      let take = '';
      if (!off && d.cfg) {
        take = S.take === t.key
          ? `<div class="tbpask" role="group" aria-label="${T('tune_bp_take')}"><p class="tnote">${T('tune_bp_take_t')}</p><div class="tcacts">${btn({ act: 'tune-bp-take', data: { k: t.key }, text: T('tune_bp_take') })}${btn({ kind: 'text', act: 'tune-bp-ask', data: { k: t.key }, text: T('cancel') })}</div></div>`
          : `<div class="tcacts">${btn({ kind: 'text', act: 'tune-bp-ask', icon: 'mdi:hand-back-left-outline', data: { k: t.key }, text: T('tune_bp_take_ask') })}</div>`;
      }
      return `<section class="fbsec tbpd" data-key="bpd"><h4>${T('tune_bp_does')}</h4><p class="tsub">${T('tune_bp_does_t')}</p>${body}${take}</section>`;
    },
    // Take control: the automation saved as what the blueprint makes of its inputs now (unsaved input changes included),
    // its name and description kept, no longer tied to the blueprint. One step for Undo, only over what was read
    async _tuneBpTake(el) {
      const S = this._tuneState(), c = S.cur, t = this._tuneItemOf(el.dataset.k);
      if (!c || !t || !t.bp || t.ro) return;
      const d = this._tuneBpDone(t);
      if (!d.cfg) return;
      const head = {};
      ['id', 'alias', 'description'].forEach((k) => { if (t.draft[k] !== undefined) head[k] = t.draft[k]; });
      const to = Object.assign({}, head, d.cfg, head);
      let r;
      try { r = await this._apply([{ dom: t.dom, id: t.id, on: t.base, to, name: t.name }], { label: c.label, text: T('tune_bp_take_step', { name: t.name }) }); } catch (e) { r = { error: e, done: [], stale: [], taken: [] }; }
      const why = r.error && !r.done.length ? T('tune_save_err', { name: t.name, e: errText(r.error) }) : this._applyWhy(r);
      if (why) { if (r.stale.length) { t.stale = true; if (S.cur === c) this._tuneDraw(); } this._toast(why); return; }
      S.take = null; S.drafts.delete(t.key); S.bpd.delete(t.key);
      this._toast(T('tune_bp_taken', { name: t.name }), [{ text: T('undo'), fn: this._undoLast() }]);
      this._configChanged();
      // read again: it is an automation of its own now, with its steps to edit
      if (S.cur === c && this._dw.is('tune')) { S.cur = null; this._tuneReopen(c.mode === 'fn' ? '@fn' : t.key); }
    },
    // ---- a setup-flow helper's settings (0.37.0b10): Home Assistant's own options form for it (ha-form with the flow's
    // schema), handed a copy of the values and labelled from the integration's own translations
    async _tuneFormReady(t) {
      if (!(await this._ensureSelector()) || !customElements.get('ha-form')) return false;
      const S = this._tuneState(), h = this._hass;
      if (!S.fwords) S.fwords = new Map();
      if (!S.fwords.has(t.dom)) S.fwords.set(t.dom, this._ha.quiet((async () => { if (h.loadBackendTranslation) for (const c of ['options', 'config', 'selector']) await h.loadBackendTranslation(c, t.dom); })(), 'the words of a helper\'s own options form: without them its fields are named by their keys', null));
      await S.fwords.get(t.dom);
      return true;
    },
    _tuneFormMount(box) {
      const t = this._tuneItemOf(box.dataset.form);
      if (!t || t.kind !== 'entry' || !t.base) return;
      const say = (k) => { try { return (this._hass.localize && this._hass.localize(k)) || ''; } catch (e) { return ''; } };
      const pre = [`component.${t.dom}.options.step.${t.step}`, `component.${t.dom}.config.step.${t.step}`, `component.${t.dom}.config.step.user`];
      const word = (kind) => (fld, data, o) => {
        const sec = o && o.path && o.path[0];
        const keys = fld.type === 'expandable' ? (kind === 'data' ? pre.map((p) => `${p}.sections.${fld.name}.name`) : pre.map((p) => `${p}.sections.${fld.name}.description`))
          : pre.map((p) => (sec ? `${p}.sections.${sec}.${kind}.${fld.name}` : `${p}.${kind}.${fld.name}`));
        for (const k of keys) { const w = say(k); if (w) return w; }
        return kind === 'data' ? humanize(fld.name) : '';
      };
      const el = this._tuneSelIn(box, 'form|' + t.key, null, (frm, v) => {
        const it = this._tuneItemOf(box.dataset.form);
        if (!it || it.ro || !box._fbTouched) return;
        const now = copy(v);
        it.draft = canon(now) === canon(it.base) ? it.base : now;
        frm._fbGave = canon(it.draft); frm.data = v;
        this._tuneFoot();
      }, 'ha-form');
      el.schema = t.schema; el.computeLabel = word('data'); el.computeHelper = word('data_description'); el.disabled = !!t.ro || !!t.stale;
      // (a choice's own words: component.<integration>.selector.<key>, as Home Assistant's flow dialog reads them)
      el.localizeValue = (key) => say(`component.${t.dom}.selector.${key}`);
      const give = canon(t.draft);
      if (el._fbGave !== give) { el._fbGave = give; el.data = copy(t.draft); }
    },
    // ---- a step as Home Assistant's own editor (0.37.0; lib/steps.js says what is handed over and where its answer goes)
    _tuneOpen(key) { const S = this._tuneState(); if (!S.open.has(key)) S.open.set(key, new Set()); return S.open.get(key); },
    // an open step: Home Assistant's row for it (mounted by _tuneMount), and the way back to its line
    _tuneStepHtml(t, r) {
      const pk = pathKey(r.path), plain = this._tuneSentence(r);
      const shut = btn({ kind: 'text', act: 'tune-st-open', cls: 'topen', data: { k: t.key, p: pk }, text: T('tune_step_done'), title: T('tune_step_close', { step: plain }) }).replace('<button ', '<button aria-expanded="true" ');
      // (0.37.0) the step's pin, where every line's is: at the right edge
      const label = this._tune.cur && this._tune.cur.label, pin = label !== null ? this._tuneLinePin(t, r, [], label, plain, 'step') : '';
      return `<div class="tstep d${Math.min(r.depth, 4)}" data-key="s${esc(pk)}"><div class="selbox tstepbox" data-key="b${esc(pk)}" data-step="${esc(t.key + '|' + pk + '|' + r.sec)}"></div><div class="tstepft">${shut}${pin}</div></div>`;
    },
    // how many steps of a component have each identity (one: it can be pinned; two alike can't be told apart)
    _tuneStepSigs(t) { const n = new Map(); this._tuneModel(t).rows.forEach((r) => { if (r.sig) n.set(r.sig, (n.get(r.sig) || 0) + 1); }); return n; },
    _tuneRowAt(t, path) { const pk = pathKey(path); return this._tuneModel(t).rows.find((r) => pathKey(r.path) === pk) || null; },
    // A pin is kept by what its step is (its kind and what it acts on), so a step changed into something else in the
    // editor would lose its pin, and its values' pins. They follow it instead.
    // (0.37.3, N39) Held with the draft (t.rekeys: shown so by _tunePins), written with the save into every function's
    // layout that pins it, presets included (N19), and taken back by its Undo, whichever function is open then.
    // key: the item; pairs: [[from, to], ...]; o: sigMoved's (back, exact). → the functions whose layout changed
    _tuneRekey(key, pairs, o) {
      const labels = [];
      Object.entries(this._data.layouts || {}).forEach(([label, L]) => {
        if (!L) return;
        let hit = false;
        const mv = (x) => { if (x && x.k === key) { const s = sigMoved(x.sig, pairs, o); if (s !== x.sig) { x.sig = s; hit = true; } } };
        (Array.isArray(L.pins) ? L.pins : []).forEach(mv);
        ((L.panel && Array.isArray(L.panel.presets)) ? L.panel.presets : []).forEach((pr) => (Array.isArray(pr.vals) ? pr.vals : []).forEach(mv));
        if (hit) labels.push(label);
      });
      if (labels.length) this._save();
      return labels;
    },
    _tuneStepToggle(el) {
      const t = this._tuneItemOf(el.dataset.k), pk = el.dataset.p;
      this._closeMenu();
      if (!t || t.ro) return;
      const open = this._tuneOpen(t.key), was = open.has(pk);
      if (was) open.delete(pk); else open.add(pk);
      this._tuneDraw();
      // the focus goes with the step: to its way back when it opened, to its line's way in when it closed
      const at = [...this._$.drawer.querySelectorAll('.tune [data-act="tune-st-open"]')].find((b) => b.dataset.k === t.key && b.dataset.p === pk);
      if (at) at.focus({ preventScroll: !was });
      if (!was) this._tuneStepSee(t.key, pk);
    },
    // (0.39.0b10) a step just opened is brought into view, its top first: Home Assistant's editor for it is tall, and opened under the
    // fold (all of it, on a phone). It draws itself bit by bit, so as it grows it is kept so, for a moment, unless the person scrolls
    _tuneStepSee(key, pk) {
      const body = this._$.drawer.querySelector('.tune'), box = body && [...body.querySelectorAll('.tstepbox')].find((b) => b.dataset.step.startsWith(key + '|' + pk + '|')), step = box && box.parentElement, end = Date.now() + GROWS_MS;
      if (!step) return;
      inSight(step);
      let top = body.scrollTop;
      const grows = new ResizeObserver(() => {
        if (!step.isConnected || Date.now() > end || Math.abs(body.scrollTop - top) > 2) { grows.disconnect(); return; }
        inSight(step);
        top = body.scrollTop;
      });
      grows.observe(step);
    },
    // moved, duplicated or deleted from the step's menu: the places of the steps after it change, so open editors and
    // values added for this visit (both kept by place) are let go
    _tuneStepDo(el, what) {
      const t = this._tuneItemOf(el.dataset.k);
      this._closeMenu();
      if (!t || t.ro) return;
      const path = JSON.parse(el.dataset.p), node = tuneGet(t.draft, path);
      const next = what === 'up' ? stepMove(t.draft, t.base, path, -1) : what === 'down' ? stepMove(t.draft, t.base, path, 1)
        : what === 'dup' ? stepPut(t.draft, t.base, path, [node, JSON.parse(JSON.stringify(node))]) : stepPut(t.draft, t.base, path, []);
      if (!next) return;
      t.draft = next;
      this._tuneOpen(t.key).clear(); this._tuneExtra(t.key).clear();
      this._tuneDraw();
    },
    // Home Assistant's editor and its words (its fields' labels are in translations its own pages load when opened)
    async _tuneStepReady() {
      if (!(await this._ensureSelector())) return false;
      const S = this._tuneState();
      if (!S.words) S.words = this._ha.quiet(this._tuneStepWords(), 'the words of Home Assistant\'s own step editor: without them it works, its fields unlabelled', null);
      await S.words;
      return true;
    },
    async _tuneStepWords() {
      const h = this._hass;
      if (h.loadFragmentTranslation) await h.loadFragmentTranslation('config');
      if (h.loadBackendTranslation) for (const c of STEP_WORDS) await h.loadBackendTranslation(c);
    },
    _tuneStepAt(s) { const a = s.indexOf('|'), b = s.lastIndexOf('|'); return { k: s.slice(0, a), path: JSON.parse(s.slice(a + 1, b)), sec: s.slice(b + 1) }; },
    // a selector in a box, kept while the box stands for the same thing (the drawing keeps a mounted selector)
    _tuneSelIn(box, what, selector, onValue, name = 'ha-selector') {
      let el = box.firstElementChild && box.firstElementChild.localName === name && box._fbFor === what ? box.firstElementChild : null;
      if (!el) {
        el = document.createElement(name);
        if (selector) el.selector = selector;
        el.addEventListener('value-changed', (e) => { e.stopPropagation(); onValue(el, e.detail.value); });
        // what the editor says before anyone has touched it is its own housekeeping, not an edit
        if (!box._fbHeard) { box._fbHeard = true; ['pointerdown', 'keydown'].forEach((ev) => box.addEventListener(ev, () => { box._fbTouched = true; }, true)); }
        box._fbTouched = false; box._fbFor = what;
        box.innerHTML = ''; box.appendChild(el);
        el._fbNew = true;
      }
      el.hass = this._hass; el.narrow = !!this._compact;
      return el;
    },
    _tuneStepMount(box) {
      const at = this._tuneStepAt(box.dataset.step), t = this._tuneItemOf(at.k), want = t ? stepTake(t.draft, at.path, at.sec) : [];
      if (!t || !want.length) return;
      const el = this._tuneSelIn(box, box.dataset.step, STEP_SELECTOR[at.sec], (sel, list) => this._tuneStepAnswer(box, sel, list));
      // a copy, never the board's own object: Home Assistant's editor changes what it's handed in place (an action
      // gets data: {} when its row opens), and what was read must stay as it was read
      const give = canon(want);
      if (el._fbGave !== give) { el._fbGave = give; el.value = copy(want); }
      if (el._fbNew) { el._fbNew = false; this._tuneRowOpen(el); }
    },
    _tuneStepAnswer(box, el, list) {
      // (0.37.3, N22) only a list is an answer (none in it: the step deleted there); and only from the editor that is in
      // its box now: one let go (closed, or its box now another step's) says nothing of the step
      if (!Array.isArray(list) || el !== box.firstElementChild || !box.isConnected || box._fbFor !== box.dataset.step) return;
      const at = this._tuneStepAt(box.dataset.step), t = this._tuneItemOf(at.k), items = list;
      if (!t || t.ro || !box._fbTouched || stepSame(t.draft, at.path, items)) return;
      const was = this._tuneRowAt(t, at.path);
      // (a copy again: the editor goes on changing the objects it answered with)
      t.draft = stepPut(t.draft, t.base, at.path, copy(items));
      // still one step: its editor stays as it is, its pins follow what it has become, and the foot says what changed
      if (items.length === 1) {
        const now = this._tuneRowAt(t, at.path);
        if (was && now && was.sig && now.sig && was.sig !== now.sig && this._tuneStepSigs(t).get(now.sig) === 1) (t.rekeys || (t.rekeys = [])).push([was.sig, now.sig]);
        el._fbGave = canon(stepTake(t.draft, at.path, at.sec)); el.value = items; this._tuneFoot();
        return;
      }
      // deleted there, or more steps now: places have changed
      const open = this._tuneOpen(t.key);
      open.clear(); this._tuneExtra(t.key).clear();
      if (items.length) open.add(pathKey(at.path));
      this._tuneDraw();
    },
    // Home Assistant's own Add button under a section: what its dialog made goes at the section's end, open
    _tuneAddMount(box) {
      const at = this._tuneStepAt(box.dataset.add), t = this._tuneItemOf(at.k);
      if (!t) return;
      const el = this._tuneSelIn(box, box.dataset.add, STEP_SELECTOR[at.sec], (sel, list) => {
        // (0.37.3, N22) as a step's editor: a list, from the one in this box now
        if (!Array.isArray(list) || sel !== box.firstElementChild || !box.isConnected || box._fbFor !== box.dataset.add) return;
        const items = list, it = this._tuneItemOf(at.k);
        if (!it || it.ro || !items.length) return;
        it.draft = stepAdd(it.draft, it.base, at.path, copy(items));
        const now = tuneGet(it.draft, at.path);
        this._tuneOpen(it.key).add(pathKey(Array.isArray(now) ? at.path.concat(now.length - 1) : at.path));
        this._tuneDraw();
      });
      if (!Array.isArray(el.value) || el.value.length) el.value = [];
    },
    // Home Assistant draws a step as a row that opens. The step was opened here already, so its row is opened too.
    // This is the one place that reaches into Home Assistant's own elements: if they change, the row stays closed
    // and opens at a click
    async _tuneRowOpen(el) {
      const find = (root, n) => { if (!root || n > 8) return null; for (const x of root.children || []) { if (x.localName === 'ha-expansion-panel') return x; const hit = find(x.shadowRoot, n + 1) || find(x, n + 1); if (hit) return hit; } return null; };
      for (let i = 0; i < 25; i++) {
        if (!(await this._clock.sleep(120)) || !el.isConnected) return;
        const p = find(el.shadowRoot, 0);
        if (!p) continue;
        p.expanded = true;
        // closed again by Home Assistant's own arrow: back to the step's line
        p.addEventListener('expanded-changed', (e) => { if (e.target === p && e.detail && e.detail.expanded === false) this._tuneStepShut(el); });
        return;
      }
    },
    _tuneStepShut(el) {
      const box = el.parentElement, at = box && box.dataset.step ? this._tuneStepAt(box.dataset.step) : null;
      if (!at || !this._tuneOpen(at.k).delete(pathKey(at.path))) return;
      this._tuneDraw();
    },
    _tuneGrip(p, what) { return `<button class="tgrip" type="button" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}" aria-label="${esc(T('tune_drag', { what }))}" title="${esc(T('tune_drag_t'))}"><ha-icon icon="mdi:drag-vertical"></ha-icon></button>`; },
    _tuneDragOn() {
      this._$.drawer.querySelectorAll('.tune .tgrip').forEach((g) => { if (g._fbDrag) return; g._fbDrag = true; g.addEventListener('pointerdown', (e) => this._tuneDragStart(e, g)); });
    },
    _tuneDragStart(e, g) {
      // what's pinned in the function's panel among itself; a step among the steps of its own list
      const host = g.closest('[data-pin], [data-drag]'), grp = host && host.dataset.drag;
      if (!host) return;
      dragPlace(e, g, {
        host, all: () => [...this._$.drawer.querySelectorAll(grp ? '.tune [data-drag]' : '.tune [data-pin]')].filter((x) => !grp || x.dataset.drag === grp),
        drop: (over, after) => { if (grp) this._tuneStepDrop(grp, +host.dataset.di, +over.dataset.di, after); else this._tunePinDrop(host.dataset.pin, over.dataset.pin, after); },
        pane: this._$.drawer.querySelector('.tune'), frame: (fn) => this._clock.frame(null, fn),
      });
    },
    // a step let go before or after another of its list: moved there in the unsaved changes (places change, so open
    // editors and values added for this visit are let go, as for the menu's Move up and Move down)
    _tuneStepDrop(grp, from, over, after) {
      const at = grp.indexOf('|'), t = this._tuneItemOf(grp.slice(0, at)), list = JSON.parse(grp.slice(at + 1));
      if (!t || t.ro) return;
      let to = over + (after ? 1 : 0);
      if (from < to) to--;
      const next = stepMoveTo(t.draft, t.base, list.concat(from), to);
      if (!next) return;
      t.draft = next;
      this._tuneOpen(t.key).clear(); this._tuneExtra(t.key).clear();
      this._tuneDraw();
    },
    // one pinned thing put before or after another (taking its group): one layout step
    _tunePinDrop(from, to, after) {
      const is = (id) => (p) => p.k + '|' + p.sig === id;
      this._tunePanelEdit(T('tune_order_step'), (pins) => {
        const i = pins.findIndex(is(from));
        if (i < 0) return false;
        const [p] = pins.splice(i, 1), j = pins.findIndex(is(to));
        if (j < 0) return false;
        if (pins[j].g) p.g = pins[j].g; else delete p.g;
        pins.splice(j + (after ? 1 : 0), 0, p);
        return true;
      }, { sel: '.tgrip', is: (b) => b.dataset.k + '|' + b.dataset.sig === from });
    },
    // what a step's menu holds: the step switched off or on, a template explained, something missing replaced, a value
    // made a setting or fixed again
    _tuneStepItems(t, r, label, bad) {
      const k = t.key, items = [], shows = this._tuneShows(t, label), full = !t.ro, sp = { k, p: pathKey(r.path) };
      if (!t.ro && label !== null) items.push({ act: 'tune-st-open', data: sp, icon: 'mdi:pencil-outline', text: T('tune_step_edit') });
      if (r.toggle && !t.ro) items.push({ act: 'tune-on', data: { k, p: pathKey(r.path) }, icon: r.on ? 'mdi:toggle-switch-off-outline' : 'mdi:toggle-switch-outline', text: r.on ? T('tune_sw_off') : T('tune_sw_on') });
      r.tpls.forEach((x) => items.push({ act: 'tune-tpl', data: { k, p: pathKey(x.path) }, icon: 'mdi:code-braces', text: T('tune_explain', { what: this._tuneWord(x.key) }) }));
      (bad || []).forEach((e) => items.push({ act: 'tune-rep', data: { ref: e }, icon: 'mdi:swap-horizontal-bold', text: T('tune_replace', { name: this._boxName(e) }) }));
      r.fields.forEach((f) => {
        const data = { k, p: pathKey(f.path) }, what = this._tuneLabel(t, f);
        if (f.kind === 'setting') { if (!t.ro) items.push({ act: 'tune-unset', data, icon: 'mdi:knob', text: T('set_unset_what', { what }) }); }
        else if (full && settingPlan(f) && shows({ f, r })) items.push({ act: 'tune-mkset', data, icon: 'mdi:knob', text: T('mk_btn_t', { what }) });
      });
      if (!t.ro && label !== null) {
        items.push({ sep: true });
        if (stepCanMove(t.draft, r.path, -1)) items.push({ act: 'tune-st-up', data: sp, icon: 'mdi:arrow-up', text: T('tune_st_up') });
        if (stepCanMove(t.draft, r.path, 1)) items.push({ act: 'tune-st-down', data: sp, icon: 'mdi:arrow-down', text: T('tune_st_down') });
        items.push({ act: 'tune-st-dup', data: sp, icon: 'mdi:content-duplicate', text: T('tune_st_dup') }, { act: 'tune-st-del', data: sp, icon: 'mdi:delete-outline', text: T('tune_st_del') });
      }
      return items;
    },
    _tuneStepMenu(el) {
      const c = this._tune.cur, t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null, r = m && m.rows.find((x) => pathKey(x.path) === el.dataset.p);
      if (!r) return;
      const broken = new Set(((this._model && this._model.problems) || []).filter((p) => BROKEN.has(p.kind)).map((p) => p.ref));
      this._menu(el, this._tuneStepItems(t, r, c.label, actEnts(r.node).filter((k) => broken.has(k))), this._tuneSentence(r));
    },
    // Add a value not listed: what the component has that Tune doesn't offer by itself (the state a trigger waits for,
    // a message's text, its name, description and run mode), each put where it belongs for this visit; pin it to keep it
    _tuneAddMenu(el) {
      const c = this._tune.cur, t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null;
      if (!m) return;
      const shows = this._tuneShows(t, c.label);
      const low = (w) => w.charAt(0).toLowerCase() + w.slice(1);
      const item = (x) => ({ act: 'tune-add-val', data: { k: t.key, p: pathKey(x.f.path) }, text: x.r ? T('tune_add_in', { what: ADD_WORDS[x.f.key] ? ADD_WORDS[x.f.key]() : low(this._tuneLabel(t, x.f)), step: x.ctx }) : this._tuneLabel(t, x.f) });
      const hid = m.fields.filter((x) => !shows(x)), steps = hid.filter((x) => x.r).map(item), sets = hid.filter((x) => !x.r).map(item);
      if (hid.length) this._menu(el, steps.concat(steps.length && sets.length ? [{ sep: true }] : [], sets), T('tune_add_val'));
    },
    _tuneAddVal(el) {
      const k = el.dataset.k, p = el.dataset.p;
      this._closeMenu();
      this._tuneExtra(k).add(p);
      this._tuneDraw();
      const at = [...this._$.drawer.querySelectorAll('.tune [data-fp]')].find((x) => x.dataset.fp === k + '|' + p), i = at && at.querySelector('input, select, textarea');
      if (i) i.focus();
    },
};
