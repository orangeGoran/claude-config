Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## pr mode

**pr mode:**

7. **Ship** — `/skill-5-ship` cannot be invoked as a skill from here (`disable-model-invocation`). Read `.claude/skills/skill-5-ship/SKILL.md` and follow it end to end with `--unattended --report <report> --base <base>`. Ship can change `<base>` (its Stacked base check, Step 1): from then on `<base>` is the report's `- **Base**:` value. It sets the final status: `PR OPEN — <url>` (with a `PR: <url>` line) or `BLOCKED: …`.
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
   - Its browser-test gate can stop the ship with `BLOCKED — browser test (<reason>)` and no PR. Copy the reason under `## Diagnosis`: which ticket has no pictures, or what the PR body lacks.
@@END@@
@@IFNOT HAS_TICKETS@@
   - Its browser-test gate can stop the ship with `BLOCKED — browser test (<reason>)` and no PR. Copy the reason under `## Diagnosis`: the test did not run, it has no report page, or the PR body does not link it.
@@END@@
@@END@@
@@IF MOD_DECISION_SHEET@@

**Cut after item 7:**

- (d) With `--fresh-sessions=all` only, in `--stop-after=pr`, after item 7 reached `PR OPEN`: rewrite the handoff file (the core, **The handoff file**; add the PR URL), write the Timeline line `handoff: written; Finish starts in a new session`, and end the session. Items 7.5, 7.6 and 8 run in the next session.

@@END@@
7.5. **Tickets** — after item 7 reached `PR OPEN`, before item 8, when the report has `D<n>` lines. This is the one path for every issue a run opens. When `/skill-5-ship` stopped with `BLOCKED` and no PR, skip this item: the `D<n>` lines keep their state for a later resume, and no PR body block is written.
@@IF MOD_DECISION_SHEET@@
   Set the status `RUNNING` and write the Timeline line `finish: started` (the ship set the `PR OPEN` status line, which is final in pr mode; item 7.6 sets it again at its end). Do this for every run that reached the PR (fresh and resumed), also when the report has no `D<n>` line yet: then go on to item 7.6.
   A `D<n>` line can have a kind after its number: `D<n> [backend|follow-up] <repo> ...` (written by `/skill-6-finish` Part 2 from the decision policy). A line without a kind is a defect of another repo (`defects.md`, `## Defects in other repos`).
@@END@@
   1. **Recovery first.** For each `D<n>` with a Timeline line `ticket creating: D<n> <recorded repo>` and no `ticket opened: D<n>` after it, before any list check, run `gh api repos/<recorded repo>/issues -X GET -f labels=from-pipeline -f state=all -f sort=created -f direction=desc -f per_page=100 --jq '.[] | {url: .html_url, body}'`. An issue whose body has the exact line `<!-- from-pipeline source-pr=<PR url> defect=D<n> -->` → take its URL and go to item 7.5.5 for that line (it exists, so it is linked also when the recorded repo left the group or the list is gone). No hit and fewer than 100 rows → the issue was not created: set the line to `ticket: open` (also a line that an earlier resume left at `failed (recovery: …)`) and handle it in item 7.5.2. 100 rows without a hit, or the call fails → `ticket: failed (recovery: <reason>)`, and create nothing for that line.
   2. **Which lines.** Each `D<n>` whose ticket is `open`, `would open in <repo>` or `failed (…)` (a resume tries again; not a `failed (recovery: …)` line), and that has no Timeline line `ticket opened: D<n>`. Check the target against the `--related` file of now, only for a new create: no file → `ticket: none (no list)`; a repo that is not `self` and not in `related[]` → `unclear (<that repo>)`. The repo of the ticket is the target, or `self` for `unclear`.
@@IF MOD_DECISION_SHEET@@
      A line of kind `backend` takes its target from the `Backend issues:` line of `.claude/decision-policy.md` (`policy.backend.repo`: `self` = this repo; `owner/repo` = that repo). A line of kind `follow-up` targets `self`. For these two kinds the `--related` check (and its `none (no list)`) does not apply.
@@END@@
   3. **Labels.** `gh label create from-pipeline --repo <repo> --color 5319E7 --description "Opened by a pipeline run"`, and for `unclear` also `gh label create needs-triage --repo <repo> --color D93F0B --description "A pipeline run could not tell which repo has the defect"`. Never `--force`. An "already exists" error is fine. Any other error → `ticket: failed (label: <reason>)` and no issue; go to the next line.
