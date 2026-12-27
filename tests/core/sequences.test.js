// Random work on one home, held to a few rules instead of examples: what a person does on the board, in any order, with
// Home Assistant changing things and refusing things in between.
//   FB_SEQ_N=<how many> FB_SEQ_SEED=<seed>   (a failed one says its seed, and the steps it took)
const { test, suite } = require('./fixtures');
const { garage, same, diff } = require('./home');
const { HOME: HOME2, comparing } = require('./comparing');
const { check, done } = suite('core-sequences');
const N = +(process.env.FB_SEQ_N || 3), SEED = +(process.env.FB_SEQ_SEED || 1), FREE = 9;
const AUTOS = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer', 'automation.extra_automation'];
const ITEMS = [...AUTOS, 'script.close_garage'];

// a number from 0 up to 1, the same ones for the same seed
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const HOME = () => garage({ automations: { extra: { alias: 'Extra automation', triggers: [], actions: [] } }, garage: ['automation.extra_automation'], functions: { House: ['automation.extra_automation'] } });

// what a person can do and undo. Each: whether it can be done now, and doing it; → what was done, in words
const STEPS = {
  pause: { can: async ({ board }) => (await board.button()).text === 'Pause', go: async ({ board }) => { await board.pause(); return 'pause'; } },
  resume: { can: async ({ board }) => (await board.button()).text === 'Resume', go: async ({ board }) => { await board.resume(); return 'resume'; } },
  choice: { can: async ({ board }) => (await board.button()).menu, go: async ({ board, pick }) => { const c = (await board.choices()).filter((x) => /^(Turn|Pause|As)/.test(x)), t = pick(c); await board.choose(t); return `choose "${t}"`; } },
  turn: { can: async () => true, go: async ({ board, s }) => { s.dir = s.dir === 'Top to bottom' ? 'Left to right' : 'Top to bottom'; await board.layoutMenu(s.dir); return s.dir; } },
  rename: { can: async () => true, go: async ({ board, s }) => { s.n += 1; await board.renameFunction('Garage ' + s.n); return 'rename the function to Garage ' + s.n; } },
  deleteItem: { can: async ({ home, board }) => (await board.boxes()).some((b) => ITEMS.includes(b) && home.states.has(b)), go: async ({ home, board, pick }) => { const id = pick((await board.boxes()).filter((b) => ITEMS.includes(b) && home.states.has(b))); const says = await board.deleteItem(id); await board.yes().catch(async (e) => { throw new Error(`no Delete for ${id}: ${says} // ${await board.dialog()} // ${await board.said()}: ${e.message.split('\n')[0]}`); }); return 'delete ' + id; } },
};
// what goes on in the home meanwhile
const WORLD = {
  switch: async ({ home, pick }) => { const id = pick(AUTOS.filter((x) => home.isOn(x) !== null)); if (!id) return null; const to = home.isOn(id) ? 'turn_off' : 'turn_on'; await home.act('automation', to, id); return `${to} ${id}`; },
  edit: async ({ home, pick, s }) => { const id = pick(AUTOS.filter((x) => home.isOn(x) !== null)); if (!id) return null; s.n += 1; await home.store(id, { ...(await home.stored(id)), description: 'edit ' + s.n }); return `edit ${id}`; },
  hold: async ({ home, s }) => { s.held = !s.held; await home.act('functions_board', s.held ? 'pause' : 'resume', null, { function: home.labelOf.Garage, hold: 'maintenance' }); return s.held ? 'paused by maintenance' : 'let go by maintenance'; },
  refuse: async ({ home, page, pick }) => { page.allowFail = [/./]; const at = pick(['automation.turn_on', 'automation.turn_off', 'store automation', 'delete automation', 'change entity']); await home.refuse(at, 1); return 'the next "' + at + '" is refused'; },
};

