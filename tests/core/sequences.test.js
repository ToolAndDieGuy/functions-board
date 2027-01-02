// Random work on one home, held to a few rules instead of examples: what a person does on the board, in any order, with
// Home Assistant changing things and refusing things in between.
//   FB_SEQ_N=<how many> FB_SEQ_SEED=<seed>   (a failed one says its seed, and the steps it took)
//   FB_SEQ_SAY=1: those with saved work say what they did, passed or not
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
  deleteItem: { can: async ({ home, board }) => (await board.boxes()).some((b) => ITEMS.includes(b) && home.states.has(b)), go: async ({ home, board, pick }) => { const id = pick((await board.boxes()).filter((b) => ITEMS.includes(b) && home.states.has(b))); if ((await board.goneBoxes()).includes(id)) { await board.deploy(); return 'deploy the delete of ' + id + ' again'; } const says = await board.deleteItem(id); await board.yes().catch(async (e) => { throw new Error(`no Delete for ${id}: ${says} // ${await board.dialog()} // ${await board.said()}: ${e.message.split('\n')[0]}`); }); await board.deploy(); return 'delete ' + id; } },
};
// (a delete that Home Assistant refused still waits, and its box offers Keep it: what there is to do then is Deploy)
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

  // (0.39.0b9) Saved work, with a second board that saves, changes and deletes too, functions merged, checks recorded again, and all
  // of it undone and done again in any order. One question at every step: is each check that anybody saved, and nobody deleted, in
  // exactly one function that there is, once? Each has a wait of its own in its steps, which is what it is known by wherever it goes
  test(`Whatever two boards do with saved checks, every one that wasn't deleted is in one place, once (${seed})`, async ({ start }) => {
    const LAMP = 'light.porch', DOOR = 'cover.garage_door', st = (state) => ({ state, attributes: {} });
    const { home, page, board, another } = await start(garage({ helpers: { 'input_boolean.away': { name: 'Away' } }, entities: { [LAMP]: { state: 'off', name: 'Porch lamp' } }, functions: { Porch: [LAMP, 'automation.garage_left_open'] } }));
    const r = rng(seed + 1300), pick = (l) => l[Math.floor(r() * l.length)], did = [], alive = new Set(), done = [], undone = [], wrong = [];
    let n = 0;
    const made = (id, k, name) => ({ id, name: name || 'Check ' + k, at: Date.parse('2026-01-12T17:00:00Z'), items: [], answers: [], start: { [DOOR]: st('closed'), 'timer.garage_open': st('idle'), 'input_boolean.garage_auto_close': st('off') }, steps: [{ op: 'set', id: DOOR, state: 'open' }, { op: 'advance', ms: k * 1000 }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] });
    const known = (c) => ((c.steps || []).find((x) => x.op === 'advance') || {}).ms / 1000, own = (l) => l.filter((c) => c.id !== 'fn-rules');
    // (two functions have checks under one id, so a merge has to tell them apart)
    const phone = async (fn) => { const have = (await home.checks(fn)).map((c) => c.id), k = ++n; let i = 1; while (have.includes('c' + i)) i++; await home.saveCheck(fn, made('c' + i, k)); alive.add(k); return `a phone saves check ${k} in ${fn}`; };
    const fns = async () => home.functions(), all = async () => (await Promise.all((await fns()).map(async (f) => own(await home.checks(f)).map((c) => [f, c])))).flat();
    // where every one of them is: once, in a function that is on the list, and no other
    const look = async () => {
      const kept = await home.conn.ask({ type: 'functions_board/checks' }), on = (await home.conn.ask({ type: 'functions_board/get' })).data.functions, at = Object.entries(kept.checks).flatMap(([l, rows]) => own(rows).map((c) => [known(c), l]));
      const lost = [...alive].filter((k) => !at.some(([x]) => x === k)), back = at.filter(([k]) => !alive.has(k)).map(([k]) => k), twice = at.filter(([k], i) => at.findIndex(([x]) => x === k) !== i).map(([k]) => k), nowhere = at.filter(([, l]) => !on.includes(l)).map(([k]) => k);
      const rules = Object.entries(kept.checks).filter(([l, rows]) => on.includes(l) && rows.some((c) => c.id === 'fn-rules')).length;
      if (lost.length || back.length || twice.length || nowhere.length || rules !== 1) wrong.push({ after: did.at(-1), lost, back, twice, nowhere, rules });
    };
    const said = async () => (await board.said()) || '', asked = async () => /changed since|somewhere else/.test(await said());
    const step = (what, undo, redo) => { done.push({ undo, redo }); undone.length = 0; return what; };
    // the one on a board's Checks: opened first, its row by the name it has now
    const onBoard = async () => { const f = pick(await fns()); if (!own(await home.checks(f)).length) return null; await board.open(f); await board.checks(); return [f, pick(own(await home.checks(f)))]; };
    const HERE = {
      edit: async () => {
        const x = await onBoard(); if (!x) return null;
        const [f, c] = x, k = known(c), to = `Check ${k} (${++n})`, late = r() < 0.4;
        await board.editCheck(c.name); await board.nameCheck(to);
        if (late) await home.saveCheck(f, { ...c, name: c.name + '!' });
        if (await board.saveCheck()) { if (r() < 0.5) await board.answerNewer('Save mine over it'); else { await board.answerNewer('Show what is there now'); await board.saveCheck(); return `edit check ${k}, theirs taken`; } }
        return step(`edit check ${k}${late ? ', over a phone\'s' : ''}`);
      },
      remove: async () => { const x = await onBoard(); if (!x) return null; const k = known(x[1]); await board.deleteCheck(x[1].name); alive.delete(k); return step(`delete check ${k}`, () => alive.add(k), () => alive.delete(k)); },
      again: async () => { const x = await onBoard(); if (!x || !(await board.offersRecordAgain(x[1].name))) return null; const k = known(x[1]); await board.recordAgain(x[1].name); const asks = await board.saveCheck(); await board.now(); return asks ? null : step(`record check ${k} again`); },
      merge: async () => { if ((await fns()).length < 2) return null; const says = await board.askMerge('Garage', 'Porch'); if (r() < 0.4) await board.letStay('Porch'); if (!says || !says.can) return null; await board.merge(); return step('merge the two'); },
    };
    const PHONE = {
      add: async () => phone(pick(await fns())),
      change: async () => { const x = pick(await all()); if (!x) return null; await home.saveCheck(x[0], { ...x[1], name: `Check ${known(x[1])} [${++n}]` }); return `a phone changes check ${known(x[1])}`; },
      drop: async () => { const x = pick(await all()); if (!x) return null; await home.dropCheck(x[0], x[1].id); alive.delete(known(x[1])); return `a phone deletes check ${known(x[1])}`; },
    };
    const turn = async (dir) => { const from = dir === 'undo' ? done : undone, to = dir === 'undo' ? undone : done, x = from.at(-1); if (!x) return null; await board[dir](); if (await asked()) return `${dir}: it asks, and is let be`; from.pop(); to.push(x); if (x[dir]) x[dir](); return dir; };
    page.allowFail = [/fn_merge/];
    for (const f of ['Garage', 'Garage', 'Porch', 'Porch']) await phone(f);
    await home.saveCheck('Garage', { ...made('fn-rules', 0), start: {}, steps: [{ op: 'next' }], expect: [{ k: 'apart', id: LAMP, is: 'on', other: 'input_boolean.away', otherIs: 'on', secs: 5 }] });
    await board.open('Garage');
    const two = await another(); await two.board.open('Garage');
    for (let k = 0; k < FREE + 3 && !wrong.length; k++) {
      const x = r(), w = x < 0.3 ? await PHONE[pick(Object.keys(PHONE))]() : x < 0.55 ? await turn(pick(['undo', 'undo', 'redo'])) : await HERE[pick(Object.keys(HERE))]();
      if (await board.dialog()) await board.dismiss();
      if (!w) continue;
      did.push(w);
      await look();
    }
    if (process.env.FB_SEQ_SAY) console.log('DID ' + seed + ': ' + did.join(' / ') + ' => ' + alive.size + ' alive, ' + (await fns()).join('+'));
    check('every check anybody saved, and nobody deleted, is in one function that there is, once', !wrong.length, { did, wrong });
    // ... and both boards show that
    const f = pick(await fns()), names = own(await home.checks(f)).map((c) => c.name).join();
    await board.open(f); await two.board.open(f);
    const shown = [names ? (await board.checks()).map((c) => c.name).join() : '', names ? (await two.board.checks()).map((c) => c.name).join() : ''];
    check('... and each board lists the ones that are there', shown.every((x) => x === names), { did, names, shown });
  });
}
test.afterAll(done);
