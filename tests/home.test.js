// The Home page's rules (0.37.0, lib/home.js). Run: node --test tests/home.test.js
//   one tag a card, the most pressing; the cards in the order the person chose, and the orders they made
const { homeTag, homeOrder, homeGroups, homeCustom, homeOrderSave, homeOrderDrop, homeOrderName, cleanHomeView, homeOff, offWords, snapOn, onState } = require('./lib/board-lib');
const { check } = require('./lib/check');
const c = (name, o = {}) => Object.assign({ label: name.toLowerCase(), name, probs: null, paused: false, ran: null }, o);

check('a card with nothing to say has no tag', homeTag(c('A')) === null && homeTag(c('A', { probs: { e: 0, w: 0 } })) === null && homeTag(null) === null);
check('something broken is the tag, over a check that failed and over paused', homeTag(c('A', { probs: { e: 2, w: 0 }, checkFailed: 1, paused: true })) === 'problem');
check('a check that didn\'t pass is the tag over paused', homeTag(c('A', { checkFailed: 1, paused: true })) === 'check');
check('paused is the tag when nothing else is', homeTag(c('A', { paused: true })) === 'paused');
// 0.39.0b8 one answer to "does it need a look": the count, its filter, the order, the tag and the red of a figure all go by it
{
  const L = require('./lib/board-lib');
  const all = c('A', { probs: { e: 2, w: 3 }, runBad: 1, checkFailed: 4, paused: true });
  check('0.39.0b8 what a function needs a look for: broken, a last run that failed, a check that fails or can\'t say, worth a look, in that order', L.homeNeeds(all).map((x) => x.k + x.n).join() === 'problem2,run1,check4,look3' && !L.homeNeeds(null).length && !L.homeNeeds(c('A', { paused: true, off: 1, autos: 2 })).length, L.homeNeeds(all));
  const some = [c('A', { probs: { e: 1, w: 0 } }), c('B', { runBad: 1 }), c('C', { checkFailed: 1 }), c('D', { probs: { e: 0, w: 3 }, paused: true }), c('E', { paused: true }), c('F')];
  check('0.39.0b8 every function the count has wears its reason, and one it hasn\'t never does', some.map((x) => String(homeTag(x))).join() === 'problem,run,check,look,paused,null' && L.homeFilter(some, 'review').map((x) => x.name).join('') === 'ABCD', some.map(homeTag));
}
// 0.38.0: the cards in the order the person chose, A to Z to start with; what is alike by name
const names = (cards, by, order) => homeOrder(cards, by, order).map((x) => x.name).join(' ');
{
  const cards = [c('Zed', { ran: 5, size: 2, changed: 9, areas: ['Yard'], probs: { e: 0, w: 4 } }), c('alpha', { ran: 900, size: 2, changed: null, areas: [], probs: null }),
    c('Fn 10', { ran: null, size: 30, changed: 5, areas: ['Attic', 'Yard'], probs: { e: 1, w: 0 }, paused: true }), c('Fn 2', { ran: 50, size: 1, changed: 70, areas: ['Yard'], probs: { e: 3, w: 0 } }), c('Mid', { ran: 50, checkFailed: 1 })];
  check('0.38.0 A to Z whatever the case, 2 before 10, and nothing pressing goes ahead', names(cards, 'name') === 'alpha Fn 2 Fn 10 Mid Zed' && names(cards) === names(cards, 'name') && names(cards, 'nonsense') === names(cards, 'name'), names(cards, 'name'));
  check('0.38.0 problems: most errors first, then (0.39.0b8) a last run that failed, a check that didn\'t pass, most worth a look, the rest by name', names(cards, 'prob') === 'Fn 2 Fn 10 Mid Zed alpha' && names(cards.concat(c('Run', { runBad: 1 })), 'prob') === 'Fn 2 Fn 10 Run Mid Zed alpha', names(cards, 'prob'));
  check('0.38.0 area: by the first area\'s name, those with none last', names(cards, 'area') === 'Fn 10 Fn 2 Zed alpha Mid', names(cards, 'area'));
  check('0.38.0 size: the biggest first', names(cards, 'size').startsWith('Fn 10 alpha Zed Fn 2'), names(cards, 'size'));
  check('0.38.0 recently ran: the newest run first, never run last', names(cards, 'ran') === 'alpha Fn 2 Mid Zed Fn 10', names(cards, 'ran'));
  check('0.38.0 recently changed: the newest first, not known last', names(cards, 'changed') === 'Fn 2 Zed Fn 10 alpha Mid', names(cards, 'changed'));
  check('0.38.0 an order of their own: as arranged, a function it doesn\'t have after, by name', names(cards, 'oabc', ['zed', 'gone', 'mid']) === 'Zed Mid alpha Fn 2 Fn 10', names(cards, 'oabc', ['zed', 'gone', 'mid']));
  check('the list handed in is left as it was', cards[0].name === 'Zed' && cards.length === 5 && homeOrder(null).length === 0);
  const g = homeGroups(homeOrder(cards, 'area'), 'area').map((x) => (x.area || '-') + ':' + x.cards.length).join(' ');
  check('0.38.0 by area, each area is a group with its functions, none last; any other order is one group', g === 'Attic:1 Yard:2 -:2' && homeGroups(cards, 'size').length === 1 && homeGroups(cards, 'size')[0].area === undefined, g);
}
{
  // what is kept, made sound
  const v = cleanHomeView({ sort: 'o1', orders: [{ id: 'o1', name: '  Mine ', order: ['a', 'a', 5, 'b'] }, { id: 'o1', name: 'twice' }, { id: 'x"><b>', name: 'bad' }, null, { id: 'o2' }] });
  check('0.38.0 orders as kept are made sound: one of an id, sound ids, names and labels', v.sort === 'o1' && v.orders.length === 2 && v.orders[0].name === 'Mine' && v.orders[0].order.join() === 'a,b' && v.orders[1].name === 'Custom' && v.orders[1].order.length === 0, v);
  check('0.38.0 nothing kept, or an order that is gone, is A to Z', cleanHomeView(null).sort === 'name' && cleanHomeView({ sort: 'o9', orders: [] }).sort === 'name' && cleanHomeView({ sort: 'ran' }).sort === 'ran');
  let w = cleanHomeView(null);
  const got = [];
  for (let i = 0; i < 10; i++) { const n = homeOrderName(w); got.push(n); w = homeOrderSave(w, { id: 'o' + i, name: n, order: ['a'] }); }
  check('0.38.0 orders are named Custom, Custom 2 and on, and the one saved is the one showing', got.slice(0, 3).join() === 'Custom,Custom 2,Custom 3' && w.sort === 'o9' && homeCustom(w).name === 'Custom 10', [got, w.sort]);
  check('0.38.0 ten at most: an eleventh isn\'t saved, one of the ten still can be', homeOrderSave(w, { id: 'onew', name: 'x', order: [] }) === null && homeOrderSave(w, { id: 'o3', name: 'Renamed', order: ['b'] }).orders[3].name === 'Renamed' && w.orders[3].name === 'Custom 4');
  const d = homeOrderDrop(w, 'o9'), k = homeOrderDrop(w, 'o2');
  check('0.38.0 one deleted leaves A to Z when it was showing, and the one showing when it wasn\'t', d.sort === 'name' && d.orders.length === 9 && k.sort === 'o9' && homeCustom(d) === null, [d.sort, k.sort]);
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
    && homeTag(c('A', { off: 1, autos: 2, checkFailed: 1 })) === 'check' && homeTag(c('A', { off: 1, autos: 2, probs: { e: 1, w: 0 } })) === 'problem');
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
  const ho = homeOff(['automation.a', 'automation.b', 'automation.c'], (k) => ({ 'automation.a': false, 'automation.b': null, 'automation.c': true })[k]);
  check('0.37.2 N46 ... and the Home card counts it apart and says it, with a tag', ho.n === 2 && ho.off === 1 && ho.na === 1 && offWords(ho.off, ho.n, ho.na) === '1 of 2 automations off · 1 unavailable' && offWords(0, 2, 1) === '1 unavailable' && homeTag({ autos: 2, off: 0, na: 1 }) === 'off', [ho, offWords(ho.off, ho.n, ho.na)]);
  check('0.37.0 all on is on, whatever a version says', onState(now(true, true, true), null, ref).state === 'on');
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
  const { canon, textMark, verBehaves } = require('./lib/board-lib');
  const shared = require('./shared/prints.json');
  const wrong = shared.canon.filter((c) => canon(c.v) !== c.expect).concat(shared.behaves.filter((c) => verBehaves(c.cfg) !== c.expect));
  check('0.39.0b11 ... and the short mark of a text, which says what a check was run on', shared.marks.length >= 6 && shared.marks.every((c) => textMark(c.text) === c.expect), shared.marks.filter((c) => textMark(c.text) !== c.expect));
  check('0.38.0 the cases shared with the engine: one text for a value, what makes a config behave', wrong.length === 0 && shared.canon.length > 25 && shared.behaves.length >= 5, wrong);
}

