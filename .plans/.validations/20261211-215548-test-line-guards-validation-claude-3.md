**Validation round:** 3

## Plan validation: 20261211-215548-test-line-guards.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the owner answer (Codex test runs wait in the line), Steps 9–11 and 16, the new Tests bullets, and the renumbering. The round-1 and round-2 findings are not raised again.

### Blocking issues

None.

The Codex claims hold against the code:
- `codex_step()` starts the implement and test steps with `--sandbox danger-full-access` (skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1025), so they can already write the pool. `CODEX_STEP_TIMEOUT` defaults to 5400 (auto-pipeline.sh:940).
- The Codex test review is the only sandboxed call that runs tests: `--sandbox workspace-write -c sandbox_workspace_write.network_access=false` (templates/core/dot-claude/skills/skill-4-verify/SKILL.md:192, item 3 "**Run**" at :190). The read-only calls are skill-4-verify/SKILL.md:68 and templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:74. The read-only `skill-auto-validate-plan` call (:90) runs no tests.
- The pool default is `~/.cache/claude-check-slots` (plan 1 worktree check-slot.mjs:759, `path.join(os.homedir(), '.cache', 'claude-check-slots')`), so the writable root `$HOME/.cache/claude-check-slots` is the right folder. A read-only sandbox gives `no line (pool: <code>)` and runs at once (check-slot.mjs:812–823), as the Question says.
- `parseResult(text, 'test')` in templates/core/dot-claude/scripts/codex-step.mjs:194–197 reads `- sandbox: src/a.test.mjs — test line wait` as `{ ok: false, reason: 'sandbox: src/a.test.mjs' }` (`fileOf` cuts at ` — `). The block also needs non-empty `## Summary`, `## Test runs` and `## Lint` (:179–193). The plan's test says "a complete test result block", which covers this.
- The quoted texts of Step 9 exist: pipeline-implement/SKILL.md:18 ("The scoped run"), :20 ("Test (full)" … writes outside the worktree), :47 (the full access rule). pipeline-test/SKILL.md:13 ("The scoped gate"), :21, :43.
- Plan 1's Codex test-review sentence that Step 10 replaces exists in the worktree (templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13, "…runs the command at once (`[check-slot] no line (pool: …)`)").
- Allow rules: the new flag text sits after `codex exec`, so the prefix rules `Bash(codex exec*)` and `Bash(~/.local/bin/codex exec*)` (render.mjs:522–523; .claude/settings.json:44,46) still match. No deny rule in .claude/settings.json:55–69 matches. `-c` after `exec` is already in use (:192).
- No existing test asserts a sentence that Steps 8–10 remove. I grepped test/ for "writes outside the worktree" and "run lint and the tests for the touched". test/bootstrap-project.test.mjs:648 (`-c sandbox_workspace_write.network_access=false`) and :691 (`INVALID (sandbox: check slot)`) keep passing, because the plan keeps both strings.

### Non-blocking concerns

- [Discrepancy: step reference] Breaking changes says "The plan validators flag such a command from now on (Steps 5–6)". The validator texts are Step 7; Step 5 is render.mjs and Step 6 is AGENTS.md.tmpl. Evidence: plan lines 123, 133–135. Change it to "(Step 7)".
- [Discrepancy: step reference] Step 8 says that `validate-plan`, `validate-implementation`, `pipeline-implement` and `pipeline-test` "get their own sentences in Steps 8 and 9". `validate-plan` gets its sentence in Step 7. Evidence: plan lines 135–136. Change it to "Steps 7, 8 and 9".
- [Step order] Step 11 adds text to the section "Test line guard" that Step 12 creates. Run in order, Step 11 edits a section that does not exist yet. Evidence: plan lines 139–140. Merge Step 11 into Step 12, or swap them (the Tests and Step 16 do not refer to 11 or 12 by number, so a swap is safe). The renumbered references to Steps 13 (line 141), 4 (line 141) and 16 (lines 54, 132, 144, 185, 197) are correct.
- [Codex long wait: not concrete] Step 9(d) says: when the row "still waits or runs when you must give your result, stop it". Codex does not know the step's time limit (`CODEX_STEP_TIMEOUT` is a watchdog outside Codex, auto-pipeline.sh:1029–1043). With "`run_in_background`. Run the command and wait for it." (pipeline-implement/SKILL.md:15), Codex blocks on the command. So in practice the only stop is Codex's own command timeout or the watchdog. Give Codex a concrete rule. For example: "When the output shows `[check-slot] in line: … waiting…` and the run has not started after N minutes (or your command timeout ends it), write the `sandbox: … — test line wait` line." This rule must not depend on knowing the step deadline. The worst case is already safe: the watchdog TERMs the whole group (auto-pipeline.sh:1034), check-slot gives its ticket back on the signal, and the step falls back to Claude. So this is a clarity gap, not a break.
- [Not verified: `$HOME` in a headless Bash] The new flag puts `$HOME` inside a double-quoted argument. A prefix rule matches. Whether Claude Code asks for approval on a variable expansion in an argument is not verified. A precedent exists for `$HOME` in the command word (render.mjs:524–526, `CODEX_RUN_ALLOW`). Step 16's owner check ("a Codex test review prints no `no line (pool: …)`") would show a failure, and a refused command falls back to the Claude test review (skill-4-verify/SKILL.md:195). No change is needed, but say in Step 10 that a session may also write the expanded absolute path (the prefix rule still matches).
- [Not verified: sandbox behaviour inside the pool] check-slot makes ticket files through a temp file plus a hard link (`linkSync`; check-slot.mjs header :57–59). It checks other owners with `process.kill(pid, 0)` and `ps -o lstart=` (:231–255). Under the Codex workspace-write seatbelt, two things are not proven by reading. First, whether `link()` inside a writable root is allowed. Second, whether signals and `ps` on processes outside the sandbox give EPERM. EPERM counts as "alive" (:253), so a sandboxed waiter cannot reclaim a dead ticket of an outside owner. It waits until another caller reclaims it, or until the 2 h `MAX_AGE_MS` (:92), which is longer than the 1 h test-review timeout (skill-4-verify/SKILL.md:190). Step 16's owner check covers the first part. Name the second part in Step 11's contracts text, or add it to Step 16's owner check.
- [Text drift] Step 10 keeps "(it runs `check-slot.mjs`, which writes outside the worktree) → `INVALID (sandbox: check slot)`" in the Codex test-review skill. With the new writable root, that reason is no longer the true reason ("Test (full)" is not run because the Claude test session runs the full suite, as Step 9(c) now says for the pipeline skills). Reword the reason the same way, and keep the `INVALID (sandbox: check slot)` token (test/bootstrap-project.test.mjs:691 asserts it).
- [Text drift] The frontmatter `description:` of pipeline-implement and pipeline-test says "full access limited to the worktree" (pipeline-implement/SKILL.md:3, pipeline-test/SKILL.md:3). Step 9(b) adds an exception only in Limits. Add "(and the test line folder)" or leave the description general. One sentence fixes this.
- [Minor] The Question says the read-only call gives `no line (pool: EACCES)`. Under macOS seatbelt the code is usually EPERM. Write `no line (pool: …)`, as the rest of the plan does.

