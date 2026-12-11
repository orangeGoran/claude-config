# Plan: run-usage.mjs matches the unattributed subagent cost to its step

- **Base**: main
- **Parent**: .plans/20261208-161147-pipeline-diet-3-parent.md
- **Tickets**: orangegoran/claude-config#111
- **Sprint**: pipeline-diet-3

## Goal

`run-usage.mjs` puts each subagent transcript into the row of the step that started it, and each fresh step session into its own step row. The `unattributed` row keeps only a transcript that has no parent in the log. Plans 8 and 9 of the parent plan are measured with this step table (parent plan, item 10 and **Measurement**).

## Context

- Parent plan sections: **Plans** item 10, **Measurement**, **Findings: Claude use and Codex (2026-12-09)** (`unattributed` 12% of the pipeline cost of 7 days).
- Measured causes (this session, on the run logs of the main checkout `.plans/auto-runs/` and the transcripts in `~/.claude/projects`):
  1. **A forked skill has no `toolUseId` in its meta file.** `/code-review` runs as a forked skill (the Skill result says `Skill "code-review" completed (forked execution)`). Its transcript `agent-<id>.meta.json` has no `toolUseId`, so `loadSubagents()` gives `toolUseId: null` and `phaseRows()` puts it into `unattributed`. Over the 2026-12-02 – 2026-12-09 logs: 31.0M of 46.9M weighted subagent tokens are such transcripts (all `agentType: general-purpose`, spawn depth 1); a time-window check matched 42 of 42 of them to a `Skill` call of `code-review`. Command: a `node -e` scan of every `.plans/auto-runs/202612*.log`, its session folders and their meta files.
  2. **The stream log names the parent of every subagent.** Each subagent line of the run log has `parent_tool_use_id` and `agent_id` (example: run `20261209-024005-compaction-inside-a-step`, `"parent_tool_use_id":"toolu_018tzzTFxsYoNGKAH5X2k6tS","agent_id":"aa335dc9bdaa50470"`; the transcript is `agent-aa335dc9bdaa50470.jsonl`; `toolu_018tzz…` is the `Skill` call of `code-review`). Over all November and December logs: 340 transcripts; 128 have no meta `toolUseId` and get their parent from the log `agent_id`; 209 have both and they never differ; 3 have neither a log `agent_id` nor a main-session tool_use (they stay `unattributed`). `parseLog()` skips these lines today and keeps nothing of them.
  3. **`phaseRows()` keeps the row only of `Agent` and `Task` calls** (`AGENT_TOOLS`). A `Skill` call id is not in `agentRow`, so even a known parent id of a forked skill finds no row.
  4. **A fresh step session reads its skill with Read, and Read is no step marker.** In the verify session of run `20261209-024005-compaction-inside-a-step` (session `06287a26…`), the first marker-like call is a Read of `.claude/skills/skill-4-verify/SKILL.md`; `markerOf()` knows only `SHIP_READS` for Read. So the whole verify session is `preflight` (12.3M cache read) plus `unattributed` (10.0M cache read), and the `code-review` Skill call starts no row because `current` is not `verify › …`. `run-usage.mjs` on that log shows these two rows only.
