## Plan validation (codex): 20261221-092950-replay-round.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Results] Finding results depend on the original `was` value rather than the current check and all checks for that finding. After a repair round repacks a passing check as `was: "ok"`, a later failure becomes `new failure` and does not clear the finding’s `fixed` result. Multiple steps for one finding can also overwrite each other in script order. — `.plans/20261221-092950-replay-round.md:91`, `.plans/20261221-092950-replay-round.md:98`, `.plans/20261221-092950-replay-round.md:105` — Define stable finding associations and aggregate all required checks before updating a finding; test a regression after repacking and mixed results for one finding.

- [Account isolation] Replay sets one `QA_DIR` for every entry while changing `QA_ACCOUNT`. The existing helper stores and restores the session in `QA_DIR/session-state.json`, so a later entry can run under the previous account. — `.plans/20261221-092950-replay-round.md:98`, `.plans/20261221-092950-replay-round.md:110`, `skills/browser-usability-test/scripts/lib.mjs:52`, `skills/browser-usability-test/scripts/lib.mjs:183` — Preserve a separate evidence and session directory per account, and test that replay cannot reuse another account’s session.

- [Coverage] Follow-ups treat a matching route as covering the current screen, although the existing rule requires the changed behavior, siblings, both widths and before/after evidence. An old script for one check or width on that route does not establish that coverage. — `.plans/20261221-092950-replay-round.md:115`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10` — Match replay coverage against the current turn’s checks, widths, siblings and evidence; send every uncovered part to the tester. Apply the same completeness check to the merged-tree replay, including budget items.

- [Logs and failure handling] Replay reads only step lines and ignores the browser log. A script can print passing steps and then exit unsuccessfully, or produce a new console error, failed request or throttling result; the proposed classification can still return success. — `.plans/20261221-092950-replay-round.md:90`, `.plans/20261221-092950-replay-round.md:98`, `skills/browser-usability-test/SKILL.md:81` — Treat abnormal script completion and missing logs as incomplete, and process the current run’s log findings and throttling before reporting a pass.

- [Evidence] The plan marks a finding fixed solely from a passing check and tells the skill to skip opening its after shots. Existing rechecks require inspecting those shots, updating the report and checking for missing or mismatched evidence. A check can pass without proving a visual fix or even taking its shot. — `.plans/20261221-092950-replay-round.md:98`, `.plans/20261221-092950-replay-round.md:100`, `skills/browser-usability-test/SKILL.md:151` — Define which findings replay can decide automatically, retain visual review where needed, and specify report regeneration and evidence validation after replay.

- [Timeout] Each child has a 600-second limit, but the caller gives the entire sequential replay the same 600-second limit. A valid set of several scripts can be killed before replay writes results, with no specified handling for that termination. — `.plans/20261221-092950-replay-round.md:98`, `.plans/20261221-092950-replay-round.md:110`, `skills/bootstrap-project/templates/core/dot-claude/agents/browser-tester.md:29` — Align the overall timeout with the number of scripts or run bounded batches, and treat interruption as incomplete rather than a pass.

- [Tests] The planned parser expects three spaces after `ok`: two inside its first alternative and one after it. That matches the real `step()` output, but the fake scripts print only two spaces, so the planned passing-step and end-to-end tests cannot exercise the specified parser successfully. — `.plans/20261221-092950-replay-round.md:90`, `.plans/20261221-092950-replay-round.md:123`, `skills/browser-usability-test/scripts/lib.mjs:619` — Make the fixtures match the actual output and explicitly test the real success and failure formats.

- [Owner decision] The parent lists the replay-list format as open, while this plan chooses JSON under “Decisions taken for the owner.” Owner approval for that choice is not verified by the supplied context. — `.plans/20261220-130143-browser-test-diet-parent.md:35`, `.plans/20261221-092950-replay-round.md:22`, `AGENTS.md:55` — Record the owner’s decision or leave the question open and keep dependent implementation conditional.

### Non-blocking concerns

- [Persistence] The claim that copies in `QA_DIR` survive scratchpad cleanup is not generally true: the skill permits `QA_DIR` to be a scratchpad folder. — `.plans/20261221-092950-replay-round.md:25`, `skills/browser-usability-test/SKILL.md:46` — Clarify the actual lifetime and the fallback when the folder is removed.

### Edge cases the plan should address

- A finding has several checks, some passing and some failing, or a previously fixed check regresses after a repair repack.
- A script emits all expected step lines but crashes during cleanup, produces no log, or encounters an authentication rate limit.
- A replay set has several scripts whose combined runtime exceeds the caller’s timeout.
- A follow-up changes a new behavior on an already recorded route, or needs another width or sibling.
- A replay folder or its evidence is removed between the original run and a PR follow-up.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-092950-replay-round.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define stable finding associations and aggregate all required checks before changing a finding’s result. Test a regression after a repair repack and mixed results for one finding. (evidence: .plans/20261221-092950-replay-round.md:91, .plans/20261221-092950-replay-round.md:98, .plans/20261221-092950-replay-round.md:105)
2. Preserve a separate evidence and session directory for each replay account, and test that one account cannot reuse another account’s session. (evidence: .plans/20261221-092950-replay-round.md:98, skills/browser-usability-test/scripts/lib.mjs:52, skills/browser-usability-test/scripts/lib.mjs:183)
3. Match follow-up and merged-tree replay coverage against the current checks, widths, siblings, evidence and outstanding budget items. Send uncovered scope to the tester instead of treating a route match as full coverage. (evidence: .plans/20261221-092950-replay-round.md:114, .plans/20261221-092950-replay-round.md:115, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10)
4. Treat abnormal script completion and missing logs as incomplete. Process each replay’s current console and network log findings and throttling before reporting success. (evidence: .plans/20261221-092950-replay-round.md:90, .plans/20261221-092950-replay-round.md:98, skills/browser-usability-test/SKILL.md:81)
5. Define which findings replay can decide automatically, retain visual review where needed, and specify report regeneration and evidence validation after replay. (evidence: .plans/20261221-092950-replay-round.md:98, .plans/20261221-092950-replay-round.md:100, skills/browser-usability-test/SKILL.md:151)
6. Align the caller’s overall timeout with sequential script limits or use bounded batches; specify that interruption leaves the replay incomplete. (evidence: .plans/20261221-092950-replay-round.md:98, .plans/20261221-092950-replay-round.md:110)
7. Correct the fake step lines to match the actual step() output and explicitly test real success and failure formats. (evidence: .plans/20261221-092950-replay-round.md:90, .plans/20261221-092950-replay-round.md:123, skills/browser-usability-test/scripts/lib.mjs:619)
8. Record the owner’s decision on the replay-list format, or leave it open and keep dependent implementation conditional. The available context does not verify approval of the selected format. (evidence: .plans/20261220-130143-browser-test-diet-parent.md:35, .plans/20261221-092950-replay-round.md:22, AGENTS.md:55)

SHOULD FIX:
1. Clarify that a replay folder inside a scratchpad can be removed with that scratchpad, and document the fallback. (evidence: .plans/20261221-092950-replay-round.md:25, skills/browser-usability-test/SKILL.md:46)

ADD THESE EDGE CASES:
- Several checks for one finding have mixed results, or a fixed check regresses after repacking.
- A script prints every expected step but crashes during cleanup, produces no log, or hits an authentication rate limit.
- Several scripts together exceed the caller’s timeout.
- A follow-up changes a new behavior on a recorded route or requires another width or sibling.
- The replay folder or evidence disappears before a PR follow-up.

Do not change anything the validation did not flag.
```