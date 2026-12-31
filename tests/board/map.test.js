// The map of how functions depend on each other: its arrows, what each says makes it, what feels a change. (What makes an
// arrow at all is tests/fnmap.test.js.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece } = require('./common');
const { check, done } = suite('board-map');
const AWAY = 'input_boolean.fb_away', LV = 'automation.fb_leaving', HT = 'automation.fb_heat_down';

async function ready(browser, fake, opts) {
  const { page } = await imported(browser, opts), garage = await openFn(page, /garage/i), morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true });
  await fake.setState('climate.fb_hall', 'heat', { friendly_name: 'Hall heating' });
  await addPiece(page, fake, LV, { alias: 'Leaving', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'closed' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: AWAY } }] }, [garage]);
  await addPiece(page, fake, HT, { alias: 'Heat down', triggers: [{ trigger: 'state', entity_id: AWAY, to: 'on' }], conditions: [], actions: [{ action: 'climate.turn_off', target: { entity_id: 'climate.fb_hall' } }] }, [morning]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  return { page, garage, morning };
}
const open = async (page) => { await el(page, (b) => { if (b._compact) b._listOpen = true; b._renderList(); }); await fbq(page, '.lnav [data-act="fm-open"]').click(); await fbq(page, '.page .fmap .fmscroll, .page .fmap .fmnone').first().waitFor({ timeout: 15000 }); };
// (0.39.0b3) the picture is the page; what is said of it in words is in the drawer
const text = (page, sel) => el(page, (b, s) => [...b._$.page.querySelectorAll(s), ...b._$.drawer.querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), sel);
const list = async (page) => { if (!(await el(page, (b) => b._dw.is('map')))) await fbq(page, '.page .fmbar [data-act="fm-list"]').click(); await fbq(page, '.drawer .fmside').waitFor({ timeout: 8000 }).catch(() => {}); };

