# Functions Board — Codex development handoff

## Project and authority
Repository: ToolAndDieGuy/functions-board. Released baseline: v0.23.0. Upcoming release completes five unreleased feature PRs already deployed privately by the owner. Thomas Rhodes is project leader and final release authority. Claude is established lead developer, especially frontend and GUI. Neon authored the five feature PRs. ChatGPT (OpenAI) / Codex is authorized to audit, implement fixes, test, and contribute GUI work. Explicitly credit AI contributions in commits and PRs; preserve existing attribution. Do not merge or release without owner approval.

## Branch and workflow
Stack in dependency order:
1. #123 feat/putback-filter — scoped restoration
2. #126 feat/tune-panel — Quick Tune
3. #127 feat/whole-function-trace — timeline and why
4. #124 feat/conflicts-and-leftovers — contested outputs and unused helpers
5. #125 feat/check-all-functions — regression runner
6. #130 fix/release-readiness — draft corrective PR targeting #125.

Work on fix/release-readiness, verify current state and concurrent contributions first. Do not force-push or independently rewrite the stack. Small reviewable commits, regression tests, actual test results, explicit limitations. Owner has authorized ordinary fixes without individual approvals. Coordinate major decisions with owner and Claude.

Read CLAUDE.md, docs/design.md, README.md, CHANGELOG.md and current testing documentation before changes. Verify other documentation paths rather than assuming they exist. Preserve Writer/Recorder, Undo/Redo, snapshots, single sandbox, native ES modules, zero runtime frontend dependencies, HA theming, shared kit, localization, admin restrictions, labels as function membership, storage compatibility and test architecture. No framework rewrite.

## Phase 1: release readiness (approved)
Complete the five features, not a wholesale architecture rewrite. Owner-reported issues:
- Tune GUI is cumbersome.
- Unassigned unused helpers repeat on every function.
- Clicking outside a drawer should dismiss it, protecting dirty drafts and distinguishing clicks from drag/pan/zoom.
- Chicken coop lighting is flagged as contested; actual configuration not yet examined. Intentional scheduled on/off is not inherently a conflict.
- Edit opens native HA editor; separate Tune action. Review double-click, Enter and Problems actions.
- Open Node-RED in Key returns 404. Investigate real ingress routes; do not bypass authentication or manage ingress sessions contrary to project rules.
- Contextual Template Studio only for applicable actual templates; global tool remains.
- Auto-arrange must respect frames, pinned nodes, notes, orientation, overlap, Undo and deterministic layout.
- Native HA editors lag since Tune introduction. Profile full stack against v0.23.0; do not assume Tune alone causes lag.

### Approved Tune redesign
Parameter-focused, not a replacement HA editor. Show name/status, frequent and pinned parameters, units, validation, Save, Try in sandbox, native editor, recent runs, optional full logic. Separate configuration menu to select, pin/unpin, reorder and reset displayed parameters; consider friendly labels. Keep presentation preferences separate from HA configuration. Stable identities; handle renamed entities, changed structures, deleted fields, blueprint inputs and revisions; never blindly apply stale array paths. Protect dirty drafts, invalid input, read-only and organize-only modes; use Writer/Recorder; sandbox never actuates real home.

### Approved Problems / Home health split
Function Problems: relevant broken references, unavailable entities, failed checks, quiet automations, relevant conflicts and appropriate function-local helper findings. Home health: unassigned/apparently unused helpers, cross-function conflicts, whole-home regression results and system-wide health. Canonical home-wide dismissals. Say “No known references found” when external/dashboard/dynamic/Node-RED usage cannot be established. Keep initial scope focused.

## Audit findings and implementation checklist
Paths below relative to custom_components/functions_board/frontend unless noted.

