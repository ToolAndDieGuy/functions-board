import { EXACT_RE, toList } from './constants.js';
import { T } from './i18n.js';

/* ---------- builders (0.11.3): a builder writes an ordinary Home Assistant script ----------
   What the person chose (the spec) is kept in the function's layout (layout.builders, by the script's entity id)
   and the script is made from it here, the same every time. The script opens in its builder again only while it
   is still what the builder makes of its spec, its name, icon and description aside (nbSame); edited by hand past
   that, it opens in Home Assistant's editor. Its description says how it was made. Nothing of the board runs it:
   it's Home Assistant's own script, run like any other. The first builder sends a notification (notifyScript). */
export const NB_LEVELS = ['normal', 'time', 'critical'];
export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const NB_SVC_RE = /^mobile_app_[a-z0-9_]{1,200}$/;
// Home Assistant's slugify, near enough for a phone's name: how the mobile app names its notify action
export const slugify = (s) => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
// a spec as it may be kept: only what it can be (a layout is shared JSON)
export function cleanNotify(s) {
  const src = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const ent = (v, d) => (typeof v === 'string' && v.startsWith(d + '.') && EXACT_RE.test(v) ? v : null);
  const list = (v) => (Array.isArray(v) ? v : []);
  const phone = (p) => (p && NB_SVC_RE.test(String(p.svc)) ? { svc: String(p.svc), os: p.os === 'ios' ? 'ios' : 'android', name: str(p.name, 200) } : null);
  const acts = (a) => list(a).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 100);
  const q = src.quiet;
  return {
    kind: 'notify',
    title: str(src.title, 200), message: str(src.message, 4000),
    phones: list(src.phones).map(phone).filter(Boolean).slice(0, 20),
    people: list(src.people).map((p) => (p && ent(p.id, 'person') ? { id: p.id, away: !!p.away, phones: list(p.phones).map(phone).filter(Boolean).slice(0, 10) } : null)).filter(Boolean).slice(0, 20),
    speakers: [...new Set(list(src.speakers).map((x) => ent(x, 'media_player')).filter(Boolean))].slice(0, 20),
    tts: ent(src.tts, 'tts'), say: str(src.say, 4000), speakAlways: !!src.speakAlways,
    level: NB_LEVELS.includes(src.level) ? src.level : 'normal',
    tag: str(src.tag, 64).replace(/[^A-Za-z0-9_-]/g, ''),
    buttons: list(src.buttons).filter((b) => b && str(b.title, 64).trim()).slice(0, 3).map((b) => ({ title: str(b.title, 64).trim(), then: acts(b.then) })),
    wait: Math.min(1440, Math.max(1, Math.round(+src.wait) || 30)),
    timeout: acts(src.timeout), clear: src.clear !== false,
    quiet: q && HHMM_RE.test(q.from) && HHMM_RE.test(q.to) && q.from !== q.to ? { from: q.from, to: q.to } : null,
  };
}
// every phone the spec sends to, once: the ones picked themselves first, then each person's
export function notifyPhones(spec) {
  const seen = new Set(), out = [];
  spec.phones.forEach((p) => { if (!seen.has(p.svc)) { seen.add(p.svc); out.push({ p, who: null }); } });
  spec.people.forEach((x) => x.phones.forEach((p) => { if (!seen.has(p.svc)) { seen.add(p.svc); out.push({ p, who: x }); } }));
  return out;
}
// the script a notification spec makes (meta: its alias, icon and description). The phones' differences are the
// companion apps': iOS takes an interruption level (passive in quiet hours, critical with a critical sound),
// Android a priority and a channel (alarm_stream for critical; quiet hours on a channel of low importance).
// Buttons: each run gets action ids of its own (from its context), waits for one to be pressed, clears the
// notification and does what that button does, or what's done when nobody answers.
export function notifyScript(spec, meta) {
  const s = cleanNotify(spec), M = meta || {}, B = s.buttons.length > 0, crit = s.level === 'critical';
  const quietly = !!s.quiet && !crit, phones = notifyPhones(s), asks = B && phones.length > 0;
  const tag = s.tag || (asks && s.clear ? '{{ fb_id }}' : '');
  // the button ids come from the run's context, which Home Assistant gives its actions (not the script's own
  // variables, rendered before it): so they're set by the first step
  const vars = {};
  if (quietly) {
    const { from, to } = s.quiet;
    vars.fb_quiet = from > to ? `{{ now() >= today_at('${from}') or now() < today_at('${to}') }}` : `{{ today_at('${from}') <= now() < today_at('${to}') }}`;
  }
  const pdata = (os) => {
    const d = {};
    if (tag) d.tag = tag;
    if (asks) d.actions = s.buttons.map((b, i) => ({ action: `{{ fb_id }}_${i + 1}`, title: b.title }));
    if (os === 'ios') {
      const lvl = crit ? 'critical' : s.level === 'time' ? 'time-sensitive' : 'active';
      if (lvl !== 'active' || quietly) d.push = { 'interruption-level': quietly ? `{{ 'passive' if fb_quiet else '${lvl}' }}` : lvl };
      if (crit) d.push.sound = { name: 'default', critical: 1, volume: 1 };
    } else {
      if (s.level !== 'normal') { d.priority = 'high'; d.ttl = 0; }
      if (crit) d.channel = 'alarm_stream';
      if (quietly) { d.channel = "{{ 'Quiet' if fb_quiet else 'General' }}"; d.importance = "{{ 'low' if fb_quiet else 'default' }}"; }
    }
    return d;
  };
  const send = (p) => {
    const d = pdata(p.os);
    return { action: 'notify.' + p.svc, data: Object.assign(s.title ? { title: s.title } : {}, { message: s.message }, Object.keys(d).length ? { data: d } : {}) };
  };
  const seq = asks ? [{ variables: { fb_id: "{{ 'fb_' ~ context.id }}" } }] : [];
  phones.filter((x) => !x.who || !x.who.away).forEach((x) => seq.push(send(x.p)));
  s.people.filter((x) => x.away).forEach((x) => {
    const mine = phones.filter((y) => y.who === x).map((y) => send(y.p));
    if (mine.length) seq.push({ if: [{ condition: 'not', conditions: [{ condition: 'state', entity_id: x.id, state: 'home' }] }], then: mine });
  });
  if (s.tts && s.speakers.length) {
    const say = { action: 'tts.speak', target: { entity_id: s.tts }, data: { media_player_entity_id: s.speakers.length === 1 ? s.speakers[0] : s.speakers, message: s.say || s.message } };
    const conds = [];
    if (!s.speakAlways) conds.push({ condition: 'numeric_state', entity_id: 'zone.home', above: 0 });
    if (quietly) conds.push({ condition: 'template', value_template: '{{ not fb_quiet }}' });
    seq.push(conds.length ? { if: conds, then: [say] } : say);
  }
  if (asks) {
    seq.push({
      wait_for_trigger: s.buttons.map((b, i) => ({ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: `{{ fb_id }}_${i + 1}` }, id: 'b' + (i + 1) })),
      timeout: { minutes: s.wait }, continue_on_timeout: true,
    });
    if (s.clear) phones.forEach((x) => seq.push({ action: 'notify.' + x.p.svc, data: { message: 'clear_notification', data: { tag } } }));
    const ch = { choose: s.buttons.map((b, i) => ({ conditions: [{ condition: 'template', value_template: `{{ wait.trigger is not none and wait.trigger.id == 'b${i + 1}' }}` }], sequence: b.then })) };
    if (s.timeout.length) ch.default = s.timeout;
    seq.push(ch);
  }
  const desc = String(M.description || '').trim();
  return Object.assign({ alias: String(M.alias || ''), description: desc ? desc + '\n\n' + T('nb_mark') : T('nb_mark'), icon: M.icon || 'mdi:bell-ring-outline', mode: 'parallel', max: 10 },
    Object.keys(vars).length ? { variables: vars } : {}, { sequence: seq });
}
// a config the same as another, the script's own name, icon and description aside (Home Assistant keeps what it's
// given, but not always in the same order)
export const canonJSON = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().filter((y) => x[y] !== undefined && x[y] !== null).map((y) => [y, x[y]])) : x));
export function nbSame(cfg, spec) {
  const strip = (c) => Object.fromEntries(Object.entries(c || {}).filter(([k]) => !['alias', 'icon', 'description', 'id'].includes(k)));
  return !!cfg && canonJSON(strip(cfg)) === canonJSON(strip(notifyScript(spec, {})));
}
// the description the person wrote, without the line saying how it was made
export const nbDesc = (d) => String(d || '').replace(T('nb_mark'), '').trim();
// who and what a notification can go to (info: the states, the entity and device registries, the notify actions):
// the mobile app's phones (iOS when Apple made it), people with the phones they carry, speakers and the TTS engines
export function notifyTargets(info) {
  const st = info.states || {}, svcs = new Set(Object.keys(info.services || {}).filter((k) => NB_SVC_RE.test(k)));
  const ents = info.entities || [], devs = info.devices || [];
  const phones = [], bySvc = new Map(), byDev = new Map();
  const mobDevs = devs.filter((d) => (d.identifiers || []).some((i) => i && i[0] === 'mobile_app'));
  const addPhone = (d, svc) => {
    const p = { svc, os: /apple/i.test(d.manufacturer || '') ? 'ios' : 'android', name: d.name_by_user || d.name || svc };
    phones.push(p); bySvc.set(svc, p); byDev.set(d.id, p);
  };
  mobDevs.forEach((d) => {
    const cands = [d.name, d.name_by_user].filter(Boolean).map((n) => 'mobile_app_' + slugify(n));
    const svc = svcs.size ? cands.find((c) => svcs.has(c)) : cands[0];
    if (!svc || bySvc.has(svc)) return;
    addPhone(d, svc);
  });
  // match remaining mobile_app_* services against unmatched mobile_app devices via their entity slugs (renamed phones)
  const unmatched = mobDevs.filter((d) => !byDev.has(d.id));
  if (unmatched.length) {
    const entByDev = new Map();
    ents.forEach((e) => { if (e.device_id) (entByDev.get(e.device_id) || entByDev.set(e.device_id, []).get(e.device_id)).push(e.entity_id); });
    svcs.forEach((svc) => {
      if (bySvc.has(svc)) return;
      const slug = svc.slice(11);
      const d = unmatched.find((x) => !byDev.has(x.id) && (entByDev.get(x.id) || []).some((id) => {
        const obj = id.split('.')[1] || '';
        return obj === slug || obj.startsWith(slug + '_');
      }));
      if (d) addPhone(d, svc);
    });
  }
  // a notify action of the mobile app without a device of its own (renamed in the app): still a phone
  svcs.forEach((svc) => { if (!bySvc.has(svc)) { const p = { svc, os: 'android', name: svc.slice(11).replace(/_/g, ' ') }; phones.push(p); bySvc.set(svc, p); } });
  const devOf = new Map(ents.map((e) => [e.entity_id, e.device_id]));
  const named = (id) => ((st[id] && st[id].attributes && st[id].attributes.friendly_name) || id);
  const people = Object.keys(st).filter((k) => k.startsWith('person.')).map((id) => ({
    id, name: named(id), phones: toList(st[id].attributes && st[id].attributes.device_trackers).map((t) => byDev.get(devOf.get(t))).filter(Boolean),
  }));
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  return {
    phones: phones.sort(byName), people: people.sort(byName),
    speakers: Object.keys(st).filter((k) => k.startsWith('media_player.')).map((id) => ({ id, name: named(id) })).sort(byName),
    tts: Object.keys(st).filter((k) => k.startsWith('tts.')).map((id) => ({ id, name: named(id) })).sort(byName),
  };
}

