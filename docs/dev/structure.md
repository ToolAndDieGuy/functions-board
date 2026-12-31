# How the board is built

The parts of the board's class and their registry, the actions, drawing, and the services every part goes through
(the clock, the link, the store, the drawer, work done off the page).

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

- **The page is sent as one file** (after 0.38.2, `joined.py`): when `_frontend_snapshot` makes the copy it serves, the two
  ways in (`functions-board.js`, and the worker's `lib/layworker.js`) are written with everything they import in them, at
  the addresses they had, with a source map each, so a browser's tools and an error still name the module and its line.
  Nothing is built or committed: a file added is in the next copy. Each module becomes a function run once that returns
  what it exports, and an exported `let` is the joined file's own variable, so its changes are seen. That works for the
  forms the modules are written in, each beginning its line, and for no other: `import { a, b } from './x.js';` (no `as`,
  no default, no `* as`), `export * from './x.js';`, `export const|let NAME` (**one name each**), `export function`,
  `export async function`, `export class`. No two modules import each other (`CYCLES` is empty), and `import.meta` is only
  used beside a way in. `tests/joined.test.js` fails for anything else, and compares the class made both ways. In a home, a
  file that can't be joined means the modules are served one by one, with a warning in the log. The fake serves the modules
  as they are on the disk; `tests/core` and the real Home Assistant suites open what is sent, and with `FB_JOINED=1` so does the
  fake (0.39.0b11; the weekly strict job runs the board suites that way). A module that isn't there is another matter
  (`MissingFile`: an update that was cut off, and the log says which file), and an exported `let` is taken only from the module that
  exports it: a name spelled right and imported from the wrong one was accepted.
- **Parts and the registry** (0.10.0; the registry 0.37.0, `lib/registry.js`): the board's class is in blocks, one per
  part, each under a `part: <name>:` heading in its own `ui/<part>.js` (core in `board-core.js`). In `PARTS`, a part
  has what it `owns` (its state: used only by its own code) and what it `offers`: the methods another part or core may
  use, written by hand. `CORE.offers` is core's surface for the parts. What no part owns is core's shared state: the
  store and its maps, the open function and model, the board's modes (`_ver`, `_sbx`, `_lit`, `_linking` …) and the
  page. `USES` is the dependency log (for every part, whose methods it uses, by name) and `LIBS` the library's
  imports; both are written by `node scripts/gen_registry.js` from the code (`tests/lib/depscan.js` reads it: a use is
  `this._name` where `_name` is a method; a part's code is its file, its plug included), never by hand; `--prune`
  takes out of the offers what nobody uses any more. Static rules: every method is in a part, no part uses another's
  state, no state is owned by two parts; **a part uses only what another offers**; everything offered is that part's
  own method and is used by another (so removing a method's last outside use means taking it out of `offers`); `USES`
  and `LIBS` are what the code does; the library has no import cycle; a UI part imports
  `../lib/index.js` and nothing else; the services (`SERVICES`) are made in core's `_init` (a Recorder in `_rec`) and
  nowhere else; no method is reached by a computed name; nothing loads the registry in the browser. So: a new method
  goes in the block of its part; new state of a part goes in its `owns` and is made in its plug's `state`; a new use
  of another part's method is that method added to the other's `offers` (think: is it meant for others?) and the
  generator run.
  **Plugs** (0.37.0): each part's file has a `plug()` (not a method of the board: `ui/mix.js` collects them as
  `FunctionsBoard.plugs`) returning `{ state, actions, change, input, leave, pages, places }`: `state()` makes the part's own
  state when the board starts; `actions` is its action table; `change(t)`/`input(t)` hear a field (true: it was mine);
  `leave: { <mode>: (st, next) => … }` is what it ends when the drawer leaves one of its modes; `pages: { <name>: {
  draw, title, left } }` are its pages; `places: { <name>: { mode, open(at), find(item), note(el) } }` (0.39.0b10) its panels that can be
  gone to and come back to, see Going somewhere. Core's `_plugs()` asks them (`_pageOf(name)` finds a page) and names no part:
  `_init`, `_actionTables()` (core's own `canvas`, `drawer` and `dialogs`, then each plug's `actions` under its part's
  name), `_onChange`/`_onInput`, the drawer's modes and `_pageDraw`/`_pageTitle`/`_pageLeft`.
  **Going somewhere, and back** (0.39.0b10, `ui/go.js`, part `go`, owns `_came`, `_goWant`). Every screen that led somewhere did it in
  steps of its own, and stopped at the function, or at a panel with what was meant far under the fold. Now a place is plain data
  (`{ page, parts, item }`, or `{ fn, key, panel, item, … }`) and `_go(at, from)` goes there: the function opened, the piece picked,
  the panel opened (`places` of the part whose panel it is), and `item` found (`find`), its folds opened, in sight, with the focus
  on it (`_goSee`: it may still be read, so it is looked for a while, until the person does something). A button that leads somewhere is
  `data-act="go"` with `data-label`, `data-key`, `data-panel`, `data-item`, never an action of its own. **The way back** is a note
  (`_came`: a word and a place) that belongs to the panel arrived at: `_goBackBtn()` in its head, `_goBackWords()` where words are wanted.
  `go` leaves one for whatever is pressed on a page (`_goFromPage`: the page, the row, the button). Whoever leads on from a panel in a
  way of its own (a replay, Explore, a conflict played) asks `_goFromHere(el)` for the note: the panel that is open says how it is come
  back to (its place's `note(el)`), and on a page it is the page's. A note keeps the one before it (`prev`), so there can be two steps back.
  `keepInSight` keeps something there as it grows, until the person does something; `inSight(el)` (`lib/draw.js`) brings something into sight in the list it is in and moves nothing around that list (the browser's own way
  scrolls the board under a panel too).
  Another panel or function open, it isn't shown. A new panel that can be gone to is a line in its part's `places`.
  **A file saved on this device** is core's `_saveFile(name, text)` (0.39.0b10: four parts each had the same five lines). A day in its
  name is `dayKey(ms)` (`lib/times.js`), the person's own; one cut out of `toISOString()` is Greenwich's. Static rules hold both.
  **The parts beside core** (after 0.38.2: `board-core.js` had grown to 5,000 lines): `pages`, `model`, `layout`, `drawing`,
  `frames`, `onoff`, `view`, `items`, `undo`, `removal`, `groups` have no `plug()`. They are core's old work, each on what
  it does, on core's shared state; what only one of them uses is its own (`owns`), made where it is first set. Core keeps
  the shared state (`_init`), the start, the registries, the board's data, opening a function, the drawer, menus and
  dialogs, and it alone runs the other parts' pages (`_pageDraw`, `_pageSync`: a page run from another part is a call the
  map doesn't have). A variable at the top of a file is that file's alone: moving a method means looking for the ones it
  reads (a static rule on names in capitals; the first cut of this left one behind, and the board didn't start).
  `addMethods` (`lib/runtime.js`) is the one way a class is made of several files, the sandbox's engine too.
  **A part in more than one file** (after 0.38.2: `tune`, `wizard`, `sandbox`): `ui/<part>.js` has its `plug()` and joins
  the rest from `ui/<part>/` (`joinPart(name, {…}, piece, …)`, `lib/runtime.js`: a name two of them have is refused). It
  stays one part, with one `owns` and one line in `PARTS`: the scan and the static rules read the folder as the part's. A
  piece imports the library and its own `words.js` (what several pieces share), and another piece's method is `this.…`.
  **A file has a limit** (static rule): 1,450 lines, lists aside (words, styles, what is generated, the registry). One that
  meets it is split by what it does, not given a higher limit.
  **A new part is its file with its `plug()`, its line in `functions-board.js` and its entry in `PARTS`; core isn't
  edited.** Static rules: core names no part for what a plug carries; core's `_init` touches no part's state.
  **The trace**: `FunctionsBoard.trace((from, to, method) => …, board)` reports every call from one part into another
  in order until the function it returns is called (`traceParts` in `ui/mix.js`; `FunctionsBoard.partOf` says which
  part a method is in). What a service calls back is reported as core's (core wired it); what runs after an `await`
  has no caller; a button's handler runs as core's until it calls into its part. A regress case runs it over a tour of
  the board and holds every call a part makes to the map.
- **Actions** (0.10.0, `_actionTables()`): what every button does, one table per view (list, create, manager, canvas,
  arrows, tools, drawer, problems, debug, versions, sandbox, dialogs). `_onClick` finds the button's `data-act` in
  them (`actionMap()` joins the tables and refuses a name in two) and calls `handler(el, { a, label, need, ev })`. A
  new button: its `data-act` and a handler in the table of its view. A handler that returns a promise (0.22.1: write
  it as `() => this._x()`, no braces) marks its button busy (`aria-busy`, disabled) until it settles, and a busy
  button takes no click (`_busy`): do so for every action that changes something. Static rules: every action named by
  a button, a menu item (`act: '…'`) or the box's bar (`['…', 'mdi:…']`) has a handler, every handler is named, and an
  undo step is made only in `_history()`. Since 0.37.0 a view's table is its part's (`actions` in its `plug()`, in
  `ui/<part>.js`); core keeps `canvas`, `drawer` and `dialogs`. A new button: its `data-act` and a handler in its
  part's plug.
- **Drawing** (0.10.0, `morph()` in the library section, `this._put(el, html)`): the list, the header, the boxes, the
  box's and the arrow's bars, the Key and the drawer are drawn by updating what's on the page: an element still in the
  HTML stays (matched by tag and `data-key`/`data-id`/`data-label`/`data-fn`/`data-act`/`data-tid`/`data-e`/ `data-i`,
  else by tag in order), so focus, a scrolled place and listeners stay with it; a form field gets the value its HTML
  gives unless it has focus; an `<svg>`'s content is put whole. Give a new repeated element a `data-key` (or one of
  the others) so it's matched by what it is. Dialogs, menus and the arrows' SVG are still put whole with `innerHTML`.
  A static rule holds the working views to `_put`.
- **The clock** (0.10.0, `class Clock` in the library section, `this._clock`): every wait the board sets, by name.
  `after` replaces the wait of that name (debounce), `once` keeps it (throttle), `every` repeats, `frame` waits for
  the next frame, `deadline` is how long a call may take (run at once when the clock stops), `sleep` is a pause in a
  background task (false when the clock stops: give up), `pause` is a pause inside a write (never stopped).
  `disconnectedCallback` stops it, `connectedCallback` starts it again (and catches up, see the link); no raw
  `setTimeout` in the board's class (a static rule). A save asked while the clock is stopped is written at once.
- **The link** (0.10.0, `class Link` in the library section, `this._ha`): every call to Home Assistant. The board
  calls `this._ws(msg, o)` and `this._api(method, path, body, o)` (reads: both refuse a change, which goes through the
  write gateway; there is no `_svc`) and subscribes through `this._haConn` (`subscribeMessage`/`subscribeEvents`, as
  Home Assistant's connection, plus `o`); only the link's wiring in `_init` touches
  `this._hass.callWS`/`callApi`/`callService`/`connection`. A read asked again hands every caller the newest answer;
  every call has a time limit (60 s); a failure is reported (`_ha.errors`, a console warning, `board_errors` in the
  Diagnostics file: anonymised, only the kind, type and code) unless `o.optional` says why it's expected; `o.fallback`
  answers instead of throwing. Label, floor, category, user and manifest lists come sorted; the entity, device and
  area registries keep Home Assistant's order (the layout follows it). Unsubscribing is `this._ha.drop(p)`; a task of
  the board's own is `_ha.soft(p, what, fallback)` (reported) or `_ha.quiet(p, '<why>', fallback)`. Static rules: no
  `.catch(() => …)` in the board's class, every `optional` and `quiet` gives its reason, no empty `catch` block, no
  property with a method's name. When the board was off the page, or the connection was lost and came back
  (`this._haConn.onReady`), it heard nothing meanwhile: `_catchUp()` makes everything held stale, reads the shared
  data and the registries again and opens the function again.
- **The store** (0.10.0, `class Store` in the library section, `this._store`): what the board knows of Home Assistant,
  each fact with the time its question was asked: the registries (`'reg'`), configs (`'cfg:<entity id>'`, kept a
  minute) and the time of the shared board data (`'data'`). An older answer never replaces a newer one;
  `changed(prefix)` (a registry event, a config saved or reloaded) makes what's held stale; `asOfNow(key)` answers
  what's held only if it's fresh; `load(key)` asks now, sharing a question in flight asked late enough. The maps the
  board reads (`_labelMap`, `_entMap`, `_devMap` …) are made from the registries in one place, `_index()`, which also
  drops functions and layouts whose label is gone, but only on registries asked after the board data (`newer('reg',
  'data')`): that rule replaced 0.9.2's check. A restore plan reads the registries asked when it's made (`_regNow()`).
  The board's own data (`this._data`) and its sync with the shared store are as they were.
- **Answers** (0.39.0b9): what the board works out and shows as an answer (Home health's look, a check's result, Compare, a
  version's checks, a check's variations, what Explore found) **carries what it is of; when that is another now, it is no answer
  any more.** Three things to have for a new one: what it is of, worked out by one method (`_checkWith(label)`: a function's
  rules, pieces and configs; `_checksMark(label)`: its checks with those; `Store.begin(key, of)`/`end` for what is read from Home
  Assistant); when that was *read* (never `Date.now()` in something that draws: a static rule); and what couldn't be read, said
  (`lib/looked.js`: `looked({ of, found, failed })` → found, nothing, cant, none). It is dropped where changes are heard,
  `_answersMoved()` in `ui/saved.js`, which every reload, config change and other board's save goes through: add it there, and
  nowhere else. **What it is of is told by whoever worked it out, from what it was really given** (0.39.0b11): the integration
  used to work out what a check "ran on" when its result arrived, so a config saved while it ran was taken for the one it had run on
  (sandbox.md, "A check's answer and what it was given").
  **What came of a run at all is the judge's to say** (0.39.0b16, `b._judge`), and what happens in one is the bench's, Home Assistant's own core (`b._bench`): two services, and no
  screen has a verdict or a run of its own (both in [sandbox.md](sandbox.md)).
  **What came of a check here, and whether it stands, is one machine** (0.39.0b16, `lib/confirm.js`: `Confirms`, plain data, no clock and no page): a run
  was made (`ran`), Home Assistant took it, refused it or said nothing (`heard`), it is run again (`due`). It was four fields in `ui/problems.js`, and each
  round found an order of events they had wrong. `tests/confirm.test.js` plays *every* order of runs, changes, answers late, lost and doubled, to a depth of ten (`FB_DEEP` for more)
  and holds each to what may be said: never a pass of what was refused, never waiting for an answer that can't come. A new thing that can happen to a check is a new move there first.
  **A board's own run stands only while it is the run the integration keeps** (an outside audit of the b16 candidate, A: a board that missed a change showed its own
  "Passes" beside the failure every other board had, since what it showed of its own run asked nobody). `Checks.said()` tells which run it keeps (`run`: a mark of what
  it was of, what it was given and how it came out), `heard()` notes which run the board's own was taken as (`mark`), and `stands(id, of, on, kept)` ends it once another
  is kept, or the kept one counts no more. `aside()` says what to do then: `'first'`, read everything anew and run once more; `'same'`, that was done on just the same, and
  there is nothing more to run or tell. Every run is told (there is no "the same as a moment ago" any more), and the integration tells the other boards only when what it
  keeps changed (`news` in `ws_check_results`), so two boards never tell each other the same thing in turns.
  **Two answers are told apart by which look they are of** (`Checks.looking`, `look()`; `Latest` on the page), never by a clock or the order they came in. What the page takes from an
  answer in `lib/boardsync.js`: the checks and their marks go by `rev`, what came of them by `look`, the rest of the shared data by its own revision. State taken from an answer
  without one of these is a late answer waiting to undo a newer one.
- **The drawer** (0.24.0, `lib/drawer.js`, `this._dw`): one thing open in the side drawer at a time. Every opener
  calls `this._dw.open(mode, data)` (the state is `this._dw.state`, `{ mode, ...data }`; `_dw.current(st)` tells an
  async renderer its drawer was replaced) and `_closeDrawer()` calls `close()`; a mode's leaving is its hook in
  `_init` (`debug` stops recording, `sandbox` ends the engine, `tune` keeps unsaved changes, `frame` ends the editor
  watch and makes configs stale), run whatever comes next. Before 0.24.0 each opener called `_leaveDrawerMode()` by
  hand, and the frame's leaving ran only when another frame opened or the drawer closed. `EditorWatch` (`this._ew`) is
  1c: a watch per item opened in Home Assistant's editor (the drawer, a new tab, the phone app), its config kept on
  opening, a step recorded through `record()` (a Recorder note with its own check; `_historyDrop`/`_historyAmend` in
  core for the step growing or going), the board's own saves (its Undo and Redo too) known by what the gateway
  reported (`Writer.onWrite`), no time window. A click on the board's empty space closes the drawer (`_clickAway`,
  0.23.2) except `frame`, `sandbox` and `debug`. A **lens** (History, Sandbox, Versions) is the drawer's mode, and a
  box's or the function's **panel** is the drawer too (see The lenses and The panel).
- **Dragging** (0.38.0, `lib/drag.js`): `dragPlace(e, grip, { host, all, drop, across, near, pane, frame })` is the one
  way to drag a thing to another place in its list (Edit's pins and steps, Home's functions): marks with `.tdropb` and
  `.tdropa`, scrolls `pane` near its edges, swallows the click after a drag. Everything a drag does has a way without one.
- **Off the page** (0.37.0, the rebuild's fifth phase; `lib/laywork.js`, `lib/offload.js`, `lib/layworker.js`): the
  automatic layout (`layered`) and the arrows' routes (`orthoAll`) are **jobs**: plain data in (`layPack`,
  `routePack`: sizes, arrows, and the page's switches, `CURVED` and `PROTO()`, which `withSwitches` sets where the job
  runs and puts back), plain data out (`layRun`/`layUnpack`, `routeRun`/`routeApply`). A job's text (`jobKey`) is what
  its result is kept by: `this._lays` and `this._ways` (`JobCache`), so nothing is worked out twice. `_layered` and
  `_drawEdges` go through them for every function. `class Offload` (`this._off`) hands jobs to the one worker (made
  when first needed, `new Worker(new URL('./lib/layworker.js', import.meta.url), { type: 'module' })`, written exactly
  so: static rule A1): one at a time, a job waiting in a `slot` giving way to a newer one, a worker that can't start
  or dies never tried again (`broken`: the work is done on the page). `disconnectedCallback` stops it. **`_place()`
  stays synchronous.** A caller asks ahead: `_layWarm()` (from `_placeIn()`, what `_place` is about to lay out) hands
  a layout that is big (`layBig`: 120 boxes and arrows together), not kept and not on its way to the worker and
  returns a promise, or null when there's nothing to wait for; `_placeSoon(then)` runs `then` at once or when it's in
  (`.loading` says "Laying out a big function…", `_layWait`); `_open` asks for the model about to be shown
  (`_layWarmFor`). On it: opening, Auto-arrange, the direction, the Show switches, curved arrows, a layout from
  another board. A caller that doesn't ask works it out on the page: right, only slow. Routes: `_drawEdges` on a miss
  that is big (`routeBig`: 200 arrows) asks `_routeAsk(key, job)` and returns, leaving the arrows drawn, dimmed
  (`.edges.stale`); the newest ask wins (`_routeWant`), and the answer draws again (`_orthoFor`: the routes are a
  function's, by label). `_offMode` ('auto'; a test sets 'always' to use the worker for a small function, 'never' for
  none). A test that calls `_arrange()` or `_setDir()` on a big function awaits it, then waits for `!b._routeWant &&
  !b._layFlight.size`. Not on it: Auto-arrange with frames (`_arrangeFramed`), folding a section. The layout itself is
  no faster (15 s at 250 boxes and 750 arrows); it no longer blocks, and it is kept.
