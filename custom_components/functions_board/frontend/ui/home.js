import { ago, btn, cardFigures, checkBad, checkWords, cssColor, dragPlace, errText, esc, healthLook, HEALTH_TABS, helpBtn, HOME_SORTS, homeCustom, homeCounts, homeFilter, homeGroups, HOME_FILTERS, homeOff, homeOrder, homeOrderDrop, homeOrderName, homeOrderSave, homeNeeds, homeView, homeViewSet, html, lead, looseItems, movedTo, offWords, ORDERS_MAX, P, raw, row, seg, T, tag, uid } from '../lib/index.js';

/* The Home page.

       part: home: the Home page (0.37.0): what the board opens on. A card per function, in the order the
       person chose (lib/home.js; 0.38.0). It reads only what the board already holds: the registries, the states, Problems' counts and the
       layouts. A click on a card opens the function (data-fn, as a row of the list does). */
export const homePart = {
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._loose = null; this._harr = null; this._homeAsked = false; },
        // (0.38.0) the order being arranged: its name as it's typed
        input: (t) => { if (!this._harr || !t.classList.contains('harrname')) return false; this._harr.name = t.value; return true; },
        actions: {
          // (0.39.0b6) a count pressed shows its functions
          'home-flt': (el) => { this._homeFlt = el.dataset.v; this._renderHome(); const on = this._$.page.querySelector('.hmet[aria-pressed="true"]'); if (on) on.focus({ preventScroll: true }); },
          'home-more': (el) => { this._homeMoreMenu(el); },
          // (0.39.0b6) cards or rows: kept as the person's own, for this width of screen
          'home-view': (el) => { const u = this._data.ui; u.homeView = homeViewSet(u, this._olKey(), el.dataset.v); this._save(); this._renderHome(); const on = this._$.page.querySelector('.hvsw [aria-checked="true"]'); if (on) on.focus({ preventScroll: true }); },
          'home-by': (el) => { this._homeSortMenu(el); },
          'home-by-set': (el) => { this._closeMenu(); return this._homeSortSet(el.dataset.v); },
          'home-arr': (el) => { this._closeMenu(); this._homeArrange(el.dataset.v || null); },
          'home-arr-del': (el) => { this._closeMenu(); return this._homeOrderDelete(el.dataset.v); },
          'home-arr-save': () => this._homeArrSave(),
          'home-arr-x': () => { this._homeArrEnd(); },
          'home-mv': (el) => { this._homeMoveMenu(el); },
          'home-mv-to': (el) => { this._closeMenu(); this._homeMove(el.dataset.fnl, el.dataset.v); },
          'home-add': (el) => { this._homeAddMenu(el); },
          'home-add-to': (el) => this._homeAddTo(el.dataset.id, el.dataset.label),
          'home-loose-all': () => { this._homeLooseShow('all'); },
          'home-loose-open': () => { this._homeLooseShow('open'); },
          'home-sort': () => { this._openManager('detect'); },
        },
        pages: { home: { draw: () => this._renderHome(), title: () => ({ icon: 'mdi:home-outline', text: T('home_title') }), left: () => { this._homeAsked = false; } } },
      };
    },
    // what a function's card says, from what's held
    _homeCard(lid) {
      const l = this._labelMap.get(lid);
      if (!l) return null;
      const mem = this._ents.filter((e) => (e.labels || []).includes(lid));
      const devs = this._devs.filter((d) => (d.labels || []).includes(lid)).length;
      const runs = mem.filter((e) => /^(automation|script)\./.test(e.entity_id))
        .map((e) => { const st = this._hass.states[e.entity_id]; return st && st.attributes ? Date.parse(st.attributes.last_triggered || '') : NaN; })
        .filter((t) => isFinite(t));
      const ck = this._checkStand(lid), runBad = this._hhFailed(mem.map((e) => e.entity_id));
      // its automations Home Assistant has a state for (one disabled in the registry has none, and isn't counted)
      const autos = homeOff(mem.map((e) => e.entity_id).filter((id) => id.startsWith('automation.') && this._hass.states[id]), (id) => this._onOff(id));
      return {
        label: lid, name: l.name || lid, icon: l.icon || 'mdi:puzzle-outline', color: l.color,
        what: [this._countText(mem.map((e) => e.entity_id)), devs ? P('n_devices', devs) : ''].filter(Boolean).join(' · '),
        probs: this._probCount(lid), runBad: runBad.length, badRun: runBad[0] || null, checks: ck.n, checkOk: ck.ok, checkFailed: ck.failed, checkUnsure: ck.unsure, paused: this._pauseOf(lid).paused, autos: autos.n, off: autos.off, na: autos.na,
        ran: runs.length ? Math.max(...runs) : null,
        size: mem.length + devs, changed: (this._sync.changed || {})[lid] || null, areas: this._areasOf(lid).map((a) => this._areaMap.get(a).name),
      };
    },
    // (0.38.0) the functions in the order this person chose, for Home and the left column beside it
    _homeCards() {
      const v = this._sync.home, own = homeCustom(v);
      return homeOrder(this._data.functions.map((lid) => this._homeCard(lid)).filter(Boolean), v.sort, own && own.order);
    },
    _fnOrder() {
      const v = this._sync.home, own = homeCustom(v);
      // (by name or in an order of their own nothing else of a card is needed: the column is drawn often)
      const cards = own || v.sort === 'name' ? this._data.functions.filter((l) => this._labelMap.has(l)).map((l) => ({ label: l, name: this._fnName(l) })) : null;
      return (cards ? homeOrder(cards, v.sort, own && own.order) : this._homeCards()).map((c) => c.label);
    },
    _homeSorts() {
      const say = { name: T('home_by_name'), prob: T('home_by_prob'), area: T('home_by_area'), size: T('home_by_size'), ran: T('home_by_ran'), changed: T('home_by_changed') };
      // (without the integration nothing keeps when a function changed)
      return HOME_SORTS.filter((k) => k !== 'changed' || this._sync.changed).map((k) => [k, say[k]]);
    },
    // The menu: the six orders, the person's own, and Custom order… under them
    _homeSortMenu(el) {
      if (this._menuEl && this._menuAnchor === el) { this._closeMenu(); return; }
      const v = this._sync.home, own = homeCustom(v), full = v.orders.length >= ORDERS_MAX;
      const items = this._homeSorts().map(([k, text]) => ({ act: 'home-by-set', data: { v: k }, text, checked: v.sort === k }));
      if (v.orders.length) items.push({ sep: true });
      v.orders.forEach((o) => items.push({ act: 'home-by-set', data: { v: o.id }, text: o.name, checked: v.sort === o.id }));
      items.push({ sep: true });
      if (own) {
        items.push({ act: 'home-arr', data: { v: own.id }, icon: 'mdi:pencil-outline', text: T('home_arr_edit', { name: own.name }) });
        items.push({ act: 'home-arr-del', data: { v: own.id }, icon: 'mdi:delete-outline', text: T('home_arr_del', { name: own.name }) });
      }
      items.push({ act: 'home-arr', icon: 'mdi:drag-vertical', text: full ? T('home_arr_full', { n: ORDERS_MAX }) : v.orders.length ? T('home_arr_another') : T('home_arr_new'), disabled: full });
      this._menu(el, items, T('home_by_title'));
    },
    // a choice shows at once and is kept behind it; one that couldn't be kept stays for this visit, and says so
    async _homeSortSet(k) {
      const kept = this._sync.homeChange((v) => Object.assign({}, v, { sort: HOME_SORTS.includes(k) || v.orders.some((o) => o.id === k) ? k : v.sort }), { now: true });
      this._renderList();
      try { await kept; } catch (e) { this._toast(T('home_by_unsaved', { message: errText(e) })); return; }
      this._renderList();
    },
    // Custom order…: every function with a grip, from the order showing now (id: an order of theirs being changed)
    _homeArrange(id) {
      const v = this._sync.home, own = id && v.orders.find((o) => o.id === id);
      this._harr = { id: own ? own.id : null, name: own ? own.name : homeOrderName(v), order: this._homeCards().map((c) => c.label), said: '' };
      this._pageRefresh();
      this._$.page.scrollTop = 0;
      const g = this._$.page.querySelector('.tgrip');
      if (g) g.focus({ preventScroll: true });
    },
    _homeArrEnd() {
      this._harr = null;
      this._renderList();
      const b = this._$.page.querySelector('[data-act="home-by"]');
      if (b) b.focus();
    },
    async _homeArrSave() {
      const a = this._harr;
      if (!a) return;
      const id = a.id || 'o' + uid().replace(/[^a-z0-9]/g, '').slice(0, 16);
      let kept;
      try { kept = await this._sync.homeChange((v) => homeOrderSave(v, { id, name: a.name.trim(), order: a.order })); } catch (e) { this._toast(T('could_not_save', { message: errText(e) })); return; }
      // (ten already, some of them made on another device since)
      if (!kept) { this._toast(T('home_arr_full', { n: ORDERS_MAX })); return; }
      if (this._harr === a) this._homeArrEnd(); else this._renderList();
    },
    async _homeOrderDelete(id) {
      const gone = this._sync.home.orders.find((o) => o.id === id);
      if (!gone) return;
      const keep = async (change) => { try { await this._sync.homeChange(change); } catch (e) { this._toast(T('could_not_save', { message: errText(e) })); return false; } this._renderList(); return true; };
      if (!await keep((v) => homeOrderDrop(v, id))) return;
      this._toast(T('home_arr_deleted', { name: gone.name }), [{ text: T('undo'), fn: () => keep((v) => homeOrderSave(v, gone)) }]);
    },
    // one function to another place: by the menu on its grip, or the arrow keys on it (how: first | back | on | last)
    _homeMove(label, how) {
      const o = this._harr && this._harr.order, i = o ? o.indexOf(label) : -1;
      if (i < 0) return;
      const to = Math.max(0, Math.min(o.length - 1, how === 'first' ? 0 : how === 'last' ? o.length - 1 : i + (how === 'back' ? -1 : 1)));
      if (to !== i) this._homePlaced(label, movedTo(o, label, o[to], to > i));
    },
    _homePlaced(label, order) {
      const a = this._harr;
      a.order = order;
      a.said = T('home_mv_said', { name: this._fnName(label), i: order.indexOf(label) + 1, n: order.length });
      this._pageRefresh();
      const g = [...this._$.page.querySelectorAll('.harr .tgrip')].find((x) => x.dataset.fnl === label);
      if (g) { g.focus({ preventScroll: true }); g.scrollIntoView({ block: 'nearest' }); }
    },
    _homeMoveMenu(el) {
      const o = this._harr ? this._harr.order : [], l = el.dataset.fnl, i = o.indexOf(l), it = (v, icon, text, off) => ({ act: 'home-mv-to', data: { fnl: l, v }, icon, text, disabled: off });
      this._menu(el, [it('first', 'mdi:arrow-collapse-up', T('home_mv_first'), i <= 0), it('back', 'mdi:arrow-up', T('home_mv_back'), i <= 0),
        it('on', 'mdi:arrow-down', T('home_mv_on'), i >= o.length - 1), it('last', 'mdi:arrow-collapse-down', T('home_mv_last'), i >= o.length - 1)], this._fnName(l));
    },
    _homeArrOn() {
      const pg = this._$.page, all = () => [...pg.querySelectorAll('.harr')];
      pg.querySelectorAll('.harr .tgrip').forEach((g) => {
        if (g._fbDrag) return;
        g._fbDrag = true;
        g.addEventListener('pointerdown', (e) => dragPlace(e, g, {
          host: g.closest('.harr'), all, near: 24, pane: pg, frame: (fn) => this._clock.frame(null, fn),
          // (more than one to a row: before or after is left or right)
          across: () => { const [a, b] = all().map((x) => x.getBoundingClientRect().top), beside = a === b; pg.querySelector('.harrs').classList.toggle('one', !beside); return beside; },
          drop: (over, after) => { if (this._harr) this._homePlaced(g.dataset.fnl, movedTo(this._harr.order, g.dataset.fnl, over.dataset.key, after)); },
        }));
        g.addEventListener('keydown', (e) => {
          const how = { ArrowUp: 'back', ArrowLeft: 'back', ArrowDown: 'on', ArrowRight: 'on', Home: 'first', End: 'last' }[e.key];
          if (!how) return;
          e.preventDefault(); e.stopPropagation();
          this._homeMove(g.dataset.fnl, how);
        });
      });
    },
    // arranging: the functions alone, each its name and a grip, under a bar that stays in sight
    _homeArrHtml() {
      const a = this._harr;
      // (one made or deleted meanwhile)
      a.order = homeOrder(this._data.functions.filter((l) => this._labelMap.has(l)).map((l) => ({ label: l, name: this._fnName(l) })), null, a.order).map((c) => c.label);
      const one = (l) => { const x = this._labelMap.get(l); return html`<div class="hcard harr" data-key="${l}"><ha-icon icon="${x.icon || 'mdi:puzzle-outline'}" style="color:${raw(cssColor(x.color))}"></ha-icon><span class="hcn">${x.name || l}</span>`
        + html`<button type="button" class="tgrip" data-act="home-mv" data-fnl="${l}" aria-haspopup="menu" aria-label="${T('home_mv_a', { name: x.name || l })}" title="${T('home_mv_t')}"><ha-icon icon="mdi:drag-vertical"></ha-icon></button></div>`; };
      return `<div class="pg home"><section class="hsec" aria-labelledby="fbhomearr"><div class="harrbar"><div class="harrt"><h2 id="fbhomearr">${T('home_arr_title')}</h2><p class="muted">${T('home_arr_lead')}</p></div>`
        + `<div class="harrf"><label class="fbfld"><span class="fbl">${T('name')}</span><input class="harrname" maxlength="40" value="${esc(a.name)}"></label><span class="harrb">${btn({ kind: 'text', act: 'home-arr-x', text: T('cancel') })}${btn({ kind: 'primary', act: 'home-arr-save', text: T('save') })}</span></div>`
        + `<span class="srt" role="status">${esc(a.said)}</span></div><div class="hcards harrs">${a.order.map(one).join('')}</div></section></div>`;
    },
    // what a function is, beside its name: a state, not a fault (what is wrong is a line of its own: _homeNeedHtml)
    _homeTagHtml(c) { return c.paused ? tag(T('home_paused'), 'neutral') : c.off || c.na ? tag(esc(offWords(c.off, c.autos, c.na)), 'neutral') : ''; },
    // (0.39.0b10) why it needs a look, the most pressing of it, as the way there: that check, that automation's runs, its Problems.
    // It was a tag, and what it was about had to be found
    // when: when it ran, at the end of that line in a phone's rows, where there is room for it
    _homeNeedHtml(c, when) {
      const x = homeNeeds(c)[0];
      if (!x) return '';
      const [words, icon, at] = x.k === 'check' ? [checkBad(c), c.checkFailed ? 'mdi:close-circle' : 'mdi:help-circle-outline', { panel: 'checks', item: this._checkFirstBad(c.label) }]
        : x.k === 'run' ? [P('home_run_bad', x.n), 'mdi:alert-circle', { panel: 'history', key: c.badRun }]
          : [x.k === 'problem' ? P('home_probs', x.n) : P('home_worth', x.n), x.k === 'problem' ? 'mdi:alert-circle' : 'mdi:alert-outline', { panel: 'problems' }];
      return html`<button class="hneed t-${x.tone}" data-act="go" data-label="${c.label}" data-panel="${at.panel}" data-key="${at.key || ''}" data-item="${at.item || ''}" aria-label="${T('home_need_a', { name: c.name, what: words })}"><ha-icon icon="${icon}" aria-hidden="true"></ha-icon><span>${words}</span><ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon><small aria-hidden="true">${when}</small></button>`;
    },
    // the places people go from Home, a function's Edit, its saved checks and its History: buttons under its card, or behind its ⋮ in
    // a phone's rows
    _homeLinks() { return [{ panel: 'edit', icon: 'mdi:tune-variant', text: T('tune_btn') }, { panel: 'checks', icon: 'mdi:flask-outline', text: T('checks') }, { panel: 'history', icon: 'mdi:timeline-clock-outline', text: T('lens_history') }]; },
    _homeMoreMenu(el) { const label = el.dataset.label; this._menu(el, this._homeLinks().map(({ panel, icon, text }) => ({ act: 'go', data: { label, panel }, icon, text })), this._fnName(label)); },
    // Across the home (0.39.0b10; Worth a look, a card with an amber edge, before that): what Home health counted in its newest look
    // this session (it makes a light one for Home when there is none), in a line. It says it is of the whole home, as the counts at
    // the head are of functions; each count leads into its section. A number is shown only once it has been worked out. What the
    // saved checks came to is on each function; here it is said only that they want running again
    _homeLook() {
      const sum = this._hhSummary(), stale = this._hhStale();
      const say = { conf: (n) => P('home_n_conf', n), logic: (n) => P('home_n_logic', n), tpl: (n) => P('home_n_tpl', n), gone: (n) => P('home_n_gone', n), orph: (n) => P('home_n_orph', n), cfg: (n) => P('home_n_cfg', n), runs: (n) => P('home_n_runs', n), park: (n) => P('home_n_park', n) };
      // before the traps are read (the light look), the templates not true in a while are counted by themselves
      const early = !!sum && sum.n.tpl == null && sum.n.truth > 0;
      // (0.39.0b8) what the page counts, less what is no fault and only a text editor can end (healthLook)
      const some = sum ? HEALTH_TABS.filter((k) => healthLook(sum.n, k) > 0 || (k === 'tpl' && early)) : [];
      // (a phone's line is one way in, as a whole: its counts are words)
      const count = (k) => { const w = esc(k === 'tpl' && early ? P('home_n_true', sum.n.truth) : say[k](healthLook(sum.n, k))), cls = `hlk${k === 'orph' ? '' : ' t-amber'}`; return this._compact ? `<span class="${cls}">${w}</span>` : `<button class="${cls}" data-act="home-look" data-v="${k}">${w}</button>`; };
      // (0.39.0b9) a section that couldn't be read is said, whatever the others found: it isn't one with nothing in it
      const part = !!sum && Object.keys(sum.missed).length > 0;
      const bits = !sum ? [T('home_look_reading')] : (some.length ? some.map(count) : [part ? T('home_look_none_part') : T('home_look_none')]).concat(part && some.length ? [`<span class="hlpart">${T('home_look_part')}</span>`] : [], esc(T('home_look_as_of', { t: ago(new Date(sum.at).toISOString()) })) + (sum.full ? '' : T('home_look_light')));
      const checks = this._data.functions.some((l) => this._checksOf(l).length), again = stale ? `<p class="hlnew">${T('home_look_stale')}</p>` : '';
      return `<section class="hlook" aria-labelledby="fbhomelook"><div class="hlt"><h2 id="fbhomelook">${T('home_look_title')}</h2><p class="hlw" role="status">${bits.join('<span aria-hidden="true"> · </span>')}</p>${again}</div>`
        + (this._compact ? `<button class="hlgo" data-act="hh-open" aria-label="${T('home_open_health')}"><ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon></button>`
          : `<div class="hla">${checks ? btn({ kind: 'text', act: 'home-run', icon: 'mdi:flask-outline', text: T('home_run') }) : ''}${btn({ kind: 'secondary', act: 'hh-open', icon: 'mdi:heart-pulse', text: T('home_open_health') })}</div>`) + '</section>';
    },
    // Not in any function yet (lib/loose.js): the automations and scripts no function has, each with the function it's
    // wired to, if any, and a way into any function. Read a moment after Home shows, from the import's own scan of what
    // Home Assistant holds now; kept until what it was made from changes (which automations and scripts there are, whose
    // they are, a config saved) or ten minutes pass. Owns _loose (PARTS): { key, at, list, busy, all, open }.
    _looseKey() { return this._logicIds().map((id) => id + ':' + this._fnsOfKey(id).join('+') + (this._parkedFor(id) ? ':p' : '')).sort().join('|') + '#' + (this._cfgGen || 0); },
    _loosePrime() {
      const L = this._loose, key = this._looseKey();
      if (L && (L.busy || (L.list && L.key === key && Date.now() - L.at < 600000))) return;
      const job = this._loose = { key, at: Date.now(), list: L ? L.list : null, busy: true, all: !!(L && L.all), open: !!(L && L.open) };
      this._ha.quiet(this._looseRead(job), 'Home lists what could be read; with nothing read it leaves the part out', null);
    },
    async _looseRead(job) {
      try {
        const { ids, roles } = await this._scanRoles((e) => this._ha.quiet(this._liveConfig(e), 'a config that can\'t be read is an automation listed with no wiring known', null));
        const devOf = (k) => (k.startsWith('device:') ? k.slice(7) : (this._entMap.get(k) || {}).device_id || null);
        const sorted = ids.slice().sort((a, b) => String(this._nameOf(a)).localeCompare(String(this._nameOf(b))));
        job.list = looseItems(sorted, roles, (k) => this._fnsOfKey(k), devOf, (k) => !!this._parkedFor(k));
        // (0.37.0rc3) the list is of what there was when the look began (job.key, from _loosePrime): an automation made
        // while it was being read changes the key, and Home looks again. Taking the key from now, as this did, called a
        // list that lacked it up to date for ten minutes
        job.at = Date.now();
      } finally {
        job.busy = false;
        if (this._loose === job) this._pageRefresh();
      }
    },
    // what ties an item to a function, in words: which piece, and how
    _looseLine(x) {
      const t = x.suggest;
      if (!t) return T('loose_none');
      const fn = this._fnName(t.fn), via = t.via.startsWith('device:') ? ((this._devMap.get(t.via.slice(7)) || {}).name_by_user || (this._devMap.get(t.via.slice(7)) || {}).name || T('device')) : this._nameOf(t.via);
      const line = t.how === 'starts' ? T('loose_starts', { via, fn }) : t.how === 'runs' ? T('loose_runs', { via, fn }) : t.how === 'changes' ? T('loose_changes', { via, fn })
        : t.how === 'checks' ? T('loose_checks', { via, fn }) : t.how === 'ran' ? T('loose_ran', { via, fn }) : t.how === 'switched' ? T('loose_switched', { via, fn })
          : T('loose_device', { via, fn, by: this._nameOf(t.by) });
      return line + (x.ties.length > 1 ? ' ' + T('loose_also', { list: x.ties.slice(1).map((o) => this._fnName(o.fn)).join(', ') }) : '');
    },
    _homeLoose() {
      const L = this._loose;
      const head = (n, extra) => `<div class="hsh"><h2 id="fbhomeloose">${T('loose_title')}</h2>${n ? `<span class="muted">${esc(P('loose_n', n))}</span>` : ''}</div>${extra || ''}`;
      if (!L || !L.list) return L && L.busy ? `<section class="hsec hloose" aria-labelledby="fbhomeloose">${head(0, `<p class="muted" role="status">${T('loose_reading')}</p>`)}</section>` : '';
      // (one given a function since, or gone, leaves at once: the list is read again a moment later)
      const list = L.list.filter((x) => this._hass.states[x.id] && !this._fnsOfKey(x.id).length);
      if (!list.length) return '';
      const sort = btn({ kind: 'secondary', act: 'home-sort', icon: 'mdi:import', text: T('loose_sort'), title: T('loose_sort_t') });
      // a narrow board: one row that opens the list
      if (this._compact && !L.open) {
        return `<section class="hsec hloose" aria-labelledby="fbhomeloose">${head(list.length)}<div class="hlfoot">${btn({ kind: 'secondary', act: 'home-loose-open', text: T('loose_show') })}${sort}</div></section>`;
      }
      const MAX = 10, shown = L.all ? list : list.slice(0, MAX);
      const rows = shown.map((x) => {
        const can = this._canLabel(x.id), why = can ? '' : T('no_unique_id_add_id_2'), st = this._hass.states[x.id];
        const more = [x.with.length ? P('loose_with', x.with.length) : '', can ? '' : T('loose_no_id')].filter(Boolean), line = this._looseLine(x);
        const sub = [this._tagOf(x.id), more.length ? line.replace(/\.$/, '') : line, ...more].filter(Boolean).join(' · ');
        const acts = [];
        if (x.suggest) acts.push(btn({ kind: 'secondary', act: 'home-add-to', text: T('loose_add_fn', { fn: this._fnName(x.suggest.fn) }), data: { id: x.id, label: x.suggest.fn }, disabled: !can, title: why }));
        acts.push(btn({ kind: 'text', act: 'home-add', text: T('loose_add'), data: { id: x.id }, disabled: !can, title: why }));
        return row({ key: x.id, lead: html`<ha-icon icon="${(st && st.attributes.icon) || (x.id.startsWith('script.') ? 'mdi:script-text-outline' : 'mdi:robot-outline')}"></ha-icon>`, title: esc(this._nameOf(x.id)), sub: esc(sub), actions: acts });
      }).join('');
      const more = list.length > MAX ? btn({ kind: 'text', act: 'home-loose-all', text: L.all ? T('loose_fewer') : T('loose_all', { n: list.length }) }) : '';
      return `<section class="hsec hloose" aria-labelledby="fbhomeloose">${head(list.length, `<p class="muted hllead">${T('loose_lead')}</p>`)}<div class="hlrows">${rows}</div><div class="hlfoot">${more}${sort}</div></section>`;
    },
    // Add to… on a row: any function
    _homeAddMenu(el) {
      const id = el.dataset.id;
      this._menu(el, this._data.functions.map((l) => ({ act: 'home-add-to', data: { id, label: l }, icon: (this._labelMap.get(l) || {}).icon || 'mdi:puzzle-outline', text: this._fnName(l) })), T('add_to_2'));
    },
    // the function's label on it and on the helpers and scenes only it uses (its category by the manager's rule): one step
    async _homeAddTo(id, label) {
      this._closeMenu();
      const L = this._loose, it = L && L.list && L.list.find((x) => x.id === id);
      const ids = [id].concat(it ? it.with.filter((w) => this._canLabel(w) && !this._fnsOfKey(w).length) : []);
      let r;
      try { r = await this._labelMany(ids, label, true); } catch (e) { this._toast(T('could_not_add', { message: errText(e) })); return; }
      if (!r.done.includes(id)) { this._toast(T('could_not_add_2', { why: (r.skipped[0] || {}).why })); return; }
      // (its row goes by itself: the list leaves out what a function has, and has it back if this is undone)
      await this._ha.quiet(this._loadRegistries(), 'the registries after a label; the registry event it set off reads them again', null);
      this._renderList();
      const extra = r.done.length - 1;
      this._toast(extra > 0 ? T('loose_added_with', { name: this._nameOf(id), fn: this._fnName(label), n: P('loose_with_n', extra) }) : T('added_to_2', { nameOf: this._nameOf(id), fnName: this._fnName(label) }),
        [{ text: T('undo'), fn: this._undoLast() }, { text: T('go_there'), fn: () => { this._open(label); } }]);
    },
    _homeLooseShow(k) { if (this._loose) { this._loose[k] = !this._loose[k]; this._pageRefresh(); } },
    _renderHome() {
      const pg = this._$.page;
      if (!pg || !this._page || this._page.page !== 'home') return;
      // (an order made on another device since this page was opened)
      if (!this._homeAsked) { this._homeAsked = true; const was = JSON.stringify(this._sync.home); this._ha.quiet(this._sync.homeRead().then((v) => { if (JSON.stringify(v) !== was) this._renderList(); }), 'the order read at the start stands', null); }
      if (this._harr) { this._put(pg, this._homeArrHtml()); this._homeArrOn(); return; }
      // (0.39.0b6) the counts at the head: each a filter of the cards, by the rule that counted it (lib/home.js). A view of
      // the order only: the order itself, and what arranges it, has every function
      const every = this._homeCards(), counts = homeCounts(every), flt = HOME_FILTERS.includes(this._homeFlt) ? this._homeFlt : 'all';
      const cards = homeFilter(every, flt), v = this._sync.home, own = homeCustom(v), by = own ? own.name : (this._homeSorts().find(([k]) => k === v.sort) || this._homeSorts()[0])[1];
      const MET = { all: ['mdi:view-grid-outline', T('home_m_all')], review: ['mdi:alert-circle-outline', T('home_m_review')], paused: ['mdi:pause-circle-outline', T('home_m_paused')] };
      // (amber where there is something to look at: a count of none is a number like the others)
      const mets = `<div class="hmets" role="group" aria-label="${T('home_m_a')}">${HOME_FILTERS.map((k) => `<button class="hmet${counts[k] ? ' has' : ''}" data-act="home-flt" data-v="${k}" aria-pressed="${k === flt}"${k === 'review' ? ` title="${T('home_m_review_t')}"` : ''}><ha-icon icon="${MET[k][0]}" aria-hidden="true"></ha-icon><span>${MET[k][1]}</span><strong>${counts[k]}</strong></button>`).join('')}</div>`;
      // ... as cards, or as rows one to a line: the same card either way, laid out by the class on its list
      const view = homeView(this._data && this._data.ui, this._olKey()), vopt = (k, icon, text, tip) => [k, `<ha-icon icon="${icon}" aria-hidden="true"></ha-icon><span>${text}</span>`, tip];
      const vsw = seg({ act: 'home-view', value: view, label: T('home_view_a'), cls: 'hvsw', options: [vopt('cards', 'mdi:view-grid-outline', T('home_cards'), T('home_cards_t')), vopt('rows', 'mdi:view-list-outline', T('home_rows'), T('home_rows_t'))] });
      // (0.39.0b10: on a phone's row the three places are behind its ⋮; there was no way to them there)
      const links = (c) => (this._compact && view === 'rows' ? btn({ kind: 'icon', act: 'home-more', icon: 'mdi:dots-vertical', cls: 'hmore', data: { label: c.label }, label: T('home_more_a', { name: c.name }) }).replace('<button ', '<button aria-haspopup="menu" ')
        : html`<div class="hlinks" role="group" aria-label="${c.name}">` + this._homeLinks().map(({ panel, icon, text }) => html`<button data-act="go" data-label="${c.label}" data-panel="${panel}" aria-label="${T('home_go_a', { what: text, name: c.name })}" title="${T('home_go_a', { what: text, name: c.name })}"><ha-icon icon="${icon}" aria-hidden="true"></ha-icon><span>${text}</span></button>`).join('') + '</div>');
      // (0.39.0b7) what a card has room for and a row hasn't: its two weeks across, and its figures. The chart says the first three
      // in words for whoever can't see them, so the figures themselves are for the eye, and the checks are said beside them
      const FIG = { runs: [T('hc_runs'), T('hc_runs_t')], failed: [T('hc_failed'), T('hc_failed_t')], stopped: [T('hc_stopped'), T('hc_stopped_t')], checks: [T('checks'), T('hc_checks_t')] };
      const many = (x) => x.toLocaleString(this._hass.language || undefined, x > 9999 ? { notation: 'compact', maximumFractionDigits: 1 } : {});
      // (0.39.0b10: one with nothing recorded says so in a line. An empty chart over three dashes looked like something still coming)
      const figs = (c) => {
        const got = view === 'rows' ? null : this._actCard(c.label), a = got && got.a;
        if (!got || !(c.autos + (c.na || 0)) || (got.wait && c.ran == null)) return '';
        if (!got.wait && !(got.days && a.ran + a.failed + a.stopped)) return got.days && c.ran != null ? `<span class="hstat"><span class="hstn">${P('hc_quiet', got.days)}</span></span>` : '';
        return `<span class="hstat">${got.wait ? '<span class="actsp wide"></span>' : this._actSpark(c.label, 14, 280, 36, got.days)}<span class="hstw" aria-hidden="true"><span>${T('hc_a_day')}</span><span>${got.wait ? '' : P('hc_days', got.days)}</span></span>`
          + `<span class="hfigs" aria-hidden="true">${cardFigures(c, got).map((f) => `<span class="hfig${f.bad ? ' bad' : f.warn ? ' warn' : ''}" data-k="${f.k}" title="${esc(FIG[f.k][1] + (f.trend ? '. ' + (f.trend === 'up' ? T('hc_up') : T('hc_down')) : ''))}"><b>${f.v == null ? '–' : many(f.v) + (f.more ? '+' : '') + (f.of ? '/' + many(f.of) : '')}${f.trend ? `<ha-icon class="at-${f.trend}" icon="${f.trend === 'up' ? 'mdi:trending-up' : 'mdi:trending-down'}"></ha-icon>` : ''}</b><span>${FIG[f.k][0]}</span></span>`).join('')}</span>`
          + `<span class="srt">${checkWords(c)}</span></span>`;
      };
      // the last word on a card: what it is in order by, when nothing else on it says so, or its saved checks when it has any (said
      // among its figures, and in the line of why it needs a look)
      const last = (c, need, fig) => (v.sort === 'changed' ? (c.changed ? T('home_changed', { t: ago(new Date(c.changed).toISOString()) }) : '') : v.sort === 'prob' && c.probs && c.probs.w > (c.probs.cw || 0) && need !== 'look' ? P('home_worth', c.probs.w - (c.probs.cw || 0))
        : fig.includes('hfigs') || need === 'check' ? '' : checkWords(c));
      const card = (c) => {
        const fig = figs(c), need = (homeNeeds(c)[0] || {}).k, when = c.ran == null ? T('home_never') : T('home_ran', { t: ago(new Date(c.ran).toISOString()) });
        return html`<div class="hcardw${need ? ' need' : ''}" data-key="w|${c.label}"><button class="hcard" data-fn="${c.label}"><span class="hch"><ha-icon icon="${c.icon}" style="color:${raw(cssColor(c.color))}"></ha-icon><span class="hcn">${c.name}</span>${raw(this._homeTagHtml(c))}</span>`
          + html`<span class="hcw">${[(v.sort === 'area' ? c.areas.slice(1) : c.areas).join(', '), c.what || T('home_empty_fn')].filter(Boolean).join(' · ')}</span>${raw(fig)}<span class="hcf"><span>${when}</span>${raw(fig ? '' : this._actSpark(c.label))}<span>${last(c, need, fig)}</span></span></button>` + this._homeNeedHtml(c, when) + links(c) + '</div>';
      };
      // (0.39.0) what each function did in the past two weeks, read once the page shows
      this._actPrime(() => { if (this._page && this._page.page === 'home') this._pageRefresh(); });
      // a look at the whole home for the card above and whose last run failed, a moment after Home shows; and (0.39.0b9) again when it is
      // due, while Home shows
      const due = this._hhSumDue(), look = () => { if (this._page && this._page.page === 'home') this._hhPrime(); };
      if (due) this._clock.after('hh-again', due, look); else this._clock.once('hh-prime', 3000, look);
      // what no function has yet, a moment after that (and again when what it was made from has changed)
      if (!this._loose || (!this._loose.busy && this._loose.key !== this._looseKey())) this._clock.once('loose-prime', this._loose ? 1500 : 3500, () => { if (this._page && this._page.page === 'home') this._loosePrime(); });
      this._put(pg, `<div class="pg home"><header class="hmhd"><div><h2 class="hmt">${T('home_h')}</h2>${this._compact ? '' : lead(T('home_lead'), { cls: 'pglead' })}</div>${helpBtn('home', T('help_this_page'))}</header>${every.length ? mets : ''}` + this._homeLook()
        + `<section class="hsec" aria-labelledby="fbhomefns"><div class="hsh"><h2 id="fbhomefns">${T('functions')}</h2><span class="muted hfn" role="status">${esc(flt === 'all' ? P('home_fns_n', cards.length) : T('home_fns_of', { n: cards.length, total: every.length }))}</span>${every.length ? vsw : ''}${btn({ kind: 'secondary', act: 'home-by', icon: 'mdi:sort', text: T('home_by', { by }), title: T('home_by_title') }).replace('<button ', '<button aria-haspopup="menu" ')}</div>`
        + (!cards.length && flt !== 'all' ? `<div class="hnone">${T('home_m_none')} ${btn({ act: 'home-flt', data: { v: 'all' }, kind: 'text', text: T('home_m_showall') })}</div>` : '')
        // (b8) every function's card, on a phone too: the page scrolls, nothing is behind a button
        + homeGroups(cards, own ? null : v.sort).map((g) => (g.area === undefined ? '' : `<div class="hgrp" data-key="g|${esc(g.area || '')}"><h3>${esc(g.area || T('home_no_area'))}</h3>${g.area ? '' : `<span class="muted">${T('home_no_area_how')}</span>`}</div>`)
          + `<div class="hcards${view === 'rows' ? ' hrows' : ''}" data-key="c|${esc(g.area || '')}">${g.cards.map(card).join('')}</div>`).join('') + '</section>'
        + this._homeLoose() + '</div>');
    },
};
