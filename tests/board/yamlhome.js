// A function written as Home Assistant YAML (the Diagnostics dialog's "YAML of a function", read into JSON) put into
// the fake Home Assistant under a label of its own: its helpers, automations and scripts as Home Assistant would hold
// them, and a state for every other entity they name, so the board draws it as it would in that home. For layout
// work on shapes from real homes: the YAML itself stays out of the repo (fixtures are invented).
const HELPERS = ['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule'];
const DOMS = 'automation|script|scene|input_boolean|input_number|input_text|input_select|input_datetime|input_button|counter|timer|schedule|switch|light|sensor|binary_sensor|select|number|lock|cover|media_player|tts|event|device_tracker|zone|person|climate|fan|button|notify';
const ENT = new RegExp(`\\b(?:${DOMS})\\.[a-z0-9_]+\\b`, 'g');
const clone = (x) => JSON.parse(JSON.stringify(x));

function registry(fake, eid, name, labels) {
  const [platform, oid] = eid.split('.');
  fake.entities.set(eid, { entity_id: eid, unique_id: oid, platform, name: null, original_name: name, labels: labels.slice(), categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'yh' + eid.replace(/\W/g, ''), has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: 0, modified_at: 0 });
}

// fn: the YAML as JSON; name: the label's name. Returns the label's id.
async function loadFunction(fake, fn, name) {
  const label = 'yh_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  fake.labels.push({ label_id: label, name, icon: null, color: null, description: null, created_at: 0, modified_at: 0 });
  const mine = [label];
  // the helpers, kept as Home Assistant's lists are
  const { snapshot } = require('./fake-ha');
  const lists = (fake.helperLists = fake.helperLists || clone(snapshot().helperLists || {}));
  for (const dom of HELPERS) {
    Object.entries(fn[dom] || {}).forEach(([oid, cfg]) => {
      (lists[dom] = lists[dom] || []).push(Object.assign({ id: oid }, cfg));
      const eid = dom + '.' + oid, st = { input_boolean: 'off', input_number: String(cfg.min != null ? cfg.min : 0), input_select: (cfg.options || [''])[0], schedule: 'off' }[dom] || 'unknown';
      registry(fake, eid, cfg.name, mine);
      fake.states.set(eid, state(eid, st, Object.assign({ friendly_name: cfg.name, editable: true }, cfg.unit_of_measurement ? { unit_of_measurement: cfg.unit_of_measurement } : {})));
    });
  }
  (fn.automation || []).forEach((cfg) => {
    const eid = 'automation.' + cfg.id;
    fake.autos[cfg.id] = clone(cfg);
    registry(fake, eid, cfg.alias, mine);
    fake.states.set(eid, state(eid, 'on', { friendly_name: cfg.alias, id: cfg.id, last_triggered: null, mode: cfg.mode || 'single', current: 0 }));
  });
  Object.entries(fn.script || {}).forEach(([oid, cfg]) => {
    const eid = 'script.' + oid;
    fake.scripts[oid] = clone(cfg);
    registry(fake, eid, cfg.alias, mine);
    fake.states.set(eid, state(eid, 'off', { friendly_name: cfg.alias, last_triggered: null, mode: cfg.mode || 'single', current: 0 }));
  });
  // everything else it names: there, with a plain state, and in no function
  // (what an action or service is called isn't an entity: automation.turn_off)
  const named = new Set(), walk = (v, k) => {
    if (typeof v === 'string') { if (k !== 'action' && k !== 'service') (v.match(ENT) || []).forEach((x) => named.add(x)); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([kk, x]) => walk(x, kk));
  };
  walk(fn);
  named.forEach((eid) => {
    if (fake.states.has(eid)) return;
    const dom = eid.split('.')[0];
    if (dom === 'tts' || dom === 'notify') return;
    registry(fake, eid, eid.split('.')[1], []);
    fake.states.set(eid, state(eid, { binary_sensor: 'off', switch: 'on', light: 'off', lock: 'locked', sensor: '1', number: '0', select: 'on', media_player: 'idle', automation: 'on', script: 'off' }[dom] || 'unknown', { friendly_name: eid.split('.')[1] }));
  });
  await fake.push();
  return label;
}
function state(entity_id, s, attributes) {
  const t = new Date(0).toISOString();
  return { entity_id, state: s, attributes, last_changed: t, last_reported: t, last_updated: t, context: { id: 'yh', parent_id: null, user_id: null } };
}
module.exports = { loadFunction };
