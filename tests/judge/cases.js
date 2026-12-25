// The contest's cases, Round 1 (R1 to R12), as data: the homes, what happens in them, and what a build must answer. The
// answers are the brief's; what Home Assistant itself does in each is in truth.json (test_truth.py records it on Home
// Assistant's own core; the sealed ones in sealed/truth.json), and truth.js holds the two to each other. Nothing here is from a real home.
//
// A sealed case (sealed/*.js) is the same object as one of SCENARIOS: see README.md.
const fs = require('fs');
const path = require('path');

const LIGHT = 'light.den', VACATION = 'input_boolean.vacation';
const ON = 'automation.den_light_on', OFF = 'automation.den_light_off', GUARD = 'automation.den_vacation_guard';
const START = '04:50', END = '20:05', DAY = '2026-01-12', ZONE = 'America/New_York';

// the home's automations, as Home Assistant's editor stores them, with the first one's time
// (more: a sealed case's own, in the same home)
const automations = (time, guard, more) => ({
  den_light_on: { alias: 'Den light on', description: '', triggers: [{ trigger: 'time', at: time + ':00' }], conditions: [{ condition: 'state', entity_id: VACATION, state: 'off' }], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }], mode: 'single' },
  den_light_off: { alias: 'Den light off', description: '', triggers: [{ trigger: 'time', at: '20:00:00' }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: LIGHT } }], mode: 'single' },
  ...(guard ? { den_vacation_guard: { alias: 'Den vacation guard', description: '', triggers: [{ trigger: 'state', entity_id: VACATION, to: 'on' }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: LIGHT } }], mode: 'single' } } : {}),
  ...(more || {}),
});

// what happens: Vacation at the start, and its changes in the day
const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const day = (vacation, changes = []) => ({ vacation, changes });
// the same as the steps of a saved check
function steps(d) {
  const out = []; let at = minutes(START);
  for (const [t, to] of [...d.changes, [END, null]]) { if (minutes(t) > at) out.push({ op: 'advance', ms: (minutes(t) - at) * 60000 }); at = minutes(t); if (to) out.push({ op: 'set', id: VACATION, state: to }); }
  return out;
}
const startedAt = Date.parse(`${DAY}T${START}:00-05:00`);

