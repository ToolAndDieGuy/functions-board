// Edit (the code's tune): values, steps, pins, settings, presets.
const { test } = require('./fixtures');
const { states, fbq, barAct, panelFor, moreMenu, until, suite, openFn } = require('./helpers');
const { answer } = require('./answers');
const { deployIt, imported, el, stepNamed, holds, tline, stepAct, stepMenu, api, shown, addPiece, editBox, tuneRace, saveFaults, said, toastOf } = require('./common');
const { check, done } = suite('board-edit');

// 0.24.0 the Tune panel: Edit on an automation opens it (Home Assistant's editor one click away); a duration, a switch
// and a service's number edited in place; Try in sandbox runs the unsaved values and its ← comes back to them; closing
// keeps them (said so); Save writes only what changed (the rest exactly as it was, key order and all), as one undo step;
// Undo puts it back and the panel follows; a change made elsewhere meanwhile is never saved over
test('0.24.0 Tune panel: edit in place, Try in sandbox and back, Save and Undo, a change elsewhere', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_tune';
  const orig = {
    alias: 'Bed light: motion off', description: 'Off a while after the motion stops.', mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    conditions: [{ condition: 'state', entity_id: 'cover.garage_door', state: 'closed' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }, { delay: { seconds: 30 } }, { action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 40 } }],
  };
  await addPiece(page, fake, K, JSON.parse(JSON.stringify(orig)), [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  const uid = 'fbfb_tune', stored0 = JSON.stringify(fake.autos[uid]);
  await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); });

  // the box's bar: Edit (Home Assistant's editor), Tune, Runs, More
  await until(() => el(page, (bb, k) => { if (!bb._model || !bb._model.nodes.has(k)) return null; bb._select(k); return true; }, K), 8000);
  await panelFor(page);
  const barActs = await el(page, (bb) => ({ float: !!bb.shadowRoot.querySelector('.nodebar'), acts: [...bb._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), primary: [...bb._$.drawer.querySelectorAll('.iacts .fbb-primary')].map((x) => x.dataset.act).join(), tabs: [...bb._$.drawer.querySelectorAll('.itabs [role="tab"]')].map((x) => x.dataset.v).join() }));
  check('0.24.0 (0.37.0) a box\'s actions are the panel\'s: Open in Home Assistant (no longer the main one: Edit is a tab), the one or two used most, More, and Turn off apart at the end (0.39.0b10); Edit and Runs are its tabs; no bar floats on the box', !barActs.float && /^open,(test,)?node-more,toggle$/.test(barActs.acts) && barActs.primary === '' && barActs.tabs === 'overview,tune,history,uses', barActs);
  await fbq(page, '.drawer .iacts [data-act="open"]').click();
  const edited = await until(() => el(page, (bb) => (bb._dw.is('frame') && bb._dw.state.url) || null), 5000).catch(() => null);
  check('0.24.0 Edit opens Home Assistant\'s editor, as before 0.24.0', /\/config\/automation\/edit\/fbfb_tune/.test(edited || ''), edited);
  await el(page, (bb) => bb._closeDrawer());
  await el(page, (bb, k) => bb._select(k), K);
  await barAct(page, 'tune');
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const first = await el(page, (b) => ({
    title: b._$.drawer.querySelector('.dtitle').textContent, status: (b._$.drawer.querySelector('.dhead .fbtag') || {}).textContent,
    heads: [...b._$.drawer.querySelectorAll('.tune .tgrp h4')].map((h) => h.textContent),
    lines: [...b._$.drawer.querySelectorAll('.tune .tline')].map((x) => [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')),
    knobs: [...b._$.drawer.querySelectorAll('.tune .tline .tk')].map((x) => x.dataset.fp.split('|')[1]),
    quiet: b._$.drawer.querySelectorAll('.tune .tline.quiet').length, pins: [...b._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const l = x.lastElementChild; return l.matches('.tpin[data-act="tune-pin"]') ? l.getAttribute('aria-pressed') : 'none'; }).join(), inline: b._$.drawer.querySelectorAll('.tune .tline .tlt .tpin').length,
    unit: (b._$.drawer.querySelector('.tune .tline .tnumk .tu') || {}).textContent, lead: (b._$.drawer.querySelector('.tune .tleadl') || {}).textContent,
    save: (b._$.drawer.querySelector('[data-act="tune-keep"]') || {}).disabled, why: (b._$.drawer.querySelector('.tfoot .dreason') || {}).textContent,
    old: b._$.drawer.querySelectorAll('.tune .tnav, .tune [data-act="tune-fold"], .tune [data-act="tune-cfg"], .tune [data-act="tune-runs"], .tune [data-act="tune-ha"], .tune .tstep, .tune .fbsw').length,
    frame: !!b._$.drawer.querySelector('iframe'), add: !!b._$.drawer.querySelector('.tune [data-act="tune-add"]'), sets: b._$.drawer.querySelectorAll('.tune .tsets, .tune .tfld').length,
  }));
  // 0.37.0 (the Tune rework): the automation read as sentences, its numbers and times controls in them
  check('0.37.0 Tune reads as what it does: When, Only if and Then, each step a sentence (0.29.0: a list of values under YAML\'s words)',
    first.heads.join('|') === 'When|Only if|Then' && first.lines.length === 5 && first.lines[0] === 'Movement Backyard has been off for []' && /closed/i.test(first.lines[1]) && first.lines[3] === 'Wait []' && /Bed light, brightness pct \[\]$/i.test(first.lines[4]), first);
  // (0.37.0rc2) one pin a line, the last thing on it (a column down the right edge), none inside the sentence
  check('0.37.0 ... a control where each number and time is, in the order it happens, with its unit; every line has one pin, at its right edge; a step with nothing to tune is a quiet line',
    first.knobs.join() === [['triggers', 0, 'for'], ['actions', 1, 'delay'], ['actions', 2, 'data', 'brightness_pct']].map((x) => JSON.stringify(x)).join() && first.pins === 'false,false,false,false,false' && first.inline === 0 && first.quiet === 2 && first.unit === '%', first);
  check('0.37.0 ... its name and status at the top; none of the buttons the panel has already, no folds, no Configure, no step switches; its name, description and run mode under Settings (b10: always there)',
    first.title === 'Bed light: motion off' && first.status === 'On' && first.old === 0 && !first.frame && first.add && first.sets === 4 && /Change a value where it is/.test(first.lead), first);
  check('0.24.0 ... Save is off until something changes, and says why', first.save && /Nothing changed/.test(first.why), first);

  // a duration (the trigger's for), a step switched off (the condition), a service's number (brightness)
  const inp = (pathArr, extra = '') => `.tune [data-p='${JSON.stringify(pathArr)}']${extra}`;
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const dur0 = await el(page, (bb, sel) => { const g = bb._$.drawer.querySelector(sel).closest('.tdur'), n = g.querySelector('[data-u="n"]'), u = g.querySelector('[data-u="unit"]'); return { one: g.classList.contains('tdone'), n: n && n.value, unit: u && u.value, boxes: g.querySelectorAll('input').length }; }, inp(['triggers', 0, 'for']));
  check('0.37.0 a duration is one number and its unit (0.24.0: always hours, minutes and seconds)', dur0.one && dur0.n === '5' && dur0.unit === 'm' && dur0.boxes === 1 && await put(inp(['triggers', 0, 'for'], '[data-u="n"]'), '10'), dur0);
  const cm = await stepMenu(page, ['conditions', 0]);
  check('0.37.0 a step is switched off from its own menu (0.24.0: a switch on every step)', cm.filter((x) => x.act === 'tune-on').length === 1 && /Switch this step off/.test(cm.find((x) => x.act === 'tune-on').text), cm);
  await stepAct(page, ['conditions', 0], 'tune-on');
  await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].draft.conditions[0].enabled === false) || null), 3000);
  check('0.24.0 a service\'s number is tuned in place', await put(inp(['actions', 2, 'data', 'brightness_pct']), '60'), null);
  const mid = await el(page, (bb) => ({ draft: bb._tune.cur.items[0].draft, count: (bb._$.drawer.querySelector('.tfoot .tcount') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-keep"]').disabled, ed: bb._$.drawer.querySelectorAll('.tune .tk.ed').length, off: bb._$.drawer.querySelectorAll('.tune .tline.off').length, tag: (bb._$.drawer.querySelector('.tune .tline.off .fbtag') || {}).textContent, menu: null }));
  mid.menu = await stepMenu(page, ['conditions', 0]);
  check('0.24.0 ... each written the way it was (a "HH:MM:SS" duration stays one), the switch as enabled: false', mid.draft.triggers[0].for === '00:10:00' && mid.draft.conditions[0].enabled === false && mid.draft.actions[2].data.brightness_pct === 60, mid.draft);
  check('0.24.0 ... the count of changes, Save on, what\'s edited marked, the step off said Off with the way to switch it on again', /3 changes/.test(mid.count) && !mid.save && mid.ed === 2 && mid.off === 1 && mid.tag === 'Off' && /Switch this step on/.test((mid.menu.find((x) => x.act === 'tune-on') || {}).text), mid);

  // Try in sandbox: the unsaved values run; ← comes back with them
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sb = await el(page, (bb, k) => { const it = bb._sbx.eng.items.get(k); return { cfg: it && it.cfg, back: !!bb._$.drawer.querySelector('.dhead [data-act="go-back"]'), toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent }; }, K);
  check('0.24.0 Try in sandbox runs the unsaved values in place of the saved config', sb.cfg && sb.cfg.triggers[0].for === '00:10:00' && sb.cfg.conditions[0].enabled === false && sb.cfg.id === uid, sb.cfg);
  check('0.24.0 ... with a way back to the changes, and no "not saved" toast for its own sandbox', sb.back && !/aren't saved/.test(sb.toast), sb);
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  const back = await el(page, (bb) => ({ draft: bb._tune.cur.items[0].draft, count: (bb._$.drawer.querySelector('.tfoot .tcount') || {}).textContent, m: bb._$.drawer.querySelector('.tune .tdur [data-u="n"]').value }));
  check('0.24.0 ... ← brings the panel back with the changes as they were', back.draft.triggers[0].for === '00:10:00' && /3 changes/.test(back.count) && back.m === '10', back);

  // closed with changes: kept, and said so; opened again, they're there
  await fbq(page, '.drawer .dhead [data-act="close"]').click();
  const kept = await el(page, (bb, k) => ({ bar: bb._$.dftbar.hidden ? '' : bb._$.dftbar.textContent, has: bb._tune.drafts.has(k), tag: !!bb._els.get(k).querySelector('.dfttag'), held: !!bb._tune.cur }), K);
  check('0.39.2 (0.24.0) closing with changes keeps them: the bar over the board says how many aren\'t deployed, and the box is marked', /3 changes not deployed/.test(kept.bar) && /See what changes/.test(kept.bar) && /Deploy/.test(kept.bar) && kept.has && kept.tag, kept);
  check('0.39.2 ... and Edit has let go of what it had open', !kept.held, kept);
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].draft) || null), 8000);
  check('0.24.0 ... opened again, the changes are there', await el(page, (bb) => bb._tune.cur.items[0].draft.triggers[0].for === '00:10:00'), null);

  // Save: only what changed, as one undo step
  await deployIt(page);
  await until(() => (fake.autos[uid].triggers[0].for === '00:10:00') || null, 8000);
  const want = JSON.parse(stored0); want.triggers[0].for = '00:10:00'; want.conditions[0].enabled = false; want.actions[2].data.brightness_pct = 60;
  check('0.24.0 Save writes what changed and everything else exactly as it was read (keys, their order, the mapping delay)', JSON.stringify(fake.autos[uid]) === JSON.stringify(want), fake.autos[uid]);
  const after = await until(() => el(page, (bb) => (bb._undoStack.length && !bb._tune.drafts.size && { top: bb._undoStack[bb._undoStack.length - 1].text, n: bb._undoStack.length, save: bb._$.drawer.querySelector('[data-act="tune-keep"]').disabled }) || null), 5000);
  check('0.24.0 ... one undo step, named for it; the panel shows no changes now', !!after && after.n === 1 && /Edit Bed light: motion off/.test(after.top) && after.save, after);
  await el(page, (bb) => bb._undo());
  await until(() => (JSON.stringify(fake.autos[uid]) === stored0) || null, 8000);
  check('0.24.0 Undo puts the saved config back exactly', JSON.stringify(fake.autos[uid]) === stored0, fake.autos[uid]);
  await fake.emit('automation_reloaded', {});
  const followed = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].base.triggers[0].for === '00:05:00' && bb._$.drawer.querySelector('.tune .tdur [data-u="n"]').value === '5') || null), 6000).catch(() => null);
  check('0.24.0 ... and the panel follows what\'s stored', !!followed, await el(page, (bb) => bb._tune.cur && bb._tune.cur.items[0].base.triggers[0]));

  // a change made elsewhere while changes are pending: never saved over
  await put(inp(['actions', 1, 'delay'], '[data-u="n"]'), '45');
  await api(page, 'POST', 'config/automation/config/' + uid, Object.assign({}, JSON.parse(stored0), { alias: 'Bed light: changed elsewhere' }));
  await fake.emit('automation_reloaded', {});
  const stale = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].stale && { note: (bb._$.drawer.querySelector('.tune .twarn') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-keep"]').disabled }) || null), 6000).catch(() => null);
  check('0.24.0 changed somewhere else since: said so, and Save is off', !!stale && /changed somewhere else/i.test(stale.note) && stale.save, stale);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  const fresh = await until(() => el(page, (bb) => (bb._tune.cur && !bb._tune.cur.items[0].stale && bb._tune.cur.items[0].base.alias === 'Bed light: changed elsewhere' && bb._tune.cur.items[0].base) || null), 6000).catch(() => null);
  check('0.24.0 ... Discard shows what\'s stored now', !!fresh, fresh);
  check('0.24.0 ... nothing was saved over it', fake.autos[uid].alias === 'Bed light: changed elsewhere' && fake.autos[uid].actions[1].delay.seconds === 30, fake.autos[uid]);
  // and one changed elsewhere with nothing heard of it (no reload event): Save looks before it writes
  await put(inp(['actions', 1, 'delay'], '[data-u="n"]'), '50');
  fake.autos[uid] = Object.assign({}, JSON.parse(JSON.stringify(fake.autos[uid])), { alias: 'Bed light: changed unheard' });
  await deployIt(page);
  const unheard = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].stale) || null), 6000).catch(() => null);
  check('0.24.0 ... Save reads what\'s stored first: changed with nothing heard, it isn\'t saved over either', !!unheard && fake.autos[uid].alias === 'Bed light: changed unheard' && fake.autos[uid].actions[1].delay.seconds === 30, fake.autos[uid]);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  await until(() => el(page, (bb) => (bb._tune.cur && !bb._tune.cur.items[0].stale && bb._tune.cur.items[0].base.alias === 'Bed light: changed unheard') || null), 6000).catch(() => null);

  // Edit, the panel's own (0.37.0: Tune has no second one): the editor in the drawer; nothing pending, no toast
  await fbq(page, '.drawer .iacts [data-act="open"]').click();
  const ha = await until(() => el(page, (bb) => (bb._dw.is('frame') && { url: bb._dw.state.url, toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent }) || null), 5000);
  check('0.24.0 (0.37.0) Edit from Tune opens Home Assistant\'s editor in the drawer, watched for Undo', /\/config\/automation\/edit\/fbfb_tune/.test(ha.url) && !/aren't saved/.test(ha.toast) && !!(await el(page, (bb) => !!bb._ew.get('automation:fbfb_tune'))), ha);
  // 0.24.0's drawer service: Problems opened over the editor ends its watch (it stayed on before)
  await el(page, (bb) => bb._openProblems());
  await until(() => el(page, (bb) => !bb._ew.get('automation:fbfb_tune') || null), 4000).catch(() => null);
  check('0.24.0 the drawer service: opening Problems over Home Assistant\'s editor ends the editor\'s watch', await el(page, (bb) => bb._dw.is('problems') && !bb._ew.get('automation:fbfb_tune')), null);
  check('0.24.0 Tune panel: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.24.0 a blueprint automation is tuned by its inputs (the blueprint's own selectors), tried in the sandbox with Home
// Assistant filling the blueprint in, saved as inputs; one set up in YAML is shown and can't be changed
test('0.24.0 Tune panel: a blueprint\'s inputs, and one set up in YAML', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const BP = 'automation.backyard_motion_light';
  const e = fake.entities.get(BP); e.labels = (e.labels || []).concat(lid);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, BP), 8000);
  const asked = [];
  fake.bpSubstitute = (m) => { asked.push(m); return { substituted_config: { triggers: [{ trigger: 'state', entity_id: m.input.motion_entity, from: 'off', to: 'on' }], actions: [{ action: 'light.turn_on', target: m.input.light_target }, { delay: m.input.no_motion_wait }], mode: 'restart' } }; };
  await editBox(page, BP);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tbpf')) || null), 8000);
  const v = await el(page, (bb) => ({ note: (bb._$.drawer.querySelector('.tune .tnote') || {}).textContent, labels: [...bb._$.drawer.querySelectorAll('.tune .town .tbpf .fbl')].map((x) => x.textContent), pins: bb._$.drawer.querySelectorAll('.tune .town .tbpf [data-act="tune-pin"]').length,
    lines: bb._$.drawer.querySelectorAll('.tune .tline, .tune .tgrp').length, own: bb._$.drawer.querySelectorAll('.tune .tgrp, .tune .tline [data-act="tune-st-open"], .tune .taddbox').length, sets: bb._$.drawer.querySelectorAll('.tune .tsets').length, add: !!bb._$.drawer.querySelector('.tune [data-act="tune-add"]') }));
  check('0.24.0 (0.37.0) a blueprint automation shows its inputs (named by the blueprint), a pin on each; its name and description under Settings; no steps of its own to change',
    /Motion-activated Light/.test(v.note) && v.labels.includes('Wait time') && v.pins === v.labels.length && v.own === 0 && v.sets === 1 && !v.add, v);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector(`.tune [data-p='${JSON.stringify(['use_blueprint', 'input', 'no_motion_wait'])}']`); const t = bb._tuneItemOf(i.dataset.k); bb._tuneSet(t, bb._tuneFieldOf(t, i.dataset.p), 300); });
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sb = await el(page, (bb, k) => { const it = bb._sbx.eng.items.get(k); return it && it.cfg; }, BP);
  check('0.24.0 Try in sandbox: Home Assistant fills the blueprint in with the unsaved inputs, and that runs', asked.length && asked[asked.length - 1].input.no_motion_wait === 300 && sb && sb.actions[1].delay === 300 && sb.id === '4001', { asked, sb });
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].bp) || null), 8000);
  await deployIt(page);
  await until(() => (fake.autos['4001'].use_blueprint.input.no_motion_wait === 300) || null, 8000);
  check('0.24.0 ... Save writes the input, the blueprint and its other inputs untouched', fake.autos['4001'].use_blueprint.path === 'homeassistant/motion_light.yaml' && fake.autos['4001'].use_blueprint.input.motion_entity === 'binary_sensor.movement_backyard', fake.autos['4001']);

  // one set up in YAML: shown, not changeable, nothing to try
  const Y = 'automation.fb_tune_yaml';
  fake.entities.set(Y, { entity_id: Y, id: 'fbidtuneyaml', platform: 'automation', unique_id: 'tune_yaml_uid', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'YAML light', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autoByEntity[Y] = { id: 'tune_yaml_uid', alias: 'YAML light', triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] };
  await fake.setState(Y, 'on', { friendly_name: 'YAML light', id: 'tune_yaml_uid', last_triggered: null, mode: 'single', current: 0 });
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, Y), 8000);
  await editBox(page, Y);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].ro && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const y = await el(page, (bb) => ({ cfg: bb._$.drawer.querySelectorAll('.tune [data-act="tune-pin"], .tune [data-act="tune-add"], .tune [data-act="tune-step"]').length, knobs: bb._$.drawer.querySelectorAll('.tune .tline .tk').length, status: (bb._$.drawer.querySelector('.dhead .fbtag') || {}).textContent, note: (bb._$.drawer.querySelector('.tune .tnote') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-keep"]').disabled, why: (bb._$.drawer.querySelector('.tfoot .dreason') || {}).textContent, tryOn: !!bb._$.drawer.querySelector('[data-act="tune-try"]'), off: [...bb._$.drawer.querySelectorAll('.tune input, .tune select')].every((x) => x.disabled) }));
  check('0.24.0 one set up in YAML is shown, said so, every field off, no Try, Save off with the reason', /Set up in YAML/.test(y.note) && y.save && /YAML/.test(y.why) && !y.tryOn && y.off && y.knobs === 1, y);
  check('0.29.0 (0.37.0) ... marked Read only, with no pins, nothing to add and no step to switch', y.status === 'Read only' && y.cfg === 0, y);
  check('0.24.0 blueprint and YAML: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.24.0 the box's More menu (what's used less often, for what the box is); Tune on a UI helper (its settings); pins
// shared by the function, which follow a step by what it is; the function's Tune: pinned values from several parts,
// reviewed in words, tried together in the sandbox, saved as one Undo step
test('0.24.0 Tune: More menu, a helper\'s settings, pins and the function\'s Tune', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_tune2', uid = 'fbfb_tune2';
  await addPiece(page, fake, K, { alias: 'Hall motion off', mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 40 } }] }, [lid]);
  const made = await fake._helper('timer', 'create', { name: 'Tune timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  fake.entities.get(TM).labels = [lid];
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [K, TM]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });

  // More: the rest, for what the box is
  await el(page, (bb, k) => bb._select(k), K);
  await moreMenu(page);
  const menu = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [data-act], .menu .msep')].map((x) => x.dataset.act || '|'));
  check('0.24.0 More on an automation: traces, then watch, Replace, then keep and remove, then delete, in groups (0.37.0: Where used is its Uses tab, Turn off a button)',
    ['trace', 'watch', 'rep-box', 'keep', 'remove', 'delete'].every((a) => menu.includes(a)) && menu.filter((x) => x === '|').length >= 3 && !menu.includes('ts-inspect') && !menu.includes('tune') && !menu.includes('impact') && !menu.includes('toggle') && menu[0] !== '|' && menu[menu.length - 1] !== '|', menu);
  await page.keyboard.press('Escape');
  await el(page, (bb, k) => bb._select(k), TM);
  await panelFor(page);
  const tbar = await el(page, (bb) => ({ acts: [...bb._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), tabs: [...bb._$.drawer.querySelectorAll('.itabs [role="tab"]')].map((x) => x.dataset.v).join() }));
  await moreMenu(page);
  const tmenu = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [data-act]')].map((x) => x.dataset.act));
  await page.keyboard.press('Escape');
  check('0.24.0 (0.37.0) a UI helper\'s panel: Edit (its settings) first and More; Tune and History are tabs; Home Assistant\'s own history is in More', /^edit(,test)?,node-more$/.test(tbar.acts) && tbar.tabs === 'overview,tune,history,uses' && tmenu.includes('history'), { tbar, tmenu });
  await el(page, (bb, k) => bb._select(k), K);
  await barAct(page, 'runs-item');
  const runs = await until(() => el(page, (bb) => (bb._dw.is('debug') && bb._dbg && bb._dbg.only && bb._$.drawer.querySelector('.donly').textContent && { key: bb._dbg.only, tab: bb._dbgFlt, only: bb._$.drawer.querySelector('.donly').textContent }) || null), 8000);
  check('0.24.0 Runs on an automation\'s bar lists its own runs (0.37.0: History, narrowed to it, on its Runs)', runs.key === K && runs.tab === 'run' && /Hall motion off/.test(runs.only), runs);

  // Tune on the helper: its settings, the duration in its own form, tried in the sandbox, saved and undone
  await el(page, (bb, k) => bb._select(k), TM);
  await barAct(page, 'tune');
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const inp = (k, p, extra = '') => `.tune [data-k="${k}"][data-p='${JSON.stringify(p)}']${extra}`;
  await put(inp(TM, ['duration'], '[data-u="n"]'), '10');
  const hd = await el(page, (bb) => bb._tune.cur.items[0].draft);
  check('0.24.0 a helper\'s duration is tuned, written as it was ("00:10:00")', hd.duration === '00:10:00' && hd.name === 'Tune timer', hd);
  const hv = await el(page, (bb) => ({ rows: [...bb._$.drawer.querySelectorAll('.tune .town .tfld')].map((x) => x.dataset.fp.split('|')[1]), cfg: !!bb._$.drawer.querySelector('[data-act="tune-cfg"]'), pins: bb._$.drawer.querySelectorAll('.tune .town [data-act="tune-pin"]').length }));
  check('0.37.0 a helper\'s Tune is its settings, a pin on each (b10: its name and its icon among them); no Configure screen', hv.rows.join() === '["name"],["duration"],["restore"],["icon"]' && hv.pins === 4 && !hv.cfg, hv);
  await fbq(page, `.drawer .tune [data-act="tune-pin"][data-k="${TM}"][data-sig="h#duration"]`).click();
  const pinned1 = await el(page, (bb, k) => { const x = bb._$.drawer.querySelector(`.tune [data-act="tune-pin"][data-k="${k}"][data-sig="h#duration"]`); return { pressed: x.getAttribute('aria-pressed'), on: x.classList.contains('on'), focus: bb.shadowRoot.activeElement === x, draft: bb._tune.cur.items[0].draft.duration }; }, TM);
  check('0.37.0 a pin is pressed where the value is: it says so, keeps the focus, and what was typed stays', pinned1.pressed === 'true' && pinned1.on && pinned1.focus && pinned1.draft === '00:10:00', pinned1);
  check('0.24.0 a value pinned is kept in the function\'s layout (shared), and undoable', await el(page, (bb, [l, k]) => (bb._layout(l).pins || []).some((p) => p.k === k && p.sig === 'h#duration') && /Pin a step or a value/.test(bb._undoStack[bb._undoStack.length - 1].text), [lid, TM]), null);
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sbt = await el(page, (bb, k) => (bb._sbx.eng.get(k) || {}).attributes, TM);
  check('0.24.0 Try in sandbox runs the helper with its unsaved settings', sbt && sbt.duration === '0:10:00', sbt);
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].draft.duration === '00:10:00') || null), 8000);
  await deployIt(page);
  const item = () => (fake.helperLists.timer || []).find((x) => x.id === made.id);
  await until(() => (item().duration === '00:10:00') || null, 6000);
  check('0.24.0 Save updates the helper through Home Assistant\'s own helper update, its other settings as they were', item().duration === '00:10:00' && item().restore === false && item().name === 'Tune timer', item());
  await stepNamed(page, /^Tune Tune timer/);
  await el(page, (bb) => bb._undo());
  await until(() => (item().duration === '00:05:00') || null, 6000);
  check('0.24.0 ... and Undo puts it back', item().duration === '00:05:00', item());

  // pins in the automation, then the function's Tune with both parts
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const sigs = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-pin"]')].map((b) => b.dataset.sig));
  const forSig = sigs.find((x) => /#for$/.test(x)), briSig = sigs.find((x) => /#data\.brightness_pct$/.test(x));
  check('0.24.0 a value\'s pin names its step by what it is, not where it is or its value', !!forSig && !!briSig && !/\d+>|"0"|00:05/.test(forSig) && /binary_sensor\.movement_backyard/.test(forSig), sigs);
  await fbq(page, `.drawer [data-act="tune-pin"][data-sig="${forSig}"]`).click();
  await fbq(page, `.drawer [data-act="tune-pin"][data-sig="${briSig}"]`).click();
  await el(page, (bb) => bb._closeDrawer());
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelectorAll('.tune .tfn').length === 2) || null), 8000);
  const fnv = await el(page, (bb) => ({ secs: [...bb._$.drawer.querySelectorAll('.tune .tfn h4')].map((h) => h.textContent), fields: bb._$.drawer.querySelectorAll('.tune .tfn .tfld, .tune .tfn .tvc').length, lines: [...bb._$.drawer.querySelectorAll('.tune .tfn .tvc .tlt')].map((x) => [...x.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')),
    pins: [...bb._$.drawer.querySelectorAll('.tune .tfn [data-act="tune-pin"]')].map((x) => x.getAttribute('aria-pressed')).join(), sup: bb._$.drawer.querySelectorAll('.tune .tsup').length, open: [...bb._$.drawer.querySelectorAll('.tune .tfn [data-act="tune-open"]')].map((x) => x.textContent).join('|') }));
  check('0.24.0 (0.37.0) Tune in the toolbar: the function\'s pinned values, a section per part with the way to all its values, each value in its step\'s sentence with its pin pressed', fnv.secs.join('|') === 'Tune timer|Hall motion off' && fnv.fields === 3
    && fnv.lines.join('|') === 'Movement Backyard has been off for []|Turn on Bed Light, brightness pct []' && fnv.pins === 'true,true,true' && fnv.sup === 0 && fnv.open === 'All of it|All of it', fnv);
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="n"]'), '15');
  await put(inp(TM, ['duration'], '[data-u="n"]'), '20');
  await fbq(page, '.drawer [data-act="tune-review"]').click();
  const rev = await el(page, (bb) => ({ n: bb._$.drawer.querySelector('[data-act="tune-review"]').textContent, items: [...bb._$.drawer.querySelectorAll('.trev li')].map((x) => x.textContent) }));
  check('0.24.0 Review: what changes, in words, before saving', /2 changes/.test(rev.n) && rev.items.some((x) => /Hall motion off: .*For: 5 min → 15 min/.test(x)) && rev.items.some((x) => /Tune timer: Duration: 5 min → 20 min/.test(x)), rev);
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const both = await el(page, (bb, [a, b]) => ({ cfg: (bb._sbx.eng.items.get(a) || {}).cfg, t: (bb._sbx.eng.get(b) || {}).attributes, back: !!bb._$.drawer.querySelector('[data-act="go-back"]') }), [K, TM]);
  check('0.24.0 ... tried together in the sandbox', both.cfg && both.cfg.triggers[0].for === '00:15:00' && both.t && both.t.duration === '0:20:00' && both.back, both);
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._tune.cur && bb._tune.cur.items.filter((t) => bb._tuneDirty(t)).length === 2) || null), 8000);
  await deployIt(page);
  await until(() => (fake.autos[uid].triggers[0].for === '00:15:00' && item().duration === '00:20:00') || null, 8000);
  const st1 = await until(() => el(page, (bb) => (bb._undoStack.length && /Edit 2 parts of Garage/.test(bb._undoStack[bb._undoStack.length - 1].text) && bb._undoStack[bb._undoStack.length - 1].text) || null), 5000).catch(() => null);
  check('0.24.0 ... saved together, as one Undo step', !!st1 && fake.autos[uid].triggers[0].for === '00:15:00' && item().duration === '00:20:00', { st1, a: fake.autos[uid].triggers[0], t: item() });
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[uid].triggers[0].for === '00:05:00' && item().duration === '00:05:00') || null, 8000);
  check('0.24.0 ... and one Undo takes both back', fake.autos[uid].triggers[0].for === '00:05:00' && item().duration === '00:05:00', null);

  // the step moves and its value changes elsewhere: its pin still finds it
  fake.autos[uid] = Object.assign({}, fake.autos[uid], { triggers: [{ trigger: 'time', at: '23:00:00' }, Object.assign({}, fake.autos[uid].triggers[0], { for: '00:07:00' })] });
  await fake.emit('automation_reloaded', {});
  await el(page, (bb) => { bb._closeDrawer(); bb._store.changed('cfg:'); });
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelectorAll('.tune .tfn').length === 2) || null), 8000);
  const moved = await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune [data-k="${k}"][data-u="n"]`); return { p: i && i.dataset.p, m: i && i.value, gone: bb._$.drawer.querySelectorAll('.tune .fbrow').length }; }, K);
  check('0.24.0 a pin follows its step when another is added before it and its value changes', moved.p === JSON.stringify(['triggers', 1, 'for']) && moved.m === '7' && moved.gone === 0, moved);
  check('0.24.0 Tune with helpers, pins and the function\'s panel: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.27.0 Tune\'s Review says what else uses what\'s changed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const made = await fake._helper('timer', 'create', { name: 'Impact timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  await addPiece(page, fake, 'automation.fb_impact_user', { alias: 'Starts the impact timer', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'timer.start', target: { entity_id: TM } }] });
  const lid = await el(page, (b) => b._data.ui.current);
  fake.entities.get(TM).labels = [lid];
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, TM), 8000);
  await el(page, (bb, k) => bb._openTune(bb._model.nodes.get(k)), TM);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune [data-k="${k}"][data-p='["duration"]'][data-u="n"]`); i.focus(); i.value = '10'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }, TM);
  await fbq(page, '.drawer [data-act="tune-review"]').click();
  const line = await until(() => el(page, (bb) => { const x = bb._$.drawer.querySelector('.trev .trimp'); return x ? x.textContent.replace(/\s+/g, ' ') : null; }), 8000);
  check('0.27.0 Tune\'s Review: a helper changed, and what else uses it', /Impact timer is also used by Starts the impact timer/.test(String(line)), line);
  check('0.27.0 Tune\'s Review: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 the Tune rework (after a first evening with it on a phone): a component's Tune reads as what it does, with a
// control in each sentence where a number or a time is, its unit after it, and a pin after each control; a duration is
// one number and its unit; anything else (a state, a text, the name, the run mode) is added from "not listed"; a step's
// menu switches it off, explains its template, makes a value a setting; the function's Tune is never empty: what's
// pinned, then each other part's main values, each with a pin. (0.29.0's Quick Tune: the values worth tuning, the
// folds and a component's Configure screen are gone; a click beside the drawer still keeps unsaved changes)
test('0.37.0 Tune: sentences with knobs, units, one-field durations, not listed, a pin on each value, a step\'s menu, and the function\'s Tune never empty', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_quick', uid = 'fbfb_quick', K2 = 'automation.fb_fan', Y = 'automation.fb_quick_yaml';
  await fake.setState('sensor.fb_lux', '12', { friendly_name: 'Porch brightness', unit_of_measurement: 'lx' });
  await addPiece(page, fake, K, { alias: 'Porch light: dusk', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on', for: '00:00:10' }],
    conditions: [{ condition: 'numeric_state', entity_id: 'sensor.fb_lux', below: 30 }, { condition: 'time', after: '17:30:00', before: '23:30:00' }, { condition: 'template', value_template: '{{ is_state("cover.garage_door", "closed") }}' }],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 30, transition: 2, effect: 'calm' } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, K2, { alias: 'Hall fan', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '01:01:01' }], actions: [{ delay: 5 }, { delay: 5 }] }, [lid]);
  fake.entities.set(Y, { entity_id: Y, id: 'fbidquickyaml', platform: 'automation', unique_id: 'quick_yaml_uid', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'YAML morning', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autoByEntity[Y] = { id: 'quick_yaml_uid', alias: 'YAML morning', triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ delay: 20 }] };
  await fake.setState(Y, 'on', { friendly_name: 'YAML morning', id: 'quick_yaml_uid', last_triggered: null, mode: 'single', current: 0 });
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, ks) => (bb._model && ks.every((k) => bb._model.nodes.has(k))) || null, [K, K2, Y]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const lineOf = (p) => el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel); return x ? { text: [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join(''), knobs: [...x.querySelectorAll('.tk')].map((k) => k.dataset.fp.split('|')[1]), units: [...x.querySelectorAll('.tu')].map((u) => u.textContent), cls: x.className, more: !!x.querySelector('[data-act="tune-step"]') } : null; }, tline(p));
  const inp = (k, p, extra = '') => `.tune [data-k="${k}"][data-p='${P(p)}']${extra}`;
  const put = (sel, v, ev = 'input') => el(page, (bb, [s, val, e]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event(e, { bubbles: true, composed: true })); return true; }, [sel, v, ev]);
  const draft = (k) => el(page, (bb, key) => bb._tuneItemOf(key).draft, k);
  const pins = () => el(page, (bb, l) => (bb._layout(l).pins || []).map((p) => p.k + '|' + p.sig + (p.name ? '=' + p.name : '')), lid);

  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const L = { trig: await lineOf(['triggers', 0]), below: await lineOf(['conditions', 0]), win: await lineOf(['conditions', 1]), tpl: await lineOf(['conditions', 2]), on: await lineOf(['actions', 0]), wait: await lineOf(['actions', 1]), offl: await lineOf(['actions', 2]) };
  check('0.37.0 each step is a sentence with its values in place: a state that has lasted, a threshold, a window of time, an action with its level and its fade, a wait',
    L.trig.text === 'Movement Backyard has been on for []' && L.below.text === 'Porch brightness is below []' && L.win.text === 'Between [] and []' && /Bed Light, brightness pct \[\], over \[\]$/.test(L.on.text) && L.wait.text === 'Wait []', L);
  check('0.37.0 ... units where they are known: the sensor\'s own on a threshold, % on a percentage, s on a fade', L.below.units.join() === 'lx' && L.on.units.join() === '%,s', [L.below.units, L.on.units]);
  check('0.37.0 ... a step with nothing to tune is a quiet line (a template has its menu, to explain it); a text (the effect) is not offered',
    /quiet/.test(L.tpl.cls) && L.tpl.more && /quiet/.test(L.offl.cls) && L.on.knobs.join() === [P(['actions', 0, 'data', 'brightness_pct']), P(['actions', 0, 'data', 'transition'])].join(), [L.tpl, L.offl, L.on]);
  // (the sensor's box comes once the new automation's config has been read: under jitter that is after the panel)
  await until(() => el(page, (bb) => (bb._model && bb._model.nodes.has('binary_sensor.movement_backyard')) || null), 8000).catch(() => null);
  const hov = await el(page, (bb, sel) => { const x = bb._$.drawer.querySelector(sel); x.querySelector('.tlt').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true })); return { hk: x.dataset.hk, hov: bb._hov }; }, tline(['triggers', 0]));
  check('0.37.0 pointing at a step lights the box it names on the board', hov.hk === 'binary_sensor.movement_backyard' && hov.hov === hov.hk, hov);
  // (0.37.0rc3) which box a line names is settled when it is pointed at, not when the panel was drawn
  const hov2 = await el(page, (bb, sel) => { const x = bb._$.drawer.querySelector(sel).querySelector('.tlt'), over = () => x.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }));
    const k = 'binary_sensor.movement_backyard', n = bb._model.nodes.get(k); bb._model.nodes.delete(k); bb._hover(null); over(); const gone = bb._hov; bb._model.nodes.set(k, n); over(); return { gone, back: bb._hov }; }, tline(['triggers', 0]));
  check('0.37.0 ... by what is on the board when it is pointed at (a box not drawn yet lights once it is)', hov2.gone == null && hov2.back === 'binary_sensor.movement_backyard', hov2);
  const tm = await stepMenu(page, ['conditions', 2]), wm = await stepMenu(page, ['actions', 1]);
  // (b9) a step's menu also has what is done to the step itself (edit, pin, move, duplicate, delete): those have their own case
  const own = (m) => m.filter((x) => !/^tune-st-/.test(x.act)).map((x) => x.act).join();
  check('0.37.0 a step\'s menu: switch it off, explain its template; a value that Home Assistant can read from a helper can be made a setting',
    own(tm) === 'tune-on,tune-tpl' && /Explain/.test(tm.find((x) => x.act === 'tune-tpl').text) && own(wm) === 'tune-on,tune-mkset' && /Make .* a setting/.test(wm.find((x) => x.act === 'tune-mkset').text), { tm, wm });

  // a time to the minute, written back with its seconds; a duration's unit changed; hours, minutes and seconds only when it needs them
  const t0 = await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(s); return { v: i.value, step: i.getAttribute('step'), type: i.type }; }, inp(K, ['conditions', 1, 'after']));
  await put(inp(K, ['conditions', 1, 'after']), '18:00');
  check('0.37.0 a time of day is set to the minute (unless it has seconds), and written the way it was', t0.type === 'time' && t0.v === '17:30' && t0.step === null && (await draft(K)).conditions[1].after === '18:00:00', t0);
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="unit"]'), 'm', 'change');
  const d1 = (await draft(K)).triggers[0].for;
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="n"]'), '1.5');
  const d2 = (await draft(K)).triggers[0].for;
  check('0.37.0 a duration\'s unit changed keeps its number (10 s to 10 min); a part of a unit is written out ("00:01:30")', d1 === '00:10:00' && d2 === '00:01:30', [d1, d2]);
  await el(page, (bb) => { bb.shadowRoot.activeElement.blur(); bb._tuneDraw(); });
  const boxes = await el(page, (bb, s) => { const g = bb._$.drawer.querySelector(s); return g ? { one: g.closest('.tdur').classList.contains('tdone'), n: g.value } : null; }, inp(K, ['triggers', 0, 'for'], '[data-u="n"]'));
  check('0.37.0 ... drawn again, 1 min 30 s is 90 s: still one number', boxes && boxes.one && boxes.n === '90', boxes);
  await el(page, (bb) => bb._tuneDiscard());

  // not listed: what else the automation has, a step's values first then its own settings; picked, it's in its place
  await fbq(page, '.drawer .tune [data-act="tune-add"]').click();
  const menu = await el(page, (bb) => ({ title: bb._menuEl.querySelector('.mtitle').textContent, items: [...bb._menuEl.children].slice(1).map((x) => (x.classList.contains('msep') ? '|' : x.textContent)) }));
  check('0.37.0 Add a value not listed: the states and texts in its steps, said by their step (b10: its name, description and run mode are always under Settings)',
    menu.title === 'Add a value not listed…' && menu.items.join(';') === 'Movement Backyard turns on: the state it changes to;Turn on Bed Light: effect', menu);
  await el(page, (bb, p) => bb._menuEl.querySelector(`[data-act="tune-add-val"][data-p='${p}']`).click(), P(['triggers', 0, 'to']));
  const added = await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(s); return i ? { v: i.value, focus: bb.shadowRoot.activeElement === i, text: i.closest('.tk').classList.contains('ttextk') } : null; }, inp(K, ['triggers', 0, 'to']));
  const tl2 = await lineOf(['triggers', 0]);
  check('0.37.0 ... picked, the state is a control in its step, with the focus; the step still reads', added && added.v === 'on' && added.focus && added.text && tl2.knobs.length === 2 && tl2.text === 'Movement Backyard changes to [] for []', { added, tl2 });
  await put(inp(K, ['triggers', 0, 'to']), 'off');
  check('0.37.0 ... and it is changed like any other', (await draft(K)).triggers[0].to === 'off', null);
  await el(page, (bb) => bb._tuneDiscard());
  const sets = await el(page, (bb) => ({ head: (bb._$.drawer.querySelector('.tune .tsets h4') || {}).textContent, rows: [...bb._$.drawer.querySelectorAll('.tune .tsets .tfld')].map((x) => x.dataset.fp.split('|')[1]), pin: bb._$.drawer.querySelectorAll('.tune .tsets [data-act="tune-pin"]').length, after: !!bb._$.drawer.querySelector('.tune .tgrp ~ .tsets') }));
  check('0.37.0 (b10) its name, description and run mode are always under Settings, after its steps, each with a pin of its own', sets.head === 'Settings' && sets.rows.join() === '["alias"],["description"],["mode"]' && sets.pin === 3 && sets.after, sets);
  // the run mode set to queued: how many at once appears (Home Assistant's 10), and written only when it isn't 10
  await el(page, (bb, k) => { const b = [...bb._$.drawer.querySelectorAll('.tune .tsets [data-act="tune-choice"]')].find((x) => x.dataset.v === 'queued'); b.click(); }, K);
  const mx = await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune .tsets [data-p='["max"]']`); return { v: i && i.value, draft: bb._tuneItemOf(k).draft }; }, K);
  check('0.37.0 (b10) queued or parallel: how many runs at once is there to set, 10 as Home Assistant has it, and no key is written for 10', mx.v === '10' && mx.draft.mode === 'queued' && !('max' in mx.draft), mx);
  await put(inp(K, ['max']), '3');
  check('0.37.0 ... another number is written', (await draft(K)).max === 3, await draft(K));
  await el(page, (bb) => bb._tuneDiscard());
  // a text added from "not listed" and left unpinned (it isn't listed again next time, below)
  await fbq(page, '.drawer .tune [data-act="tune-add"]').click();
  await el(page, (bb, p) => bb._menuEl.querySelector(`[data-act="tune-add-val"][data-p='${p}']`).click(), P(['actions', 0, 'data', 'effect']));

  // a pin on each value: pressed in place, one layout step, the focus kept; a value added and pinned stays shown
  // (0.37.0rc2) a line has one pin, at its right edge: with one value it pins that value; with more (the trigger's
  // For and To here) it opens the list of what the line has to pin
  const pinSel = (k, re) => el(page, (bb, [key, r]) => [...bb._$.drawer.querySelectorAll(`.tune [data-act="tune-pin"][data-k="${key}"]`)].map((b) => b.dataset.sig).concat(...[...bb._$.drawer.querySelectorAll(`.tune [data-act="tune-pins"][data-k="${key}"]`)].map((b) => JSON.parse(b.dataset.s))).find((x) => new RegExp(r).test(x)), [k, re]);
  const pinClick = async (sig) => {
    const direct = await el(page, (bb, x) => { const b = [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pin"]')].find((y) => y.dataset.sig === x); if (b) { b.click(); return true; } [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pins"]')].find((y) => JSON.parse(y.dataset.s).includes(x)).click(); return false; }, sig);
    if (!direct) await el(page, (bb, x) => [...bb._menuEl.querySelectorAll('[data-act="tune-st-pin"]')].find((y) => y.dataset.sig === x).click(), sig);
    return direct;
  };
  const dSig = await pinSel(K, '#delay$'), bSig = await pinSel(K, 'brightness_pct$'), toSig = await pinSel(K, '#to$');
  const direct = [await pinClick(dSig), await pinClick(toSig)];
  const p1 = await el(page, (bb, [l, s]) => { const x = [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pins"]')].find((y) => JSON.parse(y.dataset.s).includes(s)); return { on: x.classList.contains('on'), last: x === x.closest('.tline').lastElementChild, menu: x.getAttribute('aria-haspopup'), label: x.getAttribute('aria-label'), focus: bb.shadowRoot.activeElement === x, n: bb._undoStack.length, step: bb._undoStack[bb._undoStack.length - 1].text, stored: (bb._layout(l).pins || []).map((p) => p.sig) }; }, [lid, toSig]);
  check('0.37.0 a line\'s pin is pressed once something of it is pinned: kept in the function\'s layout, one Undo step each, the focus back on it, named for its step; a line with two values lists them',
    direct.join() === 'true,false' && p1.on && p1.last && p1.menu === 'menu' && p1.focus && p1.n === 2 && /Pin a step or a value/.test(p1.step) && p1.stored.join() === [dSig, toSig].join() && /Movement Backyard turns on/.test(p1.label), { p1, direct });
  await el(page, (bb) => { bb._closeDrawer(); bb._tune.extra.clear(); });
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const again = await el(page, (bb, [a, b]) => ({ to: !!bb._$.drawer.querySelector(a), name: !!bb._$.drawer.querySelector(b), sets: bb._$.drawer.querySelectorAll('.tune .tsets').length }), [inp(K, ['triggers', 0, 'to']), inp(K, ['actions', 0, 'data', 'effect'])]);
  check('0.37.0 a value added and pinned is shown from then on; one added and not pinned is not listed again next time', again.to && !again.name && again.sets === 1, again);
  await pinClick(toSig);
  check('0.37.0 ... pressed again, it is unpinned (and not listed again, unless it was changed)', (await pins()).join() === K + '|' + dSig && !(await el(page, (bb, s) => !!bb._$.drawer.querySelector(s), inp(K, ['triggers', 0, 'to']))), await pins());

  // two steps alike can't be told apart: their pins are off and say why; a long duration keeps its three fields
  await editBox(page, K2);
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].key === k && bb._$.drawer.querySelector('.tune .tlines')) || null, K2), 8000);
  const twins = await el(page, (bb) => ({ off: [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="actions"] .tpin')].map((x) => x.disabled + ':' + x.getAttribute('aria-label')), three: [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="triggers"] .tdur input')].map((x) => x.dataset.u + '=' + x.value).join(), one: !!bb._$.drawer.querySelector('.tune .tgrp[data-key="triggers"] .tdone') }));
  check('0.37.0 two steps alike can\'t be pinned, and say why; a duration that needs them keeps hours, minutes and seconds', twins.off.length === 2 && twins.off.every((x) => /^true:Two steps here are alike/.test(x)) && twins.three === 'h=1,m=1,s=1' && !twins.one, twins);

  // click away: with an unsaved change Tune stays and says why; with none it closes
  const clickEmpty = async () => { await el(page, (bb) => { bb._view.x += 4000; bb._applyView && bb._applyView(); }); const vp = await fbq(page, '.vp').boundingBox(); await page.mouse.click(vp.x + 12, vp.y + vp.height - 12); };
  await put(inp(K2, ['triggers', 0, 'for'], '[data-u="m"]'), '5');
  await clickEmpty();
  await page.waitForTimeout(300);
  const held = await el(page, (bb) => ({ open: !!bb._dw.state, bar: bb._$.dftbar.hidden ? '' : bb._$.dftbar.textContent }));
  check('0.39.2 (0.29.0) a click beside the drawer with a change in hand: it closes as any drawer does, and the bar has the change', !held.open && /1 change not deployed/.test(held.bar), held);
  await fbq(page, '.dftbar [data-act="dft-discard"]').click();
  check('0.39.2 ... Discard on the bar lets go of it, with a way back', await until(() => el(page, (bb) => (bb._$.dftbar.hidden && !bb._tune.drafts.size && /Discarded/.test(bb._$.toast.textContent) && /Undo/.test(bb._$.toast.textContent)) || null), 3000).catch(() => false), null);

  // the function's Tune: what's pinned, then each other part's main values; a part set up in YAML has none to change
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  const fnView = () => el(page, (bb) => ({ lead: (bb._$.drawer.querySelector('.tune .tlead') || {}).textContent, sup: [...bb._$.drawer.querySelectorAll('.tune .tsup')].map((x) => x.textContent),
    secs: [...bb._$.drawer.querySelectorAll('.tune .tfn')].map((s) => ({ key: s.dataset.key, part: s.classList.contains('tpart'), name: s.querySelector('h4').textContent, open: (s.querySelector('[data-act="tune-open"]') || {}).textContent,
      lines: [...s.querySelectorAll('.tline')].map((x) => [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')), pins: [...s.querySelectorAll('.tpin')].map((x) => (x.disabled ? 'x' : x.getAttribute('aria-pressed') === 'true' ? '1' : '0')).join('') })) }));
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune .tfn')) || null), 8000);
  const f1 = await fnView(), s1 = (k) => f1.secs.find((s) => s.key === k);
  check('0.37.0 the function\'s Tune: Pinned (the part it is in, its value in its sentence, the pin pressed), then From the other parts',
    f1.sup.join('|') === 'Pinned|From the other parts' && f1.secs.length === 2 && s1(K) && !s1(K).part && s1(K).lines.join('|') === 'Wait []' && s1(K).pins === '1' && s1(K).open === 'All of it' && /What you pinned/.test(f1.lead), f1);
  check('0.37.0 ... another part\'s main values, each with a pin (two steps alike with none); a part set up in YAML is left to its own Tune',
    s1('part|' + K2) && s1('part|' + K2).name === 'Hall fan' && s1('part|' + K2).lines.join('|') === 'Wait []|Wait []|Movement Backyard has been off for []' && s1('part|' + K2).pins === 'xx0' && !f1.secs.some((s) => /yaml/i.test(s.key)), f1.secs);
  // pinned from there: it joins Pinned, the focus with it
  const fSig = await pinSel(K2, '#for$');
  await fbq(page, `.drawer .tune [data-act="tune-pin"][data-k="${K2}"][data-sig="${fSig}"]`).click();
  const f2 = await fnView(), s2 = (k) => f2.secs.find((s) => s.key === k);
  const foc2 = await el(page, (bb) => { const a = bb.shadowRoot.activeElement; return a && { act: a.dataset.act, sig: a.dataset.sig, pressed: a.getAttribute('aria-pressed') }; });
  check('0.37.0 a value pinned from the function\'s Tune joins Pinned, under its part, the focus on its pin; with every part pinned the two headings go',
    f2.sup.length === 0 && f2.secs.length === 2 && s2(K2) && !s2(K2).part && s2(K2).lines.join('|') === 'Movement Backyard has been off for []' && s2(K2).pins === '1' && foc2 && foc2.sig === fSig && foc2.pressed === 'true', { f2, foc2 });
  // changed here, saved through the same Review and Save
  await put(inp(K, ['actions', 1, 'delay'], '[data-u="n"]'), '4');
  await deployIt(page);
  await until(() => (fake.autos[uid].actions[1].delay === '00:04:00') || null, 8000);
  check('0.37.0 ... a value changed in the function\'s Tune is saved as ever (written the way it was)', fake.autos[uid].actions[1].delay === '00:04:00' && fake.autos[uid].triggers[0].for === '00:00:10', fake.autos[uid]);

  // Arrange (the function's): a name of its own shown over the sentence; Unpin all, and the function's Tune is still not empty
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tune.tfcfg') || null), 3000);
  const arr = await el(page, (bb) => ({ title: bb._$.drawer.querySelector('.dtitle').textContent, ph: [...bb._$.drawer.querySelectorAll('.tfcfg .tpname')].map((x) => x.placeholder) }));
  check('0.37.0 Arrange names each pinned value by its sentence, what it is now marked in it, not by a YAML word', /^Arrange · /.test(arr.title) && arr.ph.join('|') === 'Wait [4 min]|Movement Backyard has been off for [1 h 1 min 1 s]', arr);
  // Add values: any of a part's values, listed or not, each said by its sentence; pinned without opening the part
  await el(page, (bb, k) => { const i = bb._$.drawer.querySelector('.tfcfg .tpadd'); i.value = k; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, K);
  const avail = await until(() => el(page, (bb, k) => { const bs = [...bb._$.drawer.querySelectorAll(`.tfcfg [data-act="tune-pin"][data-k="${k}"]`)].filter((b) => /^Pin$/.test(b.textContent.trim())); return bs.length ? bs.map((b) => b.closest('.fbrow').querySelector('.fbrt').textContent) : null; }, K), 8000);
  check('0.37.0 Arrange → Add values lists a part\'s values not pinned yet by their sentences, the value marked (two in one step told apart), those not listed too (a state, its name)',
    avail.includes('Turn on Bed Light, brightness pct [30 %]') && avail.includes('Movement Backyard changes to [on] for 10 s') && avail.includes('Between [17:30] and 23:30') && avail.includes('Between 17:30 and [23:30]') && avail.includes('Name') && !avail.includes('Wait [4 min]'), avail);
  await fbq(page, `.drawer .tfcfg [data-act="tune-pin"][data-k="${K}"][data-sig="${bSig}"]`).click();
  await fbq(page, `.drawer .tfcfg [data-act="tune-up"][data-k="${K}"][data-sig="${bSig}"]`).click();
  const mv = await el(page, (bb, l) => ({ stored: (bb._layout(l).pins || []).map((p) => p.sig), foc: (bb.shadowRoot.activeElement || {}).dataset && { act: bb.shadowRoot.activeElement.dataset.act, sig: bb.shadowRoot.activeElement.dataset.sig }, step: bb._undoStack[bb._undoStack.length - 1].text }), lid);
  check('0.29.0 (0.37.0) Arrange: a pinned value moved up under its heading: the order kept in the function\'s layout, one Undo step, the focus on its other button (it is first now)',
    mv.stored.join() === [bSig, fSig, dSig].join() && /Move a pinned value/.test(mv.step) && mv.foc && mv.foc.act === 'tune-down' && mv.foc.sig === bSig, mv);
  await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(`.tfcfg .tpname[data-sig="${s}"]`); i.value = '  Porch stays lit  '; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, dSig);
  await fbq(page, '.drawer .dhead [data-act="tune-cfg-back"]').click();
  const f3 = await el(page, (bb, k) => { const s = bb._$.drawer.querySelector(`.tune .tfn[data-key="${k}"]`); return s && { name: (s.querySelector('.tvh .fbl') || {}).textContent, foc: (bb.shadowRoot.activeElement || {}).dataset && bb.shadowRoot.activeElement.dataset.act }; }, K);
  check('0.29.0 (0.37.0) a pinned value named in Arrange shows its name over its sentence; back from Arrange, the focus on Arrange', f3 && f3.name === 'Porch stays lit' && f3.foc === 'tune-cfg', f3);
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await fbq(page, '.drawer [data-act="tune-cfg-reset"]').click();
  await fbq(page, '.drawer .dhead [data-act="tune-cfg-back"]').click();
  const f4 = await fnView(), s4 = (k) => f4.secs.find((s) => s.key === k);
  check('0.37.0 nothing pinned: the function\'s Tune is each part\'s main values (four at most: what it does, what starts it, a threshold, a time, the rest of a window said in words), and says so',
    (await pins()).length === 0 && f4.sup.join() === 'Suggested' && /Each part's main values/.test(f4.lead) && f4.secs.length === 2 && f4.secs.every((s) => s.part)
    && s4('part|' + K).lines.join('|') === 'Wait []|Movement Backyard has been on for []|Porch brightness is below []|Between [] and 23:30' && s4('part|' + K).pins === '0000', f4);
  // (0.37.0rc2) the suggestions are the board's guess, out of the function's context: they can be hidden, per function
  const sugBtn = () => el(page, (bb) => { const b = bb._$.drawer.querySelector('.tune [data-act="tune-sug"]'); return b ? { text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), focus: bb.shadowRoot.activeElement === b } : null; });
  const sb0 = await sugBtn();
  await fbq(page, '.drawer .tune [data-act="tune-sug"]').click();
  const f5 = await fnView(), sb1 = await sugBtn(), kept = await el(page, (bb, l) => ({ flt: bb._flt(l).tunesug, other: bb._flt('some_other_function').tunesug, find: !!bb._$.drawer.querySelector('.tune .tfindq') }), lid);
  check('0.37.0 Hide suggestions leaves only what is pinned (here nothing, and it says so), with Find still there; kept for this function only, and Show brings them back',
    !!sb0 && sb0.text === 'Hide suggestions' && sb0.pressed === 'false' && f5.secs.length === 0 && /Suggestions hidden: values from 2 other parts/.test(f5.sup.join()) && /Nothing is pinned yet.*suggestions are hidden/.test(f5.lead)
    && sb1.text === 'Show' && sb1.pressed === 'true' && sb1.focus && kept.flt === false && kept.other === true && kept.find, { sb0, sb1, f5, kept });
  await el(page, (bb) => { bb._closeDrawer(); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune [data-act="tune-sug"]')) || null), 8000);
  const f6 = await fnView();
  await fbq(page, '.drawer .tune [data-act="tune-sug"]').click();
  const f7 = await fnView();
  check('0.37.0 ... still hidden when the panel is opened again, and back with Show', f6.secs.length === 0 && f7.secs.length === 2 && f7.sup.join() === 'Suggested', { f6, f7 });
  await el(page, (bb) => bb._undo());
  await el(page, (bb) => bb._undo());
  check('0.29.0 Undo takes back Unpin all, then the name', (await pins()).join() === [K + '|' + bSig, K2 + '|' + fSig, K + '|' + dSig].join(), await pins());

  check('0.37.0 Tune: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.31.0: the function editor. The function's Tune is its control panel: values added from any part in Configure,
// groups of the person's own, linked values (one control setting every place, each written in its own form; out of step
// said, and made the same), presets (saved, applied into the unsaved changes, saved as one step named for the preset)
test('0.31.0 function editor: add values, groups, linked values, presets', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_fe_a', B = 'automation.fb_fe_b';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, B, { alias: 'Hall light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off' }],
    actions: [{ delay: { minutes: 3 } }, { action: 'light.turn_off', target: { entity_id: 'light.ceiling_lights' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [A, B]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const dw = (fn, arg) => el(page, fn, arg);
  const change = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.value = val; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const lastStep = () => el(page, (bb) => (bb._undoStack[bb._undoStack.length - 1] || {}).text || '');

  // nothing pinned: (0.39.0b10) the first is pinned where it stands, in the part's own line, and Arrange comes with it; Add values
  // there pins from any part
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, `.drawer .tune [data-act="tune-pin"][data-k="${A}"][data-sig$="#for"]`).click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune [data-act="tune-cfg"]')) || null), 8000);
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  for (const [k, re] of [[B, /#delay$/]]) {
    await change('.tfcfg .tpadd', k);
    const sig = await until(() => dw((bb, [kk, r]) => { const b = [...bb._$.drawer.querySelectorAll(`.tfcfg [data-act="tune-pin"][data-k="${kk}"]`)].find((x) => new RegExp(r).test(x.dataset.sig)); return b ? b.dataset.sig : null; }, [k, re.source]), 8000);
    await fbq(page, `.drawer .tfcfg [data-act="tune-pin"][data-k="${k}"][data-sig="${sig}"]`).click();
  }
  const pins0 = await dw((bb, l) => bb._layout(l).pins || [], lid);
  check('0.31.0 Configure → Add values pins values from any part of the function, each a layout step', pins0.length === 2 && pins0[0].k === A && pins0[1].k === B && /Pin a step or a value/.test(await lastStep()), pins0);

  // a group, named, with a value put in it
  await fbq(page, '.drawer [data-act="tune-gadd"]').click();
  const gid = await dw((bb, l) => ((bb._layout(l).panel || {}).groups || [])[0].id, lid);
  await change(`.tfcfg .tgname[data-g="${gid}"]`, 'Evenings');
  await change(`.tfcfg .tpgrp[data-k="${A}"]`, gid);
  const g1 = await dw((bb, l) => ({ panel: bb._layout(l).panel, pins: bb._layout(l).pins }), lid);
  check('0.31.0 a group is added, named, and a value put in it (shared, in the function\'s layout)', g1.panel.groups[0].name === 'Evenings' && g1.pins.find((p) => p.k === A).g === gid && !g1.pins.find((p) => p.k === B).g, g1);
  // linked: B's delay to A's For (same kind: a duration); B joins A's group, one control, one place
  const opts = await dw((bb, k) => [...bb._$.drawer.querySelectorAll(`.tfcfg .tplink[data-k="${k}"] option`)].map((o) => o.value), B);
  await change(`.tfcfg .tplink[data-k="${B}"]`, opts.find((v) => v.startsWith(A + '|')));
  const l1 = await dw((bb, l) => bb._layout(l).pins, lid);
  check('0.31.0 two values of one kind linked: one link id, the joiner in the group of the value it joined', !!l1[0].link && l1[0].link === l1[1].link && l1[1].g === gid && /Link two values/.test(await lastStep()), l1);
  await fbq(page, '.drawer .tfoot [data-act="tune-cfg-back"]').click();

  // the panel: the group's heading, one linked control, Out of step (5 min and 3 min)
  const v1 = await until(() => dw((bb) => { const d = bb._$.drawer; return d.querySelector('.tlink') && { heads: [...d.querySelectorAll('.tune .tfn h4')].map((h) => h.textContent), fields: d.querySelectorAll('.tune .tfn .tfld').length, ctx: d.querySelector('.tlink .tctx').textContent, oos: !!d.querySelector('.tlink.oos .tlinkoff'), vals: [...d.querySelectorAll('.tlinks .tlv')].map((x) => x.textContent) }; }), 8000);
  check('0.31.0 the panel: the group\'s heading, the linked values as one control, said Out of step with each value', v1.heads.join('|') === 'Evenings' && v1.fields === 1 && /Linked: 2 places/.test(v1.ctx) && v1.oos && v1.vals.join('|') === '5 min|3 min', v1);
  await fbq(page, '.drawer [data-act="tune-link-same"]').click();
  const same = await dw((bb, k) => bb._tune.cur.items.find((t) => t.key === k).draft.actions[0].delay, B);
  check('0.31.0 Make them the same: the other place set to the first\'s value, written in its own form', JSON.stringify(same) === '{"minutes":5}', same);
  await put('.tlink [data-u="n"]', '10');
  const both = await dw((bb, [a, b]) => ({ a: bb._tune.cur.items.find((t) => t.key === a).draft.triggers[0].for, b: bb._tune.cur.items.find((t) => t.key === b).draft.actions[0].delay, oos: !!bb._$.drawer.querySelector('.tlink.oos') }), [A, B]);
  check('0.31.0 the linked control sets every place, each as it was written ("00:10:00", { minutes: 10 })', both.a === '00:10:00' && JSON.stringify(both.b) === '{"minutes":10}' && !both.oos, both);

  // a preset of the values shown, then Discard, then Apply: the values back as unsaved changes, saved as one step
  await fbq(page, '.drawer [data-act="tune-pre-new"]').click();
  await until(() => dw((bb) => bb._$.drawer.querySelector('.tprename')), 4000);
  await el(page, (bb) => { bb._$.drawer.querySelector('.tprename').value = 'Long nights'; });
  await page.keyboard.press('Enter');
  const pre = await until(() => dw((bb, l) => ((bb._layout(l).panel || {}).presets || [])[0] || null, lid), 4000);
  check('0.31.0 Save as preset keeps the values shown (each in one form), named, and the chip says it matches', pre.name === 'Long nights' && pre.vals.length === 2 && pre.vals.every((x) => x.v === 600)
    && await dw((bb) => !!bb._$.drawer.querySelector('.tpre.on')), pre);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  check('0.31.0 ... with the values back as they were, it no longer matches', await dw((bb) => !bb._$.drawer.querySelector('.tpre.on') && !!bb._$.drawer.querySelector('.tlink.oos')), null);
  await fbq(page, '.drawer [data-act="tune-pre"]').click();
  await fbq(page, '.menu [data-act="tune-pre-apply"]').click();
  const ap = await dw((bb, [a, b]) => ({ a: bb._tune.cur.items.find((t) => t.key === a).draft.triggers[0].for, b: bb._tune.cur.items.find((t) => t.key === b).draft.actions[0].delay, rev: [...bb._$.drawer.querySelectorAll('.trev li')].map((x) => x.textContent), on: !!bb._$.drawer.querySelector('.tpre.on') }), [A, B]);
  check('0.31.0 Apply puts the preset\'s values in as unsaved changes, each in its place\'s own form, and Review lists them', ap.a === '00:10:00' && JSON.stringify(ap.b) === '{"minutes":10}' && ap.rev.length === 2 && ap.on, ap);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off'), ub = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Hall light off');
  await deployIt(page);
  await until(() => (fake.autos[ua].triggers[0].for === '00:10:00' && fake.autos[ub].actions[0].delay.minutes === 10) || null, 8000);
  const st = await until(() => el(page, (bb) => { const t = (bb._undoStack[bb._undoStack.length - 1] || {}).text || ''; return /Apply Long nights to Garage/.test(t) ? t : null; }), 5000).catch(() => null);
  check('0.31.0 ... saved through Home Assistant as one Undo step, named for the preset', !!st && fake.autos[ub].actions[0].delay.minutes === 10 && JSON.stringify(Object.keys(fake.autos[ub].actions[0].delay)) === '["minutes"]', { st, b: fake.autos[ub].actions[0] });
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[ua].triggers[0].for === '00:05:00' && fake.autos[ub].actions[0].delay.minutes === 3) || null, 8000);
  check('0.31.0 ... and one Undo takes both back', fake.autos[ua].triggers[0].for === '00:05:00' && fake.autos[ub].actions[0].delay.minutes === 3, null);

  // Undo of a panel change: the group's deletion comes back with its values in it
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await fbq(page, `.drawer [data-act="tune-gdel"][data-g="${gid}"]`).click();
  check('0.31.0 a group deleted: its values stay pinned, under Other values', await dw((bb, l) => !(bb._layout(l).panel || {}).groups && bb._layout(l).pins.length === 2 && bb._layout(l).pins.every((p) => !p.g), lid), null);
  await el(page, (bb) => bb._undo());
  check('0.31.0 ... and Undo brings the group back with its values', await dw((bb, [l, g]) => (((bb._layout(l).panel || {}).groups || [])[0] || {}).id === g && bb._layout(l).pins.every((p) => p.g === g), [lid, gid]), null);
  check('0.31.0 function editor: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.32.0: Make this a setting. A linked pair of durations made one helper the automations read (labelled with the
// function, given the value, each place's template falling back to the old value), changed live from Tune (one Undo
// step), Undo taking all of it back, and Make it fixed again writing the helper's value back
test('0.32.0 Make this a setting: a linked pair, live changes, Undo, fixed again', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_set_a', B = 'automation.fb_set_b';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, B, { alias: 'Hall light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off' }],
    actions: [{ delay: { minutes: 5 } }, { action: 'light.turn_off', target: { entity_id: 'light.ceiling_lights' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [A, B]), 8000);
  // pinned and linked (the function editor's Configure, 0.31.0, set straight into the layout here)
  const sigs = await el(page, async (bb, [a, b]) => {
    const sig = async (k, re) => { const t = await bb._tuneItem(bb._model.nodes.get(k)); return bb._tuneModel(t).fields.find((x) => new RegExp(re).test(x.f.sig)).f.sig; };
    return [await sig(a, '#for$'), await sig(b, '#delay$')];
  }, [A, B]);
  await el(page, (bb, [l, a, b, s]) => { bb._layout(l).pins = [{ k: a, sig: s[0], link: 'lk' }, { k: b, sig: s[1], link: 'lk' }]; bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); }, [lid, A, B, sigs]);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off'), ub = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Hall light off');
  const step = () => el(page, (bb) => (bb._undoStack[bb._undoStack.length - 1] || {}).text || '');
  const open = async () => {
    await fbq(page, '.tools [data-act="fn-tune"]').click();
    await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tlink')) || null), 8000);
  };
  await open();

  // Make this a setting, on the linked control: both places, one helper
  await fbq(page, '.drawer .tlink [data-act="tune-mkset"]').click();
  const mk = await until(() => el(page, (bb) => { const d = bb._$.drawer; return d.querySelector('.tmk') && { title: d.querySelector('.dtitle').textContent, places: [...d.querySelectorAll('.tmkl li')].map((x) => x.textContent), name: d.querySelector('.tmkf [data-f="name"]').value, max: d.querySelector('.tmkf [data-f="max"]').value, ok: !d.querySelector('[data-act="tune-mk-ok"]').disabled }; }), 5000);
  check('0.32.0 Make this a setting on a linked control: both places listed, a name from the value, a range holding it', mk.title === 'Make this a setting' && mk.places.length === 2 && /Porch light off/.test(mk.name) && mk.max === '100' && mk.ok, mk);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lights off after'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  const eid = 'input_number.lights_off_after';
  await until(() => (typeof fake.autos[ub].actions[0].delay === 'string' && /lights_off_after/.test(fake.autos[ub].actions[0].delay)) || null, 8000);
  const made = { a: fake.autos[ua].triggers[0].for, b: fake.autos[ub].actions[0].delay, st: (fake.states.get(eid) || {}).state, unit: ((fake.states.get(eid) || {}).attributes || {}).unit_of_measurement, labels: (fake.entities.get(eid) || {}).labels };
  check('0.32.0 ... one helper made, given the value (5 min), labelled with the function; both places read it with the old value to fall back on',
    made.a === "{{ states('input_number.lights_off_after') | float(5) * 60 }}" && made.b === made.a && made.st === '5.0' && made.unit === 'min' && (made.labels || []).includes(lid), made);
  await stepNamed(page, /Make Lights off after a setting/);
  check('0.32.0 ... one Undo step, named for it', /Make Lights off after a setting/.test(await step()), await step());

  // the panel: the setting's live control (Live, the helper named), changed and let go → set at once, one step
  const live = await until(() => el(page, (bb) => { const i = bb._$.drawer.querySelector('.tlink .tlive'); return i && { v: i.value, live: /Live/.test(bb._$.drawer.querySelector('.tlink .tset').textContent), reads: /Setting: Lights off after/.test(bb._$.drawer.querySelector('.tlink .tset').textContent) }; }), 8000);
  check('0.32.0 the panel shows the setting\'s own value, live, and says what it reads', live.v === '5' && live.live && live.reads, live);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tlink .tlive'); i.value = '10'; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => ((fake.states.get(eid) || {}).state === '10.0') || null, 6000);
  await stepNamed(page, /Set Lights off after to 10/); await holds(page, eid, '10.0');
  check('0.32.0 ... a value let go is set at once through the helper\'s own action, as one Undo step; the automations are unchanged',
    (fake.states.get(eid) || {}).state === '10.0' && /Set Lights off after to 10/.test(await step()) && fake.autos[ua].triggers[0].for === made.a, await step());
  await el(page, (bb) => bb._undo());
  await until(() => ((fake.states.get(eid) || {}).state === '5.0') || null, 6000);
  check('0.32.0 ... Undo sets it back', (fake.states.get(eid) || {}).state === '5.0', null);
  await holds(page, eid, '5.0'); await stepNamed(page, /Make Lights off after a setting/);
  // (0.39.0b11) who else goes by it is said beside it, before it is changed for both: a look at the whole home is asked for where there
  // was none (a board opened on a function had none, and said nothing). Not at once: Home Assistant answers a save, and then sets what
  // was saved up again; a look begun there read its old config, or none
  await el(page, (bb) => {
    const load = bb._hhLoad; window.__looks = [];
    bb._hhLoad = function (...a) { window.__looks.push(Math.round(performance.now() - window.__drawn)); return load.apply(this, a); };
    bb._store._answers.delete('home'); window.__drawn = performance.now(); bb._tuneDraw();
  });
  const reads = () => el(page, (bb) => { const x = bb._$.drawer.querySelector('.tlink .tset'); return x ? x.textContent.replace(/\s+/g, ' ') : ''; });
  const also = await until(async () => { const x = await reads(); return /also read by/.test(x) ? x : null; }, 8000).catch(reads);
  check('0.39.0b11 ... and which other automation goes by it is said beside it', /Setting: Lights off after, also read by Hall light off/.test(also), also);
  const looks = await el(page, () => window.__looks);
  check('0.39.0b11 ... and the home is looked at for that a moment after a save, not in the middle of it', looks.length > 0 && looks[0] >= 1000, looks);
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[ua].triggers[0].for === '00:05:00' && !fake.states.has(eid)) || null, 8000);
  check('0.32.0 Undo of Make this a setting: both places have their values again, written as they were, and the helper is gone',
    fake.autos[ua].triggers[0].for === '00:05:00' && JSON.stringify(fake.autos[ub].actions[0].delay) === '{"minutes":5}' && !fake.states.has(eid), { a: fake.autos[ua].triggers[0], b: fake.autos[ub].actions[0] });

  // again, then Make it fixed again with the helper at 7 min: both places get 00:07:00; nothing else uses it, so its
  // deletion is offered
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tlink [data-act="tune-mkset"]')) || null), 8000);
  await fbq(page, '.drawer .tlink [data-act="tune-mkset"]').click();
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tmk')), 5000);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lights off after'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  await until(() => (fake.states.get(eid) && /lights_off_after/.test(String(fake.autos[ua].triggers[0].for))) || null, 8000);
  await fake.service('input_number', 'set_value', { entity_id: eid, value: 7 });
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tlink [data-act="tune-unset"]')), 8000);
  await fbq(page, '.drawer .tlink [data-act="tune-unset"]').click();
  await until(() => (fake.autos[ua].triggers[0].for === '00:07:00' && fake.autos[ub].actions[0].delay === '00:07:00') || null, 8000);
  const toast = await until(() => el(page, (bb) => { const t = bb._$.toast || bb.shadowRoot.querySelector('.toast'); return t && /nothing else uses the helper/.test(t.textContent) && t.textContent; }), 8000).catch(() => null);
  check('0.32.0 Make it fixed again: each place gets the helper\'s value back (as Home Assistant\'s editor writes a duration), one step, and deleting the helper is offered as nothing else uses it',
    fake.autos[ua].triggers[0].for === '00:07:00' && fake.autos[ub].actions[0].delay === '00:07:00' && /Make Lights off after fixed again/.test(await step()) && !!toast && /Delete the helper/.test(toast), { toast, s: await step() });
  check('0.32.0 Make this a setting: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.11 Make this a setting: the helper made but its entity not found in time is still an undo step', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_set7_a';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, a) => (bb._model && bb._model.nodes.has(a)) || null, A), 8000);
  const sig = await el(page, async (bb, a) => { const t = await bb._tuneItem(bb._model.nodes.get(a)); return bb._tuneModel(t).fields.find((x) => /#for$/.test(x.f.sig)).f.sig; }, A);
  await el(page, (bb, [l, a, s]) => { bb._layout(l).pins = [{ k: a, sig: s }]; bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); }, [lid, A, sig]);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off');
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tline [data-act="tune-step"]')) || null), 8000);
  await stepAct(page, ['triggers', 0], 'tune-mkset');
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tmk')), 5000);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lost setting'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  // Home Assistant makes the helper, but its registry entry doesn't show in time
  await el(page, (bb) => { bb._w.find = async () => null; });
  const helpers = () => ((fake.helperLists || {}).input_number || []).filter((x) => x.name === 'Lost setting').length;
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  await until(() => helpers() === 1 || null, 8000);
  await until(() => el(page, (bb) => bb._undoStack.length || null), 8000).catch(() => null);
  const st = await el(page, (bb) => ({ stack: bb._undoStack.length, top: (bb._undoStack[bb._undoStack.length - 1] || {}).text }));
  check('0.36.11 (J07) the helper was made and the automation left alone: that is an undo step', helpers() === 1 && fake.autos[ua].triggers[0].for === '00:05:00' && st.stack === 1 && /Lost setting/.test(st.top || ''), st);
  await el(page, (bb) => bb._undo());
  await until(() => helpers() === 0 || null, 8000).catch(() => null);
  check('0.36.11 (J07) ... and Undo takes the helper back', helpers() === 0, (fake.helperLists || {}).input_number);
  await ctx.close();
});

// (0.37.0b9) Edit: a step opens as Home Assistant's own editor, in place. Home Assistant's selector is stood in for here
// (it keeps what it's handed, and the test answers through it); tests/e2e/regress.test.js has the real one.
test('0.37.0 Edit: a step opens as Home Assistant\'s own editor in place; steps added, moved, duplicated and deleted; a pinned step is a module in the function\'s Edit, found and dragged', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  const K = 'automation.fb_ed', uid = 'fbfb_ed', TPL = '{{ is_state("cover.garage_door", "closed") }}';
  const CFG = { alias: 'Porch light: evening', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }],
    conditions: [TPL],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 30 } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] };
  await addPiece(page, fake, K, CFG, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const draft = () => el(page, (bb, k) => bb._tuneItemOf(k).draft, K);
  const foot = () => el(page, (bb) => bb._$.drawer.querySelector('.tfoot').textContent.replace(/\s+/g, ' ').trim());
  const open = (p) => el(page, (bb, [k, pk]) => { const x = [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-st-open"]')].find((y) => y.dataset.k === k && y.dataset.p === pk); if (x) x.click(); return !!x; }, [K, P(p)]);
  // the stand-in's box for a step (by its path) or a section's Add (by its key), and an answer given through it
  const boxOf = (p) => `.tune .selbox[data-step='${K}|${P(p)}|${p[0] === 'triggers' ? 'trigger' : p[0] === 'conditions' ? 'condition' : 'action'}']`;
  const addOf = (sec, kind) => `.tune .selbox[data-add='${K}|${P([sec])}|${kind}']`;
  const sel = (q) => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; return e && e.localName === 'ha-selector' ? { kind: Object.keys(e.selector || {})[0], value: e.value === undefined ? null : JSON.parse(JSON.stringify(e.value)), narrow: e.narrow, hass: !!e.hass } : null; }, q);
  const answer = (q, value, touch = true) => el(page, (bb, [s, v, t]) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; if (!e) return false; if (t) e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); window.__fbAnswer = v; e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true })); return true; }, [q, value, touch]);

  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .taddbox ha-selector')) || null), 6000).catch(() => null);
  const v0 = await el(page, (bb) => ({ lines: bb._$.drawer.querySelectorAll('.tune .tline').length, ways: [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-st-open"]')].map((x) => x.getAttribute('aria-expanded') + ':' + /^Edit this step: /.test(x.getAttribute('aria-label'))).join(), lead: bb._$.drawer.querySelector('.tleadl').textContent, tab: (bb._$.drawer.querySelector('.itabs [aria-selected="true"]') || {}).textContent.trim() }));
  check('0.37.0 Edit (was Tune): every step\'s line has a way to open it, named for the step, and the lead says so', v0.lines === 5 && v0.ways === Array(5).fill('false:true').join() && /open a step/.test(v0.lead) && v0.tab === 'Edit', v0);
  const adds = [await sel(addOf('triggers', 'trigger')), await sel(addOf('conditions', 'condition')), await sel(addOf('actions', 'action'))];
  check('0.37.0 under each section is Home Assistant\'s own Add: its trigger, condition and action selectors, handed nothing', adds.every(Boolean) && adds.map((a) => a.kind).join() === 'trigger,condition,action' && adds.every((a) => Array.isArray(a.value) && a.value.length === 0 && a.hass), adds);

  // a step opened: Home Assistant's editor for it, handed the step itself, in the line's place
  await open(['actions', 1]);
  await until(() => sel(boxOf(['actions', 1])), 5000);
  const o1 = await el(page, (bb, [s, k, l]) => { const b = bb._$.drawer.querySelector(s), e = b.firstElementChild, t = bb._tuneItemOf(k), a = bb.shadowRoot.activeElement; return { kind: Object.keys(e.selector)[0], own: e.value.length === 1 && e.value[0] !== t.draft.actions[1] && JSON.stringify(e.value[0]) === JSON.stringify(t.draft.actions[1]), line: !!bb._$.drawer.querySelector(l), same: t.draft === t.base, done: a && a.dataset.act === 'tune-st-open' && a.textContent.trim(), exp: a && a.getAttribute('aria-expanded'), lines: bb._$.drawer.querySelectorAll('.tune .tline').length }; }, [boxOf(['actions', 1]), K, tline(['actions', 1])]);
  check('0.37.0 a step opens as Home Assistant\'s own editor where its line was: its action selector, handed a copy of the step as a list of one (the editor changes what it is handed), the focus on Done', o1.kind === 'action' && o1.own && !o1.line && o1.lines === 4 && o1.done === 'Done' && o1.exp === 'true', o1);
  check('0.37.0 ... opening changes nothing', o1.same && /Nothing changed yet/.test(await foot()), await foot());
  await el(page, (bb, s) => { bb._$.drawer.querySelector(s).firstElementChild.value[0].data = {}; }, boxOf(['actions', 1]));
  check('0.37.0 ... and what the editor does to the step it was handed (Home Assistant\'s adds data: {} to an action in place) never reaches what was read', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base && !('data' in t.base.actions[1]); }, K)), await draft());
  await answer(boxOf(['actions', 1]), [{ delay: '00:09:00' }], false);
  check('0.37.0 what the editor says before anyone has touched it is its own housekeeping: not an edit', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, K)) && /Nothing changed yet/.test(await foot()), await draft());
  await answer(boxOf(['actions', 1]), [{ delay: '00:05:00' }]);
  const e1 = await el(page, (bb, [s, k]) => { const t = bb._tuneItemOf(k), e = bb._$.drawer.querySelector(s).firstElementChild; return { delay: t.draft.actions[1].delay, kept: t.draft.actions[0] === t.base.actions[0] && t.draft.actions[2] === t.base.actions[2] && t.draft.triggers === t.base.triggers, base: t.base.actions[1].delay, shown: e.value[0].delay }; }, [boxOf(['actions', 1]), K]);
  check('0.37.0 an edit made in it is put in the step\'s place: that step changed, every other the same object, the editor still there with its answer', e1.delay === '00:05:00' && e1.kept && e1.base === '00:02:00' && e1.shown === '00:05:00' && /1 change/.test(await foot()), e1);
  await page.evaluate(() => { window.__fbAnswer[0].alias = 'changed after answering'; });
  check('0.37.0 ... the editor going on to change what it answered with doesn\'t change the board\'s unsaved step (it kept a copy)', (await draft()).actions[1].alias === undefined, (await draft()).actions[1]);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv1 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 ... and Review says it', rv1.length === 1 && /5 min/.test(rv1[0]) && /2 min/.test(rv1[0]), rv1);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  // an edit that isn't one of the panel's own values (the trigger's To made "is not"): said step by step, never "Another value"
  await open(['triggers', 0]);
  await until(() => sel(boxOf(['triggers', 0])), 5000);
  await answer(boxOf(['triggers', 0]), [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', not_to: ['on'] }]);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv0 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 an edit made in the editor that isn\'t one of the panel\'s values is said step by step in Review, not as Another value', rv0.length >= 2 && !rv0.some((x) => /Another value/.test(x)) && rv0.some((x) => /trigger/i.test(x)), rv0);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  await answer(boxOf(['triggers', 0]), [CFG.triggers[0]]);
  check('0.37.0 ... and set back in the editor to what was stored, that step is the stored one again', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft.triggers === t.base.triggers; }, K)) && /1 change/.test(await foot()), await foot());
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['triggers', 0]));
  // a template condition written as a bare string, handed back written out: no edit
  await open(['conditions', 0]);
  await until(() => sel(boxOf(['conditions', 0])), 5000);
  await answer(boxOf(['conditions', 0]), [{ condition: 'template', value_template: TPL }]);
  check('0.37.0 a template condition written as a bare string and handed back written out is no edit', (await draft()).conditions[0] === TPL && /1 change/.test(await foot()), (await draft()).conditions);
  // Done: its line again, saying what it is now
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['actions', 1]));
  const d1 = await el(page, (bb, l) => { const x = bb._$.drawer.querySelector(l), a = bb.shadowRoot.activeElement; return x ? { n: (x.querySelector('[data-u="n"]') || {}).value, focus: !!a && a.dataset.act === 'tune-st-open' && x.contains(a) } : null; }, tline(['actions', 1]));
  check('0.37.0 Done is its line again, with what it is now, the focus on its way in', !!d1 && d1.n === '5' && d1.focus, d1);

  // Add: what Home Assistant's dialog made goes at the section's end, open
  await answer(addOf('actions', 'action'), [{ action: 'light.toggle', target: { entity_id: 'light.bed_light' } }]);
  await until(() => sel(boxOf(['actions', 3])), 4000).catch(() => null);
  const a1 = { d: await draft(), add: await sel(addOf('actions', 'action')), now: await sel(boxOf(['actions', 3])) };
  check('0.37.0 a step added through Home Assistant\'s own Add goes at the end of its section, open, and Add is empty again', a1.d.actions.length === 4 && a1.d.actions[3].action === 'light.toggle' && a1.add.value.length === 0 && !!a1.now && a1.now.value[0].action === 'light.toggle', a1);
  // the step's own menu: move, duplicate, delete
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['actions', 3]));
  const m0 = (await stepMenu(page, ['actions', 0])).map((x) => x.act), m3 = (await stepMenu(page, ['actions', 3])).map((x) => x.act), mt = (await stepMenu(page, ['triggers', 0])).map((x) => x.act);
  check('0.37.0 a step\'s menu: Edit this step first, then move (only the ways it can go), duplicate and delete; its pin is on the line, not in here', m0[0] === 'tune-st-open' && !m0.includes('tune-st-pin') && m0.includes('tune-st-down') && !m0.includes('tune-st-up') && m3.includes('tune-st-up') && !m3.includes('tune-st-down') && !mt.includes('tune-st-up') && !mt.includes('tune-st-down') && m0.slice(-2).join() === 'tune-st-dup,tune-st-del', { m0, m3, mt });
  await stepAct(page, ['actions', 3], 'tune-st-up');
  const mv = (await draft()).actions.map((a) => a.action || 'delay');
  check('0.37.0 Move up changes places with the step before', mv.join() === 'light.turn_on,delay,light.toggle,light.turn_off', mv);
  await stepAct(page, ['actions', 2], 'tune-st-dup');
  const dp = await el(page, (bb, k) => { const a = bb._tuneItemOf(k).draft.actions; return { n: a.length, twin: JSON.stringify(a[2]) === JSON.stringify(a[3]) && a[2] !== a[3] }; }, K);
  check('0.37.0 Duplicate puts a copy of its own straight after it', dp.n === 5 && dp.twin, dp);
  await stepAct(page, ['actions', 3], 'tune-st-del');
  await stepAct(page, ['actions', 2], 'tune-st-del');
  const dl = (await draft()).actions.map((a) => a.action || 'delay');
  check('0.37.0 Delete takes the step out', dl.join() === 'light.turn_on,delay,light.turn_off', dl);
  // deleted, or duplicated, inside Home Assistant's editor (its own menu): none back, or two
  await open(['actions', 2]);
  await until(() => sel(boxOf(['actions', 2])), 5000);
  await answer(boxOf(['actions', 2]), [CFG.actions[2], { action: 'light.toggle', target: { entity_id: 'light.bed_light' } }]);
  await until(async () => ((await draft()).actions.length === 4) || null, 5000);
  await answer(boxOf(['actions', 2]), []);
  await until(async () => ((await draft()).actions.length === 3) || null, 5000);
  const hd = { acts: (await draft()).actions.map((a) => a.action || 'delay'), box: await sel(boxOf(['actions', 2])), lines: await el(page, (bb) => bb._$.drawer.querySelectorAll('.tune .tline').length) };
  check('0.37.0 two back from the editor (duplicated there) are both put in; none back (deleted there) takes the step out and its editor goes', hd.acts.join() === 'light.turn_on,delay,light.toggle' && hd.box === null && hd.lines === 5, hd);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 Review says steps added and removed step by step, in the words Versions compares with', rv2.some((x) => /^Added action: /.test(x)) && rv2.some((x) => /^Removed action: /.test(x)) && !rv2.some((x) => /Another value/.test(x)), rv2);
  // saved through the one way to change things: what the draft is, one Undo step
  const want = await draft();
  await deployIt(page);
  const sv = await until(() => el(page, (bb) => (bb._undoStack.length && !bb._tune.drafts.size && bb._undoStack[bb._undoStack.length - 1].text) || null), 5000).catch(() => null);
  check('0.37.0 Save writes the draft as it is, the bare template condition as it was read; one Undo step, named Edit', JSON.stringify(fake.autos[uid]) === JSON.stringify(want) && fake.autos[uid].conditions[0] === TPL && /^Edit Porch light: evening/.test(sv || ''), { sv, got: fake.autos[uid] });

  // a step pinned whole: kept by what it is, in the function's layout
  // (0.37.0rc2) the step's own pin is at the right edge of its open editor's foot, as a line's is at the line's
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  await until(() => el(page, (bb, q) => !!bb._$.drawer.querySelector(q) || null, boxOf(['triggers', 0])), 5000);
  const ft = await el(page, (bb, q) => { const f = bb._$.drawer.querySelector(q).closest('.tstep').querySelector('.tstepft'), b = f.lastElementChild; const r = { pin: b.matches('.tpin[data-act="tune-pin"]'), label: b.getAttribute('aria-label') || '' }; if (r.pin) b.click(); return r; }, boxOf(['triggers', 0]));
  await until(() => el(page, (bb, l) => ((bb._layout(l).pins || []).length ? true : null), lid), 5000).catch(() => null);
  await el(page, (bb, q) => { const x = bb._$.drawer.querySelector(q); if (x) x.closest('.tstep').querySelector('[data-act="tune-st-open"]').click(); }, boxOf(['triggers', 0]));
  const SIG = 'trigger|state|binary_sensor.movement_backyard||||';
  const pn = await el(page, (bb, [l, q]) => { const b = bb._$.drawer.querySelector(q).lastElementChild; return { pins: (bb._layout(l).pins || []).map((p) => p.k + '|' + p.sig), step: bb._undoStack[bb._undoStack.length - 1].text, on: b.classList.contains('on'), act: b.dataset.act, label: b.getAttribute('aria-label') }; }, [lid, tline(['triggers', 0])]);
  check('0.37.0 Pin this step keeps the step by what it is (its kind and what it acts on), one layout step; the line\'s pin shows it', ft.pin && /^Pin this step/.test(ft.label) && pn.pins.join() === K + '|' + SIG && /Pin a step or a value/.test(pn.step) && pn.on && (pn.act === 'tune-pins' || /^Unpin this step/.test(pn.label)), { pn, ft });
  // the function's Edit: the pinned step is a module there, and opens to Home Assistant's editor the same way
  await el(page, (bb) => { bb._select(null); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.mode === 'fn' && bb._$.drawer.querySelector('.tune .tmod')) || null), 6000).catch(() => null);
  const fm = await el(page, (bb) => { const m = bb._$.drawer.querySelector('.tune .tmod'); return !m ? {} : { text: m.querySelector('.tlt').textContent, way: !!m.querySelector('[data-act="tune-st-open"]'), find: !!bb._$.drawer.querySelector('.tune .tfindq'), tab: (bb._$.drawer.querySelector('.itabs [aria-selected="true"]') || {}).textContent.trim() }; });
  check('0.37.0 the function\'s Edit shows a pinned step as a module: its sentence, with the way to open it; and a Find box', /Movement Backyard/.test(fm.text) && fm.way && fm.find && fm.tab === 'Edit', fm);
  await el(page, (bb) => bb._$.drawer.querySelector('.tune .tmod [data-act="tune-st-open"]').click());
  await until(() => sel(boxOf(['triggers', 0])), 5000);
  // picking another entity there changes what the step is: its pin follows it, and comes back when the changes are discarded
  await answer(boxOf(['triggers', 0]), [{ trigger: 'state', entity_id: ['cover.garage_door'], to: 'on' }]);
  const SIG2 = 'trigger|state|cover.garage_door||||';
  // (0.37.3, N39: as shown; the layout itself is written only with the save)
  const rk = await el(page, (bb, l) => bb._tunePins(l).map((p) => p.sig), lid);
  check('0.37.0 a pinned step changed into something else in the function\'s Edit (another entity picked) keeps its pin: the pin follows it', rk.join() === SIG2 && /\d changes?/.test(await foot()), { rk, foot: await foot() });
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['triggers', 0]));
  const still = await el(page, (bb) => { const m = bb._$.drawer.querySelector('.tune .tmod'); return m ? m.querySelector('.tlt').textContent : null; });
  check('0.37.0 ... so its module is still there, saying what it is now', /Garage Door/.test(still || ''), still);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  const bk = await el(page, (bb, l) => ({ sigs: (bb._layout(l).pins || []).map((p) => p.sig), text: (bb._$.drawer.querySelector('.tune .tmod .tlt') || {}).textContent }), lid);
  check('0.37.0 ... and Discard puts the pin back on what the step was', bk.sigs.join() === SIG && /Movement Backyard/.test(bk.text || ''), bk);

  // Find: a step or a value of any part, pinned from the results
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tune .tfindq'); i.focus(); i.value = 'bed light'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  const found = await until(() => el(page, (bb) => { const r = [...bb._$.drawer.querySelectorAll('.tune .tfound .fbrow')]; return r.length ? r.map((x) => ({ text: x.querySelector('.fbrm').textContent.replace(/\s+/g, ' ').trim(), btn: x.querySelector('[data-act="tune-pin"]').textContent.trim(), k: x.querySelector('[data-act="tune-pin"]').dataset.k, sig: x.querySelector('[data-act="tune-pin"]').dataset.sig })) : null; }), 5000).catch(() => null);
  const hit = (found || []).find((x) => x.k === K && /^action\|light\.turn_on/.test(x.sig) && !x.sig.includes('#'));
  check('0.37.0 Find lists the function\'s steps and values that match what is typed, each with the part it is in and a Pin', !!hit && /Bed Light/i.test(hit.text) && /Porch light: evening/.test(hit.text) && hit.btn === 'Pin' && found.every((x) => /bed light/i.test(x.text)), found);
  await el(page, (bb, sig) => [...bb._$.drawer.querySelectorAll('.tune .tfound [data-act="tune-pin"]')].find((x) => x.dataset.sig === sig).click(), hit.sig);
  const p2 = await until(() => el(page, (bb, l) => { const ps = (bb._layout(l).pins || []).map((p) => p.sig); return ps.length === 2 ? { ps, mods: bb._$.drawer.querySelectorAll('.tune .tmod').length, grips: bb._$.drawer.querySelectorAll('.tune .tpinw .tgrip').length, q: bb._$.drawer.querySelector('.tune .tfindq').value } : null; }, lid), 5000).catch(() => null);
  check('0.37.0 ... pinned from there it is a module too (what was typed stays), and with two pinned each has a grip', !!p2 && p2.ps.join() === [SIG, hit.sig].join() && p2.mods === 2 && p2.grips === 2 && p2.q === 'bed light', p2);
  // dragged into order by its grip (both in sight and clear of the pane's edges, where a drag scrolls)
  await el(page, (bb) => { const pane = bb._$.drawer.querySelector('.tune'), w = bb._$.drawer.querySelector('.tune .tpinw'); pane.scrollTop += w.getBoundingClientRect().top - pane.getBoundingClientRect().top - 60; });
  const g = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tpinw')].map((x) => { const r = x.querySelector('.tgrip').getBoundingClientRect(), w = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: w.bottom, top: w.top }; }));
  await page.mouse.move(g[0].x, g[0].y);
  await page.mouse.down();
  await page.mouse.move(g[0].x, g[1].bottom - 3, { steps: 6 });
  const mark = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tpinw')].map((x) => x.className.replace('tpinw', '').trim()).join('|'));
  await page.mouse.up();
  const dg = await until(() => el(page, (bb, l) => { const ps = (bb._layout(l).pins || []).map((p) => p.sig); return ps[1] && !ps[1].startsWith('action') ? { ps, step: bb._undoStack[bb._undoStack.length - 1].text } : null; }, lid), 5000).catch(() => null);
  check('0.37.0 a pinned module is dragged by its grip to where it should go (the place marked as it moves): one layout step', !!dg && dg.ps.join() === [hit.sig, SIG].join() && /Order of pinned/.test(dg.step) && /tdrag\|tdropa/.test(mark), { dg, mark });
  check('0.37.0 Edit: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 Edit: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0b10) Edit, the rest: a step dragged among the steps beside it; a blueprint automation's "What it does" and Take
// control; a helper's icon; a helper set up through a form in Settings, edited in Home Assistant's own form for it.
// Home Assistant's selector and form are stood in for (they keep what they're handed, the test answers through them).
test('0.37.0 Edit, the rest: a step dragged; a blueprint\'s What it does and Take control; a helper\'s icon; a setup-flow helper in Home Assistant\'s own form', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { for (const n of ['ha-selector', 'ha-form']) if (!customElements.get(n)) customElements.define(n, class extends HTMLElement {}); });
  const K = 'automation.fb_rest', BP = 'automation.backyard_motion_light', G = 'sensor.fb_warmest';
  const A = [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }];
  await addPiece(page, fake, K, { alias: 'Rest', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }, { trigger: 'time', at: '07:00:00' }], conditions: [{ condition: 'state', entity_id: 'cover.garage_door', state: 'closed' }], actions: A }, [lid]);
  fake.entities.get(BP).labels = (fake.entities.get(BP).labels || []).concat(lid);
  const made = await fake._helper('timer', 'create', { name: 'Rest timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  fake.entities.get(TM).labels = [lid];
  fake.helperEntries.push({ entry_id: 'fbmm1', domain: 'min_max', title: 'Warmest', options: { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'max', round_digits: 1 } });
  fake.entities.set(G, Object.assign({}, fake.entities.get(TM), { entity_id: G, unique_id: 'fbmm1', platform: 'min_max', config_entry_id: 'fbmm1', original_name: 'Warmest', labels: [lid], id: 'r_fbmm1' }));
  await fake.setState(G, '21', { friendly_name: 'Warmest' });
  const asked = [];
  fake.bpSubstitute = (m) => { asked.push(m); if (m.input.no_motion_wait === 'bad') throw Object.assign(new Error('Missing input'), { code: 'unknown_error' }); return { substituted_config: { triggers: [{ trigger: 'state', entity_id: m.input.motion_entity, from: 'off', to: 'on' }], actions: [{ action: 'light.turn_on', target: m.input.light_target }, { delay: m.input.no_motion_wait }], mode: 'restart' } }; };
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, ks) => (bb._model && ks.every((k) => bb._model.nodes.has(k))) || null, [K, BP, TM, G]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const foot = () => el(page, (bb) => bb._$.drawer.querySelector('.tfoot').textContent.replace(/\s+/g, ' ').trim());
  const draftOf = (k) => el(page, (bb, key) => bb._tuneItemOf(key).draft, k);
  const answer = (q, value, touch = true) => el(page, (bb, [s, v, t]) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; if (!e) return false; if (t) e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true })); return true; }, [q, value, touch]);

  // ---- a step dragged by its grip among the steps of its list
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  // (0.39.0b6: the steps it is dragged among are in the middle of the pane, not at the edge that scrolls it)
  await el(page, (bb) => { const l = [...bb._$.drawer.querySelectorAll('.tune .tline')].filter((x) => /^\["actions"/.test(x.dataset.key)); l[1].scrollIntoView({ block: 'center' }); });
  // (0.39.0b8: once they sit still: what is known of a value comes under it when it is read, and moves the ones below)
  const tops = () => el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => Math.round(x.getBoundingClientRect().top)).join());
  await until(async () => { const was = await tops(); await new Promise((r) => setTimeout(r, 600)); return (await tops()) === was ? true : null; }, 10000).catch(() => null);
  const grips = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const g = x.querySelector('.tsgrip'), r = g && g.getBoundingClientRect(), w = x.getBoundingClientRect(); return { key: x.dataset.key, grip: !!g, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, top: w.top, bottom: w.bottom }; }));
  const ga = grips.filter((g) => /^\["actions"/.test(g.key));
  check('0.37.0 (b10) a step with others beside it has a grip; one alone in its list (the only condition) has none', ga.length === 3 && ga.every((g) => g.grip) && grips.find((g) => g.key === P(['triggers', 0])).grip && grips.find((g) => g.key === P(['conditions', 0])).grip === false, grips);
  await page.mouse.move(ga[0].x, ga[0].y);
  await page.mouse.down();
  await page.mouse.move(ga[0].x, ga[2].bottom - 3, { steps: 6 });
  const mark = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => (x.classList.contains('tdrag') ? 'drag' : x.classList.contains('tdropa') ? 'after' : x.classList.contains('tdropb') ? 'before' : '-')).join());
  await page.mouse.up();
  const moved = (await draftOf(K)).actions.map((a) => a.action || 'delay');
  check('0.37.0 (b10) dragged by its grip to the end of its list (where it will go marked as it moves), the step is there in the unsaved changes; the trigger is no place to drop it', moved.join() === 'delay,light.turn_off,light.turn_on' && mark === '-,-,-,drag,-,after' && /change/.test(await foot()), { moved, mark });
  // ... and only among the steps of its own list: over a trigger (which has a grip of its own), nothing is marked and nothing moves
  // (0.39.0b10: both in sight, clear of the pane's edges. Held near one it scrolls, and what is under the pointer is something else a moment later)
  await el(page, (bb) => { const p = bb._$.drawer.querySelector('.tune'), t = p.querySelector('.tgrp[data-key="triggers"] .tline'); if (t) p.scrollTop += t.getBoundingClientRect().top - p.getBoundingClientRect().top - 90; });
  const g2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const g = x.querySelector('.tsgrip'), r = g && g.getBoundingClientRect(), w = x.getBoundingClientRect(); return { key: x.dataset.key, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, mid: w.top + w.height / 2 }; }));
  const from = g2.find((g) => /^\["actions",1\]/.test(g.key)), trig = g2.find((g) => /^\["triggers",0/.test(g.key));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, trig.mid, { steps: 6 });
  const mark2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="triggers"] .tline')].some((t) => t.classList.contains('tdropa') || t.classList.contains('tdropb')));
  await page.mouse.up();
  check('0.37.0 (b10) a step is dragged only among the steps of its own list: over the trigger nothing is marked, and let go there nothing moves', !mark2 && (await draftOf(K)).actions.map((x) => x.action || 'delay').join() === moved.join() && (await draftOf(K)).triggers[0].trigger === 'state', { mark2, now: (await draftOf(K)).actions });
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a blueprint automation: what it does with its inputs, and Take control
  await editBox(page, BP);
  const b0 = await until(() => el(page, (bb) => { const s = bb._$.drawer.querySelector('.tune .tbpd'); return s && s.querySelector('.tline') ? { heads: [...s.querySelectorAll('.tbph')].map((x) => x.textContent), lines: [...s.querySelectorAll('.tline .tlt')].map((x) => x.textContent), ctl: s.querySelectorAll('.tline input, .tline select, .tline [data-act="tune-pin"], .tline [data-act="tune-step"], .tline [data-act="tune-st-open"], .tsgrip').length, take: (s.querySelector('[data-act="tune-bp-ask"]') || {}).textContent, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent } : null; }), 8000).catch(() => null);
  check('0.37.0 (b10) a blueprint automation says What it does under its inputs: the blueprint filled in by Home Assistant, as sentences, nothing in them to change', !!b0 && b0.heads.join() === 'When,Then' && b0.lines.length === 3 && /Wait/.test(b0.lines[2]) && b0.ctl === 0 && /Take control/.test(b0.take) && /Change its inputs/.test(b0.lead) && asked.length === 1, { b0, asked: asked.length });
  // an input changed: what it does is read again with it
  const n0 = asked.length;
  await el(page, (bb, [k, p]) => { const t = bb._tuneItemOf(k); bb._tuneSet(t, bb._tuneFieldOf(t, p), 300); }, [BP, JSON.stringify(['use_blueprint', 'input', 'no_motion_wait'])]);
  const b1 = await until(() => el(page, (bb) => { const l = [...bb._$.drawer.querySelectorAll('.tune .tbpd .tline .tlt')].map((x) => x.textContent); return /5 min/.test(l[2] || '') ? l : null; }), 6000).catch(() => null);
  check('0.37.0 (b10) an input changed: What it does is read again with it, a moment after', !!b1 && asked.length === n0 + 1 && asked[asked.length - 1].input.no_motion_wait === 300, { b1, n: asked.length });
  // Take control: asked first, then the automation saved as what the blueprint makes of its inputs now, its name kept
  await fbq(page, '.drawer .tune [data-act="tune-bp-ask"]').click();
  const ask = await el(page, (bb) => { const a = bb._$.drawer.querySelector('.tune .tbpask'); return a ? { text: a.querySelector('.tnote').textContent, go: !!a.querySelector('[data-act="tune-bp-take"]:not([disabled])'), cancel: !!a.querySelector('[data-act="tune-bp-ask"]') } : null; });
  check('0.37.0 (b10) Take control asks first, saying what it means (no longer tied to the blueprint, unsaved input changes included, Undo puts it back)', !!ask && /no longer tied to the blueprint/.test(ask.text) && /Undo/.test(ask.text) && ask.go && ask.cancel && !!fake.autos['4001'].use_blueprint, ask);
  await fbq(page, '.drawer .tune [data-act="tune-bp-take"]').click();
  const tk = await until(() => el(page, (bb) => (bb._undoStack.length && bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tgrp .tline [data-act="tune-st-open"]') ? { step: bb._undoStack[bb._undoStack.length - 1].text, groups: bb._$.drawer.querySelectorAll('.tune .tgrp').length, bpd: !!bb._$.drawer.querySelector('.tune .tbpd'), toast: bb._$.toast.textContent } : null)), 8000).catch(() => null);
  const st = fake.autos['4001'];
  check('0.37.0 (b10) Take control saves what the blueprint made of its inputs (the unsaved one included) as the automation\'s own steps, its id and name kept, the blueprint let go', !!st && !st.use_blueprint && st.id === '4001' && typeof st.alias === 'string' && st.alias.length > 0 && st.actions[1].delay === 300 && st.mode === 'restart' && st.triggers.length === 1, st);
  check('0.37.0 ... one Undo step named for it, and its Edit opens again with its steps to change', !!tk && /Take control of/.test(tk.step) && tk.groups === 3 && !tk.bpd && /an automation of its own now/.test(tk.toast), tk);
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos['4001'].use_blueprint ? true : null), 6000).catch(() => null);
  check('0.37.0 ... and Undo puts the blueprint back, with the inputs it had', !!fake.autos['4001'].use_blueprint && fake.autos['4001'].use_blueprint.input.no_motion_wait !== 300 && !fake.autos['4001'].actions, fake.autos['4001']);
  // a blueprint's input shown with Home Assistant's own picker: handed a copy, and nothing it says before a touch is an edit
  await el(page, (bb) => bb._closeDrawer());
  await editBox(page, BP);
  const bsel = `.tune .selbox[data-bp='${BP}|${JSON.stringify(['use_blueprint', 'input', 'light_target'])}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-selector') || null; }, bsel), 8000);
  const own = await el(page, (bb, [s, k]) => { const e = bb._$.drawer.querySelector(s).firstElementChild, t = bb._tuneItemOf(k); return e.value !== t.draft.use_blueprint.input.light_target && JSON.stringify(e.value) === JSON.stringify(t.draft.use_blueprint.input.light_target); }, [bsel, BP]);
  await answer(bsel, { entity_id: 'light.kitchen_lights' }, false);
  const quiet = await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, BP);
  await answer(bsel, { entity_id: 'light.kitchen_lights' });
  check('0.37.0 (b10) a blueprint\'s input in Home Assistant\'s own picker: handed a copy, what the picker says before a touch is no edit, and after one it is', own && quiet && (await draftOf(BP)).use_blueprint.input.light_target.entity_id === 'light.kitchen_lights' && /1 change/.test(await foot()), { own, quiet });
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a helper's icon, with Home Assistant's own icon picker
  await el(page, (bb, k) => { bb._closeDrawer(); bb._select(null); const e = bb._els.get(k); e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true })); }, TM);
  const dbl = await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur ? { key: bb._tune.cur.items[0].key, sel: bb._sel } : null)), 8000).catch(() => null);
  check('0.37.0 (b10) a double-click on a helper opens its Edit, as on an automation', !!dbl && dbl.key === TM && dbl.sel === TM, dbl);
  const hbtn = await el(page, (bb) => { const b = bb._$.drawer.querySelector('.iacts [data-act="edit"]'); return b ? { text: b.textContent.trim(), cls: b.className, title: b.title, aria: b.getAttribute('aria-label') } : null; });
  check('0.37.0 (b10) a helper with an Edit tab has Home Assistant\'s own dialog as Open in Home Assistant: named so, said in full, not the main button', !!hbtn && hbtn.text === 'Home Assistant' && hbtn.title === 'Open in Home Assistant' && hbtn.aria === 'Open in Home Assistant' && /fbb-ha/.test(hbtn.cls) && !/fbb-primary/.test(hbtn.cls), hbtn);
  await editBox(page, TM);
  const isel = `.tune .selbox[data-bp='${TM}|${JSON.stringify(['icon'])}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-selector') || null; }, isel), 8000);
  const ic0 = await el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s), e = b.firstElementChild; return { sel: Object.keys(e.selector)[0], label: b.closest('.tfld').querySelector('.fbl').textContent, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent }; }, isel);
  await answer(isel, 'mdi:timer-sand');
  await deployIt(page);
  await until(() => ((fake.helperLists.timer.find((x) => x.id === made.id) || {}).icon === 'mdi:timer-sand' ? true : null), 6000).catch(() => null);
  check('0.37.0 (b10) a helper has its icon among its settings, with Home Assistant\'s own icon picker; saved with the rest through its own update', ic0.sel === 'icon' && ic0.label === 'Icon' && /as in its Home Assistant dialog/.test(ic0.lead) && fake.helperLists.timer.find((x) => x.id === made.id).icon === 'mdi:timer-sand' && fake.helperLists.timer.find((x) => x.id === made.id).duration === '00:05:00', { ic0, item: fake.helperLists.timer.find((x) => x.id === made.id) });
  await until(() => el(page, (bb) => (!bb._tuneDirty(bb._tune.cur.items[0])) || null), 5000);
  await answer(isel, '');
  check('0.37.0 ... and cleared in the picker it is no icon (never an empty one)', !('icon' in (await draftOf(TM))) && /1 change/.test(await foot()), await draftOf(TM));
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a helper set up through a form in Settings: Home Assistant's own options form for it
  const tabs = await el(page, (bb, k) => { bb._select(k); bb._inspShow(); return bb._inspTabsOf(bb._model.nodes.get(k)); }, G);
  await editBox(page, G);
  const fsel = `.tune .selbox[data-form='${G}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-form') || null; }, fsel), 8000);
  const f0 = await el(page, (bb, [s, k]) => { const e = bb._$.drawer.querySelector(s).firstElementChild, t = bb._tuneItemOf(k); return { names: (e.schema || []).map((x) => x.name), data: JSON.parse(JSON.stringify(e.data)), copy: e.data !== t.draft, label: e.computeLabel({ name: 'round_digits' }), lv: typeof e.localizeValue, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent, try: !!bb._$.drawer.querySelector('[data-act="tune-try"]'), kind: t.kind }; }, [fsel, G]);
  check('0.37.0 (b10) a helper set up through a form in Settings has an Edit tab: Home Assistant\'s own options form for it, with the form\'s fields and a copy of what they hold', tabs.includes('tune') && f0.kind === 'entry' && f0.names.join() === 'entity_ids,type,round_digits' && f0.data.type === 'max' && f0.data.round_digits === 1 && f0.copy && f0.label === 'Round digits' && f0.lv === 'function' && /own form/.test(f0.lead) && f0.try, { tabs, f0 });
  check('0.37.0 ... reading the form opened its options flow and gave it up again: nothing left open', Object.keys(fake._hlpFlows || {}).length === 0 && /Nothing changed yet/.test(await foot()), Object.keys(fake._hlpFlows || {}));
  await answer(fsel, { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'min', round_digits: 1 }, false);
  const fq = await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, G);
  await answer(fsel, { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'min', round_digits: 1 });
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const frv = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 (b10) what the form says before a touch is no edit; a change made in it is the unsaved change, said in Review', fq && (await draftOf(G)).type === 'min' && frv.length === 1 && /Type/.test(frv[0]) && /max/.test(frv[0]) && /min/.test(frv[0]), { fq, frv });
  await deployIt(page);
  const fs = await until(() => el(page, (bb) => (bb._undoStack.length && /Edit Warmest/.test(bb._undoStack[bb._undoStack.length - 1].text) ? bb._undoStack[bb._undoStack.length - 1].text : null)), 8000).catch(() => null);
  const opt = () => fake.helperEntries.find((e) => e.entry_id === 'fbmm1').options;
  check('0.37.0 (b10) Save answers the helper\'s own options form with it (through the gateway): one Undo step', !!fs && opt().type === 'min' && opt().round_digits === 1 && opt().entity_ids.length === 2, { fs, opt: opt() });
  await el(page, (bb) => bb._undo());
  await until(() => (opt().type === 'max' ? true : null), 6000).catch(() => null);
  check('0.37.0 ... and Undo answers it with what it had', opt().type === 'max', opt());
  // the function's own Edit doesn't open every helper's form
  await el(page, (bb) => { bb._select(null); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.mode === 'fn') || null), 8000);
  check('0.37.0 (b10) the function\'s own Edit reads no helper\'s form (that would open its options flow): a setup-flow helper is edited in its own panel', await el(page, (bb, k) => !bb._tune.cur.items.some((t) => t.key === k || t.kind === 'entry'), G), null);
  check('0.37.0 Edit, the rest: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 Edit, the rest: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 (Edit's code read before the release): a save is on its way (the snapshot before a session's first change can
// take seconds) and a value is changed meanwhile. It was taken for saved though it was never written.
// 0.39.0b10: seen on a real Home Assistant, whose editor for a step is taller than a phone's sheet: it opened under the fold
test('0.39.0 Edit on a phone: a step that is opened comes into view, its top first', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  await el(page, (b) => { const s = document.createElement('style'); s.textContent = '.tstepbox ha-selector{display:block;height:520px}'; b.shadowRoot.append(s); });
  await editBox(page, 'automation.garage_left_open');
  const lines = fbq(page, '.drawer .tune .tline [data-act="tune-st-open"]');
  await lines.first().waitFor({ timeout: 8000 });
  await lines.last().click();
  const at = () => el(page, (b) => { const t = b._$.drawer.querySelector('.tune'), x = t && t.querySelector('.tstep'); if (!x) return null; const r = x.getBoundingClientRect(), q = t.getBoundingClientRect(); return { top: Math.round(r.top - q.top), h: Math.round(r.height), room: Math.round(q.height) }; });
  const z = await until(async () => { const v = await at(); return v && v.h > 500 && v.top >= -2 && v.top < v.room / 3 ? v : null; }, 4000).catch(() => null) || await at();
  check('0.39.0b10 a step opened in Edit is in sight from its top, however tall Home Assistant\'s editor for it is', !!z && z.h > 500 && z.top >= -2 && z.top < z.room / 3, z);
  // (after 0.39.0b14: seen under jitter) its editor comes after four seconds, and the list has moved by itself meanwhile: neither is the person
  await fbq(page, '.drawer .tune .tstep [data-act="tune-st-open"]').first().click();
  await until(() => el(page, (b) => (b._$.drawer.querySelector('.tune .tstep') ? null : true)), 4000);
  await el(page, (b) => { const real = b._tuneStepReady.bind(b), box = () => b._$.drawer.querySelector('.tune'); b._tuneStepReady = async () => { await new Promise((r) => setTimeout(r, 4000)); box().scrollTop -= 6; return real(); }; });
  await lines.last().click();
  const late = await until(async () => { const v = await at(); return v && v.h > 500 && v.top >= -2 && v.top < v.room / 3 ? v : null; }, 9000).catch(() => null) || await at();
  check('0.39.0b15 ... also when that editor takes its time, and what is above it has moved the list', !!late && late.h > 500 && late.top >= -2 && late.top < late.room / 3, late);
  // what the person does ends it: scrolled away, it stays where they put it
  await el(page, (b) => { const t = b._$.drawer.querySelector('.tune'); t.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true })); t.scrollTop = 0; t.querySelector('.tstep').style.minHeight = '900px'; });
  await page.waitForTimeout(300);
  check('0.39.0b15 ... and once the person scrolls, it is theirs', await el(page, (b) => b._$.drawer.querySelector('.tune').scrollTop) === 0, await at());
  await ctx.close();
});