/* ---------- Automation Recipes (0.15.0): standard Home Assistant automations (#11 Left-open alert, #12 Motion light) ---------- */
export const AUTO_RECIPE_KINDS = new Set(['auto_left_open', 'auto_motion_light']);

export function cleanLeftOpen(s) {
  const src = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const ent = (v) => (typeof v === 'string' && EXACT_RE.test(v) ? v : '');
  const acts = (a) => (Array.isArray(a) ? a : []).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 50);
  return {
    entity: ent(src.entity),
    state: str(src.state || 'open', 64).trim() || 'open',
    minutes: Math.min(1440, Math.max(1, Math.round(+src.minutes) || 10)),
    repeat: Math.min(1440, Math.max(0, Math.round(+src.repeat) || 0)),
    conditionEntity: ent(src.conditionEntity),
    conditionState: str(src.conditionState || 'on', 64).trim() || 'on',
    then: acts(src.then),
    cleared: acts(src.cleared),
  };
}

// the states a left-open alert can watch an entity for, as [state, words]: the first is what "left" means for its
// kind (0.16.2: it was a free text field that started as "open", even for a lock or a light)
const OPENINGS = new Set(['door', 'window', 'garage_door', 'opening']);
export function leftOpenStates(id, st) {
  const dom = String(id || '').split('.')[0], dc = st && st.attributes && st.attributes.device_class;
  if (dom === 'cover') return [['open', T('ar_st_open')], ['closed', T('ar_st_closed')]];
  if (dom === 'lock') return [['unlocked', T('ar_st_unlocked')], ['open', T('ar_st_open')], ['locked', T('ar_st_locked')]];
  if (dom === 'binary_sensor' && OPENINGS.has(dc)) return [['on', T('ar_st_open')], ['off', T('ar_st_closed')]];
  return [['on', T('ar_st_on')], ['off', T('ar_st_off')]];
}

