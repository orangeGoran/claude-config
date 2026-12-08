**Validation round:** 1

## Plan validation: 20261208-162759-bookkeeping-by-script.md

**Verdict:** APPROVE WITH CHANGES

The plan's references are correct: `SUITE_MARK_RULE`, `usageRows`, `allow`, `runExtra`, the finish Part and item numbers, the sheet and defects markers, the `D<n>` lines and the dashboard regex all exist as stated. It stays out of plan 1's files. Two gaps would give a wrong or unsafe result. First, the new shared allow rule lets the script write to any path. Second, the script path drops two kinds of PR body lines that today's hand path writes.

### Blocking issues

- [Safety / permissions] `pr-body --out <file>` and `--report <r>` accept any path. The rule `Bash(node .claude/scripts/run-report.mjs *)` goes into the shared allow list (`render.mjs:649-670`), so every session (interactive and headless) can make the script write a file anywhere. That includes `.claude/settings.json` and the `protectedPaths` that `render.mjs:681` denies to Edit and Write. Evidence: plan lines 50 and 55 (no path check). The pattern the plan mirrors is narrower: `suite-mark.mjs` writes only `<slug>-suite-<suite>.json` next to the report (`references/checklist.md:21`). Why it breaks: an allowed command gets around the deny rules on protected paths and the rule "a headless run cannot write `.claude/`". Fix: in the Contracts section, `--out` must be in the same folder as `--report` and end with `-pr-body.md`, and `--report` must end with `.md` and not be under `.claude/`. A path that fails these checks gives exit 2 and no write. Add one self-test case for each refusal.

- [Wrong data in the PR body] On exit 0 the script path drops two things that today's Part 4 item 3 writes. (a) The `in the PR body, no backend route` items under `## Findings` as `open` lines (`skill-6-finish/SKILL.md:96` and `:126`). (b) The release rule under `## After merge` (`:99` and `:126`). The script adds only the `q<n>` questions (plan line 63). The new item 3 text says to do "only the parts of the list below that the script does not do" and names only the evidence links (plan line 129). Why it breaks: a backend gap with no route, and a release coupling, no longer appear in Findings and After merge after the finish step. Fix: either the script handles them (read the sheet's `action: done (in the PR body, no backend route)` items and the `release coupling` items), or the new item 3 text lists them as model follow-ups after exit 0, next to the evidence links. Add a self-test case or a render-test string for the option you choose.

### Non-blocking concerns

