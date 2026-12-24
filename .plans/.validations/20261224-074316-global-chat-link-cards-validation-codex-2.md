## Plan validation (codex): 20261224-074316-global-chat-link-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cache consistency] The click returns without waiting for `relink()`. If a refresh is running, `relink()` waits while a subsequent GET or page reload can still read the old parent and show an actionable card after GitHub accepted the link. This contradicts the reload and immediate-read expectations — `.plans/20261224-074316-global-chat-link-cards.md:83`, `.plans/20261224-074316-global-chat-link-cards.md:218`, `.plans/20261224-074316-global-chat-link-cards.md:224`, `apps/dashboard/features/epics/epics-read.mjs:96` — coordinate reconciliation with the response or provide another reliable read-after-write mechanism, and test a click and reload during a held refresh.

- [Cache refresh] Keeping the old sub-issue `mark` does not guarantee that the next refresh rereads the affected parent. `readSubs()` skips the read when the newly fetched total, completed count and update time match that mark; another concurrent change can leave those values unchanged even though the rows differ. Incorrect rows or counts can remain for up to six hours — `.plans/20261224-074316-global-chat-link-cards.md:220`, `apps/dashboard/features/epics/epics-read.mjs:13`, `apps/dashboard/features/epics/epics-read.mjs:80` — invalidate the affected marks explicitly and test a refresh whose fetched mark would otherwise equal the old mark.

- [Retry behavior] The card promises a retry when a request gets no answer, but the specified handler only covers a thrown fetch or a malformed response. A fetch that stays pending can leave the card at “Checking…” or “Adding…” indefinitely — `.plans/20261224-074316-global-chat-link-cards.md:87`, `.plans/20261224-074316-global-chat-link-cards.md:92`, `.plans/20261224-074316-global-chat-link-cards.md:229` — specify bounded timeouts for GET and POST, handle a timed-out POST as an uncertain result, and test requests that never settle. The existing Groups page uses a bounded request for the same reason (`apps/dashboard/features/epics/groups-page.js` on the cited predecessor).

### Non-blocking concerns

- [Card limit] The five-card limit is given to the chat, but the parser and renderer have no specified limit if the model emits six valid blocks — `.plans/20261224-074316-global-chat-link-cards.md:106`, `.plans/20261224-074316-global-chat-link-cards.md:203` — define the behavior for excess blocks and test it.
- [Browser test] The test links the proposal and reloads it before asking to click the same ticket with another parent and then with a failed GitHub call. The linked card has no button — `.plans/20261224-074316-global-chat-link-cards.md:90`, `.plans/20261224-074316-global-chat-link-cards.md:324` — reset the fixture or use separate proposals for those cases.
- [Verification scope] The predecessor has not merged into this checkout. Its cited commit was available for reading, but the final merged code is not yet verified — `.plans/20261224-074316-global-chat-link-cards.md:7` — recheck the integration references after that merge. The GitHub response shape and API behavior also require the plan’s intended integration verification; this review made no live requests.

### Edge cases the plan should address

- A refresh remains in progress when a successful click is followed immediately by a GET or reload.
- A parent’s next fetched mark equals its previous mark despite changes to its sub-issue rows.
- A POST times out after GitHub may have accepted it; retrying must reconcile the result safely.
- The model returns more than five valid proposal blocks in one answer.
- The epic has a positive total but no `subs` entry yet, as can occur between the reader’s two saves (`apps/dashboard/features/epics/epics-read.mjs:103`).

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261224-074316-global-chat-link-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Coordinate cache reconciliation with the click response, or provide another reliable read-after-write mechanism, so an immediate GET or reload cannot show the old parent after a successful GitHub link while a refresh is running. Add a test that holds a refresh across the click and reload. (evidence: .plans/20261224-074316-global-chat-link-cards.md:83; .plans/20261224-074316-global-chat-link-cards.md:218; .plans/20261224-074316-global-chat-link-cards.md:224; apps/dashboard/features/epics/epics-read.mjs:96)
2. Explicitly invalidate the affected parents' sub-issue marks instead of keeping them, and test a subsequent refresh whose fetched mark would otherwise equal the old mark. readSubs() can skip the read for six hours when the mark matches. (evidence: .plans/20261224-074316-global-chat-link-cards.md:220; apps/dashboard/features/epics/epics-read.mjs:13; apps/dashboard/features/epics/epics-read.mjs:80)
3. Specify bounded GET and POST timeouts and retry behavior for requests that never settle. Treat a timed-out POST as an uncertain result and reconcile safely before another write. Add tests for both pending requests. (evidence: .plans/20261224-074316-global-chat-link-cards.md:87; .plans/20261224-074316-global-chat-link-cards.md:92; .plans/20261224-074316-global-chat-link-cards.md:229)

SHOULD FIX:
1. Define and test how the parser or renderer handles more than five valid proposal blocks in one answer; the current limit is only an instruction to the chat. (evidence: .plans/20261224-074316-global-chat-link-cards.md:106; .plans/20261224-074316-global-chat-link-cards.md:203)
2. Reset the browser-test fixture or use separate proposals for the other-parent and failed-GitHub cases, since the first successful click removes the linked card's button. (evidence: .plans/20261224-074316-global-chat-link-cards.md:90; .plans/20261224-074316-global-chat-link-cards.md:324)
3. Recheck the integration references against the actual merged predecessor before implementation. The cited predecessor commit was available, but its final merge is not yet verified. (evidence: .plans/20261224-074316-global-chat-link-cards.md:7)

ADD THESE EDGE CASES:
- A refresh remains in progress when a successful click is followed immediately by a GET or reload.
- A parent's next fetched mark equals its previous mark despite changes to its sub-issue rows.
- A POST times out after GitHub may have accepted it.
- The model emits more than five valid proposal blocks in one answer.
- An epic has a positive total but no subs entry yet between the reader's two saves. (evidence: apps/dashboard/features/epics/epics-read.mjs:103)

Do not change anything the validation did not flag.
```