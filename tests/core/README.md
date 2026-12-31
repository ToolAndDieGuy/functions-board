# The board on Home Assistant's own core

Each test gets a new Home Assistant: its real core, with this integration really on it, set up on a home written as data.
The first in a worker takes a few seconds (Python loads it); each after is about half a second. So nothing is ever put
back, and what the integration does is what it does, not a copy of it.

| File | What it is |
|---|---|
| `host.py` | one process a worker (a new one after 40 cores: about 3 MB stay of each). A core that is stopped is gone as one whose process ended (`stop`, 0.39.0b16): what it left on the loop for later is taken off, and what the process remembers of it is emptied. Home Assistant leaves both to its process ending, so every stopped core went on working beside the next ones, and stayed in memory with all it was; starts and stops the cores, and does what no page can: a device reporting a state, time passing, Home Assistant refusing something |
| `core.js` | the bridge: the page is the one `tests/board/fake-ha.js` serves (its faults, gates and jitter too), and every question it asks goes to the core. What a test does to the home apart from the page is here |
| `home.js` | homes as data: `home({ automations, scripts, helpers, entities, functions })`, and `garage(more)` |
| `board.js` | **the driver**: the board as a person uses it. The only file here that knows how the board is built |
| `fixtures.js` | `test` with `start(home)`, and what fails a test besides its checks |

```sh
npx playwright test -c tests/core.config.js                 # all of it
FB_SUITE=pause FB_ONLY='Undo' npx playwright test -c tests/core.config.js
FB_JITTER=7 npx playwright test -c tests/core.config.js     # answers late and out of turn
```

## The rules

1. **A test says what a person does and sees.** `board.pause()`, `board.versions()`, `board.said()`. No selector, no method
   or state of the board's (a static rule). What the driver can't do yet is a new method in the driver, and it only
   clicks, types and reads what's on the page: a step no person can take isn't a step.
2. **Nothing is waited for with a time.** Everything done ends *settled*: Home Assistant has nothing in hand, what it said is
   on the page, the page asked nothing more and has no redraw or save still to come. Waits of two seconds or less that the
   page set are run at once, in the order they were due. Longer ones (a message left up to be read) keep their time, and so does
   what waits for the person (0.39.0b11): with a field in hand, another device's change is put off until it is let go of.
   `home.meanwhile(…)` does something with nobody waiting for it; `home.slow(type)` holds one kind of answer until `go()`.
   `home.later(seconds)` is time passing in Home Assistant.
   `home.restart({ cut })` is Home Assistant stopped and started again on the same folder; with `cut` the power went, so
   what it remembers as on is what `home.recorded()` last wrote.
3. **Nothing is sent by hand that the integration should send.** If a list only follows when a test pokes it, the list is
   broken. (Two such faults were in 0.38.0, behind tests that poked.)
4. **Suites are by feature**, and a test's name is a sentence about the feature, with no version number.
5. **A check looks at the result where it counts**: on the page, and in Home Assistant (`home.isOn`, `home.stored`,
   `home.labels`, `home.version`).

What belongs here: whatever crosses from the page into the integration and back. The engine's own rare cases stay in
`tests/backend`; drawing, layout and accessibility stay on the fake, where nothing of the engine is involved.
