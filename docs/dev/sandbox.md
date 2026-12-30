# The sandbox and saved checks

The engine (`lib/sandbox/`), what a check may hold and when it can't say, and how both are held to Home Assistant.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

- **Where it is** (after 0.38.2, `lib/sandbox/`, 14 modules in place of one of 3,400 lines): `engine.js` is `class Sandbox`
  (its state, the clock and the work in hand, the start, the triggers read), with its methods by what they do in
  `engine_you.js` (what the person does, and could), `engine_states.js` (states, events, MQTT, what follows),
  `engine_triggers.js`, `engine_runs.js` (runs, templates, conditions) and `engine_actions.js`. Beside it: `values.js`
  (limits, times, values as Python has them), `feeds.js` (helpers that follow, MQTT), `effects.js` (what an action does),
  `asked.js` (what a call says, read by the generated `services.js`), `engine_vague.js` (what isn't known), `lights.js` and `colors.js` (a light told to turn on),
  `devices.js` (per-entity, device and Z-Wave triggers; the generated `SBX_ETRIG`), `render.js` (`Renders`: what is asked of Home Assistant), `templates.js` (`sbxRewrite`,
  `SBX_PRELUDE`), `checks.js`, `replay.js` (history), `explore.js` (coverage, and the steps a search does), `reach.js`, `shake.js`, `suggest.js` (Explore). One engine: the files are mixed
  into one class, and a name in two of them is refused.
- **Sandbox.** `class Sandbox` runs a function's automations and scripts on a copy of the states with its own clock.
  Templates go to Home Assistant (`render.js`, 0.39.0b12 below) with `sbxRewrite()` renaming the state functions to `as_function`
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
  message's triggers are handed out like an event's (`evOut`). 0.39.0b8: everything that waits for a turn is in one queue
  (`_soon`; `_later` is it, when something is in hand), so turns count the same after a change's handing out as in a round of
  timers (a publish's four were one there), and an event is handed out as it is fired, never held back behind a change:
  only what it starts waits its turn. The diff harness's mocked broker hands a publish back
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
- **Saved checks** (0.9.0; own store in 0.14.0): `cleanCheck()` and `runCheck()` in `lib/sandbox/checks.js`; checks are kept
  per function in `.storage/functions_board.checks` (`checks.py`, `functions_board/checks`; changed through
  `functions_board/change`: changing-home-assistant.md, "The board's own data"). The open sandbox records into
  `_sbx.rec`; `_runChecks()` replays them on the current configs, and
  failing ones join the problems (`c_failed`, `c_unsure`). **How each stands** (0.39.0b9) is one thing, `_checkResOf(label)`:
  this page's own result while it is of the check, the rules, the pieces and the configs there are now (`_checkWith`), else what
  another board found on just that, which the integration keeps with what it was of (`check_results`, `Checks.ran`,
  `said`; below, "A check's answer and what it was given"). A check with neither has no answer, and nothing may call it passed. The engine passes itself to `tpl(template, vars, engine)`,
  so templates read the states of the engine that asked. **Never simulate in a second engine** (0.16.1 removed one): a
  check is only as good as the sandbox that runs it, and the sandbox is held to Home Assistant's core by `tests/diff`.
  Where they show (0.37.0): the function's **Checks** tab (`_openChecks`) and the sandbox's own **Checks** tab
  (`.sbchk`, a tab pane beside Timeline, States, Explore and Coverage, with its count; **Save as a check** is in the
  `.sbrec` row beside Undo), both from `_checksHtml`.
- **Truthful results** (0.36.4, an audit): `runCheck` returns `gaps` (`cut`, `partly`, `action`, `halted`, `missing`,
  `trigger`) from the engine's log (`gap` on a log entry; `eng.unfollowed`, automations with a trigger it doesn't
  follow) and is unsure on any, worded by `chk_gap_*`; a check replays its captured attributes (none: none) at its own
  time; `cleanCheck` keeps `cut` (over `CHECK_MAX`, `checkOver`) and the board refuses to save one (`chk_too_big`);
  `sbxRewrite` leaves `{% raw %}` blocks. `_runChecks` returns `{ n, done, failed, unsure }`. (0.39.0b9: a rules record this
  board can't take in whole makes every check held to it unsure, `_fnRulesCut`.) `_usesRead` reads live configs
  (`_liveConfig`, never a version tab's) and sets `looked.complete` (every config, the helpers' sources unless capped,
  every dashboard: `_readDashboards`' `missed`); orphans only when complete, `_impactFor`'s `incomplete` keeps a piece
  (`stays_unread`). Health's history and template reads count what failed or was capped. `inputsOnly(cfg)`: a
  blueprint config is skipped only when not filled in; `timeKey` to the second; `findUnusedBlueprints(bps, [{ id, cfg
  }])`.
- **Rules** (after 0.38.2, `lib/sandbox/rules.js`): an expectation of a check held to the whole run, of a kind in
  `RULE_KINDS` (`apart`, `atmost`, `within`, `times`, `hold`, each with its parts). `runRule` reads lanes (`stateLane`: an entity's states over the log, in its order, so what
  happens in one moment counts) and gives when it was broken, or what isn't known that could have broken it (`unsure`: never a
  pass). **A verdict carries what it rests on** (0.39.0b3): `asked` is how often the rule had something to say, `idle` that it
  had nothing (`rests()`), `each` every time In time was asked; `runCheck` is no pass when every expectation is idle
  (`idle`, `chk_idle`), and Compare has an outcome of its own for it (`'idle'`, last in `CMP_ORDER`). How many times counts the
  runs still going at the end too (`sbxGoing(eng)`, handed to `runRule` by every caller) and says `going` and `errors`.
  Whoever reads a result reads `idle` before calling it held: `_ruleRests`, `_ruleCover` (`ui/rules.js`). **A rule with no row
  in a stored result wasn't tried** (0.39.0b8): `_ruleCover` hands on how many checks tried it (`tried`), and `_ruleCoverSays` has
  its own words for none. `_rulesChanged(label, rules)` (`ui/problems.js`) is the one way the rules change: it lets go of the
  results and runs the checks again, whoever changed them (the editor, Explore). What a rule means is written once, at the top of that file; `tests/compare.test.js` holds it to Home Assistant's own
  record of the same homes. **A new rule** is a new kind in `RULE_KINDS` and `KINDS` there, and in `ui/rules.js` (part `rules`, which
  keeps nothing) its sentence (`_ruleText`), how it is broken (`_ruleBroke`) and its line in the editor (`_ruleHtml`); everything
  else asks `isRule` and `ruleEnts`. A kind a board doesn't know survives an
  edit on it (`BoardSync`: `laterOf`, `withLater`).
- **A search for a scenario** (0.39.0, `lib/sandbox/seek.js`): `sbxSeek(mk, goal, o)` does what Explore's tries do, first each by
  itself, then several with waits between them (the waits and times of day written in the configs, `sbxSeekOf`; what is due next,
  a moment before or after), each on for a day, until `goal(eng)` finds something, and cuts it to the fewest steps. The numbers
  are the same every time (`sbxRandom`), so the same search finds the same thing. A rule is one goal (`seekRule`; Explore, after its
  own tries), a conflict another (`conflictGoal`, `lib/conflict.js`). It stops at a number of tries and a time;
  finding nothing proves nothing, and the words say so. A search with more than one thing to find gives a goal that is never
  met and looks at every scenario itself (`onRun`; `only`, `prefix`, `plans`, `singles`, `random`, `bare`, `shrink`).
- **Explore** (0.39.0, rebuilt: `lib/sandbox/reach.js`, `ui/sandbox/explore.js`) is that kind of search. There is no explorer of
  its own any more (`sbxExplore`, `sbxFlags` and its "fight" detector are gone: a conflict is `conflictGoal`'s to judge).
  `reachNew(targets, goals)` is what a search knows; `sbxReach(mk, ex, o)` adds to it in five rounds: each thing by itself
  (always finished), each entity from one state to another (`flips`: the only way to do something to what is already as a
  config names it), several things in a row for each piece not reached, done to what it reads, then each goal with what it is
  about, then anything at all. `reachHarvest` takes every scenario in for every target and goal (`reachLook`: who started,
  who got past its conditions, what was left changed), keeping for each the scenario that costs least (fewest things done, then
  fewest steps, then least waiting). `reachResult` is what the screen shows. The pane has one strong button to start (Explore), Shake it beside it, and to go on Look further, Shake it
  and Start over, each a button (0.39.0b12). **A new thing for Explore to find is a goal**,
  not a new round. Engines are not kept: a scenario is its steps, and Show plays them.
- **What the sandbox can do to a function** is `inputs()` (`engine_you.js`), for Set and for every search. 0.39.0 widened it:
  either side of a number a template compares with (`sbxTplNums`), a state a template asks for (`sbxTplStates`), the other
  state of what has two (`sbxPairOf`), and, for a search that is given them (`o.seen`), the states an entity was in lately.
- **A shake** (`lib/sandbox/shake.js`): `shakeVars` (what the function reads that changed in the history given, with its
  states), `shakeCombos` (all, or every pair covered greedily and more at random), `shakePlans` (each combination as a
  scenario in seeded orders and waits). `sbxShakeRun` plays them through the same harvest, gathers them by how they ended
  (`outcomes`), keeps for each set of things set every way it ended (`byCombo`: more than one is the order's or the timing's
  doing) and plays a few again without each variable to say which made no difference (`inert`).
- **What Explore offers to keep** (`lib/sandbox/suggest.js`): `outcomeExpect` (a scenario as a check's expectations) and
  `suggestRules` (within, at most, never together: read from the changes of state of the scenarios kept, offered when two
  show one and none breaks it; rules about states come before those about an attribute). (0.39.0b13) They need scenarios
  with several things done in them: `sbxReach` plays up to `MIXED` of those though every piece is found already. A button's or an
  event's state is a moment, and no rule is made of one. A piece with no way found is set aside in the home's store as `nostart|<entity>`
  (`setaside.py`), by a mark of its triggers and conditions.
- **What isn't a state, in history** (0.39.0, `lib/sandbox/past.js`, `pastevents.py`): Home Assistant's history commands give
  states only. `functions_board/past_events` reads the recorder's events of the kinds a function listens for (`sbxHears`), with
  the automation whose run fired each (`by`, by context), and the starts of every automation in scope (0.39.0b16: `ask` is all of
  them, since any can be started by a call; `blind` still says which triggers are never an event). **Where a start came from is the
  recorder's to say, never how near another was.** One that names nothing was made by a call, and the integration says whose run made
  it, by the context its own came from: `caller` (who began that run), `via` (all that had begun in it by then: the automation, and
  each script it went through; which of them made the call nothing records) and `before` (that run began before the period; looked
  for by its context however long ago, not only in the hour before). `sbxPast` goes by that: a call made in the run of one of these
  automations, through nothing but these, is each version's own to make (an edit can take it out), and is `unread` when that run
  began before the period; one that went through a script that isn't here is `unread` (played, it could be made twice; left out, not
  at all); a call a script made that somebody started, or a run of something else, is played, as one by hand is. A start from the
  integration's own list of runs (`unattributed`: the recorder couldn't be read) is `unread`: nothing says what it was.
  `sbxHistory` puts them among the changes. `sbxOwn` drops an event or a message the sandbox made itself; a start it never drops.
- **What nobody records** (0.39.0, `heard.py`, `Heard`, store `heard`, option `hear`): messages on MQTT, webhooks, sentences. The
  rule: never listen in a way that answers. MQTT is subscribed to on the topics the automations that are on name (a wait's too), so
  every message is there, matching or not; retained ones aren't messages. Webhooks, sentences and a device's MQTT trigger are read
  from Home Assistant's trace of the run (also one its conditions stopped), at `automation_triggered` and every 30 s: registering
  them would keep a webhook alive while its automation is off, and take a sentence from Assist. `since` says, for each topic and
  automation, from when all of it is there (moved on by a limit, or by more runs than Home Assistant keeps traces of); `sbxPast` says
  *can't tell* for anything that began before it. `past_events` hands them out as `heard`. A start that something heard explains is
  dropped, since playing the message starts it.
- **An edit compared** (after 0.38.2, `lib/sandbox/compare.js`): `cmpRun` is `runCheck` on one version, `cmpPut` puts two side by
  side: outcomes (`cmpOutcome`; the whole is the worst, `cmpWorst`), what differs (`cmpEffects`, `cmpDiffs`: all an entity does
  in one moment, in order) and by whom (`cmpBy`). **History** is a scenario too: `cmpOwnOut` plays it through the saved version
  and takes out what that version just did itself, so its own changes aren't played at the edited one; `cmpStart` begins a
  period where none of the times being changed lies around it; `cmpSun` gives the sun its next rising and setting, which the
  recorder leaves out. What a run turns out to read besides is asked for, and it is run again.
  `cmpMoved(one)` (0.39.0b10): whether the first difference is the same thing done at another time (earlier, later), only in one version,
  or each version's own; `cmpBreak(one, side, outs)`: the first moment a rule that came to one of those outcomes breaks, and until when.
- **What isn't there** (`absent`): a condition or a rule that reads what neither the check nor the home has makes the check unsure.

**A dialog that edits a kept record saves over what it opened on** (0.39.0b3, from an outside audit: with a check open in
two tabs, the second Save dropped the rule the first had added and said "saved"). The board's own data merges by row
(`BoardSync`), so two editors on *different* checks never lose anything; the loss was inside one row, where the dialog
held a copy from when it opened and wrote the whole of it back. The rule: `_checkEditOn(d, c)` notes `d.on`, the mark
the record had as it opened; `_checkEditGo` names it in the change, and the integration says when that isn't what is there
any more (0.39.0b9; the page compared what it had itself, which another board's save hadn't reached yet). Then
nothing is written, the draft stays and the notice is drawn (`.cknewer`) with the two ways out,
`chk-edit-theirs` (`_checkEditTheirs`: the dialog on what is kept now, noted again as opened) and `chk-edit-mine`
(`_checkEditMine`, once; a check that is gone is saved under a new id). A new dialog that holds a copy of
something `BoardSync` keeps does the same; the ones that write to Home Assistant (arrows, recipes, the wizard) already
refuse on `stale`.

**A number typed into a form is read in one place** (0.39.0b3, same audit: 0.4 s was kept as 0 s, an empty or negative
number kept the one before, and the dialog said saved). `typedNumber(raw, { unit, max })` (`lib/sandbox/rules.js`) gives
`{ v }` in whole units or `{ bad }` (`empty`, `nan`, `neg`, `part`, `max`); `ruleMax(p)` and `CHECK_WAIT_MAX` are the same
limits `cleanRule` and `cleanCheck` keep a value to, so a form never takes what would be cut. `_ruleRead` hands back what is
wrong instead of skipping it; the check dialog keeps it in `d.bad` (a Map by the rule or step object, so it follows a rule
through deletes and redraws), draws the field as typed with `aria-invalid` and the reason in `.ckbad` (`_numBadText`), and
`_checkEditGo` saves nothing while any is left. `_checkNumMarks` writes the marks in place, without drawing the dialog
again: a `change` comes from the blur that a press on Save causes, and a dialog drawn again under the pointer loses that
press. A check's wait is shown as `ms / 1000` (it was `Math.round`, which a later Save then wrote back).

**From a check into Explore** (0.39.0b3): `_checkPlay(id, pause)` is the one way a check's steps are played in the sandbox
(`_checkReplay` with a pause to watch, `_checkExplore` without, then `exFrom: 'here'` and `_sbxExOpen`). The look's
`prefix` is the sandbox's recorded steps, as it is from the Explore tab's own "Start from".

**A change that leaves the state as it was is a change of attributes** (0.39.0b3, found on a real home: stove on → the
thermostat's fan on). The engine's log entry for a state had `from` and `to` only, so `climate.set_fan_mode` was "heat →
heat", and every reader said or weighed the state: the timeline, a scenario's "Leaves", the suggested rules ("must be heat
within 10 s"), and Compare, which skips `from === to` and so saw no difference in what a fan was set to. `setState` now
puts `attrs` on the entry: the attributes that changed, with their new values (12 at most; none when nothing but the state
changed). Readers: `attrOnly(e)` and `attrsText(hass, st, attrs)` (`lib/sandbox/values.js`), `_fmtChange(e)` for words
(Home Assistant's own names and values for attributes); `reachLook`'s `out.attrs` beside `out.states` (a state left as it
was is no longer "left changed", so `outcomeExpect` makes no vacuous expectation of it) and `sigOf`, which tells two
endings apart by them; `suggestRules` reads only entries whose state moved (`moved`) and whose states aren't numbers
(`exact`). What is an effect at all is `lib/sandbox/outcome.js`'s to say (0.39.0b11, below).

**Rules and checks speak of an attribute** (0.39.0b3, asked for after the above: a function that only sets a fan mode had
no rule that could be made of it). One idea carries it: *what a rule speaks of is a lane, and a lane is of a state or of an
attribute*. A rule has `attr` beside `id` and `otherAttr` beside `other` (`cleanRule`; only where the thing has states;
`is`/`otherIs` are then `attrStr` values, so 21.0 is 21); `stateLane(log, id, at, first, attr)` reads the attribute from
each entry's `attrs`; `ruleLanes(log, at, startOf)` is the one maker of lanes for rules (checks, Compare's `cmpLane`, the
search's `seekLanes`, the suggestions), `startOf(id)` being the entity as the run began, attributes included. `runRule`
gives each half one name for its lane (`subj`), so the kinds (`KINDS`) are as they were; only `hold` reads the log itself
and knows which changes are of the attribute. What isn't known comes back with `{ id, attr }`. A check's expectation is a
kind of its own, `{ k: 'attr', id, attr, state }` (an older board keeps it as something it doesn't know, and never calls
the check a pass). Offered: by `outcomeExpect` (a kept scenario) and `_checkSuggest` (Save as a check) where the state
stayed as it was; by `suggestRules`, from either half (`said(e)`: a state that moved, else the attributes that did; never
a number). Words: `_subjName(id, attr)`, `_subjVal`; values and which attributes: `attrValues` (the entity's own lists:
`fan_modes` for `fan_mode`, `effect_list`…; `fixed` → a select, else typed), `attrsOffered`, `attrLike` (a value set back
on an entity by the search is of the kind it holds). An earlier pre-release board (b1, b2) reads a rule with `attr` as a
rule about the state: that is the one way this is not backward compatible, and only among pre-releases.

**Explore's scenarios and suggestions** (0.39.0b3): `.sbxwhat` says what a scenario is and what Show and Keep as a check
are for. **A scenario is told beside the same time with nothing done** (after 0.39.0b12: a function that does much on any day had ten
cards that read alike): `reachIdle` keeps in `ex.idle` what goes on by itself for each length of time a scenario took, `outcomeDiff(a, idle,
real)` (`outcome.js`) is what goes differently, and `_sbxExDiffHtml` says it. (after 0.39.0b13) That is more than how it ends: `heldIn(eng)` is how
long, how often and from when each thing that changed was in each state (`own`: the function set it; who set a thing never decides how long it was so; `lasting`: it
isn't at the end as it began, so `reachSteps` plays the whole time, as what is said of it is measured over that), `outcomeDiff` gives what differs of it (`held`, `moved`, `sent`, `said`; only of two
that took as long), and "made no difference" goes by all of it (`wholeSig`). **"The same" is said by all of two runs, never by what is told of them** (an outside
audit of the b16 candidate, C and D): `allOf(log, going)` (`outcome.js`) is every state the run changed with all it came with, every call with all it was asked of
and with, every event and message, and each run with when it began, how it ended and when; `allDiff` is what two don't share. `cmpPut` hands back `rest` (what
differs of that where nothing told does) and `same` (true, false, or null where a run went by something unknown), and every "exactly the same" on a screen asks
`cmpSame` or `cmpDiffers`: `first === null` says only that nothing *told* differs. A call that left something unknown carries what (`dimBy`), so the screen can say
that the sandbox can't show what the change comes to. Whoever adds a way of telling a run in short (one color of several, the first target of many) changes what is
shown, and can't change what is the same. (0.39.0b16) All of these are held to what the runs did by
`tests/claims.test.js`: each time a thing came to a state counts (`in[v].at`), not the first and the sum; words are held by when they were sent (`saidAt`); a run
that is still at its first wait has begun, and so has one stopped before it did anything; and `reachSteps` plays until each thing the function sets last changed,
by whoever's hand. A shake's line is told by one scenario of many: `o.wide` is how far
the others lie from it. Every scenario of a search starts at one moment (`x.now`), or two would differ by how long the search had taken. `didBy(eng)` is each piece with when it ran and what it
changed (`_sbxExDidHtml`: the day itself, and **All that happens**). A shake uses the same: how it ended beside nothing done, and two
endings of the same things beside each other (`vs`, which tells endings only; `_sbxExTwo` says when each was set where their steps read alike). A suggestion has `rules-edit-from` (its rule as JSON in `data-x`): `_rulesDlg(false, x)`
opens the rules' editor with it as the last rule. It counts as added when the function has the same rule but for its time
(`ruleSame`), so one changed and saved says Added.

**A run not over when a check ends** (0.39.0b4, from an outside read of 0.39.0b2: "an unfinished run cannot establish a
definitive zero"). `playCheck` asks `sbxGoing(eng)` once, as the run ends. `ran`, `stopped` and `notran` all hang on how a
run ends, so with a run of theirs going and none finished they give `{ ok: false, got: '…running', unsure: [{ id, short,
going }] }` (`notYet`): `runCheck` says `chk_going` by name. `notran` used to pass and `ran` to fail with "got none".
What something *is* at the end (`state`, `attr`) and what a rule counts stay judged on the time the check covers: a check
of "still open four minutes in" is a fair one. The result carries `going` ([{ key, t }]); the page keeps the keys
(`_runChecks`) and says them under a check that passed or failed (`.ckgo`, `chk_going_note`). `_checkSuggest` proposes
nothing of a run that isn't over, and the save dialog says which (`.ckgoing`). One meaning of "ran" for each kind, said in
its words: *runs to the end* is a run finished; **How many times** counts runs begun (and says how many weren't over).

**The parts of a stored check** (0.39.0b4). 0.39.0b3 gave a rule `attr`, and b1 and b2 read such a rule as one about the
state: a cleaner that keeps the parts it knows and drops the rest reads a newer board's check as something else. So what
is **stored or comes from elsewhere** is held to the parts this board knows: `cleanCheck(c, { stored: true })`
(`boardsync.js` for the store, `clean.js` for a layout's old checks, the import) leaves out a step or an expectation with
a part outside `STEP_PARTS`, `EXP_PARTS` or `ruleParts(x)` and marks the check `unknown`, exactly as for a kind it doesn't
know: `lostPart` then keeps the stored row, `laterOf` counts such an expectation as a newer board's, and `withLater` puts
it back when the check is edited here. What this board makes itself is cleaned to those parts, not held to them (a draft
carries what its kind has no use for). **Adding a part** to a step or an expectation: add it to the table (`RULE_KINDS`
for a rule) and to the check `stored: every step and expectation this board keeps reads back the same` in
`tests/rules.test.js`, which fails when a part this board writes is one it doesn't know. An older board from this version
on then keeps it and doesn't judge it. A new part of the check itself (beside `steps` and `expect`) is not covered: older
boards drop it, so it must be one they can do without.

**A replay is to look at** (0.39.0b10): `_sbxNew` with a check (a replay, a comparison's moment) sets `g.split`, so on any width one side
shows at a time and it begins on See (`_renderSbx`: `.split`, `.v-see`, `.v-do`); a sandbox opened to do something has both on a wide
board. **Explore's Keep all** is `_sbxExKeepDlg`: the checks as they would be made (`_sbxExCheck`), each with a tick, saved as one change.

**Compare beyond the function** (0.39.0b4). One run and one way to put two runs side by side (`cmpRun`, `cmpPut`,
`_cmpChecks`, `_cmpRowHtml`), with other things as the two sides:
- *Other functions a change reaches* (`ui/compare.js`: `_cmpFar`, `_cmpFarHtml`, `c.far`). Which: `reachOf(ids, o, but)`
  (`lib/fnmap.js`, the Map's own wires) over the whole-home read (`_usesRead`), the changed automations taken with what
  they name as edited too. Their checks run through the same `_cmpChecks`, when asked (`cmp-far`; `far.on` stays for the
  comparison). `cmpRun`'s `side.cfgs` gives a run this side's config for what it fetches on its way (a changed script the
  check doesn't list). **A check only says something of a change it runs**: `_cmpCovers` (an engine that held a changed
  automation or script, or a check that starts from or reads a helper whose settings changed). The others are counted
  ("Not covered"), never called a pass: a check of a function that only goes by what the changed automation turns on sets
  that thing by hand, and comes out the same whatever is changed.
- *A saved version* (`ui/versions.js`: `_verChecksRun`, `_verChecksHtml`, in the version's Compare dialog). Sides from two
  snapshots (`_verSide`: configs as they run, `on`), `side.on` setting automations on or off; `one.sides` names the two in
  the rows. Today's checks on both: a version isn't judged by the checks it had.

**Variations of a check** (0.39.0b4; `lib/sandbox/vary.js`, part `vary` in `ui/vary.js`, a check's menu: `chk-vary`). What
Explore couldn't do from a saved check: change **one** thing of it and say what comes out differently. `checkVariations(c,
ins, waits)`: each thing it starts from and each value a step sets, the other values the configs go by (`engine.inputs()`
of the check's own run, so a threshold a condition names is among them); each wait half and twice as long and a second to
either side of a time the configs name near it (`sbxWaitsIn`); each step left out. Each has `apply(check)`, which tells
its step by being the same step, so it applies to the check with other steps gone. A variation against the check as it is
is a comparison like any other (`cmpRun`, `cmpPut`, `_cmpRowHtml`, sides "As it is" and "With this change").
**Shortening**: `shrinkVariation` leaves a step out while what is left still tells the two apart (holds as it is, breaks
with the change): "still breaks" alone shortens "the light comes on" to a scenario where nothing happens. `shrinkCheck`,
for a check that fails as it is, is only for a rule broken at a moment (`res[i].at`): a rule says when it comes up, an
expectation of the end doesn't. Both take a budget of runs (`SHRINK_RUNS` over the whole dialog). Show plays a variation
through `_checkPlay`, which takes a check that isn't saved; Keep saves it with the source's own expectations. What was
found is kept on `_vary` for the same check and configs (`sig`), so coming back from the sandbox doesn't try it all again.
Decided without the maintainer, cheap to change: at most three other values a thing, four waits a step, sixty variations.

**A conflict's mark and names** (0.39.0b4): `conflictSig(c, idOf)` tells what the two start from by the registry's id
(`_cflId`: `_entMap.get(e).id`, the entity ID where the registry has none), so a rename of it is no other question; the
key's three entities follow a rename in `setaside.py`. `conflictMeant` also takes a mark signed by entity IDs (b1 to b3).

## 0.39.0b16: the edge of what the sandbox knows

Two thirds of the findings of four audits lay in the fix of the one before, and most were of one kind: the sandbox did *part* of what an action
says, and answered as if it had done all of it. So what an action says, and what isn't known afterwards, are each one thing now.

**A call is read by Home Assistant's own list** (`services.js`, 144 services, written by `scripts/gen_sandbox_services.py` from the schemas a set-up
Home Assistant has; `--check` weekly; a part of a schema the script doesn't know is an error in it). `asked(svc, data, who)` gives each field as a value, as
Python reads it, or what is refused (`bad`), or the fields the list hasn't got (`odd`: a newer Home Assistant's, maybe: the gap `field`). Nobody
else reads a call's fields. `needs` is what an entity has to be able to do (`cant`): named itself, the call stops; as one of an area, it is passed over.

**Every field makes a difference or is in `LEAVES` with why** (`effects.js`). `tests/services.test.js` gives each field of each service two values and
looks whether anything comes out otherwise. When Home Assistant adds a field, regenerating the list makes that test name it: decide what it does. The same test
says which services aren't done (three), and holds the list in `docs/sandbox.md` to it (`FB_DOCS=1 node tests/services.test.js` writes it).

**What a call comes to is held to Home Assistant by calls nobody wrote** (`tests/diff/test_services.py`): made up from the same list, told to a thing of every kind
here and to Home Assistant's own service, and the state and every attribute held beside each other after each. 2,500 with the suite, 20,000 a week. A difference
ends in one of three ways: it is put right, what can't be known is said to be so (`vague`), or the service isn't done. The first run found fifteen kinds: a state is
written to fifteen digits (`pyFloat`), a valve says `is_closed` too, a player that is off tells nothing of what it plays, a thermostat shows tenths, a light that
comes on has an effect nobody knows. The devices are stand-ins that are at once what they were told; what a real one makes of it besides is nobody's to know.

**What isn't known is kept by the engine and noted as it is read** (`engine_vague.js`). An effect says what of its outcome it can't know (`{ vague }`: `''` the state,
an attribute's name, `media_*`, `*`); a service that isn't done leaves its entities unknown whole (`_blur`). `get(id)`, which everything that goes by an
entity asks, hands out what is known and notes in `leaned` what was read that isn't: **a new reader needs to know nothing of it**. `_now(id)` is for
what *sets* an entity (it reads what is there to put something on it), and for the list of what a check read. What was handed to a trigger (`old`, `nu`) keeps what
was known when it was read. A template is noted by its text (`_asks`, the one way to ask for one), as it is given more than it reads. A helper worked out from what isn't known
isn't known (`_apart`, `_follow`), nor is a toggle or a step (`sbxTaint`: the effect is tried with other values there, and what comes out otherwise isn't
known). `checks.js` makes a gap of each (`vague`, `answer`), and a rule can't be told of what was unknown at any point (`everVague`). Explore proposes nothing about it.

**What is taken for granted**, on purpose, and said in the docs: a device does what it is told, at once (a player turned on is `on`, an alarm armed is armed), and a code is
the right one. An action that names no entity and isn't known is listed, and no more: what it does may be anything.

**Numbers that stand for something nobody knows.** A fix may add one only where the answer says it is a guess and a verdict that rests on it is "can't tell". Those there are:

| | What it says | What stands behind it |
|---|---|---|
| `OWN_WAY` 60 s (`compare.js`) | how long a recorded change may be the automations' own, where nobody recorded whose it was | tried with and without: the verdict that hangs on it is "can't tell" |
| `BACK` 10 s | a light that says it is there and then tells the way | the same |
| `LAG` 2 s | a device that answered quickly | only a rule with a time; else "can't tell" |
| `onLine`'s tolerances | a color on its way between two | the same as `OWN_WAY` |
| `runOf`'s `OWN_NEAR` 3 s (and no more: it was `OWN_WAY` before, until an outside audit of the b16 candidate, E) | that a recorded run and a start here at the same moment are the same one; one early by the lag of what set it off is too | a run with no such start stays as recorded, for both, and is told (`apart`): the answer that hangs on it is "can't tell" |
| `MOMENT` 1 s (`outcome.js`) | two lengths of time that are told apart | words only: no verdict |
| `LEFT_MS`, `TOLD_MS` (`ui/problems.js`) | when a refused check is tried again, when an answer is told anew | when to ask, never what the answer is (`lib/confirm.js`) |

## 0.39.0b13: what a value means is part of it

From an outside audit of 0.39.0b12: five findings, all real, four of them one cause. A number, a text or a time was passed on without
what it is told in, and each place that needed to know worked it out again, or didn't.

**A trigger's number is read in one place** (`engine_triggers.js`): `_eNum` (an entity's number, as the trigger compares it), `_eLim` (a limit,
written there or another entity's: `n` as compared, `own` as written, `why` it can't be told: `gone`, `nan`, `unit`), `_eOwn` (a compared
number, back in the entity's own unit). Whether it fires, whether it changed, what Explore tries (`inputs()`, its `lims`) and what the screen
says all ask these. `SBX_ETRIG` has, from Home Assistant's own classes: `u` (for each unit the *steps* of its converter, in their order: put
together into a factor and an offset, 122 °F was 50.00000000000001 °C), `vu` (the one unit it takes), `as` (steps for a value on a scale of its
own: brightness, volume), `ua` (the attribute that has the unit), `full` (an entity without the attribute isn't counted for `behavior: all`),
`only` (a trigger with no target: the sun's).

**A template's question has all that its answer goes by** (`render.js`): the zone is in the key and goes with the message, and `render.py`
answers `why: "zone"` when the home is in another by then (looked at before and after, since a template tried in a worker lets the loop go on).
The unit and the places shown are in the key only where the template can ask for them (`tplReads().shown`). The places are the registry's
(`_placesOf`, `o.prec`), and `given` has them as `dp:<entity>`.

**Whose a recorded change was is asked first** (0.39.0b16). Home Assistant keeps the context each state was made in, and the recorder keeps it with the
state: the run's own, also for what a device reports within five seconds, or a person's. `pastevents.py` `_whose` reads it for the entities the function sets
(`entities` of `past_events`), with when the run began; `sbxHistory` puts it on the step of that very row (`who`, matched by the recorder's own number `lu`,
exactly). `cmpOwnOut` goes by it: somebody else's stays (only what changed, so the row's other values don't undo what the edited version set); theirs is left out where
**that run came about here** and set it here, whatever the value is; else it happened, to both. (An outside audit of the b16 candidate, E: `runOf` took that
automation's start nearest to it, up to `OWN_WAY` earlier, "since what sets it off here may have been slow to say so there". Nothing said that the nearest start
was that run: one started by hand forty seconds after its own trigger was given to the trigger, and what it did was left out of both versions.) `runOf` now takes
a start only where it is known to be that run: at the same moment (`OWN_NEAR`, by `pairUp`), or early by just the lag of a change of theirs in what set it off (`lag`: a
row taken out as their own, which the record has later than here). A start by hand is in what `past_events` hands over (`starts` with no `source`), and `sbxPast`
plays it (`hand: true`; `pastStep`: `conds: false`, as `automation.trigger` runs it; `unknown` `hand` where the edit is to the conditions). What is left is `apart`:
recorded as theirs, no run here. It stays as recorded and is told as something the answer can't know (`past_apart`), so the verdict that hangs on it is "can't tell". The logbook tells whose too, and
Conflicts goes by that (`conflict.js`), but it has states only, no attributes. All of the next paragraph is for a change nobody recorded an origin for: before 0.39.0b16 it was
for every change, and five rounds of findings were about it. `took[].by` says which of the two it was, `told` counts them.

**Who did a recorded change, by its looks** (`cmpOwnOut`). What the automations set is waited for once. A value that isn't it is theirs only before that, only
for what has a way to be on (`WAYS`, `MOVING`) and only between what it was and what it was set to; `BACK` (10 s) is for lights that say at once
they are there and then tell the way. What is left out is said (`took`), and the record is asked by itself too: `cmpRecorded` runs the
rules over it, whoever did what, and `cmpRecordPut` makes a rule broken there by a guess "can't tell", never "didn't come up".
(after 0.39.0b13) **Whether the guess decides is tried, not worked out from its time**: the record is asked again with what was left out put
as the replays have it (`recordOf(c, end, took)`: there at once, when the automation set it). Broken there as well, the guess decides
nothing. Otherwise `r.rec.as` says what was taken for granted (`way`: it may have been somebody's; else it was only seen later, `late` ms
after). **A device's moment is measured, command to record, for each change** (after 0.39.0b14; `quick`, `LAG` 2 s): `brief`, which leaves the verdict be,
is when the record with only the quick ones put in place is unbroken, and the rule has a time (`secs > 0`). It was taken from the rule's own limit, which
knows nothing of the device: ten minutes passed for a moment. A color is on its way when it lies near the line between the two (`onLine`), in one of the ways the
light tells it (`COLORS`; hue goes round).

## 0.39.0b12: a search on a real function, over a real connection

Explore was measured on a garage of six pieces on the machine Home Assistant ran on. On a function full of templates, from a phone, each scenario
took five seconds, the first round had no limit, and what there had been no time for was called stuck. What came of it:

- **Templates have one place** (`lib/sandbox/render.js`, `Renders`; the integration's side is `render.py`, `functions_board/template_render`). Whoever
  simulates asks `_sbxTpl`. What is asked in one turn of the page goes in one message, and a question isn't asked twice. A question is the
  template with all it can read (`tplReads`): what can't be told to read only what it names is `loose`, asked every time and given every
  state that isn't as the home has it now (`home()`). **A function a template may call goes in `PURE` only when it reads nothing but its
  arguments.** When in doubt it is loose: slower, never wrong.
- **Scenarios are played side by side** (`sbxSeek`, `WIDE`) where a config has a template, and taken in in the order they were made up, so what
  is found is what one by one finds. Every wait on an answer races the end (`up`): no round is longer than its time, and Stop stops.
- **A round says how far it came** (`singles.done`), and the next search goes on from there. A piece is `looked` for, or `none` (nothing that can
  be done here starts it), or not yet: only the first can be called stuck.
- **A piece is looked for by what its config says** (`reachNeeds`, `reachPlans`): its conditions made so, then what starts it, from another
  state and for as long as it asks. A script goes by its callers, with the branch the call is in (`reachCallers`). Chance comes after.
- **What can be done is all that can start something** (`inputs()`): with a new trigger followed by the sandbox comes the way to set it off there, or
  Explore calls every automation that has it stuck.
- **A trigger that compares in one unit** (temperature, power, gases) has its units in the generated table (`u`: unit → [times, plus], asked of
  Home Assistant's own converters by `gen_sandbox_triggers.py`); 0.39.0b13, above, for how they are used now.
- **Templates are compared with Home Assistant** (`tests/diff/templated.js`, `test_templated.py`; `tests/tpl/test_sandbox_templates.py`). Until then no comparison
  had one, and three faults in how variables and lists were worked out were as old as the sandbox. The weekly reference home explores every
  function with 80 ms on each answer, and holds it to nine pieces in ten.

## 0.39.0b12: what an answer is of, what a run did, what is known

From an outside audit of 0.39.0b11: fifteen findings, all real, most of them the same three causes one step further on.

**What an answer is of, all of it.** `given` (below) had what a run read, not what it was *made of* nor what the home adds: `items` (`ITEMS`:
one mark of the names of the automations and scripts it was handed to begin with; the others were met on the way), `on:<automation>` (only where
the check's start doesn't say), `zone`, `reg:<registry id>`. `Checks._same` wants `items` equal to what it would be handed now, so taking
something away counts as much as adding; one known difference settles it whatever else can't be told; an answer without `items` is not known.
Whatever new thing a run takes from the home goes into both `of()` and `given_now`, **and something has to look when it changes** (the hub:
`Checks.lit`, `_zone_changed`). Not held, on purpose: what a Z-Wave or an MQTT device's trigger stands for (its values, its discovery), which
Home Assistant tells nobody of when it changes.
The receipt says three things: `took`, `other` (known to be of something else: no answer on the page either, `_checkNo`: `again` while it is
tried, `left` once `LEFT_MAX` is over) and the rest, which nobody could compare and stays. A page's own result is an answer only while nobody
said otherwise.

**One account of a run**: `runsOf(id, log, going)` in `outcome.js`, for a check's three outcomes, `times`, `endOf` (what can be offered to be
expected) and the comparison with the recorder. *Began* is when its conditions and its mode let it, which for a queued run is when it joined the
queue (`t0`, as Home Assistant's `last_triggered`). A test plays every scenario Explore finds as the check it would be kept as.

**The log is the evidence; what is shown is cut elsewhere.** `setState` logs every attribute that changed. A limit there was a limit on what
rules could see. **An attribute of something unavailable isn't known** (`stateLane`; `attr` in `playCheck`): HA leaves the last values there.

**`tells(state, attr, value)`** says whether a value says more than the state does; only a value the state leaves no choice of is left out
(`AGAIN`). **`cmpOwnOut`** takes out of recorded history what the saved automations just did, attribute by attribute: what is as they set it, and
what lies on the way there (the record reaches it within `OWN_WAY`). What is left is played on both, only the attributes that are somebody
else's; `own` counts the rest.

**Reach and records.** `wires().after` has no limit but its own `seen`; `follow` counts pieces and says `cut`; `wayShort` shows a long way.
`sbxHistory` plays whole moments, and `n`, `starts` and `cover` count what is played. `sbxHeardFrom` is from when each kind of thing is kept.
`opened` (`past.js`): what the edit's webhook takes and the saved one didn't was turned away before anyone heard. Things heard carry a
number (`n`, `heard.py`), by which answers to several askings are put together: never by what they say. In the logbook, "time" is a kind of
trigger and no time: only a start's own entry says when.

## 0.39.0b11: what an answer rests on

From an outside review of how useful the tools are, thirteen findings, all of them real. Most were one of two things: an answer that
didn't say what it was of, and "nobody saw it" read as "it didn't happen".

**A check's answer and what it was given.** A run hands back a mark of every configuration it really read: `_checksWith(...).of()`
gives `o.given`, a Map from what (an automation, script or scene by its entity; `rule:<entity>`, a helper's rule;
`target:<area|floor|label|device>:<id>`, what that held) to its mark (`_markOf`; `textMark` in `lib/constants.js` is the twin of
`prints.short_hash`, held together by the `marks` cases of `tests/shared/prints.json`) or null (not there). `checksRan` sends them, one
set for all the checks that had the same. The integration (`checks.py`: `ran`, `said`, `_same`) holds them to what is there *now*
(`Reader.given_now`), as the answer arrives and each time it is asked for: `current` is true, false or **null, not known** (Home
Assistant still starting, a file that couldn't be read), and only true is an answer (`BoardSync.resultOf`). Something the run would
be given now and wasn't then counts too (`needs`). `ANSWERS` (`lib/sandbox/checks.js`) and `CHECK_ANSWERS` (`const.py`) are one number:
**raise both when the sandbox gives another answer to the same check**, and every kept one is run again. *Something new that a run
reads* goes into `given`, on both sides, or an answer outlives it. What a run is given is one thing from its start to its end
(`held` in `of()`), the second run of `runCheck` too.

**A run is given its function's helpers, and what those go by in turn** (`_followRules(label, cfgs, more, states)`, the sandbox's and
a check's alike): the members, what the configurations name, `more` (what a check starts from, what an expectation or a rule of the
function names), and from there on through each helper's own inputs. It was every helper this page had looked at so far: the same
check came out as "can't tell" on a page that had shown another function before (a helper there read something the check hadn't
captured), and its answer hung on every helper of the home. Nothing that a run is given may depend on what the page did before. An MQTT
entity's rule is part of `given` only where the run sent a message (`onMqtt`): nothing else can reach it, and a device hub describes its
devices again after every start.

**Who tells whom** (found on a real Home Assistant, where the fake and the core had said it was fine). The integration remembers how
each answer stood when boards were last told (`BoardData.stands`, `note_stands`): its hub's look at a change (`look_runs`, seconds after
it) and a board that ran them both write it, and what stands otherwise is told as `results`; the first look after a start always. A page
tells in one place, `_checksTell(label, ran, force)`: what it just ran, unless the integration has the same already, and, with nothing to
run, what it has no answer for: a page runs its checks again half a second after a change, when the old answer still seems to
count, so the telling waits for the look. What the integration doesn't take (`took`, `known`) was run on something this page hasn't heard
of yet: it is no answer here either, and is run again a little later (`LEFT_MS`, `LEFT_MAX`), everything it held read anew (`_heldOld`).

**What Home Assistant says nothing of: a helper set up again.** A helper's settings changed in its form, templates reloaded and MQTT's
discovery show only in the entity going (unavailable, `restored`) and coming back: no registry event, no reload of a configuration. A
page left open worked it out by its old template for as long as it was open. The hub hears that (`_set_up`), for what a board asked
about (`BoardData.asked`), what a kept answer is of (`Checks.ruled`) and the pieces of functions; it tells boards once they have come
(`{ what: 'sources', ids }`, ids null for many: `_tell_anew`) and looks at each function. An entity Home Assistant knows and hasn't set
up has no rule *that can be told*: left out by `given_now`, so the answer is "not known", and looked at when it comes.

**Whether all a run went by was known** is said in one place, `lib/sandbox/known.js` (0.39.0b16, an outside review), for everyone
who would call something that came of a run so: a saved check, Explore's examples and what it found a way to, the rules it offers,
the expectations a recorded check is given. It was the check's own, and the others didn't ask: Explore showed as an example, and
counted towards a rule, what the same scenario saved as a check couldn't tell. `runEvidence` is read once the run is over and what
it is held to was asked, before its log is cut down, and `asked` and `gaps` stay with what is kept of the run. `evidenceComplete`
is asked before anything is called an outcome, a way to run a piece, or a scenario that shows a rule; a run with no such record is
not complete. One that isn't stays to be looked at (Show), with its reason, and can't be kept. The static test holds what the
engine notes of it (`leaned`, `unanswered`) to that one reader. **Keep** runs what it is about to save as the checks they will be
(`runCheck`, on their own start and steps) and saves all or nothing: what Explore's run showed and what the check will say are two
runs. And what the Checks panel shows of a function is drawn again by one function (`_checkViewsChanged`) wherever its answers may
have changed: after a run here, after the integration answered, and when the board's data came in.

**Order within one instant** matters for rules and comparisons. Keep the log order when comparing semantic entries.
`earlierOrder` finds an earlier state permutation even when a later state differs. `allDiff` also handles otherwise identical
sets of calls and events. For an overlap, `stretches` carries the starting log position to Compare. Log positions identify
a witness inside one run. They do not establish equality across runs.
`allOf` has what the scenario itself set as well, in its place among what the function did (the weekly 20,000 pairs found 8 in which
a step was moved before a wait that the scenario ended at the very same time: the same lines, in another order around that step).

**What a run did has one teller**, `lib/sandbox/outcome.js`. `effectOf(entry)`: the state and the values that changed with it, without
those that say nothing of it (`IDLE`, `again`: a closed cover's position of 0, how much of a timer is left). `effectSig` is that as
one text; `leftBy(entries, get)` what is left at the end. Compare, Explore's outcomes and Keep, Shake it and Save as a check all ask
it: three of them each had an idea of their own, and a light turned on at 40 and at 220 were both "on" to all three. A new attribute
that says nothing is a word in that file.

**What Compare says when all passes** (`ui/compare.js`): `cmpValued(one)` (the values that differ, the first of each), `cmpStart1`
(a start that moved with nothing coming of it), `_cmpDiffSays` for both in words, wherever an answer says no more than a verdict:
the head, Edit's foot, each scenario that isn't shown (`.cmpdif`). `cmpFirst(ones)` picks the scenario to show: one the change
breaks, can't be told of or fixes, else one it does something in, before one that was broken already. `reachOf` gives `{ list, cut
}` and walks like the Map (`follow` in `lib/fnmap.js`: one walk, from an entity that changes or a piece that was edited, into the scripts
it calls).

**Not known can hide any number of things** (`lib/sandbox/rules.js`). `stretches` in which what a rule reads was unavailable or unknown
make it `unsure`, with what and from when to when, for every kind that could have been broken in them; what was *seen* broken is
broken all the same. `times` counts runs begun however they ended (`rr_cancelled`, `rr_waiting`: said). `cantSay(may, o)`
(`checks.js`) has the words for one that can't be told, beside a failure too (`rr_cant`); `firstBad(res)` picks what a failed check
says first: something known to be wrong, before what can't be told. **A shortened scenario is no surer than the whole**:
`shrinkCheck` and `shrinkVariation` take `base`, and a cut that turns "can't tell" into a verdict isn't taken (`noSurer`).

**Two tellings of one thing are paired by `lib/pairs.js` and `pairs.py`, and nowhere else** (a static rule; cases in
`tests/shared/pairs.json`): by what names it where both know that (a run's context, a trace's), then one to one, nearest first, and
what is left over stays by itself. Used for a recorded start and the message that explains it (`past.js`), a run in the logbook and
its trace (`timeline.js`), a conflict's change and the run it came from (`conflict.js`), a run heard and its trace (`tplwatch.py`).
Never "the first within two seconds". Who a logbook row speaks of is told by its entity (`sourceEntity`), never by its name.

**Variations** tell what the check is about from a fault: `varyOutcome(one)` gives `rule` (a rule breaks), `hangs` (its own
expectations come out otherwise), or Compare's; `VARY_ORDER`; only a `rule` is shortened; one kept expects what came of it
(`varyExpect`). **Explore beside saved checks**: `_checksRun(label)` is which pieces the saved checks run (a check that can't tell runs
nothing), `reachFirst(scenarios, pieces, had)` puts what none of them runs first; `x.had` is fixed as the search ends, so the list
doesn't move under a hand that keeps some. **A conflict kept as a check**: `conflictEnds(c, hit)` (none where both end the same),
`_cflKeep`. **What the record covers**: `sbxHistory` returns `cover` and `startsOf`, drawn by `_sbxCovFold` in a replay and in Compare.
**Shake it** shakes attributes too (`setKey`), marks the values nobody saw (`made`), and counts sequences, inputs and combinations
apart. **An example under a rule** is `_ruleEdge` (`ui/rules.js`): a new kind of rule needs its `chk_eg_*`.
