# Validation round 1: 20261215-143707-test-workers-lost-first-job.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | A late first beat (after the job went back to `waiting`) gets 410 and stops a running test | VALID (book.mjs beat() gives gone for every state that is not run; worker.mjs beat() stops on 410) | Decision "A late receipt counts", Step 2, two book tests |
| F2 | Claude B2 | #311 note says `queued` goes into `HOLDS`; #311 keeps it out | VALID (offer-queue plan, step 2: "not in HOLDS") | Conflicts bullet for #311 fixed |
| F3 | Claude B3 | #297 changes hand(), confirm() and wait(), not only offer() | VALID (linux-pc plan, Affected files and step 4) | Conflicts bullet for #297 rewritten |
| F4 | Claude B4 | `skills/bootstrap-project/references/contracts.md` names the lost message and the 404 meaning | VALID (contracts.md, "A remote part" and "Messages of the test workers") | Step 15, Affected files, Breaking changes |
| F5 | Codex B2, Claude should-fix | A stall of 30 s or more still makes the wrapper put the part in the line | PARTIALLY VALID: true, but a longer wrapper wait is a worse default; the plan now states the scope and the cancel path | Decision "A dashboard stall of 30 s or more…", owner-question text corrected |
| F6 | Codex B3, Claude should-fix | The worker test imports a dashboard feature file | VALID (apps/dashboard/AGENTS.md: code outside a feature does not import it) | Timing-rule test moved to book.test.mjs, which imports worker.mjs |
| F7 | Claude should-fix | Existing asserts that change are not listed | VALID | Breaking changes lists the tests |
| F8 | Claude should-fix | A re-queued job waits for the end of a newer live poll | VALID | Step 3 hands it at once; book test |
| F9 | Claude should-fix | cancel() after a lost read overwrites the reason; the reason must be set before end() | VALID | Step 3; book test |
| F10 | Claude should-fix | The worker fake coordinator has no never-answer mode | VALID | Worker test bullet names the new mode |
| F11 | Codex should-fix | How to verify lacks the background-and-wait procedure | VALID (AGENTS.md, Commands) | How to verify note |
| F12 | Codex edge case | A duplicate hand to an old worker | VALID | Decision on the dedupe names the old-worker outcome |
| F13 | Codex/Claude note | The log and process-start facts were not checked by the validators | INVALID as a plan defect: they come from this session's commands (server.log grep, ps lstart), named in Root cause | None |

Only Claude found F2, F3, F4, F7–F10. Only Codex found F11 and F12.

## Validation response

Accepted: F1–F12 (F5 partly). Rejected: F13. Plan edited in Context, Decisions taken for the owner, Questions for the owner, Steps 2, 3, 15–18, Affected files, Breaking changes, Tests, How to verify.
