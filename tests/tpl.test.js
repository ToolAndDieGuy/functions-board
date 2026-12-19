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
  check('0.37.0 a list of states is "one of" them; a function inside another is said by its name, its words kept for the outer one',
    /is one of “on”, “unavailable”\.$/.test(ex('is_state_list').summary) && /^Gives min\(max\(.*, 2\), 30\): the smallest of the values\.$/.test(ex('nested_fn').summary), [ex('is_state_list').summary, ex('nested_fn').summary]);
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
  const opts = (k) => ({ limited: k.startsWith('trap_limited'), exists: (id) => id !== 'sensor.nope' });
  const want = {
    trap_filter_binds: 'filter_binds', trap_no_default: 'no_default', trap_no_default_fn: 'no_default', trap_text_vs_number: 'text_vs_number',
    trap_text_eq_number: 'text_eq_number', trap_text_math: 'text_math', trap_text_math_mul: 'text_math', trap_states_dot: 'states_dot', trap_states_dot_attr: 'states_dot', trap_not_a_list: 'not_a_list',
    trap_not_a_list_item: 'not_a_list', trap_all_states: 'all_states', trap_unknown: 'unknown', trap_immutable: 'immutable', trap_limited: 'limited', trap_limited_test: 'limited', trap_no_entity: 'no_entity',
    trap_attr_math: 'attr_math', trap_attr_cmp: 'attr_math', trap_default_none: 'default_none', trap_map_default: 'map_default', trap_last_changed: 'last_changed',
  };
  const missed = Object.entries(want).filter(([k, id]) => !tplTraps(PARSED[k], opts(k)).some((t) => t.id === id));
  check('0.17.0 each trap is found in the template made to show it', missed.length === 0, missed);
  const fixed = (k, id) => { const t = tplTraps(PARSED[k], opts(k)).find((x) => x.id === id); return t && t.fix ? tplFix(PARSED[k].source, t.fix.edits) : null; };
  // (0.37.3, N50) a template written with Windows line endings: Home Assistant's Jinja reads them as \n, the places are
  // in that text, and a fix is made on it (so nothing lands a character off per line)
  check('0.37.3 N50 a template with CRLF line endings: the parse gives it with \\n, and a fix lands where it should', !/\r/.test(PARSED.trap_crlf.source)
    && fixed('trap_crlf', 'no_default') === "line one\n{{ states('sensor.u') | float(0) + 1 }}\nline three", fixed('trap_crlf', 'no_default'));
  check('0.17.0 a fix changes only its own text: the sum is put in brackets, nothing else moves',
    fixed('trap_filter_binds', 'filter_binds') === "{{ ((states('sensor.a') | float(0) + states('sensor.b') | float(0)) / 2) | round(1) }}", fixed('trap_filter_binds', 'filter_binds'));
  check('0.17.0 fixes: a default for float, | list before count, states() for states.x.y.state, set ns.c for ns.update',
    fixed('trap_no_default', 'no_default') === "{{ states('sensor.u') | float(0) + 1 }}" && fixed('trap_not_a_list', 'not_a_list') === "{{ states.light | selectattr('state', 'eq', 'on') | list | count }}"
    && fixed('trap_states_dot', 'states_dot') === "{{ states('sensor.gone') }}"
    && fixed('trap_immutable', 'immutable') === '{% set ns = namespace(c=0) %}{% for s in states.light %}{% set ns.c = ns.c + 1 %}{% endfor %}{{ ns.c }}');
  const stray = Object.keys(PARSED).filter((k) => !k.startsWith('trap_')).map((k) => [k, tplTraps(PARSED[k], opts(k)).map((t) => t.id)])
    .filter(([k, ids]) => JSON.stringify(ids) !== JSON.stringify({ precedence: ['filter_binds'], attrs: ['states_dot'], time: ['last_changed'] }[k] || []));
  check('0.17.0 no trap where there is none (the corpus\'s other templates)', stray.length === 0, stray);
  check('0.37.0 fixes: an attribute as a number before a sum or a comparison, default for none too, a default inside map',
    fixed('trap_attr_math', 'attr_math') === "{{ state_attr('light.porch', 'color_temp') | float(0) / 2 }}" && fixed('trap_attr_cmp', 'attr_math') === "{{ state_attr('light.porch', 'color_temp') | float(0) > 100 }}"
    && fixed('trap_default_none', 'default_none') === "{{ state_attr('light.porch', 'color_temp') | default(5, true) + 1 }}"
    && fixed('trap_map_default', 'map_default') === "{{ [states('sensor.a'), states('sensor.u')] | map('float', 0) | sum }}" && fixed('trap_last_changed', 'last_changed') === null);
  const sev = tplTraps(PARSED.trap_text_vs_number, {});
  check('0.17.0 errors come first, with their place and words', sev[0].sev === 'error' && sev[0].span && /can\'t be compared with a number/.test(sev[0].text), sev);
}

