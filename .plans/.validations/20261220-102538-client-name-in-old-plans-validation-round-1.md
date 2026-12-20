# Validation round 1: 20261220-102538-client-name-in-old-plans

- Claude: ON (`20261220-102538-client-name-in-old-plans-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: skipped (fast plan, one Claude round)
- Regressions from the previous round: none (first round)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Public texts of the run (commit message, PR body, decision sheet, findings, run report) are not covered; only the changelog is | VALID | The run report parts go into the PR body (`/skill-5-ship`); the repo is public | Hard rules, Public repo line: no public text of the run holds the name or the short tags |
| F2 | Claude | 3 lines have no clear replacement word (a name alone in quotes, "the existing <Name> line", a `~/Workspace/<name>/` path) | VALID | `grep -n -i <name>` on the 2 groups-ledger claude reports shows lines 26, 27, 43 and 77 | New decision: the `<client>` placeholder where an old report discusses the real value; Steps 2–4 and 7 name each line; the conflicting `"client": "Acme"` clause removed from the replacement words |
| F3 | Claude | The grep check fails in the main checkout because of gitignored `-pre-round-` snapshots | VALID | `grep -r -l -i <name> .plans/.validations` lists 7 snapshot files; `.gitignore` ignores them | Context line on local snapshots; the greps of How to verify use `--exclude='*-pre-round-*'`; Harness constraints text |
| F4 | Claude | Steps 8–10 edit 3 open plans that other lead chats can change | VALID (note only) | 3 open plans under `.plans/` | Context line: one-line edits, keep the other change on a conflict |
| F5 | Claude | Step 1 says `-n` in place of `-l`, but the third grep has `-n` already | VALID | How to verify | Step 1 wording |

Found only by Claude: all 5 (Codex did not run).

## Final edits check

- `diff -u` of the snapshot against the plan: each hunk does what its finding asked.
- Fix: the replacement-words decision still mapped `"client": "<Name>"` to `"client": "Acme"`, which contradicted the new `<client>` rule and Steps 2–4 → the clause is removed (## Decisions taken for the owner).
- Fix: Harness constraints said "the whole tracked tree"; the greps now skip snapshots → text updated (## Tests).
- Checked by running: the first How to verify grep with `--exclude='*-pre-round-*'` lists the 9 expected files outside `.plans/*.md`, and the plan-folder grep adds 3, so 12.
- The plan and the Claude report hold no client name (`grep -c -i` on both: 0).
- Lane check after the edits: `fast`.
- Unresolved: none.

## Validation response

Status: READY (no blocking finding, so no second round). All 5 non-blocking findings applied; no owner decision needed.
