# Validation round 1: 20261129-094556-dashboard-pr-tab-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES (3 blocking, 10 should-fix, 5 edge cases)
- Codex: ON, NEEDS REWORK (5 blocking, 2 non-blocking, 5 edge cases)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude | Second `inline()` harness (`dashboard.test.mjs` "checklistHtml shows what needs you first...") lacks `CUR_PR_IMG`, ReferenceError | VALID (checked: `dashboard.test.mjs:2654-2666` slices `function inline(` to `function md(`) | Step 11, Affected files, Breaking changes |
| C2 / X4 | Claude + Codex | Toggle save compares with the render-time value; fold, open again loses the choice | VALID | Step 10 compares with the current saved value at event time; browser step (2b) |
| C3 | Claude | Old-app comparison on 4899 is the live service | VALID (`server.mjs` default port, docs) | Browser test: second test dashboard on 4912 from an `origin/main` worktree |
| X1 | Codex | Redirects followed before the host is checked (SSRF) | VALID | Decision + Step 1: `redirect: 'manual'`, max 3 hops, `imageHostOk()` per hop; tests |
| X2 / C-s4 | Codex + Claude | Cache keyed by asset id only, hit skips the PR membership check | VALID | Key `proj.root#n#id`, membership check first; endpoint test per PR; harness note |
| X3 | Codex | `arrayBuffer()` reads an unbounded body | VALID | Stream read with `getReader()`, cancel at max; tests for missing and lying `content-length` |
| X5 | Codex | Percent-encoded path kept as is | VALID (`/api/pr-file` encodes per segment, `server.mjs` route) | Decode and check each segment, encode per segment; table rows |
| C-s1 | Claude | Does `sec.src` hold its heading; does `fold.src` hold the tags | VALID | Step 9 states it; test asserts it |
| C-s2 | Claude | `<details>` match and in-between lines not defined | VALID | Step 9 regexes and `text` items |
| C-s3 | Claude | 100 x 10 MB cache, about 1 GB | VALID | `imageCache(100, 64 MB)` helper with unit test |
| C-s5 | Claude | `prImgSrc()` reads the swapped `CUR_ISSUES` | VALID (`app.js` swaps it in other renderers) | `CUR_PR_IMG.repo` |
| C-s6 | Claude | Wiring misses the test imports | VALID | Two Wiring rows |
| C-s7 | Claude | Box test allows a copy of `render` | VALID | `prTaskRender()` named page function, used by `drawPr()` and the test |
| C-s8 | Claude | `prBodyHtml` name used twice | VALID | Server one renamed `prHtml()` |
| C-s9 | Claude | `FAKE_GH` regex needs doubled backslashes | VALID | Step 6 sentence |
| C-s10 | Claude | Known limits (old picture forms, gh base repo vs origin) | VALID | "Known limits" decision |
| C-e | Claude | CRLF bodies, duplicate titles, failed `body_html` read kept | VALID | CRLF normalize + test; duplicate-title decision; failed read deleted |
| X-n1 | Codex | Post-merge check of the real `body_html` shape must be explicit | VALID | Hard rules restart Open items line |
| X-n2 | Codex | Endpoint access row imprecise about loopback | VALID (`BIND`, `LOOPBACK` check only for a low port) | Endpoint access row |

Findings only one validator found: Claude C1, C3, C-s1..C-s10, CRLF; Codex X1, X3, X5, X-n1, X-n2. Both: the toggle rule and the cache scope.

## Owner decisions

None needed: each fix keeps the owner's "6 yes" scope; the safety defaults are recorded under "Decisions taken for the owner".

## Validation response

All findings VALID and applied to the plan. Accepted blocking fixes this round: C1, C2/X4, C3, X1, X2, X3, X5. Next: round 2.
