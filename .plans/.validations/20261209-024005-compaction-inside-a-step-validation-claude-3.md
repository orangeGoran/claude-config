**Validation round:** 3

## Plan validation: 20261209-024005-compaction-inside-a-step.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round-2 edits (step 14 and the Harness constraints: #101 is a smoke test only; about 12 ordinary runs per arm, matched by plan KB, planned files and browser scope) were checked against the parent plan. They match the parent plan's **Measurement** bullet 4 and **Findings of the token and ETA audit (2026-12-09)** word for word in substance. No template file changed on `main` since round 2 (`git log --since=2026-12-09` shows only plan files, dashboard files and `skills/merge-parent/`). The repo facts of rounds 1 and 2 were spot-checked again and still hold: `usage()` `sed -n '2,37p'` (auto-pipeline.sh:111) and the header ends at line 37; `RUNS_DIR` at line 48; `write_run_settings()` at 291 with `jq -n … --args` at 312–326; `export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` at 786 before the loop; `compact_session()` `claude -p "/compact …"` at 689; `--chat-rules` prints `.permissions.allow[]` only (866); `run-report.mjs` exports `checkReport` (729) and `clock` (81), imports `process`/`console` explicitly (42–43), and runs its CLI only when it is the main module (last line); `RUN_REPORT_RULE` is in the shared allow list and in `RUN_EXTRA_ALLOW` (render.mjs:667, 702); `CHAIN_FNS`, `fakeClaude()`, `chainSetup()` exist (test/bootstrap-project.test.mjs:4325, 4335, 4405); the run-overlay test (3614) and the compaction test (582) exist; checklist.md:23 and :77, AGENTS.md.tmpl:120, contracts.md:63 hold the quoted text; `argument-hint` of skill-2-implement is line 4; skill-auto-pipeline item 1 is line 182, `decided in the plan` line 227, **Fresh sessions** line 81.

The new findings below come from new evidence: real run reports in `.plans/auto-runs/` (the earlier rounds checked only the test fixture `chainReport()`, where `## Timeline` is the last section).

### Blocking issues

1. [Discrepancy / wrong data] The hooks treat "Timeline lines" as if `## Timeline` were the last section of the report, but in real reports it is not, and the launcher's own `>>` lines land after the last section. — Evidence: `.plans/auto-runs/20261208-162824-fresh-session-every-step.md` (the first fresh-sessions run): `## Timeline` at line 16, then `## Defects in other repos` (81), `## Finish` (85), `## Implementation` (92) … `## Test review` (177), `## Next — your part` (187); the launcher lines `fresh session for verify started` (182), `fresh session for document started` (183) and `session compacted 300k -> 12k` (197) sit inside `## Test review` and `## Next — your part`, because auto-pipeline.sh:812/815/840 append with `>> "$3"`. The same order (Timeline, then Next/Implementation/Tests/…) is in `20261201-163115-suite-marks.md` and `20261205-220702-smart-re-runs.md`. — Why it breaks: (a) step 2 says `post` prints "the last 5 Timeline lines (they name the phase)"; if the implementer reads the `## Timeline` section (the natural reading, and the way `addTimeline()`/`headingAt()` work), a compaction in the verify, document, ship or finish session prints stale lines and misses `fresh session for <phase> started`, the very line the Tests section uses to prove the phase; (b) the hooks' own appended lines (`compaction inside a step: …`) also land in the last section, so step 14's check "both `compaction inside a step` lines in its Timeline" is false on a real run even when both hooks ran; (c) the test fixture `chainReport()` (test/bootstrap-project.test.mjs:4322–4324) ends with `## Timeline`, so every planned hook test passes on code that would be wrong on a real report: the verify step cannot fail. Also, the launcher's `now()` is `%Y-%m-%d %H:%M:%S` (auto-pipeline.sh:113), while step 2 writes `clock(new Date())` (`HH:MM:SS`) and calls it "the launcher's own pattern". — Fix: in step 2 define "Timeline lines" exactly: every line of the report, in file order, that matches `^- (\d{4}-\d\d-\d\d )?\d\d:\d\d:\d\d — ` (the `## Timeline` section plus the launcher's and the hooks' appended lines after the last section); the "last 5" and the Step lines come from that list. In step 14 say "in the report" (not "in its Timeline"). In Tests, add a `post` case whose report has `## Implementation` and `## Tests` after `## Timeline` and the launcher line `- 2026-12-10 10:00:00 — fresh session for verify started` appended at the end: `additionalContext` must hold that line.

### Non-blocking concerns