test('0.39.0 Map: an arrow where one function goes by what another does, and exactly what makes it', async ({ browser, fake }) => {
  const { page, garage, morning } = await ready(browser, fake), mark = fake.calls.length;
  await open(page);
  const all = await el(page, (b) => ({ fns: [...b._$.page.querySelectorAll('.fmn b')].map((x) => x.textContent), links: [...b._$.page.querySelectorAll('.edges .hit title')].map((x) => x.textContent), cls: [...b._$.page.querySelectorAll('.edges path.e')].map((x) => x.getAttribute('class') + '|' + (x.getAttribute('marker-start') || '')), pc: b._$.board.classList.contains('pc'), path: location.pathname }));
  // (0.39.0b3) the picture is the page, as a function's board is: all of it under one bar, and no words on it until they are asked for
  const fill = await el(page, (b) => { const r = (e) => e.getBoundingClientRect(), pg = r(b._$.page), sc = r(b._$.page.querySelector('.fmscroll')), bar = b._$.page.querySelector('.fmbar'); return { top: Math.round(sc.top - pg.top), bottom: Math.round(pg.bottom - sc.bottom), side: Math.round(pg.width - sc.width), words: b._$.drawer.querySelectorAll('.fmside, .fmlk, .dlead, .fmlone, .fmkey').length, drawer: !b._$.drawer.hidden, bar: [...bar.querySelectorAll('[data-act]')].map((x) => x.dataset.act + (x.dataset.v ? ':' + x.dataset.v : '')).join() }; });
  check('0.39.0 the map is the page: the picture fills it under one bar, and no words are on it until they are asked for', fill.top > 0 && fill.top < 70 && fill.bottom === 0 && fill.side === 0 && fill.words === 0 && !fill.drawer && fill.bar === 'fm-list,fm-zoom:out,fm-zoom:fit,fm-zoom:in', fill);
  await list(page);
  all.lone = (await text(page, '.drawer .fmlone'))[0];
  const dw = await el(page, (b) => ({ title: (b._$.drawer.querySelector('.dtitle') || {}).textContent, lead: !!b._$.drawer.querySelector('.fmlead'), key: (b._$.drawer.querySelector('[data-key="key"]') || {}).textContent || '', on: b._$.page.querySelector('.fmbar [data-act="fm-list"]').getAttribute('aria-pressed'), room: Math.round(b._$.drawer.getBoundingClientRect().left - b._$.page.getBoundingClientRect().right) }));
  check('0.39.0 List opens it all in words in the drawer: every connection, what the arrows mean, and the picture keeps the room beside it', dw.title === 'Every connection' && dw.lead && /What the arrows mean.*triggers something there/.test(dw.key.replace(/\s+/g, ' ')) && dw.on === 'true' && dw.room === 0, dw);
  check('0.39.0 the map draws the functions that depend on each other, with an arrow, and names those on their own', all.links.join() === 'Garage → Morning: triggers something there' && all.fns.length === 2 && /Furnace/.test(all.lone || '') && /\/-\/map$/.test(all.path), all);
  check('0.39.0 ... drawn as a board draws a trigger: its color, its dot and end', all.cls.join() === 'e role-trigger|url(#fbm-dottrig)' && all.pc && await el(page, (b) => !!b._$.page.querySelector('#fbm-trig')), all.cls);
  const li = (await text(page, '.fmside .fmlk li'))[0];
  check('0.39.0 ... said in words beside it: what, who changes it, and what it triggers (0.39.0b8: in the board\'s words)', /^Away ?Changed by Leaving\. It triggers Heat down\.$/.test(li), li);
  // nearer, further, and back to what fits
  const pct = () => el(page, (b) => b._$.page.querySelector('.fmzoom [data-v="fit"]').textContent.trim());
  const z0 = await pct();
  await fbq(page, '.page .fmzoom [data-v="in"]').click(); const z1 = await pct();
  await fbq(page, '.page .fmzoom [data-v="out"]').click(); await fbq(page, '.page .fmzoom [data-v="out"]').click(); const z2 = await pct();
  await fbq(page, '.page .fmzoom [data-v="fit"]').click();
  check('0.39.0 the picture can be brought nearer or further, and back to what fits', z0 === '100%' && z1 === '125%' && z2 === '80%' && await pct() === '100%', [z0, z1, z2]);
  await fbq(page, '.page .fmn').filter({ hasText: 'Morning' }).first().click();
  const fn = { head: await text(page, '.drawer .dtitle'), into: await text(page, '.fmside [data-key="into"]'), out: await text(page, '.fmside [data-key="out"]'), path: await el(page, () => location.pathname), dim: await el(page, (b) => b._$.page.querySelectorAll('.edges path.e.hi').length) };
  check('0.39.0 a function picked: what it goes by, what it does for others, at an address of its own', fn.head[0] === 'Morning' && /Garage → Morning/.test(fn.into[0]) && /Nothing in another function/.test(fn.out[0]) && fn.path.endsWith('/-/map/' + morning) && fn.dim === 1, fn);
  // closed, nothing is picked any more: the picture alone again, at the map's own address
  await fbq(page, '.drawer .dhead [data-act="close"]').click({ timeout: 5000 }).catch(() => {});
  const shut = await until(() => el(page, (b) => (b._$.drawer.hidden && !b._fm.sel && /\/-\/map$/.test(location.pathname) ? { lit: b._$.page.querySelectorAll('.edges path.e.hi').length, pressed: b._$.page.querySelectorAll('.fmn[aria-pressed="true"]').length, wide: Math.round(b._$.stage.getBoundingClientRect().right - b._$.page.getBoundingClientRect().right) } : null)), 5000).catch(() => null);
  check('0.39.0 its drawer closed, nothing is picked any more: the picture alone again, all the page wide', !!shut && shut.lit === 0 && shut.pressed === 0 && shut.wide === 0, shut);
  await el(page, (b, id) => b._fmPick('link', id), garage + '>' + morning);
  check('0.39.0 an arrow picked says which way it goes', /What Garage does triggers something in Morning/.test((await text(page, '.fmside [data-key="link"]'))[0]));
  // (an arrow's drawer closed with Escape: it isn't marked any more either)
  const marked = await el(page, (b) => b._$.page.querySelectorAll('.edges path.esel').length);
  await page.keyboard.press('Escape');
  const let1 = await until(() => el(page, (b) => (b._$.drawer.hidden ? { sel: b._fm.sel, marked: b._$.page.querySelectorAll('.edges path.esel').length } : null)), 5000).catch(() => null);
  await page.waitForTimeout(200);
  const let2 = await el(page, (b) => ({ sel: b._fm.sel, marked: b._$.page.querySelectorAll('.edges path.esel').length }));
  check('0.39.0 ... and with its drawer closed (Escape) the arrow is let go', marked === 1 && !!let1 && let2.sel === null && let2.marked === 0, { marked, let1, let2 });
  await list(page);
  await fbq(page, '.drawer .fment').selectOption(AWAY);
  const ent = { felt: await text(page, '.fmside [data-key="felt"]'), direct: await text(page, '.fmside [data-key="direct"] .fmuse') };
  check('0.39.0 an entity picked: what uses it is one list by function (0.39.0b10), with what each does with it; nothing is said to be reached further', ent.felt.length === 0 && ent.direct.length === 2 && ent.direct.some((x) => /^Garage ?Leaving changes it$/.test(x)) && ent.direct.some((x) => /^Morning ?Heat down is triggered by it$/.test(x)), ent);
  const wrote = fake.calls.slice(mark).map((c) => c.type || '').filter((t) => /functions_board\/(change|set|fn_)|call_service|_registry\/(update|create|delete)/.test(t));
  check('0.39.0 ... and it changes nothing', wrote.length === 0, wrote);
  await fbq(page, '.fmside [data-act="go"]').filter({ hasText: 'Heat down' }).first().click();
  const at = await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k) && !b._page ? b._data.ui.current : null), HT), 8000).catch(() => null);
  check('0.39.0 an automation named there opens in its function', at === morning, at);
  done();
});

