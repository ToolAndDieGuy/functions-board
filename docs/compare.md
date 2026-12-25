# Compare a change before you save it

You change a value in **Edit**. Before you save it: will what you rely on still work, and if not, when does it first go wrong?

**Compare**, beside **Save**, tries your change and what is saved on the same days, in the sandbox, and puts the two side by side. Nothing is written, and nothing in your home is changed. Your unsaved change stays as it is.

## What it tries

- **Your saved checks.** Every check of the function is played on both versions. Each has its own answer, by name.
- **Recorded history.** What Home Assistant recorded since yesterday, or in the last 3 or 7 days, is played on both. This needs no saved checks. Changes the function made itself are left out, since each version makes its own; what someone did by hand, or another automation did, happens to both.

A function with no saved checks starts on history. Pick the other one at any time.

## What it answers

| Answer | It means |
|---|---|
| **Newly broken** | It holds now, and wouldn't with your change |
| **Already broken** | It breaks either way, so your change isn't what breaks it |
| **Fixed** | It breaks now, and wouldn't with your change |
| **Still passes** | It holds either way |
| **Can't tell** | Something it depends on isn't known, and it says what |
| **Not tested** | There is nothing to try it on. You can still save |

The answer at the top is never better than the worst one under it.

**What happens differently** shows even when everything passes: the first difference, when it is and which automation makes it; for how long things are on, before and after; and what each thing did, as bars. **See it in the sandbox** opens the sandbox at that moment, with your change running. There you can switch to the saved version. The arrow at the top brings you back.

Your change is at the top of the page with its control. Change it again there and the answer follows. An answer for an older value is taken away at once, so what you see is always for the value you see.

## Rules

A check looks at how things end. A **rule** looks at everything in between:

> *Den light must not be on while Vacation is on, for longer than 5 seconds.*

Add one with **Add a rule**: here, or in the function's **Checks** (a check's ⋯ menu). It is kept with the check, holds every time the check runs, and is tried on recorded history too.

- The seconds are what you allow. Exactly that long is fine; any longer breaks the rule, from the moment the two came together.
- Each time together counts by itself. Short ones aren't added up.
- With **0**, not even a moment is allowed.
- One still going on when the check ends counts for as long as it has lasted.
- Both states can be any state: a door *open* while the alarm is *armed*.

## When it can't tell

It says so instead of guessing, and it names what is missing:

- The check doesn't have something your automations read. Record the check again to have it in it.
- Home Assistant has no history of something, or only from a certain time on. Before that, it isn't known.
- Your automations do something the sandbox can't follow (see [what the sandbox can't do](sandbox.md#what-it-is-and-what-it-isnt)).

## What it doesn't do

- It replays what was recorded. Events (a button press, a tag) aren't in Home Assistant's history, so an automation started by one doesn't start on history. In a saved check it does.
- On history, how other automations would have answered a different result isn't worked out: what they did is played as it was.
- A change to a helper made of settings pages (a template or a group helper) isn't part of it.
- History stops at 2,000 changes, and it says where.
