**Validation round:** 1

## Plan validation: 20261210-102246-big-file-read-rule.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes / Tests] Step 8 changes the sentence in `AGENTS.md.tmpl` to "…plus the compact-hooks row and the big-file-guard row)". An existing assert then fails, and the plan does not list it. Step 6 even says "No other change there". — `test/compact-hooks.test.mjs:104` `assert.match(readF(repo, 'AGENTS.md'), /A pipeline run may use a project row of this table \([^)]*the compact-hooks row\)/)`; the sentence is at `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:120`. — With the new text, "the compact-hooks row" is followed by " and the big-file-guard row)", not by ")". The regex no longer matches, so `node --test test/compact-hooks.test.mjs` (How to verify line 2) and the full suite fail. — Fix: add this assert to Step 6 and to **Breaking changes**. Change it to `/…\([^)]*the compact-hooks row and the big-file-guard row\)/`, or to two checks (the sentence names "the compact-hooks row", and the sentence ends with "the big-file-guard row)"). Do not write "No other change there".

### Non-blocking concerns

- [Tests / Reference implementation] The plan says the `start_session` Timeline line can only get a text check, because "start_session starts a real `claude -p`". That is not true. `test/bootstrap-project.test.mjs:4552-4566` ("compaction window: every session gets 200000 by default…") already runs `start_session` with a fake `claude` through `chainSetup()`. It checks the Timeline line, its order before "pipeline session started", and the `=0` case. — Suggestion: mirror that test. Check one `big-file rule: on (…)` line per launch and one `off (AUTO_PIPELINE_BIG_FILE_RULE=0)` line, and check that the line comes before `pipeline session started`. The run settings file that the fake claude gets can also prove that `PreToolUse` is present end to end. A text check cannot fail when the `echo` sits on a branch that never runs.
- [Docs: current state only] `run-report.mjs` gains `map`, but three texts still name only four commands: the Commands row `run-report.mjs <timeline or edit or finish or pr-body>` (`skills/bootstrap-project/scripts/render.mjs:633`), the checklist row "Writes the Timeline and `## Finish` lines of a run report…" (`references/checklist.md:23`), and the contracts intro "so the model writes no Timeline or `## Finish` line by hand" (`references/contracts.md:89`). — Suggestion: name `map` / `## File map` in all three. Note: if the plan changes the row at `render.mjs:633`, it must also update `ROWS` in `test/run-report.test.mjs:16`, which holds the exact row text. That is another breaking change to list.
- [Edge case / design] `relFile()` makes the path relative to the hook `cwd`. The map lines use "the path from the repo root" (Step 7). When the session stands in a subfolder (a `cd` that persists), `mapLine()` finds no line, and the log key changes for the same file. — `compact-hooks.mjs:180-185` already solves this with `topLevel(dir)` (`git rev-parse --show-toplevel`). — Suggestion: make the path relative to `topLevel(cwd)` (only on a deny, or always, because the log key needs it too), or say why the plan diverges.
- [Reference implementation] Step 1 says it mirrors "a `main()` that never throws" with `main(argv, stdinText, env)`. `compact-hooks.mjs:330` uses `run(argv, { input, env, cwd, now })`, which returns `{stdout, stderr}` and takes `cwd` as an argument. The plan's signature has no `cwd` fallback for stdin without `cwd`, and no `now` for a fixed `ts` in tests. — Suggestion: mirror `run(argv, { input, env, cwd, now })` → `{ code, stderr, logLine }`, or state the deviation.
- [Edge case] With only `offset`, the read counts as `no-range` even when fewer than 200 lines are left (for example `offset: 1100` in a 1,240-line file reads 141 lines). — Suggestion: allow it when `lines - offset + 1 <= MAX_RANGE`, or keep the rule and say why.
- [Edge case] The hook reads the whole file to count lines on every `Read` of a file that is not in `SKIP_EXT`. A large non-text file (`.zip`, `.sqlite`, `.mp4`, a big log or `.jsonl`) is read into memory on each call, and Claude Code stops the hook at its timeout (60 s by default). — Suggestion: skip files over a size cap (from `statSync().size`, for example 20 MB) as "not checked", and test it.
- [Contracts] The 4,096-byte reason: on macOS/Linux, `O_APPEND` writes to a regular file are not split for small lines, but `PIPE_BUF` is a pipe rule. Also, 1,000 characters of a non-ASCII path can be more than 3,000 bytes after UTF-8 and JSON escaping. — Suggestion: cut `file` by bytes, or say "one `appendFileSync` call per line (one `write` with `O_APPEND`)" without the 4,096 claim.
- [Measurement] Each refusal is a failed tool call (`is_error`) in `run-usage.mjs` (`run-usage.mjs:80`). The `--top` totals "with the failed calls" of the parent **Measurement** section then go up on runs with the rule on. — Suggestion: add one line under Open points or the changelog, so that #101 and item 14 read the failed `Read` count with this in mind.
- [Edge case] Step 1: "`mkdirSync` of its folder … a write error is ignored". It is not clear whether `mkdirSync` is inside the inner `try`. If it is not, the outer `try` exits 0 and the refusal is lost. The Step 2 case "an unwritable `BIG_FILE_LOG` … still exit 2" catches this, but the step text should say it: "mkdirSync and appendFileSync in one inner try".
- [Context] "Big files in this repo today" names `.claude/scripts/auto-pipeline.sh` 1269 (the repo copy). The template that this plan edits has 1278 lines (`wc -l`). Both are true, but the plan edits the template, and the other two numbers are template numbers. Cosmetic.

