// Explore, in the sandbox (0.39.0): it finds a way to run each piece where one thing alone can't, says what it found no way to, and
// what it found can be kept: scenarios as saved checks and rules the function seems to keep, one by one or all at once. And a
// shake of what the function reads through the states it was in lately. (The search itself is tests/explore.test.js.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn, ws } = require('./helpers');
const { imported, el, addPiece, toastSaid, seen } = require('./common');
const { loadFunction } = require('./yamlhome');
const { check, done } = suite('board-explore');
const MOTION = 'binary_sensor.fb_motion', LAMP = 'light.fb_hall', GUEST = 'input_boolean.fb_guest', TEMP = 'sensor.fb_temp', DOOR = 'cover.garage_door';
const on = (to, more) => [Object.assign({ trigger: 'state', entity_id: MOTION, to }, more)], lamp = (svc, data) => [Object.assign({ action: 'light.' + svc, target: { entity_id: LAMP } }, data ? { data } : {})];

// the garage, with a hall light that follows motion, a welcome when guest mode is on, and one automation that can't run
async function ready(browser, fake) {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i);
  await fake.setState(MOTION, 'off', { friendly_name: 'Hall motion', device_class: 'motion' });
  await fake.setState(LAMP, 'off', { friendly_name: 'Hall light' });
  await fake.setState(GUEST, 'off', { friendly_name: 'Guest mode', editable: true });
  await fake.setState(TEMP, '20', { friendly_name: 'Hall temperature', unit_of_measurement: '°C' });
  await fake.aged(3600, MOTION, LAMP, GUEST, TEMP);
  const mk = (id, alias, cfg) => addPiece(page, fake, 'automation.fb_' + id, Object.assign({ alias, description: '', mode: 'single', conditions: [] }, cfg), [lid]);
  await mk('on', 'Hall light on with motion', { triggers: on('on'), actions: lamp('turn_on') });
  await mk('off', 'Hall light off after motion', { triggers: on('off', { for: '00:05:00' }), actions: lamp('turn_off') });
  await mk('guest', 'Guest welcome', { triggers: on('on'), conditions: [{ condition: 'state', entity_id: GUEST, state: 'on' }], actions: lamp('turn_on', { brightness_pct: 30 }) });
  await mk('never', 'Frost guard', { triggers: on('on'), conditions: [{ condition: 'numeric_state', entity_id: TEMP, above: 10, below: 5 }], actions: lamp('turn_off') });
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && ['on', 'off', 'guest', 'never'].every((x) => b._model.nodes.has('automation.fb_' + x))) || null), 8000);
  return { page, lid };
}
const D = (page, fn, arg) => el(page, fn, arg);
const txt = (page, sel) => el(page, (b, s) => [...b._$.drawer.querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), sel);
const openEx = async (page) => {
  await el(page, (b) => b._openSandbox());
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
};
const found = (page, what = 'res') => until(() => el(page, (b, w) => (b._sbx && b._sbx.ex && !b._sbx.ex.running && b._sbx.ex[w]) ? true : null, what), 90000);
const explore = async (page) => { await openEx(page); await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click(); await found(page); };
// (0.39.3: what it is stuck on is said once it has looked enough, and on a busy machine that is more than one go: as a person would, further, until it is)
const foundAll = async (page) => {
  await found(page);
  for (let i = 0; i < 8 && await el(page, (b) => !!b._$.drawer.querySelector('.sbex .sbxyet')); i++) {
    await fbq(page, '.drawer .sbex [data-act="sbx-ex-more"]').click();
    await until(() => el(page, (b) => (b._sbx.ex && b._sbx.ex.running) || null), 5000).catch(() => null);
    await found(page);
  }
};
// (0.39.0b12) a shake is there from the start, by itself
const shakeIt = (page) => fbq(page, '.drawer .sbex [data-act="sbx-shake"]').click();
const rowOf = (page, re) => el(page, (b, src) => { const r = [...b._$.drawer.querySelectorAll('.sbex .fbrow, .sbex .rsr')].find((x) => new RegExp(src).test(x.textContent.replace(/\s+/g, ' '))); return r ? { key: r.dataset.key, text: r.textContent.replace(/\s+/g, ' ').trim(), acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act + ':' + x.textContent.trim()) } : null; }, re.source);
const press = (page, re, act) => el(page, (b, [src, a]) => { const r = [...b._$.drawer.querySelectorAll('.sbex .fbrow, .sbex .rsr')].find((x) => new RegExp(src).test(x.textContent.replace(/\s+/g, ' '))); r.querySelector(`[data-act="${a}"]`).click(); }, [re.source, act]);

