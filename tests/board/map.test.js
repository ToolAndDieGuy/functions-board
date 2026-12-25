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
  const all = await el(page, (b) => ({ fns: [...b._$.page.querySelectorAll('.fmn b')].map((x) => x.textContent), links: [...b._$.page.querySelectorAll('.fml title')].map((x) => x.textContent), lone: (b._$.page.querySelector('.fmlone') || {}).textContent, path: location.pathname }));
  check('0.39.0 the map draws the functions that depend on each other, with an arrow, and names those on their own', all.links.join() === 'Garage → Morning' && all.fns.length === 2 && /Furnace/.test(all.lone || '') && /\/-\/map$/.test(all.path), all);
  const li = (await text(page, '.fmside .fmlk li'))[0];
  check('0.39.0 ... said in words beside it: what, who sets it, and what it starts', /^Away ?Set by Leaving\. It starts Heat down\.$/.test(li), li);
  await fbq(page, '.page .fmn').filter({ hasText: 'Morning' }).first().click();
  const fn = { head: await text(page, '.fmside h3'), into: await text(page, '.fmside [data-key="into"]'), out: await text(page, '.fmside [data-key="out"]'), path: await el(page, () => location.pathname), dim: await el(page, (b) => b._$.page.querySelectorAll('.fml.hot').length) };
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