{
  // (0.38.0rc11) one rule in two languages: what the toolbar and the Home card say and what the Status entity says are
  // held to one table (tests/backend/test_status.py holds the integration's side)
  const { cases } = require('./shared/status.json');
  const wrong = cases.filter((x) => onState(x.now, { paused: x.held, waiting: [] }, x.ref).state !== x.board).map((x) => [x.name, onState(x.now, { paused: x.held, waiting: [] }, x.ref).state]);
  check('0.38.0rc11 where a function\'s automations stand, as the table shared with the integration has it', !wrong.length && cases.length > 12, wrong);
  const r = onState({ 'automation.a': false, 'automation.b': true, 'automation.c': null }, { paused: true, waiting: ['automation.a', 'automation.c'] }, null);
  check('0.38.0rc11 paused: what its Resume turns on is what the integration says waits and is off', r.state === 'paused' && r.back.join() === 'automation.a', r);
  check('0.38.0rc11 ... and not paused, nothing is its Resume\'s, whatever waits', onState({ 'automation.a': false }, { paused: false, waiting: ['automation.a'] }, null).back.length === 0);
}

// 0.39.0b6 the counts at the head of Home: each is a filter, by the rule that counted it
{
  const L = require('./lib/board-lib');
  const cards = [
    { name: 'Garage', probs: { e: 0, w: 0 }, paused: false, checks: 2 },
    { name: 'Morning', probs: { e: 1, w: 0 }, paused: true, checks: 0 },
    { name: 'Furnace', probs: { e: 0, w: 2 }, paused: false, checks: 0 },
    { name: 'Porch', probs: null, checkFailed: 1, paused: false, checks: 3 },
    { name: 'Attic', probs: { e: 0, w: 0 }, paused: true, checks: 1 },
  ];
  const of = (k) => L.homeFilter(cards, k).map((c) => c.name).join();
  check('0.39.0b6 Home\'s counts: all of them, what needs a look (a problem, a thing worth a look, a check that fails), paused; (0.39.0b8) none of functions without checks', JSON.stringify(L.homeCounts(cards)) === JSON.stringify({ all: 5, review: 3, paused: 2 }), L.homeCounts(cards));
  check('0.39.0b6 ... and each count is the number of cards its filter shows, in the order they were', of('all') === 'Garage,Morning,Furnace,Porch,Attic' && of('review') === 'Morning,Furnace,Porch' && of('paused') === 'Morning,Attic' && L.HOME_FILTERS.every((k) => L.homeFilter(cards, k).length === L.homeCounts(cards)[k]));
  check('0.39.0b6 a filter nobody knows shows everything, and no cards is no cards', of('stars') === of('all') && L.homeFilter(null, 'paused').length === 0 && L.homeCounts([]).all === 0);
}

