# Getting started

From nothing to your first function on a board, in about ten minutes. [All the documentation](README.md).

To look around before you install anything, there is [a demo in your browser](https://toolanddieguy.github.io/functions-board/):
the board on a whole invented home, to click, change and break as you like.

- [What you need](#what-you-need)
- [Install](#install)
- [Add the integration](#add-the-integration)
- [What the board may change](#what-the-board-may-change)
- [First run: import what you already have](#first-run-import-what-you-already-have)
- [Or start a function by hand](#or-start-a-function-by-hand)
- [A five-minute tour](#a-five-minute-tour)
- [Where to go next](#where-to-go-next)

## What you need

- **Home Assistant 2026.11.1 or newer.**
- **An administrator account.** The Functions page only appears for administrators, because reading automation
  configs and changing labels needs admin rights. People who aren't administrators don't see it, and the board's
  data can't be read without an administrator's login.
- Nothing else. The board adds no Python libraries (it uses only what comes with Home Assistant), needs no cloud
  account and makes no connection outside your Home Assistant.

## Install

### With the Marketplace (recommended)

1. In Home Assistant, go to **Settings → Marketplace**, open **Add from link**, paste
   `https://github.com/ToolAndDieGuy/functions-board` and choose **Integration** as the type. Adding a link uses the
   Marketplace's GitHub connection; it asks you to connect if you haven't.
2. Open **Functions Board** in the Marketplace and select **Install**.
3. Restart Home Assistant when it asks.

Updates then arrive like any other Marketplace integration. Each release's notes say what changed, in words written
for people using the board.

### By hand

Copy the `custom_components/functions_board` folder from the project into the `custom_components` folder of your
configuration directory (create the folder if it isn't there), then restart Home Assistant.

## Add the integration

Select **Set up** in the Marketplace, or go to **Settings → Devices & services → Add integration** and pick
**Functions Board**. There's nothing to fill in: the dialog explains what the board changes, and **Submit** adds it.

**Functions** now shows in the sidebar for administrators.

There is only ever one Functions Board in a Home Assistant: its functions and layouts are shared by every
administrator.

## What the board may change

Looking changes nothing: the board, History, the sandbox, Problems, Home health, Where used, and saving and comparing
versions only read. (The integration's own pieces aside: a device for each function, which it makes by itself.)

What you ask it to change, it changes through Home Assistant's own APIs, the same ones its editors use:

- it shows what will change first, and asks before it deletes anything;
- before the first change of a session it keeps a [snapshot](snapshots.md) of everything it can change, to put back;
- **Undo** takes a change back, except tests run for real and deleting a helper an integration set up;
- what it deletes, it keeps a copy of ([Parked and kept](home-health.md#parked-and-kept)).

Saving an automation or script config rewrites `automations.yaml` or `scripts.yaml` the way Home Assistant's own editor
does, so YAML comments in those files are lost. YAML you keep in files of your own is only read.

The full list: [What it changes, and privacy](what-it-changes.md).

The same options screen has **Make the Functions card available on dashboards**, for using the board as a card
([the dashboard card](board.md#as-a-dashboard-card)).

It also has **When this integration is deleted**: keep the board's own data (the default) or delete it along with the
integration ([Removing the integration](what-it-changes.md#removing-the-integration)).

## First run: import what you already have

Open **Functions** from the sidebar. The page opens on a short welcome: one function as an example (a motion sensor starts an
automation, which turns on a light), and under it two buttons.

**Sort into functions** reads every automation and script you have and finds the systems already in it:
automations, scripts and helpers that trigger, change or call each other, start from the same device, or are named as
one system, along with the categories and labels you already use (and your Node-RED flows, if you switch those on).
It lists each group it found with its pieces.

For each group you can:

- **Open it** to see its pieces, and untick any that don't belong.
- **Rename it** (the name becomes the function's name and label).
- **Merge** it with another group. Where two groups may be one system, the import offers to merge them and says why
  ("they share the garage door"). A merged group shows what it's made from and can be separated again.
- **Import** it on its own, or tick several and **Import selected**. Beside that button is what it will write: how many pieces go into
  how many functions, and what each gets.

Leave **File imported pieces under a category named after their function** ticked to give each piece without a
category one with the function's name (pieces that already have a category keep it).

Importing changes nothing but labels (and those categories). Every automation, script and helper stays where it is
and keeps working exactly as before. One **Undo** takes an import back.

All of it, including the **Labels** and **Pick items** tabs: [Import](import.md).

## Or start a function by hand

**New function** (on the welcome, or **+** at the top of the function list) asks for a name, an icon, a color and
an optional description. It creates a Home Assistant label with that name: everything carrying the label is part of
the function. Tick **Also file new automations, scripts and helpers under a category with this name** to have new
pieces filed under a matching category too.

Then fill it from the toolbar's **Add** menu: a new automation, script or helper (made in Home Assistant's own editor
and added to the function when you save it), something you already have (**Existing automations, scripts,
helpers…**), a template helper from Template Studio, or a recipe. [Building and editing](building.md) has the
details.

You can also add any entity to a function from the list's **Find**: search for it, then choose the function to add
it to.

## A five-minute tour

1. **Open a function** from the list on the left. Its board shows every automation, script, helper, scene and device
   in it, with arrows for how they work together: **orange** arrows set something off, **blue** ones change
   something, **aqua** ones run a script, and **grey dashed** ones are checks and reads. Open the **Key** at the
   bottom left to see every mark explained.
2. **Click a box.** Everything it depends on and everything it sets off lights up, and the rest fades. Its panel opens
   beside the board, with **Open in Home Assistant**, **Test**, **More** and, apart at the end, **Turn off**, and its tabs.
3. **Double-click an automation**: its **Edit** tab opens, with what it does step by step. Change a value in place,
   or open a step to change it in Home Assistant's own editor, then **Save**. It goes live when you press **Deploy**, on the line over the board. **Open in Home Assistant** is the whole
   automation in Home Assistant's editor, beside the board; the board follows what you save there.
4. **Press History** in the toolbar to see what ran and what changed in the function. Pick a run and the arrows it actually used
   light up.
5. **Open the Sandbox** from the toolbar. Change a state (open a door, turn on a switch), and watch what the function
   would do, step by step on the board. Move its clock forward to see delays and timers finish. Nothing is sent to
   your devices.
6. **Look at the problems chip** in the header, if there is one: it counts what the function's automations point at
   that isn't there or can't work.
7. **Go Home** at the top of the left column: every function on one page. One that needs a look says why under its name, and that
   line takes you there.

## Where to go next

- [How the board thinks](concepts.md) explains boxes, arrows and functions properly.
- [The board](board.md) covers every button and menu.
- [The sandbox](sandbox.md) is the best way to understand a function you didn't write.
- [Troubleshooting](troubleshooting.md) if something doesn't look right.
