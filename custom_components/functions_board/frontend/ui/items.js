import { errText, esc, P, SBX_PRESS, shorten, T, TPL_RE } from '../lib/index.js';

export const itemsPart = {
    /* ======================================================================================================
       part: items: what a box's buttons and menu do: open it in Home Assistant, edit it, its traces, turn it on or off, run it;
       and Home Assistant's editor watched while the board has it open.
       ====================================================================================================== */
    // A box's own actions, in the order they're used: [act, icon, text, off (why it's off), attributes]. A test
    // button's and a monitor's are their own; under the Sandbox lens a box has the sandbox's; otherwise Edit (Home
    // Assistant's own editor or page). Tune, History and Uses are the panel's tabs, and the rest is its More
    // (_nodeMoreItems).
    _nodeActs(n) {
      if (n.kind === 'tool') {
        const tid = `data-tid="${esc(n.tool.id)}"`, inj = n.tool.type === 'inject';
        return inj
          ? [['tool-run', 'mdi:play', T('run_2'), null, tid], ['tool-edit', 'mdi:pencil-outline', T('edit_2'), null, tid], ['tool-del', 'mdi:delete-outline', T('remove'), null, tid]]
          : [['mon-clear', 'mdi:broom', T('clear'), null, tid], ['tool-del', 'mdi:delete-outline', T('remove'), null, tid]];
      }
      if (this._sbxOn()) {
        const b = [], eng = this._sbx.eng;
        if (!n.key.includes(':') && eng.shown(n.key)) {
          b.push(['sbx-setbox', 'mdi:pencil-box-outline', T('sbx_set_here')]);
          // its first suggested values (0.11.2), one click each
          if (this._sbx.ins) this._sbxValOpts(n.key, '').opts.filter((o) => o.v !== (eng.shown(n.key) || {}).state && !['unavailable', 'unknown'].includes(o.v)).slice(0, 3).forEach((o) => b.push(['sbx-setv', 'mdi:arrow-right-bold-circle-outline', o.v.startsWith(SBX_PRESS) ? o.l : T('sbx_set_v', { v: shorten(o.v, 16) }), null, `data-v="${esc(o.v)}" data-k="${esc(n.key)}"`]));
        }
        if (eng.items.has(n.key)) {
          b.push(['sbx-runbox', 'mdi:play', T('sbx_run_here')]);
          b.push(eng.breaks.has(n.key) ? ['sbx-break', 'mdi:pause-octagon', T('sbx_break_off')] : ['sbx-break', 'mdi:pause-octagon-outline', T('sbx_break_on')]);
        }
        if (n.key.startsWith('event:')) b.push(['sbx-firebox', 'mdi:lightning-bolt-outline', T('sbx_fire_here')]);
        if (this._canTest(n)) b.push(['test', 'mdi:flask-outline', T('sbx_test_here')]);
        return b;
      }
      const logic = n.domain === 'automation' || n.domain === 'script';
      const ent = !n.key.includes(':') || n.domain === 'device';
      const acts = [];
      if (n.kind === 'nodered') acts.push(['open', 'mdi:sitemap', T('open_in_node_red')]);
      else if (logic || n.domain === 'device') acts.push(['open', n.domain === 'device' ? 'mdi:devices' : 'mdi:open-in-new', n.domain === 'device' ? T('device') : T('open_in_ha_short')]);
      else {
        // a helper or scene with nothing to change (set up in YAML without an ID) keeps Edit, off with the reason
        // (Details is then in More)
        const ed = this._editOf(n);
        // (0.37.0b10) a helper with the board's own Edit a tab away: this one opens its settings in Home Assistant
        if (ed) acts.push(this._canTune(n) && !ed.off ? ['edit', 'mdi:open-in-new', T('open_in_ha_short'), null] : ['edit', 'mdi:pencil-outline', T('edit_2'), ed.off || null]);
        else if (ent) acts.push(['open', 'mdi:information-outline', T('details')]);
      }
      return acts;
    },
    // the box's More menu: what's used less often, only what applies to this box, in groups: understand it, try it,
    // change it, where it sits on the board, delete it
    _nodeMoreItems(n) {
      const st = this._hass.states[n.key];
      const logic = n.domain === 'automation' || n.domain === 'script';
      const ent = !n.key.includes(':') || n.domain === 'device';
      const groups = [[], [], [], [], []];
      // why it's as it is, or what started its last run (0.26.0): first, as it's what's asked most of a box
      if (st && !n.key.includes(':') && n.kind !== 'tool') groups[0].push({ act: 'cause', icon: 'mdi:help-circle-outline', text: logic ? T('cz_why_run') : T('cz_why_state', { state: this._fmtState(n.key, st.state) }) });
      if (logic && this._itemId(n)) groups[0].push({ act: 'trace', icon: 'mdi:timeline-clock-outline', text: T('traces_2') });
      if (this._canExplainTemplate(n)) groups[0].push({ act: 'ts-inspect', icon: 'mdi:code-braces-box', text: T('ts_explain_btn') });
      if (!n.key.includes(':') || n.domain === 'device') groups[0].push({ act: 'impact', icon: 'mdi:transit-connection-variant', text: T('imp_btn') });
      // connectors on (0.30.0): where its long arrows go and come from, each one a step to that box
      const cx = this._cxOf(n.key);
      cx.slice(0, 8).forEach((c) => groups[0].push({ act: 'cx-go', data: { k: c.k }, icon: c.out ? 'mdi:arrow-expand-right' : 'mdi:arrow-collapse-right', text: c.out ? T('cx_go_to', { name: this._boxName(c.k) }) : T('cx_go_from', { name: this._boxName(c.k) }) }));
      if (cx.length > 8) groups[0].push({ icon: 'mdi:dots-horizontal', text: P('cx_more', cx.length - 8), disabled: true });
      if (!logic && n.domain !== 'device' && ent && n.kind !== 'nodered' && this._editOf(n)) groups[0].push({ act: 'open', icon: 'mdi:information-outline', text: T('details') });
      // (0.37.0) Home Assistant's own history of an entity: the panel's History tab is the board's
      if (!logic && st && !n.key.includes(':')) groups[0].push({ act: 'history', icon: 'mdi:chart-line', text: T('history_ha') });
      if (this._canTest(n)) groups[1].push({ act: 'test', icon: 'mdi:flask-outline', text: T('test_2') });
      if (n.domain === 'automation' && st) groups[1].push(this._watching(n.key) ? { act: 'watch', icon: 'mdi:eye-off-outline', text: T('stop_watching') } : { act: 'watch', icon: 'mdi:eye-outline', text: T('watch_triggers') });
      if (/^(event|nact):/.test(n.key) || (n.key.startsWith('mqtt:') && (this._hass.config.components || []).includes('mqtt'))) groups[1].push({ act: 'monitor', icon: 'mdi:monitor-eye', text: T('monitor') });
      if (n.key.startsWith('svc:notify.') || (n.domain === 'notify' && st)) groups[1].push({ act: 'messages', icon: 'mdi:message-text-clock-outline', text: T('messages') });
      if (n.domain === 'automation' && st) groups[2].push({ act: 'toggle', icon: st.state === 'on' ? 'mdi:pause-circle-outline' : 'mdi:play-circle-outline', text: st.state === 'on' ? T('turn_off') : T('turn_on') });
      if (this._canLink(n)) groups[2].push({ act: 'connect', icon: 'mdi:vector-polyline-plus', text: T('connect') });
      if (!n.key.includes(':') || n.domain === 'device') groups[2].push({ act: 'rep-box', icon: 'mdi:swap-horizontal-bold', text: T('rep_btn') });
      const kept = (this._layout(this._model.label).keep || []).includes(n.key);
      groups[3].push({ act: 'keep', icon: kept ? 'mdi:pin-off-outline' : 'mdi:pin-outline', text: kept ? T('unpin') : T('keep_in_place') });
      groups[3].push(...this._secMoreItems(n));
      if (n.kind === 'member') groups[3].push({ act: 'remove', icon: 'mdi:link-variant-off', text: T('remove_from_fn') });
      else if (ent) groups[3].push({ act: 'add', icon: 'mdi:link-variant-plus', text: T('add_to_function') });
      if (!n.key.includes(':') && (logic || n.domain === 'scene' || this._scopeOf(n.key) === 'helpers')) groups[4].push(!this._ver && this._draftGone(n.key) ? { act: 'undelete', icon: 'mdi:restore', text: T('dft_keep') } : { act: 'delete', icon: 'mdi:delete-outline', text: T('delete_from_ha') });
      return groups.filter((g) => g.length).reduce((out, g) => (out.length ? out.concat([{ sep: true }], g) : g), []);
    },
    _nodeMore(anchor) {
      const n = this._model && this._model.nodes.get(this._sel);
      if (!n) return;
      // what the panel doesn't show as a button
      const items = this._inspActs(n).more;
      if (items.length) this._menu(anchor, items, n.name);
    },

    /* ---------- node actions ---------- */
    _itemId(n) {
      const r = this._entMap.get(n.key);
      if (r && r.unique_id) return r.unique_id;
      // (0.25.0) an automation the registry hasn't been read for yet says its id in its state
      const st = n.domain === 'automation' && this._hass.states[n.key];
      if (st && st.attributes && st.attributes.id) return String(st.attributes.id);
      return n.domain === 'script' ? n.key.slice(7) : null;
    },
    // Whether a selected box has a Jinja template that Template Studio can explain (template helpers, or cached automations/scripts with Jinja)
    _canExplainTemplate(n) {
      if (!n || n.key.includes(':')) return false;
      const reg = this._entMap.get(n.key);
      if (reg && reg.platform === 'template') return true;
      const src = this._src && this._src.get(n.key);
      if (src && (src.how === 'template' || src.how === 'triggers' || (src.rule && src.rule.kind === 'template'))) return true;
      if (n.domain === 'automation' || n.domain === 'script') {
        const cfg = this._store.get('cfg:' + n.key);
        if (cfg && TPL_RE.test(JSON.stringify(cfg))) return true;
      }
      return false;
    },
    // ha: Home Assistant's own editor, also for an item a recipe made (which otherwise opens in its recipe)
    // from: the place it was opened from, for the panel's ← (ui/go.js)
    _openItem(n, ha, from) {
      if (n.kind === 'nodered') { this._openNodeRed(n.nr.sub, T('node_red_2', { tabLabel: n.nr.tabLabel })); return; }
      if (!ha && this._bldHas(n.key)) { this._bldEdit(n); return; }
      if (n.domain === 'automation' || n.domain === 'script') {
        const id = this._itemId(n);
        if (id) { this._openDrawer(`/config/${n.domain}/edit/${encodeURIComponent(id)}`, n.name, { from }); return; }
        this._moreInfo(n.key); return;
      }
      if (n.domain === 'device') { this._openDrawer(`/config/devices/device/${n.key.slice(7)}`, n.name); return; }
      if (!n.key.includes(':')) this._moreInfo(n.key);
    },
    _openTraces(n, from) {
      const id = this._itemId(n);
      if (id) this._openDrawer(`/config/${n.domain}/trace/${encodeURIComponent(id)}`, T('traces', { name: n.name }), { from });
    },
    _moreInfo(entityId, view) {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: view ? { entityId, view } : { entityId }, bubbles: true, composed: true }));
    },
    // what Edit opens on a box that isn't an automation or script: a helper's settings (where its options are,
    // also a template helper's template), a scene in Home Assistant's scene editor. Set up in YAML without an ID,
    // neither can be changed from the UI.
    _editOf(n) {
      if (n.key.includes(':')) return null;
      const st = this._hass.states[n.key];
      if (n.domain === 'scene') {
        const id = st && st.attributes.id;
        return id ? { url: `/config/scene/edit/${encodeURIComponent(id)}` } : { off: T('set_up_in_yaml_without_a') };
      }
      if (this._scopeOf(n.key) !== 'helpers') return null;
      return this._entMap.has(n.key) ? { view: 'settings' } : { off: T('set_up_in_yaml_without_a') };
    },
    _editItem(n) {
      if (this._bldHas(n.key)) { this._bldEdit(n); return; }
      const ed = this._editOf(n);
      if (!ed || ed.off) return;
      if (ed.url) this._openDrawer(ed.url, n.name);
      else this._moreInfo(n.key, ed.view);
    },
    // double-click and Enter: edit what can be edited, otherwise open it
    _editOrOpen(n) {
      // (0.37.0) an automation or a script opens in the board's own Edit (one a builder made, in its builder);
      // Home Assistant's editor is the panel's Open in Home Assistant
      // (b10: a helper with settings to edit here, too)
      if (n.kind !== 'nodered' && n.kind !== 'tool' && !this._bldHas(n.key) && this._canTune(n)) { if (this._sel !== n.key) this._select(n.key); this._openTune(n); return; }
      const ed = n.domain === 'automation' || n.domain === 'script' ? null : this._editOf(n);
      if (ed && !ed.off) this._editItem(n); else this._openItem(n);
    },
    async _nodeAction(a, el) {
      const m = this._model, n = m && m.nodes.get(this._sel);
      if (!n) return;
      const label = this._data.ui.current;
      if (a === 'open') { this._openItem(n); return; }
      if (a === 'edit') { this._editItem(n); return; }
      if (a === 'trace') { this._openTraces(n); return; }
      if (a === 'delete') { this._deleteItemDialog(n.key); return; }
      if (a === 'undelete') { this._draftKeep(n.key); return; }
      if (a === 'toggle') {
        const st = this._hass.states[n.key];
        // (0.22.2: a refusal, no snapshot or the mode, was lost unsaid)
        // (0.37.1b5) recorded, with an Undo step, as the board's other ways to turn an automation on or off are
        if (st) {
          const rec = this._rec(), on = st.state !== 'on';
          let err = null;
          try { await rec.service('automation', on ? 'turn_on' : 'turn_off', {}, { entity_id: n.key }); } catch (e) { err = e; }
          const kept = this._keep(rec, { label, text: on ? T('toggle_step_on', { name: n.name }) : T('toggle_step_off', { name: n.name }) });
          if (err) this._toast(T('toggle_err', { name: n.name, e: errText(err) }), kept ? [{ text: T('undo'), fn: this._undoLast() }] : undefined);
        }
        return;
      }
      if (a === 'remove') {
        this._twoStep(el, T('remove_from_function'), async () => {
          const rec = this._rec(), text = T('remove_from_2', { name: n.name, fnName: this._fnName(label) });
          try {
            await this._label(n.key, label, false, false, rec);
            this._keep(rec, { label, text });
            this._toast(T('removed_from_it_still_exists', { name: n.name, fnName: this._fnName(label) }), [{ text: T('undo'), fn: this._undoLast() }]);
            this._select(null);
          } catch (e) { this._keep(rec, { label, text }); this._toast(T('could_not_remove', { message: errText(e) })); }
        });
        return;
      }
      if (a === 'add') {
        const rec = this._rec(), text = T('add_to_5', { name: n.name, fnName: this._fnName(label) });
        try {
          const r = await this._label(n.key, label, true, true, rec);
          this._keep(rec, { label, text });
          const mv = this._movedNote([{ id: n.key, from: (r && r.from) || [] }], label);
          this._toast(T('added_to_3', { name: n.name, fnName: this._fnName(label) }) + mv.text, [{ text: T('undo'), fn: this._undoLast() }].concat(mv.acts));
        } catch (e) { this._keep(rec, { label, text }); this._toast(T('could_not_add_3', { name: n.name, noLabelWhy: this._noLabelWhy(n.key, e) })); }
      }
    },
    // Undo for edits made in Home Assistant's own editor (0.23.0; the watch itself is lib/drawer.js's EditorWatch since
    // 0.24.0): an automation, script or scene opened in the editor from the board (or in a new tab, or the phone app)
    _readStoredConfig(dom, id) {
      return this._api('GET', `config/${dom}/config/${encodeURIComponent(id)}`, undefined, { optional: 'one set up in YAML has no stored config to read', fallback: null });
    },
    _watchEditor(url, title, external = false) {
      if (this._ver || !this._model) return null;
      const m = /^\/config\/(automation|script|scene)\/edit\/([^/?#]+)/.exec(String(url || ''));
      if (!m) return null;
      return this._ew.watch(m[1], decodeURIComponent(m[2]), { name: title, label: (this._data && this._data.ui.current) || this._model.label, external });
    },
    _onRun(ev) {
      const k = ev && ev.data && ev.data.entity_id, m = this._model;
      if (!m || !k || !m.nodes.has(k)) return;
      this._pulse(k);
      this._clock.after('runs', 2500, async () => {
        await this._loadRuns();
      });
    },
};
