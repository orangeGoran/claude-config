# Validation round 1 — 20261213-231135-test-workers-coordinator

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK, 6 blocking)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK, 7 blocking)
- Regressions from the previous round: none (first round of the run)

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | `testWorkers` dropped by `resolveProject()`, so no offer matches | VALID | `routes/registry.mjs` `resolveProject()` returns a fixed field list | Step 9, Contracts, Affected files, Wiring, routes-registry test |
| F2 | Claude + Codex | `testWorkersRoutes(ctx, {…})` has no `= {}` default and no default book; `featureRoutes()` passes only ctx | VALID | `features/index.mjs` `featureRoutes()` calls `entry.routes(ctx)` | Step 8 signature `{ book = makeBook(), start = startWorkerPort } = {}`; test through `featureRoutes()` |
| F3 | Claude + Codex | lost path unreachable: the loop ends when no part waits | VALID | `check-slot.mjs` loop break `if (!parts.some((p) => p.state === 'wait') …)` | Step 5: the loop ends only when no part is `wait` or `remote`; test with only remote parts |
| F4 | Claude | a static import breaks copies of only `check-slot.mjs` | VALID | `features/test-line/watcher-branch-suite.test.mjs` writes only `check-slot.mjs` | Step 4: `import()` after `remoteOf()`; `remoteOf()` in `check-slot.mjs`; test |
| F5 | Claude | the worker's own done line confuses `wait` | VALID | `waitFor()` returns at `doneCode(text)`; the main block writes `doneLine()` | Step 2 `remoteOutput()` removes done lines; worker strips them; test with `wait` |
| F6 | Claude | failed files under the worker job folder are dropped by the branch suite | VALID (TAP shown; spec reporter not checked) | `normalizeFailed()` in `suite-mark.mjs` drops absolute paths outside the root | done body carries `root`; `remoteOutput()` replaces it with the local root |
| F7 | Codex | duplicate run: a lost offer answer or a local start during the offer | VALID | the offer is outside the line lock; `startHead()` can start the ticket meanwhile | reservation + `withdraw()` (state still `wait`, under the lock) + idempotent confirm; reservations with no confirm drop in 10 s; tests for both races |
| F8 | Codex | worker capacity counted against a stale free value | VALID | the worker polls again before its child takes a ticket | the coordinator counts the cores of each worker's reserved, waiting and running jobs; the worker sends only its budget; test |
| F9 | Codex | install field is `stack.installCmd`, not `stack.commands.install` | VALID | `branch-suite.mjs` `installIn()` reads `st.installCmd`; `.claude/bootstrap.json` has `installCmd` | Step 11 and test use `stack.installCmd` |
| F10 | Codex | `git branch -r --contains` accepts any remote | VALID | the worker fetches only origin | `--list 'origin/*'`; test with a second remote |
| F11 | Codex | an origin with a login can leak | VALID | origin text goes into HTTP bodies and git arguments | `normalizeOrigin()` gives null for a login; no offer; 400; worker refusal texts fixed; tests |
| F12 | Codex (should fix) | `PORT` already in CTX | VALID | `server.mjs` CTX holds `PORT` | `server.mjs` removed from Affected files and Steps |
| F13 | Codex (should fix) | mark the cut output | VALID | — | `cut` field and `output cut` line; docs |
| F14 | Claude (should fix) | each offer POST clears `/api/state` | VALID | the request handler's `changes` flag | one offer per run every 5 s after a 204; test |
| F15 | Claude (should fix) | inherited `DASH_WORKER_BIND` in test dashboards and chats | VALID | chats and test servers copy the environment | the setting moves to `workers.json` in the dashboard's HOME (no env var) |
| F16 | Claude (should fix) | beat late during clone; blocking git | VALID | — | beat starts at job arrival; async git; per-clone promise chain (also Codex edge case) |
| F17 | Claude (should fix) | dead long poll gets jobs | VALID | — | `drop()` on socket close; test |
| F18 | Claude (should fix) | test children inherit `CHECK_SLOT_HELD` / `CI` | VALID | `noLineReason()` | tests and worker remove both |
| F19 | Claude (should fix) | `.selftest.mjs` pattern skipped with no reason | VALID | render.mjs Commands rows and allow rules per self-test | deviation line added |
| F20 | Claude (should fix) | docs: registry section | VALID | `docs/plans-dashboard.md` "The registry" | step 13 |
| F21 | Claude (should fix) | no test through the real cross-site check | PARTIALLY VALID | `crossSiteReason()` allows a request with no Origin to 127.0.0.1 (read) | Harness constraints line; owner's first try |
| F22 | Codex (edge) | cancel or lease loss while the child runs; late results | VALID | — | 410 on beat/done → stop the group by PID; test |
| F23 | Codex (edge) | restart during a job | VALID | — | worker prunes worktrees and deletes left job folders at start; 404 after a dashboard restart → lost |
| F24 | Codex (edge) | a commit with an old wrapper | VALID | an old wrapper ignores `CHECK_SLOT_PART` | refused `old wrapper` when `check-slot-remote.mjs` is missing; local run |
| F25 | Codex (concern) | real two-computer check not automated | VALID (no change) | — | already the owner's first try |

Found by only one validator: Claude F1, F4, F5, F6, F14–F21; Codex F7–F13, F22–F25.

## Validation response

All 13 blocking findings are accepted and fixed in the plan. The plan now uses a reserve → withdraw → confirm protocol, counts worker capacity in the coordinator, keeps the setting in `workers.json`, loads the client only with a `remote.json`, and fixes the registry, install, remote and output details. No owner decision was needed: each fix is a technical choice inside decisions 1A, 2A and 3A.
