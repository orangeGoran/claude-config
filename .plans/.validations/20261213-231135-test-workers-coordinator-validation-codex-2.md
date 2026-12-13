## Plan validation (codex): 20261213-231135-test-workers-coordinator.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The worker checks only that the requested SHA exists in its warm clone. A commit from a deleted or force-pushed branch can remain in that clone, so `git cat-file -e` does not prove that the commit is on an origin branch as the plan requires — [.plans/20261213-231135-test-workers-coordinator.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:34), [.plans/20261213-231135-test-workers-coordinator.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:144) — fetch and prune the relevant origin refs, verify that a fetched branch contains the SHA, and test a stale commit retained in the warm clone.

- [Correctness] An offer response lost after the coordinator reserves a worker can leave the wrapper retrying the same ID after that reservation expires. The plan requires both the same answer for a known ID and a dropped reservation after 10 seconds, but does not define how the wrapper obtains a fresh ID — [.plans/20261213-231135-test-workers-coordinator.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:137), [.plans/20261213-231135-test-workers-coordinator.md:139](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:139) — define an expired-offer response and retry transition that creates a new ID without duplicating a reservation.

- [Correctness] The planned client returns `null` for both a 204 offer response and a network error, while the poll loop must wait five seconds after a 204 and retry a network error with the same ID on the next poll — [.plans/20261213-231135-test-workers-coordinator.md:135](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:135), [.plans/20261213-231135-test-workers-coordinator.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:137) — give these outcomes distinct return values and test both transitions.

- [Security] The worker port accepts an owner-provided `bind` without requiring a Tailscale address, yet exposes a bearer token over HTTP. Binding a wildcard or public interface can expose the token and job controls outside the intended network — [.plans/20261213-231135-test-workers-coordinator.md:67](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:67), [.plans/20261213-231135-test-workers-coordinator.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:141) — validate the bind against a local Tailscale interface or specify another enforced transport and access boundary; test rejection of wildcard and non-Tailscale addresses.

- [Security] The worker accepts an arbitrary `--url` and sends its bearer token to that URL. The plan does not require the documented Tailscale HTTP destination or prohibit redirects, so a misconfigured URL or redirect can disclose the token — [.plans/20261213-231135-test-workers-coordinator.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:140), [.plans/20261213-231135-test-workers-coordinator.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:143) — define and enforce the permitted coordinator destination and redirect behavior, with tests.

- [Project rules] The plan postpones adding the new hand-run command and app layout to `.claude/bootstrap.json` until after merge. The root rules require the Commands row and matching allow rule in the same change that adds a command — [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md), [.plans/20261213-231135-test-workers-coordinator.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:148) — specify the owner-by-hand configuration and generated rule changes as part of this change, before it ships.

### Non-blocking concerns

- [Verification] The two-computer Tailscale run and the real dashboard request path remain unverified by the proposed automated tests — [.plans/20261213-231135-test-workers-coordinator.md:167](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:167) — retain the owner’s first-run check and record its result when available.

### Edge cases the plan should address

- A worker loses contact during clone or fetch, before a child process group exists — cancellation must prevent later test execution and clean up any job worktree.
- Two dashboard instances share a pool — one listener closing must not delete another listener’s `remote.json`.
- A remote job has output containing multibyte characters at the truncation boundary — preserve valid text and report the byte count accurately.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fetch and prune origin refs and verify that a fetched origin branch contains the requested SHA before running it. Add a test for a stale commit that remains in a warm clone after its branch is removed or force-pushed. (evidence: .plans/20261213-231135-test-workers-coordinator.md:34, .plans/20261213-231135-test-workers-coordinator.md:144)
2. Define the response and retry transition for an offer whose response was lost and whose reservation then expired. Ensure the wrapper can obtain a fresh ID without creating duplicate reservations, and test that sequence. (evidence: .plans/20261213-231135-test-workers-coordinator.md:137, .plans/20261213-231135-test-workers-coordinator.md:139)
3. Make the offer client distinguish a 204 from a network error, and test the five-second 204 delay and same-ID network retry separately. (evidence: .plans/20261213-231135-test-workers-coordinator.md:135, .plans/20261213-231135-test-workers-coordinator.md:137)
4. Enforce the worker listener's intended Tailscale access boundary, including rejection of wildcard and non-Tailscale binds, or specify another enforced transport and access boundary. Add tests. (evidence: .plans/20261213-231135-test-workers-coordinator.md:67, .plans/20261213-231135-test-workers-coordinator.md:141)
5. Define and enforce the worker's permitted coordinator destination and redirect behavior so its bearer token cannot be sent to an unintended endpoint. Add tests. (evidence: .plans/20261213-231135-test-workers-coordinator.md:140, .plans/20261213-231135-test-workers-coordinator.md:143)
6. Move the owner-by-hand bootstrap configuration and generated Commands row and matching allow rule into this change before shipping, as required for a new command. (evidence: AGENTS.md, .plans/20261213-231135-test-workers-coordinator.md:148)

SHOULD FIX:
1. Keep the owner’s two-computer and real-dashboard first-run check explicit, and record its result when available. (evidence: .plans/20261213-231135-test-workers-coordinator.md:167)

ADD THESE EDGE CASES:
- Cancellation during clone or fetch, before the test process group exists.
- Two dashboard instances sharing a pool when one listener closes.
- Output truncation at a multibyte character boundary.

Do not change anything the validation did not flag.
```