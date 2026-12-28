// Two tellings of the same things, paired (0.39.0b11). Home Assistant says of one run or one message in several places (its logbook,
// an automation's traces, the recorder, what the integration heard itself), each with a time of its own, a little apart. Which of
// one telling is which of the other is worked out here alone (the integration's twin is pairs.py): what names it first, where both
// know that; then one to one, the nearest in time first. What is left over has no other telling, and stays by itself. Each place used
// to take the first within a second or two: two runs a second and a half apart were given one end, and a neighbour's webhook
// stood for a door's.

// as, bs: what each tells (any objects); near: how far apart (ms) two tellings of one thing can be; o.t(x): when it says it was
// (ms: x.t); o.name(x): what names the one thing, or null; o.same(a, b): whether they can be one at all → Map(a → b)
export function pairUp(as, bs, near, o = {}) {
  const at = o.t || ((x) => x.t), name = o.name || (() => null), same = o.same || (() => true), out = new Map(), taken = new Set(), named = new Map();
  bs.forEach((b) => { const n = name(b); if (n && !named.has(n)) named.set(n, b); });
  as.forEach((a) => { const n = name(a), b = n ? named.get(n) : null; if (b) { out.set(a, b); taken.add(b); named.delete(n); } });
  // (two with names that differ are two things, however close)
  const left = [], byTime = bs.filter((b) => !taken.has(b)).sort((x, y) => at(x) - at(y));
  as.forEach((a, i) => {
    if (out.has(a)) return;
    const t = at(a);
    let lo = 0, hi = byTime.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (at(byTime[m]) < t - near) lo = m + 1; else hi = m; }
    for (; lo < byTime.length && at(byTime[lo]) <= t + near; lo++) { const b = byTime[lo]; if (!(name(a) && name(b)) && same(a, b)) left.push([Math.abs(at(b) - t), i, lo, a, b]); }
  });
  left.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]).forEach(([, , , a, b]) => { if (!out.has(a) && !taken.has(b)) { out.set(a, b); taken.add(b); } });
  return out;
}