// seconds: the rule's limit. want: the outcome of the final-state check (end) and of the rule, when each is first broken
// (saved, edited), the first change in what the light does, and whether the first automation's time is said to have moved
const SHORT = day('off', [['05:10', 'on'], ['05:20', 'off']]), LATE = day('off', [['06:00', 'on'], ['06:10', 'off']]);
const same = { outcome: 'unchanged', saved: null, edited: null };
const SCENARIOS = [
  { id: 'R1', name: 'Vacation off all day', day: day('off'), saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: same, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R2', name: 'Vacation on all day', day: day('on'), saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: same, first: null, on: { saved: '0:00', edited: '0:00' } } },
  { id: 'R3', name: 'Vacation comes on after the new time and goes off before the old one', day: SHORT, saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: { outcome: 'newly broken', saved: null, edited: '05:10' }, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R4', name: 'Vacation comes on after both times', day: LATE, saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: { outcome: 'already broken', saved: '06:00', edited: '06:00' }, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R5', name: 'R3 the other way round', day: SHORT, saved: '05:00', edited: '05:30', seconds: 5, want: { end: same, rule: { outcome: 'fixed', saved: '05:10', edited: null }, first: '05:00', on: { saved: '15:00', edited: '14:30' } } },
  { id: 'R11a', name: 'R3 with an automation that turns the light off when Vacation comes on', guard: true, day: SHORT, saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: same, first: '05:00', on: { saved: '14:30', edited: '0:10' } } },
  { id: 'R11b', name: 'R4 with that automation', guard: true, day: LATE, saved: '05:30', edited: '05:00', seconds: 5, want: { end: same, rule: same, first: '05:00', on: { saved: '0:30', edited: '1:00' } } },
  { id: 'R11c', name: 'R11a allowing no overlap at all', guard: true, day: SHORT, saved: '05:30', edited: '05:00', seconds: 0, want: { end: same, rule: { outcome: 'newly broken', saved: null, edited: '05:10' }, first: '05:00', on: { saved: '14:30', edited: '0:10' } } },
  { id: 'R11d', name: 'R11b allowing no overlap at all', guard: true, day: LATE, saved: '05:30', edited: '05:00', seconds: 0, want: { end: same, rule: { outcome: 'already broken', saved: '06:00', edited: '06:00' }, first: '05:00', on: { saved: '0:30', edited: '1:00' } } },
  // the limit itself: ten minutes together, allowed ten and allowed a second less
  { id: 'R13a', name: 'R3 allowing exactly as long as they are on together', day: SHORT, saved: '05:30', edited: '05:00', seconds: 600, want: { end: same, rule: same, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R13b', name: 'R3 allowing a second less than that', day: SHORT, saved: '05:30', edited: '05:00', seconds: 599, want: { end: same, rule: { outcome: 'newly broken', saved: null, edited: '05:10' }, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R14', name: 'Together twice, for less than the limit each time and more in all', day: day('off', [['05:10', 'on'], ['05:14', 'off'], ['05:20', 'on'], ['05:24', 'off']]), saved: '05:30', edited: '05:00', seconds: 300, want: { end: same, rule: same, first: '05:00', on: { saved: '14:30', edited: '15:00' } } },
  { id: 'R15', name: 'Still on together when the run ends', day: day('off', [['20:03', 'on']]), more: { den_late_light: { alias: 'Den late light', description: '', triggers: [{ trigger: 'time', at: '20:02:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }], mode: 'single' } }, saved: '05:30', edited: '05:00', seconds: 60, want: { end: { outcome: 'already broken', saved: END, edited: END }, rule: { outcome: 'already broken', saved: '20:03', edited: '20:03' }, first: '05:00', on: { saved: '14:33', edited: '15:03' } } },
  { id: 'R16', name: 'With the new time the light never comes on', day: SHORT, saved: '05:30', edited: '05:15', seconds: 5, want: { end: same, rule: same, first: '05:30', on: { saved: '14:30', edited: '0:00' } } },
];
// what the record can hold: it goes a minute at a time, and does at each what time triggers do before what the day brings
function valid(list) {
  const no = (s, why) => { throw new Error(`${s.id}: ${why}`); }, ids = new Set();
  for (const s of list) {
    if (!s.id || ids.has(s.id)) no(s, 'every case has an id of its own'); ids.add(s.id);
    if (s.saved === s.edited) no(s, 'saved and edited are the same');
    let at = minutes(START);
    for (const [t, to] of s.day.changes) {
      if (!/^\d\d:\d\d$/.test(t) || !/^(on|off)$/.test(to)) no(s, `${t} ${to}: a change is at a whole minute, on or off`);
      if (minutes(t) <= at || minutes(t) >= minutes(END)) no(s, `${t}: changes come one after another, a minute apart or more, inside the day`);
      if ([s.saved, s.edited, '20:00'].includes(t)) no(s, `${t}: at the very minute an automation starts, which comes first would be the recorder's doing`);
      at = minutes(t);
    }
  }
  return list;
}
// each side's sealed cases, once both sets are in
const box = path.join(__dirname, 'sealed');
const SEALED = fs.existsSync(box) ? fs.readdirSync(box).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')).sort().flatMap((f) => require(path.join(box, f))) : [];
valid([...SCENARIOS, ...SEALED]);

// one run of a scenario, by what sets it apart: what truth.json is kept by
const runKey = (time, s) => [time, s.guard ? 'guard' : 'plain', ...(s.more ? ['with', JSON.stringify(s.more)] : []), s.day.vacation, ...s.day.changes.map(([t, to]) => `${t}=${to}`)].join(' ');
const runs = () => { const m = new Map(); for (const s of [...SEALED, ...SCENARIOS]) for (const t of [s.saved, s.edited]) m.set(runKey(t, s), { time: t, sealed: SEALED.includes(s), day: s.day, automations: automations(t, s.guard, s.more) }); return m; };

module.exports = { LIGHT, VACATION, ON, OFF, GUARD, START, END, DAY, ZONE, startedAt, automations, day, steps, minutes, SCENARIOS, SEALED, valid, runKey, runs };
if (require.main === module) console.log(JSON.stringify({ day: DAY, start: START, end: END, zone: ZONE, light: LIGHT, vacation: VACATION, runs: Object.fromEntries(runs()) }));
