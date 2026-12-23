## Plan validation (codex): 20261223-023126-plan-start-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Origin freshness] The proposed watcher check fetches only after it finds a difference, and the line check fetches only after an unreadable origin copy. Both can accept a stale local `origin/*` ref that still matches the checkout, even though another clone pushed a different plan or a new PO question. The launcher fetches the base before reading it, so it can start with text the dashboard did not check — `apps/dashboard/features/conductor/routes.mjs:514`, `.plans/20261223-023126-plan-start-defects.md:108`, `.plans/20261223-023126-plan-start-defects.md:112`, `.claude/scripts/auto-pipeline.sh:1828` — Refresh the relevant refs before the final decisions, define failure behavior, and test a remote-only change without an intervening fetch.

- [PO hold] The plan skips the origin read whenever the local file had a question at launch. A later question present only on origin can therefore pass, as can an unreadable origin copy. This contradicts D4, D8, and the dashboard rule that a plan with PO questions does not start — `.plans/20261223-023126-plan-start-defects.md:35`, `.plans/20261223-023126-plan-start-defects.md:39`, `.plans/20261223-023126-plan-start-defects.md:112`, `apps/dashboard/AGENTS.md:59` — Define how to distinguish an accepted old question from a new origin question, check origin even when the launch snapshot had a question, and reconcile the exception with the dashboard rule.

- [Queue concurrency] A second ▶ Launch preserves the queue item’s ID but changes its planned `holds`; the new asynchronous check uses the older `item`, and the existing post-await guard compares only the ID. A changed owner decision can thus be ignored and a plan can start under an obsolete exemption — `apps/dashboard/features/launch/routes.mjs:306`, `apps/dashboard/features/launch/routes.mjs:545`, `.plans/20261223-023126-plan-start-defects.md:117` — Version the decision or compare the checked holds with the current item after the await; retry when they differ. Add a concurrent relaunch test.

- [Gate concurrency] The new asynchronous hold checks run after the gate opens, but the specified synchronous checks do not recheck Pause all or the other mutable gate inputs. A pause or quota change during a slow fetch can be bypassed — `apps/dashboard/features/launch/routes.mjs:510`, `apps/dashboard/features/launch/routes.mjs:545`, `.plans/20261223-023126-plan-start-defects.md:118`, `docs/plans-dashboard.md:202` — Revalidate mutable gate state after the new awaits, without an await before launch, and test a pause during the hold check.

- [Release note] The plan specifies `audience: internal` for a visible dashboard behavior change. The changelog rules reserve that audience for changes with no user-visible effect and require `both` for visible behavior; they also require the changelog validator to pass, but the verification section omits it — `.plans/20261223-023126-plan-start-defects.md:127`, `changelog.d/README.md:36`, `changelog.d/README.md:40`, `changelog.d/AGENTS.md:8` — Use the applicable visible-change audience and customer text, and add the allowed changelog validation command to verification.

### Non-blocking concerns

- [Hold lifecycle] The plan clears a recorded line hold after `queueDrop()` and a start, but **Remove from line** and **Start now** call `removeItem()` directly. A quick requeue can show or use the previous decision’s still-fresh reason — `apps/dashboard/features/launch/routes.mjs:668`, `apps/dashboard/features/launch/routes.mjs:771` — Clear or associate the cached reason with the queue decision on every removal and replacement.

- [Verification limits] This review used repository reads only. It did not run the proposed tests or a live dashboard; those runs are needed to verify the resulting behavior.

### Edge cases the plan should address

- A remote-only plan edit or PO question while the local tracking ref still matches the local file — a successful read of that ref does not establish that it is current.
- A second ▶ Launch while an earlier line check is awaiting git — the item ID remains the same while its exemptions change.
- Pause all or a quota hold begins during a slow line check — the gate can change after its first check.
- A held item is removed and immediately queued again — its former cached reason must not affect the new decision.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-023126-plan-start-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Refresh the relevant origin refs before the final watcher content comparison and line PO check; define fetch-failure behavior and test a remote-only change when the local tracking ref still matches the checkout. The launcher fetches before it reads the plan. (evidence: apps/dashboard/features/conductor/routes.mjs:514, .plans/20261223-023126-plan-start-defects.md:108, .plans/20261223-023126-plan-start-defects.md:112, .claude/scripts/auto-pipeline.sh:1828)
2. Check origin even when the launch snapshot had a PO question, distinguish an accepted old question from a new origin-only question, and reconcile that exception with the dashboard PO rule and the unreadable-origin decision. (evidence: .plans/20261223-023126-plan-start-defects.md:35, .plans/20261223-023126-plan-start-defects.md:39, .plans/20261223-023126-plan-start-defects.md:112, apps/dashboard/AGENTS.md:59)
3. Version the queue decision or compare the checked holds with the current item after the async check, retrying if they changed; test a second launch during the check. The existing queue item keeps its ID across a second launch. (evidence: apps/dashboard/features/launch/routes.mjs:306, apps/dashboard/features/launch/routes.mjs:545, .plans/20261223-023126-plan-start-defects.md:117)
4. Revalidate mutable gate state after the new asynchronous checks, with no await before launch, and test Pause all during a slow hold check. (evidence: apps/dashboard/features/launch/routes.mjs:510, apps/dashboard/features/launch/routes.mjs:545, .plans/20261223-023126-plan-start-defects.md:118, docs/plans-dashboard.md:202)
5. Use the applicable visible-change changelog audience and customer text, and add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification. (evidence: .plans/20261223-023126-plan-start-defects.md:127, changelog.d/README.md:36, changelog.d/README.md:40, changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Clear the cached line-hold reason, or associate it with the queue decision, on every removal and replacement, including Remove from line and Start now. (evidence: apps/dashboard/features/launch/routes.mjs:668, apps/dashboard/features/launch/routes.mjs:771)

ADD THESE EDGE CASES:
- A remote-only plan edit or PO question while the local tracking ref still matches the local file.
- A second ▶ Launch while an earlier line check is awaiting git.
- Pause all or a quota hold begins during a slow line check.
- A held item is removed and immediately queued again.

Do not change anything the validation did not flag.
```