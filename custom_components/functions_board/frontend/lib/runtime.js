/* ---------- the board's parts (0.10.0) ----------
   The board's class is in parts: each a block of its methods under a "part:" heading. A part's own state (owns)
   is used only by its own methods and by its view's action table (table, in _actionTables); any other part asks
   one of its methods. Everything not owned is the board's shared state (the part called core): what it knows
   (the store and its maps), the open function and its model, the board's modes (a version tab, the sandbox, a run
   lit on the board, an arrow being drawn) and the page. _init declares every piece of state and _relang clears
   it. A static rule holds all this (tests/static.test.js). */
export const PARTS = {
  list: { owns: ['_findQ'], table: 'list' },
  functions: { owns: ['_watch', '_fnIcon', '_fnColor'], table: 'create' },
  manager: { owns: ['_mgr', '_pick'], table: 'manager' },
  problems: { owns: ['_probs', '_checkRes', '_probScanning', '_chkEdit', '_probMore'], table: 'problems' },
  tools: { owns: ['_pendingTest', '_tw', '_monSubs', '_monData', '_monCount', '_monKind', '_testLog', '_msgs', '_impactTok'], table: 'tools' },
  debug: { owns: ['_dbg', '_dbgSel', '_dbgFlt', '_dbgSeq'], table: 'debug' },
  arrows: { owns: ['_arw', '_tt'], table: 'arrows' },
  sandbox: { owns: [], table: 'sandbox' },
  builders: { owns: ['_bld'], table: 'builders' },
  explain: { owns: ['_tx'], table: 'explain' },
  wizard: { owns: ['_tsw'], table: 'wizard' },
  versions: { owns: ['_verPending', '_verUrlDone', '_verSnaps', '_verDelPlan', '_verCmp'], table: 'versions' },
  nodered: { owns: ['_nrCache', '_nrWait'] },
  diagnostics: { owns: [] },
  replace: { owns: ['_rep'], table: 'replace' },
  snaps: { owns: ['_snr'], table: 'snaps' },
  tune: { owns: ['_tune'], table: 'tune' },
  health: { owns: ['_hh', '_hhSum', '_hhSumBusy', '_hhTrueKept', '_hhTrueBusy'], table: 'health' },
  cause: { owns: ['_cz'], table: 'cause' },
  sections: { owns: ['_secView'], table: 'sections' },
  labels: { owns: ['_lm'], table: 'labels' },
  home: { owns: ['_loose', '_homeFnsAll'] },
  outline: { owns: ['_ol'], table: 'outline' },
  timeline: { owns: [] },
  inspector: { owns: ['_insp', '_chkMore'], table: 'inspector' },
};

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
