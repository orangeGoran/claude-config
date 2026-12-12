# Validation round 2: 20261212-140253-side-pane-left-of-chat

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-2.md`)
- Codex (validate-plan): ON — APPROVE WITH CHANGES (`-validation-codex-2.md`)
- Regressions from round 1 (step a): none. Step a propagation fixes before the validators ran: the Siblings line of the Browser test (the pane keeps the chat as a district) and the Reference implementation file list (sticky-note.js and its test); the snapshot was taken again after them.

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | `right:var(--chatw)` still covers `#csplit`: `.wrap` has 6 px right padding that `--chatw` does not count | Claude (blocking) | VALID — panel-frame.css `.wrap { padding:0 6px 6px; }`; panel.js observer sets `--chatw` = chat + csplit width | New `--paner` from exported `paneRight()` in features/chat/panel.js (new step 1), CSS uses `--paner`, unit tests for paneRight and the observer line, drag test and sticky-note rects moved to the real layout (968/974), Affected files, Wiring, Breaking changes, Mirror, Context, How to verify |
| F2 | Browser-test start command starts with `HOME=`, no allow rule matches | Codex (blocking), Claude (blocking) | VALID — RUN_EXTRA_ALLOW has `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` | Command starts with `DASH_PORT=`; the test is read-only (layout actions only, no posts), so the real registry is safe |
| F3 | Old app on 4899 is the owner's real dashboard; clicks there need isolation | Codex (blocking) | PARTIALLY VALID — the template names 4899 as the old app; the risk is a write. Layout actions write only to the headless browser's localStorage | Browser test made read-only on both dashboards, with a list of forbidden actions (Save, Launch, chat send, Hold, archive) |
| F4 | chatmid follow-up must also reset the width caps | Codex | VALID | Context overlap line names right, max-width, min-width |
| F5 | `#lsplit` (left:-4px) off-screen when the cap holds | Codex (edge) | VALID | Caps now subtract 8 px; browser step 5 checks `#lsplit` stays inside and draggable |
| F6 | Step 6a `assert.match` needs an escaped RegExp | Claude | VALID | Plain `includes` checks |
| F7 | New doc comment must not hold a line that is exactly `}` | Claude | VALID | Step 4 note |
| F8 | At 440 px and less the chat district is dropped on purpose | Claude | VALID (doc) | Context line |

Only Codex: F3, F4, F5. Only Claude: F1, F6, F7, F8. Both: F2.

## Validation response

Accepted: F1, F2, F4, F5, F6, F7, F8. Partially accepted: F3. Rejected: none.

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk:
- Citations: `.wrap` padding (panel-frame.css), the export list at the end of features/chat/panel.js, the ResizeObserver in `initChatPanel()`, `RUN_EXTRA_ALLOW` in auto-pipeline.sh: opened again, they hold.
- Cross-references: the old steps 1 and 2 (both lanes.css) are merged into step 2 and the new step 1 is panel.js, so steps 3 to 7 keep their numbers; "Step 4" in Context, "step 6a/6b" in Tests and "step 7 of the comparison" still point at the right items.
- Propagation: every `--chatw` that meant the pane's offset now says `--paner` (Decision line, Steps, Tests, How to verify, browser step 6); the remaining `--chatw` mentions are about the toasts and the old value, on purpose.
- Fixes made in this check: browser step 6 still said `--chatw follows` → `--paner follows`; Hard rules test line now names paneRight and the observer line.
- Unresolved: none.
