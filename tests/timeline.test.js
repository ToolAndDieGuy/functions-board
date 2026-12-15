// The timeline (0.37.0, lib/timeline.js): every list of what happened as one kind of row; the tabs; what led to a
// row; what a chain lights on the board; stepping through a list.
const { tlFromRun, tlFromDebug, tlFromSandbox, tlFromCause, tlFilter, tlCounts, tlChain, tlDebugChain, tlLit, tlLitAt, tlStep, TL_KINDS, TL_FILTERS } = require('./lib/board-lib');
const { check } = require('./lib/check');

{
  // stored runs, as trace/list gives them (with the box's key put on)
  const at = '2026-12-01T19:42:10.000Z';
  const run = (o) => Object.assign({ domain: 'automation', item_id: '2001', run_id: 'r1', key: 'automation.left_open', timestamp: { start: at }, state: 'stopped', script_execution: 'finished' }, o);
  const rows = [run({}), run({ run_id: 'r2', state: 'running', script_execution: null }), run({ run_id: 'r3', script_execution: 'error', error: 'boom' }), run({ run_id: 'r4', script_execution: 'failed_conditions' }),
    run({ run_id: 'r5', script_execution: 'timeout' }), run({ run_id: 'r6', script_execution: 'finished', error: 'late' }), run({ run_id: 'r7', script_execution: 'failed_single' })].map(tlFromRun);
  check('a stored run is a run row about its box, at the time it started, with an id of its own', rows[0].kind === 'run' && rows[0].key === 'automation.left_open' && rows[0].t === Date.parse(at) && new Set(rows.map((r) => r.id)).size === 7 && rows[0].from.run_id === 'r1', rows[0]);
  check('its tone is how it ended: finished, still going, an error (also one reported beside "finished"), conditions not met or skipped, timed out', rows.map((r) => r.tone).join() === 'ok,run,err,muted,warn,err,muted', rows.map((r) => r.tone));
  check('a run with no time or id still makes a row', (() => { const r = tlFromRun({ domain: 'script', item_id: 'x', key: null }, 4); return r.id === 'run:4' && r.t === 0 && r.key === null && r.tone === 'ok'; })());
}

{
  // the debugger's rows
  const d = [{ id: 'st:1', kind: 'state', t: 10, key: 'cover.door', state: 'open' }, { id: 'run:1', kind: 'run', t: 20, key: 'automation.start', state: 'running' }, { id: 'run:2', kind: 'run', t: 21, key: 'automation.left', nt: true },
    { id: 'run:3', kind: 'run', t: 22, key: 'automation.a', state: 'stopped', exec: 'error', err: 'x' }, { id: 'run:4', kind: 'run', t: 23, key: 'automation.a', state: 'stopped', exec: 'finished' }, { id: 'call:1', kind: 'call', t: 24, svc: 'light.turn_on', ents: ['light.a'] },
    { id: 'log:1', kind: 'log', t: 25, key: 'light.a', text: 'x' }, { id: 'test:1', kind: 'test', t: 26 }, { id: 'watch:1', kind: 'watch', t: 27 }, { id: 'note:1', kind: 'note', t: 28, text: 'Recording again' }, { id: 'odd:1', kind: 'something', t: 29 }];
  const rows = d.map(tlFromDebug);
  check('the debugger\'s rows by kind: a change (and a logbook line about one), a run, a call, a test (and a watch), a note; anything else is other',
    rows.map((r) => r.kind).join() === 'state,run,run,run,run,call,state,test,test,note,other' && rows.every((r) => TL_KINDS.includes(r.kind)), rows.map((r) => r.kind));
  check('a run\'s tone: still going, didn\'t fire, an error, finished; other rows have none', rows.slice(1, 5).map((r) => r.tone).join() === 'run,muted,err,ok' && rows[0].tone === '' && rows[5].tone === '', rows.map((r) => r.tone));
  check('a row keeps its id, time and box, and its own entry for the words', rows[0].id === 'st:1' && rows[0].t === 10 && rows[0].key === 'cover.door' && rows[0].from === d[0] && rows[5].key === null);
  const n = tlCounts(rows);
  check('the tabs count what each keeps, a note in none: all, runs, changes, actions, tests', n.all === 10 && n.run === 4 && n.state === 2 && n.call === 1 && n.test === 2 && Object.keys(n).join() === Object.keys(TL_FILTERS).join(), n);
  check('a tab keeps its kinds and every note (Recording again stays in sight)', tlFilter(rows, 'run').map((r) => r.id).join() === 'run:1,run:2,run:3,run:4,note:1' && tlFilter(rows, 'all').length === 11 && tlFilter(rows, 'nope').length === 11 && tlFilter(null, 'run').length === 0);
}

