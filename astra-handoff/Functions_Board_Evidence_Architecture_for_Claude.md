# Functions Board · Preserving evidence across features

For Thomas and Claude · Astra · 30 December 2026

**Review recommendation — integrate the change as a unit on a test branch.** Five defects shared a design flaw. Each feature could throw away information, then make a decision that required the discarded information. The remedy is to make the evidence for a claim travel with it, and to check the claim again at the point where it becomes a saved check or a visible answer.

| Revision | Git object |
|---|---|
| Audited b16 candidate, still labeled 0.39.0b15 | `e6be11c9c29ea0b20dd7037c7e605aa293723a71` |
| One isolated implementation commit | `3be614b8c11b56c9dfba4bd7ace8a968b7cf7f7f` |
| Verified source tree | `19a542844c1fdc99b5db7d51156b2c446464e9f8` |

## What changes for the user

- A manually started time automation now appears in history. Two toggles two seconds apart produce a two-second pulse. The five-second rule passes.
- Reversing “light off, Away on” at one instant can briefly leave both on. Compare shows both orders even without a rule. A zero-second rule identifies **Away turning on** as the start of the violation.
- An unknown lighting profile that decides whether the pump runs produces an explanation and **Show**. Explore withholds the pump claim and excludes that example from confirmed support. An explicit known brightness still works.
- **Keep** replays the actual selection before submitting it. If one example no longer holds, no check in the selection is written. A deliberate rule counterexample must reproduce its failure.
- When a newer accepted snapshot withdraws a pass, the open Checks panel removes it without requiring the user to reopen the panel.

## Architecture and implementation

Paths below are relative to `custom_components/functions_board/`. Frontend library names are under `frontend/lib/sandbox/`.

### 1. Preserve the origin and number of inputs

`past.js` separates what to request from which triggers the simulator can reproduce. Request starts for every in-scope automation once per ID, regardless of trigger platform. Keep the existing query batching. In `pastevents.py`, resolve the recorder parent context to a caller on the server. Only the entity and, where needed, a flag that the parent predates the replay are sent. The run-list fallback in `websocket.py` explicitly marks starts whose source is unavailable.

| Recorded fact | Replay policy |
|---|---|
| Direct call with empty recorder source and no known in-scope parent | Inject each occurrence in sequence, including repeats within one instant. |
| Call linked to an in-scope parent during the replay | Each version generates its own call. Removing the action in the draft must remove the call. |
| In-scope parent predates the replay, or source unavailable | Preserve the uncertainty. Do not invent a manual call. |
| Known automatic trigger | Replay the corresponding stimulus under the existing trigger rules. |

`sbxOwn` still reconciles events and MQTT. It has no authority to delete a run by proximity. This also keeps the direct-start count aligned with what survives that step. The storage format for checks is unchanged.

### 2. Compare ordered behavior and retain the witness

`compare.js` retains per-entity summaries for the chart. Before the earliest per-entity difference, `earlierOrder` checks the cross-entity state sequence and retains entries from both sides. When those summaries expose no difference, `outcome.js` also examines semantic log order after checking membership and multiplicity. A changed expectation precludes exact equality. Missing history evidence prevents a positive equality claim.

`rules.js` keeps the log position that started a prohibited interval. `frontend/ui/compare.js` uses it for the explanation and navigation. Numeric log IDs are local references within a run. Comparing them across runs would confuse incidental logging changes with behavioral differences. The generated oracle in `tests/claims.test.js` now preserves sequence while normalizing object keys and service targets.

### 3. Give each run one assessment of completeness

The new `evidence.js` is the shared boundary. Call `runEvidence` after relevant reads, before reducing the trace. Carry the unanswered prompt and structured gaps with the run. `evidenceComplete` rejects a missing assessment. `evidenceReason` supplies the explanation. A consumer may add a reason for doubt, such as a missing saved input. A reduced output cannot clear an engine gap.

- `checks.js` retains capture-specific checks, alternate-input replay and rule-specific uncertainty. An unknown field matters when a decision relies on it or an expectation needs it.
- `reach.js` separates incomplete examples before crediting outcomes, goals, baselines or order reductions. A representative example remains available for inspection. A step-limit halt stays visible after the engine resumes.
- `suggest.js` requires assessment data for candidate discovery and support. In a mixed test with two confirmed, two unknown and two halted scenarios, the count is **2 supported out of 6, with 4 open**. An unassessed trace cannot produce suggested expectations.
- `frontend/ui/sandbox/explore.js` runs the normalized selection through the existing check runner before the batch write. This catches changes during trimming, capture and expectation selection. The operation checks that the same Explore session is still active.

This is a conservative decision at run scope. A single unresolved branch may withhold a separate valid result. A later improvement could track which outputs depend on each unresolved decision. Require a control with two independent automations before narrowing that policy. Never infer a known outcome just because the final field has a concrete value.

### 4. Render the accepted answer

`frontend/ui/problems.js` routes local runs and confirmation receipts through `_checkViewsChanged`. `frontend/ui/saved.js` uses it for incoming board changes. A reply can update the snapshot for a whole function while leaving every submitted check’s waiting flag unchanged. The existing synchronization and confirmation code retains ownership of which answer stands. The view refreshes from that decision.

