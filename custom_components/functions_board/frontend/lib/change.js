// One way to change things (0.36.11): every tool that saves a config or a helper's settings hands its writes here,
// each with what it was built on. Tune's save did all of this since 0.24.0; the arrow editor, the notification builder
// and the recipes each did less, and that is where three bugs were (an edit made elsewhere overwritten, another
// script's config replaced, a half-done change with no Undo).
//
// A write: { dom, id, to, on, name } (an automation's, script's or scene's config), { helper: dom, id, to, on, name }
// (a UI helper's settings, `to` without its id) or { entry, to, on, name } (0.36.12: a setup-flow helper's settings,
// by its config entry; `to` the answers to its options form, `on` the form's values as read). `on` is what the tool
// read and built `to` on; null says it's new, and nothing may be stored under the id. `name` is for the words.
//
// applyChanges(rec, writes): first every write's place is read; if any isn't what its tool read (`stale`), or a new
// one's id is taken (`taken`), nothing at all is written. Then each is written through the recorder, which checks
// again on the read it takes its undo from. A write that fails stops the rest: what was written is in `done` (the
// recorder holds it, so the caller records its step whenever done has anything), the one that failed in `failed`
// with its `error`. The first reads go READ_AT_ONCE at a time (0.36.12): Replace hands in a whole home's items.
import { canon } from './constants.js';

export const changeMoved = (w, now) => (w.on == null ? !!now : !now || canon(now) !== canon(w.on));

export const READ_AT_ONCE = 16;
async function readAll(rec, writes) {
  const now = new Array(writes.length);
  let next = 0;
  const one = async () => { while (next < writes.length) { const i = next++; now[i] = await rec.read(writes[i]); } };
  await Promise.all(Array.from({ length: Math.min(READ_AT_ONCE, writes.length) }, one));
  return now;
}

export async function applyChanges(rec, writes) {
  // (0.37.1, N29) unsure: a write whose answer never came, recorded by the Recorder all the same (it may have been
  // made); rest: what wasn't tried after the one that stopped it
  const out = { done: [], stale: [], taken: [], unsure: [], rest: [], failed: null, error: null };
  const now = await readAll(rec, writes);
  writes.forEach((w, i) => { if (changeMoved(w, now[i])) (w.on == null ? out.taken : out.stale).push(w); });
  if (out.stale.length || out.taken.length) return out;
  for (const w of writes) {
    try {
      if (w.entry) await rec.flowWrite(w.entry, w.to, { on: w.on });
      else if (w.helper) await rec.helper(w.helper, 'update', Object.assign({}, w.to, { [w.helper + '_id']: w.id }), { on: w.on });
      else await rec.saveConfig(w.dom, w.id, w.to, { on: w.on });
      out.done.push(w);
    } catch (e) {
      // changed in the moment between the two reads: as stale as before it, but something may be written already
      if (e && e.code === 'stale') out.stale.push(w); else if (e && e.code === 'taken') out.taken.push(w); else if (e && e.code === 'unknown_outcome') out.unsure.push(w);
      out.failed = w; out.error = e;
      out.rest = writes.slice(writes.indexOf(w) + 1);
      break;
    }
  }
  return out;
}
