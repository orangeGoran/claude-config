# Plan: check-slot.mjs — a live owner keeps its ticket after a long sleep

- **Base**: main
- **Tickets**: orangeGoran/claude-config#212
- **Sprint**: test-line
- **Waits for**: claude-config plan 20261211-202116-test-line merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The test line wrapper `check-slot.mjs` (bootstrap-project template) must not free the ticket of a run whose owner still runs. Today the 2-hour age rule is the first check of `isStale()`, so a ticket whose file time is older than 2 hours is stale even when its owner is alive and is the same process. Example: Ana's laptop sleeps for 3 hours while a full suite part holds 2 cores. After the wake, another wrapper checks the line before the heartbeat (every 5 s) touches the file: it sees a 3-hour-old file, deletes the ticket, and starts its own part on the same cores. After this plan, the owner check comes first: a live owner with the same start time keeps its ticket at any age. The 2-hour rule stays for a ticket whose owner is gone or cannot be proven.

This is a follow-up of the test line (`.plans/20261211-202116-test-line-parent.md`, plan 1, PR #211, verify finding F4). It does not change plan 2 (guards, #194) or plan 3 (Shipyard, #195), and it does not block them.

## Context

- Parent plan sections: none. The fix is outside the three child plans of `.plans/20261211-202116-test-line-parent.md`; the ticket came from the verify review of PR #211. The plan only shares the sprint `test-line`.
- The code is the version of PR #211 (branch `auto/20261211-202116-test-line`, still open). On `main` today, `isStale()` has the same first line (`if (ageMs > MAX_AGE_MS) return true;`), but PR #211 rewrites the whole file (slot pool → ticket line). Hence the `Waits for` line: the run starts from `main` after PR #211 merged, and edits the ticket version.
- `.claude/scripts/check-slot.mjs` (the copy this repo runs) is byte-identical to the template on `main` today (`cmp` gives no output). A run cannot write `.claude/`; PR #211 also changed only the template. The repo copy gets the fix through `/bootstrap-project --upgrade` (owner, by hand, after merge).
- Old data: none to fix. Ticket files live in `~/.cache/claude-check-slots/` and last one run; the new rule reads the same file shape (`{ pid, start, ... }`).
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Option A of #212: the owner check decides first.** A live owner with the same start time keeps its ticket at any file age; the 2-hour rule applies only when the owner is gone or not proven. Reason: it fixes the cause (the order of the checks) in one pure function, with no new timing. Option B (the heartbeat puts the ticket back after a sleep) leaves a window where a second wrapper already started on the same cores, and a put-back ticket would lose its place in the FIFO line.
- **After 2 hours, the file must name a start time.** A file older than 2 hours with no `start` value (an old pid-only slot file, or a ticket written when `ps` gave nothing) stays stale, as today. Reason: with no start time, a live PID can be a reused PID; without this rule such a file could hold cores forever. `ps` that gives nothing for a file with a `start` value still counts as the same process: this is the existing fallback of `sameProcess()`, unchanged, not a verified start-time match. In this plan, "the owner is not proven" means: the file names no start time, or `sameProcess()` says another start time.
- **The cost of Option A, accepted.** A wrapper that is paused (Ctrl+Z) or hangs, with its PID still alive and the same start time, now keeps its ticket and its cores until it ends; today the 2-hour rule frees them. Reason: a paused wrapper still owns its test processes, and freeing its cores would let a second run start on top of them when it resumes, which is the defect of #212. The owner frees such a run by stopping it (its PID).

## Hard rules

- Restart after dashboard changes: not touched; no file of apps/dashboard changes.
- No npm dependencies: kept; the change is a reorder inside one Node built-in-only script.
- Public repo: no private data: kept; tests use made-up PIDs and the existing fixtures (acme-web, Ana Example).
- Global rules affect every project: the template is rendered into every bootstrapped project on its next upgrade; the change is generic and keeps the text short. No root CLAUDE.md or global skill text changes.
- Never stop processes by name: not touched; the tests start no process.
- Tests for logic changes: the selftest `check-slot.selftest.mjs` (template, run by `test/bootstrap-project-check-slots.test.mjs` through npm test) gets the new cases.
- Docs: current state only: the header comment of `check-slot.mjs` and the stale-ticket line of `references/contracts.md` describe the new rule in ASD-STE100, one line per paragraph.

## Contracts

The stale-ticket rule in `skills/bootstrap-project/references/contracts.md` (section of `check-slot.mjs`, line "Stale ticket (and stale old `slot-<k>.lock`)") changes. Consumers: `check-slot.mjs` itself (`reclaimLocked()`, `coresInUse()` through `lockIsStale()`) and plan 3 of the test line (Shipyard reads the ticket files for its view; it reads, it does not delete, so the rule change does not break it).

## Reference implementation

- Closest existing pattern: `isStale()` itself in the PR #211 version of `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`, and its unit test `isStale: the stale rule` in `check-slot.selftest.mjs`; the reclaim test `sameProcess and reclaim: a live PID with another start time is no owner` for the file-level case.
- Files read end to end: `isStale()`, `sameProcess()`, `startOf()`, `readLock()` info parse, `enqueue()` (writes `start` from `ownStart()`), `startHead()`, the heartbeat in `main()`, and the selftest helpers `old()`, `holdTicket()`, `hold()`, `repo()`.
- Mirror: the existing `isStale` cases → new cases in the same test; the reused-PID reclaim test → a new reclaim test with a 3-hour-old ticket of the test process.
- Deviations: None.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: isStale order, its doc comment and the header stale rule
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs` — modified: new isStale cases and one reclaim case
- `skills/bootstrap-project/references/contracts.md` — modified: the stale-ticket line
- `changelog.d/20261212-check-slot-live-owner.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `isStale` keeps its name, its export and its signature.

## Breaking changes

`isStale({ info, ageMs, groups }, { alive, groupAlive, staleMs, sameProcess })`: same signature; only the result for a file older than 2 hours with a live, proven owner changes (false in place of true). Consumers (searched with `grep -rn "isStale" skills test apps .claude`): `lockIsStale()` in `check-slot.mjs` and the selftest. Sibling, left unchanged by this plan: the repo copy `.claude/scripts/check-slot.mjs` (old slot-pool version with its own isStale, used by slotIsStale and countRunning). A run cannot write `.claude/`; it gets the fix through the After merge step.

## Steps

1. In `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`, rewrite the body of `isStale()` in this order: (a) `if (!info) return ageMs > staleMs || ageMs > MAX_AGE_MS;` (b) `const old = ageMs > MAX_AGE_MS;` and `const fresh = !old && ageMs <= staleMs;` (the grace of a fresh file never reaches past 2 hours, also when the test hook CHECK_SLOT_STALE_MS is bigger) (c) a live owner: `if (alive(info.pid) && (fresh || ((!old || info.start) && sameProcess(info)))) return false;` (d) `if (old) return true;` (e) `if (fresh) return false;` (f) `return !groups.some((g) => groupAlive(g));`. Keep `MAX_AGE_MS`.
2. In the same file, update the doc comment of `isStale()`: a live owner with the same start time keeps its ticket at any age (a sleep can stop the heartbeat for hours); a file older than 2 hours keeps it only when it names a start time; a ps that gives nothing counts as the same process (the fallback of `sameProcess()`).
3. In the same file, update the header lines "A ticket (or an old slot file) is stale when …": stale when its owner is gone or not proven and its file is older than 2 hours; or when its owner is gone, its file is older than 30 s and no group is alive; or a bad text older than 30 s. Add: "A live owner with the same start time keeps its ticket at any file age (for example after a sleep). After 2 hours the owner is not proven when the file names no start time." The grace of a file younger than 30 s never reaches past 2 hours.
4. In `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs`, test `isStale: the stale rule`: replace the case `'older than 2 hours'` with the cases of the Unit tests section below.
5. In the same selftest, add the reclaim case of the Unit tests section below, next to `sameProcess and reclaim: a live PID with another start time is no owner`, with the same `skip` condition.
6. In `skills/bootstrap-project/references/contracts.md`, rewrite the line "Stale ticket (and stale old `slot-<k>.lock`)" to the rule of step 3, and keep its sentences about `EPERM`, the reused PID and the waiting ticket.
7. Run `/changelog-entry`: write `changelog.d/20261212-check-slot-live-owner.yaml` (kind fixed, audience internal, scope bootstrap-project): a test run whose laptop slept for more than 2 hours keeps its place in the test line.

## Tests

### Unit tests

In `isStale: the stale rule` (`o(aliveOwner, groupsAlive)` and `info = { pid: 4242 }` exist there; add `withStart = { pid: 4242, start: 'Fri Dec 11 09:00:00 2026' }`):

- A live, proven owner keeps a 3-hour-old ticket: `isStale({ info: withStart, ageMs: 3 * 3600 * 1000, groups: [] }, { ...o(true, []), sameProcess: () => true })` → false. Fails on today's code (the age rule returns true first).
- A reused PID loses a 3-hour-old ticket: same input with `sameProcess: () => false` → true.
- A dead owner loses a 3-hour-old ticket even with a live group: `isStale({ info: withStart, ageMs: 3 * 3600 * 1000, groups: [11] }, o(false, [11]))` → true (the 2-hour rule for an owner that is gone stays).
- A 3-hour-old file with no start value is stale, with a live PID: `isStale({ info, ageMs: 3 * 3600 * 1000, groups: [11] }, o(true, [11]))` → true (the old case, kept with a new message: no start time, the owner is not proven).
- A bad text older than 2 hours is stale: `isStale({ info: null, ageMs: 3 * 3600 * 1000, groups: [] }, { ...o(false, []), staleMs: 4 * 3600 * 1000 })` → true (the 2-hour cap holds also when staleMs is bigger).
- A live PID with no start value, 3 hours old, staleMs 4 hours: `isStale({ info, ageMs: 3 * 3600 * 1000, groups: [] }, { ...o(true, []), staleMs: 4 * 3600 * 1000 })` → true (the fresh-file grace does not skip the start rule). Fails on a version of step 1 that uses `ageMs <= staleMs` alone in the live-owner check.
- A reused PID, 3 hours old, staleMs 4 hours: `isStale({ info: withStart, ageMs: 3 * 3600 * 1000, groups: [] }, { ...o(true, []), staleMs: 4 * 3600 * 1000, sameProcess: () => false })` → true.
- The ps fallback: a file with a start value whose `ps` gives nothing counts as the same process. This is `sameProcess()` (it returns true when `startOf()` gives null), unchanged; the isStale side is case 1 (`sameProcess: () => true`). No test drives `startOf()` to null (the existing `sameProcess and reclaim` test covers only a missing, a matching and another start time); this plan does not change `sameProcess()`, so it adds no test for that branch.
- The 2-hour edge: a live PID with no start value, exactly 2 hours old: `isStale({ info, ageMs: 2 * 3600 * 1000, groups: [] }, o(true, []))` → false (the `>` boundary of MAX_AGE_MS stays).
- A live PID with no start value, 1 hour old, staleMs 4 hours: `isStale({ info, ageMs: 3600 * 1000, groups: [] }, { ...o(true, []), staleMs: 4 * 3600 * 1000 })` → false (the fresh grace still holds below 2 hours).

New reclaim case, `reclaim: a live owner keeps a ticket older than 2 hours (a sleep)` (skip when `startOf(process.pid)` is null): `holdTicket(r, { number: 1 })` (the test process, with its real start time) and `holdTicket(r, { number: 2, start: 'Thu Jan  1 00:00:00 1970' })`; `old(f1, 3 * 3600 * 1000)` and `old(f2, 3 * 3600 * 1000)`; `reclaim(r.pool, 30000)` → 1; f1 exists, f2 is gone. Fails on today's code (both are freed, the count is 2).

### End-to-end tests

None — no HTTP endpoint. `test/bootstrap-project-check-slots.test.mjs` runs the template selftest through npm test.

### Harness constraints

The tests cannot make the machine sleep. A file time set 3 hours back with `utimesSync` (the `old()` helper) stands for the sleep, as the existing stale tests do.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs
node --test test/bootstrap-project-check-slots.test.mjs
```

The order of the checks is proven by the selftest: the case "a live, proven owner keeps a 3-hour-old ticket" and the reclaim case fail when the 2-hour check comes before the live-owner check, and the two staleMs-4-hours cases fail when the fresh-file grace skips the start rule.

## After merge

- (owner, by hand) Run `/bootstrap-project --upgrade` in this repo, so `.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot.selftest.mjs` get the fix.
