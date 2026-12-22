// The Tune panel's config editing (0.24.0, lib/tune.js): what's worth tuning in a stored config, and the edit made in
// place. Lossless is the rule: with nothing edited a config comes back exactly as it was read, and an edit changes the
// one path it's for. Held to every automation in the differential test's corpus, the random homes, the garage and
// the recipes, and to the shapes Home Assistant accepts (singular keys, one step without a list, shorthand conditions).
const fs = require('fs');
const path = require('path');
const lib = require('./lib/board-lib');
const { tuneSteps, tuneGet, tuneSet, tunePut, tuneEdits, tuneToggle, tuneBpFields, durSecs, durLike, durParts, isTpl, canon, leftOpenAutomation, motionLightAutomation } = lib;
const { check } = require('./lib/check');

const corpus = require('./diff/corpus.js');
const { make } = require('./diff/random.js');
const garage = JSON.parse(fs.readFileSync(path.join(__dirname, 'board', 'garage.json'), 'utf8'));

// ---- paths, copy on write
{
  const a = { x: { y: [1, { z: 2 }] }, k: { untouched: true } };
  const b = tuneSet(a, ['x', 'y', 1, 'z'], 3);
  check('tuneSet: only the path is copied; the rest is the same object', b.k === a.k && b.x !== a.x && a.x.y[1].z === 2 && b.x.y[1].z === 3 && b.x.y[0] === 1, b);
  const c = tuneSet(a, ['k', 'untouched'], undefined);
  check('... undefined takes the key away', !('untouched' in c.k) && 'untouched' in a.k, c);
  check('tuneGet: a path that isn\'t there is undefined', tuneGet(a, ['x', 'q', 0]) === undefined && tuneGet(a, ['x', 'y', 1, 'z']) === 2, null);
  const base = { for: '00:05:00' };
  const d = tunePut(tunePut(base, base, ['for'], '00:10:00'), base, ['for'], '00:05:00');
  check('tunePut: set back to what it was, it\'s base\'s own value again', d.for === base.for && !tuneEdits(base, d).length, d);
  const mb = { delay: { minutes: 5, seconds: 0 } }, back = tunePut(tunePut(mb, mb, ['delay'], { minutes: 6, seconds: 0 }), mb, ['delay'], { seconds: 0, minutes: 5 });
  check('... a mapping set back (in another key order) is base\'s own, its keys in their order', back.delay === mb.delay && JSON.stringify(back) === JSON.stringify(mb), back);
  const e = tunePut({ alias: 'x' }, { alias: 'x' }, ['mode'], 'single', 'single');
  check('... a default where base had no key takes none (mode single)', !('mode' in e), e);
  check('tuneEdits: the paths that differ', JSON.stringify(tuneEdits({ a: 1, b: [1, 2], c: { d: 1 } }, { a: 1, b: [1, 3], c: { d: 1, e: 2 } })) === JSON.stringify([['b', 1], ['c', 'e']]), null);
}

// ---- durations: read, and written the way they were
{
  check('durSecs: the forms Home Assistant takes', durSecs(90) === 90 && durSecs('00:05:00') === 300 && durSecs('1:30') === 5400 && durSecs('45') === 45 && durSecs({ minutes: 2, seconds: 5 }) === 125 && durSecs({ milliseconds: 500 }) === 0.5, null);
  check('... a template, or a template inside a mapping, isn\'t a duration to tune', durSecs('{{ states("input_number.x") | int }}') === null && durSecs({ minutes: '{{ x }}' }) === null && durSecs({ fortnights: 1 }) === null && durSecs(-5) === null, null);
  check('durLike: a number stays a number', durLike(600, 300) === 600, null);
  check('... "HH:MM:SS" stays that form', durLike(600, '00:05:00') === '00:10:00' && durLike(3725, '0:01:00') === '01:02:05', durLike(3725, '0:01:00'));
  check('... "HH:MM" stays hours and minutes, and gets seconds only when it needs them', durLike(5400, '1:00') === '01:30' && durLike(5405, '1:00') === '01:30:05', null);
  check('... a mapping keeps its keys, in its order', JSON.stringify(durLike(600, { minutes: 5 })) === '{"minutes":10}' && JSON.stringify(durLike(3600, { seconds: 0, hours: 0 })) === '{"seconds":0,"hours":1}', null);
  check('... and adds a smaller key only when the value needs it', JSON.stringify(durLike(330, { minutes: 5 })) === '{"minutes":5,"seconds":30}', durLike(330, { minutes: 5 }));
  check('... a numeric string stays a string', durLike(30, '15') === '30', null);
  check('durParts: hours (days folded in), minutes, seconds', JSON.stringify(durParts(90061)) === '{"h":25,"m":1,"s":1}', null);
}

// ---- the corpus: nothing edited is lossless; an edit changes only its path
const cfgs = [];
corpus.forEach((s) => Object.entries(s.automations || {}).forEach(([n, c]) => cfgs.push(['diff ' + s.name + ' / ' + n, c, 'automation'])));
make(60, 2024).forEach((h) => Object.entries(h.automations || {}).forEach(([n, c]) => cfgs.push([h.name + ' / ' + n, c, 'automation'])));
Object.values(garage.autos).forEach((c) => cfgs.push(['garage ' + c.alias, c, 'automation']));
Object.entries(garage.scripts).forEach(([k, c]) => cfgs.push(['garage script ' + k, c, 'script']));
try { cfgs.push(['recipe left open', leftOpenAutomation({ door: 'cover.garage_door', minutes: 10, notify: 'notify.notify' }), 'automation']); } catch (e) { /* the recipe's arguments changed: its own test says so */ }
try { cfgs.push(['recipe motion light', motionLightAutomation({ motion: 'binary_sensor.m', light: 'light.l', minutes: 2 }), 'automation']); } catch (e) { /* as above */ }
{
  let fields = 0, rows = 0, tpls = 0;
  const bad = [];
  for (const [name, cfg, dom] of cfgs) {
    let st;
    try { st = tuneSteps(cfg, dom); } catch (e) { bad.push(name + ': threw ' + e.message); continue; }
    const all = st.settings.slice();
    st.groups.forEach((g) => g.rows.forEach((r) => { if (r.head) return; rows++; all.push(...r.fields); tpls += r.tpls.length; }));
    for (const f of all) {
      fields++;
      if (canon(tuneGet(cfg, f.path)) !== canon(f.value) && f.dflt === undefined) bad.push(name + ': ' + JSON.stringify(f.path) + ' isn\'t the value read');
      const same = tunePut(cfg, cfg, f.path, f.value, f.dflt);
      if (JSON.stringify(same) !== JSON.stringify(cfg)) bad.push(name + ': ' + JSON.stringify(f.path) + ' set to itself changed the config (even its key order)');
      const v = f.kind === 'duration' ? durLike(durSecs(f.value) + 60, f.value) : f.kind === 'number' ? f.value + 1 : f.kind === 'mode' ? (f.value === 'restart' ? 'queued' : 'restart') : String(f.value) + 'x';
      const ed = tuneEdits(cfg, tunePut(cfg, cfg, f.path, v, f.dflt));
      // (a duration written as a mapping changes inside it)
      if (!ed.length || !ed.every((p) => JSON.stringify(p.slice(0, f.path.length)) === JSON.stringify(f.path))) bad.push(name + ': editing ' + JSON.stringify(f.path) + ' changed ' + JSON.stringify(ed));
    }
    st.groups.forEach((g) => g.rows.forEach((r) => {
      if (r.head || !r.toggle) return;
      // switched the other way, then back (one that's off already is switched on first)
      const flip = tuneToggle(cfg, cfg, r.path, !r.on), ed = tuneEdits(cfg, flip);
      if (ed.length !== 1 || JSON.stringify(ed[0]) !== JSON.stringify(r.path.concat('enabled'))) bad.push(name + ': switching ' + JSON.stringify(r.path) + ' changed ' + JSON.stringify(ed));
      if (JSON.stringify(tuneToggle(flip, cfg, r.path, r.on)) !== JSON.stringify(cfg)) bad.push(name + ': switched back, ' + JSON.stringify(r.path) + ' isn\'t as it was');
    }));
  }
  check(`tune: every config in the corpus (${cfgs.length}) is read, set to itself unchanged, and an edit changes only its path`, !bad.length, bad.slice(0, 8));
  check(`... and the corpus gives it plenty to tune (${rows} steps, ${fields} values, ${tpls} templates)`, cfgs.length > 150 && fields > 300 && rows > 400, { rows, fields });
}

