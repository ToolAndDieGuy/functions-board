/* ---------- a time as Home Assistant writes it (0.39.0b8) ----------
   One way to write a time, everywhere: the 12 or 24 hours, and the zone, the person picked in their Home Assistant profile.
   History, Versions and Snapshots went by the browser's language (5:30 PM) and the sandbox and Compare wrote their own
   (17:30), side by side for the same moment. setTimes is told of Home Assistant's settings as they come (the board's hass);
   until it is, times are 24-hour, as a config writes them. */
let HOW = { lang: undefined, h12: false, tz: undefined };
// the hours a language goes by: Home Assistant's own test (its useAmPm)
const byLang = (lang) => { try { return !new Date(2023, 0, 1, 22, 0, 0).toLocaleString(lang).includes('22'); } catch (e) { return false; } };
export function setTimes(hass) {
  const l = (hass && hass.locale) || {}, lang = l.language || (hass && hass.language) || undefined, f = l.time_format;
  const zone = l.time_zone === 'server' ? hass.config && hass.config.time_zone : undefined;
  HOW = { lang, h12: f === '12' ? true : f === '24' ? false : byLang(f === 'system' ? undefined : lang), tz: zone || undefined };
}
const FMT = new Map();
function fmt(o) {
  const k = JSON.stringify([HOW.lang, o]);
  if (!FMT.has(k)) {
    let f;
    try { f = new Intl.DateTimeFormat(HOW.lang, o); } catch (e) { f = new Intl.DateTimeFormat(undefined, Object.assign({}, o, { timeZone: undefined })); }
    FMT.set(k, f);
  }
  return FMT.get(k);
}
const plain = (s) => s.replace(/[\u202f\u00a0]/g, ' ');
const zoneOf = (o) => (o && 'tz' in o ? o.tz : HOW.tz) || undefined;
// the time of day of a moment. o.secs: true (always), false, or 'if' (only when there are any). o.tz: a zone of its own (the
// sandbox and Compare tell the home's time, whatever the browser's)
export function timeText(ms, o = {}) {
  const d = new Date(ms);
  if (isNaN(d)) return '';
  const secs = o.secs === 'if' ? d.getUTCSeconds() !== 0 : o.secs !== false;
  return plain(fmt(Object.assign({ hour: HOW.h12 ? 'numeric' : '2-digit', minute: '2-digit', timeZone: zoneOf(o) }, secs ? { second: '2-digit' } : {}, HOW.h12 ? { hour12: true } : { hourCycle: 'h23' })).format(d));
}
// its day: "Dec 26"; o.weekday: "Sat, Dec 26"; o.year: with its year
export function dayText(ms, o = {}) {
  const d = new Date(ms);
  if (isNaN(d)) return '';
  return plain(fmt(Object.assign({ month: 'short', day: 'numeric', timeZone: zoneOf(o) }, o.weekday ? { weekday: 'short' } : {}, o.year ? { year: 'numeric' } : {})).format(d));
}
export const sameDay = (a, b, o) => dayText(a, Object.assign({}, o, { year: true })) === dayText(b, Object.assign({}, o, { year: true }));
// a moment: its time, with its day unless that is today
export function whenText(ms, o = {}) {
  const t = timeText(ms, o);
  return !t || sameDay(ms, Date.now(), o) ? t : `${dayText(ms, o)} ${t}`;
}
// a time of day as a config has it ("06:30:00"), as a time is written; what isn't one stays as it is
export function clockText(v) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(String(v));
  return !m || !HOW.h12 ? String(v) : timeText(Date.UTC(2023, 0, 1, +m[1], +m[2], +(m[3] || 0)), { tz: 'UTC', secs: 'if' });
}
// a moment in full, to the minute: "Dec 26, 2026, 5:30 PM"
export function dateText(ms) { const t = timeText(ms, { secs: false }); return t && `${dayText(ms, { year: true })}, ${t}`; }
