**Validation round:** 1

## Plan validation: 20261207-093229-conductor-test-cleanup-per-test.md

**Verdict:** APPROVE WITH CHANGES

Base checked: `apps/dashboard/test/conductor.test.mjs` on branch `auto/20261206-151431-server-tests-on-ticks` (worktree `../worktrees/claude-config/20261206-151431-server-tests-on-ticks`, 3252 lines), `apps/dashboard/server.mjs` and `apps/dashboard/chat-relay.mjs` on main.

### Blocking issues

- [Commands / headless allow rule] Steps 2 and 8 run `ps -ax -o pid,ppid,command`. No allow rule matches it: `.claude/settings.json:4-49` has no `Bash(ps*)`, `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`) has none, and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:321-331`) have none. — A headless run stops as BLOCKED at step 2, before any code change. (A rule in `.claude/settings.local.json` or the owner's user settings cannot be checked here.) — Fix: remove the `ps` count from steps 2 and 8, from the "Decisions" bullet of line 34 and from Harness constraints. The new last test already checks for live relays of the main HOME, and the `ps` count cannot show the change anyway (see the first non-blocking item). If the owner wants a process count, add `Bash(ps -ax -o pid,ppid,command)` to `.claude/settings.json` `permissions.allow` and to the AGENTS.md Commands table in the same plan.
- [Parent plan / scope] The plan says "This is item 5 of the parent plan" (plan line 11, line 15), and step 10 rewrites "Plans item 5" and says "Change no other item". The parent plan has only items 1 to 4 (`.plans/20261206-114057-parallel-runs-parent.md:30-33`), and `docs/roadmap.md:38` says "Four plans". — The run (from `origin/main`) finds no item 5 to change. The parent plan also does not list this child, which AGENTS.md "Plans" requires. — Fix: add item 5 to the parent plan's Plans list now, in the same push as this plan, for example `5. **Conductor test cleanup per test** — .plans/20261207-093229-conductor-test-cleanup-per-test.md (#69, waits for plan 2 merged). …`. Update the roadmap "Parallel runs" line to five plans. Step 10 then rewrites that item.

### Non-blocking concerns

- [Measurement cannot fail] The `ps` count of "chat-relay.mjs and conductor-test-" lines misses every conductor relay. Its command line is `node <repo>/apps/dashboard/chat-relay.mjs /tmp/plans-chat-<uid>/<hash>.sock claude … --allowedTools Bash(node <DASH_REPO>/apps/dashboard/dash.mjs:*)`, with no tmp path in it (`server.mjs:5494`, `5541`, `6244`, `6249-6252`; the cwd does not show in `ps`). The count is also taken after `after()`, which already kills every relay of every HOME (`conductor.test.mjs:872-880`), so "before" and "after" are both about 0. — Drop it (see blocking item 1), or say that it only checks the `after()` safety net.
- [Order: kill, then unregister] `killRelay()` returns 300 ms after it writes the kill line. It does not wait for the relay to end (`conductor.test.mjs:763-767`). The stated reason ("the server sees each chat end for a known project") does not hold: the server keeps `proj` in its closure. Also, a `conductorSoon()` timer (3.5 s, `server.mjs:6872-6878`) that fires before the registry write can start the conductor chat again. After the write, `groupChatProj()` returns null and the delivery stops (`server.mjs:1939`, `6741-6742`). — Suggest: write the registry first, then kill the relays through their sockets (the kill does not need the server or the registry). Optionally also wait with `until()` until their sockets are gone, so the relays of test N do not end while test N+1 runs.
- [Rule text] `apps/dashboard/AGENTS.md` "A server test removes the projects it registers" says "Remove it with `unregister()` in a `finally`, or write back the registry text that the test read first". A top-level `afterEach()` fed by `register()` is a third way. The `/skill-4-verify` rule audit can flag it. — Add one clause to that rule ("or a top-level `afterEach()` that removes what `register()` wrote, as in `test/conductor.test.mjs`"), or name the deviation in Hard rules so the audit accepts it.
- [Count discrepancy] "6 other tests register one more project each" (plan line 17). There are 6 direct `register()` calls (`conductor.test.mjs:1576, 2038, 2391, 2477, 2514, 2548`) in 5 tests: the merge-parent test registers `cd-mp-api` and `cd-mp-plain`. — Write "6 direct `register()` calls in 5 tests".
- [Vague step] Step 11 says "the kind that `changelog.d/README.md` gives for a speed change of the tests". The README lists kinds (`changelog.d/README.md:28`) but does not map a speed change to one. — Name `kind: performance`.
- [Guard reach] The last test checks only the main HOME. Tests with their own HOME (`home-nostart`, `home-retry`, `home-nowatch`, `home-ask`, `home-sprint`, …) also register through `register(…, h)`. A miss there costs nothing in later ticks of the main server, but `cleanupTest()` claims to clean them. — Optional: also assert that the registry of each HOME in `homes` is `[]`.
- [Robustness] `cleanupTest()` loops over "each port folder" of `chats`. The test at `conductor.test.mjs:1195-1218` puts a file at `chats/<p>`. Its `finally` removes the file before `afterEach()` runs, so this is safe now. A `readdirSync` of a file throws ENOTDIR, which fails the hook. — Skip an entry that is not a folder.
- [Not verified by running] That a top-level `afterEach()` of `node:test` runs after every top-level test, also after the ~40 pure-helper tests declared before it. Node here is v24.21.0. The hook is registered while the module body runs, before any test reaches its after-hooks, and the existing root `before()`/`after()` (`conductor.test.mjs:856`, `872`) already rely on this. Revert check 3 of the plan proves it in step 8.

### Edge cases the plan should address

- A test that fails inside `world()` after `register()` (for example the `settle()` of the first tick times out): the entries are recorded, so `afterEach()` removes them. Say so in Tests, as proof that a failed test does not leak.
- A test whose own server is already stopped (`{ h, p }` tests stop it in `finally`): the cleanup uses only files and sockets. This is covered by the design; keep it.
- Two `register()` calls in one test on the same HOME (the merge-parent test): grouped by `h`. Covered.
- Relays with the `slow-exit` marker: the socket stays up to 4 s after the kill, and the 10 s wait of the last test covers it.
- A chat that the server starts again between the kill and the registry write (`conductorSoon()`): see the order concern above.

### Answers to the caller's specific questions

- **Does a test use a project or chat of an earlier test?** None found. All 80 `world()` calls use different group names (`grep -n "cd-[a-z0-9]"`), and so do the plain `register()` calls (`cd-nowatch`, `cd-lroutes-solo`, `cd-intro-docs`, `cd-lintro-docs`, `cd-mp-api`, `cd-mp-plain`). Each of them sits in the test that uses it. The fake claude and fake gh folders are per group or repo (`conductor.test.mjs:553`, `790`, `833`). No test reads `pipeline-projects.json` of the main HOME, except the sprint test, which reads its own HOME (`2756`).
- **Meta `project` values not covered?** The server writes `proj.name` (`server.mjs:6248`): plain name for a plan chat, `group:<g>` (`server.mjs:1941`), `lead:<name>` (`server.mjs:2339`). `chatReattach()` reads only these three (`server.mjs:5558-5561`). The test at `conductor.test.mjs:1625-1650` writes meta files by hand with `project: 'group:' + w.g` for a registered group. That is covered. No other kind exists in this file (no upgrade chats).
- **Can the last relay check fail falsely?** A relay removes its socket when claude ends (`chat-relay.mjs:61-66`). A killed server leaves no socket, because the sockets belong to the relays. `chatReattach()` deletes the meta files of dead sockets. The only relay that a test starts without the server (`1636`) belongs to a registered group and is ended by `w.end()` or the cleanup. The residual risk is the `conductorSoon()` restart window (see above).
- **Step numbering and cross-references:** steps 1-11 are in order. "Passed → step 10", "go back to step 8" and "steps 2 and 8" in Harness constraints are correct.
- **How to verify:** `node scripts/test-cost.mjs …` (`settings.json:48`, `RUN_EXTRA_ALLOW`), `grep …` (`settings.json:25`), `node .claude/scripts/changelog-validate.mjs …` (`settings.json:44`) and `npm test` (`settings.json:35`) all have allow rules and no deny match. Step 9's `node --test …` matches `settings.json:36`. Only the `ps` of steps 2 and 8 has no rule. The Step 1 grep finds all 5 helpers on the branch (`690, 722, 753, 763, 773`) and only 4 on main (no `settle`), so the BLOCKED gate works.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (parent Plans item 5 does not exist; "6 other tests" is 5 tests)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `register(` only in conductor.test.mjs)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the `ps` of steps 2 and 8 has none)

```
Update the plan at .plans/20261207-093229-conductor-test-cleanup-per-test.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the `ps -ax -o pid,ppid,command` relay count from steps 2 and 8, from the last "Decisions taken for the owner" bullet and from Harness constraints. No allow rule matches `ps`, so a headless run stops as BLOCKED at step 2. The new last test already checks for live relays. If you keep it, add `Bash(ps -ax -o pid,ppid,command)` to .claude/settings.json permissions.allow and to the AGENTS.md Commands table in this plan. (evidence: .claude/settings.json:4-49; .claude/scripts/auto-pipeline.sh:71, 321-331)
2. Add item 5 for this plan to the Plans list of .plans/20261206-114057-parallel-runs-parent.md now, in the same push as this plan, and make the docs/roadmap.md "Parallel runs" line say five plans. Step 10 then rewrites that item. Today the parent has only items 1-4, and the roadmap says "Four plans". (evidence: .plans/20261206-114057-parallel-runs-parent.md:30-33; docs/roadmap.md:38)

SHOULD FIX:
1. In cleanupTest(), write the registry first, then kill the relays through their sockets. Optionally wait with until() until their sockets are gone. killRelay() does not wait for the relay to end, and a conductorSoon() timer can start the chat again while the group is still registered. Change the "stops relays first, then unregisters" decision and its reason. (evidence: apps/dashboard/test/conductor.test.mjs:763-767 on the plan-2 branch; apps/dashboard/server.mjs:1939, 6741-6742, 6872-6878)
2. Drop the claim that the ps count measures the relays. A conductor relay's command line has no conductor-test- path, and after() kills every relay before the count. (evidence: apps/dashboard/server.mjs:5494, 6244, 6249-6252; conductor.test.mjs:872-880)
3. Add one clause to the apps/dashboard/AGENTS.md rule "A server test removes the projects it registers": a top-level afterEach() that removes what register() wrote (test/conductor.test.mjs) is also allowed. Or name this deviation in Hard rules, so the rule audit accepts it. Then list apps/dashboard/AGENTS.md in Affected files. (evidence: apps/dashboard/AGENTS.md, rule "A server test removes the projects it registers")
4. Change "6 other tests register one more project each" to "6 direct register() calls in 5 tests". (evidence: conductor.test.mjs:1576, 2038, 2391, 2477, 2514, 2548)
5. In step 11, write `kind: performance`, not "the kind that changelog.d/README.md gives for a speed change of the tests". (evidence: changelog.d/README.md:28)
6. In step 5, skip a chats entry that is not a folder, so a readdirSync ENOTDIR does not fail the hook. (evidence: conductor.test.mjs:1199-1201)

ADD THESE EDGE CASES:
- A test that fails inside world() after register() (the first settle() times out): its entries are recorded and removed by afterEach().
- Optional: the last test also checks that the registry of each HOME in `homes` is empty, not only the main HOME.

Do not change anything the validation did not flag.
```
