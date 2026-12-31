# Functions Board

**The management layer Home Assistant doesn't have.** Home Assistant gives you a list of automations, a list of
scripts, a list of helpers and a list of devices. But nothing in your home is a list. The garage is a door, a timer,
an auto-close switch, two automations and a script, working together. Functions Board calls that a **function**, and
gives every function one place: what it's made of and how it's wired, what's wrong with it, its values to change, a
copy of your home to try a change on, and versions to go back to.

![The sandbox on the Garage board: auto-close turned on and the door opened in the sandbox only, then the clock moved on to the timer finishing. Each step lights up on the board in turn: the timer starts, "Garage: left open" runs, auto-close is checked, "Close garage" closes the door.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/sandbox.gif)

Nothing new runs your home. Everything it shows is an ordinary Home Assistant automation, script, helper, scene or
device, right where it was. Take the board out and everything keeps running
([It's still Home Assistant](#its-still-home-assistant)).

## What it does

| You want to… | The board gives you |
|---|---|
| see a whole system at once | [a board and a list](#a-function-as-a-board-and-as-a-list) per function, wired from the configs you already have |
| know what needs attention | [Home](#home) and [Home health](#whats-wrong-found-for-you): what's broken, what conflicts, what can never run |
| change a delay or a threshold | [Edit](#edit-the-small-changes-in-place): the values in place, any step in Home Assistant's own editor |
| know what a change does before it's live | [the sandbox](#the-sandbox-try-it-on-a-copy-of-your-home): your home's states, its own clock, nothing sent |
| go back | [versions](#versions) of a function, [Undo and snapshots](#undo-and-snapshots) of everything the board can change |
| find out why something did or didn't happen | [History and Why?](#history-and-why) |
| write a template without Jinja | [Template Studio](#template-studio) |
| get started without building anything | [the import](#getting-your-home-onto-it), which finds the systems you've already built |

## Home

The board opens on **Home**: a card for each function with what it did in the past two weeks. One that needs a look says why (a
check that failed, a run that ended in an error, something it uses that is gone), and that line takes you right there. Over the
cards is what's worth a look across the whole home, in a line, and under them the automations and scripts no function has yet,
each with the function it's wired to.

![Home: a card per function with its past two weeks, when it last ran and why it needs a look; over them, a line with what Home health found across the whole home; under them, the automations and scripts not in any function yet](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/home.png)

## A function, as a board and as a list

**The board** is every automation, script, helper and device behind one job, with arrows for what triggers, checks,
changes and runs what. Orange arrows trigger, blue ones change things, aqua ones run a script, and a cross on an arrow
is a check that fails right now.

![The Garage function: the garage door starts a timer, the timer finishing runs "Garage: left open", which checks auto-close and calls the "Close garage" script, which closes the door. Arrows are colored by what they do; crosses on them show checks that fail right now.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/board.png)

**The list** is the same function as rows: each piece with its state, when it last ran, and a sentence of what it's
wired to ("Triggered by Garage Door. Changes Garage open timer."). It's what a phone opens on, and the quicker read for
a function with fifty pieces.

![The Garage function as a list: each automation, script and helper a row with its state, when it last ran and what it is wired to](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/list.png)

**Click a piece** and its chain lights up (everything it depends on, everything it triggers), and its panel opens
beside it: **Overview** (what it does, in sentences), **Edit**, **History** and **Uses** (everything that names it,
before you change or delete it).

![Clicking "Garage: left open" lights up its chain and opens its panel beside the board: Open in Home Assistant, Test and Turn off at the top, then Overview, Edit, History and Uses](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/focus.png)

- **Change the wiring by drawing.** Draw an arrow from one box to another to add a trigger, a condition or an action;
  the board shows what it will write first.
- **Big functions stay readable:** boxes wired alike are bundled, long arrows become connectors, and parts fold away
  as sections.
- **Lay it out your way:** left to right or top to bottom, frames and notes, boxes kept where you put them.
- **Pause** a function's automations and turn them back on as they were.

## Edit: the small changes in place

Most of looking after a home isn't writing new automations. It's changing a delay from 5 minutes to 10, nudging a
threshold, picking another light, switching off one step for a while. [Edit](docs/edit.md) does that on the board.

![Edit on "Furnace filter: count down daily": its steps as sentences, each value a field in place, a pin at the end of every line, and Try in sandbox and Save at the foot](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/edit.png)

- **Every value is a field where it's used:** times, durations, numbers, states, entities, the run mode.
- **Any step opens in Home Assistant's own editor**, in place: add, move, duplicate or delete steps without leaving.
- **Pin what you change most.** A function's own Edit is its control panel: its pinned values in groups, values
  linked so they change together, and presets ("Winter", "Guests") that set several at once.
- **Make this a setting** turns a fixed value into a helper the automation reads, so it can go on a dashboard.
- **Review** says what will change, in sentences. **Try in sandbox** runs the unsaved values. **Save** is one Undo.
- What it leaves unedited is saved back byte for byte.

## The sandbox: try it on a copy of your home

The [sandbox](docs/sandbox.md) runs a function on a copy of your states with its own clock: open the door, skip ahead
15 minutes, watch it close, step by step on the board. It is played by Home Assistant's own engine, started a second time, sealed
off, with stand-ins for your devices. Nothing is sent to the real ones.

![The sandbox beside the Garage board: what to do picked from one list, the clock under it, and a timeline of what each thing done led to, in words](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/sandbox.png)

- **Do one thing at a time:** change a state, press a remote's button, send an event or an MQTT message, report a
  Z-Wave value, run an automation as if one of its triggers fired, move the clock.
- **Move a number over time:** a temperature climbing past a threshold, with the clock moving as it goes.
- **What if:** a power cut, everyone leaving, a device that answers late or not at all.
- **Replay what really happened:** last night from your history, or one run picked in History, and how the function's
  answer compares.
- **Whole home:** add the automations outside the function that react to what it changes.
- **Step through** a run, pausing before every condition and action.
- **Save a run as a check.** It's replayed after every change to the function, and says so when it stops passing.
- It is held to Home Assistant's own core: the same scenarios are run in both and compared, step by step.

## Versions

Save a function before you change it. Each saved [version](docs/versions.md) says how it differs from now; open one in
a tab beside what's there, read what changed in plain sentences, try it in the sandbox, and make it active again.
Making a version active shows everything it will change first and puts back which automations were on and the
values of its settings. What's there now is saved first by itself, and a piece the version doesn't have is parked
(taken out of the function and turned off), not deleted, so you can always go back. It is done by the integration,
inside Home Assistant, not by a page left open.

Each function is also a [device in Home Assistant](docs/home-assistant.md): choose a version from its **Version** on a
dashboard or in an automation to make it active, **Pause** it, **Go back**, and see its **Status**, **Problem**,
**Changed since saved** and **Changes**. Actions make a version active, save one and take a snapshot from a script.

![A saved version open in a tab beside Now: a banner counts what changed since, and the Versions panel lists the saved versions, each saying how it differs from now](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/versions.png)

## What's wrong, found for you

**Problems**, on every function: rename an entity and every automation that used it quietly stops working. Home
Assistant doesn't say; the board does. Missing and unavailable entities, devices, areas, labels and actions are marked
on the board, counted on Home, and raised as a Repair in Home Assistant.

**[Home health](docs/home-health.md)**, across the whole home:

![Home health: conflicts, what can't work as written, templates, what's gone, what nothing uses, configuration and runs, each a section with what it found](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/home-health.png)

- **Conflicts:** two automations giving one light opposite orders from the same cause.
- **What can't work as written:** a state an entity is never in, an action handed the wrong kind of entity, a trigger
  ID no trigger has, an attribute the entity has never had.
- **Templates:** the usual traps (a state used as a number, a filter with no default), and templates that haven't
  been true in a week or a month.
- **Helpers nothing uses, blueprints nothing uses, runs that failed.**
- **Check every function** replays every saved check in the home, for after a Home Assistant update.

## History and Why?

![History answering "Garage: left open: why did or didn't it run?": conditions not met, condition 1 needs Garage Door to be open and it was closed](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/why.png)

- **History:** every run and change in a function, live, each run's chain lit on the board.
- **Why did or didn't it run?** Its last runs and, for each that stopped, the condition that failed and the value it
  saw.
- **Why is it on?** A change followed back through the automations that caused it, to a person, a device or a time.
- **Try again in sandbox** replays a run from History where nothing is sent.
- **Live checks on the arrows,** test buttons, monitor boxes, and Home Assistant's own traces a click away.

## Undo and snapshots

A change the board makes is one **Undo** step, and Undo says when something changed elsewhere since. Before the first
change of a session it keeps a **[snapshot](docs/snapshots.md)** of everything it can change (automations, scripts,
scenes, helpers made in the UI, labels, categories, its own data). A snapshot opens as "what changed since", and puts
back only what you tick.

## Template Studio

Templates without writing Jinja. Start from what you want to know, answer a few questions, and the
[studio](docs/template-studio.md) writes the template in Home Assistant's own idioms, with Home Assistant showing what
it gives in your home as you build it.

![Template Studio building "How long" for the garage door being open: the questions on the left, and on the right the live value from Home Assistant and the template it writes](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/studio.png)

- **Goals, not syntax:** how many are open, are any on, which ones, an average, above a line, words for states, how
  long, time until, a time window, several things at once, a sentence with values in it, an offset from sunset.
- **Saves where it belongs:** a template helper of any kind, straight into an automation or a script, or YAML for
  what only YAML can make. It reopens what it made.
- **Custom Jinja** for anything else, in Home Assistant's own template editor, with the same live value and the same
  saving.
- **Explain** reads any template you have in plain English, step by step, with each step's value in your home now and
  the traps it would fall into later.

![Explain on a night-time window template: what it gives in plain English, its value now, when it updates, and each step with its value](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/explain.png)

## Getting your home onto it

**The import** finds the systems you've already built: from how they're wired, the categories and names you already
use, the devices they share, and your Node-RED flows. Open a group to untick pieces that don't belong, rename it,
merge it with another (it offers where two may be one system, and says why), and import it. A function is a label, so
importing changes nothing but labels.

![The import listing the systems it found in a test home, each with its pieces, ready to rename, merge or import](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/import.png)

And for keeping it tidy afterwards:

- **Labels:** every label with everything that has it, labels alike by name, labels nothing has; merge and delete,
  each one Undo.
- **Replace entity / device:** a sensor swapped or a device replaced, changed everywhere it's named (automations,
  scripts, scenes, helpers, the board's own layouts and checks), shown first.
- **Recipes:** a notification builder (who gets it, how urgent, quiet hours, buttons that do things) that writes an
  ordinary script, plus door-left-open and motion-light automations.
- **Node-RED:** your flows beside the rest of a function, read only.

## On a phone, as a card, with a keyboard

![The Garage function on a phone as a list, a row's panel as a sheet over it, the toolbar along the bottom](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/phone.png)

Every page works on a phone, where a function opens as its list and panels are sheets over it. The board is also a
[dashboard card](docs/board.md#as-a-dashboard-card). Everything is reachable with a keyboard and said to a screen
reader ([accessibility](docs/accessibility.md)).

[The documentation](docs/README.md) has all of it, a page for each part, and the **?** in every panel of the board
opens the page for that part.

## It's still Home Assistant

Nothing new runs your home. Your automations stay ordinary Home Assistant automations, scripts and helpers, where
they've always been: the board reads them and opens Home Assistant's own editors. Out of the box it only adds
labels, so a function is a label. Take the board out and everything keeps running. Nothing leaves your Home
Assistant.

## Install

You need Home Assistant **2026.11.1** or newer and an administrator account (the page only appears for
administrators, because reading automation configs and changing labels needs admin rights).

### With the Marketplace

[![Open your Home Assistant instance and show this repository in the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ToolAndDieGuy&repository=functions-board&category=integration)

Or step by step:

1. Go to **Settings → Marketplace**, open **Add from link**, paste `https://github.com/ToolAndDieGuy/functions-board` and choose **Integration** as the type. Adding a link uses the Marketplace's GitHub connection; it asks you to connect if you haven't.
2. Open **Functions Board**, select **Install**, then restart Home Assistant when it asks.
3. Select **Set up**, or go to **Settings → Devices & services → Add integration → Functions Board**.

**Functions** now shows in the sidebar.

### Manually

Copy `custom_components/functions_board` into the `custom_components` folder of your configuration directory, restart Home Assistant, then add the integration as in step 3.

### Options

**Settings → Devices & services → Functions Board → Configure** chooses whether the board is available as a dashboard card, and what happens to the board's own data if you delete the integration.

### First run

[Getting started](docs/getting-started.md) walks through it.

The page opens on a short welcome. **Sort into functions** lists the systems it found; open a group to untick pieces that don't belong, rename it, merge it with another or separate it again, and import it. Or start a **New function** and build it from the board. From then on the page opens on [Home](#home).

## What it changes in your Home Assistant

It changes next to nothing by itself (below). What you ask for, it does through Home Assistant's own APIs, after showing you what will
change, and **Undo** takes it back (except tests run for real and deleting a helper that an integration set up):

- creating a function creates a label (and, when importing, files pieces with no category under one with the function's
  name); adding or removing a piece adds or removes that label; the **Labels** tool adds or takes off a label, merges
  one label into another and deletes a label nothing has;
- **Pause** turns the function's automations off and on (and **Turn off** does it for one quiet automation);
- it can delete things, edit the wiring, run tests that change your home for real, make a saved version active, and save
  what the Edit panel, the notification builder, Template Studio and the recipes make (Edit's **Make this a setting**
  makes a helper the automation reads, and sets its value when you change it).

On its own it raises a Repair when a function's automations or scripts use something that's gone, makes a device for
each function, with entities (Pause on it pauses as the board does), and after Home Assistant starts turns an automation
on or off again if it came up otherwise than a version or the board last set it.

Before the board changes anything, it keeps a **snapshot** of what it can change (automations, scripts, scenes and helpers made in the UI, labels, categories and its own data), which **Snapshots** in the left column can put back, changing only what you tick.

The sandbox, History, Why?, the problems check and Home health only read. Deleting the integration
keeps the board's own data (its functions, layouts, checks, versions and snapshots) unless its settings say to delete it
too ([removing it](docs/what-it-changes.md#removing-the-integration)). The full list:
[what it changes, and privacy](docs/what-it-changes.md).

## Privacy

The board talks to your Home Assistant and nothing else, and what it keeps stays in Home Assistant's own storage. It
has no network code of its own, adds no outside Python libraries (it uses only what comes with Home Assistant) and sends no telemetry. Every push runs checks that hold
it to that, each shown to fail when its rule is broken: [how](docs/what-it-changes.md#privacy).

## Questions

**Is this like Node-RED?** It looks a bit like it, boxes and arrows, but it does a different job. Node-RED is an
automation engine: your logic lives in its flows, and its wires carry messages. The board runs nothing; its arrows
are what it reads from Home Assistant's own automations and scripts. If you use Node-RED as well, the board can show
your flows beside the rest of a function. [More](docs/node-red.md).

**What if I take it out?** The page leaves the sidebar and your automations keep running as before. The labels it
made stay, as ordinary labels you can delete under **Settings → Areas, labels & zones → Labels**.

**Does the sandbox change anything?** No. It reads your states and what it needs to know about your devices, and plays the rest in a
process of its own that can open no connection and has none of your devices in it.

**How do I know the sandbox is right?** It is Home Assistant's own engine, of the version you have, not a copy of it. That sealing
it off changes nothing is tested too: over 200 scenarios, and a thousand random homes every week, are played there and in an ordinary Home Assistant, step
by step, and the calls and states compared. What nobody can know (what an integration's own action comes to), it says it doesn't.

**Does it work on a phone, or with a keyboard or a screen reader?** Yes to all three, and as a dashboard card:
[accessibility](docs/accessibility.md), [the card](docs/board.md#as-a-dashboard-card).

## Feedback

This is an early release (v0.39.0b16), and what would help most is hearing how it does in a real home:

- What did **Import** get right or wrong about your setup?
- Did the board show something you didn't know about your own automations (a problem, a loop, a reason one didn't
  run)?
- What did you try in the sandbox, and what couldn't it do?

[First impressions](https://github.com/ToolAndDieGuy/functions-board/issues/new?template=impressions.yml) takes a
minute and needs nothing from your setup. For questions and chat, there are
[Discussions](https://github.com/ToolAndDieGuy/functions-board/discussions). For bugs and wrong or missing arrows,
open an [issue](https://github.com/ToolAndDieGuy/functions-board/issues/new/choose): a screenshot and the
automation's YAML help a lot, and so does a diagnostics file (anonymized is fine).

## Credits

- **Design and concept:** [ToolAndDieGuy](https://github.com/ToolAndDieGuy): the idea of a functions view, from the WTH post on, and how a function should look and work.
- **Build:** Claude Opus 5.5, Anthropic's AI model, with advice from Claude Fable 5.2: the code, the tests and this documentation, from those plans, checked on a live Home Assistant along the way.

## License

[MIT](LICENSE)


Tool and Die Guy Here- I am not a coder, nor do I have any software experience. I had an idea for how Home Assistants various components should be organized and managed and I used Claude to make it real. I can't answer any questions about the code. I guided Claude through designing this. That's it. the documentation, testing, deployment, debugging, etc has all been Claude. This paragraph is the only thing I have personally typed. If the developers of Home Assistant are interested in this, they can have this project freely.
