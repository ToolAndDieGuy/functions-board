# Rules

A saved check looks at how things end. A **rule** says what must always hold: *the garage must not stay open for longer than
30 minutes*. A rule belongs to the function. It needs no saved check, and it is held everywhere a change is tried: on every
[saved check](testing.md#saved-checks) (a check fails when its run breaks a rule), on recorded history in
[Compare](compare.md), and in the sandbox's Explore.

- [Adding one](#adding-one)
- [The five kinds](#the-five-kinds)
- [What counts](#what-counts)
- [Looking for a way to break one](#looking-for-a-way-to-break-one)

## Adding one

On the function's **Checks** tab, and on the sandbox's, **Rules** are listed under the checks: choose **Add a rule**. The same button is where a
rule is missed: in [Compare](compare.md) when there is none to hold a change to, and in the sandbox's Explore. The dialog, **Rules for
every check of** your function, says where they are held. The rule is a sentence with a control where each part of it is. The first
control picks the kind, under what you want of it: something that must never be, or something that must happen, and by when.
**Edit rules** changes or removes them.

Under the rule is an example with the things you picked: *For example, Heating is on and Cooling is on from 12:00 on: one of them
has to change by 12:00:05. Exactly 5 s is still allowed.* It follows what you pick, so you can see whether the rule says what you
mean before you save it. **How many times** says what it counts instead: each change to a state, each run that gets past its
conditions, or each message sent.

A time is whole seconds, minutes or hours (half a minute is fine: 0.5 min is 30 s), a count a whole number. A number that
can't be taken as typed (nothing, less than 0, 0.4 s) is said under the rule as you type it, and nothing is saved until it is
put right: it is never rounded into another rule, and never swapped for the number that was there before. Two things with the
same name are listed with their entity ids.

**A state, or an attribute.** A rule is about a thing's state (on, open, heat) or about one of its attributes: beside each
thing in the sentence, where it has any, is a second control that says **state** and lists them (a thermostat's *fan mode*
or *preset*, a light's *effect*). So an automation that turns a thermostat's fan on, and leaves it at *heat*, can have its
rule: *When Stove becomes on, Thermostat fan mode must be on within 10 s*. The values are picked where the entity says
which there are (its fan modes), and typed where it doesn't (a temperature, a brightness): a number is kept as the number
it is, so 21.0 and 21 are the same. Left out of the list: a thing's name and picture, how it was set up (a helper's
limits, a sensor's unit), and the lists of what it can be set to.

A rule about something a saved check never recorded can't be told on that check: it says so, and it is told on recorded
history and on checks that have it.

*How many times something happens* is said of one scenario, so it is a check's own: add it in that check's editor (**⋮**, then
**Edit**, under Rules). A rule made in a check before rules were the function's stays there and is held everywhere too.

## The five kinds

| Kind | For example |
|---|---|
| **Never together** | Heating must not be on while Cooling is on, for longer than 5 s |
| **Not for too long** | Porch light must not stay on for longer than 16 h |
| **Left alone** | Nothing here may change Den light while Manual override is on |
| **Answered in time** | When High water becomes wet, Pump must be on within 10 s |
| **How many times** | The phone message must be sent exactly once |

**How many times** can count a state (each time it is come to), an automation or script (each run that did something: not one
its conditions stopped), or a message sent. It can be exactly, at most or at least.

**Left alone** is about what your automations do. What you set yourself in the scenario is allowed.

## What counts

- Exactly the time you allow is fine. A moment longer breaks the rule.
- Each stretch counts by itself. Short ones aren't added up. One still going when the check ends counts for as long as it has
  lasted.
- With **0**, not even a moment is allowed. For **Answered in time**, 0 means at once.
- **Answered in time**: being so already counts, and so does being so for a moment.
- Something unavailable or unknown might have been anything. Where that could have broken the rule, the check says it can't
  tell, and names it. It doesn't pass.
- A rule can be about two things of one entity: *Bed Light must not be on while its brightness is 255*. Each side is asked by
  itself, so a brightness the sandbox doesn't know (a light turned on with none given) makes the rule one it can't tell, whichever
  side it is written on.
- A run that ends before the time a rule allows is up can't be told either. Let the check run on for longer.
- **A rule that had nothing to say didn't come up.** "When the motion comes on, the light must be on within 10 s" has nothing
  to say in a check where there is no motion. That breaks nothing, and it shows nothing: under the check its line says
  *Didn't come up in this check*, and a check that expects nothing else is **no pass**: it couldn't be told, and it says to add
  the step that sets the rule off. A rule comes up each time the other thing becomes so (Answered in time), each time it is so (Not for
  too long), and each time the *while* holds (Never together, Left alone).
- One that held says how often it came up: *Came up 2 times, and held each time*. One that was broken says how many of the
  times it was due it missed. **Answered in time** also says each time it was met, with how long that took: *due from 12:00:06, and it
  took 3 s (1 of the 3 times it was due); at 12:00:00 it was so already; from 12:00:08 it took 1 s*.
- A function's own rule says **in how many of its saved checks it came up**. *Didn't come up in any of the 4 saved checks*
  means nothing here tests it yet. A rule that was broken did come up. Where a check never recorded what the rule is about,
  it says that it can't be told there, which is not that it didn't come up; and a rule made since the checks were last run
  hasn't been tried.
- A rule made by a newer version of the board than yours, of a kind yours doesn't know, isn't dropped without a word: what is
  held to the function's rules then says it can't tell.
- **How many times** counts runs that began, however they ended: one still going when the check ends (it is said that it wasn't
  over), one that ended in an error, and one that was stopped on its way because the automation was started again (*restart*
  mode), which may have turned something on by then. One waiting its turn (*queued* mode) counts too: Home Assistant has taken it
  and will run it. A run its conditions stopped, or that its mode didn't let start, is none.
- **What wasn't known** could have been anything. A sensor that was unavailable for a minute may have turned on ten times in it, so
  *at most once* can't be told over that minute, and *answered in time* can't where the answer wasn't there. The check then says what
  wasn't known, and from when to when. What was seen stands: a rule seen broken is broken, whatever else wasn't seen.

## Looking for a way to break one

**Explore**, in the [sandbox](sandbox.md#timeline-states-explore-and-coverage), also looks for a way to break the function's
rules. It does several things one after another, waits as long as your automations do in between, and lets a day pass. When it
finds a way, it cuts it down to the fewest steps that still do it and shows them; **Show** plays it on the board, and **Keep as
a check** keeps it, expecting that rule.

Explore also offers **rules the function seems to keep**, read from what it did in every scenario: add the ones you mean.

It tries up to 400 scenarios for each rule. Finding none isn't proof there is none, and it says so.

**How many times** is left out: it is said of the check's own scenario, and any other scenario has another right number.
