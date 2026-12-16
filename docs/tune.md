# Tune

Most of looking after a home isn't writing new automations. It's changing a delay from 5 minutes to 10, nudging a
threshold, making a timer longer, or switching off one step for a while, and wanting to know what that does before
it's live. **Tune** does that in place, without opening an editor. [All the documentation](README.md).

- [Opening Tune](#opening-tune)
- [What Tune shows](#what-tune-shows)
- [What can be tuned](#what-can-be-tuned)
- [A value that isn't listed](#a-value-that-isnt-listed)
- [Pinning a value](#pinning-a-value)
- [A step's menu](#a-steps-menu)
- [The function's Tune](#the-functions-tune)
  - [Arrange](#arrange)
  - [Linked values](#linked-values)
  - [Presets](#presets)
- [Make this a setting](#make-this-a-setting)
  - [A setting changes live](#a-setting-changes-live)
  - [Make it fixed again](#make-it-fixed-again)
- [Review](#review)
- [Try in sandbox](#try-in-sandbox)
- [Save](#save)
- [Changes not saved yet](#changes-not-saved-yet)
- [What Tune doesn't do](#what-tune-doesnt-do)

## Opening Tune

- The **Tune** tab of [the panel](board.md#the-panel) a selected box opens: one automation, script or helper.
- **Tune** in the toolbar opens [the function's Tune](#the-functions-tune): what you pinned across all its parts, then
  each other part's main values. It is the **Tune** tab of [the function's own panel](board.md#the-functions-own-panel),
  beside Problems and Checks.

Tune opens in the drawer beside the board (a sheet on a phone). It works in either mode, but saving needs Full manager.

## What Tune shows

An automation or script reads as what it does, with the values you can change in place:

- **When** (its triggers), **Only if** (its conditions) and **Then** (its actions), each step **a sentence**, with what's
  inside an if, a choose, a repeat or a parallel step indented under it.
- Where a sentence has a number or a time, that is **a control in the sentence**: "Porch motion has been off for
  **[3 min]**", "Porch brightness is below **[30]** lx", "Between **[5:30 PM]** and **[11:30 PM]**", "Turn on Porch
  light, brightness **[60]** %, over **[2]** s", "Wait **[2 min]**".
- A value's **unit** is said after it where it's known: the sensor's own on a threshold, % on a percentage, s on a
  fade, K on a color temperature.
- **A duration is one number and its unit** (s, min or h). One that needs more (1 h 1 min 1 s) keeps three fields.
- A step with nothing to change is still a line, quieter, so the automation reads whole.
- A **pin** after each value, and **⋮** at the end of a step for [its menu](#a-steps-menu).

Point at a step and the box it names lights up on the board. At the top: its name and whether it's on (or **Read
only**). Edit, Turn off and Runs are the panel's own, above the tabs.

A **blueprint automation** shows its inputs, each under the blueprint's own name with its own picker. A **helper** shows
its settings.

## What can be tuned

Shown without asking, because they are what gets tuned:

- **How long**: a trigger's or condition's *for*, a delay, how long a wait gives up after.
- **Thresholds**: above and below.
- **Times of day**.
- **Numbers an action is given**: a brightness, a temperature, a volume, a position, a fade, how many times a repeat
  runs.
- **A blueprint automation's inputs**, and **a UI helper's settings**, as in its Home Assistant dialog: a timer's
  duration, a number's minimum, maximum, step and how it's shown, a counter's start, step and limits, a dropdown's
  options, a text's length and pattern, a date and time's parts.

Each value is written back the way it was written: a delay of `00:05:00` stays that form, and `{ minutes: 5 }` stays a
mapping. A template is shown, not tuned: **Explain** it from the step's menu, or open it in Home Assistant's editor or
Template Studio.

## A value that isn't listed

Everything else that can be changed is one click away. **Add a value not listed…** at the foot lists it:

- in a step: the **state** a trigger waits for or a condition checks, a sun trigger's offset, a **text** an action sends
  (a message, a title, an option, an effect), each said by its step;
- the automation's own **name**, **description**, and what happens **if it's started again while running** (and the most
  runs at once, when it has that).

Pick one and its control appears where it belongs: in its step's sentence, or under **Settings** at the foot. It stays
for as long as the page is open. To keep it there for good, **pin it**. A value you changed stays in view until it's
saved or discarded.

## Pinning a value

Press the **pin** after a value to pin it, and again to unpin it. A pinned value shows at the top of
[the function's Tune](#the-functions-tune), so the handful of values you change most are in one place.

- Each press is kept at once, and is a step for the toolbar's **Undo**.
- Pins belong to the function, so everyone using the board sees the same ones.
- A pin follows its step by what the step is (its name, or what kind of step it is and what it acts on), so it stays on
  the right value when steps are added or moved and values change.
- Two steps exactly alike can't be pinned apart: their pins are off and say so, until you give one a name (an alias) in
  Home Assistant's editor.
- A pinned value whose step is gone is listed at the foot so you can unpin it.

## A step's menu

**⋮** at the end of a step holds what's used less often:

- **Switch this step off** (or on). It sets `enabled: false` on the step, as Home Assistant's own editor does
  ("Disable"): it stays in the config, marked **Off**, and does nothing until you switch it back on. Use it to try an
  automation without one of its steps, or to stop a reminder for a while without losing it.
- **Explain** a template in the step ([Template Studio](template-studio.md#explain-a-template)).
- **Replace…** something the step names that's gone ([Replace](replace.md)).
- **Make … a setting**, or **Make … fixed again** ([below](#make-this-a-setting)).

## The function's Tune

**Tune** in the toolbar is the function's own: the delays, thresholds and times of all its automations, scripts and
helpers in one place. Change what you need, try it in the sandbox, save. It is never empty:

- **Pinned**: the values you pinned, each in its step's sentence, under the part it's in (or in groups of your own),
  with its pin pressed. Press the pin to unpin it.
- **From the other parts**: for every part with nothing pinned, its **main values**, four at most, each with a pin. Tune
  picks them in this order: how long (what the automation does first: a delay, a wait's limit; then what starts it;
  then what it checks), thresholds, times of day, levels, then any other number. For a blueprint automation they are
  its first inputs; for a helper, a timer's duration or a counter's start.
- **All its values** beside a part's name opens that part's own Tune.

With nothing pinned, it shows each part's main values and says so. A part set up in YAML has nothing to change here, so
it's left to its own Tune, where it's shown read only.

### Arrange

**Arrange** at the top lays out what's pinned. The layout belongs to the function, so everyone using the board sees the
same, and every change is a step for the toolbar's **Undo**.

- **Groups**: **Add a group** and name it (Evenings, Away, Safety…), move groups up and down, delete one (its values
  stay pinned, under **Other values**). With no groups, values show under the part they're in. **Group by sections**
  makes a group for each of the board's [sections](big-functions.md) holding pinned values, named as the section is.
- **Each value**, named by its sentence with what it is now ("Wait 2 min"): move it up or down under its heading, give
  it a name of its own ("Porch stays lit"), put it in a group, link it (below), or unpin it.
- **Add values**: choose any part of the function, then **Pin** any of its values, listed or not, without opening the
  part.
- **Unpin all** at the foot unpins every value of the function.

### Linked values

Some values should always match: the same delay written in three automations, or one threshold that two automations
check. **Link** a value to another one in Arrange and Tune shows them as **one control** that sets every place
("Linked: 3 places", with the places listed under it). Each place keeps the way it was written: a delay written as
`00:10:00` stays a string, one written as `minutes: 10` stays a mapping, and one written as `600` stays seconds.

- Only values of the same kind link: a duration with a duration, a number with a number, a time with a time, a choice
  with the same choices. A value that can't be saved here (set up in YAML) can't be linked.
- When linked values differ (one was changed somewhere else), the control says **Out of step**, lists each place's
  value, and offers **Make them all …** with the first one's value.
- A linked set moves between groups together.

### Presets

A **preset** is a named set of the pinned values, such as Summer and Winter, or Home and Away.

- **Save as preset…** keeps the values shown now under a name (Enter saves, Escape cancels).
- A preset's menu has **Apply**, **Update to the values shown**, **Rename** and **Delete**.
- **Apply** puts the preset's values in as your unsaved changes, each written in its place's own form. Nothing changes
  in your home yet: **Review** lists what would, **Try in sandbox** runs it, and **Save** writes it as one step for the
  toolbar's **Undo**, named for the preset ("Apply Summer to Garage").
- A preset whose values match what's shown is marked with a check.
- A value the preset holds that isn't pinned any more, or can't be saved here, is left as it is, and Apply says how
  many.

A preset is the board's own: what it saves into Home Assistant is plain values in your automations, so your home works
the same without the board.

## Make this a setting

A value written into an automation can only be changed by editing the automation. **Make … a setting** (in
[its step's menu](#a-steps-menu), or the knob beside a linked value; Full manager) moves it into a **helper** of its own that the automation reads, so you can change it
from Tune, a dashboard, a voice assistant or another automation, without editing the automation.

It's offered only where Home Assistant can read a helper:

| The value | The helper | How the automation reads it |
|---|---|---|
| A trigger's or condition's **for**, a **delay**, a wait's **timeout** | a number helper, in minutes (or seconds, if the value isn't whole minutes) | a template: `{{ states('input_number.x') \| float(5) * 60 }}` |
| A numeric state's **above** or **below** | a number helper | by name: `above: input_number.x` |
| A time trigger's **at**, a time condition's **after** or **before** | a date/time helper, time only | by name: `at: input_datetime.x` |
| A repeat's **count**, a number an action sends (a brightness, a temperature) | a number helper | a template: `{{ states('input_number.x') \| int(40) }}` |

It isn't offered for a state trigger's **to** or **from** (Home Assistant takes no helper there), a value in a blueprint
automation (its inputs are the blueprint's), or a value set up in YAML.

Make this a setting shows **what changes** (each place and its value now) and **the helper**: its name, and for a
number its minimum, maximum and step, which you can change before it's made. **Try in sandbox** runs the function with
the helper in place first. **Make it a setting** then, as **one step** for the toolbar's **Undo**:

1. makes the helper (as **Settings → Devices & services → Helpers** would),
2. gives it the value it had,
3. labels it with the function,
4. changes each place to read it.

Where a template reads the helper, it **falls back to the old value** if the helper can't be read (deleted, or not loaded
yet), so the automation goes on as it did. A **linked value** becomes one helper that every place reads.

### A setting changes live

A setting shows in Tune as its helper's value, marked **Live**, with "Setting: *its name*" beside it. Change it and let
go (or leave the field), and it's set at once in your home with the helper's own action, as a dashboard would (Full
manager). Each change is a step for the toolbar's **Undo**. A setting isn't part of **Save**, presets or Review: it has
no unsaved state. In a version's tab it's shown, not changed.

### Make it fixed again

**Make … fixed again** (in the step's menu) writes the helper's value back into the automation (a duration as `HH:MM:SS`, as Home
Assistant's editor writes one), so it no longer reads the helper: one step for **Undo**. If nothing else uses the helper
any more, it offers to delete it, with the board's own **Delete** (and its Undo). Something else still using it, it
stays.

## Review

The count of changes beside **Save** opens **Review**, which lists what changes, in words:

- "Motion stops · For: 5 min → 10 min"
- "Garage door is closed: switched off"

and what else uses what you changed ("Garage open timer is also used by Porch light at night"), so a helper changed for
one automation doesn't surprise another. That list comes from the same look through your home as
[Where used](where-used.md).

## Try in sandbox

**Try in sandbox** opens the [sandbox](sandbox.md) with your changes in place of what's saved: an automation's or
script's new config, a blueprint filled in by Home Assistant from your new inputs, a helper's new settings as its
state. See what the function would do before anything changes in your home. The **←** at the top of the sandbox comes
back to Tune, with your changes as you left them.

## Save

**Save** (Full manager) writes only what you changed. Every other step and key is saved exactly as it was read,
including ones the board doesn't know about, and an unedited config would save byte for byte the same.

- Several parts saved together are **one step** for the toolbar's **Undo**.
- The [snapshot](snapshots.md) before the session's first change is taken, as for any change.
- Before writing, Tune reads each part again. If something changed somewhere else since you opened it (in Home
  Assistant's editor, on another board), **Save** is off and says which, rather than writing over that change. Close
  and reopen Tune to start from what's there now.
- An automation or script is saved through Home Assistant's own config API (rewriting `automations.yaml` or
  `scripts.yaml` as its editor does); a helper through Home Assistant's own helper update.

## Changes not saved yet

Closing Tune with changes not saved keeps them, and says so, with a way back: open Tune on the same box again and
they're still there, until you save or discard them. A click on the board beside Tune doesn't close it while you have
changes: it says so, and **✕** still closes it (keeping them).

## What Tune doesn't do

- **Add, move or delete steps**, or edit YAML: that's Home Assistant's editor's job. **Edit**, at the top of the panel,
  takes you there.
- **Change something set up in YAML**: it's shown as it is, read only, and changed in its file.
- **Change a saved version**: in a version's tab, Tune is read only. [Versions](versions.md) has its own way to make a
  version active.
