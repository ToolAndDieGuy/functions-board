import { P, T, btn, canon, dialog, page, dialogFoot, errText, esc, homeYaml, html, raw, row, section, tag, dateText, dayKey, dayOf, dayText, sameYear, timeText } from '../lib/index.js';

// nothing, an empty list and an empty map are the same setting; a list in any order is the same list
const norm0 = (v) => (v == null || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) ? null : Array.isArray(v) ? v.slice().sort() : v);

// how many automatic snapshots of a kind to keep: the choices offered (the one set now is added when it's another)
const SNAP_KEEPS = [1, 2, 3, 5, 10, 15, 20, 30, 50, 100];
// the rows shown in an automatic group before "Show all"
const SNAP_FEW = 3;

export const snapsPart = {
    /* ======================================================================================================
       part: snaps: the Snapshots dialog (0.22.0; laid out again in 0.23.1): taking one by name at the top, then
       the snapshots kept in three groups (Named, Before a change, On opening). An automatic group says how many it
       keeps and changes it in place (a smaller number asks first, saying how many go). A row puts its snapshot back
       (through the restore engine, lib/restore.js, every change through the write gateway) or deletes it, after
       asking in the row itself. Downloading one as YAML is in its Put back view.
       Owns _snr (PARTS): { view: 'list' | 'plan', list, policy, usage, busy, err, draft, delId, all, ret, id,
       when, plan }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._snr = null; this._snres = null; },
        actions: {
          'snap-open': () => { this._snapOpen(); },
          'snap-take': () => this._snapTake(),
          'snap-del': (el) => { this._snapDel(el.dataset.id); },
          'snap-del-no': () => { this._snapDelNo(); },
          'snap-del-go': () => this._snapDelGo(),
          'snap-all': (el) => { this._snapAll(el.dataset.grp); },
          'snap-ret-no': () => { this._snapRetNo(); },
          'snap-ret-go': () => this._snapRetGo(),
          'snap-plan': (el) => { this._snapPlan(el.dataset.id); },
          'snap-yaml': (el) => { this._snapYaml(el.dataset.id); },
          'snap-back': () => { this._snapBack(); },
          'snap-go': () => this._snapGo(),
          'res-copy': () => this._resultCopy(),
          'res-check': () => this._resultCheck(),
        },
        change: (t) => this._snapsChange(t),
        pages: { snapshots: { draw: () => this._snapPage(), title: () => ({ icon: 'mdi:camera-timer', text: T('snap_title') }), left: () => this._snapClosed() } },
      };
    },
    // (0.37.0) Snapshots is a page (/-/snapshots); putting one back is an address under it (/<id>)
    _snapOpen() { this._showPage({ page: 'snapshots', parts: [] }); return (this._snr && this._snr.loading) || Promise.resolve(); },
    _snapPage() {
      const [id] = this._page.parts;
      let r = this._snr;
      if (!r) {
        r = this._snr = { view: 'list', list: null, policy: null, usage: null, busy: false, err: '', draft: '', delId: null, all: {}, ret: null };
        const load = async () => {
          try { await this._snapLoad(r); } catch (e) { if (this._snr === r) r.err = errText(e); }
          if (this._snr === r) this._snapDraw();
        };
        r.loading = this._ha.quiet(load(), 'a list that can\'t be read is said on the page', null);
      }
      if (id && (r.view !== 'plan' || r.id !== id)) r.planning = this._ha.quiet(this._snapPlanLoad(id), 'a plan that can\'t be made is said on the page', null);
      else if (!id && r.view === 'plan' && !r.busy) Object.assign(r, { view: 'list', err: '', plan: null });
      this._snapDraw();
    },
    async _snapLoad(r) {
      const res = (await this._snaps.list()) || {};
      if (this._snr !== r) return;
      r.list = res.snapshots || [];
      if (res.policy) r.policy = res.policy;
      if (res.usage) r.usage = res.usage;
    },
    _snapClosed() { this._snr = null; },
    _snapBack() {
      const r = this._snr;
      if (!r || r.busy) return;
      this._showPage({ page: 'snapshots', parts: [] });
    },
    // when: today and yesterday in words, otherwise the date (the year only when it isn't this one). own: it stands by itself, as a name;
    // else it is within a sentence ("Last checked today, 5:40 AM")
    _snapWhen(t, own) {
      const ms = t * 1000, time = timeText(ms, { secs: false }), day = dayOf(ms);
      return day === 'today' ? (own ? T('snap_today', { time }) : T('snap_today_in', { time })) : day === 'yesterday' ? (own ? T('snap_yesterday', { time }) : T('snap_yesterday_in', { time })) : `${dayText(ms, { year: !sameYear(ms, Date.now()) })}, ${time}`;
    },
    _snapLabel(s) { return s.reason === 'named' && s.name ? s.name : this._snapWhen(s.at, true); },
    // what a Before a change snapshot came before, in words (the write gateway's kind: <domain>.<what>)
    _snapCause(cause) {
      const c = String(cause || ''), dot = c.indexOf('.'), dom = dot < 0 ? c : c.slice(0, dot), op = dot < 0 ? '' : c.slice(dot + 1);
      // (0.38.0) the integration's own pieces of work, and the board's asking for them
      const eng = {
        restore: () => T('snap_cause_restore'), 'snapshot.restore': () => T('snap_cause_restore'), 'engine.snapshot_apply': () => T('snap_cause_restore'),
        'version.restore': () => T('snap_cause_version'), 'engine.version_apply': () => T('snap_cause_version'),
        'kept.restore': () => T('snap_cause_kept'), 'engine.kept_restore': () => T('snap_cause_kept'),
        'parked.delete': () => T('snap_cause_parked'), 'engine.parked_delete': () => T('snap_cause_parked'), 'engine.parked_back': () => T('snap_cause_parked_back'),
      }[c];
      if (eng) return eng();
      if (dom === 'automation' && (op === 'turn_on' || op === 'turn_off')) return T('snap_cause_onoff');
      const noun = {
        automation: T('snap_n_automation'), script: T('snap_n_script'), scene: T('snap_n_scene'), label: T('snap_n_label'),
        category: T('snap_n_category'), entity: T('snap_n_entity'), device: T('snap_n_device'), area: T('snap_n_area'),
        floor: T('snap_n_floor'), entry: T('snap_n_entry'),
      }[dom] || (/^(input_\w+|counter|timer|schedule|template|group|min_max|threshold|derivative|utility_meter|statistics|trend|tod)$/.test(dom) ? T('snap_n_helper') : '');
      if (!noun) return T('snap_cause_any');
      if (op === 'save') return T('snap_cause_save', { what: noun });
      if (op === 'edit') return T('snap_cause_edit', { what: noun });
      if (op === 'delete') return T('snap_cause_delete', { what: noun });
      if (op === 'create') return T('snap_cause_create', { what: noun });
      return T('snap_cause_update', { what: noun });
    },
    // (0.39.0b10) what it holds, and can put back, by kind (one from before the integration counted them: how many things)
    _snapHolds(s) {
      const k = s.kinds || {}, n = (...ks) => ks.reduce((a, x) => a + (k[x] || 0), 0), a = n('automation'), sc = n('script'), se = n('scene'), h = n('helper', 'entry');
      const says = [a && P('n_automations', a), sc && P('n_scripts', sc), se && P('n_scenes', se), h && P('n_helpers', h)].filter(Boolean);
      if (n('entity', 'device', 'area', 'label', 'category')) says.push(T('snap_h_regs'));
      if (n('board')) says.push(T('snap_h_board'));
      return says.length ? T('snap_holds', { what: says.join(', ') }) : P('snap_items', s.count || 0);
    },
    _snapRow(s) {
      const r = this._snr;
      if (r.delId === s.id) {
        // deleting asks in the row itself: what goes, that it can't be undone, and that Home Assistant isn't touched
        return row({
          key: s.id, cls: 'snapdel',
          title: T('snap_del_q', { name: esc(this._snapLabel(s)) }),
          sub: T('snap_del_sub'),
          actions: [
            btn({ kind: 'text', act: 'snap-del-no', text: T('cancel'), disabled: r.busy }),
            btn({ kind: 'danger', confirm: true, act: 'snap-del-go', text: T('delete_3'), icon: 'mdi:delete-outline', disabled: r.busy, data: { id: s.id } }),
          ],
        });
      }
      // (0.24.0) an automatic one looked at again since, with nothing changed: said so (none is kept twice)
      const checked = s.reason !== 'named' && s.checked && s.checked - s.at > 60 ? T('snap_checked', { when: this._snapWhen(s.checked) }) : '';
      // (0.37.0rc3) ... and where: the function that was open when the change was made
      const sub = [s.reason === 'named' ? this._snapWhen(s.at, true) : s.reason === 'write' ? this._snapCause(s.cause) + (s.desc ? ' ' + T('snap_in_fn', { name: s.desc }) : '') : '', checked, this._snapHolds(s)].filter(Boolean).join(' · ');
      return row({
        key: s.id, title: esc(this._snapLabel(s)), sub: esc(sub),
        actions: [
          btn({ kind: 'text', act: 'snap-plan', text: T('snap_restore'), data: { id: s.id } }),
          btn({ kind: 'icon', act: 'snap-del', icon: 'mdi:delete-outline', label: T('snap_del_label', { name: this._snapLabel(s) }), data: { id: s.id } }),
        ],
      });
    },
    // an automatic group's heading: its name, and how many it keeps (a select; changing it applies at once, or asks
    // first when it would delete some)
    _snapKeepSel(grp, kept) {
      // while it asks about a smaller number, that number shows
      const ret = this._snr.ret, keep = ret && ret.grp === grp ? ret.keep : kept;
      const opts = [...new Set(SNAP_KEEPS.concat(kept, keep))].sort((a, b) => a - b);
      const lbl = grp === 'write' ? T('snap_keep_write_l') : T('snap_keep_open_l');
      return `<label class="snapkeep">${T('snap_keep')}<select data-grp="${grp}" aria-label="${esc(lbl)}"${this._snr.busy ? ' disabled' : ''}>${opts.map((n) => `<option value="${n}"${n === keep ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
    },
    _snapGroup(grp, title, items, side, empty) {
      const r = this._snr, all = !!r.all[grp], few = grp !== 'named' && !all && items.length > SNAP_FEW;
      const shown = few ? items.slice(0, SNAP_FEW) : items;
      const ret = r.ret && r.ret.grp === grp ? r.ret : null;
      const ask = ret
        ? `<div class="snapask" role="alert"><span>${grp === 'write' ? P('snap_ret_ask_write', ret.drop, { keep: ret.keep }) : P('snap_ret_ask_open', ret.drop, { keep: ret.keep })}</span>`
          + btn({ kind: 'text', act: 'snap-ret-no', text: P('snap_ret_keep', ret.was), disabled: r.busy })
          + btn({ kind: 'danger', confirm: true, act: 'snap-ret-go', text: P('snap_ret_go', ret.drop), disabled: r.busy }) + `</div>`
        : '';
      const body = (items.length ? shown.map((s) => this._snapRow(s)).join('') : `<p class="muted">${empty}</p>`)
        + (few ? btn({ kind: 'text', act: 'snap-all', text: P('snap_show_all', items.length), data: { grp } }) : '');
      return `<section class="fbsec snapgrp" data-key="${grp}"><div class="snaphead"><h4>${title}</h4><span class="snapside">${side}</span></div>${ask}${body}</section>`;
    },
    _snapMB(b) { const x = (b || 0) / 1e6; return x > 0 && x < 0.1 ? T('snap_mb_small') : T('snap_mb', { n: x >= 10 ? Math.round(x) : x.toFixed(1) }); },
    _snapDraw() {
      const r = this._snr, m = this._$.page;
      if (!r || !this._page || this._page.page !== 'snapshots') return;
      if (r.view === 'plan') { this._snapDrawPlan(); return; }
      const pol = r.policy || {}, u = r.usage;
      let list;
      if (r.list == null) list = `<p class="muted">${T('snap_rs_loading')}</p>`;
      else {
        const rev = r.list.slice().reverse(), by = (reason) => rev.filter((s) => s.reason === reason);
        const named = by('named');
        list = this._snapGroup('named', T('snap_g_named'), named, u ? T('snap_named_count', { n: named.length, max: u.max_named }) : '', T('snap_empty_named'))
          + this._snapGroup('write', T('snap_g_write'), by('write'), pol.keep_write ? this._snapKeepSel('write', pol.keep_write) : '', T('snap_empty_write'))
          + this._snapGroup('open', T('snap_g_open'), by('open'), pol.keep_open ? this._snapKeepSel('open', pol.keep_open) : '', T('snap_empty_open'));
      }
      const space = u ? `<p class="muted snapspace">${T('snap_space', { used: this._snapMB(u.total_bytes), max: this._snapMB(u.max_bytes), named: this._snapMB(u.named_bytes), namedMax: this._snapMB(u.max_named_bytes) })}</p>` : '';
      const take = `<div class="snaptake"><label class="srt" for="snapname">${T('snap_name')}</label>`
        + `<input id="snapname" class="snapname" maxlength="100" value="${esc(r.draft || '')}" placeholder="${esc(T('snap_name_ph'))}"${r.busy ? ' disabled' : ''}>`
        + btn({ kind: 'secondary', act: 'snap-take', text: T('snap_take_btn'), icon: 'mdi:camera-plus-outline', disabled: r.busy }) + `</div>`;
      this._put(m, page({ phone: this._compact, help: 'snapshots#the-snapshots-page', cls: 'snapdlg', lead: T('snap_lead'),
        body: (r.err ? `<p class="lgerr" role="alert">${esc(r.err)}</p>` : '') + take + `<div class="snaplist">${list}</div>` + space }));
    },
    async _snapTake() {
      const r = this._snr, inp = this._$.page.querySelector('.snapname');
      const name = inp ? inp.value.trim() : '';
      if (!r || r.busy) return;
      if (!name) { r.draft = ''; r.err = T('snap_why_name'); this._snapDraw(); this._$.page.querySelector('.snapname').focus(); return; }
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
    _snapAll(grp) { const r = this._snr; if (!r) return; r.all[grp] = true; this._snapDraw(); },

    // ---- deleting one (0.23.0; asked in its row in 0.23.1): named or automatic; Home Assistant isn't touched
    _snapDel(id) {
      const r = this._snr;
      if (!r || r.busy) return;
      Object.assign(r, { delId: id, ret: null, err: '' });
      this._snapDraw();
      const go = this._$.page.querySelector('[data-act="snap-del-go"]');
      if (go) go.focus();
    },
    _snapDelNo() {
      const r = this._snr;
      if (!r || r.busy) return;
      const id = r.delId;
      r.delId = null;
      this._snapDraw();
      const back = id && this._$.page.querySelector(`[data-act="snap-del"][data-id="${id}"]`);
      if (back) back.focus();
    },
    async _snapDelGo() {
      const r = this._snr;
      if (!r || !r.delId || r.busy) return;
      const s = (r.list || []).find((x) => x.id === r.delId), name = s ? this._snapLabel(s) : '';
      r.busy = true; r.err = '';
      this._snapDraw();
      try {
        await this._snaps.delete(r.delId);
        this._toast(T('snap_deleted', { name }));
        if (this._snr !== r) return;
        r.delId = null;
        await this._snapLoad(r);
      } catch (e) {
        if (this._snr !== r) { this._toast(T('snap_del_err', { e: errText(e) })); return; }
        r.err = errText(e);
      }
      r.busy = false;
      if (this._snr === r) this._snapDraw();
    },

    // ---- how many automatic snapshots of a kind to keep (0.23.0; in the group's heading in 0.23.1)
    _snapKeep(grp, keep) {
      const r = this._snr;
      if (!r || r.busy || !r.policy) return;
      const key = grp === 'write' ? 'keep_write' : 'keep_open', was = r.policy[key];
      if (!Number.isInteger(keep) || keep === was) return;
      const drop = Math.max(0, (r.list || []).filter((s) => s.reason === grp).length - keep);
      r.delId = null;
      if (drop) { r.ret = { grp, keep, was, drop }; this._snapDraw(); const go = this._$.page.querySelector('[data-act="snap-ret-go"]'); if (go) go.focus(); return; }
      this._snapKeepSave(grp, keep);
    },
    _snapRetNo() { const r = this._snr; if (!r || r.busy) return; r.ret = null; this._snapDraw(); },
    async _snapKeepSave(grp, keep) {
      const r = this._snr;
      if (!r || r.busy) return;
      r.busy = true; r.err = '';
      this._snapDraw();
      try {
        const res = await this._snaps.settings(grp === 'write' ? { keep_write: keep } : { keep_open: keep });
        const msg = res && res.pruned ? P('snap_ret_pruned', res.pruned) : (grp === 'write' ? P('snap_ret_saved_write', keep) : P('snap_ret_saved_open', keep));
        this._toast(msg);
        if (this._snr !== r) return;
        r.ret = null;
        await this._snapLoad(r);
      } catch (e) {
        if (this._snr !== r) { this._toast(T('snap_ret_err', { e: errText(e) })); return; }
        r.err = errText(e);
      }
      r.busy = false;
      if (this._snr === r) this._snapDraw();
    },
    _snapRetGo() { const r = this._snr; if (r && r.ret) this._snapKeepSave(r.ret.grp, r.ret.keep); },

    // ---- a snapshot as Home Assistant YAML, saved on this device by the browser (nothing is sent anywhere)
    async _snapYaml(id) {
      const r = this._snr;
      if (!r) return;
      const meta = (r.list || []).find((s) => s.id === id);
      try {
        const got = await this._snaps.get(id);
        // (by its date, in the file and in its name: a file read another day can't say "today")
        const text = homeYaml(got.items || {}, { when: meta ? dateText(meta.at * 1000) : '' });
        const day = meta ? dayKey(meta.at * 1000) : 'snapshot', a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
        a.download = `functions_board_snapshot_${day}.yaml`;
        document.body.appendChild(a); a.click(); a.remove();
        this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
        this._toast(T('snap_yaml_saved'));
      } catch (e) { r.err = errText(e); this._snapDraw(); }
    },
    // ---- putting one back: what changed since, what's gone, what was added since, in words; only what's ticked
    _snapPlan(id) {
      if (!this._snr) return Promise.resolve();
      this._showPage({ page: 'snapshots', parts: [id] });
      return (this._snr && this._snr.planning) || Promise.resolve();
    },
    async _snapPlanLoad(id) {
      const r = this._snr;
      if (!r) return;
      Object.assign(r, { view: 'plan', id, plan: null, err: '', note: '' });
      this._snapDraw();
      try {
        // (the registries asked now, for the names the steps are said with)
        await this._regNow();
        // (0.38.0) planned by the integration, against the whole home it reads now (putback.py): each step with the
        // fingerprint it is shown with, sent back with the ticked ones
        const got = await this._ws({ type: 'functions_board/snapshot_plan', snapshot_id: id });
        if (this._snr !== r || r.id !== id) return;
        r.plan = (got && Array.isArray(got.steps)) ? got.steps : [];
      } catch (e) { r.err = errText(e); }
      if (this._snr === r) this._snapDraw();
    },
    _snapStepText(s) {
      const kind = { automation: T('snap_k_automation'), script: T('snap_k_script'), scene: T('snap_k_scene'), helper: T('snap_k_helper'), entry: T('snap_k_entry'), entity: T('snap_k_entity'), device: T('snap_k_device'), area: T('snap_k_area'), label: T('snap_k_label'), category: T('snap_k_category') }[s.kind];
      // (0.37.0rc3) an entity by its name, with its id; a category with what it files (one name can be three
      // categories: of automations, of scripts, of helpers)
      const id = s.key.slice(s.key.indexOf(':') + 1);
      const scope = s.kind === 'category' ? { automation: T('snap_sc_automation'), script: T('snap_sc_script'), helpers: T('snap_sc_helpers') }[s.key.split(':')[1]] || '' : '';
      const name = s.kind === 'board' ? (s.key === 'board:data' ? T('snap_board_data') : T('snap_board_checks'))
        : s.kind === 'entity' ? `${this._boxName(id)} (${id})` : `${kind} ${s.name}${scope ? ' (' + scope + ')' : ''}`;
      // ... and of a setting that changed, which: its labels, its name, where it is filed
      const fields = s.change === 'changed' && s.target && s.now && (s.kind === 'entity' || s.kind === 'device' || s.kind === 'area')
        ? ['labels', 'categories', 'name', 'icon', 'area_id'].filter((k) => (k in s.target || k in s.now) && canon(norm0(s.target[k])) !== canon(norm0(s.now[k]))) : [];
      const fw = { labels: T('snap_f_labels'), categories: T('snap_f_categories'), name: T('snap_f_name'), icon: T('snap_f_icon'), area_id: T('snap_f_area') };
      const what = s.how === 'manual' ? (s.why === 'reused_id' ? T('snap_rs_reused') : s.why === 'needs_id' ? T('snap_rs_needs_id', { id: (s.ids || []).join(', ') }) : s.why === 'renamed_since' ? T('snap_rs_renamed') : T('snap_rs_entry_gone'))
        : s.how === 'relabel' ? T('snap_rs_relabel') : s.idTaken ? T('snap_rs_id_taken', { id: s.idTaken }) : s.change === 'added' ? (s.how === 'registry' ? T('snap_rs_labelled') : T('snap_rs_new')) : s.change === 'gone' ? T('snap_rs_gone')
        : fields.length ? T('snap_rs_changed_f', { what: fields.map((k) => fw[k]).join(', ') }) : T('snap_rs_changed');
      // (0.37.1, a review: R5) what it needs put back with it, said where it is ticked
      const plan = (this._snr && this._snr.plan) || [], needs = s.how === 'manual' ? [] : (s.needs || []).map((k) => plan.find((x) => x.key === k)).filter(Boolean);
      return { name, what: needs.length ? what + ' ' + T('snap_rs_needs', { list: needs.map((x) => x.name).join(', ') }) : what, kind: s.kind };
    },
    _snapDrawPlan() {
      const r = this._snr, m = this._$.page;
      const steps = r.plan || [];
      // (which snapshot, in words: from the list once it's read, as an address may be opened before it is)
      const meta = (r.list || []).find((x) => x.id === r.id), when = meta ? this._snapWhen(meta.at) : '';
      const rowOf = (s, i) => {
        const { name, what } = this._snapStepText(s);
        const box = s.how === 'manual' ? '' : `<input type="checkbox" class="snaptick" data-i="${i}"${s.tick ? ' checked' : ''}${r.busy ? ' disabled' : ''}>`;
        return row({ key: s.key, lead: box, title: esc(name), sub: esc(what), label: s.how !== 'manual' });
      };
      // (0.37.0rc3) five or more alike (the same kind of thing, the same to say of each) are one line with a tick for
      // them all, opened to see each: one import was eighteen cards
      const kp = { automation: T('snap_kp_automation'), script: T('snap_kp_script'), scene: T('snap_kp_scene'), helper: T('snap_kp_helper'), entry: T('snap_kp_helper'), entity: T('snap_kp_entity'), device: T('snap_kp_device'), area: T('snap_kp_area'), label: T('snap_kp_label'), category: T('snap_kp_category') };
      const bunched = (list) => {
        const by = new Map();
        list.forEach((x) => { const t = this._snapStepText(x[0]), k = x[0].how === 'manual' || x[0].kind === 'board' ? 'one|' + x[1] : t.kind + '|' + t.what; if (!by.has(k)) by.set(k, { t, xs: [] }); by.get(k).xs.push(x); });
        return [...by.entries()].map(([k, b]) => {
          if (b.xs.length < 5) return b.xs.map(([s, i]) => rowOf(s, i)).join('');
          const on = b.xs.filter(([s]) => s.tick).length;
          return `<details class="snapgrp" data-key="grp|${esc(k)}"><summary><input type="checkbox" class="snaptick snapgt" data-is="${b.xs.map(([, i]) => i).join(',')}" aria-label="${esc(T('snap_grp_all', { n: b.xs.length, kind: kp[b.t.kind] }))}"${on === b.xs.length ? ' checked' : ''}${r.busy ? ' disabled' : ''}><span class="fbrm"><span class="fbrt">${esc(T('snap_grp', { n: b.xs.length, kind: kp[b.t.kind] }))}</span><span class="fbrs">${esc(b.t.what)}${on && on < b.xs.length ? ' · ' + esc(T('snap_grp_some', { on })) : ''}</span></span></summary>${b.xs.map(([s, i]) => rowOf(s, i)).join('')}</details>`;
        }).join('');
      };
      const groups = [
        [T('snap_rs_put'), steps.map((s, i) => [s, i]).filter(([s]) => s.change !== 'added' && s.how !== 'manual')],
        [T('snap_rs_added'), steps.map((s, i) => [s, i]).filter(([s]) => s.change === 'added')],
        [T('snap_rs_manual'), steps.map((s, i) => [s, i]).filter(([s]) => s.how === 'manual')],
      ].filter(([, list]) => list.length);
      const body = (r.err ? `<p class="lgerr">${esc(r.err)}</p>` : '') + (r.note ? `<p class="hint snapdep" role="status">${esc(r.note)}</p>` : '')
        + (r.plan == null && !r.err ? `<p class="muted">${T('snap_rs_loading')}</p>` : '')
        + (r.plan && !steps.length ? `<p class="muted">${T('snap_rs_none')}</p>` : '')
        + groups.map(([title, list], g) => section({ key: 'g' + g, title, body: bunched(list) })).join('');
      const n = steps.filter((s) => s.tick && s.how !== 'manual').length;
      const reason = r.busy ? T('snap_rs_loading') : !n ? T('snap_rs_why_none') : '';
      this._put(m, page({ help: 'snapshots#putting-one-back', cls: 'snapdlg', lead: T('snap_rs_lead'),
        title: !meta ? T('snap_rs_title_none') : meta.reason === 'named' && meta.name ? T('snap_rs_title_named', { name: esc(meta.name), when: esc(when) }) : T('snap_rs_title', { when: esc(when) }),
        back: btn({ kind: 'text', act: 'snap-back', text: T('snap_back'), icon: 'mdi:arrow-left' }), body,
        foot: dialogFoot({
          cancel: false,
          left: [btn({ kind: 'text', act: 'snap-yaml', text: T('snap_yaml'), icon: 'mdi:file-download-outline', data: { id: r.id } })],
          primary: { act: 'snap-go', text: P('snap_rs_go', n), disabled: !!reason }, reason,
        }),
      }));
    },
    _snapsChange(t) {
      if (t.tagName === 'SELECT' && t.dataset && t.dataset.grp && t.closest('.snapdlg')) { this._snapKeep(t.dataset.grp, +t.value); return true; }
      if (!t.classList || !t.classList.contains('snaptick') || !this._snr || !this._snr.plan) return false;
      // one tick for a bunch of rows alike
      if (t.classList.contains('snapgt')) {
        const also = [];
        t.dataset.is.split(',').forEach((i) => { const x = this._snr.plan[+i]; if (x && x.how !== 'manual') { x.tick = t.checked; also.push(...this._snapTickLinked(x, t.checked)); } });
        this._snapLinkedSaid(also, t.checked);
        this._snapDrawPlan();
        const g = [...this._$.page.querySelectorAll('.snapgt')].find((x) => x.dataset.is === t.dataset.is);
        if (g) g.focus();
        return true;
      }
      const s = this._snr.plan[+t.dataset.i];
      if (s) { s.tick = t.checked; this._snapLinkedSaid(this._snapTickLinked(s, t.checked), t.checked); }
      this._snapDrawPlan();
      const again = this._$.page.querySelector(`.snaptick[data-i="${t.dataset.i}"]`);
      if (again) again.focus();
      return true;
    },
    // (0.37.1, a review: R5) a step and what it needs go together: ticked, what it needs is ticked too; unticked, what
    // needs it is unticked too (it would be held: saved naming what isn't put back). → the steps changed with it
    _snapTickLinked(s, on) {
      const plan = this._snr.plan, out = [];
      const walk = (x) => {
        if (on) (x.needs || []).forEach((k) => { const p = plan.find((y) => y.key === k); if (p && p.how !== 'manual' && !p.tick) { p.tick = true; out.push(p); walk(p); } });
        else plan.forEach((d) => { if (d.tick && (d.needs || []).includes(x.key)) { d.tick = false; out.push(d); walk(d); } });
      };
      walk(s);
      return out;
    },
    _snapLinkedSaid(also, on) {
      const names = [...new Set(also.map((x) => this._snapStepText(x).name))];
      const list = names.slice(0, 4).join(', ') + (names.length > 4 ? T('and_more', { n: names.length - 4 }) : '');
      this._snr.note = !names.length ? '' : on ? T('snap_rs_dep_on', { list }) : T('snap_rs_dep_off', { list });
    },
    // (0.37.1) What a batch came to when not all of it was done: every item under not done, not known, skipped or
    // done, to read whole, to copy, and to look at again (a read: nothing is written). A toast named the first three
    // that failed and was gone in seconds. r: { title, lead, help, rows: [{ key, name, state, why, note }], check }
    // where check() reads what is there now and answers the rows as they stand.
    _resultOpen(r) {
      this._snres = Object.assign({ said: '', busy: false }, r);
      this._$.modal.hidden = false;
      this._resultDraw();
    },
    _resultDraw() {
      const r = this._snres, m = this._$.modal;
      if (!r) return;
      const of = (st) => r.rows.filter((x) => x.state === st);
      const sec = (st, title, lead, tone) => {
        const rows = of(st);
        if (!rows.length) return '';
        return section({ key: 'res-' + st, title: html`${title} ${raw(tag(String(rows.length), tone))}`,
          body: (lead ? `<p class="muted">${esc(lead)}</p>` : '') + rows.map((x) => row({ key: x.key, cls: 'resrow', title: html`${x.name}`, sub: html`${this._resultWhy(x, st)}` })).join('') });
      };
      m.innerHTML = dialog({ cls: 'resdlg', wide: true, icon: 'mdi:clipboard-list-outline', help: r.help, title: esc(r.title), lead: esc(r.lead),
        body: sec('not', T('res_not'), '', 'red') + sec('unknown', T('res_unknown'), T('res_unknown_lead'), 'amber') + sec('held', T('res_held'), T('res_held_lead'), 'amber') + sec('skipped', T('res_skipped'), T('res_skipped_lead'), 'neutral') + sec('done', T('res_done'), '', 'green')
          + `<p class="dval" role="status">${esc(r.said)}</p>`,
        foot: dialogFoot({ cancel: 'close', left: [btn({ kind: 'text', act: 'res-copy', icon: 'mdi:content-copy', text: T('res_copy') })].concat(r.check ? [btn({ kind: 'text', act: 'res-check', icon: 'mdi:refresh', text: T('res_check'), title: T('res_check_tip') })] : []) }) });
    },
    // a row's second line: what Home Assistant said, what it waits for, what to check
    _resultWhy(x, st) {
      return [x.why, (x.needs || []).length ? T('res_needs', { names: x.needs.join(', ') }) : '', x.note === 'label_template' ? T('res_note_tpl') : x.note === 'id_taken' ? T('res_note_id', { id: x.id, now: x.now }) : x.note === 'board_taken' ? T('res_note_board', { id: x.id }) : x.note === 'labels_held' ? T('res_note_labels', { id: x.id }) : x.note === 'entity_late' ? T('res_note_late', { id: x.id }) : '',
        x.checked && st === 'done' ? T('res_row_checked') : ''].filter(Boolean).join(' ');
    },
    _resultText() {
      const r = this._snres, words = { not: T('res_not'), unknown: T('res_unknown'), held: T('res_held'), skipped: T('res_skipped'), done: T('res_done') };
      return [r.title, r.lead].concat(['not', 'unknown', 'held', 'skipped', 'done'].flatMap((st) => {
        const rows = r.rows.filter((x) => x.state === st);
        return rows.length ? ['', `${words[st]} (${rows.length})`].concat(rows.map((x) => { const why = this._resultWhy(x, st); return `- ${x.name}${why ? ': ' + why : ''}`; })) : [];
      })).join('\n');
    },
    async _resultCopy() {
      const r = this._snres;
      if (!r) return;
      try { await navigator.clipboard.writeText(this._resultText()); r.said = T('res_copied'); } catch (e) { r.said = T('tx_copy_failed'); }
      if (this._snres === r) this._resultDraw();
    },
    // reads what is there now and sorts the rows again: what was not known is then known
    async _resultCheck() {
      const r = this._snres;
      if (!r || !r.check || r.busy) return;
      r.busy = true;
      const was = r.rows.filter((x) => x.state !== 'done').length;
      try {
        const rows = await r.check(r.rows);
        if (this._snres !== r) return;
        r.rows = rows;
        const left = rows.filter((x) => x.state !== 'done').length;
        r.said = left ? P('res_checked_left', left) + (was > left ? ' ' + P('res_checked_more', was - left) : '') : T('res_checked_all');
      } catch (e) { r.said = T('res_check_err', { e: errText(e) }); }
      r.busy = false;
      if (this._snres === r) this._resultDraw();
    },
    async _snapGo() {
      const r = this._snr;
      if (!r || !r.plan || r.busy) return;
      const steps = r.plan.filter((s) => s.tick && s.how !== 'manual');
      if (!steps.length) return;
      r.busy = true; r.err = '';
      this._snapDrawPlan();
      let res;
      try {
        // (0.38.0) carried out by the integration (putback.py): a snapshot of how things are now first, so a put-back
        // can be put back too; only the ticked steps, each as it was looked over (one changed since changes nothing,
        // and the plan as it is now comes back); each write over what the plan read; each config and helper read back
        res = await this._w.engine('functions_board/snapshot_apply', { snapshot_id: r.id, ticks: Object.fromEntries(steps.map((s) => [s.key, s.sig])) });
      } catch (e) {
        // (0.22.2: the page may have been left meanwhile)
        if (this._snr !== r) { this._toast(T('snap_rs_err', { e: this._engWhy(e) })); return; }
        r.busy = false; r.err = this._engWhy(e); this._snapDrawPlan(); return;
      }
      // (0.36.3, D37) changed since the review (edited elsewhere, an id used by another): nothing was changed, and the
      // plan as it is now is shown for another look
      if (res && Array.isArray(res.stale)) {
        if (this._snr !== r) return;
        r.plan = Array.isArray(res.steps) ? res.steps : r.plan;
        r.busy = false; r.note = ''; r.err = P('snap_rs_stale', res.stale.length, { list: res.stale.slice(0, 4).join(', ') });
        this._snapDrawPlan();
        return;
      }
      const rows = (res && res.rows) || [], notes = (res && res.notes) || [];
      this._store.changed('reg'); this._store.changed('cfg:');
      await this._regNow();
      // (0.36.6, D32; 0.37.0: a page) back to the list, read again, only if it's still this one showing
      if (this._snr === r) { this._snr = null; this._showPage({ page: 'snapshots', parts: [] }, { replace: true }); }
      this._renderList();
      const cur = this._data.ui.current;
      if (cur && this._data.functions.includes(cur)) this._open(cur, true);
      const of = (st) => rows.filter((x) => x.state === st), failed = rows.filter((x) => x.state === 'not' || x.state === 'unknown');
      // (0.36.3, D19/D04) what was skipped, and a template still quoting a label's old id, said too
      const tpl = notes.filter((n) => n.why === 'label_template').map((n) => n.name);
      const said = P('snap_rs_done', of('done').length) + (failed.length ? ' ' + P('snap_rs_failed', failed.length, { list: failed.map((f) => `${f.name} (${f.why})`).join('; ') }) : '')
        + (of('skipped').length ? ' ' + P('snap_rs_skipped', of('skipped').length) : '')
        + (tpl.length ? ' ' + P('snap_rs_tpl', tpl.length, { list: tpl.slice(0, 3).join(', ') }) : '');
      // (0.37.1) anything not done, not known or left: all of it in a dialog to read, copy and check again, where
      // the toast named three and was gone
      if (!failed.length && !of('skipped').length && !of('held').length && !notes.some((n) => ['id_taken', 'labels_held', 'board_taken', 'entity_late'].includes(n.why))) { this._toast(said); return; }
      const id = r.id, meta = (r.list || []).find((x) => x.id === id), when = !meta ? '' : !(meta.reason === 'named' && meta.name) ? this._snapWhen(meta.at) : `"${this._snapLabel(meta)}" (${this._snapWhen(meta.at)})`;
      this._resultOpen({ title: T('snap_res_title'), lead: T('snap_res_lead', { when }), help: 'snapshots#when-not-all-of-it-is-put-back', rows,
        check: async (now) => (await this._ws({ type: 'functions_board/snapshot_check', snapshot_id: id, rows: now })).rows });
    },
};