// the left-open alert (0.16.2): after the first alert it waits for the entity to leave the state, at most the repeat time,
// then alerts again while it's still there, and runs "when it's closed" as soon as it leaves. The wait sits behind a check
// that it's still in the state: Home Assistant runs the two back to back, so a change can't slip between them, and one
// made while the alert's own actions ran is seen (0.15's wait came after the repeat loop, when the entity had already
// left, so "when it's closed" never ran with a repeat). No templates, so tests/diff can hold it to Home Assistant.
export function leftOpenAutomation(spec, meta) {
  const s = cleanLeftOpen(spec), M = meta || {};
  const triggers = [{ trigger: 'state', entity_id: s.entity, to: s.state, for: { minutes: s.minutes } }];
  const conditions = s.conditionEntity ? [{ condition: 'state', entity_id: s.conditionEntity, state: s.conditionState }] : [];
  const still = { condition: 'state', entity_id: s.entity, state: s.state };
  const waitLeave = (minutes) => ({
    if: [still],
    then: [Object.assign({ wait_for_trigger: [{ trigger: 'state', entity_id: s.entity, from: s.state }] },
      minutes ? { timeout: { minutes }, continue_on_timeout: true } : {})],
  });
  const actions = [];
  if (s.repeat > 0) actions.push({ repeat: { while: [still], sequence: s.then.concat([waitLeave(s.repeat)]) } });
  else {
    actions.push(...s.then);
    if (s.cleared.length) actions.push(waitLeave(0));
  }
  actions.push(...s.cleared);
  const desc = String(M.description || '').trim();
  return {
    alias: String(M.alias || ''),
    description: desc ? desc + '\n\n' + T('rcp_auto_mark') : T('rcp_auto_mark'),
    mode: 'restart',
    triggers,
    conditions,
    actions,
  };
}

