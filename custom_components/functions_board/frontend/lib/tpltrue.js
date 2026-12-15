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
  const list = [].concat((cfg && (cfg.triggers !== undefined ? cfg.triggers : cfg.trigger)) || []).filter((t) => t && typeof t === 'object');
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

// item: { key, created, first, last, recorded } (times in ms, null when not known).
// 'month' | 'week' | null. It counts only once it has existed for the whole window, and only as far back as
// something has been keeping watch: the integration since it first saw it, or (for a week) the recorder.
export function notTrueLevel(x, now) {
  const born = x.created != null ? x.created : x.first;
  if (born == null) return null;
  const existed = now - born, watched = x.first != null ? now - x.first : 0, quiet = x.last == null ? Infinity : now - x.last;
  if (existed >= TRUE_MONTH && watched >= TRUE_MONTH && quiet >= TRUE_MONTH) return 'month';
  if (existed >= TRUE_WEEK && (x.recorded || watched >= TRUE_WEEK) && quiet >= TRUE_WEEK) return 'week';
  return null;
}

// items, and what was dismissed ({ key: { level, sig } }): what to show, what is dismissed (with why it still is),
// and the dismissals that no longer stand for anything (its template edited, or true again since).
// Dismissed at a week: quiet until it has been a month. Dismissed at a month: quiet until its template is edited.
export function notTrue(items, dismissed, now) {
  const list = [], hid = [], keys = new Set();
  (items || []).forEach((x) => {
    keys.add(x.key);
    const level = notTrueLevel(x, now);
    if (!level) return;
    const d = (dismissed || {})[x.key], row = Object.assign({}, x, { level });
    const stands = d && (d.level === 'month' ? d.sig === x.sig : level === 'week');
    if (stands) hid.push(Object.assign(row, { until: d.level === 'month' ? 'edited' : 'month' }));
    else list.push(row);
  });
  const order = (a, b) => (a.level === b.level ? 0 : a.level === 'month' ? -1 : 1) || (a.last == null ? -1 : b.last == null ? 1 : a.last - b.last) || String(a.key).localeCompare(String(b.key));
  return { list: list.sort(order), dismissed: hid.sort(order) };
}
