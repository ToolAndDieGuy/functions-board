// The templates of simulated runs (0.39.0b12, lib/sandbox/render.js): what is asked at one time goes together, the same question
// is asked once, and what may read something else than it seems to is always asked.
const lib = require('./lib/board-lib');
const { check } = require('./lib/check');
const { Renders, tplReads, tplVarParts, sbxRewrite } = lib;

// an engine as Renders sees one: what it has, what it changed, its clock
const at = (states, changed = {}, now = 1000) => ({ now, get: (id) => { const s = changed[id] || states[id]; return s ? { state: s, attributes: { friendly_name: id, level: 5 }, last_changed: 'c' + now, last_updated: 'u' + now } : null; }, changed: new Map(Object.entries(changed)) });
function make(answer = (text) => ({ r: text.length })) {
  const said = [], waiting = [];
  const R = new Renders({ ask: async (m) => { said.push(m); return { rows: m.items.map((x) => answer(m.templates[x.t], x.v)) }; }, soon: (fn) => waiting.push(fn), nap: async () => { R.naps = (R.naps || 0) + 1; } });
  R.go = async () => { while (waiting.length) { waiting.splice(0).forEach((f) => f()); await new Promise((r) => setImmediate(r)); } };
  return { R, said };
}

(async () => {
  // ---- asked together
  {
    const { R, said } = make(), a = at({ 'sensor.a': '1', 'sensor.b': '2' });
    const all = [1, 2, 3].map((n) => R.render(`{{ states('sensor.a') | float + ${n} }}`, {}, a)).concat(R.render("{{ states('sensor.a') | float + 1 }}", { x: 1 }, at({ 'sensor.a': '9' })));
    await R.go();
    const got = await Promise.all(all);
    check('0.39.0b12 what is asked at one time goes in one message, each text once in it', said.length === 1 && said[0].items.length === 4 && said[0].templates.length === 3 && got.every((r) => r.ok), said.map((m) => [m.items.length, m.templates.length]));
    check('0.39.0b12 ... each with the states it names, and no variable it doesn\'t', Object.keys(said[0].items[0].v.fb_s).join() === 'sensor.a' && !('x' in said[0].items[3].v) && said[0].items[3].v.fb_s['sensor.a'].state === '9', said[0].items[3]);
  }
  // ---- asked once
  {
    const { R, said } = make(), T = "{{ states('sensor.a') | float > 3 }}", n = () => said.reduce((x, m) => x + m.items.length, 0);
    const ask = async (t, v, e) => { const p = R.render(t, v, e); await R.go(); return p; };
    await ask(T, {}, at({ 'sensor.a': '1' }, {}, 1000));
    await ask(T, {}, at({ 'sensor.a': '1', 'sensor.z': '5' }, { 'sensor.z': '6' }, 9000));
    check('0.39.0b12 the same question isn\'t asked twice, whatever else changed meanwhile and whenever it is', n() === 1, n());
    await ask(T, {}, at({ 'sensor.a': '2' }));
    check('0.39.0b12 ... another state of what it names is another question', n() === 2, n());
    const two = [R.render(T, {}, at({ 'sensor.a': '7' })), R.render(T, {}, at({ 'sensor.a': '7' }))];
    await R.go(); await Promise.all(two);
    check('0.39.0b12 ... two at the same moment are one', n() === 3, n());
    const C = "{{ now().hour > 6 and is_state('sensor.a', '1') }}", c0 = n();
    await ask(C, {}, at({ 'sensor.a': '1' }, {}, 1000)); await ask(C, {}, at({ 'sensor.a': '1' }, {}, 2000)); await ask(C, {}, at({ 'sensor.a': '1' }, {}, 2000));
    check('0.39.0b12 one that asks for the time is another question at another time', n() - c0 === 2, n() - c0);
    const L = "{{ states.sensor.a.last_changed }}", l0 = n();
    await ask(L, {}, at({ 'sensor.a': '1' }, {}, 1000)); await ask(L, {}, at({ 'sensor.a': '1' }, {}, 2000));
    check('0.39.0b12 ... and one that asks when it last changed, when that is another', n() - l0 === 2, n() - l0);
    const V = '{{ trigger.to_state.state }}', trig = (state, when) => ({ trigger: { platform: 'state', to_state: { state, last_changed: when, attributes: { a: 1 } } } }), v0 = n();
    await ask(V, trig('on', 1), at({})); await ask(V, trig('on', 2), at({})); await ask(V, trig('off', 2), at({}));
    check('0.39.0b12 of a variable, what the template reads of it counts, and nothing else', n() - v0 === 2, n() - v0);
    const W = '{{ trigger.to_state }}', w0 = n();
    await ask(W, trig('on', 1), at({})); await ask(W, trig('on', 2), at({}));
    check('0.39.0b12 ... one written whole counts whole', n() - w0 === 2, n() - w0);
  }
  // ---- what can't be told to read only that is always asked, with all the sandbox changed
  {
    const loose = ["{{ states(x) }}", "{{ states.light | list | count }}", "{{ expand('group.a') | list }}", "{{ area_entities('hall') | select('is_state', 'on') | list }}", "{{ ['light.a'] | map('states') | list }}", "{{ [1, 2] | random }}", "{{ states['light.' ~ x].state }}",
      "{% from 'tools.jinja' import f %}{{ f() }}", "{{ closest('zone.home') }}", "{{ states.light.a }}", "{% for s in states %}{{ s }}{% endfor %}", "{{ device_attr('x', 'name') }}", "{{ 'x' | area_name }}"];
    const tight = ["{{ states('sensor.a') }}", "{{ is_state('light.a', ['on', 'off']) and now() > today_at('10:00') }}", "{{ state_attr('light.a', 'brightness') | int(0) * 2 }}", "{{ states.light.a.state == 'on' }}", "{{ x.split(',')[0] | trim }}", "{% set n = namespace(c=0) %}{{ n.c }}", "{{ iif(is_state('light.a', 'on'), 'a', 'b') }}",
      "{{ (as_timestamp(now()) - as_timestamp(states.light.a.last_changed)) | int }}", "{{ (states('sensor.a') | float(0) + 1) | round(1) }}"];
    check('0.39.0b12 one that may read more than it names is told apart', loose.every((t) => tplReads(t).loose), loose.filter((t) => !tplReads(t).loose));
    check('0.39.0b12 ... and one that reads only what it names is not taken for one', tight.every((t) => !tplReads(t).loose), tight.filter((t) => tplReads(t).loose));
    const { R, said } = make(), e = at({ 'light.a': 'on' }, { 'light.b': 'on', 'light.c': 'off' });
    for (let i = 0; i < 2; i++) { const p = R.render("{{ states.light | selectattr('state', 'eq', 'on') | list | count }}", { y: 1 }, e); await R.go(); await p; }
    check('0.39.0b12 ... it is asked each time, with every state the sandbox changed and every variable', said.length === 2 && Object.keys(said[0].items[0].v.fb_s).sort().join() === 'light.b,light.c' && said[0].items[0].v.y === 1, said[0]);
  }
  {
    const said = [], home = { 'light.a': { state: 'off', attributes: {} }, 'light.b': { state: 'on', attributes: {} } }, was = { state: 'on', attributes: {} };
    const R = new Renders({ ask: async (m) => { said.push(m); return { rows: m.items.map(() => ({ r: 1 })) }; }, soon: (f) => setImmediate(f), nap: async () => {}, home: () => home });
    await R.render('{{ states.light | list | count }}', {}, { now: 1, changed: new Map(), real: { 'light.a': was, 'light.b': home['light.b'] }, get: (id) => ({ 'light.a': was })[id] || home[id] });
    check('0.39.0b12 ... and with every state it started from that the home doesn\'t have now (a saved check\'s own)', Object.keys(said[0].items[0].v.fb_s).join() === 'light.a' && said[0].items[0].v.fb_s['light.a'].state === 'on', said[0].items[0].v.fb_s);
  }
  // ---- answers
  {
    const { R, said } = make((t) => (/bad/.test(t) ? { e: 'TypeError: no' } : { r: { list: [1] } }));
    const go = async (t) => { const p = R.render(t, {}, at({})); await R.go(); return p; };
    const a = await go('{{ {"list": [1]} }}'); a.value.list.push(2);
    const b = await go('{{ {"list": [1]} }}'), c = await go('{{ bad }}'), c2 = await go('{{ bad }}');
    check('0.39.0b12 a value handed out can be changed without changing the next one\'s; an error is an answer too', b.value.list.length === 1 && !c.ok && c.err === 'TypeError: no' && !c2.ok && said.length === 2, [b, c, said.length]);
    let up = false;
    const S = new Renders({ ask: async (m) => { if (!up) throw new Error('timeout'); return { rows: m.items.map(() => ({ r: 1 })) }; }, soon: (f) => setImmediate(f), nap: async () => {} });
    const x = await S.render('{{ 1 }}', {}, at({}));
    up = true;
    const y = await S.render('{{ 1 }}', {}, at({}));
    check('0.39.0b12 no answer at all isn\'t kept: it is asked again', !x.ok && x.err === 'timeout' && y.ok && y.value === 1, [x, y]);
  }
  // ---- 0.39.0b13 (an outside audit): what a value means is part of the question: the zone it is told in, its unit, the places it is shown to
  {
    const { R, said } = make(), n = () => said.reduce((x, m) => x + m.items.length, 0);
    const eng = (tz, unit, dp, state = '20.126') => ({ now: 5, tz, get: (id) => (id === 'sensor.a' ? { state, attributes: { unit_of_measurement: unit }, last_changed: 'c', last_updated: 'u' } : null), changed: new Map(), o: { prec: () => dp } });
    const ask = async (t, e) => { const n0 = n(), p = R.render(t, {}, e); await R.go(); await p; return n() - n0; };
    const HOUR = '{{ now().hour == 4 }}', SAME = "{{ as_local(as_datetime('2026-01-12T09:50:00Z')).hour }}", N = 'America/New_York';
    const z = [await ask(HOUR, eng(N)), await ask(HOUR, eng(N)), await ask(HOUR, eng('UTC')), await ask(HOUR, eng(N)), await ask(SAME, eng(N)), await ask(SAME, eng('UTC'))];
    check('0.39.0b13 (C01) the same template in another time zone is another question, whether or not it asks for the time', z.join() === '1,0,1,0,1,1', z);
    const both = [R.render(HOUR + ' ', {}, eng(N)), R.render(HOUR + ' ', {}, eng('UTC'))], s0 = said.length;
    await R.go(); await Promise.all(both);
    check('0.39.0b13 (C01) ... each message says the zone it is of', said.slice(s0).map((m) => m.tz).sort().join() === `${N},UTC`, said.slice(s0).map((m) => m.tz));
    const S1 = "{{ states('sensor.a', with_unit=True) }}", W = "{{ states('sensor.a') }}";
    const f = [await ask(S1, eng(N, '°C', 1)), await ask(S1, eng(N, '°C', 1)), await ask(S1, eng(N, '°F', 1)), await ask(S1, eng(N, '°F', 2)), await ask(W, eng(N, '°C', 1)), await ask(W, eng(N, '°F', 2))];
    check('0.39.0b13 (C04) a state asked for as it is shown is another question in another unit, or shown to other places; one asked for as it is isn\'t', f.join() === '1,0,1,1,1,0', f);
    const told = said.flatMap((m) => m.items.map((i) => [m.templates[i.t], i.v.fb_s['sensor.a']])).filter(([, s]) => s);
    check('0.39.0b13 (C04) ... and goes with how many places it is shown to', told.filter(([t]) => /with_unit/.test(t)).map(([, s]) => s.dp).join() === '1,1,2' && told.filter(([t]) => !/with_unit/.test(t)).every(([, s]) => !('dp' in s)), told);
    const ways = ["{{ states('sensor.a', True) }}", "{{ states('sensor.a', rounded=True) }}", "{{ 'sensor.a' | states(with_unit=True) }}", '{{ states.sensor.a.state_with_unit }}', "{{ ['sensor.a'] | map('states', True) | list }}"];
    check('0.39.0b13 (C04) ... however it is asked', ways.every((t) => tplReads(t).shown) && !["{{ states('sensor.a') | float }}", '{{ states.sensor.a.state }}', "{{ 'rounded' if is_state('light.a', 'on') }}"].slice(0, 2).some((t) => tplReads(t).shown), ways.filter((t) => !tplReads(t).shown));
    // the answer of a home that has moved to another zone is none, and isn't kept
    let moved = true;
    const M = new Renders({ ask: async (m) => ({ rows: m.items.map(() => (moved ? { e: 'x', why: 'zone', late: true } : { r: 4 })) }), soon: (g) => setImmediate(g), nap: async () => {} }), m1 = await M.render(HOUR, {}, eng(N));
    moved = false;
    const m2 = await M.render(HOUR, {}, eng(N));
    check('0.39.0b13 (C01) told that the home\'s zone is another now, it says so, and asks again', !m1.ok && /time zone/.test(m1.err) && m2.ok && m2.value === 4, [m1, m2]);
  }
  // ---- lists
  {
    const rw = (t) => sbxRewrite(t).text;
    check('0.39.0b12 is_state, states and their like named in quotes for each of a list read the sandbox', rw("{{ ['light.a'] | select('is_state', 'on') | list }}") === "{{ ['light.a'] | select('apply', fb_is_state, 'on') | list }}" && /map\('apply', fb_states\)/.test(rw("{{ x | map('states') }}"))
      && /reject\('apply', fb_has_value\)/.test(rw("{{ x | reject('has_value') }}")) && /selectattr\('entity_id', 'apply', fb_is_state, 'on'\)/.test(rw("{{ x | selectattr('entity_id', 'is_state', 'on') }}")), rw("{{ ['light.a'] | select('is_state', 'on') | list }}"));
    check('0.39.0b12 ... and nothing else named there does', rw("{{ x | map('upper') | select('in', ['states']) | map(attribute='state') }}") === "{{ x | map('upper') | select('in', ['states']) | map(attribute='state') }}", rw("{{ x | map('upper') | select('in', ['states']) | map(attribute='state') }}"));
    check('0.39.0b12 the parts of a variable a template reads: the end of each path, as far as it goes', JSON.stringify(tplVarParts("{{ a.b.c + a['d'] }} {{ a.b.get('x') }}", 'a', { b: { c: 1, x: 2 }, d: 3 })) === JSON.stringify([['/b/c', 1], ['/d', 3], ['/b', { c: 1, x: 2 }]]), tplVarParts("{{ a.b.c + a['d'] }} {{ a.b.get('x') }}", 'a', { b: { c: 1, x: 2 }, d: 3 }));
  }
})();
