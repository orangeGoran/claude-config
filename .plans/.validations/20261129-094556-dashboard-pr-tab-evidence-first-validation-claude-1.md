**Validation round:** 1

## Plan validation: 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code well. Every symbol it names exists, the new names do not clash with existing ones, and the reference patterns (`chatImage()`, `/api/pr-file`, `groups.mjs` and its "no imports" test, `splitPrBody()`, `dash-pr-viewed`) are mirrored. The plan also closes a real XSS: today `inline()` puts a `"` from the Markdown address into `href` (`apps/dashboard/page/app.js:180`, `esc()` at `:59` does not escape quotes). Three items still give broken work: an existing page test that will throw, a fold-choice rule that can save the wrong value, and a browser-test comparison that points at the real dashboard.

### Blocking issues

- [Tests / breaking change] `inline()` will read `CUR_PR_IMG`, but only one of the two test harnesses that run `inline()` gets the declaration. — `apps/dashboard/test/dashboard.test.mjs:2654-2666` (the "checklistHtml shows what needs you first..." test) cuts `function inline(` ... `function md(` and declares only `BT`, `esc`, `escA` and `CUR_ISSUES`. The plan's Affected files and Step 11 add `let CUR_PR_IMG = null;` only to the harness at `:324` ("an answer still arriving"). — Step 8 makes `inline()` test `CUR_PR_IMG` on every call. In that harness the name is not declared, so you get a `ReferenceError` and `npm test` fails. Step 7 also puts `prImgSrc()` between `inline()` and `md()`, so it now falls inside that slice. — Fix: add `let CUR_PR_IMG = null;` to the harness at `dashboard.test.mjs:2656-2665` as well, and list it in Affected files and Breaking changes. Also say that every harness that runs `inline()` needs it (`grep -n "function inline(" apps/dashboard/test/dashboard.test.mjs` lists two today).
- [Edge case / wrong data] The toggle-save rule can lose a choice. — Plan Step 10: "saves `prSecOpen[title] = el.open` and calls `savePrSec()` only when `el.open` differs from the value `isOpen` gave". — Read literally, this compares against the value at render time. Example: Architecture renders open (default true). The owner folds it, so `false` is saved. Before any repaint, the owner opens it again. `el.open` is true, which equals the render-time value, so nothing is saved, and the next PR opens with Architecture folded. The browser test step (2) only folds and reloads, so it does not catch this. — Fix: compare `el.open` with the current effective value, `prSecOpen[title] != null ? prSecOpen[title] : def`, read when the event fires. Add browser-test step (2b): fold Architecture, open it again, reload, and check that it is open.
- [Browser test] The "old app" comparison points at the real dashboard. — Plan Browser test, "What to compare": "the old app on `http://127.0.0.1:4899` (main)". Port 4899 is the default of the live service (`apps/dashboard/server.mjs:56`, `docs/plans-dashboard.md:45`). — The real dashboard has no `acme-web` project, no fake `gh` on its PATH and the owner's real `HOME`. Steps (1) and (5) ("PR #40 old app", "PR #12 the same as the old app") cannot run there. To make them run, someone would have to edit the real registry or point the real service at a fake `gh`. That breaks the review limits and the "made-up data" rule. — Fix: run the old app as a second test dashboard from a checkout of `origin/main` (for example a scratch `git worktree add <scratch>/old origin/main`) on another port (for example `DASH_PORT=4912`). Give it the same scratch `HOME`, `PATH` with the fake `gh`, `DASH_NO_OPEN=1` and `DASH_WATCH_MS=0`. Stop it by its PID.

### Non-blocking concerns

