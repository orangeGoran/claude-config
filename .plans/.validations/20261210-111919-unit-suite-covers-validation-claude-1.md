**Validation round:** 1

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

The design is sound. `covers full` before the Suite cut does stop the launcher from running the suite between sessions. Skipping the suite against the merge base is safe for the paths the owner lists. One verify command points at a test file that no longer exists. That is the only blocking item. The others are wrong test expectations in the plan's fixture and some text that does not match.

### Blocking issues

- [Commands / Discrepancy] `test/handoff-pilot.test.mjs` does not exist. Commit 42a6758 ("remove the pilot-only parts") deleted it, and `ls test/` does not list it. The plan uses it in Affected files (the last paragraph, line 85), in Step 8 ("Run ... `node --test test/handoff-pilot.test.mjs`"), in Tests ("`test/handoff-pilot.test.mjs` passes unchanged") and in How to verify (line 170). — evidence: plan lines 85, 112, 147, 170; `ls /Users/gorantubic/Workspace/claude-config/test` (no such file); `git log -- test/handoff-pilot.test.mjs` → 42a6758 — `node --test <missing file>` fails, so the run stops at Step 8 and at verify for a reason that has nothing to do with the work. — Fix: remove the command and every sentence about handoff-pilot. The only test that runs the template `suite-mark.selftest.mjs` is `test/bootstrap-project.test.mjs:2137-2146`, which renders it and runs it. `grep -rln suite-mark.mjs test apps` finds only that file.

### Non-blocking concerns

- [Tests / Discrepancy] The fixture helper `repo()` always edits `src/app.js` on the `work` branch (`suite-mark.selftest.mjs:39`, `put('src/app.js', 'export const app = 2;\n')`). With `unitPaths: ["^src/"]`, every case of the plan that expects exit 0 fails on this fixture: "edits `scripts/tool.js` → `not covered: 1 changed files`", "version-only `package.json` → `0 changed files`" and "only `.plans/` and `changelog.d/` → exit 0". They give exit 1 with `covered: src/app.js`. — Suggestion: in Tests, say that the `covers full` fixture first restores `src/app.js` to its base text (or commits a base with no edit), so the expected counts hold.
- [Discrepancy] The Timeline line text does not match across the plan. Step 5 (line 109) mirrors the e2e rule: `<gate>: covers full exit <code> — <its output>`, and "the line ends with `— skipped`". That gives `final unit-suite run: covers full exit 0 — not covered: … — skipped`. But the Goal example (line 17), Harness constraints (line 155) and Open point Step 12 (line 116) write `covers full exit 0 — skipped — not covered: …`. The owner's first-run check searches for the wrong text. — Suggestion: use the Step 5 form in all four places. It is the e2e precedent at `skill-auto-pipeline/SKILL.md:212`.
- [Wording] Step 5 says "a Scoped gate that falls back to a full run also gets item 2". Scoped gate item 3 (`skill-auto-pipeline/SKILL.md:153`, tested verbatim at `test/bootstrap-project.test.mjs:2332`) sends the run to "the full run of the **Final run**". After the renumbering, "the full run" is the new item 3, not item 2. So the text sends the fallback past `covers full`, and the plan says the opposite. — Suggestion: choose one. Either change item 3 to "→ the **Final run** below from item 2" (and update the assertion at :2332), or drop the claim. Either choice is safe: the Suite cut needs the gate `final unit-suite run`, so a Scoped-gate fallback never cuts.
- [Docs: current state] Some sentences become partly untrue once the Final run can skip: "The pipeline's Final run runs "Test (full)" once at the end" (`skill-3-test/SKILL.md:159`); "the pipeline's final unit-suite run runs "Test (full)"" (`skill-2-implement/SKILL.md:37,70`, asserted at `test/bootstrap-project.test.mjs:2411-2412`); "the Final run in Part 4 runs the full suite on the tree that is pushed" (`skill-6-finish/SKILL.md:70`, Part 1 item 8, which the plan read). — Suggestion: add "(or skips it, `covers full`)" where it fits, or say in the plan why the text stays.
- [Design / Scope] `covers full` looks only at the change against the merge base. A branch that touches `src/` and then gets a comment-only edit in `scripts/` from finish Part 1 still runs the suite again in Part 4: `check full` exits 1, and `covers full` exits 1 because `src/` is in the branch change. The Findings evidence is only fixed when the whole branch is outside the unit paths. One safe extension: when `check full` exits 1 and a good mark exists, also match the files changed since the mark (`changedEntries()`, as `covers e2e` does). No match means a green suite on the same unit-visible tree, so it can be reused. — Suggestion: add it, or write it down as a known limit in Decisions.
- [Docs] The new `contracts.md` row leaves out the `render.mjs <repo> --rehash` note that the `pipeline.e2ePaths[]` row has (`references/contracts.md:179`): a hand edit counts at once, then a rehash keeps the dashboard from showing a bootstrap update. — Suggestion: copy that clause.
- [Test] The renamed case at `suite-mark.selftest.mjs:579` has the title "covers takes only the suite e2e and no --base or --version-file", which becomes wrong. — Suggestion: rename the test as well, not only its line 583.

