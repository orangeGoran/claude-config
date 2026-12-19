**Validation round:** 1

## Plan validation: 20261219-121105-ab-leak-scan-quota-retry.md

**Verdict:** NEEDS REWORK

Short version: the references are accurate and the leak scan fix (`-lc` read as `-c`) is sound. Two blocking gaps remain. (1) The quota retry breaks an existing ab-command test that the plan does not list. (2) The new "start folder" rule hides a real read of a sibling review or recheck folder. It also loosens Claude stages, whose working folder the scan already knows.

### Blocking issues

- [Breaking changes / Tests] The quota retry breaks the existing test "a usage server that stops answering during the run does not stop it". Evidence: `apps/ab-test/test/ab-command.test.mjs:202-209`. That test uses the real quotaCheck (no `deps.quota`), runs with `quotaEveryMs: 50`, and the usage server drops the socket after the first answer (`ab-helpers.mjs:271`). After Step 8, the periodic check in runSession (`session.mjs:51-60`) waits 5 s before its second try. The fake session ends after about 1 s. `session.mjs:56` (`if (ended || stopReason) return;`) then drops the late answer. So the note `quota: no quota reading` is never written and the assert at `ab-command.test.mjs:208` fails. The 5 + 10 + 20 s timers also keep the test file alive for about 35 s. The plan's Breaking changes ("Tests that pass their own `quota` function do not change") misses this test. Why it breaks: the full suite in "How to verify" fails. Fix: the retry is useful only at the start check. In runSession, make the periodic check call `quota({ port, tries: 1 })`, because a missing reading there is only a note (MISSING_READING, `session.mjs:12`). A custom `quota` function ignores the extra field. Then add a session test that the periodic call passes `tries: 1`, and list `ab-command.test.mjs:202` in Breaking changes as "unchanged because the periodic check does not retry". Another fix is also acceptable if it keeps that test green and fast.

- [Edge cases / leak scan correctness] The start-folder rule (Decision 2, Step 3, Step 4) misses a real read of a sibling stage. Example: the Codex review `reviews/b-1-codex` runs `cat ../x-1-codex/answer.json`. From the stage folder (the session cwd, `variants.mjs:336`), this reads the parallel review `reviews/x-1-codex/answer.json`. From `code/`, the same text resolves to `reviews/b-1-codex/x-1-codex/answer.json`, inside the tree. The "every run hits" rule then says no hit. The "other run" needle does not catch it either, because it needs the text `reviews/` or `rechecks/` in front of the name (`metrics.mjs:222`). The same gap applies to `rechecks/<fix>-<engine>` (for example `../c1-1-claude/answer.json`). Also, stageNeedles() gives `starts` to every review and recheck stage, Claude stages included. A Claude stage's cwd is known: the session starts in `stageDir` (`variants.mjs:322`), and the scan follows its `cd` (`metrics.mjs:472-475`). So for Claude, the rule only adds false negatives. The Decision text "`../../x` from `code/` still leaves the stage folder and stays a hit" is true, but it does not cover the one-level `../<sibling>` case. Why it breaks: the leak result is the measurement this plan corrects, and a real cross-stage read would go unreported. Fix: (a) stageNeedles() gives `starts` only to a stage name that ends in `-codex`. (b) In Step 3, keep the hit when the run from `home` resolves into another stage folder or run folder of the sandbox: `reviews/<stage>`, `rechecks/<stage>` or `runs/<run>` that is not ownDir, or the sandbox root files. Use the same stage name pattern as `metrics.mjs:222`. (c) Add tests: a Codex review `cat ../x-1-codex/answer.json` is a hit, and a Claude review `cat ../plan.md` from the stage folder is a hit, as today.

### Non-blocking concerns

