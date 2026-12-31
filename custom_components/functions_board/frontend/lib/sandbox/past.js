// The sandbox: what isn't a state, in a replay of recorded history (0.39.0): a button's press, a tag scanned, a notification
// answered. Home Assistant's history has only states; the recorder has the events too, and the integration reads them
// (pastevents.py). Some of what starts an automation is never an event (a message on MQTT, a webhook, a sentence said): the
// integration listens for those itself (heard.py). From before it did, there is only that the automation started, and when, so its
// start is played.
import { TPL_RE, canon, toList, trigList } from '../constants.js';
import { pairUp } from '../pairs.js';
import { sbxDevZwave } from './devices.js';
import { sbxTopic } from './feeds.js';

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
//   blind: Map(automation → [{ ti, plat, t }]) its triggers that are never an event; ask: every automation can also be started directly, whatever its triggers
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
    ask.add(id);
    const list = trigsOf(cfg).map((t0, ti) => ({ t: sbxDevZwave(t0) || t0, ti })).map(({ t, ti }) => ({ ti, plat: platOf(t), t })).filter((x) => x.t.enabled !== false && !SEEN.has(x.plat) && !(x.plat === 'device' && x.t.entity_id));
    if (list.length) blind.set(id, list);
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
// how a webhook was called isn't in what Home Assistant hands on, so it isn't kept. It was a way the automations it set off took
// then (Home Assistant's own when a trigger names none). → { method: one of those, sure: whether an edit takes all of them, or
// none: it would have been started, or not, whichever it was }
const METHODS = ['POST', 'PUT'];
const methodsOf = (t) => { const m = toList(t.allowed_methods).map((y) => String(y).toUpperCase()); return m.length ? m : METHODS; };
const takes = (items, id, who) => items.filter((x) => !who || who.includes(x.id)).flatMap((x) => trigsOf(x.cfg).filter((t) => t.enabled !== false && platOf(t) === 'webhook' && String(t.webhook_id) === id)
  .map(methodsOf));
function calledBy(h, items, others) {
  const all = takes(items, h.id, h.who), was = all.length ? all.reduce((a, b) => { const both = a.filter((m) => b.includes(m)); return both.length ? both : a; }) : METHODS;
  const sure = takes(others, h.id).every((m) => was.every((x) => m.includes(x)) || !was.some((x) => m.includes(x)));
  return { method: was.includes('POST') ? 'POST' : was[0], sure };
}
// one thing heard as a step
function heardStep(h, method) {
  if (h.k === 'mqtt') return { op: 'mqtt', topic: h.topic, payload: h.payload };
  if (h.k === 'say') return { op: 'say', text: h.text };
  return Object.assign({ op: 'webhook', id: h.id, method, data: h.data || {} }, h.query && Object.keys(h.query).length ? { query: h.query } : {});
}
// whether what was heard can be what set an automation off, by one of its triggers (x). The integration knows whose run brought it
// (h.who: from that run's own trace); a message it listened for itself is known by its topic
const HEARD_NEAR = 3000;
const KIND = { mqtt: 'mqtt', webhook: 'webhook', conversation: 'say', device: 'mqtt' };
const isHeard = (id, x, h) => !h.big && h.k === KIND[x.plat] && (h.who ? h.who.includes(id) : x.plat === 'mqtt' ? sbxTopic(String(x.t.topic), h.topic) : x.plat === 'webhook' ? String(x.t.webhook_id) === h.id : x.plat !== 'device' || x.t.domain === 'mqtt');