// ---- the blocks (lib/tpl/blocks.js): a spec in the person's terms, compiled as Home Assistant's own idioms, and read
// back from the tree Home Assistant's Jinja makes (tests/tpl/presets.json; tests/tpl/test_blocks.py renders them)
const PRESETS = require('./tpl/presets.json');
const { tplCompile, tplCleanSpec, tplDecompile } = lib;
{
  const c = (spec) => tplCompile(spec);
  check('0.17.0 blocks: a count of the label\'s that are on is Home Assistant\'s idiom, a number',
    c(PRESETS.count_open_label.spec).state === "{{ expand(label_entities('windows')) | selectattr('state', 'eq', 'on') | list | count }}" && c(PRESETS.count_open_label.spec).type === 'number');
  const cv = c(PRESETS.compare_value.spec);
  check('0.17.0 blocks: a value that can be none is compared only when it\'s there, and is unavailable when it can\'t be told',
    cv.state === "{% set value = states('sensor.t2') | float(none) %}{{ value is not none and value > 22 }}" && cv.availability === "{{ has_value('sensor.t2') }}" && cv.type === 'bool', cv);
  const cz = c(PRESETS.compare_value_zero.spec);
  check('0.17.0 blocks: counted as 0 when it can\'t be told, it is compared at once, with no availability',
    cz.state === "{{ states('sensor.t3') | float(0) < 1 }}" && cz.availability === null, cz);
  const av = c(PRESETS.average_area.spec).state;
  check('0.17.0 blocks: an average leaves out what isn\'t a number, is none of nothing, and rounds none to none',
    av.includes("map('float', none) | reject('none') | list | average(default=none) | round(1, default=none)"), av);
  check('0.17.0 blocks: a sum is 0 of nothing, so it rounds without a default; the lowest of nothing is none',
    c(PRESETS.sum_skip.spec).state.endsWith('| sum | round(2) }}') && c(PRESETS.min.spec).state.endsWith('| min | default(none) }}'));
  const nm = c(PRESETS.names_empty.spec).state;
  check('0.17.0 blocks: names are sorted, cut to the 255 characters a state can hold, and say the text for none',
    nm.includes("| map(attribute='name') | sort | join(', ') | truncate(255, true, '…', 0)) or 'All closed' }}"), nm);
  check('0.17.0 blocks: a quote or a backslash in a name is written as Jinja reads it', c(PRESETS.quote_in_label.spec).state.includes("label_entities('it\\'s \\\\ here')"));
  const cl = tplCleanSpec({ src: { by: 'entities', ids: ['light.a', 'bad id', 'light.a', 7] }, combine: 'count', state: 'on', cmp: { op: 'gt', value: '0' }, missing: 'zero', round: 2 });
  check('0.17.0 blocks: a spec is cleaned: bad and repeated ids out, a count over 0 is "any", 0 only for numbers, no rounding a yes or no',
    JSON.stringify(cl) === JSON.stringify({ src: { by: 'entities', ids: ['light.a'] }, combine: 'any', state: ['on'], missing: 'skip' }), cl);
  // (0.37.0) an attribute is named as its integration named it
  const sp = (attr) => tplCleanSpec({ src: { by: 'entity', id: 'sensor.x', attr } }).src.attr;
  check('0.37.0 blocks: an attribute with a space, a hyphen or an accent is kept and quoted; one with a dot or a line break is not',
    sp('Battery Level') === 'Battery Level' && sp('last-seen') === 'last-seen' && sp('température') === 'température' && sp('a.b') === undefined && sp('a\nb') === undefined && sp('   ') === undefined
    && c(PRESETS.attr_spaced.spec).state === "{{ state_attr('light.porch', 'Battery Level') | float(none) }}"
    && c(PRESETS.attr_hyphen_cond.spec).state === "{{ is_state_attr('light.porch', 'last-seen', 'today') }}"
    && c(PRESETS.path_spaced.spec).state.includes("_src.get('air quality')") && c(PRESETS.path_spaced.spec).state.includes("_src.get('pm-25')"), [sp('Battery Level'), c(PRESETS.path_spaced.spec).state]);
  const one = tplCleanSpec({ src: { by: 'entity', id: 'sensor.x' }, combine: 'sum' });
  const dom = tplCleanSpec({ src: { by: 'domain', domain: 'light' }, only: { domain: 'switch', dc: 'outlet' } });
  check('0.17.0 blocks: one entity is its value, unavailable when it can\'t be told; a domain is narrowed only by device class',
    one.combine === 'value' && one.missing === 'unavailable' && JSON.stringify(dom.only) === '{"dc":"outlet"}', [one, dom]);
}
{
  // (a trigger-based helper is YAML: it isn't read back from a helper's templates)
  // (0.37.0rc3: a set's attribute, an attribute among several things and a path into one are read back too; a preset
  // with `reads: false` would be one that isn't)
  const back = Object.entries(PRESETS).filter(([, p]) => !p.yaml && p.reads !== false).map(([k, p]) => {
    const got = tplDecompile(PARSED['block_' + k], PARSED['block_' + k + '_avail'] || null);
    return [k, JSON.stringify(got) === JSON.stringify(tplCompile(p.spec).spec), got];
  }).filter((x) => !x[1]);
  check('0.17.0 blocks: every preset is read back from Home Assistant\'s tree of what it compiles to, as the same spec', back.length === 0, back);
  const own = Object.keys(PARSED).filter((k) => !k.startsWith('block_') && !['number', 'fixed_not_a_list'].includes(k) && (tplDecompile(PARSED[k], null) || {}).combine && tplDecompile(PARSED[k], null).combine !== 'message');
  // {{ states('x') }} alone is a sentence of one value, and reads as one
  check('0.17.0 blocks: no other template of the corpus is read as blocks (names unsorted and uncut, a count with words around it)', own.length === 0, own);
  const num = tplDecompile(PARSED.number, null);
  check('0.17.0 blocks: a value written by hand as the blocks write it is read as blocks: float(0) | round(1) is the value, 0 when it can\'t be told, rounded',
    JSON.stringify(num) === JSON.stringify({ src: { by: 'entity', id: 'sensor.kitchen_temp' }, combine: 'value', round: 1, missing: 'zero' }), num);
  const fx = tplDecompile(PARSED.fixed_not_a_list, null);
  check('0.17.0 blocks: so is the lights that are on, counted (the trap\'s fix)', fx && fx.combine === 'count' && fx.src.domain === 'light' && fx.state[0] === 'on', fx);
  const wrong = [
    tplDecompile(PARSED.block_average_unavailable, PARSED.block_value_round_avail), // another entity's availability
    tplDecompile(PARSED.block_all_closed_told, null), // all, told, without its availability
    tplDecompile(PARSED.block_value_round, null), // a value that can be none, without its availability
    tplDecompile(PARSED.block_sum_zero, PARSED.block_average_unavailable_avail), // 0 for what can't be told, and an availability
    tplDecompile(PARSED.block_compare_value_avail, null), // has_value alone
  ];
  check('0.17.0 blocks: a template with an availability the spec wouldn\'t make, or without the one it would, isn\'t read as blocks',
    wrong.every((x) => x === null), wrong);
}

// ---- a template put into an automation (tplPut): the keys the config already uses, a copy, the rest left as it was
{
  const { tplPut } = lib;
  const cfg = { id: '1', alias: 'A', triggers: [{ trigger: 'state', entity_id: 'x' }], conditions: [], actions: [{ action: 'light.turn_on', data: { brightness: "{{ 1 }}" } }] };
  const t = '{{ is_state(\'a\', \'on\') }}';
  const c1 = tplPut(cfg, { as: 'condition' }, t, 'Named');
  const old = { id: '2', trigger: { platform: 'state', entity_id: 'x' }, condition: [], action: [{ service: 'x.y' }] };
  const c2 = tplPut(old, { as: 'trigger' }, t);
  const c3 = tplPut(cfg, { as: 'wait' }, t);
  const c4 = tplPut(cfg, { as: 'variable', name: 'level' }, '{{ 5 }}');
  const c5 = tplPut(cfg, { as: 'replace', path: ['actions', 0, 'data', 'brightness'] }, '{{ 7 }}');
  check('0.17.0 into an automation: a named condition after its own; its old keys kept (trigger, platform); a wait first; a variable; a template replaced in place',
    c1.conditions[0].alias === 'Named' && c1.conditions[0].value_template === t && cfg.conditions.length === 0
    && Array.isArray(c2.trigger) && c2.trigger[1].platform === 'template' && !c2.triggers
    && c3.actions[0].wait_template === t && c3.actions[1].action === 'light.turn_on'
    && c4.variables.level === '{{ 5 }}' && c5.actions[0].data.brightness === '{{ 7 }}' && cfg.actions[0].data.brightness === '{{ 1 }}', [c1, c2, c3, c4, c5]);
  let threw = 0;
  for (const w of [{ as: 'variable', name: 'Bad name' }, { as: 'replace', path: ['actions', 5, 'x'] }, { as: 'replace', path: ['alias'] }]) { try { tplPut(cfg, w, t); } catch (e) { threw++; } }
  check('0.17.0 ... and refuses a bad variable name, a place that\'s gone, and a place that has no template', threw === 3);
  let other = null;
  try { tplPut(cfg, { as: 'replace', path: ['actions', 0, 'data', 'brightness'], was: '{{ 2 }}' }, '{{ 7 }}'); } catch (e) { other = e; }
  check('0.36.5 (D22) a place holding another template than the one picked is refused, not replaced', !!other && tplPut(cfg, { as: 'replace', path: ['actions', 0, 'data', 'brightness'], was: '{{ 1 }}' }, '{{ 7 }}').actions[0].data.brightness === '{{ 7 }}', other && other.message);
}

// ---- 0.36.6 (D34) the templates of a config: only what Home Assistant renders
{
  const { tplFields } = lib;
  const cfg = { alias: 'Says {{ x }} in its name', description: 'Use {{ states("a.b") }} here', fields: { level: { description: '{{ 1 }}', example: '{% if %}' } },
    actions: [{ alias: 'Step {{ y }}', action: 'light.turn_on', data: { brightness: '{{ 10 }}' } }], trigger_variables: { v: '{{ 2 }}' } };
  const fs = tplFields(cfg);
  check('0.36.6 (D34) names, descriptions and a script\'s field definitions aren\'t templates; a step\'s data and trigger variables are (those limited)',
    fs.map((f) => f.template).join('|') === '{{ 10 }}|{{ 2 }}' && fs[1].limited && !fs[0].limited, fs.map((f) => f.path.join('.')));
}
// ---- 0.36.8 (C04) a key named description, alias or fields inside what an action is given is rendered
{
  const { tplFields } = lib;
  const cfg = { alias: 'Bins {{ x }}', description: 'about {{ x }}', actions: [
    { alias: 'step {{ x }}', action: 'calendar.create_event', target: { entity_id: 'calendar.home' }, data: { summary: 'S {{ 1 }}', description: 'D {{ 2 }}' } },
    { action: 'todo.add_item', target: { entity_id: 'todo.list' }, data: { item: 'x', description: '{{ 3 }}' } },
    { action: 'script.say', data: { alias: '{{ 4 }}', fields: '{{ 5 }}' } },
    { variables: { description: '{{ 6 }}' } },
    { event: 'tell', event_data: { description: '{{ 7 }}' } },
  ] };
  const got = tplFields(cfg).map((f) => f.template).join('|');
  check('0.36.8 (C04) a calendar event\'s or a to-do\'s description, an action\'s data named alias or fields, a variable named description, an event\'s data: all found; the automation\'s and the step\'s own names still not',
    got === 'S {{ 1 }}|D {{ 2 }}|{{ 3 }}|{{ 4 }}|{{ 5 }}|{{ 6 }}|{{ 7 }}', got);
}

