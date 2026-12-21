Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Phases

**After a Codex test step** (the Timeline line that ends in `test engine: codex`, not `test engine: codex → claude (…)`, and no `codex test re-run:` line yet): for each Timeline line `codex hook checks: lint errors in <n> files (<lint file>)` with no later `codex lint fixed` line (the implement step and the test step each have their own lint file), fix the files of its lint file first; then write `codex lint fixed`; then run the Scoped gate of `unit-suite.md` with the gate `codex test re-run`. A failure counts toward the failure budget of the core; still failing → `FAILED: test`.

3. **Verify** — invoke `/skill-4-verify <plan-file> --unattended --base origin/<base>`, plus each engine option that the run got (`--code-review-engine=codex` or `--code-review-engine=claude-lean`, `--test-review-engine=codex`). It runs the `/code-review` loop (max 2 rounds) and the rule audit (hard rules, contracts, doc comments, tests, secrets, security, plan scope).
@@IF CODEX_IN_VERIFY@@
   - Each round of the loop is one Claude review, then one Codex review of the code that Claude's fixes left (max 2 rounds: Claude, Codex, Claude, Codex). It fixes the valid findings of both. Codex OFF (missing, not logged in, quota) never fails the phase: write one Timeline line with the reason. With `--code-review-engine=codex`, each round is one Codex review only; a round with Codex OFF runs the Claude review in its place.
@@END@@
@@IF MOD_TEST_REVIEW@@
   - It also runs `/test-review --fix`. Copy its `## Summary for the PR` under `## Test review`.
@@IF MOD_CODEX@@
     With `--test-review-engine=codex`, `/skill-4-verify` runs it on Codex, or on Claude after a fallback; copy the `test-review engine:` line of its Tests row under `## Test review` too.
@@END@@
   - A `POSSIBLE PRODUCTION BUG` from the test review does not stop the run. A revert check that did not put a file back byte for byte (its `git hash-object` before and after differ) does: set `FAILED: test-review`, name the file under `## Diagnosis`, and end the session.
@@END@@
   - If its review loop (with the lint run after it) or its test review changed a file, run the regression gate: the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `regression gate`. The skill runs only the scoped tests of its fixes. A failure counts toward the failure budget. A fix round of this phase changes the tree: run the gate again after that round.
   - Run every command in the plan's "@@PLAN_VERIFY@@" yourself, as bare commands, except "Test (full)": it runs as a batch (the **Batched suite** of `## Unit-suite runs` in `unit-suite.md`); write the Timeline line `Test (full): batched — <base>` (in a stacked run, `<base>` is the final base, as that item says). A "Test (end to end)" command runs only when `node .claude/scripts/suite-mark.mjs check e2e --report <report>` does not exit 0 (when `check e2e` exits 1, the `covers e2e` rule at the end of this item decides before it runs); exit 0 → Timeline `Test (end to end): skipped — <its output>`. When it runs, it is wrapped in suite marks (no `check full` and no `record full` for the end-to-end suite). Right before it, run:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>`
@@END@@
     Right after it passed (0 failed, not only through a retry), run `node .claude/scripts/suite-mark.mjs record e2e --report <report>`; a failed run records nothing. Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. When `check e2e` exits 1, run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>` and write the Timeline line `Test (end to end): covers e2e exit <code> — <its output>`. Exit 0 → do not run "Test (end to end)" (the line ends with `— skipped`). Exit 1 or 2 → run it, wrapped in `start` and `record` (suite `e2e`).
   - With `--code-review-engine=claude-lean`, the Claude part of each round is the read-only `lean-reviewer` agent. Copy each of its `Round <n>, Claude (lean reviewer): …` lines word for word under `## Code review`.
   - Copy its review order, table, rounds, numbered findings (`F1`, `F2`, …, with file:line and state) and open items (each question exactly as written) under `## Verification` and `## Code review`, plus its **Security: needs validation** block when there is one.
   - Copy each verify finding marked `other repo (<repo>)` as a `D<n>` line under `## Defects in other repos` (see `defects.md`, `## Defects in other repos`). It is not an open item and not a "deferred" item.
@@IF MOD_DECISION_SHEET@@
   - Any row still Fail after its fixes → `FAILED: verify`. Open items that need the owner → **Needs decision** (`needs-decision.md`; it applies the policy first, item 1). The `browser test incomplete:` and `browser test not retested:` lines of the Test phase are not such items: they never go to `needs-decision.md`. Otherwise status `VERIFIED`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   - Any row still Fail after its fixes → `FAILED: verify`. Open items that need the owner → **Needs decision** (`needs-decision.md`). The `browser test incomplete:` and `browser test not retested:` lines of the Test phase are not such items: they never go to `needs-decision.md`. Otherwise status `VERIFIED`.
@@END@@

A failure of this phase gets the **Failure budget** of the core (`SKILL.md`).

**Cuts after this phase** (the core, **Fresh sessions**, says what a cut is; the handoff file is **The handoff file** there):

- (b) In `--stop-after=commit` or `pr`, after the Verify phase (status `VERIFIED`): rewrite the handoff file, write the Timeline line `handoff: written; Document starts in a new session`, and end the session.
- (c) In `--stop-after=verify`, after the Verify phase: rewrite the handoff file before the "Take over" text (no cut), so a later resume in "to PR" mode reads the Verify findings.

After the Verify phase with no cut, in `--stop-after=commit` or `pr`: read `phase-document-commit.md` and start the Document phase in the same turn.

## If `--stop-after=verify`

First, apply the **Batched suite** of `## Unit-suite runs` (`unit-suite.md`). When item 3 wrote the Timeline line `Test (full): batched — <base>` already, that line is the batched line of this run: write no second one.

Before the "Take over" text: set each `D<n>` with `ticket: open` to `ticket: would open in <repo>` (`self` for `unclear`), or `ticket: none (no list)`, and add the Timeline line `Would open a ticket in <repo>: <one line>` for each one with a target.

Set status `VERIFIED — AWAITING REVIEW`, then append and end the session:

```markdown
## Take over

The work is in the worktree on `auto/<slug>`, not committed. Nothing is pushed.

    cd <worktree-path>
    git status
    git diff

To ship: resume this run in "to PR" mode. It makes the one commit, then opens the PR.
```
