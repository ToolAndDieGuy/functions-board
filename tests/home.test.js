// The Home page's rules (0.37.0, lib/home.js). Run: node --test tests/home.test.js
//   one tag a card, the most pressing; the cards' order
const { homeTag, homeOrder, homePaused, homeOff, offWords, snapOn, onState } = require('./lib/board-lib');
const { check } = require('./lib/check');
const c = (name, o = {}) => Object.assign({ label: name.toLowerCase(), name, probs: null, checkBad: 0, paused: false, ran: null }, o);

check('a card with nothing to say has no tag', homeTag(c('A')) === null && homeTag(c('A', { probs: { e: 0, w: 0 } })) === null && homeTag(null) === null);
check('something broken is the tag, over a check that failed and over paused', homeTag(c('A', { probs: { e: 2, w: 0 }, checkBad: 1, paused: true })) === 'problem');
check('a check that didn\'t pass is the tag over paused', homeTag(c('A', { checkBad: 1, paused: true })) === 'check');
check('paused is the tag when nothing else is', homeTag(c('A', { paused: true })) === 'paused');
check('worth a look alone is no tag (Problems says it on the function\'s page)', homeTag(c('A', { probs: { e: 0, w: 3 } })) === null);
{
  const cards = [c('Quiet', { ran: 100 }), c('Paused', { paused: true, ran: 900 }), c('Broken', { probs: { e: 1, w: 0 }, ran: 5 }), c('Failing', { checkBad: 2, ran: 50 }), c('Busy', { ran: 800 }), c('Never')];
  const got = homeOrder(cards).map((x) => x.name).join(' ');
  check('the order: broken, a failing check, paused, then the rest by newest run, never run last', got === 'Broken Failing Paused Busy Quiet Never', got);
  check('the list handed in is left as it was', cards[0].name === 'Quiet' && cards.length === 6);
}
{
  const got = homeOrder([c('Zed', { ran: 5 }), c('Alpha', { ran: 5 }), c('Mid', { probs: { e: 1, w: 0 } }), c('Also', { probs: { e: 3, w: 0 } })]).map((x) => x.name).join(' ');
  check('within one urgency and one run time, by name', got === 'Also Mid Alpha Zed', got);
  check('nothing handed in is an empty list', homeOrder(null).length === 0 && homeOrder([]).length === 0);
}

{
  // (0.37.0) paused is the board's own Pause still in effect, not automations that happen to be off
  const on = new Set(['automation.b']), isOn = (id) => on.has(id);
  check('a function the board\'s Pause turned off, all of it still off, is paused', homePaused(['automation.a', 'automation.c'], isOn) === true);
  check('once one of those is on again it is running, not paused (Resume is still offered for the rest)', homePaused(['automation.a', 'automation.b'], isOn) === false);
  check('never paused by the board, it isn\'t paused, whatever is off', homePaused(null, isOn) === false && homePaused(undefined, () => false) === false);
  check('a Pause that turned nothing off is no pause', homePaused([], () => false) === false);
}

