# Functions Board: notes for working on it

A Home Assistant custom integration that shows each "function" of a home (a label grouping automations, scripts,
helpers and devices) as a board of boxes and arrows, and as a list, with tools to edit it, see what happened, try it in
a sandbox, hold it to saved checks and rules, keep versions, see how functions depend on each other, and look after the
whole home. Published through HACS. Read this before changing anything.

**Where the project stands** (bring this up to date with each round of pre-releases and each release).

- **Released: 0.39.3, on `main`.** 0.37 was the GUI rebuild (pages and Home, a function as a list, one timeline, the
  panel, big functions laid out off the page, Edit as sentences, the registry) and the hardening after it. 0.38 is Home
  Assistant's side: one engine in the integration that versions, Put back and deletes run on, each function a device
  with entities, actions and blueprints, and no modes.
  0.39: Compare, rules, Explore, the Map, what isn't as usual,
  edits in History, what each automation did day by day, merging functions. Then a round for each outside review: b8
  (usability), b9 (saved work is changed in one place, and answers say what they are of), b10 (one way to go anywhere
  and back, and what needs you first), b11 (answers say what they rest on), b12 (Explore on a full function over a
  slow connection; the causes b11 fixed, gone through one by one), b13 (what a value means is part of it: its unit, scale,
  rounding and time zone), b14 (an answer goes by the thing itself, not by what stands in for it), b15 (the
  same, asked of b14's own fixes: a thing is measured where it is), b16 (what lay behind them all: **the sandbox is Home Assistant's own core**, run sealed off in a process of its own, where it was a copy written by hand; **one
  place says what came of a run**, the judge; whether an answer stands is one machine; a scenario starts from all it says it does, or says what it hasn't, and what led up to it is played too; and a strong word has evidence of its own). b17: Explore starts with nothing under way, and the sandbox knows from Home Assistant's traces where a run is; every version has short release notes of its own (`docs/releases/`). b14 and b15 weren't published.
  0.39.2: a function's edits are one draft, deleted pieces too, kept until Deploy (`docs/dev/edit-and-templates.md`, "One draft, then Deploy"); Compare and the sandbox go by it, template helpers included.
  0.39.3: what isn't known counts only where it can reach (`unknownReach`), what Home Assistant never records is known by one rule (`Home.made`, `Home.untold`), and nothing waits for the recorder about the past.
- **The project is in maintenance:** fix what's found, keep up with Home Assistant, and add a feature only
  when it brings real value and comes fully tested. Keep test rounds lean: the checks a change needs, run once, not
  round after round.

## Read first

This file is what everyone needs. The rest is in `docs/dev/`, by what you are about to change:

| Before you touch | Read |
|---|---|
| any part of the board's class, a button, a service, a new part, an answer the board works out and shows | [structure.md](docs/dev/structure.md) |
| Home, a page, the list, History, the lenses, a panel, going somewhere and back, how a result is drawn | [pages-and-panels.md](docs/dev/pages-and-panels.md) |
| anything that writes: gateways, the engine, versions, Undo, snapshots, merging, the board's own data | [changing-home-assistant.md](docs/dev/changing-home-assistant.md) |
| the layout, arrows (the Map's too), bundles, frames, sections | [canvas.md](docs/dev/canvas.md) |
| the sandbox, saved checks, rules, Explore, variations, replays, what a run was given | [sandbox.md](docs/dev/sandbox.md) |
| Edit, Compare, recipes, Template Studio | [edit-and-templates.md](docs/dev/edit-and-templates.md) |
| the import, Problems, Pause, Home health, conflicts, the Map, runs and days, Not as usual, Why?, Labels | [tools.md](docs/dev/tools.md) |
| what reviews and audits found in any of these, and the rule each left | [rules-from-audits.md](docs/dev/rules-from-audits.md) |
| a test, or a check that fails | [testing.md](docs/dev/testing.md) |
| a version, a release, CI, a mutant | [releases.md](docs/dev/releases.md) |
| anything people see | [design.md](docs/design.md) |

## How to work here

**The loop for any change.** A branch, the change, then with it in the same pull request:

1. **A test**, in the lowest layer that can make it fail: a check in the Node suite of the library module changed, or
   a backend test of the engine's; what a person sees that needs only the board, in the file of its feature
   (`tests/board/<feature>.test.js`, its name starting with the version it ships in); what goes from the page into the
   integration and back (a pause, a version, put back, a delete), in `tests/core/<feature>.test.js`, on Home Assistant's
   own core; what only a running Home Assistant can show, in `tests/e2e/`. Where the page and the integration must
   answer alike, the cases are one file in `tests/shared/`, read by a test on each side.
2. **A mutant** for each check (`tests/mutants.json`): the break made by hand to see the check fail, written down. Run
   it: `node tests/mutants.js '<a pattern on the mutants' names>'`. A mutant passes only when the check it *names*
   fails, so a test must fail that check, not crash before it: read from the page with guards (`x && x.value`), and
   remember `until()` hands back the last falsy value at its time limit rather than throwing. A check renamed is
   renamed in its mutants too.
3. **The docs**: the feature's page in `docs/` (and a help link to it where it's opened), a CHANGELOG entry written
   for users under `## Unreleased`, the note in the file of `docs/dev/` it is about, and for a new module its line
   under "Where things are" below.
4. **The map**: after changing which part of the board calls which, `node scripts/gen_registry.js` (see Parts and the
   registry, `docs/dev/structure.md`).

**Rules that end most faults here** (0.39.0b9 to b16: what the outside reviews found had a dozen causes between them):

- **The board's own data is changed through one door** (`functions_board/change`: `boarddata.py`; the page's side is
  `_boardChange` in `ui/saved.js`). A change names each thing and what it was read as, all of it happens or none, and
  nothing says "saved" before the answer.
