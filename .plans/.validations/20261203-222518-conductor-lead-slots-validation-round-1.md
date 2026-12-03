# Validation round 1 — 20261203-222518-conductor-lead-slots

- Claude: ON (`20261203-222518-conductor-lead-slots-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261203-222518-conductor-lead-slots-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)
- Raw report edit: the Claude report repeated a real customer name that the first plan draft used as a sprint name. The public-repo hard rule of `AGENTS.md` wins over "never edit a raw report": the name is replaced with `[client name redacted]` in that report; no other text changed. The plan now uses the made-up sprint `spring`.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex (blocking 3) | The sprint Open lead button has no slot; `ckChat` as an object breaks the paint key and the "shows beside" line | VALID | `page/app.js` `sprintNextHtml()`, `renderChecklist()` | D6: default slot `lead`, paint key, line, exists-check, header pill; step 10; Affected files; page test |
| F2 | Codex (blocking 1), Claude (edge) | Two requests can take one slot while a chat closes | VALID | `chatMessage()` awaits a closing chat | D2: `leadSlotBusy` reservation, closing is not free; test |
| F3 | Codex (blocking 2) | A reused slot overwrites a reply not yet read | VALID | `lastReply` per slot; events hold 1,000 characters | D2: a slot is free only after `readAt`; D3 reworded; step 8 sets `readAt`; test |
| F4 | Claude | Existing tests that break are not listed; busy-lead text wrong | VALID | `conductor.test.mjs` `sent` outputs, intro compare; `dashboard.test.mjs` checklist harness | Breaking changes; steps 11–12 |
| F5 | Claude | 3e calls `leadIntro(proj)` with no slot | VALID | 3e D17 | D12 default slot |
| F6 | Claude | Missing texts and labels | VALID | — | D2 texts, D6 labels |
| F7 | Claude | "cost" is not in decision 2A | VALID | owner decision 2A | removed from D8 |
| F8 | Claude | The example says the lead validates again; no rule says so | VALID | — | example line changed |
| F9 | Claude | Parent plan must record 1A, 2A and change "one lead chat per repo" | VALID | parent Goal | step 14 |
| F10 | Claude | `dash lead` should take 1 | VALID | — | D5, test |
| F11 | Claude | A real customer name as the sprint name | VALID | public repo rule | example renamed |
| F12 | Claude | Stub claude shares control files per folder | VALID | `conductor.test.mjs` stub | test notes |
| F13 | Claude (edge) | Slot 1 name in events | VALID | — | D12, intro step 4 |
| F14 | Codex | Restart test claims no repeat; delivery is at least once | VALID | 3b D10, `leadFlushOne()` | D13, test wording |
| F15 | Codex | Browser baseline on port 4899 | VALID | — | marked observational |

Only Claude found F4–F13. Only Codex found F3, F14, F15.

## Validation response

All findings fixed. No owner decision is needed.
