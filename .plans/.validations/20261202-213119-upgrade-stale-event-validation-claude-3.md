**Validation round:** 3

## Plan validation: 20261202-213119-upgrade-stale-event.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-2 edits hold. Every input of step 2 lands in the case the test expects under the new order of `upgradeStale()` (confirmed-not-stale → clear, stale, else keep). All cited lines are correct on the current `main`. Four small points remain. The main one: the step 1 text reads `bs.state` and `run.state` without a null guard, so a literal build throws on the "bs null" and "run null" keep cases. None of the four points blocks the plan.

### Walk of step 2 through the step 1 order

Base input: `run = { state: 'pr', pr: { number: 41, url }, prState: 'OPEN', hash: H0 }`, `bs = { state: 'outdated', hash: H1 }`, H0 ≠ H1, both 16 hex.

| Step 2 input | Clear clause hit? | Stale? | Result | Test expects |
| --- | --- | --- | --- | --- |
| base, saved null | none | yes | key `41:H1`, event | event + key ✓ |
| base, saved `41:H1` | none | yes, key = saved | same key, no event | ✓ |
| second hash H2, saved `41:H1` | none | yes | `41:H2`, event | ✓ |
| A → B → A | none | yes each time | event on the 3rd call | ✓ |
| `bs` null | none (`bs?.state` undefined) | no (needs `bs?.state`, see N1) | keep | ✓ |
| `bs.state: 'error'` / `'missing'` | none | no | keep | ✓ |
| outdated, no `hash` | clause 4 fails `HASH.test(undefined)` | no | keep | ✓ |
| `run` null | clause 2 needs an object | no (needs `run?.state`, see N1) | keep | ✓ |
| `prState` undefined, H0 ≠ H1 | clause 3 no, clause 4 hashes differ | no (needs OPEN) | keep | ✓ |
| `run.hash` missing or `'xyz'` | clause 4: `run.hash === bs.hash` false | no (`HASH.test`) | keep | ✓ |
| `run.pr` with no `number` | none | no (integer `number`) | keep | ✓ |
| same hash (H0 = H1) | clause 4 | — | clear | ✓ |
| MERGED / CLOSED | clause 3 | — | clear | ✓ |
| `state: 'failed'` / `'running'` | clause 2 | — | clear | ✓ |
| `bs.state: 'ok'` | clause 1 | — | clear | ✓ |

The 16-hex rule matches in step 1 (`HASH.test(run.hash)`, `HASH.test(bs.hash)`) and step 9 (`/^[0-9a-f]{16}$/.test(String(…))`). Step 9 sits after the `sp.bootstrap !== 'outdated'` gate (`apps/dashboard/page/app.js:4141`), so the page and the watcher agree on `ok` (no STALE row, key cleared). The goal example hashes `fd64aab7de8d5137` and `c17f8d6bae708870` are 16 hex.

### Blocking issues

None.

### Non-blocking concerns

- N1 [Discrepancies / null safety] Step 1's stale case says `run.state === 'pr'` and `bs.state === 'outdated'`, and clauses 3–4 of the clear case say `run.state === 'pr'`. Step 2 passes `bs = null` and `run = null` (the server passes `bs = null` when busy, step 4; `bootstrapRunOf()` gives `null`, `apps/dashboard/server.mjs:1192-1193`). A literal build throws a TypeError in the watcher tick on these inputs. The unit test catches it, but the plan should not cause the error. Fix: write `run?.state` and `bs?.state` in step 1 (as clause 1 already does with `bs?.state`), or state that clauses with `run`/`bs` null fall to "keep" with no property read.
- N2 [Verify can fail] E2e step 6 says "A check that skips the `bs.state === 'outdated'` condition would give one". This claim is wrong. `bootstrapStatus()` gives `{ state: 'missing' }` with no `hash` (`server.mjs:1136`), so the stale case's `HASH.test(bs.hash)` already blocks the event without the `outdated` condition. The `outdated` condition matters only for `ok` with a hash, and clause 1 clears that case first. Step 6 is still a useful "no bootstrap.json → no event" check. Reword the sentence ("a check that treats a missing setup as stale would give one"), or drop the claim.
- N3 [Edge / cost] Step 4 calls `bootstrapStatus(proj.root)` on every tick for every registered project, also when the project has no upgrade run. With no page open, this starts `render.mjs --status` for each bootstrapped project once per `BOOTSTRAP_TTL` (10 min, `server.mjs:1132`, `1139-1142`) where nothing called it before. Suggestion: read `bootstrapRunOf()` first, and call `bootstrapStatus()` only when `run?.state === 'pr'`; else pass `bs = null` (clause 2 still clears a non-`pr` run, and `run` null keeps the key, so the results do not change).
- N4 [Sibling plan] Plan 100002's page test reads every `notifyMac(` match in `server.mjs` as a call, including comments (`.plans/20261130-100002-mute-per-project.md:123`, "Write no `notifyMac(` text in a comment"; test `:157`). Step 6 adds a comment next to the call. Add to step 6: the comment must not contain the text `notifyMac(`.
- N5 [Scope / parent] The parent plan still does not name this add-on (`grep 213119` in `.plans/20261129-172836-conductor-parent.md` finds nothing). Round 1 F9 marked this as an owner follow-up. It is still open, so this report does not raise it again as a new finding.

