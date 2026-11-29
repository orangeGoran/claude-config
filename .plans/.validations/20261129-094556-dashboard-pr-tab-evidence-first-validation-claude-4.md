**Validation round:** 4

## Plan validation: 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

### Round 3 edits: check

- One exact `isOpen`: done. Step 10 (plan line 161) has `(t, def) => def ? (prSecOpen[t] != null ? prSecOpen[t] : true) : !!prFoldOpen[p.key + '\n' + t]`, `const prFoldOpen = {};` next to `prMoreOpen` (`app.js:1991`), the saving listener only on `details.prsec[data-sec]`, and the fold listener memory only. This matches the decision at plan line 50 and the `prBodyHtml` test at line 190.
- Own-repo call: done. `prImageTarget()` returns `owner` and `repo` (line 139). Step 4 builds `'repos/' + t.owner + '/' + t.repo + '/contents/...'` (line 150). The e2e test checks `repos/acme/web/contents/docs/shot.png?ref=main` in `calls.log` (line 200). The FAKE_GH branch (b) regex reads `a[3]`, which is right for the args `['api', '-H', 'Accept: ...raw', 'repos/...']`.
- Backslash refused: done (decision line 47, Step 1, two table rows).
- Image step before the inline-code step: done (Step 8). A new side effect is listed under Edge cases.
- Unclosed or stray `<details>`: done (decision line 48, Step 9, the "broken tags" test).
- PR numbers 17, 27 and 28: done. None of them is used elsewhere (`dashboard.test.mjs` uses PR 7).
- Browser-test fake `gh`: described (line 217). One gap is below.
- `readImage()` cancels on every early return: done (Step 1). A missing test assert is below.

### Blocking issues

None.

### Non-blocking concerns

- [Steps / wording] Step 9 says the box listener sends `count()` as `count` (plan line 159). Step 10 says "The task box listener stays as it is (`n` counts over all items in body order)" (line 161). Today the listener sends `count: n`, and `n` is a local of `drawPr()` (`app.js:2099`, `app.js:2110`). After the move to `prTaskRender()`, `n` no longer exists in `drawPr()`. An implementer who reads Step 10 literally keeps `count: n`, and every tick then throws a `ReferenceError`. Only browser step 3 would catch it. Suggestion: in Step 10, write "the task box listener sends `count: tr.count()`; the rest stays as it is".
- [Tests / harness] The "Bad requests" e2e test says "No `gh api -H Accept: application/vnd.github.html+json` line in `calls.log` for these" (plan line 197). `calls.log` is shared by the whole file and only grows (`dashboard.test.mjs:33`, read whole at `:1367`). If the PR 17, 27 or 28 cases run first, the assert fails even when the code is right. Suggestion: count the html lines before and after the bad requests, and assert that the count did not change (or check only the new tail of the log).
- [Tests] The allow-rule table's expected shape is `{ kind, ref, segments }` (line 172). It does not assert `owner` and `repo`, which the round 3 fix added. The row `https://github.com/Acme/Web/blob/...` must give `owner: 'acme', repo: 'web'` (spelled as the `repo` argument, line 139). Only the lowercase e2e case covers this today. Suggestion: add `owner` and `repo` to the expected value of the (b) and (c) rows.
- [Tests] The `readImage` test for "`content-length` over `max`" asserts only that `getReader()` was not called (line 177). Step 1 also requires `r.body?.cancel()` on that return. Suggestion: also assert that `cancel()` was called.
- [Browser test] The browser-test fake `gh` (line 217) does not say what it answers to `gh repo view --json mergeCommitAllowed,...`. `mergeSettings()` runs `JSON.parse(r.out)` on that answer (`server.mjs:1917-1920`), and `prDetail()` awaits it (`server.mjs:1996`). Non-JSON output throws, and the PR tab then shows an error, not the layout under test. The test `FAKE_GH` passes only because its `a[1] === 'view'` branch also answers `repo view` with JSON (`dashboard.test.mjs:36`). Suggestion: say that the fake answers `repo view` with `{"mergeCommitAllowed":true,"squashMergeAllowed":true}` and the compare call with `0`.
- [Affected files / wiring] `prFoldOpen` (Step 10) is not in "Affected files" (line 106), which lists `prSecOpen` / `savePrSec()` but not the new in-memory map. Suggestion: add it to the `drawPr()` bullet.
- [Robustness] `prSecOpen[t] != null` reads inherited keys. A section titled `constructor` or `toString` then always starts open, until the viewer toggles it once. Suggestion: use `Object.hasOwn(prSecOpen, t)` (or `Object.create(null)` after the parse, plus a check that the parsed value is a plain object).

