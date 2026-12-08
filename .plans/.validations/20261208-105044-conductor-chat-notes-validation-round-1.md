# Validation round 1 — 20261208-105044-conductor-chat-notes

- Claude: ON (`20261208-105044-conductor-chat-notes-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261208-105044-conductor-chat-notes-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex (blocking 1) | `reportBrief()` reads list lines of `## Questions`, but real reports write each question as `### Question <n>:` (pipeline-finish-step report) or `## Question <n>:` (run-slot-wait-and-hold report); the list lines are example steps and options | VALID | New D10; step 1 takes the `Question <n>:` heading titles, list lines only without such headings; example, unit tests (both real forms), watcher test, template step 9 and docs step 10 updated |
| F2 | Codex (blocking 2) | Generic projects keep their report under `stateDir`; read the report by project type | INVALID | The outcome block runs only for `proj.hasPipeline` (`server.mjs`, `if (proj.hasPipeline) { next.outcomes = …; events.push(...outcomeEvents(…)) }`), so a generic project gives no `run-outcome` event. Step 5 now says so |
| F3 | Codex (blocking 3) | The route must use `planPost()` (apps/dashboard/AGENTS.md) | VALID | Step 6 uses `planPost()`; `conductorTell(proj, b)`; refusal codes in Endpoint access and tests reconciled (400 `bad request`) |
| F4 | Codex (blocking 4), Claude (should 8) | A throw of the `events.jsonl` write after the queue append gives 500 and a retry duplicates the note | VALID | D7, Contracts, step 4 and step 6: `addEvents(proj, list, out)` sets `out.queued` right after the queue append; `out.queued === 1` is success; new e2e test |
| F5 | Codex (blocking 5) | The browser-test server command has no allow rule | PARTIALLY VALID | `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` exists in `RUN_EXTRA_ALLOW`; the plan's `under a throwaway HOME` was unclear. The command now starts with `DASH_PORT=` and names the rule |
| F6 | Claude (should 1) | Watcher fixture: `NEEDS DECISION` alone maps to `running` in `outcomeOf()`; the test must write `- **Outcome**: needs-you` | VALID | Watcher test updated |
| F7 | Claude (should 2) | A plan chat starts only with a session; name `mpRepo(name, slugs).wt(slug)` | VALID | Plan chat flags test updated |
| F8 | Claude (should 3) | Docs step lacks the `dash tell` row of the dash command table | VALID | Step 10 updated |
| F9 | Claude (should 4) | "Nothing else of dash.mjs" is not true when the repo's own settings allow dash.mjs | VALID | Goal and Security reworded |
| F10 | Claude (should 5) | `needs-you` also covers good stops; a status change with the same outcome repeats the brief | VALID | D8: brief only when `outcome !== previous`; good stops intended; watcher test checks the repeat |
| F11 | Claude (should 6) | The `addEvents()` consumer grep covers only `server.mjs` | VALID | Contracts grep now `apps/dashboard` with fleet and sprints routes |
| F12 | Claude (should 7) | Open plan chats get the rule only at their next start | VALID | Step 7 and After merge |
| F13 | Claude (edge) | Upgrade chat gets the rule; quotes/`$`/backtick in text; space in DASH_REPO; conductor off race | VALID | New D11 (no rule for upgrade chats or missing plans); Security bullets; hint text names the characters |
| F14 | Codex (should 1) | The bare `dash tell` verify command exits 2 on purpose | VALID | Removed from How to verify; the e2e bad-arguments test checks it |
| F15 | Codex (should 2) | Assert JSON fields in `events.jsonl` and the line in the batch | VALID | e2e test updated |
| F16 | Codex (edge) | `~~~` fences | VALID | Step 1 and unit test |

Only Claude: F6–F13. Only Codex: F2, F3, F5, F14–F16. Both: F1, F4.

## Validation response

Accepted fixes: F1, F3, F4, F5 (partly), F6–F16. Rejected: F2 (generic projects give no `run-outcome` events). No owner decisions needed. Blocking fixes were applied, so round 2 runs.
