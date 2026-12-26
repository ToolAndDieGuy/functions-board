// What was changed about a function and what its checks said, among what ran (0.39.0): the integration's list (fnlog.py) as
// entries of History, and what followed a change. Pure.

// the integration's rows ({ now, rows }, times in seconds) as History's entries. from: how far back History reaches (ms)
export function logEntries(log, from, nowMs = Date.now()) {
  const skew = log && log.now ? nowMs - log.now * 1000 : 0;
  return ((log && log.rows) || []).map((r) => {
    const t = Math.round(r.at * 1000 + skew);
    return { id: 'log:' + r.id, kind: r.kind === 'checks' ? 'check' : 'edit', t, key: null, ents: r.items || [], row: r, old: t < from };
  });
}
// what came after a change, until the next one: what ran and how it ended, as far as these entries go, and what the checks said
// → { runs, failed, stopped (by conditions), check: the first check result after it | null, until: the next change's time | null }
const CHANGES = new Set(['edited', 'version_made_active']);
export const isChange = (e) => e.kind === 'edit' && CHANGES.has(e.row.kind);
export function followed(entries, e) {
  const later = entries.filter((x) => x.t > e.t).sort((a, b) => a.t - b.t), next = later.find(isChange), until = next ? next.t : null, mine = later.filter((x) => until == null || x.t < until);
  const runs = mine.filter((x) => x.kind === 'run' && !x.nt && x.state !== 'running'), bad = (x) => !!x.err || x.exec === 'error', shut = (x) => x.exec === 'failed_conditions';
  return { runs: runs.filter((x) => !shut(x)).length, failed: runs.filter(bad).length, stopped: runs.filter(shut).length, check: mine.find((x) => x.kind === 'check') || null, until };
}
// a change's pieces ({ entity: [before, after] }) as two readings of the function, for the difference in words
export const logSides = (items) => [0, 1].map((i) => ({ items: Object.fromEntries(Object.entries(items || {}).filter(([, ab]) => ab && ab[i]).map(([k, ab]) => [k, ab[i]])) }));
// which of them can be put back as they were: changed, not added or taken out, and kept by Home Assistant's editors
// (0.39.0: a helper made in Home Assistant's own pages too)
const LOG_HELPERS = /^(input_boolean|input_number|input_text|input_select|input_datetime|input_button|counter|timer|schedule)\./, LOG_LOGIC = /^(automation|script)\./;
export const logIsHelper = (k) => LOG_HELPERS.test(k);
export const logCanBack = (items) => Object.entries(items || {}).filter(([k, ab]) => (LOG_LOGIC.test(k) || LOG_HELPERS.test(k)) && ab && ab[0] && ab[1] && ab[0].cfg && ab[1].cfg && ab[1].id != null && !ab[1].yaml).map(([k]) => k);
// (0.39.0) which of them were deleted by it and can be made again as they were: the integration does that, from the copy here
export const logCanRemake = (items) => Object.entries(items || {}).filter(([k, ab]) => (LOG_LOGIC.test(k) || LOG_HELPERS.test(k)) && ab && ab[0] && !ab[1] && ab[0].cfg && ab[0].id != null && !ab[0].yaml).map(([k]) => k);

// (0.39.0) what followed a change, by the runs the integration keeps (tplwatch.py: each automation's last LEDGER_RUNS, with
// how each ended), which reach further back than Home Assistant's five traces. runsOf: Map(id → [{ t, how }]) or null; ids:
// the function's automations; from, until (null: now). → { runs, failed, more: some automation has run more often since than is
// kept, so it is at least that many } or null when nothing is kept of any of them
export const LEDGER_RUNS = 100;
export function followedKept(runsOf, ids, from, until) {
  const lists = (ids || []).map((id) => runsOf && runsOf.get(id)).filter((l) => l && l.length);
  if (!lists.length) return null;
  const mine = (l) => l.filter((r) => r.t > from && (until == null || r.t < until)), all = lists.flatMap(mine);
  return { runs: all.length, failed: all.filter((r) => r.how === 'error').length, more: lists.some((l) => l.length >= LEDGER_RUNS && l[0].t > from) };
}
