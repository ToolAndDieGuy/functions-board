// part: tune (ui/tune.js, which joins its files): what the past days show for a step, said under it and said again as its
// values are changed (0.39.0). The reading is lib/evidence.js; the history comes through the sandbox's reader.
import { esc, evEnts, evidenceOf, evSpec, fmtDiffDur, P, pathKey, T, tuneGet } from '../../lib/index.js';

// the days looked at, how long a reading is kept, and how many entities' history one Edit asks for at most
const EV_DAYS = 7, EV_KEEP = 10 * 60000, EV_MAX = 40;

export const tunePartEvidence = {
    // ---- evidence: the history the open steps go by, read once and kept a while. Nothing is asked without Home
    // Assistant's history, or for steps the past can't speak to
    _tuneEvAsk() {
      const S = this._tuneState(), c = S.cur;
      const ents = c && ((this._hass.config && this._hass.config.components) || []).includes('history')
        ? [...new Set(c.items.filter((t) => t.base && t.kind === 'logic').flatMap((t) => evEnts(this._tuneModel(t).rows)))].filter((k) => this._hass.states[k]).sort().slice(0, EV_MAX) : [];
      if (!ents.length) { S.ev = null; return; }
      const sig = ents.join(), now = Date.now();
      if (S.ev && S.ev.sig === sig && now - S.ev.at < EV_KEEP) return;
      // (what was read before stays shown for the entities it has, until the new reading is in)
      const ev = S.ev = { sig, at: now, from: now - EV_DAYS * 864e5, to: now, hist: null, was: S.ev && (S.ev.hist ? S.ev : S.ev.was) };
      this._ha.soft((async () => {
        const hist = await this._sbxHistOf([], ents).read(ev.from, ev.to);
        if (this._tuneState().ev !== ev) return;
        ev.hist = hist || {}; ev.was = null;
        this._tuneEvFill();
      })(), 'the history Edit holds a step against', null);
    },
    // a step as it is written now, held against it: in words, or '' when there is nothing to go on
    _tuneEvWords(node, sec) {
      const S = this._tuneState(), ev = S.ev && (S.ev.hist ? S.ev : S.ev.was), sp = ev && evSpec(node, sec);
      const e = sp && evidenceOf(node, sec, ev.hist[sp.ent], ev.from, ev.to);
      if (!e) return '';
      const dur = (ms) => fmtDiffDur(ms >= 36e5 ? Math.round(ms / 6e4) * 60 : Math.round(ms / 1000)), val = (n) => (sp.attr ? String(n) : this._fmtState(sp.ent, n));
      let main;
      if (e.as === 'condition') main = e.share >= 1 ? T('ev_true_always') : e.share <= 0 ? T('ev_true_never') : T('ev_true', { pct: Math.min(99, Math.max(1, Math.round(e.share * 100))) });
      else if (!e.all) main = T('ev_never');
      else if (!e.forMs) main = P('ev_happened', e.all);
      else main = P('ev_happened', e.all) + ' ' + (e.n ? P('ev_lasted', e.n, { for: dur(e.forMs), longest: dur(e.longest) }) : T('ev_lasted_none', { for: dur(e.forMs), longest: dur(e.longest) }));
      const range = !e.numeric || e.lo == null ? '' : ' ' + (e.lo === e.hi ? T('ev_flat', { name: this._boxName(sp.ent), lo: val(e.lo) }) : T('ev_range', { name: this._boxName(sp.ent), lo: val(e.lo), hi: val(e.hi) }));
      return P('ev_past', Math.max(1, Math.round(e.days))) + ' ' + main + range;
    },
    _tuneEvInner(words) { return words ? `<ha-icon icon="mdi:history" aria-hidden="true"></ha-icon><span>${esc(words)}</span>` : ''; },
    // its place under a step's line ('' for a step the past can't speak to, or with nothing read)
    _tuneEvHtml(t, r) {
      if (!this._tuneState().ev || !evSpec(r.node, r.sec)) return '';
      return `<span class="tev" data-ev="${esc(t.key + '|' + pathKey(r.path))}" data-sec="${esc(r.sec)}">${this._tuneEvInner(this._tuneEvWords(r.node, r.sec))}</span>`;
    },
    // said again where it stands, for the values as they are now (a value typed doesn't draw the panel again)
    _tuneEvFill() {
      if (!this._tuneState().ev || !this._$.drawer) return;
      this._$.drawer.querySelectorAll('.tune .tev[data-ev]').forEach((el) => {
        const s = el.dataset.ev, at = s.indexOf('|'), t = this._tuneItemOf(s.slice(0, at));
        if (!t) return;
        let node = null;
        try { node = tuneGet(t.draft, JSON.parse(s.slice(at + 1))); } catch (e) { node = null; }
        this._put(el, this._tuneEvInner(this._tuneEvWords(node, el.dataset.sec)));
      });
    },
};