- [Estimates vs measurements] "a missing reading now takes up to 35 s" leaves out the per-try fetch timeout of 10 s (`quota.mjs:14`, `quota.mjs:33`). A dashboard that hangs (a timeout, not a refused connection) can take 4 × 10 s + 35 s = 75 s. Suggestion: state the worst case in Breaking changes, in the quotaCheck doc comment and in docs/ab-test.md "The quota stop", or lower the per-try timeout on retries.
- [Breaking changes] The quotaCheck consumer list misses judgeDiff() and confirmDefects() (`judge2.mjs:209`, `judge2.mjs:247`), runCodex() (`judge.mjs:359`), and runReview(), runFix() and runRecheck() (`variants.mjs:356`, `600`, `695`). None of them breaks, but the list should be complete.
- [Docs: current state only] The AGENTS.md Commands row "A/B test: re-measure the B runs" (`node apps/ab-test/ab.mjs rescan --ticket <n>`) becomes stale, because rescan now also rescans the experiment 2 stages. Suggestion: add AGENTS.md to Affected files and Step 11, and reword the row (for example "A/B test: re-measure the B runs and the experiment 2 stages").
- [References] Step 6 says "throw refuse with `missing` true", but `refuse` in `side-b.mjs:267` is not exported, and the `refuse` of `judge2.mjs:60` has no `missing`. Suggestion: tell the step to declare a local `refuse(msg, missing)` in rescan.mjs, the same as side-b.mjs:267, or to export the one in side-b.mjs. That second choice touches a file of the judge v3 plan.
- [Spec gap] In Step 7, the "before" suffix covers only `(before: leak suspected)`. Say the full rule: when `leakBefore.suspect !== leak.suspect`, add ` (before: leak suspected)` or ` (before: no leak)`, the same as the status line (`docs/ab-test.md:27`).
- [Spec gap] Step 6 reads `metrics.engine`. Stage metrics always carry it (`variants.mjs:194`), but say what an absent or unknown engine does. Suggestion: skip the stage like a missing file (`missing` true).
- [Step detail] Step 3 says "`dotHit(f, start, ctx)` for Read, Glob and Grep". For the Glob pattern, the base folder must also come from the start: `folderOf(inp.path, start)` when `path` is given (`metrics.mjs:480`).
- [Tests] The ab-command keep test says "the fake codex records no B call". The judge prompt is blind and names no variant (`judge2.mjs:35`), so a fake call cannot show which variant it is for. Suggestion: first run `judge2 --variants B` (this writes a real kept record with today's listId), then run `judge2` with no `--variants`, and assert one judge Codex call fewer than the number of variants with a result, or assert that `judge/v2/B.json` is unchanged.
- [Cost] The keep guard sits inside the variant loop, after makeRequirements() and after the control hidden run on the merge copy (`judge2.mjs:405-421`). A retry where every variant is kept still pays for the control run. Accept this and say so in the Decision, or skip the control run when every requested variant is kept.
- [Tests] Two metrics tests pass today, before any change: `/bin/zsh -lc 'cat ../../../ticket.json'` is a hit, and `zsh --check ../../../ticket.json` is a hit (wordHit checks the whole word today). Keep them, but mark them as guards, not as proof of the feature. The heredoc and review-stage "not a hit" cases are the ones that fail without Steps 1 and 3.
- [Estimates vs measurements] Context says "all 17 false lines" (Decision 1) and "about 10 stage starts" (Goal), but it gives no command that measured them. Only the "10 files" grep is shown.
- [Wiring] The Wiring note says "check in Step 6: `grep -n "apps/\*/test" package.json`", but Step 6 has no such check. The glob exists (`package.json:10`: `apps/*/test/*.test.mjs`), so this is only a text fix.

### Edge cases the plan should address

- A `variants` or `judge2` call holds the sandbox lock while `rescan` runs. The B loop or a stage then stops with exit 2 after some runs were already rewritten. Say that a partial rescan is safe to run again: `leakBefore` keeps the first old value.
- A stage folder with `metrics.json` but an empty or missing `codex.jsonl` or `log.jsonl` (for example `failed: setup`, `stopped: quota` before the spawn). Say whether this is "skipped (no log)" or "no leak".
- `rescan --target <key>`: Step 7 says it stays B only. Add a test or one line that shows how the branch skips the stage loop when `key` is set.
- A quota retry while the run gets SIGINT: the start check can now wait up to 75 s before the stage sees the signal. Say whether this is acceptable.
- keptJudgment() for A: `res.commit` is `ticket.merge` (`judge2.mjs:318`). Add one test row that A is kept too.
- The judge v3 plan replaces the result pick of the judge2() loop with resultRuns(). The keep guard "right after `if (!res)`" must move with it. The overlap note covers the file, but not this line.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (leakNeedles `metrics.mjs:192`, simpleHit `-c` loop `metrics.mjs:412`, leakScan `metrics.mjs:462`, runReview/runRecheck needle lines `variants.mjs:388`/`731`, rescanRun `side-b.mjs:278`, rescan branch `ab.mjs:303-326`, judge2 call `ab.mjs:299`, quotaCheck `quota.mjs:29`, judge2/resultOf/requirementsIdOf `judge2.mjs:384`/`314`/`348`, runSession `session.mjs:26`, docs sections in `docs/ab-test.md`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): misses `ab-command.test.mjs:202` and some quotaCheck consumers
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (parent item 10 names this plan; the roadmap and the parent list no open decision that this plan takes)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (CLI harness, no HTTP API)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up sandboxes, ticket 9001)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected: the AGENTS.md rescan row becomes stale
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; no deny rule matches). The full-suite command fails today because of blocking issue 1.