- Size today: over 69 run logs of this repo (Nov + Dec), `unattributed` is 88.4M of the weighted tokens (19%), `preflight` 12.6M (3%). Command: a `node --input-type=module -e` loop that runs `parseLog`, `loadSubagents`, `phaseRows` and `weightOf` of `run-usage.mjs` on each `.plans/auto-runs/202611*.log` and `202612*.log`.
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- Link a transcript to its parent with the log `agent_id` (exact), not with a time window: the log has the link for 337 of 340 transcripts; a time window can match the wrong call when two skills overlap.
- The meta `toolUseId` wins when the meta file has one; the log `agent_id` is the fallback (they never differ in the measured runs, and the meta file is the source the script uses today).
- A Read of `.claude/skills/skill-2-implement/SKILL.md`, `skill-3-test/SKILL.md` or `skill-4-verify/SKILL.md` is a step marker like the `Skill` call of that skill, and a Read of `.claude/skills/skill-6-finish/SKILL.md` starts `ship` (the parent plan counts finish in the ship row), **only while the session is still in its `preflight` row** (the entry read of a fresh step session). Reason: fresh sessions (plan 1) load the step skill with Read, so without it the verify session is one `preflight` row and plans 8 and 9 cannot be measured per step. A later Read of those files is a reference read and changes no row: finish reads `skill-3-test/SKILL.md` for its browser test (`.claude/skills/skill-6-finish/SKILL.md`, the browser-test item), the Flaky rule of `.claude/skills/skill-auto-pipeline/SKILL.md` names `/skill-3-test`, and a plan of this repo can edit a step skill in its implement session. `SHIP_READS` keeps its current rule (any time) and does not get `skill-6-finish`.
- Every parent lookup is scoped to the transcript's session: the log link key is the session id plus the agent id, and the maps of main tool calls (`toolRow`) and of transcript tool calls (`ownerOf`) are keyed by the session id plus the tool_use id. So one session can never take a parent, a row or a step of another session (a subagent folder is per session, and its parent call is in the same session). The first value of a key wins (also for the same tool_use id in two transcripts). A subagent line with a parent id but no `agent_id` (a heartbeat line) gives no link.
- A resumed or fresh session that reads a step skill at its start (still in `preflight`) gets that step's row: that is the wanted result.
- A subagent of a subagent (spawn depth 2) gets the row of its top parent: its parent tool_use id is found in the tool_use ids of the other transcripts, then followed up (at most 5 hops from one transcript to its parent transcript). None was found in the measured runs (all spawn depth 1), so a self-test with made-up files covers it.
- A transcript with no resolved parent (no parent id, a parent id that no main call and no other transcript of its session holds, a loop, or more than 5 hops from one transcript to its parent transcript) keeps the `unattributed` row, and the report gets one warning with the count, so the reader sees that the step split misses it.
- The template copies are made with the Write tool and checked with `diff` (allow rule `Bash(diff *)` in `.claude/settings.json`): `cp` outside `.plans/` and `cmp` have no allow rule for a headless run.
- The insights ledger (`apps/dashboard/insights.mjs`) is not re-parsed: old ledger lines keep their old split; new runs and changed logs get the new split. Reason: `runRecord()` reuses the usage fields when the log size and time are the same, and a `LINE_V` change also changes which lines `insightsRuns()` keeps; a rebuild of the old lines is a change of its own. The `run-usage.mjs` CLI (the measurement tool of the parent plan) gives the new split for every old log at once.

## Hard rules

- Restart after dashboard changes: `apps/dashboard/insights.mjs` imports `run-usage.mjs`, so after the merge the owner runs `npm run restart`. The run report lists it under Open items (a worktree run does not restart), next to the note that the Insights page shows old-split and new-split runs side by side until the old runs age out.
- No npm dependencies: only Node built-ins, as today.
- Public repo: no private data: the self-tests use made-up ids (`sess-acme-1`, `toolu-acme-…`, `agent-acme-…`); the plan names no home path.
- Global rules affect every project: not touched (no root CLAUDE.md or `skills/` text change; the template copy of the script changes, which is the bootstrap core script of every repo, and stays generic).
- Never stop processes by name: not touched (no process is started or stopped).
- Tests for logic changes: new self-tests in `.claude/scripts/run-usage.selftest.mjs` (and its template copy), run by `npm test` through `test/bootstrap-project.test.mjs` and directly.
- Docs: current state only: the doc comments of the changed functions describe the new rule; no doc file names `unattributed` today (`grep -rn unattributed --include=*.md` outside `.plans/` finds nothing).

## Contracts

None. The output table keeps its rows and columns; only the row a token lands in changes.

## Reference implementation

- Closest existing pattern: the subagent join by `toolUseId` in `loadSubagents()` and `phaseRows()` of `.claude/scripts/run-usage.mjs`, and its tests `a transcript joins its Agent call by toolUseId; one without a meta file is unattributed`, `a meta file without toolUseId puts its transcript in unattributed`, `a subagent line in the main log counts once, from its transcript`, `a Read of changelog-entry starts ship; code-review outside verify starts no row` in `.claude/scripts/run-usage.selftest.mjs`.
- Files read end to end: `.claude/scripts/run-usage.mjs`; the helpers and the tests named above of `.claude/scripts/run-usage.selftest.mjs`; `usageFields()` and the ledger code of `apps/dashboard/insights.mjs`.
- Mirror:
  - `SHIP_READS` (Read → `ship`) → `ENTRY_READS` (Read of a step skill or of `skill-6-finish` → its row, only from `preflight`), checked in `markerOf()` next to `SHIP_READS`.
  - meta `toolUseId` in `loadSubagents()` → also `agentId` from the file name `agent-<id>.jsonl` and `toolUseIds` (the tool_use ids of its assistant messages).
  - `agentRow` of `Agent`/`Task` ids → `toolRow` of every main-session tool_use id.
