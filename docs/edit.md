# Edit

Most of looking after a home isn't writing new automations. It's changing a delay from 5 minutes to 10, nudging a
threshold, picking another light, adding a condition, or switching off one step for a while, and wanting to know what
that does before it's live. **Edit** does that on the board: the small changes in place, and anything else in Home
Assistant's own editor for that one step, opened where the step is. [All the documentation](README.md).

Edit was called Tune before 0.37.0. What was **Edit** then (Home Assistant's editor for the whole automation) is
**Open in Home Assistant** now.

- [Opening Edit](#opening-edit)
- [What Edit shows](#what-edit-shows)
- [What is shown as a value](#what-is-shown-as-a-value)
- [A value that isn't listed](#a-value-that-isnt-listed)
- [Pinning a value or a step](#pinning-a-value-or-a-step)
- [Opening a step: Home Assistant's own editor](#opening-a-step-home-assistants-own-editor)
- [Adding, moving, duplicating and deleting steps](#adding-moving-duplicating-and-deleting-steps)
- [A step's menu](#a-steps-menu)
- [Settings: name, description, run mode](#settings-name-description-run-mode)
- [A blueprint automation](#a-blueprint-automation)
- [A helper](#a-helper)
- [The function's Edit](#the-functions-edit)
  - [Find](#find)
  - [Drag into order](#drag-into-order)
  - [Arrange](#arrange)
  - [Linked values](#linked-values)
  - [Presets](#presets)
- [Make this a setting](#make-this-a-setting)
  - [A setting changes live](#a-setting-changes-live)
  - [Make it fixed again](#make-it-fixed-again)
- [Review](#review)
- [Try in sandbox](#try-in-sandbox)
- [Deploy](#deploy)
- [Deleting a part](#deleting-a-part)
- [Changes not deployed yet](#changes-not-deployed-yet)
- [What Edit doesn't do](#what-edit-doesnt-do)

## Opening Edit

- The **Edit** tab of [the panel](board.md#the-panel) a selected box opens: one automation, script or helper.
  Double-click an automation or script (or press Enter on it) and it opens there.
- **Edit** in the toolbar opens [the function's Edit](#the-functions-edit): what you pinned across all its parts, then
  each other part's main values. It is the **Edit** tab of [the function's own panel](board.md#the-functions-own-panel),
  beside Problems and Checks.

Edit opens in the drawer beside the board (a sheet on a phone).
**Open in Home Assistant**, at the top of a box's panel, is Home Assistant's own editor for the whole automation.

## What Edit shows

An automation or script reads as what it does, with the values you can change in place. Over its steps are buttons
for its sections (**When**, **Only if**, **Then**, **Settings**), which go there in a long one; each heading has the
color its kind has in the list.

- **When** (its triggers), **Only if** (its conditions) and **Then** (its actions), each step **a sentence**, with what's
  inside an if, a choose, a repeat or a parallel step indented under it.
- Where a sentence has a number or a time, that is **a control in the sentence**: "Porch motion has been off for
  **[3 min]**", "Porch brightness is below **[30]** lx", "Between **[5:30 PM]** and **[11:30 PM]**", "Turn on Porch
  light, brightness **[60]** %, over **[2]** s", "Wait **[2 min]**".
- A value's **unit** is said after it where it's known: the sensor's own on a threshold, % on a percentage, s on a
  fade, K on a color temperature.
- **A duration is one number and its unit** (s, min or h). One that needs more (1 h 1 min 1 s) keeps three fields.
- A step with nothing to change is still a line, quieter, so the automation reads whole.
- An **arrow** at the start of each step [opens it](#opening-a-step-home-assistants-own-editor); at its right edge,
  **⋮** for [its menu](#a-steps-menu) and then its **pin**, so the pins are one column down the side.
- Under each of When, Only if and Then: Home Assistant's own **Add** button.

Point at a step and the box it names lights up on the board. At the top: its name and whether it's on (or **Read
only**). Open in Home Assistant, Turn off and Test are the panel's own, above the tabs.

Under the steps is **Settings**: its name, description and run mode. A [blueprint automation](#a-blueprint-automation)
shows its inputs and what it does with them. A [helper](#a-helper) shows its settings.

## What is shown as a value

Shown as controls in the sentences without asking, because they are what gets changed most:

- **How long**: a trigger's or condition's *for*, a delay, how long a wait gives up after.
- **Thresholds**: above and below.
- **Times of day**.
- **Numbers an action is given**: a brightness, a temperature, a volume, a position, a fade, how many times a repeat
  runs.
- **A blueprint automation's inputs**, and **a UI helper's settings**, as in its Home Assistant dialog: a timer's
  duration, a number's minimum, maximum, step and how it's shown, a counter's start, step and limits, a dropdown's
  options, a text's length and pattern, a date and time's parts.

Each value is written back the way it was written: a delay of `00:05:00` stays that form, and `{ minutes: 5 }` stays a
mapping. A template is shown, not a control: **Explain** it from the step's menu, or open its step.

## What the past week shows

Under a step whose trigger or condition is one entity's state or number, Edit says what that entity's recorded history
shows for the step **as it is written now**:

- a trigger: how often it happened in the past 7 days. With a wait ("has been on for 5 min"), how many of those times lasted
  that long, and the longest it ever was: "this happened 3 times. 2 times it lasted 5 min or longer (the longest: 30 min)".
- a number against a threshold: how often it was crossed, and between what the number was in those days.
- a condition: how much of the time it was true.
- where the entity was unavailable or unknown for part of it, for how long: what happened then isn't known, so a count over it is
  said as **at least**. Where it was that all the time, there is nothing to go by, and that is said.
- a condition at the top of an automation's **Only if**, of any kind (a template too): **how often it stopped the automation**,
  "This condition stopped the automation 4 times". That comes from the integration's own record of each stop, not from the
  history. It counts from when the automation was last changed if that is within the week (and says so). The record holds the last
  few hundred stops of an automation: where it goes back less than a week, the count says since when. It is said of
  the condition as it is saved: change or move it and the count goes until you deploy.

Change the wait or the threshold and the line changes as you type, before anything is saved: make a wait longer than the
thing ever lasts and it says so.

It is about that one step by itself: whether the automation would have gone on to do anything is for
[the sandbox](sandbox.md) and the line above Save, which try the whole of it. It is about the days Home Assistant recorded: an
entity recorded for three days says "Past 3 days". And it needs Home Assistant's history; without it, or for a step the
rows can't speak to (a template, a value read from a helper, several entities at once, a state trigger that names no state),
nothing is said rather than something guessed.

## A value that isn't listed

Everything else that can be changed is one click away. **Add a value not listed…** at the foot lists it:

- the **state** a trigger waits for or a condition checks, a sun trigger's offset, a **text** an action sends
  (a message, a title, an option, an effect), each said by its step.

Pick one and its control appears in its step's sentence. It stays for as long as the page is open. To keep it there
for good, **pin it**. A value you changed stays in view until it's deployed or discarded.

## Pinning a value or a step

Every line has one **pin**, the last thing on it, at the right edge:

- a line with one value: the pin pins that value, and unpins it when pressed again;
- a line with no value to change: the pin pins the step;
- a line with more than one value: the pin opens a short list (each value, and the step itself) to pin or unpin;
- an open step: its pin, at the right of the foot beside **Done**, pins the whole step.

The pin is filled while anything of its line is pinned. What's pinned shows at the top of
[the function's Edit](#the-functions-edit), so the handful of things you change most are in one place: a value as its
control, a step as a module that opens to Home Assistant's editor there.

- Each press is kept at once, and is a step for the toolbar's **Undo**.
- Pins belong to the function, so everyone using the board sees the same ones.
- A pin follows its step by what the step is (its name, or what kind of step it is and what it acts on: its entities,
  devices, areas, floors and labels), so it stays on the right value when steps are added or moved and values change.
  When you change what a step is in its editor (pick another entity, say), its pins are shown going with it, and are
  written when you deploy, together with the change: in every function that pins it, and the presets that hold its
  values too. Discard leaves them as they were; Undo of the deploy puts them back, whichever function is open then.
- Two steps exactly alike can't be pinned apart: their pins are off and say so, until you give one a name (an alias) in
  Home Assistant's editor. Two steps alike but for the area, floor or label they act on are two steps, each with its
  own pin. A pin made before 0.37.3 on such a step is moved, the first time the part is read, to the step it still
  stands for alone.
- A pinned step or value whose step is gone is listed at the foot so you can unpin it.

## Opening a step: Home Assistant's own editor

The arrow at the start of a step (or **Edit this step** in its menu) opens the step **as Home Assistant's own editor for
it**, where its sentence was: the same pickers for entities, devices, areas and states, the same fields, the same
choices as in **Settings → Automations**, and the same menu on the step (its own **Edit in YAML** included). A choose,
an if or a repeat opens with the steps inside it.

- **Opening a step changes nothing.** Only what you do in it counts.
- The step comes up as it opens, so you see it from its first field, on a phone too.
- What you change is put in that step's place as a change that isn't deployed. The count beside **Save** goes up, and
  [Review](#review) says it.
- A step you changed there is written as Home Assistant's editor writes it today (an entity as a list, say). Steps you
  didn't open are saved exactly as they were read.
- **Done** under the step (or Home Assistant's own arrow on it) closes it back to its sentence.
- Deleted or duplicated from Home Assistant's own menu on the step, it is deleted or duplicated in your changes.

It is Home Assistant's editor, so it follows Home Assistant: a new kind of trigger or a changed field shows up here when
it does there. If it can't be loaded, the step says so, and **Open in Home Assistant** still works.

## Adding, moving, duplicating and deleting steps

- **Add trigger**, **Add condition** and **Add action** under each section are Home Assistant's own: its dialog picks
  the kind of step, and what it makes is added at the end of the section, open, ready to fill in.
- A step's menu has **Move up**, **Move down**, **Duplicate** and **Delete this step**.
- A step with others beside it has a **grip** at its start: drag it up or down among them. A line shows where it will
  go. (A step moves within its own list: a trigger among the triggers, a step of an if among that if's steps.)

None of it is live until you deploy: **Review** lists steps added and removed, **Try in sandbox** runs the
function with them, and **Discard changes** takes them all back.

## A step's menu

**⋮** at the end of a step holds what's used less often:

- **Edit this step**: [open it](#opening-a-step-home-assistants-own-editor).
- **Switch this step off** (or on). It sets `enabled: false` on the step, as Home Assistant's own editor does
  ("Disable"): it stays in the config, marked **Off**, and does nothing until you switch it back on. Use it to try an
  automation without one of its steps, or to stop a reminder for a while without losing it.
- **Explain** a template in the step ([Template Studio](template-studio.md#explain-a-template)).
- **Replace…** something the step names that's gone ([Replace](replace.md)).
- **Make … a setting**, or **Make … fixed again** ([below](#make-this-a-setting)).
- **Move up**, **Move down**, **Duplicate**, **Delete this step**.

## Settings: name, description, run mode

Under an automation's or script's steps, always there:

- its **name** and **description**;
- **If it's started again while running**: Single, Restart, Queued or Parallel, as in Home Assistant's own "Change
  mode". With Queued or Parallel, **how many runs at once** appears (Home Assistant's 10 unless you set another);
- for a script, its **icon**, with Home Assistant's own icon picker.

Each has a pin, like any value.

## A blueprint automation

An automation made from a blueprint has no steps of its own to change: they are the blueprint's. Its Edit shows:

- its **inputs**, each under the blueprint's own name with Home Assistant's own picker for it;
- **What it does**: the blueprint filled in with the inputs as they are now, by Home Assistant itself, as the same
  sentences any automation reads as. Change an input and it is read again a moment later. It is shown, not changed;
- **Take control…**: makes it an automation of its own. It asks first. The steps shown are saved into
  the automation (your input changes that aren't deployed included), its name and description stay, and it is no longer tied to
  the blueprint, so a later change to the blueprint won't reach it. Then every step can be changed here. It is what
  **Take control** in Home Assistant's own editor does, with one difference: the toolbar's **Undo** puts the blueprint
  back.

## A helper

- **A helper made under Settings → Helpers with its own dialog** (a number, a text, a dropdown, a date and time, a
  counter, a timer): its settings as in that dialog, and its **icon** with Home Assistant's own icon picker. Saved
  through Home Assistant's own helper update.
- **A helper set up through a form** (a template, a group, a min/max, a threshold, a derivative, a utility meter and
  the like): **Home Assistant's own options form for it**, in the panel, with the same fields and the same words as
  **Settings → Devices & services → Helpers → Options**. Opening it changes nothing; deployed, it answers that form, as one
  step for the toolbar's **Undo**, and only over what was read. It has no Try in sandbox. A helper whose options are
  on more than one page says so and is opened in Home Assistant. The function's own Edit doesn't list these helpers:
  each is edited in its own panel.

## The function's Edit

**Edit** in the toolbar is the function's own: the steps and values you care about, from all its automations, scripts
and helpers, in one place. Change what you need, try it in the sandbox, deploy. It is never empty:

- **Pinned**: what you pinned, under the part it's in (or in groups of your own). A pinned **value** is in its step's
  sentence with its pin pressed. A pinned **step** is a module: its sentence with its values, and its arrow opens it to
  Home Assistant's editor right there, so you can pick another device or change a condition without leaving the
  function's panel.
- **From the other parts** (**Suggested**, with nothing pinned): for every part with nothing pinned, its **main
  values**, four at most, each with a pin. Edit
  picks them in this order: how long (what the automation does first: a delay, a wait's limit; then what starts it;
  then what it checks), thresholds, times of day, levels, then any other number. For a blueprint automation they are
  its first inputs; for a helper, a timer's duration or a counter's start.
- **All of it** beside a part's name opens that part's own Edit.

With nothing pinned, it shows each part's main values and says so. In a function with no numbers and no times, it shows one step of
each part instead, with a pin, so there is something to begin with. A part set up in YAML has nothing to change here, so
it's left to its own Edit, where it's shown read only.

The suggestions are the board's guess at what matters, made without knowing what the function is for. **Hide
suggestions** beside their heading (on a phone, under **⋮** at the top) leaves only what you pinned (and Find, to pin more); **Show** brings them back. It
is kept for you, for that function, and changes nothing for anyone else.

### Find

Type in **Find a step or value to pin** at the top: it lists the steps and values of every part
that match (by their words, or a step by its part's name), each with the part it's in and a **Pin**. Pin one and it
joins what's pinned at once.

### Drag into order

With two or more pinned, each has a **grip** at its start. Drag it up or down; a line shows where it will go. Dropped
beside something in a group, it joins that group. One step for the toolbar's **Undo**. Arrange (below) has arrows for
the same, for the keyboard.

### Arrange

**Arrange** at the top, there once something is pinned, lays out what's pinned, steps and values alike. The layout belongs to the function, so everyone using the board sees the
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
check. **Link** a value to another one in Arrange and Edit shows them as **one control** that sets every place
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
- **Apply** puts the preset's values in as changes that aren't deployed, each written in its place's own form. Nothing changes
  in your home yet: **Review** lists what would, **Try in sandbox** runs it, and **Deploy** writes it as one step for the
  toolbar's **Undo**, named for the preset ("Apply Summer to Garage").
- A preset whose values match what's shown is marked with a check.
- A value the preset holds that isn't pinned any more, or can't be saved here, is left as it is, and Apply says how
  many.

A preset is the board's own: what it saves into Home Assistant is plain values in your automations, so your home works
the same without the board.

## Make this a setting

A value written into an automation can only be changed by editing the automation. **Make … a setting** (in
[its step's menu](#a-steps-menu), or the knob beside a linked value) moves it into a **helper** of its own that the automation reads, so you can change it
from Edit, a dashboard, a voice assistant or another automation, without editing the automation.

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

A setting shows in Edit as its helper's value, marked **Live**, with "Setting: *its name*" beside it. Change it and let
go (or leave the field), and it's set at once in your home with the helper's own action, as a dashboard would. Where other
automations or scripts go by it too, that is said beside it ("also read by Porch light and 2 more"): the change is for all of
them. Each change is a step for the toolbar's **Undo**, which puts the value back; what an automation did with it meanwhile
stays done. A setting isn't part of **Deploy**, presets or Review: it
changes at once. In a version's tab it's shown, not changed.

### Make it fixed again

**Make … fixed again** (in the step's menu) writes the helper's value back into the automation (a duration as `HH:MM:SS`, as Home
Assistant's editor writes one), so it no longer reads the helper: one step for **Undo**. If nothing else uses the helper
any more, it offers to delete it, with the board's own **Delete** (and its Undo). Something else still using it, it
stays.

## Review

The count of changes beside **Save** (or **Deploy**) opens **Review**, which lists what changes, in words. In one part's Edit that is what you
changed there; in the function's own, all of its changes:

- "Motion stops · For: 5 min → 10 min"
- "Garage door is closed: switched off"
- "Added action: Turn on Porch light", "Removed trigger: Garage door opens" (steps added, removed, or changed into
  something else in their editor are said step by step, in the words [Versions](versions.md#comparing) compares with)
- "An if-then, else: Added action: Turn off Porch light" (one inside another step says which)

and what else uses what you changed ("Garage open timer is also used by Porch light at night"), so a helper changed for
one automation doesn't surprise another. That list comes from the same look through your home as
[Where used](where-used.md).

## Compare

**See what changes** tries your changes and what runs now on the same days, and says what would break, what would be
fixed, and what would first happen differently, before any of it is live. It has every change of the function that isn't
deployed, not only what is open in Edit. See [Compare a change before you deploy it](compare.md).

## Try in sandbox

Once something is changed, the line above the buttons says what came of it on your saved checks, with **See what changes** (or, with
no saved checks, **See what it would have done**) to [compare](compare.md) the two. **Try in sandbox** is beside it.

**Try in sandbox** opens the [sandbox](sandbox.md) with your changes in place of what runs now: an automation's or
script's new config, a blueprint filled in by Home Assistant from your new inputs, a helper as Home Assistant makes it of
its new settings. See what the function would do before anything changes in your home. The **←** at the top of the sandbox
comes back to Edit, with your changes as you left them.

## Deploy

Nothing you change in Edit is live until you press **Deploy**. It makes every change of the function live together:
automations, scripts and helpers, those from [Template Studio](template-studio.md) too.

- **One part's Edit has Save**, and so has Compare when you open it from there. It puts your changes with the function's others and goes back to
  the board. Nothing in your home changes. (Close Edit without it and they are kept all the same.)
- **Deploy is the function's**: it is on the line over the board, in the function's own Edit (**Edit** in the toolbar), and in the Compare opened from either.

It writes only what you changed. Every other step and key is saved exactly as it was read,
including ones the board doesn't know about. A step you changed in Home Assistant's editor is saved as that editor wrote it.

- Everything deployed together is **one step** for the toolbar's **Undo**.
- The [snapshot](snapshots.md) before the session's first change is taken, as for any change.
- Before writing, the board reads each part again. If something changed somewhere else since you began (in Home
  Assistant's editor, say), **Deploy** is off and says which, rather than writing over that change. **Look at it** opens
  that part; **Discard** lets your change to it go and starts from what's there now.
- An automation or script is saved through Home Assistant's own config API (rewriting `automations.yaml` or
  `scripts.yaml` as its editor does); a helper through Home Assistant's own helper update, or its options form.

**Deploy asks first in two cases only**, and names what it is about: when a saved check that passes now has been tried with your
changes and would break, and when a part is to be deleted that **Undo** can't bring back. It has **See what changes**
and **Deploy anyway**. Otherwise one press deploys. It doesn't wait for an answer that isn't there yet: **See what changes** is where you look.

**What doesn't wait for Deploy**: turning something on or off, deleting a whole function, labels, moving boxes, pins and presets,
[Make this a setting](#make-this-a-setting), [Replace](replace.md), and a new automation, script or helper. Those
happen when you do them, each with its own Undo.

## Deleting a part

**Delete from Home Assistant…** on a part of a function shows what uses it, and then the delete is one of the function's changes: the
part says **To be deleted**, and it goes when you press **Deploy**, after the other changes and as part of the same **Undo**.

- Until then Home Assistant still runs it. [Compare](compare.md) and the [sandbox](sandbox.md) already run without it, so you see
  what the function does when it is gone.
- **Keep it**, on its box, in Edit or in Review, takes the delete back. What you had edited of it is still there.
- On **Deploy** it is looked at again: if it was changed somewhere else since, or something more uses it by now, it stays and the message says so.
- A helper that an integration set up can't be made again by **Undo**. The dialog says so, and **Deploy** asks before it deletes one.

What is part of no function, and a [whole function](where-used.md#before-you-delete), is deleted as soon as you confirm it.

## Changes not deployed yet

Leave Edit, the page, or the computer: your changes are kept with the function until you press **Deploy** or **Discard**.
Every administrator's board has the same ones, so what you began at the computer is there on your phone. If two devices
change the same part, the first one's change stays, and the other board shows it and says so.

- Over the board, a line says how many there are (*3 changes not deployed*), with **Discard**, **See what changes** and
  **Deploy**. While Edit is open, it makes way for it.
- A part that has changes says **Not deployed** on its box and in the list, and its function has a dot in the left column.
- Home Assistant goes on running everything as it was. The board, History and Versions show what runs.
- **Discard** lets go of them, with an **Undo** for a moment in case it was a slip.
- A part that belongs to two functions has the change in both, and deploying it from one deploys it for both.
- If the part is deleted in Home Assistant, its changes go with it. If its entity is renamed, they follow it.

A change made while a deploy is on its way waits for the next one.

## What Edit doesn't do

- **Make a new automation or script**: the toolbar's **Add** does that.
- **Show the whole config as YAML**: a step's own menu has Home Assistant's **Edit in YAML** for that step, and **Open
  in Home Assistant** has it for the whole automation.
- **Change a blueprint automation's steps** while it is tied to its blueprint: they are the blueprint's.
  [Take control](#a-blueprint-automation) first.
- **A scene**: Home Assistant's scene editor captures what your devices are doing, which only it can do.
- **Change something set up in YAML**: it's shown as it is, read only, and changed in its file.
- **Change a saved version**: in a version's tab, Edit is read only. [Versions](versions.md) has its own way to make a
  version active.
