# Validation round 3: 20261130-130003-po-questions

- Run: `/skill-auto-validate-plan --max-rounds 1`, after the owner answer of 2026-11-30 to the open decision "Is every PO a member or collaborator of the repos?" ("yes, we can set it in config once? in shipyard?"). Before the round, the plan got D19 to D24 (trusted GitHub logins per group: `groups/<group>/questions.json`, the "Also trusted" field in the ☑ Checklist "Questions" box, `POST /api/questions/trusted`, the cache keeps rows), the open decision was marked decided, and the parent's phase 4a/4c entries were updated.
- Claude (plan-validator): ON, APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (validate-plan): ON, NEEDS REWORK (`-validation-codex-3.md`)
- Regressions: none (round 1 of this run; no diff to check).
- Raised before: 0.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | Step 8 breaks the `renderChecklist()` harness test (`dashboard.test.mjs:3585-3618`: stub `els` with no `ckTrustedSave`, no `document`); not listed | VALID (read the harness) | Step 8: `ckTyping()` page global (guards `typeof document`), null guard on `ckTrustedSave`; step 9: harness stubs and `ckTyping` stub; two harness cases; Breaking changes and Affected files name the test |
| F2 | Claude B2 | The trusted-login end-to-end case races `QUESTION_TTL` (5 ticks = 1500 ms vs "after 2 ticks") | VALID (`TICK = 300`, `watcher.test.mjs:21`) | Wait for one more `/issues/31/comments` call before the "open" check; the "no new call" assertion dropped |
| F3 | Codex B1, Claude S (edge) | A trust change during a failing read: the checklist uses the kept rows but the watcher kept the saved states, so remove + re-add during a failure loses the event | VALID | `okKeys` = the reads with rows from a good read, now or earlier (D10, D19, D24, step 1 `answerEvents()` doc, step 6); a first failed read stores `rows: null`; end-to-end part for a list change during a failure |
| F4 | Codex B2, Claude S | `maxlength="2000"` is below 50 × 39 logins with separators (about 2,050) | VALID | No `maxlength` (D21, step 8); page test with 50 logins of 39 characters |
| F5 | Codex S1, Claude S | A failed Save repaints and loses the typed text; a failed ledger request paints its error before the focus guard | VALID (`app.js:6280` error paint) | Focus guard moved right after the `gen` check; repaint only after a successful Save (D21, step 8); harness case; browser test keeps `bea_po` in the field |
| F6 | Codex S2 | Add a 404 test for an unknown route | PARTIALLY VALID | The unknown-group 400 is already in D23, Contracts and the end-to-end case; a 404 for an unknown path is the existing router fallback, not new behaviour of this plan: no new test |
| F7 | Claude S | Step 12 quotes an old roadmap text (`docs/roadmap.md:31` now says "4a … is planned") | VALID | Step 12 changes that clause |
| F8 | Claude S | `questionsState(projs)` in Reference implementation vs `(group, projs)` in steps 4 and 5 | VALID | Fixed |
| F9 | Claude S | Enter in the field does nothing | VALID | Save on Enter too (D21, step 8, browser test) |
| F10 | Claude S | `questionSettings()` does not trim or strip `@` as `checkLogins()` does | VALID | D22 and step 1: the same steps; unit case `' @bea-po '` |
| F11 | Claude S | `GITHUB_LOGIN_RE` refuses `_` (Enterprise Managed Users) and old hyphen logins | VALID (note) | Said in D22; such a PO counts through D4 |
| F12 | Claude S | Adding a login can send many notifications at once; remove + re-add gives a second event | VALID (note) | Said in D19 and in the guide paragraph of step 11 |

Only Codex: F6. Only Claude: F1, F2, F7, F8, F9, F10, F11, F12. Both: F3, F4, F5.

## Final edits check

- Diff `-pre-round-3.md` → plan read hunk by hunk. Citations: `dashboard.test.mjs:3585` (harness), `watcher.test.mjs:21` (`TICK`), `app.js` `renderChecklist()` (the `gen` check, the error paint, the `ckCond` listener) and `docs/roadmap.md:31` match the source on main.
- Cross-references: no step was added or renumbered; step 9 and step 12 references hold.
- Propagation: "rows" replaces "items" in D9, D10, step 4 (`questionLists`, `refreshQuestions`, `questionsFor`), step 6 and the `answerEvents()` doc; no "maxlength=\"2000\"" left; `ckTyping` is in step 8, step 9, Affected files and Breaking changes.
- Unresolved problems: none.

## Validation response

Applied: F1 to F5, F7 to F12. F6 partially (no new 404 test; the 400 for an unknown group stays documented). No finding was rejected. No owner decision is needed. This run had one round (`--max-rounds 1`); round 3 had accepted blocking fixes, so its edits were self-checked above.