// ---- the helper a template is saved as (tplHelper): its form for Home Assistant's flow, and the same as YAML
{
  const { tplHelper, tplAction, tplActionRead, tplKindsFor } = lib;
  const yes = tplCompile({ src: { by: 'entity', id: 'input_boolean.filter_due' }, combine: 'logic' });
  const made = tplCompile({ src: { by: 'conds', conds: [['input_boolean.filter_due', 'on']] }, combine: 'logic' });
  const on = tplAction('input_boolean.filter_due', 'turn_on'), off = tplAction('input_boolean.filter_due', 'turn_off');
  const sw = tplHelper(made, { kind: 'switch', name: 'Filter', acts: { turn_on: on, turn_off: off }, uid: 'fb_1' });
  check('0.17.0 a switch: its state is the form\'s value_template and YAML\'s state, its actions Home Assistant\'s own lists',
    sw.domain === 'switch' && sw.flow.value_template === made.state && sw.flow.turn_on[0].action === 'input_boolean.turn_on' && !sw.missing.length
    && /- switch:\n {6}- name: Filter\n {8}unique_id: fb_1\n {8}state: "\{\{ is_state\('input_boolean\.filter_due', 'on'\) \}\}"\n {8}turn_on:\n {10}- action: input_boolean\.turn_on\n {12}target:\n {14}entity_id: input_boolean\.filter_due/.test(sw.yaml), sw.yaml);
  check('0.17.0 ... a switch with no actions says what it lacks; a yes or no can be any of six kinds, a number two', tplHelper(made, { kind: 'switch' }).missing.length === 2
    && tplKindsFor('bool').length === 6 && JSON.stringify(tplKindsFor('number')) === '["sensor","number"]' && !!yes);
  const n = tplHelper(tplCompile({ src: { by: 'entity', id: 'counter.c' } }), { kind: 'number', min: 0, max: 30, step: 1, acts: { set_value: tplAction('counter.c', 'set_value', true) } });
  check('0.17.0 ... a number you can set: its range, and set_value passes the value it\'s given',
    n.flow.min === 0 && n.flow.max === 30 && n.flow.set_value[0].data.value === '{{ value }}' && /set_value:\n {10}- action: counter\.set_value/.test(n.yaml), n.yaml);
  const rem = tplHelper(tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'remember', to: 'on' }), { name: 'Door last opened', uid: 'fb_2' });
  check('0.17.0 ... remembering is a trigger-based template, as YAML: its trigger, then a timestamp sensor',
    /^template:\n {2}- triggers:\n {6}- trigger: state\n {8}entity_id: binary_sensor\.door\n {8}to: "on"\n {4}sensor:\n {6}- name: "Door last opened"\n {8}unique_id: fb_2\n {8}device_class: timestamp\n {8}state: "\{\{ now\(\)\.isoformat\(\) \}\}"/.test(rem.yaml), rem.yaml);
  check('0.17.0 ... an action list reads back as its entity and service when it is one step, else it\'s kept as it is',
    JSON.stringify(tplActionRead(on)) === '{"id":"input_boolean.filter_due","service":"turn_on"}' && tplActionRead([on[0], off[0]]) === null && tplActionRead([{ action: 'light.turn_on', target: { entity_id: 'light.x' }, data: { brightness: 3 } }]) === null);
}

// ---- 0.18.2: a time moved by hours:minutes:seconds (past the old 12-hour cap), given as a time, a time of day or a count
{
  const { tplReadOffset, tplOffsetText, tplCleanSpec, tplCompile } = lib;
  const read = ['16:00:00', '16:00', '960', '0:30', '1:05:07', '', 'abc', '16h', '99999:00:00'].map(tplReadOffset);
  check('0.18.2 an offset reads as hours:minutes:seconds, hours:minutes, or minutes alone; anything else is null',
    JSON.stringify(read) === JSON.stringify([57600, 57600, 57600, 1800, 3907, 0, null, null, null]) && tplOffsetText(-57600) === '16:00:00' && tplOffsetText(3907) === '1:05:07', read);
  const sun = tplCleanSpec({ src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: 57600 });
  check('0.18.2 ... sixteen hours after sunset stays sixteen hours (the spec used to drop anything past 12)',
    sun.offset === 57600 && sun.out === 'time' && /\+ timedelta\(hours=16\)\)\.isoformat\(\)/.test(tplCompile(sun).state), sun);
  const since = tplCleanSpec({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'since', state: ['on'], offset: 600 });
  const sinceAt = tplCleanSpec(Object.assign({}, since, { out: 'clock', offset: 600 }));
  check('0.18.2 ... how long has no offset (a time moved has no use there); given as a time of day it has, and no unit or rounding',
    since.offset === undefined && since.unit === 'min' && sinceAt.offset === 600 && sinceAt.unit === undefined && sinceAt.round === undefined && tplCompile(sinceAt).type === 'text', [since, sinceAt]);
}

