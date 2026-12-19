**Validation round:** 1

## Plan validation: 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** APPROVE WITH CHANGES

The root cause and the main fix are correct. `writeSuite()` (judge3.mjs:269) and `triageFailures()` (judge3.mjs:470) build needles with `leakNeedles({ …, tree: tmp })` and no `starts` or `inputs`. With the plan's `stageNeedles()` branch, the writer case `cat ../plan.md` is cleared by the clearing rule that exists today (metrics.mjs:540, 548-549). The Step 3 start-folder-name rule is needed only for the triage cross reads (`../tests/…` from `code/`), and it is safe: a path is cleared only when every start folder resolves it inside the tree. Three gaps give wrong data in the rescan and refresh path.

### Blocking issues

- [Edge cases / wrong data] The stand-in tree can add new false hits to judge v3 stages that are clean today. The plan says such a call "stays a hit, the safe side", but that is wrong. Today's judge3 scan ran with the real temp folder as the tree. A call `cd /<real tmp>/ab-v3-XXXXXX/base` gives a cwd inside the tree (`folderOf()`, metrics.mjs:368; `inTree()`, metrics.mjs:366), so a following `cat ../plan.md` is no hit. With the stand-in `<tmpdir>/ab-v3-rescan`, the same `cd` resolves through `resolveReal()` to `/private/var/…/ab-v3-XXXXXX/base`, which is outside the stand-in tree. The scan then forgets that folder (metrics.mjs:551), and the next `..` token is a new hit. A Claude stage has no `starts` and cannot clear it. A Codex stage cannot clear it either, because the found path is below the old temp folder and not below the parent. `refreshV3Leak()` (Step 7) then copies that new `true` into `kept.json` and `quality3`. The risk is real for the 3 clean #290 stages the owner rescans after the merge. Evidence: plan lines 33 and 98, metrics.mjs:366-368, 541-551. Fix: when an old judge v3 `metrics.json` has no `tree`, the rescan may only clear a flag. If the old `leak.suspect` is false and the stand-in scan is suspect, keep the old `leak`, do not write `leakBefore`, and print a line such as `kept (no recorded tree)`. An alternative: take the real temp folder from the log (the first `<tmpdir form>/ab-v3-<6 chars>` path in it) before you fall back to the stand-in. Add a test: a Claude writer log with `cd <made-up tmp>/ab-v3-abc123/base && cat ../plan.md`, old leak false, no `tree` → after the rescan it is still no leak.
- [Overlap / wrong data] `refreshV3Leak()` sets the `kept.json` flag to `writer leak || triage leak` only. Plan #403 adds a third term: "a `leak.suspect` of `requirements.json` marks both suites `leak suspected`" (.plans/20261219-140006-ab-variants-judge3-targets.md:33 and :181). #403 also makes `rescan` list the stages for a target (#403:183). When both plans are merged, a rescan of a target ticket clears a real requirements leak from `kept.json` and `quality3`. The Overlap section (plan lines 20-25) does not name this. Evidence: plan line 99, #403 lines 33, 181 and 183. Fix: in Step 7, also OR `judge/v2/requirements.json` `leak?.suspect` (a missing file or key counts as no leak; today's files have no such key, so nothing changes now). Name this term in the Overlap section and add one test case for it.
- [Edge cases / wrong data] `refreshV3Leak()` reads whatever is now in `judge/v3/<suite>/` and `judge/v3/<suite>-triage/`, but these folders may not be the stages that made `kept.json`. `triageFailures()` returns before `freshStage()` when there are no failures (judge3.mjs:434), so an older triage folder (another `suiteHash` or `merge`) stays in place. A writer folder can also hold a later failed try (judge3.mjs:238, 755: a failed writer leaves the old `kept.json`). The refresh would then set a flag from a stage that did not count. Evidence: judge3.mjs:434, 446-451, 794, 839. Fix: count a writer only when its `status` is `done`. Count a triage only when its `status` is `done`, its `merge` is `kept.merge`, and its `suiteHash` is the writer's `suiteHash`. When a needed writer does not match, leave that suite's flag as it is. Add a test with a stale triage (another `suiteHash`, leak true) that does not change `kept.json`.

### Non-blocking concerns

- [Breaking changes] The consumer list of `stageNeedles()` and `leakScan()` misses `runReview()` and `runRecheck()` in `apps/ab-test/variants.mjs` (variants.mjs:389, 732). The Step 3 clearing rule also changes their live scans. Evidence: grep for `stageNeedles`. Suggestion: name them under Breaking changes. Their existing review tests are the regression guard.
- [Edge cases] The stand-in name `ab-v3-rescan` has the same form as a real `mkdtempSync('ab-v3-')` folder (the prefix plus 6 characters, judge3.mjs:239, 452), so a real temp folder can have that name. Suggestion: use a name that `mkdtemp` cannot make, for example `ab-v3-rescan-stand-in`.
- [Tests] The end-to-end case describes "a B run" but expects `quality3 of 2 results` (plan line 120). Suggestion: say that 2 result `metrics.json` files have `quality3.keptId` equal to the `keptId` of `kept.json`, and that 1 more has another `keptId` and stays as it is.
- [Parent consistency] Parent item 12 says the start folders clear "only their own input files" (parent:59). Step 3 and Step 10 also clear paths below the other start folder name. Suggestion: change the item 12 text so it matches Step 10.
- [Verification limits] The #290 facts in Context (3 lines, the rollout `cwd`) are not verified here: the review rules forbid reading `~/.cache/claude-ab-test`. The owner's rescan after the merge is the real check.
- [Edge cases] Step 7 does not say what happens to a `runs/<name>/metrics.json` that is unreadable or has no `quality3`. Suggestion: skip it, never throw, and never write it.