Verified correct (no action): every quote of `suite-mark.mjs` (header lines 19-37, `USAGE` lines 70-79, `e2ePathsOf()` 286-303, `coveredPaths()` 306, `normalVersionFile()` 311, `changeOf()` 338-349, `parseArgs()` 486-511, `main()` covers branch 573-587, catch branch 594-602); the `## Unit-suite runs` Final run items 1-2 and the Suite cut (`skill-auto-pipeline/SKILL.md:154-167`); the ship Step 3 "One exception" sentence (`skill-5-ship/SKILL.md:133`, asserted exactly at `test/bootstrap-project.test.mjs:2481`); the Step 5 `Checks:` rule sentence (`skill-5-ship/SKILL.md:294`, asserted at `:2523`); finish Part 4 item 1 (`skill-6-finish/SKILL.md:123`); `checkParams()` e2ePaths rule (`render.mjs:252-259`); `usageRows` (`render.mjs:624-631`); `SUITE_MARK_ROWS` (`test/bootstrap-project.test.mjs:2126-2134`); the Final run test `between(units, '- **Final run**', '- **Flaky rule**')` (`:2357`) and the fresh-sessions test (`:4808-4810`), which stays green with a new item 2 before **Suite result**; `run-report.mjs:524` counts any row that ends with `(suite-mark covers)` as skipped, whatever its name; the roadmap "Fast lane" quote (`docs/roadmap.md:39`).

Launcher check: `auto-pipeline.sh` (template) runs the suite between sessions only in `run_suite_between`. `start_session` calls that function only when `next_fresh_phase` finds a new `handoff: written; … suite full runs between sessions; then <phase> continues` line (`auto-pipeline.sh:603-616, 861-866`). If `covers full` exits 0 before the Suite cut, the session writes no such line, so the launcher runs no suite. Confirmed.

Other consumers: only `(e)` in Fresh sessions refers to a Final run item number ("from item 1", `skill-auto-pipeline/SKILL.md:97`), and it stays valid. The row label `Suite mark: covers (pipeline runs)` appears only in `render.mjs:629`, `test/bootstrap-project.test.mjs:2130` and this repo's own rendered `AGENTS.md`. `AGENTS.md.tmpl:120` says "the suite-mark rows" in general, so it needs no change. No code in `apps/` reads Timeline lines that start with `final unit-suite run`.

Safety of skipping against the merge base: `changeOf()` runs `git merge-base HEAD <base>` and compares the work tree (committed, uncommitted and untracked) with that commit. Deleted files count as changed. An unknown submodule is listed under `unknown`, and the plan treats it as covered. After the ship merge, the merge base is the base tip, so `change` is only the branch's own delta. A suite that sees none of those paths tests code that is the same as the base. This holds as long as `pipeline.unitPaths` lists everything the runner reads, and the "when in doubt, list it" guidance covers that. Not verified: whether each real project's runner reads only its listed roots. That is an owner answer, checked on the first run (Open point).