{
  // the sandbox's log: each entry names the one that led to it
  const log = [{ id: 1, t: 100, kind: 'state', key: 'cover.door', from: 'closed', to: 'open', by: 'you' }, { id: 2, t: 100, kind: 'trigger', key: 'automation.start', cause: 1 }, { id: 3, t: 100, kind: 'cond', key: 'automation.start', cause: 2, ok: true },
    { id: 4, t: 100, kind: 'call', key: 'automation.start', cause: 2 }, { id: 5, t: 100, kind: 'state', key: 'timer.open', to: 'active', cause: 4 }, { id: 6, t: 100, kind: 'cond', key: 'automation.left', cause: 5, ok: false },
    { id: 7, t: 100, kind: 'note', warn: true, text: 'stopped' }, { id: 8, t: 400, kind: 'event', key: 'event:timer.finished', cause: 5 }, { id: 9, t: 400, kind: 'mqtt', key: 'mqtt:a/b', cause: 8 }, { id: 10, t: 400, kind: 'pause', key: 'automation.left', cause: 8 }, { id: 11, t: 400, kind: 'did', key: 'device:x', by: 'you' }];
  const rows = log.map(tlFromSandbox);
  check('the sandbox\'s log by kind: a change, a start (a run), a check, an action, an event (and an MQTT message), a wait, a note, and what you did as a person\'s doing',
    rows.map((r) => r.kind).join() === 'state,run,cond,call,state,cond,note,event,event,wait,user', rows.map((r) => r.kind));
  check('by tone, as the sandbox colors them: a check met and one not met, a warned note, a start and a pause as going, a plain change none',
    rows[2].tone === 'ok' && rows[5].tone === 'err' && rows[6].tone === 'warn' && rows[1].tone === 'run' && rows[9].tone === 'run' && rows[0].tone === '' && rows[10].tone === '', rows.map((r) => r.tone));
  const more = [{ id: 20, kind: 'run', key: 'automation.a', outcome: 'finished' }, { id: 21, kind: 'run', key: 'automation.a', outcome: 'error' }, { id: 22, kind: 'run', key: 'automation.a', outcome: 'stopped' }, { id: 23, kind: 'call', svc: 'x.y', unknown: true },
    { id: 24, kind: 'call', svc: 'notify.me', unknown: true, msg: 'hi' }, { id: 25, kind: 'ask', text: 'Did it open?' }, { id: 26, kind: 'note', text: 'plain' }, { id: 27, kind: 'state', key: 'light.a', warn: true }].map(tlFromSandbox);
  check('a run\'s end is a run: finished, failed, stopped; an action it doesn\'t know warns unless it is a message; a question waits for you, as a warning; a note that isn\'t warned has no tone',
    more.map((r) => r.kind + ':' + r.tone).join() === 'run:ok,run:err,run:muted,call:warn,call:,wait:warn,note:,state:', more.map((r) => r.kind + ':' + r.tone));
  check('each row carries its cause (none for what you did yourself)', rows[0].cause === null && rows[4].cause === 4 && rows[8].cause === 8 && rows[10].cause === null);
  const ch = tlChain(rows, 9).map((r) => r.id);
  check('what led to a row, oldest first, by the rows\' own causes: the door, the start, its action, the timer, its event, the message', ch.join() === '1,2,4,5,8,9', ch);
  check('a row with no cause is its own chain; an id that isn\'t there is none', tlChain(rows, 1).length === 1 && tlChain(rows, 99).length === 0 && tlChain(null, 1).length === 0);
  check('a cause that is gone ends the chain there, a loop ends it, and it is never longer than asked',
    tlChain([{ id: 2, cause: 1 }, { id: 3, cause: 2 }], 3).map((r) => r.id).join() === '2,3' && tlChain([{ id: 1, cause: 2 }, { id: 2, cause: 1 }], 1).map((r) => r.id).join() === '2,1' && tlChain(rows, 9, 3).map((r) => r.id).join() === '5,8,9');
}

