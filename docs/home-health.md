# Home health

**Home health**, in the left column, is what's worth a look across the whole home, where [Problems](problems.md)
shows one function. [Home](home.md) shows its counts. None of it is an error by itself, and nothing in it means something is safe to remove.
[All the documentation](README.md).

- [Opening it](#opening-it)
- [Dismissing a row](#dismissing-a-row)
- [Check every function](#check-every-function)
- [Conflicts](#conflicts)
- [What can't work as written](#what-cant-work-as-written)
- [Templates](#templates)
- [Templates not true in a while](#templates-not-true-in-a-while)
- [Reading what's gone](#reading-whats-gone)
- [Nothing uses](#nothing-uses)
- [Configuration](#configuration)
- [Runs](#runs)
- [Parked and kept](#parked-and-kept)
- [What it reads](#what-it-reads)

## Opening it

**Home health** in the left column opens its page (its address ends `/-/health`). Each section with
something in it is a tab with its count. The others are together in the last tab, **Nothing found in 6 more**: each one by its
name, and opened, what it looked at. A section has an address of its own (`/-/health/conflicts`, `/-/health/templates`), so a
link or a bookmark can point at one. On a phone the sections with something in them are under one another, with a button for each at
the top that goes there, and the rest are behind one line at the end. It reads everything once when it opens ("Looking through every automation, script, helper, flow and
dashboard…") and changes nothing. Pressing **Home health** again while it shows looks again.

**A section that couldn't read everything says so** at its top: what it missed (the runs Home Assistant keeps, three
templates, a dashboard), and that what is listed is only of the rest. With nothing found in the rest its tab has a **?**, and it
is not among the sections with nothing found.

Each line has:

- **Show** or **Problems**: the item on its function's board, or that function's problems;
- **Open**, **Edit**, **Settings** or **Runs**: Home Assistant's own page for that item;
- **Dismiss**, and a **⋮** with the rest.

## Dismissing a row

**Dismiss** says that a row is as it should be: a helper you use by hand, an automation that is meant to be in YAML. It leaves
the section's count and Home's, on every board. It is under **dismissed** at the end of its section, with **Bring back**.

It is listed again when what was found is another thing: a run that failed is dismissed until a later run fails, a dashboard
until something else on it is gone, a template until it is edited. **Skipped by its mode** and **Runs too fast** come back once
it is clearly worse: at least twice as many as when you dismissed it, and at least three more. Deleting the automation or
helper forgets it. Conflicts,
templates not true in a while and automations that aren't as usual have their own words for it (**That's intended**, for
one), and do the same.

## Check every function

Replays every function's [saved checks](testing.md#saved-checks) in the sandbox, one function after another. Nothing is
sent to your devices. It is at the top of the page once a function has a saved check, and at the end until then.

- **Check N functions** starts it. It says which function it's on ("Checking 3 of 12: Garage…") and has **Cancel**,
  which stops after the function in hand; what was checked is kept on each function's Problems.
- When it's done, it lists the functions with a check that failed (or couldn't tell), each with that check's name and what was
  wrong ("Garage open timer should end idle; it ended active"), or says every check passed. Press one to go to that check, open
  among the function's [Checks](testing.md#saved-checks); the arrow there comes back.
- Between runs it says how every function's checks **stand**: what each came to when it was last run, wherever that was (the
  function opened on your phone counts), with when the oldest of those answers is from. A check that was made or changed since
  it was last run, or for which something its run went through was (a rule, an automation, a script it calls), has no answer: it
  is counted apart, as one **to run again**, and "every check passed" is never said over it.

**Do it after Home Assistant updates.** When one of those answers was given on another version of Home Assistant than
yours is now, **Home health** in the left column gets a dot, and the page says "Home Assistant was updated from 2026.12.1
to 2026.12.2 since some checks were last run."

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
- A trigger or step turned off (in Home Assistant's editor, or a sequence or branch it is in) does nothing, so it is no
  conflict. What it names still counts when you delete something.

A row says what happens to what, and when ("Porch light gets opposite commands when Porch motion changes to on"), and under it
each of the two automations with what it does. Within one function, the same conflict is one of its
[problems](problems.md#what-it-finds).

### Looking into one

Starting from the same thing doesn't mean both ever act: a condition may keep them apart. **Look into it** says how sure it is:

- **It has happened**: in the last 10 days, one of the two changed it and the other changed it to something else within a
  minute, **each set off by what they share**. It says how often, and when the last time was. This is read from Home
  Assistant's logbook: the thing's own entries, and the two automations' (those say when each was set off, and by what). The
  logbook can only show it when the state itself changes (a thermostat's target temperature is kept beside its state, so that
  can't be seen).
- **It can happen**: the [sandbox](sandbox.md) made it happen, from your home as it is now, with what they share setting off
  both. It says what that takes, then each of the two commands on a line with when it came and what set it off, and how the thing is
  left. **Show it** plays it on the board, where **←** leads back to the row you came from.
- **Possible**: neither. That isn't proof it can't happen.

**Close together** is said apart, and is never "it has happened" or "it can happen": one of the two told it and the other told
it the other way within a minute, but from starts they don't share (one when the motion begins, the other at ten), or the
logbook doesn't say what set one of them off. "Time" in the logbook isn't enough by itself: it counts as the time the two share only
where one of the automation's own entries says that it started just then. That is often just the order of things; it is there as a lead.

Two automations that share more than one start (both at 22:00, and both when the door opens) are one conflict that names every
one of them.

Looking changes nothing.

### Which one should win?

Take a hall light that goes off when the hall has been still for ten minutes, and a second automation that keeps it on while guests
are here. When the hall goes still both act on the light, and which of them has the last word is chance. Where the sandbox made such a
thing happen, the dialog offers to keep that scenario as a [saved check](testing.md#saved-checks) with the ending you want: **Guests stay
over (on)**, say. The check fails until that one wins, which is how you know the fix worked, and tells you if it ever stops winning.

### When it's meant

Some are on purpose: the night automation is supposed to win. **That's intended**, with a reason if you like, takes a conflict off
this list and out of the function's problems, on every board. It is kept under **marked as intended** below the list, where **Not
intended** brings it back.

What you say is about what the two do now. If either is changed in what it does to that device, or in what they both start
from, the conflict is listed again. Renaming any of them changes nothing: the device, the two automations and what they
start from are each known by what Home Assistant's registry knows them as, whatever they are called.

## What can't work as written

Steps that ask for something that can't happen, read from each automation's and script's configuration:

- **A state an entity is never in**: a state trigger's **to** or **from**, or a state condition's **state**, that the
  entity is never in, with the one it likely meant ("waits for Garage Door to be "opened": did you mean "open"?").
  Only where Home Assistant keeps an entity's states to a fixed set (a cover, a lock, an alarm, a media player, a
  climate's modes, everything that's only on or off …), and the options of a dropdown or select ("isn't one of its
  options now", since those can change). A sensor can be anything, so it's never reported. The sets come from
  Home Assistant's own code (`scripts/gen_entity_states.py`), and the state an entity is in now always counts.
- **An action handed a different kind of entity**: `input_number.set_value` on a `number` entity, `light.turn_on` on a
  switch. An action of one kind only acts on entities of its kind, so it does nothing there, and the automation goes on
  as if it had. Home Assistant's own actions (`homeassistant.turn_on`), an integration's own, a script's fields and an
  old-style group's members are left alone.
- **A trigger ID no trigger has**: a condition looking for a trigger ID that none of the automation's triggers has (a
  trigger without an `id` has its place, `"0"`, `"1"` …), so it can never match.
- **An attribute the entity hasn't had**: a state or numeric state trigger's or condition's **attribute**, or a
  template's `state_attr()`, `is_state_attr()` or `states.<entity>.attributes.<name>`, naming an attribute the entity
  hasn't had in the recorder's history (the last ten days), with the one it likely meant ("reads Bed Light's
  "brightnes" attribute …: did you mean "brightness"?") and what it has had. Many attributes are there only in some
  states (a light's brightness while it's on, a player's title while it plays), so it's careful about what it reports:
  - never an attribute Home Assistant itself names for any entity, or for that kind of entity, and never one some
    entity keeps out of the recorder (both lists come from Home Assistant's own code, `scripts/gen_entity_attrs.py`);
  - never for an entity with no history (one the recorder leaves out), one recorded without its attributes, or one
    that stayed in one state the whole time, since an attribute of another state couldn't have shown.

  This part reads the history after the rest is shown ("Reading the recorder's history …").

**Open in Home Assistant** on a row opens its editor.

## Templates

Every template in your automations and scripts is read by Home Assistant's own Jinja and checked as
[Template Studio](template-studio.md) checks one, for what stops it with an error or makes it give the wrong answer.
That's every template Home Assistant renders: whatever an action is given (a calendar event's description included)
and every variable; not an automation's or a step's own name and description, or a script's field definitions, which
it never renders. It looks for:

- a state compared with a number (`states('sensor.t') > 20`: a state is text, so that's an error, and `== 3` is never
  true), or used in arithmetic (`states('sensor.t') + 5` is an error, and `* 2` repeats the text);
- a function, filter or test Home Assistant doesn't have (often a typo, `state(` for `states(`);
- a function used where templates can't use it (a trigger's variables are worked out before anything in your home can
  be looked up);
- a filtered list counted before it's made a list, a list or mapping changed in place, `states.light.porch.state`
  (an error while the entity isn't loaded), and an entity it names that isn't there.
- an attribute in a sum or compared with a number (`state_attr('light.porch', 'brightness') / 255`: an error whenever
  the attribute is none, as a light's brightness is while it's off), and `map('float')` with no default (an error at
  the first member with no value).

A missing default (`| float` without one) isn't listed here: Template Studio says so where you write one. **Explain**
on a row opens the template, its trap marked, with the fix Template Studio offers. Reading every template takes a
moment; the section says so while it reads.

## Templates not true in a while

Under the templates, in the same tab: the templates Home Assistant hasn't seen true lately.

- A **template binary sensor** that hasn't been on.
- An **automation with a template trigger** that no template trigger has started (one that's turned off is left out).

Each is listed after **a week**, and again after **a month**, with when it was last true ("Last true 8 d ago", or
"Not true as far back as Home Assistant has kept"). It's an observation, not an error: a smoke alarm's template is
meant to stay false. So each has a Dismiss, worded by what it does:

- **Ask again at a month** (at a week): it's quiet until it has gone a month without being true.
- **Dismiss until edited** (at a month): it stays quiet until its template is edited. Then it's listed again.

Either is for that template and that quiet spell: if the template is edited, or it's true again and then goes quiet
again, it's listed again. A dismissal goes with its entity: if the entity is renamed it moves, and if it's removed it
goes.

Dismissals are shared by everyone who uses the board, since whether a template is meant to stay quiet is a fact about
the home. **N dismissed** opens them, each with **Bring back**. **Explain** opens the template step by step.

Where it comes from:

- **The week** is read from what Home Assistant already keeps: the recorder's history of the sensor (ten days by
  default), each automation's last run, and the logbook's note of what started a run ("… via template"). An automation
  that ran this week and has nothing in the logbook (kept for less time, or left out of it) isn't judged on the
  logbook: only on what the integration watched.
- **The month** needs longer than the recorder keeps, so the integration listens and keeps things itself: when each
  template binary sensor last turned on and when it went off again ("last true" is when it stopped being true), when
  each automation was last started by a template trigger, and when it first saw each. So a month is counted from
  when you installed 0.37.0, not from before it.
- **What nobody was listening to.** The integration notes once an hour that it's listening. A silence of more than two
  hours (Home Assistant was off, or the integration wasn't set up) is a gap. A week or a month with more than a tenth
  of it in gaps isn't counted as watched, so nothing is said about it from what the integration kept; a row says how
  much of its window wasn't watched ("not watched for 2 days of it").
- **An edited template starts again.** When the board sees that a template changed since it last looked, its week
  and month start again from then.
- **Time an automation was off isn't counted against it.** While it was off (turned off by hand, or with its
  function paused), nobody was listening for its template, so that time counts as not watched, as the time Home
  Assistant was down does. A function paused for a few hours now and then is still listed; one off for more than a
  tenth of the week or month makes no claim for it.
- The recorder's week counts only when the recorder has the sensor from the week's start. If it only has the last few
  days (it was set up recently, or the sensor is excluded), it doesn't count.
- A template counts only once it has existed for the whole week or month, and only as far back as something has been
  watching it. One neither the recorder nor the integration has watched for a week isn't listed at all.
- Template conditions and wait templates are left out: Home Assistant keeps nothing durable about them.

The integration only listens for this; it changes nothing in Home Assistant. What it keeps is entity IDs and times, in
`.storage/functions_board.tplwatch`. After updating to 0.37.0, this part shows once Home Assistant has been restarted.

A function's own are also in its [Problems](problems.md#templates-not-true-in-a-while) list.

## Reading what's gone

What still names an entity Home Assistant doesn't have any more: a group's member, a scene's entity, the source of a helper that
follows others (template, min/max, threshold), a dashboard's card, a step of an automation or a script.

**An entity that is gone is one row**, however many still name it, since it is one thing to put right:

- **Named in several places**, it is at the top, with all of them: "light.hall is gone, and 5 still name it", and under that the
  automations and scripts (with their function), helpers, groups, scenes and dashboards. **Replace…** opens the
  [replacer](replace.md) on it for the whole home, **Dismiss** says it is fine as it is, and the **⋮** has the way to each of them.
- **Named by one** helper, group, scene or dashboard alone, it is in that one's row.
- **Named only by automations and scripts of one function**, it is in that function's [Problems](problems.md); by those in no
  function, under [Configuration](#configuration).

A function where you dismissed it doesn't count among those that name it.

If an automation, a script, a helper or a dashboard couldn't be read, that is said at the top, and an empty list is *Nothing found in
what could be read*: what is in there could be the second place that names something.

## Nothing uses

Helpers and blueprints. **Helpers nothing uses** are the toggles, numbers, texts, dropdowns, dates, buttons,
counters, timers and schedules that **no automation, script, helper, group, scene, Node-RED flow or dashboard
names**. It says what it looked through ("13 automations and scripts, the helpers that read others, groups and scenes,
1 dashboard").

If anything that could use a helper couldn't be read (an automation's config, what helpers read, a dashboard, or
Node-RED's flows when they weren't read just now: Node-RED's integration is set up and the board's Node-RED is off, or
it's on and the flows couldn't be read, or only an older read is kept; or helpers whose inner workings this Home Assistant keeps
somewhere the board doesn't know, after an update moved them), no helper is listed: it says what couldn't be read instead. Open Home health again to try again. Deleting something (its dialog's
**What uses it**) says the same, and keeps what it can't be sure about.

You may still use one by hand, or another integration may, so it never says one is safe to remove. Before deleting
one, look at [Where used](where-used.md).

**Blueprints nothing uses** are listed here too: an automation or script blueprint from which nothing is made, as Home
Assistant's own search has it.
**Blueprints** opens Home Assistant's blueprints page.

## Configuration

- **Couldn't load**: an automation Home Assistant couldn't load: its configuration has an error, and Home Assistant's
  log says what.
- **No id**: an automation set up in YAML without an `id`. Home Assistant keeps no record of its runs, and it can't be
  edited in the UI. Add `id:` with any unique text to change that. It is no fault, so Home doesn't count it.
- **Shared names**: automations and scripts with the same name, which are hard to tell apart in logs and runs.
- **References that are gone** in automations and scripts that aren't in any function (those in one are its Problems), with
  **Replace…** where the replacer can put it right, and the way to each automation in the **⋮**.

## Runs

At the top: **the past two weeks for every automation together**, as bars and in words (how often they ran, how many runs
failed, how often a condition stopped one), and the functions in which runs failed. The integration keeps these numbers a day
at a time; see [the function's entities](home-assistant.md) to chart them in Home Assistant.

**Not as usual** compares each automation with its own past, never with a fixed number:

- **It hasn't got past a condition.** Something still sets it off, and the same condition has stopped it every time for a week or
  more. It says which condition, and since when.
- **It stopped.** It ran in a rhythm of its own and has been quiet for at least three times as long as it ever was in between.
  If you changed it during that quiet, it is listed sooner, with when you changed it.
- **It is slower than its own usual.** Its last run took at least three times as long as its runs do, and longer than any of
  them. One that always takes an hour is as usual. One still going far past its usual is listed while it goes.
- **It ran far more often than it does.** Today (or yesterday) it ran at least three times as often as on its busiest day
  of the two weeks before, and at least twenty times more. It says how often, and the most it ran on a day before. It is
  held to its *busiest* earlier day, so a routine that is busy every Saturday is as usual on a Saturday. Only days on which the
  automation was on and the integration was there to count are days before: where that isn't all of them it says how many (*Of the
  14 days before, it was on and watched on 9*), and with under a week of them there is no usual yet. A sensor that flaps, or two automations setting each other off, usually shows up
  here first. Nothing more is recorded for this: it comes from the count of runs a day the integration already keeps.

**One thing behind several.** Where an automation that isn't as usual starts from, or asks about, something that is
unavailable or isn't there any more, its line says so. Where two or more go by the *same* such thing, they are gathered
under it, with since when it has been unavailable: *Hob is unavailable since Dec 24, 2:02 PM. 3 automations that go by it
aren't as usual: it may be what is behind all of them.* Each keeps its own line and buttons beneath. It is a likely
reason, not a proven one: the board says what they share, not that it caused it.

An automation that is turned off isn't judged, and neither is time when Home Assistant was down. **That's intended** takes one
off the list on every board: a stopped one until it has run and stopped again, the others until you change them.

The integration works this out itself, whether or not a board is open, from the runs it has noted since you updated it and the
traces Home Assistant keeps; the slow ones need a while before there is enough to go by. So each function also has an entity,
**Not as usual** (a binary sensor, on while one of its automations is listed and nobody has said it is intended): an automation
of your own can tell you when something stops. See [the entities](home-assistant.md). The same list, for its own automations,
is in each function's [problems](problems.md), where it counts with the function's problems: on its tab, in the header and on
its row. An automation with no rhythm to go by that hasn't run in a month (or longer, as you choose) is in the same list: see
[Quiet automations](problems.md#quiet-automations).

From the last few runs Home Assistant keeps of each automation:

- **Its last run ended in an error**, with what the error said. If it has failed every time since you changed it, and not before,
  it says so.
- **Skipped by its mode**: it was started again while it was still running, and its mode skipped some of its last runs
  ("skipped 3 of its last 5 runs"). Often a sign it should be `restart` or `queued`.
- **Runs too fast**: all its kept runs came within a minute ("ran 5 times in 12 s"), often a loop or a noisy trigger.

## Parked and kept

**Parked.** When a version is made active, a piece it doesn't have is [parked](versions.md#parked-pieces) by default:
out of its function, an automation turned off, nothing deleted. This tab lists every function's parked pieces, each
with the saved versions that have it, **Put it back** and **Delete**. Two are marked, and counted on the tab and on
Home:

- a piece **no saved version has**: nothing will put it back by itself, so decide whether to put it back or delete it;
- an automation that **is on** while parked: parked means off, so someone turned it on, and it runs outside any
  function.

**Kept copies.** Before the board deletes anything from Home Assistant (a piece a version didn't have and you chose to
delete, a parked piece, what was added since a snapshot you put back, anything you delete from the board), the integration keeps a copy of it first: its config or settings, its name, labels and
value, and whether an automation was on. Each copy has:

- **Finish making it**, in place of the next, on a copy that was made again only in part. When not all of it could be
  done, the board lists each thing with why; the copy stays, and finishing it does only what is left. What you changed
  on it meanwhile (another name, icon, area or category, or more labels) stays yours. If you changed its config, or it was deleted and
  something else is there under its ID, the copy isn't put over it, and stays kept.
- **Make it again**: made again in Home Assistant from the copy, under the same ID, with what the copy
  holds. If something is there under its ID again, it isn't put over it. Its value, and an automation on or off as
  it was, are set once Home Assistant has loaded what it made (it waits a few seconds for that). The copy goes only
  once all of it is back: if part couldn't be put back, the copy stays and the result says what, and **Make it
  again** later only does what's left. If all of it is there and Home Assistant only didn't turn it on or off, the copy
  goes too: that is asked again by itself, and the function's Pause switch lists it under `not_switched`.
  A copy keeps who each thing its steps name was. If one of them is renamed since, or another thing has its entity ID
  now, the copy isn't made again (its steps would act on the wrong thing): it says which, and stays kept. A label
  or category made again goes back only on what had it, by who each was, not on whatever has that entity ID now.
- **Download its settings**: in place of Make it again for a helper set up through a form, which Home Assistant lets only
  its own form make: its settings as a file, to set it up again by hand.
- **Throw away**: the copy is let go. It can't be made again after that.

Copies are never thrown away by themselves. There is room for 500 of them, 10 MB in all; when it is full, the board
refuses to delete rather than delete without a copy. A copy made to
[move a piece out of YAML](versions.md#a-piece-set-up-in-yaml) is listed here too.

## What it reads

Every automation's and script's config, what derived helpers read, Node-RED's flows (read again when you show them),
your dashboards' configs, your blueprints, every template (parsed by Home Assistant's Jinja, never rendered), and the
traces Home Assistant keeps of automations' runs, and the last ten days of the recorder's history of the entities
whose attributes automations and scripts read (every recorded change, so an attribute that showed only for a moment is
seen; one not seen is reported as not seen in that time, not as impossible). Always what Home Assistant has now, even
with a version's tab open. What couldn't be read (a template Home Assistant didn't answer for, part of the history,
the traces) or was past a limit (1,500 templates, 1,000 entities' history) is said in its section, never taken as
clear. A blueprint automation is read as Home Assistant fills it in. An automation or script disabled in Home
Assistant's settings is read only so that what it uses counts as used (a helper only it names is not "nothing uses");
it is not looked over for problems, since it can't run. It reads them once when it opens;
close and open it again to read them anew. It changes nothing. What each saved check came to is kept by the integration with
the checks (`.storage/functions_board.checks`), for everyone who uses the board.
