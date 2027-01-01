// The notification builder and the recipes.
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, store, hasLabel, addPiece } = require('./common');
const { check, done } = suite('board-builders');

test('0.11.3 the notification builder: a script made from what\'s picked, opened in it again, tried in the sandbox, undone; edited by hand it opens in Home Assistant\'s editor', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const KEY = 'script.garage_left_open_2', OID = 'garage_left_open_2';
  fake.states.delete(KEY);
  // (0.18.0: the recipes are in the toolbar's Add menu)
  await fbq(page, '.tools [data-act="add-menu"]').click();
  const rcp = fbq(page, '.menu [data-act="recipes"]');
  const hasRcp = (await rcp.count()) > 0 && /recipe/i.test(await rcp.innerText());
  check('0.11.3 the toolbar has a Recipes menu', hasRcp);
  if (!hasRcp) return;
  await rcp.click();
  const menu = await fbq(page, '.menu').innerText();
  check('0.11.3 ... with Notification in it', /Notification/.test(menu), menu);
  await fbq(page, '.menu [data-act="nb-new"]').click();
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 });
  const dlg = await fbq(page, '.modal .nbdlg').innerText();
  check('0.11.3 the builder lists the person with their phone, the phone (Android), speakers and text-to-speech', /Test Owner/.test(dlg) && /Test phone/i.test(dlg) && /Android/.test(dlg) && !!(await fbq(page, '.modal select[name="nbtts"] option[value="tts.google_translate_en_com"]').count()), dlg.slice(0, 600));
  // nothing picked: it says what's missing
  await fbq(page, '.modal [data-act="nb-save"]').click();
  check('0.11.3 Save asks for a name first', /Give it a name/.test(await fbq(page, '.modal .aval').innerText()));
  await fbq(page, '.modal input[name="nbname"]').fill('Garage left open 2');
  await fbq(page, '.modal textarea[name="nbmsg"]').fill('The garage is still open');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  check('0.11.3 ... and who gets it', /Pick who gets it/.test(await fbq(page, '.modal .aval').innerText()));
  await fbq(page, '.modal input[name="nbp"][value="person.test_owner"]').check();
  await fbq(page, '.modal select[name="nblevel"]').selectOption('time');
  await fbq(page, '.modal [data-act="nb-add-btn"]').click();
  await fbq(page, '.modal input[name="nbbt"]').fill('Close it');
  await fbq(page, '.modal select[data-nbact="b0"]').selectOption('run:script.close_garage');
  check('0.11.3 a button added keeps what was typed above it', (await fbq(page, '.modal textarea[name="nbmsg"]').inputValue()) === 'The garage is still open' && await fbq(page, '.modal input[name="nbp"][value="person.test_owner"]').isChecked());
  await fbq(page, '.modal input[name="nbwait"]').fill('20');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 15000);
  const cfg = fake.scripts[OID];
  check('0.11.3 Save writes an ordinary script: to the phone, time-sensitive, a button of the run\'s own, waiting 20 minutes, then closing the garage',
    !!cfg && cfg.alias === 'Garage left open 2' && cfg.mode === 'parallel' && cfg.sequence[1].action === 'notify.mobile_app_test_phone' && cfg.sequence[1].data.data.priority === 'high'
    && cfg.sequence[1].data.data.actions[0].action === '{{ fb_id }}_1' && cfg.sequence[2].timeout.minutes === 20 && cfg.sequence[cfg.sequence.length - 1].choose[0].sequence[0].action === 'script.close_garage'
    && /notification builder/.test(cfg.description), cfg);
  await until(async () => (await hasLabel(page, KEY, garage)) || null, 10000);
  check('0.11.3 ... in the function', await hasLabel(page, KEY, garage));
  const L = await until(async () => { const x = (await store(page)).layouts[garage]; return x && x.builders ? x : null; }, 8000) || {};
  check('0.11.3 ... and what was picked is kept in its layout', !!(L.builders && L.builders[KEY] && L.builders[KEY].spec.buttons[0].title === 'Close it' && L.builders[KEY].spec.people[0].id === 'person.test_owner'), L.builders);
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, KEY), 10000);
  // Edit on its box: the builder again, with what was picked
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  const reopened = await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 }).then(() => true, () => false);
  check('0.11.3 Edit on its box opens the builder with what was picked', reopened && (await fbq(page, '.modal input[name="nbname"]').inputValue()) === 'Garage left open 2' && (await fbq(page, '.modal input[name="nbbt"]').inputValue()) === 'Close it'
    && (await fbq(page, '.modal select[data-nbact="b0"]').inputValue()) === 'run:script.close_garage' && (await fbq(page, '.modal select[name="nblevel"]').inputValue()) === 'time');
  // tried in the sandbox, not saved: it runs there (its templates are the real Home Assistant's to render: the fake
  // has none, so the sandbox asks; tests/e2e/builder.test.js presses its button)
  await fbq(page, '.modal [data-act="nb-try"]').click();
  const ran = await until(() => el(page, (b, k) => (b._sbxOn() && b._sbx.opts.items.some((x) => x.id === k) && b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === k)) || null, KEY), 15000);
  check('0.11.3 Try in sandbox runs it there, as it is in the builder', !!ran && await el(page, (b, k) => JSON.stringify(b._sbx.opts.items.find((x) => x.id === k).cfg.sequence[1].data.data.actions) === JSON.stringify([{ action: '{{ fb_id }}_1', title: 'Close it' }]), KEY));
  const tst = await el(page, (b) => b._$.toast.textContent);
  check('0.11.3 ... and says how to get back to the builder', /Back to the builder/.test(tst), tst);
  check('0.11.3 ... and nothing was sent for real', !fake.calls.some((c) => (c.kind === 'svc' && c.domain === 'notify') || (c.kind === 'ws' && c.type === 'call_service' && c.msg.domain === 'notify')));
  await el(page, (b) => b._closeDrawer());
  // a change saved, then undone
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 });
  await fbq(page, '.modal textarea[name="nbmsg"]').fill('Changed message');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => (fake.scripts[OID].sequence[1].data.message === 'Changed message') || null, 10000);
  check('0.11.3 a change saved writes over the same script', Object.keys(fake.scripts).filter((k) => k.startsWith('garage_left_open_2')).length === 1);
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  await until(() => (fake.scripts[OID].sequence[1].data.message === 'The garage is still open') || null, 10000);
  await until(() => el(page, (b) => (!b._undoBusy && b._redoStack.length > 0) || null), 10000);
  check('0.11.3 ... and Undo puts the script back as it was', fake.scripts[OID].sequence[1].data.message === 'The garage is still open');
  // edited by hand: Home Assistant's editor, with a word why
  fake.scripts[OID] = Object.assign({}, fake.scripts[OID], { sequence: fake.scripts[OID].sequence.concat([{ delay: 5 }]) });
  await el(page, (b) => b._store.changed('cfg:'));
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'frame' && b._dw.state.url) || null), 8000);
  check('0.11.3 edited by hand, it opens in Home Assistant\'s editor and says why', await el(page, (b) => b._$.modal.hidden && /\/config\/script\/edit\//.test(b._dw.state.url)) && /Edited by hand/.test(await fbq(page, '.toast').innerText()));
});

