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

## Read first

This file is what everyone needs. The rest is in `docs/dev/`, by what you are about to change:

| Before you touch | Read |
|---|---|
| any part of the board's class, a button, a service, a new part | [structure.md](docs/dev/structure.md) |
| Home, a page, the list, History, the lenses, a panel | [pages-and-panels.md](docs/dev/pages-and-panels.md) |
| anything that writes: gateways, the engine, versions, Undo, snapshots, the board's own data | [changing-home-assistant.md](docs/dev/changing-home-assistant.md) |
| the layout, arrows, bundles, frames, sections | [canvas.md](docs/dev/canvas.md) |
| the sandbox, saved checks | [sandbox.md](docs/dev/sandbox.md) |
| Edit, Compare, recipes, Template Studio | [edit-and-templates.md](docs/dev/edit-and-templates.md) |
| the import, Problems, Pause, Home health, Why?, Labels | [tools.md](docs/dev/tools.md) |
| what 0.38.0's reviews found in any of these | [rules-from-audits.md](docs/dev/rules-from-audits.md) |
| a test, or a check that fails | [testing.md](docs/dev/testing.md) |
| a version, a release, CI, a mutant | [releases.md](docs/dev/releases.md) |
| anything people see | [design.md](docs/design.md) |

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
   for users under `## Unreleased`, and the note in the file of `docs/dev/` it is about.
4. **The map**: after changing which part of the board calls which, `node scripts/gen_registry.js` (see Parts and the
   registry, `docs/dev/structure.md`).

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

**Branches and releases**: a branch and a pull request for every change; merge when every check is green; bump the
version only to release. Read [docs/dev/releases.md](docs/dev/releases.md) before a version changes.

**When a decision is the maintainer's** (a word people will see, what a screen leaves out, anything hard to undo after
release) and they aren't there to ask: take the most reasonable reading, build it so it is cheap to change, and write
down what was chosen and why for them to review. Don't stop the work to wait, and don't decide silently.

## Where things are

