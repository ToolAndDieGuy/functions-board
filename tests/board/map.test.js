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
const open = async (page) => { await el(page, (b) => { if (b._compact) b._listOpen = true; b._renderList(); }); await fbq(page, '.lnav [data-act="fm-open"]').click(); await fbq(page, '.page .fmap .fmcols').waitFor({ timeout: 15000 }); };
const text = (page, sel) => el(page, (b, s) => [...b._$.page.querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), sel);

test('0.39.0 Map: an arrow where one function goes by what another does, and exactly what makes it', async ({ browser, fake }) => {
  const { page, garage, morning } = await ready(browser, fake), mark = fake.calls.length;
  await open(page);
  const all = await el(page, (b) => ({ fns: [...b._$.page.querySelectorAll('.fmn b')].map((x) => x.textContent), links: [...b._$.page.querySelectorAll('.edges .hit title')].map((x) => x.textContent), cls: [...b._$.page.querySelectorAll('.edges path.e')].map((x) => x.getAttribute('class') + '|' + (x.getAttribute('marker-start') || '')), pc: b._$.board.classList.contains('pc'), lone: (b._$.page.querySelector('.fmlone') || {}).textContent, path: location.pathname }));
  check('0.39.0 the map draws the functions that depend on each other, with an arrow, and names those on their own', all.links.join() === 'Garage → Morning: starts something there' && all.fns.length === 2 && /Furnace/.test(all.lone || '') && /\/-\/map$/.test(all.path), all);
  check('0.39.0 ... drawn as a board draws a trigger: its color, its dot and end', all.cls.join() === 'e role-trigger|url(#fbm-dottrig)' && all.pc && await el(page, (b) => !!b._$.page.querySelector('#fbm-trig')), all.cls);
  const li = (await text(page, '.fmside .fmlk li'))[0];
  check('0.39.0 ... said in words beside it: what, who sets it, and what it starts', /^Away ?Set by Leaving\. It starts Heat down\.$/.test(li), li);
  // nearer, further, and back to what fits
  const pct = () => el(page, (b) => b._$.page.querySelector('.fmzoom [data-v="fit"]').textContent.trim());
  const z0 = await pct();
  await fbq(page, '.page .fmzoom [data-v="in"]').click(); const z1 = await pct();
  await fbq(page, '.page .fmzoom [data-v="out"]').click(); await fbq(page, '.page .fmzoom [data-v="out"]').click(); const z2 = await pct();
  await fbq(page, '.page .fmzoom [data-v="fit"]').click();
  check('0.39.0 the picture can be brought nearer or further, and back to what fits', z0 === '100%' && z1 === '125%' && z2 === '80%' && await pct() === '100%', [z0, z1, z2]);
  await fbq(page, '.page .fmn').filter({ hasText: 'Morning' }).first().click();
  const fn = { head: await text(page, '.fmside h3'), into: await text(page, '.fmside [data-key="into"]'), out: await text(page, '.fmside [data-key="out"]'), path: await el(page, () => location.pathname), dim: await el(page, (b) => b._$.page.querySelectorAll('.edges path.e.hi').length) };
  check('0.39.0 a function picked: what it goes by, what it does for others, at an address of its own', fn.head[0] === 'Morning' && /Garage → Morning/.test(fn.into[0]) && /No other function/.test(fn.out[0]) && fn.path.endsWith('/-/map/' + morning) && fn.dim === 1, fn);
  await fbq(page, '.page .fmap [data-act="fm-all"]').click();
  await el(page, (b, id) => b._fmPick('link', id), garage + '>' + morning);
  check('0.39.0 an arrow picked says which way it goes', /What Garage does starts something in Morning/.test((await text(page, '.fmside [data-key="link"]'))[0]));
  await fbq(page, '.page .fment').selectOption(AWAY);
  const ent = { felt: await text(page, '.fmside [data-key="felt"] .fbrow'), direct: await text(page, '.fmside [data-key="direct"] li') };
  check('0.39.0 an entity picked: every function that feels a change to it, with the way, and what names it', ent.felt.length === 1 && /^Morning ?Heat down$/.test(ent.felt[0]) && ent.direct.length === 2 && ent.direct.some((x) => /Leaving sets it/.test(x)) && ent.direct.some((x) => /Heat down starts from it/.test(x)), ent);
  const wrote = fake.calls.slice(mark).map((c) => c.type || '').filter((t) => /set_layout|set_functions|set_checks|call_service|_registry\/(update|create|delete)/.test(t));
  check('0.39.0 ... and it changes nothing', wrote.length === 0, wrote);
  await fbq(page, '.fmside [data-act="fm-go"]').filter({ hasText: 'Heat down' }).first().click();
  const at = await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k) && !b._page ? b._data.ui.current : null), HT), 8000).catch(() => null);
  check('0.39.0 an automation named there opens in its function', at === morning, at);
  done();
});