Both answer revisions advance from 7 to 8. The board must re-evaluate old answers. Saved check definitions, rules, versions and user data require no migration. Deploy frontend and backend together. There is no new database, simulator, automation runtime or external service.

## Integration plan

The ZIP includes a full tracked source snapshot under `source/`, a one-commit Git bundle, a mail patch and this document. Use one import route. The bundle preserves the exact commit. From an existing clone that contains the base, with the extracted files in its parent directory, run the following.

```sh
git bundle verify ../Functions_Board_Evidence_Rebuild.bundle
git fetch ../Functions_Board_Evidence_Rebuild.bundle HEAD
git worktree add -b review/evidence ../functions-board-evidence FETCH_HEAD
cd ../functions-board-evidence
git rev-parse HEAD
git diff --check HEAD^ HEAD
```

For a patch-based review, start on a fresh branch at the base and run `git am ../Functions_Board_Evidence_Rebuild.patch`. The committer metadata can change. Compare `git rev-parse HEAD^{tree}` with the tree above. I verified the bundle and independently applied the patch to a clean checkout of the base and matched the tree.

If development has moved on, cherry-pick the implementation onto a separate integration branch. Reconcile changes in recorder handling, rules, confirmation and the answer revision together. Use the next unused revision if 8 already has a different meaning. Regenerate the dependency map with `node scripts/gen_registry.js` after resolving imports. Run compatibility tests before publishing. The manifest and release branches are untouched.

## Verification and release gates

With the repository’s development dependencies installed, these are the main repeatable checks.

```sh
node scripts/gen_registry.js --check
node --test --test-concurrency=3 tests/*.test.js
FB_JOINED=1 node_modules/.bin/playwright test -c tests/board.config.js -g '0.39.0b16 Evidence ' --workers=2
python -m pytest -p no:cacheprovider -p no:respx tests/backend/test_pastevents.py tests/backend/test_boarddata.py tests/backend/test_fnlog.py tests/backend/test_websocket.py -q
python -m pytest -p no:cacheprovider -p no:respx tests/diff -q -c tests/diff/pytest.ini --rootdir tests/diff
FB_JOINED=1 node_modules/.bin/playwright test -c tests/core.config.js saved.test.js --workers=1
```

Run mutation tests in a separate disposable checkout with its own dependencies. They deliberately edit source files while testing.

```sh
FB_JOINED=1 node tests/mutants.js '^evidence: '
```

### Results

| Scope | Result |
|---|---|
| Full top-level Node suite on the final tree, including joined build, generated comparisons and static safeguards | 2,847 passed, zero skipped |
| Recorder, board data, function log and WebSocket backend suites | 84 passed |
| Sandbox differential suite against Home Assistant Core | 216 passed |
| Saved-check browser suite on test Core | 15 passed |
| Joined Compare, Explore, Rules and Panel browser suites during development | 69 passed |
| Focused joined retest for Compare, Explore and sandbox workflows | 10 passed |
| Final joined regression cases covering all five findings and refusal of a bad batch | 4 passed |
| Deliberate regressions added with this change | All 12 caught by their named tests |

The browser selections overlap. The broader suites ran during development and the final targeted runs covered the subsequent changes. I used synthetic fixtures, Chromium and a disposable Home Assistant Core 2026.12.3 environment. When network adapter enumeration was denied, the test harness reported only loopback. The integration itself has no environment workaround.

### What to watch before shipping

1. **History provenance.** Recorder parent matching relies on retained contexts and the existing one-hour lookback. A long-running parent outside the query, a purged event or an external call with unusual condition options can leave genuine ambiguity. Verify with a long delay spanning the start of the requested interval. Event and MQTT reconciliation still use the existing matching windows.
2. **Precision.** Preserve relative order within a tick. The UI shows a short witness and the sandbox still advances by simulated time. It cannot pause a physical device between two commands that have the same simulated timestamp. Test repeated transitions and delayed physical feedback separately.
3. **Uncertainty.** The first version deliberately suppresses some negative findings when Explore has incomplete examples. Track whether unrelated “couldn’t start” findings become too hard to discover. Retain Show, the reason, and the known-input control in any refinement.
4. **Keep latency and concurrency.** Rechecking the selection adds local simulation and configuration reads. Time a large selection with templates. Validation and the existing save are separate operations, so another device can change the home during that interval. A later saved-check run can legitimately differ. Keep the existing confirmation system authoritative.
5. **Snapshot ordering.** The stale-pass regression uses deliberately reordered fake processing. It reproduces a model-to-view mismatch. I have not established that one live Core connection processes those requests in that order.
6. **Release checks.** Run project-wide CI, the remaining backend and browser suites, the API test and release packaging on the eventual integration SHA. Exercise a separate test instance on phone and desktop. I did not deploy to a real home, publish a release, change shared branches or rerun every weekly job.

### Maintenance rule

For each new feature, document the strongest sentence it will show and the facts needed to justify that sentence. Add a test that removes one fact before the feature receives it. Assert the rendered answer and, if applicable, what was saved. Pair it with a complete example that must still work. The strongest regression here is a deliberately corrupted second check in a selection. The test verifies that the first check was never saved either.
