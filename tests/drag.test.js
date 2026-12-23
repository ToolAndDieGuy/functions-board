// Dragging something to another place in its list (0.38.0, lib/drag.js): the rules under Edit's grips and Home's.
// Run: node --test tests/drag.test.js   (the drag itself, in a page: tests/board/regress.test.js, "0.38.0 Home's order")
const { dropAt, movedTo } = require('./lib/board-lib');
const { check } = require('./lib/check');
const r = (left, top, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });

{
  const list = [r(0, 0), r(0, 50), r(0, 100)], at = (x, y, o) => { const d = dropAt(list, x, y, Object.assign({ skip: 2 }, o)); return d && d.i + (d.after ? '>' : '<'); };
  check('down a list: the half pointed at says before or after', at(50, 5) === '0<' && at(50, 35) === '0>' && at(50, 55) === '1<', [at(50, 5), at(50, 35), at(50, 55)]);
  check('over itself, or off the list, there is nowhere to go', at(50, 110) === null && at(50, 45) === null && at(50, 400, { near: 24 }) === null);
  check('to the side of a row still counts as on it (the pointer wanders)', at(900, 5) === '0<');
  check('near: a gap between two counts as the nearer one', at(50, 43, { near: 24 }) === '0>' && at(50, 48, { near: 24 }) === '1<', [at(50, 43, { near: 24 }), at(50, 48, { near: 24 })]);
  check('... and never as a neighbor while the pointer is on the one held', at(50, 101, { near: 24 }) === null);
}
{
  const grid = [r(0, 0), r(110, 0), r(0, 50), r(110, 50)], at = (x, y, skip = 3) => { const d = dropAt(grid, x, y, { skip, near: 24, across: true }); return d && d.i + (d.after ? '>' : '<'); };
  check('across a grid: the side pointed at says before or after', at(20, 35) === '0<' && at(80, 5) === '0>' && at(120, 20) === '1<' && at(20, 60) === '2<', [at(20, 35), at(80, 5), at(120, 20), at(20, 60)]);
  check('... past the end of a row is after its last', at(225, 20) === '1>' && at(400, 20) === null, [at(225, 20), at(400, 20)]);
}
{
  const l = ['a', 'b', 'c', 'd'], m = (...x) => movedTo(l, ...x).join('');
  check('moved before or after another, either way', m('d', 'b', false) === 'adbc' && m('a', 'c', true) === 'bcad' && m('a', 'b', false) === 'abcd' && m('b', 'a', false) === 'bacd', [m('d', 'b', false), m('a', 'c', true)]);
  check('... itself, or one that isn\'t there, changes nothing, and the list handed in is left as it was', movedTo(l, 'a', 'a', true) === l && movedTo(l, 'x', 'a', true) === l && movedTo(l, 'a', 'x', true) === l && l.join('') === 'abcd');
}
