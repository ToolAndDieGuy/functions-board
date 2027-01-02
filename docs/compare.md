# Compare a change before it goes live

You change a value in **Edit**, or a template in **Template Studio**. Before it goes live: will what you rely on still work, and if not, when does it first go wrong?

As soon as you change something in Edit, a line above **Save** says what came of trying it on the function's saved checks (*Tried on 2 saved checks: Still passes. Bed Light has brightness 220 instead of 40.*), with **See what changes** beside it. That opens Compare, which tries your change and what runs now on the same days, in the sandbox, and puts the two side by side. With no saved checks the button is **See what it would have done**, on recorded history. **Try in sandbox**, beside it, opens the [sandbox](sandbox.md) with your change instead, to play with by hand. Nothing is written, and nothing in your home is changed. Your change stays as it is.

**It has all of the function's changes that aren't deployed**, whichever part they are in and wherever they were made, so it is the running total of what **Deploy** would do. From the board, **See what changes** on the line over it opens the same; so does the button at the foot of Template Studio. Opened from Edit or from the studio it has **Save**, which keeps your change with the function's others; opened from the line over the board it has the way back there, which is where the function is [deployed](edit.md#deploy). A part that is [to be deleted](edit.md#deleting-a-part) isn't there in your version: what it did doesn't happen, and what reads it finds it gone.

**A template helper, or another made of settings pages** (a group, a min/max…), is tried too. Home Assistant's own core makes the helper twice in the sandbox, of the settings it has and of yours, so what comes of a new template is what it would give: a time an hour later, and the light that goes by it an hour later. Where nothing the function does is different, the answer says what the helper itself comes to instead. A helper that keeps something of its own (one that adds up over days, say) starts from what it had. One the sandbox can't make is **Can't tell**, by name.

## What it tries

