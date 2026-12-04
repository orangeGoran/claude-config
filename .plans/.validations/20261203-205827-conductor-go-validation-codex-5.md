## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The push checks plan text before asynchronous Git commands, but does not check that the committed blobs still match the text and validation files it approved. A lead, editor, or Git hook can change a selected file between the guard and commit; the path-only check then permits that changed content to be pushed. — [.plans/20261203-205827-conductor-go.md:52](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:52), [.plans/20261203-205827-conductor-go.md:54](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:54) — Validate the committed blobs before pushing, including questions, validation evidence, and jump-plan trust, and test a change during the Git sequence.
- [Integration] The merge-parent route checks the watcher's PR list without requiring a fresh, successful read. The server deliberately retains the last good list after a failed refresh, so a closed or merged PR can appear open and receive an automated `/merge-parent` message. — [apps/dashboard/server.mjs:2581](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2581), [.plans/20261203-205827-conductor-go.md:67](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:67) — Use a fresh successful open-PR check and refuse when the state is unknown; cover stale and failed reads.
- [Data safety] The lock protects `conductorPush()` against other pushes and `pullRoot()`, but not other writers to the checkout or Git index. In particular, resetting selected paths after a failed commit can discard staging made concurrently by the owner. — [.plans/20261203-205827-conductor-go.md:54](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:54), [apps/dashboard/server.mjs:2774](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2774) — Specify an isolated index or another method that preserves concurrent staging, and test the failure case.
- [Integration] The plan hashes `leadIntroText()` for refresh, but the actual lead intro is `leadIntro(proj)`, which supplies the project, group, and group repositories. Hashing or sending the bare function does not represent the text delivered to the lead and can miss changes to those inputs. — [.plans/20261203-205827-conductor-go.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:66), [apps/dashboard/server.mjs:6085](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:6085) — Hash and resend the same rendered `leadIntro(proj)` used by `chatMessage()`, and test a changed group repository list.

### Non-blocking concerns

- [Verification] The plan does not test the shared push/pull lock through `pullRoot()`; two concurrent pushes do not prove that the pull counter and release paths work. — [.plans/20261203-205827-conductor-go.md:209](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:209) — Add a deterministic test of both lock directions and release on failure.
- [Documentation] The Contracts jump documentation currently says the dashboard never jumps without Confirm and does not commit or push the plan. Adding only a conductor sentence leaves those statements contradictory. — [docs/plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) — Update the existing statements to describe both paths.
- [Verification] Real model compliance with the go protocol and real GitHub branch protection remain unverified; the plan identifies an owner check and a local substitute, respectively.

### Edge cases the plan should address

- A selected plan or validation log changes after its guard or inside a Git hook — the committed content must still satisfy the guards.
- A PR refresh fails after a previously open PR was cached — merge-parent must refuse while its current state is unknown.
- The owner stages a selected path while a push is in progress and the commit fails — their staged content must survive.
- A lead’s group repositories change during a session — the refreshed intro must contain the newly rendered repository list.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate the actual committed plan and validation blobs before pushing, including owner questions, validation evidence, and jump-plan trust; add a test that changes a selected file during the Git sequence or in a hook. The current guards precede asynchronous Git operations and the final check covers paths only. (evidence: .plans/20261203-205827-conductor-go.md:52, .plans/20261203-205827-conductor-go.md:54)
2. Require a fresh successful open-PR check before sending /merge-parent, and refuse when PR state is unknown; test failed and stale reads. The watcher retains its last good PR list after a failed refresh. (evidence: apps/dashboard/server.mjs:2581, .plans/20261203-205827-conductor-go.md:67)
3. Preserve concurrent staging of selected paths when a push or commit fails, for example with an isolated index, and test that case. The current reset can remove staging made after the initial check. (evidence: .plans/20261203-205827-conductor-go.md:54, apps/dashboard/server.mjs:2774)
4. Hash and resend the rendered leadIntro(proj), including its project, group, and repository inputs, and test a change to the group repository list. (evidence: .plans/20261203-205827-conductor-go.md:66, apps/dashboard/server.mjs:6085)

SHOULD FIX:
1. Add a deterministic test of both push/pull lock directions and release on failure; two pushes do not exercise pullRoot(). (evidence: .plans/20261203-205827-conductor-go.md:209)
2. Update the existing Contracts jump statements that say Confirm is always required and the dashboard never commits or pushes, so they also describe the conductor path. (evidence: docs/plans-dashboard.md, “Contracts jump”)

ADD THESE EDGE CASES:
- A plan or validation log changes after its guard or inside a Git hook.
- A PR refresh fails after an open PR was cached.
- The owner stages a selected path during a push that then fails.
- A lead’s group repository list changes during a session.

Do not change anything the validation did not flag.
```