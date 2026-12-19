**Validation round:** 1

## Plan validation: 20261219-140006-ab-variants-judge3-targets.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code on `main` and the judge v3 plan text. Its references, signatures and the async change are right, and the Cost estimate numbers mostly reproduce. One gap gives wrong data: judge3 has no rule for a failed setup in the base or merge copy. The other findings are smaller: the runbook conflicts with the target sandboxes that already exist, the `.git/info/exclude` patterns are not anchored, the Affected files list misses some test files, and some numbers are a little off.

### Blocking issues

- [Edge cases / wrong data] The plan handles a failed setup only in a judge3 result copy (step 12: "a failed setup makes every kept name of that result `unjudged`"). It has no rule for the base copy `judge/v3/base` or the merge copy `judge/v3/merge`. — `apps/ab-test/judge.mjs:405-410` (`makeMergeCopy()` returns `{ copy, ok: false, setup: res }` after a failed setup and writes no mark); plan lines 169 and 34 ("A failed setup gives `failed: target setup …` in a run, and a thrown retest error … in a retest"; judge3 copies are not named). — A merge copy with no `node_modules` fails every suite file before its first test. Each file then becomes a `<load>` triage item, so both triage sessions spend tokens and the kept set is wrong or empty. A base copy with no `node_modules` makes every test `new` (none `regression`), and nothing says so. — Fix: in step 12, when `makeMergeCopy()` for `v3/base` or `v3/merge` gives `ok: false`, end judge3 with exit 1 and the line `judge3 setup failed: v3/<name> <cmd> exit <code>`, before any suite run or triage. A `setup.signal` ends judge3 with `exitCodeOf('stopped: signal', signal)`. Add a judge3 test where the fake pnpm fails in `judge/v3/merge` and no triage session starts.

### Non-blocking concerns

