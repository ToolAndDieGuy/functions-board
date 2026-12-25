// Find or do anything (0.39.0, lib/palette.js): what fits what is typed, best first.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const fn = (name, more) => ({ kind: 'fn', name, more }), act = (name, more) => ({ kind: 'act', name, more }), page = (name) => ({ kind: 'page', name }), thing = (name, more, rank = 0) => ({ kind: 'thing', name, more, rank });
const rows = [thing('Night light', 'automation.night_light'), fn('Night lights'), act('History: what ran', 'the night before'), page('Home health'), thing('Hall lamp', 'light.hall night', 4), thing('Fortnight timer', 'timer.x', 2), thing('Light night', 'x')];
const names = (q, max) => L.palFind(q, rows, max).map((r) => r.name);
check('a name that begins so comes first, a function before a thing', names('night').slice(0, 2).join() === 'Night lights,Night light', names('night'));
check('... then a word of the name, then inside a word, then only what else is known of it', names('night').slice(2).join() === 'Light night,Fortnight timer,History: what ran,Hall lamp', names('night'));
check('every word has to be there, in any order', names('light nig').join() === 'Light night,Night lights,Night light,Hall lamp' && names('night garage').length === 0, names('light nig'));
check('nothing typed finds nothing; at most as many as asked', names('  ').length === 0 && names('night', 2).length === 2);
check('the functions opened last: newest first, once each, five and the open one', L.palRecent(['a', 'b', 'c', 'd', 'e', 'f'], 'c').join() === 'c,a,b,d,e,f' && L.palRecent(['a', 'b', 'c', 'd', 'e', 'f'], 'g').join() === 'g,a,b,c,d,e' && L.palRecent(undefined, 'a').join() === 'a');
