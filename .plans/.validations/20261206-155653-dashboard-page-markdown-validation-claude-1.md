**Validation round:** 1

## Plan validation: 20261206-155653-dashboard-page-markdown.md

**Verdict:** APPROVE WITH CHANGES

Scope of this check: the plan's claims about today's code (the renderer block of `app.js`, the `CUR_ISSUES` / `CUR_PR_IMG` uses, the harnesses in `test/dashboard.test.mjs` and `test/watch.test.mjs`, the `pr-images.mjs` header) against the repo. The state after plan 4 (`.plans/20261206-153220-dashboard-page-modules.md`) is taken as given.

Confirmed true:
- `app.js:396` `// --- tiny markdown renderer (headings, lists, tables, fences, links, #issues) ---`, `inline` at :397, `prImgSrc` at :432, `md` at :461, `mdLive` at :518, `// --- rendering ---` at :532.
- `const BT` at :27, `let CUR_ISSUES = '';` at :35, `let CUR_PR_IMG = null; …` at :36, `const esc` at :71 (the only `const esc` in `app.js`), `const escA` at :4407.
- The `md()` comment "four backslashes: this page is a template literal, and the regex needs \s, not s" is at :464, and the string at :465 has two backslashes, so the comment is wrong today, as the plan says.
- Every `CUR_ISSUES` / `CUR_PR_IMG` line outside the block: :1239, :2074, :2100-2101, :2174/:2186, :2194/:2205, :3008-3021, :6860-6862, :8078-8082/:8253. The keep-and-restore form matches the plan.
- `chatItemHtml` at :2100 is `  const keep = CUR_ISSUES; CUR_ISSUES = chatIssues(c && c.p);`, so the new source assert regex of step 7 matches after step 4.
- `pr-images.mjs:2` says "The page has a twin of the allow rule, prImgSrc() in page/app.js".
- `prImgSrc` and `mdLive` have no caller outside the block apart from `mdLive` at `app.js:2178`. So the import list `mdState, inline, md, mdLive` is complete.
- `watch.test.mjs:252` (`autoChips`) and `:283` (the lane `drawer`) pick `^const esc = ` and `^const escA = `. No BT and no renderer.
- `dashboard.test.mjs`: 15 `pick(/^const (esc|BT) = …/)` lines, plus `:376` (`line('const BT =')`, a moved test), `:4665` (`pageBlock(page, 'const esc = ', '\n')`, Fleet) and `:5013` (`src.match(/^const esc = .*$/m)`, chat tabs). The harnesses at `:1170` and `:4090` define their own `esc` and need no change.
- `Function.prototype.toString` of the arrow `esc` gives its exact source. `'const esc = ' + textM.esc + ';'` is a valid line, and `JSON.stringify('`')` gives `"`"`.
- `npm test` globs `apps/*/test/*.test.mjs` (`package.json:8`), so it picks up `markdown.test.mjs`. `changelog-validate.mjs` accepts `kind: changed`, `audience: internal` (`:33-34`).
- The `Waits for` line matches `PLAN_RE` in `apps/dashboard/watch.mjs:7`.

### Blocking issues
- [Discrepancy / missing harness] Step 7 bullet 5 handles the harness of "checklistHtml shows the owner ask, the lead chats, the rounds picker and the go list" only with "remove `inlineFn` and the two `let CUR_…` lines; pass `inline` and `mdState`". That harness also picks the real `md()` out of `app.js`: `pick(/^function md\(src, breaks\) \{[\s\S]*?\n\}$/m)` at `apps/dashboard/test/dashboard.test.mjs:6240`. After step 4, `md` is not in `app.js`, so the `assert.ok(m, 'app.js has …')` of that `pick` (`:6236`) fails. The Breaking-changes grep `function md\(` does not find this line: in ERE, `\(` is a literal `(`, and the test text is `function md\(src` (backslash before the paren). — Why it breaks: the step as written leaves a red test, and the implementer must invent a fix. — Fix: for that harness, also drop the `function md` pick and pass `md` (`mdM.md`) as a third `new Function` parameter. Do not add a `const md` stub there: a `const md` next to a parameter `md` is a SyntaxError. Also add `function md\\\(|function md\(` (or plain `function md`) to the Breaking-changes grep.
- [Parent plan contradiction] In the parent plan, this plan is item 5 itself, and the drawers, the chat panel, the PR tabs, settings and the rename are items 6 to 10 (`.plans/20261205-210714-dashboard-split-parent.md:32-37`). The plan says something else in three places:
  - Goal (plan line 13): "the first child plan of item 5 … Later groups of item 5 (drawers, chat panel, PR tabs, settings and the setup guide, the rename of `app.js`) are separate child plans".
  - Context: "Open decisions … UI library (after plan 5)". The parent says "after the page split (plans 5 to 10)" (`:41`).
  - Step 10 writes into `docs/roadmap.md` "the first child plan of plan 5".
  Today `docs/roadmap.md:45` says "Five plans" and "plans 2 to 5 are not written yet".
  — Why it breaks: the roadmap gets wrong text, and the plan must not contradict its parent. — Fix: call this plan "plan 5 of the parent plan" and the later groups "plans 6 to 10". In step 10, give the roadmap line the parent's count (ten plans) and name plan 5 as planned, in the form of the other entries. Take the UI library wording from the parent ("after plans 5 to 10").

