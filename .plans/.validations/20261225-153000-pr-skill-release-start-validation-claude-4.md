**Validation round:** 4

## Plan validation: 20261225-153000-pr-skill-release-start.md

**Verdict:** APPROVE

### Blocking issues
- None.

### Non-blocking concerns
- [Reference implementation] The script handles only SIGINT and SIGTERM (plan line 86). The mirrored `.claude/scripts/revert-checks.mjs` also handles SIGHUP (the `handlers` list in `runChecks()`). With `detached: true` the child has its own process group, so when the terminal closes, the script ends, the clone stays, and the project's command can continue — handle SIGHUP in the same way, or name the deviation on line 57.
- [Secrets] `redactFull()` hides the user part of a URL only for `http` and `https` (`apps/dashboard/core/watch.mjs:370`). The rule of the round 3 text (`://<user>:<password>@`) had no scheme limit, so `ssh://ana:sk-example@host` was covered before and only its `sk-` form is covered now. A password with no known prefix is printed — accept it as a known limit, or also hide the user part for each other scheme in the script.
- [Secrets] The plan does not say that the text is redacted as a whole (line 100). `run()` is async, so an implementer can print each chunk as it arrives, and a secret that is cut between two chunks is not found — say: collect the full output of a child, redact it, then print it.
- [Edge case] "Byte for byte" compares the `package.json` of the PR tip (a git blob) with a file of the working tree (line 96). With `core.autocrlf` or an `eol` attribute, the two always differ, so each run adds a commit — compare the blob id of the PR tip with the blob id in the tree of `git write-tree`.
- [Edge case] `git commit-tree` (line 100) does not follow `commit.gpgsign`. In a project whose rules require signed commits, the version PR cannot be merged. From git knowledge; not run — name it under Known limits, or pass `-S` when the checkout has `commit.gpgsign=true`.
- [Skill text] A missing `RESULT:` line stops the skill (line 106), but the script can have pushed a branch or opened the PR before that point — tell the user to look for an open `release/version-*` PR, or to run `/pr` again (step 6 finds it).
- [Template] Steps 5 and 6 are longer than 2 to 5 minutes. Their text is specific, so this does not stop the work.

### Edge cases the plan should address
- The terminal closes during the project's command (SIGHUP) — the clone and the detached child stay.
- A secret in an `ssh://` URL in git's error text — `redactFull()` does not hide it.
- A checkout with `core.autocrlf=true` — the open version PR gets a new commit on each run.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`parseVersion()`, `setVersion()`, `redactFull()`, the helpers of `merge-parent.mjs`, the README row at line 100)
- [x] Reference implementation mirrored, deviations justified (one to name: SIGHUP)
- [x] Breaking changes for changed symbols listed (consumer search done: no symbol changes; only README.md names `skills/pr/`)
- [x] Wiring & registration matches the code (`~/.claude/skills/pr` is a link to the folder; both allow rules have the form of `skills/merge-parent/SKILL.md`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint; the script's results and stops are covered)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (the script stops its own process group by id)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` and `changelog-validate.mjs*` in `.claude/settings.json`; no deny rule matches)
- [x] Release note step present

### The fixes of round 3
All nine are in the plan: the comparison of the whole file (line 96), `redactFull()` (line 100), the second look at the PR before the push (line 96), the stop at 1000 PRs (line 94), no `mergeable`, `git cat-file commit` (line 95), the process group with SIGKILL (lines 57 and 86), the missing `RESULT:` line (line 106), and the goal text (line 9).

### Not verified
- Behavior of git, `gh`, pnpm and npm: read from the plan and from general knowledge, not run. The plan's end-to-end tests cover the git parts (shallow clone, commit of two parents, push). The fake `gh` cannot prove the behavior of the real `gh`.

```
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found no blocking issues. The items below are optional improvements. Keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Step 2: handle SIGHUP in the same way as SIGINT and SIGTERM (evidence: the handlers list in runChecks(), .claude/scripts/revert-checks.mjs).
2. Step 7: say that the full output of a child is collected and redacted as a whole before it is printed, and hide the user part of a URL with another scheme than http(s), or name it as a known limit (evidence: apps/dashboard/core/watch.mjs:370).
3. Step 6, "One": compare the blob id of package.json at the PR tip with the blob id in the new tree, not with the file of the working tree (evidence: plan line 96).
4. Known limits: the version commit is not signed, because git commit-tree does not follow commit.gpgsign (evidence: plan line 100).
5. Step 8, no RESULT: line: tell the user that a version PR can exist already, and that a new run finds it (evidence: plan line 106).

ADD THESE EDGE CASES:
- The terminal closes during the project's command (SIGHUP).
- A checkout with core.autocrlf=true and an open version PR.

Do not change anything the validation did not flag.
```
