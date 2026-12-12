import { P, T, btn, canon, dialog, dialogFoot, errText, esc, field, homeYaml, restorePlan, restoreApply, restoreScope, row, section, seg } from '../lib/index.js';

const SNAP_DEF_OPEN = 5;
const SNAP_DEF_WRITE = 20;
const SNAP_DEF_MAX_NAMED = 25;

export const snapsPart = {
    /* ======================================================================================================
       part: snaps: the Snapshots dialog (0.22.0): the snapshots of the whole home kept in three groups (Named,
       Before a change, On opening), taking one by name, deleting one, setting the automatic retention policy
       (0.23.0), and putting one back through the restore engine (lib/restore.js), every change through the write
       gateway.
       Owns _snr (PARTS): { view: 'list' | 'plan' | 'delete' | 'settings', list, policy, usage, busy, err, draft,
       id, when, plan, delId, retOpen, retWrite, retConfirm }.
       ====================================================================================================== */
    async _snapOpen() {
      const r = { view: 'list', list: null, policy: { keep_open: SNAP_DEF_OPEN, keep_write: SNAP_DEF_WRITE }, usage: null, busy: false, err: '', draft: '' };
      this._snr = r;
      this._snapDraw();
      try { await this._snapLoad(r); } catch (e) { if (this._snr === r) r.err = errText(e); }
      if (this._snr === r) this._snapDraw();
    },
    async _snapLoad(r) {
      const res = (await this._snaps.list()) || {};
      if (this._snr !== r) return;
      r.list = res.snapshots || [];
      if (res.policy) r.policy = res.policy;
      if (res.usage) r.usage = res.usage;
    },
    _snapClosed() { this._closeMenu(); this._snr = null; },
    _snapBack() {
      const r = this._snr;
      if (!r || r.busy) return;
      Object.assign(r, { view: 'list', err: '', delId: null, retConfirm: false });
      this._snapDraw();
    },
    _snapWhen(at) { try { return new Date(at * 1000).toLocaleString(this._hass.language || undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return new Date(at * 1000).toLocaleString(); } },
    _snapLabel(s) { return s.reason === 'named' && s.name ? s.name : this._snapWhen(s.at); },
    _snapMoreMenu(el, id) {
      if (!this._snr) return;
      this._menu(el, [{ act: 'snap-yaml', icon: 'mdi:file-download-outline', text: T('snap_yaml'), data: { id } }]);
      if (this._menuEl) this._menuEl.style.zIndex = 40;
    },
    _snapRow(s) {
      const sub = s.reason === 'named'
        ? [this._snapWhen(s.at), P('snap_items', s.count || 0)].filter(Boolean).join(' · ')
        : [s.reason === 'write' && s.cause ? s.cause : '', P('snap_items', s.count || 0)].filter(Boolean).join(' · ');
      return row({
        key: s.id,
        title: esc(this._snapLabel(s)),
        sub: esc(sub),
        actions: [
          btn({ kind: 'text', act: 'snap-plan', text: T('snap_restore'), data: { id: s.id } }),
          btn({ kind: 'danger', act: 'snap-del', text: T('delete_3'), data: { id: s.id } }),
        ],
        more: btn({ kind: 'icon', act: 'snap-more', icon: 'mdi:dots-horizontal', label: T('snap_more'), data: { id: s.id } }),
      });
    },
    _snapDraw() {
      const r = this._snr, m = this._$.modal;
      if (!r) return;
      m.hidden = false;
      if (r.view === 'plan') { this._snapDrawPlan(); return; }
      if (r.view === 'delete') { this._snapDrawDel(); return; }
      if (r.view === 'settings') { this._snapDrawSettings(); return; }
      const pol = r.policy || { keep_open: SNAP_DEF_OPEN, keep_write: SNAP_DEF_WRITE };
      const maxNamed = (r.usage && r.usage.max_named) || SNAP_DEF_MAX_NAMED;
      let list;
      if (r.list == null) {
        list = `<p class="muted">${T('snap_rs_loading')}</p>`;
      } else if (!r.list.length) {
        list = `<p class="muted">${T('snap_none')}</p>`;
      } else {
        const rev = r.list.slice().reverse();
        const named = rev.filter((s) => s.reason === 'named');
        const writes = rev.filter((s) => s.reason === 'write');
        const opens = rev.filter((s) => s.reason === 'open');
        const grp = (key, title, items, empty) => section({
          key,
          title,
          body: items.length ? items.map((s) => this._snapRow(s)).join('') : `<p class="muted">${empty}</p>`,
        });
        list = grp('named', T('snap_grp_named', { n: named.length, max: maxNamed }), named, T('snap_empty_named'))
          + grp('write', T('snap_grp_write', { n: writes.length, keep: pol.keep_write }), writes, T('snap_empty_write'))
          + grp('open', T('snap_grp_open', { n: opens.length, keep: pol.keep_open }), opens, T('snap_empty_open'));
      }
      const take = field({ label: T('snap_name'), control: `<input class="snapname" maxlength="100" value="${esc(r.draft || '')}" placeholder="${esc(T('snap_name_ph'))}">` });
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:camera-timer', title: T('snap_title'), lead: T('snap_lead'), wide: true,
        body: (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '') + section({ title: T('snap_take'), body: take }) + `<div class="snaplist">${list}</div>`,
        foot: dialogFoot({
          left: [btn({ kind: 'text', act: 'snap-settings', text: T('snap_retention'), icon: 'mdi:tune', title: T('snap_retention'), label: T('snap_retention') })],
          cancel: 'close',
          primary: { act: 'snap-take', text: T('snap_take'), icon: 'mdi:camera-plus-outline', disabled: r.busy },
          reason: r.busy ? T('snap_taking') : '',
        }),
      });
    },
    async _snapTake() {
      const r = this._snr, inp = this._$.modal.querySelector('.snapname');
      const name = inp ? inp.value.trim() : '';
      if (!r || r.busy) return;
      if (!name) { r.draft = ''; r.err = T('snap_why_name'); this._snapDraw(); return; }
      r.draft = name; r.busy = true; r.err = '';
      this._snapDraw();
      try {
        await this._snaps.take('named', { name });
        r.draft = '';
        this._toast(T('snap_taken'));
        await this._snapLoad(r);
      } catch (e) { r.err = errText(e); }
      r.busy = false;
      if (this._snr === r) this._snapDraw();
    },

    // ---- deleting one snapshot (0.23.0): named or automatic, with confirmation naming it
    _snapDel(id) {
      const r = this._snr;
      if (!r || r.busy) return;
      Object.assign(r, { view: 'delete', delId: id, err: '' });
      this._snapDraw();
    },
    _snapDrawDel() {
      const r = this._snr, m = this._$.modal;
      const s = (r.list || []).find((x) => x.id === r.delId);
      if (!s) { r.view = 'list'; r.delId = null; this._snapDraw(); return; }
      const why = { open: T('snap_reason_open'), write: T('snap_reason_write'), named: T('snap_reason_named') }[s.reason] || '';
      const name = this._snapLabel(s);
      const sub = [s.reason === 'named' ? this._snapWhen(s.at) : '', why, s.reason === 'write' && s.cause ? s.cause : '', P('snap_items', s.count || 0)].filter(Boolean).join(' · ');
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:delete-outline', title: T('snap_del_title'), lead: T('snap_del_lead'), wide: true,
        body: (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '')
          + row({ key: s.id, title: esc(name), sub: esc(sub) })
          + `<p>${T('snap_del_body', { name: esc(name) })}</p>`,
        foot: dialogFoot({
          left: [btn({ kind: 'text', act: 'snap-back', text: T('snap_back'), icon: 'mdi:arrow-left', label: T('snap_back') })],
          primary: { kind: 'danger', confirm: true, act: 'snap-del-go', text: T('delete_3'), icon: 'mdi:delete-outline', disabled: r.busy },
          reason: r.busy ? T('snap_deleting') : '',
        }),
      });
    },
    async _snapDelGo() {
      const r = this._snr;
      if (!r || !r.delId || r.busy) return;
      r.busy = true; r.err = '';
      this._snapDrawDel();
      try {
        await this._snaps.delete(r.delId);
        if (this._snr !== r) { this._toast(T('snap_deleted')); return; }
        this._toast(T('snap_deleted'));
        r.view = 'list'; r.delId = null;
        await this._snapLoad(r);
      } catch (e) {
        if (this._snr !== r) { this._toast(T('snap_del_err', { e: errText(e) })); return; }
        r.err = errText(e);
      }
      r.busy = false;
      if (this._snr === r) this._snapDraw();
    },

    // ---- automatic retention settings (0.23.0): keep the last N (1..100) per automatic category
    _snapSettings() {
      const r = this._snr;
      if (!r || r.busy) return;
      const pol = r.policy || { keep_open: SNAP_DEF_OPEN, keep_write: SNAP_DEF_WRITE };
      Object.assign(r, { view: 'settings', retOpen: String(pol.keep_open), retWrite: String(pol.keep_write), retConfirm: false, err: '' });
      this._snapDraw();
    },
    _snapRetState(r) {
      const parse = (s) => (/^\d+$/.test(String(s).trim()) ? Number(String(s).trim()) : NaN);
      const keep_open = parse(r.retOpen), keep_write = parse(r.retWrite);
      const valid = Number.isInteger(keep_open) && keep_open >= 1 && keep_open <= 100
        && Number.isInteger(keep_write) && keep_write >= 1 && keep_write <= 100;
      const pol = r.policy || { keep_open: SNAP_DEF_OPEN, keep_write: SNAP_DEF_WRITE };
      const changed = valid && (keep_open !== pol.keep_open || keep_write !== pol.keep_write);
      const list = r.list || [];
      const dropOpen = valid ? Math.max(0, list.filter((s) => s.reason === 'open').length - keep_open) : 0;
      const dropWrite = valid ? Math.max(0, list.filter((s) => s.reason === 'write').length - keep_write) : 0;
      return { keep_open, keep_write, valid, changed, dropOpen, dropWrite, dropTotal: dropOpen + dropWrite };
    },
    _snapRetNote(r, st) {
      if (!st.valid || !st.dropTotal) return '';
      const detail = [
        st.dropWrite ? P('snap_ret_part_write', st.dropWrite) : '',
        st.dropOpen ? P('snap_ret_part_open', st.dropOpen) : '',
      ].filter(Boolean).join(', ');
      return r.retConfirm
        ? `<p class="snapret-confirm">${P('snap_ret_confirm', st.dropTotal, { detail })}</p>`
        : `<p class="snapret-warn">${P('snap_ret_warn', st.dropTotal, { detail })}</p>`;
    },
    _snapRetFoot(r, st) {
      const reason = r.busy ? T('snap_ret_saving') : !st.valid ? T('snap_ret_bad') : !st.changed ? T('snap_ret_same') : '';
      const confirm = r.retConfirm && st.dropTotal > 0;
      return dialogFoot({
        left: [btn({ kind: 'text', act: 'snap-back', text: T('snap_back'), icon: 'mdi:arrow-left', label: T('snap_back') })],
        primary: confirm
          ? { kind: 'danger', confirm: true, act: 'snap-ret-save', text: P('snap_ret_go', st.dropTotal), disabled: !!reason }
          : { act: 'snap-ret-save', text: T('save'), disabled: !!reason },
        reason,
      });
    },
    _snapDrawSettings() {
      const r = this._snr, m = this._$.modal;
      const st = this._snapRetState(r);
      const u = r.usage;
      const fmtLim = (b) => { const x = b / 1e6; return x === Math.round(x) ? String(x) : x.toFixed(1); };
      const space = u
        ? T('snap_ret_space', {
          namedCap: u.max_named || SNAP_DEF_MAX_NAMED,
          namedMax: fmtLim(u.max_named_bytes),
          totalMax: fmtLim(u.max_bytes),
          namedMb: (u.named_bytes / 1e6).toFixed(1),
          namedCount: u.named_count || 0,
          totalMb: (u.total_bytes / 1e6).toFixed(1),
        })
        : T('snap_ret_named_note');
      const fields = `<div class="snapret-fields">`
        + field({ label: T('snap_ret_write'), control: `<input type="number" class="snapkeep" name="keep_write" min="1" max="100" step="1" value="${esc(r.retWrite)}"${r.busy ? ' disabled' : ''}>`, hint: T('snap_ret_write_h') })
        + field({ label: T('snap_ret_open'), control: `<input type="number" class="snapkeep" name="keep_open" min="1" max="100" step="1" value="${esc(r.retOpen)}"${r.busy ? ' disabled' : ''}>`, hint: T('snap_ret_open_h') })
        + `</div>`;
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:tune', title: T('snap_ret_title'), lead: T('snap_ret_lead'), wide: true,
        body: (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '') + fields + `<div class="snapret-note">${this._snapRetNote(r, st)}</div><p class="muted">${space}</p>`,
        foot: this._snapRetFoot(r, st),
      });
    },
    _snapsInput(t) {
      if (!t.classList || !t.classList.contains('snapkeep') || !this._snr || this._snr.view !== 'settings') return false;
      const r = this._snr;
      if (t.name !== 'keep_open' && t.name !== 'keep_write') return false;
      const prev = t.name === 'keep_open' ? r.retOpen : r.retWrite;
      if (t.value === prev) return true;
      if (t.name === 'keep_open') r.retOpen = t.value; else r.retWrite = t.value;
      r.retConfirm = false; r.err = '';
      const st = this._snapRetState(r);
      const note = this._$.modal.querySelector('.snapret-note');
      if (note) note.innerHTML = this._snapRetNote(r, st);
      const foot = this._$.modal.querySelector('.dft');
      if (foot) foot.outerHTML = this._snapRetFoot(r, st);
      return true;
    },
    async _snapRetSave() {
      const r = this._snr;
      if (!r || r.view !== 'settings' || r.busy) return;
      const st = this._snapRetState(r);
      if (!st.valid || !st.changed) return;
      if (st.dropTotal > 0 && !r.retConfirm) {
        r.retConfirm = true;
        this._snapDrawSettings();
        return;
      }
      r.busy = true; r.err = '';
      this._snapDrawSettings();
      try {
        const res = await this._snaps.settings({ keep_open: st.keep_open, keep_write: st.keep_write });
        const msg = res && res.pruned ? P('snap_ret_pruned', res.pruned) : T('snap_ret_saved');
        if (this._snr !== r) { this._toast(msg); return; }
        if (res && res.policy) r.policy = res.policy;
        if (res && res.usage) r.usage = res.usage;
        this._toast(msg);
        r.view = 'list'; r.retConfirm = false;
        await this._snapLoad(r);
      } catch (e) {
        if (this._snr !== r) { this._toast(T('snap_ret_err', { e: errText(e) })); return; }
        r.err = errText(e);
      }
      r.busy = false;
      if (this._snr === r) this._snapDraw();
    },

    // ---- a snapshot as Home Assistant YAML, saved on this device by the browser (nothing is sent anywhere)
    async _snapYaml(id) {
      const r = this._snr;
      if (!r) return;
      const meta = (r.list || []).find((s) => s.id === id);
      try {
        const got = await this._snaps.get(id);
        const text = homeYaml(got.items || {}, { when: meta ? this._snapWhen(meta.at) : '' });
        const day = meta ? new Date(meta.at * 1000).toISOString().slice(0, 10) : 'snapshot', a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
        a.download = `functions_board_snapshot_${day}.yaml`;
        document.body.appendChild(a); a.click(); a.remove();
        this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
        this._toast(T('snap_yaml_saved'));
      } catch (e) { r.err = errText(e); this._snapDraw(); }
    },
    // ---- putting one back: what changed since, what's gone, what was added since, in words; only what's ticked
    async _snapPlan(id) {
      const r = this._snr;
      if (!r) return;
      const meta = (r.list || []).find((s) => s.id === id);
      const request = r.request = {};
      const cur = this._data && this._data.ui.current;
      const fnLabel = cur && this._data.functions.includes(cur) ? cur : null;
      Object.assign(r, { view: 'plan', id, when: meta ? this._snapWhen(meta.at) : '', plan: null, scope: 'all', fnLabel, scoped: null, err: '' });
      this._snapDraw();
      try {
        // (the registries asked now: what's there now includes what was made since the board last asked)
        await this._regNow();
        const [got, now] = await Promise.all([this._snaps.get(id), this._snaps.current()]);
        if (this._snr !== r || r.request !== request || r.view !== 'plan') return;
        const items = got.items || {};
        r.target = items;
        r.plan = restorePlan(items, now);
        r.scoped = r.fnLabel ? restoreScope(r.plan, items, now, r.fnLabel, { ents: this._ents }) : null;
      } catch (e) { if (r.request === request && r.view === 'plan') r.err = errText(e); }
      if (this._snr === r && r.request === request) this._snapDraw();
    },
    _snapScope(v) {
      const r = this._snr;
      if (!r || r.view !== 'plan' || r.busy) return;
      r.scope = v === 'fn' && r.fnLabel ? 'fn' : 'all';
      this._snapDrawPlan();
      this._$.modal.querySelector('[data-act="snap-scope"][aria-checked="true"]')?.focus();
    },
    _snapVisibleSteps(r) {
      const all = r.plan || [];
      return r.scope === 'fn' && r.scoped ? r.scoped : all;
    },
    _snapStepText(s) {
      const kind = { automation: T('snap_k_automation'), script: T('snap_k_script'), scene: T('snap_k_scene'), helper: T('snap_k_helper'), entry: T('snap_k_entry'), entity: T('snap_k_entity'), device: T('snap_k_device'), area: T('snap_k_area'), label: T('snap_k_label'), category: T('snap_k_category') }[s.kind];
      let name = s.kind === 'board' ? (s.key === 'board:data' ? T('snap_board_data') : T('snap_board_checks')) : `${kind} ${s.name}`;
      if (s.kind === 'board' && this._snr.scope === 'fn') {
        const fn = this._fnName(this._snr.fnLabel);
        name = s.removes ? T('snap_remove_fn', { fn }) : s.key === 'board:data' ? T('snap_fn_data', { fn }) : T('snap_fn_checks', { fn });
      }
      const what = s.how === 'manual' ? T('snap_rs_entry_gone') : s.change === 'added' ? (s.how === 'registry' ? T('snap_rs_labelled') : T('snap_rs_new')) : s.change === 'gone' ? T('snap_rs_gone') : T('snap_rs_changed');
      return { name, what };
    },
    _snapDrawPlan() {
      const r = this._snr, m = this._$.modal, full = this._full();
      const all = r.plan || [];
      const steps = this._snapVisibleSteps(r);
      const idx = new Map(steps.map((s, i) => [s, i]));
      const rowOf = (s) => {
        const i = idx.get(s), { name, what } = this._snapStepText(s);
        const box = s.how === 'manual' ? '' : `<input type="checkbox" class="snaptick" data-i="${i}"${s.tick ? ' checked' : ''}${full && !r.busy ? '' : ' disabled'}>`;
        const warning = s.shared ? T('snap_shared', { names: s.shared.map((id) => this._fnName(id) || id).join(', ') || T('snap_other_entities') }) : '';
        return row({ key: s.key, lead: box, title: esc(name), sub: esc(warning ? what + ' · ' + warning : what), label: s.how !== 'manual' });
      };
      const groups = [
        [T('snap_rs_put'), steps.filter((s) => !s.removes && !s.shared && s.change !== 'added' && s.how !== 'manual')],
        [T('snap_review_shared'), steps.filter((s) => s.shared && s.how !== 'manual')],
        [T('snap_review_remove'), steps.filter((s) => s.removes)],
        [T('snap_rs_added'), steps.filter((s) => !s.shared && s.change === 'added')],
        [T('snap_rs_manual'), steps.filter((s) => s.how === 'manual')],
      ].filter(([, list]) => list.length);
      const fnN = r.scoped ? r.scoped.length : 0;
      const scopeBar = r.plan && all.length && r.fnLabel
        ? seg({
          act: 'snap-scope',
          value: r.scope,
          label: T('snap_rs_scope'),
          options: [
            ['fn', T('snap_rs_scope_fn', { fn: esc(this._fnName(r.fnLabel)), n: fnN })],
            ['all', T('snap_rs_scope_all', { n: all.length })],
          ],
        })
        : '';
      const emptyMsg = r.plan && !all.length
        ? `<p class="muted">${T('snap_rs_none')}</p>`
        : r.plan && !steps.length && r.fnLabel
          ? `<p class="muted">${T('snap_rs_none_fn', { fn: esc(this._fnName(r.fnLabel)) })}</p>`
          : '';
      const body = (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '')
        + (r.plan == null && !r.err ? `<p class="muted">${T('snap_rs_loading')}</p>` : '')
        + scopeBar
        + emptyMsg
        + groups.map(([title, list], g) => section({ key: 'g' + g, title, body: list.map((s) => rowOf(s)).join('') })).join('');
      const n = steps.filter((s) => s.tick && s.how !== 'manual').length;
      const reason = !full ? T('full_manager_only_switch_it') : r.busy ? T('snap_rs_loading') : !n ? T('snap_rs_why_none') : '';
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:backup-restore', title: T('snap_rs_title', { when: esc(r.when) }), lead: T('snap_rs_lead'), wide: true, body,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'snap-back', text: T('snap_back'), icon: 'mdi:arrow-left', label: T('snap_back') })], primary: { act: 'snap-go', text: P('snap_rs_go', n), disabled: !!reason }, reason }),
      });
    },
    _snapsChange(t) {
      if (this._snapsInput(t)) return true;
      if (!t.classList || !t.classList.contains('snaptick') || !this._snr || !this._snr.plan) return false;
      const s = this._snapVisibleSteps(this._snr)[+t.dataset.i];
      if (s) s.tick = t.checked;
      this._snapDrawPlan();
      const again = this._$.modal.querySelector(`.snaptick[data-i="${t.dataset.i}"]`);
      if (again) again.focus();
      return true;
    },
    async _snapGo() {
      const r = this._snr;
      if (!r || !r.plan || r.busy || !this._full()) return;
      const steps = this._snapVisibleSteps(r).filter((s) => s.tick && s.how !== 'manual');
      if (!steps.length) return;
      const scopedFn = r.scope === 'fn' ? r.fnLabel : null;
      r.busy = true; r.err = '';
      this._snapDrawPlan();
      let res;
      try {
        // how things are now, kept first, so a restore can be put back too
        // (0.22.2: it stands for the session's first write too, so the restore doesn't take a second one)
        const backup = await this._snaps.takeNow('restore');
        // Reuse the recovery snapshot to check for changes to selected items and
        // ownership since preview. Ignore unrelated edits in the other functions.
        if (scopedFn) {
          const { items } = await this._snaps.get(backup.snapshot.id);
          await this._regNow();
          const latest = restoreScope(restorePlan(r.target, items), r.target, items, scopedFn, { ents: this._ents });
          const byKey = new Map(latest.map((s) => [s.key, s]));
          const signature = (s) => s && canon([s.how, s.now, s.target, s.shared?.slice().sort()]);
          if (steps.some((s) => signature(s) !== signature(byKey.get(s.key)))) throw new Error(T('snap_preview_changed'));
          if (this._snr !== r) return;
          if (!this._full()) throw new Error(T('full_manager_only_switch_it'));
        }
        res = await restoreApply(steps, this._w, {
          setBoard: (d) => {
            if (scopedFn) {
              const has = (d.functions || []).includes(scopedFn);
              if (has && !this._data.functions.includes(scopedFn)) this._data.functions.push(scopedFn);
              else if (!has) this._takeOff(scopedFn);
              if (d.layouts && scopedFn in d.layouts) this._data.layouts[scopedFn] = this._cleanLayouts({ [scopedFn]: d.layouts[scopedFn] })[scopedFn];
              else delete this._data.layouts[scopedFn];
            } else {
              this._data.functions = d.functions.slice();
              this._data.layouts = this._cleanLayouts(d.layouts);
            }
            this._save();
          },
          setChecks: (byLabel) => {
            if (scopedFn) this._setChecks(scopedFn, byLabel[scopedFn] || []);
            else new Set([...Object.keys(this._data.checks || {}), ...Object.keys(byLabel)]).forEach((l) => this._setChecks(l, byLabel[l] || []));
            this._save();
          },
        });
      } catch (e) {
        // (0.22.2: the dialog may have been closed meanwhile)
        if (this._snr !== r) { this._toast(T('snap_rs_err', { e: errText(e) })); return; }
        r.busy = false; r.err = errText(e); this._snapDrawPlan(); return;
      }
      this._store.changed('reg'); this._store.changed('cfg:');
      await this._regNow();
      if (this._snr === r) this._closeModal();
      this._renderList();
      const cur = this._data.ui.current;
      if (cur && this._data.functions.includes(cur)) this._open(cur, this._model?.label === cur);
      else if (this._data.functions.length) this._open(this._data.functions[0]);
      else {
        this._data.ui.current = null;
        this._model = null;
        this._clearWorld(); this._renderHeader(); this._setEmpty();
      }
      const failed = res.failed.map((f) => `${f.name} (${f.error})`).join('; ');
      this._toast(P('snap_rs_done', res.done.length) + (res.skipped.length ? ' ' + P('snap_skipped', res.skipped.length) : '') + (res.failed.length ? ' ' + P('snap_rs_failed', res.failed.length, { list: failed }) : ''));
    },
};
