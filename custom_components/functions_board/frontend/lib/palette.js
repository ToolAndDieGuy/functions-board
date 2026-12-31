// Find or do anything (0.39.0): what is typed held against the functions, the pages, what can be done here and everything in
// the home, best first. Pure: the rows come in as they are ({ id, name, more?, ... }) and go out in order.

const RANK = { fn: 0, act: 1, page: 2, thing: 3 };
// how well a row fits: 0 its name begins so, 1 a word of it does, 2 it is somewhere in the name, 3 only in the rest of what is known
// of it; -1 it doesn't fit. Every word typed has to be there
// what is typed, as the words to look for; and whether a text has every one of them, in any order, case aside. The one rule for
// every box that finds something by typing (this one, a function's list, the import's picker)
export const findWords = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
export const findHas = (words, text) => { const hay = String(text == null ? '' : text).toLowerCase(); return words.every((w) => hay.includes(w)); };
export function palScore(q, row) {
  const terms = findWords(q), name = String(row.name || '').toLowerCase(), hay = name + ' ' + String(row.more || '').toLowerCase();
  if (!terms.length || !findHas(terms, hay)) return -1;
  if (name.startsWith(terms.join(' '))) return 0;
  if (terms.every((t) => name.split(/[\s_.:·-]+/).some((w) => w.startsWith(t)))) return 1;
  return terms.every((t) => name.includes(t)) ? 2 : 3;
}
// rows: [{ kind: fn | act | page | thing, name, more, rank? (among things) }] → those that fit, best first. A function or an
// action comes before a thing that fits as well; one that only fits by the rest of what is known never comes before a name
export function palFind(q, rows, max = 40) {
  return rows.map((r, i) => ({ r, i, s: palScore(q, r) })).filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || RANK[a.r.kind] - RANK[b.r.kind] || (a.r.rank || 0) - (b.r.rank || 0) || (a.r.kind === 'act' ? a.i - b.i : a.r.name.localeCompare(b.r.name)))
    .slice(0, max).map((x) => x.r);
}
// the functions opened last, newest first, without the one that is open. Kept: five and the open one
export const palRecent = (list, label) => [label, ...(list || []).filter((x) => x !== label)].slice(0, 6);
