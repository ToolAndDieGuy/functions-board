import { P, T, ago, btn, dialog, dialogFoot, esc, parkedFlag, row, section } from '../lib/index.js';

export const parkedPart = {
    /* ======================================================================================================
       part: parked: (0.38.0) what a version switch parked, and the copies the integration kept of what it deleted.
       A piece a version doesn't have is parked by default: it gives up the function's label for the function's own
       parking label, and an automation is turned off. It is in no function then, so nothing that counts, pauses or
       saves a function's pieces knows of it; here is where it is seen: a section of the function's Problems and one
       of Home health, each piece with the versions that have it, Put it back and Delete. What the integration's
       engine deletes it keeps a copy of first (kept.py): Home health lists the copies, each to make again or to
       throw away. And the way out of hand-written YAML, which the board never edits: a copy kept, the person takes
       the piece out of their file, and it is made again from the copy in Home Assistant's own storage, the same
       automation as before.
       All of it is the integration's to do (switching.py); this part asks, through the write gateway, and shows.
       Owns _pk (PARTS): { at, parked, kept, room, flight, busy, ask, yaml: { id, fn, busy, err, done } }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._pk = { at: 0, parked: null, kept: null, room: null, flight: null, busy: null, ask: null, yaml: null }; },
        actions: {
          'park-back': (el) => this._parkedBack(el.dataset.of, el.dataset.id),
          'park-del': (el) => { this._pk.ask = 'pd|' + el.dataset.id; this._parkedRedraw(); },
          'park-del-go': (el) => this._parkedDelete(el.dataset.of, el.dataset.id),
          'park-no': () => { this._pk.ask = null; this._parkedRedraw(); },
          'kept-back': (el) => this._keptBack(el.dataset.id),
          'kept-save': (el) => this._keptSave(el.dataset.id),
          'kept-drop': (el) => { this._pk.ask = 'kd|' + el.dataset.id; this._parkedRedraw(); },
          'kept-drop-go': (el) => this._keptDrop(el.dataset.id),
          'yaml-move': (el) => this._yamlMove(el.dataset.id, el.dataset.of),
          'yaml-copy': () => this._yamlCopy(),
          'yaml-make': () => this._yamlMake(),
        },
      };
    },
    // what is parked (every function's) and what is kept, as the integration says; held a minute, and read again when
    // it says something changed
    _parkedRead(force) {
      const pk = this._pk;
      if (!force && pk.parked && Date.now() - pk.at < 60000) return Promise.resolve(pk);
      // (0.38.0rc13) one on its way was asked before the change this is read again for: asked once more after it
      if (pk.flight) return force ? (pk.again = pk.again || this._ha.quiet(pk.flight, 'whoever asked for that one hears how it went', null).then(() => { pk.again = null; return this._parkedRead(true); })) : pk.flight;
      pk.flight = (async () => {
        try {
          const [a, b] = await Promise.all([this._ws({ type: 'functions_board/parked' }), this._ws({ type: 'functions_board/kept' })]);
          Object.assign(pk, { at: Date.now(), parked: a.parked || [], kept: b.kept || [], room: b.room || null });
          if (a.parking) this._sync.parking = a.parking;
          return pk;
        } finally { pk.flight = null; }
      })();
      return pk.flight;
    },
    // ... a moment after a view that shows it opens, when it isn't known yet
    _parkedPrime() {
      if (this._pk.parked || this._pk.flight) return;
      this._ha.quiet(this._parkedRead().then(() => this._parkedRedraw()), 'without it the views that list what is parked say so, or leave the part out', null);
    },
    // for Home health's look: { parked, kept, room }, or null while it isn't read
    _parkedKnown() { const pk = this._pk; return pk.parked ? { parked: pk.parked, kept: pk.kept || [], room: pk.room } : null; },
    // what was read of it is old: read again when it is next shown
    _parkedStale() { this._pk.at = 0; },
    // the integration says something was parked, put back or kept somewhere else: read again, and the views follow
    _parkedHeard() {
      this._pk.at = 0;
      this._ha.quiet(this._parkedRead(true).then(() => this._parkedRedraw()), 'what is parked is read again when it is next shown', null);
    },
    // (0.38.1) whether a parked automation is on is its state now, not what it was when the list was read: turned on since,
    // it wasn't marked while the list stayed open (nothing else says so)
    _parkedFollow() {
      const turned = (this._pk.parked || []).filter((p) => p.entity_id.startsWith('automation.') && !!p.running !== this._isOn(p.entity_id));
      if (!turned.length) return;
      for (const p of turned) p.running = !p.running;
      this._parkedRedraw();
    },
    // the views that show what is parked or kept, drawn again where they are
    _parkedRedraw() {
      const st = this._dw.state;
      if (this._page && this._page.page === 'health') this._hhDraw();
      else if (st && st.mode === 'problems') this._openProblems(st.dismissed);
    },
    // ---- a parked piece, as a row: whose it is, which versions have it, and what to do with it
    _parkedRow(p, withFn) {
      const pk = this._pk, flag = parkedFlag(p), ask = pk.ask === 'pd|' + p.entity_id, busy = pk.busy === p.entity_id;
      const held = (p.versions || []).map((v) => this._verName(v)), data = { of: p.label, id: p.entity_id };   // (data-of: whose it is; data-fn on a button would open that function)
      const sub = ask ? T('park_del_ask') : [withFn ? T('park_for', { fn: this._fnName(p.label) }) : '',
        held.length ? T('park_in_versions', { list: held.slice(0, 3).join(', ') + (held.length > 3 ? T('and_more', { n: held.length - 3 }) : '') }) : T('park_no_version'),
        p.running ? T('park_running') : ''].filter(Boolean).join(' · ');
      const actions = ask ? [btn({ kind: 'danger', act: 'park-del-go', icon: 'mdi:delete-outline', text: T('park_del_yes'), data, disabled: busy }), btn({ kind: 'text', act: 'park-no', text: T('cancel') })]
        : [btn({ kind: 'text', act: 'park-back', icon: 'mdi:undo-variant', text: T('park_back'), data, disabled: busy, title: T('park_back_t') }),
          btn({ kind: 'text', act: 'park-del', icon: 'mdi:delete-outline', text: T('park_del'), data, disabled: busy, title: T('park_del_t') })];
      return row({ key: 'pk-' + p.entity_id, cls: 'pkrow' + (flag ? ' flag' : ''), lead: `<ha-icon icon="${flag ? 'mdi:alert' : 'mdi:parking'}"></ha-icon>`, title: `<b>${esc(p.name || p.entity_id)}</b>`, sub: esc(sub), actions });
    },
    // the function's Problems: its parked pieces (nothing parked: no section)
    _parkedProbHtml(label) {
      const list = (this._pk.parked || []).filter((p) => p.label === label);
      if (!list.length) return '';
      return `<div class="ppark" data-key="ppark"><div class="pqhead"><b><ha-icon icon="mdi:parking"></ha-icon>${T('park_head')}</b><span class="hhn">${list.length}</span></div><div class="vnote">${T('park_note')}</div>${list.map((p) => this._parkedRow(p, false)).join('')}</div>`;
    },
    // ---- a kept copy, as a row: what it is of, why it was kept, to make again or to throw away
    _keptRow(k) {
      const pk = this._pk, ask = pk.ask === 'kd|' + k.id, busy = pk.busy === k.id, data = { id: k.id };
      const cause = k.cause === 'version' ? T('kept_c_version') : k.cause === 'park' ? T('kept_c_park') : k.cause === 'yaml' ? T('kept_c_yaml') : k.cause === 'snapshot' ? T('kept_c_snapshot') : k.cause === 'item' ? T('kept_c_item') : k.cause === 'function' ? T('kept_c_function') : k.cause === 'version_delete' ? T('kept_c_version_delete') : T('kept_c_other');
      const sub = ask ? T('kept_drop_ask') : [k.label && this._labelMap.has(k.label) ? this._fnName(k.label) : '', cause, k.at ? ago(new Date(k.at).toISOString()) : '', k.by ? T('kept_by', { by: k.by }) : '', k.part ? T('kept_part') : ''].filter(Boolean).join(' · ');
      const actions = ask ? [btn({ kind: 'danger', act: 'kept-drop-go', icon: 'mdi:delete-outline', text: T('kept_drop_yes'), data, disabled: busy }), btn({ kind: 'text', act: 'park-no', text: T('cancel') })]
        // (a helper set up through a form can't be made again here: its settings are there to read instead)
        : [k.kind === 'entry' ? btn({ kind: 'text', act: 'kept-save', icon: 'mdi:download', text: T('kept_save'), data, disabled: busy, title: T('kept_save_t') }) : btn({ kind: 'text', act: 'kept-back', icon: 'mdi:restore', text: k.part ? T('kept_back_rest') : T('kept_back'), data, disabled: busy, title: T('kept_back_t') }),
          btn({ kind: 'text', act: 'kept-drop', icon: 'mdi:delete-outline', text: T('kept_drop'), data, disabled: busy })];
      return row({ key: 'kp-' + k.id, cls: 'pkrow', lead: '<ha-icon icon="mdi:content-save-outline"></ha-icon>', title: `<b>${esc(k.name || k.entity_id || k.key)}</b>`, sub: esc(sub), actions });
    },
    // Home health's section: every function's parked pieces, then the kept copies
    _parkedHealthSec(known) {
      const head = (text, n) => `${text} <span class="hhn">${n}</span>`;
      if (!known) return section({ key: 'park', title: head(T('hh_park_title'), 0), body: `<p class="muted hhnone" role="status">${T('hh_park_unread')}</p>` });
      const parked = known.parked.slice().sort((a, b) => String(this._fnName(a.label)).localeCompare(String(this._fnName(b.label))) || String(a.name).localeCompare(String(b.name)));
      const room = known.room, kept = known.kept.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
      const body = `<p class="vnote">${T('hh_park_note')}</p>`
        + (parked.length ? parked.map((p) => this._parkedRow(p, true)).join('') : `<p class="muted hhnone">${T('hh_park_none')}</p>`)
        + `<h5 class="kepth">${T('kept_title')} <span class="hhn">${kept.length}</span></h5><p class="vnote">${T('kept_note')}</p>`
        + (kept.length ? kept.map((k) => this._keptRow(k)).join('') : `<p class="muted hhnone">${T('kept_none')}</p>`)
        + (room && kept.length ? `<p class="muted keptroom">${esc(T('kept_room', { n: room.count, max: room.max_count, mb: (room.bytes / 1e6).toFixed(1), maxmb: Math.round(room.max_bytes / 1e6) }))}</p>` : '');
      return section({ key: 'park', title: head(T('hh_park_title'), parked.filter((p) => parkedFlag(p)).length), body });
    },
    // ---- what a person does with them: asked of the integration's engine, through the write gateway
    async _parkedDone(run, id) {
      const pk = this._pk;
      if (pk.busy) return;
      pk.busy = id;
      this._parkedRedraw();
      // (0.38.0rc24) what was done is said once the list is read again and the section can act: said before, its
      // Undo pressed while the list was still being read did nothing and said nothing (a slow Home Assistant)
      let say = null;
      try { say = await run(); } catch (e) { this._toast(T('park_failed', { e: this._engWhy(e) })); }
      // (the labels changed: the board hears the registry say so; what is parked and kept is read again here)
      await this._ha.quiet(this._parkedRead(true), 'what is parked is read again when it is next shown', null);
      pk.busy = null;
      pk.ask = null;
      this._parkedRedraw();
      if (typeof say === 'function') say();
    },
    _parkedBack(fn, id) {
      return this._parkedDone(async () => {
        await this._w.engine('functions_board/parked_back', { label: fn, entity_id: id, client: this._client() });
        const said = T('park_back_done', { name: this._nameOf(id), fn: this._fnName(fn) });
        return () => this._toast(said);
      }, id);
    },
    _parkedDelete(fn, id) {
      const name = this._nameOf(id);
      return this._parkedDone(async () => {
        const r = await this._w.engine('functions_board/parked_delete', { label: fn, entity_id: id, client: this._client() });
        return () => this._toast(T('park_del_done', { name }), r && r.kept ? [{ text: T('undo'), fn: () => this._keptBack(r.kept, name) }] : []);
      }, id);
    },
    _keptBack(kid, known) {
      const k = (this._pk.kept || []).find((x) => x.id === kid), name = (k && (k.name || k.entity_id)) || known || '';
      return this._parkedDone(async () => {
        const r = await this._w.engine('functions_board/kept_restore', { kept_id: kid, client: this._client() });
        const left = ((r && r.rows) || []).filter((x) => x.state && x.state !== 'done');
        // (0.38.0rc16) not all of it: each thing that wasn't done with why, and what it means, not a few names
        if (!(r && r.ok) && left.length) {
          this._resultOpen({ title: T('kept_res_title', { name }), lead: T('kept_res_lead'), help: 'home-health#parked-and-kept',
            rows: r.rows.map((x) => Object.assign({}, x, { name: x.key === 'state' ? T('kept_row_state') : x.kind === 'entity' ? T('kept_row_settings') : k && k.key === x.key ? T('kept_row_config') : x.name })) });
          return;
        }
        const theirs = ((r && r.notes) || []).filter((x) => x.why === 'kept_theirs').flatMap((x) => x.fields || []);
        const words = { name: T('kept_f_name'), icon: T('kept_f_icon'), area_id: T('kept_f_area'), categories: T('kept_f_category') };
        const said = !(r && r.ok) ? T('kept_back_part', { name, list: '' }) : (r.notes || []).some((x) => x.why === 'onoff_later') ? T('kept_back_later', { name }) : theirs.length ? T('kept_back_theirs', { name, list: theirs.map((f) => words[f] || f).join(', ') }) : T('kept_back_done', { name });
        return () => this._toast(said);
      }, kid);
    },
    // a kept copy's settings as a file (a helper set up through a form, to set it up again by hand)
    async _keptSave(kid) {
      let rec = null;
      try { rec = await this._ws({ type: 'functions_board/kept_get', kept_id: kid }); } catch (e) { this._toast(T('park_failed', { e: this._engWhy(e) })); return; }
      const it = rec.item || {}, a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ integration: it.domain, title: it.title, settings: Object.assign({}, it.data, it.options), entities: it.entities }, null, 2)], { type: 'application/json' }));
      a.download = `${String(it.title || it.domain || 'helper').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
    },
    _keptDrop(kid) {
      const k = (this._pk.kept || []).find((x) => x.id === kid), name = (k && (k.name || k.entity_id)) || '';
      return this._parkedDone(async () => {
        await this._ws({ type: 'functions_board/kept_drop', kept_id: kid, client: this._client() });
        return () => this._toast(T('kept_drop_done', { name }));
      }, kid);
    },
    // ---- out of hand-written YAML, into Home Assistant's own storage. The board never edits YAML: it keeps a copy,
    // the person takes the piece out of their file and reloads, and the integration makes it again from the copy
    // under the same id (so it is the same automation to Home Assistant, and to every version that has it)
    async _yamlMove(id, fn) {
      this._pk.yaml = { id, fn: fn || this._parkedFor(id) || (this._fnsOfKey(id)[0] || null), busy: false, err: '', done: false };
      this._yamlDraw();
      await this._ha.quiet(this._parkedRead(true), 'a copy kept before is found when it is read', null);
      if (this._pk.yaml && this._pk.yaml.id === id) this._yamlDraw();
    },
    _yamlCopyOf(id) { return (this._pk.kept || []).find((k) => k.cause === 'yaml' && k.entity_id === id) || null; },
    _yamlDraw() {
      const y = this._pk.yaml, m = this._$.modal;
      if (!y) return;
      const copy = this._yamlCopyOf(y.id), name = (copy && copy.name) || this._nameOf(y.id);
      const step = (n, text, action) => `<li class="ymstep" data-key="ym${n}"><span class="ymt">${text}</span>${action || ''}</li>`;
      m.hidden = false;
      this._put(m, dialog({
        cls: 'ymdlg', icon: 'mdi:file-move-outline', help: 'versions#a-piece-set-up-in-yaml', title: esc(T('ym_title', { name })), lead: T('ym_lead'),
        body: y.done ? `<p class="dtext" role="status">${esc(T('ym_done', { name }))}</p>` : '<ol class="ymsteps">'
          + step(1, copy ? esc(T('ym_step1_done', { t: copy.at ? ago(new Date(copy.at).toISOString()) : '' })) : T('ym_step1'), copy ? '' : btn({ kind: 'secondary', act: 'yaml-copy', icon: 'mdi:content-save-outline', text: T('ym_step1_go'), disabled: y.busy }))
          + step(2, T('ym_step2'), '')
          + step(3, T('ym_step3'), btn({ kind: 'secondary', act: 'yaml-make', icon: 'mdi:restore', text: T('ym_step3_go'), disabled: y.busy || !copy }))
          + `</ol><div class="aval hint" role="status">${esc(y.err || '')}</div>`,
        foot: dialogFoot({ cancel: 'close' }),
      }));
    },
    async _yamlStep(run) {
      const y = this._pk.yaml;
      if (!y || y.busy) return;
      y.busy = true; y.err = '';
      this._yamlDraw();
      try { await run(y); } catch (e) { y.err = this._engWhy(e); }
      y.busy = false;
      await this._ha.quiet(this._parkedRead(true), 'the copy is found when it is read', null);
      if (this._pk.yaml === y && !this._$.modal.hidden && this._$.modal.querySelector('.ymdlg')) this._yamlDraw();
    },
    _yamlCopy() { return this._yamlStep((y) => this._ws({ type: 'functions_board/yaml_copy', label: y.fn || undefined, entity_id: y.id, client: this._client() })); },
    _yamlMake() {
      return this._yamlStep(async (y) => {
        const copy = this._yamlCopyOf(y.id);
        if (!copy) return;
        const r = await this._w.engine('functions_board/kept_restore', { kept_id: copy.id, client: this._client() });
        if (r && r.ok) y.done = true;
        else y.err = T('kept_back_part', { name: copy.name || y.id, list: ((r && r.rows) || []).filter((x) => x.state && x.state !== 'done').map((x) => x.name || x.key).slice(0, 3).join(', ') });
      });
    },
};
