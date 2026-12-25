# The canvas

Layout, arrows, bundles, lookup tables, connectors, sections, frames.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

- **Layout and arrows.** `layered()` lays out each connected group (layers by longest path, barycentre ordering, gaps
  widened until the router reports no shortfall) and packs groups by area and aspect. `orthoAll()` routes right-angle
  arrows: three ports per side, shared lines beyond three (with coloured branch dots), lanes spread 16 px apart, hops
  at crossings. Rules the tests hold it to: 16 px between parallel arrows, no arrow through a box, every crossing
  hops.
- **How arrows look** (0.39.0) is `lib/arrows.js`, for a board and for the map of functions alike: `arrowLook` (classes and ends),
  `shapeRoutes`/`shapeCurved`, `backMarks`, `splitDots`, `countMark`, `portMarks`, `keyLine`, `markersOf` (a second picture on the page
  names its own markers). The map (`ui/map.js`) lays out with `layered`, routes with `routePack`/`routeRun` and lights with `focusSet`, so a
  rule changed here changes both. `_drawnIn()` sets the colors, light or dark and curved, before either draws.
- **Two turns of one arrow** a stretch apart never share a lane channel (0.39.0, `laneSpread`): put side by side, the later could come
  first, and the arrow curled back between them.
- **Big functions** (0.28.0): `laneSpread` reports level lanes squeezed between rows too (`{ a: 1, y, lo, hi, need
  }`), and `layered()` puts that much more room under the box above them in each column they cross (`rowMin[l][i]`,
  `res.cols`), in up to six rounds with the column gaps. Ports on one side of a box are at least 10 px apart where the
  side has room for that nearer its corners. Top to bottom, a row's last box is never moved on (a box wider than a row
  would be moved for ever).
- **Bundles** (0.28.0, `lib/bundles.js`; `ui/layout.js`: `_bundleOn`, `_bundlesOf`, `_layered`, `_bundleArrows`, `_trayTitle`,
  `_renderTrays`, `_bundleFrame`): boxes wired exactly alike (`findBundles`: the same arrows, of the same kinds, to
  and from the same boxes; four, or three linked to two) are laid out as one box (`_layered`: `bundledGraph`,
  `trayGrid`, then each member put in its place in the grid) and drawn in a tray (`.trays`, between `.frames` and
  `.edges`) with one arrow per link (`e.of`: the arrows it stands for; lit, live or with a problem when any of them
  is; no bar, no check marks). Trays come from where the boxes are now, at every draw (`trayRects`: around those
  together, none with another box inside, a box moved away leaves), so they're never saved and never stale; a tray is
  one box to the router, its members aren't. A member traces its tray's arrows (`_busEdgesOf`); the tray's heading
  (`.bhead`) drags its members (`type: 'tray'`, one layout step); **Keep as frame** (`bdl-frame`) makes a frame where
  it is (the tray is then drawn without its own border). Layout → Show → **Bundle boxes wired alike**
  (`_flt(label).bundles`, per person) turns them off. A test about shared lines turns them off for its own invented
  function (`_setFlt(label, 'bundles', false)`).
- **Lookup tables** (0.30.0): `analyze()` marks a ref found inside a `variables` block (a script's or automation's, a
  variables step, `trigger_variables`) `via: 'vars'`; `_link` keeps `e.lookup` only while every ref of the arrow is
  one. Layout → Show → **Draw lookup-table arrows only when selected** (`_flt(label).lookups`, per person, default
  off): `_visEdges()` leaves them out unless an end is `_sel`; `_visEdges({ layout: true })` (`_place`, `_layOut`, and
  the bundles found in `_bundleArrows`) leaves them all out; `{ all: true }` keeps them (spoken words, keyboard
  moves). Marks: `.lku` (looks up N, on the reader), `.lkby` (looked up), the Key's line; `_kindHead` groups a box
  only looked up as such (`looked_up_only`). The uses engine, Problems and the sandbox read configs, so they're
  untouched.