{
  // a Why? chain: newest first, each step caused by the next
  const steps = [{ kind: 'state', key: 'timer.open', t: 300, state: 'active' }, { kind: 'run', key: 'automation.start', t: 290 }, { kind: 'state', key: 'cover.door', t: 280, state: 'open' }, { kind: 'user', user: 'u1' }];
  const rows = tlFromCause(steps);
  check('a Why? chain as rows: a change, a run, a change, a person, each naming the next as its cause, the last none', rows.map((r) => r.kind).join() === 'state,run,state,user' && rows.map((r) => r.cause).join() === 'cz:1,cz:2,cz:3,' && rows[3].cause === null, rows);
  check('... so the same chain walk reads it, oldest first', tlChain(rows, 'cz:0').map((r) => r.from.kind + ':' + (r.key || r.from.user)).join() === 'user:u1,state:cover.door,run:automation.start,state:timer.open');
  check('its ends by kind: an action, an event, a device, a time, nothing earlier, further back than it follows', tlFromCause([{ kind: 'action', svc: 'a.b' }, { kind: 'event', event: 'x' }, { kind: 'device', key: 'device:1' }, { kind: 'trigger', source: 'time' }, { kind: 'gone', key: 'k' }, { kind: 'more' }]).map((r) => r.kind).join() === 'call,event,other,other,note,note' && tlFromCause(null).length === 0);
}

{
  // the debugger's chain: no cause ids, only what each entry says of itself
  const by = (kind, key) => ({ kind, key, text: key });
  const E = [{ id: 'call:1', kind: 'call', t: 1000, key: null, svc: 'cover.open_cover', ents: ['cover.door'] },
    { id: 'st:door', kind: 'state', t: 1200, key: 'cover.door', state: 'open', by: by('user') },
    { id: 'run:start', kind: 'run', t: 1300, key: 'automation.start', src: 'state of cover.door' },
    { id: 'note:1', kind: 'note', t: 1310, text: 'a note' },
    { id: 'st:timer', kind: 'state', t: 1400, key: 'timer.open', state: 'active', by: by('auto', 'automation.start') },
    { id: 'run:left', kind: 'run', t: 301400, key: 'automation.left', src: "event 'timer.finished'" },
    { id: 'st:lamp', kind: 'state', t: 301500, key: 'light.lamp', state: 'on', by: by('auto', 'automation.left') }];
  const ids = (l) => l.map((x) => x.id).join();
  check('a change made by an automation ← that automation\'s run ← the change that triggered it ← the call a person made on it', ids(tlDebugChain(E, E[4])) === 'call:1,st:door,run:start,st:timer', ids(tlDebugChain(E, E[4])));
  check('a run with nothing found for its source is where its chain starts (an event\'s box has no row)', ids(tlDebugChain(E, E[6])) === 'run:left,st:lamp', ids(tlDebugChain(E, E[6])));
  check('a row on its own is its own chain, and a note is never a step', ids(tlDebugChain(E, E[0])) === 'call:1' && !tlDebugChain(E, E[4]).some((x) => x.kind === 'note'));
  check('what triggered a run is looked for within a minute before it, not earlier',
    ids(tlDebugChain([{ id: 'st:old', kind: 'state', t: 1000, key: 'cover.door', state: 'open' }, { id: 'run:late', kind: 'run', t: 70000, key: 'automation.start', src: 'state of cover.door' }], { id: 'run:late', kind: 'run', t: 70000, key: 'automation.start', src: 'state of cover.door' })) === 'run:late');
  const two = [{ id: 'run:a1', kind: 'run', t: 100, key: 'automation.a' }, { id: 'run:a2', kind: 'run', t: 5000, key: 'automation.a' }, { id: 'st:x', kind: 'state', t: 5100, key: 'light.x', by: by('auto', 'automation.a') }, { id: 'run:a3', kind: 'run', t: 5300, key: 'automation.a' }];
  check('of an automation\'s runs, the latest one before the change is its cause: not an earlier one, not one after', ids(tlDebugChain(two, two[2])) === 'run:a2,st:x', ids(tlDebugChain(two, two[2])));
  check('a change a person made with no call or test just before it stands alone', ids(tlDebugChain([{ id: 'call:far', kind: 'call', t: 0, ents: ['light.x'] }, { id: 'st:y', kind: 'state', t: 9000, key: 'light.x', by: by('user') }], { id: 'st:y', kind: 'state', t: 9000, key: 'light.x', by: by('user') })) === 'st:y');
  check('nothing recorded: the row alone', ids(tlDebugChain(null, E[1])) === 'st:door' && ids(tlDebugChain([], E[1])) === 'st:door');
}

