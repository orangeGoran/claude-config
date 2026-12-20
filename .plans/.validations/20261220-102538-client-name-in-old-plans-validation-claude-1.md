**Validation round:** 1

## Plan validation: 20261220-102538-client-name-in-old-plans.md

**Verdict:** APPROVE WITH CHANGES

Note: this report does not write the client name. `<name>` is the `client` value of the first entry of `git show add4a234^:scripts/pipeline-projects.example.json`; `<3 letters>` is its short tag prefix.

### Blocking issues

None.

### Non-blocking concerns

- [Public repo: no private data] The plan keeps the name out of the changelog only. A "to PR" run also writes public text: the commit message, the PR body (Summary, Findings), the decision sheet and the review findings that go into the PR body. A reviewer that quotes a changed line, or a run report line that the PR body copies, can write the name again in public text. Step 1 also says "name it in the run report" for a new file. The run report is gitignored, but parts of it go into the PR body. — Evidence: plan lines 52 and 95; AGENTS.md Hard rules "Public repo: no private data". — Add a Hard rules line: the commit message, the PR body, the decision sheet, the review findings and the run report never write `<name>`, its lower-case form or the 2 short tags; refer to it as "the client name" and to a file by its path only.
- [Discrepancy / steps] The replacement table does not cover every form of the name. `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-1.md:77` has the name alone in quotes (`whether "<Name>" in the example registry is a real client name`), and `...-validation-claude-2.md:43` has "the existing <Name> line". Neither is `"client": "<Name>"` nor clearly "prose" (the prose rule gives `whether "the client project" in the example registry is a real client name`, which reads badly). `...-validation-claude-2.md:26` also has the path form `~/Workspace/<name>/...`, which the plan covers only as "the group id or folder". — Evidence: `git grep -n -i <name>` lines listed above; plan line 43. — Name the replacement for each of these 3 lines in Steps 2 and 3 (for example `whether the client name in the example registry is a real client name`, "the existing client line", `~/Workspace/acme/...`).
- [How to verify] In the main checkout, the first grep command also finds 5 gitignored local files: `.plans/.validations/*-pre-round-*.md` (ignored by `.gitignore:21`): 20261204-001650-handoff-pilot-pre-round-1, 20261210-102505-compaction-defects-pre-round-1, 20261214-122554-compaction-restore-and-skill-list-pre-round-1 to 4, 20261215-161225-branch-suite-spill-slot-pre-round-1. In the run's fresh worktree (from origin/main) they do not exist, so the run passes; but the owner who runs the same check after the merge in the main checkout sees a failure. The plan says only that the search skips `.plans/auto-runs/`. — Evidence: `grep -r -l -i <name> .plans/.validations ...` output on main; `git check-ignore -v` gives `.gitignore:21`. — Say in How to verify that the check is valid in a clean worktree, that the ignored `-pre-round-*.md` files are local only (not public), and list under Open items that the owner may delete them by hand.
- [Edge case / concurrency] Steps 8 to 10 edit 3 open plans (`.plans/20261208-161147-pipeline-diet-3-parent.md`, `.plans/20261214-122554-compaction-restore-and-skill-list.md`, `.plans/20261214-205749-pipeline-diet-4-parent.md`). A lead chat or a run that changes the same line at the same time gives a merge conflict. The risk is small (one line each). — Suggestion: in Step 1, check that the file on origin/main still has the line as quoted; on a conflict, keep the other change and apply only the word replacement.
- [Steps] Step 1 says "with `-n` in place of `-l`" for the 3 grep commands; the third command already uses `-n`. Trivial wording.

### Edge cases the plan should address

- A new plan or report with the name that another lead pushes after the run starts — Step 1 covers files present at the start; a file that lands later is caught only by the next check. Acceptable; the run report can say "checked at <commit>".
- The quoted-name-alone and path forms (see above) — without a named replacement, the run may pick awkward words or skip a line, and the grep still fails.
- Public text of the run (commit, PR body, findings) — see the first concern.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (12 files and 19 lines confirmed with `git grep -n -i <name>` on acddb0bf; the 2 short tags appear only in the handoff-pilot report line 21; `book.mjs:211` holds the name twice in the `refused` example; commit add4a234 exists and its parent has the old entry)
- [x] Reference implementation mirrored, deviations justified (`.plans/done/20261216-231331-stale-tests-and-client-name-cleanup.md` Steps 7 and 8 confirmed; the no-guard-test deviation has a reason)
- [x] Breaking changes for changed symbols listed (consumer search done; only Markdown text and a doc comment change)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (history rewrite stays an owner decision, as in issue #355; the extra open plan and the `book.mjs` comment are justified under Decisions taken for the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (plan line 50)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (plan itself is clean; public run text not covered, see concern 1)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (no logic change)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`git show*`, `grep *` and `node .claude/scripts/changelog-validate.mjs*` are in `.claude/settings.json` `permissions.allow`; no deny rule matches; no test runner command; the greps fail on main today and pass only after every file is fixed; `lane-check.mjs plan` prints `fast`; the changelog fields kind `fixed`, audience `internal`, scope `public-repo` pass `changelog-validate.mjs` rules)

Commands that touched a service or the database: none (read-only: `gh issue view 355`, git read commands, `grep`, `node .claude/scripts/lane-check.mjs plan`).

```
Update the plan at .plans/20261220-102538-client-name-in-old-plans.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Add a Hard rules line: the commit message, the PR body, the decision sheet, the review findings and the run report never write the client name, its lower-case form or the 2 short tags; they say "the client name" and name files by path only. Change Step 1 so a new file is named by its path only. (evidence: plan lines 52 and 95; AGENTS.md "Public repo: no private data")
2. In Steps 2 and 3, name the replacement for the 3 lines that the word table does not cover: the name alone in quotes in groups-ledger-checklist-validation-claude-1.md:77, "the existing <Name> line" in groups-ledger-checklist-validation-claude-2.md:43, and the ~/Workspace/<name>/... path in groups-ledger-checklist-validation-claude-2.md:26. (evidence: git grep -n -i <name>; plan line 43)
3. In How to verify, say that the check runs in a clean worktree, that 5 gitignored local files .plans/.validations/*-pre-round-*.md (.gitignore:21) in the main checkout still hold the name and are not public, and list their removal by hand as an Open item for the owner. (evidence: grep -r -l -i <name> .plans/.validations on main)
4. In Step 1, add: check that each open plan of Steps 8 to 10 still has the quoted line on origin/main; on a conflict, keep the other change and apply only the word replacement.
5. Step 1: say "with -n in place of -l" only for the first 2 grep commands (the third already has -n).

ADD THESE EDGE CASES:
- A plan or report with the name that lands on main after the run starts: the run report says at which commit the search ran.

Do not change anything the validation did not flag.
```
