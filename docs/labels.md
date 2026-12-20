# Labels

Every label in your home and what has it, in one place. [All the documentation](README.md).

- [Opening it](#opening-it)
- [Labels alike by name](#labels-alike-by-name)
- [Labels nothing has](#labels-nothing-has)
- [A label's holders](#a-labels-holders)
- [Merging labels](#merging-labels)
- [Functions and labels](#functions-and-labels)
- [What it changes](#what-it-changes)

## Opening it

**Labels** in the left column opens a page. The list, a label, its merge and its delete each have an address of their
own (`/-/labels`, `/-/labels/<label>`, `…/merge`, `…/delete`), so the browser's Back goes up a view and a link can
point at one label. Every label is listed with what has it, counted by kind: automations, scripts,
scenes, helpers, other entities, devices and areas ("3 automations, 1 helper, 2 devices"). **Find a label** narrows
the list by name. A function's label is marked **Function**.

Home Assistant's own Labels page (Settings → Areas, labels & zones → Labels) shows one kind at a time; this shows
them all together. A label's name, icon and color stay Home Assistant's: **Home Assistant's Labels page**, at the
top of the list and under each label's **More**, opens it.

## Labels alike by name

Labels whose names differ only in case, spaces or punctuation ("Garage doors" and "garage-doors"), in any language.
Often one was meant. A name that may be an English plural of another ("Garages" and "Garage") is listed as **may be the
plural of**: only a guess. Each row offers **Merge into** the one that holds the most (a function's label first); it
opens the merge, which checks first (below).

## Labels nothing has

Labels no automation, script, scene, helper, entity, device or area has, each with **Delete**. A function's label is
never listed here, even when the function is empty or hidden.

**Delete** first reads whether anything refers to the label itself (see [Merging labels](#merging-labels)), and deletes
it only when nothing does and nothing has it at that moment.

## A label's holders

**What has it** on a label opens everything that has it, grouped by kind. **Every label**, at the top, goes back to
the list.

- **Take it off**: tick what to take it off, then **Take the label off**.
- **Add it to more**: pick entities, devices or areas with Home Assistant's own picker, then **Add**. A floor or a
  label picked there isn't labelled itself. An entity set up in YAML has no registry entry, so it can't have labels:
  the board says which.

When the label is a function's, what you add joins the function and what you take off leaves it. An area isn't given a
function's label: the board draws entities and devices, not areas, so it wouldn't join the function.

Labels are added and taken off one item at a time, each read fresh just before, so a label someone gave the item
meanwhile is kept.

## Merging labels

**More → Merge into another label…** on a label, or **Merge into** on a row of labels alike: choose the label to
merge into. Everything with the first label gets the second instead, then the first is deleted. If the label merged
into is a function's, what had the first joins it, except areas: an area isn't given a function's label (the board
draws entities and devices, not areas). The merge says which areas are left out; they have the first label taken off
and don't get the function's.

Before anything changes, the board reads every automation, script and dashboard for what **refers to the label
itself**, not to something that has it:

- a target or condition naming it (`target: label_id: …`);
- a template naming it by its id or its name (`label_entities('…')`, `'…' in labels(…)`);
- a dashboard card naming it.

Moving everything to another label wouldn't change those: they'd go on naming a label that's gone, and stop reaching
anything. So while anything refers to it, the merge (and a delete) is refused and lists what does; change those to the
other label first. If some automation, script or version couldn't be read, it's refused too, because it can't be told.
It's read again just before the change.

A function's label can't be merged away or deleted here, whether the function is on the list or hidden: its layout,
pins, checks and versions belong to it. Merge another label into it instead, or delete the function first
([Building and editing](building.md)).

If a change stops partway (Home Assistant refused one step), the board says how much was done and why it stopped, and
Undo takes back what was done.

## Functions and labels

Every function is a label. **More → Make it a function** on a plain label adds it to the board's list (as the Import
manager's Labels tab does); **Open the function** opens one that already is.

A label named "*Function* (parked)" is the board's own too: it holds the pieces a version switch
[parked](versions.md#parked-pieces) for that function, and the board knows them by it. It is tagged **Parked for …**,
can't be merged or deleted here, and nothing is added to it by hand; taking it off a piece only leaves the piece in
no function. A function renamed has its parking label follow.

## What it changes

Labels only: what has a label, and deleting a label (when merging, or one nothing has). Organize only mode allows
these. Each change is **one Undo**: undoing a merge makes the deleted label again with its name, icon, color and
description, and gives it back to everything that had it. A label is only ever deleted (by a merge, a delete, or Redo)
while nothing has it and it's as it was; if someone gave it to something, or changed it, since, Redo is refused and
nothing is deleted. The board takes a snapshot before its first change, as always
([Snapshots and Undo](snapshots.md)).
