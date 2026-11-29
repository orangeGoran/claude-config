# Validation round 2: 20261129-094556-dashboard-pr-tab-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES (2 blocking, 10 non-blocking)
- Codex: ON, NEEDS REWORK (3 blocking, 2 non-blocking, 3 edge cases)

## Regressions (step a, round 1 edits)

| # | Regression | Fix |
| --- | --- | --- |
| R1 | C-s5 only partly applied: the twin-rule test still set `CUR_ISSUES` and no `CUR_PR_IMG.repo` (found by both validators) | Test sets `repo` per row and `CUR_ISSUES = ''` |
| R2 | X2 test fix wrong: the "membership first" test relied on `evil.example`, but `attachmentUrl()` fell back to the plain github.com address, so `npm test` would download from GitHub (Claude only) | Text fallback removed (see F3); test uses per-PR `body-<n>.html` with the id only as text |
| R3 | The parent plan entry 6 named the server helper `prBodyHtml()` (renamed `prHtml()` in round 1) | Parent entry 6 file list updated (entry 6 only) |

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex + Claude | Fence rule differs from `taskLines()` (leading white space) | VALID (`server.mjs` `taskLines()` uses `/^\s*```/`) | Step 9 regex; indented-fence test |
| F2 | Claude + Codex | Twin-rule test omits `CUR_PR_IMG.repo` | VALID | R1 |
| F3 | Codex + Claude | Membership by plain substring; fallback fetch | VALID | Exact `<img src>` match only, no text fallback; decision, Step 1, Step 4, tests |
| F4 | Claude | Real network call in the membership test | VALID | R2 |
| F5 | Claude | Opening the fold once saves it open for every PR | VALID | Fold state in memory per plan key, never saved; browser step 3 |
| F6 | Claude + Codex | `new URL()` resolves `..` before the path check | VALID | Segments from the original string; empty segment refused |
| F7 | Claude | `imageCache` order not stated | VALID | Order defined; test extended |
| F8 | Claude | Cancel the redirect body before the next hop | VALID | Step 1 |
| F9 | Claude + Codex | Concurrent downloads of one picture | VALID (design) | Decision: accepted, recorded under "Decisions taken for the owner" |
| F10 | Codex | Stream read errors must be a controlled 404 without the address | VALID | Step 1 |
| F11 | Claude | `redirect: 'manual'` behavior of Node fetch not verified | VALID | Harness constraint; post-merge check |
| F12 | Claude | Own-repo pictures have no PR membership check | VALID (design) | Decision: accepted, same access as `/api/pr-file` |
| F13 | Codex | Keep the post-merge body_html check explicit | RAISED BEFORE (round 1, X-n1): already in Hard rules | none |

Findings only one validator found: Claude F4, F5, F7, F8, F11, F12; Codex F10.

## Owner decisions

None asked; F9 and F12 defaults recorded in the plan.

## Validation response

Accepted blocking fixes: F1, F2, F3, F4 and regressions R1 to R3. Next: round 3.
