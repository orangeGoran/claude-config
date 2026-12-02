## Plan validation (codex): 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The new saved summary includes raw HTTP response bodies, URLs and console text, with no redaction before storage or reporting — `skills/browser-usability-test/scripts/lib.mjs:114`, `skills/browser-usability-test/scripts/lib.mjs:139`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94` — authentication responses, query strings or console messages can contain secrets; the plan makes their persistence automatic on every close. Specify and test redaction before writing or reporting, including response bodies, URLs and free text.
- [Signature] Step 3 passes `log-<n>.json` to `saveJson()`, which appends `.json` itself — `skills/browser-usability-test/scripts/lib.mjs:421`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94` — the result is `log-<n>.json.json`, so the documented file name and reader instructions are wrong. Pass a name without the extension and test the resulting path.
- [Integration] The requested report names the step for every entry, but the collector records the segment only in duplicate-request counts; console, page-error, failed-request and HTTP entries have no step field — `skills/browser-usability-test/scripts/lib.mjs:112`, `skills/browser-usability-test/scripts/lib.mjs:134`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:100` — the report cannot reliably attribute entries to steps. Define how each event captures its step, including asynchronous response handling, and test it.
- [Integration] The flow library uses `QA_HOME`, but `run.mjs` accepts only temp roots and `~/.claude/browser-usability-test` — `skills/browser-usability-test/scripts/profile.mjs:34`, `skills/browser-usability-test/scripts/run.mjs:21`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:99` — a library in a custom profile store cannot run in place as promised. Define a safe runner integration for the configured store and test both allowed and rejected paths.
- [Verification] The plan says a manual smoke run covers `close()`, but **How to verify** contains no smoke command or acceptance check, and **Browser test** is `None` — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:126`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:132` — neither the new write nor its numbering and failure handling is verified. Add an executable verification using a controlled local app or an automated harness, with assertions for saved content, multiple closes and save failure.
- [Data safety] Numbering files by counting up in a shared `QA_DIR` has no atomic allocation rule — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94`, `skills/browser-usability-test/scripts/lib.mjs:43` — concurrent scripts can select the same name and overwrite evidence. Specify collision-safe creation and test concurrent writers.

### Non-blocking concerns

- [Side effects] Existing smoke and example scripts already call `summarizeLog()` before `close()` — `skills/browser-usability-test/scripts/smoke.mjs:66`, `skills/browser-usability-test/references/patterns.md:52` — a throttled run would print the existing warning twice. Define one owner for that warning.
- [Wiring] The template says the subagent runs items 3–5 while the parent fixes item 4 — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:102`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:139` — clarify the handoff and who controls the three-round limit. Add a template test for the rendered instructions.

### Edge cases the plan should address

- A script fails before `close()` or `launch()` fails during login — explain whether logs can be saved and how the report signals missing evidence.
- A response arrives while closing — ensure pending response-body collection is complete before the summary is saved.
- A flow directory or script is unreadable, or an `.mjs` entry is a directory or symlink — define whether resolution skips it or reports an error.
- Existing `QA_DIR` contains logs from a prior run — distinguish current evidence from older files.
- A save fails — report missing log evidence without preventing browser cleanup.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify and test redaction before summaries are saved or reported, covering HTTP response bodies, URLs and console or error text. The collector can include sensitive values in those fields (evidence: skills/browser-usability-test/scripts/lib.mjs:114, skills/browser-usability-test/scripts/lib.mjs:139, .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94).
2. Pass a name without the .json extension to saveJson() and test the resulting file path; saveJson() appends the extension (evidence: skills/browser-usability-test/scripts/lib.mjs:421, .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94).
3. Define and test step attribution for each collected event, including asynchronous responses, so the report can name its step (evidence: skills/browser-usability-test/scripts/lib.mjs:112, skills/browser-usability-test/scripts/lib.mjs:134, .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:100).
4. Define a safe runner integration for flows in a custom QA_HOME and test allowed and rejected paths (evidence: skills/browser-usability-test/scripts/profile.mjs:34, skills/browser-usability-test/scripts/run.mjs:21, .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:99).
5. Add an executable controlled-local-app verification or automated harness for close(), with assertions for saved content, multiple closes and save failure. The stated manual smoke check is absent (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:126, .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:132).
6. Specify collision-safe log-file creation and test concurrent writers sharing QA_DIR (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:94, skills/browser-usability-test/scripts/lib.mjs:43).

SHOULD FIX:
1. Give the throttling warning one owner so scripts that already summarize do not print it twice (evidence: skills/browser-usability-test/scripts/smoke.mjs:66, skills/browser-usability-test/references/patterns.md:52).
2. Clarify the parent/subagent finding and retest handoff and the owner of the three-round limit; add a rendered-template test (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:102, skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:139).

ADD THESE EDGE CASES:
- A script fails before close(), or launch() fails during login; state how missing log evidence is reported.
- A response is still being collected during close(); ensure the saved summary includes completed events.
- A flow directory or entry is unreadable, a directory or a symlink.
- QA_DIR already contains logs from a previous run.
- A log save fails; report the missing evidence while still closing the browser.

Do not change anything the validation did not flag.
```