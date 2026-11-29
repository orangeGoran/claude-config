**Validation round:** 2

## Plan validation: 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: C1 (second `inline()` harness), C2/X4 (toggle compares with the current saved value), C3 (old app on 4912, not the live 4899), X1 (manual redirects + `imageHostOk()` per hop), X2 (cache key `proj.root#n#id`, membership first), X3 (stream read with cancel), X5 (per-segment decode and encode), C-s1..C-s10 and the CRLF / duplicate-title / failed-read edge cases are all in the plan and match the code. Two round 1 fixes are incomplete (blocking 1 and 2 below).

### Blocking issues

- [Tests / harness] The "Membership first, per PR" endpoint test makes a real network request to github.com. The plan says the `evil.example` address makes `readImage()` refuse "so nothing is downloaded", but Step 1 `attachmentUrl()` says: no allowed address, but `html` holds `id` → return `https://github.com/user-attachments/assets/<id>` (and the unit test at plan line 166 asserts exactly this for an `evil.example` address). `github.com` is an allowed host (plan line 43), so `prImage()` calls `readImage(url)` with the global `fetch` inside `npm test`. — plan lines 133, 142, 166, 190; `apps/dashboard/test/dashboard.test.mjs:28-29` ("so no test ever talks to GitHub"); plan Harness constraints line 196 ("The tests cannot reach GitHub"). — The test passes for the wrong reason (GitHub answers 404 or a login page, or the network is off), it can wait up to the 20 s `AbortSignal.timeout`, and it breaks the test file's no-GitHub rule. — Fix: make the per-PR test need no download. Let `FAKE_GH` branch (a) write `<FAKE_GH_DIR>/body-<n>.html` (number from `a[3]`), and test: PR 8 body without the id → 404 and a `pulls/8` html line in `calls.log`; PR 7 body without the id → 404 and a `pulls/7` line. Do not put the asset id in any body that a test serves unless the server has a test-only way to turn downloads off. Correct the sentence "so `readImage()` refuses the host and nothing is downloaded".

- [Tests / round 1 fix C-s5 incomplete] The page twin-rule test sets `CUR_PR_IMG = { project: 'acme-web', number: 40 }` and `CUR_ISSUES = 'https://github.com/acme/web/issues/'` "(the repo of each row)", but Step 7 says `prImgSrc()` reads the repo from `CUR_PR_IMG.repo`, "not `CUR_ISSUES`". — plan line 146 vs line 174. — Done as written, every allowed own-repo row ((b), (c)) gives `''` in the page and an object on the server, so the test fails, or the implementer "fixes" `prImgSrc()` to read `CUR_ISSUES` again (the defect round 1 removed: `app.js:4932` and `app.js:5391` swap `CUR_ISSUES` in other renderers). — Fix: in the test, set `CUR_PR_IMG = { project: 'acme-web', number: 40, repo }` per row, with `repo` from the row; drop the `CUR_ISSUES` sentence.

### Non-blocking concerns

- [Edge cases / task numbers] Step 9 says a fence is "a line that starts with three backticks"; `taskLines()` uses `/^\s*```/` (leading white space allowed). — `apps/dashboard/server.mjs:2005`; plan line 150; the Reference section says "fences skipped as in `taskLines()`". — An indented fence that holds `## ` or a box splits differently; the server then refuses the tick (count check at `server.mjs:2055`), so no wrong write, but the box does not work. Use the same `/^\s*```/` rule and add one test row with an indented fence.
- [Security / membership] Membership is a plain substring test of `html` for the id, and the plain-address fallback downloads when the id is anywhere (text, an unrelated URL). The download is still limited to GitHub hosts and image bytes, and the owner's own gh login reads only what the owner may see, so no data leaks to another user. Consider: membership only when the id is in an `<img src>` (or `<a href>`) of an allowed host, and the fallback only then. This also removes the network call of blocking 1.
- [Edge case / remembered fold] When the owner opens "Checks and details" once to tick a part 2 box (Goal step 6), `prSecOpen['Checks and details'] = true` is saved, and the fold then starts open on every later PR. This contradicts the owner's "keeps Checks and details folded" default for later PRs. Consider not saving the choice for `prfold` items, or saving it per PR. Say which in "Decisions taken for the owner".
- [Allow rule detail] WHATWG `new URL()` resolves `..` and `%2e%2e` before the path check: `https://github.com/acme/web/raw/main/../x.png` becomes `/acme/web/raw/x.png` (ref `x.png`, empty path). The table expects `null`, which holds only when an empty path is refused. Step 1 should say "at least one path segment".
- [imageCache] Step 1 does not say whether a picture larger than `maxBytes` is refused before or after the oldest entries are deleted, nor what `set` of an existing key does (double count of bytes). State "check the size first; an existing key is deleted first".
- [Node fetch, not verified] `readImage()` relies on Node's `fetch` giving the real 3xx status and `location` header with `redirect: 'manual'`. The unit tests use a fake `fetchImpl`, so they cannot prove it. Not verified here (no network allowed). The signed `private-user-images` address answers 200 directly, so only the public fallback depends on it; the post-merge manual check covers it. Also cancel the body of a 3xx answer (`r.body?.cancel()`) before the next hop.
- [Concurrency] Two requests for the same picture at once both download (no shared promise for picture downloads, unlike `prHtml()`). Harmless, but the page draws a PR again after an action (`app.js:1839`, `app.js:1956`). Consider a pending-promise map keyed like the cache.
- [Parent drift] The parent plan entry 6 "Files" names the server helper `prBodyHtml()`; this plan renamed it `prHtml()` in round 1. — `.plans/20261127-233245-hands-off-pipeline-parent.md:184`. Context only; the run can fix the parent line.
- [Own-repo pictures] The own-repo branch serves any image of the repo at any ref, with no check that the PR body names it. It is local-only and image-only, so acceptable; say it in the decision on line 42 so a reader does not think the membership rule covers both kinds.