- **An answer carries what it is of**: which configs, when they were read, and what couldn't be. Once any of that is
  another, it is no answer any more, and is dropped: a new kind of answer goes into `_answersMoved()`
  (`docs/dev/structure.md`, "Answers"). What it is of is told by the code that worked it out, from what it was really
  given (a check's `given`: what it was handed, all it met on the way, and what the home adds, such as which automations
  are on), so nothing it is given may depend on what the page did before. For each input: who asks for it (a fix that
  goes by something new is tried from the request for it, on the page), is it in the mark on both sides, who notices
  that it changed, and what does the page do when its answer is refused? When the sandbox answers
  differently than it did, raise `ANSWERS` and `CHECK_ANSWERS` together.
- **"Nobody saw it" is never "it didn't happen".** A count, or a "never", is said with the time it is known for.
- **A limit on what is shown never sits where the evidence is made**, and a limit on what is looked at travels with the
  answer. A log cut to twelve attributes made rules pass.
- **What isn't known is never a pass, and a fix adds no guess.** What the sandbox can't know is marked by whoever leaves it so (`bench/things.py`,
  `bench/calls.py`), and noted as it is read, by the state machine itself. No threshold or rule of thumb unless the answer says it is one and a
  verdict resting on it is "can't tell" (the table in `docs/dev/sandbox.md`); no claim about every case held by a few
  (`tests/claims.test.js`: a claim about runs is a property there).
- **What isn't known isn't left out: it is handed on as not known.** What a scenario starts from is put together in one place (`lib/sandbox/start.js`): **it says what is known, and what it doesn't say isn't**, so whoever goes by that is noted. No list of what is missing: it is the
  list that turns out to be short. What costs the verdict is in the verdict, never a note beside it. Whatever is kept as a check is played as it will be kept first (`_checkHeard`). A screen reads the sandbox with `shown()`; `get()` is for whoever answers from it.
- **What is started has one owner, and closed is a state.** Whatever comes up after it is ended there (`Host.close`). And what a guard has to cover is read from the thing guarded (`dir(dict)`, Python's audit events), never
  a list written from memory.
- **How things are now says nothing of how they came to be.** What was waiting or in the middle by then is played (`bench/underway.py`), from what the recorder has. Two histories that become one saved scenario and answer a
  question differently: keep what tells them apart, or don't answer (`tests/backend/test_cut.py`).
- **What was so says of what it was so.** That a run is going, or is over, is so of the version of its automation the home had, and of no other (`of`, `asrun.py`): an edit is given a past of its own, played like any other (`bench/drafts.py`, `tests/backend/test_edited.py`). And "it can't have
  been" is never found by trying a few likely values.
- **A test by chance is let run until it stops finding things**, once, before anyone outside looks: the usual dozen showed none of five faults that a few hundred did.
- **Never write down again what Home Assistant does.** The sandbox plays a scenario on its own core (`bench/`); beside it, ask Home Assistant. What is missing on the
  bench is set up there from Home Assistant's code, or the answer says that it isn't known. What the board writes itself is what only the board knows: what may be tried, how it is told, what a rule
  means. (Six rounds of outside findings were a hand-written copy doing a little less than Home Assistant.)
- **What came of a run is the judge's to say** (`lib/sandbox/judge.js`, `b._judge`), in one word, whoever asks. No screen works out by itself whether a check passed, a rule held or a run
  can be gone by; the static test holds them to it.
- **A strong word is never an else.** "The same", "passes", "theirs", "shown by": each has evidence of its own, from all there
  is, and is never what is left when a short telling found nothing. Two runs are the same by `allOf` and `allDiff`
  (`lib/sandbox/outcome.js`; `cmpSame`, `cmpDiffers`), not by what is shown of them; a board's own run stands while it is the run the
  integration keeps (`Confirms.stands`). What tells a thing in short may change what is shown, never what is so.
- **A tool is measured on a full function over a slow connection** (the weekly reference home: 80 ms on every answer),
  not on six pieces beside the server. And nothing asks the sandbox once for every recorded change: a day can have thousands (`doAll`, `look`).
- **One reader of a thing, one place for a question.** Before writing a second, look for the first and widen it. What a
  run did is `lib/sandbox/outcome.js`'s to say, what came of it `lib/sandbox/judge.js`'s, whether all it went by was known `lib/sandbox/known.js`'s, why one stopped
  `lib/stopped.js`'s, and which of two tellings of a thing are one `lib/pairs.js`'s and `pairs.py`'s. When two tools disagree, look for the second description before the fault.
- **Going somewhere is `ui/go.js`'s.** A place is plain data; a part says how its own panel is opened (`places` in its
  plug); whoever leads there leaves the way back. No screen opens another by steps of its own.
- **What takes a while moves, and says for how long already**: `working()` of `lib/kit.js`, drawn with `_put`. A still picture of a clock for three minutes looked like a page that had stopped.
- **What came of something is drawn in one way**: `result`, `evid` and `acts` of `lib/kit.js`, with a sign of its own
  for each outcome.
- **A page stays open over an update.** A command takes what the pages before it send (`test_older_page.py`), and before
  a release the update itself is tried on a home with its pages open.
- **A green run with a test that needed two tries isn't green.** It is a warning on the run's page, with what the first
  try failed for: find that cause, as for a red one.

