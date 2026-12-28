import { addMethods } from '../lib/index.js';

// Attach each UI part's methods onto FunctionsBoard.prototype, refusing any duplicate method name.
export function mixParts(BoardClass, parts) {
  // each part's plug(): what it plugs into the board (its state, its actions, what it hears, its pages). It isn't a
  // method of the board: core makes each once for a board and asks them (_plugs())
  const plugs = [], methods = [];
  for (const [name, part] of parts) {
    const { plug, ...own } = Object.getOwnPropertyDescriptors(part);
    if (plug) plugs.push([name, plug.value]);
    methods.push([name, Object.defineProperties({}, own)]);
  }
  const seen = addMethods(BoardClass, methods);
  // which part each method is in (for the trace below)
  BoardClass.partOf = seen;
  BoardClass.plugs = plugs;
}

// The trace (0.37.0, the registry): while it is on, every call that goes from one part into another is handed to
// sink(from, to, method), in order: the part whose method was running when the other's was called. It is for tests
// and for finding out what a click reaches. It wraps the methods while it is on and the function it returns puts them
// back. Given a board, it also notes when one of its services is running (the clock, the link, the drawer …): what a
// service calls back is core's wiring, so it is reported as core's. What it can't see: what runs after an await has
// no caller (it isn't called by a part), and a handler in an action table runs as core's until it calls into its
// part; so a call it reports from a part is that part's, and one from core may be a part's handler or callback. The
// map of every use, read from the code, is lib/registry.js.
export function traceParts(BoardClass, sink, board) {
  const proto = BoardClass.prototype, stack = [], undo = [];
  // (0.39.0b10) a function that a method hands back is still its part's, whoever calls it, and so are the ones on it (core's _says())
  const lent = (r, part) => {
    if (typeof r !== 'function') return r;
    const as = (f) => function (...args) { stack.push(part); try { return f.apply(this, args); } finally { stack.pop(); } };
    return Object.assign(as(r), Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'function' ? as(v) : v])));
  };
  for (const [name, part] of BoardClass.partOf || []) {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (!d || typeof d.value !== 'function') continue;
    const fn = d.value;
    const traced = function (...args) {
      const from = stack[stack.length - 1];
      if (from && from !== part) sink(from, part, name);
      stack.push(part);
      try { return lent(fn.apply(this, args), part); } finally { stack.pop(); }
    };
    Object.defineProperty(proto, name, Object.assign({}, d, { value: traced }));
    undo.push(() => Object.defineProperty(proto, name, d));
  }
  // the board's services: an object of a class of the library's that the board holds
  Object.keys(board || {}).forEach((k) => {
    const v = board[k], p = v && typeof v === 'object' ? Object.getPrototypeOf(v) : null;
    if (!p || p === Object.prototype || Array.isArray(v) || v instanceof Map || v instanceof Set || v instanceof Node || v instanceof Promise) return;
    Object.getOwnPropertyNames(p).forEach((name) => {
      const d = Object.getOwnPropertyDescriptor(p, name);
      if (name === 'constructor' || !d || typeof d.value !== 'function' || Object.prototype.hasOwnProperty.call(v, name)) return;
      const fn = d.value;
      v[name] = function (...args) { stack.push('core'); try { return fn.apply(this, args); } finally { stack.pop(); } };
      undo.push(() => { delete v[name]; });
    });
  });
  return () => { undo.forEach((u) => u()); undo.length = 0; };
}
