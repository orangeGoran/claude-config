**Validation round:** 2

## Plan validation: 20261209-132846-ship-by-script.md

**Verdict:** NEEDS REWORK

Most round-1 edits are correct against the code. The pinned `merge` rule matches the skill call. `origin/<base>` reaches every section. The fixed-list `commit` rule and the `verify.mjs` `deny-overlay` lines fit the code. Two round-1 edits break things. First, the new `ship.mjs commit` echo in `run_commands()` makes 4 existing preflight tests fail, and the plan forbids edits to that test file. Second, the `commit` index check, as written, refuses every commit that holds a rename, and the plan's own move to `.plans/done/` is a rename.

### Blocking issues

- [Breaking changes / Tests] The `run_commands()` echo of `node .claude/scripts/ship.mjs commit …` breaks existing tests in `test/bootstrap-project.test.mjs`. — Evidence: `test/bootstrap-project.test.mjs:283-285`, `:349` (`ALLOW_ALL = 'ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}"); … check_run_permissions; echo PASSED'`), `:373-375`, `:456`/`:466-467`, `:489-490`. These tests build `ALLOW_RULES` from `RUN_EXTRA_ALLOW` only and expect exit 0. The plan puts the `commit` rule in the fixed list of `write_run_settings()` (`auto-pipeline.sh:327-337`) and on purpose not in `RUN_EXTRA_ALLOW` (Decisions; `render.mjs` `runExtra` gets only `SHIP_READ_RULES`). So `check_run_permissions` (`auto-pipeline.sh:451-472`) prints `FATAL: preflight … ship.mjs commit …` and exits 1 in all four tests. — Why it breaks: plan Step 9 runs `node --test test/bootstrap-project.test.mjs` and must pass. The plan says it does not edit that file (Context; Decisions "This plan does not edit it"). Breaking changes says "The tests that read them … check rules by `includes`", which is wrong for `run_commands()`: those tests check the exit status. — Fix: drop the `ship.mjs commit` echo from `run_commands()`. Keep the `case` echo: its rule is in `RUN_EXTRA_ALLOW`, so those tests pass. `run_commands()` does not list `git commit` either, which sits next to the new rule in the same fixed list. The `verify.mjs` `deny-overlay` line already catches a project deny rule for `commit`. Then update Decisions ("`run_commands()` echoes…"), Deviations ("the `ship.mjs` lines of `run_commands()`"), Affected files, Wiring, Breaking changes, Step 4 and the `test/ship-script.test.mjs` case ("The rendered `run_commands()` text has the `ship.mjs case` and `ship.mjs commit` lines").
- [Contracts / correctness] The `commit` staging and index check fail on a staged rename, and every run has one: the plan's move. — Evidence: item 4 of the template `skill-auto-pipeline/SKILL.md:282` runs `git mv .plans/<plan-file> .plans/done/<plan-file>`, a staged rename that `git status --porcelain=v1 -z` shows as `R  <new>\0<old>`. Plan Contracts `commit` (plan line 88) says: "Stages each status path (both names of a rename; a deleted path too) … with one `git add -- <paths>`", then "the staged paths (`git diff --cached --name-only -z`) are exactly that set". Two faults: (1) after `git mv`, the old name is in neither the index nor the work tree, so `git add -- <old> …` stops with `fatal: pathspec '<old>' did not match any files` and stages nothing. Per the contract that is an exit 2 `failed before the commit`. (2) `git diff --cached --name-only` uses rename detection by default (`diff.renames`), so it prints only the new name. The set check never sees the old name, refuses with `tree changed: run case again`, and Step 6 tells the model to run `case` again: a loop. The same `--name-only` problem hits the "staged before" check. — Why it breaks: the main path of the script fails on every run with the step-gate module off. The plan's own test "a rename gives both names" would catch it, but the contract tells the implementer to build it this way. — Fix: in Contracts and Step 1, (a) leave out of `git add` each path that is in neither the index nor the work tree, because its deletion is staged already, and keep it in the expected set; (b) run both index reads as `git diff --cached --name-only --no-renames -z`. Add a self-test: the plan moved with `git mv` before `case`, then `commit` exits 0 and the commit has both names.

