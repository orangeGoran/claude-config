**Validation round:** 5

## Plan validation: 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the new Codex parts (D1b, D13, D14, the `{ claude, codex }` guard file, steps 3/3a/8/8b/8c/8d/14/15a/15b/15c/18/19/23 and the new tests), checked against today's main. The Claude part was approved in rounds 3–4; I re-checked only what the Codex parts touch.

### Blocking issues

- [Parallel plan / signature collision] The 4th parameter of `engineEnv()` is claimed by two written plans with different meanings — this plan step 8c / Contracts line 91: `engineEnv(engines, usage, now = Date.now(), limitPct = CODEX_NEAR_PCT)`; `.plans/20261212-211909-sprint-engines.md:46,115,117`: `engineEnv(engines, usage, now = Date.now(), sprint = null)` and `env = (sprint = null) => engineEnv(load(), codexNow(), Date.now(), sprint)`. Neither plan has a `Waits for` on the other, and the roadmap lists sprint-engines as written (`docs/roadmap.md:52`). — If both land, the merge can call `engineEnv(..., sprint)` where `limitPct` is expected, or the other way round. A sprint object as `limitPct` makes `w.pct < limitPct` always false (`engines.mjs:56`), so every Codex window counts as "near" and every `codex` step silently becomes `claude`. The same plan also makes `codexUsed()` (step 8) wrong: it reads only the global `engines.json`, so a sprint that picks Codex while the global setting is all Claude gets the `engineEnv()` fallback but no chip, event or notification. — Fix: choose a form that cannot collide, for example a 5th parameter after `sprint`, or one options object `engineEnv(engines, usage, now, { limitPct, sprint })`. Name `.plans/20261212-211909-sprint-engines.md` under Breaking changes, with a note for whichever plan merges second. Say in D13 that `codexUsed()` reads only the global `engines.json` until sprint engines ship (a known limit), or that it also reads the sprint picks once they exist.
- [Wiring / exact test] Step 8b logs `quota: codex usage not read` "with `redact()`". But step 8 limits the imports of `quota-guard.mjs` to `node:path`, `../../core/launch-gate.mjs` and `../../engines.mjs` (plan line 189), and step 10 does not add `redact` to `LAUNCH_NEEDS` (plan line 214). `redact` lives in `core/watch.mjs:197`. — If the implementer writes `ctx.redact`, the `LAUNCH_NEEDS` exact test that step 12a extends to `quota-guard.mjs` (`routes-launch.test.mjs:94-97`) fails. If they import it, they break the plan's own import list. — Fix: add `../../core/watch.mjs` (`redact`) to the import list in step 8, as `features/launch/routes.mjs:13` does.

### Non-blocking concerns

- [codexHold vs codexNear] The two mostly agree: same `limitPct` (via `loadQuotaPct()` in both `routes/engines.mjs` and `quota-guard.mjs`), same reset rule, same no-reset-time rule (`engines.mjs:56-57`). They differ in three places: (1) `codexNear()` checks every window name, including `<n>_minutes` from `codexWinName()` (`routes/usage.mjs:47`), but `codexHold()` checks only `seven_day`/`five_hour`. A third Codex window at 95 % would then move the steps to Claude with no chip and no event. (2) `codexHold()` skips `at > now + 60000`; `codexNear()` does not. (3) `codexNear()` goes in array order (`five_hour` first, `usageCodex()` primary then secondary), but `codexHold()` checks weekly first. With both windows high, the Timeline note says `five_hour` and the chip and event say `seven_day`. — Suggestion: give `codexNear()` the same window order and the same future-time skip, or derive the note from `codexHold()`; at least name the differences in D13.
- [Codex reading: honesty] The plan says (Context line 43) that a stale Codex reading counts "until its reset or the next Codex session". It does not say that the hold itself stops the next pipeline Codex session: `engineEnv()` sends every `codex` step to Claude, including Codex review, so no pipeline run writes a new Codex reading. After a Codex account switch, a weekly hold therefore lasts up to 7 days, unless the owner runs Codex by hand. — Suggestion: write this down in D13 and in the "Engine per pipeline step" docs (step 23), with the way out: one manual Codex session, or the reset.
- [pipelineRunInfo() cost] D14 says "a normal state build reads no log". That is true only while no `failed` run report is left in `auto-runs/`. A failed report stays until cleanup, so every state build (`routes/project-runs.mjs:199`) reads up to 256 KB of each failed run's log. — Suggestion: memo the result per log by `(mtimeMs, size)` (`statMemo()` already exists in `core/watch.mjs:218`), or fix the claim.
- [runLimit() wrong cause] Step 15a takes "the last `rate_limit_event` line with `status: 'rejected'`". In a run that was rejected once, resumed (⟳ Resume appends to the same log) and then failed for another reason, the run would wrongly say `stopped by the Claude weekly limit`. — Suggestion: use the last `rate_limit_event` of the tail only when its status is `rejected`, or only when no `result` line comes after it.
- [Step 8b order] The `!used` branch writes `{ ...file, codex: null }` "with no event". But the next bullets ("`nextC === savedC` → done. Else … the event") would send `quota-open` for the same state (`nextC` null ≠ `savedC`). — Suggestion: say that the `!used` branch returns after its write.
- [Review steps] The Goal says Codex also runs "the review steps". The mid-run fallback and the `Codex limit: <phase> moved to Claude` note cover only the launcher's implement and test Codex steps (`auto-pipeline.sh:1137-1138, 1246`). A Codex limit inside `/skill-4-verify` review gets no run note. — Suggestion: one sentence in D14 that review-step Codex limits are not named (verify goes on without Codex).
- [File size] `watcher-quota.test.mjs` gets about 17 server tests. — Suggestion: step 21 should check `grep -c ""` against the 800-line cap and split it (`watcher-quota-codex.test.mjs`) if needed, as step 12 does for `routes.mjs`.
- [Revert check strength] In the e2e Codex test, the launcher-env assertion `AUTO_PIPELINE_ENGINE_IMPLEMENT=claude` already passes on today's main, because `engineEnv()` falls back at a fixed 90 (`features/watcher/watcher-tickets.test.mjs:42-67` proves that). So it is not a revert check of this plan; the event, notifier and `codexHold` assertions are. No change needed, but do not list it as one.

