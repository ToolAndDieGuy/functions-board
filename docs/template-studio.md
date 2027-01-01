# Template Studio

Templates without writing Jinja, and any template explained step by step. Home Assistant renders everything as you
build it, so what you see is what your home would give. [All the documentation](README.md).

![Template Studio building "How long" for the garage door being open: the questions on the left, and on the right the live value from Home Assistant and the template it writes](images/studio.png)

- [Opening it](#opening-it)
- [Explain a template](#explain-a-template)
- [Building from a goal](#building-from-a-goal)
- [The goals](#the-goals)
- [Answering the questions](#answering-the-questions)
- [Times and offsets](#times-and-offsets)
- [Custom Jinja](#custom-jinja)
- [Where it goes](#where-it-goes)
- [Changing a helper that's there](#changing-a-helper-thats-there)
- [On a phone](#on-a-phone)

## Opening it

- **Template Studio** in the left column (no function needed);
- **Add → Template helper (Template Studio)…** in a function's toolbar;
- a goal card in the [recipe gallery](building.md#recipes);
- **More → Template Studio** on a box that has templates, to explain them;
- **Edit** on a template helper the studio made (it opens on your change, if that one isn't deployed yet);
- **Edit in Template Studio** and **Explain** at the top of any template helper's Edit tab, above Home Assistant's own
  form for it.

The studio has three ways in at its top: **Guided builder** (start from a goal), **Custom Jinja**, and **Explain**.

The studio is a page (its address ends `/-/studio`). What you're making stays while the page shows, under a dialog
too: **Explain** opens over it and **Back to the builder** is the studio as you left it. Leaving the page (Home, a
function, the browser's Back) gives up its preview and keeps what you were making for when you come back (see
[Where it goes](#where-it-goes)); nothing was saved. Saving puts you
on the board of the function the helper went into. Opened from a function, the browser's Back is that function as it
was.

## Explain a template

**Explain** shows any template step by step, as Home Assistant itself reads it:

- **What it gives**, in one sentence, and its value in your home now.
- **Each step** in plain words, with its own text and its value now, worked out by Home Assistant. A step inside a
  branch shows its value only when the branch is taken.
- **When it updates**: the entities Home Assistant listens to, and how often it renders it again when the template
  reads a whole domain or every state.
- **What only a run gives it**: a template inside an automation or script often reads `trigger`, `this`, a value that
  came in (`value`, `value_json`), or a script's fields. Those have no value until it runs, so Explain says so (it
  isn't an error) and offers two ways to give them one: **Use its last run** takes them from the newest run Home
  Assistant kept for that automation or script, and **Type them** takes values you write as JSON, started for you
  with the shape of each. The template and every step are then worked out with them. A run's values are as the run
  ended: a variable a step set has its last value there, not the one it had when that step ran.
- **What if…**: how it comes out when something it reads has no value. **Try each one as unavailable** renders the
  template once for each entity it reads, as though that one were unavailable: the quickest way to find the one that
  stops it or makes it give a wrong answer. Below it, pick one entity and type a state to try. Home Assistant works
  each one out; nothing in your home changes.
- **Things to look at**: the usual traps, each with what happens and, where there is one, **a fix** that changes only
  that part of the template. Among them:
  - a state (which is text) compared with a number, which stops the template with an error, or is never equal;
  - `float` or `int` with no default, which stops it when the entity is unavailable or unknown;
  - `states.light.porch.state`, which gives nothing (or an error, for an attribute) while the entity isn't there;
  - a filter that applies only to what's just before it, not to the whole expression;
  - `select`, `reject` or `map` used as a list before it's made one;
  - reading every state in the home, which Home Assistant renders again at most once a minute;
  - a function, filter or test this Home Assistant doesn't have, or one a limited template can't use;
  - an attribute in a sum or compared with a number (`state_attr('light.porch', 'brightness') / 255`), which stops the
    template whenever the attribute is none: a light that's off has no brightness;
  - `default(0)` after `state_attr`, which does nothing for none (it only stands in for what isn't defined);
  - `map('float')` with no default, which stops at the first member with no value;
  - `last_changed`, which starts again when Home Assistant restarts (a note: nothing to fix in the template);
  - an entity that isn't in Home Assistant (renamed, or removed?).

The template is in Home Assistant's own editor: colors, line numbers, entity names offered as you type, find, and a
full-screen view. A click on a step or a trap marks its place there.

An automation's or script's templates each get a tab, named by where they are ("Trigger 1", "Action 2 › data ›
message"). Changes made in Explain are to try things out: nothing is saved, and **Copy the template** takes it with you.
A template helper written by hand the way the studio writes it gets **Edit in Template Studio**.

![Explain on a night-time window template: what it gives in plain English, its value now, when it updates, and each step with its value](images/explain.png)

## Building from a goal

**Guided builder** starts from what you want to know. The goals are in four short lists, by what you get: yes or no,
a number, words, a time. Pick a goal, answer the questions it asks, and the studio writes the
template in Home Assistant's own idioms. Beside the questions, Home Assistant answers as you build:

- its own **preview** of the helper it would make, the **value** in your home now, and whether it's available;
- **which entities** it found;
- below that, **the template** it writes. **Explain** shows that template step by step, and **Copy YAML** gives the
  helper for `configuration.yaml`.

## The goals

- **How many** are on, open or home (or how many are below or above a line, such as batteries under 20)
- **Whether any, all or none** are in a state
- **Which ones** are in a state, or below or above a line, by name
- **A number from several** sensors: average, total, middle value, lowest, highest, or one less another
- **One sensor, cleaned up**: rounded, converted (°C to °F, W to kW, or your own × and +), or one of its attributes
- **Above or below a line**: yes or no
- **Put it into words**: a state said your way (Open and Closed for on and off), a number by bands (Low, OK, High), or
  a state or attribute as it is
- **How long** it's been in a state, or the time it changed (moved by an offset), as a time
- **Time until a date** (or since it): a timestamp sensor, a date-time helper, or a calendar's next event; or the date
  itself, moved by an offset (a day before bin day), as a time
- **A time of day**, on the weekdays you choose (overnight too), and time windows: weekends, months, between sunrise and
  sunset
- **Several things at once**: all of them, or any (nested AND and OR)
- **A sentence with values** in it
- **Offset from sunrise or sunset**: the next sunrise, sunset, dawn, dusk or solar noon, moved by an offset (30 minutes
  before it, 16 hours after it)
- **Remember when it happens**: the time something last changed (or changed to a state), moved by an offset if you
  like, or what another entity was at that moment
- and more: math between two sensors (watts from volts and amps, a percentage), sets filtered by an attribute, all but
  some entities, which one is the coldest or has the lowest battery, values from JSON, daily minimum and maximum,
  counters, and custom triggers.

## Answering the questions

The studio asks only what the goal needs:

- **What it reads**: a label, an area, a floor, all of a kind, a group, or the entities you pick, narrowed to one kind
  or device class if you like. An attribute can be read in place of the state, whatever it is called ("Battery
  Level", "last-seen").
- **Which states count** (on, open, home, or your own).
- **What to do when one can't be told** (unavailable or unknown): leave it out, make the helper unavailable, or count it
  as 0.
- **How to show it**: units, rounding, words.

Entities, labels, areas and floors are picked in Home Assistant's own pickers, and a state to compare with is picked
from the states that entity has.

**When Home Assistant has a helper made for it**, the studio says so, with **Set one up** opening Home Assistant's
own setup for it: a Group for "any of these is on", "Combine the state of several sensors" for an average, lowest,
highest, median or sum of sensors you picked, a Threshold for one sensor above or below a line. Those keep their
value over a restart and have their own forms. Carry on if you want the template anyway.

## Times and offsets

An **offset** is typed as hours:minutes:seconds (`16:00:00`, `0:30:00`; minutes alone, such as `90`, work too), before
or after, up to a year. The studio says what it reads it as, or why it can't.

A **time** is given as you choose:

- **a time (ISO timestamp)**, saved as a timestamp sensor that a time trigger ("at" the helper) or an automation can
  use;
- **a time of day** (`16:45`), to show;
- **how long until it** (or since it), a number in minutes, hours or days.

Under the value, a time also shows as Home Assistant keeps it (ISO).

## Custom Jinja

For anything the goals don't cover: write your own template in Home Assistant's own editor, with the same live value
and the same ways of saving. Beside the editor is what [Explain](#explain-a-template) says of it, as you type: what it
gives in one sentence, each step with its value, what it needs from a run, **What if…**, and **Things to look at**
with their fixes, which change the template you're writing. The availability template's traps are listed too.

The result type (text, a number, on or off, a date and time) follows what the template gives until you pick one.

A template that takes Home Assistant more than 3 seconds to work out isn't shown: the live value gives Home Assistant's reason (it exceeded the time).
Home Assistant tries it in the background first, so a slow one never holds up the rest of your home.

**Guided builder** from here reads your template into answers when it's one the questions make (a template the studio
wrote, with or without your changes to its numbers and names; a set read by an attribute, an attribute among several
things and a path into a value included); one they can't make is kept under Custom Jinja, and the studio says so.

**Insert snippet…** lists ready pieces and the functions this Home Assistant's templates have (an older Home Assistant has
fewer than the newest).

A trigger-based helper's triggers are edited in Home Assistant's own trigger editor: any trigger it has.

## Where it goes

- **Save helper** makes it through Home Assistant's own template helper setup (as under **Settings → Devices & services
  → Helpers → Template**), availability included, and adds it to the function. A yes or no can be a plain on/off
  sensor, or a switch, light, fan, lock or cover you control; a number can be a sensor or a number you set. For those,
  say what each action does (an entity and its action, such as `input_boolean.turn_on`; a number passes the value it's
  set to), or choose **More steps…** for Home Assistant's own action editor: several steps, conditions, anything it
  has. Other kinds (an alarm panel, vacuum, weather, image or event) work the same way.
- **Straight into an automation**: a yes or no as a **condition** (the automation runs only while it's true), a
  **trigger** (it starts when it becomes true) or a **wait** before its actions; anything as a **variable** its actions
  read by name, or **in place of a template** the automation already has. The function's own automations come first in
  the list. In an automation of a function it is a change that isn't live until you [deploy](edit.md#deploy) it, with the function's others.
  In any other, it's saved at once through Home Assistant's config API, and Undo takes it out. The template you picked to replace
  is found again by what it says when it's saved: if the automation was edited meanwhile and it can't be told which
  one it is, nothing is changed and you're asked to pick it again.
- **YAML, for what only YAML can make**: remembering what happened needs a trigger-based template, which Home Assistant
  makes only from YAML. The studio writes that YAML with an id to find it by; you paste it into `configuration.yaml`
  (or a package), and **Reload and find it** reloads Home Assistant's templates and adds the new helper to the
  function. The studio never writes your YAML files.

**Try in sandbox** tries an unsaved template in the function's [sandbox](sandbox.md). The sandbox's back arrow brings
you back to the studio as you left it.

**Nothing unsaved is lost by leaving.** Go to another page, or Back, and the template you were making is there when
you open Template Studio again, with **Start over** to clear it. Saving, or opening the studio on something else,
lets it go.

Undo takes back what Template Studio made.

**A helper Home Assistant registers late.** The new helper is the entity its own setup made, never one found by its
name: an older sensor called the same never gets the function's label or the studio's spec. If Home Assistant hasn't
registered the new one by the time the studio looks, the message says so, and it gets them once it shows (within a
minute; after that, add it to the function by hand).

## Changing a helper that's there

**Edit** on a helper's box opens it in the studio again, with your answers, as long as its template is still what the
studio writes from them: opening never changes it. A new name typed there is part of the change. A helper with several actions, or one edited by hand, opens in Home
Assistant instead.

If the helper's settings are changed somewhere else while the studio has it open (in Home Assistant's own dialog, or
on another board), your change isn't put over them and the studio says so: leave the studio and open the helper again to work
on it as it is now.

At the foot are two ways on, and neither needs the other:

- **Save** keeps your change with the function's others, marked **Not deployed**, and closes the studio. It goes live when you press
  [Deploy](edit.md#deploy) on its board. Until then you can discard it, or open the helper again and go on from it.
- **See what changes** keeps it too and opens the function's [Compare](compare.md): the helper as it is and as you made it, on your saved
  checks or on the past days. Change a template so that a time comes an hour later, and it says which light then comes on an hour later.
  **Back to Template Studio** goes on with it.

A helper that is part of no function has nowhere to be deployed from: there the button is **Update**, and it saves at once.
**A new helper** is made at once too, since nothing goes by it yet.

## On a phone

The questions are one outline, top to bottom, with Home Assistant's live value kept at the top.

![Template Studio on a phone: an offset from sunset, with Home Assistant's live value kept at the top](images/studio-phone.png)