- [Breaking changes / tests] The Breaking changes section names only the finish render test (`test/bootstrap-project.test.mjs:4091`). Test "one full unit-suite run per pipeline run…" (`:2361`) also asserts exact finish text that this plan rewrites. Part 3 item 0 must keep `` `MERGEABLE` → no merge and no checks: write `- base: not merged (mergeable)` `` (`:2421`). Part 4 must keep `` `finish part 4: started` `` before `` `finish part 4: edit <path> <hash>` `` with backticks, before `finish part 4: committed` (`:2429-2431`). `:1946` asserts the Part 4 item 2 sentence. Suggestion: list these assertions so the implementer keeps the strings. If a string changes, the run must edit plan 1's test file.
- [Render test can fail on the script itself] Plan line 160 says that with the decision-sheet module off, "no rendered file names `run-report.mjs pr-body`". The rendered core script `run-report.mjs` is a rendered file, and its usage or header text will likely name `run-report.mjs pr-body`. Suggestion: check only `.claude/skills/**` and `AGENTS.md`.
- [`--row` matching] Real Verification first cells hold backticks and long text, for example ``Test (full) `node .claude/scripts/check-slot.mjs full` (final tree, 263c248)`` (`.plans/auto-runs/20261207-123013-run-slot-wait-and-hold-pr-body.md:130`). The Rules bullet forbids backticks in quoted arguments, so an exact match on the first cell almost never works, and a duplicate row is added at the end. A check name with `=` (for example `DASH_PORT=…`) splits wrong. Suggestion: match the row whose first cell starts with `<check>` (for example `Test (full)`), and split on the last `=` or use a separate separator.
- [Defects block position deviates silently] The plan adds a missing block "before the `Checks:` line" (line 61). `skill-auto-pipeline` item 7.5.6 says "added once at the end" (`skill-auto-pipeline/SKILL.md:385`), and finish item 3 says "in the format of item 7.5.6" (`skill-6-finish/SKILL.md:123`). The real body has it after `</details>` (`…-pr-body.md:195`). Suggestion: follow 7.5.6 (at the end), or list the change under Deviations with a reason.
- [`--changed` takes files that never ship] Step 0 leaves out `.env*`, `.claude/settings.local.json` and the files of another plan (`skill-6-finish/SKILL.md:40`, `skill-5-ship/SKILL.md:29`). These files can be in the tree before Part 1. `--changed` records every changed or untracked path that has no `edit` line (plan line 53). They become `finish part 1: edit test-review …` lines. Part 1 item 10 then stages "the files of the `finish part 1: edit` lines", and a resume `git restore`s them. Suggestion: `--changed` skips `.env*` and `.claude/settings.local.json`, and the skill text says to take out other-plan files. Or record the dirty paths at `finish part 1: started` and leave them out.
- [Missing items in Step 4] Part 1 item 8 also writes `finish part 1: edit checks <path> <hash>` lines before each fix edit (`skill-6-finish/SKILL.md:69`), and the plan does not name it. Step 0 item 5 and Part 1 item 6 are in Affected files (plan line 88) but have no Step 4 bullet. Part 3 item 6 writes `- evidence <ticket>: <url>` under `## Finish` and is not listed. Suggestion: add a bullet for each (for example item 8: `edit --prefix 'finish part 1: edit checks' --path <p>`).
- [Template AGENTS.md sentence] `templates/core/AGENTS.md.tmpl:120` lists the standard rows ("the run-usage rows, the suite-mark rows and the check-slot row"). The plan adds two rows after the check-slot row but updates only `references/checklist.md:76`. With this sentence unchanged, the new rows read as project rows that need a `run: true` rule. Suggestion: add "and the two run-report rows" to that sentence. `test/bootstrap-project.test.mjs:2240` asserts only `the check-slot row`, so it still passes.
- [Contracts doc] `references/contracts.md:59` lists the fixed finish Timeline lines. The new lines `pr body: by hand (<reason>)` and `run-report: failed (<error>)` are not added. Suggestion: add them in a one-line edit. Plan 1 edits other bullets of the same section (plan 1, line 92), so keep the edit to that bullet.
- [Checks line can go stale] The script keeps the `Checks:` line as it is (plan line 65). It changes Verification rows through `--row`, and the new sheet's "Checked by machines" lines can change. The `Checks:` line derives from both (`skill-5-ship/SKILL.md:293`). Suggestion: the item 3 text tells the model to check the `Checks:` line against the written file, or the script recounts it.
- [Changelog summary] `skill-5-ship/SKILL.md:337` says that each step that writes the body again copies the changelog entry again. The script keeps the live Summary. In most cases this is harmless, but say so in Deviations.
- [How to verify] `npm test` (plan line 188) runs the suite outside the check slot. AGENTS.md **Commands** "Test (full)" is `node .claude/scripts/check-slot.mjs full`. Both have allow rules (`.claude/settings.json:36` `Bash(npm test*)`, `RUN_EXTRA_ALLOW` holds the check-slot rule), so the run is not blocked. Suggestion: use the row's command.

### Edge cases the plan should address

