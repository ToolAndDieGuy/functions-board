// part: tune (ui/tune.js, which joins its files): what the past days show for a step, said under it and said again as its
// values are changed (0.39.0). The reading is lib/evidence.js; the history comes through the sandbox's reader.
import { canon, dayKey, dayText, esc, evEnts, evidenceOf, evSpec, fmtDiffDur, P, pathKey, stopsBy, T, timeText, tuneGet } from '../../lib/index.js';

// a condition at the top of an automation's own list: its place there (what a trace's "condition/1" names), or -1
const topCond = (t, path, sec) => (sec === 'condition' && t.dom === 'automation' && (path[0] === 'conditions' || path[0] === 'condition') && (path.length === 1 || (path.length === 2 && typeof path[1] === 'number')) ? (path.length === 1 ? 0 : path[1]) : -1);

// the days looked at, how long a reading is kept, and how many entities' history one Edit asks for at most
const EV_DAYS = 7, EV_KEEP = 10 * 60000, EV_MAX = 40;

export const tunePartEvidence = {
    // ---- evidence: the history the open steps go by, and each open automation's stops by a condition (the integration's
    // own record), read once and kept a while. No history is asked for without Home Assistant's history, or for steps the
    // past can't speak to
    _tuneEvAsk() {
      const S = this._tuneState(), c = S.cur, logic = c ? c.items.filter((t) => t.base && t.kind === 'logic') : [];
      const ents = ((this._hass.config && this._hass.config.components) || []).includes('history')
        ? [...new Set(logic.flatMap((t) => evEnts(this._tuneModel(t).rows)))].filter((k) => this._hass.states[k]).sort().slice(0, EV_MAX) : [];
      const autos = logic.filter((t) => t.dom === 'automation' && !t.bp).map((t) => t.key).sort();
      if (!ents.length && !autos.length) { S.ev = null; return; }
      const sig = ents.join() + '|' + autos.join(), now = Date.now();
      if (S.ev && S.ev.sig === sig && now - S.ev.at < EV_KEEP) return;
      // (what was read before stays shown for the entities it has, until the new reading is in)
      const ev = S.ev = { sig, at: now, from: now - EV_DAYS * 864e5, to: now, hist: null, was: S.ev && (S.ev.hist ? S.ev : S.ev.was) };
      this._ha.soft((async () => {
        const [hist, act] = await Promise.all([ents.length ? this._sbxHistOf([], ents).read(ev.from, ev.to) : {},
          autos.length ? this._ws({ type: 'functions_board/activity', ids: autos }, { optional: 'without it no condition says how often it stopped its automation', fallback: null }) : null]);
        if (this._tuneState().ev !== ev) return;
        ev.hist = hist || {}; ev.act = act || {}; ev.was = null;
        this._tuneEvFill();
      })(), 'the history Edit holds a step against', null);
    },
    // how often a condition stopped its automation, by the integration's record: { n, days, since: (ms) when only those from then on
    // are kept, least: there were more than anybody saw } or null. It is said of the
    // condition as it is saved, where it is saved: changed or moved in what isn't saved yet, the count isn't its own
    _tuneEvStops(t, path, node, sec, ev) {
      const i = topCond(t, path, sec), act = ev.act || {};
      if (i < 0 || canon(tuneGet(t.base, path)) !== canon(node)) return null;
      const s = stopsBy((act.stops || {})[t.key], ev.from, (act.edited || {})[t.key], (act.stops_cut || {})[t.key]), n = s.by[i] || 0;
      const least = Object.entries((act.days || {})[t.key] || {}).some(([day, r]) => r[4] && day >= dayKey(s.from, { tz: this._hass.config && this._hass.config.time_zone }));
      return n ? { n, days: Math.max(1, Math.round((ev.to - s.from) / 864e5)), since: s.cut ? s.from : null, least } : null;
    },
    // a step as it is written now, held against it: in words, or '' when there is nothing to go on
    _tuneEvWords(t, path, node, sec) {
      const S = this._tuneState(), ev = S.ev && (S.ev.hist ? S.ev : S.ev.was);
      if (!ev) return '';
      const row = this._tuneEvRow(node, sec, ev), st = this._tuneEvStops(t, path, node, sec, ev);
      if (!st) return row ? row.words : '';
      const times = st.least ? P('ev_times_least', st.n) : P('ev_times', st.n);
      if (st.since) { const tz = this._hass.config && this._hass.config.time_zone, at = `${dayText(st.since, { tz, weekday: true })}, ${timeText(st.since, { tz, secs: false })}`; return (row ? row.words + ' ' : '') + T('ev_stopped_since', { times, t: at }); }
      if (!row) return P('ev_past', st.days) + ' ' + T('ev_stopped_only', { times });
      return row.words + ' ' + (row.days === st.days ? T('ev_stopped', { times }) : T('ev_stopped_in', { times, past: P('ev_past_in', st.days) }));
    },
    // ... against its entity's recorded history: { words, days } or null
    _tuneEvRow(node, sec, ev) {
      const sp = evSpec(node, sec);
      const e = sp && evidenceOf(node, sec, ev.hist[sp.ent], ev.from, ev.to);
      if (!e) return null;
      const dur = (ms) => fmtDiffDur(ms >= 36e5 ? Math.round(ms / 6e4) * 60 : Math.round(ms / 1000)), val = (n) => (sp.attr ? String(n) : this._fmtState(sp.ent, n));
      const days = Math.max(1, Math.round(e.days));
      // (0.39.0b11) nothing known of it isn't "never": there is nothing to go by
      if (e.none) return { words: P('ev_past', days) + ' ' + (e.numeric ? T('ev_none_num', { name: this._boxName(sp.ent) }) : T('ev_none', { name: this._boxName(sp.ent) })), days };
      let main;
      if (e.as === 'condition') main = e.share >= 1 ? T('ev_true_always') : e.share <= 0 ? T('ev_true_never') : T('ev_true', { pct: Math.min(99, Math.max(1, Math.round(e.share * 100))) });
      else if (!e.all) main = T('ev_never');
      else if (!e.forMs) main = P('ev_happened', e.all);
      else main = P('ev_happened', e.all) + ' ' + (e.n ? P('ev_lasted', e.n, { for: dur(e.forMs), longest: dur(e.longest) }) : T('ev_lasted_none', { for: dur(e.forMs), longest: dur(e.longest) }));
      const range = !e.numeric || e.lo == null ? '' : ' ' + (e.lo === e.hi ? T('ev_flat', { name: this._boxName(sp.ent), lo: val(e.lo) }) : T('ev_range', { name: this._boxName(sp.ent), lo: val(e.lo), hi: val(e.hi) }));
      const blind = e.blind >= Math.max(6e5, (ev.to - e.from) * 0.05) ? ' ' + T('ev_blind', { d: dur(e.blind) }) : '';
      return { words: P('ev_past', days) + ' ' + main + range + blind, days };
    },
    _tuneEvInner(words) { return words ? `<ha-icon icon="mdi:history" aria-hidden="true"></ha-icon><span>${esc(words)}</span>` : ''; },
    // its place under a step's line ('' for a step the past can't speak to, or with nothing read)
    _tuneEvHtml(t, r) {
      if (!this._tuneState().ev || !(evSpec(r.node, r.sec) || topCond(t, r.path, r.sec) >= 0)) return '';
      return `<span class="tev" data-ev="${esc(t.key + '|' + pathKey(r.path))}" data-sec="${esc(r.sec)}">${this._tuneEvInner(this._tuneEvWords(t, r.path, r.node, r.sec))}</span>`;
    },
    // said again where it stands, for the values as they are now (a value typed doesn't draw the panel again)
    _tuneEvFill() {
      if (!this._tuneState().ev || !this._$.drawer) return;
      this._$.drawer.querySelectorAll('.tune .tev[data-ev]').forEach((el) => {
        const s = el.dataset.ev, at = s.indexOf('|'), t = this._tuneItemOf(s.slice(0, at));
        if (!t) return;
        let path = null;
        try { path = JSON.parse(s.slice(at + 1)); } catch (e) { path = null; }
        this._put(el, this._tuneEvInner(Array.isArray(path) ? this._tuneEvWords(t, path, tuneGet(t.draft, path), el.dataset.sec) : ''));
      });
    },
};
