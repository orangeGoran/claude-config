**Validation round:** 1

## Plan validation: 20261214-145213-test-workers-uncommitted-changes.md

**Verdict:** APPROVE WITH CHANGES

Scope of the check: references to existing code (template `check-slot.mjs`, `body()` and the request handler of `server.mjs`, docs sections, test globs, allow rules) were checked against the repo. References to plan-1 files (`check-slot-remote.mjs`, `features/test-workers/*`, `apps/test-worker/*`, `test/check-slot-remote.test.mjs`) were checked against the text of `.plans/20261213-231135-test-workers-coordinator.md` only, because plan 1 is not merged. Step 1 of the plan reads the merged code first, which is the right guard.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / edge case] An empty patch fails on the worker. Step 5 (plan line 134) says "An empty patch is uploaded as any other patch (the worker applies nothing; one rule, no special case)", but step 9 (line 138) runs `git apply --binary --whitespace=nowarn <file>`. `git apply` with an empty input exits with an error ("No valid patches in input"; git 2.35+ needs `--allow-empty`). So an empty patch gives `refused: 'patch failed'`, and the run sets `noSpill`. The result is safe (a local run) but the plan's claim is wrong. An empty patch can happen: a local commit and its revert, HEAD not on origin, the tree equal to the base. Also step 8 (line 137) does not say that `data: ""` is valid. Fix: the worker skips `git apply` when `job.patch.bytes` is 0; the route accepts `data: ""` (SHA-256 of the empty buffer); add a test in the worker, routes and wrapper files.
- [Breaking changes / Tests] Plan-1 test cases change behaviour but the plan does not say so. Plan 1's wrapper test (`.plans/20261213-231135-test-workers-coordinator.md:169`) has "a dirty tree, a HEAD only on a second remote, an origin with a login → no offer (the fake counts 0)". After step 2 of this plan, a dirty tree offers with `patch: true`, and a HEAD only on a second remote offers with a patch when it has an ancestor on origin. Plan line 126 says "Breaking changes: None", and the Tests section (line 153) only adds cases. Fix: name these plan-1 cases under Breaking changes and in Tests (change "dirty tree → no offer" to "dirty tree → offer with `patch: true`"; check the second-remote case against the base rule).
- [Contracts] `confirmPart()` does not map 409. Plan 1 (`coordinator.md:143`) gives `'given' | 'waiting' | 'dropped' | null` (null only for a network error), and its 409 maps to nothing. Plan line 78 says "the wrapper treats 409 as `dropped`", but step 3 (line 132) does not change `confirmPart()`. Fix: step 3 adds "`confirmPart()` gives `dropped` on 409", plus one wrapper test.
- [Edge case / load] A slow build can loop. The reservation of a patch offer lasts 30 s (line 39), but `buildPatch()` allows 20 s for each of 3 git calls and the upload allows 10 s (lines 132), so up to 70 s. After a drop the upload gets 410 → `gone` → "`<try>` + 1 at the next poll" (line 134), with no offer gap. On a large tree each try does a full build again. Also `git read-tree HEAD` into a fresh index has no stat data, so `git add -A` hashes every tracked file again on each build. Fix: copy the real index (`git rev-parse --git-path index`) into the temp folder in place of `git read-tree HEAD`, so the stat cache stays (the result is the same after `git add -A`); cap the whole build (for example 20 s total); after a `gone` that follows a build longer than the reservation, set `noSpill` or wait the offer gap.
- [Edge case] The build must not block the poll loop. `main()` of the template is one `for (;;)` loop that starts parts and checks the line (`check-slot.mjs:1154-1207`). Step 5 (line 134) says "call `buildPatch()`" but does not say whether the loop awaits it. When the loop awaits it, other parts of the same run whose tickets became `run` do not start for the time of the build, and the cores stay held with no child. Fix: say that the build and the upload run as a background promise of the part (state `patching`), and the loop keeps polling; add a test with 2 parts where part 1 starts locally while part 2 is `patching`.
- [Edge case] One offer at a time. Plan 1 sends an offer only when "no part of this run is `offering` or `confirming`" (`coordinator.md:146`). Step 5 lists where `patching` acts like `offering`, but not in this condition. Fix: add `patching` to the "no new offer" condition.
- [Contracts] Wrong message text. For `error` (line 134) the wrapper says `changes not sent (upload failed); runs here`, then offers again after the gap. The words "runs here" are not true when a later try is sent to a worker. Fix: a text such as `changes not sent (upload failed); in line again`, or set `noSpill` for `error` so the text is true.
- [Contracts] Signature mismatch. Line 86 gives `buildPatch(root, base, { tmp })`, but step 3 (line 132) gives `buildPatch(root, base, { tmp, max })` and step 5 calls `buildPatch(root, spill.sha, { max })`. Fix: make line 86 show `{ tmp, max }`.
- [Edge case] `gone` on 409 keeps the reservation. `uploadPatch()` maps 409 (the id already has another patch) to `gone` (line 86). Step 5 does not cancel on `gone`, so a 409 reservation keeps the worker's cores for up to 30 s. Fix: call `cancelJob()` on `gone` too (cancel never throws and is harmless on a dropped id).
- [Safe mix] One case is missing: a new worker with an old coordinator. The owner can pull on the Mac mini before the dashboard restart. Plan 1's `/worker/next` gives 400 for a bad `name`, `budget` or `os` (`coordinator.md:149`). When the merged code also refuses unknown query keys, a new worker that sends `caps=patch` gets 400 on each poll. Fix: add this case to the safe-mix list (line 32), and let step 1 confirm that an unknown query key is ignored.
- [Parent plan] Parent item 2 (`.plans/20261213-231135-test-workers-parent.md:29`) still says "not written yet" and describes only "A pipeline's scoped run (`check-slot.mjs one`)". This plan covers every suite and gives a reason (Decisions, line 51; the owner decision "Spillover for every run", parent line 13). Fix: the plan author updates the parent item with the file path and the wider scope. That is plan-file work, not a run step.
- [Tests] Two routes have rows with no test. `/worker/patch` has no case for a bad `name` or `id` → 400 (step 7). `POST /api/workers/patch` has no route-level case for 410 (a dropped reservation) or 503 (a full store); only the book test covers them. Fix: add those cases to `worker-port.test.mjs` and `routes-test-workers.test.mjs`.

