Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## If `--stop-after=commit` or `pr` — document

@@IFNOT MOD_STEP_GATE@@
4. **Document** — `git mv .plans/<plan-file> .plans/done/<plan-file>`. Do not commit yet. Status `DOCUMENTED`.
@@END@@
@@IF MOD_STEP_GATE@@
4. **Document** — run `bash .claude/scripts/workflow-complete-step.sh <slug> document`. After the fourth step mark, the script moves the plan to `.plans/done/` itself. Do not run `git mv`, and do not commit yet. If the plan is still in `.plans/`, a step mark is missing: run the missing marks (`implement`, `test`, `verify`) only when that phase passed, else `FAILED: document`. Status `DOCUMENTED`.
@@END@@
   - Record the new conventions now: read `.claude/skills/skill-5-ship/SKILL.md` and do its **Docs** step (Step 1.5) without its commit item, so the doc edits are part of the one commit. Write the files you changed, or "nothing to record", in the Timeline.
@@IF MOD_CHANGELOG@@
   - When the work adds no file under `changelog.d/`, read `.claude/skills/changelog-entry/SKILL.md` and follow it now, so the entry is part of the one commit. If it decides that no entry is necessary, write that and its reason in the Timeline.
@@END@@
@@IF MOD_DECISION_SHEET@@
5. **Decision sheet** — `--stop-after=pr` only.
   The sub-items are 5.1 to 5.7; "item 6" and "item 7" alone are the Commit and Ship items.
   The **sheet check**: the `--out` file exists and holds both markers and the `## Needs you` and `## Decided by policy` headings, and the `## Timeline` section has a `decision sheet: written` line after the newest `decision sheet: start` line (write both lines only with `run-report.mjs`, never with the Edit tool, so both are inside `## Timeline` in time order). So that an old file cannot pass it, write the Timeline line `decision sheet: start` with `node .claude/scripts/run-report.mjs timeline` each time before you follow the sheet (items 5.3 and 5.6); never write the `--out` file empty. The sheet writes `decision sheet: written — <file>` when it renames the new sheet into place. The sheet reads the owner's old ticks from the PR body, and before a PR exists, the file has no tick of the owner. On every path that can write `decision sheet: done`, run the sheet check first. A failed check writes `decision sheet: failed (<reason>; tree: <mark>)`, sets status `BLOCKED: decision sheet (<reason>)`, puts the reason under `## Diagnosis`, and ends the session: the sheet carries the Needs you items to the PR. A resume finds no `decision sheet: done` entry and builds the sheet again.
   1. **Tree mark.** Unattended, one call does items 5.1 and 5.2: `node .claude/scripts/ship.mjs case --report <report> --base <base>`. It writes the tree file, prints `mark:` (the mark), `case:` (`ship`, `after-commit`, `commit`, `after-gate` or `before-commit`: the Ship item, item 5.6, the Commit item, item 5.7 or item 5.3), the status lines and the `left out:` paths. Exit 2 → do items 5.1 and 5.2 by hand, as below, and add the Timeline line `ship.mjs: failed (<first line of its error>)`. The tree mark follows the contents of every changed file. Run `git status --porcelain --untracked-files=all` (without it, a new folder shows as one `?? <folder>/` line, and `git hash-object` cannot hash a folder), then `git hash-object -- <path> <path> …` for each listed path that exists (a deleted path has no hash; for a rename line `R  <old> -> <new>`, use `<new>`). Write the status lines and the hashes with the Write tool to `<report dir>/<slug>-tree.txt`, then run `git hash-object <report dir>/<slug>-tree.txt`: its output is the mark. An edit inside a tracked or an untracked file changes the mark. Each `decision sheet: done` entry ends with `tree: <mark>`, the mark of the tree when you write the entry.
   2. **Which case.** Decide from facts that survive a resume (the preflight sets the Status to `RUNNING`, so a Status such as `DOCUMENTED`, `COMMITTED — READY TO PUSH` or `FAILED: decision sheet` does not tell). In this order:
      - `git log --format=%s origin/<base>..HEAD` lists the plan's commit, and a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` → done; go to the Ship item (item 7, `phase-ship-finish.md`) (the sheet ran before the commit, or after it in an earlier resume).
      - Else `git log --format=%s origin/<base>..HEAD` lists the plan's commit → item 5.6 (After the commit).
      - Else a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` and its `tree:` mark equals the mark now → done; go to the Commit item.
      - Else a Timeline entry starts (after the prefix) with `decision sheet: gate failed` and no `decision sheet: done` entry follows it → item 5.7 (After a failed gate).
      - Else → item 5.3 (Before the commit; this also covers a tree that changed after an earlier `done` entry).
   3. **Before the commit.** Take the tree mark (item 5.1) and keep the list of `git status --porcelain`. Read `.claude/skills/decision-sheet/SKILL.md` and follow it with `--base origin/<base> --plan .plans/done/<plan-file> --report <report> --out <report dir>/<slug>-decision-sheet.md`.
@@IF MOD_CODEX@@
      Add `--fix`, so its fixes are part of the one commit.
@@END@@
@@IF CODEX_IN_VERIFY@@
      When the Verify phase ran Codex (row 1 says `Codex ON`), add `--codex-report <path>` with the Codex report that row 1 names (`.plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md`, which holds the last round), so Codex does not review the same code twice.
@@END@@
      Then take the tree mark again (one `ship.mjs case` call).
   4. **No change** (the sheet names no file that its fixes touched, and the tree mark and the list are the same as before the sheet: its Codex part was OFF, found nothing to fix, or the sheet failed before it changed a file) → run the sheet check (above), then write `decision sheet: done (<status>, <n> questions (the Needs you items), <path>; tree: <mark>)`. Any change (a file the sheet names, or a changed mark or list, also from a sheet that failed after it changed a file) → item 5.5 (Test gate).
   5. **Test gate.** Run "Test (one file)" and the check-only lint (or "Lint") for each file that changed (start the test row in the background, Bash `run_in_background: true`, `timeout: 7200000`, and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first), then the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `test gate`.

      A failure → fix it, at most the failure budget (the core). Still failing → write `decision sheet: gate failed (<files>)`, set status `FAILED: decision sheet`, put the files and the output under `## Diagnosis`; do not commit, and end the session. Passed → take the tree mark again (one `ship.mjs case` call) (the gate's fixes change it), run the sheet check, then write `decision sheet: done (<status>, <n> questions (the Needs you items), <n> fixed, <path>; tree: <mark>)`.
   6. **After the commit** (a run resumed from "commit" mode into "to PR" mode). Follow the sheet as in item 5.3, without `--fix` (its VALID Codex findings stay open items for the reviewer, so the one commit stays one commit), run the sheet check, then write `decision sheet: done (after the commit, no fixes; tree: <mark>)`.
   7. **After a failed gate.** Do not run the sheet again (its sheet file and its fixes are there). Run item 5.5 (Test gate) again on the files that `decision sheet: gate failed` names.