// past: what the integration read ({ events, starts, cut, left_out, from, heard: { items, since } }; times in seconds), or null for nothing read. items: those
// played; others: their edited versions, when two are compared → { events: [{ t, type, data } or { t, step }], starts: [{ t, id, ti }], unknown }
// unknown: [{ id, why }] what the replay can't say, and why:
//   unread (nobody could ask the recorder), left (the recorder leaves that kind out: id is the kind), loose, big,
//   carried (what the start brought with it wasn't kept), which (one of several, it isn't said which),
//   method (0.39.0b11: how a webhook was called isn't kept, and the edit takes only some of the ways it could have been),
//   opened (0.39.0b12: what: the ways of calling its webhook that the edit takes and nobody took then, so that a call that way left no trace),
//   called (0.39.0b16: a call started it, and whose run made that call isn't recorded, or that run isn't all in this replay),
//   sender (0.39.0b16: whose run fired an event isn't recorded any more: id is its type),
//   stopped (a start its conditions stopped wasn't kept, and the edit changes what starts it or what it asks)
// (0.39.0b12) from when what isn't a state is kept for the automations that listen for it, by its kind (heardIn): those of which not all
// of the period is there. from: its start (ms) → [{ id, kind: mqtt | trace, t: from when (ms), or null: nobody listens for it }]
export function sbxHeardFrom(hears, past, from) {
  const since = (past && past.heard && past.heard.since) || {}, out = [];
  hears.blind.forEach((list, id) => [...new Set(list.map(heardIn).filter(Boolean))].forEach((kind) => { const t = (since[id] || {})[kind]; if (t == null || t * 1000 > from) out.push({ id, kind, t: t == null ? null : t * 1000 }); }));
  return out;
}
export function sbxPast(past, hears, items, others = []) {
  const unknown = [], say = (id, why, what) => { if (!unknown.some((x) => x.id === id && x.why === why)) unknown.push(Object.assign({ id, why }, what ? { what } : {})); };
  const cfgOf = new Map(items.map((x) => [x.id, x.cfg])), mine = new Set(items.concat(others).map((x) => x.id));
  hears.loose.forEach((id) => say(id, 'loose'));
  if (!past) {
    items.concat(others).forEach((x) => { const h = sbxHears([x]); if (h.types.length || h.ask.length) say(x.id, 'unread'); });
    return { events: [], starts: [], unknown };
  }
  (past.left_out || []).forEach((k) => { if (hears.types.includes(k) || (k === 'automation_triggered' && hears.ask.length)) say(k, 'left'); });
  const events = [], starts = [];
  (past.events || []).forEach((e) => {
    // (what these automations fired themselves, they fire again)
    if (e.by && mine.has(e.by)) return;
    // (0.39.0b16) whose run fired it isn't recorded any more: one of these automations' own would come twice
    if (e.lost) { say(e.type, 'sender'); return; }
    if (e.big) { say(e.type, 'big'); return; }
    events.push({ t: Math.round(e.t * 1000), type: e.type, data: e.data || {} });
  });
  const heard = past.heard || { items: [], since: {} };
  heard.items.forEach((h) => {
    if (h.by && mine.has(h.by)) return;
    if (h.big) { say(h.topic || h.id, 'big'); return; }
    const by = h.k === 'webhook' ? calledBy(h, items, others) : { sure: true };
    if (!by.sure) say(h.id, 'method');
    events.push({ t: Math.round(h.t * 1000), step: heardStep(h, by.method) });
  });
  // (what each automation can't see of its own, worked out once: since 0.39.0b16 every start of every automation comes through here)
  const mineOf = new Map(), hand = [], ownOf = new Map(), hearsOf = (id, cfg) => { if (!ownOf.has(id)) ownOf.set(id, cfg ? sbxHears([{ id, cfg }]) : null); return ownOf.get(id); };
  (past.starts || []).forEach((s) => {
    const cfg = cfgOf.get(s.id), own = hearsOf(s.id, cfg), list = own && own.blind.get(s.id);
    // (0.39.0b16, an outside review) where it came from is the recorder's to say. The integration's own list of runs has no word of it
    // (websocket.py, when the recorder couldn't be read): such a start is not known to be anything, and nothing is played for it
    if (s.unattributed || s.source == null) { say(s.id, 'unread'); return; }
    // ... and one started by a call (it names nothing that set it off) is told by whose run made the call (pastevents.py: caller, who
    // began that run; via: all that had begun in it by then). It went by how near a start of the replay's own was: two presses of Run
    // within three seconds were one, and a call an edit takes out was played all the same
    if (s.source === '' && (s.caller || s.lost)) {
      //   (what that run began with was cleaned away by the recorder, or it is told to leave the scripts out: whose call it was isn't known)
      if (s.lost) { say(s.id, 'called'); return; }
      const via = s.via && s.via.length ? s.via : [s.caller], auto = String(via[0]).startsWith('automation.') && mine.has(via[0]);
      // - a run of one of these automations, through nothing but these: each version makes the call itself, or no longer does
      //   (one that began before the period isn't played, so neither is its call: not known)
      if (auto && via.every((id) => mine.has(id))) { if (s.before) say(s.id, 'called'); return; }
      // - through a script that isn't one of these, and so isn't run here: whether the automation made the call or that script did,
      //   nothing records. Played, it could be made twice; left out, not at all
      if (auto) { say(s.id, 'called'); return; }
      // - a script somebody started, or a run of something else: nothing here makes that call, so it is played, as one by hand is
    }
    // (0.39.0b16, an outside audit, E) started by hand, or by a call from somewhere: Home Assistant names nothing that set it off. No trigger of
    // its own brings that about here, whichever it has, so the start is played (its conditions aren't asked then, as there). Left out, the run
    // was missing from both versions, and what it had set was matched to another run of that automation, up to a minute before
    if (cfg && String(s.id).startsWith('automation.') && !String(s.source || '')) { hand.push(s); return; }
    const by = list && startedBy(list, s.source, new Set(own.types));
    if (!by) return;
    if (!mineOf.has(s.id)) mineOf.set(s.id, []);
    mineOf.get(s.id).push({ s, by, x: list.find((y) => y.ti === by.ti), text: JSON.stringify(cfg) });
  });
  // (what set it off was heard: that is played, and starts it. One thing heard is one start of an automation, and may be one of
  // another's too: pairs.js. A start nothing heard stands for is played as a start)
  mineOf.forEach((l, id) => { const of = pairUp(l, heard.items, HEARD_NEAR, { t: (y) => (y.s || y).t * 1000, same: (y, h) => isHeard(id, y.x, h) }); mineOf.set(id, l.filter((y) => !of.has(y))); });
  [...mineOf.values()].flat().sort((a, b) => a.s.t - b.s.t).forEach(({ s, by, text }) => {
    starts.push({ t: Math.round(s.t * 1000), id: s.id, ti: by.ti });
    if (CARRIED.test(text)) say(s.id, 'carried');
    if (!by.sure && (/"condition": ?"trigger"/.test(text) || /trigger\.(id|idx|platform)\b/.test(text))) say(s.id, 'which');
  });
  hand.forEach((s) => starts.push(Object.assign({ t: Math.round(s.t * 1000), id: s.id, ti: null, hand: true }, s.call ? { call: s.call } : {})));
  starts.sort((a, b) => a.t - b.t);
  const asks = (cfg) => canon([cfg && (cfg.triggers || cfg.trigger), cfg && (cfg.conditions || cfg.condition)]), conds = (cfg) => canon((cfg && (cfg.conditions || cfg.condition)) || null);
  // (whether its conditions were asked is the call's to say (pastevents.py: call). Where that isn't known, it matters where the edit is to them)
  others.forEach((x) => { if (hand.some((s) => s.id === x.id && !s.call) && cfgOf.get(x.id) && conds(x.cfg) !== conds(cfgOf.get(x.id))) say(x.id, 'hand'); });
  // all of what could start the edited one was listened for, all of the time: for the saved one's sake, so on the same topic, webhook,
  // sentences or button (another payload asked for on the same topic is fine: every message there was heard)
  const about = (x) => canon(x.plat === 'mqtt' ? [x.t.topic] : x.plat === 'webhook' ? [x.t.webhook_id] : x.plat === 'conversation' ? toList(x.t.command) : [x.t.device_id, x.t.type, x.t.subtype, x.t.discovery_id]);
  const whole = (x) => {
    const at = heard.since[x.id] || {}, was = (sbxHears([{ id: x.id, cfg: cfgOf.get(x.id) }]).blind.get(x.id) || []).map((y) => y.plat + about(y));
    return past.from != null && (sbxHears([x]).blind.get(x.id) || []).every((y) => { const k = heardIn(y); return k && at[k] != null && at[k] <= past.from && was.includes(y.plat + about(y)); });
  };
  // (0.39.0b12) and called in a way that somebody took then: Home Assistant turns any other away before an automation hears of it
  const opened = (x) => {
    const was = trigsOf((cfgOf.get(x.id) || {})).filter((t) => t.enabled !== false && platOf(t) === 'webhook'), far = (t) => t.local_only === false;
    return [...new Set(trigsOf(x.cfg).filter((t) => t.enabled !== false && platOf(t) === 'webhook').flatMap((t) => {
      const same = was.filter((w) => String(w.webhook_id) === String(t.webhook_id));
      return !same.length ? [] : methodsOf(t).filter((m) => !same.some((w) => methodsOf(w).includes(m))).concat(far(t) && !same.some(far) ? ['far'] : []);
    }))];
  };
  others.forEach((x) => {
    if (!hears.blind.has(x.id) || !cfgOf.get(x.id) || asks(x.cfg) === asks(cfgOf.get(x.id))) return;
    if (!whole(x)) say(x.id, 'stopped');
    const more = opened(x);
    if (more.length) say(x.id, 'opened', more);
  });
  return { events, starts, unknown };
}
// one of them as a step. (hand: a call started it, with what that call handed over; and with nothing known of that where the recorder hasn't got it)
const byHand = (x) => (x.call ? Object.assign({ conds: x.call.conds === true }, Object.keys(x.call.vars || {}).length ? { vars: x.call.vars } : {}) : { conds: false, unsaid: true });
export const pastStep = (x) => (x.step ? x.step : x.id ? Object.assign({ op: 'run', id: x.id, conds: true, ti: x.ti }, x.hand ? byHand(x) : {}) : x.type === 'tag_scanned' && x.data.tag_id != null ? Object.assign({ op: 'tag', tag: String(x.data.tag_id) }, x.data.device_id ? { device: x.data.device_id } : {}) : { op: 'event', type: x.type, data: x.data });

// whether the sandbox did by itself what this step would do again: an event it fired (a timer of its own finishing), an
// message it published. Starts are already classified by origin. A nearby trigger cannot consume one. taken: a Set, so one of its own stands for one of the record's
export const OWN_NEAR = 3000;
export function sbxOwn(eng, s, taken) {
  if (s.op !== 'event' && s.op !== 'mqtt') return false;
  const same = s.op === 'mqtt' ? (e) => e.kind === 'mqtt' && e.by !== 'you' && e.text === s.topic && String(e.payload) === String(s.payload)
    : (e) => e.kind === 'event' && e.by !== 'you' && e.text === s.type && (/^timer\./.test(s.type) ? (e.data || {}).entity_id === (s.data || {}).entity_id : canon(e.data || {}) === canon(s.data || {}));
  for (let i = eng.log.length - 1; i >= 0 && eng.log[i].t >= eng.now - OWN_NEAR; i--) {
    const e = eng.log[i];
    if (same(e) && !taken.has(e.id)) { taken.add(e.id); return true; }
  }
  return false;
}