export function cleanMotionLight(s) {
  const src = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const ent = (v) => (typeof v === 'string' && EXACT_RE.test(v) ? v : '');
  const list = (v, re) => [...new Set(toList(v).map(String).filter((x) => EXACT_RE.test(x) && (!re || re.test(x))))].slice(0, 20);
  return {
    sensors: list(src.sensors),
    lights: list(src.lights, /^(light|switch)\./),
    timeout: Math.min(240, Math.max(1, Math.round(+src.timeout) || 5)),
    onlyDark: !!src.onlyDark,
    luxEntity: ent(src.luxEntity),
    luxBelow: Math.min(100000, Math.max(0, src.luxBelow !== '' && src.luxBelow != null && Number.isFinite(+src.luxBelow) ? Math.round(+src.luxBelow) : 50)),
    brightness: Math.min(100, Math.max(0, Math.round(+src.brightness) || 0)),
    overrideEntity: ent(src.overrideEntity),
  };
}

// The motion light turns off only what it turned on (0.16.2). A light that was already on when someone came in, or
// that a person turned on by hand while it waited (off and on again: its last change is later than the run's own),
// is theirs and stays on. One run at a time: motion while it waits only makes the wait start over.
// Each light keeps its own action (not a templated list), so the board still sees what the automation turns on and off.
const ML_GRACE = 30; // seconds after its own turn_on that a light's change still counts as the run's (a slow light)
export function motionLightAutomation(spec, meta) {
  const s = cleanMotionLight(spec), M = meta || {};
  const sens = s.sensors.length === 1 ? s.sensors[0] : s.sensors;
  const q = (e) => `'${e}'`;
  const conditions = [];
  if (s.overrideEntity) conditions.push({ condition: 'state', entity_id: s.overrideEntity, state: 'off' });
  if (s.onlyDark) conditions.push({ condition: 'sun', after: 'sunset', before: 'sunrise' });
  if (s.luxEntity) conditions.push({ condition: 'numeric_state', entity_id: s.luxEntity, below: s.luxBelow });
  const onAct = (e) => (e.startsWith('light.')
    ? Object.assign({ action: 'light.turn_on', target: { entity_id: e } }, s.brightness > 0 ? { data: { brightness_pct: s.brightness } } : {})
    : { action: 'homeassistant.turn_on', target: { entity_id: e } });
  const offAct = (e) => ({ action: e.startsWith('light.') ? 'light.turn_off' : 'homeassistant.turn_off', target: { entity_id: e } });
  const tpl = (t) => ({ condition: 'template', value_template: `{{ ${t} }}` });
  const actions = [
    // the lights that are off now: the ones this run turns on, and the only ones it may turn off
    { variables: { fb_mine: `{{ [] ${s.lights.map((e) => `+ ([${q(e)}] if is_state(${q(e)}, 'off') else [])`).join(' ')} }}` } },
    tpl('fb_mine | count > 0'),
    ...s.lights.map((e) => ({ if: [tpl(`${q(e)} in fb_mine`)], then: [onAct(e)] })),
    { variables: { fb_at: `{{ as_timestamp(now()) + ${ML_GRACE} }}` } },
    // until every sensor is clear, then no motion for the time; motion again starts the wait over
    { repeat: { sequence: [
      { wait_template: `{{ not (${s.sensors.map((e) => `is_state(${q(e)}, 'on')`).join(' or ')}) }}` },
      { wait_for_trigger: [{ trigger: 'state', entity_id: sens, to: 'on' }], timeout: { minutes: s.timeout } },
    ], until: [tpl('wait.trigger is none')] } },
  ];
  if (s.overrideEntity) actions.push({ condition: 'state', entity_id: s.overrideEntity, state: 'off' });
  actions.push(...s.lights.map((e) => ({
    if: [tpl(`${q(e)} in fb_mine and is_state(${q(e)}, 'on') and as_timestamp(states[${q(e)}].last_changed) <= fb_at`)],
    then: [offAct(e)],
  })));
  const desc = String(M.description || '').trim();
  return {
    alias: String(M.alias || ''),
    description: desc ? desc + '\n\n' + T('rcp_auto_mark') : T('rcp_auto_mark'),
    mode: 'single',
    max_exceeded: 'silent',
    triggers: [{ trigger: 'state', entity_id: sens, to: 'on' }],
    conditions,
    actions,
  };
}

