// Not in any function yet (0.37.0, lib/loose.js): which automations and scripts no function has, what goes along
// with each, and the functions each is wired to: by wiring only.
const { looseItems, LOOSE_WITH } = require('./lib/board-lib');
const { check } = require('./lib/check');

const R = (o) => new Map(Object.entries(o).map(([id, refs]) => [id, new Map(Object.entries(refs).map(([ref, rs]) => [ref, new Set([].concat(rs))]))]));
const home = (fns, devs = {}) => [(k) => fns[k] || [], (k) => (k.startsWith('device:') ? k.slice(7) : devs[k] || null)];
const of = (list, id) => list.find((x) => x.id === id);

{
  const roles = R({
    'automation.garage_open': { 'cover.garage': 'trigger', 'timer.garage': 'action' },
    'automation.nightly': { 'light.hall': 'action' },
    'automation.porch': { 'cover.garage': 'trigger', 'light.porch': 'action', 'input_boolean.porch_mode': 'condition' },
    'script.announce': { 'media_player.kitchen': 'action' },
  });
  const [fnsOf, devOf] = home({ 'automation.garage_open': ['garage'], 'cover.garage': ['garage'], 'timer.garage': ['garage'] });
  const L = looseItems([...roles.keys()], roles, fnsOf, devOf);
  check('what a function has is left out; the automations and scripts no function has are listed', L.map((x) => x.id).sort().join() === 'automation.nightly,automation.porch,script.announce', L.map((x) => x.id));
  const p = of(L, 'automation.porch');
  check('an item that starts from a piece of a function is wired to it: the function, how, and the piece', p.suggest && p.suggest.fn === 'garage' && p.suggest.how === 'starts' && p.suggest.via === 'cover.garage', p);
  check('an item that names no piece of any function gets no suggestion', of(L, 'automation.nightly').suggest === null && of(L, 'automation.nightly').ties.length === 0 && of(L, 'script.announce').suggest === null);
  check('the wired ones come first, the rest in the order given', L[0].id === 'automation.porch' && L[1].id === 'automation.nightly' && L[2].id === 'script.announce', L.map((x) => x.id));
  check('a helper only it uses, in no function, goes along with it', p.with.join() === 'input_boolean.porch_mode', p.with);
}
{
  // names, areas and dates suggest nothing: only wiring
  const roles = R({ 'automation.garage_door_left_open': { 'binary_sensor.side_door': 'trigger' }, 'automation.garage_lights': { 'light.garage': 'action' } });
  const [fnsOf] = home({ 'automation.garage_lights': ['garage'], 'light.garage': ['garage'] });
  const L = looseItems([...roles.keys()], roles, fnsOf);
  check('a name like a function\'s suggests nothing: no wiring, no suggestion', L.length === 1 && L[0].id === 'automation.garage_door_left_open' && L[0].suggest === null, L);
}
{
  // every way of being wired, and which says most
  const roles = R({
    'automation.a': { 'light.x': 'action' },
    'automation.b': { 'sensor.x': 'condition' },
    'automation.c': { 'script.fn_script': 'call' },
    'script.d': {},
    'automation.e': {},
    'automation.f': { 'sensor.x': 'condition', 'light.x': 'action', 'binary_sensor.x': 'trigger' },
    'automation.in_fn': { 'script.d': 'call', 'automation.e': 'action', 'binary_sensor.x': 'trigger' },
    'script.fn_script': {},
  });
  const [fnsOf] = home({ 'automation.in_fn': ['f'], 'script.fn_script': ['f'], 'light.x': ['f'], 'sensor.x': ['f'], 'binary_sensor.x': ['f'] });
  const L = looseItems([...roles.keys()], roles, fnsOf);
  const how = (id) => { const s = of(L, id).suggest; return s && s.how + ':' + s.via; };
  check('changes a piece', how('automation.a') === 'changes:light.x', how('automation.a'));
  check('checks a piece', how('automation.b') === 'checks:sensor.x', how('automation.b'));
  check('runs a function\'s script', how('automation.c') === 'runs:script.fn_script', how('automation.c'));
  check('a script a function\'s automation runs is wired to it, by that automation', how('script.d') === 'ran:automation.in_fn', how('script.d'));
  check('an automation a function\'s automation turns on and off is wired to it', how('automation.e') === 'switched:automation.in_fn', how('automation.e'));
  check('several ties to one function are one, the strongest said: what it starts from', how('automation.f') === 'starts:binary_sensor.x' && of(L, 'automation.f').ties.length === 1, of(L, 'automation.f'));
}
{
  // two functions: the one more ties it comes first; both are listed
  const roles = R({ 'automation.x': { 'light.a1': 'action', 'light.a2': 'action', 'sensor.b': 'trigger' } });
  const [fnsOf] = home({ 'light.a1': ['a'], 'light.a2': ['a'], 'sensor.b': ['b'] });
  const x = looseItems(['automation.x'], roles, fnsOf)[0];
  check('wired to two functions, the one it has more to do with is suggested, the other still listed', x.suggest.fn === 'a' && x.ties.map((t) => t.fn).join() === 'a,b', x.ties);
  const one = looseItems(['automation.x'], R({ 'automation.x': { 'light.a1': 'condition', 'sensor.b': 'trigger' } }), fnsOf)[0];
  check('as much to do with each, the stronger tie is suggested', one.suggest.fn === 'b' && one.suggest.how === 'starts', one.ties);
}
{
  // one device: both start from it
  const roles = R({
    'automation.loose': { 'sensor.remote_battery': 'trigger' },
    'automation.loose_dev': { 'device:rem': 'trigger' },
    'automation.loose_acts': { 'sensor.remote_battery': 'action' },
    'automation.fn': { 'event.remote_button': 'trigger' },
  });
  const [fnsOf, devOf] = home({ 'automation.fn': ['remote'] }, { 'sensor.remote_battery': 'rem', 'event.remote_button': 'rem' });
  const L = looseItems([...roles.keys()], roles, fnsOf, devOf);
  const s = of(L, 'automation.loose').suggest;
  check('starting from the device a function\'s automation starts from is a tie: the device, and that automation', s && s.fn === 'remote' && s.how === 'device' && s.via === 'device:rem' && s.by === 'automation.fn', s);
  check('... by a device trigger too', (of(L, 'automation.loose_dev').suggest || {}).how === 'device');
  check('... but not by only changing something on that device', of(L, 'automation.loose_acts').suggest === null);
  check('with no devices known, nothing is tied by device', looseItems([...roles.keys()], roles, fnsOf).every((x) => !x.suggest));
}
{
  // what goes along
  const roles = R({
    'automation.one': { 'input_boolean.mine': 'condition', 'timer.shared': 'action', 'input_number.fn_owned': 'condition', 'light.kitchen': 'action', 'scene.movie': 'action' },
    'automation.two': { 'timer.shared': 'trigger' },
  });
  const [fnsOf] = home({ 'input_number.fn_owned': ['f'] });
  const L = looseItems([...roles.keys()], roles, fnsOf);
  check('a helper or scene only it uses goes along; one another automation uses too, one a function has, and a device\'s entity don\'t',
    of(L, 'automation.one').with.sort().join() === 'input_boolean.mine,scene.movie' && of(L, 'automation.two').with.length === 0, L.map((x) => x.with));
  check('the kinds that go along are helpers and scenes', LOOSE_WITH.includes('timer') && LOOSE_WITH.includes('scene') && !LOOSE_WITH.includes('light') && !LOOSE_WITH.includes('automation'));
  check('an automation with nothing read of it is still listed, alone', looseItems(['automation.unread'], new Map(), () => [])[0].with.length === 0);  // (0.38.0) parked for a function: in no function on purpose
  const P = looseItems([...roles.keys()], roles, fnsOf, undefined, (k) => k === 'automation.two' || k === 'scene.movie');
  check('0.38.0 a parked automation isn\'t listed as in no function yet, and a parked helper or scene doesn\'t go along with what uses it',
    P.map((x) => x.id).join() === 'automation.one' && of(P, 'automation.one').with.join() === 'input_boolean.mine', P);
}
