# Functions Board: notes for working on it

A Home Assistant custom integration that shows each "function" of a home (a label grouping automations, scripts,
helpers and devices) as a board of boxes and arrows, and as a list, with tools to tune it, see what happened, try it
in a sandbox, keep versions, and look after the whole home. Published through HACS. Read this before changing
anything.

**Where the project stands.** 0.37.0 is the GUI rebuild: pages and Home, a function as a list, one timeline (History),
the panel, big functions laid out off the page, Tune as sentences, and the registry. 0.37.1 is the hardening round
after it (outside audits and reviews: who a saved thing is, versions and Put back read strictly and checked after,
storage that loses nothing to a write that fails, every change in an undo step, one undo path) and 0.37.2 its
review's fixes. 0.38.0 is Home Assistant's side of it: one engine in the integration that versions, Put back and
deletes run on, each function a device with entities, actions and blueprints, no modes, and Home in the order the person
chooses. 0.38.1 is its fixes, most of them found by the new test system (the board on Home Assistant's own core, random
sequences), and 0.38.2 puts on and off right after Home Assistant starts. All are released, and the work is on `main`. The project is in maintenance now: fix what's found, keep up with
Home Assistant, and add a feature only when it brings real value and comes fully tested. Keep test rounds lean: the
checks a change needs, run once, not round after round.

## How to work here

**The loop for any change.** A branch, the change, then with it in the same pull request:

1. **A test**, in the lowest layer that can make it fail: a check in the Node suite of the library module changed, or
   a backend test of the engine's; what a person sees that needs only the board, in the file of its feature
   (`tests/board/<feature>.test.js`, its name starting with the version it ships in); what goes from the page into the
   integration and back (a pause, a version, put back, a delete), in `tests/core/<feature>.test.js`, on Home Assistant's
   own core; what only a running Home Assistant can show, in `tests/e2e/`.
2. **A mutant** for each check (`tests/mutants.json`): the break made by hand to see the check fail, written down. Run
   it: `node tests/mutants.js '<a pattern on the mutants' names>'`. A mutant passes only when the check it *names*
   fails, so a test must fail that check, not crash before it: read from the page with guards (`x && x.value`), and
   remember `until()` hands back the last falsy value at its time limit rather than throwing.
3. **The docs**: the feature's page in `docs/` (and a help link to it where it's opened), a CHANGELOG entry written
   for users under `## Unreleased`, and the note here.
4. **The map**: after changing which part of the board calls which, `node scripts/gen_registry.js` (see Parts and the
   registry).

**Running things.**

```sh
node --test tests/tune.test.js                 # one Node suite (static.test.js is the rules: run it often)
sh tests/run.sh --changed                      # what this change needs run (tests/affected.js; against origin/main)
node tests/mutants.js --changed=origin/main    # the breaks new, altered, or in the lines changed (40 at most)
FB_SUITE=edit FB_ONLY='0.37.0 Edit' npx playwright test -c tests/board.config.js --reporter=line
                                               # one board suite on the fake; FB_ONLY: only the tests whose names match
FB_SUITE=pause npx playwright test -c tests/core.config.js --reporter=line
                                               # one suite on Home Assistant's own core (all of them: about 3 minutes)
FB_SNAP_UPDATE=1 FB_SUITE=snapshots npx playwright test -c tests/board.config.js --reporter=line
                                               # record the snapshots again on purpose, then read the diff
node tests/mutants.js 'tune rework'            # the mutants whose names match
sh tests/run.sh                                # the whole quick layer (about 45 minutes on two cores)
```

**Things that bite.**

- The fake serves the frontend's files as they are on disk. **Don't edit frontend sources or the test file while a
  Playwright suite runs**, and **don't run the mutants and a Playwright suite at once** (a mutant rewrites a source
  file for its run). One mutants run goes at a time (`tests/.results/mutants/running`); one that is killed can leave its
  break behind: look at `git status`.
- **Any change to `lib/styles.js` changes every snapshot's first line.** Record them again and check that only the
  views meant to change did (`git diff --numstat tests/board/snapshots`).
- **The static test names what's missing**: a `T('key')` with no text or a text never used (keys are literal, never
  built at run time), a `data-act` with no handler, a handler nothing names, a local name hiding a kit import (`row`,
  `tag`, `btn`), a help link to a heading that isn't there, a mutant whose text is gone, a part using another's state
  or a method the other doesn't offer, a new Node suite missing from `tests/run.sh` (it is listed twice there) or from
  `validate.yml`'s `--only` patterns.
- **A probe written to look at something** goes in `tests/board/zz<name>.test.js` and is deleted before the commit.
- **`scripts/bump.js` writes today's UTC date**: set it to the local date if they differ. It folds `## Unreleased`
  into the version's entry; if that leaves two `### Changed` (or Added, Fixed) headings in one entry, merge them by
  hand.
- **The real-HA suites** need the test Home Assistant (`sh tests/setup.sh all`). Where that isn't set up, they run in
  CI only (all of Validate is about 14 minutes): write those tests so a wrong page fails the named check.
- **Look at the result.** For anything people see, take a picture of it at a phone's width and a wide one before
  calling it done. A phone is how the board is often used.