test('0.39.0 Map on a phone: the picture scrolls in its own frame, the words fit', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, { viewport: { width: 390, height: 780 } });
  await open(page);
  const over = await el(page, (b) => { const w = b._$.board.getBoundingClientRect(); return [...b._$.page.querySelectorAll('.fmap *')].filter((x) => !x.closest('.fmscroll') || x.classList.contains('fmscroll')).filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.right > w.right + 0.5; }).map((x) => x.className || x.tagName).slice(0, 5); });
  check('0.39.0 the map fits a phone', over.length === 0, over);
  // (0.39.0b8) it opens on its list, as a function does: the picture there is names too small to read, and is one press behind it
  const first = await until(() => el(page, (b) => { const d = b._$.drawer; return !d.hidden && d.querySelector('.fmside') ? { sheet: d.classList.contains('sheet'), title: d.querySelector('.dtitle').textContent, links: d.querySelectorAll('.fmlk').length, on: b._$.page.querySelector('.fmbar [data-act="fm-list"]').getAttribute('aria-pressed') } : null; }), 5000).catch(() => null);
  check('0.39.0b8 on a phone the Map opens on its List: every connection in words', !!first && first.sheet && first.title === 'Every connection' && first.links >= 1 && first.on === 'true', first);
  await fbq(page, '.page .fmbar [data-act="fm-list"]').click();
  await until(() => el(page, (b) => b._$.drawer.hidden || null), 5000).catch(() => null);
  // (0.39.0b10: and it stays shut: looked at at once, one opened again right after wasn't seen)
  await page.waitForTimeout(500);
  const pic = await el(page, (b) => { const pg = b._$.page.getBoundingClientRect(), sc = b._$.page.querySelector('.fmscroll').getBoundingClientRect(); return { top: Math.round(sc.top - pg.top), share: Math.round(100 * sc.height / pg.height), drawer: !b._$.drawer.hidden }; });
  check('0.39.0 ... and List let go, the picture is nearly all of the page', pic.top < 70 && pic.share > 85 && !pic.drawer, pic);
  await fbq(page, '.page .fmn').filter({ hasText: 'Morning' }).first().click();
  await fbq(page, '.drawer .fmside').waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  const sheet = await el(page, (b) => { const d = b._$.drawer, r = (e) => e.getBoundingClientRect(), dr = r(d), pg = r(b._$.page), on = b._$.page.querySelector('.fmn[aria-pressed="true"]'), w = r(b._$.board); return { sheet: d.classList.contains('sheet') && !d.hidden, gap: Math.round(dr.top - pg.bottom), picked: on ? Math.round(dr.top - r(on).bottom) : null, title: (d.querySelector('.dtitle') || {}).textContent, over: [...d.querySelectorAll('.fmside *')].filter((x) => r(x).width && r(x).right > w.right + 0.5).length }; });
  check('0.39.0 a function picked on a phone: what is said of it is a sheet under the picture, which keeps the room above it', sheet.sheet && sheet.gap === 0 && sheet.title === 'Morning' && sheet.over === 0, sheet);
  check('0.39.0 ... and what was picked stays in sight above the sheet', sheet.picked != null && sheet.picked >= 0, sheet);
  done();
});

