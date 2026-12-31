// Why a run stopped at its conditions (lib/stopped.js, 0.39.0b9): the one reader of it, held to Home Assistant's own traces. The cases
// were run on Home Assistant itself (tests/backend/test_stops.py writes and holds tests/shared/stops.json); what each is said to
// be is written here. Run: node --test tests/stopped.test.js
const { condText, stopAsk, stopAt, stopCond, stopOf, stopText, whyStopped, causeRows, inLogbook, sameValue } = require('./lib/board-lib');
const { check } = require('./lib/check');
const CASES = require('./shared/stops.json');

const NAMES = { 'cover.door': 'Door', 'input_boolean.away': 'Away', 'input_boolean.guest': 'Guest', 'light.lamp': 'Lamp', 'climate.zone': 'Zone', 'sensor.temp': 'Temperature', 'input_number.limit': 'Limit', 'light.gone': 'light.gone' };
const nm = (k, a) => (NAMES[k] || k) + (a ? ' ' + a.replace(/_/g, ' ') : ''), st = (k, s) => String(s);
const trace = (name) => ({ script_execution: 'failed_conditions', config: { conditions: CASES[name].conditions }, trace: CASES[name].trace });

// what each says, and what the logbook is asked about: the entity, and what the run saw it as (null: nothing to ask)
const SAYS = {
  'a state': ['condition 1 needs Door to be open; it was closed', 'cover.door closed'],
  'the second of two': ['condition 2 needs Door to be open; it was closed', 'cover.door closed'],
  'as wanted, not for long enough': ['condition 1 needs Door to be open for 10 min; it was open, but not yet for that long', 'cover.door open'],
  'not as wanted, with a time': ['condition 1 needs Door to be open for 10 min; it was closed', 'cover.door closed'],
  'an attribute': ['condition 1 needs Zone fan mode to be auto; it was low', null],
  'an attribute it hasn\'t': ['condition 1 needs Zone swing mode to be auto; it had none then', null],
  'one of two states': ['condition 1 needs Lamp to be on or off; it was unknown', 'light.lamp unknown'],
  'a state a helper has': ['condition 1 needs Lamp to be on; it was off', 'light.lamp off'],
  'all of several': ['condition 1 needs Guest to be on; it was off', 'input_boolean.guest off'],
  'any of several': ['condition 1 needs one of these, and none was so: Guest to be on (it was off); Lamp to be on (it was off)', 'input_boolean.guest off'],
  'an and: the or in it held': ['condition 1 needs Door to be open; it was closed', 'cover.door closed'],
  'an or: none of it': ['condition 1 needs one of these, and none was so: Guest to be on (it was off); Door to be open (it was closed)', 'input_boolean.guest off'],
  'a not': ['condition 1 needs Away not to be on; it was on', 'input_boolean.away on'],
  'a not of an or': ['condition 1 needs Away not to be on; it was on', 'input_boolean.away on'],
  'a not of an and': ['condition 1 needs one of these, and none was so: Guest not to be on (it was on); Away not to be on (it was on)', 'input_boolean.guest on'],
  'an and in an or': ['condition 1 needs one of these, and none was so: Guest to be on (it was off); Door to be open (it was closed)', 'input_boolean.guest off'],
  'written short': ['condition 1 needs one of these, and none was so: Guest to be on (it was off); Away not to be on (it was on)', 'input_boolean.guest off'],
  'one switched off before it': ['condition 1 needs Door to be open; it was closed', 'cover.door closed'],
  'one switched off in an or': ['condition 1 needs one of these, and none was so: Guest to be on (it was off); Door to be open (it was closed)', 'input_boolean.guest off'],
  'a number': ['condition 1 needs Temperature above 25; it was 21', 'sensor.temp 21'],
  'a number, not': ['condition 1 needs Temperature not to be above 15; it was 21', 'sensor.temp 21'],
  'a number of an attribute': ['condition 1 needs Zone humidity below 30; it was 40', null],
  'a number that is unavailable': ['condition 1 needs Temperature above 25; it was unavailable', 'sensor.temp unavailable'],
  'a number that isn\'t one': ["condition 1 couldn't be checked: entity sensor.temp state 'warm' cannot be processed as a number", null],
  'a number against a helper': ['condition 1 needs Temperature below Limit; it was 21', 'sensor.temp 21'],
  'a number against a helper with none': ['condition 1 needs Temperature below Limit; Limit had no number then', null],
  'a template': ["condition 1 wasn't met: template {{ is_state('cover.door', 'open') }}", null],
  'a template, written short': ["condition 1 wasn't met: template {{ is_state('cover.door', 'open') }}", null],
  'a template that can\'t be worked out': ["condition 1 couldn't be checked: ZeroDivisionError: division by zero", null],
  'a time': ['condition 1 needs time after 22:00:00; it was 04:00', null],
  'a day of the week': ['condition 1 needs time on sat, sun; it was mon', null],
  'an entity that is gone': ["condition 1 couldn't be checked: light.gone isn't there", null],
  'gone, in an and that says no anyway': ['condition 1 needs Door to be open; it was closed', 'cover.door closed'],
  'gone, in an or': ["condition 1 couldn't be checked: light.gone isn't there", null],
  'gone, and the next one says no': ['condition 2 needs Door to be open; it was closed', 'cover.door closed'],
  'two gone, in an and': ["condition 1 couldn't be checked: light.gone isn't there", null],
};
check('every case Home Assistant was asked has its words here', Object.keys(SAYS).sort().join() === Object.keys(CASES).sort().join(), Object.keys(CASES).filter((k) => !SAYS[k]));
Object.entries(SAYS).forEach(([name, [says, ask]]) => {
  const x = stopOf(trace(name)), a = stopAsk(x), got = [stopText(x, nm, st), a && `${a.ent} ${a.state}`];
  check(`${name}: what stopped it, and what the logbook is asked`, got[0] === says && got[1] === ask, got);
});
{
  // what order a trace's keys come in says nothing: sent by another recorder, or read back from storage, it may be any
  const turned = (name) => { const t = trace(name); return Object.assign({}, t, { trace: Object.fromEntries(Object.entries(t.trace).reverse()) }); };
  const other = Object.keys(CASES).filter((k) => stopText(stopOf(turned(k)), nm, st) !== SAYS[k][0]);
  check('the same trace with its keys in another order is read the same', !other.length, other);
  // the integration keeps only the place (a trace's last step): from it alone the same condition is found
  const ents = (x) => x.parts.map((p) => (p.val ? '!' : '') + p.ent).join(), odd = Object.keys(CASES).filter((k) => !/gone|can't be worked out|isn't one/.test(k)).filter((k) => { const y = stopAt({ conditions: CASES[k].conditions }, CASES[k].step), z = stopOf(trace(k)); return !y || y.n !== z.n || ents(y) !== ents(z); });
  // (an "and" inside an "or": which of its own decided isn't in the place)
  check('from the place it stopped at alone: the same condition, and the same thing in it', odd.join() === 'an and in an or', odd.map((k) => [k, ents(stopAt({ conditions: CASES[k].conditions }, CASES[k].step))]));
  const c = (name) => stopCond(stopAt({ conditions: CASES[name].conditions }, CASES[name].step), nm, st);
  check('... in words, as it is written: the one in an "and", a "not" kept, both of an "or"', c('an and: the or in it held') === 'Door is open' && c('a not') === 'not (Away is on)' && c('an or: none of it') === 'Guest is on or Door is open' && c('as wanted, not for long enough') === 'Door is open for 10 min', [c('an and: the or in it held'), c('a not'), c('an or: none of it'), c('as wanted, not for long enough')]);
  check('... and a place that isn\'t a condition of it is none', stopAt({}, 'condition/0') === null && stopAt({ conditions: [] }, 'action/0') === null && stopAt({ conditions: CASES['a state'].conditions }, 'condition/3') === null);
  // when the condition was looked at, for what the logbook is asked up to
  check('when it was looked at is the trace\'s own time for it', stopAsk(stopOf(trace('a state'))).at === Date.parse('2026-12-28T12:00:00Z') && stopOf(trace('as wanted, not for long enough')).parts[0].forMs === 6e5);
  check('a trace with no condition that stopped it has none, and says so', stopOf({ trace: { 'trigger/0': [{}] } }) === null && stopOf({}) === null && whyStopped({ script_execution: 'failed_conditions', trace: {} }) === 'a condition was not met');
  // a condition in a few words
  check('a condition in words: an attribute by its name, how long, one inside another', condText({ condition: 'state', entity_id: 'climate.zone', attribute: 'fan_mode', state: 'auto', for: { minutes: 5 } }, nm, st) === 'Zone fan mode is auto for 5 min'
    && condText({ or: [{ condition: 'state', entity_id: 'cover.door', state: 'open' }, { condition: 'not', conditions: [{ condition: 'state', entity_id: 'light.lamp', state: 'on' }] }] }, nm, st) === '(Door is open or not (Lamp is on))'
    && condText({ condition: 'light.is_on', target: { entity_id: 'light.lamp' } }, nm, st) === 'Lamp is on' && condText({ condition: 'and', conditions: [1, 2, 3, 4].map(() => '{{ 1 }}') }) === 'and (4 conditions)');
}
{
  // Why? of a moment: what the logbook has up to it, and never what came after (0.39.0b9: A13)
  const at = 1766900000123, row = (s, d, more) => Object.assign({ when: (at + d) / 1000, state: s }, more), rows = [row('closed', -288e5), row('open', 1200), row('closed', 0.4), row('open', 15000)];
  const got = causeRows(rows, { at }).map((r) => r.state + '@' + Math.round(r.when * 1000 - at));
  check('0.39.0b9 asked of a moment: a change at that very moment counts, one a second later doesn\'t, the newest first', got.join() === 'closed@0,closed@-28800000', got);
  check('0.39.0b9 ... and a run\'s rows aren\'t changes, nor the other way', causeRows([row('on', 0), row(undefined, 0, { run_id: 'r', domain: 'automation' })], {}).length === 1 && causeRows([row('on', 0), row(undefined, 0, { run_id: 'r', domain: 'automation' })], { logic: true }).length === 1);
  check('0.39.0b9 what the logbook keeps nothing of: a counter, a sensor that is a measurement', !inLogbook('counter.a', {}) && !inLogbook('sensor.t', { unit_of_measurement: '°C' }) && !inLogbook('sensor.t', { state_class: 'measurement' }) && inLogbook('sensor.mode', {}) && inLogbook('cover.door', {}));
  check('0.39.0b9 a state as a trace has it and as the logbook does: 21.0 is 21, and nothing isn\'t 0', sameValue(21, '21.0') && sameValue('on', 'on') && !sameValue('on', 'off') && !sameValue('', 0));
}
