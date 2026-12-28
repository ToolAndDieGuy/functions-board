# Problems and quiet automations

Rename or remove an entity, and Home Assistant leaves every automation that used it pointing at nothing. Nothing warns
you: the automation just stops doing its job. The board looks for that, and more. [All the documentation](README.md).

- [Where problems show](#where-problems-show)
- [Red and amber](#red-and-amber)
- [What it finds](#what-it-finds)
- [The problems list](#the-problems-list)
- [Dismissing a problem](#dismissing-a-problem)
- [Ignoring for good](#ignoring-for-good)
- [Quiet automations](#quiet-automations)
- [Templates not true in a while](#templates-not-true-in-a-while)
- [Parked](#parked)
- [Repairs in Home Assistant](#repairs-in-home-assistant)
- [Fixing a problem](#fixing-a-problem)

## Where problems show

- **In the function list**: a red count beside each function with problems.
- **In the function's header**: the problems chip ("2 problems"). Click it for the list, which is the **Problems**
  tab of [the function's own panel](board.md#the-functions-own-panel), with its count on the tab.
- **On the board**: an alert icon on each box involved (red or amber), and the arrows involved are marked. Point at the
  icon to read what's wrong.
- **In Home Assistant's Repairs**, for what's gone ([below](#repairs-in-home-assistant)).

Problems are worked out for every function in the background, and the open one keeps up as states and configs change.
It only reads.

Problems is about one function. What's worth a look across the whole home is [Home health](home-health.md).

[Home](home.md#functions) says of each function what is most pressing, in a line under its name, and pressing that line opens it: the
function's Problems, or the check or the runs it is about.

## Red and amber

- **Red** stops something working.
- **Amber** may be on purpose, or may just be worth a look.

## What it finds

**Red:**

- an entity that doesn't exist (renamed or removed?);
- an entity no integration provides any more (not loaded);
- a device, area, floor or label that's gone;
- an action whose integration isn't set up;
- an automation Home Assistant couldn't set up;
- a [saved check](testing.md#saved-checks) that fails on the current configs.

**Amber:**

- something unavailable or disabled (a device unplugged, an entity switched off);
- an automation that's turned off (not while the function is [paused](building.md#pause-and-resume));
- **a state trigger that starts both ways**: From lists two or more states and there's no To, so `from: [off, on]`
  starts on the stove turning on, and again on it turning off;
- **two automations pulling one device two ways**: they start from the same thing and one turns the light on while the
  other turns it off (both when motion is detected), or one opens the door and the other closes it, both at 07:00.
  Two automations turning a light on and off from *different* causes (motion detected, motion cleared) is the usual
  pattern and isn't one. Their conditions may keep them apart: then dismiss it;
- a saved check that couldn't finish because it needs an answer ("Replay it to answer").

## The problems list

The problems chip opens the list in the panel beside the board (the function's **Problems** tab), red ones first. Each row says what's wrong and where ("Garage: left
open · trigger 1"), with:

- **Show**: select the box on the board;
- **Edit {automation}**: open it in Home Assistant's editor;
- **Replace…**: for something that's broken or gone, replace it everywhere ([Replace](replace.md));
- **Replay**: for a failing check, in the sandbox. Its row leads with what is wrong ("Garage open timer should end idle; it ended
  active") and then says in which check. The way back at the top of the sandbox comes back to the row;
- **Dismiss**, apart at the end of the row, and in its **⋮**, **Ignore for good**;
- for two automations that may pull one thing two ways, **Look into it** and **That's intended** in place of those
  ([Conflicts](home-health.md#conflicts)).

What would fix it is the first button of a row, and the rest is in its **⋮**. With nothing wrong it says so, and what was looked at:
what the function's automations and scripts point at, its saved checks, and whether two of them pull one thing two ways.

## Dismissing a problem

A problem you know about (a device unplugged for the winter) can be **dismissed**. It leaves the count, the list's
badge and the marks on the board, and goes under **Dismissed** in the header, where **Bring back** returns it.

- Dismissals are kept with the function and shared between administrators: it is dismissed in this function, on every board.
- A dismissal is forgotten once its problem has been gone for a day, so if the problem comes back later, it shows
  again.
- A trigger that starts both ways is also pointed out in the sandbox's timeline when it happens, with **Dismiss**
  beside it.

## Ignoring for good

**Ignore for good**, on a problem or a dismissed one, hides it for good: not in the count, not under Dismissed, and not
even if it goes away and comes back. The problems list says how many are ignored for good, and **Bring them back as
dismissed** puts them under Dismissed again.

## Quiet automations

An automation that hasn't run in a long time is often one nobody needs any more, or one that stopped working without
anyone noticing. Since 0.39.0 these are part of **Not as usual**, with everything else that isn't as usual for an
automation (see [Runs](home-health.md#runs)): one list, one count in the header (**3 unusual**), on the Problems tab and
on the function's row.

- An automation that had a rhythm of its own is held to that: *hasn't run since Dec 20 (5 days ago). It used to run about
  every day.*
- One with no rhythm to go by is listed once it has been **30 days** without a run, or **90 days**, **a year**, or **only
  never run**: choose under the list. One made more recently than that isn't counted.

Each row has **Turn off** (Undo turns it back on) or **Edit**, and **That's intended**, which takes it off the list on
every board until it has run and gone quiet again. Those are kept under **marked as intended**, where **Not intended**
lists one again. One you dismissed in an earlier version still counts as intended.

Nothing here is broken; it may just not be needed. The integration works this out itself, so each function's **Not as
usual** entity is on while one is listed.

## Templates not true in a while

Under the quiet automations, the problems list shows the function's own templates that Home Assistant hasn't seen true
in a week or a month: a template binary sensor that hasn't been on, or an automation no template trigger has started.
Worth a look, never an error, and not counted with the function's problems. Each has **Explain** and the same
dismissal as in [Home health](home-health.md#templates-not-true-in-a-while), where the whole home's are listed and how
it's worked out is explained. They're read in the background when the list opens, so they can appear a moment after it.

## Parked

Under those, **Parked** lists the pieces the function's active version doesn't have: a version switch took them out of
the function and turned an automation off, rather than delete them ([Versions](versions.md#parked-pieces)). Each row
says which saved versions have the piece, with **Put it back** and **Delete** (a copy is kept). A piece no saved
version has, or an automation that is on while parked, is marked. With nothing parked the section isn't shown.
[Home health](home-health.md#parked-and-kept) lists every function's, with the kept copies.

## Repairs in Home Assistant

While no board is open, Home Assistant's **Settings → Repairs** carries the worst of it: a function whose automations
or scripts use an entity, device, area, floor or label that's gone gets a Repair listing what and where. It's made from
what Home Assistant itself says each automation and script uses, so it doesn't depend on the board.

- Automations that are turned off are left out (they may be off on purpose), and so is what you've dismissed on the
  board.
- It goes away by itself once nothing is missing.
- It's checked again a few seconds after a registry change, a reload or a change to the board.

## Fixing a problem

| Problem | Usual fix |
|---|---|
| An entity doesn't exist | It was renamed: [Replace](replace.md) the old name with the new one everywhere. Or it was removed: edit the automation. |
| Not provided by any integration | The integration that made it failed to load, or was removed. Check **Settings → Devices & services**. |
| A device, area, floor or label is gone | Edit the automation to use what's there now, or [Replace](replace.md) the device. |
| An action's integration isn't set up | Set the integration up, or change the action. |
| An automation couldn't be set up | Its configuration has an error: Home Assistant's log says what. |
| Unavailable or disabled | Often temporary. Dismiss it if it's on purpose. |
| Starts both ways | Add a **To** to the trigger, or split it into two triggers. |
| Pulled two ways | Add a condition that keeps them apart, or dismiss it if one already does. |
| A check fails | **Replay** it in the sandbox to see where it goes differently; then fix the function, or edit the check if what should happen has changed. |
