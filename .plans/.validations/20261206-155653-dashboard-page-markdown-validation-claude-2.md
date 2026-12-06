**Validation round:** 2

## Plan validation: 20261206-155653-dashboard-page-markdown.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are correct and complete. Every harness that would break after step 4 is covered by steps 6 to 8. What is left is small: stale `CUR_ISSUES` wording in two test strings, more `finally` churn than needed for `sprintPage()`, and a browser fixture that cannot show a `#12` link without a GitHub origin remote.

### Blocking issues

None.

### Round-1 fixes: checked against the repo

- C1 (owner-ask harness): `apps/dashboard/test/dashboard.test.mjs:6240` picks `^function md\(src, breaks\)`. Step 7 removes it and passes `inline`, `md`, `mdState` as parameters with no `const md`. Correct: the body of that harness (6238-6243) has no other `md` declaration.
- X1 (`prPage()`): `prSections()` reads `BT` (`apps/dashboard/page/app.js:2765`, `fenceRe`), `prBodyHtml()` reads `esc` (`app.js:2842`), and `prTaskRender()` reads `md` (`app.js:2833`). Step 7 keeps `TEXT_SRC.BT`/`TEXT_SRC.esc` and passes `inline`, `md`, `prImgSrc`, `mdState`. Correct and complete. The remaining `prPage()` tests (5813 onward) do not call `setPr`/`setIssues` (`grep -n "setPr|setIssues"`: only 5734 and 5757-5810, all moved).
- Checklist harnesses: 6324 (`ckCondBarHtml`), 6356 ("keeps CUR_ISSUES") and 6590 (`sprintPage()`) keep their own `const md = …` stub, and take `inline` and `mdState` as parameters. No name clash. In "keeps CUR_ISSUES", the stub reads the `mdState` parameter, which is the same object that the module `inline()` reads. Correct. `checklistHtml()` saves and restores the field itself (`app.js:8082`, `8253`).
- "a bare #123" (5700-5722): `inlineFn` and the two `let CUR_…` lines go, `inline` and `mdState` become parameters, and the source assert at 5721 is rewritten. Correct.
- Plan numbering: the parent `.plans/20261205-210714-dashboard-split-parent.md:32-37` lists plan 5 (this plan) and plans 6-10 as `not written yet`. The plan Goal/Context agree.
- Step 10: `docs/roadmap.md:45` says "Five plans; … plans 2 to 5 are not written yet. A UI library is an open decision for after plan 5." Step 10 changes the count, the entries and "after the page split" (parent line 41). Correct.
- Step 5 quotes: `apps/dashboard/pr-images.mjs:2` and `apps/dashboard/test/pr-image-cases.mjs:2-3` match the quoted text exactly.
- Removed imports: `dashboard.test.mjs:18-19` (`prImageTarget`, `PR_IMAGE_CASES`). Only the moved allow-rule test (5754-5765) uses them. Correct. `PR_ID`/`PR_ASSET`/`FENCE3` stay, because `NEW_PR_BODY` (5740) and later tests use them. The plan says so.
- escA scan (5672-5677): it reads only `app.js` today. The renderer text (`app.js:397-530`) has no `="' + esc(` form, so the widened scan passes on the moved code and covers future modules.
- New unit tests: `textM.esc` reads no other name (`app.js:71`), so `'const esc = ' + textM.esc + ';'` is a valid copy. The `mdState` text check does not depend on test order.

### Harness sweep after step 4 (no gap found)

- `const esc`/`const BT` picks: 15 `pick(...)` lines (4895, 4929, 4939, 5281, 5297, 5683, 5704, 5728, 6239, 6324, 6356, 6505, 6590, 7016, 7049), plus `line('const BT =')` (376), `src.match(/^const esc …/)` (5013) and `pageBlock(page, 'const esc = ', '\n')` (4665). All of them are covered by step 6 (moved) or step 7. `watch.test.mjs:252` and `:283` are covered by step 8. The module-level IIFEs `collectChip`, `upgradeChip` and `runButtons` (4892-4943) run at file load. `TEXT_SRC` next to `pageBlock()` (~line 396) is declared before them, so this works.
- Local stubs that need no change: 1170, 4090, 5547, 6016, 6131, 7106 (parameter `esc`), and 4881 (parameter `md`).
- `CUR_ISSUES`/`CUR_PR_IMG` outside `dashboard.test.mjs`: none in `apps/plans-mac/test`, root `test/`, `scripts/`, `apps/plans-mac/src` or `docs/` (grep). `test/pr-update.test.mjs:238` picks only `syncView()`. `apps/plans-mac/test/build.test.mjs` reads only the `window.dashboard` hooks.
- No test asserts on text inside the renderer block of `app.js` other than the harnesses above (grep for `primg`, `mdfold`, `mmd`, `fenceRe`, `// --- rendering ---`).