test('0.37.0 Edit: a value changed while a save is on its way stays unsaved; what was written is what the save had', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_race';
  await addPiece(page, fake, K, { alias: 'Race', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:05:00' }], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const inp = (pathArr) => `.tune [data-p='${JSON.stringify(pathArr)}']`;
  const put = (sel, v) => el(page, (bb, [q, val]) => { const i = bb._$.drawer.querySelector(q); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  await put(inp(['actions', 0, 'delay']), '45');
  // the save held on its way (in a large home it waits seconds, for the snapshot before a session's first change)
  let open;
  fake.saveGate = new Promise((r) => { open = r; });
  await deployIt(page);
  await page.waitForTimeout(400);
  await put(inp(['actions', 0, 'delay']), '50');
  await page.waitForTimeout(100);
  open(); fake.saveGate = null;
  const uid = 'fb' + K.split('.')[1];
  // (once the save has come back: what the panel holds as saved is no longer what it was; under jitter that is later,
  // and the import's own undo step is there from the start, so the undo stack says nothing)
  const now = () => el(page, (b) => ({ draft: b._tune.cur.items[0].draft.actions[0].delay, base: b._tune.cur.items[0].base.actions[0].delay, save: b._$.drawer.querySelector('[data-act="tune-keep"]').disabled }));
  const got = (await until(async () => { const x = await now(); return x.base.seconds !== 30 && !x.save ? x : null; }, 10000).catch(() => null)) || await now();
  const stored = Object.values(fake.autos).find((a) => a.alias === 'Race');
  check('0.37.0 the save wrote the value it had when it was pressed', !!stored && JSON.stringify(stored.actions[0].delay) === JSON.stringify({ seconds: 45 }), stored && stored.actions);
  check('0.37.0 ... and the value changed meanwhile is still a change to save, not taken for saved', !!got && JSON.stringify(got.base) === JSON.stringify({ seconds: 45 }) && JSON.stringify(got.draft) === JSON.stringify({ seconds: 50 }) && got.save === false, { got, uid });
  check('0.37.0 nothing unknown asked (a save and a change at once)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (a save and a change at once)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 a piece the registry shows before it has a state: its config is asked again once the state is there, not kept as "none" for a minute', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const S = 'script.fb_late_state', oid = 'fb_late_state';
  // in the registry and labelled, its config there to read, but no state yet (as a new one is for a moment)
  fake.entities.set(S, { entity_id: S, id: 'fbid' + oid, platform: 'script', unique_id: oid, labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Late script', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.scripts[oid] = { alias: 'Late script', sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] };
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  const before = await el(page, (b, k) => b._liveConfig(k), S);
  check('0.37.0 with no state yet there is no config to read (the piece may be left over, or not loaded)', before === null, before);
  await fake.setState(S, 'off', { friendly_name: 'Late script', last_triggered: null, mode: 'single', current: 0 });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k] || null, S), 8000);
  const after = await el(page, (b, k) => b._liveConfig(k), S);
  check('0.37.0 ... once it has a state its config is read, though nothing said the configs changed (the "none" was kept a minute)', !!after && after.alias === 'Late script', after);
  const drawn = await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k) && b._model.edges.some((e) => e.from === k && e.to === 'light.bed_light')) || null, S), 10000).catch(() => null);
  check('0.37.0 ... and the board draws what it is wired to, by itself', drawn === true, drawn);
  check('0.37.0 nothing unknown asked (a late state)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (a late state)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1 Edit: a save whose answer never came, and that can\'t be read back, is an undo step all the same (made or not)', async ({ browser, fake }) => {
  {
    const { ctx, page, stored, steps, toast } = await tuneRace(browser, fake);
    const before = await steps();
    fake.faults = saveFaults('lost');
    await deployIt(page);
    const said = await until(async () => { const t = await toast(); return t && /isn.t known/.test(t.text) ? t : null; }, 10000).catch(() => null);
    const after = await steps();
    check('0.37.1 the save was made, its answer lost and its read-back failed: it is said that it isn\'t known, with Undo', !!said && said.undo && stored() === 45, { said, stored: stored() });
    check('0.37.1 ... and it is an undo step (it had none: the step was kept only for a save known to be done)', after.length === before.length + 1 && /Fault/.test(after[after.length - 1]), { before, after });
    fake.faults = [];
    await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click({ timeout: 5000 }).catch(() => {});
    const back = await until(() => (stored() === 30 ? true : null), 8000).catch(() => false);
    check('0.37.1 ... whose Undo puts back what was there', back === true, stored());
    check('0.37.1 nothing unknown asked (a save lost)', fake.unknown.length === 0, fake.unknown);
    await ctx.close();
  }
});

test('0.37.1 Edit: a save that never arrived is a step too, and its Undo changes nothing (there is nothing to take back)', async ({ browser, fake }) => {
  const { ctx, page, stored, steps, toast } = await tuneRace(browser, fake);
  const before = await steps();
  fake.faults = saveFaults('dropped');
  await deployIt(page);
  const said = await until(async () => { const t = await toast(); return t && /isn.t known/.test(t.text) ? t : null; }, 10000).catch(() => null);
  const after = await steps();
  check('0.37.1 the save never arrived and couldn\'t be read back: not known, said so, and a step', !!said && said.undo && stored() === 30 && after.length === before.length + 1, { said, stored: stored(), after });
  fake.faults = [];
  const posts = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\//.test(c.path)).length;
  const n = posts();
  await el(page, (b) => b._undo());
  const told = await until(async () => { const t = await toast(); return t && /changed|somewhere else/i.test(t.text) ? t : null; }, 8000).catch(() => null);
  check('0.37.1 ... Undo finds it as it was before, says so and writes nothing', !!told && posts() === n && stored() === 30 && (await steps()).length === after.length, { told, posts: posts() - n });
  await ctx.close();
});

// 0.37.3: Edit's pins. A step's area is part of what it is (N36: two steps alike but for their area can each be pinned;
// a pin made before is carried over); a step changed into something else takes its pins and the presets naming them
// with it only once saved, in every function pinning it, and its Undo puts them back whichever function is open
// (N19, N39); only a list, from the editor in its box now, is an answer (N22)
test('0.37.3 Edit: pins follow a changed step only once it is saved, presets and every function too; an area is part of a step; only a list is an answer', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const lid2 = await el(page, (bb, l) => bb._data.functions.find((x) => x !== l), lid);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  const K = 'automation.fb_pins', P = (x) => JSON.stringify(x);
  const CFG = { alias: 'Porch light: pins', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }], conditions: [],
    actions: [{ action: 'light.turn_on', target: { area_id: 'kitchen' }, data: { brightness_pct: 30 } }, { action: 'light.turn_on', target: { area_id: 'hall' }, data: { brightness_pct: 60 } },
      { action: 'light.turn_off', target: { entity_id: 'light.bed_light', area_id: 'kitchen' } }] };
  const TRIG = 'trigger|state|binary_sensor.movement_backyard||||', TRIG2 = 'trigger|state|cover.garage_door||||';
  const OLDOFF = 'action|light.turn_off|light.bed_light||||', NEWOFF = 'action|light.turn_off|area:kitchen,light.bed_light||||';
  await addPiece(page, fake, K, CFG, [lid, lid2]);
  // pins made before 0.37.3, in both functions, and a preset naming the trigger's value
  await el(page, (bb, [l, l2, k, t, o]) => {
    bb._layout(l).pins = [{ k, sig: t }, { k, sig: o }];
    bb._layout(l).panel = { presets: [{ id: 'pre1', name: 'Night', vals: [{ k, sig: t + '#to', v: 'on' }] }] };
    bb._layout(l2).pins = [{ k, sig: t }];
  }, [lid, lid2, K, TRIG, OLDOFF]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const stored = () => el(page, (bb, [l, l2, k]) => ({ a: (bb._layout(l).pins || []).filter((p) => p.k === k).map((p) => p.sig), b: (bb._layout(l2).pins || []).filter((p) => p.k === k).map((p) => p.sig),
    pre: (((bb._layout(l).panel || {}).presets || [])[0] || { vals: [{}] }).vals[0].sig }), [lid, lid2, K]);
  await editBox(page, K);
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
  const c0 = await stored(), sigs = await el(page, (bb, k) => { const t = bb._tuneItemOf(k), n = bb._tuneStepSigs(t), r = bb._tuneModel(t).rows.filter((x) => x.sec === 'action'); return r.map((x) => x.sig + '=' + n.get(x.sig)); }, K);
  check('0.37.3 N36 two steps alike but for their area are each a step of their own (each can be pinned)', sigs.length === 3 && sigs[0] !== sigs[1] && sigs.every((x) => /=1$/.test(x)), sigs);
  check('0.37.3 N36 a pin made before, on a step with an area, is carried over to what that step is now, in every function', c0.a.includes(NEWOFF) && !c0.a.includes(OLDOFF) && c0.a.includes(TRIG), c0);
  // the trigger changed into another entity in its editor: shown following it, not yet written
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  const box = `.tune .selbox[data-step='${K}|${P(['triggers', 0])}|trigger']`;
  await until(() => el(page, (bb, q) => !!(bb._$.drawer.querySelector(q) && bb._$.drawer.querySelector(q).firstElementChild) || null, box), 5000);
  const say = (v, touch = true) => el(page, (bb, [q, x, t]) => { const b = bb._$.drawer.querySelector(q), e = b && b.firstElementChild; if (!e) return false; if (t) e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: x }, bubbles: true, composed: true })); return true; }, [box, v, touch]);
  const draft = () => el(page, (bb, k) => JSON.stringify(bb._tuneItemOf(k).draft.triggers), K);
  // (N22) an answer that isn't a list says nothing: the step isn't taken for deleted
  const d0 = await draft();
  await say({ trigger: 'state' });
  check('0.37.3 N22 an answer from the step\'s editor that isn\'t a list changes nothing (it was taken for the step deleted)', (await draft()) === d0, await draft());
  await say([{ trigger: 'state', entity_id: ['cover.garage_door'], to: 'on' }]);
  await until(async () => (/cover\.garage_door/.test(await draft())) || null, 5000);
  const c1 = await stored(), shown = await el(page, (bb, [l, k]) => ({ pins: bb._tunePins(l).filter((p) => p.k === k).map((p) => p.sig), pre: bb._tunePanel(l).presets[0].vals[0].sig }), [lid, K]);
  check('0.37.3 N39 a step changed into something else: its pin shows following it, its preset value too (N19)', shown.pins.includes(TRIG2) && shown.pre === TRIG2 + '#to', shown);
  check('0.37.3 N39 ... but nothing is written to any function\'s layout before the change is saved', c1.a.includes(TRIG) && c1.b.join() === TRIG && c1.pre === TRIG + '#to', c1);
  // (N22) an editor let go (its step closed) says nothing either
  const old = await el(page, (bb, q) => { window.__fbOld = bb._$.drawer.querySelector(q).firstElementChild; return true; }, box);
  await el(page, (bb, q) => { const x = bb._$.drawer.querySelector(q); if (x) x.closest('.tstep').querySelector('[data-act="tune-st-open"]').click(); }, box);
  await until(() => el(page, (bb, q) => !bb._$.drawer.querySelector(q) || null, box), 5000).catch(() => null);
  const d1 = await draft();
  await page.evaluate(() => { const e = window.__fbOld; if (e) { e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: [] }, bubbles: true, composed: true })); } });
  check('0.37.3 N22 ... nor an answer from an editor that was let go (its step closed)', old && (await draft()) === d1 && /cover\.garage_door/.test(d1), await draft());
  // saved: written with the config, in both functions, the preset too; one Undo step
  await deployIt(page);
  await until(() => el(page, (bb) => (bb._undoStack.length && !bb._tune.drafts.size) || null), 6000).catch(() => null);
  const c2 = await stored();
  check('0.37.3 N39 saved: the pins follow it in every function pinning it, and the preset naming its value (N19)', c2.a.includes(TRIG2) && c2.b.join() === TRIG2 && c2.pre === TRIG2 + '#to', c2);
  // undone from another function: put back in all of them, whichever is open
  await el(page, (bb) => bb._closeDrawer());
  await el(page, (bb, l2) => bb._open(l2), lid2);
  await until(() => el(page, (bb, l2) => (bb._model && bb._model.label === l2) || null, lid2), 5000);
  await el(page, (bb) => bb._undo());
  const c3 = await until(async () => { const s = await stored(); return s.b.join() === TRIG ? s : null; }, 6000).catch(() => stored());
  check('0.37.3 N39 its Undo, with another function open, puts the pins back in every function and the preset too', c3.a.includes(TRIG) && c3.b.join() === TRIG && c3.pre === TRIG + '#to', c3);
  check('0.37.3 Edit pins: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.3 Edit pins: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.1, a review of the release (R11): a step changed again while its save is on its way. What is written is the
// first change, with the pins that follow it; the second stays the draft's, with its own pins, till it is saved.
test('0.37.1 Edit: a step changed again while its save is on its way: the pins written follow the first change only; the second stays to save', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  const K = 'automation.fb_pins2', P = (x) => JSON.stringify(x);
  const A = 'trigger|state|binary_sensor.movement_backyard||||', B = 'trigger|state|cover.garage_door||||', C = 'trigger|state|light.bed_light||||';
  await addPiece(page, fake, K, { alias: 'Pins in flight', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (bb, [l, k, a]) => { bb._layout(l).pins = [{ k, sig: a }]; }, [lid, K, A]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const stored = () => el(page, (bb, [l, k]) => (bb._layout(l).pins || []).filter((p) => p.k === k).map((p) => p.sig).join(), [lid, K]);
  const shown = () => el(page, (bb, [l, k]) => bb._tunePins(l).filter((p) => p.k === k).map((p) => p.sig).join(), [lid, K]);
  await editBox(page, K);
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  const box = `.tune .selbox[data-step='${K}|${P(['triggers', 0])}|trigger']`;
  await until(() => el(page, (bb, q) => !!(bb._$.drawer.querySelector(q) && bb._$.drawer.querySelector(q).firstElementChild) || null, box), 5000);
  const say = (v) => el(page, (bb, [q, x]) => { const b = bb._$.drawer.querySelector(q), e = b && b.firstElementChild; if (!e) return false; e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: x }, bubbles: true, composed: true })); return true; }, [box, v]);
  const draft = () => el(page, (bb, k) => JSON.stringify(bb._tuneItemOf(k).draft.triggers), K);
  await say([{ trigger: 'state', entity_id: ['cover.garage_door'], to: 'on' }]);
  await until(async () => (/cover\.garage_door/.test(await draft())) || null, 5000);
  // the save held on its way; meanwhile the step is changed again
  let open;
  fake.saveGate = new Promise((r) => { open = r; });
  await deployIt(page);
  await until(() => (fake.calls.some((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\/fbfb_pins2/.test(c.path)) ? true : null), 10000).catch(() => {});
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  await until(() => el(page, (bb, q) => !!(bb._$.drawer.querySelector(q) && bb._$.drawer.querySelector(q).firstElementChild) || null, box), 5000);
  await say([{ trigger: 'state', entity_id: ['light.bed_light'], to: 'on' }]);
  await until(async () => (/light\.bed_light/.test(await draft())) || null, 5000);
  open(); fake.saveGate = null;
  await until(() => el(page, (bb) => (bb._undoStack.length ? true : null)), 8000).catch(() => null);
  await fake.idle(300);
  const s1 = { cfg: fake.autos.fbfb_pins2.triggers[0].entity_id, stored: await stored(), shown: await shown(), rekeys: await el(page, (bb, k) => bb._tuneItemOf(k).rekeys || null, K) };
  check('0.37.1 saved while changed again: the first change is written, and the pins written follow it only (they were taken to the second, never written)', /cover\.garage_door/.test(JSON.stringify(s1.cfg)) && s1.stored === B, s1);
  check('0.37.1 ... the second is still to save, its pins shown following it', s1.shown === C && JSON.stringify(s1.rekeys) === JSON.stringify([[B, C]]) && /light\.bed_light/.test(await draft()), s1);
  await fbq(page, '.drawer [data-act="tune-discard"]').click({ timeout: 3000 }).catch(() => {});
  const s2 = { stored: await stored(), shown: await shown() };
  check('0.37.1 ... Discard: back to what was saved, pins and all', s2.stored === B && s2.shown === B && /cover\.garage_door/.test(await draft()), s2);
  await el(page, (bb) => bb._undo());
  const s3 = await until(async () => { const x = await stored(); return x === A ? x : null; }, 6000).catch(() => stored());
  check('0.37.1 ... Undo: the pins back as they were before the save', s3 === A, s3);
  check('0.37.1 nothing unknown asked (pins in flight)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.1, a second review (H3): Edit left while its save is on its way keeps the change made meanwhile
test('0.37.1 Edit: left while a save is on its way, the change made meanwhile is kept, opened again and saved', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  const K = 'automation.fb_pins3', P = (x) => JSON.stringify(x);
  const A = 'trigger|state|binary_sensor.movement_backyard||||', B = 'trigger|state|cover.garage_door||||', C = 'trigger|state|light.bed_light||||';
  await addPiece(page, fake, K, { alias: 'Left mid-save', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (bb, [l, k, a]) => { bb._layout(l).pins = [{ k, sig: a }]; }, [lid, K, A]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  const stored = () => el(page, (bb, [l, k]) => (bb._layout(l).pins || []).filter((p) => p.k === k).map((p) => p.sig).join(), [lid, K]);
  const openStep = async () => {
    await editBox(page, K);
    await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
    await stepAct(page, ['triggers', 0], 'tune-st-open');
  };
  const box = `.tune .selbox[data-step='${K}|${P(['triggers', 0])}|trigger']`;
  const say = (v) => el(page, (bb, [q, x]) => { const b = bb._$.drawer.querySelector(q), e = b && b.firstElementChild; if (!e) return false; e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: x }, bubbles: true, composed: true })); return true; }, [box, v]);
  const draft = () => el(page, (bb, k) => JSON.stringify((bb._tuneItemOf(k) || {}).draft ? bb._tuneItemOf(k).draft.triggers : null), K);
  await openStep();
  await until(() => el(page, (bb, q) => !!(bb._$.drawer.querySelector(q) && bb._$.drawer.querySelector(q).firstElementChild) || null, box), 5000);
  await say([{ trigger: 'state', entity_id: ['cover.garage_door'], to: 'on' }]);
  await until(async () => (/cover\.garage_door/.test(await draft())) || null, 5000);
  let open;
  fake.saveGate = new Promise((r) => { open = r; });
  await deployIt(page);
  await until(() => (fake.calls.some((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\/fbfb_pins3/.test(c.path)) ? true : null), 10000).catch(() => {});
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  await until(() => el(page, (bb, q) => !!(bb._$.drawer.querySelector(q) && bb._$.drawer.querySelector(q).firstElementChild) || null, box), 5000);
  await say([{ trigger: 'state', entity_id: ['light.bed_light'], to: 'on' }]);
  await until(async () => (/light\.bed_light/.test(await draft())) || null, 5000);
  // the panel left while the save is on its way
  await el(page, (bb) => bb._closeDrawer());
  open(); fake.saveGate = null;
  await until(() => el(page, (bb) => (bb._undoStack.length ? true : null)), 8000).catch(() => null);
  await fake.idle(300);
  const kept = await el(page, (bb, k) => { const d = bb._tune.drafts.get(k); return d ? { draft: JSON.stringify(d.draft.triggers), base: JSON.stringify(d.base.triggers), rekeys: d.rekeys || null } : null; }, K);
  check('0.37.1 left while saving: the change made meanwhile is kept on what was saved, its pin move to come (it was dropped)', !!kept && /light\.bed_light/.test(kept.draft) && /cover\.garage_door/.test(kept.base) && JSON.stringify(kept.rekeys) === JSON.stringify([[B, C]]) && (await stored()) === B, { kept, stored: await stored() });
  await editBox(page, K);
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tuneItemOf(k) && bb._tuneItemOf(k).base) || null, K), 8000);
  check('0.37.1 ... opened again, it is there, not stale', /light\.bed_light/.test(await draft()) && !(await el(page, (bb, k) => bb._tuneItemOf(k).stale, K)), await draft());
  await deployIt(page);
  await until(async () => (fake.autos.fbfb_pins3.triggers[0].entity_id.includes('light.bed_light') && (await stored()) === C ? true : null), 8000).catch(() => null);
  check('0.37.1 ... and saved: the config and its pin', JSON.stringify(fake.autos.fbfb_pins3.triggers[0].entity_id).includes('light.bed_light') && (await stored()) === C, { cfg: fake.autos.fbfb_pins3.triggers[0], stored: await stored() });
  check('0.37.1 nothing unknown asked (left mid-save)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.1b5 Make this a setting, undone and redone: the helper made again has the value it was given', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_set8_a';
  await addPiece(page, fake, A, { alias: 'Porch light off 8', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, a) => (bb._model && bb._model.nodes.has(a)) || null, A), 8000);
  const sig = await el(page, async (bb, a) => { const t = await bb._tuneItem(bb._model.nodes.get(a)); return bb._tuneModel(t).fields.find((x) => /#for$/.test(x.f.sig)).f.sig; }, A);
  await el(page, (bb, [l, a, s]) => { bb._layout(l).pins = [{ k: a, sig: s }]; bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); }, [lid, A, sig]);
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tline [data-act="tune-step"]')) || null), 8000);
  await stepAct(page, ['triggers', 0], 'tune-mkset');
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tmk')), 5000);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Kept setting'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  const eid = () => [...fake.states.keys()].find((k) => k.startsWith('input_number.') && (fake.states.get(k).attributes || {}).friendly_name === 'Kept setting');
  await until(() => (eid() && el(page, (bb) => bb._undoStack.length || null)) || null, 8000).catch(() => null);
  const v1 = eid() && fake.states.get(eid()).state;
  await el(page, (bb) => bb._undo());
  await until(() => !eid() || null, 8000).catch(() => null);
  const mid = { gone: !eid(), redo: await el(page, (bb) => bb._redoStack.length), toast: await el(page, (bb) => bb._$.toast.textContent) };
  await el(page, (bb) => bb._redo());
  await until(() => (eid() && fake.states.get(eid()).state === v1) || null, 8000).catch(() => null);
  const v2 = eid() && fake.states.get(eid()).state;
  mid.after = await el(page, (bb) => ({ undo: bb._undoStack.length, toast: bb._$.toast.textContent }));
  mid.nums = [...fake.states.keys()].filter((k) => k.startsWith('input_number.')).map((k) => k + '=' + fake.states.get(k).state);
  const lab = eid() && ((fake.entities.get(eid()) || {}).labels || []).includes(lid);
  check('0.37.1b5 Make this a setting, undone and redone: Redo isn\'t refused as changed elsewhere, and the helper made again holds the value it was given, with the function\'s label',
    !!v1 && v1 !== '0.0' && v2 === v1 && lab, { v1, v2, lab, mid });
  await ctx.close();
});

