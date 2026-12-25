# The judge

What decides the contest's Round 1 (compare an edit before saving it): Home Assistant, through these tests, and the load
times. Both builders get the same files. Once they are frozen, **`driver.js` is the only one to change**, and
`node tests/judge/frozen.js` says whether any other did.

| File | What it is |
|---|---|
| `cases.js` | The brief's cases as data: the homes, the day, what a build must answer |
| `test_truth.py`, `truth.json` | What Home Assistant's own core did in each, minute by minute, and the test that records it |
| `facts.js`, `truth.js` | What those records come to (time on, when the rule breaks, the first difference), and the brief's answers held to them |
| `round1.test.js`, `stage.js` | Every case in the browser, on Home Assistant's own core |
| `driver.js` | How the judge uses a build. **Yours to fill in** |
| `paper.js`, `self.js` | A build on paper, right and then wrong in 14 ways: the judge's tests tested |
| `load.js` | Load times, the base and each build in turn |
| `frozen.js`, `frozen.json` | Whether a file of the judge's was changed |

## Running it

`sh tests/setup.sh` first, as for the other tests.

```sh
venv314/bin/python -m pytest -p no:cacheprovider -p no:respx tests/judge -q   # the records still hold
node --test tests/judge/truth.js                                              # the brief's answers match them
npx playwright test -c tests/judge/config.js                                  # your build, through driver.js
FB_ONLY='R3' npx playwright test -c tests/judge/config.js                     # some of it
node tests/judge/self.js                                                      # the judge's tests tested (5 minutes)
node tests/judge/load.js base=<checkout> mine=<checkout>                      # load times
node tests/judge/frozen.js                                                    # nothing of the judge's was changed
```

## The rule, exactly

*The light must not be on while Vacation is on, for longer than N seconds.*

- It is broken when the two are on together for longer than N seconds, from the moment they were first on together.
- **With N at 0, any time together breaks it**, even one that begins and ends in the same moment (R11c, R11d: in the record,
  Vacation comes on and the light goes off within the same second).
- Time together still going on when the run ends counts for as long as it has lasted.

## What the page tests ask

- The answer has to be **on the page, in words**. The driver hands over the text it read, and the judge looks for that text on
  the page, and in it for the time, the names and your word for the outcome. How it looks and where it is are yours.
- Your six words for the outcomes (`WORDS`) are your own. No two may be alike.
- Times may be said as 05:10, 05:10:00 or 5:10 AM; lengths as 14 h 30 min, 14:30 or 14.5 hours.
- An answer that isn't current may be gone, or marked so that nobody takes it as current. Either way the driver answers `null`,
  and the notes say which.
- **R6b:** with nothing in the home called Vacation, its entity id is enough.
- **R7:** the judge keeps Home Assistant's answers back while it changes the draft, cancels or closes. A build that asks nothing
  and answers at once passes by not showing the old answer afterwards.
- **R9:** renaming the light means its display name. Its entity id stays.
- **R12:** the core here has no recorder. The judge answers `history/history_during_period` itself, for whatever period is
  asked: the light as the saved automations had it, and Vacation only in the last minute. The driver picks a period in which
  05:00 to 05:30 in New York comes, as a person would.
- Nothing may go wrong on the page or in Home Assistant's log along the way.

## The driver

It acts as a person does: click, type, press keys, read. It never calls the board's functions, changes its data or asks Home
Assistant for an answer. The other builder reads it after both have submitted.

`ruleAsStored` gives your rule as you keep it in a saved check, so the cases don't depend on your rule's editor. Only R9 goes
through the editor.

## Sealed cases

Each side adds five, in one file, once both have submitted: `sealed/<side>.js`, exporting a list of objects like those of
`SCENARIOS` in `cases.js` (`more` adds automations to the home, by their ids; `want.firstBy` names the automation behind the
first difference when it isn't Den light on). Home Assistant's record of them is made with `FB_JUDGE_RECORD=1` before the
first line under "Running it", and has to agree with `want`: a case Home Assistant disagrees with is out.

What data can't say goes in `sealed/<side>.test.js`, written like `round1.test.js`.

## Load times

`load.js` starts a Home Assistant core for each checkout, and lets them take turns, one run each. The first three
rounds don't count. The figures are medians of ten:

- **First open**: the page fetched from that core, as the integration sends it, and run, nothing cached, at three
  distances, with how many files and how many KB were sent.
- **The rest** is from the press to what a person waits for, on the small home and on one with 1,000 automations. The board's
  own limits (500 ms for a 40-piece function, 2 s for a scan) are held by the weekly size test, which measures inside the page.
  Here the builds are compared with the base.

The base, on the judge's machine (two cores), before and after its page was sent as one file:

| Median of 10 | 122 files | The base: one file |
|---|---|---|
| First open, at home (2 ms away) | 194 ms | 74 ms |
| First open, remote (40 ms, 20 Mbit/s) | 1,044 ms | 427 ms |
| First open, slow phone (100 ms, 5 Mbit/s) | 2,737 ms | 1,487 ms |
| Size as sent | 924 KB | 816 KB |
| Opening Edit, small home | 54 ms | 49 ms |
| Opening a 40-piece function | 94 ms | 96 ms |
| Scanning 1,000 automations | 270 ms | 272 ms |
| Opening Edit, large home | 194 ms | 201 ms |

The base timed against itself has differed by up to a tenth in the last three, so a difference that size counts only when
it comes back in a second set of runs. The machine's own speed changes from day to day: compare within one run, not with
this table.
