# In Home Assistant: devices, entities and actions

[All the documentation](README.md).

Each function is also a **device** in Home Assistant, with entities that say how it stands and do what the board
does: make a version active, pause it, go back. Put them on a dashboard, use them in automations and scripts, or ask
a voice assistant. The board itself is a device too. And three **actions** let a script or an automation make a
version active, save one, or take a snapshot, and answer with what they did.

All of it works with no board open: the integration does the work itself, inside Home Assistant, through the same
engine the board uses (see [Versions](versions.md#making-a-version-active)).

## A function's device

Under **Settings → Devices & services → Functions Board** each function has a device named as the function. Its link
(**Visit**) opens the function's board.

| Entity | Kind | What it says | What it does |
|---|---|---|---|
| **Version** | select | The version the function was last made from. Its options are the versions you saved. | Choose one to make it active. |
| **Pause** | switch | On while anybody pauses the function. | On pauses the function; off ends the pause, whoever holds it. |
| **Go back** | button | | Makes active what the function was before its last switch. |
| **Status** | sensor | All on, Paused, As saved, Partly on, All off, Some unavailable, or No automations. | |
| **Missing references** | binary sensor | On when something its automations or scripts use is gone; unknown until that was looked for, a few seconds after a restart. What a template will name isn't known until it runs, so it is never called missing. (Its entity ID ends `_problem`.) | |
| **Not as usual** | binary sensor | On while one of its automations stopped running in its own rhythm, is stopped by the same condition every time, or takes far longer than it does, and nobody has said that is intended. Its attributes say which. (Its entity ID ends `_unusual`.) See [Runs](home-health.md#runs). | |
| **Changed since saved** | binary sensor | On when it differs from the version it was last made from. | |
| **Last run** | sensor | When an automation or script of it last ran, and which. | |
| **Runs today** | sensor | How many times its automations ran today: each run that got past its conditions, however it ended, one waiting its turn among them. A start its mode didn't let through (*single*, while it was still running) is none. It starts from 0 at midnight, so Home Assistant's long-term statistics give runs per hour, day, week or month: add it to a Statistics graph card. Attributes: `failed`, `stopped_by_a_condition_at_least` (Home Assistant announces no such stop and keeps five traces an automation, so the integration looks at them each minute and keeps its own record: one is missed only when more than five came within a minute) and `seconds_running`. | |
| **Failed runs today** | sensor | How many of today's runs ended in an error. Something to be told of: an automation of your own can watch it go above 0. | |
| **Parked** | sensor | How many of its pieces are parked, and which. Under Diagnostic. | |
| **Changes** | event | What happened to it, as it happens: see [Changes](#changes). | |
| **Automations on** | sensor | How many of its automations are on. Off to start. | |
| **Running** | binary sensor | On while an automation or script of it is running. Off to start. | |

Entity IDs are made from the function's name when its device is made (`select.porch_version`, `switch.porch_pause`).
Renaming the function renames its device; its entity IDs stay as they are, as with any device in Home Assistant, and
you can rename them yourself.

A function with Node-RED flows working on its pieces is named so: **Porch (Node-RED hybrid)**. Making a version active
from Home Assistant changes only the Home Assistant side; the flows aren't switched (see
[Node-RED and blueprints](versions.md#node-red-and-blueprints)). Its entity IDs still use the plain name.

The devices and entities carry no label, so they're never part of a function themselves.

Their states are what they say: the names of a function's versions, counts, times, and who switched or paused it.
Home Assistant's recorder keeps them as it keeps every entity's state (exclude them in its settings if you'd rather it
didn't).

### In the automation editor: which action is which

Pick a function's device as the target of an action and Home Assistant lists its own general actions, one group for
each kind of entity the device has. None of them names the board; each acts on one of the function's entities:

| Home Assistant lists | It acts on | So it |
|---|---|---|
| **Select option** | Version | makes the version you choose active |
| **Select next / previous / first / last option** | Version | makes the next, previous, oldest or newest saved version active (they are in the order they were saved) |
| **Turn on switch** | Pause | pauses the function |
| **Turn off switch** | Pause | ends the pause, whoever holds it |
| **Toggle switch** | Pause | pauses it, or ends the pause |
| **Press button** | Go back | makes active what the function was before its last switch |

An action another integration adds to selects, switches, buttons or scenes shows in the same list and acts on the same
entities; it isn't the board's. A "snapshot" listed under Scene is Home Assistant's kind (the states of entities),
not a [snapshot of the home](snapshots.md).

The board's own [actions](#actions) are listed under **Functions Board** in the action picker (search for it). Which
to use:

- **On a dashboard, or in a simple automation:** the entities. Version and Pause are enough.
- **To see first what a switch would do, to choose what happens to what the version doesn't have, or to use the
  answer:** [Make a version active](#make-a-version-active), with its dry run and its response.
- **To pause for as long as something lasts** (a maintenance toggle, nobody home): [Pause and resume](#pause-and-resume)
  with a `hold`, so ending that pause doesn't end one you or another automation still holds. Turning the Pause switch
  off ends every hold. The [blueprints](blueprints.md) do this for you.
- **To start an automation from what a function does:** its Status, Missing references and Changed since saved as
  state triggers, or its [Changes](#changes) event.

### Version

The options are the versions a person saved, oldest first. An auto-save (one taken before a switch) is among them
only while it's the version the function was last made from. The state is unknown when the function was never made
active from a version, or that version was deleted. The `version_id` attribute is the version's ID, and
`version_ids` gives each option's version ID (it isn't kept in the history). A version named "unknown" or
"unavailable" is shown with the start of its ID after it ("unknown (3a4b)"), since the bare word as a state means no
value to Home Assistant.

An option is the version **named so now**. Two versions of a function can't share a name (a save or a rename to a
name another has is refused), but a name can be used again once its version is deleted, and then it's the new
version's: an automation that chooses `Winter` gets whichever version is called Winter when it runs. To always mean
one version, use its ID (from `version_ids`) with the [Make a version active](#make-a-version-active) action, which
refuses an ID whose version is gone rather than take another. Two kept under one name from before that rule show with
the start of their IDs, `Winter (3a4b)` and `Winter (9c1d)`, and neither answers to `Winter` alone; rename or delete
one and the other is `Winter`. Such a label can't be given to another version as its name.

Choosing a version makes it active the way the board's **Make active** does, with these differences, since nobody
reviews it:

- **Whole or refused.** If anything would stop part of it, nothing is changed, and the reason is shown: a piece set
  up in YAML that differs from the version, a device the version's steps use that is gone (pick its replacement once
  on the board), an entity ID that something else has now (a light of the function's, too, deleted or renamed and
  its entity ID given to a new one: the version's steps would point at the new one), a step naming a light renamed
  since (it would point at nothing), two things answering to one saved piece, no room to keep a copy of what it
  would delete (by their size, not only how many), or something that couldn't be read.
- **What the version doesn't have** gets the function's own setting: **Park** unless you set otherwise on the board.
  What's shared with another function, or used outside this one, only leaves the function.
- **What's there now is saved first** as `Auto-save N, before "name"` when it isn't a saved version already (which
  automations are on and the saved checks count: one turned off by hand since, or a check changed, is saved first),
  and a snapshot of the whole home is taken first, so either can bring it back. A function that keeps 50 automatic
  saves with none to let go (the one it's going to is never let go) is refused: delete one first. The versions you
  saved yourself don't count toward those 50.
- A device it uses that is gone, whose replacement was picked on the board, is replaced each time without asking
  again.
- If something still fails part way, Home Assistant shows an error naming what wasn't done, and the Changes event
  says **Switch failed**. What was there before is the auto-save taken first: the error names it, and **Go back**
  returns to it.
- It is carried out whole whatever becomes of whoever asked: a script stopped, or an automation in restart mode
  triggered again, doesn't stop a switch half way.
- Asked while Home Assistant is still starting (an automation that runs at start), it waits until Home Assistant has
  started.
- Each thing it turns on or off, labels or renames is still the thing the plan was made for at the moment it is
  changed: another automation or light given that entity ID meanwhile is left alone, and the switch says so.

Choosing the version the function is already on makes it as
that version has it again.

### Pause

Pause is the board's own: while somebody pauses a function, its automations are held off, and when nobody does any
more each goes back to how it should be: what was on comes back on, what was off before stays off. Anyone signed in
may use it.

The switch is **on while anybody pauses the function**. Turning it on always takes, even when none of the function's
automations is on: whatever is turned on later is held off too. `held_by` says who pauses it, `paused` lists the
automations that come back on when it ends, and `paused_count` counts them.

**Who holds it.** A pause has one hold for each who asked for it: a person (the board, this switch, or the actions
with no `hold`), and each automation that paused it with a hold of its own (the [blueprints](#blueprints) give
theirs). The automations come back on when the last hold is let go. Resume with a hold lets go of that one only, so a
maintenance switch turned off doesn't end a pause a person, or a vacation, still holds. Resume from the board or this
switch is a person ending the pause: it lets go of every hold, and the board says whose. An automation deleted while
it holds a pause holds it until a person resumes. A hold of your own can't start with `@` (that's the board's), and a
function has 49 at most; a person's always fits.

**What is held, and what comes back on:**

- Each automation is known by who it is, not by its entity ID: one renamed is still held, and another given its old
  entity ID isn't taken for it.
- One put in a paused function is held off like the rest. One taken out is no longer held, and goes back to how it was.
- One in two functions stays off while either is paused, and comes on when neither is.
- One you **turn on by hand** while it is held stays on; the rest stay off, and the function is still paused. Pausing
  again holds it too. One you turn off by hand again is off for good: Resume doesn't turn it on.
- One that is **unavailable** when it should be switched is switched by itself once it's back. So is one Home
  Assistant didn't switch when asked: it is asked again, three times, half a minute apart. If it still hasn't
  switched, the request stays, and may be carried out when another change is; Pause or Resume asks again at once.
  The Pause switch's `not_switched` lists each one: its `entity_id`, what it should be (`to`), `why` it isn't, and
  whether it is asked `again` by itself.
- Deleting the function ends its pause.

**A version made active while paused.** From Home Assistant, a version never ends a pause: its configs are written,
what it has off is off, and what it has on comes on when the pause ends. The newest decision is the one that counts:
make another version active before the pause ends, and that one says what comes on. Until then Status says Paused.
Made active from the board it's a person's: it ends this function's pause, and says whose holds it ended. An
automation another function's pause holds waits for that one either way (`held_elsewhere` in the answer and the dry
run). A pause is never saved in a version or put back from a snapshot. **Go back** and the automatic save before a
switch go by how the automations should be, not by the pause having them off.

**Refused while paused.** Home Assistant turns some automations on by itself as it loads them: one switched back on
in its settings, and one whose config has `initial_state` true, in any form Home Assistant reads as true, a
blueprint's included. The integration never has Home Assistant load such a one while a pause holds it, since it could
run before it is turned off again. A whole switch that would is refused before anything is written; a snapshot's Put
back leaves that one automation as it is and says so; Undo of a delete, and **Make it again** from a kept copy, make
nothing and keep the copy. Each names the function to resume first. That goes for any function's pause that holds the
automation, not only the one being switched. Any other automation made again during a pause is made off, and comes on
with the rest when the pause ends. Whose pause that is counts from before it is there: Home Assistant remembers the
labels of one it deleted for a while and gives them back, so one a paused function had is that function's still.

**Made again only in part.** If Home Assistant refuses a step on the way (its config, or its labels), an automation made
off that way **stays off until it is finished**, whichever function it is in by then, through a restart, and whether or
not the pause ends. Its own config is saved last, so until then it says so itself: a note in its description, which you
can read in Home Assistant, and `initial_state: false`. The note goes when it is finished.

- Trying again finishes it, and so does a version of any function that has it, made active whole. Putting back its config
  alone does so once it has the label it was made for; until then the message names the label.
- Turning it on yourself (or **Turn on** on the board) turns it on as it is. Until it is finished, a restart of Home
  Assistant has it off again.
- To keep it as it is without finishing it, delete the note from its description and set its `initial_state` yourself.

The Pause switch lists it under `not_switched` in the function it is in.

**The same ID is the same automation.** To Home Assistant, one deleted and made again under the same ID is the one that
was there: it gives it back its labels and settings. So does a pause: with the integration turned off meanwhile, it
can't have heard of the deletion, and Resume turns the new one on if the old one was on. Home Assistant's own
editor gives every new automation a new ID.

**Off in a version, and `initial_state` true.** With no pause, such an automation is on for a moment each time Home
Assistant loads it, as its own config says, before it is turned off; what triggers it in that moment runs it. That is
so whenever a switch writes its config, makes it again or enables it again, and when a copy of it is made again. One
that was disabled comes up as it was then, so it may be on for a moment too. The dry run lists them
(`on_for_a_moment`), and so does the board before you make a version active. The same goes for each start of Home
Assistant: it comes up on, and is [turned off again](#after-home-assistant-starts) a moment later. To have it never come on by itself, take `initial_state` out of its config.

A function can't be hidden from the board while it is paused. If one is hidden some other way, whoever holds its pause
can still end it: the `resume` action takes a hidden function too.

Pause is about which automations are turned on. It doesn't stop a script that is running, and says nothing about
what the lights or doors are doing.

The board's own Pause, Resume and choices (**Turn on**, **As saved in**) are the same: carried out by the integration,
by the same rules, whether asked from the board, this switch or the actions. **As saved in** is said in Changes as a
version made active, on and off only, when all of it was done, and as a switch that failed (`partly` or `not_done`)
when it wasn't. **Turn on** and **As saved in** end the function's pause, every hold with it.

The board's Undo of Pause lets go of the pause it took, now; its Undo of Resume takes it again, now. What was decided
in between stands: an automation you switched yourself, or a version made active since, isn't put back to before. An
old Undo never ends a pause somebody has taken again since. Undo is kept until Home Assistant restarts.

### After Home Assistant starts

Home Assistant brings each automation back on or off as it last was, with two gaps. It writes down which are on every
15 minutes and when it stops cleanly, so after a power cut an automation can come back as it was before your last
switch. And `initial_state` in an automation's config decides at every start, whatever was decided since.

So once Home Assistant has started, the integration looks at each automation that a version, **Turn on**, **As saved
in**, Undo or Resume set last. One that came up otherwise is turned on or off again, and the function's
[Changes](#changes) says so (`corrected_after_start`), naming them.

- **One switched some other way since is left alone**: by you, on a dashboard or a box of the board, or by another
  automation. That was the newer decision. (After a power cut, Home Assistant may itself have forgotten that switch.)
- A paused function comes back paused, and stays so: what is on is the pause's to say.
- A parked automation stays off until somebody turns it on.
- One that is in no function any more is left as it came up.
- It is known from the first switch made with 0.38.2. An automation nothing of the board has set since is left alone.
- Until it is put right, a moment after the start, an automation that came up on can run.

### Go back

Makes active what the function was before its last switch, as the Version select would. It's unavailable until a
switch has been made, and once that version is deleted. After a switch that failed part way it returns to what was
there before that switch.

### Status

| State | Means |
|---|---|
| All on | Every automation of the function is on. |
| Paused | Somebody pauses the function, even with all its automations off anyway. (One turned on by hand since can be on; the `on` attribute counts it.) |
| As saved | On and off exactly as the version it's told against has them (the one it was last made from, else the newest). |
| Partly on | Some on, some off, in no arrangement a version defined. |
| All off | Every automation off, and nobody pauses the function. |
| Some unavailable | At least one automation is neither on nor off (unavailable: not loaded, or a config Home Assistant couldn't set up) and at least one is. Said before any of the others but Paused, so "All on" always means all of them. |
| No automations | The function has none. |

It's unknown while none of its automations is on or off (all unavailable). Its attributes count them: `automations`,
`on`, `off` and `unavailable`.

### Changed since saved

Off when the function is as the version it was last made from has it; on once something a version keeps has changed
(a step, a setting, a helper's settings, a registry setting, its pieces). Turning automations on and off doesn't count.
It's unknown when the function was never made active from a version. It's looked at again a little while after
something changes (15 seconds or so), not at once.

## Changes

The **Changes** event entity fires when something happens to the function, with what it was in its attributes:

| Event type | When | Attributes |
|---|---|---|
| `version_made_active` | A version was made active, from the board or from Home Assistant. | `version`, `by`; `onoff_only` when only on and off were set; `nodered_flows`, the flows it didn't switch, and `blueprints_changed`, when there are any; `also_changed` and `also_in`, when it rewrote pieces another function has too: which pieces, and which functions |
| `version_saved` | A version was saved. | `version`, `by`; `auto` for an auto-save |
| `version_deleted` | A version was deleted on the board. | `version`, `by`; `count` when all of them were |
| `switch_failed` | A switch was refused, or not all of it was made. | `version`, `by`, `code`, `why` |
| `paused`, `resumed` | Pause or Resume, on the board or from Home Assistant. | `by`, `count` |
| `corrected_after_start` | Automations came up otherwise than they were left when Home Assistant started, and were put right: see [After Home Assistant starts](#after-home-assistant-starts). | `count`, `why`: which were turned on or off again |
| `edited` | The function changed, other than by a switch of its own (an automation edited, a helper's settings). | `version`: the one it was made from; `by_function`, `by_version` and `pieces` when a version made active in another function rewrote pieces both have |

`by` is the person who asked, or **Home Assistant** when an automation or script did.

```yaml
triggers:
  - trigger: state
    entity_id: event.porch_changes
    not_from: unavailable
conditions:
  - condition: template
    value_template: "{{ trigger.to_state.attributes.event_type == 'switch_failed' }}"
actions:
  - action: notify.notify
    data:
      message: "Porch: {{ trigger.to_state.attributes.why }}"
```

Trigger on the entity's state, as here, and look at the event type in a condition: the state is when it was said, so two
failures one after the other are heard as two. (`not_from` leaves out the entity coming back after a restart.) The
[Tell me](#blueprints) blueprint does the same.

### Loops

A switch asked for by something its own last switch set off is refused. An automation that reacts to a function's
Version, Changes or any change a switch made, and asks to switch that same function again within a minute, gets an
error and nothing is changed. Such a refusal fires no event, so it can't set itself off again. Switching another
function in reaction is fine, and so is one script that makes a version active, waits, and makes another active: its
own next step is not a reaction.

A loop that goes round by way of something else (a helper one automation flips and another hears) has no such tie to
the last switch, so there is a second limit: Home Assistant may switch one function six times in a minute. The next
one is refused, saying so. Switches you make on the board aren't counted.

## The board's device

| Entity | Kind | What it says or does |
|---|---|---|
| **Functions with a problem** | sensor | How many functions have something their automations or scripts use gone, and which. Unknown until that was looked for. |
| **Parked** | sensor | How many pieces are parked, in every function. |
| **Last snapshot** | sensor | When the newest snapshot of the whole home was taken. |
| **Take a snapshot** | button | Takes a snapshot of the whole home, kept with those taken before a change. |

## Actions

For scripts and automations. Each answers with what it did; in the action's editor, turn on **response variable**
to use it.

**Which function.** Every action but Take a snapshot is for one function. In the action's editor, pick one of the
function's entities, or its device, as the action's target. In YAML either works: a target, or
`function` (its label's ID, or its name), as the tables below have it. An area, a label as a target, two functions
at once or the board's own device is refused.

### Make a version active

`functions_board.make_version_active`

In the action's editor, pick the function's **Version** entity as the target, then choose one of its saved versions
from the list under **Version**: nothing to type. (The function's device works as the target too.) The list is the
Version entity's own options. In YAML either way works, as it always has: a target, or `function`.

| Field | |
|---|---|
| target | The function's Version entity (or its device). An area, a label, two functions or anything that isn't one function's is refused. |
| `function` | In place of a target. The function: pick its label in the action's editor (that gives its ID), or write its label's ID or its name. A label's ID is always that label's function, even when another function is named the same as it (a function renamed keeps its label's first ID); a label that isn't a function on the board, such as one hidden from it, is refused and nothing changes. Text written the way an ID is (lowercase letters, digits and underscores) is only ever an ID: one deleted is refused, never read as a name. Write a name with its capitals or spaces as it shows. |
| `version` | The version, by ID or by name. An ID is always that version, and 32 letters and digits are only ever an ID (one deleted is refused; no version can be named so); a name is the version named so now (see [Version](#version)). Two kept under one name from before that rule: give the ID. |
| `not_in_version` | What to do with what's in the function now and not in the version: `park`, `leave` (take it out of the function and leave it as it is) or `delete` (a copy is kept). Left out, or `as_set` (the form's first choice), the function's own setting. |
| `on_off_only` | Only turn its automations on and off as the version has them, and change nothing else: no auto-save, no snapshot of what's written, and the version isn't noted as active. An automation parked, taken out of the function, turned off in the registry, gone or unavailable is left as it is and listed. |
| `dry_run` | Change nothing: answer with what it would do, the auto-save it would take, and why it would be refused. |

```yaml
action: functions_board.make_version_active
data:
  function: Porch
  version: Winter
  dry_run: true
response_variable: plan
```

The answer: what it would write, make again, put back in, turn on and off, and set; what the version doesn't have,
split as it would be carried out (`park`, `take_out`, `delete`: what can't come back whole from a copy is parked
instead of deleted, and what isn't an automation, script, scene or helper only leaves); what would only leave the
function because it's shared; pieces set up in YAML (left as they are); `refused`, the reason it would be refused, or
none, which includes what the switch itself checks before it starts (room for the auto-save, room for
the copies of what it would delete); the Node-RED flows it wouldn't switch and the blueprints changed since. With `on_off_only`, only `turn_on`,
`turn_off` and `left_alone` (each with why). While the function is paused, what it would turn on is under
`wait_for_resume` instead (their names; `wait_for_resume_ids` their entity IDs), and `paused_by` says who holds the
pause. `on_for_a_moment` lists what the version has off and comes on first, as its own config says. Of two pieces of
one name, each has its entity ID beside it. `held_elsewhere` lists what another function's pause would keep off (`name`, `entity_id`, `function`). With `on_off_only`, an automation the version has
that is unavailable fails the call (it isn't set yet: it is, by itself, once it's back); one parked, taken out, disabled or gone is left alone.

Every answer, a dry run's too, says which function and version it took the words for: `function` (its label's ID),
`function_name`, `version` (its name) and `version_id`. Done, it also says what waits: `waiting_for_resume` (the automations
the version has on that stay off until the function's pause ends), `paused_by` and `held_elsewhere`, so an automation
reading the answer can tell made active and running from made active and waiting.

A function's ID is its label's, and a label deleted and made again can be given the same ID (Home Assistant makes the
ID from the name): an automation that named the old one then acts on the new one.

Done, it answers `made_active` (false for `on_off_only`, which never makes a version active), the entity IDs parked
and deleted, `left_alone`, and `warning` when everything was done but which version the function is now couldn't be
written. Refused or failed part way, it's an error, as with the Version select; so is that warning from the Version
select and Go back.

### Save a version

`functions_board.save_version` with `function`, `name` and an optional `description`: saves the function as it is now
and notes it as the version the function is. Answers its `version_id`. A name one of the function's versions has
already is refused (capitals and spaces at the ends aside), as it is on the board: two saves asked at the same moment
under one name keep one.

### Take a snapshot

`functions_board.take_snapshot` with an optional `name` and `description`. With a name it's kept until you delete it
(up to 25 named ones); without, it's kept with the snapshots taken before a change (the newest few, as set under
**Retention…**), and one the same as a snapshot already kept there isn't kept again (`stored: false`). Answers its
`snapshot_id`.

### Pause and resume

`functions_board.pause` and `functions_board.resume`, each with `function` and an optional `hold`: the board's Pause
and Resume, exactly as the function's [Pause](#pause) switch turned on and off. Anyone signed in may use them.

`hold` is who holds the pause, as a name of your own (the blueprints give their automation's ID). Left out, it's a
person's. Resume with a hold lets go of that hold only and turns the automations on when no other hold is left; with
none it ends the pause whoever holds it.

- `pause` answers `turned_off` (the automations it turned off now), `paused` (everything Pause holds after),
  `paused_count` and `held_by`. It always takes: with nothing on it turns nothing off and is still paused; while
  paused already it adds its hold.
- `resume` answers `turned_on`, `still_paused` (what doesn't come on yet: another hold is left, or it is unavailable
  and comes on by itself once it's back), `paused_count`, `held_by` (who still holds it) and `let_go`: what it didn't
  turn on because another function's pause holds it (`why: held_by`, with that function). With nothing held, or
  another hold left, it turns nothing on.

If some of them didn't turn off or on, it's an error naming them; the ones that did are remembered all the same.

```yaml
# a vacation hold: pause the function now, resume it when someone is home again (a pause a person holds stays)
- action: functions_board.pause
  data:
    function: porch
    hold: vacation
- wait_for_trigger:
    - trigger: state
      entity_id: zone.home
      from: "0"
- action: functions_board.resume
  data:
    function: porch
    hold: vacation
```

### Go back

`functions_board.go_back` with `function`: makes active what the function was before its last switch, as its
[Go back](#go-back) button does (whole or refused, for an administrator or an automation). With
`dry_run: true` it changes nothing and answers with the version it would go back to and what that would do, in the
shape of [Make a version active](#make-a-version-active)'s dry run. Done, it answers the `version` and `version_id`
it went back to, `made_active`, and what it parked or deleted. With nothing to go back to it is refused.

### Blueprints

Five [blueprints](blueprints.md) use these actions and entities without writing an automation: a version while
something is on, pause functions while something is on, home and away, tell me when a switch fails or something
goes missing, and a snapshot every night.

## Who may

Administrators and automations (and scripts they run) make versions active, go back, save versions and take
snapshots. Anyone signed in may pause and resume. A person who isn't an administrator gets an error for the rest.

## Turning it off

In the integration's **Configure**, untick **Show each function in Home Assistant as a device with entities**. The
devices and their entities are taken away (automations using them will say so); tick it again and they come back,
their entity IDs made again from each function's name. The actions are there either way.
