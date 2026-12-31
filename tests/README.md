# Tests

```sh
sh tests/setup.sh all        # once: Home Assistant's newest release (venv314; FB_HA=min: the oldest supported), test and demo configs, Playwright, backend venv
sh tests/run.sh --changed    # what your change needs run (tests/affected.js; against origin/main)
node tests/mutants.js --changed=origin/main    # the breaks of what you changed, each caught
sh tests/run.sh              # rules, library, Python units, the board on the fake and on Home Assistant's core (about 45 min on two cores)
sh tests/run.sh --ha         # also everything on a fresh real test Home Assistant (results: tests/.results/)
sh tests/run.sh --ha --keep --only e2e-ui      # one suite, on the Home Assistant as it is
FB_ONLY='Labels' sh tests/run.sh --only 'board-(labels|home)'   # by feature, and only the cases whose names match
```

`npm test` and `npm run test:e2e` do the same. Requirements: `uv`, Node 22, and the system TurboJPEG library
(`libturbojpeg`) for the demo integration.

## How it is put together

The tests are layers. Each one tests what the layer below can't, and is as fast as what it tests allows.

| Layer | Where | Runs on | What it is for |
|---|---|---|---|
| 1. Rules | `static.test.js` | the source | things that must never be true of the code (missing words, outside requests, ingress cookies), and the board's structure (below) |
| 2. Units | `wiring`, `import`, `problems`, `sandbox`, `builder`, `clock`, `link`, `store` `.test.js`; `backend/`; `diff/` | Node; pytest | the board's library (pure functions) and the Python side, case by case; the sandbox against Home Assistant's own core |
| 3. The board | `board/` | Chromium, a fake Home Assistant | everything the board draws and does, in parallel, in seconds per test |
| 3b. The board on the core | `core/` ([its README](core/README.md)) | Chromium, Home Assistant's own core with the integration really on it, a new one for every test | everything that crosses from the page into the integration and back: pausing, versions and the like |
| 4. Home Assistant | `e2e/` | Chromium, a real Home Assistant | what only the real thing can show: its API, its frontend, templates, isolation, privacy |
| 5. Weekly | `.github/workflows/weekly.yml` | a real Home Assistant (the newest release, the newest beta, and the oldest supported) | Home Assistant changing under us; checks that went blind (mutants); flaky tests; the size budget; README pictures out of date |

A check belongs in the lowest layer that can make it fail. A layout rule is a board test, not a Home Assistant
test; how `analyze()` reads one automation shape is a unit test, not a board test.

### The board's structure, as the rules hold it (0.10.0)

The board's class was rebuilt in 0.10.0 around a few parts, each with rules in `static.test.js` (layer 1), unit
tests of its logic in Node (layer 2) and mutants that break each rule (`tests/mutants.json`). `docs/dev/structure.md`
says how each works.

