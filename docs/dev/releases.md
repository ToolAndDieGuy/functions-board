# Releases, CI and mutants

Versions, pre-releases, a full release step by step, what CI runs, mutants, and flaky checks.

[The other notes](README.md) · [How to work here](../../CLAUDE.md)

**Branches and releases** are under Conventions. In short: a branch and a pull request for every change; stacked pull
requests merge in order; merge when every check is green; bump the version only to release. While a rebuild or any
long piece of work is under way it lives on its own branch with pre-releases cut from it (`node scripts/bump.js
0.37.0b8`, push, wait for Validate on that commit, then Actions → Release → Run workflow on the branch, or `gh api -X
POST repos/{owner}/{repo}/actions/workflows/release.yml/dispatches -f ref=<branch>`), and `main` keeps the last full
release until the maintainer has tried the pre-release on a real home. **Never number a pre-release from one digit
into two on the same UTC day** (b9 then b10): GitHub lists a day's releases by version with the letters-and-digits
tail compared as text, so b10 comes below b9, and HACS takes the top of that list as the newest (0.37.0b10 was never
offered; the same code went out again as 0.37.0rc1). **The day is the one the commit was made on**, not the one it is
published on (0.39.0b11: b10, committed on the 28th and published a minute into the 29th, came below b9 and b8): make the
version's commit on the later day (`git commit --amend --no-edit --date now`), and let Validate pass on that one. The release
job asks before it publishes (`scripts/release_order.py`), and refuses one that wouldn't be first. After a release, check
that its tag is first in `gh api repos/{owner}/{repo}/releases --jq '.[0].tag_name'`.
A release by hand from `main` (0.37.1) needs Validate passed on that commit and the commit to be `main`'s tip: a static
rule holds `release.yml` to it.

**From the release before, and back** (0.39.0b8). `tests/backend/fixtures/storage_<version>.json` is what that release's own code
kept of an invented home, and `test_upgrade.py` starts this version on it: before a full release, add the one of the last full
release (run in a worktree of its tag, by its own commands). Then the other way by hand: that release started on files this one
wrote, and what it doesn't understand goes under "Going back to an older board" in `docs/versions.md`.

