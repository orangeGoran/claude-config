**Validation round:** 1

## Plan validation: 20261212-015359-test-teardown-waits-for-chats.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / root cause] The root-cause chain does not fit the file named in the ticket. The Goal says "a test of `dashboard-sessions-page.test.mjs` opens a chat", and End-to-end tests say "(the file of the ticket, it opens chats)". The file opens no chat. It only reads page text and source files, with `setup()` in `before` and `cleanup(server)` in `after` — apps/dashboard/test/dashboard-sessions-page.test.mjs:22-23. A grep for `/api/project-chat`, `/api/chat/send` and `rtSend(` finds that only dashboard-page-pr-modules, dashboard-worktrees, watcher-chat and dashboard-router send chat requests. When the ticket's failure happened, `chatDir` was empty, so the loop at apps/dashboard/test/dashboard-helpers.mjs:308-310 did nothing, and the fixed 300 ms wait cannot be the trigger there. The likely trigger is another one. `stop()` sends SIGKILL to the server only (apps/dashboard/test/dashboard-helpers.mjs:253-258), so the server's own children keep running, and they write under `tmp`. For example, the fake gh appends to `<ghDir>/calls.log` at apps/dashboard/test/dashboard-helpers.mjs:57, and `ghDir` is inside `tmp`. This is not verified, because the run log of the flake is not kept. Also, the fake claude of dashboard-helpers has no SIGTERM handler, so it exits as soon as the relay sends SIGTERM. A grep for `SIGTERM` in the three helpers finds only the conductor `slow-exit` stub at apps/dashboard/features/conductor/conductor-helpers.mjs:112. — Why it matters: the plan calls `endRelay()` "the fix at the root" of #209, and its end-to-end evidence (sessions-page passes) never runs `endRelay()`. The change that actually fixes the ticket's failure is `RM_RETRY`. A reviewer who reads the report will think the root cause is found and fixed. — Fix: rewrite the root-cause chain in the Goal. The ticket's failure is a late write by a child of the SIGKILLed server (for example the fake gh's `calls.log` under `ghDir`), and `RM_RETRY` fixes it. Keep `endRelay()` as the sibling fix for the harnesses that do run chats (watcher, conductor, the dashboard files that chat), and say that it is hardening, not the cause of #209. In End-to-end tests, keep `dashboard-sessions-page.test.mjs` as the ticket's file and describe it truthfully ("no chats; its teardown exercises `RM_RETRY` only"). Add one dashboard file that does chat (for example `apps/dashboard/test/dashboard-worktrees.test.mjs` or `dashboard-router.test.mjs`) so that `endRelay()` in `cleanup()` runs at least once.

### Non-blocking concerns

- [Discrepancy] D3 and Goal step 3 say that a fake claude "ends itself only at its next `FAKE_OWNER_PID` poll, every 2 s", and that 10 retries cover that poll. The poll exits only when the owner PID is gone (apps/dashboard/test/dashboard-helpers.mjs:77,80). The owner is the test process, which is alive during `cleanup()`, so the poll never ends a fake claude in teardown. — Suggestion: drop that reason. Justify the 10 × 100 ms linear backoff (about 5.5 s in total, per the Node docs) as "the value of the bootstrap tests" (test/bootstrap-upgrade-run.test.mjs:194-195, test/bootstrap-collect-run.test.mjs:148), plus "it covers a short child of the stopped server, such as a gh or git call".
- [Scope / file size] Step 3 says watcher-helpers.mjs stays at "795 lines or fewer", and that the import "joins an existing import block line if needed". The file has 795 lines now (`wc -l`). A new `import … from '../../test/teardown.mjs'` is a separate statement, so it cannot join the existing `node:fs` import block. Line 293 stays one line. So the file most likely becomes 796 lines. — Suggestion: replace the self-set cap with the repo rule "under about 800 lines" (apps/dashboard/AGENTS.md), or say the exact line that the import shares.
- [Reference implementation] `endRelay()` must buffer partial lines across `data` events (the relay can split `p\t…` and `x\t…` frames across chunks), as `relayChild()` does with `buf` in apps/dashboard/features/chat/routes.mjs:70-89. Step 1 says only "on data, split lines". — Suggestion: name `relayChild()` as the pattern for the line buffer.
- [Edge / test reliability] In the unit tests, the test spawns the relay and then calls `endRelay(sock)` right away. If the relay has not yet called `server.listen(sock)` (apps/dashboard/chat-relay.mjs:98), the connection fails, and `endRelay` resolves `{ ended: true, pid: null }`. The "Waits for the end" and "The PID" cases then fail by chance. — Suggestion: each case waits until the socket file exists (with a time limit) before it calls `endRelay`.
- [Edge / leftovers] When an assertion fails before the end of a unit case, its relay and child keep running. — Suggestion: the `finally` also sends SIGKILL to the child PID that the test knows (the PID file, or the `p` frame), before it removes the folder with `RM_RETRY`.
- [Edge] A socket path in the macOS temp folder (`/private/var/folders/…/T/<mkdtemp>/…`) is about 70 characters, which is under the 104-character limit of a Unix socket path. The server uses `/tmp/plans-chat-<uid>` for its sockets (apps/dashboard/features/chat/routes.mjs:59). — Suggestion: keep the socket name short (for example `r.sock`), and add one sentence about the limit.
- [Breaking changes] The consumer list for `killRelay` is complete. I ran the grep: conductor-helpers.mjs (lines 379, 437, 467, 494, 509), conductor-sprints-a.test.mjs:110, conductor-conductor-settings.test.mjs:45 and conductor-conductor-restarts.test.mjs:179. No caller uses a slow-exiting chat. `slow-exit` is used only in conductor-lead-slots.test.mjs:123-151, and that test does not call `killRelay` while the stub exits slowly. No change is needed. Note: when `killRelay` runs while a server is live (`world().end`, `endSlots`), the relay replaces the server's connection. The server's `relayChild` does not reconnect after an open connection closes (routes.mjs:91-96), so `endRelay` does not get an early `close`.

