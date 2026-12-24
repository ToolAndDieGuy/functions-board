// The Labels page.
const { test } = require('./fixtures');
const { ws, fbq, until, suite } = require('./helpers');
const { imported, el, toastSaid, addPiece, verSetup, said, look } = require('./common');
const { check, done } = suite('board-labels');

// 0.36.0: the label manager. Labels alike by name merged (an entity's and an area's label moved, the old label
// deleted), the merge undone in one step (the label made again, under a new id, given back to both), a label taken off
// what has it, a label nothing has deleted, and a function's label never merged away
test('0.36.0 Labels: alike merged and undone, taken off, unused deleted, a function\'s label kept', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const mk = async (name) => (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  const porch = await mk('HG Porch'), dash = await mk('hg-porch'), unused = await mk('HG unused');
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.ceiling_lights', labels: [porch] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.kitchen_lights', labels: [porch] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [dash] });
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [dash] });
  await until(() => el(page, (b, ids) => ids.every((x) => b._labelMap.has(x)) || null, [porch, dash, unused]), 15000);
  await el(page, (b) => b._loadRegistries());
  await fbq(page, '.lnav [data-act="lm-open"]').click();
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const alike = await until(async () => { const x = await text('alike'); return /hg-porch/.test(x) ? x : null; }, 15000);
  check('0.36.0 labels alike by name, the one with fewer merged into the one with more', /"hg-porch" is alike to "HG Porch"/.test(alike) && /hg-porch: 1 other entity, 1 area · HG Porch: 2 other entities/.test(alike), alike);
  check('0.36.0 a label nothing has is listed', /HG unused/.test(await text('unused')), await text('unused'));
  // merge, from the row
  await fbq(page, `.page .fbsec[data-key="alike"] [data-act="lm-merge"][data-lid="${dash}"]`).click();
  await fbq(page, '.page [data-act="lm-merge-go"]:not([disabled])').click();
  await until(() => (!fake.labels.some((l) => l.label_id === dash) && (fake.entities.get('light.bed_light').labels || []).includes(porch)) || null, 15000);
  check('0.36.0 merged: the entity and the area have the label merged into, the old label deleted',
    (fake.entities.get('light.bed_light').labels || []).join() === porch && fake.areas.find((a) => a.area_id === 'kitchen').labels.join() === porch && !fake.labels.some((l) => l.name === 'hg-porch'),
    { ent: fake.entities.get('light.bed_light').labels, area: fake.areas.find((a) => a.area_id === 'kitchen').labels });
  await until(() => el(page, (b) => { const h = b._$.page.querySelector('.pgh'); return (h && /HG Porch/.test(h.textContent) && /bed_light/.test(b._$.page.textContent)) || null; }), 10000).catch(() => null);
  check('0.36.0 ... then the label merged into is open, with what has it now', /HG Porch/.test(await el(page, (b) => { const h = b._$.page.querySelector('.pgh'); return h ? h.textContent : ''; })) && /bed_light/.test(await el(page, (b) => b._$.page.textContent)), null);
  await el(page, (b) => b._undo());
  const back = await until(() => { const l = fake.labels.find((x) => x.name === 'hg-porch'); return l && (fake.entities.get('light.bed_light').labels || []).includes(l.label_id) ? l : null; }, 15000).catch(() => null);
  check('0.36.0 one Undo: the label made again (its id from its name, so often the same), given back to the entity and the area in place of the other',
    !!back && fake.entities.get('light.bed_light').labels.join() === back.label_id && fake.areas.find((a) => a.area_id === 'kitchen').labels.join() === back.label_id, { back, labels: fake.labels.map((l) => l.name) });
  // take a label off
  await el(page, (b, l) => b._lmGo('one', l), porch);
  await fbq(page, '.page .lmpick[data-id="light.kitchen_lights"]').check();
  await fbq(page, '.page [data-act="lm-off"]:not([disabled])').click();
  await until(() => !(fake.entities.get('light.kitchen_lights').labels || []).includes(porch) || null, 15000);
  check('0.36.0 taken off what was ticked only', (fake.entities.get('light.ceiling_lights').labels || []).includes(porch), fake.entities.get('light.ceiling_lights').labels);
  // delete one nothing has
  await el(page, (b) => b._lmGo('list'));
  await fbq(page, `.page .fbsec[data-key="unused"] [data-act="lm-del"][data-lid="${unused}"]`).click();
  await fbq(page, '.page [data-act="lm-del-go"]:not([disabled])').click();
  await until(() => !fake.labels.some((l) => l.label_id === unused) || null, 15000);
  check('0.36.0 a label nothing has, deleted', !fake.labels.some((l) => l.label_id === unused), null);
  // a function's label can't be merged away
  const fl = await el(page, (b) => b._data.functions[0]);
  // (0.36.11) once the board is done with the delete (it draws the list again when it has heard the answer)
  await until(() => el(page, (b, u) => (b._lm && !b._lm.busy && !b._labelMap.has(u)) || null, unused), 10000).catch(() => null);
  await el(page, (b, l) => b._lmGo('merge', l), fl);
  const off = await until(() => el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return (!!x && x.disabled && /function's label/.test(b._$.page.textContent)) || null; }), 10000).catch(() => false);
  check('0.36.0 a function\'s label is never merged away', off, null);
  check('0.36.0 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.36.1 (a bug hunt on the label manager): a label an automation targets isn't merged away (B01), a hidden
// function's label is protected (B02), and an area isn't given a function's label (B13)
test('0.36.1 Labels: what refers to a label, a hidden function, an area on a function\'s label', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const mk = async (name) => (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  const old = await mk('HG old'), neu = await mk('HG new'), hid = await mk('HG hidden fn');
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [old] });
  fake.autos.hg_tgt = { alias: 'HG targets', triggers: [{ trigger: 'state', entity_id: 'light.ceiling_lights' }], actions: [{ action: 'light.turn_off', target: { label_id: old } }] };
  await fake._automationSaved('hg_tgt');
  await until(() => el(page, (b, ids) => ids.every((x) => b._labelMap.has(x)) || null, [old, neu, hid]), 15000);
  await el(page, (b) => b._loadRegistries());
  // B01: merge refused while an automation targets the label, and it says which
  await el(page, (b) => b._lmOpen());
  await el(page, (b, a) => b._lmGo('merge', a[0]).then(() => { b._lm.into = a[1]; b._lmDraw(); }), [old, neu]);
  const mtext = await until(async () => { const t = await el(page, (b) => b._$.page.textContent.replace(/\s+/g, ' ')); return /refer/.test(t) && !/Reading what refers/.test(t) ? t : null; }, 20000);
  const off = await el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return !!x && x.disabled; });
  check('0.36.1 B01 a label an automation refers to: merge refused, the automation named', off && /HG targets/.test(mtext) && /targets it/.test(mtext), mtext);
  const writes = fake.calls ? fake.calls.filter((c) => /label_registry\/delete/.test(c.type || '')).length : 0;
  await el(page, (b) => b._lmMergeGo());
  check('0.36.1 B01 ... and asked anyway, nothing changed', fake.labels.some((l) => l.label_id === old) && (fake.entities.get('light.bed_light').labels || []).join() === old, { labels: fake.labels.map((l) => l.label_id), writes });
  // B02: a hidden function's label (its layout kept) is a function's, not a plain label
  await el(page, (b, l) => { b._data.layouts[l] = { nodes: {} }; }, hid);
  await el(page, (b) => b._lmGo('list'));
  const tagged = await el(page, (b, l) => { const r = b._$.page.querySelector(`[data-key="lbl-${l}"]`); return r ? r.textContent : ''; }, hid);
  const unused = await el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="unused"]'); return x ? x.textContent : ''; });
  await el(page, (b, l) => b._lmGo('merge', l), hid);
  const hidOff = await until(() => el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return x && x.disabled && /function's label/.test(b._$.page.textContent) ? true : null; }), 15000);
  check('0.36.1 B02 a hidden function\'s label: tagged, not listed as nothing has it, never merged away', /Hidden function/.test(tagged) && !/HG hidden fn/.test(unused) && hidOff, { tagged, unused });
  // B13: an area isn't given a function's label; an entity picked with it is
  const fl = await el(page, (b) => b._data.functions[0]);
  await el(page, (b, l) => { b._lmGo('one', l); b._lm.add = { area_id: ['kitchen'], entity_id: ['light.kitchen_lights'] }; return b._lmAdd(); }, fl);
  await until(() => (fake.entities.get('light.kitchen_lights').labels || []).includes(fl) || null, 15000);
  const said = await el(page, (b) => b._lm.err);
  check('0.36.1 B13 an area isn\'t given a function\'s label (said so), the entity picked with it is', !(fake.areas.find((a) => a.area_id === 'kitchen').labels || []).includes(fl) && /area/.test(said), { said, area: fake.areas.find((a) => a.area_id === 'kitchen').labels });
  check('0.36.1 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.9 Labels: merging into a function\'s label leaves areas out, and the dialog says so', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const fl = await el(page, (b) => b._data.functions[0]);
  const from = (await ws(page, { type: 'config/label_registry/create', name: 'HG merge me' })).label_id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [from] });
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [from] });
  await until(() => el(page, (b, l) => b._labelMap.has(l) || null, from), 15000);
  await el(page, (b) => b._loadRegistries());
  await el(page, (b) => b._lmOpen());
  await el(page, (b, a) => b._lmGo('merge', a[0]).then(() => { b._lm.into = a[1]; b._lmDraw(); }), [from, fl]);
  const said = await until(() => el(page, (b) => { const w = b._$.page.querySelector('.dwarn'); const go = b._$.page.querySelector('[data-act="lm-merge-go"]'); return w && go && !go.disabled ? w.textContent.replace(/\s+/g, ' ') : null; }), 20000);
  check('0.36.9 (C06) into a function\'s label: the merge is allowed, and says the area with the label is left out', /Kitchen/.test(said) && /left out/.test(said), said);
  await fbq(page, '.page [data-act="lm-merge-go"]:not([disabled])').click();
  await until(() => !fake.labels.some((l) => l.label_id === from) || null, 15000);
  const area = fake.areas.find((a) => a.area_id === 'kitchen').labels || [], ent = fake.entities.get('light.bed_light').labels || [];
  check('0.36.9 (C06) merged: the entity has the function\'s label; the area has neither label; the merged label is deleted',
    ent.includes(fl) && !area.includes(fl) && !area.includes(from) && !fake.labels.some((l) => l.label_id === from), { ent, area });
  check('0.36.9 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0 The Labels page knows a parking label; a kept copy that can\'t be made again whole, or was only in part, says so', async ({ browser, fake }) => {
  const { ctx, page, garage } = await verSetup(browser, fake), park = 'garage_parked';
  // (as the integration has it once something was parked for the function)
  fake.labels.push({ label_id: park, name: 'Garage (parked)', icon: 'mdi:parking', color: null, description: null });
  fake.parking = { [park]: garage };
  await addPiece(page, fake, 'automation.fb_extra', { alias: 'Extra automation', triggers: [], actions: [] }, [park]);
  await el(page, async (b) => { b._store.changed('reg'); await b._sharedNow(); await b._loadRegistries(); });
  await el(page, (b) => b._showPage({ page: 'labels', parts: [] }));
  await fbq(page, `.page [data-lid="${park}"]`).first().waitFor({ timeout: 15000 });
  const row = await el(page, (b, lid) => { const r = [...b._$.page.querySelectorAll('.fbrow')].find((x) => x.querySelector(`[data-lid="${lid}"]`)); return r ? r.textContent : null; }, park);
  await el(page, (b, lid) => b._lmGo('one', lid), park);
  await fbq(page, '.page .lmrow').first().waitFor({ timeout: 10000 });
  const one = await el(page, (b) => ({ text: b._$.page.textContent, add: !!b._$.page.querySelector('.lmadd, [data-act="lm-add"]') }));
  await el(page, (b, lid) => b._lmGo('merge', lid), park);
  const merge = await until(() => el(page, (b) => { const sel = b._$.page.querySelector('select.lminto'); return sel ? { off: sel.disabled, why: b._$.page.textContent } : null; }), 10000).catch(() => null);
  await el(page, (b, l) => b._lmGo('merge', l), garage);
  const into = await until(() => el(page, (b) => { const sel = b._$.page.querySelector('select.lminto'); return sel ? [...sel.options].map((o) => o.value) : null; }), 10000).catch(() => null);
  check('0.38.0 the Labels page tags the parking label with whose it is, says what it is for, adds nothing to it by hand, won\'t merge it away, and never offers it as a label to merge into',
    /Parked for Garage/.test(row || '') && /The board made this label for the pieces of Garage/.test(one.text) && !one.add && !!merge && merge.off && /knows them by it/.test(merge.why) && Array.isArray(into) && !into.includes(park), { row, add: one.add, merge: merge && merge.off, into });
  // (0.38.0rc13) nor any other way: a label named alike isn't offered it, and one asked for all the same isn't merged
  const pname = fake.labels.find((l) => l.label_id === park).name;
  fake.labels.push({ label_id: 'alike_x', name: pname.toUpperCase(), icon: null, color: null, description: null });
  await el(page, async (b) => { b._store.changed('reg'); await b._loadRegistries(); b._lmGo('list'); });
  await fbq(page, '.page [data-lid="alike_x"]').first().waitFor({ timeout: 10000 });
  const offers = await el(page, (b) => [...b._$.page.querySelectorAll('[data-act="lm-merge"]')].map((x) => x.dataset.into + '<' + x.dataset.lid));
  const n0 = fake.calls.length;
  await el(page, async (b, to) => { b._lmGo('merge', 'alike_x', to); b._lm.into = to; b._lmDraw(); await b._lmMergeGo(); }, park);
  const goOff = await el(page, (b) => { const g = b._$.page.querySelector('[data-act="lm-merge-go"]'); return g ? g.disabled : null; });
  check('0.38.0rc13 a label named as a parking label is never offered to be merged into it, nor merged when asked all the same',
    !offers.some((x) => x.includes(park)) && goOff === true && fake.labels.some((l) => l.label_id === 'alike_x') && !fake.calls.slice(n0).some((c) => /label_registry\/delete/.test(c.type)), { offers, goOff });
  // a copy of a helper set up through a form: it can't be made again here, and its settings can be had
  fake.kept = [{ id: 'f'.repeat(32), at: Date.now(), by: 'Tester', cause: 'item', label: garage, kind: 'entry', key: 'entry:x', entity_id: 'sensor.mean', name: 'Mean', size: 10, item: { domain: 'min_max', title: 'Mean', data: {}, options: { type: 'mean' }, entities: ['sensor.mean'] } }];
  await el(page, async (b) => { await b._parkedRead(true); b._showPage({ page: 'health', parts: ['parked'] }); });
  await fbq(page, '.page [data-act="kept-save"]').waitFor({ timeout: 10000 }).catch(() => null);
  const kacts = await el(page, (b) => [...b._$.page.querySelectorAll('[data-act^="kept-"]')].map((x) => x.dataset.act));
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await fbq(page, '.page [data-act="kept-save"]').click({ timeout: 3000 }).catch(() => null);
  const file = await dl;
  check('0.38.0rc13 a kept helper set up through a form offers its settings as a file, not Make it again (which never could)', kacts.join() === 'kept-save,kept-drop' && !!file && file.suggestedFilename() === 'mean.json', { kacts, file: file && file.suggestedFilename() });
  // (0.38.0rc16) a copy made again only in part: what wasn't done with why, and the row says it is to be finished
  fake.kept = [{ id: 'e'.repeat(32), at: Date.now(), by: 'Tester', cause: 'item', label: garage, kind: 'automation', key: 'automation:automation.back', entity_id: 'automation.back', name: 'Back', size: 10, on: true,
    item: { dom: 'automation', id: 'back1', cfg: { id: 'back1', alias: 'Back', triggers: [], actions: [] } }, entity: { platform: 'automation', unique_id: 'back1', labels: [garage], categories: {} } }];
  await el(page, async (b) => { await b._parkedRead(true); b._parkedRedraw(); });
  await fbq(page, '.page [data-act="kept-back"]').waitFor({ timeout: 10000 });
  const once = await el(page, (b) => b._$.page.querySelector('[data-act="kept-back"]').textContent.trim());
  fake.answers = { 'functions_board/kept_restore': () => { fake.kept[0].part = true; return { ok: false, entity_id: 'automation.back', was: 'automation.back', rows: [{ key: 'automation:automation.back', name: 'Back', kind: 'automation', state: 'done', why: '', needs: [], note: '' }, { key: 'entity:automation.back', name: 'automation.back', kind: 'entity', state: 'not', why: 'Not that label. It stays off until it is finished: try again, or turn it on yourself', needs: [], note: '' }], notes: [] }; } };
  await fbq(page, '.page [data-act="kept-back"]').click();
  await fbq(page, '.modal .resdlg').waitFor({ timeout: 10000 }).catch(() => null);
  const res = await el(page, (b) => { const m = b._$.modal.querySelector('.resdlg'); return m ? m.textContent.replace(/\s+/g, ' ') : ''; });
  await look(page, 'kept-in-part');
  await el(page, (b) => b._closeModal());
  const rest = await until(() => el(page, (b) => { const x = b._$.page.querySelector('[data-act="kept-back"]'); return x && /Finish/.test(x.textContent) ? x.closest('.fbrow').textContent.replace(/\s+/g, ' ') : null; }), 8000).catch(() => null);
  check('0.38.0rc16 a copy made again in part lists what wasn\'t done with why, and that it stays off; its row says so and offers to finish it',
    /Make it again/.test(once) && /Back: made again in part/.test(res) && /Its name, icon, area and labels ?Not that label\. It stays off until it is finished/.test(res) && /The copy is kept/.test(res) && /made again in part/.test(rest || '') && /Finish making it/.test(rest || ''), { once, res, rest });
  fake.answers = { 'functions_board/kept_restore': () => ({ ok: true, entity_id: 'automation.back', was: 'automation.back', rows: [], notes: [{ key: 'entity', why: 'kept_theirs', fields: ['name', 'icon'] }] }) };
  await fbq(page, '.page [data-act="kept-back"]').click();
  check('0.38.0rc16 ... and finishing it says what was changed on it since and left', await toastSaid(page, /left as it is: its name, its icon/), await el(page, (b) => b._$.toast && b._$.toast.textContent));
  fake.answers = { 'functions_board/kept_restore': () => ({ ok: true, entity_id: 'automation.back', was: 'automation.back', rows: [], notes: [{ key: 'state', why: 'onoff_later', said: 'Not now' }] }) };
  await fbq(page, '.page [data-act="kept-back"]').click();
  check('0.38.0rc18 ... and one all made again that Home Assistant didn\'t switch says it is asked again', await toastSaid(page, /didn't turn it on or off as it was, so it is asked again/), await el(page, (b) => b._$.toast && b._$.toast.textContent));
  check('0.38.0 Parked and kept in Home health: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