// 0.39.0b6 Home as cards or as rows: the person's choice, one for each width of screen
{
  const L = require('./lib/board-lib');
  const ui = { homeView: { wide: 'rows', narrow: 'table' } };
  check('0.39.0b6 Home is cards until rows are chosen, for that width of screen only; a view nobody knows reads as none chosen', L.homeView(ui, 'wide') === 'rows' && L.homeView(ui, 'card') === 'cards' && L.homeView({}, 'wide') === 'cards' && L.homeView(null, 'wide') === 'cards' && L.homeView({ homeView: { wide: 'table' } }, 'wide') === 'cards', ui);
  check('0.39.0b8 ... and on a phone it is rows until cards are chosen there', L.homeView(ui, 'narrow') === 'rows' && L.homeView(null, 'narrow') === 'rows' && L.homeView({ homeView: { narrow: 'cards' } }, 'narrow') === 'cards');
  const set = L.homeViewSet(ui, 'narrow', 'rows');
  check('0.39.0b6 choosing one keeps the other widths\' choices, in a new record; a view nobody knows changes nothing', set.narrow === 'rows' && set.wide === 'rows' && set !== ui.homeView && ui.homeView.narrow === 'table' && L.homeViewSet(ui, 'wide', 'table') === ui.homeView && JSON.stringify(L.homeViewSet(null, 'wide', 'rows')) === '{"wide":"rows"}', set);
}