test('0.39.0 Map: the arrows keep a board\'s rules: one for each way in, square corners, counts, lit as a box lights its chain, curved if you like', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake); await open(page);
  // four functions: A starts B by two things and is asked about by C; B runs an automation of C; C starts A (back)
  const read = await el(page, (b) => {
    const ids = ['A', 'B', 'C', 'D'].map((n) => { b._labelMap.set('q' + n, { label_id: 'q' + n, name: n, icon: 'mdi:home' }); return 'q' + n; }); b._data.functions = ids;
    const at = {}, a = (id, fn, refs) => { at[id] = 'q' + fn; return { id, refs: refs.map(([ref, role]) => ({ ref, role })) }; };
    const L = [a('automation.a', 'A', [['input_boolean.c', 'trigger'], ['input_boolean.x', 'action'], ['input_boolean.y', 'action'], ['input_boolean.z', 'action']]), a('automation.b', 'B', [['input_boolean.x', 'trigger'], ['input_boolean.y', 'trigger'], ['automation.c', 'call']]),
      a('automation.c', 'C', [['input_boolean.z', 'condition'], ['input_boolean.c', 'action']]), a('automation.d', 'D', [['input_boolean.z', 'condition'], ['sensor.q', 'trigger']])];
    b._usesRead = async () => ({ logic: L, sources: {}, looked: { complete: true } });
    const was = b._entMap; b._entMap = new Map([...was, ...Object.entries(at).map(([k, l]) => [k, { entity_id: k, labels: [l] }])]);
    b._fm = null; b._fmPage(); return true;
  });
  await until(() => el(page, (b) => (b._$.page.querySelectorAll('.fmn').length === 4 ? true : null)), 6000).catch(() => null);
  const look = () => el(page, (b) => { const g = (s) => [...b._$.page.querySelectorAll('.edges ' + s)]; return { e: Object.fromEntries(g('path.e').map((x) => [x.dataset.edge.replace(/q/g, ''), [x.getAttribute('class').replace(/^e /, ''), x.getAttribute('d')]])), n: g('text.bcount').map((x) => x.textContent), chev: g('.chev').length, dots: g('.jd').length, port: b._$.page.querySelectorAll('.fmn .port').length }; });
  const l0 = await look();
  check('0.39.0 one arrow for each way in, by the board\'s names for them', read && Object.keys(l0.e).sort().join() === 'A>B|trigger,A>C|condition,A>D|condition,B>C|call,C>A|trigger' && Object.entries(l0.e).every(([k, [c]]) => c.includes('role-' + k.split('|')[1])), l0.e);
  check('0.39.0 ... one for many is thicker, with its count; corners are square, and boxes have a board\'s points', /bdl/.test(l0.e['A>B|trigger'][0]) && l0.n.join() === '2' && Object.values(l0.e).every(([, d]) => !/C/.test(d)) && l0.port === 24, [l0.n, l0.port]);
  await el(page, (b) => b._fmPick('fn', 'qB'));
  const l1 = await look(), hi = Object.entries(l1.e).filter(([, [c]]) => /\bhi\b/.test(c)).map(([k]) => k).sort().join(), dim = Object.entries(l1.e).filter(([, [c]]) => /\bdim\b/.test(c)).map(([k]) => k).join();
  check('0.39.0 a function picked lights its chain, both ways, and the rest fades', /A>B\|trigger/.test(hi) && /B>C\|call/.test(hi) && dim === 'A>D|condition', [hi, dim]);
  await el(page, (b) => { b._data.ui.hl = { mode: 'up', depth: 1 }; b._fmDraw(); });
  const l2 = Object.entries((await look()).e).filter(([, [c]]) => /\bhi\b/.test(c)).map(([k]) => k).join();
  check('0.39.0 ... as far, and which way, as the Arrows menu says', l2 === 'A>B|trigger', l2);
  await el(page, (b) => { b._data.ui.hl = null; b._fmPick('link', 'qA>qB'); });
  const l3 = Object.entries((await look()).e).map(([k, [c]]) => [k, /esel/.test(c), /dim/.test(c)]);
  check('0.39.0 an arrow picked is marked, and nothing fades', l3.filter((x) => x[1]).map((x) => x[0]).join() === 'A>B|trigger' && !l3.some((x) => x[2]), l3);
  // (0.39.0b10) what uses it, by function, apart from what is only reached through something else: what could follow, not what did
  await el(page, (b) => b._fmPick('ent', 'input_boolean.x'));
  const u = await until(async () => { const v = { uses: await text(page, '.fmside [data-key="direct"] .fmuse'), far: await text(page, '.fmside [data-key="felt"] .fbrow'), lead: (await text(page, '.fmside [data-key="felt"] > .muted'))[0] || '' }; return v.uses.length ? v : null; }, 5000).catch(() => null) || {};
  check('0.39.0b10 what uses something is by function with a verb each; what it only reaches through another is apart, and said to be what could follow', (u.uses || []).length === 2 && /^A ?.* changes it$/.test(u.uses[0]) && /^B ?.* is triggered by it$/.test(u.uses[1]) && u.far.some((x) => /^C ?By way of 1 other automation:/.test(x)) && !u.far.some((x) => /^B/.test(x)) && /could lead to.*Not what has happened\.$/.test(u.lead), u);
  await el(page, (b) => { b._data.ui.curved = true; b._fmDraw(); });
  check('0.39.0 curved arrows chosen: the map\'s are too', Object.values((await look()).e).every((x) => /C/.test(x[1])));
  done();
});

