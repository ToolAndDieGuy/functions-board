
import { trigList } from './constants.js';
// Templates not true in a while (0.37.0). Pure: the board hands it, for each template binary sensor and each
// automation with a template trigger, when it was made, when the integration first saw it (tplwatch.py), when it was
// last true, and whether the recorder has anything on it; this says which haven't been true in a week or a month.
//
// It is an observation, never a proof: a smoke alarm's template is meant to stay false. So each can be dismissed:
// at a week, until it has been a month; at a month, until its template is edited.
export const TRUE_WEEK = 7 * 86400000;
export const TRUE_MONTH = 30 * 86400000;
// how a template trigger describes the run it started (Home Assistant's template/trigger.py)
export const VIA_TEMPLATE = ' via template';

// a short mark of a template's text: a dismissal is for the template as it was then
export function tplSig(texts) {
  let h = 5381;
  const s = [].concat(texts || []).map((t) => String(t == null ? '' : t)).join('\u0000');
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + ':' + s.length.toString(36);
}

// an automation's template triggers: their templates, and whether it has no other kind of trigger
export function templateTriggers(cfg) {
  const list = trigList([].concat((cfg && (cfg.triggers !== undefined ? cfg.triggers : cfg.trigger)) || []));
  const on = list.filter((t) => t.enabled !== false);
  const isTpl = (t) => (t.trigger || t.platform) === 'template' && typeof t.value_template === 'string';
  const tpl = on.filter(isTpl);
  return { templates: tpl.map((t) => t.value_template), only: tpl.length > 0 && tpl.length === on.length };
}

// when a binary sensor was last on, from the recorder's rows for it (history/history_during_period: { s, lu, lc },
// seconds, oldest first; the first is its state as the period began): the moment it stopped being on, or now if it
// still is. null: not on in the period.
export function lastOnFrom(rows, now) {
  let last = null;
  (rows || []).forEach((r, i) => {
    if (!r || r.s !== 'on') return;
    const next = rows[i + 1], t = next ? (next.lc != null ? next.lc : next.lu) * 1000 : now;
    if (isFinite(t) && (last == null || t > last)) last = t;
  });
  return last;
}

// (0.37.2, N15) how much of [from, to] fell in a gap nobody was listening ([[a, b]] in ms, Home Assistant down or the
// integration not set up)
export function unwatched(gaps, from, to) {
  return (gaps || []).reduce((sum, g) => sum + Math.max(0, Math.min(to, g[1]) - Math.max(from, g[0])), 0);
}
// a window counts as watched when at most this much of it wasn't
export const TRUE_GAP_MAX = 0.1;

// item: { key, created, first, last, recorded, reset } (times in ms, null when not known); gaps: [[a, b]] in ms.
// 'month' | 'week' | null. It counts only once it has existed for the whole window, and only as far back as
// something has been keeping watch: the integration since it first saw it, or (for a week) the recorder.
// (0.37.2) Its clock starts again when its template was edited or its automation turned back on (reset, N32); and
// a window in which nobody was listening for more than a tenth of it isn't watched (N15): no claim is made on it.
export function notTrueLevel(x, now, gaps) {
  const born0 = x.created != null ? x.created : x.first;
  if (born0 == null) return null;
  const born = x.reset != null ? Math.max(born0, x.reset) : born0, from = x.first != null ? Math.max(x.first, x.reset || 0) : null;
  const existed = now - born, quiet = x.last == null ? Infinity : now - x.last;
  // (0.38.0rc20) and the stretches its own automation was turned off (x.offs, [[a, b]] in ms; still off: b is now):
  // nobody was listening for it then, so they count as unwatched for it. A function paused and resumed is no clock
  // started again (it was, until rc20: one paused every few days was never listed), and one off for most of the
  // window makes no claim
  const mine = (gaps || []).concat(x.offs || []);
  const watchedFor = (w) => from != null && now - from >= w && unwatched(mine, now - w, now) <= w * TRUE_GAP_MAX;
  if (existed >= TRUE_MONTH && watchedFor(TRUE_MONTH) && quiet >= TRUE_MONTH) return 'month';
  // (rc20: the recorder kept its runs, but an automation that was off made none: its off stretches count there too)
  const offFor = (w) => unwatched(x.offs || [], now - w, now) <= w * TRUE_GAP_MAX;
  if (existed >= TRUE_WEEK && ((x.recorded && offFor(TRUE_WEEK)) || watchedFor(TRUE_WEEK)) && quiet >= TRUE_WEEK) return 'week';
  return null;
}

// items, and what was dismissed ({ key: { level, sig, at } }): what to show, what is dismissed (with why it still is),
// and the dismissals that no longer stand for anything (its template edited, or true again since).
// Dismissed at a week: quiet until it has been a month. Dismissed at a month: quiet until its template is edited.
// (0.37.2, N16) Either stands only for the template as it was (the same mark) and for that quiet spell: true again
// since it was dismissed, a new quiet spell is shown again. A row says how much of its window wasn't watched.
export function notTrue(items, dismissed, now, gaps) {
  const list = [], hid = [], keys = new Set();
  (items || []).forEach((x) => {
    keys.add(x.key);
    const level = notTrueLevel(x, now, gaps);
    if (!level) return;
    const w = level === 'month' ? TRUE_MONTH : TRUE_WEEK;
    const d = (dismissed || {})[x.key], row = Object.assign({}, x, { level, unwatched: unwatched(gaps, now - w, now) });
    const spell = !d || d.at == null || x.last == null || x.last < d.at;
    const stands = d && d.sig === x.sig && spell && (d.level === 'month' || level === 'week');
    if (stands) hid.push(Object.assign(row, { until: d.level === 'month' ? 'edited' : 'month' }));
    else list.push(row);
  });
  const order = (a, b) => (a.level === b.level ? 0 : a.level === 'month' ? -1 : 1) || (a.last == null ? -1 : b.last == null ? 1 : a.last - b.last) || String(a.key).localeCompare(String(b.key));
  return { list: list.sort(order), dismissed: hid.sort(order) };
}
