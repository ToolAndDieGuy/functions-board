// A step of an automation or script handed to Home Assistant's own editor (0.37.0): its trigger, condition and action
// selectors each edit a list, so a step goes in as a list of one, and what comes back is put where the step was: one
// (the step, changed), none (it was deleted there), or several (it was duplicated, or steps were added after it).
// Lossless as lib/tune.js is: only the step's place in the stored config changes, every other branch is the same
// object, and a step set back to what the stored config had is the stored one again (its form, its key order).
// Pure: the views mount the selector (ui/tune.js), this says what to hand it and where its answer goes.
import { canon } from './constants.js';
import { tuneGet, tunePut } from './tune.js';

// Home Assistant's selector for a step of each kind (a row's sec, as tuneSteps gives it)
export const STEP_SELECTOR = { trigger: { trigger: {} }, condition: { condition: {} }, action: { action: {} } };
// ... and for a section's key in a config (triggers, conditions, actions, a script's sequence)
export const SEC_KIND = { triggers: 'trigger', conditions: 'condition', actions: 'action' };

const isNum = (k) => typeof k === 'number';
const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// the step at path as the list the selector edits ([] when there is none there any more). A template condition
// written as a bare string is handed over written out: Home Assistant's editor draws no row for the bare string (it
// asks for the written-out one back at once, which stepSame knows is no edit)
export function stepTake(cfg, path, sec) {
  const v = tuneGet(cfg, path);
  if (v === undefined) return [];
  return [sec === 'condition' && typeof v === 'string' ? { condition: 'template', value_template: v } : v];
}

// the selector's answer put where the step at path was. A step in a list is spliced; one written without a list
// (trigger: { … }) stays written that way while it is one step, and becomes a list when it isn't
export function stepPut(draft, base, path, list) {
  const items = asList(list), last = path[path.length - 1];
  if (!isNum(last)) return tunePut(draft, base, path, items.length === 1 ? items[0] : items);
  const at = path.slice(0, -1), was = tuneGet(draft, at);
  if (!Array.isArray(was) || last >= was.length) return draft;
  const next = was.slice();
  next.splice(last, 1, ...items);
  return tunePut(draft, base, at, next);
}

// steps added at the end of a section (secPath: ['triggers'], ['sequence'], or a nested list's path); a section
// written as one step without a list becomes a list
export function stepAdd(draft, base, secPath, list) {
  const items = asList(list);
  if (!items.length) return draft;
  return tunePut(draft, base, secPath, asList(tuneGet(draft, secPath)).concat(items));
}

// a step moved one place up (dir -1) or down (+1) among the steps beside it; null when it can't go that way
export function stepMove(draft, base, path, dir) {
  const last = path[path.length - 1], at = path.slice(0, -1), was = tuneGet(draft, at), to = last + dir;
  if (!isNum(last) || !Array.isArray(was) || to < 0 || to >= was.length) return null;
  const next = was.slice();
  next.splice(to, 0, next.splice(last, 1)[0]);
  return tunePut(draft, base, at, next);
}
// a step put at another place among the steps beside it (to: the index it should have afterwards); null when it can't
export function stepMoveTo(draft, base, path, to) {
  const last = path[path.length - 1], at = path.slice(0, -1), was = tuneGet(draft, at);
  if (!isNum(last) || !Array.isArray(was) || !Number.isInteger(to) || to < 0 || to >= was.length || to === last) return null;
  const next = was.slice();
  next.splice(to, 0, next.splice(last, 1)[0]);
  return tunePut(draft, base, at, next);
}
export const stepCanMove = (cfg, path, dir) => { const last = path[path.length - 1], was = tuneGet(cfg, path.slice(0, -1)); return isNum(last) && Array.isArray(was) && last + dir >= 0 && last + dir < was.length; };

// whether an answer changes anything (the selector also answers when it only rewrites a step's shorthand: a template
// condition written as a bare string comes back as { condition: 'template', value_template }. That alone is no edit)
export function stepSame(cfg, path, list) {
  const items = asList(list), was = tuneGet(cfg, path);
  if (items.length !== 1) return false;
  if (canon(items[0]) === canon(was)) return true;
  const it = items[0];
  return typeof was === 'string' && !!it && typeof it === 'object' && it.condition === 'template' && it.value_template === was && Object.keys(it).length === 2;
}
