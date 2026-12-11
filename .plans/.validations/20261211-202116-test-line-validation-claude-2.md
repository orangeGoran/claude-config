**Validation round:** 2

## Plan validation: 20261211-202116-test-line.md

**Verdict:** NEEDS REWORK

Round 1 fixed most of the design. Two blocking gaps are still open. (1) The exit-75 recovery does not work: the retry in the background has the same 540 s limit, so it can end with exit 75 again. (2) The plan does not say how `enqueue` and the give-back get the line lock. The lock of today gives up at once when it is busy, so a busy lock can become a "pool error", and that run then goes outside the line.

### Blocking issues

- [Edge case / design] The exit-75 retry in the background has the same 540 s limit. Evidence: plan line 33 ("`one` and a filtered `full` or `e2e` call stop waiting after 540 s with exit 75 … An unfiltered `full` or `e2e` call waits with no limit"), Step 3 line 113 ("with a wait limit (`one`, filtered calls) it gives back its tickets and returns exit 75 after `CHECK_SLOT_WAIT_MS`"), Step 7 line 117 ("when it ends with exit 75 …, run the same command again in the background"). Why it breaks: the script cannot tell a foreground call from a background call. The limit depends only on the suite and the filter, so the retry in the background gets exit 75 again after 540 s. Each try also gives back its ticket and joins the line again at the end. Example: a `one` call waits behind two full suites of 12 parts (about 10+ min). It never runs, and the skill has no rule for a second exit 75. Fix: give the caller a way to wait with no limit that the existing rule `Bash(node .claude/scripts/check-slot.mjs *)` still matches. For example, a first argument `--no-wait-limit` after the suite (`check-slot.mjs one --no-wait-limit <files>`), parsed by `parseArgs` and not counted as a file. Step 7 then says: on exit 75, run `… one --no-wait-limit <same files>` in the background. Add a self-test: with the option, a held budget past `CHECK_SLOT_WAIT_MS` gives no exit 75. Name the option in Contracts and in `contracts.md`. An env prefix (`CHECK_SLOT_WAIT_MS=0 node …`) does not work: no allow rule matches a command that starts with an env assignment (`.claude/settings.json:38`, `render.mjs:534`).
- [Edge case / design] The plan does not say how `enqueue`, `startHead` and the give-back get the line lock or how they act on a busy lock. Evidence: `check-slot.mjs:289-295`: `reclaim()` on `EEXIST` calls `breakReclaimLock` and `return 0` (it gives up at once). Plan Step 3 line 113 says only "`enqueue(dir, parts)` takes the line lock … on an error it deletes the tickets it wrote and throws". `main()` turns a throw into `poolError` (`check-slot.mjs:412-413`, `:528`), and a pool error runs the suite outside the line (plan line 18). Why it breaks: with several wrappers that poll each second, the lock is often held, by new wrappers and also by the old, not upgraded wrappers that run `reclaim()` on the same `reclaim.lock`. A copy of `reclaim()` makes `enqueue` give up or throw, so the run starts at once with `no line (pool: …)` and goes past the budget. That is the failure the plan is meant to stop. A lock that is broken after 10 s (a holder that stalled, for example when the Mac slept) can also let two wrappers read the same `line.seq`. The second hard link then gets `EEXIST` (`check-slot.mjs:365`), which becomes a pool error again. Fix: in Step 3, add one helper `withLineLock(dir, fn, { waitMs })` that retries `mkdir reclaim.lock` (for example every 50 ms, up to 30 s, with `breakReclaimLock` as today) and checks `holds()` before each write, as `reclaim()` does (`check-slot.mjs:298-308`). `enqueue` uses it with a wait; on `EEXIST` for a ticket name it reads `line.seq` again and retries; a pool error happens only after the wait ends. The give-back in `finally` uses the same wait. When the wait ends, it leaves the ticket to the stale rule (30 s after the owner is gone) and the report says so. Add self-tests: (a) a `reclaim.lock` held for 2 s while a wrapper starts → the wrapper waits and then joins the line (no `no line (pool:` line); (b) a `line.seq` that names a number whose ticket file exists → `enqueue` takes the next free number.

### Non-blocking concerns

