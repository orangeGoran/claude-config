Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Fast run

The launcher passes `--fast` only when the plan's lane line is `fast`. The run is one session: no cut, no handoff file.
When the report has a `lane: fast → full` Timeline line (a fall back happened), go to **Resume** first and apply its fall-back part. Never leave this file before that part ran.

1. **Implement** — item 1 of `phase-implement-test.md` (read that file), with its open-question rule (`needs-decision.md`). Status `IMPLEMENTED`.
@@IF MOD_DECISION_SHEET@@
   Write the Timeline line `fast: implement done` only when the run goes on: after `needs-decision.md` item 1 (the policy), no question is left for `NEEDS DECISION`. A run that stops at `NEEDS DECISION` writes no `fast: implement done` line.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   Write the Timeline line `fast: implement done` only when the run goes on: no question is left for `NEEDS DECISION`. A run that stops at `NEEDS DECISION` writes no `fast: implement done` line.
@@END@@
2. **Guard** — run `node .claude/scripts/lane-check.mjs diff --base origin/<base>`. Write the Timeline line `fast guard (implement): exit <code> — <stdout, or the first stderr line>`. Exit 0 → item 3. Exit 1 or 2 → **Fall back**.
3. **Checks** — the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `fast test gate`, and the check-only lint (or "Lint") for each changed file. A failure → fix it (the failure budget of the core). Copy the results under `## Tests`.
@@IF HAS_BROWSER_TEST@@
   When the plan's **Browser test** section is not `None — <reason>`, do the short browser check: `/skill-3-test` Step 2.5 items 1–6, with these changes. The routes are the screens that the changed files render. No siblings. The new code only: one After shot per changed view, no "before" side. Test at 1440 px and at 390 px (with touch). `compare.mjs` warns `no "old" shot` for each view: that warning is expected in a fast run, and it is not a finding. Copy its lines under `## Browser test`, with the replay line and its `items:` line, with the `incomplete: <k> items not tested` line and its items. Each not-tested item is also one line under `## Open items` of the report (`browser test incomplete: <item>`), and each retest that round 2 could not do is one line `browser test not retested: <finding> (<reason>)`, so Ship shows them also when the decision-sheet module is off. When this item runs again (a resume), first remove the earlier replay line and its `items:` line, the earlier `browser test incomplete:` and `browser test not retested:` lines and the earlier `incomplete: <k> items not tested` line under `## Browser test`, then write the lines of this run (none when this run tested every item); do not add them twice. These lines are not questions: they never go to `needs-decision.md` (item 4) and never stop the run at `NEEDS DECISION`. The `BLOCKED — browser test (<reason>)` rule of `phase-implement-test.md` item 2 applies.
@@END@@
@@IF MOD_STEP_GATE@@
   Run `bash .claude/scripts/workflow-complete-step.sh <plan-basename> test` (the mark that `/skill-3-test` writes in a full run; the Document item needs it).
@@END@@
   Status `TESTED`. Write the Timeline line `fast: checks done`.
4. **Review** — `Skill(skill: "code-review", args: "medium --fix")`, one round. Under `## Code review`, write one line per finding in the form that `qualityFields()` of the dashboard Insights reads: `F<n>. <file:line> — <gist> — fixed | deferred (<reason>) | deferred (pre-existing) | other repo (<repo>)`. An `other repo` finding becomes a `D<n>` line (`defects.md`) with `ticket: none (fast run)`.
   When the review changed a file: the Scoped gate with `<gate>` = `regression gate`, and the check-only lint for those files.
   Then, always (also when the review changed nothing, so the fixes of item 3 are covered), run the guard again, with the Timeline prefix `fast guard (review)`. Exit 1 or 2 → **Fall back**.
   Then run the plan's "@@PLAN_VERIFY@@" commands, with the "Test (full)" and "Test (end to end)" rules of `phase-verify.md` item 3.
   Write `## Verification` with the round line `- Round 1: code review medium, <n> fixed, <n> deferred` and the rows Scoped gates, Lint, How to verify and Guard. A row still Fail → `FAILED: verify`.
@@IF MOD_DECISION_SHEET@@
   Open items that need the owner → `needs-decision.md`. The run goes on when no question is left for `NEEDS DECISION` (also when the policy or pr mode lets a Needs you item go to the sheet).
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   Open items that need the owner → `needs-decision.md`. The run goes on when no question is left for `NEEDS DECISION`.
@@END@@
@@IF MOD_STEP_GATE@@
   Run `bash .claude/scripts/workflow-complete-step.sh <plan-basename> verify` (the mark of `/skill-4-verify` in a full run).
@@END@@
   Status `VERIFIED`. Write the Timeline line `fast: review done` once, only when the run goes on: a stop at `NEEDS DECISION` writes no such line.