### Edge cases the plan should address

- An empty patch (a commit and its revert, HEAD not on origin): the route accepts `data: ""`, and the worker skips `git apply`.
- A build that takes longer than the 30 s reservation: no rebuild loop without a gap.
- A ticket that turns `run` while its part is `patching`: the cores are held with no child until the build ends. Say how long that can last, and that `withdraw()` false then starts the part locally.
- A dashboard restart between the reservation and the upload: the upload gets 404 for the unknown id → `none` → `noSpill` for the rest of the run. Say that this is wanted, or map an unknown id to its own kind.
- A new worker with an old coordinator (the `caps` query key).
- A stale remote-tracking ref (a branch deleted on GitHub, not pruned on the laptop) chosen as the base: the worker refuses with `commit not on origin` and the run stops offering. This is safe; name it in Context.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (existing code: `main()`, `splitArgs()`, `envWhole()` of the template `check-slot.mjs`; `body()` at `server.mjs:486` with no size limit; unknown route → 404 at `server.mjs:696`; the `changes` flag at `server.mjs:688`; "Test line" in `contracts.md:86`; the Test workers line in `docs/roadmap.md:44`. Plan-1 names match plan 1's text.)
- [x] Reference implementation mirrored, deviations justified (JSON+base64 upload because of `body()`; 30 s reservation)
- [ ] Breaking changes for changed symbols listed (consumer search done): the plan-1 "dirty tree → no offer" test and the `confirmPart()` 409 mapping are missing
- [x] Wiring & registration matches the code (new rows in existing plan-1 route modules; `render.mjs` copies the template folder; the npm test glob in `package.json:9` covers `apps/*/test/*.test.mjs` and `apps/dashboard/features/*/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently (Waits for on plan 1's merge; the Mac-only mark and the worker service stay open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (another worker name → 410 covered; small gaps listed above)
- [x] Restart after dashboard changes respected (Hard rules, step 14, Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up values; no patch content in logs)
- [x] Global rules affect every project respected (no `remote.json` → no new code runs)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`, no deny match; the one-file targets exist after plan 1, `test/bootstrap-project-check-slots.test.mjs` exists; the step-1 `grep` matches `Bash(grep *)`)

```
Update the plan at .plans/20261214-145213-test-workers-uncommitted-changes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Fix the empty-patch path. In step 9 the worker skips `git apply` when `job.patch.bytes` is 0 (git apply exits with an error on an empty input). In step 8 the route accepts `data: ""`. Add an empty-patch case to the worker, routes and wrapper tests. (evidence: plan lines 134 and 138)
2. Under Breaking changes and Tests, name the plan-1 wrapper cases whose result changes: "a dirty tree → no offer" now offers with `patch: true`, and "a HEAD only on a second remote → no offer" follows the base rule. (evidence: .plans/20261213-231135-test-workers-coordinator.md:169; plan line 126)
3. In step 3, make `confirmPart()` give `dropped` on 409, and add one wrapper test for it. (evidence: coordinator.md:143; plan line 78)
4. Stop the rebuild loop of a slow build. Copy the real index (`git rev-parse --git-path index`) into the temp folder in place of `git read-tree HEAD`, so the stat cache stays. Cap the whole build (for example 20 s). After a `gone` that follows a build longer than the reservation, wait the offer gap or set `noSpill`. (evidence: plan lines 39, 132, 134)
5. In step 5, say that the build and the upload run as a background promise of the part (state `patching`) while the poll loop keeps going. Add a 2-part test where part 1 starts locally while part 2 is `patching`. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1154-1207)
6. In step 5, add `patching` to the plan-1 condition "no part of this run is offering or confirming" for a new offer. (evidence: coordinator.md:146)
7. Change the `error` message `changes not sent (upload failed); runs here` (the run offers again), or set `noSpill` for `error`. (evidence: plan lines 83 and 134)
8. Make the `buildPatch` signature in Contracts `{ tmp, max }`, as in step 3. (evidence: plan lines 86 and 132)
9. Call `cancelJob()` on `gone` too, so a 409 reservation does not hold the worker's cores for 30 s. (evidence: plan lines 86 and 134)
10. Add "new worker, old coordinator" to the safe-mix list, and let step 1 confirm that `/worker/next` ignores an unknown query key. (evidence: plan line 32; coordinator.md:149)
11. Add tests: `/worker/patch` with a bad name or id → 400; `POST /api/workers/patch` for a dropped reservation → 410 and for a full store → 503. (evidence: plan lines 136, 137, 150, 151)
12. Update parent item 2 with this plan's path and its scope (every suite). (evidence: .plans/20261213-231135-test-workers-parent.md:29)

ADD THESE EDGE CASES:
- An empty patch (a commit and its revert): the route accepts it and the worker skips git apply.
- A build longer than the 30 s reservation: no rebuild without a gap.
- A ticket that turns `run` while its part is `patching`: the cores are held with no child until the build ends.
- A dashboard restart between the reservation and the upload: 404 → `none` → `noSpill` (say that this is wanted).
- A new worker with an old coordinator (the `caps` query key).
- A stale remote-tracking ref as the base: the worker refuses with `commit not on origin`, and the run stops offering.

Do not change anything the validation did not flag.
```
