import { P, T, ago, cssColor, esc, homeOrder, homeTag, html, raw, tag } from '../lib/index.js';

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
      const L = this._data.layouts[lid];
      return {
        label: lid, name: l.name || lid, icon: l.icon || 'mdi:puzzle-outline', color: l.color,
        what: [this._countText(mem.map((e) => e.entity_id)), devs ? P('n_devices', devs) : ''].filter(Boolean).join(' · '),
        probs: this._probCount(lid), checkBad: 0, paused: !!(L && Array.isArray(L.paused)),
        ran: runs.length ? Math.max(...runs) : null, checks: this._checksOf(lid).length,
      };
    },
    _homeTagHtml(c) {
      const t = homeTag(c);
      if (t === 'problem') return tag(esc(P('home_probs', c.probs.e)), 'red');
      if (t === 'paused') return tag(T('home_paused'), 'amber');
      return '';
    },
    _renderHome() {
      const pg = this._$.page;
      if (!pg || !this._page || this._page.page !== 'home') return;
      const cards = homeOrder(this._data.functions.map((lid) => this._homeCard(lid)).filter(Boolean));
      const card = (c) => html`<button class="hcard" data-fn="${c.label}"><span class="hch"><ha-icon icon="${c.icon}" style="color:${raw(cssColor(c.color))}"></ha-icon><span class="hcn">${c.name}</span>${raw(this._homeTagHtml(c))}</span>`
        + html`<span class="hcw">${c.what || T('home_empty_fn')}</span><span class="hcf"><span>${c.ran == null ? T('home_never') : T('home_ran', { t: ago(new Date(c.ran).toISOString()) })}</span><span>${c.checks ? P('home_checks', c.checks) : T('home_no_checks')}</span></span></button>`;
      this._put(pg, `<div class="pg home"><p class="pglead">${T('home_lead')}</p>`
        + `<section class="hsec" aria-labelledby="fbhomefns"><div class="hsh"><h2 id="fbhomefns">${T('functions')}</h2><span class="muted">${esc(P('home_fns_n', cards.length))}</span></div>`
        + `<div class="hcards">${cards.map(card).join('')}</div></section></div>`);
    },
};