test('0.39.0 Explore finds a way to run each piece, says what it found no way to, and what it found can be kept', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  // from the function's Checks, where there are none yet
  await el(page, (b) => b._openChecks());
  await fbq(page, '.drawer [data-act="chk-explore"]').click();
  const began = await until(() => el(page, (b) => (b._sbxOn() && b._sbx && b._sbx.tab === 'ex' && b._sbx.ex ? true : null)), 20000).catch(() => null);
  check('0.39.0 with no saved checks yet, the Checks tab offers Explore, which opens the sandbox on it and begins', began === true);
  const way = await D(page, (b) => { const x = b._$.drawer.querySelector('.dhead [data-act="go-back"]'); return x ? x.getAttribute('aria-label') : ''; });
  check('0.39.0b10 ... with the way back to those checks', way === 'Back to the checks', way);
  await foundAll(page);
  const head = (await txt(page, '.sbex .sbxhead'))[0], levels = await D(page, (b) => Object.fromEntries(b._sbx.ex.res.pieces.map((p) => [p.id.replace(/^[a-z]+\.(fb_)?/, ''), p.level])));
  check('0.39.0 every piece that can run has a way found: one already as its trigger names it, one that waits, one that needs two things', /^8 of 9 pieces have a way to run\. \d+ scenarios tried in /.test(head) && ['garage_closed_stop_timer', 'close_garage', 'off', 'guest', 'on'].every((k) => levels[k] === 2), { head, levels });
  const off = await rowOf(page, /Hall light off after motion( & [^.]+)? runs?\./), guest = await rowOf(page, /Guest welcome[^.]* run\./);
  check('0.39.0 a scenario is said in names and in order, cut to what it takes', !!off && !!guest && /^Set Hall motion to on → Set Hall motion to offHall light on with motion & Hall light off after motion run\.Hall light goes to on, and ends off again\./.test(off.text) && /^Set Guest mode to on → Set Hall motion to on(Guest welcome & Hall light on with motion|Hall light on with motion & Guest welcome) run\.Hall light goes from off to on\./.test(guest.text), [off, guest]);
  // (0.39.0b3) what a scenario is and what its two buttons are for is said above them, and each one's outcome is in labelled lines
  const what = await D(page, (b) => { const w = b._$.drawer.querySelector('.sbex [data-key="scs"] .sbxwhat'); return w ? { all: w.textContent, p: w.querySelector('p').textContent, dt: [...w.querySelectorAll('dt')].map((x) => x.textContent.trim()), dd: [...w.querySelectorAll('dd')].map((x) => x.textContent.trim()) } : null; });
  check('0.39.0 above the scenarios: what a scenario is, and what Show and Keep as a check each do for you', !!what && /^A scenario is something that can happen here/.test(what.p) && /With nothing done, nothing here runs\./.test(what.all) && /fewest that, between them, run every piece/.test(what.p) && what.dt.join() === 'Show,Keep as a check' && /watch what happens and why\. Nothing in your home changes\.$/.test(what.dd[0]) && /played again whenever the function changes, and you are told when it no longer ends this way\.$/.test(what.dd[1]), what);
  const scsH = (await txt(page, '.sbex [data-key="scs"] .sbexh'))[0] || '', nSc = await D(page, (b) => b._sbx.ex.res.scenarios.length);
  check('0.39.0b8 ... headed by how many run how many of the pieces', scsH === `${nSc} scenarios run 8 of the 9 pieces`, scsH);
  // (0.39.0b12) the ways to go on are in sight, each a button: further, a shake, from the start
  const goOn = await D(page, (b) => [...b._$.drawer.querySelectorAll('.sbex .sbxgo [data-act]')].map((x) => x.textContent.trim()));
  check('0.39.0b12 ... and the ways to go on are in sight, Shake it among them', goOn.join() === 'Look further,Shake it,Start over', goOn);
  const went = await D(page, (b) => { const r = [...b._$.drawer.querySelectorAll('.sbex [data-key="scs"] .fbrow')].find((x) => /Guest welcome/.test(x.textContent)), f = r && r.querySelector('.sbxall'); return f ? { open: f.open, title: f.querySelector('summary').textContent, li: [...f.querySelectorAll('.sbxdid li .sbxdw')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), t: [...f.querySelectorAll('.sbxdt')].map((x) => x.textContent) } : null; });
  check('0.39.0 all that happens in a scenario is under a fold: each piece in its order, when, and what it changed', !!went && !went.open && went.title === 'All that happens' && went.li.length === 2 && went.li.some((t) => /^Guest welcome\s?Hall light/.test(t)) && went.li.some((t) => /^Hall light on with motion\s?Hall light off → on/.test(t)) && went.t.every((t) => /^\d/.test(t)), went);
  const look = await txt(page, '.sbex .sbxf'), never = await rowOf(page, /Frost guard/);
  check('0.39.0 only what it found no way to is worth a look: started and stopped, by which condition, in how many scenarios, and not called proof', look.length === 1 && /^Frost guard is started, and its conditions stop it every time\.Never true: Hall temperature above 10 below 5\. In \d+ scenarios tried\. That isn't proof\./.test(never.text), look);
  check('0.39.0 ... it can be shown, and said to be intended', never.acts.join() === 'sbx-ex-show:Show,sbx-ex-meant:That\'s intended', never.acts);
  const ways = await D(page, (b) => { const f = b._$.drawer.querySelector('.sbex [data-key="ex-pieces"]'); return { title: f.querySelector('summary').textContent, rows: [...f.querySelectorAll('.fbrow')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()) }; });
  check('0.39.0 what it takes to run each piece is listed by piece, the least it takes', ways.title === 'What it takes to run each of the 8 pieces' && ways.rows.includes('Hall light off after motionSet Hall motion to on → Set Hall motion to offShow') && ways.rows.includes('Hall light on with motionSet Hall motion to onShow') && ways.rows.some((x) => /^Garage: closed, stop timerSet [^→]+ → Set [^→]+Show$/.test(x)), ways);
  // one kept
  await press(page, /Guest welcome[^.]* run\./, 'sbx-ex-keep');
  const one = await until(() => el(page, (b, l) => { const c = b._checksOf(l)[0], r = c && b._checkResOf(l).get(c.id); return r ? { name: c.name, steps: c.steps.filter((s) => s.op !== 'advance').map((s) => s.id + '=' + s.state), expect: c.expect, ok: r.ok, n: b._checksOf(l).length } : null; }, lid), 15000).catch(() => null);
  check('0.39.0 a scenario kept is a saved check of it: its steps, what it left changed, what ran and what its conditions stopped, and it passes as things are', !!one && one.n === 1 && one.steps.join() === `${GUEST}=on,${MOTION}=on` && JSON.stringify(one.expect) === JSON.stringify([{ k: 'state', id: LAMP, state: 'on' }, { k: 'attr', id: LAMP, attr: 'brightness', state: '76' }, { k: 'ran', id: 'automation.fb_guest' }, { k: 'ran', id: 'automation.fb_on' }, { k: 'stopped', id: 'automation.fb_never' }]) && one.ok === true && /Set Guest mode to on, Set Hall motion to on/.test(one.name), one);
  const kept = await rowOf(page, /Guest welcome[^.]* run\./);
  check('0.39.0 ... it says Kept, and can\'t be kept twice', /Kept/.test(kept.text) && kept.acts.join() === 'sbx-ex-show:Show' && /Kept 1 check\./.test(await toastSaid(page, /Kept/) || ''), kept);
  // (0.39.0b8) deleted under Checks, it can be kept again
  await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click();
  await el(page, (b, l) => b._checkDel(b._checksOf(l)[0].id), lid);
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 0 ? true : null), lid), 8000).catch(() => null);
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  const again = await until(async () => { const r = await rowOf(page, /Guest welcome[^.]* run\./); return r && !/Kept/.test(r.text) ? r : null; }, 5000).catch(() => null);
  check('0.39.0b8 a kept scenario whose check is deleted can be kept again', !!again && again.acts.some((x) => x.startsWith('sbx-ex-keep:')), again);
  if (again) await press(page, /Guest welcome[^.]* run\./, 'sbx-ex-keep');
  await until(() => el(page, (b, l) => (b._checksOf(l).length === 1 ? true : null), lid), 8000).catch(() => null);
  // all of them
  const n = await D(page, (b) => b._sbx.ex.res.scenarios.length), all = (await txt(page, '.sbex [data-key="scs"] .sbxsh [data-act="sbx-ex-keep"]'))[0];
  await fbq(page, '.drawer .sbex [data-key="scs"] .sbxsh [data-act="sbx-ex-keep"]').click();
  // (0.39.0b10) first what each will be called and hold to, with a tick each; one left out isn't kept
  const kd = () => el(page, (b) => { const m = b._$.modal, d = m.querySelector('.exkdlg'); return d && !m.hidden ? { title: d.querySelector('.dtt').textContent, rows: [...d.querySelectorAll('.fbrow')].map((r) => ({ on: r.querySelector('input').checked, says: r.textContent.replace(/\s+/g, ' ').trim() })), ends: [...d.querySelectorAll('.exkx')].map((x) => ({ k: x.querySelector('.sbxk').textContent, l: [...x.querySelectorAll('label')].map((y) => [y.textContent.replace(/\s+/g, ' ').trim(), y.querySelector('input').checked, y.querySelector('input').value]) })), go: d.querySelector('[data-act="sbx-ex-keep-go"]').textContent, off: d.querySelector('[data-act="sbx-ex-keep-go"]').disabled, focus: (b.shadowRoot.activeElement || {}).name || '' } : null; });
  const k0 = await until(kd, 5000).catch(() => null) || { rows: [] };
  check('0.39.0b10 keeping several asks first: each by its name, with what it runs and must end as, all ticked, the focus on the first', k0.rows.length === n - 1 && k0.rows.every((x) => x.on) && k0.rows.some((x) => /^Set .*Must run to the end: /.test(x.says)) && k0.go === `Keep ${n - 1} checks` && k0.focus === 'exkeep' && (await el(page, (b, l) => b._checksOf(l).length, lid)) === 1, k0);
  // (0.39.0b11) what must be so then has a tick each
  const vals = (k0.ends || []).flatMap((x) => x.l), door = vals.find(([t]) => /^Garage Door ends/.test(t));
  check('0.39.0b11 ... and what must be so then, a tick each: what it ends as once, not its position and "is closed" beside it', (k0.ends || []).length > 0 && k0.ends.every((x) => /^Must be so then:?$/.test(x.k)) && vals.every(([, on]) => on) && !!door && !vals.some(([t]) => /is closed|position|remaining|last transition/i.test(t)), k0.ends);
  if (door) await fbq(page, `.modal .exkdlg input[name="exkx"][value="${door[2]}"]`).uncheck();
  const held = door ? await D(page, (b, v) => { const [i, j] = v.split(':').map(Number), y = b._sbx.exKeep[i]; return { name: y.c.name, x: y.c.expect[j] }; }, door[2]) : null;
  await fbq(page, '.modal .exkdlg input[name="exkeep"]').first().uncheck();
  const k1 = await kd() || { rows: [] };
  await fbq(page, '.modal .exkdlg input[name="exkeep"]').first().check();
  check('0.39.0b10 ... one unticked is left out, and the button says how many are kept', k1.rows.length === n - 1 && !k1.rows[0].on && k1.go === `Keep ${n - 2} checks`, k1);
  await fbq(page, '.modal [data-act="sbx-ex-keep-go"]').click();
  const every = await until(() => el(page, (b, [l, m]) => { const cs = b._checksOf(l), rs = cs.map((c) => b._checkResOf(l).get(c.id)); return cs.length === m && rs.every(Boolean) ? rs.map((r) => r.ok) : null; }, [lid, n]), 20000).catch(() => null);
  const left = held ? await el(page, (b, [l, name]) => { const c = b._checksOf(l).find((x) => x.name === name); return c ? c.expect : null; }, [lid, held.name]) : null;
  check('0.39.0b11 ... a value unticked isn\'t held to, and the rest of that check is', !!held && !!left && left.length > 0 && !left.some((x) => x.k === held.x.k && x.id === held.x.id && x.attr === held.x.attr), { held, left });
  check('0.39.0 all at once: every scenario not kept yet becomes a check, each passes, and the button is gone', all === `Keep all ${n - 1} as checks` && !!every && every.every((x) => x === true) && (await fbq(page, '.drawer .sbex [data-key="scs"] .sbxsh [data-act="sbx-ex-keep"]').count()) === 0, { all, every });
  // rules it seems to keep
  const rules = await txt(page, '.sbex [data-key="sug"] .fbrow');
  check('0.39.0 rules it seems to keep are read from what it did, each with how many scenarios show it', rules.some((r) => /^When Hall motion becomes on, Hall light must be on within 10 sShown by \d+ scenarios of \d+, broken by none\.AddEdit$/.test(r)), rules);
  // (0.39.0b3) a suggestion opened to change before it is added: the rules' editor on it, and saved it is the function's rule
  const other = rules.map((r) => r.replace(/Shown by.*$/, '')).find((r) => !/^When Hall motion becomes on, Hall light must be on/.test(r));
  await el(page, (b, t) => { const r = [...b._$.drawer.querySelectorAll('.sbex [data-key="sug"] .fbrow')].find((x) => x.textContent.startsWith(t)); r.querySelector('[data-act="rules-edit-from"]').click(); }, other);
  await fbq(page, '.modal [data-act="chk-edit-go"]').waitFor();
  const dlg = await el(page, (b) => { const m = b._$.modal, rl = [...m.querySelectorAll('.ckrl')], last = rl[rl.length - 1]; return { n: rl.length, kind: last.querySelector('[data-f="k"]').value, id: last.querySelector('[data-f="id"]').value, other: (last.querySelector('[data-f="other"]') || {}).value || null, secs: last.querySelector('[data-f="secs"]') ? last.querySelector('[data-f="secs"]').value : null, unit: last.querySelector('[data-f="unit"]') ? last.querySelector('[data-f="unit"]').value : null, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.f, saved: b._fnRules(b._data.ui.current).length }; });
  const sx = await el(page, (b, t) => b._sbx.ex.sug.map((q) => q.x).find((q) => b._ruleSays(q) === t), other);
  check('0.39.0 Edit on a suggested rule opens the rules\' editor on it, nothing added yet', !!sx && dlg.n === 1 && dlg.kind === sx.k && dlg.id === sx.id && dlg.other === (sx.other || null) && dlg.secs != null && dlg.focus === 'k' && dlg.saved === 0, { other, sx, dlg });
  await el(page, (b) => { const m = b._$.modal, f = (n) => [...m.querySelectorAll(`.ckrl [data-f="${n}"]`)].pop(); f('unit').value = '60'; f('secs').value = '45'; f('secs').dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const ed = await until(() => el(page, (b, l) => (b._fnRules(l).length ? b._fnRules(l) : null), lid), 8000).catch(() => null);
  const edRow = await el(page, (b, t) => { const r = [...b._$.drawer.querySelectorAll('.sbex [data-key="sug"] .fbrow')].find((x) => x.textContent.startsWith(t)); return r ? { text: r.textContent.replace(/\s+/g, ' ').trim(), acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act) } : null; }, other);
  check('0.39.0 ... changed there and saved, it is the function\'s rule as changed, and the suggestion says Added', !!ed && ed.length === 1 && ed[0].secs === 2700 && !!edRow && /Added/.test(edRow.text) && edRow.acts.length === 0, { ed, edRow });
  await el(page, async (b, l) => { await fbRules(b, l, []); }, lid);
  await until(() => el(page, (b, l) => (b._fnRules(l).length === 0 ? true : null), lid), 8000);
  await press(page, /When Hall motion becomes on, Hall light must be on/, 'sbx-ex-rule');
  const r1 = await until(() => el(page, (b, l) => (b._fnRules(l).length ? b._fnRules(l) : null), lid), 8000).catch(() => null);
  check('0.39.0 one added is a rule of the function, and says Added', JSON.stringify(r1) === JSON.stringify([{ k: 'within', id: LAMP, is: 'on', other: MOTION, otherIs: 'on', secs: 10 }]) && /Added/.test((await rowOf(page, /When Hall motion becomes on, Hall light must be on/)).text), r1);
  // (0.39.0b8) deleted from the function's rules, it can be added again
  await el(page, async (b, l) => { await fbRules(b, l, []); }, lid);
  const gone = await until(async () => { const r = await rowOf(page, /When Hall motion becomes on, Hall light must be on/); return r && !/Added/.test(r.text) ? r : null; }, 5000).catch(() => null);
  check('0.39.0b8 an added rule deleted since can be added again', !!gone && gone.acts.some((x) => x.startsWith('sbx-ex-rule:')), gone);
  await fbq(page, '.drawer .sbex [data-key="sug"] .sbxsh [data-act="sbx-ex-rule"]').click();
  const rAll = await until(() => el(page, (b, [l, m]) => (b._fnRules(l).length === m ? b._fnRules(l).length : null), [lid, rules.length]), 8000).catch(() => null);
  check('0.39.0 ... and all the others at once', rAll === rules.length && rules.length >= 3, [rAll, rules.length]);
  check('0.39.0 Explore: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b3 an automation that sets an attribute and leaves the state as it was (a thermostat's fan mode). Found on a real
// home: it read "→ heat" on the timeline, "Leaves the thermostat heat" in a scenario, and a suggested rule that the thermostat
// "must be heat within 10 s". It is said as what it is, and nothing is suggested of a state that never changed
test('0.39.0 An attribute set with the state left as it was is said as that: on the timeline, in a scenario, and in no rule', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  const HOB = 'binary_sensor.fb_hob', ZONE = 'climate.fb_zone';
  await fake.setState(HOB, 'off', { friendly_name: 'Hob' });
  await fake.setState(ZONE, 'heat', { friendly_name: 'Zone', fan_mode: 'auto', fan_modes: ['auto', 'on'] });
  await addPiece(page, fake, 'automation.fb_hob', { alias: 'Hob on, fan on', description: '', mode: 'single', conditions: [], triggers: [{ trigger: 'state', entity_id: HOB, to: 'on' }], actions: [{ action: 'climate.set_fan_mode', target: { entity_id: ZONE }, data: { fan_mode: 'on' } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_hob')) || null), 8000);
  await explore(page);
  const row = await D(page, (b) => { const r = [...b._$.drawer.querySelectorAll('.sbex [data-key="scs"] .fbrow')].find((x) => /Hob on, fan on/.test(x.textContent)); return r ? [...r.querySelectorAll('.sbxol')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()) : null; });
  check('0.39.0 a scenario that sets a fan mode says it sets that, not that it leaves the thermostat heat', !!row && row.some((l) => /^Zone fan mode goes from auto to on\.$/.test(l)) && !row.some((l) => /heat/.test(l)), row);
  const sug = await txt(page, '.sbex [data-key="sug"] .fbrow');
  check('0.39.0 ... and no rule is suggested of the thermostat\'s state, which never changed', !sug.some((r) => /Zone must be heat/i.test(r)), sug);
  check('0.39.0 ... the rule suggested is of what did change: its fan mode on, soon after the hob comes on', sug.some((r) => /^When Hob becomes on, Zone fan mode must be on within 10 sShown by \d+ scenarios? of \d+, broken by none\.AddEdit$/.test(r)), sug);
  await press(page, /Hob on, fan on/, 'sbx-ex-keep');
  const keptC = await until(() => el(page, (b, l) => { const c = b._checksOf(l)[0], r = c && b._checkResOf(l).get(c.id); return r ? { expect: c.expect.filter((x) => x.id === 'climate.fb_zone'), ok: r.ok } : null; }, lid), 15000).catch(() => null);
  check('0.39.0 ... and the scenario kept as a check expects the fan mode it set, and passes', !!keptC && keptC.ok === true && JSON.stringify(keptC.expect) === JSON.stringify([{ k: 'attr', id: 'climate.fb_zone', attr: 'fan_mode', state: 'on' }]), keptC);
  await press(page, /Hob on, fan on/, 'sbx-ex-show');
  await until(() => el(page, (b, z) => (b._sbx && b._sbx.eng.log.some((e) => e.kind === 'state' && e.key === z) ? true : null), ZONE), 15000).catch(() => null);
  await fbq(page, '.drawer .sbtabs [data-tab="tl"]').click().catch(() => {});
  await page.waitForTimeout(400);
  const tl = await el(page, (b, z) => { const said = b._sbx.eng.log.filter((e) => e.kind === 'state' && e.key === z).map((e) => b._sbxText(e)), shown = b._$.drawer.textContent.replace(/\s+/g, ' '); return { main: said.map((x) => x.main), sub: said.map((x) => x.sub), shown: said.every((x) => shown.includes(x.main)) }; }, ZONE);
  check('0.39.0 ... and the timeline says the fan mode changed, not "→ heat"', tl.main.length > 0 && tl.main.every((t) => /^Zone: fan mode → on$/i.test(t)) && tl.sub.every((t) => !/was heat/i.test(t)) && tl.shown, tl);
  done();
});

test('0.39.0 Explore: a scenario shown, what was intended, and what was found is still there', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page } = await ready(browser, fake);
  await openEx(page);
  const intro = (await txt(page, '.sbex'))[0];
  const ways0 = await el(page, (b) => ({ btns: [...b._$.drawer.querySelectorAll('.sbex .sbxgo [data-act]')].map((x) => x.dataset.act), how: !!b._$.drawer.querySelector('.sbex [data-key="ex-how"]:not([open])') }));
  check('0.39.0b8 Explore says what it is for before anything else, with one strong way to start and Shake it beside it, each saying what for; how it looks is under a fold', /^Finds what nobody thought to try: a piece that never gets to run/.test(intro) && /search, not a proof/.test(intro) && ways0.btns.join() === 'sbx-explore,sbx-shake' && /Mixes up everything this function reads/.test(intro) && ways0.how, { intro, ways0 });
  // one piece picked on the board: only that one
  await fbq(page, '.nodes .node[data-key="automation.fb_guest"]').click();
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  const only = (await txt(page, '.sbex [data-act="sbx-ex-one"]'))[0];
  await fbq(page, '.drawer .sbex [data-act="sbx-ex-one"]').click();
  await found(page);
  const oneHead = (await txt(page, '.sbex .sbxhead'))[0];
  check('0.39.0 a box picked on the board can be looked for by itself', only === 'Only Guest welcome' && /^1 of 1 piece has a way to run\./.test(oneHead), [only, oneHead]);
  await D(page, (b) => { b._sbx.ex = null; b._sbxFound = null; b._sbxExPane(); });
  // something done first
  await D(page, (b) => b._sbxStep({ op: 'set', id: 'input_boolean.garage_auto_close', state: 'on' }));
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  const from = await txt(page, '.sbex .sbxfrom [role="radio"]');
  check('0.39.0 with something done here, it asks where to start from: the home as it is, by itself', from.join('|') === 'The home as it is now|The 1 thing done here' && (await D(page, (b) => b._$.drawer.querySelector('.sbxfrom [aria-checked="true"]').textContent)) === 'The home as it is now', from);
  await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
  await foundAll(page);
  await press(page, /Guest welcome[^.]* run\./, 'sbx-ex-show');
  await until(() => el(page, (b) => (b._sbx.tab === 'tl' && !b._sbx.busy && b._sbx.rec.steps.length >= 2) || null), 15000);
  const shown = await D(page, (b, k) => ({ steps: b._sbx.rec.steps.filter((s) => s.op !== 'advance').map((s) => s.id + '=' + s.state), lamp: b._sbx.eng.get(k).state, ran: b._sbx.eng.log.some((e) => e.kind === 'run' && e.key === 'automation.fb_guest') }), LAMP);
  check('0.39.0 Show plays the scenario in the sandbox, from the start it was found from', shown.steps.join() === `${GUEST}=on,${MOTION}=on` && shown.lamp === 'on' && shown.ran, shown);
  const said = await toastSaid(page, /set aside/);
  check('0.39.0 ... what was done here before is set aside, and said', /Showing it\. The 1 thing you had done here was set aside\./.test(said || ''), said);
  await el(page, (b) => [...b.shadowRoot.querySelectorAll('.toast button')].find((x) => /Bring them back/.test(x.textContent)).click());
  const back = await until(() => el(page, (b) => (!b._sbx.busy && b._sbx.rec.steps.length === 1 && b._sbx.rec.steps[0].id === 'input_boolean.garage_auto_close' ? b._sbx.eng.get('input_boolean.garage_auto_close').state : null)), 10000).catch(() => null);
  check('0.39.0 ... and can be brought back', back === 'on', back);
  // intended
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  await press(page, /Frost guard/, 'sbx-ex-meant');
  const aside = await until(() => el(page, (b) => { const f = b._$.drawer.querySelector('.sbex [data-key="ex-meant"]'); return f && !b._$.drawer.querySelector('.sbex .sbxf:not(.fbfold .sbxf)') ? f.querySelector('summary').textContent : null; }), 8000).catch(() => null);
  check('0.39.0 said to be intended, it is no longer worth a look, and is kept for every board until the automation changes', /1 marked as intended/.test(aside || '') && !!fake.aside['nostart|automation.fb_never'] && fake.aside['nostart|automation.fb_never'].level === 'meant' && /^No trouble found\.$/.test((await txt(page, '.sbex .sbxclean'))[0] || ''), [aside, fake.aside]);
  await D(page, (b) => { b._$.drawer.querySelector('.sbex [data-key="ex-meant"]').open = true; b._$.drawer.querySelector('.sbex [data-key="ex-meant"] [data-act="sbx-ex-back"]').click(); });
  const again = await until(() => el(page, (b) => (b._$.drawer.querySelector('.sbex .sbxf') && !b._$.drawer.querySelector('.sbex [data-key="ex-meant"]')) || null), 8000).catch(() => null);
  check('0.39.0 ... and that can be taken back', again === true && !fake.aside['nostart|automation.fb_never'], fake.aside);
  // still there in a sandbox opened again; not once a config has changed
  await D(page, (b) => b._closeDrawer());
  await openEx(page);
  const still = (await txt(page, '.sbex .sbxhead'))[0];
  check('0.39.0 the sandbox closed and opened again, what was found is still there', /^8 of 9 pieces have a way to run/.test(still || ''), still);
  await D(page, (b) => b._closeDrawer());
  await D(page, (b) => b._configChanged());
  await page.waitForTimeout(1500);
  await openEx(page);
  check('0.39.0 ... but not once a config has changed: it is about the function as it was', (await fbq(page, '.drawer .sbex .sbxhead').count()) === 0 && (await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').count()) === 1);
  check('0.39.0 Explore, shown: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0b11 Explore beside saved checks: what none of them runs comes first, and only that is ticked to be kept', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  // one there already: motion comes and goes, the light on and off again
  const st = (state) => ({ state, attributes: {} });
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); }, [lid, { id: 'hall', name: 'Someone in the hall', at: Date.parse('2026-01-12T17:00:00Z'), items: [], answers: [], start: { 'sun.sun': st('above_horizon'), [MOTION]: st('off'), [LAMP]: st('off'), [GUEST]: st('off'), [TEMP]: st('20') },
    steps: [{ op: 'set', id: MOTION, state: 'on' }, { op: 'set', id: MOTION, state: 'off' }, { op: 'advance', ms: 600000 }], expect: [{ k: 'state', id: LAMP, state: 'off' }] }]);
  await explore(page);
  const seen1 = () => D(page, (b) => { const s = b._$.drawer.querySelector('.sbex [data-key="scs"]'), f = s && s.querySelector('[data-key="ex-had"]'), T1 = (x) => x.textContent.replace(/\s+/g, ' ').trim();
    return s && f ? { lines: [...s.children].filter((x) => x.matches('.fbrow')).map((r) => [...r.querySelectorAll('.sbxol')].map(T1).filter((t) => /^No saved check runs/.test(t)).join()), had: T1(f.querySelector('summary')), open: f.open, rest: [...f.querySelectorAll('.fbrow')].map(T1), keep: T1(s.querySelector('.sbxsh [data-act="sbx-ex-keep"]')), n: b._sbx.ex.res.scenarios.length } : null; });
  const s1 = await until(seen1, 15000).catch(() => null) || { lines: [], rest: [] };
  check('0.39.0b11 the scenarios that run what no saved check runs are first, each saying which', s1.lines.length >= 2 && s1.lines.every((l) => /^No saved check runs \S/.test(l)) && s1.lines.some((l) => /Guest welcome/.test(l)) && !s1.lines.some((l) => /Hall light (on with|off after) motion/.test(l)), s1);
  check('0.39.0b11 ... the others are under a fold, and can be kept from there', s1.rest.length === s1.n - s1.lines.length && s1.rest.length >= 1 && !s1.open && /run only what your saved checks run already|runs only what your saved checks run already/.test(s1.had) && s1.rest.every((t) => /Keep as a check/.test(t)), s1);
  await fbq(page, '.drawer .sbex [data-key="scs"] .sbxsh [data-act="sbx-ex-keep"]').click();
  const dlg = await until(() => el(page, (b) => { const d = b._$.modal.querySelector('.exkdlg'); return d ? { on: [...d.querySelectorAll('input[name="exkeep"]')].map((x) => x.checked), go: d.querySelector('[data-act="sbx-ex-keep-go"]').textContent } : null; }), 8000).catch(() => null) || { on: [] };
  check('0.39.0b11 ... kept together, all are offered and those that add something are ticked', s1.keep === (s1.lines.length === 1 ? 'Keep the new one as a check' : `Keep the ${s1.lines.length} new ones as checks`) && dlg.on.length === s1.n && dlg.on.filter(Boolean).length === s1.lines.length && dlg.on.slice(0, s1.lines.length).every(Boolean) && dlg.go === `Keep ${s1.lines.length} checks`, { dlg, s1 });
  await fbq(page, '.modal [data-act="sbx-ex-keep-go"]').click();
  await until(() => el(page, (b, [l, m]) => (b._checksOf(l).length === m ? true : null), [lid, 1 + s1.lines.length]), 15000).catch(() => null);
  // (once the new checks have run too, and the list is drawn again: they run all of it now)
  await until(() => el(page, (b, l) => { const r = b._checksRun(l); if (!r || r.size < 2) return null; b._sbxExPane(); return true; }, lid), 15000).catch(() => null);
  const s2 = await seen1().catch(() => null), kept = await txt(page, '.sbex [data-key="scs"] > .fbrow');
  check('0.39.0b11 ... kept, each stays where it is and says Kept', kept.length === s1.lines.length && kept.every((t) => /Kept/.test(t)), { kept, s2 });
  check('0.39.0b11 Explore beside checks: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0 Shake it: every combination of what the function reads that changed in the past week, in more than one order', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page } = await ready(browser, fake);
  // (0.39.0b12) nothing changed in the week: the states its configs name are mixed all the same, and are said to be only named
  await openEx(page);
  await shakeIt(page);
  await found(page, 'shake');
  const rare = await D(page, (b) => { const x = b._sbx.ex, li = [...b._$.drawer.querySelectorAll('.sbex [data-key="shake"] .sbxshv li')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()); return { li, seqs: x.shake.cover ? x.shake.cover.seqs : 0, singles: x.ex.singles, look: b._$.drawer.querySelectorAll('.sbex .sbxf.k-never').length, yet: (b._$.drawer.querySelector('.sbex .sbxyet') || {}).textContent || '', first: (b._$.drawer.querySelector('.sbex .sbxsec') || { dataset: {} }).dataset.key }; });
  check('0.39.0b12 Shake it runs by itself, with no search first, and what never changed in the week is shaken through the states the configs name', rare.seqs > 10 && !rare.singles && rare.li.some((t) => /^Guest mode: off · on \(on: not seen, but named by what runs here\)$/.test(t)), rare);
  check('0.39.0b12 ... what it didn\'t get to run is not called stuck: nothing looked for a way', rare.look === 0 && /Frost guard/.test(rare.yet) && rare.first === 'shake', rare);
  // a week in which motion, guest mode and the door changed, and the lamp (which the function only changes) too
  const now = Date.now() / 1000, rows = (...ss) => ss.map((s, i) => ({ s, lu: now - 6 * 86400 + i * 3600, a: {} }));
  fake.history = { [MOTION]: rows('off', 'on', 'off', 'on', 'off'), [GUEST]: rows('off', 'on', 'off'), [DOOR]: rows('closed', 'open', 'closed', 'unavailable', 'closed'), [LAMP]: rows('off', 'on', 'off') };
  await D(page, (b) => b._closeDrawer());
  await openEx(page);
  await D(page, (b) => { b._sbx.ex = null; b._sbxFound = null; b._sbxExPane(); });
  await shakeIt(page);
  await found(page, 'shake');
  const sh = await D(page, (b) => { const s = b._sbx.ex.shake, r = b._sbx.ex.res; return { vars: s.vars.map((v) => v.id + ':' + v.vals.join('/')), total: s.cover.total, whole: s.cover.whole, orders: s.cover.orders, played: s.cover.seqs, sum: r.outcomes.reduce((a, o) => a + o.n, 0), ways: r.outcomes.length, sets: [...new Set(r.outcomes.flatMap((o) => r.all.get(o.key).steps.filter((e) => e.op === 'set').map((e) => e.id)))].sort() }; });
  const text = (await txt(page, '.sbex [data-key="shake"]'))[0];
  check('0.39.0 what the function reads is shaken, what changed most first and what is only named after it: never what it only changes, never a state like unavailable, never a timer', sh.vars.join(' ') === `${MOTION}:off/on ${DOOR}:closed/open ${GUEST}:off/on input_boolean.garage_auto_close:off/on ${TEMP}:20/11/10/4/5` && !sh.sets.includes(LAMP) && !sh.sets.some((k) => /^timer/.test(k)), sh);
  check('0.39.0 few enough, every combination is played, in more than one order', sh.total === 80 && sh.whole && sh.orders >= 2, sh);
  // (0.39.0b11, U13) how many sequences over how many inputs; what they were, with their values, under a fold; and no more than was played
  const lead = await D(page, (b) => b._$.drawer.querySelector('.sbex [data-key="shake"] > p').textContent.trim()), folded = await D(page, (b) => { const d = b._$.drawer.querySelector('.sbex [data-key="shake"] details'); const was = d.open; d.open = true; return { was, text: d.textContent.replace(/\s+/g, ' ').trim() }; });
  check('0.39.0b11 it says how many sequences it tried, across how many inputs', lead === `${sh.played} sequences tried across 5 inputs.`, lead);
  check('0.39.0b11 ... and under a fold each input with the states it was put in, that it was every combination, and the most ways one was gone through', !folded.was && /^What was tried/.test(folded.text) && /Hall motion: \w+ · \w+/.test(folded.text) && /Garage Door: closed · open/.test(folded.text) && folded.text.includes('All 80 combinations of these were tried, counting how things are now.') && folded.text.includes(`up to ${sh.orders} orders or waits between them were tried`), folded);
  check('0.39.0 how they ended is gathered: every scenario is in one of the ways', sh.sum === sh.played && sh.ways >= 3 && new RegExp(`They ended ${sh.ways} ways, the most common first:`).test(text), [sh.sum, sh.played, sh.ways]);
  const ord = await rowOf(page, /But:/);
  check('0.39.0 the same things set ending two ways is said, with both: auto-close on before the door opens closes it, on a quarter of an hour later it doesn\'t', /The order, or the time between, decided how \d+ combinations? ended/.test(text) && !!ord && /^Set Garage auto-close to on → Set Garage Door to open\s?Close garage & Garage: closed, stop timer run\.Garage Door ends closed\.But: Set Garage Door to open → Clock \+15:00 → Set Garage auto-close to onClose garage & Garage: closed, stop timer don't run\.Garage Door ends open\./.test(ord.text) && ord.acts.join() === 'sbx-ex-show:Show one,sbx-ex-show:Show the other', ord);
  await press(page, /But:/, 'sbx-ex-show');
  await until(() => el(page, (b) => (b._sbx.tab === 'tl' && !b._sbx.busy && b._sbx.rec.steps.length >= 2) || null), 15000);
  check('0.39.0 ... and either can be played', (await D(page, (b) => b._sbx.rec.steps.filter((s) => s.op === 'set').length)) >= 2);
  check('0.39.0 what a shake reaches counts for the pieces like any other scenario', (await D(page, (b) => b._sbx.ex.res.pieces.filter((p) => p.level === 2).length)) >= 4);
  check('0.39.0 Shake: no errors', page.logs.length === 0, page.logs);
  done();
});

// A function that does much on any day: every scenario read alike, all of it listed each time, and a shake's two endings both said
// "Set the counter to 9", with nothing of when
test('0.39.0 Explore on a function that runs every day: the day is told once, and each scenario, and each half of a shake, by what is its own', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page } = await imported(browser), at = (t) => [{ trigger: 'time', at: t }];
  const daily = (id, alias, c) => ({ id, alias, mode: 'single', triggers: at('08:00:00'), conditions: [{ condition: 'numeric_state', entity_id: c, above: 0 }], actions: [{ action: 'counter.decrement', target: { entity_id: c } }] });
  await loadFunction(fake, { automation: [daily('d1', 'Count filter down', 'counter.filter'), daily('d2', 'Count plant down', 'counter.plant'),
    { id: 'n1', alias: 'Filter is due', mode: 'single', triggers: [{ trigger: 'numeric_state', entity_id: 'counter.filter', below: 1 }], conditions: [], actions: [{ action: 'persistent_notification.create', data: { message: 'due' } }] }],
  script: { r1: { alias: 'Filter cleaned', mode: 'single', sequence: [{ action: 'counter.reset', target: { entity_id: 'counter.filter' } }] } } }, 'Reminders');
  const cnt = (id, s, n, initial) => fake.setState(id, s, { friendly_name: n, initial, step: 1, minimum: 0, editable: true });
  await cnt('counter.filter', '65', 'Filter counter', 90); await cnt('counter.plant', '8', 'Plant counter', 10);
  const now = Date.now() / 1000;
  fake.history = { 'counter.plant': ['9', '8'].map((s, i) => ({ s, lu: now - 6 * 86400 + i * 3600, a: {} })) };
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => [...b._$.side.querySelectorAll('*')].some((x) => /Reminders/.test(x.textContent)) || null), 8000).catch(() => null);
  await openFn(page, /Reminders/);
  await explore(page);
  const cards = await D(page, (b) => [...b._$.drawer.querySelectorAll('.sbex [data-key="scs"] > .fbrow')].map((r) => ({ t: r.querySelector('.fbrt').textContent.trim(), li: [...r.querySelectorAll('.fbrs > .sbxdid li')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), says: [...r.querySelectorAll('.fbrs > .sbxol')].map((x) => x.textContent) })));
  const day = cards[0] || { li: [] }, clean = cards.find((c) => /^Run Filter cleaned/.test(c.t)), due = cards.find((c) => /^Set Filter counter/.test(c.t));
  check('0.39.0 what goes on with nothing done comes first: when, which piece, and what it changes', day.t === 'A day with nothing done' && day.li.length === 2 && day.li.some((t) => /^(08:00|8:00 AM).* ?Count filter down\s?Filter counter 65 → 64$/.test(t)) && day.says.length === 0, cards);
  check('0.39.0 ... and each other scenario says only what goes differently from it', !!clean && clean.li.length === 0 && clean.says.join('|') === 'Filter counter ends at 89 instead of 64.' && !!due && due.says[0] === 'Filter is due also runs.' && !due.says.some((t) => /Plant/.test(t)), cards);
  await shakeIt(page);
  await found(page, 'shake');
  const two = await rowOf(page, /Set Plant counter to 9 at .*But:/);
  check('0.39.0 two endings of one thing set say when it was set, and what ran before it in the one and after it in the other', !!two && /^Set Plant counter to 9 at \S+( [AP]M)?( the next day)?, (before Count plant down runs|after Count plant down has run)Plant counter ends at [89]\.But: Set Plant counter to 9 at \S+( [AP]M)?( the next day)?, (before Count plant down runs|after Count plant down has run)Plant counter ends at [89]\./.test(two.text) && /before Count/.test(two.text) && /after Count/.test(two.text) && !/Filter/.test(two.text), two);
  check('0.39.0 Explore on a function that runs every day: no errors', page.logs.length === 0, page.logs);
  done();
});