- **Connectors** (0.30.0, `lib/connectors.js`): `longArrows(keys, edges)` finds arrows `LONG_SPAN` (3) or more columns
  ahead or `LONG_BACK` (2) back, with the layout's own columns and loop arrows (`layeredOnce`'s rules); `ui/layout.js`'s
  `_longIds()` runs it on what Auto-arrange lays out (sorted keys, bundles as one box) and again on what's left until
  none are long (memoised per shape). `_isLong()` adds `drawnLong`: drawn far against the flow where the boxes are now
  (across a fold, or moved by hand). Layout → Show → **Draw long arrows as connectors** (`_flt(label).connectors`, per
  person, default off): `_visEdges()` leaves them out unless an end is `_sel`, it's in `_focusEdges` (a chain or a run
  lit) or live; `{ layout: true }` leaves out `_longIds()` only; `{ keepLong: true }` keeps them (the focus, `_cxOf`).
  Marks `.cxo`/`.cxi` with counts, the Key's line, More's **Go to** (`cx-go`, `_cxGo`). `_kindHead` names a box with
  only long arrows (`only_long_arrows`). A side too short for more than three ports when its arrows sit in buses at
  their other ends can still come out under 16 px with lookups on (a router limit, not fixed: changing the bus rule
  moved the crowding elsewhere).
- **Sections** (0.30.0, `lib/sections.js`, `ui/sections.js`, part `sections`, owns `_secView`): a frame with `section:
  { members, view: { nodes } }` in the shared layout (`cleanLayout` keeps a piece in the first section that lists it).
  Its list changes only by the person (`_secMake`, `_secAdd`, `_secOut`, `_secUnmake`, each a layout step via
  `_secEdit`; `_secAsk` after a drag). Folded is per person (`_data.ui.folded[label]`, `_secFold`, no undo step): the
  frame is drawn as a box (`.frame.folded .secbox`, at `foldRect`), its pieces `.infold`, their arrows merged into its
  own (`_secInto`, `mergeInto`) and routed as a tray (`_secTrays`); with only folded sections, Auto-arrange lays them
  out in `_place` as boxes (`_secArranged`), else `_arrangeFramed`. `_select` unfolds (`_secReveal`). Open
  (`_secOpen`, `_secView`) narrows `_visibleKeys` to its pieces and ports (`.secport`), hides frames and notes, and
  places from `section.view.nodes` (`_nodesOf(L)` everywhere a place is read or written); `.secbar` goes back
  (`_secClose`).
- **Top to bottom** (`layout.dir = 'down'`) reuses all of it on a board turned a quarter turn: boxes are laid out and
  routed with width and height swapped, then the arrows are drawn inside `<g transform="matrix(0 1 1 0 0 0)">` (a
  reflection across the diagonal). Text and marks are placed outside the group so they aren't mirrored. Wide rows wrap
  (end points move down a row, starting points up).
- **Frames** (0.23.0): frames live in `.frames` behind `.nodes` so clicks inside always reach boxes. Selecting a frame
  (`_selFrame`, by clicking its title, its 10 px border band `_frameBorderAt`, or placing one) raises only its 8
  fixed-size handles (`.frameov` / `.fh`) and floating bar (`.framebar`: drag grip `.fbdrag`, **Move frame alone**
  toggle `_frameAlone`, Rename, Delete) into `.vp` screen space above `.nodes` (`_positionFrame`, synced on
  pan/zoom/drawer). Dragging `.fbdrag` or `.fhead` moves the frame alone when `_frameAlone` is on or **Alt** is held;
  keyboard `Shift+Arrow` (or `Arrow` on a focused `.fh`, `Alt+Arrow` to move alone) resizes/moves with Undo
  (`_frameKey`). 0.23.1: the bar is laid out like the box's bar (grip and name, Arrange inside, Move frame alone, then
  Rename and Delete as icons; the grip can't be text-selected, so dragging it twice doesn't start the browser's own
  text drag, and a double-click right after a drag isn't a rename). Auto-arrange with frames (`_arrangeFramed`,
  `lib/frames.js`): membership read first (`frameMembers`), each frame's boxes laid out inside it (`fitInFrame`, the
  frame grows), the rest laid out clear of the frames and kept boxes (`clearOf`); **Arrange inside** (`_arrangeFrame`)
  does one frame's boxes alone.
