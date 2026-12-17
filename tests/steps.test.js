// A step handed to Home Assistant's own editor and its answer put back (0.37.0, lib/steps.js)
const { check } = require('./lib/check');
const { stepTake, stepPut, stepAdd, stepMove, stepMoveTo, stepCanMove, stepSame, STEP_SELECTOR, tuneEdits } = require('./lib/board-lib');

const T1 = { trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on' };
const T2 = { trigger: 'time', at: '07:00:00' };
const A1 = { action: 'light.turn_on', target: { entity_id: 'light.porch' } };
const A2 = { delay: '00:03:00' };
const A3 = { action: 'light.turn_off', target: { entity_id: 'light.porch' } };
const base = { alias: 'Porch', triggers: [T1, T2], conditions: [], actions: [A1, A2, A3], mode: 'restart' };

check('Home Assistant\'s selectors: a trigger, a condition and an action each have their own', !!STEP_SELECTOR.trigger.trigger && !!STEP_SELECTOR.condition.condition && !!STEP_SELECTOR.action.action);
check('a step is handed over as a list of one (the very object), and nothing where there is none', stepTake(base, ['triggers', 1], 'trigger')[0] === T2 && stepTake(base, ['triggers', 5], 'trigger').length === 0);
{
  const cfg = { conditions: ['{{ true }}'], actions: ['{{ odd }}'] }, got = stepTake(cfg, ['conditions', 0], 'condition');
  check('a template condition written as a bare string is handed over written out (Home Assistant\'s editor draws no row for the bare string); only a condition', got.length === 1 && got[0].condition === 'template' && got[0].value_template === '{{ true }}' && Object.keys(got[0]).length === 2 && stepTake(cfg, ['actions', 0], 'action')[0] === '{{ odd }}', got);
}

{
  const now = Object.assign({}, A2, { delay: '00:05:00' });
  const d = stepPut(base, base, ['actions', 1], [now]);
  check('one step back: it takes the step\'s place, and every other step is the same object', d.actions[1] === now && d.actions[0] === A1 && d.actions[2] === A3 && d.triggers === base.triggers && d !== base, d);
  check('... the stored config isn\'t touched', base.actions[1] === A2 && base.actions.length === 3);
  const back = stepPut(d, base, ['actions', 1], [{ delay: '00:03:00' }]);
  check('a step set back to what was stored is the stored config again: nothing left to save', tuneEdits(base, back).length === 0 && back.actions === base.actions, back);
}
{
  const d = stepPut(base, base, ['actions', 1], []);
  check('none back: the step is deleted, the others keep their order', d.actions.length === 2 && d.actions[0] === A1 && d.actions[1] === A3, d.actions);
  const twin = Object.assign({}, A2);
  const e = stepPut(base, base, ['actions', 1], [A2, twin]);
  check('two back (duplicated there): the second goes straight after the first', e.actions.length === 4 && e.actions[1] === A2 && e.actions[2] === twin && e.actions[3] === A3, e.actions);
}
{
  // a step written without a list
  const one = { alias: 'One', trigger: T1, action: A1 };
  const now = Object.assign({}, T1, { to: 'off' });
  const d = stepPut(one, one, ['trigger'], [now]);
  check('a step written without a list stays written that way while it is one step', d.trigger === now && !Array.isArray(d.trigger), d.trigger);
  const e = stepPut(one, one, ['trigger'], [T1, T2]);
  check('... and becomes a list when it is two', Array.isArray(e.trigger) && e.trigger.length === 2 && e.trigger[0] === T1, e.trigger);
  const f = stepPut(one, one, ['trigger'], []);
  check('... or none: an empty list, the key kept', Array.isArray(f.trigger) && f.trigger.length === 0, f);
}
{
  const d = stepAdd(base, base, ['triggers'], [{ trigger: 'sun', event: 'sunset' }]);
  check('a step added goes at the end of its section', d.triggers.length === 3 && d.triggers[2].trigger === 'sun' && d.triggers[0] === T1 && d.actions === base.actions, d.triggers);
  const e = stepAdd({ alias: 'x', actions: [A1] }, { alias: 'x', actions: [A1] }, ['conditions'], [{ condition: 'state', entity_id: 'light.porch', state: 'off' }]);
  check('a section the config doesn\'t have yet is made', Array.isArray(e.conditions) && e.conditions.length === 1, e);
  const f = stepAdd({ trigger: T1 }, { trigger: T1 }, ['trigger'], [T2]);
  check('a section written as one step becomes a list of the two', Array.isArray(f.trigger) && f.trigger[0] === T1 && f.trigger[1] === T2, f);
  check('nothing added changes nothing', stepAdd(base, base, ['triggers'], []) === base);
}
{
  const d = stepMove(base, base, ['actions', 0], 1);
  check('a step moved down changes places with the next', d.actions[0] === A2 && d.actions[1] === A1 && d.actions[2] === A3, d.actions);
  check('... and moved back, the stored order is the stored list again', stepMove(d, base, ['actions', 1], -1).actions === base.actions);
  check('the first can\'t go up, the last can\'t go down, and one written without a list can\'t move', stepMove(base, base, ['actions', 0], -1) === null && stepMove(base, base, ['actions', 2], 1) === null && stepMove({ trigger: T1 }, { trigger: T1 }, ['trigger'], 1) === null
    && !stepCanMove(base, ['actions', 0], -1) && stepCanMove(base, ['actions', 0], 1) && !stepCanMove(base, ['actions', 2], 1) && !stepCanMove({ trigger: T1 }, ['trigger'], 1));
}
{
  // nested: a step inside a choose
  const inner = { delay: 5 }, ch = { choose: [{ conditions: [{ condition: 'state', entity_id: 'light.porch', state: 'on' }], sequence: [inner, A3] }] };
  const cfg = { actions: [A1, ch] }, p = ['actions', 1, 'choose', 0, 'sequence', 0];
  const d = stepPut(cfg, cfg, p, [{ delay: 9 }]);
  check('a step inside a choose is put back in its own list, the option\'s conditions untouched', d.actions[1].choose[0].sequence[0].delay === 9 && d.actions[1].choose[0].sequence[1] === A3 && d.actions[1].choose[0].conditions === ch.choose[0].conditions && d.actions[0] === A1, d.actions[1]);
}
{
  const cfg = { conditions: ['{{ is_state("light.porch", "on") }}', { condition: 'state', entity_id: 'light.porch', state: 'on' }] };
  check('the same step back is no edit', stepSame(cfg, ['conditions', 1], [{ condition: 'state', entity_id: 'light.porch', state: 'on' }]) && !stepSame(cfg, ['conditions', 1], [{ condition: 'state', entity_id: 'light.porch', state: 'off' }]));
  check('a template condition written as a bare string, handed back written out, is no edit either', stepSame(cfg, ['conditions', 0], [{ condition: 'template', value_template: '{{ is_state("light.porch", "on") }}' }])
    && !stepSame(cfg, ['conditions', 0], [{ condition: 'template', value_template: '{{ false }}' }]) && !stepSame(cfg, ['conditions', 0], [{ condition: 'template', value_template: '{{ is_state("light.porch", "on") }}', enabled: false }]));
  check('none back, or two, is an edit', !stepSame(cfg, ['conditions', 1], []) && !stepSame(cfg, ['conditions', 1], [cfg.conditions[1], cfg.conditions[1]]));
}
{
  // dragged: a step put at another place among the steps beside it
  const d = stepMoveTo(base, base, ['actions', 0], 2);
  check('a step dragged to the end goes there, the others closing up in their order', d.actions[0] === A2 && d.actions[1] === A3 && d.actions[2] === A1 && d.triggers === base.triggers, d.actions);
  check('... and dragged back, the stored order is the stored list again', stepMoveTo(d, base, ['actions', 2], 0).actions === base.actions);
  check('dropped where it is, off the list, or one written without a list: nothing moves', stepMoveTo(base, base, ['actions', 1], 1) === null && stepMoveTo(base, base, ['actions', 1], 3) === null && stepMoveTo(base, base, ['actions', 1], -1) === null && stepMoveTo({ trigger: T1 }, { trigger: T1 }, ['trigger'], 0) === null);
}
