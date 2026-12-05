# Validation round 2: 20261205-203446-chat-subagent-steps.md

- Claude (plan-validator): ON, APPROVE WITH CHANGES (0 blocking, 12 non-blocking) — `-validation-claude-2.md`
- Codex: ON, NEEDS REWORK (3 blocking, 3 should-fix) — `-validation-codex-2.md`
- Regressions from round 1 edits: none. Claude confirmed the three round-1 blocking fixes against the code; the round-1 hunks cite symbols, not lines.

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Two unresolved calls with the same prompt and one file: both can claim it. | VALID | Step 6 (c): exactly one candidate file and exactly one candidate call. Test "Two calls with the same prompt" covers one file, then two. |
| F2 | Codex B2 | A missing `subagents` folder or a file that goes away must give the empty answer. | VALID | Step 6: every read in a `try`; test "No `subagents` folder". |
| F3 | Codex B3 | `subPaint()` repaints only `.csub`, so the `· N steps` count in the summary does not move. | VALID | Steps 10 and 11: a `.csubn` span that `subPaint()` updates; harness test with 4 then 6 rows. |
| F4 | Codex NB | The prompt scan reads every file on every poll. | VALID | Step 5: `subFirst` cache of complete first lines; `toolUseId` (F6) links most files before any scan. |
| F5 | Codex NB | `SUB_KEPT` named, `TRANSCRIPTS_KEPT` used. | VALID | Step 1: `SUB_KEPT = 12` and a `kept` argument; Breaking changes updated. |
| F6 | Claude NB | `.meta.json` of an Agent subagent has `toolUseId` (the Agent call id) and `finished: true`. | VALID | Checked on one Agent and one forked-skill meta file. Step 6 (b) link, `finished` ends `running`; Context; browser test checks `toolUseId` while it runs; two tests. |
| F7 | Claude NB | A background agent whose notification never arrives stays `running…` for ever. | VALID | `finished` in the meta (F6) ends it. |
| F8 | Claude NB | `.ctool` font and colour leak into nested answer text. | VALID | Step 13 reset. |
| F9 | Claude NB | `subPaint()` skips `CUR_ISSUES` and the code block Copy wrap. | VALID | Step 9 uses `chatItemHtml()`; step 11 adds `wrapCodeCopy()`. |
| F10 | Claude NB | The `.csub` block must always be written so `subPaint()` finds it. | VALID | Step 10 "always add". |
| F11 | Claude NB | `tid` not escaped in `data-sub` and in the selector. | VALID | Step 10 `escA()`, step 11 `CSS.escape()`. |
| F12 | Claude NB | `t.tools.get` can throw when `readTranscript()` gives `{ items: [] }`. | VALID | `readTranscript()` returns `{ items: [] }` when `statSync` fails. Step 6 `t.tools?.get`. |
| F13 | Claude NB | Drop the prompt only when it is the first line. | VALID | Step 4 `t.seenFirst`. |
| F14 | Claude NB | `grep "subagent" docs/plans-dashboard.md` already matches today. | VALID | The History bullet has "Subagent report". How to verify greps the new sentence. |
| F15 | Claude NB | "rule N" of `apps/dashboard/AGENTS.md` are not numbered rules. | VALID | Rules named by their titles. |
| F16 | Claude NB | Test placement and `raw()` definition order. | VALID | Tests section: after `raw()`. |
| F17 | Claude NB | The same notification comes several times. | VALID | The notification test appends it twice. |
| F18 | Codex SF3 | Keep the real browser test as the format check. | VALID | Already in the plan; no change. |

Only Codex found F1–F5. Only Claude found F6–F17.

## Validation response

Accepted 18 findings (F18 needed no change). None rejected, none raised before, no owner decision: all fixes stay inside decision 1B. Sections edited: Context, Contracts, Reference implementation, Affected files, Breaking changes, Steps 1, 4, 5, 6, 9, 10, 11, 13, Tests, Browser test, How to verify.
