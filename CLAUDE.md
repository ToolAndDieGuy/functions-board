# Functions Board: notes for working on it

A Home Assistant custom integration that shows each "function" of a home (a label grouping automations, scripts,
helpers and devices) as a board of boxes and arrows, with tools to edit the wiring, debug runs, test, and try a
function out in a sandbox. Published through HACS. Read this before changing anything.

## Where things are

- `custom_components/functions_board/`: the integration. Python is small: `__init__.py` (panel, hashed static path `/functions_board_static_v/<digest>/`, served from a copy of `frontend/` in `.cache/functions_board/<digest>` so an update before the restart never mixes modules, plus unversioned `/functions_board_static/` fallback, optional lazy dashboard card loader, the board's store with its migration `_migrate_board`), `storage.py` (`Kept`: every store the integration keeps), `websocket.py` (admin-only commands; the board's shared store), `checks.py` (saved sandbox checks per function in `.storage/functions_board.checks`; they run only in the board, by the sandbox: 0.16.1 removed 0.16.0's Python re-implementation and its Repairs, and `_clear_old_repairs` in `__init__.py` deletes the `check_failed_*` Repairs it left), `nodered.py` (the Node-RED flow summary kept for every board), `versions.py` (saved versions of functions: metadata/active pointers in `.storage/functions_board.versions` and lazy per-function snapshot blobs in `.storage/functions_board.versions.<hash>`; kept only, validated against `VERSION_DOMAINS`), `sources.py` (derived helper sources/rules, plus optional `include_templates` for Template Studio), `zwave.py` (a Z-Wave device's values, read from the node Z-Wave JS holds, including multi-endpoint child devices), `missing.py` (0.16.2: a Repair per function whose automations or scripts use an entity, device, area, floor or label that's gone, from Home Assistant's own `entities_in_automation`/`…_in_script` helpers, never a config read or a simulation; automations turned off and the board's dismissals are left out; rechecked 10 s after a registry, reload, entity or board change), `diagnostics.py` (the diagnostics file and its executor-offloaded anonymiser; also `functions_board/diagnostics`), `tplwatch.py` (0.37.0: `TemplateWatch`, when template binary sensors were last on and automations last started by a template trigger, kept by listening only; `functions_board/template_watch`), `tplparse.py` (0.17.0: `functions_board/template_parse`, a template's tree from Home Assistant's own Jinja environment with every node's place `s: [start, end]` (Jinja's own parser, each `parse_*` step noting its tokens; `_fill` for nodes built inside one step) and `tags`; `functions_board/template_env`, its globals, filters and tests with `limited`), `config_flow.py`.
- `custom_components/functions_board/frontend/`: native zero-build ES modules (no bundler, no runtime dependencies):
  - `functions-board.js` (thin entrypoint: mixes UI parts onto `FunctionsBoard`, registers `<functions-board>` or hands off to `card-loader.js` via `<functions-board-app>`, registers `window.customCards`) and `card-loader.js` (~3 KB admin-gated lazy loader for `CONF_CARD`).
  - `lib/` (pure functions, loaded directly in Node via `tests/lib/board-lib.js`): `index.js`, `i18n.js` (`VERSION`, `STR`, `T()`, `P()`, `setLang`), `styles.js` (`STYLE`, `DEFS`), one module per service (0.22.0): `clock.js` (`Clock`), `link.js` (`Link`), `store.js` (`Store`), `draw.js` (`morph`), `writer.js` (`Writer`, `isWrite`, `errText`: the write gateway), `change.js` (0.36.11: `applyChanges`, `changeMoved`: one way to change things), `router.js` (0.37.0: `parseRoute`, `routePath`: the board's addresses), `home.js` (0.37.0: `homeTag`, `homeOrder`: the Home page's rules), `loose.js` (0.37.0: `looseItems`: what no function has yet, and what each is wired to), `tpltrue.js` (0.37.0: `notTrue`, `notTrueLevel`, `templateTriggers`, `lastOnFrom`, `tplSig`: templates not true in a while), `frames.js` (0.23.1: `frameMembers`, `fitInFrame`, `clearOf`: Arrange with frames), `drawer.js` (0.24.0: `Drawer`, the side drawer's one mode at a time with its leave hooks; `EditorWatch`, Undo for edits in Home Assistant's editor), `tune.js` (0.24.0: `tuneSteps`, `tunePut`, `tuneToggle`, `tuneEdits`, `durSecs`, `durLike`, `tuneBpFields`, `tuneHelperFields`, `helperAttrs`, `stepIdent`, `pinIndex`: the Tune panel's in-place edits and pin identities), `uses.js` (0.25.0: `buildUses`, what uses each entity: the index Where used and Home health share), `health.js` (0.25.0: `findConflicts`, `causesOf`, `intentOf`, `conflictProblems`, `findOrphans`, `ORPHAN_DOMAINS`, `findConfigIssues`, `findRunIssues`), `cause.js` (0.26.0: `causeChain`, `originOf`, `sourceEntity`, `isRunRow`, `WHY_DEPTH`: a change followed back through the logbook and kept traces), `impact.js` (0.27.0: `impactOf`, `KEEP_KINDS`, `ASK_KINDS`: who uses what's deleted or changed, by function), `bundles.js` (0.28.0: `findBundles`, `bundledGraph`, `trayGrid`, `trayRects`: boxes wired alike in a tray with one arrow), `connectors.js` (0.30.0: `longArrows`, `drawnLong`), `sections.js` (0.30.0: `frameKeys`, `sectionOf`, `foldRect`, `mergeInto`, `secCounts`); `runtime.js` (`PARTS`, `actionMap`), `constants.js`, `builders.js` (`notifyScript`, `cleanNotify`, `nbSame`, `notifyTargets`, automation recipes `leftOpenAutomation`, `motionLightAutomation`), `geometry.js` (`arrowGeo`, `orthoAll`, `focusSet`, `setCurved`), `wiring.js` (`analyze`, `findProblems`, `findQuietAutomations`, `markProblems`, `layered`, `findFunctions`, `nrGroups`), `ver_diff.js` (0.16.0: `diffConfigs`, `diffSnapshots`, `fmtDiffDur`), `snapshot_yaml.js` (0.16.2: `snapshotYaml`, `helperFromState`: the Diagnostics dialog's YAML of a function), `sandbox.js` (`class Sandbox`, `sbxEffect`, `sbxRewrite`, `SBX_PRELUDE`, `SBX_ETRIG`, `cleanCheck`, `runCheck`), `clean.js` (`cleanLayout`), `tpl/` (0.17.0 Template Studio rebuild: `catalog.js` generated by `scripts/gen_template_catalog.py` from Home Assistant's template environment, `words.js` (words for every entry), `explain.js` (`tplExplain`, `tplSteps`), `probe.js` (`tplProbes`: each step's value from its own text, rendered after the statements before it), `lint.js` (`tplTraps`, `tplFix`), `fields.js` (`tplFields`: an automation's templates and their places)).
  - `board-core.js` (`class FunctionsBoard extends HTMLElement`, `part: core`) and `ui/*.js` (`mix.js` plus one module per `PARTS` entry: `list`, `functions`, `manager`, `problems`, `tools`, `debug`, `arrows`, `sandbox`, `builders`, `explain`, `wizard`, `versions`, `nodered`, `diagnostics`, `tune`, `health`, `cause`, `sections`, `home`).
- `tests/home/`: what the test Home Assistant talks to (its README): an MQTT broker with discovered and YAML MQTT
  entities, Z-Wave JS on a five-node mock controller, Node-RED with the Home Assistant nodes, a phone in the mobile
  app. `tests/start-ha.sh` starts it first (state and logs in `ha/home/`), `tests/e2e/hasetup.js` sets each up through
  its config flow; `tests/home/home.js` has the helpers (Node-RED flows, Z-Wave reports, the MQTT message log). The
  base config has no automations using them, so the garage and the import's groups are unchanged: a test adds what it
  needs.
- `tests/board/yamlhome.js` (0.28.0): a function written as Home Assistant YAML (the Diagnostics dialog's "YAML of a
  function", read into JSON) loaded into the fake under a label of its own, with a state for everything it names; for
  layout work on shapes like a real home's. Its fixtures are invented; a real home's YAML stays out of the repo.
- `tests/`: everything below. `scripts/`: `bump.js` (version), `gen_sandbox_triggers.py` (see Sandbox),
  `demo_requirements.py` (what `setup.sh` installs before Home Assistant first starts).
- `README.md` is the short version (what it does, install, a quick tour, what it changes, questions, feedback). The
  documentation is `docs/` (0.33.0): `docs/README.md` is its index; a page per part of the board (`getting-started`,
  `concepts`, `board`, `big-functions`, `building`, `tune`, `debugging`, `sandbox`, `testing`, `problems`, `home-health`,
  `replace`, `where-used`, `versions`, `snapshots`, `template-studio`, `import`, `node-red`, `accessibility`,
  `translating`, `troubleshooting`, `what-it-changes` with privacy); `docs/guide.md` is the one-page overview, each
  feature linking to its page. **Every release updates the docs**: a new feature or a changed behaviour goes on its
  page in the same PR (the README only when it changes what the board is for), with a help link to it where it's
  opened.
- **Help links** (0.33.0): `helpBtn(where, what)` (`lib/kit.js`) is the ? beside a drawer's ✕, and a dialog made with
  `dialog()`/`dialogOpen()` takes `help: 'page#anchor'`; both open `docUrl(where)` (`lib/i18n.js`: the project page's
  `docs/<page>.md` at the tag of the version installed, a plain link in a new tab). About lists the main pages, the
  first-run screen links Getting started. `tests/static.test.js` holds every `helpBtn`, `help:` and `docUrl` to a page
  of `docs/` and a heading on it (GitHub's slug), so renaming a heading means updating its links.
- `docs/images/`: the README's screenshots, and `sandbox.gif` (its first picture: the sandbox's run, step by step),
  taken by `tests/e2e/screens.js` on a fresh test Home Assistant
  in CI (weekly, or by hand: Actions → Weekly → pictures). When they change, the job pushes the new ones to the
  branch `readme-pictures` to take by pull request; don't commit pictures taken locally (fonts differ by machine).

## Testing (do this for every change)

Set up once: `sh tests/setup.sh all` (Home Assistant's newest release in `venv314`, or `FB_HA=min` for the oldest the board
supports, configs in `ha/config` and
`ha-demo/config`, Playwright, the backend venv). Then:

```sh
sh tests/run.sh                  # rules, library, Python units, the board on the fake Home Assistant (~2 min)
sh tests/run.sh --ha             # plus the API test and every real-HA suite, on a fresh test Home Assistant
sh tests/run.sh --ha --keep --only e2e-ui   # the one running as it is; only the suites matching a pattern
FB_ONLY=0.9.1 sh tests/run.sh --only board-regress   # only the regress cases whose names match
```

`--ha` rebuilds `ha/config` from `tests/e2e/config` and starts Home Assistant new (`tests/start-ha.sh`, its log
`ha/hass.log`), as CI does; `tests/e2e/hasetup.js` then onboards it and logs in the test users (setup, not a test).

The tests are layers (`tests/README.md` explains the whole design): rules on the source; the library and the
Python units; **the board on a fake Home Assistant** (`tests/board/`, Playwright Test in parallel,
`tests/board.config.js`); the real Home Assistant (`tests/e2e/`); the weekly runs (beta, mutants, strict). Put a check in the lowest
layer that can make it fail.

The fake (`tests/board/fake-ha.js`) answers the board's calls from `tests/board/garage.json`, recorded from a
fresh test Home Assistant by `node tests/board/capture.js` (re-record after changing `tests/e2e/config` or moving
Home Assistant); a call it doesn't know fails the test (`fake.unknown`), so teach it anything new the board asks.
`FB_JITTER=<seed>` makes it answer late and out of turn (events before or after their answers; the weekly jitter
job runs every board suite so). A call the board reports as failed is an error in a board test unless the test
expects it (`page.allowFail`, as in the real-HA suites); `window.__fbReconnect()` is the connection coming back.
`tests/e2e/contract.test.js` compares the fake's answers with the real Home Assistant's, so the fake can't drift.
`tests/board/helpers.js` has the same API as `tests/e2e/lib.js`. A box's action is clicked with `barAct(page, act)` (from its bar, or its More menu, where
most are since 0.24.0) and looked at with `barItem(page, act)` (`{ count, disabled }`).

The real-HA suites run on Playwright Test (`tests/playwright.config.js`, one suite at a time, one worker), with
`tests/e2e/fixtures.js`: each test starts from a snapshot of what tests may change in Home Assistant (UI automations,
scripts, helpers and scenes, helpers set up through Settings (template helpers), areas, entity and device registry fields, the board's data) and is put back to it
afterwards, even when it fails (`snapshot()` and `restore()` in `tests/e2e/ha-api.js`; proven by
`isolation.test.js`), so no test may count on what an earlier one left. A failed test keeps the traces of its
browser contexts: `npx playwright show-report tests/.results/html-<suite>` (`htmlb-<suite>` for the board layer).

Every runner writes JUnit into `tests/.results/` (and its screen output to `<suite>.log` there), and the run's
result comes from those reports (`tests/lib/report.js`): a failure, a missing or empty report, or a non-zero exit
fails it. `tests/selftest/` plants a failure in each runner and checks the report catches it. Node tests use
`node:test` through `check()` in `tests/lib/check.js`; the library comes from `tests/lib/board-lib.js`, which
returns everything the library section defines.

| Suite | What it covers |
|---|---|
| `tests/static.test.js` | rules on the board's source: every `T('key')` has English text and every text is used (keys must be literal, not built at runtime); runtime CSS classes only in scoped rules; no ingress sessions or cookies; styles on the design scale (nothing written by hand outside the tokens and the board's drawing) |
| `tests/wiring.test.js` | `analyze()` on many automation and script shapes: which arrows, roles, loops |
| `tests/import.test.js` | `findFunctions()` on small invented homes: helpers and hubs, name and category fences, an automation switching others, Node-RED flows, devices, actuators and buttons, names, checks; the ties it offers; `nrGroups` and disabled tabs and nodes |
| `tests/problems.test.js` | `findProblems()` and `findQuietAutomations()`: missing, not-loaded, disabled and unavailable entities, devices, areas, actions that don't exist, quiet/never-fired automations, the function's own pieces |
| `tests/sandbox.test.js` | the sandbox engine with a stand-in template renderer: triggers, conditions, actions, modes, waits, MQTT, per-entity triggers, `time`-at-entity triggers, `sbxRewrite` |
| `tests/builder.test.js` | the notification builder and automation recipes (`notifyScript`, `cleanNotify`, `nbSame`, `notifyTargets`, `leftOpenAutomation`, `motionLightAutomation`), and run in the sandbox engine |
| `tests/tpl.test.js` | Template Studio (0.17.0): the catalogue and its words, the explainer, the probes and the traps, the blocks (compile, clean, read back every preset of `tests/tpl/presets.json`), `tplPut`, on trees Home Assistant's Jinja made of `tests/tpl/corpus.json` (`tests/tpl/parsed.json`, `make_parsed.py`) |
| `tests/tpl/` (pytest, suite `tplha`) | Template Studio held to Home Assistant's core: the parse fixtures are its parser's, every probe renders and gives the template's own values, every block preset renders without an error or warning in three homes (`test_blocks.py`), each trap is what Home Assistant does and its fix renders |
| `tests/kit.test.js` | the components (0.21.0, `lib/kit.js`): what each makes, one primary, a named icon button, two actions at most on a footer's left or a row, a reason spoken with a primary that's off |
| `tests/ver_diff.test.js` | plain-English version diffs (0.16.0): `fmtDiffDur`, `diffConfigs`, `diffSnapshots` |
| `tests/snapshot_yaml.test.js` | the Diagnostics dialog's YAML of a function (0.16.2): Home Assistant's package layout, YAML helpers from their state, blueprint automations as what they make, text YAML would type quoted |
| `tests/clock.test.js` | `class Clock` on a pretend clock: `after` (the last call wins), `once` (the first wins), `every`, `frame`, `deadline`, `sleep`, `pause`, and `stop()` leaving nothing set |
| `tests/link.test.js` | `class Link` against a pretend Home Assistant: the newest answer wins, time limits, failures reported unless optional, lists in a fixed order, what the Diagnostics file carries |
| `tests/store.test.js` | `class Store` on a pretend clock: an older answer never replaces a newer one, questions in flight shared, a change makes a fact stale, as of now, how old a fact may be, the rule for deleting |
| `tests/homesnap.test.js` | snapshots of the whole home (0.22.0, `class HomeSnapshots`): what the board reads (loaded entities only), parts, take, the hook before the first write (shared, refused without a snapshot), the pool of reads, the open snapshot standing for the first write (0.22.1) |
| `tests/restore.test.js` | the restore engine (0.22.0, `lib/restore.js`): a snapshot against what's there now in steps (changed, gone, added since; ticked or not; the order), carried out through a pretend gateway (only what's ticked, new label and category ids, a helper made again renamed back, a failure not stopping the rest) |
| `tests/recorder.test.js` | undo made by the gateway (0.22.0, `class Recorder`): undo and redo of configs, registry fields, labels made, helpers, automations turned off (each back as it was), a new setup-flow helper, notes and wrapped steps, the check that nothing changed elsewhere since, `step()` |
| `tests/boardsync.test.js` | the board's own data (0.22.0, `class BoardSync`): load (shared or the person's own, revisions, moving older data on), only what changed written, another board's newer layout winning, after a failure everything written again, another board's saves taken in without losing this one's |
| `tests/frames.test.js` | frames and Arrange (0.23.1, `lib/frames.js`): which frame a box is in (its centre; the smaller of two), laying a frame's boxes out inside it (it grows, never shrinks), keeping the rest clear of the frames |
| `tests/drawer.test.js` | the side drawer (0.24.0, `lib/drawer.js`): `Drawer` (the mode open gives way first, its leave hook hears what's next, an async renderer can tell it was replaced, a throwing hook still switches), `EditorWatch` (one step per editor session, grown by later saves and dropped when saved back, the board's own saves (Undo and Redo included) told apart by what they wrote with no time window, YAML not watched, never waits for the snapshot) |
| `tests/tune.test.js` | the Tune panel's edits (0.24.0, `lib/tune.js`): pin identities (kept when steps move and values change, two alike unpinnable, branches apart), helper fields and their attributes, pins in `cleanLayout`; copy on write, a value set back is base's own, durations written the way they were, every config in the diff corpus, 60 random homes, the garage and the recipes read, set to itself exactly unchanged and edited at one path only, steps switched and back exactly, Home Assistant's shapes (singular keys, one step without a list, shorthand conditions, templates shown not tuned), a blueprint's inputs |
| `tests/uses.test.js` | what uses each entity (0.25.0, `lib/uses.js`): by name or through an area or device (saying through what), a template, a helper reading it, groups and scenes (a group helper once), Node-RED flows by role, dashboards (in a card's template too, each once), not itself, the kinds asked for; `ofAny` for a device with its entities |
| `tests/health.test.js` | Home health's checks (0.25.0, `lib/health.js`): conflicts only from a cause both share (on and off from different causes is the usual pattern), any change against one state, the same time written two ways, values, templates and toggles left out, a pulse in one automation, area targets, opposites of locks, covers and alarms; helpers nothing uses; couldn't load, no id, the same name; runs (the newest error only, skipped by the mode, busy within a minute) |
| `tests/cause.test.js` | Why? (0.26.0, `lib/cause.js`) on rows shaped as a real logbook writes them: a change back to a person through runs and changes, traces kept or not, a script's run up to what started it, its device, a time, an event, an action with no person, a run with a delay (its latest run at or before, not after), a run older than the logbook, a long chain stopping, sources |
| `tests/impact.test.js` | what a change reaches (0.27.0, `lib/impact.js`): everyone using it, by function (functions first), what goes with it left out, a device with its entities, what keeps a piece (automations, scripts, helpers, groups, Node-RED) and what only asks (a dashboard) |
| `tests/bundles.test.js` | bundles (0.28.0, `lib/bundles.js`): boxes wired exactly alike (four, or three linked to two boxes; the kind of arrow counts), the graph with each bundle as one box (one arrow standing for its members', bundle to bundle), the tray's grid (narrow along the flow, a few columns top to bottom), trays from where boxes are (one moved away leaves, none with another box inside); and the layout pieces for big functions: level squeezes reported, more room under a box, ports 10 px apart on a small box, a box wider than a row not hanging the layout |
| `tests/change.test.js` | one way to change things (0.36.11, `lib/change.js`, the Recorder's `on`): a config or a helper's settings built on what has changed since is refused (stale), a new config over an id in use is refused (taken), any place moved means nothing written, a write that fails stops the rest with what was written kept for Undo |
| `tests/router.test.js` | the board's addresses (0.37.0, `lib/router.js`): Home, a function, a page and its sub-views; the reserved first segment (a function named as a page stays a function); every route written as a path reads back; what names nothing |
| `tests/home.test.js` | the Home page's rules (0.37.0, `lib/home.js`): one tag a card, the most pressing; the cards' order |
| `tests/loose.test.js` | not in any function yet (0.37.0, `lib/loose.js`): which automations and scripts no function has, a function suggested only by wiring (each way, the strongest said, one device), never by a name; the helpers and scenes that go along |
| `tests/tpltrue.test.js` | templates not true in a while (0.37.0, `lib/tpltrue.js`): the week and the month, existing for the whole window, what has been watching (the integration, or the recorder for a week), the two dismissals, an automation's template triggers, last on from the recorder's rows |
| `tests/writer.test.js` | the write gateway (0.22.0, `class Writer`): what counts as a change, Organize only and Full manager levels, the hook before a write, the log, the setup-flow driver, create-and-find |
| `tests/diff/` (pytest) | the sandbox against Home Assistant's own core: every scenario in `corpus.js` run in both, step by step, the calls and states compared (weekly: 1,000 random homes from `random.js`, `FB_DIFF_RANDOM`, `FB_DIFF_SEED`) |
| `tests/backend/` (pytest) | the Python side: setup, store, websocket commands, diagnostics, template `sources`, clearing 0.16.0's check Repairs, `test_missing.py` (the missing-reference Repairs); `test_mqtt_sources.py`: MQTT entities' topics and rules on the mocked broker; `test_zwave_values.py`: a Z-Wave node's values; `test_tplwatch.py` (0.37.0: what the template watch hears and keeps, its dismissals, counts only in diagnostics, stops when unloaded); `test_privacy.py`: canary data through the anonymiser and the log, no network modules, the manifest (sockets are blocked in all of it) |
| `tests/board/smoke.test.js` | the board starts, imports and draws the garage, on the fake |
| `tests/board/a11y.test.js` | axe-core (WCAG 2.2 AA) on every view in dark and light mode, with a problem on the board; the keyboard (roving box focus, arrows, Space, Enter, Escape, dialog and drawer focus in and back); spoken names; less motion |
| `tests/board/layout.test.js` | large synthetic functions in both directions: no overlap, arrows 16 px apart, none through a box, every crossing hops, rows wrap |
| `tests/board/regress.test.js [FB_ONLY]` | the regress cases the fake can show, named by version |
| `tests/board/snapshots.test.js` | every view's shadow DOM as text against `tests/board/snapshots/` (from 0.9.1): what the rebuild must keep; `FB_SNAP_UPDATE=1` records a change on purpose |
| `tests/board/leak.test.js` | the board taken off and put back 50 times: nothing left subscribed, running or listening, every board let go |
| `tests/board/draw.test.js` | `morph()` in a real page: what innerHTML would make, elements kept by what they are (focus, scroll and listeners with them), form fields, SVG |
| `tests/board/hostile.test.js` | hostile names (0.36.11): every name the fake serves carries markup, and the board is toured view by view: no element made by a name, nothing escaped twice, no errors; the buttons that showed a name as markup; with `FB_MONKEY=<seeds>` (the weekly run) seeded walks over everything with a `data-act` |
| `tests/board/gallery.test.js` | every component in every state inside the board, axe in dark and light, the arrow keys; each dialog on the shared pattern held to the dialog checker (`tests/board/dialogcheck.js`) wide and at 412 px |
| `tests/e2e/apitest.py` | backend over the real API (setup, websocket commands, store, non-admin, config flow) |
| `tests/e2e/isolation.test.js` | a test that changes Home Assistant and fails half way leaves nothing behind for the next |
| `tests/e2e/contract.test.js` | the fake answers as the real Home Assistant does (read commands, changes, the snapshot) |
| `tests/e2e/ui.test.js` | first run, import, migration, live sync, dashboard modes, non-admin |
| `tests/e2e/regress.test.js [FB_ONLY]` | the regress cases that need the real Home Assistant, named by version (`0.7.0 …`) |
| `tests/e2e/tools.test.js` | debugger, live checks, tests, arrow editor, Node-RED |
| `tests/e2e/sync.test.js` | two boards editing at once |
| `tests/e2e/sandbox.test.js` | the sandbox on the garage function, templates rendered by the real Home Assistant, an MQTT entity on the test home's broker, nothing sent that changes anything (nor published) |
| `tests/e2e/versions.test.js` | versions on the garage: save, compare in a tab, sandbox a version, restore (off/delete what was added since), replaced devices |
| `tests/e2e/builder.test.js` | the notification builder: Home Assistant takes its script as made, run for real to the test phone (its push channel), a button pressed answers that run only, tried in the sandbox with nothing sent, edited by hand opens Home Assistant's editor |
| `tests/e2e/privacy.test.js` | a tour of everything: every request the board starts goes to this Home Assistant; no connection from the integration (`ha/netguard.log`); its data only in its own `.storage` files; nothing without an admin login; the Diagnostics dialog's forced choice and its files |
| `tests/e2e/size.test.js` | 1,000 automations: import and open times (slow; `--size`) |

- **Checkers** used by the suites: `tests/e2e/routecheck.js` (arrow spacing, arrows through boxes) and
  `tests/e2e/hopcheck.js` (every crossing hops). They read `board._ortho`, the router's last output.
- **Look at the result**, not only the tests: `tests/e2e/layshot.js` screenshots a function's layout;
  `FB_SHOTS=1 sh tests/run.sh --only board-layout` saves the large ones; screenshots go to `tests/e2e/.state/shots/`.
- Add a regress case for each bug fixed and each behaviour added, named with the version it ships in, in
  `tests/board/regress.test.js` if the fake can show it. Make sure a new check can fail (break the code on purpose
  once).
- `tools.test.js` 9.2 is timing-sensitive and fails now and then; CI's retry shows it as flaky. If it starts
  failing for real, quarantine it rather than letting the run go red for a reason everyone ignores.
- One real-HA suite at a time: they share the Home Assistant. The board suites run in parallel, a fake each. The Python suites (backend, diff,
  tplha) run in `venv314` on Home Assistant's own `pytest-homeassistant` of the same version (published from 2026.12,
  0.20.1; `sh tests/setup.sh backend`, or `python` for that alone). On the oldest supported version (`FB_HA=min`) it
  doesn't exist, so they're skipped there.
- The diff harness hands Home Assistant's timers to the test helper in the order a home would run them: by when
  they're due, then by when they were set (`_in_order` in `tests/diff/test_diff.py`). The helper's own order for two
  due at the same moment is arbitrary (issue #89).

## Design language

Read `docs/design.md` before touching anything people see. In short: the board looks like part of Home Assistant;
sizes, spaces, corners, shadows and colors come from the scale on `:host` in `lib/styles.js` (`--fb-t-*`, `--fb-s*`,
`--fb-r*`, `--fb-h-*`, `--fb-e*`), and `tests/static.test.js` fails a value written by hand anywhere but a token's
definition and the board's drawing (boxes, arrows, ports, hops, the minimap); one dialog, button,
segmented control, tabs, field, row and tag pattern (`lib/kit.js`; a dialog moved onto it joins the gallery
suite's list); Home Assistant's own picker for every entity, device, area or
label; American English; the toolbar keeps its words.

## Conventions

- **Words.** All UI text is in the `T()` table, in plain American English. Keys are written out literally in calls (the
  static test checks). Plurals go through `P(key, n)` with `{ one, other }`.
- **Nothing personal in the repo**, and that includes pull request titles and descriptions, commit messages,
  comments on GitHub and release notes: no real names (the maintainer's included: write "a real home", not who),
  no entity, version or function names from a real home, addresses, IPs or screenshots of one. Before opening or
  editing a PR, read its text for that; `git log` and the diff too before pushing.
  Fixtures, screenshots and the demo use the test and demo configs only (`tests/e2e/config`, `tests/e2e/demo`).
- **What the board may do to Home Assistant** is listed in the README ("What it changes") and in the About
  dialog. Writes happen only in Full manager mode, through Home Assistant's own APIs, after the person confirms.
  Never create Supervisor ingress sessions or write their cookies (the HACS review rejected that; a static test
  guards it). The sandbox only reads.
- **Accessibility** (`a11y.test.js`, axe-core is a pinned devDependency): text in a status colour uses its `-ink`
  variable (`--fb-red-ink`, `--fb-amber-ink`, `--fb-blue-ink`, `--fb-primary-ink`: darker in light mode); white
  text sits on a fill darkened with `color-mix(… 70%, #000)`; don't fade text with `opacity` (fade borders, icons
  and backgrounds instead). Words only for screen readers go in a `.srt` span. Motion goes through `lessMotion()`
  or the `prefers-reduced-motion` rule.
- **Privacy rules** the tests hold (README "Privacy"): the board reaches nothing but this Home Assistant (one
  `fetch`, Node-RED's, guarded by `SAME_ORIGIN`; no other network APIs or outside assets; the project page only as
  a plain link); every websocket message type is on the list in `tests/static.test.js` (add a new one there on
  purpose); the Python imports no network module. Diagnostics are anonymised or not as the person chooses, every
  time; Home Assistant's own download is always anonymised. A new field that holds someone's words should be under
  a key in `FREE_TEXT_KEYS` or `NAME_KEYS` in `diagnostics.py`, and get a marker in `test_privacy.py`.
- **netguard** (`tests/netguard/sitecustomize.py`, test-only): `start-ha.sh` starts Home Assistant with it on
  `PYTHONPATH`; it logs every outgoing connection and lookup, with the stack and whoever submitted the worker job,
  to `ha/netguard.log`. It changes nothing and never ships.
- **Versions**: `node scripts/bump.js X.Y.Z` updates the manifest, the board's `VERSION` and the CHANGELOG
  heading (it writes today's UTC date; fix it to the local date if they differ). Each release gets a CHANGELOG
  entry written for users. Changes not yet given a version go under `## Unreleased` at the top of the CHANGELOG;
  `bump.js` turns that into the version's entry, and a pre-release's entry into the next pre-release's or the release's
  (one entry for 0.37.0b1, 0.37.0b2 and 0.37.0, with what was written under `## Unreleased` since at its top).
- **Releases are automatic** (`.github/workflows/release.yml`): when a push to `main` passes Validate and the
  manifest's version has no tag yet, it tags `vX.Y.Z` and publishes the GitHub release HACS installs from, with
  that version's CHANGELOG section as the notes. So bump the version only when you mean to release, and in a
  stack of PRs bump only in the last one (the others write under `## Unreleased`). It releases only the tip of
  `main`, so quick merges in a row release once.
  **A pre-release** (a version ending `a1`, `b1`, `rc1`: `node scripts/bump.js 0.37.0b1`) is published by hand from the
  branch it is on (Actions → Release → Run workflow → that branch), marked as a pre-release and never as latest, and
  only once Validate has passed on that commit. HACS offers it only to a home whose Pre-release switch for the
  integration is on. A branch can publish nothing else.
  Work on branches with PRs; stacked PRs merge in order.
- CI (`.github/workflows/validate.yml`) runs the layers as parallel jobs on every push (`tests/README.md`, "In
  CI"): the HACS action, hassfest, the quick tests, the backend tests, the board on the fake, and the real-HA suites
  split over two jobs (a new suite goes into one of their `--only` patterns; a static rule checks). Main requires
  them all. `.github/workflows/weekly.yml` runs weekly: against Home Assistant's newest
  release, betas included (`FB_HA=beta sh tests/setup.sh` does the same locally; it also checks the sandbox has
  every per-entity trigger it has, `gen_sandbox_triggers.py --check`, and integrations it can't import keep their
  entries; issues labelled `ha-beta`), every mutant (`node tests/mutants.js --ha`), the board suites under jitter,
  and everything with `FB_STRICT=1` (no flaky test, no check quarantined for more than 30 days). Each weekly job opens its issue under a label of its own (`ha-beta`, `ha-minimum`, `mutants`, `flaky`, `jitter`, `sandbox-diff`, `docs`), and the mutants run in eight parts (`node tests/mutants.js --shard=i/8`).
- **Mutants** (`tests/mutants.json`, `node tests/mutants.js [--ha] [pattern]`): each entry breaks the code in one
  exact place and names the check that must catch it. When you fix a bug or add a check, add a mutant for it (the
  break you made by hand to see the check fail, written down). When code a mutant breaks changes, the mutant goes
  stale and fails: update its text.
- **Flaky and quarantined** (`tests/lib/checks.js`, `tests/quarantine.json`): CI runs a failed browser test once
  more; one that passes then is flaky, passes, and is listed in the run's summary. A check that can't be fixed at
  once can be quarantined (suite, check, why, since): it still runs and shows, but doesn't fail the run. Fix it
  within 30 days; the weekly strict run fails after that.
- **Issues** use the forms in `.github/ISSUE_TEMPLATE` (they ask for versions and an anonymised diagnostics file).

## Design notes worth knowing

- **Layout and arrows.** `layered()` lays out each connected group (layers by longest path, barycentre ordering,
  gaps widened until the router reports no shortfall) and packs groups by area and aspect. `orthoAll()` routes
  right-angle arrows: three ports per side, shared lines beyond three (with coloured branch dots), lanes spread
  16 px apart, hops at crossings. Rules the tests hold it to: 16 px between parallel arrows, no arrow through a
  box, every crossing hops.
- **Big functions** (0.28.0): `laneSpread` reports level lanes squeezed between rows too (`{ a: 1, y, lo, hi, need }`),
  and `layered()` puts that much more room under the box above them in each column they cross (`rowMin[l][i]`,
  `res.cols`), in up to six rounds with the column gaps. Ports on one side of a box are at least 10 px apart where the
  side has room for that nearer its corners. Top to bottom, a row's last box is never moved on (a box wider than a
  row would be moved for ever).
- **Bundles** (0.28.0, `lib/bundles.js`; core's `_bundleOn`, `_bundlesOf`, `_layered`, `_bundleArrows`, `_trayTitle`,
  `_renderTrays`, `_bundleFrame`): boxes wired exactly alike (`findBundles`: the same arrows, of the same kinds, to and
  from the same boxes; four, or three linked to two) are laid out as one box (`_layered`: `bundledGraph`, `trayGrid`,
  then each member put in its place in the grid) and drawn in a tray (`.trays`, between `.frames` and `.edges`) with one
  arrow per link (`e.of`: the arrows it stands for; lit, live or with a problem when any of them is; no bar, no check
  marks). Trays come from where the boxes are now, at every draw (`trayRects`: around those together, none with another
  box inside, a box moved away leaves), so they're never saved and never stale; a tray is one box to the router, its
  members aren't. A member traces its tray's arrows (`_busEdgesOf`); the tray's heading (`.bhead`) drags its members
  (`type: 'tray'`, one layout step); **Keep as frame** (`bdl-frame`) makes a frame where it is (the tray is then drawn
  without its own border). Layout → Show → **Bundle boxes wired alike** (`_flt(label).bundles`, per person) turns
  them off. A test about shared lines turns them off for its own invented function (`_setFlt(label, 'bundles', false)`).
- **Lookup tables** (0.30.0): `analyze()` marks a ref found inside a `variables` block (a script's or automation's,
  a variables step, `trigger_variables`) `via: 'vars'`; `_link` keeps `e.lookup` only while every ref of the arrow is
  one. Layout → Show → **Draw lookup-table arrows only when selected** (`_flt(label).lookups`, per person, default off):
  `_visEdges()` leaves them out unless an end is `_sel`; `_visEdges({ layout: true })` (`_place`, `_layOut`, and the
  bundles found in `_bundleArrows`) leaves them all out; `{ all: true }` keeps them (spoken words, keyboard moves). Marks:
  `.lku` (looks up N, on the reader), `.lkby` (looked up), the Key's line; `_kindHead` groups a box only looked up as
  such (`looked_up_only`). The uses engine, Problems and the sandbox read configs, so they're untouched.
- **Connectors** (0.30.0, `lib/connectors.js`): `longArrows(keys, edges)` finds arrows `LONG_SPAN` (3) or more columns
  ahead or `LONG_BACK` (2) back, with the layout's own columns and loop arrows (`layeredOnce`'s rules); core's
  `_longIds()` runs it on what Auto-arrange lays out (sorted keys, bundles as one box) and again on what's left until
  none are long (memoised per shape). `_isLong()` adds `drawnLong`: drawn far against the flow where the boxes are now
  (across a fold, or moved by hand). Layout → Show → **Draw long arrows as connectors** (`_flt(label).connectors`, per
  person, default off): `_visEdges()` leaves them out unless an end is `_sel`, it's in `_focusEdges` (a chain or a run
  lit) or live; `{ layout: true }` leaves out `_longIds()` only; `{ keepLong: true }` keeps them (the focus, `_cxOf`).
  Marks `.cxo`/`.cxi` with counts, the Key's line, More's **Go to** (`cx-go`, `_cxGo`). `_kindHead` names a box with only
  long arrows (`only_long_arrows`). A side too short for more than three ports when its arrows sit in buses at their
  other ends can still come out under 16 px with lookups on (a router limit, not fixed: changing the bus rule moved
  the crowding elsewhere).
- **Sections** (0.30.0, `lib/sections.js`, `ui/sections.js`, part `sections`, owns `_secView`): a frame with
  `section: { members, view: { nodes } }` in the shared layout (`cleanLayout` keeps a piece in the first section that
  lists it). Its list changes only by the person (`_secMake`, `_secAdd`, `_secOut`, `_secUnmake`, each a layout step via
  `_secEdit`; `_secAsk` after a drag). Folded is per person (`_data.ui.folded[label]`, `_secFold`, no undo step): the
  frame is drawn as a box (`.frame.folded .secbox`, at `foldRect`), its pieces `.infold`, their arrows merged into its
  own (`_secInto`, `mergeInto`) and routed as a tray (`_secTrays`); with only folded sections, Auto-arrange lays them out
  in `_place` as boxes (`_secArranged`), else `_arrangeFramed`. `_select` unfolds (`_secReveal`). Open (`_secOpen`,
  `_secView`) narrows `_visibleKeys` to its pieces and ports (`.secport`), hides frames and notes, and places from
  `section.view.nodes` (`_nodesOf(L)` everywhere a place is read or written); `.secbar` goes back (`_secClose`).
- **Top to bottom** (`layout.dir = 'down'`) reuses all of it on a board turned a quarter turn: boxes are laid out
  and routed with width and height swapped, then the arrows are drawn inside `<g transform="matrix(0 1 1 0 0 0)">`
  (a reflection across the diagonal). Text and marks are placed outside the group so they aren't mirrored. Wide
  rows wrap (end points move down a row, starting points up).
- **Frames** (0.23.0): frames live in `.frames` behind `.nodes` so clicks inside always reach boxes. Selecting a frame
  (`_selFrame`, by clicking its title, its 10 px border band `_frameBorderAt`, or placing one) raises only its 8
  fixed-size handles (`.frameov` / `.fh`) and floating bar (`.framebar`: drag grip `.fbdrag`, **Move frame alone**
  toggle `_frameAlone`, Rename, Delete) into `.vp` screen space above `.nodes` (`_positionFrame`, synced on pan/zoom/drawer).
  Dragging `.fbdrag` or `.fhead` moves the frame alone when `_frameAlone` is on or **Alt** is held; keyboard `Shift+Arrow`
  (or `Arrow` on a focused `.fh`, `Alt+Arrow` to move alone) resizes/moves with Undo (`_frameKey`). 0.23.1: the bar is laid
  out like the box's bar (grip and name, Arrange inside, Move frame alone, then Rename and Delete as icons; the grip can't
  be text-selected, so dragging it twice doesn't start the browser's own text drag, and a double-click right after a drag
  isn't a rename). Auto-arrange with frames (`_arrangeFramed`, `lib/frames.js`): membership read first
  (`frameMembers`), each frame's boxes laid out inside it (`fitInFrame`, the frame grows), the rest laid out clear of the
  frames and kept boxes (`clearOf`); **Arrange inside** (`_arrangeFrame`) does one frame's boxes alone.
- **Sandbox.** `class Sandbox` runs a function's automations and scripts on a copy of the states with its own
  clock. Templates go to Home Assistant's `render_template` with `sbxRewrite()` renaming the state functions to
  `as_function` stand-ins (`SBX_PRELUDE`) that read the sandbox's states (`fb_s`) and clock (`fb_t`).
  `SBX_ETRIG` is generated from Home Assistant's own per-entity trigger classes: rerun
  `venv314/bin/python scripts/gen_sandbox_triggers.py` after moving to a newer Home Assistant. Triggers with rules of
  their own are written by hand in `SBX_ETRIG_OWN` (0.20.1: 2026.12's `button.pressed` on event buttons with
  `press_count`, `button.held` repeating on the sandbox clock, `button.hold_ended`); `since` keeps them off on an older
  Home Assistant (`haAtLeast`, from the board's `hass.config.version` as `o.haVersion`).
  The order things happen in (0.11.2) is Home Assistant's: `_dispatch()` is its event bus, so a state change or
  event made while another is being handed out waits in a queue until that one is done, except a state change made while an
  event is handed out, which Home Assistant hands out at once (`evOut`, 0.16.1). Handing one out fires its
  triggers in order; for each, the automation's variables and conditions are looked at first (`_triggered`), then
  its mode, then its run goes as far as it goes at once (to its first wait, an MQTT publish or its end, `_parked`)
  before the next trigger. Only the waits listening when a change happened hear it (`_listening`), and a wait it
  satisfies goes on after the handing out. In general (0.11.3) a run that awaits (woken from a delay or a wait,
  after `mqtt.publish`, restarted while the old run stops) goes on only after the work in hand: the handing out,
  or every timer due at that moment, which `advance` runs as one round (`_later`). 0.30.1 (#128): turns of the loop
  are counted where Home Assistant's tasks hand back (`_yield`): a nested sequence that waited (`_nest`: a choose's or
  an if's branch, a sequence step, a repeat's pass) `NEST_TURNS` (3), a parallel step's branches `PAR_TURNS` (2) more,
  an MQTT publish `PUB_TURNS` (4); the next queued run starts through `_later`; an MQTT message's triggers are handed
  out like an event's (`evOut`). The diff harness's mocked broker hands a publish back on the loop's next turn
  (`_broker_echo_later`), as a broker does, not inside the publish. `tests/diff` holds all of this
  to Home Assistant's core: when it finds a difference, put the smallest scenario that shows it in
  `tests/diff/corpus.js` with the fix, and a check in `tests/sandbox.test.js`.
  Helpers that follow what they read (0.11.2): `functions_board/sources` gives a template, min/max, threshold or
  group helper's `rule` (read from the live entity, like the template listeners); the board passes them as
  `derived` (`_followRules`, which asks for any it's missing) and the engine applies Home Assistant's rules
  (`sbxFollow`, `pyRound`) in `_onState` before the automations hear the change. Whole home (`_data.ui.sbxWhole`,
  `_sbxReach`) adds the automations outside the function that start from what it reads or changes, marked
  `outside` in the items (left out of coverage). A replay from history (`_sbxHistory`) starts a sandbox from the
  states at a period's start (`sbxHistory`, from `history/history_during_period`), replays the inputs' real
  changes as steps and compares outputs and runs (`last_triggered` against each run's `started`) with
  `sbxCompare`.
  A device's own triggers (0.13.0): the Press row offers every one of the function's devices has (the device boxes,
  its entities' devices, those its device triggers name), from `device_automation/trigger/list` and `/capabilities`,
  kept in the store as `'dtrig:<device>'` (`_readDevTrig`); those with an entity are left to the Set row, and one asking
  for a setting with no list of choices (Z-Wave value updated) is left out (`sbxDevPressable`). A press with a choice
  starts every trigger whose settings it has (`sbxPressHits`). An MQTT device trigger is rewritten into the MQTT trigger
  Home Assistant attaches for it (`sbxDevMqtt`, from the device's `mqtt/device/debug_info`), and its press is sent as the
  message (`sbxMqttSend`). The fake answers these from `devTrig` in `garage.json`.
  Z-Wave values (0.13.0): `functions_board/zwave_values` (`zwave.py`) reads a Z-Wave device's values from the node the
  loaded Z-Wave JS integration holds (no Z-Wave JS import), each with its states and the entities that show it
  (`'zw:<device>'` in the store, a minute). The Z-Wave row reports one (`userZwave`): a stateful value is updated
  (`zwave_js.value_updated` triggers, from/to coerced as HA's `VALUE_SCHEMA`, `sbxZwMatch`; its entities follow,
  `sbxZwState`); a stateless one (a scene button) is the `zwave_js_value_notification` event and its event entity. Z-Wave
  device triggers are rewritten into what HA attaches for them (`sbxDevZwave`: events, or the value-updated trigger). A
  state Notification (door open) fires no `zwave_js_notification` event in Z-Wave JS, so not here either.
  `tests/e2e/sandbox.test.js` makes the mock nodes report for real and compares HA's trigger data with the sandbox's.
  MQTT entities (0.11.3) follow their topics: `functions_board/sources` gives each its topics and a rule (`sources.py`
  `_mqtt`, read from the entity as Home Assistant's MQTT platforms use it) and the engine applies a message to them
  after the MQTT triggers (`_mqttEnts`). The board asks for every MQTT entity on it, member or not, draws an arrow
  from each of its exact topics' boxes into it, and a publish to a literal topic is an arrow to that topic's box.
- **Import** (0.11.0): `findFunctions(roles, info)` in the library section makes **parts** (what belongs together on
  any reading: helpers, scripts and scenes that link pieces, with category and name fences; an automation that only
  switches others; Node-RED groups, a tab's and tabs named alike; pieces starting from one device, actuator or
  switch's buttons; a family the name says; first-word pairs; helpers only checked) and **ties** between parts
  (switches, uses, reads, starts, device), never merging them. `_cluster` adds the functions already made and the
  categories (one over several parts is an offer too) and returns `{ parts, offers }`; the manager's `_mgrCands()`
  makes the rows from the parts and the person's `_mgr.joins` (an offer taken, or Merge into…), keeping ticks
  (`_mgr.drop`), names and selection with their rows. Node-RED groups are read only while the board's switch is on.
  Its tests use small invented homes: nothing from a real home goes in the repo.
- **Builders** (0.11.3, the `builders` part; the toolbar's **Recipes** menu, `_bldMenu`, a new builder goes there): a builder writes an ordinary Home Assistant script; no runtime or format
  of the board's own. What the person picked (the spec) is kept in the function's layout (`layout.builders`, by the
  script's entity id, `cleanNotify` in `cleanLayout`) and the script is made from it in the library section, the same
  every time (`notifyScript`). Edit on its box (`_openItem` → `_bldEdit`) opens the builder only while the script is
  what it makes of the spec (`nbSame`, its alias, icon and description aside); edited by hand, Home Assistant's
  editor. Its description ends with `T('nb_mark')`. The notification builder: phones from the mobile app's devices
  and notify actions (`notifyTargets`, iOS when Apple made it), people with the phones they carry, speakers through
  `tts.speak`; buttons with ids from the run's `context.id` (each run its own), `wait_for_trigger` on
  `mobile_app_notification_action`, clearing by tag, then a `choose` on `wait.trigger.id`. Try in sandbox passes the
  unsaved script as `extra` to `_openSandbox`. The test phone's pushes arrive on `mobile_app/push_notification_channel`
  (`tests/e2e/builder.test.js`). Other builders wait.
- **Problems** (`findProblems()` in the library section, 0.9.0): from `analyze()`'s refs and the registries;
  `_buildModel` marks boxes (`n.prob`) and arrows (`e.prob`) and keeps `model.problems`; `_scanProblems()` counts
  every function for the list in the background (configs come from the cache), the open one from its model.
  Dismissed ones (`layout.dismissed`, `splitDismissed()`, keyed `kind|ref` by `probKey()`) are left out of
  `model.problems` (kept in `model.dismissed`) before `markProblems()` marks the board; a dismissal notes `gone`
  when its problem isn't there and is dropped a day later. A version tab shows every problem.
- **Saved checks** (0.9.0; own store in 0.14.0): `cleanCheck()` and `runCheck()` in `lib/sandbox.js`; checks are kept per function in `.storage/functions_board.checks` (`checks.py`, `functions_board/checks`, `functions_board/set_checks`, moved from the old `layout.checks` on start). The open sandbox records into `_sbx.rec`; `_runChecks()` replays them on the current configs (results per config generation, `_cfgGen`), and failing ones join the problems (`c_failed`, `c_unsure`). The engine passes itself to `tpl(template, vars, engine)`, so templates read the states of the engine that asked. **Never simulate in a second engine** (0.16.1 removed one): a check is only as good as the sandbox that runs it, and the sandbox is held to Home Assistant's core by `tests/diff`.
- **Template Studio** (0.17.0; the 0.15 studio was removed): Explain (`ui/explain.js`, part `explain`) reads any template from Home Assistant's own parse (`functions_board/template_parse`) and renders each step's value (probes; a step inside a branch only when it's taken). The studio (`ui/wizard.js`, part `wizard`, owns `_tsw`) is goals first: the person's answers make a spec, `lib/tpl/blocks.js` compiles it to Home Assistant's idioms (`tplCompile`) and reads it back (`tplDecompile`: candidates from the tree, settled by compiling them to the same text, so a reopened helper is never changed by opening it). Home Assistant renders it as it's built (`render_template`, and `template/start_preview` on a template helper flow kept open for the preview and given up when the studio closes). Saved through the template helper config flow (availability in `additional_options`), kept as `layout.builders[eid] = { kind: 'blocks', spec }`; or into an automation with `tplPut` (`lib/tpl/fields.js`). A new goal: its spec and compile in `blocks.js`, a preset in `tests/tpl/presets.json` (then `venv314/bin/python tests/tpl/make_parsed.py`), its questions in `ui/wizard.js`.
- **Quiet automations, Where used, Compare** (0.16.0; worded in 0.16.2): quiet and never-run automations
  (`findQuietAutomations` in `lib/wiring.js`, counted only once older than the window by the entity registry's
  `created_at`; `.pqchip`/`.pqrow` in `ui/problems.js`, apart from the `.prow` errors); Where used (`_openImpact` in
  `ui/tools.js`: what names the item, and what reaches it through an area, floor, label or device, resolved as the board
  resolves targets; it says what it looked through, never that something is safe to remove); what changed between
  two versions or a version and now, in sentences from the word table (`lib/ver_diff.js`, from the version to the
  other; the Compare dialog and Make active in `ui/versions.js`). 0.16.0's Share as YAML package is the Diagnostics
  dialog's YAML choice now (`snapshotYaml`, through the integration's anonymiser); a package import was built and
  shelved (branch `shelved/package-import`): sharing for other homes is what Home Assistant's blueprints are for.
- **The clock** (0.10.0, `class Clock` in the library section, `this._clock`): every wait the board sets, by name.
  `after` replaces the wait of that name (debounce), `once` keeps it (throttle), `every` repeats, `frame` waits for
  the next frame, `deadline` is how long a call may take (run at once when the clock stops), `sleep` is a pause
  in a background task (false when the clock stops: give up), `pause` is a pause inside a write (never stopped).
  `disconnectedCallback` stops it, `connectedCallback` starts it again (and catches up, see the link); no raw
  `setTimeout` in the board's class (a static rule). A save asked while the clock is stopped is written at once.
- **Services and the write gateway** (0.22.0): the board's work is done by standalone modules in `lib/`, one per service (clock, link, store, drawing, the write gateway), each knowing nothing of the board's class, each with its own Node test against a pretend Home Assistant and mutants that break it. **Every change to Home Assistant goes through `class Writer` (`lib/writer.js`, `this._w`)**: `saveConfig`, `deleteConfig`, `helper(dom, op, data)`, `registry(reg, op, data)`, `service`, `fireEvent`, `setState`, the setup-flow driver (`flowOpen`, `flowClose`, `flowRead`, `flowWrite`, `flowCreate`, `deleteEntry`) and `find` (the registry entry a write made, once it's there). It checks the mode (level `organise`: labels, categories, pausing automations; `full`: everything else), runs `before(what)` (the snapshot, from 0.22.0's PR 2), marks the store stale and keeps `log`. The board's own `_ws` and `_api` refuse a change at run time (`_readOnly`, `isWrite`) and there is no `_svc`; static rules: no change written outside the gateway, the link called only by `_ws`, `_api` and the gateway, and the Python side changes Home Assistant only through Repairs from `missing.py` and storage under its own name. A new kind of write is a method on `Writer` with its level, a test in `writer.test.js` and a mutant. The board's own data (functions, layouts, saved checks, the per-person view) is read and written only through `class BoardSync` (`lib/boardsync.js`, `this._sync`): `load()` (the store mode, revisions, separate checks, moving older data on), `markSaved`, `write(d)` (only what changed, each layout with its revision; another board's newer layout wins and is handed back for the board to redraw), `takeRemote(d)` and `takeRemoteChecks(d, label)` (another board's saves, keeping a change of this one not yet written). The board keeps `_save()`'s timing and `_onShared`'s redraws; a static rule holds the data messages to BoardSync. The integration's own files are all made through `storage.py`'s `Kept` (`read`, `load(clean)`, `save(data)`, `save_now`, `remove`, `lock`; a migration for the board's first store): a static rule allows Home Assistant's `Store` nowhere else.
- **Snapshots of the whole home** (0.22.0): `class HomeSnapshots` (`lib/homesnap.js`, `this._snaps`) reads what the board can change through Home Assistant's own APIs (`automation/config`, `script/config`, `config/scene/config`, `<helper>/list`; only loaded entities) and sends it in parts of at most 1 MB (`functions_board/snapshot_part`, then `snapshot_take` with a reason: `open`, `write`, `named`). The integration (`snapshots.py`, `Snapshots`) adds what Home Assistant holds in memory (helper config entries by `integration_type`, labels, categories, the registry settings of what's covered and of anything labelled, the board's data and checks), keeps every item once by its hash (each item's size measured once, `_sizes`, 0.23.1; at most `MAX_PENDING` snapshots being sent per person) (`.storage/functions_board.snapshots` and `.snapshots.items`, through `storage.py`'s `Kept`: one lock, one delayed save), keeps no automatic snapshot that's the same as the newest in its category, and prunes automatic snapshots per category (`policy`: `keep_open` default 5, `keep_write` default 20, each 1–100, read/updated via `functions_board/snapshot_settings` with immediate pruning), up to 25 named snapshots and 50 MB named share (`MAX_SNAPS_NAMED_BYTES`, counting every distinct item any named snapshot holds, shared items included) out of 80 MB total (`MAX_SNAPS_BYTES`; when full, prunes oldest `open` before `write`, never below one of each; named are never pruned, deleted only via `functions_board/snapshot_delete`). The board takes one 5 s after `_boot` (`_snapOpened`, `opened()`: none if the first write took one) (0.36.2: `take()` refuses (`incomplete`) when `_gather()` missed anything, so a snapshot never stands
  for a write without what it covers; `state()`/`probe()` (`_snapState`, `_snapProbe` in core): 'unknown' is asked again
  before a write and refused while unknown, 'no' (per-person store, or no snapshots in the integration) goes on;
  `snapshots.py` writes items then index at once (`save_now`) and drops a snapshot whose items aren't all kept on load,
  `_repair`) and the write gateway's `before` hook takes one before the session's first write (`beforeWrite`: shared by writes asked at once, the write refused with `no_snapshot` if it fails). 0.22.1: the open snapshot stands for the first write (waited for if it's being taken) when nothing was heard to change since it began (`heard()`, from the board's registry and config events and `_catchUp`) and it's under `SNAP_REUSE_MS` (2 min, 0.22.2) old; a failure is remembered for `SNAP_RETRY_MS` (15 s) so a batch's writes fail fast, `takeNow()` (Put back…) stands for the first write, and a batch calls the gateway's `ready(kind)` (the mode and the hook, nothing sent) before it changes anything; `restoreApply` stops on `no_snapshot` or `not_allowed`; configs are read by a pool of `SNAP_AT_ONCE` (16); while a write waits, `_beforeWrite` shows `snap_wait` (a toast kept until `_toastOff('snap')`). Never in the diagnostics (`test_snapshots.py`). Putting one back: the restore engine, `lib/restore.js` (`restorePlan(target, now)`: steps with `change` changed/gone/added, `how`, `tick` (added since unticked, a setup-flow helper gone is `manual`), in the order they're carried out; `restoreApply(steps, writer, { setBoard, setChecks })`: only ticked steps, through the gateway, a label or category made again mapped to its new id everywhere, a helper made again found and given its entity id back, a gone entity's settings only when its item was made again), from the Snapshots dialog (`ui/snaps.js`, part `snaps`, owns `_snr`; laid out again in 0.23.1: name and Take at the top, three groups with Keep the last N in each automatic group's heading (`_snapKeep`, asking in the group when it would delete some), a row's delete asked in the row (`delId`), a cause in words (`_snapCause`), Download as YAML in the Put back view; `_snaps.current()` is what's there now, read the same way, and refused (`incomplete`) when a read failed twice (`gather()` retries a failed read once and lists what still failed in `missed`; only a 404 or an unknown helper domain counts as absent); a snapshot of now is taken first). 0.36.3 (an audit: identity): `restorePlan` lists a key now
  held by another thing (`reused`: an entity's platform and unique id, a config's id) as `manual` (`why: 'reused_id'`),
  never ticked; `restoreApply` saves configs through `relabelConfig` (a label made again: `label_id` remapped, a template
  quoting the old id in `notes`, `label_template`) and returns `{ done, failed, skipped, made, notes }`; `_snapGo` reads
  now again after `takeNow` and stops on `restoreStale` (re-planned, `snap_rs_stale`). Replace (`ui/replace.js`) lists a
  `replaceInConfig` `conflicts` item by hand (`reason: 'conflict'`), hands its items to `applyChanges` (0.36.12; each over `it.before`, any changed since the scan: nothing written, `rep_stale_all`), and rewrites layouts and checks only when every chosen item was written; `replaceInLayout` covers
  pins (and their `sig`), presets and sections. Versions' Make active marks the version active only with no failures
  (`fail()`, `ver_restored_part`). A deleted item's Undo (`_restoreItems`) and Versions' Make active (its configs and helpers; what joins or leaves the function and what was added since stay Versions' own) go through the same engine; `res.made` gives a helper made again its new id. A snapshot downloads as YAML (`homeYaml` in `lib/snapshot_yaml.js`, package layout; what has no YAML is named in a comment).
- **The drawer** (0.24.0, `lib/drawer.js`, `this._dw`): one thing open in the side drawer at a time. Every opener calls
  `this._dw.open(mode, data)` (the state is `this._dw.state`, `{ mode, ...data }`; `_dw.current(st)` tells an async
  renderer its drawer was replaced) and `_closeDrawer()` calls `close()`; a mode's leaving is its hook in `_init`
  (`debug` stops recording, `sandbox` ends the engine, `tune` keeps unsaved changes, `frame` ends the editor watch and
  makes configs stale), run whatever comes next. Before 0.24.0 each opener called `_leaveDrawerMode()` by hand, and the
  frame's leaving ran only when another frame opened or the drawer closed. `EditorWatch` (`this._ew`) is 1c: a watch per
  item opened in Home Assistant's editor (the drawer, a new tab, the phone app), its config kept on opening, a step
  recorded through `record()` (a Recorder note with its own check; `_historyDrop`/`_historyAmend` in core for the
  step growing or going), the board's own saves (its Undo and Redo too) known by what the gateway reported
  (`Writer.onWrite`), no time window. A click on the board's empty space closes the drawer (`_clickAway`, 0.23.2)
  except `frame`, `sandbox` and `debug`.
- **Tune panel** (0.24.0, `ui/tune.js`, part `tune`, owns `_tune`): a drawer (mode `tune`) over a list of items
  (`_tune.cur = { mode: one | fn, label, items }`; an item `{ key, kind: logic | helper, dom, id, base, draft, ro,
  meta, stale, bp }`). **Tune** on a box (`_openTune(n)`, shown when `_canTune(n)`): an automation or script (its stored
  config, `config/<dom>/config/<id>`; in a version tab or set up in YAML it's read-only, `ro`), drawn from
  `tuneSteps()` with the version diff's sentences (`trigSummary`, `condSummary`, `actSummary`; a service by its
  translated or humanized name); or a UI helper (`<dom>/list`, `tuneHelperFields`; one in YAML from its state, read
  only). **Tune** in the toolbar (`_openFnTune`, mode `tune` with `fn`): the function's pins, `layout.pins = [{ k,
  sig }]` (shared, cleaned by `cleanLayout`, undone as a layout step), each found again by its identity (`sig`, from
  `stepIdent`: id or alias, else kind and what it acts on, with its branch; never its place or values; two alike are
  unpinnable, `sig: null`). Edits go through `tunePut`/`tuneToggle` only, so an unedited config saves byte for byte.
  Review lists `_tuneChanges` (the panel's own words). Try in sandbox passes every changed item as `extra` (a list: a
  config, a blueprint filled in by `blueprint/substitute`, or a helper as its state with `helperAttrs`), with `tune` on
  the sandbox's state for its ← (`'@fn'` for the function's). Save reads every changed item first (any changed
  elsewhere: `stale`, nothing written), then `rec.saveConfig` or `rec.helper(dom, 'update', …)` for each, one
  `_history` step. Unsaved drafts are kept per entity in `_tune.drafts`. `_tuneRefresh()` (from `_configChanged`)
  follows what's stored. Not in it on purpose: adding, moving or deleting steps, YAML.
  **Quick Tune** (0.29.0): one component opens on its pins (`_tunePinsOf`: `{ pinned, gone }`, in `layout.pins` order,
  with a pin's own `name`), else the values worth tuning (`_tuneSuggest`: a blueprint's inputs, a helper's settings,
  else its steps' times, durations and numbers, else their first values); the rest folded (`_tuneFoldHtml`, `S.open`
  kept: **More values**, every other value once, settings under their heading; **What it does**, `_tuneRow` steps with
  switches and no value controls, so each value has one control). `_tuneModel`'s fields carry `set` (a setting) and
  `off` (its step switched off). **Configure** (`S.cfg`, `_tuneDrawCfg`, back `tune-cfg-back`): Pin/Unpin, `tune-up`
  and `tune-down` among the component's own pins, a name (`.tpname`, on change), Unpin all; each a layout step through
  `_tunePinEdit` (the focus put back on the button, or its counterpart). The function's Tune shows pins the same way.
  A click beside the drawer with unsaved changes keeps it open (`_tuneHolds`, from `_clickAway`); ✕ still closes it.
  **The function editor** (0.31.0): the function's Tune (`_tuneDrawFn`) is its control panel. Pins carry `g` (a group)
  and `link` (pins with one link id are one control); `layout.panel = { groups: [{ id, name }], presets: [{ id, name,
  vals: [{ k, sig, v }] }] }` (`cleanPanel`, `cleanPins`; in `_snap` and `_layoutStep`; every change through
  `_tunePanelEdit`, a layout step, which drops a link left with one pin and a group that's gone). `panelBuckets` orders
  it (groups, then Other values; with none, a heading per component); `linkSets`, `tuneKindOf` (what may link),
  `tuneNorm`/`tuneSame`/`tuneLike` (one value in one form, written back in each place's own: `_tuneLinkSet`). Out of
  step: a linked set's values differ (`tune-link-same`). Presets: values kept normalized; Apply (`_tunePresetApply`)
  puts them into the drafts, so Try, Review and Save are as ever, and the Save step is named for the preset while the
  values still match it (`S.preset`, `presetMatch`). Configure (`_tuneDrawFnCfg`, `.tfcfg`): groups, each value's
  order (within its heading), name, group (a linked set moves together) and link, and Add values (`_tuneAddPick`
  reads a component into `cur.items`).
  **Make this a setting** (0.32.0, `lib/setting.js`): `settingPlan(f)` says where Home Assistant takes a helper (checked
  against its own schemas: numeric_state above/below and time at/after/before name an input_number or input_datetime;
  for, delay, timeout, a repeat's count and an action's data numbers read one through a template); `settingRef` writes
  the reference (`{{ states('input_number.x') | float(<old>) * 60 }}`, falling back to the old value), `settingOf` reads
  one back (a helper named there, or exactly the board's template), so `tuneSteps` makes it a field of kind `setting`
  with the same `sig` (its pin stays). The knob (`tune-mkset`, `.tmkb`, Full manager) opens `S.mk` (`_tuneDrawMk`: the
  places, the helper's name and range; `_tuneMkTry` passes the configs and the helper as a state to the sandbox and comes
  back through `S.keepMk`); `_tuneMkApply`: `rec.helper(create)`, the value through `_tuneSetHelper` (the only services
  Tune calls, held by a static rule), `_label` on the recorder, each config saved; one step. A setting's control
  (`_tuneSetField`, `.tlive`) is the helper's state, set on change (`_tuneLive`: the service, then a `rec.note` step).
  `_tuneUnset` writes `settingFixed` back (one step), then offers the board's own Delete when the uses engine finds
  nothing else using the helper (the Recorder can't take back a helper's deletion). `tests/diff` holds a threshold read
  from an input_number to Home Assistant's core; `tests/e2e/regress.test.js` 0.32.0 has Home Assistant take every form
  and run on the helpers' values.
- **Home health** (0.25.0, `ui/health.js`, part `health`, owns `_hh`; the list's Tools): the whole home where Problems is
  one function. `_usesRead({ dash })` in core reads every automation's and script's config, resolves targets, asks what
  derived helpers read (`functions_board/sources`), takes the Node-RED groups last read and (with `dash`) every
  dashboard's config (`_readDashboards`, read only, as Replace reads them), and builds the uses engine's index
  (`buildUses`, `lib/uses.js`; Where used is built on it too). On that: conflicts (`findConflicts`: opposite commands or
  different values on one entity from two automations sharing a cause, `causesOf`: a trigger's entity or event with its
  To states, or a time; a function's own are its Problems as `x_conflict`, worth a look, via `_fnConflicts` in core),
  helpers nothing uses (`findOrphans` over `ORPHAN_DOMAINS`), configuration (`findConfigIssues`, plus `findProblems`'
  errors for automations outside any function, `_probCtx(null)`), runs (`findRunIssues` on `trace/list`). Check every
  function (`_hhRun`) runs each function's saved checks through `_runChecks` one after another (never a second engine),
  with progress, Cancel after the function in hand (`run.stop`), and keeps `_data.ui.healthRun` (`at`, `ha` version,
  `failed`) only when it finished; `_hhStale()` marks the Tools button when Home Assistant's version has changed since.
  The words never say something is safe to remove. A row's ⋮ (`_hhMoreBtn`) is a menu above the dialog (`overmodal`).
  0.34.0: `findLogicIssues`
  (a state an entity is never in, from `FIXED_STATES` in `lib/states.js`, generated from Home Assistant's own enums by
  `scripts/gen_entity_states.py`, `--check` weekly, and an entity's `options`; an action of an entity domain,
  `ENTITY_ACTION_DOMAINS`, handed another kind; a trigger ID no trigger has), the templates' traps (`_hhTemplates`:
  `tplFields`, each parsed by `functions_board/template_parse` `TPL_AT_ONCE` at a time, `tplTraps` kept to `HH_TRAPS`;
  Explain on a row), `findGoneReads` (groups, scenes, helpers' sources, dashboards naming what's gone) and
  `findUnusedBlueprints` (`blueprint/list`). Template Studio's `text_math` trap (a state in arithmetic) came with it.
  0.35.0: an attribute an entity hasn't had (`attrRefs`: a trigger's or condition's `attribute`, `state_attr`,
  `is_state_attr`, `states.x.attributes.y`; `_hhAttrs` reads `ATTR_DAYS` (10) of history with attributes,
  `ATTR_AT_ONCE` entities a call; `attrSeen`, `findAttrIssues`), never one in `lib/attrs.js` (`COMMON_ATTRS`,
  `DOMAIN_ATTRS`, `UNRECORDED_ATTRS`, generated from Home Assistant's code by `scripts/gen_entity_attrs.py`, `--check`
  weekly), nor an entity with no history, recorded without attributes (`MATCH_ALL`) or in one state all along.
- **Truthful results** (0.36.4, an audit): `runCheck` returns `gaps` (`cut`, `partly`, `action`, `halted`, `missing`,
  `trigger`) from the engine's log (`gap` on a log entry; `eng.unfollowed`, automations with a trigger it doesn't follow)
  and is unsure on any, worded by `chk_gap_*`; a check replays its captured attributes (none: none) at its own time;
  `cleanCheck` keeps `cut` (over `CHECK_MAX`, `checkOver`) and the board refuses to save one (`chk_too_big`);
  `sbxRewrite` leaves `{% raw %}` blocks. `_runChecks` returns `{ n, done, failed, unsure }`; `_hhRun` keeps
  `healthRun` `{ v: 2, failed, unsure, notrun }` (no `v`: `hh_run_old`). `_usesRead` reads live configs
  (`_liveConfig`, never a version tab's) and sets `looked.complete` (every config, the helpers' sources unless capped,
  every dashboard: `_readDashboards`' `missed`); orphans only when complete, `_impactFor`'s `incomplete` keeps a piece
  (`stays_unread`). Health's history and template reads count what failed or was capped. `inputsOnly(cfg)`: a
  blueprint config is skipped only when not filled in; `timeKey` to the second; `findUnusedBlueprints(bps, [{ id, cfg }])`.
- **Two people, edits elsewhere** (0.36.5, an audit): the functions list and each function's checks have revisions as
  layouts do (`fn_rev`, `check_revs` on `BoardData`, in memory; `functions_board/get` and `/checks` hand them out); a
  write at an older one is answered `{ conflict, rev, functions | checks }`, and `BoardSync._writeFns`/`_writeChecks`
  put their own changes since what they last had on it (`mergeFunctions`, `mergeChecks` by check id, with the board's
  cleaner; both edited: the stored one stays, in `ids`) and write again (`{ kind: 'functions' | 'checks' }` in
  `write()`'s result, `chk_both_changed`). The fake does the same. `Store.asOfNow` reads again while stale (4 times, then `still_changing`; `_liveConfig` gives the newest read
  then). `EditorWatch._queue` recovers from a failed look; a failed first read isn't watched. Template Studio keeps
  `tw.placeOf` and finds it again by text (`tplPut`'s `where.was`). `tplparse.py` answers places in UTF-16 (`_u16`).
  `latest()` in `cause.js` prefers at or before. `durLike` keeps milliseconds. `mergeInto` gives ids of their own.
- **Validation targets** (0.36.6, an audit): restore's `REG.device` is labels only, and a device or area absent from
  now (unlabelled) is `changed`, not `gone`; `diagnostics.py` redacts a dict or list under a `REDACTED_KEYS` key whole;
  `_usesRead`'s `looked.nrMissed` (Node-RED's integration loaded, flows not read) makes it incomplete; helper sources
  are read 500 at a time; `_tuneMkApply` finds the helper's entity by `unique_id`; `tplFields` skips `NOT_RENDERED`
  keys; dialogs that await check their own element is still the one open (`still()`, `box`); `snapshotYaml` keeps an
  `inputsOnly` blueprint and prefixes every comment line.
- **Saving the board's own data** (0.36.7, a bug hunt of 0.36.6): `BoardSync.write()` waits for every job and no longer
  forgets everything on a failure; a failed job puts back only its own `last` entry (`_job(p, undo)` for the person's
  view, the old one-store write and the per-person store; layouts, the list and checks do it themselves), so
  `takeRemote` keeps working and the next merge has its base. `_writeFns`/`_writeChecks` hold a conflict's revision in a
  local until a write lands. `_doSave` keeps a failed save pending and tries again (`save-retry`, `SAVE_RETRY_MS`
  doubling to `SAVE_RETRY_MAX`; the toast once per streak, `_saveFails`, `save_retry`); `_catchUp()` flushes a pending
  save.
- **Put back and what's read** (0.36.8): a setup-flow helper's settings are put back through its form
  (`entryAnswers(schema, options)` in `lib/restore.js`: only the form's fields, a folded section under its own name, no
  empty ones), never its stored options (Home Assistant's form refuses `template_type`, `group_type`, empty limits; the
  fake's `tplopt_` form refuses a key it doesn't have too). `tplFields` skips `alias`/`description` only as a config's or
  step's own (`RENDERED_ALL`: under `data`, `target`, `event_data`, `variables` … every key is rendered) and `fields`
  only at a script's top. `_usesRead` reads Node-RED's flows now when the board shows them (`await this._nodered()`);
  `looked.nrMissed` also when the switch is on and the app's flows weren't freshly read, with `looked.nrWhy` ('off' |
  'read') for Home health's words.
- **An old page, the disk, merging** (0.36.9): `functions_board/get` gives the integration's `version` (`BoardData.version`,
  set in `async_setup_entry`; `None` before an entry); `BoardSync.version` from `load()`/`takeRemote()`; core's
  `_staleCheck()` (after boot and in `_onShared`) keeps `_staleV` and `_staleShow()` a kept toast (`'stale'`, `stale_page`,
  Reload) shown again whenever another toast goes (its timeout, a toast button, `_toastOff`); a kept toast wins. The fake
  answers `version: fake.intVersion || VERSION`. `Kept(..., atomic=True)` for the snapshot and version stores
  (Home Assistant's `atomic_writes`); `_Store._async_write_data` notes a failure (`failed`) and `save_now` raises
  `WriteFailed`, so `Snapshots.take` lets the snapshot go and answers `write_failed`. A merge into a function's label
  gives areas no label (only `from` taken off) and says so (`lm_merge_areas`, a `.dwarn` in the merge view).
- **A page left open, a label gone** (0.36.10): `HomeSnapshots.rearm()` (from `_catchUp`) lets go of the session's
  settled first snapshot (`_setFirst`, `_firstSettled`; one still being taken stands), so the next change takes one of
  now. `labelsGone(data, has, n, now)` in `lib/labels.js` (from `_index`): a function whose label is gone leaves the list
  and its layout is marked (`gone`, `goneFn`; one only with checks gets a layout to carry the mark), its label back within
  `GONE_KEEP_MS` (30 days) unmarks it and puts the function back on the list, past it the layout and checks go and the
  label is in `dropped` (core deletes its versions, `functions_board/version_delete` with no id); no labels, or every
  function's label gone at once, is `held` (nothing changes).
- **Names, and one way to change things** (0.36.11, an audit of the board's own code): a button's `text` (`btn` in
  `lib/kit.js`) is plain text the button escapes; markup goes in `html`. The components' other text arguments are HTML:
  write them with the tag `` html`…` `` (every value escaped unless it's `raw(…)`, another `` html`…` `` or a list of them).
  Two static rules: no button text escaped or un-escaped by hand, and no name bare in a row's, dialog's, field's or
  section's HTML argument. `lib/change.js`: `applyChanges(rec, writes)` (`{ dom, id, to, on, name }` a config, `{ helper,
  id, to, on, name }` a UI helper; `on` what the tool read, null for a new one) reads every place first (any moved:
  `stale`, a new one's id in use: `taken`, nothing written), then writes through the Recorder, whose `saveConfig(dom, id,
  cfg, { on })` and `helper(dom, 'update', data, { on })` check again on the read the undo is made from; a failure stops
  the rest (`done`, `failed`, `error`). Core's `_apply(writes, step)` records the step whenever anything was written and
  `_applyWhy(r)` words what wasn't. On it: the arrow editor, the notification builder and recipes (`b.base`, read with
  `_readStoredConfig` when they open), Tune's save, Make this a setting and Make it fixed again, Template Studio's "into
  an automation". 0.36.12: a third write `{ entry, to, on, name }` (a setup-flow helper's settings: the Recorder's `flowWrite(entry, body, { on })` against its options form's values), the first reads `READ_AT_ONCE` (16) at a time, and Replace is on it (all or nothing on a stale item, where 0.36.3 skipped the one and wrote the rest). Template Studio's Update of a helper too (`tw.on`, the form's values read when it opened). Off it on purpose: the restore engine (Put back, Make active: what was kept is written as kept, problems and all, past failures) and label changes (`Recorder.relabel` applies add/remove to a fresh read). A static rule: every `rec.saveConfig(` in a view names `{ on: … }`. `_bldNewId` also avoids every
  script's `unique_id` (a renamed script keeps its config under its first id). `_runFnDelete` deletes the label before
  the categories and, if that fails, records the deleted items as a step of their own (`fn_del_part`). `_onRegistry`
  follows `old_entity_id`; areas, floors and a device's own `name` reload. `_deleteFnDialog` catches a failed read
  (`_deleteFnPlan`).
- **Pages and Home** (0.37.0, the GUI rebuild's first phase; `lib/router.js`, `lib/home.js`, `ui/home.js`, part `home`):
  addresses under the panel's prefix are `''` (Home), `/<label>` (a function, as ever) and `/-/<page>[/<part>…]` (a
  page; `-` is reserved, since Home Assistant's slugifier can't make a label id of it). `parseRoute`/`routePath` are
  pure; core's `_followRoute`, `_pushRoute` (a function) and `_pagePush` (a page) do the navigating. `this._page`
  (core's: `{ page, parts }` or null) is the page showing; `_showPage(pg, { fromRoute, replace })` draws it into
  `.page`, an overlay inside `.stage`, with `.vp` and `.drawer` made `inert` (the canvas keeps its size and state
  underneath); `_leavePage()` (from `_open`) takes it off; `_pageDraw(name)`/`_pageTitle(name)` are the tables a new
  page joins. The panel opened at its own address shows Home and reads no function until one is opened; with no
  functions there is no Home (the welcome). Home's cards: `_homeCard`, one tag (`homeTag`: problem, check, paused) and
  the order (`homeOrder`). The left column (`ui/list.js`) is navigation: `.lnav` (Home and the tools), the functions,
  `.lfoot` (Help, the mode). The fake's panel route follows the address (`routeNow`, on `location-changed` and
  `popstate`), as Home Assistant's panel resolver hands it on.
  **Home health as a page** (step 3): `/-/health[/<section>]`; `page()` in the kit is a page's frame (lead, help,
  body; the tool keeps its class, `.hhdlg`); `_pageLeft(name)` is what a page stops when it's left (`_closeModal` no
  longer ends Home health's look), `_pageToBoard()` goes from a page to the function's board under it. `_hhPage` starts
  the look when the page shows and keeps it while it does; `_hhDraw` draws every section and shows one
  (`HEALTH_TABS`, `healthCounts(res)` in `lib/health.js`; `hh-tab` and the phone's `.hhsel` replace the address);
  `_hhOpen` while it shows looks again. Home's card reads `_hhSummary()` (`_hhSum`: the page's own look, or
  `_hhPrime`'s light one, `_hhLoad(r, { light })`: no template traps, no attributes) and `_hhRunLine()`; `healthRun.fns` keeps
  how each function's checks did (`_hhRunOf`), for its card's `check` tag.
  **Labels, Snapshots and Replace as pages** (step 4): `page()` takes `title` and `back` for a view under a page's
  first; a page's foot is `dialogFoot` (`cancel: false` where the way back is at the top), and `modal-cancel` inside
  `.page` is `_pageBack()` (up one view, else Home). Labels: `_lmPage` reads the view from the address (`[]`, `[lid]`,
  `[lid, 'merge' | 'delete']`; a label that's gone is the list, with a toast), `_lmGo` sets the state and navigates,
  and arriving by address reads what refers to the label as `_lmGo` does. Snapshots: `_snapPage` (`[id]` is Put back:
  `_snapPlanLoad`; put back, the list takes the plan's place in history). Replace: `_repState(opt)` makes the state,
  `_repOpen` shows the page, `_repPage` draws the frame once (`_rep.shown`) and then only `_repDraw`, so the column
  drawn again keeps the pickers; what's picked is the page's (not the address's) and goes when the page is left
  (`_pageLeft`), never when a dialog over it closes (`_closeModal` ends only Template Studio and Explain now). Opened at
  a page's address (a reload), boot shows that page.
  **Not in any function yet, and Sort into functions** (step 5): `lib/loose.js` `looseItems(ids, roles, fnsOf, devOf)`
  (pure; a function suggested only by wiring: `starts`, `runs`, `changes`, `checks`, `ran`, `switched`, `device`; `with`:
  the helpers and scenes only that item uses, in no function). The manager's `_scanRoles(read)` is the scan both it
  and Home use (Home passes `_liveConfig`). Home (`ui/home.js`, owns `_loose`, `_homeFnsAll`): `_loosePrime` 3.5 s
  after Home shows and whenever `_looseKey()` (which automations and scripts, whose they are, `_cfgGen`) has changed;
  the list drawn leaves out what a function has by now, so an Add's row goes and an Undo's comes back with no read.
  `_homeAddTo` is `_labelMany` (one step). The import manager is the page `sort` (`/-/sort[/labels|/pick]`):
  `_mgrState`, `_openManager` (sets the state, shows the page), `_mgrPage` (draws when the tab shown isn't the one
  asked, `g.shown`; the column drawn again doesn't redraw it), tabs replace the address; `_mgr` is kept between
  visits. With no functions there is no Home: `_followRoute` leaves a page for the welcome. `docs/home.md` is Home's
  page.
  **Template Studio as a page** (step 6, `/-/studio`): `_twOpen(opt)` makes `_tsw` (closing whatever dialog asked for
  it) and shows the page; `_twPage` draws the frame once (`tw.shown`), then the studio's own `_twDraw` does the rest,
  so the column drawn again leaves fields, pickers and the preview alone. Explain stays a dialog, over the page
  (`fromWizard: true`; `_txBack` only closes it: the studio under it was never closed, so no snapshot of its state is
  taken any more). `_closeModal` ends only Explain now; the studio's preview flow is given up by `_pageLeft('studio')`
  (`_twClosed`). `_pageDone(label)` in core is where a page's finished work lands: the function it was for, else the
  board under the page, else Home (the studio's three saves use it).
  **Templates not true in a while** (step 7): `tplwatch.py` (`TemplateWatch`, `.storage/functions_board.tplwatch`
  through `Kept`): it only listens (a template binary sensor turning on, `automation_triggered` whose `source` ends
  " via template"; a look at which there are 10 s after a registry change or an automation reload; one removed from the registry is
  let go at once and one renamed keeps its times, `_on_registry`), keeps `since`,
  `sensors {first, on}`, `autos {first, fired}` and the shared `dismissed {key: {level, sig, at}}`, writes at most
  every 30 s, and is in the diagnostics as counts only. `functions_board/template_watch` and
  `/template_watch_dismiss` (a `tplwatch` notice to other boards). `lib/tpltrue.js` is the rule, pure:
  `notTrueLevel` (existed for the window; watched for it, or for a week the recorder has rows), `notTrue(items,
  dismissed, now)` (a week's dismissal stands until a month, a month's until `sig` changes), `templateTriggers`,
  `lastOnFrom`, `tplSig`. `ui/health.js` `_hhTrueRead(logic, live)` gathers the items: the listener's times moved to
  the browser's clock, the recorder's week for the sensors, `last_triggered` for an automation only templates start,
  the logbook's runs "via template" for one with other triggers that ran this week; kept in `_hhTrueKept` for
  Problems (`_hhTruePrime`, `_hhTrueOf(label)`, the `.ptrue` section under the quiet automations). Rows `tt-explain`,
  `tt-dismiss`, `tt-back`. An integration from before this (updated, not restarted) has no such command: the part says
  to restart. They count in the Templates tab's number; Home's light look reads them too and, until the traps are read, Home counts
  them by themselves (`healthCounts`' `truth`, `home_n_true`).
- **Labels** (0.36.0, `lib/labels.js`, `ui/labels.js`, part `labels`, owns `_lm`; the list's Tools): `labelUsage` (every
  label's holders by `LABEL_KINDS`, from the registries the board holds), `labelsAlike` (`labelKey`: case, spaces,
  punctuation and a plural's s aside), `mergeWrites`, `labelWrite`. Views `list` | `one` (holders with ticks, Home
  Assistant's target picker to add) | `merge`. Every change through a recorder (`_lmWrite`: the gateway's
  `ready('labels', 'organise')`, then one step). The Recorder takes back a label's delete (`registry('label',
  'delete')`: made again with its fields, and `this.ids` maps the old id to the new one for every labels list in the
  change set, so a merge's relabels undo onto it). A function's label is never merged away or deleted there.
  0.36.1 (a bug hunt): `_lmFnState` (on the list, or hidden with a layout, checks or versions: protected alike);
  `_lmCheck` before a merge or a delete (the `del` view): `labelRefs` (a target, a template naming its id or name, a
  dashboard) from `_usesRead({ dash })`, refused while any, or while a config or the versions couldn't be read
  (`_lmBlock`), and read again just before (`_lmReady`); every label change is `Recorder.relabel(reg, id, add, remove)`
  (applied from a fresh read each time, undo and redo too); the Recorder deletes a label only through `_labelFree`
  (nothing has it, its fields as they were); `_lmWrite(text, n, fn)` says a part done (`lm_part`); no area gets a
  function's label (`lm_add_area_fn`).
- **Why?** (0.26.0, `ui/cause.js`, part `cause`, owns `_cz`; a box's More, drawer mode `cause`; named apart from the
  debugger's "why did or didn't it run", `_renderWhy`): a box's changes (or runs) of the last 24 hours from
  `logbook/get_events`, the one picked followed back by `causeChain` (`lib/cause.js`). What a real logbook writes, and
  the chain rests on (read from the test home; `tests/e2e/tools.test.js` 0.26.0 holds it): **a state change's row has no
  context id of its own**, only its origin (`context_event_type`, `context_entity_id`, `context_name`, `context_source`,
  `context_user_id`, `context_domain`/`context_service`); a run's row (`domain` automation | script, `item_id`,
  `run_id`, `source`) has its own origin the same way. So: a change ← its origin's run (that automation's latest run at
  or before the change) ← what triggered it (the kept trace's trigger, else `source`) ← that entity's change just
  before ← … to a person, a device, a time or an event, `WHY_DEPTH` steps at most. A step's actions: its trace at that
  run (`?run_id=`), its function. A button's data must not be `data-run` (the Runs list's rows; `_onClick` takes it
  first). The debugger's reach (`_dbgBack`, `_data.ui.dbgBack`: 15, 60, 360 or 1440 minutes, `DBG_MAX` entries).
- **Impact Preview** (0.27.0, `lib/impact.js`; core's `_impactRead(dash)`, `_impactFor(read, ids, skip)`,
  `_impactWho`, `_impactHtml`, `_fnsOfKey`): the delete dialogs, Versions' Make active and Tune's Review all ask the uses
  engine (`_usesRead`) now; 0.11.0's `_usedBy` and `_outsideUses` are gone. Deleting a function with its items keeps a
  piece that something of `KEEP_KINDS` outside it uses (`_sharedWhy(p, label, mine, imp)`); one only a dashboard shows
  (`ASK_KINDS`) is listed unticked with `p.ask` (the maintainer's call). Deleting an item lists what uses it, also when the board
  can't delete it (YAML: "when you delete it there"). Versions reads without dashboards, as before.
- **The box's bar** (0.24.0, `_renderNodebar`, `_nodeMoreItems`): Edit, Tune, Runs (`_openRuns(key)`) or History, More
  (a `_menu` in groups, only what applies). Edit, double-click and Enter are `_openItem` (Home Assistant's editor; a
  builder's script, its builder). **Layout → Show** (`_showItems`, `menuitemcheckbox` items, `_setShow`, `_nrSet`)
  holds what the board shows; the Key only explains marks. Where every kind of action lives: `docs/design.md`.
- **Undo made by the gateway** (0.22.0, `class Recorder`, `lib/recorder.js`; `this._rec()` makes one): a change set whose writes go through the gateway and are kept with what was there before (a config, a registry entry's written fields, a label or category made, a helper updated or made, automations turned on or off, a setup-flow helper's settings). `rec.step({ label, text, onUndo, onRedo })` is the undo step for `_history()`: `check` compares each item with what the step left (labels in any order), so an undo after a change elsewhere says so (`changed_since_somewhere_else`); undo goes back last first, an automation to what it was. On it: the arrow editor, renaming a function, Pause and Resume, the notification builder and the recipes, a quiet automation's Turn off, Replace (its configs, setup-flow helpers' settings and labels: `_label(…, w)` takes a recorder), Template Studio's edit of a helper and its template put into an automation. Template Studio's new helper too (`flowCreate`: Undo deletes its entry, Redo makes it again). What changes some other way is a note (`rec.note({ now, before, after, undo, redo })`: a layout step, hiding a function, putting one back, adding labels as functions, an item's label, and edits made in Home Assistant's editor (0.23.0; `EditorWatch` in `lib/drawer.js` since 0.24.0, see the drawer below), and a compound step (making or deleting a function or an item, the import) is `this._rec().wrap(step)` with its own check and a label getter. A static rule: every `_history()` call is a recorder's step. What it can't take back it refuses before writing. 0.36.2 (an audit's recovery contract): a read that failed is never "not there" (`_read` throws `unreadable` when only
  comparing too), and `_step` refuses when a check throws (`undo_cant_check`, with Undo anyway); each recorded step
  knows where it is (`s.back`), so `_go(dir)` carries on from where an undo or redo stopped (`partial: { done, n }`) and a
  recorder's step (`resumable`) stays in history on failure; `_written(step, run)` reads back a write whose answer never
  came (`unsure`: a time limit, the connection lost): made, recorded; not made, the error; unknown, recorded and
  `unknown_outcome`. 0.23.1: the read before a write is strict (`_read(strict)`): only Home Assistant saying it isn't there (`isNotFound` in `lib/link.js`: a REST 404 or a websocket `not_found`) is absent; any other failure refuses the write (`unreadable`), since an undo built on a guess could delete or blank what was there. The Writer checks the mode again after its `before` hook.
- **The link** (0.10.0, `class Link` in the library section, `this._ha`): every call to Home Assistant. The board
  calls `this._ws(msg, o)`, `this._api(method, path, body, o)`, `this._svc(domain, service, data, target, o)` and
  subscribes through `this._haConn` (`subscribeMessage`/`subscribeEvents`, as Home Assistant's connection, plus `o`);
  only the link's wiring in `_init` touches `this._hass.callWS`/`callApi`/`callService`/`connection`. A read asked
  again hands every caller the newest answer; every call has a time limit (60 s); a failure is reported (`_ha.errors`,
  a console warning, `board_errors` in the Diagnostics file: anonymised, only the kind, type and code) unless
  `o.optional` says why it's expected; `o.fallback` answers instead of throwing. Label, floor, category, user and
  manifest lists come sorted; the entity, device and area registries keep Home Assistant's order (the layout follows
  it). Unsubscribing is `this._ha.drop(p)`; a task of the board's own is `_ha.soft(p, what, fallback)` (reported) or
  `_ha.quiet(p, '<why>', fallback)`. Static rules: no `.catch(() => …)` in the board's class, every `optional` and
  `quiet` gives its reason, no empty `catch` block, no property with a method's name. When the board was off the
  page, or the connection was lost and came back (`this._haConn.onReady`), it heard nothing meanwhile: `_catchUp()`
  makes everything held stale, reads the shared data and the registries again and opens the function again.
- **The store** (0.10.0, `class Store` in the library section, `this._store`): what the board knows of Home Assistant,
  each fact with the time its question was asked: the registries (`'reg'`), configs (`'cfg:<entity id>'`, kept a
  minute) and the time of the shared board data (`'data'`). An older answer never replaces a newer one;
  `changed(prefix)` (a registry event, a config saved or reloaded) makes what's held stale; `asOfNow(key)` answers
  what's held only if it's fresh; `load(key)` asks now, sharing a question in flight asked late enough. The maps
  the board reads (`_labelMap`, `_entMap`, `_devMap` …) are made from the registries in one place, `_index()`, which
  also drops functions and layouts whose label is gone, but only on registries asked after the board data
  (`newer('reg', 'data')`): that rule replaced 0.9.2's check. A restore plan reads the registries asked when it's
  made (`_regNow()`). The board's own data (`this._data`) and its sync with the shared store are as they were.
- **Actions** (0.10.0, `_actionTables()`): what every button does, one table per view (list, create, manager, canvas,
  arrows, tools, drawer, problems, debug, versions, sandbox, dialogs). `_onClick` finds the button's `data-act` in
  them (`actionMap()` joins the tables and refuses a name in two) and calls `handler(el, { a, label, need, ev })`.
  A new button: its `data-act` and a handler in the table of its view. A handler that returns a promise (0.22.1: write
  it as `() => this._x()`, no braces) marks its button busy (`aria-busy`, disabled) until it settles, and a busy button
  takes no click (`_busy`): do so for every action that changes something. Static rules: every action named by a
  button, a menu item (`act: '…'`) or the box's bar (`['…', 'mdi:…']`) has a handler, every handler is named, and
  an undo step is made only in `_history()`.
- **Drawing** (0.10.0, `morph()` in the library section, `this._put(el, html)`): the list, the header, the boxes, the
  box's and the arrow's bars, the Key and the drawer are drawn by updating what's on the page: an element still in
  the HTML stays (matched by tag and `data-key`/`data-id`/`data-label`/`data-fn`/`data-act`/`data-tid`/`data-e`/
  `data-i`, else by tag in order), so focus, a scrolled place and listeners stay with it; a form field gets the
  value its HTML gives unless it has focus; an `<svg>`'s content is put whole. Give a new repeated element a
  `data-key` (or one of the others) so it's matched by what it is. Dialogs, menus and the arrows' SVG are still
  put whole with `innerHTML`. A static rule holds the working views to `_put`.
- **Parts** (0.10.0, `PARTS` in the library section): the board's class is in blocks, one per part, each under a
  `part: <name>:` heading. A part's own state (`owns`) is used only by its own methods and its view's action table;
  another part asks one of its methods (`_probCount`, `_watching`, `_dbgNote`, `_nrState` …). What no part owns is
  the shared state of core: the store and its maps, the open function and model, the board's modes (`_ver`,
  `_sbx`, `_lit`, `_linking` …) and the page. A new method goes in the block of its part; new state of a part goes
  in its `owns`. `_onChange`/`_onInput` ask each part's `_<part>Change(t)`/`_<part>Input(t)` in turn. Static rules:
  every method is in a part, no part uses another's state, no state is owned by two parts.
- Debug hooks for tests: `board._ortho` (routes, owners, hops, `vert`), `board._sbx.eng` (the sandbox engine and
  its log), `window.__fbStyle` (overrides `PROTO()` layout switches).