test('0.17.0 Recipes gallery: Template Studio\'s goals and the automation recipes; the studio saves through HA\'s flow and reopens its helper', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="rcp-gallery"]').click();
  await fbq(page, '.modal .rcpdlg').waitFor({ timeout: 8000 });
  const totalCards = await fbq(page, '.modal .rcpcard').count();
  await fbq(page, '.modal [data-act="rcp-cat"][data-v="template"]').click();
  const tplCards = await fbq(page, '.modal .rcpcard').count();
  check('0.17.0 Recipes gallery: the studio\'s 14 goals, the notification builder and 2 automations', totalCards === 17 && tplCards === 14, { totalCards, tplCards });
  // a goal card opens the studio on that goal
  await fbq(page, '.modal .rcpcard[data-kind="yesno"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  // (this goal's first answers make something already, so it can be saved; one with a question still open can't)
  check('0.17.0 a goal card opens the studio on its goal, with Save on as its first answers make a helper', (await el(page, (b) => b._tsw.goal)) === 'yesno' && await el(page, (b) => !!b._twMade()) && !(await fbq(page, '.twdlg [data-act="tw-save"]').isDisabled()));
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await fbq(page, '.twdlg [data-act="tw-state"][data-st="on"]').click();
  await fbq(page, '.twdlg [data-act="tw-missing"][data-m="unavailable"]').click();
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage anything open');
  const made = await el(page, (b) => b._twMade());
  check('0.17.0 the studio writes the blocks\' template as it\'s answered (any of them open, unavailable when it can\'t be told)',
    made.state === "{{ expand(['cover.garage_door']) | selectattr('state', 'eq', 'open') | list | count > 0 }}" && /has_value|selectattr\('state', 'in'/.test(made.availability), made);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const createdId = 'binary_sensor.garage_anything_open';
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, createdId), 15000);
  const saved = await el(page, (b, [l, k]) => (b._data.layouts[l].builders || {})[k], [garage, createdId]);
  // given up as the studio closes, which can land a moment after the helper shows on a busy machine: a leak never clears
  await until(() => Object.keys(fake._tplFlows || {}).length === 0 || null, 5000);
  check('0.17.0 the preview\'s template helper flow is given up once it saves (none left open)', Object.keys(fake._tplFlows || {}).length === 0, Object.keys(fake._tplFlows || {}));
  check('0.17.0 saved through the template helper flow (availability in its section), into the function, its spec kept',
    !!saved && saved.kind === 'blocks' && fake.sources[createdId].templates.availability === made.availability, { saved, src: fake.sources[createdId] });
  // Edit reopens it in the studio, read back from Home Assistant's parse of its templates
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), createdId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw) || null), 8000);
  const back = await el(page, (b) => ({ key: b._tsw.key, entryId: b._tsw.entryId, spec: b._tsw.spec, save: b._$.page.querySelector('[data-act="tw-save"]').textContent }));
  check('0.17.0 Edit reopens the helper in the studio, as the same spec, to update it', back.key === createdId && !!back.entryId && back.spec.combine === 'any' && back.spec.missing === 'unavailable' && /See what changes/.test(back.save), back);
  // (0.36.12) its settings changed in Home Assistant's own dialog while the studio is open: Update saves nothing over them
  const tplEntry = fake.helperEntries.find((e) => e.entry_id === back.entryId);
  const wasState = tplEntry.options.state;
  tplEntry.options.device_class = 'door';
  page.allowFail = [/./];
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => (!b._tsw || (!b._tsw.busy && b._tsw.err)) || null), 10000);
  const stale = await el(page, (b) => ({ err: (b._tsw && b._tsw.err) || '', open: !!b._tsw && !b._$.page.hidden }));
  check('0.36.12 Template Studio: a helper whose settings changed elsewhere since it was opened isn\'t saved over, and the studio says so',
    stale.open && /changed somewhere else since this opened/.test(stale.err) && tplEntry.options.device_class === 'door' && tplEntry.options.state === wasState, stale);
  page.allowFail = null;
  if (stale.open) await el(page, (b) => { if (b._page) b._pageToBoard(); });
  // opened again, it is built on what's there now; nothing changed in it, so there is nothing to deploy (0.39.2)
  await el(page, (b, k) => { b._tsw = null; return b._openItem(b._model.nodes.get(k)); }, createdId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw.on) || null), 8000);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const left = await el(page, (b) => [...b._tune.drafts.values()].map((d) => ({ base: d.base, draft: d.draft, named: d.named, spec: d.spec })));
  check('0.39.2 ... opened again on what is there now, and nothing changed: nothing is left to deploy, the change made elsewhere kept', (await el(page, (b) => !b._tsw)) && !left.length && tplEntry.options.device_class === 'door' && tplEntry.options.state === wasState, { left, options: tplEntry.options });
  // edited by hand: Edit opens Home Assistant's own editor, not the studio
  fake.sources[createdId].templates.state = require('../tpl/corpus.json').hand_garage;
  fake.sources[createdId].rule.state = require('../tpl/corpus.json').hand_garage;
  await el(page, (b, k) => { b._tsw = null; return b._openItem(b._model.nodes.get(k)); }, createdId);
  await page.waitForTimeout(800);
  check('0.17.0 edited by hand, it isn\'t opened in the studio (its own editor instead)', (await el(page, (b) => !b._tsw)) === true);

  // the automation recipe still makes an automation
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="ar-new"][data-kind="auto_motion_light"]').click();
  await fbq(page, '.modal .ardlg').waitFor({ timeout: 8000 });
  await fbq(page, '.modal input[name="arname"]').fill('Garage motion light');
  await fbq(page, '.modal input[name="ar_sens"]').first().check();
  await fbq(page, '.modal input[name="ar_lights"]').first().check();
  await fbq(page, '.modal [data-act="ar-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const madeAuto = await until(() => el(page, (b, l) => Object.keys(b._data.layouts[l].builders || {}).find((k) => k.startsWith('automation.')) || null, garage), 10000);
  check('0.15.0 Automation Recipe creates standard HA automation and records builder spec', !!madeAuto, madeAuto);
  await ctx.close();
});