### Edge cases the plan should address

- A relay whose claude had already ended before the connection: the relay replays `x\t…` right after `p\t…` (chat-relay.mjs:82), and `endRelay` must resolve `ended: true` on it. Add this to the doc comment, or as one more unit case.
- Several relays in one teardown: `endRelay` runs one after the other, up to 5 s each. Many hung relays could make an `after()` hook slow. Accept this, or end them in parallel with `Promise.all`.
- The relay is still starting when `cleanup()` runs (the meta file exists, the socket does not): the connection error resolves `ended: true` at once, and that relay then runs on. This is the same as today. Write it down as a known limit.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the files and symbols exist; the claim "sessions-page opens chats" is false)
- [x] Reference implementation mirrored, deviations justified (add `relayChild()` as the line-buffer pattern)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (the feature-import scan of test/features.test.mjs:119-123,213-237 looks only at imports of `features/` folders, so a feature file that imports `test/teardown.mjs` is not counted)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint: not applicable)
- [x] Restart after dashboard changes respected (test code only)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (SIGKILL by the PID of the `p` frame)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (the relay frames come from the chat-relay.mjs header, lines 9-14)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38,41,49; no deny rule matches; changelog-validate.mjs supports `--base`)

```
Update the plan at .plans/20261212-015359-test-teardown-waits-for-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the root-cause chain in the Goal. dashboard-sessions-page.test.mjs opens no chat (it only reads the page; its before/after are at apps/dashboard/test/dashboard-sessions-page.test.mjs:22-23), so the chat loop in cleanup() (apps/dashboard/test/dashboard-helpers.mjs:308-310) did nothing in the ticket's failure. Name the likely trigger instead: stop() SIGKILLs only the server (dashboard-helpers.mjs:253-258), and its children still write under tmp (for example the fake gh appends to <ghDir>/calls.log, dashboard-helpers.mjs:57). Say that RM_RETRY is the fix for #209, and that endRelay() is the sibling hardening for the harnesses that run chats. Fix the Example in the Goal ("opens a chat") and the End-to-end tests line ("it opens chats"). Keep sessions-page as the ticket's file ("no chats: its teardown checks RM_RETRY"), and add one dashboard test file that does chat (for example apps/dashboard/test/dashboard-worktrees.test.mjs or dashboard-router.test.mjs) to the End-to-end tests and to How to verify, so that endRelay() in cleanup() runs.

SHOULD FIX:
1. Remove the FAKE_OWNER_PID reason from Goal step 3 and D3. The owner is the test process, which is alive during cleanup(), so the poll never ends a fake claude in teardown (dashboard-helpers.mjs:77,80). Justify 10 × 100 ms by the bootstrap tests (test/bootstrap-upgrade-run.test.mjs:194-195) and by short children of the stopped server.
2. Replace "watcher-helpers.mjs stays at 795 lines or fewer … joins an existing import block line" in Step 3 with "stays under about 800 lines" (apps/dashboard/AGENTS.md). A new import is its own statement, and the file has 795 lines now.
3. In Step 1, say that endRelay() keeps a line buffer across data events, as relayChild() does in apps/dashboard/features/chat/routes.mjs:70-89, and name relayChild() in the Reference implementation.
4. In the unit tests, wait until the relay's socket file exists (with a time limit) before each endRelay() call (chat-relay.mjs:98 listens after the spawn), and in each finally, SIGKILL the known child PID before the folder is removed.

ADD THESE EDGE CASES:
- The relay's claude ended before the connection: the relay replays x right after p (chat-relay.mjs:82), and endRelay resolves ended: true.
- Many relays in one teardown, each up to 5 s: accept this, or end them with Promise.all.
- The meta file exists but the relay has not opened its socket yet: endRelay resolves at once, and that relay runs on (the same as today); write it down as a known limit.
- Keep the unit test socket name short: a Unix socket path has a limit of about 104 characters on macOS.

Do not change anything the validation did not flag.
```
