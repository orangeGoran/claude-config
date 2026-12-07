**Validation round:** 2

## Plan validation: 20261207-093229-conductor-test-cleanup-per-test.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The cleanup order (unregister, then kill, then wait up to 10 s) works with the server and the relay code. No test leaves a chat that needs more than 10 s to end: only `slow-exit` delays a SIGTERM, by 4 s. The `homes` list covers every HOME of the file. Two narrow races can make the hook or the last test fail with no real leak. The revert-check example `group:cd-first` is wrong. None of these issues blocks the plan.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / flake] A kill sent while the relay is still starting does nothing, and the 10 s wait then fails. — `chatRelayStart()` writes the meta file (with `sock`) before the relay listens (`apps/dashboard/server.mjs:5542-5543`). `killRelay()` resolves on a connect error with no kill (`conductor.test.mjs` on the branch, l.763-767). The relay then starts listening, so `existsSync(sock)` stays true, the step 5 wait times out, and the relay stays alive until `after()`. A test whose last action starts a chat (a send, or a delivery from `conductorSoon()` that a turn started 3.5 s earlier, `server.mjs:6872-6877`) can hit this. — In the step 5 wait loop, send `killRelay()` again to each kept sock that still exists (one kill on each loop pass, or one each second).
- [Edge case / flake] A chat can start after the registry write and the meta scan. The hook never sees it, and the last test fails on it. — `conductorDeliverOnce()` reads `groupChatProj(group)` once at its start (`server.mjs:6741`) and keeps `gp` across its awaits. A delivery that is already running when `cleanupTest()` rewrites the registry can still start a new conductor chat, with a new meta file and a new sock that are not in `kept`. Nothing kills that relay before `after()`, so the last test fails. This failure is rare (a delivery must be running exactly at the end of a test), but it is a false leak. — After the wait, scan the meta files of the recorded owners a second time and kill any new sock (one more pass with the same 10 s wait). Or say in step 9 that this case is a cleanup bug, not a test bug.
- [Tests] The example in revert check 2 is wrong. — With no `killRelay()` loop, `restartMain()` and the other main-server restarts (branch l.1643, 1680, 2006, 2025, 2282, 2296, 2314) end every relay of a project that is no longer registered (`chatReattach()`, `server.mjs:5563-5564`). So `group:cd-first` (test at l.919) is gone before the last test. The revert check still fails, but on chats that start after the last restart (for example `group:cd-b*` or `group:cd-spr`). — Write "names the live chats of the tests after the last restart (for example a `cd-b*` group)", or write only "names live chats".
- [Clarity] `until()` adds a name to its error only when `fn` throws. — `until()` puts `last.message` in its error only when `last instanceof Error` (branch l.671-679). Step 5 builds the message from all kept projects, not from the owners that still run, but the Decision (l.31) says the error names the relay that is still there. Step 7 says the assert message lists the live owners. — In steps 5 and 7, write that `fn` throws an `Error` that names the owners whose sock still exists. `until()` then puts those names in its timeout error.
- [Clarity] `group: null` entries. — `register([{ name: 'cd-lroutes-solo', root: soloRoot }])` (branch l.2038) has no group, and step 4 records `group: null`. Step 5 "for each group, `'group:' + group`" then adds `'group:null'`. This does no harm, but it is not clean. — Write "for each non-null group".
- [Tests] The Tests section names only 4 own HOMEs. — It lists `cd-nostart`, `cd-retry`, `cd-ask` and `cd-sp` (plan l.103), but `home-nowatch` (`cd-nowatch`, branch l.1569) is a fifth own HOME. The last test still covers it, because it loops over `homes`. — Add `cd-nowatch` to the list.
- [Scope / commit] Parent item 5 is not committed yet. — `git grep "Conductor test cleanup" HEAD -- .plans/20261206-114057-parallel-runs-parent.md` finds nothing. Item 5 exists only in the uncommitted working copy (l.34). The run worktree comes from `origin/main`, so step 10 edits an item that the run cannot see unless the parent change is pushed with the plan. — Push the parent change together with the plan.
- [Measurement] The 10 s wait under load. — The parent plan's goal is ten runs at the same time. A relay normally ends in milliseconds and `slow-exit` takes 4 s, so 10 s leaves enough room. If step 9 sees hook timeouts under load, raise the wait first and do not touch the tests.

### Checked and correct (focus items)