### Non-blocking concerns
- [Docs: current state only] The header of `apps/dashboard/test/pr-image-cases.mjs:2-3` says "the page twin prImgSrc() (page/app.js)" and "dashboard.test.mjs checks that the page rule gives the same answer". After this plan, both parts are wrong (the twin moves to `page/js/markdown.js`, and the test moves to `test/markdown.test.mjs`). The file is not in Affected files. — Add it, with the same one-line change as step 5.
- [Dead code] After step 6 moves "the PR picture allow rule…", `import { prImageTarget }` and `import { CASES as PR_IMAGE_CASES }` (`dashboard.test.mjs:18-19`) have no user left in `dashboard.test.mjs`. `PR_ID` is used only through `PR_ASSET`, and `PR_ASSET` (`NEW_PR_BODY`, `:5742`) and `FENCE3` (`:5839`, `:5844`, `:5961`) stay. — Tell step 7 to remove the two unused imports.
- [Shared module state] `mdState` is now shared by every harness in one test file, where each harness had its own `let CUR_ISSUES` before. Only `prPage()` resets it at its start (step 7). The #123 test resets "at the end", but not in a `finally`, so a failed assert there leaves `mdState.issues` as a function, and the later checklist and sprint harnesses then link `#41`. That gives a second, misleading failure. — Reset `mdM.mdState` at the start of every harness factory that passes it (`sprintPage()`, the checklist and `ckCondBarHtml` harnesses, the #123 test), and reset at the end in a `finally`, as the plan's own decision says.
- [Test strength] The unit test "`mdState` starts as `{ issues: '', prImg: null }`" proves the start value only when it runs before any test that writes the state. A moved test that forgets its reset makes it fail for a reason that has nothing to do with the start value. — Put it first in the file, or check `Object.keys(mdState)` and the types only.
- [Harness constraint] `'const esc = ' + textM.esc` copies only the function's text. If `esc` later reads another name of `text.js` (for example a shared map), every harness breaks with a ReferenceError. — Add one line to Harness constraints: `esc` stays self-contained, or the harnesses take it as a parameter.
- [Sibling check] The test "a value in an attribute is escaped with escA()…" (`dashboard.test.mjs:5672-5677`) scans only `page/app.js`. After the move, the renderer code is outside its scan. The renderer is clean today (it uses `href()`), but a later edit in `page/js/` has no lint. — Extend the scan to `page/js/*.js`, or note it in Open items.
- [Discrepancy] The Example (plan line 19) names `drawPlan`. No such function exists. `mdState.issues = p.issuesUrl || ''` comes from `CUR_ISSUES = p.issuesUrl || ''` at `app.js:1239`, inside `renderDetail()` (`:1214`). — Name `renderDetail`.
- [Count] "About 20 test harnesses" (Decisions) has a grep but no measured number. The grep gives 15 `pick` lines in `dashboard.test.mjs`, plus 3 other forms (`:376`, `:4665`, `:5013`) and 2 in `watch.test.mjs`. — Write the measured counts.
- [Template] No **Endpoint access** section. `/js/markdown.js` and `/js/text.js` are new served paths, even though plan 4's generic rows create them. — Add a one-row table ("the same as `/js/<file>.js` of plan 4") or "None: served by plan 4's rows, same access".
- [Not verified] Ticket `#64`: no read of GitHub was made.

