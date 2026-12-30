// The sandbox engine (Phase 10), without a browser or Home Assistant. Run: node --test tests/sandbox.test.js
// Templates go to a stand-in for Home Assistant's renderer that knows a few forms and reads the sandbox's states;
// tests/e2e/sandbox.test.js renders them with the real Home Assistant.

const lib = require('./lib/board-lib');
const { cleanCheck, runCheck, Sandbox, sbxRewrite, durMs, localAt, sbxEffect, sbxReads, flowPath, flowCrossings } = lib;

const { check } = require('./lib/check');
const TZ = 'America/New_York';
const at = (hhmm) => localAt(Date.parse('2026-11-17T12:00:00Z'), hhmm.split(':').map(Number), TZ);  // Tue 17 Nov 2026
const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-11-17T10:00:00Z', last_updated: '2026-11-17T10:00:00Z' });
const MIN = 60000;

// a few template forms, read from the sandbox (the real renderer is tested end to end)
function stubTpl(sb) {
  return async (t, v, eng, opt) => {
    const getS = (id) => (opt && opt.override && opt.override[id]) || sb.get(id);
    let m = /^\{\{\s*is_state\('([^']+)',\s*'([^']+)'\)\s*\}\}$/.exec(t);
    if (m) return { ok: true, value: (getS(m[1]) || {}).state === m[2], partly: [] };
    m = /^\{\{\s*states\('([^']+)'\)\s*\|\s*float\s*>\s*([\d.]+)\s*\}\}$/.exec(t);
    if (m) return { ok: true, value: parseFloat((getS(m[1]) || {}).state) > +m[2], partly: [] };
    m = /^\{\{\s*states\('([^']+)'\)\s*\}\}$/.exec(t);
    if (m) return { ok: true, value: (getS(m[1]) || {}).state, partly: [] };
    m = /^\{\{\s*state\.state\s*\|\s*float\s*\*\s*([\d.]+)\s*\}\}$/.exec(t);
    if (m && v && v.state) return { ok: true, value: parseFloat(v.state.state) * +m[1], partly: [] };
    m = /^\{\{\s*(\d+)\s*\}\}$/.exec(t);
    if (m) return { ok: true, value: +m[1], partly: [] };
    m = /^\{\{\s*trigger\.to_state\.state\s*\}\}$/.exec(t);
    return { ok: false, err: 'unknown to the stub' };
  };
}
function make(states, items, opt = {}) {
  let sb;
  const asks = [];
  sb = new Sandbox(Object.assign({
    states, items: Object.entries(items).map(([id, cfg]) => ({ id, cfg })), now: opt.now || at('20:00'), tz: TZ,
    tpl: (t, v, eng, o) => stubTpl(sb)(t, v, eng, o), ask: async (q) => { asks.push(q.text); return opt.answer !== undefined ? opt.answer : true; },
    name: (id) => id, condText: (c) => (typeof c === 'string' ? c : c.condition || 'condition'),
  }, opt.o || {}));
  sb.asks = asks;
  return sb;
}
const kinds = (sb, k) => sb.log.filter((e) => e.kind === k);
const st = (sb, id) => (sb.get(id) || {}).state;

(async () => {
  // ---- 0.11.1 a state trigger with From and no To: said when it fires on a change into a state it lists under From
  {
    const items = {
      'automation.both': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.stove', from: ['off', 'on'] }], actions: [] },
      'automation.meant': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.stove', from: ['off', 'on'], to: 'on' }], actions: [] },
      'automation.from_off': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.stove', from: 'off' }], actions: [] },
      'automation.any': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.stove' }], actions: [] },
    };
    const sb = make({ 'binary_sensor.stove': S('off') }, items);
    await sb.start();
    await sb.userSet('binary_sensor.stove', 'on');
    const notes = () => sb.log.filter((e) => e.kind === 'note' && e.warn && /under From/.test(e.text)).map((e) => e.key);
    check('0.11.1 from [off, on], off → on: said (on is listed under From)', JSON.stringify(notes()) === '["automation.both"]', sb.log.filter((e) => e.kind === 'note'));
    await sb.userSet('binary_sensor.stove', 'off');
    check('0.11.1 ... and on → off: said again; it fires both ways', JSON.stringify(notes()) === '["automation.both","automation.both"]', notes());
    check('0.11.1 ... it names the change and what to do', sb.log.some((e) => e.kind === 'note' && /automation\.both started on binary_sensor\.stove changing to off\. Its trigger lists off under From and has no To, so any change away from off, on starts it, this one too\. If it should start on only one change, give the trigger a To\./.test(e.text)));
    check('0.11.1 nothing said for From with a To, From alone that it fires on as written, or any change', !notes().some((k) => k !== 'automation.both'), notes());
    check('0.11.1 the triggers all fired as Home Assistant would', kinds(sb, 'trigger').filter((e) => e.key === 'automation.both').length === 2 && kinds(sb, 'trigger').filter((e) => e.key === 'automation.from_off').length === 1);
  }

  // ---- the garage: left open for 10 minutes, auto-close on → close it (a script), and notify
  {
    const sb = make({ 'cover.garage_door': S('closed'), 'input_boolean.auto_close': S('on'), 'automation.left_open': S('on'), 'script.close_garage': S('off') }, {
      'automation.left_open': { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:10:00' }],
        conditions: [{ condition: 'state', entity_id: 'input_boolean.auto_close', state: 'on' }], actions: [{ action: 'script.close_garage' }] },
      'script.close_garage': { sequence: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }, { action: 'notify.mobile_app_phone', data: { message: 'closed' } }] },
    });
    await sb.start();
    await sb.userSet('cover.garage_door', 'open');
    check('garage: opening it starts the 10-minute wait, nothing runs yet', st(sb, 'cover.garage_door') === 'open' && kinds(sb, 'trigger').length === 0 && sb.pending().length === 1, sb.pending());
    await sb.advance(9 * MIN);
    check('garage: 9 minutes on, still waiting', kinds(sb, 'trigger').length === 0);
    await sb.advance(1 * MIN);
    check('garage: at 10 minutes the automation fires and its condition passes', kinds(sb, 'trigger').length === 1 && (kinds(sb, 'cond')[0] || {}).ok === true);
    check('garage: the script it calls closes the door', st(sb, 'cover.garage_door') === 'closed' && sb.get('cover.garage_door').attributes.current_position === 0);
    const calls = kinds(sb, 'call');
    check('garage: the notification is a message: listed, nothing to change, not a gap', calls.some((c) => c.svc === 'notify.mobile_app_phone' && c.msg && !c.unknown), calls.map((c) => [c.svc, !!c.msg]));
    const close = sb.log.find((e) => e.kind === 'state' && e.to === 'closed');
    const chain = []; for (let e = close; e; e = sb.log.find((x) => x.id === e.cause)) chain.push(e.kind);
    check('garage: each change knows what caused it, back to you', chain.join('>') === 'state>call>call>trigger>state' && sb.log.find((e) => e.kind === 'state' && e.by === 'you'), chain);
    check('garage: both runs finished', kinds(sb, 'run').length === 2 && kinds(sb, 'run').every((r) => r.outcome === 'finished'), kinds(sb, 'run'));
    check('garage: nothing is changed in Home Assistant: its states are only read', sb.real['cover.garage_door'].state === 'closed');

    const sb2 = make({ 'cover.garage_door': S('closed'), 'input_boolean.auto_close': S('on') }, { 'automation.left_open': sb.items.get('automation.left_open').cfg });
    await sb2.start();
    await sb2.userSet('cover.garage_door', 'open');
    await sb2.advance(4 * MIN);
    await sb2.userSet('cover.garage_door', 'closed');
    await sb2.advance(20 * MIN);
    check('garage: closed again within 10 minutes, the wait is let go', kinds(sb2, 'trigger').length === 0 && sb2.pending().length === 0);
    const sb3 = make({ 'cover.garage_door': S('closed'), 'input_boolean.auto_close': S('off') }, { 'automation.left_open': sb.items.get('automation.left_open').cfg });
    await sb3.start();
    await sb3.userSet('cover.garage_door', 'open');
    await sb3.advance(10 * MIN);
    check('garage: auto-close off, the condition stops it, and says why', kinds(sb3, 'cond')[0].ok === false && /auto_close: off/.test(kinds(sb3, 'cond')[0].why) && kinds(sb3, 'run')[0].outcome === 'stopped', kinds(sb3, 'cond'));
  }

  // ---- a chain through a timer and its event
  {
    const sb = make({ 'input_boolean.away': S('off'), 'timer.lights': S('idle', { duration: '0:05:00' }), 'light.porch': S('on') }, {
      'automation.start': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.away', to: 'on' }], actions: [{ action: 'timer.start', target: { entity_id: 'timer.lights' } }] },
      'automation.done': { triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: 'timer.lights' } }], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.porch' } }] },
    });
    await sb.start();
    await sb.userSet('input_boolean.away', 'on');
    check('timer: started by the first automation', st(sb, 'timer.lights') === 'active' && st(sb, 'light.porch') === 'on');
    await sb.toNext();
    check('timer: run to the next thing due, it finishes and fires timer.finished, which turns the porch light off', st(sb, 'timer.lights') === 'idle' && st(sb, 'light.porch') === 'off' && kinds(sb, 'event').some((e) => e.text === 'timer.finished'));
    check('timer: the clock moved exactly 5 minutes', sb.now - at('20:00') === 5 * MIN, (sb.now - at('20:00')) / MIN);
  }

  // ---- run modes
  {
    const cfg = (mode) => ({ mode, triggers: [{ trigger: 'event', event_type: 'go' }], actions: [{ delay: '00:01:00' }, { action: 'counter.increment', target: { entity_id: 'counter.n' } }] });
    for (const [mode, want, note] of [['single', '1', /already running/], ['restart', '1', /Restarted/], ['queued', '2', /Queued/], ['parallel', '2', null]]) {
      const sb = make({ 'counter.n': S('0') }, { 'automation.a': cfg(mode) });
      await sb.start();
      await sb.userEvent('go');
      await sb.advance(20000);
      await sb.userEvent('go');
      await sb.advance(5 * MIN);
      check(`mode ${mode}: two triggers 20 s apart → counter ${want}`, st(sb, 'counter.n') === want && (!note || kinds(sb, 'note').some((e) => note.test(e.text))), [st(sb, 'counter.n'), kinds(sb, 'note').map((e) => e.text)]);
    }
  }

  // ---- choose, if, repeat, variables, templates, and asking what it can't know
  {
    const sb = make({ 'sensor.temp': S('27'), 'input_select.mode': S('day', { options: ['day', 'evening', 'night'] }), 'counter.n': S('0'), 'light.l': S('off'), 'input_boolean.flag': S('on') }, {
      'automation.c': { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [
        { choose: [{ conditions: [{ condition: 'template', value_template: "{{ states('sensor.temp') | float > 30 }}" }], sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] },
          { conditions: "{{ states('sensor.temp') | float > 25 }}", sequence: [{ action: 'input_select.select_next', target: { entity_id: 'input_select.mode' } }] }],
          default: [{ action: 'light.turn_off', target: { entity_id: 'light.l' } }] },
        { repeat: { count: '{{ 3 }}', sequence: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] } },
        { if: [{ condition: 'sun', after: 'sunset' }], then: [{ action: 'light.turn_on', target: { entity_id: 'light.l' }, data: { brightness_pct: 40 } }] },
        { repeat: { while: [{ condition: 'state', entity_id: 'input_boolean.flag', state: 'on' }], sequence: [{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.flag' } }] } },
        { condition: "{{ is_state('light.l', 'off') }}" },
        { action: 'counter.increment', target: { entity_id: 'counter.n' } },
      ] },
    });
    await sb.start();
    await sb.userEvent('go');
    check('choose: the first true option runs (27° → the 25° option)', st(sb, 'input_select.mode') === 'evening');
    check('repeat count from a template: 3 times', +st(sb, 'counter.n') >= 3);
    check('a sun condition: the sandbox asks, and goes by the answer', sb.asks.some((q) => /sun/.test(q)) && st(sb, 'light.l') === 'on' && sb.get('light.l').attributes.brightness === 102, sb.asks);
    check('repeat while: stops once its condition is false', st(sb, 'input_boolean.flag') === 'off');
    check('a condition step that is false ends the run there', st(sb, 'counter.n') === '3' && kinds(sb, 'run')[0].outcome === 'stopped', [st(sb, 'counter.n'), kinds(sb, 'run')[0]]);
  }

  // ---- a loop: an automation that changes what triggers it
  {
    const sb = make({ 'input_boolean.a': S('off') }, {
      'automation.loop': { mode: 'parallel', max: 1000, triggers: [{ trigger: 'state', entity_id: 'input_boolean.a' }], actions: [{ action: 'input_boolean.toggle', target: { entity_id: 'input_boolean.a' } }] },
    });
    await sb.start();
    await sb.userSet('input_boolean.a', 'on');
    check('a loop is stopped, and said to be a loop', sb.halted && kinds(sb, 'note').some((e) => /loop/.test(e.text)), kinds(sb, 'note').map((e) => e.text));
    // (0.39.0b16) time goes on after it: the sandbox is ready for the next thing (`halted` is over), and whoever reads the run still reads a loop
    await sb.advance(60000);
    const look = lib.reachHarvest(lib.reachNew(['automation.loop']), { eng: sb, steps: [{ op: 'set', id: 'input_boolean.a', state: 'on' }, { op: 'advance', ms: 60000 }] }, {});
    check('0.39.0b16 ... and it is still read as a loop once something more was done after it', sb.halted === false && look.loop === true, [sb.halted, look.loop]);
  }

  // ---- time: a time trigger, a weekday, a time pattern, a time condition
  {
    const sb = make({ 'light.l': S('off'), 'counter.n': S('0') }, {
      'automation.night': { triggers: [{ trigger: 'time', at: '22:00:00' }], conditions: [{ condition: 'time', after: '21:00', before: '06:00', weekday: ['tue'] }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] },
      'automation.tick': { triggers: [{ trigger: 'time_pattern', minutes: '/15' }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    }, { now: at('21:50') });
    await sb.start();
    await sb.advance(9 * MIN);
    check('time: not yet at 21:59', st(sb, 'light.l') === 'off');
    await sb.advance(2 * MIN);
    check('time: at 22:00 (New York) on a Tuesday it fires and the time condition (21:00–06:00, Tue) passes', st(sb, 'light.l') === 'on', kinds(sb, 'cond'));
    check('time pattern /15: 22:00 is one, 21:50→22:01 makes one', st(sb, 'counter.n') === '1', st(sb, 'counter.n'));
    await sb.advance(60 * MIN);
    check('time pattern: four more by 23:01', st(sb, 'counter.n') === '5', st(sb, 'counter.n'));
    check('time: armed again for tomorrow', sb.pending().some((p) => p.key === 'automation.night' && p.at === localAt(at('12:00') + 86400000, [22, 0, 0], TZ)), sb.pending());
  }

  // ---- numeric state: fires on crossing, not while it stays above
  {
    const sb = make({ 'sensor.temp': S('20'), 'counter.n': S('0') }, {
      'automation.hot': { triggers: [{ trigger: 'numeric_state', entity_id: 'sensor.temp', above: 25 }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    });
    await sb.start();
    await sb.userSet('sensor.temp', '26');
    await sb.userSet('sensor.temp', '28');
    await sb.userSet('sensor.temp', '22');
    await sb.userSet('sensor.temp', '30');
    check('numeric state: fires each time it crosses above 25, not while it stays above', st(sb, 'counter.n') === '2', st(sb, 'counter.n'));
  }

  // ---- waiting for a trigger, with a timeout
  {
    const cfg = { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [
      { wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }], timeout: '00:02:00', continue_on_timeout: false },
      { action: 'light.turn_on', target: { entity_id: 'light.l' } }] };
    const sb = make({ 'binary_sensor.door': S('off'), 'light.l': S('off') }, { 'automation.w': cfg });
    await sb.start();
    await sb.userEvent('go');
    await sb.advance(MIN);
    await sb.userSet('binary_sensor.door', 'on');
    check('wait for trigger: the door opening in time lets it carry on', st(sb, 'light.l') === 'on');
    const sb2 = make({ 'binary_sensor.door': S('off'), 'light.l': S('off') }, { 'automation.w': cfg });
    await sb2.start();
    await sb2.userEvent('go');
    await sb2.advance(3 * MIN);
    check('wait for trigger: timed out with continue_on_timeout false, it stops', st(sb2, 'light.l') === 'off' && kinds(sb2, 'run')[0].outcome === 'stopped', kinds(sb2, 'run'));
  }

  // ---- and, or, not (0.9.1; a mutant in tests/mutants.json found these untested)
  {
    const on = { condition: 'state', entity_id: 'input_boolean.a', state: 'on' }, off = { condition: 'state', entity_id: 'input_boolean.b', state: 'on' };
    const go = async (cond) => {
      const sb = make({ 'input_boolean.a': S('on'), 'input_boolean.b': S('off'), 'light.l': S('off') }, { 'automation.t': { triggers: [{ trigger: 'event', event_type: 'go' }], conditions: [cond], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] } });
      await sb.start();
      await sb.userEvent('go');
      return st(sb, 'light.l') === 'on';
    };
    const r = {
      notTrue: await go({ condition: 'not', conditions: [on] }), notFalse: await go({ condition: 'not', conditions: [off] }),
      andMixed: await go({ condition: 'and', conditions: [on, off] }), andTrue: await go({ condition: 'and', conditions: [on, on] }),
      orMixed: await go({ condition: 'or', conditions: [off, on] }), orFalse: await go({ condition: 'or', conditions: [off, off] }),
    };
    check('not: stops the run when what it holds is true, and lets it go when false', !r.notTrue && r.notFalse, r);
    check('and: needs every condition; or: any one', !r.andMixed && r.andTrue && r.orMixed && !r.orFalse, r);
  }

  // ---- a template it can't render: asked
  {
    const sb = make({ 'light.l': S('off') }, { 'automation.t': { triggers: [{ trigger: 'event', event_type: 'go' }], conditions: ["{{ (expand('group.x') | list | count) > 2 }}"], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] } }, { answer: false });
    await sb.start();
    await sb.userEvent('go');
    check('a template the renderer refused: asked, and "false" stops the run', sb.asks.length === 1 && st(sb, 'light.l') === 'off');
  }

  // ---- Home Assistant's per-entity triggers: light.turned_on, door.opened, lock.unlocked, event.received, counter, thresholds
  {
    const sb = make({ 'light.desk': S('off'), 'binary_sensor.front': S('off', { device_class: 'door' }), 'cover.garage': S('closed', { device_class: 'garage', is_closed: true }),
      'lock.front': S('locked'), 'event.remote': S('2026-11-17T10:00:00Z', { event_type: 'short_press' }), 'counter.c': S('2', { maximum: 3, initial: 0 }),
      'light.lamp': S('on', { brightness: 100 }), 'light.a': S('off'), 'light.b': S('off'), 'counter.n': S('0') }, {
      'automation.e1': { triggers: [{ trigger: 'light.turned_on', target: { entity_id: 'light.desk' } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e2': { triggers: [{ trigger: 'door.opened', target: { entity_id: ['binary_sensor.front', 'cover.garage'] } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e3': { triggers: [{ trigger: 'lock.unlocked', target: { entity_id: 'lock.front' }, options: { for: '00:01:00' } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e4': { triggers: [{ trigger: 'event.received', target: { entity_id: 'event.remote' }, options: { event_type: ['long_press'] } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e5': { triggers: [{ trigger: 'counter.maximum_reached', target: { entity_id: 'counter.c' } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e6': { triggers: [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: 'light.lamp' }, options: { threshold: { type: 'above', value: { number: 80 } } } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.e7': { triggers: [{ trigger: 'light.turned_on', target: { entity_id: ['light.a', 'light.b'] }, options: { behavior: 'all' } }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    });
    await sb.start();
    const n = () => +st(sb, 'counter.n');
    await sb.userSet('light.desk', 'on');
    check('light.turned_on: fires when the light turns on', n() === 1, n());
    await sb.userSet('binary_sensor.front', 'on');
    await sb.userSet('cover.garage', 'open');
    check('door.opened: a door sensor going on and a garage door cover opening (is_closed) both fire it', n() === 3, n());
    await sb.userSet('lock.front', 'unlocked');
    check('lock.unlocked with for: 1 minute: not yet', n() === 3);
    await sb.advance(61000);
    check('... and after a minute unlocked, it fires', n() === 4, n());
    await sb.userSet('event.remote', '2026-11-17T10:05:00Z', { event_type: 'short_press' });
    check('event.received: a press of another type does not fire it', n() === 4);
    await sb.userSet('event.remote', '2026-11-17T10:06:00Z', { event_type: 'long_press' });
    check('event.received: the event type it waits for does', n() === 5, n());
    await sb.userSet('counter.c', '3');
    check('counter.maximum_reached: reaching its maximum fires it', n() === 6, n());
    await sb.userSet('light.lamp', 'on', { brightness: 150 });
    await sb.userSet('light.lamp', 'on', { brightness: 230 });
    await sb.userSet('light.lamp', 'on', { brightness: 240 });
    check('brightness crossed above 80 % (204): once, on crossing', n() === 7, n());
    await sb.userSet('light.a', 'on');
    check('behavior all: one of two lights on does not fire it', n() === 7);
    await sb.userSet('light.b', 'on');
    check('... both on does', n() === 8, n());
  }

  // ---- a template trigger with for:, and waits for template, numeric and per-entity triggers
  {
    const sb = make({ 'sensor.t': S('20'), 'input_boolean.x': S('off'), 'light.l': S('off'), 'counter.n': S('0') }, {
      'automation.tf': { triggers: [{ trigger: 'template', value_template: "{{ states('sensor.t') | float > 25 }}", for: '00:05:00' }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
      'automation.w': { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [
        { wait_for_trigger: [{ trigger: 'template', value_template: "{{ is_state('input_boolean.x', 'on') }}" }], timeout: '00:10:00', continue_on_timeout: false },
        { wait_for_trigger: [{ trigger: 'light.turned_on', target: { entity_id: 'light.l' } }], timeout: '00:10:00', continue_on_timeout: false },
        { action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    });
    await sb.start();
    await sb.userSet('sensor.t', '27');
    await sb.advance(3 * MIN);
    await sb.userSet('sensor.t', '22');
    await sb.advance(5 * MIN);
    check('template trigger with for: true for 3 minutes then false: no run', st(sb, 'counter.n') === '0');
    await sb.userSet('sensor.t', '28');
    await sb.advance(5 * MIN);
    check('... true for 5 minutes: it fires', st(sb, 'counter.n') === '1', st(sb, 'counter.n'));
    await sb.userEvent('go');
    await sb.userSet('input_boolean.x', 'on');
    check('wait for a template trigger: carries on when it becomes true', sb.log.filter((e) => e.kind === 'wait').length === 2, sb.log.filter((e) => e.kind === 'wait').map((e) => e.text));
    await sb.userSet('light.l', 'on');
    check('wait for light.turned_on: carries on when the light turns on', st(sb, 'counter.n') === '2', st(sb, 'counter.n'));
  }

  // ---- MQTT: a trigger on a topic with wildcards and payload, and a publish in a script reaching it
  {
    const sb = make({ 'light.l': S('off'), 'counter.n': S('0') }, {
      'automation.m': { triggers: [{ trigger: 'mqtt', topic: 'zigbee2mqtt/+/action', payload: 'single' }], actions: [{ action: 'light.toggle', target: { entity_id: 'light.l' } }] },
      'automation.p': { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [{ action: 'mqtt.publish', data: { topic: 'zigbee2mqtt/button/action', payload: 'single' } }] },
      'automation.j': { triggers: [{ trigger: 'mqtt', topic: 'home/#', value_template: '{{ 3 }}', payload: '3' }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    });
    await sb.start();
    await sb.userMqtt('zigbee2mqtt/hall/action', 'double');
    check('MQTT: another payload does not fire it', st(sb, 'light.l') === 'off');
    await sb.userMqtt('zigbee2mqtt/hall/action', 'single');
    check('MQTT: the topic (+ wildcard) and payload it waits for do', st(sb, 'light.l') === 'on');
    {
      // the same trigger as Home Assistant's editor writes it since 2026.12: its settings under options
      const so = make({ 'light.l': S('off') }, { 'automation.o': { triggers: [{ trigger: 'mqtt', options: { topic: 'zigbee2mqtt/+/action', payload: 'single' } }], actions: [{ action: 'light.toggle', target: { entity_id: 'light.l' } }] } });
      await so.start();
      await so.userMqtt('zigbee2mqtt/hall/action', 'double');
      const no = st(so, 'light.l');
      await so.userMqtt('zigbee2mqtt/hall/action', 'single');
      check('MQTT: a trigger with its topic and payload under options (Home Assistant 2026.12\'s editor) is started by its message, and only by its payload', no === 'off' && st(so, 'light.l') === 'on', [no, st(so, 'light.l')]);
    }
    await sb.userEvent('go');
    check('mqtt.publish in an automation reaches the MQTT trigger', st(sb, 'light.l') === 'off' && sb.log.some((e) => e.kind === 'mqtt' && e.cause));
    await sb.userMqtt('home/attic/temp', '{"t": 3}');
    check('MQTT: # wildcard and value_template', st(sb, 'counter.n') === '1');
  }

  // ---- run as if one of its triggers fired: trigger conditions and trigger variables
  {
    const sb = make({ 'binary_sensor.motion': S('on'), 'light.l': S('off'), 'light.m': S('off') }, {
      'automation.r': { triggers: [{ trigger: 'zone', entity_id: 'person.me', zone: 'zone.home', event: 'enter', id: 'home' }, { trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on', id: 'motion' }],
        actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: 'home' }], sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] },
          { conditions: [{ condition: 'trigger', id: 'motion' }, "{{ trigger.entity_id == 'binary_sensor.motion' }}"], sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.m' } }] }] }] },
    }, { o: { tpl: async (t, v) => ({ ok: true, value: v.trigger && v.trigger.entity_id === 'binary_sensor.motion', partly: [] }) } });
    await sb.start();
    check('0.11.1 a zone trigger is followed now: not named as one the sandbox doesn\'t follow', !sb.log.some((e) => e.kind === 'note' && /zone/.test(e.text)));
    await sb.userRun('automation.r', true, 0);
    check('run as if trigger 1 (zone, id home) fired: its trigger condition passes', st(sb, 'light.l') === 'on' && st(sb, 'light.m') === 'off');
    await sb.userRun('automation.r', true, 1);
    check('run as if trigger 2 fired: trigger.id and trigger.entity_id are set', st(sb, 'light.m') === 'on');
    const tr = sb.log.filter((e) => e.kind === 'trigger' && e.by === 'you');
    check('0.7.1 a run as if a trigger fired says where it would have come from (for the flow view)', tr[0].src === 'person.me' && tr[1].src === 'binary_sensor.motion', tr.map((e) => e.src));
    check('0.7.1 a condition says which entities it read', sb.log.some((e) => e.kind === 'cond' && Array.isArray(e.ents)));
  }

  // ---- the flow view's helpers (0.7.1)
  check('0.7.1 a condition\'s reads: entity_id, nested conditions and templates, not its alias', JSON.stringify(sbxReads({ condition: 'and', alias: 'see light.x', conditions: [{ condition: 'state', entity_id: ['sensor.a', 'binary_sensor.b'], state: 'on' }, "{{ is_state('switch.c', 'on') }}", { condition: 'template', value_template: "{{ states('sensor.d') | float > 3 }}" }] }).sort())
    === JSON.stringify(['binary_sensor.b', 'sensor.a', 'sensor.d', 'switch.c']), sbxReads({ condition: 'and', alias: 'see light.x', conditions: [{ condition: 'state', entity_id: ['sensor.a', 'binary_sensor.b'] }, "{{ is_state('switch.c', 'on') }}", { condition: 'template', value_template: "{{ states('sensor.d') | float > 3 }}" }] }));
  {
    const A = { x: 0, y: 0, w: 100, h: 40 }, B = { x: 300, y: 100, w: 100, h: 40 }, C = { x: 20, y: 200, w: 100, h: 40 };
    const p = flowPath(A, B, false), q = flowPath(A, C, false), v = flowPath(A, C, true);
    check('0.7.1 a temporary arrow leaves the right side and enters the left, side by side', p.d === 'M100,20 L200,20 L200,120 L300,120' && p.mid[0] === 200 && p.mid[1] === 70, p);
    check('0.7.1 ... stacked, it goes round the side (left to right)', /^M100,20 L146,20 L146,220 L120,220$/.test(q.d), q.d);
    check('0.7.1 ... top to bottom: out of the bottom, into the top', v.d === 'M50,40 L50,120 L70,120 L70,200', v.d);
    check('0.7.1 counting the boxes an arrow runs through', flowCrossings(p.segs, [{ x: 180, y: 50, w: 50, h: 30 }, { x: 500, y: 0, w: 10, h: 10 }]) === 1 && flowCrossings(p.segs, [{ x: 210, y: 0, w: 50, h: 30 }]) === 0);
  }

  // ---- effects and durations
  check('durations: seconds, HH:MM:SS, HH:MM, objects', durMs(90) === 90000 && durMs('00:10:00') === 600000 && durMs('1:30') === 5400000 && durMs({ minutes: 2, seconds: 5 }) === 125000);
  // (0.37.1b5) a date and a time written short ("7:05"): kept as Home Assistant keeps it
  check('0.37.1b5 input_datetime.set_datetime with a date and "7:05" keeps 2026-03-01 07:05:00',
    sbxEffect('input_datetime', 'set_datetime', S('2026-01-01 00:00:00', { has_date: true, has_time: true }), { date: '2026-03-01', time: '7:05' })[0] === '2026-03-01 07:05:00'
    && sbxEffect('input_datetime', 'set_datetime', S('2026-01-01 00:00:00', { has_date: true, has_time: true }), { date: '2026-03-01', time: '17:05:09' })[0] === '2026-03-01 17:05:09',
    sbxEffect('input_datetime', 'set_datetime', S('2026-01-01 00:00:00', { has_date: true, has_time: true }), { date: '2026-03-01', time: '7:05' }));
  check('effects: number clamps to its range, select cycles, lock, cover position', sbxEffect('input_number', 'set_value', S('5.0', { min: 0, max: 10 }), { value: 40 })[0] === '10.0'
    && sbxEffect('input_number', 'increment', S('5.0', { min: 0, max: 10, step: 1 }), {})[0] === '6.0'
    && sbxEffect('input_select', 'select_next', S('c', { options: ['a', 'b', 'c'] }), {})[0] === 'a' && sbxEffect('lock', 'unlock', S('locked'), {})[0] === 'unlocked'
    && sbxEffect('cover', 'set_cover_position', S('open'), { position: 0 })[0] === 'closed');
  check('effects: what it doesn\'t know is null', sbxEffect('notify', 'send', null, {}) === null && sbxEffect('script', 'reload', null, {}) === null);

  // ---- templates: the renaming that points them at the sandbox
  const R = (t) => sbxRewrite(t);
  check('rewrite: calls', R("{{ is_state('a.b', 'on') and states('c.d') == 'x' and state_attr('e.f', 'g') and now().hour }}").text === "{{ fb_is_state('a.b', 'on') and fb_states('c.d') == 'x' and fb_state_attr('e.f', 'g') and fb_now().hour }}");
  check('rewrite: object forms', R("{{ states.cover.garage.state }} {{ states['cover.garage'].last_changed }} {{ states.light | count }}").text === "{{ fb_obj('cover.garage').state }} {{ fb_obj('cover.garage').last_changed }} {{ fb_domain('light') | count }}");
  check('rewrite: filters and tests', R("{{ 'a.b' | states }} {{ 'a.b' | state_attr('x') }} {{ 'a.b' is is_state('on') }} {{ 'a.b' is has_value }}").text === "{{ 'a.b' | apply(fb_states) }} {{ 'a.b' | apply(fb_state_attr, 'x') }} {{ 'a.b' is apply(fb_is_state, 'on') }} {{ 'a.b' is apply(fb_has_value) }}");
  check('rewrite: utcnow, today_at, expand', R('{{ utcnow() > today_at("22:00") and expand("group.g") }}').text === '{{ fb_utcnow() > fb_today_at("22:00") and fb_expand("group.g") }}');
  check('rewrite: nothing left over in the usual forms', R("{{ is_state('a.b','on') }} {{ states.a.b.state }}").leftovers.length === 0);
  check('rewrite: every state at once and looked-up states have stand-ins too', R('{{ states | selectattr("state", "eq", "on") | list }}').text === '{{ fb_all() | selectattr("state", "eq", "on") | list }}'
    && R("{{ states[repeat.item].state }} {{ states[trigger.entity_id ~ ''].attributes['x'] }} {% for s in states %}{% endfor %}").text === "{{ fb_index(repeat.item).state }} {{ fb_index(trigger.entity_id ~ '').attributes['x'] }} {% for s in fb_all() %}{% endfor %}"
    && R('{{ states | count }} {{ states[x] }}').leftovers.length === 0, [R("{{ states[repeat.item].state }} {{ states[trigger.entity_id ~ ''].attributes['x'] }} {% for s in states %}{% endfor %}").text]);
  check('rewrite: locations are still reported as read from your home', R("{{ closest('zone.home') }}").leftovers.includes('closest') && R("{{ distance('zone.home') }}").leftovers.includes('distance'));
  check('rewrite: names ending in states or now aren\'t touched', R('{{ my_states(1) }} {{ x.now() }} {{ snow(2) }}').text === '{{ my_states(1) }} {{ x.now() }} {{ snow(2) }}');

  // ---- saved checks (0.9.0): replayed on the current configs, from the states they were saved with
  {
    const GARAGE = {
      'automation.left_open': { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:10:00' }],
        conditions: [{ condition: 'state', entity_id: 'input_boolean.auto_close', state: 'on' }], actions: [{ action: 'script.close_garage' }] },
      'script.close_garage': { sequence: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] },
    };
    // today the door is open and auto-close is off: the check starts from what it was saved with, not this
    const live = { 'cover.garage_door': S('open'), 'input_boolean.auto_close': S('off'), 'automation.left_open': S('on'), 'script.close_garage': S('off') };
    const o = (cfgs) => ({ states: live, items: Object.entries(cfgs).map(([id, cfg]) => ({ id, cfg })), tz: TZ, tpl: (t, v, e) => stubTpl(e)(t, v), name: (id) => id, condText: () => 'condition' });
    const chk = cleanCheck({ id: 'c1', name: 'Closes after 10 minutes', at: at('20:00'),
      start: { 'cover.garage_door': { state: 'closed' }, 'input_boolean.auto_close': { state: 'on' } },
      steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'advance', ms: 11 * MIN }],
      expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }, { k: 'ran', id: 'automation.left_open' }, { k: 'ran', id: 'script.close_garage' }] });
    check('checks: a saved check is cleaned to what it may hold', !!chk && chk.steps.length === 2 && chk.expect.length === 3 && chk.start['cover.garage_door'].state === 'closed');
    const r1 = await runCheck(chk, o(GARAGE));
    check('checks: it passes on the configs it was made with, from its own starting states (not today\'s)', r1.ok && r1.res.every((x) => x.ok), r1.res);
    // someone edits the automation: 30 minutes now, so 11 minutes in nothing has happened
    const edited = JSON.parse(JSON.stringify(GARAGE)); edited['automation.left_open'].triggers[0].for = '00:30:00';
    const r2 = await runCheck(chk, o(edited));
    check('checks: after an edit that changes what happens, it fails, and says what it got', !r2.ok && r2.res[0].got === 'open' && !r2.res[1].ok && r2.res[1].got === 'none', r2.res);
    // the script loses its step
    const broken = JSON.parse(JSON.stringify(GARAGE)); broken['script.close_garage'].sequence = [];
    const r3 = await runCheck(chk, o(broken));
    check('checks: a script that ran but no longer closes the door fails on the state, not on "ran"', !r3.ok && !r3.res[0].ok && r3.res[1].ok && r3.res[2].ok, r3.res);
    // stopped and didn't run
    const stop = cleanCheck({ id: 'c2', name: 'Auto-close off: reminder only', at: at('20:00'), start: { 'cover.garage_door': { state: 'closed' }, 'input_boolean.auto_close': { state: 'off' } },
      steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'next' }],
      expect: [{ k: 'stopped', id: 'automation.left_open' }, { k: 'notran', id: 'script.close_garage' }, { k: 'state', id: 'cover.garage_door', state: 'open' }] });
    const r4 = await runCheck(stop, o(GARAGE));
    check('checks: "stopped by its conditions" and "didn\'t run" hold, and Next runs the clock to what\'s due', r4.ok, r4.res);
    // a question it was answered once is answered the same; a new one makes it unsure, not a pass
    const ASK = { 'automation.sunset': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }], conditions: [{ condition: 'sun', after: 'sunset' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] } };
    const live2 = { 'input_boolean.go': S('off'), 'light.porch': S('off'), 'automation.sunset': S('on') };
    const o2 = { states: live2, items: [{ id: 'automation.sunset', cfg: ASK['automation.sunset'] }], tz: TZ, tpl: (t, v, e) => stubTpl(e)(t, v), name: (id) => id, condText: (c) => (typeof c === 'string' ? c : c.condition || 'condition') };
    const sb = make(live2, ASK);
    await sb.start(); await sb.userSet('input_boolean.go', 'on');
    const askText = sb.asks[0];
    // (0.37.1, a fourth review: 25) what its trigger listens to captured, as the board records it: not captured, what
    // it was before (the home's now) could have decided whether it ran
    const withAns = cleanCheck({ id: 'c3', name: 'Porch at sunset', at: at('20:00'), start: { 'input_boolean.go': { state: 'off' } }, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }],
      answers: [{ key: 'automation.sunset', text: askText, value: true }], expect: [{ k: 'state', id: 'light.porch', state: 'on' }] });
    const r5 = await runCheck(withAns, o2);
    check('checks: the answers given when it was saved are given again', !!askText && r5.ok && !r5.unsure, { askText, r5: r5.res, unsure: r5.unsure });
    const r6 = await runCheck(Object.assign({}, withAns, { answers: [] }), o2);
    check('checks: a question it has no answer for makes it unsure, never a pass', !r6.ok && !!r6.unsure, r6);
    check('checks: nothing to replay or nothing expected isn\'t a check', cleanCheck({ id: 'x', steps: [], expect: [{ k: 'ran', id: 'a.b' }] }) === null && cleanCheck({ id: 'x', steps: [{ op: 'next' }], expect: [] }) === null);
    check('checks: it keeps which automations and scripts took part, and nothing else in that list', JSON.stringify(cleanCheck({ id: 'x', items: ['automation.a', 'script.b', 'light.c', 5, 'automation.BAD id'], steps: [{ op: 'next' }], expect: [{ k: 'ran', id: 'automation.a' }] }).items) === '["automation.a","script.b"]');
    // ---- 0.36.4 (an independent audit): a check passes only on what the sandbox followed
    {
      const D = { 'automation.watch': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] } };
      const st = { 'input_boolean.go': S('off'), 'light.porch': S('off'), 'automation.watch': S('on'), 'sensor.t': { state: '5', attributes: { secret_new: 42 } } };
      const oo = (cfgs, tpl) => ({ states: st, items: Object.entries(cfgs).map(([id, cfg]) => ({ id, cfg })), tz: TZ, tpl: tpl || ((t, v, e) => stubTpl(e)(t, v)), name: (id) => id, condText: () => 'condition' });
      const neg = cleanCheck({ id: 'n1', at: at('20:00'), start: {}, steps: [{ op: 'run', id: 'automation.missing' }], expect: [{ k: 'notran', id: 'automation.missing' }] });
      const rm = await runCheck(neg, oo({}));
      check('D08 "doesn\'t run" about an automation that isn\'t there is unsure, never a pass', !rm.ok && /isn.t there/.test(rm.unsure || ''), rm);
      const rm2 = await runCheck(cleanCheck({ id: 'n1b', at: at('20:00'), start: {}, steps: [{ op: 'next' }], expect: [{ k: 'notran', id: 'automation.missing' }] }), oo({}));
      check('D08 ... though nothing ran it in the check: what isn\'t there can\'t be said not to run', !rm2.ok && rm2.gaps.some((g) => g.why === 'missing'), rm2.gaps);
      const UNF = { 'automation.watch': Object.assign({}, D['automation.watch'], { triggers: [{ trigger: 'geo_location', source: 'x', zone: 'zone.home', event: 'enter' }] }) };
      const ru = await runCheck(cleanCheck({ id: 'n2', at: at('20:00'), start: {}, steps: [{ op: 'next' }], expect: [{ k: 'notran', id: 'automation.watch' }] }), oo(UNF));
      check('D25 ... about one with a trigger the sandbox doesn\'t follow: unsure', !ru.ok && ru.gaps.some((g) => g.why === 'trigger'), ru.gaps);
      const ok = await runCheck(cleanCheck({ id: 'n3', at: at('20:00'), start: {}, steps: [{ op: 'next' }], expect: [{ k: 'notran', id: 'automation.watch' }] }), oo(D));
      check('D08 ... and one that\'s there, followed and not started: a pass', ok.ok && !ok.unsure, ok);
      const TPL = { 'automation.watch': Object.assign({}, D['automation.watch'], { conditions: [{ condition: 'template', value_template: '{{ x }}' }] }) };
      const rp = await runCheck(cleanCheck({ id: 'n4', at: at('20:00'), start: {}, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], expect: [{ k: 'ran', id: 'automation.watch' }] }),
        oo(TPL, () => Promise.resolve({ ok: true, value: true, partly: ['sensor.outside'] })));
      check('D25 a template that read the real house makes it unsure, though what it expected happened', !rp.ok && rp.res[0].ok && /read Home Assistant itself/.test(rp.unsure), rp.unsure);
      const DEV = { 'automation.watch': Object.assign({}, D['automation.watch'], { actions: [{ device_id: 'd1', domain: 'mystery', type: 'beep' }] }) };
      const rd = await runCheck(cleanCheck({ id: 'n5', at: at('20:00'), start: {}, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], expect: [{ k: 'ran', id: 'automation.watch' }] }), oo(DEV));
      check('D25 a device action it doesn\'t know: unsure', !rd.ok && rd.gaps.some((g) => g.why === 'action'), rd.gaps);
      // D10: captured with no attributes, the sensor has none in the replay, though it has some now
      let seen = null;
      const peek = (t, v, e) => { seen = e.get('sensor.t'); return Promise.resolve({ ok: true, value: true, partly: [] }); };
      const TP2 = { 'automation.watch': Object.assign({}, D['automation.watch'], { conditions: [{ condition: 'template', value_template: '{{ y }}' }] }) };
      await runCheck(cleanCheck({ id: 'n6', at: at('20:00'), start: { 'sensor.t': { state: '3', attributes: {} } }, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], expect: [{ k: 'ran', id: 'automation.watch' }] }), oo(TP2, peek));
      check('D10 a state captured with no attributes is replayed with none (not today\'s), at the check\'s own time', seen && seen.state === '3' && !('secret_new' in (seen.attributes || {})) && seen.last_changed === new Date(at('20:00')).toISOString(), seen);
      const vs = cleanCheck({ id: 'v1', steps: [{ op: 'run', id: 'automation.a', vars: { x: 1 } }, { op: 'run', id: 'script.b', vars: { x: 1 } }], expect: [{ k: 'ran', id: 'a.b' }] }).steps;
      check('0.36.5 (D09) a run of an automation keeps no variables (Home Assistant runs one with none); a script\'s keeps its own', !('vars' in vs[0]) && vs[1].vars.x === 1, vs);
      // D23: over a limit, the cut is kept, and it can't pass
      const long = cleanCheck({ id: 'n7', at: at('20:00'), start: {}, steps: Array.from({ length: 101 }, () => ({ op: 'next' })), expect: [{ k: 'notran', id: 'automation.watch' }] });
      check('D23 a check over a limit keeps that it was cut', long.steps.length === 100 && JSON.stringify(long.cut) === '["steps"]', long.cut);
      const rl = await runCheck(long, oo(D));
      check('D23 ... and is unsure when replayed, never a pass', !rl.ok && /was cut/.test(rl.unsure), rl.unsure);
      check('D23 ... one within the limits has no cut', !('cut' in cleanCheck({ id: 'n8', steps: [{ op: 'next' }], expect: [{ k: 'ran', id: 'a.b' }] })), null);
    }
    check('checks: steps and expectations it doesn\'t know are dropped', cleanCheck({ id: 'x', steps: [{ op: 'next' }, { op: 'shell', cmd: 'rm' }], expect: [{ k: 'ran', id: 'a.b' }, { k: 'eval', id: 'x' }] }).steps.length === 1);
  }

  // ---- 0.11.1 device triggers, conditions and actions on an entity: followed as the state ones they stand for
  {
    const reg = { 'aa11': 'binary_sensor.hall_motion', 'bb22': 'light.hall', 'cc33': 'sensor.hall_temp' };
    const sb = make({ 'binary_sensor.hall_motion': S('off'), 'light.hall': S('off'), 'sensor.hall_temp': S('20'), 'light.porch': S('off') }, {
      'automation.dev': { triggers: [{ trigger: 'device', device_id: 'd1', domain: 'binary_sensor', entity_id: 'aa11', type: 'motion', id: 'move' }, { trigger: 'device', device_id: 'd1', domain: 'sensor', entity_id: 'cc33', type: 'temperature', above: 25, id: 'hot' }],
        conditions: [{ condition: 'device', device_id: 'd1', domain: 'light', entity_id: 'bb22', type: 'is_off' }],
        actions: [{ device_id: 'd1', domain: 'light', entity_id: 'bb22', type: 'turn_on' }] },
      'automation.after': { triggers: [{ trigger: 'device', device_id: 'd1', domain: 'binary_sensor', entity_id: 'aa11', type: 'no_motion', for: { minutes: 2 } }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] },
    }, { o: { entityOf: (x) => reg[x] || null } });
    await sb.start();
    check('0.11.1 entity device triggers are followed: not named as ones the sandbox doesn\'t follow', !sb.log.some((e) => e.kind === 'note' && /device/.test(e.text)), sb.log.filter((e) => e.kind === 'note'));
    await sb.userSet('binary_sensor.hall_motion', 'on');
    check('0.11.1 a binary sensor\'s device trigger "motion" fires on it turning on (registry id → entity)', kinds(sb, 'trigger').some((e) => e.key === 'automation.dev'));
    check('0.11.1 ... its device condition (light is off) passes without asking you, and its device action turns the light on', st(sb, 'light.hall') === 'on' && sb.asks.length === 0, sb.asks);
    await sb.userSet('binary_sensor.hall_motion', 'off');
    check('0.11.1 "no motion" for 2 minutes waits', st(sb, 'light.porch') === 'off');
    await sb.advance(2 * MIN);
    check('0.11.1 ... and fires after them', st(sb, 'light.porch') === 'on');
    await sb.userSet('light.hall', 'off');
    await sb.userSet('sensor.hall_temp', '26');
    check('0.11.1 a sensor\'s device trigger with above: a numeric state trigger', kinds(sb, 'trigger').filter((e) => e.key === 'automation.dev').length === 2);
    const lib2 = require('./lib/board-lib');
    check('0.11.1 binary sensor types: no_/not_ are off, locked is off, not_locked on', lib2.sbxBinOn('no_motion') === 'off' && lib2.sbxBinOn('not_opened') === 'off' && lib2.sbxBinOn('opened') === 'on' && lib2.sbxBinOn('locked') === 'off' && lib2.sbxBinOn('not_locked') === 'on' && lib2.sbxBinOn('is_bat_low') === 'on');
    check('0.11.1 a device trigger with no entity (an integration\'s own button) is left as it is', lib2.sbxDevTrig({ trigger: 'device', device_id: 'z', domain: 'zha', type: 'remote_button_short_press', subtype: 'turn_on' }, () => null) === null);
  }

  // ---- 0.11.1 an integration's own device trigger (ZHA, Z-Wave, Hue …): pressed by you, every trigger that is it fires
  {
    const btn = { trigger: 'device', device_id: 'zz', domain: 'zha', type: 'remote_button_short_press', subtype: 'turn_on' };
    const sb = make({ 'light.desk': S('off'), 'light.lamp': S('off') }, {
      'automation.on': { triggers: [btn], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.desk' } }] },
      'automation.off': { triggers: [Object.assign({}, btn, { subtype: 'turn_off' })], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.lamp' } }] },
    });
    await sb.start();
    const ins = sb.inputs();
    check('0.11.1 inputs: both buttons are there to press, named by device, type and subtype', ins.presses.length === 2 && ins.presses.some((x) => /remote button short press · turn on/.test(x.label)), ins.presses);
    await sb.userPress(ins.presses.find((x) => /turn on$/.test(x.label)).key);
    check('0.11.1 pressing one fires the automation on it, not the other', st(sb, 'light.desk') === 'on' && st(sb, 'light.lamp') === 'off');
  }

  // ---- 0.13.0 a device's own trigger pressed with a choice (a scene button's key): every trigger it satisfies starts,
  // one set to another choice doesn't; one no automation uses can be pressed too
  {
    const scene = (key, value) => Object.assign({ trigger: 'device', device_id: 'kp', domain: 'zwave_js', type: 'event.value_notification.central_scene', property: 'scene', property_key: key, endpoint: 0, command_class: 91, subtype: 'Endpoint 0 Scene ' + key }, value === undefined ? {} : { value });
    const on = (id) => [{ action: 'light.turn_on', target: { entity_id: id } }];
    const fields = [{ name: 'value', required: false, options: [['0', 'KeyPressed'], ['1', 'KeyReleased'], ['2', 'KeyHeldDown']] }];
    const listed = scene('001'); delete listed.trigger; listed.platform = 'device'; listed.metadata = {};
    const sb = make({ 'light.a': S('off'), 'light.b': S('off'), 'light.c': S('off') }, {
      'automation.pressed': { triggers: [scene('001', 0)], actions: on('light.a') },
      'automation.any': { triggers: [scene('001')], actions: on('light.b') },
      'automation.two': { triggers: [scene('002')], actions: on('light.c') },
    }, { o: { pressMore: (t) => { const o = fields[0].options.find((x) => t.value != null && x[0] === String(t.value)); return o ? o[1] : ''; } } });
    await sb.start();
    const ins = sb.inputs();
    check('0.13.0 a Z-Wave scene button is named by its device, its kind, the button and the choice set', ins.presses.some((x) => /^device:kp: central scene · Endpoint 0 Scene 001 · KeyPressed$/.test(x.label)), ins.presses);
    await sb.userPress(lib.sbxPressKey(Object.assign({}, listed, { value: 2 })));
    check('0.13.0 the button held: the trigger with no key set starts, the one set to pressed and the other button\'s don\'t', st(sb, 'light.b') === 'on' && st(sb, 'light.a') === 'off' && st(sb, 'light.c') === 'off');
    // generic (non-Z-Wave/non-MQTT) device trigger with a value choice goes through sbxPressHits()
    const gen = (btn, value) => Object.assign({ trigger: 'device', device_id: 'btn1', domain: 'hue', type: 'remote_button', subtype: btn }, value === undefined ? {} : { value });
    const gsb = make({ 'light.g1': S('off'), 'light.g2': S('off') }, {
      'automation.g_pressed': { triggers: [gen('top', 0)], actions: on('light.g1') },
      'automation.g_any': { triggers: [gen('top')], actions: on('light.g2') },
    });
    await gsb.start();
    await gsb.userPress(lib.sbxPressKey(gen('top', 2)));
    check('0.13.2 the button held (generic device trigger choice via sbxPressHits)', st(gsb, 'light.g2') === 'on' && st(gsb, 'light.g1') === 'off');
    await gsb.userPress(lib.sbxPressKey(gen('top', 0)));
    check('0.13.2 generic device trigger matching choice starts both', st(gsb, 'light.g1') === 'on' && st(gsb, 'light.g2') === 'on');
    await sb.userSet('light.b', 'off');
    await sb.userPress(lib.sbxPressKey(Object.assign({}, listed, { value: 0 })));
    check('0.13.0 the button pressed: both its triggers start (the value 0 in the config matches the choice "0")', st(sb, 'light.a') === 'on' && st(sb, 'light.b') === 'on' && st(sb, 'light.c') === 'off');
    const tv = kinds(sb, 'trigger').filter((e) => e.key === 'automation.any').pop();
    check('0.13.0 ... its trigger variables are the event Home Assistant fires for it, with the choice pressed', !!tv && tv.vars.trigger.platform === 'event' && tv.vars.trigger.event.event_type === 'zwave_js_value_notification' && tv.vars.trigger.event.data.value_raw === 0 && tv.vars.trigger.event.data.property_key === '001', tv);
    check('0.13.0 the press is said with the device trigger it was, the choice named', sb.log.some((e) => e.kind === 'did' && e.key === 'device:kp' && /central scene · Endpoint 0 Scene 001 · KeyPressed/.test(e.text)), sb.log.filter((e) => e.kind === 'did'));
    check('0.13.0 which of a device\'s triggers the Press row offers: one with no entity, and choices only from a list',
      lib.sbxDevPressable(listed, { extra_fields: [{ type: 'select', name: 'value', options: [['0', 'KeyPressed']], optional: true }] })
      && !lib.sbxDevPressable({ platform: 'device', device_id: 'kp', domain: 'zwave_js', type: 'zwave_js.value_updated.value' }, { extra_fields: [{ type: 'select', name: 'command_class', options: [['91', 'Central Scene']], required: true }, { type: 'string', name: 'property', required: true }] })
      && !lib.sbxDevPressable({ platform: 'device', device_id: 'kp', domain: 'sensor', type: 'battery_level', entity_id: 'abc' }, {})
      && lib.sbxDevFields({ extra_fields: [{ type: 'select', name: 'value', options: [['0', 'KeyPressed']] }, { type: 'positive_time_period_dict', name: 'for' }] }).map((f) => f.name).join() === 'value');
  }

  // ---- 0.13.0 an MQTT device trigger is the MQTT trigger it stands for: a message on its topic starts it, and pressing
  // it sends that message, which everything else on the topic hears too
  {
    const defs = [
      { device_id: 'rm', type: 'button_short_press', subtype: 'on', discovery_id: 'rm on', topic: 'fb/remote/action', payload: 'on_single', value_template: null },
      { device_id: 'rm', type: 'button_short_press', subtype: 'off', discovery_id: 'rm off', topic: 'fb/remote/action', payload: 'off_single', value_template: null },
      { device_id: 'z2', type: 'action', subtype: 'single', discovery_id: 'z2 single', topic: 'z2m/knob', payload: 'single', value_template: '{{ value_json.action }}' },
      { device_id: 'odd', type: 'action', subtype: 'x', discovery_id: 'odd x', topic: 'odd/t', payload: 'X', value_template: '{{ value | upper }}' },
    ];
    const dev = (device_id, type, subtype) => ({ trigger: 'device', domain: 'mqtt', device_id, type, subtype });
    const on = (id) => [{ action: 'light.turn_on', target: { entity_id: id } }];
    let sb;
    const tpl = async (t, v) => {
      if (/value_json\.action/.test(t)) return { ok: true, value: v && v.value_json ? v.value_json.action : undefined };
      if (/value \| upper/.test(t)) return { ok: true, value: String((v && v.value) || '').toUpperCase() };
      return stubTpl(sb)(t, v);
    };
    sb = make({ 'light.on': S('off'), 'light.off': S('off'), 'light.any': S('off'), 'light.knob': S('off'), 'light.odd': S('off') }, {
      'automation.on': { triggers: [dev('rm', 'button_short_press', 'on')], actions: on('light.on') },
      // named by the discovery id Home Assistant looks it up by first (its subtype since renamed)
      'automation.off': { triggers: [Object.assign(dev('rm', 'button_short_press', 'off_was'), { discovery_id: 'rm off' })], actions: on('light.off') },
      'automation.topic': { triggers: [{ trigger: 'mqtt', topic: 'fb/remote/#' }], actions: on('light.any') },
      'automation.knob': { triggers: [dev('z2', 'action', 'single')], actions: on('light.knob') },
      'automation.odd': { triggers: [dev('odd', 'action', 'x')], actions: on('light.odd') },
    }, { o: { devMqtt: defs, tpl } });
    await sb.start();
    const ins = sb.inputs();
    check('0.13.0 the MQTT device triggers are on the Press row by their device, type and subtype', ['device:rm: button short press · on', 'device:rm: button short press · off was', 'device:z2: action · single'].every((l) => ins.presses.some((x) => x.label === l)), ins.presses);
    await sb.userMqtt('fb/remote/action', 'on_single');
    check('0.13.0 a message with its payload on its topic starts it (and the trigger on the whole topic), not the other button', st(sb, 'light.on') === 'on' && st(sb, 'light.off') === 'off' && st(sb, 'light.any') === 'on');
    await sb.userSet('light.any', 'off');
    await sb.userPress(ins.presses.find((x) => x.label === 'device:rm: button short press · off was').key);
    const sent = kinds(sb, 'mqtt').pop();
    check('0.13.0 pressing one (found by its discovery id) sends its payload on its topic', !!sent && sent.text === 'fb/remote/action' && sent.payload === 'off_single' && sent.by == null, sent);
    check('0.13.0 ... which starts it and everything else on the topic', st(sb, 'light.off') === 'on' && st(sb, 'light.any') === 'on');
    check('0.13.0 ... its start said as the device\'s button', kinds(sb, 'trigger').some((e) => e.key === 'automation.off' && e.text === 'Pressed: device:rm: button short press · off was'), kinds(sb, 'trigger').map((e) => e.text));
    check('0.13.0 ... said as a press of the device, the message caused by it', sb.log.some((e) => e.kind === 'did' && e.key === 'device:rm' && e.id === sent.cause), { sent, did: kinds(sb, 'did') });
    await sb.userPress(ins.presses.find((x) => x.label === 'device:z2: action · single').key);
    check('0.13.0 a value template reading value_json.action: the payload goes as JSON, and the trigger starts', kinds(sb, 'mqtt').pop().payload === '{"action":"single"}' && st(sb, 'light.knob') === 'on', kinds(sb, 'mqtt'));
    await sb.userPress(lib.sbxPressKey(dev('odd', 'action', 'x')));
    check('0.13.0 a template that does more than read a value: the payload as it is, the trigger started anyway, and said', st(sb, 'light.odd') === 'on' && sb.log.some((e) => e.kind === 'note' && /couldn't be worked out/.test(e.text)));
    check('0.13.0 the message an MQTT press sends, by value template', lib.sbxMqttSend('on', null).payload === 'on' && lib.sbxMqttSend('on', '{{ value }}').exact
      && lib.sbxMqttSend('SINGLE', "{{ value_json['Button1'].Action }}").payload === '{"Button1":{"Action":"SINGLE"}}' && lib.sbxMqttSend('1', '{{ value_json.a.b }}').payload === '{"a":{"b":"1"}}'
      && lib.sbxMqttSend('x', '{{ value_json.a | lower }}').exact === false && lib.sbxMqttSend(null, null).payload === '');
    // a check made with the press replays it as the message, from the topics it's given
    const c = lib.cleanCheck({ id: 'c1', at: at('20:00'), steps: [{ op: 'press', key: lib.sbxPressKey(dev('rm', 'button_short_press', 'on')) }], expect: [{ k: 'state', id: 'light.on', state: 'on' }, { k: 'state', id: 'light.any', state: 'on' }] });
    const r = await runCheck(c, { states: { 'light.on': S('off'), 'light.any': S('off') }, items: [{ id: 'automation.on', cfg: { triggers: [dev('rm', 'button_short_press', 'on')], actions: on('light.on') } }, { id: 'automation.topic', cfg: { triggers: [{ trigger: 'mqtt', topic: 'fb/remote/#' }], actions: on('light.any') } }], devMqtt: defs, tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
    check('0.13.0 a saved check\'s press of an MQTT button replays as its message', r.ok, r.res);
  }

  // ---- 0.13.0 Z-Wave values: a value reported starts the value-updated triggers on it (from and to as Home Assistant
  // reads them), moves the entities that show it, and a Notification is also its event; a scene button is a value
  // notification, with its event entity
  {
    const LOCK = 'lock.front', OPEN = 'binary_sensor.front_open', BAT = 'sensor.front_battery', EV = 'event.kp_scene_001';
    const zwave = {
      lk: { node_id: 2, home_id: 42, values: [
        { id: '2-98-0-currentMode', cc: 98, cc_name: 'Door Lock', endpoint: 0, property: 'currentMode', property_key: null, label: 'Current lock mode', type: 'number', states: [[0, 'Unsecured'], [255, 'Secured']], value: 0, stateful: true, entities: [[LOCK, null]] },
        { id: '2-113-0-Access Control-Door state', cc: 113, cc_name: 'Notification', endpoint: 0, property: 'Access Control', property_key: 'Door state', label: 'Door state', type: 'number', states: [[22, 'Window/door is open'], [23, 'Window/door is closed']], value: 23, stateful: true, notification_type: 6, entities: [[OPEN, 22]] },
        { id: '2-128-0-level', cc: 128, cc_name: 'Battery', endpoint: 0, property: 'level', property_key: null, label: 'Battery level', type: 'number', states: [], value: 90, stateful: true, entities: [[BAT, null]] },
      ] },
      kp: { node_id: 3, home_id: 42, values: [
        { id: '3-91-0-scene-001', cc: 91, cc_name: 'Central Scene', endpoint: 0, property: 'scene', property_key: '001', label: 'Scene 001', type: 'number', states: [[0, 'KeyPressed'], [1, 'KeyReleased'], [2, 'KeyHeldDown']], value: null, stateful: false, entities: [[EV, null]] },
      ] },
    };
    const on = (id) => [{ action: 'input_boolean.turn_on', target: { entity_id: id } }];
    const vu = (o) => Object.assign({ trigger: 'zwave_js.value_updated', command_class: 98, property: 'currentMode' }, o);
    const sb = make({ [LOCK]: S('unlocked'), [OPEN]: S('off'), [BAT]: S('90'), [EV]: S('unknown', { event_types: ['KeyHeldDown', 'KeyPressed', 'KeyReleased'] }), 'counter.l': S('0'), ...Object.fromEntries('abcdefghijk'.split('').map((x) => ['input_boolean.' + x, S('off')])) }, {
      'automation.a': { triggers: [vu({ device_id: 'lk', to: 'Secured' })], actions: on('input_boolean.a') },
      'automation.b': { triggers: [vu({ entity_id: LOCK, from: 'Unsecured', to: 255 })], actions: on('input_boolean.b') },
      'automation.c': { triggers: [vu({ device_id: ['lk'], to: '0xff' })], actions: on('input_boolean.c') },
      'automation.d': { triggers: [vu({ device_id: 'lk', to: 'Unsecured' })], actions: on('input_boolean.d') },
      'automation.e': { triggers: [{ trigger: 'state', entity_id: LOCK, to: 'locked' }], actions: on('input_boolean.e') },
      'automation.f': { triggers: [{ trigger: 'device', domain: 'zwave_js', device_id: 'lk', type: 'event.notification.notification', command_class: 113, 'type.': 6, event: 22 }], actions: on('input_boolean.f') },
      'automation.g': { triggers: [{ trigger: 'state', entity_id: OPEN, to: 'on' }], actions: on('input_boolean.g') },
      'automation.h': { triggers: [{ trigger: 'device', domain: 'zwave_js', device_id: 'kp', type: 'event.value_notification.central_scene', property: 'scene', property_key: '001', endpoint: 0, command_class: 91, subtype: 'Endpoint 0 Scene 001', value: 2 }], actions: on('input_boolean.h') },
      'automation.i': { triggers: [{ trigger: 'event', event_type: 'zwave_js_value_notification', event_data: { device_id: 'kp', property_key: '001' } }], actions: on('input_boolean.i') },
      'automation.j': { triggers: [{ trigger: 'state', entity_id: EV }], actions: on('input_boolean.j') },
      'automation.k': { triggers: [Object.assign({ trigger: 'device', domain: 'zwave_js', device_id: 'lk', type: 'zwave_js.value_updated.value', command_class: 128, property: 'level', to: '20' })], actions: on('input_boolean.k') },
      'automation.l': { triggers: [vu({ device_id: 'lk' })], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.l' } }] },
    }, { o: { zwave, devOf: (e) => (e.startsWith('lock.front') || e.startsWith('binary_sensor.front') ? 'lk' : null) } });
    await sb.start();
    const ins = sb.inputs();
    const zk = ins.zwave.map((x) => x.dev + '|' + x.id).sort();
    check('0.13.0 inputs: the Z-Wave values the triggers listen for (by device or entity, a scene button, a device trigger)', JSON.stringify(zk) === JSON.stringify(['kp|3-91-0-scene-001', 'lk|2-128-0-level', 'lk|2-98-0-currentMode']), zk);
    check('0.13.0 ... a Notification event the automation waits for is on the Press row, as it\'s set', ins.presses.some((x) => x.label === 'device:lk: notification · type 6, event 22'), ins.presses);
    const b = (x) => st(sb, 'input_boolean.' + x);
    await sb.userZwave('lk', '2-98-0-currentMode', 255);
    check('0.13.0 the lock reports Secured: to by label, from and to by number (found by its entity), to as hex digits; not to Unsecured', b('a') === 'on' && b('b') === 'on' && b('c') === 'on' && b('d') === 'off', ['a', 'b', 'c', 'd'].map(b));
    check('0.13.0 ... the lock entity follows (255 is locked), and that starts its state trigger', st(sb, LOCK) === 'locked' && b('e') === 'on');
    const tv = kinds(sb, 'trigger').find((e) => e.key === 'automation.b').vars.trigger;
    check('0.13.0 ... the trigger variables are Home Assistant\'s', tv.platform === 'zwave_js.value_updated' && tv.previous_value === 'Unsecured' && tv.previous_value_raw === 0 && tv.current_value === 'Secured' && tv.current_value_raw === 255 && tv.node_id === 2 && tv.command_class_name === 'Door Lock' && tv.endpoint === null, tv);
    check('0.13.0 ... and its start is said with the value', kinds(sb, 'trigger').some((e) => e.key === 'automation.a' && /Z-Wave value updated: device:lk: Current lock mode is Secured/.test(e.text)), kinds(sb, 'trigger').map((e) => e.text));
    await sb.userZwave('lk', '2-98-0-currentMode', 0);
    check('0.13.0 back to Unsecured: the lock is unlocked, and only the trigger to Unsecured starts', st(sb, LOCK) === 'unlocked' && b('d') === 'on' && kinds(sb, 'trigger').filter((e) => e.key === 'automation.a').length === 1);
    await sb.userZwave('lk', '2-113-0-Access Control-Door state', 22);
    check('0.13.0 a Notification value (a state, door open): its binary sensor for that state turns on', st(sb, OPEN) === 'on' && b('g') === 'on');
    check('0.13.0 ... and no notification event: Z-Wave JS fires none for a state, so the device trigger on type 6, event 22 doesn\'t start', !kinds(sb, 'event').some((e) => e.text === 'zwave_js_notification') && b('f') === 'off');
    await sb.userPress(ins.presses.find((x) => /notification/.test(x.label)).key);
    const ev = kinds(sb, 'event').find((e) => e.text === 'zwave_js_notification');
    check('0.13.0 pressed on the Press row, that trigger\'s event is fired with the node\'s fields, and it starts', !!ev && ev.data.type === 6 && ev.data.event === 22 && ev.data.node_id === 2 && ev.data.command_class_name === 'Notification' && b('f') === 'on', ev);
    await sb.userZwave('lk', '2-113-0-Access Control-Door state', 23);
    check('0.13.0 ... and off at another', st(sb, OPEN) === 'off');
    await sb.userZwave('lk', '2-128-0-level', 20);
    check('0.13.0 a value-updated device trigger with to as text ("20") starts on 20; the battery sensor shows it', b('k') === 'on' && st(sb, BAT) === '20');
    check('0.13.0 a trigger on the lock\'s mode (any change) started on each mode reported, not on its door state or battery', st(sb, 'counter.l') === '2', st(sb, 'counter.l'));
    await sb.userZwave('kp', '3-91-0-scene-001', 0);
    check('0.13.0 a scene button pressed: the event triggers on it start (any key), the one waiting for held doesn\'t', b('i') === 'on' && b('h') === 'off');
    check('0.13.0 ... its event entity shows the key, which starts the trigger on it', (sb.get(EV).attributes || {}).event_type === 'KeyPressed' && b('j') === 'on' && kinds(sb, 'event').some((e) => e.text === 'zwave_js_value_notification' && e.data.value === 'KeyPressed' && e.data.value_raw === 0));
    await sb.userZwave('kp', '3-91-0-scene-001', 2);
    check('0.13.0 ... held: the device trigger waiting for it starts', b('h') === 'on');
    check('0.13.0 Home Assistant\'s reading of from and to', lib.sbxZwCoerce('on') === true && lib.sbxZwCoerce('255') === 255 && lib.sbxZwCoerce('0xff') === 255 && lib.sbxZwCoerce('ff') === 255 && lib.sbxZwCoerce('Secured') === 'Secured' && lib.sbxZwCoerce('1.5') === 1.5
      && lib.sbxZwMatch(true, 'x', 1) && !lib.sbxZwMatch('1', 'x', '1') && lib.sbxZwMatch(['Secured', 0], 'Unsecured', 0) && lib.sbxZwMatch(undefined, 'a', 1) && lib.sbxZwMatch('*', 'a', 1));
    check('0.13.0 a trigger whose property key reads as a number ("001") is the value keyed 1, as in Home Assistant', lib.sbxZwId(3, 91, undefined, 'scene', lib.sbxZwInt('001')) === '3-91-0-scene-1');
    // a check keeps a value reported and replays it
    const c = lib.cleanCheck({ id: 'z1', at: at('20:00'), steps: [{ op: 'zwave', dev: 'lk', id: '2-98-0-currentMode', value: 255 }], expect: [{ k: 'state', id: LOCK, state: 'locked' }, { k: 'state', id: 'input_boolean.a', state: 'on' }] });
    const r = await runCheck(c, { states: { [LOCK]: S('unlocked'), 'input_boolean.a': S('off') }, items: [{ id: 'automation.a', cfg: { triggers: [vu({ device_id: 'lk', to: 'Secured' })], actions: on('input_boolean.a') } }], zwave, tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
    check('0.13.0 a saved check keeps a Z-Wave value reported and replays it', c.steps[0].op === 'zwave' && c.steps[0].value === 255 && r.ok, r.res);
  }

  // ---- 0.11.1 any trigger the sandbox can't see coming (Z-Wave value updated, geo location): fired from the Press row
  {
    const zw = { trigger: 'zwave_js.value_updated', entity_id: 'lock.front', command_class: 98, property: 'latchStatus', to: 'open' };
    const sb = make({ 'light.hall': S('off') }, { 'automation.zw': { triggers: [zw], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.hall' } }] } });
    await sb.start();
    const ins = sb.inputs(), x = ins.presses.find((y) => /^zwave_js\.value_updated/.test(y.label));
    check('0.11.1 a trigger the sandbox can\'t see coming is offered to fire, named by its settings', !!x && /property latchStatus/.test(x.label), ins.presses);
    check('0.11.1 ... and the note at the start says where', sb.log.some((e) => e.kind === 'note' && /Press row/.test(e.text) && /zwave_js\.value_updated/.test(e.text)));
    await sb.userPress(x.key);
    check('0.11.1 firing it runs the automation, with the trigger\'s settings as its trigger variables', st(sb, 'light.hall') === 'on' && kinds(sb, 'trigger')[0].text.includes('zwave_js'), kinds(sb, 'trigger'));
  }

  // ---- 0.11.1 saved checks keep the new steps (a press, an attribute set, Home Assistant starting) and replay them
  {
    const btn = { trigger: 'device', device_id: 'zz', domain: 'zha', type: 'remote_button_short_press', subtype: 'turn_on' };
    const items = [{ id: 'automation.on', cfg: { triggers: [btn], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.desk' } }] } },
      { id: 'automation.boot', cfg: { triggers: [{ trigger: 'homeassistant', event: 'start' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] } }];
    const c = lib.cleanCheck({ id: 'c1', at: at('20:00'), steps: [{ op: 'press', key: lib.sbxPressKey(btn) }, { op: 'set', id: 'light.lamp', state: null, attrs: { brightness: 10 } }, { op: 'ha', event: 'start' }, { op: 'shell' }],
      expect: [{ k: 'state', id: 'light.desk', state: 'on' }, { k: 'state', id: 'light.porch', state: 'on' }] });
    check('0.11.1 checks keep a press, an attribute set and Home Assistant starting (and drop what they don\'t know, 0.37.2: marking the check)', !!c && c.steps.map((x) => x.op).join() === 'press,set,ha' && c.steps[1].attrs.brightness === 10 && c.steps[1].state === null && c.cut.join() === 'unknown', c);
    const r = await runCheck(c, { states: { 'light.desk': S('off'), 'light.porch': S('off'), 'light.lamp': S('on', { brightness: 200 }) }, items, tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
    check('0.11.1 ... and replay them: the button, the restart, the attribute (0.37.2: all as expected, and unsure for the step it dropped)', r.res.every((x) => x.ok) && !r.ok && /doesn.t know/.test(r.unsure) && r.log.some((e) => e.kind === 'state' && e.key === 'light.lamp'), r);
  }

  // ---- 0.11.1 zones: triggers and conditions on a person's state
  {
    const sb = make({ 'person.sam': S('not_home'), 'zone.home': S('1', { friendly_name: 'Home' }), 'zone.work': S('0', { friendly_name: 'Work' }), 'light.l': S('off'), 'light.w': S('off') }, {
      'automation.home': { triggers: [{ trigger: 'zone', entity_id: 'person.sam', zone: 'zone.home', event: 'enter' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] },
      'automation.left_work': { triggers: [{ trigger: 'zone', entity_id: 'person.sam', zone: 'zone.work', event: 'leave' }], conditions: [{ condition: 'zone', entity_id: 'person.sam', zone: 'zone.home' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.w' } }] },
    });
    await sb.start();
    const z = sb.inputs().ents.find((x) => x.id === 'person.sam');
    check('0.11.1 inputs: a person in a zone trigger is offered its zones by name, and away', !!z && ['home', 'Work', 'not_home'].every((v) => z.vals.some((y) => y.v === v)), z);
    await sb.userSet('person.sam', 'Work');
    check('0.11.1 entering another zone isn\'t entering home', st(sb, 'light.l') === 'off');
    await sb.userSet('person.sam', 'home');
    check('0.11.1 entering home (state "home") fires the zone trigger', st(sb, 'light.l') === 'on');
    check('0.11.1 leaving work fires, and its zone condition (at home) passes', st(sb, 'light.w') === 'on' && sb.asks.length === 0, sb.asks);
  }

  // ---- 0.11.1 the sun follows the sandbox clock: sun.sun, sun triggers with offsets, sun conditions
  {
    const sun = S('above_horizon', { next_setting: new Date(at('16:50')).toISOString(), next_rising: new Date(at('07:00') + 86400000).toISOString() });
    const sb = make({ 'sun.sun': sun, 'light.p': S('off'), 'light.q': S('off') }, {
      'automation.dusk': { triggers: [{ trigger: 'sun', event: 'sunset', offset: '-00:30:00' }], conditions: [{ condition: 'sun', before: 'sunset' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.p' } }] },
      'automation.night': { triggers: [{ trigger: 'state', entity_id: 'sun.sun', to: 'below_horizon' }], conditions: [{ condition: 'sun', after: 'sunset', before: 'sunrise' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.q' } }] },
    }, { now: at('12:00') });
    await sb.start();
    check('0.11.1 the sun trigger is due at sunset less 30 minutes', sb.pending().some((x) => x.at === at('16:20') && /Sunset/.test(x.label)), sb.pending().map((x) => [new Date(x.at).toISOString(), x.label]));
    await sb.advance(4 * 60 * MIN + 20 * MIN);
    check('0.11.1 ... and fires then; "before sunset" holds at 16:20', st(sb, 'light.p') === 'on' && sb.asks.length === 0, sb.asks);
    await sb.advance(30 * MIN);
    check('0.11.1 at sunset sun.sun goes below the horizon on the sandbox clock', st(sb, 'sun.sun') === 'below_horizon');
    check('0.11.1 ... "after sunset, before sunrise" is one or the other, so it holds in the evening', st(sb, 'light.q') === 'on');
  }

  // ---- 0.11.1 Home Assistant starting, webhooks, tags, calendars and Assist sentences, done by you
  {
    const sb = make({ 'light.a': S('off'), 'light.b': S('off'), 'light.c': S('off'), 'light.d': S('off'), 'light.e': S('off'), 'calendar.bins': S('off') }, {
      'automation.start': { triggers: [{ trigger: 'homeassistant', event: 'start' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.a' } }] },
      'automation.hook': { triggers: [{ trigger: 'webhook', webhook_id: 'garage-x', allowed_methods: ['POST'] }], actions: [{ condition: 'template', value_template: '{{ 1 }}' }, { action: 'light.turn_on', target: { entity_id: 'light.b' } }] },
      'automation.tag': { triggers: [{ trigger: 'tag', tag_id: 'front-door' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.c' } }] },
      'automation.cal': { triggers: [{ trigger: 'calendar', entity_id: 'calendar.bins', event: 'start', offset: '-1:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.d' } }] },
      'automation.say': { triggers: [{ trigger: 'conversation', command: ['[please] (turn|switch) on the {thing} [light]'] }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.e' } }] },
    });
    await sb.start();
    const ins = sb.inputs();
    check('0.11.1 inputs: Home Assistant start, the webhook, the tag, the calendar and an example sentence',
      JSON.stringify(ins.ha) === '["start"]' && ins.hooks[0].id === 'garage-x' && ins.tags[0] === 'front-door' && ins.cals[0].id === 'calendar.bins' && ins.says[0].v === 'turn on the {thing}', ins);
    await sb.userHA('start');
    await sb.userWebhook('garage-x', { a: 1 }, 'GET');
    check('0.11.1 Home Assistant starting fires its trigger; a webhook called with a method it doesn\'t allow doesn\'t', st(sb, 'light.a') === 'on' && st(sb, 'light.b') === 'off');
    await sb.userWebhook('garage-x', { a: 1 }, 'POST');
    await sb.userTag('front-door');
    await sb.userCalendar('calendar.bins', 'start', 'Bins out');
    check('0.11.1 the webhook, the tag and the calendar event fire theirs', st(sb, 'light.b') === 'on' && st(sb, 'light.c') === 'on' && st(sb, 'light.d') === 'on');
    check('0.11.1 a tag scanned is also Home Assistant\'s tag_scanned event', kinds(sb, 'event').some((e) => e.text === 'tag_scanned'));
    await sb.userSay('turn off the kitchen');
    check('0.11.1 a sentence that doesn\'t match the template doesn\'t fire', st(sb, 'light.e') === 'off');
    await sb.userSay('Please turn on the kitchen light');
    const said = kinds(sb, 'trigger').find((e) => e.key === 'automation.say');
    check('0.11.1 one that matches fires it ([optional], (a|b), {slot})', st(sb, 'light.e') === 'on' && !!said, said);
    await sb.userSay('switch on the hall');
    check('0.11.1 ... the optional words can be left out', kinds(sb, 'trigger').filter((e) => e.key === 'automation.say').length === 2);
  }

  // ---- 0.11.1 inputs: what to set, with the values that matter (thresholds both sides, per-entity triggers, presses)
  {
    const sb = make({ 'sensor.co2': S('760', { device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' }), 'light.l': S('on', { brightness: 120 }), 'event.button': S('2026-11-17T10:00:00Z', { event_types: ['single', 'double'] }), 'timer.t': S('idle'), 'input_number.n': S('3') }, {
      'automation.high': { triggers: [{ trigger: 'air_quality.co2_crossed_threshold', target: { entity_id: 'sensor.co2' }, options: { behavior: 'each', threshold: { type: 'above', value: { active_choice: 'number', number: 1100 } } } }], actions: [] },
      'automation.dim': { triggers: [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: 'light.l' }, options: { threshold: { type: 'below', value: { number: 40 } } } }], actions: [] },
      'automation.dbl': { triggers: [{ trigger: 'event.received', target: { entity_id: 'event.button' }, options: { event_type: ['double'] } }], actions: [] },
      'automation.n': { triggers: [{ trigger: 'numeric_state', entity_id: 'input_number.n', above: 2.5 }], conditions: [{ condition: 'state', entity_id: 'timer.t', state: 'active' }], actions: [] },
    });
    await sb.start();
    const ins = sb.inputs(), one = (id, attr) => ins.ents.find((x) => x.id === id && x.attr === (attr || null));
    const co2 = one('sensor.co2'), br = one('light.l', 'brightness'), ev = one('event.button'), n = one('input_number.n'), tm = one('timer.t');
    check('0.11.1 CO2 above 1100: 1101 (crosses it) and 1100 (doesn\'t)', !!co2 && co2.vals.map((x) => x.v).join() === '1101,1100', co2);
    check('0.11.1 brightness below 40 %: the attribute, with 101 and 102 of 255', !!br && br.vals.map((x) => x.v).join() === '101,102', br);
    check('0.11.1 an event entity: a press of the type the trigger waits for', !!ev && ev.vals.length === 1 && ev.vals[0].v === lib.SBX_PRESS + 'double', ev);
    check('0.11.1 a decimal threshold steps by its own decimals: above 2.5 → 2.6', !!n && n.vals[0].v === '2.6', n);
    check('0.11.1 a condition\'s entity and state are there too', !!tm && tm.vals.some((x) => x.v === 'active'), tm);
    await sb.userSet('event.button', '2026-11-17T20:00:00.000Z', { event_type: 'double' });
    check('0.11.1 an event entity set with its event type fires event.received', kinds(sb, 'trigger').some((e) => e.key === 'automation.dbl'));
  }

  // ---- 0.11.1 scenes set what they hold; timers say their last transition (Home Assistant's timer triggers read it)
  {
    const sb = make({ 'scene.evening': S('2026-11-16T20:00:00Z', { id: 's1', entity_id: ['light.a', 'light.b'] }), 'light.a': S('off'), 'light.b': S('on'), 'timer.t': S('idle', { duration: '0:05:00' }), 'light.c': S('off') }, {
      'script.go': { sequence: [{ action: 'scene.turn_on', target: { entity_id: 'scene.evening' } }, { action: 'timer.start', target: { entity_id: 'timer.t' } }] },
      'automation.done': { triggers: [{ trigger: 'timer.finished', target: { entity_id: 'timer.t' } }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.c' } }] },
    }, { o: { scene: async (id) => (id === 'scene.evening' ? { entities: { 'light.a': { state: 'on', brightness: 200 }, 'light.b': 'off' } } : null) } });
    await sb.start();
    await sb.userRun('script.go', true, null);
    check('0.11.1 a scene sets what its config holds, with attributes', st(sb, 'light.a') === 'on' && sb.get('light.a').attributes.brightness === 200 && st(sb, 'light.b') === 'off');
    check('0.11.1 ... and its own state becomes the time it was activated', st(sb, 'scene.evening') !== '2026-11-16T20:00:00Z');
    check('0.11.1 a timer started says so in last_transition', sb.get('timer.t').attributes.last_transition === 'started');
    await sb.advance(5 * MIN);
    check('0.11.1 ... finished too, so the timer.finished per-entity trigger fires', sb.get('timer.t').attributes.last_transition === 'finished' && st(sb, 'light.c') === 'on');
  }

  // ---- 0.11.2 variables at each step, step-through and breakpoints
  {
    const sb = make({ 'binary_sensor.door': S('off'), 'light.l': S('off'), 'light.m': S('off') }, {
      'automation.door': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', id: 'opened' }], conditions: [{ condition: 'state', entity_id: 'light.l', state: 'off' }],
        actions: [{ variables: { who: 'door' } }, { action: 'light.turn_on', target: { entity_id: 'light.l' } }, { action: 'light.turn_on', target: { entity_id: 'light.m' } }] },
    });
    await sb.start();
    await sb.userSet('binary_sensor.door', 'on');
    const call = sb.log.find((e) => e.kind === 'call' && e.ents.includes('light.l'));
    check('0.11.2 a call keeps the variables of its run: the trigger and what the run set', !!call && !!call.vars && !!call.vars.trigger && call.vars.trigger.id === 'opened' && call.vars.trigger.to_state.state === 'on' && call.vars.who === 'door', call && call.vars);
    check('0.11.2 ... the trigger entry its trigger, the condition its variables', !!kinds(sb, 'trigger')[0].vars.trigger && !!kinds(sb, 'cond')[0].vars, kinds(sb, 'cond'));
    // stepping: the run waits before each condition and action
    const sb2 = make({ 'binary_sensor.door': S('off'), 'light.l': S('off'), 'light.m': S('off') }, {
      'automation.door': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }], conditions: [{ condition: 'state', entity_id: 'light.l', state: 'off' }],
        actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }, { action: 'light.turn_on', target: { entity_id: 'light.m' } }] },
    });
    await sb2.start();
    sb2.stepping = true;
    await sb2.userSet('binary_sensor.door', 'on');
    const pauses = () => sb2.log.filter((e) => e.kind === 'pause');
    check('0.11.2 stepping: the run waits before its condition, nothing done yet', pauses().length === 1 && /condition/.test(pauses()[0].text) && st(sb2, 'light.l') === 'off' && sb2.paused.size === 1, pauses());
    sb2.resume([...sb2.paused.keys()][0]); await sb2.settle();
    check('0.11.2 Step: the condition, then a wait before the first action', pauses().length === 2 && kinds(sb2, 'cond').length === 1 && st(sb2, 'light.l') === 'off');
    sb2.resume([...sb2.paused.keys()][0]); await sb2.settle();
    check('0.11.2 Step: the first light on, waiting before the second', st(sb2, 'light.l') === 'on' && st(sb2, 'light.m') === 'off' && sb2.paused.size === 1);
    sb2.stepping = false; sb2.resumeAll(); await sb2.settle();
    check('0.11.2 Continue: the rest runs', st(sb2, 'light.m') === 'on' && sb2.paused.size === 0 && kinds(sb2, 'run')[0].outcome === 'finished');
    // a breakpoint on one automation stops only it
    const sb3 = make({ 'binary_sensor.door': S('off'), 'light.l': S('off'), 'light.m': S('off') }, {
      'automation.a': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] },
      'automation.b': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.m' } }] },
    });
    await sb3.start();
    sb3.breaks.add('automation.b');
    await sb3.userSet('binary_sensor.door', 'on');
    check('0.11.2 a breakpoint stops its automation only', st(sb3, 'light.l') === 'on' && st(sb3, 'light.m') === 'off' && sb3.paused.size === 1);
    sb3.stopAll(); await sb3.settle();
    check('0.11.2 a paused run stopped lets go of its pause', sb3.paused.size === 0 && kinds(sb3, 'run').some((e) => e.key === 'automation.b' && e.outcome === 'cancelled'), kinds(sb3, 'run'));
  }

  // ---- 0.11.2 how devices answer: slowly (moving first), not at all, unavailable
  {
    const sb = make({ 'binary_sensor.btn': S('off'), 'cover.g': S('closed'), 'lock.f': S('unlocked'), 'light.x': S('off') }, {
      'automation.go': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.btn', to: 'on' }], actions: [{ action: 'cover.open_cover', target: { entity_id: 'cover.g' } }, { action: 'lock.lock', target: { entity_id: 'lock.f' } }, { action: 'light.turn_on', target: { entity_id: 'light.x' } }] },
    });
    await sb.start();
    sb.setBehave('cover.g', 'slow', 15000); sb.setBehave('lock.f', 'fails'); sb.setBehave('light.x', 'unavailable');
    await sb.userSet('binary_sensor.btn', 'on');
    check('0.11.2 a slow cover is opening first', st(sb, 'cover.g') === 'opening' && sb.pending().some((x) => /answers/.test(x.label)));
    check('0.11.2 a lock that fails jams, and the timeline says so', st(sb, 'lock.f') === 'jammed' && sb.log.some((e) => e.kind === 'note' && e.warn && /didn't answer/.test(e.text)));
    check('0.11.2 a light set to go unavailable does', st(sb, 'light.x') === 'unavailable');
    await sb.advance(15000);
    check('0.11.2 ... and the cover is open 15 s later', st(sb, 'cover.g') === 'open');
    check('0.11.2 checks keep how a device answers', JSON.stringify(lib.cleanCheck({ id: 'x', at: 1, steps: [{ op: 'behave', id: 'cover.g', how: 'slow', ms: 15000 }, { op: 'behave', id: 'cover.g', how: 'weird' }], expect: [{ k: 'state', id: 'cover.g', state: 'open' }] }).steps) === '[{"op":"behave","id":"cover.g","how":"slow","ms":15000}]');
  }

  // ---- 0.11.2 coverage and the explorer
  {
    const items = {
      'automation.door': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }, { trigger: 'time', at: '23:00:00' }],
        actions: [{ choose: [{ conditions: [{ condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' }], sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] }], default: [{ action: 'light.turn_off', target: { entity_id: 'light.l' } }] }] },
      'automation.fight': { triggers: [{ trigger: 'state', entity_id: 'light.l', to: 'on' }], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.l' } }] },
      'automation.never': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.x', to: 'on' }], conditions: [{ condition: 'state', entity_id: 'input_boolean.y', state: 'on' }], actions: [] },
      'automation.unknown': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.btn', to: 'on' }], actions: [{ action: 'vacuum.weird_thing', target: { entity_id: 'vacuum.v' } }] },
    };
    const states = { 'binary_sensor.door': S('off'), 'binary_sensor.btn': S('off'), 'light.l': S('off'), 'sun.sun': S('below_horizon'), 'input_boolean.x': S('off'), 'input_boolean.y': S('off'), 'vacuum.v': S('docked') };
    const sb = make(states, items);
    await sb.start();
    await sb.userSet('binary_sensor.door', 'on');
    const cov = lib.sbxCoverage([sb], Object.entries(items).map(([id, cfg]) => ({ id, cfg: sb.items.get(id).cfg })), (k) => k);
    const at = (id, path) => cov.find((x) => x.id === id && x.path === path) || {};
    check('0.11.2 coverage: the door trigger fired, the 23:00 one didn\'t', at('automation.door', 't/0').hit === true && at('automation.door', 't/1').hit === false, cov.filter((x) => x.id === 'automation.door'));
    check('0.11.2 ... the choose option taken, its condition seen true only, the default not taken', at('automation.door', 'a/0/choose/0').hit === true && at('automation.door', 'a/0/choose/0/if/0').t === true && at('automation.door', 'a/0/choose/0/if/0').f === false && at('automation.door', 'a/0/default').hit === false);
    await sb.userSet('input_boolean.x', 'on');
    const no = lib.sbxCoverage([sb], [{ id: 'automation.never', cfg: sb.items.get('automation.never').cfg }], (k) => k).find((x) => x.kind === 'cond') || {};
    check('0.11.2 ... a condition that said no is seen false only', no.f === true && no.t === false, no);
    // the explorer (0.39.0: lib/sandbox/reach.js; tests/explore.test.js has its search): from the same start
    const mk = () => make(states, items);
    const tries = lib.sbxTries((await (async () => { const e = mk(); await e.start(); return e; })()).inputs());
    check('0.11.2 explorer: a day passing is tried, and each value Set offers', tries[0].what === 'A day passes, nothing else done' && tries.some((r) => r.step.op === 'set' && r.step.id === 'binary_sensor.door' && r.step.state === 'on'), tries.map((r) => r.what));
    const ex = lib.reachNew(Object.keys(items));
    await lib.sbxReach(mk, ex, { budget: 8000, tz: TZ });
    const res = lib.reachResult(ex), piece = (id) => res.pieces.find((p) => p.id === id);
    check('0.11.2 ... the 23:00 trigger is reached by the day passing, with nothing done', piece('automation.door').level === 2 && res.all.get(piece('automation.door').key).steps.every((x) => x.op === 'advance'), res.all.get(piece('automation.door').key).steps);
    check('0.11.2 ... a call it can\'t model is said, with the scenario that made it', res.unknown.some((x) => x.svc === 'vacuum.weird_thing' && res.all.has(x.key)), res.unknown);
    check('0.11.2 ... nothing claims "never started" for one that a value starts; one with no actions and a condition is past its condition once that is met', piece('automation.never').level >= 1 && piece('automation.unknown').level === 2, res.pieces);
  }

  // ---- 0.11.3 the sun moves only when something reads it, and the explorer stops a day from its start
  {
    const sun = S('below_horizon', { next_setting: new Date(at('16:50')).toISOString(), next_rising: new Date(at('07:00') + 86400000).toISOString() });
    const items = { 'automation.co2': { triggers: [{ trigger: 'numeric_state', entity_id: 'sensor.co2', above: 1100 }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.l' } }] } };
    const states = { 'sun.sun': sun, 'sensor.co2': S('590'), 'light.l': S('off') };
    let sb = make(states, items, { now: at('21:00') });
    await sb.start();
    await sb.advance(2 * 86400000);
    check('0.11.3 nothing reads sun.sun: it isn\'t moved, logged or due', st(sb, 'sun.sun') === 'below_horizon' && !sb.log.some((x) => x.key === 'sun.sun') && !sb.pending().some((x) => x.key === 'sun.sun'), sb.pending());
    let ex = lib.reachNew(Object.keys(items));
    await lib.sbxReach(() => make(states, items, { now: at('21:00') }), ex, { budget: 4000, tz: TZ });
    check('0.11.3 the explorer\'s tries have no sun changes when nothing reads it', ex.runs.length > 2 && ex.runs.every((r) => !r.log.some((c) => c.key === 'sun.sun')), ex.runs.map((r) => r.log));
    // something reads it (a template): it follows the clock again, and the explorer still stops a day from the start
    const reads = Object.assign({ 'automation.dark': { triggers: [{ trigger: 'template', value_template: "{{ is_state('sun.sun', 'above_horizon') }}" }], actions: [] } }, items);
    ex = lib.reachNew(Object.keys(reads));
    await lib.sbxReach(() => make(states, reads, { now: at('21:00') }), ex, { budget: 4000, tz: TZ });
    // (0.39.0b13: some of its scenarios do several things with waits between, over more than a day: each is held to when its own last thing was done)
    const ends = [];
    await lib.sbxSeek(() => make(states, reads, { now: at('21:00') }), () => null, Object.assign(lib.reachSeekOf(Object.values(reads), TZ, states), { max: 60, budget: 4000, onRun: (r) => {
      const last = r.steps.reduce((n, x, k) => (x.op !== 'advance' ? k : n), -1), by = r.steps.slice(0, last + 1).reduce((n, x) => n + (x.op === 'advance' ? x.ms : 0), 0);
      ends.push({ end: r.eng.now - r.eng.t0, most: Math.max(86400000, by + 3600000), by });
    } }));
    check('0.11.3 the explorer\'s tries each stop within a day of the start (an hour past the last thing done at most), though the sun is always due', ex.runs.length > 2 && ends.length > 20 && ends.some((r) => r.by > 0) && ends.every((r) => r.end <= r.most), ends);
    sb = make(states, reads, { now: at('21:00') });
    await sb.start();
    await sb.advance(12 * 3600000);
    check('0.11.3 ... a template that reads sun.sun makes it follow sunrise', st(sb, 'sun.sun') === 'above_horizon');
  }

  // ---- 0.11.3 a run that awaits goes on only after the work in hand (found by the differential test's random homes,
  // seeds 101 and 404; the corpus has each in Home Assistant's core too)
  {
    const inc = { action: 'counter.increment', target: { entity_id: 'counter.c' } };
    const tog = (id) => ({ action: 'input_boolean.toggle', target: { entity_id: id } });
    const runs = (sb, id) => sb.log.filter((e) => e.kind === 'run' && e.key === id && e.outcome === 'finished').length;
    // woken from its delay at the moment its own for: trigger comes due: still running, so single mode drops that start
    let sb = make({ 'binary_sensor.a': S('off'), 'sensor.t': S('15'), 'counter.c': S('0') }, { 'automation.a': {
      triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a', to: 'on' }, { trigger: 'numeric_state', entity_id: 'sensor.t', above: 30, for: { seconds: 20 } }],
      actions: [{ delay: { seconds: 20 } }, inc] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on');
    await sb.userSet('sensor.t', '35');
    await sb.advance(60000);
    check('0.11.3 a run woken from its delay is still running when its for: trigger comes due at the same moment: one run, not two', st(sb, 'counter.c') === '1' && runs(sb, 'automation.a') === 1
      && sb.log.some((e) => e.kind === 'note' && e.key === 'automation.a' && /already running/i.test(e.text)), sb.log.filter((e) => e.key === 'automation.a').map((e) => [e.kind, e.text || e.outcome]));
    // a timer callback due at the moment a delay ends sees the world before the woken run goes on
    sb = make({ 'binary_sensor.a': S('on'), 'input_boolean.y': S('off'), 'input_boolean.z': S('off') }, {
      'automation.c': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a', to: 'off' }], actions: [{ delay: { seconds: 20 } }, { action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.y' } }] },
      'automation.d': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a', to: 'off', for: { seconds: 20 } }], conditions: [{ condition: 'state', entity_id: 'input_boolean.y', state: 'off' }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.z' } }] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'off');
    await sb.advance(30000);
    check('0.11.3 ... a for: due at the moment another run\'s delay ends is looked at before that run goes on', st(sb, 'input_boolean.z') === 'on' && st(sb, 'input_boolean.y') === 'on', [st(sb, 'input_boolean.y'), st(sb, 'input_boolean.z')]);
    // published: still running while the rest of the change is handed out (a group following the same change)
    sb = make({ 'binary_sensor.a': S('off'), 'binary_sensor.any': S('off'), 'input_boolean.x': S('off') }, { 'automation.a': {
      triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a', to: 'on' }, { trigger: 'state', entity_id: 'binary_sensor.any', to: 'on' }],
      actions: [tog('input_boolean.x'), { action: 'mqtt.publish', data: { topic: 'h/other', payload: 'ON' } }] } },
    { o: { derived: { 'binary_sensor.any': { rule: { kind: 'group', entities: ['binary_sensor.a'], all: false }, reads: ['binary_sensor.a'] } } } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on');
    check('0.11.3 a run that published is still running when a group following the same change starts it: one toggle', st(sb, 'binary_sensor.any') === 'on' && st(sb, 'input_boolean.x') === 'on' && runs(sb, 'automation.a') === 1,
      sb.log.map((e) => [e.kind, e.key, e.text || e.outcome || e.to]));
    // restarted: it starts after the change is handed out, and a second trigger of the same event cancels it first
    sb = make({ 'binary_sensor.b': S('off'), 'input_boolean.x': S('off'), 'counter.c': S('0') }, { 'automation.a': { mode: 'restart',
      triggers: [{ trigger: 'event', event_type: 'fb_go', event_data: { kind: 'press' } }, { trigger: 'event', event_type: 'fb_go' }],
      actions: [tog('input_boolean.x'), inc, { wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.b', to: 'on' }], timeout: { seconds: 30 } }] } });
    await sb.start();
    await sb.userEvent('fb_go', { kind: 'hold' });
    await sb.userEvent('fb_go', { kind: 'press' });
    check('0.11.3 restart: two triggers of one event while a run waits make one new run, the first restart cancelled before it did anything', st(sb, 'counter.c') === '2' && st(sb, 'input_boolean.x') === 'off',
      sb.log.filter((e) => e.key === 'automation.a').map((e) => [e.kind, e.text || e.outcome]));
  }

  // ---- 0.11.2 Home Assistant's order and what it refuses (each found by the differential test, tests/diff)
  {
    const sw = (id, to) => ({ trigger: 'state', entity_id: id, to });
    const on = (id) => ({ action: 'input_boolean.turn_on', target: { entity_id: id } });
    const inc = { action: 'counter.increment', target: { entity_id: 'counter.c' } };
    const base = () => ({ 'binary_sensor.a': S('off'), 'binary_sensor.b': S('off'), 'input_boolean.x': S('off'), 'input_boolean.y': S('off'), 'counter.c': S('0'), 'timer.t': S('idle'), 'input_number.n': S('10', { min: 0, max: 100 }), 'input_select.s': S('low', { options: ['low', 'high'] }) });
    // queued, max 2: one running and one waiting; the rest dropped
    let sb = make(base(), { 'automation.q': { mode: 'queued', max: 2, triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a' }], actions: [inc, { delay: { seconds: 30 } }] } });
    await sb.start();
    for (const v of ['on', 'off', 'on', 'off']) await sb.userSet('binary_sensor.a', v);
    await sb.advance(120e3);
    check('0.11.2 queued with max 2 runs twice for four triggers (the queued one counts)', st(sb, 'counter.c') === '2', st(sb, 'counter.c'));
    // a paused timer started again goes on from where it was
    sb = make(base(), { 'automation.t': { triggers: [sw('binary_sensor.a', 'on')], actions: [{ action: 'timer.start', target: { entity_id: 'timer.t' }, data: { duration: '00:01:00' } }] },
      'automation.p': { triggers: [sw('binary_sensor.b', 'on')], actions: [{ action: 'timer.pause', target: { entity_id: 'timer.t' } }] },
      'automation.go': { triggers: [sw('binary_sensor.b', 'off')], actions: [{ action: 'timer.start', target: { entity_id: 'timer.t' } }] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on'); await sb.advance(20e3); await sb.userSet('binary_sensor.b', 'on');
    const left = (sb.get('timer.t').attributes || {}).remaining;
    await sb.advance(300e3); await sb.userSet('binary_sensor.b', 'off'); await sb.advance(39e3);
    const still = st(sb, 'timer.t');
    await sb.advance(2e3);
    check('0.11.2 a paused timer keeps what was left as Home Assistant writes it, and goes on from there', left === '0:00:40' && still === 'active' && st(sb, 'timer.t') === 'idle', [left, still, st(sb, 'timer.t')]);
    // what Home Assistant refuses stops the run
    sb = make(base(), { 'automation.n': { triggers: [sw('binary_sensor.a', 'on')], actions: [{ action: 'input_number.set_value', target: { entity_id: 'input_number.n' }, data: { value: 150 }, continue_on_error: true }, on('input_boolean.x')] },
      'automation.s': { triggers: [sw('binary_sensor.b', 'on')], actions: [{ action: 'input_select.select_option', target: { entity_id: 'input_select.s' }, data: { option: 'medium' }, continue_on_error: true }, on('input_boolean.y')] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on');
    const run = sb.log.find((e) => e.kind === 'run' && e.key === 'automation.n');
    check('0.11.2 a number set past its range is refused: the run stops there, even with continue_on_error', st(sb, 'input_number.n') === '10' && st(sb, 'input_boolean.x') === 'off' && run && run.outcome === 'error' && /goes from 0 to 100/.test(run.why), run);
    await sb.userSet('binary_sensor.b', 'on');
    check('0.11.2 ... an option a select doesn\'t have is refused too, and continue_on_error carries on from that one', st(sb, 'input_select.s') === 'low' && st(sb, 'input_boolean.y') === 'on');
    // conditions before the mode
    sb = make(base(), { 'automation.r': { mode: 'restart', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a' }], conditions: [{ condition: 'state', entity_id: 'binary_sensor.b', state: 'on' }], actions: [{ delay: { seconds: 30 } }, on('input_boolean.x')] } });
    await sb.start();
    await sb.userSet('binary_sensor.b', 'on'); await sb.userSet('binary_sensor.a', 'on'); await sb.advance(10e3);
    await sb.userSet('binary_sensor.b', 'off'); await sb.userSet('binary_sensor.a', 'off'); await sb.advance(25e3);
    check('0.11.2 restart: a trigger whose conditions fail restarts nothing (conditions come before the mode)', st(sb, 'input_boolean.x') === 'on');
    sb = make(base(), { 'automation.q': { mode: 'queued', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a' }], conditions: [{ condition: 'state', entity_id: 'binary_sensor.b', state: 'on' }], actions: [{ delay: { seconds: 20 } }, inc] } });
    await sb.start();
    await sb.userSet('binary_sensor.b', 'on'); await sb.userSet('binary_sensor.a', 'on'); await sb.userSet('binary_sensor.a', 'off'); await sb.userSet('binary_sensor.b', 'off');
    await sb.advance(60e3);
    check('0.11.2 queued: a waiting run keeps what its conditions said when it was triggered', st(sb, 'counter.c') === '2', st(sb, 'counter.c'));
    // triggers take turns
    sb = make(base(), { 'automation.two': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.a', to: null }, { trigger: 'state', entity_id: 'binary_sensor.a', from: 'off', to: 'on' }], actions: [{ action: 'input_boolean.toggle', target: { entity_id: 'input_boolean.x' } }] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on');
    check('0.11.2 two triggers on one change both run (single mode: the first has ended by the second\'s turn)', st(sb, 'input_boolean.x') === 'off' && kinds(sb, 'run').length === 2, kinds(sb, 'run'));
    sb = make(base(), { 'automation.self': { triggers: [sw('binary_sensor.a', 'on'), sw('input_boolean.x', 'on')], actions: [on('input_boolean.x'), inc] },
      'automation.slow': { triggers: [sw('binary_sensor.b', 'on'), sw('input_boolean.y', 'on')], actions: [on('input_boolean.y'), { delay: { seconds: 5 } }, inc] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on');
    check('0.11.2 an automation that starts itself runs again: the change waits until the run that made it has ended', st(sb, 'counter.c') === '2', st(sb, 'counter.c'));
    await sb.userSet('binary_sensor.b', 'on'); await sb.advance(10e3);
    check('0.11.2 ... but single mode drops it while its run waits', st(sb, 'counter.c') === '3' && sb.log.some((e) => e.kind === 'note' && e.key === 'automation.slow'), st(sb, 'counter.c'));
    sb = make(base(), { 'automation.later': { triggers: [sw('binary_sensor.a', 'on'), sw('input_boolean.x', 'on')], actions: [{ delay: { seconds: 5 } }, on('input_boolean.x'), inc] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on'); await sb.advance(7e3);
    const once = st(sb, 'counter.c');
    await sb.advance(7e3);
    check('0.11.2 ... but after a delay its change is handed out at once, with the run still going: single mode drops it', once === '1' && st(sb, 'counter.c') === '1' && sb.log.some((e) => e.kind === 'note' && e.key === 'automation.later'), [once, st(sb, 'counter.c')]);
    sb = make(Object.assign(base(), { 'counter.d': S('0') }), { 'automation.w': { triggers: [sw('binary_sensor.a', 'on')], actions: [{ wait_for_trigger: [sw('input_boolean.x', 'on')] }, on('input_boolean.y')] },
      'automation.b': { triggers: [sw('binary_sensor.b', 'on')], actions: [on('input_boolean.x'), { action: 'counter.increment', target: { entity_id: 'counter.d' } }] },
      'automation.d': { triggers: [{ trigger: 'state', entity_id: 'counter.d' }], conditions: [{ condition: 'state', entity_id: 'input_boolean.y', state: 'off' }], actions: [inc] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on'); await sb.userSet('binary_sensor.b', 'on');
    check('0.11.2 a wait a change satisfies goes on once that change and the ones queued behind it are handed out', st(sb, 'counter.c') === '1' && st(sb, 'input_boolean.y') === 'on', [st(sb, 'counter.c'), st(sb, 'input_boolean.y')]);
    // ... and while a long run started by that change goes on, the waiting run is still waiting: a queued change that
    // triggers its automation again finds it running
    sb = make(Object.assign(base(), { 'input_boolean.q': S('off'), 'input_boolean.z': S('off'), 'counter.k': S('0') }), {
      'automation.w': { triggers: [sw('binary_sensor.a', 'on'), sw('input_boolean.z', 'on')], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.k' } }, { wait_for_trigger: [sw('input_boolean.x', 'on')] }, inc] },
      'automation.b': { triggers: [sw('binary_sensor.b', 'on')], actions: [on('input_boolean.x')] },
      'automation.r': { triggers: [sw('input_boolean.x', 'on')], actions: [{ repeat: { count: 20, sequence: [{ action: 'input_boolean.toggle', target: { entity_id: 'input_boolean.q' } }] } }, on('input_boolean.z')] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on'); await sb.userSet('binary_sensor.b', 'on');
    check('0.11.2 ... a waiting run is still running until the handing out is done (single mode drops the next)', st(sb, 'counter.k') === '1' && st(sb, 'counter.c') === '1', [st(sb, 'counter.k'), st(sb, 'counter.c')]);
    sb = make(base(), { 'automation.hear': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.b' }], actions: [{ wait_for_trigger: [sw('binary_sensor.b', 'on')], timeout: { seconds: 10 }, continue_on_timeout: false }, on('input_boolean.x')] } });
    await sb.start();
    await sb.userSet('binary_sensor.b', 'on'); await sb.advance(15e3);
    check('0.11.2 a run doesn\'t hear the change that started it in its own wait (only the waits already listening do)', st(sb, 'input_boolean.x') === 'off');
    // automation.trigger runs it inside the call
    sb = make(base(), { 'automation.a': { triggers: [sw('binary_sensor.a', 'on')], actions: [{ action: 'automation.trigger', target: { entity_id: 'automation.b' } }, on('input_boolean.y')] },
      'automation.b': { triggers: [], actions: [{ delay: { seconds: 10 } }, on('input_boolean.x')] } });
    await sb.start();
    await sb.userSet('binary_sensor.a', 'on'); await sb.advance(5e3);
    const mid = st(sb, 'input_boolean.y');
    await sb.advance(10e3);
    check('0.11.2 automation.trigger waits for the run it starts', mid === 'off' && st(sb, 'input_boolean.x') === 'on' && st(sb, 'input_boolean.y') === 'on', mid);
  }

  // ---- 0.11.2 helpers that follow what they read (Home Assistant's rules for min/max, threshold, group; a template)
  {
    const { sbxFollow, pyRound } = lib;
    const S2 = (x) => ({ state: x, attributes: {} });
    const home = { 'sensor.a': S2('2'), 'sensor.b': S2('3'), 'sensor.c': S2('unknown') }, get = (id) => home[id];
    const mm = (type, round) => ({ kind: 'min_max', type, round, entities: ['sensor.a', 'sensor.b', 'sensor.c'] });
    const got = (r) => sbxFollow(r, get, {}, null)[0];
    check('0.11.2 min/max: min, max, mean, median (2.5 to even is 2), sum (unknown makes it unknown), range, last', got(mm('min', 2)) === '2.0' && got(mm('max', 2)) === '3.0' && got(mm('mean', 2)) === '2.5' && got(mm('median', 0)) === '2.0' && got(mm('sum', 1)) === 'unknown' && got(mm('range', 2)) === '1.0' && got(mm('last', 2)) === '3.0',
      ['min', 'max', 'mean', 'median', 'sum', 'range', 'last'].map((t) => got(mm(t, t === 'median' ? 0 : 2))));
    const mem = {};
    sbxFollow(mm('mean', 2), get, mem, null);
    home['sensor.a'] = S2('abc');
    check('0.11.2 ... a state that isn\'t a number leaves what it held (as Home Assistant\'s min/max does)', sbxFollow(mm('mean', 2), get, mem, 'sensor.a')[0] === '2.5');
    home['sensor.a'] = S2('unavailable');
    check('0.11.2 ... unavailable leaves it out', sbxFollow(mm('mean', 2), get, mem, 'sensor.a')[0] === '3.0');
    check('0.11.2 Python\'s round: the float\'s exact value, ties to even', pyRound(4.45, 1) === 4.5 && pyRound(2.675, 2) === 2.67 && pyRound(2.5, 0) === 2 && pyRound(0.125, 2) === 0.12 && pyRound(-2.5, 0) === -2);
    const thr = { kind: 'threshold', entity: 'sensor.t', lower: null, upper: 25, hysteresis: 1 }, tm = {}, side = (v) => sbxFollow(thr, () => S2(v), tm, 'sensor.t')[0];
    check('0.11.2 threshold: over the limit plus the hysteresis to turn on, under it minus the hysteresis to turn off', [side('20'), side('25.5'), side('26.5'), side('25'), side('23.9'), side('x')].join() === 'off,off,on,on,off,unknown');
    const grp = (all, a, b) => sbxFollow({ kind: 'group', entities: ['d.1', 'd.2'], all }, (id) => S2(id === 'd.1' ? a : b), {}, null)[0];
    check('0.11.2 group: any or all on; unknown if none (or not all) is known; unavailable only when all are', grp(false, 'on', 'off') === 'on' && grp(true, 'on', 'off') === 'off' && grp(false, 'unknown', 'unavailable') === 'unknown' && grp(true, 'on', 'unknown') === 'unknown' && grp(false, 'unavailable', 'unavailable') === 'unavailable');
    // the engine: a helper follows its input before the automations hear the change
    const sb = make({ 'sensor.t1': S('20'), 'sensor.t2': S('24'), 'sensor.avg': S('22'), 'input_boolean.x': S('off'), 'binary_sensor.door': S('off'), 'sensor.status': S('closed') }, {
      'automation.a': { triggers: [{ trigger: 'state', entity_id: 'sensor.t1' }], conditions: [{ condition: 'numeric_state', entity_id: 'sensor.avg', above: 24.5 }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.x' } }] },
    }, { o: {
      derived: { 'sensor.avg': { rule: { kind: 'min_max', type: 'mean', round: 2, entities: ['sensor.t1', 'sensor.t2'] }, reads: [] }, 'sensor.status': { rule: { kind: 'template', state: "{{ 'open' if is_state('binary_sensor.door', 'on') else 'closed' }}" }, reads: ['binary_sensor.door'] } },
      tpl: async (t) => (/is_state\('binary_sensor.door', 'on'\)/.test(t) ? { ok: true, value: sb.get('binary_sensor.door').state === 'on' ? 'open' : 'closed' } : { ok: false, err: 'stub' }),
    } });
    await sb.start();
    check('0.11.2 the sandbox says which helpers follow what they read', sb.log.some((e) => e.kind === 'note' && /follow what they read/.test(e.text) && /sensor.avg/.test(e.text)));
    await sb.userSet('sensor.t1', '26');
    const row = sb.log.find((e) => e.kind === 'state' && e.key === 'sensor.avg');
    check('0.11.2 a min/max follows its input, and an automation\'s condition on it sees it changed', st(sb, 'sensor.avg') === '25.0' && st(sb, 'input_boolean.x') === 'on' && row && row.follows === 'sensor.t1', [st(sb, 'sensor.avg'), st(sb, 'input_boolean.x')]);
    await sb.userSet('binary_sensor.door', 'on');
    check('0.11.2 a template helper is rendered again when what it reads changes', st(sb, 'sensor.status') === 'open');
  }

  // ---- 0.11.2 sharing a check: what Share copies comes back the same through Import; a pasted one keeps only what's safe
  {
    const { cleanCheck } = lib;
    const c = cleanCheck({ id: 'abc123', name: 'Door shut by night', at: 1763700000000, start: { 'cover.garage_door': { state: 'open', attributes: { current_position: 100 } } }, items: ['automation.garage_left_open'],
      steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'advance', ms: 900000 }], answers: [{ key: 'automation.garage_left_open', text: 'Is it dark?', value: true }], expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }, { k: 'ran', id: 'automation.garage_left_open' }] });
    const shared = JSON.parse(JSON.stringify(Object.assign({ functions_board_check: 1 }, c, { id: undefined })));
    const back = cleanCheck(Object.assign({}, shared, { id: 'new1' }));
    check('0.11.2 a shared check comes back the same through Import (but its own id)', !!back && back.id === 'new1' && JSON.stringify(Object.assign({}, back, { id: c.id })) === JSON.stringify(c), back);
    const bad = cleanCheck({ id: 'x1', name: 'n'.repeat(500), at: 'soon', start: { 'not an id': { state: 'x' }, 'light.ok': { state: 's'.repeat(400) } }, items: ['automation.ok', 'rm -rf', 'script.fine'],
      steps: [{ op: 'eval', code: 'alert(1)' }, { op: 'set', id: 'light.ok', state: 'on' }, { op: 'advance', ms: 1e15 }], answers: [], expect: [{ k: 'state', id: 'light.ok', state: 'on' }, { k: 'pwn', id: 'light.ok' }], extra: { evil: true } });
    check('0.11.2 ... a pasted one keeps only what a check can hold: known steps, real entity ids, capped lengths and times', !!bad && bad.name.length === 160 && !('not an id' in bad.start) && bad.start['light.ok'].state.length === 255
      && bad.items.join() === 'automation.ok,script.fine' && bad.steps.length === 2 && bad.steps[1].ms === 366 * 864e5 && bad.expect.length === 1 && !('extra' in bad) && Number.isFinite(bad.at), bad);
  }

  // ---- 0.11.2 replay from history: the real changes of what a function reads, then what it did against what happened
  {
    const { sbxHistory, sbxCompare, sbxDoStep } = lib;
    const from = Date.parse('2026-11-20T23:00:00Z'), to = from + 3600e3, s = (ms) => (from + ms) / 1000, M = 60e3;
    const lt = (ms) => new Date(from + ms).toISOString();
    const hist = {
      'binary_sensor.motion': [{ s: 'off', a: { device_class: 'motion' }, lu: (from - 3600e3) / 1000 }, { s: 'on', a: { device_class: 'motion' }, lu: s(10 * M) }, { s: 'off', lu: s(12 * M) }, { s: 'on', lu: (to + 60e3) / 1000 }],
      'light.hall': [{ s: 'off', lu: (from - 7200e3) / 1000 }, { s: 'on', lu: s(10 * M) }, { s: 'on', lu: s(11 * M) }, { s: 'off', lu: s(15 * M) }],
      'automation.hall': [{ s: 'on', a: { last_triggered: lt(-3600e3) }, lu: (from - 3600e3) / 1000 }, { s: 'on', a: { last_triggered: lt(10 * M) }, lu: s(10 * M) }, { s: 'on', a: { last_triggered: lt(15 * M) }, lu: s(15 * M) }, { s: 'off', a: { last_triggered: lt(15 * M) }, lu: s(30 * M) }],
    };
    const h = sbxHistory(hist, { inputs: ['binary_sensor.motion'], outputs: ['light.hall'], autos: ['automation.hall'], from, to });
    check('0.11.2 history: the states at the start, then time passing and each change of what it reads, in order (none after the end)', h.start['binary_sensor.motion'].state === 'off' && h.start['light.hall'].state === 'off'
      && JSON.stringify(h.steps.map((x) => [x.op, x.ms || x.state])) === JSON.stringify([['advance', 10 * M], ['set', 'on'], ['advance', 2 * M], ['set', 'off'], ['advance', 48 * M]]) && h.steps[1].attrs.device_class === 'motion' && h.n === 2, h.steps);
    check('0.11.2 ... what an output really did (an attribute-only row is no change), and when an automation ran (last_triggered)', JSON.stringify(h.real['light.hall'].map((x) => x.s)) === '["on","off"]' && h.runs['automation.hall'].length === 2 && h.runs['automation.hall'][1].t === from + 15 * M, h);
    const replay = async (cfg) => {
      const eng = new Sandbox({ states: Object.fromEntries(Object.entries(h.start).map(([k, v]) => [k, Object.assign({ last_changed: new Date(from - 3600e3).toISOString() }, v)])), items: [{ id: 'automation.hall', cfg }], now: from, tz: 'UTC', tpl: async () => ({ ok: false }), ask: async () => true, name: (x) => x, condText: () => 'c' });
      await eng.start();
      for (const st of h.steps) await sbxDoStep(eng, st);
      return sbxCompare(h, eng.log);
    };
    const hall = (offAfter) => ({ triggers: [{ trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on', id: 'on' }, { trigger: 'state', entity_id: 'binary_sensor.motion', to: 'off', for: { minutes: offAfter }, id: 'off' }],
      actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: 'on' }], sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.hall' } }] }], default: [{ action: 'light.turn_off', target: { entity_id: 'light.hall' } }] }] });
    const same = await replay(hall(3));
    check('0.11.2 replayed, the same automation does what the home did: the light and the runs match', same.length === 2 && same.every((x) => x.same), same);
    const diff = await replay(hall(8));
    const light = diff.find((x) => x.id === 'light.hall'), runs = diff.find((x) => x.kind === 'runs');
    check('0.11.2 ... a changed one doesn\'t: it says where (the light went off 5 minutes later, the second run then too)', !light.same && light.first.i === 1 && light.first.here.t === from + 20 * M && !runs.same && runs.first.here.t === from + 20 * M, diff);
  }

  // ---- 0.11.2 integrations: the MQTT message a trigger fires on, and what well-known ones send
  {
    const { sbxPayloadFor, sbxKnownPayloads } = lib;
    check('0.11.2 an MQTT trigger\'s payload as it is, or as the JSON its value_template reads (Zigbee2MQTT\'s action)', sbxPayloadFor({ payload: 'on' }) === 'on' && sbxPayloadFor({ payload: 'single', value_template: '{{ value_json.action }}' }) === '{"action":"single"}'
      && sbxPayloadFor({ payload: 'true', value_template: "{{ value_json['occupancy'] }}" }) === '{"occupancy":"true"}' && sbxPayloadFor({ payload: 'x', value_template: '{{ value_json.a | lower }}' }) === 'x');
    const ev = sbxKnownPayloads('frigate/events'), cnt = sbxKnownPayloads('frigate/driveway/person'), mo = sbxKnownPayloads('frigate/driveway/motion');
    check('0.11.2 Frigate: its events (a person, a car, gone), a label\'s count on a camera, and motion; nothing for other topics', ev.length === 3 && JSON.parse(ev[0].v).type === 'new' && JSON.parse(ev[0].v).after.label === 'person' && JSON.parse(ev[2].v).type === 'end'
      && cnt.map((x) => x.v).join() === '1,0' && mo.map((x) => x.v).join() === 'ON,OFF' && sbxKnownPayloads('zigbee2mqtt/hall').length === 0);
  }

  // ---- 0.13.2 bug-fix regressions: durations, sbxRewrite, MQTT cover position, target.exclude, followAll, script.toggle, DST
  {
    const { fmtDurLong, sbxRewrite } = lib;
    check('0.13.2 fmtDurLong formats durations independent of timezone',
      fmtDurLong(900000) === '15:00' && fmtDurLong(3661000) === '1:01:01' && fmtDurLong(90061000) === '1d 1:01:01',
      [fmtDurLong(900000), fmtDurLong(3661000), fmtDurLong(90061000)]);

    const rw1 = sbxRewrite("The states changed near closest distance: {{ states('sensor.a') }} {# states closest #}");
    check('0.13.2 sbxRewrite leaves plain text and Jinja comments untouched',
      rw1.text === "The states changed near closest distance: {{ fb_states('sensor.a') }} {# states closest #}" && rw1.leftovers.length === 0, rw1);
    const rw2 = sbxRewrite("{{ 'states' }} and {{ \"closest\" }} and {{ states['light.kitchen'].state }}");
    check('0.13.2 sbxRewrite leaves quoted string literals untouched and rewrites real states[]',
      rw2.text === "{{ 'states' }} and {{ \"closest\" }} and {{ fb_obj('light.kitchen').state }}" && rw2.leftovers.length === 0, rw2);
    const rw3 = sbxRewrite("{{ closest(zone.home) }}");
    check('0.13.2 sbxRewrite still flags real closest() in leftovers', rw3.leftovers.includes('closest'), rw3);
    const rwr = sbxRewrite("{% raw %}{{ states('sensor.a') }}{% endraw %} then {{ states('sensor.b') }} {%- raw -%}\n{% if is_state('x.y','on') %}{%- endraw %}");
    check('0.36.4 (D17) text inside raw … endraw is kept exactly as written; what follows is rewritten',
      rwr.text === "{% raw %}{{ states('sensor.a') }}{% endraw %} then {{ fb_states('sensor.b') }} {%- raw -%}\n{% if is_state('x.y','on') %}{%- endraw %}", rwr.text);

    // MQTT cover position: JSON 0, non-zero range (10..90), inverted range (100..0)
    const mqCov = make(
      { 'cover.std': S('open', { current_position: 50 }), 'cover.off': S('closed', { current_position: 0 }), 'cover.inv': S('open', { current_position: 100 }) },
      {},
      { o: { derived: {
        'cover.std': { reads: [], rule: { kind: 'mqtt', domain: 'cover', position: { topic: 'c/std', tpl: null, closed: 0, open: 100, state: false } } },
        'cover.off': { reads: [], rule: { kind: 'mqtt', domain: 'cover', position: { topic: 'c/off', tpl: null, closed: 10, open: 90, state: false } } },
        'cover.inv': { reads: [], rule: { kind: 'mqtt', domain: 'cover', position: { topic: 'c/inv', tpl: null, closed: 100, open: 0, state: false } } },
      } } },
    );
    await mqCov.start();
    await mqCov.userMqtt('c/std', '{"position": 0}');
    await mqCov.userMqtt('c/off', '50');
    await mqCov.userMqtt('c/inv', '25');
    check('0.13.2 MQTT cover position handles JSON 0, non-zero closed offset, and inverted range',
      st(mqCov, 'cover.std') === 'closed' && mqCov.get('cover.std').attributes.current_position === 0
      && st(mqCov, 'cover.off') === 'open' && mqCov.get('cover.off').attributes.current_position === 50
      && st(mqCov, 'cover.inv') === 'open' && mqCov.get('cover.inv').attributes.current_position === 75,
      { std: mqCov.get('cover.std'), off: mqCov.get('cover.off'), inv: mqCov.get('cover.inv') });
    // ... and divides as Home Assistant does (ranged_value_to_percentage: floor division), not rounding: 127 of 255 is 49 %
    const covRule = (closed, open) => ({ reads: [], rule: { kind: 'mqtt', domain: 'cover', position: { topic: 'c/' + closed + '_' + open, tpl: null, closed, open, state: false } } });
    const mqFl = make({ 'cover.a': S('open', { current_position: 1 }), 'cover.b': S('open', { current_position: 1 }), 'cover.c': S('open', { current_position: 1 }) }, {},
      { o: { derived: { 'cover.a': covRule(0, 255), 'cover.b': covRule(0, 100), 'cover.c': covRule(100, 0) } } });
    await mqFl.start();
    await mqFl.userMqtt('c/0_255', '127');
    await mqFl.userMqtt('c/0_100', '49.5');
    await mqFl.userMqtt('c/100_0', '33.5');
    const pcts = ['cover.a', 'cover.b', 'cover.c'].map((k) => mqFl.get(k).attributes.current_position);
    check('0.16.2 MQTT cover position divides as Home Assistant does: 127 of 255 is 49, 49.5 of 100 is 49, 33.5 of 100 to 0 is 66', JSON.stringify(pcts) === '[49,49,66]', pcts);

    // target.exclude in Sandbox._targets() and _etargets()
    const resolve = (ref) => (ref === 'area:down' ? ['light.a', 'light.b', 'light.c'] : ref === 'label:night' ? ['light.c'] : []);
    const exSb = make({ 'light.a': S('off'), 'light.b': S('off'), 'light.c': S('off'), 'binary_sensor.go': S('off'), 'input_boolean.hit': S('off') }, {
      'automation.act': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.go', to: 'on' }], actions: [{ action: 'light.turn_on', target: { area_id: 'down', exclude: { entity_id: 'light.b', label_id: 'night' } } }] },
      'automation.etrig': { triggers: [{ trigger: 'light.turned_on', target: { area_id: 'down', exclude: { entity_id: 'light.a' } } }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.hit' } }] },
    }, { o: { resolve } });
    await exSb.start();
    await exSb.userSet('binary_sensor.go', 'on');
    check('0.13.2 Sandbox respects target.exclude in actions and per-entity triggers',
      st(exSb, 'light.a') === 'on' && st(exSb, 'light.b') === 'off' && st(exSb, 'light.c') === 'off' && st(exSb, 'input_boolean.hit') === 'off',
      { a: st(exSb, 'light.a'), b: st(exSb, 'light.b'), c: st(exSb, 'light.c'), hit: st(exSb, 'input_boolean.hit') });
    await exSb.userSet('light.b', 'on');
    check('0.13.2 Sandbox per-entity trigger still fires for non-excluded entities', st(exSb, 'input_boolean.hit') === 'on');

    // followAll() multi-pass for chained derived helpers when B precedes A in map order
    const chSb = make({ 'binary_sensor.raw': S('on'), 'binary_sensor.b': S('unknown'), 'binary_sensor.a': S('unknown') }, {}, { o: { derived: {
      'binary_sensor.b': { reads: ['binary_sensor.a'], rule: { kind: 'group', entities: ['binary_sensor.a'], all: false } },
      'binary_sensor.a': { reads: ['binary_sensor.raw'], rule: { kind: 'group', entities: ['binary_sensor.raw'], all: false } },
    } } });
    await chSb.followAll();
    check('0.13.2 followAll converges for chained derived helpers regardless of order',
      st(chSb, 'binary_sensor.a') === 'on' && st(chSb, 'binary_sensor.b') === 'on',
      { a: st(chSb, 'binary_sensor.a'), b: st(chSb, 'binary_sensor.b') });
    // 0.16.2 ... a min/max helper too: it keeps what it read, so after the first pass it hears what moved, as it would
    const mmSb = make({ 'sensor.raw': S('12'), 'sensor.max': S('unknown'), 'sensor.copy': S('unknown'), 'sensor.other': S('5') }, {}, { o: { derived: {
      'sensor.max': { reads: ['sensor.copy', 'sensor.other'], rule: { kind: 'min_max', type: 'max', entities: ['sensor.copy', 'sensor.other'], round: 2 } },
      'sensor.copy': { reads: ['sensor.raw'], rule: { kind: 'min_max', type: 'max', entities: ['sensor.raw'], round: 2 } },
    } } });
    await mmSb.followAll();
    check('0.16.2 followAll: a min/max fed by another helper catches up with it', st(mmSb, 'sensor.copy') === '12.0' && st(mmSb, 'sensor.max') === '12.0',
      { copy: st(mmSb, 'sensor.copy'), max: st(mmSb, 'sensor.max') });

    // script.toggle cancels an active script instead of starting another run
    const tgSb = make({ 'binary_sensor.btn': S('off'), 'light.done': S('off'), 'script.slow': S('off') }, {
      'script.slow': { sequence: [{ delay: { seconds: 30 } }, { action: 'light.turn_on', target: { entity_id: 'light.done' } }] },
      'automation.tog': { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.btn' }], actions: [{ action: 'script.toggle', target: { entity_id: 'script.slow' } }] },
    });
    await tgSb.start();
    await tgSb.userSet('binary_sensor.btn', 'on');
    const running1 = tgSb.running('script.slow');
    await tgSb.userSet('binary_sensor.btn', 'off');
    const running2 = tgSb.running('script.slow');
    await tgSb.advance(40000);
    check('0.13.2 script.toggle starts when idle and cancels when running', running1 && !running2 && st(tgSb, 'light.done') === 'off', { running1, running2, done: st(tgSb, 'light.done') });

    // _patternNext across America/New_York spring-forward DST (2026-03-08 01:59 EST -> 03:00 EDT)
    const beforeSpring = Date.parse('2026-03-08T06:50:00Z'); // 01:50 EST
    const dstSb = make({}, {}, { now: beforeSpring, o: {} });
    const next3 = dstSb._patternNext({ hours: '3', minutes: '0', seconds: '0' }, beforeSpring);
    const next3Local = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(next3));
    check('0.13.2 _patternNext lands on exact local wall time across DST spring-forward',
      next3 === Date.parse('2026-03-08T07:00:00Z') && next3Local === '03:00', { next3: new Date(next3).toISOString(), next3Local });
    // 0.16.2 when the clocks go back (2026-11-01 02:00 EDT -> 01:00 EST) the hour that repeats is matched twice, as Home
    // Assistant's time pattern does: every 15 minutes runs through both, an hourly one at both 01:00s, "1:30" at both
    const iso = (t) => (t == null ? null : new Date(t).toISOString());
    const fallSb = make({}, {}, { now: Date.parse('2026-11-01T05:45:00Z'), o: {} });
    const fall = [
      iso(fallSb._patternNext({ minutes: '/15' }, Date.parse('2026-11-01T05:45:00Z'))),  // 01:45 EDT -> 01:00 EST
      iso(fallSb._patternNext({ hours: '/1', minutes: '0' }, Date.parse('2026-11-01T05:15:00Z'))),  // 01:15 EDT -> 01:00 EST
      iso(fallSb._patternNext({ hours: '1', minutes: '30' }, Date.parse('2026-11-01T05:30:00Z'))),  // 01:30 EDT -> 01:30 EST
      iso(fallSb._patternNext({ hours: '2', minutes: '30' }, Date.parse('2026-03-08T06:30:00Z'))),  // 01:30 EST, 2:30 skipped -> tomorrow
    ];
    check('0.16.2 _patternNext matches the hour the clocks repeat twice, and skips the one they jump over, as Home Assistant does',
      JSON.stringify(fall) === JSON.stringify(['2026-11-01T06:00:00.000Z', '2026-11-01T06:00:00.000Z', '2026-11-01T06:30:00.000Z', '2026-03-09T06:30:00.000Z']), fall);
    const tick = make({ 'counter.n': S('0') }, {
      'automation.tick': { triggers: [{ trigger: 'time_pattern', minutes: '/15' }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.n' } }] },
    }, { now: Date.parse('2026-11-01T04:00:00Z') });
    await tick.start();
    await tick.advance(3 * 60 * MIN);
    check('0.16.2 a 15-minute pattern runs 12 times in the 3 hours from midnight to 02:00 the night the clocks go back', st(tick, 'counter.n') === '12', st(tick, 'counter.n'));

    // 0.15.0 time trigger using a timestamp sensor sets src to that sensor for both clock fires and manual "as if trigger" runs
    const t0 = at('01:00'), fireAt = at('02:00');
    const tsSb = make({
      'sensor.sunset_offset': S(new Date(fireAt).toISOString(), { device_class: 'timestamp' }),
      'switch.lamp': S('off'),
    }, {
      'automation.lamp_on': {
        triggers: [{ trigger: 'time', at: 'sensor.sunset_offset' }],
        actions: [{ action: 'switch.turn_on', target: { entity_id: 'switch.lamp' } }],
      },
    }, { now: t0 });
    await tsSb.start();
    await tsSb.advance(90 * 60000);
    const trigClock = tsSb.log.find((e) => e.kind === 'trigger' && e.key === 'automation.lamp_on');
    await tsSb.userRun('automation.lamp_on', true, 0);
    const trigManual = tsSb.log.filter((e) => e.kind === 'trigger' && e.key === 'automation.lamp_on')[1];
    check('0.15.0 time trigger with at: timestamp sensor records sensor as trigger src (clock fire + manual as-if run)',
      st(tsSb, 'switch.lamp') === 'on'
      && !!trigClock && trigClock.src === 'sensor.sunset_offset'
      && !!trigManual && trigManual.src === 'sensor.sunset_offset',
      { trigClock, trigManual });
  }

  // ---- 0.16.1 a change made while an outside event is handed out is handed out at once, as Home Assistant does
  {
    const items = {
      'automation.c': { triggers: [{ trigger: 'event', event_type: 'go' }], actions: [{ choose: [{ conditions: [], sequence: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.x' } }] }] }, { action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.z' } }] },
      'automation.a': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.x', to: 'on' }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.z' } }] },
    };
    const sb = make({ 'input_boolean.x': S('off'), 'input_boolean.z': S('off') }, items);
    await sb.start();
    await sb.userEvent('go');
    check('0.16.1 a run an outside event started changes something: what that starts runs at once, and the first run then goes on (z off last)', st(sb, 'input_boolean.z') === 'off', sb.log.filter((e) => e.kind === 'state').map((e) => `${e.key} ${e.to}`));
  }

  // ---- 0.39.0b8 of what comes in one moment, a run still running hears no second start (tests/diff: the weekly random homes)
  {
    const inc = { action: 'counter.increment', target: { entity_id: 'counter.c' } }, on = { trigger: 'state', entity_id: 'binary_sensor.b', to: 'on' }, ev = (event_type) => ({ trigger: 'event', event_type });
    const run = async (items, first) => {
      const sb = make({ 'binary_sensor.b': S('off'), 'counter.c': S('0', { step: 1 }), 'timer.tm': S('idle', { duration: '0:00:25' }) }, items);
      await sb.start(); if (first) await sb.userEvent(first); await sb.userSet('binary_sensor.b', 'on'); await sb.advance(40000);
      return st(sb, 'counter.c');
    };
    const pub = await run({ 'automation.a': { triggers: [on, ev('timer.started')], actions: [inc, { action: 'mqtt.publish', data: { topic: 'r/x', payload: 'ON' } }] }, 'automation.b': { triggers: [on], actions: [{ action: 'timer.start', target: { entity_id: 'timer.tm' } }] } });
    check('0.39.0b8 a run that published waits for the broker for longer than an event of the same moment takes to start it: dropped, still running', String(pub) === '1', pub);
    const wait = await run({ 'automation.a': { triggers: [on], actions: [{ event: 'go2' }] }, 'automation.c': { triggers: [ev('go'), ev('go2')], actions: [inc, { wait_for_trigger: [on], timeout: { seconds: 30 } }] } }, 'go');
    check('0.39.0b8 an event fired as a change is handed out starts what listens before a wait that change ends goes on', String(wait) === '1', wait);
  }

  // ---- 0.38.0rc25 what an event starts comes a turn later (Home Assistant's event trigger hands it to the loop)
  {
    const T = (id) => ({ action: 'input_boolean.toggle', target: { entity_id: id } }), On = (id) => ({ action: 'input_boolean.turn_on', target: { entity_id: id } });
    const ev = (event_type) => [{ trigger: 'event', event_type }], y = 'input_boolean.y';
    const run = async (first, then, extra) => {
      const sb = make({ [y]: S('off'), 'input_boolean.x': S('off'), 'timer.tm': S('idle', { duration: '0:00:25' }) }, Object.assign({ 'automation.a': { triggers: ev('go'), actions: first }, 'automation.b': then }, extra));
      await sb.start(); await sb.userEvent('go'); await sb.advance(40000);
      return st(sb, y);
    };
    const one = await run([{ event: 'go2' }, On(y), T(y)], { triggers: ev('go2'), actions: [On(y)] });
    const waited = await run([{ delay: { seconds: 30 } }, { event: 'go2' }, On(y), T(y)], { triggers: ev('go2'), actions: [On(y)] });
    const timer = await run([{ delay: { seconds: 30 } }, { action: 'timer.start', target: { entity_id: 'timer.tm' } }, On(y), T(y)], { triggers: ev('timer.started'), actions: [On(y)] });
    check('0.38.0rc25 a run that fires an event, or starts a timer, goes on as far as it goes at once before what listens for it begins', one === 'on' && waited === 'on' && timer === 'on', { one, waited, timer });
    // (a run started by hand, with no change and no round of timers in hand: waited for all the same)
    const hand = make({ [y]: S('off') }, { 'automation.a': { triggers: ev('go'), actions: [{ event: 'go2' }, On(y), T(y)] }, 'automation.b': { triggers: ev('go2'), actions: [On(y)] } });
    await hand.start(); await hand.userRun('automation.a'); await hand.settle();
    check('0.38.0rc25 ... the same of a run started by hand', st(hand, y) === 'on', st(hand, y));
    const two = await run([{ event: 'go2' }, On(y)], { triggers: ev('go'), actions: [T(y)] }, { 'automation.c': { triggers: ev('go2'), actions: [On(y)] } });
    check('0.38.0rc25 ... and after everything else the event before it started', two === 'on', two);
    const state = await run([On('input_boolean.x'), T(y)], { triggers: [{ trigger: 'state', entity_id: 'input_boolean.x', to: 'on' }], actions: [On(y)] });
    check('0.38.0rc25 ... while what a state starts still begins at once', state === 'off', state);
  }

  // ---- 0.30.1 (#128) the order Home Assistant's loop goes in: a branch that waited hands its end back through turns, a
  // queued run starts a turn after the one before it, and a change a run an MQTT message started makes is handed out at once
  {
    const on = (e) => ({ action: 'input_boolean.turn_on', target: { entity_id: e } }), off = (e) => ({ action: 'input_boolean.turn_off', target: { entity_id: e } }), tog = (e) => ({ action: 'input_boolean.toggle', target: { entity_id: e } });
    const D = { delay: { seconds: 12 } }, go = [{ trigger: 'event', event_type: 'go' }];
    const nest = make({ 'input_boolean.y': S('off'), 'input_boolean.z': S('off') }, {
      'automation.a': { triggers: go, actions: [{ if: [{ condition: 'state', entity_id: 'input_boolean.y', state: 'off' }], then: [D] }, on('input_boolean.z')] },
      'automation.b': { triggers: go, actions: [D, off('input_boolean.z')] },
    });
    await nest.start(); await nest.userEvent('go'); await nest.advance(20000);
    check('0.30.1 a run woken inside a branch goes on after one woken at the top at the same moment (z on last)', st(nest, 'input_boolean.z') === 'on', nest.log.filter((e) => e.kind === 'state').map((e) => `${e.key} ${e.to}`));
    const flat = make({ 'input_boolean.y': S('off'), 'input_boolean.z': S('off') }, {
      'automation.a': { triggers: go, actions: [{ if: [{ condition: 'state', entity_id: 'input_boolean.y', state: 'off' }], then: [on('input_boolean.y')] }, D, on('input_boolean.z')] },
      'automation.b': { triggers: go, actions: [D, off('input_boolean.z')] },
    });
    await flat.start(); await flat.userEvent('go'); await flat.advance(20000);
    check('0.30.1 ... a branch that didn\'t wait costs nothing (z off last)', st(flat, 'input_boolean.z') === 'off', flat.log.filter((e) => e.kind === 'state').map((e) => `${e.key} ${e.to}`));
    const q = make({ 'input_boolean.z': S('off') }, {
      'automation.c': { triggers: go, mode: 'queued', actions: [tog('input_boolean.z'), D] },
      'automation.b': { triggers: [{ trigger: 'event', event_type: 'go2' }], actions: [D, off('input_boolean.z'), tog('input_boolean.z')] },
    });
    await q.start(); await q.userEvent('go'); await q.userEvent('go'); await q.userEvent('go2'); await q.advance(20000);
    check('0.30.1 a queued run starts a turn after the one before it ends, after a run woken with it (z off last)', st(q, 'input_boolean.z') === 'off', q.log.filter((e) => e.kind === 'state').map((e) => `${e.key} ${e.to}`));
    const mq = make({ 'input_boolean.x': S('off'), 'input_boolean.z': S('off') }, {
      'automation.c': { triggers: [{ trigger: 'mqtt', topic: 'r/go' }], actions: [on('input_boolean.x'), off('input_boolean.z')] },
      'automation.a': { triggers: [{ trigger: 'state', entity_id: 'input_boolean.x', to: 'on' }], actions: [on('input_boolean.z')] },
    });
    await mq.start(); await mq.mqtt('r/go', '1');
    check('0.30.1 a change a run an MQTT message started makes is handed out at once, as for an event (z off last)', st(mq, 'input_boolean.z') === 'off', mq.log.filter((e) => e.kind === 'state').map((e) => `${e.key} ${e.to}`));
  }

  // ---- 0.20.0 audit fixes: templated object durations, numeric_state value_template, parallel delays, wait_for_trigger for:/time, automation.turn_off
  {
    check('0.20.0 durMs returns null for templated duration object so delay renders it', durMs({ minutes: "{{ states('input_number.m') }}" }) === null && durMs({ minutes: 3 }) === 3 * MIN);
    const sb = make({ 'input_boolean.go': S('off'), 'light.a': S('off') }, {
      'automation.tpl_delay': {
        triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }],
        actions: [{ delay: { minutes: '{{ 3 }}' } }, { action: 'light.turn_on', target: { entity_id: 'light.a' } }],
      },
    });
    await sb.start();
    await sb.userSet('input_boolean.go', 'on');
    await sb.advance(2 * MIN);
    const mid = st(sb, 'light.a');
    await sb.advance(1 * MIN);
    check('0.20.0 templated object delay waits the rendered duration', mid === 'off' && st(sb, 'light.a') === 'on', { mid, after: st(sb, 'light.a') });
  }
  {
    const sb = make({ 'sensor.power': S('4'), 'light.a': S('off') }, {
      'automation.num_tpl': {
        triggers: [{ trigger: 'numeric_state', entity_id: 'sensor.power', above: 10, value_template: '{{ state.state | float * 2 }}' }],
        actions: [{ action: 'light.turn_on', target: { entity_id: 'light.a' } }],
      },
    });
    await sb.start();
    await sb.userSet('sensor.power', '6');
    check('0.20.0 numeric_state trigger with value_template evaluates old vs new state accurately', st(sb, 'light.a') === 'on' && kinds(sb, 'trigger').length === 1);
  }
  {
    const sb = make({ 'input_boolean.go': S('off'), 'light.a': S('off'), 'light.b': S('off'), 'light.c': S('off') }, {
      'automation.par': {
        triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }],
        actions: [
          { parallel: [
            { sequence: [{ delay: '00:01:00' }, { action: 'light.turn_on', target: { entity_id: 'light.a' } }] },
            { sequence: [{ delay: '00:02:00' }, { action: 'light.turn_on', target: { entity_id: 'light.b' } }] },
          ] },
          { action: 'light.turn_on', target: { entity_id: 'light.c' } },
        ],
      },
    });
    await sb.start();
    await sb.userSet('input_boolean.go', 'on');
    const busyWhile = sb.busy;
    await sb.advance(1 * MIN);
    const at1 = [st(sb, 'light.a'), st(sb, 'light.b'), st(sb, 'light.c')];
    await sb.advance(1 * MIN);
    check('0.20.0 parallel with multiple delay branches keeps busy === 0 and finishes parent after all branches',
      busyWhile === 0 && sb.busy === 0 && at1.join(',') === 'on,off,off' && st(sb, 'light.b') === 'on' && st(sb, 'light.c') === 'on',
      { busyWhile, busyAfter: sb.busy, at1, b: st(sb, 'light.b'), c: st(sb, 'light.c') });
  }
  {
    const sb = make({ 'input_boolean.go': S('off'), 'binary_sensor.door': S('off'), 'light.a': S('off'), 'light.b': S('off') }, {
      'automation.wait_for': {
        triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }],
        actions: [
          { wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', for: '00:02:00' }] },
          { action: 'light.turn_on', target: { entity_id: 'light.a' } },
          { wait_for_trigger: [{ trigger: 'time', at: '20:06:00' }] },
          { action: 'light.turn_on', target: { entity_id: 'light.b' } },
        ],
      },
    });
    await sb.start();
    await sb.userSet('input_boolean.go', 'on');
    await sb.userSet('binary_sensor.door', 'on');
    await sb.advance(1 * MIN);
    const early = st(sb, 'light.a');
    await sb.userSet('binary_sensor.door', 'off');
    await sb.advance(2 * MIN);
    const cancelled = st(sb, 'light.a');
    await sb.userSet('binary_sensor.door', 'on');
    await sb.advance(2 * MIN);
    const gotFor = st(sb, 'light.a');
    const beforeTime = st(sb, 'light.b');
    await sb.advance(1 * MIN);
    check('0.20.0 wait_for_trigger honors for: duration and time trigger',
      early === 'off' && cancelled === 'off' && gotFor === 'on' && beforeTime === 'off' && st(sb, 'light.b') === 'on',
      { early, cancelled, gotFor, beforeTime, b: st(sb, 'light.b') });
  }
  {
    const sb = make({ 'automation.a': S('on'), 'binary_sensor.m': S('off'), 'input_boolean.go': S('off'), 'light.a': S('off'), 'light.b': S('off') }, {
      'automation.a': {
        triggers: [
          { trigger: 'state', entity_id: 'binary_sensor.m', to: 'on', for: '00:05:00' },
          { trigger: 'state', entity_id: 'input_boolean.go', to: 'on' },
        ],
        actions: [{ delay: '00:03:00' }, { action: 'light.turn_on', target: { entity_id: 'light.a' } }],
      },
      'automation.stopper': {
        triggers: [{ trigger: 'event', event_type: 'stop_a' }],
        actions: [{ action: 'automation.turn_off', target: { entity_id: 'automation.a' } }],
      },
    });
    await sb.start();
    await sb.userSet('binary_sensor.m', 'on');
    await sb.userSet('input_boolean.go', 'on');
    await sb.userEvent('stop_a');
    await sb.advance(10 * MIN);
    check('0.20.0 automation.turn_off cancels both active runs and pending for: trigger timers',
      st(sb, 'automation.a') === 'off' && st(sb, 'light.a') === 'off' && sb.pend.size === 0 && kinds(sb, 'run').some((r) => r.key === 'automation.a' && r.outcome === 'cancelled'),
      { state: st(sb, 'automation.a'), light: st(sb, 'light.a'), pend: sb.pend.size, runs: kinds(sb, 'run') });
  }

  // ---- 0.20.1, Home Assistant 2026.12's button triggers: event buttons in button.pressed (first declared type,
  // press_count), button.held (repeats every interval while held, up to 30 s), button.hold_ended
  {
    const ev = (types) => ({ device_class: 'button', event_types: types, event_type: null });
    const inc = (c) => [{ action: 'counter.increment', target: { entity_id: c } }];
    const mk = (o) => make({
      'event.sw': S('2026-11-17T10:00:00Z', ev(['single_press', 'press_end', 'multi_press', 'long_press_start', 'long_press_end'])),
      'event.pe': S('2026-11-17T10:00:00Z', ev(['press_start', 'press_end'])),
      'event.only_end': S('2026-11-17T10:00:00Z', ev(['long_press_end'])),
      'event.notbtn': S('2026-11-17T10:00:00Z', { event_types: ['single_press'], event_type: null }),
      'button.b': S('2026-11-17T10:00:00Z'), 'counter.p': S('0'), 'counter.d': S('0'), 'counter.h': S('0'), 'counter.e': S('0'), 'counter.b2': S('0'),
    }, {
      'automation.p': { triggers: [{ trigger: 'button.pressed', target: { entity_id: ['event.sw', 'event.pe', 'event.notbtn'] }, options: {} }], actions: inc('counter.p') },
      'automation.d': { triggers: [{ trigger: 'button.pressed', target: { entity_id: 'event.sw' }, options: { press_count: '2' } }], actions: inc('counter.d') },
      'automation.b2': { triggers: [{ trigger: 'button.pressed', target: { entity_id: 'button.b' }, options: { press_count: 2 } }], actions: inc('counter.b2') },
      'automation.h': { triggers: [{ trigger: 'button.held', target: { entity_id: ['event.sw', 'event.only_end'] }, options: { interval: { seconds: 10 } } }], actions: inc('counter.h') },
      'automation.e': { triggers: [{ trigger: 'button.hold_ended', target: { entity_id: ['event.sw', 'event.only_end'] } }], actions: inc('counter.e') },
    }, o);
    const sb = mk();
    await sb.start();
    const n = (c) => +st(sb, c);
    const press = (id, at, attrs) => sb.userSet(id, at, Object.assign({}, sb.get(id).attributes, attrs));
    const reps = () => kinds(sb, 'trigger').filter((e) => e.key === 'automation.h').map((e) => e.vars.trigger.repeat_count);
    await press('event.sw', '2026-11-17T20:00:01Z', { event_type: 'press_end' });
    check('0.20.1 button.pressed on an event button: a type after the first it declares (press_end after single_press) does not fire it', n('counter.p') === 0, n('counter.p'));
    await press('event.sw', '2026-11-17T20:00:02Z', { event_type: 'single_press' });
    check('0.20.1 button.pressed: single_press, the first it declares, does', n('counter.p') === 1, n('counter.p'));
    await press('event.pe', '2026-11-17T20:00:03Z', { event_type: 'press_end' });
    check('0.20.1 button.pressed: press_end on one declaring no single_press does', n('counter.p') === 2, n('counter.p'));
    await press('event.sw', '2026-11-17T20:00:05Z', { event_type: 'multi_press', press_count: 3 });
    check('0.20.1 button.pressed press_count 2: three presses do not fire it', n('counter.d') === 0, n('counter.d'));
    await press('event.sw', '2026-11-17T20:00:06Z', { event_type: 'multi_press', press_count: 2 });
    check('0.20.1 button.pressed press_count 2: multi_press with press_count 2 does', n('counter.d') === 1, n('counter.d'));
    await sb.userSet('button.b', '2026-11-17T20:00:07Z');
    check('0.20.1 button.pressed press_count 2 on a plain button never fires', n('counter.b2') === 0, n('counter.b2'));
    await press('event.sw', '2026-11-17T20:00:10Z', { event_type: 'long_press_start' });
    check('0.20.1 button.held: long_press_start fires it at once, repeat_count 0', n('counter.h') === 1 && JSON.stringify(reps()) === '[0]', [n('counter.h'), reps()]);
    await sb.advance(25000);
    check('0.20.1 button.held with interval 10 s: again at 10 s and 20 s, repeat_count 1 then 2', n('counter.h') === 3 && JSON.stringify(reps()) === '[0,1,2]', [n('counter.h'), reps()]);
    await sb.advance(30000);
    check('0.20.1 button.held: no repeat that would come at or after 30 s held', n('counter.h') === 3, n('counter.h'));
    await press('event.sw', '2026-11-17T20:01:00Z', { event_type: 'long_press_start' });
    await sb.advance(5000);
    await press('event.sw', '2026-11-17T20:01:05Z', { event_type: 'long_press_end' });
    check('0.20.1 button.hold_ended: long_press_end fires it when the entity declares both', n('counter.e') === 1, n('counter.e'));
    await sb.advance(20000);
    check('0.20.1 button.held: the next event ends the repeats', n('counter.h') === 4, n('counter.h'));
    await press('event.only_end', '2026-11-17T20:02:00Z', { event_type: 'long_press_end' });
    check('0.20.1 button.held fires on long_press_end for one with no long_press_start; hold_ended does not', n('counter.h') === 5 && n('counter.e') === 1, [n('counter.h'), n('counter.e')]);
    await sb.advance(30000);
    check('0.20.1 button.held: no repeats without both long-press types', n('counter.h') === 5, n('counter.h'));
    // Home Assistant 2026.11: event buttons aren't buttons, and held / hold ended don't exist
    const old = mk({ o: { haVersion: '2026.11.1' } });
    await old.start();
    await old.userSet('event.sw', '2026-11-17T20:00:02Z', Object.assign({}, old.get('event.sw').attributes, { event_type: 'single_press' }));
    check('0.20.1 on Home Assistant 2026.11 button.pressed leaves event entities out, and button.held is a trigger it can\'t follow',
      +st(old, 'counter.p') === 0 && old._espec('button.held') === null && !!old._espec('button.pressed'), [st(old, 'counter.p')]);
  }

})().catch((e) => check('the sandbox tests ran to the end', false, String(e && e.stack || e)));

// ---- 0.37.2: a check is a pass only when it is the whole check, replayed on what it captured
(async () => {
  const lib = require('./lib/board-lib');
  const base = { id: 'n1', at: 1000, start: { 'light.a': { state: 'off' } }, steps: [{ op: 'advance', ms: 0 }], expect: [{ k: 'state', id: 'light.a', state: 'off' }] };
  // (N13) a value too long to keep is cut, and the cut kept
  const long = lib.cleanCheck(Object.assign({}, base, { steps: [{ op: 'mqtt', topic: 'a/b', payload: 'x'.repeat(4001) }] }));
  check('N13 an MQTT payload over 4,000 characters: cut, and the check marked (it passed altered, with no mark)', long.steps[0].payload.length === 4000 && (long.cut || []).join() === 'value', long.cut);
  const ok = lib.cleanCheck(Object.assign({}, base, { steps: [{ op: 'mqtt', topic: 'a/b', payload: 'x'.repeat(4000) }] }));
  check('N13 ... at exactly the limit, nothing is marked; a long name is only a name', !ok.cut && !lib.cleanCheck(Object.assign({}, base, { name: 'n'.repeat(500) })).cut, ok.cut);
  check('N13 ... a state, a topic, an answer and an expectation too', ['state', 'topic', 'answer', 'expect'].every((w) => {
    const c = w === 'state' ? Object.assign({}, base, { start: { 'light.a': { state: 's'.repeat(256) } } }) : w === 'topic' ? Object.assign({}, base, { steps: [{ op: 'mqtt', topic: 't'.repeat(256), payload: '' }] })
      : w === 'answer' ? Object.assign({}, base, { answers: [{ key: 'automation.x', text: 'q'.repeat(501), value: true }] }) : Object.assign({}, base, { expect: [{ k: 'state', id: 'light.a', state: 'e'.repeat(256) }] });
    const x = lib.cleanCheck(c);
    return x && (x.cut || []).includes('value');
  }));
  // (N14) a step or an expectation it doesn't know
  const future = lib.cleanCheck(Object.assign({}, base, { steps: [{ op: 'future_op' }, { op: 'advance', ms: 10 }], expect: [{ k: 'state', id: 'light.a', state: 'off' }, { k: 'future_k', id: 'light.a' }] }));
  check('N14 a step and an expectation this board doesn\'t know: left out, and the check marked', future.steps.length === 1 && future.expect.length === 1 && (future.cut || []).join() === 'unknown', future);
  const bad = lib.cleanCheck(Object.assign({}, base, { steps: [{ op: 'set', id: { not: 'an id' }, state: 'on' }, { op: 'advance', ms: 10 }] }));
  check('N14 ... a malformed one too', (bad.cut || []).join() === 'unknown', bad);
  const r = await lib.runCheck(future, { states: { 'light.a': S('off') }, items: [], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  check('N14 ... replayed, it is unsure (never a pass), and says why', !r.ok && /doesn.t know/.test(r.unsure), r.unsure);
  // (N23) an expectation about a state it never captured passes on the live state: unsure now
  const nocap = lib.cleanCheck({ id: 'n2', at: 1000, start: {}, steps: [{ op: 'advance', ms: 0 }], expect: [{ k: 'state', id: 'light.b', state: 'on' }] });
  const r2 = await lib.runCheck(nocap, { states: { 'light.b': S('on') }, items: [], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  check('N23 a state it never captured, read (here by its expectation): unsure, naming it (it passed on the home as it is now)', r2.res[0].ok && !r2.ok && /light\.b/.test(r2.unsure) && r2.gaps.some((g) => g.why === 'uncaptured'), r2);
  const cap = lib.cleanCheck({ id: 'n3', at: 1000, start: { 'light.b': { state: 'on' } }, steps: [{ op: 'advance', ms: 0 }], expect: [{ k: 'state', id: 'light.b', state: 'on' }] });
  const r3 = await lib.runCheck(cap, { states: { 'light.b': S('off') }, items: [], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  check('N23 ... captured: from the check\'s own state, a pass', r3.ok, r3);
  const setIt = lib.cleanCheck({ id: 'n4', at: 1000, start: {}, steps: [{ op: 'set', id: 'light.b', state: 'on' }], expect: [{ k: 'state', id: 'light.b', state: 'on' }] });
  const r4 = await lib.runCheck(setIt, { states: { 'light.b': S('off') }, items: [], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  check('N23 ... set by the check itself, though read before it was: a pass', r4.ok, r4);
  // (0.37.1, a review: R10) read by a condition before the check set it: the live state decided it, whichever it is
  const r10 = { id: 'n10', at: 1000, start: { 'switch.s': { state: 'off' } }, steps: [{ op: 'set', id: 'switch.s', state: 'on' }, { op: 'set', id: 'light.a', state: 'off' }], expect: [{ k: 'ran', id: 'automation.r10' }] };
  const o10 = (live) => ({ states: { 'switch.s': S('off'), 'light.a': S(live) }, items: [{ id: 'automation.r10', cfg: { triggers: [{ trigger: 'state', entity_id: 'switch.s', to: 'on' }], conditions: [{ condition: 'state', entity_id: 'light.a', state: 'on' }], actions: [] } }], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  const r10on = await lib.runCheck(lib.cleanCheck(r10), o10('on')), r10off = await lib.runCheck(lib.cleanCheck(r10), o10('off'));
  // (0.37.1, a third review) a value the second run's turn doesn't move across the line (7 then 8, above 5): the
  // condition's own read before the check set it still makes it unsure, where running it again shows nothing
  const r10n = { id: 'n10n', at: 1000, start: { 'switch.s': { state: 'off' } }, steps: [{ op: 'set', id: 'switch.s', state: 'on' }, { op: 'set', id: 'sensor.t', state: '3' }], expect: [{ k: 'ran', id: 'automation.r10n' }] };
  const o10n = { states: { 'switch.s': S('off'), 'sensor.t': S('7') }, items: [{ id: 'automation.r10n', cfg: { triggers: [{ trigger: 'state', entity_id: 'switch.s', to: 'on' }], conditions: [{ condition: 'numeric_state', entity_id: 'sensor.t', above: 5 }], actions: [] } }], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' };
  const r10n1 = await lib.runCheck(lib.cleanCheck(r10n), o10n);
  // (0.37.1, a fourth review: 25) a trigger "from 20 to 25" on a sensor it never captured: whatever the home's value
  // now, the check is unsure (18 and 21 passed: turned to 19 and 22 once, the run never showed it hung on 20)
  const r25 = { id: 'n25', at: 1000, start: {}, steps: [{ op: 'set', id: 'sensor.temp', state: '25' }], expect: [{ k: 'notran', id: 'automation.a25' }] };
  const o25 = (live, trig) => ({ states: { 'sensor.temp': S(live) }, items: [{ id: 'automation.a25', cfg: { triggers: [trig], actions: [] } }], tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  const fromTo = { trigger: 'state', entity_id: 'sensor.temp', from: '20', to: '25' };
  const got25 = [];
  for (const live of ['18', '19', '20', '21']) got25.push([live, await lib.runCheck(lib.cleanCheck(r25), o25(live, fromTo))]);
  check('0.37.1 a fourth review (25): a trigger\'s "from" on a state it never captured: unsure whatever it is now (18 and 21 were a pass)', got25.every(([, r]) => !r.ok && r.gaps.some((g) => g.why === 'uncaptured' && (g.ids || []).includes('sensor.temp'))), got25.map(([l, r]) => [l, r.ok, r.unsure]));
  // a number crossing a line, and a state of many values set to what it may be already
  const above = await lib.runCheck(lib.cleanCheck(r25), o25('30', { trigger: 'numeric_state', entity_id: 'sensor.temp', above: 22 }));
  const many = await lib.runCheck(lib.cleanCheck(Object.assign({}, r25, { steps: [{ op: 'set', id: 'select.mode', state: 'away' }] })), Object.assign(o25('0', { trigger: 'state', entity_id: 'select.mode', to: 'away' }), { states: { 'select.mode': S('away') } }));
  check('0.37.1 a fourth review (25): ... a number crossing a line, and a state of many values: unsure too', !above.ok && !many.ok && above.gaps.some((g) => g.why === 'uncaptured') && many.gaps.some((g) => g.why === 'uncaptured'), { above: above.unsure, many: many.unsure });
  // captured, it is the check's own: a pass, and set with nothing listening, a pass too
  const cap25 = await lib.runCheck(lib.cleanCheck(Object.assign({}, r25, { start: { 'sensor.temp': { state: '18' } } })), o25('20', fromTo));
  const blind = await lib.runCheck(lib.cleanCheck({ id: 'n25b', at: 1000, start: { 'sensor.temp': { state: '18' } }, steps: [{ op: 'set', id: 'light.b', state: 'on' }], expect: [{ k: 'state', id: 'light.b', state: 'on' }, { k: 'notran', id: 'automation.a25' }] }), Object.assign(o25('20', fromTo), { states: { 'sensor.temp': S('20'), 'light.b': S('off') } }));
  check('0.37.1 a fourth review (25): ... captured, a pass; set with no trigger listening, a pass', cap25.ok && blind.ok, { cap: cap25.unsure, blind: blind.unsure });
  check('R10 ... a number the second run doesn\'t move across the line: still unsure, by the condition\'s read before the check set it', !r10n1.ok && r10n1.gaps.some((g) => g.why === 'uncaptured' && (g.ids || []).includes('sensor.t')), r10n1.gaps);
  check('R10 a state a condition read before the check set it: unsure, the home on or off (it passed, with the light on now)', !r10on.ok && !r10off.ok && [r10on, r10off].every((r) => r.gaps.some((g) => g.why === 'uncaptured' && g.ids.includes('light.a'))), { on: [r10on.ok, r10on.gaps], off: [r10off.ok, r10off.gaps] });
  // (N11) whole states: a set marked whole replaces its attributes
  const whole = lib.cleanCheck({ id: 'n5', at: 1000, start: { 'light.c': { state: 'on', attributes: { brightness: 9 } } }, steps: [{ op: 'set', id: 'light.c', state: 'off', attrs: {}, whole: true }], expect: [{ k: 'state', id: 'light.c', state: 'off' }] });
  check('N11 a whole state keeps whole (and its empty attributes) when a check is cleaned', whole.steps[0].whole === true && JSON.stringify(whole.steps[0].attrs) === '{}', whole.steps[0]);
})();

// ---- 0.37.2: replay from history uses only what the recorder shows, and says what it doesn't
(async () => {
  const lib = require('./lib/board-lib');
  const { sbxHistory, sbxCompare, sbxDoStep } = lib;
  const from = Date.parse('2026-11-20T23:00:00Z'), to = from + 3600e3, s = (ms) => (from + ms) / 1000, M = 60e3;
  // (N10) its first row is after the start: it starts unknown, and that row is a change
  const late = sbxHistory({ 'binary_sensor.door': [{ s: 'on', a: {}, lu: s(5e3) }] }, { inputs: ['binary_sensor.door'], outputs: [], autos: [], from, to });
  check('N10 first recorded after the start: it starts unknown (not on), and its first row is a change at its time', late.start['binary_sensor.door'].state === 'unknown' && late.known['binary_sensor.door'] === 'late'
    && JSON.stringify(late.steps.slice(0, 2).map((x) => [x.op, x.ms || x.state])) === JSON.stringify([['advance', 5e3], ['set', 'on']]) && late.n === 1, late);
  const atStart = sbxHistory({ 'binary_sensor.door': [{ s: 'on', a: {}, lu: s(0) }, { s: 'off', lu: s(M) }] }, { inputs: ['binary_sensor.door'], outputs: [], autos: [], from, to });
  check('N10 ... a row at the start is the start, not a change', atStart.start['binary_sensor.door'].state === 'on' && atStart.known['binary_sensor.door'] === 'yes' && atStart.n === 1, atStart);
  const none = sbxHistory({}, { inputs: ['binary_sensor.gone'], outputs: ['light.out'], autos: ['automation.a'], from, to });
  check('N12 nothing recorded: known as none, an input unknown at the start', none.known['binary_sensor.gone'] === 'none' && none.known['light.out'] === 'none' && none.start['binary_sensor.gone'].state === 'unknown', none);
  // (N11) a change is the whole state: an attribute that went is gone
  const attrs = sbxHistory({ 'light.l': [{ s: 'on', a: { brightness: 42 }, lu: s(0) }, { s: 'off', a: {}, lu: s(M) }] }, { inputs: ['light.l'], outputs: [], autos: [], from, to });
  const eng = new Sandbox({ states: { 'light.l': Object.assign({ last_changed: new Date(from).toISOString() }, attrs.start['light.l']) }, items: [], now: from, tz: 'UTC', tpl: async () => ({ ok: false }), ask: async () => true, name: (x) => x });
  await eng.start();
  for (const st of attrs.steps) await sbxDoStep(eng, st);
  check('N11 replayed, a change to a state with no attributes leaves none (brightness stayed when they were merged)', eng.get('light.l').state === 'off' && !('brightness' in eng.get('light.l').attributes), eng.get('light.l'));
  // (N12) an output or automation not recorded is never "the same"
  const cmp = sbxCompare(none, []);
  check('N12 an output and an automation with no rows: not recorded, not the same (an empty comparison said "the same")', cmp.length === 2 && cmp.every((x) => x.same === null && x.recorded === false), cmp);
  // a cut replay is compared only as far as it went
  const many = { 'binary_sensor.m': [{ s: 'off', lu: s(0) }].concat(Array.from({ length: 6 }, (_, i) => ({ s: i % 2 ? 'off' : 'on', lu: s((i + 1) * M) }))), 'light.out': [{ s: 'off', lu: s(0) }, { s: 'on', lu: s(2 * M) }, { s: 'off', lu: s(50 * M) }] };
  const cut = sbxHistory(many, { inputs: ['binary_sensor.m'], outputs: ['light.out'], autos: [], from, to, max: 3 });
  check('N12 cut at 3 changes: compared only up to the third (the light going off at 50 minutes, after it, isn\'t expected)', cut.cut && cut.until === from + 3 * M && JSON.stringify(cut.real['light.out'].map((x) => x.s)) === '["on"]', cut);
})();

// ---- 0.37.1, a third review: saved checks and replay that hung on the home as it is now
(async () => {
  const lib = require('./lib/board-lib');
  const o = (live, items) => ({ states: live, items, tz: TZ, tpl: async () => ({ ok: false, err: 'none' }), name: (x) => x, condText: () => '' });
  // (25) a captured switch toggles a light it didn't capture; expect it on
  const tog = lib.cleanCheck({ id: 't1', at: 1000, start: { 'switch.s': { state: 'off' } }, steps: [{ op: 'set', id: 'switch.s', state: 'on' }], expect: [{ k: 'state', id: 'light.a', state: 'on' }] });
  const togItems = [{ id: 'automation.tog', cfg: { triggers: [{ trigger: 'state', entity_id: 'switch.s', to: 'on' }], actions: [{ action: 'light.toggle', target: { entity_id: 'light.a' } }] } }];
  const t1 = await lib.runCheck(tog, o({ 'switch.s': S('off'), 'light.a': S('off') }, togItems));
  const t2 = await lib.runCheck(tog, o({ 'switch.s': S('off'), 'light.a': S('on') }, togItems));
  // a counter it didn't capture, incremented; expect 2
  const inc = lib.cleanCheck({ id: 't2', at: 1000, start: { 'switch.s': { state: 'off' } }, steps: [{ op: 'set', id: 'switch.s', state: 'on' }], expect: [{ k: 'state', id: 'counter.c', state: '2' }] });
  const incItems = [{ id: 'automation.inc', cfg: { triggers: [{ trigger: 'state', entity_id: 'switch.s', to: 'on' }], actions: [{ action: 'counter.increment', target: { entity_id: 'counter.c' } }] } }];
  const c1 = await lib.runCheck(inc, o({ 'switch.s': S('off'), 'counter.c': S('1', { step: 1 }) }, incItems));
  // a light it didn't capture, set on by the check, a trigger from off to on
  const from = lib.cleanCheck({ id: 't3', at: 1000, start: {}, steps: [{ op: 'set', id: 'light.a', state: 'on' }], expect: [{ k: 'ran', id: 'automation.from' }] });
  const fromItems = [{ id: 'automation.from', cfg: { triggers: [{ trigger: 'state', entity_id: 'light.a', from: 'off', to: 'on' }], actions: [] } }];
  const f1 = await lib.runCheck(from, o({ 'light.a': S('off') }, fromItems));
  // captured: a plain pass, run once more (nothing it didn't capture to turn)
  const capd = lib.cleanCheck({ id: 't4', at: 1000, start: { 'switch.s': { state: 'off' }, 'light.a': { state: 'off' } }, steps: [{ op: 'set', id: 'switch.s', state: 'on' }], expect: [{ k: 'state', id: 'light.a', state: 'on' }] });
  const k1 = await lib.runCheck(capd, o({ 'switch.s': S('off'), 'light.a': S('on') }, togItems));
  const unc = (r, id) => !r.ok && r.gaps.some((g) => g.why === 'uncaptured' && (g.ids || []).includes(id));
  check('0.37.1 a third review (25): an outcome that hangs on a state it didn\'t capture (a toggle, a count, a trigger\'s from) is unsure, the home either way (it passed or failed with no doubt said); captured, a pass',
    unc(t1, 'light.a') && unc(t2, 'light.a') && unc(c1, 'counter.c') && unc(f1, 'light.a') && k1.ok, { t1: [t1.ok, t1.gaps], t2: [t2.ok, t2.gaps], c1: [c1.ok, c1.gaps], f1: [f1.ok, f1.gaps], k1: [k1.ok, k1.gaps] });
  // (32) a time no date can hold: said for that check, the next one still runs
  const res = [];
  for (const at of [1e20, -1e20, 0]) {
    const c = lib.cleanCheck({ id: 'tt', at, start: { 'light.a': { state: 'off' } }, steps: [{ op: 'advance', ms: 0 }], expect: [{ k: 'state', id: 'light.a', state: 'off' }] });
    try { const r = await lib.runCheck(c, o({ 'light.a': S('off') }, [])); res.push(r.ok ? 'ok' : r.gaps.some((g) => g.why === 'time') ? 'time' : 'other'); } catch (e) { res.push('threw'); }
  }
  check('0.37.1 a third review (32): a check\'s time out of range either way is said for it (it threw RangeError); the epoch runs', res.join() === 'time,time,ok', res);
})();
(async () => {
  const { sbxHistory, sbxCompare } = require('./lib/board-lib');
  // (26) a late first row whose last run is inside the period: a run, so an empty replay isn't "the same"
  const id = 'automation.a';
  const h = sbxHistory({ [id]: [{ s: 'on', lu: 110, a: { last_triggered: new Date(110000).toISOString() } }] }, { inputs: [], outputs: [], autos: [id], from: 100000, to: 120000 });
  const cmp = sbxCompare(h, []).find((r) => r.id === id);
  // the same, agreeing so far but recorded only from later on: not "the same"
  const h2 = sbxHistory({ [id]: [{ s: 'on', lu: 110, a: { last_triggered: new Date(90000).toISOString() } }] }, { inputs: [], outputs: [], autos: [id], from: 100000, to: 120000 });
  const cmp2 = sbxCompare(h2, []).find((r) => r.id === id);
  // a run seen twice (two rows, one time) is one run
  const h3 = sbxHistory({ [id]: [{ s: 'on', lu: 100, a: { last_triggered: null } }, { s: 'on', lu: 111, a: { last_triggered: new Date(110000).toISOString() } }, { s: 'on', lu: 112, a: { last_triggered: new Date(110000).toISOString() } }] }, { inputs: [], outputs: [], autos: [id], from: 100000, to: 120000 });
  check('0.37.1 a third review (26): a late first row\'s run in the period counts (an empty replay was "the same"); agreeing on a late one is "recorded part way", not the same; a run seen twice is one',
    h.runs[id].length === 1 && cmp.same === false && cmp2.same === null && cmp2.recorded === 'partly' && h3.runs[id].length === 1, { runs: h.runs[id], cmp, cmp2, h3: h3.runs[id] });
  // (0.37.1, a fourth review: 26) inside the first second: a run is told by its own time, never taken for the start
  const iso = (ms) => new Date(ms).toISOString();
  const runAt = (ms) => sbxHistory({ [id]: [{ s: 'on', lu: ms / 1000, a: { last_triggered: iso(ms) } }] }, { inputs: [], outputs: [], autos: [id], from: 100000, to: 120000 });
  const firsts = [100000, 100001, 100500, 101000, 101001].map((ms) => [ms, runAt(ms).runs[id].length, sbxCompare(runAt(ms), []).find((r) => r.id === id).same]);
  const dup = sbxHistory({ [id]: [{ s: 'on', lu: 100.5, a: { last_triggered: iso(100500) } }, { s: 'on', lu: 100.6, a: { last_triggered: iso(100500) } }] }, { inputs: [], outputs: [], autos: [id], from: 100000, to: 120000 });
  check('0.37.1 a fourth review (26): a run at the start is the one before; at +1 ms, +0.5 s, +1 s and +1.001 s it is a run of the period, and an empty replay differs (at +0.5 s it was dropped, "the same")', firsts[0][1] === 0 && firsts.slice(1).every(([, n, same]) => n === 1 && same === false) && dup.runs[id].length === 1, { firsts, dup: dup.runs[id] });
  // an input first seen half a second in: a change, from not known (it was the start, with a last_changed ahead of it,
  // and no change)
  const inAt = (ms) => sbxHistory({ 'input_boolean.x': [{ s: 'on', lu: ms / 1000 }] }, { inputs: ['input_boolean.x'], outputs: [], autos: [], from: 100000, to: 120000 });
  const i0 = inAt(100000), i5 = inAt(100500);
  check('0.37.1 a fourth review (26): ... an input first seen at +0.5 s is a change from not known; at the start it is the start', i0.start['input_boolean.x'].state === 'on' && i0.known['input_boolean.x'] === 'yes' && !i0.steps.some((s) => s.op === 'set') && i5.start['input_boolean.x'].state === 'unknown' && i5.known['input_boolean.x'] === 'late' && i5.steps.some((s) => s.op === 'set' && s.id === 'input_boolean.x' && s.state === 'on'), { i0: i0.start, i5: { start: i5.start, steps: i5.steps } });
  // (27) an output with no rows starts unknown, not as it is today
  const h4 = sbxHistory({}, { inputs: [], outputs: ['light.out'], autos: [], from: 100000, to: 120000 });
  check('0.37.1 a third review (27): an output the recorder has nothing on starts unknown in the replay (it kept how it is today)', h4.start['light.out'] && h4.start['light.out'].state === 'unknown', h4.start);
  // ---- 0.38.0rc20 (an outside audit): repeats with nothing in them, the subscript form by domain, patterns that never come
  {
    const sb = make({ 'input_boolean.flag': S('on'), 'counter.n': S('0') }, {
      'automation.spin': { triggers: [{ trigger: 'event', event_type: 'spin' }], actions: [
        { repeat: { while: [{ condition: 'state', entity_id: 'input_boolean.flag', state: 'on' }], sequence: [{ action: 'counter.increment', target: { entity_id: 'counter.n' }, enabled: false }] } },
      ] },
    });
    await sb.start();
    const done = await Promise.race([sb.userEvent('spin').then(() => 'ended'), new Promise((r) => setTimeout(() => r('hung'), 8000))]);
    check('0.38.0rc20 a repeat whose steps are all switched off, under a condition that stays true, is stopped at the sandbox\'s limit (it went round for ever and the page with it)', done === 'ended' && sb.halted === true, { done, halted: sb.halted });
    const rw = (t) => { const o = sbxRewrite(t); return typeof o === 'string' ? o : o.text; };
    check('0.38.0rc20 states.light[\'kitchen\'] and states.sensor[x] read one entity, not the whole domain indexed by a name', rw("{{ states.light['kitchen'].state }}") === "{{ fb_obj('light.kitchen').state }}" && rw('{{ states.sensor[room].state }}') === "{{ fb_obj('sensor.' ~ (room)).state }}" && rw('{{ states.light | count }}') === "{{ fb_domain('light') | count }}", [rw("{{ states.light['kitchen'].state }}"), rw('{{ states.sensor[room].state }}')]);
    const t0 = Date.now(), never = [sb._patternNext({ minutes: '/0' }, at('20:00')), sb._patternNext({ hours: '25' }, at('20:00')), sb._patternNext({ minutes: '60' }, at('20:00'))];
    check('0.38.0rc20 a time pattern that never comes (every 0, an hour of 25) is none, found at once', never.every((x) => x === null) && Date.now() - t0 < 1500 && sb._patternNext({ minutes: '/15' }, at('20:00')) === at('20:15'), { never, ms: Date.now() - t0 });
  }
  // ---- 0.38.0rc21 (an outside bug hunt): days by the calendar, dated helpers in the home's zone, timers as Home
  // Assistant's, a number with something after it, a trigger in a group
  {
    const e = Object.create(Sandbox.prototype);
    e.tz = TZ;
    const iso = (x) => (x == null ? null : new Date(x).toISOString().slice(0, 16)), Z = (t) => Date.parse(t + 'Z');
    const got = [iso(e._timeAt('00:10', Z('2026-11-01T04:30'))), iso(e._timeAt('08:00', Z('2026-03-08T04:30')))];
    check('0.38.0rc21 the next 00:10 on the day the clocks go back is tomorrow\'s, and the next 08:00 on the day they go forward is today\'s', got.join() === '2026-11-02T05:10,2026-03-08T12:00', got);
    e.get = () => ({ state: '23:30:00', attributes: { has_date: false, has_time: true } });
    const off = iso(e._timeAt({ entity_id: 'input_datetime.alarm', offset: '01:00:00' }, Z('2026-07-01T04:30') - 1));
    check('0.38.0rc21 a helper\'s time moved past midnight by its offset comes round tonight, not a day late', off === '2026-07-01T04:30', off);
    e.get = () => ({ state: '2026-07-01 09:00:00', attributes: { has_date: true, has_time: true } });
    const dated = iso(e._timeAt('input_datetime.alarm', Z('2026-07-01T11:00')));
    e.get = () => ({ state: '2026-07-04', attributes: { has_date: true, has_time: false } });
    const day = iso(e._timeAt('input_datetime.alarm', Z('2026-07-01T11:00')));
    check('0.38.0rc21 a dated helper is a time in the home\'s zone, and one with only a date is that day\'s midnight', dated === '2026-07-01T13:00' && day === '2026-07-04T04:00', { dated, day });
    const dst = make({ 'light.porch': S('off') }, { 'automation.t': { triggers: [{ trigger: 'time', at: '00:10:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] } }, { now: Z('2026-11-01T04:30') });
    await dst.start();
    await dst.advance(1000);
    check('0.38.0rc21 ... so a second later nothing has run (it ran until the sandbox stopped it)', dst.log.filter((x) => x.kind === 'run').length === 0 && !dst.halted, dst.log.length);
    const T = (ev) => ({ trigger: 'event', event_type: ev }), tm = (op) => ({ action: 'timer.' + op, target: { entity_id: 'timer.x' } }), inc = (c) => ({ action: 'counter.increment', target: { entity_id: c } });
    const sb = make({ 'timer.x': S('idle', { duration: '0:02:00' }), 'counter.fin': S('0'), 'counter.go': S('0') }, {
      'automation.fin': { triggers: [T('timer.finished'), T('timer.cancelled'), T('timer.paused')], actions: [inc('counter.fin')] },
      'automation.go': { triggers: [T('timer.started')], actions: [inc('counter.go')] },
      'automation.a': { triggers: [T('idle')], actions: [tm('finish'), tm('cancel'), tm('pause')] },
      'automation.b': { triggers: [T('go')], actions: [tm('start')] },
    });
    await sb.start();
    await sb.userEvent('idle');
    const idle = [sb.get('counter.fin').state, sb.get('timer.x').state].join();
    await sb.userEvent('go');
    check('0.38.0rc21 finishing, cancelling or pausing an idle timer does nothing, and starting one says so', idle === '0,idle' && sb.get('counter.go').state === '1' && sb.get('timer.x').state === 'active', { idle, go: sb.get('counter.go').state });
    const num = make({ 'sensor.n': S('19'), 'counter.n': S('0') }, { 'automation.n': { triggers: [{ trigger: 'numeric_state', entity_id: 'sensor.n', above: 20 }, { triggers: [{ trigger: 'state', entity_id: 'sensor.n', to: 'grouped' }] }], actions: [inc('counter.n')] } });
    await num.start();
    await num.userSet('sensor.n', '22 °C');
    const unit = num.get('counter.n').state;
    await num.userSet('sensor.n', 'grouped');
    check('0.38.0rc21 "22 °C" is no number to a numeric trigger, and a trigger inside a group starts its automation', unit === '0' && num.get('counter.n').state === '1' && num.unfollowed.size === 0, { unit, now: num.get('counter.n').state });
    // (0.38.0rc24, found on the oldest Home Assistant supported) before 2026.12 a running timer couldn't be changed
    // to more than it was started with; from 2026.12 it can
    const now = Date.parse('2026-11-17T12:00:00Z');
    const tmr = { state: 'active', attributes: { duration: '0:02:00', remaining: '0:02:00', finishes_at: new Date(now + 90000).toISOString() } };
    const ch = (ha, by) => !!lib.sbxRefuse('timer', 'change', tmr, { now, duration: by }, 'Timer', ha);
    check('0.38.0rc24 a timer changed to more than it was started with is refused before 2026.12, and taken from 2026.12', ch('2026.11.1', '0:01:00') && !ch('2026.12.0', '0:01:00') && !ch('2026.11.1', '0:00:20'), [ch('2026.11.1', '0:01:00'), ch('2026.12.0', '0:01:00'), ch('2026.11.1', '0:00:20')]);
  }
  // 0.39.0b15 (an outside audit, E02) by Home Assistant's own arithmetic; all of it is held to the real one in tests/diff/test_lights.py
  {
    const to = (d, b = 20, st = 'on') => { const [s, a] = lib.sbxEffect('light', 'turn_on', { state: st, attributes: { brightness: b, supported_color_modes: ['rgb', 'white'] } }, d, ''); return s === 'off' ? s : a.brightness == null ? a.rgb_color : a.brightness; };
    const pct = [30, 50, 70, 90, 100, 0].map((n) => to({ brightness_pct: n })).join(), step = [to({ brightness_step_pct: 10 }), to({ brightness_step: -300 }), to({ brightness_step: 20 }, 250), to({ brightness_step_pct: 50 }, 20, 'off')].join(), named = JSON.stringify([to({ color_name: 'Dark Red' }), to({ color_name: 'no such' }), to({ white: 90 }), lib.sbxEffect('fan', 'turn_on', { state: 'off', attributes: {} }, { preset_mode: 'auto' }, '')[1].preset_mode]);
    check('0.39.0b15 (E02) a light\'s brightness in percent is rounded as Home Assistant does: 50% is 128', pct === '76,128,178,230,255,off', pct);
    check('0.39.0b15 (E02) ... so much brighter or darker than it is, and a color by name, are what they come to there', step === '46,off,255,128' && named === '[[139,0,0],[255,255,255],90,"auto"]', [step, named]);
  }
  // 0.39.0b16 (an outside audit, F02, F03, F05) a light, all of it: what it can do decides what it is told, and it tells its color in every way at once.
  // The whole table of it is held to Home Assistant's own code in tests/diff/test_lights.py
  {
    const RW = { brightness: 20, supported_color_modes: ['rgb', 'white'], color_mode: 'rgb', rgb_color: [1, 2, 3], hs_color: [210, 66.667], xy_color: [0.231, 0.279] }, on = (A, d, st = 'on') => { const [s, a, more] = lib.sbxEffect('light', 'turn_on', { state: st, attributes: A }, d, ''); return { s, a, v: more.vague || [] }; };
    const w = [{ white: 10, brightness_pct: 50 }, { white: 255, brightness: 0 }, { white: 0, brightness: 200 }, { white: 200, brightness_step: 5 }].map((d) => { const r = on(RW, d); return r.s === 'off' ? 'off' : r.a.brightness; }), plain = on(Object.assign({}, RW, { supported_color_modes: ['rgb'] }), { white: 90 });
    check('0.39.0b16 (F02) a brightness given beside a white level is the one that counts, and a light with no white isn\'t told one', w.join() === '128,off,200,25' && plain.s === 'on' && Object.keys(plain.a).length === 0, [w, plain]);
    const red = on(RW, { color_name: 'red' }).a, xy = on(Object.assign({}, RW, { supported_color_modes: ['xy'] }), { rgb_color: [255, 0, 0] }).a;
    check('0.39.0b16 (F03) a color is told in each of its ways at once', JSON.stringify([red.rgb_color, red.hs_color, red.xy_color]) === '[[255,0,0],[0,100],[0.701,0.299]]' && JSON.stringify(xy.hs_color) === '[0,100]' && xy.color_mode === 'xy', [red, xy]);
    const st = [107.6, -7.9, 0.9, 400, -400].map((n) => { const r = on(Object.assign({}, RW, { brightness: 20 }), { brightness_step: n }); return r.s === 'off' ? 'off' : r.a.brightness; });
    check('0.39.0b16 (F05) a step has its part after the point cut off, as there, and a percentage doesn\'t', st.join() === '127,13,20,255,off' && on(RW, { brightness_pct: 33.3 }).a.brightness === 85, st);
    const no = [{ brightness: 'bright' }, { white: 10, color_name: 'red' }, { rgb_color: [1, 2] }, { brightness: '20' }].map((d) => (lib.sbxRefuse('light', 'turn_on', { state: 'on', attributes: RW }, d, 'Lamp') || {}).text || '');
    check('0.39.0b16 what the light service doesn\'t take is refused, with what it was', /brightness: bright/.test(no[0]) && /color_name \+ white/.test(no[1]) && /rgb_color: \[1,2\]/.test(no[2]) && no[3] === '', no);
    const un = [on({ brightness: 20 }, { white: 90 }).v, on({ brightness: 20 }, { brightness: 90 }).v, on(RW, { profile: 'relax' }).v, on({ supported_color_modes: ['brightness'], brightness: null }, {}, 'off').v, on(RW, { color_name: 'red' }).v];
    check('0.39.0b16 what can\'t be known of it is named: a white level for a light that doesn\'t say what it can do, a profile, one that was off all along', un.map((l) => l.includes('brightness')).join() === 'true,false,true,true,false' && un[4].length === 0, un);
    // a run: what listens for the hue hears of a color told by name; it goes off without a brightness and comes back with it
    const start = { 'light.lamp': S('on', RW), 'input_boolean.go': S('off'), 'counter.hue': S('0', { step: 1 }), 'counter.dark': S('0', { step: 1 }), 'automation.a': S('on'), 'automation.b': S('on'), 'automation.c': S('on') }, light = (svc, data) => ({ action: 'light.' + svc, target: { entity_id: 'light.lamp' }, data }), count = (id) => [{ action: 'counter.increment', target: { entity_id: id } }];
    const items = [['a', { triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }], actions: [light('turn_on', { color_name: 'red' }), light('turn_on', { rgb_color: [255, 0, 0] }), { delay: 1 }, light('turn_off'), { delay: 1 }, light('turn_on', {})] }],
      ['b', { triggers: [{ trigger: 'state', entity_id: 'light.lamp', attribute: 'hs_color' }], actions: count('counter.hue') }], ['c', { triggers: [{ trigger: 'state', entity_id: 'light.lamp', attribute: 'brightness', from: 20 }], actions: count('counter.dark') }]].map(([k, cfg]) => ({ id: 'automation.' + k, cfg }));
    const e = new lib.Sandbox({ states: JSON.parse(JSON.stringify(start)), items, now: Date.parse('2026-01-12T17:00:00Z'), tz: 'UTC', tpl: async () => ({ ok: false, err: '' }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => '', ask: async () => false });
    await e.start(); await e.setState('input_boolean.go', 'on', null, null, true); await e.advance(500);
    const hue = e.get('counter.hue').state;
    await e.advance(1000);
    const off = Object.assign({}, e.get('light.lamp').attributes), dark = e.get('counter.dark').state;
    await e.advance(2000);
    const back = e.get('light.lamp');
    check('0.39.0b16 (F03) a trigger on the hue is started by a color given by name, once', hue === '1', hue);
    check('0.39.0b16 a light that goes off has no brightness and no color, which a trigger sees, and comes back with those it had', off.brightness === null && off.rgb_color === null && dark === '1' && back.state === 'on' && back.attributes.brightness === 20 && JSON.stringify(back.attributes.rgb_color) === '[255,0,0]', [off, dark, back]);
    const dev = ['brightness_increase', 'brightness_decrease'].map((type) => lib.sbxDevAct({ device_id: 'd', domain: 'light', type, entity_id: 'light.lamp' }, (x) => x)[1].brightness_step_pct), dpct = lib.sbxDevAct({ device_id: 'd', domain: 'light', type: 'turn_on', entity_id: 'light.lamp', brightness_pct: 40 }, (x) => x)[1].brightness_pct;
    check('0.39.0b16 a device\'s step up or down, and how bright it is turned on, are played', dev.join() === '10,-10' && dpct === 40, [dev, dpct]);
    // ... and in a check: unknown where something goes by it, and nothing said of it where nothing does
    const run = async (expect, more = []) => { const r = await lib.runCheck({ id: 'c', name: 'c', at: Date.parse('2026-01-12T17:00:00Z'), items: ['automation.a'], start: { 'light.lamp': S('off', { supported_color_modes: ['brightness'], brightness: null, color_mode: null }), 'input_boolean.go': S('off'), 'automation.a': S('on') }, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], answers: [], expect }, { items: [{ id: 'automation.a', cfg: { triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }], actions: [light('turn_on', {}), ...more] } }], states: {}, tz: 'UTC', tpl: async () => ({ ok: false, err: '' }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => '' }); return [r.ok, r.unsure || null]; };
    const known = await run([{ k: 'state', id: 'light.lamp', state: 'on' }]), rests = await run([{ k: 'attr', id: 'light.lamp', attr: 'brightness', state: '20' }]), cond = await run([{ k: 'state', id: 'light.lamp', state: 'on' }], [{ condition: 'numeric_state', entity_id: 'light.lamp', attribute: 'brightness', above: 10 }]);
    check('0.39.0b16 ... "ends on" passes, and what rests on the brightness can\'t be told', known[0] === true && !rests[0] && /isn't known/.test(rests[1] || '') && !cond[0] && /isn't known/.test(cond[1] || ''), [known, rests, cond]);
    // (an outside audit of that build, B) a rule of two things of one entity: which attribute goes with which side was asked by the entity, so
    // both were told the first side's, and the rule passed on a brightness nobody knew. Whichever side it is on, it can't be told
    const ends = { k: 'state', id: 'light.lamp', state: 'on' }, one = { k: 'apart', id: 'light.lamp', is: 'on', other: 'light.lamp', otherAttr: 'brightness', otherIs: '144', secs: 5 }, swap = { k: 'apart', id: 'light.lamp', attr: 'brightness', is: '144', other: 'light.lamp', otherIs: 'on', secs: 5 };
    const sides = [await run([ends, one]), await run([ends, swap])], subj = (x) => lib.ruleSubjects(x).map((s) => [s.id, s.attr, s.role].join('/')).join();
    check('0.39.0b16 (B) a rule of a light\'s state and its own brightness can\'t be told while the brightness isn\'t known, whichever side that is', sides.every((r) => !r[0] && /isn't known/.test(r[1] || '')) && subj(one) === 'light.lamp//id,light.lamp/brightness/other' && subj(swap) === 'light.lamp/brightness/id,light.lamp//other' && lib.ruleEnts(one).join() === 'light.lamp,light.lamp' && subj({ k: 'times', id: 'automation.a', is: 'run', how: 'most', n: 1 }) === '', [sides, subj(one), subj(swap)]);
  }
})();
