**Validation round:** 1

## Plan validation: 20261220-151928-sprint-edit-conductor-import.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is correct and small. Its decision to pass the write in from the caller, and not add a KNOWN_USES pair, matches the evidence in the code. The new 409 test fails without the fix. Two sentences in the plan describe the evidence a little wrong. Neither is blocking.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] Context says commit 9f4be26b "cut the new handler of POST /api/sprint/text into the new file". The diff of `apps/dashboard/features/sprints/routes.mjs` in 9f4be26b shows that the handler was written new in `sprint-edit.mjs`. Only the `sprintOpen` handler was removed from routes.mjs, and routes.mjs got one new `sprintSave` line (now line 719). The conclusion does not change: routes.mjs already imported `writeIfUnchanged` before the commit (line 30 is unchanged context in the diff). — `git show 9f4be26b -- apps/dashboard/features/sprints/routes.mjs` — Suggestion: write "added the handler in the new file … with its own import".
- [Tests] Tests says `routes-sprints.test.mjs` and `conductor-sprints-b.test.mjs` "prove that routes.mjs passes the real writeIfUnchanged". `routes-sprints.test.mjs:133` only lists the route name. Only `conductor-sprints-b.test.mjs:106` and `:110` (two good saves that check the file text at `:107`) prove the wiring of step 2. — Suggestion: say that only conductor-sprints-b proves the wiring, and routes-sprints proves that the route still exists.
- [Tests] Step 3's fake `write` compares `size` and `mtimeMs` only. The real `writeIfUnchanged` also compares `ino` when the stamp has it, and writes through rename and link (`apps/dashboard/features/conductor/conductor.mjs:754-772`). This is acceptable for a fake that sprint-edit.mjs only calls, because the race cases stay covered by the conductor's own tests and by conductor-sprints-b. After the change, the `rename` and `link` entries of the `io` object in `world()` (`sprint-edit.test.mjs:22-23`) are not used. — Suggestion: delete them, or keep them and add a comment that says why.

### Evidence checked (all hold)

- `sprint-edit.mjs:3` imports `writeIfUnchanged` from `../conductor/conductor.mjs`. Line 32 is `sprintEdit(ctx, { load, projectErrors })`, and line 50 is the call that the plan quotes, exactly as the plan quotes it.
- `routes.mjs:30` imports `noteRecover, writeIfUnchanged`. `writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, …)` is called 5 times (lines 384, 432, 472, 515, 567). Line 717 is `sprintBranch(ctx, { load: loadSprints })`, and line 719 is the `sprintSave` line.
- `sprint-branch.mjs:54` is `sprintBranch(ctx, { load })`. The plan mirrors this pattern correctly.
- `features.test.mjs:172` has the pair `'features/sprints/routes.mjs': ['conductor']`. The scan test (lines 232-256) fails on a pair that the list does not have (line 246) and on a stale pair (line 254). After step 1, sprint-edit.mjs has no import from another feature, so the test can pass with no change to the list.
- Step 3's warning is correct: the scan also checks test files in `features/sprints/`, so a sprint-edit.test.mjs that imports the conductor would be a new pair (compare the pairs for conductor-sprints-a and conductor-sprints-b at lines 174-175).
- `apps/dashboard/AGENTS.md`, feature-folder rule: "the list only gets shorter" and "a use that is still needed". These support the decision.
- Consumers of `sprintEdit(`: only `routes.mjs:719` and `sprint-edit.test.mjs:33`. This matches the Breaking changes section.
- The new 409 test can fail. If sprint-edit.mjs keeps its direct `writeIfUnchanged` call, the injected `write` that always gives false is not used. The real write succeeds on a fresh stamp, the save gives 200, and the assertion that expects 409 fails.
- `changelog.d/20261217-stale-tests-and-client-name.yaml` exists and has `kind: fixed`, `audience: internal`, `scope: tests`. This matches step 5.
- `docs/roadmap.md` and `docs/plans-dashboard.md` say nothing about KNOWN_USES or this import, so no owner decision is taken.

### Edge cases the plan should address

- The no-change save (`text === s.text`, `sprint-edit.mjs:49`) must not call `write`. The plan already covers this with the counter check in step 4.
- Without a `write` dependency, `sprintEdit()` throws a TypeError at save time. The only caller passes it, so the plan does not need a guard. The step 4 test and conductor-sprints-b:106 find a missing wiring.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one wording slip about the "cut"; see the first non-blocking concern)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the endpoint is unchanged; conductor-sprints-b covers 200, 400, 404 and 409; the dashboard has no auth)
- [x] Restart after dashboard changes respected (listed under Open items for after the merge)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json:38` and `:53`; the test files run through check-slot, so the test-line hook allows them)

```
Update the plan at .plans/20261220-151928-sprint-edit-conductor-import.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, replace "cut the new handler of POST /api/sprint/text into the new file" with "added the new handler of POST /api/sprint/text in the new file". The 9f4be26b diff of routes.mjs adds only the sprintSave line, and routes.mjs:30 already imported writeIfUnchanged before that commit. (evidence: git show 9f4be26b -- apps/dashboard/features/sprints/routes.mjs)
2. In Tests, say that conductor-sprints-b.test.mjs (the good saves at lines 106 and 110, and the file check at line 107) proves that routes.mjs passes the real writeIfUnchanged. routes-sprints.test.mjs proves only that the route is listed. (evidence: apps/dashboard/features/sprints/routes-sprints.test.mjs:133)
3. In step 3, after the change, delete the rename and link entries of the io object in world(), or keep them with a comment that says why. Only the real writeIfUnchanged used them. (evidence: apps/dashboard/features/sprints/sprint-edit.test.mjs:22-23)

ADD THESE EDGE CASES:
- None beyond what the plan has (the no-change save that does not call write is already in step 4).

Do not change anything the validation did not flag.
```