- [Ambiguity] It is not clear whether `sec.src` holds the `## ` heading line. — Step 9 says for `fold` that the `<summary>` line "is not in `src`", but says nothing like it for `sec`. `prBodyHtml()` writes `inline(title)` in the `<summary>`. If `src` keeps the heading, `md()` also writes an `<h2>` (`app.js:219-221`), so every section shows its title twice. — Suggestion: say that `sec.src` starts after the `## ` line, and that `fold.src` holds neither `<details>`, `<summary>` nor the matching `</details>`. Otherwise a raw `&lt;/details&gt;` shows as text. Assert both in the "prSections: new body" test.
- [Ambiguity] It is not clear how a `<details>` line is matched or what happens to lines between items. — Step 9 says "`<details>` / `</details>` lines" but not whether that means the trimmed line equals the tag or the line starts with `<details`. It also does not say where the blank lines go between the `Checks:` line and `<details>`. — Suggestion: match `/^<details\b[^>]*>/` and `/^<\/details>/` on the trimmed line. Say that the lines between items go into a `text` item (it renders to nothing when blank).
- [Memory] `prImageCache` keeps at most 100 entries, but each one can be up to 10 MB (`PR_IMAGE_MAX`), so in the worst case it holds about 1 GB in the long-running service. — Plan "Decisions taken for the owner", "at most 100 pictures". — Suggestion: also cap the total bytes (for example 64 MB) and drop the oldest entries until the new one fits.
- [Scope of the cache] `prImageCache` is keyed by asset id only, and a hit skips the "is the id in this PR's body_html" check (Step 4, `attachment` branch). — An asset read for project A's private repo can then be served to a request for project B or for any PR number. The dashboard is local and has one user, so the risk is small, but the check is no longer per PR. — Suggestion: key by `proj.root + '#' + id`, or state on purpose that it is per process.
- [Twin rule drift] `prImgSrc()` reads the repo from the global `CUR_ISSUES`. Other renderers swap that global for a short time (`app.js:4932`, `app.js:5391-5438`). — Suggestion: put the repo in `CUR_PR_IMG` (`{ project, number, repo }` from `p.issuesUrl`) so the picture rule does not depend on `CUR_ISSUES`.
- [Wiring table] `dashboard.test.mjs` will also import `prImageTarget` from `../pr-images.mjs` and `CASES` from `./pr-image-cases.mjs`, for the "page allow rule matches the server rule" test. The Wiring table lists only `server.mjs` and `pr-images.test.mjs` as consumers. — Suggestion: add that row.
- [Test strength] "prBodyHtml: box numbers in body order" allows "a copy that uses the same `md()` and the `data-task` counter". A copy does not fail when the real `render` inside `drawPr()` changes. — Suggestion: drop the "or a copy" option. Instead, move `render` into a small named page function (for example `prRender(open)`) that both `drawPr()` and the test use.
- [Naming] `prBodyHtml` names two different functions: one in the page (items → HTML) and one in the server (fetch `body_html`). — Suggestion: rename the server one to `prBodyHtmlOf()` or `prHtml()` so grep and the report are not ambiguous.
- [FAKE_GH escaping] `FAKE_GH` is a template literal (`dashboard.test.mjs:30-40`), so the new regex `/\/contents\/docs\/shot\.png\?/` needs doubled backslashes there, as the existing lines have. — Suggestion: say this in Step 6.
- [Other image address forms] Older GitHub uploads (`https://user-images.githubusercontent.com/...`, `https://github.com/<owner>/<repo>/assets/<uid>/<uuid>`) show as links. — This is acceptable because plan 2 writes `user-attachments` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:182,240,243`). — Suggestion: name it in the decision on the allow rule, so a reviewer does not take it for a bug.
- [Own-repo base] The own-repo check compares against `origin` (`issuesUrlFor()`, `server.mjs:185-195`), but `gh api repos/{owner}/{repo}/...` resolves gh's base repo, which can be `upstream` or `gh repo set-default`. `/api/pr-file` has the same gap. — Suggestion: name it as a known limit.

### Edge cases the plan should address

- A body with CRLF line endings (a body that someone edited on github.com). — `prSections()` splits on `\n`, so the line `<summary>Checks and details</summary>\r` does not match exactly, and a new body falls back to the old layout. `md()` trims trailing whitespace (`app.js:215`), but the new matcher does not say that it does. Trim each line (or strip `\r`) before the layout and heading checks, and add one test row.
- Fold, open again, reload (see blocking item 2). — The remembered choice must follow the last toggle.
- Two top-level sections with the same title (for example two `## Findings` after a hand edit). — Both share one `dash-pr-sections` key. State that this is acceptable.
- A request for an attachment while the first `body_html` read for the same PR is still in flight. — The plan keeps the pending promise (Step 4), which is good. Say also that a rejected or failed promise is removed, so the next request tries again.
- Asset served from the cache for another project (see the cache-scope concern).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked: `inline()` `app.js:174`, `md()` `:187`, `mdLive()` `:239`, `splitPrBody()` `:1979`, `drawPr()` `:1992`, `prMoreOpen` `:1991`, `byId('prbody')` `:1839/:1952/:1956`, viewer listener `:3797-3810`, `CUR_ISSUES` `:31`; `gh` `server.mjs:1738`, `prViewRest` `:1952`, `prDetail` `:1976`, `taskLines` `:2002`, `crossSiteReason` `:144`, `issuesUrlFor` `:185`, `chatImage` `:3185`, `CHAT_IMG_TYPES` `:3532`, `json` `:3731`, routes `:3864/:3872/:3890`, `./insights.mjs` import `:44`; `FAKE_GH` `dashboard.test.mjs:30`, `pageBlock` `:345`; CSS vars `app.css:5-13`, `.mline.ok .ic` `:599`, `.prmeta .btns` `:617`; docs bullet `docs/plans-dashboard.md:259`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the second `inline()` harness at `dashboard.test.mjs:2654` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered); the test-file import row is missing (non-blocking)
- [x] Scope stays inside the goal; no open decision is taken silently (parent entry 6 matches; `docs/roadmap.md:41-43` has no open decision)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no tenants; the cache-scope note above)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected: PID stop is named, but the old-app comparison uses the real service on 4899
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (text contracts only; no shared source exists)
- [x] "How to verify" commands are real and can fail (`npm test` glob `apps/*/test/*.test.mjs` in `package.json`; `.claude/scripts/changelog-validate.mjs` exists)

