// The sandbox: what isn't a state, in a replay of recorded history (0.39.0): a button's press, a tag scanned, a notification
// answered. Home Assistant's history has only states; the recorder has the events too, and the integration reads them
// (pastevents.py). Some of what starts an automation is never an event (a message on MQTT, a webhook, a sentence said): the
// integration listens for those itself (heard.py). From before it did, there is only that the automation started, and when, so its
// start is played.
import { TPL_RE, canon, toList, trigList } from '../constants.js';
import { sbxDevZwave } from './devices.js';

const platOf = (t) => String((t && (t.trigger || t.platform)) || '');
// what the replay has by itself: a state changing, time passing, and what is an event
const SEEN = new Set(['state', 'numeric_state', 'time', 'time_pattern', 'template', 'zone', 'sun', 'event', 'tag']);
// what a start's own words say it was, when it was one of those
const SAID = /^(numeric )?state of |^time( |$)|^time pattern|^tag |^sun(rise|set)?\b|^zone |via template$/;
// what a start hands over that the record of it doesn't have
const CARRIED = /trigger\.(payload|payload_json|json|data|query|slots|sentence|details|calendar_event|event|topic|qos)\b/;
export const trigsOf = (cfg) => trigList(toList(cfg && (cfg.triggers || cfg.trigger)));
// a config's triggers, those a step waits for too
function everyTrigger(cfg) {
  const out = trigsOf(cfg).slice(), walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.wait_for_trigger) out.push(...trigList(toList(v.wait_for_trigger))); Object.values(v).forEach(walk); } };
  walk(cfg && (cfg.actions || cfg.action || cfg.sequence));
  return out.filter((t) => t.enabled !== false);
}

// items: [{ id, cfg }] → what to ask the recorder for, and what it can't have:
//   types: the kinds of event they listen for; loose: [ids] with a kind worked out by a template
//   blind: Map(automation → [{ ti, plat, t }]) its triggers that are never an event; ask: [ids] whose messages may have been heard
export function sbxHears(items) {
  const types = new Set(), loose = new Set(), blind = new Map(), ask = new Set();
  (items || []).forEach(({ id, cfg }) => {
    if (!cfg) return;
    everyTrigger(cfg).forEach((t0) => {
      const t = sbxDevZwave(t0) || t0;
      if (platOf(t) === 'tag') types.add('tag_scanned');
      if (platOf(t) !== 'event') return;
      toList(t.event_type).forEach((x) => { if (typeof x === 'string' && x && !TPL_RE.test(x)) types.add(x); else loose.add(id); });
    });
    if (!String(id).startsWith('automation.')) return;
    if (everyTrigger(cfg).some((t) => platOf(t) === 'mqtt')) ask.add(id);
    const list = trigsOf(cfg).map((t0, ti) => ({ t: sbxDevZwave(t0) || t0, ti })).map(({ t, ti }) => ({ ti, plat: platOf(t), t })).filter((x) => x.t.enabled !== false && !SEEN.has(x.plat) && !(x.plat === 'device' && x.t.entity_id));
    if (list.length) { blind.set(id, list); ask.add(id); }
  });
  return { types: [...types].sort(), loose: [...loose], blind, ask: [...ask] };
}

// which of its unseen triggers a start was, by its own words → { ti, sure }, or null when it was something the replay has
export function startedBy(list, source, own) {
  const s = String(source || ''), ev = /^event '(.*)'$/.exec(s);
  if (SAID.test(s) || (ev && own.has(ev[1]))) return null;
  const is = { mqtt: (x) => s === 'mqtt topic ' + x.t.topic, webhook: () => s === 'webhook', conversation: () => /^sentence /.test(s), calendar: () => /^calendar/.test(s), homeassistant: () => /^Home Assistant/i.test(s) };
  const hit = list.filter((x) => is[x.plat] && is[x.plat](x)), rest = hit.length ? hit : list.filter((x) => !is[x.plat]);
  const pick = rest.length ? rest : list;
  return { ti: pick[0].ti, sure: pick.length === 1 };
}

