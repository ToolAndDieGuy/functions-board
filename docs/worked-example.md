# One problem, start to finish

A made-up evening, to show how the parts fit together: finding out why, changing it, seeing what the change does before it is
saved, keeping a check so it stays right, and going back. Each step links to the page that has the rest.

The function is **Den**: an automation, *Dawn light*, turns the den light on when somebody moves before sunrise. Someone says:
"the den light blinded me this morning."

## 1. What happened, and why

Open **Den** and press **History**. This morning's run is in the list, with what followed it: *Den light: On, brightness 220*.
Press **Why?** on the light's change and it is followed back: the light, the automation that turned it on, the motion that
started it. The run's own trace says what the automation saw, which goes before anything worked out later.
[Debugging](debugging.md)

Further down is a line **Edited: Dawn light**, two days ago: brightness 40 became 220. The timing makes that
edit worth checking (that the lamp itself is fine, the board can't know). From that line you could **Put it back as it was**.
Here 40 turned out too dark, so it gets a value in between.

## 2. Change it where it is

Select *Dawn light* on the board and open **Edit**. Its steps are sentences with the values in them: type 90 where it says 220.
Nothing in your home has changed: your change is kept with the function, and isn't live until you press Deploy. [Edit](edit.md)

## 3. See what the change does

At the foot of Edit it already says what came of it: *Tried on 2 saved checks: Still passes. Den light has brightness 90
instead of 220.* Both checks pass, and still something is different. A check only says what somebody thought to expect. This one
expects that the light ends **on**, and 90 is as much *on* as 220 was. Press **See what changes** for all of it: which things
are done differently, when and by which automation, and the last days of recorded history played through both versions.
[Compare](compare.md)

If something in another function goes by what you changed, that is there too: *It reaches 1 other function, and nothing was
tried there.* That is no all-clear: it says what nobody has tested.

## 4. Keep a check of it

The two checks missed the change two days ago, so there should be one that wouldn't have. Open **Sandbox**, set the motion
sensor on, watch the light come on at 90, and press **Save as a check**. What the run came to is listed with a tick each: *Den
light ends on*, and *Den light brightness ends 90*. Keep the second one ticked. From now on a change of the brightness makes that check
fail, and the function says so. [Saved checks](testing.md#saved-checks)

To have scenarios found for you, press **Explore** in the sandbox. It looks for a way to run every piece, and lists the ones
no saved check runs first. A check holds what happens *now*, right or wrong: untick what isn't as you want it.
[Explore](sandbox.md#timeline-states-explore-and-coverage)

What should hold every time, whatever happens, is a **rule**: *Den light must not be on while Away is on*. Every check of the
function is held to it, and so are the days Compare replays. [Rules](rules.md)

## 5. Save

**Save** writes the one value you changed. A [snapshot](snapshots.md) was taken before it, and it is one step for **Undo**.
The next mornings are in History under a line **Edited**, with what the checks said and how many runs there have been since.

## 6. If you want the old one back

From the smallest way to the largest:

- **Undo**, in the toolbar: what this board just did, step by step.
- **Put it back as it was**, on the line in History: one automation as it was before one change, days later too.
- **Versions**: the whole function as you saved it under a name. **Compare** shows what would change, and can try today's checks on
  both, before you make one active. [Versions](versions.md)
- **Snapshots**: anything the board can change, as it was at a moment. [Snapshots](snapshots.md)

Each puts back what was *set*. What your home did meanwhile stays done: a message that was sent, a door that opened.
