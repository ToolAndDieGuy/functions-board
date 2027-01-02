# Rules that came of audits and bug hunts

What outside reviews, the weekly jobs and a look at the GUI found late in 0.38.0, by area, each with the rule it left.
Earlier ones are with the thing they are about.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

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
  to, so the checks have their own store whenever layouts have revisions; a checks read that fails is `unread`, and is
  asked again. A stored
  check this board can't read whole is kept as stored (`opaque`, `_checksIn`/`_rowOut`; `hidden(label)` for the
  Checks tab's line): **never send a cleaned list back as the whole list** (0.39.0b9: no list is sent at all, each check by
  itself). A first board is moved in with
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
- **The GUI looked over with pictures** (0.38.0rc25). Rules that came of it: **a message (`.toast`) is a child of
  `.stage`, never of `.vp`**, which a page makes `inert` (its Undo couldn't be pressed on a page); **`.vp` is hidden
  whole under a page** (`.board.onpage .vp{visibility:hidden}`), so nothing new drawn over the canvas needs a rule of
  its own; **`.vp` is `overflow:clip`**, since the browser can scroll a hidden overflow to bring something into view;
  the function's panel's bar (`.ibar.ifn`) is refreshed by `_inspFnRefresh` only. An action in words is
  `_tuneSentence`, or `_says()` handed to `lib/ver_diff.js` (0.39.0b10: one naming, in core), after `_svcWords()` has asked
  Home Assistant's frontend for its actions' names. A click on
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
- **What Home Assistant says is saved isn't running yet** (0.39.0b2, a check that failed one run in twelve): its config view
  answers once the file is written and the reload is asked for, and the automation runs as it was for a few milliseconds more.
  `Reader.config_now` reads what runs, so a look in that moment reads the function as it was. The Hub's mark that a function
  was switched (`_switched`) was used up by the first look after the switch, whatever that look saw; a look in that moment used
  it up, and the next called what the switch did an edit. The mark is now the time of the switch: it is done with once a look
  has seen the fingerprint move, or after `SWITCH_SETTLES`. **A mark that says "the next change is mine" is let go by seeing
  that change, or by time: never by the next look at whatever there is.**
- **"Not looked at" said as "looked, and found none"** (0.39.0b8, a usability audit of the whole board). Four screens did it: a
  rule with no row in a check's stored result was "Didn't come up: nothing here tests it yet"; a change tried on days with
  nothing recorded was "exactly the same"; a run its conditions stopped had a Why? that answered "no run of it"; three arrows
  into three boxes that each said "0 in". **An answer carries how much was looked at, from where it was looked at** (`lib/looked.js`; `docs/design.md`, component 10), and none of the three wordings stands in for another. A count shown twice is
  made once: what a box, a tile or a tag says comes from the function that made the list, never from a second look.
- **One way for a thing to change** (0.39.0b8). The rules were changed from two places, and only one of them ran the checks
  again. A change with consequences has one method that has them all; whoever changes it calls that.
- **Twenty-five findings, five causes** (0.39.0b9, an outside review of 0.39.0b8: a full one, with a walk through every
  screen). Fixed by what lay behind them, each cause with a rule that a static test or a set of recorded cases holds:
  1. *The page changed whole lists of saved work and said "done" before it was* → one change command, all or none, by what was
     read (changing-home-assistant.md, "The board's own data").
  2. *An answer was kept without what it is an answer to* → it carries what it is of, when that was read and what couldn't be
     (structure.md, "Answers"). It is the second time (0.39.0b8's "not looked at said as found none"): when a screen shows
     something worked out, ask first what would make it untrue, and who hears that.
  3. *Three readers of one trace* → `lib/stopped.js`, held to what a real Home Assistant answered. **A second reader of the same
     thing is a fault that hasn't shown yet**: look for the first, and widen it.
  4. *One question answered in two places* (can this setting be changed now; which day it is; in what order a problem's users
     stand) → one method each, asked by both.
  5. *What came of something was drawn where it isn't in sight* → what is asked for by a press is shown where the person is, or
     said there with a way to it.
  Two smaller things it left. A name that two modules of the library export is passed on from neither by `lib/index.js`, without
  a word: a static rule. And a limit is refused as something is written, with the numbers, never cut as it is read: what is
  cut later was called saved.
- **Nineteen findings, five causes** (0.39.0b11: a review of how useful the tools are in everyday use, and the weekly one of the whole
  repository). All but one of the review's were told by tools that *worked*: the answer was wrong, or said more than was known.
  1. *An answer didn't say what it was of* → a check's run hands back a mark of everything it was given, and whoever keeps the answer
     holds it to that, as it arrives and each time it is asked for. "Not known yet" is a third answer, never yes.
  2. *Several descriptions of one thing* (what a run did, had four) → one module (`lib/sandbox/outcome.js`). **When two tools
     disagree about a run, look for the second description before looking for the fault.**
  3. *Two walks over one graph* (the Map's, and Compare's own) → one walk (`follow` in `lib/fnmap.js`), which says where it stopped.
  4. *"Nobody saw it" read as "it didn't happen"* → every count and every "never" goes with the stretch it is known for. A stretch
     nobody saw can hide any number of things; what was seen stands whatever else wasn't. Ask of a new number: since when, watched by
     whom, and what would it say if nobody had been looking?
  5. *Two records taken for one because they were close in time* → one matcher on each side (`lib/pairs.js`, `pairs.py`), by name first,
     then one to one, nearest first. A static rule keeps a loop of its own out.
  What the looks at the real screens then found is the same again: a scenario that was broken already took the verdict for itself and hid
  what the change did; an entity that was gone had a row in each place that names it. **One thing to put right is one row, and an
  answer says what it was asked first.**
- **Fifteen findings, three causes** (0.39.0b12: an outside audit of 0.39.0b11, and why Explore didn't work on a real function). Two of
  the causes had been met in 0.39.0b11 and fixed for the cases named there. **When a cause is fixed, list everything of its kind and go
  through the list**; the next review finds the ones that were left.
  1. *An answer said what it had read, not all it was made of* → what it was handed, and what the home adds, are part of it; taking away
     counts like adding. For each input ask three things: is it in the mark on both sides, who notices that it changed, and what does the
     page that got the answer do when it is refused?
  2. *Two things that look alike* (still there and still part of it, open and fully open, begun and finished, "time" and ten o'clock) → the
     distinction is made once, where the thing is described, and a test plays what is offered back to whoever judges it.
  3. *A limit without a word* (twelve attributes, three helpers, an empty first screen) → a limit on what is shown never sits where the
     evidence is made, and one on what is looked at travels with the answer.
  And from Explore: **a tool is measured on a full function over a slow connection**, not on six pieces next to the server; and a feature
  that people use has a button where they start.
- **Five findings, two causes** (0.39.0b13: an outside audit of 0.39.0b12).
  1. *A value passed on without what it means* (its unit, its scale, its rounding, its zone) → it is read in one place, which hands on both
     the number as compared and as written, and says why when it can't. Going through everything of the kind found six more that nobody
     had reported, brightness in percent among them. **When one kind of trigger has a unit wrong, hold all of them to Home Assistant's core**
     (`tests/diff/templated.js`): facts written by hand from its source are generated from its classes instead, converters included.
  2. *A guess that decides an answer without a word* (whose change was it) → the guess is made as narrow as the thing allows, is shown, and
     where a verdict rests on it the verdict is "can't tell". Ask of every rule of thumb: what would it say if it were wrong?
- **Five findings, one cause** (after 0.39.0b13: an outside audit of it). *An answer went by something that stood in for the thing it was
  about*: whether a guess mattered, by when it was; how a day went, by how it ended; whose act it was, by what came next in time; how many
  scenarios, by how many times; whether a color lay between two, by any one part of it. Each was right in the cases it was written for. →
  Go by the thing itself: try the answer with and without the guess (`cmpRecordPut`), tell a run by its key and cause (`callsOf`), count a set of
  scenarios, compare the whole (`wholeSig`, `onLine`). **"The same", "no difference" and "n of m" say what they were held to**: before
  writing one, name what could differ and not be seen. Going through the code for more: a shake's "made no difference" had it too, and
  the sandbox left a light's RGBW color as it was.
- **Five findings, most of them in the last round's own fixes** (after 0.39.0b14: an outside audit of it). *A stand-in was put right, and what
  replaced it had one of its own*: the moment a device takes was read off the rule's limit, how long a lamp was on off who had turned it on,
  what Show plays off when the last thing happened, a run off the way it ended. → **Measure a thing where it is** (command to record, the
  state itself, each run). **What is shown lasts as long as what is said of it.** For a fix, ask of the new code what the audit asked of the
  old: which case would give the same number for another reason? And a tolerance is tried with a rule that has none.
  The fifth (50% of a light is 128, not 127) was arithmetic written by hand. Of a service the sandbox acts out, *every* field is held to Home
  Assistant's own (`tests/diff/test_lights.py`): steps, color names and white had been passed over without a word.
  The weekly jobs on b14 then found two more of the kind, both older. *The person scrolled* was read off where the list stood, and *it has
  finished growing* off three seconds (now `keepInSight`, `lib/draw.js`, which goes by what the person does). *This is the answer I told of* was read off
  its being the same object, so a refusal was lost when a second run had said the same (`_checksTold`). And two mutants went uncaught: a test whose
  numbers came out alike either way, and one that something else put right now and then. **A check holds one thing still and moves the other.**
- **Five findings, and the cause behind four rounds of them** (after 0.39.0b15: an outside audit of it). The findings kept coming from four places, and two
  thirds of them from the fix before. The board gives verdicts, which are claims about *every* case, and they were held by cases. It worked out again what Home
  Assistant knows (what a service does), it answered where it didn't know, and a protocol lived as four fields and a clock. → **Before fixing a finding, ask which of three it is.**
  *Something Home Assistant knows*: read it from there, by a script or as it runs (`services.js`). *An edge that fails open*: outside what is held to Home Assistant the answer
  is "can't tell", and the code that reads is what notices, not the code that remembers to ask (`engine_vague.js`). *A claim with no property*: state it, and try it on
  made-up cases or on every order there is (`confirm.test.js`, `services.test.js`, `claims.test.js`, `diff/test_services.py`). A fix that adds a case to a list is none of these, and is the next finding.
  The random sequences found one more on the way, as old as b9: a step that had *nothing to do* was taken for one that had *done nothing*, so the Undo after it did nothing and
  said it had. What a step leaves is how things stand, whoever left them so (`back` in `boarddata.py`).
- **Six findings, one cause: a strong word was what was left over** (an outside audit of the b16 candidate, before it went out). "Passes" stood because no word against it
  had reached that board; "exactly the same" because the short telling of two runs found nothing; "theirs" because a start was near; "shown by 2 of 2" because nothing
  was broken; a rule passed because the side that was asked knew its value. Each was the *else* of a search through a summary. → **A strong word has evidence of its own,
  and is never an else.** *The same*: all of both runs (`allOf`, `allDiff`: `outcome.js`), with `same` true, false or null. *Passes, here*: the run the integration keeps
  is this one (`Confirms.stands` with `kept`). *Theirs*: a start that is that run, or it stays and is said (`apart`). *Shown by*: scenarios in which it came up and can be
  told (`open` counts the rest). *Each side of a rule*: asked by itself (`ruleSubjects`). And the test for such a word is an oracle that shares no code with it:
  `claims.test.js` holds "the same" to every line of the two logs, written as what to leave *out*, so a field the log gets later counts before anyone thinks of it. Widened
  so, it found one more at once: a run that takes longer and does nothing more was "the same". *Verdicts on the review's own suggestions*: a joined two-page test for A, yes
  (`tests/core/saved.test.js`, both directions); a rule told alike in both orders, yes for whether it holds and what can't be told, **no** for whether it came up: "must not
  be X while Y is Z" comes up while Y is Z, which is what the screen says and `docs/rules.md` documents, so the two orders are two rules there.
  The first weekly run of 20,000 pairs on it failed on one home: a function that begins to go round two steps before its scenario ends. The board said "can't tell" of it, rightly; the
  test's own guard asked `eng.halted`, which is so only until the next thing is done to the sandbox. → **That a run was stopped as a loop is the log's to say** (`gap: 'halted'`), for
  `reachHarvest` too.
- **Five more, and what the six fixes had been tried on** (a third outside review of the b16 candidate; it came with a build of its own, about 500 lines on top of
  the six fixes, which was taken whole and then asked its own question). Each finding was tried on the page before it was believed, and each was real. The fix for a
  start made by hand held in the library and never happened on the page: the page asked the recorder only about automations whose trigger it can't see, and the check
  had handed the library what the page never fetches. It also went by nearness (two presses of Run within three seconds were one, and a call an edit took out was played
  anyway), and made a call by hand of every start in the list of runs kept for when the recorder can't be read. "The same things happen" stood under a rule shown broken:
  the order of two things in one moment was sorted away, in the code and in the oracle that was to hold it, which shared no code with it and shared the assumption. Whether
  a run can be gone by was the check's own question, and Explore, the rules it offers and a recorded check didn't ask it. Keep saved what Explore's run showed, and the
  check that came of it is another run. And the open panel was drawn again in three places, one of which missed. → **A fix is tried from where its input is asked for**: on
  the page, from the request. **Whose a thing was is read from the record of it** (the context a start came from: `caller`, `via`), never from what was near. **Whoever
  would call a run good asks one function** (`lib/sandbox/known.js`; the static test holds what the engine notes to that reader). **What an oracle leaves out is written
  down with why**: "sorted, so order doesn't matter" was a claim nobody had made. *Of the build itself*: kept as it was, with two holes closed. A call that came through a
  script was passed over where a person had started that script (nothing here runs it, so the start is played), and where the script isn't part of the function nobody
  records which of the two made the call (now `unread`). And the caller was looked for in the hour before the period: now by its own context, however long ago.
  *Verdicts on what else could be done*: keeping what started each run in the integration's own list, so the fallback could be told, **no**: it is read only when the
  recorder can't be, and then there is no history to play either. A verdict finer than the whole run (each expectation by itself), **no** for now: what the engine couldn't
  know counts already only where something went by it; finer needs who goes by what for every state, which is a feature, and until then "can't tell" is the true answer.
  The order of two different automations in one moment told as "can't tell", **no**: it changes in the sandbox only where a step gives way (a wait, a delay of nothing),
  which is where Home Assistant gives way too; a step wrapped in an `if` changes nothing.
  The weekly 20,000 pairs then failed on the order check itself, with 8 pairs: it lined up what the function did and left out what the scenario set, so a message
  moved before a wait was "exactly the same" where the scenario ended that wait at the very same time. The oracle, written as what to leave *out*, had the scenario's
  steps in; the code, written as what to take *in*, didn't. → `allOf` is all of it, the scenario's steps too.
- **Five more, and the copy is gone** (an outside audit of `6ad80177`, the b16 candidate with everything above in it). All five were real: a run by hand had a trigger of the
  sandbox's own making; the hour before the period was where the search for a caller ended, for one of the three ways it was asked; Keep saved what the check then failed; a rule
  Explore couldn't look at was one that held; Compare named a message as what broke a rule because it shared its second. Five fixes would have been the seventh round of them. What lay
  behind all of the rounds was two things, both by construction. *The sandbox was a second Home Assistant, written by hand*, so every verdict was that copy agreeing with
  itself, and whatever it did a little less was found by somebody else. *And a verdict was nobody's*: each screen put its inputs together, ran and read them in its own way, so
  each forgot something another had thought of. → **The sandbox is Home Assistant's own core** (`bench/`, sandbox.md): there is nothing left to be a little less. **One place says what
  came of a run** (`judge.js`), and the static test keeps every screen from saying it by itself. **One question is asked one way** (whose run was this call: `_Runs` in
  `pastevents.py`, by its context, however long ago, and *not known* once the recorder has let go of its beginning). This overturns an earlier "no" to running Home Assistant's
  engine, which weighed what it would cost to build and not what the copy went on costing.
  *What the real one showed at once*, each of which the copy had been wrong about without anyone asking: a run that is stopped in its last step is said to be finished
  (`Run.cut` keeps what stopped it); an action of an integration that isn't loaded is refused, not passed over; a timer told nothing runs for no time at all, so what a thing is *set up
  with* is part of what a check starts from (`setUp`, `checks.js`).
  → **Never write down again what Home Assistant does.** Ask it, on the bench or beside it. What the board writes itself is what only the board knows: what may be tried, how it
  is told, what a rule means.
- **Eight more, and the engine was no longer where they came from** (an outside audit of `3155caed`, the rebuild; seven real, one found and fixed by the weekly jobs meanwhile). With the copy gone nothing was
  wrong with what Home Assistant did there. What was wrong was **what it was handed, and what came back out**. A scenario was put together in five places (a check kept, a check played, Compare, a replay,
  variations), and each let something go on the way without a word: since when a thing had been so, what a call handed over, an attribute over 400 characters. And what isn't known was a mapping with three of
  its methods taken over by hand, and its process was started by whoever found it missing. → **One form of what a scenario starts from** (`start.js`), and **what isn't known isn't left out: it is handed on as not
  known** (`late`, `left`, `unsaid`), so that the one who goes by it is noted. **What a guard has to cover is read from the thing guarded** (`dir(dict)`, Python's audit events), never a list written from memory.
  **A thing that is started has one owner, and closing it is a state, not a moment** (`Host.close`). **A claim about isolation is what a test tried**, and the docs say that and no more.
  Found by asking the same of the rest, none of which the audit had: a trigger with `for:` that was already waiting as the scenario began (`counting`); Home Assistant's own template cache, which held on to 27 of
  60 homes that had ended (`let_go`: the audit's leak was real, and was the smaller one); a group of what isn't known, which was known; three ways of keeping a check that didn't hear it first; and screens
  that read the sandbox as an answer does, so that looking at a thing made the run one that can't be told (`get` and `shown`); the anonymizer, which
  told what a check keeps of an attribute as it stood (`recorded`: every string is somebody's words but those Home Assistant has); and a suite that ended itself with two checks still to run, which nobody
  missed (a static rule).
  *And what the mutants said of the tests*: with the copy deleted, thirty-five older breaks went unseen. Their checks played a scenario, and Home Assistant now decides what comes of one; the code they broke is
  what the page *offers* to be done. That has a suite of its own now, which holds every offer to what Home Assistant starts on (`tests/offered.test.js`). One of the thirty-five was a fault: what a time or an
  event sets off was read from a run's variables, and a search asks for none, so two automations started by one bell were told as started by nothing they share. → **What is read of a log's line is on every
  line, whatever the run was asked to tell** (a static rule).
  *Verdicts on what else it suggested*: ages in a check as the times of day they were, **no**: the same check at another hour would be another scenario, so it is for how long. A check from before treated as if everything in
  it had just become so, **no**: that is what it did, and it is a guess; it can't tell, where that matters, until recorded again. Container or `seccomp` isolation, **no**: Home Assistant runs where neither can be counted on, and
  the audit hook goes with every copy of the process.
- **Five more, all of what a scenario starts from** (an outside audit of `16a83467`; all five real; it confirmed the eight before as fixed). A number above its limit since three minutes, five to wait: the sandbox noted that it might be waiting, and the check passed
  all the same. Where it did play a wait, it asked today's values of a moment that was past: how long it waits, what the door had been, whether the automation was on by then. When a sensor was last heard of and whose doing a change was got lost on the way. And the list of what
  was left out could itself leave something out. One cause: **a state was taken for a history**. How everything is at a moment doesn't say what is under way in it, and the form of a start said what was *missing*, so whatever nobody had thought of was missing without a word.
  → **What led up to a scenario is played, by Home Assistant, and never worked out** (`bench/underway.py`): the clock goes back, everything is as it was, and what is waiting when the scenario begins is waiting there. The integration looks up what that takes, from what the bench says it
  goes by, so no screen can forget to ask (`host.py`, `Lead`). → **A form says what is known, and what it doesn't say isn't** (`start.js`: `all` for the attributes; no `left` that could be short), held to Home Assistant's own `State` by a test. → **What isn't known costs the
  verdict or nothing**: there is no note beside an answer. Where a thing may be waiting, it is played as if it were, and that counts from the first moment it could matter.
  *The rule it left, in the audit's words*: if two histories the home may have had become the same saved scenario but answer a question differently, the board keeps what tells them apart, or declines to answer. `tests/backend/test_cut.py` asks just that, of random homes.
  *What that test found, which nobody had named*: a run in the middle of its delay wasn't going on; a helper with a delay forgot it; several waits in a row were each a hair later than the one before, so the last missed its second; a time kept as text was a text to
  a template; a run that called something read the home as it was before the call; a closed sandbox could be started once more by a question already on its way.
  *What was turned down*: asking the recorder for every entity as a sandbox opens, **no**: it is asked for what is gone by. Taking what may be waiting as "can't tell" from the scenario's start, **no**: a wait that is given up in time changes nothing, and Home Assistant says which are.
- **Four more, of what the past belongs to** (an outside audit of `7de3064d`; all four real). Compare gave the edited version what the *saved* one had been in the middle of: a delay of a minute edited to five came out as "exactly the same", three minutes after the door had opened. Whether something may
  have been waiting was found by trying a few values, so a number a template makes of one, or an attribute that is a number, came to "no". Attributes too long for the recorder looked like none. And the test that was to show what happens with nothing looked up looked it up. One cause for the first two, and it is
  the one of the round before, a step on: **an answer about one thing was taken for one about another that stood near it** (this version for that one, some values for all there are). → **What was so says of what it was so** (`of`, `asrun.py`), and another version is given a past of its own, played like any
  other (`bench/drafts.py`). → **"It can't have been" takes the trigger's own word for any value, never a list of likely ones** (`_open`, `ask_openly`).
  *Found by cutting more random histories* (the test had never been let run for long), five wrong answers nobody had named: of two waits due at one moment either came first; a helper was told of a door after the automation it stands before; an automation set up again was the last to be told; a run that waits
  looked again at what isn't known, and nobody noted it; a run that had waited for its turn was taken to have begun when it was started. All of one kind: **the order in which Home Assistant tells things is part of what happens** (`bench/turns.py`), and where that hangs on what nobody can know, it is said.
  → **A test by chance is let run until it stops finding things, before anyone outside looks.**
  *The line that was drawn*, so that this ends somewhere: how things are is as the home had them; what an edit would have done differently counts for as long as a run of it could still be going. Of 600 random edits tried at 2,372 moments the sandbox was wrong once, for something the edit would have done
  otherwise minutes before that. Asking for more is asking what the house would be like had it been another all along, which no recorder says.
  *And one the weekly job found in 300 more*: a check that had lost one attribute of a door took "shut", said once more, for a change, and the door for one that had changed just now. Whether a thing was told something new hangs on all it was before. → **Where what it was isn't known, it is so since then or since now** (`Record.moves`):
  a condition that comes out the same either way is as sure as ever, and any other is "can't tell". What the recorder has a row of was a change.
- **A template an hour longer came out as "can't tell"** (0.39.2, found at a real home). When the sun next rises was worked out from when its recorded state changed, which is minutes off, and the rest of what it says was not known at all.
  → **What Home Assistant can work out at any moment (the sun, a schedule) is asked of it, never read back from what it led to.**
- **Nearly everything came out as "can't tell", after three minutes** (0.39.3, a real home, and an outside audit of 0.39.3b1 that found the same fault from the other side: both of its findings real). What Home Assistant doesn't record was
  dealt with in three places, each with a list of its own, and one of them knew nothing of what is left out of everything (`attribution`, `restored`, `supported_features`). → **One rule for what is set up and doesn't change by itself** (`marks.py is_setup`, `Home.made`), **and one for what nobody can
  say** (`Home.untold`), for how a thing begins and for every recorded change after that. And one unknown thing anywhere cost the verdict of everything. → **What isn't known costs what it can reach, and nothing else** (`known.js unknownReach`, by `fnmap.js touchedBy`; where that can't be read it reaches all). The first cut of it asked the board's own list of domains which names in a
  template are things, so one of an integration's own domain reached nothing, and what hung on it passed. → A name in a template counts as it is written; and a claim that something is out of
  reach is held to runs: with one thing unknown, what is said all the same is so whatever that thing was (`tests/claims.test.js`, `reach`).
  The three minutes were a wait for the recorder's next commit, up to five seconds at each look at the past. → **Only a question about a moment ago waits for what is being written** (`COMMITTED`).
  The other finding: a replay that got no answer went on to count and compare. → **`_sbxDo` says whether it was done, and whoever goes on from it asks.**