### Non-blocking concerns

- [Tests] The self-test "a report whose folder is made read-only after the check (the Timeline write fails) → exit 2 `committed <sha>; timeline not written`" cannot be set up as written. `commit` "takes the tree mark again" inside the same call. If that writes `<slug>-tree.txt` into the report folder (the same folder), a read-only folder makes the call fail before the commit. — Evidence: plan line 88 and line 177; `writeAtomic()` writes a temp file in the target folder (`run-report.mjs:764-777`). — Suggestion: say that `commit` builds the tree text in memory and hashes it with `git hash-object --stdin`, writing no file. Then use the same `--stdin` for `case` so both marks agree, also under a `.gitattributes` filter on `*.txt`. Or inject the Timeline failure another way, for example a report that is swapped after the check.
- [Edge case / Contracts] Submodules: the tree line work hash `dir` never equals the index entry of a gitlink (a commit hash, mode 160000). So "the index blob of each staged file equals the work hash" refuses each commit that moves a submodule pointer, with `tree changed`, and the skill loops on `case` again. — Evidence: plan line 87 (`dir` for a folder, a submodule) and line 88. The template supports submodules (`auto-pipeline.sh:254-267`). — Suggestion: for a gitlink, compare with `git -C <path> rev-parse HEAD` or skip the blob check. In Step 6, cap the loop: a second `tree changed` in a row means do sub-items 1 to 3 by hand.
- [Test regexes] Step 1 lists only 3 of the 8 regexes of "the pilot parts are gone". The test walks every rendered `.claude` file, so `ship.mjs`, `ship.selftest.mjs` and `auto-pipeline.sh` are included. — Evidence: `test/bootstrap-project.test.mjs:4751`: `/\bpilot\b/i, /PILOT_GH_READONLY_TOKEN/, /before-verify/, /before-ship/, /ship-checked/, /ship: checks done/, /<sha>\.\.HEAD/, /pinned base/i`. The plan's own words ("with the base pinned") are close to `/pinned base/i`, for example in a code comment of the `merge` rule. — Suggestion: list all 8 regexes in Step 1 and Step 4, and say that the new comments in `auto-pipeline.sh` and `ship.mjs` must not match them.
- [Skill text / module render] Step 7 adds one sentence to "Step 3.5 and Step 6" that names `changelog entry:`. Step 6 is outside `@@IF MOD_CHANGELOG@@` (`skill-5-ship/SKILL.md:378-390`). If that sentence goes into Step 6, the changelog-off render has `changelog entry:`, and the plan's own test ("with the changelog module off, no `changelog entry:` text") fails. — Suggestion: write two sentences. The Step 3.5 one, inside the module block, names `changelog entry:`. The Step 6 one names only `pr:` and says to run `preflight` again when no output after Step 3 exists.
- [Contracts] `merge: refused` needs a non-empty list. "non-zero, no `MERGE_HEAD` and HEAD unchanged → `merge: refused` with `refused: <files>` (status ∩ `git diff --name-only HEAD origin/<base>`)" also matches a merge that fails for another reason (a hook, unrelated histories, a lock file). The result is `refused:` with an empty list and exit 1, and the model then stops with no file to name. — Evidence: plan line 89. — Suggestion: `refused` only when the intersection is not empty, else exit 2. Add a test.
- [Contracts] `pr: unknown (…)` has no instruction in Step 6 (plan line 86; Step 7 "take … `pr:` (Step 6) from that output"). — Suggestion: "`pr: unknown` → run `gh pr view --json number,url,state` yourself, as Step 6 says today."
- [Consistency] Goal step 1 prints `plan-commit: none`. Contracts prints `plan commit: none` (plan line 15 vs line 87). Contracts says `commit` refuses "a tree with nothing to stage" but gives no message, and the test expects `nothing to commit` (line 177). Make each pair the same.
- [Tests] The overlay test checks that the pinned `merge` rule is present, but not that it matches the call the skill text makes. — Suggestion: with the `ruleMatch` helper (`test/bootstrap-project.test.mjs:3535`), assert that `node .claude/scripts/ship.mjs merge --report /x/.plans/auto-runs/s.md --base main` matches the `pr` allow list, and that `… --base dev` and `… --base main --report x` (base not last) do not.
- [Skill text] The hand-path item 5.2 keeps `git log --format=%s <base>..HEAD` (`skill-auto-pipeline/SKILL.md:297-298`). The script uses `origin/<base>`. After an exit 2 the hand path can decide another case than the script would. This is accepted as "the sentences stay", but name the difference in a Step 5 note, or the hand path stays wrong for a stale local base.