// 0.37.0 (b8): how many of a function's automations are off. A count, not a judgment
{
  const on = new Set(['automation.a', 'automation.b']), isOn = (id) => on.has(id);
  const o = homeOff(['automation.a', 'automation.b', 'automation.c', 'automation.d'], isOn);
  check('how many of a function\'s automations are off is counted from the ones handed in', o.n === 4 && o.off === 2 && homeOff(['automation.a'], isOn).off === 0, o);
  check('nothing handed in is none off of none', homeOff(null, isOn).n === 0 && homeOff(undefined, isOn).off === 0 && homeOff([], isOn).off === 0);
  check('some off is said as a count of the whole: 3 of 10 automations off', offWords(3, 10) === '3 of 10 automations off' && offWords(1, 2) === '1 of 2 automations off', offWords(3, 10));
  check('all of them off is said so, and one alone in its own words', offWords(10, 10) === 'All 10 automations off' && offWords(1, 1) === 'Its automation is off', [offWords(10, 10), offWords(1, 1)]);
  check('some automations off is the tag when nothing else is', homeTag(c('A', { off: 3, autos: 10 })) === 'off' && homeTag(c('A', { off: 0, autos: 10 })) === null && homeTag(c('A', { off: 0, autos: 0 })) === null);
  check('paused (the board\'s own Pause, still in effect) is said over the count, and so are a problem and a failed check', homeTag(c('A', { off: 2, autos: 2, paused: true })) === 'paused'
    && homeTag(c('A', { off: 1, autos: 2, checkBad: 1 })) === 'check' && homeTag(c('A', { off: 1, autos: 2, probs: { e: 1, w: 0 } })) === 'problem');
  const got = homeOrder([c('Some off', { off: 1, autos: 3, ran: 1 }), c('Runs', { ran: 9 }), c('Paused', { paused: true, off: 2, autos: 2 }), c('Broken', { probs: { e: 1, w: 0 } })]).map((x) => x.name).join(', ');
  check('automations off is a fact, not something pressing: its card keeps its place among the rest (by newest run)', got === 'Broken, Paused, Runs, Some off', got);
}
{
  // (0.37.0) where a function's automations stand against what's defined for them
  const now = (a, b, c) => ({ 'automation.a': a, 'automation.b': b, 'automation.c': c });
  const ref = snapOn({ items: { 'automation.a': { dom: 'automation', on: true }, 'automation.b': { dom: 'automation', on: false }, 'automation.c': { dom: 'automation', on: true }, 'script.s': { dom: 'script', on: true }, 'automation.old': { dom: 'automation' } } });
  check('0.37.0 a version says which automations were on (only automations, only where it says)', JSON.stringify(ref) === '{"automation.a":true,"automation.b":false,"automation.c":true}' && snapOn({ items: { 'automation.a': { dom: 'automation' } } }) === null && snapOn(null) === null, ref);
  // (0.37.1, N35) by the entity ids they have now: one renamed since is the version's still, one gone is left out
  const live = { 'automation.a': 'automation.a_renamed', 'automation.b': 'automation.b', 'automation.c': null };
  const byLive = snapOn({ items: { 'automation.a': { dom: 'automation', on: true }, 'automation.b': { dom: 'automation', on: false }, 'automation.c': { dom: 'automation', on: true } } }, (k) => live[k]);
  check('0.37.1 ... by the entity ids they have now: a renamed one under its new id, a gone one left out', JSON.stringify(byLive) === '{"automation.a_renamed":true,"automation.b":false}', byLive);
  const off2 = { 'automation.a_renamed': false, 'automation.b': false }, old = snapOn({ items: { 'automation.a': { dom: 'automation', on: true }, 'automation.b': { dom: 'automation', on: false } } });
  check('0.37.1 ... so one renamed since and switched off is seen to differ from the version, and can be put back as it has it',
    onState(off2, null, byLive).state === 'partly' && onState(off2, null, byLive).toRef.on.join() === 'automation.a_renamed', [onState(off2, null, byLive), onState(off2, null, old)]);
  // (0.37.2, N04) an automation off that the version doesn't have (added since) is in no arrangement it defined
  const added = { 'automation.a': true, 'automation.b': false, 'automation.c': true, 'automation.new': false };
  check('0.37.2 N04 an automation added since the version and off: partly on, not "as saved"', onState(added, null, ref).state === 'partly' && onState(Object.assign({}, added, { 'automation.new': true }), null, ref).state === 'saved' && onState(Object.assign({}, added, { 'automation.new': true }), null, ref).added === 1 && onState(off2, null, old).state === 'partly', [onState(added, null, ref), onState(off2, null, old)]);
  // (0.37.2, N46) one neither on nor off (unavailable) is left out of on and off and counted apart
  const na = onState({ 'automation.a': true, 'automation.b': null }, null, null);
  check('0.37.2 N46 an unavailable automation isn\'t counted as off: all the others on is on, and it is counted as na', na.state === 'on' && na.n === 1 && na.off === 0 && na.na === 1, na);
  check('0.37.2 N46 ... nor as still paused: a Pause is in effect while the ones known are off', onState({ 'automation.a': false, 'automation.b': null }, ['automation.a', 'automation.b'], null).state === 'paused' && homePaused(['automation.a', 'automation.b'], (k) => ({ 'automation.a': false, 'automation.b': null })[k]) && !homePaused(['automation.b'], () => null), onState({ 'automation.a': false, 'automation.b': null }, ['automation.a', 'automation.b'], null));
  const ho = homeOff(['automation.a', 'automation.b', 'automation.c'], (k) => ({ 'automation.a': false, 'automation.b': null, 'automation.c': true })[k]);
  check('0.37.2 N46 ... and the Home card counts it apart and says it, with a tag', ho.n === 2 && ho.off === 1 && ho.na === 1 && offWords(ho.off, ho.n, ho.na) === '1 of 2 automations off · 1 unavailable' && offWords(0, 2, 1) === '1 unavailable' && homeTag({ autos: 2, off: 0, na: 1 }) === 'off', [ho, offWords(ho.off, ho.n, ho.na)]);
  check('0.37.0 all on is on, whatever a version says', onState(now(true, true, true), null, ref).state === 'on' && onState(now(true, true, true), ['automation.a'], null).state === 'on');
  const paused = onState(now(false, false, false), ['automation.a', 'automation.c'], ref);
  check('0.37.0 paused is the board\'s own Pause still as it left things: all off, and what it turned off still off', paused.state === 'paused' && paused.back.join() === 'automation.a,automation.c', paused);
  const stale = onState(now(true, false, false), ['automation.a', 'automation.c'], null);
  check('0.37.0 one turned back on by hand since: no longer paused, but partly on, with what Pause turned off still to bring back', stale.state === 'partly' && stale.back.join() === 'automation.c' && stale.on === 1 && stale.off === 2, stale);
  const saved = onState(now(true, false, true), null, ref), part = onState(now(false, false, true), null, ref);
  check('0.37.0 some off as a saved version has them is that version\'s arrangement; otherwise partly on, with what it takes to be as the version',
    saved.state === 'saved' && saved.toRef.on.length === 0 && part.state === 'partly' && part.toRef.on.join() === 'automation.a' && part.toRef.off.length === 0
    && onState(now(true, true, false), null, ref).toRef.off.join() === 'automation.b', { saved, part });
  check('0.37.0 with no version that says, some off is partly on; all off with no Pause is too', onState(now(true, false, true), null, null).state === 'partly' && onState(now(false, false, false), null, null).state === 'partly'
    && onState(now(false, false, false), null, snapOn({ items: { 'automation.x': { dom: 'automation', on: true } } })).toRef === null);
}

