## Plan validation (codex): 20261214-010017-conductor-quiet-events-and-follow-ups.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Step 4 looks up the live lead chat with `chats.get(lp.name + '/' + slug)`. Lead chats are keyed with the `lead:` prefix, as shown by the existing lookup in `leadChatsSetMode()` — `apps/dashboard/features/conductor/routes.mjs:235` — so the lookup can treat a working chat as missing and deliver its held reply early. Use the established lead-chat key and test that a held reply remains held beyond the timeout while background work continues.
- [Data reliability] D5 says the event write is at least once, but the watcher saves `next.runTickets` before it calls `addEvents()` — `apps/dashboard/features/watcher/watcher.mjs:157`, `apps/dashboard/features/watcher/watcher.mjs:354`, `apps/dashboard/features/watcher/watcher.mjs:357`. A crash or write failure between those operations can permanently lose a run follow-up from the event log and sprint view. Specify a durable retry strategy and test the failure window, or revise the guarantee and obtain the owner’s decision on that loss.
- [Tests] The plan changes the watcher’s extraction of a run ticket’s origin and sprint but expressly omits a watcher-level test. The proposed pure and sprint tests supply those fields themselves and cannot prove that the watcher populates them — `apps/dashboard/features/watcher/watcher.mjs:157`, `.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:168`. Add a watcher test with a plan and a `ticket opened:` report line that checks the emitted event and resulting follow-up.
- [Verification] Both `grep -c` checks have unsuitable exit behavior: the first returns a failure when the expected count is zero, while the second succeeds even if the file exceeds 800 lines — `.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:189`. Replace them with allowed, executable checks that exit successfully only when their stated conditions hold.

### Non-blocking concerns

- [References] Step 5 cites `routes/project-runs.mjs`; confirm and correct the path before implementation — `.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:120`.
- [Changelog] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main` — `changelog.d/AGENTS.md:8`. Include it in verification.

### Edge cases the plan should address

- A lead remains busy past the late threshold, including after a dashboard restart — it must not produce a premature late event.
- A watcher event write fails after the run-ticket state is saved — the follow-up must either be retried or its accepted loss must be explicit.
- A late-event queue write fails while the event-log write succeeds — `addEvents()` catches queue errors, so clearing `heldReply` can lose conductor delivery (`apps/dashboard/features/watcher/watcher-notify.mjs:96`).

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Use the established lead-chat key for the late-delivery lookup, and test that a reply stays held beyond the timeout while background work continues. The proposed lookup omits the lead: prefix (evidence: apps/dashboard/features/conductor/routes.mjs:235; .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:119).
2. Specify and test a durable retry strategy for run follow-up events when the watcher fails after saving run-ticket state but before writing events, or seek the owner’s decision on accepting that loss. The current write order is not at least once (evidence: apps/dashboard/features/watcher/watcher.mjs:157, apps/dashboard/features/watcher/watcher.mjs:354, apps/dashboard/features/watcher/watcher.mjs:357).
3. Add a watcher-level test with a plan and a ticket-opened report line that verifies the emitted origin and sprint fields and the resulting follow-up. The proposed tests construct those fields themselves (evidence: apps/dashboard/features/watcher/watcher.mjs:157; .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:168).
4. Replace the two grep count checks with allowed commands that exit successfully only when their stated conditions hold: zero old phrases and fewer than 800 lines (evidence: .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:189).

SHOULD FIX:
1. Confirm and correct the Step 5 project-runs.mjs reference (evidence: .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:120).
2. Add the required changelog validation command to verification (evidence: changelog.d/AGENTS.md:8).

ADD THESE EDGE CASES:
- A lead remains busy past the late threshold, including after a dashboard restart.
- The watcher event write fails after run-ticket state is saved.
- The late-event queue write fails while the event-log write succeeds; addEvents catches queue failures before the held reply is cleared (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:96).

Do not change anything the validation did not flag.
```