- [Affected files] Rendered files with "check slot" that the plan does not list. Step 9 changes "every hit" of `grep -rn "check slot" skills/bootstrap-project/templates`, and the render test in Tests (line 158) says that no rendered file has "check slot". But Affected files (lines 73-88) does not list: `templates/core/dot-claude/skills/skill-5-ship/SKILL.md:137`, `templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md:21`, and the comment in `templates/core/dot-claude/scripts/auto-pipeline.sh:481` ("the check slot of the full test rows"). Line 80 lists only "Step 3 item 3" for `skill-2-implement`, but `skill-2-implement/SKILL.md:72` (Step 4 item 4) has the sentence too. The test fixes that count at 2 (`test/bootstrap-project-check-slots.test.mjs:86-87`). Add these files to Affected files and Step 9.
- [Discrepancy] `render.mjs` has three comments about the check slot, not two: lines 533, 680 and 752. Line 533 also says "the "Test (full)" and "Test (end to end)" rows" (now there are three rows). Step 6 must name all three.
- [Design] The reclaim clean-up regex does not match the new temp names. `check-slot.mjs:314` has `/^\.tmp-(\d+)-\d+$/`, and `.tmp-<pid>-t<number>` does not match it. Step 3 says only "its `.tmp-<pid>-*` clean-up covers the ticket temp files". Say that the regex changes to `/^\.tmp-(\d+)-/`, and name the temp file of the `startHead` rewrite (for example `.tmp-<pid>-r<number>`). Add a reclaim self-test case with a `-t` temp file of a dead PID.
- [Design] The reclaim must keep its clean-up of old `slot-*.lock` files. Step 3 says "The reclaim rules count `ticket-*.lock` files". Say "`slot-*.lock` and `ticket-*.lock`": a stale old slot file still counts `ceil(budget ÷ 2)` cores until something deletes it.
- [Edge case] A ticket file can go away while its owner waits (someone cleans `~/.cache`, or another wrapper reclaims it in error). `waitTurn` only looks for the `run` state (Step 3), so an unfiltered `full` waits for ever. Say what happens: a missing ticket → join the line again (or a pool error with a line), plus a test.
- [Edge case] The 540 s wait plus the test run can go past the 600 s Bash limit of Step 7. A one-file run that starts after a 530 s wait has 70 s left. If the Bash tool then stops it, part of the tests ran, and the statement "never runs the same tests twice" (line 33) is wrong for that case. Make the limit smaller (for example 300 s), or say that this case is a timeout and not exit 75.
- [Edge case] Exit 75 can come from the test runner itself (EX_TEMPFAIL). Step 7 tells the caller to retry on the exit code alone. Tell the caller to retry only when the stderr line `waited … in line, no test ran` is present.
- [Edge case] Filtered `full`/`e2e` calls with shards. Today `n = a.extra.length ? 1 : s.shards` (`check-slot.mjs:522`). Step 4 says "build the parts (shards, or `one` arguments cut into parts of 20)" but does not say that a filtered call stays one part with `<shard>` = 1, `<shards>` = 1, and whether a filtered call with more than 20 arguments is cut. State it, and keep the case "one child with shards" of the self-test (`check-slot.selftest.mjs:573`).
- [Edge case] When a `one` call is cut into parts of 20, options and their values can land in different parts (for example `--test-name-pattern foo` at argument 20/21), and an option goes to only one part. Cut only the arguments that name a path, and give every part the other arguments.
- [Consumers] Each part of a cut `one` call prints its own counts. The Scoped gate check "when fewer files ran than were given, run one call per file" (`unit-suite.md:21`) then misfires and runs every file again. Step 9 must say to add the counts of each part (as `skill-3-test/SKILL.md:173` says for shards).
- [Tests] The tests for "A failed enqueue (a pool folder that becomes read-only after the first ticket)" (line 148) and "The give-back under the lock … at the moment its owner ends" (line 149) need a hook to happen at the right moment. Name the hook, as `reclaim()` has `beforeSlot` (`check-slot.mjs:285-287`), for example `enqueue(dir, parts, { afterTicket })`. Without it, the two tests are flaky or test nothing.
- [Tests] The existing case "shards: output in shard order with each share" (`check-slot.selftest.mjs:612`) checks `floor(workers ÷ n)`. Step 5 does not list it among the cases that change; add it.
- [Contracts] `<suite>: <n> parts, <w> workers each` is printed before the parts start. With `min(need, budget)` after a budget drop, or with the last part of a cut `one` call (1 file → 1 core), the workers can differ per part. Print the need (`need <w> each`), or print one line per part when it starts.

### Nits

- Goal line 14, "7 tickets ahead": say whether "ahead" counts only the waiting tickets (7 = parts 6-12) or the running ones too.
- Context line 32: say that relative paths are resolved from the repo root (the child runs with `cwd: root`, `check-slot.mjs:549`). Today the raw testScoped row runs in the caller's folder.
- Old wrappers use `reclaim.lock` with the same name, so they compete for the line lock. That is fine, but Context line 31 can say it.

### Edge cases the plan should address

