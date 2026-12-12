// Unit tests for lib/trace_log.js (0.24.0): logbook timeline + stored trace enrichment + causal "why" chain.
const { buildTimeline, logCause, logTimeMs, timelineChain, traceWhy } = require('./lib/board-lib');
const { check } = require('./lib/check');

const BASE = Date.parse('2026-11-17T15:00:00Z');
const sec = (offsetSec) => (BASE / 1000) + offsetSec;
const iso = (offsetSec) => new Date(BASE + offsetSec * 1000).toISOString();

const NAMES = {
  'cover.garage_door': 'Garage door',
  'automation.garage_open': 'Garage: start open timer',
  'timer.garage_open': 'Garage open timer',
  'light.porch': 'Porch light',
  'automation.porch_motion': 'Porch motion light',
  'binary_sensor.porch_motion': 'Porch motion',
};
const nm = (k) => NAMES[k] || k;
const users = { u1: 'Owner' };
const userName = (id) => users[id] || 'Someone';

// 1. logTimeMs and logCause
{
  check('logTimeMs handles epoch seconds, ms, and ISO strings',
    logTimeMs(sec(5)) === BASE + 5000
    && logTimeMs(BASE + 5000) === BASE + 5000
    && logTimeMs(iso(5)) === BASE + 5000
    && logTimeMs(null) === 0);

  const cAuto = logCause({ context_event_type: 'automation_triggered', context_entity_id: 'automation.garage_open', context_name: 'Garage: start open timer' }, { nameOf: nm });
  const cUser = logCause({ context_event_type: 'call_service', context_user_id: 'u1', context_domain: 'light', context_service: 'turn_on' }, { userName });
  const cExt = logCause({}, { nameOf: nm });
  check('logCause classifies automation, user call_service, and physical/external changes',
    cAuto.kind === 'auto' && cAuto.key === 'automation.garage_open'
    && cUser.kind === 'user' && /Owner/.test(cUser.text) && /light\.turn_on/.test(cUser.text)
    && cExt.kind === 'external', { cAuto, cUser, cExt });
}

