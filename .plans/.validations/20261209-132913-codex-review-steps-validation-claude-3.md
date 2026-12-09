**Validation round:** 3

## Plan validation: 20261209-132913-codex-review-steps.md

**Verdict:** APPROVE WITH CHANGES

Focus of this round: the owner answers since round 2 (Question 1 A: workspace-write, no network; Question 2 A: hook checks in the verify session; change 1A: the option labels `Both (today)` / `Codex only` and `Claude (today)` / `Codex`, stored values `claude` / `codex`). The current plan is byte-identical to `.plans/.validations/20261209-132913-codex-review-steps-pre-round-3.md`; the diff from `pre-round-2` was read.

Result: the answers are applied consistently inside the plan (Goal, Context, Decisions, Deviations, Step 1, Step 3, Step 6, Step 12 items 3 to 6, Step 13, Step 15, Tests, Browser test). The old A/B text and the `NEEDS DECISION` rule of Steps 12.3 and 13 are gone. The gaps are outside the plan body (the sub-parent still lists both questions as open) and one place where "no network" depends on an unstated Codex default.

### Blocking issues

None.

### Non-blocking concerns

- [Owner decision / consistency] "No network" (Question 1 A) is not written into the command. The decision says "reaches no network, also not localhost" (plan:42), but Step 12 item 3 (plan:188) runs only `<codex> exec --sandbox workspace-write …`. It relies on the Codex default for `sandbox_workspace_write.network_access`; a `~/.codex/config.toml` with `network_access = true` turns network on without any sign in the run. The pre-round-2 Option B text used `-c sandbox_workspace_write.network_access=true`, so the plan already knows the key. The Codex default itself is not verified here (no Codex docs in the repo). — Suggestion: add `-c sandbox_workspace_write.network_access=false` to the Step 12 item 3 command, the Goal example (plan:22) and the render test (plan:226). The allow rules `Bash(codex exec*)` and `Bash(~/.local/bin/codex exec*)` (`.claude/settings.json:41,43`; `render.mjs:490-491`) still match.
- [Parent plan consistency] The sub-parent still lists both answered questions as open. `.plans/20261209-132913-codex-per-step-parent.md:25-28` (`## Open decisions`: the sandbox; where the hook checks run), while the child says "Open decisions this plan does not take: none" (plan:31). Item 2 of the sub-parent (`codex-per-step-parent.md:19`) says a test step with a Browser test runs on Claude "until the sandbox question (8a, Question 1) allows a local browser". Under answer A that question is closed and no local browser is allowed. — Suggestion: in the sub-parent, move both answers to `## Decisions taken by the owner` (2026-12-09: Q1 A, Q2 A, labels 1A), leave `## Open decisions` as "None", and reword item 2 ("runs on Claude: the sandbox has no network (8a, Question 1 A)").
- [Stale text] Decision "Split item 8 …" (plan:45) says "the parent plan item 8 is not edited here: the conductor or the owner links `.plans/20261209-132913-codex-per-step-parent.md` from it". The grandparent already links it (`.plans/20261208-161147-pipeline-diet-3-parent.md:128`). — Suggestion: drop the clause or write "the grandparent item 8 links it".
- [Labels vs. what runs] The labels say what runs only in a repo whose verify has the Codex review. `Both (today)` is wrong for a repo with `pipeline.codexInVerify: false` or the codex module off: that repo runs Claude only. `Codex only` there has no effect: `--code-review-engine` does not render (plan:56, `render.mjs:998`). The setting is global (plan:46), so one card serves both kinds of repo. — Suggestion: one sentence in the card foot (Step 6) and in the docs (Step 15): "A repo without Codex in verify runs Claude only, whatever the select says."
- [Text detail] The Goal hint text (plan:19) has no full stop at the end. `codexUsageText()` (plan:162) and its test (plan:219) end with `.`. — Suggestion: align the Goal example.

### Edge cases the plan should address

