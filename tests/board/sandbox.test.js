// The sandbox and the saved checks it runs.
const path = require('path');
const { test } = require('./fixtures');
const { ws, states, fbq, board, until, suite, openFn } = require('./helpers');
const { reads } = require('./fake-reads');
const { imported, el, onBoard, addPiece, rows, addAuto, said } = require('./common');
const { check, done } = suite('board-sandbox');

test('0.11.1 the sandbox finds the device box of what an action on a device changes, not a box "not on this board", and says over it what was called', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const dev = await el(page, (b) => b._ents.find((e) => e.entity_id === 'climate.heatpump').device_id);
  // a second climate entity on the device (a second zone): an action on the device reaches both, and the step is still one arrow
  fake.entities.set('climate.fb_heatpump_zone2', { entity_id: 'climate.fb_heatpump_zone2', id: 'fbidhpz2', platform: 'demo', unique_id: 'fbhpz2', labels: [], categories: {}, area_id: null, device_id: dev, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'HeatPump zone 2', icon: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState('climate.fb_heatpump_zone2', 'heat', { friendly_name: 'HeatPump zone 2', hvac_modes: ['off', 'heat'] });
  await addAuto(page, fake, 'automation.fb_heat_off_open', { alias: 'Garage open: heat pump off', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'climate.set_hvac_mode', target: { device_id: dev }, data: { hvac_mode: 'off' } }] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.fb_heat_off_open', labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  const D = 'device:' + dev;
  await until(() => el(page, (b, [d, l]) => { if (b._model && b._model.nodes.has(d)) return true; b._open(l, true); return null; }, [D, garage]), 12000, 700);
  check('0.11.1 the device is a box on the board and its entity is not', await el(page, (b, d) => b._model.nodes.has(d) && !b._model.nodes.has('climate.heatpump'), D));
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.kind === 'call' && e.key === 'automation.fb_heat_off_open')) || null), 15000);
  const f = await el(page, (b, d) => {
    const a = b._sbx.eng.log.find((e) => e.kind === 'call' && e.key === 'automation.fb_heat_off_open'), act = b._sbx.acts.find((x) => a.id >= x.a && a.id <= x.b);
    const fl = b._flowBuild(act);
    return { ghosts: [...fl.ghosts.keys()], links: fl.steps.flatMap((s) => s.links.map((l) => l.a + '>' + l.b)), boxes: fl.steps.filter((s) => s.e.kind === 'state' && s.e.key === 'climate.heatpump').map((s) => s.box) };
  }, D);
  check('0.11.1 no temporary box for the device\'s entity', !f.ghosts.includes('~climate.heatpump'), f);
  check('0.11.1 the action goes from the automation to the device box, once', f.links.filter((x) => x === 'automation.fb_heat_off_open>' + D).length === 1, f);
  check('0.11.1 ... and the entity\'s change shows on the device box', f.boxes.length > 0 && f.boxes.every((x) => x === D), f);
  // the call's step, and each entity's change: in words over the device box
  const say = async (re) => el(page, (b, [d, src]) => {
    const i = b._flow.steps.findIndex((s) => new RegExp(src).test(b._flowText(s.e)) && (s.box === d || s.links.some((l) => l.b === d)));
    if (i < 0) return { i };
    b._flowGo(i, false);
    return { i, says: [...b.shadowRoot.querySelectorAll('.flow .fsay')].map((x) => [x.dataset.key, x.textContent]) };
  }, [D, re.source]);
  await el(page, (b) => { b._clock.cancel('lit'); });
  const call = await say(/set_hvac_mode/);
  check('0.11.1 over the device box: the call, to which of its entities, with what', JSON.stringify(call.says) === JSON.stringify([[D, 'climate.set_hvac_mode → HeatPump zone 2, HeatPump (hvac_mode: off)']]), call);
  const ch = await say(/HeatPump zone 2 →/);
  check('0.11.1 ... and on a change, which entity changed to what', ch.says && ch.says.length === 1 && ch.says[0][0] === D && /^HeatPump zone 2 → /i.test(ch.says[0][1]), ch);
  // a step after the call that says nothing over the device box: the call's words are still there, not marked
  const later = await el(page, (b, d) => {
    const c = b._flow.steps.findIndex((s) => s.e.kind === 'call' && b._flowSays(s).length), i = b._flow.steps.findIndex((s, j) => j > c && !b._flowSays(s).length);
    if (i < 0) return { i };
    b._flowGo(i, false);
    return { i, says: [...b.shadowRoot.querySelectorAll('.flow .fsay')].map((x) => [x.dataset.key, x.classList.contains('now'), x.textContent]) };
  }, D);
  check('0.11.1 the words stay over the box after their step, unmarked, until a later step there says more', later.i > 0 && later.says.length === 1 && later.says[0][0] === D && later.says[0][1] === false, later);
  // playing: each step's wait, up to the first with words over a box (played at once, not waited for)
  const waits = await el(page, (b) => {
    const got = [], after = b._clock.after.bind(b._clock), at = b._flow.steps.findIndex((s) => b._flowSays(s).length);
    b._clock.after = (name, ms, fn) => { if (name !== 'lit') return after(name, ms, fn); got.push([b._flow.at, ms]); if (b._flow.at < at) fn(); return null; };
    try { b._flowPlay(); } finally { b._clock.after = after; }
    return { at, got };
  });
  const wSay = waits.got.find(([i]) => i === waits.at), wRest = waits.got.filter(([i]) => i !== waits.at);
  check('0.11.1 playing: the step with words over a box waits long enough to read them (2 s or more), the others under 1 s', waits.at >= 0 && !!wSay && wSay[1] >= 2000 && wRest.length > 0 && wRest.every(([, ms]) => ms < 1000), waits);
  const own = await el(page, (b) => { const i = b._flow.steps.findIndex((s) => s.e.kind === 'trigger'); b._flowGo(i, false); return b.shadowRoot.querySelectorAll('.flow .fsay').length; });
  check('0.11.1 ... and nothing over a box that is what the step reached', own === 0, own);
  check('0.11.1 sandbox device: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 the sandbox: what the automations read, with values either side of a threshold, attributes, presses, the other triggers, script fields and the clock', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const ent = (id, extra) => Object.assign({ entity_id: id, id: 'fbid' + id.replace(/\W/g, ''), platform: 'demo', unique_id: 'u' + id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, options: {} }, extra || {});
  fake.entities.set('sensor.fb_co2', ent('sensor.fb_co2'));
  await fake.setState('sensor.fb_co2', '760', { friendly_name: 'Garage CO2', device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' });
  const zha = { trigger: 'device', device_id: 'fbzha1', domain: 'zha', type: 'remote_button_short_press', subtype: 'turn_on' };
  const autos = {
    'automation.fb_co2_high': { alias: 'Garage: CO2 high', triggers: [{ trigger: 'air_quality.co2_crossed_threshold', target: { entity_id: 'sensor.fb_co2' }, options: { behavior: 'each', threshold: { type: 'above', value: { active_choice: 'number', number: 1100 } } } }], actions: [] },
    'automation.fb_dim': { alias: 'Garage: light dimmed', triggers: [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: 'light.garage_light' }, options: { threshold: { type: 'below', value: { number: 50 } } } }], actions: [] },
    'automation.fb_remote': { alias: 'Garage: remote button', triggers: [zha], actions: [] },
    'automation.fb_boot': { alias: 'Garage: after a restart', triggers: [{ trigger: 'homeassistant', event: 'start' }, { trigger: 'webhook', webhook_id: 'fb-garage', allowed_methods: ['POST'] }, { trigger: 'tag', tag_id: 'fb-tag' }, { trigger: 'conversation', command: ['open the garage [door]'] }], actions: [] },
  };
  for (const [id, cfg] of Object.entries(autos)) { await addAuto(page, fake, id, Object.assign({ conditions: [] }, cfg)); await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] }); }
  if (!fake.states.has('light.garage_light')) { fake.entities.set('light.garage_light', ent('light.garage_light')); await fake.setState('light.garage_light', 'on', { friendly_name: 'Garage light', brightness: 180 }); }
  await fake.setState('light.garage_light', 'on', Object.assign({}, (fake.states.get('light.garage_light') || {}).attributes, { brightness: 180 }));
  fake.scripts.fb_open_to = { alias: 'Open the garage to', fields: { height: { example: 50, selector: { number: {} } } }, sequence: [{ action: 'cover.set_cover_position', target: { entity_id: 'cover.garage_door' }, data: { position: '{{ height }}' } }] };
  fake.entities.set('script.fb_open_to', ent('script.fb_open_to', { platform: 'script', unique_id: 'fb_open_to' }));
  await fake.setState('script.fb_open_to', 'off', { friendly_name: 'Open the garage to' });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'script.fb_open_to', labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  await until(() => el(page, (b, l) => { if (b._model && b._model.nodes.has('automation.fb_boot') && b._model.nodes.has('automation.fb_co2_high') && b._model.nodes.has('script.fb_open_to')) return true; b._open(l, true); return null; }, garage), 15000, 700);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  // Set: grouped, the CO2 sensor among what the automations read, with 1101 picked
  const co2 = await D((b) => {
    const r = b._$.drawer, sel = r.querySelector('.sbent');
    sel.value = 'sensor.fb_co2'; sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    const v = r.querySelector('.sbval-sel');
    const at = r.querySelector('.sbattr');
    return { group: sel.querySelector('option[value="sensor.fb_co2"]').parentNode.label, picked: v.value, opts: [...v.options].map((o) => o.textContent), attr: at.hidden, attrs: [...at.options].map((o) => o.value), groups: at.querySelectorAll('optgroup').length };
  });
  check('0.11.1 Set: the CO2 sensor is under "Read by the automations"', co2.group === 'Read by the automations', co2);
  check('0.11.1 ... its values say why: 1101 above 1100 (picked) and 1100 at it', co2.picked === '1101' && co2.opts.includes('1101 · above 1100: Garage: CO2 high') && co2.opts.includes('1100 · at 1100, not past it: Garage: CO2 high'), co2);
  check('0.11.2 ... its attribute choice has its other attributes (none of them read, so no groups)', co2.attr === false && co2.groups === 0 && co2.attrs.join() === ',device_class,unit_of_measurement', co2);
  const fired = (k) => D((b, x) => b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === x).length, k);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle();
  check('0.11.1 Set 1101: the CO2 trigger fires', (await fired('automation.fb_co2_high')) === 1);
  // an attribute: brightness
  const br = await D((b) => {
    const r = b._$.drawer, sel = r.querySelector('.sbent');
    sel.value = 'light.garage_light'; sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    const at = r.querySelector('.sbattr'), opts = [...at.options].map((o) => o.value);
    at.value = 'brightness'; at.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    return { hidden: at.hidden, opts, vals: [...r.querySelector('.sbval-sel').options].map((o) => o.value), picked: r.querySelector('.sbval-sel').value };
  });
  check('0.11.1 an attribute a trigger reads (brightness) can be picked beside the state', !br.hidden && br.opts.join() === ',brightness', br);
  check('0.11.1 ... with 127 (below 50 %, which is 127.5 of 255) picked', br.picked === '127' && !br.vals.includes('49'), br);
  await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle();
  check('0.11.1 Set brightness 127: the light keeps its state, the attribute changes, the trigger fires', (await D((b) => [b._sbx.eng.get('light.garage_light').state, b._sbx.eng.get('light.garage_light').attributes.brightness])).join() === 'on,127' && (await fired('automation.fb_dim')) === 1);
  // a ZHA button, Home Assistant starting, a webhook, a tag, a sentence
  const rows = await D((b) => [...b._$.drawer.querySelectorAll('.sbctl .sbl')].map((x) => x.textContent));
  check('0.11.1 rows for a device\'s button, the webhook, the tag, Assist and HA, as the function has them', ['Press', 'Webhook', 'Tag', 'Assist', 'HA'].every((x) => rows.includes(x)) && !rows.includes('Calendar'), rows);
  const press = await D((b) => [...b._$.drawer.querySelector('.sbpress').options].map((o) => o.textContent));
  check('0.11.1 the button is named by its type and subtype', press.length === 1 && /remote button short press · turn on/.test(press[0]), press);
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-ha"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-hook"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-tag"]').click(); await settle();
  check('0.11.1 pressing it, HA starting, the webhook and the tag each fire theirs', (await fired('automation.fb_remote')) === 1 && (await fired('automation.fb_boot')) === 3);
  await fbq(page, '.drawer .sbsay-sel').selectOption({ index: 0 }); await fbq(page, '.drawer [data-act="sbx-say"]').click(); await settle();
  check('0.11.1 ... and saying its sentence fires the conversation trigger', (await fired('automation.fb_boot')) === 4);
  // a script's fields
  const vars = await D((b) => { const r = b._$.drawer, run = r.querySelector('.sbrun'); run.value = 'script.fb_open_to'; run.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return { hidden: r.querySelector('.sbvarsw').hidden, v: r.querySelector('.sbvars-sel').value }; });
  check('0.11.1 Run a script with fields: its examples to start from', !vars.hidden && vars.v === '{"height":50}', vars);
  // the clock: the day and time, Advance by (1 min picked), what's due as buttons, Jump to
  const t0 = await D((b) => ({ now: b._sbx.eng.now, head: b._$.drawer.querySelector('.sbclock').textContent, adv: b._$.drawer.querySelector('.sbadv-sel').value, jump: [...b._$.drawer.querySelector('.sbjump-sel').options].map((o) => o.textContent) }));
  check('0.11.1 the clock shows the day, the date and the time to the second', /\d{2}:\d{2}:\d{2}$/.test(t0.head) && /,/.test(t0.head), t0.head);
  check('0.11.1 Advance by: 1 min picked; Jump to: midnight among the times', t0.adv === '60000' && t0.jump.some((x) => /Midnight/.test(x)), t0);
  await fbq(page, '.drawer [data-act="sbx-advby"]').click(); await settle();
  check('0.11.1 Advance runs the clock 1 minute', (await D((b) => b._sbx.eng.now)) - t0.now === 60000);
  const mid = await D((b) => { const s = b._$.drawer.querySelector('.sbjump-sel'), o = [...s.options].find((x) => /Midnight/.test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return +o.value; });
  await fbq(page, '.drawer [data-act="sbx-jump"]').click(); await settle();
  check('0.11.1 Jump to midnight', (await D((b) => b._sbx.eng.now)) === mid);
  await D((b) => { const s = b._$.drawer.querySelector('.sbjump-sel'); s.value = '\u0001other'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); b._$.drawer.querySelector('input.sbjump').value = '+90 min'; });
  const before = await D((b) => b._sbx.eng.now);
  await fbq(page, '.drawer [data-act="sbx-jump"]').click(); await settle();
  check('0.11.1 Jump to, typed: +90 min', (await D((b) => b._sbx.eng.now)) - before === 90 * 60000);
  check('0.11.1 the new sandbox controls: no errors', page.logs.length === 0, page.logs);
});

