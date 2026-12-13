# Validation round 1: 20261213-224917-suite-culprit-ticket.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES, 6 blocking, 13 non-blocking)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK, 4 blocking, 2 non-blocking)
- Regressions: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B4 | Harness `issuesUrl` lacks the end `/` that `repoOf()` (`core/groups.mjs:7`) needs | VALID | Step 13 uses `https://github.com/example/acme-web/issues/` |
| F2 | Codex B4 | The ticket repo is not origin | PARTIALLY VALID | `issuesUrlFor()` (`routes/registry.mjs:23-33`) makes `issuesUrl` from origin; Context now says so. No code change needed |
| F3 | Claude B2 | `redact()` keeps local paths and cuts at 500 characters (`core/watch.mjs:269-276`) | VALID | New `noPaths()`; each value through `noPaths(redact())`; never the whole body; test with a body over 500 characters |
| F4 | Claude B3, Codex B1 | The ticket and event recovery after a restart is unreachable (a later red is not a turn) | VALID | New `ticket.state` (`todo`, `creating`, `made`, `failed`), `event` field, `reportJob()` and `catchUp()` in `suiteTick()`; tests for each crash point |
| F5 | Claude B4 | No result when green equals the red tip | VALID | Reason `no merge to search`; the existing case at `branch-suite.test.mjs:529-544` named |
| F6 | Codex B2 | `merge-base --is-ancestor` does not prove the green tip is on the first-parent line | VALID | Check `rev-parse C1^1` equals green; a test for a green tip only on a second parent |
| F7 | Codex B3, Claude NB3 | `culpritSearch` lacks `proj`, `repo`, `branch`; `checkout` args; private `CHECK_SLOT`/`ONE_MS` | VALID | Signature extended, `checkout` bound by the caller, constants moved to `branch-suite-core.mjs` |
| F8 | Claude B5 | `introText()` (`conductor.mjs:405`) tells the conductor to plan tickets named in events | VALID | One intro sentence for suite lines, its test, a docs line |
| F9 | Claude B6 | The plan takes the parent's open decision | PARTIALLY VALID | The conductor's request said: an owner question only when 3A does not decide it. 3A: "a red branch is reported … writes a follow-up ticket … Nothing is planned or launched without the owner". A report-only event and the ticket text follow; per turn to red is a safe engineering choice (lead chat rule). Context now spells out this derivation. No owner question |
| F10 | Claude NB1 | `branch-suite.test.mjs` would pass about 800 lines | VALID | New `branch-suite-culprit.test.mjs` |
| F11 | Claude NB2 | The 3-commit bisect test cannot tell a bisect from a linear search | VALID | 8 commits, runs exactly `C4, C6, C5` |
| F12 | Claude NB4 | Roadmap line text would be wrong | VALID | Step 14 writes the current parent list |
| F13 | Claude NB5 | gh result shapes and the label error differ from `ask-po.mjs` with no reason | VALID | Step 5 mirrors `askPo()`; label error under Deviations; `findTicket()` checks the URL pattern |
| F14 | Claude NB6 | A restart during a culprit checkout is not protected | VALID | `setupFresh()` covers phase `culprit` |
| F15 | Claude NB7 | `recover()` loses the green tip of a plan-1 entry | VALID | `greenOf()` used in `recover()` |
| F16 | Claude NB8 | Green or stopped row display not defined | VALID | Fields filled only while `noted` is `red` |
| F17 | Claude NB9 | The Goal title is a PR title, the code reads the subject | VALID | Example uses the squash subject `Invoice filter (#41)` |
| F18 | Claude NB10 | No time limit for the search | VALID | `CULPRIT_MS` 2 hours |
| F19 | Claude NB11 | Needs list check at `routes-test-line.test.mjs:70-71` | VALID | Named in Tests |
| F20 | Claude NB12 | Browser test command must start with `DASH_PORT=` | VALID | Command reordered |
| F21 | Claude NB13 | Step 5 contradicts itself | VALID | Step 6 lists each case |
| F22 | Codex NB1 | Non-monotonic failures | VALID | Known limit in Decisions and docs step |
| F23 | Codex NB2 | A real account name in a test fixture | VALID | `example-org` |
| F24 | Claude edge cases | gh timeout after create; over 100 issues; renamed file; two branches; no group | VALID | `creating` with error + one search; reason names the 100 limit; docs limit; tests added |

Only Claude found: F3, F5, F8, F9, F10–F21. Only Codex found: F2, F6, F22, F23.

## Validation response

Accepted and applied: F1, F3–F8, F10–F24. Partially valid: F2 (Context note only), F9 (derivation written, no owner question). Rejected: none.