// (0.38.0) The engine in the integration writes a value as one text and says what makes a config behave exactly as
// the board does (prints.py), character for character. One file of cases, tests/shared/prints.json, holds the two to
// the same answers (tests/backend/test_prints.py). Here: what the file says is what this side writes. (A function's
// fingerprint is the integration's alone now: its cases in that file are what the board wrote when it made them,
// so a version saved before still reads as unchanged.)
{
  const { canon, verBehaves } = require('./lib/board-lib');
  const shared = require('./shared/prints.json');
  const wrong = shared.canon.filter((c) => canon(c.v) !== c.expect).concat(shared.behaves.filter((c) => verBehaves(c.cfg) !== c.expect));
  check('0.38.0 the cases shared with the engine: one text for a value, what makes a config behave', wrong.length === 0 && shared.canon.length > 25 && shared.behaves.length >= 5, wrong);
}

{
  // (0.38.0rc10, R9-01) a pause someone holds with nothing waiting (a version from Home Assistant turned it all off) is
  // paused, on the Home card and for the toolbar, until its Resume; one listed and on again is not
  const isOn = (id) => ({ 'automation.a': false, 'automation.b': false, 'automation.c': true })[id];
  check('0.38.0rc10 held with nothing listed is paused on the Home card', homePaused([], isOn, ['maintenance']) === true && homePaused(undefined, isOn, ['maintenance']) === true);
  check('0.38.0rc10 ... held, and one it listed on again, is not', homePaused(['automation.c'], isOn, ['maintenance']) === false);
  check('0.38.0rc10 ... and no holds: as before', homePaused([], isOn, []) === false);
  const now = { 'automation.a': false, 'automation.b': false };
  check('0.38.0rc10 the toolbar: held with nothing listed is paused, so Resume ends it', onState(now, [], null, ['maintenance']).state === 'paused' && onState(now, [], null, []).state !== 'paused');
}
