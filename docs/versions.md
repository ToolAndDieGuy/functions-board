# Versions

Save a function as it is, with a name, before you change it. Open a saved version beside what's there now, read what
changed in plain sentences, try it in the sandbox, and make it active again. [All the documentation](README.md).

![A saved version, "Reminder only", open in a tab beside Now (active): a banner says it's not active and counts what changed since, and the Versions drawer lists the saved versions, each with Open, Try in sandbox, Restore, edit and delete](images/versions.png)

- [What a version keeps](#what-a-version-keeps)
- [Saving a version](#saving-a-version)
- [The active version and unsaved changes](#the-active-version-and-unsaved-changes)
- [Opening a version](#opening-a-version)
- [Comparing](#comparing)
- [Trying a version in the sandbox](#trying-a-version-in-the-sandbox)
- [Making a version active](#making-a-version-active)
- [Renaming and deleting](#renaming-and-deleting)
- [Versions, snapshots and Undo](#versions-snapshots-and-undo)

## What a version keeps

A version keeps this function as it is:

- the configs of its automations and scripts;
- which of its automations are on and which are off;
- its helpers' settings;
- what's in it (which items carry its label);
- the devices its steps use (so a replaced device can be swapped later);
- its layout: where boxes sit, frames, notes and sections.

Saving one changes nothing in Home Assistant. Versions are kept by the integration (at most 50 per function), shared
between administrators.

## Saving a version

**Versions**, one of the toolbar's lenses, opens the drawer. **Save as a version** asks for a name ("Winter timings", "Before the new
sensor") and an optional description of what's different about it.

Save one before you change things. A saved version changes only when you save over it on purpose.

A version is on the disk when the board says it is saved. If Home Assistant couldn't write it (the disk full or
read-only), the board says so and nothing is kept; a version you were saving over is then still as it was, name,
contents and all.

## The active version and unsaved changes

The **active** version is the one the function is right now: its automations, scripts, helpers and layout all the same.
It's pinned at the top of the drawer, marked **active**, with **Save** and **Save as copy**. **Save** is off while
nothing has changed since it was saved. If only which automations are on differs from it, the row says so, with **As
this version has them** to switch them back, and Save to keep how they are now.

Every other row says how it differs from now ("2 pieces differ from now", or "The same as now"), worked out for the
newest twelve. Each row has **Show on the board**, **Compare**, **Try in sandbox** and **Make active**; **⋮** holds
Rename or describe, Download for debugging and Delete.

Once you change something (boxes moved included), the top row says **Unsaved changes** instead, and how:

- "Changed since *Winter timings* was made active or saved",
- "The same as *Winter timings* but for the layout",
- or "Not the same as any version".

**Save** writes over that version, after asking ("*Winter timings* is replaced with the function as it is now…"), and
**Save as copy** keeps it and saves a new one. If someone saved over the same version after you opened that dialog,
your Save is refused and says so, rather than writing over theirs: close it to see the version as it is now, or save
yours as a copy. A Save writes the version, its description and "the function is made from this" in one go, all on the
disk before it says saved; a rename or a new description is on the disk before it is shown too.

**Going back to an older board.** Versions saved by this release are kept where 0.37.0 also looks for them, so going
back to it, renaming a version there and coming back loses nothing. A Save writes the new version in two steps; if the
disk refuses the second, the Save is undone and says it wasn't saved. Only if the disk then refuses that too does it
say "Saved, but the disk refused part of the write": the version is kept, and is put in the place 0.37.0 reads when
Home Assistant next starts. Until that restart, 0.37.0 would open that version with its earlier contents, so restart
before going back to an older board.

## Opening a version

**Show on the board** on a version opens it in a tab beside **Now** (what's there now, always marked):

- Its board is drawn from the saved configs. Boxes that have changed since, or are only in that version, are marked,
  and a banner counts what changed ("Changed since: 2. Only in this version: 1. Added since: 1.").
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
- an automation **Turned on** or **Turned off**
- a helper's setting changed
- "The board's layout (where boxes sit, frames, notes) is different too."

It reads from the version to the other, so "instead of" is always the newer value.

## Trying a version in the sandbox

**Try in sandbox** runs the saved version in the [sandbox](sandbox.md), without making it active: its automations and
scripts as they were saved, on a copy of your states now, with its automations on and off as the version has them
(the timeline's first line says which are off).

## Making a version active

**Make active** (Full manager) makes the function what that version is. The version itself, and every other, stays as it
was saved.

A dialog lists every change first (**What will change**):

- what gets its saved config or settings back;
- what was deleted since and comes back;
- what rejoins the function;
- which automations are turned on and which turned off, to be as the version has them (a version saved before 0.37.0
  doesn't say, so nothing is switched for it);
- what's the same already;
- what's defined in YAML and can't be restored from here;
- the board's layout comes back too.

Before anything is written:

- **Saving what's there now.** If it's already a saved version, the dialog says so ("you can go back to it either way").
  If it isn't (unsaved changes), **Save what's there now as a new version first** is ticked, so nothing is lost unless
  you untick it.
- **What was added since** the version was saved: for each automation you choose **Turn off**, **Take it out of the
  function, and leave it on**, or **Delete from Home Assistant**; other items added since are just taken out of the
  function (they lose its label). What's shared with another function or used elsewhere is only ever taken out of this
  function, never turned off or deleted. An automation set up in YAML is turned off instead of deleted.
- **Devices that were replaced**: if a device the version's steps used is gone, pick the one that replaced it (Home
  Assistant's device picker) and its steps are pointed at the new device. Left empty, they keep the old device.
- **What's shared**: if what it writes back is also in another function or used elsewhere, the dialog warns that it
  changes there too.

- **Who is who.** A saved automation, script or helper is found by what it is (its ID inside Home Assistant), not by
  its entity ID. So one whose entity ID you changed since gets its config back where it is now, and is put in the
  function and turned on or off there. And if its old entity ID belongs to something else by now, that other thing is
  never written over, labelled or switched: it is listed as added since, like anything else new. An automation set up
  in YAML is found by its `id` the same way (its config isn't written back, but it is put in the function and turned
  on or off where it is); one with no `id` has only its entity ID to go by.
- **What was added since is read again just before.** Something you chose to turn off or delete, or that is only
  taken out of this function, is changed only while it is still the thing you reviewed: the same entity, in the same
  functions, its config as it was, and (to turn off or delete) used by nothing outside the function. One that changed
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
- **The layout.** The board's layout is put back as the version has it, over the one you reviewed. If a box was moved
  or a frame or note changed after the review, the review is drawn up again; if it changes while Make active runs, the
  layout is left as it is and the result says so. Zooming and panning don't count.

Then it writes, through Home Assistant's own config APIs, as its editors do. Helpers come back first, with their entity
IDs, then the automations and scripts that name them. If anything fails, it says what, and the
function isn't marked as made from that version (it was put back only in part). Undo takes it back, and the version
saved first is always there.

### Checked twice

Two things are checked around the writes, so that what you reviewed is what happens:

- **When you press Make active**, everything is read again. If anything has changed since the list was drawn up (a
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
row held back stays held back. The function isn't marked as made from the version. To go back, make the version saved first
active, or use Undo.

## Renaming and deleting

- **Rename or describe** (under a row's **⋮**): only the saved version's name and description change.
- **Delete** (under **⋮**): only the saved version is deleted, and nothing in Home Assistant changes, unless you tick
  something below. The dialog lists what **only this version has**: items still in Home Assistant but in no function,
  no other version (of any function: every label with a saved version is looked through, including ones the board no
longer lists) and used by nothing else, an automation or script turned off in Home Assistant's registry included. Tick any to delete it from Home Assistant too (Full manager); unticked to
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
