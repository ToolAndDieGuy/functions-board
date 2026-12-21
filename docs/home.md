# Home

What the board opens on: every function in this home, the ones that need you first, with what's worth a look across
the whole home above them and what no function has yet below.

- [Getting there](#getting-there)
- [Worth a look](#worth-a-look)
- [Functions](#functions)
- [Not in any function yet](#not-in-any-function-yet)
- [Pages and addresses](#pages-and-addresses)

## Getting there

The board opens on Home when you open it from Home Assistant's sidebar. **Home** at the top of the left column goes
back to it from anywhere. A link or bookmark to a function still opens that function. Below Home, the column has the
whole-home tools: Sort into functions, Home health, Labels, Snapshots, Replace, Template Studio, and
[Blueprints](blueprints.md), the project's blueprints to import into Home Assistant.

With no functions yet there is no Home: the board shows the welcome, and [Import](import.md) is the way in.

## Worth a look

[Home health](home-health.md)'s counts, each one a way into its section: conflicts, steps that can't work as written,
templates to look at, what reads something that's gone, helpers and blueprints nothing uses, configuration, runs.

- Home looks at the whole home by itself a moment after it shows, and says when ("As of 2 minutes ago").
- Template traps and attributes take longer to read, so they're counted only once Home health has been opened. Until
  then Home counts the [templates not true in a while](home-health.md#templates-not-true-in-a-while) by themselves.
  Home never shows a number it hasn't worked out.
- **Check every function** runs every function's saved checks, and the line beside it says how the last run did.
- None of it is an error by itself, and nothing here means something is safe to remove.

## Functions

A card for each function: its name and icon, what's in it, when it last ran, how its saved checks did in the last
**Check every function**, and at most one tag:

- **N problems** (red): something it uses is broken or gone. See [Problems](problems.md). While Home Assistant is
  still starting, nothing is counted (integrations being set up have no entities or actions yet); the count comes as
  soon as it has started.
- **N checks to look at** (amber): a saved check failed, was unsure or couldn't run.
- **Paused** (amber): the board's own **Pause** turned its automations off, and they are all still off. A function
  with some automations off for your own reasons is not called paused, and once one that Pause turned off is on again
  the tag goes (the toolbar then says **Partly on**, with the way to turn the rest back on).
- **3 of 10 automations off** (gray): how many of its automations are turned off right now, whoever turned them off.
  It is a count, not a warning: one may be off for the season, or left off after trying something. An automation
  that is unavailable (neither on nor off) isn't counted as off: it is said apart (**1 unavailable**). All of them off
  reads **All 10 automations off**. An automation disabled in Home Assistant's own settings isn't counted.

The ones with a red or amber tag come first, in that order, then the rest by newest run; the gray count moves no
card. A click opens the function. Every function has its card here on a phone too: the page scrolls.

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
step. Organize only is enough. Nothing else about the automation changes.

More than ten are the first ten and **Show all N**. On a narrow board the list is one row until you open it.
**Sort them into functions** opens [Import](import.md) for making functions of many at once.

## Pages and addresses

Home, Home health, Labels, Snapshots, Replace and Sort into functions are pages, each with an address of its own under
the board's (`…/functions/-/health`, `…/functions/-/labels/<label>` and so on). So the browser's Back and Forward move
between them, a reload stays where you were, and a bookmark can point at one. The function's board under a page stays
as you left it.

On a dashboard card the board has no address of its own; pages work the same there, without the browser's Back.