@@END@@
6. **Commit** — one commit for the whole plan:
   In `--stop-after=commit` mode only, before sub-item 1, apply the **Batched suite** of `## Unit-suite runs` (`unit-suite.md`).
@@IF MOD_DECISION_SHEET@@
   In `--stop-after=pr` mode, before the commit, do item 5.2 (Which case); it goes on to the commit only when a `decision sheet: done` entry has the tree mark of now.
   1. `git status --porcelain`. Every path must belong to this plan: the files it changed, its tests, the plan's move to `.plans/done/`, the doc edits of the Document phase, the decision sheet's fixes, and a changelog entry (with its version raise) if one was written. A path that does not belong (for example a tool's output file) → `FAILED: commit`, with the list under `## Diagnosis`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   1. `git status --porcelain`. Every path must belong to this plan: the files it changed, its tests, the plan's move to `.plans/done/`, the doc edits of the Document phase, and a changelog entry (with its version raise) if one was written. A path that does not belong (for example a tool's output file) → `FAILED: commit`, with the list under `## Diagnosis`.
@@END@@
   2. `git add -- <path> <path> …`, naming every path (a deleted or moved path too). Never `git add -A` or `git add .`.
   3. `git commit -m "<type>(<scope>): <what the plan does, in plain words>"`. Conventional Commits, no AI attribution. One commit: never split the work into several.

   Unattended, sub-items 1 to 3 are one call. When this session has no `ship.mjs case` output of the tree as it is now, run `node .claude/scripts/ship.mjs case --report <report> --base <base>` first (its `case:` line does not matter here). Check its status lines (sub-item 1), then run `node .claude/scripts/ship.mjs commit --report <report> --plan <plan-file> --mark <mark> --message '<type>(<scope>): <what the plan does, in plain words>'`. It stages every listed path except the `left out:` ones and writes the Timeline line `commit: …`. Exit 1 `tree changed` → run `ship.mjs case` again and check the list again; `tree changed` a second time in a row → sub-items 1 to 3 by hand. Exit 1 with another reason → sub-items 1 to 3 by hand. Exit 2 → run `ship.mjs case` again first: a `plan commit:` line that is not `none` means the commit exists, so write the Timeline line `commit: <sha> <subject>` by hand and do not commit again; else sub-items 1 to 3 by hand, with the paths that are staged now checked like the others. In both cases add the Timeline line `ship.mjs: failed (<reason>)`.

After the commit in `--stop-after=pr`: read `phase-ship-finish.md` and continue with its `## pr mode`. A finding whose cause is in another repo → read `defects.md`.

**commit mode:**

1. **PR body** — write `<report dir>/<slug>-pr-body.md` with the Write tool, in the order of `skill-5-ship` Step 5. No AI attribution.
   - Stacked on: only when the report has a `- **Stacked on**:` line and its `- **Base**:` value starts with `auto/` (a stacked run; after the parent merges, the watcher writes the final base into the Base line and the paragraph goes), the first paragraph of `## Summary` (after the changelog-entry marker line when there is one) is `Stacked on \`<base>\` (#<n>): merge #<n> first. Until then, this diff also shows the change of #<n>.` `<base>` and `<n>` come from the report lines (`- **Base**:`, `- **Stacked on**:`), with no GitHub call.
@@IF MOD_CHANGELOG@@
@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
   - `## Summary`: the changelog entry of the Document phase, copied as Step 5 says. When the Document phase decided that no entry is necessary: `No changelog entry: <the reason the Document phase wrote in the Timeline>`, then at most 2 sentences in plain words.
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
   - `## Summary`: the changelog entry of the Document phase, copied as Step 5 says. When the Document phase decided that no entry is necessary: `Changelog: none — <the reason the Document phase wrote in the Timeline>` (the line the changelog gate reads), then at most 2 sentences in plain words.
@@END@@
@@END@@
@@IFNOT MOD_CHANGELOG@@
   - `## Summary`: at most 2 sentences: what changed for the user, in plain words.
@@END@@
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
   - The links line (the last line of `## Summary`, no heading): the tickets and the report page link from `## Browser test` of this report, as Step 5 says. In the details block, `### Done when`: one line per **Done when** row with its result and no picture (commit mode uploads nothing; the pictures are on the report page). The result comes from `## Tests` and `## Browser test` of this report, else `not checked`. The plan's Browser test section is `None`: `Report page: none (<the reason of the plan>)`.
@@END@@
@@IFNOT HAS_TICKETS@@
   - The links line (the last line of `## Summary`, no heading): the report page link from `## Browser test` of this report, or `Report page: none (<the reason of the plan>)`.
@@END@@
@@END@@
@@IFNOT HAS_BROWSER_TEST@@
   - The links line (the last line of `## Summary`, no heading): the tickets of the plan, when it has any.
@@END@@
   - `## Needs you`: one line per open item of this report that the owner must answer (the open items of `## Verification` and `## Code review`, and the `## Questions` of an earlier `NEEDS DECISION`), else `None`. Then the line `Your path to merge:` and its numbered steps: answer the items above in a PR comment (only when there are items), push the branch and open the PR (the hand-off commands), and `Merge, then do the <n> step(s) in the "After merge" box below.` (never the steps themselves), or `Merge. Nothing else.`. Commit mode makes no sheet, so never write that a sheet checked it.
   - `## After merge` (the box), `## Findings` and `## Architecture`, as Step 5 says.
   - The `Checks:` line, then the collapsed `Checks and details` block: the plan file, the commit, the verification table and the test results.
2. Before the hand-off: set each `D<n>` with `ticket: open` to `ticket: would open in <repo>` (`self` for `unclear`), or `ticket: none (no list)`, and add the Timeline line `Would open a ticket in <repo>: <one line>` for each one with a target. A resume in "to PR" mode opens them (item 7.5, `phase-ship-finish.md`).
3. Set status `COMMITTED — READY TO PUSH`, append the hand-off with the real worktree path, base, commit title and PR body path. In a stacked run (the report has a `- **Final base**:` line), the base of the gh pr create line is that final base. Then end the session. Do not run its commands yourself.

```markdown
## Hand-off

Nothing is pushed. Resume this run in "to PR" mode, or run:

    cd <worktree-path>
    git push -u origin auto/<slug>
    gh pr create --draft --base <base> --title "<commit title>" --body-file <abs-path-to-pr-body>

After the merge, from the main checkout: `git pull`, then `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.
```
