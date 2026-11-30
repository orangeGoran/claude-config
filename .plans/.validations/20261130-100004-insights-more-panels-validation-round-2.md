# Validation round 2 — 20261130-100004-insights-more-panels

- Claude (plan-validator): ON — `.plans/.validations/20261130-100004-insights-more-panels-validation-claude-2.md` (APPROVE WITH CHANGES)
- Codex: ON — `.plans/.validations/20261130-100004-insights-more-panels-validation-codex-2.md` (NEEDS REWORK)
- Regressions from step a (round 1 edits): none found. One gap noticed in the step-a read: the example mixed a local launch time and a UTC PR time; fixed by stating the example's time zone (UTC).

## Findings

| # | By | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F16 | Claude, Codex (blocking) | The chip click handlers call `insNames()` (all names), so the last-chip rule and the group chips break inside a pick | VALID | `app.js` `#insights` click handler: `insGroups(insNames())`, `insToggle(insF.off, insNames(), …)` | New `insChipNames()`, used by `renderInsights()` and both branches; markup assertion; Browser test case |
| F17 | Codex (blocking) | The fallback to all names on an empty pick shows other projects | VALID | `apps/dashboard/AGENTS.md` rule | No fallback; empty chips and panels with a chip-row note |
| F18 | Codex (blocking) | `insPrKey()` misses `isDraft` and `archived` | VALID | Waiting for you reads both | Key adds both, and `projScope` (F21) |
| F19 | Codex, Claude | `insLook()` needs the whole name list | VALID | `insLook()` indexes `insData.projects` positions in its list | `look = (n) => insLook(n, all)` |
| F20 | Claude | The How-to-verify grep `createdAt: .created_at` matches today | VALID | `TRIAGE_JQ`, `WATCH_PR_JQ` in `server.mjs` | Grep on `mergedAt: .merged_at, createdAt: .created_at`; markup test cuts the `PR_JQ` statement |
| F21 | Claude | `refreshOnce()` can change the pick without `scopeSet()` | VALID | `refreshOnce()` `scopeValid()` / `scopeFor()` | `projScope` in `insPrKey()` |
| F22 | Claude | `usagePeek()` redraws every 60 s and closes a tooltip; non-OK JSON taken as good | VALID | `usagePeek()` | Redraw only on a changed answer; `res.ok` check |
| F23 | Claude | Two docs lines become wrong (Project picker "On Stats…", Insights "for all projects") | VALID | `docs/plans-dashboard.md` sections | Step 12 |
| F24 | Codex | Stale data after a failed scout or usage request | VALID | — | Keep the last good reading with its age; texts defined |
| F25 | Codex | Preview not verifiable | RAISED BEFORE (round 1, F15) | no new evidence | none |

Found by one validator only: F20–F23 (Claude); F17, F18, F24 (Codex).

## Validation response

- Applied: F16–F24.
- Rejected: F25 (raised before).
- Owner decisions: none.

## Final edits check

- Ran `diff -u` of the round-2 snapshot against the plan. Each hunk does what its finding asked.
- Citations: the new names (`insChipNames`, `insLook`, `scopeValid`, `scopeFor`, `TRIAGE_JQ`, `WATCH_PR_JQ`, `listPrs`, `pageBlock`) were opened in this session.
- Cross-references: no step was added or renumbered.
- Propagation: the Decisions (picker, quota), Affected files (app.js line), Steps 6, 7, 9, 12, Tests (markup) and Browser test carry the fixes. Fix made in this check: the Affected files line of `app.js` now names `insChipNames()` and `insLook(n, all)` (section Affected files).
- Unresolved problems: none.
