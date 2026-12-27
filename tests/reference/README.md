# The reference home

A whole invented household, written by a program, on a Home Assistant of its own: the last stress test before a
release, and the weekly measure of how long the board takes. Every name in it is made here (`Ref …`, `ref_…`); nothing
of anyone's real home goes in.

```sh
sh tests/run.sh --ref --only 'selftest|e2e-reference'   # make it, start it, open and try everything, stop it (about 5 minutes)
node tests/reference.test.js                           # the generator alone: its size, what it covers, the trend table
```

## What is in it

`home.js` (`refHome({ rooms, bench })`) makes one Home Assistant package and the list of its functions. With the twelve
rooms it has by default: **17 functions, 269 automations, 6 scripts, 2 scenes, 124 helpers, 71 devices.**

- **Fifteen functions shaped like a real home's**: shared settings, notifications (one script every function calls),
  presence, a chicken coop, the garage, irrigation, climate, security, energy, water safety, appliances, routines,
  lighting (a group of pieces per room; every third room by Home Assistant's own motion-light blueprint), maintenance,
  a hot-water loop. They read and call one another, so the Map has links to draw and Compare has other functions to
  reach.
- **The trigger bench**: one automation for each trigger Home Assistant gives a kind of entity (161 of them: "a door
  opened", "the battery got low", "the vacuum docked"), so a trigger the sandbox can't follow shows as soon as Home
  Assistant adds one.
- **Faults**, planted to be found: two automations that undo each other, a state that never comes, an entity that was
  removed, a light that never was, a script that isn't there. Every other function has to come out clean.

Between them: every kind of trigger, condition and action an automation can be written with, every run mode, every
kind of helper, and what Home Assistant works out from others (thresholds, trends, means, meters). `tests/reference.test.js`
holds the list. **Left out, by name:** device triggers (their ids exist only once a device does) and `geo_location` (it
needs a feed from outside). Neither can be written in a file.

## What is run on it

`tests/e2e/reference.test.js` (suite `reference`), on the instance in `ha-ref/config`:

- every piece is in Home Assistant, and no automation of it is unavailable;
- every function is opened, cold and again: how long, how many calls, how many boxes, and no error in the page;
- the planted faults are found, and no clean function has an error;
- the scan, Home health and the Map over the whole home, with their links and the conflict;
- the sandbox and Explore on every function; nothing on the bench is "not followed";
- Home Assistant's own log has no refusal the board caused.

What each took is written to `tests/.results/reference.json`. A figure past its budget (about ten times what it takes on
a laptop) fails. The weekly job keeps the file for 90 days and prints, in its summary, what took half as long again as
the week before (`trend.js`). That table only says: no figure is a gate until a few weeks show how much they move by
themselves.

## Changing it

- **A bigger home**: `FB_REF_ROOMS=16 sh tests/run.sh --ref …` (the lighting function grows with it).
- **A new function or piece**: in `home.js`. Keep it made the same every time (no dates, no random numbers), give every
  entity a `ref_` id, and plant a fault only in Faults.
- **Home Assistant added an entity trigger**: `scripts/gen_sandbox_triggers.py` adds it to the sandbox's list; then, with
  the reference home running, `node tests/reference/gen_bench.js` asks Home Assistant what each one takes and writes
  `bench.json` again (`--check` only compares).
- Much of the package is set up by YAML keys Home Assistant reads only as it starts, which is why this home has an
  instance of its own rather than being loaded into the test one.

## What it has found

- 0.39.0b4: a check on an arrow that goes by what only a run has (`repeat.index`, `trigger.…`) was asked of Home
  Assistant every few seconds, and Home Assistant wrote an error in its log each time.