### Verified claims

- `render.mjs:28-31` (the hash covers the templates and the answers). `server.mjs:1139-1140` (busy returns the old result), `:1198` (`prState` from `prLists`), `:2222` (a failed read keeps `allByBranch`). `upgrade-run.mjs:101-107` (`writeStatus` rewrites in place). `app.js:786` (`upsOf`), `:811` (`issuesUrl` gate), `:866-867` (`upAll` only `live`/`ok`). `dash.mjs:96` (`eventLine` print). `watcher.test.mjs:43` (the fake gh picks its folder by the cwd basename).
- `watch.mjs` has no imports, and exports `prEvents`, `canAutoLaunch` etc. The import line is at `server.mjs:40`. The `loadWatch()` `blank` object is at `server.mjs:2601`. `checkWatchedSubs()` is at `:2921`, called in step 5b at `:3453-3454`. Step 7 is `saveWatch` → `addEvents` → notifications (`:3501-3523`), so watch.json holds the key before the event is visible (e2e step 3 is sound).
- The watcher refreshes every PR list before each tick (`server.mjs:3546-3549`), so `prState` is known in the watcher after the first good read.
- `eventLine()`, `val()` (`conductor.mjs:49`, `62-82`). The 200-character loop has no `prHash`/`hash` today (`conductor.test.mjs:82-84`). The existing assertion "a PR of older templates hides" is at `dashboard.test.mjs:608`.
- `docs/plans-dashboard.md:358` (the notification list), `:391` (the upgrade paragraph), `:512` (the events table).
- The `changelog-validate.mjs --base origin/main` command exists. `VERSION_FILE` is empty, so no version step applies.
- `bootstrapUpgrade()` refuses only for an equal hash (`server.mjs:1253`), so "↻ start again" on a stale row starts a run.

### Edge cases the plan should address

- A null `run` or `bs` reaches the helper on real ticks (a mid-write read, the first status call, the busy refresh). The helper must not throw (N1).
- A headless server (no page open) now runs status checks for every bootstrapped project (N3).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (real; e2e step 6's failure claim is inaccurate, N2)

```
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 1, write the property reads null-safe (`run?.state`, `run?.pr`, `bs?.state`, `bs?.hash`) in the clear and stale cases, so that the step 2 inputs `bs` null and `run` null fall to "keep" and do not throw (evidence: plan step 1 stale case "`bs.state === 'outdated'`"; server.mjs:1192-1193 gives run null).
2. In e2e step 6, replace "A check that skips the `bs.state === 'outdated'` condition would give one" with a true claim, for example "a check that treats a project with no setup as stale would give one". A `missing` status has no hash, so `HASH.test(bs.hash)` alone already blocks the event (evidence: server.mjs:1136).
3. In step 4, read `bootstrapRunOf(proj.root)` first and call `bootstrapStatus()` only when `run?.state === 'pr'` (else pass `bs = null`). The results do not change, and the watcher does not start a `render.mjs --status` run every 10 minutes for each bootstrapped project with no upgrade PR (evidence: server.mjs:1132, 1139-1142).
4. In step 6, say that the comment next to the new call must not contain the text `notifyMac(`, because plan 100002's page test reads every match as a call (evidence: .plans/20261130-100002-mute-per-project.md:123, 157).

ADD THESE EDGE CASES:
- None beyond the items above.

Do not change anything the validation did not flag.
```
