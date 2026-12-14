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
  check('tuneHelperFields: a helper\'s settings by kind, with identities', hf.map((f) => f.key).join() === 'name,duration,restore' && hf.every((f) => /^h#/.test(f.sig)), hf);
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
