## Plan validation (codex): 20261208-105044-conductor-chat-notes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data] The proposed report reader takes only list lines, but existing reports can put the question itself in a `### Question` heading. The pipeline also asks for the question exactly as written, rather than a list-only format — [.plans/20261129-085803-pipeline-finish-step.md](/Users/gorantubic/Workspace/claude-config/.plans/auto-runs/20261129-085803-pipeline-finish-step.md:170), [pipeline template](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:206) — a stopped run can send no question, or send option bullets without the question. Define how to extract a useful question summary from the existing format and test it.
- [Data] The watcher step always reads the pipeline report path, but generic projects use `runReportFile()` under `stateDir` — [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:599), [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:714) — generic runs can produce outcome events without their available brief. Select the report path by project type and test both types.
- [Project rules] The new POST requires a project and plan slug, but the specified route does not use `planPost()` — [apps/dashboard/AGENTS.md](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:5), [plan step 6](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:132) — this conflicts with the dashboard route rule. Use `planPost()` and reconcile its 400 response with the proposed guard tests.
- [Duplicate side effects] `addEvents()` writes the queue first and then writes and compacts the event log; a later log failure throws after the queue write — [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3094) — step 6 returns 500 and invites a retry even though the note was queued, so the conductor can receive duplicates and the rate counter is not advanced. Define the queue write as the success boundary, handle subsequent log failures explicitly, and test that failure and retry behavior.
- [Verification] The browser-test server command starts with `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0`, while the fixed pipeline allowance starts with `DASH_PORT=* node apps/dashboard/server.mjs*` — [plan browser test](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:166), [auto-pipeline.sh](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:68) — the specified command has no matching checked-in allow rule and can block the headless run. Specify an allowed invocation or add the appropriate allowance.

### Non-blocking concerns

- [Verification] `node apps/dashboard/dash.mjs tell` is intentionally expected to exit 2, so the plan should distinguish that expected failure from a failed verification command and state how its output and status are checked — [plan verification](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:177).
- [References] The plan’s example claims the note is appended to both files, but the end-to-end test describes formatted event text in `events.jsonl`; that file stores JSON events — [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3092). Assert the JSON fields in the log and the formatted line in the batch.

### Edge cases the plan should address

- A `## Questions` section with `### Question` headings and option bullets — retain the question rather than presenting options as standalone questions.
- A generic project’s stopped run — read its report from its actual location.
- A successful queue append followed by an event-log write failure — avoid reporting the note as unqueued and duplicating it on retry.
- A report with `~~~` fenced examples — the existing watcher parser recognizes both fence styles; examples should not become brief items.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and test extraction of useful question summaries from existing reports that use ### Question headings and option bullets, without presenting the options as standalone questions. Keep compatibility with the pipeline's instruction to preserve questions as written. (evidence: .plans/auto-runs/20261129-085803-pipeline-finish-step.md:170; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:206)
2. Select the run report path by project type and test both pipeline and generic projects. (evidence: apps/dashboard/server.mjs:599; apps/dashboard/server.mjs:714)
3. Use planPost() for the new project-and-slug POST route, and reconcile its 400 validation response with the route and tests. (evidence: apps/dashboard/AGENTS.md:5; apps/dashboard/server.mjs:7103)
4. Make the successful queue append the explicit success boundary; define how a later event-log failure is handled without incorrectly reporting that the note was not queued, and test the failure and retry behavior. (evidence: apps/dashboard/server.mjs:3094)
5. Specify a browser-test server invocation covered by a checked-in headless allow rule, or add an appropriate allowance. (evidence: .plans/20261208-105044-conductor-chat-notes.md:166; .claude/scripts/auto-pipeline.sh:68)

SHOULD FIX:
1. Specify how to check the expected exit status 2 and usage output of the bare dash tell command without treating that expected status as a verification failure. (evidence: .plans/20261208-105044-conductor-chat-notes.md:177)
2. Assert JSON event fields in events.jsonl and the formatted event line in the conductor batch. (evidence: apps/dashboard/server.mjs:3092)

ADD THESE EDGE CASES:
- A Questions section with ### Question headings and option bullets.
- A stopped generic-project run with its report in stateDir.
- A successful queue append followed by an event-log write failure and a retry.
- Report examples inside ~~~ fences, as well as ``` fences.

Do not change anything the validation did not flag.
```