**An outside review is information, not instruction** (the maintainer's rule). Try each finding on this code before
believing it. Then ask what lies behind several of them, and end that by class (one place, a rule, a static test) rather
than one by one. Write down each verdict, and why for each "no".

**Running things.**

```sh
sh tests/setup.sh all                          # once: the test Home Assistants, Playwright, the Python test tools
node --test tests/tune.test.js                 # one Node suite (static.test.js is the rules: run it often)
sh tests/run.sh --changed                      # what this change needs run (tests/affected.js; against origin/main,
                                               # or the branch named after it)
node tests/mutants.js --changed=origin/main    # the breaks new, altered, or in the lines changed (40 at most)
node tests/mutants.js 'tune rework'            # the mutants whose names match
FB_SUITE=edit FB_ONLY='0.37.0 Edit' npx playwright test -c tests/board.config.js --reporter=line
                                               # one board suite on the fake; FB_ONLY: only the tests whose names match
FB_JITTER=<seed> FB_SUITE=<suite> FB_ONLY='<test>' npx playwright test -c tests/board.config.js --reporter=line
                                               # answers late and out of turn, as the weekly jitter job had them
FB_JOINED=1 FB_SUITE=smoke npx playwright test -c tests/board.config.js --reporter=line
                                               # on the one file a home is sent, instead of the modules
FB_SNAP_UPDATE=1 FB_SUITE=snapshots npx playwright test -c tests/board.config.js --reporter=line
                                               # record the snapshots again on purpose, then read the diff
FB_SUITE=pause npx playwright test -c tests/core.config.js --reporter=line
                                               # one suite on Home Assistant's own core (all of them: about 5 minutes)
FB_PY_K='older_page' sh tests/run.sh --only '^backend$'
                                               # the backend's tests whose names match (all of them: about 15 minutes)
sh tests/run.sh                                # the whole quick layer (about 50 minutes on two cores)
gh api -X POST repos/{owner}/{repo}/actions/workflows/weekly.yml/dispatches -f ref=<branch> -f "inputs[only]=<job>"
                                               # one weekly job on a branch: minimum, beta, strict, jitter, mutants,
                                               # monkey, diff, pause, reference (pictures: see docs/images below)
```

**Things that bite.**

- The fake serves the frontend's files as they are on disk. **Don't edit frontend sources or the test file while a
  Playwright suite runs**, and **don't run the mutants and a Playwright suite at once** (a mutant rewrites a source
  file for its run). One mutants run goes at a time (`tests/.results/mutants/running`); one that is killed can leave its
  break behind: look at `git status`. In a git worktree each, they can run side by side.
- **A suite's last lines hide a failure**: Playwright writes `1 failed` above `8 passed`, and a Node suite that stops
  half way says `# fail 0`. Go by the exit code, and look through the log for `Error` and `FAIL`.
- **Any change to `lib/styles.js` changes every snapshot's first line.** Record them again and check that only the
  views meant to change did (`git diff --numstat tests/board/snapshots`).
- **The static test names what's missing**: a `T('key')` with no text or a text never used (keys are literal, never
  built at run time), a `data-act` with no handler, a handler nothing names, a method that isn't there, a class nothing
  draws, a local name hiding a kit import (`row`, `tag`, `btn`), a help link to a heading that isn't there, a mutant
  whose text is gone, a part using another's state or a method the other doesn't offer, a new Node suite missing from
  `tests/run.sh` (it is listed twice there) or from `validate.yml`'s `--only` patterns, a file of code over 1,450 lines.
- **The fake isn't Home Assistant.** On a real one, what is drawn goes on growing after it is drawn (its icons a moment
  later, its editors over seconds), so what is placed or brought into view at once has to be placed again as it grows. A
  save is answered before what was saved is set up again: read in between, its config is the old one or not there. And
  of a helper changed in its form nothing is said but that it went and came back. Before a release, walk the screens
  that changed on the test Home Assistant too.
- **Two devices at once, one with a field in hand**: that one takes in what the other changed only once the field is let
  go of (`_onShared`), so the registries tell it first. What it then asks for may have been done by the other already,
  and the answer to that has to be as full as if it were done now.
- **A test names a day of the home's with `fake.day()`**, and a time of one with `fake.hourOf()`, never by the clock of the
  machine it runs on: on GitHub that is another day for four or five hours of every twenty-four. And what it expects
  holds whatever the time it runs at: a day tried in the sandbox starts now, so a time trigger written as six o'clock
  is inside that day's first hour once in twenty-four (put it some hours from now instead).
- **What Home Assistant is about to drop** it says in its log, with our name on it. A backend or core test in which it
  does fails.
- **A probe written to look at something** goes in `tests/board/zz<name>.test.js` and is deleted before the commit.
- **`scripts/bump.js` writes today's UTC date**: set it to the local date if they differ. It folds `## Unreleased`
  into the version's entry; if that leaves two `### Changed` (or Added, Fixed) headings in one entry, merge them by
  hand.
- **The real-HA suites** need the test Home Assistant (`sh tests/setup.sh all`). Where that isn't set up, they run in
  CI only (all of Validate is about 15 minutes): write those tests so a wrong page fails the named check.
- **Look at the result.** For anything people see, take a picture of it at a phone's width (412, and 360 where a line is
  full) and a wide one (1440) before calling it done. A phone is how the board is often used.

