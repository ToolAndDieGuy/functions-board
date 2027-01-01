# The sandbox and saved checks

The engine (`lib/sandbox/`), what a check may hold and when it can't say, and how both are held to Home Assistant.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

## The sandbox is Home Assistant (0.39.0b16)

Until 0.39.0b16 the sandbox was written by hand: 4,000 lines of JavaScript that did what Home Assistant does. Every verdict was that copy agreeing
with itself, and most findings of six outside audits were a place where it did a little less than Home Assistant and answered all the same. So
the copy is gone. A scenario is played by **Home Assistant's own core**: its bus, state machine, triggers, conditions, scripts, templates, services,
automations and helpers, of the very version that is installed. **Nobody writes down again what Home Assistant does**: when something there is
missing here, it is set up from Home Assistant's own code, or the answer says that it isn't known.

**Three parts, and who may talk to whom.**

| Part | Where | What it does |
|---|---|---|
| The bench | `bench/child.py` and what it imports | plays scenarios, in a process of its own. Asked on standard input, answers on standard output, a line of JSON each. Knows nothing of the board |
| The host | `bench/host.py`, `bench/home_of.py` (beside Home Assistant), `functions_board/bench` in `ws_engine.py` | says what the home is like, starts the processes, hands out the work, ends one that doesn't answer |
| The page | `lib/sandbox/bench.js` (`Bench`, a service: `b._bench`), `engine.js` (`class Sandbox`, a thin client) | says the scenario; keeps the log, the states and what isn't known as they come back |

**Sealed, and what that says exactly** (`_seal`, `child.py`; held by `test_bench_life.py`, which tries each way there is, in the process and in a copy of it). Before Home Assistant is
imported, a Python **audit hook** is put on, which can't be taken off again and goes with every copy of the process. It refuses whoever asks: a socket of any kind that has an address, a name
looked up, a program started, a signal sent, a file opened to be written, and a file or folder made, moved or taken away. What it can't see is what an extension written in C does without Python;
none the bench uses does. Reading a file is allowed: it is Home Assistant's own code that is read. The process is started with `-B`, so Python leaves no `.pyc` beside the code either; its errors go nowhere
(`stderr`); of the environment it gets what `ENV` in `host.py` names and nothing else (that holds keys). It is a session of its own, ended with all it started (`killpg`). Nothing of the real `hass`
object is ever in it: only what `home_of.py` read, as JSON. (Until an outside review of the rebuild, sockets were taken away by name and the docs said more than that.)

**One owner of its processes** (`Host`, `host.py`). A process is started in `_Worker._start` and nowhere else, and is in `Host.workers` from before it is started until it is gone. There are two ends, and they are two
functions: `end()` when nobody has asked for a quarter of an hour (`IDLE`; the next one to ask starts another), and `close()` when the integration is unloaded or Home Assistant stops, which is for good: whoever was waiting is
told that it was closed, one that was still being started is ended as it comes up, none is started after, and when it is done none is left. A process whose host is gone ends itself (`_within`: an alarm).
**What ends with a scenario ends**: Home Assistant keeps the states its templates read last, and some of what it worked out for a home, for as long as its process goes; there that is one home. `let_go`
(`home.py`) empties those caches as each scenario ends, found by what they are (an `LRU`; a cache of a function that takes `hass`) and not by a list. `gc.freeze()` is for what Python and Home Assistant hold for good, so
it is done once, after the first scenario, and never while one stands (`settle`).

**A clock of its own** (`clock.py`): the loop's time stands still while anything is left to do, and then is the next timer's. `time.time`, `time.monotonic` and
`dt_util.utcnow` are all it. A day takes as long as its work, in the order it would, and the same scenario comes out the same, line for line (`PYTHONHASHSEED=0`: the
order of a set is chance otherwise). A scenario starts at a whole second, as Home Assistant's own time triggers go by those.
**It takes the place of the whole process's clock**, so what is in the sealed list of `test_privacy.py` is loaded in the bench's own process and no other: `clock.py` refuses
anywhere else. (A backend test loaded one to read a table, and time stood still for every test after it.)

**A scenario is its home, its configs and its steps, and nothing else.** So nothing is kept that couldn't be made again: `home` (what the installation is
like, named by its mark), `set` (the configs, the clock, and every state the configs name or that isn't as the home has it), `play` (the steps, the answers the
person gave, how much of the log the page has already). A home is set up once for a set, and each scenario runs in a copy of the process (`os.fork`, about 20 ms
instead of 100); an open sandbox (`sid`) keeps its own and goes on from where it is. `LIVE` of them at a time, `HOMES` and `SETS` kept.
**A home whose settings, registries or actions changed is another home**, and it is the host that hears of it (`MOVED`, `host.py`), not whoever asks: what was put
together before is let go of, and an open sandbox is played from its start in the new one (`anew`). (Until then it stayed as first put together for as long as the process
lived: a time zone changed in Home Assistant wasn't in the sandbox.) The configs and states are of the set, so a change of those never needed it.
**What is asked in one turn of the page goes in as few messages as Home Assistant takes** (`_parts`, `bench.js`): one of more than 4 MB ends the page's connection, whatever else it
was for. One scenario that is more by itself isn't sent, and says so.

**What is made up is only the outside of a home**, each in one file, on Home Assistant's own base classes: devices (`things.py`: a stand-in does what it is told, at
once, and says what of itself nobody can know then), the services of what isn't here (`calls.py`: taken, sent nowhere, and what it may have changed isn't known from
then on), MQTT's broker (`mqtt.py`: Home Assistant's own client, triggers and entities on a broker that hands each message straight back), Z-Wave's values (`zwave.py`), and
the doors for what only comes from elsewhere (`triggers.py`: a remote's button, a calendar). Which triggers need a door is read from each integration's manifest,
so one Home Assistant adds works, or has a door, without a word here. Helpers, groups, the sun, zones and scenes are Home Assistant's own (`feeds.py`), going on from how
the home had them. **What an entity here says as it is set up is no change** (`States.told`): how the home has it stands, until the entity says something else. For
one worked out from others (`States.worked`: helpers, groups) that ends with the set-up: what it says from then on it is, though it said the same before (a threshold on at home
and off as made here stayed on for good). Every group of the home is set up, named by a config or not: a check can be of its state.

**What follows something is made there from what it was made of at home** (`feeds.py`; `rule` of `sources.py` says what that is), and there are three ways, tried in this order:

| `rule.kind` | What it carries | How it is made on the bench |
|---|---|---|
| `template`, `templated`, `min_max`, `threshold`, `group`, `tod`, `schedule`, `person` | its settings, read from the live entity | as its part of the YAML configuration (`_made_of`) |
| `entry` | a config entry whose options are all there is to it (`ENTRIES`: a switch shown as something else, a generic thermostat, …) | `hass.config_entries.async_setup`, on an entry with the same options and version |
| `platform` | a thermostat, a humidistat or a mold indicator written in YAML: what it is made of, read from the entity itself (`_YAML` in `sources.py`) | as that platform's part of the YAML configuration |
| `follows` | what it goes by, and whether time alone moves it (`clock`) | not made: what it comes to hangs on what has been. As the home has it until what it goes by moves, then not known (`Feeds._gone`) |

**Two ways a piece can be missing, and neither goes unsaid.** The Home Assistant installed is another version than the one this was written beside, so each part of
a home (zones, the sun, groups, scenes, MQTT, Assist) is set up by itself, through `Stage.part`: one that this version does another way is named (`without`), what
was to follow it stays as the home has it, and isn't known once what it goes by moves. And Home Assistant takes an error in one entity as that one's own: it logs it and
goes on without it. So what it logs with an error it has no word for (anything but a refusal of its own) is kept (`Stumbles`, `record.py`): what is
missing is said with why (`broken`, `lost`), nothing of that run counts as known, and **no suite takes an answer in which there was one** (`said` in `tests/lib/bench.js`).
The first it found: every automation that had run before was missing, because when it last ran is a time in its state, and what Home Assistant keeps of a state is text.
**While a home is set up its helpers tell nothing what to do** (`calls.py`): Home Assistant is starting there, but the home it stands for has long been running.

So **no helper stands still while what it follows moves**: one this doesn't know is a `follows` by being a helper at all (`_follows`: Home Assistant's own word for it in the integration's
manifest), and one Home Assistant won't make here falls back to that (`Feeds.back`). `keeps`: it has something of its own besides (a thermostat's mode, a template switch with no state
template), so it goes on from how the home had it, and a check that doesn't say how that was can't be told (`playCheck`, `made`). To add a kind: a test in
`test_everything_that_follows_does` first (it makes one in a real Home Assistant, plays the same steps on both and compares every state), then the table above, from the top.
Two may go by each other (a thermostat and its heater); `_gone` goes round once.

**An attribute keeps its type** (`home_of.py` `kinds`, `home.py` `as_it_is`): a time that is a `datetime` at home is one there, whoever sent it, since a template may take a time from it. What
can't be written down is left out, is `?`, and isn't known; the home is only read that carefully (`careful`) once writing it down failed.

