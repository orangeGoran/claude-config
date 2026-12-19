**Validation round:** 2

## Plan validation: 20261219-121105-ab-leak-scan-quota-retry.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The leak-scan part (Steps 1 to 7) is correct and can be built as written. The Codex-only start-folder rule is narrow enough: it cannot clear a read of a neighbour stage, the sandbox root or a run. One blocking gap remains in the quota part. The test that the plan names as its guard ("a usage server that stops answering during the run does not stop it") does not go through runSession(). It goes through runB() in side-b.mjs, which has its own check during the run, and the plan does not change that check. With Step 8 alone, that test fails.

### Blocking issues

- [Breaking changes / Tests] runB() has its own check during the run, and the plan does not give it `tries: 1`. Evidence: `apps/ab-test/side-b.mjs:199-208` (`setInterval` → `const q = await quota({ port: env.DASH_PORT });` at :203, then `if (ended || stopReason) return;` at :204). runB() does not call runSession() (`grep -n runSession apps/ab-test/side-b.mjs` finds nothing). The test `apps/ab-test/test/ab-command.test.mjs:202-209` calls `s.runB([], { quotaEveryMs: 50 })`, so it goes through `main` → `runB`, not through runSession(). Plan Context line 20 and Breaking changes line 97 say this test passes because "its checks during the run stay one try each", but Step 9 changes only `session.mjs:55`. What happens after Step 8: the usage server answers the first request only (count 1 = the start check at side-b.mjs:135). The first check during the run gets a destroyed socket, so the default 4-try quotaCheck() waits 5 s. The fake session ends after 1 s, `ended` becomes true, :204 returns with no note, and the assert at ab-command.test.mjs:208 (`/^quota: no quota reading/`) fails. Also, a real B run gets the same retry loop during the run (the X-N2 lifetime problem of round 1, still open for B). Fix: add a step: `apps/ab-test/side-b.mjs` → runB(), the check during the run calls `quota({ port: env.DASH_PORT, tries: 1 })`; the start check at :135 stays as it is. Add side-b.mjs to Affected files. Correct Context line 20 and Breaking changes line 97: the existing test guards runB()'s check during the run, and the new session.test.mjs case guards runSession(). The edit is one line, far from the judge v3 hunk near `takeLock()` at side-b.mjs:143, so the overlap stays small. Optionally, add a side-b.test.mjs case with a recording quota fake, the same as the new session.test.mjs case.

### Non-blocking concerns

- [Step 3 / real paths] `parent = path.dirname(home)` is the path as given, but dotHit() and resolveReal() give real paths (`apps/ab-test/metrics.mjs:162-172`, :355). If the "below parent" check is a plain string prefix check, a sandbox under a symlinked folder never clears. The tests do not show this, because `folder()` in `apps/ab-test/test/ab-helpers.mjs:15` already gives a realpath. The failure is safe (the line stays a hit), but the fix never takes effect. Suggestion: compare against the pathForms() of the parent, as inTree() does for the trees (metrics.mjs:175-181, :338), and use the matching form for `existsSync`.
- [Step 3 / wording] "each collected path, resolved from `home`": a token can be resolved from a folder that a `cd` set earlier in the same command. Suggestion: collect the path that dotHit() resolved (from the current `st.cwd`). Also say that a hit with an unknown folder (`cwd === null`, metrics.mjs:354) has no path and is never cleared. Rule (a) already blocks most of these cases, but the plan should state it.
- [Tests / quota freshness] The clock test says "a `clock` that gives T for the first try and T + 30 s for the second". In Step 8, clock() is read only after a body is read, so the correct code calls clock() once. A sequence fake (first call T, second call T + 30 s) then gives T, the reading is fresh, and the test fails against correct code. Suggestion: let the fake fetchImpl set the clock value (T before the first fetch, T + 30 s before the second), and say that clock() is read only after an answer.
- [Tests / judge2 keep through main()] "count the fake runCodex calls": the judge2 tests in ab-command.test.mjs pass the fake `codex` binary through `variantIo()` (`apps/ab-test/test/ab-command.test.mjs:618-624`), not a runCodex fake. Suggestion: count `s.vbin.calls().filter((c) => c.engine === 'codex')`, as the variants test at :633 does, or pass a wrapping `deps.runCodex`.
- [Evidence] Not verified: that the narrowed rule clears every flagged line of the 4 Codex review stages. A read-only grep of their `metrics.json` shows `../change.patch` and `../plan.md` tokens (cleared by the rule). It also shows 3 lines that start with `nl -ba apps/...` and are cut at 200 characters, so their `..` token cannot be seen. Runbook step 2 detects a line that stays a hit, which is enough. Proof: the rescan output after the merge.
- [Consistency] Parent item 10 (`.plans/20261216-113912-pipeline-ab-test-parent.md:57`) says "over 35 s", and the plan says "at most about 75 s". This is only a wording difference.

