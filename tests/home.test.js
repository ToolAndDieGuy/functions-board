// The Home page's rules (0.37.0, lib/home.js). Run: node --test tests/home.test.js
//   one tag a card, the most pressing; the cards' order
const { homeTag, homeOrder, homePaused } = require('./lib/board-lib');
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
