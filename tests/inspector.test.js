// The inspector's rules (0.37.0, lib/inspector.js): what the panel is about, which tabs that has, which tab opens,
// what holds it open, and where a box's actions go.
const { inspSubject, inspKind, inspTabs, inspTab, inspRemember, inspHolds, inspActions, INSP_BOX_TABS, INSP_FN_TABS } = require('./lib/board-lib');
const { check } = require('./lib/check');

const AUTO = { kind: 'member', domain: 'automation', key: 'automation.left_open' }, SCRIPT = { kind: 'member', domain: 'script', key: 'script.close' };
const DOOR = { kind: 'outside', domain: 'cover', key: 'cover.door' }, DEV = { kind: 'outside', domain: 'device', key: 'device:abc' };
const EVENT = { kind: 'outside', domain: 'event', key: 'event:timer.finished' }, TOOL = { kind: 'tool', domain: 'inject', key: 'tool:t1' }, FLOW = { kind: 'nodered', domain: 'nodered', key: 'nr:flow1' };

{
  check('nothing selected, no lens, nothing asked: the panel is closed', inspSubject({ sel: null, lens: 'now' }) === null && inspSubject() === null);
  check('a box selected: the panel is that box\'s', JSON.stringify(inspSubject({ sel: 'cover.door', lens: 'now' })) === '{"kind":"box","key":"cover.door"}');
  check('the function\'s own panel only when asked for (Tune, the Problems count)', JSON.stringify(inspSubject({ sel: null, lens: 'now', fn: true })) === '{"kind":"fn"}');
  check('a box selected wins over the function\'s panel', inspSubject({ sel: 'cover.door', lens: 'now', fn: true }).kind === 'box');
  check('a lens that\'s on keeps the panel, whatever is selected: History, the sandbox, Versions', ['history', 'sandbox', 'versions'].every((l) => { const s = inspSubject({ sel: 'cover.door', lens: l, fn: true }); return s.kind === 'lens' && s.lens === l; }));
  check('Now is no lens to keep it', inspSubject({ sel: null, lens: 'now' }) === null && inspSubject({ sel: null, lens: 'nope' }) === null);
}

{
  check('the kinds of box: logic, an entity (and a device), a tool, anything else named; none is the function',
    [AUTO, SCRIPT, DOOR, DEV, EVENT, TOOL, FLOW, null].map(inspKind).join() === 'logic,logic,entity,entity,other,tool,other,fn');
  check('the function\'s tabs: Tune, Problems, Checks', inspTabs(null).join() === 'tune,problems,checks' && inspTabs(null) !== INSP_FN_TABS);
  check('an automation that can be tuned and has a state: Overview, Tune, History, Uses', inspTabs(AUTO, { tune: true, state: true }).join() === INSP_BOX_TABS.join());
  check('one that can\'t be tuned has no Tune; one Home Assistant holds no state for has no History', inspTabs(AUTO, { tune: false, state: true }).join() === 'overview,history,uses' && inspTabs(DOOR, { tune: true, state: false }).join() === 'overview,tune,uses');
  check('an entity is used by things, so it has Uses; a device too', inspTabs(DOOR, { state: true }).join() === 'overview,history,uses' && inspTabs(DEV, {}).join() === 'overview,uses');
  check('an event, a flow and a test button have their Overview only, whatever is said of them', [EVENT, FLOW, TOOL].every((n) => inspTabs(n, { tune: true, state: true }).join() === 'overview'));
}

{
  const tabs = ['overview', 'tune', 'history', 'uses'];
  check('the tab asked for, when the subject has it', inspTab(tabs, 'history', 'tune') === 'history');
  check('else the one last used on this kind, when it has that', inspTab(tabs, null, 'uses') === 'uses' && inspTab(tabs, 'checks', 'uses') === 'uses');
  check('else its first; no tabs, none', inspTab(['overview', 'uses'], 'tune', 'history') === 'overview' && inspTab([], 'tune') === null && inspTab(null) === null);
  const r1 = inspRemember({}, AUTO, 'history'), r2 = inspRemember(r1, DOOR, 'uses'), r3 = inspRemember(r2, null, 'problems');
  check('the tab last used is kept by kind of subject, each its own', r1.logic === 'history' && r2.logic === 'history' && r2.entity === 'uses' && r3.fn === 'problems' && r3.entity === 'uses');
  check('a tab the kind doesn\'t have isn\'t kept, and the record given isn\'t changed', inspRemember(r1, AUTO, 'problems') === r1 && inspRemember(r1, null, 'overview') === r1 && !('entity' in r1) && JSON.stringify(inspRemember(null, AUTO, 'nope')) === '{}');
}

{
  check('nothing open holds nothing', inspHolds(null) === false);
  check('a box\'s panel closes when the selection is let go', inspHolds({ kind: 'box', key: 'cover.door' }) === false && inspHolds({ kind: 'fn' }) === false);
  check('a lens stays until it is left', inspHolds({ kind: 'lens', lens: 'sandbox' }) === true);
  check('Tune with changes not saved stays, and so does Home Assistant\'s editor', inspHolds({ kind: 'box', key: 'a' }, { dirty: true }) === true && inspHolds({ kind: 'fn' }, { editor: true }) === true && inspHolds({ kind: 'box', key: 'a' }, { dirty: false, editor: false }) === false);
}

{
  const acts = ['open', 'tune', 'runs-item', 'cause', 'impact', 'test', 'toggle', 'remove', 'delete'].map((act) => ({ act }));
  const a = inspActions(acts, ['open', 'edit', 'toggle', 'test']);
  check('a box\'s buttons: Edit first, then the two used most that it has; the rest in its menu, in the board\'s order', a.main.map((x) => x.act).join() === 'open,toggle,test' && a.more.map((x) => x.act).join() === 'tune,runs-item,cause,impact,remove,delete');
  check('an action it doesn\'t have leaves no gap, and nothing is in both places', inspActions([{ act: 'edit' }, { act: 'delete' }], ['open', 'edit', 'toggle']).main.map((x) => x.act).join() === 'edit' && a.main.every((x) => !a.more.includes(x)) && a.main.length + a.more.length === acts.length);
  check('room for fewer buttons, or none wanted: the rest go to the menu', inspActions(acts, ['open', 'toggle', 'test'], 0).main.map((x) => x.act).join() === 'open' && inspActions(acts, [], 2).main.length === 0 && inspActions(acts, null).more.length === acts.length && inspActions(null, ['open']).main.length === 0);
}
