// What a piece of text says: the times and the lengths of time in it, whole and in order, the names, the outcome.
const pad = (n) => String(n).padStart(2, '0');

// every time of day: '05:10', '5:10 AM', '05:10:00'. One with seconds is another time ('05:10:30')
function times(t) {
  return [...String(t).matchAll(/(?<!\d)(?<!\d[:.])(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d|:\d)(?:\s*([ap])\.?\s?m\b)?/gi)].map((m) => {
    const h = m[4] ? (Number(m[1]) % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0) : Number(m[1]);
    return { v: `${pad(h)}:${m[2]}${m[3] && m[3] !== '00' ? ':' + m[3] : ''}`, at: m.index };
  });
}
// every length of time, in minutes: '14 h 30 min', '14h30', '14.5 hours', '14:30', '10 min', '0 s', 'never', 'not on'
function spans(t) {
  const M = '\\s*m(?:in(?:ute)?s?)?(?![a-z])';
  const re = new RegExp(`(?<!\\d)(?<!\\d[.:])(\\d+(?:\\.\\d+)?)\\s*h(?:ours?|rs?|r)?(?![a-z])(?:[\\s,]*(?:and\\s+)?(\\d+)${M}|(\\d{2})(?!\\d))?|(?<!\\d)(?<!\\d[.:])(\\d+(?:\\.\\d+)?)${M}|(?<!\\d)(?<!\\d[:.])(\\d{1,2}):(\\d{2})(?!\\d|:\\d)(?!\\s*[ap]\\.?\\s?m\\b)|(?<!\\d)(?<!\\d[.:])0\\s*s(?:ec(?:ond)?s?)?(?![a-z])|\\b(?:never|not on|not at all)\\b`, 'gi');
  return [...String(t).matchAll(re)].map((m) => ({ v: m[1] != null ? Number(m[1]) * 60 + Number(m[2] || m[3] || 0) : m[4] != null ? Number(m[4]) : m[5] != null ? Number(m[5]) * 60 + Number(m[6]) : 0, at: m.index }));
}
const minutes = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const saysTime = (t, hm) => times(t).some((x) => x.v === hm);
const saysSpan = (t, hm) => spans(t).some((x) => x.v === minutes(hm));

// two values, each said of the right version. With a label for either version in the text ("Saved 14 h 30 min, edited 15 h",
// "15 h (was 14 h 30 min)"), the first value after a label is that version's. With none, the saved one comes first ("05:30 → 05:00")
function pairSaid(t, found, a, b, labels = {}) {
  const text = String(t), marks = [];
  for (const side of ['saved', 'edited']) for (const l of [].concat(labels[side] || []).filter(Boolean)) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'))) marks.push({ side, at: m.index });
  marks.sort((x, y) => x.at - y.at);
  const has = (v) => found.some((x) => x.v === v);
  if (!has(a) || !has(b)) return false;
  let said = 0;
  for (const [i, m] of marks.entries()) { const next = marks[i + 1] ? marks[i + 1].at : Infinity, x = found.find((y) => y.at > m.at && y.at < next); if (!x) continue; if (x.v !== (m.side === 'saved' ? a : b)) return false; said++; }
  if (said) return true;
  const l = found.filter((x) => x.v === a || x.v === b);
  return a === b || (l.length > 1 && l[0].v === a && l.some((x, i) => i && x.v === b));
}
const saysTimes = (t, a, b, labels) => pairSaid(t, times(t), a, b, labels);
const saysSpans = (t, a, b, labels) => pairSaid(t, spans(t), minutes(a), minutes(b), labels);

// words found whole, a longer one first, each taken out as it is found: "Den light on" isn't "Den light" as well, nor is
// "Already broken" also "Broken"
function wordsIn(t, all) {
  let text = String(t).toLowerCase(); const found = [];
  for (const w of [...new Set(all.filter(Boolean))].sort((x, y) => y.length - x.length)) {
    const k = w.toLowerCase(); let i;
    while ((i = text.indexOf(k)) >= 0) { found.push(w); text = text.slice(0, i) + '\u0000'.repeat(k.length) + text.slice(i + k.length); }
  }
  return found;
}
module.exports = { times, spans, saysTime, saysSpan, saysTimes, saysSpans, wordsIn };
