// Merging in Sort into functions (lib/merge.js): what a set of ticked rows can become. (What merging functions comes to, and doing it,
// is the integration's: tests/backend/test_merging.py and tests/core/merge.test.js.) Run: node --test tests/merge.test.js
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

check('kind: fewer than two is nothing to merge', L.mergeKind([]) === 'none' && L.mergeKind([{ fn: 'a' }]) === 'none' && L.mergeKind(null) === 'none');
check('kind: new groups only become one group, still to be imported', L.mergeKind([{ fn: null }, { fn: null }, { fn: null }]) === 'groups');
check('kind: one function and groups: the groups join it', L.mergeKind([{ fn: null }, { fn: 'sec' }]) === 'into' && L.mergeKind([{ fn: 'sec' }, { fn: null }, { fn: null }]) === 'into');
check('kind: two functions, with or without groups: one stays', L.mergeKind([{ fn: 'a' }, { fn: 'b' }]) === 'functions' && L.mergeKind([{ fn: 'a' }, { fn: null }, { fn: 'b' }]) === 'functions');