### Non-blocking concerns

- [Docs / consistency] After step 7, the test text still names `CUR_ISSUES` in two places: the assert message `'CUR_ISSUES is back after each call'` (`dashboard.test.mjs:6475`) and the comment `the CUR_ISSUES check above` (`dashboard.test.mjs:6494`). The **Breaking changes** grep would keep showing them, and the last bullet of step 7 ("Find any other harness that the grep … still shows") would point at them. Suggestion: rename both to `mdState.issues`, and add a step-7 check: `grep -nE "CUR_ISSUES|CUR_PR_IMG" apps/dashboard/test/dashboard.test.mjs` gives no line.
- [Scope / churn] Step 7 asks each test that calls `sprintPage()` to put both `mdState` fields back in a `finally`. That is 8 tests (`grep -c "sprintPage()"`), and none of them writes `mdState`: `checklistHtml()` restores the field itself. Suggestion: reset the fields at the start of the `sprintPage()` helper (and of the other harness helpers). Use a `finally` only in a test that writes `mdState` directly ("keeps mdState.issues", "a bare #123" and the moved tests).
- [Not verified: plan 4] "Plan 4's case 'every relative import … resolves' covers `./text.js` inside `markdown.js` with no new code." This holds only if plan 4's test resolves `./<f>.js` relative to the importing file (`/js/markdown.js` → `/js/text.js`), not relative to `/`. Plan 4 is not merged, so this cannot be checked now. Suggestion: in step 1, open that test. If it resolves every import against `/`, extend it in this plan.
- [Not verified: plan 4] The new end-to-end case hard-codes `content-type: text/javascript; charset=utf-8`. Suggestion: take the value that plan 4's `sendJs()` sends (step 1 opens it), so the case does not fail on a charset spelling.
- [Tests] The import-name unit test matches `\b<name>\b` in `app.js`. `md` also matches `'.md'` file names, and `inline` matches CSS strings. This gives no false failure, because both names are imported, but the test proves less than it says. Optional: strip comments and string literals first, or accept this and say so.
- [Breaking changes] The grep in **Breaking changes** (`const (esc|BT) = ` with a space after `=`) does not find the `line('const BT =')` form (`dashboard.test.mjs:376`). The plan names that test explicitly in step 6, so nothing is missed. Optional: widen the pattern to `const (esc|BT) =`.

### Edge cases the plan should address

- Browser test fixture with no GitHub remote: `issuesUrlFor()` (`apps/dashboard/server.mjs:230-237`) gives `''` when `origin` is not a `github.com` URL. Then the `#12` of the fixture plan is never a link, and the check "a `#123` link to the project's issues" passes on both sides without testing anything. The made-up project needs `git remote add origin https://github.com/example/acme-web.git`.
- A thrown assert in a harness that sets `mdState.prImg` (the moved PR picture tests): the `finally` reset covers it. Already in the plan, keep it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 4 files: not merged yet, taken as given)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; plan 4's rows and access)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (two stale `CUR_ISSUES` strings in the test file)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`grep -c` exits 1 on no match; `changelog-validate.mjs --base` exists; `changed`/`internal` are valid values)

```
Update the plan at .plans/20261206-155653-dashboard-page-markdown.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 7, rename the assert message 'CUR_ISSUES is back after each call' and the comment 'the CUR_ISSUES check above' to name mdState.issues, and add the check: grep -nE "CUR_ISSUES|CUR_PR_IMG" apps/dashboard/test/dashboard.test.mjs gives no line (evidence: apps/dashboard/test/dashboard.test.mjs:6475, :6494).
2. In step 7, reset both mdState fields at the start of the sprintPage() helper (and the other harness helpers), and ask for a finally only in the tests that write mdState directly, not in all 8 sprintPage() tests (evidence: dashboard.test.mjs:6585; checklistHtml restores the field itself, apps/dashboard/page/app.js:8082 and 8253).
3. In step 1, open plan 4's test "every relative import … resolves" and confirm that it resolves './text.js' relative to /js/markdown.js. If it resolves against '/', extend it in this plan (evidence: Wiring & registration, last paragraph of the plan).
4. In the new end-to-end case, take the expected content-type from plan 4's sendJs(), not a hand-written string (evidence: Tests → End-to-end tests, third bullet).

ADD THESE EDGE CASES:
- Browser test: the made-up project needs an origin remote such as https://github.com/example/acme-web.git, or issuesUrlFor() gives '' and the #12 link check proves nothing (evidence: apps/dashboard/server.mjs:230-237).

Do not change anything the validation did not flag.
```