- Deviations: `parseLog()` now reads two fields of the subagent lines it skips (`session_id` + `agent_id` → `parent_tool_use_id` into `agentParents`); it still adds no event and no tokens for them — the transcript stays the only token source of a subagent. A Read marker of a step skill counts only from `preflight`, unlike `SHIP_READS` — reason in **Decisions taken for the owner**.

## Affected files

- `.claude/scripts/run-usage.mjs` — modified: `parseLog()` returns `agentParents`; `loadSubagents()` returns `agentId` and `toolUseIds` per transcript; `markerOf()` reads `ENTRY_READS` (step skills and `skill-6-finish`, only from `preflight`); `phaseRows()` keeps the row of every main tool_use id (keyed by session id + tool id), resolves a transcript's parent in its own session (meta, then log, then a parent transcript, at most 5 hops) and warns with the count of transcripts without a resolved parent; header comment and doc comments.
- `.claude/scripts/run-usage.selftest.mjs` — modified: new self-tests (see **Tests**); the test `a meta file without toolUseId puts its transcript in unattributed` keeps its meaning (no log link either).
- `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs` — modified: the same file as `.claude/scripts/run-usage.mjs` (byte for byte today: `git diff --no-index --stat` shows 0 changes).
- `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.selftest.mjs` — modified: the same file as `.claude/scripts/run-usage.selftest.mjs`.
- `changelog.d/20261209-run-usage-subagent-attribution.yaml` — new: the changelog entry (`audience: internal`, `scope: run-usage`).

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The exported functions keep their names and arguments: `apps/dashboard/insights.mjs` → `usageFields()` calls `parseLog(text)`, `loadSubagents(sessionIds, dir)`, `phaseRows(parsed, subagents)` and `applyCosts(parsed, report)` and gets the new split with no change.

## Breaking changes

- `parseLog()` return value: one new key `agentParents` (a `Map`); consumers `main()` and `insights.mjs` `usageFields()` read other keys only. Not breaking.
- `loadSubagents()` transcript objects: new keys `agentId`, `toolUseIds`; consumers `phaseRows()` only. Not breaking.
- `phaseRows()`: same signature and return shape; tokens move from `unattributed` and `preflight` to step rows. Consumers: `main()`, `insights.mjs` `usageFields()` (the `phases` field of new ledger lines). The insights page shows smaller `unattributed` costs for new runs. Not a contract break.

## Steps