test('0.37.2 a setting\'s value: what Undo compares with is what was asked, whenever another editor set it (R1)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const id = 'input_number.probe_minutes';
  const set = (x) => fake.setState(id, String(x), { friendly_name: 'Probe minutes', min: 0, max: 60, step: 1 });
  const original = fake.service.bind(fake);
  const run = async (when) => {
    await set(5);
    await fake.idle(200);
    let writes = 0;
    fake.service = async (domain, service, data, target) => {
      const answer = await original(domain, service, data, target);
      if (domain === 'input_number' && ++writes === 1 && when === 'during') { await set(9); await new Promise((ok) => setTimeout(ok, 200)); }
      return answer;
    };
    if (when === 'lost') fake.faults = [{ how: 'lost', on: (k, m) => k === 'svc' && m.domain === 'input_number', times: 1 }];
    await el(page, async (b, eid) => { b._tuneState(); await b._tuneLive({ dataset: { eid }, value: '7' }); }, id);
    fake.faults = [];
    if (when === 'after' || when === 'lost') await set(9);
    await fake.idle(300);
    await el(page, (b) => b._undo());
    await fake.idle(300);
    fake.service = original;
    return { state: fake.states.get(id).state, told: await toastOf(page) };
  };
  page.allowFail = [/input_number/];
  const during = await run('during'), lost = await run('lost'), after = await run('after'), clean = await run('clean');
  check('0.37.2 (R1) another editor set it while the service ran: Undo asks, and their value stays', during.state === '9' && /changed since|somewhere else/i.test(during.told), during);
  check('0.37.2 (R1) ... its answer lost, then set elsewhere: Undo asks, and their value stays', lost.state === '9' && /changed since|somewhere else/i.test(lost.told), lost);
  check('0.37.2 (R1) ... set elsewhere after it was done: Undo asks', after.state === '9' && /changed since|somewhere else/i.test(after.told), after);
  check('0.37.2 (R1) ... nobody else: Undo puts the old value back (7 and 7.0 are one value)', clean.state === '5.0', clean);
  await el(page, (b) => b._redo());
  await fake.idle(300);
  check('0.37.2 (R1) ... and Redo sets it again', fake.states.get(id).state === '7.0', fake.states.get(id).state);
  await ctx.close();
});