**When a check fails on GitHub** (the maintainer's rule). Read its log first (`gh api
repos/{owner}/{repo}/actions/jobs/<job id>/logs`; a jitter or random run prints its seed, so it can be played again
locally).

- **The cause is found**: fix it, push, and carry on. No need to stop or ask.
- **It would be a guess**: stop, say which check failed and what data is missing (the run's artifact, say), and wait. The
  maintainer downloads it from the website and hands it over.
- **Never run a failed check again to see if it passes.** A failure that goes away by itself is a cause nobody knows.
- Compare the two runs of a pull request: one is of the branch by itself, one of the branch merged into its base. Only
  the first failing often means the branch was cut from an old base.

**Cut a branch from the base as it is now**: `git fetch origin main:refs/remotes/origin/main`, then `git checkout -b
<name> origin/main`. A clone made for one branch fetches only that one, and a plain `git fetch origin main` leaves
`origin/main` where it was: a pull request once went up on 0.37.2's code, and failed on faults long fixed.

**Findings about two editors at once** (0.37.2: outside reviews keep finding races between this board and another
editor). Most homes have one admin, but the other editor is usually that same person in Home Assistant's own editor,
on a phone or in a second tab, so the board takes no lock (a lock would miss Home Assistant's editor and bring its own
failures). Fix such a race when its window is one a person can act in (between two Undos, a page left open), or when
it loses data silently with no snapshot to get it back from. A race inside one Undo or Redo (milliseconds to seconds)
is out of scope unless it loses data silently: say so in the triage and move on.

**Branches and releases** are under Conventions. In short: a branch and a pull request for every change; stacked pull
requests merge in order; merge when every check is green; bump the version only to release. While a rebuild or any
long piece of work is under way it lives on its own branch with pre-releases cut from it (`node scripts/bump.js
0.37.0b8`, push, wait for Validate on that commit, then Actions → Release → Run workflow on the branch, or `gh api -X
POST repos/{owner}/{repo}/actions/workflows/release.yml/dispatches -f ref=<branch>`), and `main` keeps the last full
release until the maintainer has tried the pre-release on a real home. **Never number a pre-release from one digit
into two on the same UTC day** (b9 then b10): GitHub lists a day's releases by version with the letters-and-digits
tail compared as text, so b10 comes below b9, and HACS takes the top of that list as the newest (0.37.0b10 was never
offered; the same code went out again as 0.37.0rc1). After a release, check that its tag is first in `gh api
repos/{owner}/{repo}/releases --jq '.[0].tag_name'`.
A release by hand from `main` (0.37.1) needs Validate passed on that commit and the commit to be `main`'s tip: a static
rule holds `release.yml` to it.

**A full release, step by step.** Its short notes in `docs/releases/X.Y.Z.md` (see Conventions); the weekly jobs run on
the code that will go out, one by one (`minimum`, `beta`, `strict`, `jitter`, `mutants`, `monkey`, `diff`, `pause`: `gh
api -X POST repos/{owner}/{repo}/actions/workflows/weekly.yml/dispatches -f ref=<branch> -f "inputs[only]=<job>"`);
`node scripts/bump.js X.Y.Z`, and the entry's doubled headings merged; the pull request green and merged into `main`;
then look at what was published: the tag first in the list, the latest release, its notes, and their links.

**When a decision is the maintainer's** (a word people will see, what a screen leaves out, anything hard to undo after
release) and they aren't there to ask: take the most reasonable reading, build it so it is cheap to change, and write
down what was chosen and why for them to review. Don't stop the work to wait, and don't decide silently.

## Where things are

- `custom_components/functions_board/`: the integration. By what the modules are for:
  - **set-up and what is kept**: `__init__.py` (panel, hashed static path `/functions_board_static_v/<digest>/`, served
    from a copy of `frontend/` in `.cache/functions_board/<digest>` (with a gzipped copy beside each module, 0.37.1b3,
    which Home Assistant's server sends a browser that takes it) so an update before the restart never mixes modules, plus
    unversioned `/functions_board_static/` fallback, optional lazy dashboard card loader, the board's store with its
    migration `_migrate_board`, and `BoardData`, which holds every service below), `config_flow.py` (its options: the
    dashboard card, and 0.37.1b4's `on_delete`: `keep`, the default, or `delete`, which `async_remove_entry` carries out
    with `storage.remove_all` and the cache copy of the page's files; once deleted, the commands that change the board's
    data answer `not_set_up`), `storage.py` (`Kept`: every store the integration keeps; a write that fails is
    `WriteFailed`; 0.37.2: `close()` and `remove_all`), `const.py`.
  - **the engine** (0.38.0; see Changing Home Assistant): `reader.py` (`Reader`, strict reads), `identity.py` (who a saved
    thing is now), `uses.py` (who uses what, who changes what), `prints.py` (fingerprints), `engine.py` (the put-back
    engine: `plan`, `apply`), `switching.py` (`Switch`: versions made active, parking), `putback.py` (`PutBack`: a
    snapshot put back), `pause.py` (`Pause`: the pause's facts and its one reconciler), `kept.py` (`KeptItems`: a copy of
    what is deleted), `unfinished.py` (an automation made again only in part says so in its own config), `gateway.py`
    (`Gateway`: the one place this side changes Home Assistant).
  - **in Home Assistant** (0.38.0): `entities.py` (`Hub`, `View`: how each function stands, for the entities and the
    board), its platforms `select.py`, `switch.py`, `button.py`, `sensor.py`, `binary_sensor.py`, `event.py` (thin),
    `changes.py` (what happened to a function, said), `services.py` with `services.yaml` (the actions).
  - **the board's commands** (admin only): `websocket.py` (the shared store, versions' list, snapshots' list),
    `ws_engine.py` (everything the engine does for the board).
  - **what is kept of a home**: `versions.py` (the versions' list in `.storage/functions_board.versions`, each function's
    snapshots in `.storage/functions_board.versions.<hash>`, read when asked for; validated against `VERSION_DOMAINS`),
    `snapshots.py` (`Snapshots`: snapshots of the whole home), `checks.py` (saved sandbox checks per function in
    `.storage/functions_board.checks`; they run only in the board, by the sandbox), `nodered.py` (the Node-RED flow
    summary kept for every board).
  - **what is worked out for the board**: `sources.py` (derived helper sources/rules, plus optional `include_templates`
    for Template Studio), `zwave.py` (a Z-Wave device's values, read from the node Z-Wave JS holds, including
    multi-endpoint child devices), `missing.py` (0.16.2: a Repair per function whose automations or scripts use an
    entity, device, area, floor or label that's gone, from Home Assistant's own `entities_in_automation`/`…_in_script`
    helpers, never a config read or a simulation; automations turned off and the board's dismissals are left out),
    `tplwatch.py` (0.37.0: `TemplateWatch`, when template binary sensors were last on and automations last started by a
    template trigger, kept by listening only; `functions_board/template_watch`), `soon.py` (`Soon`: a look a while after
    the last change, with a limit), `tplparse.py` (0.17.0: `functions_board/template_parse`, a template's tree from Home
    Assistant's own Jinja environment with every node's place `s: [start, end]` (Jinja's own parser, each `parse_*` step
    noting its tokens; `_fill` for nodes built inside one step) and `tags`; `functions_board/template_env`, its globals,
    filters and tests with `limited`), `diagnostics.py` (the diagnostics file and its executor-offloaded anonymiser; also
    `functions_board/diagnostics`).
  - `blueprints/automation/functions_board/`: the project's blueprints. After changing one, `scripts/gen_blueprints.py`
    writes `frontend/lib/blueprints.js`, which the Blueprints page shows.
- `custom_components/functions_board/frontend/`: native zero-build ES modules (no bundler, no runtime dependencies):
  - `functions-board.js`: the thin entrypoint. It mixes the UI parts onto `FunctionsBoard` (`ui/mix.js`: `mixParts`,
    and `traceParts`, the trace), registers `<functions-board>` or hands off to `card-loader.js` via
    `<functions-board-app>`, registers `window.customCards`. `card-loader.js` is the ~3 KB admin-gated lazy loader for
    `CONF_CARD`.
  - `board-core.js` (`class FunctionsBoard extends HTMLElement`, `part: core`) and `ui/*.js`, one module per part:
    `list`, `functions`, `manager`, `problems`, `tools`, `debug`, `arrows`, `sandbox`, `builders`, `explain`,
    `wizard`, `versions`, `nodered`, `diagnostics`, `replace`, `snaps`, `tune`, `health`, `cause`, `sections`,
    `labels`, `parked`, `blueprints`, `home`, `outline`, `timeline`, `inspector`.
  - `lib/`: pure functions and the services, loaded directly in Node via `tests/lib/board-lib.js` (which returns
    everything `lib/index.js` exports). By what they are for:
    - **the map**: `registry.js` (`PARTS`, `CORE`, `USES`, `LIBS`, `SERVICES`: what every part owns, offers and uses;
      nothing loads it in the browser) and `runtime.js` (`actionMap`).
    - **words and looks**: `i18n.js` (`VERSION`, `STR`, `T()`, `P()`, `setLang`, `docUrl`), `styles.js` (`STYLE`,
      `DEFS`), `kit.js` (the components: `btn`, `row`, `tag`, `seg`, `tabs`, `field`, `toggle`, `section`, `fold`,
      `dialog`, `dialogOpen`, `dialogFoot`, `page`, `helpBtn`, and the `` html`…` `` tag with `raw`), `constants.js`.
    - **services**, one module each, knowing nothing of the board's class: `clock.js` (`Clock`), `link.js` (`Link`),
      `store.js` (`Store`), `draw.js` (`morph`), `writer.js` (`Writer`, `isWrite`, `errText`: the write gateway),
      `recorder.js` (`Recorder`: undo made by the gateway), `change.js` (`applyChanges`, `changeMoved`: one way to
      change things), `boardsync.js` (`BoardSync`: the board's own data), `homesnap.js` (`HomeSnapshots`), `drag.js`
      (`dragPlace`), `drawer.js` (`Drawer`, `EditorWatch`), `offload.js` (`Offload`),
      `laywork.js` (layout and routes as jobs, `JobCache`) and `layworker.js` (the one worker).
    - **pages and navigation**: `router.js` (`parseRoute`, `routePath`), `home.js` (`homeTag`, `homeOrder`,
      `homeOff`, `offWords`, `snapOn`, `onState`), `loose.js` (`looseItems`), `outline.js` (a function
      as rows), `timeline.js` (one model for every list of what happened), `inspector.js` (the panel's rules).
    - **reading a home**: `identity.js` (0.37.1: `identify`, `liveId`, `sameIdentity`, `namesId`: who a saved thing is
      now; see Changing Home Assistant), `wiring.js` (`analyze`, `findProblems`, `findQuietAutomations`, `markProblems`,
      `layered`, `findFunctions`, `nrGroups`), `uses.js` (`buildUses`), `health.js`, `states.js` and `attrs.js`
      (generated from Home Assistant), `cause.js` (`causeChain`), `impact.js` (`impactOf`), `labels.js`, `tpltrue.js`,
      `replace.js`.
    - **the canvas**: `geometry.js` (`arrowGeo`, `orthoAll`, `focusSet`, `setCurved`, `setStyle`), `frames.js`,
      `bundles.js`, `connectors.js`, `sections.js`, `clean.js` (`cleanLayout`).
    - **the tools**: `sandbox.js` (`class Sandbox`, `sbxEffect`, `sbxRewrite`, `SBX_PRELUDE`, `SBX_ETRIG`,
      `cleanCheck`, `runCheck`), `tune.js`, `steps.js` and `setting.js` (Edit: values in place, a step in Home
      Assistant's own editor), `builders.js` (`notifyScript`, the recipes), `ver_diff.js` (`diffConfigs`,
      `diffSnapshots`, `trigSummary`, `condSummary`, `actSummary`: a step in words), `snapshot_yaml.js`
      (`snapshotYaml`, `homeYaml`), and `tpl/` (Template Studio: `catalog.js` generated by
      `scripts/gen_template_catalog.py`, `words.js`, `explain.js`, `probe.js`, `lint.js`, `fields.js`, `blocks.js`,
      `helper.js`), and `blueprints.js` (generated).
- `tests/home/`: what the test Home Assistant talks to (its README): an MQTT broker with discovered and YAML MQTT
  entities, Z-Wave JS on a five-node mock controller, Node-RED with the Home Assistant nodes, a phone in the mobile
  app. `tests/start-ha.sh` starts it first (state and logs in `ha/home/`), `tests/e2e/hasetup.js` sets each up through
  its config flow; `tests/home/home.js` has the helpers (Node-RED flows, Z-Wave reports, the MQTT message log). The
  base config has no automations using them, so the garage and the import's groups are unchanged: a test adds what it
  needs.
- `tests/board/yamlhome.js` (0.28.0): a function written as Home Assistant YAML (the Diagnostics dialog's "YAML of a
  function", read into JSON) loaded into the fake under a label of its own, with a state for everything it names; for
  layout work on shapes like a real home's. Its fixtures are invented; a real home's YAML stays out of the repo.
- `tests/`: everything below (`tests/README.md` explains the design). `scripts/`: `bump.js` (version),
  `gen_registry.js` (the registry's log; `--check`, `--prune`), `gen_sandbox_triggers.py` (see Sandbox),
  `gen_entity_states.py` and `gen_entity_attrs.py` (Home health's facts about Home Assistant; `--check` weekly),
  `gen_template_catalog.py`, `gen_blueprints.py`, `compare-builds.js` (every function built with the installed board
  and a new one, side by side), `demo_requirements.py` (what `setup.sh` installs before Home Assistant first starts).
- `README.md` is the short version (what it does, install, a quick tour, what it changes, questions, feedback). The
  documentation is `docs/` (0.33.0): `docs/README.md` is its index; a page per part of the board (`getting-started`,
  `concepts`, `home`, `board`, `big-functions`, `building`, `edit`, `debugging`, `sandbox`, `testing`, `problems`,
  `home-health`, `labels`, `replace`, `where-used`, `versions`, `snapshots`, `template-studio`, `import`, `node-red`,
  `home-assistant` (the entities and actions), `blueprints`, `accessibility`, `translating`, `troubleshooting`,
  `what-it-changes` with privacy); `docs/guide.md` is the one-page overview, each feature linking to its page;
  `docs/releases/` holds each full release's short notes. **Every release updates the docs**: a new feature or a
  changed behaviour goes on its page in the same PR (the README only when it changes what the board is for), with a
  help link to it where it's opened.
- **Help links** (0.33.0): `helpBtn(where, what)` (`lib/kit.js`) is the ? beside a drawer's ✕, and a dialog made with
  `dialog()`/`dialogOpen()` takes `help: 'page#anchor'`; both open `docUrl(where)` (`lib/i18n.js`: the project page's
  `docs/<page>.md` at the tag of the version installed, a plain link in a new tab). About lists the main pages, the
  first-run screen links Getting started. `tests/static.test.js` holds every `helpBtn`, `help:` and `docUrl` to a page
  of `docs/` and a heading on it (GitHub's slug), so renaming a heading means updating its links.
- `docs/images/`: the README's screenshots, and `sandbox.gif` (its first picture: the sandbox's run, step by step),
  taken by `tests/e2e/screens.js` on a fresh test Home Assistant in CI (weekly, or by hand: Actions → Weekly →
  pictures). When they change, the job pushes the new ones to the branch `readme-pictures` to take by pull request;
  don't commit pictures taken locally (fonts differ by machine).

## Testing

Set up once: `sh tests/setup.sh all` (Home Assistant's newest release in `venv314`, or `FB_HA=min` for the oldest the
board supports, configs in `ha/config` and `ha-demo/config`, Playwright, the backend venv). Then:

```sh
sh tests/run.sh                  # rules, library, Python units, the board on the fake and on the core (~45 min)
sh tests/run.sh --ha             # plus the API test and every real-HA suite, on a fresh test Home Assistant
sh tests/run.sh --ha --keep --only e2e-ui   # the one running as it is; only the suites matching a pattern
FB_ONLY='Labels' sh tests/run.sh --only 'board-(labels|home)'   # by feature; only the cases whose names match
```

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
runs every board suite so). A call the board reports as failed is an error in a board test unless the test expects it
(`page.allowFail`, as in the real-HA suites); `window.__fbReconnect()` is the connection coming back.
`fake.faults` (0.37.1) makes calls go wrong: `[{ on(kind, m), how, times }]` with `how` one of `refuse` (Home
Assistant says no), `lost` (done, and no answer comes), `dropped` (never arrives) and `ignored` (answered as done, not
done); `fake.faulted` lists what was hit. `fake.gates = { '<type>': promise }` holds the answer to one kind of call, as
a slow Home Assistant would. A change path's tests run it under these (the fault table).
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

The real-HA suites run on Playwright Test (`tests/playwright.config.js`, one suite at a time, one worker), with
`tests/e2e/fixtures.js`: each test starts from a snapshot of what tests may change in Home Assistant (UI automations,
scripts, helpers and scenes, helpers set up through Settings (template helpers), areas, entity and device registry
fields, the board's data) and is put back to it afterwards, even when it fails (`snapshot()` and `restore()` in
`tests/e2e/ha-api.js`; proven by `isolation.test.js`), so no test may count on what an earlier one left. A failed test
keeps the traces of its browser contexts: `npx playwright show-report tests/.results/html-<suite>` (`htmlb-<suite>`
for the board layer).

Every runner writes JUnit into `tests/.results/` (and its screen output to `<suite>.log` there), and the run's result
comes from those reports (`tests/lib/report.js`): a failure, a missing or empty report, or a non-zero exit fails it.
`tests/selftest/` plants a failure in each runner and checks the report catches it. Node tests use `node:test` through
`check()` in `tests/lib/check.js`; the library comes from `tests/lib/board-lib.js`, which returns everything the
library section defines.

| Suite | What it covers |
|---|---|
| `tests/static.test.js` | rules on the board's source: every `T('key')` has English text and every text is used (keys must be literal, not built at runtime); runtime CSS classes only in scoped rules; no ingress sessions or cookies; styles on the design scale (nothing written by hand outside the tokens and the board's drawing); the board's structure (every method in a part, a part's state its own, the registry: a part uses only what another offers and the log of uses is what the code does); the privacy rules; help links to real headings; every suite run in CI; every mutant's text still there |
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
| `tests/homesnap.test.js` | when a snapshot of the whole home is asked for (0.22.0, `class HomeSnapshots`; the integration takes it since 0.38.0): the hook before the first write (shared, refused without a snapshot), the one from opening standing for it, a batch's, one still kept, by name |
| `tests/recorder.test.js` | undo made by the gateway (0.22.0, `class Recorder`): undo and redo of configs, registry fields, labels made, helpers, automations turned off (each back as it was), a new setup-flow helper, notes and wrapped steps, the check that nothing changed elsewhere since, `step()`; 0.37.1 to 0.37.2: automations switched recorded by what each did, a lost answer read back, targets (`made`, `entity`), `refile`, a label or category deleted with what has it (holders by registry id, each read again before it goes back on, what the set put back never "something new"), ids followed, `setValue` against what was asked, `carryOn`, a delete with no answer read back (the first time and on Redo) |
| `tests/boardsync.test.js` | the board's own data (0.22.0, `class BoardSync`): load (shared or the person's own, revisions, moving older data on), only what changed written, another board's newer layout winning, after a failure everything written again, another board's saves taken in without losing this one's; 0.38.0: the order for Home under a key of its own, each change made on what is stored now |
| `tests/drag.test.js` | dragging to another place in a list (0.38.0, `lib/drag.js`): where a drop lands down a list and across a grid (`dropAt`), a list with one thing moved (`movedTo`) |
| `tests/frames.test.js` | frames and Arrange (0.23.1, `lib/frames.js`): which frame a box is in (its centre; the smaller of two), laying a frame's boxes out inside it (it grows, never shrinks), keeping the rest clear of the frames |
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
| `tests/writer.test.js` | the write gateway (0.22.0, `class Writer`): what counts as a change, nothing sent while the integration is off, the hook before a write, the log, the setup-flow driver, create-and-find |
| `tests/diff/` (pytest) | the sandbox against Home Assistant's own core: every scenario in `corpus.js` run in both, step by step, the calls and states compared (weekly: 1,000 random homes from `random.js`, `FB_DIFF_RANDOM`, `FB_DIFF_SEED`) |
| `tests/backend/` (pytest) | the Python side: setup, store, websocket commands, diagnostics, template `sources`, clearing 0.16.0's check Repairs, `test_missing.py` (the missing-reference Repairs); `test_mqtt_sources.py`: MQTT entities' topics and rules on the mocked broker; `test_zwave_values.py`: a Z-Wave node's values; `test_tplwatch.py` (0.37.0: what the template watch hears and keeps, its dismissals, counts only in diagnostics, stops when unloaded); `test_privacy.py`: canary data through the anonymiser and the log, no network modules, the manifest; `test_versions.py` (0.37.1: a save stopped at each file and read again by a fresh manager, a whole version every time; Save over; revisions); `test_upgrade.py` (0.37.1: the files 0.36 wrote, `fixtures/storage_0_36.json`, read and saved again); `test_remove.py` (0.37.1b4 and 0.37.2: deleting the integration with its data or keeping it, a save waiting for the lock or between its writes, a closed store writes nothing); `test_gateway.py` (0.38.0: the Python write gateway against Home Assistant's own config views and helper collections, on a home whose files are in a folder of its own) (sockets are blocked in all of it); **the engine** (0.38.0), on a home with files of its own (`fb_home.py`): `test_switching.py`, `test_engine.py`, `test_putback.py`, `test_kept.py`, `test_board_onoff.py`, `test_blueprint_versions.py`, `test_ws_engine.py`; **a pause** `test_pause.py`, and `test_pause_model.py`, random sequences of steps held to a model of a few lines (`FB_PAUSE_N`, `FB_PAUSE_SEED`; 5,000 of them weekly); **in Home Assistant** `test_entities.py`, `test_actions.py`, `test_blueprints.py` (each blueprint made and run by Home Assistant's own code); **held to the board's rules** by the tables in `tests/shared/` (`test_identity.py`, `test_prints.py`, `test_status.py`, `test_uses.py`); `test_rc*.py`: each outside review's probes, kept as cases; `test_harness.py`: the tests' own set-up |
| `tests/board/smoke.test.js` | the board starts, imports and draws the garage, on the fake |
| `tests/board/a11y.test.js` | axe-core (WCAG 2.2 AA) on every view in dark and light mode, with a problem on the board; the keyboard (roving box focus, arrows, Space, Enter, Escape, dialog and drawer focus in and back); spoken names; less motion |
| `tests/board/layout.test.js` | large synthetic functions in both directions: no overlap, arrows 16 px apart, none through a box, every crossing hops, rows wrap |
| `tests/board/<feature>.test.js` | every case the fake can show, named by version, by what it is about: `builders`, `canvas` (layout, arrows, frames, bundles, sections), `edit`, `functions` (made, deleted, renamed), `health`, `history` (History, Why?, traces), `home`, `import`, `labels`, `panel` (a box's panel, the list), `problems`, `replace`, `sandbox`, `shell` (toolbar, pages, dialogs, start, connection), `snaps`, `studio`, `undo`, `versions` |
| `tests/board/snapshots.test.js` | every view's shadow DOM as text against `tests/board/snapshots/` (from 0.9.1): what the rebuild must keep; `FB_SNAP_UPDATE=1` records a change on purpose |
| `tests/board/leak.test.js` | the board taken off and put back 50 times: nothing left subscribed, running or listening, every board let go |
| `tests/board/draw.test.js` | `morph()` in a real page: what innerHTML would make, elements kept by what they are (focus, scroll and listeners with them), form fields, SVG |
| `tests/board/hostile.test.js` | hostile names (0.36.11): every name the fake serves carries markup, and the board is toured view by view: no element made by a name, nothing escaped twice, no errors; the buttons that showed a name as markup; with `FB_MONKEY=<seeds>` (the weekly run) seeded walks over everything with a `data-act` |
| `tests/board/gallery.test.js` | every component in every state inside the board, axe in dark and light, the arrow keys; each dialog on the shared pattern held to the dialog checker (`tests/board/dialogcheck.js`) wide and at 412 px |
| `tests/core/versions`, `pause`, `delete`, `snapshots` `.test.js` | on Home Assistant's own core: versions made active, compared, parked and kept pieces; Pause, Resume, Partly on and their Undo; deleting an item or a function; snapshots put back |
| `tests/core/sequences.test.js` | random sequences of what a person does, held to rules |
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

- **One rule on both sides** (`tests/shared/*.json`): where the integration and the board each need the same answer (who a
  saved thing is, a fingerprint, whether two layouts are the same, how a function's automations stand, who uses what),
  one table of cases is read by a Node test and a Python one. Change such a rule in both, with a case.
- **Checkers** used by the suites: `tests/e2e/routecheck.js` (arrow spacing, arrows through boxes) and
  `tests/e2e/hopcheck.js` (every crossing hops). They read `board._ortho`, the router's last output.
- **Look at the result**, not only the tests: `tests/e2e/layshot.js` screenshots a function's layout; `FB_SHOTS=1 sh
  tests/run.sh --only board-layout` saves the large ones; screenshots go to `tests/e2e/.state/shots/`.
- Add a test for each bug fixed and each behaviour added (which layer: "The loop for any change", above). Make sure a
  new check can fail (break the code on purpose once).
- `tools.test.js` 9.2 is timing-sensitive and fails now and then; CI's retry shows it as flaky. If it starts failing
  for real, quarantine it rather than letting the run go red for a reason everyone ignores.
- One real-HA suite at a time: they share the Home Assistant. The board suites run in parallel, a fake each. The
  Python suites (backend, diff, tplha) run in `venv314` on Home Assistant's own `pytest-homeassistant` of the same
  version (published from 2026.12, 0.20.1; `sh tests/setup.sh backend`, or `python` for that alone). On the oldest
  supported version (`FB_HA=min`) it doesn't exist, so they're skipped there.
- The diff harness hands Home Assistant's timers to the test helper in the order a home would run them: by when
  they're due, then by when they were set (`_in_order` in `tests/diff/test_diff.py`). The helper's own order for two
  due at the same moment is arbitrary (issue #89).

## Design language

Read `docs/design.md` before touching anything people see. In short: the board looks like part of Home Assistant;
sizes, spaces, corners, shadows and colors come from the scale on `:host` in `lib/styles.js` (`--fb-t-*`, `--fb-s*`,
`--fb-r*`, `--fb-h-*`, `--fb-e*`), and `tests/static.test.js` fails a value written by hand anywhere but a token's
definition and the board's drawing (boxes, arrows, ports, hops, the minimap); one dialog, button, segmented control,
tabs, field, row and tag pattern (`lib/kit.js`; a dialog moved onto it joins the gallery suite's list); Home
Assistant's own picker for every entity, device, area or label; American English; the toolbar keeps its words.

On a phone (0.37.0): the header wraps so Board | List and Undo/Redo stay in sight (`.barx`); a row's buttons wrap
under its words rather than squeeze them (`.fbrow`, `.fbra`); whatever stays put while a list scrolls under it has a
shadow edge (`--fb-pin-down`, `--fb-pin-up`: the drawer's head, tabs and foot, the list's head, the column's top and
foot); a box's panel and the function's own are a sheet.

## Conventions

- **Words.** All UI text is in the `T()` table, in plain American English. Keys are written out literally in calls
  (the static test checks). Plurals go through `P(key, n)` with `{ one, other }`.
- **Nothing personal in the repo**, and that includes pull request titles and descriptions, commit messages, comments
  on GitHub and release notes: no real names (the maintainer's included: write "a real home", not who), no entity,
  version or function names from a real home, addresses, IPs or screenshots of one. Before opening or editing a PR,
  read its text for that; `git log` and the diff too before pushing. Fixtures, screenshots and the demo use the test
  and demo configs only (`tests/e2e/config`, `tests/e2e/demo`).
- **What the board may do to Home Assistant** is listed in the README ("What it changes") and in the About dialog.
  Writes happen only through Home Assistant's own APIs, after the person confirms (one rule since 0.38.0rc25: there
  are no modes). Never create
  Supervisor ingress sessions or write their cookies (the HACS review rejected that; a static test guards it). The
  sandbox only reads.
- **Accessibility** (`a11y.test.js`, axe-core is a pinned devDependency): text in a status colour uses its `-ink`
  variable (`--fb-red-ink`, `--fb-amber-ink`, `--fb-blue-ink`, `--fb-primary-ink`: darker in light mode); white text
  sits on a fill darkened with `color-mix(… 70%, #000)`; don't fade text with `opacity` (fade borders, icons and
  backgrounds instead). Words only for screen readers go in a `.srt` span. Motion goes through `lessMotion()` or the
  `prefers-reduced-motion` rule.
- **Privacy rules** the tests hold (README "Privacy"): the board reaches nothing but this Home Assistant (one `fetch`,
  Node-RED's, guarded by `SAME_ORIGIN`; no other network APIs or outside assets; one worker, the board's own module
  `lib/layworker.js`, written exactly one way and held with everything it loads to no network API, storage or channel:
  static rules A1 and A1b; the project page only as a plain link); every websocket message type is on the list in
  `tests/static.test.js` (add a new one there on purpose); the Python imports no network module. Diagnostics are
  anonymised or not as the person chooses, every time; Home Assistant's own download is always anonymised. A new field
  that holds someone's words should be under a key in `FREE_TEXT_KEYS` or `NAME_KEYS` in `diagnostics.py`, and get a
  marker in `test_privacy.py`.
- **netguard** (`tests/netguard/sitecustomize.py`, test-only): `start-ha.sh` starts Home Assistant with it on
  `PYTHONPATH`; it logs every outgoing connection and lookup, with the stack and whoever submitted the worker job, to
  `ha/netguard.log`. It changes nothing and never ships.
- **Versions**: `node scripts/bump.js X.Y.Z` updates the manifest, the board's `VERSION` and the CHANGELOG heading (it
  writes today's UTC date; fix it to the local date if they differ). Each release gets a CHANGELOG entry written for
  users. Changes not yet given a version go under `## Unreleased` at the top of the CHANGELOG; `bump.js` turns that
  into the version's entry, and a pre-release's entry into the next pre-release's or the release's (one entry for
  0.37.0b1, 0.37.0b2 and 0.37.0, with what was written under `## Unreleased` since at its top).
- **Releases are automatic** (`.github/workflows/release.yml`): when a push to `main` passes Validate and the
  manifest's version has no tag yet, it tags `vX.Y.Z` and publishes the GitHub release HACS installs from, with that
  version's CHANGELOG section as the notes. So bump the version only when you mean to release, and in a stack of PRs
  bump only in the last one (the others write under `## Unreleased`). It releases only the tip of `main`, so quick
  merges in a row release once. **A full release has short notes of its own** (0.38.0), `docs/releases/X.Y.Z.md`: what
  Home Assistant shows when it offers the update. A summary of what's new, the fixes worth a line, and last the link
  to the whole CHANGELOG at that tag; whole addresses only, one line to a paragraph (GitHub keeps line breaks), under
  4,000 characters (a static rule). `release.yml` refuses a full release without it. A pre-release's notes are its
  CHANGELOG section. **A pre-release** (a version ending `a1`, `b1`, `rc1`: `node scripts/bump.js 0.37.0b1`) is
  published by hand from the branch it is on (Actions → Release → Run workflow → that branch), marked as a pre-release
  and never as latest, and only once Validate has passed on that commit. HACS offers it only to a home whose
  Pre-release switch for the integration is on. A branch can publish nothing else. Work on branches with PRs; stacked
  PRs merge in order.
- CI (`.github/workflows/validate.yml`) runs the layers as parallel jobs (`tests/README.md`, "In CI"): the HACS
  action, hassfest, the quick tests (Board script), the backend tests, the board on the fake, the board on the core, and
  the real-HA suites split over two jobs (a new suite goes into one of their `--only` patterns; a static rule checks).
  **Everything runs on `main`**, by hand, and on a branch whose manifest has a version of its own (a pre-release's);
  **a pull request and a branch's push run the layers the change touches** (0.38.1, `tests/affected.js`: a short table,
  a file it doesn't know is everything; Board script's summary says what and why, and the others wait for it). A pull
  request also runs the mutants of its change. A new kind of file gets its line in that table, or runs everything.
  A job asks for its suites by whole names (`^(…)$`): "home" is the library's suite, `board-home` the board's.
  `.github/workflows/weekly.yml` runs weekly: against Home Assistant's newest release, betas included (`FB_HA=beta sh
  tests/setup.sh` does the same locally; it also checks the sandbox has every per-entity trigger it has,
  `gen_sandbox_triggers.py --check`, and integrations it can't import keep their entries; issues labelled `ha-beta`),
  every mutant (`node tests/mutants.js --ha`), the board and core suites under jitter with 200 random sequences, and everything with `FB_STRICT=1` (no
  flaky test, no check quarantined for more than 30 days). Each weekly job opens its issue under a label of its own
  (`ha-beta`, `ha-minimum`, `mutants`, `flaky`, `jitter`, `sandbox-diff`, `docs`), and the mutants run in eight parts
  (`node tests/mutants.js --shard=i/8`).
- **Mutants** (`tests/mutants.json`, `node tests/mutants.js [--ha] [--changed=<base>] [pattern]`): each entry breaks the code in one
  exact place and names the check that must catch it. When you fix a bug or add a check, add a mutant for it (the
  break you made by hand to see the check fail, written down). When code a mutant breaks changes, the mutant goes
  stale and fails: update its text. **The check it names must catch it every time** (0.38.2): never a random sequence (a static
  rule; a new kind of step changes what every seed does), a state that may happen to change, or a look that may come first. See
  the check pass on the good code before believing that it caught anything.
- **Flaky and quarantined** (`tests/lib/checks.js`, `tests/quarantine.json`): CI runs a failed browser test once more;
  one that passes then is flaky, passes, and is listed in the run's summary. A check that can't be fixed at once can
  be quarantined (suite, check, why, since): it still runs and shows, but doesn't fail the run. Fix it within 30 days;
  the weekly strict run fails after that.
- **Issues** use the forms in `.github/ISSUE_TEMPLATE` (they ask for versions and an anonymised diagnostics file).
- **Decided words** (0.37.0): the lenses are Now, History, Sandbox, Versions; a function is shown as Board or List; a
  box's tabs are Overview, Edit (the code's `tune`), History, Uses; the function's are Edit, Problems, Checks; Tune's
  layout screen is Arrange; the import is Sort into functions.

## The board's skeleton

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
  and `LIBS` are what the code does; the library has no import cycle but those in `CYCLES`; a UI part imports
  `../lib/index.js` and nothing else; the services (`SERVICES`) are made in core's `_init` (a Recorder in `_rec`) and
  nowhere else; no method is reached by a computed name; nothing loads the registry in the browser. So: a new method
  goes in the block of its part; new state of a part goes in its `owns` and is made in its plug's `state`; a new use
  of another part's method is that method added to the other's `offers` (think: is it meant for others?) and the
  generator run.
  **Plugs** (0.37.0): each part's file has a `plug()` (not a method of the board: `ui/mix.js` collects them as
  `FunctionsBoard.plugs`) returning `{ state, actions, change, input, leave, pages }`: `state()` makes the part's own
  state when the board starts; `actions` is its action table; `change(t)`/`input(t)` hear a field (true: it was mine);
  `leave: { <mode>: (st, next) => … }` is what it ends when the drawer leaves one of its modes; `pages: { <name>: {
  draw, title, left } }` are its pages. Core's `_plugs()` asks them (`_pageOf(name)` finds a page) and names no part:
  `_init`, `_actionTables()` (core's own `canvas`, `drawer` and `dialogs`, then each plug's `actions` under its part's
  name), `_onChange`/`_onInput`, the drawer's modes and `_pageDraw`/`_pageTitle`/`_pageLeft`.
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
- **Pages and Home** (0.37.0, the GUI rebuild's first phase; `lib/router.js`, `lib/home.js`, `ui/home.js`, part
  `home`): addresses under the panel's prefix are `''` (Home), `/<label>` (a function, as ever) and
  `/-/<page>[/<part>…]` (a page; `-` is reserved, since Home Assistant's slugifier can't make a label id of it).
  `parseRoute`/`routePath` are pure; core's `_followRoute`, `_pushRoute` (a function) and `_pagePush` (a page) do the
  navigating. `this._page` (core's: `{ page, parts }` or null) is the page showing; `_showPage(pg, { fromRoute,
  replace })` draws it into `.page`, an overlay inside `.stage`, with `.vp` and `.drawer` made `inert` (the canvas
  keeps its size and state underneath); `_leavePage()` (from `_open`) takes it off;
  `_pageDraw(name)`/`_pageTitle(name)` are the tables a new page joins. The panel opened at its own address shows Home
  and reads no function until one is opened; with no functions there is no Home (the welcome). Home's cards:
  `_homeCard`, one tag (`homeTag`: problem, check, paused) and the order (`homeOrder`, the person's choice since
  0.38.0: see Home's order). The left column (`ui/list.js`) is navigation: `.lnav` (Home, Sort into functions and the
  tools), the functions, `.lfoot` (Help). A card says **Paused** only while the function has a hold (`_pauseOf`, the
  integration's word); automations off for any other reason are a gray count (`homeOff`, `offWords`: "3 of 10
  automations off", tag `off`, which moves no card), said beside the function's name on its board too (core's
  `_offState`, `_offChip`, `_renderOff` from `_renderPause`; `off-list` lists which, `off-pick` goes to one; not in a
  version tab). Home shows every function's card at every width. The fake's panel route follows the address
  (`routeNow`, on `location-changed` and `popstate`), as Home Assistant's panel resolver hands it on. **Home health as
  a page** (step 3): `/-/health[/<section>]`; `page()` in the kit is a page's frame (lead, help, body; the tool keeps
  its class, `.hhdlg`); `_pageLeft(name)` is what a page stops when it's left (`_closeModal` no longer ends Home
  health's look), `_pageToBoard()` goes from a page to the function's board under it. `_hhPage` starts the look when
  the page shows and keeps it while it does; `_hhDraw` draws every section and shows one (`HEALTH_TABS`,
  `healthCounts(res)` in `lib/health.js`; `hh-tab` and the phone's `.hhsel` replace the address); `_hhOpen` while it
  shows looks again. Home's card reads `_hhSummary()` (`_hhSum`: the page's own look, or `_hhPrime`'s light one,
  `_hhLoad(r, { light })`: no template traps, no attributes) and `_hhRunLine()`; `healthRun.fns` keeps how each
  function's checks did (`_hhRunOf`), for its card's `check` tag. **Labels, Snapshots and Replace as pages** (step 4):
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
  (`_twClosed`). `_pageDone(label)` in core is where a page's finished work lands: the function it was for, else the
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
- **Dragging** (0.38.0, `lib/drag.js`): `dragPlace(e, grip, { host, all, drop, across, near, pane, frame })` is the one
  way to drag a thing to another place in its list (Edit's pins and steps, Home's functions): marks with `.tdropb` and
  `.tdropa`, scrolls `pane` near its edges, swallows the click after a drag. Everything a drag does has a way without one.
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
  at once, `_lightSteps(…, { atOnce: true })`) and `dbg-why` (`_openCause(key, { at, back })`; Why?'s `cause-back` is
  `_causeBack`). The sandbox's log is the timeline's rows too (`_sbxRow`) and its flow bar has the same step bar
  (`_flowStep`). **Test buttons** (`_toolRun`): under the Sandbox lens they act on the sandbox at once; anywhere else
  `_confirmTest` asks every time, `test-sbx` (`_testTry`: opens the sandbox without its intro and runs it there) or
  `test-confirm` (for real). The Test dialog's foot is `_testFoot` (`test-run-sbx` and `test-run`). A
  test that needs a toolbar lens clicks `.tools [data-act="lens"][data-v="history"]`.
- **The panel** (0.37.0, the rebuild's fourth phase; `lib/inspector.js`, `ui/inspector.js`, part `inspector`, owns
  `_insp`, `_chkMore`): nothing floats over the board. The rules are pure (`inspKind`, `inspTabs`, `inspTab`,
  `inspRemember`, `inspHolds`, `inspActions`). Underneath it is still the drawer (one mode at a time). **A box's
  panel** is the drawer in `overview` (`_openOverview`, `_ovDraw`: what the box is and does in words, the first four
  triggers, checks and steps), `tune` with a `key`, `impact` (Uses), or `debug` narrowed to one piece (`_inspBox()`);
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

## Changing Home Assistant

- **Services and the write gateway** (0.22.0): the board's work is done by standalone modules in `lib/`, one per
  service (clock, link, store, drawing, the write gateway), each knowing nothing of the board's class, each with its
  own Node test against a pretend Home Assistant and mutants that break it. **Every change to Home Assistant goes
  through `class Writer` (`lib/writer.js`, `this._w`)**: `saveConfig`, `deleteConfig`, `helper(dom, op, data)`,
  `registry(reg, op, data)`, `service`, `fireEvent`, `setState`, the setup-flow driver (`flowOpen`, `flowClose`,
  `flowRead`, `flowWrite`, `flowCreate`, `deleteEntry`) and `find` (the registry entry a write made, once it's there).
  It refuses while the integration is off or gone (`off()`, `not_set_up`; 0.38.0rc25, no levels), runs
  `before(what)` (the snapshot, from 0.22.0's PR 2), marks the store stale and keeps `log`. The board's own `_ws` and
  `_api` refuse a change at run time (`_readOnly`, `isWrite`) and there is no `_svc`; static rules: no change written
  outside the gateway, the link called only by `_ws`, `_api` and the gateway, and the Python side changes Home
  Assistant only through Repairs from `missing.py`, storage under its own name and (0.38.0) its own write gateway
  (the next entry). A new kind of write is a method on `Writer`, a test in `writer.test.js` and a
  mutant. The board's own data (functions, layouts, saved checks, the per-person view) is read and written only
  through `class BoardSync` (`lib/boardsync.js`, `this._sync`):
  `load()` (the store mode, revisions, separate checks, moving older data on), `markSaved`, `write(d)` (only what
  changed, each layout with its revision; another board's newer layout wins and is handed back for the board to
  redraw), `takeRemote(d)` and `takeRemoteChecks(d, label)` (another board's saves, keeping a change of this one not
  yet written). The board keeps `_save()`'s timing and `_onShared`'s redraws; a static rule holds the data messages to
  BoardSync. The integration's own files are all made through `storage.py`'s `Kept` (`read`, `load(clean)`,
  `save(data)`, `save_now`, `remove`, `lock`; a migration for the board's first store): a static rule allows Home
  Assistant's `Store` nowhere else.
- **The Python write gateway** (0.38.0, `gateway.py`, `class Gateway`, `BoardData.gateway`): the one place the
  integration's Python changes Home Assistant, for the engine that runs with no browser open. The Writer's rules:
  `ready()` (refused while the integration is off or deleted, `not_set_up`; until Home Assistant's state is running,
  `not_started`; no levels since 0.38.0rc25), `log` (the last 200 asked, with `error`), `lock()` (one piece of the
  engine's work at a time, in the whole home) and `whole(work, name)` (carried out to its end though whoever asked is
  stopped). Every refusal is `Refused` with a `code`. Actions (`action`) and labels (`relabel(kind, id, add, remove)`:
  on what it has now) are Home Assistant's own Python APIs. A config and a UI helper have none, so the gateway reaches
  the code Home Assistant's own pages reach, inside Home Assistant, nothing sent over the network: **a config**
  (`config_stored`, `config_save`, `config_delete`; automation, script, scene) goes to Home Assistant's own config
  view, found among the routes it registered (`_view`: the resource whose `canonical` is
  `/api/config/<dom>/config/{config_key}`) and handed `_Inside`, a stand-in for the request with only what the view
  reads; Home Assistant checks, takes its lock, writes its file and reloads that item. **A UI helper** (`helper_list`,
  `helper_create`, `helper_update`, `helper_delete`) goes to its domain's own collection, reached through the
  `<dom>/list` command Home Assistant registered (`_collection`); an update sends the settings whole, the `id` aside,
  as Home Assistant's form does. A route that isn't found is `route_gone`: nothing is guessed and nothing is written
  another way (the maintainer's fallback, writing Home Assistant's own YAML files directly, is built only if a Home
  Assistant release leaves no other way, behind `config_save`/`config_delete`). Static rules: an action, a registry
  change, a config or a helper written only in `gateway.py`; Home Assistant's routes and collections (`.router`, the
  websocket command table, `.storage_collection`) reached for only there. The privacy rule on imports is untouched.
  `tests/backend/test_gateway.py` holds both routes to Home Assistant's own code: a home whose files are in a folder
  of its own (`hass.config.config_dir`), set up from its `configuration.yaml`. A new kind of write is a method on
  `Gateway`, a test there and a mutant.
- **The engine** (0.38.0): versions, Put back and deletes are read, planned and carried out by the integration, inside
  Home Assistant, with no browser needed. **The board asks and shows; it plans none of this itself**
  (`this._w.engine(type, data)` for a command that changes something, through the same hook and refusals as its own
  writes). The parts, each with one job:
  - **`Reader`** (`reader.py`) reads: a function as a version (`function(label)`), the whole home (`home()`), one item. A
    read is *there*, *not there* or *not read* (`Unread`), and one that failed is never "not there". `reads()` reads each
    of Home Assistant's files once for a pass over many functions.
  - **`Switch`** (`switching.py`) makes a version active: `plan` (who each piece is now, what differs, what the version
    doesn't have), `apply` (planned again first: anything changed since the review writes nothing and hands back the new
    plan; the `sig` the board sends back is of what was reviewed), `verify` (every field read again; the version is noted
    active only when all is as it has it). What is there is saved first (`Auto-save 12, before "Winter"`).
    `attended=False` (Home Assistant asked) is **whole or refused**; a person at the board may go on in part. A switch set
    off by its own last one is refused (`looped`).
  - **Parked**: a piece the version doesn't have gives up the function's label for its parking label (`<Function>
    (parked)`, known by its id), an automation turned off. Shared with another function or used outside this one, it only
    leaves. The board's side is `ui/parked.js` (part `parked`, owns `_pk`): Problems and Home health. The
    list is read again (`_parkedStale`) on the integration's own notice that versions, parking or an automation changed:
    an open list follows by itself, never because something else drew it.
  - **`engine.py`** (`plan`, `apply`) puts things back as they were kept, for a snapshot (`PutBack`), a version, a kept
    copy: helpers before the configs that name them, a step whose prerequisite failed held, each write only over what the
    plan read, a label made again under a new id followed everywhere (`label_moves`), one step failing not stopping the
    rest. A ticked step that isn't the same when Go is pressed changes nothing.
  - **`KeptItems`** (`kept.py`): **what the engine deletes, it keeps first**, written to the disk before the delete. The
    gateway refuses a delete with no such copy. Nothing is pruned by itself: full, the next delete is refused
    (`kept_full`). A deleted item's Undo on the board (`_undoDelete`) is `functions_board/kept_restore`.
  - **`Pause`** (`pause.py`): four facts, by registry id, never entity id: `holds` (who pauses each function; `@person`,
    or an automation's own), `wants` (what a held automation should be after), `exempt` (turned on by hand meanwhile),
    `last` (0.38.2: how the board left each automation).
    **`reconcile()` is the only code that turns an automation on or off for a pause**: an operation changes a fact and
    reconciles, and an Undo lets go of the hold it took. Home Assistant turns an automation on as it loads
    it, so the gateway asks `may_load()` before every automation config it saves or enables. **Undo of a pause or a
    switch goes by what is** (`_stands`, `meant`, 0.38.1), as every other Undo on the board: a step is taken back while
    what it left is still so. A hold is its own record (`{at, by}`), put back whole. Never keep beside the facts who
    decided last (a counter, a token): each way of putting something back as it was had to put that back too, and three in
    a row didn't. The pause model (`test_pause_model.py`) has the same rule: a rule of the pause is changed there too.
    **After Home Assistant starts** (0.38.2; `_after_start`): one that came up otherwise than `last` is put back by the
    reconciler, once, and said (`corrected_after_start` in Changes). `last` is written by a decision (`decide`), by what the
    reconciler switches that no pause holds, and by parking; it goes the moment anything else has it otherwise. An event
    whose state didn't change (on, and still on: it ran) is no switch.
  - **An automation being made again** in several steps is off, with a note in its own description, until its real config
    is saved last (`unfinished.py`); nothing beside it is kept of that.
  - **Locks**: whatever changes facts or things holds `Gateway.lock()`. A board's ordinary save doesn't take it, so an
    engine write of the board's data compares with what was reviewed first.
  An engine fault is looked for in these boundaries first: a rule goes in the one place every path passes through (the
  gateway, the reconciler, the reader), never in each path.
- **The board in Home Assistant** (0.38.0, `entities.py`): each function is a device (`fn_<label>`), the board one more.
  The `Hub` works out each `View`: a quick look a moment after anything that matters changes, and a slow one (each
  function read as a version) for Changed since saved and for when it last changed. The platforms only show a `View` and
  call the engine. Entity ids use the function's plain name and are never changed after. **Who may**: administrators and
  automations switch, go back, save and take snapshots; anyone signed in may pause and resume. An action reads its
  function through `services.asked_function` only. What happened is said by `changes.said`, heard by the Changes event.
- **Undo made by the gateway** (0.22.0, `class Recorder`, `lib/recorder.js`; `this._rec()` makes one): a change set
  whose writes go through the gateway and are kept with what was there before (a config, a registry entry's written
  fields, a label or category made, a helper updated or made, automations turned on or off, a setup-flow helper's
  settings). `rec.step({ label, text, onUndo, onRedo })` is the undo step for `_history()`: `check` compares each item
  with what the step left (labels in any order), so an undo after a change elsewhere says so
  (`changed_since_somewhere_else`); undo goes back last first, an automation to what it was. On it: the arrow editor,
  renaming a function, the notification builder and the recipes, a quiet automation's Turn off,
  Replace (its configs, setup-flow helpers' settings and labels: `_label(…, w)` takes a recorder), Template Studio's
  edit of a helper and its template put into an automation. Template Studio's new helper too (`flowCreate`: Undo
  deletes its entry, Redo makes it again). What changes some other way is a note (`rec.note({ now, before, after,
  undo, redo })`: a layout step, hiding a function, putting one back, adding labels as functions, an item's label, and
  edits made in Home Assistant's editor (0.23.0; `EditorWatch` in `lib/drawer.js` since 0.24.0, see the drawer below),
  and a compound step (making or deleting a function or an item, the import) is `this._rec().wrap(step)` with its own
  check and a label getter. A static rule: every `_history()` call is a recorder's step. What it can't take back it
  refuses before writing. 0.36.2 (an audit's recovery contract): a read that failed is never "not there" (`_read`
  throws `unreadable` when only comparing too), and `_step` refuses when a check throws (`undo_cant_check`, with Undo
  anyway); each recorded step knows where it is (`s.back`), so `_go(dir)` carries on from where an undo or redo
  stopped (`partial: { done, n }`) and a recorder's step (`resumable`) stays in history on failure; `_written(step,
  run)` reads back a write whose answer never came (`unsure`: a time limit, the connection lost): made, recorded; not
  made, the error; unknown, recorded and `unknown_outcome`. 0.23.1: the read before a write is strict
  (`_read(strict)`): only Home Assistant saying it isn't there (`isNotFound` in `lib/link.js`: a REST 404 or a
  websocket `not_found`) is absent; any other failure refuses the write (`unreadable`), since an undo built on a guess
  could delete or blank what was there. The Writer looks again at whether the integration is on after its `before` hook.
- **Every change set is an undo step** (0.37.1, N29): `_rec()` remembers each change set it makes (`this._recs`) until
  `_keep(rec, def)` makes it a step, the one way a change set becomes one: whenever it holds a write, whatever happened
  after it (a later write refused, an answer that never came). Call it where the work ends, also on an error: `try {
  … } finally { this._keep(rec, …) }`; it answers the step (or false: nothing to undo). The net under it,
  `_recSweep`, makes a step (`undo_unfinished`) of a change set that holds a write and was left `REC_IDLE_MS` without
  one, but never while an action is at work (`_acting`, 0.37.1b2). A message's Undo is `_undoThis(step)`: that step
  only while it is the last change, else nothing and `undo_not_last`. Automations switched are recorded by what each
  did (their states looked at afterwards). A static rule: a recorder's step is kept only in `_keep`, with `_recSweep`.
- **One undo path** (0.37.1b6): every change the board makes to Home Assistant is a Recorder write, so it is in an
  undo step; an undo step's own hooks (`onUndo`, `onRedo`, a note's `undo`/`redo`) change only the board's own data.
  The Recorder also has: **targets** (`rec.made(extra, name)`: the entity of the helper or setup-flow entry this
  change set made last; `rec.entity(test, name)`: the one entity a test picks, such as a script saved under the
  board's id, found in the registry once and then looked at by its entity id, 0.37.2), found again each time a write
  is applied, so Redo's writes go to what Redo made again (`relabel`, `refile`, `setValue` take one; `rec.idNow(t)` is
  its entity id now; a step on a target that is gone while the step is taken back is as it was left, `_goneWant`);
  **`refile(target, scope, category)`** (filed only when it has none in that scope, Undo takes it out only while it is
  still there); **a label or category deleted with what has it** (`registry('label'|'category', 'delete', …, { strip:
  true, ours })`, `_stripLabel`/`_stripCategory`: holders or what is filed noted by registry identity,
  `regId`/`regKey` and `_holders`, 0.37.2; Undo makes it again, `this.ids` maps the old id to the new for the rest of
  the set, and puts it back on each holder still the same thing, read again just before (`_fresh`, 0.37.2); one gone
  or replaced is left and listed in `rec.unresolved`; Redo refused when something new has it, never counting what the
  set put back itself, `ours`; an Undo that stopped after making it again carries on, `s.again`; a delete with no
  answer is read back, `_deleted` the first time and `_redoDeleted` on Redo: gone, done; there, refused; unreadable,
  `s.tried` and `unknown_outcome`, so the next Redo finishes); **ids followed** (a label or category made again by
  Redo of a create, `idOf(x)`; `_mapped` maps labels and categories); a create step's check refuses Undo when
  something has the label, or is filed under the category, that this set didn't give it (`_given`, `_filed`);
  **`setValue(target, v)`** (an input_number's or input_datetime's value: what the step left is what was asked, in one
  form, `valueForm`: 7 and 7.0 one number, 7:05 and 07:05:00 one time, never the state read after, 0.37.2; a lost
  answer waits a moment for the state: as it was, not made; as asked, done; else a step and `unknown_outcome`). A
  step's error with `carryOn` lets the rest of the change set go on and the board's hook run, and keeps the step
  (`_go`, `step()`). `_label(id, label, add, withCat, rec)` takes a recorder always (relabel, and refile with
  `withCat`). Making a function (`_createFn(o, rec)`), the import (`_importGroup`, no `quiet`), deleting a function
  (`_runFnDelete`: the note of the items' deletion, which throws with `carryOn` when an item didn't come back, then
  the label and categories with `strip`; the board's own data in `onUndo`/`onRedo` under `rec.idOf(label)`: put back
  once, `boardBack`, and only where none is there, so Undo again never writes over another board's edit; Redo leaves
  checks or a layout changed while it ran and only takes the function off the list, `fn_redo_kept`, said through the
  step's `said`; `fn_undo_unresolved` names a holder that couldn't come back), Make this a setting, a setting's value
  (`_tuneLive`), Template Studio's new helper (`_twLate` adds to the kept change set) and the builders (`_bldLabel(t,
  label, rec)`) are on it. Items deleted by the integration are one step through core's `_itemsStep(done, label,
  text)` (an item, what only a deleted version had), taken back by `_undoDelete(items, map)`, which hands the ids of
  labels and categories made again along. Static rules (`tests/static.test.js`, "0.37.1b6"): the gateway's writes, and
  the gateway handed to a library writer, only in the engines listed there with why; every `_label()` names a change
  set; no undo hook names a write. A new kind of change is a Recorder method with its check and a test in
  `tests/recorder.test.js`, never an undo hook. The fake's categories merge on an entity update and are unfiled when
  deleted, as Home Assistant does. **Never define an accessor on a step** (`Object.defineProperty(step, 'after', { get
  })`): V8 keeps the first such getter in the shape every step made at that place shares, and through its closure the
  Recorder and the board, so a board taken off the page is never let go (the leak suite's L4 found it). A step that
  follows ids has `beforeOf` and `afterOf` functions (read through `B(s)` and `A(s)`); an undo step's label that
  follows a label made again is `labelOf`, read by `UndoStep`'s getter on its prototype.
- **Who a saved thing is** (0.37.1, N01, N06, N35, N49; `lib/identity.js`): one rule for every tool that acts on
  something kept earlier (a version's items, a snapshot's, the on and off a version remembers, a deleted item's Undo
  and Redo). Its domain, platform and unique id say who it is; its entity id only where it was. `identify(saved, ents,
  has)` answers `same`, `renamed` (its id now, and `holder`: what has its old id), `reused` (gone, its old id another
  thing's), `missing`, `ambiguous` (nothing is done to either) or `byname` (no identity to go by: only then the
  entity id). One set up in YAML with an `id` is found by it like any other; "set up in YAML" only means its config
  can't be written back. Core's `_identOf(k, it)` and `_liveOf(k, it)` read it on the registry held. `namesId(cfg,
  id)` says whether a config names an entity id (a whole id, in a template, in the `states.x['y']` form): what names
  an entity renamed since, or a label or helper that couldn't be put back, is held, not written.
- **Names, and one way to change things** (0.36.11, an audit of the board's own code): a button's `text` (`btn` in
  `lib/kit.js`) is plain text the button escapes; markup goes in `html`. The components' other text arguments are
  HTML: write them with the tag `` html`…` `` (every value escaped unless it's `raw(…)`, another `` html`…` `` or a
  list of them). Two static rules: no button text escaped or un-escaped by hand, and no name bare in a row's,
  dialog's, field's or section's HTML argument. `lib/change.js`: `applyChanges(rec, writes)` (`{ dom, id, to, on, name
  }` a config, `{ helper, id, to, on, name }` a UI helper; `on` what the tool read, null for a new one) reads every
  place first (any moved: `stale`, a new one's id in use: `taken`, nothing written), then writes through the Recorder,
  whose `saveConfig(dom, id, cfg, { on })` and `helper(dom, 'update', data, { on })` check again on the read the undo
  is made from; a failure stops the rest (`done`, `failed`, `error`). Core's `_apply(writes, step)` records the step
  whenever anything was written and `_applyWhy(r)` words what wasn't. On it: the arrow editor, the notification
  builder and recipes (`b.base`, read with `_readStoredConfig` when they open), Tune's save, Make this a setting and
  Make it fixed again, Template Studio's "into an automation". 0.36.12: a third write `{ entry, to, on, name }` (a
  setup-flow helper's settings: the Recorder's `flowWrite(entry, body, { on })` against its options form's values),
  the first reads `READ_AT_ONCE` (16) at a time, and Replace is on it (all or nothing on a stale item, where 0.36.3
  skipped the one and wrote the rest). Template Studio's Update of a helper too (`tw.on`, the form's values read when
  it opened). Off it on purpose: label changes
  (`Recorder.relabel` applies add/remove to a fresh read). A static rule:
  every `rec.saveConfig(` in a view names `{ on: … }`. `_bldNewId` also avoids every script's `unique_id` (a renamed
  script keeps its config under its first id). `_runFnDelete` deletes the label before the categories and, if that
  fails, records the deleted items as a step of their own (`fn_del_part`). `_onRegistry` follows `old_entity_id`;
  areas, floors and a device's own `name` reload. `_deleteFnDialog` catches a failed read (`_deleteFnPlan`).
- **Snapshots of the whole home** (0.22.0; read by the integration since 0.38.0): `Reader.home()` reads everything the
  board can change (automations, scripts, scenes, UI and setup-flow helpers, labels, categories, the registry settings
  of what's covered, the board's data and checks), and `Snapshots` (`snapshots.py`) keeps every item once by its hash
  (`.storage/functions_board.snapshots` and `.snapshots.items`). One read that came up short is no snapshot. Automatic
  ones that are the same as the newest aren't kept again, and are let go by when each last stood for the home, so many
  to a kind (`keep_open` 5, `keep_write` 20, set by the person, 1–100); up to 25 named (`MAX_SNAP_NAMED`,
  `MAX_SNAPS_NAMED_BYTES`), never pruned; 80 MB in all (`MAX_SNAPS_BYTES`). Never in the diagnostics. **When**: `class
  HomeSnapshots` (`lib/homesnap.js`, `this._snaps`) only asks for one and knows when one is needed: on opening the
  board (`opened()`), before the first write of a session (`beforeWrite`, the gateway's hook: the write waits for it
  and is refused with `no_snapshot` if it fails), before a batch that is hard to take back (`fresh(cause)`,
  `_snapFresh`: Replace, a function deleted with its items, labels merged or deleted), and by name. The one from
  opening stands for the first write while nothing was heard to change (`heard()`) and it is under `SNAP_REUSE_MS`;
  the session's is taken again once it is `SNAP_REFRESH_MS` old and something changed; `rearm()` lets go of it when
  the page comes back. The integration takes its own before its own changes. While a write waits, `_beforeWrite` shows
  `snap_wait` (a toast kept until `_toastOff('snap')`). **Putting one back**: `functions_board/snapshot_plan` (the
  steps, each with its `sig`), `snapshot_apply` (the ticks and their sigs), `snapshot_check` (the result looked at
  again). The page is `ui/snaps.js` (part `snaps`, owns `_snr`), and a batch done in part is one list (`_resultOpen`:
  not done, not known, held back, left, done). A snapshot downloads as YAML (`homeYaml` in `lib/snapshot_yaml.js`,
  package layout; what has no YAML is named in a comment). *Replace* (`ui/replace.js`) lists a `replaceInConfig`
  `conflicts` item by hand (`reason: 'conflict'`), hands its items to `applyChanges` (any changed since the scan:
  nothing written, `rep_stale_all`), and rewrites layouts and checks only when every chosen item was written;
  `replaceInLayout` covers pins (and their `sig`), presets and sections.
- **What's read** (0.36.8): a setup-flow helper's settings are put back through its form (`entry_answers` in `engine.py`:
  only the form's fields, a folded section under its own name, no empty ones), never its stored options (Home Assistant's
  form refuses `template_type`, `group_type`, empty limits; the fake's `tplopt_` form refuses a key it doesn't have too).
  `tplFields` skips `alias`/`description` only as a
  config's or step's own (`RENDERED_ALL`: under `data`, `target`, `event_data`, `variables` … every key is rendered)
  and `fields` only at a script's top. `_usesRead` reads Node-RED's flows now when the board shows them (`await
  this._nodered()`); `looked.nrMissed` also when the switch is on and the app's flows weren't freshly read, with
  `looked.nrWhy` ('off' | 'read') for Home health's words.
- **Saving the board's own data** (0.36.7, a bug hunt of 0.36.6): `BoardSync.write()` waits for every job and no
  longer forgets everything on a failure; a failed job puts back only its own `last` entry (`_job(p, undo)` for the
  person's view, the old one-store write and the per-person store; layouts, the list and checks do it themselves), so
  `takeRemote` keeps working and the next merge has its base. `_writeFns`/`_writeChecks` hold a conflict's revision in
  a local until a write lands. `_doSave` keeps a failed save pending and tries again (`save-retry`, `SAVE_RETRY_MS`
  doubling to `SAVE_RETRY_MAX`; the toast once per streak, `_saveFails`, `save_retry`); `_catchUp()` flushes a pending
  save.
- **Two people, edits elsewhere** (0.36.5, an audit): the functions list and each function's checks have revisions as
  layouts do (`fn_rev` on `BoardData`, each function's checks' own in `checks.py`, kept with what they count;
  `functions_board/get` and `/checks` hand them out); a write at an older one is answered `{ conflict, rev, functions
  | checks }`, and `BoardSync._writeFns`/`_writeChecks` put their own changes since what they last had on it
  (`mergeFunctions`, `mergeChecks` by check id, with the board's cleaner; both edited: the stored one stays, in `ids`)
  and write again (`{ kind: 'functions' | 'checks' }` in `write()`'s result, `chk_both_changed`). The fake does the
  same. `Store.asOfNow` reads again while stale (4 times, then `still_changing`; `_liveConfig` gives the newest read
  then). `EditorWatch._queue` recovers from a failed look; a failed first read isn't watched. Template Studio keeps
  `tw.placeOf` and finds it again by text (`tplPut`'s `where.was`). `tplparse.py` answers places in UTF-16 (`_u16`).
  `latest()` in `cause.js` prefers at or before. `durLike` keeps milliseconds. `mergeInto` gives ids of their own.
- **An old page, the disk, merging** (0.36.9): `functions_board/get` gives the integration's `version`
  (`BoardData.version`, set in `async_setup_entry`; `None` before an entry); `BoardSync.version` from
  `load()`/`takeRemote()`; core's `_staleCheck()` (after boot and in `_onShared`) keeps `_staleV` and `_staleShow()` a
  kept toast (`'stale'`, `stale_page`, Reload) shown again whenever another toast goes (its timeout, a toast button,
  `_toastOff`); a kept toast wins. The fake answers `version: fake.intVersion || VERSION`. `Kept(..., atomic=True)`
  for the snapshot and version stores (Home Assistant's `atomic_writes`); `_Store._async_write_data` notes a failure
  (`failed`) and `save_now` raises `WriteFailed`, so `Snapshots.take` lets the snapshot go and answers `write_failed`.
  A merge into a function's label gives areas no label (only `from` taken off) and says so (`lm_merge_areas`, a
  `.dwarn` in the merge view).
- **A page left open, a label gone** (0.36.10): `HomeSnapshots.rearm()` (from `_catchUp`) lets go of the session's
  settled first snapshot (`_setFirst`, `_firstSettled`; one still being taken stands), so the next change takes one of
  now. `labelsGone(data, has, n, now)` in `lib/labels.js` (from `_index`): a function whose label is gone leaves the
  list and its layout is marked (`gone`, `goneFn`; one only with checks gets a layout to carry the mark), its label
  back within `GONE_KEEP_MS` (30 days) unmarks it and puts the function back on the list, past it the layout and
  checks go and the label is in `dropped` (core deletes its versions, `functions_board/version_delete` with no id); no
  labels, or every function's label gone at once, is `held` (nothing changes).
- **Validation targets** (0.36.6, an audit): `diagnostics.py` redacts a dict or list under a `REDACTED_KEYS` key
  whole; `_usesRead`'s `looked.nrMissed` (Node-RED's integration loaded, flows not read) makes it incomplete; helper
  sources are read 500 at a time; `_tuneMkApply` finds the helper's entity by `unique_id`; `tplFields` skips
  `NOT_RENDERED` keys; dialogs that await check their own element is still the one open (`still()`, `box`);
  `snapshotYaml` keeps an `inputsOnly` blueprint and prefixes every comment line.
- **The hardening round** (0.37.1: an outside audit, N01 to N51, and five reviews of its release). Its rules for Versions
  and Put back are the engine's now (above): a failed read refuses, nothing is written over what changed since the review,
  who a thing is goes by identity, and the version is active only when all of it reads back. *Delete version* offers what
  the version saved by its id, judged on configs read now (dashboards too), and nothing when anything couldn't be read.
  *A recovery point*: Replace, deleting a function with its
  items and merging or deleting a label take a snapshot of now first, unless the newest is of now, and say when
  (`_snapFresh(cause)`, `HomeSnapshots.fresh`; `_snapFreshNote` in the confirmation); a snapshot stands for a batch
  only while it is still kept; the session's is taken again once it is `SNAP_REFRESH_MS` (30 min) old and something
  changed. *Storage* (`versions.py`, `storage.py`): a version is saved at once, its snapshot first, then the list
  (`_commit`), so a save stopped at either file leaves a whole version, the old or the new; a version is kept under
  its own id (Save over writes under a key of its own, then moves it back, and is refused when someone saved over
  it since); one lock for the list; a failed write changes nothing in memory; a snapshot no row names is let go when
  read; the functions list's and each function's checks' revisions are kept with what they count and never begun
  again; a stored check that isn't one is set aside (`invalid`), and two under one id are both kept. *Deleting the
  integration* (0.37.1b4, `on_delete`): with `delete`, every store under its name goes (`Versions.store_names`,
  `storage.remove_all`, which closes each `Kept` under its lock so a write admitted before finishes first and none
  after is made, 0.37.2; `Versions._commit`/`_save_blobs` refuse once closed).

- **The bug hunt of rc19 and an outside audit of the older code** (0.38.0rc20). *Snapshots*: the automatic ones are
  let go by when each last stood for the home (`_last_stood` in `snapshots.py`: taken, or found the same since,
  `checked`), never by their place in the list. *Versions*: two limits, `MAX_VERSIONS` (30, a person's) and
  `MAX_AUTO_VERSIONS` (50, the automatic saves), neither taking the other's room (`Versions.add`, `overwrite`,
  `auto_room`; for space the function's oldest automatic saves give way before a save is `full`). *The template
  watch*: an automation turned off and on starts no clock again; the stretches it was off (`offs`, `off_at`, kept
  by `_off_now` from the state change and from `_scan`) reach the board's rows as `offs` and count as unwatched for
  that row (`notTrueLevel` in `lib/tpltrue.js`). `reset` is an edited template's only. *A wait with a limit*:
  `soon.py`'s `Soon(hass, delay, most, look)` is the one way a watcher looks "a while after the last change"
  (`missing.py`, `tplwatch.py`); never cancel and start a timer again with no limit. *A message's Undo*:
  `fn: this._undoLast()` (core: the step on top as the message is made, through `_undoThis`); never `() =>
  this._undo()` in a message. *Diagnostics*: a dict keyed by label is named in `LABEL_KEYED`. *The pause facts* are
  an atomic store. *The sandbox*: every pass of a repeat counts toward `SBX_LIMIT`; `states.<domain>[…]` is one
  entity; `_patternNext` gives up after 49 hours. *Wiring*: an action's data is `actData(node)` (with
  `data_template`), and `refsTo` walks shorthand `and`/`or`/`not` and `wait_for_trigger`, a step that names the
  thing in two places going once. *A setting's date-time helper* is drawn by `dtInput(state)` and written by
  `dtValue`; the Recorder's `setValue` sends `datetime`, `date` or `time` by the value's form. `card-loader.js`
  waits longer after each failed load (and is still held under 4 KB).

- **An outside bug hunt of the whole repository** (0.38.0rc21). *Put back and the board's own data*: the board's
  list, layouts and checks are engine steps like any other, so they are written only over what the review read
  (`Context.board_same`, `PutBack._board_same`: asked with nothing awaited before the write; changed since, the step
  is `changed` and left). The engine's lock is the engine's own: a board's ordinary save doesn't take it, so every
  engine write of the board's data compares first. Keys moved to a label's new id are worked out for all of them at
  once (`engine.label_moves(keys, labels)`: a key whose place another mover is leaving is no clash; used by both the
  make and the relabel path). *The board's sync* (`lib/boardsync.js`): the page is served by the integration it talks
  to, so the checks have their own store whenever layouts have revisions; a checks read that fails is `checksUnread`
  (no check written until `_checksRecover` has read them and put the ones made meanwhile on what is stored). A stored
  check this board can't read whole is kept as stored (`opaque`, `_checksIn`/`_checksOut`; `hidden(label)` for the
  Checks tab's line): **never send a cleaned list back as the whole list**. A first board is moved in with
  `if_empty` (the integration answers `taken` when a functions list is there) and called moved only when it was
  (`notStored()` has the board save it again when it wasn't). *Triggers*: `trigList(list)` in `lib/constants.js` is a
  trigger list as Home Assistant runs it (an item that is only `{ triggers: [...] }` is its triggers, one level:
  Home Assistant's `_is_trigger_sublist`); the sandbox's `_asTrigs`, `causesOf` and `templateTriggers` read through
  it. Read a config's triggers through it, as a trigger's topic through `trigFlat`. *The sandbox*: a day is a
  calendar day in the home's zone (`localOn(y, mo, d, hms, tz)`, `nextLocal(from, hms, tz, off)`: never
  `+ 86400000`); a dated `input_datetime` is read in the home's zone and one with only a date is its midnight; a
  timer's operations are Home Assistant's table (`_timer`: nothing on an idle finish, cancel or pause; change only of
  a running one; each that acts fires its event after the state); a number is the whole value (`numWhole`, Python's
  `float`), never `parseFloat` of its start. `tests/diff/corpus.js` has a scenario for each. *What people read*:
  `pairLists` answers `moved` (what is in both lists, in another order) and `diffConfigs` says it (`vd_act_order`);
  `fmtDiffDur` is to the millisecond. `splitDismissed` forgets a dismissal gone a day before it looks whether the
  problem is back (`>=`, as `missing.py`). `neverBoth(a, b)` in `lib/health.js`: two triggers on one cause that no
  moment starts both of (weekdays, numeric bounds, plain event data); only what is written plainly on both.
  `replaceInChecks` replaces a step's id only for `STEP_ENTITY` ops, and reads `attrs` and `answers[].key`.
  `option_names` shows a version named as one of `NO_VALUE` with its id's start. `yScalar` quotes `0b…` and writes
  an exponent with its point. `scripts/bump.js` and `release.yml` take the same two forms and nothing else. The
  live condition marks are cleared as the sandbox starts (`_testConds()` at the end of `_openSandbox`).

- **The actions' forms** (0.38.0rc22, `services.yaml`). Home Assistant's form puts a tick box on every field that
  isn't `required`, and indents the rest to match: a switch or a choice with a default is `required: true` with its
  `default` there (the Python schema stays optional). `make_version_active` has a `target` (the function's Version
  entity; `services.targeted` reads it, or its device, as one function, and refuses anything else) and its `version`
  is a `state` selector, which lists the target's options: the saved versions. What the form sends is an option's
  text, read through the Version entity's own `options` first. `function` stays for YAML and
  blueprints; the forms show only the target since rc25. `not_in_version: as_set` is the form's first choice (the
  function's own setting).

- **After rc22** (0.38.0rc23). *Actions*: every action that takes a function reads it through
  `services.asked_function(hass, board, data, also=)`: the action's target (one of the function's entities, or its
  device: `targeted`) or `function` (YAML); each form has the `target`. *The
  sandbox's timer* keeps what Home Assistant's does (`this._tm`: the duration it is set up with, the one it runs
  with, what was left at the last start, change or pause); a refused `timer.change` is `sbxRefuse`'s, so the run
  stops there. `nextLocal` gives both passes of an hour the clocks go back through. *The differential suite*: a
  scenario may carry its own `start` and `tz` (the clock-change nights are in the corpus); `tests/diff/random.js`
  makes timers (every operation; an automation that starts on a timer's event never acts on it), states that are no
  plain number, and grouped triggers. Known and left: two automations around one MQTT topic, one publishing and one
  hearing, can land in another order than Home Assistant's (seed 977, scenario 439; older than rc19). *Home and
  away* takes a list for presence, scenes and the person's own actions.
- **What the weekly jobs found on rc23** (0.38.0rc24; run from the release branch before a release, as the rule
  above says). *On the oldest Home Assistant supported (2026.11)*: the entity keeps a blueprint's inputs as
  `_raw_blueprint_inputs` (`Reader._inputs` reads either); its registries take any text as a label, so the gateway
  checks itself that a label newly given exists (`Gateway._labels_there(new, old)`, raising as Home Assistant does
  from 2026.12, in `relabel`, `entity_update` and `registry_labels`: **a rule the gateway needs is the gateway's,
  never left to a check a Home Assistant release may not have**); a running timer changed to more than it was
  started with is refused there (`sbxRefuse(…, ha)`; the diff harness hands the sandbox side `FB_HA_VERSION`).
  *Under jitter*: a message with an Undo is shown only once that Undo can act. The parked section's actions return
  what to say (`_parkedDone(run, id)`: `run` returns a function, called after the list is read again and `pk.busy`
  is cleared). A save reads everything it saves from the page before its first `await` (`_twSave`: `_twHelper(made)`
  first). The rest were tests reading the page before it was drawn: after a click, wait for the thing itself
  (`stepNamed` for the undo step before `_undo()`, `toastSaid` for the action's own message before pressing its
  button, `holds` for a state before a read that uses it, `fake.idle()` before a fault meant for the next call;
  `fake.calls.slice(before)` when waiting for a call an earlier step also made). *The sandbox*: a numeric trigger is
  armed as Home Assistant arms it (`_numFires`, `_numArmed`). *The mutants*: a backend mutant runs only the case it
  names (`FB_PY_K`, pytest's `-k`, set by `tests/mutants.js` from the mutant's `expect`), so name a backend
  mutant's check by the test function's name; the whole suite for each of 500 ran past the weekly job's time.
- **One way of working** (0.38.0rc25). *There are no modes*: the options `mode` (Organize only, Full manager) and
  `entities` are gone, with the gateways' levels, the board's `_full()` and `_fbMode`, the Mode sensor and the forms'
  "Without its entities" parts. **The one rule: the board changes Home Assistant only while the integration is set
  up.** The integration says so (`functions_board/get`'s `set_up`, and the notice `{ what: 'set_up', on }` when it is
  turned off or on), the board keeps it (`this._setUp`), and `Writer`'s `off()` refuses with `not_set_up` before
  anything is sent, looked at again after the snapshot hook; `Gateway.ready()` does the same on its side. Don't bring
  back a "read only" switch as a new check in each view: it goes in those two places. *An entry from before*
  (`async_migrate_entry`, minor version 2): `GONE_OPTIONS` are dropped through `gateway.own_entry_move`, and the Mode
  sensor's registry entry through `own_entity_drop`. An option taken out later goes the same way. *Forms*: an
  action's select shows its words from `services.yaml` (`{ value, label }`), since the automation editor doesn't load
  an action field's `selector` translations (the Actions page does). `function` in an action's data still works (YAML,
  blueprints); the forms show only the target.
- **The GUI looked over with pictures** (0.38.0rc25). Rules that came of it: **a message (`.toast`) is a child of
  `.stage`, never of `.vp`**, which a page makes `inert` (its Undo couldn't be pressed on a page); **`.vp` is hidden
  whole under a page** (`.board.onpage .vp{visibility:hidden}`), so nothing new drawn over the canvas needs a rule of
  its own; **`.vp` is `overflow:clip`**, since the browser can scroll a hidden overflow to bring something into view;
  the function's panel's bar (`.ibar.ifn`) is refreshed by `_inspFnRefresh` only. An action in words is
  `_tuneSentence` everywhere, after `_svcWords()` has asked Home Assistant's frontend for its actions' names. A click on
  one of a box's points, not dragged, selects the box (`_linking.port`). On a narrow board a dialog's foot is at the
  right, and the words of its left buttons go only when there are two at the right. To look again: tour every view on
  the test Home Assistant (`tests/e2e`'s `session`, 412 and 1440 px wide, dark and light), with a pass over the page for
  text cut, off the screen, spilling or wrapped in a button.
  *The five improvements after it*: words that open when asked for are `fold({ title, body, key, cls })` (`lib/kit.js`,
  a `<details class="fbfold">`; `morph` keeps it as it was left); the chip beside the name is said by `_offSay(s)`
  (null, Paused, or the count; `s` from `_onNow`) and drawn by `_offChip(x)`; `_promise()` returns `{ all, groups }`
  for Help, and a new kind of change gets its line in one of the groups; a version's row has Make active (on the active
  one, Save) first; Home health's `orph` section is Nothing uses, helpers and blueprints each under an `h4.hhsub`.
  *A start that fails* (`_boot`): `BoardSync.load()` takes only `unknown_command` for "no integration" (its `user`
  mode); any other failure of its reads, or of the registries, throws. Until the list is drawn (`up`) `_boot` then lets go
  of what it held (`_data = null`) and starts again by the clock's `boot` wait (1 to 30 s, `_bootFails`); the `hass`
  setter starts none meanwhile. The e2e isolation puts the owner's language back too.
  *The board begun again on the same element* (`_relang`, another language): the old link is closed (`Link.close()`),
  so what was asked before is answered to nobody and no old continuation touches the new services (a registry read in
  flight kept the new store's nothing in `REG`, and the next start died on it); subscriptions are still answered, for
  their stop. It waits while an action is at work (`_acting`). The start waits `START_WAIT_MS` at most for the pauses
  and whether snapshots are kept.
  *The backend tests* (`tests/backend/conftest.py`): from inside a task of the engine's (named `functions_board …`),
  `async_block_till_done` waits only for what isn't the engine's: waiting for its other work, which waits for the lock
  this one holds, stood still for ever now and then. A test over `TEST_SECONDS` (240) ends the run, naming itself and
  what each task waits for. The integration never calls `async_block_till_done`.
- **What an event starts comes a turn later** (after 0.38.0rc25): Home Assistant's event trigger hands what it starts to
  the loop (`call_soon`), a state's starts it at once. In the sandbox `_soon(go)` puts it in the round in hand, or in a
  turn of its own once all in hand has gone as far as it goes (`next`, `settle(1)`), and `_turns(ready, over)` is the
  one loop of turns, the clock's (`advance`) too. An event's own handing out starts nothing any more, so `evOut` is an
  MQTT message's only. A mutant of the backend must name a test that is there (a static rule), and one `mutants.js` runs
  at a time (`tests/.results/mutants/running`).

## The canvas

- **Layout and arrows.** `layered()` lays out each connected group (layers by longest path, barycentre ordering, gaps
  widened until the router reports no shortfall) and packs groups by area and aspect. `orthoAll()` routes right-angle
  arrows: three ports per side, shared lines beyond three (with coloured branch dots), lanes spread 16 px apart, hops
  at crossings. Rules the tests hold it to: 16 px between parallel arrows, no arrow through a box, every crossing
  hops.
- **Big functions** (0.28.0): `laneSpread` reports level lanes squeezed between rows too (`{ a: 1, y, lo, hi, need
  }`), and `layered()` puts that much more room under the box above them in each column they cross (`rowMin[l][i]`,
  `res.cols`), in up to six rounds with the column gaps. Ports on one side of a box are at least 10 px apart where the
  side has room for that nearer its corners. Top to bottom, a row's last box is never moved on (a box wider than a row
  would be moved for ever).
- **Bundles** (0.28.0, `lib/bundles.js`; core's `_bundleOn`, `_bundlesOf`, `_layered`, `_bundleArrows`, `_trayTitle`,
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
  ahead or `LONG_BACK` (2) back, with the layout's own columns and loop arrows (`layeredOnce`'s rules); core's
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

## The tools

- **Sandbox.** `class Sandbox` runs a function's automations and scripts on a copy of the states with its own clock.
  Templates go to Home Assistant's `render_template` with `sbxRewrite()` renaming the state functions to `as_function`
  stand-ins (`SBX_PRELUDE`) that read the sandbox's states (`fb_s`) and clock (`fb_t`). `SBX_ETRIG` is generated from
  Home Assistant's own per-entity trigger classes: rerun `venv314/bin/python scripts/gen_sandbox_triggers.py` after
  moving to a newer Home Assistant. Triggers with rules of their own are written by hand in `SBX_ETRIG_OWN` (0.20.1:
  2026.12's `button.pressed` on event buttons with `press_count`, `button.held` repeating on the sandbox clock,
  `button.hold_ended`); `since` keeps them off on an older Home Assistant (`haAtLeast`, from the board's
  `hass.config.version` as `o.haVersion`). The order things happen in (0.11.2) is Home Assistant's: `_dispatch()` is
  its event bus, so a state change or event made while another is being handed out waits in a queue until that one is
  done, except a state change made while an event is handed out, which Home Assistant hands out at once (`evOut`,
  0.16.1). Handing one out fires its triggers in order; for each, the automation's variables and conditions are looked
  at first (`_triggered`), then its mode, then its run goes as far as it goes at once (to its first wait, an MQTT
  publish or its end, `_parked`) before the next trigger. Only the waits listening when a change happened hear it
  (`_listening`), and a wait it satisfies goes on after the handing out. In general (0.11.3) a run that awaits (woken
  from a delay or a wait, after `mqtt.publish`, restarted while the old run stops) goes on only after the work in
  hand: the handing out, or every timer due at that moment, which `advance` runs as one round (`_later`). 0.30.1
  (#128): turns of the loop are counted where Home Assistant's tasks hand back (`_yield`): a nested sequence that
  waited (`_nest`: a choose's or an if's branch, a sequence step, a repeat's pass) `NEST_TURNS` (3), a parallel step's
  branches `PAR_TURNS` (2) more, an MQTT publish `PUB_TURNS` (4); the next queued run starts through `_later`; an MQTT
  message's triggers are handed out like an event's (`evOut`). The diff harness's mocked broker hands a publish back
  on the loop's next turn (`_broker_echo_later`), as a broker does, not inside the publish. `tests/diff` holds all of
  this to Home Assistant's core: when it finds a difference, put the smallest scenario that shows it in
  `tests/diff/corpus.js` with the fix, and a check in `tests/sandbox.test.js`. Helpers that follow what they read
  (0.11.2): `functions_board/sources` gives a template, min/max, threshold or group helper's `rule` (read from the
  live entity, like the template listeners); the board passes them as `derived` (`_followRules`, which asks for any
  it's missing) and the engine applies Home Assistant's rules (`sbxFollow`, `pyRound`) in `_onState` before the
  automations hear the change. Whole home (`_data.ui.sbxWhole`, `_sbxReach`) adds the automations outside the function
  that start from what it reads or changes, marked `outside` in the items (left out of coverage). A replay from
  history (`_sbxHistory`) starts a sandbox from the states at a period's start (`sbxHistory`, from
  `history/history_during_period`), replays the inputs' real changes as steps and compares outputs and runs
  (`last_triggered` against each run's `started`) with `sbxCompare`. A device's own triggers (0.13.0): the Press row
  offers every one of the function's devices has (the device boxes, its entities' devices, those its device triggers
  name), from `device_automation/trigger/list` and `/capabilities`, kept in the store as `'dtrig:<device>'`
  (`_readDevTrig`); those with an entity are left to the Set row, and one asking for a setting with no list of choices
  (Z-Wave value updated) is left out (`sbxDevPressable`). A press with a choice starts every trigger whose settings it
  has (`sbxPressHits`). An MQTT device trigger is rewritten into the MQTT trigger Home Assistant attaches for it
  (`sbxDevMqtt`, from the device's `mqtt/device/debug_info`), and its press is sent as the message (`sbxMqttSend`).
  The fake answers these from `devTrig` in `garage.json`. Z-Wave values (0.13.0): `functions_board/zwave_values`
  (`zwave.py`) reads a Z-Wave device's values from the node the loaded Z-Wave JS integration holds (no Z-Wave JS
  import), each with its states and the entities that show it (`'zw:<device>'` in the store, a minute). The Z-Wave row
  reports one (`userZwave`): a stateful value is updated (`zwave_js.value_updated` triggers, from/to coerced as HA's
  `VALUE_SCHEMA`, `sbxZwMatch`; its entities follow, `sbxZwState`); a stateless one (a scene button) is the
  `zwave_js_value_notification` event and its event entity. Z-Wave device triggers are rewritten into what HA attaches
  for them (`sbxDevZwave`: events, or the value-updated trigger). A state Notification (door open) fires no
  `zwave_js_notification` event in Z-Wave JS, so not here either. `tests/e2e/sandbox.test.js` makes the mock nodes
  report for real and compares HA's trigger data with the sandbox's. MQTT entities (0.11.3) follow their topics:
  `functions_board/sources` gives each its topics and a rule (`sources.py` `_mqtt`, read from the entity as Home
  Assistant's MQTT platforms use it) and the engine applies a message to them after the MQTT triggers (`_mqttEnts`).
  The board asks for every MQTT entity on it, member or not, draws an arrow from each of its exact topics' boxes into
  it, and a publish to a literal topic is an arrow to that topic's box.
- **Saved checks** (0.9.0; own store in 0.14.0): `cleanCheck()` and `runCheck()` in `lib/sandbox.js`; checks are kept
  per function in `.storage/functions_board.checks` (`checks.py`, `functions_board/checks`,
  `functions_board/set_checks`, moved from the old `layout.checks` on start). The open sandbox records into
  `_sbx.rec`; `_runChecks()` replays them on the current configs (results per config generation, `_cfgGen`), and
  failing ones join the problems (`c_failed`, `c_unsure`). The engine passes itself to `tpl(template, vars, engine)`,
  so templates read the states of the engine that asked. **Never simulate in a second engine** (0.16.1 removed one): a
  check is only as good as the sandbox that runs it, and the sandbox is held to Home Assistant's core by `tests/diff`.
  Where they show (0.37.0): the function's **Checks** tab (`_openChecks`) and the sandbox's own **Checks** tab
  (`.sbchk`, a tab pane beside Timeline, States, Explore and Coverage, with its count; **Save as a check** is in the
  `.sbrec` row beside Undo), both from `_checksHtml`.
- **Truthful results** (0.36.4, an audit): `runCheck` returns `gaps` (`cut`, `partly`, `action`, `halted`, `missing`,
  `trigger`) from the engine's log (`gap` on a log entry; `eng.unfollowed`, automations with a trigger it doesn't
  follow) and is unsure on any, worded by `chk_gap_*`; a check replays its captured attributes (none: none) at its own
  time; `cleanCheck` keeps `cut` (over `CHECK_MAX`, `checkOver`) and the board refuses to save one (`chk_too_big`);
  `sbxRewrite` leaves `{% raw %}` blocks. `_runChecks` returns `{ n, done, failed, unsure }`; `_hhRun` keeps
  `healthRun` `{ v: 2, failed, unsure, notrun }` (no `v`: `hh_run_old`). `_usesRead` reads live configs
  (`_liveConfig`, never a version tab's) and sets `looked.complete` (every config, the helpers' sources unless capped,
  every dashboard: `_readDashboards`' `missed`); orphans only when complete, `_impactFor`'s `incomplete` keeps a piece
  (`stays_unread`). Health's history and template reads count what failed or was capped. `inputsOnly(cfg)`: a
  blueprint config is skipped only when not filled in; `timeKey` to the second; `findUnusedBlueprints(bps, [{ id, cfg
  }])`.
- **Import** (0.11.0): `findFunctions(roles, info)` in the library section makes **parts** (what belongs together on
  any reading: helpers, scripts and scenes that link pieces, with category and name fences; an automation that only
  switches others; Node-RED groups, a tab's and tabs named alike; pieces starting from one device, actuator or
  switch's buttons; a family the name says; first-word pairs; helpers only checked) and **ties** between parts
  (switches, uses, reads, starts, device), never merging them. `_cluster` adds the functions already made and the
  categories (one over several parts is an offer too) and returns `{ parts, offers }`; the manager's `_mgrCands()`
  makes the rows from the parts and the person's `_mgr.joins` (an offer taken, or Merge into…), keeping ticks
  (`_mgr.drop`), names and selection with their rows. Node-RED groups are read only while the board's switch is on.
  Its tests use small invented homes: nothing from a real home goes in the repo. Since 0.37.0 it is the page **Sort
  into functions** (see Pages and Home), in the left column under Home.
- **Builders** (0.11.3, the `builders` part; the toolbar's **Recipes** menu, `_bldMenu`, a new builder goes there): a
  builder writes an ordinary Home Assistant script; no runtime or format of the board's own. What the person picked
  (the spec) is kept in the function's layout (`layout.builders`, by the script's entity id, `cleanNotify` in
  `cleanLayout`) and the script is made from it in the library section, the same every time (`notifyScript`). Edit on
  its box (`_openItem` → `_bldEdit`) opens the builder only while the script is what it makes of the spec (`nbSame`,
  its alias, icon and description aside); edited by hand, Home Assistant's editor. Its description ends with
  `T('nb_mark')`. The notification builder: phones from the mobile app's devices and notify actions (`notifyTargets`,
  iOS when Apple made it), people with the phones they carry, speakers through `tts.speak`; buttons with ids from the
  run's `context.id` (each run its own), `wait_for_trigger` on `mobile_app_notification_action`, clearing by tag, then
  a `choose` on `wait.trigger.id`. Try in sandbox passes the unsaved script as `extra` to `_openSandbox`. The test
  phone's pushes arrive on `mobile_app/push_notification_channel` (`tests/e2e/builder.test.js`). Other builders wait.
- **Problems** (`findProblems()` in the library section, 0.9.0): from `analyze()`'s refs and the registries;
  `_buildModel` marks boxes (`n.prob`) and arrows (`e.prob`) and keeps `model.problems`; `_scanProblems()` counts
  every function for the list in the background (configs come from the cache), the open one from its model. Dismissed
  ones (`layout.dismissed`, `splitDismissed()`, keyed `kind|ref` by `probKey()`) are left out of `model.problems`
  (kept in `model.dismissed`) before `markProblems()` marks the board; a dismissal notes `gone` when its problem isn't
  there and is dropped a day later. A version tab shows every problem.
- **Quiet automations, Where used, Compare** (0.16.0; worded in 0.16.2): quiet and never-run automations
  (`findQuietAutomations` in `lib/wiring.js`, counted only once older than the window by the entity registry's
  `created_at`; `.pqchip`/`.pqrow` in `ui/problems.js`, apart from the `.prow` errors); Where used (`_openImpact` in
  `ui/tools.js`: what names the item, and what reaches it through an area, floor, label or device, resolved as the
  board resolves targets; it says what it looked through, never that something is safe to remove); what changed
  between two versions or a version and now, in sentences from the word table (`lib/ver_diff.js`, from the version to
  the other; the Compare dialog and Make active in `ui/versions.js`). 0.16.0's Share as YAML package is the
  Diagnostics dialog's YAML choice now (`snapshotYaml`, through the integration's anonymiser); a package import was
  built and shelved (branch `shelved/package-import`): sharing for other homes is what Home Assistant's blueprints are
  for.
- **Template Studio** (0.17.0; the 0.15 studio was removed): Explain (`ui/explain.js`, part `explain`) reads any
  template from Home Assistant's own parse (`functions_board/template_parse`) and renders each step's value (probes; a
  step inside a branch only when it's taken). The studio (`ui/wizard.js`, part `wizard`, owns `_tsw`) is goals first:
  the person's answers make a spec, `lib/tpl/blocks.js` compiles it to Home Assistant's idioms (`tplCompile`) and
  reads it back (`tplDecompile`: candidates from the tree, settled by compiling them to the same text, so a reopened
  helper is never changed by opening it). Home Assistant renders it as it's built (`render_template`, and
  `template/start_preview` on a template helper flow kept open for the preview and given up when the studio closes).
  Saved through the template helper config flow (availability in `additional_options`), kept as `layout.builders[eid]
  = { kind: 'blocks', spec }`; or into an automation with `tplPut` (`lib/tpl/fields.js`). A new goal: its spec and
  compile in `blocks.js`, a preset in `tests/tpl/presets.json` (then `venv314/bin/python tests/tpl/make_parsed.py`),
  its questions in `ui/wizard.js`.
  **Template Studio and Explain, 0.37.0rc2.** *Kept when left*: `_twClosed()` holds an unsaved `tw` in `_twHeld`
  (`tw.saved` set before each `_pageDone`); `_twPage()` gives it back with a toast (`tw_restored`, Start over);
  `tw-open` with no goal shows a held one. *A place found again*: sources carry `path`; `_twPlaceAt(fields, pick)` (by
  path, else the only field with the same template). *Custom Jinja's type* follows the rendered value (`typeAuto` in
  `_twRun`) until the person picks one. *Home Assistant's own elements*: `_twSelBox(name, value, selector, label,
  fallback)` and `_twMountSelectors` (`.selbox.twsel[data-tw-sel]`; `_ensureSelector()` asked once, then a redraw; the
  plain field is the fallback): the template editor (`tw_cstate`, `tw_cavail`, Explain's `.txedbox` through
  `_txEditor`/`_txEditorSet`), entity, label, area and floor pickers, a state selector, the trigger editor
  (`tw_trigs`) and the action editor (`tw-act-steps`). The two rules for Home Assistant's elements hold here too (a
  copy; nothing taken before a pointerdown or keydown in the box). *Explain's look is shared*: `_txAnalyse(tx, live)`
  with `_txSumHtml`, `_txStepsHtml`, `_txTrapsHtml(tx, where)` (`'explain'`, `'studio'`, `'studio-avail'`: literal
  `tx-fix`, `tw-fix`, `tw-fix-a`), `_txNeedsHtml`, `_txWiHtml`; the studio shows it beside Custom Jinja (`exPane`,
  `_twCx`, `_twCxRun`). *What a template needs from a run*: `tplExplain(…, { have })` returns `needs` (run variables
  and unset names); **Use its last run** (`tx-vars-run`: `trace/list`, `trace/get`, the trace's `changed_variables`)
  and **Type them** (`tx-vars-type`). *What if* (`tx-wi-open`, `tx-wi-run`, `WI_MAX` 8): `_sbxTplIf(t, states, vars)`
  renders through the sandbox's stand-ins (`SBX_PRELUDE`, `sbxRewrite`, `fb_s`). *Goals* in `GOAL_GROUPS`; `BETTER`
  names Home Assistant's own helper for a goal (`tw-better` opens `/config/helpers/add?domain=…`, on the `window.open`
  allow-list). *Back to the questions* (`_twMode`): guided at once, the answers applied when `_twRead` gives a spec,
  else `tw_cant_answers`. *Traps* (`lib/tpl/lint.js`): `attr_math`, `default_none`, `map_default` (each with a fix)
  and `last_changed` (a note); `HH_TRAPS` has `attr_math` and `map_default`. A set's attribute, an attribute condition
  and a JSON path don't read back from a bare template (presets marked `"reads": false`). `tests/e2e/regress.test.js`
  "0.37.0 Template Studio on the real one" sets the states it reads (a test before it may have changed them).
- **Tune panel** (0.24.0, `ui/tune.js`, part `tune`, owns `_tune`): a drawer (mode `tune`) over a list of items
  (`_tune.cur = { mode: one | fn, label, items }`; an item `{ key, kind: logic | helper, dom, id, base, draft, ro,
  meta, stale, bp }`). A box's **Tune** tab (`_openTune(n)`, there when `_canTune(n)`): an automation or script (its
  stored config, `config/<dom>/config/<id>`; in a version tab or set up in YAML it's read-only, `ro`), drawn from
  `tuneSteps()` with the version diff's sentences (`trigSummary`, `condSummary`, `actSummary`; a service by its
  translated or humanized name); or a UI helper (`<dom>/list`, `tuneHelperFields`; one in YAML from its state, read
  only). **Tune** in the toolbar (`_openFnTune`, mode `tune` with `fn`; it reads every tunable part): the function's
  pins, `layout.pins = [{ k, sig }]` (shared, cleaned by `cleanLayout`, undone as a layout step), each found again by
  its identity (`sig`, from `stepIdent`: id or alias, else kind and what it acts on, with its branch; never its place
  or values; two alike are unpinnable, `sig: null`). Edits go through `tunePut`/`tuneToggle` only, so an unedited
  config saves byte for byte. Review lists `_tuneChanges` (the panel's own words). Try in sandbox passes every changed
  item as `extra` (a list: a config, a blueprint filled in by `blueprint/substitute`, or a helper as its state with
  `helperAttrs`), with `tune` on the sandbox's state for its ← (`'@fn'` for the function's). Save reads every changed
  item first (any changed elsewhere: `stale`, nothing written), then `rec.saveConfig` or `rec.helper(dom, 'update',
  …)` for each, one `_history` step. Unsaved drafts are kept per entity in `_tune.drafts`. `_tuneRefresh()` (from
  `_configChanged`) follows what's stored. Not in it on purpose: adding, moving or deleting steps, YAML.
  **Sentences with knobs** (0.37.0, the Tune rework, in place of 0.29.0's Quick Tune: the values worth tuning, the
  folds, a component's Configure screen and a switch on every step are gone). In `lib/tune.js`: `tuneOffered(f)` is
  what Tune shows without being asked (a duration, a number, a time, a setting); `tuneRank`/`tuneMain(rows, n)` are a
  part's main values (how long first: what it does, then what starts it, then what it checks; then thresholds, times
  of day, levels, other numbers); `tuneUnit(f, node, unitOf)` (the sensor's own on a threshold, % , s on a fade, K);
  `durOne(secs)` (a duration as one number and a unit, else null); `tuneLine(r, shown, o)` is a step as a sentence
  with `TUNE_SLOT<i>TUNE_SLOT` where `r.fields[i]`'s control goes (a sentence of its own only when it holds a control;
  a value not shown is said in words, `o.text`; a step with an alias keeps its name), `tuneLineParts` its words and
  places. An action's data gives text fields too (never `DATA_TARGETS`). In `ui/tune.js`: `_tuneModel`'s fields carry
  `r` (their step); `_tuneShows(t, label)` is what a component's Tune shows (offered, pinned, added from "not listed":
  `S.extra`, by component, the paths added while the page is open; or changed); `_tuneLineHtml(t, r, { shown, off,
  pins, label, broken })` draws a step (`.tline` with `data-key` its path and `data-hk` the box it names, `.tlt`, each
  control `.tk` with `data-fp` inside `.tkp`; the line's one pin its last child, see "One pin a line" below; `.quiet`
  with nothing to tune, `.off` switched off); `_tuneKnob` (a duration is `.tdur.tdone` with `[data-u="n"]` and
  `[data-u="unit"]`, or `[data-u="h|m|s"]` when it needs them; a time to the minute unless it has seconds);
  `_tunePinBtn` (`tune-pin`, `aria-pressed`; off with the reason for two steps alike); `_tuneStepMenu` (`tune-step`:
  `tune-on`, `tune-tpl`, `tune-rep`, `tune-mkset`, `tune-unset`, each closing the menu); `_tuneAddMenu`/`_tuneAddVal`
  (`tune-add`, `tune-add-val`). A value with no step (a blueprint's input, a helper's setting, the name) is
  `_tuneField(…, pin)`, a labelled row. A value's edit goes through `tunePut`/`tuneToggle` only.
  **Edit** (0.37.0: what people see is called Edit; the code still says tune. The box's head action that opens Home
  Assistant's editor is **Open in Home Assistant**, `open_in_ha`, no longer primary, its icon alone on a narrow board
  (`.fbb-ha`); `_editOrOpen` (double-click, Enter) opens `_openTune` for an automation or script, a builder's script
  its builder). **A step opens as Home Assistant's own editor, in place** (`lib/steps.js`, pure: `STEP_SELECTOR`
  (`ha-selector` with `{ trigger: {} }`, `{ condition: {} }`, `{ action: {} }`, which each edit a list),
  `stepTake(cfg, path, sec)` (the step as a list of one; a bare-string template condition written out, since the
  editor draws no row for the bare string), `stepPut(draft, base, path, list)` (one back replaces, none deletes,
  several are put in; a step written without a list stays so while it is one), `stepAdd`, `stepMove`/`stepCanMove`,
  `stepSame` (the same step, or that bare template written out: no edit)). In `ui/tune.js`: `_tune.open` (item key →
  the paths open), `tune-st-open` (`_tuneStepToggle`; the line's `.topen` arrow, **Done** under the open step, Home
  Assistant's own arrow via `expanded-changed`), `_tuneStepHtml` (`.tstep`, `.selbox.tstepbox[data-step="key|path|
  sec"]`), `_tuneMount` → `_tuneStepReady` (`_ensureSelector`, then the editor's words: `hass.loadFragmentTranslation
  ('config')` and `loadBackendTranslation` for `STEP_WORDS`) → `_tuneStepMount`/`_tuneAddMount` through `_tuneSelIn`
  (the selector kept while its box stands for the same step; `morph` keeps a mounted selector in a `.selbox`).
  **Rules the tests hold**: the editor is handed **a copy** and its answer is kept as **a copy** (`copy()`: Home
  Assistant's editors change what they're handed, and what they answered with, in place; an action gets `data: {}`
  when its row opens, which once made Save say "Changed somewhere else since"); **nothing it says before a pointerdown
  or keydown inside its box is an edit** (`box._fbTouched`: on opening a step it fills an action's defaults, moves an
  MQTT topic under `options`, writes a bare template out); one step back keeps the editor as it is (`_tuneFoot` only),
  none or several redraw (`_tune.open` and `extra` of that item cleared: they are kept by place). `_tuneRowOpen` is
  the one place that reaches into Home Assistant's elements (it opens the row's `ha-expansion-panel`; if that changes,
  the row starts closed). Under each section `.selbox.taddbox[data-add]` is the same selector handed `[]`: Home
  Assistant's own Add button and dialog; what it makes is `stepAdd`ed and opened. The step's menu: `tune-st-open`,
  `tune-st-up`, `tune-st-down`, `tune-st-dup`, `tune-st-del` (`_tuneStepDo`). Review (`_tuneChanges`): values changed
  in place keep the panel's words; any other change is said by `diffConfigs` (Versions' sentences; only "other
  changed" left: `tune_rv_order`). **A step pinned whole** is a pin whose `sig` is the row's (no `#`): `_tuneStepSigs`
  (only a step alone in its identity can be pinned), `_tuneFnSteps(c)`, `_tuneModHtml` (`.tmod` in the function's
  panel: its line, or its editor), and **a pin follows its step**: `_tuneRekey(t, from, to)` rewrites the layout's
  pins (the step's and its values', by prefix) when an edit changes the row's `sig`, `t.rekeys` puts them back on
  Discard and is a `rec.note` in the save's step. The function's panel also has **Find** (`.tfindq`, `_tuneFindHtml`,
  `FIND_MAX` 12, `S.findq`) and **drag** (`.tpinw[data-pin]` with `.tgrip`, `_tuneDragOn`/`_tuneDragStart`,
  `_tunePinDrop`: one layout step, the group of where it lands). Real Home Assistant: `tests/e2e/regress.test.js`
  "0.37.0 Edit" (the editor's labels, every step of the diff corpus opened and left alone says only its known
  housekeeping, an edit saved and run). **MQTT triggers in two forms**: Home Assistant's editor writes an MQTT
  trigger's settings under `options` since 2026.12 (core runs that and the flat form); `trigFlat(t)` in
  `lib/constants.js` reads either flat (one copy per trigger, the same each time) and is what `analyze()`, the
  sandbox's `_asTrigs`, `trigSummary`/`trigKey` and `stepIdent` read a topic through. Read a trigger's `topic` through
  it, never straight off the node.
  **The rest of Edit** (0.37.0b10). *Settings*: what has no step of its own is always shown (`_tuneShows`: a
  blueprint's inputs, a helper's settings, and the part's name, description and run mode under `.tsets` after the
  steps); `tuneSteps` adds `max` (dflt 10, no key written for 10) with queued or parallel, and a script's `icon`
  (`kind: 'bp'` with `selector: { icon: {} }`, no `name`; cleared in the picker it is no key). *A step dragged*:
  `.tline.drags[data-drag="key|list path"][data-di]` with `.tsgrip` when `stepCanDrag`; `_tuneDragStart` serves pins
  and steps (a step only among lines of the same `data-drag`); `_tuneStepDrop` → `stepMoveTo(draft, base, path, to)`.
  *A blueprint automation*: `_tuneBpDone(t)` (`S.bpd`: `blueprint/substitute` for the draft's inputs, optional; read
  again 700 ms after an input changes), `_tuneBpHtml` (`.tbpd`: What it does, read-only lines with `nomenu`), Take
  control (`tune-bp-ask` then `tune-bp-take`, `S.take`; `_tuneBpTake`: one `_apply` write over `t.base` of the
  substituted config with the draft's id, alias and description, `use_blueprint` gone; then the item is read again).
  *Helpers*: a UI helper's `icon` (`tuneHelperFields`); **a setup-flow helper** is an item of kind `entry`
  (`_tuneEntryOf(n)`: a registry entry with `config_entry_id` on a `HELPER_PLATFORMS` platform whose domain isn't in
  `HELPER_TUNE`; `_tuneItem` opens its options flow through the gateway, keeps `schema`, `step` and
  `flowValues(schema).values` as `base`, and gives the flow up; a menu or an empty form is `why: 'pages'`). Its panel
  is Home Assistant's own `ha-form` (`.selbox.tformbox[data-form]`, `_tuneFormReady` loads the integration's
  `options`, `config` and `selector` translations, `_tuneFormMount` sets `schema`, `data`, `computeLabel`,
  `computeHelper`, `localizeValue`); saved as `{ entry, to, on }` through `applyChanges`; no Try in sandbox, no pins,
  and not read by the function's panel (`_openFnTune` leaves `_tuneEntryOf` nodes out: each read opens a flow).
  **Every Home Assistant element Edit mounts goes through `_tuneSelIn(box, what, selector, onValue, name)`**: kept
  while its box stands for the same thing, handed a `copy()`, its answers kept as copies, and nothing it says before a
  pointerdown or keydown in its box taken (`box._fbTouched`). A blueprint input's picker too. The head action that
  opens Home Assistant's editor or dialog reads `open_in_ha_short` ("Home Assistant") with `open_in_ha` as its title
  and `aria-label` (`.fbb-ha`, never primary) whenever the box has an Edit tab, a helper's `edit` included;
  `_editOrOpen` opens `_openTune` for any `_canTune` box but a builder's script.
  **One pin a line** (0.37.0rc2). `_tuneLineHtml` ends every line with `_tuneLinePin(t, r, fs, label, plain, only)`
  (`.tline > .tpin`, after `.tmore`; none inside `.tlt`). `_tunePinTargets`: each value the line shows that has a
  `sig`; and the step itself when the line shows no value or more than one, or the step is pinned already. One target:
  `tune-pin` with `aria-pressed`. More: `tune-pins` (`aria-haspopup="menu"`, `data-p` the row's path, `data-s` the
  sigs as JSON; `.on` while any is pinned) → `_tunePinsMenu`, whose items are `tune-st-pin` with `data-sig` (and
  `data-p`, so `_tunePin` puts the focus back on the line's button). None: the pin is off with `tune_cfg_twins`.
  `o.pin`: `'step'` (a pinned step's own line in the function's panel, and the open step's foot, `.tstepft > .tpin`
  after Done), `'values'` (a pinned value's line). A value with no step keeps `_tunePinBtn` in its row (`_tuneField`).
  "Pin this step" is not in the step's menu.
  **Hide suggestions** (0.37.0rc2): the function's panel lists `restAll` (each unpinned part's main values) under
  `.tsugh` (its heading with `tune-sug`, `aria-pressed` while hidden); `_flt(label).tunesug` (per person, per
  function, shown unless set false) through `_setFlt`; hidden, only the pins and Find show, and the lead says so
  (`tune_fn_lead_hid`, `tune_fn_lead_none_hid`).
- **Pause, Resume and Partly on** (0.37.0rc2; the integration's to do since 0.38.0). The toolbar's button goes by
  `onState(now, pause, ref)` (`lib/home.js`; the same rule as the Status entity's `status_of`,
  `tests/shared/status.json`): `now` is `{ id: on }` for the function's automations, `pause` the integration's word
  (`functions_board/pause_state`, `_pauses`, `_pauseOf`), `ref` what the reference version says (`snapOn`). States:
  `on`, `paused` (it has a hold), `saved` (on and off exactly as `ref`), `partly`. `_pauseMode`: `pause` for `on` and
  for `saved` with some on; `resume` for `paused`; else `menu` (the button reads **Partly on** or **All off**):
  `on-all`, `on-ref`, `on-pause`, `on-save`. `_onDo` asks the engine for each (`functions_board/fn_onoff`), which
  answers what it did and an `op`; `_onStep(op, …)` is its undo step: the engine takes it back or does it again
  (`fn_onoff_check`, `fn_onoff_back`), only what is still as it was left. **The reference version** is the one the
  function was last saved as or made active from, else the newest: read only once some automation is off
  (`_onRefLoad`, `_onRef`), dropped by `_onRefDrop(label)`. A version keeps which automations are on (`items[k].on`);
  a fingerprint doesn't count it, so turning one on or off never makes the function "changed". The count beside the
  name is `_offChip`. **The function's Tune** (0.31.0 the function editor; 0.37.0 never empty): `_tuneDrawFn` draws
  **Pinned** (`_tuneValHtml`: a step's value as its sentence with that one control, its pin pressed) in its groups,
  then **From the other parts**: each part with nothing pinned, its main values (`_tuneMainOf`, `TUNE_MAIN` 4; a part
  set up in YAML is left to its own Tune), each with a pin. Pins carry `g` (a group) and `link` (pins with one link id
  are one control); `layout.panel = { groups: [{ id, name }], presets: [{ id, name, vals: [{ k, sig, v }] }] }`
  (`cleanPanel`, `cleanPins`; in `_snap` and `_layoutStep`; every change through `_tunePanelEdit`, a layout step,
  which drops a link left with one pin and a group that's gone). `panelBuckets` orders it (groups, then Other values;
  with none, a heading per component); `linkSets`, `tuneKindOf` (what may link), `tuneNorm`/`tuneSame`/`tuneLike` (one
  value in one form, written back in each place's own: `_tuneLinkSet`). Out of step: a linked set's values differ
  (`tune-link-same`). Presets: values kept normalized; Apply (`_tunePresetApply`) puts them into the drafts, so Try,
  Review and Save are as ever, and the Save step is named for the preset while the values still match it (`S.preset`,
  `presetMatch`). **Arrange** (was Configure; `S.cfg`, `_tuneDrawFnCfg`, `.tfcfg`, back `tune-cfg-back`): groups, each
  value's order (`tune-up`, `tune-down` within its heading), name (`.tpname`), group (a linked set moves together) and
  link, Unpin all, and Add values (any value of a part, listed or not). It names a value by `_tuneSay(t, x)`: its
  sentence with the value in brackets. **Make this a setting** (0.32.0, `lib/setting.js`): `settingPlan(f)` says where
  Home Assistant takes a helper (checked against its own schemas: numeric_state above/below and time at/after/before
  name an input_number or input_datetime; for, delay, timeout, a repeat's count and an action's data numbers read one
  through a template); `settingRef` writes the reference (`{{ states('input_number.x') | float(<old>) * 60 }}`,
  falling back to the old value), `settingOf` reads one back (a helper named there, or exactly the board's template),
  so `tuneSteps` makes it a field of kind `setting` with the same `sig` (its pin stays). **Make … a setting**
  (`tune-mkset`: in the step's menu, or the knob `.tmkb` on a linked control) opens `S.mk` (`_tuneDrawMk`: the places,
  the helper's name and range; `_tuneMkTry` passes the configs and the helper as a state to the sandbox and comes back
  through `S.keepMk`); `_tuneMkApply`: `rec.helper(create)`, then on that helper as a target (`rec.made`) its value
  (`rec.setValue`) and its label (`_label(t, …, rec)`), each config saved; one step (0.37.1b6, one undo path: Tune
  calls no service itself). A setting's control (`_tuneSetField`, `.tlive`) is the helper's state, set on change
  (`_tuneLive`: `rec.setValue`, a step of its own). `_tuneUnset` writes `settingFixed` back (one step), then offers
  the board's own Delete when the uses engine finds nothing else using the helper (the Recorder can't take back a
  helper's deletion). `tests/diff` holds a threshold read from an input_number to Home Assistant's core;
  `tests/e2e/regress.test.js` 0.32.0 has Home Assistant take every form and run on the helpers' values.
- **Home health** (0.25.0, `ui/health.js`, part `health`, owns `_hh`; the page `/-/health`, in the left column): the
  whole home where Problems is one function. `_usesRead({ dash })` in core reads every automation's and script's
  config, resolves targets, asks what derived helpers read (`functions_board/sources`), takes the Node-RED groups last
  read and (with `dash`) every dashboard's config (`_readDashboards`, read only, as Replace reads them), and builds
  the uses engine's index (`buildUses`, `lib/uses.js`; Where used is built on it too). On that: conflicts
  (`findConflicts`: opposite commands or different values on one entity from two automations sharing a cause,
  `causesOf`: a trigger's entity or event with its To states, or a time; a function's own are its Problems as
  `x_conflict`, worth a look, via `_fnConflicts` in core), helpers nothing uses (`findOrphans` over `ORPHAN_DOMAINS`),
  configuration (`findConfigIssues`, plus `findProblems`' errors for automations outside any function,
  `_probCtx(null)`), runs (`findRunIssues` on `trace/list`). Check every function (`_hhRun`) runs each function's
  saved checks through `_runChecks` one after another (never a second engine), with progress, Cancel after the
  function in hand (`run.stop`), and keeps `_data.ui.healthRun` (`at`, `ha` version, `failed`) only when it finished;
  `_hhStale()` marks the Tools button when Home Assistant's version has changed since. The words never say something
  is safe to remove. A row's ⋮ (`_hhMoreBtn`) is a menu above the dialog (`overmodal`). 0.34.0: `findLogicIssues` (a
  state an entity is never in, from `FIXED_STATES` in `lib/states.js`, generated from Home Assistant's own enums by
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
- **Templates not true in a while** (0.37.0): `tplwatch.py` (`TemplateWatch`, `.storage/functions_board.tplwatch`
  through `Kept`): it only listens (a template binary sensor turning on, `automation_triggered` whose `source` ends "
  via template"; a look at which there are 10 s after a registry change or an automation reload; one removed from the
  registry is let go at once and one renamed keeps its times, `_on_registry`), keeps `since`, `sensors {first, on}`,
  `autos {first, fired}` and the shared `dismissed {key: {level, sig, at}}`, writes at most every 30 s, and is in the
  diagnostics as counts only. `functions_board/template_watch` and `/template_watch_dismiss` (a `tplwatch` notice to
  other boards). `lib/tpltrue.js` is the rule, pure: `notTrueLevel` (existed for the window; watched for it, or for a
  week the recorder has rows), `notTrue(items, dismissed, now)` (a week's dismissal stands until a month, a month's
  until `sig` changes), `templateTriggers`, `lastOnFrom`, `tplSig`. `ui/health.js` `_hhTrueRead(logic, live)` gathers
  the items: the listener's times moved to the browser's clock, the recorder's week for the sensors, `last_triggered`
  for an automation only templates start, the logbook's runs "via template" for one with other triggers that ran this
  week; kept in `_hhTrueKept` for Problems (`_hhTruePrime`, `_hhTrueOf(label)`, the `.ptrue` section under the quiet
  automations). Rows `tt-explain`, `tt-dismiss`, `tt-back`. An integration from before this (updated, not restarted)
  has no such command: the part says to restart. They count in the Templates tab's number; Home's light look reads
  them too and, until the traps are read, Home counts them by themselves (`healthCounts`' `truth`, `home_n_true`). A
  section's word in the page's address is `HEALTH_ADDR` (`/-/health/conflicts`), read back by `healthTabOf`, never the
  short key.
- **A version's tab** (0.38.1): what may be clicked on it is `VER_OK_ACTS` (`lib/constants.js`), a list of action names: a
  button renamed or added that only looks goes in it, and a static rule holds every name in it to a button there is (0.37
  renamed the toolbar's and the panel's, and all of them said "switch to the Now tab"). A page is about the home as it is:
  `_showPage` leaves the tab (`_verLeave`), and whatever reads for a tab looks again that it is still the one showing.
  Its banner (`_verStand`: active, and what differs) follows a change through `_verStandSoon`.
- **Why?** (0.26.0, `ui/cause.js`, part `cause`, owns `_cz`; a box's More and History's `dbg-why`, drawer mode
  `cause`, part of the History lens with a ← back to it; named apart from History's "why did or didn't it run",
  `_renderWhy`): a box's changes (or runs) of the last 24 hours from `logbook/get_events`, the one picked followed
  back by `causeChain` (`lib/cause.js`). What a real logbook writes, and the chain rests on (read from the test home;
  `tests/e2e/tools.test.js` 0.26.0 holds it): **a state change's row has no context id of its own**, only its origin
  (`context_event_type`, `context_entity_id`, `context_name`, `context_source`, `context_user_id`,
  `context_domain`/`context_service`); a run's row (`domain` automation | script, `item_id`, `run_id`, `source`) has
  its own origin the same way. So: a change ← its origin's run (that automation's latest run at or before the change)
  ← what triggered it (the kept trace's trigger, else `source`) ← that entity's change just before ← … to a person, a
  device, a time or an event, `WHY_DEPTH` steps at most. A step's actions: its trace at that run (`?run_id=`), its
  function. A button's data must not be `data-run` (the Runs list's rows; `_onClick` takes it first). Stepping
  (0.37.0): `_cz.step` (0 the change asked about), `_causeGo(dir)`, `_causeAt(i)`, `_causeShow()` lights what led to
  the step picked at once; a step's actions are in `.czacts` under it only while it is picked.
- **Impact Preview** (0.27.0, `lib/impact.js`; core's `_impactRead(dash)`, `_impactFor(read, ids, skip)`,
  `_impactWho`, `_impactHtml`, `_fnsOfKey`): the delete dialogs, Versions' Make active and Tune's Review all ask the
  uses engine (`_usesRead`) now; 0.11.0's `_usedBy` and `_outsideUses` are gone. Deleting a function with its items
  keeps a piece that something of `KEEP_KINDS` outside it uses (`_sharedWhy(p, label, mine, imp)`); one only a
  dashboard shows (`ASK_KINDS`) is listed unticked with `p.ask` (the maintainer's call). Deleting an item lists what
  uses it, also when the board can't delete it (YAML: "when you delete it there"). Versions reads without dashboards,
  as before.
- **Labels** (0.36.0, `lib/labels.js`, `ui/labels.js`, part `labels`, owns `_lm`; the page `/-/labels`): `labelUsage`
  (every label's holders by `LABEL_KINDS`, from the registries the board holds), `labelsAlike` (`labelKey`: case,
  spaces, punctuation and a plural's s aside). Views `list` | `one` (holders with ticks,
  Home Assistant's target picker to add) | `merge`. Every change through a recorder (`_lmWrite`: the gateway's
  `ready('labels')`, then one step). The Recorder takes back a label's delete (`registry('label',
  'delete')`: made again with its fields, and `this.ids` maps the old id to the new one for every labels list in the
  change set, so a merge's relabels undo onto it). A function's label is never merged away or deleted there. 0.36.1 (a
  bug hunt): `_lmFnState` (on the list, or hidden with a layout, checks or versions: protected alike); `_lmCheck`
  before a merge or a delete (the `del` view): `labelRefs` (a target, a template naming its id or name, a dashboard)
  from `_usesRead({ dash })`, refused while any, or while a config or the versions couldn't be read (`_lmBlock`), and
  read again just before (`_lmReady`); every label change is `Recorder.relabel(reg, id, add, remove)` (applied from a
  fresh read each time, undo and redo too); the Recorder deletes a label only through `_labelFree` (nothing has it,
  its fields as they were); `_lmWrite(text, n, fn)` says a part done (`lm_part`); no area gets a function's label
  (`lm_add_area_fn`).

- **What the weekly run found on the rebuild** (after 0.37.0rc2). *In the board*: `morphAttrs(old, nu, focused)` keeps
  the `tabindex` of the element that has the focus (the drawer's title is made focusable to take it; drawn again it
  lost that, and the focus went nowhere when Edit opened on a config that had to be read). `_readConfig` notes a piece
  read before it had a state (`_noState`); `_cfgSeen(id)` (from `_liveConfig`, and `_cfgLate` on the states' tick)
  makes that answer stale once the state is there: the store kept "no config" a minute otherwise. Home's `_looseRead`
  keeps the key from when its read began (`job.key` from `_loosePrime`), so what was made meanwhile is read again. A
  step's line carries every entity it names in `data-hk`; which is a box is settled on hover. *In the tests*:
  `restore()` in `tests/e2e/ha-api.js` gives an entity renamed by a test its entity id back (`reg.entIds`, by the
  registry's own id): without it every suite after 0.20.1's rename case failed on the weekly's one Home Assistant.
  `tests/mutants.js` starts a fresh Home Assistant for a real-Home Assistant mutant under `custom_components/`
  (`served(m)`), and another after it: Home Assistant serves the board from a copy made at start, so such a mutant was
  never on the page. The leak suite's `mine` matches `/fb/` (the fake's path for the board's modules). **Run the
  weekly jobs on a long-lived branch before releasing from it**: Actions → Weekly → Run workflow → the branch, one job
  at a time (`minimum`, `beta`, `mutants`, `strict`, `jitter`; not `pictures`, which overwrites `readme-pictures`).
  **After renaming a check, run the mutants that name it** (`node tests/mutants.js '<pattern>'`): a stale `expect` is
  only found by the weekly run. A check that reads the page right after a state changes waits for the page (`until`),
  since under jitter the draw comes later.

- **What the hardening round changed in the tools** (0.37.1 and 0.37.2). *Saved checks* (`runCheck`): a check is
  unsure, saying why, when it reads a state it didn't capture (run a second time with that state turned the other
  way, an outcome that differs is `uncaptured`; the first change of an uncaptured state a trigger listens to is
  unsure whatever it is), holds a step or expectation this board doesn't know, or a value too long to keep; a check
  saved from a run captures what the run read off the board too; the integration stores no check without steps or
  expectations. *Replay from history* starts only from what the recorder shows (no row at the start: unknown, and
  its first row is a change; a row within the first second is a change; a run told by its own `last_triggered`),
  says what has no rows and doesn't compare it, and says agreement on what was recorded only part way as that.
  *Templates not true in a while* (`tplwatch.py`): a heartbeat (`beat`, hourly) and the stretches nobody listened
  (`gaps`); when a sensor went off; the template mark the board last saw and when its clock restarted (an edit, an
  automation on again); a window with more than a tenth unwatched isn't judged, and the recorder's week counts only
  when its rows reach the week's start. *Coverage that decides destructive actions*: `functions_board/sources` names
  the helpers it couldn't look into (`unread`), and a read with any is incomplete, so nothing is called unused or
  unshared on a guess; Replace asks about every helper 500 at a time. *On and off*: an unavailable automation is
  neither (left out of the count and of Pause and Resume, and said apart); an automation added since the version
  and off makes the function Partly on. *History's chain* takes the newest cause at or before what it led to, one a
  moment after only when there is none (said as probably). *Home health* leaves out what can't run: automations and
  scripts disabled in the registry are read (what they use counts as used) but `dormant`. *Edit*: a changed step's
  pins follow it and are written with the save in every function pinning it, presets included; a step's areas,
  floors, labels and target devices are part of what it is (`stepIdent`; a pin made before is carried over); only a
  list is an answer from Home Assistant's step editor. *Replace*: **Choose places…** lists every place an item uses
  the old one, to keep some (a choice that makes two keys one with different values isn't taken); done in part, the
  board's layouts, checks and the old one's labels are left as they are; its Undo and Redo change only what is still
  as they left it. *Elsewhere*: templates render with a time limit (`RENDER_SECS`, in `_renderRaw`: without one Home
  Assistant rendered on its event loop); the layout worker's job has one too (`OFF_LIMIT`, 90 s); snapshots are
  hashed in a worker thread; contrast themes mark what's selected by an outline; `hacs.json`'s minimum Home
  Assistant is the one the weekly run tests (`FB_HA_MIN`, a static rule, with the README and Getting started).
  Template Studio: a save moves the page only while its studio is still the one showing (`_twDone`, 0.37.2), and an
  unsaved studio is held only when not saved and not saving.

## Debug hooks for tests

`board._ortho` (routes, owners, hops, `vert`), `board._sbx.eng` (the sandbox engine and its log), `window.__fbStyle`
(overrides `PROTO()` layout switches), `board._offMode` (the worker: 'auto', 'always', 'never'),
`board.constructor.trace(sink, board)` (calls between parts) and `board.constructor.partOf`, `window.__fbReconnect()`
(the connection coming back), `fake.unknown` (calls the fake didn't know).