| Part | Where | Its rules | Its tests |
|---|---|---|---|
| The clock | `class Clock`, `this._clock` | no timer of the board's own outside it; all stopped when the board leaves the page | `clock.test.js`; `board/leak.test.js` |
| The link | `class Link`, `this._ha` | every call to Home Assistant through it; the newest answer wins; time limits; no error dropped without a reason (`optional: '…'`, `quiet(…, '…')`); told when the connection comes back | `link.test.js`; a regress case for the Diagnostics file; in the board layer, a failure the board reports fails the test unless the test expects it |
| The store | `class Store`, `this._store` | an older answer never replaces a newer one; nothing deleted on registries older than the board data | `store.test.js`; regress cases (configs, the restore plan, 0.9.2) |
| The write gateway (0.22.0) | `class Writer`, `this._w` | every change to Home Assistant through it (`_ws` and `_api` refuse one; the board has no `_svc`); refused there while the integration is off or gone; the hook before a write; one driver for setup flows; create-and-find | `writer.test.js`; the rules; regress cases (0.22.0) |
| Actions | a part's `plug()` (`actions`), core's `_actionTables()` for its own three | every action named by a button has a handler, every handler is named, none in two tables; one place makes undo steps | the rules; the snapshots |
| Plugs (0.37.0) | each part's `plug()`: its state, its actions, the fields it hears, the drawer modes it ends, its pages; core's `_plugs()` | core names no part for any of these; a part's state is made by its own code | the rules; a regress case |
| A step in Home Assistant's own editor (0.37.0) | `lib/steps.js` (what is handed over, where its answer goes), `ui/tune.js` (`_tuneStepMount`, `_tuneStepAnswer`) | the editor is handed a copy and its answer is kept as a copy (it changes both in place); nothing it says before a touch is an edit; every step not opened is saved as read | `steps.test.js`; a board regress case on a stand-in selector; `e2e/regress.test.js` on the real editor (its labels, opening changes nothing for every step in the diff corpus, an edit saved and run) |
| The rest of Edit (0.37.0) | `ui/tune.js`: a helper's options form (`_tuneFormMount`, kind `entry`), a blueprint's What it does and Take control (`_tuneBpHtml`, `_tuneBpTake`), a step dragged (`_tuneStepDrop`, `stepMoveTo`) | the same two rules for every element of Home Assistant's the board mounts: handed a copy, and nothing it says before a touch is an edit; a helper's form is read by opening its options flow and giving it up; Take control is one write over what was read | `tune.test.js`, `steps.test.js`; a board regress case on stand-ins; `e2e/regress.test.js` on the real form and the real blueprint substitution |
| Dragging (0.38.0) | `lib/drag.js` (`dragPlace`), for Edit's grips and Home's | one way to drag a thing to another place in its list; everything a drag does has a way without one | `drag.test.js`; `board/edit.test.js` (0.37.0 Edit), `board/home.test.js` (0.38.0 Home's order) |
| Drawing | `morph()`, `this._put` | the working views drawn in place | `board/draw.test.js`; the focus regress cases |
| Parts | `PARTS` in `lib/registry.js`, `part:` blocks | every method in a part; no part uses another's state | the rules |
| The registry (0.37.0) | `lib/registry.js`: what each part offers (by hand) and uses (`USES`, written by `scripts/gen_registry.js`), the library's imports (`LIBS`) | a part uses only what another offers; nothing offered that isn't used; the log is what the code does; no import cycle but the ones named; a UI part imports the library's index only; the services made in core's wiring only; no method reached by a computed name | the rules (`tests/lib/depscan.js` reads the code); a regress case: the trace (`FunctionsBoard.trace`) on a tour of the board reports no call a part makes that the map lacks |

Before a build like this one goes onto a real Home Assistant, `scripts/compare-builds.js` builds every function there
with the installed board and the new one, side by side, and their counts must match.

Two board suites hold that the rebuild changed nothing anyone sees: `board/snapshots.test.js` (every view, as
text, against 0.9.1) and the jitter mode, under which every board suite must pass.

### Honest results

Every runner writes JUnit into `tests/.results/`, its screen output to `<suite>.log` and its exit code to
`<suite>.exit` (the board layer, one Playwright run for all its suites, to `board.exit`, judged with all of them at
once, so a quarantined check in one board suite doesn't fail the others). `tests/lib/report.js` decides the result
from those: a failure, a missing or empty report, or a non-zero exit fails the run, whatever the runner printed. `tests/selftest/` plants a failure of each kind (a
failing node test, a failing pytest, a failing browser check, a crash, a report that says pass with a failure in
it, an exit 1 with an all-pass report) and checks the report catches every one. If a guard in `report.js` is
broken, the self-test fails.

### Layer 3: the board on a fake Home Assistant

A call the board reports as failed (its link warns of each) is an error in a board test, as a failed answer on the
websocket is in layer 4, unless the test expects that call to fail (`page.allowFail`): `smoke.test.js` J3 proves it.

`tests/board/fake-ha.js` is a Home Assistant small enough to run inside the test: the page gets a `hass` object
whose calls go through one Playwright binding to the fake in Node, and the board's script is served straight from
`custom_components/`. There is no Home Assistant frontend, so a test opens in under a second and tests run in
parallel (`tests/board.config.js`, one worker per CPU).

- Its data is `tests/board/garage.json`, recorded from a fresh real test Home Assistant by
  `node tests/board/capture.js` (states, registries, services, automations and scripts, trigger and condition
  platforms, the theme's colours in dark and light). Re-record it after changing `tests/e2e/config` or moving to a
  newer Home Assistant; the capture refuses anything that looks personal.
- It answers what the board asks: the registries, configs, traces, the `functions_board/*` commands (mirroring
  `websocket.py`, revision conflicts included), helpers, services, the config entry's options flow.
  `fake.calls` lists every call; anything it doesn't know goes in `fake.unknown` and fails the test.
- `fake.push()`, `fake.emit()`, `fake.setState()` and `fake.notifyStore()` change things under the board as Home
  Assistant would; `fake.idle()` waits until the board has gone quiet.
- **Jitter** (`FB_JITTER=<seed>`, `FB_JITTER_MS`, default 120): every answer comes up to that much later, and every
  message to a page (events, store changes, a new `hass`) is due up to that much later but never before the one
  sent ahead of it, so an event reaches the board before or after the answer it goes with, as on a busy Home
  Assistant. Seeded by the seed and the test's name, so a failure runs again exactly. `smoke.test.js` (J1, J2)
  proves the shaking happens; the weekly jitter job runs every board suite under it with a new seed.
- **Faults** (0.37.1, `fake.faults = [{ how, on(kind, m), times }]`): a call made to go wrong, as the fault table
  asks of every path that changes Home Assistant. `how` is `'refuse'` (Home Assistant says no: nothing done, `code`
  and `message`), `'lost'` (done, and no answer comes) or `'dropped'` (never arrives). `on` picks the call (`kind` is
  `ws`, `api` or `svc`), `times` how many. `fake.faulted` lists what was hit. A case looks at three things apart:
  what Home Assistant holds, what Undo holds, what was said. `fake.gates = { '<type>': a promise }` holds an answer
  back instead.
- A page's clock (`session(browser, 'owner', { clock })`) is the fake's too: the times it gives state changes and
  events keep to the page's clock. `init` runs a test's own script in the page before anything else.
- `tests/board/helpers.js` has the same API as `tests/e2e/lib.js` (`session`, `importAll`, `openFn`, `suite`,
  `done`), so a suite moves between layers by changing one `require`.
- **The contract** (`tests/e2e/contract.test.js`, in layer 4) keeps the fake honest: it asks the real Home
  Assistant and the fake the same read commands and compares the shape of the answers, makes the same changes on
  both (labels, entities, the store with a stale revision, versions, automations) and compares again, and checks
  the snapshot still matches the test config. When it fails, fix the fake or re-record the snapshot.

| Suite | What it covers |
|---|---|
| `board/smoke.test.js` | the board starts, imports and draws the garage |
| `board/a11y.test.js` | axe-core (WCAG 2.2 AA) on every view in dark and light, the keyboard, spoken names, less motion |
| `board/layout.test.js` | large synthetic functions in both directions: no overlap, arrow spacing, no arrow through a box, hops, wrapping |
| `board/<feature>.test.js` | every case that needs only the board, named by version, in the file of the feature a person would say it is about: `builders`, `canvas` (layout, arrows, frames, bundles, sections), `compare` (an unsaved edit compared with what is saved), `early` (automations not as usual), `edit`, `fnlog` (edits and checks in History), `functions` (made, deleted, renamed), `health`, `history` (History, Why?, traces, the timeline), `home`, `import`, `labels`, `map` (how functions depend on each other), `palette` (find or do anything, the panel's edge, compact rows), `panel` (a box's panel, the list), `problems`, `replace`, `rules`, `sandbox`, `shell` (the toolbar, pages, dialogs, start, connection), `snaps` (snapshots of the home), `studio`, `undo`, `versions`. What several of them share is `board/common.js` |
| `board/snapshots.test.js` | every view's shadow DOM as text, compared with `board/snapshots/<view>.txt` (taken from 0.9.1, before the rebuild); `FB_SNAP_UPDATE=1` records them again, on purpose, in the commit that changes what's shown |
| `board/leak.test.js` | the board taken off the page and put back 50 times: no subscription, interval, running timer or window listener left, every board let go (garbage collected), the 50th asking no more than the 2nd |
| `board/draw.test.js` | `morph()`, which draws the board's views in place: the same result as innerHTML, elements kept with their focus, scroll and listeners, form fields, SVG |

### The sandbox against Home Assistant's own core (0.11.2)

`tests/diff/` holds the sandbox to what Home Assistant really does. Every scenario in `corpus.js` (a few helpers
and input sensors, one or more automations, a list of steps: set a state, let seconds pass, fire an event) runs
twice: in the sandbox engine (`sandbox.js`, through node) and in Home Assistant's core (`test_diff.py`, through
Home Assistant's own pytest-homeassistant in `venv314`), with its real helpers and automations and a frozen clock moved
a second at a time. After every step the two must agree on the service calls made and the state of every entity
in the scenario; a test fails at the first step where they don't, and says which.

The core side doesn't use `async_block_till_done`: with the clock frozen it would wait for ever for a run sitting in
a delay. It turns the loop until nothing is ready to run and no thread is working for it (`_done()`).

The corpus has no templates (the sandbox renders those through Home Assistant, which this test doesn't have) and
covers state, numeric, time, time pattern and event triggers, conditions, every action, the four modes, waits,
helpers and their chains, timers, errors Home Assistant refuses, and the order things happen in when one change
starts several runs. Each scenario that once found a difference stays in it. Weekly, `random.js` adds 1,000 random (in two halves)
small homes (`FB_DIFF_RANDOM=500 FB_DIFF_SEED=<seed>`: the same seed makes the same homes); one that differs opens
an issue with the seed, and its smallest form goes into the corpus with the fix.

### Layer 4: a real Home Assistant

`--ha` rebuilds `ha/config` from `tests/e2e/config` and starts Home Assistant new (`tests/start-ha.sh`, its log
`ha/hass.log`), as CI does; `tests/e2e/hasetup.js` onboards it and logs in the test users. The suites run on
Playwright Test (`tests/playwright.config.js`), one at a time on one worker, because they share the Home
Assistant. `tests/e2e/fixtures.js` takes a snapshot of everything a test may change before each test and puts it
back afterwards, even when the test fails: UI automations and scripts and which are on, UI helpers and scenes,
helpers set up through Settings (template helpers), areas, the registries' labels, areas, names and icons of entities and devices, and the board's own data
(`snapshot()` and `restore()` in `tests/e2e/ha-api.js`;
`isolation.test.js` plants a failing test half way through a change and proves nothing is left). So no test may
count on what an earlier one left. Setup details, screenshots and the size test are in `tests/e2e/README.md`.

### Mutants: proof that each check can fail

A check that can't fail is worse than none: it says "tested". `tests/mutants.json` lists breaks, each in one exact
place in the code (or in the test system itself), with the check that must catch it; `node tests/mutants.js
[--ha] [pattern]` makes each break in turn, runs only that suite (only the cases named), puts the code back, and
fails any mutant its check didn't catch. A mutant whose text is no longer in the code fails too, so the list
follows the code. They run weekly; run the ones near your change before you push it (`node tests/mutants.js
sandbox`). The first run of the list found an untested `not`/`and`/`or` in the sandbox, which turned out to be
wrong since 0.7.0.

When you make a check fail on purpose to see that it can, write that break down as a mutant.

### Flaky tests and quarantine

In CI, Playwright runs a failed browser test once more (`retries`, and `FB_RETRIES` by hand). Each check is
logged with its test and try (`tests/lib/checks.js`): only a test's last try counts, and a test that failed and
then passed is **flaky**: the run passes and its summary (`tests/.results/summary.md`, and the CI job's summary)
lists it. The weekly strict run (`FB_STRICT=1`) fails on any flaky test.

What an earlier try failed for is printed with what the check said, whatever the last try came to (0.39.0b11). Read it: a
green run with a flaky test in it has a cause to find, and a second try can fail for what the first one left behind
rather than for the fault. It is a warning on the run's page on GitHub, and in the job's log under "flaky:" or "an earlier try
of".

A check that fails for a reason that can't be fixed at once can be put in `tests/quarantine.json`
(`{ "suite": "e2e-tools", "check": "part of its name", "why": "…", "since": "YYYY-MM-DD" }`). It still runs and
shows in the summary, but its failure doesn't fail the run. The weekly strict run fails on an entry more than 30
days old, or one whose check isn't there any more.

### Failures

A failed browser test keeps the traces of its browser contexts: `npx playwright show-report tests/.results/html-<suite>`
(real Home Assistant) or `tests/.results/htmlb-<suite>` (the fake). Every check prints its detail in `<suite>.log`.

## In CI

`.github/workflows/validate.yml` runs the layers as parallel jobs. **On main it runs everything**, and a release goes out
only from a commit it passed on. **A pull request and a branch's push run what the change touches** (0.38.1):
`tests/affected.js` has a table of a few lines, files on the left and the layers that look at them on the right, and
Board script's summary says what it picked and why. A file the table doesn't know is everything, and so is a manifest
that isn't main's (a pre-release's branch). It picks by layer, not by view: picking single suites was tried on the last
45 changes and saved nothing, since nearly every one touches the board's core. The other jobs wait for Board script,
which is a check main asks for, so a pull request can't go in when it couldn't say. The jobs:

| Job | What | Time |
|---|---|---|
| Board script | self-test, rules, library units (`selftest\|static\|wiring\|import\|problems\|sandbox\|builder\|studio\|ver_diff\|snapshot_yaml\|clock\|link\|store`) | about 1 min |
| Backend unit tests | the Python side and the sandbox against Home Assistant's core (`selftest\|backend\|diff\|tplha`), in `venv314` with pytest-homeassistant | about 9 min |
| The board on a fake Home Assistant | `selftest\|board-`, every core | about 11 min |
| The board on Home Assistant's core | `selftest\|core-`, every core, a new Home Assistant for every test | about 3 min |
| Browser suites on a real Home Assistant | apitest, isolation, contract, ui, regress, sync, one at a time | about 8 min |
| Browser suites on a real Home Assistant, part 2 | tools, sandbox, versions, entities, builder, privacy, on a Home Assistant of its own | about 11 min |
| Mutants of the change (pull requests) | `tests/mutants.js --changed`: the breaks that are new, altered, or in lines the change wrote, 40 at most (the rest are the weekly run's; those that need a real Home Assistant are too) | up to 15 min |
| Marketplace (HACS) checks, hassfest | Home Assistant's and HACS's own checks | about 1 min |

The two real-HA jobs split the suites between them (a rule in `static.test.js` checks each suite is in exactly
one). uv's downloads, npm's and Playwright's Chromium are cached between runs. Each job's summary shows the report
(`summary.md`: results, times, flaky tests, quarantined checks), and its `tests/.results/` is kept as an artifact.

`.github/workflows/weekly.yml` runs once a week (and by hand): the beta, mutants, strict (with the size test), the
reference home (`tests/reference/README.md`: every function of a whole invented household opened and tried, and how long each
took beside the week before),
jitter (every board suite on shaken fakes, a new seed each week, no retries), diff (the sandbox against Home
Assistant's core on 1,000 random homes, a new seed each week), monkey (the hostile-names suite with three seeded
walks over every button) and README pictures jobs. None is a required check; a failure opens an issue, or adds to
the open one **with the same label**, so each job has a label of its own (`ha-beta`, `ha-minimum`, `mutants`, `flaky`,
`jitter`, `monkey`, `sandbox-diff`, `pause-model`, `docs`, `reference`): while three jobs shared one, the jitter job's failures were comments on
the sandbox's issue and were closed with it, three weeks running. The mutants run in eight parts side by side
(`node tests/mutants.js --ha --shard=i/8`); as one job they outgrew its time limit and none was checked.

`tests/run.sh` names each suite as it starts and stops one after 30 minutes (`FB_LIMIT`, in seconds), so a run that
stands still says where, and the other suites still run.

Under jitter the fake has a change before the board has heard its answer. A test presses Undo, or reads what the
board says, when a person could: once the board shows it (`stepNamed`, `toastSaid`, `holds` in
`board/common.js`), not when the fake has the change.

## Adding a test

- One regress case per bug fixed and per behaviour added, named with the version it ships in (`0.9.1 …`), in
  the file of its feature (`board/<feature>.test.js`), if the fake can show it; in `core/<feature>.test.js` when it goes
  from the page into the integration and back (a pause, versions, put back, a delete); else in `e2e/regress.test.js`.
- Make sure a new check can fail: break the code on purpose once and watch it go red.
- If the board starts asking Home Assistant something new, teach the fake (the test fails with the call in
  `fake.unknown` until you do) and add it to the contract.
- A new websocket message type also goes on the list in `static.test.js`.