- An option value that starts with `-` (`--line '- F4: fixed'`, `--line '- base: …'`). The parser must take the next argument as the value, not as an unknown option (plan line 118 says an unknown option gives exit 2). Add a self-test case.
- Two `finish --line` keys that are prefixes of each other (`- q1:` and `- q10:`). Match on `- <key>:` with the colon. The plan says this already; add a test with q1 and q10.
- A concurrent write to the report: `auto-pipeline.sh` appends lines with `>>` (for example the handoff line at `test/bootstrap-project.test.mjs:4362`), and temp file + rename can lose a line that the launcher appends between the read and the rename. This is low risk in one session. State that only the session writes during finish.
- The owner ticks or unticks a box between the script's `gh pr view` and the later `gh pr edit` (push and gate in between). Name the window, as the follow-up rule in AGENTS.md does. Optionally read the live body again right before `gh pr edit` and stop when it changed.
- `gh pr view` fails or returns an empty body (no `--live`). Exit 2 or a fallback, and nothing written. Name which one, and add a self-test with an empty `--live` file.
- A sheet box key that matches a live box in the other part (a policy line that became a Needs you item). State whether the tick merge matches across parts or only inside the same part.
- A `## Finish` line `- F<n>: fixed (<sha>)` whose `## Findings` line is already `fixed in` (a resume). This must change nothing (idempotent). Add a test that runs `pr-body` twice.
- `--fixed-hash` on a second commit run (a resume after `committed`). Lines that already end with `(<sha>)` must not get a second hash.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the defects block position and the narrower write scope of suite-mark are not mirrored)
- [ ] Breaking changes for changed symbols listed (consumer search done) (the asserts at `test/bootstrap-project.test.mjs:2421`, `:2429-2431` are not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(npm test*)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261208-162759-bookkeeping-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Limit where run-report.mjs writes. In Contracts: --out must be in the same folder as --report and end with -pr-body.md; --report must end with .md and not be under .claude/; any other path gives exit 2 and no write. Add one self-test case for each refusal. (evidence: skills/bootstrap-project/scripts/render.mjs:649-670 puts the rule in the shared allow list; render.mjs:681 denies Edit/Write of protected paths; references/checklist.md:21 shows suite-mark writes only next to the report)
2. Make the pr-body path keep the "in the PR body, no backend route" items as open lines under ## Findings and the release rule under ## After merge. Either the script writes them (from the sheet items), or the new Part 4 item 3 text lists them as model follow-ups after exit 0, next to the evidence links. Add a test for the option you choose. (evidence: skill-6-finish/SKILL.md:96, :99, :126; plan lines 63 and 129)

SHOULD FIX:
1. In Breaking changes, list the finish asserts of test "one full unit-suite run per pipeline run…" that the rewrite must keep: test/bootstrap-project.test.mjs:2421 (the MERGEABLE sentence of Part 3 item 0), :2429-2431 (`finish part 4: started`, then `finish part 4: edit <path> <hash>` with backticks, then finish part 4: committed), and :1946 (Part 4 item 2 sentence).
2. Limit the module-off check of test/run-report.test.mjs ("no rendered file names run-report.mjs pr-body") to .claude/skills/** and AGENTS.md: the rendered run-report.mjs itself will name pr-body in its usage. (evidence: plan line 160)
3. Make --row match the Verification row whose first cell starts with <check>, and split on the last "=" (or use another separator); real first cells hold backticks, which the Rules bullet forbids in quoted arguments. (evidence: .plans/auto-runs/20261207-123013-run-slot-wait-and-hold-pr-body.md:130)
4. Put a missing defects block at the end of the body as item 7.5.6 says, or list "before Checks:" under Deviations with a reason. (evidence: skill-auto-pipeline/SKILL.md:385; skill-6-finish/SKILL.md:123)
5. Make edit --changed skip .env* and .claude/settings.local.json (and say in the skill text to take out other-plan files), or record the dirty paths at "finish part 1: started" and leave them out. (evidence: skill-6-finish/SKILL.md:40, :71; skill-5-ship/SKILL.md:29)
6. Add Step 4 bullets for Part 1 item 8 (edit --prefix 'finish part 1: edit checks'), Step 0 item 5, Part 1 item 6 and Part 3 item 6 (the evidence line under ## Finish), or remove them from Affected files. (evidence: skill-6-finish/SKILL.md:46, :65, :69, :113; plan line 88)
7. Add "and the two run-report rows" to the standard-rows sentence of skills/bootstrap-project/templates/core/AGENTS.md.tmpl:120, and list the file in Affected files.
8. Add the new Timeline lines "pr body: by hand (<reason>)" and "run-report: failed (<error>)" to the finish bullet of skills/bootstrap-project/references/contracts.md:59.
9. Say how the Checks: line stays right after --row changes and a new sheet (the model checks it against the written file, or the script recounts it). (evidence: skill-5-ship/SKILL.md:293)
10. Name the kept live Summary (no new copy of the changelog entry) under Deviations. (evidence: skill-5-ship/SKILL.md:337)
11. In How to verify, use the "Test (full)" row command `node .claude/scripts/check-slot.mjs full` in place of `npm test`.

ADD THESE EDGE CASES:
- An option value that starts with "-" (--line '- F4: fixed') is a value, not an unknown option; add a self-test.
- finish --line keys q1 and q10: replacing q1 leaves q10 unchanged.
- The launcher appends to the report with >> while the script does temp file + rename; state that only the session writes during finish.
- The owner ticks a box between the script's gh pr view and gh pr edit; name the window or read the live body again before the edit.
- gh pr view fails or gives an empty body: say exit 2 or fallback, nothing written; add a test with an empty --live file.
- A box key that matches a live box in the other sheet part: say whether ticks match across parts.
- pr-body run twice (a resume): the Findings fixed line and the ticks do not change the second time.
- --fixed-hash on a resume: a line that already ends with (<sha>) gets no second hash.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261208-162759-bookkeeping-by-script-validation-claude-1.md
