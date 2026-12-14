# Validation round 1: 20261214-010017-conductor-quiet-events-and-follow-ups

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | Held reply check sits behind the `pending` guard of `leadFlushOne()` (routes.mjs `if (!Array.isArray(list) || !list.length) continue;`), so it never runs at idle time | VALID | Step 4 rewritten: the held part runs for every slot; e2e test covers an empty pending list |
| F2 | Claude B2 | `wc -l` has no allow rule | VALID | replaced by `grep -c ""` in D11, Step 7, How to verify |
| F3 | Codex B2 | Follow-up store write after the event can fail and lose the record | VALID | Design changed (D5): no store file; the sprint view reads follow-ups from `events.jsonl` (mirror `sprintTimes()`); the event write is the record |
| F4 | Codex B3, Claude S4 | Bare origin `#202` matches the same number in another repo | VALID | D6 and Step 6: the event's project is the origin project; the `sprintView()` `@project` rule; test with two projects |
| F5 | Claude S1 | History and warning folds call `sprintDetailHtml()`; peek does not | VALID | D12, Step 8, Browser test siblings, page test for the history fold |
| F6 | Claude S2 | `.ck-sprint-status` has no gap or font size | VALID | Step 8 mirrors the others list (`.ck-other-h`, `.ck-row`) and `var(--line)` |
| F7 | Claude S3 | Name the pattern for the store | PARTIALLY VALID | no store any more; Reference implementation names `sprintTimes()` and the others list |
| F8 | Claude S5 | Late delivery at 3 s can fire while a follow-up turn starts or before chats reattach | VALID | D3: `LEAD_LATE_MS` (envMs `DASH_LEAD_LATE_MS`, 30 s), age of `heldAt`, quiet time |
| F9 | Claude S6 | Fake claude cannot write background lines | VALID | Step 10 adds markers `bg-task`, `bg-done`, `bg-quiet`; helpers file in Affected files |
| F10 | Claude S7 | Late test needs real wait | VALID | Harness constraints and e2e test: `DASH_LEAD_LATE_MS=1500`, real wait, tick, `until()` |
| F11 | Claude S8 | `routes-watcher-notify.test.mjs` not named | PARTIALLY VALID | `addEvents()` no longer changes (F3); the file gets a queue-filter test |
| F12 | Claude S9, Codex S1 | Conductor cannot read run ticket text | VALID | D8 and intro: a run ticket is listed with `see the ticket` |
| F13 | Claude S10 | `...a` keeps an old `heldReply` | VALID | Step 3 removes the key on purpose |
| F14 | Claude S11 | File count wrong | VALID | D10: 17 files |
| F15 | Claude edge | Late line text | VALID | Step 1: `(late: its background work ended with no final reply)`, unit test |
| F16 | Claude edge | First record wins; 200 cap; liveOnly | VALID | D13; cap gone (D5: 5000-line event file, intended); D12 skips liveOnly |
| F17 | Codex edge | Restart between held and delivery | VALID | covered by D3 (`heldReply` is in the chat file; missing chat counts only after the quiet time) |

Only Codex found F3. Only Claude found F2, F5, F6, F8–F11, F13–F15.

## Validation response

All blocking findings accepted (F1–F4). The design of the follow-up record changed from a new store file to the existing event log, which removes the write failure, the watcher-notify change and the 200 cap. No owner decision needed: each change is a safe engineering choice recorded under Decisions taken for the owner (D3, D5, D6, D12, D13).
