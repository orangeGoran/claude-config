# Validation round 2 — 20261216-230333-stacked-prs-follow-parent.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: none found (citations, step numbers and propagation checked: step 12 changelog, step 13 owner try, C-references)
- Raised before: 0

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | routes-github.test.mjs fakeCtx lacks listOpenPrs; GITHUB_NEEDS change breaks it | VALID | file added to Affected files, Breaking changes, step 8, How to verify |
| F2 | Claude B2 | close answer `{ ok: true }` assert breaks with an empty notes array | VALID (dashboard-github.test.mjs:38) | C1: notes only when a note exists |
| F3 | Codex B1 | crash between report rewrite and queue save loses the update | VALID | C6 step 5 order: queue + done save, then report rewrite (temp + rename), then event; C7 recovers; test added |
| F4 | Codex B2, Claude N4 | C7 recovery rewrites with no busy check; write not atomic | VALID | C7 waits on the C6 busy rule; temp file + rename; test added |
| F5 | Codex B3 | parent D9 says Telegram gets the events; no Telegram wiring | PARTIALLY VALID: Telegram sends only owner-rule types (rules.mjs eventTexts), as for pr-update today; D9 means the same delivery | C11 decision (safe engineering default, no new feature); fact sentence in parent D9 |
| F6 | Claude N1 | stacked PR pr-<n>.json needs the C6 shape | VALID | Tests intro |
| F7 | Claude N2 | no helper for a new commit on a non-main branch | VALID | step 4 and Tests intro name stackedBranch(w, b, b) + setPrs with headOf |
| F8 | Claude N3 | movedReport null after PATCH still records rewritten | VALID | C6 step 2 computes it first; report 'none'; test added |
| F9 | Claude N5 | expiry on failed read and for closed entries | VALID | C4 text; expiry test lines |
| F10 | Claude N6 | docs :854 Merge delete text and the --after paragraph | VALID | step 11 |
| F11 | Claude N7 | uncommitted --after work overlaps | VALID | Context Overlap bullet; key name stacks kept apart from stackWaits; 798 at HEAD |
| F12 | Claude N8 | no context-contract test for watcher-stack.mjs | VALID | routes-watcher-stack.test.mjs, step 9 |
| F13 | Claude N9 | slug not checked with safeName | VALID | C6 step 0; safeName in NEEDS; test added |
| F14 | Claude N10 | no-imports comment lines | VALID | C9 names lines 2, 111, 246 |
| F15 | Claude N11 | dashboard-insights test reads WATCH_PR_JQ | VALID | Breaking changes; one-line rule in step 1 |
| F16 | Claude N12 | watcher-helpers.mjs near 800 lines | VALID | step 4 check |
| F17 | Claude N13, edges | version stop repeats per push; open list lag; person's PR on auto/ base | VALID | known limits in Context |
| F18 | Codex N1 | GitHub behaviour unverified | VALID, already covered (Harness constraints, step 13) | none |

Findings only one validator raised: Codex F3, F5; Claude F1, F2, F6–F17.

## Validation response

Applied: F1–F17. F18 needed no change. No owner decision: F5 is a safe default (C11), recorded under the plan's decisions and as a fact in the parent's D9.

## Final edits check

- Read the diff from `-pre-round-2.md`: each hunk does what its finding asked.
- Fixed in this check: the Tests intro edit first missed (its text named `pr-41.json`); applied to the right line. The parent plan's child-2 item said "C1 to C10"; changed to "C1 to C11".
- Lane line: lane-check now says `full (R1 size: 25 files, limit 4)` (full to full; line rewritten, no new round needed).
- Unresolved problems: none.
