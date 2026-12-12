**Validation round:** 1

## Plan validation: 20261212-011209-long-sprint-branches.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / would not work] Step 3 tells `sprintBranch()` to tell `git ls-remote --exit-code` exit 0 from exit 2 through `ctx.gitIn`. But `ctx.gitIn` gives back only `{ ok, out, err }`, with no exit code. — `apps/dashboard/server.mjs:288` (`gitIn = (...args) => worktrees.gitIn(...args)`), `apps/dashboard/routes/worktrees.mjs:125-129` (`resolve({ ok: !err, out, err })`). Only `gitRaw` gives `code` (`apps/dashboard/server.mjs:405-409`). — As written, "exit 2 → go on; else failed: cannot read origin" cannot be built. A missing branch (exit 2) and a network failure look the same, so every first run gives `failed: cannot read origin` and no branch gets made. The other way to read it, treating any failure as "missing", would push through a network error. — Fix: run `git ls-remote --heads origin refs/heads/<branch>` with no `--exit-code` through `gitIn`: `ok` with empty `out` → missing; `ok` with output → `exists`; not `ok` → `failed: cannot read origin`. Or use `ctx.gitRaw` and add `'gitRaw'` to `SPRINTS_NEEDS` and to the Wiring row.
- [Discrepancy / wrong output] Step 8 says `sprintBranchCmd` calls the route "through `refused(call(…))` and prints one line per repo … exits 1 when `ok` is false". `refused()` calls `fail()` (exit 1) on any `ok === false` before the caller can print anything, and it prints only `r.output || 'refused'`. — `apps/dashboard/bin/dash.mjs:176` (`const refused = (r) => { if (r && r.ok === false) fail(r.output || 'refused'); return r; }`), `:59`. The Contracts line gives `{ ok: false, branch, repos }` (no `output`) when one repo failed. — When one repo fails, `dash sprint-branch` prints only `dash: refused`. The conductor never sees which repo failed or why, but the step 7 intro text tells it to "put a failed repo into your owner message". The planned E2E case "with one failed repo it exits 1" still passes, so the test does not catch this. — Fix: call `refused()` only for the NOT_OWNER answer (the answer has `output` and no `repos`). For an answer with `repos`, print every repo line first, then `process.exit(1)` when `ok` is false. Make the E2E case check that the failed-repo run prints both repo lines, including `failed: <cause>`.

### Non-blocking concerns

