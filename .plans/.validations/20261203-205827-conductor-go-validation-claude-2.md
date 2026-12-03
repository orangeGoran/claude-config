**Validation round:** 2

## Plan validation: 20261203-205827-conductor-go.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: F1 (check-ignore + longer-name rule), F3 (sha256 record), F4 (D6b), F5 (redact), F6 (explicit `merge --ff-only origin/<base>`), F8 (git identity), F9 (`gp*` names), F10 (jump tests in `watcher.test.mjs`), F11, F12, F13, F14 (D16), F15, F16, F17 are in the plan and match the code. F2 kept as a limit (D4b), as the decision log says. Facts confirmed: `server.mjs:32` already imports `createHash` from `node:crypto`; `redact` is imported at `server.mjs:40` and catches `token=…` and `sk-…` (`watch.mjs:172-180`); `parseJumpLine` is imported at `server.mjs:55`; `fullState()` gives `bootstrap` (`''` or `boot.state`) and `bootstrapRun` per project (`server.mjs:719,723`), and `ledgerState()` maps `projs` from that state (`server.mjs:1723`); the upgrade status file writes `pr: { number, url }` (`skills/bootstrap-project/scripts/upgrade-run.mjs:258,265`); `saveGo()` is the temp-file-and-rename pattern (`server.mjs:6194-6199`); the template line (`AGENTS.md.tmpl:90`) and the root line (`AGENTS.md:74`) hold the quoted text; no test asserts "from an automated run" text; the conductor allow rule `Bash(node <repo>/apps/dashboard/dash.mjs:*)` (`server.mjs:5464`) covers the three new commands.

### Blocking issues

- [Edge case / wrong state] D4 does not say what happens when `git fetch origin <base>` fails. `conductorLaunch()` treats the fetch as best effort (`server.mjs:6347`: "a failed fetch keeps the last known origin"); if `conductorPush()` mirrors it, a network or auth failure gives: stale `origin/main` equals local `main` → the guard passes → the server commits → the push fails (same network) → D7 leaves the commit on local `main`. If the real origin moved in the meantime, local `main` has diverged, and every later `pullRoot()` after a merge fails (`server.mjs:2778-2790`, "Not pulled …") until the owner repairs the checkout by hand. A transient blip then strands a commit in the owner's checkout. — Fix: in D4, a failed fetch refuses before any commit: `{ ok: false, output: 'cannot fetch origin/<base>: <redacted reason>' }` (or 409), and add it to the "Refusals, no commit" test (for example an origin path that does not exist).

### Non-blocking concerns

- [Steps] Step 1 and step 7 are the same step (both map `ledgerState()` projects and both run the `grep -n "\.projects"` check). — Remove step 7 (or step 1) and renumber.
- [Tests] The unit test line says "Fails without step 7"; the intro change is step 10. — Change to "step 10".
- [Tests] The "Push fails" test cannot fail without `redact()`: a `pre-receive` hook's output reaches git's stderr as `remote: token=sk-test-0000`, and if `<reason>` is "the git error line" (as `pullRoot()` keeps only `fatal|error:` lines, `server.mjs:2786`), the token never gets into the output even with no redaction. — Say in D7 which stderr lines `<reason>` holds (for example the `remote:` and `error:`/`fatal:` lines, joined, then `redact()`, then cut to 300), and assert in the test that the output holds `[redacted]` as well as not holding `sk-test-0000`.
- [Tests] The `outdated` ledger line has no real test. The `upgdemo` fixture (`apps/dashboard/test/dashboard.test.mjs:4280`) has no `group`, so `/api/ledger` and `dash ledger` never see it; and `dash.mjs` has no exported formatter, so "the unit check of its formatting" does not exist (`dash.mjs` is a top-level-await CLI). — Either move the two new line builders into `conductor.mjs` as pure exported functions (`upgradeLine()`, `contractsLine()`, as `eventLine()` is shared today) with a unit test in `conductor.test.mjs`, or add `group` to a copy of the `upgdemo` registry entry. Drop the "else the implementer notes" escape.
- [Tests] "A project with no `bootstrap.json` prints no `upgrade` line" cannot fail without the feature (no feature also prints no line). Keep it only as a guard next to a test that does print a line.
- [Tests] The jump push tests run in the `subWorld()` web repo (`watcher.test.mjs:1525-1534`), which sets no git identity; the server commits under the throwaway HOME. The Tests preamble ("Each push repo sets user.name …") covers it only implicitly. — Name `subWorld` web repos in step 13 too.
- [Affected files] `conductor.test.mjs` is listed with "ledger lines", but steps 9/13 put the ledger line tests in `watcher.test.mjs`. — Align the two.
- [D4] When `git merge --ff-only origin/<base>` fails (for example an untracked local file that origin adds), the answer is `local <base> differs from origin/<base>`, which is misleading. — Give the failed fast-forward its own `{ ok: false, output: 'cannot fast-forward <base>: <redacted reason>' }`.
- [D5] The longer-name rule says `.plans/done/`; the registry can set `doneDir` (`server.mjs:252`). — Use `proj.doneDir` (the D4 guard fixes only `plansDir`).
- [D8] Say that the lock covers the fetch and fast-forward too, and that it is released in a `finally`, so a throw never leaves the root locked until restart.
- [D6] Say what `jumpConfirm()` does when the `jump-plans.json` write fails after the plan file is written: keep `{ ok: true }` (the plan then needs a log), and log the error with `redact()`. Today the plan does not say, and a throw would turn a written plan into a 500.