test('0.39.0 Map on a phone: the picture scrolls in its own frame, the words fit', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, { viewport: { width: 390, height: 780 } });
  await open(page);
  const over = await el(page, (b) => { const w = b._$.board.getBoundingClientRect(); return [...b._$.page.querySelectorAll('.fmap *')].filter((x) => !x.closest('.fmscroll') || x.classList.contains('fmscroll')).filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.right > w.right + 0.5; }).map((x) => x.className || x.tagName).slice(0, 5); });
  check('0.39.0 the map fits a phone', over.length === 0, over);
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
  const pic = await el(page, (b) => ({ sets: [...b._$.page.querySelectorAll('.fmn.fmset')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), fns: [...b._$.page.querySelectorAll('.fmn:not(.fmhub) b')].map((x) => x.textContent).sort(), links: [...b._$.page.querySelectorAll('.edges .hit title')].map((x) => x.textContent).sort(), lone: (b._$.page.querySelector('.fmlone') || {}).textContent || '' }));
  check('0.39.0 a helper a person sets that several functions go by is a node of its own, saying how many', pic.sets.length === 2 && pic.sets.some((x) => /^Comfort temperature ?A setting · 3 go by it$/.test(x)) && pic.sets.some((x) => /^House mode ?A setting · 2 go by it$/.test(x)), pic.sets);
  check('0.39.0 ... with an arrow to each function that goes by it, as it reads it; none goes into it', ['Comfort temperature → Garage: is only asked about there', 'Comfort temperature → Morning: starts something there', 'Comfort temperature → Furnace filter: is only asked about there'].every((x) => pic.links.includes(x)) && !pic.links.some((x) => /→ (Comfort temperature|House mode):/.test(x)), pic.links);
  check('0.39.0 ... a function it alone joins to the others is on the picture, no longer "on its own"', pic.fns.some((x) => /Furnace/.test(x)) && !/Furnace/.test(pic.lone), { fns: pic.fns, lone: pic.lone });

  await fbq(page, '.page .fmn.fmset').filter({ hasText: 'Comfort temperature' }).first().click();
  const live = await until(() => el(page, (b) => { const s = b._$.page.querySelector('.fmside [data-key="live"]'), i = s && s.querySelector('input.tlive'); return s ? { title: s.querySelector('h4, h3, .fbsech, summary') ? s.textContent.replace(/\s+/g, ' ').trim() : s.textContent.replace(/\s+/g, ' ').trim(), value: i && i.value, min: i && i.min, max: i && i.max, step: i && i.step, eid: i && i.dataset.eid, unit: (s.querySelector('.tu') || {}).textContent, lit: b._$.page.querySelectorAll('.edges path.e.hi').length, felt: b._$.page.querySelectorAll('.fmside [data-key="felt"] .fbrow').length } : null; }), 5000).catch(() => null);
  check('0.39.0 picked, its value is there to change: the number with its limits and unit, and how many go by it', !!live && /Change Comfort temperature here/.test(live.title) && /3 functions go by/.test(live.title) && live.value === '21' && live.min === '5' && live.max === '30' && live.step === '0.5' && live.eid === COMFORT && live.unit === '°C', live);
  check('0.39.0 ... its arrows are lit, and the functions that feel it are listed under it', !!live && live.lit === 3 && live.felt === 3, live);
  const mark = fake.calls.length, undo0 = await el(page, (b) => b._undoStack.length);
  await el(page, (b) => { const i = b._$.page.querySelector('.fmside [data-key="live"] input.tlive'); i.value = '22.5'; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  const set = await until(() => el(page, (b, [e, n]) => (b._hass.states[e].state === '22.5' && b._undoStack.length === n + 1 ? { step: b._undoStack[b._undoStack.length - 1].text, toast: (b.shadowRoot.querySelector('.toast') || {}).textContent || '' } : null), [COMFORT, undo0]), 5000).catch(() => null);
  const calls = fake.calls.slice(mark).filter((c) => c.kind === 'svc' || (c.kind === 'ws' && c.type === 'call_service')).map((c) => { const m = c.kind === 'svc' ? c : c.msg; return `${m.domain}.${m.service}:${JSON.stringify([m.data || m.service_data || {}, m.target || {}])}`; });
  check('0.39.0 changed there: set at once through Home Assistant\'s own action, as one undo step, said with Undo', !!set && /Set Comfort temperature to 22\.5/.test(set.step) && /Comfort temperature is now 22\.5/.test(set.toast) && calls.length === 1 && /^input_number\.set_value:/.test(calls[0]) && /22\.5/.test(calls[0]), { set, calls });
  await el(page, (b) => b._undo());
  check('0.39.0 ... and Undo puts it back', await until(() => el(page, (b, e) => (b._hass.states[e].state === '21' || b._hass.states[e].state === '21.0' ? true : null), COMFORT), 5000).catch(() => false));

  await el(page, (b, e) => b._fmPick('ent', e), MODE);
  const other = await until(() => el(page, (b) => { const s = b._$.page.querySelector('.fmside [data-key="live"]'); return s && /House mode/.test(s.textContent) ? { text: s.textContent.replace(/\s+/g, ' ').trim(), inputs: s.querySelectorAll('input, select').length } : null; }), 5000).catch(() => null);
  check('0.39.0 a shared setting that isn\'t a number or a time says what it is and where it is changed, with no control', !!other && /It is Home now\. It is changed in Home Assistant/.test(other.text) && other.inputs === 0, other);
  await el(page, (b, e) => b._fmPick('ent', e), AWAY);
  check('0.39.0 something an automation sets is no setting: nothing to change there', await el(page, (b) => !b._$.page.querySelector('.fmside [data-key="live"]') && !!b._$.page.querySelector('.fmside [data-key="felt"]')));
  done();
});
