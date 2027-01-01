# Functions Board: feature overview

Everything the board does, in one page, each with a link to its full page. The [documentation index](README.md) lists
every page, and [Getting started](getting-started.md) is the place to begin.

## Where things are

- **The left column**: [Home](home.md) and the pages for the whole home (the [Map](map.md) of how your functions depend on each other,
  Sort into functions, Home health, and under **Tools** Labels, Snapshots, Replace entity / device, Template Studio and Blueprints), then your
  functions, with **+** for a new one. At its foot, Help and diagnostics. [The board](board.md#the-function-list)
- **Find or do anything**: press **/** and type. [Finding anything](board.md#finding-anything)
- **A function's header**: its name, the problems and quiet chips, and **⋮** (edit, show on the map, hide, delete). Then the
  toolbar: **Add**, **Undo**, **Redo**, **Layout**, the lenses **Now**, **History**, **Sandbox** and **Versions**, **Edit**, **Pause**.
  [The toolbar](board.md#the-toolbar)
- **On a narrow screen** the list opens from the list button and the toolbar is a bar along the bottom.
  [On a phone](board.md#on-a-phone-or-a-narrow-screen)
- **The Key** (bottom left) explains every arrow and mark. [The Key](board.md#the-key)

## Contents

- [Everything it does](#everything-it-does)
- [A tour](#a-tour)
- [Tuning an automation](#tuning-an-automation)
- [Debugging](#debugging)
- [Problems](#problems)
- [Quiet automations](#quiet-automations)
- [Where it's used](#where-its-used)
- [Home health](#home-health)
- [Replacing an entity or a device](#replacing-an-entity-or-a-device)
- [Testing](#testing)
- [Top to bottom](#top-to-bottom)
- [Big functions: bundles, lookup tables, connectors and sections](#big-functions-bundles-lookup-tables-connectors-and-sections)
- [Versions](#versions)
- [Snapshots of your home](#snapshots-of-your-home)
- [In Home Assistant](#in-home-assistant)
- [Notifications](#notifications)
- [Template Studio and recipes](#template-studio-and-recipes)
- [Sharing a function](#sharing-a-function)
- [Import, and on a phone](#import-and-on-a-phone)
- [As a dashboard card](#as-a-dashboard-card)
- [How the arrows are worked out](#how-the-arrows-are-worked-out)
- [Node-RED](#node-red)
- [Accessibility](#accessibility)
- [Translating](#translating)

## Everything it does

- **One board per function.** A function is a Home Assistant label; everything carrying it is on the board, and still
  lives in its usual place. [How the board thinks](concepts.md)
- **Arrows read from your configs**: what triggers each automation, what it checks, what it changes and which scripts
  it runs, colored by what they do. [Arrows](concepts.md#arrows)
- **Laid out for you**, left to right or top to bottom, with Auto-arrange, frames, notes and boxes kept in place.
  [Layout](board.md#layout)
- **Click a box** to light up its chain; the panel beside the board opens on it, with its actions and its Overview, Edit, History and Uses tabs. [The panel](board.md#the-panel)
- **Live**: states on every box, runs as they happen, failures and unavailable entities flagged.
- **Build from the board**: new automations, scripts and helpers in Home Assistant's own editors, arrows drawn to add
  triggers, checks and calls, recipes and the notification builder. [Building and editing](building.md)
- **Find out what happened**: History, why it did or didn't run, why something is on. [Debugging](debugging.md)
- **Try it safely** in the sandbox, keep runs as checks, save versions. [The sandbox](sandbox.md)
- **Find what's wrong**: problems, quiet automations, Home health, Where used. [Problems](problems.md)

## A tour

The screenshots come from the test setup: a garage door that starts a timer, an automation that closes the door when
the timer runs out while it's still open, and a furnace filter countdown.

**Click a box to follow its chain.** Everything it depends on and everything it sets off lights up.

![Clicking "Garage: left open" lights up its chain and opens its panel beside the board](images/focus.png)

**The Arrows menu** chooses how far a selection lights up, which kinds of arrow show, and the live check marks.

![The Arrows menu open over the Garage board](images/arrows.png)

<table>
<tr>
<td width="44%" valign="top"><b>The Key</b> says what each color, line, dot, outline and mark means.<br><br><img src="images/key.png" alt="The Key: arrow colors and styles for triggers, checks, changes, script calls, helper inputs, loops and test buttons, then outlines and state marks"></td>
<td width="56%" valign="top"><b>A function's menu</b> edits it, hides it from the board, or deletes it, with or without its automations, scripts and helpers.<br><br><img src="images/menu.png" alt="The menu of the Garage function: Edit name, icon, color; Hide from board; Delete function; Delete function and its items"></td>
</tr>
</table>

More: [Getting started, a five-minute tour](getting-started.md#a-five-minute-tour).

## Tuning an automation

**Edit** shows an automation as what it does, in sentences, with a control where each delay, threshold, time or level
is. Change one in place, or open a step: it becomes Home Assistant's own editor for that step, where its sentence was,
to pick another device, change a condition, or anything else. Add, move (drag), duplicate and delete steps; its name,
description and run mode are under them. A blueprint automation shows its inputs and what it does with them, and
**Take control** makes it an automation of its own. A helper set up through a form opens as Home Assistant's own
options form. See what else
uses what you changed, try it in the sandbox, and save only what you changed. Pin the values and steps you change
most. The toolbar's Edit is the function's own: what you pinned (found by typing, dragged into order, in groups of
your own, with **linked values**, one control for the same value in several places, and **presets**, named sets of
values applied as one step), then each other part's main values. **Make this a setting** moves a value into a
helper the automation reads, so it can be changed live from Edit or a dashboard. [Edit](edit.md),
[Compare a change before you deploy it](compare.md),
[The function's Edit](edit.md#the-functions-edit), [Make this a setting](edit.md#make-this-a-setting)

## Debugging

**History** lists what ran and what changed in the function, newest first, follows along live, and says what caused
each step and why an automation did or didn't run; **Why?** follows a change back to whoever or whatever caused it.

![History answering "Garage: left open: why did or didn't it run?"](images/why.png)

[Debugging](debugging.md)

## Problems

What each function's automations and scripts point at that isn't there or can't work, in red, and what may be on
purpose, in amber; dismiss or ignore for good. Home Assistant's Repairs carry what's gone. [Problems](problems.md)

## Quiet automations

Automations that are on but haven't run in a long time, listed with everything else that is not as usual for an automation. [Quiet automations](problems.md#quiet-automations)

## Where it's used

Everything in your home that uses an item, by name or through its area, floor, label or device, dashboards and
Node-RED included. [Where used](where-used.md)

### Before you delete

Deleting lists what uses it first, and deleting a function with its items never deletes what's shared.
[Before you delete](where-used.md#before-you-delete)

## Home health

Conflicts, what can't work as written (a state an entity is never in, an action handed the wrong kind of entity, a
trigger ID no trigger has, an attribute the entity hasn't had in its history), every template's traps, what reads something that's gone, helpers and blueprints nothing
uses, configuration and runs across the whole home, and **Check every function** after an update.
[Home health](home-health.md)

## Labels

Every label with what has it across every kind, labels alike by name, labels nothing has, adding a label to more or
taking it off, merging one label into another, and making a label a function. One Undo each.
[Labels](labels.md)

## Replacing an entity or a device

When a device dies or an entity is renamed, **Replace…** changes everything that used the old one. [Replace](replace.md)

## Testing

Saved checks replayed after every change, tests that act for real, and test buttons on the board.

![A test button wired to the garage door, and a monitor box listing a timer.finished event](images/tools.png)

[Testing](testing.md)

## Top to bottom

**Layout → Flow top to bottom** reads a function like a sequential function chart; rows that get too wide wrap.

![The Garage function flowing top to bottom](images/down.png)

[Layout](board.md#layout)

## Big functions: bundles, lookup tables, connectors and sections

Boxes wired alike share one arrow in a tray; lookup-table arrows and long arrows can be drawn only when they matter; a
part of a function can be a section that folds into one box or opens on its own. [Big functions](big-functions.md)

## Versions

Save a function as it is, open a version beside what's there now, compare in plain words, try it in the sandbox, make it
active again.

![A saved version open in a tab beside Now, with the Versions panel](images/versions.png)

[Versions](versions.md)

## Snapshots of your home

Before the board changes anything, it keeps a snapshot of everything it can change; **Put back…** changes only what you
tick. [Snapshots and Undo](snapshots.md)

## In Home Assistant

Each function is a device with entities: choose a version from its **Version** to make it active, **Pause** it, **Go
back**, and see its **Status**, **Problem**, **Changed since saved** and **Changes**, on a dashboard or in an
automation. Actions make a version active, save one or take a snapshot from a script. [Devices, entities and
actions](home-assistant.md)

## Notifications

The notification builder writes an ordinary script: who gets it, how urgent, quiet hours, buttons that do things.
[The notification builder](building.md#the-notification-builder)

## Template Studio and recipes

Templates from plain questions, any template explained step by step, and recipes for common automations.
[Template Studio](template-studio.md), [Recipes](building.md#recipes)

## Sharing a function

**Diagnostics… → As Home Assistant YAML instead** gives a function as one YAML file to show someone.
[Sharing a function](troubleshooting.md#sharing-a-function)

## Import, and on a phone

**Import** finds the systems already in your setup. [Import](import.md)

On a phone a function opens as [a list](board.md#the-list) (its board is one tap away), with the toolbar along the bottom. [On a phone](board.md#on-a-phone-or-a-narrow-screen)

<table>
<tr>
<td width="70%" valign="top"><img src="images/import.png" alt="Sort into functions listing Garage, Furnace filter and Morning"></td>
<td width="30%" valign="top"><img src="images/phone.png" alt="The Garage function on a phone"></td>
</tr>
</table>

## As a dashboard card

Turn on **Make the Functions card available on dashboards** in the integration's options, then add
`type: custom:functions-board`. [The dashboard card](board.md#as-a-dashboard-card)

## How the arrows are worked out

[How the arrows are worked out](board.md#how-the-arrows-are-worked-out)

## Node-RED

The board shows your Node-RED flows beside the rest of a function, and how it differs from Node-RED. [Node-RED](node-red.md)

## Accessibility

Keyboard, screen readers, contrast and less motion. [Accessibility and the keyboard](accessibility.md)

## Translating

[Translating](translating.md)