### Verified (no finding)

- `usageCodex()` (`routes/usage.mjs:48-70`): newest 5 session files, `payload.rate_limits || rate_limits`, `limit_id` absent or `codex`, `pct` rounded, `resetsAt` in ms, `at` = file mtime, `usageWindows()` reset rule. The plan describes it correctly. The e2e fake file shape (one `token_count` line with `primary.window_minutes: 10080`, `resets_at` in seconds) matches, and `watcher-tickets.test.mjs:60-64` uses the same shape on the same harness.
- Fake launcher env log: `makeRepo(name, { script })` exists (`watcher-helpers.mjs:209,215`), with `RELATED_SCRIPT` and `ENGINE_SCRIPT` as precedents; the launcher gets `...ctx.enginesEnv()` (`features/launch/routes.mjs:70`).
- `CTX`: `usageNow`, `usageCodex`, `enginesEnv`, `launchNow`, `addEvents`, `notifyMac`, `redact` exist (`server.mjs:504,513`). `enginesNow: () => engines` is lazy, so the build order (`features` 526, `usage` 530, `engines` 531) is safe: no builder calls it at build time. `dashboard-route-modules.test.mjs:54-55` parses `enginesNow: () => engines` by name.
- `ENGINES_NEEDS` exact tests (`test/routes-engines.test.mjs:36-47`) pass with `launchNow` in the list and in the fake ctx. The `less` case still names only `usageCodex`. `nearPct` 90 assertions (`routes-engines.test.mjs:77`, `dashboard-router.test.mjs:85`) pass with the default.
- `USAGE_NEEDS` test reads the `const { … } = ctx;` line (`routes-usage.test.mjs:21`). Step 6 updates both, and the exact `usageState()` at :64 is in step 7. `usageClaudeSave` has one outside caller (`features/chat/chat-session.mjs:184`), which keeps the one-argument call.
- `KNOWN_USES` (`test/features.test.mjs:133-237`) counts only imports of *feature* folders. `quota-guard.mjs` → `core/`, `engines.mjs` and `project-plans.mjs` → `core/watch.mjs` need no entry. `watcher-quota.test.mjs` → `./watcher-helpers.mjs` is in its own folder.
- `core/watch.mjs` and `core/launch-gate.mjs` "no imports" tests (`watch.test.mjs:12-15`, `launch-gate.test.mjs:9-10`): the new functions are pure.
- `outcomeEvents()` exact tests (`watch.test.mjs:165-172`): they pass, because the plan copies `limit` only when set. `watch.json` `outcomes` gets a `limit` key; no test compares it exactly.
- `eventLine()` `run-outcome` (`conductor.mjs:126`): the ` — <limit>` suffix after `madeText()` gives the line of the D14 example. Existing cases have no `limit`, so they stay.
- The `notifyMac` caller check (`dashboard-scope-mute.test.mjs:193-200`) scans `features/*/*.mjs` that are not tests. `ctx.notifyMac(proj, …)` and the new signature `(proj, parts, query, opts)` pass. The `CTX` wrapper forwards `...args` (`server.mjs:504`).
- `runLimit()` Timeline regex matches the launcher line `- $(now) — $codex_done engine: codex → claude ($CODEX_REASON)` (`auto-pipeline.sh:1246`). The run log path `<autoRunsDir>/<slug>.log` matches `server.mjs:455`.
- File sizes (measured with `grep -c ""`): `features/launch/routes.mjs` 671, `watcher-helpers.mjs` 790 (step 21 keeps helpers out), `project-plans.mjs` 203, `core/watch.mjs` 236, `conductor.mjs` 593, `routes-launch.test.mjs` 415, `watch.test.mjs` 452, `server.mjs` 728 (one key). All stay under 800 after the steps.
- How to verify: every line is a `check-slot.mjs` row (allow `.claude/settings.json:38`, `RUN_EXTRA_ALLOW`) or `changelog-validate.mjs` (allow :49). No deny rule matches, and no bare test runner is used. Step 12 uses `grep -c ""` (allow :25).

