**Validation round:** 2

## Plan validation: 20261212-025921-check-slot-live-owner-keeps-ticket.md

**Verdict:** APPROVE

All symbols were checked on `origin/auto/20261211-202116-test-line` (PR #211), not on main. The round 1 fixes (F1, F2, F3, F6, F7) landed in the plan. The new `isStale` order in Step 1 is correct for every case, including a staleMs above 2 hours. Each unit test gives the result the plan states after Step 1, and fails on today's code only where the plan says so.

### Blocking issues

None.

### Non-blocking concerns

- [Tests] Optional extra case: a live PID with no start value, 1 hour old, staleMs 4 hours → false. It pins the `!old` branch of `(!old || info.start)` when staleMs is big. Today's cases (selftest line 257: 60 s, staleMs 30 s) already prove `!old` with a small staleMs, so this is a nice-to-have only. Evidence: check-slot.selftest.mjs:252-265 (PR #211).
- [Scope] The plan has no `- **Parent**:` line, and neither `.plans/20261211-202116-test-line-parent.md` nor `docs/roadmap.md:42` names it. That is correct for a follow-up that is not a child plan (Context says so). Optional: add one line about it as a follow-up in the parent plan, so the sprint view finds it from the parent too.

### Step 1 check, case by case

PR #211 code: check-slot.mjs:221-227 (`if (ageMs > MAX_AGE_MS) return true;` first, then `!info`, then the live-owner line, then `ageMs <= staleMs`, then groups). `sameProcess()` at :265-269 returns true when the file has no start value or ps gives null. `readLock()` at :306 puts `start` in info only when it is a non-empty string. `lockIsStale()` at :327-331 is the only code consumer (used by `reclaimLocked()` :460 and `coresInUse()` :502, :506).

New order: (a) `!info → ageMs > staleMs || ageMs > MAX`; (b) `old = ageMs > MAX`, `fresh = !old && ageMs <= staleMs`; (c) `alive && (fresh || ((!old || info.start) && sameProcess(info))) → false`; (d) `old → true`; (e) `fresh → false`; (f) groups.

- Age at most 2 hours (old false): `fresh` equals `ageMs <= staleMs`, `(!old || …)` is true, so (c) equals today's line 224, (d) is skipped and (e)/(f) equal today's lines 225-226. Same result as today for every input, also with staleMs above 2 hours. All existing cases at selftest lines 254-265 keep their results.
- Bad text: (a) gives today's result (today: age above 2 hours → true at line 222; else `ageMs > staleMs`). With staleMs 4 hours and age 3 hours: true (the cap holds).
- Age above 2 hours: `fresh` is false at any staleMs, so the grace never reaches past 2 hours. (c) keeps the ticket only with a live PID, a start value and `sameProcess` true. All other inputs reach (d) → true, the same as today. Only the planned case changes (live, start value, same process → false).
- `sameProcess` is not called for an old file with no start value (short-circuit), so no extra ps call.
- Accepted residual (round 1 F3/F4): a file with a start value whose ps gives null counts as the same process after 2 hours. This is the documented, unchanged fallback of `sameProcess()`.

### Unit tests, run in my head

`o()` (selftest :252) gives staleMs 30000 and no sameProcess, so the default `() => true` applies.

1. withStart, 3 h, alive, sameProcess true → (c) false. Today: true at line 222. Fails today, as claimed.
2. Same, sameProcess false → (d) true. Today true (no fail claim made).
3. withStart, 3 h, dead, group 11 alive → (d) true. Today true.
4. `{ pid: 4242 }`, 3 h, alive, group alive → `(!old || undefined)` falsy → (d) true. Same input as today's line 258; only the message changes.
5. Bad text, 3 h, staleMs 4 h → (a) true. Today true.
6. No start, 3 h, alive, staleMs 4 h → fresh false, no start → (d) true. With the round 1 version (`ageMs <= staleMs` alone in (c)) it would return false, so the claim "fails on that version" holds. Case 7 also fails on that version.
7. withStart, 3 h, staleMs 4 h, sameProcess false → (d) true.

Reclaim case: `holdTicket()` (selftest :141-147) writes the test PID with `startOf(process.pid)` for number 1, and the given 1970 start for number 2. `old()` (:126) sets the file time. `reclaim()` (check-slot.mjs :483-491) returns the count from `reclaimLocked()` (:452-476). After Step 1: f1 is kept (live PID, real start, `sameProcess` true), f2 is freed (1970 ≠ real start) → 1. Today both are older than 2 hours → 2. Fails today, as claimed. The skip condition copies :268.

### Other checks

- Ticket #212 (`gh issue view 212`): Option A matches the plan. The extra rule "after 2 hours the file must name a start time" is stricter than the ticket text, and the plan states it and gives a reason under Decisions.
- Consumer search (`git grep isStale` on the PR branch): only the template script and selftest, plus the old repo copy `.claude/scripts/check-slot.mjs` (slot version). The plan does not touch it; it gets the fix through `/bootstrap-project --upgrade` (After merge, owner, by hand). `.claude/scripts/check-slot.mjs` and the main template are the same content today (`git diff --no-index --stat` shows 0 changed lines).
- contracts.md:105 on the PR branch is the "Stale ticket (and stale old `slot-<k>.lock`)" line, as the plan says. No other doc or test asserts the old 2-hour text (grep of `test/bootstrap-project-check-slots.test.mjs`, docs, skills).
- How to verify: both commands match `Bash(node --test*)` (.claude/settings.json:41), and no deny rule matches them. They can fail: cases 1, 6 and 7 and the reclaim case fail on wrong code.
- Hard rules: no dashboard file, no dependency, no private data (made-up PIDs and 1970 start text), no process stops, a test comes with the logic change, docs stay current-state only. The `Waits for` line is present.

### Edge cases the plan should address

None new. The paused or hung owner (round 1 F6) and the ps fallback (F3/F4) are already in Decisions.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Plan validated clean — no changes required.
```

(Optional: add the 1-hour, staleMs-4-hours, no-start, live-PID → false case, and a follow-up line in the test-line parent plan.)
