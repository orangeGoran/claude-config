**Validation round:** 1

## Plan validation: 20261212-025921-check-slot-live-owner-keeps-ticket.md

**Verdict:** APPROVE WITH CHANGES

All references were checked against `origin/auto/20261211-202116-test-line` (PR #211), as the `Waits for` line requires.

### Blocking issues

None.

### Non-blocking concerns

- [Logic / edge case] Step 1 (b) does not keep the 2-hour cap when `staleMs` is bigger than 2 hours — plan line 67: `alive(info.pid) && (ageMs <= staleMs || …)`; branch `check-slot.mjs:221-227`, `CHECK_SLOT_STALE_MS` is read with `envWhole(env.CHECK_SLOT_STALE_MS, 1)` (branch `check-slot.mjs:804`), so any whole number is accepted — With `staleMs` = 4 h, a live PID with no `start`, or a reused PID (`sameProcess` false), and a 3-hour-old file returns false at `ageMs <= staleMs`. Today it returns true, because the age rule runs first. This goes against the plan's own rule "After 2 hours, the file must name a start time" (plan line 27) and the step 3 header text. Test 5 (plan line 85) claims "the 2-hour cap holds also when staleMs is bigger", but it covers only `info: null`. The default `staleMs` is 30 s and the value is a test hook, so this is an edge case and not a blocker — Write (b) as `alive(info.pid) && ((ageMs <= staleMs && ageMs <= MAX_AGE_MS) || ((ageMs <= MAX_AGE_MS || info.start) && sameProcess(info)))`, or use `Math.min(staleMs, MAX_AGE_MS)`. Add a unit case: `isStale({ info, ageMs: 3h, groups: [] }, { ...o(true, []), staleMs: 4h, sameProcess: () => false })` → true. It fails with the current Step 1 text and passes with the fix.
- [Owner decision] The plan picks Option A of #212, but the ticket lists A or B as "The choice to make" (`gh issue view 212`). `docs/roadmap.md` and the parent plan do not list this as an open decision, and the plan writes the choice down with a reason under "Decisions taken for the owner". This is acceptable, but the decision sheet or PR should name it so the owner can see it.
- [Verify] The grep in "How to verify" (plan line 110) prints one line today too (branch `check-slot.mjs:222`), so the "one line" check cannot fail. Only the manual "after the live-owner line" part can fail. The unit test of case 1 is the real guard, so this is fine. Optionally use `grep -n -A1 "if (alive(info.pid)" …` so the order shows in the output.
- [Docs] Step 3 and step 6 use "not proven" but do not define it. Define it once in the header and in contracts.md, for example: "the owner is not proven when the file names no start time".

### Edge cases the plan should address

- A suspended wrapper (Ctrl+Z / SIGSTOP) or a hung wrapper whose heartbeat stopped, whose PID still lives with the same start time — with Option A it keeps its ticket and its cores forever. Today the 2-hour rule frees them. Name this in "Decisions taken for the owner" as an accepted cost (the owner has to resume or kill the run).
- `staleMs` bigger than 2 hours with a live owner that has no start, or has a reused PID (see the first concern).
- `ps` gives nothing for a file that has a `start` value (for example, `ps` is missing): `sameProcess` returns true, so a live PID keeps a 3-hour-old ticket. The plan already states this on purpose (plan line 27). This is fine, but a reused PID on a machine with no `ps` can then hold cores until that PID ends.

### Logic check of Step 1 (every case asked for)

Order: (a) `!info` → `ageMs > staleMs || ageMs > MAX`; (b) live and (fresh, or (≤2h or has start) and sameProcess) → false; (c) >2h → true; (d) ≤staleMs → false; (e) no live group.

| Case | Today (branch :221-227) | After Step 1 | Correct? |
| --- | --- | --- | --- |
| no info, ≤staleMs | false | false | yes |
| no info, >staleMs | true | true | yes |
| no info, >2h, staleMs 4h | true (age rule) | true (a) | yes |
| live proven owner (start, same), 3h | true | false (b) | yes (the fix) |
| live owner without start, 3h | true | (b) fails on `info.start` → (c) true | yes |
| live owner without start, 60 s | false | false (b; sameProcess true with no start) | yes |
| reused PID (start, other), 3h | true | (b) fails → (c) true | yes |
| reused PID, 60 s, no live group | true | (e) true | yes |
| reused PID, 60 s, live group | false | (e) false | yes |
| reused PID, ≤staleMs | false | false (b) | yes |
| dead owner with live group, 3h | true | (c) true | yes |
| dead owner with live group, 60 s | false | (e) false | yes |
| dead owner, ≤staleMs | false | (d) false | yes |
| live, no start or reused, 3h, staleMs 4h | true | false (b, first operand) | no: see the first concern |

### Unit tests: fail today / pass after

- Case 1 (live proven, 3h, sameProcess true → false): today true at :222, so it fails; after the change it is false. Correct as the plan says.
- Case 2 (reused, 3h → true): passes today and after. The plan does not claim that it fails. It guards the `sameProcess` branch.
- Case 3 (dead, live group, 3h → true): passes today and after. It guards the dead-owner cap.
- Case 4 (no start, live PID, 3h → true; `o()` gives the default `sameProcess = () => true`): passes today and after. It catches a version of (b) that leaves out `(ageMs <= MAX_AGE_MS || info.start)`, so it is a useful mutation guard.
- Case 5 (null info, 3h, staleMs 4h → true): passes today and after. It catches a version of (a) that leaves out the MAX cap.
- Reclaim case: `holdTicket` (selftest :141-147) writes the real `startOf(process.pid)` when `start` is not given; `old()` (:126) sets the file time back; `reclaim(r.pool, 30000)` (check-slot.mjs :483) → `reclaimLocked` → `lockIsStale` with the real `sameProcess`. Today both files are older than 2h, so the result is 2 and the test fails. After the change, f1 is kept (live, same start) and f2 is freed (start of 1970 ≠ real start), so the result is 1. Correct. The skip condition is the same as at :268.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`isStale` :221, `MAX_AGE_MS` :93, `sameProcess` :265, `startOf` :234, `lockIsStale` :327, `reclaim` :483, `ownStart`/`enqueue` :511-555, heartbeat :897-903, selftest `old` :126, `holdTicket` :141, test names :251 and :268, case 'older than 2 hours' :258, contracts.md :105; on main, `.claude/scripts/check-slot.mjs` and the template have the same blob 297e446)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `git grep isStale` on the branch finds only the template, its selftest and the old repo copy under `.claude/`, which a run cannot write and the After merge step covers)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (Option A is written down, see the concern)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template text stays short and generic)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (the contracts.md line is updated; no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(grep *)` in `.claude/settings.json:25,41`; no deny rule matches; the grep check is weak, see the concern)

```
Update the plan at .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 1 (b), cap the first operand at 2 hours, so a live owner with no start, or with a reused PID, never keeps a file older than 2 hours when CHECK_SLOT_STALE_MS is bigger than 2 hours: `if (alive(info.pid) && ((ageMs <= staleMs && ageMs <= MAX_AGE_MS) || ((ageMs <= MAX_AGE_MS || info.start) && sameProcess(info)))) return false;`. Add the unit case `isStale({ info, ageMs: 3 * 3600 * 1000, groups: [] }, { ...o(true, []), staleMs: 4 * 3600 * 1000, sameProcess: () => false })` → true. (evidence: plan line 67; branch check-slot.mjs:221-227 and :804)
2. Define "not proven" once in the header text (step 3) and in the contracts.md line (step 6): the owner is not proven when the file names no start time. (evidence: plan lines 69, 72)
3. In "Decisions taken for the owner", say that Option A was picked from the two options of #212, and name the accepted cost: a suspended (Ctrl+Z) or hung wrapper with a live PID keeps its ticket and cores until it is resumed or killed. (evidence: gh issue 212 "The choice to make")
4. Optional: make the order check in How to verify show in the output, for example `grep -n -A1 "if (alive(info.pid)" skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`, because the current grep prints one line before the change too. (evidence: branch check-slot.mjs:222)

ADD THESE EDGE CASES:
- A suspended or hung wrapper with a live PID and the same start time keeps its ticket at any age (an accepted cost of Option A).
- CHECK_SLOT_STALE_MS bigger than 2 hours with a live owner that has no start, or that has a reused PID.

Do not change anything the validation did not flag.
```