test('0.11.2 the sandbox: summaries, variables, undo and again, states, step-through, breakpoints, how a device answers, what if, the clock at speed, the explorer and coverage', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const open = async () => { await D((b) => { const s = b._$.drawer.querySelector('.sbent'); s.value = 'cover.garage_door'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); const v = b._$.drawer.querySelector('.sbval-sel'); v.value = 'open'; v.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }); await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle(); };
  await open();
  // a sentence of what came of it, before its rows
  const sum = await D((b) => { const x = b._$.drawer.querySelector('.sbtl .sbsum'); return x ? x.textContent : null; });
  check('0.11.2 each thing you do starts with a sentence of what came of it', /Started 2 automations: Garage: start open timer/.test(sum || '') && /changed Garage open timer → active/.test(sum || '') && /next: .*at/.test(sum || ''), sum);
  // variables at a row
  const vars = await D((b) => { const row = [...b._$.drawer.querySelectorAll('.sbtl .dbrow.k-call')][0]; row.click(); const p = b._$.drawer.querySelector('.sbvp'); return { hidden: p.hidden, text: p.textContent }; });
  check('0.11.2 picking a row shows its variables: the trigger that started the run', !vars.hidden && /"to_state"/.test(vars.text) && /"open"/.test(vars.text), vars);
  // Again, and Undo
  const again = await D((b) => [...b._$.drawer.querySelectorAll('.sbrec [data-act="sbx-again"]')].map((x) => x.textContent));
  check('0.11.2 Again lists what you did', again.length === 1 && /Garage Door/.test(again[0]), again);
  await fbq(page, '.drawer [data-act="sbx-undo"]').click(); await settle();
  const undone = await D((b) => ({ st: b._sbx.eng.get('cover.garage_door').state, steps: b._sbx.rec.steps.length, rows: b._sbx.eng.log.length }));
  check('0.11.2 Undo: back to the start, the door as it was, no steps kept', undone.st !== 'open' && undone.steps === 0, undone);
  await open();
  await fbq(page, '.drawer [data-act="sbx-again"]').click(); await settle();
  check('0.11.2 Again with nothing to change says so (the door is already open)', (await D((b) => b._sbx.eng.log.some((e) => e.kind === 'note' && /already/.test(e.text)))));
  // the flow bar: back to before this
  await D((b) => b._sbxRewind(0)); await settle();
  await open();
  check('0.11.2 the flow bar offers Back to before this', await D((b) => !!b._$.litbar.querySelector('[data-act="flow-undo"]')));
  await D((b) => b._$.litbar.querySelector('[data-act="flow-undo"]').click()); await settle();
  check('0.11.2 ... which undoes it', (await D((b) => b._sbx.rec.steps.length)) === 0);
  // the states tab
  await open();
  await fbq(page, '.drawer .sbtabs [data-tab="st"]').click();
  const sts = await D((b) => { const r = b._$.drawer.querySelector('.sbst'); const rows = [...r.querySelectorAll('.sbsr')]; return { hidden: r.hidden, changed: rows.filter((x) => x.classList.contains('ch')).map((x) => x.dataset.key), first: rows.slice(0, rows.filter((x) => x.classList.contains('ch')).length).every((x) => x.classList.contains('ch')), all: rows.length }; });
  check('0.11.2 States: every entity, the ones changed in the sandbox marked and first', !sts.hidden && sts.first && sts.changed.includes('cover.garage_door') && sts.changed.includes('timer.garage_open') && sts.all > sts.changed.length, sts);
  await D((b) => { const x = b._$.drawer.querySelector('.sbst [data-act="sbx-st-reset"][data-k="cover.garage_door"]'); x.click(); }); await settle();
  check('0.11.2 Put back: the door as it is in your home', await D((b) => b._sbx.eng.get('cover.garage_door').state === b._sbx.eng.real['cover.garage_door'].state));
  await fbq(page, '.drawer .sbtabs [data-tab="tl"]').click();
  // step-through
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const c = b._$.drawer.querySelector('.sbstep'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await open();
  const p1 = await D((b) => ({ n: b._sbx.eng.paused.size, q: b._$.drawer.querySelector('.sbask .sbpause') ? b._$.drawer.querySelector('.sbask .sbpause').textContent : null, timer: b._sbx.eng.get('timer.garage_open').state }));
  check('0.11.2 Step through: both runs pause before their action, each shown with Step and Continue', p1.n === 2 && /Paused before: timer.start/.test(p1.q || '') && p1.timer !== 'active', p1);
  await fbq(page, '.drawer .sbpause [data-act="sbx-stepone"]').first().click();
  await until(() => D((b) => (b._sbx.eng.get('timer.garage_open').state === 'active' && b._sbx.eng.paused.size === 1) || null), 5000);
  check('0.11.2 Step: one goes on (the timer starts), the other still waits', true);
  await fbq(page, '.drawer [data-act="sbx-continue"]').first().click(); await settle();
  check('0.11.2 Continue: none waits', (await D((b) => b._sbx.eng.paused.size)) === 0);
  await D((b) => { const c = b._$.drawer.querySelector('.sbstep'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  // a breakpoint on one automation, from its box
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { b._sel = 'automation.garage_start_open_timer'; b._renderNodebar(); });
  await D((b) => b._$.drawer.querySelector('.ibarh [data-act="sbx-break"]').click());
  await open();
  check('0.11.2 Pause here on a box: that automation pauses', (await D((b) => [b._sbx.eng.paused.size, b._sbx.eng.breaks.has('automation.garage_start_open_timer')])).join() === '1,true');
  await fbq(page, '.drawer [data-act="sbx-continue"]').click(); await settle();
  await D((b) => { b._sbx.eng.breaks.clear(); });
  // how a device answers
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const r = b._$.drawer; r.querySelector('.sbdev').value = 'cover.garage_door'; r.querySelector('.sbhow').value = 'slow'; });
  await fbq(page, '.drawer [data-act="sbx-behave"]').click();
  await D((b) => b._sbxStep({ op: 'run', id: 'script.close_garage', conds: true, ti: null })); await settle();
  const slow = await D((b) => ({ st: b._sbx.eng.get('cover.garage_door').state, due: b._sbx.eng.pending().map((x) => x.label), rec: b._sbx.rec.steps.map((x) => x.op) }));
  check('0.11.2 a door set to answer slowly is closing first, its end due, and the set-up kept as a step', /clos/.test(slow.st) && slow.due.some((x) => /Garage Door answers/.test(x)) && slow.rec[0] === 'behave', slow);
  // what if
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const s = b._$.drawer.querySelector('.sbwhat'); s.value = 'cut'; });
  await fbq(page, '.drawer [data-act="sbx-whatif"]').click(); await settle();
  const cut = await D((b) => ({ door: b._sbx.eng.get('cover.garage_door').state, back: [...b._$.drawer.querySelector('.sbwhat').options].some((o) => o.value === 'back') }));
  check('0.11.2 What if a power cut: what the automations read goes unavailable, and The power comes back is offered', cut.door === 'unavailable' && cut.back, cut);
  await D((b) => { const s = b._$.drawer.querySelector('.sbwhat'); s.value = 'back'; });
  await fbq(page, '.drawer [data-act="sbx-whatif"]').click(); await settle();
  check('0.11.2 ... and back', await D((b) => b._sbx.eng.get('cover.garage_door').state !== 'unavailable'));
  // the clock at speed
  const t0 = await D((b) => b._sbx.eng.now);
  await D((b) => { const s = b._$.drawer.querySelector('.sbspeed'); s.value = '60'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await page.waitForTimeout(2300);
  await D((b) => { const s = b._$.drawer.querySelector('.sbspeed'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await settle();
  const ran = (await D((b) => b._sbx.eng.now)) - t0;
  check('0.11.2 the clock at 60×: a minute a second', ran >= 60000 && ran <= 180000 && (await D((b) => b._sbx.rec.steps.filter((x) => x.op === 'advance').length)) === 1, ran);
  // the explorer (its own screen is tests/board/explore.test.js)
  await D((b) => b._sbxRewind(0)); await settle();
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
  await until(() => D((b) => (b._sbx.ex && !b._sbx.ex.running && b._sbx.ex.res) || null), 90000);
  const ex = await D((b) => { const r = b._sbx.ex.res, p = r.pieces.find((x) => x.id === 'automation.garage_start_open_timer'); return { tried: r.tried, level: p.level, steps: r.all.get(p.key).steps, key: p.key }; });
  check('0.11.2 Explore: each thing tried from the start, opening the door among them, starting the timer', ex.tried > 3 && ex.level === 2 && ex.steps[0].id === 'cover.garage_door' && ex.steps[0].state === 'open', ex);
  await D((b, k) => [...b._$.drawer.querySelectorAll('.sbex [data-act="sbx-ex-show"]')].find((x) => x.dataset.k === k).click(), ex.key);
  await until(() => D((b) => (b._sbx.tab === 'tl' && !b._sbx.busy && b._sbx.rec.steps.length >= 1) || null), 15000);
  check('0.11.2 ... Show plays one in the sandbox: the door open, and the clock run on as it went', await D((b) => b._sbx.rec.steps[0].id === 'cover.garage_door' && b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.garage_left_open')));
  // coverage: what you did here
  await fbq(page, '.drawer .sbtabs [data-tab="cov"]').click();
  await D((b) => { const c = b._$.drawer.querySelector('.sbcovmine'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="sbx-cov-run"]').click();
  await until(() => D((b) => (b._sbx.cov && !b._sbx.cov.running) || null), 15000);
  const cov = await D((b) => { const r = b._$.drawer.querySelector('.sbcov'); return { sum: r.querySelector('p b') ? r.querySelector('p b').textContent : '', started: [...r.querySelectorAll('.sbcv[data-key="automation.garage_start_open_timer"] li')].map((x) => x.className), uncov: [...b._$.board.querySelectorAll('.node.uncov')].map((x) => x.dataset.key) }; });
  check('0.11.2 Coverage: what you did reaches the open-timer automation fully', cov.started.length > 0 && cov.started.every((c) => c === 'cv-ok') && /reached fully/.test(cov.sum), cov);
  check('0.11.2 ... and nothing on the board is marked unreached that was reached', !cov.uncov.includes('automation.garage_start_open_timer'), cov.uncov);
  check('0.11.2 the sandbox\'s new tools: no errors', page.logs.length === 0, page.logs);
});

test('0.11.2 the sandbox: a helper follows what it reads, by the rule functions_board/sources gives', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // a threshold helper in the garage function, on a sensor the garage reads; the integration says how it follows it
  const HOT = 'binary_sensor.fb_garage_hot', T = 'sensor.fb_garage_temp';
  for (const [id, platform, st] of [[HOT, 'threshold', 'off'], [T, 'template', '20']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + id.length + platform, platform, unique_id: id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id === HOT ? 'Garage hot' : 'Garage temperature', icon: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, st, { friendly_name: id === HOT ? 'Garage hot' : 'Garage temperature' });
  }
  fake.sources[HOT] = { entities: [T], domains: [], all: false, how: 'options', rule: { kind: 'threshold', entity: T, lower: null, upper: 25, hysteresis: 1 } };
  await ws(page, { type: 'config/entity_registry/update', entity_id: HOT, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, h) => !!(b._model && b._model.nodes.has(h) && b._src.get(h)) || null, HOT), 10000);
  // a config changed just now: the board let go of what helpers read, and the sandbox starts before it asks again
  await el(page, (b) => { b._src = new Map(); });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const said = await el(page, (b) => b._sbx.eng.log.filter((e) => e.kind === 'note').map((e) => e.text).join(' | '));
  check('0.11.2 the sandbox says which helpers follow what they read', /follow what they read here.*Garage hot/.test(said), said);
  await el(page, (b, t) => b._sbx.eng.userSet(t, '26.5'), T);
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const got = await el(page, (b, h) => ({ st: b._sbx.eng.get(h).state, row: (b._sbx.eng.log.find((e) => e.kind === 'state' && e.key === h) || {}).follows, real: b._hass.states[h].state }), HOT);
  check('0.11.2 a threshold helper turns on when its sensor passes the limit and the hysteresis, here only', got.st === 'on' && got.real === 'off' && got.row === T, got);
  await el(page, (b) => b._renderSbx());
  const text = await fbq(page, '.drawer .sbtl').innerText();
  check('0.11.2 ... and its row says what it follows', /Garage hot → on[\s\S]*follows Garage temperature/.test(text), text.slice(0, 600));
});

test('0.11.2 a saved check replays a helper that follows what it reads', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const HOT = 'binary_sensor.fb_garage_hot', T = 'sensor.fb_garage_temp';
  for (const [id, platform, st] of [[HOT, 'threshold', 'off'], [T, 'template', '20']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + id.length + platform, platform, unique_id: id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, st, {});
  }
  fake.sources[HOT] = { entities: [T], domains: [], all: false, how: 'options', rule: { kind: 'threshold', entity: T, lower: null, upper: 25, hysteresis: 1 } };
  await ws(page, { type: 'config/entity_registry/update', entity_id: HOT, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, h) => !!(b._model && b._model.nodes.has(h)) || null, HOT), 10000);
  const res = await el(page, async (b, a) => {
    b._src = new Map();  // as after a config change: the replay asks for the rules itself
    // (as a check saved from a run has it since 0.37.2: what it starts from captured, the function's pieces and the sun)
    const x = { k: 'state', id: a.HOT, state: 'on' };
    await fbSeed(b, a.garage, [{ id: 'fbhot1', name: 'Hot when warm', at: Date.now(), start: b._checkCapture(a.garage, { states: b._hass.states, reads: ['sun.sun'], expect: [x] }).start, items: [], steps: [{ op: 'set', id: a.T, state: '26.5' }], answers: [], expect: [x] }]);
    await b._runChecks(a.garage, null, true);
    const r = b._checkResOf(a.garage).get('fbhot1');
    return { ok: r.ok, got: r.res.map((x) => x.got) };
  }, { garage, T, HOT });
  check('0.11.2 a saved check replays a threshold helper following its sensor', res.ok && res.got[0] === 'on', res);
});

// 0.39.0b11 a run was given the rule of every helper the board had looked at so far: what came of a check hung on which functions had
// been open before it (a helper of another one read something the check never captured), and its answer on all of the home's helpers
test('0.39.0b11 What a check is given are its function\'s helpers and what those read in turn, whatever was open before', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  // the garage's own helper goes by another, which goes by a sensor; and a helper of nobody here goes by that sensor too, and by one more
  const HOT = 'binary_sensor.fb_garage_hot', WARMEST = 'sensor.fb_warmest', T = 'sensor.fb_garage_temp', ELSE = 'sensor.fb_house_warmest', YARD = 'sensor.fb_yard_temp', RULED = 'binary_sensor.fb_too_warm';
  for (const [id, platform, st] of [[HOT, 'threshold', 'off'], [WARMEST, 'min_max', '20.0'], [T, 'mqtt', '20'], [ELSE, 'min_max', '21.0'], [YARD, 'mqtt', '21'], [RULED, 'threshold', 'off']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + id, platform, unique_id: id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, translation_key: null, options: {}, aliases: [], modified_at: 0, created_at: 0 });
    await fake.setState(id, st, {});
  }
  const src = (entities, rule) => ({ entities, domains: [], all: false, how: 'options', rule });
  fake.sources[HOT] = src([WARMEST], { kind: 'threshold', entity: WARMEST, lower: null, upper: 25, hysteresis: 1 });
  fake.sources[WARMEST] = src([T], { kind: 'min_max', type: 'max', round: 1, entities: [T] });
  fake.sources[ELSE] = src([T, YARD], { kind: 'min_max', type: 'max', round: 1, entities: [T, YARD] });
  fake.sources[RULED] = src([T], { kind: 'threshold', entity: T, lower: null, upper: 25, hysteresis: 0 });
  fake.sources[T] = Object.assign(src([], { kind: 'mqtt', domain: 'sensor', config: { state_topic: 'garage/temp', unit_of_measurement: '°C' } }), { how: 'mqtt', topics: ['garage/temp'] });
  // (and an automation of the garage names what looks like an entity and is none)
  await addPiece(page, fake, 'automation.fb_garage_note', { alias: 'Garage note', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'sun.sun' }], actions: [{ action: 'notify.notify', data: { message: 'x', entity_id: 'binary_sensor.fb_a__b' } }] }, [garage]);
  const morning = await openFn(page, /morning/i);
  await ws(page, { type: 'config/entity_registry/update', entity_id: ELSE, labels: [morning] });
  await openFn(page, /garage/i);
  await ws(page, { type: 'config/entity_registry/update', entity_id: HOT, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, h) => (b._entMap.get(h) || { labels: [] }).labels.length || null, HOT), 10000);
  const run = (step = { op: 'set', id: T, state: '26.5' }) => el(page, async (b, a) => {
    const x = { k: 'state', id: a.HOT, state: 'on' }, at = Date.now();
    const start = b._checkCapture(a.garage, { states: b._hass.states, reads: ['sun.sun', a.T], expect: [x] }).start;
    delete start[a.WARMEST];
    await fbSeed(b, a.garage, [{ id: 'fbhot2', name: 'Hot by the warmest', at, start, items: [], steps: [a.step], answers: [], expect: [x] }]);
    await b._runChecks(a.garage, null, true);
    const r = b._checkResOf(a.garage).get('fbhot2');
    return { ok: r.ok, unsure: r.unsure || '', got: r.res.map((y) => y.got).join(), rules: Object.keys(r.given).filter((k) => k.startsWith('rule:')).map((k) => k.slice(5)).sort() };
  }, { garage, T, HOT, WARMEST, step });
  const alone = await run();
  await openFn(page, /morning/i);
  await until(() => el(page, (b, e) => (b._model && b._model.nodes.has(e) && b._src.has(e)) || null, ELSE), 10000);
  await openFn(page, /garage/i);
  await until(() => el(page, (b, h) => (b._model && b._model.nodes.has(h)) || null, HOT), 10000);
  const after = await run();
  check('0.39.0b11 a helper that goes by another helper is worked out through it', alone.ok && alone.got === 'on' && alone.rules.join() === [HOT, WARMEST].sort().join(), alone);
  check('0.39.0b11 ... and a helper of another function, looked at before, is no part of it: the same answer, of the same things', JSON.stringify(after) === JSON.stringify(alone), { alone, after });
  // an MQTT entity's rule says which messages it goes by: part of a run that sends one, and of no other (one found again after a start, or
  // described otherwise by its hub, would have every check with it run again)
  const sent = await run({ op: 'mqtt', topic: 'garage/temp', payload: '27' });
  check('0.39.0b11 ... nor what an MQTT entity listens to, but where a message is sent', sent.ok && sent.rules.join() === [HOT, WARMEST, T].sort().join() && !alone.rules.includes(T), { sent, alone });
  // a helper's settings changed in its form: Home Assistant says it went and came back, the integration that what it goes by is to be asked
  // again. Of one this board holds nothing of, nothing is
  const held = () => el(page, (b, h) => [b._src.has(h), b._cfgGen], HOT), was = await held();
  await fake.notifyStore({ what: 'sources', ids: ['sensor.fb_nobodys'], client: '' });
  await page.waitForTimeout(300);
  const still = await held();
  fake.sources[HOT] = src([WARMEST], { kind: 'threshold', entity: WARMEST, lower: null, upper: 30, hysteresis: 1 });
  await fake.notifyStore({ what: 'sources', ids: [HOT, 'sensor.fb_nobodys'], client: '' });
  await until(() => el(page, (b, h) => (((b._src.get(h) || {}).rule || {}).upper === 30) || null, HOT), 10000);
  const higher = await run();
  check('0.39.0b11 a helper\'s settings changed meanwhile: worked out by the new ones, and nothing is asked again for another\'s', was[0] && JSON.stringify(still) === JSON.stringify(was) && !higher.ok && higher.got === 'off', { was, still, higher });
  const asked = [...new Set(fake.calls.filter((c) => c.type === 'functions_board/sources').flatMap((c) => c.msg.entity_ids))], names = await el(page, (b) => JSON.stringify([...b._model.nodes.keys()].concat(b._model.problems.map((p) => p.ref))));
  check('0.39.0b11 only what there is is asked about (one name that is no entity\'s, and Home Assistant refused the question for all)', asked.includes(HOT) && asked.every((k) => fake.states.has(k) || fake.entities.has(k)) && /fb_a__b/.test(names), { odd: asked.filter((k) => !fake.states.has(k) && !fake.entities.has(k)), names: names.slice(0, 600) });
  // what a rule of the function's names is worked out too, for a check and in the sandbox: it stood still there, and the rule went by that
  const ruled = await el(page, async (b, a) => {
    await fbRules(b, a.garage, [{ k: 'apart', id: a.RULED, is: 'on', other: 'input_boolean.garage_auto_close', otherIs: 'on', secs: 0 }]);
    b._src = new Map();
    await b._runChecks(a.garage, null, true);
    const r = b._checkResOf(a.garage).get('fbhot2');
    b._src = new Map(); b._data.ui.sbxIntro = false;
    await b._openSandbox();
    return { check: Object.keys((r && r.given) || {}).filter((k) => k.startsWith('rule:')).map((k) => k.slice(5)).sort(), sandbox: Object.keys((b._sbx && b._sbx.opts && b._sbx.opts.derived) || {}).sort() };
  }, { garage, RULED });
  check('0.39.0b11 ... with what a rule of the function names, in a check as in the sandbox', ruled.check.join() === [HOT, RULED, WARMEST].sort().join() && ruled.sandbox.join() === [HOT, RULED, WARMEST, T].sort().join(), ruled);
});