// 2. buildTimeline enriches logbook events with kept traces, includes failed-condition trace-only runs, and handles aged-out runs
{
  const events = [
    // Kept chain (~10s ago)
    { when: sec(0), entity_id: 'cover.garage_door', state: 'open', name: 'Garage door', context_id: 'ctx1' },
    { when: sec(1), entity_id: 'automation.garage_open', domain: 'automation', run_id: 'r1', item_id: '2001', context_id: 'ctx1', source: 'state of cover.garage_door', context_entity_id: 'cover.garage_door' },
    { when: sec(2), entity_id: 'timer.garage_open', state: 'active', name: 'Garage open timer', context_id: 'ctx1', context_event_type: 'automation_triggered', context_entity_id: 'automation.garage_open', context_name: 'Garage: start open timer' },
    // Older event whose trace was pruned (only last 5 traces kept by HA)
    { when: sec(-3600), entity_id: 'light.porch', state: 'on', name: 'Porch light', context_id: 'ctx_old', context_event_type: 'automation_triggered', context_entity_id: 'automation.porch_motion', context_name: 'Porch motion light' },
    // User toggle
    { when: sec(-1800), entity_id: 'light.porch', state: 'off', name: 'Porch light', context_id: 'ctx_user', context_user_id: 'u1', context_event_type: 'call_service', context_domain: 'light', context_service: 'turn_off' },
    // Physical switch change (no user, no automation)
    { when: sec(-900), entity_id: 'light.porch', state: 'on', name: 'Porch light', context_id: 'ctx_phys' },
  ];
  const traces = [
    { domain: 'automation', item_id: '2001', run_id: 'r1', key: 'automation.garage_open', state: 'stopped', script_execution: 'finished', timestamp: { start: iso(1) }, trigger: 'state of cover.garage_door', context_id: 'ctx1' },
    { domain: 'automation', item_id: '2002', run_id: 'r2', key: 'automation.garage_left_open', state: 'stopped', script_execution: 'failed_conditions', timestamp: { start: iso(5) }, trigger: 'timer.finished' },
  ];

  const tl = buildTimeline(events, traces, { nameOf: nm, userName });
  const r1 = tl.find((x) => x.id === 'run:r1');
  const r2 = tl.find((x) => x.id === 'run:r2');
  const oldLight = tl.find((x) => x.ctx === 'ctx_old');
  const timerEv = tl.find((x) => x.key === 'timer.garage_open');

  check('buildTimeline orders newest first and enriches kept traces + failed-condition trace-only runs',
    tl.length === 7 && tl[0].t >= tl[tl.length - 1].t
    && !!r1 && r1.hasTrace && r1.outcome && r1.outcome.text === 'Finished'
    && !!r2 && r2.hasTrace && r2.outcome && /Condition/.test(r2.outcome.text)
    && !!oldLight && !oldLight.hasTrace, { len: tl.length, r1, r2, oldLight });

  const chain = timelineChain(timerEv, tl);
  check('timelineChain walks timer.garage_open <- automation.garage_open <- cover.garage_door',
    chain.map((x) => x.key).join('>') === 'cover.garage_door>automation.garage_open>timer.garage_open', chain.map((x) => x.key));

  // 3. traceWhy handles kept trace, aged-out logbook-only automation, user action, and external change
  const whyPorch = traceWhy('light.porch', events, traces, { nameOf: nm, userName });
  check('traceWhy returns all porch changes newest first with accurate logbook-only, user, and external causes',
    whyPorch.changes.length === 3
    && whyPorch.changes[0].state === 'on' && /cause unknown/i.test(whyPorch.changes[0].summary)
    && whyPorch.changes[1].state === 'off' && /Owner/.test(whyPorch.changes[1].summary)
    && whyPorch.changes[2].state === 'on' && !whyPorch.changes[2].hasTrace && whyPorch.changes[2].runKey === 'automation.porch_motion' && /Porch motion light/.test(whyPorch.changes[2].summary),
    whyPorch.changes);

  const wrong = { ...traces[0], context_id: 'other', run_id: 'wrong' };
  const unrelated = traceWhy('timer.garage_open', [events[2]], [wrong], { nameOf: nm, userName });
  const ambiguous = traceWhy('timer.garage_open', [events[2]], [traces[0], { ...wrong, context_id: 'ctx1' }]);
  check('A close timestamp or ambiguous context cannot establish an execution',
    !unrelated.changes[0].hasTrace && !ambiguous.changes[0].hasTrace && unrelated.changes[0].runKey === 'automation.garage_open');
  const whyTimer = traceWhy('timer.garage_open', events, traces, { nameOf: nm, userName });
  check('traceWhy attaches kept traceRef when trace still exists',
    whyTimer.changes.length === 1
    && whyTimer.changes[0].hasTrace
    && whyTimer.changes[0].traceRef.run_id === 'r1'
    && whyTimer.changes[0].steps.map((x) => x.key).join('>') === 'cover.garage_door>automation.garage_open>timer.garage_open',
    whyTimer.changes[0]);
}

{
  const events = [
    { when: sec(1), entity_id: 'binary_sensor.beam', context_id: 'P', state: 'on' },
    { when: sec(2), entity_id: 'automation.open', context_id: 'A', context_parent_id: 'P', context_entity_id: 'binary_sensor.beam', run_id: 'run' },
    { when: sec(3), entity_id: 'light.a', context_id: 'A', context_entity_id: 'automation.open', state: 'on' },
  ];
  const why = traceWhy('light.a', events, []).changes[0];
  check('Explicit parent context links the trigger without inventing a trace', why.parentLink && why.steps.length === 3 && why.evidence === 'logbook', why);
  const many = Array.from({length: 30}, (_, i) => ({ when: sec(i), entity_id: 'light.a', state: 'on' }));
  const limited = traceWhy('light.a', many, []);
  check('Why reports the full count and leaves unreported sources unknown', limited.total === 30 && limited.changes.length === 25 && limited.changes.every((c) => c.evidence === 'unknown'));
}
