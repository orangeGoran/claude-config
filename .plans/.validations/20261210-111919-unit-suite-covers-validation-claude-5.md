**Validation round:** 5

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

The plan is accurate against the repo. Every quoted sentence, symbol, signature, line target and test anchor that I checked exists as stated. The new header lines (`- **Tickets**: #73`, `- **Sprint**: fast-lane`) and the owner-decision bullet introduce no regression. No blocking issue. Below are six should-fix items: one test assertion that cannot pass as written, one edge case where a failed suite result can be lost, the merge hazard with #103, and three small wording or accuracy points.

### Blocking issues

None.

### Non-blocking concerns

- [Tests] The new Flaky-rule order assertion cannot pass as written. The plan says: in `between(units, '- **Flaky rule**', '- **Fix round**')`, the line `<gate>: full run failed — fix round` "comes before `/skill-3-test` Step 3 item 2a". But `between()` returns the text from the start marker on (`test/bootstrap-project.test.mjs:1609-1615`). The Flaky rule header already holds that string: "- **Flaky rule** (after a failed full run, before `/skill-3-test` Step 3 item 2a):" (`skill-auto-pipeline/SKILL.md:168`). So `indexOf` finds the header first, and the order check fails. Suggestion: assert the order against "`/skill-3-test` Step 3 item 2a decides" (`SKILL.md:175`).
- [Edge case / correctness] A failed suite result from between sessions that cannot be used can still reach **Covers**, and **Covers** can then give a different answer than before the cut:
  - The **Suite result** bullet never uses a failed result in "stop at verify" and "full" modes (`SKILL.md:157`: "the work is uncommitted, so a failed result there is never used"). With this plan, such a result goes to "the next bullet", which is **Covers**.
  - Before the cut, **Covers** compared since the mark. The launcher's `start full` deletes that mark (`suite-mark.mjs:551-552`; `auto-pipeline.sh:761`). After the cut, **Covers** compares against the merge base.
  - Example: a unit path changed since the mark but is back to its base text. Before the cut, **Covers** says covered (exit 1), so the suite runs between sessions and fails. After the cut, the merge-base compare says not covered (exit 0). The run then skips, and the recorded failure is lost. This goes against the decision "a recorded failure is never lost".
  - Suggestion: the **Covers** condition also requires that the report's newest `suite full between sessions: exit` line is not `exit 1`. Alternatively, the Suite result bullet's "→ the next bullet" for an `exit: 1` result that cannot be used goes past **Covers**.
- [Merge hazard] Open plan #103 (`.plans/20261209-025957-finish-without-second-suite.md`) edits the same lines:
  - Its step 4 rewrites the one-line **Suite cut** bullet (`finish-without-second-suite.md:91`). This plan changes the opening words of that same bullet (`SKILL.md:158`).
  - Its step 9 appends text right after the exact Part 4 item 1 sentence that this plan's step 7 replaces (`finish-without-second-suite.md:96`; `skill-6-finish/SKILL.md:123`).
  - Both plans also edit `test/bootstrap-project.test.mjs`. `ship-by-script.md:30` shows the house pattern of a "Shared files with other open plans" note.
  - Suggestion: add that note. Name #103, #115, #116 and #117 with the shared files, and add one semantic rule: after the merge, the **Covers** bullet stays before the finish Suite cut (`finish final run`), so a not-covered change never ends the finish session at a cut.
- [Accuracy] Step 12 says the owner fills `pipeline.unitPaths` "in the upgrade interview or the owner-values PR". The owner-values flow only asks for values in `OWNER_VALUES` (`render.mjs:352`, `ownerValues()` `render.mjs:388`). An optional list like `unitPaths` (and `e2ePaths`) is not in that list, so the owner-values PR never asks for it. Suggestion: say "in the upgrade interview, or by a hand edit of `.claude/bootstrap.json` and then `render.mjs <repo> --rehash`" (the wording of the contracts row).
- [Estimates vs measurements] Example step 2 says "no 12-minute suite". Neither the plan nor the parent plan's Findings gives a measurement of 12 minutes. The parent gives 20 minutes for the whole run and 20,626 tests (`fast-lane-parent.md:13,16`). Suggestion: drop the number, or name the source.
- [Wording] Step 5, **Flaky rule**: "before 'A file fails again …' and before each 'the run failed' hand-over, add '…'" can be read as three copies of the same sentence (`SKILL.md:168`, `:175` ×2). Suggestion: write it once, as one sentence right after the rule's failure cases, for example "When this rule does not make the run green (any 'the run failed' case, or a hand-over to item 2a), first write …".
- [Header / not verified] `- **Sprint**: fast-lane`: `dash launch` refuses (409) a plan whose sprint is not active (`docs/plans-dashboard.md:709`). I cannot see the dashboard's sprint data, so it is not verified that the sprint `fast-lane` exists and is active. A `GET` of the dashboard sprint state or the checklist page would prove it. The owner decision 1A/2A is about the whole fast lane. The parent plan's "Decisions taken by the owner" does not record it yet (`fast-lane-parent.md:19-35`). Context only: copy it there.

