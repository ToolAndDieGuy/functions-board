// Snapshots of the whole home (0.22.0, class HomeSnapshots, `this._snaps` on the board): what the board can change,
// read through Home Assistant's own APIs and handed to the integration to keep, before the board changes anything.
// The integration adds what Home Assistant holds in memory (setup-flow helpers, labels, categories, registry
// settings, the board's own data) and keeps each item once by its content. This module only reads: putting a
// snapshot back is done through the write gateway.
//
// When: on opening the board (kept only if something changed since the newest), always before the first write of a
// session (the write gateway's hook: the write waits for it, and doesn't happen if it fails), and by name. The one
// taken on opening is that snapshot too (0.22.1) when nothing was heard to change since it began and it's recent.

import { errText } from './writer.js';

// the helpers Home Assistant's UI makes as collections: their settings come from `<domain>/list`
export const SNAP_HELPERS = ['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule'];
// a part the board sends at once (a websocket message is at most 4 MB)
export const SNAP_PART_BYTES = 1000000;
// configs read at the same time (0.22.1: a pool kept full, not batches waiting for their slowest)
export const SNAP_AT_ONCE = 16;
// how long the snapshot taken on opening stands for the first write, when nothing was heard to change since
export const SNAP_REUSE_MS = 10 * 60 * 1000;

// items in parts of at most `max` bytes (as JSON), in their order
export function snapParts(items, max = SNAP_PART_BYTES) {
  const parts = [];
  let cur = {}, size = 0;
  for (const [k, v] of Object.entries(items)) {
    const n = JSON.stringify(v).length + k.length + 8;
    if (size && size + n > max) { parts.push(cur); cur = {}; size = 0; }
    cur[k] = v; size += n;
  }
  if (size) parts.push(cur);
  return parts;
}

export class HomeSnapshots {
  // link: the board's Link (reads only, and the integration's own snapshot commands); opt: { ok(), entities(), loaded() }
  //   ok(): whether this Home Assistant keeps snapshots (the integration is set up and new enough)
  //   entities(): the entity registry as the board holds it; loaded(entity_id): whether Home Assistant has it loaded
  //   (one in the registry that isn't, left over or disabled, has no config to read)
  constructor(link, opt = {}) {
    this.link = link;
    this.ok = opt.ok || (() => true);
    this.entities = opt.entities || (() => []);
    this.loaded = opt.loaded || (() => true);
    this.now = opt.now || (() => Date.now());
    this._gen = 0;        // changes heard (heard()): one heard after the open snapshot began makes it stale
    this._opened = null;  // the snapshot taken on opening: { p, gen, at }
    this._first = null;   // the snapshot before this session's first write (a promise), once asked
    this.last = null;     // the newest snapshot this board took or found the same: { snapshot, stored }
  }

  // ---- what the board reads (nothing is changed)
  async gather() {
    const items = {}, ents = this.entities() || [];
    const jobs = [];
    for (const e of ents) {
      const dom = String(e.entity_id || '').split('.')[0];
      if (!this.loaded(e.entity_id)) continue;
      // (0.22.0: only what Home Assistant's own editors keep, automations.yaml and scripts.yaml, so everything in a
      // snapshot can be put back; one set up in YAML elsewhere has no stored config and lives in its files)
      if ((dom === 'automation' || dom === 'script') && e.platform === dom && e.unique_id) {
        jobs.push(async () => {
          const cfg = await this.link.api('GET', `config/${dom}/config/${encodeURIComponent(e.unique_id)}`, undefined, { optional: 'one set up in YAML has no stored config to read', fallback: null });
          if (cfg) items[dom + ':' + e.entity_id] = { dom, entity_id: e.entity_id, id: String(e.unique_id), cfg };
        });
      } else if (dom === 'scene' && e.platform === 'homeassistant' && e.unique_id) {
        jobs.push(async () => {
          const cfg = await this.link.api('GET', `config/scene/config/${encodeURIComponent(e.unique_id)}`, undefined, { optional: 'a scene set up in YAML has no stored config', fallback: null });
          if (cfg) items['scene:' + e.entity_id] = { dom, entity_id: e.entity_id, id: e.unique_id, cfg };
        });
      }
    }
    for (const dom of SNAP_HELPERS) {
      jobs.push(async () => {
        const list = await this.link.ask({ type: dom + '/list' }, { optional: 'a helper domain not set up has no list of helpers', fallback: null });
        (Array.isArray(list) ? list : []).forEach((it) => {
          if (!it || it.id == null) return;
          const cfg = Object.assign({}, it); delete cfg.id;
          items[`helper:${dom}:${it.id}`] = { dom, id: String(it.id), cfg };
        });
      });
    }
    let next = 0;
    const worker = async () => { while (next < jobs.length) await jobs[next++](); };
    await Promise.all(Array.from({ length: Math.min(SNAP_AT_ONCE, jobs.length) }, worker));
    // in a fixed order, whatever order the answers came in
    return Object.fromEntries(Object.keys(items).sort().map((k) => [k, items[k]]));
  }

