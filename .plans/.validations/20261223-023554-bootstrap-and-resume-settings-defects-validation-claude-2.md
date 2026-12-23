**Validation round:** 2

## Plan validation: 20261223-023554-bootstrap-and-resume-settings-defects.md

**Verdict:** NEEDS REWORK (one blocking item, a small fix in Step 12 and its tests)

### Blocking issues
- [Discrepancy / race] Step 12 does not end the old limit stop when the limit-stopped session was compacted. — `apps/dashboard/core/watch.mjs:201-215`: with a `-> compacting session <id>` marker, `lastSession()` removes every line from the marker up to the next init line of another session id. With no later Claude session (`next < 0`), it removes everything up to the end of the log. The resume writes `<time> codex test: started` after that marker (`auto-pipeline.sh`, `codex_step()`, `echo "$(now) codex $1: started …" >> "$4"`), and no Claude init line follows. Step 12 looks for the Codex line "after the lines of the `/compact` session are gone", so the line is gone too. — `compact_session()` writes the marker for each ended session of 150k tokens or more (`COMPACT_MIN_TOKENS`), also when the session stopped at a limit and the compaction then fails. In that common case `runLimitStop()` still gives the old stop after a Codex-only resume that ended `FAILED: test`. `limitResumeDue()` (`features/watcher/limit-resume.mjs:59`) is then true when no record of that stop is saved (a resume by hand), and the watcher resumes a run that must wait for a check by hand. This is the defect that Step 12 must stop. The planned tests have no marker, so they pass with the defect. — Fix: look for the Codex line in the whole log text before the `/compact` cut: a Codex start line after the last init line of the log and after the last `-> compacting session` marker gives `{ objs: [], sessionId: null }`. Add tests with the marker, with and without an init line of the compaction.

### Non-blocking concerns
- [Discrepancy] Step 8 says that the launcher sets `BLOCKED: preflight` "before any session". That is false for a resume. — The resume branch also calls `block_preflight "$report" "$problem"` after `worktree_problem … resume`, and `block_preflight()` replaces the whole status line. A run with `BLOCKED: start <name>, then resume` (pipeline `SKILL.md:77`) or `FAILED: implement` that then fails one resume preflight has the status `BLOCKED: preflight`. The next resume no longer sees the stop state and can start Codex. D4 and the "Out of scope" note on services depend on that stop state. — Exempt `BLOCKED: preflight` only when the report has no `pipeline session started` line; else keep Claude. Add one test for each case.
- [Scope] `FAILED: install — see log` is also set by the launcher before any session (launch branch, after a failed install). Step 8 keeps such a run on Claude, although no step ran. — Give it the same exemption (no `pipeline session started` line), or say in D4 that this is on purpose.

### Edge cases the plan should address
- A limit-stopped session with a failed `/compact` (marker, error text, no init line), then a Codex-only resume that fails — the old stop must not count.
- A limit-stopped session with a compaction that wrote its own init line, then a Codex-only resume that fails — the same.
- An old Codex step, then a Claude session that a limit stopped, then its compaction — the stop must still count, so the auto-resume keeps working.
- A resume whose preflight fails after `BLOCKED: start <name>` or `FAILED: implement` — the earlier stop state is lost from the status line.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the "before any session" claim)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `mcpServersFromRepo`, `lastSession`, `runLimit`, `runLimitStop`, `lastDenial`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the marker case of Step 12 has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no deny rule matches)
- [x] Release note step present

Not verified: no test was run (review by reading). The end-to-end example was traced in the code only: a missing result block gives `gate: skipped` with exit 0, then a `finish` fallback, then one Claude session with `--start-at=test`, as the plan says.

```
Update the plan at .plans/20261223-023554-bootstrap-and-resume-settings-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 12, look for the `codex (implement|test): started` line in the whole log text, before the `/compact` lines are removed: when it comes after the last init line of the log and after the last `-> compacting session` marker, lastSession() gives `{ objs: [], sessionId: null }`. The current cut removes every line after the marker when no other session follows, so the Codex line is lost and the old limit stop counts again. Add watch.test.mjs cases with the marker (compaction with an init line, and with an error text only). (evidence: apps/dashboard/core/watch.mjs:201-215)

SHOULD FIX:
1. In Step 8, exempt `BLOCKED: preflight` only when the report has no `pipeline session started` line, and correct "the launcher sets that one before any session": a resume preflight also sets it and replaces an earlier stop state. Add a test for both cases. (evidence: auto-pipeline.sh template, resume branch, `block_preflight "$report" "$problem"`)
2. Give `FAILED: install` the same exemption, or say in D4 that it stays on Claude on purpose. (evidence: auto-pipeline.sh template, launch branch, `## Status: FAILED: install — see log`)

ADD THESE EDGE CASES:
- A limit-stopped session with a failed or a good /compact, then a Codex-only resume that fails: no limit stop.
- An old Codex step, then a Claude session that a limit stopped, then its /compact: the stop still counts.
- A failed resume preflight after `BLOCKED: start <name>` or `FAILED: implement`: the next resume stays on Claude.

Do not change anything the validation did not flag.
```
