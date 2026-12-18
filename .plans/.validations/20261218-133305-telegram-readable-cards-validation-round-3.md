# Validation round 3: 20261218-133305-telegram-readable-cards

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions of the round 2 edits: none. The Claude validator checked each round 2 hunk against the code (step 5 PR card, step 8a live check, step 9 concurrency, cases j and k); the step references (a)–(l) and step numbers were right.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Run-card text is saved and sent with no redaction | VALID | `rules.mjs` `eventTexts()` puts `e.status` and `e.blocked.reason` in the text; `routes.mjs` `send()` does not redact; `server.mjs` `writeJsonFile` default mode | Step 7: `redactFull()` on each card before save or send; case (n) |
| F2 | Codex (blocking) | Held entries leave the file before the conductor send ends: a crash loses them | VALID | old step 9 kept them only in a local list | Step 9: `sending` mark in the file, remove after the result; step 8a skips a fresh mark and releases a stale one; case (m) |
| F3 | Codex (blocking) | Two dashboard processes can write the rules file at once | INVALID (out of scope, pre-existing) | `routes.mjs` `POST /api/notify` and `onTick()` already read-modify-write the same file today; the held entries are written only by the watcher and conductor owner, the same server | Context: a "Not in scope" line with the reason |
| F4 | Codex (blocking) + Claude | No mute check on the overflow release and the failed-send release | VALID | old steps 7 and 9 | Steps 7 and 9 check `ctx.mutedNow(entry.project)`; cases (k) and (o) |
| F5 | Codex | The harness note says a live conductor needs a real `claude` | VALID | `conductor-helpers.mjs` has a fake `claude` | Harness constraints rewritten with the real reason |
| F6 | Codex | Say the practical 3500 cap | VALID | step 2 | Step 2 and step 14 docs |
| F7 | Claude | The cut counts code points; Telegram counts UTF-16 units | VALID | step 2 used `Array.from` | Step 2 uses `String.length` with no split surrogate pair; emoji test checks ≤ 4096 units |
| F8 | Claude | An async `onConductorAsk()` can give an unhandled rejection | VALID | `conductor/routes.mjs` `conductorAsk()` has a sync try/catch only | Step 9: a promise that never rejects, returned for tests |
| F9 | Claude | Case (l) cannot fail with a small hold time | VALID | step 12 default small | Case (l) uses a large hold time |
| F10 | Claude | The hold test's counts get a quota card; it needs its own fake server and env cleanup | VALID | `rules.test.mjs` fake usage gives 85 % | Step 12: no usage windows, own fake server, delete the env in `finally` |
| F11 | Claude | The second e2e test must start its own server | VALID | the shared main server has no `DASH_TELEGRAM_API` | Step 13 |
| F12 | Claude | `DASH_TELEGRAM_HOLD_MS` needs a row in the env table | VALID | `docs/plans-dashboard.md` environment table | Step 14 and Affected files |
| F13 | Claude (edge) | After a restart a not-yet-attached conductor releases a held card early | VALID (accepted behaviour) | — | Step 8 says so |

Only Codex found F1, F2, F3, F5, F6. Only Claude found F7–F13. Both found F4.

## Validation response

Accepted and applied: F1, F2, F4–F13. Rejected: F3 (pre-existing between-process write of the rules file, out of scope; written into Context). No owner decision needed.