- [Breaking changes incomplete] The plan says "Before this plan no sprint is long, so no existing plan changes". But 3d-1 (which this plan waits for) allows a plan with `- **Base**: sprint/<name>` and no long sprint: its own example is `sprint/conductor-next` made by hand (`.plans/20261207-205558-plan-base-drives-run.md:12`). After D4, `dash push`, `dash launch` and the go check refuse or hold such plans, including plans written between the two merges. — Suggestion: list this under Breaking changes and say what the owner does (add a long sprint file, or launch by hand).
- [Edge / start paths] D4 covers `dash push`, `dash launch` and the go check, but not the watcher's Waits-for start. `notNow()` calls `sprintHold()` only for go plans; a Waits-for plan gets only `sprintPaused()` (`apps/dashboard/features/watcher/watcher.mjs:215-223`). A Waits-for plan with `Sprint: demo` (long) and `Base: main` that reached origin by hand still starts on `main`, which D4's reason says must not happen. — Suggestion: also call `conductor.sprintBaseHold()` in the Waits-for branch of `notNow()` (and add a test), or name this path as out of scope with a reason.
- [Dashboard rule: 800-line files] `features/watcher/watcher-helpers.mjs` has 795 lines (`wc -l`). Step 10 adds about 1–2 lines. The E2E cases need a repo with `develop` as `BASE_BRANCH` and origin. A new helper for that in this file takes it over about 800 lines. — Suggestion: build the develop repo inside `watcher-sprints.test.mjs`, or name the split as an open item.
- [NEEDS scan] The `SPRINTS_NEEDS is complete` test finds keys with the regex `\bctx\.(\w+)` (`apps/dashboard/features/sprints/routes-sprints.test.mjs:94-97`). If `sprint-branch.mjs` destructures `ctx`, the scan misses those keys. — Suggestion: tell step 3 to write `ctx.<key>` (or extend the scan with the destructure regex of `routes-dash-push.test.mjs:28`).
- [Fixed texts] Step 3's 409 text `sprint <name> is <status>` prints `null` for a file with no good Status line. The sibling handlers use `(cur || 'without a good Status line')` (`apps/dashboard/features/sprints/routes.mjs:335,341`). They also lower-case the group (`String(b.group || '').toLowerCase()`, e.g. `:324`). — Suggestion: copy both into `sprintBranch()`.
- [Lock shape] Step 3 says "take the root lock with `busyOf` / `busySet`" but does not give the value. — Suggestion: name it as `conductorPush()` does: refuse when `held.push || held.pulls > 0`, set `{ ...held, push: true }`, and give back `{ ...now, push: false }` in the `finally` (`apps/dashboard/features/conductor/dash-push.mjs:80-83,176-179`).
- [Race] Between `ls-remote` (missing) and `git push origin <sha>:refs/heads/<branch>`, a person can create the branch. If that branch is an ancestor of `<sha>`, the push fast-forwards it, so "a branch that is on origin already stays as it is" breaks. — Suggestion: `git push --force-with-lease=refs/heads/<branch>: origin <sha>:refs/heads/<branch>` (an empty expected value means "must not exist"). Check it against the deny rule `Bash(git push --force*)` first: that rule covers only Bash calls of a session, not the server's `execFile`.
- [Text mismatch] D6 says the card shows `long · sprint/<name>`. Step 9, the page test and the browser test say `long: sprint/<name>`. — Suggestion: use one text.
- [Comment count] Step 4 says to update the header comment to "nine /api/sprint… rows". `routes.mjs` already has 9 rows (1 GET + 8 POST, `:539-562`), and the comment wrongly says "eight" (`:1-2`, `:25`). After this plan there are 10. — Suggestion: write "ten".
- [Parent plans] D4 also applies to a parent plan (`> **Master plan.**`). `conductorPush()` pushes parent plans with no log (`dash-push.mjs:119`), so a lead's parent plan with `Sprint: demo` and no `Base: sprint/demo` line gets a 409. — Suggestion: say whether a parent plan is exempt (it is never launched), or make the step 7 conductor text ask for the Base line in parent plans too.

### Edge cases the plan should address

- A group with no pipeline repo: `repos` is `[]` and the answer is `ok: true`, so the conductor sees "every repo says made or exists" and goes on. Return 409 (or `ok: false`) when no pipeline repo is in the group.
- A paused long sprint: the parent says "for a confirmed long sprint". Step 3 refuses everything that is not `active`, so a branch that failed before the owner paused cannot be retried until Resume. Accept `paused` too, or say why not.
- The kind changed with ✎ Edit while the sprint is active (long → short): the plans with `Base: sprint/<name>` are then all held by D4, and the branches stay. Say what the owner does.
- `git.staging` is `""` in real bootstrap files (`.claude/bootstrap.json:87`), and `bootstrap.json` can be missing or not JSON. The D3 check must compare only non-empty strings and treat a missing `git` object as "no deploy branch". Add one unit case for each.
- A repo whose base branch is not on origin (for example `develop` missing): the fetch fails and gives `failed: cannot fetch origin/develop`. Fine, but cover it, or say that the "origin path gone" case covers it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the `gitIn` exit code and the `refused()` behavior above)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the 3d-1 hand-made `sprint/<name>` plans are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered): `dashPushNow` → `features.conductor.push` (`server.mjs:504`, `conductor/index.mjs:10-11`), `conductorNow` → `features.conductor.main` (`server.mjs:513`), `features/conductor/routes.mjs` → sprints is already in `KNOWN_USES` (`test/features.test.mjs:179`), and the `sprints` FEATURES entry spreads the routes (`features/index.mjs:38`)
- [x] Scope stays inside the goal; no open decision is taken silently (3d-3 merge and 3d-4 merge-back are left out; 2A is followed)
- [x] Tests cover success / validation error / 401-403 (NOT_OWNER) / 404 per endpoint; no tenants
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; `git.prod` / `git.staging` come from the bootstrap contract row, `skills/bootstrap-project/references/contracts.md:213`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38,41`; no deny rule matches them)

```
Update the plan at .plans/20261212-011209-long-sprint-branches.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 3, do not depend on the exit code of `git ls-remote --exit-code`: ctx.gitIn gives only { ok, out, err }. Use `git ls-remote --heads origin refs/heads/<branch>` through gitIn (ok and empty out → missing; ok and output → exists; not ok → failed: cannot read origin), or switch to ctx.gitRaw and add 'gitRaw' to SPRINTS_NEEDS and to the Wiring row. (evidence: apps/dashboard/routes/worktrees.mjs:125-129, apps/dashboard/server.mjs:288, :405-409)
2. In Step 8, do not send the repos answer through refused(): it exits with "dash: refused" before any repo line prints. Call refused() only for the NOT_OWNER answer (it has `output`). For an answer with `repos`, print every repo line, then exit 1 when ok is false. Make the E2E case "with one failed repo it exits 1" also check that both repo lines are printed, including "failed: <cause>". (evidence: apps/dashboard/bin/dash.mjs:176, :59)

