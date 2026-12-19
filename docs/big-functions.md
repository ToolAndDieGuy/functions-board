# Big functions

A function with a handful of boxes reads at a glance. One with fifty (an alarm system, a whole floor's heating, a
house-wide notification hub) needs help. Four tools keep a big function readable; each can be used alone, and
together they roughly halve the size of a big board. [All the documentation](README.md).

- [Which tool for which problem](#which-tool-for-which-problem)
- [Bundles](#bundles)
- [Lookup tables](#lookup-tables)
- [Connectors](#connectors)
- [Sections](#sections)
- [More room where arrows squeeze](#more-room-where-arrows-squeeze)
- [A big function stays quick](#a-big-function-stays-quick)

## Which tool for which problem

| What you see | What helps | On by default |
|---|---|---|
| A tall column of boxes all wired the same way (thirty settings one automation reads) | [Bundles](#bundles) | yes |
| Arrows from every device into one script that looks them up in a table of variables | [Lookup tables](#lookup-tables) | no |
| Arrows crossing the whole board, or wrapping from one row of a wide function to the next | [Connectors](#connectors) | no |
| A part of the function you think of as one thing, taking up a lot of room | [Sections](#sections) | you make them |

Bundles, lookup tables and connectors are switches in **Layout → Show**. They're your own: they change only what you
see, for that function, and nobody else's board. Sections are part of the function's layout and shared; folding or
opening one is your own view.

## Bundles

Some functions have many boxes wired exactly alike: thirty settings that one automation reads, ten sensors that each
start the same automation and are read by the same two scripts. Drawn one by one, that's a column thousands of pixels
tall, or dozens of arrows side by side. The board puts boxes wired alike into a **bundle**.

**What makes a bundle.** Four or more boxes with exactly the same arrows, of the same kinds, to and from the same other
boxes; or three alike that share arrows with two or more boxes. A box wired even slightly differently is never in one.

**How it looks.**

- **A tray** holds the boxes as a compact grid, named for what they share: "12 read by Fan control", "10 that start
  Night check", "4 changed by Close up".
- **One arrow** for each thing they share, drawn thicker and marked with how many arrows it stands for.

**Nothing is hidden.** Every arrow a member has is one of the bundle's: pointing at a box in the tray traces the tray's
arrow, selecting it lights it, and History, the sandbox and live runs light it just as they would the box's own.
A problem or a live run on any member marks the tray's arrow. A tray's arrow carries no ✓ or ✕: turn bundles off
for the function to see each member's checks.

**Moving them.**

- **Drag the tray's heading** to move its boxes together (one Undo moves them back).
- **Drag one box out** and it leaves the bundle, with its own arrows again.
- **Keep as frame** (the button on the tray's heading) makes the tray a [frame](board.md#frames-and-notes) of your own,
  so its boxes stay together when you Auto-arrange.

Bundles are worked out afresh every time the board is drawn, from where the boxes are now. They're never saved, so
they can't go stale: add a box wired the same way and it joins.

**Turn them off** for a function with **Layout → Show → Bundle boxes wired alike**.

## Lookup tables

A script that serves several devices often starts with a table of them, as variables:

```yaml
variables:
  units:
    north: { switch: switch.north_plug, power: sensor.north_power }
    south: { switch: switch.south_plug, power: sensor.south_power }
sequence:
  - action: switch.turn_off
    target:
      entity_id: "{{ units[unit].switch }}"
```

The board finds every entity in that table and draws an arrow from each one, so a table of twenty entities is twenty
arrows from wherever those devices sit, often right across the function.

**Layout → Show → Draw lookup-table arrows only when selected** draws an arrow whose only source is a `variables`
block (a script's or automation's variables, a variables step, or `trigger_variables`) only while either end is
selected. With it on:

- The box that looks things up is marked with how many it looks up; point at the mark to see them.
- What it looks up gets a small mark too.
- A box that's only looked up (no other arrows) is grouped as "only looked up in a table", rather than as having no
  arrows.
- **Auto-arrange** lays the function out without those arrows, so it gets smaller: half the size, or less, for a
  function built around such tables. The board offers to Auto-arrange when you turn it on.

An entity that's also named in a trigger, a condition or a step keeps its arrow: only arrows that come from the table
alone are held back. Where used, Home health, Problems and the sandbox read the configs, not the drawing, so they still
see everything.

## Connectors

Some arrows have to cross a function: a setting read at the far end, a script that runs back to the start, an arrow
that wraps from one row of a wide function to the next. **Layout → Show → Draw long arrows as connectors** marks such
an arrow at its two ends instead of drawing it across, like the off-sheet connectors on an electrical drawing.

- The box it leaves shows how many long arrows go out, and the box it reaches how many come in. Point at a mark to see
  where they go.
- **An arrow is long** when it skips three or more columns, or runs back two or more. That's worked out before the
  layout, so **Auto-arrange** lays the function out without them (the board offers to when you turn it on).
- One drawn far against the flow where the boxes are now (across the fold of a wide function, or because you moved a
  box) is a connector too.
- **It's drawn when it matters**: while either end is selected, while a chain that runs through it is lit, and while a
  run from History or the sandbox uses it.
- The box's **More** lists where its long arrows go (**Go to …**) and come from (**Go from …**); each takes you to the
  box at the other end.
- A box with only long arrows is grouped as such, rather than as having no arrows.

## Sections

A part of a function you think of as one thing (the pause and resume of an alarm, the night-time part of the
heating) can be a **section**: a [frame](board.md#frames-and-notes) that holds a list of its pieces. A section can be
folded into one box, or opened on its own.

### Making a section

1. Draw a frame around the pieces (**Layout → Frame**, then move and resize it), or use a frame you have.
2. Select the frame and choose **Make a section** on its bar. What's inside it is its list of pieces.

The frame's heading now says what it holds ("3 scripts · 1 automation").

**The list is yours to change; the board never changes it by itself.**

- **More → Add to section** on a box puts it in.
- **More → Take out of section** takes it out.
- Dragging a piece out of its frame asks whether to take it out (**Take it out**), and changes nothing until you say.
- A piece can be in one section at most.

Making a section, changing its list and **Turn back into a frame** (on the frame's bar) are each an Undo step, and
shared with everyone who opens the board.

### Folding

**Fold** (on the section's bar) draws the section as one box, where the frame's corner was:

- It shows the section's name and what it holds ("Pause and resume", "3 scripts · 1 automation"), and takes the focus
  like any box: **Enter** on it selects it and moves to its bar.
- Its pieces aren't drawn, and their arrows become one arrow to each box outside the section they're wired to.
- It lights when a chain or a run goes through its pieces, and shows their problems.
- **Auto-arrange** lays it out as one box and moves its pieces with it, so they're where you left them inside it when
  you unfold.

Folding is your own view, like the switches under **Layout → Show**: it isn't an Undo step and no one else sees it.
Asking for a piece (from Find, Problems, a run or **Go to**) unfolds its section and says so. **Unfold** on the folded
box's bar draws the pieces again.

### Opening

**Open** (on the section's bar) shows the section on its own:

- its pieces, and only the boxes outside it they're wired to, drawn dashed so you can tell them apart;
- at places of their own: **Auto-arrange** here lays out only the section's view, and nothing on the whole function
  moves;
- no frames or notes.

A dashed box's **More → Show on the whole function** closes the section and selects that box on the whole function.
The bar at the top (the function's name, then the section's) takes you back.

## More room where arrows squeeze

Auto-arrange also widens the board where arrows had to squeeze: between columns, and between rows where arrows run back
across the function. Arrows leaving one side of a small box start at least 10 px apart. If two arrows into one small
box still end up close together, a connector or a lookup table usually frees the side.

## A big function stays quick

Laying a function out and finding its arrows' routes takes longer the bigger and more tangled it is: nothing you'd
notice for a usual function, a second or more for one with over a hundred boxes and arrows. Three things keep the
board answering:

- **A big function is laid out off the page.** Opening it, **Auto-arrange**, switching the flow's direction and the
  **Layout → Show** switches say **Laying out a big function…** while the work is done beside the page, not on it. The
  toolbar, the list and the rest of the board keep answering meanwhile, and what was on the board stays until the new
  layout is in.
- **Dragging a box stays smooth.** In a big function the boxes move at once; the arrows dim while their new routes are
  worked out, and are drawn again when they're in (when you pause or let go).
- **Nothing is worked out twice.** A layout, and a set of routes, is kept for as long as the page is open by what it
  was worked out from: the same boxes, arrows and switches. Going back to a function you opened earlier, or drawing
  one again after something that doesn't move its boxes, is immediate.

A usual function never notices any of this: it is laid out at once, as ever. If your browser can't run the board's
worker, big functions are laid out on the page as before; nothing else changes. A layout the worker hasn't finished in
90 seconds is given up there (the board notes it in the browser's console and in the Diagnostics file), and from then
on big functions are laid out on the page.

Still worked out on the page: Auto-arrange in a function that has frames, and folding a section.
