// Trouble seen early (0.39.0): what the page adds to the integration's answer (lib/early.js). When something is not as usual is
// the integration's to say: tests/backend/test_early.py.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const H = 36e5, D = 864e5, NOW = Date.parse('2026-12-25T20:00:00Z');

// ---- the answer, in the page's clock
const got = { now: NOW / 1000 - 5, found: [{ kind: 'stopped', id: 'automation.a', since: NOW / 1000 - 4 * 86400, every: 86400, long: 90000, edited: null, sig: 's1' }, { kind: 'slower', id: 'automation.b', t: NOW / 1000 - 3600, secs: 120, usual: 5, sig: 'c1' }],
  failed: { 'automation.c': { edited: NOW / 1000 - 600 } }, runs: { 'automation.b': [[NOW / 1000 - 7200, 4, 'finished'], [NOW / 1000 - 3600, 120]] } };
const e = L.earlyIn(got, NOW);
check('the integration\'s answer is read in the page\'s own clock: times in ms, moved by how far the two clocks differ', e.found[0].since === NOW - 4 * D + 5000 && e.found[0].every === D && e.found[0].edited === null && e.found[1].t === NOW - H + 5000 && e.found[1].secs === 120, e.found);
check('... with since when one has failed, and each automation\'s runs with how each ended', e.failed.get('automation.c').edited === NOW - 6e5 + 5000 && JSON.stringify(e.runs.get('automation.b').map((r) => [r.secs, r.how])) === '[[4,"finished"],[120,null]]', [...e.runs]);
check('... and nothing answered is nothing found', L.earlyIn(null, NOW).found.length === 0 && L.earlyIn(null, NOW).runs.size === 0);

// ---- one run beside its own
const runs = Array.from({ length: 9 }, (_, i) => ({ t: NOW - (10 - i) * D, secs: 4 + (i % 3) }));
check('a run of History\'s far longer than that automation\'s own is said, with what is usual', JSON.stringify(L.slowRun(runs, NOW - H, 120)) === '{"usual":5}' && JSON.stringify(L.slowRun(runs.slice(-8).concat([{ t: NOW - H + 700, secs: 5 }, { t: NOW - H, secs: 120 }]), NOW - H, 120)) === '{"usual":5}' && L.slowRun(runs, NOW - H, 12) === null && L.slowRun(runs.slice(0, 5), NOW - H, 120) === null);

// ---- intended
const f = e.found[0], aside = (sig) => ({ 'stopped|automation.a': { level: 'meant', sig } });
check('intended: for the finding the word was about, by the integration\'s own mark; another quiet is another question', !!L.earlyMeant(f, aside('s1')) && !L.earlyMeant(Object.assign({}, f, { sig: 's2' }), aside('s1')) && !L.earlyMeant(f, {}));

// ---- (0.39.0b4) one thing behind several: what an automation goes by that isn't there
{
  const r = (role, ref, more) => Object.assign({ role, ref, off: false }, more), T1 = '2026-12-24T14:02:00Z';
  const states = { 'binary_sensor.hob': { state: 'unavailable', last_changed: T1 }, 'sensor.temp': { state: '21', last_changed: T1 }, 'light.x': { state: 'unavailable', last_changed: T1 }, 'sensor.never': { state: 'unknown', last_changed: T1 } };
  const dead = (refs) => L.earlyDead(refs, (id) => states[id]);
  const d = dead([r('condition', 'binary_sensor.hob'), r('trigger', 'sensor.temp'), r('action', 'light.x'), r('trigger', 'sensor.gone'), r('trigger', 'sensor.never'), r('trigger', 'area:hall'), r('trigger', 'binary_sensor.old', { off: true })]);
  check('dead: what it starts from or asks about that is unavailable or gone, what it starts from first; never what it only sets, what is unknown, or a step turned off', d.map((x) => `${x.ent}:${x.how}:${x.gone}`).join() === 'sensor.gone:starts:true,binary_sensor.hob:asks:false' && d[1].since === Date.parse(T1) && d[0].since === null, d);
  check('dead: named twice, what it starts from says how', dead([r('condition', 'binary_sensor.hob'), r('trigger', 'binary_sensor.hob')])[0].how === 'starts' && (() => { const t = dead([r('trigger', 'binary_sensor.hob'), r('condition', 'binary_sensor.hob')]); return t.length === 1 && t[0].how === 'starts'; })());
  const x = (id, ...ents) => ({ f: { id }, dead: ents.map((ent) => ({ ent, how: 'starts', gone: false, since: 5 })) });
  const list = [x('a', 'e.one'), x('b', 'e.two', 'e.one'), x('c'), x('d', 'e.two'), x('e', 'e.one'), x('f', 'e.three')], sh = L.sharedCauses(list);
  check('shared: two or more under one thing they go by that isn\'t there, the one behind most first', sh.groups.length === 1 && sh.groups[0].ent === 'e.one' && sh.groups[0].of.map((y) => y.f.id).join() === 'a,b,e' && sh.groups[0].since === 5, sh.groups);
  check('shared: ... each under one only, and one alone under its thing stays where it was, in its order', sh.rest.map((y) => y.f.id).join() === 'c,d,f', sh.rest.map((y) => y.f.id));
  const two = L.sharedCauses([x('a', 'e.one'), x('b', 'e.two'), x('c', 'e.two'), x('d', 'e.one'), x('e', 'e.one', 'e.two')]);
  check('shared: several things behind several each: every group has its own', two.groups.map((g) => `${g.ent}=${g.of.map((y) => y.f.id).join('')}`).join() === 'e.one=ade,e.two=bc' && two.rest.length === 0, two.groups);
  check('shared: nothing that isn\'t there, nothing gathered', L.sharedCauses([x('a'), x('b')]).groups.length === 0 && L.sharedCauses([]).rest.length === 0);
}
