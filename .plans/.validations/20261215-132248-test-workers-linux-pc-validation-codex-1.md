## Plan validation (codex): 20261215-132248-test-workers-linux-pc.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification] The `git grep` command has no headless allow rule, and it succeeds if *any* mark matches rather than checking exactly four files and their line numbers — `.plans/20261215-132248-test-workers-linux-pc.md:118`, `.plans/20261215-132248-test-workers-linux-pc.md:178`, `.claude/settings.json:7` — the pipeline can stop at the command, and the command cannot prove the stated condition — replace it with an allowed, failing check that asserts the exact paths and line limits.
- [Data safety] The guide overwrites `workers.json` when adding a worker — `.plans/20261215-132248-test-workers-linux-pc.md:134`, `apps/dashboard/features/test-workers/routes.mjs:129` — on an existing setup this discards the token and custom port; restart generates a new token and existing workers lose access — preserve existing configuration and token, with separate first-time setup instructions.
- [Integration] The coordinator checks OS only when reserving, while a confirmed job can wait and be handed to a later poll under the same worker name — `.plans/20261215-132248-test-workers-linux-pc.md:116`, `apps/dashboard/features/test-workers/book.mjs:109`, `apps/dashboard/features/test-workers/book.mjs:141` — a worker reporting a different OS can receive a Mac-only job; an older worker has no second OS check — recheck OS at handoff and define how an incompatible waiting reservation returns to the line, with tests.
- [Guide] The proposed verification assumes two short test runs overlap long enough to spill and that the PC wins the worker selection — `.plans/20261215-132248-test-workers-linux-pc.md:141`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1314`, `apps/dashboard/features/test-workers/book.mjs:129` — neither overlap nor PC selection is guaranteed, so the owner cannot reliably verify the setup — specify a controlled, sufficiently long waiting job and how to ensure the PC is the eligible worker.
- [Documentation] The guide tells users to mark a test that fails only on Linux as Mac-only — `.plans/20261215-132248-test-workers-linux-pc.md:120` — the mark routes that test to macOS, where its Linux failure may be hidden — correct the instruction to describe tests that require macOS.

### Non-blocking concerns

- [Compatibility] Step 5 shows a check using `process.platform` but also introduces a `platform` test option — `.plans/20261215-132248-test-workers-linux-pc.md:117` — use the injected value in the specified check so its tests exercise the production branch.
- [Verification] The example setup and actual Linux/Tailscale operation cannot be verified by reading the repository — `.plans/20261215-132248-test-workers-linux-pc.md:157` — retain the owner’s real-machine check after the guide is corrected.

### Edge cases the plan should address

- A worker reconnects with the same name and a different OS between reservation and handoff — preserve the OS restriction through the whole job lifecycle.
- The worker configuration already contains a token, custom port, or other settings — adding another worker must preserve them.
- The first test ends before the second waits, or another worker has more free cores — the guide’s check needs a deterministic outcome.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-132248-test-workers-linux-pc.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the unallowed git grep verification with an allowed check that fails unless exactly the four specified files are marked within their first 10 lines. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:118, .plans/20261215-132248-test-workers-linux-pc.md:178, .claude/settings.json:7)
2. Change the guide to preserve an existing workers.json token, port and other settings, and distinguish first-time setup from adding a worker. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:134, apps/dashboard/features/test-workers/routes.mjs:129)
3. Recheck OS when a reserved or waiting job is handed to a worker, define how an incompatible reservation returns to the line, and test a worker reconnecting under the same name with a different OS. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:116, apps/dashboard/features/test-workers/book.mjs:109, apps/dashboard/features/test-workers/book.mjs:141)
4. Make the guide’s spill verification deterministic: hold the local line long enough and ensure the PC is the eligible worker before checking the result. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:141, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1314, apps/dashboard/features/test-workers/book.mjs:129)
5. Correct the mark documentation to describe tests that require macOS, not tests that fail only on Linux. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:120)

SHOULD FIX:
1. Make the specified worker OS check use the injected platform option, so the proposed tests exercise the same branch as production. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:117)

ADD THESE EDGE CASES:
- A worker reconnects with the same name and a different OS between reservation and handoff.
- workers.json already has a token, custom port, or other settings.
- A local test completes before the second run waits, or another eligible worker has more free cores.

Do not change anything the validation did not flag.
```