// an outside audit (D02): a lamp that motion turned on at once, and seven o'clock off, was said to go as a day with nothing done does
test('0.39.0b14 Shake it: what ends alike is told by its example, with for how long, and how far the others lie from it', async ({ browser, fake }) => {
  test.setTimeout(240000);
  // (the lamp's hour is ten hours from now by the home's clock, whenever the test runs: a day tried from inside that hour ends before the
  // lamp is put out, and on a day with nothing done it is then on for less than the hour. Written as six and seven o'clock, this failed
  // on GitHub in the one hour of the day that is six to seven in the home's zone)
  const H = Number(new Intl.DateTimeFormat('en-GB', { timeZone: fake.config.time_zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date())), hour = (n) => String((H + n) % 24).padStart(2, '0') + ':00:00', AHEAD = 10;
  const { page } = await imported(browser), P = 'binary_sensor.porch_motion', V = 'light.porch', O = 'binary_sensor.porch_door', at = (t) => ({ trigger: 'time', at: t });
  await fake.setState(P, 'off', { friendly_name: 'Porch motion', device_class: 'motion' }); await fake.setState(V, 'off', { friendly_name: 'Porch lamp' }); await fake.setState(O, 'off', { friendly_name: 'Porch door', device_class: 'door' });
  await loadFunction(fake, { automation: [{ id: 'm1', alias: 'Motion or dawn', mode: 'single', triggers: [{ trigger: 'state', entity_id: P, to: 'on' }, at(hour(AHEAD))], conditions: [{ condition: 'state', entity_id: V, state: 'off' }], actions: [{ action: 'light.turn_on', target: { entity_id: V } }] },
    { id: 's1', alias: 'Stop an hour on', mode: 'single', triggers: [at(hour(AHEAD + 1))], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: V } }] },
    { id: 'o1', alias: 'Door left open', mode: 'single', triggers: [{ trigger: 'state', entity_id: O, to: 'on', for: '00:15:00' }], conditions: [], actions: [{ action: 'persistent_notification.create', data: { message: 'open' } }] }] }, 'Porch');
  const now = Date.now() / 1000;
  fake.history = Object.fromEntries([P, O].map((k) => [k, ['off', 'on', 'off'].map((s, i) => ({ s, lu: now - 6 * 86400 + i * 3600, a: {} }))]));
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => [...b._$.side.querySelectorAll('*')].some((x) => /Porch/.test(x.textContent)) || null), 8000).catch(() => null);
  await openFn(page, /Porch/);
  await openEx(page); await shakeIt(page); await found(page, 'shake');
  const s = await D(page, (b) => { const r = b._sbx.ex.res; return { rows: [...b._$.drawer.querySelectorAll('.sbex [data-key="shake"] .sbxout')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), eg: r.outcomes.map((o) => { const x = r.all.get(o.key), h = x.held['light.porch']; return [o.n, x.ms, h ? h.in.on.ms : 0, x.idle ? x.idle.held['light.porch'].in.on.ms : null, o.wide && [o.wide.lo, o.wide.hi, o.wide.n]]; }) }; });
  const off = s.rows.find((x) => /Porch lamp is on for/.test(x)) || '';
  check('0.39.0b14 (D02) for how long the lamp is on, and from when, of the example behind Show; never "as a day with nothing done"', /Porch lamp is on for .+ instead of (1 h|1:00:00|60 min).*, from .+ instead of .+\./.test(off) && !s.rows.some((x) => /Goes as a day/.test(x) && /Porch motion to on/.test(x)), s);
  check('0.39.0b14 (D02) ... and that the time varies among them, where it does', s.eg.every((e, i) => !!e[4] === /the time varies/.test(s.rows[i])) && s.rows.some((x) => /the time varies(:| in them:) Porch lamp is on for .+ to .+\./.test(x) && /Show the (longest|shortest)/.test(x)), s);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(500); await D(page, (b) => { const y = b._$.drawer.querySelector('.sbxended'); if (y) y.scrollIntoView({ block: 'start' }); }); await page.screenshot({ path: `/tmp/d02-${w}.png` }); }
  check('0.39.0b14 (D02) ... no errors', page.logs.length === 0, page.logs);
  done();
});