// ---- the shapes Home Assistant takes
{
  const cfg = {
    alias: 'Hall', mode: 'queued', max: 4,
    trigger: { platform: 'state', entity_id: 'binary_sensor.door', to: 'on', for: { minutes: 2 } },
    condition: [{ and: [{ condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' }, '{{ is_state("input_boolean.x", "on") }}'] }],
    action: [
      { delay: '{{ states("input_number.d") | int }}' },
      { if: [{ condition: 'numeric_state', entity_id: 'sensor.lux', below: 20 }], then: [{ action: 'light.turn_on', target: { entity_id: 'light.hall' }, data: { brightness_pct: 60, transition: '{{ 2 }}' } }], else: [{ stop: 'bright' }] },
      { choose: [{ conditions: [{ condition: 'time', after: '22:00:00' }], sequence: [{ delay: 30 }] }], default: [{ wait_for_trigger: { trigger: 'state', entity_id: 'binary_sensor.door', to: 'off', for: '00:00:10' }, timeout: '00:05:00' }] },
      { repeat: { count: 3, sequence: [{ action: 'light.toggle', target: { entity_id: 'light.hall' } }] } },
      { parallel: [{ sequence: [{ delay: { seconds: 1 } }] }, { action: 'notify.notify', data: { message: 'x' } }] },
      { some_future_step: { with: 'keys it has never seen' }, enabled: false },
    ],
  };
  const st = tuneSteps(cfg, 'automation');
  const keys = st.groups.map((g) => g.key).join();
  check('tuneSteps: the older singular keys are read where they are', keys === 'trigger,condition,action', keys);
  const [t, c, a] = st.groups.map((g) => g.rows);
  check('... one trigger written without a list', t.length === 1 && JSON.stringify(t[0].path) === '["trigger"]' && t[0].fields.some((f) => f.key === 'for' && JSON.stringify(f.path) === '["trigger","for"]') && t[0].fields.some((f) => f.key === 'to'), t[0]);
  check('... shorthand and: its conditions under it, a template condition said as one', c.length === 3 && c[1].depth === 1 && c[2].tpls.length === 1 && c[2].toggle === false, c.map((r) => r.path));
  const flat = a.filter((r) => !r.head), heads = a.filter((r) => r.head).map((r) => r.head).join();
  check('... a delay that\'s a template is shown, not tuned', flat[0].fields.length === 0 && flat[0].tpls.length === 1 && flat[0].tpls[0].key === 'delay', flat[0]);
  check('... if / then / else, choose and its default, repeat, parallel are walked', heads === 'if,then,else,option,default,repeat,parallel', heads);
  const all = flat.flatMap((r) => r.fields.map((f) => f.key));
  check('... the values found inside them', ['below', 'brightness_pct', 'after', 'delay', 'timeout', 'for', 'count'].every((k) => all.includes(k)), all);
  check('... a template in a service\'s data isn\'t tuned', !all.includes('transition') && flat.some((r) => r.tpls.some((x) => x.key === 'transition')), null);
  const fut = flat[flat.length - 1];
  check('... a step it doesn\'t know still shows, switched as it is, with nothing to tune', fut.toggle && fut.on === false && !fut.fields.length, fut);
  const set = st.settings.map((f) => f.key).join();
  check('... settings: alias, description, mode and max', set === 'alias,description,mode,max', set);
  const on = tuneToggle(cfg, cfg, fut.path, true);
  check('tuneToggle: a step that was off, switched on, loses enabled: false (its other keys untouched)', !('enabled' in tuneGet(on, fut.path)) && tuneGet(on, fut.path).some_future_step === cfg.action[5].some_future_step, tuneGet(on, fut.path));
  const s = tuneSteps({ alias: 'S', sequence: [{ delay: 5 }] }, 'script');
  check('... a script\'s sequence is its actions', s.groups.length === 1 && s.groups[0].key === 'sequence' && s.groups[0].rows[0].fields[0].key === 'delay', s.groups);
  check('... a list, or none, as a state isn\'t tuned', !tuneSteps({ triggers: [{ trigger: 'state', entity_id: 'x', to: ['on', 'off'], from: null }] }, 'automation').groups[0].rows[0].fields.length, null);
  // (0.32.0) a date/time helper there is a setting: its control is the helper's own value; a sensor's time isn't tuned
  const atf = tuneSteps({ triggers: [{ trigger: 'time', at: 'input_datetime.wake' }] }, 'automation').groups[0].rows[0].fields;
  check('... a time that\'s an input_datetime is a setting (the helper\'s value), a sensor\'s isn\'t a time to tune', atf.length === 1 && atf[0].kind === 'setting' && atf[0].set.eid === 'input_datetime.wake'
    && !tuneSteps({ triggers: [{ trigger: 'time', at: 'sensor.alarm_time' }] }, 'automation').groups[0].rows[0].fields.length, atf);
  check('isTpl', isTpl('{{ x }}') && isTpl('{% if %}') && !isTpl('on'), null);
}

// ---- a blueprint automation: its inputs, with the blueprint's selectors
{
  const cfg = garage.autos['4001'];
  const meta = { name: 'Motion-activated Light', input: {
    motion_entity: { name: 'Motion Sensor', selector: { entity: { filter: [{ domain: 'binary_sensor' }] } } },
    timing: { name: 'Timing', input: { no_motion_wait: { name: 'Wait time', default: 120, selector: { number: { min: 0, max: 3600, unit_of_measurement: 'seconds' } } } } },
    light_target: { name: 'Light', selector: { target: { entity: [{ domain: 'light' }] } } },
    brightness: { name: 'Brightness', default: 100, selector: { number: { min: 1, max: 100 } } },
  } };
  const st = tuneSteps(cfg, 'automation');
  check('tuneSteps: a blueprint automation is its inputs and its name, not steps', st.bp && !st.groups.length && st.settings.map((f) => f.key).join() === 'alias,description', st);
  const f = tuneBpFields(cfg, meta);
  check('tuneBpFields: every input, those in a section too', f.map((x) => x.key).join() === 'motion_entity,no_motion_wait,light_target,brightness', f.map((x) => x.key));
  const w = f.find((x) => x.key === 'no_motion_wait'), b = f.find((x) => x.key === 'brightness');
  check('... the value it has, else the blueprint\'s default', w.value === 120 && b.value === 100 && b.dflt === 100 && JSON.stringify(w.path) === '["use_blueprint","input","no_motion_wait"]', { w, b });
  const ed = tuneEdits(cfg, tunePut(cfg, cfg, w.path, 300, w.dflt));
  check('... an input edited changes only it', ed.length === 1 && ed[0].join() === 'use_blueprint,input,no_motion_wait', ed);
  check('... one left at its default takes no key', !tuneEdits(cfg, tunePut(cfg, cfg, b.path, 100, b.dflt)).length, null);
  const gone = tuneBpFields({ use_blueprint: { path: 'x', input: { old_input: 1 } } }, { input: {} });
  check('... an input the blueprint no longer names still shows', gone.length === 1 && gone[0].key === 'old_input' && gone[0].selector === null, gone);
}

// ---- pins (0.24.0): a value's identity, by what its step is
{
  const { tuneFields, stepIdent, tuneHelperFields, helperAttrs, pinIndex } = lib;
  const sigOf = (cfg, re) => tuneFields(tuneSteps(cfg, 'automation')).find((f) => re.test(JSON.stringify(f.path)));
  const base = { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', for: '00:05:00' }], actions: [{ delay: 30 }, { action: 'light.turn_on', target: { entity_id: 'light.hall' }, data: { brightness_pct: 40 } }] };
  const f1 = sigOf(base, /"triggers",0,"for"/), b1 = sigOf(base, /brightness_pct/);
  const moved = { triggers: [{ trigger: 'time', at: '07:00:00' }, Object.assign({}, base.triggers[0], { to: 'off', for: '00:09:00' })], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.porch' } }, ...base.actions] };
  check('pins: a value keeps its identity when steps are added before it and its own or a sibling value changes', sigOf(moved, /"triggers",1,"for"/).sig === f1.sig && sigOf(moved, /brightness_pct/).sig === b1.sig, { f1: f1.sig, b1: b1.sig });
  check('... and its identity names its step by what it is, not where', /binary_sensor\.door/.test(f1.sig) && !/\d>|00:05/.test(f1.sig), f1.sig);
  const twin = { triggers: [{ trigger: 'state', entity_id: 'x', for: 5 }, { trigger: 'state', entity_id: 'x', for: 9 }] };
  check('... two steps alike (no id or alias) can\'t be pinned: a pin would land on either', tuneFields(tuneSteps(twin, 'automation')).filter((f) => f.key === 'for').every((f) => f.sig === null), null);
  const named = { triggers: [{ trigger: 'state', entity_id: 'x', for: 5, id: 'door' }, { trigger: 'state', entity_id: 'x', for: 9 }] };
  check('... a trigger id or a step alias tells them apart', tuneFields(tuneSteps(named, 'automation')).filter((f) => f.key === 'for').every((f) => !!f.sig), null);
  const nested = { actions: [{ if: [{ condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' }], then: [{ delay: 10 }], else: [{ delay: 20 }] }] };
  const ns = tuneFields(tuneSteps(nested, 'automation')).filter((f) => f.key === 'delay').map((f) => f.sig);
  check('... the branch a step is in is part of it (then and else apart)', ns.length === 2 && ns[0] !== ns[1] && /\/then>/.test(ns[0]) && /\/else>/.test(ns[1]), ns);
  check('stepIdent: an alias wins over what the step does', stepIdent({ alias: 'Porch on', action: 'light.turn_on' }, 'action') === 'alias=Porch on', null);
  check('pinIndex: identities to fields, the unpinnable left out', pinIndex([{ sig: 'a' }, { sig: null }]).size === 1, null);
  const hf = tuneHelperFields('timer', { id: 't', name: 'T', duration: '00:05:00', restore: true });
  check('tuneHelperFields: a helper\'s settings by kind, with identities', hf.map((f) => f.key).join() === 'name,duration,restore,icon' && hf.every((f) => /^h#/.test(f.sig)), hf);
  check('... none for a kind without settings to tune', tuneHelperFields('input_boolean', { name: 'x' }).length === 0, null);
  check('helperAttrs: as the helper\'s state shows them (a timer\'s duration as H:MM:SS)', helperAttrs('timer', { duration: '00:10:00' }).duration === '0:10:00' && helperAttrs('counter', { step: 2, maximum: 9 }).maximum === 9, null);
  const ed = tuneEdits({ duration: '00:05:00', name: 'T' }, tunePut({ duration: '00:05:00', name: 'T' }, { duration: '00:05:00', name: 'T' }, ['duration'], durLike(600, '00:05:00')));
  check('... a helper\'s duration edited in its own form changes only it', ed.length === 1 && ed[0][0] === 'duration', ed);
}

// ---- pins kept in the layout (0.24.0): cleanLayout keeps them, drops what isn't a pin
{
  const { cleanLayout } = lib;
  const L = cleanLayout({ nodes: {}, frames: [], notes: [], pins: [{ k: 'automation.a', sig: 'trigger|state|x#for' }, { k: 5, sig: 'x' }, { k: 'timer.t', sig: 'h#duration', extra: 1 }, null] });
  check('cleanLayout: pins kept (which part, the value\'s identity), what isn\'t a pin dropped', JSON.stringify(L.pins) === JSON.stringify([{ k: 'automation.a', sig: 'trigger|state|x#for' }, { k: 'timer.t', sig: 'h#duration' }]), L.pins);
}
// 0.29.0 a pin's own name (Configure): kept trimmed and short; blank or not text, no name
{
  const { cleanLayout } = lib;
  const L = cleanLayout({ nodes: {}, frames: [], notes: [], pins: [{ k: 'automation.a', sig: 's1', name: '  Porch stays lit  ' }, { k: 'automation.a', sig: 's2', name: '   ' }, { k: 'automation.a', sig: 's3', name: 7 }, { k: 'automation.a', sig: 's4', name: 'x'.repeat(90) }] });
  check('cleanLayout: a pin\'s name kept trimmed, at most 60 characters; blank or not text, none', JSON.stringify(L.pins) === JSON.stringify([{ k: 'automation.a', sig: 's1', name: 'Porch stays lit' }, { k: 'automation.a', sig: 's2' }, { k: 'automation.a', sig: 's3' }, { k: 'automation.a', sig: 's4', name: 'x'.repeat(60) }]), L.pins);
}

// ---- the function's panel (0.31.0): kinds that link, values in one form and written back in each place's own,
// groups, links, presets, and what the layout keeps
{
  const { tuneKindOf, tuneNorm, tuneSame, tuneLike, panelBuckets, linkSets, presetMatch, cleanLayout } = lib;
  check('tuneKindOf: durations, numbers, times, words, modes and switches link; a choice only with the same choices',
    tuneKindOf({ kind: 'duration' }) === 'duration' && tuneKindOf({ kind: 'choice', opts: ['slider', 'box'] }) === 'choice:slider|box' && tuneKindOf({ kind: 'mode' }) === 'mode', null);
  check('... a name, a description or a list of lines doesn\'t', [{ kind: 'alias' }, { kind: 'desc' }, { kind: 'lines' }].every((f) => tuneKindOf(f) === null), null);
  check('... a blueprint input by its selector (number, boolean, text, one choice), else not',
    tuneKindOf({ kind: 'bp', selector: { number: { min: 1 } } }) === 'number' && tuneKindOf({ kind: 'bp', selector: { boolean: {} } }) === 'bool'
    && tuneKindOf({ kind: 'bp', selector: { select: { options: [{ value: 'a', label: 'A' }, 'b'] } } }) === 'choice:a|b'
    && tuneKindOf({ kind: 'bp', selector: { select: { options: ['a'], multiple: true } } }) === null && tuneKindOf({ kind: 'bp', selector: { entity: {} } }) === null
    && tuneKindOf({ kind: 'bp', selector: { text: { multiline: true } } }) === null, null);
  check('tuneSame: one duration written three ways is the same', tuneSame('duration', '00:05:00', 300) && tuneSame('duration', { minutes: 5 }, '0:05') && !tuneSame('duration', 300, 301), null);
  check('... a time with and without seconds, a number and its text', tuneSame('time', '7:00', '07:00:00') && tuneSame('number', '5', 5) && !tuneSame('text', 'on', 'off'), null);
  check('tuneNorm: a duration in seconds, a time as HH:MM:SS', tuneNorm('duration', { minutes: 2, seconds: 5 }) === 125 && tuneNorm('time', '7:30') === '07:30:00', null);
  check('tuneLike: a value written as each place had it (a string, a mapping, a number of seconds)',
    tuneLike('duration', 600, '00:05:00') === '00:10:00' && JSON.stringify(tuneLike('duration', 600, { minutes: 5 })) === '{"minutes":10}' && tuneLike('duration', 600, 300) === 600, null);
  check('... a time keeps its form (no seconds, one-digit hour)', tuneLike('time', '08:15:00', '7:00') === '8:15' && tuneLike('time', '08:15:30', '07:00:00') === '08:15:30', null);
  const pins = [{ k: 'a', sig: '1', g: 'g2' }, { k: 'b', sig: '2' }, { k: 'a', sig: '3', g: 'g1' }, { k: 'c', sig: '4', g: 'gone' }, { k: 'a', sig: '5' }];
  const bk = panelBuckets(pins, [{ id: 'g1', name: 'One' }, { id: 'g2', name: 'Two' }]);
  check('panelBuckets: groups in their order, each with its pins in the pins\' order, the rest under Other values (a group gone too)',
    JSON.stringify(bk.map((b) => [b.id, !!b.other, b.pins.map((p) => p.sig).join('')])) === JSON.stringify([['g1', false, '3'], ['g2', false, '1'], ['', true, '245']]), bk);
  const bk2 = panelBuckets(pins, []);
  check('... with no groups, a heading per component in the order they come', JSON.stringify(bk2.map((b) => [b.k, b.pins.map((p) => p.sig).join('')])) === JSON.stringify([['a', '135'], ['b', '2'], ['c', '4']]), bk2);
  const ls = linkSets([{ k: 'a', sig: '1', link: 'L' }, { k: 'b', sig: '2', link: 'L' }, { k: 'c', sig: '3', link: 'M' }]);
  check('linkSets: pins with one link id together; a link with one pin left is none', ls.size === 1 && ls.get('L').length === 2, [...ls]);
  const vals = new Map([['a|1', { kind: 'duration', v: '00:10:00' }], ['b|2', { kind: 'number', v: 30 }]]);
  const vo = (k, sig) => vals.get(k + '|' + sig) || null;
  check('presetMatch: every value it has that\'s still pinned matches (written another way is the same)', presetMatch({ vals: [{ k: 'a', sig: '1', v: 600 }, { k: 'b', sig: '2', v: 30 }, { k: 'z', sig: '9', v: 1 }] }, vo), null);
  check('... one value different: no match; nothing of it pinned: no match', !presetMatch({ vals: [{ k: 'a', sig: '1', v: 600 }, { k: 'b', sig: '2', v: 31 }] }, vo) && !presetMatch({ vals: [{ k: 'z', sig: '9', v: 1 }] }, vo), null);
  const L = cleanLayout({ nodes: {}, frames: [], notes: [], pins: [{ k: 'a', sig: '1', g: 'g1', link: 'L' }, { k: 'b', sig: '2', link: 'L' }, { k: 'c', sig: '3', link: 'M', g: 'bad id!' }],
    panel: { groups: [{ id: 'g1', name: '  Evenings ' }, { id: 'no good', name: 'x' }], presets: [{ id: 'p1', name: 'Summer', vals: [{ k: 'a', sig: '1', v: 600 }, { k: 'b', sig: '2', v: { x: 1 } }] }, { name: 'no id' }], extra: 1 } });
  check('cleanLayout: a pin\'s group and link kept, a link with one pin left dropped, an id that can\'t be one dropped',
    JSON.stringify(L.pins) === JSON.stringify([{ k: 'a', sig: '1', g: 'g1', link: 'L' }, { k: 'b', sig: '2', link: 'L' }, { k: 'c', sig: '3' }]), L.pins);
  check('cleanLayout: the panel\'s groups and presets kept as they can be (a value that isn\'t a word, number or switch dropped)',
    JSON.stringify(L.panel) === JSON.stringify({ groups: [{ id: 'g1', name: 'Evenings' }], presets: [{ id: 'p1', name: 'Summer', vals: [{ k: 'a', sig: '1', v: 600 }] }] }), L.panel);
  check('cleanLayout: an empty panel goes', !('panel' in cleanLayout({ panel: { groups: [], presets: [] } })), null);
}

// ---- Make this a setting (0.32.0, lib/setting.js): only where Home Assistant takes a helper, what's written in the
// value's place, read back as a setting with the same pin, the helper's settings, and made fixed again
{
  const { settingPlan, settingRef, settingOf, settingHelper, settingValue, settingFixed, settingSlug, tuneFields, pinIndex } = lib;
  const cfg = { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', for: '00:05:00' }, { trigger: 'state', entity_id: 'binary_sensor.door', to: 'off' }, { trigger: 'numeric_state', entity_id: 'sensor.t', below: 18.5 }, { trigger: 'time', at: '7:30' }],
    conditions: [{ condition: 'time', after: '22:00:00' }],
    actions: [{ delay: { seconds: 45 } }, { action: 'light.turn_on', target: { entity_id: 'light.a' }, data: { brightness_pct: 40, transition: 1.5 } }, { repeat: { count: 3, sequence: [{ delay: 1 }] } }, { wait_template: '{{ true }}', timeout: '00:01:00' }] };
  const fs = tuneFields(tuneSteps(cfg, 'automation'));
  const plans = Object.fromEntries(fs.map((f) => [f.key + (f.path.includes('repeat') && f.key === 'delay' ? '@rep' : ''), settingPlan(f)]));
  check('settingPlan: durations (for, delay, timeout) in minutes when whole minutes, else seconds; read through a template',
    plans.for.as === 'min' && !plans.for.direct && plans.delay.as === 's' && plans.timeout.as === 'min', plans);
  check('... a threshold and a time named directly; a count and an action\'s numbers through a template', plans.below.direct && plans.below.dom === 'input_number' && plans.at.dom === 'input_datetime' && plans.at.direct && plans.after.direct
    && plans.count.as === 'int' && plans.brightness_pct.as === 'int' && plans.transition.as === 'num', plans);
  check('... a state trigger\'s to and the settings (mode, a name) can\'t be one', plans.to === null && plans.mode === null && plans.alias == null, plans);
  const f5 = fs.find((f) => f.key === 'for');
  const ref = settingRef(plans.for, 'input_number.door_open_for', f5.value);
  check('settingRef: a duration in minutes read with a template that falls back to the old value', ref === "{{ states('input_number.door_open_for') | float(5) * 60 }}", ref);
  check('... seconds, a whole number, a number, and a helper named where Home Assistant takes one',
    settingRef(plans.delay, 'input_number.d', { seconds: 45 }) === "{{ states('input_number.d') | float(45) }}" && settingRef(plans.count, 'input_number.c', 3) === "{{ states('input_number.c') | int(3) }}"
    && settingRef(plans.transition, 'input_number.t', 1.5) === "{{ states('input_number.t') | float(1.5) }}" && settingRef(plans.below, 'input_number.b', 18.5) === 'input_number.b' && settingRef(plans.at, 'input_datetime.w', '7:30') === 'input_datetime.w', null);
  check('settingOf: what settingRef writes reads back as the same setting (helper, unit, fallback)', JSON.stringify(settingOf('for', ref)) === JSON.stringify({ eid: 'input_number.door_open_for', dom: 'input_number', as: 'min', direct: false, fb: 5 })
    && settingOf('delay', "{{ states('input_number.d') | float(45) }}").as === 's' && settingOf('count', "{{ states('input_number.c') | int(3) }}").as === 'int', null);
  check('... a template of someone else\'s, a helper not named where Home Assistant takes it, or * 60 not on a duration: not a setting',
    settingOf('for', "{{ states('input_number.x') | int * 60 }}") === null && settingOf('to', 'input_number.x') === null && settingOf('brightness_pct', "{{ states('input_number.x') | float(5) * 60 }}") === null, null);
  // made a setting: the same pin finds it, now a setting
  const before = pinIndex(fs);
  const made = tuneSet(cfg, f5.path, ref);
  const fs2 = tuneFields(tuneSteps(made, 'automation')), after = pinIndex(fs2);
  check('a value made a setting keeps its pin (its identity is where it is, not its value), and is a setting there', after.get(f5.sig) && after.get(f5.sig).kind === 'setting' && after.get(f5.sig).set.eid === 'input_number.door_open_for' && [...before.keys()].every((k) => after.has(k)), f5.sig);
  check('... and nothing else in the config changed', JSON.stringify(tuneEdits(cfg, made)) === JSON.stringify([f5.path]), tuneEdits(cfg, made));
  const h = settingHelper(plans.for, f5.value, 'Door open for');
  check('settingHelper: a duration\'s helper in its unit, a range holding its value, a round top', h.unit_of_measurement === 'min' && h.min === 0 && h.max === 100 && h.step === 1 && h.name === 'Door open for', h);
  const ht = settingHelper(plans.transition, 1.5, 'x'), hb = settingHelper(plans.below, -5, 'x'), hd = settingHelper(plans.at, '7:30', 'x');
  check('... a number\'s step from its decimals, a negative one\'s range below zero, a time\'s helper time only', ht.step === 0.1 && !ht.unit_of_measurement && hb.min === -10 && hb.max === 10 && hd.has_time && !hd.has_date && !('min' in hd), { ht, hb, hd });
  check('settingValue: the value as the helper holds it', settingValue(plans.for, '00:05:00') === 5 && settingValue(plans.delay, { seconds: 45 }) === 45 && settingValue(plans.at, '7:30') === '07:30:00', null);
  const set = settingOf('for', ref) || { as: 'min', fb: 5 };
  check('settingFixed: the helper\'s value back as a fixed value (a duration as HH:MM:SS, as Home Assistant\'s editor writes it)', settingFixed(set, '10.0') === '00:10:00' && settingFixed(settingOf('count', "{{ states('input_number.c') | int(3) }}"), '4.0') === 4, null);
  check('0.36.5 (D11) a part of a second kept: half a second written back as half a second, and the helper steps by a tenth',
    durLike(0.5, '00:00:00') === '00:00:00.5' && durLike(durSecs('00:00:01.25'), '00:00:00') === '00:00:01.25' && durLike(0.001, '00:00:00') === '00:00:00.001' && durLike(60, '00:00') === '00:01'
    && settingFixed({ as: 's', fb: 1 }, '0.5') === '00:00:00.5' && settingHelper({ dom: 'input_number', as: 's' }, 0.5, 'x').step === 0.1, [durLike(0.5, '00:00:00'), settingFixed({ as: 's', fb: 1 }, '0.5'), settingHelper({ dom: 'input_number', as: 's' }, 0.5, 'x').step]);
  check('... with the helper unavailable, the value it falls back to; a time helper with no time, nothing', settingFixed(set, 'unavailable') === '00:05:00' && settingFixed({ as: 'time' }, 'unknown') === null && settingFixed({ as: 'time' }, '06:45:00') === '06:45:00', null);
  check('settingSlug: a helper\'s id from its name, as Home Assistant makes it', settingSlug('Door open for: Garage!') === 'door_open_for_garage' && settingSlug('Café 2') === 'cafe_2', null);
}

// ---- sentences with knobs (0.37.0, the Tune rework): what's offered, the order, units, one-field durations, a step
// as a sentence with a place for each value
{
  const { tuneOffered, tuneRank, tuneMain, tuneUnit, durOne, DUR_UNIT, tuneLine, tuneLineParts, TUNE_SLOT, trigSummary, condSummary, actSummary } = lib;
  const NAMES = { 'binary_sensor.m': 'Porch motion', 'sensor.lux': 'Porch brightness', 'light.p': 'Porch light' };
  const nm = (k) => NAMES[k] || k;
  const cfg = { alias: 'Porch light at night',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.m', to: 'on', for: '00:00:05' }, { trigger: 'time', at: '07:00:00' }, { trigger: 'numeric_state', entity_id: 'sensor.lux', above: 2, below: 30 }],
    conditions: [{ condition: 'numeric_state', entity_id: 'sensor.lux', below: 30 }, { condition: 'time', after: '17:30:00', before: '23:30:00' }, { condition: 'state', entity_id: 'light.p', state: 'off', for: { minutes: 3 } }, { condition: 'time', after: '08:00:00', weekday: ['mon'] }],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.p' }, data: { brightness_pct: 60, transition: 2, color_temp_kelvin: 2700, effect: 'none', entity_id: 'light.p' } },
      { wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.m', to: 'off', for: { minutes: 3 } }], timeout: '00:15:00' },
      { delay: { minutes: 2 } }, { alias: 'Hold on', delay: 90 }, { repeat: { count: 3, sequence: [{ delay: 1 }] } },
      { action: 'notify.phone', data: { message: 'Light off', title: '{{ now() }}' } }, { wait_for_trigger: [{ trigger: 'time', at: '08:00:00' }, { trigger: 'time', at: '09:00:00' }] },
      { enabled: false, delay: 30 }] };
  const st = tuneSteps(cfg, 'automation'), rows = st.groups.flatMap((g) => g.rows), R = (sec, i) => st.groups.find((g) => g.sec === sec).rows.filter((r) => !r.head && r.depth === 0)[i];
  const say = (r) => (r.sec === 'trigger' ? trigSummary(r.node, nm) : r.sec === 'condition' ? condSummary(r.node, nm) : actSummary(r.node, nm));
  const o = { say, name: nm, label: (f) => f.key, text: (f) => String(f.value) };
  // a line with each place written as [key]
  const line = (r, shown = tuneOffered) => tuneLine(r, shown, o).split(TUNE_SLOT).map((x, i) => (i % 2 ? `[${r.fields[+x].key}]` : x)).join('');
  const all = rows.filter((r) => !r.head).flatMap((r) => r.fields);
  const F = (r, key) => r.fields.find((f) => f.key === key);

  check('0.37.0 Tune offers numbers and times; a state, a text, the name and the run mode are there to be added', all.filter(tuneOffered).every((f) => ['duration', 'number', 'time'].includes(f.kind))
    && !tuneOffered(F(R('triggers', 0), 'to')) && !tuneOffered(F(R('actions', 0), 'effect')) && st.settings.every((f) => !tuneOffered(f) || f.key === 'max') && tuneOffered({ kind: 'setting', of: 'duration' }) && !tuneOffered(null), all.map((f) => f.key + ':' + f.kind));
  check('0.37.0 an action\'s texts are values too (a message, an effect), never what it acts on, and a template is left to Explain',
    !!F(R('actions', 0), 'effect') && F(R('actions', 0), 'effect').kind === 'text' && !F(R('actions', 0), 'entity_id') && !!F(R('actions', 5), 'message') && !F(R('actions', 5), 'title') && R('actions', 5).tpls.length === 1, R('actions', 5));
  check('0.37.0 rank: how long, a threshold, a time of day, a level, then any other number (a fade is not "how long")',
    tuneRank(F(R('triggers', 0), 'for')) === 'long' && tuneRank(F(R('actions', 2), 'delay')) === 'long' && tuneRank(F(R('actions', 1), 'timeout')) === 'long' && tuneRank(F(R('conditions', 0), 'below')) === 'threshold'
    && tuneRank(F(R('conditions', 1), 'after')) === 'clock' && tuneRank(F(R('actions', 0), 'brightness_pct')) === 'level' && tuneRank(F(R('actions', 0), 'transition')) === 'other' && tuneRank(F(R('actions', 0), 'color_temp_kelvin')) === 'other'
    && tuneRank({ kind: 'setting', of: 'duration', key: 'for' }) === 'long' && tuneRank({ kind: 'duration', key: 'transition' }) === 'other', null);
  const main = tuneMain(rows, 4).map((x) => `${x.r.sec}:${x.f.key}=${JSON.stringify(x.f.value)}`);
  check('0.37.0 main values: among the times, what it does first (a wait\'s limit, how long motion must be off, a delay), then what starts it, then what it checks',
    JSON.stringify(main) === JSON.stringify(['action:timeout="00:15:00"', 'trigger:for={"minutes":3}', 'action:delay={"minutes":2}', 'action:delay=90']), main);
  const main9 = tuneMain(rows, 99).map((x) => x.f.key);
  check('... then the trigger\'s and the condition\'s "for", thresholds, times of day, levels, the rest; a step switched off has none',
    main9.join() === 'timeout,for,delay,delay,delay,for,for,above,below,below,at,after,before,after,at,at,brightness_pct,transition,color_temp_kelvin,count' && tuneMain(rows, 99).every((x) => x.r.on !== false) && tuneMain(null).length === 0, main9.join());
  check('0.37.0 units: the sensor\'s own on a threshold, % on a percentage, s on a fade, K on a color temperature; none on an attribute\'s threshold or a plain number',
    tuneUnit(F(R('conditions', 0), 'below'), R('conditions', 0).node, () => 'lx') === 'lx' && tuneUnit({ key: 'below' }, { entity_id: 'sensor.x', attribute: 'y' }, () => 'lx') === '' && tuneUnit({ key: 'above' }, { entity_id: ['a', 'b'] }, () => 'lx') === ''
    && tuneUnit({ key: 'below' }, { entity_id: 'sensor.x' }, null) === '' && tuneUnit({ key: 'brightness_pct' }) === '%' && tuneUnit({ key: 'position' }) === '%' && tuneUnit({ key: 'transition' }) === 's' && tuneUnit({ key: 'color_temp_kelvin' }) === 'K' && tuneUnit({ key: 'count' }) === '', null);
  const d1 = (x) => JSON.stringify(durOne(x));
  check('0.37.0 a duration as one number and a unit: whole hours, whole minutes, seconds under an hour, a part of a second under a minute; else none',
    d1(5) === '{"u":"s","n":5}' && d1(0) === '{"u":"s","n":0}' && d1(90) === '{"u":"s","n":90}' && d1(180) === '{"u":"m","n":3}' && d1(3600) === '{"u":"h","n":1}' && d1(5400) === '{"u":"m","n":90}' && d1(0.5) === '{"u":"s","n":0.5}'
    && durOne(3661) === null && durOne(61.5) === null && durOne(-1) === null && durOne('5') === null && durOne(NaN) === null && DUR_UNIT.h === 3600 && DUR_UNIT.m === 60 && DUR_UNIT.s === 1, [d1(90), d1(5400), d1(3661)]);

  check('0.37.0 a step as a sentence: a state that has lasted, a threshold, a time, a window', line(R('triggers', 0)) === 'Porch motion has been on for [for]' && line(R('triggers', 1)) === 'At [at]'
    && line(R('triggers', 2)) === 'Porch brightness comes between [above] and [below]' && line(R('conditions', 0)) === 'Porch brightness is below [below]' && line(R('conditions', 1)) === 'Between [after] and [before]'
    && line(R('conditions', 2)) === 'Porch light has been off for [for]', [0, 1, 2].map((i) => line(R('triggers', i))).concat([0, 1, 2].map((i) => line(R('conditions', i)))));
  check('... an action with its values after it (a fade is "over"), a wait with its limit, a delay, a repeat', line(R('actions', 0)) === 'light.turn_on on Porch light, brightness_pct [brightness_pct], over [transition], color_temp_kelvin [color_temp_kelvin]'
    && line(R('actions', 1)) === 'Wait until this happens, [timeout] at most' && line(R('actions', 2)) === 'Wait [delay]' && line(R('actions', 4)) === 'Repeat [count] times' && line(R('actions', 6)) === 'Wait until one of these happens',
    [0, 1, 2, 4, 6].map((i) => line(R('actions', i))));
  check('... a step the person named keeps its name, and one with nothing shown is its own sentence', line(R('actions', 3)) === 'Hold on, delay [delay]' && line(R('actions', 5)) === say(R('actions', 5)) && line(R('conditions', 3)) === 'After [after], on mon' && !line(R('actions', 5)).includes('['),
    [line(R('actions', 3)), line(R('actions', 5)), line(R('conditions', 3))]);
  const only = (r, key) => line(r, (f) => f.key === key);
  check('0.37.0 one value shown of several: the others are said in words in the same sentence', only(R('conditions', 1), 'after') === 'Between [after] and 23:30:00' && only(R('conditions', 1), 'before') === 'Between 17:30:00 and [before]'
    && only(R('triggers', 2), 'below') === 'Porch brightness comes between 2 and [below]' && only(R('actions', 0), 'transition') === 'light.turn_on on Porch light, over [transition]', [only(R('conditions', 1), 'after'), only(R('triggers', 2), 'below'), only(R('actions', 0), 'transition')]);
  check('... and with none of a sentence\'s own values shown, the step\'s own words stand', only(R('conditions', 1), 'nothing') === say(R('conditions', 1)) && only(R('actions', 2), 'nothing') === say(R('actions', 2)) && only(R('triggers', 1), 'x') === say(R('triggers', 1)), only(R('conditions', 1), 'nothing'));
  const withState = (r) => line(r, (f) => tuneOffered(f) || f.key === 'to' || f.key === 'state' || f.key === 'effect');
  check('0.37.0 a value added from "not listed" has its place: a state in the sentence ("changes to", "is"), "for" still said; a text after its action', withState(R('triggers', 0)) === 'Porch motion changes to [to] for [for]' && withState(R('conditions', 2)) === 'Porch light is [state] for [for]'
    && withState(R('actions', 0)).endsWith(', effect [effect]'), [withState(R('triggers', 0)), withState(R('conditions', 2))]);
  check('... the state alone shown: how long it must last is said in words; a trigger from one state to another', only(R('triggers', 0), 'to') === 'Porch motion changes to [to] for 00:00:05' && only(R('conditions', 2), 'for') === 'Porch light has been off for [for]'
    && tuneLine(tuneSteps({ triggers: [{ trigger: 'state', entity_id: 'light.p', from: 'off', to: 'on' }], actions: [] }, 'automation').groups[0].rows[0], () => true, o).split(TUNE_SLOT).length === 5
    && line(tuneSteps({ triggers: [{ trigger: 'state', entity_id: 'light.p', from: 'off', to: 'on', for: 5 }], actions: [] }, 'automation').groups[0].rows[0]) === say({ sec: 'trigger', node: { trigger: 'state', entity_id: 'light.p', from: 'off', to: 'on' } }) + ' for [for]', only(R('triggers', 0), 'to'));
  check('0.37.0 a line\'s parts: its words and its places in order', JSON.stringify(tuneLineParts('Between ' + TUNE_SLOT + '0' + TUNE_SLOT + ' and ' + TUNE_SLOT + '1' + TUNE_SLOT)) === JSON.stringify([{ text: 'Between ' }, { i: 0 }, { text: ' and ' }, { i: 1 }])
    && JSON.stringify(tuneLineParts(TUNE_SLOT + '2' + TUNE_SLOT + ' x')) === JSON.stringify([{ i: 2 }, { text: ' x' }]) && JSON.stringify(tuneLineParts('plain')) === JSON.stringify([{ text: 'plain' }]), null);
  // every place is one of the step's values, each at most once, over the diff corpus and the garage
  let bad = null, n = 0;
  const each = (c, dom) => tuneSteps(c, dom).groups.forEach((g) => g.rows.forEach((r) => {
    if (r.head) return;
    const ps = tuneLineParts(tuneLine(r, () => true, o)).filter((p) => 'i' in p).map((p) => p.i);
    n++;
    if (new Set(ps).size !== ps.length || ps.length !== r.fields.length || ps.some((i) => !r.fields[i])) bad = bad || { r: r.node, ps };
  }));
  cfgs.forEach(([, c, dom]) => each(c, dom));
  check('0.37.0 with every value shown, each has exactly one place in its step\'s sentence (the corpus, the garage)', !bad && n > 50, { bad, n });
}

// two MQTT triggers on different topics, written with options (Home Assistant 2026.12's editor), are told apart
{
  const st = lib.tuneSteps({ triggers: [{ trigger: 'mqtt', options: { topic: 'a/1' } }, { trigger: 'mqtt', options: { topic: 'a/2' } }], actions: [] }, 'automation');
  const sigs = st.groups[0].rows.map((r) => r.sig);
  check('MQTT triggers with their topic under options keep their own identity by topic (so each can be pinned)', sigs.length === 2 && sigs[0] !== sigs[1] && /a\/1/.test(sigs[0]) && /a\/2/.test(sigs[1]), sigs);
}

// 0.37.0 (b10): what has no step of its own. The most runs at once where the mode takes one, a script's icon, a helper's icon
{
  const q = lib.tuneSteps({ alias: 'Q', mode: 'queued', triggers: [], actions: [] }, 'automation').settings, mx = q.find((f) => f.key === 'max');
  check('a queued or parallel automation with no max written still has one to set: Home Assistant\'s 10, and set to 10 it takes no key', !!mx && mx.value === 10 && mx.dflt === 10 && mx.kind === 'number'
    && !lib.tuneSteps({ alias: 'S', mode: 'single', triggers: [], actions: [] }, 'automation').settings.some((f) => f.key === 'max')
    && !('max' in lib.tunePut({ mode: 'queued' }, { mode: 'queued' }, ['max'], 10, 10)) && lib.tunePut({ mode: 'queued' }, { mode: 'queued' }, ['max'], 5, 10).max === 5, q);
  const sc = lib.tuneSteps({ alias: 'S', sequence: [] }, 'script').settings, ic = sc.find((f) => f.key === 'icon');
  check('a script has its icon to set, with Home Assistant\'s icon picker; an automation has none (its icon is the entity\'s)', !!ic && ic.kind === 'bp' && !!ic.selector.icon && ic.sig === 'set#icon' && !lib.tuneSteps({ alias: 'A', triggers: [], actions: [] }, 'automation').settings.some((f) => f.key === 'icon'), sc);
  const hi = lib.tuneHelperFields('input_number', { id: 'n', name: 'N', min: 0, max: 5, icon: 'mdi:knob' }).find((f) => f.key === 'icon');
  check('a helper has its icon to set, with what it has', !!hi && hi.value === 'mdi:knob' && !!hi.selector.icon && hi.sig === 'h#icon', hi);
}

// (0.37.3, N36) two steps alike but for the area, floor or label they act on are two steps, each its own to pin; a pin
// made before, when they weren't told apart, is carried over to the one it still stands for alone
{
  const cfg = { alias: 'A', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.m', to: 'on' }], conditions: [],
    actions: [{ action: 'light.turn_on', target: { area_id: 'kitchen' }, data: { brightness_pct: 40 } }, { action: 'light.turn_on', target: { area_id: 'hall' }, data: { brightness_pct: 60 } },
      { action: 'light.turn_off', target: { floor_id: 'up', label_id: 'night' } }, { delay: 5 }] };
  const rows = (c, o) => lib.tuneSteps(c, 'automation', o).groups.find((g) => g.sec === 'actions').rows;
  const now = rows(cfg), was = rows(cfg, { legacy: true });
  check('0.37.3 N36 two steps alike but for their area have their own identity, each with a value to pin', now[0].sig !== now[1].sig && now[0].fields[0].sig && now[1].fields[0].sig && now[0].sig.includes('area:kitchen'), now.map((r) => r.sig));
  check('0.37.3 N36 ... as they were known before, they were one (neither could be pinned)', was[0].sig === was[1].sig && was[0].fields[0].sig === null, was.map((r) => r.sig));
  check('0.37.3 N36 a floor and a label are part of it too', now[2].sig.includes('floor:up') && now[2].sig.includes('label:night'), now[2].sig);
  // a pin made before: the light.turn_off step (alone in its identity then too) and a value of it
  const off0 = was[2].sig, off1 = now[2].sig, dly = was[3].sig;
  const carry = lib.tuneCarry(cfg, 'automation', [off0, off0 + '#x', dly, was[0].sig]);
  check('0.37.3 N36 an old pin is carried over to the step it stands for alone; one that is still what a step is stays; one that was two steps stays as it is',
    carry.length === 1 && carry[0][0] === off0 && carry[0][1] === off1, carry);
  check('0.37.3 N36 nothing to carry for pins that are all still there', lib.tuneCarry(cfg, 'automation', [off1, dly]).length === 0 && lib.tuneCarry(null, 'automation', [off0]).length === 0, null);
  // (N19, N39) what moves with a step: its own pin, its values' and its inner steps', in order; and back
  const pairs = [['a', 'b'], ['b', 'c']];
  check('0.37.3 N39 a step\'s pin, its value\'s and its inner step\'s follow it through each change, and back',
    lib.sigMoved('a', pairs) === 'c' && lib.sigMoved('a#for', pairs) === 'c#for' && lib.sigMoved('a>x', pairs) === 'c>x' && lib.sigMoved('ab', pairs) === 'ab' && lib.sigMoved('c#for', pairs, { back: true }) === 'a#for' && lib.sigMoved(null, pairs) === null, null);
  check('0.37.3 N36 a carried pin moves only as itself (its inner ones are carried on their own)', lib.sigMoved('a>x', [['a', 'b']], { exact: true }) === 'a>x' && lib.sigMoved('a', [['a', 'b']], { exact: true }) === 'b', null);
}

// ---- 0.38.0rc20 (an outside audit): a setting's date-time helper by what it holds
{
  const both = lib.dtInput({ state: '2026-01-31 07:30:00', attributes: { has_date: true, has_time: true } }), day = lib.dtInput({ state: '2026-01-31', attributes: { has_date: true, has_time: false } }), time = lib.dtInput({ state: '07:30:00', attributes: { has_date: false, has_time: true } });
  check('0.38.0rc20 a date-time helper is a date and time, a date, or a time of day (each was a time of day: one with a date showed blank)',
    both.type === 'datetime-local' && both.value === '2026-01-31T07:30:00' && day.type === 'date' && day.value === '2026-01-31' && time.type === 'time' && time.value === '07:30:00', { both, day, time });
  check('0.38.0rc20 ... and its value goes back as Home Assistant keeps it', lib.dtValue('datetime-local', '2026-01-31T07:30') === '2026-01-31 07:30:00' && lib.dtValue('date', '2026-02-01') === '2026-02-01' && lib.dtValue('time', '07:30') === '07:30:00');
  check('0.38.0rc20 ... made fixed again, a helper with a date gives its time of day', lib.settingFixed({ as: 'time' }, '2026-01-31 07:30:00') === lib.settingFixed({ as: 'time' }, '07:30:00') && lib.settingFixed({ as: 'time' }, '07:30:00') != null);
  check('0.38.0rc20 a motion light set to turn on below 0 lux keeps 0 (it became 50)', lib.cleanMotionLight ? lib.cleanMotionLight({ luxBelow: 0 }).luxBelow === 0 && lib.cleanMotionLight({ luxBelow: '' }).luxBelow === 50 : true);
}
