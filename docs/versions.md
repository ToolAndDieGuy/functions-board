# Versions

Save a function as it is, with a name, before you change it. Open a saved version beside what's there now, read what
changed in plain sentences, try it in the sandbox, and make it active again. [All the documentation](README.md).

![A saved version, "Reminder only", open in a tab beside Now: a banner says it's not active and counts what changed since, and the Versions panel lists the saved versions, the one running now first, each with Make active, Compare, Show on the board and Try in sandbox](images/versions.png)

- [What a version keeps](#what-a-version-keeps)
- [Saving a version](#saving-a-version)
- [The active version, and changes since](#the-active-version-and-changes-since)
- [Opening a version](#opening-a-version)
- [Comparing](#comparing)
- [Trying a version in the sandbox](#trying-a-version-in-the-sandbox)
- [Making a version active](#making-a-version-active)
- [Parked pieces](#parked-pieces)
- [A piece set up in YAML](#a-piece-set-up-in-yaml)
- [Node-RED and blueprints](#node-red-and-blueprints)
- [Renaming and deleting](#renaming-and-deleting)
- [Versions, snapshots and Undo](#versions-snapshots-and-undo)

## What a version keeps

A version is the function as it is now, to compare with or come back to. (The drawer says that in a line, with this list
under **What a version keeps**.) It keeps everything the function **is**:

- the configs of its automations, scripts and scenes;
- which of its automations are on and which are off;
- its helpers' settings, those of helpers set up through a form too (template, group, threshold, utility meter and
  the like);
- the **values of its settings**: a number, text, dropdown, toggle or date helper that nothing changes by itself (no
  automation, script, scene or Node-RED flow sets it), so the value is yours to choose;
- each piece's name, icon, area, category, labels, voice names, and whether it is hidden or disabled;
- what's in it (which items carry its label);
- the devices its steps use (so a replaced device can be swapped later);
- its layout: where boxes sit, frames, notes and sections;
- its saved checks.

It doesn't keep what the function is **doing**: a counter's count, a running timer, or a flag its own automations
flip. Those belong to the moment, not to the version. Nor does it keep a blueprint's own file, Node-RED flows, or
YAML you wrote by hand (see [below](#a-piece-set-up-in-yaml)).

Saving one changes nothing in Home Assistant. Versions are kept by the integration (at most 30 that you saved per function, and beside them 50 automatic saves), shared
between administrators. The integration reads the function itself, inside Home Assistant, so a version is the same
whether it is saved from the board or by Home Assistant.

A version saved before 0.38.0 stays as it was saved and can be made active as ever. It says nothing about what it
didn't keep (values, names, scenes), so nothing of those is changed for it.

## Saving a version

**Versions**, one of the toolbar's lenses, opens the drawer. **Save as a version** asks for a name ("Winter timings", "Before the new
sensor") and an optional description of what's different about it.

Save one before you change things. A saved version changes only when you save over it on purpose.

A version is the function as it runs: [changes that aren't deployed](edit.md#changes-not-deployed-yet) aren't in it, and the dialog says so when
there are some. Deploy them first to have them in it.

**A name is one version's in its function.** Saving under a name another version has (capitals and spaces at the ends
aside) is refused, and the dialog says so: Home Assistant's Version entity and its actions find a version by its
name, and a name that two share would mean one today and the other once the first is deleted. Save over the version
instead (**Save over…** on its row), or give this one another name. Versions already kept under one name stay; an
automatic save names itself.

A version is on the disk when the board says it is saved. If Home Assistant couldn't write it (the disk full or
read-only), the board says so and nothing is kept; a version you were saving over is then still as it was, name,
contents and all.

## The active version, and changes since

The **active** version is the one the function is right now: its automations, scripts, helpers and layout all the same.
It's pinned at the top of the drawer, marked **Running now**, with **Save as a new version**. If only which automations are on
differs from it, the row says so, with **As this version has them** to switch them back, and **Save over…** to keep how they
are now.

Every other row says how it differs from now ("2 pieces differ from now", or "The same as now"), worked out for the
newest twelve. Each row has **Make active…** first, which opens a review of what it would change before anything is done. Apart
from it are the three ways to look at a version, which change nothing: **Compare**, **Show on the board** and **Try in sandbox**. The
**⋮** beside its name holds Rename or describe, Download for debugging and Delete.

Once you change something (boxes moved included), no version is what is running: the top row is **Running now** by itself, with
how it differs. (What you changed is saved in Home Assistant, as always: it is only no longer what a version has.)

- "2 pieces differ from *Winter timings*", the version it came from,
- "The same as *Winter timings* but for the layout" (or the saved checks),
- or "Not the same as any version".

**Save as a new version** keeps every version there is and adds one. **Save over…** writes over that version, after asking
("*Winter timings* is replaced with the function as it is now, and what it held before is gone"). If someone saved over the
same version after you opened that dialog, yours is refused and says so, rather than writing over theirs: close it to see the
version as it is now, or save yours as a new one. It is there for changes made in Home Assistant's own editor as much as for those you deployed here. Saving over a version writes the version, its description and "the function is made from this" in one go, all on the
disk before it says saved; a rename or a new description is on the disk before it is shown too.

**Automatic saves.** Before a version is made active, what's there is saved by itself if it isn't a saved version
already, as "Auto-save 3, before "Winter"": numbered per function (a number is never used twice), named for the
version it was saved before, and marked **saved on the way**. They are versions like any other, with a limit of
their own: a function keeps 50 of them, and when there is no room for a new one the oldest give way to it. They
take no room from the 30 versions you can save yourself, and your saves take none from them. (Saving over an
automatic save makes it one of yours.)

**Going back to an older board.** A version saved by 0.38.0 or later holds more than an older board reads (scenes,
values, names). Versions saved before stay as they are; one saved since may not open on a release before 0.38.0.

From 0.39 to 0.38: everything is still read, and coming back to 0.39 later finds it all. Two things to know while you are on
0.38. What you set aside in Home health shows again, because 0.38 kept that somewhere else. And 0.38 doesn't know a function's
**rules**: they are kept as long as you don't add, change or delete a saved check of that function there, which saves its
checks without them.

Between the pre-releases of 0.39, going back costs little: what the saved checks came to is worked out again, and a function that
has all 50 checks and rules besides shows 49 of them, the last put aside until you return. Some of what you dismissed in Home
health shows again, and 0.39.0b7 and earlier forget the rows dismissed since.

## Opening a version

**Show on the board** on a version opens it in a tab beside **Now** (what's there now, always marked):

- Its board is drawn from the saved configs. Boxes that have changed since, or are only in that version, are marked,
  and a banner counts what differs ("Changed since: 2. Only in this version: 1. Added since: 1."). When the version is
  what's there now, the banner says it's active.
- **Sandbox** in the toolbar runs the version, as **Try in sandbox** does. **History** is about what your home did, so
  it's on the **Now** tab. Opening Home or another page goes back to what's there now, and the version's tab stays.
- Nothing on the tab can change your home, and moving boxes there isn't saved. Edit is read only.
- An automation shows **On** or **Off** as the version has it, not as it is now.
- The tabs belong to the board: they aren't shown over a page (Labels, Snapshots) or over a panel that covers the
  board on a phone.
- **Problems** in a version's tab shows every problem, dismissed ones too.
- The tab's **↗** opens it in a new window, to see it beside what's there now.

## Comparing

**Compare** on a version says what changed between it and what's there now, or another version (**Up to**), in plain
words:

- "Waits 15 min instead of 10 min"
- "Run mode changed from single to restart"
- a trigger, condition or action added, removed or turned off
- "A choice of 2 options, option 2: Waits 3 min instead of 1 min": a change inside another step (an if-then, a choice, a repeat,
  steps side by side) is said with the step it is in
- "Added action: If Garage Door is open: turn on Porch light. Otherwise: wait 1 min": a step that holds others, added or taken
  out, by what is in it
- "Added to a group of conditions (one is enough): Lamp is on"
- "Its steps are in another order", when the same steps run in a different order
- an automation **Turned on** or **Turned off**
- a helper's setting changed
- "The board's layout (where boxes sit, frames, notes) is different too."

It reads from the version to the other, so "instead of" is always the newer value.

**On your saved checks.** Below what differs, **Try the saved checks on both** runs today's saved checks (and the
function's rules) on the version and on what it is held up to, in the sandbox, and says what came of it in the same words
as [Compare](compare.md): **Newly broken** (it held in the version and doesn't now), **Fixed** (it broke in the version and
holds now, so going back to the version would break it again), **Still passes**, **Already broken**, **Can't tell**. A check that
passes on both says what is done differently all the same: *Bed Light has brightness 220 instead of 40*. Each
side has the version's automations and scripts as it kept them, and its automations on or off as it had them; a piece only
one of the two has is only on that side. So it is the old automations with today's rules, today's helpers and everything outside the
function as it is now. The starting values are each check's own. Both are judged by the same checks,
today's: a version can't look better for having had fewer. Nothing is changed, and it is worth a look before **Make
active**.

## Trying a version in the sandbox

**Try in sandbox** runs the saved version in the [sandbox](sandbox.md), without making it active: its automations and
scripts as they were saved, on a copy of your states now, with its automations on and off as the version has them
(the timeline's first line says which are off).

## Making a version active

**Make active** makes the function what that version is. The version itself, and every other, stays as it
was saved. The integration does it, inside Home Assistant: it plans from what is there, the board shows you the plan,
and the integration carries out what you reviewed and reads it back. Home Assistant itself can ask for the same thing
(the function's **Version** select on a dashboard, an automation, an action in a script); the rules are the same
either way, except that from Home Assistant it's refused unless it can be made whole, since nobody reviews it. A
write Home Assistant itself refuses part way through still leaves the switch done in part: that is said (the
function's Changes and the action's answer), and the snapshot taken before it puts it back. See
[In Home Assistant](home-assistant.md#version).

A dialog lists every change first (**What will change**):

- what gets its saved config or settings back;
- what was deleted since and comes back;
- what rejoins the function, and what comes back out of parking;
- which automations are turned on and which turned off, to be as the version has them (a version saved before 0.37.0
  doesn't say, so nothing is switched for it). They stay so [after a restart](home-assistant.md#after-home-assistant-starts);
- which settings get the value the version has;
- what gets its name, icon, area or labels back;
- what's the same already;
- what's set up in YAML, which stays as it is;
- the saved checks become the version's, by name: which come back, which change, which go (saved since the version), and what
  becomes of the function's rules (saved checks changed by someone while it runs are left as they are, and the result says so);
- the board's layout comes back too;
- an automation or script switched off in Home Assistant's settings that the version has switched on is switched
  back on first and loaded (Home Assistant reloads automations, or scripts, to do it), then turned on or off as the
  version has it.

Before anything is written:

- **What's there now is saved.** If it's already a saved version, the dialog names it: to go back afterwards, press Undo in the
  message that says it is done, or make that one active. If it isn't, it is saved first by itself, as an automatic save, and the
  dialog says under which number. There is nothing to tick, so nothing to forget. Which automations are on, and the saved checks, count here: one turned
  off by hand since the last switch, or a check changed, means what's there is saved first.
- **What the version doesn't have** (added since it was saved). For each automation, script, scene or helper you
  choose:
  - **Park it** (the default): it leaves the function, an automation is turned off, and it is kept. See
    [Parked pieces](#parked-pieces).
  - **Take it out, leave it as it is**: it only loses the function's label.
  - **Delete it (a copy is kept)**: the integration keeps a copy first, to make it again from
    ([Home health](home-health.md#parked-and-kept) lists the copies). Something that couldn't come back whole from a
    copy (set up in YAML, or through a form) isn't offered Delete, and is parked if asked for anyway. With no room
    left for a copy, nothing is changed.

  Other things added since (a sensor, a light, a device) are just taken out of the function. What's shared with
  another function or used elsewhere is only ever taken out of this function, never parked, turned off or deleted.
  Under the list, once there is a version, the Versions drawer has the function's own setting for this, under **What Home Assistant does
  with nobody there**: what is done when an automation makes a version active, and what the dialog picks first.
- **Devices that were replaced**: if a device the version's steps used is gone, pick the one that replaced it (Home
  Assistant's device picker) and its steps are pointed at the new device. Left empty, they keep the old device. Once
  picked, the replacement is remembered for the function and used every time after, from the board or Home Assistant.
- **What's shared**: if what it writes back is also in another function or used elsewhere, the dialog warns that it
  changes there too. A switch Home Assistant makes has nobody to warn, so it is said afterwards as well, whoever
  asked: the function's History says "It rewrote Close garage, which Morning has too", and in Morning's History the
  edit says which function's version made it. Both are in the [Changes](home-assistant.md#changes) event too.
- **A setting something changes now.** A helper's value is put back only while it is still a setting. If an
  automation, script or flow sets it by now, its value is left, and the dialog says so.

- **Who is who.** A saved automation, script or helper is found by what it is (its ID inside Home Assistant), not by
  its entity ID. So one whose entity ID you changed since gets its config back where it is now, and is put in the
  function and turned on or off there. And if its old entity ID belongs to something else by now, that other thing is
  never written over, labelled or switched: it is listed as added since, like anything else new. An automation set up
  in YAML is found by its `id` the same way (its config isn't written back, but it is put in the function and turned
  on or off where it is); one with no `id` has only its entity ID to go by. If two entities answer to one saved
  piece, nothing can be made active until only one is left. A light, sensor or other plain piece of the function, and
  anything its steps name, is kept by who it is too (from 0.38.0rc2): one deleted or renamed since whose entity ID
  is another thing's now is left out, and what names it is held. One renamed since is put back in the function where
  it is now, and what names its old entity ID is held too (it would point at nothing). A version saved before had
  only their entity IDs: it is given who each is once, as they are when Home Assistant first starts on 0.38.0rc4 (or
  when the version is next reviewed), so that from then on it is protected the same way. What a step names counts
  however it is written: a target, a trigger, `states('light.porch')`, `states.light.porch.state` or
  `states.light['porch']`. An entity ID a template only builds as it runs (`'light.' ~ room`) can't be known from
  its text.
- **Each change is made to the thing it was planned for.** Turning an automation on or off, labelling, renaming
  and setting a value each look once more at who has that entity ID at the moment they are made. A config whose
  steps name something that moved since the review isn't written; an automation whose config was written is waited
  for until Home Assistant has loaded it, and one not loaded in time, or replaced meanwhile, is listed as not done
  and not switched. Which automations are on is compared with the version once more after the configs are written,
  so one the version has off that came back on with its new config is turned off again.
- **What was added since is read again just before.** Something you chose to park or delete, or that is only
  taken out of this function, is changed only while it is still the thing you reviewed: the same entity, in the same
  functions, its config as it was, and (to park or delete) used by nothing outside the function. One that changed
  in between, or that couldn't be read just then, is left, and the result says why.
- **An entity ID that's taken.** If something was deleted since and another thing has its entity ID now, it comes back
  under a new entity ID. Anything in the version that names the old ID is left as it is now, rather than saved
  pointing at the other thing. The same goes for an item that has another entity ID now than in the version: what
  names its old one would point at nothing, or at whatever has it. The dialog says so before you start, and the
  version isn't marked active: sort out the entity IDs in Home Assistant, then make it active again.
- **What couldn't be put back holds what needs it.** Something that is held, refused, changed since you reviewed it or
  got no answer isn't put in the function or turned on or off, and neither is anything of the version that names it.
  A helper Home Assistant refuses to update holds the configs that name it before they are saved. A name counts
  wherever it is written: a field, a template, `states.input_boolean['guest']` too.
- **A helper set up through a form** gets its settings back through that form. One that is gone can't be made again
  from here: it is said, and the version isn't marked active until you have made it again in Home Assistant.
- **The layout.** The board's layout is put back as the version has it, over the one you reviewed. If a box was moved
  or a frame or note changed after the review, the review is drawn up again; if it changes while Make active runs, the
  layout is left as it is and the result says so. Zooming and panning don't count.

Then the integration writes, through the code Home Assistant's own editors use. Helpers come back first, with their
entity IDs, then the automations, scripts and scenes that name them. If anything fails, it says what, and the
function isn't marked as made from that version (it was put back only in part). **Undo** in the message opens the
review of the version saved first, which is always there.

### Checked twice

Two things are checked around the writes, so that what you reviewed is what happens:

- **When you press Make active**, the integration plans again from fresh reads. If anything has changed since the list was drawn up (a
  config edited, something added to or taken out of the function, an entity ID taken, the version itself saved over,
  even if only which automations are on),
  nothing is written: the list is drawn up again, with a line saying so, for you to look over once more. Each config
  is also written only if what it replaces is still what the list was made on.
- **Afterwards**, every piece the version meant to put back is looked for and read again, the ones just written too.
  The function is marked as made from the version only if each one came back, has every setting the version has, is
  in the function, and (an automation) is on or off as the version has it. An automation or script must also do what
  the version's does: a trigger, condition or step it has and the version hasn't, or another run mode, is a
  difference (a description Home Assistant keeps besides isn't). What isn't so yet is read again a few
  times, a second apart.

If Home Assistant can't be read at any of these points (a time limit, the connection lost), it stops and says so
rather than guess. Saving a version refuses the same way: a version is never saved with a piece missing because a read
failed.

### When not all of it is made active

If something couldn't be done, the result opens as a list: **Not done** (with what Home Assistant said, or "changed
since it was reviewed", or "didn't come back"), **Not known** (no answer came), **Held back** (it names something that
didn't come back under its entity ID) and **Done**. **Copy** copies it as text; **Check again** reads what's there now
and sorts the list again: a row is called done only once what it is about was read back as the version has it, and a
row held back stays held back. Check again is a read by the integration; nothing is changed. The function isn't marked as made from the version.
To go back, make the version saved first active (the result names it), or use Undo.

## Parked pieces

A piece the active version doesn't have is **parked** by default. Parked means:

- it gives up the function's label for the function's own parking label, named "*Function* (parked)", which the
  board makes on first use;
- an automation is turned off;
- nothing else about it changes, and nothing is deleted.

A parked piece is in no function: it isn't on the board, in a count or in a version, and Pause and Resume leave it
alone. It isn't offered a function under "Not in any function yet" either. A version that has it puts it back by
itself when it is made active.

Where to see what is parked:

- the function's **Problems** tab, under **Parked**;
- [Home health](home-health.md#parked-and-kept), for every function at once.

Each row says which saved versions have the piece, with **Put it back** (back into the function as it is; an
automation stays off until you turn it on) and **Delete** (a copy is kept). Two things are marked as
worth a look: a piece **no saved version has** (nothing will ever put it back), and an automation that **is on** while
parked (someone turned it on, and it runs outside any function).

The parking label is the board's own. The [Labels](labels.md) page shows whose it is and won't merge or delete it; a
renamed function's parking label follows, as long as it still has the name the board gave it.

## A piece set up in YAML

The board never edits YAML you wrote by hand. So for an automation or script set up in a YAML file:

- a version keeps its config, to compare;
- making a version active leaves it as it is. If it differs from the version, the dialog says so. Asked by Home
  Assistant itself, with nobody to review, such a switch is refused;
- one that is gone can't come back from here.

To let versions change it, move it into Home Assistant's own storage. Where the dialog says a YAML piece differs,
**Move … out of YAML** opens three steps:

1. **Keep a copy.** The integration keeps a copy of it as it is now: its config, name, labels, and whether it is on.
   Nothing is changed.
2. **Take it out of your YAML file yourself**, then reload (Developer tools, YAML, Automations or Scripts) or restart.
3. **Make it again.** The integration makes it again from the copy, under the same ID. To Home Assistant, and to
   every version that has it, it is the same automation as before: same entity, name and labels, and off if it was
   off. While it is still in your YAML, this step says so and does nothing.

An automation needs an `id` in your YAML for this (a script has one by its name): without one, Home Assistant
couldn't tell it is the same automation, and the first step says so.

**Secrets.** Home Assistant puts the real value in place of `!secret` as it reads your YAML, before anything else can see
it. So a version, or a kept copy, of an automation or script set up in YAML holds that value as plain text, in the
integration's own files in `.storage` (which a backup of Home Assistant includes). It isn't sent anywhere. Opened, or
downloaded as YAML or in a diagnostics file that isn't anonymized, it is there to read: look before you share one.

## Node-RED and blueprints

- **Node-RED.** A function can lean on Node-RED flows; a version keeps and changes only the Home Assistant side. The
  Versions drawer and the Make active dialog name the flows, and say when they have changed since the version was
  saved. This is still useful: a version that sets the helpers a flow reads changes what the flow does.
- **Blueprints.** An automation or script made from a blueprint is kept as its blueprint and its inputs, and made
  active it is still made from that blueprint. A version doesn't keep the blueprint's own file, so if the blueprint has
  changed since, the same inputs may do something else. The dialog says which.

  Versions saved before 0.38.0 kept the steps the blueprint filled in to instead. Where the automation still has the
  inputs it had then, the version is given them back by itself when Home Assistant starts. Where its inputs have changed
  since, they can't be told any more: the review says that making the version active leaves an automation with steps of its
  own, no longer made from its blueprint, and Home Assistant's own request for such a version is refused. The same goes
  for one that isn't loaded, until it is. Set the inputs as you want them and save the version again.

## Renaming and deleting

- **Rename or describe** (under a row's **⋮**): only the saved version's name and description change. A name
  another version of the function has is refused, as when saving.
- **Delete** (under **⋮**): only the saved version is deleted, and nothing in Home Assistant changes, unless you tick
  something below. The dialog lists what **only this version has**: items still in Home Assistant but in no function,
  no other version (of any function: every label with a saved version is looked through, including ones the board no
longer lists) and used by nothing else, an automation or script turned off in Home Assistant's registry included. Tick any to delete it from Home Assistant too; unticked to
  start. Each is the thing the version saved, found by its ID; what uses it is read at that moment, dashboards
  included, and if not everything can be read nothing is offered. What you tick is read again after a snapshot of how
  things are, just before it goes: if it is in a function, used or changed by then, it is left, and the toast says so.
- **Download** (each version's download button): the version as a [diagnostics file](troubleshooting.md#the-diagnostics-file),
  anonymized or with real names, for a bug report.

## Versions, snapshots and Undo

| | What it keeps | When | Good for |
|---|---|---|---|
| **A version** | one function | when you save one | "the way it was before I changed the timings" |
| **A [snapshot](snapshots.md)** | everything the board can change, home-wide | automatically before changes, or by hand | "put back what the board changed yesterday" |
| **Undo** | the board's last steps in this session | as you work | "I didn't mean that" |