### Edge cases the plan should address
- A harness that passes `md` or `inline` as a `new Function` parameter and also keeps a `const md = …` or `const inline = …` line in its body gives a SyntaxError ("Identifier has already been declared"). Each changed harness keeps exactly one declaration of each name.
- `mdState.issues` as a function is called as `mdState.issues(+n, before)`, with `this === mdState` (before, `this` was undefined). `chatIssues()` returns arrows today, so nothing changes. Note it in a comment in `markdown.js`.
- A test that fails between "set `mdState`" and "reset" leaks state into later tests of the same file. Use `finally` everywhere (see above).
- The purity check strips comments with a regex. It must not eat code (for example `/\*\*([^*]+)\*\*/g` at `app.js:417` holds `\*` and not `/*`). An over-strip only makes the check weaker, so it cannot fail falsely, but it can pass falsely. Mirror plan 4's stripper exactly.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`drawPlan` does not exist; the `function md` pick at `:6240` is missing from step 7)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done; the grep misses `:6240`, and `pr-image-cases.mjs` is not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine; the numbering contradicts the parent)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint logic; plan 4 covers 403 and 404 of `/js/*`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`pr-image-cases.mjs` header; roadmap count)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261206-155653-dashboard-page-markdown.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7, for the harness of "checklistHtml shows the owner ask, the lead chats, the rounds picker and the go list", also remove pick(/^function md\(src, breaks\) …/m) and pass md (mdM.md) as a new Function parameter next to inline and mdState. Do not add a const md stub there. Extend the Breaking-changes grep so that it finds this line (for example plain "function md"). (evidence: apps/dashboard/test/dashboard.test.mjs:6236-6240)
2. Use the parent plan's numbering: this plan is plan 5, and the drawers, chat panel, PR tabs, settings and the rename are plans 6 to 10. Fix the Goal, the Context ("UI library: after plans 5 to 10") and step 10. Step 10 also updates the plan count of the roadmap line ("Five plans" → the parent's count). (evidence: .plans/20261205-210714-dashboard-split-parent.md:32-41, docs/roadmap.md:45)

SHOULD FIX:
1. Add apps/dashboard/test/pr-image-cases.mjs to Affected files and Steps: its header names prImgSrc() in page/app.js and says dashboard.test.mjs runs the page twin; both move. (evidence: apps/dashboard/test/pr-image-cases.mjs:2-3)
2. In step 7, remove the imports of prImageTarget and PR_IMAGE_CASES from dashboard.test.mjs, which have no user after the move. (evidence: apps/dashboard/test/dashboard.test.mjs:18-19, :5756-5759)
3. Reset mdM.mdState at the start of every harness factory that passes mdState (sprintPage(), the checklist and ckCondBarHtml harnesses, the #123 test), and at the end in a finally. (evidence: apps/dashboard/test/dashboard.test.mjs:5699-5722, :6585-6596)
4. Make the unit test "mdState starts as { issues: '', prImg: null }" run first in markdown.test.mjs, or check only its keys and types.
5. Add to Harness constraints: esc stays self-contained, because the harnesses copy its source text with toString().
6. Change "drawPlan" in the Example to renderDetail(). (evidence: apps/dashboard/page/app.js:1214, :1239)
7. Write the measured harness counts in place of "About 20": 15 pick lines plus 3 other forms in dashboard.test.mjs, 2 in watch.test.mjs.
8. Add an Endpoint access section: /js/markdown.js and /js/text.js have the same access as plan 4's /js/<file>.js rows.
9. Extend the escA() attribute scan test to page/js/*.js, or list it as an Open item. (evidence: apps/dashboard/test/dashboard.test.mjs:5672-5677)

ADD THESE EDGE CASES:
- A harness with md or inline as a parameter must not also declare const md / const inline (SyntaxError).
- mdState.issues as a function is now called with this === mdState; chatIssues() returns arrows, so no change. Say so in a comment.
- A failed assert between setting and resetting mdState leaks into later tests; reset in finally.
- The comment stripper of the purity test mirrors plan 4's exactly, so it cannot strip code and pass falsely.

Do not change anything the validation did not flag.
```
