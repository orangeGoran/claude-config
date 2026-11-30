## Plan validation (codex): 20261130-100003-fleet-waves.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [State recovery] A missing **or bad** fleet file is treated as a new installation and replaced with a baseline. A truncated or otherwise unreadable file can therefore erase the record of active starts, blocked canaries and collector attempts, allowing work to be repeated — [.plans/20261130-100003-fleet-waves.md:152](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:152), [.plans/20261130-100003-fleet-waves.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:153) — distinguish a genuinely absent file from an invalid or unreadable one; stop fleet writes and surface an actionable error for the latter.
- [Run adoption] An already-open PR is left in `starting` for adoption, but adoption requires its run’s `startedAt` to be no earlier than the launch or wave start minus five seconds. A matching PR opened before the wave cannot satisfy that condition, so the member times out and the canary blocks — [.plans/20261130-100003-fleet-waves.md:36](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:36), [.plans/20261130-100003-fleet-waves.md:154](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:154), [server.mjs:1188](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1188) — define a safe way to adopt an existing matching open PR and test a PR whose run predates the wave.
- [Retry] Retry records the click time, but `memberState()` accepts runs started up to five seconds before it. A recently failed run can therefore be adopted again before the retry starts, immediately re-blocking the wave — [.plans/20261130-100003-fleet-waves.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:142), [.plans/20261130-100003-fleet-waves.md:155](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:155) — distinguish the old attempt by run identity or another unambiguous marker, and test retry within the five-second window.
- [Security] The plan copies `run.error` into the fleet member and exposes it through the new endpoint and drawer without naming a redaction step. The existing upgrade runner writes the raw exception message into its status file; it redacts the separately logged message only — [.plans/20261130-100003-fleet-waves.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:142), [upgrade-run.mjs:608](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/upgrade-run.mjs:608) — redact and bound status-derived errors before storing or returning them, including notification text, and test secret and URL-query removal.

### Non-blocking concerns

- [Integration] Phase 2, the conductor changes and the mute changes are not present in this checkout. Their final signatures and wiring are **not verified**; the plan’s step 0 checks symbol names but does not establish their behavior. Recheck the merged implementations before implementing the dependent steps — [.plans/20261130-100003-fleet-waves.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:138).
- [Testing] The readiness override hashes a throwaway templates folder, while the real `bootstrapStatus()` runs the renderer from the dashboard skill directory. The proposed harness should explicitly establish how those two sources produce the intended changing status; otherwise the test can pass or fail for reasons unrelated to the wave trigger — [.plans/20261130-100003-fleet-waves.md:161](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:161), [server.mjs:1077](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1077).

### Edge cases the plan should address

- An invalid or unreadable fleet file while a run or collector is live — recovery must preserve the at-most-once record.
- A matching open PR whose run started before the wave — it must not become a false launch timeout.
- Retry immediately after failure — the previous run must not be mistaken for the new attempt.
- A status error containing a secret or URL query — it must not reach the API, fleet file or notification.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100003-fleet-waves.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Distinguish an absent fleet file from an invalid or unreadable file. Stop fleet writes and surface an actionable error for the latter so active launch and collector records are not discarded. Add recovery tests. (evidence: .plans/20261130-100003-fleet-waves.md:152 and :153)
2. Define safe adoption of an already-open matching upgrade PR whose run began before the wave, and test that it does not time out. (evidence: .plans/20261130-100003-fleet-waves.md:36 and :154; apps/dashboard/server.mjs:1188)
3. Identify retry attempts unambiguously so a failed run from the preceding five seconds cannot be adopted again. Add an immediate-retry test. (evidence: .plans/20261130-100003-fleet-waves.md:142 and :155)
4. Redact and bound status-derived errors before storing or returning them, including notification text. Test removal of secrets and URL queries. (evidence: .plans/20261130-100003-fleet-waves.md:142; skills/bootstrap-project/scripts/upgrade-run.mjs:608)

SHOULD FIX:
1. Require a behavior and signature check against the merged phase 2, conductor and mute implementations before the dependent implementation starts; symbol-name checks alone cannot verify their integration. (evidence: .plans/20261130-100003-fleet-waves.md:138)
2. Specify how the throwaway templates override and the real bootstrap status renderer use consistent template inputs in the end-to-end harness. (evidence: .plans/20261130-100003-fleet-waves.md:161; apps/dashboard/server.mjs:1077)

ADD THESE EDGE CASES:
- An invalid or unreadable fleet file while a run or collector is live.
- A matching open PR whose run started before the wave.
- Retry immediately after a failure within the five-second matching window.
- A status error containing a secret or URL query.

Do not change anything the validation did not flag.
```