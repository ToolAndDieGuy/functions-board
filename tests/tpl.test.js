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
