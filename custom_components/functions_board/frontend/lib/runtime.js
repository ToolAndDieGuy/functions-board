// (the board's parts, what each owns, offers and uses: lib/registry.js, which nothing loads in the browser)

// the board's action tables (one per view) as one map from a data-act name to its handler; a name in two tables
// is a mistake (the later would silently win), so it throws
export function actionMap(tables) {
  const m = new Map();
  for (const [view, t] of Object.entries(tables)) {
    for (const [name, fn] of Object.entries(t)) {
      if (m.has(name)) throw new Error(`the action ${name} is in two tables (${m.get(name).view} and ${view})`);
      if (typeof fn !== 'function') throw new Error(`the action ${name} (${view}) has no handler`);
      m.set(name, Object.assign(fn, { view }));
    }
  }
  return m;
}

// a class's methods from more than one file: each part's ([name, methods]) are put on it, and a name two of them have is
// a mistake (the later would silently win), so it throws. → which part each method is in. The board's class
// (ui/mix.js) and the sandbox's engine (sandbox/engine.js) are made so
export function addMethods(Cls, parts, own = 'core') {
  const proto = Cls.prototype, seen = new Map();
  for (const name of Object.getOwnPropertyNames(proto)) if (name !== 'constructor') seen.set(name, own);
  for (const [part, methods] of parts) {
    for (const key of Object.getOwnPropertyNames(methods)) {
      if (seen.has(key)) throw new Error(`${Cls.name} method ${key} is defined in both ${seen.get(key)} and ${part}`);
      seen.set(key, part);
      Object.defineProperty(proto, key, Object.getOwnPropertyDescriptor(methods, key));
    }
  }
  return seen;
}
