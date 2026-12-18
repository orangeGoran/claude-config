## Plan validation (codex): 20261218-133305-telegram-readable-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The new held queue stores run-card text without redaction. Run-card reasons can come directly from report status text, including a `BLOCKED` status; the shared JSON writer does not request restrictive permissions — [rules.mjs:128](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/rules.mjs:128), [blocked.mjs:80](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/blocked.mjs:80), [server.mjs:385](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:385), [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:103) — a status containing a token or URL query can be persisted and sent to Telegram. Redact run-card text before it is saved or sent, and test secrets in both failed and blocked reasons.

- [Delivery] The plan removes held cards before sending the conductor card, retaining them only in memory until its result arrives. A crash or restart during the request loses the safety-net cards; a failed fallback send also loses them — [plan:105](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:105), [telegram.mjs:44](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/telegram.mjs:44) — this contradicts the plan’s promise that a failed conductor send will not lose the run card. Specify durable recovery and retry behavior for the held cards, including the duplicate risk after an uncertain timeout, and test it.

- [Concurrency] A synchronous load/change/save prevents interleaving only within one Node process. `POST /api/notify` can write the same rules file from another dashboard, and the JSON writer makes each replacement atomic without locking the read-modify-write sequence — [routes.mjs:114](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/routes.mjs:114), [server.mjs:385](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:385), [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:103) — concurrent writes can discard a held alert or a rule change. Define cross-process coordination for every writer of the rules file and add a test with two writers.

- [Mute] The overflow path sends the oldest held card without rechecking its project’s current mute state; the conductor-send failure path likewise sends removed cards after an asynchronous request without a fresh mute check — [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:103), [plan:105](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:105), [routes.mjs:61](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/routes.mjs:61) — muting a project after its card was held can still produce its alert. Apply the current mute check to every held-card release path and test both cases.

### Non-blocking concerns

- [Coverage] The plan says a live conductor requires a real `claude`, but the existing conductor harness supplies a fake Claude and can start a live conductor chat — [plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:130), [conductor-helpers.mjs:82](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor-helpers.mjs:82). Consider an integration test that exercises the watcher-to-conductor hold with that harness.
- [Limits] A 3,500-code-point text cap cuts some conductor messages below the stated 4,096-character Telegram limit — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:98), [parent plan:27](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133304-telegram-two-way-parent.md:27). Clarify the reserved space and document the practical limit.
- [Verification] Acceptance of the generated HTML and local dashboard links by the real Telegram service remains unverified. The planned post-merge phone check is needed to prove it — [plan:129](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:129).

### Edge cases the plan should address

- A dashboard restart while a conductor send is in flight, followed by a failed or uncertain send — the held run alert needs a recoverable owner.
- A project muted after its card enters the queue but before overflow or fallback — no run alert should be sent.
- A rule edit from a second dashboard while the watcher saves a held card — neither change should be lost.
- A failed or blocked status containing a fake token or URL query — neither persisted state nor Telegram output should contain it.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Redact failed and blocked run-card text before it is persisted or sent, and add tests with fake secrets and URL queries in both kinds of reason. The reason can come directly from report status, and the shared JSON writer does not request restrictive permissions. (evidence: apps/dashboard/features/telegram/rules.mjs:128, apps/dashboard/core/blocked.mjs:80, apps/dashboard/server.mjs:385, .plans/20261218-133305-telegram-readable-cards.md:103)
2. Specify durable recovery and retry behavior for held run cards when a conductor send is in flight during a crash or restart, and when its fallback send fails. Address duplicate delivery after an uncertain timeout and test these cases. (evidence: .plans/20261218-133305-telegram-readable-cards.md:105, apps/dashboard/features/telegram/telegram.mjs:44)
3. Coordinate every read-modify-write of the Telegram rules file across dashboard processes, and add a two-writer test proving that a rule edit and a held-card update both survive. A synchronous block only serializes work in one process. (evidence: apps/dashboard/features/telegram/routes.mjs:114, apps/dashboard/server.mjs:385, .plans/20261218-133305-telegram-readable-cards.md:103)
4. Recheck the project’s current mute state before every held-card release, including queue overflow and fallback after a failed conductor send. Add tests that mute the project after the card is held. (evidence: .plans/20261218-133305-telegram-readable-cards.md:103, .plans/20261218-133305-telegram-readable-cards.md:105, apps/dashboard/features/telegram/routes.mjs:61)

SHOULD FIX:
1. Correct the harness constraint that a live conductor needs a real Claude, and consider an integration test using the existing fake Claude and live conductor harness. (evidence: .plans/20261218-133305-telegram-readable-cards.md:130, apps/dashboard/features/conductor/conductor-helpers.mjs:82)
2. Clarify and document the practical 3,500-code-point text cap and its reserved space, since it is below the stated Telegram limit. (evidence: .plans/20261218-133305-telegram-readable-cards.md:98, .plans/20261218-133304-telegram-two-way-parent.md:27)

ADD THESE EDGE CASES:
- Restart while a conductor send is in flight, including failed and uncertain delivery.
- A project muted after its run card is held and before overflow or fallback.
- A rule edit from a second dashboard concurrent with a held-card update.
- A failed or blocked status containing a fake token or URL query.

Do not change anything the validation did not flag.
```