# Pages, the list, the lenses and the panel

What the page shows and where it is: addresses and Home, a function as a list, the timeline and History, a box's panel.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

- **Pages and Home** (0.37.0, the GUI rebuild's first phase; `lib/router.js`, `lib/home.js`, `ui/home.js`, part
  `home`): addresses under the panel's prefix are `''` (Home), `/<label>` (a function, as ever) and
  `/-/<page>[/<part>…]` (a page; `-` is reserved, since Home Assistant's slugifier can't make a label id of it).
  `parseRoute`/`routePath` are pure; the `pages` part's `_followRoute`, `_pushRoute` (a function) and `_pagePush` (a page) do the
  navigating. `this._page` (core's: `{ page, parts }` or null) is the page showing; `_showPage(pg, { fromRoute,
  replace })` draws it into `.page`, an overlay inside `.stage`, with `.vp` and `.drawer` made `inert` (the canvas
  keeps its size and state underneath); `_leavePage()` (from `_open`) takes it off;
  `_pageDraw(name)`/`_pageTitle(name)` are the tables a new page joins. The panel opened at its own address shows Home
  and reads no function until one is opened; with no functions there is no Home (the welcome). Home's cards:
  `_homeCard`, a tag for paused or off (`_homeTagHtml`), a line of its own for why it needs a look (0.39.0b10, `_homeNeedHtml`: the first
  of `homeNeeds`, as a `go` to that check, that automation's runs or its Problems) and the order (`homeOrder`, the person's choice since
  0.38.0: see Home's order). The left column (`ui/list.js`) is navigation: `.lnav` (Home, Map, Sort into functions,
  Home health, and since 0.39.0 **Tools**, a fold over the rest: `_navTools`, `ui.navMore`; a tool's page showing keeps its button), the
  functions, `.lfoot` (Help). A card says **Paused** only while the function has a hold (`_pauseOf`, the
  integration's word); automations off for any other reason are a gray count (`homeOff`, `offWords`: "3 of 10
  automations off", tag `off`, which moves no card; `homeNeeds` is 0.39.0b8's one answer to "does it need a look", see The
  look), said beside the function's name on its board too (`ui/onoff.js`'s
  `_offState`, `_offChip`, `_renderOff` from `_renderPause`; `off-list` lists which, `off-pick` goes to one; not in a
  version tab). Home shows every function's card at every width. The fake's panel route follows the address
  (`routeNow`, on `location-changed` and `popstate`), as Home Assistant's panel resolver hands it on. **Home health as
  a page** (step 3): `/-/health[/<section>]`; `page()` in the kit is a page's frame (lead, help, body; the tool keeps
  its class, `.hhdlg`); `_pageLeft(name)` is what a page stops when it's left (`_closeModal` no longer ends Home
  health's look), `_pageToBoard()` goes from a page to the function's board under it. `_hhPage` starts the look when
  the page shows and keeps it while it does; `_hhDraw` draws every section and shows one (`HEALTH_TABS`,
  `healthCounts(res)` in `lib/health.js`; `hh-tab` replaces the address). `_hhSections` (0.39.0b10) shows those
  with something in them, or not read whole, as tabs, and on a phone under one another with a button for each; those with nothing (a count
  of 0; null is still being read, and is shown) are together behind the last, and `_hhToSec` goes to the one the address names. `_hhOpen` while it
  shows looks again. Home's card reads `_hhSummary()`: the newest look at the whole home is the store's answer `"home"`
  (0.39.0b9: the page's own look, or `_hhPrime`'s light one, `_hhLoad(r, { light })`: no template traps, no attributes; what
  the page read of those holds until a config is saved), counted anew at each draw (`_hhNow`) and never stamped by one. It is
  made again when `_hhSumDue()` says so: ten minutes after it was read, or one once anything it is of changed. What it
  couldn't read is `healthMissed(res)`, by section. `_hhRunLine()` and a card's figures say how the checks **stand**
  (`_checkStand(label)`: ok, failed, unsure, old). **Labels, Snapshots and Replace as pages** (step 4):
  `page()` takes `title` and `back` for a view under a page's first; a page's foot is `dialogFoot` (`cancel: false`
  where the way back is at the top), and `modal-cancel` inside `.page` is `_pageBack()` (up one view, else Home).
  Labels: `_lmPage` reads the view from the address (`[]`, `[lid]`, `[lid, 'merge' | 'delete']`; a label that's gone
  is the list, with a toast), `_lmGo` sets the state and navigates, and arriving by address reads what refers to the
  label as `_lmGo` does. Snapshots: `_snapPage` (`[id]` is Put back: `_snapPlanLoad`; put back, the list takes the
  plan's place in history). Replace: `_repState(opt)` makes the state, `_repOpen` shows the page, `_repPage` draws the
  frame once (`_rep.shown`) and then only `_repDraw`, so the column drawn again keeps the pickers; what's picked is
  the page's (not the address's) and goes when the page is left (`_pageLeft`), never when a dialog over it closes
  (`_closeModal` ends only Template Studio and Explain now). Opened at a page's address (a reload), boot shows that
  page. **Not in any function yet, and Sort into functions** (step 5): `lib/loose.js` `looseItems(ids, roles, fnsOf,
  devOf)` (pure; a function suggested only by wiring: `starts`, `runs`, `changes`, `checks`, `ran`, `switched`,
  `device`; `with`: the helpers and scenes only that item uses, in no function). The manager's `_scanRoles(read)` is
  the scan both it and Home use (Home passes `_liveConfig`). Home (`ui/home.js`, owns `_loose`): `_loosePrime`
  3.5 s after Home shows and whenever `_looseKey()` (which automations and scripts, whose they are, `_cfgGen`) has
  changed; the list drawn leaves out what a function has by now, so an Add's row goes and an Undo's comes back with no
  read. `_homeAddTo` is `_labelMany` (one step). The import manager is the page `sort` (`/-/sort[/labels|/pick]`):
  `_mgrState`, `_openManager` (sets the state, shows the page), `_mgrPage` (draws when the tab shown isn't the one
  asked, `g.shown`; the column drawn again doesn't redraw it), tabs replace the address; `_mgr` is kept between
  visits. With no functions there is no Home: `_followRoute` leaves a page for the welcome. `docs/home.md` is Home's
  page.
  **Template Studio as a page** (step 6, `/-/studio`): `_twOpen(opt)` makes `_tsw` (closing whatever dialog asked for
  it) and shows the page; `_twPage` draws the frame once (`tw.shown`), then the studio's own `_twDraw` does the rest,
  so the column drawn again leaves fields, pickers and the preview alone. Explain stays a dialog, over the page
  (`fromWizard: true`; `_txBack` only closes it: the studio under it was never closed, so no snapshot of its state is
  taken any more). `_closeModal` ends only Explain now; the studio's preview flow is given up by `_pageLeft('studio')`
  (`_twClosed`). `_pageDone(label)` (`ui/pages.js`) is where a page's finished work lands: the function it was for, else the
  board under the page, else Home (the studio's three saves use it).
- **The list** (0.37.0, the rebuild's second phase; `lib/outline.js`, `ui/outline.js`, part `outline`, owns `_ol`): a
  function as rows, beside its board. **Board | List** (`.viewsw` in the header, `ol-view`; `_olView()`, kept per
  person in `_data.ui.outline` under `wide`, `narrow` or `card`: a narrow board opens on the list, a dashboard card
  stays on the board). It reads the model and nothing else: `_olRows()` from `_visibleKeys()` and `_visEdges({ all:
  true })`, a row's state line from `_status(n)`, its wiring from `_conn`, its problem from `_probTitle`.
  `outlineGroups` says which heading a piece comes under (`in`, `logic`, `mid`, `out`, `loose`, `related`; an arrow to
  a related automation or a flow doesn't count; an outside item is an input or output like a member, tagged Outside; a
  test button or monitor is no row), `outlineSort` the four orders, `outlineFind` the search. The list (`.outline`,
  inside `.vp`) lies over the canvas, which keeps its zoom, place and selection (`.vp.ol`, `.world` inert); `_onDown`
  and `_onWheel` leave what starts in it alone. A row selected is `_sel`, and its panel opens beside the list as a
  box's does. `_olApply` (from `_render`, `_clearWorld`, `_checkCompact`) puts the view on the page, `_olStates` (from
  `_refreshStates`) keeps the rows up with the states in the same pass as the boxes, `_olMark` (from `_applyFocus`)
  marks the selected row and what is lit (`.lit`, `.now` with `aria-current="step"`, the rest `.unlit`), `_olFit`
  (from `_fitLitbar`) keeps the list beside an open drawer, `_olPad` leaves room for the lit bar and ends the list
  above a phone's sheet. Up, Down, Home and End move between rows without selecting; Space selects; Enter and a
  double-click open as a box's do. A test about the canvas on a narrow board asks for the board first
  (`onBoard(page)`); `openFn` waits for the boxes to be attached, not seen.
- **Home's order** (0.38.0; `lib/home.js`, `ui/home.js`, `BoardSync`): `HOME_SORTS` (name, the start; prob, area, size,
  ran, changed) or an order of the person's own, at most `ORDERS_MAX` (10). `_homeCards()` is the cards in order,
  `_fnOrder()` the labels (the left column's too). Kept as `{ sort, orders: [{ id, name, order }] }` (`cleanHomeView`)
  under a user-data key of its own, `<key>_home`, **not in `_data.ui`**: that is written whole by whichever page was
  touched last, so an order made on a phone would be lost to a computer left open. `BoardSync.homeChange(fn)` makes a
  change on what is stored now, one after another; `homeRead()` when Home shows. Arranging is `_harr` (`{ id, name,
  order, said }`; `_homeArrHtml` draws the functions alone, `.harr`, with a bar that sticks): a handle is dragged,
  clicked for a menu, or moved with the arrow keys, and nothing is kept until Save. **When a function last changed** is
  the Hub's (`entities.py`, `_note_changed`: the slow look's fingerprint against the one kept in
  `.storage/functions_board.changed`, so what changed while Home Assistant was off counts), handed out as `changed` by
  `functions_board/get` and told with `{ what: 'changed', label, at }`.
- **A function's areas** (0.38.0): `layout.area_id`, a list of Home Assistant's area ids (that key, so the anonymiser
  knows it), read with `_areasOf(label)`, set in the function's Edit dialog (`_areasSet`, a note in its undo step). On
  purpose not the area of the function's device: an action aimed at the switches of an area would reach the function's
  own Pause switch. `LAYOUT_ASIDE` in `const.py` (`view`, `area_id`) is what a layout keeps that is no part of a version:
  never saved in one, never a change since one, left alone by a switch (`ver_diff.js` leaves out the same two;
  `tests/shared/layout.json`).
- **The timeline** (0.37.0, the rebuild's third phase; `lib/timeline.js`, `ui/timeline.js`, part `timeline`, owns
  nothing): one model for every list of what happened. A row is `{ id, t, kind, key, tone, cause, from }` (`TL_KINDS`;
  `from` is the source's own entry, for the words): `tlFromDebug` (History's entries), `tlFromSandbox` (the sandbox's
  log, whose `cause` is the entry that led to it), `tlFromCause` (a Why? chain, newest first). `tlFilter`/`tlCounts`
  are the tabs (`TL_FILTERS`; a note is kept by every tab and counted in none). What led to a row: `tlChain` by the
  rows' own causes, `tlDebugChain` by what History's entries say of themselves (its latest run before a change, what
  triggered a run within a minute, a person's call within five seconds). What a chain lights: `tlLit` (the boxes in
  order, the arrow for each move either way round) and `tlLitAt` (lit so far; a run's own path at the end);
  `_lightSteps` and `_dbgChain` call them. `tlStep` steps through a list and stops at its ends. `_tlRowHtml(r, { time,
  icon, main, sub, on, cls, attrs, lead, extra, plain })` is a row of any timeline (a button: time, icon, what
  happened, a line under it, its tone as a color class); each list writes its own words and hands them over.
  `_tlBarHtml(which, at, what)` is the step bar (`tl-first`, `tl-back`, `tl-fwd`, `tl-last` with `data-tl` naming
  whose list; `at` from `tlStep` in time order, so back is towards what came first) and `_tlGo(which, dir)` hands the
  step to its list and keeps the focus on the bar. `_fitLitbar` hides the bar that names what's lit (`.covered`) while
  a drawer leaves no board to see.
- **Find or do anything** (0.39.0; `lib/palette.js`, `ui/palette.js`, part `palette`, owns `_pal`): the one search, in place of the
  column's own. Opened by the column's field, `.palb` (where the column is away) or `/` (`_hotkey`; Ctrl+K is Home Assistant's own
  quick search and stays its). `palFind` orders the rows; `_palFns`, `_palActs`, `_palPages`, `_palThings` make them. An action is never
  written again here: a row names a button's `data-act` and `_doAct` (core) sends it through `_onClick`, on the toolbar's own button
  where that is in sight, so a menu opens there and Pause asks there. In a version's view only `VER_OK_ACTS` are listed. A new toolbar
  button or page belongs in `_palActs` or `_navTools`.
- **The panel's edge** (0.39.0, `ui/inspector.js`): `.shgrip` is one grip with two shapes: a phone's sheet's, and beside the board
  (`.side`) the drawer's left edge. Its width is `--fb-dw` on `.stage` (the defaults in `styles.js`; `_inspWidth` sets it for a width
  the person chose, `ui.pw` by `_sideKind()`, or the whole width, `_insp.full`), so the drawer and the grip always agree.
- **Compact rows** (0.39.0): `ui.tight` → `.board.tight`, which only redefines the scale's tokens for the list, the panel, pages and
  dialogs. The world isn't in it: boxes keep the geometry the layout tests hold.
- **Edits and checks in History** (0.39.0; `fnlog.py`, `lib/fnlog.js`, `ui/fnlog.js`, part `fnlog`, owns `_fl`). `FunctionLog` keeps, per
  function, what was changed and what its checks said: `log` (days, each label's marks and last print) and `log.<hash>` (a label's rows
  and the pieces before and after). It hears nothing of its own: `Hub` (`entities.py`) hands it what a change is seen by (`look`, with the
  state `Switch.state()` read anyway) and what a version, Pause or Resume said (`changes.py`), so an edit is seen wherever it was made,
  and one made while Home Assistant was off is seen at the start and says so (`code: away`). Saves within ten minutes are one row. A
  switch's own writes aren't an edit. `functions_board/log`, `/log_change` (the pieces of one, read when picked), `/log_checks` (kept
  only when they say something new, or after an edit), `/log_keep` (0 keeps none and deletes them). In the page the rows are entries of
  the debugger's own list (`_dbgLog`; kinds `edit` and `check`), however old, so there is one list and one timeline model. `followed()`
  counts what came after a change until the next one, out of that list. *Put back* is `applyChanges` over exactly what the change left
  (`_flBack`), an undo step like any other. `_dbgSlow` marks the runs far longer than their automation's own (`slowRun`, `lib/early.js`).
- **The lenses and History** (0.37.0): the toolbar's `.lens` buttons (`data-act="lens"`, `data-v` now | history |
  sandbox | versions; the one showing is `aria-pressed` and `.on`) say what the board shows of the function. A lens is
  the drawer's mode, so nothing is kept: `_lensOf()` (debug, cause, and a frame opened with a way back are History),
  `_lensGo(v)` (the one showing pressed again, or Now, closes the drawer), `_lensDraw()` (from the Drawer's `show`).
  Tune stays a button. **History** is the drawer's `debug` mode (`ui/debug.js`): `_openDebug({ key, tab, keep })`
  (narrowed to one piece: `_dbg.only`, a box's History tab; `keep`: as it was left, for Back from a trace or from
  Why?; open already, it only changes what it shows). Newest first (`_renderDbg` reverses; a list scrolled down holds
  still when rows come in). `_dbgTraces` keeps the stored runs from before the reach as `old`, shown only under the
  Runs tab or when narrowed (`_dbgShown`), under the `.dbold` line. `_dbgPause` (`_dbg.paused`: `_dbgResume` leaves it
  alone). The reach is `_dbgBack` (`_data.ui.dbgBack`: 15, 60, 360 or 1440 minutes, `DBG_MAX` entries). A row picked
  keeps its chain (`_dbg.chain`, ids oldest first) and `.dstep` has the timeline's step bar (`_dbgStep`: that moment
  at once, `_lightSteps(…, { atOnce: true })`) and `dbg-why` (`_go` to the place `why`, with the way back to that run: `docs/dev/structure.md`, Going somewhere). The sandbox's log is the timeline's rows too (`_sbxRow`) and its flow bar has the same step bar
  (`_flowStep`). **Test buttons** (`_toolRun`): under the Sandbox lens they act on the sandbox at once; anywhere else
  `_confirmTest` asks every time, `test-sbx` (`_testTry`: opens the sandbox without its intro and runs it there) or
  `test-confirm` (for real). The Test dialog's foot is `_testFoot` (`test-run-sbx` and `test-run`). A
  test that needs a toolbar lens clicks `.tools [data-act="lens"][data-v="history"]`.
- **The panel** (0.37.0, the rebuild's fourth phase; `lib/inspector.js`, `ui/inspector.js`, part `inspector`, owns
  `_insp`, `_chkMore`): nothing floats over the board. The rules are pure (`inspKind`, `inspTabs`, `inspTab`,
  `inspRemember`, `inspHolds`, `inspActions`). Underneath it is still the drawer (one mode at a time). **A box's
  panel** is the drawer in `overview` (`_openOverview`, `_ovDraw`: what the box is and does in words, the first four
  triggers and checks and six lines of steps: `_ovLogic`; since 0.39.0b10 a step that holds others is said by what is in it, `stepLines` in
  `lib/ver_diff.js`, and one switched off is counted), `tune` with a `key`, `impact` (Uses), or `debug` narrowed to one piece (`_inspBox()`);
  each of those views puts `_inspBarHtml(key, tab)` under its head (`.ibar`: the box's actions `.iacts` from
  `_inspActs(n)`, shown only for the box that's selected, then its tabs, `insp-tab`) and calls `_inspAt(key, tab)`. A
  box has only the tabs that fit it, and the tab last used is kept by kind of box for the visit. `_nodeActs(n)` is a
  box's own actions in order; the panel's buttons are Edit first and up to two of `INSP_MORE` (toggle, test); the rest
  is `node-more` (`_nodeMoreItems`). Edit, double-click and Enter are `_openItem` (Home Assistant's editor; a
  builder's script, its builder). **It follows the selection**: `_select()` ends with `_inspFollow(false, was)`, a
  gesture (a click, Space, the arrow keys, a row, Find) adds `_inspFollow(true)`; 120 ms later `_inspShow(asked, own)`
  opens, moves or closes. `own` is noted when the selection changed (the panel open then was that selection's): only
  the selection's own panel is closed or moved, never one opened since or for another box. Not asked, a panel is never
  opened over something else. A lens, Home Assistant's editor (`frame` with `edKey`) and Tune with unsaved changes
  keep theirs. Opened by the selection it doesn't take the focus (`_drawerNoFocus`); Tab from the box or row goes in
  (`_inspFocus`). It is narrow (`.drawer.ipanel`, `_inspWidth`), and `_showBox` keeps the box in sight. Under a lens
  the selected box's actions are a row at the lens's top (`.ibarh`, filled by `_inspBarRefresh`; the sandbox's own
  actions under the Sandbox lens). **The function's own panel** (`_inspFn()`: `tune` with `fn`, `problems`, `checks`)
  has `_inspFnBarHtml(tab)` (`.ibar.ifn`: Tune, Problems, Checks with counts; `_inspFnGo`; `_inspFnRefresh` keeps the
  counts). `_openChecks`/`_checksDraw` is the Checks tab (`.fchk`: a row a check, how it did from `_checkResOf`, Run
  and Replay, `chk-more`); `_checksHtml(label, { sandbox, can })` draws the same rows in the sandbox's Checks tab. **A
  phone's sheet** (`.drawer.sheet`, set by `_inspWidth` when `_compact` and the panel is a box's or the function's):
  67% high, `.full` the whole screen; the grip is `.shgrip` (a button beside the drawer: `sheet-size` →
  `_sheetToggle`; dragged, `_sheetDown`); `_sheetSee` keeps what was tapped in sight, `_openHeight()` is the board the
  sheet leaves. The lenses and Home Assistant's editor keep the whole screen. `_renderNodebar` now draws only the
  handle an arrow is drawn from. **Layout → Show** (`_showItems`, `menuitemcheckbox` items, `_setShow`, `_nrSet`)
  holds what the board shows; the Key only explains marks. Where every kind of action lives: `docs/design.md`.

**The phone app's safe areas** (0.39.0b3, found on a real phone). Home Assistant's Android and iOS apps draw edge to edge
and hand the page the safe areas as `--app-safe-area-inset-*`; the frontend turns them into `--safe-area-inset-*` and
`ha-panel-custom` pads itself by the top and bottom ones. `.board.m-panel` was `100dvh`: under that padding the page was
taller than the screen by the two insets, so any scroll that reached the page took the board's header off the top, and
the toolbar was cut at rest. It is `calc(100dvh - var(--safe-area-inset-top,0px) - var(--safe-area-inset-bottom,0px))`.
`tests/e2e/regress.test.js` holds the board to what the frontend really does (it sets the app's variables and reads
`ha-panel-custom`'s padding): if Home Assistant pads the panel another way, that check fails first.

**A page that uses the drawer** (0.39.0b3: the map). A page covers the board, and `_pageSync` makes the board and the
drawer inert under it; a page whose plug says `drawer: true` keeps the drawer live. The map's page is then the picture
alone (`.fbpage.fmap.fmfull`: no padding, one bar `.fmbar`, `.fmscroll` in all the room under it), and its words are a
drawer mode of its own, `map` (`_fmDrawer`: open while something is picked or `f.list`; its `leave` hook lets the pick
go, on the next frame so a page being shown isn't shown again from inside its own closing of the drawer). `_fmPick` of a
function goes through `_showPage` for the address, which closes whatever drawer is open: `f.keep` holds the map's own
through it. The drawer carries the class `mapd`: `.stage:has(>.drawer.mapd…)>.page` makes room for it (beside it, or above
a phone's sheet, which `_inspWidth` makes of it as of a box's panel). Before, the words were a column of the page and came
first on a phone: a screenful of links with the picture under them.

## The look (0.39.0b6)

From a revision of the board made outside (it kept the board's structure and changed its colors, space and headings).
What was taken, and where it is:

- **Surfaces** are tokens on `:host` (`lib/styles.js`: `--fb-paper`, `--fb-rail`, `--fb-line`, `--fb-tint`,
  `--fb-chip`), mixed from the theme's colors, and one block of rules at the end of `STYLE` puts them on. `--fb-w-bold`
  (600) is for names and section titles; `docs/design.md` has the rule.
- **A marker per kind of section**: `--mk` is set on `.olsec[data-key=g-…]` and `.tune.tone1>[data-key=…]`, and the
  heading's bar and the rows' icons take it. A new kind of section gets its color there.
- **Jump bars** (`.jump`): `ol-jump` (`ui/outline.js`, only in the order "by what it does", only with two sections or
  more, hidden under a phone's sheet) and `tune-jump` (`ui/tune.js`: `heads`, collected as the sections are made).
  Each scrolls its section to the top and gives its heading the focus.
- **Home's counts** are `homeCounts` and `homeFilter` (`lib/home.js`, `HOME_FILTERS`): one rule counts and filters, so
  a count never says a number its list doesn't show. **What needs a look** is `homeNeeds(card)` (0.39.0b8: problem, run,
  check, look), and the count, the filter, the order `prob`, the line on the card and the red of the Failed figure all ask it. A failed check is counted
  as a check and not as a problem too (`probs.ce`, `cw`). `runBad` is
  Home health's own list (`_hhFailed`: `lastFailed(res)`), so it is known once Home has looked. `healthLook(n, k)` is what of
  a section Home counts: the page's number, less an automation in YAML without an id. The filter is `_homeFlt`, the page's own, never kept, and never
  the order's (Arrange has every function). **A card's links** (`_homeLinks`) are `go` with a
  panel: Edit, Checks, History; in a phone's rows they are the menu of its ⋮ (`home-more`).
- **Home as rows** (asked for after the rest): `homeView(ui, key)` and `homeViewSet` (`lib/home.js`, `HOME_VIEWS`).
  The choice is in the person's own `ui.homeView`, by the same width key as Board | List (`_olKey`, which the list
  offers). There is one card markup: rows are the class `hrows` on each `.hcards` and the rules under it in
  `lib/styles.js` (the links' words are hidden to the eye only; a phone's row drops what the function is made of
  and its bars, and has its links behind ⋮). With none chosen a phone has rows and a wide board cards. A new thing on a card needs a place in the row too. Arrange keeps its own layout.
- **A card's figures** (0.39.0b7): `cardFigures` (`lib/home.js`) from what `_actCard` (`ui/early.js`) gives; drawn as
  cards only, where a row has the small bars. They read nothing new: the same `functions_board/activity` answer.
  `activityCounted` says how many of the 14 days were counted, and a figure nobody worked out is a dash, never 0. Checks is
  there only on a function that has any. The figures are `aria-hidden`: the chart's label says them in a sentence, and a `.srt` span the checks.
- **Not taken**, each a feature of its own rather than part of the look, and cheap to add on these: favorites (stars
  on cards, a count of them), the column's width dragged, a brand line over the column, a
  zoom percentage that resets, a button that hides the toolbar, a panel widened to the whole board, and scopes in
  Find. Favorites would need the order kept by the integration to keep them too.

## History's reach (0.39.0b7)

It shows the latest `HIST_LATEST` events: the last `DBG_BACK` minutes first, then backwards until it has them (no choice of
its own: the maintainer's call. The control over it, "From the last", went in 0.39.0b8: all it still did was move a line across a
list that fit). **Nothing is stored for it**: Home Assistant's recorder is the rolling
store, with what caused each. `_dbgFill` reads the logbook backwards from there, a longer stretch each time (`histOlder`, `HIST_SPANS`), until there are enough.

- `g.from`: everything since then was read. A row older than that is `old` (the traces and the function's own log reach
  further back) and shows only among the runs, or when narrowed.
- Narrowed to one piece, it is read **for that piece alone**, and `g.reach` has how far; `g.from` doesn't move, or the whole
  function's list would have holes.
- The integration fills the recorder's two gaps: a stop by a condition (`_dbgStops`, from `functions_board/activity` with
  `ids`) and how a run ended whose trace is gone (`runEnded`, from the runs it keeps; `exec: 'gone'` when nobody knows).
  Such a row has `gone: true`: no trace is asked for or offered.
- **Why?, from a row** (0.39.0b8, `_dbgAsk(e)`): a run its conditions stopped has no logbook entry (Home Assistant fires
  `automation_triggered` only once they pass), so nothing can be followed back from it. It asks about the entity the failed
  condition read (`e.stop`; `lib/stopped.js`: `stopOf` for a trace, `stopAt` for a place alone, `stopAsk` for what the logbook can
  be asked of it).
  Asked about a moment, `_openCause` reads up to that moment (`causeRows`' `at`: never a change after it; a day, a week, thirty
  days back), and says so when the logbook has nothing there, or something else than the run saw (`z.saw`).
- **Why a run stopped has one reader, `lib/stopped.js`** (0.39.0b9; there were three, each picking its own part of a trace). It goes
  by how Home Assistant decides: the last condition looked at is the one that decided, but for an "or" that failed and an "and"
  under a "not", where every part had a say. `tests/shared/stops.json` is what a real Home Assistant answered
  (`tests/backend/test_stops.py`, `FB_RECORD=1`), and `tests/stopped.test.js` holds the words to it. A new kind of condition is a
  case there first.

## The room a panel leaves (0.39.0b7)

`_viewRoom` (`ui/view.js`), asked from `_inspWidth` at every draw and answered when the room changed: `_room` keeps the view
from before and the one it made. Closed, the view goes back **only if it is still the one it made**; moved meanwhile, by a
person or by a moment lit, it stays. A box's own panel (0.39.0b10) brings the box and those an arrow joins it to into the room
(`_selRoom`: nothing moves when they are in sight already; else the nearest first, as many as can be read together), 320 ms after it
opens, so that the second press of a double one still finds its box. **Fit the selection** (`fit-sel`) is the same, asked for. The view it makes isn't saved. It goes no smaller than
half size (0.39.0b8: at 40% no name can be read), and a panel starts at 45% of the board, 620 px at most.

## A phone's own layout (0.39.0b7)

The maintainer's rule: the two needn't match. Density is dealt with on a phone (`.board.compact`, or `this._compact` where
the HTML differs); a wide board keeps its words in sight.

- `lead()` (`lib/kit.js`): every page's and panel's explanation. Folded on a phone unless `full` (nothing in the list yet).
  Edit's is one line of words over one row of tools (Find, Arrange and, on a phone, ⋮ with Hide suggestions; 0.39.0b8). The
  Map opens on its List there. A dialog's lead says what it is about to change and is never folded. A page drawn whole each time wraps its HTML in
  `leadKept`.
- The list's head is `shut` behind the jump bar's first button. Closing it clears what was typed.
- Undo and Redo are hidden while there is nothing to undo, not merely off.

## What came of something (0.39.0b10)

From an outside review of the screens. The rules people see are in `docs/design.md` (Result, Evidence, its buttons, and the rules at
its end); this is where they are.

- **One way to show an outcome**, `lib/kit.js`: `sign(how)` (`SIGNS`: a shape for each, held apart by `tests/kit.test.js`), `result({…})`,
  `evid(text)`, `acts(list, apart)`. Home health, Problems, Checks, Compare, Explore and History draw with them. A new list of
  outcomes is a `result` per line, not markup of its own; what sets a line aside goes in `apart`.
- **Checks** (`ui/inspector.js`: `_checksHtml`, also the sandbox's tab): what they came to together (`_chkSumHtml`, from `_checkStand`), each
  as a `result` (open when it failed or can't tell, else once pressed: `_inspState().chk`), the rules, the ways to more. A closed row still
  says what weakens its pass (`.ckweak`). The order is the person's; a failed one is gone to, not moved up.
- **The words of a check's outcome** are `_expText(x, got, r)`: with what came, "Garage open timer should end idle; it ended active".
  `ended(s)` (`lib/constants.js`) gives a reason its full stop where one follows another.
- **A sheet's height**: `_inspFull()` (`S.full`, by hand; a comparison on a phone has it by itself unless it was made lower, `S.low`).
- **A message** (`_toast`) stands where `_toastPlace()` puts it: in the part of the board a panel leaves, over the foot, the step bar or the
  zoom buttons. Asked again whenever those move (`_fitLitbar`, `_inspWidth`).
- **A dialog closed** gives the focus back to what it was opened from, as it is drawn now (`sameAct`, `ui/tools.js`), unless whoever closed it put
  the focus somewhere already.
- **What lies over the top of a list** (the version tabs with their strip, a section's bar) says where its rows start: `_olTop()`, asked
  whenever their size changes (core's `_watchSizes`, one `ResizeObserver`) and when the tabs are drawn. **Nothing of one function is left on
  the next**: what it had open, lit or put over it is let go in `_open` (`!keep`). `panel.test.js` opens a function after several such
  things and holds the board's own parts (classes, styles, places) to how it is by itself: something new that leaves a mark on them gets a
  line there.
- **What is drawn differently on a narrow board** is drawn again when the board crosses that width (`_checkCompact`: the page and the
  sandbox). A new view whose HTML asks `this._compact` has to be one of those, or drawn at each change anyway.
