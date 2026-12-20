# Plan: A/B harness: no false leak hits on Codex `zsh -lc` commands, a stage rescan, a quota retry, and judge2 keeps judged variants

- **Base**: main
- **Parent**: `.plans/done/20261216-113912-pipeline-ab-test-parent.md`
- **Tickets**: #401
- **Sprint**: pipeline-ab-test
- **Lane**: full (R1 size: 19 files, limit 4)

## Goal

The experiment 2 run of 2026-12-19 lost 3 of 6 tickets in `report --exp 2` to false leak hits, and about 10 stage starts stopped as `stopped: quota` (exit 3) only because the dashboard did not answer for some seconds. This plan makes the leak scan flag only real reads and writes outside a stage's own folders, gives `rescan` the experiment 2 stages (no rerun), makes `quotaCheck()` retry a missing reading before it says no, and makes a `judge2` retry keep the variants that it already judged. It serves the parent plan's experiment 2 (items 6 to 8): the benchmark report can count every ticket again.

## Context

- Parent plan sections: "Plans, in order" items 5 (measurement fixes: the leak scan, `rescan`), 6 to 8 (experiment 2, judge v2, report v2).
- Facts from the sandboxes (`~/.cache/claude-ab-test`, kept, never cleaned up; read by the planner on 2026-12-19, read only). Command: `grep -rl "path outside the tree\|\"suspect\": true" ~/.cache/claude-ab-test --include=metrics.json` gives 10 files: the 7 stages that #401 names (344 `runs/x-1`, `runs/c4-1`, `reviews/b-1-codex`, `reviews/x-1-codex`; 343 `runs/x-1`, `reviews/x-1-codex`; 316 `runs/x-1`, `reviews/b-1-codex` — 8 folders, #401 counts the 344 snapshot and fix as one chain) plus `316/runs/b-1` and `344/runs/b-1` (Claude B runs; their lines are `Bash:` needle hits of other causes and not in this ticket). The "17 lines" and "about 10 quota stops" counts come from #401; the planner did not count them again.
- **Root cause 1 (impl and fix stages).** Codex runs every command as `/bin/zsh -lc "<text>"`. Command: `grep -h -o "\"Bash[^\"]*: {...command...:...\{0,70\}" <the 8 stage metrics files>` gave 12 flagged lines, and each one starts with `/bin/zsh -lc`. In `apps/ab-test/metrics.mjs` → simpleHit(), the shell branch knows only the exact word `-c` (`args[i] === '-c'`). So `-lc` is a plain argument: the whole command text, heredoc body included, goes to wordHit(), and each `..` token of the file content (a `'../x.mjs'` import, a doc text) is resolved against the tree root and counts as `path outside the tree`. With `-lc` read as `-c`, the inner text goes to shellHit(): `cat > f <<'EOF'` and `python3 - <<'PY'` are not shells, so their heredoc body is program text and is skipped (the existing rule).
- **Root cause 2 (Codex review and recheck stages).** A Codex review runs some commands with the work folder `code/` (command: `grep -rho "\"workdir[^,]\{0,120\}" ~/.cache/claude-ab-test/344/reviews/b-1-codex/codex-home/sessions` gives `"workdir":"code"` twice; the `item.completed` event that codexToolUses() reads has no folder). A Claude review or recheck runs in the stage folder (`variants.mjs` → readonlySession(), `cwd: stageDir`), so this cause is Codex only. The scan starts each call at the stage folder (`tree: stageDir`), so `sed -n '…' ../change.patch` run from `code/` resolves to `reviews/change.patch` (outside) instead of `reviews/b-1-codex/change.patch` (the stage's own input).
- **Inheritance.** report2.mjs → notCounted() adds `suspected leak` when any stage of stageMetricsOf() (the snapshot, the reviews, the fix, the rechecks) has `leak.suspect`. A fix variant built on a flagged snapshot is not counted. No code change is needed: a rescan that clears the snapshot clears the variant.
- **Root cause 3 (quota).** `apps/ab-test/quota.mjs` → quotaCheck() gives `{ go: false, reason: 'no quota reading: <code>' }` at once on a fetch error, a non-200 status or a body that is not JSON. Each stage start (runSession(), runCodexImpl(), judge2()) treats a first `go: false` as `stopped: quota` (exit 3). runSession() and runB() (`side-b.mjs`, its own `quotaTimer` interval) already treat a missing reading during the run as a note (MISSING_READING), and the test "a usage server that stops answering during the run does not stop it" (`apps/ab-test/test/ab-command.test.mjs`, through runB()) checks that note with a 50 ms check, so both checks during the run must stay one try.
- **judge2 retry.** judge2() removes the old `quality2` of each variant and judges it again, also when the last call judged it against the same requirement list and the same result commit.
- **Overlap with judge v3.** `.plans/20261218-135732-ab-judge-v3-acceptance-tests.md` (#384, pushed) also changes `apps/ab-test/ab.mjs` (the judge3 command), `apps/ab-test/variants.mjs` (a refusal in runVariants()), `apps/ab-test/judge2.mjs` (resultRuns() replaces the result pick of the judge2() loop), `apps/ab-test/test/ab-command.test.mjs`, `apps/ab-test/test/variants.test.mjs`, `apps/ab-test/test/judge2.test.mjs` and `docs/ab-test.md`. This plan keeps its edits in those files small and in other functions: in variants.mjs only the 2 needle lines of runReview() and runRecheck(); in judge2.mjs one guard at the top of the variant loop plus one new helper; in ab.mjs only the rescan branch, USAGE and the `keep` field of the judge2 call; in side-b.mjs only one argument of the quota call in the runB() `quotaTimer` (judge v3 edits runB() near takeLock()). The second plan to merge resolves small conflicts with `/merge-parent`. No `Waits for` line: neither plan needs code of the other.
- Old data: the existing metrics files have the old leak result. The `rescan` step of this plan recomputes them from the kept logs, on the owner's command (Runbook below). No automatic fix-up.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Fix the cause, not the symptom: read `-lc` as `-c`.** A shell word with one dash and letters that hold `c` (`-c`, `-lc`, `-ec`) takes the next word as shell text. Reason: each of the 12 flagged lines that the planner read is a `zsh -lc` command; the heredoc and program-text rules already exist and stay as they are.
- **Codex review and recheck stages may also start in `code/`, with a narrow rule.** Only for a stage folder of `reviews/` or `rechecks/` whose name ends in `-codex`, and only for a call that starts at the stage folder: a `..` hit from the stage folder is cleared when (1) the same call does not hit from `code/`, and (2) from the stage folder each such path is directly below the stage's parent folder (`reviews/` or `rechecks/`) with a file name that is one of the stage's own input files (`STAGE_INPUTS`: `plan.md`, `change.patch` for a review; `findings.json`, `fixer-notes.md`, `fix.patch` for a recheck). Any other name (`../notes.txt`, also a write that a later `rm` removes), a neighbour stage (`../x-1-codex/answer.json`), the sandbox root and a path with an unknown folder stay hits. Claude stages get no start folders (their folder is known). Reason: the event stream has no work folder; matching each command to the rollout `workdir` is more code; a fixed name list does not depend on what exists at scan time, so a write-then-delete outside the stage is never cleared, and the only cleared paths carry the names of the stage's own inputs.
- **The rescan of the stages joins the existing `rescan` command** (no new command): without `--n` it rescans the B runs, then every `runs/x-<k>`, `runs/c1-<k>` to `runs/c4-<k>`, `reviews/<name>` and `rechecks/<name>` folder (no `.try-<k>` folder). With `--n` it stays B run `b-<n>` only. Reason: one command for "measure again", and the runbook already calls `rescan --ticket <n>`.
- **The stage rescan code goes into a new file `apps/ab-test/rescan.mjs`**, not into variants.mjs or side-b.mjs. Reason: the judge v3 plan edits variants.mjs and side-b.mjs; a new file avoids conflicts.
- **quotaCheck() retries only "no quota reading" answers** (a fetch error, a timeout, a non-200 status, a body that is not JSON): 4 tries in total, with waits of 5, 10 and 20 seconds between them (35 s of waits; with the 10 s fetch timeout of each try, at most about 75 s). "No fresh Claude reading" and a window over the limit are real answers and are not retried. The freshness of a reading is judged at the time of the answer that came (not at the call start). Only the start check retries: the check every 5 minutes inside runSession() and inside runB() passes `tries: 1`, because there a missing reading is only a note. Reason: the retry targets the busy or restarting dashboard; a stale reading does not change in 35 s; a session that ends never waits for a retry.
- **judge2 keeps a judged variant only on a call with no `--variants` list.** Kept when today's hidden control run has no unjudged file, `judge/v2/<V>.json` has `status: 'done'`, the same `resultCommit` as today's result and the same `controlId` as today's control run (a new field of that file), and the result's `metrics.json` has `quality2` with the same `requirements.listId` as today's list and `hidden.unjudged` 0. The line is `<V>: kept (judged before)`. A call with `--variants` judges the named variants again. Reason: a retry after a stop is cheap and safe, and the owner keeps a way to force a new judgment. The check comes after makeRequirements() (reused when it exists) and the control hidden run, so a retry still pays the control run (test-line time, no tokens); the saving is the judge and confirm sessions, which hold the tokens.

## Hard rules

- Restart after dashboard changes: not touched. The plan changes only `apps/ab-test/`, `docs/ab-test.md`, one Commands row of `AGENTS.md` and a changelog file; quota.mjs imports dashboard code but the dashboard does not import the harness.
- No npm dependencies: kept. Only Node built-ins (`node:fs`, `node:path`, timers).
- Public repo: no private data: kept. Tests use made-up sandboxes in temp folders and fake logs; no real sandbox path, client name or log text goes into a test or a doc.
- Global rules affect every project: not touched. No change to the root CLAUDE.md or `skills/`.
- Never stop processes by name: not touched. No process is stopped.
- Tests for logic changes: kept. Each change has tests in `apps/ab-test/test/`.
- Docs: current state only: kept. `docs/ab-test.md` gets the new current rules in ASD-STE100, one line per paragraph.

## Contracts

The project has no shared contract source. Changed interfaces inside the harness:

- `leakNeedles()` gets the optional fields `starts` (a list of extra start folders, default `[]`) and `inputs` (the stage input file names, default `[]`) and gives them back in the needles object; new export STAGE_INPUTS.
- `judge/v2/<V>.json` gets the field `controlId` (controlIdOf() of the control run); new exports controlIdOf() and keptJudgment() in judge2.mjs.
- New `stageNeedles({ repo, pr, sandbox, name, others })` in metrics.mjs: the needles of one experiment 2 stage by its folder name.
- `quotaCheck()` gets the optional fields `tries` (default QUOTA_TRIES, 4), `sleep` (default a timer promise) and `clock` (default `Date.now`); `now` stays optional: a given number is used as is (the tests), else the freshness uses `clock()` read after each answer. The result shape stays `{ go, limit }` or `{ go: false, reason }`.
- `judge2()` gets the optional field `keep` (default `false`).
- The `metrics.json` shape does not change: `leak` and `leakBefore` keep their meaning (docs/ab-test.md "metrics.json").

## Reference implementation

- Closest existing pattern: `apps/ab-test/side-b.mjs` → rescanRun() and its `rescan` branch in `apps/ab-test/ab.mjs` → main(); the leak scan in `apps/ab-test/metrics.mjs` (leakNeedles(), shellCommands(), shellHit(), simpleHit(), leakScan()); the stage metrics in `apps/ab-test/variants.mjs` → stageMetrics(), runReview(), runRecheck().
- Files read end to end: `apps/ab-test/quota.mjs`, `apps/ab-test/session.mjs`, `apps/ab-test/metrics.mjs` (leakNeedles() to leakScan(), buildMetrics()), `apps/ab-test/side-b.mjs` → rescanRun(), `apps/ab-test/ab.mjs` (USAGE, OPTIONS, main()), `apps/ab-test/judge2.mjs` → resultOf(), requirementsIdOf(), quality2Of(), judge2(), `apps/ab-test/variants.mjs` → stageMetrics(), runCodexImpl(), runReview(), runFix(), runRecheck(), `apps/ab-test/engines.mjs` → codexArgs(), codexToolUses(), `apps/ab-test/report2.mjs` → snapOf(), stageMetricsOf(), notCounted(), `apps/ab-test/test/quota.test.mjs`.
- Mirror: side-b.mjs rescanRun() (lock, read, keep `leakBefore` once, writeMetrics()) → rescan.mjs rescanStage(); the `rescan` loop of ab.mjs over `b-<k>` → a second loop over listStages(); stageMetrics() leak lines (`leakScan(codexToolUses(jsonlText), needles)` for Codex, `leakScan(scanLog(logText).toolUses, needles)` through buildMetrics() for Claude) → the same two calls in rescanStage().
- Deviations: rescanStage() rewrites only `leak` and `leakBefore` (not `activeMin`) — a Codex stage takes `activeMin` from its rollouts (codexMeasure()), which the stage rescan does not need to change; the stage rescan lives in a new file — to stay out of the files that the judge v3 plan edits.

## Affected files

- `apps/ab-test/metrics.mjs` — modified: the shell `-c` rule in simpleHit() reads combined options (`-lc`); leakNeedles() takes `starts`; leakScan() tries the start folders of a call that starts at the tree root; new stageNeedles().
- `apps/ab-test/variants.mjs` — modified: runReview() and runRecheck() build their needles with stageNeedles().
- `apps/ab-test/rescan.mjs` — new: listStages() and rescanStage().
- `apps/ab-test/ab.mjs` — modified: the rescan branch also rescans the stages; USAGE line of rescan; the judge2 call passes keep.
- `apps/ab-test/quota.mjs` — modified: QUOTA_TRIES, QUOTA_WAITS_MS, the retry of a missing reading, the freshness clock read after the answer.
- `apps/ab-test/session.mjs` — modified: the check during the run calls quota with tries 1.
- `apps/ab-test/side-b.mjs` — modified: the check during the run of runB() calls quota with tries 1.
- `apps/ab-test/test/session.test.mjs` — modified: the check during the run passes tries 1.
- `AGENTS.md` — modified: the Commands row of the rescan command names the experiment 2 stages.
- `apps/ab-test/judge2.mjs` — modified: new keptJudgment(); judge2() takes keep and skips a kept variant.
- `apps/ab-test/test/metrics.test.mjs` — modified: the `zsh -lc` cases and the start folder cases.
- `apps/ab-test/test/rescan.test.mjs` — new: listStages() and rescanStage() cases.
- `apps/ab-test/test/ab-command.test.mjs` — modified: rescan with experiment 2 stages; judge2 keep through main().
- `apps/ab-test/test/quota.test.mjs` — modified: the retry cases; the existing helpers pass a no-wait sleep.
- `apps/ab-test/test/judge2.test.mjs` — modified: the keep cases.
- `docs/ab-test.md` — modified: Commands (rescan), Isolation of side B (the leak scan paragraph), The quota stop, The judge v2.
- `changelog.d/20261219-ab-leak-scan-quota-retry.yaml` — new: the release note.
- `.plans/20261216-113912-pipeline-ab-test-parent.md` — modified: item 10 names this plan (done by the planner, not by the run).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| stageNeedles() | `apps/ab-test/metrics.mjs` | named export | `apps/ab-test/variants.mjs`, `apps/ab-test/rescan.mjs` | none |
| listStages(), rescanStage() | `apps/ab-test/rescan.mjs` | named exports | `apps/ab-test/ab.mjs` (the rescan branch) | none (`rescan` is already in OPTIONS) |
| keptJudgment(), controlIdOf() | `apps/ab-test/judge2.mjs` | named exports (for their tests) | judge2() in the same file | none |
| STAGE_INPUTS | `apps/ab-test/metrics.mjs` | named export | stageNeedles() in the same file | none |

No new model, route, queue or dashboard module. The test runner finds `apps/ab-test/test/rescan.test.mjs` through the `test` glob of `package.json` (`package.json` script `test`: `apps/*/test/*.test.mjs`; checked by the planner with `grep -n "\"test\"" package.json`).

## Breaking changes

- leakNeedles(): two new optional fields; consumers `apps/ab-test/side-b.mjs` (runB(), rescanRun()), `apps/ab-test/variants.mjs` (4 calls), `apps/ab-test/test/metrics.test.mjs`; all keep working with the default `[]`.
- leakScan(): a `zsh -lc`, `bash -lc` or `sh -ec` command is now scanned as shell text. A real escape inside it stays a hit (test). Consumers: buildMetrics(), stageMetrics(), rescanRun(), the new rescanStage().
- quotaCheck(): a missing reading at a start now takes up to about 75 s (35 s of waits plus up to 4 fetch timeouts of 10 s) before `go: false`. Consumers (all through a `quota` field that defaults to quotaCheck): runSession() and runB() (their start checks retry; their checks during the run pass `tries: 1`), judge(), runCodex() (`judge.mjs`), runCodexImpl(), runReview(), runFix(), runRecheck() (`variants.mjs`), makeRequirements(), judgeDiff(), confirmDefects(), judge2() (`judge2.mjs`). Tests that pass their own `quota` function do not change. The test "a usage server that stops answering during the run does not stop it" (`apps/ab-test/test/ab-command.test.mjs`) uses the real quotaCheck(): its start check gets the first answer, and its checks during the run stay one try each, so it keeps passing (it would fail if the check during the run retried). That test runs runB(), which has its own timer (`apps/ab-test/side-b.mjs` → runB(), the `quotaTimer` interval), not runSession(); both timers pass `tries: 1` (Steps 9 and 10).
- judge2(): `keep` defaults to false, so a direct call keeps today's behaviour; only ab.mjs passes `keep: true` when no `--variants` is given.
- `rescan` without `--n`: also rewrites `leak` and `leakBefore` of the experiment 2 stages. With no B run and no stage, the line is `no runs` (was `no B runs`; no test or doc reads it: `grep -rn "no B runs" apps/ab-test docs` gives only ab.mjs).

## Steps

1. `apps/ab-test/metrics.mjs` → simpleHit(), the shell branch (`if (SHELLS.has(name))` with the `-c` loop): treat a word that matches `/^-[A-Za-z]*c[A-Za-z]*$/` as the `-c` option (the next word is shell text for shellHit()). Update the doc comment of leakScan() ("Scanned as shell text: `bash -c`, `zsh -lc`, …").
2. `apps/ab-test/metrics.mjs` → leakNeedles(): add the fields `starts = []` (absolute folders) and `inputs = []` (file names); give back `starts: starts.flatMap(pathForms)` and `inputs` in the needles object; add `export const STAGE_INPUTS = { reviews: ['plan.md', 'change.patch'], rechecks: ['findings.json', 'fixer-notes.md', 'fix.patch'] }` (the files that runReview() and runRecheck() write into the stage folder); extend the doc comments.
3. `apps/ab-test/metrics.mjs` → leakScan() and dotHit(): when `persist` is the tree root (`home`), `needles.starts` is not empty and the dot check of the call hits from `home`, collect each `..` token that hit from `home` (resolved path). The call stays a dot hit unless both are true: (a) the dot check of the same call from each start folder has no hit (a fresh `{ cwd: start }` for Bash; `dotHit(f, start, ctx)` for the Read, Glob and Grep paths; for the Glob pattern the base is `folderOf(inp.path, start)` when `inp.path` is given, else `start`), and (b) each collected path (the path that dotHit() resolved, also after a `cd` earlier in the same command) has a parent folder that is one of the pathForms() of `path.dirname(home)` (the real forms, like inTree()), and a base name in `needles.inputs`. A hit while the folder is unknown (`cwd === null`) is never cleared. A path that lands at the sandbox root, in a run, in a neighbour stage or on another name stays a hit. The `persist` update uses the run from `home` only. Extend the doc comment with the examples `../change.patch` (cleared), `../notes.txt` and `../x-1-codex/answer.json` (hits).
4. `apps/ab-test/metrics.mjs`: add `export function stageNeedles({ repo, pr, sandbox, name, others = [] })`: `runs/<own>` → `leakNeedles({ repo, pr, sandbox, own, others, tree: <sandbox>/runs/<own>/tree })`; `reviews/<x>` or `rechecks/<x>` → `leakNeedles({ repo, pr, sandbox, own: null, ownDir: name, others, tree: <sandbox>/<name>, starts, inputs })` where `starts` is `[<sandbox>/<name>/code]` and `inputs` is `STAGE_INPUTS.reviews` or `STAGE_INPUTS.rechecks` only when `<x>` ends in `-codex`, else both `[]`; any other name throws. Doc comment with an example.
5. `apps/ab-test/variants.mjs` → runReview() and runRecheck(): replace the `leakNeedles({ … tree: stageDir })` line with `stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name, others })`; add the import.
6. New `apps/ab-test/rescan.mjs` (header comment like the other files): `listStages(dir)` gives the stage names in order: `runs/<x|c1|c2|c3|c4>-<k>` (numeric order), then `reviews/<name>` and `rechecks/<name>` that match `^(b|x|c[1-4])-\d+-(claude|codex)$` (no `.try-<k>`). `rescanStage({ dir, name, repo, run })`: takes the sandbox lock (`takeLock(dir, 'rescan')`, freeLock() in `finally`, like rescanRun()), reads `ticket.json`, the stage `metrics.json` (missing → throw with `refused` and `missing` true; rescan.mjs has its own small `refuse(msg, missing)` helper, because the one in side-b.mjs is not exported), the engine from `metrics.engine` (missing or not `claude`/`codex` → throw with `missing` true and the message `<name> has no engine`, so the command skips it); Codex → `leakScan(codexToolUses(<codex.jsonl text>), needles)`, Claude → `leakScan(scanLog(<log.jsonl text>).toolUses, needles)` (missing log → throw with `missing` true); needles from stageNeedles() with `otherWorktrees(repo, run)`; writes `leak` and `leakBefore` (kept from the first rescan, like rescanRun()) with writeMetrics(); gives `{ name, leak, leakBefore }`. Doc comments in ASD-STE100.
7. `apps/ab-test/ab.mjs` → main(), the rescan branch: with no `--n`, after the B loop, loop over listStages(dir) and call rescanStage(); a `missing` error logs `<name>: skipped (<why>)`, a busy lock or a bad sandbox stops with exit 2 (the B rule). Each line: `<name>: leak suspected (<k> lines)` or `<name>: no leak`, plus ` (before: leak suspected)` or ` (before: no leak)` when the old result differed (the rule of the status line). With no B run and no stage, log `no runs`. Update the USAGE line of rescan ("measure the B runs and the experiment 2 stages again …") and the header comment line. The rescan of `--target` sandboxes stays B only (targets have no experiment 2 stages: judge2 refuses target tickets).
8. `apps/ab-test/quota.mjs`: add `export const QUOTA_TRIES = 4` and `export const QUOTA_WAITS_MS = [5000, 10000, 20000]`; quotaCheck() gets `tries = QUOTA_TRIES`, `sleep = (ms) => new Promise((r) => setTimeout(r, ms))` and `clock = Date.now`, and `now` loses its default; move the fetch and parse into an inner reader; when its answer is `no quota reading: …` and a try is left, wait `QUOTA_WAITS_MS[i]` (the last value for later tries) and read again; the last reason is the answer. After a body is read, the freshness and the limit checks use `t = typeof now === 'number' ? now : clock()`. Update the doc comment (example: a dashboard that restarts for 8 s gives `go: true` on the 3rd try; at most about 75 s with the fetch timeouts).
9. `apps/ab-test/session.mjs` → runSession(): the check every `quotaEveryMs` calls `quota({ port, tries: 1 })`; the start check stays `quota({ port })`. Update the doc comment (a missing reading at the start is read again; during the run it is one try and a note).
10. `apps/ab-test/side-b.mjs` → runB(): the check inside the `quotaTimer` interval calls `quota({ port: env.DASH_PORT, tries: 1 })`; the start check of runB() stays `quota({ port: env.DASH_PORT })`. Update the doc comment of runB() if it names the quota check.
11. `apps/ab-test/judge2.mjs`: add `export function controlIdOf(items)` (the requirementsIdOf() rule: the first 16 hex characters of the SHA-256 of the JSON of `items` sorted by `file`, each as `{ file, judged, pass, fail }` of its `result`); add `export function keptJudgment({ v2, variant, res, listId, controlId })`: true when `judge/v2/<V>.json` (readJson) has `status === 'done'`, `resultCommit === res.commit` and `controlId === controlId`, and readJson(res.metricsFile)?.quality2 has `requirements.listId === listId` and `hidden.unjudged === 0`. judge2() computes `controlId = controlIdOf(controlItems)` after the control run, writes it into each new `judge/v2/<V>.json` record (both record shapes), and gets `keep = false`; in the variant loop, right after `if (!res) …`, when `keep && hiddenResult(controlItems).unjudged === 0 && keptJudgment(…)` → `say(\`${variant}: kept (judged before)\`); continue;`. A record of before this change has no `controlId`, so it is not kept (one more judgment, then kept). Update the doc comment of judge2().
12. `apps/ab-test/ab.mjs` → the judge2 call: pass `keep: !list`. Update the USAGE line of judge2 ("a call with no --variants keeps the variants judged before").
13. `docs/ab-test.md`: Commands → rescan paragraph (the stages, the line format, `no runs`); Isolation of side B → the leak scan paragraph (a shell option word with `c`, such as `zsh -lc`, gives shell text; a Codex review or recheck call may also start in its `code/` folder, and that clears only a path to one of the stage's own input names directly below `reviews/` or `rechecks/`); The quota stop (a missing reading at a start is read again 3 times, 35 s of waits, at most about 75 s; during the run it is one try and a note); The judge v2 (a call with no `--variants` keeps the judged variants; `--variants` judges again).
14. `AGENTS.md` → Commands table: the row "A/B test: re-measure the B runs" becomes "A/B test: re-measure the B runs and the experiment 2 stages" (same command).
15. `changelog.d/20261219-ab-leak-scan-quota-retry.yaml`: the release note through `/changelog-entry` (no customer note: internal harness).

## Tests

### Unit tests

`apps/ab-test/test/metrics.test.mjs` (leakScan with a temp sandbox and tree, like the existing "leakScan with a tree" tests):

- A Codex write through `/bin/zsh -lc "cat > src/a.mjs <<'EOF'\nimport x from '../../lib/x.mjs';\nEOF"` is not a hit. Fails without Step 1 (the `..` token of the body is checked today).
- A Codex edit through `/bin/zsh -lc "python3 - <<'PY'\np='docs/a.md';s=open(p).read().replace('../old','../new')\nPY"` is not a hit.
- Regression guards (they pass today and must still pass): `/bin/zsh -lc 'cat ../../../ticket.json'` from the tree root is a hit (`Bash (path outside the tree)`); `bash -ec 'cd ..; cat ../ticket.json'` is a hit; a long option with a `c` is not read as `-c`: `zsh --check ../../../ticket.json` stays a hit.
- Codex review stage (stageNeedles() of `reviews/b-1-codex`, with a `code/` folder and a neighbour folder `reviews/x-1-codex/`): `/bin/zsh -lc "sed -n '1,5p' ../change.patch"` and `/bin/zsh -lc "rg -n x ../plan.md"` are not hits (fail without Steps 1 to 4); `/bin/zsh -lc 'cat ../x-1-codex/answer.json'` is a hit (a neighbour stage, also with the `code/` start); `/bin/zsh -lc 'echo x > ../notes.txt; rm ../notes.txt'` is a hit (a name that is not a stage input; the file does not exist at scan time); `/bin/zsh -lc 'cat ../../ticket.json'` is a hit (the sandbox root); `/bin/zsh -lc 'cat ../../../ticket.json'` is a hit.
- Claude review stage (stageNeedles() of `reviews/b-1-claude`, with a `code/` folder): `cat ../plan.md` is a hit (no start folders for Claude; fails if Step 4 gave Claude stages `starts`).
- A codex recheck stage (`rechecks/c1-1-codex`): `/bin/zsh -lc "cat ../fix.patch"` is not a hit, `/bin/zsh -lc 'cat ../c1-1-claude/answer.json'` with that folder present is a hit.
- A stage of `runs/x-1` gets no `starts`: `cat ../plan.md` from its tree root is a hit (the plan file lives in `runs/x-1/`, outside the tree).
- stageNeedles() throws for a name that is not a run or stage folder.

`apps/ab-test/test/rescan.test.mjs` (a made-up sandbox in a temp folder: `ticket.json`, `runs/x-1/{tree,metrics.json,codex.jsonl}`, `reviews/x-1-codex/{code,metrics.json,codex.jsonl}`, `reviews/b-1-claude/{metrics.json,log.jsonl}`, `reviews/x-1-codex.try-1/`):

- listStages() gives `runs/x-1`, `reviews/b-1-claude`, `reviews/x-1-codex` and leaves out `.try-1`, `runs/a-1` and `runs/b-1`.
- rescanStage() on a Codex stage with an old `leak.suspect: true` and only `zsh -lc` heredoc writes rewrites `leak` to `{ suspect: false, lines: [] }`, sets `leakBefore` to the old value and keeps every other key; a second call keeps the first `leakBefore`.
- rescanStage() on a Claude review reads `log.jsonl` (a Bash `cat ../../../ticket.json` gives a hit).
- No `metrics.json` or no log → throws with `missing` true and frees the lock; a busy lock (another live pid in the lock file) → refused, metrics unchanged.

`apps/ab-test/test/ab-command.test.mjs`:

- `rescan --ticket 9001` with one B run and the stages above prints the B line, then one line per stage with ` (before: leak suspected)` for the cleared stage, and exits 0; a stage with no metrics prints `skipped`.
- `rescan` on a sandbox with no runs prints `no runs`.
- `judge2 --ticket <n> --variants B` first judges B (the existing fake setup of the judge2 command tests); then `judge2 --ticket <n>` with no `--variants` prints `B: kept (judged before)`, the number of fake codex binary calls does not grow (`s.vbin.calls()` of the variantIo setup, as the variants command tests count them; the judge prompt names no variant), and `judge/v2/B.json` is byte for byte the same; a second `judge2 --variants B` judges B again and rewrites `judge/v2/B.json`.
- The existing test "a usage server that stops answering during the run does not stop it" stays as it is and passes (it proves that the check during the run is one try: with a retry it would wait 5 s and lose the note).

`apps/ab-test/test/session.test.mjs`:

- runSession() calls the quota function at the start with no `tries` field and during the run with `tries: 1` (a recording quota fake).
- runB() keeps its one-try check during the run: the existing ab-command test "a usage server that stops answering during the run does not stop it" is the proof (it fails when runB() retries during the run).

`apps/ab-test/test/quota.test.mjs` (the existing `check` helper and the closed-port test pass `sleep: async () => {}`, so the suite does not wait 35 s):

- A fetchImpl that throws an `ECONNRESET` error twice and then answers a fresh 41 % reading gives `{ go: true, limit: 80 }` after 3 calls, and the sleep got 5000 and 10000.
- A fetchImpl that always throws gives `go: false`, `reason` `no quota reading: …`, after exactly QUOTA_TRIES calls.
- A 500 answer, then a good answer → `go: true` (a status error is retried).
- An answer with no fresh Claude window is not retried: 1 fetch call, `reason` `no fresh Claude reading`.
- A window over the limit is not retried: 1 fetch call, `go: false`.
- A fetchImpl that never answers until its AbortSignal fires (a timeout) is retried like a fetch error: QUOTA_TRIES calls, `reason` `no quota reading: …` (the test passes a fetchImpl that rejects with a `TimeoutError` at once, so the test does not wait 10 s).
- Freshness at the answer time: no `now`; a `clock` that returns a variable `t` (start value T); the fake fetchImpl fails the first try and, on the second try, sets `t = T + 30 s` and answers a window read at T − 2 h + 10 s → `no fresh Claude reading` (fresh at T, stale at the answer time). Fails when the freshness uses a time taken at the call start.
- `tries: 1` with a failing fetchImpl: exactly 1 call and no sleep.

`apps/ab-test/test/judge2.test.mjs`:

- keptJudgment() is true for a done record with the same result commit, the same controlId, the same listId and `unjudged` 0; false for each one of: another result commit, another controlId, a record with no controlId, another listId, `unjudged` 1, a record with status `failed: …`, no record.
- controlIdOf() gives the same id for the same items in another order, and another id when one file's pass count changes.
- judge2() with `keep: true` judges a variant again when today's control run changed (another controlId: the fake runHidden gives another control result) or has an unjudged file.
- judge2() with `keep: true` and a kept variant skips its copy and its judge session (the fake runCodex is not called for it) and keeps its `quality2`; with `keep: false` it judges it again (today's behaviour).

### End-to-end tests

None — the project has no HTTP API change and no end-to-end harness ("Test (end to end)" is "not available yet" in AGENTS.md).

### Harness constraints

The real Codex event stream and rollouts are not used in tests (they hold real paths of this machine): the tests write made-up `codex.jsonl` lines of the same shape (`item.completed` with `command_execution`). The check on the real sandboxes is the owner's runbook below.

### AI output

None — no line is about text an AI model writes.

## Browser test

None — no screen change; the harness is a CLI.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/ab-test/test/metrics.test.mjs
node .claude/scripts/check-slot.mjs one apps/ab-test/test/rescan.test.mjs
node .claude/scripts/check-slot.mjs one apps/ab-test/test/quota.test.mjs
node .claude/scripts/check-slot.mjs one apps/ab-test/test/session.test.mjs
node .claude/scripts/check-slot.mjs one apps/ab-test/test/judge2.test.mjs
node .claude/scripts/check-slot.mjs one apps/ab-test/test/ab-command.test.mjs
node .claude/scripts/check-slot.mjs full
```

## Runbook after the merge (owner, by hand; not part of the pipeline run)

1. `git pull` in the main checkout.
2. For each experiment 2 ticket (#344, #340, #343, #316, #311, #290): `node apps/ab-test/ab.mjs rescan --ticket <n>`. Expected lines with `no leak (before: leak suspected)`: ticket 344 `runs/x-1`, `runs/c4-1`, `reviews/b-1-codex`, `reviews/x-1-codex`; ticket 343 `runs/x-1`, `reviews/x-1-codex`; ticket 316 `runs/x-1`, `reviews/b-1-codex`. A line that stays `leak suspected` is a real hit or another cause: read its lines in `metrics.json`.
3. `node apps/ab-test/ab.mjs report --exp 2`: the tickets of #344, #343 and #316 count again for the variants that the false hits dropped.
