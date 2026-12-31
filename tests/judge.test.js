// The judge (lib/sandbox/judge.js): what came of a run is said in one place, in one word, for every screen that asks. Held here to an outside
// audit's three findings (a check kept without the function's rules, a rule no scenario could be held to told as one nothing breaks, a break
// told of what only shared its time), and to the claim behind them: whoever asks, of the same run it is the same word.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { benched } = require('./lib/bench');

const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-01-12T00:00:00Z', last_updated: '2026-01-12T00:00:00Z' });
const TZ = 'America/New_York', T0 = Date.parse('2026-01-12T17:00:00Z');
const MOTION = 'binary_sensor.motion', LAMP = 'light.hall', AWAY = 'input_boolean.away', GONE = 'light.gone', AUTO = 'automation.hall';
const home = { [MOTION]: S('off'), [LAMP]: S('off'), [AWAY]: S('off'), [AUTO]: S('on') };
const items = [{ id: AUTO, cfg: { triggers: [{ trigger: 'state', entity_id: MOTION, to: 'on' }], actions: [{ action: 'light.turn_on', target: { entity_id: LAMP } }, { delay: 60 }, { action: 'light.turn_off', target: { entity_id: LAMP } }], mode: 'restart' } }];
const o = benched({ states: home, now: T0, tz: TZ, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' });
const R = (x) => L.cleanRule(x), atmost = (id, secs) => R({ k: 'atmost', id, is: 'on', secs });
// a function's judge: its rules can be changed under it
const judgeOf = (list, cut = []) => { const at = { list, cut }; return { at, j: new L.Judge({ rules: () => at, mark: () => JSON.stringify(at), read: async (label, checks) => ({ items: checks.map(() => items), ids: checks.map(() => [AUTO]), of: async (its) => Object.assign({}, o, { items: its }) }) }) }; };
const set = (id, state) => ({ op: 'set', id, state }), wait = (ms) => ({ op: 'advance', ms });
const chk = (steps, expect, start = home) => L.cleanCheck({ id: 'c', name: 'c', at: T0, items: [AUTO], start, steps, answers: [], expect });
const own = [{ k: 'ran', id: AUTO }, { k: 'state', id: LAMP, state: 'off' }], day = [set(MOTION, 'on'), wait(864e5)];

(async () => {
  // ---- what a check is held to
  {
    const { j } = judgeOf([atmost(LAMP, 5), R({ k: 'times', id: LAMP, is: 'on', how: 'most', n: 1 }), atmost(LAMP, 90)], ['rules']), c = chk(day, own.concat(atmost(LAMP, 90))), h = j.held('f', c);
    check('judge: a check is held to the function\'s rules besides its own, each once, never to how many times, and to what of them couldn\'t be read', h.expect.length === 4 && L.canon(h.expect[3]) === L.canon(atmost(LAMP, 5)) && h.cut.join() === 'rules' && c.expect.length === 3 && !c.cut, h);
  }
  // ---- the same scenario under three rules of its function (what Keep asks before it saves, and what Checks says right after)
  {
    const heard = async (rules, cut) => { const { j } = judgeOf(rules, cut), run = await j.open('f', [chk(day, own)]); return run.hear(0); };
    const [gone, short, long, none, newer] = await Promise.all([heard([atmost(GONE, 5)]), heard([atmost(LAMP, 5)]), heard([atmost(LAMP, 200000)]), heard([]), heard([], ['unknown'])]);
    const at = (r) => [r.says, r.rows.map((x) => (x.own ? '' : '+') + x.says).join()];
    check('judge: a rule about what isn\'t there can\'t be told, and says what is missing', gone.says === 'cant' && /light\.gone/.test(gone.unsure), [at(gone), gone.unsure]);
    check('judge: ... one the scenario breaks fails, by that row alone', at(short).join('|') === 'fail|ok,ok,+broken', at(short));
    check('judge: ... one it keeps passes', at(long).join('|') === 'pass|ok,ok,+ok' && at(none).join('|') === 'pass|ok,ok', [at(long), at(none)]);
    check('judge: ... and a rule this board can\'t read is no pass', newer.says === 'cant', at(newer));
    const { at: fn, j } = judgeOf([]), run = await j.open('f', [chk(day, own)]), was = run.stands();
    fn.list = [atmost(LAMP, 5)];
    check('judge: what was heard stands only until the rules are others', was && !run.stands(), was);
  }
  // ---- one word for one run, whoever asks: a rule on a run by itself (Explore) and in a check held to it (Checks, Keep, Compare, Variations), on
  // scenarios made up at random; and what it was broken by is the entry of the log that made it so
  {
    const rnd = L.sbxRandom(+(process.env.FB_CLAIMS_SEED || 11)), pick = (l) => l[Math.floor(rnd() * l.length)], secs = () => pick([0, 5, 59, 60, 61, 300]);
    const ids = [LAMP, AWAY, MOTION, GONE], rule = () => { const id = pick([LAMP, LAMP, AWAY, GONE]), other = pick(ids.filter((x) => x !== id)); return R(pick([
      { k: 'atmost', id, is: 'on', secs: secs() }, { k: 'apart', id, is: 'on', other, otherIs: 'on', secs: secs() }, { k: 'within', id, is: 'on', other, otherIs: 'on', secs: secs() },
      { k: 'hold', id, other, otherIs: 'on' }, { k: 'times', id: pick([id, AUTO]), is: 'on', how: pick(['eq', 'most', 'least']), n: pick([0, 1, 2]) }])); };
    const steps = () => Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => [set(pick([MOTION, MOTION, AWAY, LAMP]), pick(['on', 'off', 'unavailable'])), wait(pick([1000, 5000, 60000, 61000, 300000]))]).flat();
    const n = +(process.env.FB_CLAIMS || 80), odd = [], words = {}, apart = [];
    await Promise.all(Array.from({ length: n }, async () => {
      const x = rule(), st = steps(), { j } = judgeOf([]), r = await (await j.open('f', [chk(st, [x])])).hear(0), eng = new L.Sandbox(Object.assign({}, o, { items, states: home }));
      for (const s of (await eng.start(), st)) await L.sbxDoStep(eng, s);
      await eng.settle();
      const h = L.hearRule(eng, x), row = r.rows[0];
      words[h.says] = (words[h.says] || 0) + 1;
      if (h.says !== row.says || h.at !== row.at || r.says !== { ok: 'pass', broken: 'fail' }[row.says] && r.says !== row.says) odd.push([x, st.map((s) => s.ms || `${s.id}=${s.state}`).join(' '), h.says, row.says, r.says]);
      if (h.says === 'broken' && h.lid != null) { const e = eng.log.find((y) => y.id === h.lid); if (!e || e.t !== h.at || !L.ruleEnts(x).includes(e.key)) apart.push([x, h, e]); }
      if (h.says === 'cant' && !h.about.length) odd.push([x, 'can\'t be told, for no reason']);
    }));
    check(`judge: of ${n} runs made up at random, a rule by itself and in a check has the same word and the same moment`, !odd.length, odd.slice(0, 3));
    check('judge: ... each word came up', ['ok', 'broken', 'idle', 'cant'].every((w) => words[w] > 0), words);
    check('judge: ... and what is said to have broken it is the entry of the log that did, at that time', !apart.length, apart.slice(0, 2));
  }
  // ---- ... also where another entry shares its moment, or it takes two to break it: the one that completed it, never the one before
  {
    const { j } = judgeOf([]), by = async (x, steps) => { const r = await (await j.open('f', [chk(steps, [x])])).hear(0), e = r.log.find((y) => y.id === r.rows[0].lid); return `${r.rows[0].says} ${e && e.key} ${e && e.to}`; };
    const apart = R({ k: 'apart', id: LAMP, is: 'on', other: AWAY, otherIs: 'on', secs: 0 }), hold = R({ k: 'hold', id: LAMP, other: AWAY, otherIs: 'on' });
    const got = [await by(apart, [set(AWAY, 'on'), set(MOTION, 'on'), wait(1000)]), await by(apart, [set(MOTION, 'on'), set(AWAY, 'on'), wait(1000)]), await by(atmost(LAMP, 5), [set(MOTION, 'on'), wait(1000), set(LAMP, 'off'), set(LAMP, 'on'), wait(30000)]), await by(hold, [set(AWAY, 'on'), set(MOTION, 'on'), wait(1000)])];
    check('judge: ... of two in one moment too: what completed it, not what came before it', got.join() === `broken ${LAMP} on,broken ${AWAY} on,broken ${LAMP} on,broken ${LAMP} on`, got);
  }
  // ---- a search that looks for a way to break two rules, one of them about a light that isn't there
  {
    const goal = (x, key) => ({ key, kind: 'rule', x, goal: L.seekRule(x), sets: L.seekSets(x, home) }), x5 = atmost(LAMP, 5), gone = atmost(GONE, 5), lots = atmost(LAMP, 864e5 * 3 / 1000);
    const ex = L.reachNew([AUTO], [goal(x5, 'short'), goal(gone, 'gone'), goal(lots, 'long')]);
    await L.sbxReach(() => new L.Sandbox(Object.assign({}, o, { items, states: home })), ex, { budget: 6000, tz: TZ });
    const got = Object.fromEntries(L.reachResult(ex).goals.map((g) => [g.key, g])), sum = (t) => t.ok + t.broken + t.idle + t.cant;
    check('judge: a rule that isn\'t about anything here was judged in none of the scenarios, and why is said', !got.gone.found && got.gone.told.cant === ex.tried && sum(got.gone.told) === ex.tried && Object.keys(got.gone.told.about).join() === `${GONE}|gone`, got.gone.told);
    check('judge: ... the others were judged in all of them, and a way to break the one that can be is found', !!got.short.found && got.short.told.broken > 0 && sum(got.short.told) === ex.tried && !got.long.found && got.long.told.ok > 0 && !got.long.told.cant, [got.short.told, got.long.told]);
    // (exactly as long as is allowed, and a moment longer: neither is "it didn't come up")
    const at = async (ms) => { const eng = new L.Sandbox(Object.assign({}, o, { items, states: home })); await eng.start(); await L.sbxDoStep(eng, wait(ms)); return L.hearRule(eng, gone).says; };
    check('judge: ... nor in one that ends just as its time is up', (await at(5000)) === 'cant' && (await at(5001)) === 'cant', null);
  }
})();
