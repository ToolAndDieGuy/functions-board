# Changelog

## Unreleased

### Added

- **Compare, a replay of history and the other waits show that they are working**: something turns, and the seconds count up, with what is being done.

### Changed

- **Deploy is one button, on the line over the board**, and nowhere else. Edit has **Save**, the function's own Edit too, and Compare has Save, or only the way back
  when you opened it from that line. ([Deploy](docs/edit.md#deploy))
- **Something that isn't known counts only where it could matter.** One reading that Home Assistant doesn't have made every rule and check of the function **Can't tell**. Now
  the ones it can't reach have their answer. ([When it can't tell](docs/compare.md#when-it-cant-tell))

### Fixed

- **Compare on recorded history took minutes** in a home where something is always being recorded: every question about the past waited for Home Assistant to write down the present.
- **Compare couldn't tell what came of a counter counted down, or of a device's select told something.** Who a counter's data is from isn't recorded, and was taken for something nobody knows of it. A device's
  select lost what it can be set to with its first recorded change, so stepping through its options failed in both versions, and Compare called them the same.
- **A replay in the sandbox that got no answer said how much it had replayed, and listed differences.** It says now that there was no answer, and holds nothing against what happened.
- **On Home Assistant 2027.1, Compare and the sandbox tried an edited template helper wrongly** when it has optional settings such as an availability template. 2027.1 keeps those in another way.
- **Explore called a piece stuck too soon** where Home Assistant answers slowly. It says now that it hasn't looked enough yet, and **Look further** goes on.

## 0.39.3b1 (2027-01-01)

### Changed

- **Compare and the sandbox play 10,000 recorded changes**, where it was 2,000. With a sensor that reports every half minute, that wasn't a day.

### Fixed

- **Compare couldn't tell what came of a change whenever a select was told something** in the days it looked at. Home Assistant never records what a select can be set to, and Compare took
  that for something unknown of the select. It also said that nothing of it was recorded, which wasn't so.

## 0.39.2 (2027-01-01)

### Added

- **Deploy.** What you change in Edit or Template Studio isn't live until you press **Deploy**, which makes all of a function's changes live
  together, as one Undo. Until then they are kept with the function, whether you leave the screen, close the page or go on on your phone. A line over
  the board says how many there are, with **Discard**, **See what changes** and **Deploy**, and each part that has some says **Not deployed**. Turning something on or
  off, deleting a whole function, labels, Make this a setting, Replace and new helpers still happen at once.
  ([Deploy](docs/edit.md#deploy))
- **Compare has every change of the function that isn't deployed**, not only what is open in Edit.
- **Compare works for template helpers**, and the other helpers made of settings pages. Change a template so that a time comes an hour later,
  and it says that the light that goes by it comes on an hour later. Home Assistant's own core makes the helper both ways in the sandbox.
  ([Compare](docs/compare.md))
- **The sandbox runs with your changes that aren't deployed**, and says so, with **Run without them** beside it.

### Changed

- **Deploy is only for a function's changes together.** Edit on one automation, script or helper has **Save**, and so has the Compare opened from it. It keeps your
  change with the function's others and goes back to the board, where the line over it has **Deploy**. Its count and Review are of that part alone; the function's own Edit
  has all of them, with **Deploy**. ([Deploy](docs/edit.md#deploy))
- **Deleting a part of a function waits for Deploy** too. Until then it says **To be deleted**, Compare and the sandbox run without it, and **Keep it** takes
  it back. Deleting a whole function still happens once you confirm it. ([Deleting a part](docs/edit.md#deleting-a-part))
- **Deploy asks first when it is known to break something**: a saved check that passes now and wouldn't any more, by name, or a delete that Undo can't bring back.
  **See what changes** or **Deploy anyway**. Otherwise one press deploys, as before.
- **Template Studio has Save and See what changes**, side by side. Save keeps the change with the function's others, and you no longer go through Compare to get there.
  ([Template Studio](docs/template-studio.md))
- **Compare says how long something is on at a time.** Over several days it added up every time a light was on and told that as one. Now it has the longest it is on at a
  time, and a total is called that.
- **What changed in a long template is shown**, not its first line twice.
- **A button's press over MQTT is said in words.** Explore, saved checks and the sandbox said `MQTT zigbee2mqtt/…: {"action":"down_double"}`; now it is
  the switch's name and the press, as in **Porch switch: double tap · down**. The message itself is in the timeline's small print, in a check's steps, and when you
  point at it. A message that isn't clearly a press is shown as it was sent.
- **Edit's changes go live with Deploy**, not with Save. Versions still save what runs, and **Save over** is there as before.
- Two devices have the same changes: the one that was first stays, and the other board shows it and says so.
- **Sort into functions keeps you there.** A group merged into a function, or imported, could open that function and take you away
  from the rest you were sorting. Now the message has **Go there** instead. Only your very first import still opens what it made.

### Fixed

- **Compare hung on "Trying it on both versions…"** on a function with much going on, such as one with a CO2 sensor or a thermostat in it. It asked Home Assistant about each
  recorded change by itself, thousands of them for one day. Now they are asked about together, and a day takes seconds. The same goes for replaying recorded history in the sandbox, going
  back a step there, and doing a session again.
- **Compare couldn't tell what came of a change after Home Assistant was restarted**, and said of automations nobody had touched that they were "another version at home before this". Which version there was before a restart
  may not be known, and that was taken for another one that might still be running. Now it counts only for an automation with a delay or a wait that had been started shortly before, and it is said as what it is. One made from a blueprint is known across a restart too.
- **An edited automation that listens for an event or a message could get an answer it shouldn't have**: where it isn't known which version the home had, what that one made nothing of isn't recorded anywhere, so Compare says it can't tell.
- An automation that waits for something to stay as it is for a while, whatever that is, could start twice in the sandbox where its attributes had changed shortly before.
- The reasons for **Can't tell** have an automation's name in quotes.
- **Compare couldn't tell what came of a template that goes by the sun** (an hour more before sunset, say). In the sandbox the sun now says all that Home Assistant's own says at that time and place.

## 0.39.1 (2026-12-31)

### Changed

- **An MQTT topic's box has its device's name**: a switch that an automation hears over MQTT is on the board by the switch's
  name instead of as `zigbee2mqtt/…`. Point at it for the topic. A topic that no device has, or that several share, is called by itself as before.
- Checks are run once more after this update: what a press of an MQTT button sends can be another message than before (below).

### Fixed

- **Explore finds the way to start an automation that reads a button out of an MQTT message**, as Zigbee2MQTT's switches and
  remotes send it (`{{ value_json.action | default('') }}`). It passed over every MQTT trigger with both a payload and a value template, and
  said no way was found. The message the sandbox suggests for one, and what pressing a device's MQTT button sends, are now worked out in the same place.
- **How a conflict can happen is told in the fewest steps on a slow machine too.** Cutting it down stopped after a few seconds, and could leave in a wait it didn't need.

## 0.39.0 (2026-12-31)

**The sandbox is now Home Assistant itself.** Until now it was written for the board by hand, some 4,000 lines that did what Home Assistant does, and most of what
outside reviews found in the last six rounds was a place where it did a little less, and answered all the same. That copy is gone. A scenario is now
played by the Home Assistant you have installed, started a second time beside your own, sealed off, with stand-ins for your devices and a clock of its own. Triggers,
conditions, templates, waits, modes, scripts, helpers, scenes and actions do there what they do at home, because it is the same code.
And what came of a run is now said in one place, which every screen asks: Checks, Compare, Explore, Keep, Try variations and Versions can't answer one question two ways any more.

The answers that were stronger than what they rested on:

- **Compare on recorded history now has every start made by a call**, for automations with a time or state trigger too. It asked
  the recorder only about automations whose trigger it can't see, so pressing Run on any other was missing from both versions, and
  an edit to it came out as "exactly the same". Two calls a moment apart stay two. A call made by another automation of the function
  is made again by each version, so an edit can take it out; one a script made that somebody started is played as it happened. Where
  Home Assistant doesn't record who made a call, Compare says it can't tell.
- **Compare shows when two things happen in another order at the same moment**, and no longer says "the same things happen"
  under a rule it has just shown broken. A rule about two things being on together points to the step where that began. What
  the scenario itself sets has its place in that order too: a message moved before a wait goes out before what the wait is for.
- **Explore no longer offers what it couldn't know.** A scenario in which something was decided by a value the sandbox doesn't
  have (what an integration's own action came to, say) is listed as "Couldn’t tell what comes of this", with the reason and Show, and
  doesn't count towards a suggested rule. A saved check already said "couldn't tell" there; Explore, its suggestions and a
  recorded check now ask the same question in the same place. A rule it couldn't look at is said to be one, by name and with why, and isn't
  counted with those that held.
- **Keep checks before it saves.** What you keep from Explore is run as the saved checks it will become; if one can't be
  confirmed, nothing is saved and it says which. One kept to show a broken rule has to break it again.
- **The Checks panel follows the integration.** A "Passes" that the integration no longer keeps left the open panel only when
  it was opened again.
- **Whose doing a recorded change was** is found however long before the period that run began, for a script or an automation, called directly or through
  others. A run that began hours before was a stranger's, so its call was played as if by hand. Where the recorder has already let go of the start, Compare says that
  it can't tell.
- **What broke a rule is the thing that did**, never something that happened in the same second. A message at the same moment as the break was named as its cause.
- **What came of a kept check is told by one word everywhere.** A saved result that couldn't be told was a failure on one screen and "couldn't tell" on another.

And a scenario now starts from all of what it says it starts from, or says what it doesn't have:

- **Since when something has been so is part of a scenario.** *The door has been open for ten minutes*, asked of a saved check, of Compare or of a stretch of history, went by when the check
  was made or when the stretch began. A check now keeps for how long each thing had been so, and history asks your recorder. Where nobody knows, the answer is **can't tell**.
- **What a call handed over is played with it.** An automation started by `automation.trigger` with variables was replayed as one started without any, so an edit that goes by them was compared
  on a run that never happened.
- **A long attribute isn't dropped without a word.** A check left out any over 400 characters, so an automation that goes by a weather forecast passed or failed on a forecast that wasn't there.
  What the run went by is kept, and what is too long to keep is named, and isn't known.
- **What isn't known can't be read unnoticed**, whichever way a template reads it: `.items()`, a loop, a comparison, as text or as JSON.
- **What was already under way goes on**: a door open for three minutes as you open the sandbox starts what waits for five two minutes later, an automation in the middle of its delay finishes it, and
  a helper with a delay goes on waiting. What led up to that (when a number came above its limit, how long the wait was set to then, whether the automation was on by then) is read from your recorder and
  played by Home Assistant first. Until now a check could pass over a wait that nobody could know of, with only a note beside it: where your recorder doesn't have it, or left it out because a sensor had
  more attributes than it keeps, the answer is now **can't tell**.
- **Compare works out what your edit would have been in the middle of**, instead of giving it what the saved automation was. Three minutes after a door opened, a delay of a minute is over and one of five is still running, so an edit from one to the other came out as "exactly the
  same". Home Assistant now plays both versions from before that moment. How the rest of your home was stays as it was, and where an event left nothing behind to go by, the answer is **can't tell** ([Whose change it was](docs/compare.md#whose-change-it-was)).
  A saved check keeps which version of an automation it was made with, for the same reason.
- **What happens first when two things happen at once** is as in Home Assistant: a helper hears of a door before the automation that asks for it, and of two waits that are over in the same moment, the one that began first ends first. Where it can be either at home too, the Timeline says so.
- **When a sensor was last heard of, and whether a person did it**, are part of a scenario too. An automation that asks either was answered with what the sandbox made up. A check keeps that it was a person, never who.
- **Waits are on time to the second**, however many a run has one after another: the last of several came out a moment after the second it should be over at.
- **Whatever you keep as a check is played once more first**, as it will be kept: from the sandbox, Try variations and a conflict too, where only Explore did.

A check from an earlier version of the board that goes by one of these says that it can't tell, and what to do: **Record it again** takes since when from your home as it is now.

Saved checks run once more after this update.

### Added

- **A demo in the browser**: the board on an invented home of 16 functions, 106 automations and 63 devices, with nothing to install:
  <https://toolanddieguy.github.io/functions-board/>. It is Home Assistant's own core and the integration itself, running in
  your browser, so everything works there as it does at home: the sandbox, Edit, Versions, Home Assistant's own editors. Nothing is kept, and
  nothing leaves the page.
- **What isn't known in the sandbox is told apart from what is.** An action of an integration's own, a scene it can't read, a thermostat only told to
  turn on: what comes of those isn't known, the Timeline says so, and a check that something in it goes by says **can't tell**, with what it
  was. Such a check could pass. It is known again as soon as it is set.
- **The sandbox does everything Home Assistant does with an automation or a script**, with no list of what is supported: every trigger and condition of its own, template and
  device ones included, every step, and helpers, groups, scenes and MQTT entities. `closest()` and `distance()` read the sandbox's own places, where they read your real home.
- **Helpers that follow something do in the sandbox as they do at home, whatever their kind**: schedules, times of the day, groups of covers, locks, fans and media players, a
  switch shown as something else, generic thermostats, template switches, covers and lights, and people, who are where their phones are. Until now these stood still there, and
  what went by them was answered for all the same. One worked out from the past (statistics, a utility meter) isn't known once what it follows changes, and the sandbox says so
  ([What it follows](docs/sandbox.md#what-it-follows)).
- **Set one that follows, and what it follows is set**: a group's members, the switch behind a light, a thermostat's heater. A schedule can be turned by hand.
- **An automation Home Assistant wouldn't take isn't taken in the sandbox**, and the board says why.
- **Explore says what limit stood in the way** when it finds no way to start something: which values it tried, on which side of the
  limit, and whether the limit is another entity that is gone, has no number now, or is in a unit that can't be compared.
- **Compare on recorded history says what it left out**, one by one: each change taken for your automations' own, with its time and why.
- **A check whose automation was stopped halfway** says that it had started and, where it shouldn't have run, the first thing it did. It read as
  though nothing had run.
- **Shake it has a button of its own again**, on Explore's first screen and in its result. It had moved into a menu that only showed once
  a search was over. It runs without a search first, and shakes more: also what didn't change in the past week but your automations
  name, such as away, a holiday or summer. What the order of things decided comes first in what it tells.
- **Explore tries what it never tried**: a script nothing in the function calls, a button helper, a number or a choice watched for any
  change, an event (a notification's button, say), an MQTT message, and something becoming unavailable. It called pieces started by
  these stuck, without ever having tried.
- **Explore goes by what a piece's conditions ask for**, and looks for a script through whatever calls it, in place of trying at random.
- **One problem, start to finish**: a [worked example](docs/worked-example.md) in the documentation. A light that blinded somebody,
  through History, Edit, Compare, a saved check and the ways back.
- **Explore starts with what no saved check runs.** Those scenarios come first and say which pieces they are about. The ones that
  run only what your checks run already are under a fold, and aren't ticked when you keep the new ones.
- **Which one should win?**, on two automations that pull one thing two ways. Where the sandbox made it happen, keep that scenario
  as a check with the ending you want: it fails until that one wins, and tells you if it ever stops winning. Each of the two
  commands now has a line of its own, with its time and what set it off.
- **What the record covers, one by one**, under a replay and under a comparison on recorded history: for each thing it went by, since
  when it is recorded, with how many changes, and what isn't recorded at all.
- **An example under a rule you are making**, with the things you picked: "For example, Den light is on and Away is on from 12:00 on:
  one of them has to change by 12:00:05."
- **What a check starts from** is said when you open it. **Record it again** says which states stay as they were first recorded, and
  names the ones that are new, as your home is now.
- **An entity that is gone is one row** in Home health when several places still name it: with all of them, **Replace…** for the whole
  home, **Dismiss**, and the way to each. It was in each of their rows, and the ones in functions weren't there at all. **Replace…**
  is now also under Configuration.
- **Who else goes by a setting** is said beside it in Edit ("also read by Porch light"), before you change it for all of them.
- **After a merge**, the message says how many saved checks run on all of it now, and leads to them.
- **One way back, everywhere.** Go somewhere from Home, Home health, Problems, Checks, History or a comparison, and the panel you arrive at
  has a way back that says where to ("Back to Home health"). It goes to the very line you pressed. From a page, the browser's Back
  does the same. So does the sandbox: opened to replay a check, to look for scenarios, to show a variation or a conflict, it leads
  back there.
- **Both moments of a comparison.** Compare shows the first difference and the moment a rule is broken from, each with **Show**, which
  opens the sandbox right there. Over the sandbox you can go between the two moments and between your change and what is saved.
- **Fit the selection**, beside Fit: the box you picked and what it is joined to, in the room there is. Opening a box's panel does it by
  itself when the panel would cover some of them, and closing it puts the board back as it was.
- **Keep all asks first.** Before Explore's scenarios are kept as checks, each is listed by the name it will have, with what must run and
  what must be so at the end, and a tick to leave one out. **See the results** goes to them.
- **An example on the first screen**: one function, drawn, with the two ways to start right under it.
- **Undo for saved checks.** Saving a check, changing it, bringing one in, deleting one and changing a function's rules are each
  a step of Undo. It takes back that one thing, leaves alone what was saved on another device since, and asks first when the
  very thing it would take back was changed.
- **What a saved check came to is known on every device.** The result is kept with the check: a check run on your phone shows
  as passed on the desktop too, without opening the function there.
- **Look for scenarios on a phone** shows what it found when it is done, and says it is done if you have gone to another tab.
- **Why?, asked of a moment**, says how far back it looked and up to when, and says so when the logbook's last change isn't what
  the run saw.
- **Dismiss, on every row of Home health.** A helper you use by hand, an automation that is meant to be in YAML: say so, and it
  leaves the counts, here and on Home, on every board. It is listed again if what was found becomes another thing: a run that
  fails again, a dashboard that loses one more card's entity. Dismissed rows are at the end of their section, with **Bring
  back**.
- **Record it again**, on a saved check that can't say because your automations now read something it didn't capture: one
  press plays the same steps from your home as it is now and saves them over the check.
- **What Home counts, a card says, and leads to.** **Need a look** also counts a function whose automation's last run failed, a
  saved check that failed or can't tell, and something worth a look. Each says why in a line under its name ("1 of 2 checks
  failed"), and that line opens it: that check, that automation's runs, the function's problems.
- **Merge anything in Sort into functions.** The import groups by wiring, and can't know that a leak alarm, a
  siren and a door reminder are all "safety". Tick any rows and press **Merge**: new groups become one group, groups ticked
  with a function join it, and of two functions or more you choose which one stays. The others' pieces move into it
  with their saved checks, rules, pinned values and dismissals, and they are deleted as functions. The dialog says
  what can't come (saved versions, frames, notes), and what in your home uses the entities of a function that goes
  away. One Undo puts everything back.
- **Pick items: filters by area, device class and integration.** Narrow the list to "every door sensor" or "everything
  in the garage", tick what is left, and add it to a function.
- **An outside or related piece says which function it belongs to.** On its box, in the list and in its panel, with
  **Go there** to open that function with the piece picked.

- **Compare looks past the function you are in.** A change here can be what another function goes by: an automation that
  is part of two functions, a script another function runs, a timer another function starts. Compare now lists every
  function your change reaches, with how, and tries their saved checks too when you ask. A check of another function that
  is newly broken is said right under the answer. A function whose checks don't run what you changed is said to be **not
  covered** rather than called a pass, and one with no saved checks is counted as that.
- **Variations of a saved check.** A check shows what a function does in one scenario. **Try variations** (a check's ⋮
  menu) tries the same scenario with one thing changed each time: something it starts from, a value a step sets, how long
  a wait is, a step left out. It says which of them come out differently by the check's own expectations and the
  function's rules, shortens one that breaks to the steps the break needs, and lets you play it in the sandbox or keep it
  as a check of its own. The check you started from is never changed.
- **Not as usual: it ran far more often than it does.** An automation that ran at least three times as often today as on
  its busiest day of the two weeks before (and at least twenty times more) is listed in Home health and in its
  function's problems, with how often and what its days were like. A flapping sensor or two automations setting each
  other off usually show up here first. Nothing more is recorded for it.
- **One thing behind several.** An automation that isn't as usual and starts from, or asks about, something that is
  unavailable or gone says so. Two or more that go by the same such thing are gathered under it, with since when.
- **Today's saved checks, tried on a saved version.** A version's **Compare** says what differs in its configs; it can now
  also run today's checks on the version and on now (or on another version), and say what has broken or mended between
  the two, before you make it active.
- **Rules and saved checks can speak of an attribute.** A rule could only be about a thing's state, so an automation that
  sets a thermostat's fan mode (and leaves it at "heat") had no rule that could be made of it, and a check of it only
  expected that the automation ran. Beside each thing in a rule there is now **state** or one of its attributes, with the
  values the entity says it can take. A check can expect an attribute at its end (**ends with its**). Explore suggests
  such rules ("When Stove becomes on, Thermostat fan mode must be on within 10 s"), and a scenario kept as a check, or a
  run saved as one, expects the attribute the automation set.
- **Explore from a saved check.** A check's ⋮ menu has **Explore from here**: its steps are played in the sandbox, and Explore
  starts from where they leave the home.
- **Edit a suggested rule before adding it.** Each rule Explore offers has **Edit** beside **Add**: the rules' editor opens on
  it, and what you save is the function's rule.
- **Scenarios say what they are and what they are for.** Above Explore's scenarios: what a scenario is, what **Show** does and
  what **Keep as a check** gets you. Each scenario is in lines of its own: what it runs, what it leaves, and what only it runs.
- **Which condition stops an automation, and how often.** Home Assistant keeps only an automation's last five traces, so the
  integration now looks at them each minute and keeps its own record of every stop by a condition: when, and which condition
  said no. In Edit, each condition under **Only if** says how often it stopped the automation in the past week. The count of
  stops on Home, in Home health and on a function's **Runs today** sensor is now nearly always complete instead of a lower bound.

- **Compare a change before you save it.** As soon as you change something in Edit, a line above **Save** says what came of
  trying it on the function's saved checks, and **See what changes** opens all of it: your unsaved change and what is saved
  on the same days, and says what would come of it: what is newly broken, already broken, fixed, or still passes, and what
  can't be told and why. It shows the first thing that would happen differently, when, and which automation does it; for how
  long things are on, before and after; and each thing's day as bars, side by side. The days are the function's saved checks,
  or what Home Assistant recorded since yesterday or in the last 3 or 7 days. Change the value again right there and the
  answer follows. Nothing is written. See [Compare a change before you save it](docs/compare.md).
- **Rules.** A function can have rules that must always hold: two things never together (*Den light must not be on while
  Vacation is on, for longer than 5 seconds*), something not on for too long, something done in time after something else, or
  something left alone while an override is on. A rule needs no saved check: add one on the function's **Checks** tab, from
  Compare or from Explore. It is held on every saved check, on recorded history when you try a change, and in Explore. A check
  can also say how many times something should happen in its own scenario. See [Rules](docs/rules.md).
- **Explore finds how each piece runs.** The sandbox's Explore used to do one thing at a time and call anything it hadn't
  started "worth a look", which on a working function was mostly wrong. It now looks for a way to run each automation and
  script: several things in a row, with the waits your automations use, from one state to another, on another day of the week.
  It shows the fewest steps for each, and says "no way found" only after looking, with how many scenarios it tried. It looks
  for a way to break each rule and to pull one thing two ways in the same scenarios.
- **Keep what Explore finds.** Each scenario can be kept as a saved check, or all of them at once: a function with no checks
  gets a set that every later change is tried on. It also offers rules the function seems to keep, to add one by one or all
  at once. The Checks tab offers this when it is empty.
- **How often each function runs.** The integration keeps a row a day for each automation: how often it ran, how many runs
  failed, how long they took, and how often a condition stopped it. Each function's card on Home shows the past two weeks as
  small bars, and Home health's Runs says it for the whole home. Each function also has two new sensors, **Runs today** and
  **Failed runs today**, which Home Assistant keeps long-term statistics for: chart them, or let an automation of yours watch
  for a failed run.
- **What the past week shows, under a step in Edit.** A trigger or condition on one entity now says what that entity's history
  shows for it as written: how often it happened, how often it lasted the wait, between what a number was, how much of the
  time a condition was true. It changes as you type a new wait or threshold, before you save.
- **A setting several functions go by, on the map.** A helper you set yourself that two or more functions read is drawn on
  the map as a node of its own, with an arrow to each function that goes by it. Pick it and change its value right there:
  one change for all of them, as one undo step.
- **Shake it.** Explore can take everything a function reads that changed in the past week and play the states each was in, in
  every combination (or, when there are too many, every pair and more at random), in more than one order and with different
  waits. It says how they ended, what the order decided, and what made no difference.
- **Button presses and tags are in history now.** Compare on recent days and the sandbox's **Replay** used to know only states, so
  an automation started by a button press, a tag or a notification's answer stayed still. Home Assistant does keep those events;
  the integration now reads them. Buttons over MQTT, webhooks and
  spoken sentences aren't kept anywhere, so the integration now keeps its own record of them, from when you install this version,
  for 8 days and only in your Home Assistant. An option of the integration turns that off. What can't be known is said.
- **One list for what is not as usual.** Quiet automations are no longer a list of their own: an automation that hasn't run in
  a long time is listed with the ones a condition keeps stopping and the ones that slowed down, counted once in the header,
  and set aside one way (**That's intended**). What you dismissed before still counts.
- **Put back more from History.** A helper's settings can be put back as they were before an edit, and a piece that a change
  deleted can be made again as it was, in its function.
- **Map: a shared mode is one node.** Something several functions set and several go by is drawn once. The picture can be
  dragged, zoomed and fitted, and on a big home a function picked shows only what it touches.
- **Trouble seen early.** Home health and each function's problems now point out automations that aren't as usual for them: one a
  condition has stopped every time for a week, one that used to run daily and has gone quiet, one whose last run took far longer
  than its own runs do, and one that has failed ever since you changed it. The integration works it out itself, so each function
  has a **Not as usual** entity an automation of yours can go by, and the count is on the function's row, its header and its
  Problems tab. See [Runs](docs/home-health.md#runs).
- **Find or do anything.** Press **/** anywhere on the board, or the field in the left column: functions, automations, scripts, helpers,
  devices, pages, and what you can do with the open function (History, Sandbox, run its checks, Pause and more), as you type. It
  replaces the column's search. See [Finding anything](docs/board.md#finding-anything).
- **Size the panel, or give it the whole width.** Drag the edge of the panel beside the board; click the edge for the whole width and
  back. Each kind of panel keeps its width. See [Its size](docs/board.md#its-size).
- **Compact rows**, for more on the screen at once: Layout → Show.
- **One history: edits, checks and what followed.** History now has what was changed about the function between the runs before
  and after it: every edit, wherever it was made, versions, Pause and Resume, and what the saved checks said. Pick an edit to see
  what it changed, how the runs and checks went after it, and to put that one automation or script back as it was. Kept for 90
  days on your Home Assistant, or as long as you say. A run that took far longer than usual says so. See
  [Edits](docs/debugging.md#edits).
- **Map: how your functions depend on each other.** A new page draws each function and an arrow wherever something one does is
  something another goes by, with the same arrows as a function's board. Pick an arrow to see exactly what makes it, or an entity to see every function that would feel a
  change to it, near and far. See [Map](docs/map.md).
- **Look into a conflict.** Two automations that start from the same thing and pull one device two ways may never do it
  together. **Look into it**, in Problems and Home health, says whether the sandbox can make it happen and whether your home's
  logbook has it happening, and what it takes. When it's on purpose, **That's intended** takes it off the list on every
  board, until what either automation does there changes. See [Conflicts](docs/home-health.md#conflicts).

### Changed

- **The README is a tour now**: from Home, to a function on its board, to what each of the other tools is good for. It
  says in plain words what the MIT license means, and credits Home Assistant, whose engine the sandbox runs on.
- **Explore starts with nothing under way.** It looks at what a function can do, so each scenario starts from the values your home has now, as if Home
  Assistant had just started: nothing in the middle of a run, no timer running. What was running is named above the results. The sandbox itself still
  starts from exactly how things are.
- **The sandbox knows where a running script or automation is.** It reads that from the trace Home Assistant keeps of each run: what a script was handed
  as it was started, which step it had got to, and when. Before, a script started with a variable that it goes by made all that followed *can't tell*.
- **Explore comes to the end of a big function**, also from a phone: it looks for a way to several pieces side by side, where it took them one after another and could run out of time.
- **Compare on recorded history asks Home Assistant whose each change was**, where it went by what the change looked like. Your own change stays, for both versions, even
  where it is just what your automation had set, and a lamp that makes 127 of 128 did as it was told. What nobody recorded an origin for (a wall switch) is still
  taken by its looks, and counted apart ([Whose change it was](docs/compare.md#whose-change-it-was)).
- **Compare says "exactly the same" only when everything is.** It went by what it shows of a run: the states that changed, the first one a message is for, a
  color told one way. So a light asked for by another profile, a color that differs only in its white channel, and a message to two other people were each
  "exactly the same". It now goes by all of both runs: everything done, everything asked of Home Assistant, of whom and with what, and when each run was over.
  Where only that differs it says **Nothing the sandbox shows in the home. It isn't exactly the same, though**, and lists what, with what the sandbox can't know
  of it ([When nothing shows](docs/compare.md#when-nothing-shows)).
- **Compare on recorded history gives a recorded run to a start in the replay only when it is that start**: at the same moment, or early by just as much as
  what set it off. It took the nearest start up to a minute before, so an automation run by hand a while after its own trigger had its doing left out of both
  versions. A start by hand that Home Assistant recorded is now played, without its conditions, as in Home Assistant; what a run did that no start accounts for
  stays as recorded, and the answer says that it can't tell what your change would have done then.
- **An action is refused as Home Assistant refuses it**, and the run stops there: a value it doesn't take, one that is missing, a mode the thing hasn't got, a
  fan with no speeds told one, a call with nothing to do it to. The sandbox went on as if it had worked.
- **The sandbox takes memory of its own while it is used**, about 200 MB, given back a quarter of an hour after. It starts when you open it or a saved check runs, which takes a few seconds the
  first time.
- **The sandbox's process is sealed by Python itself**: every network connection, program and written file is refused in it, whoever asks. It also ends for good with the integration: one that was
  being started as you reloaded the integration could stay behind.
- **What is unavailable is passed over**, as in Home Assistant. The sandbox turned it on.
- **`homeassistant.turn_on` does nothing to a cover, a valve or a lock**, as in Home Assistant, which has no such action for them. The sandbox opened or locked
  them. A group is its members.
- **A cover stopped on its way** is open, part of the way, and where isn't known. One stopped as it closed read as closed.
- **Compare on recorded history says how much later** a light, or anything else, was seen as your automations had set it, both under the rule and in
  the list of what was left out.
- **A failed check on an automation that ran more than once tells each run**, also of runs that ended the same way: "first it did light.turn_on, 2
  times; another time ... first it did light.turn_off". Only the first of them was told.
- **Explore and Shake it say for how long, and when**, not only how a scenario ends: "Porch lamp is on for 17 h 28 min instead of 1 h, from
  1:32 PM instead of 6:00 AM the next day". It said "Goes as a day with nothing done does" of a lamp that was on all day, since both ended
  off. Running at another time, more often, or with another message is said too.
- **Where scenarios that end alike take different times, Shake it says how far apart**, with **Show the longest** or **Show the shortest**
  beside **Show**.
- **What made no difference** in a shake now means just that: the same runs, at the same times, for as long. It only went by how it ended.
- **Explore's scenarios say what is different about them.** What the function does on any day is told once, as a day: when each piece runs
  and what it changes. Each scenario then says only what goes differently, in sentences, and all that happens is under a fold.
- **Shake it says what decided it.** Two endings of the same things each say only what is their own, and when each was set where that is the
  difference ("before Count filter down runs", "after Count filter down has run"). Both used to read the same.
- **Explore ends in its time, whatever your home is like.** On a function with many templates, on a phone, one scenario could take five
  seconds, and the first round had no end. Templates are now asked for together and each question once, and scenarios are played
  side by side: hundreds in the time a dozen took. It says each second how far it is and which pieces it has a way for. Saved checks,
  Compare and variations are quicker for it too.
- **"No way found" is said only of what was looked for.** A piece there was no time for, or that nothing here can start, is said to be that.
- **"Doesn't run", in a saved check, means that no run began.** It meant that none reached its end, so an automation that turned a pump on
  and then hit a stop step passed as "doesn't run". The count of a rule and all three outcomes of a check go by one account of a run
  now. "Is stopped by its conditions" is "is stopped before the end", which it always covered.
- **A check that can't be confirmed says so.** When Home Assistant runs something else than what a check was just run on, it says *Saved
  settings changed. Checking again.*, and leaves the count of passes at once. If the page can't read what is new, it says *Not
  confirmed*, with what came of it there and **Try again**.
- **Compare says how far** beside *Still passes*: "Study blind has current position 100 instead of 45".
- **Your saved checks run once more** after this update: some answers of the sandbox are different now (below).
- **What changed is said even when every check passes.** Edit's foot and Compare used to say "What happens is different". Now they say
  what: *Still passes. Bed Light has brightness 220 instead of 40.* **See it** leads to where. A start that moved with nothing
  coming of it is said too, and so is how many other functions it reaches where nothing was tried. A check that was broken already
  no longer hides what your change does in the others, and each scenario in the list says what is different in it.
- **Values are part of what an automation does**, everywhere: a brightness, a temperature, a fan mode. Compare tells two of them
  apart, Explore's scenarios list them, and **Save as a check** offers them to expect.
- **How a check came out is of everything its run was given**: the function's automations and rules, and also every script, scene,
  helper and area it went through. If any of them changes, wherever that is done, the check is **to run again** and never counts as
  passed. Because of this, each check has to run once more after this update; the board does it by itself where a function is open.
- **Variations tell two things apart.** **Breaks a rule** is a fault found. **Depends on it** isn't: it is what the check is about (with
  the door never opened, there is no reminder). Only a broken rule is cut down to its fewest steps. One you keep expects what came
  of it there.
- **Shake it says exactly what it tried**: how many sequences across how many inputs, each input with its values, which of those were
  never seen but are named by your automations, and how many of all combinations that is. It now also shakes attributes.
- **What wasn't known can't pass.** A rule that could have been broken while something was unavailable can't be told, and the check
  says what wasn't known, and from when to when. What was seen to go wrong still counts, and is said first.
- **Runs today** and the numbers in Home health no longer count a start that an automation's mode didn't let through.
- **Dismiss** says how far it reaches: in this function or everywhere, and always on every board.
- What **Undo** goes by is [written down](docs/troubleshooting.md#undo-says-changed-since-somewhere-else): how things are now,
  not who touched them in between.
- On a phone, what a dialog says of itself has the dialog's whole width, under its title. It was a narrow column beside the icon and the
  buttons.
- **Home says which and why.** A function that needs a look says so in a line under its name, and the line opens it at that check, that
  automation's runs or its problems. What Home health found is one line, **Across the home**, that says "Nothing found" when nothing was.
  On a phone the list of functions starts in the top half of the screen. A function that hasn't run lately says that in place of
  an empty chart.
- **Checks answers first.** At the top: "1 of 2 failed", and when they ran. One that failed is open, with what was expected, what came
  and **Replay**; one that passes is a line until you press it.
- **Problems leads with what is wrong**: "Garage open timer should end idle; it ended active", then in which check. What fixes it is the
  first button, and Dismiss stands apart. With nothing wrong it says what was looked at.
- **Compare reads from the top**: your change, the answer with when it breaks and what the rule allows, both moments, the bars, then every
  scenario tried. On a phone it has the whole height. What still passes but behaves differently says how: "Bed Light is on for 30 min
  longer".
- **The rules' dialog says whose rules they are** ("Rules for every check of Garage") and what a time comes to exactly ("Exactly 5 s
  is still allowed", "0 s: not even for a moment"). Saved from a comparison, it says there that your change is still a draft, with an
  Undo for the rules.
- **What changed inside a step is said.** A change in an if-then, a choice, a repeat or a group of conditions was "Changed action: a choice
  of 2 options", in Versions, History and Compare. It is now what it was and is, and where: "A choice of 2 options, option 2: Waits 3 min
  instead of 1 min". A step or an option added or taken out is said by what is in it: "Added action: If Door is open: turn on Lamp".
- **One step, the same words everywhere.** Edit said "Turn on Bed Light" where a comparison, History and Replace said "light.turn_on on Bed
  Light". All of them now have the name Home Assistant gives an action and its fields, and a script is run by its own name: "Run Close
  garage".
- **A box's Overview says what its steps hold**: "If Garage Door is open: turn on Bed Light, wait 5 min", "Otherwise: stop", "Wait for: Garage
  Door turns closed (at most 10 min)", where it said "An if-then" and "Wait for a trigger". A group of conditions is what is in it, too:
  "Not (Hvac is off)". What is switched off is counted, not listed as something it does.
- **A replay opens on what came of it**, on a wide screen too, with the controls one tab away. The sandbox's clock is under its name,
  where both are whole at any width.
- **A step opened in Edit comes into view.** Home Assistant's editor for it is tall, and opened below the fold, on a phone all of it.
- **Home health has a tab for each section with something in it**, and one for the rest: "Nothing found in 6 more". A conflict says what
  gets opposite commands and when, then each automation with what it does.
- **Why? puts the answer first**, under the run you asked about, with how long before it was and what it rests on. The other changes are
  listed after it.
- **History**: a clock beside Following live, where a red dot looked like a fault, and **Looking at** says which moment the board shows.
- **The Map says who uses a setting**: "Live setting · 3 functions" over its value, and under it each function with what its automations do
  with it. What is only reached through something else is apart, and said to be what could follow.
- **Versions**: **Running now**, with how many pieces differ from the version it came from. **Make active…** stands apart from the three
  ways to look at a version. What Home Assistant does with nobody there is under a fold of that name.
- **Turn off stands apart** at the end of a box's actions, as it changes your home now. A test's two ways say where they happen: **Try in
  sandbox**, **Run at home**.
- **Edit with nothing pinned** gives you one step of each part to pin when the function has no numbers or times. **Arrange** comes with the
  first pin.
- **Sort into functions says what it will write** beside its button: "11 pieces into 2 functions: each gets its function's label, and its
  category if it has none".
- **Snapshots says what each one holds**, by kind, where it said "60 items".
- **On a phone's list**, what a piece is wired to is one line until you pick the piece.
- **Messages keep clear** of a panel, of Save and of the bar at the bottom.
- **What came of something looks the same everywhere**: a sign with a shape of its own for each outcome, so it can be told without its
  color, what it rests on in one line under it, and its buttons.
- **Nothing says "saved" before it is.** A check, a rule or a merge is there once the integration has answered. If it is
  refused, it says why, in numbers where there is too much ("51 saved checks, and a function can have 50"), and what you wrote
  stays in front of you. One edited somewhere else since you opened it is never written over without asking.
- **Merging functions is done by the integration**, all of it or none: refused half way, everything is as it was. What comes
  along, what can't, what doesn't fit and what stands in the way is said before you confirm, by name. An automation that acts on
  everything with the other function's label is now one of those: it would have been left acting on nothing.
- **Rules no longer take one of a function's 50 places for checks.**
- **An answer is of what it was asked about.** When a check, a rule, an automation or what is in the function changes, on this
  device or another, what was said of it before goes at once: in Compare (also of the other functions a change reaches), on a
  version, for a check's variations, on Home and in Home health. A check added since isn't counted as passed.
- **Home and Home health say what couldn't be read.** A section that missed something says what, its tab has a **?** and not a 0,
  and on a phone it is no longer among the sections with nothing in them.
- **Which condition stopped a run** is read the way Home Assistant decides it, everywhere it is said: in "(A or B) and C" with
  B so, it is C that is named. Where any of several parts would have been enough, all are named.
- **A row dismissed for skipped runs, or for runs that came too fast, comes back once it is clearly worse**: twice as many, and
  at least three more. It stayed away however bad it got.
- **Record it again keeps what the check started from**, and captures only what was missing, a rule's things too. It used to
  start the whole check over from how your home is now.
- **A run its conditions stopped says what it needed first**: "condition 1 needs Vacation mode to be off; it was on". It is no
  longer the dimmest row, and a single step has no step buttons over it.
- **Compare leads with what is different.** The line about rules is one sentence under it, and Edit has one leading way to
  try a change, **See what it would have done**, with the sandbox beside it.
- **Home on a phone opens in Rows**: the name, when it last ran and why it needs a look, and a tap opens the function. Edit, Checks
  and History are behind a row's **⋮**. Cards are one press away, and what you choose is kept.
- **Home no longer points at functions without saved checks.** The tile, the dash and the "No checks yet" are gone; a function
  that has checks shows them. **Check every function** is at the end of Home health until there is a check to run.
- **Home health on a phone** shows the sections with something in them under one another, with a button for each at the top, and puts
  the others behind one line.
- **Home doesn't count an automation in YAML without an `id`.** Home health still lists it: nothing is wrong with it, and only
  a text editor can change it.
- **Versions says what is running now**, and by how many pieces it differs from the version it came from, where it said "Unsaved
  changes", which read as if your edit hadn't been saved. The filled button is now **Save as a new version**, which loses nothing; **Save over…** is beside it. What a version keeps is
  under a fold, and the setting for what Home Assistant does with one appears once there is one.
- **The sandbox's first dialog is short**: what it is, the one thing to keep in mind, and what it can't show you under a fold.
- **Explore says what it is for before how it looks**, with one button to start and one to go on (**Keep looking**, which has
  Shake it and Start over). "No trouble found" and "2 scenarios run every piece" replace two lines that argued with each other,
  and the rules it suggests start with those about states.
- **The Map uses the board's words** (triggers, checks, changes), and on a phone it opens on its List.
- **On a phone, Edit's first value is near the top**: one line of words, then Find and ⋮ in one row.
- **Beside a panel the board is larger**, at half size or more unless you zoomed out further yourself, and the panel starts a
  little narrower.
- **Clearer names**: **Only if** for a box's conditions (as in Edit), **Remove from this function** and **Delete from Home
  Assistant…** in a box's menu, **In and out** for what a function both changes and reads, and **Sort into functions** on
  the welcome screen too.
- **Tools stays folded in the left column** until you open it, also before you have a function.
- **HACS shows how often a version was downloaded.** Each release now has its files as a zip, which HACS installs from,
  and GitHub counts its downloads. The board itself still sends nothing to anyone. Going back to an older version works
  as before.
- **Home's cards have figures.** A card now shows its two weeks as a chart across it, and under that how often its
  automations ran, how many runs failed, how often a condition stopped one, and its saved checks. Until two weeks are
  counted, it says how many days the figures are of. Rows stay one short line each.
- **History never opens empty on a quiet function.** It goes back by itself until it has the latest hundred events, with
  **Show older** for more, and has no "From the last" to pick. They are read from what Home Assistant records anyway, so
  nothing has to be open for them to be kept. The times a condition stopped an
  automation are listed from what the integration counted, further back than Home Assistant's five traces.
- **A phone has a layout of its own.** A function's name, Board | List and Undo are one line, and its pieces start right
  under it; find and the order wait behind a button. What a view explains about itself is one line, with the rest a tap
  away. In the sandbox, **Do** and **See** stay two views with **All controls** on too, and See has what comes next to
  go to.
- **A panel no longer covers the board.** Opened beside it, the function comes into the room that is left, and goes back
  when it closes. Panels are narrower to begin with (drag the edge for your own width), and Fit shows a function whole
  instead of cutting it off at the edge.
- **What there is to do comes first.** In Sort into functions: new groups and what is in no function, before the functions
  with nothing to add. In Home health: the tabs with something in them.
- **A clearer look.** Everything had one weight and one surface, so a heading read like a row and the column, a page
  and a panel ran together. Now the page, what stands beside it and what is chosen are shades apart, mixed from your
  theme's own colors; names and section titles are bolder than what is said of them; icons sit in a square of their
  own color; and each kind of section has a color and a bar at its heading, the same in the list and in Edit: what
  starts it, what decides, what it does.
- **Jump to a section.** The list has a button for each of its headings, with how many pieces it has, and Edit has one
  for each of an automation's sections (When, Only if, Then, Settings).
- **Home starts with counts that filter.** All, Need a look and Paused: press one to see just those
  functions. Under each card, **Edit**, **Checks** and **History** open that function at that place.
- **Home as rows.** **Cards | Rows** shows the functions one to a line, for a home with many of them. It is your own
  choice, kept separately for a wide screen and a phone.
- **A piece added to a function leaves the one it was in.** A piece in two functions is paused, versioned and deleted
  by both, and they get in each other's way. So wherever the board adds a piece to a function (Pick items, Sort into
  functions, a related box's **Add to function**, Find), a piece that is in another function now **moves**. The
  message says where from, with **Keep in both** beside Undo. In Sort into functions, **Keep a piece in the function it
  is in, too** makes the same choice beforehand, and a detected group no longer takes another function's piece unasked:
  that piece is listed unticked, saying whose it is. A piece in two functions is still allowed, and nothing complains
  about one you have.
- **A version that rewrites a piece another function has too says so, whoever made it active.** From the board the
  dialog already warned. When Home Assistant makes the switch (the Version select, an action, an automation), nobody
  is there to warn: now the function's History and its Changes event name the pieces and the other functions
  (`also_changed`, `also_in`), and in the other function the edit says which function's version made it (`by_function`,
  `by_version`), where it used to read like a change made by hand.
- **Sort into functions has two headings**: **Your functions** and **New groups**. "Go with a function you have" and
  "On the board" read as the same thing. A function with all its pieces says **Nothing to add**, **Rescan** is at the
  head of the list, and the merge button on each row is gone: tick and **Merge** does all of it.
- **A deadline that was missed says each time it was met too**, with how long that took: *due from 12:00:06, and it took
  3 s (1 of the 3 times it was due); at 12:00:00 it was so already; from 12:00:08 it took 1 s*.
- **The map is the page, as a function's board is.** It opened on its connections in words with the picture under them. Now
  the picture has the whole page under one bar (a phone opens on the List). What is said of a function, an arrow or a
  shared setting you pick is in the drawer beside it (a sheet under it on a phone), and **List** opens every connection in
  words, what two functions both set, and what the arrows mean.
- **A calmer screen.** The left column keeps Home, Map, Sort into functions and Home health in sight, and **Tools** opens the rest, so
  your functions get the room. With a panel open its own main button is the only filled one. The phone's bar no longer has **Now**:
  close the panel instead. In a function's list, **Layout** offers only what applies to a list.
- **The first open is up to twice as fast.** The page used to reach the browser as 88 files, each fetched in turn. The
  integration now sends them as one. It matters the first time a browser opens the board after an update, and most from
  away from home. After that the browser already has it.
- **The largest files are split up.** The sandbox and its engine, the board's core, Edit, the Template Studio and, on
  Home Assistant's side, versions are now in smaller files by what they do. Nothing works differently.

### Fixed

- **Home health knows the attributes Home Assistant 2027.1 brings**, so none of them is reported as one an entity never has.
- **Compare no longer starts over because another device changed a saved check of some other function.** Where that check was being run here just then, everything
  on the page was read anew, and a finished comparison was worked out once more. It came to the same.
- **Explore found nothing, slowly, while a script of the function was running.** Nobody knew what the script had been handed, so no scenario counted
  and Explore went on to the end of its time. On an invented function like the one this was reported for, it had a way to run none of 9 pieces, and now
  has one for all 9.
- **A simulated day is lighter**: about a fifth of the data for one with an automation that starts every five minutes.
- **On a slow machine Explore's scenarios are as short as on a fast one.** Cutting one down to the steps it needs stopped after a second and a half, though
  there was time left.
- **A script that waits for days counts as run** in Explore: it is past its conditions, though it has done nothing yet.
- **Three answers the sandbox had no ground for**, where the past can't be looked up: a run that waits for a door was taken to have heard nothing
  while nobody knew what the door did, and of two runs that start one script at the same moment one was taken to be first, and a switch that is on since a
  moment was taken to have been off all the time before. All say *can't tell* now.
- **A pre-release's notes are short**: they were its whole CHANGELOG entry, with every pre-release before it in it.

- **Ready for Home Assistant 2027.1.** Its first beta keeps the record of an automation's runs, and reads your automations from their file, another way. On it the board no longer heard
  which MQTT messages, webhooks and sentences had started something, and read a home's automations one at a time, which is slow in a big one. Both are followed, on every version from 2026.11.1.
- **One MQTT entity Home Assistant refuses no longer takes the others with it** in the sandbox: it is named as missing, and the rest hear their messages.
- **What the board couldn't write to its own files is in Home Assistant's log**, whichever write it was.
- **What is still being played in the sandbox can't be kept as a check yet.** Over a slow connection, Save as a check pressed while a scenario from Explore was being shown kept the half of it that was there.
- **One thing that can't be known no longer throws out what happened before it.** Explore on a function with a thermostat said of half of its pieces that nothing was found to
  start them, since what the thermostat measures at the end isn't known. What ran before that did run, and is offered.
- **An attribute that is a time is one in the sandbox**, as it is to your templates at home (`last_triggered`, a schedule's `next_event`), where it was a text. One attribute that can't
  be sent (an integration's own object) isn't known there, and doesn't keep the rest of the home from being played.
- **A light is told what it can do, as Home Assistant tells it**: a brightness beside a white level, a color for a light that has only some of the ways to tell
  one, a step of brightness that isn't a whole number. A color set one way is told in all of them, so a trigger on the hue hears a color set by name.
- **A light that goes off has no brightness and no color**, and comes back with those it had.
- **A board no longer shows "Passes" beside a failure the integration keeps.** A board that never heard of a change (its connection dropped the message) went
  on showing its own run for as long as it was open, while every other board showed the failure found on what there is now. What a board shows of its own run
  now goes by which run the integration keeps: once that is another one, its own is put aside, everything is read again and the check run once more.
- **A rule about two things of one entity** (a light is on, and its own brightness) asks each side by its own attribute. Both were asked by the first side's, so
  a rule could pass on a brightness nobody knew, depending on which side was written first.
- **"Shown by 2 of 2 scenarios" counts only scenarios that show the rule.** One that ended before the rule's time was up shows nothing, and was counted. It is
  now told apart: "In 1 other it can't be told".
- **A check that was refused is no pass until a run of it has been taken**: not while the next one is on its way, not when its answer is lost, and not
  when an older answer arrives late.
- **Compare on recorded history says whose value it is** that the record is held to: the saved version's, where the edited one sets another, or at another time.
- **Two answers about the same checks can't come in the wrong order any more**: each says which look at them it is of.
- **Explore and Shake it tell apart what they took for the same**: a message sent sooner or later, a second time on at another moment, an automation that began and is still
  waiting, or was stopped before it did anything. What is shown of a scenario goes on until all that is said of it has happened, and a rule about something whose
  state wasn't known isn't offered. Found by thousands of made-up pairs of runs, which now hold each of these claims to what the runs did.
- **Undo takes back what somebody else did too.** A check deleted here, taken back, deleted on a phone, and then Redo and Undo: that Undo said it was done, and the
  check stayed gone. The same for a function taken off the list, or its layout.
- **What `automation.trigger` hands on is there in the run it starts**, a date and time helper given only a time keeps its day, and one is set by a moment
  (`timestamp`).
- **The sandbox no longer grows with every scenario it plays.** Its process held on to homes it had finished with.
- **Looking at something in the sandbox no longer counts as the run having gone by it.** Showing a thing whose details aren't known could turn what the run came to into "can't tell".
- **A template tried in an open sandbox changes nothing in it**, where a `random` in it changed what came after, and it says when its answer goes by something that isn't known.
- **The anonymized diagnostics file hides what a saved check holds of your words**: what a calendar or a message in an attribute said, and what a call handed over. Only names it knew were taken out.
- **A check keeps a select's options however many there are.** A long list was left out of what a check starts from, so the check could tell a select to be none of them.
- **Compare on recorded history** said "Still passes" for a rule that has no time to spare ("not even for a moment"), and for a change seen minutes
  after your automation asked for it, when it came within 2 seconds of the rule's limit. The 2 seconds a device takes to answer are now counted from the
  command. Anything later is **Can't tell**.
- **A light's brightness in percent** comes to what Home Assistant makes of it: 50% is 128, where the sandbox had 127. That was enough for something
  that starts above 50% to start in the one and not in the other. A check saved from the sandbox that expects one of the old numbers (77 for 30%, 127 for
  50%, 179 for 70%, 229 for 90%) fails now, and says what it is: record it again.
- **The sandbox plays "so much brighter or darker"** (`brightness_step`, `brightness_step_pct`), **a color by name**, **white**, and a fan turned on with a preset.
  It passed over them. A saved check that uses one is run again.
- **Shake it** said a lamp somebody turned on by hand was on "for 0 s". It says for how long it was on, whoever turned it on.
- **Show plays all of the time that is told of.** An example said to have the lamp on for 24 hours stopped after about 15, and so did a check made from
  it, so a rule such as "at most 20 hours" passed there.
- **A saved check kept saying "Passes"** when Home Assistant had something it goes by differently than this page did, if it was run twice at the same
  time (the Checks tab opening just as you press Run). It says "Saved settings changed. Checking again."
- **A step opened in Edit comes into view** also when Home Assistant's editor for it takes more than three seconds, on a phone most of all.
- **Compare on recorded history** said "Still passes" where the record had broken a rule, if the change it had left out came before the time
  the rule was about and still held then. It says **Can't tell**, and why: what both versions take to be so, and from when. A light that
  only took longer to get there than it does here can't be told either; up to 2 seconds of that is a device answering, and decides nothing.
- **A color counts as on its way** to another only when all of it is: green was taken for a step from red to a brighter red, and
  left out. Colors with white in them (RGBW, RGBWW) and hues that pass 359° are read right too.
- **The sandbox sets RGBW and RGBWW colors** a light is given. It left them as they were.
- **A failed check on an automation that ran more than once** says of each run what that one did first. A run that was stopped at once was
  given what the next one did.
- **Suggested rules** count scenarios: a light that came on three times in one was "shown by 3 scenarios of 1".
- **A light's brightness and a player's volume in a trigger** were compared as Home Assistant stores them (0 to 255, 0 to 1), not in
  percent. "Brightness above 50 %" went off at 51 of 255.
- **A limit that is another entity** in a temperature, power or similar trigger: Explore tried its number in the wrong unit, and found no
  way to start it.
- **A limit met exactly in another unit** (122 °F for 50 °C) counted as passed.
- **A sensor with no unit, or one the trigger isn't for**, started it in the sandbox. In Home Assistant it doesn't.
- **A number written another way** (20 and 20.0) counted as a change, and **the sun's elevation** never started anything.
- **Templates that ask for a state with its unit or rounded** (`states('sensor.x', with_unit=True)`, `rounded=True`,
  `state_with_unit`) got the bare state.
- **The time zone changed while a board was open**: templates that go by the time kept their answers from the old zone.
- **Compare took some changes made by hand for the automation's own**, and could then say that a rule didn't come up although it was broken.
  A fan put on high and back on low within a minute was left out. Only something that really has steps on its way there (a brightness, a
  position, a color) can be on its way now, and only until it has arrived. Where it is still a guess, the rule is "can't tell".
- **Explore offers rules again.** Since 0.39.0b12 it stopped as soon as each automation and script had a way to run, which left too few
  scenarios to read rules from, so **Rules it seems to keep** was missing for many functions. It now plays some more. Rules you had saved
  were not touched.
- **The sandbox's Checks tab lists the function's rules too**, with **Add a rule** and **Edit rules**, as the function's own Checks tab does.
- **A measurement in a sentence** keeps its unit as it is written: a temperature read "68 °f".
- **A script's or an automation's variables** that go by one another (`b: "{{ a + 1 }}"`) were worked out as if the others weren't there, and a
  script's own variables went over the values it was called with. Both are as in Home Assistant now.
- **`select('is_state', 'on')`, `map('states')` and their like** read your home and not the sandbox. So did a template that goes through
  every light, for what a saved check had recorded.
- **Triggers on a mode picked in their options** (a thermostat's, a humidifier's, a water heater's) never went off in the sandbox.
- **A threshold in another unit** (a trigger "above 50 °C" on a sensor in °F, or kW on one in W) was compared as a bare number in the sandbox, so
  105 °F set it off. It is converted as Home Assistant does, and Explore tries the right numbers for it.
- A long name no longer runs off the side of the sandbox's **Next** button.
- **A saved check's pass outlived the automation it was of.** An automation taken out of the function left its checks passing, and an
  answer held up on its way could put an old pass over a newer failure. An answer is now of just the automations the function has, of
  which of them are on, and of your home's time zone.
- **Compare on recorded history** left out what a hand did to a value while the state stayed as it was (a fan put on high under a thermostat
  on *heat*), and said that nothing came up. It keeps that, says how many of the recorded changes were your automations' own, and doesn't take a
  light on its way to its brightness for somebody dimming it.
- **A blind opened to 100 % instead of 45 %** was "exactly the same", since both are open. So was a setpoint of 0 beside *off*.
- **A rule about an attribute** could pass because more than twelve attributes changed at once, and one about a device that was unavailable
  passed on the last value it had. The first is held to all of them; the second can't be told, and says from when to when.
- **What Explore offers to keep** always passes on what it was found on: a run that was stopped is kept as that. A color is kept too.
- **A run waiting in a queue** counts from when it joined the queue, as in Home Assistant. Where a rule broke moved with how long the
  scenario went on.
- **The Map and "Other functions"** stopped at the third helper in a row, without a word. They go through all of them.
- **Under a replay**, from when messages and webhook calls are kept wasn't said, and a start it had no room for was counted. An MQTT message that
  many automations listen for could be played twice in a very large function.
- **A webhook opened to more kinds of call**: that earlier ones weren't recorded is said.
- **Two automations that pull one thing two ways**: "it has happened" could rest on nothing more than the word "time" in the logbook, or on
  an event whose name differs in its capitals. Those are "close together" now.
- **Home health** said that nothing names what's gone when an automation couldn't be read.
- **Home health didn't open** when a helper that nothing uses was in a function. It lists it now, with the way to it in its **⋮** menu.
- A check's result could be kept as the answer for a configuration it had never run with, when something was saved while it ran, or
  when a script it calls was changed later.
- With a board open, how a check came out after a change wasn't always told to your other devices: they went on saying what it had come
  to before.
- A light put in an area that an automation acts on wasn't seen on the board, nor by the checks, until the board was opened again.
- The settings of a helper changed in its form (a template helper's template, say) weren't noticed by a board that was open: its sandbox and
  its checks went on with the old ones until the page was reloaded, and History had the edit only once something else changed.
- A check could come out as "can't tell" only because you had looked at another function before. A run is now given its own function's helpers
  and what those go by, and nothing else.
- A helper that only a rule speaks of stood still in a check and in the sandbox, and the rule was held to that.
- On a home with many functions, the integration's look at them kept Home Assistant from everything else for up to half a second. It
  gets its turn between two functions now.
- One automation with a number longer than Home Assistant can send (over 64 bits, unquoted) kept the integration from looking at any
  function after its own: they had no status, and nothing about them was told.
- Compare followed a change into the first script it calls, and no further. It now goes the way the Map does.
- "Exactly once" passed after two runs when a second start had cut the first one short (*restart* mode).
- In History, and in what Home health and the function's entities count, two runs within two seconds of each other both got the end of
  the first: one failure could show as none, or as two.
- Two automations were said to be set off by the same thing when their sensors' names only began alike (`door_bell` and
  `door_bell_test`), or when two different things happened in the same second.
- A replay lost an automation's start when another automation's webhook or message came within a second of it.
- A replay with more recorded than it can play stopped early without saying so. It now says up to when, and offers a shorter time.
- "What the past week shows" in Edit counted changes the step wouldn't start on, and took time when a sensor was unavailable as time
  the condition wasn't true.
- "Ran far more often than it does" compared with days on which nobody was counting, and skipped a day when the clocks changed.
- "This condition stopped the automation 300 times" was said of a week of which only the last part was kept. It now says since when.
- If a file of the board is missing after an update that was cut off, Home Assistant's log now says which.
- A function's list kept an empty band at its top after a function with a saved version's tab open, and the strip over a version could lie
  over the first rows beside a panel. On a phone, the list's find row stayed open, and empty, in the next function.
- **The function you have open goes, somewhere else.** Merged into another or taken off the list on another device, it left you in the
  first function of the list without a word. You are now taken to where its pieces went, or to Home, and told why. A change you hadn't
  saved yet is kept, and a button opens it there.
- **Two devices, and a function deleted or merged on one while you were typing on the other** (a name, a time in Edit): the other said
  "Could not save the layout: Cannot read properties of undefined", tried again every minute, and it could say that a function that was
  gone "was rearranged on another board".
- **What a rule can be about** was the list as the editor opened. A piece the function got while it was open wasn't in it.
- **Home Assistant's log** said, as a function was taken off (Home Assistant 2026.12), that the integration uses something that goes away in
  2027.10. It no longer does.
- **Make active** said "The saved checks come back too" of a version from before there were any, and those you had saved since went. It now
  lists which come back, which change and which go, by name, and what becomes of the rules.
- Under Versions, a version that differs only in the layout was "The same as now". It says "but for the layout", as **Running now** does.
- Compare said "What Garage: left open was isn't known" of a run that was only still waiting as its check ended. It says that, and to let
  the check run on for longer.
- What you drag, and the line for where it would land, lost their marks when the list was drawn again under your finger.
- On a phone narrower than 416 px, a function's icon went from the header as soon as there was something to undo.
- The strip over a saved version counted what doesn't differ too ("Only in this version: 0"), and its sign stood on a line of its own.
- Find or do anything listed a dozen entities the board itself makes for every function, as things "in no function yet".
- On a phone, a menu of the bar at the bottom came down over the bar, and at the right it touched the screen's edge.
- History said an automation or a timer was changed "by its device or integration". Neither has a device: it says "by Home Assistant".
- A snapshot downloaded as YAML said "Taken Today" in the file. It gives its date now.
- The files of a snapshot and of the diagnostics had the day it was in Greenwich in their names: tomorrow's, for one saved on an American
  evening. They have yours.
- Escape did nothing in a dialog while the keyboard was in a field of it, which is where it is as most of them open. It closes the
  dialog. When you have typed in the field, the first press leaves the field and the next one closes.
- Closing a dialog put the keyboard on a box of the board when what it was opened from had been drawn again. It goes to that button as it is
  now, or to where the dialog's own action put it.
- A page stayed laid out for a phone, or for a wide screen, when the window was resized across the two, until something else changed.
- On a phone, a check's editor laid a step's value over its words, and a list with a long name in it was wider than its dialog.
- With a 12-hour clock, what Edit and Compare say of a time you changed was still in 24 hours, and "AM" stood on a line of its own
  beside the sandbox's numbered steps.
- On a phone's list, the piece a step of the sandbox lit could be hidden under the bar of its steps.
- On a phone, a panel's name was cut to a few letters by the buttons beside it in History.
- A box picked while a run's trace was open from History did nothing. Its panel takes the trace's place.
- Merging two functions with more than 50 saved checks between them lost the checks of one. A check made by a newer version
  came over without the part this one can't read, and Undo of a merge took away a check added since.
- **Record it again** saved over what another device had saved meanwhile, without asking.
- A function's 101st rule was said to be saved, and was gone after a reload. A first rule beside 50 checks was refused, though
  it showed.
- Compare said "Nothing to try it on" of a light that had been on all day with a rule that it may be on for a minute.
- Compare kept calling another function's check a pass after that check, or the function's rules, had changed.
- Home gave the time it was drawn as the time it had looked, and called every check passed when one had never been run.
- Home health called a template it couldn't read looked at, and unused blueprints none when their list couldn't be read. A
  template Home Assistant refuses is now listed, with the line and why.
- Why? answered "why was it closed?" with a change from after the run, offered to explain attributes and measurements the
  logbook keeps nothing of, and called a logbook it couldn't read "no change".
- A door open for four minutes, asked to be open for ten, was said to need to be open: "it was open". It now says for how long.
- A setting that is unavailable or gone had a control on the Map, which set nothing.
- With part of the home not read, the Map's list said a function had no connections. It now says what couldn't be read.
- A problem with a missing entity that several automations name came back after it was dismissed, when Home Assistant listed
  them in another order.
- "Today" and "yesterday" went by the browser's clock where times are shown in the home's.
- Home's order went back to the choice before the last when the last couldn't be saved.
- **Why? on a run that didn't happen** answered "The logbook has no run of it", right under the run you had picked. Home
  Assistant writes no logbook entry for a run its conditions stopped, so it now asks about what stopped it (**Why was Vacation
  mode on?**). Opened from a row, Why? reads up to that moment, looks back as far as 30 days when a day has nothing, and says
  how far it looked.
- **Compare said "exactly the same" when nothing had been recorded to try a change on.** It now says there was nothing to try it
  on, and offers the last 7 days.
- **A rule added from Explore said "nothing here tests it yet"** before any check had been run with it. Adding a rule runs the
  function's checks, wherever it is added.
- **The Map said "0 in · 0 out" under a box with an arrow going in**, when all that joined it to the others was a setting they
  share. It says how many it reads, and its List has the shared settings. A switch or a choice is no longer headed "Change it
  here" when it is changed somewhere else.
- **Two ways to write a time, side by side.** The sandbox and Compare used 24 hours, History and Versions your browser's
  own. Every time is now written the way your Home Assistant profile says.
- **IDs where a name is known**: "At Wake-up time", not "At input_datetime.wake_up".
- **A new rule started as one the board made up**, ready to be saved. It starts empty, and Save says what is missing.
- **Pause's question moved away from under the pointer** on a wide board. It stays where the button is.
- **The sandbox: an automation triggered twice in the same moment.** When an automation in single mode published an MQTT
  message, or was finishing a wait, and an event of that same moment would start it again, the sandbox ran it twice. Home
  Assistant ignores the second start, because the first is still running, and now so does the sandbox.
- **A pause: an automation that stayed off after it.** One that Put back or a version had made only in part, finished while its
  function was paused, stayed off when the pause ended if Home Assistant had been restarted in between.
- **Explore: a suggestion or a scenario you kept and then deleted** still said Added or Kept, and couldn't be kept again.
- **Home: a sort picked right after opening the page** could jump back to the old order for a moment on a slow connection.
- **Missing references are found again when a target lists templates.** An automation or script whose target is a list
  with a template in it stopped the look for missing entities, devices, areas, floors and labels, for every function:
  no Repair, **Missing references** off and **Functions with a problem** at 0, whatever was gone, and an error in Home
  Assistant's log each time. Since 0.16.2. Such a template is left out now, as one that is the whole target always was.
- **A run whose trace Home Assistant no longer keeps isn't said to be running.** In History it stayed at "running".
- **One automation that can't be read no longer stops the look at the others.** It is named in Home Assistant's log, once.
- **Missing references and Functions with a problem are unknown until a look has finished**, and again if one fails,
  where they said "off" and 0. After a restart that is a few seconds.
- **A check that goes by what only a run has no longer fills Home Assistant's log.** The mark on an arrow that says
  whether a condition passes right now asked Home Assistant about every condition, also one that reads what set its
  automation off or where a loop is (`trigger.…`, `repeat.index`). Home Assistant can't answer that outside a run and
  wrote an error in its log each time it was asked, every few seconds while the function was open. Such a condition is
  no longer asked, and its arrow says why it can't be told now.
- **A check that ends while an automation is still running no longer says what that run came to.** A check cut a second
  into a three-second delay passed "doesn't run" (the run had begun) and failed "runs to the end" with "got none" (it
  was running). How such a run ends isn't known yet, so all three (runs to the end, is stopped by its conditions,
  doesn't run) now say they couldn't be told, name the automation, and say to let the check run on for longer. What a
  thing *is* as the check ends still passes or fails as before (a check of "the door is still open four minutes in" is a
  fair check), with a line under it: *Still running when it ended: … What comes after isn't in this check.*
- **Saving a run as a check proposed "doesn't run" for an automation that was running.** Nothing is proposed of a run that
  isn't over, and the dialog says which is still running and to step on until it is over.
- **A conflict you said was meant was asked again when the thing both automations start from was renamed.** What you say
  is now kept by what Home Assistant's registry knows that thing as, whatever it is called. (One said in an earlier
  pre-release holds as before, until such a rename.)
- **A saved check with a part this version doesn't know is no longer read as if that part weren't there.** 0.39.0b3 gave a
  rule its attribute, and an earlier pre-release read such a rule as one about the state. From this version on, a step
  or an expectation of a known kind with a part the board doesn't know is treated like one of a kind it doesn't know:
  left out, the check says it isn't whole here, and it is stored as it was whatever this board saves. A check shared
  from a newer board says so when you add it, instead of being added half read.
- **A rule offered while saving a run was spread across the dialog**, a word to a column. It is one line again.
- **In Home Assistant's phone app the board's header no longer scrolls off the top.** The app draws edge to edge and Home
  Assistant pads the panel by the phone's safe areas; the board was as tall as the whole screen under that, so the page
  scrolled and the toolbar was cut off at rest. The board is now as tall as what is left.
- **A fan mode, a brightness or a setpoint set is said as that.** An action that changes an attribute and leaves the state as
  it was (a thermostat's fan turned on) read as a change to the same state: "→ Heat" on the sandbox's timeline, "Leaves the
  thermostat heat" in a scenario, and a suggested rule that the thermostat "must be heat within 10 s". The timeline and the
  scenario now say what changed, and no rule is suggested of a state that never changed, or of a sensor at one exact number.
- **Compare sees an attribute set to another value.** Changing which fan mode or brightness an automation sets was no
  difference between the saved version and yours. It is one now.
- **A rule that was never put to the test no longer passes.** "When the motion comes on, the light must be on within 10 s"
  passed in a check with no motion in it. It now says *Didn't come up*, a check that expects nothing else couldn't be told
  (and says what to add), a function's rule says in how many of its saved checks it came up, and Compare has **Didn't come
  up** beside **Still passes**.
- **"Must run exactly once" no longer fails while the run is still going.** A run that had begun and wasn't over when the
  check ended wasn't counted, so "exactly once" failed and "not even once" passed. It is counted now, and the check says that
  it wasn't over, or that it ended in an error.
- **A conflict is no longer pinned on things the two automations don't share.** "It can happen" and "It has happened" were
  said whenever the two told a thing opposite ways within a minute: a light turned on when motion began and off when it ended
  counted. Now each of the two must have been set off by what they share (the logbook is asked what set each one off). What is
  only one right after the other is listed apart, as **Close together**.
- **Two automations that share more than one start** are one conflict that names every one, and "That's intended" is asked
  again when they come to share another.
- **A check's editor no longer saves over what someone else saved meanwhile.** With a check (or a function's rules) open
  in two places, the second Save quietly dropped what the first had added to it, and said "saved". It now stops, says it was
  changed somewhere else, keeps what you wrote, and offers **Show what is there now** or **Save mine over it**.
- **A number typed into a rule is taken as typed, or said to be wrong.** 0.4 s was saved as 0 s, which is another rule;
  an empty or negative number silently kept the one before, and the editor said "saved". The rule now says what is wrong under
  the number as you type it and saves nothing until it is right. A check's wait of less than a second was shown rounded (0.5 s
  as 1) and saved as that the next time the check was edited: it is shown and kept as it is.
- **Two things with the same name can be told apart in a rule's list**: each is listed with its entity id.
- **Every missed deadline is counted.** A rule asked several times in one check says how many of them it missed, not only
  the first.
- **Making a version active is no longer sometimes called an edit.** Home Assistant loads a saved automation a moment after
  it says it is saved. A look at the function in that moment still read it as it ran before, and the next look took what the
  switch had done for an edit: a false "edited" in the function's **Changes** event and its log.
- **An arrow that passes several columns no longer curls back on itself.** Two of its turns could be put in the wrong order.
- **A saved check no longer passes on something that isn't there.** A check whose automation asks about something that neither
  the check nor your home has now says it can't tell, and what is missing. It could pass.
- **A check made on a newer version of the board can be edited on an older one.** What the older one doesn't know stays as it is.
  It couldn't be saved.
- **Closing the sandbox takes its highlighting with it.** The last box it lit on the board could stay marked.

## 0.38.2 (2026-12-24)

### Added

- **On and off are right after a restart or a power cut.** Once Home Assistant has started, an automation that came up
  otherwise than a version, the board or Resume last set it is turned on or off again, unless somebody switched it since.
  Home Assistant writes down which automations are on only every 15 minutes, so after a power cut a version made active
  just before could be half undone, or a function just resumed could stay off. And an automation with `initial_state` in
  its config came back on at every start, though the active version has it off. The function's **Changes** says when
  something was put right, and what (`corrected_after_start`). See
  [After Home Assistant starts](docs/home-assistant.md#after-home-assistant-starts).

## 0.38.1 (2026-12-24)

### Fixed

- **A version's tab does what its buttons say.** **Sandbox** in the toolbar opens the sandbox on that version; it said to
  switch to the Now tab, though **Try in sandbox** beside it worked. So did **Versions**, **Board | List**, the tabs of a
  box's panel, the sandbox's step buttons, and Home and the other pages. A page goes back to what's there now.
- The banner of a version's tab says **active**, with **Make active** off, when the version is what's there now, and
  follows a change. It always said "not active".
- Deleting something that is already gone says it's gone. It said "defined in YAML without an id". One that couldn't be
  read says that too.
- With **Versions** open, a change to the layout alone (a box moved, top to bottom) shows at once as unsaved changes, with
  **Save**. The list said "active", with Save off, until it was opened again.
- A parked automation someone turns on is marked at once in an open **Problems** list or on Home health. It was marked only
  when the list was next read.
- **Undo, pressed again and again, goes back all the way** through pausing, resuming and turning a function's automations on
  or off. After Pause, Resume and one Undo, the next Undo said something had changed somewhere else, though nothing had.
  The same after deleted automations were brought back. Undo here now goes by what every other Undo on the board does:
  whether things are still as the step left them.
- A button that asks once more (Pause, Resume) keeps its question up for its four seconds, also when it was just used:
  it could go early, and the next click asked again.
- An automation or script deleted and put back at once (Undo) while the board was reading it is read again. It could be
  shown with no arrows for up to a minute, and Diagnostics listed a failure.
- Parked pieces name the versions that have them as they are now: one deleted a moment ago was still named.

## 0.38.0 (2026-12-23)

The short version is in [the release notes](docs/releases/0.38.0.md). This is everything.

### Added

- **Sort your functions on Home** ([docs](docs/home.md#the-order-they-are-in)): A to Z, problems, area, size,
  recently ran or recently changed, from the **Sort** menu above them. **Custom order…** in it puts a handle on every
  function to drag them into an order of your own, and **Save** keeps it: up to ten, each with a name, on every device
  you use. The list in the left column follows.
- **A function can have areas** ([docs](docs/home.md#a-functions-areas)), picked from Home Assistant's: **⋮ → Edit
  name, icon, color, areas**. They are for sorting on Home, and move nothing in Home Assistant.
- Before you make a version active, the board says which automations it has off that may come on for a moment first.
- A copy that could only be made again in part says so in Home health, and **Finish making it** does what is left. What
  wasn't done is listed with why, in place of a few names.
- The Pause switch's `not_switched` attribute lists the automations Home Assistant was asked to switch and didn't: what
  each should be, why it isn't, and whether it is asked again by itself.
- The dry run of making a version active says which automations the version has off that come on for a moment first,
  because their own config has `initial_state` true (`on_for_a_moment`), and what a pause would hold of the automations
  it makes again. Two pieces of one name are told apart by their entity IDs.
- The answer of making a version active says what waits: `waiting_for_resume`, `paused_by` and `held_elsewhere`. The
  resume action's answer says what it let go and why (`let_go`).
- **Blueprints in the board.** A Blueprints entry in the left column, beside Template Studio, lists the project's
  blueprints, each with what it does: **Import into Home Assistant** opens Home Assistant's own import with the
  blueprint as it is for the version installed, **Download** saves it, **Show the YAML** shows it.
- The dry run of making a version active says what would wait for Resume (`wait_for_resume`) and who holds the pause
  (`paused_by`).
- **Who holds a pause.** A pause remembers who holds it: a person (the board, the Pause switch, the actions), and
  each automation that paused it with a hold of its own (the `hold` field of the pause and resume actions; the
  blueprints give theirs). The automations come back on when the last hold is let go, so a maintenance switch turned
  off no longer ends a pause a person, or a vacation, still holds. Resume from the board or the Pause switch ends
  every hold, and the board says whose. The Pause switch's `held_by` attribute names them.
- The Version entity's `version_ids` attribute gives each option's version ID, for an automation that must always
  mean one version.
- **Actions to pause, resume and go back**: `functions_board.pause`, `functions_board.resume` and
  `functions_board.go_back` (with a dry run), each answering with what it did. They are the function's Pause switch
  and Go back button as actions.
- **Five blueprints** (import them from the [Blueprints](docs/blueprints.md) page): a version while something is on
  (a schedule, a workday sensor, a toggle); pause functions while something is on; **home and away**, a set of
  versions across functions for each, applied together, with functions paused while away; tell me when a switch
  fails or something goes missing; a snapshot every night.
- **A flow that follows a function's version**: how a Node-RED flow reads which version a function is on (the
  [Node-RED](docs/node-red.md#a-flow-that-follows-a-functions-version) page).
- The diagnostics file has the integration's last 100 operations and each function's last switch: what kind, done
  or refused and why, never on what or who asked.
- **Each function is a device in Home Assistant**, with entities for dashboards, automations and voice assistants:
  **Version** (the version it was last made from; choose one to make it active), **Pause** (the board's own Pause:
  on pauses, off resumes), **Go back** (makes active what was there before the last switch), **Status** (all on,
  paused, as saved, partly on, all off, some unavailable), **Missing references** (something its automations or
  scripts use is gone), **Changed
  since saved**, **Last run**, **Parked**, and **Changes**, an event for each version made active, saved or deleted,
  each pause and resume, each edit and each switch that failed, with who asked. **Automations on** and **Running**
  are there too, turned off to start. A function with Node-RED flows is named "(Node-RED hybrid)"; entity IDs use
  the plain name. The board has a device too: Functions with a problem, Parked, Last snapshot, and **Take a
  snapshot**.
- **Actions for scripts and automations**: `functions_board.make_version_active` (by name or ID, what to do with what
  the version doesn't have, only which automations are on, and a dry run that answers what it would do),
  `functions_board.save_version` and `functions_board.take_snapshot`, each answering with what it did.
- From Home Assistant a switch is **whole or refused**: anything that would leave it in part (a piece set up in YAML
  that differs, a device that's gone, an entity ID something else has) refuses it with the reason, and nothing
  changes. What's there is saved first as an auto-save, and a snapshot of the whole home is taken first.
- A switch asked for by something its own last switch set off is refused, so an automation reacting to a function's
  Version or Changes can't switch that function round in a loop.
- Administrators and automations may switch versions, go back, save and take snapshots from Home Assistant; anyone
  signed in may pause and resume.

- **Versions are the integration's now.** Saving a version and making one active used to be done by the board, in your
  browser. Both are now done by the integration, inside Home Assistant, so they no longer depend on a page staying
  open, and Home Assistant itself will be able to ask for them. What you see is the same review, list and result; the
  rules are stricter in a few places, below.
- **A version keeps everything the function is.** Besides configs, helper settings, which automations are on and the
  layout, a version now keeps: its scenes; helpers set up through a form (template, group, threshold and the like);
  the **value** of each setting (a number, text, dropdown, toggle or date helper that nothing changes by itself);
  each piece's name, icon, area, category, labels, voice names and whether it is hidden or disabled; and the
  function's saved checks. It doesn't keep what the function is doing (a counter's count, a running timer, a flag
  its own automations flip). Compare says these differences too. Versions saved before stay as they are.
- **Parked.** A piece the version you make active doesn't have is now **parked** by default: it leaves the function,
  an automation is turned off, and nothing is deleted. A version that has it puts it back by itself. You can still
  choose, for each piece, to take it out and leave it as it is, or to delete it. Parked pieces are listed in the
  function's Problems and in Home health (**Parked and kept**), each with the versions that have it, **Put it back**
  and **Delete**; one that no saved version has, or an automation that is on while parked, is marked.
- **Deleting keeps a copy.** When a piece is deleted this way, the integration keeps a copy first, and **Make it
  again** (Home health, Parked and kept) brings it back under the same ID. Before, Delete was refused unless you had
  saved a version to go back to. What couldn't come back whole from a copy is parked instead of deleted.
- **What's there is always saved first.** Before a version is made active, what's there is saved by itself when it
  isn't a saved version already, as "Auto-save 3, before "Winter"". There is no box to tick or forget.
- **A piece set up in YAML** is never edited, as before, and now there is a way out: **Move … out of YAML** keeps a
  copy, you take the piece out of your YAML file and reload, and the integration makes it again from the copy in Home
  Assistant's own storage, as the same automation (same ID, entity, name and labels). From then on versions can
  change it.
- **Node-RED and blueprints, said plainly.** Where a function leans on Node-RED flows, the Versions drawer, the Save
  dialog and the Make active dialog say that a version keeps and changes only the Home Assistant side, and say when
  the flows have changed since the version was saved. The same for an automation whose blueprint has changed since.
- **When Home Assistant makes a version active** (the Versions drawer, under the list): what is done with a piece the
  version doesn't have when nobody is there to choose. It is also what the dialog picks first.

### Changed

- Home starts **A to Z**. What had a problem, a failed check or a pause went ahead of the rest before, and the rest
  moved with every run, so no function kept its place. The tags are as they were, and **Problems, most first** is
  in the menu.
- Dragging a pinned value or a step in Edit scrolls the panel when it is held near the top or bottom.
- **Organize only is gone: the board does all it can, always.** There is no mode to choose. Nothing changes by the
  update itself, and the board still shows what will change first, takes a snapshot before its first change, and
  undoes what it did. **If yours was in Organize only**, the board's tools that were off now work, and so do Home
  Assistant's: a function's Version entity offers every saved version, and an automation of yours that chooses one,
  or uses Go back or Make a version active, was refused before and is carried out now. Turned off in Home Assistant
  (⋮ → **Disable**), the integration still changes nothing.
- **Each function is always a device with entities.** The option to turn them all off is gone; if yours was off,
  they appear with this update. Any you don't want can be turned off one by one in Home Assistant, and stay off.
- The board's **Mode** sensor is gone, and is taken out of Home Assistant by itself.
- The actions' forms no longer have a **Without its entities** part: you pick the function, or its Version, as the
  target. In YAML, `function` with its label or name works as before.
- **A paused function says Paused beside its name**, in amber, as its card on Home does. It said "All 4 automations
  off" before, which could mean anything.
- **Make active comes first** among a saved version's buttons. On a phone it was on the second line.
- Home health's **Helpers nothing uses** is called **Nothing uses**: it lists blueprints too, each kind under its own
  heading with its count.
- **Sort into functions** opens on the groups: how they are made is folded under **How the groups are made**.
- **Help** says first what holds for every change, then lists what the board changes in three groups that open, in
  place of one list of two dozen.
- The **Home and away** blueprint takes several things for presence (each person, say): away only when every one of them is gone, home as soon as one is. Each set can also turn on scenes and run actions of your own, such as a script. Import it again to get this; automations already made from it keep working.
- **Pause, Resume, Go back and Save a version** take one of the function's entities, or its device, as the action's target in Home Assistant's editor, as Make a version active does. Giving the function by its label still works in YAML.
- **Make a version active** in Home Assistant's editor: pick the function's Version entity, then choose the version from a list of its saved versions. Nothing to type. Giving the function and the version as text still works in YAML.
- The actions' forms in Home Assistant: a switch no longer has a tick box beside it, what to do with what the version doesn't have is a dropdown that starts on the function's own setting, the fields line up, and the words under each field are shorter.
- The docs say which of Home Assistant's own actions in the automation editor acts on which of a function's entities, and when to use the board's own actions instead ([In Home Assistant](docs/home-assistant.md#in-the-automation-editor-which-action-is-which)).
- Compare and Make active say when an automation's or script's steps are in another order, and give a wait shorter
  than a second in milliseconds.
- Home health no longer calls two automations a conflict when no one moment can start both: the same time on days
  that share none, a number below one bound and above a higher one, an event told apart by a plain value in its data.
- A version named "unknown" or "unavailable" is shown in the Version select with the start of its ID after it. As
  the select's state, the bare word means no value to Home Assistant.
- `scripts/bump.js` takes only a release (0.38.0) or a pre-release (0.38.0rc1), as the release workflow does.
- A function keeps up to **30 versions you saved** and, beside them, up to **50 automatic saves**. They no longer
  share one limit of 50, so automatic saves never stop you saving a version. Versions you already have all stay.
- "Templates not true in a while" no longer starts an automation's clock again when it is turned back on. The time it
  was off counts as time nobody was watching it, as the time Home Assistant was down does. Before, a function you
  pause now and then (or that a blueprint pauses) was never listed.
- A message's **Undo** undoes the change the message is about, or says that another change came after. About thirty
  of them undid whatever was last.
- **An automation made again only in part says so itself.** Its own config is now saved last, and until then it has a
  note in its description, which you can read in Home Assistant, that it isn't finished and stays off. Before, the
  integration kept that in a record of its own. So a kept copy is never taken for another automation made since under the
  same ID, also when that happened with the integration turned off, or when what was made was deleted or renamed
  unheard; and nothing wanted of the old one turns the new one on.
- A label put on by hand no longer finishes such an automation by itself: try again, or turn it on yourself.
- A copy that is all made again goes even when Home Assistant didn't turn the automation on or off as it was: that is
  asked again by itself, and said.
- The integration's options say plainly what a switch that stops partway leaves, and what turning the devices off does
  to dashboards and automations that use them.
- **Nothing the integration puts back comes on during a pause.** An automation whose config says to come on
  (`initial_state` true) is left out of a snapshot's Put back, and isn't made again from its copy, while a pause holds
  it: the function to resume first is named, and the copy stays. Any other automation made again during a pause is made
  off and comes on when the pause ends (so a version that makes one again is no longer refused for that).
- A paused function can't be hidden from the board. One hidden some other way can still be resumed, by the `resume`
  action and by the blueprint that paused it.
- Turned off in Home Assistant (not deleted), the integration changes nothing: its actions are refused, Pause and saving a
  version too.
- The docs say that a version of an automation set up in YAML holds the values of its secrets as plain text.
- **A pause is one thing, kept in one place.** Who pauses a function, and what should be on once nobody does, are now
  the integration's own few facts; everything else is worked out from them, by one part that switches automations.
  Before, a pause was a list of automations that each action edited in its own way, and the ways disagreed in rare
  orders of events. What you'll notice:
  - Pause always takes, also when nothing is on (a maintenance switch turned on while everything is off now holds what
    is turned on later).
  - A function is Paused for as long as somebody pauses it. One automation turned on by hand meanwhile stays on, and
    the button still says Resume, for the rest.
  - An automation put in a paused function is held off too; one taken out is let go.
  - An automation in two paused functions comes on when neither is paused; the newest decision about it counts,
    whichever function it came from.
  - One that is unavailable when it should be switched is switched by itself once it's back; one Home Assistant
    didn't switch is asked again.
  - Undo of Pause lets go of that pause now, Undo of Resume takes it again now; what you switched in between stays.
  - Going back to a version, and the save before a switch, go by how the automations should be, not by a pause having
    them off.
- The dry run of making a version active adds `wait_for_resume_ids`, and `held_elsewhere` gives entity IDs.
- A pause in effect is carried over from the version before. Going back to an older pre-release loses a pause taken
  since: resume first.
- **A whole switch that would load an automation turned on while the function is paused is refused**, from Home
  Assistant, before anything is written (a config with `initial_state: true`, one switched back on in
  Home Assistant's settings): it could run before being turned off again. Resume first, or make the version active
  from the board. Its dry run says so.
- **One automation in two functions** isn't turned on by one function's version, Resume or Undo while the other's
  pause holds it: it waits for the other's Resume.
- The Blueprints page shows what each blueprint is for first, the rest under **More about it**.
- **A version never ends a pause someone holds.** Made active from Home Assistant (the actions, the Version entity,
  Go back, the blueprints) while a function is paused, its configs are written and what it has off is turned off, but
  what it has on stays off and comes on at the Resume that ends the pause. So coming home to a function a
  maintenance switch still holds leaves it paused. From the board, Make active is a person ending the pause, and says
  whose holds it ended.
- **A pause is never part of a version.** A version saved while paused doesn't keep the pause, and making one active
  never brings back who held a pause then. (Before, a version saved while paused brought the pause back.)
- **Text written as an ID is only ever an ID.** In the actions, a function given as lowercase letters, digits and
  underscores is a label's ID (one deleted is refused, never read as the name of another function), and a version
  given as 32 letters and digits is a version's ID. Write a name with its capitals or spaces, or pick the label. A
  version can't be named like a version's ID.
- A hold of your own can't start with `@`, and a function holds 49 at most (a person's always fits).
- Re-import Pause while on and Home and away for their new explanations (nothing they do has changed).
- **Re-import the blueprints** if you took them before this release. Run by hand, Pause while on and A version while
  something is on now follow the entity's state, and do nothing when it is neither on nor off (before, a run by hand
  resumed, or chose the off version). Home and away run by hand with nobody known to be home or away does nothing
  (before, it took the home set). Pause while on and Home and away hold their pause as themselves.
- In an action, a label's ID is always that label's function, even when another function is named the same as it;
  a label that isn't a function on the board, such as one hidden from it, is refused and nothing changes. Before, an
  automation that picked a hidden function's label could pause another function named after it.
- A version's ID is always that version, whatever another is named. The docs now say that a version's name is the
  version named so now: a deleted version's name can be given to a new one.
- **The board's Pause, Resume, "Turn on" and "As saved in" are carried out by the integration**, by the same rules as
  a function's Pause switch and the pause and resume actions: one way of doing them, not two. Each automation is
  turned on or off by who it is, and one replaced by another under its entity ID is never switched.
- **Their Undo asks the integration to take them back**, and it turns back only what is still as the choice left it:
  an automation you switched yourself since is left as it is now, and Undo says which. Undo of these is kept until Home
  Assistant restarts.
- "As saved in" from the board is said in the function's Changes as a version made active (on and off only), as it
  is from Home Assistant.
- When some automations didn't switch, the message says why.
- The setup and options text is short enough to read on a phone.
- A function's **Parked** entity is under Diagnostic (it is 0 for almost every function).
- **A version's name is one of a kind in its function.** Saving or renaming to a name another version has is refused,
  on the board and from Home Assistant alike, and two saves asked at the same moment under one name keep one.
  Versions already kept under one name stay as they are; in the Version entity they show with the start of their
  IDs (`Winter (3a4b)`), and neither answers to the name alone. Before, the second was `Winter (2)`, and once the
  first was deleted an automation choosing `Winter` got the other one.
- **Status: Some unavailable.** A function with an automation that is unavailable is no longer "All on" (or All off,
  or As saved). The attributes count on, off and unavailable.
- The **Problem** entity is named **Missing references**, which is what it reports. Its entity ID is unchanged.
- The actions' `function` field is Home Assistant's label picker. Every answer names the function and version it
  took the words for, by ID and by name.
- The setup and options text no longer says every change is reviewed first: a change Home Assistant asks for is made
  with no review, whole or refused. What deleting the integration's data removes is listed in full.
- **Snapshots are read and taken by the integration.** Your browser used to read every automation, script, scene and
  helper and send them, in parts, for the integration to keep. The integration now reads them itself, inside Home
  Assistant, so nothing of your configuration passes through your browser for a snapshot, and a big home is read
  much faster (each automation, script and scene file once, where it was once per automation). As before, a snapshot
  is never taken from a read that came up short, and a change it was for isn't made.
- **Putting a snapshot back is done by the integration.** The page shows the integration's plan (what changed since,
  what's gone, what was added since, what to look at yourself) and sends back only what you ticked; the integration
  carries it out inside Home Assistant, as it did in your browser before: what changed since you looked it over
  changes nothing and the list is shown again, each write goes only over what was read, and each config and helper
  is read back afterwards. New: what was added since and is deleted is kept as a copy first, which **Home health →
  Parked and kept** can make again.
- **Deleting from the board is done by the integration, which keeps a copy first.** An automation, script, scene or
  helper you delete (on its own, with its function, or with a saved version) is kept as a copy before it goes, listed
  in **Home health → Parked and kept**. Undo makes it again from that copy, in one piece of work inside Home Assistant:
  its config or settings, name, icon, area, labels, categories, value, and whether an automation was on. If Home
  Assistant refuses some of its settings, it is back all the same, the message says which, and its copy stays kept.
  Your browser's own copy of the put-back engine is gone.
- **The integration takes a snapshot before its own changes**: making a version active, putting back or deleting a
  parked piece, and making a kept copy again, once for the whole piece of work, whoever asked (the board, or Home
  Assistant in a later step). So what is changed with no board open can be put back like anything else. Turning
  automations on or off alone takes none: a snapshot holds no on or off.

- Make active's choices for what the version doesn't have are **Park it**, **Take it out, leave it as it is** and
  **Delete it (a copy is kept)**; "Turn off" is gone (parking does that, and takes the piece out of the function, so
  the function is exactly the version). Shared pieces still only leave the function.
- Deleting a function says which pieces are parked for it. They stay in Home Assistant, in no function; the
  function's parking label goes with it, and Undo brings both back.
- The Labels page shows a function's parking label ("*Function* (parked)") as the board's own: it isn't merged,
  deleted or added to by hand. A renamed function's parking label follows.
- "Not in any function yet" on Home leaves out parked pieces.
- A saved version can be up to 2.5 MB (it was 1 MB), since it holds more.
- The diagnostics file anonymizes what versions now keep: a piece's ID made from its name, a text setting's value,
  voice names and flow names.

### Fixed

- **The sandbox takes an event in Home Assistant's order.** What listens for an event (or for a timer starting,
  finishing or being cancelled) begins once the run that fired it has gone as far as it goes at once. The sandbox
  began it straight away, so where two automations change the same thing in the same moment it could end the other way
  round.
- The documentation's example of being told when a version switch fails told only of the first of two failures in a row.
- **A board whose start fails tries again by itself.** When its first question to Home Assistant went unanswered (the
  connection dropped just then, or Home Assistant was busy), it showed the welcome page as if there were no functions,
  until the page was loaded again, and what was made there was kept in the wrong place. Now it says it couldn't start
  and is trying again, and it does.
- **Another language picked just after a change** (an import, a label added) could leave the board with no functions
  listed until the page was loaded again: something the board was still reading ended up in its new start.
- The functions are listed without waiting more than a moment for which of them are paused, or whether snapshots are
  kept, when Home Assistant is slow to say.
- **A message's Undo can be pressed on a page.** On Home, Labels, Snapshots and the other pages, pressing Undo in the
  message at the bottom did nothing (the press went to what was under it).
- **A blue dot over the pages.** The handle an arrow is drawn from, on the box selected, showed over Home, Home health
  and every other page.
- **A function's own tabs stay its own.** Edit, Problems and Checks could turn into a box's tabs (Overview, Edit,
  History, Uses), or go, when a state changed after a box had been looked at.
- A tap or a click on one of the small points at a box's edge selects the box. It started an arrow before; dragging
  from the point still does.
- In the sandbox on a phone, the bar that steps through a run could be half off the screen, with the board scrolled away
  under it. The browser can't scroll the board any more.
- History opened on the whole function shows every kind again after one box's History.
- Template Studio starts from the label of the function that is open, not the first label there is.
- Pictures of every view, on a phone and a wide screen, and what they showed: dialog buttons at the left on a phone;
  History's kinds on two lines; snapshot groups with no room at their edges; an empty band under each page on a
  phone; the saved versions cut off in Download diagnostics, and its one-or-the-other choice shown as two tick boxes;
  the search box in a function's Edit squeezed flat; heavy shadows under headings in light mode; wide gaps in Make a
  version active; long titles squeezed in Recipes; the groups in Sort into functions on four lines
  on a phone; counts broken in the middle in the column ("2" / "helpers").
- Words: "never run" in place of "ran never"; Overview names an action as Edit does; a snapshot with a name is put back
  by its name; Home says why a row can't be added when it has no unique ID; texts that named a button or a place that
  isn't there any more.
- Make a version active, in Home Assistant's automation editor: **What the version doesn't have** showed bare values
  (`as_set`, `park`, `leave`, `delete`). Each choice now says what it does, laid out so all four can be read at once.
- The sandbox: a numeric trigger whose sensor went from in range, through a state that is no number, back to in range started its automation, where Home Assistant's doesn't (it was in range all along).
- An error when a function was closed while the sandbox was still carrying out a "what if" step.
- On Home Assistant 2026.11: a function with an automation or script made from a blueprint couldn't be saved as a
  version (the board said it couldn't read what the blueprint was filled in with).
- On Home Assistant 2026.11: a label that no longer exists could be put back on an automation, a device or an area as
  an id that names nothing. The board refuses it there now, as Home Assistant itself does from 2026.12.
- The sandbox on Home Assistant 2026.11: changing a running timer to more than it was started with is refused, as
  that release refuses it.
- Parked and kept copies: the message after Put it back, Delete or Throw away comes once the list has been read again.
  Before, its **Undo** pressed in that moment did nothing and said nothing.
- Template Studio: opening the studio again in the instant after pressing Save could save the newly opened one instead.
- The sandbox's timers: one started again with no duration ran for the duration it is set up with, not the one it was last given; a change to a timer that isn't running went on with the run, where Home Assistant stops it; and a time trigger in the hour the clocks go back through fired once that night, where Home Assistant's fires twice.
- Put back wrote the board's list of functions, its layouts and its saved checks over whatever a board saved while it
  ran, and said done. They are now written only over what you reviewed; anything saved meanwhile is left and listed.
- Put back left a function under an ID no label has when labels came back under each other's old IDs (renamed in a
  chain, or swapped).
- Saving one check deleted the function's stored checks that this version of the board can't read (a newer board's).
  They are kept as they are, and the Checks tab says how many.
- A check saved just after the saved checks couldn't be read went into the layout, where it was lost at the next
  reload. Checks are not written until they have been read, and then join what is stored.
- A board from before the integration kept its data was called moved when the integration had refused it, and two
  people's first visits could each write their own over the other's.
- A problem dismissed, gone for more than a day and back again stayed dismissed if nobody had opened the board in
  between.
- Replace changed a webhook's ID in a saved check when it read like the entity replaced, and left a set step's
  attributes and a recorded answer under the old ID.
- The sandbox: a time trigger on the day the clocks change (it could fire over and over until the sandbox stopped,
  or skip a day); a dated helper read in the browser's time zone, and one with only a date ignored; finishing,
  cancelling or pausing an idle timer (it fired events Home Assistant doesn't), and starting one (it fired none); a
  state like "22 °C" read as the number 22; a trigger written inside a `triggers:` group not followed (nor seen by
  Home health and "Templates not true in a while").
- The live "passes right now" marks stayed on the arrows after the sandbox started, until the next redraw.
- A YAML preview wrote the text 0b101 and the number 1e-7 so that Home Assistant would read each as the other kind.
- A snapshot found to be the same as an older one, and so not kept again, could be the next one let go, although it
  was the newest record of how things were. The automatic snapshots now go by when each last stood for the home.
- **Undo** on the message after making a version active asked the wrong function when you had opened another one.
- What a pause holds is written to the disk as safely as versions and snapshots are.
- An anonymized diagnostics file showed a function's label as itself in one place when the label was a short or
  common word (home, tv).
- The sandbox: a repeat with no steps (or all switched off) under a condition that stays true froze the page; a
  template written `states.light['kitchen']` read nothing; a time pattern that never comes froze the page for seconds.
- A setting that is a date-and-time helper with a date showed blank and couldn't be set.
- "Make this a setting" on a time of day said "Starts at NaN".
- With a saved version's tab open, the left column's problem counts were worked out from that version's configs.
- The arrow editor missed a condition written the short way (`or:`, `and:`, `not:`) and a wait's trigger, and could
  leave a step aiming at nothing when it named the same thing in two places.
- Actions written the older way (`data_template`, `service_template`) had no arrows, problems or Where used.
- Home health didn't call an automation busy when it keeps more than five traces.
- A dashboard card that couldn't load its files stayed blank and tried again every second; it now says so and waits
  longer each time.
- The missing-reference Repairs and the template watch look within a minute of a change, however long changes keep
  coming.
- A motion light set to turn on below 0 lux was saved as 50.
- An edit saved in Home Assistant's own editor in the moments the board is making that same automation again stays: it
  was written over.
- An automation deleted while it was still to be turned on or off is forgotten at once, also by a restart just after.
- A kept copy whose automation is all made again always goes; what is left, turning it on or off, is asked again.
- Reading a function (its versions, a save) in the moment Home Assistant loads one of its automations again waits for it,
  instead of saying it isn't loaded.
- **An automation made again in part keeps waiting for its function.** Putting back its config alone, or a retry that
  failed, could make the board forget which function it was meant for, and it could run while that function was paused.
  A result says what it still waits for, also when everything you asked for was done.
- **What was finished stays finished after a restart.** An automation restored off, then turned on by you, could be
  turned off again at the next restart, from a record that had never been cleared on the disk.
- **An old copy never claims an automation made after.** With what a copy had half made deleted, and the very same
  automation made again by a version or by hand, finishing the copy could turn that one on.
- **An automation made again only in part stays off.** If Home Assistant refused its config or its labels half way, an
  automation meant for a paused function could come on in the function it was in before, or in none. It stays off now
  until it is finished or you turn it on, through a restart too, and the message says so.
- **Make it again never goes over an automation the copy didn't make.** One another version had made, whose config
  happened to look like a copy half made again, could be overwritten and turned on.
- Finishing a copy keeps what you changed on it meanwhile: its name, icon, area, labels and category.
- The dry run lists an automation that is on for a moment as it is enabled again, and tells two automations of one name
  apart when they are there, not only when they are made again.
- A version is no longer refused during a pause for an automation that was only renamed: Home Assistant loads nothing
  when its config is the one it runs.
- Undo leaves an automation alone that was deleted and made again since.
- **A deleted automation made again during a pause never comes on for a moment.** Home Assistant gives one made again
  the labels it had, which wasn't counted: a snapshot's Put back of its config without its settings, or a version of
  another function that has it too, could have it run once while its function was paused.
- **A kept copy whose automation was only half made again is finished when you try again.** It kept
  `initial_state: false` in its config, so the next edit turned it off. Trying again saves its own config and gives it
  the settings it didn't get; if you changed it in between, yours is left and the copy is kept.
- A version with two automations of one name that would be made again on during a pause is refused before anything is
  changed, whichever of the two it is.
- Upgrading with a pause from before 0.38.0rc11: an automation it had turned off that is gone since is left out. Before,
  another automation given its entity ID could be turned on.
- An automation deleted while its function was paused, and brought back with Undo, comes on again with the rest.
- An automation made again that is to be off (its version has it off, or it was off when it was deleted long ago) no longer
  comes on for a moment first.
- An automation of another function that couldn't be switched no longer makes a version fail, or shows up in its result.
  Each automation that wasn't switched is asked again on its own count.
- A version saved before 0.38.0rc13 with one automation that isn't loaded no longer loses what is known of its others:
  one made from a blueprint isn't turned into a plain automation because of it.
- A switch of one function no longer takes another's label off an automation they share, or parks it, while that other
  function is hidden from the board.
- Undo of a Resume never holds a function by more than it has room for: it is refused, with nothing changed. Undo and Redo
  of what was done to a function end when its label is deleted.
- **A version keeps an automation or script made from a blueprint as that blueprint and its inputs.** Before, it kept
  the steps the blueprint filled in to, so making the version active left a plain automation, no longer made from its
  blueprint. Versions saved before are given their inputs back where they can be told (the automation still has them);
  where they can't, the review says so, and a request from Home Assistant is refused. Compare names the inputs that
  differ. A copy kept of one set up in YAML keeps its blueprint too.
- Home health no longer lists every blueprint as unused.
- **Everything a second outside audit found that was a fault.** The ones that could lose or change something:
  - Deleted with its data and added back before a restart, the integration kept what was saved on the board in memory
    only: gone at the next restart.
  - A helper used only as `states.input_boolean.x.state`, by an automation turned off in Settings, by a YAML template
    with no ID, or through `entity_id: all` could be taken for one nobody uses, and parked or deleted with a switch.
  - Delete on a parked piece looks again once it is its turn: one put back in its function meanwhile isn't deleted. A
    parked helper set up through a form can be deleted too.
  - Made again only in part, a deleted piece can be tried again: it goes on with what it made.
  - A function whose label was deleted in Home Assistant is refused by the actions.
  - The Labels page never merges a label into a function's parking label.
- The device's entities are looked at soon after Home Assistant has started (an error in the log, and the first slow
  look left out, at every start).
- A version whose automation is written with the older keys (`trigger`, `action`) is no longer said not to have been made.
- The anonymised diagnostics file leaves out a version's name in "saved before", what a text helper holds even when it is
  only digits, the states saved checks hold, and more kinds of credentials. A lock's user codes are never listed among
  a Z-Wave device's values.
- **Tell me when a switch fails** no longer logs an error when what it watches is deleted or it is run by hand: import
  the blueprint again to have it.
- Someone who may not use the actions is told only that, before anything is said of the function or its versions.
- A kept helper that was set up through a form offers its settings as a file (it can't be made again from here).
- Compare: a layout that is the same and `max: 10` written out are no longer said as changes. The review says an
  automatic save comes first whenever it does.
- Undo of a function whose deletion was done in part no longer fails when an item's settings were refused.
- A version made active from Home Assistant is refused when it would load an automation turned on that any function's
  pause holds, whatever form its `initial_state` is written in, a blueprint's too.
- Deleting a function ends its pause; pausing by the actions, the switch and the board is said by the board at once,
  also when only who holds it changed.
- A version with everything off, made active from Home Assistant while a maintenance switch holds the pause, no
  longer ends that hold: the function stays paused with nothing waiting (the Pause switch on, who holds it said, the
  board's Resume and the Home card too), so the next version's on waits for maintenance's Resume.
- An old Undo or Redo on the board lets go only of the hold it recorded, never a pause taken again since under the
  same name (by hand, or by a blueprint).
- A paused automation renamed since is turned on by Resume where it is now.
- The board's Undo or Redo of Pause, Resume, Turn on or As saved in turns nothing on while another hold keeps the
  pause (a maintenance switch paused it since): those stay off for its Resume, and the board says who holds it.
- Redo after an Undo that found every automation changed since does nothing, where it switched them all again.
- As saved in, and a version's on and off only from Home Assistant, with an automation unavailable is said as not
  done (Changes: `unavailable`), not as a version made active; the board names it.
- **As saved in** that Home Assistant refused is said as a failed switch, not as a version made active, so the "tell
  me" blueprint hears it.
- A version can't be saved or renamed under a name the Version entity shows for one of two older versions sharing a
  name (`Winter (3a4b)`), and the options never collide.
- The options text says what a switch asked from Home Assistant does when it fails part way.
- The board device's **Last snapshot** showed a day in January 1970 ("56 years ago"). It shows when the newest
  snapshot was taken.
- **Text that could mean two functions is refused.** A function renamed keeps its label's first ID; another function
  later named after that ID answered to the same text, and the action changed the renamed one without a word. Both
  are named in the refusal, with their IDs.
- **Put back says done when Home Assistant runs it.** A row could say done while the automation was, for a moment,
  still the old one or not loaded.
- **Every change goes to the thing it was planned for.** Turning an automation on or off, labelling, renaming,
  parking and setting a value now look at who has that entity ID at the moment the change is made. Another
  automation or light given the ID in between (a rename, a reload) is left alone and listed. Before, a few paths
  checked this and others didn't.
- The toolbar's **as "version" has them** turned on whatever had an automation's old entity ID when the automation
  was renamed after the board had read the version. It goes by who each automation is at the click.
- An automation whose config a switch wrote is waited for until Home Assistant has loaded it. One not loaded in time,
  or replaced by another meanwhile, is listed as not done and not switched.
- An automation the version has **off** could come back on after a whole switch rewrote its config. On and off are
  compared with the version once more after the configs are written.
- **What a step names is found however it is written**: `states.light.porch.state` and `states.light['porch']` count
  as naming the light, as a target or `states('light.porch')` did. So a version, a snapshot or a kept copy whose
  template names something that has moved since is held, not written.
- **Snapshots keep who each named entity is**, labelled or not. Put back no longer writes a config that names a
  light with no labels whose entity ID is another light's now.
- **Make it again** refuses a copy whose steps name something renamed or replaced since, saying which, and keeps the
  copy. A label or category made again goes back only on what had it.
- A config is not written when something it names moved between the review and the write.
- A dry run of `functions_board.make_version_active` counts the room a kept copy needs with the asker's name in it,
  as the switch itself does.
- **Large homes: the entities keep up.** The check the integration makes of every function every few minutes read
  Home Assistant's automation file once for every automation (59 seconds for 800 automations in 41 functions on a
  test machine). It reads each file once. Reading one function, saving a version and reviewing one are quicker by
  the same change.
- A function's Status, Pause and the other entities could lag for as long as anything in the home kept changing
  every second. They are looked at within a second of the first change.
- **A script may switch versions more than once.** One that makes a version active, waits and makes another active
  had its second switch refused as a loop. Only something started by the switch's own changes is refused, for a
  minute. A loop that goes round by way of something else is stopped by a new limit: Home Assistant may switch one
  function six times in a minute.
- **A switch is carried out whole** when the script or automation that asked is stopped part way (restart mode, a
  script turned off). Before, it could stop between two configs with nothing said.
- **After a switch that failed part way, Go back works**, and the error names the auto-save it returns to.
- Automatic snapshots: one the same as any kept one of its kind isn't kept again, so an automation switching between
  two versions no longer pushes out the snapshots taken before your own edits.
- **Versions saved before 0.38.0rc2** are given who each piece is, once, when Home Assistant has started, so the
  protections above cover them too. Before, another light given a piece's entity ID was labelled into the function
  when such a version was made active.
- A delete whose answer never came keeps its copy when the thing is in fact gone.
- A read that fails during Check again, Put it back and the other engine commands is shown as a refusal instead of
  an unknown error.
- A switch, Put back, Make it again, a delete, Pause and Resume take turns across the whole home, not only within one
  function, so a snapshot put back can't cross a version being made active.
- Asked while Home Assistant is starting, a switch, Go back, Pause, `save_version` and `take_snapshot` wait until it
  has started instead of being refused.
- `functions_board.save_version` refuses a name the function already has a version by.
- Upgrading from 0.37.2 is now tested on the files that release wrote: its versions are made active, its snapshots
  put back and what its Pause turned off turned on again.
- **A light renamed since a version, its old entity ID given to another light, is never put in the function in its
  place.** Making the version active from Home Assistant is refused; on the board the renamed light rejoins the
  function where it is now, the other is left alone, and whatever names the old entity ID is held (renamed with
  nothing taking its place too, since it would point at nothing). The read-back checks each plain piece is back in
  the function, by who it is.
- **An automation made again from its copy comes back on if it was on**, whatever its `initial_state` says. Its on,
  off or value is set only once Home Assistant has loaded it (it waits a few seconds), never on something else given
  its entity ID meanwhile; if it isn't loaded in time the copy stays, and trying again finishes it. This was the
  backend test that failed now and then when moving an automation out of YAML.
- Saved checks changed by someone while a version is made active are left as they are, and the result says so.
- A switch that would delete is refused before it starts when the copies wouldn't fit by size, not only by count.
- Two pieces of work, one started from inside the other, are each covered by a snapshot of their own.
- Pause again after an automation was replaced by another under its entity ID remembers the new one, so Resume
  turns it back on.
- `make_version_active`'s dry run says what the switch itself would refuse for: no room for the
  auto-save, no room for the copies.
- A version that has an automation or script switched on, made active while Home Assistant's settings have it
  switched off, switches it back on and loads it before turning it on or off.
- **Making a version active never points it at something else given an entity ID since.** A light or other plain
  piece of the function is now saved with who it is, not only its entity ID: deleted and its entity ID given to a new
  one, the switch is refused from Home Assistant and, on the board, the new one is left out and whatever names it is
  held. Putting a snapshot back does the same. (Versions saved before this keep entity IDs only.)
- **Pause remembers who it turned off.** Resume no longer turns on an automation that was taken out of the function,
  turned off in the registry, or replaced by another one given its entity ID; one unavailable when Pause is turned
  off stays remembered, to be turned on when it's back.
- **On and off only** changes nothing else: it no longer saves first or notes the version as active, leaves an
  automation that's parked, taken out, turned off in the registry or gone as it is (and lists it), and its dry run
  answers only what it would turn on and off.
- **What's there now is saved first whenever a switch would lose it**: an automation turned on or off by hand since
  the last switch, or saved checks changed since, no longer pass for the version made active last. A review planned
  before the saved checks changed is planned again.
- **A deleted piece made again from its copy keeps the copy until all of it is back**: when its value or its off
  couldn't be put back, the copy stays (trying again only finishes the rest), and the result says what isn't back.
- Two pieces of work started at once (a switch and a snapshot put back) are each covered by a snapshot of their own.
- A switch that would delete something is refused before it starts when there's no room left to keep the copies.
- An auto-save no longer makes room by letting go of the version being switched to; with no room, the switch is
  refused before anything changes.
- **Go back** knows its version in the same write as the switch, is unavailable once that version is deleted, and a
  switch whose result couldn't be written says so.
- A device's replacement, picked once on the board, is used every time after without asking again, and a step that
  only names the replaced device is written too.
- The auto-save before a switch is said in the switch's own context, so an automation reacting to it can't switch the
  function back round.
- `make_version_active`'s dry run splits what the version doesn't have into what would be parked, taken out and
  deleted, and its answer lists entity IDs for what was parked and deleted.
- An automation or script of the function turned off in the registry is saved in a version with its config (read
  from its file); one not loaded just now refuses the save rather than being saved as missing.
- Putting a snapshot back restores a light's last label, and a function's saved checks that were empty then.
- A function's device is removed in the way Home Assistant asks now (the old way stops working in Home Assistant
  2027.8).
- **Make active:** the list of pieces the version doesn't have could collapse to nothing in a long dialog, leaving its
  heading with no rows under it.
- **Make active** listed a YAML piece's differences under "What will change", though YAML pieces are never changed.
- **Make active** could leave an automation off that the version has on (or on, that it has off) when the automation's
  config was changed by the same switch: Home Assistant puts a saved automation in the old one's place a moment later,
  and one turned on in that moment wasn't turned on. The switch now waits for what it saved to be what runs.

## 0.37.2 (2026-12-19)

### Fixed

- **A setting's value, undone.** If someone else set the value while the board was setting it (or its answer was lost
  and they set it after), Undo put the old value over theirs without asking. Undo now compares with what you asked for,
  and asks when it's different.
- **Deleting the integration with "Delete it"** while a version was being saved could bring the deleted versions back.
  Deleting now waits for a save in progress and refuses any after it.
- **Template Studio:** a save that finished after you'd opened the studio again (or left it) took you off the new one,
  back to the board. A save also takes less time to label its new helper.
- **Undo and Redo of deleting a function**, in several cases:
  - Undo gave the label and category back by entity ID, so after you renamed an automation and made another under its
    old ID, the other one got them. It now finds each by who it is, reads it again just before its label goes back on,
    and says when one is gone.
  - When an item couldn't come back, Undo said "Undone" and moved on, so the next Undo acted on an unrelated change.
    The function now comes back, the step stays in Undo, and Undo again puts back only what's missing, never over the
    function's checks or layout changed on another board in between.
  - Redo deleted a check saved on another board since the Undo (or while Redo ran). It now asks first, and one saved
    while it runs is kept: the function leaves the list, and Undo brings it back with it.
  - Redo with an item and nothing changed asked "changed since, somewhere else". The item Undo put back is no longer
    taken for something new.
  - A label or category delete that got no answer (the first delete, or Redo's) left the board and Home Assistant out
    of step. The board now reads it back: deleted, and it is an undo step like any other.

## 0.37.1 (2026-12-19)

### Fixed

- **Undo of deleting a function** said nothing when it couldn't put a label or category back (it ignored the error), and
  could leave a restored item with the old, deleted label ID beside the new one. It now stops and says so, and Undo
  again carries on; a restored item gets the label and categories under their new IDs.
- **Redo of deleting a function** took the label off anything given it since Undo. It now asks first.
- **Redo of an import** ran the import again, so it could label other pieces than the first time. It now does exactly
  what was undone.
- **Undo and Redo.** Turning an automation on or off from its box can now be undone. Redo after undoing "Make this a
  setting" always said the helper had been changed somewhere else; it now makes the helper again with its value and
  the function's label. Undoing a function's delete when the list of areas couldn't be read stopped part way, and Undo
  again made its label a second time; it now carries on from where it stopped.
- **Deleting several items at once** (a function with its items) refused a script that one of the automations being
  deleted calls when the script came first in the list. What another of them uses now waits for it, whatever the
  order.
- **The sandbox.** An answer typed as a plain value (a word, a number) was refused unless it was written as JSON; it
  is taken as typed. An action's data that can't be read now says why. If Home Assistant was slow to answer once, the
  sandbox decided until the page was reloaded that its templates needed a newer Home Assistant; it now asks again.
  Setting a date and time helper with a time like "7:05" gave a state Home Assistant never has ("7:05:00:").
- **Template Studio.** Every kind of helper it makes (a switch, a light, a cover and the rest) reopens in the studio
  as it was made; only sensors and binary sensors did, the others opened as Custom Jinja once the board had tidied its
  data. "Keep another entity's value" with no entity picked yet made a time sensor rather than waiting for one. A
  test Home Assistant doesn't allow in a limited template is now flagged, as filters and functions already were.
- **Replace.** Pins in a function's Edit panel and test buttons that named the old device by its ID kept the old one.
  A saved check that, once the old and new are one, would expect two different things of one automation's run (ran
  for one, stopped for the other) is now listed to settle by hand, as clashing states already were.
  With Node-RED's switch on, its flows are read for the scan even when no function has read them yet. Replacing in
  part with only the old one's labels ticked took a snapshot and said "0 places"; there is nothing to do.
- **Home health and Where used** didn't ask what a helper set up in YAML without a unique ID reads (such as a
  template sensor), so what only it reads could be listed as used by nothing.
- **History**, once its list was full, put a late, older run in and pushed it out again every few seconds.
- **Lists.** A row's icon and tags were no longer laid out beside its words since 0.37.0.
- **Edit.** A setup-flow helper's form was made again whenever the panel redrew, losing the field being typed in.
- **Sections.** A box added to a folded section stayed selected while hidden, and a folded section deleted left its
  boxes hidden until something redrew.
- A page such as Labels opened before any function was replaced by the first function after a change in Home
  Assistant's registries. The layout worker is stopped when the board is made again for another language.
- **Put back** says why when a helper it made again didn't show up as an entity in time. A config that couldn't be
  read at first and then differs from what was put back is said to differ, not to be unreadable.
- Removing a reference with the arrow editor no longer leaves an empty list behind (such as `entity_id: []`), which
  Home Assistant refuses.
- **Two boards open.** Another board's change to the functions list that arrived while this one was saving the list
  could be taken over this one's own and then shown as old. Several changes made at once now ask Home Assistant once
  whether the session's snapshot is kept.
- **The integration's own files.** A write that failed in an unusual way (not a disk error) could be counted as done,
  so a snapshot or version said "kept" without being on the disk. A snapshot taken while the board's data was being
  saved could hold part of each. Checks saved in the first moments after updating from a version before 0.14.0 could
  be lost while the older ones moved to their own file. A template dismissed from "not true in a while" is timed by
  Home Assistant's clock, as the rest of that list is. A deleted integration refuses the template watch's marks too.
- A slow template typed in Template Studio, looked at in Explain or worked out by the sandbox could stop all of Home
  Assistant until it was done. Each now has 3 seconds: Home Assistant tries it in the background first and refuses
  one that takes longer.
- The board's page downloads about a third of what it did (0.85 MB rather than 2.9 MB the first time and after each
  update): its files are sent compressed, as Home Assistant's own pages are.
- Home health could take one automation for another as turned off in the registry when an automation was added or
  removed while it was looking.
- Taking a snapshot of a large home no longer holds up Home Assistant while it's worked out.
- **Home health listed automations disabled in Home Assistant's settings as problems** (each "has no id", and their
  broken references and names counted too). They are read only so that what they use counts as used; they aren't
  looked over for problems, as before 0.37.1.
- **Right after Home Assistant restarts, Home no longer shows functions with problems that aren't there.** It counts
  once Home Assistant has finished starting (integrations still being set up have no entities or actions yet), and at
  once when it has.
- **"Something stopped part way through" could show while a change was still at work** (a new helper waited for while
  Home Assistant registers it). The board now waits for the action to finish.
- **A snapshot that couldn't be written could take older ones with it.** A new snapshot pushes the oldest out, and
  did so before it was written. If the disk then refused the write, the new one wasn't kept and the old ones were
  already gone (with "keep the last 1", the only one there was). The old ones now go only once the new one is on the
  disk. Deleting a snapshot, or keeping fewer, also says when it couldn't be written.
- **Saved versions are on the disk before the board says "saved".** They were written a second later. A version
  saved over an older one could also, if Home Assistant stopped between its two files, come back with the old name
  and fingerprint over the new contents; it is now always one or the other, whole. A save, a save over or a delete
  that can't be written says so and changes nothing.
- **Two people editing after a restart.** The board counts saves of the functions list and of each function's checks
  so that a board working from an older read is told. Those counts began again at zero with every restart, so a page
  left open across one could, rarely, write over what someone else had saved since. They are kept with what they
  count now.
- Two saved checks can no longer be stored under one id, and a saved version is checked more closely as it comes in.
- **Make active could write a saved automation over a different one.** A saved item was looked for by its entity ID
  first. If you had renamed the automation's entity ID and another automation had that ID since, the saved config was
  written over the other one. Saved items are now found by what they are (their ID inside Home Assistant); what has
  the old entity ID is treated as what it is, something added since. Pause's "as the version has them" follows a
  renamed automation the same way. Putting it in the function and turning it on or off go to it too; they went to
  whatever had its old entity ID. An automation set up in YAML with an `id` is found by that `id` too. Something added
  since that you chose to turn off, delete or take out of the function is read again just before: it is changed only
  while it is still the thing you reviewed, in the same functions, with the same config, used by nothing outside (a
  read that fails leaves it, where it used to be taken for "set up in YAML" and turned off).
- **An entity ID that's something else's now.** A helper deleted since comes back under a new entity ID when its old
  one is taken. Automations naming the old ID were saved all the same, pointing at the other thing. They are now left
  as they are, the review says so before you start, and the version isn't marked active. The same goes for an item
  that has a new entity ID since the version was saved: what names the old one is left as it is, in a template's
  `states.domain['object']` form too. Putting a snapshot back does the same for any entity renamed since, and holds
  what names a helper Home Assistant refused to update.
- **Make active, item by item.** Something that couldn't be put back (held, refused, changed since you reviewed it,
  or no answer) is no longer put in the function or turned on or off, and neither is anything of the version that
  names it. **Check again** calls a row done only once it has read it back as the version has it; a row held back
  stays held back. An automation that is unavailable now is turned on or off as the version has it (it was taken for
  off).
- **Putting a snapshot back: what a change needs goes with it.** Unticking a label left an automation that names it
  ticked, and it was saved naming a label that wasn't there. The two are now ticked together, the review says so, and
  a change whose prerequisite isn't put back is held back however it is handed over. The board's own layouts and checks
  follow a label that comes back under a new ID, and never drop what already has that ID. An entity's labels go back
  only with the labels it needs (its other settings still go back). Check again no longer calls done what is listed
  to do yourself.
- **Putting a snapshot back, in the right order.** Helpers are made again, and given their entity IDs, before the
  automations and scripts that name them (it was the other way round). If a label or helper can't be made again, what
  names it is held back and listed, not saved naming something that isn't there. A label that comes back under a new
  ID is also carried into automations that name it and are otherwise unchanged.
- A sensor and a binary sensor of one integration that share an ID are no longer taken for each other when a snapshot
  is put back.
- **A version is never saved, or made active, on a read that failed.** If Home Assistant didn't answer for one
  automation while a version was being saved, the version was saved without it. If it didn't answer while Make active
  was being drawn up, that automation was taken for "the same already", left alone, and the version marked active.
  Both now stop and say that Home Assistant couldn't be read.
- **Make active does what you reviewed, or asks again.** The list was drawn up when the dialog opened and carried out
  whenever you pressed the button. Everything is now read again at that moment: if anything changed in between, the
  list is drawn up again for another look and nothing is written, also when the version itself was saved over (if
  only which automations are on, or its layout). Each config is also written only over what the list was made on.
- **A version is marked active only when what it meant to put back is there.** Something Home Assistant accepted but
  never set up was passed over quietly. Each piece is now looked for and read back afterwards, those just written too:
  if one is missing, not as the version has it, not in the function, or not on or off as the version has it, the
  version isn't marked active and the result says which. An automation that does more than the version's (a
  condition added, another mode) isn't the version either. One made again under another name and given its entity
  ID back is switched under that ID.
- **Make active over a moved layout.** The board's layout is put back over the one you reviewed: moved after the
  review, the review is drawn up again; moved while it runs, it is left and said.
- **Deleting a version offered to delete the wrong thing.** What only the version had was looked for by its saved
  entity ID, so another automation that had that ID by now could be offered, and deleted if ticked. It is now the
  thing the version saved, judged on everything read at that moment (dashboards too); if not everything can be read,
  nothing is offered. What you tick is read again after a snapshot, just before it goes, and left if it is in a
  function, used or changed by then.
- **Whatever the board changed can be undone, also when the work stopped part way.** Undo was recorded once
  everything had gone well. A save whose answer never came, or the second of several writes refused, could leave a
  change made with no Undo for it (seen in Edit's save, Make this a setting, the builders, Replace, Template Studio,
  renaming a function and turning off a quiet automation). The step is now kept for whatever was changed, the message
  says what wasn't, and Undo is beside it.
- **Pause, Resume and "as the version has them" say what each automation did.** If Home Assistant refused half way,
  or one automation of a group didn't switch, the board could say Paused for automations still on, and the half that
  was done had no Undo. It now looks at each automation afterwards, says how many switched and which didn't, and Undo
  takes back exactly those that did.

- **In the sandbox, the amber "nothing here changes your home" note no longer lies over the list's Find row.** Over
  the list it is a strip of its own above it (seen on a phone).
- A button whose action stopped with an error just came back on, and nothing recorded it. It is now in the
  Diagnostics file (anonymised, as the rest) and the browser's console.

- **Nothing is called unused, or deleted as unshared, on a guess.** When Home Assistant keeps a helper's inner
  workings somewhere the integration doesn't know (an update can move them), its answer for that helper was "reads
  nothing". It now says it couldn't look, and Home health, the delete dialogs and Make active treat that as not
  known.
- **Replace looks at every helper, and lists what it couldn't read.** It asked about the first 500 helpers only, and
  an automation it couldn't read was either passed over or called "defined in YAML". Templates not true in a while
  asked about up to 5,000 sensors in one call, which Home Assistant refuses past 500.
- **Snapshots include automations and scripts switched off in Home Assistant's registry**, and a reply from Home
  Assistant that isn't what was asked for counts as a failed read. A change heard while a snapshot is being read
  makes it read once more.
- **A check you changed while another administrator deleted it** came back without a word. Your change still wins,
  and now you're told.

- **Templates not true in a while: a logbook with nothing for an automation's run isn't evidence.** It was taken for
  a quiet week. Such an automation is now judged only on what the integration watched.
- **Templates not true in a while, judged on what was watched.** A sensor on for weeks that went off a week ago was
  said to be "not true in a month" (only when it came on was kept). A template edited yesterday inherited months of
  quiet, and so did an automation turned back on. Time when Home Assistant was off or the integration wasn't set up
  counted as watched. A recorder that only had the last few days counted as a week. A dismissal outlived an edit or a
  new quiet spell, and stayed behind when its entity was removed. Each of these is fixed, and a row says how much of
  its window wasn't watched.

- **A replay from history uses only what the recorder shows.** Something first recorded after the start was made
  its starting state (an invented one), and its first change was dropped. An attribute that went away stayed. What
  the recorder had nothing on was reported as "the same". A saved check replayed in the sandbox took today's
  attributes where it had captured none. Each is fixed; the result says what wasn't recorded and that the replay is
  an approximation on your automations as they are now.
- **A saved check never passes on what it didn't hold.** A check that read a state it hadn't captured passed on your
  home's state now; one with a step or expectation this board doesn't know, or a value too long to keep, ran as if it
  were whole. Each is now unsure, and says why. A check saved from a run now also captures what the run read off the
  board (the sun a sun condition looks at), so it replays that as it was. A check with no steps or no expectations
  isn't stored. A state a condition read before the check itself set it counts as not captured too: that read was of
  your home now.
- **Replace and saved checks.** Replacing a with b in a check that already held both made it one, silently: b's
  starting state won and a's expectation moved onto b. Such a check is now left as it is and listed to record again.
- **"As saved" only when it is.** An automation added since the version and turned off was counted as the version
  having it off. It now makes the function **Partly on**; one added since and on is said beside "as saved" ("with
  1 new since").
- **An unavailable automation isn't counted as off.** It is left out of the count of automations off, said apart
  ("1 unavailable") beside the function's name and on its Home card, and left alone by Pause, Resume and the choices.
- **History's chain takes the cause at or before what it led to.** A run logged a fraction of a second after a change
  could be taken as its cause over the run before it. One logged after is taken only when there is no other, and the
  step says **probably**. Runs read for a function you had just left no longer land in the next one's History.
- **Where used says what it couldn't read.** When an automation, a dashboard, what a helper reads or Node-RED's flows
  couldn't be read, it says which, and doesn't say nothing uses it.
- **Explain's "Use its last run" says the values are as the run ended**: a variable a step set has its last value.
- **Edit's pins follow a changed step when it's saved, and everywhere.** Picking another entity in a step's editor
  moved its pins in the layout at once, before the change was saved, and only in the function open; presets naming
  its values kept the old step, and an Undo acted on whichever function was open. The pins are now shown following it
  and written with the save, in every function that pins it, presets included, and its Undo puts them all back. A
  step changed again while its save is on its way keeps that second change to save, its pins with it, also when Edit
  is closed before the save is done.
- **Two steps alike but for their area can each be pinned.** A step's areas, floors and labels (and the devices it
  targets) are part of what it is. A pin made before on such a step is moved to the step it still stands for alone.
- **A step's editor only changes the step with what it means.** An answer that wasn't a list was taken for the step
  deleted, and one from an editor already closed could reach the step now in its place. Both are ignored.
- **Template Studio keeps an action on an entity and an area as written.** Read as the entity alone, it was saved
  back without the area. A fraction of a second in a delay is kept too (1.5 s was saved as 1 s).
- **A layout the worker never finishes no longer holds every one after it.** After 90 seconds it is given up and big
  functions are laid out on the page.

- **Deleting, Undo and Redo do it to what you reviewed** (a third review of this release). Redo of a delete found the
  item by its entity ID, so after a rename it could delete another automation that had taken the old one; it now
  finds the item by what it is, asks if it changed since Undo, and **Redo anyway** never deletes anything else. A
  delete reads each item again just before: one edited since you opened the dialog is left (it was deleted, and Undo
  put back the copy from the dialog). An Undo Home Assistant refused said "Undone"; it now says what wasn't put back
  and stays to try again. Deleting part of a function looks again at what you ticked: a helper an automation you're
  keeping uses stays, and automations go before the helpers they use. A new change made while Undo was checking the
  step before could make Undo pop the new one; it now gives way.
- **Undo of something the board made** (a helper, a template helper) compared only whether it was there, so one
  renamed or edited elsewhere since was deleted without asking. It is now compared as it was made. A list Home
  Assistant couldn't give is no longer read as "gone" (Redo then made a second one). A template helper's settings
  saved with no answer back are read again, and kept as an Undo step when they were written.
- **"Only in this version"** looked through the board's own functions only: a version kept under a label the board no
  longer lists, or an automation turned off in Home Assistant's registry that would use the item, didn't stop it being
  offered for deletion. Both count now; one whose config can't be read means nothing is offered.
- **Putting a snapshot back**: an item renamed since whose old entity ID is another thing's was offered to delete as
  "added since" (unticked). It is listed to look at instead. A config naming a helper renamed since could be saved
  with the old ID when the snapshot of now held the helper's own entry; it is held either way.
- **Putting a snapshot back** wrote over an edit someone made while it ran (it checked once, at the start): each item
  is read again just before it is written, and one changed since is left and listed. Each one written is read back
  too; one Home Assistant answered but didn't keep is listed as not done, not counted in "Put back".
- **Turning some automations on and others off** (Partly on, as a version has them): a lost answer to the first half
  skipped the second and still said done. Both halves are sent, and it says done only when each one is as asked.
- **Replace that changed only the board's own layout** kept no Undo step, so its message's Undo undid the change
  before it. It is a step of its own now, and a message's Undo undoes only its own change, while it is the last.
- **Two people, or an older board, and what is saved.** A save made while another board's change to the functions list
  or a function's checks was being merged in could take that change out again on the next save; it now keeps both.
  An older Save over (a dialog opened before someone else saved over the same version) is refused instead of writing
  over theirs, and a Save writes its description and "made from this" with it, on the disk before it answers (a
  rename too). Versions saved by this release are kept where 0.37.0 looks for them, so going back to it and renaming
  one there no longer loses its snapshot.
- **Kept data that isn't quite right.** One damaged saved check (an ID that is a list) stopped the integration
  starting; it is set aside now and its neighbours stay. Checks moved out of an old layout are written to their own
  file before they leave the layout (refused or too big, they were gone), two under one ID are both kept, and a list
  holding both old and new kinds of saved version keeps both. A snapshot being written is no longer shown before it
  is kept, and the snapshot taken on opening the board is looked for before it stands for your first change (deleted
  on another board, it stood for nothing).
- **What the board tells you depends on what it saw.** A saved check whose outcome hung on something it didn't
  capture (a light it toggles, a counter, a trigger's "from") passed or failed on how your home is now; it is run a
  second time with that turned the other way, and says it's unsure when the outcome changes. A replay from history
  lost an automation's run when its first recorded row came part way through, and then called an empty replay "the
  same"; agreeing with what was recorded only part way is now said as that. What a function changes starts unknown
  when the recorder has nothing on it. A trigger or step turned off no longer makes a conflict. Replace says when a
  scene's config or the list of dashboards couldn't be read. A saved check with a damaged time is said for that
  check alone (it stopped every check after it).
- **Releasing by hand from `main`** now needs Validate to have passed on that commit, as from a branch.
- **Template Studio** could give a new helper's label and spec to an older sensor of the same name when Home Assistant
  registered the new one late. It now waits for the entity the new helper's own setup made, and says so.
- **Undo anyway** acts only on the step it was offered for. If another change was made while Undo was checking, or after
  the message came up, it now does nothing and says so. Before, it undid whatever was the last change by then,
  without checking that one.
- **Putting a snapshot back no longer writes over an automation, script or scene someone made again meanwhile.** One
  that was gone when you reviewed is made again only if it is still gone. If it can't tell, nothing is written.
- **A helper's settings changed by someone else just as you saved yours** (answered or not) no longer let Undo put the
  old settings over theirs, including a field your save left empty that they filled in: Undo asks first.
- **Undo of a delete that couldn't put back the labels** (or categories, name, area) no longer says "Undone". It says
  what is missing, and Undo again puts back only those, without making the automation a second time. Undo again asks
  if the automation was changed in between, never clears a name, icon or area someone set meanwhile, and Redo then
  asks before deleting anything changed since Undo made it. It also covers Home Assistant registering the automation
  too late for its labels to go back on.
- **Redo of a delete no longer deletes an automation, script, scene or helper someone changed while Undo was still
  bringing it back.** What Redo compares with is what Undo sent, not what it read back afterwards.
- **Putting a snapshot back with a label made again under a new ID** no longer reports the automations that name it
  as not put back: it reads them back against what it wrote.
- **Save over a version**: if the disk refuses the copy an older version of Functions Board reads, the save is undone
  and says it wasn't saved. If even that is refused, it says so and asks you to restart before going back to an older
  board. Coming back from 0.37.0 after that, the version opens with its own contents.
- **Checks kept in a layout from before 0.14** are no longer dropped when the function already has checks of its own
  (a backup put back): the ones not there yet are added, once.
- **A saved check whose trigger depends on a state it didn't capture** (a "from", a number crossing a line, a state set
  to what it may be already) is unsure, whatever that state is now. Trying one other value missed most of them.
- **A replay from history** no longer takes a run or a change within the first second for how things were at the
  start: it is replayed as a change, and the start is not known.

### Changed

**Hardening after an outside audit of 0.37.0.** Nothing new to learn: what was there works as it says, in the cases
where it didn't. Changes are made to the right thing, recoveries put back what they say they do, Undo is kept whenever
something may have changed, and what the board tells you (templates not true in a while, a replay from history, a
saved check, which automations are on, what uses something) says what it couldn't see. Two additions:
**Replace in part** (Choose places…) and a fresh snapshot before every big change.
- **One way to undo.** Every change the board makes to Home Assistant now goes through the same undo machinery, which
  reads before it writes, checks before each Undo or Redo, carries on from where an Undo stopped, and follows a label or
  category made again under a new ID. Before, making, importing and deleting functions, adding and removing pieces, a
  setting's value, and the labels of things made by Make this a setting, Template Studio and the builders each wrote
  their own Undo. About half of the Undo bugs found in this release were in those copies.
- HACS offers the board from Home Assistant 2026.11.1, the oldest version it is tested on (it said 2026.11.0).
- **Putting a snapshot back, or making a version active, in part.** When something can't be done the result is a list
  you can read, copy and check again, under Not done, Not known (no answer came), Held back, Left as they are and
  Done. It was a message naming the first three, gone in a few seconds.
- **A snapshot of how things are, before any big change.** Making a version active, Replace, deleting a function with
  its items, and merging or deleting a label take one first (unless the newest is already of now), and say when.
  Before, the snapshot from the session's first change stood for them, and putting it back undid everything since.
- Making a version active says what "used elsewhere" was judged on (dashboards aren't looked at there).

### Added

- **When this integration is deleted**, in the integration's **Configure**: keep the board's own data (the default:
  adding the integration again picks up where you left off) or delete it along with the integration (its list of
  functions and their layouts, saved checks, versions and snapshots, and the copy of its page files). Home Assistant
  doesn't let an integration ask as it's deleted, so it's set beforehand. Once the integration is deleted, a board page
  left open can't change the board's data any more.

- **Replace in part: Choose places…** Every place is still changed by default. **Choose places…** lists each place
  every item uses the old entity or device (which trigger, condition or action, and what of it), to leave some naming
  the old one, for a device that takes over part of another's work. In part, the board's layouts, saved checks and
  the old one's labels are left as they are, since it is still in use. A choice that would make two entries one (a
  scene's two entities, with different settings) is refused, and said. Replace changes the board's layouts and saved
  checks as they are when it writes (a box moved or a check added on another board meanwhile is kept), and its Undo
  takes back only what is still as it left it.
- **A fresh snapshot in a long session.** A change made once the session's snapshot is over half an hour old, with
  anything changed since, takes a new one first. The snapshot a big change counts on must still be kept: one deleted
  (here or on another board) or let go to make room is taken again, also for ordinary changes, and one that was heard
  to change while it was being looked up doesn't stand.
- **Contrast themes.** With Windows' forced colors, what's selected (a box, a row, a lens, a choice, a tab) is marked
  by an outline, since the theme takes away the backgrounds and shadows that marked it.

## 0.37.0 (2026-12-17)

**The board, rebuilt around how it is used.** Nothing changes in what it does to your home: a function is still a
label, your automations are still Home Assistant's, and every change still goes through Home Assistant's own APIs with
Undo and a snapshot. What changes is where everything is. Coming from 0.36:

- **It opens on Home**: a card for each function with what needs you first, what's worth a look across the whole
  home, and the automations and scripts no function has yet.
- **The tools are pages** with addresses of their own (Home health, Labels, Snapshots, Replace, Sort into functions,
  Template Studio), in the left column. The browser's Back works.
- **A function is a board or a list.** The list is what a phone opens on.
- **Four lenses in the toolbar: Now, History, Sandbox, Versions.** Runs, Debug and Why? are History, on one timeline.
- **Selecting a piece opens its panel**: Overview, Edit, History, Uses. The bar that floated on a box is gone.
- **Edit** (it was Tune) changes values in place and opens any step in Home Assistant's own editor, right there.
- **The sandbox** asks one thing at a time, and on a phone leaves the board in sight.
- **Versions remember which automations are on.** Pause, Resume and **Partly on** go by that.
- **Home health** also finds templates that haven't been true in a week or a month.

Restart Home Assistant after updating. Everything below is the detail, newest first.

### Added
- **Sandbox: move a number over time.** A sensor or number goes to a value over 10 minutes to 12 hours, in ten steps
  with the clock moving, so a threshold automation can be rehearsed.
- **Sandbox: a run in History, tried again.** A run picked in History has Try again in sandbox: it opens as your home
  was a minute before, and replays what really changed after.
- **Partly on.** The toolbar's button no longer offers Resume whenever some automations are off. **Resume** shows only
  while the board's own Pause holds (what it turned off is all still off). **Pause** shows while everything is on, or
  on and off as the version the function was last saved as or made from has it. Anything else is **Partly on** (or
  **All off**): the button opens the choices, each one step for Undo: turn on the ones that are off, on and off as the
  saved version has them, turn back on what Pause turned off, pause the ones that are on, or save this as a version.
- **Versions remember which automations are on.** **Make active** turns them on and off as the version has them (listed
  in its dialog first), and **Compare** says "Turned on" or "Turned off". A version saved before this doesn't say, so
  nothing is switched for it. The count beside the function's name says "as saved" when the automations are as the
  version has them.
- **The function's Edit: Hide suggestions.** The values the board suggests from the other parts can be hidden, leaving
  only what you pinned. Kept for you, for that function.
- **Explain: what a template needs from a run.** A template that reads `trigger`, `this`, a value that came in or a
  script's fields no longer shows a red "undefined". Explain says it has a value only while it runs, and gives it one:
  **Use its last run** takes the values from the newest run Home Assistant kept for that automation or script, and
  **Type them** takes values you write. The template and each step are then worked out with them.
- **Explain: What if…** Try each entity a template reads as unavailable, one at a time, or one entity in a state you
  type, and see what the template gives. Home Assistant works it out; nothing in your home changes.
- **Template Studio: Explain beside Custom Jinja.** As you type: the sentence, each step's value, what it needs from a
  run, What if, and the traps with fixes that change your template. The availability template is checked too.
- **Template Studio: Home Assistant's own editor and pickers.** Templates are written in Home Assistant's template
  editor (colors, entity names as you type, find, full screen), in Custom Jinja and in Explain. Entities, labels,
  areas, floors and a state to compare with are picked in Home Assistant's pickers. A trigger-based helper's triggers
  are Home Assistant's trigger editor, and an action can be Home Assistant's action editor (**More steps…**).
- **Template Studio says when Home Assistant has a helper made for the goal** (a Group, "Combine the state of several
  sensors", a Threshold), with the way to set one up.
- **Template Studio: back from Custom Jinja to the questions** reads your template into answers when it is one they
  make; one they can't make is kept under Custom Jinja, and the studio says so. It used to show the template from
  before your changes without a word.
- **A template helper's Edit tab** has **Edit in Template Studio** and **Explain** above Home Assistant's form.
- **Explain catches four more traps**, each proven against Home Assistant itself: an attribute in a sum or compared
  with a number (`state_attr('light.porch', 'brightness') / 255` stops whenever the light is off), `default(0)` after
  `state_attr` (it does nothing for none), `map('float')` with no default, and a note that `last_changed` starts again
  when Home Assistant restarts. The first three have a one-click fix. Home health's Templates tab lists the first and
  third across the whole home.
- **Template Studio keeps what you haven't saved.** Leave for another page, or go Back, and the template you were
  making is there when you return, with Start over to clear it.
- **Edit: a helper set up through a form opens as Home Assistant's own options form.** A template, a group, a
  min/max, a threshold, a derivative, a utility meter and the like now have an Edit tab: the same fields and words as
  Settings → Helpers → Options, in the panel. Opening it changes nothing; Save answers that form, as one step for
  Undo.
- **Edit: a blueprint automation says what it does, and Take control.** Under its inputs is **What it does**: the
  blueprint filled in with the inputs as they are now, by Home Assistant, as sentences. **Take control…** makes it an
  automation of its own, as Home Assistant's own editor offers, so every step can then be changed here. Unlike there,
  Undo puts the blueprint back.
- **Edit: drag a step** by its grip among the steps beside it.
- **Edit: a script's icon and a helper's icon**, with Home Assistant's own icon picker.
- **Edit: any step, in Home Assistant's own editor, where the step is.** What was Tune is now **Edit**, and it is no
  longer only for values. Each step of an automation or script still reads as a sentence with its numbers and times
  to change in place; the arrow at its start opens it **as Home Assistant's own editor for that step**, in the panel:
  the same pickers for entities, devices and states, the same fields and choices as in Settings → Automations. Pick
  another light, change a condition, edit a choose with the steps inside it. Opening a step changes nothing; what you
  do in it is your unsaved change, with Review, Try in sandbox, Save, the snapshot and Undo as before. Steps you
  didn't open are saved exactly as they were read.
- **Add, move, duplicate and delete steps.** Under When, Only if and Then is Home Assistant's own **Add** button (its
  dialog picks the kind of step). A step's menu has Move up, Move down, Duplicate and Delete. Review lists steps added
  and removed in the words Versions compares with.
- **Pin a whole step to the function's Edit.** A pinned step is a module in the function's own panel: its sentence
  with its values, and it opens to Home Assistant's editor right there, so a device can be picked or a condition
  changed from the function's panel. A pin follows its step when you change what the step is.
- **Find, and drag into order.** The function's Edit has a **Find** box: type to list every step and value in the
  function that matches, and pin from the results. What's pinned is dragged into order by its grip (Arrange keeps the
  arrows, names, groups and links).
- **How many automations are off.** A function with some of its automations turned off says so in plain numbers: "3 of
  10 automations off" on its Home card and beside its name on its board, where a click lists which ones and goes to
  the one you pick. It is a count, not a warning, and it is never called paused: "Paused" is only the board's own
  Pause while it is still in effect.
- **A box's Edit (called Tune until now), History and Where used are tabs of one panel**, with a new **Overview** first: what the box is and
  does, in words. For an automation that is what starts it, what it checks and what it then does, its last run with
  its trace a click away, what it's wired to, and its problems. A box has the tabs that fit it. While a box's History
  tab shows, the toolbar's lens stays on Now.
- **The function has a panel of its own: Edit, Problems and Checks as tabs** under the function's name. Edit in the
  toolbar and the problems chip open it; the tabs carry the number of problems and of saved checks.
- **A Checks tab**: the function's saved checks in one list, each with how it does on the function as it is now
  (passes, fails with what it expected and found, or couldn't be told), **Run** and **Replay** beside it and edit,
  share and delete in its menu. Until now saved checks were listed only inside the sandbox.

- **On a phone the panel is a sheet.** Tap a row or a box and its panel comes up two thirds of the screen high, with
  what you tapped still in sight above it; tap another row and the panel moves to it. The grip at its top goes to the
  whole screen and back (a tap, Enter, or a drag up), and dragged far down it closes. The function's own panel is a
  sheet too. The lenses and Home Assistant's editor still fill the screen.
- **A function as a list.** **Board | List**, beside a function's name, switches between the boxes and arrows and the
  same pieces as rows: inputs, logic, what's in the middle, outputs, what isn't wired, and what's related. Each row
  has the piece's state, what it's wired to in a sentence, and its first problem. Select a row and its panel opens
  beside the list, as a selected box's does. Find and four orders (by what it does, by name, problems first,
  newest first). It works with the keyboard and a screen reader.
- **A phone opens a function as its list**, which reads better there than a graph you pan. Board is one tap away,
  and the choice is remembered separately for a phone, a wide screen and a dashboard card (which stays on Board).
- **Templates not true in a while**, in Home health's Templates tab and in a function's Problems: a template binary
  sensor that hasn't been on, or an automation no template trigger has started, in a week and again in a month. It's
  an observation, not an error, so each can be dismissed: at a week until it has been a month, at a month until its
  template is edited. Dismissals are shared. The week is read from what Home Assistant already keeps; for the month
  the integration now listens and keeps when each was last true (entity IDs and times, in its own storage; it changes
  nothing). The month counts from this version on. Restart Home Assistant after updating for this part to show.

### Changed
- **The sandbox's panel is one thing at a time.** Pick what to do (change a state, press a button, send an event, run,
  replay…) and its row is shown, with the clock under it; it was ten rows in five folding sections. **All controls**
  shows the whole form as before, and is remembered. The panel is narrower, so the board beside it is larger.
- **The sandbox on a phone** is a sheet with the board and the bar of its steps in sight above it, in two views: Do
  and See. Replay, Back to before this and the lit path could not be reached on a phone before.
- **A phone's header is two clean rows**: the function's name and its menu, then the counts at the left with
  Board | List, Undo and Redo at the right. Before, the counts wrapped under the name and the buttons beside it sat
  between its two lines, at four different heights. The count of automations off is shorter there ("1 of 4 off"), and
  the list's Find, its order and the ? are one line (the ? had a line of its own).
- Sandbox: a row picked opens what started its run under the row, in words ("Started by Garage Door: closed → open"),
  with the variables folded; it opened over the list. An action's row reads in words, with its id in small print.
- Sandbox: the clock says how far it has moved. The explaining paragraph is under the ⓘ only. A device's delay is
  asked only when it answers late. A long list of entities has a Find field.
- Sandbox: Whole home starts again, as it must, and now does what you had done again. Start over and Close keep the
  session's steps, and the next sandbox offers to do them again.
- Snapshots: a snapshot taken before a change says which function was open.
- Replace says that an id is replaced inside a message's words too.
- **Versions: a row is one line.** Show on the board, Compare, Try in sandbox and Make active; rename, download and
  delete are under ⋮. Each row says how it differs from now. Save on the active version is off until something has
  changed, and the row says when only which automations are on differs, with the way back.
- **A saved version's tab and its sandbox show automations on and off as the version has them**, not as they are now.
- **Snapshots: Put back is shorter and says more.** Rows alike are one line with one tick (one import was eighteen
  cards). A row names the piece and what changed (its labels, its name, where it is filed), and a category says what
  it files. The button that opens it reads "What changed since…".
- **Replace, kept to one function, says what else uses it outside** that function, with Replace in the whole home
  instead.
- Labels: Home Assistant's Labels page is a link at the top of the list.
- A piece's line in the list and on Home reads "Triggered by …" and "Triggers …" (it read "Set off by", which could be taken
  for what turned it off).
- **Edit: one pin on every line, at its right edge.** The pins used to sit inside the sentence after each value, and a
  step's own pin was in its menu. Now each line has one pin, the last thing on it: it pins the line's value, or the step
  when the line has no value; a line with more than one value lists what it has to pin. An open step's pin is at the
  right of its foot.
- Template Studio's goals are in four short lists, by what you get. On a phone, Explain puts the sentence and the value
  before the traps.
- **Custom Jinja's result type follows the template.** A template that gives true or false is "On or off", a number is
  "A number", until you pick a type yourself. It was always Text.
- Explain says `is_state('x', ['open', 'opening'])` as "is one of", and no longer puts one function's description in
  the middle of another's.
- **Edit: the name, description and run mode are always there**, under **Settings** after the steps. They were behind
  "Add a value not listed". With Queued or Parallel, how many runs at once is there to set (Home Assistant's 10
  unless you set another).
- **Open in Home Assistant** reads **Home Assistant** on the button (it says the whole of it to a screen reader and on
  hover), so a box's actions fit on one line. A helper that has an Edit tab has the same button in place of its old
  Edit, and a double-click on it opens the board's Edit.
- A blueprint's input shown with Home Assistant's own picker is kept while you work (it was made again at every
  redraw), and what the picker says before you touch it is not taken as a change: an input that is a list of actions
  fills in defaults when it opens.
- **Edit and Open in Home Assistant.** The button that opens Home Assistant's editor for the whole automation is now
  **Open in Home Assistant** (its icon alone on a phone), and is no longer the panel's main button. Double-click or
  Enter on an automation or script opens the board's own Edit. A script a builder made still opens its builder.
- A blueprint automation's inputs with a list or a mapping (its actions, say) are handed to Home Assistant's picker as
  a copy. Home Assistant's action editor changes what it is handed in place, which could make Save say "Changed
  somewhere else since" on an automation nobody had touched.
- **Home on a phone shows every function.** The cards are all there and the page scrolls; "Show all N functions" is
  gone.
- **Under the hood: the board's parts say what they offer each other.** One file (`lib/registry.js`) is the map of
  the board's code: what each part offers the others, and a log, written from the code, of what each uses. The tests
  hold the code to it, so a new dependency between two parts is a visible line in a change. Nothing changes on
  screen, and the browser never loads the file.
- **Under the hood: each part of the board plugs itself in.** What a part's buttons do, the state it keeps, the fields
  it listens to and its pages now live in that part's own file; the core no longer lists them (about 500 lines moved
  out of it). Nothing changes on screen.
- **Edit reads as what the automation does.** An automation's or script's Edit is now its steps as sentences under
  **When**, **Only if** and **Then**, with a control in the sentence wherever there is a number or a time: "Porch motion
  has been off for [3 min]", "Porch brightness is below [30] lx", "Between [5:30 PM] and [11:30 PM]", "Wait [2 min]".
  It replaces the list of values under words such as *For*, *Below* and *Brightness pct*, the "values worth tuning" it
  picked in file order, and the folded "More values" and "What it does".
- **Units, and one field for a duration.** A value's unit is said after it where it's known (the sensor's own on a
  threshold, % on a percentage, s on a fade, K on a color temperature). A duration is one number and its unit (s, min
  or h) rather than always hours, minutes and seconds; one that needs all three keeps them. A time of day is set to the
  minute unless it has seconds.
- **Edit offers numbers and times; everything else is one click away.** A state a trigger waits for, a text an action
  sends, the automation's name, description and run mode are no longer in the list. **Add a value not listed…** at the
  foot lists them, each said by its step; picked, its control appears where it belongs, and a pin keeps it there.
- **A pin after each value**, pressed to pin it and again to unpin it, where the value is. A component's Configure
  screen is gone. Two steps exactly alike can't be told apart, and their pins say so.
- **A step's menu (⋮)** holds what's used less often: switch the step off or on (a step that is off says **Off**),
  explain its template, replace something missing, make a value a setting or fixed again. Every step no longer carries
  a switch.
- **The function's Edit is never empty.** Under what you pinned it shows each other part's **main values**, four at
  most, each with a pin: how long first (what the automation does, then what starts it, then what it checks), then
  thresholds, times of day, levels and other numbers. **All its values** beside a part's name opens that part's own
  Edit. A pinned value is shown in its step's sentence.
- **Arrange** (was Configure) lays out the function's pinned values. It names each by its sentence with the value
  marked ("Wait [2 min]", "Between 17:30 and [23:30]") rather than by a YAML word, and its Add values lists every value
  of a part, listed or not.
- Edit (the tab) no longer repeats the panel's own buttons.
- **The sandbox's saved checks are a tab of their own**, beside Timeline, States, Explore and Coverage, with their
  number on it and the same list as the function's Checks tab. They were a block pinned over the timeline. **Save as a
  check** is beside **Undo** once you've done something, and at the top of the tab.
- **On a phone the sandbox leaves the timeline most of the screen**: its explanation is behind the **i** button and its
  controls take about a third.
- **What stays put now looks it**: wherever a head, a row of tabs or a foot stays in place while a list scrolls under
  it, it has a solid ground and casts a soft edge onto the list.
- **Sort into functions (the import) is back in the left column**, always there. It had been reachable only from Home
  while something was unsorted, and from a function's Add menu.
- **A big function no longer freezes the page.** A function with over a hundred boxes and arrows is laid out beside the
  page, not on it: opening it, Auto-arrange, switching direction and the Layout → Show switches say **Laying out a big
  function…** while the toolbar, the list and the board keep answering, and what was on the board stays until the new
  layout is in. Dragging a box in a big function is smooth: the arrows dim, and are drawn again when their new routes
  are in. A usual function is laid out at once, as ever.
- **Nothing is laid out twice.** For every function, a layout and its arrows' routes are kept while the page is open by
  what they were worked out from. Going back to a function opened earlier, or drawing one again after a change that
  moves nothing, is immediate. Before, each was worked out again every time.
- The three switches in Layout → Show (bundles, lookup tables, connectors) stay as they are, kept per function.
- **Selecting a box opens the panel on it, and the bar that floated over the box is gone.** The box's actions are at
  the top of the panel: Open in Home Assistant, Turn off or Test where it has them, and the rest under **⋯ More**. Edit
  and Runs are the panel's tabs now, and Where used is its **Uses** tab. Select another box and the panel moves to it, on the tab you
  last used for that kind of piece; let go of the selection and it closes. A lens, Home Assistant's editor and Edit
  with unsaved changes keep the panel as it is. The same in the list: a selected row opens the panel instead of
  growing a row of buttons. Under a lens (History, Sandbox, Versions) the selected box's actions are a row at the top
  of the lens; in the Sandbox they are its sandbox actions.
- Home Assistant's own history of an entity moved from the box's bar to **More → History in Home Assistant**.
- **Escape** with a box selected and its panel open clears the selection and closes the panel in one press.
- **The toolbar has lenses: Now, History, Sandbox, Versions.** They take the place of Runs, Debug, Sandbox and
  Versions, and say what the board is showing of the function. Press one to open it; press it again, or **Now**, to go
  back to the board as it is. **Edit** stays a button of its own.
- **Runs and Debug are one list: History.** What ran and what changed, newest first, with what caused each step. It
  follows along live while it's open, with a **Pause** so the list holds still while you read. Its **Runs** tab also
  lists the earlier runs Home Assistant still keeps, however old. A box's **History** tab is History on that one
  piece. A run's row says when it started, what ran and how it ended, and what started it under that.
- **A row you pick can be stepped back from.** The arrows over the list go back along what led to it, showing each
  moment on the board at once, and **Why? Follow it further back** carries on across functions as far as the logbook
  goes. Why? has a way back to History as you left it.
- **Test buttons belong to the sandbox.** Under the Sandbox lens a test button acts on the sandbox, at once. Anywhere
  else it asks first, every time: **Try in the sandbox**, which opens the sandbox and does it there, or **Run for
  real**. The Test dialog has the same two buttons. Before, the board warned once per session and after that a click
  ran the test in your home. Trying a test in the sandbox works in Organize only too.
- **Why? is something you step through.** What caused a change is a list of steps with the change itself picked.
  **Step back** goes to what caused it, and on to where it began; the board shows that moment, with what led to the
  step lit and nothing after it. A step's trace and its function are under it while it's picked.
- **The sandbox's steps go by the same step bar**: first, back, forward and last, where it had back and forward. Its
  log is drawn by the same rows as History and Why?, colored as before.
- **In the List, a moment picked marks the rows that led to it** and fades the rest, for a row of History, a step
  of the sandbox or Why?. The bar that names what's lit no longer covers the last rows.
- **The board opens on Home.** A card for each function: what's in it, when it last ran, and one tag when it needs
  you (a problem, or paused). The ones that need you come first. A click opens the function. A link or bookmark to a
  function still opens that function.
- **The left column is navigation.** Home, Home health, Labels, Snapshots, Replace and Template Studio are at the top,
  then your functions, with the mode and Help at the foot. The Tools block is gone.
- **The browser's Back and Forward work** between Home and your functions.
- **Home health is a page.** Its sections are tabs with their counts, each with an address of its own, so a link can
  point at "Home health, conflicts". On a phone the tabs are one list to pick from. Choosing Home health again while
  it shows looks again.
- **Home's "Worth a look"** has Home health's counts, each a way into its section, and the last Check every function.
  Home looks at the whole home by itself a moment after it opens; template traps and attributes, which take longer,
  are counted once Home health has been opened.
- **A function's card says how its saved checks did** in the last Check every function.
- **Home lists what no function has yet**: your automations and scripts without a function, each saying what it's
  wired to. A function is suggested only when the automation's own configuration is wired to a piece of it (never
  from a name), and every row has **Add to…** for any function. Adding is the function's label, on it and on the
  helpers and scenes only it uses, as one Undo step. New automations appear there by themselves.
- **The import manager is a page, Sort into functions**, opened from Home ("Sort them into functions") and from a
  function's Add menu. It has left the left column. Its groups come under headings (what goes with a function you
  have, new groups, what's on the board), and "Merge into" on a row is "Add to".
- **On a narrow board Home shows four cards** and offers the rest.
- **Template Studio is a page.** What you're making stays while it shows: Explain opens over it, and Back to the
  builder is the studio exactly as you left it (it used to be made again from a copy). Saving puts you on the board of
  the function the helper went into; opened from a function, the browser's Back is that function.
- **Labels, Snapshots and Replace are pages** where they were dialogs. A label, its merge and its delete, and a
  snapshot being put back, each have an address, so Back goes up one view and a reload stays where you were. Replace
  keeps what you've picked while its page shows, and puts you back on the function's board when it's done.

- **On a phone, Sort into functions wraps a group's row** where it ran off the side.
- **Home has a help link**, and the documentation has a page for it. The documentation now says where everything is
  in the left column.
- **Organize only** in a function's header is its icon alone on a board narrower than about 1250 px (its words stay
  in the left column's foot and in its tooltip), to make room for the new switch.

### Fixed
- **Sandbox: a tab picked while it was still starting did nothing.** On a large or slow home the start takes a moment,
  and the tabs looked dead for that long. The tab picked then is the one it opens on.
- **Edit: a value changed while a save was on its way was taken for saved**, though it was never written (the snapshot
  before a session's first change can take seconds in a large home). It stays a change to save.
- **Templates not true in a while: times kept for months could be lost to a slow start.** A template sensor or an
  automation set up in YAML without an ID was let go when Home Assistant looked before it had loaded. It looks once
  Home Assistant has started.
- Template Studio: Custom Jinja's list of functions is this Home Assistant's own (on the oldest supported one it offered
  functions that one doesn't have).
- Template Studio reads back a template with a set's attribute, an attribute among several things, or a path into a
  value (it stayed under Custom Jinja).
- A saved version's tabs stayed on screen over other pages (Labels, Snapshots), and on a phone lay over the Versions
  panel.
- On a phone the count of automations off ran off the edge of the header.
- Make active listed an automation that is only switched on or off as "the same already" too.
- The sandbox's States tab said "idle · was idle" for a piece whose attributes changed; it says how many did.
- Merging a function's label away is refused; its picker is off now too.
- **The keyboard's focus was lost when Edit opened from a box** (Enter, or a double-click) and the automation's config
  had to be read first, which is the usual case. The focus now stays on the panel's title, so Tab goes on from there.
- **A new automation or script could be read as having no config for up to a minute**, when the board saw it in Home
  Assistant's registry a moment before it had a state: its arrows were missing, and Versions' Make active said it
  couldn't be read. Its config is asked again as soon as its state is there.
- **Home: an automation made while Home was still reading the others** was left out of "Not in any function yet" for up
  to ten minutes. Home looks again when that read is done.
- Edit: pointing at a step lights the box it names also when that box was drawn after the panel.
- **Template Studio: editing an automation's template from Explain didn't save.** It said the template had changed
  since you picked it. Opened from Home health or Edit on one template of several, it also had the automation's first
  template selected to replace. The right one is selected now and saves at once.
- **Template Studio: Try in sandbox threw the template away.** The sandbox now has a back arrow to the studio, as you
  left it.
- **Template Studio: renaming a helper did nothing.** A new name is saved with Update, with Undo.
- **Template Studio on a phone: the live value scrolled away** with the questions. It stays at the top again, as one
  slim line.
- **Template Studio: an attribute with a space, a hyphen or an accented letter couldn't be read** ("Battery Level",
  "last-seen"): the choice snapped back to the state, and in "Several things at once" the row vanished. The same for a
  key inside an attribute.
- Template Studio: the page scrolled into empty space under the questions on a wide screen; a failed save wasn't in
  the error color and called an automation a "Template helper"; labels sat above their checkboxes; Custom Jinja's
  "Things to look at" had lost their boxes and colors.
- **An MQTT trigger saved by Home Assistant 2026.12's editor lost its arrow.** That editor writes the trigger's topic
  and payload under `options`, where older ones wrote them on the trigger itself (Home Assistant runs both). The board
  read only the older place, so such a trigger had no arrow from its topic's box, the sandbox didn't start it from a
  message, and Compare called it a different trigger. Both forms are read now. The sandbox is held to Home
  Assistant's own core on it.
- **On a phone the header ran off the screen's edge**: Board | List and Undo, Redo were pushed out of sight by the Home
  Assistant app's menu button or a long name. They now go on a line of their own under the name when there isn't room.
- **Home health strung a row down the page a letter at a time** once it had read everything: a row with a long button
  left its words no room. A row's words now always keep their room, everywhere; its buttons go under them when needed.
- **A function was called Paused when it wasn't**: Home said so for any function the board's Pause had ever been used
  on and not resumed, even with its automations on again. Paused now means the board's own Pause turned automations off
  and they are all still off.
- **A note in the debugger's list ("Recording again") could sit under the row after it.** Notes take their own line.
- **On a phone, the bar that names what's lit no longer sits on top of the drawer.** It waits under the drawer and is
  there when the drawer closes.
- **A reload on a page opened Home.** Opened at a page's own address (Home health, say), the board now shows that
  page.
- **Home health's "Last checked" said a day in the year 58924.** The run's time was read as seconds where it is kept
  in milliseconds.

### Privacy
- The board now starts one worker: its own code, served by your Home Assistant beside the rest of the board. It is
  handed boxes' sizes and arrows and hands back places; it sees nothing else and reaches nothing. The checks that hold
  the board to "no network code" now also hold the worker, and everything it loads, to that.

## 0.36.12 (2026-12-14)

### Changed
- **Replace changes everything or nothing when something was edited since the scan.** Before, an automation, script,
  scene or helper edited elsewhere after the scan was skipped and the rest were changed, which left the old entity in
  one place and the new one everywhere else. Now nothing is changed and the dialog names what moved: scan again and
  it's built on the edit. If Home Assistant refuses one item, the ones after it are left alone and Undo takes back what
  was done. Replace now saves through the same path as the arrow editor, the builders, Tune and Template Studio.

### Fixed
- **Template Studio's Update no longer saves over a change made elsewhere.** A helper whose settings were changed in
  Home Assistant's own dialog, or on another board, while the studio had it open was saved over with what the studio
  read when it opened. Update now saves nothing and says so; open the helper again to work on it as it is now.

## 0.36.11 (2026-12-14)

### Fixed (from an audit of the board's own code, 0.36.10)
- **A name with markup in it is shown as text everywhere.** In five buttons (Problems' and Home health's "Edit …",
  Why?'s "In …", Tune's "Explain …") an automation's, script's or label's name, or a key in a step's data, went into
  the page as HTML. A button's text is now escaped by the button itself, so a caller can't forget to.
- **A new notification can't replace another script.** A script whose entity id you renamed keeps its config under its
  first id. The notification builder thought that id was free and saved the new script over it. It now takes an id no
  script has, and a new config is refused if anything is stored under its id.
- **Drawing or removing an arrow no longer undoes an edit made elsewhere.** The dialog saved the config it read when it
  opened; an edit made meanwhile in Home Assistant's editor or on another board was lost, and it said "Saved". Now it
  says the automation was changed and saves nothing. The recipes do the same when editing what they made.
- **Deleting a function with its items, when the label can't be deleted:** the items were deleted, the board said only
  "Could not delete", and nothing but a snapshot could bring them back. Now the message says the items were deleted
  and the function wasn't, and Undo puts them back.
- **An entity id renamed in Home Assistant is followed** without waiting for another change, and so is an area or a
  floor renamed.
- **The delete dialog says when it couldn't read** what a function contains, and offers to try again. It stayed on
  "Checking…".
- **Make this a setting:** if the new helper's entity didn't show up in time, the helper was left with nothing to take
  it back. It is an undo step now.

### Changed
- **One way to change things.** The arrow editor, the notification builder, the recipes, the Tune panel and Template
  Studio's "into an automation" now save through one path: only over what was read, nothing written when any place
  has changed, and whatever was written before a failure is one undo step.

## 0.36.10 (2026-12-14)

### Improved (from a bug hunt of 0.36.6: a page left open, and a label that's gone)
- **A page left open takes a fresh snapshot after it was away.** The snapshot before a change was taken once per page
  load: a tab left open for days, or a computer woken from sleep, changed things with only the snapshot from when it
  was opened, and putting that back would also undo everything changed in Home Assistant since. Now, once the board
  has been off the page or the connection has come back, its next change takes a new one.
- **A function whose label is deleted keeps its layout for 30 days.** Before, its layout and saved checks were deleted
  as soon as the label went, so a label deleted by mistake and made again came back with nothing. Now they're kept for
  30 days, and the function returns to the list with them if a label with the same name is made again; after that they
  go, with its saved versions (which were kept for ever before, unseen). If Home Assistant starts with no labels at all,
  or every function's label is gone at once, the board changes nothing: that's a registry that couldn't be read.

## 0.36.9 (2026-12-14)

### Improved (from a bug hunt of 0.36.6: an old page, the disk, and merging labels)
- **A page left open across an update says so.** After the integration is updated and Home Assistant restarted, a tab
  or the phone app already showing the board kept running the old version without a word. Now it says which version
  is installed and offers **Reload**, and says it again after any other message until the page is reloaded.
- **Snapshots and saved versions are synced to the disk as they're written**, so a power cut right after a change can't
  leave the snapshot before it missing or empty.
- **A snapshot that couldn't be written isn't said to be kept.** Home Assistant logs a write that fails (the disk full
  or read-only) and carries on; the board took that as kept and went ahead with the change. Now the snapshot is let go,
  the change it was for doesn't happen, and the board says why.

### Fixed
- **Merging a label into a function's label leaves areas out, and says so.** An area isn't given a function's label
  (the board draws entities and devices, not areas), but a merge gave it to them. Now the merge says which areas are
  left out; they have the merged label taken off and don't get the function's.

## 0.36.8 (2026-12-14)

### Fixed (from a bug hunt of 0.36.6: Put back, and what's read)
- **Put back restores a helper set up in Settings.** Putting a snapshot back sent a template, group or threshold
  helper's stored settings to its form as they were kept, with what Home Assistant keeps beside them (its kind, an
  empty limit), and the form refused them, so that step always failed. Now it's answered through the form's own
  fields, as you'd fill it in.
- **Templates in an action's description are found again.** 0.36.6 stopped reading names and descriptions as
  templates, but also skipped any template under a key called `description`, `alias` or `fields` wherever it was: a
  calendar event's or a to-do's description, a variable with that name. Explain, Home health and Template Studio see
  them again; an automation's or a step's own name and description still aren't templates.
- **Home health reads Node-RED's flows now, not whenever a function was last opened.** With Node-RED shown on the
  board, the whole home (Home health, Where used, deleting, the label manager) reads its flows again (a read is kept a
  minute). If they can't be read just now, or only an older read is kept, no helper is called unused, whether or not
  Node-RED's own integration is set up, and it says to open Node-RED once.

## 0.36.7 (2026-12-14)

### Fixed (from a bug hunt of 0.36.6: saving the board's own data)
- **A save that fails is tried again by itself.** When the board couldn't save its layouts, its functions list or saved
  checks (the connection dropped, Home Assistant was restarting), it said so and then never tried again: the change was
  lost when the page closed, unless something else was changed first. Now it's tried again after a pause that grows
  (up to a minute), at once when the connection comes back, and when the page is left; the message comes once.
- **After a save that failed, other boards' changes are still taken in.** Before, the board forgot everything it knew
  was saved, so until its next save that worked it took in nothing another board saved, and its next save could bring
  back a function another board had hidden or a check it had deleted. Now only what failed is written again.
- **Two boards saving at once lose nothing when a save fails half way.** When another board had changed the functions
  list or a function's checks, and the merged save then failed, the next save wrote this board's own list over the
  other board's change without a word. It now merges again.

## 0.36.6 (2026-12-14)

### Fixed (from an independent audit: where a guess could still slip in)
- **Put back gives a device back its labels only.** Before, a device whose label was taken off since was listed as gone,
  and its old name and area could be written back over a rename or a move made in Home Assistant.
- **Anonymized diagnostics remove whatever a secret key holds**, a nested list or object as much as a string; the
  dialog says anonymizing is done by rules, so to look through the file before posting it.
- **Node-RED's flows unread count as not known.** With Node-RED's integration set up and its flows not read by the
  board, nothing is called unused, and deleting says what wasn't looked through.
- **Every helper's sources are read**, not only the first 500.
- **Make this a setting finds the helper's entity by what it is**, not by a guess at its entity ID.
- **Templates are looked for only where Home Assistant renders them**: not in names, descriptions or a script's field
  definitions.
- **A dialog closed while it was reading stays closed**, and one opened meanwhile isn't drawn over (delete, Put back,
  Make active).
- **The YAML download keeps a blueprint automation Home Assistant couldn't fill in as its blueprint**, and every line
  of a comment is a comment.

## 0.36.5 (2026-12-14)

### Fixed (from an independent bug hunt and audit: two people, and edits elsewhere)
- **Two boards adding functions or checks at once both keep theirs.** The functions list and each function's checks
  now have revisions, as layouts do: a board writing from an older read is told, puts its own changes on what's stored
  and writes again. Before, the second save replaced the first. A check both boards edited keeps the first edit, and
  the second board says so.
- **Template Studio replaces the template you picked**, found by what it says. Before, an automation edited meanwhile
  could have a different template replaced.
- **Undo for edits in Home Assistant's editor keeps working after a read that failed.** Before, one failed read
  stopped it for that item.
- **A config or the registries read while they changed are read again** before they're used.
- **Why? picks the run at or before a change**, not a later run of the same automation.
- **Tune and Make this a setting keep parts of a second** (half a second stays half a second).
- **Folded sections**: two kinds of arrow between the same boxes no longer share an id.
- **A check keeps no variables for an automation's run**: Home Assistant runs an automation with none.
- **Template Studio and Explain place every part right after an emoji.** Positions were off by one after a character
  outside the basic set.

## 0.36.4 (2026-12-14)

### Fixed (from an independent bug hunt and audit: checks and Home health that tell the truth)
- **A saved check passes only on what the sandbox followed.** One whose template read Home Assistant itself, that hit a
  step, device action or trigger the sandbox doesn't follow, that's about an automation that isn't there any more, or
  that stopped at the step limit is "can't tell", saying which, never a pass. Before, "doesn't run" about a deleted
  automation passed.
- **A check replays the states it captured**, attributes included. Before, a state captured with no attributes took
  today's.
- **A check bigger than a check may be isn't saved cut short**; the board says what's over. Before, the extra steps or
  expectations were dropped without a word.
- **The sandbox leaves `{% raw %}` blocks as written.**
- **Check every function remembers checks that couldn't tell or weren't replayed**, and says so when opened again.
  Before, closing and opening it turned them into "every check passed". A run remembered by an older version says what
  else it found isn't known.
- **Home health never calls a helper unused after a partial read.** If an automation, what helpers read or a dashboard
  couldn't be read, it says what, and lists none. Deleting says the same and keeps what it can't be sure about.
  Templates, history and traces that couldn't be read, or were past a limit, are said too.
- **Home health reads blueprint automations as Home Assistant fills them in**, like any other.
- **Unused blueprints are matched by kind**: an automation blueprint and a script blueprint can share a path.
- **Two times are one conflict only when they're the same to the second** (7:30 and 07:30:00 are; 07:30:45 isn't).
- **An unknown attribute is found from every recorded change**, and reported as not seen in that time.
- **Home health and Where used read what's there now**, even with a version's tab open.

## 0.36.3 (2026-12-14)

### Fixed (from an independent audit: identity and references)
- **Put back never gives one thing's settings to another.** An entity ID now used by a different entity, or an
  automation's ID by a different automation, is listed for you to look at, not ticked. Before, the old settings landed
  on whatever had the ID now.
- **Put back points an automation at a label made again.** A label comes back under a new ID; the automations put back
  with it now target the new ID. A template naming the old one is listed to fix by hand.
- **Put back checks nothing changed since you looked.** What's there now is read again just before; if anything
  changed since the review, nothing is written and the list is shown again.
- **Replace carries pinned values, presets and sections** to the new entity. Before, they kept naming the old one.
- **Replace never loses a value by making two keys one.** A scene that sets both the old and the new entity, each its
  own way, is listed to change by hand. Before, one of the two settings was dropped without a word.
- **Replace doesn't write over an edit made since the scan.** Each item is read again just before it's changed. And if
  anything couldn't be changed, the function's layout and saved checks stay as they were.
- **A version put back only in part isn't marked as the active one.** Before, it was, though what Home Assistant had
  wasn't that version.

## 0.36.2 (2026-12-14)

### Fixed (from an independent audit: the recovery contract)
- **Undo never goes ahead on a guess.** A check that couldn't read Home Assistant (the connection dropped) refused
  nothing before; it was taken as "unchanged", and a read that failed could look like "not there". Now Undo refuses,
  says it couldn't tell, and offers Undo anyway.
- **An Undo that stops partway stays in Undo.** A step of several changes is taken back one at a time; if Home Assistant
  refuses one, the board says how far it got, and Undo again carries on with the rest. Before, the step was dropped.
- **A change whose answer never came is read back.** Made anyway, it's an ordinary Undo step; not made, nothing is
  recorded; not known, the board says so and keeps the step. Before, a change made but unanswered had no Undo.
- **A snapshot missing an automation never covers a change.** If anything couldn't be read while taking the snapshot
  before a change, the change isn't made. Before, the snapshot was kept without it.
- **Not knowing whether snapshots can be kept isn't permission to go without.** The board asks again before a change,
  and doesn't make it while it still can't tell.
- **A snapshot is on disk before the change it stands for**, its items before its index; one whose items weren't all
  kept (Home Assistant stopped between the two) isn't offered afterwards. Saved versions are written the same way round.

## 0.36.1 (2026-12-14)

### Fixed (from an independent bug hunt)
- **Labels: a label an automation refers to is never merged away or deleted.** A merge or a delete first reads every
  automation, script and dashboard for a target, template or card naming the label itself, and is refused, listing
  them, while anything does (or while anything couldn't be read). Before, a merge could leave an automation targeting a
  label that no longer exists.
- **Labels: a hidden function's label is protected** like a listed one's. Before, merging or deleting it lost that
  function's layout and saved checks.
- **Labels: a label someone else gave an item meanwhile is kept.** Labels are added and taken off one at a time from a
  fresh read, and so are their Undo and Redo.
- **Labels: a label is deleted only while nothing has it and it's as it was**, on a merge, a delete, Undo of a label
  made, and Redo. Before, Redo could delete a label given to something since.
- **Labels: a merge or a change that stops partway** says how much was done and why, and its Undo takes back what was
  done. Before, it showed the success message.
- **Labels alike** keep names in any script and with accents (they were emptied), and a plural is a guess said as one:
  "Garages" may be the plural of "Garage", "Status" isn't "Statu".
- **Labels: an area isn't given a function's label**; the board draws entities and devices, not areas.

## 0.36.0 (2026-12-14)

### Added
- **Labels**, in the list's Tools: every label in your home with what has it, counted across every kind Home
  Assistant labels (automations, scripts, scenes, helpers, other entities, devices, areas), in one place.
  - **Labels alike by name** ("Garage" and "garage", "Garage doors" and "garage-doors"), each with **Merge into** the
    one that holds the most.
  - **Labels nothing has**, each with **Delete**.
  - **What has it**: a label's holders by kind; take the label off what you tick, or add it to more with Home
    Assistant's own picker.
  - **Merge into another label**: everything with the first gets the second, then the first is deleted. One Undo puts
    it all back, the deleted label made again with its name, icon and color.
  - **Make it a function**, or open the function a label already is. A function's label is never merged away or
    deleted here.
  - Labels only, so Organize only mode allows it. A label's name, icon and color stay on Home Assistant's Labels page.

## 0.35.0 (2026-12-14)

### Added
- **Home health: an attribute the entity hasn't had.** A trigger, condition or template that reads an attribute an
  entity hasn't had in the recorder's history (the last ten days) is listed under What can't work as written, with
  the one it likely meant ("brightnes": did you mean "brightness"?) and what it has had. An attribute Home Assistant
  names for that kind of entity (one that shows only in some states), one kept out of the recorder, and an entity with
  no history or that stayed in one state are never reported.

## 0.34.0 (2026-12-13)

### Added
- **Home health catches more**:
  - **What can't work as written**: a trigger or condition waiting for a state the entity is never in (with the one it
    likely meant: "opened" for "open"), an action handed a different kind of entity (`input_number.set_value` on a
    `number`), and a condition for a trigger ID none of the triggers has.
  - **Templates**: every template in your automations and scripts, read by Home Assistant's own Jinja and checked as
    Template Studio checks one, with **Explain** on each.
  - **Reading what's gone**: groups, scenes, helpers and dashboards that name entities that are gone.
  - **Blueprints nothing uses.**
- Template Studio warns about a state used in arithmetic (`states('sensor.t') + 5` stops the template; `* 2` repeats
  the text), with its fix.

## 0.33.0 (2026-12-13)

### Added
- **Documentation for every part of the board,** in `docs/` on the project page: Getting started, how the board
  thinks, the board itself, building, Tune and the function editor, debugging, the sandbox, testing, problems, Home
  health, Replace, Where used, versions, snapshots, Template Studio, import, Node-RED, accessibility, translating and
  troubleshooting, with an index and a one-page overview.
- **Help where you are.** A **?** beside every drawer's and dialog's close button opens the page about what's open, for
  the version you have installed, in a new tab. About lists the main pages, and the first-run screen links Getting
  started.

## 0.32.0 (2026-12-13)

### Added
- **Make this a setting.** The knob beside a value in Tune moves it into a helper of its own that the automation reads,
  so you can change it from Tune, a dashboard or another automation without editing the automation: a delay, how long
  something has to stay a certain way, a threshold, a time of day, a repeat count or a number an action sends. A linked
  value becomes one helper every place reads. It's offered only where Home Assistant can read a helper, it can be tried
  in the sandbox first, and where a template has to read it, the automation falls back to the old value if the helper
  can't be read. The helper is labelled with the function; one Undo takes it all back.
- **Settings change live.** A setting shows in Tune as its helper's value, marked Live: change it and let go, and it's
  set at once in your home (Full manager), each change a step for Undo. **Make it fixed again** writes the value back
  into the automation, and offers to delete the helper when nothing else uses it.
- Tune's step sentences name a setting instead of showing its template.

## 0.31.0 (2026-12-13)

### Added
- **The function editor.** **Tune** in the toolbar is now the function's control panel, laid out by you in its
  **Configure**: pin values from any part of the function with **Add values**, put them in **groups** of your own (or
  one for each section of the board), and **link** a value that should always match another, such as the same delay
  in three automations: one control sets every place, each written the way it was, and the panel says when they're
  **out of step**. **Presets** keep named sets of the values, such as Summer and Winter: **Apply** one, try it in the
  sandbox, then save it as one step for **Undo**. The layout and presets belong to the function, so everyone using
  the board sees the same; what's saved into Home Assistant is plain values in your automations and helpers.

## 0.30.1 (2026-12-13)

### Fixed
- **The sandbox goes in Home Assistant's order in more cases.** When two runs wake at the same moment, one woken inside a
  branch (a choose, an if, a sequence step, a repeat or a parallel step) now goes on after one woken at the top, as in
  Home Assistant; the next run of a queued automation starts just after the one before it ends, not at once; and
  something a run started by an MQTT message changes is passed on at once, as for an event. Found by the weekly
  comparison with Home Assistant's own core on random homes.
- Undo of a deleted item right after deleting it no longer says it changed somewhere else when Home Assistant's news of
  the delete hasn't reached the board yet.

## 0.30.0 (2026-12-13)

### Added
- **Lookup-table arrows only when you want them.** A script that serves several devices often looks them up in a table
  of variables, and the board drew an arrow from every entity in it, right across the function. **Layout → Show →
  Draw lookup-table arrows only when selected** draws those arrows when you select either end, marks the box with how
  many it looks up, and lets Auto-arrange lay the function out without them. On a function built around such tables
  that's half the size or less. It's off unless you turn it on, and only for you.
- **Long arrows as connectors.** **Layout → Show → Draw long arrows as connectors** marks an arrow that skips three or
  more columns, or runs back two or more, at its two ends instead of drawing it across the function, like the
  off-sheet connectors on a drawing, and Auto-arrange lays the function out without them. An arrow drawn far against
  the flow (across the fold of a wide function, or between boxes you moved) is one too. Selecting either end draws
  it, as does a lit chain or a run; the box's More lists where its long arrows go, with **Go to**. Off unless you turn
  it on, and only for you.
- **Sections.** A frame can be made a **section**, with a list of its pieces that only you change (**Make a section**
  on the frame's bar, **More → Add to section** or **Take out of section** on a box). **Fold** draws it as one box
  with one arrow to each box outside it, lit with its pieces and laid out as one box by Auto-arrange; **Open** shows
  just its pieces and what they're wired to, at places of their own, with a bar back to the whole function. Folding
  and opening are your own view; the section itself is shared and undoable.

## 0.29.0 (2026-12-13)

### Changed
- **Tune opens on what you change most.** A box's Tune now shows its pinned values first, each with the step it's in
  under it, or, with nothing pinned, the values worth tuning it finds (its times, durations and numbers; a blueprint's
  inputs; a helper's settings). Everything else is a click away under **More values** and **What it does** (each step
  in words, with its switch), and Tune remembers which you leave open. **Edit in Home Assistant** and **Runs** (or
  **History**) are at the top, beside whether it's on. Each value has one control in the panel.
- **Configure** chooses what's pinned: pin any value, order them with the arrows, give one a name of its own, unpin one
  or all. Each change is an Undo step, and the function's Tune in the toolbar shows them in the same order with the
  same names. Pinning moved there from the pin beside every value.
- A click on the board beside Tune doesn't close it while you have changes not saved; it says so, and ✕ still closes
  it (keeping them for later, as before).

## 0.28.0 (2026-12-13)

Big functions, laid out better.

**Bundles**
- Boxes wired exactly alike sit together in a tray, as a compact grid, and share one arrow for each thing they share, marked with how many arrows it stands for. Thirty settings read by one flow are now a tray and one arrow, not a column thousands of pixels tall.
- A tray is named for what its boxes share ("12 read by Fan control", "10 that start Night check").
- Pointing at a box in a tray traces the tray's arrow, and selecting it lights it, as with its own.
- Drag the tray's heading to move its boxes together. Drag one box out and it gets its own arrows again.
- **Keep as frame** on a tray's heading makes it a frame of your own.
- Layout → Show → **Bundle boxes wired alike** turns bundles off for a function.

**Arrows**
- Auto-arrange makes room between rows too, where arrows running back across a function were squeezed together.
- Arrows leaving one side of a small box start at least 10 px apart.

## 0.27.0 (2026-12-13)

Before you delete or change something, the board shows what it reaches.

**Deleting**
- Deleting an item lists everything that uses it, grouped by function: automations and scripts (by name, or through an area, label or device), helpers that read it, groups and scenes, Node-RED flows and dashboards. Before, it listed automations and scripts only.
- An item set up in YAML can't be deleted from the board; its dialog now says what will refer to something that's gone once you delete it there.
- Deleting a function with its items: a piece only a dashboard shows is now left unticked, saying which dashboard. Tick it to delete it anyway. Pieces used by automations, scripts, helpers, groups, scenes or Node-RED flows outside the function still stay, as before.

**Tune**
- Review also says what else uses what you changed ("Garage open timer is also used by Porch light at night").

## 0.26.0 (2026-12-13)

Why did that happen? Ask any box, and the board follows what caused it back through your home.

**Why?** (a box's More)
- **Why is it on?** on anything with a state, or **What started it?** on an automation or script, lists its changes (or runs) of the last 24 hours from Home Assistant's logbook and follows the one you pick back through what caused it: the hall lamp turned on, by the run of "Lamp follows motion", started by the hall motion sensor changing to detected, which its own device did.
- The chain ends at a person (with what they did), a device or integration, a time or an event, and goes across functions and as far back as the logbook keeps.
- A run whose trace Home Assistant still keeps opens it at that very run; one whose trace is gone is still named, from the logbook.
- **Light it up on the board** plays the chain on the function you have open; a step in another function opens it there.
- It only reads.

**The debugger**
- **From the last** reads 15 minutes, 1, 6 or 24 hours back, and keeps your choice.

## 0.25.0 (2026-12-12)

Home health: what's worth a look across your whole home, next to Problems for the function in front of you.

**Home health** (in the list's Tools)
- **Check every function** replays every function's saved checks in the sandbox, one function after another, saying which it's on, with **Cancel**. Functions with a failing check are listed, with their Problems. When Home Assistant has been updated since every function was last checked, the Home health button is marked and the dialog says from what version to what.
- **Conflicts:** two automations that start from the same thing and pull one device two ways (one turns a light on and the other off, both when motion is detected; different set points at the same time). Automations turning a light on and off from different causes, the usual pattern, aren't flagged.
- **Helpers nothing uses:** toggles, numbers, lists, timers and the like that no automation, script, helper, group, scene, Node-RED flow or dashboard names, saying what it looked through. It never says one is safe to remove: you may use one by hand, or another integration may.
- **Configuration:** automations Home Assistant couldn't load, ones set up in YAML without an id (no record of their runs is kept), names shared by more than one automation or script, and references that are gone in automations outside any function.
- **Runs**, from the runs Home Assistant keeps: a last run that ended in an error (with what it said), runs skipped because the automation was still running, and automations running many times a minute.
- It only reads. Each line opens Home Assistant's own page for that item, or its function.

**Problems for this function**
- Two of the function's automations pulling one device two ways from the same cause are now worth a look in its Problems, with Edit for each, and Problems links to Home health.

**Where used**
- Also lists the dashboards that show the item, each with a button to open it.

**Fixes**
- A menu opened from a row inside a dialog now opens above the dialog.
- Right after the sandbox opened, the board's own "passes right now" marks could show over it for a moment. They don't any more.
- An automation added since the board last read the entity registry opens in Home Assistant's editor rather than its more-info dialog.

## 0.24.0 (2026-12-12)

Tune: change the everyday things about a function (a delay, a threshold, a timer's length, a step on or off) right on the board, try them in the sandbox, then save. And a calmer bar when you select a box.

**The box's bar, by how often you use it**
- Selecting a box now shows **Edit** (Home Assistant's own editor, or a helper's settings), **Tune**, **Runs** (an automation's or script's own runs) or **History** (anything else), and **More** with the rest, chosen for what the box is: traces, Where used, Explain the template (only where there is one), watching triggers, testing, turning it off, Replace, keeping it in place, removing it from the function, and Delete.
- Edit, a double-click and Enter open Home Assistant's editor, as before. A helper set up in YAML without a unique ID has nothing to change: its Edit stays on the bar, turned off, and says why, with Details in More.

**Tune panel**
- **Tune on an automation or script:** what it does in words (When, Only if, Then), with the values worth tuning where they are: how long a trigger or condition must hold, delays and wait time-outs, above and below, the state it turns to or from, times, the numbers a service is given (a brightness, a temperature), how many times a repeat runs, and its name, description and what happens if it's started again while running.
- **Tune on a helper** made in the UI: its settings, as in its Home Assistant dialog (a timer's duration, a number's range and step, a counter's limits, a select's options and more).
- **A switch on every step** turns a trigger, a condition or an action off and on again without deleting it.
- **Pin the values you change most.** Pins belong to the function, so everyone using the board sees the same ones, and a pin follows its step even when steps are added or moved and values change.
- **Tune in the toolbar** shows the function's pinned values from all its parts together: change them, try them in the sandbox together, and save them as one Undo step.
- **Review the changes in words** before saving ("Motion stops · For: 5 min → 10 min").
- **Try in sandbox** runs the function with your unsaved changes; the sandbox's ← brings you back to them.
- **Save writes only what you changed.** Everything else is saved exactly as it was read, including steps and settings the board doesn't know, and a delay written as `00:05:00` stays in that form. If something changed somewhere else since you opened it, Save says so instead of writing over it.
- Closing the panel with changes not yet saved keeps them until you save or discard them, and says so.
- **Blueprint automations** are tuned by their inputs, with the blueprint's own pickers; Try in sandbox has Home Assistant fill the blueprint in. Ones set up in YAML are shown as they are and changed in their files.

**Also**
- The Key only explains the board's marks now; showing items outside the function, suggestions and Node-RED flows moved to **Layout → Show**.
- On a phone, Undo and Redo sit at the top beside the function's name, so the bottom bar has room for Tune with every word still showing. On a wide board they shorten to their icons a little sooner, keeping the toolbar on one row.
- Undo for edits made in Home Assistant's editor tells the board's own saves apart by what they wrote, not by how recently they happened, and opening another panel over the editor ends its watch, as closing it does.

## 0.23.2 (2026-12-12)

Fixes found in a real home.

- **A click on the board's empty space closes the open panel** (Runs, Problems, Versions, Where used and the rest). Home Assistant's own editor, a running sandbox and the debugger stay open, since closing them would lose unsaved edits, the sandbox session or the recording.
- **Open Node-RED works again.** It opened a page that said "404: Not Found": Home Assistant's frontend moved an app's page to `/app/<app>` when add-ons became apps. The board now goes where your Home Assistant has it (and to the old address on an older one).
- **The Snapshots dialog shows when an unchanged home was checked.** When the board opens and nothing has changed since the last On opening snapshot, it doesn't keep a copy (that's how 0.23.0 saves room). That looked as if no snapshot was taken. The row now says "unchanged when checked" with the time.

## 0.23.1 (2026-12-12)

A cleaner Snapshots dialog and frame bar, Arrange that keeps framed boxes in their frames, and safety fixes from a review of 0.22 and 0.23.

**Snapshots**
- **A cleaner Snapshots dialog.** Name a snapshot and take it at the top; then the three groups. How many automatic snapshots to keep is set right in each group's heading (a smaller number asks first, saying how many go). Before a change snapshots say what they came before, in words ("Before saving an automation") instead of an internal code. Each row has Put back… and a quiet delete button that asks in the row itself; Download as YAML moved into a snapshot's Put back view. The newest few of each automatic group show, with Show all for the rest.
- **Opening the dialog no longer slows Home Assistant on a large store**: each item's size is measured once, when it's kept, not again every time.

**Frames**
- **Arrange keeps framed boxes in their frames.** Auto-arrange laid everything out as if there were no frames, scattering what you'd grouped. Now each frame's boxes are laid out inside it (the frame grows to fit) and everything else is laid out clear of the frames.
- **Arrange inside**, on a selected frame's bar, lays out just that frame's boxes.
- **A lighter frame bar and handles**, laid out like a box's bar: the frame's name to drag it by, Arrange inside, Move frame alone, then Rename and Delete as icons. Dragging the bar twice in a row no longer selects the title or starts renaming it.

**Safety**
- **Undo never deletes something because it couldn't be read.** If the board couldn't read an automation, script or scene before saving it (a timeout, an error), its Undo would have deleted it as if it were new. Now only Home Assistant saying it isn't there counts as new; any other failure stops the save before anything is written. The same goes for an entity's settings and a helper.
- **Put back stops when it can't see everything.** An item Home Assistant didn't answer for looked gone, and putting a snapshot back would have written its old config over the current one. Reads that fail are tried again, and if one still fails, Put back says so and changes nothing.
- **Full manager mode is checked again right before each change**, after the snapshot it waits for (switching to Organize only meanwhile now stops it).
- Snapshots being sent to the integration are limited per person, and a refused one leaves nothing behind.

## 0.23.0 (2026-12-07)

Snapshot retention settings and Delete, frames that resize cleanly over boxes, and Undo for edits made in Home Assistant's editor.

**Snapshots**
- **Separate groups and retention settings.** Automatic snapshots are now kept in two separate categories: **On opening** (default: last 5) and **Before a change** (default: last 20), each configurable from 1 to 100 under **Retention…** in the Snapshots dialog. Lowering a limit shows how many older snapshots will be deleted and applies right away after confirmation. The Snapshots dialog shows **Named**, **Before a change**, and **On opening** as three separate groups.
- **Delete any snapshot.** Every row in the Snapshots dialog now has a **Delete** button with a confirmation naming the snapshot (and **Download as YAML** in the row's **⋯** menu). Items nothing holds any more are freed from storage.
- **Room reserved for automatic snapshots.** Named snapshots stay capped at 25 and are never pruned automatically, and may now take at most 50 MB of the 80 MB total so automatic snapshots always keep at least 30 MB of room. When the 80 MB total is reached, oldest **On opening** snapshots are pruned before **Before a change** (never below one of each). Refusal messages point to Delete.

**Frames**
- **Resizable from every side and corner, even over boxes.** Selecting a frame (by clicking its title or border, or right after placing one) raises only its 8 resize handles and floating toolbar above the boxes, at a fixed screen size at any zoom, while the frame body stays behind the boxes so clicks inside still reach them.
- **Move frame alone and keyboard resize.** Toggle **Move frame alone** on the selected frame's bar (or hold **Alt** while dragging) to reposition a frame without dragging the boxes inside it. Resize a selected frame from the keyboard with **Shift+Arrow** or with arrow keys on a focused handle; **Escape** cancels an in-progress rename or deselects the frame.

**Undo**
- **Undo for edits made in Home Assistant's editor.** Opening a UI-made automation, script, or scene in Home Assistant's editor from the board (in the drawer, in a new tab, or full-screen in the companion app) keeps its stored config and starts a **Before a change** snapshot in the background if the session has none yet, without making the editor wait. Several saves in one editor session coalesce into a single Undo step (Full manager), Undo checks first if the item changed somewhere else since, and the board's own saves (including Undo and Redo) are never recorded twice. Items defined in YAML have no stored config and are left untouched.

## 0.22.2 (2026-12-06)

Fixes from a review of 0.22: snapshots, putting them back, and Undo.

**Fixes**
- **A scene's settings come back with it.** Putting back a snapshot, or undoing a scene's delete, skipped its labels, area, name and icon (and the Undo waited six seconds first): a scene made in Home Assistant's UI belongs to the `homeassistant` platform, which the restore didn't expect.
- **Two Undos at once take back two steps.** A second Undo (or Ctrl+Z) while the first was still checking Home Assistant undid the same step again and lost the one under it. An Undo refused because no snapshot could be taken keeps its step, to try again.
- **A snapshot too large to keep no longer costs you the others.** The automatic snapshots it would have replaced were let go before it was refused as full; now they stay.
- **When a snapshot can't be taken, a batch stops at once.** Putting back a snapshot or a version, Replace, and the import used to try every item, each gathering the whole home again, and Make active and Replace still changed the function's layout after every write failed. Now nothing is changed, and the writes right after are refused with the same reason for 15 seconds rather than trying again.
- **Renamed since isn't gone and added.** Putting back a snapshot showed an automation, script or scene renamed since as one gone and one added since; ticking both saved it and then deleted it. It's one item that changed now, and it keeps the entity ID it has.
- **Put back… closed while it failed** no longer throws an error; the failure is said in a message. Putting one back as the session's first change takes one snapshot, not two.
- **A quiet automation's Turn off** is an undo step like the others: in the toolbar's Undo too, and checked first.
- **The snapshot on opening** counts for the first change only within two minutes (it was ten), and areas, categories, scenes reloaded and the board's own saves (here or on another board) all make it too old.
- **More buttons show they're busy** and take no second click: Arrange's save, adding from the search or from what's in no function, a box's add and on/off, tests, tool runs and a quiet automation's Turn off. A box's on/off switch says when it's refused instead of failing silently.
- **Undo for a few edge cases:** automations turned off where one was unavailable, categories added to an entity, and a setup-flow helper whose settings couldn't be read (now refused before anything is written).
- Another board's save taken in while this board is writing the same layout or checks no longer puts the older copy back. Snapshot parts are measured in UTF-8 bytes, as the integration measures them.

## 0.22.1 (2026-12-06)

The first change of a session waits for a snapshot without leaving you guessing, snapshots are quicker, and Import can add what it finds to the function that's open.

**Fixes**
- **The first change of a session no longer seems to do nothing.** It waits for a snapshot of your home, which takes a few seconds in a large one; now the board says it's taking a snapshot, and the button you pressed shows it's busy and takes no second click (a second click on Create could make the function twice).
- **Snapshots are quicker to take:** configs are read 16 at a time, and the snapshot taken when the board opens counts for the first change when nothing changed since and it's less than ten minutes old, so that change doesn't wait for another.

**Import**
- **Add a group to the function that's open:** with a function open, each group Detected functions finds has a button that adds its pieces to that function instead of making a new one. One Undo takes them back out.

## 0.22.0 (2026-12-06)

Snapshots of your home, kept before the board changes anything, and a way to put one back. Underneath, every change the board makes now goes through one place that checks it first.

**Snapshots**
- **Kept before the board changes anything:** one a few seconds after the board opens (only when something changed since the last), and always before the first change the board makes in a session. If one can't be taken, the change isn't made. A snapshot holds the automations, scripts, scenes and helpers made in Home Assistant's UI, the settings of helpers set up through a form, labels and categories, the names, icons, areas, labels and categories of what they cover, and the board's own functions, layouts and saved checks. Each piece is kept once however many snapshots hold it: the last 10 automatic ones and up to 25 named ones.
- **Snapshots** (in the list's tools) lists them, takes one under a name, and saves one as Home Assistant YAML for reading or keeping.
- **Put back…** (Full manager) compares a snapshot with how things are now and says, in words, what changed since, what's gone and what was added since. What changed or is gone is ticked; what was added since isn't (tick it to delete it). Only what's ticked is changed, after a snapshot of how things are now is taken, so a restore can be put back too.
- A snapshot is your home's whole configuration: it's never in the diagnostics file, and only administrators can read it.

**Undo**
- **Undo checks first** after the arrow editor, renaming a function, Pause and Resume, the notification builder, the recipes, a quiet automation's Turn off, Replace and Template Studio: if what it changed was changed somewhere else since (Home Assistant's editor, another board), Undo says so and leaves it alone.
- **Undoing Pause** turns back on only what was on before. **Editing a template helper** in Template Studio can now be undone, and **Redo after undoing a new one** makes it again (it only said to save it again before).
- **Undo after deleting something, and Make active in Versions,** put things back the way snapshots do: a helper made again gets its entity ID back, and an entity ID taken since by something else keeps the ID it has now, with its settings put back on it.

**Fixes**
- With two boards open, a function whose saved checks were all deleted on one never took in checks saved later on the other.
- Helpers' settings forms (Template Studio, Replace) are opened, filled and closed one way everywhere: a form Home Assistant refuses is always closed again, and its words are what you see.

**Under the hood**
- **Every change the board makes to your Home Assistant goes through one place,** which checks the board's mode (Organize only or Full manager) before anything is sent, takes the snapshot first and keeps a record for Undo. The rest of the board can only ask Home Assistant things, and checks on every push fail if a change is written any other way. The board's own data is saved through one place of its own too, every Undo step is made one way, and the integration's own files are all kept one way.

## 0.21.0 (2026-12-06)

The board now looks and works like one piece, and like part of Home Assistant: every dialog, drawer and list follows one design, written down in `docs/design.md`. Nothing about what the board does to your home has changed.

**Everywhere**
- **Dialogs on one pattern:** a ✕ in the corner of every one, a line under the title saying what it changes in your home (or that it changes nothing), Cancel beside one main button, and other actions on the left. The main button says why it's off when it is ("Pick both to see what changes", "Tick the functions to import") and, where it can, how much it will do ("Replace in 6 places", "Import 3 functions"). Buttons are pill-shaped and dialogs rounder, as in Home Assistant's own; on a phone the buttons stay on one row.
- **The toolbar keeps its words.** Every button shows its name beside its icon, so the board is easier to learn; Undo and Redo shorten to their icons first when the board is narrow. On a phone the names sit under the icons in the bottom bar, and everything fits without scrolling. Pause's "are you sure?" covers the bottom bar on a phone instead of running off its edge.
- **One set of sizes and spaces** for text, padding and corners, taken from Home Assistant's theme where it has them. Labels, tags and menu titles are in sentence case rather than capitals.
- **Choices and tabs:** a two-way or few-way choice is one switch (Entity / Device, This function / Whole home, Guided / Custom), views of one thing are tabs (Import, Explain, Debug's filters, the sandbox's panels), and the arrow keys move along both.
- **American English throughout**, as Home Assistant's own interface is: *Organize only*, color, canceled, labeled, anonymized. The anonymized Diagnostics file is now named `…_anonymized.json`. Placeholders show a plain example ("Garage door") without "e.g.".

**Screen by screen**
- **Replace entity / device, redesigned** in the order of the job: what's being replaced (what's broken first), what replaces it, where, then what changes. It looks by itself once both are picked (the Preview button is gone), shows the old and new IDs side by side, and lists each place with a tick. Typing an ID is a link under the picker.
- **Template Studio:** each question is a titled section with a check once it's answered (no numbered circles), Copy YAML sits next to the template it copies, and Explain and Try in sandbox are on the footer's left.
- **Explain:** a template's places are tabs; in Organize only it has just Close and Copy, since it changes nothing; in Full manager its main button edits the template.
- **Import:** the row's own Import buttons are plain, so the footer's main button is the one that stands out; Rescan and Select all are on the footer's left.
- **Problems:** each problem says what's wrong and where, with two actions in sight (its fix, such as Replace… or Edit, and Dismiss) and the rest (Show, other edits, Ignore for good) in a ⋯ menu, instead of up to five chips wrapping onto two lines. Quiet automations work the same way.
- **Sandbox:** section titles in sentence case, each control's label above it, Set / Fire / Run / Go as real buttons, and the controls take at most half the drawer so the timeline keeps its room.
- **Notification builder and automation recipes:** Open in Home Assistant's editor and Try in sandbox on the footer's left; Save says why it's off in Organize only. **The recipes use Home Assistant's own entity picker**, each question offering the entities that fit it, several at once where it used to be a list of ticks.
- **About, Diagnostics, the arrow dialogs, the test and monitor dialogs, version compare and restore** follow the same pattern; a dialog that's still reading has a Cancel. Diagnostics says why Download is off until you choose anonymized or real names.
- **Drawers:** their header buttons are named for screen readers as well as on hover; Debug's filters are tabs with their counts.

**Fixes**
- In light mode, the first screen, the list and the first Import used dark mode's colors until a function was opened.
- Saving a new function under a name already used now says so in the dialog (on the new dialog the note had nowhere to show, so saving seemed to do nothing).
- Picking an item from a menu closes the menu.
- Rows that can't be deleted in the Delete dialog are no longer faded to hard-to-read text, and dark mode's links and text buttons are a little lighter, so they're readable on raised surfaces.

**For contributors:** the design language (`docs/design.md`); the components in `lib/kit.js`; a component gallery and a dialog checker in the board tests; and a static rule that fails any size, space, corner, weight, shadow or color written by hand outside the scale's tokens and the board's own drawing.

## 0.20.1 (2026-12-05)

- **Home Assistant 2026.12's button triggers in the sandbox.** *Button pressed* now also works on event buttons (wall switches and remotes that report presses), including *pressed twice* and more. The new *Button held* (which can repeat every so often while the button is held, for up to 30 seconds) and *Button let go* triggers run in the sandbox as they do in Home Assistant. On Home Assistant 2026.11 the sandbox keeps 2026.11's rules.
- **The sandbox gives every new-style trigger (Light turned on, Door opened and the rest) a `trigger.for`, empty unless the trigger has one, as Home Assistant does.**
- Template Studio knows Home Assistant 2026.12's new `timedelta` test.
- For contributors: the tests now follow each new Home Assistant release on their own, and a weekly run keeps the oldest supported version (2026.11) working.
- **Replace entity / device, as you'd expect it to work:**
  - What's broken comes first: entities that are missing (renamed or deleted), deleted ones only known by the hidden ID Home Assistant's editor wrote, and ones not loaded, disabled or unavailable, each with how many places use it. Home Assistant's own picker can't list entities that are gone.
  - Pick a missing entity and its likely new name is offered (`sensor.kitchen_temp` → `sensor.kitchen_temperature`).
  - Scenes made in the editor are updated too, and so are helpers set up in Settings (groups, min/max, threshold, utility meter and the rest), through their own settings. One that can only be changed by setting it up again is listed to do by hand.
  - A dead device that was removed and replaced: its device triggers, conditions and actions move to the new device and its matching entities, even though the old one's entities are gone.
  - Templates written as `states.sensor['kitchen']` are updated as well.
  - Dashboard cards that use it are listed to change by hand (the board never changes dashboards).
- **Restoring a version no longer renames an automation, script or helper back to an old entity ID** when it was renamed in Home Assistant since: it keeps its new ID, which other automations or dashboards may use by now. Only one that's recreated gets its old ID back.
- Import manager → Pick items: the list now scrolls inside its box; long lists no longer spill over the note below it.
- **Explain a template** moved from the sidebar's Tools into Template Studio, beside Guided builder and Custom Jinja. Explain on a box is where it was.
- Explain: picking another of a box's templates no longer shows the previous one's explanation for a moment while Home Assistant reads the new one.
- For contributors: the sandbox-against-Home-Assistant tests run on Home Assistant's own new test package, on its newest release, and fire timers due at the same moment in the order they were set, as a home does (their order had been arbitrary).

## 0.20.0 (2026-12-03)

- **Replace Entity / Device tool:**
  - **Entity mode & Device mode:** replace every occurrence of one entity ID with another using Home Assistant's built-in `ha-selector` (`{ entity: {} }`) with a **This function / All entities** picker toggle (defaulting to entities in the open function for the old entity) and a *"Type a missing / deleted entity ID"* fallback for removed or renamed entities; or switch to **Device** mode (`{ device: {} }`) to swap a whole device's `device_id` references while auto-mapping its entities onto the replacement device's entities (by domain + `device_class`, sole domain match, or name/suffix similarity, with per-row manual dropdown overrides).
  - **Current function vs. Whole home scope:** toggle whether to scan and update only the active function or every automation, script, template helper, layout, label, and saved check across Home Assistant.
  - **Dry-run preview, atomic apply & Undo:** previews exact hit counts, sections (`triggers`, `conditions`, `actions`, templates), and per-item opt-out checkboxes before writing; updates UI automations, UI scripts, UI template helpers (via Home Assistant's options flow), function labels (with optional unlabel of the old ref), board layouts (node positions, builder specs, saved test tools, and stale problem dismissals), and saved Sandbox checks — all reversible in a single **Undo** step. YAML-only automations/scripts/template helpers and Node-RED flows are clearly flagged under *Manual edit needed*.
  - **Broken-entity flagging & entry points:** available from sidebar **Tools → Replace entity / device**, any box's action bar (**Replace…**), the **Impact ("Where is this used?")** drawer, and directly on broken/missing/disabled/unavailable entities and devices in the **Problems** drawer (pre-filled with the broken reference).
- **Codebase audit & reliability fixes (63 issues resolved):**
  - **Replace Entity / Device hardening:** strict case- and dotted-boundary regex (`replaceInText`), full entity-registry UUID rewriting alongside entity IDs inside device triggers/conditions/actions, per-key `replaceInConfig` guards, rollback/undo safety across UI template helper options flows and layouts, accurate label/manual-device previews, and consistent stale-dismissal rewriting.
  - **Template Studio & Explainer:** hardened `today_at` handling for full-datetime vs. time-only helpers, fixed `default()` / numeric / `expand()` / slice / filter-binding lint and codegen edge cases, prevented `tplPut` from corrupting script sequences, improved branch-local variable tracking and span highlighting in Explainer, cancelled stale preview flows on close/relang/disconnect, and allowed all guided helper domains to reopen in Studio.
  - **Versions, Board Core & Undo/Redo:** escaped version tooltips properly, resolved renamed entities by `unique_id` during version diff/plan/restore (preserving entity IDs without duplicating or misclassifying renamed items as newly added), guarded `_open` against out-of-order navigation races and preserved the Problems drawer's dismissed tab, fixed `_pause` layout references and `_renderRaw` late-unsubscribe leaks, fixed `_reached` device-action fan-out when `entity_id` is explicit, refreshed registries across function delete/create/import undo/redo, and fixed `Link._latest` multi-hop races.
  - **Sandbox, Wiring, Problems, Arrows & Recipes:** fixed `durMs` for templated duration objects, templated `for:` durations, `numeric_state` `value_template` old-vs-new evaluation, `parallel` child run isolation and busy accounting, `wait_for_trigger` `for:` and clock/sun triggers, `automation.turn_off` cancellation of active runs and pending `for:` timers, outside script replay in saved checks, default values on arrow action selectors, and per-entity `light.turn_on` + `brightness_pct` preservation in mixed-domain Motion Light recipes.
  - **Backend & Anonymised Diagnostics:** prevented MQTT `None` payload dict keys, resolved registry UUIDs and YAML helper sources cleanly, filtered `entity_id: all`/`none` and malformed legacy entries in missing-reference Repairs, enforced single-instance config flow and clean unload/reload lifecycle, tightened snapshot/layout/checks JSON validation against non-finite numbers and deep nesting, fixed Z-Wave `home_id` matching and dotted property `value_id` mapping, fixed Jinja `-#}` comment tag spans, and extended anonymisation to `states.<dom>.<obj>`, compressed IPv6, `rtsps://` URLs, and builder recipe secrets/states.

## 0.19.2 (2026-12-01)

- **Template Studio & Explain fixes:**
  - **Home Assistant entity pickers:** replaced all 11 broken `<input list="tw_ids">` datalist fields across Template Studio (*Several things at once*, *Message*, *Exclude an entity*, *Remember*, trigger entities, dynamic time-window bounds, and helper control actions) with Home Assistant's built-in `ha-selector` (`{ entity: {} }`) picker (with plain-input fallback and subtree preservation across `morph` redraws).
  - **How long (`since`) default state:** picking an entity (such as a cover) now defaults to the entity's current state (or its domain's primary state when unavailable) instead of always defaulting to `"on"`.
  - **Explain readability:** `expand('cover.garage_door')` / `expand(['cover.garage_door'])` now reads as *"the entity …"* instead of *"all entities in …"* (while keeping *"all entities in …"* for groups), and step values containing `TemplateState(<state …>)` objects now display cleanly as *"Friendly Name (state)"* instead of raw Python repr strings.

## 0.19.1 (2026-12-01)

- **Template Studio & Explain on mobile (`<= 860 px`):**
  - Fixed the template preview pane (`"The template it writes"`) getting stuck behind the steps list on phones (for example in *Offset from sunrise or sunset*): mobile `.twgrid` now sizes all three stacked rows to `max-content` with `min-height: auto` on `.twout` / `.twtplbox` (and the same `max-content` + `min-height: auto` fix on Explain's `.txgrid`), gives sticky `.twnowbox` an opaque backdrop, and sets `box-sizing: border-box` on full-bleed mobile dialogs.

## 0.19.0 (2026-11-30)

- **Template Studio — full template capabilities & Custom Jinja mode:**
  - **Custom Jinja ("Edit & Save"):** new mode tab inside Template Studio (plus one-click *Customize Jinja* from any guided goal and *Edit & Save in Studio* from Explain) to author, lint, live-preview, and save any arbitrary Jinja template with `catalog.js` snippet insertion, optional availability/icon templates, trigger-based YAML, extra YAML attributes, and full Helper / YAML / Automation / Script destinations.
  - **Multi-condition logic (`logic`):** supports nested `AND`/`OR` sub-groups, negated checks (`is not`), numeric thresholds, attribute checks (`is_state_attr`), entity-to-entity comparisons, and embedded time windows.
  - **Two-entity math & chained comparisons:** adds `|A − B|`, `A + B`, `A × B`, `A ÷ B` (with divide-by-zero guard), and `A ÷ B (%)` with explicit First (A) / Second (B) slots and *Swap A / B*; allows scaling on aggregates alongside threshold comparisons, plus threshold comparisons on *How long* and *Time until* durations.
  - **Sets, attributes, exclusions & ranking:** combine multiple areas/labels/floors/domains/groups, exclude specific entities, filter or aggregate sets by attribute (`current_temperature`, `hvac_action`, `brightness`, etc.), invert state matches, extract nested/JSON paths (`from_json` + dot/index path), sort listed names by numeric value, and pick the single lowest/highest entity (*"coldest room"* / *"lowest battery"*).
  - **Time, schedules & sun:** dynamic time-window bounds (entities or sunrise/sunset), separate weekend schedules, month filters, 12-hour clock (`%I:%M %p`), custom `strftime`, readable relative durations (`time_since` / `time_until`), and time-only `input_datetime` / `time.*` support (`today_at`).
  - **Trigger-based templates (YAML):** adds *Daily minimum*, *Daily maximum*, and *Running counter* (with optional midnight reset), `from:`/`for:` options, multiple triggers (`state`, `numeric_state`, `time`, `time_pattern`, `event`, `webhook`), `binary_sensor` output, and custom YAML `attributes:`.
  - **Helper metadata, controls, Other entity types & Scripts:** adds `state_class` (`measurement`, `total`, `total_increasing` for Energy Dashboard), full human-labeled device classes, custom `availability` overrides, binary sensor `delay_on` / `delay_off` (UI & YAML) and trigger-based `auto_off` (YAML), a *Save as YAML instead* toggle unlocking dynamic `icon` templates and extra YAML `attributes:` from any template, full YAML helper reopen/edit round-trip preserving `unique_id` (no duplicate UI helpers), `select` and `button` helper kinds, optional `light` brightness (`level`) / `cover` position (`position`) templates, an *Other entity types* menu with dedicated forms for `alarm_control_panel`, `vacuum`, `weather`, `image`, and `event`, and inserting templates into **Scripts** alongside Automations.
  - **Try in Sandbox:** tests unsaved draft templates live inside the current function's existing Sandbox (injecting the draft as a derived template rule).
- **Human-readable Explainer & span highlighting:**
  - Replaced inline glossary walls with natural English phrasing (e.g. *"all entities in area “hall”"*, *"today is a weekday (Mon–Fri)"*, *"1 hour, 30 minutes, 30 seconds"*) with collapsible `?` concept tooltips per step.
  - Fixed dropped arguments (`default(boolean=true)`, `round(..., 'ceil'/'floor')`, `map('float', none)`, `timestamp_custom(..., false)`, `iif` 3rd arg, dynamic `join`, reversed/stepped slices) and improved summaries for `{% set %}` and `namespace` loops.
  - Clicking a step or trap highlights its exact span in the template editor; opening Explain from Studio now shows a persistent *Back to builder* button.
- **Studio & Board UX polish:**
  - Independent desktop scroll panes for Template Studio and Explain, *Show all* toggle on the entity picker, accurate operator/direction-aware auto-names, ARIA `menu`/`menuitem` roles, and cleaner compact phone headers.
  - **Phones & narrow screens:** Sandbox controls (`.sbctl`) now scroll cleanly inside the panel so Saved checks and *Coming up* stay pinned above the bottom toolbar instead of spilling over it; `.drawer` clips overflow and `.runs`/`.dtl`/`.probs` enforce `min-height: 0` scrolling.

## 0.18.3 (2026-11-30)

- **Template Studio & Explainer fixes:**
  - **Sun offsets after sunrise/sunset:** checks the previous occurrence (`next - 1 day + offset`) with a 1-minute window before rolling over to tomorrow, so positive offsets (such as 16 hours after sunset) fire as triggers instead of jumping forward at sunset; caps sun offsets to under 24 hours (`23:59:59`, with an inline alert past that) since longer offsets cannot fire on daily sun events; notes the ~1–2 minute seasonal drift and Home Assistant's native Sun trigger.
  - **Safer YAML paste guidance:** clarifies not to add a second top-level `template:` key in `configuration.yaml`, which would overwrite the first.
  - **Crash & logic fixes:** fixed uncaught crashes on *How many → by a number's line → above/exactly 0* and reopening `next_midnight` sun helpers; *First less second* (`diff`) now keeps its comparison under *Above or below a line*; overnight time windows with weekdays now match the evening of each picked day through the next morning and disallow equal start/end times; *Remember on any change* emits `to: null` so attribute updates don't overwrite the remembered value; switching goals resets incompatible `device_class` and clears stale previews when switching to YAML-only *Remember*; added *Offset from sunrise or sunset* and *Remember when it happens* to the Recipes gallery.
  - **Lint autofixes:** `filter_binds` no longer flags `float`, `int`, or `abs` (only `round`), and `no_default` with keyword arguments (e.g. `int(base=16)`) inserts `0, ` instead of invalid syntax.
  - **Parser & Explainer:** fixed out-of-order/inverted step numbers and stray `) |` in filter code snippets, added branch guards and branch-local variable handling on `{% if %}`/`{% elif %}`/`{% else %}`, passed parenthesized outer spans to `_fill()`, caught `RecursionError` on deeply nested templates, and prevented a closed Explain modal from reopening when `_twRead` resolves.
- **Board, Mobile, Versions, Diagnostics & Repairs:**
  - **Phones & narrow boards:** Pause/Resume confirmation text stays visible at `<= 900 px` instead of turning blank.
  - **Saved version tabs:** `Layout` (showing read-only `Arrows…`), the phone Home Assistant menu (`hamenu`), search navigation, Explain, and toast actions now work in version view.
  - **Version restore:** automations, scripts, and helpers removed from a function and edited in Home Assistant are now detected and written back on restore; pre-restore backups are marked `auto: true` so 50-version eviction works.
  - **Quiet automations:** dismissed quiet automations now appear under **Dismissed** (where they can be restored) and no longer expire after 24 hours on reopen.
  - **Anonymised diagnostics:** redacts sensitive keys (`latitude`, `longitude`, `gps_accuracy`, `code`, `pin`, `password`, `token`, `webhook_id`, `ssid`, `bssid`, etc.) even when stored as numbers.
  - **Missing-reference Repairs:** listens for `script.reload` service calls (Home Assistant does not fire `script_reloaded`) and no longer lets expired 24-hour dismissals suppress Repairs.

## 0.18.2 (2026-11-30)

- **Template Studio: offsets in hours, minutes and seconds.** Typed as `16:00:00` (or `0:30:00`, or minutes alone),
  before or after, up to a year. Sixteen hours after sunset works now: an offset over 12 hours was dropped without a
  word. One that can't be read says so, and the template keeps the last one that could.
  - **Offset from sunrise or sunset** (it was "Around sunrise or sunset").
  - **Time until a date** can move the date (a day before bin day), **How long** can give the time it changed moved
    by an offset, and **Remember when it happens** can keep the time moved (16 hours after the door opened).
- **What a time is given as:** a time (ISO timestamp), saved as a timestamp sensor for a time trigger or an
  automation; a time of day (16:45); or how long until (since) it, a number. The sun, a date and How long all offer it.
  A time's value shows as Home Assistant keeps it (ISO) under the same time in your words, and its kind says
  "a date and time (ISO timestamp)" (it said nothing).
- A studio closed while its preview was still being set up left that preview's helper setup open in Home Assistant
  (until it restarted); it's given up now.

## 0.18.1 (2026-11-30)

- **Phones and narrow screens:** a menu from the toolbar along the bottom (Add, Layout, Arrows…) opens above it; it
  opened below the screen, so Layout seemed to do nothing. A panel (the sandbox, Runs, Debug, Versions) ends above the
  bar now instead of running under it, so its last lines (saved checks, what's coming up) can be read.

## 0.18.0 (2026-11-29)

- **A tidier layout.**
  - The toolbar is one row with words:
    - **Add** (an automation, a script, a helper, a template helper, existing ones, or a recipe)
    - **Undo** and **Redo**
    - **Layout** (frame, note, auto-arrange, which way it flows, arrows)
    - **Runs**, **Debug**, **Sandbox**, **Versions** and **Pause**
  - On a narrow screen the toolbar is a bar along the bottom, and the function list closes itself when you pick a function.
- **Tools** at the foot of the function list: Template Studio, Explain a template, the Import manager, and Help and diagnostics.
  - Template Studio and Explain open without a function. The studio asks which function its helper goes into, or none.
- **The board's mode is shown.** With **Organise only**, a chip beside the function's name says so and leads to where Full manager is turned on (the integration's options).
- **The Key starts closed** on a new board, and when it's open, Fit leaves the function beside it instead of under it.
- **The sandbox's first dialog is short:** its warning and three lines, with what it can't show folded underneath.
- The list's header keeps only **+**: Import is in Tools. The pencil beside a function's name is gone: **⋮** edits it.

## 0.17.0 (2026-11-29)

- **Template Studio, rebuilt goals first** (Recipes → Template Studio, or a goal in the Recipes gallery). Say what you
  want to know, then answer a few questions in your own terms. The goals:
  - how many are on or open (or how many are below or above a line, such as batteries under 20)
  - whether any, all or none are
  - which ones (by state, or those below or above a line)
  - a number from several sensors: average, total, middle value, lowest, highest, or one less another
  - one sensor cleaned up: rounded, converted (°C to °F, W to kW, or your own × and +), from an attribute
  - whether a number is above or below a line
  - one entity put into words: a state said your way (Open and Closed), a number by bands (Low, OK, High), or as it is
  - how long it's been in a state
  - time until (or since) a date: a timestamp sensor, a date-time helper, a calendar's next event
  - a time of day, on chosen weekdays (overnight windows too)
  - several things at once (all of them, or any)
  - a sentence with values in it
  - around sunrise or sunset: the time of the next one, moved by minutes, for a time trigger
  - remember when it happens: the time something last changed (to a state), or another value as it was then
- **What it reads:** a label, an area, a floor, all of a kind, a group, or picked entities, narrowed by kind or device
  class; and what to do when one can't be told: leave it out, make the helper unavailable, or count it as 0.
- **Home Assistant answers as you build:** its own preview of the helper it would make, the value in your home now,
  whether it's available, and which entities it finds. The template it writes is Home Assistant's own idioms: a sensor
  that can't be told is unknown or unavailable, never a made-up 0 unless you ask for 0; a comparison waits until there
  is a number; a list of names is cut to the 255 characters a state can hold; a date with no time zone is read in
  Home Assistant's own.
- **Save helper** makes it through Home Assistant's own template helper setup, availability included, into the open
  function; **Copy YAML** gives it for `configuration.yaml`. A yes or no can be a switch, light, fan, lock or cover
  you control, and a number a number you set: say what turning it on, locking it, opening it or setting it does
  (an entity and its action), and Home Assistant's own template helper does it. Reopened, it keeps its actions.
- **What only YAML can make** (remembering what happened is a trigger-based template): the studio writes the YAML
  with an id to find it by; paste it, press **Reload and find it**, and Home Assistant reloads its templates and the
  studio adds the new helper to the function. On a phone the questions are one outline, with the value
  kept at the top.
- **Straight into an automation** instead of a helper, through Home Assistant's config API: a yes or no as a
  condition, a trigger, or a wait before its actions; anything as a variable its actions read, or in place of a
  template it already has. Undo takes it out.
- A template helper the studio made opens in it again from its box's **Edit**, read back from Home Assistant's own
  reading of its templates; one written the same way by hand gets **Edit in Template Studio** in Explain.
- The 0.15 Template Studio and its 17 recipes are gone: the new studio's goals cover them. Helpers they made stay as
  they are; their box's Edit opens Home Assistant's own editor, and Explain explains them.
- **Explain a template** (Recipes → Explain a template, or Explain on any box with templates): any template, step by
  step, as Home Assistant itself reads it. Each step is in plain words, with its own text and its value in your home now,
  worked out by Home Assistant. The view also gives the whole template's value, and says when it updates (what Home
  Assistant listens to, and how often it may render it again). An automation's or script's templates each get a tab,
  named by where they are.
- In Explain, a step inside an `a if test else b` is worked out only when its branch is taken; otherwise it says it
  isn't reached now, rather than showing an error the template itself never meets. A step on something in brackets,
  such as `(now() - x).total_seconds()`, takes its brackets with it.
- **Traps, with fixes:** the explainer points out what usually goes wrong, and each fix changes only that part of
  the template:
  - a filter that goes with less than meant (`(a + b) / 2 | round(1)` rounds the 2)
  - `float` with no default on something that can be unavailable
  - a state compared with a number
  - `states.sensor.x.state`
  - counting what `select` gives before it's a list
  - reading every state at once
  - a function this Home Assistant hasn't
  - changing a list in a loop
  - an entity that isn't there

  Every trap is checked against Home Assistant's own core.

## 0.16.2 (2026-11-29)

A careful look through everything 0.14 to 0.16 added, with what it found fixed, and Repairs for what's gone.

**New**

- **Repairs for what's gone.** A function whose automations or scripts use an entity, device, area, floor or label
  Home Assistant no longer has gets a Repair (Settings → Repairs) saying what and where, even with no board open.
  It's worked out from what Home Assistant itself says each one uses, leaves out automations that are turned off
  (they may be off on purpose) and what you've dismissed on the board, and goes away once nothing is missing.
- **The motion light turns off only what it turned on.** A light that was already on when someone came in, or that
  someone turned on by hand while it waited, stays on. With several sensors it waits until every one is clear, and
  motion while it waits starts the time over. Motion lights made with an earlier version still open in the recipe:
  save one there to get this.
- **Where used** also lists the automations and scripts that reach the item through its area, floor, label or device
  (an automation closing every cover in the garage, say), and says through what.

**Changed**

- **Share as YAML package** has moved into **Diagnostics** (About → Diagnostics…): tick *As Home Assistant YAML
  instead* for the open function's automations, scripts and helpers in one file, anonymised or with real names as
  for any diagnostics file. It now includes the helpers set up in YAML that the automations use, and keeps icons as
  they are. The function menu's Share item is gone: for sharing automations to use in another home, Home Assistant's
  blueprints are the way.
- **The automation recipes ask what fits:** the states of what you picked, motion sensors for motion and light
  sensors for light.
- **Where used** no longer says something is safe to change or remove when nothing uses it: it says what it looked
  through (automations, scripts, helpers, groups, scenes and Node-RED flows; not dashboards or other integrations).
- The version, Compare and Where used dialogs say what they mean in plain words.

**Fixed**

- **The left-open recipe** runs its "once it's closed" step when you've set it to remind again (it never ran then).
- **Compare** reads from the saved version to now ("What changed since …"): it had the two the wrong way round. It
  writes a sun trigger's offset as a time ("-30 min"), not "[object Object]".
- **Quiet automations** leave out ones made since the window began, so a new automation isn't "never run".
- **Deleting a function** keeps a piece that something outside it reaches through an area, floor, label or device,
  as it already did for one that names it.
- **Making a version active** with *Delete from Home Assistant* on a script or helper set up in YAML leaves it as it
  is and says so (Home Assistant can't delete those), as it already did for automations.
- **Two versions saved at the same moment** both keep what they saved.
- **Going to another function** right after an Undo (or anything else that changed a box's problems) no longer
  jumps back to the first one a moment later, where its menu would act on the wrong function.
- **After an update, before the restart**, an open board or one opened again keeps loading the files it started
  with, never some old and some new ones.
- **Anonymised diagnostics** keep Home Assistant's own words: with an entity named "Temperature" or "Motion", an
  `attribute: temperature` or a device trigger's `type: motion` was replaced too.
- **A Z-Wave device that Home Assistant splits into a group of endpoints** (a meter's clamp, say) lists its values on
  the sandbox's Z-Wave row. It listed none.
- **The sandbox** now matches Home Assistant in more places, each checked against Home Assistant's own code:
  - Time patterns run through the hour the clocks repeat when they go back (an every-15-minutes automation skipped
    that hour).
  - MQTT covers work out a position the same way (127 of 255 is 49 %, not 50 %), and a switch whose `state_on` or
    `state_off` is empty falls back to its payload.
  - A number set outside its range is refused (it set the nearest end instead): the run stops there unless the
    action has *continue on error*.
- **Closing the sandbox while it's still starting** no longer leaves the board marked as the sandbox, and opening it
  again then opens the new one.
- **Trying a recipe in the sandbox** under a name an automation already has runs it beside that automation instead
  of in its place. Saving one finds what it made by its ID, never by its name.

## 0.16.1 (2026-11-27)

- **Saved checks no longer raise false Repairs.** 0.16.0 re-ran saved checks inside Home Assistant with a simulator of
  its own and raised a Repair for each one it judged failed. That simulator wasn't the sandbox and got common
  automations wrong (run modes such as restart, a delay inside a choose, repeat), so working automations could show as
  failed checks. It's gone, and so are the Repairs it raised: they're cleared when the integration starts. Saved
  checks run in the board, by the sandbox, as before.
- **The sandbox matches Home Assistant when an event starts a chain.** When an automation started by an event changes
  something, Home Assistant runs whatever that change starts right away, before the first automation goes on. The
  sandbox waited until the first one finished, so a function where both change the same thing could end differently.
  The weekly comparison with Home Assistant's own core found it.
- **Turn off** on a quiet automation can be undone, like every other change the board makes.
- **Diagnostics** anonymise what you wrote in Template Studio and the recipes (labels, fallbacks, a state's words).
- The guide, "What it changes" and the About dialog now describe Template Studio, the recipes, quiet automations,
  Where used, Compare and Share as YAML package.

## 0.16.0 (2026-11-27)

- **Quiet automations.** The problems list has a second part, apart from what's broken: automations that are on
  but haven't run in 30 days, 90 days or a year (or have never run). Each one can be shown on the board, turned
  off, or dismissed.
- **Where used**, on any box's bar: every function, automation, script, helper, group, scene and Node-RED flow that
  uses it, and how (sets it off, checks it, changes it, runs it, reads it in a template), each a link.
- **Compare** a saved version with another or with the function as it is now, in plain words ("Waits 15 min instead
  of 10 min", "Run mode changed from single to restart"). Making a version active lists the same changes first.
- **Share as YAML package** makes a function's automations, scripts and helpers one Home Assistant package to copy or
  download, with names swapped for stand-ins unless you untick that.
- Saved checks were also re-run inside Home Assistant, raising a Repair for each one that failed. 0.16.1 took that
  out: it wasn't the sandbox and got common automations wrong.

## 0.15.0 (2026-11-27)

- **Template Studio** builds a template helper from what you want it to say, without writing Jinja: pick a goal (a
  yes or no, a number, a time or countdown, a piece of text), then a recipe, and answer its questions. It shows the
  template beside your answers, says what each line does, warns about the usual traps (a sensor that's unavailable
  breaking a number), lets you try values, and runs it in the sandbox before it exists. Saving makes an ordinary
  template helper through Home Assistant's own helper setup. A box with a template has **Template Studio** on its
  bar, to explain what it does.
- **Recipes**: the toolbar's Recipes menu has the notification builder, two automation recipes (an alert when
  something's left open or on, and a motion light) and Template Studio's recipes, with a gallery of them all.

## 0.14.0 (2026-11-27)

The board's code is now split into modules, served so an update always loads as one piece, and saved versions and
checks have stores of their own. On first start, saved versions and saved checks move to their new stores by
themselves; going back to 0.13.1 afterwards won't find them.

- **Dashboard card:** with the card option on, dashboards load a small loader that brings in the board only for
  administrators, where a card is.
- **Making an older version active** asks, for each automation, script and helper added since, whether to turn it off,
  take it out of the function and leave it, or delete it.
- **Restoring a version** only ever touches automations, scripts and helpers, whatever a saved version holds.
- **Diagnostics** anonymise names whatever their case, without touching words like "on" or "mode".
- **Sandbox and checks:** times in saved checks and the sandbox show as how long, not as a time of day; words like
  "states" in a template's text are no longer read as Jinja; Z-Wave and device steps of a saved check are described;
  an MQTT cover's position is right for 0 and for covers that close at the top; helpers that follow other helpers
  settle; `script.toggle` stops a running script; a time pattern keeps time over a DST change.
- **The board:** Home Assistant 2026.11's `exclude` in a target is read as what's left out; an action that doesn't
  exist is marked on its box and arrow; Back from a trace goes back to the drawer it came from; Z-Wave devices with
  several endpoints show their values; the debugger sees calls aimed at a floor or label.
- **Versions** find a renamed script and give a helper made again its own entity id.
- **The notification builder** finds a phone renamed in Home Assistant, and asks for a label on every button.

## 0.13.1 (2026-11-23)

The sandbox's controls are in sections now, each under a header: **Change something**, **Send an event**, **Run and
replay**, **Time** and **Settings**. Clicking a header folds its section away, and it stays folded the next time you open
the sandbox (a setting of yours only). On a phone, where the controls filled the screen, fold the ones you don't use.

## 0.13.0 (2026-11-23)

In the sandbox, the **Press** row lists every trigger of the function's devices, as Home Assistant lists them for its
automation editor, not only those the function's automations use: a remote's other buttons, a keypad's other scenes.
Where Home Assistant offers a choice for a trigger (a scene button pressed, held, released, pressed twice), a dropdown
beside it picks one, and a press starts every trigger it satisfies, so one set to held doesn't start on a press, and
one with no choice set starts on any. Triggers the automations use are listed first, with their choice in the name.

An MQTT device trigger is now what Home Assistant makes of it: an MQTT trigger on its topic and payload. Pressing one
sends that message in the sandbox, so everything on the topic hears it (the remote's event entity, an MQTT trigger on
the topic), and a message sent on the MQTT row with its payload starts it. Where its value template reads the payload
from JSON (`{{ value_json.action }}`), the message is that JSON. Nothing is published.

A **Z-Wave** row in the sandbox reports a value of the function's Z-Wave devices, as the node would: a lock's mode,
a door's state, a battery level, picked from the states the value can take. Automations with a Z-Wave **value
updated** trigger on it start, with From and To read as Home Assistant reads them, and the entities that show the value
follow (the lock locks, the door's binary sensor turns on), which starts the automations on those. The values the
automations listen for are listed first. The values come from the Z-Wave JS integration as it holds them, through a new
read-only command; nothing is sent to the node.

A Z-Wave scene button pressed in the sandbox is now what Home Assistant makes of it: the `zwave_js_value_notification`
event, which event triggers on it hear too, and the scene's event entity shows the key. A door's state reported is a
value only, as in Z-Wave JS, so a trigger waiting for a Notification event doesn't start on it; one the automations use
can be pressed on the Press row.

A Z-Wave device with hundreds of settings (its Configuration parameters) no longer crowds out the rest: a device's
values are listed with its settings last, up to 600 of them, so the values automations listen for are always there.

On a phone, a box can be moved again. Holding one picked it up only after a second, but the phone's own long-press
buzz comes at half a second, so a finger that moved then panned the whole board instead. A box is now picked up at half
a second, or as soon as the phone reports its long-press, and the buzz then is Home Assistant's own: the companion app
buzzes as it does for Home Assistant's buttons.

## 0.12.0 (2026-11-22)

A notification builder. In a function, **Recipes → Notification** (in the toolbar) writes an ordinary Home Assistant
script that sends a notification. Recipes is the home for purpose-built scripts like it. You pick:
- who gets it: people's phones (only when they're away, if you like), phones themselves, and speakers through
  text-to-speech when someone's home;
- how urgent it is (normal, time-sensitive or critical, sent the way each phone's app understands it);
- quiet hours, when phones get it silently and nothing is spoken;
- a tag, so a new one replaces the last;
- up to three buttons, each running a script, a scene or any actions, with what to do if nobody answers in time.

Each run's buttons have ids of their own, so a button on an old notification doesn't answer a new one, and once
answered the notification is cleared from every phone. **Edit** on the script's box opens it in the builder again
while it's what the builder made; once it's edited by hand, it opens in Home Assistant's editor. **Try in sandbox**
runs it there, saved or not, with its buttons to press; nothing is sent. Saving needs Full manager.

In the sandbox, every run has a context, as in Home Assistant (templates can read `context.id`). An event trigger in
`wait_for_trigger` has its templates rendered with the run's variables, and the buttons of a notification the
sandbox sent are there to press, by the ids it was sent with.

Versions are made active rather than restored. The version the function is now is pinned at the top of the Versions
drawer, marked active, with **Save** and **Save as copy**: active means its automations, scripts, helpers and layout
are all the same as what's there now. Change anything, boxes moved included, and the top row says **Unsaved changes**,
with **Save** (over the version the changes came from, after asking; the newest when none is known) and **Save as
copy** (a new version). The open drawer follows changes made elsewhere. Deleting a version lists what only it has (an
automation, script or helper still in Home Assistant but in no function, no other version, and used by nothing else),
each unticked; a ticked one is deleted from Home Assistant too (Full manager). A saved version now changes only when you save
over it on purpose. **Make active** (Full manager, where Restore was) makes the function what a version is; every
version stays as it was. If what's there now isn't saved anywhere, saving it first as a new version is ticked, so
nothing is lost unless you untick it. Before, going back to a good version from a throwaway could leave the good one
not marked active: Home Assistant writes a config back a little differently from how it was saved, so the two didn't
match exactly. The board now notes which version it made the function from, and that one is active.

In the sandbox, MQTT entities follow their topics. A message on a sensor's state topic (sent by you, or by an
automation's `mqtt.publish`) changes the sensor through its own value template, as Home Assistant would: binary
sensors, switches, locks, covers, selects, numbers, texts, device trackers, event entities and lights, with
availability topics, JSON attributes, `off_delay` and `expire_after`. Home Assistant's own order is kept (its MQTT
triggers hear a message before the entities on that topic change), and so are its quirks: a sensor that expects a
number and gets text keeps its state until a number comes.

On the board, an MQTT entity follows its topic there too. An automation that publishes to a topic now points to
that topic's box (it pointed to a box for the `mqtt.publish` action), and the topic's box points to each MQTT entity
on the board that follows it. The board asks Home Assistant which topics an MQTT entity follows whether or not the
entity is in the function, so the sandbox moves it when a message comes, wherever it sits on the board.

In the sandbox, an automation in single mode is no longer started twice where Home Assistant starts it once. A run
that waits for something goes on only after what's in hand is done, as in Home Assistant. There are three such
waits: the end of a delay, an `mqtt.publish` waiting for the broker's answer, and a restart waiting for the old run
to stop. Before, the sandbox let such a run finish at once, so it could start again when:
- its own `for:` trigger came due the second its delay ended;
- a group or min/max helper following the same change started it again after it published;
- two triggers of one event both restarted it (it toggled twice).

Home Assistant drops the second start in the first two cases and runs only once in the third, and now so does the
sandbox.

In the sandbox, the sun moves at sunrise and sunset only when something in the function reads it (an automation, a
script or a helper). Before, it moved every day whatever the function was, so a run of a few days filled the timeline
with sun changes nothing heard. The explorer also ran each of its tries on until nothing was due, and the sun is always
due, so each try ran a month ahead and **Show** replayed that month. Each try now stops a day after it starts, as the
explorer says.

Scenes and groups no longer draw arrows to the lights and devices they set or hold. Before, they drew arrows only
to the ones that happened to be on the board for other reasons, so a scene that sets a dozen lights looked as if it
set two. A scene's box now says how many it sets and a group's how many members it has; click one to see them. Their
arrows are the ones into what triggers on them or reads them (an automation started by the scene, a helper that
tracks it).

In the sandbox, an action on a device shows on that device's box. Before, the board showed the device as one box but
the sandbox looked for its entities, so it drew a temporary box marked "Not on this board" for something that was on
it. When a step reaches a device's entities, or the lights of an area, it says over that box what it did: the action,
which of the entities, and with what ("climate.set_fan_mode → Hall thermostat (fan_mode: on)"), or which of them
changed to what. The words stay over the box until a later step there says more, and while the run plays, a step with words
waits long enough to read them.

A state trigger that starts both ways is a new problem (amber). A trigger with From and no To starts on any change
away from the states it lists, so `from: [off, on]` starts the automation when the stove turns on and again when it
turns off. It's listed with the function's problems, and the sandbox's timeline says so when it happens, with Dismiss
beside it, in case it's meant.

The sandbox can now drive every kind of trigger. Every field is a list of what fits the function, with Other… to
type anything else:

- **Set** lists every entity the automations read first (including ones reached through an area or a device), and
  its values say why: "1101 · above 1100: CO2 high". An attribute a trigger reads, a light's brightness say, can be
  set beside the state, and an event entity can be pressed with the event type its trigger waits for.
- **Device triggers** made in the editor are followed: one on an entity (motion, opened, turned on, a sensor's value)
  as the state trigger it stands for, with device conditions and actions too. A device's own buttons (ZHA, Z-Wave,
  Hue, deCONZ, MQTT) are pressed from a new **Press** row, which also fires any other trigger the sandbox can't see
  coming (Z-Wave value updated, geo location).
- **Zones and the sun** are followed: a person entering or leaving a zone, sunrise and sunset with their offsets
  (sun.sun rises and sets on the sandbox clock), and zone and sun conditions, which were asked before.
- **Home Assistant starting or stopping, webhooks, tags, calendars and Assist sentences** each get a row when the
  function has one.
- **Scenes** set what they hold, **timers** fire Home Assistant's timer triggers, and a **script's fields** can be
  given when you run it.
- **The clock** shows the day and the time to the second. Advance by 1 second to a week, jump to what's due,
  sunrise, sunset, a time trigger or the edge of a time condition, or type a time; each thing coming up is a
  button that runs the clock to it.
- Saved checks keep and replay all of it.

Any problem can now be ignored for good. It leaves the count and isn't listed under Dismissed either, even if it goes
away and comes back. The problems list says how many are ignored for good and can bring them back as dismissed.

The sandbox is now a debugger. Its drawer has four tabs:

- **Timeline**, as before, with a plain sentence over each thing you did ("Motion turned on: Hall light on, timer
  started"). Click any line to see the run's variables at that moment (`trigger`, `repeat`, `wait`, a response).
  **Undo** takes back your last step and **Again** repeats it.
- **States**: every entity in the sandbox with its state and attributes, the ones that changed first, each one
  editable in place.
- **Explore** tries everything the function can be given, one thing at a time from the same start (a day passing,
  every value Set offers, every button, webhook, tag and sentence), and reports what never happens, conditions that
  are never true, two automations fighting over one entity, and loops.
- **Coverage** marks on the board what ran and what didn't: triggers never fired, conditions only ever true or only
  ever false, choose options and else branches never taken.

**Step** runs one step at a time: each run waits before every condition and action until you press Continue.
**Pause here** on a box's bar makes runs of that automation wait at each step. **How a device answers** makes a
device slow (a cover is opening first), fail (a lock jams) or go unavailable. **What if** has ready-made situations:
everyone leaves or comes home, a power cut and power back, sunset, sunrise, the night, a morning, a day, a week. The
clock can run by itself, from real time to 600 times faster. A box's bar suggests values to set, and Enter in a value
sets it.

The sandbox now does what Home Assistant does in places it didn't. Every case below was found by a new test that runs
the same homes in the sandbox and in Home Assistant itself, step by step, and compares them:

- An automation's conditions are checked when it's triggered, before its mode. A restart-mode automation whose
  conditions fail no longer cancels the run it already has going, and a queued run keeps what its conditions said
  when it was triggered.
- When one change starts several runs, they go in Home Assistant's order: each run goes as far as it can at once
  before the next trigger is looked at, and a change a run makes meanwhile waits its turn. So two triggers of one
  automation on the same change both run; an automation that turns on what it triggers on runs again once it has
  finished (but is "already running" if it changes it after a delay); and a wait doesn't hear the change that
  started its own run. In the garage example, opening the door now also runs "restart timer when reopened", as it
  does in Home Assistant: the timer the first automation just started is already active when its condition is
  checked.
- Queued mode's maximum counts the runs waiting in the queue, as Home Assistant's does.
- A paused timer started again goes on from where it was paused. Before, it started over with the wrong time.
- Setting a number outside its range, or a select to an option it doesn't have, stops the run with Home Assistant's
  error. Before, the sandbox clamped the number or set the option and carried on.
- `automation.trigger` waits for the run it starts, as a script call does.

Helpers that follow what they read now do so in the sandbox: template sensors and binary sensors, min/max sensors,
threshold sensors, and binary sensor, light and switch groups. They use Home Assistant's own rules (a min/max's
rounding, a threshold's hysteresis, a group's "all"), and they change before any automation hears the change. The
drawer lists them when it opens, and each change says what it followed. Saved checks replay them the same way.
Other helpers worked out from something (a derivative, a utility meter, statistics) stay as they are unless you set
them. The integration's `functions_board/sources` answer now carries each helper's rule for this.

**Whole home** (a box in the sandbox's intro and its Home row) also runs the automations outside the function that
start from what it reads or changes, and the ones those reach in turn. Opening the garage door then also turns on
the porch light, if another automation does that. They run in the sandbox only, show beside the board as not on it,
and are left out of the function's coverage. A check saved this way keeps them and replays them. The choice is kept
with your display settings.

**Replay** in the sandbox replays a period from Home Assistant's history: last night (18:00 to 08:00), or the last 6,
12 or 24 hours. The sandbox starts from your home as it was then and gets the real changes of everything the function
reads, in order. Afterwards it shows how that compares with what really happened: when each of the function's
automations ran in your home and in the sandbox, and what the function changed on its own. Anything that differs is
listed with when. It only reads the history, and the replay can be saved as a check.

The sandbox knows a few integrations better. A **Notification** row lists the buttons the function's notifications
would have. Pressing one fires the event your phone's companion app does (`mobile_app_notification_action`, or the old
iOS one if that's what the function listens to), so the automation answering it runs. A link button isn't listed.
The MQTT row now suggests a Zigbee2MQTT button's action as the JSON it really sends (`{"action": "single"}` for a
trigger reading `value_json.action`). For Frigate's topics it offers what Frigate sends: a person or a car seen and
gone, a label's count on a camera, and motion.

Saved checks can be edited and shared. **Edit** changes a check's name, moves its steps earlier or later, changes
what a step sets or how long it lets pass, takes a step or an expectation out, and adds an expectation ("Garage
Door ends as closed", "Close garage runs to the end"). **Share** gives the check as text to copy, and **Import**
adds one pasted from another board. An imported check keeps only what a check can hold, and runs at once on this
function's configs.

## 0.11.0 (2026-11-20)

Import finds more of the systems you've built, and lets you decide where one ends and the next begins.

It now groups more than automations that share a helper or a script. It also groups automations that start from
the same device (a garage door's sensors, a generator, a switch's buttons), with the few that operate it, and
automations whose names say they belong together ("Generator: …", "Mailbox opened", "Mailbox emptied"). An
automation that only turns other automations on and off joins them, and a scene several automations turn on
links them. A helper or script shared by systems with different names joins only the one named like it, as one
filed under different categories already did.

When two groups may be one system, the import offers to merge them and says why: one turns the other's
automations on and off, uses or checks one of its helpers, changes what it starts from, both start from the
same device, or both are filed under one category. A merged group lists the groups it's made from and can be
separated again, and **Merge into** joins any two. Nothing is merged unless you choose it, so a bedtime button
that also arms the night alerts can be imported with them, or on its own. The "Also join automations that meet
at a device" checkbox is gone: that's now an offer to merge.

While the board reads Node-RED, the import also reads your flows: the scripts a flow runs and the helpers it uses
are grouped with it, and a flow's tabs named alike go together. The flow is listed with its group; it can't
carry a label, so it isn't added to the function.

A Node-RED flow on a disabled tab now shows as disabled on its box, and a disabled node no longer counts.

**Delete function and its items** never deletes what's shared. A piece that's also in another function, that
something outside the function uses (an automation, script, group, helper or Node-RED flow), or that was set up
together with something outside it, stays where it is: the dialog says why, and it only leaves the function. It
stays in its other functions until nothing else has it. Before, the dialog warned about such pieces but deleted them
unless you unticked them.

Restoring a saved version works the same way. An automation, script or helper added since the version was saved
that's also in another function, or that something outside this function uses, is never turned off or deleted:
it's only taken out of the function you're restoring, and the dialog lists it apart with the reason. And when
restoring writes back an automation, script or helper that's also in another function or used elsewhere, the dialog
warns that it changes there too, and names where.

## 0.10.0 (2026-11-19)

The board's insides are rebuilt. Nothing it shows or does is meant to look different, and your saved functions,
layouts and versions are kept as they are (0.9.2 reads anything this version saves). What changes is how sure it
is of what it knows, and what it does when something goes wrong.

Fixed: an automation turned off, or a device gone unavailable, after you opened a function didn't show as a
problem until you opened the function again. It now shows as soon as Home Assistant says so.

Fixed: a configuration read just before you saved it could come back after the save and be shown, for up to a
minute, as if it were the saved one. And a restore planned right after something was deleted in Home Assistant
now sees the deletion.

Fixed: a board you'd left (another sidebar entry opened, a dashboard view left) went on counting problems in the
background, and could show a message, for up to a minute afterwards. Everything it waits on now stops when you
leave and starts again when you're back.

Fixed: a dashboard card you came back to, or a board left open while Home Assistant restarted or the connection
dropped, didn't hear what changed meanwhile: an automation saved in the meantime kept its old arrows, and a
function made or deleted on another board didn't show, until something else changed. It now reads it all again
when it's back.

When the board asks Home Assistant the same thing twice and the answers come back out of order, the older one no
longer wins. Every call now has a time limit, and a call that fails is no longer dropped without a trace: the
Diagnostics file lists what failed since the board opened (anonymised, only the kind of call and the error code).

The list, header, boxes and side drawer now update what's on the screen instead of drawing it again, so the
keyboard focus stays where it was when they change.

Behind it, for anyone working on the board: the board's code is in parts (a clock for every timer, one link to
Home Assistant, a store of what it knows with the time it asked, one table of actions per view, drawing in place,
and parts that don't reach into each other's state), each held to its rules by the tests. Every view is kept as
a snapshot, and every board test also runs with Home Assistant answering late and out of turn.

## 0.9.2 (2026-11-19)

Fixed: a function another admin made could be deleted from the shared store. If you left the board and came back to
it within ten minutes in the same browser tab, the board reused the lists of labels and entities it had fetched
before you left. A function made on another device in the meantime wasn't in those lists, so the board dropped it
from the list of functions and deleted its layout for everyone. The board now fetches the lists again whenever the
old ones don't know every function in the shared store.

## 0.9.1 (2026-11-18)

Fixed: the sandbox got **and**, **or** and **not** conditions wrong (since 0.7.0). An "and" passed as soon as its
first condition was true, an "or" passed even when none was, and a "not" let the run go on when what it held was
true. So in the sandbox, and in saved checks, an automation could run when it wouldn't in Home Assistant, or stop
when it would run. Plain lists of conditions, and choose and if blocks, were right. If a saved check passed only
because of this, it now fails, and shows on the board as a problem.

Fixed: closing a dialog or the side drawer could leave the keyboard focus on a box instead of the button that
opened it, when the board had redrawn that button in the meantime (the function list redraws whenever a count
changes). Focus now goes back to that button. And a box that has focus keeps it when the board is drawn again
around it.

Fixed: since 0.9.0, the bar that follows a run on the board (from Runs or the debugger) showed every step as
"Clock to what's due" instead of what happened (Garage Door → Open, ran Garage: left open …). The saved checks'
steps had taken over its wording.

Fixed: a state set with Test → Simulate a state could lose its "simulated" mark on the box at once, when Home
Assistant's word of the new state reached the board after its answer to setting it (more likely on a busy Home
Assistant). The mark now stays until the device or its integration really reports again.

Fixed: when you draw an arrow, the choices of what it means (a light turned on, turned off …) came in whatever
order Home Assistant listed them, which changes from one start to the next. They now come in the same order every
time.

For contributors: the test system was rebuilt as a whole; `tests/README.md` explains it. One runner
(`sh tests/run.sh`) whose result comes from the reports, with a self-test proving a failure can't pass unseen; a
fresh, isolated Home Assistant for every run; the board tested on a fake Home Assistant, in parallel, kept honest
by a contract test against the real one; mutants (`tests/mutants.json`) proving each check can fail, which found
the bugs above; flaky tests reported rather than hidden; and weekly runs against Home Assistant's beta, every
mutant, a strict run with the size budget, and the README's pictures (retaken for this release).

## 0.9.0 (2026-11-18)

Improved: **accessibility.** The board was checked with the axe-core accessibility rules (WCAG 2.2 AA) in every
view, in dark and light mode, and with the keyboard alone, and what turned up is fixed:
- Text is readable in light mode: red, amber and blue labels, links, white text on coloured buttons and badges,
  and the boxes the sandbox fades are darker or reworked where they were too faint (4.5:1 or better).
- A box's spoken name now says everything it shows, including its problems; the list's count is read as
  "2 problems", not just "2".
- The side drawer (debugger, runs, sandbox, an editor) is a named region: focus moves into it when it opens and
  goes back to the box or button you came from when it closes.
- The find box and notes show where the focus is.
- If your system asks for less motion, flows on the board show their last step at once instead of playing, the
  dots along the arrows and the pulses stop, and the view jumps rather than glides.

New: **saved checks.** Do something in the sandbox (open the garage door, let the clock run), then **Save as a
check**: the board keeps the steps, the states and the time they started from, and what came of it, which you
tick (the door ends closed, "Close garage" runs to the end, an automation is stopped by its conditions or doesn't
run at all). The check is replayed on the function's current configs every time they change, and when you open
the function. If it stops passing, the function shows it as a problem, saying what happened instead ("Garage Door
ends closed (got open)"). **Replay** plays it in the sandbox, step by step on the board. Answers you gave the
sandbox (is it after sunset?) are given again; a question it hasn't been asked before makes the check unsure
rather than passing. Checks are kept with the function's layout and shared like everything else on the board.

Fixed: anonymised diagnostics now also replace the IDs of areas, floors, labels and devices that Home Assistant no
longer knows (an automation still pointing at a deleted area), which were left as they were.

Fixed: anonymised diagnostics now also replace the names inside MQTT topics (`home/kitchen/light` keeps its
shape and protocol words like `zigbee2mqtt` and `set`, not the names).

New: **problems.** Home Assistant doesn't warn when something an automation uses is renamed or removed; the
automation just stops doing its job. The board now finds what each function's automations and scripts point at
that isn't there or can't work: an entity that doesn't exist (renamed or removed), one no integration provides,
a device, area, floor or label that's gone, an action whose integration isn't set up, an automation that couldn't
be set up. Those are red. Unavailable or disabled things and automations that are off are amber, since they may
be on purpose (not while the function is paused). Each function in the list shows how many; the header has a
**problems** chip that opens the list, with what each one is in, **Show** and **Edit**; and the boxes and arrows
involved are marked on the board. It replaces the list's old "something is unavailable" dot.

New: **dismiss a problem** you know about (a device unplugged for the winter). It leaves the count, the list's
badge and the marks on the board; when it was the only one, the problems chip goes too. A **Dismissed** button in
the header lists what you've dismissed, with **Bring back**, and the toast after dismissing has Undo. Dismissals are
kept with the function and shared between administrators, and one is forgotten once its problem has been gone for
a day, so a problem that comes back later shows again.

## 0.8.2 (2026-11-18)

New: **Diagnostics… in the About dialog.** It makes a file for an issue or a forum post, and you choose every time,
with nothing ticked to start with: **anonymised** (names, IDs, addresses, keys and free text replaced with
stand-ins, the same one wherever a thing appears, so the problem's shape is still there) or **with real names**.
You can add a snapshot of the open function as it is now and any of its saved versions; each version in the
Versions drawer has its own download button. The file is made in your browser and saved on your device; nothing
is sent anywhere. Home Assistant's own Download diagnostics is now anonymised too, with the board's layouts and
settings in it instead of only sizes.

New: **privacy checks** on every push, each shown to fail when its rule is broken: the board's code can reach
nothing but your Home Assistant; the integration's Python has no network code; anonymised diagnostics hold none
of the test data put in every field, and the log never holds the board's notes, layouts or snapshots; on a real
Home Assistant, every request the board makes goes to that Home Assistant, no connection comes from the
integration, and its data is stored only in its own files and can't be read without logging in as an
administrator. The README's new **Privacy** section has the details.

Changed: the board now refuses to open, or fetch from, anything but a path on your Home Assistant (the drawer's
pages and Node-RED's flows), so a bad address from elsewhere can't send it somewhere else.

## 0.8.1 (2026-11-18)

Changed: **restoring a version no longer saves a backup copy every time.** The restore dialog has a box, unticked
unless you tick it, to save what's there now as a version first, and it says whether what's there now is already
one of your saved versions. Switching back and forth between versions no longer leaves a "Before restoring …"
copy behind each time. When there's no backup, Undo goes back to the saved version the function matched, if any.

Fixed: in the **Key**, "simulated state" could wrap onto a line of its own, away from its mark. It now has its
own line, with its mark.

The README's pictures are new: the sandbox playing a run on the board, a version open in a tab, a function
flowing top to bottom, and everything else as the board looks now.

## 0.8.0 (2026-11-17)

New: **versions** of a function, to save it as it is, compare, try one in the sandbox, and switch back.

- **Versions** in a function's toolbar saves a named snapshot, with a description: the configs of its automations
  and scripts, its helpers' settings, what's in it, the devices its steps use, and its layout. The drawer marks the
  version the function matches right now. Saving changes nothing in Home Assistant; versions are kept by the
  integration (`.storage/functions_board.versions`, at most 50 per function).
- **Open a version in a tab** beside **Now**, which stays marked as the active one. The version's board is drawn
  from its saved configs, with what's changed since or only in that version marked, and it can't change anything.
  Open it in a new window to see both side by side.
- **Try a version in the sandbox** without restoring it.
- **Restore** (Full manager) puts the function back, through Home Assistant's own config APIs. A dialog lists every
  change first; what's there now is saved as a version of its own; you choose whether automations added since are
  turned off or deleted; and a device its steps used that's been replaced can be swapped for the new one with
  Home Assistant's device picker. Items defined in YAML are listed as not restorable.

Changed: the **sandbox's fields are lists** of what fits, so you don't need to know what to type. Set offers the
states the entity can take (its current one marked "now", plus unavailable and unknown), Event the event types the
function listens for and the data its triggers look for, MQTT its topics and the payloads its triggers wait for.
Each list ends with **Other…** for anything else.

## 0.7.2 (2026-11-17)

Shared lines are easier to follow.

- **Point at a box to trace its arrows.** When arrows share a line, pointing at a box draws its arrows on top, end
  to end through the shared part, and fades the other arrows on that line. On a touch screen, select the box: its
  arrows stay traced until you select something else.
- **No more coloured dots** at branch points and on the boxes' points: matching sixteen colours across the board
  didn't work. Where an arrow leaves a shared line there's a small plain dot, so a branch reads as a join, not a
  crossing (crossings hop).
- **The sandbox's flow follows the steps.** If a whole run reads at a comfortable size it's framed at once;
  otherwise the board glides to each step as it plays (or as you step through), zooming out only when one step
  doesn't fit, instead of zooming out to fit everything.

For contributors: the test kit keeps a separate login for the test and demo Home Assistants (starting the demo
one no longer loses the test one's password), `apitest.py` finds the running instance's config folder on its
own, and `setup.sh` installs the demo integration's requirements before Home Assistant first starts (they're
read from Home Assistant's manifests; installed during startup, they raced it and CI sometimes started without
the test entities).

## 0.7.1 (2026-11-17)

New: the sandbox **plays what you set off on the board**, step by step, so you can follow it on the wiring and
not only in the list.

- **One flow per thing you do.** Set a state, fire an event, run an automation or move the clock, and everything
  it sets off is played on the board one step at a time: the arrow each step goes along lights up and a dot runs
  along it, each step gets a **number** (on the board and beside its row in the drawer), and the box it reaches
  pulses. What the flow doesn't touch stays readable, a little dimmed.
- **Checks on their arrows.** A condition the flow checked shows ✓ or ✕ on the arrow from what it read, with why
  on hover.
- **Temporary boxes** for what isn't on the board: the event or sensor a run stood in for, an MQTT topic a script
  publishes to, a notification, an event an action fires. They're dashed amber, placed next to what they touch,
  and gone when you clear the flow or close the sandbox. A message to `…/set` goes to the topic's box if the
  board has it.
- **Step through it.** The bar under the board names each step (who runs what, who checks what, who waits) with
  ◀ ▶ to step, **Replay**, and **Clear**. Clicking a row in the drawer, a step number or a temporary box goes to
  that step.
- **What's waiting:** a box with a delay or timer running shows how long is left, on the sandbox's clock.

## 0.7.0 (2026-11-17)

New: a **sandbox**, to try a function out without anything changing in your home, and functions that can flow
**top to bottom**.

### Sandbox

- **Sandbox**, in a function's toolbar, runs the function on a copy of its states with its own clock. Set a
  state, fire an event, send an MQTT message or run an automation, and the drawer lists what the function does,
  step by step: what triggers, which conditions pass or fail and why, what each action changes, and what that
  sets off next. The chain lights up on the board, boxes show the sandbox's states, and what the sandbox changed
  is marked in amber. Closing it puts the board back to your home's states.
- **Nothing reaches your home.** The sandbox reads your states once when it opens and asks Home Assistant to
  render templates. It never calls a service, fires an event, publishes to MQTT or sets a state, and it works in
  Organise only mode too. While it's open, test buttons and the Test dialog act on the sandbox, and Pause is off.
- **A dialog when it opens** explains what it's for and nine things it can't show you (only the board's
  automations run, devices don't answer, and so on). Tick **Don't show this again** to skip it; the **i** in the
  sandbox's title bar shows it any time.
- **Its own clock.** Delays, timers, `for:` durations, time triggers and time patterns run on the sandbox clock:
  +1 min, +10 min, +1 h, or **Next** to jump to the next thing due.
- **Real templates.** Home Assistant renders them, reading the sandbox's states and clock: `states()`,
  `is_state()`, `state_attr()`, `is_state_attr()`, `has_value()`, `states.x.y`, `states[...]`, whole domains,
  `states | ...`, `expand()`, `now()`, `utcnow()` and `today_at()`, as functions, filters and tests. Templates
  that read locations (`closest()`, `distance()`) are marked partly real.
- **Triggers:** state, numeric state, event, MQTT, time, time pattern and template triggers (with `for:`), and
  Home Assistant's per-entity triggers (`light.turned_on`, `door.opened`, `lock.unlocked`, `event.received`,
  thresholds and the rest, with `behavior` and `for`) by the same rules as Home Assistant's own. Triggers it
  can't follow (zone, sun, start, webhook, device) are named when it opens; **Run** an automation as if any one
  of its triggers fired, so `trigger.id` conditions and `trigger.` templates work.
- **Conditions and actions:** state, numeric state, template, time, trigger and and/or/not conditions; service
  calls on helpers, lights, switches, covers, locks, climate, timers, counters, selects and more; scripts,
  `choose`, `if`, `repeat`, `parallel`, `variables`, `wait_template`, `wait_for_trigger`, `stop`, `mqtt.publish`;
  run modes (single, restart, queued, parallel). One change that leads to more than 2,000 steps is stopped as a
  loop.
- **What it can't know, it asks:** a sun, zone or device condition, or a template Home Assistant couldn't render.
  Notifications, TTS and log messages are listed as messages; any other call it doesn't know the effect of is
  listed as one it would make.

### Top to bottom

- The **Auto-arrange** button opens a menu: Auto-arrange, Flow left to right, Flow top to bottom. Each function
  keeps its own direction; left to right stays the default.
- Top to bottom, what sets things off is at the top, arrows leave a box by its bottom edge and enter the next by
  its top, and the dots for connecting sit on those edges. The same rules hold both ways: arrows 16 px apart,
  none through a box, a hop at every crossing. Rows that would get too wide wrap: inputs move up a row and end
  points down a row.
- Switching direction lays the function out again and lets go of boxes kept in place, and says so. Undo puts
  the direction, the places and the kept boxes back.

### For contributors

- The test setup is in the repository: `sh tests/setup.sh all` builds a throwaway Home Assistant, the demo
  setup and the test tools; `sh tests/run-all.sh --e2e` runs every suite. A new suite checks the layout of large
  functions in both directions. GitHub runs all of it on every push. `CLAUDE.md` describes the code, the tests
  and the conventions.

## 0.6.2 (2026-11-17)

- Node-RED flows: the board no longer signs itself in to the Node-RED app. Before, when the app's page didn't
  answer, it asked the Supervisor for an ingress session and wrote that session's cookie itself. Now it reads
  the flows only once Home Assistant has let your browser in, which it does when you open Node-RED from the
  sidebar. Until then, the Key says so, with an **Open Node-RED** button that opens it in the board's drawer;
  closing the drawer reads the flows again.
- The flows last read are kept by the integration, so every board on every device (the phone app included)
  still shows them when Node-RED's page isn't open to it, marked "as of" the time they were read. A read on
  any device updates the others. What's kept is the summary the board draws from: group and tab names and the
  entity IDs they use, no flow code. A kept flow box opens Node-RED through Home Assistant's own page.
- Node-RED is still read only while Node-RED flows is switched on in the Key: when a function opens, and again
  when you close Node-RED in the drawer.

## 0.6.1 (2026-11-16)

- Every place two arrows cross without meeting now gets a hop. Before, a crossing within about 20 px of a turn,
  or closer than 14 px to another hop on the same line, was drawn without one (about 40% of crossings on a busy
  board). Crossings close together now share one wider arch, and a turn right beside a hop is drawn a little
  tighter to make room for it.

## 0.6.0 (2026-11-16)

New arrows and a new automatic layout.

- Arrows are coloured by what they do: orange for what sets something off, blue for what it changes, aqua for
  running a script. Checks stay grey dashed and template reads grey dotted. The colours were checked for colour
  blindness in both the light and the dark theme. The Key shows them.
- Arrows run square-cornered with rounder turns, always left to right: out of a box's right side, into the next
  one's left side, in lanes in the gaps between columns. One that goes back runs round the outside of the boxes.
- Each side of a box has three points, shown as small dots, where arrows leave and enter. Up to three arrows on a
  side each have a point of their own and their own line. More than three share the three points (split by kind
  and by where they go): the arrows at a point run as one line that branches, with a dot at each branch. Where two
  lines cross without meeting, one hops over the other, so a dot always means a branch and a hop a crossing.
- Each arrow on a shared line has a colour of its own (sixteen, used in turn across the function), on the dot
  where it branches off and on the point at its own end, ringed in the colour of its kind; where the shared line
  just splits, the dot is plain.
- Arrows running back (right to left) carry small arrowheads along the way, so their direction reads at a glance.
- In Full manager, drag from a box's right-hand point to another box to draw an arrow out of it, or from a
  left-hand point to draw one into it.
- A short step up or down in the middle of a level run is straightened out where that's clear.
- No two arrows run alongside each other closer than 16 px. The automatic layout widens each gap between
  columns to fit the arrows that turn in it, and a last pass moves any run that is still too close to the nearest
  clear spot.
- Boxes line up with what they connect to, so a chain runs straight across instead of zigzagging.
- Separate chains in one function are laid out on their own and packed together, the big one first, the others
  beside or under it, instead of being spread through one set of columns with gaps between.
- A function too wide for a screen folds into rows, cut where the fewest arrows cross.
- Arrows > Style > Curved arrows brings back the curved arrows, which take the shortest way between facing sides.
- Arrange is now Auto-arrange: one click lays the function out automatically, for functions you made as well as
  imported ones, boxes you moved by hand included, and Undo puts your own arrangement back. It no longer asks
  first.
- Keep in place, in a box's bar, leaves that box where it is through Auto-arrange (it shows a pin); the rest is
  laid out together, clear of the kept boxes. Let Auto-arrange move it takes the pin off.
- An import runs Auto-arrange on each function it makes or adds to, so new pieces don't land in odd places; boxes
  kept in place stay put.
- Moving a box by hand keeps all the others where they are from then on, until Auto-arrange. Before, the boxes
  still placed automatically could shift round the one you moved.

## 0.5.5 (2026-11-16)

- Nothing changes in the board. The Marketplace (HACS) checks now run in full, with nothing skipped, which the
  Marketplace's default list requires; this is the release made after that clean run.

## 0.5.4 (2026-11-15)

- Phone app: Edit, Traces, new automations, scripts, scenes and helpers, and a device's page open Home Assistant's
  own page full screen instead of in the drawer, where the app's sign-in can't reach and the editors never loaded.
  The app's Back and the editor's own back arrow return to the board, and anything created there still joins the
  function.
- Coming back to the board from an editor is quicker: the new board draws with the registries and trigger and
  condition descriptions the last one loaded, then checks the registries again behind the scenes and redraws
  only if something changed while it was away.
- Touch: a box, frame or note moves only after it has been held still for a second; it lifts to show it's picked
  up. A finger that moves sooner pans the board, so swiping across boxes no longer drags them.

## 0.5.3 (2026-11-15)

- A box's bar wraps onto a second line when it doesn't fit beside an open drawer or on a narrow screen, instead
  of running under the drawer.
- Debugger: Clear keeps what happened before it out of the list, also when the runs are read again.
- README: a tour with screenshots of the board, menus, debugger, tests and the arrow editor, and credits.
  `tests/e2e/screens.js` takes the screenshots on the test setup.

## 0.5.2 (2026-11-15)

- Helpers and scenes have Edit in their bar, like automations and scripts: a helper opens on its settings (where
  its options are, and a template helper's template), a scene in the scene editor. Double-click and Enter do
  the same. Something set up in YAML without a unique ID says why it can't be edited from the UI.

## 0.5.1 (2026-11-15)

Ready for translations, and one false loop fewer.

- Every text the board shows is in one table, `STR.en`, keyed by id. A translation is one more table named by
  Home Assistant's language code; ids it leaves out stay English, and `pt-BR` falls back to `pt`. Counts take the
  plural forms the language needs. The board follows the user's language, also when it changes while the page
  is open. A table can be tried from the browser console before it goes into the file.
- An automation that turns a light off when its brightness crosses a threshold is no longer marked as a loop:
  a light that is off has no brightness, so turning it off can't fire the trigger again.
- README: the Full manager, the developer tools, Node-RED, the card option and what the arrows follow now.

## 0.5.0 (2026-11-15)

Developer tools on the board, an arrow editor and Node-RED flows.

- Test (Full manager): a helper changes through its own actions, any other entity gets a simulated state that
  stays marked until its device reports, events are fired with the data their trigger expects, automations
  run with or without their conditions, scripts with their fields, notifications are sent with their
  templates filled in. A test can be kept on the board as a button. The first test of a session asks first;
  every test is written to the logbook and can't be undone.
- Live checks: a tick or a cross on each check arrow says whether that condition passes right now. Hovering
  an arrow that comes from a template shows its value now.
- Watch triggers arms an automation's triggers without running it: its trigger arrows pulse whenever one
  would fire, even while it is off. Pause plus Watch is a dry run.
- Monitor boxes list the last 10 events of one type, or MQTT messages on a topic, while the function is open.
- Debug panel: what happened to the function in the last 15 minutes and from now on (the logbook, the action
  history and the traces), with what caused each step. Picking a step lights the chain that led to it, one
  step at a time. Selecting an automation says why it did or didn't run, down to the condition that failed.
- A run from the Runs list or the debugger lights the arrows it actually used, with its trace in a bar.
- Notification boxes: Messages lists what they sent lately, from the traces.
- Arrow editor (Full manager): drag from a box's handle onto another box to add a trigger, a check, an
  action or a script call, chosen from Home Assistant's own lists, with the YAML shown and checked before it
  is saved. Click an arrow to remove what it stands for. Every change is on the undo stack.
- Node-RED flows (off until switched on in the Key): each wired group in a flow tab is a box wired to the
  pieces it triggers on, reads, changes and runs. Read in the browser; nothing is stored.
- Keyboard and screen readers: boxes are named buttons that say what they are wired to, the arrow keys move
  along the arrows, dialogs keep the focus.
- Trigger-based template sensors show what they read.

## 0.4.0 (2026-11-15)

A full manager, more of the wiring, and arrow tools.

- Storage: one layout per write with a revision each, so two boards editing different functions never
  overwrite each other; saves no longer go into the recorder database. Store version 1.2 (v0.3 still loads it).
- Integration options: Organise only (default) or Full manager, and a switch that makes the board
  available as a dashboard card without adding a resource by hand. The page's address carries a hash of the
  board file, so browsers always load the current one.
- Full manager: Delete function, Delete function and its items, and Delete on a box (automations, scripts,
  scenes, helpers made in the UI, helpers set up by integrations), with a second step listing what goes and
  what still uses it. Undo brings back everything except helpers set up by integrations.
- Arrows for area, floor and label targets, purpose-specific triggers (light.turned_on, door.opened...),
  what template and other derived helpers read, scenes and groups, notification buttons and the automations
  that answer them. Loop detection understands all of these and no longer flags setting the state that
  triggered you.
- Arrows menu: highlight modes (chain, upstream, downstream, both, with a reach of 1 to 6 arrows) and filters
  per arrow type. Arrows attach to the facing sides of their boxes, spread out, and route around boxes.
- Each function has its own address; Back and reload work. Find anything from the top of the list.
- Import shows what is left over and how much is covered; optionally joins automations that meet at a device.
- Unwired pieces say why; new boxes appear next to their most connected neighbour.
- Diagnostics download; backend unit tests; end-to-end tests in the repo.

## 0.3.1 (2026-11-15)

Fixes from the first week on a real setup, plus undo.

- Pause remembers which automations were on; Resume turns only those back on. Resume shows while the
  function is paused, even if one was switched back on by hand.
- Running boxes keep their shape (their class clashed with the Runs list rows).
- Existing always adds to the function on screen, names it on the Add button, and doesn't jump away.
- Items made in the editor drawer keep the function's label after Home Assistant's save dialog rewrites
  labels and categories, and show near the middle of the board.
- Saving an automation or script redraws its arrows at once.
- "Take off the board" is now Hide from board. Creating a function with a name that's taken explains why and
  offers to put the hidden function back with its layout.
- Helper opens a menu of helper types (and Scene); each opens Home Assistant's create dialog directly.
- Undo and redo (Ctrl+Z, Ctrl+Shift+Z, toolbar) for moves, Arrange, frames, notes, adding and removing items,
  imports, new functions, hiding, Pause and Resume. Toasts offer Undo.
- Import skips pieces without a unique ID (YAML automations without id:), says why, and still finishes.
- Fit zooms out to show a wide system whole on a second press; the action bar stays on screen.
- On a phone, leaving the page no longer leaves the board re-fitting itself in the background.
- Stored colours, ids and positions are checked before they reach the page; layouts of deleted labels are
  pruned; a change made just before leaving is saved.

## 0.3.0 (2026-11-14)

First version as a Home Assistant integration: a Functions page in the sidebar, layouts shared between
administrators, an import manager that finds the functions already in a setup, live states and runs.
