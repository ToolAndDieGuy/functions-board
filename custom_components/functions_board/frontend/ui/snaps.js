import { P, T, btn, dialog, dialogFoot, errText, esc, field, homeYaml, restorePlan, restoreApply, row, section, tag } from '../lib/index.js';

export const snapsPart = {
    /* ======================================================================================================
       part: snaps: the Snapshots dialog (0.22.0): the snapshots of the whole home kept, taking one by name, and
       putting one back through the restore engine (lib/restore.js), every change through the write gateway.
       Owns _snr (PARTS): { view: 'list' | 'plan', list, busy, err, id, when, plan, loading }.
       ====================================================================================================== */
    async _snapOpen() {
      this._snr = { view: 'list', list: null, busy: false, err: '' };
      this._snapDraw();
      try { this._snr.list = ((await this._snaps.list()) || {}).snapshots || []; } catch (e) { this._snr.err = errText(e); }
      if (this._snr) this._snapDraw();
    },
    _snapClosed() { this._snr = null; },
    _snapWhen(at) { try { return new Date(at * 1000).toLocaleString(this._hass.language || undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return new Date(at * 1000).toLocaleString(); } },
    _snapDraw() {
      const r = this._snr, m = this._$.modal;
      if (!r) return;
      m.hidden = false;
      if (r.view === 'plan') { this._snapDrawPlan(); return; }
      const why = { open: T('snap_reason_open'), write: T('snap_reason_write'), named: T('snap_reason_named') };
      const list = r.list == null ? `<p class="muted">${T('snap_rs_loading')}</p>`
        : !r.list.length ? `<p class="muted">${T('snap_none')}</p>`
          : r.list.slice().reverse().map((s) => row({
            key: s.id, title: esc(s.reason === 'named' && s.name ? s.name : this._snapWhen(s.at)),
            sub: esc([s.reason === 'named' ? this._snapWhen(s.at) : why[s.reason] || '', s.reason === 'write' && s.cause ? s.cause : '', P('snap_items', s.count || 0)].filter(Boolean).join(' · ')),
            meta: s.reason === 'named' ? tag(T('snap_reason_named'), 'blue') : '',
            actions: [btn({ kind: 'icon', act: 'snap-yaml', icon: 'mdi:file-download-outline', label: T('snap_yaml'), data: { id: s.id } }), btn({ kind: 'text', act: 'snap-plan', text: T('snap_restore'), data: { id: s.id } })],
          })).join('');
      const take = field({ label: T('snap_name'), control: `<input class="snapname" maxlength="100" placeholder="${esc(T('snap_name_ph'))}">` });
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:camera-timer', title: T('snap_title'), lead: T('snap_lead'), wide: true,
        body: (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '') + section({ title: T('snap_take'), body: take }) + `<div class="snaplist">${list}</div>`,
        foot: dialogFoot({ cancel: 'close', primary: { act: 'snap-take', text: T('snap_take'), icon: 'mdi:camera-plus-outline', disabled: r.busy } }),
      });
    },
    async _snapTake() {
      const r = this._snr, inp = this._$.modal.querySelector('.snapname');
      const name = inp ? inp.value.trim() : '';
      if (!r || r.busy) return;
      if (!name) { r.err = T('snap_why_name'); this._snapDraw(); return; }
      r.busy = true; r.err = '';
      this._snapDraw();
      try {
        await this._snaps.take('named', { name });
        this._toast(T('snap_taken'));
        r.list = ((await this._snaps.list()) || {}).snapshots || [];
      } catch (e) { r.err = errText(e); }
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
      Object.assign(r, { view: 'plan', id, when: meta ? this._snapWhen(meta.at) : '', plan: null, err: '' });
      this._snapDraw();
      try {
        // (the registries asked now: what's there now includes what was made since the board last asked)
        await this._regNow();
        const [got, now] = await Promise.all([this._snaps.get(id), this._snaps.current()]);
        if (this._snr !== r || r.id !== id) return;
        r.plan = restorePlan(got.items || {}, now);
      } catch (e) { r.err = errText(e); }
      if (this._snr === r) this._snapDraw();
    },
    _snapStepText(s) {
      const kind = { automation: T('snap_k_automation'), script: T('snap_k_script'), scene: T('snap_k_scene'), helper: T('snap_k_helper'), entry: T('snap_k_entry'), entity: T('snap_k_entity'), device: T('snap_k_device'), area: T('snap_k_area'), label: T('snap_k_label'), category: T('snap_k_category') }[s.kind];
      const name = s.kind === 'board' ? (s.key === 'board:data' ? T('snap_board_data') : T('snap_board_checks')) : `${kind} ${s.name}`;
      const what = s.how === 'manual' ? T('snap_rs_entry_gone') : s.change === 'added' ? (s.how === 'registry' ? T('snap_rs_labelled') : T('snap_rs_new')) : s.change === 'gone' ? T('snap_rs_gone') : T('snap_rs_changed');
      return { name, what };
    },
    _snapDrawPlan() {
      const r = this._snr, m = this._$.modal, full = this._full();
      const steps = r.plan || [];
      const rowOf = (s, i) => {
        const { name, what } = this._snapStepText(s);
        const box = s.how === 'manual' ? '' : `<input type="checkbox" class="snaptick" data-i="${i}"${s.tick ? ' checked' : ''}${full && !r.busy ? '' : ' disabled'}>`;
        return row({ key: s.key, lead: box, title: esc(name), sub: esc(what), label: s.how !== 'manual' });
      };
      const groups = [
        [T('snap_rs_put'), steps.map((s, i) => [s, i]).filter(([s]) => s.change !== 'added' && s.how !== 'manual')],
        [T('snap_rs_added'), steps.map((s, i) => [s, i]).filter(([s]) => s.change === 'added')],
        [T('snap_rs_manual'), steps.map((s, i) => [s, i]).filter(([s]) => s.how === 'manual')],
      ].filter(([, list]) => list.length);
      const body = (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '')
        + (r.plan == null && !r.err ? `<p class="muted">${T('snap_rs_loading')}</p>` : '')
        + (r.plan && !steps.length ? `<p class="muted">${T('snap_rs_none')}</p>` : '')
        + groups.map(([title, list], g) => section({ key: 'g' + g, title, body: list.map(([s, i]) => rowOf(s, i)).join('') })).join('');
      const n = steps.filter((s) => s.tick && s.how !== 'manual').length;
      const reason = !full ? T('full_manager_only_switch_it') : r.busy ? T('snap_rs_loading') : !n ? T('snap_rs_why_none') : '';
      m.innerHTML = dialog({
        cls: 'snapdlg', icon: 'mdi:backup-restore', title: T('snap_rs_title', { when: esc(r.when) }), lead: T('snap_rs_lead'), wide: true, body,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'snap-back', text: T('snap_back'), icon: 'mdi:arrow-left' })], primary: { act: 'snap-go', text: P('snap_rs_go', n), disabled: !!reason }, reason }),
      });
    },
    _snapsChange(t) {
      if (!t.classList || !t.classList.contains('snaptick') || !this._snr || !this._snr.plan) return false;
      const s = this._snr.plan[+t.dataset.i];
      if (s) s.tick = t.checked;
      this._snapDrawPlan();
      const again = this._$.modal.querySelector(`.snaptick[data-i="${t.dataset.i}"]`);
      if (again) again.focus();
      return true;
    },
    async _snapGo() {
      const r = this._snr;
      if (!r || !r.plan || r.busy || !this._full()) return;
      const steps = r.plan.filter((s) => s.tick && s.how !== 'manual');
      if (!steps.length) return;
      r.busy = true; r.err = '';
      this._snapDrawPlan();
      let res;
      try {
        // how things are now, kept first, so a restore can be put back too
        // (0.22.2: it stands for the session's first write too, so the restore doesn't take a second one)
        await this._snaps.takeNow('restore');
        res = await restoreApply(steps, this._w, {
          setBoard: (d) => { this._data.functions = d.functions.slice(); this._data.layouts = this._cleanLayouts(d.layouts); this._save(); },
          setChecks: (byLabel) => { new Set([...Object.keys(this._data.checks || {}), ...Object.keys(byLabel)]).forEach((l) => this._setChecks(l, byLabel[l] || [])); },
        });
      } catch (e) {
        // (0.22.2: the dialog may have been closed meanwhile)
        if (this._snr !== r) { this._toast(T('snap_rs_err', { e: errText(e) })); return; }
        r.busy = false; r.err = errText(e); this._snapDrawPlan(); return;
      }
      this._store.changed('reg'); this._store.changed('cfg:');
      await this._regNow();
      this._closeModal();
      this._renderList();
      const cur = this._data.ui.current;
      if (cur && this._data.functions.includes(cur)) this._open(cur, true);
      const failed = res.failed.map((f) => `${f.name} (${f.error})`).join('; ');
      this._toast(P('snap_rs_done', res.done.length) + (res.failed.length ? ' ' + P('snap_rs_failed', res.failed.length, { list: failed }) : ''));
    },
};
