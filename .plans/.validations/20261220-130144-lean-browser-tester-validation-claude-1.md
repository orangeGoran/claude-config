**Validation round:** 1

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / wrong behaviour] The agent's **Limits** forbid the flow library writes that Step 2.5 requires. — Plan step 1, Limits bullet: "files only in the scratchpad and `QA_DIR`". `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151` says the tester "saves a script that another run can use into `flows/` and updates `flows/INDEX.md`, as the skill says", and plan step 2 keeps that sentence (the test at `test/bootstrap-project-pr-body.test.mjs:556` checks it). — The agent file is the tester's system prompt. It would obey its own Limits and stop adding to the flow library. Plan 2 (replay round) builds on saved scripts, and "use the flow library first" (plan step 1, How to work) would read a library that stops growing. — Fix: change the Limits to "files only in the scratchpad, `QA_DIR` and the project's `flows/` folder (a reusable script and `flows/INDEX.md`, as the skill says)". Add `flows/` to the agent test strings.
- [Edge case / loop] "A round that could not test ... does not count; the next round is a full round 1" has no limit, and it conflicts with two existing rules. — Plan step 3. `SKILL.md:123`: when the browser test cannot run (a service is down, the new code does not start, an account is missing), "stop and report `BLOCKED — browser test (<reason>)`". `SKILL.md:151`: "When the subagent reports a refused command, run that round yourself". — With no limit, a server that never starts gives one more uncounted round after each failed round. This spends tokens with no end, which works against the goal of the plan. For a refused command, the two sentences give two different actions. — Fix: write one rule. Example: "A round that could not test because of a setup problem (the server did not start, the account was missing) does not count. Run it again once after you fix the setup. When the setup problem stays, report `BLOCKED — browser test (<reason>)`. A refused command follows the rule of item 3 (run that round yourself)." Add a test string for the limit, for example "again once".

### Non-blocking concerns

