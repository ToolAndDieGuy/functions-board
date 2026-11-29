// Template Studio (0.17.0): the catalogue of what Home Assistant's templates have, and the words for every entry.
// Run: node --test tests/tpl.test.js. The catalogue is generated from Home Assistant (scripts/gen_template_catalog.py);
// this holds the words to it, so the studio never meets a function it can't explain.
const lib = require('./lib/board-lib');
const { TPL_CATALOG, TPL_WORDS, tplWord } = lib;
const { check } = require('./lib/check');

{
  const kinds = ['globals', 'filters', 'tests'];
  check('the catalogue has Home Assistant\'s globals, filters and tests (hundreds of them)', kinds.every((k) => Object.keys(TPL_CATALOG[k]).length > 40),
    kinds.map((k) => Object.keys(TPL_CATALOG[k]).length));
  const missing = kinds.flatMap((k) => Object.keys(TPL_CATALOG[k]).filter((n) => !tplWord(k, n)).map((n) => k + ':' + n));
  check('every global, filter and test in the catalogue has words', missing.length === 0, missing);
  const have = new Set([...Object.keys(TPL_CATALOG.globals), ...Object.keys(TPL_CATALOG.filters)]);
  const stray = Object.keys(TPL_WORDS.en).filter((k) => (k.startsWith('test:') ? !TPL_CATALOG.tests[k.slice(5)] : !have.has(k)));
  check('every entry of the words is something the catalogue has', stray.length === 0, stray);
  check('a test has its own words: float as a test is "is a number with decimals", as a filter the number itself',
    tplWord('tests', 'float') === 'is a number with decimals' && /^the value as a number/.test(tplWord('filters', 'float')));
  check('the catalogue knows what a limited template may use: states is out, float is in',
    TPL_CATALOG.globals.states.limited === false && TPL_CATALOG.filters.float.limited === true && TPL_CATALOG.filters.float.ha === true && TPL_CATALOG.filters.join.ha === false);
}

