**Validation round:** 6

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

The round 5 edits are correct against the repository. I found no blocking issue. There are three small non-blocking points about wording and consistency.

### Blocking issues

None.

### Non-blocking concerns

- [Consistency] The decision bullet "No skip after a failed full run" still opens with "After a failed full run (a Final run, or a Scoped gate that fell back to one)". The Goal (plan line 12) now also lists "a failed suite between sessions", and the same bullet adds that case only at its end — plan:38 vs plan:12 — Add "or a failed suite between sessions" to the opening parenthesis, so that the Goal and the decision say the same thing.
- [Wording vs code] The **Covers** condition says the newest `suite full between sessions: exit` line "is not `exit 1`". The launcher writes `exit $exit_text — $result`, where `$exit_text` is the raw exit code or `not run` (template `auto-pipeline.sh:794`). The **Suite result** bullet already uses "its `exit:` is exactly 1" (template `skill-auto-pipeline/SKILL.md:157`). A model that reads `exit 127` or `exit 137` cannot read it as `exit 1`, so this is not a defect. — plan:116 — For the same style as the Suite result bullet, you can write "is not exactly `exit 1`" (and update the pinned test string at plan:165 to match).
- [Parent consistency] Step 12 now says that the owner-values flow asks only for the `OWNER_VALUES` keys (correct: `render.mjs:352`). The parent plan's rollout line still says "the owner fills `pipeline.unitPaths` … in the interview or the owner-values PR" (`.plans/20261210-111918-fast-lane-parent.md:50`). Step 11 already edits the parent plan — Let step 11 also change that rollout line to "in the upgrade interview, or by a hand edit of `.claude/bootstrap.json` and `render.mjs <repo> --rehash`", or record why it stays. (The parent is context only, so this point is not about the parent's own validity.)

### Edge cases the plan should address

- None new. I checked the round 5 condition against these paths: (a) "to PR" mode, a between-sessions `exit 1` that is used, where the Flaky rule writes the fix-round line; (b) "stop at verify" and "full" modes, a between-sessions `exit 1` that is never used, where the new condition stops **Covers** and the Suite cut is already spent, so the ordinary path runs; (c) between-sessions `exit 0` with a failed `record`, where **Covers** can run and the green result stands; (d) between-sessions with a signal or `not run`, where the tree is the same as at the cut, so **Covers** gives the same answer as before the cut. All four follow the plan's rules.

### Round 5 edits checked

- **Covers condition (`exit 1` line).** The launcher writes `- <time> — suite full between sessions: exit <code> — <result file>` (template `auto-pipeline.sh:794`, root copy `.claude/scripts/auto-pipeline.sh:785`). The condition text is the same in step 5 (plan:116) and in the test (plan:165). The Suite result bullet's "in "stop at verify" and "full" modes … a failed result there is never used" is at template `SKILL.md:157`. The launcher's `start full` deletes the mark (`suite-mark.mjs:551`).
- **Flaky-rule sentence after the header.** The header "(after a failed full run, before `/skill-3-test` Step 3 item 2a):" is at `SKILL.md:168`. "The run failed, as today, when:" is on the same line, and "`/skill-3-test` Step 3 item 2a decides" is at `SKILL.md:175`. So the order assertion (plan:165) is right to avoid the bare "item 2a", which the header holds. The existing order test `test/bootstrap-project.test.mjs:2382-2389` (failed-test count → SIGSEGV → flaky full → … → record full) still passes, because the new sentence comes before all of them and holds none of those strings.
- **Existing Final-run assertions still hold.** `test/bootstrap-project.test.mjs:2358`: the **Covers** text has no "check full", "start full" or "record full". `test/bootstrap-project.test.mjs:4809-4810`: Suite result → Suite cut → "Right before it, run:" stays in order, because **Covers** goes between the first two and does not name `**Suite cut**`. The "the report has no line with `suite full runs between sessions` yet" pin (`:4814`) is not touched by this plan.
- **Context bullet on shared files.** #103 step 4 rewrites the Suite cut bullet and step 9 appends to Part 4 item 1 (`.plans/20261209-025957-finish-without-second-suite.md:91,96`), as the plan says.
- **Step 12.** `render.mjs --rehash` exists (`render.mjs:7,1538,1587`). `OWNER_VALUES` is at `render.mjs:352`.
- **Goal.** "a later green run can still be reused with `check full`" agrees with `check full` (`suite-mark.mjs:588-593`) and with the fact that a mark is written only by a successful `record`.

### Other claims re-checked

- `suite-mark.mjs`: `e2ePathsOf` `:286`, `coveredPaths` `:306`, `normalVersionFile` `:311`, `changeOf` `:338` (it returns `{change, unknown}` and computes its own merge base), `changedEntries` `:219`, `readMark` `:249` (private, in the same file), `listPaths` `:276`, `ALWAYS_CHANGED` `:59`, `ignored` `:95`, `changedPaths` `:115`, `oneLine` `:87`. `parseArgs` `:490` rejects `covers` with a suite other than `e2e`. `:509` rejects `--base`/`--version-file` for non-`start` commands: step 2 must change that rule for `covers full`, and it says so. The `catch` at `:596` deletes a mark only for `start`/`record`.
- Self-test: the test "covers takes only the suite e2e and no --base or --version-file" with `run(r, 'covers', 'full', '--report', REPORT)` is at `suite-mark.selftest.mjs:579-583`. `REPORT` is under `.plans/` (`:22`), so the report and the mark files are ignored paths and do not change the `n` counts.
- `render.mjs` `checkParams()` e2ePaths rule `:252-257`; the `usageRows` covers row `:629`; `checklist.md:78` "seven `suite-mark` rows"; `contracts.md:179`; `bootstrap.example.json:172`; `run-report.mjs:524` skipped rule; ship Step 3 sentence `skill-5-ship/SKILL.md:133`, reuse paragraph `:138`, Step 5 sentence `:294`; finish Part 4 item 1 sentence `skill-6-finish/SKILL.md:123`; test pins `test/bootstrap-project.test.mjs:2481,2523`. All of these are as the plan states.
- Roadmap "Fast lane" line (`docs/roadmap.md:39`) and parent item 1 (`fast-lane-parent.md:39`) match step 11's "from" text.
- How to verify: `node --test*` (`.claude/settings.json:38`), `grep *` (`:25`), `node .claude/scripts/changelog-validate.mjs*` (`:46`), `node .claude/scripts/check-slot.mjs *` (`:36`). No deny rule (`:52-67`) matches. Both scripts exist under `.claude/scripts/`.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint; the CLI cases cover success, usage, bad input and the read-only rule)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In the decision bullet "No skip after a failed full run", change the opening parenthesis "(a Final run, or a Scoped gate that fell back to one)" to "(a Final run, a Scoped gate that fell back to one, or a failed suite between sessions)", so it matches the Goal (evidence: plan line 12 vs plan line 38).
2. Optional: in step 5 and in the Tests pin, write "is not exactly `exit 1`", the same style as the Suite result bullet's "its `exit:` is exactly 1" (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157; templates/core/dot-claude/scripts/auto-pipeline.sh:794).
3. In step 11, also change the parent plan's rollout line "the owner fills `pipeline.unitPaths` and `pipeline.fastLane` in the interview or the owner-values PR" so it agrees with step 12 (the upgrade interview, or a hand edit of `.claude/bootstrap.json` plus `render.mjs <repo> --rehash`) (evidence: .plans/20261210-111918-fast-lane-parent.md:50; skills/bootstrap-project/scripts/render.mjs:352).

ADD THESE EDGE CASES:
- (none)

Do not change anything the validation did not flag.
```
