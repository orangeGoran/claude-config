**Validation round:** 3

## Plan validation: 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

Most round 2 edits are correct and complete: `attachmentUrl()` exact match with no fallback (Decision line 46, Step 1, Step 4, tests), per-PR `body-<n>.html` in Step 6, the fence rule with leading white space (Step 9, matches `taskLines()` at `apps/dashboard/server.mjs:2005`), path segments from the original string (Step 1), the `imageCache` order (Step 1 and its test), the redirect-body cancel and the stream errors (Step 1). One round 2 edit is not complete: the "fold state in memory only" edit. Step 10 still gives the old `isOpen` code and a listener selector that also matches the fold, so the fold closes again after every box tick.

### Blocking issues

- [Discrepancy / round 2 edit F5 not complete] Step 10 contradicts itself on the fold state, and the code it gives makes the "Checks and details" fold close after each box tick. Evidence: (1) Step 10 gives `prBodyHtml(secs, render, (t, def) => prSecOpen[t] != null ? prSecOpen[t] : def)`. That one `isOpen` is used for `sec` and `fold` items (Step 9: `fold` → "the same with class `prfold` and `isOpen(title, false)`"). For a fold it reads `prSecOpen`, not `prFoldOpen`, which contradicts the next sentences ("`isOpen` for a fold reads that map, else false"). (2) Step 10 says "for each `details[data-sec]` add a `toggle` listener" that saves to `localStorage`, then "This listener is only on `details.prsec`". But Step 9 says the fold HTML is "the same" as the `sec` HTML, so the fold also has `data-sec`, and the selector `details[data-sec]` matches it. Why it breaks: `prAct()` calls `drawPr(p)` again after each tick (`apps/dashboard/page/app.js:1954-1956`). If the implementer follows the literal code, the fold renders closed on that repaint, because `prSecOpen['Checks and details']` is not set and `def` is false. The owner opens the fold, ticks box 1, and the fold closes. If the implementer uses the `details[data-sec]` selector, opening the fold saves `"Checks and details": true` for all PRs, which is the round 2 F5 defect again. Fix: give one exact `isOpen`, for example `(t, def) => def ? (prSecOpen[t] != null ? prSecOpen[t] : true) : !!prFoldOpen[p.key + '\n' + t]`. Use the `details.prsec[data-sec]` selector for the saving listener and `details.prfold` for the in-memory one, or do not put `data-sec` on the fold. Declare `prFoldOpen` (for example `const prFoldOpen = {};` next to `prMoreOpen` at `app.js:1991`, or in the sections block) and list it in Affected files and Wiring. Add browser-test step (3b): open the fold, tick a box, and after the repaint the fold is still open.

### Non-blocking concerns

- [Test gap] The two endpoint tests "Attachment not in the PR" and "Membership first, per PR" both use `body-7.html`, and `prHtml()` keeps a body for 60 s (Step 4). If they run within 60 s of each other, the second test reads the cached first body. Its 404 and its `pulls/7` `calls.log` line then pass without proof that "id only as text and in `<a href>`" gives `null`. Evidence: plan Tests, End-to-end "Attachment not in the PR" and "Membership first". Suggestion: give the membership test its own PR number (for example `body-9.html` for PR 9, and PR 10 with no file), and count the html `calls.log` lines for that number.
- [Browser test harness] The browser test says "the `FAKE_GH` of the tests" answers PR #40 and PR #12 with different bodies. But `FAKE_GH` has one `body.md` for every PR number, and its `pr view` answer has only `body`, `baseRefName` and `headRefName` (`apps/dashboard/test/dashboard.test.mjs:34-37`). With that fake, `d.state` is undefined, so `open` is false: there is no merge box and no buttons, and the boxes are disabled (`app.js:1996`, `2102-2103`), so browser step (3) "tick a part 2 box" cannot run. `d.number` is undefined, so `prImgSrc()` builds `number=undefined`, the route answers 400 (Step 5), and the own-repo picture of step (1) does not show. Suggestion: describe the browser-test fake in the plan: a `pr view` answer per number with `number`, `title`, `state: "OPEN"` and `isDraft`, a body file per PR, and `list.json` entries for both.
- [Discrepancy] The browser test still says "one user-attachments picture whose id is not in `body.html`". Step 6 now reads `body-<n>.html`. Suggestion: write `body-40.html`.
- [Discrepancy] Decision line 33 says the `prdec` rule is "the same rule as `splitPrBody()`", but the two rules differ. `splitPrBody()` takes the first `## ` only inside the marked range, up to `decision-sheet:end` (`app.js:1980-1985`). Step 9 takes "the first `sec` after the first line that holds" the marker, with no end bound. Consider a body with only the part 2 marker, inside the fold (for example a hand edit, or a sheet with no part 1). With Step 9, the `prdec` style goes to the first top-level section after the fold, for example `## Defects in other repos`. Suggestion: give `dec` only when the first marker line is at the top level and the `## ` line comes before the next `decision-sheet:end` line.
- [Edge / backslash] Step 1 takes the path from the original string but the host from `new URL()`. `new URL()` reads `\` as `/` for `https:`, so `https://github.com\@x/acme/web/raw/main/x.png` has host `github.com`, and the original-string path after the first `/` can still pass. Both functions refuse the same input only when the implementer picks the same "end of host" rule. This is not a security hole, because the server only calls `gh` for the own repo, and an attachment must still match `body_html`. Suggestion: refuse any `src` that holds `\`, or require the original string to start with `https://<host>/` exactly. Add one row to `CASES`.
- [Edge / alt with inline code] Step 8 runs after the inline-code step, so an alt such as ``![the `filter` box](...)`` holds the `\u0000<k>\u0000` mark. The final restore (`app.js:184`) does not scan again inside `parts`, so the alt attribute keeps NUL characters. Suggestion: resolve the code marks in the alt to their plain text before the alt is escaped.
- [Wiring] The Wiring table says `server.mjs` imports `imageHostOk`, but the Step 3 import line does not have it (only `readImage()` uses it inside the module). Suggestion: make the two agree.
- [Tests] `readImage` tests do not check the round 2 additions: (a) the 302 answer's `body.cancel()` was called before the next hop, and (b) a `reader.read()` that throws gives `null`. Only "a fetch that throws" is covered. Suggestion: add both assertions, so the tests fail when Step 1 skips them.
- [Resource] When `content-length` is over `max`, or `!r.ok`, Step 1 returns `null` but does not cancel the body. Suggestion: call `r.body?.cancel()` on every early return, as for redirects.

