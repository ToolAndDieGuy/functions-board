import { analyze, buildUses, canon, cleanLayout, errText, esc, HELPER_DOMAINS, HELPER_PLATFORMS, impactOf, isNotFound, P, platformOf, sameIdentity, T } from '../lib/index.js';

export const removalPart = {
    /* ======================================================================================================
       part: removal: deleting: how each thing can be deleted, what else uses it (read through the home), an item or a function
       deleted, and that undone and done again.
       ====================================================================================================== */
    // how one item would be deleted, whether Undo can bring it back, and why not when it can't
    // fresh: read its registry entry whether or not the board's copy of the registry has it yet
    async _howDelete(id, fresh) {
      if (id.startsWith('device:')) return { id, name: this._mkNode(id, 'member').name, can: false, undo: false, why: T('devices_are_never_deleted_it') };
      const st = this._hass.states[id];
      const known = this._entMap.has(id) || fresh;
      let reg = null, unread = null;
      if (known) try { reg = await this._ws({ type: 'config/entity_registry/get', entity_id: id }, { optional: 'an entity set up in YAML has no registry entry; a failed read is said in the dialog' }); } catch (e) { if (!isNotFound(e)) unread = e; }
      const name = (st && st.attributes.friendly_name) || (reg && (reg.name || reg.original_name)) || id;
      const base = { id, name, reg, can: false, undo: false };
      // (0.38.1) deleted already, here or somewhere else, or not read: neither is "set up in YAML"
      if (unread) return Object.assign(base, { why: T('del_unread_reg', { e: errText(unread) }) });
      if (!reg && (known || !st)) return Object.assign(base, { gone: true, why: T('del_gone') });
      const dom = id.split('.')[0];
      if (['automation', 'script', 'scene'].includes(dom)) {
        const cid = reg && reg.unique_id;
        if (!cid) return Object.assign(base, { why: T('defined_in_yaml_without_an') });
        try {
          const cfg = await this._api('GET', `config/${dom}/config/${encodeURIComponent(cid)}`);
          return Object.assign(base, { can: true, undo: true, how: 'config', dom, cid, cfg, where: `${dom}s.yaml` });
        } catch (e) { return Object.assign(base, { why: T('defined_in_yaml_outside_s', { dom }) }); }
      }
      if (HELPER_DOMAINS.has(dom)) {
        const items = await this._ws({ type: dom + '/list' }, { optional: 'a helper domain not set up has no list of helpers', fallback: [] });
        const item = reg && (items || []).find((x) => x.id === reg.unique_id);
        if (item) return Object.assign(base, { can: true, undo: true, how: 'collection', dom, item, where: T('helpers_made_in_the_ui') });
        return Object.assign(base, { why: T('defined_in_yaml_configuration_yaml') });
      }
      if (reg && reg.config_entry_id && HELPER_PLATFORMS.has(reg.platform)) {
        const entries = await this._ws({ type: 'config_entries/get', domain: reg.platform }, { fallback: [] });
        const entry = (entries || []).find((x) => x.entry_id === reg.config_entry_id);
        const siblings = this._ents.filter((e) => e.config_entry_id === reg.config_entry_id).map((e) => e.entity_id);
        return Object.assign(base, { can: true, undo: false, how: 'entry', entryId: reg.config_entry_id, where: `${reg.platform} helper${entry ? ' "' + entry.title + '"' : ''}`, siblings, why: T('deleting_a_helper_set_up') });
      }
      return Object.assign(base, { why: T('not_an_automation_script_or') });
    },
    // (0.37.1, a third review: 01, 08) Who a delete plan is about (_howDelete's), whatever its entity id: a config by
    // its domain and id, a helper by its domain and id, a setup-flow helper by its entry
    _delIdent(p) {
      if (p.how === 'config') return { dom: p.dom, platform: (p.reg && p.reg.platform) || platformOf(p.dom), uid: String(p.cid) };
      if (p.how === 'collection') return { dom: p.dom, platform: (p.reg && p.reg.platform) || p.dom, uid: String(p.item.id) };
      if (p.how === 'entry') return { entry: p.entryId };
      return null;
    },
    // ... and what it is now, read now: found by who it is (never by what has its entity id), as _howDelete reads it,
    // and whether it is as `p` saw it (where it is, its config or settings, its registry settings). → { now, same, why }:
    // now null when it is gone. Throws when the registry couldn't be read (not known is never "gone")
    async _delNow(p) {
      const who = this._delIdent(p);
      if (!who) return { now: null, same: false, why: T('del_gone') };
      const list = await this._ws({ type: 'config/entity_registry/list' });
      const mine = who.entry ? (list || []).filter((e) => e.config_entry_id === who.entry) : sameIdentity(list, who.dom, who.platform, who.uid);
      const at = who.entry ? (mine.find((e) => e.entity_id === p.id) || mine[0]) : mine.length === 1 ? mine[0] : null;
      if (!who.entry && mine.length > 1) return { now: null, same: false, why: T('del_ambiguous') };
      if (!at) return { now: null, same: false, why: T('del_gone') };
      const now = await this._howDelete(at.entity_id, true);
      const sameWho = now.can && now.how === p.how && (p.how === 'config' ? String(now.cid) === who.uid : p.how === 'collection' ? String(now.item.id) === who.uid : now.entryId === who.entry);
      if (!sameWho) return { now: null, same: false, why: T('del_gone') };
      const regOf = (r) => { r = r || {}; return { name: r.name ?? null, icon: r.icon ?? null, area_id: r.area_id ?? null, labels: [...(r.labels || [])].sort(), categories: r.categories || {} }; };
      const body = (x) => (x.how === 'config' ? x.cfg : x.how === 'collection' ? Object.assign({}, x.item, { id: null }) : x.entryId);
      const why = now.id !== p.id ? T('del_renamed', { id: now.id }) : canon(body(now)) !== canon(body(p)) ? T('del_edited')
        : canon(regOf(now.reg)) !== canon(regOf(p.reg)) ? T('del_settings') : null;
      return { now, same: !why, why };
    },
    // what uses what across the home (0.25.0, lib/uses.js): every automation and script read and analysed, their targets
    // resolved, what derived helpers read, the Node-RED flows last read and, with o.dash, the dashboards; then the
    // engine's index. o.cfg(e): a config as a version tab holds it. o.live(): false once the asker has moved on (null
    // then). `looked` says what was looked through, for the words ("Nothing the board looked through …").
    // (0.36.4, B08) `looked.complete` is false when anything couldn't be read (an automation's config, the helpers' sources,
    // a dashboard) or was cut to a cap: nothing is then said to be unused
    async _usesRead(o = {}) {
      const live = () => !o.live || o.live();
      // (0.37.1, a third review: 16) an automation or script turned off in the registry has no state, but its stored
      // config still names what it would use once it is turned back on: read too, and one that can't be is counted
      // as not read (so nothing is said to be unused on a look that missed it)
      const dormant = o.cfg ? [] : (this._ents || []).filter((e) => /^(automation|script)\./.test(e.entity_id) && e.disabled_by && !this._hass.states[e.entity_id]);
      // (0.37.1b3) the live ones counted once, before the wait: counted again after it, one added or removed
      // meanwhile moved the line between live and dormant by one
      const liveIds = this._logicIds(), nLive = liveIds.length;
      const ids = liveIds.concat(dormant.map((e) => e.entity_id));
      const cfgs = await Promise.all(liveIds.map((e) => (o.cfg ? o.cfg(e) : this._liveConfig(e))).concat(dormant.map((e) => this._dormantConfig(e))));
      if (!live()) return null;
      const known = (x) => this._known(x);
      // (0.37.1b2) dormant: turned off in the registry; what it uses counts as used, but it is no source of problems
      const logic = ids.map((e, i) => ({ id: e, cfg: cfgs[i] || null, refs: cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known).refs : [], dormant: i >= nLive }));
      await this._reachPrep(logic.flatMap((x) => x.refs));
      if (!live()) return null;
      let sources = {}, helpersOk = false;
      // (0.37.1, N51) helpers the integration couldn't look into (its answer for them is "nothing found", which is
      // not "reads nothing"): counted, and the read isn't complete, so nothing is called unused or unshared on it
      const srcUnread = [];
      if (this._storeMode === 'shared') {
        // (0.36.6, D35) every helper's sources, 500 at a time (the command's limit), not only the first 500
        // (0.37.1b5) and what has a state but no registry entry (a template sensor set up in YAML without a unique id):
        // what it reads was left out, so a helper only it reads was said to be used by nothing
        const all = this._ents.filter((e) => HELPER_PLATFORMS.has(e.platform)).map((e) => e.entity_id)
          .concat(Object.keys(this._hass.states).filter((id) => !this._entMap.has(id) && !/^(automation|script|scene)\./.test(id)));
        helpersOk = true;
        for (let i = 0; i < all.length; i += 500) {
          const r = await this._ws({ type: 'functions_board/sources', entity_ids: all.slice(i, i + 500) }, { fallback: null });
          if (!live()) return null;
          // (an answer that isn't the shape asked for is no answer)
          if (!r || !r.sources || typeof r.sources !== 'object' || Array.isArray(r.sources)) { helpersOk = false; continue; }
          Object.assign(sources, r.sources);
          if (Array.isArray(r.unread)) srcUnread.push(...r.unread);
        }
      }
      const dashboards = o.dash ? await this._readDashboards() : [];
      if (!live()) return null;
      // (0.36.8, C05) with the board's Node-RED switched on, its flows are read now (a read is kept a minute), not
      // taken from whenever a function last opened
      const nrOn = this._data.ui.nodered === true;
      const nr = nrOn ? await this._nodered() : this._nrState(), groups = (nr && nr.groups) || [];
      if (!live()) return null;
      const uses = buildUses({
        logic, reached: (r) => this._reached(r), states: this._hass.states, known,
        isGroup: (id) => { const e = this._entMap.get(id); return !!(e && e.platform === 'group'); },
        sources, nodered: groups, dashboards,
      });
      const read = logic.filter((x) => x.cfg).length, dashMissed = (dashboards && dashboards.missed) || 0;
      // (0.36.6, D30) Node-RED's integration is set up, but its flows weren't read just now (the board's Node-RED is off,
      // it couldn't be reached, or only an older read is kept): what they use isn't known
      // (0.36.8, C05) and, with the switch on, the Node-RED app is there but its flows weren't read just now (a read that
      // failed, or only one kept from earlier), whether or not Node-RED's own integration is set up
      const nrFresh = !!(nr && !nr.err && !nr.need && Array.isArray(nr.groups));
      const nrCompanion = !!(this._hass.config && (this._hass.config.components || []).includes('nodered'));
      const nrMissed = !nrFresh && (nrCompanion || (nrOn && !!(nr && nr.slug)));
      const looked = { logic: ids.length, read, helpers: helpersOk, nodered: groups.length > 0, nrMissed, nrWhy: nrMissed ? (nrOn ? 'read' : 'off') : null, dashboards: o.dash ? dashboards.length : null, dashMissed, srcUnread: srcUnread.length };
      looked.complete = read === ids.length && (this._storeMode !== 'shared' || helpersOk) && !dashMissed && !nrMissed && !srcUnread.length;
      return { uses, logic, dashboards, sources, looked };
    },
    // (0.37.1, a third review: 16) the stored config of an automation or script turned off in the registry (no state,
    // so not read the usual way): by its config id; null when there is none to read (set up in YAML, or a failure)
    async _dormantConfig(e) {
      const dom = e.entity_id.split('.')[0];
      if (e.unique_id == null) return null;
      try { return await this._api('GET', `config/${dom}/config/${encodeURIComponent(e.unique_id)}`, undefined, { optional: 'one set up in YAML has no stored config; it is counted as not read' }); }
      catch (x) { return null; }
    },
    // (0.36.4, B08; 0.37.2 for Where used too, N51) what couldn't be read of a _usesRead's look, in words ('' when all was)
    _lookedMissed(looked) {
      return [looked.read < looked.logic ? P('hh_missed_logic', looked.logic - looked.read) : '', this._storeMode === 'shared' && !looked.helpers ? T('hh_missed_helpers') : '', looked.srcUnread ? P('hh_missed_src', looked.srcUnread) : '',
        looked.dashMissed ? P('hh_missed_dash', looked.dashMissed) : '', looked.nrMissed ? (looked.nrWhy === 'read' ? T('hh_missed_nr_read') : T('hh_missed_nr')) : ''].filter(Boolean).join(', ');
    },
    // every dashboard's config, read only (0.25.0; Replace reads them the same way): the default one and those listed.
    // One Home Assistant makes by itself has no config: left out
    async _readDashboards() {
      const list = await this._ws({ type: 'lovelace/dashboards/list' }, { optional: 'dashboards are only looked through; a list that can\'t be read is counted', fallback: null });
      const out = [];
      // (0.36.4, B08) one that couldn't be read is counted (out.missed), not taken as having nothing on it
      out.missed = Array.isArray(list) ? 0 : 1;
      for (const d of [{ url_path: null, title: T('rep_dash_default') }].concat(Array.isArray(list) ? list : [])) {
        let cfg = null;
        try { cfg = await this._ws({ type: 'lovelace/config', url_path: d.url_path }, { optional: 'a dashboard Home Assistant makes by itself has no config to read; any other failure is counted' }); }
        catch (e) { if (!(e && e.code === 'config_not_found')) out.missed++; }
        if (cfg && typeof cfg === 'object' && !cfg.strategy) out.push({ id: d.url_path || 'default', path: d.url_path || 'lovelace', title: d.title || d.url_path || T('rep_dash_default'), cfg });
      }
      return out;
    },
    // why a piece of a function deleted with its items stays (0.11.0): it's also in another function, something
    // outside this one uses it, or deleting it would delete something that isn't in this function (a helper set up
    // with others). It stays, and only leaves this function; null when it may go
    // plain: the reason alone, for a piece that stays anyway (restore rewriting what's also elsewhere)
    _sharedWhy(p, label, mine, imp, plain) {
      const ids = [p.id].concat(p.siblings || []), fset = new Set(this._data.functions.filter((l) => l !== label)), other = new Set();
      ids.forEach((id) => {
        const e = this._entMap.get(id);
        ((e && e.labels) || []).forEach((l) => { if (fset.has(l)) other.add(this._fnName(l)); });
      });
      const fns = [...other].join(', '), names = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? T('and_more', { n: list.length - 3 }) : '');
      if (other.size) return plain ? T('shared_also_in', { fns }) : T('stays_also_in', { fns });
      // (0.27.0) from the uses engine: what keeps it (automations and scripts, helpers reading it, groups and scenes,
      // Node-RED flows); a dashboard showing it only asks (impactOf's ask)
      const keep = (imp && imp.keep) || [];
      const users = names(keep.map((u) => this._impactWho(u)));
      if (keep.length) return plain ? T('shared_used_by', { names: users }) : T('stays_used_by', { names: users });
      // (0.36.4, B08) not everything could be read: what uses it isn't known, so it stays
      if (!imp || imp.incomplete) return plain ? null : T('stays_unread');
      if (plain) return null;
      const with_ = (p.siblings || []).filter((x) => x !== p.id && !mine.includes(x));
      if (with_.length) return T('stays_set_up_with', { names: names(with_.map((x) => this._nameOf(x))) });
      return null;
    },
    // (0.27.0) the functions an item is in
    // (0.38.0) the function a piece is parked for (its label, by the parking label the piece has), or null. A parked
    // piece gave up the function's label for the function's own parking label: in no function, on purpose
    _parkedFor(k) {
      const parking = this._sync.parking || {};
      const reg = k.startsWith('device:') ? this._devMap.get(k.slice(7)) : this._entMap.get(k);
      const lid = ((reg && reg.labels) || []).find((l) => parking[l]);
      return lid ? parking[lid] : null;
    },
    _fnsOfKey(k) {
      const fset = new Set(this._data.functions);
      const reg = k.startsWith('device:') ? this._devMap.get(k.slice(7)) : this._entMap.get(k);
      return ((reg && reg.labels) || []).filter((l) => fset.has(l));
    },
    // Impact Preview (0.27.0, lib/impact.js): who uses these, outside what goes with them, from the uses engine.
    // _impactRead once per dialog (dash: the dashboards too); _impactFor per item
    async _impactRead(dash = true) { return this._usesRead({ dash }); },
    // (0.36.4, B08) incomplete: not everything could be read, so "nothing uses it" isn't known
    _impactFor(read, ids, skip) { return Object.assign(impactOf(ids, read.uses, { skip, fnsOf: (k) => this._fnsOfKey(k) }), { incomplete: !(read.looked && read.looked.complete) }); },
    _impactWho(u) {
      if (u.kind === 'nodered') return T('node_red_named', { name: u.name });
      if (u.kind === 'dashboard') return T('imp_on_dash', { title: u.title });
      return this._nameOf(u.who);
    },
    // the list, by function: "In Garage: Garage: left open (automation), Open minutes (helper)"
    _impactHtml(imp, lead) {
      if (imp && imp.incomplete && !imp.total) return `<div class="dwarn impprev"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(T('imp_incomplete'))}</p></div></div>`;
      if (!imp || !imp.total) return '';
      const kind = (u) => (u.kind === 'logic' ? (u.who.startsWith('script.') ? T('imp_k_script') : T('imp_k_auto')) : u.kind === 'helper' ? T('imp_k_helper') : u.kind === 'group' ? T('imp_k_group') : u.kind === 'nodered' ? T('node_red') : T('imp_k_dash'));
      const groups = imp.byFn.map(([fn, us]) => `<li><b>${esc(fn ? T('cz_in_fn', { fn: this._fnName(fn) }) : T('imp_no_fn'))}</b>: ${us.map((u) => `${esc(u.kind === 'nodered' ? u.name : u.kind === 'dashboard' ? u.title : this._nameOf(u.who))} <span class="ik">(${esc(kind(u))})</span>`).join(', ')}</li>`).join('');
      return `<div class="dwarn impprev"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${lead}${imp.total > 1 ? ' ' + esc(P('imp_n_users', imp.total)) : ''}</p><ul class="implist">${groups}</ul></div></div>`;
    },
    // the function's own categories, and whether anything outside `ids` is filed under them
    async _fnCategories(label, ids) {
      const L = this._data.layouts[label] || {}, cats = L.categories || {}, out = [];
      const name = this._fnName(label).toLowerCase();
      for (const scope of ['automation', 'script', 'helpers']) {
        let cid = cats[scope];
        const list = await this._ws({ type: 'config/category_registry/list', scope }, { fallback: [] });
        const c = (list || []).find((x) => x.category_id === cid) || (list || []).find((x) => String(x.name).toLowerCase() === name);
        if (!c) continue;
        cid = c.category_id;
        const inIt = this._ents.filter((e) => (e.categories || {})[scope] === cid);
        const mine = inIt.filter((e) => (e.labels || []).includes(label) || ids.includes(e.entity_id));
        out.push({ scope, id: cid, name: c.name, icon: c.icon || null, members: inIt.map((e) => e.entity_id), free: inIt.length === mine.length });
      }
      return out;
    },
    // (0.38.0, step 2) a deleted item made again from the copy the integration kept when it deleted it (kept_restore):
    // its config or settings, its registry settings and labels, its value and whether it was on. map: the ids of labels
    // and categories made again by the same change set (a function deleted with its items: the label and its categories
    // may come back under new ids), sent along so the item gets them. What Redo compares with is what is there now, read
    // as soon as it is back. Some of its settings not put back: it is back all the same (Undo again changes nothing),
    // the message says which, and the copy stays kept (Home health lists it)
    async _undoDelete(items, map) {
      const todo = items.filter((p) => p.undo && !p.isBack), m = map || ((x) => x), left = [], partly = [];
      for (const p of todo) {
        const r = p.reg || {}, ids = {};
        (r.labels || []).concat(Object.values(r.categories || {})).forEach((x) => { const n = m(x); if (n && n !== x) ids[x] = n; });
        let res = null;
        try { res = await this._w.engine('functions_board/kept_restore', { kept_id: p.kept, ids }); } catch (e) { p.notBack = errText(e); left.push(p); continue; }
        if (!res || !res.entity_id) { p.notBack = T('del_not_back'); left.push(p); continue; }
        p.isBack = true;
        delete p.notBack;
        try {
          const now = await this._howDelete(res.entity_id, true);
          if (now.can) Object.assign(p, { id: now.id, name: now.name, reg: now.reg, cfg: now.cfg, item: now.item, cid: now.cid, siblings: now.siblings });
          else p.id = res.entity_id;
        } catch (e) { p.id = res.entity_id; }
        const not = (res.rows || []).filter((x) => x.state !== 'done');
        if (!res.ok && not.length) partly.push(p.name + ': ' + T('del_reg_not_back', { e: not.map((x) => x.why || x.code).filter(Boolean).join('; ') }));
      }
      if (left.length) throw Object.assign(new Error(T('del_undo_left', { list: left.map((p) => p.name + (p.notBack ? ': ' + p.notBack : '')).join('; ') })), { code: 'not_back' });
      // (made again with some of its settings refused: said with "Undone", by the step)
      return partly.join('; ');
    },
    // ... and its Redo: only what Undo put back, found by who it is, and only while it is as Undo left it (force: "Redo
    // anyway", which still deletes only that thing, wherever it is now). Anything not deleted is an error, saying why
    async _redoDelete(items, force) {
      const r = await this._deleteItems(items.filter((p) => p.isBack), { force });
      if (r.failed.length) throw Object.assign(new Error(T('del_redo_left', { list: r.failed.join('; ') })), { code: 'not_deleted' });
    },
    // ... and the check before either: Undo, what isn't back is still gone (by who it is) and nothing has its entity
    // id; Redo, what is back is as Undo left it
    async _delCheck(items, dir) {
      for (const p of items) {
        if (dir === 'undo' && p.undo && !p.isBack) {
          if ((await this._delNow(p)).now) return false;
          if (this._hass.states[p.id] && (await this._ws({ type: 'config/entity_registry/get', entity_id: p.id }, { optional: 'deleted: this is the step that deleted it', fallback: null }))) return false;
        }
        if (dir === 'redo' && p.isBack && !(await this._delNow(p)).same) return false;
      }
      return true;
    },
    // (0.37.1b6) items deleted by the item engine (_deleteItems), as one undo step of their own: Undo makes them again
    // from the copies the integration kept (0.38.0) and Redo deletes them again, each by who it is, checked first
    _itemsStep(done, label, text) {
      const def = {
        label, text,
        check: (dir) => this._delCheck(done, dir),
        undo: async () => { const said = await this._undoDelete(done); if (said && def.say) def.say(said); },
        redo: () => this._redoDelete(done, !!this._confirmStep),
      };
      this._history(this._rec().wrap(def));
    },
    async _runItemDelete(d) {
      const p = d.plan[0], label = d.label;
      const { done, failed } = await this._deleteItems(d.plan, { cause: 'item', label });
      if (!done.length) { this._toast(T('could_not_delete', { failed: failed.join('; ') })); return; }
      if (this._model && this._model.nodes.has(p.id)) this._select(null);
      // (0.37.1, a third review: 01, 11) Undo and Redo by who it is: Redo never deletes what has its entity id since
      // (it deleted another automation), and an Undo that put nothing back says so and stays
      this._itemsStep(done, label, T('delete', { name: p.name }));
      this._store.changed('cfg:');
      this._toast(T('deleted_2', { name: p.name }), p.undo ? [{ text: T('undo'), fn: this._undoLast() }] : []);
    },
    // (0.37.1b6, one undo path) one change set: the items (the item engine's own step: what it deletes is kept and put
    // back by the restore engine), the label taken off everything that has it, the categories with what is filed under
    // them, all through the Recorder. Undo makes the label and categories again (new ids, which the items put back and
    // the board's own data follow) and puts them back on what had them; each is checked first (a label of its name made
    // since, something new given it). Before, Undo was written here, re-labelling by hand with failures ignored, and Redo
    // deleted the label whatever had it since
    async _runFnDelete(d) {
      const label = d.label, lab = this._labelMap.get(label), name = lab ? lab.name : label;
      const layout = this._data.layouts[label] ? JSON.parse(JSON.stringify(this._data.layouts[label])) : null;
      const pos = this._data.functions.indexOf(label);
      const savedChecks = this._checksAll(label).map((c) => JSON.parse(JSON.stringify(c)));
      const rec = this._rec(), cur = () => rec.idOf(label);
      // (the step this makes, however it ends: Undo's own words are put on it)
      let items = [], kept = null;
      // 1. the items, when asked
      if (d.withItems && d.plan.length) {
        const r = await this._deleteItems(d.plan, { cause: 'function', label });
        items = r.done;
        if (r.failed.length) this._toast(T('some_items_could_not_be', { failed: r.failed.join('; ') }));
        // (0.37.2, a review: R5) whatever of them didn't come back keeps this step in Undo (Undo again puts back only
        // those), while the rest of Undo goes on and the function comes back. Before, the error was caught and the step
        // taken as undone: the next Undo acted on an unrelated change
        if (items.length) {
          rec.note({
            check: (dir) => this._delCheck(items, dir),
            undo: async () => { try { const said = await this._undoDelete(items, (x) => rec.idOf(x)); if (said && kept) kept.said = said; } catch (e) { throw Object.assign(e, { carryOn: true }); } },
            redo: () => this._redoDelete(items, !!this._confirmStep),
          });
        }
      }
      // 2. the label (Home Assistant takes it off every entity, device and area)
      // (0.36.11, J04) if that fails, the function stays as it is, but its items above are deleted all the same: that
      // much is an undo step of its own, and the message says what was and wasn't done
      // (0.37.2, R7) the items this step puts back itself have the label again after Undo: never "something new" to Redo
      const ours = async () => items.filter((p) => p.isBack).map((p) => p.id);
      try { await rec.registry('label', 'delete', { label_id: label }, { strip: true, ours }); } catch (e) {
        // (0.37.2, R6) no answer came, and whether the label went couldn't be read: its step is kept with the rest
        kept = this._keep(rec, { label, text: e && e.code === 'unknown_outcome' ? T('delete', { name }) : T('fn_del_items_step', { count: P('n_items', items.length), name }) });
        if (kept) this._store.changed('cfg:');
        this._toast(items.length ? T('fn_del_part', { count: P('n_items', items.length), name, e: errText(e) }) : T('could_not_delete_2', { message: errText(e) }), items.some((p) => p.undo) ? [{ text: T('undo'), fn: this._undoLast() }] : []);
        return;
      }
      // 3. the categories (Home Assistant un-files whatever is still in them)
      const catErrs = [];
      for (const c of d.dropCats ? d.cats : []) {
        try { await rec.registry('category', 'delete', { scope: c.scope, category_id: c.id }, { strip: true, ours }); } catch (e) { catErrs.push(`${c.name || c.id}: ${errText(e)}`); }
      }
      // (0.38.0) its parking label goes with it: what was parked for the function stays in Home Assistant as it is, in
      // no function (the dialog says so); Undo makes the label again and puts it back on them, with the function
      const park = Object.keys(this._sync.parking || {}).find((lid) => this._sync.parking[lid] === label && this._labelMap.has(lid));
      if (park) { try { await rec.registry('label', 'delete', { label_id: park }, { strip: true, ours: async () => [] }); } catch (e) { catErrs.push(`${(this._labelMap.get(park) || {}).name || park}: ${errText(e)}`); } }
      // 4. the board's own data: off now, back with Undo under the label's new id
      const off = () => { const id = cur(); this._takeOff(id); delete this._data.layouts[id]; this._setChecks(id, []); this._save(); };
      // (0.37.2, a recheck: F3) what is there already (kept by a Redo that found it changed on another board) stays
      const put = () => {
        const id = cur();
        if (layout && !this._data.layouts[id]) { const L = cleanLayout(layout); if (L.categories) L.categories = Object.fromEntries(Object.entries(L.categories).map(([sc, c]) => [sc, rec.idOf(c)])); this._data.layouts[id] = L; }
        if (savedChecks.length && !this._checksAll(id).length) this._setChecks(id, savedChecks);
        if (!this._data.functions.includes(id)) this._data.functions.splice(Math.max(0, pos), 0, id);
        this._data.ui.current = id;
        this._save();
      };
      // (0.37.2, a review: R4) the board's own data, as Undo put it back, is what Redo takes off: a check saved or the
      // layout changed since (on another board) and Redo asks, rather than delete it with the function
      let restored = null, boardBack = false;
      // (its view, and the marks of a label gone a moment, aren't the board's data changing)
      const ownNow = () => { const id = cur(), L = Object.assign({}, this._data.layouts[id] || {}); delete L.view; delete L.gone; delete L.goneFn; return canon({ checks: this._checksOf(id), layout: L }); };
      rec.note({ check: async (dir) => dir !== 'redo' || restored == null || ownNow() === restored, undo: async () => {}, redo: async () => {} });
      off();
      kept = this._keep(rec, {
        label: { get: cur }, text: T('delete', { name }),
        onUndo: async () => {
          // (0.37.2, a recheck: F1) put back once: Undo again after part of it stopped finishes the items, and what was
          // changed on another board meanwhile stays (it put the old checks over a newer one), for Redo to ask about
          if (!boardBack) { put(); restored = ownNow(); boardBack = true; }
          // (0.37.2, R3) a holder that is gone, or whose entity id another thing has now, is left alone and said
          const left = rec.unresolved.splice(0);
          if (left.length) this._toast(T('fn_undo_unresolved', { list: [...new Set(left.map((x) => x.who))].join(', ') }));
          await this._loadRegistries();
        },
        // (0.37.2, a recheck: F3) checked again here, after Home Assistant was changed: changed on another board while
        // Redo ran, the board's own data is kept (the function only leaves the list), said; Undo brings it back with it
        onRedo: async () => {
          if (restored != null && ownNow() !== restored) { this._takeOff(cur()); this._save(); if (kept) kept.said = T('fn_redo_kept', { name }); } else off();
          boardBack = false;
          await this._loadRegistries();
        },
      });
      await this._loadRegistries();
      this._renderList();
      // (0.37.0) deleted from a page (Home's column), the page stays; with no functions left there is no Home
      if (this._page && this._data.functions.length) { if (this._model && this._model.label === label) { this._model = null; this._clearWorld(); } this._pageSync(); }
      else if (this._data.ui.current) this._open(this._data.ui.current); else { this._leavePage(); this._model = null; this._clearWorld(); this._renderHeader(); this._setEmpty(); }
      this._toast([T('deleted', { name, extra: items.length ? T('and', { count: P('n_items', items.length) }) : '' }), catErrs.length ? T('fn_del_cats_left', { list: catErrs.join('; ') }) : '', d.snapSaid || ''].filter(Boolean).join(' '), [{ text: T('undo'), fn: this._undoLast() }]);
    },
};
