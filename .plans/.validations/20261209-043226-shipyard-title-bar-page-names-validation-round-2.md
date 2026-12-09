# Validation round 2: 20261209-043226-shipyard-title-bar-page-names.md

- Claude: ON (APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (APPROVE WITH CHANGES, 0 blocking)
- Regressions from round 1 edits: 0 (diff of pre-round-1 → pre-round-2 checked: step references at Hard rules "step 6", Tests "step 4", step 4 "step 2" still point at the right steps; the docs fix reached Affected files, Hard rules, Steps and Decisions; the changelog fix reached step 7)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F9 | Claude | Step 5: the new AGENTS.md text makes "the header" the subject that posts the messages | VALID | apps/plans-mac/AGENTS.md rule line continues with ", and posts …". Step 5 now replaces up to ", and posts" and starts a new sentence "The script posts". |
| F10 | Claude | Step 3: the third replaced text also runs across two `///` lines | VALID | main.swift doc comment; step 3 says so. |
| F11 | Claude | Step 7 scope `plans-mac` differs from earlier Shipyard entries (`dashboard`) | VALID | changelog.d/20261125-plans-mac-app-shell.yaml and 20261127-shipyard-native-parts.yaml use `scope: dashboard`; step 7 follows them. |
| F12 | Codex | Owner check: a header double-click follows the macOS setting, not always zoom | VALID | main.swift zoom handler reads the system setting; owner check reworded. |
| F13 | Codex | Revert check: the padding regex fails before the `gone` loop message shows | VALID | Tests bullet now names both failure points. |

Only Claude found F9–F11; only Codex found F12–F13.

## Validation response

All 5 non-blocking findings accepted and applied. No blocking finding, no regression → the loop stops after round 2 (max 2).

## Final edits check

- Ran `diff -u pre-round-2 plan`. Each hunk does what its finding asked.
- Problem found: step 5's quoted old text ended before ", and posts", so the new "The script posts" would have doubled the verb. Fix (Steps, step 5): the quoted old text now ends with ", and posts". Checked again: the replaced span and the new text join to one correct line.
- Cross-references: no step was added or renumbered this round. Unresolved problems: none.