### Edge cases the plan should address

- Session `cwd` in a subfolder of the worktree: the map line and the log key must still use the path from the repo root.
- A ranged read near the end of the file with only `offset` (fewer than 200 lines left).
- A very large non-text file that is not in `SKIP_EXT`: the cost of the line count, and the hook timeout.
- `limit` as a string or a float (`"150"`, `150.5`): say whether this is "not a positive number" (deny) or a coerced value.
- A path with spaces: the `map` regex `^- (\S+) …` refuses it, so such a file can never get a map line. Say this, or allow the path up to ` (`.
- The run report reaches the hook after the Document phase or at `--cleanup` (the report is missing): `checkReport` throws, and the refusal has no map line. This is covered by "any error → no map line"; add one self-test case.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; one wrong claim: there is no harness for `start_session`)
- [x] Reference implementation mirrored, deviations justified (small silent deviation: `run()` against `main()`)
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/compact-hooks.test.mjs:104` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no change to `apps/dashboard/`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template only; off switch)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the run-report row, the checklist row and the contracts intro do not name `map`)
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. All have rules: `Bash(node --test*)`, `Bash(grep *)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`, with no matching deny rule. Line 2 fails today because of the blocking item.

```
Update the plan at .plans/20261210-102246-big-file-read-rule.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 6 and in Breaking changes, add the assert at test/compact-hooks.test.mjs:104. Its regex /A pipeline run may use a project row of this table \([^)]*the compact-hooks row\)/ stops matching after Step 8 changes AGENTS.md.tmpl:120 to "...plus the compact-hooks row and the big-file-guard row)". Change the regex to expect "the compact-hooks row and the big-file-guard row)", and remove "No other change there" from Step 6. (evidence: test/compact-hooks.test.mjs:104, skills/bootstrap-project/templates/core/AGENTS.md.tmpl:120)

SHOULD FIX:
1. Replace the text-only check of the start_session Timeline line with a test that mirrors test/bootstrap-project.test.mjs:4552-4566 (chainSetup with a fake claude): one "big-file rule: on (over 800 lines, max 200-line ranges)" line per launch before "pipeline session started", and "big-file rule: off (AUTO_PIPELINE_BIG_FILE_RULE=0)" with =0. Remove the claim that start_session cannot run in a test. (evidence: test/bootstrap-project.test.mjs:4552)
2. Name the map command / ## File map in the Commands row at skills/bootstrap-project/scripts/render.mjs:633 (and then update ROWS in test/run-report.test.mjs:16 and list it as a breaking change), in references/checklist.md:23 (the run-report.mjs row), and in the callers sentence at references/contracts.md:89. (evidence: render.mjs:633, checklist.md:23, contracts.md:89)
3. Make relFile() relative to the git top folder of cwd (mirror topLevel() of compact-hooks.mjs:180-185), so that the map lookup and the log key do not depend on a session that stands in a subfolder; or state the deviation. (evidence: compact-hooks.mjs:180)
4. Mirror the run(argv, { input, env, cwd, now }) shape of compact-hooks.mjs:330 for the testable entry, or state why main(argv, stdinText, env) differs. (evidence: compact-hooks.mjs:330)
5. Say in Step 1 that mkdirSync and appendFileSync are in one inner try, so that a log error never removes the refusal.
6. Add a size cap (statSync size, for example 20 MB) above which the hook does not count lines (exit 0, no log line), with a self-test case.
7. Drop or fix the "under 4,096 bytes" reason in Contracts (cut `file` by bytes, or describe one O_APPEND write per line).
8. Add an Open-points line that refusals count as failed Read calls in run-usage.mjs --top, so the #101 and item 14 numbers take it into account. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:80)

ADD THESE EDGE CASES:
- Only offset, with fewer than 200 lines left to the end of the file: allow it, or say why it is a deny.
- limit as a string or a float.
- A path with a space: the map regex refuses it; say so or allow it.
- A missing report (after cleanup): the refusal has no map line and still exits 2 (self-test case).
- Session cwd in a subfolder of the worktree.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