### Edge cases the plan should address

- npm projects: a release version bump also changes `package-lock.json` (its root `version` fields). The version-file mask does not apply to the lockfile, so `^package-lock\.json$` in `unitPaths` makes every run "covered". This is safe but removes the benefit. Say it in the checklist row, or mask the lockfile's root version the same way.
- The branch edits `.claude/bootstrap.json` itself, for example to narrow `unitPaths`. `covers full` reads the branch's own list. The same is true for `covers e2e`, so say it is accepted.
- `covers full` exits 2 on bad answers in the Final run of the re-entry session after a Suite cut. Item 3 then reads the suite result as today. Worth one test assertion on the order (item 2 before **Suite result**).
- Finish Part 4 after a green ship run plus a finish edit outside the unit paths, on a branch that also changed `src/`. The suite runs again (see the Design concern).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`test/handoff-pilot.test.mjs` is missing; the rest is verified)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint; CLI cases cover success, usage, bad input, bad base)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (skill-2/3/6 sentences say the Final run always runs)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all have allow rules: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`, and no deny rule matches; but the handoff-pilot command targets a missing file)

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove every use of test/handoff-pilot.test.mjs: the paragraph after Affected files, the run command in Step 8, the line in Tests, and the line in How to verify. The file was deleted in commit 42a6758. The template self-test runs through test/bootstrap-project.test.mjs (lines 2137-2146). (evidence: plan lines 85, 112, 147, 170; ls test/ does not list it)

SHOULD FIX:
1. In Tests (suite-mark.selftest.mjs), state that the covers full fixture restores src/app.js to its base text first: repo() always edits src/app.js on the work branch, so with unitPaths ["^src/"] every exit-0 case would exit 1 with "covered: src/app.js". (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:39)
2. Use one Timeline form everywhere: "<gate>: covers full exit 0 — <its output> — skipped" (Step 5, the covers e2e precedent). Fix the Goal example, Harness constraints and Step 12, which write "covers full exit 0 — skipped — …". (evidence: plan lines 17, 109, 116, 155; skill-auto-pipeline/SKILL.md:212)
3. Settle how the Scoped gate fallback reaches covers full. Scoped gate item 3 says "→ the full run of the **Final run** below", and after the renumbering that is item 3, not item 2. Either change the text to "from item 2" and update the assertion at test/bootstrap-project.test.mjs:2332, or drop the claim in Step 5. (evidence: skill-auto-pipeline/SKILL.md:153; plan line 109)
4. Update the sentences that say the Final run always runs "Test (full)", or say why they stay: skill-3-test/SKILL.md:159, skill-2-implement/SKILL.md:37 and 70 (asserted at test/bootstrap-project.test.mjs:2411-2412), skill-6-finish/SKILL.md:70.
5. Add the "then render.mjs <repo> --rehash" clause of the e2ePaths row to the new pipeline.unitPaths[] row of references/contracts.md. (evidence: references/contracts.md:179)
6. Rename the self-test "covers takes only the suite e2e and no --base or --version-file" as well, because its title becomes wrong. (evidence: suite-mark.selftest.mjs:579)
7. Decide, and write down in Decisions, whether covers full also reuses a green mark when the files changed since the mark match no unit path. Without it, finish Part 4 still runs the suite again after an edit outside the unit paths on a branch that changed src/. (evidence: suite-mark.mjs:573-587 covers e2e uses changedEntries since the mark)

ADD THESE EDGE CASES:
- npm: a version bump also changes package-lock.json, so listing it makes every run "covered" (safe, but no skip); say so in the checklist row.
- A branch that edits .claude/bootstrap.json itself (covers full reads the branch's own list; same as covers e2e).
- Re-entry after a Suite cut: covers full (item 2) runs before the Suite result paragraph; assert the order.

Do not change anything the validation did not flag.
```