**How far a run is known** (`Record.since`; `sure` in `known.js`): the line of the log after which something first went by what nobody knows. What is written before it is certain, so *who was
started or ran* is asked of the log up to there (`reachedBy`, `reach.js`), and Explore prefers a way that is known to its end. How a run *ended* is still all or nothing: `evidenceComplete`.

**What happened is written down, not worked out** (`record.py`): a line for each thing, from Home Assistant's own traces, bus and contexts, and what each came
of, by a contextvar that Python hands on to everything started from there, timers included. `told.js` puts each line in words from the config at its place
(`path`: `action/2/choose/0/conditions/1`). A wrong word there can't make a wrong verdict: nothing goes by the words.

**What isn't known is Home Assistant's to run into** (`bench/unsure.py`). A thing nobody can know is a value of its own kind: an entity's state as it is handed out (`Unsure`), its attributes and what an
action answered (`Watched`), and a time it has been so since, with all that is worked out from one (`Since`, `Gap`, `Amount`). Whoever reads one is noted, *however it is read*, with what it was about. Which ways there are to read
a mapping isn't a list somebody wrote: every method Python's own has is taken over (`_whole`), and `test_unsure.py` holds that to `dir(dict)`, and one question to 45 spellings of it in a template. (Three of them were taken over by
hand until 0.39.0b16, and `.items()`, `.keys()` and `.values()` read all of it without a word.) A time known only to be *this or earlier* is noted only where that doesn't settle the question: on for *at least* two minutes answers
"for one minute?", not "for five?". A group is as known as its members (`READER`, `worked_out`). The page has the same list (`engine_vague.js`), for what *it* asks of the end: there **`get()` is for whoever answers from it, and notes;
`shown()` for whoever only draws it or offers what can be done**, which is every screen (static test). What is taken for granted, on purpose, and said in the docs: a device does what it is told, at once, and a code
is the right one.

**What a scenario starts from** (`lib/sandbox/start.js`), one form of it for whoever makes one (a run kept as a check, a stretch of history) and whoever plays one (Checks, Compare, Show, Try variations):
`{ state, attributes, all, left, age, still, seen, whose, was, unkept, ran, kinds, of }`, each part explained at the top of the file. **Each is there because it is known, and what isn't there isn't**: it goes to the bench as not known and is noted
there when something goes by it. (Until the sixth review it was the other way about: `late` and `left` said what was missing, so whatever nobody had thought of was silently taken as known.) `all` says that these are all the attributes there were;
without it there may have been others (`more`, `MORE`). Times are for how long before the start and not times of day, so a check run at another hour is the same scenario. `whose` is that it was a person's doing, or came of something else: never which
person. What makes one is `startOf`, what plays one is `begun`; one made up from another says what it is: `startWith` (another state or attribute: what led up to the first didn't lead up to this), `startIf` (what if it had been that, for as long),
`startNew` (put there by whoever asks). Nobody puts a state together beside them. That the form has a place for all a state is, is asked of Home Assistant's own `State` and `Context` (`test_start.py`), so one that a later version adds to is a failed test and
not a seventh review. A check from before (`startOld`) says nothing of most of it: what goes by that can't be told until it is recorded again, which takes it from the home where that has it in the same state (`startAgain`).

**What led up to a scenario is played, not worked out** (`bench/underway.py`). How everything is at a moment doesn't say what is under way then: a door open since three minutes is told of in two, unless its automation was turned on a minute ago; by how
long it waits, and by what else it looks at, as those were when it opened. A rule for that would be Home Assistant written down again (the first one was, in `triggers.py`, and the review took it apart in four ways). So the clock goes back, each thing is as it was
then (`Past`) and becomes what it became, and Home Assistant's own triggers with a `for:`, runs that were in the middle, and helpers with a delay are told of it (`Lead.go`). What they wait for as the scenario begins is theirs, and goes on. Nobody else hears of any of it,
no action is called, nothing is logged.

- *Where what was is known from.* The state's own times; `was`, `ran` and `unkept` from the recorder (`pastevents.py`, `async_led`), looked up by the integration and not by a screen (`host.py`, `Lead`): the bench is asked what of the past this scenario goes by
  (`asks`), that is looked up, and it is asked again, until it wants nothing more. So no screen can forget to. It comes back with the answer (`past`), and a check kept from the run keeps it (`startLed`). `live` marks a state that is the home's own; one of a check is never looked up:
  it says itself what it starts from. `recorded` marks one of a stretch of history, of which the rest is asked at that moment.
- *How far a run had come* (after 0.39.0b16) is in Home Assistant's own trace of it (`traces.py`, `went`), and goes with its row in `ran`: `vars` (what a script was handed), `names` (what it was handed besides, not known what), `steps` (each step, when, and a mark
  of the variables after it). The run is played all the same, at the trace's pace (`Pace`): what it waits for has to be waited for here. When it comes by the same steps at the same times with the same variables, what it went by on the way that nobody knows
  makes no difference any more (`settles`); at the step it is at, it does. No trace, or one of a run that goes round or does several things at once: as before.
- *A call of a script takes as long as it does here only where nobody else started that script meanwhile* (`shared`): those that are over by now aren't played, so the script's own `last_triggered` and those of whoever names it are asked. And *a wait that began while nobody knows how the thing was* may have
  been over since (`listens`).
- *Where it isn't.* A trigger that went by what isn't known is asked again with that taken as something else (`may`, `otherwise`): would it be counting then, and until when? Only if it would is anything said (`code: 'counting'`, gap `waiting`), at the first
  moment it could have come true, and not at all where Home Assistant gives the wait up before then. A run that can't be gone on with is `midrun`. The runs that are going must be those that were (`reconcile`, `fits`), or it is said that nobody knows.
- *What holds it.* `test_cut.py`: a random history on a real Home Assistant with its recorder, cut at random moments; what the sandbox says comes after each cut is held to what did, with all that was recorded, with none of it, and with parts of it left out. It may
  say that it can't tell; it may never say something else. `test_start.py` and `tests/start.test.js` share nine cases (`tests/shared/start.json`): played at home, on the bench, kept as a check, and tried again later from the recorder alone.
- *Known limits, each of which leads to "can't tell" and not to an answer.* What began before the recorder's oldest event; more than `MAX_WAS` changes, or more than there is room for in a check (`START_WAS`); an MQTT sensor's `off_delay` that may be running;
  a queued automation whose runs' own beginnings nobody wrote down; an action a run waited for longer than `CALL`. An MQTT `expire_after` is not looked at: a sensor stays what it is until it is told something.
- *What is taken for granted.* Compare takes both versions to have been in place all along; an automation one of them has turned on or off is turned so as the scenario begins.
- *Trying some values isn't knowing.* What a thing may have been before is put to the trigger itself: what nobody knows is out of a number's bounds, whatever its template makes of it (`_open`), and is something a trigger with a class of its own may go off from
  (`ask_openly`). For a state trigger there is one value of each kind it tells apart, with their types (`_may_have_been`). A list of likely ones came to "it can't have been waiting" twice.
- *An attribute the recorder left out isn't one that wasn't there.* Of a state whose attributes come to more than 16 KB the recorder keeps none, and says so nowhere: a row without any, of a thing that has some now, says nothing of them (`bare`, `pastevents.py`; `recorded` steps, `play.py`).

**An edit has a past of its own** (`bench/drafts.py`). That an automation is running, since when, and that its last run is over, is so of the version the home had. With a delay of a minute it is over; with one of five it would be in the middle. So nothing of
that is handed to another version. The home's own (`asis`) is played first, from far enough back that no run begun before could be going still (`window`: how long a run may last, in either version), and has to come to what the home says it came to, each start when it was. Then
the edited one is given the same past, by Home Assistant, and starts, waits and ends by itself.

- *Which version a state is of* goes with it: `of`, the mark of what the automation did then (`asrun.py`, `version`: its name and description are no part of it). Home Assistant knows it of the one it runs, for as long as that is loaded; the board's list of changes (`fnlog.py`,
  `config_at`) of those before. So a check made before an edit and played after it isn't misled either. Where nobody has that version any more, and it did something lately: can't tell.
- *Nobody knows which version there was* (0.39.2; `untold`) isn't that it was another: after every start of Home Assistant that is all there is to say of the time before the board's list begins. A day was taken for how long a run of that one may last, so an automation that only turns a lamp off
  was "another version, and may be in the middle of a run" for a day after it had run, and with it every comparison of recorded history that began before the restart. How long **this** one may be going is what counts: one that waits for nothing is left out (`idle`), any other counts for as
  long as its own run takes, and what leaves nothing behind (an event, a message) may have been made something of by it (`_unheard`, which took the one not known for this one, and answered). One made from a blueprint has the steps it has now where neither what it is made from nor the blueprint's mark is another (`AsRun.at`).
