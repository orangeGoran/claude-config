# Validation round 1: 20261220-103525-every-sprint-on-its-branch

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex | Confirm accepts any existing sprint/<name> as a good retry; an old branch with work can be reused | PARTIALLY VALID | A sprint name of an ended sprint is taken by its file, but a branch with its own commits can exist (hand-made, deleted file). Step 4: `fresh` check with `merge-base --is-ancestor`; a branch with own commits is refused, never moved. Test added. |
| X2 | Codex | End of a proposed sprint sends a long end event and a merge-back | VALID | Step 8: End of a proposed sprint writes `Kind: base`, event with no kind. Test added. |
| X3 | Codex + Claude | setStatus becomes async for every status; not all callers named | VALID | Tests section names every awaited call. |
| X4 | Codex | An unexpected throw in Confirm reaches the server catch, which sends String(e) | VALID | Step 7: try/catch, fixed 500 text, redacted log. Test added. |
| X5 | Codex | The two grep checks of How to verify exit 0 on a match and are wrong | VALID | Removed; the unit tests check the same texts. |
| X6 | Codex + Claude | No Parent header; parent decision still "chosen per sprint" | VALID | Parent header added; step 19 updates the parent bullet. |
| X7 | Codex + Claude | Docs step misses paragraphs (conductor summary, ledger row, membership, sprint-branch, Sprint and Base) | VALID | Step 18 lists them. |
| X8 | Codex + Claude | routes.mjs 797 lines, conductor.mjs 797, sprints.js 802 | VALID | Step 6 moves the status route to `sprint-status.mjs`; conductor.mjs and sprints.js get no net lines, else an open item. |
| X9 | Codex | Live data counts not verified | PARTIALLY VALID | The command and the measured counts are now in Context (5 live, 4 active + 1 paused). |
| X10 | Codex | Edge cases: concurrent Confirm, deadline during git, Esc while pending | VALID | Step 7 (stamp, root lock, no second time check), step 15 (cancel prevented while posting). |
| C1 | Claude | e2e Confirms fail: world() repos have no pipeline, so "the group has no pipeline repo" comes first | VALID | Step 17: `world(g, { origin: true })` like `mpRepo()` with a bare origin; e2e tests use it. |
| C2 | Claude | watcher-sprints.test.mjs:55 breaks (proposed sprint, Base main) | VALID | Fixture gets `Kind: base`; file in Affected files. |
| C3 | Claude | watcher-dash-launch.test.mjs:189/229 break | VALID | Same fix; path `features/watcher/watcher-dash-launch.test.mjs`. |
| C4 | Claude | routes-sprint-engines.test.mjs:80/101 break (Engines after Kind line) | VALID | Added to Affected files and Tests. |
| C5 | Claude | More routes-sprints tests break: writeLong short, error texts, propose kind test, sync confirm test, no legacy fixture way | VALID | Tests section: legacy fixture helper, new texts, propose test. |
| C6 | Claude | sprintText() for other values (x, Long) not defined | VALID | Step 2: `bad kind`. |
| C7 | Claude | dash --kind exits 2 with usage, not the 400 text | VALID | Breaking changes fixed. |
| C8 | Claude | The confirm event should always carry kind and branch | VALID | Step 7 and Contracts. |
| C9 | Claude | Second-Confirm test needs a git fake that remembers the pushed branch | VALID | Tests section. |
| C10 | Claude | merge-back PR body and "is short" refusals still say long | VALID | Steps 4, 9, 10 change the texts; tests updated. |
| C11 | Claude | Browser test repos need auto-pipeline.sh | VALID | Browser test data fixed. |
| C12 | Claude | Old page asserts that change are not named | VALID | dashboard-page-sprints-a test line names `longSentence` and the label. |
| C13 | Claude | Edge: a group with no pipeline repo can no longer confirm | VALID (no change of design) | Written in Endpoint access, Breaking changes and docs step 18. |
| C14 | Claude | Edge: Discard during the git work leaves a branch | VALID | Step 7: writeIfUnchanged refuses; the branch has no own commit, a later Confirm reuses it. |

Only Codex found X1, X2, X4, X5. Only Claude found C1 to C5 (broken tests) and C10.

## Validation response

All blocking findings of both reports were applied to the plan. No finding needed an owner decision. Lane after the edits: `full (R1 size: 24 files, limit 4)`.