SHOULD FIX:
1. Under Breaking changes, list that plans with `- **Base**: sprint/<name>` and no long sprint (allowed by 3d-1, for example its hand-made sprint/conductor-next) are now refused by dash push and held by dash launch and the go check. Say what the owner does. (evidence: .plans/20261207-205558-plan-base-drives-run.md:12)
2. Also apply sprintBaseHold() in the Waits-for branch of notNow(), with a test, or name the Waits-for start path as out of scope with a reason. (evidence: apps/dashboard/features/watcher/watcher.mjs:215-223)
3. Say that the develop-base test repo is built inside watcher-sprints.test.mjs, not as a new helper in watcher-helpers.mjs (795 lines, rule: about 800). (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs)
4. In Step 3, say that sprint-branch.mjs reads the context as `ctx.<key>`, so the NEEDS scan finds the keys. (evidence: apps/dashboard/features/sprints/routes-sprints.test.mjs:94-97)
5. In Step 3, lower-case the group and use `(status || 'without a good Status line')` in the 409 text, as the sibling handlers do. (evidence: apps/dashboard/features/sprints/routes.mjs:324, :335, :341)
6. In Step 3, give the lock values: refuse when held.push || held.pulls > 0, set { ...held, push: true }, and in the finally set { ...now, push: false }. (evidence: apps/dashboard/features/conductor/dash-push.mjs:80-83, :176-179)
7. Make the branch push refuse a branch that appeared after the ls-remote check (for example with --force-with-lease=refs/heads/<branch>:), so an existing branch never moves. (evidence: Step 3, D2 "A branch that is on origin already stays as it is")
8. Use one card text: D6 says "long · sprint/<name>", but Step 9 and the tests say "long: sprint/<name>". (evidence: plan D6 vs Step 9)
9. In Step 4, change the comment to "ten /api/sprint… rows" (there are 9 today). (evidence: apps/dashboard/features/sprints/routes.mjs:1-2, :25, :539-562)
10. Say whether D4 applies to a parent plan (> **Master plan.**) that dash push takes with no log. (evidence: apps/dashboard/features/conductor/dash-push.mjs:119)

ADD THESE EDGE CASES:
- A group with no pipeline repo: 409, or ok: false, not an empty ok: true.
- A paused long sprint: allow a retry of sprint-branch, or say why it is refused.
- Kind changed from long to short with ✎ Edit during an active sprint: what happens to the plans with Base sprint/<name>.
- bootstrap.json missing, not JSON, or with "staging": "": the D3 check compares only non-empty strings. Add one unit case for each.
- Base branch missing on origin: failed: cannot fetch origin/<base>.

Do not change anything the validation did not flag.
```
