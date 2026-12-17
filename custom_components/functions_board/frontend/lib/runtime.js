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