### Edge cases the plan should address

- Duplicate slugs (`dash push gp a a`) — dedupe before the file list, or the count and the body lines double.
- Fetch failure (blocking item above) — the most common real failure mode of a push from the main checkout.
- A repo with a `commit-msg` hook (commitlint `header-max-length` 100) and a long slug — `docs(plans): add <long-slug> plan` can pass 100 characters; the hook refuses and the answer is `not committed: …`. One sentence in D5 is enough (the conductor then reports it).
- A repo with a slow `pre-push` hook (a full test suite) — `gitIn()` kills git after 120 s (`server.mjs:2776`); the answer is D7's `not pushed`, with the commit kept. Say so in D7.
- The first bootstrap check still running (`bootstrapStatus()` gives null, `fullState()` gives `bootstrap: ''`) — the ledger shows no line yet; acceptable, worth one doc sentence.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (fetch failure; the `outdated` line; redaction assertion)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D4, make a failed `git fetch origin <base>` refuse before any commit (`{ ok: false, output: 'cannot fetch origin/<base>: <reason through redact()>' }`), unlike conductorLaunch(), which treats the fetch as best effort; add the case to the "Refusals, no commit" test (an origin path that does not exist; origin/main and local main unchanged afterwards). (evidence: apps/dashboard/server.mjs:6347, server.mjs:2778-2790)

SHOULD FIX:
1. Remove the duplicate ledgerState() step (steps 1 and 7 are the same) and renumber. (evidence: plan steps 1 and 7)
2. In the unit test line, change "Fails without step 7" to the intro step (step 10). (evidence: plan Tests, Unit tests)
3. In D7, say which stderr lines `<reason>` holds (the `remote:` and `error:`/`fatal:` lines, joined, then redact(), then cut to 300), and in the "Push fails" test also assert that the output holds `[redacted]`. (evidence: server.mjs:2786, apps/dashboard/watch.mjs:172-180)
4. Give the `outdated` ledger line a test that can fail: move the upgrade and contracts line builders into conductor.mjs as pure exported functions with a unit test in conductor.test.mjs, or register a grouped copy of the upgdemo fixture; drop the "else the implementer notes" escape. (evidence: apps/dashboard/test/dashboard.test.mjs:4280 has no group; apps/dashboard/dash.mjs exports nothing)
5. In step 13, set user.name / user.email in the subWorld web repo before a dash push. (evidence: apps/dashboard/test/watcher.test.mjs:1525-1534)
6. Align Affected files with the steps: the ledger line tests are in watcher.test.mjs (or in conductor.test.mjs, if item 4 moves the builders there).
7. In D4, give a failed `git merge --ff-only origin/<base>` its own answer (`cannot fast-forward <base>: <redacted reason>`), not "local <base> differs".
8. In D5, use proj.doneDir for the longer-name rule. (evidence: server.mjs:252)
9. In D8, say that the lock covers the fetch and the fast-forward and is released in a finally.
10. In D6, say that a failed jump-plans.json write keeps jumpConfirm()'s `{ ok: true }` answer and logs the error through redact().

ADD THESE EDGE CASES:
- Duplicate slugs in one dash push: dedupe first.
- A commit-msg hook (commitlint header-max-length) refuses a long `docs(plans): add <slug> plan` header: answer `not committed: …`.
- A slow pre-push hook hits gitIn()'s 120 s timeout: D7 `not pushed`, commit kept.
- The first bootstrap check still runs: the ledger shows no upgrade line yet.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