// what 0.15 to 0.16.1 made (one run, restarted by motion; off on a "clear for the time" trigger), kept only to recognise it
function motionLightOld(spec, sensorsOff) {
  const s = cleanMotionLight(spec);
  const sens = s.sensors.length === 1 ? s.sensors[0] : s.sensors;
  const conditions = [];
  if (s.overrideEntity) conditions.push({ condition: 'state', entity_id: s.overrideEntity, state: 'off' });
  const onConds = [{ condition: 'trigger', id: 'motion' }];
  if (s.onlyDark) onConds.push({ condition: 'sun', after: 'sunset', before: 'sunrise' });
  if (s.luxEntity) onConds.push({ condition: 'numeric_state', entity_id: s.luxEntity, below: s.luxBelow });
  const target = { entity_id: s.lights.length === 1 ? s.lights[0] : s.lights };
  const allLights = s.lights.every((x) => x.startsWith('light.'));
  const onAct = allLights
    ? Object.assign({ action: 'light.turn_on', target }, s.brightness > 0 ? { data: { brightness_pct: s.brightness } } : {})
    : { action: 'homeassistant.turn_on', target };
  const offAct = allLights ? { action: 'light.turn_off', target } : { action: 'homeassistant.turn_off', target };
  const clear = [{ condition: 'trigger', id: 'clear' }].concat(sensorsOff ? [{ condition: 'state', entity_id: sens, state: 'off' }] : []);
  return {
    mode: 'restart',
    triggers: [
      { trigger: 'state', entity_id: sens, to: 'on', id: 'motion' },
      { trigger: 'state', entity_id: sens, to: 'off', for: { minutes: s.timeout }, id: 'clear' },
    ],
    conditions,
    actions: [{ choose: [{ conditions: onConds, sequence: [onAct] }, { conditions: clear, sequence: [offAct] }] }],
  };
}

