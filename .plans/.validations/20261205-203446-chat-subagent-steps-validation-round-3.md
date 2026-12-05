# Validation round 3: 20261205-203446-chat-subagent-steps.md

- Claude (plan-validator): ON, APPROVE WITH CHANGES (0 blocking, 5 should-fix, 2 edge cases) — `-validation-claude-3.md`
- Codex: ON, NEEDS REWORK (2 blocking) — `-validation-codex-3.md`
- Regressions from round 2 edits: none. Step references, section names and the `SUB_KEPT`/`kept` argument agree across Steps, Reference implementation, Affected files and Breaking changes.

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | A call already linked by `toolUseId` in a meta file still counts as an unresolved candidate call. | VALID | Step 6 (c): a call that a meta file names is not a candidate. Test "Two calls with the same prompt, one linked by the meta". |
| F2 | Codex B2 | An opened row with no file yet gets `running: false` and the timer stops. | VALID | Step 12: the timer also asks rows with `agent: null` up to 12 times. Test "A file that appears late". |
| F3 | Claude SF1 | Context still said `toolUseId` at the start was not checked. | VALID | Checked in this session: the meta file of a running background subagent had `toolUseId` and no `finished`; after it ended, `finished: true` was added. Context updated. |
| F4 | Claude SF2 | After Refresh, `c.subs` is empty while `c.open` keeps the row open; a `toggle` event is not sure to fire. | VALID | `chatLoadEnd()` 'init' path. Step 12: load open rows with no cache entry at the end of `chatLoadEnd()`. Browser test step. |
| F5 | Claude SF3 | Page test: name the cut and the globals. | VALID | All named globals exist in `page/app.js` (`grep` of their declarations). Tests section. |
| F6 | Claude SF4 | Header says only `done`, also for a failed agent. | VALID | Contracts `end` field; step 6, step 9; test "A failed agent". |
| F7 | Claude SF5 | Open calls left in the shared `demo/demo-plan` transcript can affect later tests. | VALID | Tests section: `before` offset and closing result lines. |
| F8 | Claude edge | A killed chat process leaves a background agent "running" for ever. | VALID | Step 6: `running: false` when the chat has no live process (`chats.get(...)`); test "No live chat ends it". |
| F9 | Claude edge | Older transcripts name the call `Task`. | VALID | Steps 2, 3, 6 accept `Task`; Context; test. |
| F10 | Codex NB | Format claims not verified in a read-only review. | VALID | Claude checked them on real files this round; the browser test stays. No change. |

Only Codex found F1, F2. Only Claude found F3–F9.

## Validation response

Accepted 10 findings (F10 needed no change). None rejected, none raised before, no owner decision. Sections edited: Context, Contracts, Steps 2, 3, 6, 9, 12, Tests, Browser test.