**When a check fails on GitHub** (the maintainer's rule). Read its log first (`gh api
repos/{owner}/{repo}/actions/jobs/<job id>/logs`): what the last try failed for is under the suite's name, and what an
earlier one failed for under "an earlier try of". They can differ: a second try can fail for what the first left behind.
A jitter or random run prints its seed, so it can be played again locally.

- **The cause is found**: fix it, push, and carry on. No need to stop or ask.
- **It would be a guess**: stop, say which check failed and what data is missing (the run's artifact, say), and wait.
  The maintainer downloads it from the website and hands it over.
- **Never run a failed check again to see if it passes.** A failure that goes away by itself is a cause nobody knows.
- Compare the two runs of a pull request: one is of the branch by itself, one of the branch merged into its base. Only
  the first failing often means the branch was cut from an old base.

**Cut a branch from the base as it is now**: `git fetch origin main:refs/remotes/origin/main`, then `git checkout -b
<name> origin/main`. A clone made
for one branch fetches only that one, and a plain `git fetch origin main` leaves `origin/main` where it was: a pull
request once went up on 0.37.2's code, and failed on faults long fixed.

**Findings about two editors at once** (0.37.2: outside reviews keep finding races between this board and another
editor). Most homes have one admin, but the other editor is usually that same person in Home Assistant's own editor,
on a phone or in a second tab, so the board takes no lock (a lock would miss Home Assistant's editor and bring its own
failures). Fix such a race when its window is one a person can act in (between two Undos, a page left open), or when
it loses data silently with no snapshot to get it back from. A race inside one Undo or Redo (milliseconds to seconds)
is out of scope unless it loses data silently: say so in the triage and move on. Undo goes by how things are now, not by
who touched them in between: what stands as the step left it can be taken back, whoever made it so.

**Branches and releases**: a branch and a pull request for every change; merge when every check is green; bump the
version only to release. A pre-release is published by hand from its own branch, once Validate has passed on that very
commit. When its number goes from one digit to two (b9 to b10), its commit must be made on a later UTC day than the last
one's: GitHub would list it below the older ones, and HACS would offer it to nobody. Read
[docs/dev/releases.md](docs/dev/releases.md) before a version changes.

**When a decision is the maintainer's** (a word people will see, what a screen leaves out, anything hard to undo after
release) and they aren't there to ask: take the most reasonable reading, build it so it is cheap to change, and write
down what was chosen and why for them to review. Don't stop the work to wait, and don't decide silently.

## Where things are

- `custom_components/functions_board/`: the integration. By what the modules are for:
  - **set-up**: `__init__.py` (the panel; the page's files, served under `/functions_board_static_v/<digest>/` from a
    copy in `.cache/functions_board/<digest>` with a gzipped copy beside each, so an update before the restart never
    mixes modules, and unversioned under `/functions_board_static/`; the optional dashboard card's loader; the board's
    store with its migration `_migrate_board`; and `BoardData`, which holds every service below), `joined.py` (the page
    and its worker, each sent as one file; the forms an import or export may take are in `docs/dev/structure.md`),
    `config_flow.py` (its options: the dashboard card; `hear`, whether MQTT messages, webhooks and sentences are kept;
    `on_delete`: `keep`, the default, or `delete`, which `async_remove_entry` carries out; once deleted, the commands
    that change the board's data answer `not_set_up`), `storage.py` (`Kept`: every store the integration keeps; a write
    that fails is `WriteFailed`; `close()`, `remove_all`), `soon.py` (`Soon`: a look a while after the last change, with
    a limit), `const.py`.
  - **the board's own data** (0.39.0b9): `boarddata.py` (functions, layouts, saved checks and rules, changed here and
    nowhere else: `change`, and `change_now`, on the disk before it is called done) and `checks.py` (`Checks`: the saved
    checks' store, `.storage/functions_board.checks`, and what each came to when it was last run, held to what it was
    given; they run only in the board, by the sandbox) and `undeployed.py` (`Undeployed`, 0.39.2: the edits that aren't deployed yet, for every board).
  - **the engine** (0.38.0; `docs/dev/changing-home-assistant.md`): `reader.py` (`Reader`, strict reads: there, not
    there, or not read), `identity.py` (who a saved thing is now), `uses.py` (who uses what, who changes what, and
    `refs_of`, what Home Assistant says something refers to), `devices.py` (Home Assistant's devices, whichever version
    of it, read nowhere else), `prints.py` (fingerprints), `engine.py` (the put-back engine: `plan`, `apply`),
    `switching.py` (`Switch`: saving a version, parking; made of `version_plan.py` (what it would change),
    `version_apply.py` (made active), `version_check.py` (read again after), `deletes.py` (one piece deleted, and made
    again), `onoff.py` (Pause, on and off), `merging.py` (functions merged into one), with `version_rules.py`),
    `putback.py` (`PutBack`: a snapshot put back), `pause.py` (`Pause`: the pause's facts and its one reconciler),
    `kept.py` (`KeptItems`: a copy of what is deleted), `unfinished.py` (an automation made again only in part says so
    in its own config), `gateway.py` (`Gateway`: the one place this side changes Home Assistant).
  - **the bench** (0.39.0b16; `docs/dev/sandbox.md`): the sandbox's engine, `bench/`. Beside Home Assistant: `host.py` (starts the processes, hands out scenarios, ends them; its `Lead` looks up
    what led up to one), `home_of.py`
    (what the home is like), `given.py` (what an answer rests on) and `marks.py` (a value's fingerprint, and whether it may be more than it looks). In the sealed process alone, never imported beside Home Assistant: `child.py` (its way in and out),
    `clock.py`, `home.py` (a home set up from Home Assistant's own core), `play.py` (a scenario's steps), `underway.py` (**what was under way as it begins**: what led up to it,
    played), `drafts.py` (an edit's own past, and what the home's version did meanwhile), `turns.py` (who is told of a thing first, and where that can't be known), `record.py` (what happened, written down), `things.py` (stand-ins for devices), `calls.py`
    (actions of what isn't here), `feeds.py` (sun, zones, scenes, groups, people, and every helper that follows something), `triggers.py` (doors for what only comes from outside), `unsure.py` (what isn't known, as whoever reads it gets
    it: noted however it is read), `mqtt.py`, `zwave.py`.
  - **in Home Assistant** (0.38.0): `entities.py` (`Hub`, `View`: how each function stands, for the entities and the
    board; it also tells boards when a check's answer no longer counts or a helper was set up again), its platforms
    `select.py`, `switch.py`, `button.py`, `sensor.py`, `binary_sensor.py`, `event.py` (thin), `changes.py` (what
    happened to a function, said), `services.py` with `services.yaml` (the actions).
  - **the board's commands** (admin only): `websocket.py` (the shared data, the lists, what is worked out for the board)
    and `ws_engine.py` (everything the engine does for it).
  - **what is kept of a home**: `versions.py` (the versions' list in `.storage/functions_board.versions`, each
    function's snapshots in `.storage/functions_board.versions.<hash>`, read when asked for; validated against
    `VERSION_DOMAINS`), `snapshots.py` (`Snapshots`: snapshots of the whole home), `setaside.py` (`SetAside`: what
    people said is as it should be, across the home), `nodered.py` (the Node-RED flow summary kept for every board).
  - **what happened, kept or read** (0.39.0): `tplwatch.py` (`TemplateWatch`: when templates were last true, by
    listening only; and the one listener for runs, each automation's last ones kept with how they ended), `days.py` (a
    row a day for each automation: ran, failed, how long, stopped), `fnlog.py` (`FunctionLog`: what was changed about a
    function, what its pieces were before that, and what its checks said), `heard.py` (`Heard`: MQTT messages, webhooks and sentences, which Home
    Assistant keeps nothing of), `pastevents.py` (the events its recorder kept, whose
    doing each recorded change was, and what led up to a moment), `traces.py` (one way to the runs it
    keeps traces of; `went`: how far one had come), `asrun.py` (`AsRun`: which version of an automation the home had, at a moment), `pairs.py` (which of two tellings of a run are one; twin of `lib/pairs.js`), `early.py` (each
    automation held to its own usual).
  - **what is worked out for the board**: `sources.py` (derived helper sources/rules, plus optional `include_templates`
    for Template Studio), `zwave.py` (a Z-Wave device's values, read from the node Z-Wave JS holds, including
    multi-endpoint child devices), `missing.py` (a Repair per function whose automations or scripts use an entity,
    device, area, floor or label that's gone, by `refs_of`, never a config read or a simulation; automations turned off
    and the board's dismissals are left out), `tplparse.py` (`functions_board/template_parse`: a template's tree from
    Home Assistant's own Jinja environment, every node with its place `s: [start, end]` (Jinja's own parser, each
    `parse_*` step noting its tokens; `_fill` for nodes built inside one step) and `tags`;
    `functions_board/template_env`: its globals, filters and tests, with `limited`), `diagnostics.py` (the diagnostics
    file and its executor-offloaded anonymiser; also `functions_board/diagnostics`).
- `custom_components/functions_board/frontend/`: native zero-build ES modules (no bundler, no runtime dependencies; the
  integration joins them into one file as it serves them):
  - `functions-board.js`: the thin entrypoint. It mixes the UI parts onto `FunctionsBoard` (`ui/mix.js`: `mixParts`,
    and `traceParts`, the trace), registers `<functions-board>` or hands off to `card-loader.js` via
    `<functions-board-app>`, registers `window.customCards`. `card-loader.js` is the admin-gated lazy loader for
    `CONF_CARD` (under 4 KB).
  - `board-core.js` (`class FunctionsBoard extends HTMLElement`, `part: core`: the shared state, the start, the drawer)
    and `ui/*.js`, one module per part:
    - **what every screen goes through**: `pages`, `go` (one way to go anywhere, and one way back), `model` (the
      function read), `layout`, `drawing`, `frames`, `onoff` (Pause, on and off), `view` (pointer, keys, zoom), `items`
      (what a box's buttons do), `undo`, `saved` (the board's own data: changed, saved, heard of), `removal` (deleting,
      and what uses a thing), `groups` (what the import offers).
    - **a function**: `list` (the left column), `functions` (made, edited, hidden), `outline` (it as a list),
      `inspector` (the panel), `timeline` (a row of any list of what happened), `debug` (History), `fnlog` (edits and
      checks in it), `tune` (Edit), `compare`, `rules`, `problems` (and its saved checks), `vary` (variations of a
      check), `sandbox` (Explore too), `versions`, `parked`, `sections`, `arrows`, `cause` (Why?).
    - **the whole home**: `home`, `map`, `health`, `early` (Not as usual), `conflict`, `labels`, `snaps`, `replace`,
      `manager` (Sort into functions), `merge`, `blueprints`, `palette` (Find or do anything).
    - **making things, and the rest**: `builders` (Recipes), `wizard` and `explain` (Template Studio), `tools` (test
      steps, monitors, watched triggers, messages), `nodered`, `diagnostics`.
    - `tune`, `wizard` and `sandbox` are in several files: `ui/<part>.js` and the ones it joins from `ui/<part>/` (`ui/tune/deploy.js`: a function's one draft, and Deploy).
  - `lib/`: pure functions and the services, loaded directly in Node via `tests/lib/board-lib.js` (which returns
    everything `lib/index.js` exports). By what they are for:
    - **the map of the code**: `registry.js` (`PARTS`, `CORE`, `USES`, `LIBS`, `SERVICES`: what every part owns, offers
      and uses; nothing loads it in the browser) and `runtime.js` (`actionMap`, `addMethods`, `joinPart`).
    - **words and looks**: `i18n.js` (`VERSION`, `STR`, `T()`, `P()`, `setLang`, `docUrl`), `styles.js` (`STYLE`,
      `DEFS`), `kit.js` (the components: `btn`, `row`, `tag`, `seg`, `tabs`, `field`, `toggle`, `section`, `fold`,
      `lead`, `working`, `sign`, `result`, `evid`, `acts`, `dialog`, `dialogOpen`, `dialogFoot`, `page`, `helpBtn`, and the
      `` html`…` `` tag with `raw`), `constants.js`.
    - **said the same everywhere** (0.39.0): `looked.js` (`looked`: found, nothing, can't tell, not looked at),
      `times.js` (a time, and which day it is, in the zone it is written in), `limits.js` (how much there can be, in
      numbers), `stopped.js` (why a run stopped, and a condition in words), `pairs.js` (two tellings of one thing,
      paired).
    - **services**, one module each, knowing nothing of the board's class: `clock.js` (`Clock`), `link.js` (`Link`),
      `store.js` (`Store`), `draw.js` (`morph`), `writer.js` (`Writer`, `isWrite`, `errText`: the write gateway),
      `recorder.js` (`Recorder`: undo made by the gateway), `change.js` (`applyChanges`, `changeMoved`: one way to
      change things), `boardsync.js` (`BoardSync`: the board's own data), `drafts.js` (`Drafts`: what is edited and not deployed, the same on every board), `confirm.js`
      (`Confirms`: whether what came of a check still stands; `Latest`), `homesnap.js` (`HomeSnapshots`), `drag.js`
      (`dragPlace`), `drawer.js` (`Drawer`, `EditorWatch`), `offload.js` (`Offload`),
      `laywork.js` (layout and routes as jobs, `JobCache`) and `layworker.js` (the one worker).
    - **pages and navigation**: `router.js` (`parseRoute`, `routePath`), `home.js` (`homeNeeds`, `homeCounts`,
      `homeTag`, `homeOrder`, `cardFigures`, `snapOn`, `onState`), `loose.js` (`looseItems`), `outline.js` (a function
      as rows), `timeline.js` (one model for every list of what happened), `inspector.js` (the panel's rules),
      `palette.js` (what was typed, held against everything).
    - **reading a home**: `identity.js` (`identify`, `liveId`, `sameIdentity`, `namesId`: who a saved thing is now),
      `wiring.js` (`analyze`, `findProblems`, `markProblems`, `layered`, `findFunctions`, `nrGroups`), `uses.js`
      (`buildUses`), `fnmap.js` (`functionMap`, `follow`: how functions depend on each other, and what an edit reaches),
      `health.js`, `conflict.js`, `early.js`, `activity.js` (the days added up), `fnlog.js`, `evidence.js` (what the
      past days show for a step), `states.js` and `attrs.js` (generated from Home Assistant), `cause.js` (`causeChain`),
      `impact.js` (`impactOf`), `labels.js`, `tpltrue.js`, `replace.js`, `merge.js` (`mergeKind`).
    - **the canvas**: `geometry.js` (`arrowGeo`, `orthoAll`, `focusSet`, `setCurved`, `setStyle`), `arrows.js` (how
      arrows look, the board's and the Map's), `frames.js`, `bundles.js`, `connectors.js`, `sections.js`, `clean.js`
      (`cleanLayout`).
    - **the sandbox** (`sandbox/`; `docs/dev/sandbox.md`): `bench.js` (`Bench`, a service: the one way to ask the integration to play scenarios), `engine.js` (`class Sandbox`: a scenario, and what the
      bench said of it; with `engine_you.js`, what can be done here, `engine_triggers.js`, `engine_vague.js`, what isn't known of the end), `told.js` (what happened, in words), `judge.js` (`Judge`, a service:
      **what came of a run**, for every screen) on `known.js` (whether all a run went by was known), `start.js` (**what a scenario starts from**, for whoever makes one or plays one), `checks.js` (`cleanCheck`, `runCheck`),
      `rules.js` (what a run is held to all the way through) and `outcome.js` (what a run did and how it ended); `values.js`, `feeds.js`, `devices.js` (topics, a device's triggers, as the page reads them);
      `compare.js` (an edit against what is saved); `replay.js` and `past.js` (recorded history); `explore.js`,
      `reach.js`, `seek.js`, `shake.js`, `suggest.js` and `vary.js` (looking for scenarios).
    - **the other tools**: `tune.js`, `steps.js` and `setting.js` (Edit: values in place, a step in Home Assistant's own
      editor, a value made a setting), `builders.js` (`notifyScript`, the recipes), `ver_diff.js` (`diffConfigs`,
      `diffSnapshots`, `trigSummary`, `condSummary`, `actSummary`, `stepLines`: a step in words), `snapshot_yaml.js`
      (`snapshotYaml`, `homeYaml`), `tpl/` (Template Studio: `catalog.js` generated by
      `scripts/gen_template_catalog.py`, `words.js`, `explain.js`, `probe.js`, `lint.js`, `fields.js`, `blocks.js`,
      `helper.js`), and `blueprints.js` (generated).
- `blueprints/automation/functions_board/`: the project's blueprints. After changing one, `scripts/gen_blueprints.py`
  writes the frontend's `lib/blueprints.js`, which the Blueprints page shows.
- `tests/` (`tests/README.md` explains the design): the Node suites and the static rules at its top, `backend/` (the
  Python side), `board/` (the board on a fake Home Assistant, `fake-ha.js`), `core/` (on Home Assistant's own core, a
  new one for every test), `e2e/` (on a real one), `diff/` and `tpl/` (the sandbox and Template Studio held to Home
  Assistant's core), `shared/` (cases both sides answer), `reference/` (a whole invented household, weekly), `judge/`
  (what Compare's first build was judged by; run by hand), `selftest/` (a failure planted in each runner, to see it
  caught), `mutants.json`.
  - `tests/home/`: what the test Home Assistant talks to (its README): an MQTT broker with discovered and YAML MQTT
    entities, Z-Wave JS on a five-node mock controller, Node-RED with the Home Assistant nodes, a phone in the mobile
    app. `tests/start-ha.sh` starts it first (state and logs in `ha/home/`), `tests/e2e/hasetup.js` sets each up through
    its config flow; `tests/home/home.js` has the helpers (Node-RED flows, Z-Wave reports, the MQTT message log). The
    base config has no automations using them, so the garage and the import's groups are unchanged: a test adds what it
    needs.
  - `tests/board/yamlhome.js`: a function written as Home Assistant YAML (the Diagnostics dialog's "YAML of a function",
    read into JSON) loaded into the fake under a label of its own, with a state for everything it names; for layout work
    on shapes like a real home's. Its fixtures are invented; a real home's YAML stays out of the repo.
- `demo/` (its README): the website that shows the board on an invented home in the visitor's browser, on Home Assistant's own core
  (Pyodide), built and published by `.github/workflows/demo.yml`. It has no copy of anything of the board's, so a change to the board needs
  nothing there; one to how the page reaches Home Assistant, or what the integration imports, is tried with `demo/check.js`.
- `scripts/`: `bump.js` (version), `gen_registry.js` (the registry's log; `--check`, `--prune`), `release_zip.py` (the
  zip HACS installs, compared with the commit) and `release_order.py` (whether a version would be first in GitHub's
  list), both run by the release job, `gen_sandbox_triggers.py` (`docs/dev/sandbox.md`), `gen_entity_states.py` and
  `gen_entity_attrs.py` (Home health's facts about Home Assistant; `--check` weekly), `gen_template_catalog.py`,
  `gen_blueprints.py`, `compare-builds.js` (every function built with the installed board and a new one, side by side),
  `demo_requirements.py` (what `setup.sh` installs before Home Assistant first starts).
- `README.md` is the short version: a tour from Home, to a function on its board, to what each other part is good for (the maintainer's order: it doesn't open with the sandbox), then install, what it changes, questions, feedback. Its last paragraph is the maintainer's own words: leave it as it is.
  `docs/dev/` is the notes for working on the board, like this file. **The documentation is `docs/`**: `docs/README.md`
  is its index; a page per part of the board (`getting-started`, `concepts`, `home`, `board`, `big-functions`,
  `building`, `edit`, `compare`, `rules`, `map`, `debugging`, `sandbox`, `testing`, `problems`, `home-health`, `labels`,
  `replace`, `where-used`, `versions`, `snapshots`, `template-studio`, `import`, `node-red`, `home-assistant` (the
  entities and actions), `blueprints`, `accessibility`, `translating`, `troubleshooting`, `what-it-changes` with
  privacy); `docs/worked-example.md` is one problem from start to finish, for whoever is new to it; `docs/guide.md` is
  the one-page overview, each feature linking to its page; `docs/releases/` holds each version's short notes;
  `docs/handoff/` is history (0.14 to 0.16). **Every release updates the docs**: a new feature or a changed behaviour
  goes on its page in the same PR (the README only when it changes what the board is for), with a help link to it where
  it's opened.
- **Help links**: `helpBtn(where, what)` (`lib/kit.js`) is the ? beside a drawer's ✕, and a dialog made with
  `dialog()`/`dialogOpen()` takes `help: 'page#anchor'`; both open `docUrl(where)` (`lib/i18n.js`: the project page's
  `docs/<page>.md` at the tag of the version installed, a plain link in a new tab). About lists the main pages, the
  first-run screen links Getting started. `tests/static.test.js` holds every `helpBtn`, `help:` and `docUrl` to a page
  of `docs/` and a heading on it (GitHub's slug), so renaming a heading means updating its links.
- `docs/images/`: the README's screenshots, and `sandbox.gif` (the sandbox's run, step by step),
  taken by `tests/e2e/screens.js` on a fresh test Home Assistant in CI (weekly, or by hand: Actions → Weekly →
  pictures). When they change, the job pushes the new ones to the branch `readme-pictures` (over what was there) to take
  by pull request; don't commit pictures taken locally (fonts differ by machine).

## Design language

Read `docs/design.md` before touching anything people see. In short: the board looks like part of Home Assistant;
sizes, spaces, corners, shadows and colors come from the scale on `:host` in `lib/styles.js` (`--fb-t-*`, `--fb-s*`,
`--fb-r*`, `--fb-h-*`, `--fb-e*`), and `tests/static.test.js` fails a value written by hand anywhere but a token's
definition and the board's drawing (boxes, arrows, ports, hops, the minimap); one dialog, button, segmented control,
tabs, field, row, tag and result pattern (`lib/kit.js`; a dialog moved onto it joins the gallery suite's list); Home
Assistant's own picker for every entity, device, area or label; American English; the toolbar keeps its words.

What a screen says, and in what order (0.39.0): the answer first, then what it rests on, then the rest. A screen has one
strong surface and one filled button. A color says one thing (red: known to be wrong; amber: worth a look, or can't be
told; green: run, and passed), and the words say it too. What changes the home now stands apart from what only opens
something. A line that names a thing leads to that thing, and the way back says where it goes. Two screens that answer
one question ask one function. A part that can be empty has a line for it. What is said to be worth a look can be
finished with: fixed, or dismissed.

On a phone: the header wraps so Board | List and Undo/Redo stay in sight (`.barx`); a row's buttons wrap under its words
rather than squeeze them (`.fbrow`, `.fbra`); whatever stays put while a list scrolls under it has a shadow edge
(`--fb-pin-down`, `--fb-pin-up`: the drawer's head, tabs and foot, the list's head, the column's top and foot); a box's
panel and the function's own are a sheet, and only Compare has the whole height by itself; a message stands over what is
at the bottom, never on it.

## Conventions

- **Words.** All UI text is in the `T()` table, in plain American English. Keys are written out literally in calls
  (the static test checks). Plurals go through `P(key, n)` with `{ one, other }`.
- **Nothing personal in the repo**, and that includes pull request titles and descriptions, commit messages, comments
  on GitHub and release notes: no real names (the maintainer's included: write "a real home", not who), no entity,
  version or function names from a real home, addresses, IPs or screenshots of one. Before opening or editing a PR,
  read its text for that; `git log` and the diff too before pushing. Fixtures, screenshots and the demo use the test
  and demo configs only (`tests/e2e/config`, `tests/e2e/demo`).
- **What the board may do to Home Assistant** is listed in `docs/what-it-changes.md`, in short in the README ("What it
  changes") and in the About dialog. Writes happen only through Home Assistant's own APIs, after the person confirms
  (one rule since 0.38.0rc25: there are no modes). Never create Supervisor ingress sessions or write their cookies (the
  HACS review rejected that; a static test guards it). The sandbox only reads.
- **Accessibility** (`a11y.test.js`, axe-core is a pinned devDependency): text in a status colour uses its `-ink`
  variable (`--fb-red-ink`, `--fb-amber-ink`, `--fb-blue-ink`, `--fb-primary-ink`: darker in light mode); white text
  sits on a fill darkened with `color-mix(… 70%, #000)`; don't fade text with `opacity` (fade borders, icons and
  backgrounds instead). Words only for screen readers go in a `.srt` span. Motion goes through `lessMotion()` or the
  `prefers-reduced-motion` rule.
- **Privacy rules** the tests hold (`docs/what-it-changes.md`, "Privacy"): the board reaches nothing but this Home
  Assistant (one `fetch`, Node-RED's, guarded by `SAME_ORIGIN`; no other network APIs or outside assets; one worker, the
  board's own module `lib/layworker.js`, written exactly one way and held with everything it loads to no network API,
  storage or channel: static rules A1 and A1b; the project page only as a plain link); every websocket message type is
  on the list in `tests/static.test.js` (add a new one there on purpose); the Python imports no network module, and of
  Home Assistant's MQTT it only listens, in `heard.py`. What is kept stays in `.storage/functions_board*`. Diagnostics
  are anonymised or not as the person chooses, every time; Home Assistant's own download is always anonymised. A new
  field that holds someone's words should be under a key in `FREE_TEXT_KEYS` or `NAME_KEYS` in `diagnostics.py`, and get
  a marker in `test_privacy.py`.
- **netguard** (`tests/netguard/sitecustomize.py`, test-only): `start-ha.sh` starts Home Assistant with it on
  `PYTHONPATH`; it logs every outgoing connection and lookup, with the stack and whoever submitted the worker job, to
  `ha/netguard.log`. It changes nothing and never ships.
- **Issues** use the forms in `.github/ISSUE_TEMPLATE` (they ask for versions and an anonymised diagnostics file).
- **Decided words.** The lenses are Now, History, Sandbox, Versions; a function is shown as Board or List; a box's tabs
  are Overview, Edit (the code's `tune`), History, Uses; the function's are Edit, Problems, Checks; Edit's layout screen
  is Arrange; the import is Sort into functions; the picture of all functions is the Map. Since 0.39.0:
  - a **rule** is the function's own and holds all the way through; a **saved check** is one scenario. A rule came up,
    didn't come up, can't be told, or wasn't tried yet. A check passes, fails, **couldn't tell**, or is not run yet;
  - what Compare says is **Newly broken**, **Already broken**, **Fixed**, **Still passes**, **Didn't come up**, **Can't
    tell** or **Nothing to try it on**. A variation of a check **breaks a rule**, or the check **depends on it**;
  - a function **needs a look**; what is of the whole home is **across the home**; an automation is **not as usual**;
  - a finding is **dismissed**; what is meant to be so is **intended**; what is there now is **Running now**;
  - a test is tried in the sandbox (**Try in sandbox**) or run for real (**Run at home**);
  - an edit is **not deployed** until **Deploy**, or it is **discarded** (0.39.2). **Deploy** is one button, on the bar over the board, for all of a function's changes, and is said nowhere else (a static rule): Edit, the function's own too, Compare and Template Studio have **Save**, which keeps the change with the function's others. "Save" is for versions, checks and rules too.
