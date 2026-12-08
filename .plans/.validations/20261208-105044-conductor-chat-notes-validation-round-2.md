# Validation round 2 — 20261208-105044-conductor-chat-notes

- Claude: ON (`20261208-105044-conductor-chat-notes-validation-claude-2.md`, APPROVE WITH CHANGES; it confirms the round 1 fixes)
- Codex: ON (`20261208-105044-conductor-chat-notes-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 (step a): two small ones, fixed before the validators ran: D9 stood after D10/D11 (order), and Contracts still named only `## Questions` for the template (now the `### Question <n>:` headings). The snapshot `-pre-round-2.md` was taken again after these fixes.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking 1), Claude (should) | The upgrade-chat test `planSessions(proj, slug).addDirs` empty is wrong: ordinary sessions have no `addDirs`, an upgrade with no worktree has `[]` | VALID | D11 and step 7: only the plan-file check (it leaves out upgrade chats); no `addDirs` test; no second `planSessions()` call |
| F2 | Codex (blocking 2) | A failed queue append still writes `events.jsonl` in `addEvents()`, so each retry adds a log line | VALID | `out.needQueue`: D7, Contracts, step 4, step 6; new e2e test for a failed queue append |
| F3 | Codex (blocking 3) | The template text of step 9 does not match the parser (`Needs you` is questions; solved diagnoses are skipped) | VALID | Step 9 text rewritten to match step 1 |
| F4 | Claude (blocking) | The browser test cannot run headless: no rule for the keychain link or `kill`, and a real plan chat needs a real session | VALID | Browser test is `None` (no screen change); the real Claude check is an owner check under After merge; Harness constraints updated |
| F5 | Claude (should) | Security said the browser test checks a compound command; it did not | VALID | Security states the assumption; the owner check tries a compound command |
| F6 | Claude (should) | `$(…)` and backticks under the allow rule are not verified | VALID | Stated as an assumption in Security; the hint already forbids them |
| F7 | Claude (should) | The events-folder test must assert the exact log text and clean up | VALID | Test updated |
| F8 | Claude (should) | `out.queued = 0` before the empty-list early return | VALID | Step 4 |
| F9 | Claude (should) | The flags test title names the lead chat but does not check it | VALID | Test now asserts the lead chat has no rule and no hint |
| F10 | Claude (should) | The first paragraph of "The conductor" in docs lists the events | VALID | Step 10 |
| F11 | Claude (should) | The report headings become a contract | VALID | Step 1 doc comment and one sentence in `apps/dashboard/AGENTS.md` (Affected files) |
| F12 | Claude (edge) | Paused conductor, whitespace-only text, non-string text, unreadable report | VALID | D7 (200 means queued), step 6 and refusal test, watcher test note |
| F13 | Codex (should 1) | The identity check of a throwaway dashboard before a browser test writes | NOT NEEDED | The run has no browser test now (F4) |
| F14 | Codex (should 2) | Keep the real-session check and record its result | VALID | Owner check under After merge says what to report |
| F15 | Codex (edge) | A lost answer after a good queue append: a retry queues again | VALID | D7: at least once, as the queue; the intro already says a repeated line is not a new event |

Only Claude: F4–F12. Only Codex: F2, F3, F13–F15. Both: F1.

## Validation response

Accepted fixes: F1–F12, F14, F15. Not needed: F13. Raised before: 0. No owner decisions needed. Round 2 is the last round (`--max-rounds 2`), so the loop stops here and step e ran.

## Final edits check

- `diff -u` of `-pre-round-2.md` against the plan: each hunk does what its finding asked.
- Citations: `planPost()` (`server.mjs`, 400 `bad request`), `addEvents()` queue try/catch before the `events.jsonl` write, `FENCE_RE` in `parseWaitsFor()`, `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh`: opened again, still right.
- Cross-references: steps 1–11 not renumbered; D1–D11 in order; "step 1", "step 9" still point at the reader and the template.
- Propagation: `addDirs` is gone from steps and tests (only in D11 as the reason why not); `needQueue` is in D7, Contracts, step 4, step 6; "browser test" is no longer named as a check in Security or Harness constraints.
- Fixes made in this check: none needed. Unresolved: none.