// 0.39.0 evidence beside a step: a trigger or condition on one entity is held against that entity's recorded week as it is
// written now, and said under its line; said again as its wait or its threshold is typed, with the panel not drawn again
test('0.39.0 Edit: what the past week shows under a step, said again as its values change', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_evid', DOOR = 'binary_sensor.movement_backyard', TEMP = 'sensor.fb_hall', COVER = 'cover.garage_door';
  await fake.setState(TEMP, '21', { friendly_name: 'Hall temperature', unit_of_measurement: '°C' });
  await addPiece(page, fake, K, {
    alias: 'Hall: evidence', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: DOOR, to: 'on', for: '00:05:00' }, { trigger: 'numeric_state', entity_id: TEMP, above: 20 }, { trigger: 'time', at: '07:00:00' }],
    conditions: [{ condition: 'state', entity_id: COVER, state: 'closed' }, { condition: 'template', value_template: '{{ now().hour > 6 }}' }],
    actions: [{ delay: { seconds: 30 } }, { action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }],
  }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  // the integration's own record of its stops: three by the first condition and two by the second in the last three days,
  // one five days ago, one longer ago than is looked at, and one of another automation
  const ago = (d) => Date.now() / 1000 - d * 86400;
  fake.activity = { stops: { [K]: [[ago(9), 'condition/0'], [ago(5), 'condition/0'], [ago(2.5), 'condition/0'], [ago(2), 'condition/1'], [ago(1.5), 'condition/0'], [ago(1), 'condition/1'], [ago(0.5), 'condition/0']], 'automation.other': [[ago(1), 'condition/0']] } };
  // the week: movement three times (2, 8 and 30 minutes); 18 → 22 → 19 → 25 → 20 degrees; the door closed three quarters of it
  const M = 60, H = 3600;
  fake.history = (from, to) => {
    const f = from / 1000, span = (to - from) / 1000;
    return {
      [DOOR]: [['off', 0], ['on', H], ['off', H + 2 * M], ['on', 5 * H], ['off', 5 * H + 8 * M], ['on', 9 * H], ['off', 9 * H + 30 * M]].map(([s, t]) => ({ s, a: {}, lu: f + t })),
      [TEMP]: [18, 22, 19, 25, 20].map((s, i) => ({ s: String(s), a: {}, lu: f + i * H })),
      [COVER]: [{ s: 'closed', a: {}, lu: f }, { s: 'open', a: {}, lu: f + span * 0.75 }],
    };
  };
  const asked = () => fake.calls.filter((c) => c.type === 'history/history_during_period' || (c.msg && c.msg.type === 'history/history_during_period')).length;
  const open = async () => {
    await el(page, (bb) => bb._closeDrawer());
    await until(() => el(page, (bb, k) => { if (!bb._model || !bb._model.nodes.has(k)) return null; bb._select(k); return true; }, K), 8000);
    await barAct(page, 'tune');
    await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  };
  const evs = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const e = x.querySelector('.tev'); return e ? e.textContent.trim() : null; }));

  // a home without Home Assistant's history: nothing is asked, nothing is said
  const hadHistory = fake.config.components || [];
  fake.config.components = hadHistory.filter((x) => x !== 'history');
  await fake.setState(TEMP, '21', { friendly_name: 'Hall temperature', unit_of_measurement: '°C', x: 0 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? null : true)), 5000);
  const n0 = asked();
  await open();
  await page.waitForTimeout(400);
  const none = await evs();
  check('0.39.0 without Home Assistant\'s history none is asked for and no step is held against it', none.length === 7 && [0, 1, 2, 5, 6].every((i) => !none[i]) && asked() === n0, { none, asked: asked() - n0 });
  // (what the integration recorded needs no history)
  check('0.39.0 ... a condition still says how often it stopped the automation: that is the integration\'s own record, kept as it happens', /^Past 7 days: this condition stopped the automation 4 times\.$/.test(none[3] || '') && /^Past 7 days: this condition stopped the automation 2 times\.$/.test(none[4] || ''), none);

  fake.config.components = hadHistory.filter((x) => x !== 'history').concat('history');
  await fake.setState(TEMP, '21', { friendly_name: 'Hall temperature', unit_of_measurement: '°C', x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  await open();
  const got = await until(async () => { const e = await evs(); return e[0] ? e : null; }, 8000);
  const ev = got || await evs();
  check('0.39.0 under a trigger with a wait: how often it happened in the past week, how often it lasted the wait, and the longest',
    !!ev[0] && /^Past 7 days: this happened 3 times\. 2 times it lasted 5 min or longer \(the longest: 30 min\)\.$/.test(ev[0]), ev);
  check('0.39.0 ... under a threshold: how often it was crossed, and between what the number was', !!ev[1] && /^Past 7 days: this happened 2 times\. Hall temperature was between 18(\.0)?( ?°C)? and 25(\.0)?( ?°C)?\.$/.test(ev[1]), ev);
  check('0.39.0 ... under a condition: how much of the time it was true, and how often it stopped the automation', !!ev[3] && /^Past 7 days: this was true 75% of the time\. This condition stopped the automation 4 times\.$/.test(ev[3]), ev);
  check('0.39.0 ... a condition the history can\'t speak to (a template) says the stops alone', /^Past 7 days: this condition stopped the automation 2 times\.$/.test(ev[4] || ''), ev);
  check('0.39.0 ... a time, a wait among the actions and an action say nothing: the past can\'t speak to them', ev[2] === null && ev[5] === null && ev[6] === null, ev);
  const shape = await el(page, (b) => { const l = b._$.drawer.querySelector('.tune .tline.hasev'), e = l.querySelector('.tev'), t = l.querySelector('.tlt'); return { last: l.lastElementChild.matches('.tpin'), under: e.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1, wide: e.getBoundingClientRect().width > l.getBoundingClientRect().width * 0.8, inTlt: !!t.querySelector('.tev'), icon: !!e.querySelector('ha-icon[aria-hidden="true"]') }; });
  check('0.39.0 ... it stands under the step\'s own words across the line, the pin still the last thing on the line', shape.last && shape.under && shape.wide && !shape.inTlt && shape.icon, shape);
  const once = asked();
  check('0.39.0 ... read once for the steps that are open, for their entities only', once - n0 === 1 && (() => { const c = fake.calls.filter((x) => (x.msg || x).type === 'history/history_during_period').pop(); const ids = ((c.msg || c).entity_ids || []).slice().sort(); return ids.join() === [DOOR, COVER, TEMP].sort().join(); })(), { n: once - n0 });

  // typed: said again for the value as it is now, in the same input (the panel isn't drawn again), with nothing read again
  const inp = (pathArr, extra = '') => `.tune [data-p='${JSON.stringify(pathArr)}']${extra}`;
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i._fbSame = true; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  await put(inp(['triggers', 0, 'for'], '[data-u="n"]'), '10');
  const e10 = await until(async () => { const e = await evs(); return e[0] && /10 min/.test(e[0]) ? e : null; }, 3000) || await evs();
  check('0.39.0 the wait made longer: fewer of the times lasted it, said at once', /this happened 3 times\. Once it lasted 10 min or longer \(the longest: 30 min\)\.$/.test(e10[0] || ''), e10);
  await put(inp(['triggers', 0, 'for'], '[data-u="n"]'), '45');
  const e45 = await until(async () => { const e = await evs(); return e[0] && /45 min/.test(e[0]) ? e : null; }, 3000) || await evs();
  check('0.39.0 ... longer than it ever lasted: it never did, and the longest it was is said', /this happened 3 times\. It never lasted 45 min \(the longest: 30 min\)\.$/.test(e45[0] || ''), e45);
  await put(inp(['triggers', 1, 'above']), '23');
  const e23 = await until(async () => { const e = await evs(); return e[1] && /once/.test(e[1]) ? e : null; }, 3000) || await evs();
  check('0.39.0 the threshold raised: crossed less often', /this happened once\. Hall temperature was between/.test(e23[1] || ''), e23);
  await put(inp(['triggers', 1, 'above']), '30');
  const e30 = await until(async () => { const e = await evs(); return e[1] && /didn/.test(e[1]) ? e : null; }, 3000) || await evs();
  check('0.39.0 ... above anything it was: it didn\'t happen', /^Past 7 days: this didn't happen\. Hall temperature was between/.test(e30[1] || ''), e30);
  const same = await el(page, (b, sel) => { const i = b._$.drawer.querySelector(sel); return { same: !!(i && i._fbSame), focus: b.shadowRoot.activeElement === i || (b._$.drawer.getRootNode().activeElement === i) }; }, inp(['triggers', 1, 'above']));
  check('0.39.0 ... the input typed into is the one still there, and nothing was read again', same.same && asked() === once, { same, asked: asked() - once });

  // its configuration changed three days ago: the stops before that were at the steps of another configuration
  fake.activity.edited = { [K]: ago(3) };
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  const ed = await until(async () => { const e = await evs(); return /past 3 days/i.test(e[3] || '') ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0 an automation changed three days ago: its conditions\' stops are counted from then, and say so', /this was true 75% of the time\. This condition stopped the automation 3 times in the past 3 days\.$/.test(ed[3] || '') && /^Past 3 days: this condition stopped the automation 2 times\.$/.test(ed[4] || ''), ed);
  // (0.39.0b11, U12) it stopped so often that only those since a day ago are kept: counted from there, and said; more than anybody saw: at least
  fake.activity.edited = {}; fake.activity.stops_cut = { [K]: ago(1.2) };
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  const cu = await until(async () => { const e = await evs(); return /only the last few hundred/i.test(e[3] || '') ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0b11 earlier stops aren\'t kept any more: the count is since the first of those that are, and says so', /this was true 75% of the time\. Since [^.]*\d+:\d\d[^.]*, this condition stopped the automation once\. \(Only the last few hundred stops are kept\.\)$/.test(cu[3] || ''), cu);
  fake.activity.stops_cut = {}; fake.activity.days = { [K]: { [fake.day()]: [0, 0, 0, 5, 1] } };
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  const al = await until(async () => { const e = await evs(); return /at least/.test(e[3] || '') ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0b11 ... more of them than anybody saw: at least so many', /This condition stopped the automation at least 4 times\.$/.test(al[3] || ''), al);
  fake.activity.days = {}; fake.activity.edited = { [K]: ago(3) };
  // (0.39.0b11, U09) a sensor that gave no number all week is nothing to go by, and one that was away for part of it says for how long
  const hist0 = fake.history, away = (rows) => { fake.history = (from, to) => Object.assign(hist0(from, to), { [TEMP]: rows.map(([s, h]) => ({ s, a: {}, lu: from / 1000 + h * H })) }); };
  away([['unavailable', 0], ['unknown', 5]]);
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  const no = await until(async () => { const e = await evs(); return /no number/.test(e[1] || '') ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0b11 no number at all is nothing to go by, never "this didn\'t happen"', no[1] === 'Past 7 days: Hall temperature gave no number in that time, so there is nothing to go by.', no);
  away([['18', 0], ['35', 2], ['unavailable', 3], ['18', 51]]);
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  const pa = await until(async () => { const e = await evs(); return /isn't known|wasn't known/.test(e[1] || '') ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0b11 ... and for how long it wasn\'t known is said with what is', /^Past 7 days: this happened once\. Hall temperature was between .* For 2 d(ays)?( 0 h)? of that, what it was isn't known\.$/.test(pa[1] || ''), pa);
  fake.history = hist0;
  await el(page, (b) => { b._tune.ev.at = 0; b._tuneDraw(); });
  await until(async () => { const e = await evs(); return /past 3 days/i.test(e[3] || '') && /between/.test(e[1] || '') ? e : null; }, 5000).catch(() => null);
  // switched off in what isn't saved yet, it is no longer the condition the count was of
  await stepAct(page, ['conditions', 0], 'tune-on');
  const off = await until(async () => { const e = await evs(); return e[3] != null && !/stopped/.test(e[3]) ? e : null; }, 5000).catch(() => null) || await evs();
  check('0.39.0 a condition changed in what isn\'t saved yet no longer says the count: it was of the condition as saved', /^Past 7 days: this was true 75% of the time\.$/.test(off[3] || '') && /stopped the automation 2 times/.test(off[4] || ''), off);
  await ctx.close();
});

// 0.39.0b10 Edit of a function with no number and no time in it was a line of words and an Arrange that arranged nothing: each of its
// parts gives a step to pin, and Arrange comes with the first pin
test('0.39.0 Edit with nothing pinned gives each part a step to pin, and Arrange comes with the first pin', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, '.drawer .tune [data-key^="start|"]').first().waitFor({ timeout: 8000 }).catch(() => null);
  const see = () => el(page, (b, l) => { const t = b._$.drawer.querySelector('.tune'); return { parts: [...t.querySelectorAll('[data-key^="start|"]')].map((x) => ({ k: x.dataset.key.slice(6), pins: x.querySelectorAll('[data-act="tune-pin"]').length, all: !!x.querySelector('[data-act="tune-open"]') })), says: (t.querySelector('.tune > p.muted') || t.querySelector('p.muted') || { textContent: '' }).textContent, arrange: !!t.querySelector('[data-act="tune-cfg"]'), pinned: (b._layout(l).pins || []).length }; }, lid);
  const a = await see(), items = await el(page, (b) => b._tune.cur.items.filter((t) => t.base && t.ro !== 'yaml').length);
  check('0.39.0b10 each part is there with one step to pin and the way to all of it, and it says what a pin is for; there is no Arrange yet', a.parts.length === items && items >= 3 && a.parts.every((p) => p.pins === 1 && p.all) && /Pin a step you change often, and it stays here, at the top/.test(a.says) && !a.arrange, { a, items });
  if (a.parts.length) await fbq(page, '.drawer .tune [data-key^="start|"] [data-act="tune-pin"]').first().click();
  const c = await until(async () => { const v = await see(); return v.pinned === 1 && v.arrange ? v : null; }, 5000).catch(see);
  check('0.39.0b10 ... the first pin made: Arrange is there', c.pinned === 1 && c.arrange, c);
  await el(page, (b) => b._undo());
  const d = await until(async () => { const v = await see(); return v.pinned === 0 && v.parts.length ? v : null; }, 5000).catch(see);
  check('0.39.0b10 ... and gone again with it', !d.arrange && d.parts.length === items, d);
  check('0.39.0b10 Edit with nothing pinned: no errors', page.logs.length === 0, page.logs);
});

test.afterAll(() => done());