### Edge cases the plan should address

- `git mv` rename of the plan (step-gate off) against a plain `mv` (step-gate on: `workflow-complete-step.sh:55`, ` D` + `??`): `commit` must handle both. Test both.
- A submodule pointer change in the plan's commit (gitlink, `dir` work hash).
- A second `tree changed` in a row: give a bound, then the hand path.
- `merge` that fails with an empty `refused` intersection (a pre-merge hook, unrelated histories).
- `pr: unknown` (gh offline) at Step 6.
- `.env.example` that the plan changes: the `.env*` rule leaves it out (same as today's hand rule), so name it in `left out:`. The model must see it, because the PR then lacks a planned file.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`write_run_settings()` `auto-pipeline.sh:293-342`, `pr_rules` `:297-305`, `run_commands()` `:409-428`, `verify.mjs:147-151` overlay with `${base}`, `render.mjs:498`/`:624-634`/`:667-670`/`:700-706`, `contracts.md:87` `## Run report lines`, `checklist.md:23`/`:78`, `AGENTS.md.tmpl:120`, `run-report.mjs` exports `git`, `checkReport`, `addTimeline`, `writeAtomic`; `CallError` not exported, `:70`; `watch.mjs:7` `PLAN_RE` matches the Waits-for line)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `run_commands()` consumers in `test/bootstrap-project.test.mjs` are missed (blocking 1)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (push and PR stay the owner question, option A; parent open decisions: "None yet")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint); refusal paths (branch, mark, staged before, bad args) are covered
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the tests exist, but Step 9 cannot pass as planned (blocking 1), and the rename case conflicts with the contract (blocking 2)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

Checked round-1 edits that are correct:

- The pinned rule matches the call. `"Bash(node .claude/scripts/ship.mjs merge --report * --base " + $b + ")"`, with `$b` = `BASE_BRANCH` (`auto-pipeline.sh:297`), matches `node .claude/scripts/ship.mjs merge --report <abs report> --base main`. The launcher passes `--base=$BASE_BRANCH` (`:1079`, `:1271`), and `--report` is absolute. `rule_matches` and Claude Code treat a middle `*` as any text; the repo already uses this form (`Bash(gh api repos/*/issues -X GET …)`). A `--base` given twice is refused by `parseArgs` (as in `run-report.mjs:661`).
- `commit` in the fixed list gives no new right: `Bash(git commit*)` is already there in every mode (`:329`).
- `verify.mjs` has `base` in scope for the overlay line.
- The Step 6 paragraph after sub-item 3 is outside both module blocks (`skill-auto-pipeline/SKILL.md:326-328`) and has no "decision sheet" words (`test :1765`).
- Item 5 text keeps every string that "decision 3B" asserts and has no `→ item [367] (` (`:1736-1754`).
- The Step 3 paragraph added after "After a merge that brought commits" stays between the two anchors of `test :4760-4761`.
- `origin/<base>` is the same in Goal, Contracts, Decisions and Tests.

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261209-132846-ship-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the `echo "node .claude/scripts/ship.mjs commit …"` line from the run_commands() change, and keep only the `ship.mjs case` echo. Today's tests in test/bootstrap-project.test.mjs (lines 283-285, 349 ALLOW_ALL, 373-375, 466-467, 489-490) build ALLOW_RULES from RUN_EXTRA_ALLOW only and expect check_run_permissions to pass, and the commit rule is on purpose not in RUN_EXTRA_ALLOW. The verify.mjs deny-overlay line still covers a deny rule for commit. Update Decisions, Deviations, Affected files, Wiring, Breaking changes (drop the claim that those tests check by `includes`), Step 4, and the test/ship-script.test.mjs case that expects the commit line in run_commands(). (evidence: test/bootstrap-project.test.mjs:283, :349, :373, :466, :489; auto-pipeline.sh:451-472)
2. Fix the commit staging for renames in Contracts and Step 1: do not pass to `git add` a path that is in neither the index nor the work tree (its deletion is staged already, for example the old name after `git mv`), but keep it in the expected set; and read the index with `git diff --cached --name-only --no-renames -z` for both the "staged before" check and the after-add check. Add a self-test: plan moved with `git mv` before `case`, then `commit` exits 0 and the commit has both names. (evidence: skill-auto-pipeline/SKILL.md:282 `git mv`; plan Contracts commit line; git diff --name-only prints only the new name of a rename)

SHOULD FIX:
1. Say that `commit` takes the mark in memory (`git hash-object --stdin` of the tree text, no file write), and that `case` uses the same hash, so the read-only-folder test can reach "committed <sha>; timeline not written". (evidence: plan Tests commit case; run-report.mjs:764-777 writeAtomic writes in the target folder)
2. Handle a submodule (gitlink) in the commit blob check, and in Step 6 send a second `tree changed` in a row to the hand path. (evidence: plan Contracts case `dir`; auto-pipeline.sh:254-267 submodules)
3. List all 8 regexes of "the pilot parts are gone" (including /pinned base/i, /before-ship/, /ship-checked/) in Step 1, and apply them to the new comments in auto-pipeline.sh too. (evidence: test/bootstrap-project.test.mjs:4751)
4. Split the Step 3.5 / Step 6 sentence: only the Step 3.5 copy (inside MOD_CHANGELOG) names `changelog entry:`; the Step 6 copy names only `pr:`. (evidence: skill-5-ship/SKILL.md:154-173, :378-390; plan test "changelog module off, no `changelog entry:` text")
5. Make `merge: refused` need a non-empty `refused:` list; an empty list → exit 2. (evidence: plan Contracts merge)
6. Say what Step 6 does with `pr: unknown (…)`: run `gh pr view` by hand. (evidence: plan Contracts preflight)
7. Use the same names everywhere: `plan commit:` (not `plan-commit:` in Goal step 1), and one message for "nothing to stage" (Contracts) vs `nothing to commit` (Tests).
8. In test/ship-script.test.mjs, prove the pinned merge rule matches the skill's call form with ruleMatch, and refuses another base and a base that is not last. (evidence: test/bootstrap-project.test.mjs:3535 ruleMatch)

ADD THESE EDGE CASES:
- Plan move by `git mv` (staged rename) and by plain `mv` (step-gate module): both commit cleanly.
- A submodule pointer change in the plan's commit.
- Two `tree changed` exits in a row: bounded, then the hand path.
- A merge that fails with an empty status ∩ diff list (hook, unrelated histories).
- `pr: unknown` at Step 6 (gh offline).
- A changed `.env.example`: shown as `left out:` so the model sees a planned file left out.

Do not change anything the validation did not flag.
```

.plans/.validations/20261209-132846-ship-by-script-validation-claude-2.md