for (let i = 0; i < N; i++) {
  const seed = SEED * 1000 + i;
  test(`Any few steps undone one by one leave the home as it was, and done again as they left it (${seed})`, async ({ start }) => {
    const { home, board } = await start(HOME()), r = rng(seed), pick = (l) => l[Math.floor(r() * l.length)], s = { n: 0 }, at = { home, board, pick, s };
    await board.open('Garage');
    if (r() < 0.4) await home.act('automation', 'turn_off', pick(AUTOS));
    const pics = [await home.picture()], did = [];
    for (let k = 1 + Math.floor(r() * 4); k > 0; k--) {
      const can = []; for (const [n, x] of Object.entries(STEPS)) if (await x.can(at)) can.push(n);
      did.push(await STEPS[pick(can)].go(at));
      pics.push(await home.picture());
    }
    const wrong = [];
    for (let k = did.length - 1; k >= 0 && !wrong.length; k--) { await board.undo(); const now = await home.picture(); if (!same(now, pics[k])) wrong.push(`undo "${did[k]}"`, diff(pics[k], now), await board.said()); }
    check('each Undo gives the home back as it was before that step', !wrong.length, { did, wrong });
    if (wrong.length) return;
    for (let k = 0; k < did.length && !wrong.length; k++) { await board.redo(); const now = await home.picture(); if (!same(now, pics[k + 1])) wrong.push(`redo "${did[k]}"`, diff(pics[k + 1], now), await board.said()); }
    check('each Redo makes it as that step left it', !wrong.length, { did, wrong });
  });

  test(`Whatever happens, a paused automation stays off, a version made active is what was saved, and a snapshot brings it all back (${seed})`, async ({ start }) => {
    const { home, page, board } = await start(HOME()), r = rng(seed + 500), pick = (l) => l[Math.floor(r() * l.length)], s = { n: 0, held: false }, at = { home, page, board, pick, s }, did = [], broken = [];
    await board.open('Garage');
    await board.takeSnapshot('The start'); await board.open('Garage');
    const first = await home.picture();
    for (let k = 0; k < FREE && !broken.length; k++) {
      if (r() < 0.5) { const n = pick(Object.keys(WORLD)), w = await WORLD[n](at).catch((e) => { if (/Not now|didn't turn (on|off)/.test(e.message)) return n + ', refused'; throw e; }); if (w) did.push('(' + w + ')'); } else {
        const can = []; for (const [n, x] of Object.entries(STEPS)) if (n !== 'rename' && await x.can(at)) can.push(n);
        if (await board.canUndo()) can.push('undo');
        const n = pick(can);
        if (n === 'undo') { await board.undo(); did.push('undo'); } else did.push(await STEPS[n].go(at));
      }
      if (await board.dialog()) await board.dismiss();
      const on = (q) => (q.paused ? q.members.filter((m) => !m.exempt && home.isOn(m.entity_id)).map((m) => m.entity_id) : []);
      let p = await home.pause('Garage'), loose = on(p);
      // (one Home Assistant refused to turn off is asked again half a minute later)
      if (loose.length) { await home.later(35); p = await home.pause('Garage'); loose = on(p); }
      if (loose.length) broken.push('on while paused: ' + loose);
      if (p.paused !== ((await board.button()).text === 'Resume')) broken.push(['the button', await board.button(), p]);
    }
    check('one held by a pause is off, unless someone turned it on; and the board says paused when it is', !broken.length, { did, broken });
    // nothing refused any more, nothing held: the first snapshot, all of it
    for (const point of ['automation.turn_on', 'automation.turn_off', 'store automation', 'delete automation', 'change entity']) await home.fine(point);
    if (s.held) await home.act('functions_board', 'resume', null, { function: home.labelOf.Garage, hold: 'maintenance' });
    await board.reviewSnapshot('The start');
    if ((await board.putBackRows()).length) { await board.tickAll(); await board.putItBack(); }
    const now = await home.picture(), pick2 = ({ configs, entities, helpers, labels, functions }) => ({ configs, entities, helpers, labels: labels.filter((l) => !/\(parked\)/.test(l)), functions });
    check('the first snapshot put back: every config, setting, helper, label and function as it was', same(pick2(now), pick2(first)), { did, wrong: diff(pick2(first), pick2(now)), result: await board.result() });
  });

  // (0.39.0b4) Compare among the steps. A comparison tries an edit that isn't saved, on the function's saved checks: whatever
  // was done before it and is done after, it asks Home Assistant to change nothing, leaves the home and the board's own data
  // as they were, and takes no step of Undo's or Redo's, so that every step is still undone as if nobody had compared
  test(`A comparison among the steps changes nothing: the home, and what Undo would take, are as before it (${seed})`, async ({ start }) => {
    const { home, page, board } = await start(HOME2()), r = rng(seed + 900), pick = (l) => l[Math.floor(r() * l.length)], s = { n: 0 }, at = { home, board, pick, s }, { compare, list: cmp } = await comparing({ home, page, board });
    await board.open('Garage');
    // (the first one always: an hour's check from 04:50 has 05:30 come and 06:20 not, so this one breaks it)
    await compare('06:20');
    const pics = [await home.picture()], did = [];
    for (let k = 1 + Math.floor(r() * 4); k > 0; k--) {
      const can = []; for (const [n, x] of Object.entries(STEPS)) if (await x.can(at)) can.push(n);
      did.push(await STEPS[pick(can)].go(at));
      pics.push(await home.picture());
      if (r() < 0.6) { await compare(pick(['05:00', '05:30', '05:45', '06:20'])); did.push('(compare)'); pics.push(pics.at(-1)); }
    }
    check('a comparison answers, whatever was done before it', cmp[0].answer === 'newly broken' && cmp.every((c) => c.answer || c.to === '05:30'), cmp.map((c) => [c.to, c.answer]));
    check('... asks Home Assistant to change nothing', cmp.every((c) => !c.asked.length), { did, asked: cmp.map((c) => c.asked) });
    check('... leaves every config, setting, helper, label, function and saved check as it was', cmp.every((c) => !c.home), { did, wrong: cmp.filter((c) => c.home).map((c) => c.home) });
    check('... and takes no step of Undo\'s or Redo\'s', cmp.every((c) => c.undo), { did, cmp: cmp.map((c) => c.undo) });
    const wrong = [];
    for (let k = did.length - 1; k >= 0 && !wrong.length; k--) {
      if (did[k] === '(compare)') continue;
      await board.undo(); const now = await home.picture(); if (!same(now, pics[k])) wrong.push(`undo "${did[k]}"`, diff(pics[k], now), await board.said());
    }
    check('each step is then undone as if nobody had compared', !wrong.length, { did, wrong });
  });
}
test.afterAll(done);
