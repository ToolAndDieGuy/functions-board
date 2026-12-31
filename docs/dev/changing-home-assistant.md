# Changing Home Assistant

Everything that writes: the gateways on both sides, the engine, Undo, who a saved thing is, snapshots, and two people
at once. Read it before touching anything that changes a home or the board's own data.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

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
  through `class BoardSync` (`lib/boardsync.js`, `this._sync`; a static rule): see **The board's own data**, below.
  The integration's own files are all made through `storage.py`'s `Kept` (`read`, `load(clean)`,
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
  - **`Switch`** (`switching.py`: what it holds, saving, parking; the rest in files of its own, one job each:
    `version_plan.py`, `version_apply.py`, `version_check.py`, `deletes.py`, `onoff.py`, and `version_rules.py`, what they
    compare by) makes a version active: `plan` (who each piece is now, what differs, what the version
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
  label, rec)`) are on it. Items deleted by the integration are one step through `ui/removal.js`'s `_itemsStep(done, label,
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
- **The board's own data** (0.39.0b9; it was whole lists, sent from eight places and called saved before the answer: a
  refused write lost checks). **A change is one request that names each thing changed and what it was read as; all of it
  happens or none; nothing says "saved" before the answer.**
  - **The integration** changes it in `boarddata.py` and nowhere else (a static rule): `change(hass, board, parts, dry, force)`
    carries the parts out on a copy, judges that, and only then makes it the board's. The parts are in the file's head:
    `check` (one, or the rules' record, by its mark), `move` (a check to another function, as it is stored), `layout` (by its
    revision or its mark, or some places in it), `function`, `functions`, `checks` (the engine's). A **mark** (`prints.mark`)
    is of what a thing holds, whatever order its keys are in. The answers: `done` with `undo` (the parts that take it back,
    with the marks it left; each has with it `back`, the part it takes back, so that one which finds all as it asks, because somebody else
    did the same, is still a step that can be taken back: 0.39.0b16), `changed` (which, and what is there now), `over` (`{ what, n, most }`), `bad`. `change_now`: on
    the disk before it is called done. The limits are in `const.py` and `lib/limits.js` (a static rule holds them equal);
    **what is over is refused, never cut**, and what was too much before never stands in the way of less.
  - **The page** has two ways in, by what is changed. `_boardChange(parts, { label, text, rec })` (`ui/saved.js`) for checks,
    rules and what goes with them: `Recorder.board` asks `BoardSync.change` and makes the undo step from the answer's `undo`
    (its check is the same change asked `dry`); a dialog that saves goes through `_dlgSaves` (its button busy, what was
    refused said in it, still open). `_save()` for what a person does all the time (a box moved): it shows at once and
    `BoardSync.write` sends each layout by its revision and each function put on the list or taken off, a moment later. A
    write that failed for want of an answer is tried again (`save-retry`); one that was **refused** isn't, until it is
    something else (`refused`).
  - **What was changed, here or elsewhere, is heard in one place**: `_boardMoved(labels)` draws what shows it, and
    `_answersMoved()` has every answer that may be of it look (`docs/dev/structure.md`, "Answers").
  - A stored check this board can't read whole stays as it was stored (`opaque`, `_rowOut`), and goes back with a change to it.
  - `functions_board/set_checks`, `set_layout`, `set_functions` are callers of `change` for a page still open from before.
- **Merging functions** (0.39.0b9, `merging.py`, part of `Switch`): `merge_plan` (what comes with each, what can't, what
  doesn't fit, what stands in the way; asked `dry`), `merge` with the plan's `sig` (planned again first: changed since, it
  answers `replanned`), `merge_check` and `merge_back` for Undo and Redo. The order makes it safe to stop: the label on every
  piece, then the board's data as one change on the disk, and only then the labels deleted. The page (`ui/merge.js`) shows the
  plan and asks; it works out none of it.
- **Two people, edits elsewhere** (0.36.5, an audit): the functions list and each function's checks have revisions as
  layouts do (`fn_rev` on `BoardData`, each function's checks' own in `checks.py`, kept with what they count).
  `Store.asOfNow` reads again while stale (4 times, then `still_changing`; `_liveConfig` gives the newest read
  then). `EditorWatch._queue` recovers from a failed look; a failed first read isn't watched. Template Studio keeps
  `tw.placeOf` and finds it again by text (`tplPut`'s `where.was`). `tplparse.py` answers places in UTF-16 (`_u16`).
  `latest()` in `cause.js` prefers at or before. `durLike` keeps milliseconds. `mergeInto` gives ids of their own.
- **The function on screen goes, elsewhere** (0.39.0b10): merged, deleted or taken off the list on another board, `_reload` and `_onShared`
  hand it to `_fnLeft` (`ui/functions.js`): where more than half of its pieces are now, else Home (the first screen, if it was the last one),
  with why in a message, and with what Edit says of a change in hand (`_tuneInHand`). What this board does itself sets `ui.current` first
  (`_fnGone`, `_mergeGo`), so that it never comes there. `tests/core/merge.test.js` has two boards.
- **Two boards see the same thing gone** (0.39.0b10): with a field in hand a board takes in the other's list only later (`_onShared`), so the
  registries say first that the label is gone, and `labelsGone` takes off what is off already. A change about the list is always answered with
  the list as it is now, changed by it or not (`_Draft.listed`). And a layout that another board's won over is only said to be "rearranged"
  when something of this board's was lost by it (`kind: 'taken'` when not: `BoardSync._writeLayout`).
- **An old page, the disk, merging** (0.36.9): `functions_board/get` gives the integration's `version`
  (`BoardData.version`, set in `async_setup_entry`; `None` before an entry); `BoardSync.version` from
  `load()`/`takeRemote()`; core's `_staleCheck()` (after boot and in `_onShared`) keeps `_staleV` and `_staleShow()` a
  kept toast (`'stale'`, `stale_page`, Reload; what such a page sends is still taken: `releases.md`) shown again whenever another toast goes (its timeout, a toast button,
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

## What Home Assistant says something refers to (0.39.0b7)

`refs_of(entity)` in `uses.py` is the only place `referenced_entities` and its four siblings are read; `missing.py` and
`read_uses` both go through it. Two rules, from a real home where one script silenced the missing-reference look for every
function:

- **What comes back isn't all ids.** Home Assistant leaves out a template that is a whole target, but hands back the
  `Template` objects of a target that lists them. `refs_of` keeps strings only.
- **One that can't be read must not stop the others**, and is said (its second answer; `missing.py` logs it once).

And for any look whose answer an entity shows: **not looked yet, and a look that failed, are `None`, never "nothing".**
`MissingRefs.found` is `None` until a look has finished, and the entities are unknown then. A look that crashes and leaves
its start value standing reads as good news.

## What Home Assistant is about to drop (0.39.0b10)

It says so in its log, once for each place, with the integration's name on it and a link to report it ("Detected that custom integration
'functions_board' accesses …"). A function taken off had one in people's logs, and no test looked. Now every backend test
(`nothing_of_ours_going_away`, `tests/backend/conftest.py`) and every test on the core (`tests/core/fixtures.js`) fails where it is said of
ours, so the weekly run on the beta finds the next one.

What differs between the Home Assistants supported is known in one place each: **its devices in `devices.py`** (`all_devices`, `entries_of`:
entries or ids, one config entry or several; a static rule keeps them there), its form fields in the gateway's `_fields`,
the runs it keeps traces of in `traces.py` (`kept_of`: before 2027.1 a run's last few, from then some of each way they ended), and its config files read in one go in the gateway's
`_view_behind` (the view itself, or from 2027.1 the editor behind it). And two things 2027.1 only showed, which were wrong before: **a write nobody waits for says so in the log when it fails, and is thrown at nobody**
(`storage.py`), and **one entity Home Assistant refuses isn't a reason to go without its whole kind** (`bench/mqtt.py`; `Stumbles` counts it).