- A second exit 75 after the retry in the background — today it loops or fails (blocking 1).
- Lock contention and a lock that was broken during `enqueue` and the give-back — a pool error runs outside the budget (blocking 2).
- A ticket file that is gone while its owner waits — an unfiltered run waits for ever.
- The runner's own exit 75 — confused with "no test ran".
- Options among more than 20 `one` arguments — cut into the wrong parts.
- A wait near 540 s plus a test run past the 600 s Bash limit.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; `render.mjs` has 3 check-slot comments, not 2; Affected files misses 3 files and one `skill-2-implement` item)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `fairShare|slotCount|tryAcquire` only in the template, its self-test and the `.claude/scripts/` copies)
- [x] Wiring & registration matches the code (`CHECK_SLOT_RULE` `render.mjs:534`, in `allow` `:715` and `runExtra` `:753`, matches `one`)
- [x] Scope stays inside the goal; no open decision is taken silently (taking turns stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — n/a (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` `.claude/settings.json:41`, `Bash(node .claude/scripts/changelog-validate.mjs*)` `:49`; `--base` is read at `changelog-validate.mjs:206`; no deny rule matches)

```
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the exit-75 retry work. The script cannot tell foreground from background, so the background retry hits the same 540 s limit and can end with exit 75 again. Add an option that the existing allow rule matches, for example `check-slot.mjs one --no-wait-limit <files>` (parsed by parseArgs, not counted as a file). Step 7 says: on exit 75, run the same files with that option in the background. Add it to Contracts and contracts.md, and add a self-test: with the option, a held budget past CHECK_SLOT_WAIT_MS gives no exit 75. Do not use an env prefix, because no allow rule matches it. (evidence: plan lines 33, 113, 117; .claude/settings.json:38; render.mjs:534)
2. Define how the line lock is taken. Add a helper withLineLock(dir, fn, { waitMs }) that retries mkdir reclaim.lock (for example every 50 ms, up to 30 s), breaks old locks with breakReclaimLock and checks holds() before each write. enqueue, startHead and the give-back use it. On EEXIST for a ticket name, enqueue reads line.seq again and retries. A pool error happens only after the wait ends. When the give-back wait ends, the ticket is left to the stale rule. Add tests: a reclaim.lock held for 2 s → the wrapper still joins the line; a line.seq whose next ticket file exists → the next free number. (evidence: check-slot.mjs:289-295, :298-308, :365, :412-413, :528)

SHOULD FIX:
1. Add to Affected files and Step 9: templates/core/dot-claude/skills/skill-5-ship/SKILL.md (line 137), templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md (line 21), templates/core/dot-claude/scripts/auto-pipeline.sh (comment, line 481), and skill-2-implement Step 4 item 4 (line 72). (evidence: test/bootstrap-project-check-slots.test.mjs:86-87)
2. Step 6: render.mjs has three check-slot comments (lines 533, 680, 752), not two; line 533 also names only two rows.
3. Step 3: change the reclaim temp regex (check-slot.mjs:314 `/^\.tmp-(\d+)-\d+$/` does not match `.tmp-<pid>-t<n>`), name the temp file of the startHead rewrite, and test it.
4. Step 3: the reclaim handles both slot-*.lock and ticket-*.lock.
5. Say what happens when a waiting ticket file is gone (join again, or a pool error with a line), and test it.
6. Make sure that the wait limit plus the test run fits in the 600 s Bash limit (a smaller limit, or say that a later stop is a timeout).
7. Step 7: retry only when the stderr line `waited … in line, no test ran` is present, not on exit 75 alone.
8. Step 4: a filtered full/e2e call is one part (<shard>=1, <shards>=1); say whether more than 20 filter arguments are cut. (evidence: check-slot.mjs:522)
9. When a `one` call is cut into parts, cut only the path arguments and give the other arguments (options) to every part.
10. Step 9: the Scoped gate adds the counts of each part of a cut `one` call before the "fewer files ran" check. (evidence: unit-suite.md:21)
11. Name the test hooks for the failed-enqueue and give-back race tests (as reclaim has beforeSlot, check-slot.mjs:285-287).
12. Step 5: also change the case "shards: output in shard order with each share" (check-slot.selftest.mjs:612).
13. The parts stderr line: print the need, or one line per part when it starts, because the workers can differ per part.

ADD THESE EDGE CASES:
- A second exit 75 after the retry in the background
- Lock contention, and a lock that was broken during enqueue and the give-back
- A ticket file that is gone while its owner waits
- The runner's own exit 75
- Options among more than 20 `one` arguments
- A wait near 540 s plus a test run past the 600 s Bash limit

Do not change anything the validation did not flag.
```