- [Discrepancy / runbook] Context line 25 says "no `targets.json` and no target sandbox yet". That is not true now. `~/.cache/claude-ab-test/targets.json` exists (mtime 13:58, before the plan's 14:00:06 name). It has the api and web keys with `setup`, `testPattern` and `judge` rules, and no `acceptance`. There are 5 api sandboxes and 5 web sandboxes, and 2 api sandboxes already have `runs/a-1`. Runbook step 2 starts with `prepare --target api --pr <p>`, which throws `sandbox exists: run cleanup first` (`apps/ab-test/sandbox.mjs:193`), and the owner rule forbids `ab.mjs cleanup`. — Fix the Context line. In the runbook, step 1 adds only `acceptance` to the existing file, and step 2 skips `prepare` (and `side-a` when `runs/a-1/metrics.json` exists) for a sandbox that exists.
- [Edge case / wrong data, low chance] Step 6 adds each `git ls-files --others --exclude-standard` path to `.git/info/exclude` as written. In gitignore syntax, a root-level path with no `/` (for example `tsconfig.tsbuildinfo`) matches that name at any depth. A path can also hold `*`, `?`, `[`, `!` or a leading `#`. A file that the fix session makes with the same name in another folder is then not in the fix commit (`commitResult()` uses `git add -A`, `apps/ab-test/sandbox.mjs:432`), so the fix diff and the retest are wrong. — Write each line as `/<path>` and escape the glob characters (or skip and note a path that holds them). Add a test: a setup file `gen.txt` at the root, a session file `src/gen.txt`, and `src/gen.txt` is in the fix diff.
- [Edge case] B's strip commit holds the setup files that git does not ignore (`stripAgentConfig(tree, undefined, { addAll: Boolean(setup) })`, `apps/ab-test/side-b.mjs:165`). So in a fix tree, a retest copy or a judge3 copy made from B's (or `x-<n>`'s) result, those files are tracked. When the setup writes them again with other content, `runSetup()` fails with `setup changed tracked files` (`apps/ab-test/sandbox.mjs:536-539`). — Name this failure in the docs part of step 17, so the owner can tell it from a real install failure.
- [Affected files / Breaking changes] The suffix change breaks tests that the plan does not list. (1) `apps/ab-test/test/engines.test.mjs` of the judge v3 run (worktree line 211-215) checks an acceptance answer with no `suffix` and expects `checkShape(answer, 'acceptance')` to give `[]`. `checkShape()` reads the schema (`walk()`, `required`), so the new required field fails it. Add the file to Affected files and to the Contracts consumers of the schema. (2) `apps/ab-test/test/judge.test.mjs:196` checks the full `parseJestJson()` result with `deepEqual`, and the new `passes` and `skipped` keys break it. Name this in Breaking changes. (3) The judge v3 plan refuses a target ticket (`judge3 runs only on claude-config tickets`, its decision line 58, with ab-command and judge3 test cases). This plan removes that refusal. List the removed refusal and the tests that change.
- [Edge case] judge v3 can already have done claude-config writers (`judge/v3/<engine>/answer.json` with no `suffix`) before this plan merges, and a done writer is reused. — Say that a reused done writer is not checked again against the new `suffix` rule (its files already have the `.test.mjs` name), so the 6 round 1 tickets keep their suites.
- [Cost estimate] I read the 6 sandboxes again (read-only `node -e` over `runs/*/metrics.json`, `reviews/*`, `rechecks/*`, `judge/v2/requirements.json`, done stages only). B 0.9M to 8.5M, the Codex impl 1.1M to 7.2M, the requirement list 34.0k to 40.4k, and A 28.4M to 73.6M Claude and 2.5M to 14.0M Codex all match. Some C3 and C4 ranges differ a little:

  | Range | Plan | Measured (done stages) |
  | --- | --- | --- |
  | C3, Codex tokens | 0.3M to 0.9M | 0.24M to 0.82M |
  | C3, Claude tokens (top) | 3.8M | 3.71M |
  | C4 reviews, fix and rechecks, Claude tokens | 0.5M to 1.2M | 0.63M to 0.93M |
  | C4 reviews, fix and rechecks, Codex tokens | 3.6M to 14.6M | 3.57M to 14.18M |

  These can include the `.try-<k>` folders; the plan should say so. "The B runs … 20M to 150M" does not follow from its own factor: 0.9M to 8.5M × 1.5 to 2 × 10 gives 13.5M to 170M. The file count also differs in 3 places: the header says 20 files, the Affected files list has 21 items, and the Cost estimate says "about 24 files".
- [Scope / leak rule] Decision line 37 says that the target deny paths reach "every session of the variants and of judge v3". But `makeRequirements()` (`apps/ab-test/judge2.mjs:104-146`) has no leak scan and no target env. — Say that the requirements session reads only `plan.md` in a temp folder, so it has no deny list and no leak scan. Or add the scan with `others`.
- [Edge case] `cost.json` stage `requirements`: judge v3 rebuilds `cost.json` from its stage folders on each call. — Say that judge3 reads `judge/v2/requirements.json` `codex` again on each call for a target ticket, so a second call does not drop this stage.
- [Edge case] A signal during `prepareTargetCopy()` in a retest becomes the thrown `retest setup failed` (step 7), and the chain then goes on as a failed retest. — A `res.signal` should end the chain with its exit code (130, 143 or 129), as the x-1 and fix setups do.
- [AI output / cost] The writer prompt of a target names only the framework and the suffixes (decision line 40). The real api `testPattern` is `(^|/)test/|\.spec\.ts$`, so `x.e2e-spec.ts` matches it only below `test/`. A writer that puts one e2e file outside `test/` fails its whole stage (`failed: bad answer`), which costs 1.5M to 5M tokens. — Add the folder and testPattern rule (in plain words) to the writer prompt of a target.
- [Edge case] A file that the Jest or Vitest config does not pick up (Jest `rootDir` or `testRegex`, Vitest `include`) gives "No tests found" and no judged result. On the merge run it then counts as `unjudged on merge` and is silently dropped. A file with only `skipped` or `todo` items is also `judged: false` (`apps/ab-test/judge.mjs:254`), so it shows as `unjudged on merge` and not as `skipped on merge`. — Name both cases in the docs, and say which reason the smoke ticket should show.
- [Tests] Some cases are missing: a failed fix-tree setup (`failed: target setup …`, no session); a signal during the x-1 or fix setup; the `nameGuesses()` forms `"<x>" is not exported by`, `Failed to resolve import "<m>"` and `has no exported member named '<x>'`; a suffix longer than 20 characters; `judge3 --target nope` and `report --exp 2 --targets nope` (exit 2); and the base/merge setup failure from the blocking item.
- [Tests / fixtures] Step 8 does not name the fake pnpm modes that the tests need. Today `PNPM_SCRIPT` has only `FAKE_PNPM_FAIL_MERGE`, `FAKE_PNPM_FAIL_JUDGE` (`*/judge/merge`, `*/judge/b-*`) and `FAKE_PNPM_MAKE` with a fixed path (`apps/ab-test/test/ab-helpers.mjs:156-167`). The tests need a failure in `runs/x-1/tree`, in a fix tree and in `judge/v3/merge`, plus a relative `pnpm-debug.txt` in the cwd. List them in step 8.
- [Breaking changes] `prepareTargetCopy()` runs the checkout only "when `origin/main` has the file". Today `judge()` runs it every time (`apps/ab-test/judge.mjs:476`), so the line "the same commands in the same order" is not quite right. Say what changes.
- [Wiring] The Wiring table does not list the new imports of `variants.mjs`: `runSetup` (sandbox.mjs), `setupEnv` and `makeSetupHome` (side-b.mjs), `prepareTargetCopy` (judge.mjs) and `targetOf` (targets.mjs). There is no import cycle: `judge.mjs` does not import `variants.mjs`.

### Edge cases the plan should address

- A failed setup in the base or merge copy of judge3 — today it gives wrong kept sets and spends tokens on triage (blocking item).
- A setup file at the root whose name a session file also has in another folder — the session file is left out of the fix commit.
- A setup in a copy of B's or x-1's result writes a tracked file again (B's strip commit holds it) — `setup changed tracked files`.
- A signal during a retest or judge3 copy setup — the chain must stop with the signal's exit code.
- Target sandboxes that exist already (the 10 sandboxes on disk) — `prepare` refuses, and the owner forbids cleanup.
- A done claude-config writer answer with no `suffix`, reused after the merge.
- A suite file that Jest or Vitest does not collect, or that has only skipped items — `unjudged on merge`, silently dropped.
- An e2e suffix outside `test/` on the api target — the whole writer stage fails.
- A second judge3 call — `cost.json` must keep the `requirements` stage.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (main: `retestRun()` variants.mjs:272, `snapshotRetest()` :289, `fixRetest()` :580, `makeFixTree()` :525, `runSetup()` sandbox.mjs:495, `stripAgentConfig(tree, run, { addAll })` :379, `gitCmdFiles()` :404 (config and info/attributes only, so `.git/info/exclude` is not put back), `parseJestJson()` judge.mjs:236, `makeMergeCopy()` :386, `envOf()`/`setupEnv()`/`makeSetupHome()` side-b.mjs, `rescanStage({ dir, name, repo, run })` rescan.mjs:41, `exp2Row({ dir, ticket, pr, slug })` report2.mjs:71, ab.mjs `variants`/`judge2` `targetDir(root, null, ticket)` :288 and `rescan` `rn || key ? []` :315; the judge v3 names match the judge v3 plan text). Exception: Context line 25 is stale.
- [x] Reference implementation mirrored, deviations justified (`runB()` setup order, `judge()` target branch, `targetRows()`/`targetsReportHtml()`; the `.git/info/exclude` deviation has a reason)
- [ ] Breaking changes for changed symbols listed (consumer search done): the async callers are complete (variants.mjs:293, :583, :674, :833, :888 and variants.test.mjs:174-200, :359). `engines.test.mjs`, the deepEqual at judge.test.mjs:196 and the removed judge3 target refusal are missing.
- [x] Wiring & registration matches the code (small gap: the new imports of variants.mjs)
- [x] Scope stays inside the goal; no open decision is taken silently (the owner's go #403 lifts the phase 2 hold for these runs only; parent plan line 58)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; the CLI tests cover success and refusals, with the gaps listed)
- [x] Restart after dashboard changes respected (no file of apps/dashboard/ changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up targets; the real roots stay in targets.json outside the repo; the report test checks that no root path is on the page)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (with the gaps listed)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the schema is the source of `suffix`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and RUN_EXTRA_ALLOW of auto-pipeline.sh:82; no test runner outside the test line)

```
Update the plan at .plans/20261219-140006-ab-variants-judge3-targets.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 12 (and the setup decision), add the rule for a failed setup in the judge3 base copy (v3/base) and merge copy (v3/merge). When makeMergeCopy() gives ok: false, end judge3 with exit 1 and the line "judge3 setup failed: v3/<name> <cmd> exit <code>", before any suite run or triage. A setup signal ends judge3 with exitCodeOf('stopped: signal', signal). Add a judge3 test: the fake pnpm fails in judge/v3/merge, judge3 exits 1, and no triage session starts. (evidence: apps/ab-test/judge.mjs:405-410 returns { ok: false } with no mark; plan step 12 handles only result copies)

SHOULD FIX:
1. Correct Context line 25: targets.json and the 10 target sandboxes (api and web) exist, and 2 api sandboxes have runs/a-1. In the runbook, step 1 adds only "acceptance" to the existing targets.json. Step 2 skips prepare (and side-a when runs/a-1/metrics.json exists) for a sandbox that exists, because prepare throws "sandbox exists: run cleanup first" and cleanup is forbidden. (evidence: apps/ab-test/sandbox.mjs:193)
2. In step 6, write each excluded path as "/<path>" with the glob characters escaped (or skip and note such a path). Add a test: a root setup file gen.txt and a session file src/gen.txt; src/gen.txt is in the fix diff. (evidence: apps/ab-test/sandbox.mjs:432 git add -A honours the exclude)
3. Add apps/ab-test/test/engines.test.mjs to Affected files and to the Contracts consumers of acceptance.json (its acceptance answer has no suffix and expects checkShape() to give []). In Breaking changes, name the deepEqual at apps/ab-test/test/judge.test.mjs:196 (new passes and skipped keys) and the removed judge v3 refusal of target tickets, with its ab-command and judge3 test cases.
4. Say that a done claude-config writer that judge v3 made before this change (answer.json with no suffix) is reused without a new suffix check.
5. Cost estimate: say whether the C3 and C4 ranges include the .try folders. With done stages only, C3 Codex is 0.24M to 0.82M, C4 Claude (reviews, fix, rechecks) 0.63M to 0.93M and C4 Codex 3.57M to 14.18M. Make the 10-ticket B range follow the stated factor (13.5M to 170M, or explain 20M to 150M). Use the same file count in the header, Affected files and the Cost estimate.
6. A signal during prepareTargetCopy() in a retest must end the chain with its exit code (130, 143 or 129), not become "retest setup failed".
7. Say that the requirements session (makeRequirements(), plan.md only) has no deny list and no leak scan, or add the scan. State that judge3 reads judge/v2/requirements.json codex again on every call, so cost.json keeps the requirements stage.
8. Add the target folder rule to the writer prompt of a target (the path must match the repo's testPattern; for example, an e2e file goes below test/). One bad file otherwise fails the whole writer stage.
9. In step 8, list the fake pnpm modes the tests need: a failure in runs/x-1/tree, in a fix tree and in judge/v3/merge, and a relative pnpm-debug.txt in the cwd. (evidence: apps/ab-test/test/ab-helpers.mjs:156-167)
10. Add these tests: a failed fix-tree setup (no session); a signal during the x-1 setup; the nameGuesses() forms "is not exported by", "Failed to resolve import" and "has no exported member named"; a suffix longer than 20 characters; judge3 --target nope and report --exp 2 --targets nope (exit 2).
11. In Breaking changes, say that prepareTargetCopy() checks out .claude/bootstrap.json only when origin/main has it, while judge() checks it out every time today (apps/ab-test/judge.mjs:476).
12. Add the new imports of variants.mjs (runSetup, setupEnv, makeSetupHome, prepareTargetCopy, targetOf) to the Wiring table.

ADD THESE EDGE CASES:
- A setup in a copy of B's or x-1's result writes a tracked setup file again: "setup changed tracked files" (the strip commit holds these files).
- A suite file that Jest or Vitest does not collect, or that has only skipped or todo items, is judged: false and counts as "unjudged on merge": name it in the docs.
- An e2e suffix outside test/ on the api target fails the whole writer stage.

Do not change anything the validation did not flag.
```
