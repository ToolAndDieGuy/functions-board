# How the board thinks

The ideas behind everything else: what a function is, what the boxes and arrows mean, and who sees what.
[All the documentation](README.md).

- [A function is a label](#a-function-is-a-label)
- [Boxes](#boxes)
- [Arrows](#arrows)
- [In the function, outside it, and related](#in-the-function-outside-it-and-related)
- [Made in the UI, or in YAML](#made-in-the-ui-or-in-yaml)
- [What's shared and what's yours](#whats-shared-and-whats-yours)
- [Undo, snapshots and versions](#undo-snapshots-and-versions)
- [It's still Home Assistant](#its-still-home-assistant)

## A function is a label

Your home does jobs: it closes the garage if it's left open, it keeps the bathroom fan on while the humidity is
high, it reminds you when the furnace filter is due. Each job is a few automations, scripts, helpers and devices
working together, but Home Assistant keeps them in four different lists and nothing shows how they fit.

The board calls each job a **function**, and a function is simply a **Home Assistant label**. Everything carrying the
label is part of the function: automations, scripts, helpers, scenes, entities and devices. Making a function makes
the label; adding something to a function puts the label on it; taking it out takes the label off. Nothing moves:
every piece stays in its usual place under Settings, keeps its other labels, and works exactly as before.

Because a function is just a label, you can also see a function anywhere Home Assistant filters by label, and a
label you already use can become a function (see [Import](import.md#labels)).

A piece has one home unless you say otherwise. Added to a function, a piece that was in another one **moves**: the
message says where from, with **Keep in both** beside Undo. A piece can be in more than one function, and nothing
complains about that, but then each of them pauses it, keeps versions of it and may delete it, so the board never
makes it so by accident. A script every function calls doesn't have to be in all of them: it lives in one, and
shows on the others' boards as an outside item that says whose it is (see [In the function, outside it, and
related](#in-the-function-outside-it-and-related)).

## Boxes

Each piece is a box. Its small heading says what kind it is (Automation, Script, Helper, Cover, Event…), and its
line under the name says its state now: an automation's **On** and when it last ran, a timer's **Idle**, a door's
**Open**.

| Box | What it is |
|---|---|
| Automation, Script, Scene | the item itself, on a darker background |
| Helper | a toggle, number, text, select, date, button, counter, timer, schedule, template or other helper |
| An entity (Cover, Light, Sensor…) | something a device or integration provides |
| Device | a whole device, when an automation names the device rather than one of its entities |
| Event | an event an automation listens for or fires (`timer.finished`) |
| Action | an action that doesn't change an entity you have, such as `persistent_notification.create` or `notify.phone` |
| MQTT topic | a topic an automation listens to or publishes on; called by its device's name when Home Assistant knows it as one device's, the topic shown when you point at it. Two topics of one device say which they are (**Hall switch · set**) |
| Notification button | a button on a phone notification, and the automations that answer it |
| Node-RED group | a wired group from one of your Node-RED flows, when you show them ([Node-RED](node-red.md)) |
| Test button, Monitor | something you put on the board yourself ([Testing](testing.md), [Debugging](debugging.md#monitor-boxes)) |

Marks on a box:

- **An amber edge** on its left: it's unavailable, or Home Assistant doesn't know it.
- **A red edge**: its last run failed.
- **A blue ring**: it's running now.
- **A red or amber alert icon**: it's involved in a [problem](problems.md); point at it to read which.
- **A pin**: it's kept in place through Auto-arrange.
- **A count** (✎3 on a timer, say): how many automations and scripts change it.
- **A dashed blue outline**: a simulated state, set by a test.
- **A dashed amber outline**: changed in the sandbox, while it's open.

The **Key** at the bottom left of the board explains every mark; open it whenever you're unsure.

## Arrows

The arrows aren't wires: nothing travels along them, and the board runs nothing. Each arrow is something the board
read from an automation's or script's config, or from a helper's settings.

| Arrow | Color and line | Means |
|---|---|---|
| **triggers** | orange, with a dot at its start | the box it leaves sets the box it enters off: a state trigger, an event, an MQTT message, a time, a device trigger, a purpose-specific trigger such as `light.turned_on` |
| **is checked or read by** | grey, dashed | a condition checks it, or a template reads it |
| **changes** | blue | an action changes it: a service call's target, including targets reached through an area, floor, label or device |
| **runs** | aqua | a script call |
| **is read by** | grey, dotted | a template helper, a min/max, threshold, group or other derived helper reads it |
| **test or monitor** | grey, dashed | a test button you put on the board, or a monitor box |

How they're drawn:

- Arrows run square-cornered, left to right (or top to bottom if you choose), in their own lanes, never closer than
  16 px to each other and never through a box.
- **A dot** on a line is where an arrow branches off a shared line. Point at a box, or select it, to trace its own
  arrows through the shared lines.
- **A hop** is where two arrows cross without meeting.
- **Arrowheads along the way** mark an arrow running back, against the flow.
- **An amber glow** is a loop: an automation's or script's own effects can set it off again (one that toggles the
  light it is triggered by). Effects that can't fire the trigger don't count: closing a door doesn't fire a trigger
  on it opening.
- **A ✓ or ✕** on a check arrow says whether that condition passes right now (switch this off in
  **Layout → Arrows…** under **Live**). Point at an arrow that comes from a template to see its value now.

Every kind of arrow can be hidden for a function in **Layout → Arrows…** (**Show in this function**), and **Curved
arrows** there draws them curved instead of square-cornered.

How each kind is read, in detail: [The board, how the arrows are worked out](board.md#how-the-arrows-are-worked-out).

## In the function, outside it, and related

A board shows more than the function's own pieces, so you can see what they touch:

- **In the function** (a solid box): it carries the function's label.
- **Outside item** (a rounded, dashed box, grouped under **Outside items**): something the function's automations and scripts
  use but which isn't in the function, such as a sensor one of them checks. Its arrows are drawn like any other.
- **Related** (a dashed box, grouped under **Related**): an automation or script that isn't in the function but uses one of
  its pieces: triggers on it, checks it, changes it or calls it. Up to 20 are shown, the ones using most pieces
  first. They're suggestions: **Add to function** on a related box's **More** brings it in.

An outside item or a related automation that belongs to **another function** says whose it is: on its box ("In
Garage"), as a tag in the list, and in its panel under **Belongs to**, where **Go there** opens that function with
the piece picked. So a morning automation that runs the garage's closing script shows the script as Garage's on its own
board, and on Garage's board that automation shows as Morning's. What uses a piece of this function from elsewhere is
also listed, by function, in the piece's **Uses** tab.

**Layout → Show** turns **Show outside items** and **Show related suggestions** on and off, for each function and
for you alone. Both start on.

## Made in the UI, or in YAML

The board reads everything, wherever it was made. What it can change depends on where it lives:

- **Made in Home Assistant's UI** (stored in `automations.yaml`, `scripts.yaml`, `scenes.yaml` or Home Assistant's own
  storage): the board can open it in Home Assistant's editor, edit it, draw arrows into it, version it, keep it in
  snapshots and save changes to it.
- **Set up in your own YAML files or packages**: the board reads it and shows it, but anything that would write it is
  read only, and says so. You change it in its file. An automation in YAML without an `id` has no record of its runs
  in Home Assistant, so the board can't show its runs or traces either.

## What's shared and what's yours

The board's data is kept by the integration in Home Assistant's own storage, and shared between administrators:

- **Shared** (everyone sees the same): which labels are functions, box positions, frames, notes, sections and their
  pieces, test buttons and monitors, pinned values in Edit, dismissed problems, saved checks and saved versions. When
  another administrator changes a layout, your board takes it in. Two boards adding or removing functions, or adding
  and editing checks, at the same time both keep their changes; a check both changed keeps the first change, and the
  second board says so. A save that fails (the connection dropped) is tried again by itself, and changes other
  boards save meanwhile are still taken in (["Could not save the layout"](troubleshooting.md#could-not-save-the-layout)).
- **Yours alone**: what the board shows (the **Layout → Show** switches, the arrow kinds and how far a selection
  lights up), sections you've folded, the Key open or closed, zoom and where you are, folded sections in the sandbox
  and Edit, History's time span, and the choices dialogs remember.

## Undo, snapshots and versions

Three ways back, for different jobs:

- **Undo and Redo** (in the toolbar) take back what the board just did: moving boxes, making or deleting things,
  saving from Edit or the arrow editor, Pause, even saves made in Home Assistant's editor opened from the board. If
  something changed somewhere else since, Undo says so instead of writing over it. It goes by how things are now: something
  changed and changed back since counts as unchanged. [What it asks, and when](troubleshooting.md#undo-says-changed-since-somewhere-else).
- **Snapshots** of everything the board can change are taken automatically before it changes anything, and you can
  take named ones. **Put back…** compares one with how things are now and changes only what you tick.
  [Snapshots and Undo](snapshots.md).
- **Versions** are a function saved on purpose with a name ("Winter timings"), to open beside what's there now,
  compare, try in the sandbox and make active again. [Versions](versions.md).

## It's still Home Assistant

Nothing new runs your home. There is no engine, no runtime and no format of the board's own: everything on a board is
an ordinary Home Assistant automation, script, helper, scene or device, and the board's builders write ordinary
scripts and automations. Take the integration out and everything keeps running; the labels it made stay, as ordinary
labels you can delete under **Settings → Areas, labels & zones → Labels**.