- [Reference implementation] The mirror is `skill-4-verify`, which names the agent as `` `subagent_type: "lean-reviewer"` `` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:147`). The test checks that exact text (`test/bootstrap-project.test.mjs:739`). Plan step 2 writes "subagent type browser-tester" in plain words. — Write `` (Agent tool, `subagent_type: "browser-tester"`, in the foreground) `` and check that string in the test. Plain words risk a call with the wrong parameter.
- [Reference implementation] The lean reviewer has a fallback for a missing agent (`skill-4-verify/SKILL.md:147`: "A missing agent ... → the fallback"). The plan has none. A repo where `.claude/agents/browser-tester.md` is missing, or where a hand-edited upgrade left it out, makes Step 2.5 fail. — Add one sentence: "No browser-tester agent → a new general subagent with `model: "sonnet"` and the same brief; say so in the summary." When you add it, the test assertion "no `model: \"sonnet\"`" in the Tests section must change too.
- [Tools] The agent tools are Bash, Read, Write, Edit, Glob and Grep. `skills/browser-usability-test/SKILL.md:108` sends long runs to the background (`run_in_background`). The pipeline keeps Monitor, TaskStop and ToolSearch for this reason (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:104-107`). The agent cannot wait for or stop a background shell, except with a sleep loop. — Tell the agent to run its scripts in the foreground, or add the tools and give the reason under Deviations.
- [Tests] Step 6 changes the test but keeps its title "runs each round in a new Sonnet subagent" (`test/bootstrap-project-pr-body.test.mjs:544`). After the change, the title is wrong. — Rename it, for example "Step 2.5 runs each round in the browser-tester agent, at most 2 rounds, ...".
- [Tests] The text "once" for the skill and `notes.md` (Tests, unit test 1) is not a concrete string. — Give the exact sentence that the test checks, as the lean-reviewer test does.
- [Scope / dogfood] claude-config is a browser-test project itself (`.claude/bootstrap.json:270-273`, `browserTest: true`). Its own `.claude/skills/skill-3-test/SKILL.md:147` and `.claude/skills/skill-auto-pipeline/phase-implement-test.md:8` keep "3 rounds" until the owner runs the upgrade. The plan lists that under "After the merge" item 1, which is correct, because a headless run cannot write to `.claude/`. — Also list it as an Open item of the run report.
- [Brief] `git diff --name-status origin/<base>` compares the working tree with the current tip of `origin/<base>`. When the base moved and was fetched after the worktree was made (or after the `skill-6-finish` merge), the list also contains files of other PRs. — Use `git diff --name-status $(git merge-base origin/<base> HEAD)`, or `origin/<base>...` with a note about the uncommitted files. Note that a command substitution is a compound command, so a two-call form is needed: first `git merge-base`, then `git diff --name-status <sha>`.
- [Measurement] After-merge item 2 says to count "each browser-tester subagent" with `run-usage.mjs`. `run-usage.mjs:556` groups Agent calls by `subagent_type`, so the new type shows on its own row. The old runs that you compare with are grouped by description. Not verified on a real log.
- [Wiring] The agent is a core template, so it renders in every project, also in projects with no browser test (`templates/core/dot-claude/agents/` holds only `lean-reviewer.md` and `plan-validator.md`). This is harmless, but say it under Wiring.

### Edge cases the plan should address

- A blocked round repeats with no end (see Blocking 2). It needs a limit.
- The finish rerun (`templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136`, "one round only") and the PR follow-ups (`templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10`) choose their own routes. The new brief item "changed files" must not narrow their routes. Say that the follow-up rules of routes and siblings stay first.
- The budget stops a round in the middle of a route. Round 2 then gets "only the findings to retest", so the routes that were not tested in round 1 never get tested. Say that the "not tested" list of round 1 goes into the round 2 brief.
- A finding that a round 2 fix causes gets no retest (the cap). The parent plan accepts this (Owner decisions). Say that such a finding goes to the open points with "still failing after 2 rounds" or "fix not retested".

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. I found `lean-reviewer.md`, Step 2.5 items 3 and 5 (`SKILL.md:151`, `:164`), `phase-implement-test.md:15` "after 3 rounds", both test names (`bootstrap-project.test.mjs:710` as a prefix, `bootstrap-project-pr-body.test.mjs:544` exact), `step()` in `lib.mjs:607` with `ok`/`FAIL` lines, `references/report.md`, `cleanup.mjs`, and the finish text "one round only".
- [ ] Reference implementation mirrored, deviations justified. The `subagent_type` form and the missing-agent fallback are not mirrored, and the plan gives no reason.
- [x] Breaking changes for changed symbols listed (consumer search done). I found "3 rounds" only in the two template files, and in the repo's own `.claude/` copies, which the upgrade renews. `SKILL.md:104` "At most 3 rounds" is the AI output check and stays.
- [x] Wiring & registration matches the code (core templates render every file, as for `lean-reviewer.md`).
- [x] Scope stays inside the goal; no open decision is taken silently. The plan sets no `maxTurns`, follows the 1B decision and leaves the hard stop open.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint. Not applicable: the plan adds no endpoint.
- [x] Restart after dashboard changes respected (no file of `apps/dashboard/` changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the agent is generic; the profile name and URL come from the brief)
- [x] Global rules affect every project respected (`skills/browser-usability-test/` does not change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the bootstrap render tests)
- [x] Docs: current state only respected (no doc names the round count or the Sonnet subagent: grep of `docs/`, `README.md` and `references/`)
- [x] Contracts respected (none)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `check-slot.mjs one` matches `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`, and `grep -c` matches `Bash(grep *)` (`settings.json:25`). The tests fail on the old template: it has no `browser-tester.md`, it has "at most 3 rounds", and it has `` `model: "sonnet"` ``.

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 1 (agent Limits), allow writes to the project's flows/ folder: "files only in the scratchpad, QA_DIR and the project's flows/ folder (a reusable script and flows/INDEX.md, as the skill says)". Add "flows/" to the strings of the test "the browser tester renders". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151; test/bootstrap-project-pr-body.test.mjs:556)
2. In step 3, limit the uncounted blocked round and make it match the existing rules: a setup problem (the server did not start, the account was missing) gives one more try after the fix, then BLOCKED — browser test (<reason>). A refused command keeps the rule of item 3 (run that round yourself). Add a test string for the limit. (evidence: SKILL.md:123, SKILL.md:151)

SHOULD FIX:
1. In step 2, write the call as `(Agent tool, `subagent_type: "browser-tester"`, in the foreground)`, as skill-4-verify does, and check that string in the Step 2.5 test. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:147; test/bootstrap-project.test.mjs:739)
2. Add a fallback for a missing browser-tester agent: a general subagent with model sonnet and the same brief, reported in the summary. Change the test assertion "no model: \"sonnet\"" to match. (evidence: skill-4-verify/SKILL.md:147)
3. Tell the agent to run its scripts in the foreground, or give it Monitor/TaskStop/ToolSearch and give the reason under Deviations. (evidence: skills/browser-usability-test/SKILL.md:108; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:104-107)
4. In step 6, rename the test title, which says "a new Sonnet subagent". (evidence: test/bootstrap-project-pr-body.test.mjs:544)
5. In the Tests section, replace "once" with the exact sentence that the agent test checks.
6. Take the changed files from the merge base: `git merge-base origin/<base> HEAD`, then `git diff --name-status <sha>`, plus the untracked files. Then files of other PRs are not in the list.
7. Add to the run report's Open items: the claude-config .claude/ copies keep "3 rounds" until /bootstrap-project --upgrade. (evidence: .claude/skills/skill-3-test/SKILL.md:147; .claude/bootstrap.json:270)

ADD THESE EDGE CASES:
- A blocked round repeats with no end. It needs a limit.
- The finish rerun and the PR follow-ups choose their own routes. The changed-files brief must not narrow them.
- The "not tested" list of a round 1 that hit the budget goes into the round 2 brief.
- A finding that a round 2 fix causes goes to the open points with no retest.

Do not change anything the validation did not flag.
```
