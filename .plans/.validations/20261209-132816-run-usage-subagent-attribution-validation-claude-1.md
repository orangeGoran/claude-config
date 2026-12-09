**Validation round:** 1

## Plan validation: 20261209-132816-run-usage-subagent-attribution.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Commands / allow rules] Two "How to verify" lines use `cmp`, and Step 7 uses `cp .claude/scripts/... skills/...`. Neither command has an allow rule for a headless run. — `.claude/settings.json:5-50` allows `Bash(diff *)` (line 27) and `Bash(cp .plans/*)` (line 28) only. There is no `cmp` or general `cp` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`) and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:326-334`) do not add one either. — The run stops as BLOCKED at Step 7 or at the verify step. — Fix: in Step 7, make the template copies with the Write tool (read the source, write the same text). In How to verify, change both `cmp a b` lines to `diff a b` (allowed by `Bash(diff *)`, exit 1 on a difference).
- [Edge case / wrong data] The new Read markers (`STEP_READS`, and `skill-6-finish` in `SHIP_READS`) fire on any Read of those files, including Reads that do not start a step. This moves tokens into the wrong row. Cases found in the repo:
  - Finish (counted in `ship`) reads `.claude/skills/skill-3-test/SKILL.md` for its browser test again (`.claude/skills/skill-6-finish/SKILL.md:102`). The rest of finish then lands in `test`.
  - The Flaky rule of the ship/final run uses `/skill-3-test` Step 3 item 2a (`.claude/skills/skill-auto-pipeline/SKILL.md:109`). A Read there also moves to `test`.
  - In this repo many plans edit the step skills. The implement session then Reads `.claude/skills/skill-3-test/SKILL.md` or `skill-4-verify/SKILL.md` to edit it and jumps to `test` or `verify › setup`.
  - A second Read of `skill-4-verify/SKILL.md` (for example with an offset) while in `verify › code-review` jumps back to `verify › setup`. Today `markerOf()` switches whenever `name !== s.current.name` (`.claude/scripts/run-usage.mjs:266-273`).
  - Why it matters: the goal of the plan is a correct step table for plans 8 and 9.
  - Fix: a Read marker changes the row only when the session has no step row yet (current is `preflight`), or only forward in the step order (preflight → implement → test → verify › … → ship). A Read of the step that holds the current row (same `verify ›` family) never changes the row. Add a self-test: implement, then a Read of `skill-3-test/SKILL.md` that is not the first marker stays `implement`; `ship`, then a Read of `skill-3-test/SKILL.md` stays `ship`. Keep the `Skill`-call rule as it is.

### Non-blocking concerns

- [Tests] The plan says "Each test fails on today's code" (plan line 101). This is false for **The meta toolUseId wins over the log agent id**: the meta `toolUseId` `toolu-acme-a` is an Agent call, and today `agentRow` already puts it in `implement` (`run-usage.mjs:275,289`). It is a guard test. Suggestion: say so, or make it fail today, for example with the meta id pointing to a `Skill` call.
- [Tests] The loop test fails today only on the warning assert. Both transcripts are already `unattributed` today. State this, so the test-review does not expect more.
- [Steps] Step 8 expects "no `unattributed` row" and "total cost stays 23.07" for the real log. These are not verified: they depend on the transcripts in `~/.claude/projects`, which this review did not read. I confirmed the log link: the run log has `"parent_tool_use_id":"toolu_018tzzTFxsYoNGKAH5X2k6tS","agent_id":"aa335dc9bdaa50470"` and one Read of the `skill-4-verify/SKILL.md` worktree path. Suggestion: when the result differs, write the actual table and the difference in the report instead of failing.
- [Wiring / insights] `apps/dashboard/AGENTS.md` says "a new field in the run log raises LINE_V". The plan adds no ledger field and keeps `LINE_V` with a reason. The reason is correct: `insights.mjs:438` keeps only `v === 1 || v === LINE_V`. But old and new ledger lines then mix two splits on the insights page. Suggestion: name this mix in the changelog `internal` note, so a reader of the insights "unattributed" trend knows the cut date.
- [Steps] Step 4 "the transcript whose toolUseIds holds the id": build a `Map` from tool_use id to transcript once, before the loop. A linear search per level is O(n²) over 300+ transcripts. Not wrong, only slow.
- [Steps] Step 1 inserts the read before line 138. A subagent line inside a compaction segment is skipped earlier (`run-usage.mjs:137`) and gives no `agentParents` entry. Rare. Either move the read above line 137, or say that it is accepted.