**A page left open over an update** (0.39.0b11) goes on asking in its own version's words until it is reloaded, by itself too: what isn't
taken is an error in Home Assistant's log each time. So a command takes what the pages before it send: what is new in a message may be left
out (and is then answered as what it is: nothing kept of it), and nothing is taken out of one; a command that has to ask for more gets a name
of its own. `test_older_page.py` holds every command to `fixtures/commands.json`, what the versions listed there send. Before a full release,
add the one of the last full release and of the last pre-release (the file's head says how). And try the update itself on a home with its
page open: that is how this was found.

**The slow checks come before the number** (0.39.0b16). A version was bumped, approved and then stopped by a weekly job, twice, and each number was spent. So for any version, before
`scripts/bump.js`: the weekly jobs on the branch (`jitter`, `mutants` and `diff` for a pre-release; all of them for a full release) and the update tried on a home with its pages open. Bump on
green, and change nothing but the version after it.

**A full release, step by step.** Its short notes in `docs/releases/X.Y.Z.md` (see Conventions); the weekly jobs run on
the code that will go out, one by one (`minimum`, `beta`, `strict`, `jitter`, `mutants`, `monkey`, `diff`, `pause`: `gh
api -X POST repos/{owner}/{repo}/actions/workflows/weekly.yml/dispatches -f ref=<branch> -f "inputs[only]=<job>"`);
`node scripts/bump.js X.Y.Z`, and the entry's doubled headings merged; the pull request green and merged into `main`;
then look at what was published: the tag first in the list, the latest release, its notes, and their links.

- **Versions**: `node scripts/bump.js X.Y.Z` updates the manifest, the board's `VERSION` and the CHANGELOG heading (it
  writes today's UTC date; fix it to the local date if they differ). Each release gets a CHANGELOG entry written for
  users. Changes not yet given a version go under `## Unreleased` at the top of the CHANGELOG; `bump.js` turns that
  into the version's entry, and a pre-release's entry into the next pre-release's or the release's (one entry for
  0.37.0b1, 0.37.0b2 and 0.37.0, with what was written under `## Unreleased` since at its top).
- **Releases are automatic** (`.github/workflows/release.yml`): when a push to `main` passes Validate and the
  manifest's version has no tag yet, it tags `vX.Y.Z` and publishes the GitHub release HACS installs from, with that
  version's short notes. So bump the version only when you mean to release, and in a stack of PRs
  bump only in the last one (the others write under `## Unreleased`). It releases only the tip of `main`, so quick
  merges in a row release once. **Every version has short notes of its own** (0.38.0; pre-releases too since 0.39.0b17), `docs/releases/X.Y.Z.md`: what
  Home Assistant shows when it offers the update. A summary of what's new, the fixes worth a line, and last the link
  to the whole CHANGELOG at that tag; whole addresses only, one line to a paragraph (GitHub keeps line breaks), under
  4,000 characters (a static rule). `release.yml` refuses a version without it. A pre-release's say what is new
  since the one before it: its CHANGELOG section has all of them in it, and went out as 15,000 words (0.39.0b16). **A pre-release** (a version ending `a1`, `b1`, `rc1`: `node scripts/bump.js 0.37.0b1`) is
  published by hand from the branch it is on (Actions → Release → Run workflow → that branch), marked as a pre-release
  and never as latest, and only once Validate has passed on that commit. HACS offers it only to a home whose
  Pre-release switch for the integration is on. A branch can publish nothing else. Work on branches with PRs; stacked
  PRs merge in order.
- CI (`.github/workflows/validate.yml`) runs the layers as parallel jobs (`tests/README.md`, "In CI"): the HACS
  action, hassfest, the quick tests (Board script), the backend tests, the board on the fake, the board on the core, and
  the real-HA suites split over two jobs (a new suite goes into one of their `--only` patterns; a static rule checks).
  **Everything runs on `main`**, by hand, and on a branch whose manifest has a version of its own (a pre-release's);
  **a pull request and a branch's push run the layers the change touches** (0.38.1, `tests/affected.js`: a short table,
  a file it doesn't know is everything; Board script's summary says what and why, and the others wait for it). A pull
  request also runs the mutants of its change. A new kind of file gets its line in that table, or runs everything.
  A job asks for its suites by whole names (`^(…)$`): "home" is the library's suite, `board-home` the board's.
  `.github/workflows/weekly.yml` runs weekly: against Home Assistant's newest release, betas included (`FB_HA=beta sh
  tests/setup.sh` does the same locally; it also checks the sandbox has every per-entity trigger it has,
  `gen_sandbox_triggers.py --check`, and integrations it can't import keep their entries; issues labelled `ha-beta`),
  every mutant (`node tests/mutants.js --ha`), the board and core suites under jitter with 200 random sequences, and everything with `FB_STRICT=1` (no
  flaky test, no check quarantined for more than 30 days). Each weekly job opens its issue under a label of its own
  (`ha-beta`, `ha-minimum`, `mutants`, `flaky`, `jitter`, `sandbox-diff`, `docs`), and the mutants run in ten parts
  (`node tests/mutants.js --shard=i/10`).
- **HACS's check calls a good `hacs.json` invalid** when GitHub's file server is too busy to give it (`503 Backend.max_conn
  reached`; nothing in the action's own log says so). `tests/served.sh` waits until it is served six times in a row, and when the
  check fails all the same, waits again and asks once more: one that is really wrong fails both times (0.39.0b9).
- **Mutants** (`tests/mutants.json`, `node tests/mutants.js [--ha] [--changed=<base>] [pattern]`): each entry breaks the code in one
  exact place and names the check that must catch it. When you fix a bug or add a check, add a mutant for it (the
  break you made by hand to see the check fail, written down). When code a mutant breaks changes, the mutant goes
  stale and fails: update its text. **The check it names must catch it every time** (0.38.2): never a random sequence (a static
  rule; a new kind of step changes what every seed does), a state that may happen to change, or a look that may come first. See
  the check pass on the good code before believing that it caught anything. A break that only the made-up pairs see
  (`claims:`, 0.39.0b16) is seen by what their generator makes from its seed: change the generator and `--changed` runs them
  all, and one that takes more pairs than the suite's own says how many (`env`: `FB_CLAIMS`). Where one case shows it, hold
  it by that case in a Node suite instead. Run them with the runner itself, never with a helper at another size: two were
  believed caught that way, and the weekly run found them unseen.
- **Flaky and quarantined** (`tests/lib/checks.js`, `tests/quarantine.json`): CI runs a failed browser test once more;
  one that passes then is flaky, passes, and is listed in the run's summary with what the first try failed for (0.39.0b11). It
  has a cause: find it before the release, as for a red one. A check that can't be fixed at once can
  be quarantined (suite, check, why, since): it still runs and shows, but doesn't fail the run. Fix it within 30 days;
  the weekly strict run fails after that.

**The zip HACS installs** (0.39.0b8). `hacs.json` has `zip_release` and `filename`; `release.yml` makes the zip with
`scripts/release_zip.py` (the integration's folder at that commit, its files at the top) and publishes the release with it,
never after it: a version with no zip can't be installed. HACS reads the `hacs.json` of the version it installs, so the
versions from before this still install from the repository's archive. The download count it shows is GitHub's, of the zip
of the one version it would install; it isn't how many homes have the board. `hide_default_branch`: `main` has no zip, so
HACS doesn't offer it.