// which record of the integration's own a trigger's are in (heard.py): its topics, or the runs' traces; null: neither
const heardIn = (x) => (x.plat === 'mqtt' ? 'mqtt' : x.plat === 'webhook' || x.plat === 'conversation' || (x.plat === 'device' && x.t.domain === 'mqtt') ? 'trace' : null);
// one thing heard as a step. A webhook's method isn't kept: one its trigger takes
function heardStep(h, lists) {
  if (h.k === 'mqtt') return { op: 'mqtt', topic: h.topic, payload: h.payload };
  if (h.k === 'say') return { op: 'say', text: h.text };
  const t = lists.flat().find((x) => x.plat === 'webhook' && String(x.t.webhook_id) === h.id), m = t && toList(t.t.allowed_methods).map((x) => String(x).toUpperCase());
  return Object.assign({ op: 'webhook', id: h.id, method: m && m.length && !m.includes('POST') ? m[0] : 'POST', data: h.data || {} }, h.query && Object.keys(h.query).length ? { query: h.query } : {});
}
// whether what was heard is what a trigger (one of an automation's blind ones) was started by
const HEARD_NEAR = 3;
const isHeard = (h, x) => (x.plat === 'mqtt' ? h.k === 'mqtt' && topicIs(String(x.t.topic), h.topic) : x.plat === 'webhook' ? h.k === 'webhook' : x.plat === 'conversation' ? h.k === 'say' : x.plat === 'device' && x.t.domain === 'mqtt' && h.k === 'mqtt');
const topicIs = (f, t) => { const a = f.split('/'), b = t.split('/'); for (let i = 0; i < a.length; i++) { if (a[i] === '#') return true; if (i >= b.length || (a[i] !== '+' && a[i] !== b[i])) return false; } return a.length === b.length; };

