# Validation round 4: 20261218-133305-telegram-readable-cards

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)
- Regressions of the round 3 edits: none found by the validators. Claude checked steps 7, 8 and 9 against each other and found no contradiction on the main paths. The open points were gaps in step 9's wording.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The 3500 cap contradicts "up to Telegram's limit" in the parent plan | PARTIALLY VALID | The cap is a technical choice (room for the link under 4096). The parent text and the Goal said "up to Telegram's limit" | Parent plan and Goal now say "up to about 3500 characters" with the reason; step 2 and step 14 already say it |
| F2 | Codex (blocking) | The overflow can send an entry that a conductor send owns | VALID | step 7 overflow took the oldest entry | Step 7: the oldest entry with no fresh `sending` mark; case (r) |
| F3 | Codex (blocking) | The changelog validator is not in the root Commands table | INVALID | `changelog.d/AGENTS.md` names `node .claude/scripts/changelog-validate.mjs --base origin/main` as the check; `.claude/settings.json` allows it; more than 120 plans in `.plans/done/` use it in How to verify (`grep -rln "changelog-validate.mjs --base origin/main" .plans/done`) | none |
| F4 | Codex | Short mode: the conductor card ends the hold with its title only | VALID (accepted behaviour, now written) | — | Step 9 says so |
| F5 | Codex | The redaction test asserted an unchanged length | VALID | `token=abc` becomes `token=[redacted]` | Step 1: the exact expected text |
| F6 | Claude + Codex | Step 9 did not say how it finds its entries again after the `await`; matching by group touches entries held or released meanwhile | VALID | Held entries had no id; part 3 had no fresh load | Step 7: each entry gets an `id` (`randomUUID`); step 9 part 3: fresh load, match by `id` and this call's `sending` value; cases (p), (q) |
| F7 | Claude | With `open: true`, count only entries this call claims | VALID | — | Step 9 part 1 |
| F8 | Claude | Step 9 needs a direct `sendTelegram()` call for its result | VALID | `routes.mjs` `send()` returns nothing | Step 9 part 2 |
| F9 | Claude | Keep the early return when Telegram is not set up | VALID | `routes.mjs` `onConductorAsk()` returns on `!ready(c)` | Step 9 part 1 |
| F10 | Claude | The new test needs a switchable `mutedNow` | VALID | `rules.test.mjs` fake `mutedNow: () => false` | Step 12 |
| F11 | Claude | Step 4 says "code points"; step 2 says units | VALID | — | Step 4 |

Only Codex found F1, F2, F3, F4, F5. Only Claude found F7–F11. Both found F6 (Codex as edge cases).

## Validation response

Accepted and applied: F1 (partial), F2, F4–F11. Rejected with evidence: F3. No owner decision needed.

## Final edits check

Round 4 is the last round (`<max>` = 4), and it had accepted fixes, so no validator reads these edits. I read the diff (`diff -u .plans/.validations/20261218-133305-telegram-readable-cards-pre-round-4.md .plans/20261218-133305-telegram-readable-cards.md`) and checked each hunk:

- Step 9 is now three parts (claim, send, settle). Step 8a's rule "no `sending` mark of the last 60 seconds" and case (m) still match part 1's claim rule (60 seconds).
- Step 7's overflow skips a fresh mark, the same 60 s rule. Case (r) covers it.
- Cross-references: the Tests section says "(a) to (r) of step 12", and step 12 has cases (a) to (r). Step numbers 1 to 15 are unchanged.
- Propagation: the Goal still said "up to Telegram's limit" and "only when the conductor says nothing for 10 minutes". I fixed both (Goal: about 3500 characters; the card goes out when the conductor is silent for 10 minutes, stops, or its card cannot be sent). The parent plan's item 1 has the same wording fix.
- Lane: `node .claude/scripts/lane-check.mjs plan` still prints `full (R1 size: 11 files, limit 4)`.

Unresolved problems: none.
