// Merging in Sort into functions (0.39.0b4, lib/merge.js): what ticked rows can become, and what of the board's own data goes
// with a function merged into another.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

check('kind: fewer than two is nothing to merge', L.mergeKind([]) === 'none' && L.mergeKind([{ fn: 'a' }]) === 'none' && L.mergeKind(null) === 'none');
check('kind: new groups only become one group, still to be imported', L.mergeKind([{ fn: null }, { fn: null }, { fn: null }]) === 'groups');
check('kind: one function and groups: the groups join it', L.mergeKind([{ fn: null }, { fn: 'sec' }]) === 'into' && L.mergeKind([{ fn: 'sec' }, { fn: null }, { fn: null }]) === 'into');
check('kind: two functions, with or without groups: one stays', L.mergeKind([{ fn: 'a' }, { fn: 'b' }]) === 'functions' && L.mergeKind([{ fn: 'a' }, { fn: null }, { fn: 'b' }]) === 'functions');

const ck = (id, name) => ({ id, name, at: 1, items: [], start: {}, steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'light.x', state: 'on' }] });
const R1 = { k: 'apart', id: 'light.a', is: 'on', other: 'input_boolean.away', otherIs: 'on', secs: 5 }, R2 = { k: 'apart', id: 'lock.door', is: 'unlocked', other: 'input_boolean.night', otherIs: 'on', secs: 60 };
const into = { layout: { nodes: { 'automation.a': { x: 10, y: 20 } }, frames: [{ id: 'f1', title: 'Mine', x: 0, y: 0, w: 300, h: 200 }], notes: [], pins: [{ k: 'automation.a', sig: 's1', g: 'g1' }], panel: { groups: [{ id: 'g1', name: 'Timing' }] }, dismissed: [{ k: 'missing|light.gone', at: 1 }], dir: 'LR' },
  checks: [ck('c1', 'Morning'), L.fnRulesRecord([R1], 7)] };
const door = { name: 'Front door', layout: { nodes: { 'automation.lock': { x: 500, y: 500 } }, frames: [{ id: 'f9', title: 'Theirs', x: 0, y: 0, w: 300, h: 200 }], notes: [{ id: 'n1', text: 'check the latch', x: 0, y: 0, w: 240 }, { id: 'n2', text: '  ', x: 0, y: 0, w: 240 }],
  pins: [{ k: 'automation.lock', sig: 's2', g: 'gx', link: 'l1', name: 'Delay' }, { k: 'automation.a', sig: 's1' }], panel: { groups: [{ id: 'gx', name: 'Theirs' }], presets: [{ id: 'p1', name: 'Away', vals: [] }] }, dismissed: [{ k: 'missing|light.gone', at: 2 }, { k: 'quiet|automation.lock', at: 3 }] },
  checks: [ck('c1', 'Morning'), ck('c2', 'Locks at ten'), L.fnRulesRecord([R1, R2], 9)] };
const drive = { name: 'Driveway', layout: {}, checks: [ck('c2', 'morning')] };
const m = L.mergeBoard(into, [door, drive], (i) => 'from-' + i);
const names = m.checks.filter((c) => c.id !== L.FN_RULES_ID).map((c) => [c.id, c.name]);
check('board: every saved check comes over, the one that stays first; an id two had is told apart', JSON.stringify(names.map((x) => x[0])) === JSON.stringify(['c1', 'c1-2', 'c2', 'c2-2']), names);
check('board: ... and a check named like one that is there says whose it was', JSON.stringify(names.map((x) => x[1])) === JSON.stringify(['Morning', 'Morning (Front door)', 'Locks at ten', 'morning (Driveway)']), names);
const rules = m.checks.find((c) => c.id === L.FN_RULES_ID);
check('board: the functions\' own rules are one record: a rule both had is kept once, as the rules\' record is kept', !!rules && rules.expect.length === 2 && L.canon(rules.expect) === L.canon([R1, R2]) && rules.at === 7 && Array.isArray(rules.steps), rules);
check('board: pinned values come over under a group named for where they came from; one pinned in both is pinned once', m.layout.pins.length === 2 && m.layout.pins[1].k === 'automation.lock' && m.layout.pins[1].g === 'from-0' && m.layout.pins[1].name === 'Delay' && !m.layout.pins[1].link && L.canon(m.layout.panel.groups) === L.canon([{ id: 'g1', name: 'Timing' }, { id: 'from-0', name: 'Front door' }]), m.layout);
check('board: what was dismissed in Problems stays dismissed, said once', m.layout.dismissed.length === 2 && m.layout.dismissed[0].at === 1 && m.layout.dismissed[1].k === 'quiet|automation.lock', m.layout.dismissed);
check('board: the layout that stays is as it was: its places, frames and direction; the others\' places don\'t come', L.canon(m.layout.nodes) === L.canon(into.layout.nodes) && m.layout.frames.length === 1 && m.layout.frames[0].id === 'f1' && m.layout.dir === 'LR', m.layout);
check('board: what came from each is counted', L.canon(m.came) === L.canon([{ name: 'Front door', checks: 2, rules: 1, pins: 1, dismissed: 1 }, { name: 'Driveway', checks: 1, rules: 0, pins: 0, dismissed: 0 }]), m.came);
check('board: ... and what can\'t come is said: frames, notes with words in them, presets; nothing of one that had none', L.canon(m.left) === L.canon([{ name: 'Front door', frames: 1, notes: 1, presets: 1 }]), m.left);
check('board: what was handed in isn\'t changed', into.checks.length === 2 && into.layout.pins.length === 1 && door.layout.pins[0].g === 'gx' && !into.layout.panel.groups[1]);
const bare = L.mergeBoard({ layout: {}, checks: [] }, [{ name: 'B', layout: {}, checks: [] }]);
check('board: two with nothing kept make nothing: no empty rules record, no empty lists', bare.checks.length === 0 && !bare.layout.pins && !bare.layout.panel && !bare.layout.dismissed && bare.left.length === 0, bare);
const two = L.mergeBoard({ layout: {}, checks: [] }, [{ name: 'B', layout: { pins: [{ k: 'a', sig: 's' }] }, checks: [] }, { name: 'C', layout: { pins: [{ k: 'b', sig: 's' }] }, checks: [] }]);
check('board: each function merged in has a group of its own', two.layout.panel.groups.length === 2 && two.layout.panel.groups[0].id !== two.layout.panel.groups[1].id && two.layout.pins[1].g === two.layout.panel.groups[1].id, two.layout);