// ---- 0.18.3: audit bug-fix regressions (blocks, lint, explainer)
{
  const { tplCompile, tplCleanSpec, tplGoalOf, tplHelper, tplTraps, tplFix } = lib;
  // 1. Sun after-offset rollover (uses prev occurrence so triggers fire instead of jumping to tomorrow at sunset)
  const sunAfter = tplCompile({ src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: 57600 });
  check('0.18.3 sun after-offset checks previous occurrence (next - 1 day + offset) before rolling to tomorrow',
    sunAfter.type === 'timestamp' && sunAfter.state.includes('- timedelta(days=1) + timedelta(hours=16)') && sunAfter.state.includes('now() <= prev + timedelta(minutes=1)'), sunAfter.state);

  // 1b. Sun offsets are capped under 24 hours (< 86400 s) in both directions; Dates/How long/Remember keep 1-year limit
  const { SUN_OFFSET_MAX, tplReadOffset } = lib;
  const sun23 = tplCleanSpec({ src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: 86399 });
  const sun24 = tplCleanSpec({ src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: 86400 });
  const sunNeg24 = tplCleanSpec({ src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: -86400 });
  const until30 = tplCleanSpec({ src: { by: 'entity', id: 'sensor.when' }, combine: 'until', out: 'time', offset: -108000 });
  check('0.18.3 sun offset capped under 24 hours; dates/remember keep longer offsets',
    SUN_OFFSET_MAX === 86399 && tplReadOffset('23:59:59', { max: SUN_OFFSET_MAX }) === 86399 && tplReadOffset('24:00:00', { max: SUN_OFFSET_MAX }) === null
    && sun23.offset === 86399 && sun24.offset === undefined && sunNeg24.offset === undefined && until30.offset === -108000,
    [sun23.offset, sun24.offset, sunNeg24.offset, until30.offset]);

  // 2. count + numeric threshold + > 0 / == 0 no longer crashes (keeps combine: 'count', does not turn into 'any'/'none' with undefined state)
  let cNumGt0 = null, cNumEq0 = null, cNumErr = null;
  try {
    cNumGt0 = tplCompile({ src: { by: 'domain', domain: 'sensor' }, combine: 'count', num: { op: 'lt', value: 20 }, cmp: { op: 'gt', value: 0 } });
    cNumEq0 = tplCompile({ src: { by: 'domain', domain: 'sensor' }, combine: 'count', num: { op: 'lt', value: 20 }, cmp: { op: 'eq', value: 0 } });
  } catch (e) { cNumErr = String(e); }
  check('0.18.3 count + numeric line + > 0 / == 0 compiles cleanly without crashing',
    !cNumErr && cNumGt0 && cNumGt0.type === 'bool' && cNumGt0.spec.combine === 'count' && cNumGt0.state.endsWith("select('lt', 20) | list | count > 0 }}")
    && cNumEq0 && cNumEq0.type === 'bool' && cNumEq0.state.endsWith("select('lt', 20) | list | count == 0 }}"), [cNumErr, cNumGt0, cNumEq0]);

  // 3. diff under "Above or below a line" keeps cmp and produces a bool
  const diffCmp = tplCompile({ src: { by: 'entities', ids: ['sensor.t1', 'sensor.t2'] }, combine: 'diff', cmp: { op: 'gt', value: 2 } });
  check('0.18.3 diff with comparison keeps cmp, returns bool, and maps to goal "above"',
    diffCmp.type === 'bool' && diffCmp.spec.cmp && diffCmp.spec.cmp.value === 2 && diffCmp.state.includes('(a - b) > 2') && tplGoalOf(diffCmp.spec) === 'above', diffCmp);

  // 4. Overnight window with weekdays uses Friday-night semantics, and from === to is false (not always true)
  const winFri = tplCompile({ src: { by: 'clock' }, combine: 'window', from: '22:00', to: '06:00', days: [4, 5] });
  const winSame = tplCompile({ src: { by: 'clock' }, combine: 'window', from: '22:00', to: '22:00' });
  check('0.18.3 overnight window with weekdays checks (weekday - 1) % 7 after midnight; equal start/end is false',
    winFri.state.includes("(now() >= today_at('22:00') and now().weekday() in [4, 5]) or (now() < today_at('06:00') and (now().weekday() - 1) % 7 in [4, 5])")
    && winSame.state === '{{ false }}', [winFri.state, winSame.state]);

  // 5. Remember on "Any change" emits to: null in YAML so attribute updates don't fire it
  const remAny = tplHelper(tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'remember' }), { name: 'Door changed', uid: 'fb_3' });
  check('0.18.3 remember on any change writes to: null in trigger YAML', /\n {8}entity_id: binary_sensor\.door\n {8}to: null\n/.test(remAny.yaml), remAny.yaml);

  // 6. Lint: filter_binds does not flag float/int/abs; no_default autofix on int(base=16) inserts "0, "
  const fakeAddFloat = {
    ok: true, source: "{{ 10 + states('sensor.a') | float(0) }}", spans: true, tags: [[0, 40, 'out']],
    tree: { t: 'Template', l: 1, s: [0, 40], body: [{ t: 'Output', l: 1, s: [3, 37], nodes: [{ t: 'Add', l: 1, s: [3, 37], left: { t: 'Const', l: 1, s: [3, 5], value: 10 }, right: { t: 'Filter', l: 1, s: [8, 37], name: 'float', args: [{ t: 'Const', l: 1, s: [35, 36], value: 0 }], kwargs: [], node: { t: 'Name', l: 1, s: [8, 11], name: 'raw', ctx: 'load' } } }] }] },
  };
  check('0.18.3 lint filter_binds ignores float/int/abs (only warns on round)', !tplTraps(fakeAddFloat, {}).some((t) => t.id === 'filter_binds'), tplTraps(fakeAddFloat, {}));
  const hexSrc = "{{ states('sensor.hex') | int(base=16) }}";
  const fakeHex = {
    ok: true, source: hexSrc, spans: true, tags: [[0, hexSrc.length, 'out']],
    tree: { t: 'Template', l: 1, s: [0, hexSrc.length], body: [{ t: 'Output', l: 1, s: [3, 38], nodes: [{ t: 'Filter', l: 1, s: [3, 38], name: 'int', args: [], kwargs: [{ t: 'Keyword', l: 1, key: 'base', value: { t: 'Const', l: 1, s: [35, 37], value: 16 } }], node: { t: 'Call', l: 1, s: [3, 23], node: { t: 'Name', l: 1, s: [3, 9], name: 'states', ctx: 'load' }, args: [{ t: 'Const', l: 1, s: [10, 22], value: 'sensor.hex' }], kwargs: [] } }] }] },
  };
  const hexTrap = tplTraps(fakeHex, {}).find((t) => t.id === 'no_default');
  check('0.18.3 lint no_default autofix with kwargs produces int(0, base=16)', !!hexTrap && tplFix(hexSrc, hexTrap.fix.edits) === "{{ states('sensor.hex') | int(0, base=16) }}", hexTrap && tplFix(hexSrc, hexTrap.fix.edits));

  // 7. Explainer: strictly sequential marks (1..N), every [i] below satisfies i > mark, no stray ") |", and {% if %} branch guards
  const orderBad = [];
  for (const [k, p] of Object.entries(PARSED)) {
    const steps = tplSteps(tplExplain(p).steps);
    steps.forEach((s, i) => {
      if (s.mark !== i + 1) orderBad.push([k, 'mark', i + 1, s.mark]);
      for (const m of s.text.matchAll(/\[(\d+)\] below/g)) { if (+m[1] <= s.mark) orderBad.push([k, 'ref', s.mark, +m[1]]); }
      if (/^\)\s*\|/.test(s.code || '')) orderBad.push([k, 'rparen', s.code]);
    });
  }
  const ifProbes = tplProbes(PARSED.if_elif, tplExplain(PARSED.if_elif).steps);
  const elifItem = ifProbes.flatMap((pr) => pr.items).find((it) => it.code.includes('sensor.t'));
  check('0.18.3 explainer: step marks strictly sequential, no inverted [i] below, no stray ") |", and elif guarded by not(if)',
    orderBad.length === 0 && !!elifItem && elifItem.guard === "not ((is_state('binary_sensor.door', 'on')))" || (orderBad.length === 0 && !!elifItem && /not \(is_state\('binary_sensor\.door', 'on'\)\)/.test(elifItem.guard)),
    { orderBad: orderBad.slice(0, 5), elifItem });
}

