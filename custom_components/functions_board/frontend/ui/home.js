import { HEALTH_TABS, P, T, ago, btn, cssColor, esc, homeOrder, homeTag, html, raw, tag } from '../lib/index.js';

/* The Home page.

       part: home: the Home page (0.37.0): what the board opens on. A card per function, the most pressing first
       (lib/home.js). It reads only what the board already holds: the registries, the states, Problems' counts and the
       layouts. A click on a card opens the function (data-fn, as a row of the list does). */
export const homePart = {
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
      return {
        label: lid, name: l.name || lid, icon: l.icon || 'mdi:puzzle-outline', color: l.color,
        what: [this._countText(mem.map((e) => e.entity_id)), devs ? P('n_devices', devs) : ''].filter(Boolean).join(' · '),
        probs: this._probCount(lid), checkBad: got ? got.failed + got.unsure + got.notrun : 0, checkRan: !!got, paused: !!(L && Array.isArray(L.paused)),
        ran: runs.length ? Math.max(...runs) : null, checks: this._checksOf(lid).length,
      };
    },
    _homeTagHtml(c) {
      const t = homeTag(c);
      if (t === 'problem') return tag(esc(P('home_probs', c.probs.e)), 'red');
      if (t === 'check') return tag(esc(P('home_check_bad', c.checkBad)), 'amber');
      if (t === 'paused') return tag(T('home_paused'), 'amber');
      return '';
    },
    // Worth a look: what Home health counted in its newest look this session (it makes a light one for Home when there
    // is none), each count a way into its section; the last Check every function; and both ways in. A number is shown
    // only once it has been worked out.
    _homeLook() {
      const sum = this._hhSummary(), run = this._hhRunLine(), stale = this._hhStale();
      const say = { conf: (n) => P('home_n_conf', n), logic: (n) => P('home_n_logic', n), tpl: (n) => P('home_n_tpl', n), gone: (n) => P('home_n_gone', n), orph: (n) => P('home_n_orph', n), cfg: (n) => P('home_n_cfg', n), runs: (n) => P('home_n_runs', n) };
      const some = sum ? HEALTH_TABS.filter((k) => sum.n[k] > 0) : [];
      const tags = some.map((k) => `<button class="hlk fbtag fbtag-${k === 'orph' ? 'blue' : 'amber'}" data-act="home-look" data-v="${k}">${esc(say[k](sum.n[k]))}</button>`).join('');
      const state = !sum ? `<span class="muted" role="status">${T('home_look_reading')}</span>`
        : some.length ? `<div class="hlks">${tags}</div>` : `<span class="muted">${sum.complete ? T('home_look_none') : T('home_look_none_part')}</span>`;
      const note = sum ? `<span class="muted hlnote">${esc(T('home_look_as_of', { t: ago(new Date(sum.at).toISOString()) }))}${sum.full ? '' : ' ' + T('home_look_light')}</span>` : '';
      const checks = this._data.functions.some((l) => this._checksOf(l).length);
      return `<section class="hlook" aria-labelledby="fbhomelook"><div class="hlt"><h2 id="fbhomelook">${T('home_look_title')}</h2>${state}${note}`
        + (run ? `<span class="muted${stale ? ' hhnew' : ''}">${run}</span>` : '') + '</div><div class="hla">'
        + (checks ? btn({ kind: 'secondary', act: 'home-run', icon: 'mdi:flask-outline', text: T('home_run') }) : '')
        + btn({ kind: 'primary', act: 'hh-open', icon: 'mdi:heart-pulse', text: T('home_open_health') }) + '</div></section>';
    },
    _renderHome() {
      const pg = this._$.page;
      if (!pg || !this._page || this._page.page !== 'home') return;
      const cards = homeOrder(this._data.functions.map((lid) => this._homeCard(lid)).filter(Boolean));
      const card = (c) => html`<button class="hcard" data-fn="${c.label}"><span class="hch"><ha-icon icon="${c.icon}" style="color:${raw(cssColor(c.color))}"></ha-icon><span class="hcn">${c.name}</span>${raw(this._homeTagHtml(c))}</span>`
        + html`<span class="hcw">${c.what || T('home_empty_fn')}</span><span class="hcf"><span>${c.ran == null ? T('home_never') : T('home_ran', { t: ago(new Date(c.ran).toISOString()) })}</span><span>${!c.checks ? T('home_no_checks') : c.checkRan && !c.checkBad ? P('home_checks_ok', c.checks) : P('home_checks', c.checks)}</span></span></button>`;
      // a look at the whole home for the card above, a moment after Home shows (once; kept ten minutes)
      if (!this._hhSummary()) this._clock.once('hh-prime', 3000, () => { if (this._page && this._page.page === 'home') this._hhPrime(); });
      this._put(pg, `<div class="pg home"><p class="pglead">${T('home_lead')}</p>` + this._homeLook()
        + `<section class="hsec" aria-labelledby="fbhomefns"><div class="hsh"><h2 id="fbhomefns">${T('functions')}</h2><span class="muted">${esc(P('home_fns_n', cards.length))}</span></div>`
        + `<div class="hcards">${cards.map(card).join('')}</div></section></div>`);
    },
};
