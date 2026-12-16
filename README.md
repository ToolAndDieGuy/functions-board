# Functions Board

## What it is

Home Assistant gives you a list of automations, a list of scripts, a list of helpers and a list of devices. But
nothing in your home is a list: the garage is a door, a timer, an auto-close switch, two automations and a script,
working together. Functions Board calls that a **function**, and gives each one its own board, wired together from
the configs you already have. Then it does what Home Assistant can't: shows you what's broken, lets you try a change
on a copy of your home before it touches the real one, keeps versions you can go back to, and builds templates from
plain questions.

Nothing new runs your home. Everything on a board is an ordinary Home Assistant automation, script, helper or device,
right where it was (more in [It's still Home Assistant](#its-still-home-assistant)).

## The board

**One board per job.** Every automation, script, helper and device behind a function, with arrows for what sets off,
checks, changes and runs what: orange arrows set things off, blue ones change things, aqua ones run a script, and a
cross on an arrow is a check that fails right now.

![The Garage function: the garage door starts a timer, the timer finishing runs "Garage: left open", which checks auto-close and calls the "Close garage" script, which closes the door. Arrows are colored by what they do; crosses on them show checks that fail right now.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/board.png)

**Click a box to follow its chain.** Everything it depends on and everything it sets off lights up, and a panel opens
beside the board on that box: what you can do with it, starting with **Edit** in Home Assistant's own editor, and
what it does, its values, its history and what uses it as tabs.

![Clicking "Garage: left open" lights up its chain and opens its panel beside the board: Open in Home Assistant, Turn off and Test at the top, then Overview, Edit, History and Uses](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/focus.png)

- **Change the wiring by drawing.** Draw an arrow from one box to another to add a trigger, a condition or an action;
  the board shows what it will write first, and **Undo** takes it back.
- **Lay it out your way:** left to right or top to bottom, frames and notes, boxes kept where you put them.
- **On a phone, as a dashboard card, and with a keyboard or a screen reader.**

![Drawing an arrow from Garage auto-close to "Garage: left open": the board offers what it can add, such as a trigger for auto-close turning on](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/connect.png)

## The sandbox

Try a function without touching your home. The [sandbox](docs/sandbox.md) runs it on a copy of your states with its
own clock: open the door, skip ahead 15 minutes, watch it close, step by step on the board. Templates are worked out
by Home Assistant itself, from the sandbox's states. Nothing is sent to your devices.

![The sandbox on the Garage board: auto-close turned on and the door opened in the sandbox only, then the clock moved on to the timer finishing. Each step lights up on the board in turn: the timer starts, "Garage: left open" runs, auto-close is checked, "Close garage" closes the door.](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/sandbox.gif)

- **Change anything** a function reads, press a remote's buttons, send an MQTT message, report a Z-Wave value or fire
  an event.
- **Run an automation** as if one of its triggers fired, with or without its conditions.
- **What if:** a power cut (what the automations read goes unavailable), or a device that answers late.
- **Replay last night** from your history and see how it compares with what really happened.
- **Whole home:** add the automations outside the function that react to what it changes.
- **Step through** a run, pausing before every condition and action.
- **Save a run as a check.** It's replayed after every change to the function, and turns red if it stops passing.

## Version control

Save a function before you change it. Open a saved version in a tab beside what's there now, read what changed in
plain sentences, try it in the sandbox, and make it active again. Making an old version active shows everything it
will write first, turns off or deletes what was added since (you choose), and can save what's there now first, so
you can always go back.

![A saved version, "Reminder only", open in a tab beside Now (active): a banner says it's not active and counts what changed since, and the Versions drawer lists the saved versions, each with Open, Try in sandbox, Restore, edit and delete](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/versions.png)

## Template Studio

Templates without writing Jinja. Start from what you want to know, answer a few questions, and the studio writes the
template in Home Assistant's own idioms, with Home Assistant showing what it gives in your home as you build it.

![Template Studio building "How long" for the garage door being open: the questions on the left, and on the right the live value from Home Assistant and the template it writes](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/studio.png)

- **Guided goals:** how many (windows open, lights on); yes or no (any, all or none); which ones, by name; a number
  (average, lowest, highest, sum); above or below a line; words for states; how long something has been in a state;
  time until a date; a time window (overnight, weekdays, weekends, months, or between sunrise and sunset); several
  conditions (nested AND/OR); a sentence with values in it; an offset from sunrise or sunset; remembering when
  something happens.
- **And more:** math between two sensors (watts from volts and amps, a percentage), sets filtered by an attribute,
  all but some entities, which one is the coldest or has the lowest battery, values from JSON, daily minimum and
  maximum, counters, and custom triggers.
- **Saves where it belongs:** a template helper (a sensor or a yes/no sensor; a switch, light, lock, cover, fan,
  number, select or button you control; an alarm panel, vacuum, weather, image or event), straight into an automation
  or a script, or YAML for what only YAML can make. It reopens what it made, YAML helpers included.
- **Custom Jinja** for anything else, with the same live value, checks for the usual traps, and the same saving.
- **Explain** walks through any template you have, step by step in plain English, with each step's value in your home
  now. **Try in Sandbox** tries an unsaved template in the function's sandbox.

![Explain on a night-time window template: what it gives in plain English, its value now, when it updates, and each step with its value](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/explain.png)

![Template Studio on a phone: an offset from sunset, with Home Assistant's live value kept at the top](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/studio-phone.png)

## Import

The import finds the systems you've already built: from how they're wired, the categories and names you already use,
the devices they share, and your Node-RED flows. Open a group to untick pieces that don't belong, rename it, merge it
with another (it offers where two may be one system, and says why) or separate it again, and import it.

![The import listing the systems it found in a test home, each with its pieces, ready to rename, merge or import](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/import.png)

## Debugging

- **Why didn't it run?** Select an automation with History open and it lists its last runs and, for each one that stopped,
  the condition that failed and the value it saw.
- **What caused each step:** a run's chain lit on the board, with what set off each part.
- **Live checks on the arrows:** a cross on every condition that would fail right now.
- **Tests and monitors:** a test button that sets a state (simulated, or for real in Full manager), and a monitor box
  that lists the events it hears.
- **Watch triggers** on any automation, with its **Traces** a click away.

![History answering "Garage: left open: why did or didn't it run?": conditions not met, Garage Door is open (it was closed, needs open)](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/why.png)

## Everything else

1. **Problems, found for you.** Rename an entity and every automation that used it quietly stops working; Home
   Assistant doesn't say, the board does. Missing or unavailable entities, devices, areas, labels and actions are
   marked on the board and counted in the list, and anything that's gone is raised as a Repair in Home Assistant.
   Automations that never run, or haven't in a long time, are listed too.
2. **Where used:** everything that names an entity, script or helper, or reaches it through an area, floor, label or
   device, before you change or delete it.
3. **Recipes:** a notification builder (who gets it, how urgent, quiet hours, buttons that do things) that writes an
   ordinary script, plus door-left-open and motion-light automations.
4. **Pause** all of a function's automations, and turn them back on, from the board.
5. **Node-RED:** your flows beside the rest of a function, read only.
6. **Diagnostics** you choose to anonymize, every time, for bug reports.

![The Garage function on a phone as a list, a row's panel as a sheet over it, the toolbar along the bottom](https://raw.githubusercontent.com/ToolAndDieGuy/functions-board/main/docs/images/phone.png)

[The documentation](docs/README.md) has all of it, a page for each part, and the **?** in every panel of the board
opens the page for that part.

## It's still Home Assistant

Nothing new runs your home. Your automations stay ordinary Home Assistant automations, scripts and helpers, where
they've always been: the board reads them and opens Home Assistant's own editors. Out of the box it only adds
labels, so a function is a label. Take the board out and everything keeps running. Nothing leaves your Home
Assistant.

## Install

You need Home Assistant **2026.11** or newer and an administrator account (the page only appears for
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

**Settings → Devices & services → Functions Board → Configure** chooses what the board may change (**Organize only** or **Full manager**) and whether the board is available as a dashboard card.

### First run

[Getting started](docs/getting-started.md) walks through it.

The page opens on a short welcome. **Import from my setup** lists the systems it found; open a group to untick pieces that don't belong, rename it, merge it with another (the import offers where two may be one system, and says why) or separate it again, and import it. Or start a **New function** and build it from the board.

## What it changes in your Home Assistant

The integration starts in **Organize only** mode. Creating a function creates a label (and, when importing, files
pieces with no category under one with the function's name); adding or removing a piece adds or removes that label;
the **Labels** tool adds or takes off a label, merges one label into another and deletes a label nothing has;
**Pause** turns the function's automations off and on (and **Turn off** does it for one quiet automation). It never
edits or deletes automations, scripts, helpers or devices. It raises a Repair when a function's automations or scripts use something
that's gone.

**Full manager**, an option in the integration's settings, also lets the board delete things, edit the wiring, run
tests that change your home for real, make a saved version active, and save what the Edit panel, the notification builder,
Template Studio and the recipes make (Edit's **Make this a setting** makes a helper the automation reads, and sets its value
when you change it), always through Home Assistant's own APIs. Every change is shown before it happens, and **Undo** takes it back,
except tests and deleting a helper that an integration set up.

Before the board changes anything, it keeps a **snapshot** of what it can change (automations, scripts, scenes and helpers made in the UI, labels, categories and its own data), which **Snapshots** in the list's tools can put back, changing only what you tick.

In either mode, the sandbox, History, Why?, the problems check and Home health only read. The full list:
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

**Does the sandbox change anything?** No. It reads (your states, and what it needs to know about your devices) and
asks Home Assistant to render templates. It never calls a service, fires an event or sets a state.

**Does it work on a phone, or with a keyboard or a screen reader?** Yes to all three, and as a dashboard card:
[accessibility](docs/accessibility.md), [the card](docs/board.md#as-a-dashboard-card).

## Feedback

This is an early release (v0.37.0rc1), and what would help most is hearing how it does in a real home:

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