// 0.39.0b7 the figures on a card: what was worked out, and nothing for what wasn't
{
  const L = require('./lib/board-lib');
  const a = { ran: 18, failed: 1, stopped: 4, more: true }, say = (c, got) => L.cardFigures(c, got).map((f) => (f.v == null ? '-' : f.v) + (f.more ? '+' : '') + (f.of ? '/' + f.of : '') + (f.bad ? '!' : '') + (f.warn ? '?' : '')).join(' ');
  const c = { autos: 2, na: 0, checks: 3, checkOk: 2, checkFailed: 1, runBad: 1 };
  check('0.39.0b7 a card\'s figures: runs, failed (marked), stopped (more than counted), checks passed of all', say(c, { a, days: 14 }) === '18 1! 4+ 2/3!', say(c, { a, days: 14 }));
  check('0.39.0b8 ... runs that failed and one since that didn\'t are a number like the others', say(Object.assign({}, c, { runBad: 0 }), { a, days: 14 }) === '18 1 4+ 2/3!', say(Object.assign({}, c, { runBad: 0 }), { a, days: 14 }));
  check('0.39.0b7 ... none failed isn\'t marked, and checks never run are only counted', say({ autos: 1, checks: 3 }, { a: { ran: 0, failed: 0, stopped: 0, more: true }, days: 3 }) === '0 0 0 3', say({ autos: 1, checks: 3 }, { a: { ran: 0, failed: 0, stopped: 0, more: true }, days: 3 }));
  const trend = (t) => L.cardFigures(c, { a, days: 14, trend: t })[0].trend;
  check('0.39.0b7 ... and whether the runs are clearly more or fewer lately; about the same says nothing', trend('up') === 'up' && trend('down') === 'down' && trend('same') === null && trend(null) === null);
  const no = [say({ autos: 2, checks: 0 }, { wait: true }), say({ autos: 2, checks: 0 }, { a, days: 0 }), say({ autos: 0, na: 0, checks: 0 }, { a, days: 14 })];
  check('0.39.0b7 ... what nobody worked out is no figure, never 0: not read yet, nothing counted yet, no automations to count', no.every((x) => x === '- - -'), no);
  check('0.39.0b8 ... and the checks are a figure only on a function that has any', L.cardFigures({ autos: 1, checks: 0 }, { a, days: 14 }).map((f) => f.k).join() === 'runs,failed,stopped' && L.cardFigures({ autos: 1, checks: 1 }, { wait: true }).map((f) => f.k).join() === 'runs,failed,stopped,checks');
}
// 0.39.0b9 a function's saved checks in words, as they stand now
{
  const { checkWords, cardFigures } = require('./lib/board-lib');
  const w = (checks, checkOk, checkFailed, checkUnsure) => checkWords({ checks, checkOk, checkFailed, checkUnsure }), fig = (checks, checkOk, checkFailed) => { const f = cardFigures({ autos: 1, checks, checkOk, checkFailed }, null).find((x) => x.k === 'checks'); return f.v + '/' + f.of + (f.bad ? '!' : f.warn ? '?' : ''); };
  check('0.39.0b9 all passed, some failed, some couldn\'t tell, none run yet', w(2, 2, 0, 0) === '2 checks passed' && w(1, 1, 0, 0) === '1 check passed' && w(2, 1, 1, 0) === '1 of 2 checks failed' && w(3, 1, 1, 1) === '1 of 3 checks failed' && w(2, 0, 0, 1) === "1 of 2 checks couldn't tell, 1 not run since it changed" && w(1, 0, 1, 0) === 'Its check failed' && w(2, 0, 0, 0) === '2 saved checks' && w(0, 0, 0, 0) === '');
  check('0.39.0b9 ... one added since the other was run isn\'t passed: it hasn\'t been run', w(2, 1, 0, 0) === '1 of 2 checks passed, 1 not run since it changed' && fig(2, 1, 0) === '1/2' && fig(2, 2, 0) === '2/2' && fig(2, 1, 1) === '1/2!' && cardFigures({ autos: 1, checks: 1, checkUnsure: 1 }, null).find((x) => x.k === 'checks').warn && fig(2, 0, 0) === '2/null', [w(2, 1, 0, 0), fig(2, 1, 0)]);
}
// 0.39.0b10 a failed check is said as that, not as a problem beside it
{
  const { homeNeeds } = require('./lib/board-lib');
  const both = homeNeeds({ probs: { e: 1, w: 1, ce: 1, cw: 1 }, checkFailed: 1, checkUnsure: 1 }), mixed = homeNeeds({ probs: { e: 2, w: 0, ce: 1, cw: 0 }, checkFailed: 1 }), unsure = homeNeeds({ probs: { e: 0, w: 1, ce: 0, cw: 1 }, checkUnsure: 1 });
  check('0.39.0b10 a check that failed is counted once, as a check; what else is broken comes before it', both.map((x) => x.k + x.n).join() === 'check2' && mixed.map((x) => x.k + x.n).join() === 'problem1,check1', [both, mixed]);
  check('0.39.0b10 ... red for one that failed, amber for one that can\'t say', (both[0] || {}).tone === 'red' && (unsure[0] || {}).tone === 'amber', [both, unsure]);
}