5. **The end of the mode** —
   - verify mode: the section **If `--stop-after=verify`** of `phase-verify.md`.
   - commit mode: `phase-document-commit.md` item 4, item 6 and **commit mode**.
@@IF MOD_DECISION_SHEET@@
@@IF MOD_CODEX@@
   - pr mode: `phase-document-commit.md` item 4, item 5 with `--no-codex` in place of `--fix` and `--codex-report`, item 6, then `phase-ship-finish.md` item 7 (Ship) and item 8. Do not run item 7.5 (no ticket). Also not cut (d) and not item 7.6 (no finish step).
   - A commit-mode run resumed in "to PR" mode that reaches item 5.6 also passes `--no-codex` there.
@@END@@
@@IFNOT MOD_CODEX@@
   - pr mode: `phase-document-commit.md` item 4, item 5, item 6, then `phase-ship-finish.md` item 7 (Ship) and item 8. Do not run item 7.5 (no ticket). Also not cut (d) and not item 7.6 (no finish step).
@@END@@
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   - pr mode: `phase-document-commit.md` item 4 and item 6, then `phase-ship-finish.md` item 7 (Ship) and item 8. Do not run item 7.5 (no ticket).
@@END@@
   - The PR body's `## Findings` lists each `deferred (pre-existing)` finding as `- F<n> open: <gist>. Why: pre-existing, fast run (no ticket)`, and each `D<n>` line as an `open` line.
   - **Last guard.** The guard runs again, always (also on a resume, so a plain resume after a stop runs it again), with the Timeline prefix `fast guard (final)`. In verify mode: before the "Take over" text. In commit and pr modes: right before the commit of item 6 (after the Document edits and the sheet's fixes). In pr mode also once more in `/skill-5-ship` Step 6, before the push.
   - Exit 1 or 2 of the last guard → status `BLOCKED: fast guard (final): <reason>` (`lane check error: <first stderr line>` for exit 2). No commit and no push. Under `## Diagnosis`, write the reason and the owner's next step: "This change broke the fast-lane rule <rule>. Launch the plan again without `--fast` (after `--cleanup <slug>`), or ask in the plan chat." End the session.
   - A stop at the last guard does not fall back: the Document edits or the commit exist, and Test cannot run before them.

**Fall back** (a guard of item 2 or item 4 exits 1 or 2):

1. Write the Timeline line `lane: fast → full (<reason>)`. The reason is the guard output without `full (` and `)`, or `lane check error: <first stderr line>`.
2. Replace the report line `- **Lane**: fast` with `- **Lane**: full (guard: <reason>)`.
3. Set each `D<n>` line with `ticket: none (fast run)` to `ticket: open` (the full run opens its tickets).
4. Set status `IMPLEMENTED`. Read `phase-implement-test.md` and go on at item 2 (Test), then do the other phases as a full run in this session. The launcher passed no `--fresh-sessions`, so no cut happens.
5. The findings of item 4 stay in the report. The full Verify reviews again: copy its findings with the next free numbers (`F<k+1>`, …), so no `F<n>` line is written twice (Insights maps findings by number).
6. After the fall back, the `fast: … done` lines and the statuses before the `lane: fast → full` line do not count as Test or Verify.

**Resume:**

- A resume after `NEEDS DECISION` reads `needs-decision.md` first.
- A report with a `lane: fast → full` Timeline line: first do **Fall back** items 2 and 3 again when they are not done (the report line is still `- **Lane**: fast`, or a `D<n>` line still has `ticket: none (fast run)`); a session can stop between the Timeline line and these edits. Then only the Timeline lines after it tell which full phase is done (none → item 2 of `phase-implement-test.md`). Then use the other rows of **Where you are** in the core.
- Else (`--fast`): start at the first of items 1, 3 and 4 that has no `fast: <item> done` line (`implement`, `checks`, `review`). A `fast: checks done` or `fast: review done` line counts only when it comes after the newest `fast: implement done` line (a stop at `NEEDS DECISION` after Implement can leave a `fast: checks done` line of the code before the answer). Item 1 done and `checks` not done → run item 2 (the guard) first, then item 3. When item 4 runs again (a stop at `NEEDS DECISION` after the review writes no `fast: review done` line), keep the `F<n>` lines of the earlier review and copy the new findings with the next free numbers, as **Fall back** item 5 says. All three lines there → item 5, and use the core rows of **Where you are** for the commit and the `PR:` line.
@@IF MOD_DECISION_SHEET@@
- A `PR: <url>` line in a fast run means item 8 only: never items 7.5 or 7.6. The core Step 0 and item 8 of `phase-ship-finish.md` name this exception.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- A `PR: <url>` line in a fast run means item 8 only: never item 7.5. Item 8 of `phase-ship-finish.md` names this exception.
@@END@@
