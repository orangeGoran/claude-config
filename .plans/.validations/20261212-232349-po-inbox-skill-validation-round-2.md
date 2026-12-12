# Validation round 2 — 20261212-232349-po-inbox-skill

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261212-232349-po-inbox-skill-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-232349-po-inbox-skill-validation-codex-2.md`
- Regressions from round 1 (diff pre-round-1 → pre-round-2): one, raised by Claude: the round 1 D2 marked two sub-issues of one ticket with the same number as unclear, which the 4b reader does not do (it reads each sub-issue alone) — REGRESSION, fixed below as F5. No step was renumbered.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A non-empty repo or org search can miss questions and look complete | VALID | D2: search only finds tickets; each found or named ticket is read in full; a search-based list always ends with the "Found by GitHub search … Name tickets" line; test |
| F2 | Codex (blocking) / Claude (should) | The answered rule ignores order, replacement, conflicting lines, `skill-6-finish` comments and other answer forms | VALID | D2: oldest first, a later answer replaces, two letters in one comment → unclear, both markers skipped, all reader forms named; test |
| F3 | Codex (blocking) | Read-back can match an older comment; an incomplete read can lead to a retry or close | VALID | D4: note comment ids before the post; confirm a new comment by the PO with the posted body; an incomplete read → stop, no retry, no close ("result not known"); test |
| F4 | Codex (blocking) / Claude (should) | Permission checked once for several repos; unknown lookup; admin warned | VALID | D3a: per repo, admin counts, an unknown lookup warns; test |
| F5 | Claude (should, REGRESSION) | Same-number unclear rule applied to sub-issues | VALID | D2: only for comment questions on one issue; a sub-issue is read alone |
| F6 | Claude (should) | No author association in the tool result | VALID | D2: "cannot check the author" and the "may be incomplete" line |
| F7 | Claude (should) | The 30-day limit hides older closed sub-issues | VALID | D2: the complete ticket read has no age limit |
| F8 | Claude (should) | "No search line without a scope" is vague | VALID | Tests: each `in:body`/`in:comments` line holds `repo:`, `org:` or `<scope>` |
| F9 | Codex (should) | Post-merge check should cover the new rules; recheck the merged prerequisites | VALID | Harness constraints: scenario list and the implementer's read of the merged 4b, 4c-2, 4c-3 code |
| F10 | Claude (not verified) | The 4c-3 run-question body may lack "then close this issue" | VALID (note) | Harness constraints: the implementer checks it after the merge; without it the skill does not close (safe) |

Found by one validator only: F1, F3, F9 (Codex); F5–F8, F10 (Claude).
Raised before: 0.

## Validation response

Applied F1–F10 (D2, D3a, D4; Steps 1; Tests; Harness constraints; the skill size cap raised to 180 lines, test cap 200, for the added rules).

## Final edits check

Diff of `-pre-round-2.md` to the plan, read hunk by hunk.
- Checked: the Goal example (#40 and #44 are both `q1` under #31) no longer conflicts with D2 (sub-issues read alone); every D2 rule named in step 1 is also in Tests; D4's "result not known" is in step 1 and Tests; D3a "per repo" is in step 1 (Post) and Tests; the size caps agree (step 1: about 180; test: 200).
- Fixed in this check: the size cap of step 1 and the test raised, because the added rules do not fit in 150 lines (Steps, Tests).
- Unresolved: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
