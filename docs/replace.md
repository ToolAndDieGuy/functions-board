# Replace an entity or a device

When a device dies and its replacement comes in with new names, or an entity is renamed or deleted, every automation
that used it points at nothing. **Replace…** changes everything that used the old one to use the new one, in one go,
and Undo puts it all back. [All the documentation](README.md).

- [Opening it](#opening-it)
- [1. What's being replaced](#1-whats-being-replaced)
- [2. Replace with](#2-replace-with)
- [3. Where to replace it](#3-where-to-replace-it)
- [4. What changes](#4-what-changes)
- [Replacing](#replacing)
- [What it can't change](#what-it-cant-change)

## Opening it

- **Replace entity / device** in the left column;
- **More → Replace…** on a box (that entity or device is filled in);
- **Replace…** on a [problem](problems.md#the-problems-list) about something broken or gone (filled in too), and on a row of
  [Home health](home-health.md#reading-whats-gone) about it (over the whole home).

Replace is a page (its address ends `/-/replace`). It reads in the order of the job, top to bottom. It only reads until
you press **Replace**. What you've picked stays while the page shows; leaving the page
(Home, a function, the browser's Back) lets go of it, and nothing was changed. When a replacement is done you're back on
the function's board, or on Home if none was open.

## 1. What's being replaced

Choose **Entity** or **Device**.

**Broken now** comes first: entities that are missing, deleted (known only by the hidden ID Home Assistant's editor
wrote), not loaded, disabled or unavailable, and devices that are gone, each with how many places use it ("Missing ·
3 places"). Pick one, and if more are broken, the page says so.

Otherwise pick it with Home Assistant's own picker (**Entities to list**: all entities, or only the open function's).
Home Assistant's picker can't list what's gone, so **Type an ID instead** (or **Type a device ID instead**) takes an ID
you know.

## 2. Replace with

Pick the new entity or device. For one that's gone, the page suggests likely new ones (**Likely:**), such as an entity
with the same name on a new device.

**For a device**, its entities are matched old to new (**Its entities, old to new**): the board pairs them by what they
are (the same kind, the same device class, a similar name), and you can change each pair, or choose **Leave unchanged**
for one. If the old device has no entities left, its device triggers, conditions and actions move to the new device.

If the old and new are different kinds (a `switch` replaced by a `light`), it warns that actions on the old kind may
need adjusting.

## 3. Where to replace it

**In {function}** (only that function's automations, scripts, scenes and helpers) or **Whole home**.

Kept to one function, the plan says when automations or scripts outside it use the same thing ("Also used outside
Garage, by …"): they are left as they are and will still use the old one. **Replace in the whole home instead** takes
them in.

With the options:

- **Add the new one to the same functions** (it gets the labels the old one had);
- **And take the old one out of them**.

## 4. What changes

As soon as both are picked, the board looks by itself ("Scanning automations, scripts and helpers…") and lists:

- **Changed for you**: each automation, script, scene and helper it will change, with how many occurrences, and a tick
  to leave one out ([Choose places…](#choosing-places) leaves out single places). An entity's id is replaced wherever it is written: in a template, and in a message's own words too.
- **On the board**: what moves on the board: function labels, board layouts (the box keeps its place) and saved checks
  that name the old one.
- **To change by hand**: what the board can't change: items defined in YAML, Node-RED flows, dashboard cards, and
  settings Home Assistant only lets you change by setting the helper up again. Also anything where the old and the new
  would become one with different values, like a scene that sets both lights, each its own way: replacing would lose
  one of them, so you decide which stays.
- The boxes' places, Edit's pinned values, the function editor's presets and sections follow the replacement too.

## Choosing places

By default the new one takes the old one's place everywhere. To keep the old one in some places (a device that takes
over part of another's work, say), press **Choose places…** above the list. The dialog lists every place each item uses
the old one: which trigger, condition or action, in the words Versions uses for it, and what of it (its entity, its
device, a template or a message). Untick the places that should keep the old one; **Tick all** and **Tick none** do the
whole list. **Done** takes your choice into the list ("2 of 3 places" beside an item); **Cancel** leaves it as it was.
An item with every place unticked is left out, as if you had unticked it in the list; ticking it there again ticks all
its places.

Some choices would make two entries one: a scene's two entities, the old one and the new, each with its own settings,
where renaming one and not its settings leaves both under one name with different values. **Done** refuses such a
choice and says which item and entity; tick both places or neither. **Replace** works the choice out again before
anything is done, and refuses it the same way.

When the replacement is in part (a place or an item left out), the old one is still in use, so the board's layouts and
saved checks keep it, and **Take the old one's label off** doesn't apply: the old one stays in its functions.

The board's layouts and saved checks are changed as they are when Replace writes, not as they were when it looked: a
box moved or a check added on another board meanwhile is kept, with the new one in it. Undo and Redo take back or
make again only what is still as they left it.

## Replacing

**Replace in N places** changes them through Home Assistant's own APIs, then says how many items it
updated (and which failed, if any). Until there's something to replace, the button is off and says why ("Pick both to
see what changes", "Tick at least one place").

Every item is read again just before anything is changed. If one was edited since the scan (in Home Assistant's editor,
say), nothing at all is changed and the page says which: scan again to work on it as it is now. A replacement done in
some places and not others is worse than one not done. If Home Assistant refuses an item, the ones after it are left
alone, what was changed is one step for Undo, and the function's layout and saved checks stay as they were, so the board
doesn't name the new one where Home Assistant still uses the old.

**Undo** puts everything back: configs, helper settings and labels, and the function's layout and saved checks, also
when those were all it changed. Replace also takes a
[snapshot](snapshots.md) of how things are just before it changes anything, and its message says when; if that can't be
taken, nothing is changed.

**What couldn't be read.** If Home Assistant doesn't answer for an automation, a helper or a dashboard while Replace
looks through them, it isn't passed over: it's listed under **To change by hand** as "couldn't be read just now", since
it may use what you're replacing. Scan again to look once more. Every helper is asked about, however many there are.
A scene whose config couldn't be read is listed the same way (never taken for one set up in YAML), and so is the list
of your dashboards if it couldn't be read: the default dashboard is still looked through.

## What it can't change

- **YAML files**: Home Assistant can't change them from here. They're listed under **To change by hand**.
- **Node-RED flows**: change them in Node-RED.
- **Dashboards**: the board doesn't change dashboards; each card is listed.
- **A helper's settings fixed when it was made**: only setting it up again in Home Assistant changes those.

Replace never renames an entity: it changes what uses one. To rename an entity itself, use Home Assistant's own
entity settings.