- *What the edited one did by then that the home's own didn't* (a lamp it would have turned off already) isn't as the home has it. Of what the two did otherwise (`apart`), and of what follows from that, nobody knows how it is; and whoever goes by any of it may be in the middle of something else.
- *What left nothing behind* can't be played: an event, a message or a button that the home's own version made nothing of (it was busy, its condition was against, it didn't listen for that). Where the edited one may have made something of it: can't tell (`_unheard`). One that did start the home's is
  played for the edited one too.
- *How far back that goes.* **How things are is as the home had them.** What an edit would have done otherwise counts as far back as a run of it may be going still, and no further: that a flag it no longer sets would be off since yesterday isn't part of the answer. One that may wait for good is looked at over a
  day. This is what Compare means by "both have been in place all along", and `docs/compare.md` says it so.
- *What holds it.* `tests/backend/test_edited.py`: two homes live side by side on one clock, one with the automation as it is saved and one as it is edited; what the sandbox says of the edited one, from the first home alone, is held to what it did in the second.

**Who is told first** (`bench/turns.py`, `clock.py`). Of two that listen to one door, the one that began to listen first is told first, and what it does the other may already see. Helpers come before automations; of two automations, the one that has been on for longer; of two waits that are over
at one moment, the one set first. What is set up again to play what led up to a scenario is put back in its place (`in_place`). One thing can't be known: Home Assistant listens anew for a template each time that turns out to go by other things than before, and is the last in line from then on. Where a run
asks for something in the very moment it changes, and which of the two comes first hangs on that, the answer can't be told from there (`order`).

**Asked of a scenario, and no part of it** (`Record.aside`, `render` in `play.py`): a template tried in Template Studio, or a condition looked at, reads and draws lots like anything else. What it left behind is put back, and
its own answer says whether it went by what isn't known (`unsure`).

**What an answer rests on** is told by the bench (`bench/given.py`), and held against how things are now by the integration (`reader.py` `given_now`), **by the same
functions**: so the two can't mean something else by one name. See "What an answer is of" below. `bench/marks.py` makes the marks for both.

**When something is missing or wrong on the bench**: write the smallest scenario that shows it into `tests/diff/corpus.js` and see it differ from Home Assistant run its usual
way. Then look for what of Home Assistant isn't set up as it would be. Never teach the bench a rule.

- **`tests/diff`** plays each scenario twice, on the bench and in Home Assistant's own test core with real timers mocked, and compares step by step: 212 written ones,
  and as many random homes as are asked for. It can't prove Home Assistant right, which is the point: it proves that sealing it off changed nothing.
- **Every stand-in is told all its services take** (`tests/backend/test_bench_things.py`), by Home Assistant's own list of them (`services.yaml`), so an action a later version adds is
  tried by itself: a device that says nothing of itself, one that says all, one that is unavailable or not known. Home Assistant may refuse; the stand-in never stumbles. What each
  settles by itself then, and so isn't known, is a table in `tests/services.test.js`. (The first run found three that stumbled and one action missing.)
- **A process that ended** (the system took its memory back) is started again for whoever asks next, once; the second time they are told. The diagnostics file has the counts
  (`Host.counts`: scenarios played, the slowest, how each without an answer ended), and nothing of what was played.
- **Between versions**: what the bench uses inside Home Assistant (traces, the script engine's hooks, `async_setup` of helpers) can be renamed. It is all named in `record.py`,
  `home.py` and `triggers.py`; the weekly jobs `minimum` and `beta` run `test_bench.py` and the diffs on the oldest version supported and on the next one.
- **The page's side of it** reads configs only to know what could be *tried*: `inputs()` (`engine_you.js`), the limits of a trigger (`engine_triggers.js`), the table of
  Home Assistant's per-entity triggers (`devices.js`, generated: `venv314/bin/python scripts/gen_sandbox_triggers.py` after moving to a newer Home Assistant). If that is
  wrong, Explore looks in the wrong place: it can't say that something happened.
- **Tests** ask the bench the same way: `benched(o)` (`tests/lib/bench.js`) for a Node suite, `playOn(home)` behind the fake Home Assistant for the board's. They need the
  Python the backend tests use (`sh tests/setup.sh python`). `FB_BENCH_LOG=1` shows what the process says; `FB_BENCH_TEE=<file>` keeps what it was asked, to play again;
  `FB_BENCH_CACHE=<folder>` keeps its answers, for a suite run many times over while only the page's side changes (never of a run that failed; of another `bench/`, none counts).

**A press and a device's triggers** (0.13.0). The Press row offers every trigger one of the function's devices has (the device boxes, its entities' devices, those its device
triggers name), from `device_automation/trigger/list` and `/capabilities`, kept in the store as `'dtrig:<device>'` (`_readDevTrig`); those with an entity are left to the
Set row, and one asking for a setting with no list of choices is left out (`sbxDevPressable`). Z-Wave values: `functions_board/zwave_values` (`zwave.py`) reads them from the node
the loaded Z-Wave JS integration holds, each with its states and the entities that show it (`'zw:<device>'` in the store, a minute). The fake answers these from
`devTrig` in `garage.json`. MQTT entities follow their topics on the bench by Home Assistant's own discovery of them; the board draws an arrow from each of their exact
topics' boxes into them. The other way round, `mqtt:<topic>` asked of `functions_board/sources` gives the one device it belongs to (`topic_devices`), which its box is called by; one that
several devices share has none.

**The message an MQTT trigger waits for** is `sbxPayloadFor`'s to say (`lib/sandbox/feeds.js`), and nobody else's: what Explore tries (`_mqIn`), what the MQTT row suggests, and what a device's
button sends (handed to the bench with the device's topics, as `said`). It reads a `value_template` that hands one value on as it is, the filters in `KEEPS` included, and says `null` for any
other: that isn't tried or suggested, and a button's payload then goes as it is, which is said. Until it was one, there were three readers, each knowing another part of a template, and Explore's
passed over every trigger that had one. What it says is held to Home Assistant in `tests/offered.test.js`.

**A press in an MQTT message, in words** (0.39.2), is `sbxPressIn`'s to say (`lib/sandbox/feeds.js`): a list of ways to press (`PRESSES`) at the end or the beginning of Zigbee2MQTT's `action`, the rest being the
button. `null` for anything else ("on" may be a button or a state), and the message is then shown raw. `_mqttPress` (`ui/problems.js`) puts the device's name before it; what it
stands for stays in reach (`title`, `_chkStepRaw`, the timeline's small print). It changes only what is shown: steps keep the message.

**Whole home** (`_data.ui.sbxWhole`, `_sbxReach`) adds the automations outside the function that start from what it reads or changes, marked `outside` in the items (left out
of coverage). **A replay from history** (`_sbxHistory`) starts a sandbox from the states at a period's start (`sbxHistory`, from `history/history_during_period`), replays the
inputs' real changes as steps and compares outputs and runs (`last_triggered` against each run's `started`) with `sbxCompare`.

## What came of a run: the judge (0.39.0b16)

`lib/sandbox/judge.js` (`Judge`, `b._judge`) is the one place that says what came of a run. Checks, Keep, Compare, Versions, Variations, coverage and Explore ask it, and show what
they are told. Before, each put together what a check is run with, ran it and read the answer in its own way, and each forgot something another had thought of (an outside
audit of `6ad80177`, 3 to 5: Keep saved what Checks failed a moment later; a rule Explore couldn't look at was one that held; Compare told a message to be what broke
a rule, because it shared its second).

- **One word**: `says`. Of an expectation: `ok`, `broken`, `idle` (it never came up) or `cant` (it can't be told). Of a check: `pass`, `fail`, `idle` or `cant`. It is made in
  `rules.js` (`rowSays`) and `checks.js` (`runCheck`) and read everywhere else; `howStands` is the word a check is shown, kept and counted by.
- `held(label, c)`: a check as it is run, with the function's rules. `open(label, checks)`: what they run with, read once for all, and a mark of what they rest on.
  `hear(i)` plays one; `side(i, …)` plays it on another version of its configs; `stands()` is asked before anything heard is written down.
- `hearRule(eng, x)`: one rule on a run that is no check yet, and what it couldn't be told for (`about`: `gone`, `vague`, `short`, `unknown`). `tally` counts the words
  over many scenarios: a rule is said to have held in the scenarios it *was judged* in.
- **What is kept is heard first** (0.39.0b16). A run that is to be a check is played again as the check it would be, from what is kept of it, before anything is written: `_checkHeard` (`problems.js`: the sandbox, Try
  variations, a conflict) and `_sbxExKeepSave` (Explore, for several), both by `asKept`. Where it can't be told then, or comes out otherwise than the run did, that is said and not saved (from the
  sandbox: saved when asked again).
- **What broke a rule is an entry of the log** (`lid`), never a time: two things can happen in one second.
- The static test holds the screens to it: no `runCheck`, `cmpRun` or `runRule` outside, and no word worked out from other fields. `tests/judge.test.js` plays made-up runs and
  asks each way in: the same word, the same moment.

## Checks, rules and searches

- **Saved checks** (0.9.0; own store in 0.14.0): `cleanCheck()` and `runCheck()` in `lib/sandbox/checks.js`; checks are kept
  per function in `.storage/functions_board.checks` (`checks.py`, `functions_board/checks`; changed through
  `functions_board/change`: changing-home-assistant.md, "The board's own data"). The open sandbox records into
  `_sbx.rec`; `_runChecks()` replays them on the current configs, and
  failing ones join the problems (`c_failed`, `c_unsure`). **How each stands** (0.39.0b9) is one thing, `_checkResOf(label)`:
  this page's own result while it is of the check, the rules, the pieces and the configs there are now (`_checkWith`), else what
  another board found on just that, which the integration keeps with what it was of (`check_results`, `Checks.ran`,
  `said`; below, "A check's answer and what it was given"). A check with neither has no answer, and nothing may call it passed. **Never simulate in a second engine.**
  Where they show (0.37.0): the function's **Checks** tab (`_openChecks`) and the sandbox's own **Checks** tab
  (`.sbchk`, a tab pane beside Timeline, States, Explore and Coverage, with its count; **Save as a check** is in the
  `.sbrec` row beside Undo), both from `_checksHtml`.
- **Truthful results** (0.36.4, an audit): `runCheck` returns `gaps` (`cut`, `partly`, `action`, `halted`, `missing`,
  `trigger`) from the engine's log (`gap` on a log entry) and is unsure on any, worded by `chk_gap_*`; a check replays its captured attributes (none: none) at its own
  time; `cleanCheck` keeps `cut` (over `CHECK_MAX`, `checkOver`) and the board refuses to save one (`chk_too_big`). `_runChecks` returns `{ n, done, failed, unsure }`. (0.39.0b9: a rules record this
  board can't take in whole makes every check held to it unsure, `_fnRulesCut`.) `_usesRead` reads live configs
  (`_liveConfig`, never a version tab's) and sets `looked.complete` (every config, the helpers' sources unless capped,
  every dashboard: `_readDashboards`' `missed`); orphans only when complete, `_impactFor`'s `incomplete` keeps a piece
  (`stays_unread`). Health's history and template reads count what failed or was capped. `inputsOnly(cfg)`: a
  blueprint config is skipped only when not filled in; `timeKey` to the second; `findUnusedBlueprints(bps, [{ id, cfg
  }])`.
- **Rules** (after 0.38.2, `lib/sandbox/rules.js`): an expectation of a check held to the whole run, of a kind in
  `RULE_KINDS` (`apart`, `atmost`, `within`, `times`, `hold`, each with its parts). `runRule` reads lanes (`stateLane`: an entity's states over the log, in its order, so what
  happens in one moment counts) and gives when it was broken, or what isn't known that could have broken it (`unsure`: never a
  pass). **A verdict carries what it rests on** (0.39.0b3): `asked` is how often the rule had something to say, `idle` that it
  had nothing (`rests()`), `each` every time In time was asked; `runCheck` is no pass when every expectation is idle
  (`idle`, `chk_idle`), and Compare has an outcome of its own for it (`'idle'`, last in `CMP_ORDER`). How many times counts the
  runs still going at the end too (`sbxGoing(eng)`, handed to `runRule` by every caller) and says `going` and `errors`.
  Whoever reads a result reads `idle` before calling it held: `_ruleRests`, `_ruleCover` (`ui/rules.js`). **A rule with no row
  in a stored result wasn't tried** (0.39.0b8): `_ruleCover` hands on how many checks tried it (`tried`), and `_ruleCoverSays` has
  its own words for none. `_rulesChanged(label, rules)` (`ui/problems.js`) is the one way the rules change: it lets go of the
  results and runs the checks again, whoever changed them (the editor, Explore). What a rule means is written once, at the top of that file; `tests/compare.test.js` holds it to Home Assistant's own
  record of the same homes. **A new rule** is a new kind in `RULE_KINDS` and `KINDS` there, and in `ui/rules.js` (part `rules`, which
  keeps nothing) its sentence (`_ruleText`), how it is broken (`_ruleBroke`) and its line in the editor (`_ruleHtml`); everything
  else asks `isRule` and `ruleEnts`. A kind a board doesn't know survives an
  edit on it (`BoardSync`: `laterOf`, `withLater`).
- **A search for a scenario** (0.39.0, `lib/sandbox/seek.js`): `sbxSeek(mk, goal, o)` does what Explore's tries do, first each by
  itself, then several with waits between them (the waits and times of day written in the configs, `sbxSeekOf`; what is due next,
  a moment before or after), each on for a day, until `goal(eng)` finds something, and cuts it to the fewest steps. The numbers
  are the same every time (`sbxRandom`), so the same search finds the same thing. A rule is one goal (`seekRule`; Explore, after its
  own tries; it asks the judge), a conflict another (`conflictGoal`, `lib/conflict.js`). It stops at a number of tries and a time;
  finding nothing proves nothing, and the words say so. A search with more than one thing to find gives a goal that is never
  met and looks at every scenario itself (`onRun`; `only`, `prefix`, `plans`, `singles`, `random`, `bare`, `shrink`).
- **What a function can do doesn't hang on what it is in the middle of** (after 0.39.0b16): Explore and a conflict looked for start from `startRest` (`start.js`): the home's values, with nothing under way. A script that was running as Explore was opened, of which nobody knew what it had been
  handed, had left every one of 112 scenarios one that can't be told. The sandbox itself, and what comes of a thing done now, start from how things are. A `brief` scenario writes no line for each condition (`weighed`): Explore goes by `reach`.
- **Explore** (0.39.0, rebuilt: `lib/sandbox/reach.js`, `ui/sandbox/explore.js`) is that kind of search. There is no explorer of
  its own any more (`sbxExplore`, `sbxFlags` and its "fight" detector are gone: a conflict is `conflictGoal`'s to judge).
  `reachNew(targets, goals)` is what a search knows; `sbxReach(mk, ex, o)` adds to it in five rounds: each thing by itself
  (always finished), each entity from one state to another (`flips`: the only way to do something to what is already as a
  config names it), several things in a row for each piece not reached, done to what it reads, then each goal with what it is
  about, then anything at all. `reachHarvest` takes every scenario in for every target and goal (`reachLook`: who started,
  who got past its conditions, what was left changed), keeping for each the scenario that costs least (fewest things done, then
  fewest steps, then least waiting). `reachResult` is what the screen shows. The pane has one strong button to start (Explore), Shake it beside it, and to go on Look further, Shake it
  and Start over, each a button (0.39.0b12). **A new thing for Explore to find is a goal**,
  not a new round. Engines are not kept: a scenario is its steps, and Show plays them.
- **What the sandbox can do to a function** is `inputs()` (`engine_you.js`), for Set and for every search. 0.39.0 widened it:
  either side of a number a template compares with (`sbxTplNums`), a state a template asks for (`sbxTplStates`), the other
  state of what has two (`sbxPairOf`), and, for a search that is given them (`o.seen`), the states an entity was in lately.
- **A shake** (`lib/sandbox/shake.js`): `shakeVars` (what the function reads that changed in the history given, with its
  states), `shakeCombos` (all, or every pair covered greedily and more at random), `shakePlans` (each combination as a
  scenario in seeded orders and waits). `sbxShakeRun` plays them through the same harvest, gathers them by how they ended
  (`outcomes`), keeps for each set of things set every way it ended (`byCombo`: more than one is the order's or the timing's
  doing) and plays a few again without each variable to say which made no difference (`inert`).
- **What Explore offers to keep** (`lib/sandbox/suggest.js`): `outcomeExpect` (a scenario as a check's expectations) and
  `suggestRules` (within, at most, never together: read from the changes of state of the scenarios kept, offered when two
  show one and none breaks it; rules about states come before those about an attribute). (0.39.0b13) They need scenarios
  with several things done in them: `sbxReach` plays up to `MIXED` of those though every piece is found already. A button's or an
  event's state is a moment, and no rule is made of one. A piece with no way found is set aside in the home's store as `nostart|<entity>`
  (`setaside.py`), by a mark of its triggers and conditions.
- **What isn't a state, in history** (0.39.0, `lib/sandbox/past.js`, `pastevents.py`): Home Assistant's history commands give
  states only. `functions_board/past_events` reads the recorder's events of the kinds a function listens for (`sbxHears`), with
  the automation whose run fired each (`by`, by context), and the starts of every automation in scope (0.39.0b16: `ask` is all of
  them, since any can be started by a call; `blind` still says which triggers are never an event). **Where a start came from is the
  recorder's to say, never how near another was.** One that names nothing was made by a call, and the integration says whose run made
  it, by the context its own came from: `caller` (who began that run), `via` (all that had begun in it by then: the automation, and
  each script it went through; which of them made the call nothing records) and `before` (that run began before the period; looked
  for by its context however long ago). (0.39.0b16) "Whose run was this context?" is one question there, for starts, for events and for
  changes, with one place that answers it (`_Runs`), from **all** that began in the context: asked of what had begun lately, a script
  that ran a moment ago hid the automation that had called it hours earlier. `lost`: it was made before the oldest event the recorder
  still has, so what began it may be gone: not known. `sbxPast` goes by that: a call made in the run of one of these
  automations, through nothing but these, is each version's own to make (an edit can take it out), and is `called` (not known) when that run
  began before the period; one that went through a script that isn't here is `called` too (played, it could be made twice; left out, not
  at all); a call a script made that somebody started, or a run of something else, is played, as one by hand is. A start from the
  integration's own list of runs (`unattributed`: the recorder couldn't be read) is `unread`: nothing says what it was.
  **What a call handed over is the call's to say** (0.39.0b16): `call`, its variables and whether it asked for the conditions, from the call itself, which the recorder keeps too (`_calls`, `_handed`). Without it
  (too big, cleaned away, or two that could be the one and say different things) the start is played `unsaid`: any name such a call may have given a value is noted as a run goes by it (`Names`, `record.py`).
  Since when each thing had been so as the period began, and what led up to that, is asked as the scenario is played (`async_led`, above): Home Assistant's history gives that state the time the period begins, whenever it was. Whose doing each change
  was (`whose`) is asked of what the automations set, and of all they read where one of them names a context.
  `sbxHistory` puts them among the changes. `sbxOwn` drops an event or a message the sandbox made itself; a start it never drops.
- **What nobody records** (0.39.0, `heard.py`, `Heard`, store `heard`, option `hear`): messages on MQTT, webhooks, sentences. The
  rule: never listen in a way that answers. MQTT is subscribed to on the topics the automations that are on name (a wait's too), so
  every message is there, matching or not; retained ones aren't messages. Webhooks, sentences and a device's MQTT trigger are read
  from Home Assistant's trace of the run (also one its conditions stopped), at `automation_triggered` and every 30 s: registering
  them would keep a webhook alive while its automation is off, and take a sentence from Assist. `since` says, for each topic and
  automation, from when all of it is there (moved on by a limit, or by more runs than Home Assistant keeps traces of); `sbxPast` says
  *can't tell* for anything that began before it. `past_events` hands them out as `heard`. A start that something heard explains is
  dropped, since playing the message starts it.
- **An edit compared** (after 0.38.2, `lib/sandbox/compare.js`): `cmpRun` is `runCheck` on one version, `cmpPut` puts two side by
  side: outcomes (`cmpOutcome`; the whole is the worst, `cmpWorst`), what differs (`cmpEffects`, `cmpDiffs`: all an entity does
  in one moment, in order) and by whom (`cmpBy`). **History** is a scenario too: `cmpOwnOut` plays it through the saved version
  and takes out what that version just did itself, so its own changes aren't played at the edited one; `cmpStart` begins a
  period where none of the times being changed lies around it; `cmpSun` has the sun up or down as recorded and nothing else: its
  next rising and setting, which the recorder leaves out, are Home Assistant's to work out (`feeds.py`, `sky`: whatever a scenario doesn't say of the sun is what
  its own integration says at that time and place). Read off the recorded changes they came out four minutes late, since the state turns after the time
  it names, and a template going by them was not taken for the run that was recorded (0.39.2). What a run turns out to read besides is asked for, and it is run again.
  `cmpMoved(one)` (0.39.0b10): whether the first difference is the same thing done at another time (earlier, later), only in one version,
  or each version's own; `cmpBreak(one, side, outs)`: the first moment a rule that came to one of those outcomes breaks, and until when.
- **What isn't there** (`absent`): a condition or a rule that reads what neither the check nor the home has makes the check unsure.

**A dialog that edits a kept record saves over what it opened on** (0.39.0b3, from an outside audit: with a check open in
two tabs, the second Save dropped the rule the first had added and said "saved"). The board's own data merges by row
(`BoardSync`), so two editors on *different* checks never lose anything; the loss was inside one row, where the dialog
held a copy from when it opened and wrote the whole of it back. The rule: `_checkEditOn(d, c)` notes `d.on`, the mark
the record had as it opened; `_checkEditGo` names it in the change, and the integration says when that isn't what is there
any more (0.39.0b9; the page compared what it had itself, which another board's save hadn't reached yet). Then
nothing is written, the draft stays and the notice is drawn (`.cknewer`) with the two ways out,
`chk-edit-theirs` (`_checkEditTheirs`: the dialog on what is kept now, noted again as opened) and `chk-edit-mine`
(`_checkEditMine`, once; a check that is gone is saved under a new id). A new dialog that holds a copy of
something `BoardSync` keeps does the same; the ones that write to Home Assistant (arrows, recipes, the wizard) already
refuse on `stale`.

**A number typed into a form is read in one place** (0.39.0b3, same audit: 0.4 s was kept as 0 s, an empty or negative
number kept the one before, and the dialog said saved). `typedNumber(raw, { unit, max })` (`lib/sandbox/rules.js`) gives
`{ v }` in whole units or `{ bad }` (`empty`, `nan`, `neg`, `part`, `max`); `ruleMax(p)` and `CHECK_WAIT_MAX` are the same
limits `cleanRule` and `cleanCheck` keep a value to, so a form never takes what would be cut. `_ruleRead` hands back what is
wrong instead of skipping it; the check dialog keeps it in `d.bad` (a Map by the rule or step object, so it follows a rule
through deletes and redraws), draws the field as typed with `aria-invalid` and the reason in `.ckbad` (`_numBadText`), and
`_checkEditGo` saves nothing while any is left. `_checkNumMarks` writes the marks in place, without drawing the dialog
again: a `change` comes from the blur that a press on Save causes, and a dialog drawn again under the pointer loses that
press. A check's wait is shown as `ms / 1000` (it was `Math.round`, which a later Save then wrote back).

**From a check into Explore** (0.39.0b3): `_checkPlay(id, pause)` is the one way a check's steps are played in the sandbox
(`_checkReplay` with a pause to watch, `_checkExplore` without, then `exFrom: 'here'` and `_sbxExOpen`). The look's
`prefix` is the sandbox's recorded steps, as it is from the Explore tab's own "Start from".

**A change that leaves the state as it was is a change of attributes** (0.39.0b3, found on a real home: stove on → the
thermostat's fan on). The engine's log entry for a state had `from` and `to` only, so `climate.set_fan_mode` was "heat →
heat", and every reader said or weighed the state: the timeline, a scenario's "Leaves", the suggested rules ("must be heat
within 10 s"), and Compare, which skips `from === to` and so saw no difference in what a fan was set to. `setState` now
puts `attrs` on the entry: the attributes that changed, with their new values (12 at most; none when nothing but the state
changed). Readers: `attrOnly(e)` and `attrsText(hass, st, attrs)` (`lib/sandbox/values.js`), `_fmtChange(e)` for words
(Home Assistant's own names and values for attributes); `reachLook`'s `out.attrs` beside `out.states` (a state left as it
was is no longer "left changed", so `outcomeExpect` makes no vacuous expectation of it) and `sigOf`, which tells two
endings apart by them; `suggestRules` reads only entries whose state moved (`moved`) and whose states aren't numbers
(`exact`). What is an effect at all is `lib/sandbox/outcome.js`'s to say (0.39.0b11, below).

**Rules and checks speak of an attribute** (0.39.0b3, asked for after the above: a function that only sets a fan mode had
no rule that could be made of it). One idea carries it: *what a rule speaks of is a lane, and a lane is of a state or of an
attribute*. A rule has `attr` beside `id` and `otherAttr` beside `other` (`cleanRule`; only where the thing has states;
`is`/`otherIs` are then `attrStr` values, so 21.0 is 21); `stateLane(log, id, at, first, attr)` reads the attribute from
each entry's `attrs`; `ruleLanes(log, at, startOf)` is the one maker of lanes for rules (checks, Compare's `cmpLane`, the
search's `seekLanes`, the suggestions), `startOf(id)` being the entity as the run began, attributes included. `runRule`
gives each half one name for its lane (`subj`), so the kinds (`KINDS`) are as they were; only `hold` reads the log itself
and knows which changes are of the attribute. What isn't known comes back with `{ id, attr }`. A check's expectation is a
kind of its own, `{ k: 'attr', id, attr, state }` (an older board keeps it as something it doesn't know, and never calls
the check a pass). Offered: by `outcomeExpect` (a kept scenario) and `_checkSuggest` (Save as a check) where the state
stayed as it was; by `suggestRules`, from either half (`said(e)`: a state that moved, else the attributes that did; never
a number). Words: `_subjName(id, attr)`, `_subjVal`; values and which attributes: `attrValues` (the entity's own lists:
`fan_modes` for `fan_mode`, `effect_list`…; `fixed` → a select, else typed), `attrsOffered`, `attrLike` (a value set back
on an entity by the search is of the kind it holds). An earlier pre-release board (b1, b2) reads a rule with `attr` as a
rule about the state: that is the one way this is not backward compatible, and only among pre-releases.

**Explore's scenarios and suggestions** (0.39.0b3): `.sbxwhat` says what a scenario is and what Show and Keep as a check
are for. **A scenario is told beside the same time with nothing done** (after 0.39.0b12: a function that does much on any day had ten
cards that read alike): `reachIdle` keeps in `ex.idle` what goes on by itself for each length of time a scenario took, `outcomeDiff(a, idle,
real)` (`outcome.js`) is what goes differently, and `_sbxExDiffHtml` says it. (after 0.39.0b13) That is more than how it ends: `heldIn(eng)` is how
long, how often and from when each thing that changed was in each state (`own`: the function set it; who set a thing never decides how long it was so; `lasting`: it
isn't at the end as it began, so `reachSteps` plays the whole time, as what is said of it is measured over that), `outcomeDiff` gives what differs of it (`held`, `moved`, `sent`, `said`; only of two
that took as long), and "made no difference" goes by all of it (`wholeSig`). **"The same" is said by all of two runs, never by what is told of them** (an outside
audit of the b16 candidate, C and D): `allOf(log, going)` (`outcome.js`) is every state the run changed with all it came with, every call with all it was asked of
and with, every event and message, and each run with when it began, how it ended and when; `allDiff` is what two don't share. `cmpPut` hands back `rest` (what
differs of that where nothing told does) and `same` (true, false, or null where a run went by something unknown), and every "exactly the same" on a screen asks
`cmpSame` or `cmpDiffers`: `first === null` says only that nothing *told* differs. A call that left something unknown carries what (`dimBy`), so the screen can say
that the sandbox can't show what the change comes to. Whoever adds a way of telling a run in short (one color of several, the first target of many) changes what is
shown, and can't change what is the same. (0.39.0b16) All of these are held to what the runs did by
`tests/claims.test.js`: each time a thing came to a state counts (`in[v].at`), not the first and the sum; words are held by when they were sent (`saidAt`); a run
that is still at its first wait has begun, and so has one stopped before it did anything; and `reachSteps` plays until each thing the function sets last changed,
by whoever's hand. A shake's line is told by one scenario of many: `o.wide` is how far
the others lie from it. Every scenario of a search starts at one moment (`x.now`), or two would differ by how long the search had taken. `didBy(eng)` is each piece with when it ran and what it
changed (`_sbxExDidHtml`: the day itself, and **All that happens**). A shake uses the same: how it ended beside nothing done, and two
endings of the same things beside each other (`vs`, which tells endings only; `_sbxExTwo` says when each was set where their steps read alike). A suggestion has `rules-edit-from` (its rule as JSON in `data-x`): `_rulesDlg(false, x)`
opens the rules' editor with it as the last rule. It counts as added when the function has the same rule but for its time
(`ruleSame`), so one changed and saved says Added.

**A run not over when a check ends** (0.39.0b4, from an outside read of 0.39.0b2: "an unfinished run cannot establish a
definitive zero"). `playCheck` asks `sbxGoing(eng)` once, as the run ends. `ran`, `stopped` and `notran` all hang on how a
run ends, so with a run of theirs going and none finished they give `{ ok: false, got: '…running', unsure: [{ id, short,
going }] }` (`notYet`): `runCheck` says `chk_going` by name. `notran` used to pass and `ran` to fail with "got none".
What something *is* at the end (`state`, `attr`) and what a rule counts stay judged on the time the check covers: a check
of "still open four minutes in" is a fair one. The result carries `going` ([{ key, t }]); the page keeps the keys
(`_runChecks`) and says them under a check that passed or failed (`.ckgo`, `chk_going_note`). `_checkSuggest` proposes
nothing of a run that isn't over, and the save dialog says which (`.ckgoing`). One meaning of "ran" for each kind, said in
its words: *runs to the end* is a run finished; **How many times** counts runs begun (and says how many weren't over).

**The parts of a stored check** (0.39.0b4). 0.39.0b3 gave a rule `attr`, and b1 and b2 read such a rule as one about the
state: a cleaner that keeps the parts it knows and drops the rest reads a newer board's check as something else. So what
is **stored or comes from elsewhere** is held to the parts this board knows: `cleanCheck(c, { stored: true })`
(`boardsync.js` for the store, `clean.js` for a layout's old checks, the import) leaves out a step or an expectation with
a part outside `STEP_PARTS`, `EXP_PARTS` or `ruleParts(x)` and marks the check `unknown`, exactly as for a kind it doesn't
know: `lostPart` then keeps the stored row, `laterOf` counts such an expectation as a newer board's, and `withLater` puts
it back when the check is edited here. What this board makes itself is cleaned to those parts, not held to them (a draft
carries what its kind has no use for). **Adding a part** to a step or an expectation: add it to the table (`RULE_KINDS`
for a rule) and to the check `stored: every step and expectation this board keeps reads back the same` in
`tests/rules.test.js`, which fails when a part this board writes is one it doesn't know. An older board from this version
on then keeps it and doesn't judge it. A new part of the check itself (beside `steps` and `expect`) is not covered: older
boards drop it, so it must be one they can do without.

**A replay is to look at** (0.39.0b10): `_sbxNew` with a check (a replay, a comparison's moment) sets `g.split`, so on any width one side
shows at a time and it begins on See (`_renderSbx`: `.split`, `.v-see`, `.v-do`); a sandbox opened to do something has both on a wide
board. **Explore's Keep all** is `_sbxExKeepDlg`: the checks as they would be made (`_sbxExCheck`), each with a tick, saved as one change.

**Compare beyond the function** (0.39.0b4). One run and one way to put two runs side by side (`cmpRun`, `cmpPut`,
`_cmpChecks`, `_cmpRowHtml`), with other things as the two sides:
- *Other functions a change reaches* (`ui/compare.js`: `_cmpFar`, `_cmpFarHtml`, `c.far`). Which: `reachOf(ids, o, but)`
  (`lib/fnmap.js`, the Map's own wires) over the whole-home read (`_usesRead`), the changed automations taken with what
  they name as edited too. Their checks run through the same `_cmpChecks`, when asked (`cmp-far`; `far.on` stays for the
  comparison). `cmpRun`'s `side.cfgs` gives a run this side's config for what it fetches on its way (a changed script the
  check doesn't list). **A check only says something of a change it runs**: `_cmpCovers` (an engine that held a changed
  automation or script, or a check that starts from or reads a helper whose settings changed). The others are counted
  ("Not covered"), never called a pass: a check of a function that only goes by what the changed automation turns on sets
  that thing by hand, and comes out the same whatever is changed.
- *A saved version* (`ui/versions.js`: `_verChecksRun`, `_verChecksHtml`, in the version's Compare dialog). Sides from two
  snapshots (`_verSide`: configs as they run, `on`), `side.on` setting automations on or off; `one.sides` names the two in
  the rows. Today's checks on both: a version isn't judged by the checks it had.

**Variations of a check** (0.39.0b4; `lib/sandbox/vary.js`, part `vary` in `ui/vary.js`, a check's menu: `chk-vary`). What
Explore couldn't do from a saved check: change **one** thing of it and say what comes out differently. `checkVariations(c,
ins, waits)`: each thing it starts from and each value a step sets, the other values the configs go by (`engine.inputs()`
of the check's own run, so a threshold a condition names is among them); each wait half and twice as long and a second to
either side of a time the configs name near it (`sbxWaitsIn`); each step left out. Each has `apply(check)`, which tells
its step by being the same step, so it applies to the check with other steps gone. A variation against the check as it is
is a comparison like any other (`cmpRun`, `cmpPut`, `_cmpRowHtml`, sides "As it is" and "With this change").
**Shortening**: `shrinkVariation` leaves a step out while what is left still tells the two apart (holds as it is, breaks
with the change): "still breaks" alone shortens "the light comes on" to a scenario where nothing happens. `shrinkCheck`,
for a check that fails as it is, is only for a rule broken at a moment (`res[i].at`): a rule says when it comes up, an
expectation of the end doesn't. Both take a budget of runs (`SHRINK_RUNS` over the whole dialog). Show plays a variation
through `_checkPlay`, which takes a check that isn't saved; Keep saves it with the source's own expectations. What was
found is kept on `_vary` for the same check and configs (`sig`), so coming back from the sandbox doesn't try it all again.
Decided without the maintainer, cheap to change: at most three other values a thing, four waits a step, sixty variations.

**A conflict's mark and names** (0.39.0b4): `conflictSig(c, idOf)` tells what the two start from by the registry's id
(`_cflId`: `_entMap.get(e).id`, the entity ID where the registry has none), so a rename of it is no other question; the
key's three entities follow a rename in `setaside.py`. `conflictMeant` also takes a mark signed by entity IDs (b1 to b3).

## Numbers that stand for something nobody knows

A fix may add one only where the answer says it is a guess and a verdict that rests on it is "can't tell". Those there are:

| | What it says | What stands behind it |
|---|---|---|
| `OWN_WAY` 60 s (`compare.js`) | how long a recorded change may be the automations' own, where nobody recorded whose it was | tried with and without: the verdict that hangs on it is "can't tell" |
| `BACK` 10 s | a light that says it is there and then tells the way | the same |
| `LAG` 2 s | a device that answered quickly | only a rule with a time; else "can't tell" |
| `onLine`'s tolerances | a color on its way between two | the same as `OWN_WAY` |
| `runOf`'s `OWN_NEAR` 3 s (and no more: it was `OWN_WAY` before, until an outside audit of the b16 candidate, E) | that a recorded run and a start here at the same moment are the same one; one early by the lag of what set it off is too | a run with no such start stays as recorded, for both, and is told (`apart`): the answer that hangs on it is "can't tell" |
| `MOMENT` 1 s (`outcome.js`) | two lengths of time that are told apart | words only: no verdict |
| `LEFT_MS`, `TOLD_MS` (`ui/problems.js`) | when a refused check is tried again, when an answer is told anew | when to ask, never what the answer is (`lib/confirm.js`) |

## 0.39.0b13: what a value means is part of it

From an outside audit of 0.39.0b12: five findings, all real, four of them one cause. A number, a text or a time was passed on without
what it is told in, and each place that needed to know worked it out again, or didn't.

(What a trigger compares, in which unit, and what a template's answer goes by were settled here for the hand-written engine. Home Assistant's own converters and
templates do both now. What is left of it on the page is `_eNum` and `_eLim` in `engine_triggers.js`, for the values Explore tries.)

**Whose a recorded change was is asked first** (0.39.0b16). Home Assistant keeps the context each state was made in, and the recorder keeps it with the
state: the run's own, also for what a device reports within five seconds, or a person's. `pastevents.py` `_whose` reads it for the entities the function sets
(`entities` of `past_events`), with when the run began; `sbxHistory` puts it on the step of that very row (`who`, matched by the recorder's own number `lu`,
exactly). `cmpOwnOut` goes by it: somebody else's stays (only what changed, so the row's other values don't undo what the edited version set); theirs is left out where
**that run came about here** and set it here, whatever the value is; else it happened, to both. (An outside audit of the b16 candidate, E: `runOf` took that
automation's start nearest to it, up to `OWN_WAY` earlier, "since what sets it off here may have been slow to say so there". Nothing said that the nearest start
was that run: one started by hand forty seconds after its own trigger was given to the trigger, and what it did was left out of both versions.) `runOf` now takes
a start only where it is known to be that run: at the same moment (`OWN_NEAR`, by `pairUp`), or early by just the lag of a change of theirs in what set it off (`lag`: a
row taken out as their own, which the record has later than here). A start by hand is in what `past_events` hands over (`starts` with no `source`), and `sbxPast`
plays it (`hand: true`; `pastStep`: `conds: false`, as `automation.trigger` runs it; `unknown` `hand` where the edit is to the conditions). What is left is `apart`:
recorded as theirs, no run here. It stays as recorded and is told as something the answer can't know (`past_apart`), so the verdict that hangs on it is "can't tell". The logbook tells whose too, and
Conflicts goes by that (`conflict.js`), but it has states only, no attributes. All of the next paragraph is for a change nobody recorded an origin for: before 0.39.0b16 it was
for every change, and five rounds of findings were about it. `took[].by` says which of the two it was, `told` counts them.

**What a thing is set up with is no part of a recorded day** (after 0.39.2, `start.js`, `begun`). Home Assistant never records a select's `options`. A check that didn't keep them goes by the home's now and says
so (`lent`), since a check is a home of its own; a recorded day is played in the home as it is set up now, its automations and helpers too, so there it is no gap.

**A record is never played step by step from the page** (0.39.2). Each ask of the bench is a question to the integration with every step so far in it, so a loop that asks after each
step costs the square of the steps: a day of a function with a CO2 sensor and a thermostat in it (3,000 changes) was 3,000 asks and 313 MB, and Compare hung on a phone. Whoever has the steps
already asks for them at once: `doAll` (`engine_you.js`), and in the sandbox `_sbxPlay`, with `_sbxThings` for which steps were one thing done. Whoever has to decide the next step from
what came of the last puts a `{ do: 'look', id }` where it has to look (`bench/play.py`: it notes the log's length, the time and the state, and does nothing else), supposes a
decision for every step, plays it all, decides each from its look, and plays again until what was decided is what was supposed (`cmpOwnOut`). Every round settles at
least one more, and real days take two. A day tried is given up when nobody waits for it any more (`live`).

**Who did a recorded change, by its looks** (`cmpOwnOut`). What the automations set is waited for once. A value that isn't it is theirs only before that, only
for what has a way to be on (`WAYS`, `MOVING`) and only between what it was and what it was set to; `BACK` (10 s) is for lights that say at once
they are there and then tell the way. What is left out is said (`took`), and the record is asked by itself too: `cmpRecorded` runs the
rules over it, whoever did what, and `cmpRecordPut` makes a rule broken there by a guess "can't tell", never "didn't come up".
(after 0.39.0b13) **Whether the guess decides is tried, not worked out from its time**: the record is asked again with what was left out put
as the replays have it (`recordOf(c, end, took)`: there at once, when the automation set it). Broken there as well, the guess decides
nothing. Otherwise `r.rec.as` says what was taken for granted (`way`: it may have been somebody's; else it was only seen later, `late` ms
after). **A device's moment is measured, command to record, for each change** (after 0.39.0b14; `quick`, `LAG` 2 s): `brief`, which leaves the verdict be,
is when the record with only the quick ones put in place is unbroken, and the rule has a time (`secs > 0`). It was taken from the rule's own limit, which
knows nothing of the device: ten minutes passed for a moment. A color is on its way when it lies near the line between the two (`onLine`), in one of the ways the
light tells it (`COLORS`; hue goes round).

## 0.39.0b12: a search on a real function, over a real connection

Explore was measured on a garage of six pieces on the machine Home Assistant ran on. On a function full of templates, from a phone, each scenario
took five seconds, the first round had no limit, and what there had been no time for was called stuck. What came of it:

- **Scenarios are played side by side** (`sbxSeek`, `WIDE`), what is asked in one turn of the page in one message, and taken in in the order they were made up, so what
  is found is what one by one finds. Every wait on an answer races the end (`up`): no round is longer than its time, and Stop stops.
- **A round says how far it came** (`singles.done`), and the next search goes on from there. A piece is `looked` for, or `none` (nothing that can
  be done here starts it), or not yet: only the first can be called stuck.
- **A piece is looked for by what its config says** (`reachNeeds`, `reachPlans`): its conditions made so, then what starts it, from another
  state and for as long as it asks. A script goes by its callers, with the branch the call is in (`reachCallers`). Chance comes after.
- **What can be done is all that can start something** (`inputs()`): with a new trigger followed by the sandbox comes the way to set it off there, or
  Explore calls every automation that has it stuck.
- **And searches that are nothing to each other go side by side** (0.39.0b16: `abreast`, `SIDE` of them): one piece after another, each over four or five trips to the bench, took all the time there was, and
  on a machine a little slower a third of the pieces weren't looked for. What each comes to is taken in in the order of the list, so it is what one by one gives (a check holds it to that over an uneven
  connection). Who has a sandbox started hands it on (`probe`). **Where a scenario's time goes is measured on the bench, not guessed**: play what the page asked again through `child.py` under a profiler. Four
  fifths of it was the sun, asked every 15 seconds of a day how it is, which it tells by itself; nothing on the bench may be asked over and over that has nothing to be asked for (`test_bench_life.py`).
- The weekly reference home explores every function with 80 ms on each answer, and holds it to nine pieces in ten.

## 0.39.0b12: what an answer is of, what a run did, what is known

From an outside audit of 0.39.0b11: fifteen findings, all real, most of them the same three causes one step further on.

**What an answer is of, all of it.** `given` (below) had what a run read, not what it was *made of* nor what the home adds: `items` (`ITEMS`:
one mark of the names of the automations and scripts it was handed to begin with; the others were met on the way), `on:<automation>` (only where
the check's start doesn't say), `zone`, `reg:<registry id>`. `Checks._same` wants `items` equal to what it would be handed now, so taking
something away counts as much as adding; one known difference settles it whatever else can't be told; an answer without `items` is not known.
Whatever new thing a run takes from the home goes into both `of()` and `given_now`, **and something has to look when it changes** (the hub:
`Checks.lit`, `_zone_changed`). Not held, on purpose: what a Z-Wave or an MQTT device's trigger stands for (its values, its discovery), which
Home Assistant tells nobody of when it changes.
The receipt says three things: `took`, `other` (known to be of something else: no answer on the page either, `_checkNo`: `again` while it is
tried, `left` once `LEFT_MAX` is over) and the rest, which nobody could compare and stays. A page's own result is an answer only while nobody
said otherwise.

**One account of a run**: `runsOf(id, log, going)` in `outcome.js`, for a check's three outcomes, `times`, `endOf` (what can be offered to be
expected) and the comparison with the recorder. *Began* is when its conditions and its mode let it, which for a queued run is when it joined the
queue (`t0`, as Home Assistant's `last_triggered`). A test plays every scenario Explore finds as the check it would be kept as.

**The log is the evidence; what is shown is cut elsewhere.** `setState` logs every attribute that changed. A limit there was a limit on what
rules could see. **An attribute of something unavailable isn't known** (`stateLane`; `attr` in `playCheck`): HA leaves the last values there.

**`tells(state, attr, value)`** says whether a value says more than the state does; only a value the state leaves no choice of is left out
(`AGAIN`). **`cmpOwnOut`** takes out of recorded history what the saved automations just did, attribute by attribute: what is as they set it, and
what lies on the way there (the record reaches it within `OWN_WAY`). What is left is played on both, only the attributes that are somebody
else's; `own` counts the rest.

**Reach and records.** `wires().after` has no limit but its own `seen`; `follow` counts pieces and says `cut`; `wayShort` shows a long way.
`sbxHistory` plays whole moments, and `n`, `starts` and `cover` count what is played. `sbxHeardFrom` is from when each kind of thing is kept.
`opened` (`past.js`): what the edit's webhook takes and the saved one didn't was turned away before anyone heard. Things heard carry a
number (`n`, `heard.py`), by which answers to several askings are put together: never by what they say. In the logbook, "time" is a kind of
trigger and no time: only a start's own entry says when.

## 0.39.0b11: what an answer rests on

From an outside review of how useful the tools are, thirteen findings, all of them real. Most were one of two things: an answer that
didn't say what it was of, and "nobody saw it" read as "it didn't happen".

**A check's answer and what it was given.** A run hands back a mark of every configuration it really read: `_checksWith(...).of()`
gives `o.given`, a Map from what (an automation, script or scene by its entity; `rule:<entity>`, a helper's rule;
`target:<area|floor|label|device>:<id>`, what that held) to its mark (`_markOf`; `textMark` in `lib/constants.js` is the twin of
`prints.short_hash`, held together by the `marks` cases of `tests/shared/prints.json`) or null (not there). `checksRan` sends them, one
set for all the checks that had the same. The integration (`checks.py`: `ran`, `said`, `_same`) holds them to what is there *now*
(`Reader.given_now`), as the answer arrives and each time it is asked for: `current` is true, false or **null, not known** (Home
Assistant still starting, a file that couldn't be read), and only true is an answer (`BoardSync.resultOf`). Something the run would
be given now and wasn't then counts too (`needs`). `ANSWERS` (`lib/sandbox/checks.js`) and `CHECK_ANSWERS` (`const.py`) are one number:
**raise both when the sandbox gives another answer to the same check**, and every kept one is run again. *Something new that a run
reads* goes into `given`, on both sides, or an answer outlives it. What a run is given is one thing from its start to its end
(`held` in `of()`), the second run of `runCheck` too.

**A run is given its function's helpers, and what those go by in turn** (`_followRules(label, cfgs, more, states)`, the sandbox's and
a check's alike): the members, what the configurations name, `more` (what a check starts from, what an expectation or a rule of the
function names), and from there on through each helper's own inputs. It was every helper this page had looked at so far: the same
check came out as "can't tell" on a page that had shown another function before (a helper there read something the check hadn't
captured), and its answer hung on every helper of the home. Nothing that a run is given may depend on what the page did before. An MQTT
entity's rule is part of `given` only where the run sent a message (`onMqtt`): nothing else can reach it, and a device hub describes its
devices again after every start.

**Who tells whom** (found on a real Home Assistant, where the fake and the core had said it was fine). The integration remembers how
each answer stood when boards were last told (`BoardData.stands`, `note_stands`): its hub's look at a change (`look_runs`, seconds after
it) and a board that ran them both write it, and what stands otherwise is told as `results`; the first look after a start always. A page
tells in one place, `_checksTell(label, ran, force)`: what it just ran, unless the integration has the same already, and, with nothing to
run, what it has no answer for: a page runs its checks again half a second after a change, when the old answer still seems to
count, so the telling waits for the look. What the integration doesn't take (`took`, `known`) was run on something this page hasn't heard
of yet: it is no answer here either, and is run again a little later (`LEFT_MS`, `LEFT_MAX`), everything it held read anew (`_heldOld`).

**What Home Assistant says nothing of: a helper set up again.** A helper's settings changed in its form, templates reloaded and MQTT's
discovery show only in the entity going (unavailable, `restored`) and coming back: no registry event, no reload of a configuration. A
page left open worked it out by its old template for as long as it was open. The hub hears that (`_set_up`), for what a board asked
about (`BoardData.asked`), what a kept answer is of (`Checks.ruled`) and the pieces of functions; it tells boards once they have come
(`{ what: 'sources', ids }`, ids null for many: `_tell_anew`) and looks at each function. An entity Home Assistant knows and hasn't set
up has no rule *that can be told*: left out by `given_now`, so the answer is "not known", and looked at when it comes.

**Whether all a run went by was known** is said in one place, `lib/sandbox/known.js` (0.39.0b16, an outside review), for everyone
who would call something that came of a run so: a saved check, Explore's examples and what it found a way to, the rules it offers,
the expectations a recorded check is given. It was the check's own, and the others didn't ask: Explore showed as an example, and
counted towards a rule, what the same scenario saved as a check couldn't tell. `runEvidence` is read once the run is over and what
it is held to was asked, before its log is cut down, and `asked` and `gaps` stay with what is kept of the run. `evidenceComplete`
is asked before anything is called an outcome, a way to run a piece, or a scenario that shows a rule; a run with no such record is
not complete. One that isn't stays to be looked at (Show), with its reason, and can't be kept. The static test holds what the
engine notes of it (`leaned`, `unanswered`) to that one reader. **Keep** hears what it is about to save as the checks they will be
(the judge: on their own start and steps, and held to the function's rules) and saves all or nothing: what Explore's run showed and what the
check will say are two runs. One that breaks another rule of the function is shown first, with which and how, and kept if the person says so. And what the Checks panel shows of a function is drawn again by one function (`_checkViewsChanged`) wherever its answers may
have changed: after a run here, after the integration answered, and when the board's data came in.

**Order within one instant** matters for rules and comparisons. Keep the log order when comparing semantic entries.
`earlierOrder` finds an earlier state permutation even when a later state differs. `allDiff` also handles otherwise identical
sets of calls and events. For an overlap, `stretches` carries the starting log position to Compare. Log positions identify
a witness inside one run. They do not establish equality across runs.
`allOf` has what the scenario itself set as well, in its place among what the function did (the weekly 20,000 pairs found 8 in which
a step was moved before a wait that the scenario ended at the very same time: the same lines, in another order around that step).

**What a run did has one teller**, `lib/sandbox/outcome.js`. `effectOf(entry)`: the state and the values that changed with it, without
those that say nothing of it (`IDLE`, `again`: a closed cover's position of 0, how much of a timer is left). `effectSig` is that as
one text; `leftBy(entries, get)` what is left at the end. Compare, Explore's outcomes and Keep, Shake it and Save as a check all ask
it: three of them each had an idea of their own, and a light turned on at 40 and at 220 were both "on" to all three. A new attribute
that says nothing is a word in that file.

**What Compare says when all passes** (`ui/compare.js`): `cmpValued(one)` (the values that differ, the first of each), `cmpStart1`
(a start that moved with nothing coming of it), `_cmpDiffSays` for both in words, wherever an answer says no more than a verdict:
the head, Edit's foot, each scenario that isn't shown (`.cmpdif`). `cmpFirst(ones)` picks the scenario to show: one the change
breaks, can't be told of or fixes, else one it does something in, before one that was broken already. `reachOf` gives `{ list, cut
}` and walks like the Map (`follow` in `lib/fnmap.js`: one walk, from an entity that changes or a piece that was edited, into the scripts
it calls).

**Not known can hide any number of things** (`lib/sandbox/rules.js`). `stretches` in which what a rule reads was unavailable or unknown
make it `unsure`, with what and from when to when, for every kind that could have been broken in them; what was *seen* broken is
broken all the same. `times` counts runs begun however they ended (`rr_cancelled`, `rr_waiting`: said). `cantSay(may, o)`
(`checks.js`) has the words for one that can't be told, beside a failure too (`rr_cant`); `firstBad(res)` picks what a failed check
says first: something known to be wrong, before what can't be told. **A shortened scenario is no surer than the whole**:
`shrinkCheck` and `shrinkVariation` take `base`, and a cut that turns "can't tell" into a verdict isn't taken (`noSurer`).

**Two tellings of one thing are paired by `lib/pairs.js` and `pairs.py`, and nowhere else** (a static rule; cases in
`tests/shared/pairs.json`): by what names it where both know that (a run's context, a trace's), then one to one, nearest first, and
what is left over stays by itself. Used for a recorded start and the message that explains it (`past.js`), a run in the logbook and
its trace (`timeline.js`), a conflict's change and the run it came from (`conflict.js`), a run heard and its trace (`tplwatch.py`).
Never "the first within two seconds". Who a logbook row speaks of is told by its entity (`sourceEntity`), never by its name.

**Variations** tell what the check is about from a fault: `varyOutcome(one)` gives `rule` (a rule breaks), `hangs` (its own
expectations come out otherwise), or Compare's; `VARY_ORDER`; only a `rule` is shortened; one kept expects what came of it
(`varyExpect`). **Explore beside saved checks**: `_checksRun(label)` is which pieces the saved checks run (a check that can't tell runs
nothing), `reachFirst(scenarios, pieces, had)` puts what none of them runs first; `x.had` is fixed as the search ends, so the list
doesn't move under a hand that keeps some. **A conflict kept as a check**: `conflictEnds(c, hit)` (none where both end the same),
`_cflKeep`. **What the record covers**: `sbxHistory` returns `cover` and `startsOf`, drawn by `_sbxCovFold` in a replay and in Compare.
**Shake it** shakes attributes too (`setKey`), marks the values nobody saw (`made`), and counts sequences, inputs and combinations
apart. **An example under a rule** is `_ruleEdge` (`ui/rules.js`): a new kind of rule needs its `chk_eg_*`.

**A helper whose settings are edited** (0.39.2, `madeAgain` in `compare.js`, `anew` in `bench/feeds.py`). Both versions are given the helper made by Home Assistant of their own settings, and both
begin as those make it, not as the check caught it: what the check has is what the saved settings came to. So does what is worked out from it
alone (another template that reads it). What keeps something of its own is as it was left, and what a trigger starts too. The first difference is one of what the
function does; what the helper itself comes to is told only when there is none (`behind`).

**The sandbox and the draft** (0.39.2, `_sbxDrafts`). Opened on a function, it runs with what isn't deployed; `opt.live` leaves it out (a conflict, "Run without them"), and a saved check or a
version never has it. The line in its drawer says which, always.
