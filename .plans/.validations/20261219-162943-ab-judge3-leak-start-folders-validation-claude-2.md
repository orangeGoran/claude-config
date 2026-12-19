**Validation round:** 2

## Plan validation: 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None. The round 1 fixes are correct against the code:

- `keptIdOf(kept, suiteHashes)` (apps/ab-test/judge3.mjs:627-632) hashes only `kept[e].kept`, `kept[e].dropped` and `suiteHashes[e]`. `kept.json` is written as `{ keptId, merge: ticket.merge, suites: kept }` (judge3.mjs:838-839), after nameGuesses() (judge3.mjs:829-836). So `keptIdOf(kept.suites, { claude, codex })` with the writer `suiteHash` values recomputes `kept.keptId` exactly. The extra `leak` key of each suite is not hashed, and a JSON round trip keeps the key order. The writer `suiteHash` (judge3.mjs:270) and the `suiteHashes` of judge3() (judge3.mjs:761) are both `suiteHashOf(<v3>/<engine>/tests)`.
- The triage `metrics.json` has `merge` and `suiteHash` (judge3.mjs:472), and the triage gets `suiteHash: suiteHashes[suite]` (judge3.mjs:781). The check "`merge` = `kept.merge`, `suiteHash` = writer's" works.
- The "needed" rule matches keptSet(): only `failed()` gives `aDefect: true` or a dropped `bad-test` / `unsure` (judge3.mjs:496-499). nameGuesses() can move an `aDefect` entry to `name not in plan` (judge3.mjs:834-835), so the plan correctly lets a passing triage count also when it is "not needed".
- judge3() copies `writers[i].metrics.leak || triages[i].metrics?.leak` (judge3.mjs:794); `triageFailures()` gives `metrics: null` with no failures (judge3.mjs:434). A failed writer or triage returns before `kept.json` (judge3.mjs:755, 790). The refresh rules mirror this.
- report2.mjs `v3Leak()` reads `kept.suites.<s>.leak` and `quality3.suites.<s>.leak` (apps/ab-test/report2.mjs:216-217): both copies must be refreshed, as Step 7 does.
- No import cycle: only ab.mjs and the rescan test import rescan.mjs (grep), and judge3.mjs does not import it. ab.mjs already imports judge3.mjs (ab.mjs:42).
- The stand-in works with a folder that does not exist: `pathForms()` adds `resolveReal()` (metrics.mjs:175-181), and `resolveReal()` resolves the longest existing prefix (metrics.mjs:162-172), so `<os tmp>/ab-v3-rescan-stand-in/base/../plan.md` stays in the tree, and `parents` (metrics.mjs:538) is `os.tmpdir()` in all forms.
- I traced the test commands against leakScan() (metrics.mjs:532-556): the 3 #405 commands clear with starts `[<tree>/base]`; `cat ../tests/a/x.test.mjs`, `cat ../code/src/a.mjs` and `cat ../failures.json` clear in a Codex triage only with the new Step 3 rule; `cat ../requirements.json`, `cat ../../x.txt`, `cat ../ab-v3-other/plan.md` and `cat ../plan.md ../notes.txt` stay hits. Today `stageNeedles()` throws for every `judge/v3/...` name (metrics.mjs:244-245), `listStages()` lists no judge v3 folder (rescan.mjs:23-27) and `refreshV3Leak()` does not exist, so every new test fails without the fix. The existing review hits (metrics.test.mjs:264-273, 287) do not land below `<parent>/code/`, so they stay green.
- The Step 6 test (`cd <made-up tmp>/ab-v3-abc123/base && cat ../plan.md` in a Claude stage) gives a hit with the stand-in and no hit with the recorded `tree` (folderOf() + inTree(), metrics.mjs:366-368, 442). So the "can only clear" rule has a test that can fail.

### Non-blocking concerns

