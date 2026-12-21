# Validation round 2 — 20261220-182321-telegram-launch-and-allow

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (citations, step cross-references and propagation checked: Q1 → steps 6, 7; Q2 → steps 3, 9; code field → step 5; launchBlock → step 6)

## Findings

| # | From | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B3 | ask card can go over 4096 characters; tgAsked saved first, so it is lost | VALID | `askShown()` measures plain and HTML with the link; over 4000 → card with no command and no buttons; description max 200; tests |
| F2 | Claude B2 | bidi, zero-width and control characters pass `redactFull()` | VALID | refuse `\p{Cc}` except `\n` `\t`, and `\p{Cf}`; tests with U+202E, zero-width space, `\r` |
| F3 | Codex B1 | `timeout` allowed but not shown; description can be cut | VALID | every allowed field is shown (`timeout <n> ms`, background line, description line), types checked; other keys refuse buttons |
| F4 | Codex B2, Claude SF | request-derived text not redacted | VALID | every request text through `redactFull()`; a failing description refuses buttons and is not shown; test that `sk-test-0000` never reaches the fake API |
| F5 | Codex B4, Claude SF | two cards / queued / starting plan can start twice | VALID | `launchBlock()` refuses a `starting` launch and a plan in `readQueue()`; parked or proposed too; two-cards test |
| F6 | Codex B5, Claude SF | slug scan awaits before the claim; no fence after git reads; one throw loses the card | VALID | scan before the claim, only with the lock, per-slug try / catch, lock + setup checked after the scan; test |
| F7 | Codex B6 | hook checked only by grep | PARTIALLY VALID | no harness drives `chatOnLine()` (grep of the tests: none); added a source-cut case in `test/dashboard-notifications.test.mjs`, the repo's pattern for `noteAsk`. The "tests outside the required folder" part is INVALID: `apps/dashboard/AGENTS.md` puts a feature's tests in its feature folder, and `npm test` runs them |
| F8 | Codex B7 | Q1, Q2 open while steps follow A | PARTIALLY VALID | the questions stay open on the owner's request; Context now says the plan cannot start before the answers (launch and watcher refuse a plan with owner questions) and a B or C answer rewrites the named steps first |
| F9 | Claude SF | push check base and path | VALID | push: `origin/<pipelineBase>:.plans/<slug>.md` with one fetch and a 15 s timeout, as the launcher; PO read keeps `planBase \|\| pipelineBase`, as `poCheck()` |
| F10 | Claude SF | slug regex misses `<slug>.md` and `<slug>.` | VALID | greedy kebab regex; the plan-file check drops a longer file name; tests |
| F11 | Claude SF | fake ctx lacks `autoRunsDir`; `keys()` / `dataOf()` read only row 1 | VALID | step 11 |
| F12 | Claude SF | routes-launch tests call the handler, not a post; add a direct case | VALID | step 2 and Tests |
| F13 | Codex NB | browser test uses port 4899 | VALID | two isolated test dashboards on free ports, own-folder check |
| F14 | Codex NB | Launch label can hide which plan | VALID | label not cut |
| F15 | Codex NB | phone look not verified | RAISED BEFORE (round 1, F16) | no change |

Only Claude found F2, F9–F12. Only Codex found F3, F7, F8, F13, F14.

## Validation response

All blocking findings were applied; F7 and F8 partly, with the reasons above. No owner decision was needed beyond Q1 and Q2, which stay open by request. Lane line: full, file count 17 → 18 (no lane change).

## Final edits check

- Diff of `-pre-round-2.md` against the plan: 27 lines in, 21 out. Each hunk does what its finding asked.
- Cross-references: Q1 → steps 6 and 7, Q2 → steps 3 and 9, `askShown()` → step 9, `code` → step 5, `launchBlock()` → step 6: all correct.
- Propagation: the new test file `test/dashboard-notifications.test.mjs` is in Affected files, Hard rules, Tests, Harness constraints and How to verify; `askShown()` is in the decision bullet, Affected files, Wiring, step 9 and Tests.
- Fix made in this check: the `launches` refusal reads only the `starting` state (step 6), so a finished run's entry does not refuse a new Launch (the run report check covers a run that exists).
- Unresolved: none.