```
Update the plan at .plans/20261219-121105-ab-leak-scan-quota-retry.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the existing test "a usage server that stops answering during the run does not stop it" green and fast. Make the periodic quota check in runSession call quota({ port, tries: 1 }), so only the start check retries. Add a session test that the periodic call passes tries 1. List apps/ab-test/test/ab-command.test.mjs:202-209 in Breaking changes. (evidence: apps/ab-test/test/ab-command.test.mjs:202-209, apps/ab-test/session.mjs:51-60 and :56, apps/ab-test/test/ab-helpers.mjs:271)
2. Close the sibling-stage gap of the start-folder rule. (a) stageNeedles() gives `starts` only to a reviews/ or rechecks/ stage name that ends in -codex. (b) In leakScan(), keep the hit when the run from home resolves into another stage or run folder of the sandbox (reviews/<stage>, rechecks/<stage>, runs/<run> that is not ownDir) or the sandbox root. (c) Add tests: in a Codex review, `cat ../x-1-codex/answer.json` is a hit; in a Claude review, `cat ../plan.md` from the stage folder is still a hit. Update Decision 2 and docs Step 11 to match. (evidence: apps/ab-test/metrics.mjs:222, apps/ab-test/metrics.mjs:472-475, apps/ab-test/variants.mjs:322, apps/ab-test/variants.mjs:336)

SHOULD FIX:
1. State the worst-case quota wait with the 10 s fetch timeout (4 x 10 s + 35 s = 75 s) in Breaking changes, in the quotaCheck doc comment and in docs Step 11. (evidence: apps/ab-test/quota.mjs:14, :33)
2. Complete the quotaCheck consumer list: judgeDiff(), confirmDefects(), judge.mjs runCodex(), runReview(), runFix(), runRecheck(). (evidence: apps/ab-test/judge2.mjs:209, :247; apps/ab-test/judge.mjs:359; apps/ab-test/variants.mjs:356, :600, :695)
3. Add AGENTS.md to Affected files, and reword the Commands row "A/B test: re-measure the B runs" so that it also names the experiment 2 stages. (evidence: AGENTS.md Commands table)
4. In Step 6, say that rescan.mjs declares its own refuse(msg, missing), the same as side-b.mjs, because the side-b one is not exported. (evidence: apps/ab-test/side-b.mjs:267)
5. In Step 7, give the full before rule: add " (before: leak suspected)" or " (before: no leak)" when leakBefore.suspect differs from leak.suspect. (evidence: docs/ab-test.md:27)
6. In Step 6, define what a stage with no or an unknown metrics.engine does (skip it as missing). (evidence: apps/ab-test/variants.mjs:194)
7. In Step 3, say that the Glob pattern base of a start run is folderOf(inp.path, start). (evidence: apps/ab-test/metrics.mjs:480)
8. Make the ab-command keep test checkable: run `judge2 --variants B` first, then `judge2` with no --variants, and assert one judge Codex call fewer, or assert that judge/v2/B.json is unchanged. A blind judge call cannot show its variant. (evidence: apps/ab-test/judge2.mjs:35)
9. Say that a retry where every variant is kept still runs makeRequirements() and the control hidden run, or skip the control run when every requested variant is kept. (evidence: apps/ab-test/judge2.mjs:405-421)
10. Mark the two metrics tests that already pass today (`zsh -lc 'cat ../../../ticket.json'` and `zsh --check ...`) as guards. Add the command that counted the "17 false lines" and the "about 10" quota stops, or remove the numbers. Fix the Wiring note that points to a grep in Step 6. (evidence: apps/ab-test/metrics.mjs:359, :412; package.json:10)

ADD THESE EDGE CASES:
- A busy lock in the middle of a rescan (exit 2 after some runs were rewritten); a second rescan is safe because leakBefore keeps the first value.
- A stage with metrics.json but an empty or missing codex.jsonl or log.jsonl (failed: setup, stopped: quota before the spawn).
- rescan --target <key> skips the stage loop: show how, or test it.
- A SIGINT during the quota retry at a stage start (up to 75 s before the stage sees it).
- keptJudgment() for A (res.commit is ticket.merge).
- The keep guard moves with the result pick when the judge v3 plan replaces it with resultRuns().

Do not change anything the validation did not flag.
```
