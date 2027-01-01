# Functions Board documentation

Functions Board shows each job your home does (a **function**) as one board: the automations, scripts, helpers,
scenes and devices behind it, wired together from their own configs. These pages explain every part of it. Each
page stands on its own, so start wherever your question is.

The **?** button at the top of every panel and dialog in the board opens the page for that part, for the version you
have installed.

## Start here

- [The demo](https://toolanddieguy.github.io/functions-board/): the board on an invented home, in your browser, with nothing to install.
- [Getting started](getting-started.md): install the integration, choose what the board may change, import the
  functions you already have, and take a five-minute tour.
- [One problem, start to finish](worked-example.md): a light that came on too bright, from why it did to a check that keeps it
  right, through every part you need on the way.
- [How the board thinks](concepts.md): functions, boxes and arrows, what "in a function" means, and
  what is shared between people and what is yours alone.

## Using the board

- [Home](home.md): what the board opens on: what's worth a look, a card per function, what no function has yet,
  and the pages and their addresses.
- [The board](board.md): the function list, the toolbar, the panel a selected box opens and its **More** menu, following a chain,
  the Key, layout, frames and notes, moving around, the keyboard, phones and the dashboard card.
- [Big functions](big-functions.md): bundles, lookup tables, connectors and sections, for functions with dozens
  of boxes.
- [Building and editing](building.md): adding automations, scripts and helpers, editing in Home Assistant's own
  editors, drawing arrows, recipes, the notification builder, Pause, and deleting.
- [Compare a change before you deploy it](compare.md): what a change you haven't deployed would break, fix or do differently, on
  your saved checks and on recorded history; and the rules a check can hold a run to.
- [Map](map.md): how your functions depend on each other, and what would feel a change to an entity.
- [Edit](edit.md): change a delay or a threshold in place, or open any step in Home Assistant's own editor where
  it is; add, move and delete steps; pin what you change most to the function's own panel; try it in the sandbox,
  and save only what you changed.
- [Import](import.md): finding the functions already in your setup.

## Finding out what happened, and what's wrong

- [Debugging](debugging.md): History (every run, change and edit, with what followed), why an automation did or didn't run, why something is on,
  traces, Watch triggers, live checks and monitor boxes.
- [Problems and quiet automations](problems.md): what's missing or can't work in a function, dismissing and
  ignoring, automations that never run, and the Repairs Home Assistant shows.
- [Home health](home-health.md): what's worth a look across the whole home, conflicts looked into, automations not as usual, and checking every function at once.
- [Where used, and before you delete](where-used.md): everything that uses an item, and what a delete reaches.
- [Replace an entity or a device](replace.md): when a device dies or an entity is renamed.
- [Labels](labels.md): every label and what has it, labels alike by name, labels nothing has, and merging.

## Trying things safely

- [The sandbox](sandbox.md): run a function on a copy of your home, with its own clock, step by step on the board.
- [Testing](testing.md): saved checks, tests and test buttons, and checking every function after an update.
- [Rules](rules.md): what a saved check holds a whole run to, and looking for a way to break one.
- [Versions](versions.md): save a function as it is, compare, try and go back.
- [Snapshots and Undo](snapshots.md): what the board keeps before it changes anything, and how to put it back.

## In Home Assistant

- [Devices, entities and actions](home-assistant.md): each function as a device, with its Version to choose, Pause,
  Go back, Status, Missing references and Changes, for dashboards, automations and voice; and actions for scripts.
- [Blueprints](blueprints.md): a version while something is on, pause while something is on, home and away, tell me
  when a switch fails, a snapshot every night.

## Templates

- [Template Studio](template-studio.md): build templates from plain questions, and have any template explained
  step by step.

## Everything else

- [Node-RED](node-red.md): your flows beside the rest of a function.
- [What it changes, and privacy](what-it-changes.md): exactly what the board may do to your Home Assistant, in each
  mode, and how it keeps your data at home.
- [Accessibility and the keyboard](accessibility.md): every key, screen readers, and less motion.
- [Troubleshooting](troubleshooting.md): common questions, what the board's messages mean, the diagnostics file,
  and reporting a problem.
- [Translating](translating.md): the board in your language.
- [Feature overview](guide.md): everything the board does, in one page, with links to the details.