### Edge cases the plan should address

- A body with a top-level `<details>` that has no matching `</details>` (a hand edit). With Step 9, every `## ` section after it goes into the fold and starts folded, so the owner does not see them. Suggestion: end the fold at the end of the body only when no top-level `## ` follows, or fall back to the old layout.
- A `</details>` line at depth 0 with no opener. The depth must not go below 0, or every later `## ` line stops counting as top level.
- A picture added on github.com within 60 s of the last `body_html` read gives 404 until the cache entry expires (Step 4). This is acceptable, but write it under Known limits.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`inline()` app.js:174, `md()` 187, `splitPrBody()` 1979, `prMoreOpen` 1991, `drawPr()` 1992, viewer listener 3797-3810, `gh()` server.mjs:1738, `prDetail()` 1976, `taskLines()` 2002, `/api/pr` route 3872, `/api/pr-file` 3890, `/api/chat/image` 3864, `crossSiteReason()` 144, `issuesUrlFor()` 185, `FAKE_GH` test:30-40, harnesses test:321-325 and 2662-2666)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only the two `inline()` harnesses; no test cuts out `drawPr()` or `splitPrBody()`)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `imageHostOk` import row vs Step 3; `prFoldOpen` not declared
- [x] Scope stays inside the goal; no open decision is taken silently (parent entry 6 and roadmap agree; parent lists no open decision for it)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (attachment success cannot be tested with no network; documented in Harness constraints)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists; `kind: changed` is in `KINDS`)

```
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the fold state rule in Step 10 exact and consistent. Replace the `isOpen` literal with one that reads `prSecOpen` for a `sec` (default true) and the in-memory `prFoldOpen[p.key + '\n' + title]` for a `fold` (default false), for example `(t, def) => def ? (prSecOpen[t] != null ? prSecOpen[t] : true) : !!prFoldOpen[p.key + '\n' + t]`. Put the saving `toggle` listener on `details.prsec[data-sec]` only, not on `details[data-sec]` (Step 9 gives the fold the same `data-sec` attribute), or leave `data-sec` off the fold in Step 9. Declare `prFoldOpen` (next to `prMoreOpen`, or in the sections block) and list it in Affected files and Wiring. Add a browser-test step: open the fold, tick a box; after the repaint the fold is still open. (evidence: plan Step 9 "fold → the same", Step 10; apps/dashboard/page/app.js:1954-1956, where prAct() calls drawPr() again after each tick)

SHOULD FIX:
1. Give the "Membership first, per PR" endpoint test its own PR numbers (for example body-9.html for PR 9, and PR 10 with no file), so the 60 s body_html cache from the "Attachment not in the PR" test (PR 7) cannot make it pass. (evidence: plan Step 4 cache; Tests, End-to-end)
2. In the Browser test, describe the fake gh: a `pr view` answer per PR number with number, title, state OPEN and isDraft, a body file per PR, and list.json entries for #40 and #12. The test FAKE_GH gives one body.md for every PR and no number or state, so the boxes are disabled and the picture URL has number=undefined. (evidence: apps/dashboard/test/dashboard.test.mjs:34-37; app.js:1996, 2102-2103)
3. In the Browser test, change `body.html` to `body-40.html`. (evidence: plan Step 6)
4. Make the prdec rule match splitPrBody(): give `dec` only when the first marker line is at the top level and the `## ` line comes before the next `decision-sheet:end` line, or delete "the same rule as splitPrBody()". (evidence: app.js:1980-1985)
5. Refuse a `src` that holds a backslash in prImageTarget() and prImgSrc(), and add one CASES row for it. (evidence: plan Step 1, the path from the original string but the host from new URL())
6. In Step 8, turn the inline-code marks in the alt into plain text before the alt is escaped. (evidence: app.js:178, 184)
7. Make the Wiring row and the Step 3 import line agree on imageHostOk.
8. Add readImage tests: a 302 answer's body.cancel() is called before the next hop, and a reader.read() that throws gives null. Cancel the body on every early return of readImage (over max, !r.ok).

ADD THESE EDGE CASES:
- A top-level <details> with no matching </details>: the later ## sections must not be hidden in the fold.
- A </details> line at depth 0 with no opener: the depth must not go below 0.
- A picture added on github.com within 60 s of the last body_html read gives 404 until the cache entry expires: write it under Known limits.

Do not change anything the validation did not flag.
```