test('0.39.0b16 What follows something in the sandbox: a thermostat that turns what the function reads, what a template switch does, and a person who draws no arrow', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  // a thermostat nothing names, on a heater of the garage's and on another; a switch of its own actions; a person who is where their phone is
  const DEN = 'climate.fb_den', FAR = 'climate.fb_far', HEATER = 'input_boolean.fb_heater', WARM = 'sensor.fb_den', SHOWN = 'switch.fb_shown', PAIR = 'light.fb_pair', SAM = 'person.fb_sam', PHONE = 'device_tracker.fb_phone';
  // (one written in YAML with no id of its own isn't in the registry)
  for (const [id, platform, st] of [[DEN, '', 'heat'], [FAR, 'generic_thermostat', 'heat'], [HEATER, 'input_boolean', 'off'], [WARM, 'mqtt', '20'], [SHOWN, 'template', 'off'], [PAIR, 'group', 'off'], [SAM, 'person', 'home'], [PHONE, 'mobile_app', 'home']]) {
    if (platform) fake.entities.set(id, { entity_id: id, id: 'fbid' + id, platform, unique_id: id, labels: id === SAM ? [garage] : [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, translation_key: null, options: {} });
    await fake.setState(id, st, id === DEN || id === FAR ? { hvac_modes: ['off', 'heat'], temperature: 20, current_temperature: 20, min_temp: 7, max_temp: 35, supported_features: 385 } : {});
  }
  const src = (entities, rule) => ({ entities, domains: [], all: false, how: 'helper', rule }), LIGHTS = ['light.fb_a', 'light.fb_b'];
  const den = (id, heater) => src([heater, WARM], { kind: 'entry', domain: 'generic_thermostat', id, title: id, version: [1, 1], options: { name: id, heater, target_sensor: WARM, ac_mode: false, cold_tolerance: 0.3, hot_tolerance: 0.3 }, entities: [heater, WARM], keeps: true });
  fake.sources[DEN] = den('fb_den', HEATER); fake.sources[FAR] = den('fb_far', 'switch.fb_elsewhere');
  fake.sources[SHOWN] = src([], { kind: 'templated', with: { turn_on: [{ action: 'light.turn_on', target: { entity_id: PAIR } }], turn_off: [{ action: 'light.turn_off', target: { entity_id: PAIR } }] }, keeps: true });
  fake.sources[PAIR] = src(LIGHTS, { kind: 'group', entities: LIGHTS, all: false });
  for (const id of LIGHTS) await fake.setState(id, 'off', { supported_color_modes: ['onoff'], color_mode: null, supported_features: 0 });
  fake.sources[SAM] = src([PHONE], { kind: 'person', id: 'sam', entities: [PHONE] });
  await addPiece(page, fake, 'automation.fb_heater_on', { alias: 'Heater on', mode: 'single', triggers: [{ trigger: 'state', entity_id: HEATER, to: 'on' }, { trigger: 'state', entity_id: SAM }], actions: [{ action: 'switch.turn_on', target: { entity_id: SHOWN } }] }, [garage]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, id) => (b._model && b._model.nodes.has(id) && b._src.has(id)) || null, SAM), 10000);
  const got = await el(page, async (b, a) => {
    b._data.ui.sbxIntro = false;
    await b._openSandbox();
    const e = b._sbx.eng, derived = Object.keys(b._sbx.opts.derived).sort(), drawn = b._model.nodes.has(a.PHONE);
    await e.userSet(a.WARM, '15');
    return { derived, drawn, is: [a.HEATER, a.SHOWN, a.PAIR, a.LIGHTS[1]].map((x) => (e.get(x) || {}).state).join(), dim: [a.HEATER, a.SHOWN, a.PAIR].filter((x) => e.dim[x]) };
  }, { WARM, HEATER, SHOWN, PAIR, LIGHTS, PHONE });
  check('0.39.0b16 a thermostat that turns something of the function\'s is in its sandbox, named there or not, and no other thermostat', got.derived.includes(DEN) && !got.derived.includes(FAR), got);
  check('0.39.0b16 ... and it gets cold: the heater goes on, and what that starts tells a template switch, whose own actions are done', got.is === 'on,on,on,on' && !got.dim.length, got);
  check('0.39.0b16 a person follows their phone in the sandbox, and the board draws no arrow for it', got.derived.includes(SAM) && !got.drawn, got);
});