- [Edge case / false hit] Step 3 clears a path "below `<parent>/<start name>/`". The start folder itself is not below it. A Codex triage in `tests/` that runs `rg -n x ../code` or `ls ../code`, or one in `code/` that runs `ls ../tests`, resolves from the root to `<parent>/code` or `<parent>/tests` exactly, so the call stays a false hit — evidence: `inputPath()` compares `path.dirname(p)` (metrics.mjs:540), and a folder argument resolves to the folder path itself — suggestion: say "at or below" (`p === <form>/<name>` or `p.startsWith(<form>/<name>/)`), and add `rg -n x ../code` (from `tests/`) to the triage test.
- [Wrong data, rare] Step 7 counts a triage that is not needed but passes the check, and it "can only add a flag". A triage folder of an earlier judge3 call (same `merge` and `suiteHash`, other `failuresHash`; a flaky failure) that the latest call did not use (no failures → `triageFailures()` returns before its folder, judge3.mjs:434) can then mark a suite that judge3 left clean. `kept.json` has no `failuresHash`, so the refresh cannot tell — evidence: judge3.mjs:434, 448, 839 — suggestion: let a triage that is not needed count only when the old `kept.json` flag of that suite is true (it can keep a flag, never raise one). Add a test: old flag false + a passing, not-needed triage with a leak → flag stays false.
- [Test strength] The `metrics.test.mjs` case "`cat ../../code/x` stays a hit" cannot fail when the new rule drops its condition "every start folder gives no hit": from the root, `../../code/x` resolves to `<sandbox>/code/x`, which is not below `<sandbox>/reviews/code/`, so no start check runs — evidence: metrics.mjs:548-549 — suggestion: use a token that lands below `<parent>/code/` from the root but leaves the tree from `code/`, for example `cat ../code/../../reviews/code/y` for `reviews/b-1-codex` (root → `<sandbox>/reviews/code/y`; from `code/` → `<sandbox>/reviews/reviews/code/y`, a hit).
- [Clarity] Step 2 adds `tree` but does not say what the run, review and recheck branches do with it. `rescanStage()` passes `tree` for every name (Step 6) — suggestion: say that only the judge v3 branch reads `tree`; the other branches ignore it.
- [Clarity] Step 7 writes `kept.json` but does not name the write. judge3 uses `writeJson()`; rescan.mjs has only `writeMetrics()` (rescan.mjs:7) — suggestion: write `kept.json` with `writeMetrics()` (temp file + rename, metrics.mjs:622-626), so a reader never sees half a file.
- [Clarity] Step 8 `quality3 of <n> results`: say that `<n>` is `results.length` (the result files written), so `0` is a valid value when no flag changed.
- [Not verified] The #290 facts in Context (3 lines in `judge/v3/codex/metrics.json`, the rollout `cwd` in `base/`, whether the #290 writers pass the `keptId` check) are in `~/.cache/claude-ab-test`, which this review may not read. The owner's `rescan --ticket 290` after the merge proves them. When the `keptId` check fails there, the line says `not refreshed (kept set made by other writers)`; that is the intended safe result.

### Edge cases the plan should address

- `cd ..` from a start folder (`base/`, `code/`, `tests/`) followed by `cat plan.md`: from the root, `..` resolves to `<os tmp>`, which is not an input path, so it stays a hit. This is the same limit that #401 has for `code/`. Name it in the docs limit sentence, or accept it.
- A `kept.json` with no `suites.<suite>` (an old or broken file): Step 7 must not throw on `kept.suites[suite].kept` (use `?? []`).
- A non-refused error inside `refreshV3Leak()` (a write error): Step 8 names only the refused error; say that another error gives `error()` and exit 1, as the stage loop does (ab.mjs:358-359).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: stageNeedles in variants.mjs and rescan.mjs; STAGE_INPUTS only in metrics.mjs; rescan.mjs only in ab.mjs and its test)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; CLI refusals, busy lock and missing files are covered)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38 and RUN_EXTRA_ALLOW; `Bash(node .claude/scripts/changelog-validate.mjs*)` settings.json:51; the lane line matches `lane-check.mjs plan`: `full (R1 size: 9 files, limit 4)`)

```
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Step 3 and the decision "A path below a start folder's sibling name": clear a path that is at or below <parent form>/<start name> (the folder itself too), so `rg -n x ../code` from tests/ and `ls ../tests` from code/ are no false hit; add `rg -n x ../code` (from tests/) to the metrics triage test. (evidence: apps/ab-test/metrics.mjs:540)
2. Step 7 and the decision "rescan refreshes the copied leak flags": a triage that is not needed but passes the check counts only when the old kept.json flag of that suite is true (it keeps a flag, never raises one), because a triage folder of an earlier judge3 call with another failuresHash can pass the check; add the test "old flag false + passing not-needed triage with a leak → flag stays false", and change the existing test line "a done codex-triage ... marks the codex suite although no kept entry needs it" to start from an old flag true. (evidence: apps/ab-test/judge3.mjs:434, 448, 839)
3. Tests, metrics.test.mjs regression case: replace `cat ../../code/x` with a token that lands below <parent>/code/ from the root but leaves the tree from code/, for example `cat ../code/../../reviews/code/y` for reviews/b-1-codex, so the case fails when the start-folder check is dropped. (evidence: apps/ab-test/metrics.mjs:548-549)
4. Step 2: say that only the judge v3 branch of stageNeedles() reads `tree`; the run, review and recheck branches ignore it. (evidence: apps/ab-test/metrics.mjs:241-251)
5. Step 7: write kept.json with writeMetrics() (temp file and rename). (evidence: apps/ab-test/metrics.mjs:622-626, apps/ab-test/rescan.mjs:7)
6. Step 8: say that <n> in `quality3 of <n> results` is the number of result files written (0 is valid).

ADD THESE EDGE CASES:
- `cd ..` from a start folder then `cat plan.md` stays a hit (the #401 limit): name it in the docs limit sentence.
- kept.json with no suites.<suite>: read `kept.suites?.[suite]?.kept ?? []`, no throw.
- A non-refused error of refreshV3Leak(): `error()` and exit 1, as the stage loop does (apps/ab-test/ab.mjs:358-359).

Do not change anything the validation did not flag.
```