@@IF MOD_DECISION_SHEET@@
      For kind `backend`: the labels of the policy (`gh label create <label> --repo <repo>`, with the same "already exists" rule) in place of `needs-triage`; `from-pipeline` stays.
   3b. **Duplicate check** (kinds `backend` and `follow-up` only; a defect of another repo gets no check). Run `gh issue list --repo <repo> --state open --search "<endpoint or field> in:title,body" --json number,title,url --limit 100`. Write the search text without `"`, `'`, backticks, `$` or `\` (the shell reads them inside the quotes, and the text comes from a finding, a ticket or an API answer). A match on the same endpoint or field → write the comment with the Write tool to `<report dir>/<slug>-dup-D<n>.md` (the evidence, `Source PR: <PR url>` and `<!-- skill-6-finish id=<slug>-dup-D<n> -->`), apply the comment rule of `.claude/skills/skill-6-finish/SKILL.md` (Rules), run `gh issue comment <n> --repo <repo> --body-file <abs path>`, and write `ticket: <url> (existing)` on the `D<n>` line; no new issue, go to the next line. 100 rows with no match → search once more with a more exact text (the full endpoint path, or the field with its model name). A failed list, or 100 rows (the list can be cut) again with no match → no new issue: `ticket: failed (duplicate check: <reason>)`, and a resume tries again.
@@END@@
   4. **Create.** Write the body with the Write tool to `<report dir>/<slug>-ticket-D<n>.md`, after the redaction rule (`defects.md`): what is wrong, the evidence, how the run found it, for `unclear` the candidate repos, then `Source PR: <PR url>` and the line `<!-- from-pipeline source-pr=<PR url> defect=D<n> -->`. Add the Timeline line `ticket creating: D<n> <repo>`. Run `gh issue create --repo <repo> --title '<one line>' --label from-pipeline [--label needs-triage] --body-file <abs path>`; its output is the issue URL. Put the title in single quotes, and write it without `'`, backticks or `$` (the shell reads them in a title, and a headless run refuses the command). A failure → `ticket: failed (<redacted first line of the error>)`; the run goes on.
@@IF MOD_DECISION_SHEET@@
      For kind `backend`: add `--assignee <login>` when the policy names a backend assignee, and one `--label <label>` for each policy label.
@@END@@
   5. **Record.** Write `ticket: <url>` on the `D<n>` line and the Timeline line `ticket opened: D<n> <url>`.
@@IF MOD_DECISION_SHEET@@
   5b. **Board** (kind `backend` only, when the policy names a board, else the project board).
@@IF HAS_BACKEND_BOARD@@
      `gh project item-add <number> --owner <owner> --url <issue url> --format json`, and take the item `id` from its output. Read that board with `gh project field-list <number> --owner <owner> --format json` (the Status field id and the option id) and `gh project view <number> --owner <owner> --format json` (the project id). Then the Status: a column name is used as written. No Status in the policy → set no Status (the board default).
@@IF HAS_BOARD@@
      `same-as-ticket` (the policy says "the same Status column as the plan's ticket") reads the Status of the plan's first ticket from the full item list (`skill-5-ship` Step 6.5, items 1 to 3). `skill-5-ship` Step 6.5 moved that ticket to "@@BOARD_STATUS@@" before this item, so when its Status is "@@BOARD_STATUS@@" or the review column of the staging gate, set no Status (the board default) and write a Timeline line that says so; a backend issue in the review column would look finished.
@@END@@
      Set the Status with `gh project item-edit`. Then the Timeline line `board added: D<n>`. A failure → a Timeline line; the issue stays. A resume does this item again for each `D<n>` of kind `backend` that has a ticket URL and no `board added: D<n>` line (no new issue).
@@END@@
@@IFNOT HAS_BACKEND_BOARD@@
      This project has no board rules: write the Timeline line `board skipped: no board rules`.
@@END@@
@@END@@
   6. **PR body.** `gh pr view <number> --json body --jq .body` gives the live body. Write it with the Write tool to `<report dir>/<slug>-pr-body-live.md`, with the block `<!-- defects-other-repos:start -->`, `## Defects in other repos` (one line per `D<n>`: the target, the one line, and the ticket link or the reason it has none), `<!-- defects-other-repos:end -->` in place of the old block, or added once at the end. Then `gh pr edit <number> --body-file <abs path>`. A failure of either command → the Timeline line `pr body: defects section not written (<reason>)` and an Open items line; the tickets keep their URLs, and a resume does item 7.5.6 again. Success → the Timeline line `pr body: defects section written`.
   7. Only `self` and the repos of the `--related` file get a new ticket. A cross-repo defect is not an owner question.
@@IF MOD_DECISION_SHEET@@
7.6. **Finish** — after item 7.5, before item 8 (`RUNNING` was set in item 7.5). When the report has a `- **Final base**:` line, run `node .claude/scripts/ship.mjs base --report <report>` first (also in a new session: its `--base` is the launch value), with the exit rules of skill-5-ship Step 1 (**Stacked base**), and pass its `base:` value as `--base`. Read `.claude/skills/skill-6-finish/SKILL.md` and follow it end to end with `<PR#> --unattended --report <report> --base <base> --plan .plans/done/<plan-file>`. It ends with the `PR OPEN` status line again or a stop state. A stop state ends the session (item 8 does not run).
@@END@@
8. On `PR OPEN`, append and end the session. Add one line to "Next — your part" for each `D<n>` that has no ticket URL (`failed`, `none`), so a failure inside item 7.5 is visible; a resume in "to PR" mode does item 7.5 again (not in a fast run: `phase-fast.md`).

```markdown
## Next — your part

@@IF MOD_DECISION_SHEET@@
1. Open the PR and review it ("Files changed" shows the whole change: the plan's commit, and the fix and merge commits of the finish step).
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
1. Open the PR and review it ("Files changed" shows the whole change, in one commit).
@@END@@
2. Mark it "Ready for review" and merge it (@@MERGE_STYLE@@: @@MERGE_HINT@@).
3. After the merge: `git pull`, then `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.
@@IF MOD_DECISION_SHEET@@

Needs you: <n> items (the sheet in the PR body). 0 means: look at the screens and merge.

Disagree with something? Answer in the plan chat (💬): the follow-up ships the change to this PR.
@@END@@
```
