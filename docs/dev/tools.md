# The other tools

Import, Problems, Pause, Home health, Why?, Impact Preview, Labels, a version's tab, and what later rounds changed in
them.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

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
  the other; the Compare dialog and Make active in `ui/versions.js`). It looks into what holds other things (0.39.0b10): `diffInside`
  into an if-then, a choice, a repeat, steps side by side and a wait's triggers, `diffConds` into a group of conditions; a line from inside
  says the outermost step it is in, and where in it (`vd_in`, `vd_in_…`). One added or taken out is said by what is in it (`stepWhole`, of
  `stepLines`, which a box's Overview uses too). A new kind of step that holds others is a branch in both. What names
  things for these sentences is the board's `_says()` (core): an entity as its box, and with `.act` an action and its fields as Home
  Assistant names them, a script as one that is run. Hand it to `diffConfigs`, `diffSnapshots`, `actSummary` and `stepLines`, after
  `_svcWords()`; without `.act` an action is its id. Which
  condition one is, also in the short form (`{ or: [...] }`), is `condKind` and `condKids`, for `stopped.js` too. 0.16.0's Share as YAML package is the
  Diagnostics dialog's YAML choice now (`snapshotYaml`, through the integration's anonymiser); a package import was
  built and shelved (branch `shelved/package-import`): sharing for other homes is what Home Assistant's blueprints are
  for.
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
  whole home where Problems is one function. `_usesRead({ dash })` (`ui/removal.js`) reads every automation's and script's
  config, resolves targets, asks what derived helpers read (`functions_board/sources`), takes the Node-RED groups last
  read and (with `dash`) every dashboard's config (`_readDashboards`, read only, as Replace reads them), and builds
  the uses engine's index (`buildUses`, `lib/uses.js`; Where used is built on it too). On that: conflicts
  (`findConflicts`: opposite commands or different values on one entity from two automations sharing a cause,
  `causesOf`: a trigger's entity or event with its To states, or a time; a function's own are its Problems as
  `x_conflict`, worth a look, via `_fnConflicts` in `ui/model.js`), helpers nothing uses (`findOrphans` over `ORPHAN_DOMAINS`),
  configuration (`findConfigIssues`, plus `findProblems`' errors for automations outside any function,
  `_probCtx(null)`), runs (`findRunIssues` on `trace/list`). Check every function (`_hhRun`) runs each function's
  saved checks through `_runChecks` one after another (never a second engine), with progress, Cancel after the
  function in hand (`run.stop`). What came of it isn't kept as a run (0.39.0b9): the page says how every function's checks stand
  (`_hhStands`, from `_checkStand`), whoever ran them; `_hhStale()` is the version of Home Assistant one of those answers is
  from, when it is another now. The words never say something
  is safe to remove. A row's ⋮ (`_hhMoreBtn`) is a menu above the dialog (`overmodal`). 0.34.0: `findLogicIssues` (a
  state an entity is never in, from `FIXED_STATES` in `lib/states.js`, generated from Home Assistant's own enums by
  `scripts/gen_entity_states.py`, `--check` weekly, and an entity's `options`; an action of an entity domain,
  `ENTITY_ACTION_DOMAINS`, handed another kind; a trigger ID no trigger has), the templates' traps (`_hhTemplates`:
  `tplFields`, each parsed by `functions_board/template_parse` `TPL_AT_ONCE` at a time, `tplTraps` kept to `HH_TRAPS`;
  Explain on a row), `findGoneReads` (groups, scenes, helpers' sources, dashboards naming what's gone) and
  `findUnusedBlueprints` (`blueprint/list`). Template Studio's `text_math` trap (a state in arithmetic) came with it.
  **An entity that is gone is one row** (0.39.0b11, `goneOnce` in `lib/health.js`, worked out in `_hhMeant` with the dismissals): named in two
  places or more it is in `res.lost`, with all that name it, and out of `res.gone` (by reader) and `res.broken` (Configuration). A place is
  a function, the automations and scripts in none, and each helper, group, scene and dashboard. What the replacer can put right is
  `canReplace(p)` (`lib/wiring.js`), for Problems and here alike.
  0.35.0: an attribute an entity hasn't had (`attrRefs`: a trigger's or condition's `attribute`, `state_attr`,
  `is_state_attr`, `states.x.attributes.y`; `_hhAttrs` reads `ATTR_DAYS` (10) of history with attributes,
  `ATTR_AT_ONCE` entities a call; `attrSeen`, `findAttrIssues`), never one in `lib/attrs.js` (`COMMON_ATTRS`,
  `DOMAIN_ATTRS`, `UNRECORDED_ATTRS`, generated from Home Assistant's code by `scripts/gen_entity_attrs.py`, `--check`
  weekly), nor an entity with no history, recorded without attributes (`MATCH_ALL`) or in one state all along.
