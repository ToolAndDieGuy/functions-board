# Rules

A saved check looks at how things end. A **rule** says what must hold all the way through: *the garage must not stay open for
longer than 30 minutes*. It is kept with a [saved check](testing.md#saved-checks), and the check fails when its run breaks it.

- [Adding one](#adding-one)
- [The five kinds](#the-five-kinds)
- [What counts](#what-counts)
- [Looking for a way to break one](#looking-for-a-way-to-break-one)

## Adding one

In the function's **Checks** (or in [Compare](compare.md)), open a check's ⋯ menu and choose **Add a rule**. The rule is a
sentence with a control where each part of it is. The first control picks the kind.

The lists offer what the check recorded first. Something listed under **Not in this check** can be picked too, but the check
can't say what it was: record it again with that in it, or the rule can't be told.

## The five kinds

| Kind | For example |
|---|---|
| **Never together** | Heating must not be on while Cooling is on, for longer than 5 s |
| **Not for too long** | Porch light must not stay on for longer than 16 h |
| **In time** | When High water becomes wet, Pump must be on within 10 s |
| **How many times** | The phone message must be sent exactly once |
| **Left alone** | Nothing here may change Den light while Manual override is on |

**How many times** can count a state (each time it is come to), an automation or script (each run that did something: not one
its conditions stopped), or a message sent. It can be exactly, at most or at least.

**Left alone** is about what your automations do. What you set yourself in the scenario is allowed.

## What counts

- Exactly the time you allow is fine. A moment longer breaks the rule.
- Each stretch counts by itself. Short ones aren't added up. One still going when the check ends counts for as long as it has
  lasted.
- With **0**, not even a moment is allowed. For **In time**, 0 means at once.
- **In time**: being so already counts, and so does being so for a moment.
- Something unavailable or unknown might have been anything. Where that could have broken the rule, the check says it can't
  tell, and names it. It doesn't pass.
- A run that ends before the time a rule allows is up can't be told either. Let the check run on for longer.

## Looking for a way to break one

**Explore**, in the [sandbox](sandbox.md#timeline-states-explore-and-coverage), also looks for a way to break the function's
rules. It does several things one after another, waits as long as your automations do in between, and lets a day pass. When it
finds a way, it cuts it down to the fewest steps that still do it and shows them; **Show** plays it on the board, and **Save as
a check** keeps it, with that rule ticked.

It tries up to 400 scenarios for each rule. Finding none isn't proof there is none, and it says so.

**How many times** is left out: it is said of the check's own scenario, and any other scenario has another right number.
