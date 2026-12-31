// What an answer that can be "none" says (lib/looked.js), and a time as Home Assistant writes it (lib/times.js). 0.39.0b8.
// Run: node --test tests/looked.test.js
// (a machine in the home's own zone would say the right time whatever the code did)
process.env.TZ = 'UTC';
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

{
  const { looked } = L;
  check('0.39.0b8 an answer says which it is: found, looked and none, nothing to look at, couldn\'t look',
    looked({ of: 3, found: 1 }) === 'found' && looked({ of: 3, found: 0 }) === 'none' && looked({ of: 0, found: 0 }) === 'nothing' && looked({ of: 3, found: 0, failed: true }) === 'cant');
  check('0.39.0b8 ... with no account of what was looked at it never says "none"', looked() === 'nothing' && looked({}) === 'nothing' && looked({ of: undefined, found: 0 }) === 'nothing' && looked({ of: null }) === 'nothing');
  check('0.39.0b8 ... and what was found stands, though something else couldn\'t be looked at', looked({ of: 3, found: 1, failed: true }) === 'found');
}

{
  const { setTimes, timeText, dayText, whenText, clockText, dateText, clock, clockShort } = L;
  const at = Date.UTC(2026, 0, 15, 22, 30, 0), hass = (time_format, more = {}) => ({ language: 'en', locale: Object.assign({ language: 'en', time_format, time_zone: 'server' }, more), config: { time_zone: 'America/New_York' } });
  setTimes(hass('24'));
  const h24 = [timeText(at), timeText(at, { secs: false }), timeText(at, { secs: 'if' }), timeText(at + 5000, { secs: 'if' }), clockText('06:30:00'), timeText(Date.UTC(2026, 0, 15, 5, 0, 0))];
  setTimes(hass('12'));
  const h12 = [timeText(at), timeText(at, { secs: false }), timeText(at, { secs: 'if' }), timeText(at + 5000, { secs: 'if' }), clockText('06:30:00'), clockText('18:05:30')];
  check('0.39.0b8 a time is written with the 12 or 24 hours picked in the Home Assistant profile, in its zone', h24.join('|') === '17:30:00|17:30|17:30|17:30:05|06:30:00|00:00:00' && h12.join('|') === '5:30:00 PM|5:30 PM|5:30 PM|5:30:05 PM|6:30 AM|6:05:30 PM', [h24, h12]);
  check('0.39.0b8 ... every place that writes one by the same rule: History, the sandbox, a version\'s date', clockShort(at) === '5:30:00 PM' && clock(new Date(at).toISOString()) === 'Jan 15 5:30:00 PM' && dateText(at) === 'Jan 15, 2026, 5:30 PM', [clockShort(at), clock(new Date(at).toISOString()), dateText(at)]);
  check('0.39.0b8 ... a zone of its own is kept to, and today needs no day', timeText(at, { tz: 'UTC', secs: false }) === '10:30 PM' && whenText(Date.now(), { secs: false }) === timeText(Date.now(), { secs: false }) && dayText(at, { weekday: true }) === 'Thu, Jan 15', dayText(at, { weekday: true }));
  setTimes(hass('language', { language: 'en-GB' }));
  const gb = timeText(at, { secs: false });
  setTimes(hass('language', { language: 'en-US' }));
  check('0.39.0b8 ... "by language" is the language\'s own: 24 hours in British English, 12 in American', gb === '17:30' && timeText(at, { secs: false }) === '5:30 PM', gb);
  check('0.39.0b8 ... what isn\'t a time stays as it is, and no moment is no words', clockText('input_datetime.wake') === 'input_datetime.wake' && clockText('25:00') === '25:00' && timeText(NaN) === '' && dayText(NaN) === '' && whenText(NaN) === '' && dateText(NaN) === '' && clock('') === '');
  setTimes(null);
}
// 0.39.0b9 which day it is, by the calendar of the zone it is written in, wherever the browser is (Astra's review of b8: A21)
{
  const L = require('./lib/board-lib'), { setTimes, dayOf, dayKey, sameYear, dayText } = L, was = Date.now;
  const at = (now, zone, f) => { Date.now = () => Date.parse(now); setTimes({ locale: { language: 'en', time_format: '24', time_zone: 'server' }, config: { time_zone: zone } }); try { return f(); } finally { Date.now = was; setTimes(null); } };
  const NY = 'America/New_York', day = (iso) => dayOf(Date.parse(iso));
  // two in the morning of 2 January in London is still the evening before in New York
  const r = at('2026-01-02T02:00:00Z', NY, () => [day('2026-01-02T01:59:00Z'), day('2026-01-01T04:59:00Z'), day('2026-01-01T05:00:00Z'), day('2025-12-31T23:00:00Z'), day('2025-12-30T23:00:00Z'), sameYear(Date.parse('2026-01-01T04:59:00Z'), Date.now()), dayKey(Date.now())]);
  check('0.39.0b9 today and yesterday are the zone\'s own, over a New Year', r.join() === 'today,yesterday,today,yesterday,,false,2026-01-01', r);
  const u = at('2026-01-02T02:00:00Z', 'UTC', () => [day('2026-01-02T01:59:00Z'), day('2026-01-01T04:59:00Z')]);
  check('0.39.0b9 ... the same moments in another zone are other days', u.join() === 'today,yesterday', u);
  // the clocks went forward on 8 March 2026 in New York: that day had 23 hours; back on 1 November: 25
  const spring = at('2026-03-09T04:30:00Z', NY, () => [day('2026-03-08T04:59:00Z'), day('2026-03-08T05:00:00Z'), day('2026-03-09T03:59:00Z'), day('2026-03-09T04:00:00Z')]);
  const autumn = at('2026-11-02T04:30:00Z', NY, () => [day('2026-11-01T03:59:00Z'), day('2026-11-01T04:00:00Z'), day('2026-11-02T04:00:00Z')]);
  check('0.39.0b9 ... and a day of 23 or 25 hours is one day', spring.join() === ',yesterday,yesterday,today' && autumn.join() === 'yesterday,today,today', { spring, autumn });
  check('0.39.0b9 a day of the calendar is written as that day, wherever it is read', dayText(Date.parse('2026-12-26T12:00:00Z'), { tz: 'UTC', weekday: true }) === 'Sat, Dec 26' && dayKey(NaN) === '' && dayOf(NaN) === '');
}
