**Validation round:** 1

## Plan validation: 20261223-022948-test-worker-name-and-install-defects.md

**Verdict:** APPROVE WITH CHANGES

Both defects exist at `26987a12`, and the design fixes them. There are no blocking issues. Four small corrections are below.

### Blocking issues

None.

### Non-blocking concerns

- [Docs] The plan updates three places of `docs/plans-dashboard.md`, but the "Test workers" example also quotes the full poll request — `docs/plans-dashboard.md:261` (`GET /worker/next?name=mini&budget=6&os=darwin&caps=patch,snapshot&speed=…`) — the example is out of date when the worker sends `&worker=<id>`. Add it to step 7.
- [Discrepancy] Context, "Old data", says that an old `<n>.install-key` with an empty submodule part always leads to a new install. This is true only for a next job with submodules. A commit with no `.gitmodules` file has `subs = ''` (`apps/test-worker/worker.mjs:614-619`), so with the same command and key files it gives the same key and skips the install once — correct the sentence, or accept the case in one line. It affects only keys saved before the fix.
- [Ambiguity] Step 4 gives two rules for the 409 line: "when the last answer was not a 409 too", and "a flag cleared by a 200 or 204". They differ for 409 → network error → 409 (the first prints again, the second does not) — `ask()` at `apps/test-worker/worker.mjs:1040-1073` has such failed polls (`r = null`) — keep only the flag rule.
- [How to verify] `installIn()` and its call in `runJob()` change for snapshot jobs too (`runSubs`, `apps/test-worker/worker.mjs:899,930`), but the verify list has no `apps/test-worker/test/worker-snapshot.test.mjs`, which runs snapshot jobs through a real book. A wrong return value there (for example `true` in place of `'ok'`) refuses each snapshot job — add the file to the list.

### Edge cases the plan should address

- The first worker can lose its name to the waiting twin also after a dashboard restart (the book is in memory only) or after a network cut: the first of the two that polls gets the name, and the other one is then refused. The plan names only the speed measure. One worker still gets the work, so one sentence in the decision and in the docs is enough.
- The name can be free after 60 s, but the refused worker asks again only after its back-off (up to 30 s), so it can take about 90 s until it gets work. The docs text of step 7 should not promise work at 60 s.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one inexact statement about old keys)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `seen()` has one production caller, `worker-port.mjs:156`; the worker's `installIn()` has one caller, `worker.mjs:930`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401 / name in use for the changed endpoint (404 and another tenant do not apply)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the request example at line 261 is missing)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38,53`; no deny rule matches)
- [x] Release note step present (or `no-changelog` justified)

Checked by reading only. No test was run. `lane-check.mjs plan` gives `fast`, as the header says.

```
Update the plan at .plans/20261223-022948-test-worker-name-and-install-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 7 and in the docs line of Affected files, add the poll example of "Test workers": it must show the new worker=<id> query. (evidence: docs/plans-dashboard.md:261)
2. In Context, "Old data", correct the sentence about old install keys: a commit with no .gitmodules file can still match a key that an earlier failed read saved, and then skips the install once. (evidence: apps/test-worker/worker.mjs:614-622)
3. In step 4, keep one rule for the 409 line: a flag set by a 409 and cleared only by a 200 or 204. Remove "when the last answer was not a 409 too". (evidence: apps/test-worker/worker.mjs:1049-1071)
4. In How to verify, add: node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker-snapshot.test.mjs (evidence: apps/test-worker/worker.mjs:899,930)

ADD THESE EDGE CASES:
- After a dashboard restart or a network cut, the worker that polls first gets the name; the other one is refused.
- A refused worker can get work up to about 90 s after the last poll of the other worker (60 s plus a back-off of up to 30 s).

Do not change anything the validation did not flag.
```