### Edge cases the plan should address

- An image inside inline code, for example `` `![x](https://github.com/user-attachments/assets/<id>)` ``. The image step now runs first and replaces the image with mark `\u00000\u0000`. The inline-code step then wraps that mark in `parts[1] = '<code>\u00000\u0000</code>'`. The final restore (`app.js:184`) runs once and does not enter that inner part. So raw NUL characters and a `0` show in the PR text. Fix: in the final restore, repeat until no mark is left, or restore the inner marks when the code part is built. Add a row to the "inline() pictures" test.
- The `dash-pr-sections` value is valid JSON but not an object (for example `"x"` or `[]`). `|| {}` does not catch it. Writes to a string are then ignored without an error, so the choice is never kept. Same fix as the `Object.hasOwn` item above.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`inline()` `app.js:174`, `splitPrBody()` `:1979`, `prMoreOpen` `:1991`, `drawPr()` `:1992`, the `render` closure `:2100`, the viewer selector `:3798`; `gh()` `server.mjs:1738`, `prDetail()` `:1976`, `taskLines()` `:2002`, `issuesUrlFor()` `:185`, `crossSiteReason()` `:144`, `/api/pr` `:3872`, `/api/pr-file` `:3890`, `/api/chat/image` `:3864`, the `./insights.mjs` import `:44`; `FAKE_GH` `dashboard.test.mjs:30`, harnesses `:325` and `:2665`, `pageBlock()` `:345`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `prbody`, `prmore` and `prdec` are used only in `app.js` and `app.css`; only the two listed harnesses cut out `inline()`)
- [x] Wiring & registration matches the code (`npm test` glob `apps/*/test/*.test.mjs` takes the new file; `pr-image-cases.mjs` is not matched)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (403 cross-site; another PR, 28; no tenant model)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (the insertion point "the description as formatted text" exists at `docs/plans-dashboard.md:259`)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in `.claude/scripts/`; the `CUR_PR_IMG` grep is a manual list check, and the tests carry the real failure)

```
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 10, replace "The task box listener stays as it is (`n` counts over all items in body order)" with a sentence that says the listener sends `count: <prTaskRender result>.count()`, because `n` moves into prTaskRender() and `count: n` would throw a ReferenceError (evidence: apps/dashboard/page/app.js:2099, :2110; plan Step 9 line 159).
2. In the "Bad requests" e2e test, compare the number of `vnd.github.html+json` lines in calls.log before and after the bad requests, not "no line at all": calls.log is shared by the whole test file (evidence: apps/dashboard/test/dashboard.test.mjs:33, :1367).
3. Add `owner` and `repo` to the expected value of the allow-rule (b) and (c) rows, so the `Acme/Web` row asserts `owner: 'acme', repo: 'web'` (evidence: plan Step 1, line 139).
4. In the readImage "content-length over max" test, also assert that `body.cancel()` was called (evidence: plan Step 1, line 144).
5. In the Browser test, say that the fake gh answers `repo view --json ...` with a JSON object and the compare call with `0`, because mergeSettings() runs JSON.parse on it (evidence: apps/dashboard/server.mjs:1917-1920, :1996).
6. Add `prFoldOpen` to the app.js bullet of Affected files.
7. Read the saved fold choice with `Object.hasOwn(prSecOpen, t)`, and reset prSecOpen to {} when the parsed value is not a plain object.

ADD THESE EDGE CASES:
- An image inside inline code: the inline-code part wraps the image mark, and the single restore pass (apps/dashboard/page/app.js:184) leaves raw NUL marks. Restore until no mark is left, and add a test row.
- A `dash-pr-sections` value that is valid JSON but not an object ("x", []).

Do not change anything the validation did not flag.
```
