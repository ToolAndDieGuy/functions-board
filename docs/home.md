# Home

What the board opens on: every function in this home, in the order you choose, with what's worth a look across the
whole home above them and what no function has yet below.

- [Getting there](#getting-there)
- [Across the home](#across-the-home)
- [Functions](#functions)
- [The order they are in](#the-order-they-are-in)
- [A function's areas](#a-functions-areas)
- [Not in any function yet](#not-in-any-function-yet)
- [Pages and addresses](#pages-and-addresses)

## Getting there

The board opens on Home when you open it from Home Assistant's sidebar. **Home** at the top of the left column goes
back to it from anywhere. A link or bookmark to a function still opens that function. Below Home, the column has the
whole-home tools: Sort into functions, Home health, Labels, Snapshots, Replace, Template Studio, and
[Blueprints](blueprints.md), the project's blueprints to import into Home Assistant.

With no functions yet there is no Home: the board shows the welcome, and [Import](import.md) is the way in.

## Across the home

One line about the whole home, where the counts above it are about functions: what [Home health](home-health.md) found, and
when that was read. "Across the home · 1 conflict · 2 not used by anything · read 2 minutes ago". With nothing to look at it says
**Nothing found**. Each count is a way into its section; on a phone the line as a whole opens Home health.

- Home looks at the whole home by itself a moment after it shows. It looks again when its last look is more than ten minutes
  old, and within a minute of a change to an automation, a script or a label.
- Template traps and attributes take longer to read, so they're counted once Home health has been opened, and until then the
  line ends in "without the templates". The [templates not true in a while](home-health.md#templates-not-true-in-a-while)
  are counted by themselves meanwhile. Home never shows a number it hasn't worked out.
- If something couldn't be read, the line says so: "not everything could be read", or "Nothing found in what could be read".
- What you [dismissed in Home health](home-health.md#dismissing-a-row) isn't counted, and neither is an automation written in
  YAML without an `id`: that is listed there, and nothing is wrong with it.
- **Check every function** runs every function's saved checks. (On a phone it is in Home health.) When Home Assistant was updated
  since they last ran, the line says that too. How each function's checks stand is on its own card.
- None of it is an error by itself, and nothing here means something is safe to remove.

## Functions

At the head of Home are three counts: **All**, **Need a look** and **Paused**. Each is also a filter: press one and
only those functions' cards show, in the order you have them, with "2 of 9" beside the heading. They overlap (a paused
function may also have a problem). A count that has come down to none says so, with **Show all**.

**Need a look** counts a function that has a problem, an automation whose last run failed, a saved check that fails or
can't say, or something worth a look on its board. The order **Problems, most first** goes by the same. Something
[dismissed](home-health.md#dismissing-a-row) on another device leaves the count here too, at once.

A function that needs a look says why in **a line of its own under its name**: "1 of 2 checks failed", "2 problems", "Last run
failed", "1 worth a look". The most pressing one, when there are several. Press the line and you are there: at that check, open,
or in History at the runs of the automation that failed, or in the function's Problems. The arrow at the top (**Back to Home**), or the browser's Back,
brings you back to that line. The name opens the function's board.

Under each card are three ways in: **Edit**, **Checks** and **History** open that function at its own Edit, its saved
checks or its History. On a phone's rows they are behind the **⋮** at the end.

**Cards | Rows**, beside the order, shows the functions as cards or one to a line: a row has the same name, tag,
last run and checks as its card, with the three ways in as icons at its end, so many more functions are in sight at
once. The choice is your own and kept, one for a wide screen and one for a phone. A phone starts with rows: there a row
is the function's name, when it last ran and why it needs a look, if it does.

A card for each function: its name and icon, what's in it, when it last ran, and at most one tag. Across it are **the
past two weeks**, a bar a day for how often its automations ran, the part that failed marked in red. Under that are
figures for the same days:

- **Runs**: how often its automations ran, with an arrow when that is clearly more or fewer in the second week than in
  the first.
- **Failed**: how many of those runs ended in an error, in red while the last run of one of its automations is one of them.
- **Stopped**: how often a trigger fired and a condition said no. A **+** means there were likely more: Home Assistant
  keeps only the last few of these for the board to count.
- **Checks**, on a function that has saved checks: how many pass of all, as 2/3, wherever they were last run. One made or
  changed since it was run, or whose function changed, isn't among those that pass.

The integration counts these itself, from when 0.39.0 is installed. Until it has two weeks, a card says how many days
its figures are of. A function whose automations didn't run on any of those days says that in a line ("No runs recorded in the past
14 days"), and one with no automations has no figures. Scripts aren't counted.

As rows, a function has the small bars and its checks in words; point at the bars for the numbers.

Why a function needs a look, on its line:

- **N problems** (red): something it uses is broken or gone. See [Problems](problems.md). While Home Assistant is
  still starting, nothing is counted (integrations being set up have no entities or actions yet); the count comes as
  soon as it has started.
- **Last run failed** (red): the newest run of one of its automations ended in an error, as [Home
  health](home-health.md#runs) lists it.
- **1 of 2 checks failed** (red): a saved check didn't come out as it should. "Couldn't tell" (amber): one can't say.
- **N worth a look** (amber): something in its Problems that isn't an error.

And beside its name, how much of it is on:

- **Paused** (gray): you, or an automation, paused it with [Pause](building.md#pause-and-resume), and nobody has
  resumed it yet. A function with some automations off for your own reasons is not called paused.
- **3 of 10 automations off** (gray): how many of its automations are turned off right now, whoever turned them off.
  It is a count, not a warning: one may be off for the season, or left off after trying something. An automation
  that is unavailable (neither on nor off) isn't counted as off: it is said apart (**1 unavailable**). All of them off
  reads **All 10 automations off**. An automation disabled in Home Assistant's own settings isn't counted.

None of it moves a card: they stay in the order you chose. A click opens the function. Every function has its card here on
a phone too: the page scrolls.

## The order they are in

**Sort**, at the right above the cards, says how they are sorted and opens the ways there are. The list of functions
in the left column is in the same order.

| Sort | Order |
|---|---|
| **A to Z** | by name; what it starts as |
| **Problems, most first** | the most errors, then last runs that failed, saved checks that didn't pass, and the most worth a look |
| **Area** | under a heading for each area, those with none last ([a function's areas](#a-functions-areas)) |
| **Size, biggest first** | the most pieces in it, devices included |
| **Recently ran** | the newest run of any of its automations and scripts |
| **Recently changed** | the last edit of anything in it, or a version made active; the card says when |

Functions that come out alike are by name. **Recently changed** is what the integration has noticed, up to a minute
or so after an edit, and it counts what changed while Home Assistant was off. For a function it hasn't seen change
yet, it is the time of its newest version, or when it was made.

**Custom order…**, at the bottom of the menu, is for an order of your own:

1. The menu goes, and every function gets a handle. They start in the order that was showing.
2. Drag each one by its handle to where you want it. Held near the top or bottom, the page scrolls. Without dragging:
   click or tap a handle for **Move to the start**, **back one**, **forward one** and **to the end**, or use the arrow
   keys, Home and End on it.
3. Give it a name if you like, then **Save**. **Cancel** leaves everything as it was.

The menu then reads the order's name: **Custom**, unless you gave it another. You can keep up to ten, each picked from
the same menu. With one showing, the menu also has **Change** and **Delete** for it; a deleted one comes back with the
message's **Undo**. A function made after an order was saved is at its end, until you put it somewhere.

The order and your saved ones are yours: another person signed in to Home Assistant has their own. They are the same
on every device you use.

## A function's areas

A function can be given areas, for sorting by them: open it, then **⋮ → Edit name, icon, color, areas** (also in the
**⋮** beside its name in the left column), and pick from the areas in Home Assistant. With more than one, it is under
the first you picked, and its card names the others. One Undo takes the change back.

They are kept by the board, for everyone who uses it. Nothing in Home Assistant is moved to them: a function's
[device](home-assistant.md) is deliberately given no area, since something like *turn off every switch in the garage*
would then reach the function's own **Pause** switch. A saved version doesn't hold them, so making one active leaves
them as they are.

## Not in any function yet

The automations and scripts no function has. It's read a moment after Home shows, and again by itself when you make
an automation or give one a label, so there's nothing to rescan. A [parked](versions.md#parked-pieces) piece isn't
listed: it belongs to the function it is parked for, and is listed there (its Problems) and in
[Home health](home-health.md#parked-and-kept). Home's card for Home health counts the parked pieces worth a look.

Each row says what it is and what it's wired to:

- **A function is suggested only for wiring.** "Starts from *Garage open timer*, in Garage" means the automation's
  own configuration names a piece of that function: it starts from it, changes it, runs it or checks it; or a piece of
  the function runs it or turns it on and off; or both start from the same device. A name, an area or a date never
  suggests anything. One wired to no function says so.
- **Add to *that function*** on a suggested row, and **Add to…** on every row, which lists every function.
- "with 1 helper or scene only it uses" means a helper or scene nothing else names, in no function: it gets the label
  too, so the function arrives whole.

Adding puts the function's label on it (and files it under the function's category if it has none), as one **Undo**
step. Nothing else about the automation changes.

More than ten are the first ten and **Show all N**. On a narrow board the list is one row until you open it.
**Sort them into functions** opens [Import](import.md) for making functions of many at once.

## Pages and addresses

Home, Home health, Labels, Snapshots, Replace and Sort into functions are pages, each with an address of its own under
the board's (`…/functions/-/health`, `…/functions/-/labels/<label>` and so on). So the browser's Back and Forward move
between them, a reload stays where you were, and a bookmark can point at one. The function's board under a page stays
as you left it.

On a dashboard card the board has no address of its own; pages work the same there, without the browser's Back.