```
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add `let CUR_PR_IMG = null;` to the second inline() harness too, in the test "the page: checklistHtml shows what needs you first, escapes every value, links tickets and PRs, and keeps CUR_ISSUES" (it slices `function inline(` to `function md(` and would throw a ReferenceError). Name it in Affected files, Step 11 and Breaking changes, and say that every harness that runs inline() needs the line. (evidence: apps/dashboard/test/dashboard.test.mjs:2654-2666)
2. In Step 10, make the toggle listener compare `el.open` with the current effective value (`prSecOpen[title] != null ? prSecOpen[title] : def`, read when the event fires), not with the value at render time. Add a browser-test step: fold Architecture, open it again, reload, and check that it is open. (evidence: plan Step 10; apps/dashboard/page/app.js:2099-2111 repaint pattern)
3. In Browser test "What to compare", replace the old app on http://127.0.0.1:4899 (the live service) with a second test dashboard from a scratch checkout of origin/main on another port (for example DASH_PORT=4912), with the same scratch HOME, fake gh on PATH, DASH_NO_OPEN=1 and DASH_WATCH_MS=0, stopped by its PID. (evidence: apps/dashboard/server.mjs:56, docs/plans-dashboard.md:45)

SHOULD FIX:
1. Say that `sec.src` starts after its `## ` line and that `fold.src` holds neither `<details>`, `<summary>` nor the matching `</details>`, and assert both in "prSections: new body". (evidence: apps/dashboard/page/app.js:219-221)
2. Define the `<details>` match (trimmed line, `/^<details\b[^>]*>/`, `/^<\/details>/`) and say that lines between items go into a `text` item.
3. Cap `prImageCache` by total bytes too (for example 64 MB), not only by 100 entries of up to 10 MB.
4. Key `prImageCache` by `proj.root + '#' + id`, or state on purpose that a cached asset is served for any project and PR.
5. Carry the repo in `CUR_PR_IMG` (`{ project, number, repo }` from `p.issuesUrl`) instead of reading the shared `CUR_ISSUES` in prImgSrc(). (evidence: apps/dashboard/page/app.js:4932, 5391-5438)
6. Add a Wiring row: dashboard.test.mjs imports `prImageTarget` from ../pr-images.mjs and `CASES` from ./pr-image-cases.mjs.
7. Drop "or a copy" in the "box numbers in body order" test: move `render` into a named page function that drawPr() and the test both use.
8. Rename the server's `prBodyHtml()` (for example `prHtml()`), so it does not share a name with the page's `prBodyHtml()`.
9. In Step 6, say that the new FAKE_GH regex needs doubled backslashes (FAKE_GH is a template literal). (evidence: apps/dashboard/test/dashboard.test.mjs:30-40)
10. Name the known limits: older GitHub image address forms show as links, and the own-repo check uses `origin` while gh resolves its own base repo.

ADD THESE EDGE CASES:
- A body with CRLF line endings: trim each line (or strip `\r`) in prSections() before the layout, heading, `Checks:` and `<details>` checks, and add a test row.
- Fold, open again, reload: the last toggle wins.
- Two top-level sections with the same title share one `dash-pr-sections` key (state that this is acceptable).
- A failed or rejected `body_html` read is removed from prHtmlCache, so the next request tries again.

Do not change anything the validation did not flag.
```