export function cleanAutoRecipe(kind, spec) {
  if (kind === 'auto_left_open') return cleanLeftOpen(spec);
  if (kind === 'auto_motion_light') return cleanMotionLight(spec);
  return null;
}

export function generateAutoRecipe(kind, spec, meta) {
  if (kind === 'auto_left_open') return leftOpenAutomation(spec, meta);
  if (kind === 'auto_motion_light') return motionLightAutomation(spec, meta);
  return null;
}

const autoStrip = (c) => Object.fromEntries(Object.entries(c || {}).filter(([k]) => !['alias', 'icon', 'description', 'id'].includes(k)));
export function autoSame(cfg, kind, spec) {
  const gen = generateAutoRecipe(kind, spec, {});
  if (!cfg || !gen) return false;
  return canonJSON(autoStrip(cfg)) === canonJSON(autoStrip(gen));
}

// what 0.15's recipes made (0.16.2): an automation saved then is still the recipe's, so Edit reopens it in the recipe,
// and saving it again writes the fixed version. Kept only to recognise them.
export function autoSameV015(cfg, kind, spec) {
  if (!cfg) return false;
  let gen = null;
  if (kind === 'auto_left_open') {
    const s = cleanLeftOpen(spec);
    const actions = s.repeat > 0
      ? [{ repeat: { while: [{ condition: 'state', entity_id: s.entity, state: s.state }], sequence: s.then.concat([{ delay: { minutes: s.repeat } }]) } }]
      : s.then.slice();
    if (s.cleared.length) actions.push({ wait_for_trigger: [{ trigger: 'state', entity_id: s.entity, from: s.state }] }, ...s.cleared);
    gen = Object.assign({}, leftOpenAutomation(spec, {}), { actions });
  } else if (kind === 'auto_motion_light') {
    // 0.15 to 0.16.1, 0.16.2's first fix, and 0.16.2–0.19.x mixed light/switch recipes (which used homeassistant.turn_on for all targets)
    const c = canonJSON(autoStrip(cfg));
    if ([false, true].some((off) => c === canonJSON(motionLightOld(spec, off)))) return true;
    const s = cleanMotionLight(spec);
    if (!s.lights.every((x) => x.startsWith('light.')) && s.lights.some((x) => x.startsWith('light.'))) {
      const legacy = motionLightAutomation(spec, {});
      legacy.actions = legacy.actions.map((a) => {
        if (!a || !Array.isArray(a.then) || !a.then[0]) return a;
        const act = a.then[0];
        if (act.action === 'light.turn_on') return Object.assign({}, a, { then: [{ action: 'homeassistant.turn_on', target: act.target }] });
        if (act.action === 'light.turn_off') return Object.assign({}, a, { then: [{ action: 'homeassistant.turn_off', target: act.target }] });
        return a;
      });
      if (c === canonJSON(autoStrip(legacy))) return true;
    }
    return false;
  }
  return !!gen && canonJSON(autoStrip(cfg)) === canonJSON(autoStrip(gen));
}

// (0.16.0 and 0.16.1 wrote this mark: what they made reads back without it too)
const OLD_AUTO_MARKS = ['Made with Functions Board Recipes. Reopens in the recipe while unchanged.'];
export const autoDesc = (d) => OLD_AUTO_MARKS.concat([T('rcp_auto_mark')]).reduce((s, m) => s.replace(m, ''), String(d || '')).trim();
