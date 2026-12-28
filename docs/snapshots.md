# Snapshots and Undo

Before the board changes anything in your home, it keeps a snapshot of everything it can change. With Undo for the last
few steps and snapshots for the rest, anything the board did can be taken back. [All the documentation](README.md).

- [Undo and Redo](#undo-and-redo)
- [What a snapshot holds](#what-a-snapshot-holds)
- [When snapshots are taken](#when-snapshots-are-taken)
- [The Snapshots page](#the-snapshots-page)
- [Taking a named snapshot](#taking-a-named-snapshot)
- [How many are kept](#how-many-are-kept)
- [Putting one back](#putting-one-back)
- [Downloading as YAML](#downloading-as-yaml)
- [What snapshots don't hold](#what-snapshots-dont-hold)

## Undo and Redo

**Undo** and **Redo** in the toolbar (**Ctrl+Z**, **Ctrl+Shift+Z**, **Ctrl+Y**) take back and redo what the board did in
this session. Point at Undo to see what it will undo ("Undo: Turn off Garage: left open (Ctrl+Z)").

Almost everything the board does is a step:

- moving boxes, frames and notes; Auto-arrange; changing the direction; making and changing sections; pins in Edit;
- making, renaming, hiding and deleting functions; adding and removing pieces; an import;
- saving from Edit, the arrow editor, the notification builder, recipes and Template Studio;
- Pause, Resume and turning an automation off or on;
- Replace; making a version active; putting a snapshot back;
- deleting automations, scripts, scenes and helpers;
- **saves made in Home Assistant's editor** opened from the board: one step per editor session,
  wherever the editor is ([Editing in Home Assistant's editor](building.md#editing-in-home-assistants-editor)).

What isn't a step: [tests](testing.md#tests) (they change your home for real, and are written to the logbook), deleting a
helper an integration set up (only setting it up again brings it back), and your own view (what's shown, zoom, folded
sections).

**When something changed elsewhere.** Before undoing, the board reads what's there now. If what a step changed has been
changed since (in Home Assistant's editor, on another board, by another person), Undo says so ("changed since,
somewhere else") and offers **Undo anyway**, rather than silently writing over that change. If it can't read something
(the connection dropped, a time limit), it refuses rather than guess, says it couldn't tell, and offers **Undo anyway**
the same way: a read that failed is never taken to mean "not there". **Undo anyway** is for that step only: if another
change was made since the message came up, it does nothing and says so; press **Undo** again to start from what is
the last change now.

**When an Undo stops partway.** A step that made several changes is taken back one change at a time. If Home Assistant
refuses one, the board says how far it got ("stopped after 1 of 3") and keeps the step in Undo: the changes already
taken back stay so, and pressing **Undo** again carries on with the rest. Redo works the same way.

**Things made again.** Undoing the deletion of a function makes its label and its categories again. Home Assistant gives
them new IDs, and the rest of the step follows them: the label goes back on each entity, device and area that had it,
each automation, script and helper is filed under its category again, and items you deleted with the function come back
with both. Redoing the making of a function or an import works the same way, and so does Redo of something made in
Home Assistant along with its label or value (a setting's helper, a new template helper, a builder's script): the label
and value go on the one made again. Before Undo or Redo starts, every change in the step is checked, including whether
something else has been given the label, or filed under the category, since: the board asks rather than take the label
off something you added yourself.

**When Home Assistant doesn't answer.** A change whose answer never comes (a time limit, the connection lost) may have
been made anyway. The board reads what's there: made, it's an ordinary step you can undo; not made, nothing is
recorded; if even that can't be read, it says it doesn't know, and keeps the step so Undo can put back what was there.
If what's read is neither what was there nor what was asked (someone else changed it at that moment), the step is kept
too, and Undo asks before putting anything over that change. A helper's settings are read back the same way when the
answer did come: a change someone made just after yours, or a field yours left empty that they filled in, makes Undo
ask.

**Whatever was changed can be undone.** A step is kept for everything the board changed, also when the work stopped
part way: the second of three saves refused, an answer that never came, a browser tab left in the middle. What was
done is in the step; the message says what wasn't, with **Undo** beside it. Should a tool lose track of its own
changes altogether, the board makes the step itself after a few seconds ("Changes that stopped part way").

**Undo and Redo of a delete** find the item by what it is, never by its entity ID. The integration deletes it and keeps a copy first, and Undo makes it again from that copy, in one piece of work inside Home Assistant. If Home Assistant refuses to make
it again, Undo says which and stays, to try again ("Not put back: …"); nothing is said to be undone that isn't back.
Redo deletes only what Undo put back, and only while it is as Undo left it: renamed since, edited, or with another
automation at its old entity ID, Redo asks first, and **Redo anyway** still deletes only the item itself, wherever it
is now. Something made by the board (a helper, a template helper) and then edited elsewhere is a change the same way:
Undo asks before deleting it.

**One step at a time.** If a new change is made while Undo is still checking the step before it, that Undo does
nothing and says so: the new change is the last one now.

**Automations turned on and off** are recorded by what each one did, not by what was asked. When some are to be
turned on and others off, both halves are sent even if Home Assistant doesn't answer the first, and the result is
"done" only when every automation is on or off as asked. If one of a group didn't
switch, or Home Assistant refused half way, the message says how many switched and names the ones that didn't, and
Undo takes back exactly those that did. **Paused** is said only for automations that are in fact off.

**A message's Undo** (in the toast after a change) undoes that change only while it is the last one; after another
change it does nothing and says so, and the toolbar's Undo says what it will take back.

The last 50 steps are kept until you leave the page. For anything older, use a snapshot.

## What a snapshot holds

Everything the board can change:

- automations, scripts and scenes made in Home Assistant's UI (their configs);
- helpers made in the UI (toggles, numbers, timers…), and the settings of helpers set up through a form (template,
  group, threshold and the rest);
- labels and categories;
- the names, icons, areas, labels and categories of the entities and devices those cover, and of anything labelled;
- the board's own data: functions, layouts and saved checks.

Each item is kept once, however many snapshots hold it, so a snapshot that changes little takes little room.

The integration reads all of it itself, inside Home Assistant, the way Home Assistant's own pages read it (each
automation, script and scene file once for the whole home): your browser only asks for a snapshot, and nothing of
your configuration passes through it. A snapshot is never taken from a read that came up short: if anything couldn't
be read (a file that isn't valid YAML just then, say), the snapshot isn't taken, and it says what couldn't be read.

## When snapshots are taken

- **On opening**: a few seconds after the board opens (kept only when something changed since the newest one).
- **Before a change**: before the first change the board makes in a session. If it can't be taken, the change isn't
  made. If anything couldn't be read while taking it (an automation whose config didn't come back), it isn't taken
  either, and the change isn't made: a snapshot missing what the change touches couldn't put it back. If the board
  can't tell whether this Home Assistant keeps snapshots (the question failed), it asks again before the change, and
  doesn't make it while it still can't tell. The one taken on opening counts as this one when nothing was heard to change since and it's under two minutes
  old. While a change waits for a snapshot, the board says "Taking a snapshot of your home before the first change…", and the button you
  pressed stays busy until it's done. After the board has heard nothing for a while (it was off the page, the computer
  slept, the connection dropped and came back), its next change takes a new one, so a page left open for days never
  writes on a snapshot from when it was opened. In a long session, a change made once the snapshot is over half an
  hour old, with anything changed since (your own edits count), takes a new one too.
- **When you open Home Assistant's editor** from the board on something made in the UI: in the background, if the
  session has none yet, without making the editor wait.
- **Named**: when you take one ([below](#taking-a-named-snapshot)).
- **Before the integration changes anything itself**: when a version is made active, a parked piece is put back or
  deleted, or a kept copy is made again, the integration takes a snapshot of how things are first, once for the
  whole piece of work (listed under **Before a change**, by *Functions Board*). It does so whoever asked, the board or
  Home Assistant, so a change made with no board open can be put back like any other. If it can't be taken, nothing
  is changed. Turning automations on or off alone takes none: a snapshot holds no on or off.
- **Before putting one back**: a snapshot of how things are now, so a put-back can be put back too.
- **Before a big change**: making a version active, Replace, deleting a function with its items, and merging or
  deleting a label each take a snapshot of how things are now before they start, unless the newest one the board took
  is already of now (nothing has changed since) and is still kept (not deleted here or on another board, nor let go
  to make room), and nothing was heard to change while that was looked up; two at once share one new snapshot.
  Deleting a version together with what only it had takes one too. The snapshot ordinary changes stand on is let go
  when you delete it, and looked for again every few minutes. Their dialogs say so, and the message afterwards says when it was
  taken ("A snapshot from 11:52 holds how things were before"), so you know which one to put back. Before, the
  snapshot from the session's first change stood for these too, and putting it back also undid everything done in
  between. If it can't be taken, the change doesn't start, and it says why.

Taking a snapshot changes nothing in Home Assistant. A snapshot is on disk, its items first and then the index naming
them, before the change it stands for goes ahead. If Home Assistant stopped between the two, the snapshot isn't
offered afterwards (its items weren't all kept), rather than offered and failing to put back. Snapshots and saved
versions are synced to the disk as they're written, so a power cut right after doesn't lose them, and a snapshot Home
Assistant couldn't write (the disk full or read-only) isn't said to be kept: the change it was for doesn't go ahead.
A new snapshot can push the oldest out (past "keep the last", or past the room there is). It does so only once it
is kept itself: if it couldn't be written, the ones from before are all still there. Deleting a snapshot, or keeping
fewer, is written at once too, and says so when it couldn't be.

Snapshots are kept in the integration's shared store. A board set up to keep its data per person takes none; there,
Undo is the way back.

## The Snapshots page

**Snapshots** in the left column opens a page (its address ends `/-/snapshots`, so it can be bookmarked). At the top, a box to name one and **Take** it. Then three
groups, newest first:

- **Named**: the ones you took ("3 of 25").
- **Before a change**: each saying what it came before, and the function that was open ("Before saving an automation
  in Garage", "Before deleting a helper", "Before turning automations on or off").
- **On opening**.

Each row has its time, what it holds and can put back, by kind (*Holds 9 automations, 2 scripts, 1 scene, 4 helpers, names, areas and
labels, the board's own layouts, checks and rules*), **Put back…**, and a delete button, which asks in the row itself ("Delete *Before
rewiring the garage*? It can't be undone. Nothing in Home Assistant changes."). An automatic snapshot that would be the
same as one already kept in its group isn't kept again: that row says *unchanged when checked* with the time instead,
and counts as that new when older ones make room (it was just the home as it is).
(So an automation that switches a function between two versions all day keeps two snapshots, not a new one each
time, and doesn't push out the ones taken before your own edits.)

At the foot: how much room they use ("Using 12 MB of 80 MB. Named snapshots use 2 MB of their 50 MB; the rest is kept
for automatic ones").

## Taking a named snapshot

Type a name ("Before rewiring the garage") and **Take**. Named snapshots are never deleted automatically: they stay until
you delete them. Up to 25, using up to 50 MB of the 80 MB total, so automatic ones always keep at least 30 MB.

## How many are kept

Each automatic group's heading has **Keep the last** for the whole home: 1 to 100, by default the last **20** before a
change and the last **5** on opening. A smaller number asks first, in the group, saying how many go ("Keeping the last 10
deletes the 6 oldest snapshots taken before a change"), with **Delete 6** or **Keep**.

When the 80 MB total is reached, the oldest **On opening** snapshots go before **Before a change** ones, never below one
of each. Named snapshots are never pruned.

## Putting one back

**What changed since…** on a snapshot opens the snapshot at an address of its own (`/-/snapshots/<id>`; **Back** is the list
again) and compares the snapshot with how things are now ("Comparing it with how things are now…")
and says, in words:

- what **changed since** (ticked): put back as it was;
- what's **gone since** (ticked): made again;
- what was **added since** (not ticked): tick it to delete it;
- what was labelled or filed under something since: taken off.

Each row names the piece (an entity by its name, with its id) and, for a setting, what changed: its labels, its name,
its icon, its area, where it is filed. A category says what it files (of automations, of scripts, of helpers), since
one name can be three categories. Five or more rows alike are one line ("17 pieces' settings · changed since: its
labels") with one tick for them all; open it to tick them one by one.

A change that needs another put back first (an automation that names a label made again, say) says so in its row,
and the two are ticked together: untick the label and the automation is unticked with it; tick the automation and
the label is ticked too. A line under the list says what else changed. However it is handed over, a change whose
prerequisite isn't put back isn't made: it is held back.

Only what's ticked is changed, through Home Assistant's own APIs, and a snapshot of how things are now is taken first,
so a put-back can be put back too. **Put back N changes** does it, and says how many it put back and what couldn't be.

The integration plans and carries out a put-back itself, inside Home Assistant, against the whole home as it reads it
then; the page shows its plan and sends back only what you ticked. What was added since and is deleted (ticked) is
kept first, as a copy you can make again: [Home health → Parked and kept](home-health.md#parked-and-kept).

What's put back is what was saved, problems and all: an automation that named an entity that's gone is put back naming
it, and [Problems](problems.md) says so afterwards. A version's **Make active** does the same.

A few things to know:

- A helper set up through a form that's gone since can only be made again in Home Assistant (**Settings → Helpers**):
  it's listed under **Not put back here**.
- A helper set up through a form that changed since gets its settings back through that same form, as you'd fill it
  in: only what the form asks for, and a setting that was empty is cleared.
- What others name comes back first: labels, then helpers (with their entity IDs), then the automations, scripts and
  scenes that name them. If a label or a helper can't be made again, what names it isn't saved pointing at nothing:
  it's left as it is and listed under **Held back** in the result.
- A label made again usually gets its old ID back. If it gets a new one (it had been renamed, so its ID isn't its
  name's), everything that wore the old one, functions included, wears the new one. An automation that names the
  label and is otherwise unchanged is listed too ("names a label that is made again"): only that one field gets the
  new ID, on the automation as it is at that moment. The board's own layouts and checks kept under the old ID move
  to the new one, as they are now; one the board already has under the new ID is left, and the result says so. The
  same holds when the board's data is put back as the snapshot had it.
- A helper whose old entity ID is something else's by now comes back under a new one, and says so. An automation in
  the snapshot that names the old ID isn't put back (it would point at the other thing): it's listed under **Not put
  back here**. The same goes for any entity that has another entity ID now than in the snapshot, or whose entity ID is
  another thing's: what names the old ID, in a field or a template, is listed to look at, not put back.
- A helper Home Assistant refuses to update holds back the automations and scripts that name it.
- An entity's, device's or area's labels go back only with the labels it needs: one not put back (unticked, or it
  couldn't be made), its labels are left as they are and its other settings still go back.
- Two entities are the same thing only when their kind, their integration and their ID inside it all match. A
  sensor and a binary sensor of one integration can share an ID; they are never taken for each other.
- A helper made again gets its old entity ID back.
- A device's or an area's labels come back, not its name or area: those are Home Assistant's own settings, and one
  renamed or moved since stays so. A device that has lost its last label since is put back to its labels, not
  listed as gone.
- If Home Assistant doesn't answer for some of what's there now, Put back stops before comparing and says so, rather
  than taking what didn't answer as gone.
- An entity ID or automation that's now a different thing (another device's entity got the old ID, say) isn't given the
  old one's settings: it's listed to look at yourself, not ticked.
- An automation put back that targeted a label made again gets the label's new ID. A template that names the old ID
  isn't rewritten; the result says which to fix.
- Just before putting back, what's there now is read again. If something changed since you reviewed it, nothing is
  changed: the list is updated to how things are now, for you to look over again.
- While it puts back, each automation, script or scene is read again just before it is written. One changed meanwhile
  by someone else is left, and so is one that was gone when you reviewed and has been made again since (the same ID):
  it is listed under **Not done** as made again by someone else. If it can't be read, nothing is written to it.
- The board's own data (the list of functions, the layouts, the saved checks) is put back only over what you reviewed.
  If a board saved something meanwhile (a function added, a box moved, a check saved), it is left as it is now and
  listed under **Not done**: look at Put back again for what still differs.
- Labels that come back under new IDs take their functions, layouts and checks with them, each to its own, also when
  one label's new ID is the ID another had (labels renamed in a chain, or swapped).
- Afterwards what was written is read back. An automation given a label's new ID is compared with what was written,
  so it isn't reported as not put back.

**What was renamed since is never mistaken for something else.** An item of the snapshot that is under another
entity ID now (renamed, while its old ID is another thing's, or moved along a chain of renames) is listed to look at,
never offered to delete as something added since. A config that names an entity ID that is another thing's now, or
no longer there, is listed to look at rather than saved, however the snapshot of now was taken. From 0.38.0rc4 a
snapshot keeps who every entity its configs name is, labelled or not (a light an automation turns on that is in no
function), so this holds for those too; a snapshot taken before knows it only for what had labels or settings kept.

**While it runs.** Each automation, script, scene and helper is read again just before it is written: if someone
changed it since the put-back began (in Home Assistant's editor, on another board), it is left as they made it, and
listed under Not done as changed since, with whatever depends on it. Afterwards each one written is read back: one
Home Assistant took but that isn't as the snapshot has it is listed under Not done too, not counted as put back.

### When not all of it is put back

If anything couldn't be put back, the result opens as a list rather than a message that's gone in a few seconds. Every
change you ticked is under one heading:

- **Not done**: Home Assistant refused it, with what it said.
- **Not known**: no answer came (a time limit, the connection lost), so it may have been made or not.
- **Left as they are**: settings with nothing to go on, because what they belong to wasn't put back.
- **Done**.

**Copy** copies the whole list as text. **Check again** reads what's there now and sorts the list again: a change that
turns out to be made moves to Done, and one that was not known becomes done or not done. One that still differs, or
is now listed to do yourself, is not done. It only reads; to try again,
open the snapshot and put it back once more (only what still differs is listed).

## Downloading as YAML

A snapshot's **Put back…** view has **Download as YAML**: the snapshot as Home Assistant YAML, in the package layout, to
read or keep somewhere of your own. What has no YAML of its own (helpers set up through a form, labels) is named in a
comment.

A snapshot is your home's whole configuration: it's never in the diagnostics file, and only administrators can read it.

## What snapshots don't hold

- automations, scripts and helpers set up in **YAML files**: they live in their files (and Home Assistant's backups);
- **devices**, **dashboards** and **Node-RED flows**;
- your entities' **states** (a snapshot is configuration, not what's on or off).

Snapshots aren't a backup of Home Assistant: keep using Home Assistant's own backups. They're a record of what the board
could change, kept so you can take back what it did.