// 0.39.0 a shared setting: a helper a person sets that several functions go by is a node of its own, and its one value is
// changed there for all of them, through the control Edit has for a setting (one undo step)
test('0.39.0 Map: a setting several functions go by is a node of its own, and its value is changed there', async ({ browser, fake }) => {
  const { page, garage, morning } = await ready(browser, fake);
  const furnace = await el(page, (b) => b._data.functions.find((l) => /furnace/i.test(b._fnName(l))));
  const COMFORT = 'input_number.fb_comfort', MODE = 'input_select.fb_mode', cond = (e) => ({ condition: 'numeric_state', entity_id: e, above: 10 });
  await fake.setState(COMFORT, '21', { friendly_name: 'Comfort temperature', min: 5, max: 30, step: 0.5, unit_of_measurement: '°C', editable: true });
  await fake.setState(MODE, 'Home', { friendly_name: 'House mode', options: ['Home', 'Away'], editable: true });
  const auto = (alias, more) => Object.assign({ alias, triggers: [{ trigger: 'time', at: '07:00:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] }, more);
  await addPiece(page, fake, 'automation.fb_set_a', auto('Warm the garage', { conditions: [cond(COMFORT), { condition: 'state', entity_id: MODE, state: 'Home' }] }), [garage]);
  await addPiece(page, fake, 'automation.fb_set_b', auto('Warm the morning', { triggers: [{ trigger: 'numeric_state', entity_id: COMFORT, above: 22 }], conditions: [{ condition: 'state', entity_id: MODE, state: 'Home' }] }), [morning]);
  await addPiece(page, fake, 'automation.fb_set_c', auto('Filter when warm', { conditions: [cond(COMFORT)] }), [furnace]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await open(page);
  const pic = await el(page, (b) => ({ sets: [...b._$.page.querySelectorAll('.fmn.fmset')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), fns: [...b._$.page.querySelectorAll('.fmn:not(.fmhub) b')].map((x) => x.textContent).sort(), links: [...b._$.page.querySelectorAll('.edges .hit title')].map((x) => x.textContent).sort() }));
  await list(page); pic.lone = (await text(page, '.drawer .fmlone'))[0] || '';
  check('0.39.0 a helper a person sets that several functions go by is a node of its own, saying how many', pic.sets.length === 2 && pic.sets.some((x) => /^Comfort temperature ?A setting · 3 read it$/.test(x)) && pic.sets.some((x) => /^House mode ?A setting · 2 read it$/.test(x)), pic.sets);
  check('0.39.0 ... with an arrow to each function that goes by it, as it reads it; none goes into it', ['Comfort temperature → Garage: is only checked there', 'Comfort temperature → Morning: triggers something there', 'Comfort temperature → Furnace filter: is only checked there'].every((x) => pic.links.includes(x)) && !pic.links.some((x) => /→ (Comfort temperature|House mode):/.test(x)), pic.links);
  check('0.39.0 ... a function it alone joins to the others is on the picture, no longer "on its own"', pic.fns.some((x) => /Furnace/.test(x)) && !/Furnace/.test(pic.lone), { fns: pic.fns, lone: pic.lone });

  // (0.39.0b8) a function's box counts the arrows drawn at it, settings and all; and List has the settings in words
  const boxes = await el(page, (b) => Object.fromEntries([...b._$.page.querySelectorAll('.fmn:not(.fmhub)')].map((x) => [x.querySelector('b').textContent, x.querySelector('small').textContent])));
  check('0.39.0b8 a function\'s box says how many arrows it has and how many settings it reads; with settings alone, just those', boxes['Furnace filter'] === 'Reads 1 shared setting' && boxes.Garage === '0 in · 1 out · 2 settings' && boxes.Morning === '1 in · 0 out · 2 settings', boxes);
  const setsSec = (await text(page, '.drawer [data-key="sets"]'))[0] || '';
  check('0.39.0b8 ... and List has the shared settings, each with who reads it', /^Shared settings \(2\)/.test(setsSec) && /Comfort temperature/.test(setsSec) && /House mode/.test(setsSec), setsSec);

  await fbq(page, '.page .fmn.fmset').filter({ hasText: 'Comfort temperature' }).first().click();
  const live = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.fmside [data-key="live"]'), i = s && s.querySelector('input.tlive'); return s ? { title: s.querySelector('h4, h3, .fbsech, summary') ? s.textContent.replace(/\s+/g, ' ').trim() : s.textContent.replace(/\s+/g, ' ').trim(), value: i && i.value, min: i && i.min, max: i && i.max, step: i && i.step, eid: i && i.dataset.eid, unit: (s.querySelector('.tu') || {}).textContent, lit: b._$.page.querySelectorAll('.edges path.e.hi').length, uses: [...b._$.drawer.querySelectorAll('.fmside [data-key="direct"] .fmuse')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()) } : null; }), 5000).catch(() => null);
  check('0.39.0 picked, its value is there to change: the number with its limits and unit, and how many go by it', !!live && /^Live setting · 3 functions/.test(live.title) && /takes effect right away, for every function that reads it/.test(live.title) && live.value === '21' && live.min === '5' && live.max === '30' && live.step === '0.5' && live.eid === COMFORT && live.unit === '°C', live);
  check('0.39.0 ... its arrows are lit, and the functions that read it are listed under it, each by what it does with it', !!live && live.lit === 3 && live.uses.length === 3 && live.uses.every((x) => / (checks|is triggered by) it$/.test(x)), live);
  const mark = fake.calls.length, undo0 = await el(page, (b) => b._undoStack.length);
  await el(page, (b) => { const i = b._$.drawer.querySelector('.fmside [data-key="live"] input.tlive'); i.value = '22.5'; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  const set = await until(() => el(page, (b, [e, n]) => (b._hass.states[e].state === '22.5' && b._undoStack.length === n + 1 ? { step: b._undoStack[b._undoStack.length - 1].text, toast: (b.shadowRoot.querySelector('.toast') || {}).textContent || '' } : null), [COMFORT, undo0]), 5000).catch(() => null);
  const calls = fake.calls.slice(mark).filter((c) => c.kind === 'svc' || (c.kind === 'ws' && c.type === 'call_service')).map((c) => { const m = c.kind === 'svc' ? c : c.msg; return `${m.domain}.${m.service}:${JSON.stringify([m.data || m.service_data || {}, m.target || {}])}`; });
  check('0.39.0 changed there: set at once through Home Assistant\'s own action, as one undo step, said with Undo', !!set && /Set Comfort temperature to 22\.5/.test(set.step) && /Comfort temperature is now 22\.5/.test(set.toast) && calls.length === 1 && /^input_number\.set_value:/.test(calls[0]) && /22\.5/.test(calls[0]), { set, calls });
  await el(page, (b) => b._undo());
  check('0.39.0 ... and Undo puts it back', await until(() => el(page, (b, e) => (b._hass.states[e].state === '21' || b._hass.states[e].state === '21.0' ? true : null), COMFORT), 5000).catch(() => false));

  // (0.39.0b9) its helper without a value, then back: title, words and control are one answer (Astra's review of b8: A20)
  const AT = 'input_datetime.fb_wake';
  const liveNow = () => el(page, (b) => { const s = b._$.drawer.querySelector('.fmside [data-key="live"]'); return s ? { text: s.textContent.replace(/\s+/g, ' ').trim(), inputs: s.querySelectorAll('input, select').length } : null; });
  for (const gone of ['unavailable', 'unknown']) {
    await fake.setState(COMFORT, gone, { friendly_name: 'Comfort temperature', min: 5, max: 30, step: 0.5 });
    const cant = await until(async () => { const v = await liveNow(); return v && !v.inputs ? v : null; }, 5000).catch(liveNow);
    check(`0.39.0b9 its helper ${gone}: it doesn't say "change it here", and there is no control`, !!cant && cant.inputs === 0 && /^Comfort temperature ?3 functions read it\. It is (unavailable|unknown) right now, so it can.t be changed\.$/.test(cant.text), cant);
  }
  await fake.setState(COMFORT, '20', { friendly_name: 'Comfort temperature', min: 5, max: 30, step: 0.5, unit_of_measurement: '°C', editable: true });
  const again = await until(async () => { const v = await liveNow(); return v && v.inputs ? v : null; }, 5000).catch(liveNow);
  check('0.39.0b9 ... and back again, both are there', !!again && again.inputs === 1 && /^Live setting · 3 functions/.test(again.text), again);
  await el(page, (b, e) => b._fmPick('ent', e), MODE);
  const other = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.fmside [data-key="live"]'); return s && /House mode/.test(s.textContent) ? { text: s.textContent.replace(/\s+/g, ' ').trim(), inputs: s.querySelectorAll('input, select').length } : null; }), 5000).catch(() => null);
  check('0.39.0 a shared setting that isn\'t a number or a time says what it is and where it is changed, with no control', !!other && /^House mode ?It is Home now, and 2 functions read it\. It is changed in Home Assistant/.test(other.text) && other.inputs === 0, other);
  await el(page, (b, e) => b._fmPick('ent', e), AWAY);
  check('0.39.0 something an automation sets is no setting: nothing to change there', await el(page, (b) => !b._$.drawer.querySelector('.fmside [data-key="live"]') && !!b._$.drawer.querySelector('.fmside [data-key="direct"] .fmuse')));
  done();
});

// 0.39.0b9 what couldn't be read is said over the list too, which on a phone is all there is to see
test('0.39.0 Map: what couldn\'t be read is said in the list, and nothing found is only of the rest', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  fake.faults = [{ on: (k, m) => k === 'ws' && m.type === 'functions_board/sources', how: 'refuse', code: 'unknown_error', message: 'Busy' }];
  page.allowFail = [/functions_board\/sources/];
  await page.setViewportSize({ width: 412, height: 880 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await el(page, (b) => { b._store.changed('cfg:'); return b._showPage({ page: 'map', parts: [] }); });
  const got = await until(() => el(page, (b) => { const w = b._$.drawer.querySelector('.fmside > .hhbad'); return w ? { says: w.textContent, h: w.offsetHeight, top: w.getBoundingClientRect().top } : null; }), 15000).catch(() => null);
  check('0.39.0b9 the list says what couldn\'t be read, in sight', !!got && /Not everything could be read/.test(got.says) && got.h > 0 && got.top < 880, got);
  const none = await el(page, (b) => { b._fm.m = Object.assign({}, b._fm.m, { links: [], settings: [] }); b._fmDraw(); return (b._$.drawer.querySelector('.fmside [data-key="links"] .muted') || { textContent: '' }).textContent; });
  check('0.39.0b9 ... and with no connection found, that is only of what could be read', /Nothing found in what could be read/.test(none), none);
  done();
});
