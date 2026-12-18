## Plan validation (codex): 20261218-133305-telegram-readable-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Requirements] The plan caps card text at 3,500 UTF-16 units, although the parent calls for the full conductor text up to Telegram’s limit. A message that would fit between that cap and the limit is truncated — `.plans/20261218-133305-telegram-readable-cards.md:99`, `.plans/20261218-133304-telegram-two-way-parent.md:26` — revise the limits and fallback so the HTML card retains text that fits, or record an owner decision accepting the lower cap.
- [Duplicate side effects] Queue overflow always removes and sends the oldest held entry, even when that entry has a fresh `sending` mark. If the conductor card is in flight when the 21st entry arrives, both the run card and the conductor card can be sent for the same block — `.plans/20261218-133305-telegram-readable-cards.md:104`, `.plans/20261218-133305-telegram-readable-cards.md:106` — define overflow behavior that respects in-flight ownership and test the interleaving.
- [Verification command] The changelog validator exists and has an allow rule, but it is absent from the root Commands table and `package.json`; the root rules require skill commands to come from those sources — `.plans/20261218-133305-telegram-readable-cards.md:149`, `AGENTS.md:145`, `changelog.d/AGENTS.md:8` — add the required command row while retaining the changelog validation required by the changelog rules.

### Non-blocking concerns

- [Short mode] A successful conductor card in short mode contains only the generic title, yet removes the held run card, whose title would identify the affected plan — `.plans/20261218-133305-telegram-readable-cards.md:99`, `.plans/20261218-133305-telegram-readable-cards.md:106` — specify whether that loss of run identification is intended and cover it in a test.
- [Tests] The proposed redaction test says the result retains the input’s full length, but replacing `token=abc` with `token=[redacted]` changes its length — `.plans/20261218-133305-telegram-readable-cards.md:98`, `apps/dashboard/core/watch.mjs:343` — assert the complete expected redacted text instead.

### Edge cases the plan should address

- A new held entry arrives while a conductor send is in flight; completion must remove only the entries owned by that send.
- A send remains in flight beyond the 60-second mark; define how late completion interacts with an entry released or claimed again.
- Telegram’s acceptance of the dashboard link in an HTML card remains unverified. The planned post-merge phone check would establish it.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Revise the card and fallback limits so a conductor message that fits within Telegram’s limit is not truncated at 3,500 units, or record an owner decision accepting that lower cap. Add boundary tests. (evidence: .plans/20261218-133305-telegram-readable-cards.md:99; .plans/20261218-133304-telegram-two-way-parent.md:26)
2. Define queue overflow so it respects entries owned by an in-flight conductor send, and test a 21st entry arriving before that send completes. (evidence: .plans/20261218-133305-telegram-readable-cards.md:104; .plans/20261218-133305-telegram-readable-cards.md:106)
3. Add the changelog validator to the root Commands table so the required verification command has a permitted command source. Keep the validation required by the changelog rules. (evidence: .plans/20261218-133305-telegram-readable-cards.md:149; AGENTS.md:145; changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Specify and test whether a short conductor card may remove a held run card even though its title does not identify the run. (evidence: .plans/20261218-133305-telegram-readable-cards.md:99; .plans/20261218-133305-telegram-readable-cards.md:106)
2. Change the redaction test to assert the complete expected redacted text rather than unchanged input length. (evidence: .plans/20261218-133305-telegram-readable-cards.md:98; apps/dashboard/core/watch.mjs:343)

ADD THESE EDGE CASES:
- A new held entry arrives during a conductor send; completion removes only entries owned by that send.
- A send remains in flight beyond the 60-second mark and completes after an entry is released or claimed again.
- Keep the post-merge phone check for Telegram’s acceptance of the dashboard link; that behavior is not verified by the fake server.

Do not change anything the validation did not flag.
```