### Edge cases the plan should address

- An old judge v3 stage with no `tree` and an absolute `cd` into the removed temp folder, then a `..` path: today it is no hit; it must not become a hit (blocking item 1).
- A target ticket with a requirements leak (after #403): a rescan must keep `leak` true (blocking item 2).
- A stale triage or a failed writer folder next to an older `kept.json` (blocking item 3).
- A `kept.json` with no `suites.<suite>` key: do not create a suite in it.
- Two rescans one after the other: the second one changes nothing and prints no `(before: …)` for `kept.json`.
- A `rescan` while `judge3` holds the lock: the stage loop refuses first (exit 2). The plan covers this.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`stageNeedles` metrics.mjs:241, `STAGE_INPUTS` :229, `leakScan` :532, `leakNeedles` :194, `resolveReal` :162, `pathForms` :175; `writeSuite` judge3.mjs:231, `triageFailures` :431, `v3Metrics` :199, `keptIdOf` :627, `judge3` :695, `kept[suite] = { leak, … }` :795; `listStages`/`rescanStage` rescan.mjs:23/41; `rescan` branch ab.mjs:329-366; `v3Leak` report2.mjs:216; the `codexWriter.commands` and `triage.commands` helpers judge3.test.mjs:144, 176; `OLD_LEAK` rescan.test.mjs:17)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (variants.mjs:389, 732 missing)
- [x] Wiring & registration matches the code (the `refreshV3Leak` export and import, `stageNeedles` joins the judge3 import)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine; the #403 requirements-leak semantics are not named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (CLI harness; no HTTP API)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38 and RUN_EXTRA_ALLOW; `Bash(node .claude/scripts/changelog-validate.mjs*)` settings.json:51; the script exists)

```
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the rescan of an old judge v3 stage with no recorded `tree` able only to clear a flag: when the old leak.suspect is false and the stand-in scan is suspect, keep the old leak, write no leakBefore, and print a "kept (no recorded tree)" line. Or first take the real temp folder from the first `<tmpdir form>/ab-v3-<6 chars>` path in the log. Correct the "stays a hit, the safe side" sentence in Decisions taken. Add a rescan test: a Claude writer log with `cd <made-up tmp>/ab-v3-abc123/base && cat ../plan.md`, old leak false, no tree → still no leak. (evidence: apps/ab-test/metrics.mjs:366-368, 541-551; plan lines 33, 98)
2. In refreshV3Leak() (Step 7), also OR `judge/v2/requirements.json` leak?.suspect (a missing file or key counts as no leak), so the requirements-leak rule of #403 survives a rescan. Name this in the Overlap section and add a test. (evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:33, :181, :183; plan line 99)
3. In refreshV3Leak(), count a writer only when its status is done. Count a triage only when its status is done, its merge is kept.merge, and its suiteHash is the writer's suiteHash. When a needed writer does not match, leave that suite's flag as it is. Add a test with a stale triage folder (another suiteHash, leak true) that does not change kept.json. (evidence: apps/ab-test/judge3.mjs:434, 446-451, 794, 839)

SHOULD FIX:
1. Under Breaking changes, name runReview() and runRecheck() of apps/ab-test/variants.mjs as consumers of stageNeedles() and of the new leakScan() clearing rule. (evidence: apps/ab-test/variants.mjs:389, 732)
2. Give the stand-in a name that mkdtemp('ab-v3-') cannot make, for example `ab-v3-rescan-stand-in`. (evidence: apps/ab-test/judge3.mjs:239, 452)
3. In the end-to-end case, say that 2 result metrics.json files have the keptId of kept.json, and that 1 more with another keptId stays the same. (evidence: plan line 120)
4. In Step 7, say that an unreadable runs/<name>/metrics.json, or one with no quality3, is skipped and never written.
5. Align parent item 12 ("clears only their own input files") with Step 10 (also the other start folder). (evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:59)

ADD THESE EDGE CASES:
- An old stage with no tree and an absolute cd into the removed temp folder, then a `..` path: stays no leak.
- A target ticket with a requirements leak (after #403): the rescan keeps leak true.
- A stale triage or a failed writer next to an older kept.json.
- A kept.json with no suites.<suite> key: no suite is added.
- Two rescans one after the other: the second changes nothing and prints no "(before: …)" for kept.json.

Do not change anything the validation did not flag.
```
