# Functions Board

**See, change and look after what your home does, one job at a time.** Home Assistant gives you a list of automations,
a list of scripts, a list of helpers and a list of devices. But nothing in your home is a list. The garage is a door,
a timer, an auto-close switch, six automations and a script, working together. Functions Board calls that a
**function**, and gives each one a board: what it's made of, how it's wired, what it did, and what's wrong with it.

**[Try the demo in your browser](https://toolanddieguy.github.io/functions-board/)**, with nothing to install: a whole invented
home of 16 functions, 106 automations and 63 devices, on the real Home Assistant with the real board. Change
anything; reload, and it's as it was. ([Install it](#install) when you've seen enough.)

![Home: a card per function with its past two weeks, when it last ran and why it needs a look; over them, a line with what Home health found across the whole home; under them, the automations and scripts not in any function yet](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/home.png)

It's still Home Assistant. Everything the board shows is an ordinary automation, script, helper, scene or device,
right where it was, and nothing new runs your home. Take the board out and everything keeps running.

**The tour:** [Home](#1-home-every-function-at-a-glance) → [a function on its board](#2-a-function-on-its-board) →
[one piece of it](#3-one-piece-of-it), then what you can do from there: [change it](#change-it-edit) ·
[find out what happened](#find-out-what-happened-history-and-why) · [try it first](#try-it-first-the-sandbox) ·
[keep it working](#keep-it-working-checks-rules-and-compare) · [go back](#go-back-versions-undo-and-snapshots) ·
[find what's wrong](#find-whats-wrong-problems-and-home-health) · [the bigger picture](#the-bigger-picture-the-map-and-where-used) ·
[templates](#templates-without-the-jinja-template-studio) · [in Home Assistant](#from-home-assistant-itself)

## 1. Home: every function at a glance

The board opens on [Home](docs/home.md), pictured above: a card for each function, with its past two weeks, when it
last ran and how often it failed. A card that **needs a look** says why (a check that fails, a run that ended in an
error, something it uses that's gone), and that line takes you right to it. Over the cards is what's worth a look across
the whole home. Under them are the automations and scripts that aren't in a function yet, each with the function it's
wired to.

**What it's for:** you find out that the garage automation has been failing since Tuesday from the board, and not from
an open garage.

You don't build any of this by hand. **[Sort into functions](docs/import.md)** finds the systems you already have, from
how they're wired, your categories and names, and the devices they share. You look over what it found, rename or merge
or untick, and import. A function is a Home Assistant label, so importing changes labels and nothing else.

![The import listing the systems it found in a test home, each with its pieces, ready to rename, merge or import](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/import.png)

## 2. A function on its board

Click a card and the function opens on its [board](docs/board.md): every automation, script, helper and device behind that one job,
with arrows read from the configs you already have. Orange arrows trigger, blue ones change things, aqua ones
run a script, and a cross on an arrow is a check that fails right now. States are live, and a run lights up as it happens.

![The Garage function: the garage door starts a timer, the timer finishing runs "Garage: left open", which checks auto-close and calls the "Close garage" script, which closes the door. Arrows are colored by what they do; crosses on them show checks that fail right now.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/board.png)

**What it's for:** seeing in ten seconds what would take ten open tabs. What sets this off? What else touches that
light? Why are there two timers? The answer is where the arrows go.

- **It lays itself out,** left to right or top to bottom, and stays readable when it's big: boxes wired alike are
  [bundled, long arrows become connectors, and parts fold away](docs/big-functions.md).
- **You can build on it.** [Add](docs/building.md) an automation, a script or a helper in Home Assistant's own
  editors, or draw an arrow from one box to another to add a trigger, a condition or an action. Recipes write the common ones for you: a
  motion light, a door left open, a notification with quiet hours and buttons.
- **Pause** turns the whole function off for a while, and back on just as it was.

**The same function as a list** is one click away: each piece in a row with its state, when it last ran, and a sentence
on what it's wired to. It's the quicker read for a function of fifty pieces, and what a phone opens on.

![The Garage function as a list: each automation, script and helper a row with its state, when it last ran and what it is wired to](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/list.png)

## 3. One piece of it

Click a box and its chain lights up, everything it depends on and everything it sets off, and its panel opens beside
the board: **Overview** says what it does in sentences, **Edit** has its values, **History** its runs, and **Uses**
everything that names it, for before you rename or delete it.

![Clicking "Garage: left open" lights up its chain and opens its panel beside the board: Open in Home Assistant, Test and Turn off at the top, then Overview, Edit, History and Uses](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/focus.png)

## Change it: Edit

Looking after a home is mostly small changes: 5 minutes to 10, another light, a step switched off for a while.
[Edit](docs/edit.md) puts those values in sentences you can type into, for one automation or for the whole function.

![Edit on "Furnace filter: count down daily": its steps as sentences, each value a field in place, a pin at the end of every line, and Try in sandbox and Deploy at the foot](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/edit.png)

- **Any step opens in Home Assistant's own editor,** in place, and steps can be added, moved and deleted there.
- **Pin what you change most,** link values that belong together, and save presets ("Winter", "Guests") that set
  several at once.
- **Make this a setting** turns a fixed value into a helper, so it can go on a dashboard.
- **Nothing is live until you press Deploy.** Until then your changes are kept with the function, it says what would come of
  them, and the sandbox runs with them. After, it's one **Undo**.

## Find out what happened: History and Why?

[History](docs/debugging.md) is everything that happened in a function, in one timeline: states, runs, edits, and what each run
led to, lit on the board. **Why did or didn't it run?** names the condition that stopped it and the value it saw. **Why is it
on?** follows a change back through the automations that caused it, to a person, a device or a time.

![History answering "Garage: left open: why did or didn't it run?": conditions not met, condition 1 needs Garage Door to be open and it was closed](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/why.png)

**What it's for:** "the porch light was on at 3 in the morning", answered.

## Try it first: the sandbox

The [sandbox](docs/sandbox.md) is a copy of your home's states with a clock of its own. Open the garage door in it, skip ahead ten minutes,
and watch the door close, step by step on the board, while the real one stays shut.

![The sandbox on the Garage board: auto-close turned on and the door opened in the sandbox only, then the clock moved on to the timer finishing. Each step lights up on the board in turn: the timer starts, "Garage: left open" runs, auto-close is checked, "Close garage" closes the door.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/sandbox.gif)

- **Do anything:** change a state, press a remote's button, send an event or a message, have everyone leave, cut the
  power, make a device answer late.
- **Replay what really happened,** last night, say, or one run from History.
- **Explore** goes looking by itself for what nobody thought of trying: a piece that never gets to run, a way to break a rule,
  two automations that pull one thing two ways.

The sandbox runs on Home Assistant's own engine, using the copy already installed on your system. It is started a second time, sealed off,
with stand-ins for your devices. When something can't be known there, it says so and doesn't guess.

## Keep it working: checks, rules and Compare

- **[Saved checks](docs/testing.md):** keep a run from the sandbox, and it's played again after every change to the function.
  You hear about it when it stops passing.
- **[Rules](docs/rules.md):** what must always hold ("the garage door is never open for more than an hour"), whatever happens.
- **[Compare](docs/compare.md):** edits you haven't deployed, held against your checks and against what really happened in the past
  days: what it would newly break, what it would fix, and what stays the same.

**What it's for:** changing one automation without breaking the three that count on it, and running every check in the home after a Home
Assistant update.

## Go back: Versions, Undo and Snapshots

- **[Versions](docs/versions.md)** of a function. Each says in plain sentences how it differs from now. Open one beside what's there,
  try it in the sandbox, and make it active again. What's there now is saved first.
- **Undo** for every change the board makes. It tells you when something changed elsewhere since.
- **[Snapshots](docs/snapshots.md)** of everything the board can change, across the home, kept before the first change. One opens as
  "what changed since", and puts back only what you tick.

![A saved version open in a tab beside Now: a banner counts what changed since, and the Versions panel lists the saved versions, each saying how it differs from now](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/versions.png)

## Find what's wrong: Problems and Home health

Rename an entity, and every automation that used it quietly stops working. [Problems](docs/problems.md) marks what's missing or
unavailable on the board, on Home, and as a Repair in Home Assistant. [Home health](docs/home-health.md) looks across the
whole home: two automations giving one light opposite orders, a state an entity is never in, a template that hasn't been true in a month, helpers nothing
uses, an automation that isn't running as it usually does.

![Home health: conflicts, what can't work as written, templates, what's gone, what nothing uses, configuration and runs, each a section with what it found](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/home-health.png)

**[Replace entity / device](docs/replace.md)** is the other half: a sensor swapped for a new one, changed everywhere it's named, with
every change shown first.

## The bigger picture: the Map and Where used

The [Map](docs/map.md) shows your functions and how they depend on each other: which one sets the away switch, and which five go by it.
Pick an entity to see everything that would feel a change to it. **[Where used](docs/where-used.md)** is the same question for one thing, and
**[Labels](docs/labels.md)** keeps the labels themselves in order. If you use Node-RED as well, [your flows](docs/node-red.md) show beside
the rest of a function, read only.

## Templates without the Jinja: Template Studio

Start from what you want to know ("how long has it been open?", "how many windows are open?"), answer a few questions, and the
[studio](docs/template-studio.md) writes the template, with its value in your home as you build it. It saves as a helper or straight into an
automation. **Explain** goes the other way: any template you have, step by step in plain English, with the traps in it.

![Template Studio building "How long" for the garage door being open: the questions on the left, and on the right the live value from Home Assistant and the template it writes](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/studio.png)

## From Home Assistant itself

Each function is also a [device in Home Assistant](docs/home-assistant.md). Pick its **Version** from a dashboard or in an automation
(a winter one and a summer one, say), **Pause** it, and see its **Status**, **Problem** and **Changes**. Actions and
[blueprints](docs/blueprints.md) do the same from a script.

## On a phone, as a card, with a keyboard

![The Garage function on a phone as a list, a row's panel as a sheet over it, the toolbar along the bottom](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/phone.png)

Every page works on a phone, with panels as sheets over it. The board is also a
[dashboard card](docs/board.md#as-a-dashboard-card), and everything is reachable with a keyboard and said to a screen
reader ([accessibility](docs/accessibility.md)).

[The documentation](docs/README.md) has a page for each part, and the **?** in every panel of the board opens the one
for that part. New to it? [One problem, start to finish](docs/worked-example.md) goes through most of it.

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

The page opens on a short welcome. **Sort into functions** lists the systems it found; open a group to untick pieces that don't belong, rename it, merge it with another or separate it again, and import it. Or start a **New function** and build it from the board. From then on the page opens on [Home](#1-home-every-function-at-a-glance).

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

**Is the demo the real thing?** Yes: Home Assistant's own core, and this integration, running in your browser. Only the home is
invented. It downloads about 40 MB the first time. [How it's made](demo/README.md).

**Does the sandbox change anything?** No. It reads your states and what it needs to know about your devices, and plays the rest in a
process of its own that can open no connection and has none of your devices in it.

**How do I know the sandbox is right?** It is Home Assistant's own engine, of the version you have, not a copy of it. That sealing
it off changes nothing is tested too: over 200 scenarios, and a thousand random homes every week, are played there and in an ordinary Home Assistant, step
by step, and the calls and states compared. What nobody can know (what an integration's own action comes to), it says it doesn't.

**Does it work on a phone, or with a keyboard or a screen reader?** Yes to all three, and as a dashboard card:
[accessibility](docs/accessibility.md), [the card](docs/board.md#as-a-dashboard-card).

## Feedback

This is an early release (v0.39.2b3), and what would help most is hearing how it does in a real home:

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

This is an AI-built project, and says so plainly.

- **Built by Claude,** Anthropic's AI model (Opus 5.5 and 5.6, with advice from Fable 5.2): the code, the tests, the demo and this
  documentation, checked on a live Home Assistant along the way.
- **Design and concept:** [ToolAndDieGuy](https://github.com/ToolAndDieGuy): the idea of a functions view, from the WTH post on, and how a function should look and work.
- **[Home Assistant](https://www.home-assistant.io/):** The sandbox runs on Home Assistant's own engine, using the copy already installed on your system. Home Assistant is licensed under Apache 2.0. Functions Board is an independent project and isn't affiliated with or endorsed by Home Assistant. The [demo](demo/README.md) includes Home Assistant's core and frontend, unchanged, with their license.

## License

Functions Board is free to use, change and share, for anything, under the [MIT license](LICENSE). It comes with no warranty: you
use it at your own risk.


Tool and Die Guy Here- I am not a coder, nor do I have any software experience. I had an idea for how Home Assistants various components should be organized and managed and I used Claude to make it real. I can't answer any questions about the code. I guided Claude through designing this. That's it. the documentation, testing, deployment, debugging, etc has all been Claude. This paragraph is the only thing I have personally typed. If the developers of Home Assistant are interested in this, they can have this project freely.
