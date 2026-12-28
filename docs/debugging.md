# Debugging

Finding out what a function did, and why. Everything here only reads: nothing on this page changes your home.
[All the documentation](README.md).

- [Which tool for which question](#which-tool-for-which-question)
- [History](#history)
- [Why did or didn't it run?](#why-did-or-didnt-it-run)
- [Why is it on?](#why-is-it-on)
- [Traces](#traces)
- [Watch triggers](#watch-triggers)
- [Live checks on the arrows](#live-checks-on-the-arrows)
- [Monitor boxes](#monitor-boxes)
- [Messages](#messages)

## Which tool for which question

| You want to know | Use |
|---|---|
| When did this function's automations run, and which arrows did a run use? | [History](#history), its [Runs](#runs) tab |
| What's happening right now, and what caused each step? | [History](#history) |
| Why didn't my automation run when I expected it to? | [Why did or didn't it run?](#why-did-or-didnt-it-run) |
| Why is this light on? Who or what turned it on? | [Why is it on?](#why-is-it-on) |
| Exactly which step of a run did what? | [Traces](#traces) |
| Would this automation fire if X happened, without it actually running? | [Watch triggers](#watch-triggers) |
| Which of its conditions would pass right now? | [Live checks](#live-checks-on-the-arrows) |
| What events or MQTT messages are arriving? | [Monitor boxes](#monitor-boxes) |
| What would happen if…? | the [sandbox](sandbox.md) |

## History

The toolbar's lenses choose what the board shows of the function: **Now** (as it is, with live states), **History**
(what ran and what changed), [**Sandbox**](sandbox.md) (what would happen) and [**Versions**](versions.md) (what it
was). Press a lens to open it; press it again, or **Now**, to go back to the board as it is.

**History** is one list of what happened in the function, newest first, with what caused each step.

![History beside the board: a simulated state, the run it set off and the timer it started, with the chain lit on the board](images/debug.png)

- **How far back**: it goes back by itself until it has the latest hundred events, so a function that did nothing today
  still shows what it did last. There is nothing to pick. They come from what
  Home Assistant records anyway (ten days, unless your recorder is set otherwise), so nothing has to be open for them to
  be kept, and the board keeps no second copy. **Show older** at the foot reads a hundred more, up to 30 days back.
- **Narrowed to one piece**, it reads back until it has enough of that piece.
- **What Home Assistant doesn't record** comes from the integration, which counts it: the times a condition stopped an
  automation (Home Assistant logs nothing for those), and how a run ended whose trace is gone (it keeps the last five of
  each). A run nobody knows the end of says **ran**, and of two runs close together each has its own end. What your recorder leaves
  out isn't there.
- **Following live** (the clock beside it): while it's open it adds what happens as it happens: state changes of the function's pieces, runs,
  actions called and tests. **Pause** (beside it; on a phone it alone is there, and **Paused** once it is) stops adding, so the list holds still while you read; **Follow live
  again** reads what happened meanwhile and carries on. Closing History stops it.
- **Each row** says when, what happened and what caused it: "Garage: left open · finished", "triggered by Garage Door
  changing to open", "started by you", "by a test (simulated)", "by another board", "by its device or integration", "by Home
  Assistant" (its own pieces, with nobody named: a timer that ran out, an automation loaded again after an edit). A
  run that failed is red, one still going blue and one that timed out amber. One its conditions stopped says which, and
  what it needed.
- **The tabs** filter the list: **All**, **Changes**, **Runs**, **Edits**, **Calls** and **Tests**, each with a count.
- **Pick a row** and the chain that led to it lights up on the board, one step at a time; a run lights the arrows it
  actually used. In the [list](board.md#the-list) the rows that led to it are marked and the rest fade.
- **Step back** and **Step forward** (the arrows that appear over the list) go along what led to the row you picked,
  showing each moment on the board at once. A cause is the newest one at or before what it led to. Only when there is
  none is one logged a moment after taken (two sources' clocks can differ slightly), and that step says **probably**.
  With one step there are no arrows. **Looking at** says which moment the board shows, apart from the list, which goes on
  following live.
- **Why did it run?** (or **Why was Garage Door open?**) on the bar opens [Why?](#why-is-it-on) for that row, which follows
  it across functions and as far back as the logbook goes. On a run its conditions stopped, the question is about what
  stopped it: **Why was Vacation mode on?** Home Assistant writes no logbook entry for a run its conditions stop, so there
  is nothing to follow back from the run itself. A template or a time that wasn't so has no such button.
- **Open trace**, on the bar under the board, opens Home Assistant's own trace of the run picked.
- **Try again in sandbox**, beside it, opens the [sandbox](sandbox.md#run-and-replay) as your home was a minute before
  that run, and replays what really changed in the quarter of an hour after: the run again, where nothing is sent.
- **Clear the timeline** (the broom) starts it empty.
- **Add a monitor box** (the monitor icon) puts a [monitor box](#monitor-boxes) on the board.

If the logbook isn't available, History lists only the changes the board sees while it's open.

### Edits

What was changed about the function is in the same list, between the runs before it and the runs after it, however long ago:
an automation, script or helper edited (here, in Home Assistant's own editor, or by anything else), a version saved, made
active or deleted, the function paused or resumed, and what its [saved checks](testing.md) said each time they said something
new. The **Edits** tab shows only these. Several saves within ten minutes are one entry.

Pick an edit and it opens under its row:

- **What it changed**, in words, piece by piece.
- **What came of it**: how many runs this list has until the next change, how many ended in an error or were stopped by
  conditions, and what the first checks after it said. Home Assistant keeps only the last few runs of each automation, so for an
  older edit this is what is left of them.
- **Make it again**, for an automation, script or helper that the change deleted and that is still gone: the integration makes
  it again as it was, in this function, the way it makes anything deleted again (from a copy it keeps until all of it is
  back). To take that back, delete it.
- **Put it back as it was**, for an automation, a script, or a helper made in Home Assistant's own pages whose configuration
  was changed: the configuration from before that edit. It is one step for Undo. It's refused when it has been changed again since, so nothing newer is lost. Use a
  [version](versions.md) for that, or to put the whole function back.

Pick a check's entry to see which passed, which failed and why, and play one in the sandbox.

Changes are kept for 90 days, for every function, by the integration on your Home Assistant. **Change**, at the end of the
list, keeps them for 30 days, a year or not at all; not at all also deletes what was kept. It starts with this version: what was
edited before isn't there. A very large automation or script is listed without what it was before.

### Runs

A run that took far longer than that automation's own runs usually do says so: *took 5 min, usually about 4 s*.

The **Runs** tab lists every run of the function's automations and scripts. Under the runs of the time you're reading
come the **earlier runs Home Assistant still keeps**: it keeps the last few runs of each automation and script (five by
default), however old. An automation set up in YAML without an `id` keeps no runs at all.

The **History** tab of a selected box's [panel](board.md#the-panel) is History on the runs of that one automation or
script, with what it changed and what called it; **Show the whole function** goes back to everything.

## Why did or didn't it run?

With History open, **select an automation**. The top of History answers "*{automation}*: why did or didn't it
run?" from its last runs, as Home Assistant recorded them:

- **Conditions not met**, with the condition that failed, what it needs and what it saw: "condition 1 needs Garage Door to
  be open; it was closed". Which part of a condition that is, is read the way Home Assistant decides it: in "(Away or Night)
  and Door closed" with Away on, it is the door that is named, never the half that was so. Where several parts failed
  together and any one of them would have been enough, all are named.
- **Ran**, and how far it got.
- **It is turned off**: nothing sets it off until it's turned on again.
- **No attempts stored**: Home Assistant stores one each time a trigger fires, so nothing stored means none of its
  triggers fired in the runs it keeps.

![History answering "Garage: left open: why did or didn't it run?": conditions not met, condition 1 needs Garage Door to be open and it was closed](images/why.png)

If it didn't appear at all, its trigger didn't fire: check the trigger's arrow, use [Watch triggers](#watch-triggers),
or try it in the [sandbox](sandbox.md).

## Why is it on?

**More → Why is it on?** (or open, home, 21 °C, whatever its state is) on any box with a state, or **More → What started
it?** on an automation or script, opens **Why?** in the drawer.

1. **The answer comes first**: the newest change (or run), and under it what caused it, newest first: the hall lamp turned on, by the
   run of "Lamp follows motion", started by the hall motion sensor changing to detected, which the sensor itself reported.
2. The chain ends at what started it all:
   - **a person** ("Alex did it, with `cover.open_cover`"), from the app or a dashboard;
   - **a device or integration** ("Reported by the motion sensor itself. Who or what changed it isn't recorded.": a switch pressed on
     the wall and a sensor reporting look the same to Home Assistant);
   - **a time** (a time trigger), or **an event**;
   - **an action from outside an automation** (a dashboard card, an integration or another program).
3. A line under it says what it rests on: *From Home Assistant's logbook, its changes in the last 24 hours*. With none in a day it
   looks back 7 days, then 30.
4. **Its last changes** (or runs) are listed after that. Pick another to have that one explained.

**Asked of a run its conditions stopped**, the run is at the top with what it needed and what it saw, and the answer under it is the
change that made it so, with how long before: *06:54 Garage Door changed to closed. 8 h earlier: the last change before that*. It
never answers with a change that came after. If the logbook's last change isn't what the run saw, it says both: something
between them isn't in the logbook. If the logbook has nothing at that moment, it says that, and lists what it does have. **Back to
the run** goes back to that run in History, in sight in its list.

It goes across functions and as far back as the logbook keeps. A long chain stops after a while with **Follow it
further**.

The chain is a list of steps, and one step is picked: the change you asked about, to begin with. **Step back** (the
arrows over the list, or a click on a step) goes to what caused it, and so on to where it began; **Step forward** comes
back. The function you have open shows that moment: what led to the step is lit, the step itself marked, and nothing
after it. In the [list](board.md#the-list) the rows that led to it are marked and the rest fade.

What a step can open is under it while it's picked:

- **Its trace** on a run opens Home Assistant's trace at that very run, while Home Assistant still keeps it (the last few
  runs). An older run is still named, from the logbook, with "its trace isn't kept any more".
- **Show**, or **In {function}**: the step's box on this board, or the function it is in.

**Light it up on the board** plays the whole chain on the function you have open, as far as its steps are boxes there.

Why? only reads Home Assistant's logbook and traces. An entity the recorder leaves out has no logbook, and Why? says so. The
logbook keeps nothing of an attribute, of a counter, or of a sensor that is a measurement, so History doesn't offer Why? for
those: the row itself says what the run needed and what it saw.

## Traces

**More → Traces** on an automation or script made in the UI opens Home Assistant's own trace view for it, where every
step of a run is shown with its result and variables. History and Why? link straight to a run's trace.

## Watch triggers

**More → Watch triggers** on an automation pulses its trigger arrows whenever one of its triggers would fire, without
running it. The toast counts how many times it would have fired ("Watching its triggers: 3 so far"). **Stop watching**
ends it.

With [Pause](building.md#pause-and-resume) on, that's a dry run: you see what would have fired, and nothing runs.

## Live checks on the arrows

Each check arrow (a condition) carries a **✓** or a **✕**: whether that condition would pass right now, worked out from
the states as they are. A cross on an arrow is often the answer to "why didn't it run?" before you open anything.

- Point at an arrow that comes from a template to see its value now.
- A condition that goes by what only a run has (what set the automation off, where a loop is, what a wait came to)
  has no mark: it can't be told outside a run, and pointing at its arrow says so. The [sandbox](sandbox.md) can try it.
- Turn the marks off in **Layout → Arrows… → Live → Whether each check passes now**.

## Monitor boxes

A **monitor box** is a box on the board that lists the latest events of one type, or the MQTT messages on a topic,
while the function is open: what arrived, when, and its data.

- **More → Monitor** on an event, a notification button or an MQTT topic box adds one wired to it.
- **Add a monitor box** in History's heading asks which event type or MQTT topic to watch.

Monitor boxes belong to the function's layout and stay until you delete them; they listen only while the function is
open. They only read.

## Messages

**More → Messages** on a notify action or notify entity lists the last notifications the function's automations and
scripts sent through it, with what each said and which run sent it, read from the runs Home Assistant still keeps
traces of.
