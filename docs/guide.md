# Functions Board: the guide

Everything the board does, feature by feature. The [README](../README.md) has the short version and how to install it; the [sandbox](sandbox.md) has a page of its own, and so does [what it changes in your Home Assistant, and privacy](what-it-changes.md).

## Where things are

- **The function list** (left): your functions, a search for anything in them, **+** for a new function. At its foot, **Tools**: Template Studio, Replace entity / device, the Import manager, and Help and diagnostics (what the board changes, and the diagnostics file), with the board's mode (Organize only or Full manager) and a link to change it.
- **A function's header**: its name, the mode when it's Organize only, and **⋮** (edit its name, icon and color, hide it, delete it). Then the toolbar:
  - **Add**: an automation, a script, a helper, a template helper (Template Studio), existing automations, scripts and helpers, or something from a recipe.
  - **Undo** and **Redo**.
  - **Layout**: a frame, a note, auto-arrange, which way the function flows, and what the arrows light up.
  - **Runs**, **Debug**, **Sandbox** and **Versions**, and **Pause** (turn the function's automations off until you resume them).
- **On a narrow screen** (a phone, a tablet, a small dashboard column) the list opens from the list button and closes when you pick a function, and the toolbar is a bar along the bottom.
- **The Key** (bottom left) explains the arrows and marks; it starts closed and remembers what you chose.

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

- **One board per function.** A function is a Home Assistant label. Everything carrying it is on the board, and still lives in its usual place under Settings.
- **Arrows read from your configs:** what triggers each automation, what it checks, what it changes and which scripts it runs, including area, floor and label targets, purpose-specific triggers (a light turning on, a door opening), what template and other derived helpers read, scenes and groups (the box says how many things a scene sets or a group holds, without an arrow to each), and the buttons on a notification with the automations that answer them. Blueprint automations are read as Home Assistant fills them in. Real loops (an automation whose own effects can set it off again) are marked.
- **Laid out for you:** arrows are colored by what they do (orange sets something off, blue changes it, aqua runs a script) and run square-cornered from left to right in their own lanes, never alongside each other, from three points on each side of a box. Lines that share a point branch off it at a dot; point at a box (or select it) and its arrows are traced end to end through the shared line while the others fade; lines that cross without meeting hop over each other; arrows running back carry arrowheads along the way. A function flows left to right, or top to bottom if you choose. Boxes line up with what they connect to, separate chains are packed together, and **Auto-arrange** lays out a function again at any time, and runs on every import; **Keep in place** in a box's bar leaves that box where you put it, and Undo puts your own arrangement back. **Arrows → Style → Curved arrows** brings back curved arrows.
- **Bundles:** boxes wired exactly alike (thirty settings read by one flow, say) sit together in a tray and share one arrow, marked with how many it stands for. See [Big functions](#big-functions-bundles-lookup-tables-connectors-and-sections).
- **Click a box** to light up its chain; **Layout → Arrows…** chooses how far (upstream, downstream, both) and which kinds of arrow show. A selected box's bar has what you use most: **Edit** (Home Assistant's own editor, or a helper's settings, without leaving the board), **Tune** (see [Tuning](#tuning-an-automation)), **Runs** for an automation or script (its own runs) or **History** for anything else, and **More** with the rest, only what applies to that box: its traces, Where used, explaining its template (when it has one), watching its triggers, testing it, turning it off, Replace, keeping it in place, taking it out of the function, and Delete. A double-click or Enter on a box is Edit. Opening a UI-made automation, script or scene in Home Assistant's editor starts a **Before a change** snapshot in the background (if the session has none yet, without making the editor wait), and in Full manager mode saves made in that editor session coalesce into a single **Undo** step on the board's toolbar. A click on the board's empty space closes the panel open beside it (Home Assistant's editor, a sandbox and the debugger stay open, so nothing is lost).
- **Live:** states on every box, runs pulse as they happen, last-run failures and unavailable entities are flagged, and **Runs** lists every run in the function; picking one lights the arrows it actually used.
- **Import** finds the functions already in your setup. It traces every automation and script (and your Node-RED flows, while the board reads them) and groups the ones that trigger, change or call each other, start from the same device, or are named as one system, with the categories you already use, and shows what is left over. Where two groups may be one system it offers to merge them and says why; a merged group shows what it's made from and can be separated again, so you decide where one system ends. Import them all or one at a time, start from labels you already have, or pick items by hand.
- **Build from the board:** new automations, scripts and helpers open in Home Assistant's editors and land in the function by themselves.
- **Notification builder:** pick who gets a notification (people, only when they're away, phones, speakers), how urgent it is, quiet hours, and up to three buttons with what each does. It writes an ordinary Home Assistant script, and opens it in the builder again until you edit it by hand (see [Notifications](#notifications)).
- **Frames and notes** to annotate a system (click a frame's title or border to select it and resize from any corner or side, toggle **Move frame alone** or hold **Alt** while dragging to move it without its contents, **Arrange inside** to lay
out just its boxes, or resize with **Shift+Arrow**; Auto-arrange keeps every framed box inside its frame), **Pause** to turn a function's automations off while you work on it, **Undo** for everything the board changes, and **Find** for anything in any function.
- **Developer tools:**
  - The **debugger** shows what happened in the function in the last 15 minutes and from then on, with what caused each step; picking a step lights the chain that led to it. Selecting an automation says why it did or didn't run, down to the condition that failed.
  - **Live checks** put a tick or a cross on each check arrow, and hovering an arrow that comes from a template shows its value now.
  - **Watch triggers** pulses an automation's trigger arrows whenever one would fire, without running it. With Pause, that's a dry run.
  - **Monitor boxes** list the last events of one type, or MQTT messages on a topic, while the function is open.
  - The **sandbox** runs the function on a copy of its states, with its own clock: set a state, fire an event or run an automation, and watch what the function would do played on the board step by step, without anything changing in your home. Works in either mode. All of it: [the sandbox](sandbox.md).
  - **Saved checks:** keep a sandbox run, with what should come of it, as a check that's replayed after every change to the function. If it stops passing, it shows up as a problem.
  - **Tests** (Full manager only) change a helper, simulate a state, fire an event, send a notification, or run an automation or script. A test can be kept on the board as a button.
- **Problems:** the board finds what each function's automations and scripts point at that isn't there or can't work (an entity renamed or removed, a device or area that's gone, an action whose integration isn't set up), counts them on the list and marks them on the board. Home Assistant itself doesn't warn about these.
- **Versions:** save a function as it is, with a name and a description, open a saved version in a tab beside what's there now, try it in the sandbox, and make it the active one (Full manager). A saved version changes only when you save over it on purpose.
- **Arrow editor** (Full manager only): drag from a box's dots (or from one box) onto another to add a trigger, a check, an action or a script call, chosen from Home Assistant's own lists. The YAML is shown and checked before it's saved. Click an arrow to remove what it stands for.
- **Node-RED flows** (off until you switch them on in **Layout → Show**): each wired group in a flow is a box, with arrows to what it triggers on, reads, changes and runs.
- Works with the keyboard and screen readers, on a phone, and as a dashboard card. The board's text is kept in one table per language, so it can be translated (see [Translating](#translating)).

## A tour

The screenshots come from the demo setup the tests run on: a garage door that starts a timer, an automation that closes the door when the timer runs out while it's still open, and a furnace filter countdown.

**Click a box to follow its chain.** Everything it depends on and everything it sets off lights up, and its bar holds what you can do with it: edit it, see its traces, turn it off, test it, watch its triggers, keep it in place through Auto-arrange, or draw an arrow from it.

![Clicking "Garage: left open" lights up its chain, with a bar of actions above it: Edit, Traces, Turn off, Remove, Delete, Keep in place, Test, Watch triggers and Connect](images/focus.png)

**The Arrows menu** chooses how far a selection lights up (its chain, upstream, downstream or both, up to a number of steps), which kinds of arrow show, square-cornered or curved arrows, and the live check marks.

![The Arrows menu open over the Garage board](images/arrows.png)

<table>
<tr>
<td width="44%" valign="top"><b>The Key</b> says what each color, line, dot, outline and mark means, and only that: what the board shows (outside items, suggestions, Node-RED flows) is switched in **Layout → Show**.<br><br><img src="images/key.png" alt="The Key: arrow colors and styles for triggers, checks, changes, script calls, helper inputs, loops and test buttons, then outlines and state marks"></td>
<td width="56%" valign="top"><b>A function's menu</b> renames it, hides it from the board, or deletes it, with or without its automations, scripts and helpers (Full manager).<br><br><img src="images/menu.png" alt="The menu of the Garage function: Edit name, icon, color; Hide from board; Delete function; Delete function and its items"></td>
</tr>
</table>

## Tuning an automation

Most of looking after a home isn't writing new automations. It's changing a delay from 5 minutes to 10, nudging a
threshold, making a timer longer, or switching off one step for a while, and wanting to know what that does before
it's live. **Tune** on a box's bar opens the **Tune panel** beside the board.

It opens on what you change most, with the rest a click away:
- **At the top:** its name, whether it's on (or read only), **Edit in Home Assistant** (its editor, or a helper's
  settings) and **Runs** (an automation's or script's own runs; **History** for a helper).
- **Pinned values** first, each with its label and, under it, the step it's in ("Movement Backyard turns off"). With
  nothing pinned yet, Tune shows the **values worth tuning** it finds: the times, durations and numbers of its steps
  (a blueprint's inputs, a helper's settings), and **Configure** to choose your own.
- **More values** (folded): every other value, each once, with the settings (name, description, what happens if it's
  started again while running) under their own heading.
- **What it does** (folded): When (its triggers), Only if (its conditions), Then (its actions), as sentences, with
  what's inside an if, a choose, a repeat or a parallel step indented under it, and **a switch on every step** to turn
  it off (and on again) without deleting it. Point at a step and the box it names lights up on the board. A template
  has **Explain** (Template Studio); a step naming something that's gone has **Replace…**. Tune remembers which parts
  you leave open.

The values it can tune: how long a trigger or condition must hold (*For*), a delay, how long a wait gives up after,
above and below, the state it turns to or from, a time, the numbers a service is given (a brightness, a temperature),
how many times a repeat runs, and its settings. Each value is written back the way it was written: a delay of
`00:05:00` stays that form, `{ minutes: 5 }` stays a mapping. **A blueprint automation** is tuned by its inputs, each
with the blueprint's own picker. **A helper** made in the UI: its settings, as in its Home Assistant dialog: a timer's
duration, a number's minimum, maximum, step and how it's shown, a counter's start, step and limits, a select's options,
a text's length and pattern, a date and time's parts.

**Configure** chooses what's pinned: **Pin** any value, put the pinned ones in the order you want with the arrows,
give one a name of its own ("Porch stays lit" for *Wait*), **Unpin** one, or **Unpin all** to go back to the values
worth tuning. Each change is kept at once and is a step for the toolbar's **Undo**. Pins belong to the function, so
everyone using the board sees the same ones, in the same order and with the same names. A pin follows its step by what
the step is (its name, or what kind of step it is and what it acts on), so it stays on the right value when steps are
added or moved and values change. Two steps exactly alike can't be pinned apart until you give them names.

**Tune in the toolbar** is the function's **control panel**: its pinned values, from all its automations, scripts and
helpers together, in their order and with their names, each with its step under it. Change what you need, try it,
save. Its **Configure** lays the panel out (it belongs to the function, so everyone sees the same, and each change is a
step for the toolbar's **Undo**):
- **Add values** pins values from any part of the function, without opening each box.
- **Groups** of your own (Evenings, Away, Safety…), in your order, each value in one. With no groups, values show under
  the part they're in. **Group by sections** makes a group for each of the board's sections.
- **Linked** values: a value that should always match another one (the same delay written in three automations) is
  linked to it, and the panel shows them as one control that sets every place, each written the way it was ("00:10:00",
  `minutes: 10`, 600). Only values of the same kind link (a duration with a duration, a choice with the same choices).
  When linked values differ, the control says **Out of step**, lists each value, and offers **Make them all …**.

**Presets** are named sets of the panel's values, such as Summer and Winter. **Save as preset…** keeps the values
shown. A preset's menu has **Apply** (its values become your unsaved changes, so you can review them, try them in the
sandbox and then Save, as one step for the toolbar's **Undo** named for the preset), **Update to the values shown**,
**Rename** and **Delete**. A preset that matches what's shown is marked. A preset is the board's: what it saves into
Home Assistant is plain values in your automations, so your home works the same without the board.

**Make this a setting** (the knob beside a value, Full manager) moves a fixed value into a helper of its own that the
automation reads, so you can change it from Tune, a dashboard or another automation without editing the automation.
It's offered only where Home Assistant can read a helper: a duration (a trigger's or condition's **for**, a **delay**, a
wait's **timeout**, kept in minutes or seconds), a numeric_state's **above** or **below**, a time trigger's **at** or a
time condition's **after** or **before**, a repeat's **count**, and a number in an action's data. Not a state trigger's
**to** or **from** (Home Assistant takes no helper there), and not a blueprint's inputs. You choose the helper's name
and, for a number, its range; **Try in sandbox** runs the function with the helper in place first. Where Home Assistant
names the helper directly, it does (`above: input_number.porch_threshold`); elsewhere it reads it with a template that
falls back to the old value if the helper can't be read, so the automation goes on as before. A linked value becomes
one helper that every place reads. The helper is labelled with the function, and one **Undo** takes it all back.

A setting shows in Tune as its helper's value, marked **Live**: change it and let go, and it's set at once in your home,
as a dashboard would (each change a step for **Undo**). **Make it fixed again** writes the helper's value back into the
automation; if nothing else uses the helper, the board offers to delete it.

Wherever you tune:
- **Review** (the count of changes beside Save) lists what changes, in words: "Motion stops · For: 5 min → 10 min",
  "Garage door is closed: switched off", and what else uses what you changed ("Garage open timer is also used by
  Porch light at night"), so a helper changed for one automation doesn't surprise another.
- **Try in sandbox** runs the function with your changes in place of what's saved (a blueprint filled in by Home
  Assistant, a helper's settings as its state), so you can see what it would do before anything changes in your home.
  The ← in the sandbox comes back to your changes.
- **Save** (Full manager) writes only what you changed: every other step and key is saved exactly as it was read,
  including ones the board doesn't know. Several parts saved together are one step for the toolbar's **Undo**, and the
  snapshot before the session's first change is taken as for any other change. If something changed somewhere else
  since you opened it (Home Assistant's editor, another board), Save is off and says so, rather than writing over that
  change.
- Closing the panel with changes not saved keeps them (it says so, with a way back) until you save or discard them. A
  click on the board beside it doesn't close it while you have changes: it says so, and ✕ still closes it.

One set up in YAML is shown as it is, and changed in its file. The panel never adds, moves or deletes steps, and
there's no YAML editing in it: that's Home Assistant's editor's job, and **Edit in Home Assistant** at the top of a
part's panel (or **Edit** on its box) takes you there.

## Debugging

**The debugger** lists what happened in the function, with what caused each step: here a test set the garage door to open, which ran "Garage: start open timer", which started the timer. Picking a row lights up the chain that led to it, one step at a time. It starts from the last 15 minutes; **From the last** at its top reads 1, 6 or 24 hours back instead, and the board keeps your choice.

![The Debug panel beside the board: a simulated state, the run it set off and the timer it started, with the chain lit on the board and a bar to replay it](images/debug.png)

**Why didn't it run?** With the debugger open, selecting an automation lists its last runs and, for each one that stopped, the condition that failed and the value it saw.

![The Debug panel answering "Garage: left open: why did or didn't it run?": conditions not met, Garage Door is open (it was closed, needs open)](images/why.png)

**Why is it on?** A box's **More** asks it of anything with a state ("Why is it open?"), or "What started it?" of an automation or script. The drawer lists its changes (or runs) of the last 24 hours from Home Assistant's logbook, newest first, and follows the one you pick back through what caused it, newest first: the hall lamp turned on, by the run of "Lamp follows motion", started by the hall motion sensor changing to detected, which its own device did. The chain ends at a person (and what they did: `cover.open_cover` from the app, say), a device or integration (a switch pressed, a sensor reporting), a time, or an event, and it goes across functions and as far back as the logbook keeps. Each run says whether Home Assistant still keeps its trace (the last few runs): when it does, **Its trace** opens it at that very run; when it doesn't, the run is still named, from the logbook. **Light it up on the board** plays the chain on the function you have open, as far as its steps are boxes there, and a step in another function opens it there. It only reads.

## Problems

Rename or remove an entity, and Home Assistant leaves every automation that used it pointing at nothing. Nothing warns you; the automation just stops doing its job. The board checks what each function's automations and scripts point at:

While no board is open, Home Assistant's **Repairs** carry the worst of it: a function whose automations or scripts use an entity, device, area, floor or label that's gone gets a Repair listing what and where. It's made from what Home Assistant itself says each automation and script uses, leaves out automations that are turned off (they may be off on purpose) and what you've dismissed on the board, and goes away by itself once nothing is missing.

- **Red** stops something working: an entity that doesn't exist (renamed or removed?), one no integration provides any more, a device, area, floor or label that's gone, an action whose integration isn't set up, an automation that couldn't be set up.
- **Amber** may be on purpose: something unavailable or disabled, an automation that's turned off (not while the function is paused), a state trigger that starts both ways (From lists two or more states and there's no To, so `from: [off, on]` starts on the stove turning on and again on it turning off), and two of its automations that start from the same thing and pull one device two ways (one turns the light on and the other turns it off, both when motion is detected; one opens the door and the other closes it, both at 07:00). Two automations turning a light on and off from different causes (motion detected, motion cleared) is the usual pattern and isn't one. Their conditions may keep them apart: then dismiss it.

Each function in the list shows how many it has, the header's **problems** chip opens the list (what each one is in, **Show** it on the board, **Edit** the automation), and the boxes and arrows involved are marked. It only reads, and it keeps up as states and configs change. Problems is about the function in front of you; what's worth a look across the whole home is in [Home health](#home-health), linked at the bottom of the list.

A problem you know about (a device that's unplugged for the winter) can be **dismissed**: it leaves the count, the list's badge and the marks on the board, and goes under **Dismissed** in the header, where **Bring back** returns it. Dismissals are kept with the function and shared between administrators. One is forgotten once its problem has been gone for a day, so if the problem comes back later, it shows again. **Ignore for good**, on a problem or a dismissed one, hides it for good: not in the count, not under Dismissed, not even if it goes away and comes back. The problems list says how many are ignored for good, and **Bring them back as dismissed** puts them under Dismissed again. A trigger that starts both ways is also said in the sandbox's timeline when it happens, with **Dismiss** beside it.

## Quiet automations

An automation that hasn't run in a long time is often one nobody needs any more, or one that stopped working without anyone noticing. The header's **quiet** chip counts the function's automations that are turned on but haven't run in 30 days (or 90, 365, or never: pick in the problems list), and the problems list shows them in a section of their own, apart from the red and amber problems. Each has **Show**, **Turn off** (Undo turns it back on), **Dismiss** and **Ignore for good**, as problems do. When an automation last ran is what Home Assistant keeps (`last_triggered`), so one that hasn't run since it was made says **never**.

## Where it's used

**Where used** on a box's bar lists everything in your Home Assistant that uses that entity, helper, automation, script, scene or device: the functions it's in, every automation and script that triggers on it, checks it, changes it, calls it or reads it in a template, by name or through its area, floor, label or device (it says through which; a device counts for its entities too), groups and scenes that hold it, helpers that follow it (template, min/max and the like), Node-RED flows that use it, when Node-RED is shown, and the dashboards that show it (any card naming it, its templates too; a dashboard Home Assistant makes by itself has no cards of its own to look through). Each line jumps to that function, opens the automation in Home Assistant, or opens the dashboard. It only reads, and it never says something is safe to remove, because it can't see everything (another integration may use it). Look here before you remove or replace something.

### Before you delete

Deleting shows what it reaches first, from the same look through your home as Where used (dashboards and Node-RED
flows included):

- **Deleting an item** lists what uses it, grouped by the function each is in: "These use it, and will refer to
  something that's gone". One set up in YAML can't be deleted from the board, and the dialog says what will refer to
  something that's gone once you delete it there.
- **Deleting a function with its items** never deletes what's shared: a piece also in another function, or used by an
  automation, script, helper, group, scene or Node-RED flow outside it, stays and says why. A piece only a dashboard
  shows is left unticked, saying which dashboard: tick it to delete it anyway.

## Home health

**Home health**, in the list's **Tools**, is what's worth a look across the whole home, where Problems shows one function. None of it is an error by itself. It reads everything once when it opens and changes nothing; each line opens Home Assistant's own page for that item, or its function.

- **Check every function** replays every function's saved checks (see [Testing](#testing)) in the sandbox, one function after another, saying which it's on and with **Cancel** (it stops after the function in hand, and what it checked is kept). Nothing is sent to your devices. Functions with a failing check are listed, with their **Problems**. It's worth doing after Home Assistant updates: when the board sees Home Assistant's version has changed since every function was last checked, the **Home health** button in Tools is marked, and the dialog says from what version to what.
- **Conflicts:** two automations anywhere in the home that start from the same thing and pull one device two ways, as in Problems.
- **Helpers nothing uses:** toggles, numbers, texts, lists, dates, buttons, counters, timers and schedules that no automation, script, helper, group, scene, Node-RED flow or dashboard names. It says what it looked through. You may still use one by hand, or another integration may, so it never says one is safe to remove.
- **Configuration:** an automation Home Assistant couldn't load (its configuration has an error; Home Assistant's log says what), one set up in YAML without an `id` (Home Assistant keeps no record of its runs and it can't be edited in the UI), automations and scripts sharing a name, and references that are gone in automations and scripts that aren't in any function (those in one are its Problems).
- **Runs**, from the last few runs Home Assistant keeps of each automation: the newest one ended in an error (with what it said), runs its mode skipped because it was still running, and an automation whose kept runs all came within a minute.

## Replacing an entity or a device

When a device dies and its replacement comes in with new names, or an entity is renamed or deleted, **Replace…** (in Tools, on a box's bar, or on a problem) changes everything that used the old one to use the new one. It reads in the order of the job:

1. **What's being replaced.** What's broken comes first: entities that are missing, deleted (known only by the hidden ID Home Assistant's editor wrote), not loaded, disabled or unavailable, each with how many places use it. Home Assistant's own picker can't list what's gone, so pick it here, from the picker, or **Type an ID instead**. Switch to **Device** for a whole device.
2. **Replace with.** Likely new names are offered for one that's gone. For a device, its entities are matched old to new, and you can change each.
3. **Where.** In the open function, or the whole home.
4. **What changes.** Once both are picked it looks by itself: each automation, script, scene and helper it will change, with a tick to leave one out; what moves on the board (function labels, layouts, saved checks); and what you need to change by hand (YAML, Node-RED, dashboards: the board never changes those).

**Replace in N places** changes them in Home Assistant, in Full manager mode; until there's something to replace it says why it's off. **Undo** puts everything back.

## Testing

<table>
<tr>
<td width="45%" valign="top"><b>Test</b> any box from its bar (Full manager): change a helper, simulate a state, fire an event, run an automation. The dialog says what will happen before it does.<br><br><img src="images/test.png" alt="The Test dialog for Garage Door: simulate the state open, with a warning that tests change Home Assistant for real and a box to keep the test on the board"></td>
<td width="55%" valign="top"><b>Draw an arrow</b> from one of a box's dots onto another box (Full manager): a right-hand dot draws an arrow out of the box, a left-hand one an arrow into it. Pick what it means from Home Assistant's own lists, see the YAML it adds, and save. Undo takes it back.<br><br><img src="images/connect.png" alt="Connecting Garage auto-close to Garage: left open: it triggers it, when the switch turns on, with the YAML that will be added"></td>
</tr>
</table>

**Kept tests and monitors.** A test kept on the board is a button wired to what it tests. A monitor box lists the last events of one type, or the messages on an MQTT topic, while the function is open.

![A test button "Garage Door → open (simulated)" wired to the garage door, and a monitor box listing a timer.finished event](images/tools.png)

## Top to bottom

The **Layout** menu (in the toolbar) sets which way a function flows: **left to right** (the default) or **top to bottom**, like a sequential function chart: what sets things off at the top, arrows leaving each box by its bottom edge and entering the next by its top. Each function keeps its own direction. Switching lays the whole function out again and lets go of boxes kept in place (Undo puts it all back). A row that would get too wide wraps: inputs move up a row and end points down a row, so a script that drives thirty things doesn't make one row thirty boxes wide. The arrows follow the same rules both ways: never closer than 16 px, never through a box, a hop at every crossing.

![The Garage function flowing top to bottom: the garage door at the top, the automations it sets off below it, then the timer, "Garage: left open" and the "Close garage" script, with arrows leaving each box by its bottom edge](images/down.png)

## Big functions: bundles, lookup tables, connectors and sections

Some functions have many boxes wired exactly alike: thirty settings that one automation or flow reads, ten entities
that each start the same automation and are read by the same two scripts. Drawn one by one, that's a column thousands
of pixels tall, or dozens of arrows running side by side. So the board puts boxes wired alike into a **bundle**:

- **A tray** holds them as a compact grid, named for what they share ("12 read by Fan control", "10 that start Night check",
  "4 changed by Close up"). A bundle is four or more boxes with the same arrows, of the same kinds, to and from the
  same other boxes, or three alike that share arrows with two or more boxes.
- **One arrow** for each thing they share, drawn thicker and marked with how many arrows it stands for. Every arrow a
  member has is one of the bundle's, so nothing is hidden: pointing at a box in the tray traces the tray's arrow,
  selecting it lights it, and the debugger, the sandbox and live runs light it as they would the box's own.
- **Drag the tray's heading** to move its boxes together (Undo moves them back). **Drag one box out** and it leaves the
  bundle, with its own arrows again; a box wired differently is never in one.
- **Keep as frame** (the button on the tray's heading) makes the tray a frame of your own, so its boxes stay together
  when you arrange the function. Without it, bundles are worked out afresh each time the board is drawn: they're never
  saved, so they can't go stale.
- **Layout → Show → Bundle boxes wired alike** turns them off for a function, for you.

Auto-arrange also makes room where arrows had to squeeze: between columns as before, and now between rows too, where
arrows run back across the function. Arrows leaving one side of a small box start at least 10 px apart.

**Lookup tables.** A script that serves several devices often starts with a table of them, as variables:
`units: { north: { switch: switch.north_plug, power: sensor.north_power, ... }, south: { ... } }`, then works on
`units[unit].switch`.
The board finds every entity in that table and draws an arrow from each one, so a table of twenty entities is twenty
arrows from wherever those devices sit, often right across the function. **Layout → Show → Draw lookup-table arrows
only when selected** (off unless you turn it on, for you, per function) draws an arrow whose only source is a variables
block when you select either end. The box that looks things up is marked with how many (pointing at the mark names
them), what it looks up gets a small mark too, and boxes only looked up are grouped as such rather than as having no
arrows. Auto-arrange then lays the function out without them, so it gets smaller: half the size, or less, for a
function built around such tables. An entity also named in a trigger, a condition or a step keeps its arrow. Where
used, Impact Preview, Home health, Problems and the sandbox read the configs, so they still see everything.

**Connectors.** Some arrows have to cross a function: a setting read at the far end, a script that runs back to
the start, an arrow that wraps from one row of a wide function to the next. **Layout → Show → Draw long arrows as
connectors** (off unless you turn it on, for you, per function) marks such an arrow at its two ends instead of
drawing it across, like the off-sheet connectors on a drawing: the box it leaves shows how many long arrows go out
(pointing at the mark names where), the box it reaches how many come in. An arrow is long when it skips three or more
columns, or runs back two or more; that's worked out before the layout, so Auto-arrange lays the function out without
them. One drawn far against the flow where the boxes are now (across the fold of a wide function, or because you
moved a box) is a connector too. Selecting either end draws the arrow, and so does lighting a chain that runs through
it or a run from the debugger or the sandbox; the box's **More** lists where its long arrows go, and **Go to** takes
you to the other end. Lookup tables and connectors together roughly halve a big function.

**Sections.** A part of a function you think of as one thing (the pause and resume of an alarm, say) can be a
**section**: a frame that holds a list of its pieces. Select a frame and choose **Make a section** on its bar; what's
inside it is its list. The board never changes the list by itself: **More → Add to section** or **Take out of
section** on a box does, and dragging a piece out of its frame asks whether to take it out. Making one, changing its
list or turning it back into a plain frame (**Turn back into a frame**) is an Undo step, and shared with everyone who
opens the board.

- **Fold** draws a section as one box, named with what it holds ("3 scripts · 1 automation"), with one arrow to each box
  outside it its pieces are wired to. It lights when a chain or a run goes through its pieces, and shows their
  problems. Auto-arrange lays it out as one box and moves its pieces with it. Folding is your own view, like the
  switches under Layout → Show: it isn't an Undo step and no one else sees it. Asking for a piece (from Find,
  Problems or **Go to**) unfolds its section. **Unfold** on the box's bar draws the pieces again.
- **Open** shows the section on its own: its pieces, and the boxes outside it they're wired to (dashed, so you can tell
  them apart), at places of their own. Auto-arrange there lays out only the section's view; nothing on the whole
  function moves. A dashed box's **More → Show on the whole function** goes to it there. The bar at the top takes you
  back.

## Versions

**Versions** (in the function's toolbar) keeps named snapshots of a function: the configs of its automations and scripts, its helpers' settings, what's in it, the devices its steps use, and its layout. Save one before you change things ("Winter timings", "Before the new sensor"). The active version, the one the function is right now (its automations, scripts, helpers and layout all the same), is pinned at the top of the drawer, with **Save** and **Save as copy**. Once you change something, boxes moved included, the top row says **Unsaved changes** instead, with **Save** (over the version they came from, after asking) and **Save as copy** (a new version). A saved version never changes any other way.

![A saved version, "Reminder only", open in a tab beside Now (active): a banner says it's not active and counts what changed since, "Garage: left open" is marked changed since, and the Versions drawer lists "Close at night" (active, the same as what's there now) and "Reminder only", each with Open, Try in sandbox, Restore, edit and delete](images/versions.png)

- **Open** a version in a tab beside **Now** (the active one, always marked). Its board is drawn from the saved configs, boxes that have changed since or are only in that version are marked, and nothing on it can change your home. The tab's ↗ opens it in a new window, to see it beside what's there now.
- **Try in sandbox** runs the saved version in the sandbox, without making it active.
- **Compare** a version with what's there now, or with another version, in plain words: "Waits 15 min instead of 10 min", "Run mode changed from single to restart", a trigger, condition or action added, removed or turned off, a helper's setting changed. Making a version active shows the same list in its dialog.
- **Make active** (Full manager) makes the function what that version is; the version itself, and every other, stays as it was saved. A dialog lists every change first. If what's there now is already a saved version, it says so and nothing needs saving; if it isn't (unsaved changes), saving it first as a new version is ticked, so nothing is lost unless you untick it; you choose whether automations added since are turned off or deleted (one that's also in another function, or used outside this one, only leaves the function); and if a device its steps used has been replaced, you pick the new one with Home Assistant's device picker.

## Snapshots of your home

Before the board changes anything in your home, it keeps a **snapshot** of everything it can change: the automations,
scripts, scenes and helpers made in Home Assistant's UI, the settings of helpers set up through a form (template,
group, threshold …), labels and categories, the names, icons, areas, labels and categories of what they cover, and the
board's own functions, layouts and saved checks. One is taken a few seconds after the board opens (kept only when
something changed since the newest), and one always before the first change the board makes in a session; if it can't
be taken, the change isn't made. The one taken on opening counts as that one when nothing was heard to change since and
it's less than two minutes old. While a change waits for a snapshot, the board says so, and the button you pressed
stays busy until it's done.

**Snapshots** (in the list's tools) starts with a box to name one and **Take** it ("Before rewiring the garage"),
then lists them in three groups, newest first: **Named**, **Before a change** (each saying what it came before, such
as "Before saving an automation"), and **On opening**. Named snapshots are never deleted automatically, up to 25 and
50 MB of the 80 MB total (leaving at least 30 MB for automatic ones). Each automatic group's heading has **Keep the
last** to set how many to keep for the home (1 to 100; defaults are the last 20 before a change and the last 5 on
opening): a smaller number asks first, saying how many go. An automatic snapshot that would be the same as the
newest in its group isn't kept again; that one's row says *unchanged when checked* with the time instead. Every row has **Put back…** and a delete button, which asks
in the row itself; a snapshot's **Put back…** view also has **Download as YAML**, to save it as Home Assistant YAML
(the package layout) for reading or keeping somewhere of your own; what has no YAML of its own (helpers set up through
a form, labels) is named in a comment. If Home Assistant doesn't answer for some of what's there now, Put back stops
before comparing and says so, rather than taking what didn't answer as gone.

**Put back…** (Full manager) compares a snapshot with how things are now and says, in words, what changed since,
what's gone since, and what was added since. What changed or is gone is ticked; what was added since isn't (tick it to
delete it). Only what's ticked is changed, through Home Assistant's own APIs, and a snapshot of how things are now is
taken first, so a restore can be put back too. A helper set up through a form that's gone since can only be made again
in Home Assistant (Settings → Helpers): it's listed under **Make again in Home Assistant**. A label made again gets a
new ID, and everything that wore the old one, functions included, wears the new one.

Automations, scripts and helpers set up in YAML files aren't in snapshots: they live in their files (and Home
Assistant's backups). Devices, dashboards and Node-RED flows aren't either.

## Notifications

**Add → From a recipe… → Notification** in the function's toolbar opens the notification builder. Recipes is the home for purpose-built scripts made from what you pick; the notification builder is the first. It writes an ordinary Home Assistant script that you run from any automation or script; nothing of the board runs it. Its description says the builder made it, and **Edit** on its box opens it in the builder again while it's what the builder made. Once it's edited by hand in Home Assistant's editor, it opens there instead.

- **Who gets it:** people (their phones with the Home Assistant app, optionally only when they're away), phones themselves, and speakers through text-to-speech (only when someone's home, unless you say otherwise).
- **How urgent:** normal, time-sensitive (high priority on Android, the time-sensitive level on iOS) or critical (Android's alarm stream, an iOS critical alert). The builder sends each phone what its app understands.
- **Quiet hours:** phones get it without a sound and nothing is spoken; a critical one isn't held back.
- **Buttons:** up to three, each running a script or scene, or any actions in Home Assistant's own action editor. Every run gets button ids of its own, so a button on an old notification doesn't answer a new one. It waits for an answer as long as you say, does what's chosen if nobody answers, and clears the notification from every phone.
- **A tag** replaces the last notification with the same tag.
- **Try in sandbox** runs it in the sandbox before or after saving, where its buttons can be pressed. Nothing is sent.

Saving needs Full manager.

## Template Studio and recipes

**Add → From a recipe…** in the function's toolbar lists everything the board can build for you, by what it's for: Template Studio's goals, the notification builder, two automations (**Left open or left on**: a reminder when something stays open or on too long; **Motion light**: lights that turn on with motion and off after it stops; only the ones it turned on, so a light someone had on stays on), and **Template Studio**.

**Explain a template** (in Template Studio, beside Guided and Custom Jinja, or **Explain** on any box that has templates) shows any template step by step, as Home Assistant itself reads it: what it gives in one sentence, then each step in plain words with its own text and its value in your home now, worked out by Home Assistant. It also says when the template updates: the entities Home Assistant listens to, and how often it renders it again when the template reads a whole domain or every state. Beside the steps, **Things to look at** lists the usual traps, each with what happens and, where there is one, a fix that changes only that part of the template. An automation's or script's templates each get a tab, named by where they are (Trigger 1, Action 2 › data › message). Changes made there are to try things out: nothing is saved, and **Copy the template** takes it with you.

**Template Studio** builds a template from what you want to know, without writing Jinja. Open it from **Tools** at the foot of the function list (no function needed), from **Add → Template helper** in a function's toolbar, or from a goal card in the recipe gallery, and pick a goal:

- **How many** are on, open or home (or how many are below or above a line, such as batteries under 20)
- **Whether any, all or none** are in a state
- **Which ones** are in a state, or below or above a line, by name
- **A number from several** sensors: average, total, middle value, lowest, highest, or one less another
- **One sensor, cleaned up**: rounded, converted (°C to °F, W to kW, or your own × and +), or one of its attributes
- **Above or below a line**: yes or no
- **Put it into words**: a state said your way (Open and Closed for on and off), a number by bands (Low, OK, High), or a state or attribute as it is
- **How long** it's been in a state, or the time it changed (moved by an offset), as a time
- **Time until a date** (or since it): a timestamp sensor, a date-time helper, or a calendar's next event; or the date itself, moved by an offset (a day before bin day), as a time
- **A time of day**, on the weekdays you choose (overnight too)
- **Several things at once**: all of them, or any
- **A sentence with values** in it
- **Offset from sunrise or sunset**: the next sunrise, sunset, dawn, dusk or solar noon, moved by an offset (30 minutes before it, 16 hours after it)
- **Remember when it happens**: the time something last changed (or changed to a state), moved by an offset if you like, or what another entity was at that moment

An offset is typed as hours:minutes:seconds (`16:00:00`, `0:30:00`; minutes alone, such as `90`, work too), before or after, up to a year; the studio says what it reads it as, or why it can't. A time is given as you choose: **a time (ISO timestamp)**, saved as a timestamp sensor that a time trigger ("at" the helper) or an automation can use; **a time of day** (`16:45`) to show; or **how long until it** (or since it), a number in minutes, hours or days. Under the value, a time also shows as Home Assistant keeps it (ISO).

Then answer the questions it asks: what it reads (a label, an area, a floor, all of a kind, a group, or the entities you pick, narrowed to one kind or device class if you like), which states count, and what to do when one can't be told: leave it out, make the helper unavailable, or count it as 0. Beside the questions, Home Assistant answers as you build: its own preview of the helper it would make, the value in your home now, whether it's available, and which entities it found; below that, the template it writes, in Home Assistant's own idioms. **Explain** shows that template step by step, and **Copy YAML** gives the helper for `configuration.yaml`.

Where it goes (Full manager): **Save helper** makes it through Home Assistant's own template helper setup, availability included, and adds it to the function. A yes or no can be a plain on/off sensor, or a switch, light, fan, lock or cover you control, and a number a sensor or a number you set: for those, say what each action does (an entity and its action, such as `input_boolean.turn_on`; a number passes the value it's set to). Reopened, it keeps its actions; one with several steps is kept as it is and edited in Home Assistant. Remembering what happened is something Home Assistant makes only from YAML (a trigger-based template): the studio writes that YAML with an id to find it by, you paste it into `configuration.yaml` (or a package), and **Reload and find it** reloads Home Assistant's templates and adds the new helper to the function. Or it goes **straight into an automation**: a yes or no as a condition (the automation runs only while it's true), a trigger (it starts when it becomes true) or a wait before its actions; anything as a variable its actions read by name, or in place of a template the automation already has. The function's own automations come first in the list, and Undo takes it out. A helper's box **Edit** opens it in the studio again; a template helper written the same way by hand gets **Edit in Template Studio** in Explain. On a phone, the questions are one outline, top to bottom, with the value kept at the top.

Undo takes back what Template Studio or a recipe made. The automation recipes are saved like the notification builder: an ordinary automation, written through Home Assistant's own config API.

## Sharing a function

To show a function to someone (a forum post asking for help, say), open it, then **About → Diagnostics…** and tick
**As Home Assistant YAML instead**. You get one YAML file of its automations, scripts and helpers, in Home
Assistant's package layout: helpers made in the UI as Home Assistant keeps them, helpers set up in YAML read back
from what Home Assistant shows of them, an automation made from a blueprint as the automation it makes. Choose
anonymized or real names, as for any diagnostics file: anonymized, names and ids are stand-ins and what someone wrote
is replaced by its length. It's for reading: what the function uses is your home's. To share an automation for others
to use in their own homes, Home Assistant's [blueprints](https://www.home-assistant.io/docs/automation/using_blueprints/)
are the way.

## Import, and on a phone

<table>
<tr>
<td width="70%" valign="top"><b>Import</b> finds the systems already in your setup, from how your automations and scripts are wired and the categories you already use. With a function open, each group found has a button to add its pieces to that function instead of making a new one (one Undo takes them back out).<br><br><img src="images/import.png" alt="The import manager listing Garage, Furnace filter and Morning, with the Garage group opened to show its automations, script and helpers"></td>
<td width="30%" valign="top"><b>On a phone</b> the board works the same. Swipe to move around; hold a box for half a second (until it lifts and the phone buzzes) to move it. In the phone app, Home Assistant's editors open full screen, and Back returns to the board.<br><br><img src="images/phone.png" alt="The Garage function on a phone"></td>
</tr>
</table>

## As a dashboard card

Switch on **Make the Functions card available on dashboards** in the integration's options, then add a manual card:

```yaml
type: custom:functions-board
```

It needs room: a **panel** view gives it the whole page, or in a **sections** view give it a section as wide as the view (`column_span`), as here, below a row of the garage's own tiles. Without the option, a dashboard resource still works: **Settings → Dashboards → ⋮ → Resources**, the URL `/functions_board_static/functions-board.js` as a JavaScript module.

![A dashboard called Home: tiles for the garage door, its open timer and auto-close in a row, and below them the Functions card across the view, open on the Garage function with its boxes and arrows](images/dashboard.png)

## How the arrows are worked out

Each automation and script config is read for:

| Arrow | Color | Comes from |
| --- | --- | --- |
| triggers | orange | state, numeric state, event, MQTT, device and purpose-specific triggers (`light.turned_on`, `door.opened`...) |
| is checked or read by | grey, dashed | conditions, and entities named in templates |
| changes | blue | the targets of actions (entities, devices, areas, floors and labels) |
| runs | aqua | script calls |
| is read by | grey, dotted | what template helpers, trigger-based template sensors and other derived helpers (min/max, threshold, utility meter...) read |

A **loop** (an amber glow round the arrow) means an automation's or script's own effects can set it off again, like an automation that toggles the light it is triggered by. Effects that can't fire a trigger don't count: closing a door won't fire a trigger on it opening, cancelling a timer won't fire `timer.finished`, turning a light off won't fire a trigger on its brightness, and setting the state that triggered an automation changes nothing.

Node-RED flows are read when you switch them on: each wired group is a box, with arrows to the entities its nodes trigger on, read and change, and the scripts they run.

Not followed yet: AppDaemon, pyscript and other code outside Home Assistant's own automations and scripts.

## Node-RED

At a glance the board looks like Node-RED: boxes joined by arrows. It does a different job.

**Node-RED is an automation engine with its own editor.** Your logic lives in its flows and runs inside Node-RED, built largely from Node-RED's own nodes. The wires are the logic: a message travels along them from node to node.

**The board is a management layer for what's already native to Home Assistant:** automations, scripts, helpers, scenes and devices. It holds no logic of its own and runs nothing. The arrows aren't wires that carry anything. They're the dependencies the board reads from your configs: what sets each automation off, what it checks, what it changes, and which scripts it calls.

Say one job in your home takes 4 automations, 7 helpers, a scene and 3 scripts. In Home Assistant they're spread across four different lists, and nothing shows how they work together. The board puts them on one screen as the connected system they are, and you can edit all of them from there.

| | Node-RED | Functions Board |
|---|---|---|
| Where the logic lives | in Node-RED's flows | in Home Assistant's own automations and scripts, as before |
| What an arrow means | a wire: messages travel along it | a dependency read from a config: triggers, checks, changes, script calls |
| What runs your automations | Node-RED | Home Assistant, as before; the board runs nothing on its own |
| Editing | Node-RED's editor | Home Assistant's own editors, opened from the board, plus drawing a trigger, check or call as an arrow (Full manager) |
| What it adds | another way to build automations | one view per job, with tracing, debugging, problems, a sandbox, saved checks and versions |
| Taking it out | the flows stop | your automations keep running: everything stays where it always was, the labels the board added included |

The two get along. If you use Node-RED as well, the board can show your flows next to the rest of a function (switch **Node-RED flows** on in **Layout → Show**). Each wired group is a box, with arrows to what it triggers on, reads, changes and runs, so a job that's half automations and half flows is still on one board.

## Accessibility

The board works with the keyboard alone: **Tab** reaches the board, the arrow keys move from box to box, **Space**
selects, **Enter** opens, **Escape** goes back a step. Each box has a spoken name with what it shows, what it's
connected to and any problems. Dialogs and the side drawer take focus when they open and give it back when they
close. Colors pass WCAG AA contrast in dark and light mode, and if your system asks for less motion the board's
animations stop. A test suite (axe-core plus keyboard checks) holds it to that on every change; if something
doesn't work with your screen reader or setup, please open an issue.

## Translating

Every text the board shows is in one table in `frontend/lib/i18n.js`: `STR.en`, keyed by id. A translation is one more table with the same ids, named like Home Assistant's language codes (`STR.de`, `STR['pt-BR']`); ids it leaves out stay English, and `pt-BR` falls back to `pt` before English. Keep the `{placeholders}`, and give counts the plural forms your language has (`one`, `few`, `many`, `other`...).

To try a table without editing the file, add it from the browser console on the Functions page, for example `customElements.get('functions-board').STR.de = { automation: 'Automatisierung' }`. The board switches to it at its next update when your profile's language is German.
