# Home health

**Home health**, in the list's **Tools**, is what's worth a look across the whole home, where [Problems](problems.md)
shows one function. None of it is an error by itself, and nothing in it means something is safe to remove.
[All the documentation](README.md).

- [Opening it](#opening-it)
- [Check every function](#check-every-function)
- [Conflicts](#conflicts)
- [Helpers nothing uses](#helpers-nothing-uses)
- [Configuration](#configuration)
- [Runs](#runs)
- [What it reads](#what-it-reads)

## Opening it

**Tools → Home health** opens a dialog in sections. It reads everything once when it opens ("Looking through every
automation, script, helper, flow and dashboard…") and changes nothing. Each line has:

- **Show** or **Problems**: the item on its function's board, or that function's problems;
- **Open**, **Edit**, **Settings** or **Runs**: Home Assistant's own page for that item;
- a **⋮** with the rest.

## Check every function

Replays every function's [saved checks](testing.md#saved-checks) in the sandbox, one function after another. Nothing is
sent to your devices.

- **Check N functions** starts it. It says which function it's on ("Checking 3 of 12: Garage…") and has **Cancel**,
  which stops after the function in hand; what was checked is kept on each function's Problems.
- When it's done, it lists the functions with a check that failed (or couldn't tell), each with **Problems**, or says
  every check passed.
- It remembers when it last finished and on which Home Assistant version ("Last checked yesterday, on Home Assistant
  2026.12.1").

**Do it after Home Assistant updates.** When the board sees that Home Assistant's version has changed since every
function was last checked, the **Home health** button in Tools gets a dot, and the dialog says "Home Assistant was
updated from 2026.12.1 to 2026.12.2 since every function was last checked."

A function with no saved checks has nothing to check. [Testing](testing.md) explains how to make good ones.

## Conflicts

Two automations anywhere in the home that **start from the same thing** and command **the same device opposite ways, or
to different values**: one turns the porch light on and another turns it off, both when motion is detected; one opens a
cover and another closes it, both at 07:00.

- "The same thing" is the same entity changing to the same state, the same event, or the same time (written either
  way: `07:00` and `07:00:00` are the same).
- Opposites: on and off, open and close, lock and unlock, arm and disarm; or two different values for the same setting.
- Two automations turning a light on and off from *different* causes (motion detected, motion cleared) is the usual
  pattern and isn't a conflict.
- Templates, toggles and values worked out at run time are left out: the board can't know what they'll do.
- Their conditions may keep them apart: then it's fine. Within one function, the same conflict is one of its
  [problems](problems.md#what-it-finds), where you can dismiss it.

## Helpers nothing uses

Toggles, numbers, texts, dropdowns, dates, buttons, counters, timers and schedules that **no automation, script,
helper, group, scene, Node-RED flow or dashboard names**. It says what it looked through ("13 automations and scripts,
the helpers that read others, groups and scenes, 1 dashboard").

You may still use one by hand, or another integration may, so it never says one is safe to remove. Before deleting
one, look at [Where used](where-used.md).

## Configuration

- **Couldn't load**: an automation Home Assistant couldn't load: its configuration has an error, and Home Assistant's
  log says what.
- **No id**: an automation set up in YAML without an `id`. Home Assistant keeps no record of its runs, and it can't be
  edited in the UI. Add `id:` with any unique text to fix it.
- **Shared names**: automations and scripts with the same name, which are hard to tell apart in logs and runs.
- **References that are gone** in automations and scripts that aren't in any function (those in one are its Problems).

## Runs

From the last few runs Home Assistant keeps of each automation:

- **Its last run ended in an error**, with what the error said.
- **Skipped by its mode**: it was started again while it was still running, and its mode skipped some of its last runs
  ("skipped 3 of its last 5 runs"). Often a sign it should be `restart` or `queued`.
- **Runs too fast**: all its kept runs came within a minute ("ran 5 times in 12 s"), often a loop or a noisy trigger.

## What it reads

Every automation's and script's config, what derived helpers read, the Node-RED groups last read (when you show them),
your dashboards' configs, and the traces Home Assistant keeps of automations' runs. It reads them once when it opens;
close and open it again to read them anew. It changes nothing. The board keeps, for you only, when every function was
last checked and on which Home Assistant version.