### Edge cases the plan should address

- An indented fenced block (inside a list) that holds a `## ` line or a `- [ ]` box — the section split and the box numbers must match `taskLines()`.
- The owner opens the "Checks and details" fold on one PR — decide whether the next PR starts with it open.
- An image URL whose path resolves to an empty path after `..` normalisation — must be refused in both twins.
- The same picture requested twice at the same time (repaint after an action) — two downloads today.
- A test body that holds a real-looking asset id — must never lead to a real download in `npm test`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`inline()` app.js:174, `md()` :187, `splitPrBody()` :1979, `drawPr()` :1992, `gh()` server.mjs:1738, `prDetail()` :1976, `taskLines()` :2002, `/api/pr` :3872, `/api/chat/image` :3864, `crossSiteReason()` :144, `issuesUrlFor()` :185, `FAKE_GH` test:30, harnesses test:324 and :2654, `escA` app.js:3445, CSS vars app.css:5-13)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `inline(`, `prbody`, `splitPrBody` only in app.js, app.css, dashboard.test.mjs)
- [x] Wiring & registration matches the code (import after `./insights.mjs` at server.mjs:44; `npm test` glob `apps/*/test/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the per-PR scope test is wrong: blocking 1)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (twin-rule test contradicts Step 7: blocking 2)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in `.claude/scripts/`)

```
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the "Membership first, per PR" endpoint test so that no request can reach GitHub: Step 1 attachmentUrl() returns https://github.com/user-attachments/assets/<id> whenever the HTML holds the id, and github.com is an allowed host, so the current test downloads for real. Let FAKE_GH branch (a) write <FAKE_GH_DIR>/body-<n>.html (n from a[3]); test PR 7 and PR 8 each with a body that does not hold the id: 404 and a pulls/7 and a pulls/8 html line in calls.log. Remove the sentence "so readImage() refuses the host and nothing is downloaded". State in Harness constraints that no endpoint test serves a body that holds the requested asset id. (evidence: plan lines 133, 166, 190, 196; apps/dashboard/test/dashboard.test.mjs:28-29)
2. In the test "The page allow rule matches the server rule", set CUR_PR_IMG = { project: 'acme-web', number: 40, repo } per row (repo from the row) and remove the CUR_ISSUES sentence: Step 7 makes prImgSrc() read CUR_PR_IMG.repo, so the test as written fails on every own-repo row. (evidence: plan lines 146 and 174; apps/dashboard/page/app.js:4932, :5391)

SHOULD FIX:
1. In Step 9, detect a fence with the taskLines() rule /^\s*```/ (leading white space allowed) and add a prSections test with an indented fence that holds a "## " line and a "- [ ]" box. (evidence: apps/dashboard/server.mjs:2005; plan line 150)
2. Decide whether the "Checks and details" fold choice is saved (opening it once to tick a box makes it open on every later PR); record the choice under "Decisions taken for the owner" and in Step 10. (evidence: plan lines 35, 154, Goal step 6)
3. In Step 1 prImageTarget(), require at least one path segment after the ref (new URL() resolves .. and %2e%2e first). (evidence: plan lines 132, 165)
4. In Step 1 imageCache(), check the size limit before any delete, and delete an existing key before set. (evidence: plan line 135)
5. In Step 1 readImage(), cancel the body of a 3xx answer before the next hop. (evidence: plan line 137)
6. Consider making membership need the id inside an <img src> or <a href> of an allowed host, and the plain-address fallback only then. (evidence: plan lines 133, 142)
7. Say in the cache decision that the membership check covers user-attachments pictures only; own-repo pictures need only the allow rule. (evidence: plan line 42, Step 4 repo branch)

ADD THESE EDGE CASES:
- An indented fenced block in a list that holds a "## " line or a task box.
- The owner opens the Checks and details fold on one PR, then opens another PR.
- An image URL whose path is empty after ".." normalisation.
- The same picture requested twice at the same time.

Do not change anything the validation did not flag.
```
