# Validation round 2: 20261214-010017-conductor-quiet-events-and-follow-ups

- Claude: ON (APPROVE WITH CHANGES, no blocking issue) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (citations of the rewrite checked: `leadFlushOne()` guard, `sprintTimes()`, the others list, `envFor()`)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Late lookup `chats.get(lp.name + '/' + slug)` misses the `lead:` prefix | INVALID | `leadChatProj()` (`features/checklist/routes.mjs`) gives `name: 'lead:' + p.name`, and `leadSlotWhy()` uses the same key; Step 4 now says so |
| F2 | Codex B2 | Run events are saved after `saveWatch()`: not at least once | PARTIALLY VALID | the claim in D5 was wrong; D5 now states today's watcher rule ("state, then events", step 7 of `watcher.mjs`), which the plan does not change and which the conductor delivery of run tickets has today. No retry: it would break the documented rule; no owner decision, no new loss |
| F3 | Codex B3 | No watcher-level test of origin and sprint | VALID | extends the existing run-ticket test of `watcher-watcher.test.mjs` (it writes `ticket opened:` lines) |
| F4 | Codex B4 | `grep -c` checks have the wrong exit codes | VALID | removed; the old sentence is a `leadIntroText` test assertion, the 800-line limit a `routes-sprints.test.mjs` assertion |
| F5 | Codex S1 | `routes/project-runs.mjs` path | INVALID | `ls apps/dashboard/routes/project-runs.mjs` finds it |
| F6 | Codex S2 | changelog validate command | VALID | Step 12 and How to verify |
| F7 | Claude S1 | A task id that never clears blocks the late delivery forever | VALID | D3 and Step 4: `DASH_LEAD_HOLD_MAX_MS` (30 min) delivers when not in a turn and no permission card; e2e test |
| F8 | Claude S2 | Test server cannot get `DASH_LEAD_LATE_MS` | VALID | Step 10: `envFor()` defaults |
| F9 | Claude S3 | D2 has no test | VALID | pure `leadBetween()` and its unit test |
| F10 | Claude S4 | Fake claude reads markers only in a turn | VALID | Step 10: a process-level interval |
| F11 | Claude S5 | Reader parses every line | VALID | Step 6: only lines with `"tickets"` |
| F12 | Claude S6 | Bare origin matches a repo-named sprint ticket | VALID | D6: a bare origin gets the origin project's repo at event time; strict match table; tests |
| F13 | Claude S7 | `envMs` import is new | VALID | Step 4 and wiring say "add the import" |
| F14 | Codex edge | A busy lead past the late time must not get a late event | VALID | e2e "held while the background work runs" |
| F15 | Codex edge | Late event queue write fails after `heldReply` is cleared | PARTIALLY VALID | today's queue guarantee for every event; D3 names it |
| F16 | Claude edge | In-between reply marks the slot unread | INVALID (no change) | the slot is working while `ch.bg` is not empty; the final or late reply replaces `lastReply`, and the conductor reads that one |

Only Codex found F1–F6 (F1 and F5 invalid). Only Claude found F7–F13.

## Validation response

Accepted fixes applied (F3, F4, F6–F14). F2 and F15 are documented as the existing guarantees, with no design change. F1, F5 and F16 rejected with evidence.

## Final edits check

`diff -u` of `-pre-round-2.md` against the plan, read hunk by hunk:

- Citations: `leadChatProj()` in `features/checklist/routes.mjs`, `envFor()` in `conductor-helpers.mjs` (has `...extra` last), the run-ticket test title in `watcher-watcher.test.mjs`, `changelog-validate.mjs` allow rule (`.claude/settings.json`) — all opened again, correct.
- Cross-references: "Step 10" (markers, envFor) is still Step 10 and is named in Step 9, the e2e test intro and Affected files; "Step 5" still the watcher step.
- Propagation: `DASH_LEAD_HOLD_MAX_MS` is in D3, Contracts, Step 4, Step 10, Step 11 (Environment), Tests and Harness constraints; `leadBetween` in Step 1, Step 3, Affected files, Wiring and Tests; the repo-resolved origin in D6, Step 1 (`originRefs(tickets, repo)`), Step 3, Step 5, Step 6 and Tests; the file count of D10 updated to 18.
- Unresolved problems: none.

Lane: full (off: pipeline.fastLane is not set), unchanged.

Status: READY (round 2 edits self-checked).
