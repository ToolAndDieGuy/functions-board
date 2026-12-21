import { ago, btn, cssColor, errText, esc, HEALTH_TABS, helpBtn, homeOff, homeOrder, homePaused, homeTag, html, looseItems, offWords, P, raw, row, T, tag } from '../lib/index.js';

/* The Home page.

       part: home: the Home page (0.37.0): what the board opens on. A card per function, the most pressing first
       (lib/home.js). It reads only what the board already holds: the registries, the states, Problems' counts and the
       layouts. A click on a card opens the function (data-fn, as a row of the list does). */
export const homePart = {
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'home-add': (el) => { this._homeAddMenu(el); },
          'home-add-to': (el) => this._homeAddTo(el.dataset.id, el.dataset.label),
          'home-loose-all': () => { this._homeLooseShow('all'); },
          'home-loose-open': () => { this._homeLooseShow('open'); },
          'home-sort': () => { this._openManager('detect'); },
        },
        pages: { home: { draw: () => this._renderHome(), title: () => ({ icon: 'mdi:home-outline', text: T('home_title') }) } },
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
      const L = this._data.layouts[lid], got = this._checksOf(lid).length ? this._hhRunOf(lid) : null;
      // its automations Home Assistant has a state for (one disabled in the registry has none, and isn't counted)
      const autos = homeOff(mem.map((e) => e.entity_id).filter((id) => id.startsWith('automation.') && this._hass.states[id]), (id) => this._onOff(id));
      return {
        label: lid, name: l.name || lid, icon: l.icon || 'mdi:puzzle-outline', color: l.color,
        what: [this._countText(mem.map((e) => e.entity_id)), devs ? P('n_devices', devs) : ''].filter(Boolean).join(' · '),
        probs: this._probCount(lid), checkBad: got ? got.failed + got.unsure + got.notrun : 0, checkRan: !!got, paused: homePaused(L && L.paused, (id) => this._onOff(id), L && L.holds), autos: autos.n, off: autos.off, na: autos.na,
        ran: runs.length ? Math.max(...runs) : null, checks: this._checksOf(lid).length,
      };
    },
    _homeTagHtml(c) {
      const t = homeTag(c);
      if (t === 'problem') return tag(esc(P('home_probs', c.probs.e)), 'red');
      if (t === 'check') return tag(esc(P('home_check_bad', c.checkBad)), 'amber');
      if (t === 'paused') return tag(T('home_paused'), 'amber');
      if (t === 'off') return tag(esc(offWords(c.off, c.autos, c.na)), 'neutral');
      return '';
    },
    // Worth a look: what Home health counted in its newest look this session (it makes a light one for Home when there
    // is none), each count a way into its section; the last Check every function; and both ways in. A number is shown
    // only once it has been worked out.
    _homeLook() {
      const sum = this._hhSummary(), run = this._hhRunLine(), stale = this._hhStale();
      const say = { conf: (n) => P('home_n_conf', n), logic: (n) => P('home_n_logic', n), tpl: (n) => P('home_n_tpl', n), gone: (n) => P('home_n_gone', n), orph: (n) => P('home_n_orph', n), cfg: (n) => P('home_n_cfg', n), runs: (n) => P('home_n_runs', n), park: (n) => P('home_n_park', n) };
      // before the traps are read (the light look), the templates not true in a while are counted by themselves
      const early = !!sum && sum.n.tpl == null && sum.n.truth > 0;
      const some = sum ? HEALTH_TABS.filter((k) => sum.n[k] > 0 || (k === 'tpl' && early)) : [];
      const tags = some.map((k) => `<button class="hlk fbtag fbtag-${k === 'orph' ? 'blue' : 'amber'}" data-act="home-look" data-v="${k}">${esc(k === 'tpl' && early ? P('home_n_true', sum.n.truth) : say[k](sum.n[k]))}</button>`).join('');
      const state = !sum ? `<span class="muted" role="status">${T('home_look_reading')}</span>`
        : some.length ? `<div class="hlks">${tags}</div>` : `<span class="muted">${sum.complete ? T('home_look_none') : T('home_look_none_part')}</span>`;
      const note = sum ? `<span class="muted hlnote">${esc(T('home_look_as_of', { t: ago(new Date(sum.at).toISOString()) }))}${sum.full ? '' : ' ' + T('home_look_light')}</span>` : '';
      const checks = this._data.functions.some((l) => this._checksOf(l).length);
      return `<section class="hlook" aria-labelledby="fbhomelook"><div class="hlt"><h2 id="fbhomelook">${T('home_look_title')}</h2>${state}${note}`
        + (run ? `<span class="muted${stale ? ' hhnew' : ''}">${run}</span>` : '') + '</div><div class="hla">'
        + (checks ? btn({ kind: 'secondary', act: 'home-run', icon: 'mdi:flask-outline', text: T('home_run') }) : '')
        + btn({ kind: 'primary', act: 'hh-open', icon: 'mdi:heart-pulse', text: T('home_open_health') }) + '</div></section>';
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
        const sub = [this._tagOf(x.id), this._looseLine(x), x.with.length ? P('loose_with', x.with.length) : ''].filter(Boolean).join(' · ');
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
        [{ text: T('undo'), fn: () => this._undo() }, { text: T('go_there'), fn: () => { this._open(label); } }]);
    },
    _homeLooseShow(k) { if (this._loose) { this._loose[k] = !this._loose[k]; this._pageRefresh(); } },
    _renderHome() {
      const pg = this._$.page;
      if (!pg || !this._page || this._page.page !== 'home') return;
      const cards = homeOrder(this._data.functions.map((lid) => this._homeCard(lid)).filter(Boolean));
      const card = (c) => html`<button class="hcard" data-fn="${c.label}"><span class="hch"><ha-icon icon="${c.icon}" style="color:${raw(cssColor(c.color))}"></ha-icon><span class="hcn">${c.name}</span>${raw(this._homeTagHtml(c))}</span>`
        + html`<span class="hcw">${c.what || T('home_empty_fn')}</span><span class="hcf"><span>${c.ran == null ? T('home_never') : T('home_ran', { t: ago(new Date(c.ran).toISOString()) })}</span><span>${!c.checks ? T('home_no_checks') : c.checkRan && !c.checkBad ? P('home_checks_ok', c.checks) : P('home_checks', c.checks)}</span></span></button>`;
      // a look at the whole home for the card above, a moment after Home shows (once; kept ten minutes)
      if (!this._hhSummary()) this._clock.once('hh-prime', 3000, () => { if (this._page && this._page.page === 'home') this._hhPrime(); });
      // what no function has yet, a moment after that (and again when what it was made from has changed)
      if (!this._loose || (!this._loose.busy && this._loose.key !== this._looseKey())) this._clock.once('loose-prime', this._loose ? 1500 : 3500, () => { if (this._page && this._page.page === 'home') this._loosePrime(); });
      this._put(pg, `<div class="pg home"><header class="hmhd"><p class="pglead">${T('home_lead')}</p>${helpBtn('home', T('help_this_page'))}</header>` + this._homeLook()
        + `<section class="hsec" aria-labelledby="fbhomefns"><div class="hsh"><h2 id="fbhomefns">${T('functions')}</h2><span class="muted">${esc(P('home_fns_n', cards.length))}</span></div>`
        // (b8) every function's card, on a phone too: the page scrolls, nothing is behind a button
        + `<div class="hcards">${cards.map(card).join('')}</div></section>`
        + this._homeLoose() + '</div>');
    },
};
