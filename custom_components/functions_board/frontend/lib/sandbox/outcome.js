// The sandbox: what a run did (0.39.0b11), told in one place for everyone who asks: Compare (did the two versions do the same?),
// Explore and Shake it (how did a scenario end?), and what is offered to be expected when a check is saved. Each had an idea of its
// own, and all three passed over the same thing: a light turned on at 40 and one turned on at 220 were both just "on".
//  - What is done to an entity is its state and what of its attributes changed with it, together.
//  - Not every attribute says something of that: its name, its picture and how it was set up don't, nor does a time that only
//    says when; and one that goes because the state did (a light's brightness as it turns off) is no more than that state. Nor is
//    one that only says the state again (a closed cover's position of 0, how much of a running timer is left): kept with a check,
//    "ends closed", "position ends 0" and "is closed ends true" are one thing said three times.
import { EXACT_RE, canon } from '../constants.js';
import { ATTR_SETUP, ATTR_SKIP } from './values.js';

const IDLE = new Set([...ATTR_SKIP, ...ATTR_SETUP, 'finishes_at', 'last_triggered', 'next_event', 'is_closed', 'remaining', 'last_transition']);
const again = (state, k, v) => (v === 0 && /^(off|closed)$/.test(state)) || (k === 'current_position' && v === 100 && state === 'open');
const says = (state, k, v) => !IDLE.has(k) && !again(state, k, v);
// an entry of the log as what was done to its entity: { state, moved: another state than before, attrs: { name: value } }, or null
// where nothing was
export function effectOf(e) {
  if (!e || e.kind !== 'state' || !EXACT_RE.test(e.key || '')) return null;
  const moved = String(e.from) !== String(e.to), attrs = Object.fromEntries(Object.entries(e.attrs || {}).filter(([k, v]) => says(String(e.to), k, v) && !(moved && v == null)));
  return moved || (e.from != null && Object.keys(attrs).length) ? { state: String(e.to), moved, attrs } : null;
}
// ... as one text: two that are the same did the same
export const effectSig = (f) => f.state + (Object.keys(f.attrs).length ? ' ' + canon(f.attrs) : '');
// what of these entries is left at the end, by entity: [{ id, state: as it ended (null: its state was left as it was), attrs: { name:
// value }, of those it changed }]. entries: the log's that count (the function's own, not what was set by hand); get(id) → it now
export function leftBy(entries, get) {
  const by = new Map();
  entries.forEach((e) => {
    const f = /^(automation|script)\./.test(e.key || '') ? null : effectOf(e);
    if (!f) return;
    const q = by.get(e.key) || { moved: false, attrs: new Set() };
    q.moved = q.moved || f.moved; Object.keys(f.attrs).forEach((a) => q.attrs.add(a));
    by.set(e.key, q);
  });
  return [...by].map(([id, q]) => { const v = get(id) || {}, A = v.attributes || {}; return { id, state: q.moved ? String(v.state) : null, attrs: Object.fromEntries([...q.attrs].filter((a) => A[a] != null && says(String(v.state), a, A[a])).map((a) => [a, A[a]])) }; })
    .filter((x) => x.state != null || Object.keys(x.attrs).length);
}
