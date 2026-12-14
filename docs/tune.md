# Tune

Most of looking after a home isn't writing new automations. It's changing a delay from 5 minutes to 10, nudging a
threshold, making a timer longer, or switching off one step for a while, and wanting to know what that does before
it's live. **Tune** does that in place, without opening an editor. [All the documentation](README.md).

- [Opening Tune](#opening-tune)
- [What Tune shows](#what-tune-shows)
- [What can be tuned](#what-can-be-tuned)
- [Switching a step off](#switching-a-step-off)
- [Configure: choosing what's pinned](#configure-choosing-whats-pinned)
- [The function's Tune](#the-functions-tune)
- [Review](#review)
- [Try in sandbox](#try-in-sandbox)
- [Save](#save)
- [Changes not saved yet](#changes-not-saved-yet)
- [What Tune doesn't do](#what-tune-doesnt-do)

## Opening Tune

- **Tune** on a box's bar opens one automation, script or helper.
- **Tune** in the toolbar opens [the function's Tune](#the-functions-tune): the values pinned across all its parts.

Tune opens in the drawer beside the board. It works in either mode, but saving needs Full manager.

## What Tune shows

Tune opens on what you change most, with the rest a click away:

- **At the top**: its name, whether it's on (or **read only**), **Edit in Home Assistant** (its editor, or a helper's
  settings) and **Runs** (an automation's or script's own runs; **History** for a helper).
- **Pinned values** first, each with its label and, under it, the step it's in ("Movement Backyard turns off"). With
  nothing pinned yet, Tune shows the **values worth tuning** it finds: a blueprint's inputs, a helper's settings, or
  the times, durations and numbers of its steps. **Configure** chooses your own.
- **More values** (folded): every other value, each once, with its settings (name, description, what happens if it's
  started again while running) under their own heading.
- **What it does** (folded): **When** (its triggers), **Only if** (its conditions) and **Then** (its actions), as
  sentences, with what's inside an if, a choose, a repeat or a parallel step indented under it, and **a switch on every
  step**. Point at a step and the box it names lights up on the board. A template has **Explain**
  ([Template Studio](template-studio.md#explain-a-template)); a step naming something that's gone has **Replace…**.

Tune remembers which parts you leave open, for you.

Each value has exactly one control in the panel, so you never change the same thing in two places.

## What can be tuned

- **In triggers and conditions**: how long it must hold (*For*), above and below, the state it turns to or from, a
  time.
- **In actions**: a delay, how long a wait gives up after, how many times a repeat runs, and the numbers an action is
  given (a brightness, a temperature, a volume).
- **Its settings**: name, description, and mode (what happens if it's started again while running).
- **A blueprint automation**: its inputs, each with the blueprint's own picker.
- **A helper made in the UI**: its settings, as in its Home Assistant dialog: a timer's duration, a number's minimum,
  maximum, step and how it's shown, a counter's start, step and limits, a dropdown's options, a text's length and
  pattern, a date and time's parts.

Each value is written back the way it was written: a delay of `00:05:00` stays that form, and `{ minutes: 5 }` stays a
mapping. A template is shown, not tuned: open it in Home Assistant's editor or Template Studio.

## Switching a step off

Every trigger, condition and action in **What it does** has a switch. Turning one off sets `enabled: false` on that
step, as Home Assistant's own editor does ("Disable"): it stays in the config, and does nothing until you switch it
back on. Use it to try an automation without one of its steps, or to stop a reminder for a while without losing it.

## Configure: choosing what's pinned

**Configure** opens the pin settings for this automation, script or helper:

- **Pin** any value, or **Unpin** it.
- Put the pinned ones in the order you want with the arrows.
- Give one a name of its own ("Porch stays lit" for *Wait*).
- **Unpin all** goes back to the values worth tuning.

**←** or **Done** returns to Tune. Each change is kept at once and is a step for the toolbar's **Undo**.

Pins belong to the function, so everyone using the board sees the same ones, in the same order and with the same
names. A pin follows its step by what the step is (its name, or what kind of step it is and what it acts on), so it
stays on the right value when steps are added or moved and values change. Two steps exactly alike can't be pinned apart
until you give one a name (an alias) in Home Assistant's editor.

## The function's Tune

**Tune** in the toolbar shows the function's pinned values, from all its automations, scripts and helpers together, in
their order and with their names, each with its step under it. It's the function's control panel: the delays,
thresholds and times you change most, in one place. Change what you need, try it, save.

Pin values from each part's own Tune (**Configure**). The function's Tune shows them the same way, and a pin whose step
is gone is listed so you can unpin it.

## Review

The count of changes beside **Save** opens **Review**, which lists what changes, in words:

- "Motion stops · For: 5 min → 10 min"
- "Garage door is closed: switched off"

and what else uses what you changed ("Garage open timer is also used by Porch light at night"), so a helper changed for
one automation doesn't surprise another. That list comes from the same look through your home as
[Where used](where-used.md).

## Try in sandbox

**Try in sandbox** opens the [sandbox](sandbox.md) with your changes in place of what's saved: an automation's or
script's new config, a blueprint filled in by Home Assistant from your new inputs, a helper's new settings as its
state. See what the function would do before anything changes in your home. The **←** at the top of the sandbox comes
back to Tune, with your changes as you left them.

## Save

**Save** (Full manager) writes only what you changed. Every other step and key is saved exactly as it was read,
including ones the board doesn't know about, and an unedited config would save byte for byte the same.

- Several parts saved together are **one step** for the toolbar's **Undo**.
- The [snapshot](snapshots.md) before the session's first change is taken, as for any change.
- Before writing, Tune reads each part again. If something changed somewhere else since you opened it (in Home
  Assistant's editor, on another board), **Save** is off and says which, rather than writing over that change. Close
  and reopen Tune to start from what's there now.
- An automation or script is saved through Home Assistant's own config API (rewriting `automations.yaml` or
  `scripts.yaml` as its editor does); a helper through Home Assistant's own helper update.

## Changes not saved yet

Closing Tune with changes not saved keeps them, and says so, with a way back: open Tune on the same box again and
they're still there, until you save or discard them. A click on the board beside Tune doesn't close it while you have
changes: it says so, and **✕** still closes it (keeping them).

## What Tune doesn't do

- **Add, move or delete steps**, or edit YAML: that's Home Assistant's editor's job. **Edit in Home Assistant** at the
  top takes you there.
- **Change something set up in YAML**: it's shown as it is, read only, and changed in its file.
- **Change a saved version**: in a version's tab, Tune is read only. [Versions](versions.md) has its own way to make a
  version active.
