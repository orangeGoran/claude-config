**Validation round:** 2

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

The round-1 changes hold against the repo. `covers full` with `--report` and `--base` (mark → `changedEntries()`, no mark → `changeOf()`), the **Covers** bullet between **Suite result** and **Suite cut**, no Covers in the Fix round, and the `unitRepo()` fixture all fit the current code. Every quoted sentence, symbol and test assertion that I checked exists as stated. No blocking issue. Four small wording gaps remain.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / wording] The **Suite result** bullet ends "Any other case (…) → the ordinary path below." and its non-zero-`record` sentence also says "the ordinary path below". Read literally, a session with an unusable `--suite-result` jumps over the new **Covers** bullet (and the Suite cut, as today) — skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157 — The result is safe (the suite runs; Covers exited non-zero before that cut anyway on the same tree), but it does not match the new lead-in "First these cases, in this order:" from step 5 — In step 5, either say that this is intended (an unusable suite result goes straight to the ordinary path, with no Covers), or change "Any other case … → the ordinary path below" to "→ the next bullet". Do not change the "used result, non-zero record" sentence: Covers must stay off there.
- [Contract wording] Contracts (plan line 50) lists "a bad base" under exit 2 without a condition. Step 2 (plan line 107) uses `--base` only when there is no mark file. With a valid mark, `--base no-such-ref` exits 0 or 1 — Codex round 2 raised this too — Say "a bad base (only when there is no mark)" in Contracts. The test "a bad base … with no mark → exit 2" already matches that.
- [Coverage, by design] `changeOf()` and `changedEntries()` drop `.plans/` and `changelog.d/` (`ignored()`, suite-mark.mjs:94-97, :220, :342) before any pattern match. So a `pipeline.unitPaths` entry such as `^changelog\.d/` can never match — Codex round 2 raised this — `check full` already ignores the same paths before it reuses a green run (suite-mark.mjs:220), so `covers full` is no weaker than today's reuse. Add one sentence to the checklist and contracts.md rows in step 9: edits under `.plans/` and `changelog.d/` never count, also when a pattern names them. Adding a code path for them is not necessary.
- [Wording] Step 5's **Covers** text says "the Final run ends here". In the Scoped gate fallback (SKILL.md:153, "→ the full run of the **Final run** below, with the same `<gate>`"), the gate ends there, and the "Verification row" sentence is meant for the Final run. Breaking changes says the fallback gets the bullet. Consider "the full run ends here (no `start`, no "Test (full)")", so the text reads right in both places.
- [Wording] The decision "No default list" (plan line 36) says "the interview text says". The text goes into checklist.md `### Find these yourself (never ask; show in the summary)` (checklist.md:71), and that table is not asked in the interview. Step 12 also says "in the upgrade interview". Say "the summary of the Find-these-yourself table" (or "the checklist row"), so nobody adds an interview question.
- [Rollout precondition] The "Fast lane" line of `docs/roadmap.md` (plan step 11 edits it) is uncommitted in the main checkout: `git diff docs/roadmap.md` shows it as an added line. AGENTS.md allows `dash push` only for files below `.plans/`. The run's worktree comes from `origin/main`. If that line is not on `main` at launch, step 11 finds nothing to replace — The owner must commit the roadmap line before the launch. Or step 11 adds the line when it is missing.

### Edge cases the plan should address

- A resume or retry after a failed Fix round (`FAILED: verify`, `FAILED: commit`, ship or finish failed). The new session does not remember the Fix round, so **Covers** runs again. It can skip only when the change no longer touches a unit path, so the risk is low. Still, either derive "in the Fix round" from the report (a `final unit-suite run` failure line with no green record after it), or say in the decision that a retry is a new Final run.
- The no-mark compare trusts the merge base to be green ("the base branch has its own CI"). In ship, after a merge of `origin/<base>`, the merge base is the base tip. A red base tip plus a branch outside the unit paths skips the suite and the PR shows `skipped`. That is the design, but the developer note of the release entry should say it, so a project whose base CI is not required can leave `pipeline.unitPaths` empty.
- A version bump that changes a lockfile (npm `package-lock.json` has the version at the top) makes every run covered. This is safe and the checklist row already says it (round-1 F11). No change needed. It only explains why a project's first runs never skip.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (suite-mark.mjs `changedEntries` :219, `e2ePathsOf` :286, `coveredPaths` :306, `changeOf` :338, `parseArgs` :486/:490/:509, `main` covers branch :573-587, catch :594-601; SKILL.md :156 "First the two cases of a run with fresh sessions:", :157 Suite result, :158 Suite cut, :176 Fix round; ship :133 exception sentence, :138 Reuse paragraph, :294 Checks rule; finish :123; render.mjs :252-259, :629; run-report.mjs :524; test :2130, :2357-2358, :2481, :2497-2499, :2523, :4808-4810; selftest :29-42, :579-588)
- [x] Reference implementation mirrored, deviations justified (the merge-base fallback is a stated deviation with a reason)
- [x] Breaking changes for changed symbols listed (consumer search done: `Suite mark: covers` appears only in render.mjs, the test and this repo's own AGENTS.md, and that file changes with the upgrade; the test at :2497-2499 still passes because the new sentence keeps "and reruns flaky files alone (below)."; the test at :4808-4810 still passes with Covers between the two bullets; the test at :2358 still passes)
- [x] Wiring & registration matches the code (the `SUITE_MARK_RULE` allow rule matches `covers full`; one new `usageRows` row; the self-test import list at :19 gets `unitPathsOf`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent plan has no open decisions; the roadmap has none at the repo level)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — N/A: no endpoint
- [x] Restart after dashboard changes respected (nothing under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (acme-api values, made-up fixtures)
- [x] Global rules affect every project respected (templates only, applied through the upgrade)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json allow; no deny rule matches)

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 5, settle the Suite result bullet's "Any other case … → the ordinary path below": either say that an unusable suite result goes to the ordinary path with no Covers (intended), or change that one phrase to "→ the next bullet". Keep Covers off for a used suite result. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157)
2. In Contracts, write "a bad base (only when there is no mark)" under exit 2: with a valid mark, --base is not read. (evidence: plan lines 50 and 107)
3. In the step 9 rows of checklist.md and contracts.md, add: edits under .plans/ and changelog.d/ never count, also when a pattern names them (the same as check full). (evidence: suite-mark.mjs:94-97, :220, :342)
4. In the step 5 Covers text, change "the Final run ends here" to wording that also reads right in the Scoped gate fallback, for example "the full run ends here (no start, no "Test (full)")". (evidence: SKILL.md:153)
5. In the decision "No default list" and in step 12, say the guidance is the checklist "Find these yourself" row (shown in the summary), not an interview question. (evidence: skills/bootstrap-project/references/checklist.md:71)
6. Add a precondition: the "Fast lane" line of docs/roadmap.md must be on main before the launch (it is uncommitted now, and dash push takes only .plans/ files). Or let step 11 add the line when it is missing. (evidence: git diff docs/roadmap.md; AGENTS.md Git rules)

ADD THESE EDGE CASES:
- A resume or retry after a failed Fix round: the new session does not know it was in the Fix round. Either derive this from the report's Timeline, or state that a retry is a new Final run.
- The no-mark compare trusts a green base tip: the release note's developer note says that a project whose base CI is not required should leave pipeline.unitPaths empty.

Do not change anything the validation did not flag.
```