// ---- 0.19.0: full Template Studio capabilities (all 8 categories) + human-readable Explainer
{
  const { tplCompile, tplHelper, tplAction, tplActionRead, tplPut, tplKindsFor, TPL_OTHER_KINDS, tplDurObj, tplDurStr, tplExplain, tplSteps } = lib;

  // 1. Rich multi-condition logic: nested group, NOT state, numeric threshold, attribute check, compare 2, window
  const richLogic = tplCompile({
    src: {
      by: 'conds',
      conds: [
        { kind: 'state', id: 'person.home_user', state: 'home', not: true },
        { kind: 'num', id: 'sensor.t1', op: 'gt', value: 25 },
        { kind: 'attr', id: 'climate.hall', attr: 'hvac_action', value: 'heating' },
        { kind: 'cmp2', a: 'sensor.t1', op: 'gt', b: 'sensor.t2' },
        { kind: 'window', from: '22:00', to: '06:00' },
        { kind: 'group', op: 'or', items: [['binary_sensor.w1', 'on'], ['binary_sensor.d1', 'on']] },
      ],
    },
    combine: 'logic',
    op: 'and',
  });
  check('0.19.0 logic supports NOT, numeric thresholds, attributes, entity-vs-entity, time window, and nested AND/OR groups',
    richLogic.type === 'bool'
    && richLogic.state.includes("not is_state('person.home_user', 'home')")
    && richLogic.state.includes("states('sensor.t1') | float(none) > 25")
    && richLogic.state.includes("is_state_attr('climate.hall', 'hvac_action', 'heating')")
    && richLogic.state.includes("(states('sensor.t1') | float(none)) > (states('sensor.t2') | float(none))")
    && richLogic.state.includes("today_at('22:00')")
    && richLogic.state.includes("(is_state('binary_sensor.w1', 'on') or is_state('binary_sensor.d1', 'on'))"),
    richLogic.state);

  // 2. Two-entity math (+, *, /, abs diff, ratio %) with divide-by-zero guard; scale on aggregates + cmp; since/until + cmp
  const pct = tplCompile({ src: { by: 'entities', ids: ['sensor.a', 'sensor.b'] }, combine: 'diff', mathOp: 'pct', round: 1 });
  const absD = tplCompile({ src: { by: 'entities', ids: ['sensor.a', 'sensor.b'] }, combine: 'diff', mathOp: 'abs_diff' });
  const aggScaleCmp = tplCompile({ src: { by: 'area', id: 'hall' }, combine: 'average', scale: { mul: 1.8, add: 32 }, cmp: { op: 'gt', value: 72 } });
  const sinceCmp = tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'since', state: ['on'], unit: 'min', cmp: { op: 'gt', value: 15 } });
  check('0.19.0 two-entity math (pct with b!=0 guard, abs_diff), scaled aggregate with threshold, and since with threshold',
    pct.type === 'number' && pct.state.includes('and b != 0') && pct.state.includes('((a / b) * 100) | round(1)')
    && absD.state.includes('(a - b) | abs')
    && aggScaleCmp.type === 'bool' && aggScaleCmp.state.includes('(value * 1.8 + 32)') && aggScaleCmp.state.includes('> 72')
    && sinceCmp.type === 'bool' && sinceCmp.state.includes('> 15'),
    [pct.state, absD.state, aggScaleCmp.state, sinceCmp.state]);

  // 3. Multi-source sets, exclude list, attribute on sets, inverted state match, nested JSON path, min/max winner & sort by value
  const multiEx = tplCompile({
    src: { by: 'domain', domains: ['light', 'switch'] },
    exclude: ['light.nightlight'],
    combine: 'count',
    state: ['on'],
    neg: true,
  });
  const setAttr = tplCompile({ src: { by: 'domain', domain: 'climate' }, attr: 'current_temperature', combine: 'average', round: 1 });
  const coldest = tplCompile({ src: { by: 'area', ids: ['hall', 'kitchen'] }, combine: 'names', pick: 'min', empty: 'None' });
  const jsonPath = tplCompile({ src: { by: 'entity', id: 'sensor.weather_raw', attr: 'payload', path: 'forecast[0].temperature', json: true }, combine: 'value' });
  check('0.19.0 multi-source sets, exclude, set attributes, inverted match, min winner, and nested JSON path',
    multiEx.state.includes('(states.light | list + states.switch | list)')
    && multiEx.state.includes("rejectattr('entity_id', 'eq', 'light.nightlight')")
    && multiEx.state.includes("rejectattr('state', 'eq', 'on')")
    && setAttr.state.includes("selectattr('attributes.current_temperature', 'defined')")
    && setAttr.state.includes("map(attribute='attributes.current_temperature')")
    && coldest.state.includes("area_entities('hall') + area_entities('kitchen')")
    && coldest.state.includes('sort(attribute=0)') && coldest.state.includes("| first | default('None')")
    && jsonPath.state.includes('from_json(none)') && jsonPath.state.includes(".get('forecast')") && jsonPath.state.includes('_src[0]') && jsonPath.state.includes(".get('temperature')"),
    [multiEx.state, setAttr.state, coldest.state, jsonPath.state]);

  // 4. Time, schedules & sun: dynamic bounds (entity/sun), weekend schedule, months, clock12/custom/relative, timeOnly until
  const dynWin = tplCompile({
    src: { by: 'clock' }, combine: 'window',
    from: { by: 'sun', event: 'next_setting' }, to: { by: 'entity', id: 'input_datetime.bedtime' },
    weekend: { from: '23:00', to: '08:00' }, months: [11, 12, 1, 2],
  });
  const c12 = tplCompile({ src: { by: 'sun' }, combine: 'sun', event: 'next_rising', out: 'clock12' });
  const rel = tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'since', out: 'relative' });
  const tOnly = tplCompile({ src: { by: 'entity', id: 'input_datetime.alarm_time' }, combine: 'until', timeOnly: true, unit: 'min' });
  check('0.19.0 dynamic sun/entity window, weekend schedule, months, 12h/relative formats, and time-only until',
    dynWin.state.includes("state_attr('sun.sun', 'next_setting')") && dynWin.state.includes("states('input_datetime.bedtime')") && dynWin.state.includes('today_at(_wt_s)')
    && dynWin.state.includes("today_at('23:00')") && dynWin.state.includes('now().month in [1, 2, 11, 12]')
    && c12.state.includes("strftime('%I:%M %p')") && c12.type === 'text'
    && rel.state.includes('time_since(') && rel.type === 'text'
    && tOnly.state.includes("states('input_datetime.alarm_time')") && tOnly.state.includes('today_at(_ts)'),
    [dynWin.state, c12.state, rel.state, tOnly.state]);

  // 5. Trigger-based templates: daily_max, counter with midnight reset, from/for, extra triggers & attributes, binary_sensor
  const dMax = tplCompile({ src: { by: 'entity', id: 'sensor.t1' }, combine: 'remember', mode: 'daily_max' });
  const cntMid = tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'remember', mode: 'counter', to: 'on', from: 'off', for: '00:00:10', reset: 'midnight' });
  const remYaml = tplHelper(dMax, { name: 'Daily Peak', unit: '°C', sc: 'measurement', uid: 'fb_peak' });
  check('0.19.0 trigger-based daily_max and midnight-reset counter with multiple triggers and YAML metadata',
    dMax.yaml && dMax.triggers.length === 2 && dMax.state.includes('this.state | float(none)') && dMax.state.includes("trigger.id == 'reset'")
    && cntMid.triggers.length === 2 && cntMid.triggers[1].from === 'off' && cntMid.triggers[1].for === '00:00:10' && cntMid.state.includes('(this.state | int(0)) + 1')
    && remYaml.yaml.includes('triggers:') && remYaml.yaml.includes('at: "00:00:00"') && remYaml.yaml.includes('state_class: measurement'),
    [dMax, cntMid, remYaml.yaml]);

  // 6. Helper metadata & controls: select, button, icon (YAML-only), custom avail, total_increasing, light/cover level/position, YAML attributes
  const selMissing = tplHelper({ state: "{{ states('input_select.mode') }}", type: 'text' }, {
    kind: 'select', name: 'Room Mode', acts: { select_option: tplAction('input_select.mode', 'select_option', 'option') },
  });
  const selH = tplHelper({ state: "{{ states('input_select.mode') }}", type: 'text' }, {
    kind: 'select', name: 'Room Mode', icon: 'mdi:tune', avail: "{{ has_value('input_select.mode') }}",
    extra: { options: "{{ ['Home', 'Away'] }}" },
    acts: { select_option: tplAction('input_select.mode', 'select_option', 'option') },
    attrs: [['source', "{{ 'board' }}"]],
  });
  const lightH = tplHelper({ state: "{{ is_state('light.a', 'on') }}", type: 'bool' }, {
    kind: 'light', name: 'Dim Lamp',
    extra: { level: "{{ state_attr('light.a', 'brightness') | int(0) }}" },
    acts: { turn_on: tplAction('light.a', 'turn_on'), turn_off: tplAction('light.a', 'turn_off'), set_level: tplAction('light.a', 'turn_on', 'brightness') },
  });
  const covH = tplHelper({ state: "{{ is_state('cover.a', 'open') }}", type: 'bool' }, {
    kind: 'cover', name: 'Shade',
    extra: { position: "{{ state_attr('cover.a', 'current_position') | int(0) }}" },
    acts: { open_cover: tplAction('cover.a', 'open_cover'), close_cover: tplAction('cover.a', 'close_cover'), set_cover_position: tplAction('cover.a', 'set_cover_position', 'position') },
  });
  const btnH = tplHelper({ state: '', type: 'action' }, { kind: 'button', name: 'Ping', acts: { press: tplAction('script.ping', 'turn_on') } });
  const engH = tplHelper({ state: "{{ states('sensor.kwh') | float(0) }}", type: 'number' }, { kind: 'sensor', name: 'Grid Energy', unit: 'kWh', dc: 'energy', sc: 'total_increasing' });
  const remTimeBin = tplCompile({ src: { by: 'entity', id: 'binary_sensor.door' }, combine: 'remember', keep: 'time', outKind: 'binary_sensor' });
  check('0.19.0 helper supports select, button, light level, cover position, YAML-only icon, custom availability, total_increasing, and YAML attributes',
    tplKindsFor('text').includes('select') && tplKindsFor('action').includes('button')
    && selMissing.missing.includes('options')
    && selH.domain === 'select' && selH.missing.length === 0 && !('icon' in selH.flow)
    && selH.yaml.includes('options:') && selH.yaml.includes('icon: "mdi:tune"') && selH.yaml.includes('availability:') && selH.yaml.includes('attributes:')
    && lightH.flow.level && !('level_template' in lightH.flow) && lightH.yaml.includes('level:') && !lightH.yaml.includes('level_template:')
    && covH.flow.position && !('position_template' in covH.flow) && covH.yaml.includes('position:') && !covH.yaml.includes('position_template:')
    && tplActionRead(lightH.flow.set_level)?.id === 'light.a' && tplActionRead(selH.flow.select_option)?.id === 'input_select.mode'
    && btnH.domain === 'button' && btnH.missing.length === 0 && btnH.yaml.includes('press:')
    && engH.flow.state_class === 'total_increasing'
    && remTimeBin.outKind === 'sensor' && remTimeBin.type === 'timestamp',
    [selMissing, selH, lightH, covH, btnH, engH, remTimeBin]);

  // 7. Insert into a Script (condition into sequence, wait into sequence, variable, replace)
  const scCfg = { alias: 'My script', sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.a' }, data: { message: '{{ 1 }}' } }] };
  const scCond = tplPut(scCfg, { as: 'condition' }, "{{ is_state('binary_sensor.door', 'on') }}", 'Door open');
  check('0.19.0 tplPut inserts template conditions into a script sequence',
    Array.isArray(scCond.sequence) && scCond.sequence.length === 2 && scCond.sequence[0].condition === 'template' && scCond.sequence[0].alias === 'Door open',
    scCond);

  // 8. Human-readable Explainer: natural phrasing, no dictionary dumps, fixed dropped args & summaries, step hints
  const exWin = tplExplain(PARSED.block_window_night_weekdays);
  const exArea = tplExplain(PARSED.block_average_area);
  const exNames = tplExplain(PARSED.block_names_below);
  const fakeArgs = {
    ok: true, source: "{{ x | default('n/a', boolean=true) | round(1, 'ceil') | timestamp_custom('%H:%M', false) }}", spans: true, tags: [[0, 80, 'out']],
    tree: {
      t: 'Template', l: 1, s: [0, 80], body: [{
        t: 'Output', l: 1, s: [3, 77], nodes: [{
          t: 'Filter', l: 1, s: [3, 77], name: 'timestamp_custom', args: [{ t: 'Const', l: 1, value: '%H:%M' }, { t: 'Const', l: 1, value: false }], kwargs: [],
          node: {
            t: 'Filter', l: 1, s: [3, 45], name: 'round', args: [{ t: 'Const', l: 1, value: 1 }, { t: 'Const', l: 1, value: 'ceil' }], kwargs: [],
            node: {
              t: 'Filter', l: 1, s: [3, 30], name: 'default', args: [{ t: 'Const', l: 1, value: 'n/a' }], kwargs: [{ t: 'Keyword', key: 'boolean', value: { t: 'Const', value: true } }],
              node: { t: 'Name', l: 1, s: [3, 4], name: 'x', ctx: 'load' },
            },
          },
        }],
      }],
    },
  };
  const exArgsText = tplSteps(tplExplain(fakeArgs).steps).map((s) => s.text).join(' | ');
  const fakeSlice = {
    ok: true, source: '{{ xs[::-1] }}', spans: true, tags: [[0, 14, 'out']],
    tree: { t: 'Template', l: 1, s: [0, 14], body: [{ t: 'Output', l: 1, s: [3, 11], nodes: [{ t: 'Getitem', l: 1, s: [3, 11], node: { t: 'Name', name: 'xs', ctx: 'load' }, arg: { t: 'Slice', start: null, stop: null, step: { t: 'Neg', node: { t: 'Const', value: 1 } } } }] }] },
  };
  check('0.19.0 explainer produces natural English (weekday, area, namespace summary, hints, and no dropped filter/slice args)',
    /today is a weekday \(Mon–Fri\)/.test(exWin.summary) && !/updates every minute/.test(exWin.summary)
    && tplSteps(exArea.steps).some((s) => /all entities in area “hall”/.test(s.text) && !!s.hint)
    && tplSteps(exArea.steps).some((s) => /each as a number \(none when not a number\)/.test(s.text))
    && /Collects matching items in a loop/.test(exNames.summary)
    && /is empty or is false/.test(exArgsText) && /rounded up/.test(exArgsText) && /\(in UTC\)/.test(exArgsText)
    && /reversed/.test(tplExplain(fakeSlice).summary),
    { win: exWin.summary, names: exNames.summary, args: exArgsText, slice: tplExplain(fakeSlice).summary });

  // 9. Binary sensor delay_on / delay_off / auto_off + 5 "Other" entity kinds (alarm, vacuum, weather, image, event)
  const bsTiming = tplHelper({ state: "{{ is_state('binary_sensor.motion', 'on') }}", type: 'bool' }, {
    kind: 'binary_sensor', name: 'Steady Motion', delayOn: '15', delayOff: '00:02:00', autoOff: '00:10:00', uid: 'fb_steady',
  });
  const bsTrigAutoOff = tplHelper({ state: '{{ true }}', type: 'bool', yaml: true, outKind: 'binary_sensor', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on' }] }, {
    kind: 'binary_sensor', name: 'Motion Pulse', autoOff: '00:10:00', uid: 'fb_pulse',
  });
  const alarmH = tplHelper({ state: "{{ states('sensor.alarm_raw') }}", type: 'text' }, {
    kind: 'alarm_control_panel', name: 'House Alarm',
    extra: { code_format: 'number', code_arm_required: true },
    acts: { disarm: tplAction('script.disarm', 'turn_on', 'code'), arm_away: tplAction('script.arm', 'turn_on', 'code') },
  });
  const vacH = tplHelper({ state: "{{ states('sensor.vac_st') }}", type: 'text' }, {
    kind: 'vacuum', name: 'Bot',
    extra: { fan_speed: "{{ states('sensor.vac_fan') }}", fan_speeds: 'low, high' },
    acts: { start: tplAction('script.vac_go', 'turn_on'), set_fan_speed: tplAction('script.vac_fan', 'turn_on', 'fan_speed') },
  });
  const vacBad = tplHelper({ state: "{{ states('sensor.vac_st') }}", type: 'text' }, {
    kind: 'vacuum', name: 'Bot', extra: { fan_speeds: 'low, high' }, acts: { start: tplAction('script.vac_go', 'turn_on') },
  });
  const wxH = tplHelper({ state: "{{ states('weather.home') }}", type: 'text' }, {
    kind: 'weather', name: 'Yard Weather',
    extra: { temperature: "{{ states('sensor.t1') | float(0) }}", humidity: "{{ states('sensor.h1') | float(0) }}", temperature_unit: '°C' },
  });
  const imgH = tplHelper({ state: "{{ state_attr('camera.front', 'entity_picture') }}", type: 'text' }, {
    kind: 'image', name: 'Front Snap', extra: { verify_ssl: false },
  });
  const evH = tplHelper({ state: "{{ states('sensor.btn') }}", type: 'text' }, {
    kind: 'event', name: 'Doorbell Press', dc: 'doorbell', extra: { event_types: "{{ ['single', 'double'] }}" },
  });
  check('0.19.0 binary_sensor delay_on/delay_off/auto_off and 5 Other entity kinds (alarm, vacuum, weather, image, event)',
    tplDurStr({ hours: 0, minutes: 1, seconds: 30 }) === '00:01:30' && tplDurObj('90').minutes === 1 && tplDurObj('90').seconds === 30
    && bsTiming.flow.delay_on?.seconds === 15 && bsTiming.flow.delay_off?.minutes === 2 && !('auto_off' in bsTiming.flow)
    && bsTiming.yaml.includes('delay_on: "00:00:15"') && bsTiming.yaml.includes('delay_off: "00:02:00"') && !bsTiming.yaml.includes('auto_off:')
    && bsTrigAutoOff.yaml.includes('auto_off: "00:10:00"') && bsTrigAutoOff.yaml.includes('triggers:')
    && TPL_OTHER_KINDS.length === 5 && tplKindsFor('bool').length === 6
    && alarmH.domain === 'alarm_control_panel' && alarmH.flow.value_template === "{{ states('sensor.alarm_raw') }}" && alarmH.yaml.includes('state: "{{ states') && alarmH.missing.length === 0
    && vacH.domain === 'vacuum' && Array.isArray(vacH.flow.fan_speeds) && vacH.flow.fan_speeds.length === 2 && vacH.missing.length === 0 && vacBad.missing.includes('set_fan_speed')
    && wxH.domain === 'weather' && wxH.flow.condition && wxH.flow.temperature && wxH.flow.humidity && wxH.missing.length === 0
    && imgH.domain === 'image' && imgH.flow.url && imgH.flow.verify_ssl === false && imgH.missing.length === 0
    && evH.domain === 'event' && evH.flow.event_type && evH.flow.event_types && evH.flow.device_class === 'doorbell' && evH.missing.length === 0,
    { bsTiming, alarmH, vacH, vacBad, wxH, imgH, evH });

  // 10. 0.19.2: expand() on a single non-group entity says "the entity ..." instead of "all entities in ..."
  const mkExpand = (argNode, src) => ({
    ok: true, source: src, spans: true, tags: [[0, src.length, 'out']],
    tree: { t: 'Template', l: 1, s: [0, src.length], body: [{ t: 'Output', l: 1, s: [3, src.length - 3], nodes: [{ t: 'Call', l: 1, s: [3, src.length - 3], node: { t: 'Name', name: 'expand', ctx: 'load' }, args: [argNode], kwargs: [] }] }] },
  });
  const exOne = tplExplain(mkExpand({ t: 'Const', value: 'cover.garage_door' }, "{{ expand('cover.garage_door') }}"));
  const exOneList = tplExplain(mkExpand({ t: 'List', items: [{ t: 'Const', value: 'cover.garage_door' }] }, "{{ expand(['cover.garage_door']) }}"));
  const exGrp = tplExplain(mkExpand({ t: 'Const', value: 'group.doors' }, "{{ expand('group.doors') }}"));
  check('0.19.2 explainer describes expand on a single entity as "the entity ..." and keeps "all entities in ..." for groups',
    /the entity cover\.garage_door/.test(exOne.summary) && !/all entities in/.test(exOne.summary)
    && /the entity cover\.garage_door/.test(exOneList.summary)
    && /all entities in/.test(exGrp.summary),
    { exOne: exOne.summary, exOneList: exOneList.summary, exGrp: exGrp.summary });

  // 11. 0.20.0 Studio, Helper, Lint & Explainer hardening
  const { tplCompile: cpl, tplCleanSpec: cln, tplHelper: hlp, tplAction: act, tplActionRead: actR, tplPut: put, tplTraps: traps, tplFix: fix, tplExplain: exp, tplSteps: stp, norm } = lib;
  // C8: from_json(none) guarded with `is string`
  const jsonGuard = cpl({ src: { by: 'entity', id: 'sensor.wx', attr: 'raw', json: true, path: 'temp' }, combine: 'value' });
  check('0.20.0 from_json(none) is guarded with is string so None/dict attributes never raise TypeError',
    jsonGuard.state.includes('if _src is string else _src'), jsonGuard.state);

  // H11 & H12 & H13: leading-zero logic attr quoted, incomplete entity window bound preserved, weekend entity ID with _wf uncorrupted
  const leadZero = cpl({
    src: { by: 'conds', conds: [{ kind: 'attr', id: 'sensor.zone', attr: 'code', value: '01' }, { kind: 'attr', id: 'sensor.zone', attr: 'num', value: '12' }] },
    combine: 'logic',
  });
  const emptyBound = cln({ src: { by: 'clock' }, combine: 'window', from: { by: 'entity', id: '' }, to: '06:00' });
  const wfWeekend = cpl({
    src: { by: 'clock' }, combine: 'window',
    from: '22:00', to: '06:00',
    weekend: { from: { by: 'entity', id: 'input_datetime.alarm_wf' }, to: '08:00' },
  });
  check('0.20.0 leading-zero logic attr stays quoted, empty entity window bound is kept, and weekend _wf entity IDs are uncorrupted',
    leadZero.state.includes("is_state_attr('sensor.zone', 'code', '01')")
    && leadZero.state.includes("is_state_attr('sensor.zone', 'num', 12)")
    && emptyBound.from && emptyBound.from.by === 'entity' && emptyBound.from.id === ''
    && wfWeekend.state.includes("states('input_datetime.alarm_wf')"),
    { leadZero: leadZero.state, emptyBound, wfWeekend: wfWeekend.state });

  // H14: cleanTrigger rejects */5, accepts platform: key, and Guided remember merges baseTrig + extra triggers
  const remExtra = cpl({
    src: { by: 'entity', id: 'alert2.door' }, combine: 'remember', to: 'on',
    triggers: [
      { platform: 'time_pattern', minutes: '/5' },
      { trigger: 'time_pattern', minutes: '*/5' },
    ],
  });
  check('0.20.0 Guided remember keeps baseTrig alongside extra triggers, supports platform:, rejects */5, and accepts digit domains',
    Array.isArray(remExtra.triggers) && remExtra.triggers.length === 2
    && remExtra.triggers[0].entity_id === 'alert2.door'
    && remExtra.triggers[1].trigger === 'time_pattern' && remExtra.triggers[1].minutes === '/5',
    remExtra);

  // C9 & H15 & L3: yaml() empty maps/lists + quoted YAML boolean keys + signed scalars; light level missing set_level; tplActionRead metadata; tplPut isScript
  const actMeta = [{ action: 'light.turn_on', target: { entity_id: 'light.a' }, metadata: {} }];
  const lightNoLvlAct = hlp({ state: '{{ true }}', type: 'bool' }, {
    kind: 'light', name: 'Lamp', extra: { level: '{{ 128 }}' },
    acts: { turn_on: actMeta, turn_off: act('light.a', 'turn_off') },
  });
  const numWs = hlp({ state: '{{ 5 }}', type: 'number' }, { kind: 'number', min: '   ', max: '   ', step: '   ', acts: { set_value: act('input_number.x', 'set_value', true) } });
  const scEmpty = put({ alias: 'Empty script' }, { as: 'wait' }, '{{ true }}', 'Wait ready', true);
  check('0.20.0 helper yaml serializes empty maps, light level requires set_level, tplActionRead allows metadata, whitespace min/max fall back, and tplPut honors isScript',
    actR(actMeta)?.id === 'light.a'
    && lightNoLvlAct.missing.includes('set_level')
    && lightNoLvlAct.yaml.includes('metadata: {}')
    && numWs.flow.min === 0 && numWs.flow.max === 100 && numWs.flow.step === 1
    && Array.isArray(scEmpty.sequence) && scEmpty.sequence[0].wait_template === '{{ true }}' && !('actions' in scEmpty),
    { lightNoLvlAct, numWs, scEmpty });

  // H18 & L6: lint autofixes on float((x)), int(base=(8+8)), negative numbers (< -5), and With bindings
  const srcCall = "{{ float((states('sensor.a'))) }}";
  const pCall = {
    ok: true, source: srcCall, spans: true, tags: [[0, srcCall.length, 'out']],
    tree: {
      t: 'Template', body: [{
        t: 'Output', nodes: [{
          t: 'Call', s: [3, 30], node: { t: 'Name', name: 'float', s: [3, 8] },
          args: [{ t: 'Call', s: [10, 28], node: { t: 'Name', name: 'states' }, args: [{ t: 'Const', value: 'sensor.a' }], kwargs: [] }],
          kwargs: [],
        }],
      }],
    },
  };
  const fixCall = fix(srcCall, traps(pCall)[0].fix.edits);
  const srcFlt = "{{ states('sensor.a') | int(base=(8+8)) }}";
  const pFlt = {
    ok: true, source: srcFlt, spans: true, tags: [[0, srcFlt.length, 'out']],
    tree: {
      t: 'Template', body: [{
        t: 'Output', nodes: [{
          t: 'Filter', s: [3, 39], name: 'int', args: [],
          kwargs: [{ t: 'Keyword', key: 'base', value: { t: 'Add', s: [34, 37], left: { t: 'Const', value: 8 }, right: { t: 'Const', value: 8 } } }],
          node: { t: 'Call', s: [3, 21], node: { t: 'Name', name: 'states' }, args: [{ t: 'Const', value: 'sensor.a' }], kwargs: [] },
        }],
      }],
    },
  };
  const fixFlt = fix(srcFlt, traps(pFlt)[0].fix.edits);
  const srcNeg = "{{ states('sensor.a') < -5 }}";
  const pNeg = {
    ok: true, source: srcNeg, spans: true, tags: [[0, srcNeg.length, 'out']],
    tree: {
      t: 'Template', body: [{
        t: 'Output', nodes: [{
          t: 'Compare', s: [3, 26],
          expr: { t: 'Call', s: [3, 21], node: { t: 'Name', name: 'states' }, args: [{ t: 'Const', value: 'sensor.a' }], kwargs: [] },
          ops: [{ t: 'Operand', op: 'lt', expr: { t: 'Neg', node: { t: 'Const', value: 5 } } }],
        }],
      }],
    },
  };
  const trapsNeg = traps(pNeg);
  const pWith = {
    ok: true, source: '{% with fn = my_macro %}{{ fn() }}{% endwith %}', spans: true, tags: [],
    tree: {
      t: 'Template', body: [{
        t: 'With', targets: [{ t: 'Name', name: 'fn' }], values: [{ t: 'Name', name: 'now' }],
        body: [{ t: 'Output', nodes: [{ t: 'Call', s: [27, 31], node: { t: 'Name', name: 'fn', s: [27, 29] }, args: [], kwargs: [] }] }],
      }],
    },
  };
  check('0.20.0 lint fixes parenthesized float((x)), parenthesized kwargs int(base=(8+8)), negative compares, and With bindings',
    fixCall === "{{ float((states('sensor.a')), 0) }}"
    && fixFlt === "{{ states('sensor.a') | int(0, base=(8+8)) }}"
    && trapsNeg.some((t) => t.id === 'text_vs_number')
    && !traps(pWith).some((t) => t.id === 'unknown'),
    { fixCall, fixFlt, trapsNeg, withTraps: traps(pWith) });

  // H19 & M16: norm(null), average(0) filter arg index, For.else_ guard, NSRef branchVars
  const pAvg = {
    ok: true, source: '{{ [1, 2] | average(0) }}', spans: true, tags: [[0, 25, 'out']],
    tree: {
      t: 'Template', body: [{
        t: 'Output', nodes: [{
          t: 'Filter', s: [3, 22], name: 'average', args: [{ t: 'Const', value: 0 }], kwargs: [],
          node: { t: 'List', s: [3, 9], items: [{ t: 'Const', value: 1 }, { t: 'Const', value: 2 }] },
        }],
      }],
    },
  };
  const exAvg = exp(pAvg);
  check('0.20.0 norm(null) is empty string and average(0) explains its fallback argument',
    norm(null) === '' && stp(exAvg.steps).some((s) => /average/.test(s.text) && /0/.test(s.text)),
    { avg: stp(exAvg.steps) });
}