### Edge cases the plan should address

- A Read of a step skill that does not start the step (finish browser test, Flaky rule, a plan that edits a step skill, a re-read with offset). See the blocking item.
- Heartbeat lines with `parent_tool_use_id` and no `agent_id` (they exist in the measured log, for example `"elapsed_time_seconds":30,"heartbeat":t…`). Step 1 already needs both strings. Add one such line to the fork self-test so the rule is proven.
- The same `agent_id` on lines with two different parents: the plan says "first value wins". A self-test, or one sentence, would fix the expected behaviour.
- A depth-2 transcript whose parent transcript is in another session folder: the tool_use-id index must cover all transcripts, not only those of the same session.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`parseLog`, `loadSubagents`, `markerOf`, `phaseRows`, `AGENT_TOOLS`, `SHIP_READS`, the four named self-tests, `usageFields()`, the template copies byte-equal today, `insights.test.mjs`, `changelog-validate.mjs`, kind `fixed`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `insights.mjs:23,131-163` and `main()`. No test outside run-usage asserts `unattributed` from transcripts.)
- [x] Wiring & registration matches the code (no new wiring)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine; the Read-marker rule needs the guard of the blocking item)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected (Hard rules line 35)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the made-up ids are fine. The plan quotes a real `toolu_…`/`agent_id` from a run log, which is not a secret.)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`cmp` and the Step 7 `cp` have no rule)

```
Update the plan at .plans/20261209-132816-run-usage-subagent-attribution.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the two `cmp a b` lines in How to verify with `diff a b`. Change Step 7 so that the template copies are made with the Write tool, not `cp`. Neither `cmp` nor a `cp` outside .plans/ has an allow rule (evidence: .claude/settings.json:27-28; .claude/scripts/auto-pipeline.sh:71, 326-334).
2. Limit the new Read markers (STEP_READS and skill-6-finish in SHIP_READS). A Read marker changes the row only when the session has no step row yet (current is preflight), or only forward in the step order. A Read of the step that holds the current row (also the same `verify ›` family) never changes it. The Skill-call rule stays as it is. Add a self-test: a later Read of skill-3-test/SKILL.md in implement stays implement, and in ship stays ship. (evidence: .claude/skills/skill-6-finish/SKILL.md:102 reads skill-3-test/SKILL.md during finish; .claude/skills/skill-auto-pipeline/SKILL.md:109; .claude/scripts/run-usage.mjs:266-273 switches on every marker.)

SHOULD FIX:
1. Correct "Each test fails on today's code": the "meta toolUseId wins" test passes today (an Agent call is already in agentRow), and the loop test fails only on its warning assert (evidence: .claude/scripts/run-usage.mjs:275,289).
2. In Step 8, when the real-log result differs from the expected rows or 23.07, write the actual table and the difference into the report. Do not treat it as a failed check (the transcripts are not verified).
3. In Step 4, build a Map from tool_use id to transcript once, before the transcript loop.
4. In Step 1, read agent_id/parent_tool_use_id before the compaction `continue` (run-usage.mjs:137), or say that subagent lines inside a compaction segment give no link.
5. In the changelog internal note, say that old insights ledger lines keep the old split (no LINE_V change, insights.mjs:438).

ADD THESE EDGE CASES:
- A heartbeat line with parent_tool_use_id and no agent_id gives no link (add one to the fork self-test).
- The same agent_id with two parents: the first wins (state it or test it).
- A depth-2 parent transcript in another session folder: the tool_use-id index covers all transcripts.

Do not change anything the validation did not flag.
```