  // ---- what's there now, read the same way, for a restore to compare with (nothing is kept)
  async current() {
    const items = await this.gather();
    const ids = Object.keys(items).filter((k) => !k.startsWith('helper:')).map((k) => k.slice(k.indexOf(':') + 1));
    const own = await this.link.ask({ type: 'functions_board/snapshot_current', entity_ids: ids });
    return Object.assign({}, items, (own && own.items) || {});
  }

  // ---- taking one: reason 'open' | 'write' | 'named'; o: { name, desc, cause }
  async take(reason, o = {}) {
    const items = await this.gather();
    let token;
    for (const part of snapParts(items)) {
      const r = await this.link.ask(Object.assign({ type: 'functions_board/snapshot_part', items: part }, token ? { token } : {}));
      token = r.token;
    }
    const msg = { type: 'functions_board/snapshot_take', reason };
    if (token) msg.token = token;
    if (o.name) msg.name = o.name;
    if (o.desc) msg.desc = o.desc;
    if (o.cause) msg.what = String(o.cause).slice(0, 100);
    const r = await this.link.ask(msg);
    this.last = r;
    return r;
  }

  // ---- something in Home Assistant changed (a registry, a config saved or reloaded, or the board heard nothing for a
  // while): the snapshot taken on opening no longer stands for the first write
  heard() { this._gen++; }

  // ---- the snapshot on opening the board (0.22.1): none if the first write already took one
  opened() {
    if (this._opened) return this._opened.p;
    if (!this.ok() || this._first) return this._first || null;
    const o = { gen: this._gen, at: this.now() };
    o.p = this.take('open');
    this._opened = o;
    return o.p;
  }
  // the open snapshot, when it stands for the first write: done (waited for, if it's being taken), nothing heard to
  // change since it began, and recent
  async _stands() {
    const o = this._opened;
    if (!o) return null;
    let r;
    try { r = await o.p; } catch (e) { return null; }
    if (o.gen !== this._gen || this.now() - o.at > SNAP_REUSE_MS || !r) return null;
    return r;
  }

  // ---- the write gateway's hook: the first write of this session waits for a snapshot, and every write asked
  // while it's taken waits for the same one; if it can't be taken, the write doesn't happen (asked again next time)
  async beforeWrite(what) {
    if (!this.ok()) return null;
    if (!this._first) {
      this._first = this._stands().then((r) => r || this.take('write', { cause: what && what.kind })).catch((e) => {
        this._first = null; this._opened = null;
        throw Object.assign(new Error('a snapshot could not be taken before changing anything: ' + errText(e)), { code: 'no_snapshot', cause: e });
      });
    }
    return this._first;
  }

  // ---- what's kept (read)
  list() { return this.link.ask({ type: 'functions_board/snapshots' }); }
  get(id) { return this.link.ask({ type: 'functions_board/snapshot_get', snapshot_id: id }); }
}