- Codex `--fix` writes tests, then a fallback (for example `INVALID (sandbox: network)`) runs the Claude test review on a tree that still holds the Codex tests. Step 12 item 5 says "never undo the change", so the Claude review sees them as part of the branch. Say in item 4 that the Claude test review keeps, fixes or deletes those test files like any other branch test, and that the Tests row names them. This matters because a test that needs a socket and that Codex could not run is now in the tree without a check.
- A `~/.codex/config.toml` that turns network on (see the first concern). Without the explicit `-c … =false`, the owner's "no network" answer is not guaranteed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked this round: `runLauncher()` env at `apps/dashboard/server.mjs:1011`, `GATE_FILE` :3002, `writeJsonFile` :4276, `loadGate`/`saveGate` :4339-4343, `usageCodex()` window shape `{ pct, resetsAt, at }` :4825-4847, `/api/launch-gate` rows :7456 and :7653; the `settingsDirty` line `page/app.js:4720` and its assertion `test/dashboard.test.mjs:1021`; `fresh_flag()`/`fresh_args()` and the launch and resume prompt lines of the template `auto-pipeline.sh:646-665,1072-1079,1176,1270-1271`, `sed -n '2,39p'` :113; `CODEX_IN_VERIFY`/`MOD_TEST_REVIEW` `render.mjs:996-1004`; test-review Step 0 crash recovery and Step 1 "Never write a substitute review yourself"; `## Launch queue` files line `docs/plans-dashboard.md:173`)
- [x] Reference implementation mirrored, deviations justified (the workspace-write deviation now cites Question 1 A)
- [x] Breaking changes for changed symbols listed (consumer search done in rounds 1-2; nothing new this round)
- [x] Wiring & registration matches the code
- [ ] Scope stays inside the goal; no open decision is taken silently (inside the plan yes; the sub-parent still lists the answered questions as open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local server with no sign-in, as `/api/launch-gate`; 400 cases listed)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (labels and values come from `engines.mjs` through `GET /api/engines`; the page has no copy)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` :38, `Bash(node .claude/scripts/changelog-validate.mjs*)` :46, `Bash(node .claude/scripts/check-slot.mjs *)` :36 of `.claude/settings.json`; no deny rule matches). The Step 12 commands of the rendered skill have rules too: `git status*`, `git hash-object*`, `git rev-parse*`, `ls *`, `cp .plans/*`, `mkdir -p .plans/*`, `codex exec*` (`render.mjs:490-491,656-663`).

```
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make "no network" (owner answer to Question 1, option A) explicit. Add `-c sandbox_workspace_write.network_access=false` to the `codex exec --sandbox workspace-write` command in Step 12 item 3 and in Goal example step 4. Add it to the Step 2.5 items checked by the render test in Tests. Then a ~/.codex/config.toml with network on cannot override the answer. (evidence: plan:42, plan:188, plan:22, plan:226)
2. In the sub-parent .plans/20261209-132913-codex-per-step-parent.md, move both answered questions to "## Decisions taken by the owner": 2026-12-09, Q1 A workspace-write with no network; Q2 A, the checks run in the verify session; the labels change 1A. Set "## Open decisions" to None. Reword item 2: a test step with a Browser test runs on Claude because the sandbox has no network (Q1 A); remove "until the sandbox question allows a local browser". (evidence: codex-per-step-parent.md:19, :25-28; plan:31)
3. In the decision "Split item 8 …", remove "the conductor or the owner links … from it": the grandparent item 8 already links the sub-parent. (evidence: plan:45; .plans/20261208-161147-pipeline-diet-3-parent.md:128)
4. Add one sentence to the card foot text (Step 6) and to the docs section (Step 15): a repo without Codex in verify (codex module off, or pipeline.codexInVerify false) runs the Claude code review only, whatever the code-review select says. Add a matching assertion to the engine-card test. (evidence: plan:56, plan:163, render.mjs:998)
5. End the Goal example hint text with a full stop, so that it matches codexUsageText(). (evidence: plan:19, plan:162)

ADD THESE EDGE CASES:
- After a Codex --fix wrote tests and a fallback then sends the step to the Claude test review: the Claude review treats the Codex test files like any other branch test (keep, fix or delete them), and the Tests row names them.
- A ~/.codex/config.toml that turns network_access on: the explicit -c flag keeps the run without network.

Do not change anything the validation did not flag.
```
