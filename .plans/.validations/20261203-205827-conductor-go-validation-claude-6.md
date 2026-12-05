**Validation round:** 6

## Plan validation: 20261203-205827-conductor-go.md

**Verdict:** APPROVE WITH CHANGES

The round 5 fixes are correct against the code. D17, D18, D19, D20 and the D5 content check match the real symbols and shapes. No blocking defect is left. Four small gaps remain: one step contradicts D17, two test setups are missing from the plan, and one Breaking changes consumer is not listed.

### Blocking issues

None.

### Verified round 5 fixes (evidence)

- D17: `leadIntro(proj)` is `leadIntroText({ project, group, repos: groupRepos(proj.group) })` (`apps/dashboard/server.mjs:6085`), and `groupRepos()` keeps only projects with a GitHub repo (`server.mjs:6100-6101`). `conductorIntro(group)` contains `PORT` and `DASH_REPO` (`server.mjs:5919-5922`). The conductor intro is sent in `chatMessage()` (`server.mjs:5556-5563`), the lead intro at `server.mjs:5570-5574`, and the room is subtracted at `server.mjs:5998`. `loadChat()` reads the file on each call (`server.mjs:4809-4811`), so a test can remove `introHash` from the state file.
- D18: `ownsConductors()` is at `server.mjs:5908`. `refreshPrList()` returns a promise (`server.mjs:2566-2584`); it keeps the last good `byBranch` and sets `error` when a read fails. `prOpenNow()` is at `server.mjs:2593` and `prOpenForGrant()` at `run-rules.mjs:26-29`. `byBranch[...].base` exists (`server.mjs:2575`). `ch.busy`/`ch.waits`/`ch.bg` match `chatIdleNow()` (`server.mjs:5917`). `pipelineLive()` is at `server.mjs:511-518`, and `chatMessage()` checks a live run only when no chat is open (`server.mjs:5544-5548`). `savedModeModel(ch, a)` is at `server.mjs:5211`. The button sends `'/merge-parent ' + d.baseRefName` (`page/app.js:1718`).
- D19: `outcomeEvents()` gives `{ type: 'run-outcome', outcome, previous }` (`watch.mjs:88`). `addEvents()` builds one `lines` string for the queue and for `events.jsonl` (`server.mjs:3111-3121`), so the filter must make a second string for the queue only. The plan says so.
- D20: the event shapes are at `server.mjs:3705` (no number, `kind: 'version'`) and `server.mjs:3754`. The kinds `conflict`/`git`/`version` are at `server.mjs:3513-3643`. `stopHint()` is at `pr-update.mjs:218-226`. The `skipped` reasons are at `server.mjs:3766, 3775, 3777`.
- D5: the blob id is git's `blob <len>\0` + bytes. `git commit` reads the index again after the `pre-commit` hook, so the "Changed during the push" test can fail as intended.

### Non-blocking concerns