// ---- the explainer, on trees Home Assistant's own Jinja made (tests/tpl/parsed.json, from tests/tpl/corpus.json;
// tests/tpl/test_probes.py checks they're what the parser makes now)
const PARSED = require('./tpl/parsed.json');
const { tplExplain, tplSteps, tplProbes, tplProbeRead, tplProbeOne, TPL_MARK_A, TPL_MARK_B } = lib;
const NAMES = { 'sensor.kitchen_temp': 'Kitchen temperature', 'binary_sensor.door': 'Front door' };
const ex = (k) => tplExplain(PARSED[k], { nameOf: (id) => NAMES[id] });
const flat = (k) => tplSteps(ex(k).steps);
{
  const bad = [];
  for (const k of Object.keys(PARSED)) {
    let e;
    try { e = ex(k); } catch (err) { bad.push([k, String(err)]); continue; }
    const steps = tplSteps(e.steps);
    if (!e.ok || !e.summary || !steps.length) bad.push([k, 'empty']);
    steps.forEach((s) => {
      if (!s.text || /\{[a-z]+\}|undefined|\[object/.test(s.text)) bad.push([k, s.text]);
      if (s.probe && !(s.span && PARSED[k].source.slice(s.span[0], s.span[1]).trim())) bad.push([k, 'probe without text', s.id]);
    });
  }
  check('0.17.0 every template of the corpus is explained: every step has words, none with a hole, every value to show has its text', bad.length === 0, bad);

  const num = ex('number');
  check('0.17.0 a value with filters is explained from the inside out, each filter a step of its own with a value to show',
    num.summary === 'Gives the state of Kitchen temperature (sensor.kitchen_temp), then as a number (0 when it can\'t be read as one), then rounded to one decimal place.'
    && JSON.stringify(flat('number').filter((s) => s.probe).map((s) => s.code)) === JSON.stringify(["states('sensor.kitchen_temp') | float(0) | round(1)", "states('sensor.kitchen_temp')", '| float(0)', '| round(1)']), [num.summary, flat('number').map((s) => s.code)]);
  check('0.17.0 a filter in a sum shows what it applies to: (a + b) / 2 | round(1) rounds only the 2',
    /divided by \(2, then rounded to one decimal place\)/.test(ex('precedence').summary), ex('precedence').summary);
  const co = flat('count_on');
  check('0.17.0 a name set before is known, so its value shows; the test inside select is said in words',
    co.some((s) => s.text === 'then keeping each one that has the state “on”') && co.some((s) => s.text === 'Writes n (set above)' && s.probe), co.map((s) => s.text));
  check('0.17.0 an if reads as a clause, with the entity\'s name: "If Front door (binary_sensor.door) is “on”:"',
    flat('if_elif')[0].text === 'If Front door (binary_sensor.door) is “on”:' && flat('if_elif').some((s) => s.kind === 'elif') && flat('if_elif').some((s) => s.kind === 'else'), flat('if_elif').map((s) => s.text));
  const tr = flat('trigger');
  check('0.17.0 what\'s known only when it runs (trigger) is said, and not rendered now', tr.every((s) => !s.probe) && tr.some((s) => s.run) && /the new state/.test(tr[0].text), tr.map((s) => [s.text, s.probe, s.run]));
  const nl = flat('names_loop');
  check('0.17.0 inside a loop nothing is rendered on its own (the loop\'s names have no value outside it); the list it goes through is',
    nl[0].kind === 'for' && nl[0].probe && nl.filter((s) => s.depth > 0).every((s) => !s.probe), nl.map((s) => [s.text, s.probe]));
  check('0.17.0 inside a macro nothing is rendered on its own', flat('macro').filter((s) => s.depth > 0).every((s) => !s.probe));
  check('0.17.0 plain text is said as text, with nothing to render', flat('plain').length === 1 && flat('plain')[0].kind === 'text' && !tplProbes(PARSED.plain, ex('plain').steps).length);
  check('0.17.0 a state object is named by its entity: "when the state of sensor.t last changed"', flat('time').some((s) => /when the state of sensor\.t last changed/.test(s.text)));

  // the values: one render per place in the template, each after the statements before it
  const pr = tplProbes(PARSED.set_after, ex('set_after').steps);
  const src = PARSED.set_after.source;
  check('0.17.0 values are taken after the statements before them: the first render starts the template, the next after "set t"',
    pr.length === 4 && pr[0].template.startsWith(TPL_MARK_A) && pr[1].template.startsWith("{% set t = states('sensor.t') | float(0) %}" + TPL_MARK_A)
    && pr[0].template.includes("{% set fb__v0 = (states('sensor.t') | float(0)) %}") && pr.every((p) => p.template.endsWith(TPL_MARK_B)), pr.map((p) => p.template.slice(0, 80)));
  const one = tplProbeOne(PARSED.set_after, pr[0], pr[0].ids[1]);
  check('0.17.0 one value alone, when a render fails', one && one.startsWith(TPL_MARK_A) && (one.match(/fb__v/g) || []).length > 0 && !one.includes(pr[0].items[0].code + ') %}{% set'), one);
  const back = tplProbeRead('whatever came before' + TPL_MARK_A + '{"s1": ["float", "21.5"], "s2": ["str", "on"]}' + TPL_MARK_B);
  check('0.17.0 what comes back is read between the marks, whatever came before', back && back.s1.type === 'float' && back.s1.text === '21.5' && back.s2.text === 'on' && tplProbeRead('no marks') === null, back);
  check('0.17.0 parts the corpus has are where the parser put them', src.slice(pr[0].anchor).startsWith('{% set t'));
}

// ---- the traps (each held to Home Assistant's core in tests/tpl/test_traps.py)
{
  const { tplTraps, tplFix } = lib;
  const opts = (k) => ({ limited: k === 'trap_limited', exists: (id) => id !== 'sensor.nope' });
  const want = {
    trap_filter_binds: 'filter_binds', trap_no_default: 'no_default', trap_no_default_fn: 'no_default', trap_text_vs_number: 'text_vs_number',
    trap_text_eq_number: 'text_eq_number', trap_states_dot: 'states_dot', trap_states_dot_attr: 'states_dot', trap_not_a_list: 'not_a_list',
    trap_not_a_list_item: 'not_a_list', trap_all_states: 'all_states', trap_unknown: 'unknown', trap_immutable: 'immutable', trap_limited: 'limited', trap_no_entity: 'no_entity',
  };
  const missed = Object.entries(want).filter(([k, id]) => !tplTraps(PARSED[k], opts(k)).some((t) => t.id === id));
  check('0.17.0 each trap is found in the template made to show it', missed.length === 0, missed);
  const fixed = (k, id) => { const t = tplTraps(PARSED[k], opts(k)).find((x) => x.id === id); return t && t.fix ? tplFix(PARSED[k].source, t.fix.edits) : null; };
  check('0.17.0 a fix changes only its own text: the sum is put in brackets, nothing else moves',
    fixed('trap_filter_binds', 'filter_binds') === "{{ ((states('sensor.a') | float(0) + states('sensor.b') | float(0)) / 2) | round(1) }}", fixed('trap_filter_binds', 'filter_binds'));
  check('0.17.0 fixes: a default for float, | list before count, states() for states.x.y.state, set ns.c for ns.update',
    fixed('trap_no_default', 'no_default') === "{{ states('sensor.u') | float(0) + 1 }}" && fixed('trap_not_a_list', 'not_a_list') === "{{ states.light | selectattr('state', 'eq', 'on') | list | count }}"
    && fixed('trap_states_dot', 'states_dot') === "{{ states('sensor.gone') }}"
    && fixed('trap_immutable', 'immutable') === '{% set ns = namespace(c=0) %}{% for s in states.light %}{% set ns.c = ns.c + 1 %}{% endfor %}{{ ns.c }}');
  const stray = Object.keys(PARSED).filter((k) => !k.startsWith('trap_')).map((k) => [k, tplTraps(PARSED[k], opts(k)).map((t) => t.id)])
    .filter(([k, ids]) => JSON.stringify(ids) !== JSON.stringify({ precedence: ['filter_binds'], attrs: ['states_dot'] }[k] || []));
  check('0.17.0 no trap where there is none (the corpus\'s other templates)', stray.length === 0, stray);
  const sev = tplTraps(PARSED.trap_text_vs_number, {});
  check('0.17.0 errors come first, with their place and words', sev[0].sev === 'error' && sev[0].span && /can\'t be compared with a number/.test(sev[0].text), sev);
}
