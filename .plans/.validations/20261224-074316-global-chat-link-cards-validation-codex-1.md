## Plan validation (codex): 20261224-074316-global-chat-link-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency and cache] The ownership check does not guarantee one writer. `ownsWatcher()` returns true when no live process holds the watcher lock, so two dashboards with the watcher off can both pass the check while each has its own `busy` set. Meanwhile, `epicsReader.save()` refuses to save without that lock. A successful GitHub write can therefore leave the cache unchanged, and two dashboards can act at once — `apps/dashboard/features/watcher/watcher.mjs:792`, `apps/dashboard/features/epics/epics-read.mjs:34`, `.plans/20261224-074316-global-chat-link-cards.md:209` — require exclusive ownership that also permits the cache update, and test the no-lock and two-dashboard cases.
- [Freshness] The click rechecks that the epic still has sub-issues, but does not recheck whether the ticket acquired non-PO sub-issues since the saved read. It can therefore link an issue that is now itself an epic, contrary to R2 — `.plans/20261224-074316-global-chat-link-cards.md:63`, `.plans/20261224-074316-global-chat-link-cards.md:73` — check the ticket’s current sub-issues before writing, and refuse when their classification is unknown.
- [Parent validation] R3 requires only that `parent_issue_url` be present. The existing `issueRow()` converts an unparseable value to `null`, the same value as no parent — `apps/dashboard/features/epics/epics.mjs:43`, `.plans/20261224-074316-global-chat-link-cards.md:73` — accept an explicit null as no parent, validate any non-null parent URL, and refuse an unknown or malformed value.
- [Cache reconciliation] `relink()` adds the ticket to the observed parent but does not remove it from any previously cached parent. The epic view renders tickets from each parent’s saved rows, and R2 treats a saved row as proof of a link before checking the ticket’s parent — `apps/dashboard/features/epics/epics.mjs:242`, `.plans/20261224-074316-global-chat-link-cards.md:57`, `.plans/20261224-074316-global-chat-link-cards.md:207` — reconcile stale rows and counts for other parents, preserve uncertainty where counts cannot be established, and test a ticket moved externally between epics.
- [Response contract] A failed GitHub write must return a short error and leave the card retryable, but the specified response has only `{ ok, link }`, while an `open` link has `why: null`. The card therefore has no defined field from which to show the error — `.plans/20261224-074316-global-chat-link-cards.md:65`, `.plans/20261224-074316-global-chat-link-cards.md:76`, `.plans/20261224-074316-global-chat-link-cards.md:138` — define a redacted error field and its behavior for failed writes and busy requests, and test it through the route and card.

### Non-blocking concerns

- [Verification scope] The predecessor has not merged into this checkout. The global-chat references were checked against the plan’s cited `auto/20261224-000105-global-conductor-chat` branch; they must be checked again against the actual merged predecessor before implementation — `.plans/20261224-074316-global-chat-link-cards.md:7`.
- [Error handling] The plan calls for a log line when `relink()` fails but does not explicitly require that line to pass through `ctx.redact()` — `.plans/20261224-074316-global-chat-link-cards.md:209`; the existing reader redacts caught errors at `apps/dashboard/features/epics/epics-read.mjs:127` — specify redaction for that log path.

### Edge cases the plan should address

- A delayed GET for a card returns after its POST succeeds — an older `open` response must not overwrite the newer `linked` state.
- The POST fails and the follow-up read finds a different parent — show that parent and reconcile the saved reads rather than leaving only a generic retryable error.
- A proposal-shaped block occurs inside a larger Markdown code fence — it should remain example code, not become an actionable card.
- The first card-state GET fails — provide a visible error and a way to retry instead of leaving “Checking…” indefinitely.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261224-074316-global-chat-link-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require exclusive ownership for the whole link operation that also permits the cache update. Test a dashboard with no watcher lock and two dashboards acting at once; ownsWatcher() can return true without a held lock, while epicsReader.save() requires the lock. (evidence: apps/dashboard/features/watcher/watcher.mjs:792; apps/dashboard/features/epics/epics-read.mjs:34; .plans/20261224-074316-global-chat-link-cards.md:209)
2. Recheck the ticket’s current sub-issues before the GitHub write, and refuse when their classification is unknown, so a ticket that became an epic after the saved read is not linked as a ticket. Add a test. (evidence: .plans/20261224-074316-global-chat-link-cards.md:63; .plans/20261224-074316-global-chat-link-cards.md:73)
3. Accept explicit null as no parent, but validate any non-null parent_issue_url and refuse malformed or unknown values. Add tests; issueRow() currently maps an unparseable URL to null. (evidence: apps/dashboard/features/epics/epics.mjs:43; .plans/20261224-074316-global-chat-link-cards.md:73)
4. Make relink() reconcile stale rows and counts for other cached parents when a current parent is observed, preserving uncertainty where counts cannot be established. Test an externally moved ticket and the resulting card and epic views. (evidence: apps/dashboard/features/epics/epics.mjs:242; .plans/20261224-074316-global-chat-link-cards.md:57; .plans/20261224-074316-global-chat-link-cards.md:207)
5. Define a redacted error field in the POST response for failed writes and busy requests, and specify how the retryable card displays it. Test the response through the route and card. The present contract has no field for the required error while an open link has why: null. (evidence: .plans/20261224-074316-global-chat-link-cards.md:65; .plans/20261224-074316-global-chat-link-cards.md:76; .plans/20261224-074316-global-chat-link-cards.md:138)

SHOULD FIX:
1. Recheck the global-chat references against the actual merged predecessor before implementation; this validation checked the cited predecessor branch because it is not merged into this checkout. (evidence: .plans/20261224-074316-global-chat-link-cards.md:7)
2. Require ctx.redact() on the relink() failure log path. (evidence: .plans/20261224-074316-global-chat-link-cards.md:209; apps/dashboard/features/epics/epics-read.mjs:127)

ADD THESE EDGE CASES:
- A delayed card GET must not replace a newer successful POST state.
- A failed POST followed by a read that finds another parent must show that parent and reconcile the cache.
- A proposal-shaped block inside a larger Markdown code fence remains example code.
- A failed initial card-state GET shows an error and offers a retry.

Do not change anything the validation did not flag.
```