test('0.11.2 the sandbox, whole home: the automations outside the function that its changes reach run too', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  // outside the garage function: one the door reaches, one that reaches, and one nothing in it reaches
  await fake.setState('input_boolean.fb_porch', 'off', { friendly_name: 'Porch light on' });
  await fake.setState('input_boolean.fb_porch2', 'off', { friendly_name: 'Porch counted' });
  await fake.setState('input_boolean.fb_far', 'off', { friendly_name: 'Far away' });
  await addPiece(page, fake, 'automation.fb_porch_door', { alias: 'Porch with the garage door', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_porch' } }] });
  await addPiece(page, fake, 'automation.fb_porch_next', { alias: 'After the porch', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'input_boolean.fb_porch', to: 'on' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_porch2' } }] });
  // one that starts from what the function only reads, never changes or fires itself (the timer's finished event)
  await fake.setState('input_boolean.fb_timer_note', 'off', { friendly_name: 'Timer noted' });
  await addPiece(page, fake, 'automation.fb_timer_note', { alias: 'Note the timer', mode: 'single', triggers: [{ trigger: 'event', event_type: 'timer.finished' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_timer_note' } }] });
  await addPiece(page, fake, 'automation.fb_far', { alias: 'Far away', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'input_boolean.fb_far', to: 'on' }], conditions: [], actions: [{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.fb_far' } }] });
  await fake.idle(400);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  // the intro offers it
  check('0.11.2 the sandbox\'s intro offers whole home', await fbq(page, '.modal input[name="sbxwhole"]').count() === 1);
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  check('0.11.2 off by default: only the function\'s own run', (await D((b) => b._sbx.outside.size)) === 0);
  await D((b) => { const c = b._$.drawer.querySelector('.sbwhole'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => D((b) => (b._sbx && b._sbx.outside.size) || null), 10000);
  await settle();
  const got = await D((b) => ({ out: [...b._sbx.outside].sort(), kept: b._data.ui.sbxWhole, note: b._sbx.eng.log.filter((e) => e.kind === 'note').map((e) => e.text).join(' | '), row: b._$.drawer.querySelector('.sbctl').innerText }));
  check('0.11.2 whole home takes the automations the door reaches, and the ones those reach, not the rest', got.out.join() === 'automation.fb_porch_door,automation.fb_porch_next,automation.fb_timer_note', got.out);
  check('0.11.2 ... including one that starts from what the function only reads (an event it listens to)', got.out.includes('automation.fb_timer_note'), got.out);
  check('0.11.2 ... says so when it starts, and in its row; the choice is kept with your display settings', /Whole home: 3 automations outside this function run too.*Porch with the garage door/.test(got.note) && /3 automations outside/.test(got.row) && got.kept === true, got);
  const open = async () => { await D((b) => { const s = b._$.drawer.querySelector('.sbent'); s.value = 'cover.garage_door'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); const v = b._$.drawer.querySelector('.sbval-sel'); v.value = 'open'; v.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }); await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle(); };
  await open();
  const after = await D((b) => ({ p: b._sbx.eng.get('input_boolean.fb_porch').state, p2: b._sbx.eng.get('input_boolean.fb_porch2').state, real: b._hass.states['input_boolean.fb_porch'].state,
    ghosts: [...b._$.flow.querySelectorAll('.ghost')].map((x) => x.textContent), cov: (() => { b._sbx.cov = { running: false, n: 0, engs: [] }; b._sbx.covMine = true; const l = b._sbxCovList(); return l.length > 0 && l.every((x) => !/fb_porch/.test(x.id)); })() }));
  check('0.11.2 opening the door runs both outside automations, in the sandbox only', after.p === 'on' && after.p2 === 'on' && after.real === 'off', after);
  check('0.11.2 ... shown beside the board as not on it, and left out of the function\'s coverage', after.ghosts.some((t) => /Porch with the garage door/.test(t)) && after.cov, after);
  // a check saved in whole home replays the outside automations it had
  const rec = await D((b) => b._sbx.rec.items.filter((k) => /fb_porch/.test(k)).sort());
  check('0.11.2 what you did keeps the outside automations that took part, for a saved check', rec.join() === 'automation.fb_porch_door,automation.fb_porch_next', rec);
  await D((b) => { const c = b._$.drawer.querySelector('.sbwhole'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => D((b) => (b._sbx && b._sbx.outside.size === 0 && !b._data.ui.sbxWhole) || null), 10000);
  check('0.11.2 turning it off starts again with the function alone', true);
});

test('0.11.2 saved checks: edit one (name, step order and values, what it expects), share it as text, import one', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const D = (fn, arg) => el(page, fn, arg);
  await D((b, label) => fbSeed(b, label, [{ id: 'fbck1', name: 'Door left open', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [],
      steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }],
      expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }, { k: 'ran', id: 'automation.garage_start_open_timer' }] }]), garage);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  // (0.37.0: the sandbox's checks are a tab of their own; a check's Edit, Share and Delete are in its menu)
  const chkMenu = async (act) => { await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click(); await fbq(page, '.drawer .sbchk [data-act="chk-more"]').first().click(); await fbq(page, `.menu [data-act="${act}"]`).click(); };
  await chkMenu('chk-edit');
  // the set step up, its value changed; the time step's seconds changed; one expectation out, one added
  await fbq(page, '.modal [data-act="chk-st-up"][data-i="1"]').click();
  const first = await fbq(page, '.modal .cked li >> nth=0').innerText();
  check('0.11.2 Earlier moves a step up', /Garage Door/.test(first), first);
  await D((b) => { const m = b._$.modal; const v = (sel, x) => { const i = m.querySelector(sel); if (i) i.value = x; }; v('input[data-ckst="0"]', 'opening'); v('input[data-ckst="1"]', '120'); });
  await fbq(page, '.modal [data-act="chk-x-del"][data-i="1"]').click();
  await D((b) => { const m = b._$.modal; m.querySelector('select[name="ckxk"]').value = 'state'; m.querySelector('select[name="ckxid"]').value = 'cover.garage_door'; m.querySelector('input[name="ckxs"]').value = 'opening'; });
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  // adding a run expectation on something that doesn't run says so
  await D((b) => { const m = b._$.modal; m.querySelector('select[name="ckxk"]').value = 'ran'; m.querySelector('select[name="ckxid"]').value = 'cover.garage_door'; });
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  const said = await fbq(page, '.modal .dval').innerText();
  check('0.11.2 an expectation that something runs needs an automation or a script', /Only an automation or a script runs/.test(said), said);
  // typed last, so only saving reads it
  await fbq(page, '.modal .ckdlg input[name="ckname"]').fill('Door open, timer on');
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  // (the dialog closes once it is saved)
  await until(() => D((b) => b._$.modal.hidden || null), 8000);
  const c = await D((b, label) => JSON.parse(JSON.stringify(b._checksOf(label)[0])), garage);
  check('0.11.2 editing keeps the check (same id) with the new name, step order and values, and expectations', c.id === 'fbck1' && c.name === 'Door open, timer on'
    && c.steps[0].op === 'set' && c.steps[0].state === 'opening' && c.steps[1].op === 'advance' && c.steps[1].ms === 120000
    && c.expect.length === 2 && c.expect[0].k === 'state' && c.expect[0].id === 'timer.garage_open' && c.expect[1].id === 'cover.garage_door' && c.expect[1].state === 'opening', c);
  // share: the check as text, without its id
  await chkMenu('chk-export');
  const text = await fbq(page, '.modal textarea.ckjson').inputValue();
  const o = JSON.parse(text);
  check('0.11.2 Share gives the check as text, marked as one, without its id', o.functions_board_check === 1 && !('id' in o) && o.name === 'Door open, timer on' && o.steps.length === 2, o);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // import: what was shared comes back as a new check; something else doesn't
  await fbq(page, '.drawer .sbchk [data-act="chk-import"]').click();
  await fbq(page, '.modal textarea.ckjson').fill('{"name": "not one"}');
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  const bad = await fbq(page, '.modal .dval').innerText();
  check('0.11.2 Import refuses text that isn\'t a shared check', /isn't a check copied with Share/.test(bad), bad);
  await fbq(page, '.modal textarea.ckjson').fill(text.replace('Door open, timer on', 'From a friend'));
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  await until(() => D((b) => b._$.modal.hidden || null), 8000);
  const list = await D((b, label) => b._checksOf(label).map((x) => ({ id: x.id, name: x.name, steps: x.steps.length })), garage);
  check('0.11.2 ... and adds a shared one as a new check with its own id', list.length === 2 && list[1].name === 'From a friend' && list[1].id !== 'fbck1' && list[1].steps === 2, list);
  const rows = await fbq(page, '.drawer .sbchk').innerText();
  check('0.11.2 ... listed with the others', /From a friend/.test(rows) && /Door open, timer on/.test(rows), rows);
});

test('0.11.2 the sandbox: replay a period from history, and how it compares with what really happened', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const iso = (ms) => new Date(ms).toISOString();
  let asked = null;
  // the door opened an hour in; the open timer's automation ran then; the closed one ran at two hours in, which the
  // sandbox can't (nothing closes the door here)
  fake.history = (from, to, ids) => {
    asked = asked || [];
    asked.push(ids);
    const H = 3600e3;
    return {
      'cover.garage_door': [{ s: 'closed', a: { friendly_name: 'Garage Door' }, lu: from / 1000 }, { s: 'open', lu: (from + H) / 1000 }],
      'automation.garage_start_open_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }, { s: 'on', a: { last_triggered: iso(from + H) }, lu: (from + H) / 1000 }],
      'automation.garage_closed_stop_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }, { s: 'on', a: { last_triggered: iso(from + 2 * H) }, lu: (from + 2 * H) / 1000 }],
    };
  };
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  await D((b) => { const s = b._$.drawer.querySelector('.sbhist'); s.value = 'h6'; });
  const t0 = Date.now();
  await fbq(page, '.drawer [data-act="sbx-history"]').click();
  await until(() => D((b) => (b._sbx && b._sbx.hist && !b._sbx.busy) || null), 20000);
  const r = await D((b) => ({ at: b._sbx.rec.at, steps: b._sbx.rec.steps, door: b._sbx.eng.get('cover.garage_door').state, real: b._hass.states['cover.garage_door'].state,
    pane: (b._$.drawer.querySelector('.sbhp') || {}).innerText || '', cmp: b._sbx.hist.cmp.map((x) => [x.id, x.same]) }));
  check('0.11.2 a replay asks Home Assistant\'s history for what the function reads and its automations', !!asked && asked.flat().includes('cover.garage_door') && asked.flat().includes('automation.garage_start_open_timer'), asked);
  check('0.11.2 ... starts from the home six hours ago and replays the door opening, in the sandbox only', Math.abs(r.at - (t0 - 6 * 3600e3)) < 120e3 && r.steps.some((x) => x.op === 'set' && x.id === 'cover.garage_door' && x.state === 'open') && r.door === 'open' && r.real !== 'open', r);
  check('0.11.2 ... says how many real changes it replayed, and over what time', /Replayed 1 real change from/.test(r.pane), r.pane);
  check('0.11.2 ... the open timer\'s automation ran when it did in your home', r.cmp.some(([id, same]) => id === 'automation.garage_start_open_timer' && same) && /The same as in your home:.*Garage: start open timer/.test(r.pane), r);
  check('0.11.2 ... and the one that ran in your home but not here is listed, with when', r.cmp.some(([id, same]) => id === 'automation.garage_closed_stop_timer' && !same) && /Garage: closed, stop timer ran 1× in your home and 0× here/.test(r.pane), r.pane);
  // what was replayed can be kept as a check
  check('0.11.2 ... and can be saved as a check (Save as a check is on)', await D((b) => !b._$.drawer.querySelector('[data-act="chk-save"]').disabled));
});

test('0.39.2 the sandbox: a recorded day with much in it is played in a few questions, and gone back in as the one thing it was', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  fake.history = (from) => ({ 'cover.garage_door': Array.from({ length: 120 }, (_, i) => ({ s: i % 2 ? 'open' : 'closed', ...(i ? {} : { a: { friendly_name: 'Garage Door' } }), lu: from / 1000 + i * 170 })) });
  let asked = 0;
  const ws0 = fake.ws;
  fake.ws = async (m) => { if (m.type === 'functions_board/bench') asked += m.plays.length; return ws0.call(fake, m); };
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  await el(page, (b) => { b._$.drawer.querySelector('.sbhist').value = 'h6'; });
  asked = 0;
  await fbq(page, '.drawer [data-act="sbx-history"]').click();
  await until(() => el(page, (b) => (b._sbx && b._sbx.hist && !b._sbx.busy) || null), 30000);
  const got = () => el(page, (b) => ({ sets: b._sbx.rec.steps.filter((x) => x.op === 'set').length, door: b._sbx.eng.shown('cover.garage_door').state, acts: (b._sbx.acts || []).length, failed: b._sbx.failed || '' })), r = Object.assign({ asked }, await got());
  check('0.39.2 a recorded day is played in a few questions (it was one for every change)', r.asked <= 4 && r.sets === 119 && r.door === 'open' && r.acts === 1, r);
  asked = 0;
  await el(page, (b) => b._sbxRewind(b._sbx.rec.steps.length));
  const r2 = Object.assign({ asked }, await got());
  check('0.39.2 ... and played again it is one thing still, in as few', r2.asked <= 4 && r2.sets === 119 && r2.door === 'open' && r2.acts === 1 && !r2.failed, r2);
});

test('0.11.2 the sandbox: a notification\'s buttons to press, and the messages Zigbee2MQTT and Frigate send', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // in the garage: a notification with a button, the automation that answers it, a Zigbee2MQTT button and Frigate
  await addPiece(page, fake, 'automation.fb_ask_close', { alias: 'Ask to close', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [],
    actions: [{ action: 'notify.mobile_app_phone', data: { message: 'The garage is open', data: { actions: [{ action: 'FB_CLOSE_GARAGE', title: 'Close it' }, { action: 'URI', title: 'Open the app', uri: '/lovelace' }] } } }] });
  await addPiece(page, fake, 'automation.fb_on_close', { alias: 'Close when asked', mode: 'single', triggers: [{ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'FB_CLOSE_GARAGE' } }], conditions: [], actions: [{ action: 'script.close_garage' }] });
  await addPiece(page, fake, 'automation.fb_z2m', { alias: 'Garage button', mode: 'single', triggers: [{ trigger: 'mqtt', topic: 'zigbee2mqtt/garage_button', payload: 'single', value_template: '{{ value_json.action }}' }], conditions: [], actions: [{ action: 'script.close_garage' }] });
  await addPiece(page, fake, 'automation.fb_frigate', { alias: 'Someone at the garage', mode: 'single', triggers: [{ trigger: 'mqtt', topic: 'frigate/events' }], conditions: [], actions: [] });
  for (const id of ['automation.fb_ask_close', 'automation.fb_on_close', 'automation.fb_z2m', 'automation.fb_frigate']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_on_close')) || null), 10000);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const opts = await D((b) => [...(b._$.drawer.querySelector('.sbnact') || { options: [] }).options].map((o) => [o.value, o.textContent]));
  check('0.11.2 the Notification row lists the buttons the function would put on one (not a link button)', opts.length === 1 && opts[0][0] === 'FB_CLOSE_GARAGE' && /Close it/.test(opts[0][1]), opts);
  // the door open in the sandbox, then the button pressed: the answering automation closes it
  await D((b) => b._sbx.eng.userSet('cover.garage_door', 'open')); await settle();
  await fbq(page, '.drawer [data-act="sbx-nact"]').click(); await settle();
  const after = await D((b) => ({ door: b._sbx.eng.get('cover.garage_door').state, ran: b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.fb_on_close'), step: b._sbx.rec.steps[b._sbx.rec.steps.length - 1] }));
  check('0.11.2 pressing it fires the phone\'s event: the automation answering it runs and closes the door', after.ran && /clos/.test(after.door) && after.step.op === 'event' && after.step.type === 'mobile_app_notification_action' && after.step.data.action === 'FB_CLOSE_GARAGE', after);
  // the MQTT row: Zigbee2MQTT's action as the JSON it sends; Frigate's events
  const pays = async (topic) => D((b, t) => { const d = b._$.drawer; const f = d.querySelector('.sbtop-sel'); if (f) { f.value = t; f.dispatchEvent(new Event('change', { bubbles: true, composed: true })); } b._sbxPayloads(); return [...d.querySelector('.sbpay-sel').options].map((o) => [o.value, o.textContent]); }, topic);
  const z = await pays('zigbee2mqtt/garage_button');
  check('0.11.2 a Zigbee2MQTT button\'s action is suggested as the JSON it sends', z.some(([v]) => v === '{"action":"single"}'), z);
  const fr = await pays('frigate/events');
  check('0.11.2 Frigate\'s events are suggested: a person, a car, gone', fr.filter(([, l]) => /What it sends/.test(l)).length === 3 && fr.some(([v]) => /"label":"person"/.test(v)), fr);
});

test('0.13.0 the sandbox\'s Press row: every trigger of the function\'s devices, with its choices; an MQTT one sent as its message', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // the test home's Hall remote (MQTT) and scene keypad (Z-Wave), as recorded (tests/board/capture.js: devTrig)
  const remote = fake.devices.find((d) => d.name === 'Hall remote').id, keypad = fake.devices.find((d) => d.name === 'Scene keypad').id;
  const scene2 = { trigger: 'device', device_id: keypad, domain: 'zwave_js', type: 'event.value_notification.central_scene', property: 'scene', property_key: '002', endpoint: 0, command_class: 91, subtype: 'Endpoint 0 Scene 002' };
  await addPiece(page, fake, 'automation.fb_remote_on', { alias: 'Garage: remote on', mode: 'single', triggers: [{ trigger: 'device', domain: 'mqtt', device_id: remote, type: 'button_short_press', subtype: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] });
  await addPiece(page, fake, 'automation.fb_keypad_held', { alias: 'Garage: keypad 2 held', mode: 'single', triggers: [Object.assign({ value: 2 }, scene2)], conditions: [], actions: [{ action: 'input_boolean.toggle', target: { entity_id: 'input_boolean.vacation_mode' } }] });
  for (const id of ['automation.fb_remote_on', 'automation.fb_keypad_held']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_remote_on') && b._model.nodes.has('automation.fb_keypad_held')) || null), 10000);
  fake.calls.length = 0;
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbpress').waitFor({ timeout: 10000 });
  const asked = fake.calls.filter((c) => /^(device_automation|mqtt\/device)/.test(c.type)).map((c) => c.type + ':' + (c.msg.device_id || (c.msg.trigger || {}).device_id));
  check('0.13.0 the board asks for the devices\' triggers, their choices, and the MQTT one\'s discovery configs', asked.includes('device_automation/trigger/list:' + remote) && asked.includes('device_automation/trigger/list:' + keypad)
    && asked.some((x) => x === 'device_automation/trigger/capabilities:' + keypad) && asked.includes('mqtt/device/debug_info:' + remote) && !asked.includes('mqtt/device/debug_info:' + keypad), asked);
  const groups = await fbq(page, '.drawer .sbpress').evaluate((s) => [...s.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  check('0.13.0 the Press row: what the automations use, then the devices\' other triggers', groups.length === 2 && groups[0][1].includes('Hall remote: button short press · on') && groups[0][1].includes('Scene keypad: central scene · Endpoint 0 Scene 002 · KeyHeldDown')
    && groups[1][1].includes('Scene keypad: central scene · Endpoint 0 Scene 003') && groups[1][1].includes('Hall remote: button long press · off'), groups);
  check('0.13.0 a trigger the automations use has no choices left to pick', await fbq(page, '.drawer .sbpressx').evaluate((x) => x.hidden));
  await fbq(page, '.drawer .sbpress').selectOption({ label: 'Scene keypad: central scene · Endpoint 0 Scene 002' }, { timeout: 5000 });
  check('0.13.0 one of the device\'s own: its choices beside it', (await fbq(page, '.drawer .sbpressx select option').allTextContents()).join() === 'KeyPressed,KeyReleased,KeyHeldDown,KeyPressed2x,KeyPressed3x');
  const settle = () => until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const ran = (id) => el(page, (b, k) => b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === k).length, id);
  await fbq(page, '.drawer .sbpressx select').selectOption({ label: 'KeyReleased' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  check('0.13.0 released: the automation waiting for held doesn\'t start', (await ran('automation.fb_keypad_held')) === 0);
  await fbq(page, '.drawer .sbpressx select').selectOption({ label: 'KeyHeldDown' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  check('0.13.0 held: it starts, and the step is kept with the choice for a check', (await ran('automation.fb_keypad_held')) === 1 && await el(page, (b) => JSON.parse(b._sbx.rec.steps[b._sbx.rec.steps.length - 1].key).value === 2));
  await fbq(page, '.drawer .sbpress').selectOption({ label: 'Hall remote: button short press · on' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  const m = await el(page, (b) => b._sbx.eng.log.filter((e) => e.kind === 'mqtt').map((e) => e.text + ' ' + e.payload));
  check('0.13.0 the remote\'s button: sent as its discovered message, which starts the automation on it', JSON.stringify(m) === '["fbtest/hall_remote/action on_single"]' && (await ran('automation.fb_remote_on')) === 1, m);
  check('0.13.0 the Press row: no errors, and nothing sent that changes anything', page.logs.length === 0 && !fake.calls.some((c) => c.kind === 'svc' || /^(call_service|fire_event|execute_script)$/.test(c.type)), page.logs);
});

test('0.13.0 the sandbox\'s Z-Wave row: a value the automations listen for, reported with one of its states; what shows it follows', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // the test home's Z-Wave lock, as recorded (tests/board/capture.js: zwave)
  const lock = fake.devices.find((d) => d.name === 'Front door lock').id, LOCK = 'lock.entry_front_door_lock', JAM = 'binary_sensor.entry_front_door_lock_lock_jammed';
  await addPiece(page, fake, 'automation.fb_lock_secured', { alias: 'Garage: lock secured', mode: 'single', triggers: [{ trigger: 'zwave_js.value_updated', device_id: lock, command_class: 98, property: 'currentMode', to: 'Secured' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] });
  await addPiece(page, fake, 'automation.fb_lock_jammed', { alias: 'Garage: lock jammed', mode: 'single', triggers: [{ trigger: 'state', entity_id: JAM, to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch_light' } }] });
  for (const id of ['automation.fb_lock_secured', 'automation.fb_lock_jammed']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_lock_secured') && b._model.nodes.has('automation.fb_lock_jammed')) || null), 10000);
  fake.calls.length = 0;
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  check('0.13.0 the board asks for the lock\'s values', fake.calls.some((c) => c.type === 'functions_board/zwave_values' && c.msg.device_id === lock));
  const row = (await fbq(page, '.drawer .sbzw').count()) > 0;
  const groups = !row ? [] : await fbq(page, '.drawer .sbzw').evaluate((s) => [...s.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  check('0.13.0 the Z-Wave row: the value the automation listens for first, then the device\'s others', row && groups.length === 2 && JSON.stringify(groups[0][1]) === JSON.stringify(['Front door lock: Current lock mode · Door Lock']) && groups[1][1].includes('Front door lock: Lock state · Notification'), groups);
  if (!row) return;
  const vals = await fbq(page, '.drawer .sbzwv-sel option').allTextContents();
  check('0.13.0 ... with its states to report, the one it has now marked', vals.includes('Secured') && vals.some((x) => /Unsecured/.test(x) && /now/i.test(x)), vals);
  const settle = () => until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  await fbq(page, '.drawer .sbzwv-sel').selectOption({ label: 'Secured' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-zw"]').click(); await settle();
  const r = await el(page, (b, a) => ({ lock: b._sbx.eng.get(a.LOCK).state, ran: b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === 'automation.fb_lock_secured').length, step: b._sbx.rec.steps[b._sbx.rec.steps.length - 1] }), { LOCK });
  check('0.13.0 Secured reported: the automation on it starts, the lock is locked, and the step is kept for a check', r.ran === 1 && r.lock === 'locked' && r.step.op === 'zwave' && r.step.value === 255, r);
  await fbq(page, '.drawer .sbzw').selectOption({ label: 'Front door lock: Lock state · Notification' }, { timeout: 5000 });
  await fbq(page, '.drawer .sbzwv-sel').selectOption({ label: 'Lock jammed' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-zw"]').click(); await settle();
  const j = await el(page, (b, a) => ({ jam: b._sbx.eng.get(a.JAM).state, ran: b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.fb_lock_jammed'), ev: b._sbx.eng.log.filter((e) => e.kind === 'event').map((e) => e.text) }), { JAM });
  check('0.13.0 Lock jammed reported: its binary sensor on, and the automation on that starts (a state: no Notification event, as in Z-Wave JS)', j.jam === 'on' && j.ran && !j.ev.includes('zwave_js_notification'), j);
  check('0.13.0 the Z-Wave row: no errors, and nothing sent that changes anything', page.logs.length === 0 && !fake.calls.some((c) => c.kind === 'svc' || /^(call_service|fire_event|execute_script)$/.test(c.type)), page.logs);
});

test('0.13.1 the sandbox\'s controls in sections under headers, each folded away and kept so', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  const secs = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.sbctl .sbsec')].map((s) => {
    const h = s.querySelector('.sbsech button');
    return { k: h.dataset.k, head: h.textContent.trim(), open: h.getAttribute('aria-expanded'), hidden: s.querySelector('.sbsecb').hidden, rows: [...s.querySelectorAll('.sbl')].map((x) => x.textContent), off: h.disabled };
  }));
  let s = await secs();
  check('0.13.1 five sections, each under its header', s.map((x) => x.head).join('|') === 'Change something|Send an event|Run and replay|Time|Settings', s);
  const rows = Object.fromEntries(s.map((x) => [x.k, x.rows.join(',')]));
  check('0.13.1 ... each holding its own rows', rows.change === 'Set' && rows.events === 'Event' && rows.run === 'Run,What if,Replay' && rows.time === 'Clock,Jump to' && rows.setup === 'Device,Home,Edit,Debug', rows);
  check('0.13.1 ... all open at first', s.every((x) => x.open === 'true' && !x.hidden), s);
  const runs = await el(page, (b) => [...b._$.drawer.querySelector('.sbrun').options].map((o) => o.value));
  await fbq(page, '.drawer .sbrun').selectOption(runs[runs.length - 1]);
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  s = await secs();
  const run = s.find((x) => x.k === 'run');
  check('0.13.1 its header folds a section away (said to a screen reader too)', run.open === 'false' && run.hidden && s.filter((x) => x.k !== 'run').every((x) => !x.hidden), s);
  check('0.13.1 ... kept with your own display settings', JSON.stringify(await el(page, (b) => b._data.ui.sbxShut)) === '["run"]');
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  check('0.13.1 ... opened again, the pick in it as it was', (await el(page, (b) => [b._$.drawer.querySelector('#sbsecb-run').hidden, b._$.drawer.querySelector('.sbrun').value, b._data.ui.sbxShut])).join() === [false, runs[runs.length - 1], undefined].join());
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  await el(page, (b) => { b._renderSbxCtl(); b._sbx.busy = true; b._renderSbx(); });
  s = await secs();
  check('0.13.1 ... still folded when the controls are drawn again', s.find((x) => x.k === 'run').hidden, s);
  check('0.13.1 the headers still work while a run is busy', s.every((x) => !x.off), s);
  await el(page, (b) => { b._sbx.busy = false; b._renderSbx(); });
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  s = await secs();
  check('0.13.1 ... and opens again', !s.find((x) => x.k === 'run').hidden && (await el(page, (b) => b._data.ui.sbxShut)) === undefined, s);
  check('0.13.1 sandbox sections: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 the sandbox closed while it still reads leaves no mark on the board; opened again, the new one is the one that opens', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // what the sandbox reads (its devices' triggers) answers when the test says, as on a slow home
  await el(page, (b) => { const o = b._devTrigs.bind(b); window.__fbHold = []; window.__fbDevTrigs = b._devTrigs; b._devTrigs = (ids) => new Promise((r) => window.__fbHold.push(r)).then(() => o(ids)); });
  await el(page, (b) => { b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 1 || null), 8000);
  await el(page, (b) => b._closeDrawer());
  await page.evaluate(() => window.__fbHold.shift()());
  await page.waitForTimeout(500);
  const left = await el(page, (b) => ({ cls: b._$.board.classList.contains('sbx'), pill: !b._$.sbxpill.hidden, sbx: !!b._sbx }));
  check('0.16.2 the sandbox closed while it still reads: no sandbox mark is left on the board', !left.cls && !left.pill && !left.sbx, left);
  // opened, closed and opened again while the first still reads; the second answers first
  await el(page, (b) => { b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 1 || null), 8000);
  await el(page, (b) => { b._closeDrawer(); b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 2 || null), 8000);
  await page.evaluate(() => window.__fbHold.pop()());
  await until(() => el(page, (b) => (b._sbxOn() ? true : null)), 8000);
  await el(page, (b) => { window.__fbSecond = b._sbx; });
  await page.evaluate(() => window.__fbHold.shift()());
  await page.waitForTimeout(500);
  const now = await el(page, (b) => ({ same: b._sbx === window.__fbSecond, on: b._sbxOn(), pill: !b._$.sbxpill.hidden }));
  check('0.16.2 ... opened again while the first still reads: the second is the sandbox that opens, and it stays', now.same && now.on && now.pill, now);
  await el(page, (b) => { b._devTrigs = window.__fbDevTrigs; b._closeDrawer(); });
  check('0.16.2 the sandbox closed while it reads: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 phone: Sandbox with every section expanded and overflowing panels (Runs, Debug, Versions, Problems) scroll above the bottom bar', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await page.setViewportSize({ width: 412, height: 860 });
  await page.waitForTimeout(800);

  // 1. Sandbox: open and expand every control section
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await el(page, (b) => {
    b._$.drawer.querySelectorAll('.sbsech button[aria-expanded="false"]').forEach((btn) => btn.click());
  });
  await page.waitForTimeout(200);
  const sbxInfo = await el(page, (b) => {
    const d = b._$.drawer, t = b._$.tools, ctl = d.querySelector('.sbctl'), dbg = d.querySelector('.dbg');
    const dr = d.getBoundingClientRect(), tr = t.getBoundingClientRect();
    const visibleChildren = [...dbg.children].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
    const lastBottom = visibleChildren.length ? Math.max(...visibleChildren.map((c) => c.getBoundingClientRect().bottom)) : 0;
    const beforeScroll = ctl.scrollTop;
    ctl.scrollTop = 120;
    const afterScroll = ctl.scrollTop;
    ctl.scrollTop = 0;
    return {
      drawerBottom: Math.round(dr.bottom), toolsTop: Math.round(tr.top), lastBottom: Math.round(lastBottom),
      scrollH: ctl.scrollHeight, clientH: ctl.clientHeight, beforeScroll, afterScroll,
      overflowY: getComputedStyle(ctl).overflowY, drawerOverflow: getComputedStyle(d).overflow,
    };
  });
  check('0.19.0 phone Sandbox: with every section expanded, controls scroll and the last element stays above the bottom bar',
    sbxInfo.drawerBottom <= sbxInfo.toolsTop + 1 && sbxInfo.lastBottom <= sbxInfo.toolsTop + 1
    && sbxInfo.scrollH > sbxInfo.clientH && sbxInfo.afterScroll > sbxInfo.beforeScroll
    && sbxInfo.drawerOverflow === 'hidden', sbxInfo);
  await fbq(page, '.drawer [data-act="close"]').click();

  // 2. Runs, Debug, Versions, Problems with overflowing content all scroll inside the drawer above the bottom bar
  const checkPanel = async (openFnCall, scrollerSel) => el(page, (b, [sel]) => {
    const d = b._$.drawer, t = b._$.tools, sc = d.querySelector(sel);
    if (!sc) return { missing: sel };
    const filler = document.createElement('div');
    filler.style.cssText = 'height:1800px;flex:none';
    filler.className = 'fb-test-filler';
    sc.appendChild(filler);
    const dr = d.getBoundingClientRect(), tr = t.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    sc.scrollTop = 120;
    const moved = sc.scrollTop;
    filler.remove();
    return { drawerBottom: Math.round(dr.bottom), toolsTop: Math.round(tr.top), scBottom: Math.round(sr.bottom), moved };
  }, [scrollerSel]);

  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer .dtl').waitFor({ timeout: 5000 });
  const dbgInfo = await checkPanel(null, '.dtl');
  check('0.19.0 phone History panel scrolls above the bottom bar when overflowing',
    dbgInfo.drawerBottom <= dbgInfo.toolsTop + 1 && dbgInfo.scBottom <= dbgInfo.toolsTop + 1 && dbgInfo.moved > 0, dbgInfo);

  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vers').waitFor({ timeout: 5000 });
  const verInfo = await checkPanel(null, '.vers');
  check('0.19.0 phone Versions panel scrolls above the bottom bar when overflowing',
    verInfo.drawerBottom <= verInfo.toolsTop + 1 && verInfo.scBottom <= verInfo.toolsTop + 1 && verInfo.moved > 0, verInfo);

  await el(page, (b) => b._openProblems(b._data.ui.current));
  await fbq(page, '.drawer .probs').waitFor({ timeout: 5000 });
  const probInfo = await checkPanel(null, '.probs');
  check('0.19.0 phone Problems panel scrolls above the bottom bar when overflowing',
    probInfo.drawerBottom <= probInfo.toolsTop + 1 && probInfo.scBottom <= probInfo.toolsTop + 1 && probInfo.moved > 0, probInfo);

  check('0.19.0 phone panels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 the sandbox's controls on the scale: section titles in sentence case (not small caps), each control's label
// above it, its actions buttons (not chips); the controls take half the drawer at most, so the timeline keeps room
test('0.21.0 Sandbox controls: sentence-case sections, labels above, buttons, half the drawer at most', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbsec').first().waitFor({ timeout: 8000 });
  const c = await el(page, (b) => {
    const d = b._$.drawer, h = d.querySelector('.sbsech button'), l = d.querySelector('.sbctl .sbl'), row = l.parentElement, ctl = d.querySelector('.sbctl');
    const sel = row.querySelector('select, input');
    return { transform: getComputedStyle(h).textTransform, head: h.textContent.trim(), labelAbove: l.getBoundingClientRect().bottom <= sel.getBoundingClientRect().top + 1,
      chips: ctl.querySelectorAll('button.chip').length, goes: ctl.querySelectorAll('button.fbb.sbgo').length, half: ctl.getBoundingClientRect().height <= d.getBoundingClientRect().height / 2 + 1 };
  });
  check('0.21.0 Sandbox controls: section titles in sentence case, labels above their controls', c.transform === 'none' && c.head === 'Change something' && c.labelAbove, c);
  check('0.21.0 Sandbox controls: their actions are buttons, not chips, and they take half the drawer at most', c.chips === 0 && c.goes >= 3 && c.half, c);
  check('0.21.0 Sandbox controls: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0rc21 the live condition marks go as the sandbox starts, with no redraw asked for', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const e = await el(page, (b) => { const x = b._model.edges.find((y) => y.conds && y.conds.length); return x && x.id; });
  await el(page, (b, id) => { b._cond = new Map([[id, { ok: true, items: [] }]]); b._drawEdges(); }, e);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._sbxOn() && !b._sbx.busy) || null), 8000);
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const left = await until(() => el(page, (b) => (b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length === 0) || null), 3000);
  check('0.38.0rc21 a mark drawn before the sandbox started is gone once it has', !!left, await el(page, (b) => b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length));
  check('0.38.0rc21 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.25.0 the sandbox never shows the board\'s live condition marks, even before they\'re cleared', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const e = await el(page, (b) => { const x = b._model.edges.find((y) => y.conds && y.conds.length); return x && x.id; });
  await el(page, (b, id) => { b._cond = new Map([[id, { ok: true, items: [] }]]); b._drawEdges(); }, e);
  check('0.25.0 outside the sandbox, a live condition mark is drawn', await el(page, (b) => b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length > 0));
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => b._sbxOn() || null), 8000);
  await el(page, (b, id) => { b._cond = new Map([[id, { ok: true, items: [] }]]); b._drawEdges(); }, e);
  check('0.25.0 ... in the sandbox, none, even with results still held', await el(page, (b) => b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length === 0));
  check('0.25.0 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 The timeline: the sandbox\'s log is its rows, colored as before, and the steps of what you did go by its step bar', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._flow && b._flow.at === b._flow.steps.length - 1) || null), 15000);
  const rows = await el(page, (b) => [...b._$.drawer.querySelectorAll('.sbtl .dbrow')].map((r) => { const e = b._sbx.eng.log.find((x) => String(x.id) === r.dataset.id); return { kind: e.kind, ok: e.ok, cls: r.className.replace(/\s+/g, ' ').trim(), tag: r.tagName, n: !!r.querySelector('.rt .fsn') }; }));
  const of = (k) => rows.filter((r) => r.kind === k), has = (r, ...cs) => cs.every((c) => r.cls.split(' ').includes(c));
  check('0.37.0 the sandbox\'s log is drawn as the timeline\'s rows: a change, what set it off, its checks and its actions', rows.length > 4 && rows.every((r) => has(r, 'dbrow')) && of('state').length > 0 && of('trigger').length > 0 && of('call').length > 0, rows.map((r) => r.kind + ' | ' + r.cls));
  check('0.37.0 ... each with its kind from the one model, and the sandbox\'s own kind where it says more (a trigger is a run starting)', of('state').every((r) => has(r, 'k-state')) && of('trigger').every((r) => has(r, 'k-run', 'k-trigger')) && of('call').every((r) => has(r, 'k-call') && !has(r, 'k-did')), rows.map((r) => r.cls));
  check('0.37.0 ... colored as before: a start blue, a check not met red and one met not, a plain change none', of('trigger').every((r) => has(r, 'blue')) && of('cond').every((r) => (r.ok ? !has(r, 'red') : has(r, 'red'))) && of('state').every((r) => !/\b(blue|red|amber|muted)\b/.test(r.cls)), rows.map((r) => r.cls));
  check('0.37.0 ... the steps of what you did numbered in their rows', rows.filter((r) => r.n).length === await el(page, (b) => b._flow.steps.length) && rows.every((r) => r.tag === 'BUTTON'), rows.filter((r) => r.n).length);
  // (0.39.0b10) the panel's name and its clock are under each other, both whole; and with a 12-hour clock a row's time stays on one line, with
  // the step's number: "AM" stood under it alone
  const twelve = await el(page, (b) => {
    b.hass = Object.assign({}, b._hass, { locale: Object.assign({}, b._hass.locale, { time_format: '12' }) }); b._renderSbx();
    const d = b._$.drawer, t = d.querySelector('.dhead .dtitle'), c = d.querySelector('.dhead .sbclock'), lines = (x) => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; };
    const times = [...d.querySelectorAll('.sbtl .dbrow .rt')].map((r) => ({ t: r.lastChild.textContent.trim(), n: !!r.querySelector('.fsn'), lines: lines(r.lastChild) }));
    return { name: t.textContent, whole: t.scrollWidth <= t.clientWidth + 1 && c.scrollWidth <= c.clientWidth + 1, under: c.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 2, clock: c.textContent, times };
  });
  check('0.39.0b10 the sandbox says whose it is and what time it is there, both whole, one under the other', twelve.whole && twelve.under && /^Sandbox · /.test(twelve.name) && /\w{3}, \w{3} \d+, \d+:\d\d:\d\d [AP]M/.test(twelve.clock), twelve);
  check('0.39.0b10 ... and with a 12-hour clock the time of a numbered row is on one line', twelve.times.some((x) => x.n) && twelve.times.every((x) => /[AP]M$/.test(x.t) && x.lines === 1), twelve.times);
  await el(page, (b) => { b.hass = Object.assign({}, b._hass, { locale: Object.assign({}, b._hass.locale, { time_format: '24' }) }); b._renderSbx(); });
  // the step bar is the timeline's
  const bar = () => el(page, (b) => { const f = b._flow, t = b._$.litbar.querySelector('.tlbar'); return { at: f.at, n: f.steps.length, pos: t ? t.querySelector('.tlpos').textContent.replace(/\s+/g, ' ').trim() : null, off: t ? [...t.querySelectorAll('button:disabled')].map((x) => x.dataset.act).join() : null,
    acts: t ? [...t.querySelectorAll('button')].map((x) => x.dataset.act + ':' + x.dataset.tl).join() : null, on: (b._$.drawer.querySelector('.sbtl .dbrow.on') || { dataset: {} }).dataset.id, cur: String(f.steps[f.at].e.id), focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }; });
  const b0 = await bar();
  check('0.37.0 the steps of what you did go by the timeline\'s step bar: first, back, forward, last, at the last step', b0.acts === 'tl-first:flow,tl-back:flow,tl-fwd:flow,tl-last:flow' && b0.n > 2 && new RegExp('^Step ' + b0.n + ' of ' + b0.n).test(b0.pos) && b0.off === 'tl-fwd,tl-last', b0);
  await fbq(page, '.litbar .tlbar [data-act="tl-back"]').click();
  const b1 = await bar();
  check('0.37.0 Step back: one step earlier, its row picked in the log', b1.at === b0.n - 2 && b1.on === b1.cur && b1.off === '' && b1.focus === 'tl-back', b1);
  await fbq(page, '.litbar .tlbar [data-act="tl-first"]').click();
  const b2 = await bar();
  check('0.37.0 First step: the first, where there is no stepping back, the focus on the way forward', b2.at === 0 && /^Step 1 of /.test(b2.pos) && b2.off === 'tl-first,tl-back' && b2.focus === 'tl-fwd' && b2.on === b2.cur, b2);
  await fbq(page, '.litbar .tlbar [data-act="tl-fwd"]').click();
  const b3 = await bar();
  check('0.37.0 Step forward: the second', b3.at === 1 && /^Step 2 of /.test(b3.pos), b3);
  await fbq(page, '.litbar .tlbar [data-act="tl-last"]').click();
  const b4 = await bar();
  check('0.37.0 Last step: the last again', b4.at === b4.n - 1 && b4.off === 'tl-fwd,tl-last' && b4.focus === 'tl-back', b4);
  check('0.37.0 The sandbox on the timeline: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 Test buttons belong to the sandbox: under its lens they act there at once; anywhere else they ask first, Try in the sandbox or Run for real', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const key = await el(page, (b) => { b._keepTest({ kind: 'state', target: 'cover.garage_door', state: 'open' }); return [...b._model.nodes.keys()].find((k) => k.startsWith('tool:')); });
  const tid = key.slice(5);
  const real = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST' && /^states\/cover\.garage_door/.test(c.path)).length;
  const press = () => el(page, (b, id) => { b._toolRun(id); }, tid);
  const dlgOf = () => el(page, (b) => { const m = b._$.modal; if (m.hidden || !m.querySelector('.dlg')) return null; return { title: m.querySelector('#fbdlgtitle').textContent, text: m.textContent.replace(/\s+/g, ' '), primary: [...m.querySelectorAll('.fbb-primary')].map((x) => x.dataset.act + ':' + x.textContent.trim()).join(), acts: [...m.querySelectorAll('footer [data-act]')].map((x) => x.dataset.act + (x.disabled ? ':off' : '')).join(), warn: m.querySelectorAll('.warnbox').length, ok: m.querySelectorAll('.okbox').length }; });
  // on the board as it is: the button asks first
  await fbq(page, `.node[data-key="${key}"] [data-act="tool-run"]`).click();
  const d1 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 a test button pressed outside the sandbox asks first: what it would do, Try in the sandbox as the main button, Run for real beside it, and what each means', !!d1 && /Try it, or run it for real/.test(d1.title) && /Garage Door/.test(d1.text) && d1.primary === 'test-sbx:Try in sandbox' && d1.acts === 'test-confirm,modal-cancel,test-sbx' && d1.warn === 1 && d1.ok === 1, d1);
  check('0.37.0 ... and nothing has been done yet', real() === 0 && await el(page, (b) => !b._sbxOn()));
  // Try in the sandbox
  await fbq(page, '.modal [data-act="test-sbx"]').click();
  const sb = await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.kind === 'state' && e.key === 'cover.garage_door' && e.to === 'open') ? { lens: b._lensOf(), door: b._sbx.eng.get('cover.garage_door').state, home: b._hass.states['cover.garage_door'].state, modal: b._$.modal.hidden } : null)), 15000).catch(() => null);
  check('0.37.0 Try in the sandbox opens the Sandbox lens, without its opening dialog, and does it there: the door opens in the sandbox only', !!sb && sb.lens === 'sandbox' && sb.door === 'open' && sb.home !== 'open' && sb.modal && real() === 0, sb);
  // under the Sandbox lens: at once, no question
  const n0 = await el(page, (b) => b._sbx.eng.log.length);
  await press();
  const again = await until(() => el(page, (b, n) => (!b._sbx.busy && b._sbx.eng.log.length > n ? { modal: b._$.modal.hidden } : null), n0), 8000).catch(() => null);
  check('0.37.0 under the Sandbox lens the button acts on the sandbox at once, with no question, and nothing is sent', !!again && again.modal && real() === 0, again);
  // the dialog that writes a test says the same: with the sandbox open there is one way to run it
  await el(page, (b) => b._testDialog('cover.garage_door'));
  const c1 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 Test… with the sandbox open: its one button tries it there, and says nothing is sent', !!c1 && c1.primary === 'test-run:Try in sandbox' && !/test-run-sbx/.test(c1.acts) && c1.ok === 1 && c1.warn === 0, c1);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._testDialog('cover.garage_door'));
  const c2 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 Test… on the board as it is: Try in the sandbox is the main button, Run for real the other, with what it means', !!c2 && c2.primary === 'test-run-sbx:Try in sandbox' && /(^|,)test-run(,|$)/.test(c2.acts) && c2.warn === 1 && /Run at home/.test(c2.text), c2);
  await fbq(page, '.modal [data-act="test-run-sbx"]').click();
  const sb2 = await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.key === 'cover.garage_door') ? true : null)), 15000).catch(() => null);
  check('0.37.0 ... and its Try in the sandbox opens the sandbox and runs it there (the door as it is, set again: the sandbox says so)', !!sb2 && real() === 0);
  await el(page, (b) => b._closeDrawer());
  // Run for real: done, and asked again the next time
  await press();
  await until(dlgOf, 5000);
  await fbq(page, '.modal [data-act="test-confirm"]').click();
  const sent = await until(async () => { if (real() !== 1) return null; const x = await el(page, (b) => ({ home: b._hass.states['cover.garage_door'].state, toast: b._$.toast.textContent, modal: b._$.modal.hidden, sbx: b._sbxOn() })); return /Test sent/.test(x.toast) ? x : null; }, 8000).catch(() => null);
  check('0.37.0 Run for real does it in Home Assistant, and says so', !!sent && sent.modal && !sent.sbx && /Test sent/.test(sent.toast), sent);
  await press();
  const d3 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 ... and the next press asks again: running for real is never one click', !!d3 && d3.primary === 'test-sbx:Try in sandbox' && real() === 1, d3);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  check('0.37.0 Test buttons: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 the sandbox: a tab picked while it is still starting is the one it opens on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._data.ui.sbxIntro = false; });
  // the start reads the function's configs: held, as on a slow or a big home
  let go;
  const gate = new Promise((r) => { go = r; });
  fake.gates = { 'functions_board/sources': gate, 'device_automation/trigger/list': gate, 'automation/config': gate, 'script/config': gate };
  await el(page, (b) => { b._store.changed('cfg:'); b._openSandbox(); });
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'sandbox' && !!b._$.drawer.querySelector('.sbtabs [data-tab="chk"]')) || null), 10000);
  const early = await el(page, (b) => !b._sbxOn());
  await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click();
  fake.gates = null; go();
  const tab = await until(() => el(page, (b) => (b._sbxOn() && b._sbx.tab) || null), 15000).catch(() => null);
  await until(() => el(page, (b) => { const p = b._$.drawer.querySelector('.sbchk'); return (p && !p.hidden) || null; }), 5000).catch(() => null);
  check('0.37.0 a tab picked while the sandbox was still starting is the one it opens on (the click was dropped)', early && tab === 'chk' && (await el(page, (b) => { const d = b._$.drawer, t = d.querySelector('.sbtabs [data-tab="chk"]'); return !d.querySelector('.sbchk').hidden && t.getAttribute('aria-selected') === 'true'; })), { early, tab });
  const yet = await el(page, (b) => [...b.shadowRoot.querySelectorAll('.nodes .node[data-key^="script."] .sub, .nodes .node[data-key^="automation."] .sub')].map((x) => x.textContent.trim()));
  check('0.39.0b10 what hasn\'t run there yet says so, a script\'s line (with no "On" before it) as a sentence too', yet.includes('Not run in the sandbox yet') && yet.some((t) => /^On · not run in the sandbox yet$/.test(t)), yet);
  // ... and only that start: started again, it opens on the timeline as ever
  await el(page, (b) => b._sbxReset());
  check('0.37.0 ... and started again it opens on the timeline', (await until(() => el(page, (b) => (b._sbxOn() && b._sbx.tab) || null), 10000).catch(() => null)) === 'tl');
  await ctx.close();
});

test('0.37.0 the sandbox, one thing at a time: a picker and its row, rows in words, variables under the row, the clock\'s distance, a session done again, a number moved over time', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { sbxOne: true });
  const garage = await openFn(page, /garage/i);
  // a number in the function, for moving over time
  fake.entities.set('sensor.fb_temp', { entity_id: 'sensor.fb_temp', unique_id: 'fb_temp', platform: 'demo', name: null, original_name: 'Garage temperature', labels: [garage], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_fb_temp', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  await fake.setState('sensor.fb_temp', '20.0', { friendly_name: 'Garage temperature', unit_of_measurement: '°C' });
  await el(page, async (b, l) => { b._store.changed('reg'); await b._loadRegistries(); await b._open(l, true); b._data.ui.sbxIntro = false; }, garage);
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && b._sbx.eng && !b._sbx.busy) || null), 15000);
  await D((b) => b._openSandbox());
  await fbq(page, '.drawer .sbctl .sbverb').waitFor({ timeout: 10000 });
  await settle();
  const seen = () => D((b) => { const d = b._$.drawer; return { rows: [...d.querySelectorAll('.sbrow')].filter((r) => r.offsetParent).map((r) => r.dataset.row), heads: [...d.querySelectorAll('.sbsech')].filter((r) => r.offsetParent).length, verbs: [...d.querySelectorAll('.sbverb option')].map((o) => o.value), note: !!d.querySelector('.sbnote'), all: d.querySelector('[data-act="sbx-all"]').textContent.trim(), w: Math.round(d.getBoundingClientRect().width), vw: innerWidth }; });
  const s0 = await seen();
  check('0.37.0 the sandbox opens on one thing to do: its row and the clock\'s, no headings, the rest in the picker', s0.rows.join() === 'set,clock' && s0.heads === 0 && ['set', 'ramp', 'event', 'run', 'whatif', 'replay', 'jump', 'device', 'home', 'debug'].every((v) => s0.verbs.includes(v)) && !s0.verbs.includes('clock'), s0);
  check('0.37.0 ... with no standing paragraph over it (it is under the i), and a panel that leaves the board half the room', !s0.note && s0.w <= s0.vw / 2, s0);
  await fbq(page, '.drawer .sbverb').selectOption('device');
  const dev = await D((b) => { const d = b._$.drawer, w = d.querySelector('.sbmsw'); const before = w.hidden; const h = d.querySelector('.sbhow'); h.value = 'slow'; h.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return { rows: [...d.querySelectorAll('.sbrow')].filter((r) => r.offsetParent).map((r) => r.dataset.row), before, after: w.hidden }; });
  check('0.37.0 another thing picked shows its row instead; a device\'s delay is offered only when it answers late', dev.rows.join() === 'clock,device' && dev.before === true && dev.after === false, dev);
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  const sAll = await seen();
  check('0.37.0 All controls is the whole form, kept as a setting of your own, with the way back', sAll.rows.length > 6 && sAll.heads >= 4 && sAll.verbs.length === 0 && sAll.all === 'One thing at a time' && (await D((b) => b._data.ui.sbxAll)) === true, sAll);
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  await fbq(page, '.drawer .sbverb').waitFor({ timeout: 5000 });
  // the door opened: rows in words, with the action's id in the small print
  await fbq(page, '.drawer .sbverb').selectOption('set');
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await settle();
  await fbq(page, '.drawer [data-act="sbx-next"]').click();
  await settle();
  const rows = await D((b) => [...b._$.drawer.querySelectorAll('.sbtl .dbrow.k-call, .sbtl .dbrow')].filter((r) => /timer\.start|persistent_notification/.test(r.textContent)).map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  check('0.37.0 an action\'s row says it in words (its name and what it acts on; what a message would say), with its id beside', rows.some((t) => /Start: Garage open timer/.test(t) && /timer\.start/.test(t)) && rows.some((t) => /Would say: /.test(t) && /persistent_notification\.create/.test(t)), rows);
  const clk = await D((b) => b._$.drawer.querySelector('.sbclock').textContent);
  check('0.37.0 the clock says how far it has moved, in sight', /· 15 min ahead$/.test(clk), clk);
  // a row picked: what started it, in words, under the row; the list stays
  const n0 = await D((b) => b._$.drawer.querySelectorAll('.sbtl .dbrow').length);
  await fbq(page, '.drawer .sbtl .dbrow.k-call').first().click();
  const vp = await until(() => D((b) => { const p = b._$.drawer.querySelector('.sbtl .sbvp'); return p ? { head: p.querySelector('.sbvph b').textContent, open: p.querySelector('.sbvd').open, json: /"to_state"/.test(p.querySelector('.sbvpre').textContent), after: p.previousElementSibling && p.previousElementSibling.classList.contains('dbrow') && p.previousElementSibling.classList.contains('on'), rows: b._$.drawer.querySelectorAll('.sbtl .dbrow').length } : null; }), 5000).catch(() => null);
  check('0.37.0 a row picked opens what started its run under it, in words, the variables folded; the list is still there', !!vp && vp.head === 'Started by Garage Door: closed → open' && vp.open === false && vp.json && vp.after && vp.rows === n0, vp);
  // Whole home starts the sandbox again, as it must: what was done is done again on it
  const steps0 = await D((b) => b._sbx.rec.steps.length);
  await fbq(page, '.drawer .sbverb').selectOption('home');
  await fbq(page, '.drawer .sbwhole').check();
  const redone = await until(() => D((b, n) => (b._sbx && !b._sbx.busy && b._data.ui.sbxWhole && b._sbx.rec.steps.length === n && b._sbx.eng.log.some((e) => e.kind === 'trigger') ? { n: b._sbx.rec.steps.length, toast: b._$.toast.textContent } : null), steps0), 15000).catch(() => null);
  check('0.37.0 Whole home starts again with what was done done again, and says so', !!redone && redone.n === steps0 && /2 steps done again/.test(redone.toast), { redone, steps0, now: await D((b) => ({ n: b._sbx.rec.steps.length, busy: b._sbx.busy })) });
  // Start over: the session's steps are kept, to do again when asked
  await fbq(page, '.drawer [data-act="sbx-reset"]').click();
  const offer = await until(() => D((b) => { const x = b._$.drawer.querySelector('.sbtl [data-act="sbx-redo"]'); return x && b._sbx && !b._sbx.busy && !b._sbx.rec.steps.length ? x.textContent.trim() : null; }), 15000).catch(() => null);
  check('0.37.0 Start over keeps the session\'s steps: the empty timeline offers to do them again', /Do the last session's 2 steps again/.test(offer || ''), offer);
  await fbq(page, '.drawer .sbtl [data-act="sbx-redo"]').click();
  const again = await until(() => D((b, n) => (b._sbx && !b._sbx.busy && b._sbx.rec.steps.length === n ? true : null), steps0), 15000).catch(() => null);
  check('0.37.0 ... and does', again === true, await D((b) => b._sbx.rec.steps.length));
  // a number moved over time: ten steps, the clock on by the time picked
  await fbq(page, '.drawer .sbverb').selectOption('ramp');
  const t0 = await D((b) => b._sbx.eng.now);
  await fbq(page, '.drawer .sbramp').selectOption('sensor.fb_temp');
  await fbq(page, '.drawer .sbrampto').fill('30');
  await fbq(page, '.drawer .sbrampms').selectOption('3600000');
  await fbq(page, '.drawer [data-act="sbx-ramp"]').click();
  await settle();
  const ramp = await D((b, t) => ({ st: b._sbx.eng.get('sensor.fb_temp').state, ms: b._sbx.eng.now - t, sets: b._sbx.rec.steps.filter((x) => x.op === 'set' && x.id === 'sensor.fb_temp').map((x) => x.state) }), t0);
  check('0.37.0 a number is moved to a value over a time, in ten steps, the clock on with it', ramp.st === '30.0' && ramp.ms === 3600000 && ramp.sets.length === 10 && ramp.sets[0] === '21.0' && ramp.sets[4] === '25.0', ramp);
  // the Set row's list narrowed by typing (the field is there when the list is long)
  await fbq(page, '.drawer .sbverb').selectOption('set');
  const found = await D((b) => { const n0 = b._$.drawer.querySelectorAll('.sbent option').length; b._sbxFind('temper'); const s = b._$.drawer.querySelector('.sbent'); const got = [...s.options].map((o) => o.value); b._sbxFind(''); return { n0, got, back: b._$.drawer.querySelectorAll('.sbent option').length }; });
  check('0.37.0 the list of entities is narrowed by what is typed, and whole again when it is cleared', found.got.join() === 'sensor.fb_temp' && found.back === found.n0 && found.n0 > 1, found);
  check('0.37.0 nothing unknown asked (the sandbox, one thing at a time)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (the sandbox, one thing at a time)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 the sandbox on a phone: a sheet with the board and its step bar above it, Do and See; a run in History tried again in the sandbox', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { sbxOne: true, mobile: true });
  await openFn(page, /garage/i);
  await onBoard(page);
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && b._sbx.eng && !b._sbx.busy) || null), 15000);
  await D((b) => { b._data.ui.sbxIntro = false; return b._openSandbox(); });
  await fbq(page, '.drawer .sbctl .sbverb').waitFor({ timeout: 10000 });
  await settle();
  const vis = (q) => D((b, sel) => { const x = b._$.drawer.querySelector(sel); return !!x && !!x.offsetParent; }, q);
  const o = await D((b) => { const d = b._$.drawer, r = d.getBoundingClientRect(), v = b._$.vp.getBoundingClientRect(); return { sheet: d.classList.contains('sheet'), top: Math.round(r.top - v.top), tabs: [...d.querySelectorAll('.sbviews [role="tab"]')].map((x) => x.textContent + ':' + x.getAttribute('aria-selected')) }; });
  check('0.37.0 on a phone the sandbox is a sheet: the board stays in sight above it', o.sheet && o.top > 150, o);
  check('0.37.0 ... in two views: Do (the controls) first', o.tabs.join() === 'Do:true,See:false' && (await vis('.sbctl')) && !(await vis('.sbtl')), o);
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await settle();
  const see = await until(() => D((b) => { const d = b._$.drawer, lb = b._$.litbar, r = lb.getBoundingClientRect(), dr = d.getBoundingClientRect(); return !lb.hidden && d.querySelector('.sbviews [data-v="see"]').getAttribute('aria-selected') === 'true' ? { tl: !!d.querySelector('.sbtl').offsetParent, ctl: !!d.querySelector('.sbctl').offsetParent, covered: lb.classList.contains('covered'), above: r.bottom <= dr.top + 1, replay: !!lb.querySelector('[data-act="flow-play"]') } : null; }), 10000).catch(() => null);
  check('0.37.0 something done shows See: what came of it, in place of the controls', !!see && see.tl && !see.ctl, see);
  check('0.37.0 ... and the bar of its steps sits on the sheet, in reach (Replay, Back to before this)', !!see && !see.covered && see.above && see.replay, see);
  // (0.39.0b10) the function as a list: its rows end above that bar, so the one that is lit can always be brought over it
  const ends = await D(async (b) => {
    b._olSet('list'); b._fitLitbar();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const x = b._$.outline.querySelector('.olbody'), rows = [...x.querySelectorAll('.olrow')].filter((r) => r.offsetParent);
    x.scrollTop = x.scrollHeight;
    const at = { last: Math.round(rows[rows.length - 1].getBoundingClientRect().bottom), bar: Math.round(b._$.litbar.getBoundingClientRect().top), n: rows.length };
    b._olSet('board'); b._fitLitbar();
    return at;
  });
  check('0.39.0b10 ... and as a list, the last row comes above that bar', ends.n > 3 && ends.last <= ends.bar, ends);
  check('0.39.0b7 ... with what comes next there to go to, without going back to Do', (await vis('.sbdue .sbd')) && await D((b) => /timer/i.test(b._$.drawer.querySelector('.sbdue .sbd').textContent)));
  await fbq(page, '.drawer [data-act="sbx-view"][data-v="do"]').click();
  check('0.37.0 Do goes back to the controls', (await vis('.sbctl')) && !(await vis('.sbtl')));
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  check('0.39.0b7 every control asked for: still Do and See on a phone, not both in half a screen', (await vis('.sbctl')) && !(await vis('.sbtl')) && (await vis('.sbviews')) && (await D((b) => [...b._$.drawer.querySelectorAll('.sbctl .sbrow')].filter((x) => x.offsetParent).length)) > 4);
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  const both = async () => [await vis('.sbctl'), await vis('.sbtl')].join();
  await page.setViewportSize({ width: 1300, height: 800 });
  const w1 = await until(async () => ((await both()) === 'true,true' ? 'both' : null), 5000).catch(() => null);
  await page.setViewportSize({ width: 390, height: 844 });
  const w2 = await until(async () => ((await both()) === 'true,false' ? 'one' : null), 5000).catch(() => null);
  check('0.39.0b7 the screen turned wide shows both together, and turned back one at a time again', w1 === 'both' && w2 === 'one', [w1, w2]);
  await D((b) => b._closeDrawer());
  // a run lit from History: tried again in the sandbox, from the home as it was a minute before it
  const at = Date.now() - 3 * 3600e3;
  await D((b, t) => { const k = [...b._model.nodes.keys()].find((x) => x.startsWith('automation.')); b._litBar([], 0, { e: { key: k, run: null }, tr: { timestamp: { start: new Date(t).toISOString() } } }); }, at);
  const btnThere = await D((b) => { const x = b._$.litbar.querySelector('[data-act="lit-sbx"]'); return x ? x.textContent : null; });
  check('0.37.0 a run lit from History offers Try again in sandbox', btnThere === 'Try again in sandbox', btnThere);
  await D((b) => b._$.litbar.querySelector('[data-act="lit-sbx"]').click());
  const hist = await until(() => D((b) => (b._sbx && !b._sbx.busy && b._sbx.hist ? { kind: b._sbx.hist.kind, from: b._sbx.hist.from, to: b._sbx.hist.to, start: b._sbx.rec.at } : null)), 20000).catch(() => null);
  check('0.37.0 ... which opens it as the home was a minute before the run, replaying the quarter of an hour after', !!hist && hist.kind === 'at' && hist.from === at - 60000 && hist.to === at + 15 * 60000 && Math.abs(hist.start - hist.from) < 2000, { hist, at });
  check('0.37.0 nothing unknown asked (the sandbox on a phone)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (the sandbox on a phone)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.1 (seen on a phone): in the sandbox the amber note lay over the list's head (Find and Sort). Over the list it
// is a strip above it, and the list starts under it.
test('0.37.1 the sandbox\'s note over the list is a strip above it, not on its Find row', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await el(page, (b) => { b._openSandbox(); });
  await until(() => el(page, (b) => (b._sbxOn() && !b._$.sbxpill.hidden) || null), 10000);
  await page.waitForTimeout(400);
  if (process.env.FB_SHOTS) await page.screenshot({ path: '/tmp/sbx-phone.png' });
  const geo = () => el(page, (b) => {
    const r = (q) => { const x = b.shadowRoot.querySelector(q); if (!x) return null; const c = x.getBoundingClientRect(); return { top: Math.round(c.top), bottom: Math.round(c.bottom), left: Math.round(c.left), right: Math.round(c.right), w: Math.round(c.width) }; };
    return { list: b._$.vp.classList.contains('ol'), pill: r('.sbxpill'), head: r('.outline .olhead'), find: r('.outline .olsec'), vp: r('.vp') };
  });
  const g = await geo();
  check('0.37.1 (a phone opens on the list, the sandbox on)', g.list && !!g.pill && !!g.find, g);
  check('0.37.1 in the sandbox, the list starts under the note (it lay over Find; 0.39.0b7: the pieces are first there)', !!g.pill && !!g.find && g.pill.bottom <= g.find.top && g.find.top - g.pill.bottom < 40, g);
  check('0.37.1 ... which is a strip the width of the list, inside the screen', !!g.pill && g.pill.left === g.vp.left && g.pill.right === g.vp.right && g.pill.right <= 412, g);
  // on the board it is where it was: a pill at the top left, over the canvas
  await el(page, (b) => b._olSet && b._olSet('board'));
  check('0.37.1 nothing unknown asked (the note over the list)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// ---- 0.37.2: a replay from history says what it went on (N44), what wasn't recorded (N10, N12), and runs each
// change as the whole state it was (N11, N43)
test('0.37.2 replay from history: what wasn\'t recorded is said and not compared, a late first row is a change, and it says it\'s an approximation', async ({ browser, fake }) => {
  const { page, ctx } = await imported(browser);
  await openFn(page, /garage/i);
  const iso = (ms) => new Date(ms).toISOString();
  const H = 3600e3;
  // the door recorded only from an hour in; the open timer's automation not recorded at all; the closed one as ever
  fake.history = (from) => ({
    'cover.garage_door': [{ s: 'open', a: { friendly_name: 'Garage Door' }, lu: (from + H) / 1000 }],
    'automation.garage_closed_stop_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }],
    'automation.garage_start_open_timer': [],
  });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  await D((b) => { const x = b._$.drawer.querySelector('.sbhist'); x.value = 'h6'; });
  await fbq(page, '.drawer [data-act="sbx-history"]').click();
  await until(() => D((b) => (b._sbx && b._sbx.hist && !b._sbx.busy) || null), 20000);
  const r = await D((b) => ({ start: b._sbx.eng.real['cover.garage_door'], steps: b._sbx.rec.steps.filter((x) => x.op === 'set'), pane: (b._$.drawer.querySelector('.sbhp') || {}).innerText || '', cmp: b._sbx.hist.cmp.map((x) => [x.id, x.same]) }));
  // (0.39.0b11) one by one, under a fold: from when each input is recorded, and how many of its changes were played
  const cov = await D((b) => { const f = b._$.drawer.querySelector('.sbhp [data-key="hist-cover"]'); if (!f) return null; const was = f.open; f.open = true; return { was, h: f.querySelector('summary').textContent.trim(), li: [...f.querySelectorAll('li')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()) }; });
  check('0.39.0b11 ... and one by one, under a fold: from when the door is recorded, with how many of its changes were played', !!cov && !cov.was && cov.h === 'What the record covers, one by one' && cov.li.some((x) => /^Garage Door: recorded from \w{3}, \w{3} \d+, \d\d:\d\d(:\d\d)? on \(1 change\); before that it isn't known$/.test(x)), cov);
  check('0.37.2 a door first recorded an hour in starts unknown (not open), and its first row is replayed as a change', r.start && r.start.state === 'unknown' && r.steps.some((x) => x.id === 'cover.garage_door' && x.state === 'open' && x.whole === true), r);
  check('0.37.2 an automation the recorder has nothing on is not known, never "the same"', r.cmp.some(([id, same]) => id === 'automation.garage_start_open_timer' && same === null) && /Not known for .*Garage: start open timer/.test(r.pane), { cmp: r.cmp, pane: r.pane });
  check('0.37.2 ... and the pane says what was recorded only later, and that it replays on the automations as they are now', /Recorded only from later on: Garage Door/.test(r.pane) && /on your automations as they are now/.test(r.pane) && !/What this function did here is what it did in your home/.test(r.pane), r.pane);
  await ctx.close();
});

// (0.39.3) a replay that got no answer said how much it had replayed, and made up what was different
test('0.39.3 a replay of history that gets no answer holds nothing against what happened, and moves while it is waited for', async ({ browser, fake }) => {
  const { page, ctx } = await imported(browser);
  await openFn(page, /garage/i);
  const H = 3600e3, hist = (from) => ({ 'cover.garage_door': [{ s: 'closed', a: {}, lu: from / 1000 }, { s: 'open', a: {}, lu: (from + H) / 1000 }], 'automation.garage_start_open_timer': [{ s: 'on', a: {}, lu: from / 1000 }] });
  fake.history = hist;
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  // no: how many plays answer before one doesn't (-1: all do). hold: kept waiting until let go of
  await D((b) => {
    const play = b._bench.play.bind(b._bench), t = window.fbT = { no: -1, hold: null };
    b._bench.play = async (set, what) => { const moved = (what.steps || []).some((s) => s.recorded); if (moved && t.hold) await t.hold; if (moved && t.no === 0) throw new Error('too big'); if (moved && t.no > 0) t.no--; return play(set, what); };
  });
  const go = async () => { await D((b) => { const s = b._$.drawer.querySelector('.sbhist'); s.value = 'h6'; }); await fbq(page, '.drawer [data-act="sbx-history"]').click(); };
  const now = () => D((b) => ({ hist: !!b._sbx.hist, pane: (b._$.drawer.querySelector('.sbhp') || {}).innerText || '', say: (b._$.drawer.querySelector('.sbfail') || {}).innerText || '', wait: b._$.drawer.querySelectorAll('.sbask .fbspin').length, steps: b._sbx.rec.steps.length }));
  await D(() => { window.fbT.no = 0; window.fbT.hold = new Promise((r) => { window.fbT.go = r; }); });
  await go();
  const w = await until(() => D((b) => { const x = b._$.drawer.querySelector('.sbask .fbwks'); return x && /^[2-9] s$/.test(x.textContent) ? { t: x.textContent, moves: getComputedStyle(b._$.drawer.querySelector('.sbask .fbspin')).animationName } : null; }), 8000).catch(() => null);
  check('0.39.3 while it is waited for, something moves and the seconds go up', !!w && w.moves === 'fbspin', w);
  await D(() => { window.fbT.go(); window.fbT.hold = null; });
  await until(() => D((b) => (b._sbx.failed && !b._sbx.busy ? true : null)), 15000).catch(() => null);
  const a = await now();
  check('0.39.3 no answer: said, with a shorter time to try, and no count, no comparison and no "real changes" of it', !a.hist && !/Replayed|real change/.test(a.pane) && /too big/.test(a.say) && /held against what happened/.test(a.say) && !a.wait && a.steps === 0, a);
  check('0.39.3 ... and the time to pick is right there', await fbq(page, '.drawer [data-act="sbx-history"]').isVisible());
  await D(() => { window.fbT.no = -1; });
  await go();
  await until(() => D((b) => (b._sbx.hist && !b._sbx.busy ? true : null)), 15000).catch(() => null);
  const b2 = await now();
  check('0.39.3 ... tried again with an answer, it is as ever', b2.hist && /Replayed 1 real change from/.test(b2.pane) && !b2.say, b2);
  await ctx.close();
});

test('0.37.2 a saved check replayed in the sandbox starts from what it captured, attributes and all, nothing of now', async ({ browser, fake }) => {
  const { page, ctx } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await fake.setState('cover.garage_door', 'closed', { friendly_name: 'Garage Door', current_position: 0 });
  // (what it reads is put together as it runs: no box, and nothing in its config that names it)
  await fake.setState('binary_sensor.fb_dark', 'on', { friendly_name: 'Dark outside' });
  await addPiece(page, fake, 'automation.fb_garage_dark', { alias: 'Garage in the dark', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [{ condition: 'template', value_template: "{{ is_state('binary_sensor.' ~ 'fb_dark', 'on') }}" }], actions: [{ delay: '00:00:01' }] }, [garage]);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_garage_dark')) || null), 8000);
  // a check captured with the door open and no attributes at all
  await el(page, (b, l) => fbSeed(b, l, [{ id: 'kx', name: 'Captured bare', at: Date.now() - 864e5, start: { 'cover.garage_door': { state: 'open', attributes: {} } }, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] }]), garage);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng) || null), 10000);
  const got = await el(page, async (b, l) => { const c = b._checksOf(l)[0]; await b._sbxNew(l, c, b._sbx.extra, b._dw.state); const s = b._sbx.eng.get('cover.garage_door'); return { state: s.state, attrs: s.attributes, changed: s.last_changed }; }, garage);
  // (0.39.0b16: one that says nothing of since when is of no known time, where it was taken to have become so as the check began)
  check('0.37.2 replayed from a check: its captured state, with no attributes (the live ones were put in), and nothing made up for since when', got.state === 'open' && !('current_position' in got.attrs) && got.changed === undefined, got);
  // (N23) a run recorded and saved as a check captures what it read that isn't a box, so replayed later it reads that as it was, and isn't
  // unsure for it. (The sun stood here: it is a box now, and at some hours of the day it moved by itself in the minute before it was read)
  await el(page, (b) => fbSeed(b, b._model.label, []));
  await el(page, async (b, l) => { await b._sbxNew(l, null, null, b._dw.state); }, garage);
  const saved = await el(page, async (b, l) => {
    const e = b._sbx.eng;
    await e.advance(60000); b._sbxRec({ op: 'advance', ms: 60000 });
    await e.userSet('cover.garage_door', 'open'); b._sbxRec({ op: 'set', id: 'cover.garage_door', state: 'open' });
    await e.settle();
    b._checkSaveDlg();
    const box = b._$.modal.querySelector('input[name="ckx"]'); if (box) box.checked = true;
    await b._checkSaveGo();
    const c = b._checksOf(l)[0];
    if (!c) return { none: true };
    await b._runChecks(l, null, true);
    const x = b._checkResOf(l).get(c.id);
    const D = 'binary_sensor.fb_dark'; return { was: c.start[D] && c.start[D].state, read: e.reads.has(D), box: b._model.nodes.has(D), unsure: x && x.unsure };
  }, garage);
  check('0.37.2 a check saved from a run captures what it read off the board, as it was', !!saved && saved.read && !saved.box && saved.was === 'on', saved);
  check('0.37.2 ... and replayed, it isn\'t unsure for it', saved && !/sun\.sun/.test(saved.unsure || ''), saved);
  await ctx.close();
});

// (0.37.1's fifth and sixth review cases of a delete's Undo found windows between the board's own writes of an Undo:
// since 0.38.0 the integration makes a deleted item again in one piece of work, and those windows are gone)
test('0.37.1 a third review: a history step whose check is still being read gives way to a step added meanwhile', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    const ran = [];
    let open;
    const gate = new Promise((res) => { open = res; });
    b._undoStack = []; b._redoStack = [];
    b._history({ label: null, text: 'A', check: () => gate, undo: async () => { ran.push('undo A'); }, redo: async () => { ran.push('redo A'); } });
    const going = b._undo();
    b._history({ label: null, text: 'B', undo: async () => { ran.push('undo B'); }, redo: async () => { ran.push('redo B'); } });
    open(true);
    await going;
    return { ran, undo: b._undoStack.map((s) => s.text), redo: b._redoStack.map((s) => s.text) };
  });
  check('0.37.1 a third review (12): A\'s Undo, whose check was pending when B came, does nothing: B stays on top, A under it, nothing on Redo (A ran and B was popped)', r.ran.length === 0 && r.undo.join() === 'A,B' && r.redo.length === 0, r);
  await ctx.close();
});

test('0.37.1b5 the sandbox: data that can\'t be read is said, and an answer is a value as typed', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, (b) => {
    const bad = b._sbxLoose('not data', false), toast = b._$.toast.hidden ? '' : b._$.toast.textContent;
    return { bad: bad === undefined, toast, n: b._sbxLoose('21.5', true), on: b._sbxLoose('on', true), j: JSON.stringify(b._sbxLoose('{"a": 1}', true)), kv: JSON.stringify(b._sbxLoose('a: 1\nb: on', false)) };
  });
  check('0.37.1b5 data that can\'t be read is said in a toast (it threw, unsaid); an answer is taken as typed ("21.5", "on", JSON), which only "key: value" was',
    r.bad && /can't read "not data"/.test(r.toast) && r.n === 21.5 && r.on === 'on' && r.j === '{"a":1}' && r.kv === '{"a":1,"b":"on"}', r);
  await ctx.close();
});

// 0.39.0b12, an outside audit (B10, B13): what the integration hands over of messages and calls, as it does
test('0.39.0b12 The record of messages and calls: from when each kind is kept is said, and a message two askings are about is one', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const t0 = 1768219200, A = 'automation.garage_start_open_timer', msg = (n, t, who) => Object.assign({ n, t: t0 + t, k: 'mqtt', topic: 'entry/press', payload: '1' }, who ? { who } : {});
  fake.past = { events: [], starts: [], heard: { items: [msg(1, 5), msg(2, 9), msg(3, 9), Object.assign(msg(4, 20, [A]), { k: 'webhook', id: 'w' })], since: { [A]: { trace: t0 + 300, mqtt: t0 + 600 } } } };
  const got = await el(page, async (b, x) => {
    const ask = Array.from({ length: 501 }, (_, i) => 'automation.a' + i), r = await b._sbxPastOf({ types: [], ask, loose: [], blind: new Map() }, x.t0 * 1000, (x.t0 + 900) * 1000);
    const box = document.createElement('div'); box.innerHTML = b._sbxCovFold({ from: x.t0 * 1000, cover: [], startsOf: [], kept: [{ id: x.A, kind: 'trace', t: r.heard.since[x.A].trace * 1000 }, { id: x.A, kind: 'mqtt', t: r.heard.since[x.A].mqtt * 1000 }, { id: 'automation.b', kind: 'trace', t: null }] });
    return { n: r.heard.items.map((y) => y.n).join(), li: [...box.querySelectorAll('li')].map((y) => y.textContent) };
  }, { t0, A }).catch((e) => ({ err: String(e) }));
  const asked = fake.calls.map((c) => c.msg || c).filter((c) => c.type === 'functions_board/past_events' && !c.before).map((c) => c.automations.length);
  check('0.39.0b12 (B13) 501 automations are asked about in two parts: a message both are about is one, and two that read alike and came together are two', asked.join() === '500,1' && got.n === '1,2,3,4', { asked, got });
  check('0.39.0b12 (B10) from when its messages and its calls are kept is said of each kind, and that nothing keeps them', !!got.li && got.li.length === 2 && /The webhook calls, sentences and MQTT buttons that started it are kept from \w{3}, \w{3} \d+, \d+:\d+.* on\. The MQTT messages it listens for are kept from /.test(got.li[0]) && /started it aren't kept\./.test(got.li[1]), got);
  check('0.39.0b12 the record of messages: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