// (0.37.3, N20) an action on an entity and an area (or a device, a label) is kept as written: read as the entity alone,
// it was written back without the area. (N21) a fraction of a second in a delay is kept, written as it was given.
{
  const { tplActionRead, tplDurObj, tplDurStr, tplHelper } = lib;
  check('0.37.3 N20 an action on an entity and an area isn\'t read as the entity alone (it is kept as written); the entity alone still is',
    tplActionRead([{ action: 'light.turn_on', target: { entity_id: 'light.a', area_id: 'kitchen' } }]) === null && tplActionRead([{ action: 'light.turn_on', target: { entity_id: 'light.a', label_id: 'x' } }]) === null
    && JSON.stringify(tplActionRead([{ action: 'light.turn_on', target: { entity_id: 'light.a' } }])) === '{"id":"light.a","service":"turn_on"}', null);
  check('0.37.3 N21 a fraction of a second is kept, from text or from the form\'s numbers, and written back as it came',
    tplDurObj('00:00:01.5').seconds === 1.5 && tplDurStr('00:00:01.5') === '00:00:01.5' && tplDurStr({ seconds: 2.25 }) === '00:00:02.25' && tplDurObj('0.5').seconds === 0.5
    && tplDurObj({ seconds: 1.5 }).seconds === 1.5 && tplDurStr('00:01:30') === '00:01:30', [tplDurObj('00:00:01.5'), tplDurStr('00:00:01.5'), tplDurStr({ seconds: 2.25 })]);
  const h = tplHelper({ type: 'bool', state: '{{ true }}' }, { kind: 'binary_sensor', name: 'Fr', delayOn: '00:00:01.5' });
  check('0.37.3 N21 ... and a helper made with it has it, in the form and in its YAML', h.flow && h.flow.delay_on && h.flow.delay_on.seconds === 1.5 && /delay_on: "00:00:01.5"/.test(h.yaml || ''), h && { flow: h.flow, yaml: h.yaml });
}
// (0.37.1b5) the guided answers of every kind of helper Template Studio makes are kept with the function's layout: a
// switch's, a light's or a cover's too (only a sensor's and a binary sensor's were, and the others were dropped on the
// next save)
{
  const { cleanLayout } = lib;
  const spec = require('./tpl/presets.json').count_open_label.spec;
  const L = cleanLayout({ builders: { 'switch.x': { kind: 'blocks', spec }, 'cover.y': { kind: 'blocks', spec }, 'sensor.z': { kind: 'blocks', spec }, 'automation.w': { kind: 'blocks', spec } } });
  check('0.37.1b5 a switch\'s and a cover\'s guided answers are kept like a sensor\'s; an automation is no Template Studio helper',
    !!(L.builders['switch.x'] && L.builders['cover.y'] && L.builders['sensor.z']) && !L.builders['automation.w'], Object.keys(L.builders));
}