// an outside audit (E03, E04): a lamp put on by hand was said to be on for no time, and Show played nine hours less than it told of
test('0.39.0b15 Shake it: a lamp put on by hand is on for as long as it was, and Show plays all of the time it tells of', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page } = await imported(browser), P = 'binary_sensor.porch_motion', V = 'light.porch', O = 'binary_sensor.porch_door', at = (t) => ({ trigger: 'time', at: t });
  await fake.setState(P, 'off', { friendly_name: 'Porch motion', device_class: 'motion' }); await fake.setState(V, 'off', { friendly_name: 'Porch lamp' }); await fake.setState(O, 'off', { friendly_name: 'Porch door', device_class: 'door' });
  await loadFunction(fake, { automation: [{ id: 'm1', alias: 'Motion or dawn', mode: 'single', triggers: [{ trigger: 'state', entity_id: P, to: 'on' }, at('06:00:00')], conditions: [{ condition: 'state', entity_id: V, state: 'off' }], actions: [{ action: 'light.turn_on', target: { entity_id: V } }] }] }, 'Porch');
  const now = Date.now() / 1000;
  fake.history = Object.fromEntries([P, O].map((k) => [k, ['off', 'on', 'off'].map((s, i) => ({ s, lu: now - 6 * 86400 + i * 3600, a: {} }))]));
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => [...b._$.side.querySelectorAll('*')].some((x) => /Porch/.test(x.textContent)) || null), 8000).catch(() => null);
  await openFn(page, /Porch/);
  await openEx(page); await shakeIt(page); await found(page, 'shake');
  const s = await D(page, (b) => { const r = b._sbx.ex.res; return { rows: [...b._$.drawer.querySelectorAll('.sbex [data-key="shake"] .sbxout')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), eg: r.outcomes.map((o) => { const x = r.all.get(o.key), h = x.held['light.porch']; return { key: o.key, ms: x.ms, on: h && h.in.on ? h.in.on.ms : 0, own: !!(h && h.own), hand: x.steps.some((y) => y.op === 'set' && y.id === 'light.porch' && y.state === 'on') }; }) }; });
  const byHand = s.eg.findIndex((e) => e.hand && !e.own), far = s.eg.find((e) => e.on > 20 * 3600e3);
  check('0.39.0b15 (E03) one put on by hand, so that nothing had to run, is told with the time it was on', byHand >= 0 && s.eg[byHand].on > 0 && /Porch lamp is on for \d.* instead of /.test(s.rows[byHand]) && !s.rows.some((x) => /is on for (0 s|0:00)/.test(x)), s);
  const show = async (key) => { await D(page, (b, k) => b._sbxExShow(k), key); return until(() => D(page, (b) => { const g = b._sbx; return !g.busy && g.rec.steps.length ? g.eng.now - g.ex.at : null; }), 8000); };
  const played = far ? await show(far.key) : null;
  check('0.39.0b15 (E04) Show plays for as long as the row tells of', !!far && Math.abs(played - far.ms) < 1000, [played, far]);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(500); await page.screenshot({ path: `/tmp/e04-${w}.png` }); }
  check('0.39.0b15 (E03) ... no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b9 on a phone Explore, opened from a function's Checks, ended behind the wrong side: "Do", with the answer of no height
// (Astra's review of b8: A22). What a person can see is asked here, not what the board holds
test('0.39.0 Explore on a phone, opened from Checks: its answer is in sight, and going back to Do meanwhile is left alone', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  await page.setViewportSize({ width: 412, height: 880 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await el(page, (b) => b._openChecks());
  await fbq(page, '.drawer [data-act="chk-explore"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx && b._sbx.ex ? true : null)), 20000).catch(() => null);
  const t0 = await el(page, (b) => { const on = (q) => [...b._$.drawer.querySelectorAll(q)].filter((x) => x.getAttribute('aria-selected') === 'true').map((x) => x.dataset.v || x.dataset.tab).join(); return { view: on('.sbviews [role="tab"]'), tab: on('.sbtabs [role="tab"]'), focus: b.shadowRoot.activeElement ? b.shadowRoot.activeElement.dataset.tab || '' : '' }; });
  check('0.39.0b9 it opens on See and on Explore together, the focus on its tab', t0.view === 'see' && t0.tab === 'ex' && t0.focus === 'ex', t0);
  await found(page);
  const s1 = { head: await seen(page, '.drawer .sbex .sbxhead'), look: await seen(page, '.drawer .sbex .sbxf', /Frost guard/), said: await el(page, (b) => (b._$.drawer.querySelector('.sbex .sbxhead') || { getAttribute: () => '' }).getAttribute('role')) };
  check('0.39.0b9 ... and with no tap in between what it found is on the screen, and is announced', s1.head === '' && s1.said === 'status', s1);
  await foundAll(page);
  await el(page, (b) => { const r = [...b._$.drawer.querySelectorAll('.sbex .sbxf')].find((x) => /Frost guard/.test(x.textContent)); r.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(200);
  check('0.39.0b9 ... with a Show that can be pressed', (await seen(page, '.drawer .sbex .sbxf [data-act="sbx-ex-show"]')) === '', await seen(page, '.drawer .sbex .sbxf [data-act="sbx-ex-show"]'));
  // begun again, and gone back to Do while it looks: it stays there, and a message says it is over and leads to it
  await el(page, (b) => { b._sbx.ex = null; b._sbxFound = null; b._$.toast.hidden = true; b._sbxExplore(); });
  await fbq(page, '.drawer .sbviews [data-v="do"]').click();
  await found(page);
  const s2 = await until(() => el(page, (b) => (!b._$.toast.hidden && /pieces have a way to run/.test(b._$.toast.textContent) ? { view: b._sbx.view, focus: b.shadowRoot.activeElement ? b.shadowRoot.activeElement.dataset.v || '' : '', says: b._$.toast.textContent } : null)), 8000).catch(() => null);
  check('0.39.0b9 gone back to Do while it looked: left there, the focus where it was, and the end is said', !!s2 && s2.view === 'do' && s2.focus === 'do', s2);
  if (s2) await el(page, (b) => [...b.shadowRoot.querySelectorAll('.toast button')].find((x) => /See it/.test(x.textContent)).click());
  await page.waitForTimeout(200);
  check('0.39.0b9 ... with one press to it', (await seen(page, '.drawer .sbex .sbxhead')) === '', await seen(page, '.drawer .sbex .sbxhead'));
  // a rule made since: not looked for, and said
  await el(page, (b, [l, m]) => fbRules(b, l, [{ k: 'atmost', id: 'light.fb_hall', is: 'on', secs: 77 }]), [lid]);
  const s3 = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.sbex .sbxsince'); return x ? x.textContent.replace(/\s+/g, ' ') : null; }), 5000).catch(() => null);
  check('0.39.0b9 a rule made since is said to be not looked for, with a way to look again', /^1 rule was added or changed since, so no way to break it was looked for\. ?Start over$/.test(s3 || ''), s3);
  // wide: both sides, as ever; and from wide to narrow with it open it is still in sight
  await page.setViewportSize({ width: 1440, height: 900 });
  await until(() => el(page, (b) => !b._compact || null), 5000);
  const wide = { do: await seen(page, '.drawer .sbctl'), see: await seen(page, '.drawer .sbex .sbxhead') };
  await page.setViewportSize({ width: 412, height: 880 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await page.waitForTimeout(300);
  check('0.39.0b9 on a wide screen both sides show, and narrow again it is still in sight', wide.do === '' && wide.see === '' && (await seen(page, '.drawer .sbex .sbxhead')) === '', wide);
  check('0.39.0b9 Explore on a phone: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b12: on a function full of templates, over a phone's connection, Explore played a scenario in five seconds and none of its rounds had an
// end. Each template was a call of its own, made when the one before it was answered
test('0.39.0b13 Explore says which limit stood in the way of what it found no way to start', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake), LIM = 'sensor.fb_lim', WARM = 'sensor.fb_warm', cross = (id, value) => [{ trigger: 'temperature.crossed_threshold', target: { entity_id: id }, options: { threshold: { type: 'above', value } } }];
  await fake.setState(WARM, '70', { friendly_name: 'Den temperature', device_class: 'temperature', unit_of_measurement: '°F' });
  await fake.setState(LIM, 'unknown', { friendly_name: 'Highest', device_class: 'temperature', unit_of_measurement: '°C' });
  const mk = (id, alias, triggers) => addPiece(page, fake, 'automation.fb_' + id, { alias, description: '', mode: 'single', conditions: [], triggers, actions: lamp('turn_on') }, [lid]);
  await mk('nan', 'Too warm', cross(WARM, { entity: LIM }));
  await mk('gone', 'Far too warm', cross(WARM, { entity: 'sensor.fb_nobody' }));
  await mk('full', 'Too bright', [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: LAMP }, options: { threshold: { type: 'above', value: { number: 100 } } } }]);
  await fake.setState(LAMP, 'on', { friendly_name: 'Hall light', brightness: 40 });
  await D(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => D(page, (b) => (b._model && ['nan', 'gone', 'full'].every((x) => b._model.nodes.has('automation.fb_' + x))) || null), 8000);
  await explore(page);
  await foundAll(page);
  const lims = await txt(page, '.sbex .sbxlim');
  check('0.39.0b13 a limit that is another entity: no number now, or not there, by name', lims.some((x) => x === 'A limit it goes by has no number now: Highest.') && lims.some((x) => /^A limit it goes by isn't there: .*fb.nobody\.$/i.test(x)), lims);
  check('0.39.0b13 ... and what was tried against one that is a number, as the entity has it', lims.some((x) => /^Hall light.*was tried at .*: it starts above 100 %\.$/.test(x)), lims);
  if (process.env.FB_SHOT) for (const w of [360, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await D(page, (b) => { b._$.drawer.querySelectorAll('details').forEach((x) => { x.open = true; }); const y = b._$.drawer.querySelector('.sbxlim'); if (y) y.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/ex${w}.png` }); }
  done();
});

test('0.39.0b12 Explore over a slow connection: scenarios asked for together, and an end to it whatever they take', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  let calls = 0, plays = 0;
  const ws = fake.ws.bind(fake);
  const far = (ms) => { fake.ws = async (m) => { if (m.type === 'functions_board/bench') { calls++; plays += m.plays.length; await new Promise((r) => setTimeout(r, ms)); } return ws(m); }; };
  far(120);
  for (let i = 0; i < 6; i++) await addPiece(page, fake, 'automation.fb_t' + i, { alias: 'Warm ' + i, description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: TEMP }], variables: { limit: i, hot: `{{ limit }}` }, conditions: [`{{ states('${TEMP}') | float(0) > ${20 + i} }}`], actions: lamp('turn_on') }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_t5')) || null), 8000);
  const t0 = Date.now();
  await explore(page);
  const ms = Date.now() - t0, r = await D(page, (b) => { const x = b._sbx.ex.res; return { tried: x.tried, singles: x.singles, warm: x.pieces.filter((p) => /fb_t\d/.test(p.id)).map((p) => p.level), asked: b._bench.asked }; });
  check('0.39.0b12 every automation with a template in its condition has a way found, over a connection of 120 ms', r.warm.length === 6 && r.warm.every((l) => l === 2) && r.singles.all, r);
  check('0.39.0b16 ... what is asked at one time goes together', plays >= r.tried && calls < plays / 4, { calls, plays, tried: r.tried });
  // (how many it gets through in its time is the machine's to say)
  check('0.39.0b12 ... it ends by itself, having played far more than there are things to do', ms < 45000 && r.tried > 60, { ms, tried: r.tried });
  // answers that take for ever: it ends all the same, says how far it came, calls nothing stuck, and goes on from there
  await D(page, (b) => { b._sbx.ex = null; b._sbxFound = null; b._sbxExPane(); });
  far(6000);
  const t1 = Date.now();
  await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
  const bar = await until(() => el(page, (b) => { const p = b._$.drawer.querySelector('.sbex progress'); return p && p.max > 5 && b._$.drawer.querySelector('.sbex [data-act="sbx-ex-stop"]') ? { max: p.max } : null; }), 15000).catch(() => null);
  await found(page);
  const slow = Date.now() - t1, x = await D(page, (b) => ({ s: b._sbx.ex.res.singles, head: b._$.drawer.querySelector('.sbex .sbxhead').textContent, never: b._$.drawer.querySelectorAll('.sbex .sbxf.k-never').length, yet: (b._$.drawer.querySelector('.sbex .sbxyet') || {}).textContent || '' }));
  check('0.39.0b12 answers that take six seconds each: it ends in its time all the same, saying how far it came', !!bar && slow < 60000 && /1\d of 15 pieces have a way to run\.|things that can happen here were tried\. Look further goes on from there\./.test(x.head), { slow, bar, x });
  check('0.39.0b12 ... and what it had no time to look for isn\'t called stuck', x.never === 0 && /Not looked for enough yet to say/.test(x.yet), x);
  fake.ws = ws;
  await fbq(page, '.drawer .sbex [data-act="sbx-ex-more"]').click();
  await until(() => el(page, (b) => (b._sbx.ex && b._sbx.ex.running) || null), 5000).catch(() => null);
  await found(page);
  const on2 = await D(page, (b) => { const q = b._sbx.ex.res; return { s: q.singles, warm: q.pieces.filter((p) => /fb_t\d/.test(p.id)).map((p) => p.level) }; });
  check('0.39.0b12 Look further goes on from where it was, and gets there', on2.s.all && on2.warm.every((l) => l === 2), on2);
  check('0.39.0b12 Explore over a slow connection: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0b16 Evidence of an unknown decision stays inspectable in Explore', async ({ browser, fake }) => {
  test.setTimeout(120000);
  const { page } = await imported(browser), lid = await openFn(page, /garage/i);
  fake.services.lamps = { mood: {} };  // (an action of its maker's: what it makes of the lamp, nobody here can know)
  await fake.setState(MOTION, 'off', { friendly_name: 'Hall motion', device_class: 'motion' });
  await fake.setState(LAMP, 'on', { friendly_name: 'Hall light', supported_color_modes: ['hs'], color_mode: 'hs', brightness: 20, hs_color: [10, 10] });
  await fake.setState(GUEST, 'off', { friendly_name: 'Pump', editable: true });
  await addPiece(page, fake, 'automation.fb_on', { alias: 'Pump after motion', description: '', mode: 'single', triggers: on('on'), conditions: [],
    actions: [{ action: 'lamps.mood', target: { entity_id: LAMP }, data: { mood: 'relax' } }, { condition: 'numeric_state', entity_id: LAMP, attribute: 'brightness', below: 50 }, { action: 'input_boolean.turn_on', target: { entity_id: GUEST } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => b._model.nodes.has('automation.fb_on') || null), 8000);
  await explore(page);
  const why = (await txt(page, '.sbex .k-gap')).join(), said = (await txt(page, '.sbex .sbxsc')).join();
  check('0.39.0b16 Evidence leaves the uncertain pump for inspection only', /Hall light.*brightness.*Show/.test(why) && !/Keep/.test(why) && !/Pump goes/.test(said), [why, said]);
  // Corrupt only the second normalized example at the save boundary. Nothing in the batch may be committed.
  const refused = await el(page, async (b) => {
    const g = b._sbx, list = g.ex.res.scenarios.slice(0, 2).map((s) => ({ s, c: b._sbxExCheck(s, () => {}) }));
    if (list.length !== 2 || list.some((y) => !y.c)) return null;
    list[1].c.expect = [{ k: 'state', id: 'light.fb_hall', state: 'impossible' }];
    const answer = await b._sbxExKeepSave(g, list);
    return { ok: answer.ok, why: answer.said, asks: !!answer.known, kept: b._checksOf(g.label).length };
  });
  check('0.39.0b16 Evidence requires the whole selection to replay before saving', !!refused && !refused.ok && !refused.kept && !refused.asks && /Nothing saved/.test(refused.why), refused);
  done();
});

// (0.39.0b16, an outside audit, 3 and 5) what is kept is heard as Checks hears it, the function's rules too, before it is written; and a rule no
// scenario could be held to isn't said to be one nothing was found to break
test('0.39.0b16 Keep asks what Checks will say: a rule that can\'t be told stops it, one that is broken is shown first', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page, lid } = await ready(browser, fake);
  const rules = (l) => el(page, async (b, [k, x]) => { await b._rulesSave(k, x); }, [lid, l]), atmost = (id, secs) => ({ k: 'atmost', id, is: 'on', secs });
  const saved = () => el(page, (b, k) => b._checksOf(k).map((c) => { const r = b._checkResOf(k).get(c.id); return { name: c.name, own: c.expect.length, held: b._judge.held(k, c).expect.length, says: r ? r.says : null }; }), lid);
  const toast = () => el(page, (b) => [...b.shadowRoot.querySelectorAll('.toast')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
  const dlg = () => el(page, (b) => { const m = b._$.modal, d = m.querySelector('.exkdlg'); return d && !m.hidden ? { bad: [...d.querySelectorAll('.exkbad')].map((x) => x.textContent), say: d.querySelector('.dval').textContent, n: d.querySelectorAll('input[name="exkeep"]').length } : null; });
  await rules([atmost('light.gone', 5), atmost(LAMP, 5)]);
  await explore(page);
  const at = { cant: await txt(page, '.sbex .k-cantrule'), held: await txt(page, '.sbex .sbxheld'), broke: (await rowOf(page, /A way to break a rule/)) };
  check('0.39.0b16 a rule about a light that isn\'t there is said not to have been checked, and why; the other\'s way to be broken is found all the same', at.cant.length === 1 && /^Couldn’t check this rule: .*gone.*There is no .*gone.* here/.test(at.cant[0]) && !at.held.length && !!at.broke, at);
  await press(page, /Guest welcome[^.]* run\./, 'sbx-ex-keep');
  const no = await until(async () => { const t = await toast(); return /Couldn.t confirm/.test(t) ? t : null; }, 20000).catch(() => null);
  check('0.39.0b16 a scenario held to a rule that can\'t be told isn\'t kept: what couldn\'t be told is said', /gone/.test(no || '') && (await saved()).length === 0, { no, saved: await saved() });
  await rules([atmost(LAMP, 5)]);
  await press(page, /Guest welcome[^.]* run\./, 'sbx-ex-keep');
  const d1 = await until(dlg, 20000).catch(() => null);
  check('0.39.0b16 one that breaks a rule of the function isn\'t kept at once: which rule, and how, is shown first', !!d1 && d1.n === 1 && d1.bad.length === 1 && /^Breaks a rule of this function\. .*Hall light.*5 s/.test(d1.bad[0]) && /Nothing saved yet/.test(d1.say) && (await saved()).length === 0, { d1, saved: await saved() });
  await fbq(page, '.modal [data-act="sbx-ex-keep-go"]').click();
  const s1 = await until(async () => { const l = await saved(); return l.length === 1 && l[0].says ? l : null; }, 20000).catch(() => null);
  check('0.39.0b16 ... kept all the same, Checks says of it what was shown: it fails', !!s1 && s1[0].says === 'fail' && s1[0].held === s1[0].own + 1, s1);
  // all of them, with a rule none of them breaks; and one changed while they are heard
  await rules([atmost(LAMP, 200000)]);
  const ws = fake.ws.bind(fake);
  let turn = null;
  fake.ws = async (m) => { if (m.type === 'functions_board/bench' && turn) { const f = turn; turn = null; await f(); } return ws(m); };
  const all = async () => { await fbq(page, '.drawer .sbex [data-key="scs"] .sbxsh [data-act="sbx-ex-keep"]').click(); await until(dlg, 5000); };
  await all();
  turn = () => rules([atmost(LAMP, 100000)]);
  await fbq(page, '.modal [data-act="sbx-ex-keep-go"]').click();
  const d2 = await until(async () => { const d = await dlg(); return d && /Nothing saved/.test(d.say) ? d : null; }, 20000).catch(() => null);
  check('0.39.0b16 a rule changed while they are heard: nothing is written', !!d2 && (await saved()).length === 1, { d2, saved: (await saved()).length });
  await fbq(page, '.modal [data-act="sbx-ex-keep-go"]').click();
  const s2 = await until(async () => { const l = await saved(); return l.length > 1 && l.every((c) => c.says) ? l : null; }, 30000).catch(() => null);
  check('0.39.0b16 ... heard again, they are kept, and Checks says that they pass', !!s2 && s2.every((c) => c.says === 'pass'), s2);
  fake.ws = ws;
  check('0.39.0b16 Keep asks what Checks will say: no errors', page.logs.length === 0, page.logs);
  done();
});

// (0.39.0b17, reported from a real home: 112 scenarios, none of which could be told) a script of the function was in the middle of a run as Explore was
// opened, and nobody knew how far it had come. What a function can do doesn't hang on that
test('0.39.0b17 Explore starts with nothing under way: a script running at home as it is opened takes nothing from what is found', async ({ browser, fake }) => {
  test.setTimeout(240000);
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), RAIN = 'script.fb_rain', SAY = 'script.fb_say', SPK = 'media_player.fb_hall', PUMP = 'input_boolean.fb_pump';
  await fake.setState(MOTION, 'off', { friendly_name: 'Hall motion', device_class: 'motion' });
  await fake.setState(SPK, 'playing', { friendly_name: 'Hall speaker' });
  await fake.setState(PUMP, 'off', { friendly_name: 'Pump', editable: true });
  await fake.setState(GUEST, 'off', { friendly_name: 'Alert', editable: true });
  await fake.setState(TEMP, '20', { friendly_name: 'Hall temperature', unit_of_measurement: '°C' });
  await fake.aged(3600, MOTION, SPK, PUMP, GUEST, TEMP);
  const act = (svc, id) => ({ action: svc, target: { entity_id: id } }), mk = (id, cfg) => addPiece(page, fake, id, Object.assign({ description: '' }, cfg), [lid]);
  // (what it was handed as it was started, nobody can tell; it goes on for as long as the rain plays)
  await mk(RAIN, { alias: 'Rain sound', mode: 'restart', sequence: [{ if: [{ condition: 'template', value_template: '{{ keep | default(false) }}' }], then: [act('input_boolean.turn_on', PUMP)] }, { wait_for_trigger: [{ trigger: 'state', entity_id: SPK, from: 'playing', for: '00:00:30' }] }] });
  await mk(SAY, { alias: 'Say it is warm', mode: 'queued', sequence: [{ variables: { was: `{{ is_state('${RAIN}', 'on') }}` } }, { delay: 5 }, { if: '{{ was }}', then: [act('script.turn_on', RAIN)] }] });
  await mk('automation.fb_heat', { alias: 'Hall heating', mode: 'single', triggers: [{ trigger: 'state', entity_id: TEMP }, { trigger: 'time_pattern', minutes: '/5' }], conditions: [],
    actions: [{ variables: { room: `{{ states('${TEMP}') | float(20) }}`, pump: `{{ is_state('${PUMP}', 'on') }}` } }, { choose: [{ conditions: '{{ not pump and room <= 18 }}', sequence: [act('input_boolean.turn_on', PUMP)] }, { conditions: '{{ pump and room >= 21 }}', sequence: [act('input_boolean.turn_off', PUMP)] }] }] });
  await mk('automation.fb_warm', { alias: 'Hall too warm', mode: 'queued', triggers: [{ trigger: 'numeric_state', entity_id: TEMP, above: 25, for: { minutes: 30 } }], conditions: [], actions: [act('input_boolean.turn_on', GUEST), { action: SAY }] });
  const running = () => fake.setState(RAIN, 'on', { friendly_name: 'Rain sound', mode: 'restart', current: 1, last_triggered: new Date(Date.now() - 240000).toISOString() });
  await running();
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, id) => b._model.nodes.has(id) || null, RAIN), 8000);
  await explore(page);
  const got = await D(page, (b) => { const x = b._sbx.ex, r = x.res; return { levels: Object.fromEntries(r.pieces.map((p) => [p.id.replace(/^[a-z]+\.(fb_)?/, ''), p.level])), gaps: r.incomplete.length, key: r.pieces.find((p) => p.id === 'script.fb_say').key, start: x.real['script.fb_rain'].state }; });
  check('0.39.0b17 Explore has a way to run every piece, the one that is running at home among them', Object.keys(got.levels).length === 9 && Object.values(got.levels).every((n) => n === 2) && !got.gaps, got);
  const says = (await txt(page, '.sbex .sbxrested')).join();
  check('0.39.0b17 ... and says what was running, and that it starts without it', /^Rain sound was running\./.test(says) && /starts without that/.test(says), says);
  // a scenario shown is played from where it was found from; what the person had done here comes back with the home as it was
  await D(page, async (b) => { await b._sbxDo((e) => { b._sbxRec({ op: 'set', id: 'sensor.fb_temp', state: '15' }); return e.userSet('sensor.fb_temp', '15'); }); });
  const state = () => D(page, (b) => ({ rain: b._sbx.eng.shown('script.fb_rain').state, doubt: b._sbx.eng.log.some((e) => e.gap === 'midrun'), steps: b._sbx.rec.steps.length }));
  const own = await state();
  await D(page, (b, k) => b._sbxExShow(k), got.key);
  const shown = await state();
  check('0.39.0b17 the sandbox itself begins with what is running, and a scenario of Explore\'s is shown without it', own.rain === 'on' && own.doubt && shown.rain === 'off' && !shown.doubt && shown.steps > 0, { own, shown });
  await el(page, (b) => { [...b.shadowRoot.querySelectorAll('.toast button')].find((x) => /Bring them back/.test(x.textContent)).click(); });
  const back = await until(async () => { const s = await state(); return s.rain === 'on' && s.steps === 1 ? s : null; }, 15000).catch(() => null);
  check('0.39.0b17 ... and brought back, what was done here is again of the home as it was', !!back && back.doubt, back);
  done();
});

test('0.39.2 a button\'s press over MQTT is said in words, with the message itself where it is looked at closely', async ({ browser, fake }) => {
  fake.devices.find((x) => x.name_by_user || x.name).name_by_user = 'Porch switch';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i), OF = 'zigbee2mqtt/porch_paddle', NONE = 'zigbee2mqtt/spare_button', SENT = 'MQTT ' + OF + ': {"action":"down_double"}';
  const dev = await el(page, (b) => { const d = b._devs.find((x) => x.name_by_user || x.name); return { id: d.id, name: d.name_by_user || d.name }; });
  fake.sources['mqtt:' + OF] = { device: dev.id };
  const on = (topic, payload) => ({ trigger: 'mqtt', topic, payload, value_template: '{{ value_json.action }}' });
  const A = { paddle: on(OF, 'down_double'), spare: on(NONE, 'single'), dial: on(OF, 'brightness_move_up') };
  for (const [k, t] of Object.entries(A)) { await addPiece(page, fake, 'automation.fb_' + k, { alias: 'Garage ' + k, mode: 'single', triggers: [t], conditions: [], actions: [{ action: 'script.close_garage' }] }); await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.fb_' + k, labels: [garage] }); }
  await fake.idle(400);
  await until(() => el(page, (b, k) => b._src.has(k) || null, 'mqtt:' + OF), 10000);
  const say = (topic, action) => el(page, (b, s) => { const d = document.createElement('div'); d.innerHTML = b._chkStepText(s); const t = d.querySelector('[title]'); return { text: d.textContent, tip: t && t.title }; }, { op: 'mqtt', topic, payload: JSON.stringify({ action }) });
  const press = await say(OF, 'down_double'), spare = await say(NONE, 'single'), dial = await say(OF, 'brightness_move_up');
  check('0.39.2 a press is the device\'s name and how it was pressed, its message pointed at', press.text === dev.name + ': double tap · down' && press.tip === SENT, press);
  check('0.39.2 a press of no known device goes by its topic', spare.text === NONE + ': single tap', spare);
  check('0.39.2 any other message is shown as it came', dial.text === 'MQTT ' + OF + ': {"action":"brightness_move_up"}' && !dial.tip, dial);
  await explore(page);
  const cards = await txt(page, '.sbex .sbxfs');
  check('0.39.2 Explore\'s scenarios say the press in words', cards.some((x) => x.includes(dev.name + ': double tap · down')) && !cards.some((x) => x.includes('down_double')), cards);
  const pic = async (n) => { if (process.env.FB_PIC) for (const [w, h] of [[1440, 900], [412, 900]]) { await page.setViewportSize({ width: w, height: h }); await fake.idle(300); await page.screenshot({ path: `${process.env.FB_PIC}/press-${n}-${w}.png` }); } };
  await el(page, (b) => { const t = [...b._$.drawer.querySelectorAll('.sbex .sbxfs')].find((x) => /double tap/.test(x.textContent)); if (t) t.scrollIntoView({ block: 'center' }); });
  await pic('explore');
  // done in the sandbox: the timeline has the press, and what was sent in the small print; so has the check made of it
  await el(page, (b) => b._sbxShowTab('tl'));
  await el(page, (b, s) => b._sbxDo((e) => { b._sbxRec(s); return e.userMqtt(s.topic, s.payload); }), { op: 'mqtt', topic: OF, payload: '{"action":"down_double"}' });
  await until(() => el(page, (b) => (!b._sbx.busy && b._sbx.eng.log.some((e) => e.kind === 'mqtt')) || null), 15000);
  const line = await el(page, (b) => b._sbxText(b._sbx.eng.log.find((e) => e.kind === 'mqtt')));
  check('0.39.2 the sandbox\'s timeline says the press, and the message under it', line.main === dev.name + ': double tap · down' && line.sub.startsWith(SENT + ' · '), line);
  await pic('timeline');
  await el(page, (b) => b._checkSaveDlg());
  const step = await until(() => el(page, (b) => { const l = b.shadowRoot.querySelector('.ckdlg .cksteps li'); return l && l.textContent; }), 10000);
  check('0.39.2 a check\'s steps have the message beside the press', String(step).startsWith(dev.name + ': double tap · down') && String(step).includes(SENT), step);
  await pic('check');
  check('0.39.2 a press in words: no errors', page.logs.length === 0, page.logs);
});