1. In `.claude/scripts/run-usage.mjs` → `parseLog()`: right after the check `if (!o || typeof o !== 'object') { unparsable++; continue; }` (before the compaction handling, so a subagent line inside a compaction segment also gives its link), when `o.session_id`, `o.agent_id` and `o.parent_tool_use_id` are non-empty strings, set `agentParents.set(o.session_id + '\u0000' + o.agent_id, o.parent_tool_use_id)` unless the key is already there (a `Map` made at the top; the first value wins); a line without `agent_id` gives no link. Return `agentParents` with the other keys. Update the doc comment (a subagent line gives only its agent link).
2. In `loadSubagents()`: take `agentId` from the file name (`agent-<id>.jsonl` → `<id>`), and collect `toolUseIds` (the `id` of each `tool_use` block in the `message.content` of its assistant lines, a `Set` turned into an array). Push `{ sessionId, file, agentId, toolUseId, toolUseIds, messages }`. Update the doc comment.
3. Add `ENTRY_READS = { 'skill-2-implement': 'implement', 'skill-3-test': 'test', 'skill-4-verify': 'verify › setup', 'skill-6-finish': 'ship' }` and a rule in `markerOf()`: when `current === 'preflight'` and the Read `file_path` is `.claude/skills/<name>/SKILL.md` or ends with `/.claude/skills/<name>/SKILL.md`, return that row. In any other row such a Read returns null (a reference read). `SHIP_READS` does not change.
4. In `phaseRows()`: rename `agentRow` to `toolRow`, key it by `ev.sid + '\u0000' + tu.id`, and set it for every main-session tool_use with a string id (drop the `AGENT_TOOLS` check there; `AGENT_TOOLS` has no other user in `run-usage.mjs`, so remove the constant). Before the transcript loop, build once `ownerOf` (a `Map` of `t.sessionId + '\u0000' + id` for each id in a transcript's `toolUseIds` → that transcript; the first transcript of a key wins). Add `parentOf(t)`: `t.toolUseId ?? parsed.agentParents?.get(t.sessionId + '\u0000' + t.agentId) ?? null`. Add `rowFor(t)`: put `t` into a `seen` set, then walk — `key = cur.sessionId + '\u0000' + parentOf(cur)`; `toolRow.get(key)` found → that row; else `ownerOf.get(key)` → the next transcript (a hop); stop with null after 5 hops (so a chain of 6 transcripts under one main call resolves, the 7th does not), at a transcript in `seen` (a loop, also a self-loop), or at a parent id that nobody holds. In the transcript loop use `rowFor(t)`; null → `unattributed` as today, and count it. After the loop, a count > 0 adds the warning `<n> subagent transcripts have no resolved parent call (no parent, a loop or more than 5 hops): unattributed`. Update the doc comment (`parsed.agentParents` may be missing: a caller with an old parsed object still works).
5. Update the header comment of `run-usage.mjs`: a subagent counts in the row of the call that started it (Agent, Task or a forked Skill), a subagent of a subagent in the row of its top parent, and `unattributed` holds only transcripts without a parent.
6. Add the self-tests of **Tests** to `.claude/scripts/run-usage.selftest.mjs` (a helper `subLine({ agentId, parent, sid = S1, min = null })` that makes a subagent stream line with `session_id`, `parent_tool_use_id` and, when `agentId` is given, `agent_id`). Run `node --test .claude/scripts/run-usage.selftest.mjs`.
7. Make the template copies the same files: write the full text of `.claude/scripts/run-usage.mjs` to `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs` with the Write tool, and the same for `run-usage.selftest.mjs`. Check with the two `diff` lines of **How to verify** (no output, exit 0).
8. Evidence on a real log (not a gate): run `node .claude/scripts/run-usage.mjs <runs dir>/20261209-024005-compaction-inside-a-step.log`, where `<runs dir>` is the folder of the run's `--report` path (the main checkout's `.plans/auto-runs/`, which the run may read). Expected: session `06287a26-…` shows `verify › setup`, `verify › code-review` and `verify › test-review` and no `unattributed` row, and the total cost line stays `total cost: 23.07`. Write the table into the run report. When the log or its transcripts are not there, or the run cannot read them, write a Timeline note and go on; when the rows differ, write the real table and the difference into the report (the self-tests are the gate).
9. Add `changelog.d/20261209-run-usage-subagent-attribution.yaml` with `/changelog-entry` (`kind: fixed`, `audience: internal`, `scope: run-usage`). Its `internal` note says that the insights ledger keeps the old split for old lines and gets the new split for new or changed run logs.

## Tests

### Unit tests

All in `.claude/scripts/run-usage.selftest.mjs` (and its template copy), with made-up ids:

