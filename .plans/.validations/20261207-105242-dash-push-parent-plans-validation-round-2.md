# Validation round 2: 20261207-105242-dash-push-parent-plans.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`), confirms every round-1 edit against the code
- Codex: ON — APPROVE WITH CHANGES (`-validation-codex-2.md`)
- Regressions from round 1: none (diff of pre-round-1 → pre-round-2 checked: citations, step numbers 1–12 and cross-references to steps 1, 4 and 5 are right; the rename to `hasMasterMarker` reached every section)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Release note must be `audience: both` with `customer.en` (changelog.d/README.md, "Choose an audience": changed behavior → `both`) | VALID | Step 12 changed |
| F2 | Claude | Intro budget may be raised by other open work first; a fixed 9300 could lower it | VALID | Step 9, Decisions and Affected files: +200 over the base value, then run the test |
| F3 | Claude, Codex | Affected files names the act-on-your-own line, step 8 says no other line changes | VALID | Affected files aligned |
| F4 | Codex | Docs sentence "start it by hand" contradicts "parent plans are never launched" | VALID | Step 10: "launch its child plans instead" |
| F5 | Codex | `String(content || '')` turns a truthy non-string into text | VALID | Step 1 checks `typeof`; unit case for a non-string object |
| F6 | Codex (edge case) | A go record whose blob matches parent content must stay held; add a test | PARTIALLY VALID | The new `notNow()` line holds it (one line for all start paths, tested through the met `Waits for:` path in api30/web30); `dash launch` cannot write such a record any more (step 4). No extra test: it would test the same line |
| F7 | Codex (edge case) | A parent-only lead report must direct a push | INVALID | Already covered: step 8 text says "push it when a lead report says Parent plan changed" and step 9 asserts `Parent plan changed` |
| F8 | Claude (edge case) | A parent with a met `Waits for:` line shows met on the page with no reason | INVALID for this plan | No open parent plan has such a header line (Breaking changes, grep); a reason label in the go/wait UI is out of scope |

Only Codex: F1, F4, F5, F6, F7. Only Claude: F2, F8.

## Validation response

Accepted: F1–F5, F6 partially. Rejected: F7 (already in the plan), F8 (out of scope, no such plan exists). Owner questions: none.

## Final edits check

Diff pre-round-2 → plan read hunk by hunk: each hunk does what its finding asked. One propagation fix made: Tests → Unit tests now names the non-string object case of step 2. No unresolved problem.
