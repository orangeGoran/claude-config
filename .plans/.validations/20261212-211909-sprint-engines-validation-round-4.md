# Validation round 4: 20261212-211909-sprint-engines.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`20261212-211909-sprint-engines-validation-claude-4.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`20261212-211909-sprint-engines-validation-codex-4.md`)
- Regressions from the round 3 edits: none (the Claude validator checked each round-3 edit against the code)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | "Refuse new errors" conflicts with the sprintDeadline() mirror, which refuses every error | VALID | `features/sprints/routes.mjs` sprintDeadline() refuses any parsed error. Step 6b now compares the old and new error lists and names the deviation; test: a sprint with an existing bad `@project` gets 200 and keeps the error. |
| F2 | Codex (blocking) + Claude | Two Engines lines: the `engines` value is not stated | VALID | Step 4: engines `{}` with the duplicate error, so launches use the global engines; unit and enginesFor() tests with two different valid lines. |
| F3 | Codex (blocking) | The Browser test expects a tick with `DASH_WATCH_MS=0` | PARTIALLY VALID | The page repaints from its own state poll (`page/js/shell/state-poll.js` calls renderChecklist()), which does not need the watcher. The Browser test now names that poll and waits 10 s. |
| F4 | Codex | A deferred paint can stay hidden after the dropdown closes while the focus stays | VALID | Step 13: a `blur` on each engine select calls renderChecklist(); Browser test moves the focus with Tab. |
| F5 | Claude | contracts.md has three places that say `engines.json` | VALID | Step 16 now covers each place (with the grep command). |
| F6 | Claude | routes-launch.test.mjs has no until() and must not import another feature's helpers | VALID | Tests bullet: a local poll, and a wait until `launches` no longer holds the slugs before the rmSync. |
| F7 | Claude | The throwing-stat test needs a sprint file first and a ledgerNow replaced after fakeCtx() | VALID | Tests bullet updated. |
| F8 | Claude | The CTX line differs in Affected files and step 8 | VALID | Both now use the `proj ?` guard. |
| F9 | Claude | routes-sprints.test.mjs is 609 lines | VALID | New file `routes-sprint-engines.test.mjs` (Affected files, step 7, Tests, How to verify). |
| F10 | Claude | Browser test command: `DASH_PORT=` must come first for the allow rule | VALID | Command rewritten. |

Only Claude found F5–F10. Only Codex found F1, F3, F4. Both found F2.

## Validation response

Accepted and applied: F1, F2, F4–F10. Partially applied: F3 (the poll exists; the test now names it).

## Final edits check

Diff of `-pre-round-4.md` against the plan read hunk by hunk. Citations: `page/js/shell/state-poll.js` (renderChecklist call, opened), `apps/dashboard/test/teardown.mjs` RM_RETRY (opened in round 3), `routes-sprints.test.mjs` 609 lines (`wc -l` in planning). Cross-references: steps 6d, 8, 14, 16 still point at the right steps. Propagation fixes made in this check:

- Affected files, `sprint-share.js`: added the blur repaint (it was only in step 13).
- Tests, unit: two valid different Engines lines give engines `{}` (it was only in step 4 and the route bullet).

Unresolved problems: none.