- `custom_components/functions_board/`: the integration. By what the modules are for:
  - **set-up and what is kept**: `__init__.py` (panel, hashed static path `/functions_board_static_v/<digest>/`, served
    from a copy of `frontend/` in `.cache/functions_board/<digest>` (with a gzipped copy beside each module, 0.37.1b3,
    which Home Assistant's server sends a browser that takes it) so an update before the restart never mixes modules, and the page and its worker each sent as one file (`joined.py`:
    the forms an import or export may take are in `docs/dev/structure.md`), plus
    unversioned `/functions_board_static/` fallback, optional lazy dashboard card loader, the board's store with its
    migration `_migrate_board`, and `BoardData`, which holds every service below), `config_flow.py` (its options: the
    dashboard card, and 0.37.1b4's `on_delete`: `keep`, the default, or `delete`, which `async_remove_entry` carries out
    with `storage.remove_all` and the cache copy of the page's files; once deleted, the commands that change the board's
    data answer `not_set_up`), `storage.py` (`Kept`: every store the integration keeps; a write that fails is
    `WriteFailed`; 0.37.2: `close()` and `remove_all`), `const.py`.
  - **the engine** (0.38.0; `docs/dev/changing-home-assistant.md`): `reader.py` (`Reader`, strict reads), `identity.py` (who a saved
    thing is now), `uses.py` (who uses what, who changes what), `prints.py` (fingerprints), `engine.py` (the put-back
    engine: `plan`, `apply`), `switching.py` (`Switch`: saving a version, parking; made of
    `version_plan.py` (what it would change), `version_apply.py` (made active), `version_check.py` (read again after),
    `deletes.py` (one piece deleted, and made again), `onoff.py` (Pause, on and off), with `version_rules.py`), `putback.py` (`PutBack`: a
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
- `custom_components/functions_board/frontend/`: native zero-build ES modules (no bundler, no runtime dependencies; the integration joins
  them into one file as it serves them):
  - `functions-board.js`: the thin entrypoint. It mixes the UI parts onto `FunctionsBoard` (`ui/mix.js`: `mixParts`,
    and `traceParts`, the trace), registers `<functions-board>` or hands off to `card-loader.js` via
    `<functions-board-app>`, registers `window.customCards`. `card-loader.js` is the ~3 KB admin-gated lazy loader for
    `CONF_CARD`.
  - `board-core.js` (`class FunctionsBoard extends HTMLElement`, `part: core`: the shared state, the start, the drawer) and
    `ui/*.js`, one module per part. Core's own work by what it does: `pages`, `model` (the function read), `layout`,
    `drawing`, `frames`, `onoff` (Pause, on and off), `view` (pointer, keys, zoom), `items` (what a box's buttons do),
    `undo`, `removal` (deleting, and what uses a thing), `groups` (what the import offers). What a person opens:
    `list`, `functions`, `manager`, `problems`, `tools`, `debug`, `arrows`, `sandbox`, `builders`, `explain`,
    `wizard`, `versions`, `nodered`, `diagnostics`, `replace`, `snaps`, `tune`, `health`, `cause`, `sections`,
    `labels`, `parked`, `blueprints`, `compare`, `home`, `outline`, `timeline`, `inspector`. `tune`, `wizard` and `sandbox` are in
    several files: `ui/<part>.js` and the ones it joins from `ui/<part>/`.
  - `lib/`: pure functions and the services, loaded directly in Node via `tests/lib/board-lib.js` (which returns
    everything `lib/index.js` exports). By what they are for:
    - **the map**: `registry.js` (`PARTS`, `CORE`, `USES`, `LIBS`, `SERVICES`: what every part owns, offers and uses;
      nothing loads it in the browser) and `runtime.js` (`actionMap`, `addMethods`, `joinPart`).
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
      now), `wiring.js` (`analyze`, `findProblems`, `findQuietAutomations`, `markProblems`,
      `layered`, `findFunctions`, `nrGroups`), `uses.js` (`buildUses`), `health.js`, `states.js` and `attrs.js`
      (generated from Home Assistant), `cause.js` (`causeChain`), `impact.js` (`impactOf`), `labels.js`, `tpltrue.js`,
      `replace.js`.
    - **the canvas**: `geometry.js` (`arrowGeo`, `orthoAll`, `focusSet`, `setCurved`, `setStyle`), `frames.js`,
      `bundles.js`, `connectors.js`, `sections.js`, `clean.js` (`cleanLayout`).
    - **the tools**: `sandbox/` (`engine.js`: `class Sandbox`, with `engine_*.js`; `checks.js`: `cleanCheck`, `runCheck`;
      `rules.js`: what a check holds a whole run to; `compare.js`: an edit against what is saved;
      the rest in `docs/dev/sandbox.md`), `tune.js`, `steps.js` and `setting.js` (Edit: values in place, a step in Home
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
  `gen_registry.js` (the registry's log; `--check`, `--prune`), `gen_sandbox_triggers.py` (`docs/dev/sandbox.md`),
  `gen_entity_states.py` and `gen_entity_attrs.py` (Home health's facts about Home Assistant; `--check` weekly),
  `gen_template_catalog.py`, `gen_blueprints.py`, `compare-builds.js` (every function built with the installed board
  and a new one, side by side), `demo_requirements.py` (what `setup.sh` installs before Home Assistant first starts).
- `README.md` is the short version (what it does, install, a quick tour, what it changes, questions, feedback). `docs/dev/` is the
  notes for working on the board, like this file. The documentation is `docs/` (0.33.0): `docs/README.md` is its index; a page per part of the board (`getting-started`,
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
- **Issues** use the forms in `.github/ISSUE_TEMPLATE` (they ask for versions and an anonymised diagnostics file).
- **Decided words** (0.37.0): the lenses are Now, History, Sandbox, Versions; a function is shown as Board or List; a
  box's tabs are Overview, Edit (the code's `tune`), History, Uses; the function's are Edit, Problems, Checks; Tune's
  layout screen is Arrange; the import is Sort into functions.