{
  // what a chain lights
  const has = (k) => ['cover.door', 'automation.start', 'timer.open', 'automation.left', 'script.close'].includes(k);
  const edges = [{ id: 'e1', from: 'cover.door', to: 'automation.start' }, { id: 'e2', from: 'automation.start', to: 'timer.open' }, { id: 'e3', from: 'timer.open', to: 'automation.left' }, { id: 'e4', from: 'cover.door', to: 'script.close' }];
  const lit = tlLit([{ key: 'cover.door' }, { key: 'automation.start' }, { key: 'automation.start' }, { key: null }, { key: 'event:not.on.board' }, { key: 'timer.open' }, { key: 'script.close' }, { key: 'cover.door' }], has, edges);
  check('the boxes in the order they light: only those on the board, the same box twice in a row once', lit.keys.join() === 'cover.door,automation.start,timer.open,script.close,cover.door', lit.keys);
  check('... and the arrow for each move, either way round, none where none is drawn', lit.edges.join() === 'e1,e2,,e4' && lit.edges[2] === null, lit.edges);
  const a1 = tlLitAt(lit, 1), a3 = tlLitAt(lit, 3), a5 = tlLitAt(lit, 5, { keys: ['automation.left'], edges: ['e3'] }), a4 = tlLitAt(lit, 4, { keys: ['automation.left'], edges: ['e3'] });
  check('lit so far: one box and no arrow; three boxes and the two arrows between them, the newest as now', [...a1.keys].join() === 'cover.door' && a1.edges.size === 0 && a1.now === 'cover.door' && !a1.done
    && [...a3.keys].join() === 'cover.door,automation.start,timer.open' && [...a3.edges].join() === 'e1,e2' && a3.now === 'timer.open' && a3.at === 3 && a3.of === 5, { a1, a3 });
  check('at the end a run\'s own path lights with it, and not before', a5.done && a5.keys.has('automation.left') && a5.edges.has('e3') && [...a5.edges].join() === 'e1,e2,e4,e3' && !a4.done && !a4.keys.has('automation.left'), { a5, a4 });
  check('it never steps past either end', tlLitAt(lit, 0).at === 1 && tlLitAt(lit, 99).at === 5 && tlLitAt(lit, 99).done);
  const none = tlLit([{ key: 'event:x' }], has, edges);
  check('nothing on the board lights nothing; a run\'s path still shows', none.keys.length === 0 && tlLitAt(none, 1).now === null && tlLitAt(none, 1).done && tlLitAt(none, 1, { keys: ['timer.open'], edges: [] }).keys.has('timer.open') && tlLit(null, has, null).keys.length === 0);
}

{
  const ids = ['a', 'b', 'c', 'd'];
  const s = (cur, dir) => { const r = tlStep(ids, cur, dir); return r.id + ':' + r.n + '/' + r.of; };
  check('stepping: first, back, forward, last, saying which of how many', s('c', 'first') === 'a:1/4' && s('c', 'back') === 'b:2/4' && s('c', 'forward') === 'd:4/4' && s('b', 'last') === 'd:4/4');
  check('it stops at the ends', s('a', 'back') === 'a:1/4' && s('d', 'forward') === 'd:4/4');
  check('with nothing picked, forward starts at the first and back at the last; where the picked one is, asked plainly', s(null, 'forward') === 'a:1/4' && s(null, 'back') === 'd:4/4' && s('c') === 'c:3/4' && s('zz') === 'a:1/4');
  check('an empty list has no step', (() => { const r = tlStep([], 'a', 'forward'); return r.id === null && r.n === 0 && r.of === 0 && tlStep(null, null, 'first').of === 0; })());
}
