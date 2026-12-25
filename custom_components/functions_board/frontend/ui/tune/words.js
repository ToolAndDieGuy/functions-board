// tune: what more than one of its files says or goes by.
import { T } from '../../lib/index.js';

// a copy of a step (or any plain value) to hand to Home Assistant's own elements
export const copy = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
// what a Replace can take on (a step naming one of these opens Replace on it)
export const BROKEN = new Set(['e_missing', 'e_notloaded', 'e_disabled', 'e_unavail', 'd_missing', 'd_disabled']);
export const SECS = {
  triggers: [() => T('tune_s_when'), () => T('tune_none_when')], conditions: [() => T('tune_s_if'), () => T('tune_none_if')], actions: [() => T('tune_s_then'), () => T('tune_none_then')],
};