- **A conflict looked into** (0.39.0, `ui/conflict.js`, part `conflict`; `lib/conflict.js` is the pure part): `_cflLook` asks both at
  once: `_cflTry` runs the two alone (with the scripts they call) through `sbxSeek`, `_cflPast` reads the logbook for the entity
  and of the two automations, and `conflictPast` finds the two undoing each other within `CONF_NEAR`. **A conflict is the two
  doing it from what they share** (0.39.0b3): in the sandbox each command's run is traced to the trigger that set it off
  (`cmpBy` → `from`, `trig`) and that trigger held against the shared causes (`firedBy`); in the logbook what set each
  automation off is its own row's `source`, or the change's `context_source` (`saidBy`). Anything else within a minute is
  `conflictNear` / `near`: shown as "Close together", never a level. A pair's every shared start is in `causes`
  (`findConflicts`), all of them in `conflictSig`, so a word said of a pair is asked again when they come to share another. **What a
  logbook row speaks of is told by its entity** (0.39.0b11, `sourceEntity`): "state of binary_sensor.door_bell_test" was taken for
  `door_bell`. The two commands are drawn a line each (`two` in `_cflDraw`), and `_cflKeep` keeps the scenario as a check with the ending
  wanted (`conflictEnds`).
  What came of it is kept by the conflict, what it is about (`conflictSig`) and the configs' generation. Problems and Home health draw its buttons with `_cflActs(c)`.
- **What is set aside across the home** (0.39.0, `setaside.py`, `BoardSync.aside`): the one list of findings a person said are as
  they should be, by key (`<kind>|<entity>|…`), with a level, the mark (`sig`) of what it was said of, and a note. Templates not true
  in a while and conflicts that are meant are in it; a new kind is a line in its `KINDS`. **A row of Home health's own lists**
  (0.39.0b8) is kind `found`: `found:<mark>|<entity>`, the mark a hash of the list and of what was found, so one entity can have
  several; what has no entity goes by a name shaped like one (`blueprint.…`, `dashboard.…`). `foundKey(list, x)` and `setFound(res,
  aside)` (`lib/health.js`) make the key and take the dismissed rows out of every list; `foundDismissed` has them, for the fold.
  **A new list of Home health needs a line in `FOUND`** (whose it is, what was found, what may change of it), its rows
  `_hhDisBtn`, its section `_hhDisFold`, and that is all: the counts follow. It follows a renamed entity and lets go
  of a removed one. `functions_board/aside` reads it, `functions_board/set_aside` writes it, and every board hears `aside`
  (`_asideHeard`). A function's own problems are dismissed in its layout, as before.