### Edge cases the plan should address

- `ls ..` or `cd ..` alone, run by a Codex review from `code/`: from the stage folder this resolves to `reviews/` itself, which is not below the parent, so it stays a hit. The plan should say that this is intended (conservative) or clear it.
- A Codex review that runs before its neighbour stage exists: the live scan clears `../x-1-codex/...`, and a later rescan flags it. The read would have failed at that time, so this is harmless. One line in the docs paragraph would help to explain a rescan that differs.
- runB()'s retry during the run (blocking item above): a pending 35 s retry must not keep the harness process alive after a short session.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (leakNeedles metrics.mjs:192, simpleHit :381/:412, dotHit :347, leakScan :462, runReview variants.mjs:356/:388, runRecheck :695/:731, readonlySession :311 `cwd: stageDir` :322/:336, rescanRun side-b.mjs:278, ab.mjs rescan :303-326 and `no B runs` :313, quotaCheck quota.mjs:29, runSession session.mjs:26/:55, judge2 judge2.mjs:384, resultOf :314, requirementsIdOf :348, docs headings). The exception is the test attribution of Context line 20 (blocking item).
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done). runB()'s check during the run is missing.
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint; N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261219-121105-ab-leak-scan-quota-retry.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a step: apps/ab-test/side-b.mjs → runB(), the check during the run (the setInterval at side-b.mjs:199-208) calls quota({ port: env.DASH_PORT, tries: 1 }); the start check at side-b.mjs:135 stays quota({ port: env.DASH_PORT }). Add side-b.mjs to Affected files and to Breaking changes. Correct Context line 20 and Breaking changes line 97: the test "a usage server that stops answering during the run does not stop it" (ab-command.test.mjs:202-209) runs runB(), not runSession(), so it guards the side-b.mjs check; the new session.test.mjs case guards runSession(). (evidence: apps/ab-test/side-b.mjs:203-204; apps/ab-test/test/ab-command.test.mjs:205; grep finds no runSession in side-b.mjs)

SHOULD FIX:
1. Step 3: compare the collected paths against the pathForms() of the parent folder (real path forms, like inTree()), not the given string of path.dirname(home). (evidence: apps/ab-test/metrics.mjs:162-181, :338, :355)
2. Step 3: collect the path that dotHit() resolved from the current folder; say that a hit with an unknown folder (cwd null) is never cleared. (evidence: apps/ab-test/metrics.mjs:354)
3. Tests, quota freshness: let the fake fetchImpl set the clock value per try (T before try 1, T + 30 s before try 2), and say that clock() is read only after an answer, so the correct code does not fail the test. (evidence: plan Step 8 and the freshness test)
4. Tests, judge2 keep through main(): count the fake codex binary calls (s.vbin.calls()) or pass a wrapping deps.runCodex. (evidence: apps/ab-test/test/ab-command.test.mjs:618-624, :633)

ADD THESE EDGE CASES:
- `ls ..` or `cd ..` from code/ in a Codex review stays a hit (resolves to reviews/ itself); state that this is intended.
- A live scan before a neighbour stage exists can clear a line that a later rescan flags; one line in docs/ab-test.md.

Do not change anything the validation did not flag.
```
