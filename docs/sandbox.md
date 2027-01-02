# The sandbox

Try a function out without anything happening in your home. Change a state, fire an event, send an MQTT message, run an
automation or move the clock forward, and watch what the function would do, step by step on the board.
[All the documentation](README.md).

![The sandbox on the Garage board: auto-close turned on and the door opened in the sandbox only, then the clock moved on to the timer finishing; each step lights up on the board in turn](images/sandbox.gif)

- [What it is, and what it isn't](#what-it-is-and-what-it-isnt)
- [Opening it](#opening-it)
- [The drawer](#the-drawer)
- [Change something](#change-something)
- [Send an event](#send-an-event)
- [Run and replay](#run-and-replay)
- [Time](#time)
- [Settings](#settings)
- [Following it on the board](#following-it-on-the-board)
- [Timeline, States, Explore and Coverage](#timeline-states-explore-and-coverage)
- [Undo, Again, and starting over](#undo-again-and-starting-over)
- [Saved checks](#saved-checks)
- [When it asks you](#when-it-asks-you)
- [What it follows](#what-it-follows)
- [What it can't show you](#what-it-cant-show-you)
- [How close to Home Assistant it is](#how-close-to-home-assistant-it-is)

## What it is, and what it isn't

The sandbox runs the function's own automations and scripts on **a copy of your states**, with **a clock of its own**, in **Home
Assistant's own engine**: the very version you have installed, started a second time beside your own and sealed off. So a trigger, a
condition, a template, a wait or a script's mode does there what it does at home, because it is the same code. Everything is played on
the board as it happens.

**Nothing here reaches your home.** That second Home Assistant is a separate process in which Python itself refuses every network connection,
every program started and every file written, whoever asks. It is handed only what it needs to know: your states and the function's configs. It has no devices, only stand-ins that do as they are
told. No device moves, no notification is sent, nothing is published to MQTT. It is started when you open the sandbox (or a saved check
runs), takes about 200 MB of memory while it is used, and ends by itself a quarter of an hour after.

Use it to:

- check a change before you rely on it (Edit's **Try in sandbox** opens it with your changes that aren't deployed);
- see why something didn't happen;
- walk through a chain that takes hours in real life ("left open for 15 minutes, then close it" is a click);
- understand a function you didn't write;
- keep what you tried as a [saved check](#saved-checks) that's replayed after every change.

## Opening it

**Sandbox**, one of the toolbar's lenses. Each time it opens, a short dialog says what it is, with what it can't show you under a
fold; **Open the sandbox** goes on. Tick
**Don't show this again** to skip it (the **ⓘ** in the sandbox's heading shows it any time). The same dialog has
**Whole home** ([Settings](#settings)).

While the sandbox is open:

- a yellow **Sandbox: nothing here changes your home** pill sits over the board, and the board is tinted;
- every box shows its state **in the sandbox**, and boxes changed in the sandbox get a dashed amber outline;
- [test buttons](testing.md#test-buttons) and the Test dialog act on the sandbox, not your home;
- **Pause** is off (it would change your real automations).

**✕** closes it, and the board shows your home again.

**With your changes that aren't deployed.** If the function has [changes that aren't deployed](edit.md#changes-not-deployed-yet), the
sandbox runs with them, and a line at the top of its drawer says so. **Run without them** starts it again as your home runs now, and
**Run with them** goes back. A saved check, a saved version and a conflict are played as they are saved.

Other ways in: **Try in sandbox** in [Edit](edit.md#try-in-sandbox), the [notification builder](building.md#the-notification-builder),
a [recipe](building.md#recipes) or [Template Studio](template-studio.md); **Try in sandbox** on a saved
[version](versions.md); and **Replay** on a [saved check](#saved-checks).

## The drawer

Its heading has the function's name, and under it the sandbox clock (the day and time to the second, and how far it has moved:
"15 min ahead"), **ⓘ** (what it is), **Start over** (from your home's current states) and **✕**. When something led here (a check's
**Replay**, **Find scenarios with Explore** on the Checks tab, a variation, a conflict, Edit, Compare), a **←** leads back to it.

Below that is **What to do**: pick one thing, and its row is shown, with the clock's row under it. The rest waits in
the picker:

- **Change a state**, **Move a number over time**, **Press a button**, **Report a Z-Wave value**, **Send an MQTT message**
- **Send an event**, a notification's button, a webhook, a tag, a calendar event, a sentence to Assist, Home Assistant
  starting or stopping
- **Run an automation or script**, **What if**, **Replay what really happened**
- **Jump to a time**
- **How a device answers**, **Include the whole home**, **Change a value and try again**, **Step through**

**All controls** shows every row at once instead, under five headers (kept as a setting of your own; **One thing at a
time** goes back). The headers, each shown only when the function has something for it:

- **Change something**: Set, Press, Z-Wave, MQTT
- **Send an event**: an event, a notification's button, a webhook, a tag, a calendar, Assist, Home Assistant
- **Run and replay**: Run, What if, Replay
- **Time**: the clock, Jump to
- **Settings**: how a device answers, Whole home, Step through

Click a header to fold it away; folded headers stay folded next time, for you. Every list offers what fits the
function first, with **Other…** for anything else.

**On a phone** the sandbox is a sheet over the lower two thirds of the screen: the board, and the bar of the steps
being played, stay in sight above it (drag the grip up for the whole screen, down to close). It has two views: **Do**
(the controls) and **See** (the timeline and the other tabs). Doing something shows See; Do goes back.

**A replay is to look at**, so on any screen a saved check, or a moment of a [comparison](compare.md), opens on **See**, with the
timeline in front of you and the controls one tab away under **Do**. Its way back, at the top, goes to where it was opened from:
the check, the problem, or the comparison as you left it.

**Start over** and closing end a session, but its steps are kept: the next sandbox of the same function offers **Do the
last session's steps again** in its empty timeline.

Then come **Again** (repeat a recent action), **Undo** and **Save as a check** (once you've done something), and the tabs, the saved **Checks** among them:
[Timeline, States, Explore and Coverage](#timeline-states-explore-and-coverage).

## Change something

**Set** an entity's state, or one of its attributes.

- The list starts with **Read by the automations**: every entity their triggers, waits and conditions read, including
  ones reached through an area or a device. Then **Also on the board**.
- **The values say why they matter.** For "CO2 above 1100" they're 1101 (crosses it) and 1100 (doesn't); for a zone
  trigger the zones by name; for an event entity, a press of each type the trigger waits for; for a state trigger, each
  state it names, with what it would start ("open (now) · starts Garage: start open timer").
- **State or attribute**: an attribute a trigger reads (a light's brightness, a thermostat's `hvac_action`) can be
  picked beside the state.
- A long list (more than twelve) has a **Find…** field over it: type part of a name or an id.

**Move a number over time** takes a sensor, a number or an input number to a value over 10 minutes to 12 hours, in ten
steps with the clock moving between them, so an automation waiting for a temperature to cross a line (or to stay past
it `for:` a while) can be rehearsed. Each step is recorded, so it can be saved as a check.
- Type any value with **Other…**.

**Press** a device's own trigger: a remote's button, a scene controller, a ZHA, Z-Wave, Hue, deCONZ or MQTT device
trigger, or any other trigger the sandbox can't see coming. It lists every trigger of the function's devices from Home
Assistant's own list, not only the ones its automations use, with the choices Home Assistant offers for each (a scene
button pressed, held or released). A press starts every trigger it satisfies, so one set to *held* doesn't start on a
press. An MQTT device's trigger is sent as the message it stands for (its topic and payload), so everything on that
topic hears it too.

**Z-Wave** reports a value of one of the function's Z-Wave devices (a lock's mode, a door's state, a battery level),
picked from the values it can take. Home Assistant's `zwave_js.value_updated` triggers on it start, and the entities
that show it follow. A scene button pressed is the `zwave_js_value_notification` event Home Assistant fires, which
event triggers and the scene's event entity hear too.

**MQTT** sends a message on a topic the function listens to. Suggestions include a Zigbee2MQTT button's action as the
JSON it sends (also when the trigger's value template has a `default` or the like after what it reads), and the events, counts
and motion Frigate publishes. Explore tries those same messages. Where a template does more than read one value, only the template knows the message: type it. MQTT entities on that topic follow it through their
own templates, as in Home Assistant.
A button's press is said in words wherever a step or the timeline names it: **Porch switch: double tap · down** for `{"action":"down_double"}`, by the
device's name, or its topic when it isn't known to be one device's. The message itself is in the timeline's small print, in a check's steps, and
when you point at the step. Any other message is shown as it was sent.

## Send an event

- **Event**: fire an event the function listens for, with its data (`timer.finished` with the timer's `entity_id`,
  say).
- **Notification**: press a button on one of the function's notifications, firing the event the phone's app would.
- **Webhook**: call a webhook trigger, with a method and a JSON body.
- **Tag**: scan a tag (pick or type its id).
- **Calendar**: one of the function's calendars has an event start or end.
- **Assist**: say a sentence, matched against the triggers' sentences (fill in their blanks).
- **HA**: Home Assistant starts or shuts down.

## Run and replay

**Run** an automation as if one of its triggers fired, so `trigger.id` conditions and `trigger.` templates work, or a
script with its fields (as JSON). **check its conditions** decides whether the automation's conditions are checked
first, or skipped as Home Assistant's own "Run actions" does.

**What if** has ready-made situations:

- **Everyone leaves**, **Everyone comes home**
- **A power cut** (what the automations read goes unavailable), **The power comes back**
- **Home Assistant restarts**
- **Sunset**, **Sunrise**, **Night (23:00)**, **Morning (07:00)**
- **A day passes**, **A week passes**

**Replay** (last night, 18:00 to 08:00, or the last 6, 12 or 24 hours) starts the sandbox from your home as it was then,
from Home Assistant's own history, and gives it the real changes of everything the function reads, in order, with the
clock. Then it compares what it did with what really happened:

- "What this function did here is what it did in your home."
- or, for what differs: "*Garage: left open* ran 2× in your home and 1× here. The first that differs: …", and states
  that ended differently.

A replay is an approximation, and says so: it replays the changes Home Assistant recorded, on your automations as
they are now (not as they were then), and some attributes may be missing. It uses only what the recorder
shows:

- Button presses, tags and other events are replayed as they were recorded. A button read over MQTT, a webhook and a sentence
  said to Assist are replayed as the integration heard them (below). From before it listened, the automation's start is played, at
  the time Home Assistant recorded for it. What it can't know of those, it lists.
- Something the recorder has from the start is the state it starts in. Something recorded only from later on starts
  **unknown**, and its first recorded state is replayed as a change at its time, even within the first second. A run
  is told by its own time, so one in the first second is a run of the period. The result lists these ("Recorded only
  from later on"). What the function changes starts unknown too when the recorder has nothing on it then: a toggle or
  a count is never worked out from how it is today. An automation whose first row is part way through still has the
  run that row shows counted, and agreeing with what was recorded only part way is said as that, not as "the same".
- Each change is the whole state as it was recorded: an attribute that went away is gone here too.
- Something the recorder has nothing on is **not known**: it isn't compared, and the result says so rather than "the
  same".
- It plays 10,000 changes at most, what the integration heard among them. With more than that, what it did is compared only up to
  where the replay stopped, and it says when that was. There is a limit to how much one scenario can carry, too: about 4 MB. An entity with very long attributes that changes
  often can come to that before the 10,000. It then says that it is too much, and compares nothing: pick a shorter time.
- If no answer comes, the sandbox says so, and nothing is counted or held against what happened.

**What the record covers, one by one**, under the result, lists each thing it went by with what the record has of it: *recorded from
5:33 AM on (17 changes); before that it isn't known*, *no change*, or *not recorded*. It also says how many starts were taken as
recorded, with nothing known of what set them off, and from when the integration has kept each kind of thing that starts an automation
(its MQTT messages; its webhook calls, sentences and MQTT buttons). What happened at one moment is played whole, or not at all.

A replay needs the recorder and history integrations (Home Assistant has them by default). It looks at up to 300 of
what the function reads and changes. A replay can be saved as a check like anything else.

**From a run in History**: a run picked in [History](debugging.md) has **Try again in sandbox** on its bar. It opens
the sandbox as your home was a minute before that run and replays what really changed in the quarter of an hour after.

### What the integration listens for

Home Assistant keeps no record of three things that can start an automation: a message on MQTT (many buttons), a webhook, and a
sentence said to Assist. The integration keeps one, so that they can be replayed with what they said:

- **MQTT**: every message on the topics your automations name, whether or not it started anything, while the automation is on.
  Trying another payload on recorded days works because of that.
- **Webhooks, sentences and a device's MQTT button**: from Home Assistant's own trace of each run, also of a run the automation's
  conditions stopped. An automation set up in YAML without an `id` has no traces, so these aren't kept for it.

- **Events your automations name** (a remote's press sent as an event, a tag scanned, a notification's answer): kept from when
  you install this version. Home Assistant's recorder keeps these too, and for a period from before the integration listened
  the recorder is still asked; from then on it isn't needed, so a Home Assistant that keeps them differently one day changes
  nothing here. If the recorder can't be read, what only it could tell is said as not known, never as nothing having happened.

It never changes how Home Assistant answers: an automation that is off stays unreachable. It keeps 8 days, at most 4,000 messages and
800 on one topic, the oldest going first, in your Home Assistant; a message over 4,000 characters is kept only as having been. When it
can't have heard everything in the period you replay, the result says so.

To turn it off, go to **Settings → Devices & services → Functions Board → Configure**. That also deletes what was kept. See
[Privacy](what-it-changes.md#privacy).

## Time

The sandbox has its own clock. Delays, timers, `for:` durations, time and sun triggers, time patterns and time
conditions all run on it, in your home's time zone, whatever the browser's is: a day is a calendar day there, 23 or
25 hours long when the clocks change (and a time in the hour the clocks go back through comes twice that night, as it
does in Home Assistant). A timer is Home Assistant's: started again with no duration it runs as long as it was last
given, and a change to one that isn't running stops the run there, as Home Assistant's refusal does. Nothing moves until you move it:

- **Advance** by 1 second to a week (or type `+90 min`, `+2 h`, `+1 d`).
- **Jump to** what's coming up: a time trigger, sunrise, sunset, the edge of a time condition, midnight, or a time you
  type (`21:30`, `2026-12-24 07:00`).
- **Next** (the button saying what's due) runs the clock to the next thing waiting. Each thing coming up is a button
  that runs the clock to it.
- **Run the clock** lets it run by itself, from real time to 600 times faster; **Clock stopped** stops it.

The clock in the heading shows the day and time and how far ahead it is of when the sandbox started.

**What was under way already goes on.** A door that has been open for three minutes as you open the sandbox, and an automation for one open
for five: it starts two minutes later, as it would at home. An automation in the middle of a delay finishes it, and a helper with a delay of its own goes on waiting. What led up to that moment
(when the number came above its limit, how long the wait was set to then, whether the automation was on by then) isn't in how things are now, so it is read from your recorder, and played by
Home Assistant before the scenario begins. How far a running automation or script had come, and what a script was handed as it was started, is read from the trace
Home Assistant keeps of that run.

Where your recorder doesn't have it, that isn't made up. The Timeline says that an automation *may have been waiting* or *may have been in the middle of a run*, from the moment it would matter, and a check
that goes on past that says **can't tell**. That is so for what began before the oldest thing your recorder has, for an MQTT sensor that turns itself off after a while, and for a sensor with more attributes than your recorder keeps (16 KB).

An automation you have edited since is given a past of its own: what the old version was in the middle of isn't taken for the new one's. A saved check keeps which version it was made with, so it isn't misled after an edit either.

**When two things happen in the same moment**, the order is Home Assistant's own: a helper worked out from a door is on before an automation that starts on that door asks for it. In a few cases that order can be either at home too (a template that goes by now this and now that), and then the Timeline says so, and what comes after isn't known.

## Settings

**Device** sets how a device answers: by default it does what it's told at once. Make one **slow** (a cover is opening
first, for as long as you say: the time is asked only then), **fail** (a lock jams) or go **unavailable**, then **Apply**.

**Home → Whole home** also runs the automations outside the function that start from what it reads or changes, and the
ones those reach in turn (up to 200), so you see what else in your home a change sets off. They're drawn beside the
board as not on it, left out of the function's coverage, and a check saved this way replays them too. Turning it on or
off starts the sandbox again, with another set of automations, and does what you had done again on it.

**Edit** opens the function's [Edit](edit.md): change a value there and its **Try in sandbox** comes back with it.

**Debug → Step through** makes every run wait before each condition and action until you press **Continue**. **Pause
here** on an automation's bar does the same for that one automation.

## Following it on the board

Whatever you do is played on the board step by step:

- each step's arrow lights, with a dot running along it and **a number** beside it;
- conditions show **✓** or **✕** on their arrows;
- what isn't on the board (the event a run stood in for, a sensor it checked, the MQTT topic a script publishes to) gets
  **a temporary dashed box** beside what it touches;
- a step that reaches a device's entities or an area's lights says over that box what it did: the action, which of
  them, and with what;
- a box with a delay running shows how long is left;
- a state trigger with From and no To that fires on a change *into* a state it lists under From (`from: [off, on]`
  fires both ways) is pointed out in the timeline, with **Dismiss** beside it.

The bar under the board steps through it: **first**, **back**, **forward** and **last** (the same step bar as
[Why?](debugging.md#why-is-it-on)), with where you are ("Step 9 of 10"), **Replay** (play it again), **Back to before this** (the sandbox
as it was before the step you're on) and **Clear**. Clicking a row in the drawer goes to that step.

## Timeline, States, Explore and Coverage

**Timeline** lists everything that happened, newest at the bottom, numbered like the board:
A change that leaves the state as it was says what did change: *Thermostat: Fan mode → On*, not *Thermostat → Heat*.

- a sentence over each thing you did ("Motion turned on: Hall light on, timer started", or "Started nothing");
- every trigger, condition (with why it passed or failed), action, change, message and call;
- an action reads in words, with its id in the small print ("Start: Garage open timer · timer.start"; "Would say:
  Garage left open" for a message);
- click a line to see, under it, what started its run ("Started by Garage Door: closed → open"), with the run's
  variables at that point folded below (`trigger`, `repeat`, `wait`, responses).

**States** lists every entity with its state and attributes, the changed ones first ("was off", or "2 attributes
changed" when the state is the same). Each is editable in
place (**Set…**), and **Put back** returns it to your home's value.

**Couldn’t tell what comes of this** means the sandbox had to rely on something it couldn’t determine.
For example, a thermostat told only to turn on may have picked a mode that a later condition reads. Use **Show** to inspect the steps.
The scenario contributes no support to a suggested rule. When you keep examples, the board replays the checks with
their captured inputs and selected expectations. If it can’t confirm one, the whole selection stays unsaved.
A scenario chosen to demonstrate a broken rule should still break that rule on replay.

**Couldn’t check this rule** is a rule of yours that no scenario could tell anything of, with why: what it is about isn't there, or isn't known
here. It isn't counted with the rules that held.

**Explore** finds what nobody thought to try: a piece that never gets to run, a way to break a rule, two automations that pull
one thing two ways. It looks for a way to make each automation and script of the function run. It does each thing that could happen
here by itself (every value Set offers, every button, event, message, webhook, tag and sentence, a script run as something outside the
function would, Home Assistant starting, and a day with nothing done), then what each piece's conditions ask for, then several in a
row with waits between them, and lets the clock run on up to a day after each. So it also
finds what one thing alone can't reach: an automation whose trigger is already as it names it (the door is closed, and it
starts on *closed*), one that needs two things (guest mode on, then motion), one that waits, one for another day of the week.
What it finds is cut to the fewest steps.

It looks at what the function can do, not at what would come of something done now. So each of its scenarios starts from the values your home
has now, but as if Home Assistant had just started: nothing is in the middle of a run, and no timer is running. What was running is named
above the results. **Show** plays a scenario from that same start; **Bring them back** returns to your own steps, and to the home as it was.

It then says, most important first (**No trouble found** when there is nothing worth a look):

- **What is worth a look**: a piece it found *no way to start* (or one that something starts and whose conditions stop it
  every time, with the condition that was never true), a way to break one of the function's [rules](rules.md), a way to make
  two automations [pull one thing two ways](home-health.md#conflicts), and a loop. Each has **Show**, which plays the scenario in
  the sandbox. "No way found" is said with how many scenarios were tried: it is a search, not a proof. It is said only of what was
  looked for: what there was no time for yet is named under the result, and **Look further** goes on with it. When the automation
  did run for real lately, it says that instead. **That's intended**, apart at the end of the row, sets one aside, for every administrator, until that
  automation is changed.
- **Scenarios** ("2 scenarios run every piece"): a scenario is something that can happen here (a thing set, time passing) and what the function then
  does. These are the fewest that between them run every piece. **A day with nothing done** comes first where the function does something
  on any day: when each piece runs and what it changes ("8:00 AM, Count filter down: Filter counter 65 → 64"). Each scenario after it
  says only what goes differently from that ("Filter is due also runs. Filter counter ends at 0 instead of 64."), with **All that
  happens** under a fold. What ends the same but took longer, or came at another time, is said as well ("Porch lamp is on for 17 h 28 min
  instead of 1 h"). **Show** plays it in the sandbox, step by step on the board, so you can watch
  what happens and why. **Keep as a check** saves one as a [saved check](testing.md) expecting what came of it: it is played
  again whenever the function changes, and you are told when it no longer ends that way. **Keep all** asks first: each by the name
  it will have, with what must run and what must be so then, and a tick to leave one out. A check holds what happens now, right or
  wrong, so untick what isn't as you want it. So a function with no checks has a
  set to hold every later change to, and **See the results** goes to them. The function's **Checks** tab offers this when it is empty
  (**Find scenarios with Explore**).

  With saved checks there already, what **no saved check runs** comes first, and each scenario says which pieces those are. The ones
  that run only what your checks run already are under a fold, and are ticked out of **Keep the new ones**.
- **What it takes to run each piece**, by piece.
- **Rules it seems to keep**: what answered what in every scenario ("When Hall motion becomes on, Hall light must be on within
  10 s"), offered only when at least two scenarios show it and none breaks it. Something that happens three times in one scenario is
  shown by one. A scenario that ended before the rule's time was up shows nothing, and isn't counted: *Shown by 2 of 5 scenarios. In 1
  other it can't be told: the scenario ended before the rule's time was up.* **Add** makes one a rule of the function;
  **Add all** adds every one; **Edit** opens the rules' editor on one, to change its time or what it is about before it is
  added. They are guesses at what you mean: add the ones you do. A rule is read from what changed: a state, or, where the
  state stayed as it was, the attribute that did; those about states come first. A thermostat whose fan was turned on stays "heat": the rule offered is
  of its fan mode, never that it "must be heat". None is made of a number (a measurement at one exact value, a brightness).
- **What it couldn't tell**: a call whose effect the sandbox doesn't know, a scenario that needed an answer it doesn't have,
  automations that are turned off, pieces that nothing done here could start, and what it didn't try (a sentence with a word to fill in, a Z-Wave value).

Under the result are the ways to go on: **Look further**, from where it was and for longer; **Shake it**, below;
and **Start over**. A search takes about twenty seconds at most. On a phone, where one side of the sandbox shows at a time, its answer comes up when it is done; if you have
gone back to **Do** or to another tab meanwhile you stay there, and a message says it is done, with **See it**. A rule added
since it looked is said not to have been looked for, with a way to look again.
With something done in the sandbox first, it asks whether to start
from the home as it is or from what you did (a saved check's **⋮** menu has **Explore from here**, which plays the check
first). With a box picked on the board, **Only *name*** looks for that one alone. What
was found stays until a config changes, also after the sandbox is closed.

### Shake it

**Shake it**, beside **Explore**, takes everything the function reads in a trigger or a condition, with the values each had in the past
week: a state, or the attribute that is read, and of a number its least and its most, with the values your automations
name in between. What didn't change in the week is taken too, through the states your automations name: away, a holiday, summer. Those
are the ones nobody has seen mixed with the rest. It needs no search first. It plays the combinations: every one when there are few enough for the time, otherwise enough that every
two values of every two of them meet, and more at random. Each combination is come to from the home as it is now, in more
than one order and with different waits between, the same ones every time. It never sets what the function only changes. It says:

- how many sequences it tried, across how many inputs, and how many of all the combinations of their values that is, with how things
  are now counted as one of them. **What was tried** lists each input with its values, and marks those that weren't seen and are only
  named by what runs here;
- the ways they ended, the most common first, each by what goes differently from a day with nothing done, with a scenario to **Show**.
  What is said is of that scenario. The others end the same way, and where they took longer or shorter over it that is said beside it
  ("All 8 end this way, but the time varies: Porch lamp is on for 16 h 52 min to 17 h 7 min"), with **Show the longest** or **Show the
  shortest**. How long something was on is counted whoever turned it on, and **Show** plays all of the time that is told of;
- **what the order, or the time between, decided**: the same things set that ended two ways, as the smallest such set, with
  both scenarios ("guest mode on, then motion: the welcome runs. Motion, then guest mode: it doesn't"). Only what ends differently is
  said. Where one thing was set at two times, it says when, and what ran in between ("Set Filter counter to 90 at 7:00 AM, before
  Count filter down runs");
- what made no difference: it was left out of a few scenarios, which went the same: the same runs, at the same times, and the same end.

Whatever a shake reaches counts for the pieces and the rules like any other scenario.

**Stop** stops either early.

**Coverage** runs the function's saved checks (and, ticked, what you did here) and marks what they reach of each
automation and script: every trigger, condition, action and branch, as **reached**, **never reached**, or for a
condition **true and false**, **only true** or **only false**. It's how you see what your checks don't test yet.

## Undo, Again, and starting over

- **Undo** goes back to before the last thing you did.
- **Again** repeats one of the last things you did ("Clock to what's due", "Set Garage Door to open").
- **Start over** (the circular arrow in the heading) takes a fresh copy of your home's states, and clears the timeline.

The sandbox is a copy from the moment it opens: changes in your home after that aren't picked up until you start over.

## Saved checks

After doing something in the sandbox, **Save as a check** keeps the steps, the states (with since when each had been so, and what led up to it) and the time they started from,
and what came of it: you tick which outcomes it expects (the door ends closed, "Close garage" runs to the end, an
automation is stopped before the end, or doesn't run).

The board replays every check on the function's current configs whenever they change and when you open the function.
A check that reads something it didn't capture (a light it toggles, a counter it counts on, a state a trigger starts
from) is run a second time with that turned the other way: if the outcome then differs, it depended on your home as
it is now, and the check is **unsure**, saying so, never a pass or a fail on that alone. A check that changes something
it didn't capture that a trigger listens to is unsure too, whatever that thing is now: whether the trigger fires
depends on what it was before (a "from", a number crossing a line, a state set to what it is already). Setting
something nothing listens to is the check's own, and can pass.
A check that stops passing becomes a red **problem** saying what happened instead. It's a regression test for a part of
your home, and like the sandbox it never touches your devices.

The sandbox's **Checks** tab lists the function's checks as [the function's own Checks](testing.md#saved-checks) does: what they came
to together, then each with how it does on the configs as they are now, one that failed open with **Replay** and **Run again**, and
the rest in its **⋮**. **Save as a check** is at the top. **Import**, under the list, adds one someone pasted, keeping only what
a check can hold. A shared check names the entities it uses and the states it starts from, so share it only where those names are
fine to show.

[Home health](home-health.md#check-every-function) can run every function's checks at once, and [Testing](testing.md)
has more on using checks well.

## When it asks you

An integration's own condition can't be looked up here: only that integration knows. The sandbox asks it in the drawer, and your answer is
used for that step. A run's result is only as good as your answer. An answer is taken as you type it: `21.5`, `on` or `true`, or JSON for a
list or a set of values. Data for a step (a Run's fields, an event's, a webhook's body) is JSON or `key: value` lines, and data it can't
read is said, not sent.

## What it follows

**Everything Home Assistant itself does with an automation or a script**: every trigger, condition and action of its own, templates, waits,
run modes, variables, `continue_on_error`, and what a script answers. There is no list of what is supported, because nothing of it was written
again for the sandbox. An automation Home Assistant wouldn't take isn't taken here either, and the board says why.

**What comes from outside is yours to do.** A remote's button, a tag, a webhook, a sentence to Assist, a calendar's event and Home Assistant
starting or stopping have their own rows in [Send an event](#send-an-event) and Press.

**Helpers are Home Assistant's own too**: toggles, numbers, selects, texts, dates, counters and timers, and the ones that follow something
else, made there from the same settings: template entities of every kind, min/max, threshold, groups of every kind, times of the day, schedules, a
switch shown as something else, generic thermostats and hygrostats, a mold indicator, and people, who are where their phones are. MQTT entities
follow their topics, with `off_delay` and `expire_after`. The sun rises, zones count who is in them, and a scene made in Home Assistant's editor
sets what it holds. The first lines of the Timeline name the helpers that follow, and those it can only take as they are.

**Setting one that follows something** sets what it follows: say that a group is on and its members are, that a switch shown as a light is on and
the switch is; a generic thermostat is told, and sees to its heater. A schedule can be turned by hand too. What only its week knows (when it turns
next) [isn't known](#what-isnt-known) then.

**Devices are stand-ins** that do what they are told, at once: alarm panels, buttons, climate, covers, valves, fans, humidifiers, lawn mowers,
lights, locks, media players, numbers, remotes, selects, sirens, switches, texts, dates and times, vacuums and water heaters. Whether an action is
right for one (a mode the thermostat hasn't got, a brightness that is no number) is for Home Assistant to say, as at home, and a run it
refuses stops there. An entity that is unavailable is passed over.

Notifications, TTS and log messages are listed as messages. Any other call, one to an integration, is listed as one it would make, and what
it may have changed [isn't known from then on](#what-isnt-known). A change that sets off more than 2,000 steps is stopped as a loop.

## What it can't show you

- **Only the automations and scripts on this board run**, unless you tick Whole home. Node-RED flows, alerts and an integration's own logic never
  run, so a chain through them stops at the edge.
- **Devices answer at once**, unless the Device row says otherwise. Values don't change by themselves: a temperature
  stays where it is until you set it.
- **Helpers worked out from the past** (statistics, a derivative, a utility meter, a filter, history stats) are as your home has them until what
  they follow changes, or time goes on for one that goes by the clock. What they come to then can't be told here:
  it [isn't known](#what-isnt-known), until you set them.
- **An integration's own actions aren't done here**: they are listed as calls the run would make. What they may have changed isn't known
  afterwards (below).
- **Time only moves when you move it.** Everything else happens at once, so races between automations that depend on
  real timing won't show.

A sandbox run shows what your configuration says should happen. It doesn't prove your devices, integrations or the rest
of your home will do it.

## What isn't known

Some of what an action does can't be told here: an integration's own action, which mode a thermostat goes to when it's only told to turn on,
what a player plays, where a cover is that was stopped on its way, what a helper worked out from the past comes to. The sandbox still shows what it had, and a line on the Timeline says
what isn't known: *"What Hall thermostat comes to isn't known here: its state."*

- **It counts only where something goes by it.** A condition, a trigger, a template, a helper or a check that reads it can't be told
  from this run, and a saved check says **can't tell**, with what it was. If nothing reads it, nothing is said against the check.
- **It is known again once it is set.** A light turned on is on, whatever it was before. A toggle, or a step up from a brightness that isn't
  known, is as unknown as what it started from, and so is a helper worked out from it.
- **What happened before it is certain.** Something nobody can know at noon takes nothing from what ran at eight: Explore still says of those that
  they start, and shows the way there.
- **Since when something has been so** can be one of these too: the sandbox starts from your home as it is, with since when, when it was last heard of and
  whether a person did it, and a check keeps that. One from an
  earlier version of the board doesn't have it, so a check that goes by it (*off for ten minutes*) can't tell until you [record it again](testing.md#saved-checks).
- **What an action answers** (a weather forecast, say) isn't known either. What a script of yours answers is.
- **An action nobody can say the reach of** (one the sandbox doesn't know that names no entity, `shell_command` or `rest_command`) is
  listed, and that is all that is said of it.

Two things are taken for granted: that a device does what it is told, and that a code in an action is the right one.

## How close to Home Assistant it is

It *is* Home Assistant: the engine you have installed, not a copy of it written for the board. (Until 0.39 it was such a copy, and most of what
was found wrong in it was a place where it did a little less than Home Assistant, and answered all the same.) Update Home Assistant, and the sandbox has the
new one from its next start.

What the board adds is the outside of a home (the stand-ins, the clock, the rows you press), so that is what is tested on every change: over 200
small homes are played in the sandbox and in a Home Assistant that isn't sealed off, step by step, and every call and every state compared; each week it does
the same with 1,000 random homes, on the oldest Home Assistant the board supports, the newest, and the next one.