- **Your saved checks.** Every check of the function is played on both versions. Each has its own answer, by name.
- **Recorded history.** What Home Assistant recorded since yesterday, or in the last 3 or 7 days, is played on both. This needs no saved checks. Changes the function made itself are left out, since each version makes its own, and how many those were is said under it; what someone did by hand, or another automation did, happens to both. That goes for each value: where your automation dimmed a light and you changed its color, the color stays. **The changes left out, and why** lists each one with its time ([how it knows whose a change was](#whose-change-it-was)). If a rule was broken in what was recorded and neither version breaks it, that is said too. Where that hangs on what was left out, the answer is **Can't tell**, whenever the change was: here a light is as your automation set it at once, and in what was recorded it was still dimmer, on its way there or by somebody's hand. It says what your saved automations set and when, and what it is with your change then, if that is another. A device takes a moment to answer, so a change recorded within 2 seconds of your automation setting it decides nothing. One recorded later may have been slow, or somebody else's doing, and the answer says how much later it was. A rule that must hold "not even for a moment" is given no such moment.

A function with no saved checks starts on history. Pick the other one at any time.

## What it answers

| Answer | It means |
|---|---|
| **Newly broken** | It holds now, and wouldn't with your change |
| **Already broken** | It breaks either way, so your change isn't what breaks it |
| **Fixed** | It breaks now, and wouldn't with your change |
| **Still passes** | It holds either way |
| **Didn't come up** | A rule that had nothing to say in what was tried, with either version: nothing is broken, and nothing was put to the test |
| **Can't tell** | Something it depends on isn't known, and it says what |
| **Nothing to try it on** | The function has no saved checks, or nothing it reads was recorded in those days and no rule had anything to say of them. It says nothing about your change, either way. With a shorter time picked, it offers the last 7 days. You can still save |

The answer at the top is never better than the worst one under it.

**With nothing recorded, a rule is still judged.** A light that has been on all week, with a rule that it may be on for an hour,
is **Already broken**, though nothing changed in those days; one that has been off all week, with a rule about when it is on,
didn't come up. A line under the answer says that nothing changed in the time looked at, with a longer one to pick.

**Values count, not only states.** A light that comes on at brightness 220 instead of 40 is a difference, though it comes on
either way; so is a thermostat's fan set to another mode while it stays at *heat*. An attribute that only says the state again
(how far a cover is open, once it is closed) isn't told apart from it. A blind that opens to 100 instead of 45 is a difference:
both are *open*, so *Still passes* comes with *Study blind has current position 100 instead of 45*.

The answer says when it breaks, and what the rule allows: *Newly broken at 05:10. Bed Light and Away are on together for 10 min. The rule allows 5 s.* On a phone Compare has the whole height of the screen, so the answer, both moments and the bars are seen together; drag the handle, or tap it, for less.

**What happens differently** shows even when everything passes. The answer says the first of it, and **See it** leads to the rest:
*Still passes. Bed Light has brightness 220 instead of 40.* When a check was broken already, the answer says that, and then what your
change does all the same, in the scenario it does it in. A start that moved with nothing coming of it is said too: *Dawn light is set
off at 05:00 instead of 05:30, and its conditions stop it both times.* Under the answer:

- **The moments that matter, each with Show.** *The first difference*: when it is, what is different and which automation does it, with how much earlier or later than as saved. And, when something breaks, *where the rule is broken from*. They can be minutes apart.
- For how long things are on, and the values they are given, before and after, in words. What is on more than once in the days looked at says the longest
  it is on at a time, and the time of all of them together as that: a lamp on for eight hours each of two nights isn't on for sixteen.
- What each thing did, as bars, as saved and with your change. The part that breaks is striped.

**Show** opens the sandbox at that moment, with your change running, and the timeline in front of you. Over it is where you are: which check this is, **With your change** or **As saved**, and both moments to go between. **Back to comparison** brings you back to where you were.

Under that is every scenario that was tried (*2 scenarios tried*), each with what your change does in it and what it came to for
everything it expects. **Show what happens** puts one of them above.

Your change is at the top of the page with its control. Change it again there and the answer follows. An answer for an older value is taken away at once, so what you see is always for the value you see.

## Rules

A check looks at how things end. A [rule](rules.md) looks at everything in between: *Den light must not be on while Vacation is
on, for longer than 5 seconds.* Add one with **Add a rule** here, or in the function's **Checks**: a rule is the function's own, and needs no saved check. Rules are tried on recorded
history too, except the ones that say how many times something happens: that is said of one scenario, not of whatever your days
brought.

The dialog says whose rules they are: *Rules for every check of Garage*. Saving them saves the rules, and not the change you are trying.
Compare says so (*The rules of Garage are saved. Your change to Dawn light is still a draft.*), with an **Undo** for the rules, and
the answer is held to them at once. Discarding your change afterwards leaves the rules.

## Other functions

What you change here can be something another function goes by: an automation that is part of two functions, a script
another function's automation runs, a timer whose length another function starts. Under the answer, **Other functions**
lists every function your change reaches, read from the whole home the way the [Map](map.md) reads it, with how: *Dawn
light is part of it too*, or *Goes by it: Dawn light → Bed Light → Wake coffee*. A script it calls is followed into, and what
that one changes or calls in its turn, up to 12 in a row; where it stopped there, it says that there may be more. Helpers and
groups in between don't count: it goes through as many as there are. The middle of a long way is folded (*… 4 more …*).

The answer above says how many there are that nothing was tried in: *It reaches 2 other functions, and nothing was tried there.*

Their checks aren't tried until you ask (**Try their saved checks too**): it can be a lot of them. Once asked, they are
tried with every further change, like the function's own. Each function then says one of:

- **Newly broken**, **Fixed**, **Still passes** and the rest, from its own saved checks on both versions, with the check and
  the expectation. If another function's check is newly broken, that is also said right under the answer, so nobody goes by
  "Still passes" without seeing it.
- **Not covered**: it has saved checks, but none of them runs what you changed. Such a check comes out the same whatever you
  change here, so it says nothing about this, and the board doesn't call it a pass. (A check runs the function's own
  pieces and what it was recorded with. A function that only *goes by* a light your automation turns on has that light set
  by hand in its checks.) What reaches it is when and how that thing changes, which is what the way shown tells you.
- **No saved checks**: nothing says whether it still does what it should.

What is said of another function is of its checks, its rules and its pieces as they are now. If any of them is changed while the
comparison shows, here or on another device, its answer goes at once, and it is tried again.

The line above them counts the three: *This change reaches 3 other functions: 1 checked, 1 whose checks don't cover it, 1
with no saved checks.* If part of the home couldn't be read, that is said too: a function that wasn't found isn't a function
that isn't reached.

## When nothing shows

**Exactly the same** is said only when everything is: every state your automations changed and what it came with, everything they asked of
Home Assistant (which action, of whom, with what), every event and message, and when each run began and was over. What Compare shows of a run
is shorter than that, so that it can be read: a color told one way, how long a light was on. It doesn't decide by what it shows.

Where the two versions differ only in what doesn't show, the answer says so: *Nothing the sandbox shows in the home. It isn't exactly the same,
though*, and lists each thing, as saved and with your change:

- **Asked for differently.** *Dawn light asks for light.turn_on differently. As saved: Bed Light · transition: 2. With your change: Bed Light ·
  transition: 30.* Where the sandbox can't know what that comes to (how a lamp fades is the lamp's to say), it says
  which values it doesn't know, and that it can't show what this changes. Where it can, it says that what comes of it is the same: 50 percent
  and 128 of 255 are the same brightness, asked for in two ways.