test('0.16.2 the automation recipes ask what fits: states that mean "left" for the picked entity, motion and light sensors only', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const open = async (kind) => { await el(page, (b, k) => b._arNew(k), kind); await fbq(page, '.modal .ardlg').waitFor({ timeout: 5000 }); };
  const opts = (name) => el(page, (b, n) => [...b._$.modal.querySelectorAll(`[name="${n}"] option, input[name="${n}"]`)].map((o) => o.value), name);
  await open('auto_left_open');
  const pick = async (id) => { await fbq(page, '.modal select[name="ar_ent"]').selectOption(id, { timeout: 5000 }); await page.waitForTimeout(150); };
  check('0.16.2 left open: nothing to pick a state for until an entity is picked', await el(page, (b) => b._$.modal.querySelector('select[name="ar_state"]').disabled));
  await pick('lock.front_door');
  const lockSt = await opts('ar_state');
  await pick('cover.garage_door');
  const coverSt = await opts('ar_state'), coverPicked = await el(page, (b) => b._$.modal.querySelector('select[name="ar_state"]').value);
  check('0.16.2 left open: a lock is watched for unlocked, a cover for open, and the state follows the entity picked', lockSt[0] === 'unlocked' && coverSt.join() === 'open,closed' && coverPicked === 'open', [lockSt, coverSt, coverPicked]);
  const conds = await opts('ar_cond');
  check('0.16.2 left open: "only while this is on" offers things that are on or off, not people', !conds.some((k) => k.startsWith('person.')) && conds.includes('input_boolean.vacation_mode'), conds);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await open('auto_motion_light');
  const sens = await opts('ar_sens'), lux = (await opts('ar_lux')).filter(Boolean);
  check('0.16.2 motion light: only motion, occupancy and presence sensors are offered (no leak, mailbox, jam or battery sensors)',
    sens.includes('binary_sensor.hall_hall_multisensor_motion_detection') && sens.includes('binary_sensor.workshop_workshop_climate_occupancy')
    && !sens.some((k) => /floor_wet|mailbox|jammed|battery|tamper/.test(k)) && !sens.some((k) => !k.startsWith('binary_sensor.')), sens);
  check('0.16.2 motion light: the light-level choices are light sensors (a multisensor\'s illuminance in %), not every sensor', lux.join() === 'sensor.hall_hall_multisensor_illuminance', lux);
  check('0.16.2 recipes ask what fits: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 a recipe tried in the sandbox never stands in for an automation of the same name; a saved one is found by its id, never its name', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  // an automation already called "Motion light", in the function
  await addPiece(page, fake, 'automation.motion_light', { alias: 'Motion light', triggers: [{ trigger: 'time', at: '05:00:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.motion_light')) || null), 8000);
  await el(page, (b) => b._arNew('auto_motion_light'));
  await fbq(page, '.modal .ardlg input[name="ar_sens"]').first().check();
  await fbq(page, '.modal .ardlg input[name="ar_lights"]').first().check();
  await fbq(page, '.modal [data-act="ar-try"]').click();
  await until(() => el(page, (b) => (b._sbxOn() ? true : null)), 10000);
  const items = await el(page, (b) => b._sbx.opts.items.filter((x) => x.id.startsWith('automation.motion_light')).map((x) => ({ id: x.id, alias: x.cfg && x.cfg.alias, recipe: !!(x.cfg && x.cfg.actions && x.cfg.actions[0] && x.cfg.actions[0].variables && x.cfg.actions[0].variables.fb_mine) })));
  const mine = items.find((x) => x.id === 'automation.motion_light'), tried = items.find((x) => x.id !== 'automation.motion_light');
  check('0.16.2 a recipe tried under a name that\'s taken runs beside that automation in the sandbox, not in its place',
    items.length === 2 && mine && !mine.recipe && tried && tried.recipe && tried.id === 'automation.motion_light_2', items);
  await el(page, (b) => b._closeDrawer());
  // the automation a recipe saved, known to the registry by its id before Home Assistant has its state
  fake.entities.set('automation.fb_recipe_saved', { entity_id: 'automation.fb_recipe_saved', id: 'fbidrcp', platform: 'automation', unique_id: 'fb-rcp-oid', labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Motion light', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  const found = await el(page, async (b) => {
    const p = b._clock.pause;
    b._clock.pause = () => Promise.resolve();
    try { return [await b._arFind('fb-rcp-oid'), await b._arFind('fb-rcp-nothing')]; } finally { b._clock.pause = p; }
  });
  check('0.16.2 a saved recipe is found by its id (the registry, before its state), and nothing is found for an id no automation has',
    found[0] === 'automation.fb_recipe_saved' && found[1] === null, found);
  check('0.16.2 recipes and names: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 the builders on the shared dialog: Try in sandbox on the footer's left, Save the one primary;
// the recipe gallery's kinds are a segmented control
test('0.21.0 Builders: Try in sandbox on the left, Save the one primary', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  for (const [name, fn] of [['notification', (b) => b._bldNew()], ['recipe', (b) => b._arNew('auto_left_open')]]) {
    await el(page, (b) => b._closeModal());
    await el(page, fn);
    const f = await el(page, (b) => { const d = b._$.modal.querySelector('.nbdlg'); const go = d.querySelector('.fbb-primary'); return { left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act), go: go && go.dataset.act, off: go && go.disabled, why: (d.querySelector('#fbdlgwhy') || {}).textContent || '' }; });
    check(`0.21.0 Builders (${name}): Try in sandbox on the left, Save the one primary`, /-try$/.test(f.left.join()) && /-save$/.test(f.go) && !f.off, f);
  }
  await el(page, (b) => { b._closeModal(); b._rcpGallery(); });
  const g = await el(page, (b) => [...b._$.modal.querySelectorAll('.rcpdlg .fbseg [role="radio"]')].map((x) => x.dataset.v + (x.getAttribute('aria-checked') === 'true' ? '*' : '')));
  check('0.21.0 Builders: the recipe gallery\'s kinds are a segmented control, All chosen', g[0] === 'all*' && g.length >= 3, g);
  check('0.21.0 Builders: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.11 a new notification never takes the id of a script whose entity id was renamed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // script.close_garage renamed in Home Assistant: its config stays under close_garage (its unique id)
  const old = fake.entities.get('script.close_garage'), st = fake.states.get('script.close_garage'), was = JSON.stringify(fake.scripts.close_garage);
  fake.entities.delete('script.close_garage'); fake.states.delete('script.close_garage');
  old.entity_id = 'script.shut_the_garage'; st.entity_id = 'script.shut_the_garage';
  fake.entities.set(old.entity_id, old); fake.states.set(st.entity_id, st);
  await fake.push(); await fake.emit('entity_registry_updated', { action: 'update', entity_id: 'script.shut_the_garage', old_entity_id: 'script.close_garage', changes: { entity_id: 'script.close_garage' } });
  // (0.36.11, J05) the rename is followed: the board reads the registry again by itself
  const followed = await until(() => el(page, (b) => (!b._entMap.has('script.close_garage') && b._entMap.has('script.shut_the_garage') && b._model && b._model.nodes.has('script.shut_the_garage')) || null), 15000).catch(() => null);
  check('0.36.11 (J05) an entity id renamed in Home Assistant is followed: the box is the renamed one, without another change', !!followed, await el(page, (b) => ({ old: b._entMap.has('script.close_garage'), neu: b._entMap.has('script.shut_the_garage') })));
  const id = await el(page, (b) => b._bldNewId('Close garage'));
  check('0.36.11 (J02) a new script named as the renamed one was gets an id of its own', id === 'close_garage_2', id);
  await el(page, (b) => b._bldNew());
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 8000 });
  await fbq(page, '.modal input[name="nbname"]').fill('Close garage');
  await fbq(page, '.modal [name="nbmsg"]').fill('Door');
  await fbq(page, '.modal input[name="nbph"]').first().check();
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => fake.scripts.close_garage_2 || null, 8000);
  check('0.36.11 (J02) saved, it is a script of its own; the renamed script\'s config is as it was', JSON.stringify(fake.scripts.close_garage) === was && /notify/.test(JSON.stringify(fake.scripts.close_garage_2)), Object.keys(fake.scripts));
  // and should an id be in use all the same (made elsewhere in the moment between), the save refuses it
  const r = await el(page, async (b) => { const rec = b._rec(); try { await rec.saveConfig('script', 'close_garage', { alias: 'x', sequence: [] }, { on: null }); return 'saved'; } catch (e) { return e.code; } });
  check('0.36.11 (J02) a new config over an id in use is refused by the recorder (taken)', r === 'taken' && JSON.stringify(fake.scripts.close_garage) === was, r);
  await ctx.close();
});

test.afterAll(() => done());
