// What automations did, day by day (0.39.0): the integration keeps a row a day for each (days.py: how often it ran, how many
// of those runs failed, how long they took, how often a condition stopped it), and this adds them up for whoever shows them: a
// function's card, its History, the whole home. Pure.
//   days: { automation: { 'YYYY-MM-DD': [ran, failed, secs, stopped, more] } }, as functions_board/activity gives them
const ROW = (r) => Array.isArray(r) && r.length === 5 && r.slice(0, 4).every((v) => typeof v === 'number' && v >= 0);

// the n dates ending with today ('YYYY-MM-DD', the home's own date), oldest first
export function dayList(today, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today || '');
  if (!m) return [];
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Array.from({ length: n }, (_, i) => new Date(t - (n - 1 - i) * 864e5).toISOString().slice(0, 10));
}
// what these automations did over the n days ending today, together:
//   { rows: [{ day, ran, failed, secs, stopped }], ran, failed, secs, stopped, more: there were likely more stops than counted,
//     since: the first day any of them has a row for (null: none: nothing was kept of them yet) }
export function activityOf(days, ids, today, n = 14) {
  const list = dayList(today, n), rows = list.map((day) => ({ day, ran: 0, failed: 0, secs: 0, stopped: 0 })), at = new Map(list.map((d, i) => [d, i]));
  let more = false, since = null;
  (ids || []).forEach((id) => Object.entries((days || {})[id] || {}).forEach(([day, r]) => {
    if (!ROW(r)) return;
    if (since == null || day < since) since = day;
    const row = rows[at.get(day)];
    if (!row) return;
    row.ran += r[0]; row.failed += r[1]; row.secs += r[2]; row.stopped += r[3];
    if (r[4]) more = true;
  }));
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { rows, ran: sum('ran'), failed: sum('failed'), secs: Math.round(sum('secs') * 10) / 10, stopped: sum('stopped'), more, since };
}
// of the n days ending today, how many there was anything counting on: since the first day any automation of the home has a
// row for (0: nothing was counted yet). Fewer than n, and a count is of that many days, not of n
export function activityCounted(days, today, n = 14) {
  let first = null;
  Object.values(days || {}).forEach((d) => Object.entries(d || {}).forEach(([day, r]) => { if (ROW(r) && (first == null || day < first)) first = day; }));
  return first == null ? 0 : dayList(today, n).filter((day) => day >= first).length;
}
// the same split in two halves, for "more than" and "fewer than": the later half's runs against the earlier's
// → 'up' | 'down' | 'same' | null (too little to say: fewer than 8 runs in all, or kept for less than the whole time)
export function activityTrend(a) {
  const n = a.rows.length, half = Math.floor(n / 2), was = a.rows.slice(0, half).reduce((s, r) => s + r.ran, 0), now = a.rows.slice(n - half).reduce((s, r) => s + r.ran, 0);
  if (was + now < 8 || !a.since || a.since > a.rows[0].day) return null;
  return now > was * 1.5 ? 'up' : now < was / 1.5 ? 'down' : 'same';
}
// the days as bars: [{ x, w, h, y, failed: height of the part that failed }] in a box w by h, the busiest day full height
// (least: a day needs this many runs for the full height, so that one run a week doesn't look like a busy function)
export function activityBars(rows, w, h, gap = 1, least = 1) {
  const top = Math.max(least, ...rows.map((r) => r.ran)), bw = Math.max(1, (w - gap * (rows.length - 1)) / rows.length);
  return rows.map((r, i) => { const bh = r.ran ? Math.max(1, Math.round((r.ran / top) * h)) : 0, fh = r.failed ? Math.max(1, Math.round((r.failed / top) * h)) : 0; return { x: Math.round(i * (bw + gap) * 10) / 10, w: Math.round(bw * 10) / 10, h: bh, y: h - bh, failed: Math.min(fh, bh) }; });
}
