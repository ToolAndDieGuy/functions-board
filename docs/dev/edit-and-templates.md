# Edit, recipes and Template Studio

`tune` in the code is Edit on the page.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

- **Compare** (after 0.38.2, `ui/compare.js`, part `compare`, owns `_cmp`): everything of the function that isn't deployed against what is saved. It is a view
  of Edit: the drawer stays in the mode `tune` and the draft in `_tune.cur`, and `_tuneDraw` hands over to `_cmpDraw` while
  `_cmpOn()`. What it takes from Edit: `_tuneNow()` (what isn't deployed, by `_draftOf`), `_tuneExtras(items)` (a draft as configs and
  helper settings, which Try in sandbox uses too) and `_tuneChangeRows(seen)` (the changed values with their controls).
  **An answer has one question**: `_cmpSig()` is the drafts, the checks, the configs' generation and the scenario;
  `_cmpChanged()` (an input, a check saved, `_tuneRefresh`) clears the answer the moment it differs and asks again 350 ms
  after the last change; `seq` drops a run that is no longer the newest. What changes an answer has to be in `_cmpSig`.
  **The page, top to bottom** (0.39.0b10): the change with its controls, what it is tried on, the answer (`_cmpAnswer`: the worst outcome,
  when, and what the rule allows, `_cmpAbout`), the moments (`_cmpMoments`: the first difference, `cmpMoved`; where a rule breaks,
  `cmpBreak`), how long things are on, the bars, and a card for each scenario tried. On a phone it has the whole height.
  **Show** (`cmp-show`, `data-at` first or break; `_cmpShow(side, at)`) plays the scenario to just before that moment, then the moment as an
  act of its own (so it is what is lit and said), with `g.cmp` on the sandbox for the strip over it (`_cmpStrip`: the way back in words,
  the check, the side, the moments, what happens there); `c.away` keeps the comparison while it is open, and the way back (the place
  `compare`) puts back the answer, the view and the selection. **Rules saved from it** are said on it (`_cmpRulesSaved(undo)`, from
  the rules' dialog), with what isn't saved. It
  saves nothing, a followed flow's view of the board included (`_flowFollow`).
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
- **Template Studio** (0.17.0; the 0.15 studio was removed): Explain (`ui/explain.js`, part `explain`) reads any
  template from Home Assistant's own parse (`functions_board/template_parse`) and renders each step's value (probes; a
  step inside a branch only when it's taken). The studio (`ui/wizard.js` and `ui/wizard/`, part `wizard`, owns `_tsw`) is goals first:
  the person's answers make a spec, `lib/tpl/blocks.js` compiles it to Home Assistant's idioms (`tplCompile`) and
  reads it back (`tplDecompile`: candidates from the tree, settled by compiling them to the same text, so a reopened
  helper is never changed by opening it). Home Assistant renders it as it's built (`render_template`, and
  `template/start_preview` on a template helper flow kept open for the preview and given up when the studio closes).
  Saved through the template helper config flow (availability in `additional_options`), kept as `layout.builders[eid]
  = { kind: 'blocks', spec }`; or into an automation with `tplPut` (`lib/tpl/fields.js`). A new goal: its spec and
  compile in `blocks.js`, a preset in `tests/tpl/presets.json` (then `venv314/bin/python tests/tpl/make_parsed.py`),
  its questions in `ui/wizard/questions.js`.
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
  renders it on the bench, in a home that has those states (`Sandbox.render`). *Goals* in `GOAL_GROUPS`; `BETTER`
  names Home Assistant's own helper for a goal (`tw-better` opens `/config/helpers/add?domain=…`, on the `window.open`
  allow-list). *Back to the questions* (`_twMode`): guided at once, the answers applied when `_twRead` gives a spec,
  else `tw_cant_answers`. *Traps* (`lib/tpl/lint.js`): `attr_math`, `default_none`, `map_default` (each with a fix)
  and `last_changed` (a note); `HH_TRAPS` has `attr_math` and `map_default`. A set's attribute, an attribute condition
  and a JSON path don't read back from a bare template (presets marked `"reads": false`). `tests/e2e/regress.test.js`
  "0.37.0 Template Studio on the real one" sets the states it reads (a test before it may have changed them).
- **Evidence under a step** (0.39.0, `lib/evidence.js`, `ui/tune/evidence.js` in part `tune`): `evSpec(node, sec)` says
  whether the past can speak to a step (a `state` or `numeric_state` trigger or condition on one entity, fixed values, a state
  named), `evidenceOf(node, sec, rows, from, to)` holds it against that entity's recorder rows: the stretches it was so, how
  many began in the days looked at (`all`), how many lasted the wait (`n`), the longest, the share of the time, the least and
  most of a number. The history is read once for the entities of the steps that are open, through the sandbox's reader
  (`_sbxHistOf([], ents)`: the one way history is read for a function's pieces), kept ten minutes (`_tune.ev`). Its place is a
  `.tev` in the step's `.tline` (after `.tlt`, never in it; the pin stays the last child); `_tuneFoot` says it again
  (`_tuneEvFill`) so a typed value doesn't draw the panel again. A new kind of step goes into `evSpec` only when the rows can
  count it honestly: a state trigger naming no state also starts on attribute changes, so it is left alone.
  **What starts a trigger is asked of the sandbox's own rules** (0.39.0b11: `stateWanted`, `stateAnswers`, `numWhole` in
  `lib/sandbox/values.js`; this had its own, and counted changes `not_from` and `not_to` leave out). `blind` is how long what it was isn't
  known: a count over it is "at least". `stopsBy(stops, from, edited, cut)`: `cut` is when the last stop let go was (`stops_cut`, kept by
  the integration), and a count begins after it.
