# The board

Every part of the Functions page, from left to right. [All the documentation](README.md).

![The Garage function: the garage door starts a timer, the timer finishing runs "Garage: left open", which checks auto-close and calls the "Close garage" script, which closes the door](images/board.png)

- [The function list](#the-function-list)
- [Finding anything](#finding-anything)
- [A function's header](#a-functions-header)
- [The toolbar](#the-toolbar)
- [Selecting a box and following its chain](#selecting-a-box-and-following-its-chain)
- [The panel](#the-panel)
- [The panel](#the-panel)
- [The More menu](#the-more-menu)
- [Clicking an arrow](#clicking-an-arrow)
- [The Arrows menu](#the-arrows-menu)
- [The Key](#the-key)
- [Layout](#layout)
- [Frames and notes](#frames-and-notes)
- [Moving around](#moving-around)
- [Undo and Redo](#undo-and-redo)
- [On a phone or a narrow screen](#on-a-phone-or-a-narrow-screen)
- [As a dashboard card](#as-a-dashboard-card)
- [How the arrows are worked out](#how-the-arrows-are-worked-out)

## The function list

The column on the left starts with [Home](home.md) and the pages for the whole home: [Map](map.md) (once you have two functions),
[Sort into functions](import.md) (the import) and [Home health](home-health.md). **Tools** under them opens the ones used now and then:
[Labels](labels.md), [Snapshots](snapshots.md), [Replace entity / device](replace.md), [Template Studio](template-studio.md) and
[Blueprints](blueprints.md). It stays open or closed as you leave it. Each is a page with its own address, so the browser's Back and
Forward work and a page can be bookmarked. Under them the column lists your functions; only that part scrolls. They are in [the order you chose on Home](home.md#the-order-they-are-in). Each row has the function's icon and color, its name, what it holds
("3 automations · 1 script · 2 helpers") and, when it has any, a red count of its [problems](problems.md). Click a
row to open the function; the one open is highlighted.

- **+** at the top makes a [new function](getting-started.md#or-start-a-function-by-hand).
- **⋮** on a row (point at it to see it) opens the function's menu:
  - **Edit name, icon, color, areas**: changes the Home Assistant label behind it (and its description), and the areas
    the board [sorts it by on Home](home.md#a-functions-areas).
  - **Show on the map**: the [Map](map.md) with this function picked.
  - **Hide from board**: takes the function off the list. Its label, everything in it and its layout stay; [Sort into
    functions](import.md) → **Labels** brings it back, and Undo does too. A paused function can't be hidden: resume it
    first.
  - **Delete function…**: deletes the label and the layout; the items stay where they are, without the
    label.
  - **Delete function and its items…**: also deletes its automations, scripts and helpers, after
    showing exactly what goes and what is kept because something else uses it ([Before you
    delete](where-used.md#before-you-delete)).

At the foot of the list:

- **Help and diagnostics**: what the board changes, where its data is kept, links to this documentation, and the
  [diagnostics file](troubleshooting.md#the-diagnostics-file).
- The board's version.

## Finding anything

Press **/**, or **Find or do anything** in the left column (with the column closed and on a phone, the magnifier at the top). Before
you type it lists the functions you opened last, what you can do with the one that is open, and the pages. Type to find, best first:

- **A function**: opens it.
- **An automation, script, helper, device or entity**, by its name, its ID, its area or its device. Each says which function it is in,
  one row for each: opens that function with the box selected and in view. What the board makes for a function (its device, its version,
  its pause) isn't listed, unless you put it in one: the function is.
- **One in no function yet**: asks which function it goes to, and puts it there (one Undo takes it out again).
- **Something to do**: Edit, History, Sandbox, Versions, run the saved checks, Problems, Pause, show on the map, board or list, a new
  function, compact rows. It does what its button does, and asks what its button asks.
- **A page**: Home, Map, Home health and the tools.

**↑** and **↓** choose, **Enter** opens, **Escape** closes.

## A function's header

Above the board: the function's icon and name, then

- **The problems chip** (red, "2 problems"): opens the [problems list](problems.md). When some are dismissed, a
  **Dismissed** chip shows how many.
- **The unusual chip** ("3 unusual"): automations that stopped running, that a condition keeps stopping, or that take far longer than they do ([quiet automations](problems.md#quiet-automations), [Runs](home-health.md#runs)).
- **⋮**: the same menu as the list's (edit, show on the map, hide, delete).

## The toolbar

| Button | What it does |
|---|---|
| **Add** | a new automation, script or helper (made in Home Assistant's own editor and added to the function when you save), a template helper from Template Studio, existing automations, scripts and helpers, or something from a recipe ([Building and editing](building.md)) |
| **Undo**, **Redo** | take back, or do again, what the board did ([Undo and Redo](#undo-and-redo)) |
| **Layout** | a frame, a note, Auto-arrange, which way the function flows, the Arrows menu, and what the board shows ([Layout](#layout)) |
| **Now**, **History**, **Sandbox**, **Versions** | the lenses: what the board shows of the function. **Now** is the function as it is. **History** is what ran and what changed, newest first, what caused each step, and why something did or didn't run ([Debugging](debugging.md#history)). **Sandbox** tries the function on a copy of its states, with its own clock ([The sandbox](sandbox.md)). **Versions** saves the function as it is, compares, tries and makes one active ([Versions](versions.md)). Press the lens that's showing again, or **Now**, to go back |
| **Edit** | the steps and values you pinned (in groups, with linked values and presets), then each other part's main values ([The function's Edit](edit.md#the-functions-edit)) |
| **Pause** / **Resume** | turn off every automation in the function that's on now, and stop their runs; Resume turns only those back on. It reads **Partly on** or **All off**, and opens the choices, when the automations are in no arrangement you paused or saved ([Pause and Resume](building.md#pause-and-resume)) |

**Pause** is a function-wide off switch, for working on a system without it acting meanwhile. It remembers which
automations were on, and who each was, so **Resume** doesn't turn on one you had off on purpose, nor another automation
given one's entity ID since. While the sandbox is open, Pause is off:
it would change your real automations, and the sandbox is for trying things without that. With Pause on, [Watch
triggers](debugging.md#watch-triggers) shows what would have fired: a dry run.

When some of the function's automations are off, however they came to be, a gray count beside its name says how
many (**3 of 10 automations off**). Click it for the list of which; picking one goes to its box. An automation that is
unavailable is neither on nor off: it isn't counted as off, it is said apart (**1 unavailable**), and Pause, Resume and
the choices leave it alone. It isn't shown in a saved version's tab, which shows what was saved, not what is on now.

While the function is paused it says **Paused** instead, in amber, as its card on Home does; with some of its
automations turned on by hand meanwhile, how many (**Paused, 1 of 4 on**).

The count says **as saved** only while every automation is on or off as the version the function was last saved as or
made active from has it. One added since that version and turned off is in no arrangement the version defined, so the
toolbar reads **Partly on** instead.

What the toolbar opens (the lenses, Edit) appears in [the panel](#the-panel) beside the board, one thing at a time.
A click on the board's empty space closes it, except the sandbox, History and Home Assistant's editor, which stay
open until you close them, so nothing is lost; Edit stays open while it has changes not saved.

## Board or List

A function has two views, and the switch between them is beside its name: **Board** (the boxes and arrows) and
**List**. Both show the same pieces, read from the same place, so they never disagree. The choice is yours alone, and
kept separately for a wide board, a narrow one and a dashboard card. A wide board opens on Board; **a phone opens on
List**.

### The list

Over the rows are buttons, one for each heading with how many pieces it has: press one to go to that section. On a phone
the first of them has find and the order, which are over the list on a wide board.
Each heading has a bar of its own color, and its rows' icons take it.

Every piece the board shows is a row, under what it is to the function:

| Heading | What comes under it |
|---|---|
| **Inputs** | what the function only reads: what starts it and what it checks |
| **Logic** | its automations and scripts |
| **In and out** | what it both changes and reads: a timer one automation starts and another waits for |
| **Outputs** | what it only changes or runs |
| **Not wired** | in the function, with none of its arrows |
| **Related** | not in the function: related automations and Node-RED flows that use its pieces |

A row has the piece's name and kind, the state line its box has ("On · ran 5 minutes ago"), what it's wired to in a
sentence ("Triggered by Garage Door. Changes Garage open timer."; on a phone one line of it, and all of it on the row you
pick), and its first problem in [Problems](problems.md)' own words. **Outside** marks a piece the function uses without it carrying the function's label, as most devices are.
Test buttons and monitors live on the board only. What **Layout → Show** hides on the board is hidden here too.

- **Click a row** to select it. That is the same as selecting its box: [the panel](#the-panel) opens beside the list
  on that piece, and switching to Board shows that box selected. Click it again, or beside the rows, to let go.
  Selecting another row moves the panel to it.
- **Double-click** a row (or press **Enter**) to edit it, as on a box.
- **Find a piece** keeps the rows with every word you type, in a name, an entity ID or a kind.
- **Order**: **By what it does** (the headings), **By name**, **Problems first**, or **Newest first** (what ran or
  changed last).
- With the keyboard: **Up** and **Down** (and **Home**, **End**) move between rows, **Space** selects, **Tab** then
  goes into the panel, to the piece's actions.
- **A moment picked** (a row of [History](debugging.md#history), a step of the sandbox or
  [Why?](debugging.md#why-is-it-on)) marks the rows that led to it, the newest of them as the step it is at, and fades
  the rest, as the board lights its boxes. **Clear**, on the bar that names the steps, lets go.

## Selecting a box and following its chain

**Click a box** (or tab to it and press **Space**) to select it. Everything it depends on and everything it sets off
lights up; the rest fades, a little more the further away it is. The **Arrows** menu chooses how far it reaches
([the Arrows menu](#the-arrows-menu)). [The panel](#the-panel) opens beside the board on the box you selected.

**Point at a box** without clicking to trace its own arrows through the shared lines while the others fade.

**Double-click** a box (or press **Enter** on it) to edit it: Home Assistant's own editor for an automation, script or
scene, a helper's settings, or the board's own builder for something a builder made.

**Click the board's empty space** (or press **Escape**) to clear the selection; the box's panel closes with it.

A selected automation or script also shows a handle on its right edge (its bottom edge, top to
bottom): drag it onto another box to [draw an arrow](building.md#drawing-an-arrow).

## The panel

Selecting a box opens the panel beside the board, on that box. Everything you can do with the box is there; nothing
floats over the board. Select another box and the panel moves to it, on the tab you last used for that kind of piece;
let go of the selection (or press the panel's **✕**) and it closes. The panel is narrow. When it covers some of what the box is
joined to, the board brings the box and its neighbors into the room beside it, the nearest first and as many as can still be read;
when the panel closes, the board is as it was.

At the top, under the box's name, are its actions:

- **Edit**: Home Assistant's own editor (or a helper's settings), in the panel, without leaving the board. For a
  device, **Device**; for a Node-RED flow, **Open in Node-RED**.
- **Test**, when the box has it. Its dialog says of each way where it happens: **Try in sandbox**, or **Run at home**.
- **⋯ More**: everything else that applies to this box ([the More menu](#the-more-menu)).
- **Turn off** / **Turn on** (an automation), apart at the end: it changes your home now.

With the keyboard, **Tab** from the selected box goes to these actions.

Under them are the box's tabs, so you can go from one to another without going back to the box:

- **Overview**: what the box is and does, in words. For an automation: what starts it, what it checks and what it
  then does (the first few of each: an if-then, a choice or a wait by what is in it, and how many are switched off),
  its last run with its trace a click away, what it's wired to on this board, how many of its values are pinned, and
  its problems. Read only.
- **Edit**: what it does, step by step, to change: a value in place, or a step in Home Assistant's own editor
  ([Edit](edit.md)).
- **History**: [History](debugging.md#history) on that one piece: its runs, what it changed and what changed it.
- **Uses**: where it's used, and what a change to it would reach ([Where used](where-used.md)).

A box has the tabs that fit it: one that can't be edited here has no Edit, and an event or a test button has its Overview
only. While a box's History tab shows, the toolbar's lens stays on **Now**: the History lens is the whole function's.

### Its size

Drag the panel's left edge to size it. A box's panel, the sandbox and the rest (History, Versions, Edit, Problems, Home Assistant's
editor) each keep the width you gave them, for you, on every device. Let go near the width it comes with and it goes with the
window again. **Click** the edge for the whole width, to read a long history or work in the editor, and click it again to have the
board back beside it. With the keyboard, the left and right arrow keys size it and **Enter** switches.

### The function's own panel

With no box selected, **Edit** in the toolbar and the problems chip in the function's header open the panel on the
function itself, under its name, with three tabs:

- **Edit**: the function's control panel, the steps and values pinned from all its parts
  ([the function's Edit](edit.md#the-functions-edit)).
- **Problems**, with how many there are ([Problems](problems.md)).
- **Checks**, with how many are saved: what they came to together, and each saved check with how it does on the function as it is now, **Replay** in the sandbox and
  **Run again**, and edit, share and delete in its menu ([Saved checks](testing.md#saved-checks)).

It is only there when you ask for it: its **✕** (or a click on the board's empty space) closes it, and clicking a box
moves the panel to that box. A version shown on the board has no Checks tab.

### What keeps the panel

Some things keep the panel as it is when you select another box, so a click on the board never costs you work:

- **A lens** (History, Sandbox, Versions): the panel is the lens's. The selected box's actions show in a row at the
  top of the lens, so Edit and **⋯ More** are still a click away; in the Sandbox they are its sandbox actions
  (**Set in the sandbox**, **Run here**, a breakpoint).
- **Home Assistant's editor**, open on a piece: it stays until you close it.
- **Edit with changes not saved**: it stays until you save or discard them.
- **Problems** and the other panels you opened yourself stay when the board selects a box for you (**Show** on a
  problem, a search result); clicking a box yourself moves the panel to it.

## The More menu

Only what applies to the box you selected is listed, in five groups:

1. **Finding out**
   - **Why is it on?** (or open, home… anything with a state) or **What started it?** (an automation or script):
     follows the change back through Home Assistant's logbook to what caused it ([Why?](debugging.md#why-is-it-on)).
   - **Traces**: Home Assistant's own trace view of an automation or script (one made in the UI).
   - **Template Studio**: explain its templates step by step ([Explain](template-studio.md#explain-a-template)).
   - **History in Home Assistant**: Home Assistant's own history of its changes (anything but an automation or
     script, whose runs are the **History** tab).
   - **Go to …** / **Go from …**: with [connectors](big-functions.md#connectors) on, the far end of each long arrow.
   - **Details**: the entity's own dialog or settings, as **Edit** opens for an automation.
2. **Trying it**
   - **Test**: change a helper, simulate a state, fire an event or run it ([Tests](testing.md#tests)).
   - **Watch triggers** / **Stop watching** (an automation): pulse its trigger arrows whenever one would fire,
     without running it ([Watch triggers](debugging.md#watch-triggers)).
   - **Monitor** (an event, a notification button, an MQTT topic): a box listing what arrives
     ([Monitor boxes](debugging.md#monitor-boxes)).
   - **Messages** (a notify action): the last notifications the function's automations and scripts sent through it,
     with what each said, from the runs Home Assistant still keeps traces of.
3. **Changing it**
   - **Turn off** / **Turn on** (an automation).
   - **Connect**: draw an arrow from it ([Drawing an arrow](building.md#drawing-an-arrow)).
   - **Replace…**: replace it everywhere it's used ([Replace](replace.md)).
4. **On this board**
   - **Keep in place** / **Let Auto-arrange move it**.
   - **Add to section** / **Take out of section** (with [sections](big-functions.md#sections)).
   - **Remove from this function** (in the function): takes the function's label off it. It stays in Home Assistant and keeps working.
   - **Add to function** (outside or related): puts the function's label on it.
5. **Delete from Home Assistant…** (automations, scripts, scenes and helpers): deletes it, after
   showing what uses it ([Before you delete](where-used.md#before-you-delete)). In a function that happens when you
   press **Deploy** ([Deleting a part](edit.md#deleting-a-part)); until then the same button is **Keep it**.

## Clicking an arrow

Click an arrow to select it. A bar names what it stands for, with:

- **Open the editor** (or **Edit {name}**): opens the automation or script it comes from.
- **Remove…**: takes what the arrow stands for out of that config (a trigger, a condition, a target or
  a script call), showing the YAML change first. Undo puts it back. An arrow from a helper's own settings, or from
  something that isn't an automation or script config, says so instead.

## The Arrows menu

**Layout → Arrows…** chooses what lights up around a selected box, and which arrows show:

- **Highlight around a selected box**: **Chain** (what sets it off and what it sets off, all the way), **Upstream**
  (only what leads to it), **Downstream** (only what it leads to), **Both ways** (upstream and downstream), or **Off**
  (only the selected box).
- **Reach** (for Upstream, Downstream and Both ways): how many arrows away, 1 to 6, or **All**. With a box selected,
  the number keys **1** to **6** set it too, and **0** is all.
- **Show in this function**: each kind of arrow (triggers, checked by, read by, changes, runs), outside items and
  related suggestions, on or off for this function.
- **Arrow style**: **Curved arrows** take the shortest path instead of square corners.
- **Live**: **Whether each check passes now** puts a ✓ or ✕ on every check arrow.

These are your own choices; other people's boards aren't changed.

## The Key

**Key** at the bottom left explains every color, line, dot, outline and mark on the board: the five kinds of arrow,
loops, test buttons, shared lines and hops, related and outside boxes, unavailable, failed and running, check marks,
simulated and sandbox states, and (when they're on) the lookup-table and connector marks. It starts closed and
remembers whether you left it open.

## Layout

The **Layout** menu:

- **Frame** and **Note**: see [Frames and notes](#frames-and-notes).
- **Auto-arrange**: lays the function out again automatically, boxes you moved too. Boxes you **Keep in place** stay
  where they are, every framed box stays in its frame, and folded sections are laid out as one box. Undo puts your own
  arrangement back. Every import lays out what it brings in.
- **Flow left to right** / **Flow top to bottom**: which way the function reads. Top to bottom is like a sequential
  function chart: what sets things off at the top, arrows leaving each box by its bottom edge. Each function keeps its
  own direction. Switching lays the whole function out again and lets go of boxes kept in place (Undo puts it all
  back). A row that would get too wide wraps: inputs move up a row and end points down a row.
- **Arrows…**: [the Arrows menu](#the-arrows-menu).
- **Show** (switches, each yours alone and kept per function):
  - **Show outside items** and **Show related suggestions** ([In the function, outside it, and
    related](concepts.md#in-the-function-outside-it-and-related)).
  - **Bundle boxes wired alike**, **Draw lookup-table arrows only when selected** and **Draw long arrows as
    connectors** ([Big functions](big-functions.md)).
  - **Show Node-RED flows** ([Node-RED](node-red.md)).

**Moving boxes.** Drag a box to move it. Once you've moved one, every box stays where it is now until the next
Auto-arrange, so the function is arranged by hand from then on. Each move is an Undo step. On a touch screen, hold a
box for half a second (until it lifts and the phone buzzes), then drag.

**Keep in place** (in a box's **More**) pins a box: Auto-arrange leaves it where it is, and lays everything else out
clear of it.

**Compact rows** (last under **Show**, and in [Find or do anything](#finding-anything)) puts less space between the rows of lists, panels and
pages, for you. The boxes on the board stay as they are, and on a touch screen buttons keep their size.

## Frames and notes

**Frames** group part of a system under a title ("Night mode", "Alerts").

- **Layout → Frame** puts a new frame in the middle of the view and selects it. Drag boxes into it.
- **Select a frame** by clicking its title or its border. Its handles appear on every corner and side to resize it,
  and a bar above it has:
  - the drag grip and its name, to move it (with everything inside it);
  - **Arrange inside**: lays out only the boxes in this frame;
  - **Move frame alone**: drag the frame without what's inside it (or hold **Alt** while dragging);
  - **Rename** (or double-click the title) and **Delete** (what's inside stays).
- From the keyboard: **Shift+arrow** resizes a selected frame, an arrow key on a focused handle moves that edge, and
  **Alt+arrow** moves the frame alone. Every change is an Undo step.
- A box is in a frame when its center is inside it (in the smaller of two that overlap). Auto-arrange keeps every
  framed box inside its frame, growing the frame if it needs more room, and lays the rest out clear of the frames.
- A frame can be made a [section](big-functions.md#sections), which can fold into one box or open on its own.

**Notes** are text on the board. **Layout → Note** puts one in the middle of the view, ready to type in. Drag it by its
heading to move it; **×** on its heading deletes it (Undo brings it back).

Frames, notes and positions belong to the function and are shared with every administrator.

## Moving around

- **Drag** the board's empty space to move around; on a touch screen, swipe.
- **Scroll** (or pinch) to zoom, toward the pointer.
- The **− ▢ +** buttons at the bottom right zoom out, fit and zoom in. **Fit** first fits everything at a readable
  size; pressed again on a big function it zooms out to show everything, and again goes back to a readable size. With a box
  selected there is one more, **Fit the selection**: the box and what it is joined to, in the room there is.
- Selecting something out of view (from Find, Problems, a run, a step in the sandbox) brings it into view.

The board remembers where you were in each function, for you.

## Undo and Redo

**Undo** and **Redo** in the toolbar (or **Ctrl+Z**, **Ctrl+Shift+Z** and **Ctrl+Y**; **⌘** on a Mac) take back and
redo what the board did in this session: moving boxes and frames, making and deleting functions and items, adding and
removing pieces, saving from Edit, the arrow editor and the builders, Pause and Resume, Replace, imports, and saves made
in Home Assistant's editor opened from the board. Point at Undo to see what it will undo.

If what a step changed has been changed somewhere else since (in Home Assistant's editor, on another board), Undo says
so and asks before writing over it. A step that can't be taken back is refused before anything is written. The last 50
steps are kept until you leave the page. More: [Snapshots and Undo](snapshots.md#undo-and-redo).

## On a phone or a narrow screen

On a phone, a tablet or a small dashboard column the board works the same, laid out for the space:

- A function opens on its [list](#the-list), which reads better at this width than a graph you have to pan. **Board**,
  beside the function's name, shows the boxes and arrows.
- The left column opens from the list button at the top left and closes when you pick a page or a function.
- The header is two rows. The first is the function's name with its menu. The second has the counts at the left (how
  many automations are off, in fewer words here: "1 of 4 off"; problems; dismissed) and **Board | List** with **Undo**
  and **Redo** at the right. With no counts to show, Board | List and Undo, Redo go beside the name when there's room.
- The list's **Find**, its order, the number of pieces and the **?** are one line. While you type in Find, the order
  steps aside to give it the room.
- A row's words always keep their room: where its buttons would squeeze them, the buttons go on a line under the words.
- Pages stack into one column, with their main button in a bar at the foot.
- The toolbar is a bar along the bottom. It has no **Now**: close the panel to be back.
- The magnifier at the top [finds or does anything](#finding-anything), over the whole screen.
- On the board: swipe to move around; pinch to zoom; hold a box for half a second to move it.
- **The panel is a sheet.** Tap a row (or a box) and its [panel](#the-panel) comes up from the bottom, two thirds of
  the screen high, with what you tapped still in sight above it. Tap another row above the sheet and the panel moves to
  it. The grip at the sheet's top: tap it (or drag it up) for the whole screen, tap again (or drag part of the way
  down) for two thirds, drag it far down to close. The function's own panel (Edit, Problems, Checks) is a sheet too.
- The lenses (History, Sandbox, Versions), Home Assistant's editor and dialogs fill the screen.
- In the Home Assistant app, Home Assistant's editors open full screen, and Back returns to the board.

![The Garage function on a phone as a list, a row's panel as a sheet over it, the toolbar along the bottom](images/phone.png)

## As a dashboard card

The board can also be a card on a dashboard. Only administrators see the board in it; anyone else sees a line saying
it's for administrators.

1. Turn on **Make the Functions card available on dashboards** in the integration's options (**Settings → Devices &
   services → Functions Board → Configure**).
2. Add a manual card with:

   ```yaml
   type: custom:functions-board
   ```

It needs room: a **panel** view gives it the whole page, or in a **sections** view give it a section as wide as the
view (`column_span`). Without the option, a dashboard resource works too: **Settings → Dashboards → ⋮ → Resources**,
the URL `/functions_board_static/functions-board.js` as a JavaScript module.

![A dashboard: tiles for the garage door, its open timer and auto-close in a row, and below them the Functions card across the view](images/dashboard.png)

## How the arrows are worked out

Each automation's and script's config is read for:

| Arrow | Color | Comes from |
| --- | --- | --- |
| triggers | orange | state, numeric state, event, MQTT, time, sun, zone, device and purpose-specific triggers (`light.turned_on`, `door.opened`…) |
| is checked or read by | grey, dashed | conditions, and entities named in templates |
| changes | blue | the targets of actions: entities, devices, areas, floors and labels |
| runs | aqua | script calls (`script.turn_on` and calling a script directly) |
| is read by | grey, dotted | what template helpers, trigger-based template sensors and other derived helpers (min/max, threshold, utility meter, group…) read |

Things worth knowing:

- **Targets through an area, floor, label or device** are resolved by Home Assistant itself, so an action on "the
  kitchen" draws arrows to the lights in the kitchen.
- **Blueprint automations** are read as Home Assistant fills them in.
- **Scenes and groups** say on their box how many things they set or hold, without an arrow to each.
- **A notification's buttons** are boxes of their own, with arrows to the automations that answer them.
- **Lookup tables** (variables that list entities) draw an arrow from every entity in them; [lookup
  tables](big-functions.md#lookup-tables) can draw those only when you select a box.
- **Templates** draw a check arrow from each entity they name. A template that reads a whole domain or every state
  can't be drawn entity by entity.
- **Loops** (an amber glow) are effects that can set their own automation off again. Effects that can't fire the
  trigger aren't counted: closing a door doesn't fire a trigger on it opening, cancelling a timer doesn't fire
  `timer.finished`, turning a light off doesn't fire a trigger on its brightness.
- **Node-RED flows**, when shown: each wired group is a box, with arrows to the entities its nodes trigger on, read and
  change, and the scripts they run ([Node-RED](node-red.md)).
- **Not followed**: AppDaemon, pyscript and other code outside Home Assistant's own automations and scripts.

If an arrow is missing or wrong, please [report it](troubleshooting.md#reporting-a-problem): the automation's YAML is
usually all it takes to fix.
