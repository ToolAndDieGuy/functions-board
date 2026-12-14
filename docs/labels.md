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

**Labels** in the list's Tools. Every label is listed with what has it, counted by kind: automations, scripts,
scenes, helpers, other entities, devices and areas ("3 automations, 1 helper, 2 devices"). **Find a label** narrows
the list by name. A function's label is marked **Function**.

Home Assistant's own Labels page (Settings → Areas, labels & zones → Labels) shows one kind at a time; this shows
them all together. A label's name, icon and color stay Home Assistant's: **More → Home Assistant's Labels page**
opens it.

## Labels alike by name

Labels whose names differ only in case, spaces, punctuation or a plural ("Garage", "garage", "Garage-Doors" and
"Garage doors"). Often one was meant. Each row offers **Merge into** the one that holds the most (a function's label
first).

## Labels nothing has

Labels no automation, script, scene, helper, entity, device or area has, each with **Delete**. A function's label is
never listed here, even when the function is empty.

## A label's holders

**What has it** on a label opens everything that has it, grouped by kind.

- **Take it off**: tick what to take it off, then **Take the label off**.
- **Add it to more**: pick entities, devices or areas with Home Assistant's own picker, then **Add**. A floor or a
  label picked there isn't labelled itself. An entity set up in YAML has no registry entry, so it can't have labels:
  the board says which.

When the label is a function's, what you add joins the function and what you take off leaves it.

## Merging labels

**More → Merge into another label…** on a label, or **Merge into** on a row of labels alike: choose the label to
merge into. Everything with the first label gets the second instead, then the first is deleted. If the label merged
into is a function's, what had the first joins it.

A function's label can't be merged away: its layout, pins and checks belong to it. Merge another label into it
instead, or delete the function first ([Building and editing](building.md)).

## Functions and labels

Every function is a label. **More → Make it a function** on a plain label adds it to the board's list (as the Import
manager's Labels tab does); **Open the function** opens one that already is.

## What it changes

Labels only: what has a label, and deleting a label (when merging, or one nothing has). Organize only mode allows
these. Each change is **one Undo**: undoing a merge makes the deleted label again with its name, icon and color, and
gives it back to everything that had it. The board takes a snapshot before its first change, as always
([Snapshots and Undo](snapshots.md)).