- **A forked skill joins by the log agent id.** A main line with `skill('skill-4-verify')` then `skill('code-review', 'toolu-acme-cr')`; a subagent stream line `{ parent_tool_use_id: 'toolu-acme-cr', agent_id: 'acme-fork-1' }`; transcript `agent-acme-fork-1` with meta `{ agentType: 'general-purpose' }` (no `toolUseId`) and `out: 30`. Asserts `verify › code-review` output 30 and no `unattributed` row. Fails without steps 1, 2 and 4 (it lands in `unattributed`).
- **The meta toolUseId wins over the log agent id** (a guard: it passes on today's code too, and fails when the new fallback is put before the meta value). Meta `toolUseId: 'toolu-acme-a'` (an Agent call in `implement`), log line with `agent_id` of the same transcript and parent `toolu-acme-b` (an Agent call in `test`). Asserts the tokens in `implement`.
- **The log link is scoped to its session.** The main log has lines of S1 and of S2 (an `init` and one `asst` each, so `loadSubagents()` reads both folders). S1 and S2 each have a transcript `agent-acme-same` with no meta `toolUseId`; the log links S1's (`subLine({ agentId: 'acme-same', parent: 'toolu-acme-cr', sid: S1 })`) to a `code-review` Skill call in S1 and has no link line for S2's. Asserts S1's tokens in `verify › code-review` and S2's in `unattributed` of S2.
- **A tool id of another session is no parent.** S2's transcript has meta `toolUseId: 'toolu-acme-x'`; `toolu-acme-x` is an Agent call of S1 only, and it is also a tool_use in an S1 transcript. Asserts S2's tokens in `unattributed` of S2, not in an S1 row.
- **A heartbeat line gives no link.** A subagent stream line with `parent_tool_use_id` and no `agent_id` (`subLine({ parent: 'toolu-acme-cr' })`), and a transcript with no meta `toolUseId`: its tokens stay in `unattributed`, and the warning names `1 subagent transcripts have no resolved parent call` (the warning assert fails on today's code).
- **A self-loop stops.** A transcript whose meta `toolUseId` is one of its own tool_use ids: `unattributed`, counted in the warning.
- **The same tool id in two transcripts: the first wins.** Transcripts A (`agent-acme-a`, parent: an Agent call in `implement`) and B (`agent-acme-b`, parent: an Agent call in `test`) both hold the tool_use `toolu-acme-dup`; transcript C has meta `toolUseId: 'toolu-acme-dup'`. Asserts C's tokens in `implement` (A comes first in the sorted file names).
- **A subagent of a subagent goes to its top parent.** Transcript A (parent: an Agent call in `test`) has an assistant line with a tool_use `toolu-acme-inner`; transcript B has meta `toolUseId: 'toolu-acme-inner'`. Asserts B's tokens in `test`, no `unattributed` row.
- **A loop of parents stops.** Transcript A's parent is a tool_use of B, B's parent a tool_use of A; asserts both in `unattributed`, the warning with `2 subagent transcripts have no resolved parent call`, and the call returns.
- **A chain longer than 5 hops stops.** Seven transcripts T1–T7, T1 with a main Agent call as parent and each next one with a tool_use of the one before as parent: T1–T6 resolve (T6 is 5 hops from T1), T7 is in `unattributed` and counted in the warning.
- **A transcript without any parent stays unattributed, with the warning.** Existing test `a meta file without toolUseId puts its transcript in unattributed` gets one more assert: the warning text with `1 subagent transcripts have no resolved parent call`.
- **A Read of a step skill is an entry marker only.** Session S1: Read of `/tmp/wt/.claude/skills/skill-4-verify/SKILL.md` (input 1), `skill('code-review')` (input 2), Read of `/tmp/wt/.claude/skills/skill-4-verify/SKILL.md` again (input 4). Session S2: Read of `/tmp/wt/.claude/skills/skill-6-finish/SKILL.md` (input 8), Read of `/tmp/wt/.claude/skills/skill-3-test/SKILL.md` (input 16). Every path matches the `ENTRY_READS` rule, so only the preflight guard keeps the later Reads from a row change. Asserts in S1 `verify › setup` 1 and `verify › code-review` 6 (the second Read stays in code-review); in S2 `ship` 24 and no `test` row (finish reads the test skill for its browser test).
- **The CLI on a log with a fork prints no unattributed row.** `runCli` on a temp log + `--projects-dir` with the fork transcript of the first case: exit 0, output has `| verify › code-review |` and no `| unattributed |` line.

All tests but the guard test fail on today's code: `parseLog()` reads no `agent_id`, `phaseRows()` keeps only `Agent`/`Task` ids and keys them without a session, `markerOf()` has no Read rule for step skills, and no warning names unresolved transcripts (the heartbeat, self-loop, loop and chain tests fail on their warning assert; the cross-session test fails because today's `agentRow` joins by the tool id alone).

### End-to-end tests

None: the project has no HTTP API change and no end-to-end harness ("Test (end to end)" is not available yet). `test/bootstrap-project.test.mjs` runs the template self-test in a rendered repo, so the template copy is covered.

### Harness constraints

None. The self-tests write made-up logs and transcripts to a temp folder.

### AI output

None.

## Browser test

None — no screen changes. The insights page shows the `phases` costs of the ledger, but its code does not change; only the numbers of new runs change.

## How to verify

```bash
node --test .claude/scripts/run-usage.selftest.mjs
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.selftest.mjs
diff .claude/scripts/run-usage.mjs skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs
diff .claude/scripts/run-usage.selftest.mjs skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.selftest.mjs
node --test --test-name-pattern "run-usage" test/bootstrap-project.test.mjs
node --test apps/dashboard/test/insights.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
