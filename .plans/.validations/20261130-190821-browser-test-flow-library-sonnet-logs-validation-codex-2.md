## Plan validation (codex): 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Permissions] The plan assigns browser commands to a Sonnet subagent without resolving the pipeline’s Bash permissions. The existing rule audit says subagents do not receive those permissions, while the browser test requires the skill’s commands to run — [skill-4-verify/SKILL.md:116](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:116), [skill-3-test/SKILL.md:111](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:111) — the proposed test can be blocked before it runs — specify and verify a supported execution and permission path, including a failure fallback.
- [Secrets] The saved-summary redaction covers `text`, `url` and `body`, but duplicate request entries contain a `key` built from the request URL, including its query string — [lib.mjs:133](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/lib.mjs:133), [lib.mjs:184](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/lib.mjs:184), [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:100) — a repeated request with a token in its query can write that token to disk — redact every string in the persisted summary, including duplicate keys, and add a regression test.
- [Integration] The plan adds the console and network section to the text report template but does not change the HTML report generator or its input — [plan:109](/Users/gorantubic/Workspace/claude-config/.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:109), [compare.mjs:13](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/compare.mjs:13), [compare.mjs:559](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/compare.mjs:559) — the required report page will omit the new section — define the input and rendering changes, escaping, and tests for the page.
- [Concurrency] The response handler appends an HTTP error only after awaiting its body, but the proposed `close()` summarizes without waiting for pending handlers — [lib.mjs:137](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/lib.mjs:137), [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:103) — a response received before close can disappear from the saved log — track and settle pending response captures before saving, with a bounded failure path and a regression test.

### Non-blocking concerns

- [References] `listFlows()` follows symlinks, but `run.mjs` checks the resolved target against its allowed roots — [plan:104](/Users/gorantubic/Workspace/claude-config/.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104), [run.mjs:21](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/scripts/run.mjs:21) — document or filter scripts whose resolved target cannot run in place.
- [Verification] The plan defers browser-event and subagent execution verification to a later pipeline run — [plan:141](/Users/gorantubic/Workspace/claude-config/.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:141) — add feasible isolated integration tests and clearly report what still needs a real pipeline run. The permission behavior is not verified by this read-only review; a controlled pipeline run would prove it.

### Edge cases the plan should address

- A log save fails or a script exits before `close()` — preserve an explicit “no log” result for that script.
- Multiple scripts and rounds share a `QA_DIR` — associate each saved log with its script and round without confusing older logs with the current run.
- A flow or index is missing, unreadable, or points outside the runner’s allowed roots — continue safely and explain whether it can be copied or run.
- Response-body capture fails or stalls during close — retain the HTTP status and URL, and still close the browser.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify and verify how the Sonnet subagent can execute the browser commands under pipeline permissions, and define a failure fallback. The existing rule says subagents do not get the run's Bash permissions (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:116; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:111).
2. Redact every string in the persisted summary, including duplicate request keys, and add a regression test with a secret in a repeated request URL (evidence: skills/browser-usability-test/scripts/lib.mjs:133; skills/browser-usability-test/scripts/lib.mjs:184; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:100).
3. Add the input, escaped rendering, and tests needed for the HTML report's console and network section; changing the text report template alone does not change compare.mjs (evidence: skills/browser-usability-test/scripts/compare.mjs:13; skills/browser-usability-test/scripts/compare.mjs:559; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:109).
4. Track and settle pending response captures before saving the log, with a bounded failure path and a regression test, so responses received before close are not lost while their bodies are read (evidence: skills/browser-usability-test/scripts/lib.mjs:137; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:103).

SHOULD FIX:
1. Define how listFlows handles symlinks whose resolved targets are outside run.mjs's allowed roots (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104; skills/browser-usability-test/scripts/run.mjs:21).
2. Add feasible isolated integration tests and identify the behavior that still needs a controlled pipeline run (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:141).

ADD THESE EDGE CASES:
- A save fails or a script ends before close: report “no log” for that script.
- Scripts and rounds share a QA_DIR: associate each log with its script and round.
- A flow or index is missing or unreadable, or a flow resolves outside allowed roots.
- A response body fails or stalls: retain status and URL and still close the browser.

Do not change anything the validation did not flag.
```