// past: what the integration read ({ events, starts, cut, left_out, from, heard: { items, since } }; times in seconds), or null for nothing read. items: those
// played; others: their edited versions, when two are compared → { events: [{ t, type, data } or { t, step }], starts: [{ t, id, ti }], unknown }
// unknown: [{ id, why }] what the replay can't say, and why:
//   unread (nobody could ask the recorder), left (the recorder leaves that kind out: id is the kind), loose, big,
//   carried (what the start brought with it wasn't kept), which (one of several, it isn't said which),
//   stopped (a start its conditions stopped wasn't kept, and the edit changes what starts it or what it asks)
export function sbxPast(past, hears, items, others = []) {
  const unknown = [], say = (id, why) => { if (!unknown.some((x) => x.id === id && x.why === why)) unknown.push({ id, why }); };
  const cfgOf = new Map(items.map((x) => [x.id, x.cfg])), mine = new Set(items.concat(others).map((x) => x.id));
  hears.loose.forEach((id) => say(id, 'loose'));
  if (!past) {
    items.concat(others).forEach((x) => { const h = sbxHears([x]); if (h.types.length || h.blind.size) say(x.id, 'unread'); });
    return { events: [], starts: [], unknown };
  }
  (past.left_out || []).forEach((k) => { if (hears.types.includes(k) || (k === 'automation_triggered' && hears.blind.size)) say(k, 'left'); });
  const events = [], starts = [];
  (past.events || []).forEach((e) => {
    // (what these automations fired themselves, they fire again)
    if (e.by && mine.has(e.by)) return;
    if (e.big) { say(e.type, 'big'); return; }
    events.push({ t: Math.round(e.t * 1000), type: e.type, data: e.data || {} });
  });
  const heard = past.heard || { items: [], since: {} }, lists = [...hears.blind.values()];
  heard.items.forEach((h) => {
    if (h.by && mine.has(h.by)) return;
    if (h.big) { say(h.topic || h.id, 'big'); return; }
    events.push({ t: Math.round(h.t * 1000), step: heardStep(h, lists) });
  });
  (past.starts || []).forEach((s) => {
    const list = hears.blind.get(s.id), cfg = cfgOf.get(s.id);
    if (!list || !cfg) return;
    const by = startedBy(list, s.source, new Set(sbxHears([{ id: s.id, cfg }]).types));
    if (!by) return;
    // (what set it off was heard: that is played, and starts it)
    if (heard.items.some((h) => !h.big && Math.abs(h.t - s.t) <= HEARD_NEAR && isHeard(h, list.find((x) => x.ti === by.ti)))) return;
    starts.push({ t: Math.round(s.t * 1000), id: s.id, ti: by.ti });
    const text = JSON.stringify(cfg);
    if (CARRIED.test(text)) say(s.id, 'carried');
    if (!by.sure && (/"condition": ?"trigger"/.test(text) || /trigger\.(id|idx|platform)\b/.test(text))) say(s.id, 'which');
  });
  const asks = (cfg) => canon([cfg && (cfg.triggers || cfg.trigger), cfg && (cfg.conditions || cfg.condition)]);
  // all of what could start the edited one was listened for, all of the time: for the saved one's sake, so on the same topic, webhook,
  // sentences or button (another payload asked for on the same topic is fine: every message there was heard)
  const about = (x) => canon(x.plat === 'mqtt' ? [x.t.topic] : x.plat === 'webhook' ? [x.t.webhook_id] : x.plat === 'conversation' ? toList(x.t.command) : [x.t.device_id, x.t.type, x.t.subtype, x.t.discovery_id]);
  const whole = (x) => {
    const at = heard.since[x.id] || {}, was = (sbxHears([{ id: x.id, cfg: cfgOf.get(x.id) }]).blind.get(x.id) || []).map((y) => y.plat + about(y));
    return past.from != null && (sbxHears([x]).blind.get(x.id) || []).every((y) => { const k = heardIn(y); return k && at[k] != null && at[k] <= past.from && was.includes(y.plat + about(y)); });
  };
  others.forEach((x) => { if (hears.blind.has(x.id) && !whole(x) && cfgOf.get(x.id) && asks(x.cfg) !== asks(cfgOf.get(x.id))) say(x.id, 'stopped'); });
  return { events, starts, unknown };
}
// one of them as a step
export const pastStep = (x) => (x.step ? x.step : x.id ? { op: 'run', id: x.id, conds: true, ti: x.ti } : x.type === 'tag_scanned' && x.data.tag_id != null ? Object.assign({ op: 'tag', tag: String(x.data.tag_id) }, x.data.device_id ? { device: x.data.device_id } : {}) : { op: 'event', type: x.type, data: x.data });

// whether the sandbox did by itself what this step would do again: an event it fired (a timer of its own finishing), an
// automation it started. taken: a Set, so one of its own stands for one of the record's
export const OWN_NEAR = 3000;
export function sbxOwn(eng, s, taken) {
  if (s.op !== 'event' && s.op !== 'run' && s.op !== 'mqtt') return false;
  const same = s.op === 'mqtt' ? (e) => e.kind === 'mqtt' && e.by !== 'you' && e.text === s.topic && String(e.payload) === String(s.payload) : s.op === 'run' ? (e) => e.kind === 'trigger' && e.key === s.id
    : (e) => e.kind === 'event' && e.by !== 'you' && e.text === s.type && (/^timer\./.test(s.type) ? (e.data || {}).entity_id === (s.data || {}).entity_id : canon(e.data || {}) === canon(s.data || {}));
  for (let i = eng.log.length - 1; i >= 0 && eng.log[i].t >= eng.now - OWN_NEAR; i--) {
    const e = eng.log[i];
    if (same(e) && !taken.has(e.id)) { taken.add(e.id); return true; }
  }
  return false;
}
