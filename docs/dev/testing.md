# Testing

The layers, the suites one by one, and the rules for writing a test. [tests/README.md](../../tests/README.md) explains
the design.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

Set up once: `sh tests/setup.sh all` (Home Assistant's newest release in `venv314`, or `FB_HA=min` for the oldest the
board supports, configs in `ha/config` and `ha-demo/config`, Playwright, the backend venv). Then:

```sh
sh tests/run.sh                  # rules, library, Python units, the board on the fake and on the core (~45 min)
sh tests/run.sh --ha             # plus the API test and every real-HA suite, on a fresh test Home Assistant
sh tests/run.sh --ha --keep --only e2e-ui   # the one running as it is; only the suites matching a pattern
FB_ONLY='Labels' sh tests/run.sh --only 'board-(labels|home)'   # by feature; only the cases whose names match
```

**Look at a screen on the real one too** (0.39.0b10). The fake has no icons, no pickers of Home Assistant's, no editor for a step, and
its states are written as they are kept. A walk through every screen on the test Home Assistant, at a phone's width and a wide one
(where its own menu and the board's column leave half as much room), found ten things that 3,000 checks on the fake had not: a way back
that called a method that wasn't there, a name cut to four letters by a 12-hour clock, an editor that opened under the fold. `sh
tests/setup.sh test`, `sh tests/start-ha.sh`, `node tests/e2e/hasetup.js`, then a page signed in with `tests/e2e/lib.js`'s `session()`.
Give it something to look at first: a run, a check that fails and one that can't tell, two functions that read one setting.

`--ha` rebuilds `ha/config` from `tests/e2e/config` and starts Home Assistant new (`tests/start-ha.sh`, its log
`ha/hass.log`), as CI does; `tests/e2e/hasetup.js` then onboards it and logs in the test users (setup, not a test).

The tests are layers (`tests/README.md` explains the whole design): rules on the source; the library and the Python
units; **the board on a fake Home Assistant** (`tests/board/`, Playwright Test in parallel, `tests/board.config.js`);
**the board on Home Assistant's own core** (`tests/core/`, 0.38.1, below); the real Home Assistant (`tests/e2e/`); the weekly runs (beta, mutants, strict). Put a check in the lowest layer that
can make it fail.

The fake (`tests/board/fake-ha.js`) answers the board's calls from `tests/board/garage.json`, recorded from a fresh
test Home Assistant by `node tests/board/capture.js` (re-record after changing `tests/e2e/config` or moving Home
Assistant); a call it doesn't know fails the test (`fake.unknown`), so teach it anything new the board asks.
`FB_JITTER=<seed>` makes it answer late and out of turn (events before or after their answers; the weekly jitter job
runs every board suite so). Under it a list can be drawn again between two lines of a test: what the board puts back at the
next frame (a drag's marks) is waited for, and `until()` waits only on something that is falsy until then (a string that
always says something is read once). A call the board reports as failed is an error in a board test unless the test expects it
(`page.allowFail`, as in the real-HA suites); `window.__fbReconnect()` is the connection coming back.
`fake.faults` (0.37.1) makes calls go wrong: `[{ on(kind, m), how, times }]` with `how` one of `refuse` (Home
Assistant says no), `lost` (done, and no answer comes), `dropped` (never arrives) and `ignored` (answered as done, not
done); `fake.faulted` lists what was hit. `fake.gates = { '<type>': promise }` holds the answer to one kind of call, as
a slow Home Assistant would. A change path's tests run it under these (the fault table).
**Another board** (0.39.0b9) is `fake.boardChange(parts)`, the same change command a page asks for, with `fake.marksOf(label)`
for what each check is now; the page hears of it as it would. What a home could have by itself: `fake.history`, `logbook`,
`traces`, `activity`, `aside`. In `tests/board/common.js`, `fbSeed(b, label, list)` and `fbRules(b, label, rules)` save checks and
rules as the board does, and `seen(page, sel, re)` answers '' when a person can see and press it, else why not. `boardChange`
is `tests/lib/boarddata.js`, the change command once more in JavaScript, held to the integration's own by
`tests/shared/boarddata.json` (recorded there: `FB_RECORD=1`).
**What a check's answer is of** (0.39.0b11): the fake holds an answer to what its run was given as the integration does (`_givenSame`), with
`fake.givenNow = { '<what>': mark }` for what is there now and isn't in the fake, `fake.holdResults` (a promise) to keep an answer on its
way while something is saved, and `fake.resultsSent` for what the page told.
`tests/e2e/contract.test.js` compares the fake's answers with the real Home Assistant's, so the fake can't drift.
`tests/board/helpers.js` has the same API as `tests/e2e/lib.js`. A box's action is clicked with `barAct(page, act)`
(in the panel: its buttons, a tab, or its More menu) and looked at with `barItem(page, act)` (`{ count, disabled }`);
`panelFor(page)` opens the panel for the selection as a click would, `moreMenu(page)` opens its More. In
`tests/board/common.js`, for the suites by feature: `onBoard(page)` asks for the board on a narrow screen (which opens on the list), `tline(p)`, `stepAct(page, p,
act)` and `stepMenu(page, p)` are a step's line and its menu in Tune, `stepNamed` and `toastSaid` wait for an Undo
step or a toast.

**The fake has no engine** (0.38.1): it holds the board's data and Home Assistant's, and reads versions and snapshots
(`fake-reads.js`); it never plans or does a switch, a put back, a pause or a delete. A copy of the engine in JavaScript
did until then, and tests passed on what the copy did. A board test that needs such an answer to draw takes one recorded
from the real engine (`tests/board/answers.js`, `answers.json`; `tests/core/recorded.test.js` compares them with the
engine's, `FB_RECORD=1` writes them again). A test of what the engine *does* belongs on the core.

**The board on Home Assistant's own core** (0.38.1, `tests/core/`, its README): each test starts a new Home Assistant
core with the integration really on it, on a home written as data (`home.js`), in about half a second (`host.py`, one
Python process a worker), and the page the fake serves asks it everything (`core.js`). The rules: a test says what a
person does and sees, only through the driver (`board.js`, the one file that knows how the board is built, and it only
clicks, types and reads); nothing is waited for with a time (everything done ends settled); nothing is poked that the
integration should have sent; names are sentences, with no version. `home.later(s)` is time passing,
`home.restart({ cut })` Home Assistant stopped and started on the same folder (cut: the power went, so its record of on and
off is the one `home.recorded()` last wrote; never `later()` a quarter of an hour, which drops the test's connection),
`home.refuse/lose/ignore/hold(point)` Home Assistant going wrong, `home.picture()` the whole home by names.
`sequences.test.js` does random things as a person would and holds the home to a few rules (Undo to the start puts
everything back; a paused automation stays off; a version made active is what was saved): `FB_SEQ_N`, `FB_SEQ_SEED`, 200
of them weekly (their seeds are the job's; one name's number plays it again: `FB_ONLY='<number>'`). When it finds a fault, the smallest sequence that shows it becomes a test of its own.
One process has every core of a worker in its turn, and Home Assistant leaves what a core still had to do later (its looks now and
then, a write a while after a change) to its process ending. So `host.py` takes that off the loop when a core stops (`stop`,
0.39.0b16): until then every stopped core went on working beside the next ones, forty of them at the end, and wrote into a folder
already removed or, after `restart()`, into the folder of the core that followed. And it empties what the process remembers of
answers given (every `lru_cache`): the web server's memory of which handlers go with which app has no limit, since a process has
one app, and it held every core a page had asked anything through, with all that core was. GitHub's machine was lost in the
weekly step of the random sequences three times in a row, with nothing in the log to say what had run out, so that step says
every half minute how the machine stands (load, memory, by kind of process). The third time it said: 12.5 GB of 16 in the test
cores. When memory grows in a long-lived test process, look at who holds the old ones (`gc.get_referrers`, or empty one memory
at a time and count) before blaming the collector: Python 3.14.4's was the first suspect here, and was not it.

**A stretch of a home's life, cut in two** (0.39.0b16, `tests/backend/test_cut.py`): a home of random automations on a real Home Assistant with its recorder and a clock the test moves lives through random things; at each cut the sandbox is asked, as a
board asks it, what comes of the rest, and that is held to what came of it. It may say that it can't tell; it may never say something else. 12 histories with every run of the backend's tests, 200 weekly (`diff`), `FB_CUTS`, `FB_CUT_SEED`, `FB_CUT_LOST`. One that fails prints
itself and its number. Where the sandbox does say it can't tell, look whether it has to: the first version of this said so of one cut in six, now it is one in three hundred. The smallest case that shows a fault goes into `tests/backend/test_start.py`, whose cases the page's suite plays too
(`tests/shared/start.json`; `FB_RECORD=1` writes it again, then read the diff), or into the tables of the file itself (`FOUND`, `WAITING`).
**The same with an edit** (`tests/backend/test_edited.py`): two homes side by side on one clock, one with the automation as saved and one as edited, each made up by chance. The sandbox is given what the first one knows and held to what the second did. Half as many homes as `FB_CUTS` says. A moment that comes long after the
two homes parted isn't held to anything, for the reason in [sandbox.md](sandbox.md) ("An edit has a past of its own").

The real-HA suites run on Playwright Test (`tests/playwright.config.js`, one suite at a time, one worker), with
`tests/e2e/fixtures.js`: each test starts from a snapshot of what tests may change in Home Assistant (UI automations,
scripts, helpers and scenes, helpers set up through Settings (template helpers), areas, entity and device registry
fields, the board's data) and is put back to it afterwards, even when it fails (`snapshot()` and `restore()` in
`tests/e2e/ha-api.js`; proven by `isolation.test.js`), so no test may count on what an earlier one left. A failed test
keeps the traces of its browser contexts: `npx playwright show-report tests/.results/html-<suite>` (`htmlb-<suite>`
for the board layer).

Every runner writes JUnit into `tests/.results/` (and its screen output to `<suite>.log` there), and the run's result
comes from those reports (`tests/lib/report.js`): a failure, a missing or empty report, or a non-zero exit fails it.
A suite that ended without one is shown with the last lines of its log. For a backend test that hung that is all there is
to go by: which one, where each task waits, from its own code in, and what it started that is still there
(`tests/backend/conftest.py`). Where a test holds the clock, no limit on waiting ever comes up: what would be an error
after 45 seconds at home stands there for ever.
`tests/selftest/` plants a failure in each runner and checks the report catches it. Node tests use `node:test` through
`check()` in `tests/lib/check.js`; the library comes from `tests/lib/board-lib.js`, which returns everything the
library section defines.

| Suite | What it covers |
|---|---|
| `tests/static.test.js` | rules on the board's source: every `T('key')` has English text and every text is used (keys must be literal, not built at runtime); runtime CSS classes only in scoped rules; no ingress sessions or cookies; styles on the design scale (nothing written by hand outside the tokens and the board's drawing); no class in the styles that nothing draws; the board's structure (every method in a part, a part's state its own, the registry: a part uses only what another offers and the log of uses is what the code does); the privacy rules; help links to real headings; every suite run in CI; every mutant's text still there |
| `tests/wiring.test.js` | `analyze()` on many automation and script shapes: which arrows, roles, loops |
| `tests/import.test.js` | `findFunctions()` on small invented homes: helpers and hubs, name and category fences, an automation switching others, Node-RED flows, devices, actuators and buttons, names, checks; the ties it offers; `nrGroups` and disabled tabs and nodes |
| `tests/problems.test.js` | `findProblems()` and `findQuietAutomations()`: missing, not-loaded, disabled and unavailable entities, devices, areas, actions that don't exist, quiet/never-fired automations, the function's own pieces |
| `tests/sandbox.test.js` | scenarios played on the bench (Home Assistant's own core, sealed off) and what the page makes of them: the log and its words, triggers, waits, modes, MQTT, what is asked, what isn't known; saved checks (`cleanCheck`, `runCheck`), replays from history |
| `tests/builder.test.js` | the notification builder and automation recipes (`notifyScript`, `cleanNotify`, `nbSame`, `notifyTargets`, `leftOpenAutomation`, `motionLightAutomation`), and run in the sandbox engine |
| `tests/tpl.test.js` | Template Studio (0.17.0): the catalogue and its words, the explainer, the probes and the traps, the blocks (compile, clean, read back every preset of `tests/tpl/presets.json`), `tplPut`, on trees Home Assistant's Jinja made of `tests/tpl/corpus.json` (`tests/tpl/parsed.json`, `make_parsed.py`) |
| `tests/tpl/` (pytest, suite `tplha`) | Template Studio held to Home Assistant's core: the parse fixtures are its parser's, every probe renders and gives the template's own values, every block preset renders without an error or warning in three homes (`test_blocks.py`), each trap is what Home Assistant does and its fix renders |
| `tests/kit.test.js` | the components (0.21.0, `lib/kit.js`): what each makes, one primary, a named icon button, two actions at most on a footer's left or a row, a reason spoken with a primary that's off |
| `tests/ver_diff.test.js` | plain-English version diffs (0.16.0): `fmtDiffDur`, `diffConfigs`, `diffSnapshots`; what changed inside a step that holds others, or in a group of conditions (0.39.0b10) |
| `tests/snapshot_yaml.test.js` | the Diagnostics dialog's YAML of a function (0.16.2): Home Assistant's package layout, YAML helpers from their state, blueprint automations as what they make, text YAML would type quoted |
| `tests/clock.test.js` | `class Clock` on a pretend clock: `after` (the last call wins), `once` (the first wins), `every`, `frame`, `deadline`, `sleep`, `pause`, and `stop()` leaving nothing set |
| `tests/link.test.js` | `class Link` against a pretend Home Assistant: the newest answer wins, time limits, failures reported unless optional, lists in a fixed order, what the Diagnostics file carries |
| `tests/store.test.js` | `class Store` on a pretend clock: an older answer never replaces a newer one, questions in flight shared, a change makes a fact stale, as of now, how old a fact may be, the rule for deleting |
| `tests/homesnap.test.js` | when a snapshot of the whole home is asked for (0.22.0, `class HomeSnapshots`; the integration takes it since 0.38.0): the hook before the first write (shared, refused without a snapshot), the one from opening standing for it, a batch's, one still kept, by name |
| `tests/recorder.test.js` | undo made by the gateway (0.22.0, `class Recorder`): undo and redo of configs, registry fields, labels made, helpers, automations turned off (each back as it was), a new setup-flow helper, notes and wrapped steps, the check that nothing changed elsewhere since, `step()`; 0.37.1 to 0.37.2: automations switched recorded by what each did, a lost answer read back, targets (`made`, `entity`), `refile`, a label or category deleted with what has it (holders by registry id, each read again before it goes back on, what the set put back never "something new"), ids followed, `setValue` against what was asked, `carryOn`, a delete with no answer read back (the first time and on Redo) |
| `tests/joined.test.js` | the page sent as one file (`joined.py`): small modules joined and run, the forms it refuses, and the board's class joined and in its modules, the same method for method (needs `python3`) |
| `tests/boardsync.test.js` | the board's own data (0.22.0, `class BoardSync`): load (shared or the person's own, revisions, moving older data on), only what changed written, another board's newer layout winning, after a failure everything written again, another board's saves taken in without losing this one's; 0.38.0: the order for Home under a key of its own, each change made on what is stored now; 0.39.0b9: a change in parts, what is refused, what each check came to |
| `tests/stopped.test.js` | why a run stopped (0.39.0b9, `lib/stopped.js`): each case of `tests/shared/stops.json`, which a real Home Assistant answered (`tests/backend/test_stops.py`), in words; from a place alone; what the logbook can be asked of it |
| `tests/looked.test.js` | found, nothing, can't tell and not looked at (0.39.0, `lib/looked.js`); times as this person has them and which day it is, over a New Year and the days the clocks change (`lib/times.js`) |
| `tests/merge.test.js` | what ticked rows in Sort can become (0.39.0b4, `lib/merge.js`); the merge itself is the integration's (`tests/backend/test_merging.py`, `tests/core/merge.test.js`) |
| `tests/drag.test.js` | dragging to another place in a list (0.38.0, `lib/drag.js`): where a drop lands down a list and across a grid (`dropAt`), a list with one thing moved (`movedTo`) |
| `tests/frames.test.js` | frames and Arrange (0.23.1, `lib/frames.js`): which frame a box is in (its centre; the smaller of two), laying a frame's boxes out inside it (it grows, never shrinks), keeping the rest clear of the frames |
| `tests/confirm.test.js` | what came of a check and whether it stands (0.39.0b16, `lib/confirm.js`): every order of runs, changes and answers (late, lost, doubled) to a depth of ten (`FB_DEEP`), each state held to what may be said |
| `tests/claims.test.js` | what the board claims of a run, held to what the run did (0.39.0b16): nothing happens differently, as a day with nothing done, told alike, shown by n scenarios, the shortest and the longest, a check made of a scenario. Each is a property, tried on pairs of runs made up from the random homes with one thing changed between the two (`FB_CLAIMS`, `FB_CLAIMS_SEED`; 20,000 a week), and what a run did is read by a few lines that share nothing with the code that makes the claim. **A finding of the kind "two different runs were told alike" is fixed by a property here, added or made stricter, not by a test of its one example** |
| `tests/services.test.js` | what of a thing isn't known after it is told to do something (0.39.0b16, `bench/things.py`, `engine_vague.js`), and that nothing that goes by it passes; what is refused |
| `tests/judge.test.js` | the one place that says what came of a run (0.39.0b16, `lib/sandbox/judge.js`): the same word and the same moment whoever asks, a rule it couldn't look at, what completed a break told from what shares its second |
| `tests/drawer.test.js` | the side drawer (0.24.0, `lib/drawer.js`): `Drawer` (the mode open gives way first, its leave hook hears what's next, an async renderer can tell it was replaced, a throwing hook still switches), `EditorWatch` (one step per editor session, grown by later saves and dropped when saved back, the board's own saves (Undo and Redo included) told apart by what they wrote with no time window, YAML not watched, never waits for the snapshot) |
| `tests/tune.test.js` | the Tune panel's edits (0.24.0, `lib/tune.js`): pin identities (kept when steps move and values change, two alike unpinnable, branches apart), helper fields and their attributes, pins in `cleanLayout`; copy on write, a value set back is base's own, durations written the way they were, every config in the diff corpus, 60 random homes, the garage and the recipes read, set to itself exactly unchanged and edited at one path only, steps switched and back exactly, Home Assistant's shapes (singular keys, one step without a list, shorthand conditions, templates shown not tuned), a blueprint's inputs; 0.37.0: what Edit offers, the order of main values, units, a duration as one number and a unit, a step as a sentence with a place for each value, how many runs at once with queued or parallel, a script's and a helper's icon |
| `tests/outline.test.js` | the list (0.37.0, `lib/outline.js`): which heading each piece comes under (inputs, logic, in the middle, outputs, not wired, related; an outside item like a member; a test button no row), the four orders, what a search finds |
| `tests/timeline.test.js` | the timeline (0.37.0, `lib/timeline.js`): each source's entries as rows with their tones, the tabs and their counts, what led to a row (by causes, and by the debugger's own rule), what a chain lights and when, stepping |
| `tests/inspector.test.js` | the panel's rules (0.37.0, `lib/inspector.js`): what the panel is about, a box's kind, the tabs each has, the tab that opens and the one remembered, what holds it, a box's actions split into buttons and More |
| `tests/laywork.test.js` | layout and routes as jobs (0.37.0, `lib/laywork.js`): a job done anywhere gives what the page's own `layered` and `orthoAll` give (places, waypoints, routes, hops, turned ends), it is plain data, the switches travel with it and are put back, the same inputs are the same job, the cache lets the least lately used go |
| `tests/offload.test.js` | work off the page (0.37.0, `lib/offload.js`) against a pretend worker: one job at a time, a slot's newest winning, a job that throws, a worker that can't start or dies (done here, never tried again), answers that are nobody's, `stop()` |
| `tests/steps.test.js` | a step as Home Assistant's editors take it (0.37.0, `lib/steps.js`): the selector for each section, a step taken as a list of one and put back (a bare template condition written out, an unchanged step the config's own), added, moved, moved to a place (`stepMoveTo`), which may move or be dragged, two steps the same |
| `tests/uses.test.js` | what uses each entity (0.25.0, `lib/uses.js`): by name or through an area or device (saying through what), a template, a helper reading it, groups and scenes (a group helper once), Node-RED flows by role, dashboards (in a card's template too, each once), not itself, the kinds asked for; `ofAny` for a device with its entities |
| `tests/health.test.js` | Home health's checks (0.25.0, `lib/health.js`): conflicts only from a cause both share (on and off from different causes is the usual pattern), any change against one state, the same time written two ways, values, templates and toggles left out, a pulse in one automation, area targets, opposites of locks, covers and alarms; helpers nothing uses; couldn't load, no id, the same name; runs (the newest error only, skipped by the mode, busy within a minute) |
| `tests/cause.test.js` | Why? (0.26.0, `lib/cause.js`) on rows shaped as a real logbook writes them: a change back to a person through runs and changes, traces kept or not, a script's run up to what started it, its device, a time, an event, an action with no person, a run with a delay (its latest run at or before, not after), a run older than the logbook, a long chain stopping, sources |
| `tests/impact.test.js` | what a change reaches (0.27.0, `lib/impact.js`): everyone using it, by function (functions first), what goes with it left out, a device with its entities, what keeps a piece (automations, scripts, helpers, groups, Node-RED) and what only asks (a dashboard) |
| `tests/bundles.test.js` | bundles (0.28.0, `lib/bundles.js`): boxes wired exactly alike (four, or three linked to two boxes; the kind of arrow counts), the graph with each bundle as one box (one arrow standing for its members', bundle to bundle), the tray's grid (narrow along the flow, a few columns top to bottom), trays from where boxes are (one moved away leaves, none with another box inside); and the layout pieces for big functions: level squeezes reported, more room under a box, ports 10 px apart on a small box, a box wider than a row not hanging the layout |
| `tests/change.test.js` | one way to change things (0.36.11, `lib/change.js`, the Recorder's `on`): a config or a helper's settings built on what has changed since is refused (stale), a new config over an id in use is refused (taken), any place moved means nothing written, a write that fails stops the rest with what was written kept for Undo |
| `tests/identity.test.js` | who a saved thing is (0.37.1, `lib/identity.js`): the same, renamed (its old id taken by another or free), reused, missing, ambiguous, by name only; a scene's platform; `namesId` as a whole id, in a template, in the subscript form |
| `tests/labels.test.js` | the label manager (0.36.0, `lib/labels.js`): what has each label across every kind, labels alike by name, what refers to a label, the writes that merge, add or take one off |
| `tests/replace.test.js` | the replacement engine (0.20.0, `lib/replace.js`): whole ids only (in text, templates, comma lists, swaps at once), configs, layouts, checks, a device's entities matched to the new one's, ghost device references, suggestions |
| `tests/router.test.js` | the board's addresses (0.37.0, `lib/router.js`): Home, a function, a page and its sub-views; the reserved first segment (a function named as a page stays a function); every route written as a path reads back; what names nothing |
| `tests/home.test.js` | the Home page's rules (0.37.0, `lib/home.js`): one tag a card, the most pressing; 0.38.0: the six orders, an order of the person's own, groups by area, what is kept made sound, ten orders at most; which automations a version says were on (`snapOn`), and where a function's automations stand (`onState`: on, paused, saved, partly) |
| `tests/loose.test.js` | not in any function yet (0.37.0, `lib/loose.js`): which automations and scripts no function has, a function suggested only by wiring (each way, the strongest said, one device), never by a name; the helpers and scenes that go along |
| `tests/tpltrue.test.js` | templates not true in a while (0.37.0, `lib/tpltrue.js`): the week and the month, existing for the whole window, what has been watching (the integration, or the recorder for a week), the two dismissals, an automation's template triggers, last on from the recorder's rows |
| `tests/rules.test.js` | the five kinds of rules, exact limits, what can't be told, and the search for a way to break one (0.39.0, `lib/sandbox/rules.js`, `seek.js`); conflicts and their evidence (`lib/conflict.js`) |
| `tests/fnmap.test.js` | the map (0.39.0, `lib/fnmap.js`): what joins two functions, what feels a change, the arrows, and no arrow that turns back on itself |
| `tests/early.test.js` | trouble seen early (0.39.0, `lib/early.js`): each automation held to its own usual |
| `tests/fnlog.test.js` | edits and checks as entries of History, what followed one, what can be put back (0.39.0, `lib/fnlog.js`) |
| `tests/palette.test.js` | what fits what is typed, best first (0.39.0, `lib/palette.js`) |
| `tests/writer.test.js` | the write gateway (0.22.0, `class Writer`): what counts as a change, nothing sent while the integration is off, the hook before a write, the log, the setup-flow driver, create-and-find |
| `tests/diff/` (pytest) | that sealing Home Assistant off changes nothing: every scenario in `corpus.js` played on the bench and in Home Assistant's own test core, step by step, the calls and states compared (weekly: 1,000 random homes from `random.js`, `FB_DIFF_RANDOM`, `FB_DIFF_SEED`) |
| `tests/judge/` | the contest's judge (its README): what a comparison of an unsaved edit must answer, recorded on Home Assistant's core, asked of a build through its `driver.js`; load times against the base. Run by hand, in no layer: `main` has nothing to answer it yet |
| `tests/start.test.js` | what a scenario starts from (`lib/sandbox/start.js`): for how long things had been so, what wasn't kept, what a recorded call handed over, what was counting already; kept, played and compared alike |
| `tests/offered.test.js` | what the sandbox offers to be done is what Home Assistant starts on (0.39.0b16): of each kind of trigger the board reads from a config, something it offers starts the automation on the bench; when a time comes next, and which changes a state trigger answers |
| `tests/backend/` (pytest) | the Python side: setup, store, websocket commands, diagnostics, template `sources`, clearing 0.16.0's check Repairs, `test_missing.py` (the missing-reference Repairs); `test_mqtt_sources.py`: MQTT entities' topics and rules on the mocked broker; `test_zwave_values.py`: a Z-Wave node's values; `test_pastevents.py`: recorded events, on Home Assistant's own recorder; `test_heard.py`: MQTT messages, webhooks and sentences heard, and nothing answered; `test_fnlog.py`: what was changed, kept; `test_tplwatch.py` (0.37.0: what the template watch hears and keeps, its dismissals, counts only in diagnostics, stops when unloaded); `test_privacy.py`: canary data through the anonymiser and the log, no network modules, the manifest; `test_versions.py` (0.37.1: a save stopped at each file and read again by a fresh manager, a whole version every time; Save over; revisions); `test_upgrade.py` (0.37.1: the files 0.36 wrote, `fixtures/storage_0_36.json`, read and saved again); `test_remove.py` (0.37.1b4 and 0.37.2: deleting the integration with its data or keeping it, a save waiting for the lock or between its writes, a closed store writes nothing); `test_gateway.py` (0.38.0: the Python write gateway against Home Assistant's own config views and helper collections, on a home whose files are in a folder of its own) (sockets are blocked in all of it); **the engine** (0.38.0), on a home with files of its own (`fb_home.py`): `test_switching.py`, `test_engine.py`, `test_putback.py`, `test_kept.py`, `test_board_onoff.py`, `test_blueprint_versions.py`, `test_ws_engine.py`; **a pause** `test_pause.py`, and `test_pause_model.py`, random sequences of steps held to a model of a few lines (`FB_PAUSE_N`, `FB_PAUSE_SEED`; 5,000 of them weekly); **in Home Assistant** `test_entities.py`, `test_actions.py`, `test_blueprints.py` (each blueprint made and run by Home Assistant's own code); **held to the board's rules** by the tables in `tests/shared/` (`test_identity.py`, `test_prints.py`, `test_status.py`, `test_uses.py`); **the sandbox's process** (0.39.0b16) `test_bench.py` (started, sealed, ended with all it started, asked by a page) and `test_bench_things.py` (every kind of stand-in told every action Home Assistant has for its kind); `test_rc*.py`: each outside review's probes, kept as cases; `test_harness.py`: the tests' own set-up |
| `tests/board/smoke.test.js` | the board starts, imports and draws the garage, on the fake |
| `tests/board/a11y.test.js` | axe-core (WCAG 2.2 AA) on every view in dark and light mode, with a problem on the board; the keyboard (roving box focus, arrows, Space, Enter, Escape, dialog and drawer focus in and back); spoken names; less motion |
| `tests/board/layout.test.js` | large synthetic functions in both directions: no overlap, arrows 16 px apart, none through a box, every crossing hops, rows wrap |
| `tests/board/<feature>.test.js` | every case the fake can show, named by version, by what it is about: `builders`, `canvas` (layout, arrows, frames, bundles, sections), `compare`, `early`, `edit`, `fnlog` (edits in History), `functions` (made, deleted, renamed), `go` (going somewhere from a page or a panel, and back), `health`, `history` (History, Why?, traces), `home`, `import`, `labels`, `map`, `palette` (find or do anything, the panel's edge), `panel` (a box's panel, the list), `rules`, `problems`, `replace`, `sandbox`, `shell` (toolbar, pages, dialogs, start, connection), `snaps`, `studio`, `undo`, `versions` |
| `tests/board/snapshots.test.js` | every view's shadow DOM as text against `tests/board/snapshots/` (from 0.9.1): what the rebuild must keep; `FB_SNAP_UPDATE=1` records a change on purpose. Each begins with a hash of the styles: a style changed and they weren't recorded again, a static rule says so at once (0.39.0b10) |
| `tests/board/leak.test.js` | the board taken off and put back 50 times: nothing left subscribed, running or listening, every board let go |
| `tests/board/draw.test.js` | `morph()` in a real page: what innerHTML would make, elements kept by what they are (focus, scroll and listeners with them), form fields, SVG |
| `tests/board/hostile.test.js` | hostile names (0.36.11): every name the fake serves carries markup, and the board is toured view by view: no element made by a name, nothing escaped twice, no errors; the buttons that showed a name as markup; with `FB_MONKEY=<seeds>` (the weekly run) seeded walks over everything with a `data-act` |
| `tests/board/gallery.test.js` | every component in every state inside the board, axe in dark and light, the arrow keys; each dialog on the shared pattern held to the dialog checker (`tests/board/dialogcheck.js`) wide and at 412 px |
| `tests/core/versions`, `pause`, `delete`, `snapshots` `.test.js` | on Home Assistant's own core: versions made active, compared, parked and kept pieces; Pause, Resume, Partly on and their Undo; deleting an item or a function; snapshots put back |
| `tests/core/compare.test.js` | Compare among a pause, a rename and a delete, in a fixed order (0.39.0b4): it answers, asks Home Assistant to change nothing, leaves the home and Undo's steps as they were (`comparing.js`, shared with the sequences; the mutants are here, since none may need a random sequence) |
| `tests/core/sequences.test.js` | random sequences of what a person does, held to rules; and (0.39.0b4) with comparisons among the steps: each asks Home Assistant to change nothing, leaves the home and Undo's steps as they were, and every step is undone after as if nobody had compared |
| `tests/core/recorded.test.js` | the engine's answers the fake hands out are still the engine's |
| `tests/e2e/apitest.py` | backend over the real API (setup, websocket commands, store, non-admin, config flow) |
| `tests/e2e/isolation.test.js` | a test that changes Home Assistant and fails half way leaves nothing behind for the next |
| `tests/e2e/contract.test.js` | the fake answers as the real Home Assistant does (read commands, changes, the snapshot) |
| `tests/e2e/ui.test.js` | first run, import, migration, live sync, dashboard modes, non-admin |
| `tests/e2e/regress.test.js [FB_ONLY]` | the regress cases that need the real Home Assistant, named by version (`0.7.0 …`) |
| `tests/e2e/tools.test.js` | debugger, live checks, tests, arrow editor, Node-RED |
| `tests/e2e/sync.test.js` | two boards editing at once |
| `tests/e2e/sandbox.test.js` | the sandbox on the garage function, templates rendered by the real Home Assistant, an MQTT entity on the test home's broker, nothing sent that changes anything (nor published) |
| `tests/e2e/versions.test.js` | versions on the garage: save, compare in a tab, sandbox a version, restore (off/delete what was added since), replaced devices |
| `tests/e2e/entities.test.js` | the board in Home Assistant (0.38.0): the function a device with its entities, a version made active by its Version select and by an automation, paused and resumed |
| `tests/e2e/builder.test.js` | the notification builder: Home Assistant takes its script as made, run for real to the test phone (its push channel), a button pressed answers that run only, tried in the sandbox with nothing sent, edited by hand opens Home Assistant's editor |
| `tests/e2e/privacy.test.js` | a tour of everything: every request the board starts goes to this Home Assistant; no connection from the integration (`ha/netguard.log`); its data only in its own `.storage` files; nothing without an admin login; the Diagnostics dialog's forced choice and its files |
| `tests/e2e/size.test.js` | 1,000 automations: import and open times (slow; `--size`) |
| `tests/e2e/reference.test.js` | the reference home (0.39.0; `tests/reference/README.md`): a whole invented household on a Home Assistant of its own (17 functions, 269 automations, every kind of trigger, condition and action, planted faults), every function opened and tried, with what each took kept (`--ref`; weekly) |

- **One rule on both sides** (`tests/shared/*.json`): where the integration and the board each need the same answer (who a
  saved thing is, a fingerprint, whether two layouts are the same, how a function's automations stand, who uses what,
  which of two tellings of a thing are one: `pairs.json`),
  one table of cases is read by a Node test and a Python one. Change such a rule in both, with a case.
- **Checkers** used by the suites: `tests/e2e/routecheck.js` (arrow spacing, arrows through boxes) and
  `tests/e2e/hopcheck.js` (every crossing hops). They read `board._ortho`, the router's last output.
- **Look at the result**, not only the tests: `tests/e2e/layshot.js` screenshots a function's layout; `FB_SHOTS=1 sh
  tests/run.sh --only board-layout` saves the large ones; screenshots go to `tests/e2e/.state/shots/`.
- Add a test for each bug fixed and each behaviour added (which layer: "The loop for any change", above). Make sure a
  new check can fail (break the code on purpose once).
- `tools.test.js` 9.2 is timing-sensitive and fails now and then; CI's retry shows it as flaky. If it starts failing
  for real, quarantine it rather than letting the run go red for a reason everyone ignores.
- What a test made on the real Home Assistant is deleted after it, and a helper is put back to its start before that
  (`tests/e2e/ha-api.js`, `START`, 0.39.0b11): Home Assistant keeps the last state of what is gone, and gives it to what is made
  again under the same entity ID.
- One real-HA suite at a time: they share the Home Assistant. The board suites run in parallel, a fake each. The
  Python suites (backend, diff, tplha) run in `venv314` on Home Assistant's own `pytest-homeassistant` of the same
  version (published from 2026.12, 0.20.1; `sh tests/setup.sh backend`, or `python` for that alone). On the oldest
  supported version (`FB_HA=min`) it doesn't exist, so they're skipped there.
- The diff harness hands Home Assistant's timers to the test helper in the order a home would run them: by when
  they're due, then by when they were set (`_in_order` in `tests/diff/test_diff.py`). The helper's own order for two
  due at the same moment is arbitrary (issue #89).

## Debug hooks for tests

`board._ortho` (routes, owners, hops, `vert`), `board._sbx.eng` (the sandbox engine and its log), `window.__fbStyle`
(overrides `PROTO()` layout switches), `board._offMode` (the worker: 'auto', 'always', 'never'),
`board.constructor.trace(sink, board)` (calls between parts) and `board.constructor.partOf`, `window.__fbReconnect()`
(the connection coming back), `fake.unknown` (calls the fake didn't know).