- **A run that goes differently**: it is over later, or ends another way, with nothing else done. While it runs the automation is busy,
  which the next start meets.
- **Something only the log has**, such as an automation turned off.

Two runs in which something went by a value the sandbox doesn't know aren't called the same either, even with nothing to tell them apart:
the answer is that it can't tell.

When two actions run at the same time, their order can matter. Suppose a light is on. Turning it off and then
turning Away on keeps them apart. Reverse the two actions and they overlap for an instant. Compare shows the order
in each version even if both end in exactly the same state. With an overlap limit of zero, the rule points to the
step where both first became on.

## Whose change it was

A change your automation made is left out, since each version makes its own. A change you made, or another automation, happens to both. So for
each recorded change of something your automations set, Compare asks Home Assistant whose it was. Home Assistant keeps that with its history: the run
of an automation or a script, or a person who did it in Home Assistant.

- **Recorded as your automations' doing**: left out, whatever the device made of it (a lamp told 128 that says 127, a cover halfway), as long as
  that run comes about in the replay too: a start at that moment, or one that is early by just as much as what set it off (your automation
  flips a switch, the record has the switch four seconds later, and a second automation starts from it). If no start is that run (the automation
  was another one then, or something started it that the record doesn't name), the change stays, for both, and the answer is **Can't tell**
  where it hangs on it: *did something in these days at a moment when nothing starts it in the replay*.
- **Run by hand, or by a call**: Home Assistant records that start, without a trigger. It is played at its moment, for both versions, and
  without the automation's conditions, as Home Assistant normally runs it. If your change is to those conditions, it says that they may have been asked.
  What the call handed over (`variables` of `automation.trigger`, and whether it asked for the conditions) is played with it, where your recorder still has the call. Where it
  hasn't, and the automation uses a name the call may have given a value, Compare says it can't tell. Two direct calls stay separate even at the same time. When the recorder shows that the call was made by another automation of
  this function, each version makes its own call, so an edit can take the call out. A call a script made that somebody started is
  played as it happened. Where the call went through a script that isn't part of this function, Home Assistant doesn't record which
  of the two made it, and where the recorder couldn't be read nothing says what started the run: Compare says it can't tell.
- **What was so before the days compared** is as old in the replay as it was at home: a door open since an hour before has been open for ten minutes ten seconds in.
  An automation that was waiting by then goes on waiting, for as long as each version would have it: both are taken to have been in place all along. Where your recorder has nothing from before, that isn't known, and what goes by it is **Can't tell**.
- **What your edited version was in the middle of** is worked out for it, and not taken from the saved one. Three minutes after a door opened, one with a delay of a minute is over; with five it is still waiting, and does its part two minutes later. Compare lets Home Assistant play both from before that moment, on what
  your recorder has. Three things to know of it: how the rest of your home is stays as it was (what the edit would have done differently counts for as long as a run of it could still be going, not from further back); an event or a message your saved version made nothing of isn't recorded anywhere, so where the
  edited one might have, the answer is **Can't tell**; and so it is where the saved one doesn't come to what your home says it did.
- **Which version your home had then** is known from Home Assistant back to its last restart, and before that from the board's list of changes. Where neither goes back so far, that matters only for an automation with a delay or a wait that was started
  shortly before: it may have been in the middle of a run, and Compare says that it isn't known. One that does its part at once is in the middle of nothing, whichever version it was.
- **Recorded as yours, or another automation's**: it stays, for both, even where it is just what your automation had set.
- **Nobody recorded whose it was**: a wall switch, a remote that isn't Home Assistant's, or a device that answers more than 5 seconds after it was
  told. Then it goes by what the change looks like: it is just what your automation had set, or a step on its way there. That is a guess, and is
  called one: a rule that hangs on it comes to **Can't tell**.

How many there were of each is said under what happens differently. Home Assistant counts what a device says within 5 seconds of being told as
the doing of whoever told it. A wall switch pressed in those seconds is recorded as your automation's, and Compare can't know better.

## When it can't tell

**It would have been exactly the same** is said only when something was recorded to try your change on, with how much. It says so instead of guessing, and it names what is missing:

- The check doesn't have something your automations read. Record the check again to have it in it.
- Home Assistant has no history of something, or only from a certain time on. Before that, it isn't known.
- A run wasn't over when its check ended, so how it ends isn't known. Let the check run on for longer.
- Your automations do something the sandbox can't follow (see [what the sandbox can't do](sandbox.md#what-it-is-and-what-it-isnt)).

**What isn't known counts only where it could matter.** If a door sensor was offline for an hour, a rule about the lamp it switches can't be told for that time.
A rule about the heating, which nothing of that door reaches, has its answer all the same. The board follows what reads what through your automations,
scripts, groups and helpers to tell the two apart, and where it can't read that, it takes it to reach everything. What wasn't known is listed either way.

## What it doesn't do

- It replays what was recorded. Button presses, tags and other events are part of that, unless your recorder settings leave them
  out: Home Assistant keeps them, though its own history doesn't show them. A button read over
  MQTT, a webhook and a sentence said to Assist never become an event, so the integration keeps a record of those itself, with
  what each one said ([how](sandbox.md#what-the-integration-listens-for)). It begins when you install this version. For the days
  before that there is only when the automation started: that start is played, and where your change could turn on what a message
  carried, or on the times its conditions stopped it, it says it can't tell.
- **A webhook opened to more kinds of call.** Home Assistant turns away a call your automation doesn't take (GET, where it takes only
  POST; one from outside your home) before anybody hears of it. If your change takes it, Compare says that earlier calls of that
  kind weren't recorded.
- On history, how other automations would have answered a different result isn't worked out: what they did is played as it was.
- How the rest of your home would be by now, had it had your change all along, isn't worked out: Compare begins with things as they were. What your change would have been in the middle of just then is
  ([how](#whose-change-it-was)).
- It plays 10,000 recorded changes at most, what the integration heard among them. With more than that the answer is of the part
  before, and says up to when, with a shorter time to pick that it can play whole. There is a limit to how much one scenario can carry, too: about 4 MB. An entity with very long attributes that changes
  often can come to that before the 10,000. It then says that it is too much, and compares nothing: pick a shorter time.
