**Validation round:** 3

## Plan validation: 20261129-085802-pr-body-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests / assertion cannot pass] The test "Order with a browser test, tickets and the sheet" checks that "the indexes of `## Summary`, `## Screens`, `## Needs you`, `## Findings`, ... grow in this order" in `between(ship, 'Sections:', '## Step 5.5')`. It also checks that `<!-- decision-sheet:start v1 -->` comes "before `## Findings`". But Step 2's own `## Summary` bullet writes the text `## Findings` inside the Summary part: "A branch that adds two entries ...: copy each, in file name order, and add an `open` line to `## Findings`." Evidence: plan line 110 (Summary bullet) against line 141 (test). Effect: `indexOf('## Findings')` finds the Summary text, which comes before `## Screens` and before the part 1 marker. A correct implementation then fails two assertions, and the run stops at test or verify. This is the same kind of trap as round 2 F1 and F2. Fix: match heading lines only (`/^## Findings$/m` and the same for each name, with the index of the match), or change the Summary text to "add an `open` line under Findings" (no `## `). Check the other names the same way: with today's text, only `## Findings` has an earlier mention.

### Non-blocking concerns

- [Template syntax] `@@IF@@` / `@@IFNOT@@` are whole-line blocks only, and `render.mjs` fails on a leftover `@@…@@` in the output (`skills/bootstrap-project/references/contracts.md:157`, `:161`). Three quoted texts of the plan put a directive inside a sentence: Step 6 (`pr-feedback` item 2, "With `@@IF MOD_CHANGELOG@@`: copy the changelog entry ..."), Step 4 (commit mode, "with `@@IFNOT MOD_CHANGELOG@@` at most 2 sentences"), and Step 2 ("with `@@IF CHANGELOG_SUMMARY@@` its `summary` text first"). Suggestion: say in each step that the gated part becomes its own lines between `@@IF …@@` and `@@END@@` (for example a sub-list of item 2), and that the `@@IFNOT MOD_CHANGELOG@@` variant of pr-feedback Step 6 keeps the old Summary.
- [Tests / commit mode without a browser test] The test "Commit mode in the same order" uses `bootstrapRepo()`, which has no browser test (`render.mjs:443`: role `backend`, empty `appUrl` in `references/bootstrap.example.json:157-160`). It asserts `## Screens` in the commit-mode block. Step 4 says "Keep the `@@IF@@` vars of Step 5 (`HAS_BROWSER_TEST`, `HAS_TICKETS`) for the Screens part", which an implementer can read as "only with a browser test". Suggestion: say that the `@@IFNOT HAS_BROWSER_TEST@@` variant writes `## Screens` with `None: this project has no browser test`, as Step 5 does.
- [Gate / pair with no row] Step 1 maps each picture pair to the **Done when** row it shows. Gate row c (Step 3) then requires that "each picture of each comment is in at least one block". A pair of a changed view that no Done when row names (for example a side effect on a second screen that `/skill-3-test` Step 2.5 took, `skill-3-test/SKILL.md:110`: "one `changeShot` pair ... for each view the plan changes") goes into no `### <k>.` block. Effect: a hard gate fail, `BLOCKED — browser test`, with no PR. Suggestion: one rule for a pair that shows no row (for example a last block `### Other screens` with those pairs, which row c accepts).
- [Tests / claim] The CI test says it "Fails when ... Step 2 puts a part outside the markers". It runs the workflow script on bodies that the test writes by hand, so no Step 2 text goes into it. It is a guard of the workflow (plan line 149). Suggestion: drop that half of the claim; the Order test and the "Needs you heading inside part 1" test cover Step 2.
- [Tests / template order] The test "Needs you heading inside part 1" needs `<!-- decision-sheet:start v1 -->` before the first `## Needs you` in the Step 5 range. Step 2 also has the text "No sheet was made: the heading `## Needs you`, the line `None` and no markers" (plan line 115). When the implementer puts that sentence above the marker in the fenced block, the test fails. Suggestion: say that the no-sheet sentence goes after `<!-- decision-sheet:end -->`, or write it without `## ` ("the Needs you heading").
- [Commit mode / data source] Step 4 gives the commit-mode `## Screens` "one `### <k>.` block per **Done when** row with its result". In commit mode, `skill-5-ship` Step 4 (the source of Met / Partly / Not met) does not run, and no other phase writes a per-row result (`grep "Done when"` hits only `skill-1-plan`, `skill-3-test:125`, `skill-5-ship`, `AGENTS.md.tmpl`). Suggestion: name the source (the tests and the verify report, with "how it was checked"), or write the row line with `Result: not checked (commit mode)`.
- [Edge / file name] Step 6.5 item 7 writes `<report dir>/<slug>-pr-body-live.md`. Diet 2 item 7.5 writes the same file (`.plans/20261127-230102-cross-repo-defect-tickets.md:210`). Both read the live body first, so the data is right. But a resumed session finds the file from an earlier session, and the Write tool refuses to overwrite a file that the session did not read. Suggestion: a name of its own (`<slug>-pr-body-board.md`), or "Read it first when it exists".
- [Breaking changes text] Line 101 says that the grep has "other hits [that] are the plan's **Browser test** section (not the body) and stay". With the `PR body's \*\*Browser test\*\* section` pattern there are no other hits (`skill-5-ship/SKILL.md:278`, `:288`, `decision-sheet/SKILL.md:54`, `:57` only). Suggestion: delete that half sentence.
- [Goal example] Step 4 of the example writes `Needs you: none.` (plan 1's text). Step 6 says the owner "sees `Needs you: None`". Suggestion: use `Needs you: none.` in both.
- [Not verified] A render with `p.modules.changelog = false` (the Summary test) is not tested in the repo today. Only `modules['decision-sheet'] = false` is (`test/bootstrap-project.test.mjs:1222`). `render.mjs:402` and `:680` handle it, but no render was run in this review.

### Edge cases the plan should address

- A picture pair that shows no Done when row (see above). Without a rule, the hard gate blocks the PR.
- The owner edits the `## Summary` text on GitHub by hand. `/pr-feedback` Step 6 then copies the entry again and overwrites the edit. The owner input makes the entry the one source, so this is by design. Say it in one line, so that the owner knows to edit the entry file.
- Two entries on one branch: Step 2 writes one hidden `<!-- changelog-entry: … -->` line. `pr-feedback` finds "the file" by that line. Write one hidden line per entry, and have `pr-feedback` read all of them.
- A resumed run where `<slug>-pr-body-live.md` exists already (see above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `skill-5-ship` Steps 2 (`:125`), 4 (`:158-183`), 5 (`:185-266`), 5.5 (`:269-299`), 6.5 (`:311-330`); `skill-auto-pipeline` `:80`, `:128`, `:164-167`; `pr-feedback` `:54`, `:118`, `:124`, `:130`; `decision-sheet` `:54`, `:57`; `AGENTS.md.tmpl:85`; `decision-sheet.yml:37`, `:46-61` (10-space indent); `splitPrBody()` `app.js:1979-1989`; test helpers `test/bootstrap-project.test.mjs:16`, `:112`, `:1102`, `:1104`; vars `render.mjs:675-696`; `skill-3-test/SKILL.md:110` (`changeShot`); `gh pr view*` / `gh pr edit*` in the run overlay (`auto-pipeline.sh:231`).
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `PR body`, `Open points`, `Browser test** section` in templates, references, docs, dashboard; the dashboard task-box count `server.mjs:1863` counts boxes in the whole body, so part 2 inside `<details>` keeps the count)
- [x] Wiring & registration matches the code (no new file, no new var)
- [x] Scope stays inside the goal; no open decision is taken silently (owner inputs of 2026-11-29 recorded; extra files justified, as accepted in round 1 and 2)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable, no HTTP API
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme/web`, `ana-po`)
- [x] Global rules affect every project respected (templates only)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the Order test cannot pass with the Summary text of Step 2
- [x] Docs: current state only respected
- [x] Contracts respected (plan 1 sheet names; no hand-written enum)
- [x] "How to verify" commands are real and can fail (both greps hit today: `skill-5-ship/SKILL.md:278,288,317,324,326`, `decision-sheet/SKILL.md:54,57`, `pr-feedback/SKILL.md:124`; `npm test` runs `test/*.test.mjs`, `package.json:8`)

```
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the test "Order with a browser test, tickets and the sheet", match the section names as heading lines (for example /^## Findings$/m, and the same for each name and for the "before ## Findings" marker check), or change the Step 2 Summary text "add an `open` line to `## Findings`" to "add an `open` line under Findings". Today the Summary text puts `## Findings` before `## Screens`, so indexOf-based order checks fail on a correct implementation. (evidence: plan line 110 against line 141)

SHOULD FIX:
1. Say in Step 2, Step 4 and Step 6 that each `@@IF …@@` / `@@IFNOT …@@` part becomes its own lines with `@@END@@` (whole-line blocks; render fails on a leftover directive), and say what the `@@IFNOT MOD_CHANGELOG@@` variant of pr-feedback Step 6 does with the Summary (keep the old one). (evidence: skills/bootstrap-project/references/contracts.md:157,161)
2. In Step 4 (commit mode), say that the `@@IFNOT HAS_BROWSER_TEST@@` variant also writes `## Screens` (`None: this project has no browser test`); the commit-mode test uses bootstrapRepo(), which has no browser test. (evidence: render.mjs:443, references/bootstrap.example.json:157-160)
3. Add a rule in Step 1 and Step 2 for a picture pair that shows no Done when row (for example a last block `### Other screens`), and let gate row c accept it; else the hard gate blocks the PR. (evidence: skill-3-test/SKILL.md:110; plan Step 3 row c)
4. In the CI test, delete "or when Step 2 puts a part outside the markers": the test uses hand-written bodies. (evidence: plan line 149)
5. In Step 2, put the "No sheet was made" sentence after `<!-- decision-sheet:end -->`, or write it without `## `, so that the "Needs you heading inside part 1" test holds. (evidence: plan line 115 against line 145)
6. In Step 4 (commit mode), name the source of each Done when result, or write `Result: not checked (commit mode)`. (evidence: skill-auto-pipeline/SKILL.md:164-167; no phase writes a per-row result)
7. In Step 6.5 item 7, use a file name of its own (for example `<slug>-pr-body-board.md`) or "Read it first when it exists"; diet 2 item 7.5 writes `<slug>-pr-body-live.md` too. (evidence: .plans/20261127-230102-cross-repo-defect-tickets.md:210)
8. In Breaking changes, delete "the other hits are the plan's **Browser test** section (not the body) and stay": the narrowed grep has no other hits. (evidence: plan line 101)
9. In the Goal example step 6, write `Needs you: none.` as in step 4. (evidence: plan lines 17, 19)

ADD THESE EDGE CASES:
- A picture pair that shows no Done when row.
- An owner edit of the `## Summary` on GitHub is overwritten when a skill copies the entry again: the owner edits the entry file.
- Two changelog entries: one hidden `<!-- changelog-entry: … -->` line per entry, and pr-feedback reads all of them.
- A resumed run where the live-body file of Step 6.5 exists already.

Do not change anything the validation did not flag.
```