- [ ] **Tune stale saves (high):** ui/tune.js _tuneSave applies edits to original full config. Initial preflight refusal committed; verify _readStoredConfig and canon availability and semantics. Not atomic CAS. Test external edits, preserve drafts, consider safe nonconflicting merges, reject ambiguous structural changes.
- [ ] **Shared restore safety (high):** lib/restore.js restoreScope filters associated objects but shared helpers/devices/categories/config entries can affect other functions. Identify affected functions; destructive shared operations unchecked by default; verify scoped board/check merges, preview drift, Undo and partial failures.
- [ ] **Tune async identity:** ui/tune.js _tuneOpen/_tuneLeave reset sequence across sessions. Initial object-identity guard committed; regression test delayed/out-of-order requests.
- [ ] **Check all lifecycle:** ui/problems.js _chkAllStop/_chkAllRun/_chkAllRender could reopen closed modal. Initial invalidation committed; verify, add try/finally, cancellation, disconnect/navigation, coordinate automatic/manual checks and single sandbox.
- [ ] **Missing check results:** initial missing-result uncertainty committed. Distinguish pass/fail/unsure/skipped/incomplete; prevent stale cached results from appearing fresh, verify config generation.
- [ ] **HA upgrade tracking:** board-core.js ui.checkedHaVer initialized on ordinary saves if unset; distinguish observed version from last completed full check; canceled/incomplete runs must not count.
- [ ] **Duplicate helpers:** ui/problems.js _orphOf explicitly includes unassigned helpers on every function. Implement approved scope split.
- [ ] **Idle scripts:** _probHomeScan treated off scripts as disabled; initial fix limits exclusion to automations. Verify script call paths and avoid false positives.
- [ ] **Stale scans:** initial guard changes committed. Verify callers handle discarded results, retry as needed, deduplicate in-flight scans, improve generation/cache invalidation (registry, Node-RED, helper sources), distinguish incomplete scan from clean result.
- [ ] **Contested outputs:** lib/wiring.js findContestedOutputs/triggersCanOverlap compares opposing commands with narrow trigger heuristic. Conditions, schedules, numeric thresholds, choose branches, disabled actions, delays, waits, script calls, modes, dynamic targets/templates matter. Disjoint trigger states do not prove nonoverlapping execution. Classify confirmed conflict only with evidence, potential overlap, shared control (informational), insufficient evidence. Do not suppress genuine issues merely to fix owner's example.
- [ ] **Trace confidence:** lib/trace_log.js timelineChain/traceWhy fallback to temporal proximity (up to 10 minutes); distinguish context/trace confirmed, logbook reported, inferred, unknown. Investigate parent contexts, repeated runs, history limits and trace retention. ui/debug.js caps logbook entity query at 500 and optional failures can look empty; disclose incomplete coverage.
- [ ] **Frame-aware layout:** board-core.js _arrangeData/_place/_inFrame discards unpinned positions and ignores frame constraints. Capture membership before layout, respect groups and pinned nodes, separate unframed nodes, avoid overlap, test nested/overlapping frames, notes, both directions, Undo.
- [ ] **Node-RED:** ui/nodered.js _openNodeRed fallback ingress route plausible source of 404, not confirmed. Verify actual HA route and installation types.
- [ ] **Tune validation:** _tuneInput invalid/blank numeric input may leave old staged value. Validate visible and saved values, duration precision/ms, blueprint selectors, bounds/defaults and unchanged fields.
- [ ] **Native editing:** board-core.js _openItem routes logic to Tune unless HA flag; ensure Edit/double-click/Enter native, separate Tune, preserve recipe actions. Problems links for off-board logic may no-op.
- [ ] **Drawer lifecycle:** review _openDrawer/_closeDrawer/_leaveDrawerMode and native editor watcher cleanup across transitions. Dirty guards for outside click, switching, Undo reload and native editor navigation.
- [ ] **Template gating:** review _canExplainTemplate, especially broad source/triggers and JSON regex detection.

## Initial commits (preliminary, not tested)
- cc3c67704086ee1f4e9bbce6bc97d877418dc774 — Tune stale session responses.
- 1fd1ffcfb842941d3aa403900f83854196e75628 — idle scripts, stale scans, closed check sessions, missing results.
- b1f407a60ef62d9b764fc3a63ee31fec31e9b32a — localized stale config message.
- f8acb87b7bc26c55ba5a6b0359ee0a8b9251297d — stale config refusal.
PR #130 includes ChatGPT attribution. Prior chat could not clone GitHub locally; source inspection and commits used connector. Independently inspect and validate these changes; correct any mistakes. No test pass claimed. No merge or release.

## Performance
Compare released v0.23.0, stack tip and corrective branch. Profile whole-home scans, config fetching/cache, graph analysis, background checks, native editor iframe/watch subscriptions, snapshots, HA selector mounting, DOM mutations, timeline, layout/edges, listeners and cleanup. _runChecks may fetch overlapping configs repeatedly; inspect dedup and generation. Tune redraw mounts selectors repeatedly. Measure before/after. Proposed targets (not measured): selection/drawer shell ~100ms, minimize main-thread tasks >50ms, smooth panning/zoom, no material native editor regression, background yielding. Synthetic homes 100/500/2000/5000 entities.

## Testing
Read current test docs and verify commands. Existing entry points sh tests/setup.sh all and sh tests/run.sh; verify flags before use. Static contracts, JS/Python unit tests, fake HA Playwright, real HA, accessibility, layout, mutation and jitter tests. Add lowest appropriate regression coverage, delayed responses, unrelated-config preservation, desktop/mobile/light/dark/keyboard. Do not weaken tests or blindly update snapshots. Owner private HA acceptance and Claude review before release.

## Approved subsequent roadmap
Phase 2: incremental independently testable controllers: drawer lifecycle first, native editor sessions, config analysis, home scanner, check coordinator, layout, rendering scheduler, subscriptions. Preserve existing conventions; extract for clear ownership and testing, not line count alone.
Phase 3: broader GUI improvements with Claude leading: information architecture, discoverability, action hierarchy, contextual controls, responsive/accessibility, consistent drawers/dialogs, progressive disclosure and responsiveness. Extend design standard deliberately.
Phase 4: new features, especially approved Impact Preview: before modifying/replacing/deleting entities show affected functions, logic, helpers, device/entity dependencies, known external references, shared resources, consequences and limitations. Other future possibilities: documentation generation, reusable function templates, dependency analysis, diagnostics, configuration comparisons and reliability reporting. Not part of immediate release.

## Start actual work
Inspect repo/branch, read project contracts, verify PR #130 and other contributors' changes, establish baseline tests, validate initial corrective commits, then implement release fixes. Prioritize data safety, native Edit/Tune split, drawer lifecycle, Check all correctness, Tune redesign/pinning, Home health, conflict/trace accuracy, frames, Node-RED and performance. Adjust based on dependencies. Maintain persistent checklist with investigated/confirmed/implemented/tested/review/acceptance/blocked states. Never equate committed with validated.

Owner welcomes independent thinking and disagreement. Favor correctness, safety, evidence, maintainability, native integration, measured performance, useful interfaces and reproducible tests. Build trust through work, not promises.