- **A live setting says who else goes by it** (0.39.0b11): `_tuneSetSays` from `_hhReaders(eid)` (part `health`: `readers` in the look at
  the whole home). With no look yet, or one from before a change, it asks for one, and Edit is drawn again when it is there. It asks a
  moment after Edit was drawn last (`LOOK_SETTLE_MS`), never at once: Home Assistant answers a save and sets what was saved up again after
  it, and read in between, its config is the old one or `not_found`.
- **One draft, then Deploy** (0.39.2, `ui/tune/deploy.js`, `lib/drafts.js`, `undeployed.py`). A function's edits are one draft, whoever made them (Edit,
  Template Studio), kept by the integration until Deploy or Discard. **`_draftOf(label)` is the one answer to "what is changed"**: Edit's foot, Compare,
  the sandbox, the bar over the board and the versions' dialogs all ask it, and nothing else keeps a list of its own. A row is
  `{ kind: logic | helper | entry, dom, id, entry, name, label, base, draft, rekeys, named, spec, fields }` by entity id; `base` is what it was read as, and Deploy
  writes over that and nothing else.
  - *Kept*: `Drafts` is a Map whose changes go to `functions_board/undeployed_set`, each with the count (`n`) it was read with. Another device's is
    handed back and taken in, never written over; one the connection lost is told again. `_draftCheck()` holds each against what is there
    (`stale`: Deploy is off), and lets go of one that is there just as edited.
  - *Deploy* (`_tuneSave`): every row through `applyChanges`, one undo step. A change made meanwhile stays, on what was written.
  - *A new place that edits something of a function* makes a row with `_draftAdd` and writes nothing. What still happens at once does so because it isn't
    an edit of a config that runs (on/off, labels, the layout), can't be taken apart into one (Make this a setting, Replace: several things that only work together), or
    makes something nothing goes by yet.
  - *A helper as edited*: `_tuneExtras` asks `functions_board/helper_with` (`sources.py`, `rule_with`) for the helper as saved and as edited, both as its config
    entry, and the bench has Home Assistant make it. The page never works out what a template gives. One that can't be made is `lost`, and `_cmpPart` caps the
    answer at "can't tell".
  - *A piece deleted* (0.39.2) is a row with `gone: true`, with whatever was edited of it (`_draftDelete`, `_draftKeep`). Deploy deletes after it has written, by `_delInto`, the same as
    a whole function's delete uses, in the same undo step. `_tuneExtras` leaves it out of the edited side and names it in `gone`, and the bench sets the home up without it
    (`bench/home.py`): that it isn't there is known, so it is no reason for "can't tell" (`known.js`).
  - *Deploy asks* only for what is known to be bad: a saved check already tried on just these changes that newly breaks (`_cmpBreaks`), or a delete that Undo can't take back (`_draftNow`).
    It never waits for an answer. (The maintainer's: a screen to confirm every time would annoy.)
  - *Template Studio* has **See what changes** and **Save**, both `_twDrafted`.
  - **Deploy is one button, on the bar over the board** (the maintainer's, asked for three times; 0.39.3). Edit, the function's own too, and Compare have **Save** (`tune-keep`, `_tuneKept`): the draft
    is kept, the drawer closes, and the bar is there. Compare opened from the bar (`_cmp.bar`) has only the way back to it. `_tuneDone(off)` draws Save for all of them, and a static rule holds the button, and the
    word for it in every text, to the bar. A new screen that
    shows an edit asks it. One part's Edit counts and lists that part's changes alone. What was tried in Edit's foot stands for the bar's Deploy too: `_cmpPreSig` goes by the
    changes, not by the screen, so the question before a Deploy that breaks a check doesn't depend on where it is pressed.
- **Tune panel** (0.24.0, `ui/tune.js` and `ui/tune/`: a function's own settings, one setting, steps; part `tune`, owns `_tune`): a drawer (mode `tune`) over a list of items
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
  …)` for each, one `_history` step. Drafts are the function's (0.39.2, "One draft, then Deploy" below). `_tuneRefresh()` (from
  `_configChanged`) follows what's stored. Not in it on purpose: adding, moving or deleting steps, YAML.
  **Sentences with knobs** (0.37.0, the Tune rework, in place of 0.29.0's Quick Tune: the values worth tuning, the
  folds, a component's Configure screen and a switch on every step are gone). In `lib/tune.js`: `tuneOffered(f)` is
  what Tune shows without being asked (a duration, a number, a time, a setting); `tuneRank`/`tuneMain(rows, n)` are a
  part's main values (how long first: what it does, then what starts it, then what it checks; then thresholds, times
  of day, levels, other numbers); `tuneUnit(f, node, unitOf)` (the sensor's own on a threshold, % , s on a fade, K);
  `durOne(secs)` (a duration as one number and a unit, else null); `tuneLine(r, shown, o)` is a step as a sentence
  with `TUNE_SLOT<i>TUNE_SLOT` where `r.fields[i]`'s control goes (a sentence of its own only when it holds a control;
  a value not shown is said in words, `o.text`; a step with an alias keeps its name), `tuneLineParts` its words and
  places. An action's data gives text fields too (never `DATA_TARGETS`). In `ui/tune.js` and `ui/tune/`: `_tuneModel`'s fields carry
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
  `stepSame` (the same step, or that bare template written out: no edit)). In `ui/tune.js` and `ui/tune/`: `_tune.open` (item key →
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
  `.tsugh` (its heading with `tune-sug`, `aria-pressed` while hidden; on a phone, while they show, it is in the ⋮ beside
  Arrange, `tune-more`); `_flt(label).tunesug` (per person, per
  function, shown unless set false) through `_setFlt`; hidden, only the pins and Find show, and the lead says so
  (`tune_fn_lead_hid`, `tune_fn_lead_none_hid`).