- Cleanup order: the unregister happens first, so a later `conductorSoon()` timer runs `conductorDeliverOnce()`, which returns at `if (!gp) return;` (`server.mjs:6741-6742`; `groupChatProj()` reads the registry on each call, `server.mjs:1938-1939`, `231-234`). The relay removes its socket file before it exits (`chat-relay.mjs:61-68`) and sends SIGTERM on `{"relay":"kill"}` (`chat-relay.mjs:89`). So "socket gone" means "claude ended".
- Markers: `hold`, `hold-own`, `ask-tool` and `deaf-stop` change only the turn and the interrupt handling (fake claude, branch l.579, 589-596, 622). None of them catches SIGTERM. Only `slow-exit` adds a 4 s delay (l.560), and it is read when the process starts. The test at l.2202-2236 starts its new lead process while `slow-exit` is still set, but it ends its slots itself (`endSlots`). Every test clears its markers before it ends (grep of `mark('hold'`, `deaf-stop`, `slow-exit`). No chat needs more than 10 s.
- Meta owners: `meta.project = proj.name` (`server.mjs:6248`). The names are `group:<g>` (l.1941), `lead:<p>` (l.2339) or the plain project name (a plan chat, for example `cd-mp-api` of `mp-alpha`). All three kinds are in the plan's owner set.
- `homes`: every `startServer(envFor(h, …))` uses `home` or a HOME made by `newHome()`, which pushes it to `homes` (branch l.715-721). These are home, home-nostart, home-retry, home-nowatch, home-ask and home-sprint. No other HOME exists.
- Registry writes: the server writes the registry only from routes (`saveLaunchers`, `saveMute` and the add and remove routes, `server.mjs:1082-1107, 1603, 1631`). The test file calls none of them. The only direct registry write in a test is the `cd-sp` mute write-back (branch l.2756-2766), and it writes only entries of its own HOME.
- The chats folder holds a file in `cd-nostart` (branch l.1201, which the test's `finally` removes). Step 5 skips files with `isDirectory()`.
- Helper names and signatures match the branch: `register(entries, h = home)` l.722, `relaySocks(h, p, g, who)` l.753, `killRelay(sock)` l.763, `until(fn, what, ms)` l.671, `readJson` l.749, `homes` l.638, `after()` l.872-880, import l.5. `grep -c "^test("` gives 120 and `grep -c "await world('"` gives 80, as the plan says.
- The tick-guard test (l.882-895) counts `TICK` words and `sleep(TICK`. The new code uses neither.
- Step numbering 1-11 and the cross references (step 2 ↔ 8, 8 → 10, 9 → 8) are consistent.
- How to verify: `node scripts/test-cost.mjs*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*` and `node --test*` (step 9) all have allow rules in `.claude/settings.json` l.25-48, and `RUN_EXTRA_ALLOW` also has `test-cost`. No deny rule matches them. `changelog.d/README.md` l.12 accepts `kind: performance`.

### Edge cases the plan should address

- A relay that has its meta file but is not listening yet when the hook kills it. This needs a kill retry in the wait.
- A conductor delivery that is already running and starts a chat after the registry write. This needs a second scan, or the step 9 rule for it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint)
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
Update the plan at .plans/20261207-093229-conductor-test-cleanup-per-test.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 5, make the wait send killRelay() again to each kept sock that still exists while it waits (a relay that is still starting refuses the first connect, and killRelay() then resolves with no kill) (evidence: apps/dashboard/server.mjs:5542-5543, conductor.test.mjs on the branch l.763-767).
2. In step 5, after the wait, scan the meta files of the recorded owners a second time and kill and wait for any new sock. A conductor delivery that is already running keeps its group object and can start a chat after the registry write (evidence: apps/dashboard/server.mjs:6741).
3. In steps 5 and 7, write that the until() check throws an Error that names the owners whose sock still exists, so the timeout message names them (until() adds the message only from a thrown Error) (evidence: conductor.test.mjs on the branch l.671-679).
4. Fix the example of revert check 2: group:cd-first is ended by a later main-server restart (chatReattach kills chats of unregistered projects), so name a chat that starts after the last restart (for example a cd-b* group), or write "names live chats" (evidence: apps/dashboard/server.mjs:5563-5564; restarts at branch l.2282-2314).
5. In step 5, build 'group:' + group only for a group that is not null (evidence: conductor.test.mjs on the branch l.2038).
6. In Tests, add cd-nowatch (home-nowatch) to the list of own HOMEs (evidence: conductor.test.mjs on the branch l.1569).
7. Push the uncommitted Plans item 5 of the parent plan together with this plan; HEAD does not have it.

ADD THESE EDGE CASES:
- A relay that has its meta file but is not listening yet when the hook kills it.
- A conductor delivery that is already running and starts a chat after the registry write.

Do not change anything the validation did not flag.
```
