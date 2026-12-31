# Testing

Three ways to test a function, from safest to most real. [All the documentation](README.md).

- [Which to use](#which-to-use)
- [Saved checks](#saved-checks)
- [Writing good checks](#writing-good-checks)
- [Check every function](#check-every-function)
- [Tests](#tests)
- [Test buttons](#test-buttons)
- [Watch triggers: a dry run](#watch-triggers-a-dry-run)

## Which to use

| | Changes your home? | Kept? | Good for |
|---|---|---|---|
| [Saved checks](#saved-checks) | never | yes, replayed after every change | making sure a function keeps doing what it should |
| [Watch triggers](#watch-triggers-a-dry-run) | never | no | seeing what would fire in real life, without running it |
| [Tests](#tests) and [test buttons](#test-buttons) | **yes** when run for real; never when tried in the sandbox | buttons are | trying the real thing: a real notification to a real phone, a real light |

Start with the [sandbox](sandbox.md) and saved checks. Use a test when you need to see a device actually respond.

## Saved checks

A saved check is a [sandbox](sandbox.md) run kept with what should come of it. It's a regression test for a part of
your home: once you have one, the board tells you the moment a change (yours, someone else's, an integration's update,
a renamed entity) breaks it.

**Making one.**

1. Open the [sandbox](sandbox.md) and do what the check is about: open the door, move the clock 15 minutes.
2. **Save as a check**. Give it a name ("Door left open closes it after 15 min").
3. Tick what it expects. The board offers what came of your run: the door ends **closed**, "Close garage" **runs to the
   end**, an automation **is stopped before the end** (by its conditions, or by a stop step), another **doesn't run**. The values an automation gives are
   offered too: the light ends **on**, and its *brightness* ends **220**; the thermostat's *fan mode* ends **on** (that it
   "ends heat" would pass whatever the automation did). A color is offered as well, as the numbers Home Assistant has it by. Tick only what matters, so the check doesn't fail for something
   you don't care about.

In a check's editor, **ends with its** adds an expectation of an attribute: pick the thing, which attribute of it, and
type the value it should end with.

The check keeps the steps you took, the states and time they started from, and what you ticked.

**How it runs.** The board replays every check of the function on its current configs whenever one of its automations,
scripts or helpers changes, and when you open the function. It runs in the sandbox, so it never touches your devices.

**What it came to is kept with the check**, for every board and everyone who opens one: whether it passed, when, and on what.

That answer is of everything the run was given: the check, the function's rules, which automations are in the function and which of
them are on, your home's time zone, and every script, scene, helper and area it went through on the way, in this function or another.
(A check that recorded an automation as on goes by that.) Change any of them, here or somewhere else, and it is no answer
any more: the check counts as one **to run again**, never as passed. The board does that by itself where the function is open. An
answer that arrives after such a change is turned away for the same reason: the check says *Saved settings changed. Checking
again.* and is run on what there is now. If the page can't read what is new after a few tries, it says *Not confirmed*, with what came
of it there and **Try again**; that check is in no count of passes. (After an update of the board that looks at more
than the one before, every check is to be run again once.)

A board shows what it found itself only while that is the run the integration keeps. If another board has run the check since, on something
this one never heard of (a phone that was asleep, a message lost on its way), this one puts its own aside, reads everything again and runs the
check once more. So two boards open side by side don't say *Passes* and *Fails* of the same check.

**What the three outcomes of a run mean.** *Runs to the end*: at least one run finished. *Is stopped before the end*: none finished, and one
was stopped, by a condition or a stop step. *Doesn't run*: no run began. One that did something and was then stopped has run (the check says so and, where it shouldn't have run, the first thing it did), and so
has one that waits its turn: it is the same count a [rule](rules.md) goes by ("runs at most 1 time").

**While a device is unavailable**, its attributes aren't known, though Home Assistant still shows the last ones: a rule about a
thermostat's fan can't be told for that time, and says from when to when.

**When one fails**, it becomes a red [problem](problems.md) on the function ("Garage Door should end closed; it ended
open"), the list's count goes up, and [Home](home.md) says so under the function's name. **Replay** plays it in the sandbox, step by step, so you can see
where it went differently.

**A check that can't tell** is an amber problem, never a pass. That's when:

- it needs an answer it didn't get;
- an automation has a trigger that only an integration can tell of (a "doesn't run" about one whose trigger can't come up in the sandbox can't be
  told), or Home Assistant doesn't take its configuration;
- something in it goes by what an action leaves [unknown](sandbox.md#what-isnt-known): what an integration's own action came to, what a device
  makes of being told only to turn on, what an action answers. It says which, and of what;
- it tells something to do that isn't there;
- it's about an automation or script that isn't there any more (deleted, or it couldn't be read);
- the sandbox stopped it at its step limit (it may loop);
- it reads something it didn't capture: its state then is your home's now, not the check's (record it again to capture
  it). What the check itself sets counts as captured, but not where a condition read it before the check set it: that
  read was of your home as it is now. A check saved from a run captures the function's pieces and
  anything else the run read (the sun a sun condition looks at), so this is mostly an older check's;
- an automation may have been waiting already as it began, or in the middle of a run, and nobody knows: what led up to that is from before the oldest your recorder has, or an earlier version recorded
  the check without it ([Time](sandbox.md#time));
- it goes by since when something had been so, whose doing it was, or by a long value (a weather forecast, say), and the check doesn't have that: it was recorded by an
  earlier version, or the value was too long to keep. **Record it again** takes since when from your home as it is now, and the dialog says of what;
- it has a step or an expectation this board doesn't know (made by a newer board, or damaged; it is stored as it
  was, whatever this board saves): that part is left out,
  so it isn't the whole check. The same goes for one of a kind this board knows with a part it doesn't (a newer board
  gave a rule one more thing to say): it is never read as if that part weren't there;
- it expects something of a run that wasn't over when the check ended (see below);
- a value it acts on or expects (a state, an MQTT topic or payload, an answer) was too long to keep and was cut.

**A check that ends while something is still running.** An automation a second into a three-second delay has begun, and
how its run ends isn't known yet. So *runs to the end* and *is stopped before the end* can't be told
of it: the check says the automation was still running, and to let the check run on for longer (add a **Clock** step
past the delay). *Doesn't run* fails: it did begin. What a thing *is* as the check ends is still told: "the door is still open four minutes in" is a fair
thing to check. Under such a check a line says *Still running when it ended*, with which, so a pass is read as what it
is: a pass up to that moment. Saving a run with something still running proposes nothing about that run, and says so.

The problem says which. A check replays the states it captured, attributes included, as they were then: an attribute an
entity has today doesn't creep into an old check.

**Limits.** A check holds at most 100 steps, 100 expectations, 50 answers, 300 starting states and 300 pieces, and
values of 4,000 characters. Of an attribute of more than 400 characters that nothing in the run read, only the name is kept; one the run went by is kept whole, up to 32,000
characters for one thing. A function holds at most 50 checks and 100 rules; the rules take no check's place. What
goes over isn't saved cut short: the board says what is over, in numbers, and what you wrote stays in front of you. A check
with no steps or no expectations isn't stored at all.

**What you keep is what is played.** Before a run is saved as a check (from the sandbox, Explore, Try variations or a conflict), it is played once more, as it will be kept. If it can't be told then, or
comes out otherwise than what you saw, that is said and it isn't saved. From the sandbox you can press **Save** again to keep it all the same.

**Managing checks.** The function's own panel has a **Checks** tab, beside Edit and Problems
([the function's panel](board.md#the-functions-own-panel)): open it with **Edit** in the toolbar or the problems chip,
then **Checks**.

At its top is what the checks came to together, and when they ran: **1 of 2 failed**, **All 5 pass**, or how many couldn't tell or
are to be run again. Press it to go to the first that failed. **Run all** is beside it.

Under that is each check, on the configs as they are now. One that failed or couldn't tell is open: what it expected and what
came ("Garage open timer should end idle; it ended active"), what it starts from ("Starts Mon, Jan 12, 12:00 with Away: off"), its
steps, the rules it is held to, and the buttons below. What it says first is something known to be wrong; anything that couldn't be
told is said beside it.

- **Replay**: play it in the sandbox, step by step. The way back at the top of the sandbox comes back to the check.
- **Run again**: run it now.
- **Record it again**, first of the three, on a check that can't say because your automations, or a rule, now go by
  something it didn't capture: the same steps are played and saved over the check, with that in it, as it is in your home
  now. What the check started from already stays as it was. Under **Starts from**, before you save, the dialog says how many states
  are kept that way, and names the new ones with what they are today.

One that passes is a line; press its name to open it. If its pass rests on less than it seems (a rule that didn't come up, something
still running when it ended), the line says that too. A check's **⋮** has **Edit** (its name, the order and values of its steps, and
what it expects), **Add a rule**, **Explore from here**, **Try variations**, **Share** (the check as text, to copy) and **Delete**.

Under the checks are the function's [rules](rules.md), and the ways to more checks: **Find scenarios with Explore**, **Record a
check** (opens the sandbox, where one is made) and **Import**. The sandbox has the same list as its own **Checks** tab, beside the
timeline, with **Save as a check** at its top.

**Import** adds a check someone shared, keeping only what a check can hold. A shared check
names the entities it uses and the states it starts from: share it only where those names are fine to show.

Checks are kept by the integration (`.storage/functions_board.checks`), shared between administrators, and are part
of [versions](versions.md) and [snapshots](snapshots.md).

**Undo.** Saving a check, changing it, bringing one in, deleting one, and changing the function's rules are each a step of
**Undo**. It takes back that check and nothing else: one that somebody saved meanwhile, on another device, is left alone. If
the very check it would take back was changed since, it asks first.

**Nothing says "saved" before it is.** The board waits for the integration's answer. If the answer never comes, it says the
check may not have been saved, and what you wrote stays there to save again.

**Checks kept by an older board.** Checks first kept inside a function's layout (before 0.14) are moved to their own
file only once they are written there; two that shared an ID are both kept (the second with a number after its ID).
A function that has checks in their own file already (a backup put back) gets the layout's ones that aren't there yet,
each once; moving them again adds nothing.
A saved check that isn't a check any more (damaged, or written by hand) is set aside, and the others of its function
stay; it never stops the integration starting.

**From a check into Explore.** A check's **⋮** menu has **Explore from here**: the check's steps are played in the sandbox and
[Explore](sandbox.md#timeline-states-explore-and-coverage) starts from where they leave the home, so what it finds is found
from a scenario you already know, not from the home as it happens to be now. The sandbox's **←** leads back to the check.

**Open in two places.** If a check (or the function's rules) is changed somewhere else while you have its editor open, in
another tab or by someone else, **Save** doesn't save over that. It says so and keeps what you wrote: **Show what is there
now** puts their version in the editor, **Save mine over it** saves yours all the same. A check deleted meanwhile can be
saved as a new one. A change to another check of the function is no reason to ask: both are kept. Recording a check again
asks the same way.

### Variations

A check shows what a function does in one scenario. **Try variations** (a check's ⋮ menu) tries the same scenario with one
thing changed each time, and says which changes make it come out differently:

- something it **starts from** in another state (each thing its automations go by, with the values they look for);
- a **value a step sets**, another way;
- a **wait**, half as long and twice as long, and a second to either side of each time the configs name that is near it (a
  delay of five minutes: 4:59 and 5:01);
- a **step left out**.

Each variation is held to what the check expects and to the function's rules, against the check as it is:

- **Breaks a rule**: a [rule](rules.md) holds whatever happens, so this is a fault found.
- **Depends on it**: what the check expects comes out otherwise. That is what the check is about, and no fault: with the
  door never opened, there is no reminder.
- **Fixed** and **Can't tell** mean what they do in [Compare](compare.md).

Those are listed with what was changed ("Away starts on instead of off", "Step 3 waits 4 min 59 s instead of 10 min"), what
came out differently on both sides, and two buttons: **Show** plays it in the sandbox, **Keep as a check** saves it as a check
of its own, which expects what came of it there ("Bed Light ends off"). The ones that come out the same are a count you can
open.

A variation that breaks a rule is **shortened**: steps are left out one at a time while the rule still breaks, so what is
shown and kept is the least that causes it ("2 steps of 5 are enough for it"). A check that breaks a rule as it is gets the
same.

It tries a few dozen scenarios, each one change away from the check. That is a look around it, never a proof, and it
says how many it tried. Nothing is sent to your home, and the check you started from is never changed.

### Rules

What a check expects is looked at when it ends. A rule holds all the way through: two things never together, something not on for
too long, something done in time, something left alone. Rules are the function's own, listed above its checks on the **Checks**
tab: **Add a rule** there, and every check is held to it. Only *how many times something happens* is a check's own to say
(in its editor), since the right number is another in another scenario. See [Rules](rules.md).

## Writing good checks

- **One behavior per check.** "Closes after 15 minutes" and "doesn't close while auto-close is off" are two checks.
- **Check the negative too.** A check that expects an automation *not* to run catches a condition that went missing.
- **Expect outcomes, not steps.** Tick "the door ends closed" rather than every intermediate state.
- **Use the clock.** Advance past delays and timers rather than waiting in real time.
- **Look at Coverage.** The sandbox's [Coverage tab](sandbox.md#timeline-states-explore-and-coverage) shows which
  triggers, conditions and branches your checks reach. A branch never reached is a branch nothing tests.
- **Let Explore find them.** With no checks yet, **Find scenarios with Explore** on the Checks tab looks for a way to run each
  piece and offers what it finds to [keep as checks](sandbox.md#timeline-states-explore-and-coverage), one by one or all at once.
- **Replay from history.** A [replay](sandbox.md#run-and-replay) of last night, saved as a check, keeps real behavior as
  the expectation.

## Check every function

[Home health](home-health.md) has **Check every function**: it replays every function's saved checks, one function
after another, and lists the functions with a check that failed or couldn't tell. Do it after Home Assistant updates. When
one of the answers was given on another version of Home Assistant, **Home health** in the left column is marked, and its page
says from what version to what.

## Tests

**Test** on a selected box (at the top of [its panel](board.md#the-panel), or under **⋯ More**) writes a test: something done to the function, in the sandbox or in your
home:

- **Change** a helper (turn a toggle on, set a number, press a button, start a timer);
- **Simulate a state**: set an entity's state in Home Assistant as if a device reported it (the box gets a dashed blue
  outline while it lasts), without the device knowing;
- **Fire the event** an automation listens for, with its data;
- **Publish a message** on an MQTT topic;
- **Send a test notification**;
- **Run it**: run an automation (**Check its conditions first**, or not) or a script.

The dialog says what will happen before it does, and has two ways to do it:

- **Try in sandbox**, its main button, opens the [sandbox](sandbox.md) and does it there, on a copy of the
  function's states. You see what it would set off, and nothing reaches your home.
- **Run at home** does it in Home Assistant. **A test run at home changes your home**: whatever reacts to the change
  runs, and it can't be undone. Each one is written to the logbook (so [History](debugging.md#history) and
  [Why?](debugging.md#why-is-it-on) show "by a test").

While the sandbox is open, the dialog has the one button: the test runs there.

![The Test dialog for Garage Door: simulate the state open, with a warning that tests change Home Assistant for real and a box to keep the test on the board](images/test.png)

## Test buttons

Tick **Keep this test on the board as a button** in the Test dialog to keep it. The button sits on the board, wired to
what it tests. Test buttons belong to the function's layout, so everyone sees them.

Click a button's ▶ to run its test:

- **Under the Sandbox lens** it acts on the sandbox, at once.
- **Anywhere else it asks first**, every time: **Try in sandbox** (which opens the sandbox and does it there) or
  **Run at home**.

![A test button "Garage Door → open (simulated)" wired to the garage door, and a monitor box listing a timer.finished event](images/tools.png)

## Watch triggers: a dry run

**More → Watch triggers** on an automation pulses its trigger arrows whenever one would fire, without running it. With
the function [paused](building.md#pause-and-resume), that's a dry run in real life: you see what would have fired, and
nothing runs. [More](debugging.md#watch-triggers).