- [Discrepancy] Step 13 says "subtract the intro length from the room also when the hash differs". D17 says to subtract "the full length of the refresh (header, blank lines and intro)". If the step is built as written (the code today uses `conductorIntro(group).length + 2`, `server.mjs:5998`), a batch can go above the room by the header (about 60 characters). `chatMessage()` does not refuse such a message. — Suggestion: change step 13 to "subtract the full refresh length of D17 (header, blank lines and intro)".
- [Tests/harness] The `dash merge-parent` test needs "a PR list whose last read failed (the harness's `gh` stub exits 1)". `FAKE_GH` in `apps/dashboard/test/conductor.test.mjs:382-397` never exits 1. — Suggestion: name the stub change in the test, for example "a marker file `fail` in `FAKE_GH_DIR/<repo>/` makes the stub exit 1 for a `/pulls?` call".
- [Tests/harness] `world()` runs `git init` only with `github: true` (`conductor.test.mjs:604-607`). The repos have no commit, so `git worktree add` on `auto/<slug>` fails. The worktree must also be at `proj.worktrees/<slug>` = `<tmp>/repos/worktrees/<repo>/<slug>` (`server.mjs:250`, `worktreeOf()` at `server.mjs:507-510`). The stub claude of the plan chat logs to `claudeDir/<slug>` (`conductor.test.mjs:416`). — Suggestion: the test sets up the repo (`git init`, user name and email, one commit), writes `.claude/scripts/auto-pipeline.sh` before `register()` (`hasPipeline` comes from `existsSync` in `resolveProject()`, `server.mjs:248`), and runs `git worktree add -b auto/<slug> <tmp>/repos/worktrees/<repo>/<slug>`.
- [Tests/harness] Lead intro refresh: "adding a repo to the group changes the rendered `leadIntro()`" is true only when the added repo has a GitHub origin, because `groupRepos()` leaves out the others (`server.mjs:6100-6101`). — Suggestion: state that the added repo has a GitHub origin (the same `remote add origin https://github.com/example/<name>.git` as `world()`).
- [Breaking changes] `chatMessage()` changes its behaviour (a refresh before a conductor or lead message), but Breaking changes lists only the new chat-state key. Its consumers are `/api/chat/send` (`server.mjs:6968`), `leadSend()` (`server.mjs:6171`) and `conductorDeliverOnce()` (`server.mjs:6007`). The existing tests that count or read the user texts, for example `conductor.test.mjs:746, 921-943, 1477-1493, 1522`, start fresh sessions, so they still pass. — Suggestion: add one line to Breaking changes.
- [D5 edge] A blob id computed from the raw bytes is different from git's id when a clean filter or an eol conversion applies (`.gitattributes` `eol=crlf`, `core.autocrlf`, LFS). In such a repo every push would stop with "a file changed during the push". This fails safe (no push), but the owner gets a false failure. — Suggestion: one sentence in D5 that this is a known limit, or compare with `git hash-object --path=<path> --stdin` fed with the kept bytes (one git call per file, and it uses the same filters).

### Edge cases the plan should address

- A session switch (`/api/chat/switch`, `server.mjs:6973`) or a fork to an older conductor or lead session. `introHash` is kept per chat state, not per session. An old session that saw an old intro is then not refreshed. This is rare. A sentence in D17, or a key `introHash: { session, hash }`, closes it.
- D20 with an unknown `kind`: the line is `stopped: <reason>`, but `stopHint()` treats an unknown kind as `git` (`pr-update.mjs:225`). Today no other kind exists, so this is consistent, but the intro rule is then "owner message" instead of `/merge-parent`. Accept this or say it in D20.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `chatMessage()` behaviour not listed (non-blocking)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in in this project; cross-site 403 and NOT_OWNER covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 13, replace "subtract the intro length from the room also when the hash differs" with "subtract the full refresh length of D17 (the header, the blank lines and the intro) when the hash differs", so the step matches D17. (evidence: apps/dashboard/server.mjs:5998)
2. In the "dash merge-parent" test, say how the gh stub fails: add a marker file (for example FAKE_GH_DIR/<repo>/fail) that makes FAKE_GH exit 1 for a /pulls? call. (evidence: apps/dashboard/test/conductor.test.mjs:382-397)
3. In the "dash merge-parent" test, name the repo setup: git init, user.name/user.email, one commit, .claude/scripts/auto-pipeline.sh written before register(), and `git worktree add -b auto/<slug> <tmp>/repos/worktrees/<repo>/<slug>`. (evidence: conductor.test.mjs:604-607; server.mjs:248, 250, 507-510)
4. In the lead "Intro refresh" test, say that the added repo has a GitHub origin (as world() with github: true makes), because groupRepos() leaves out repos with no GitHub remote. (evidence: apps/dashboard/server.mjs:6100-6101)
5. Add a Breaking changes line: chatMessage() prepends the refresh to a conductor or lead message when the intro hash differs. Consumers: /api/chat/send, leadSend(), conductorDeliverOnce(). The existing user-text tests start fresh sessions and do not change. (evidence: server.mjs:6007, 6171, 6968)
6. In D5, write the known limit: a blob id computed from the raw bytes differs from git's id when a clean filter or an eol conversion applies, so the push then stops with "a file changed during the push" (fail safe). Or compare with `git hash-object --path=<path> --stdin` fed with the kept bytes.

ADD THESE EDGE CASES:
- A session switch or fork to an older conductor or lead session keeps the current introHash, so that session is not refreshed (D17: accept and write it down, or key the hash by session id).
- A pr-update stop with a kind other than conflict/git/version gives "stopped: <reason>" and goes to the owner message, while stopHint() treats it as git (D20: write it down).

Do not change anything the validation did not flag.
```
