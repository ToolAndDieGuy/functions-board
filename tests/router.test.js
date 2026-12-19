// The board's addresses (0.37.0, lib/router.js). Run: node --test tests/router.test.js
//   Home, a function, a page with its sub-views; the reserved first segment; both ways; what names nothing
const { parseRoute, routePath, sameRoute, PAGES, PAGE_MARK } = require('./lib/board-lib');
const { check } = require('./lib/check');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('the bare address is Home, with or without a slash, a query or a hash', ['', '/', undefined, null, '/?x=1', '/#top'].every((p) => eq(parseRoute(p), { kind: 'home' })), ['', '/', '/?x=1'].map(parseRoute));
check('one segment is a function, as since 0.9 (an old bookmark keeps working)', eq(parseRoute('/garage'), { kind: 'fn', label: 'garage' }) && eq(parseRoute('/garage/'), { kind: 'fn', label: 'garage' }) && eq(parseRoute('/garage?version=3'), { kind: 'fn', label: 'garage' }), parseRoute('/garage?version=3'));
check('a label id written with escapes is read back', eq(parseRoute('/caf%C3%A9_lights'), { kind: 'fn', label: 'café_lights' }) && routePath({ kind: 'fn', label: 'café_lights' }) === '/caf%C3%A9_lights', parseRoute('/caf%C3%A9_lights'));
check('a function named as a page is still a function: only the reserved first segment makes a page', PAGES.every((p) => eq(parseRoute('/' + p), { kind: 'fn', label: p })), PAGES.map((p) => parseRoute('/' + p)));
check('the reserved segment and a page name are that page', PAGES.every((p) => eq(parseRoute(`/${PAGE_MARK}/${p}`), { kind: 'page', page: p, parts: [] })), PAGES.map((p) => parseRoute(`/${PAGE_MARK}/${p}`)));
check('a page\'s sub-views are its parts, in order, unescaped', eq(parseRoute('/-/labels/outdoor%20lights/merge'), { kind: 'page', page: 'labels', parts: ['outdoor lights', 'merge'] }) && eq(parseRoute('/-/health/templates/'), { kind: 'page', page: 'health', parts: ['templates'] }), parseRoute('/-/labels/outdoor%20lights/merge'));
check('the reserved segment alone is Home', eq(parseRoute('/-'), { kind: 'home' }) && eq(parseRoute('/-/'), { kind: 'home' }), parseRoute('/-'));
check('a page the board doesn\'t have is lost, and says what was asked', eq(parseRoute('/-/nowhere/x'), { kind: 'lost', what: 'nowhere' }), parseRoute('/-/nowhere/x'));
check('a bad escape doesn\'t throw: the text is taken as written', parseRoute('/%E0%A4%A').kind === 'fn', parseRoute('/%E0%A4%A'));
{
  const routes = [{ kind: 'home' }, { kind: 'fn', label: 'garage' }, { kind: 'fn', label: 'a b/c' }, { kind: 'page', page: 'health', parts: [] }, { kind: 'page', page: 'labels', parts: ['x y', 'merge'] }, { kind: 'page', page: 'snapshots', parts: ['01HX/2'] }];
  check('every route written as a path reads back as itself', routes.every((r) => eq(parseRoute(routePath(r)), r)), routes.map((r) => [routePath(r), parseRoute(routePath(r))]));
}
check('Home\'s path is empty, and anything that isn\'t a route writes as Home', routePath({ kind: 'home' }) === '' && routePath(null) === '' && routePath({ kind: 'page', page: 'nowhere' }) === '' && routePath({ kind: 'fn' }) === '', [routePath(null), routePath({ kind: 'page', page: 'nowhere' })]);
check('the reserved segment is one no label id can be (Home Assistant\'s slugifier gives letters, digits and _)', !/^[a-z0-9_]+$/.test(PAGE_MARK), PAGE_MARK);
check('two routes are the same place when their paths are', sameRoute({ kind: 'page', page: 'labels', parts: ['a'] }, { kind: 'page', page: 'labels', parts: ['a'] }) && !sameRoute({ kind: 'page', page: 'labels', parts: ['a'] }, { kind: 'page', page: 'labels', parts: [] }) && sameRoute(null, { kind: 'home' }), null);
// (0.37.3, N37) an address that names nothing isn't Home
check('0.37.3 N37 an address that names nothing is not the same place as Home, nor as itself', !sameRoute(parseRoute('/-/nothing'), { kind: 'home' }) && !sameRoute(parseRoute('/-/nothing'), parseRoute('/-/nothing')) && sameRoute(parseRoute(''), { kind: 'home' }));
