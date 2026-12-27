import { applyChanges, btn, canon, diffConfigs, diffSnapshots, errText, esc, followed, followedKept, isChange, logCanBack, logCanRemake, logEntries, logIsHelper, logSides, P, T } from '../lib/index.js';

const KEEP = [30, 90, 365, 0];

export const fnlogPart = {
    /* ======================================================================================================
       part: fnlog: what was changed about the function and what its checks said, in History among what ran (0.39.0). The
       integration keeps the list (fnlog.py) and says when there is something new; History (ui/debug.js) asks for its entries and
       draws them as rows of its own list, and what one says when it is picked is written here: the difference, what followed,
       and the way back. Owns _fl (PARTS): { label, days, by: Map(row id → { items, busy, err } a change's pieces, read when picked) }
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._fl = null; },
        actions: {
          'fl-remake': (el) => { this._ha.quiet(this._flRemake(el.dataset.id, el.dataset.key), 'it says so if it can\'t', null); },
          'fl-back': (el) => { this._ha.quiet(this._flBack(el.dataset.id, el.dataset.key), 'it says so if it can\'t', null); },
          'fl-keep': (el) => { this._menu(el, KEEP.map((d) => ({ act: 'fl-days', icon: this._fl && this._fl.days === d ? 'mdi:radiobox-marked' : 'mdi:radiobox-blank', text: this._flDays(d), data: { d: String(d) } })), T('fl_keep_t')); },
          'fl-days': (el) => { this._closeMenu(); this._ha.quiet(this._flSetDays(+el.dataset.d), 'it says so if it can\'t', null); },
        },
      };
    },
    _flDays(d) { return d ? P('early_days', d) : T('fl_keep_none'); },
    // the entries for History, as far back as they are kept
    async _flEntries(label, from) {
      if (this._storeMode !== 'shared' || this._ver) return [];
      const r = await this._ws({ type: 'functions_board/log', label }, { optional: 'an integration from before 0.39.0 (updated, not restarted) keeps no such list', fallback: null });
      if (!r) return [];
      if (!this._fl || this._fl.label !== label) this._fl = { label, days: 0, by: new Map() };
      this._fl.days = r.days;
      return logEntries(r, from);
    },
    async _flSetDays(days) {
      try { const r = await this._ws({ type: 'functions_board/log_keep', days }); if (this._fl) this._fl.days = r.days; } catch (e) { this._toast(errText(e)); return; }
      this._toast(days ? T('fl_kept_for', { d: this._flDays(days) }) : T('fl_kept_none'));
      this._dbgReload();
    },
    // the button in History that says how long it is kept ('' when nobody keeps it)
    _flKeepHtml() { const f = this._fl; return f ? `<p class="flkeep muted">${esc(f.days ? T('fl_note', { d: this._flDays(f.days) }) : T('fl_note_none'))} ${btn({ kind: 'text', act: 'fl-keep', icon: 'mdi:timer-sand', text: T('fl_keep') })}</p>` : ''; },
    // how a function's checks came out, for the list: { ok, failed, unsure } of the whole function's
    _flChecks(label, checks, res, textOf) {
      if (this._storeMode !== 'shared' || this._ver || !checks.length || !checks.every((c) => res.has(c.id))) return;
      const out = { ok: [], failed: [], unsure: [] };
      checks.forEach((c) => { const r = res.get(c.id), one = { id: c.id, name: c.name.slice(0, 160) }; if (r.ok) out.ok.push(one); else if (r.unsure) out.unsure.push(Object.assign(one, { why: String(r.unsure).slice(0, 400) })); else out.failed.push(Object.assign(one, { why: textOf(c, r).slice(0, 400) })); });
      this._ha.quiet(this._ws(Object.assign({ type: 'functions_board/log_checks', label }, out), { optional: 'the answer shows all the same; only the list doesn\'t have it', fallback: null }), 'the answer shows all the same', null);
    },
    /* ---------- in words */
    _flWords(e) {
      const r = e.row, by = r.by ? T('by', { text: r.by }) : '', names = e.ents.map((k) => this._boxName(k)), list = names.slice(0, 3).join(', ') + (names.length > 3 ? T('and_more', { n: names.length - 3 }) : '');
      if (e.kind === 'check') {
        const nm = (l) => l.map((x) => x.name).join(', ');
        return r.failed.length ? { main: P('fl_checks_failed', r.failed.length, { names: nm(r.failed) }), sub: r.failed[0].why || '' } : r.unsure.length ? { main: P('fl_checks_unsure', r.unsure.length, { names: nm(r.unsure) }), sub: r.unsure[0].why || '' } : { main: P('fl_checks_ok', r.ok.length), sub: nm(r.ok) };
      }
      const v = r.version || '';
      switch (r.kind) {
        // (0.39.0b5) an edit made by a version of another function made active says by which; a switch that rewrote
        // a piece another function has too says which pieces, and whose they are as well
        case 'edited': return { main: list ? T('fl_edited', { what: list }) : T('fl_edited_some'), sub: r.code === 'away' ? T('fl_away') : r.code === 'by_switch' ? (v ? T('fl_by_switch', { fn: r.why || '', v }) : T('fl_by_switch_0', { fn: r.why || '' })) : '' };
        case 'version_made_active': { const sh = r.code === 'shared' ? String(r.why || '').split('; ') : null; return { main: T('fl_made', { v }), sub: [by, list, sh ? T('fl_shared', { what: sh[0], fns: sh[1] || '' }) : ''].filter(Boolean).join(' · ') }; }
        case 'version_saved': return { main: T('fl_saved', { v }), sub: by };
        case 'version_deleted': return { main: T('fl_deleted', { v }), sub: by };
        case 'paused': return { main: T('fl_paused'), sub: [by, r.why].filter(Boolean).join(' · ') };
        case 'resumed': return { main: T('fl_resumed'), sub: by };
        case 'switch_failed': return { main: T('fl_failed', { v }), sub: [by, r.why].filter(Boolean).join(' · ') };
        default: return { main: T('fl_right'), sub: r.why || '' };
      }
    },
    _flIcon(e) {
      if (e.kind === 'check') return e.row.failed.length ? 'mdi:clipboard-alert-outline' : e.row.unsure.length ? 'mdi:clipboard-text-clock-outline' : 'mdi:clipboard-check-outline';
      return { edited: 'mdi:pencil-outline', paused: 'mdi:pause-circle-outline', resumed: 'mdi:play-circle-outline', switch_failed: 'mdi:alert-circle-outline', version_deleted: 'mdi:delete-outline' }[e.row.kind] || 'mdi:source-branch';
    },
    // the one picked, opened under its row. entries: History's, for what followed
    _flDetail(e, entries) {
      const r = e.row, id = r.id;
      let html = '';
      if (e.kind === 'check') {
        const li = (l, icon, cls) => l.map((x) => `<li class="${cls}"><ha-icon icon="${icon}" aria-hidden="true"></ha-icon><span><b>${esc(x.name)}</b>${x.why ? `<span class="muted">${esc(x.why)}</span>` : ''}</span>${this._checksOf(this._fl.label).some((c) => c.id === x.id) && cls !== 'ok' ? btn({ kind: 'text', act: 'chk-replay', icon: 'mdi:movie-open-play-outline', text: T('replay'), data: { id: x.id }, label: T('chk_replay_a', { name: x.name }) }) : ''}</li>`).join('');
        html = `<ul class="flck">${li(r.failed, 'mdi:close-circle', 'bad')}${li(r.unsure, 'mdi:help-circle-outline', 'unsure')}${li(r.ok, 'mdi:check-circle', 'ok')}</ul>`;
      } else if (isChange(e)) {
        const c = this._fl.by.get(id);
        if (!c) { this._flRead(id); html = `<p class="muted" role="status">${T('fl_reading')}</p>`; }
        else if (c.busy) html = `<p class="muted" role="status">${T('fl_reading')}</p>`;
        else if (c.err) html = `<p class="hhbad">${esc(c.err)}</p>`;
        else if (!c.items) html = `<p class="muted">${T('fl_not_kept')}</p>`;
        else {
          const big = Object.entries(c.items).filter(([, ab]) => !ab).map(([k]) => this._boxName(k)), d = diffSnapshots(...logSides(c.items), { name: (k) => this._boxName(k) }), can = logCanBack(c.items);
          // (0.39.0) a piece it deleted, still gone: made again as it was, by the integration
          const gone = logCanRemake(c.items).filter((k) => !this._hass.states[k] && !this._entMap.has(k)), was = (k) => (c.items[k][0].name || c.items[k][0].cfg.alias || c.items[k][0].cfg.name || k);
          html = this._verDiffHtml(Object.assign({}, d, { layoutChanged: false, checksChanged: false })) + (big.length ? `<p class="muted">${esc(T('fl_big', { list: big.join(', ') }))}</p>` : '')
            + can.map((k) => btn({ act: 'fl-back', icon: 'mdi:undo-variant', text: can.length > 1 ? T('fl_back_n', { name: this._boxName(k) }) : T('fl_back'), data: { id, key: k }, title: T('fl_back_t'), ...(can.length > 1 ? {} : { label: T('fl_back_a', { name: this._boxName(k) }) }) })).join(' ')
            + gone.map((k) => btn({ act: 'fl-remake', icon: 'mdi:restore', text: T('fl_remake', { name: was(k) }), data: { id, key: k }, title: T('fl_remake_t') })).join(' ');
        }
        // (by the runs the integration keeps, which reach back past Home Assistant's five traces; else by this list)
        const f = followed(entries, e), autos = this._model ? [...this._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key) : [];
        const k = followedKept(this._earlyRuns(), autos, e.t, f.until);
        const ran = k ? (k.runs ? (k.more ? P('fl_then_kept_more', k.runs) : P('fl_then_kept', k.runs)) : T('fl_then_kept_none')) : f.runs ? P('fl_then_runs', f.runs) : T('fl_then_none');
        const says = [ran, (k ? k.failed : f.failed) ? P('fl_then_failed', k ? k.failed : f.failed) : '', f.stopped ? P('fl_then_stopped', f.stopped) : '', f.check ? this._flWords(f.check).main + '.' : ''].filter(Boolean).join(' ');
        html += `<p class="flthen"><b>${f.until ? T('fl_then_until') : T('fl_then')}</b> ${esc(says)}</p>`;
      } else html = '';
      if (e.kind === 'edit' && /^version_|^switch_/.test(r.kind)) html += btn({ kind: 'text', act: 'lens', icon: 'mdi:history', text: T('fl_versions'), data: { v: 'versions' } });
      return html ? `<div class="fldet" data-tid="${esc('d:' + e.id)}">${html}</div>` : '';
    },
    _flRead(id) {
      const f = this._fl, c = { busy: true, items: null, err: '' };
      f.by.set(id, c);
      const job = async () => {
        try { c.items = (await this._ws({ type: 'functions_board/log_change', label: f.label, row: id })).items; } catch (e) { c.err = errText(e); }
        c.busy = false;
        if (this._fl === f) this._renderDbg();
      };
      this._ha.quiet(job(), 'the row says what couldn\'t be read', null);
    },
    // (0.39.0) a piece the change deleted, made again as the log has it: the integration's to do (deletes.py: from a kept copy,
    // as anything deleted is made again), so it is checked as that is and comes back in its function
    async _flRemake(id, key) {
      const f = this._fl, c = f && f.by.get(id), ab = c && c.items && c.items[key];
      if (!ab || !ab[0] || ab[1]) return;
      const name = ab[0].name || ab[0].cfg.alias || ab[0].cfg.name || key;
      let r;
      try { r = await this._w.engine('functions_board/log_remake', { label: f.label, row: id, entity_id: key, client: this._client() }); } catch (e) { this._toast(T('fl_remake_cant', { name, e: errText(e) })); return; }
      this._store.changed('cfg:');
      this._toast(r && r.ok ? T('fl_remake_done', { name }) : T('fl_remake_part', { name }));
    },
    // one piece as it was before a change: only over what the change left it as; an undo step like any other
    async _flBack(id, key) {
      const f = this._fl, c = f && f.by.get(id), ab = c && c.items && c.items[key], name = this._boxName(key);
      if (!ab || !ab[0] || !ab[1]) return;
      const rec = this._rec(), dom = key.split('.')[0], helper = logIsHelper(key), w = helper ? { helper: dom, id: String(ab[1].id), name } : { dom, id: String(ab[1].id), name };
      let now;
      try { now = await rec.read(w); } catch (e) { this._toast(errText(e)); return; }
      const bare = (x) => { const o = Object.assign({}, x); delete o.id; return o; };
      if (!now || (helper ? canon(bare(ab[1].cfg)) !== canon(bare(now)) : diffConfigs(bare(ab[1].cfg), bare(now), dom, {}).length)) { this._toast(T('fl_moved', { name })); return; }
      const to = helper ? bare(ab[0].cfg) : Object.assign({}, ab[0].cfg, now.id != null ? { id: now.id } : {});
      let r;
      try { r = await applyChanges(rec, [Object.assign(w, { on: now, to })]); } catch (e) { this._toast(errText(e)); return; }
      const why = this._applyWhy(r);
      this._keep(rec, { label: f.label, text: T('fl_step', { name }), onUndo: () => { this._store.changed('cfg:'); }, onRedo: () => { this._store.changed('cfg:'); } });
      if (why) { this._toast(why); return; }
      this._store.changed('cfg:');
      this._toast(T('fl_back_done', { name }), [{ text: T('undo'), fn: this._undoLast() }]);
    },
};
