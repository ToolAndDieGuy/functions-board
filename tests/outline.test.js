// The outline (0.37.0, lib/outline.js): which heading each piece of a function comes under, the rows' order, and
// what a search finds.
const { outlineGroups, outlineSort, outlineFind, outlineSections, OUTLINE_GROUPS, OUTLINE_SORTS } = require('./lib/board-lib');
const { check } = require('./lib/check');

const N = (key, kind = 'member') => ({ key, kind, domain: key.includes(':') ? key.split(':')[0] : key.split('.')[0], name: key });
const E = (from, to, role) => ({ from, to, role });

{
  // a garage: the door starts a timer; the timer's end and a switch decide; the cover is closed and a phone told
  const nodes = [N('cover.door', 'outside'), N('automation.start'), N('timer.open'), N('automation.left_open'), N('input_boolean.auto'), N('script.close'), N('service:notify.phone', 'outside'), N('event:timer.finished', 'outside'),
    N('script.shared', 'outside'),
    N('sensor.spare'), N('device:abc'), N('automation.related', 'suggest'), N('light.elsewhere', 'outside'), N('nodered:flow1', 'nodered'), N('tool:t1', 'tool')];
  const edges = [E('cover.door', 'automation.start', 'trigger'), E('automation.start', 'timer.open', 'action'), E('timer.open', 'automation.left_open', 'trigger'),
    E('input_boolean.auto', 'automation.left_open', 'condition'), E('automation.left_open', 'script.close', 'call'), E('script.close', 'cover.door', 'action'),
    E('script.close', 'service:notify.phone', 'action'), E('event:timer.finished', 'automation.left_open', 'trigger'), E('automation.left_open', 'script.shared', 'call'),
    E('sensor.spare', 'automation.related', 'trigger'), E('automation.related', 'light.elsewhere', 'action'), E('tool:t1', 'sensor.spare', 'tool'), E('nodered:flow1', 'device:abc', 'action')];
  const g = outlineGroups(nodes, edges);
  check('an automation or a script is logic, whatever its arrows', g.get('automation.start') === 'logic' && g.get('automation.left_open') === 'logic' && g.get('script.close') === 'logic', [...g]);
  check('what the function only reads is an input: a switch it checks, an event that starts it', g.get('input_boolean.auto') === 'in' && g.get('event:timer.finished') === 'in', [...g]);
  check('what it only changes is an output: an action it calls', g.get('service:notify.phone') === 'out', [...g]);
  check('what it both changes and reads is in the middle: a timer one automation starts and another waits for, a door it watches and closes', g.get('timer.open') === 'mid' && g.get('cover.door') === 'mid', [...g]);
  check('a piece none of the function\'s own arrows touch is not wired: one only something outside reads, one only a test button or a flow points at',
    g.get('sensor.spare') === 'loose' && g.get('device:abc') === 'loose', [...g]);
  check('what is on the board beside the function comes under Related: a related automation, a Node-RED flow, and an outside item only they use',
    g.get('automation.related') === 'related' && g.get('light.elsewhere') === 'related' && g.get('nodered:flow1') === 'related', [...g]);
  check('an outside item (named by the logic, without the label) is an input, an output or in the middle like a member: a door, an action, an event, a script it runs',
    g.get('cover.door') === 'mid' && g.get('service:notify.phone') === 'out' && g.get('event:timer.finished') === 'in' && g.get('script.shared') === 'out', [...g]);
  check('a test button or a monitor is no row', !g.has('tool:t1') && g.size === nodes.length - 1, g.size);
  check('with no arrows shown (all filtered out) everything but the logic is not wired', (() => { const x = outlineGroups(nodes.slice(0, 4), []); return x.get('timer.open') === 'loose' && x.get('automation.start') === 'logic' && x.get('cover.door') === 'related'; })());
  check('nothing handed over is nothing', outlineGroups(null, null).size === 0 && outlineGroups([], undefined).size === 0);
}

{
  const rows = [{ key: 'light.b', name: 'Beta 10', group: 'out', prob: 0, at: 300 }, { key: 'automation.a', name: 'alpha', group: 'logic', prob: 2, at: 100 }, { key: 'sensor.c', name: 'Beta 9', group: 'in', prob: 1, at: null },
    { key: 'timer.d', name: 'Delta', group: 'mid', prob: 0, at: 200 }, { key: 'x.e', name: 'Echo', group: 'related', prob: 2, at: 50 }, { key: 'x.f', name: 'echo', group: 'loose', prob: 0, at: null }];
  const keys = (l) => l.map((r) => r.key).join();
  check('by role: the headings\' order (inputs, logic, in the middle, outputs, not wired, related), each by name', keys(outlineSort(rows, 'role')) === 'sensor.c,automation.a,timer.d,light.b,x.f,x.e', keys(outlineSort(rows, 'role')));
  check('by name: A to Z with case aside and numbers as numbers (Beta 9 before Beta 10), the same name by its entity ID', keys(outlineSort(rows, 'name')) === 'automation.a,sensor.c,light.b,timer.d,x.e,x.f', keys(outlineSort(rows, 'name')));
  check('problems first: errors, then what\'s worth a look, then the rest in the headings\' order', keys(outlineSort(rows, 'problems')) === 'automation.a,x.e,sensor.c,timer.d,light.b,x.f', keys(outlineSort(rows, 'problems')));
  check('newest first: by when each last changed or ran, what has no time last (by name)', keys(outlineSort(rows, 'recent')) === 'light.b,timer.d,automation.a,x.e,sensor.c,x.f', keys(outlineSort(rows, 'recent')));
  check('an order it doesn\'t know is by role, and the list handed over is left as it was', keys(outlineSort(rows, 'sideways')) === keys(outlineSort(rows, 'role')) && rows[0].key === 'light.b' && outlineSort(null, 'name').length === 0);
  check('the orders on offer, by role first', OUTLINE_SORTS.join() === 'role,name,problems,recent' && OUTLINE_GROUPS.join() === 'in,logic,mid,out,loose,related');
  check('a search finds every word typed, in the name or the entity ID, in any order, case aside', keys(outlineFind(rows, 'BETA light')) === 'light.b' && keys(outlineFind(rows, 'echo')) === 'x.e,x.f' && keys(outlineFind(rows, '9 beta')) === 'sensor.c');
  check('... and in the row\'s kind word', keys(outlineFind(rows.map((r) => Object.assign({ text: r.group === 'logic' ? 'Automation' : 'Helper' }, r)), 'automation')) === 'automation.a');
  check('nothing typed (or only spaces) finds everything; what matches nothing finds none', outlineFind(rows, '  ').length === 6 && outlineFind(rows, '').length === 6 && outlineFind(rows, 'zulu').length === 0 && outlineFind(null, 'a').length === 0);
  const sec = outlineSections(outlineSort(rows, 'role'));
  check('under their headings: each heading with its rows in order, none empty', sec.map((s) => s.group + ':' + s.rows.length).join() === 'in:1,logic:1,mid:1,out:1,loose:1,related:1'
    && outlineSections(rows.filter((r) => r.group === 'logic' || r.group === 'out')).map((s) => s.group).join() === 'logic,out' && outlineSections(null).length === 0);
}
