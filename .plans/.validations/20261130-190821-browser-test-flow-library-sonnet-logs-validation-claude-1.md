**Validation round:** 1

## Plan validation: 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / pipeline rule] Step 11 tells the session to "send it the next round with SendMessage". The pipeline skill that runs `/skill-3-test` headless forbids exactly this. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:37` ("Never send a `SendMessage` correction to a helper that has finished, and do not wait for it to "resume".") and the rendered copy `.claude/skills/skill-auto-pipeline/SKILL.md:32`. — An Agent-tool subagent has finished when it returns its report, so round 2 and round 3 of item 5 (`skill-3-test/SKILL.md:147`) would go to a finished helper. Under the pipeline rule the session must not do that, so the two texts contradict each other. The run can stall, or it can skip the retest rounds. — For each round (max 3), start a new Sonnet subagent. Give it the previous round's report path, `items.json` and `QA_DIR`, so that it retakes only the changed screens. Remove the SendMessage wording.

- [Discrepancy] Step 11 says "Run items 3–5 in one subagent … you fix the findings of item 4". But item 4 is the fix step (`skill-3-test/SKILL.md:137-146`: "fix it now, without asking. Add a unit test…"). — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:137-147`. — An implementer cannot tell whether the subagent edits code (Sonnet fixes plus unit tests, outside the session's control) or only tests. — Write it exactly: the subagent runs item 3 (one round of testing) and returns the findings. The session does item 4 (fixes, unit tests, scoped tests). Item 5 means a new subagent per round. Items 1, 2 and 6 stay in the session.

- [Discrepancy] Step 3 calls `saveJson("log-<n>.json", …)`. `saveJson` adds `.json` itself, so the file would be `log-<n>.json.json`. The skill text (step 8: "`close()` saves `log-<n>.json`") would then name a file that does not exist. — `skills/browser-usability-test/scripts/lib.mjs:421-425` (`const file = join(OUT_DIR, `${name}.json`)`). — Wrong file name; the agent reading the doc does not find the log. — Call `saveJson("log-<n>", …)`, or write the file with `runFile()`.

- [Tests / harness] The new `resolve` case in `test/browser-usability-profile.test.mjs` needs ajv, but the plan does not give it the existing `needsAjv` guard. — `test/browser-usability-profile.test.mjs:51-55` (ajv is "one of the skill's own packages … A fresh worktree does not have them"), `:117` (the existing resolve test carries `needsAjv`), `profile.mjs:195` (`QA_PROJECT` → `readProject()` → schema check → `schemaValidators()` throws "ajv is not installed", `profile.mjs:105-109`), `.gitignore:3` (`node_modules/`). — In a pipeline worktree (fresh, no `skills/browser-usability-test/node_modules`) the case fails, and `npm test` and the Step 3 gate fail. — Mark the `resolve … flows` case `needsAjv`. Write its own profile with `writeProfile(<name>, { app: { url: 'http://localhost:5173' } })` first. Keep the two `listFlows()` cases unguarded, because `listFlows` reads no `project.json`.

### Non-blocking concerns

- [Edge case / race] Step 3: "`<n>` counts up per run folder". The plan gives no algorithm. Two scripts that close at the same time in one `QA_DIR` (parallel flows, or `api.mjs` that launches and closes during a flow) can both pick the same `<n>` and overwrite each other. — `lib.mjs:43-46` (one `OUT_DIR` per project and account). — Name the file after the script and a timestamp (`log-<script basename>-<ms>.json`), or create it with the `wx` flag and try the next number on `EEXIST`. State the rule in the plan.
- [Tests for logic changes] The new logic in `close()` (numbering, save, catch) has no test. The Harness constraints section says "The manual check under **How to verify** (a smoke run against any local app) covers it", but the How to verify block (plan lines 141-149) has no smoke command. — Put the save-and-number logic into `log-summary.mjs` as a pure helper (for example `saveLogSummary(dir, log)`, Node `fs` only) and unit-test it on a temp folder (two calls give two files, a write error does not throw). Or add the smoke command, or remove the false claim.
- [Breaking change, not listed] `close()` prints the count line to stdout. `smoke.mjs` says "Output: summary JSON on stdout" (`scripts/smoke.mjs:7`, prints it at `:68`, then `close()` at `:71`), so its stdout stops being pure JSON. `api.mjs:25-27` now prints a `log:` line before `HTTP <status>` and writes a `log-<n>.json` for a token fetch only. — Print the count line to stderr (as `step()` does, `lib.mjs:671`, and as the 429 warning does), and list `smoke.mjs` and `api.mjs` under Breaking changes.
- [Duplicate warning] `close()` calls `summarizeLog()` again, so a script that already calls it (`smoke.mjs:66`, `references/patterns.md:52`) prints the 429 warning twice. — Acceptable, but mention it, or let `close()` reuse a summary that the script passes in.
- [Wiring table] Step 2 re-exports `summarizeLog` and `logLine` from `lib.mjs`. The Wiring table (plan line 79) says only `summarizeLog`. Make them match.
- [Subagent brief] Step 11 gives the subagent "the plan's Browser test section, the paths and the answer table". It must also get the command form of line 111 (full home path, `run.mjs <abs path>`, never `node flow.mjs`, "Run scripts write only into `QA_DIR`") and the "Rules for every run" block (`skill-3-test/SKILL.md:111`, `:132-135`). Without them a headless subagent is denied, or tests one width only.
- [Not verified] The plan assumes that a subagent started with `model: "sonnet"` runs "at the session effort" and inherits the run's allow rules (`auto-pipeline.sh:62` `RUN_EXTRA_ALLOW`). Within this review's limits I cannot prove this. A pipeline run with a Browser test section (a request log that shows the subagent's model, and no denied `node …/scripts/*` commands) would prove it.
- [Naming] The existing pattern saves step results as `flows.json` in `QA_DIR` (`references/patterns.md:40,53`, `saveJson("flows", results)`). The new profile folder `flows/` and the resolve key `flows` use the same word for a different thing. Consider `library/`, or rename the pattern's file.
- [listFlows spec] "its first `//` comment line" — say whether this is the first line of the file or the first line that starts with `//`. A script that starts with an `import` line gets `about: ""` under the first reading. The test (plan line 120) checks only the case "the comment is line 1".
- [Library import path] A library script in `~/.claude/browser-usability-test/projects/<project>/flows/` must import `lib.mjs` by absolute path (`references/patterns.md:3,25`). Say this in the `references/profile.md` and SKILL.md text of steps 8 and 10, so that a saved script runs in place.
- [Docs test] The test at `test/browser-usability-profile.test.mjs:128-135` requires every `browser-usability-test/projects/<x>/` path in `references/profile.md`, `SKILL.md` and `README.md` to be `<project>`. The new text of steps 8 and 10 must write `projects/<project>/flows/`, never a sample name such as `shop`.
- [logLine content] The example line leaves out `throttled` (429). That is the count that makes the evidence after it unreliable (`lib.mjs:178-181`, SKILL.md:81). Add it to the line when it is not 0, and to the test.
- [Measurements] The Goal table compares variants that change two things at once ("Opus low + reused scripts"). The chosen setup (Sonnet + library) was not measured, and the evidence is outside the repo. This is acceptable as owner context, but "about 70%" is a claim about Opus low, not about the shipped setup.
- [Rendered copy] The plan correctly leaves `.claude/skills/skill-3-test/SKILL.md` unchanged (headless runs cannot write `.claude/`, `skill-auto-pipeline/SKILL.md:30`). The run report should list "re-render skill-3-test via the bootstrap upgrade" under Open items, so that this repo's own Step 2.5 (`.claude/skills/skill-3-test/SKILL.md:86-92`) gets the change.

### Edge cases the plan should address

- Two scripts close in the same `QA_DIR` at the same time — the log file numbers collide and one log is lost.
- `close()` runs when `log` has an empty `requests` object or empty arrays — `logLine()` must give all counts 0 (covered), and `summarizeLog()` must not throw.
- The `flows/` path exists but is a file, or cannot be read — `listFlows()` should return `scripts: []` rather than throw, because `resolve` runs in the pipeline preflight (`auto-pipeline.sh:346-349`) and a throw there blocks every run of the project.
- `flows/` has subfolders or `.mjs` files that are symlinks — decide whether `listFlows` lists only top-level regular files. `run.mjs:21-26` checks the real path, so a symlink out of the store is refused at run time.
- A library script that holds a password or a real tenant name — the save rule says "no secrets", but nothing checks it. The store is outside the repo, so this does not touch the public repo; state it as the reason.
- A subagent round that returns no report (crash or timeout) — the session must start a new one or report `BLOCKED — browser test (<reason>)`, never "skipped" (`skill-3-test/SKILL.md:109`).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (exist: `summarizeLog`, `notesFile`, `projectDir`, `resolve`, `saveJson`, sections 0.2/3/7, report "Findings"; wrong: the `saveJson("log-<n>.json")` call, and the "manual check under How to verify")
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done: `smoke.mjs` stdout JSON and `api.mjs` output are not listed)
- [ ] Wiring & registration matches the code (`logLine` re-export missing from the table)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md` has no browser-test or model entry)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected (`log-summary.mjs` uses Node built-ins only)
- [x] Public repo: no private data respected (the project scripts stay in the home folder; the fixtures are made up)
- [x] Global rules affect every project respected (an optional library, one line in the template)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the save logic of `close()` has no test; the resolve case lacks the ajv guard)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (they are real and `npm test` picks up `test/*.test.mjs`, `package.json:8`; but the grep lines pass on the current tree for `summarizeLog` in lib.mjs, and the smoke check of the harness section is missing)

```
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove "send it the next round with SendMessage" from step 11. The pipeline forbids SendMessage to a finished helper (skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:37). Start a new Sonnet subagent for each browser-test round (max 3), and give it the previous round's report, items.json and QA_DIR. (evidence: skill-auto-pipeline/SKILL.md:37, skill-3-test/SKILL.md:147)
2. In step 11, write exactly who does what: the subagent runs item 3 (one test round) and returns its findings; the session does item 4 (fixes, unit tests, scoped tests) and items 1, 2 and 6; item 5 = a new subagent per round. "Run items 3–5 in one subagent" contradicts "you fix the findings of item 4". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:137-147)
3. In step 3, call saveJson("log-<n>", …) (saveJson appends ".json" itself), so the file is log-<n>.json as the step 8 text says. (evidence: skills/browser-usability-test/scripts/lib.mjs:421-425)
4. In Tests and step 7, mark the `profile.mjs resolve … flows` case with the existing needsAjv guard, and have it write its own profile with app.url first; keep the listFlows() cases unguarded. A fresh worktree has no ajv. (evidence: test/browser-usability-profile.test.mjs:51-55,117; scripts/profile.mjs:105-109,195; .gitignore:3)

SHOULD FIX:
1. Define how <n> is picked so that two closes in one QA_DIR do not collide (wx flag + next number, or script name + timestamp). (evidence: lib.mjs:43-46)
2. Move the save-and-number logic into log-summary.mjs as a pure fs helper and unit-test it, or add the smoke command to How to verify. The Harness constraints section names a manual check that How to verify does not have. (evidence: plan lines 129, 141-149)
3. Print the count line to stderr (like step() at lib.mjs:671), and list smoke.mjs (stdout JSON, scripts/smoke.mjs:7,68,71) and api.mjs (scripts/api.mjs:25-27) under Breaking changes.
4. Add logLine to the Wiring table row of lib.mjs (step 2 re-exports it).
5. In step 11, also pass the subagent the command-form rules (full home path, run.mjs, QA_DIR only) and the "Rules for every run" block. (evidence: skill-3-test/SKILL.md:111,132-135)
6. Say that a library script imports lib.mjs by absolute path, in the SKILL.md and references/profile.md text. (evidence: references/patterns.md:3,25)
7. State that listFlows "about" is the first line that starts with "//" (or the first line only), and test the chosen rule.
8. State that the new SKILL.md, profile.md and README.md text uses only `projects/<project>/` (test/browser-usability-profile.test.mjs:128-135 fails on any other name).
9. Add the throttled (429) count to logLine when it is not 0, with a test.
10. Consider a name other than "flows" for the library: QA_DIR already holds flows.json from the run pattern (references/patterns.md:40,53).
11. Under Steps or Open items, note that this repo's rendered .claude/skills/skill-3-test/SKILL.md gets the change only through the next bootstrap upgrade.

ADD THESE EDGE CASES:
- Two scripts close in the same QA_DIR at the same time: the log file numbers must not collide.
- flows/ is a file or cannot be read: listFlows returns scripts: [] and resolve (the pipeline preflight, auto-pipeline.sh:346-349) does not fail.
- flows/ subfolders and symlinked .mjs files: say whether they are listed.
- A subagent round returns no report: start a new one or report BLOCKED — browser test (<reason>), never "skipped".

Do not change anything the validation did not flag.
```