1. [Edge case / parse] The Step-line parse is too loose: step 2 reads "the Timeline lines that start with `Step ` after the time". Real reports already hold model-written lines such as `Step 0 preflight passed (branch auto/…`, `Step 0: base symbols present …` and `Step 3 checks on the merged tree: npm test …` (grep of `.plans/auto-runs/*.md`, for example `20261201-163115-suite-marks.md`, `20261205-220702-smart-re-runs.md`). Under "the newest line per step number wins", the ship line `Step 3 checks on the merged tree` replaces `Step 3: done — …`, and the `pre` line `(last step: …)` names it. — Suggestion: match only `^Step (\d+): (done|skipped) — ` after the time; add a test with `Step 0 preflight passed` and a later `Step 3 checks on the merged tree` that are not printed as Step lines and do not replace `Step 3: done — c`.
2. [Merge with parent Plans items 4–7] Plan 3 shares files with item 4 (finish without a wake-up: the session logic of `auto-pipeline.sh` `start_session()` loop, `run_suite_between()`, the **Fresh sessions** section of `skill-auto-pipeline`, `references/contracts.md` **Run report**, and the `// ---- fresh sessions` block: `CHAIN_FNS` is one array on lines 4325–4327, `fakeClaude()`) and with item 5 (a BLOCKED run state: status logic and the usage header of `auto-pipeline.sh`, contracts.md, likely `CHAIN_FNS`). Items 6 (`/skill-1-plan`) and 7 (`/skill-4-verify`) share no file with plan 3. A `Waits for` line is not needed (no code dependency; shared files run in parallel and merge with `/merge-parent`), but one hazard is silent: when two plans each add usage header lines and each move the `sed -n '2,37p'` range of `usage()` (auto-pipeline.sh:111) to the same new number, git merges the identical edit without a conflict and the last header lines drop out of `--help`. — Suggestion: in step 4 or the tests, assert that the usage output ends with the last `#` header line before `set -euo pipefail` (a test that fails after such a merge), or name the hazard in the PR body for the merge. The `CHAIN_FNS` edits will conflict loudly, which is fine.
3. [Measurement] The arm of a run is set by an env var of the launcher process. The dashboard passes no `AUTO_PIPELINE_*` variable (grep in `apps/dashboard/*.mjs` finds none; `runLauncher()` at server.mjs:1001–1011 passes `ENV` plus the two `DASH_*` variables), so the B-only arm needs terminal launches or a changed service env, and a resume from the dashboard of a B-only run uses the service env (default 200k): one run then mixes both arms. The per-launch/resume Timeline line shows it. — Suggestion: step 14 says how the B-only arm is launched (terminal, `AUTO_PIPELINE_COMPACT_WINDOW=0 bash .claude/scripts/auto-pipeline.sh --to-pr <plan>`, and resumes the same way) and that a run whose `compaction window:` lines differ is left out of the comparison.
4. [Minor] The usage test can use `bash auto-pipeline.sh --help` (auto-pipeline.sh:1044), but `usage()` exits 1 (line 111): the test must accept exit code 1. A one-word note in the test item avoids a false failure.

### Edge cases the plan should address

- A compaction in the verify, document, ship or finish session of a real report (sections after `## Timeline`, launcher lines with a date prefix after the last section) — the phase context must come from the real last lines.
- Model-written Timeline lines that start with `Step ` but are not `Step <n>: done|skipped — ` — they must not count as Step lines.
- A B-only run resumed from the dashboard (service env, default 200k) — one run with both arms.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (except the "launcher's own pattern" claim: `now()` has a date, `clock()` has none — blocking 1)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — the commands exist and have allow rules (`Bash(node --test*)` settings.json:37, `Bash(grep *)` :25, `Bash(node .claude/scripts/changelog-validate.mjs*)` :45; no deny rule matches), but the hook tests run on a fixture where `## Timeline` is the last section, so they cannot fail for blocking 1

```
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define "Timeline lines" in step 2 as every report line, in file order, that matches ^- (\d{4}-\d\d-\d\d )?\d\d:\d\d:\d\d — (the ## Timeline section plus the launcher's and the hooks' lines appended after the last section); take the last 5 lines and the Step lines from that list. Drop the claim that clock() is "the launcher's own pattern" (the launcher's now() writes a date and time). In step 14 write "in the report", not "in its Timeline". Add a post test whose report has ## Implementation and ## Tests after ## Timeline and the line "- 2026-12-10 10:00:00 — fresh session for verify started" at the end of the file; additionalContext must hold it. (evidence: .plans/auto-runs/20261208-162824-fresh-session-every-step.md lines 16, 81-187, 182, 183, 197; auto-pipeline.sh:113, 812, 815; test/bootstrap-project.test.mjs:4322-4324)

SHOULD FIX:
1. Parse Step lines only as ^Step (\d+): (done|skipped) — after the time; add a test where "Step 0 preflight passed" and a later "Step 3 checks on the merged tree" are not Step lines and do not replace "Step 3: done — c". (evidence: grep of "— Step " in .plans/auto-runs/*.md, for example 20261201-163115-suite-marks.md)
2. Guard the usage() sed range against a silent merge with parent items 4 and 5: assert that the usage output ends with the last # header line before set -euo pipefail, or name the hazard in the PR body. (evidence: auto-pipeline.sh:111)
3. In step 14, say how the B-only arm is launched (terminal launch and resume with AUTO_PIPELINE_COMPACT_WINDOW=0; the dashboard passes no AUTO_PIPELINE_* variable) and that a run whose "compaction window:" lines differ is left out of the comparison. (evidence: apps/dashboard/server.mjs:1001-1011)
4. In the usage test item, accept exit code 1 of --help / usage(). (evidence: auto-pipeline.sh:111, 1044)

ADD THESE EDGE CASES:
- A compaction in a verify, document, ship or finish session of a real report (sections after ## Timeline, dated launcher lines after the last section).
- Model-written Timeline lines that start with "Step " but are not Step <n>: done|skipped lines.
- A B-only run resumed from the dashboard, which mixes both arms.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261209-024005-compaction-inside-a-step-validation-claude-3.md