### Edge cases the plan should address

- A sprint picks Codex while the global `engines.json` is all Claude (after sprint-engines lands) — `codexUsed()` says false, so a real Codex fallback has no chip or event.
- A weekly Codex hold after a Codex account switch with no manual Codex session — the hold blocks the only pipeline path that refreshes the reading (up to 7 days).
- A failed run whose log has an old `rejected` event from before a ⟳ Resume — wrong "stopped by the Claude weekly limit".
- Many failed runs left in `auto-runs/` — 256 KB read per failed run per state build.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the `engineEnv()` 4th parameter collides with `.plans/20261212-211909-sprint-engines.md`
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — the `redact` source of `quota-guard.mjs`
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no auth; validation and success covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Resolve the engineEnv() 4th-parameter collision with .plans/20261212-211909-sprint-engines.md (which makes the 4th parameter `sprint`): use a form that cannot collide (a 5th parameter after `sprint`, or one options object `{ limitPct, sprint }`), and update step 8c, Contracts and the test cases to match. List the sprint-engines plan under Breaking changes with a note for the plan that merges second. In D13, state that codexUsed() reads only the global engines.json until sprint engines ship (a known limit), or have it also read the sprint picks. (evidence: plan step 8c and Contracts line 91; .plans/20261212-211909-sprint-engines.md:46,115,117; apps/dashboard/engines.mjs:56)
2. In step 8, add `../../core/watch.mjs` (`redact`) to the import list of quota-guard.mjs, so the step 8b log line does not need ctx.redact (which is not in LAUNCH_NEEDS and would fail the exact LAUNCH_NEEDS test). (evidence: plan line 189 and line 204; apps/dashboard/core/watch.mjs:197; apps/dashboard/features/launch/routes-launch.test.mjs:94-97)

SHOULD FIX:
1. Make codexHold() and codexNear() agree, or name the differences in D13: the window set (codexNear checks `<n>_minutes` windows too), the future-`at` skip, and the order (weekly first vs array order, which can make the Timeline note and the chip name different windows). (evidence: apps/dashboard/engines.mjs:53-60; apps/dashboard/routes/usage.mjs:47,64-65)
2. In D13 and the step 23 docs, state that a Codex hold sends every codex step (also review) to Claude, so no pipeline run refreshes the Codex reading. After a Codex account switch, a weekly hold ends only at the reset or after one manual Codex session. (evidence: plan Context line 43; apps/dashboard/engines.mjs:70-78)
3. Fix the D14 claim "a normal state build reads no log": a failed report stays until cleanup, so each state build reads 256 KB per failed run. Memo the tail result by (mtimeMs, size), for example with statMemo(), or reword the claim. (evidence: apps/dashboard/routes/project-runs.mjs:199; apps/dashboard/core/watch.mjs:218)
4. In step 15a, count a rejected rate_limit_event only when it is the last rate_limit_event of the tail, or when no result line comes after it, so a resumed run that later fails for another reason is not named "stopped by the Claude limit". (evidence: plan step 15a)
5. In step 8b, say that the `!used` branch returns after its silent write; otherwise the general branch sends a quota-open event. (evidence: plan lines 205 and 209)
6. In D14, say that a Codex limit inside a verify review step gets no run note (only the launcher's implement and test fallbacks are named). (evidence: .claude/scripts/auto-pipeline.sh:1137-1138,1246)
7. In step 21, check watcher-quota.test.mjs against the 800-line cap with `grep -c ""`, and split out the Codex tests if it passes it.

ADD THESE EDGE CASES:
- A sprint picks Codex while the global engines.json is all Claude: codexUsed() is false, so the fallback has no chip or event.
- A weekly Codex hold after a Codex account switch with no manual Codex session lasts until the reset.
- A failed run whose log has an old rejected event from before a Resume.
- Many failed runs in auto-runs/: log tail reads per state build.

Do not change anything the validation did not flag.
```
