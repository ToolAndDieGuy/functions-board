// The Home page's rules (0.37.0, lib/home.js). Run: node --test tests/home.test.js
//   one tag a card, the most pressing; the cards' order
const { homeTag, homeOrder, homePaused, homeOff, offWords } = require('./lib/board-lib');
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