- **How functions depend on each other** (0.39.0, `lib/fnmap.js`, `ui/map.js`, the page `/-/map`): `functionMap` on the same reading of
  the home as Home health (`_usesRead`): what an automation changes, what follows that by itself (a helper's sources, a group), and
  what goes by it. What a box says is counted from the arrows and hubs drawn at it (`fm_box`, `fm_box_and`, `fm_box_set`; 0.39.0b8). `feltBy` walks it automation by automation. The picture is `layered`, both ways round, whichever shows larger.
  A **shared setting** (`functionMap().settings`: an `input_*` helper that automations of two or more functions read and no
  automation or script writes) is a hub with no setters (`mapHubbed`, `setting: true`), and a function it alone joins is
  wired for it. Picked, `_fmLive` shows its value as Edit's own live control (`_tuneLiveCtl`, the one markup for a helper's
  value; `_tuneChange` takes a `.tlive` inside `.fmlive` to `_tuneLive`, so the write and its undo step are Edit's too).
  The map writes nothing else, and adjusting a value anywhere else goes the same way: that control, never a second writer.
- **What automations did, day by day** (0.39.0): `days.py` (pure) is a row a day for each automation, `[ran, failed, secs,
  stopped, more]`, fed by the one listener in `tplwatch.py`: a run as it begins and ends, and the stops by a condition from the
  traces whenever those are read (at a run, in `early()`, and each hour for every automation). Nothing tells of a stop when it
  happens and Home Assistant keeps five traces, so `stopped` is "at least", and `more` says when every trace was one.
  Each stop is also kept one by one (`rec["stops"]`, `[when, step]`, 300 an automation: `keep_stops`), looked for each minute
  (`STOPS_LOOK`, `_stops_on`: an in-memory read) because the five traces hold runs and stops together and are soon gone;
  `activity(ids)` hands them out for the automations asked for, with `edited`, and `stopsBy` (`lib/evidence.js`) counts them by
  top-level condition for Edit. Only the step's path is kept of a trace: never its values.
  `today(autos)` is what a function's **Runs today** and **Failed runs today** show (`sensor.py`: `total_increasing`, so Home
  Assistant's statistics do the history); `activity()` answers `functions_board/activity`. In the page `lib/activity.js` adds
  rows up (`activityOf`, `activityTrend`, `activityBars`) and part `early` reads and draws them (`_actPrime`, `_actOf`,
  `_actSpark`). **A new number about runs is a column of that row**, not a new record.
- **Trouble seen early** (0.39.0): judged in the integration (`early.py`, pure: `early_of`, `failed_since`, `merge_runs`), so it is
  known with no board open. `tplwatch.py` is the ledger it goes by: each automation's last 100 runs (when, how long, and how each
  ended, read from its trace when the run ends), the configuration's fingerprint and when it was last another; `early()` adds
  the traces Home Assistant holds and answers `functions_board/early` ({ found, failed, runs }, kept a minute). `unusual(autos)`
  leaves out what was said to be intended (`sig`: the quiet it was said of, or the configuration), and is what each function's
  **Not as usual** entity shows (`entities.py`: `View.unusual`; looked at again each hour and when a run ends). The board only
  reads the answer (`ui/early.js`, `lib/early.js`: `earlyIn`), says it, and counts it with the function's problems
  (`_probCount`); an automation listed here is left out of Quiet automations (`_quietOf`). A stretch off or unwatched is never
  held against it. The cases are `tests/backend/test_early.py`.
  **Busier** (0.39.0b4, `_busier`): a day (today, else yesterday) with at least `BUSY_TIMES` its busiest of the `BUSY_DAYS`
  before and `BUSY_MORE` more runs, from the day rows `days.py` already keeps (`item["days"]`, `daykeys` from the home's own
  calendar, each with when it began and ended; `watched`: none collected for it). A day before counts only when it was watched with the
  automation on (all but `BUSY_UNSEEN` of it; 0.39.0b11), with `BUSY_KNOWN` of them at least, and the answer says how many there were. Held to the busiest earlier day, not the middle one, so a weekly rhythm is as
  usual; `sig` is the day. The thresholds are starting values, to be held up to the reference home's weeks before they are
  moved. **One thing behind several** (0.39.0b4, the page's own: `lib/early.js` `earlyDead`, `sharedCauses`): `_earlyRead`
  reads each found automation's config and keeps what it starts from or asks about that is unavailable or has no state
  (`x.dead`; unknown is a state many things are in, so it doesn't count); `_earlyHtml` gathers two or more under one such
  thing (`_earlyGroup`), each automation under one only, and a single one says it in its own line. Direct only: what goes
  through a helper is caught by the helper being unavailable itself.
  A fourth kind, `quiet`, is an automation with no rhythm to go by that hasn't run in `QUIET_AFTER` (30 days; the board filters
  for longer, as the person chose): it replaced `findQuietAutomations` and the Quiet automations list, so there is one
  detector, one list (`ui/early.js`) and one way to set aside (`setaside.py`, kind `quiet`; a `q|` dismissal in a layout from
  before is still read as intended).
- **How a run ended, once** (0.39.0b11, `tplwatch.py` `_settle`): the runs kept and the traces there are, paired by `pairs.py` (the
  run's context is its name in both), each trace of one run, and what a run is said to have come to counted on its day once. A start
  the mode doesn't let through is no run (`_full`: Home Assistant says "triggered" of it all the same).
- **One listener for runs** (0.39.0): `tplwatch.py` hears `automation_triggered` and tells whoever else goes by it
  (`on_run`: `heard.py`); `traces.py` is the one way to the traces Home Assistant holds. `heard.py` also keeps the events
  automations name (`event|<type>` in `since`), and `functions_board/past_events` asks the recorder's tables
  (`pastevents.py`, Home Assistant's own schema) only for kinds not heard for the whole period; a read that fails is said
  as `left_out`, with starts from the record of runs.
- **Made again from the log** (0.39.0): `deletes.py` `remake_logged` makes a kept copy of the log's piece and hands it to
  `restore_kept` (`functions_board/log_remake`, an engine change in `lib/writer.js` `ENGINE_WRITES`).
- **Templates not true in a while** (0.37.0): `tplwatch.py` (`TemplateWatch`, `.storage/functions_board.tplwatch`
  through `Kept`): it only listens (a template binary sensor turning on, `automation_triggered` whose `source` ends "
  via template"; a look at which there are 10 s after a registry change or an automation reload; one removed from the
  registry is let go at once and one renamed keeps its times, `_on_registry`), keeps `since`, `sensors {first, on}`,
  `autos {first, fired}` (what is dismissed is in `setaside.py`), writes at most every 30 s, and is in the
  diagnostics as counts only. `functions_board/template_watch`; dismissed through `/set_aside` (an `aside` notice to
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
  the step picked at once; a step's actions are in `.czacts` under it only while it is picked. **The answer comes first** (0.39.0b10): the
  chain, `evid` with where it was read and how far back, then the other changes. Asked of a run its conditions stopped (`o.q`: that run in
  History's own words), the run stands over the answer (`_causeAskHtml`), and the answer says how long before it was. `_cz.of` is the
  question as asked, so a trace opened from there comes back to it (`o.pick`: the row and the step).
- **Impact Preview** (0.27.0, `lib/impact.js`; `ui/removal.js`'s `_impactRead(dash)`, `_impactFor(read, ids, skip)`,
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
- **Live checks never ask what only a run can answer** (0.39.0b4, found by the reference home). `_testConds` (`ui/tools.js`)
  sends each arrow's conditions to Home Assistant's `test_condition`. A template that reads `trigger.`, `repeat.` or `wait.`
  is refused there with `home_assistant_error` (and a line in Home Assistant's log) every time, so it isn't asked: its
  item is `{ err: 'run', run: true }` and the arrow's title says why. A refusal with `UndefinedError` (a script's own
  variable, say) is remembered in `_condBad` like `invalid_format`, so it is asked once.
- **Merging in Sort into functions** (0.39.0b4; `lib/merge.js`, `ui/manager.js`). A tick is for Import and for Merge:
  `mergeKind(rows)` says what the ticked rows can become. `groups` is a join of their parts (`_mgrJoin`, as an offer
  taken); `into` is that join and then `_mgrImport` of its row; `functions` asks (`_mergeAsk`, `ui/merge.js`, `.mgmdlg`) and
  the integration does it (0.39.0b9, `merging.py`: changing-home-assistant.md, "Merging functions"). Versions are the
  integration's, by label id, and aren't touched: a label made again by Undo has its id again, so they are there again. A
  function that is paused, has parked pieces, or whose label something acts on
  can only stay. The row model still never joins two functions: that merge is done at once, then the list is clustered
  again. A function has a row however small. **Pick items' filters** (`g.pf`: area, dc, int) are fields of the index
  rows (`area`, `dcs`, `ints`; a device has its entities' classes and platforms). **Whose a piece is**: `_homeOf(key,
  but)` (`ui/functions.js`: its own label or its device's, other than this function) for outside and related boxes
  (tooltip, `aria-label`, the list's `.olhome` tag, the panel's "Belongs to" with a `go` to that piece).
- **Sorting isn't left by itself** (0.39.2): `_mgrImport` and `_mgrLabelsAdd` open a function only when the board had none before
  (`first`: the welcome's import). They went by `!this._model`, which is also so whenever the page was opened from Home, a link or a
  reload. The message has Go there. Pick items still goes to the function added to: that is one job, done.
- **One home for a piece unless chosen** (0.39.0b5, the soft rule; the maintainer's). `_label(id, label, add, withCat,
  rec, opt)` (`ui/functions.js`): added, a piece loses the labels of the other functions it has itself (`_ownFns`; a
  label on its device isn't its own to lose) unless `opt.keep`; it answers `from`. `_labelMany` and `_importGroup`
  answer `moved`, and a message about an add takes `_movedNote(moved, label)`: its sentence and the **Keep in both**
  action (`_keepBoth`: the labels given back, a step of its own). Replace passes `keep` (the new thing takes the old
  one's place). The Sort page's tick is `g.both`; a row's piece that is another function's is out of `c.keep` until
  ticked (`g.take`) or `g.both`, and what a function's row has to add is `_mgrTodo(c)`: its missing pieces that are
  ticked. Nothing flags a piece in two functions. **A shared piece rewritten by a switch** (`version_apply.py`): the
  result's `shared` (written, and `also_in` another function; `writeShared`'s why has the labels since b5), said with
  `version_made_active` (`also_changed`, `also_in`; the log row's `code: shared`, `why: "pieces; functions"`), and
  `changes.because(hass, other, …)` notes the cause for two minutes (`CAUSE_FOR`), which the entities' model puts on
  the other's `edited` event and the log on its row (`code: by_switch`, `why`: the function, `version`).