### Edge cases the plan should address

- A failed between-sessions result that cannot be used (in verify or commit mode, or with another `head:`), where the mark was deleted by the launcher's `start full`. **Covers** must not skip after it (see above).
- A pattern that names a path of the run's own report folder (`.plans/auto-runs/…`): the ignored-path rule would count the mark and pending files when the report is inside the repo. This is harmless for real patterns, but the checklist row could say "never name `.plans/`".
- The Scoped gate fallback in the test step that **Covers** skips: no Verification row is written there (the plan says "in the Final run" only). That is fine. The Timeline line is the only record, and later Final runs ask **Covers** again.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`ignored()`, `changedPaths()`, `changedEntries()`, `readMark()`, `changeOf()`, `coveredPaths()`, `listPaths()`, `normalVersionFile()`, `oneLine()`, `git()`, `ALWAYS_CHANGED`, `parseArgs()` covers rule at `suite-mark.mjs:490`, `main()` covers branch `:573-587`; SKILL.md "First the two cases …" `:156`, "→ the ordinary path below." `:157`, Suite cut `:158`, Flaky rule `:168-175`, Fix round `:176`; ship "One exception" `:133`, Checks rule `:294`; finish Part 4 item 1 `:123`; render `checkParams()` `:252-258`, `usageRows` `:624-636`; tests `SUITE_MARK_ROWS` `:2126-2134`, ship assertions `:2481`, `:2523`; checklist "seven `suite-mark` rows" `:78`; contracts row `:179`; example json `:172`; roadmap "Fast lane" line `:39`)
- [x] Reference implementation mirrored, deviations justified (the merge-base fallback when there is no mark has its reason)
- [x] Breaking changes for changed symbols listed (consumer search done: the label `Suite mark: covers (pipeline runs)` is only in `render.mjs:629`, `test/bootstrap-project.test.mjs:2130`, and the root `AGENTS.md:110` (step 12); `grep -rn "covers full" skills .claude` finds nothing; the existing order assertions `:2358`, `:4809-4810`, `:2497-2499` still hold with the new text)
- [x] Wiring & registration matches the code (`SUITE_MARK_RULE` `render.mjs:496`, in allow `:667` and runExtra `:702`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (N/A: no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (`acme-api` values)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Tests (the Unit-suite runs Final run test), make the Flaky-rule order assertion check that the Timeline line `<gate>: full run failed — fix round` comes before "`/skill-3-test` Step 3 item 2a decides", not before "`/skill-3-test` Step 3 item 2a". The slice between('- **Flaky rule**', '- **Fix round**') starts with the header "(after a failed full run, before `/skill-3-test` Step 3 item 2a)", so the current assertion always fails. (evidence: skill-auto-pipeline/SKILL.md:168, :175; test/bootstrap-project.test.mjs:1609-1615)
2. Make the **Covers** bullet also need "the report's newest `suite full between sessions: exit` line is not `exit 1`", or route an `exit: 1` result that cannot be used past **Covers**. Add it to the decision "No skip after a failed full run", to step 5, to the Tests assertion and to the harness text. Reason: a failed launcher result is never used in verify or commit mode, and the launcher's `start full` deleted the mark, so **Covers** can switch from the since-mark compare to the merge-base compare and skip a recorded failure. (evidence: SKILL.md:157; suite-mark.mjs:551-552; auto-pipeline.sh:761)
3. Add a "Shared files with other open plans" note: #103 (.plans/20261209-025957-finish-without-second-suite.md) rewrites the same one-line Suite cut bullet and appends after the exact Part 4 item 1 sentence that step 7 replaces; #115/#116/#117 also touch skill-auto-pipeline, suite-mark.mjs and auto-pipeline.sh. Say that after a merge, **Covers** stays before the finish Suite cut. (evidence: finish-without-second-suite.md:91, :96; ship-by-script.md:30)
4. In step 12, replace "or the owner-values PR" with "or by a hand edit of .claude/bootstrap.json and then render.mjs <repo> --rehash". OWNER_VALUES does not list optional path lists. (evidence: render.mjs:352, :388)
5. In example step 2, drop "no 12-minute suite" or name the measurement it comes from. (evidence: fast-lane-parent.md:13, :16)
6. In step 5, say that the Flaky rule writes the `full run failed — fix round` line in one sentence (once), not as a copy before each hand-over. (evidence: SKILL.md:168, :175)

ADD THESE EDGE CASES:
- A failed between-sessions suite result that cannot be used, after the launcher's start full deleted the mark: Covers must not skip.
- The checklist row: never name `.plans/` in pipeline.unitPaths (the run's own report and mark files can be under it).

Do not change anything the validation did not flag.
```
