**Validation round:** 2

## Plan validation: 20261209-132816-run-usage-subagent-attribution.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in the plan and they hold against the code. I found one headless-permission gap in Step 8, and some smaller points about test strength and wording.

### Blocking issues

- [Commands / headless allow rule] Step 8 finds the main checkout with "the first path of `git worktree list`". No allow rule matches `git worktree list`: it is not in `.claude/settings.json` `permissions.allow` (lines 4-50 have `git status*`, `git diff*`, `git log*`, `git rev-parse*` and others, but no `git worktree*`). It is not in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`), and it is not in the fixed rules of `write_run_settings()` (`auto-pipeline.sh:326-334`). The derived `local_git_rules` (`auto-pipeline.sh:267-276`) give only `git -C <r> merge-base|rev-parse|ls-tree|branch|rev-list|log|show|cat-file|status|diff|ls-files`. Why it breaks: in a headless run, the command gets no permission. Step 8's fallback ("the run cannot read them") covers missing files, but not a refused command. Fix: take the main checkout from the folder of the `--report` path. The pipeline already writes that report to `<main checkout>/.plans/auto-runs/<slug>.md` (`auto-pipeline.sh:323`, and `Read(//<repo>/.plans/auto-runs/**)` at `:333`). Or use `git rev-parse --git-common-dir`, which `Bash(git rev-parse*)` allows. Then call `node .claude/scripts/run-usage.mjs <that dir>/20261209-024005-compaction-inside-a-step.log`, which `Bash(node .claude/scripts/run-usage.mjs *)` (`settings.json:33`) allows.

### Non-blocking concerns

- [Tests / "fail on today's code"] The plan says "All tests but the guard test fail on today's code" (plan line 106). This is not true for **A heartbeat line gives no link** (plan line 98) as written. Today the transcript has no meta `toolUseId`, so it already lands in `unattributed` (`run-usage.mjs:289-291`), and the test passes. The test is also weak against a wrong implementation: a key built from `agent_id: undefined` never matches a real transcript name. Suggestion: either mark it as a second guard test, or make it able to fail. For example, also assert the warning `1 subagent transcripts have no resolved parent call` (that assert fails today). Or put the heartbeat line with parent `toolu-acme-cr` (a `code-review` Skill call) next to a transcript named so that a sloppy key (`sid + '\0' + undefined`) would match.
- [Steps / depth count] Step 4 says "stop with null after 5 levels" and the Decisions say "max 5 levels". The test **A chain longer than 5 levels stops** (plan line 101) expects 7 transcripts where "the first 6 resolve". So T6 resolves with 5 hops from transcript to parent transcript, and T7 does not (6 hops). If an implementer counts parent lookups (T1 = 1 lookup), only T1-T5 resolve and the test fails. Suggestion: write the rule exactly in Step 4, for example "at most 5 hops from a transcript to a parent transcript; the 6th hop gives null". Put the start transcript into the `seen` set, so that a transcript whose parent id is one of its own `toolUseIds` stops as a loop.
- [Tests / fixtures] **The log link is scoped to its session** (plan line 97) needs a line of S2 in the main log (for example `init(S2)` or an S2 assistant line). Without it, `parseLog().sessionIds` has no S2, `loadSubagents()` never reads S2's folder (`run-usage.mjs:164-166`), and `rowsOf(r, S2)` throws at `.rows` of `undefined` (selftest line 56). Also, the helper `subLine({ agentId, parent, min })` (Step 6) must set `session_id`, because Step 1 needs `o.session_id`. Give it a `sid = S1` default, as `asst()` has (selftest line 25).
- [Measurements] Context item 2 (plan line 17) says "337 transcripts; 128 … ; 209 … ; 3 have neither". But 128 + 209 + 3 = 340, and the Decisions say "337 of 340" (plan line 26). Correct item 2 to "340 transcripts". The commands behind the measured counts are described only as "a `node -e` scan" (plan lines 16, 20). Nobody can run them again. This is acceptable because the self-tests are the gate, but you can paste the one-liner into the run report.
- [Evidence not verified] Step 8 expects `total cost: 23.07`, and no `unattributed` row for session `06287a26…`. I did not run the CLI (outside the review limits). What I did verify in the log: it has 290 lines with `agent_id`. The subagent line of `toolu_018tzzTFxsYoNGKAH5X2k6tS` has `agent_id":"aa335dc9bdaa50470"` and `session_id":"06287a26-…"` (the main session id, so the session-scoped key works). The verify session's step-skill Read is `<worktree>/.claude/skills/skill-4-verify/SKILL.md`. The template-path Reads (`…/templates/core/dot-claude/skills/skill-2-implement/SKILL.md`) do not end with `/.claude/skills/…`, so they correctly stay non-markers.
- [Insights consistency] `apps/dashboard/AGENTS.md` says "a new field in the run log raises `LINE_V`". The plan adds no new ledger field, only a different split, and it gives its reason for not raising `LINE_V` (plan line 33). That is acceptable. One effect remains: the Insights page will mix old-split and new-split lines in the same 7-day window for some time. The changelog `internal` note (Step 9) says so. You could also add one sentence about it to the run report's Open items, next to the restart.
- [Restart] Hard rules list `npm run restart` under Open items because `insights.mjs:23` imports `run-usage.mjs`. Correct. `scripts/docs-media.mjs:60-62` copies only `run-usage.mjs` into the test dashboard. The plan adds no new local import, so this stays valid. Keep it that way (no new import of a sibling file from `run-usage.mjs`).

### Edge cases the plan should address

- A transcript whose parent id is one of its own `toolUseIds` (a self-loop). It should count as a loop: the start transcript must be in `seen`.
- An `ownerOf` collision: the same tool_use id in two transcripts, for example after a copy. The first one should win, like `agentParents`. Say so in Step 4, so that the build of the map gives the same result each time.
- A resume session (`RESUME MODE`, `auto-pipeline.sh:1070`) that in its `preflight` reads a step skill to continue. It gets that step's row. This is the right row, but name it in the Decisions as expected behaviour.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`parseLog`, `loadSubagents`, `markerOf`, `phaseRows`, `AGENT_TOOLS`, `SHIP_READS`, the four named self-tests, `usageFields()`, `runRecord()` reuse, `LINE_V`; the template copies are identical today: `git diff --no-index --stat` shows 0 insertions and 0 deletions)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumers: `main()`, `apps/dashboard/insights.mjs` `usageFields()`; `scripts/docs-media.mjs` only copies the file; `AGENT_TOOLS` has no other user)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap line 38 and parent item 10 match)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: no endpoint. The session scope test covers the "another scope" case (with the fixture note above)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (the template script copy stays generic, and its explicit `process` and `console` imports are checked by `test/bootstrap-project.test.mjs:2994-3005`)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (no doc names `unattributed`; `docs/plans-dashboard.md:915` stays true)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. The How-to-verify block is fine: `node --test*` (`settings.json:38`), `diff *` (`:27`), `node .claude/scripts/changelog-validate.mjs*` (`:46`), `node .claude/scripts/check-slot.mjs *` (`:36`); no deny rule matches. The Step 8 command `git worktree list` has no rule (blocking item above).

```
Update the plan at .plans/20261209-132816-run-usage-subagent-attribution.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 8, stop using `git worktree list` (no allow rule in .claude/settings.json, RUN_EXTRA_ALLOW or write_run_settings()). Take the main checkout's run-log folder from the directory of the run's --report path (<main checkout>/.plans/auto-runs/), or from `git rev-parse --git-common-dir` (allowed by Bash(git rev-parse*)), then run `node .claude/scripts/run-usage.mjs <that dir>/20261209-024005-compaction-inside-a-step.log`. (evidence: .claude/settings.json:4-50; .claude/scripts/auto-pipeline.sh:71, :267-276, :323-334)

SHOULD FIX:
1. Make the heartbeat test able to fail on today's code (add the assert of the warning "1 subagent transcripts have no resolved parent call"), or mark it as a second guard test and change the sentence "All tests but the guard test fail on today's code". (evidence: plan lines 98, 106; .claude/scripts/run-usage.mjs:289-291)
2. In Step 4, define the depth limit exactly: at most 5 hops from a transcript to a parent transcript (so T6 of the 7-transcript chain resolves and T7 does not), and put the start transcript in the seen set so a self-loop stops. (evidence: plan lines 30, 82, 101)
3. In Step 6, give subLine a session id (`sid = S1` default, like asst()), and in the session-scope test add a line of S2 to the main log so loadSubagents reads S2's folder. (evidence: .claude/scripts/run-usage.selftest.mjs:25, :56; .claude/scripts/run-usage.mjs:164-166)
4. Fix the count in Context item 2: 128 + 209 + 3 = 340 transcripts, not 337. (evidence: plan lines 17, 26)

ADD THESE EDGE CASES:
- A transcript whose parent id is one of its own toolUseIds (self-loop) stops as a loop.
- The same tool_use id in two transcripts: the first transcript wins in ownerOf.
- A resume session that reads a step skill in its preflight gets that step's row (expected).

Do not change anything the validation did not flag.
```

.plans/.validations/20261209-132816-run-usage-subagent-attribution-validation-claude-2.md