### Edge cases the plan should address

- The pool folder does not exist yet on a machine (no test-line run happened before) when the first sandboxed Codex test review runs. `mkdirSync(dir, { recursive: true })` (check-slot.mjs:794) must create `claude-check-slots` inside `~/.cache`, which is outside the writable root. It fails with a pool error, and the check runs outside the line. It may also matter whether Codex accepts a writable root that does not exist. Say in Step 11 that the line works for the Codex test review once the folder exists, or add the folder to the Step 16 owner check.
- Codex's own command timeout ends `check-slot.mjs one` while it waits in the line. check-slot gives back its ticket on the signal. The output then has no test result, and Codex must not report that as a test failure (`- failed:`). It must report it as the `test line wait` sandbox line. Add this to Step 9(d).
- A Codex implement step writes `sandbox: <file> — test line wait` under `## Summary`, and the test engine is also Codex. Then the Codex test step, not the Claude test session, sees the handoff first. Say which session runs that file. "As today" for a port failure is the same path, so a pointer to that path is enough.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the two wrong step references above)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: test/ has no assertion on the replaced sentences)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the read-only sandbox change is a written owner question, and no step depends on it)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (`$HOME` stays a variable in the template; no home path is written)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the flag text, skill texts and parseResult case are in test/test-line-guard.test.mjs)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:41,49,38; the Step 8 `grep -rln` matches `Bash(grep *)` :25; no deny rule matches)

```
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Breaking changes, change "The plan validators flag such a command from now on (Steps 5–6)" to "(Step 7)" (evidence: plan lines 123, 135).
2. In Step 8, change "which get their own sentences in Steps 8 and 9" to "Steps 7, 8 and 9": validate-plan gets its sentence in Step 7 (evidence: plan line 136).
3. Merge Step 11 into Step 12, or put it after Step 12: Step 11 adds text to the "Test line guard" section that Step 12 creates (evidence: plan lines 139–140).
4. Make the long-wait rule of Step 9(d) concrete without the step deadline, which Codex does not know. For example: when the output shows "[check-slot] in line: … waiting…" and the run has not started after N minutes, or the command timeout ends the row before it gives a test result, write the "test line wait" sandbox line, never a "- failed:" line (evidence: auto-pipeline.sh:1029–1043; pipeline-implement/SKILL.md:15; check-slot.mjs:902).
5. In Step 10, reword the reason of the kept "Test (full)" rule of the Codex test-review skill ("which writes outside the worktree" is no longer the reason with the writable root): it is not run because the Claude test session runs the full suite. Keep the token INVALID (sandbox: check slot) (evidence: test-review dot-codex SKILL.md:13; test/bootstrap-project.test.mjs:691).
6. In Step 9, also adjust the frontmatter description "full access limited to the worktree" of pipeline-implement and pipeline-test, or say why it stays (evidence: pipeline-implement/SKILL.md:3, pipeline-test/SKILL.md:3).
7. In Step 11 (contracts text) or the Step 16 owner check, name two things. First, inside the Codex sandbox a signal or ps on an outside owner gives EPERM, which counts as alive, so a sandboxed waiter does not reclaim a dead outside ticket. Second, hard links in the pool are not proven under the sandbox (evidence: check-slot.mjs:57–59, 231–255, 92).
8. In the Question, write "no line (pool: …)" in place of "no line (pool: EACCES)" (macOS seatbelt usually gives EPERM).

ADD THESE EDGE CASES:
- The pool folder ~/.cache/claude-check-slots does not exist yet: a sandboxed Codex test review cannot create it (the writable root is the folder itself), so its check runs outside the line. Say so in Step 11, or add it to the Step 16 owner check.
- Codex's own command timeout ends check-slot.mjs one while it waits: report the "test line wait" sandbox line, not a test failure.
- A Codex implement step's "sandbox: <file> — test line wait" with the test engine also on Codex: say which session runs that file (the same path as a port failure today).

Do not change anything the validation did not flag.
```
