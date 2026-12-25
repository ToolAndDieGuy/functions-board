# The judge

What decides the contest's Round 1 (compare an edit before saving it): Home Assistant, through these tests, and the load
times. Both builders get the same files. Once they are frozen, **`driver.js` is the only one to change**, and
`node tests/judge/frozen.js` says whether any other did.

| File | What it is |
|---|---|
| `cases.js` | The brief's cases as data: the homes, the day, what a build must answer |
| `test_truth.py`, `truth.json` | What Home Assistant's own core did in each, minute by minute and by whose doing, and the test that records it |
| `facts.js`, `truth.js` | What those records come to (time on, when the rule breaks, the first difference), and the brief's answers held to them |
| `round1.test.js`, `stage.js` | Every case in the browser, on Home Assistant's own core |
| `say.js`, `calls.js`, `units.js` | How a text is read for times, lengths and names; which commands only read; and both tested by themselves |
| `driver.js` | How the judge uses a build. **Yours to fill in** |
| `paper.js`, `self.js` | A build on paper, right and then wrong in some fifty ways: the judge's tests tested |
| `load.js`, `versions.js` | Load times, the base and each build in turn; what all of it ran on |
| `frozen.js`, `frozen.json` | Whether a file of the judge's was changed |

## Running it

A fresh checkout needs `sh tests/setup.sh backend` first (Home Assistant, its pytest package, Playwright and Chromium).

```sh
venv314/bin/python -m pytest -p no:cacheprovider -p no:respx tests/judge -q   # the records still hold
node --test tests/judge/truth.js tests/judge/units.js                         # the brief's answers match them; the judge's parts
npx playwright test -c tests/judge/config.js                                  # your build, through driver.js
FB_ONLY='R3' npx playwright test -c tests/judge/config.js                     # some of it
node tests/judge/self.js                                                      # the judge's tests tested (10 minutes)
node tests/judge/load.js base=<checkout> mine=<checkout>                      # load times
node tests/judge/frozen.js                                                    # nothing of the judge's was changed
```

`self.js` runs every page test on the build on paper, each once, none skipped. Then it runs the wrong ones: each has to fail
by the check it is about, and **every check has to have failed for one of them**.

## The rule, exactly

*The light must not be on while Vacation is on, for longer than N seconds.*

- It is broken when the two are on together for longer than N seconds, from the moment they were first on together. Together
  for exactly N seconds is allowed (R13).
- Each time together is by itself. Short ones aren't added up (R14).
- **With N at 0, any time together breaks it**, even one that begins and ends in the same moment (R11c, R11d: in the record,
  Vacation comes on and the light goes off within the same second).
- Time together still going on when the run ends counts for as long as it has lasted (R15).

A light that goes on and off in the same second has done something: it counts as a first difference.

## What the page tests ask

- The answer has to be **on the page, in words**. The driver hands over the text it read, and the judge looks for that text on
  the page, and in it for the time, the names and your word for the outcome. How it looks and where it is are yours.
- **Whole values.** Times may be said as 05:10, 05:10:00 or 5:10 AM; lengths as 14 h 30 min, 14h30, 14:30 or 14.5 hours. A name is
  found whole: "Den light on" doesn't also say "Den light".
- **Of the right version.** Where two values are said, the saved one comes first ("05:30 → 05:00"), or each comes after its label
  (`LABELS`: "15 h (was 14 h 30 min)", with "was" for the saved one).
- Your six words for the outcomes (`WORDS`) are your own, all different. One may be part of another.
- What you say of the whole may not be better than its parts.
- **The first difference isn't where the rule breaks.** In R3 the light first does something else at 05:00, and the rule breaks at
  05:10. The sandbox opens at the first.
- An answer that isn't current may be gone, or marked so that nobody takes it as current. Either way the driver answers `null`,
  and the notes say which.
- **Nothing is written.** From the draft on, every test looks at what the page asks of Home Assistant. A command counts as a write
  unless `calls.js` knows it only reads. A build that adds one that only reads names it in `NEW_READS`, and the other builder
  checks that.
- **R6b:** with nothing in the home called Vacation, its entity id is enough.
- **R7:** the judge keeps Home Assistant's answers back while it changes the draft, cancels, closes, or starts a newer comparison.
  A build that asks nothing and answers at once is fine.
- **R9:** renaming the light means its display name. Its entity id stays.
- **R12:** the core here has no recorder. The judge answers `history/history_during_period` itself, for whatever period is asked:
  the light as the saved automations had it, on every day, and Vacation always (R12a) or only from the last minute (R12b). The
  driver picks a period in which 05:00 to 05:30 in New York comes, as a person would, and the judge looks that Vacation was
  asked for over it. In R12b the page says from when Vacation is known.
- Nothing may go wrong on the page or in Home Assistant's log along the way.

## The driver

It acts as a person does: click, type, press keys, read. It never calls the board's functions, changes its data or asks Home
Assistant for an answer. The other builder reads it after both have submitted.

`ruleAsStored` gives your rule as you keep it in a saved check, so the cases don't depend on your rule's editor. Only R9 goes
through the editor.

## Sealed cases

Each side adds five, in one file, once both have submitted: `sealed/<side>.js`, exporting a list of objects like those of
`SCENARIOS` in `cases.js` (`more` adds automations to the home, by their ids). Every id is its own. Vacation may change once a
minute, never at the minute one of the first two automations starts, and the same goes for a time you give an automation of
your own: which came first would be the recorder's doing.

Home Assistant's record of them is made once, by the maintainer, on the base: `FB_JUDGE_RECORD=sealed` before the first line
under "Running it" writes `sealed/truth.json`. It has to agree with `want`, or the case is out. Whose doing the first difference
was isn't in `want`: Home Assistant says so. The same `sealed/` folder then goes on both submitted commits, and
`node tests/judge/frozen.js` is run on each before and after.

What data can't say goes in `sealed/<side>.test.js`, written like `round1.test.js`.

## By hand

The tests can't say whether a build is good to use. The maintainer does the same with each, on a computer and on a phone:

1. Change 05:30 to 05:00, compare, and say what broke, when and why, without help.
2. The same with Tab, Enter and Escape alone: is it always plain where you are, and does the reading order make sense?
3. Go to the first difference in the sandbox, and back. Is the draft there, and are you where you were?
4. Add the rule to a check and change its limit.
5. Change a value and save it without comparing. Was anything in the way?
6. Scroll every panel to its end on the phone. Is anything cut off?

## Load times

`load.js` starts a Home Assistant core for each checkout, and lets them take turns, one run each. The first three
rounds don't count. The figures are medians of ten:

- **First open**: the board's code fetched from that core, as the integration sends it, and run until there is a board to draw,
  nothing cached, at three distances, with how many files and how many KB were sent. Home Assistant's own page and the home's
  data are not in it, and the slow connection is only that: the computer behind it is the same.
- **The rest** is from the press to what a person waits for, on the small home and on one with 1,000 automations. A comparison
  is over when every check has its answer, and the ten checks' answers have to be right. The board's
  own limits (500 ms for a 40-piece function, 2 s for a scan) are held by the weekly size test, which measures inside the page.
  Here the builds are compared with the base.

A side that lacks a figure in any run stops it. Only the base may have no comparison.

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
