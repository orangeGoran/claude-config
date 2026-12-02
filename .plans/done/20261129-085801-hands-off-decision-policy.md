# Plan: Decision policy and the two-section decision sheet (hands-off plan 1)

- **Base**: main
- **Parent**: .plans/20261127-233245-hands-off-pipeline-parent.md

## Goal

A "to PR" run sorts each decision by a written policy of the owner's standing answers. The decision sheet then has two sections: **Needs you** (the few risky items that only the owner can decide, unticked, in the owner's question format) and **Decided by policy** (ticked notes: what the policy or the plan decided, with the rule and the state of its action). This is entry "### 1. Decision policy and the two-section sheet" (Parts A and B) of the parent plan. The owner can try it on the next run: the sheet shows what the policy decided and what needs a person, before any action is automatic (plan 3, the finish step, does the actions later).

Example, end to end (made-up values):
1. The owner launches `20261201-090000-invoice-filter` of `acme/web` in "to PR" mode. `/skill-2-implement` reports one open question: "Default sort of the new list: by date (A) or by amount (B)".
2. The Needs decision section of `skill-auto-pipeline` reads `.claude/decision-policy.md`. The question is a `product choice`, a "Decided by policy" kind. The run takes option A, does the skipped step, adds `- Default sort of the new list: option A (by date). Decided by policy: product choice.` under `## Decisions taken for the owner` in the plan, and writes the Timeline line `policy: product choice: A (Default sort of the new list)`. The run does not stop.
3. Verify ends with one deferred finding F3 (a missing empty state), and the run added a migration that drops the column `invoices.legacy_total`, which the plan does not name.
4. The decision sheet has `## Needs you` with one unticked item: `- [ ] 1. Production data: the run drops the column invoices.legacy_total. OK?`, with the facts, an example step by step, option A (recommended), option B and why A, indented under it. Status: 🔴 1 item needs you.
5. `## Decided by policy` has `- [x] 2. Decided in the plan: invoices filter by status only.`, `- [x] 3. Deferred finding F3 (src/invoices/list.tsx:40): no empty state. Rule: fix it in one more round. action: open (fix in one more round)` and `- [x] 4. Product choice: default sort by date. Rule: ship A, ask the PO on the ticket. action: open (comment on #31 for ana-po)`.
6. The "Decision Sheet" CI check sees one `- [ ] 1.` line and fails until the owner ticks box 1 (option A) or comments "B" and runs `/pr-feedback`. The dashboard PR tab shows the `## Needs you` section first (it shows the first `##` section of the sheet).

## Context

- Parent plan sections: Goal; "Decisions taken by the owner (2026-11-27)"; "Owner decisions on Q1 to Q3 (2026-11-29)" (Q1); "Proposed design" A and B; "Fit with orchestrator phase 4"; "Plans in order" → 1.
- Decisions taken for this plan (owner): the policy table of Part A (2026-11-27); Q1 (2026-11-29): a choice that the plan names is a ticked note `Decided in the plan: <choice>`, with no owner confirmation; "Needs you" is only for a risky change that the plan did not name (an access or security change; data loss, a deletion or a migration in production that the run added), a ticket text that contradicts the plan, and a review loop that oscillates. Those items stay unticked, the PR status is red, and the pipeline never picks an option for them. Project values come from `.claude/bootstrap.json` and the interview, never hardcoded. No em dash in new skill text, ASD-STE100.
- Q1 replaces the "do you agree?" boxes of Part B and of orchestrator phase 4 ("Questions" entry): the plan's `## Decisions taken for the owner` lines become ticked notes. Unticking one is still a "no" (Part B).
- Sibling plans that change the same files (diet 2 `20261127-230102-cross-repo-defect-tickets` and fleet 2 `20261127-230103-template-updates-collector` are merged; `20261125-125414-run-command-allow-rules` can run at the same time as this plan, owner decision 1A of 2026-11-30):
  - Diet 2 changes the decision-sheet template (Step 2 item 4: `--fix` skips other-repo findings; Step 3 kind 6: "A defect of another repo is not a question."; Step 5: the `ℹ️ Defects in other repos` line), `skill-auto-pipeline` (Step 0 `--related`, section "Defects in other repos", item 7.5 "Tickets"), `render.mjs` (`Bash(gh issue list*)`) and `contracts.md`. This plan keeps all of it. Its item 7.5 stays the one ticket path (its decision "One ticket path"); this plan opens no ticket.
  - Fleet 2 adds `templatesHash()` to `render.mjs`, sections to `contracts.md` and a case to the test file.
  - The allow-rules plan changes `checkParams()` (`stack.extraCommands` `run`), `runExtra`, the `stack.extraCommands[]` rows of `contracts.md` and `checklist.md`, and adds tests. This plan uses nothing that it adds. When both are open, the second one to merge fixes the conflict with `/merge-parent` (both texts stay).
  - The run starts from `origin/main`. The steps cite symbols and quoted text, not lines. When a quoted text moved or changed, the implementer maps the step to the merged text and writes the mapping in the Timeline.
- Added 2026-11-30 (owner "go" on the follow-up report of 22 to 30 Nov, cause P1): the policy rows `deferred finding` and `older defect` act only on the sheet, but `skill-3-test` Step 2.5 item 4 ("**Outside the plan:** do not fix it. List it as a known limit.") and `skill-4-verify` Step 1 ("A VALID finding without one clear fix is deferred", and the findings that `/code-review --fix` leaves open) still make the run leave clear fixes open, also older defects and phone-width browser findings. Steps 18a and 18b move the same rule to the source, so the run fixes them in the loop and the sheet gets fewer items. 18a also covers a finding on a changed screen (the report's phone-width findings): the browser test tests only the changed screens, and the fix must still be one clear small fix. A defect of another repo keeps its own path (`## Rules` of skill-4-verify, plan 3) and is never a deferral reason.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Needs you comes first in the sheet, then Decided by policy, then Checked by machines.** Reason: the dashboard PR tab (`apps/dashboard/page/app.js` `splitPrBody()`) shows the first `##` section of the sheet as "your decisions"; with Needs you first, the dashboard needs no change.
- **The marker stays `<!-- decision-sheet:start v1 -->`.** Reason: the CI check, `/pr-feedback`, `skill-5-ship` Step 5 and the dashboard read the `decision-sheet:start` prefix; the checkbox lines keep their format, so old readers still work.
- **The `decision-sheet.yml` check logic does not change.** Reason: it fails on `- [ ] <n>.` lines and passes ticked ones; a Decided by policy line is ticked, and the question format lines are indented, so they never match `^- \[ \] [0-9]+\.`.
- **The kind names are fixed text** (13, in table order: `open decision`, `ticket against plan`, `decided in the plan`, `access or security`, `production data`, `oscillating loop`, `deferred finding`, `product choice`, `backend gap`, `older defect`, `release coupling`, `choice nobody planned`, `no rule`). Reason: the Timeline lines `policy: <kind>: …`, the sheet and plan 3 need one name per kind.
- **The first matching row of the policy table decides, in this order:** `open decision` (only when the plan gives no explicit answer; a plan that only names a parent decision does not answer it); `ticket against plan` (also against a choice that the plan answers); `decided in the plan` (an explicit answer only); the other Needs you rows (`access or security`, `production data`, `oscillating loop`); the specific policy rows (`deferred finding`, `product choice`, `backend gap`, `older defect`, `release coupling`); then the generic `choice nobody planned`; last `no rule`. Reason: an access change that is also an unplanned choice must reach the owner (Q1), and an unplanned UI or product choice must get its PO action, not the generic "keep what was built" row (validation round 1).
- **`decided in the plan` never needs option A.** When the plan answers a question, the run does what the plan says, also when that is option B of the question. Reason: the plan is the owner's approved answer.
- **An open decision of the parent plan, or a value that an external spec or contract must define, is the Needs you kind `open decision`.** Reason: the pipeline's Owner decisions rule (3) already forbids a guess there; the policy must not weaken it.
- **The risky rows match a question too, not only built code.** `access or security` and `production data` also match an open question whose option A or option B would change access or production data. Reason: a question from the Implement phase is about code not built yet, and Q1 says the pipeline never picks an option for those kinds.
- **The sheet reads the ticket and the review history.** Step 1 reads the text of each ticket of the plan's `- **Tickets**:` line (`gh issue view <n>`, in the shared allow list) for `ticket against plan`, and the `## Code review` section of the pipeline report (an escalated round, an oscillation, "Stop at once") for `oscillating loop`. Reason: both are Needs you kinds and need a source.
- **In "to PR" mode, a Needs you item from the Test or Verify phase does not stop the run.** The code is built, so the run ships the PR with the item unticked and the status 🔴. A Needs you question from the Implement phase still stops the run (`NEEDS DECISION`): its steps are not built. In "verify" and "commit" mode, the old stop rule stays. Reason: Q1 and the Goal expect a red PR, not a stopped run, for a risky change that the run made.
- **The run's own policy lines in the plan are not "Decided in the plan" notes.** A bullet of `## Decisions taken for the owner` that ends with `Decided by policy: <kind>.` is the item of its `policy: ` Timeline line, with its kind, rule and action. Reason: without the rule the item would show twice, or lose its rule and its open action (validation round 1).
- **A missing policy file keeps the old behavior.** Every question stays for the stop rule, and the run writes the Timeline line `policy: file missing (.claude/decision-policy.md)`. Reason: before `--upgrade` a project has no policy file; a stop is the safe default.
- **The old sheet kinds map to the policy kinds:** behavior change for existing users → `product choice`; breaking change for a customer → `no rule` (Needs you); production impact → `production data` for data loss, a deletion or a migration, else `no rule` (Needs you) for a manual deploy step, a new `.env.example` key or a changed default; access change → `access or security`; choice nobody planned → `choice nobody planned`; open finding → `deferred finding`, except a missing fact for a security check (`access or security`). Each of them is a `decided in the plan` note when the plan names it. Reason: safest default; only Q1's kinds and the cases no rule covers stop the merge.
- **A browser test:** open findings after its rounds → `deferred finding`; a required test that did not run, or tickets without pictures → `no rule` (Needs you). The browser-test gate of `skill-5-ship` (Step 5.5) and of the Test phase stays: in those cases the run still stops with `BLOCKED — browser test (<reason>)` and no PR, and the owner sees the reason under `## Diagnosis` of the report. The `no rule` item shows on a sheet only when a sheet is built without that gate (an interactive `/decision-sheet`, or a `/pr-feedback` rebuild). Reason: a missing test is not a finding that one more fix round can close.
- **The policy also applies in "verify" and "commit" mode** (the Needs decision section of `skill-auto-pipeline`). Reason: the owner's standing answers do not depend on the mode, and nothing is pushed in those modes.
- **A policy question from the Implement phase is applied before the Test phase.** The run does the skipped steps with option A (or the plan's answer for `decided in the plan`), so test and verify check them. A policy item from the Test or Verify phase is only recorded (Timeline and sheet); this plan adds no code fix round. Reason: the fix round is the finish step of plan 3.
- **"Decided in the plan" notes:** one ticked line per bullet of the plan's `## Decisions taken for the owner` section (its bold title, or its first sentence; not a bullet that ends with `Decided by policy: <kind>.`), plus one per decision on the Context line "Decisions taken for this plan" (the line that the `skill-1-plan` template writes; Q1 names the Context decisions too), plus one per behavior, breaking, production or access change of the diff that the plan names. With more than 5 notes, they go into one collapsed `<details><summary>Decided in the plan: <n> notes</summary>` block inside "Decided by policy" (blank lines around the list, so each line still starts with `- [x] <n>.` for the CI check). Reason: the owner sees what was decided without a confirmation, and the sheet stays short (this plan alone has about 30 such bullets).
- **An item whose action the run does not do yet ends with `action: open (<what>)`;** a done action ends with its link or `action: done (<what>)`. Reason: Part B; plan 3 does the open actions.
- **An owner's untick of a Decided by policy item survives a rebuild.** The old sheet is the one in the open PR's body; only when no PR is open is it the `--out` file (the file can still hold the tick that the owner removed on GitHub). A Decided by policy line stays unticked when the old sheet has an unticked line of the same kind and the same subject (the text before `Rule:`), also when its action text changed. `/pr-feedback` points to that rule. Reason: Part B says an untick is a "no"; without the rule a rebuild ticks it again.
- **An unticked Decided by policy line counts as a Needs you item for the status** (🔴). Reason: the CI check is red while any box is open, and the status line must say the same.
- **`/pr-feedback` changes in two places** (Step 1 "Only a comment counts as a "no"" and Step 5 "Keep the owner's ticks"), although the parent's file list does not name it. Reason: its "A new question starts with no tick" rule would untick every new Decided by policy line, and its Step 1 rule says an untick is not a "no".
- **The `decision-sheet.yml` header comment changes; its logic does not.** Reason: the comment says every box is a question that only a person can answer, which is no longer true (both validators, round 1).
- **The parent plan's "do you agree?" text (Part B, orchestrator phase 4) is not edited here.** Reason: this run may edit only entry 1 of the parent plan; Q1 overrides that text, and the Context section says so.
- **The interview gets no new question.** `policy.*` is a "find these yourself" row (the PO from the people who answer product questions on the open issues, the backend label from `gh label list`), shown in the summary for the owner's OK. Reason: `skills/bootstrap-project/SKILL.md` limits the interview to max 5 questions.
- **Backend routing values need `policy.backend.repo`;** `policy.backend.status` needs a board (`policy.backend.board` or `git.tickets.board`). `checkParams()` refuses the other cases. Reason: a label or an assignee without a repo has no target, and a Status column without a board cannot be set.
- **A `policy` with the decision-sheet module off is not an error.** The file is not rendered, and the values wait. Reason: the owner can turn the module on later without a second edit.
- **`unusedParts()` does not list `policy`.** Reason: no new hand-off item in this plan; the interview row and the summary cover it.
- **The Timeline line `decision sheet: done (<status>, <n> questions, …)` keeps its words;** `<n>` is now the number of Needs you items, and step 13b says so in the text. Reason: no change to a line that a resume reads.
- **A failed decision sheet blocks the ship in "to PR" mode** (`BLOCKED: decision sheet (<reason>)`, step 13b), in place of today's "A sheet failure without a changed file never blocks the run". Reason: the sheet now carries the Needs you items to the PR; a PR without them would look green (validation round 3).
- **`skill-5-ship` is not changed.** Its "Rebuild the decision sheet after a merge with conflicts" text says a resolution "becomes a question ("choice nobody planned")"; the sheet now sorts that kind as Decided by policy, and plan 2 rewrites the ship body text. Reason: plan 2 owns `skill-5-ship`.

## Hard rules

- **Restart after dashboard changes:** not touched. No file under `apps/dashboard/` changes (the dashboard reads the first `##` section of the sheet, and Needs you is first).
- **No npm dependencies:** kept. Node built-ins only; the change is template text, `render.mjs` vars and checks.
- **Public repo: no private data:** kept. The templates stay generic: the PO login, the backend repo, labels, assignee, board and column come only from `bootstrap.json` (`policy.*`). The example and the tests use made-up values: `ana-po`, `acme/web`, `acme-co`, `backend`.
- **Global rules affect every project:** `skills/bootstrap-project/` is in the symlinked `skills/`, but its templates reach a project only through `/bootstrap-project --upgrade`. No change to the root `CLAUDE.md`. The new text is short and generic, and it renders only with the decision-sheet module.
- **Never stop processes by name:** not touched. The tests start no server; `bootstrapRepo()` and `node('render.mjs', …)` use `spawnSync`, which ends by itself.
- **Tests for logic changes:** `render.mjs` `checkParams()` and `buildVars()` change; the cases are in `test/bootstrap-project.test.mjs` (see Tests), run with `npm test`.
- **Docs: current state only:** `references/contracts.md` and `references/checklist.md` get the new rows in ASD-STE100, one line per paragraph, no history. The policy template describes the current rules only, with no plan or date.

## Contracts

The project has no shared contract source. The contracts between the templates, the dashboard and the scripts are in `skills/bootstrap-project/references/contracts.md`.

- `bootstrap.json` → new optional object `policy`: `policy.po.assignee` (GitHub login), `policy.backend.repo` (`self` or `owner/repo`), `policy.backend.labels[]`, `policy.backend.assignee`, `policy.backend.board` (`{owner, number}`; default `git.tickets.board`), `policy.backend.status` (`same-as-ticket` or a column name). Empty or missing = the action falls back to "the sheet item is the record". Consumers: `render.mjs` (`checkParams()`, `buildVars()`), the new template `.claude/decision-policy.md`, `contracts.md`, `checklist.md`, `bootstrap.example.json`. Plan 3 reads the rendered file.
- Rendered file `.claude/decision-policy.md` (decision-sheet module). Consumers: the decision-sheet skill (Step 3), `skill-auto-pipeline` (Needs decision). A run reads it and never edits it.
- Decision sheet format: the sections `## Needs you`, `## Decided by policy`, `## Checked by machines` in that order inside the markers; a Needs you item is `- [ ] <n>. …` with indented format lines; a Decided by policy item is `- [x] <n>. <Kind>: …`; numbers run across both sections. Consumers: `decision-sheet.yml` (unchanged logic), `/pr-feedback` (ticks by text), `skill-5-ship` Step 5 (pastes the sheet), the dashboard `splitPrBody()` (first `##` section).
- Timeline lines `policy: <kind>: A (<question title>)` (Implement phase), `policy: <kind>: <question title>` (Test or Verify phase), `policy: decided in the plan: <question title>`, `policy: file missing (.claude/decision-policy.md)` and `needs you: <kind>: <question title>`, and the plan line `- <question title>: option A (<choice>). Decided by policy: <kind>.` under `## Decisions taken for the owner`. Consumers: the decision sheet (Step 1 reads the Timeline and the plan).

## Reference implementation

- Closest existing pattern: the ticket board answers `git.tickets.board` → `checkParams()` (the board check) → `buildVars()` (`HAS_BOARD`, `BOARD_OWNER`, `BOARD_NUMBER`, `BOARD_STATUS`) → `@@IF HAS_BOARD@@` text in the templates → the `git.tickets.board.{owner,number,status}` row of `contracts.md` → the "Ticket evidence and board" row of `checklist.md` → `git.tickets.board` in `bootstrap.example.json`. For the module file: `templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md`, which `renderAll()` renders through `walk()` and `repoPath()` (`dot-claude` → `.claude`).
- Files read end to end: `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md`, `templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml`, `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md`, `references/bootstrap.example.json`, `references/contracts.md` ("Fixed names", "bootstrap.json"); in `scripts/render.mjs`: `checkParams()`, `buildVars()` (vars block), `renderText()`, `repoPath()`, `walk()`, `renderAll()`, `MODULE_INFO`, `unusedParts()`; `references/checklist.md` ("Target state", "Interview"); `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md` (Step 1 sheet read, Step 5); `apps/dashboard/page/app.js` `splitPrBody()`; `test/bootstrap-project.test.mjs` (`bootstrapRepo()`, `readF`, `skillOf`, `between`, the decision-sheet and "decision 3B" tests, the codexInVerify reject test).
- Mirror:
  - The board check in `checkParams()` → the `policy` checks in `checkParams()`.
  - `HAS_BOARD` / `BOARD_*` in `buildVars()` → `HAS_PO`, `POLICY_PO`, `HAS_BACKEND_ROUTE`, `POLICY_BACKEND_*_MD`.
  - `decision-sheet/SKILL.md` as a module template → `decision-policy.md` as a module template (same folder `dot-claude/`).
  - The render-reject test of `codexInVerify` (`run(edit)` with `--params answers.json`) → the `policy` reject test.
- Deviations:
  - The `POLICY_BACKEND_*_MD` vars hold display text (a code span or `none`), not raw values like `BOARD_OWNER`. Reason: the policy file is read by a model, and an empty value must read as "none", not as an empty code span.
  - `policy` gets no interview question, only a "find yourself" row. Reason: the max-5 interview rule (Decisions taken for the owner).

## Affected files

- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md` — new: the policy file (Step 3).
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` — modified: description, Step 1 (policy, plan decisions, Timeline policy lines, old sheet), Step 2 kind references, Step 3 (sort by policy), Step 4 (status), Step 5 (the two sections, the Needs you format, the browser-test lines).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: the Decision policy paragraph, the Implement, Test and Verify phase lines, the Needs decision section (policy first), item 5.4 (a failed sheet blocks the ship) and the `<n> questions` words of items 5.4 and 5.5, all inside `@@IF MOD_DECISION_SHEET@@`.
- `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md` — modified: the "Only a comment counts" sentence of Step 1, the new item 2b of Step 3 (the owner's answer as a `Decided by the owner.` plan line, committed with the fix), the "Keep the owner's ticks" bullet of Step 5, and the `--plan` / `--report` arguments of both Step 5 sheet calls.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml` — modified: the header comment only (Step 14b); the check logic stays.
- `skills/bootstrap-project/scripts/render.mjs` — modified: `checkParams()` (policy checks), `buildVars()` (policy vars), `MODULE_INFO['decision-sheet']`.
- `skills/bootstrap-project/references/contracts.md` — modified: "Fixed names" (the file, the sections, the kinds, the Timeline line), "bootstrap.json" (the `policy` rows).
- `skills/bootstrap-project/references/checklist.md` — modified: "Target state" decision-sheet row, "Find these yourself" `policy` row.
- `skills/bootstrap-project/references/bootstrap.example.json` — modified: a `policy` object.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: Step 2.5 item 4 (the sibling bullet and the outside-the-plan bullets) and item 5 (Step 18a).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md` — modified: Step 1 item 3 and Codex sub-item 5 (Codex on), Step 1 item 3 (Codex off) and the Unattended rule (Step 18b).
- `test/bootstrap-project.test.mjs` — modified: new tests (see Tests).
- `changelog.d/20261129-hands-off-decision-policy.yaml` — new.
- Not changed, checked:
  - `decision-sheet.yml` logic: its grep `^- \[ \] [0-9]+\.` still finds exactly the open boxes (the Needs you boxes and any Decided by policy line that the owner unticked).
  - `apps/dashboard/page/app.js` `splitPrBody()`: it takes the first `##` section, which is `## Needs you`. The PR tab also renders the Decided by policy lines (in the folded rest) as checkboxes; that works with no change.
  - `skills/bootstrap-project/scripts/verify.mjs`: its leftover-placeholder and "bare commands" checks cover the new file; the policy file is not a skill (`skills/*/SKILL.md`), so the bare-commands check does not read it.
  - `templates/core/dot-claude/skills/skill-5-ship/SKILL.md`: see Decisions taken for the owner (plan 2 owns it).
  - This repo's rendered copies (`.claude/skills/decision-sheet/SKILL.md`, `.claude/skills/skill-auto-pipeline/SKILL.md`, `.claude/skills/pr-feedback/SKILL.md`, the new `.claude/decision-policy.md`): (owner, by hand) with `/bootstrap-project --upgrade` after the merge; a headless run cannot write `.claude/`.
  - `docs/roadmap.md`: not changed by this plan (the parent plan already links it).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `templates/modules/decision-sheet/dot-claude/decision-policy.md` | the template folder | `renderAll()` `walk()` of the on modules; `repoPath()` maps it to `.claude/decision-policy.md` | the decision-sheet skill and `skill-auto-pipeline` read the rendered file | none: `walk()` picks up every file of the module folder; with the module off, `renderAll()` lists it as an orphan by itself |
| vars `HAS_PO`, `POLICY_PO`, `HAS_BACKEND_ROUTE`, `POLICY_BACKEND_REPO_MD`, `POLICY_BACKEND_LABELS_MD`, `POLICY_BACKEND_ASSIGNEE_MD`, `POLICY_BACKEND_BOARD_MD`, `POLICY_BACKEND_STATUS_MD` | `render.mjs` `buildVars()` | the returned `vars` object | `renderText()` of `decision-policy.md` | none: `renderText()` throws on an unknown name, so a missing var fails the render and the tests |

No new module, route, queue or script.

## Breaking changes

- The decision sheet's heading `## Your decisions — tick each box you agree with` becomes `## Needs you`, and a new `## Decided by policy` section follows. Consumers searched (`grep -rn -e "decision-sheet:start" -e "Your decisions" skills apps test`): `decision-sheet.yml` (markers and boxes only), `/pr-feedback` (markers, ticks by text), `skill-5-ship` Step 5 (pastes the sheet), `apps/dashboard/page/app.js` `splitPrBody()` (first `##` section). None reads the heading text. No test asserts `Your decisions`.
- The status rule changes: a deferred finding is no longer 🔴 by itself (it is a ticked Decided by policy item); any Needs you item is 🔴. A PR that was red today for a deferred finding is green after the upgrade. This is the owner's Part B decision.
- `skill-auto-pipeline`: a question of a Decided by policy kind no longer stops the run with `NEEDS DECISION`, and in "to PR" mode a Needs you item from the Test or Verify phase opens a red PR in place of a stop, and a failed sheet now blocks the ship (`BLOCKED: decision sheet (<reason>)`). Only with the decision-sheet module (the policy file renders only then).
- After the upgrade, `skill-3-test` and `skill-4-verify` fix a finding with one clear small fix in a changed file (also an older defect, and a phone-width finding on a changed screen) in the run, in place of a known limit or a deferral. Such a fix can start verify round 2. Every open item names its reason.
- No `bootstrap.json` change is needed: `policy` is optional.

## Steps

1. `skills/bootstrap-project/scripts/render.mjs` `checkParams()`: before `return errs;`, add the `policy` checks. With `const login = (v) => v === undefined || v === '' || (typeof v === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(v));` and `const pol = p.policy;`:
   With `const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);`:
   - `pol !== undefined` and `!isObj(pol)` (also `null` and an array) → `policy must be an object`; then skip all other policy checks. Else read the fields from `const P = pol ?? {}` (a missing `policy` is an empty object, so a project without it renders as today); the checks below use `P.po` and `P.backend`.
   - `P.po !== undefined` and `!isObj(P.po)` → `policy.po must be an object`, and skip the `po` field check. Else `!login(P.po?.assignee)` → `policy.po.assignee must be a GitHub login, for example "ana-po", or empty`.
   - `P.backend !== undefined` and `!isObj(P.backend)` → `policy.backend must be an object`, and skip every `policy.backend` check below. Else `const be = P.backend || {}`.
   - `be.repo` not `undefined` and (not a string, or not `''`, not `'self'` and not matching `/^[\w.-]+\/[\w.-]+$/`) → `policy.backend.repo must be "self" or "<owner>/<repo>", or empty`.
   - `be.labels !== undefined` and not (an array where every item is a string with `x.trim()` not empty and matching `/^[^"'\`$\\;&|<>,@\r\n]{1,50}$/` (no `@`, so no `@@NAME@@` can reach the render)) → `policy.backend.labels must be a list of label names (max 50 characters, no quotes, commas or shell characters)`.
   - `!login(be.assignee)` → `policy.backend.assignee must be a GitHub login, or empty`.
   - `be.board !== undefined` and (`!isObj(be.board)`, `be.board.owner` not a string matching `/^[\w.-]+$/`, or `!/^\d+$/.test(String(be.board.number ?? ''))`) → `policy.backend.board needs "owner" and a numeric "number"`.
   - `be.status !== undefined` and (not a string, or matches `` /[\r\n`]|@@/ ``) → `policy.backend.status must be "same-as-ticket" or a column name`. (A backtick or `@@` would break the code span or the render of the policy file.)
   - `(arr(be.labels).length || str(be.assignee) || be.board || str(be.status))` and `!str(be.repo)` → `policy.backend.labels, assignee, board and status need policy.backend.repo`.
   - `str(be.status)` and `!be.board` and `!p.git?.tickets?.board` → `policy.backend.status needs a board: policy.backend.board or git.tickets.board`.
   Use `str()` only on values that the type checks above passed (or guard with `typeof … === 'string'`), so a bad type adds an error and no crash.
2. Same file, `buildVars()`: after the `const board = tickets.board || null;` line, add `const pol = (p.policy && typeof p.policy === 'object') ? p.policy : {}; const po = pol.po || {}, be = pol.backend || {}; const beRepo = str(be.repo); const beBoard = be.board || board;`. In the `vars` object, next to `BOARD_STATUS`, add:
   - `HAS_PO: Boolean(str(po.assignee))`, `POLICY_PO: str(po.assignee)`,
   - `HAS_BACKEND_ROUTE: Boolean(beRepo)`,
   - `POLICY_BACKEND_REPO_MD: beRepo === 'self' ? 'this repo (`self`)' : (beRepo ? code(beRepo) : 'none')`,
   - `POLICY_BACKEND_LABELS_MD: arr(be.labels).length ? arr(be.labels).map((l) => code(str(l))).join(', ') : 'none'`,
   - `POLICY_BACKEND_ASSIGNEE_MD: str(be.assignee) ? code(str(be.assignee)) : 'none'`,
   - `POLICY_BACKEND_BOARD_MD: beRepo && beBoard ? \`${code(str(beBoard.owner))} project ${beBoard.number}\` : 'none'`,
   - `POLICY_BACKEND_STATUS_MD: str(be.status) === 'same-as-ticket' ? "the same Status column as the plan's ticket" : (str(be.status) ? code(str(be.status)) : 'none')`.
   Change `MODULE_INFO['decision-sheet']` to `'a PR decision sheet: the items only a person can decide (at most 5), the items the decision policy decided, and what the machines already checked'`.
3. Create `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md` with this text (no em dash):

   ````markdown
   # Decision policy

   TLDR: the owner's standing answers for the decisions of a pipeline run. `skill-auto-pipeline` and the decision sheet read this file. A run never edits it. To change it, change `policy` in `.claude/bootstrap.json`, then run `/bootstrap-project --upgrade`.

   ## Project values

   @@IF HAS_PO@@
   - Product owner (PO) on GitHub: `@@POLICY_PO@@`. A product question goes to the PO as a comment on the plan's ticket, with the PO as assignee.
   @@END@@
   @@IFNOT HAS_PO@@
   - Product owner (PO) on GitHub: none (`policy.po.assignee` is empty). A product question stays in the decision sheet of the PR.
   @@END@@
   @@IF HAS_BACKEND_ROUTE@@
   - Backend issues: repo @@POLICY_BACKEND_REPO_MD@@, labels @@POLICY_BACKEND_LABELS_MD@@, assignee @@POLICY_BACKEND_ASSIGNEE_MD@@, board @@POLICY_BACKEND_BOARD_MD@@, Status column @@POLICY_BACKEND_STATUS_MD@@.
   @@END@@
   @@IFNOT HAS_BACKEND_ROUTE@@
   - Backend issues: none (`policy.backend.repo` is empty). A backend gap stays in the decision sheet of the PR.
   @@END@@

   ## The kinds

   Find the kind of each decision in this table, from the top row down. The first row that matches decides. A "Needs you" item stays open for the owner: the run picks no option for it. A "Decided by policy" item is ticked, with its rule and the state of its action.

   | Kind | When | Action of the run | Sheet section |
   | --- | --- | --- | --- |
   | `open decision` | The question is an open decision of the parent plan, or a value that an external spec or a contract must define, and the plan gives no explicit answer for it (a plan that only names the decision does not answer it) | Ask the owner | Needs you |
   | `ticket against plan` | The text of the plan's ticket and the plan say different things, also about a choice that the plan answers | Ask the owner | Needs you |
   | `decided in the plan` | The plan gives an explicit answer: a bullet of `## Decisions taken for the owner` (not one that ends with `Decided by policy: <kind>.`), a decision of the `@@PLAN_CONTEXT@@` section, a step that states the choice, or an owner answer line `Decided by the owner.` | Do what the plan says, also when that is not option A | Decided by policy, as `Decided in the plan: <choice>` |
   | `access or security` | The plan does not name it, and the run added or changed who can do what (an access check, a permission, a role, a public endpoint, a rate limit, a secret), or an open question has an option that would do so; or a security check misses a fact (also each item of the report's **Security: needs validation** block) | Ask the owner | Needs you |
   | `production data` | The plan does not name it, and the run added data loss, a deletion or a migration in production (for example a dropped column, an `UPDATE` backfill, `NOT NULL` on an existing column), or an open question has an option that would do so | Ask the owner | Needs you |
   | `oscillating loop` | A review finding undoes an earlier fix of the same code | Ask the owner; change no code | Needs you |
   | `deferred finding` | A valid finding that the review loop left open (the loop cap, no clear fix), a test-review item that `--fix` did not fix, or open browser-test findings | Fix it in one more round, with scoped tests and a revert check | Decided by policy |
   | `product choice` | A UI, product or accessibility choice, or a behavior change for existing users, also when the plan is silent about it | Ship option A; ask the PO on the plan's ticket (what, why, A shipped, B), with the PO as assignee | Decided by policy |
   | `backend gap` | The app needs data or behavior that the API does not give | Open a backend issue with the project values above | Decided by policy |
   | `older defect` | A defect in code that this branch did not cause | Fix it when the fix is small and in a file that the PR changes; else open a follow-up ticket | Decided by policy |
   | `release coupling` | This PR needs another PR first (for example a backend PR) | State the rule in the PR; do not ask | Decided by policy |
   | `choice nobody planned` | A code convention where the plan is silent, or one side of a merge conflict. Not a breaking change for a customer, a manual deploy step, a new configuration key, a changed default, or a place where the plan and the code do not match: those are `no rule` | Keep what was built (option A) | Decided by policy |
   | `no rule` | Every other decision, for example a breaking change for a customer, a manual deploy step or a new `.env.example` key that the plan does not name, or a required browser test that did not run | Ask the owner | Needs you |

   A Decided by policy item whose action the run has not done ends with `action: open (<what>)`. A done action ends with its link, or with `action: done (<what>)`.
   ````

4. `templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md`, frontmatter: in both `description:` lines (the `@@IF MOD_CODEX@@` one and the `@@IFNOT MOD_CODEX@@` one), replace `Build the PR decision sheet — at most 5 yes/no questions that only a person can answer (behavior changes, breaking changes, production impact, access changes, choices nobody planned), plus one block of what machines already checked.` with `Build the PR decision sheet, with the items that only a person can decide (Needs you, at most 5, in the owner's question format), the items that the decision policy or the plan decided (ticked), and one block of what machines already checked.` (No `: ` in the new text: the line is a plain YAML value, and `: ` inside it would break the frontmatter.)
5. Same file, Step 1: after the paragraph "Also read: the plan; …", add one paragraph: "Also read `.claude/decision-policy.md` (the kinds of Step 3), the plan's `## Decisions taken for the owner` section, the Timeline entries whose text starts with `policy: ` (after the time prefix of the entry), the text of each ticket of the plan's `- **Tickets**:` line (`gh issue view <n>`, with `--repo <owner>/<repo>` when the line names the ticket as `<owner>/<repo>#<n>`, for `ticket against plan`; a ticket that cannot be read is a `no rule` Needs you item "ticket <ref> could not be read", never an agreement), the `needs you: ` and `policy: ` Timeline entries, the `## Questions` section of the pipeline report, and the open questions in its `## Tests` and `## Verification` sections, the `## Code review` section of the pipeline report (an escalated round, an oscillation, "Stop at once", for `oscillating loop`), its **Security: needs validation** block (each item is an `access or security` item), the decisions on the plan's `@@PLAN_CONTEXT@@` line "Decisions taken for this plan", and the old sheet: the sheet in the PR body when a PR is open for this branch (`gh pr view --json body`), else the `--out` file when it exists. When a PR is open, its body wins over the file: the owner ticks and unticks on GitHub. The old sheet tells which Decided by policy lines the owner unticked (Step 5)."
6. Same file, Step 2: in item 0, replace `A deferred one is a kind-6 item, as any deferred verify finding. The report's "Present but not planned" list feeds kind 5.` with `A deferred one is a `deferred finding` item (Step 3), as any deferred verify finding. The report's "Present but not planned" list feeds `choice nobody planned` (Step 3).` In item 4, replace `A VALID finding that you did not fix becomes an open item (Step 3, kind 6). Its "Present but not planned" list feeds kind 5.` with `A VALID finding that you did not fix becomes a `deferred finding` item (Step 3). Its "Present but not planned" list feeds `choice nobody planned` (Step 3).` Keep the diet 2 sentence about other-repo findings in item 4.
7. Same file: replace the whole Step 3 (from `## Step 3 — Pick the questions` to the line before `## Step 4 — Status`) with:

   ````markdown
   ## Step 3: Sort the items by the policy

   **The plan is already decided.** The owner approved it before the run. A choice that the plan names is a ticked note, never a question.

   **Do not ask about other teams or apps that consume a contract change.** Put each contract change (a new or changed status code, field, route, event or payload) on the `Contract changes` line in "Checked by machines" (Step 5).

   Collect the items from the facts: each change of behavior for existing users, each breaking change for a customer, each production impact (read each migration statement), each access change, each Timeline choice where the plan was silent, each merge side the run picked, each `policy: ` Timeline line (not `policy: file missing`, which is a note on the "Checked by machines" block), each `needs you: ` Timeline line and each question under `## Questions`, `## Tests` or `## Verification` of the report, each open finding (verify, test review, Codex, browser test), each place where a ticket's text and the plan say different things, each oscillation in the `## Code review` section, and each bullet of the plan's `## Decisions taken for the owner` section. A bullet that ends with `Decided by policy: <kind>.` is not a separate item: it is the item of its `policy: ` Timeline line, with that kind. Then give each item its kind: the first row of the table in `.claude/decision-policy.md` that matches. A defect of another repo is not an item (it is on the `Defects in other repos` line). When `.claude/decision-policy.md` is missing, every item except a `Decided in the plan` note is a Needs you item (the safe default), and the "Checked by machines" block gets the line `⏭ Decision policy: file missing; run /bootstrap-project --upgrade`. When the sheet is built again and the plan or the report cannot be read now, keep each old-sheet item whose source is missing as it was, with its tick.

   - A kind with the section **Needs you** → a Needs you item (Step 5). Order them by risk, highest first.
   - A kind with the section **Decided by policy** → a ticked Decided by policy item (Step 5), with the rule of its row and the state of its action.
   - A bullet of `## Decisions taken for the owner`, a decision of the `@@PLAN_CONTEXT@@` line "Decisions taken for this plan", and a change that the plan names, → a ticked `Decided in the plan: <choice>` item, one line each (the bullet's bold title, or its first sentence). More than 5 such notes → put them into one `<details><summary>Decided in the plan: <n> notes</summary>` block, with a blank line before and after the list.
   - One item per question title: a title that two Timeline lines name (for example after a resume) gives one item.
   - A plan line that ends with `Decided by the owner.` (written by `/pr-feedback`) replaces the item of the same title (a Decided by policy item, or a Needs you item from a `needs you:` line or `## Questions`): it is a `Decided in the plan` note.
   - A `product choice` with no ticket on the plan's `- **Tickets**:` line, or with no PO: the sheet item is the record; it ends with `action: done (no ticket or no PO; this sheet is the record)`.

   **More than 5 Needs you items → the PR is too big for a two-minute read.** Keep all of them (to hide one is worse), and set the status to 🔴 with "split suggested". Decided by policy items do not count.

   ### How to write a Needs you item

   Use the owner's question format, in ASD-STE100 (short sentences, active voice, plain words; the technical term in parentheses after the plain words):

   - The checkbox line: `- [ ] <n>. <Kind>: <what the run did, in plain words>. OK?`. A tick means "yes, keep option A".
   - Indented under it (6 spaces), in this order: `**The facts.**` 2 to 4 sentences, what changed and why a person must decide; `**Example, step by step:**` a numbered list with a real role and real values (@@QUESTION_ACTOR@@), **before → after**; `**Option A: <name> (recommended)**` what happens at each step of the example (this is what the run built); `**Option B: <name>**` the same for the other choice; `**Why I recommend A:**` 2 or 3 short reasons; then the evidence (`(src/…/items.service.ts:88)`).
   - One example for both options. A number that you could not get from the facts stays out: write `row count in production: unknown`, not a guess.
   - Never start an indented line with `- [ ]` or `- [x]`: the CI check reads only the checkbox lines.

   ### How to write a Decided by policy item

   - One ticked line: `- [x] <n>. <Kind>: <what, in plain words>. Rule: <the action of its row, short>. <link, or action: done (<what>), or action: open (<what>)>`.
   - A `Decided in the plan` item has no rule part: `- [x] <n>. Decided in the plan: <choice>.`
   - Add the evidence when there is one (`F3`, `src/…:40`, the Timeline time).
   ````

8. Same file: replace Step 4 (from `## Step 4 — Status` to the line before `## Step 5 — Write the sheet`) with:

   ````markdown
   ## Step 4: Status

   Only the Needs you items count:

   - 🟢 no Needs you item, and every check ran;
   - 🟡 no Needs you item, and a check was OFF or skipped;
   - 🔴 one or more Needs you items (and "split suggested" with more than 5), or a Decided by policy line that the owner unticked (Step 5).
   ````

9. Same file, Step 5: rename the heading to `## Step 5: Write the sheet`. In the fenced sheet shape, replace the lines from `## Your decisions — tick each box you agree with` to `Disagree? Untick or comment, then run \`/pr-feedback <PR#>\`.` with:

   ````markdown
   ## Needs you
   Status: 🔴 1 item needs you

   - [ ] 1. Production data: the run drops the column `invoices.legacy_total`. OK?
         **The facts.** <2 to 4 sentences>
         **Example, step by step:**
         1. <actor and real values>
         2. <the event the decision affects, before → after>
         **Option A: <name> (recommended)** <what happens at each step; this is what the run built>
         **Option B: <name>** <what happens at each step>
         **Why I recommend A:** <2 or 3 short reasons>
         (src/…:88)

   Tick a box to keep option A. For option B, comment on the PR, then run `/pr-feedback <PR#>`.

   ## Decided by policy
   - [x] 2. Decided in the plan: <choice>.
   - [x] 3. Deferred finding F3 (src/…:40): <gist>. Rule: fix it in one more round. action: open (fix in one more round)
   - [x] 4. Product choice: <what>. Rule: ship A, ask the PO on the ticket. action: open (comment on #<n>)

   Untick a line that you do not agree with, comment why, then run `/pr-feedback <PR#>`.
   ````

   Keep the `## Checked by machines` block and the `<!-- decision-sheet:end -->` marker as they are (with the diet 2 `ℹ️ Defects in other repos` line).
10. Same file, the bullets after the fenced shape:
    - Replace `- No questions → put \`No decisions needed.\` in place of the list, and keep the rest. The CI check passes with zero boxes.` with `- No Needs you item → put \`Needs you: none.\` in place of its list, and keep the rest. No Decided by policy item → put \`Nothing decided by policy.\` in place of its list. The CI check passes when every box is ticked.`
    - In both "Browser test" bullets (`@@IF HAS_TICKETS@@` and `@@IFNOT HAS_TICKETS@@`), replace `, and that is a kind-6 item.` with `: open findings are a \`deferred finding\` item; a test that did not run, or tickets without pictures, are a \`no rule\` Needs you item.`
    - Replace `- Numbers start at 1 each time you build the sheet again. \`/pr-feedback\` matches boxes by their text, not their number.` with `- Numbers start at 1 each time you build the sheet again, and run across both sections (Needs you first). \`/pr-feedback\` matches boxes by their text, not their number.` and add the bullet `- When the old sheet (Step 1) has an unticked Decided by policy line of the same kind and the same subject (the text before "Rule:"), keep the new line unticked, also when its action text changed: the owner said "no".`
    - Replace the last line `Then tell the owner in 3 lines: the status, the number of questions, and the path.` with `Then tell the owner in 3 lines: the status, the number of Needs you items and of Decided by policy items, and the path.`
11. `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md`, Operating context, after the **Owner decisions.** paragraph, add (no em dash):

    ```markdown
    @@IF MOD_DECISION_SHEET@@
    **Decision policy.** `.claude/decision-policy.md` holds the owner's standing answers per kind of decision. A question of a "Decided by policy" kind does not stop the run: "Needs decision" below applies the policy first. Only a question of a "Needs you" kind stops it. Rule (3) above still holds through the policy: a behavior or product question is decided only by a policy row; an open decision of `@@PARENT_PLAN@@` or a value that an external spec must define is the Needs you kind `open decision`.
    @@END@@
    ```
12. Same file, Phases, item 1 (Implement): the line `   - If it reports open questions, go to **Needs decision**.` becomes, inside `@@IF MOD_DECISION_SHEET@@`: `   - If it reports open questions, apply the policy now (**Needs decision**, item 1), before the Test phase, so test and verify check the steps of option A. Go to **Needs decision** only for the questions that are left.` and, inside `@@IFNOT MOD_DECISION_SHEET@@`, the old line.
13. Same file, section `## Needs decision`: before its first paragraph, add inside `@@IF MOD_DECISION_SHEET@@`:

    ```markdown
    1. **Apply the policy first.** Read `.claude/decision-policy.md`. When it is missing, write the Timeline line `policy: file missing (.claude/decision-policy.md)` and keep every question for item 2. For each open question, find its kind: the first row of its table that matches. The Owner decisions rule (3) stays: an open decision of `@@PARENT_PLAN@@`, or a value that an external spec must define, is the Needs you kind `open decision`.
       - `decided in the plan` from the Implement phase: do what the plan says (also when that is not option A), and do the steps that `/skill-2-implement` skipped for it, with its rules (a scoped test after each step). Write the Timeline line `policy: decided in the plan: <question title>`.
       - Another "Decided by policy" kind from the Implement phase: take option A (recommended) of the question, and do the skipped steps in the same way. Add one line under `## Decisions taken for the owner` in the plan (make the section after the `## @@PLAN_CONTEXT@@` section when it is missing; add the line only when it is not there yet, so a resume does not add it twice): `- <question title>: option A (<choice in plain words>). Decided by policy: <kind>.`. Write the Timeline line `policy: <kind>: A (<question title>)`.
       - A "Decided by policy" kind from the Test or Verify phase: change no code. Write the Timeline line `policy: <kind>: <question title>`. The decision sheet lists it.
       - A "Needs you" kind from the Test or Verify phase in `--stop-after=pr` mode: do not stop for it. Write the Timeline line `needs you: <kind>: <question title>`, keep the question text under `## Questions` in the report, and continue: the decision sheet shows it unticked and the status 🔴.
       - Any other "Needs you" kind (from the Implement phase, or in another mode): keep the question for item 2.
       When no question is left for item 2, continue with the next phase in the same turn.
    2. **The questions that are left:**
    ```

    and indent nothing else: the existing paragraph ("When `/skill-2-implement` reports open questions: finish the phases …") follows as the text of item 2. Keep the existing text unchanged when the module is off (`@@IFNOT MOD_DECISION_SHEET@@` holds nothing new).
    In the Test phase line (`Open questions → **Needs decision**.`) and the Verify phase line (`Open items that need the owner → **Needs decision**.`), add the words ` (it applies the policy first, item 1)`. `renderText()` reads a switch only on a line of its own, so each changed line is written twice, whole: once inside `@@IF MOD_DECISION_SHEET@@` (with the new words) and once inside `@@IFNOT MOD_DECISION_SHEET@@` (the old line). The same holds for the Implement line of step 12.
13b. Same file (`skill-auto-pipeline`), item 5 (inside `@@IF MOD_DECISION_SHEET@@` already). The **sheet check**: the `--out` file exists and holds both markers and the `## Needs you` and `## Decided by policy` headings. On every path that can write `decision sheet: done`, run the sheet check first; a failed check writes `decision sheet: failed (<reason>; tree: <mark>)`, sets status `BLOCKED: decision sheet (<reason>)`, puts the reason under `## Diagnosis`, and ends the session (the sheet carries the Needs you items to the PR). A resume finds no `decision sheet: done` entry and builds the sheet again (item 5.2, its "Else" case; after the commit, its "lists the plan's commit" case, item 5.6). Concretely:
    - Item 5.4 (**No change**): replace the sentence part `, or \`decision sheet: done (failed: <reason>; tree: <mark>)\`. A sheet failure without a changed file never blocks the run.` with `. Run the sheet check first (above).` so the sentence ends after the first `done (…)` form.
    - Item 5.5 (**Test gate**): before `write \`decision sheet: done (<status>, <n> questions, <n> fixed, <path>; tree: <mark>)\``, add `run the sheet check, then`.
    - Item 5.6 (**After the commit**): before `write \`decision sheet: done (after the commit, no fixes; tree: <mark>)\``, add `run the sheet check, then`.
    - In items 5.4 and 5.5, after `<n> questions`, add ` (the Needs you items)`.
    Write the sheet check once, in the intro paragraph of item 5 (after "The sub-items are 5.1 to 5.7; …"), with no new number, so that sentence stays true.
14. `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md`, Step 5: replace `- **Keep the owner's ticks:** a question whose text did not change keeps its \`[x]\`. Remove a question that a fix answered. A new question starts with no tick.` with `- **Keep the owner's ticks:** a Needs you item whose text did not change keeps its \`[x]\`. Remove an item that a fix answered. A new Needs you item starts with no tick. A Decided by policy item keeps the tick that the decision sheet gives it, except one that the owner unticked (the sheet keeps that one unticked). An item whose owner answer Step 3 recorded in the plan (\`Decided by the owner.\`) shows as a Decided in the plan note, not as the old item.` And in Step 3, after item 2 and before the commit of item 6, add the item: `2b. For each comment that answers a sheet item (an unticked Decided by policy line, or a Needs you item answered with "B" or another choice), add the line \`- <question title>: option <letter> (<choice in plain words>), from the owner's PR comment. Decided by the owner.\` under \`## Decisions taken for the owner\` of \`.plans/done/<plan-file>\` (make the section when it is missing; add it only when it is not there yet). Item 6 commits it by path with the fix, so the answer is in the pushed PR and survives a resume.` In the same Step 5, both sheet calls (the `@@IF MOD_CODEX@@` line and the `@@IFNOT MOD_CODEX@@` line) also pass `--plan .plans/done/<plan-file>` (the plan of this branch, when it exists) and, when the run report exists, `--report <report>`. The report is in the main checkout: `git rev-parse --path-format=absolute --git-common-dir` gives `<main>/.git`, and the report is `<main>/.plans/auto-runs/<slug>.md` (`<slug>` is the branch name without `auto/`); when the file does not exist, leave `--report` out. With both, the rebuild keeps the "Decided in the plan" notes and the policy items. In Step 1, replace `**Only a comment counts as a "no".** A box that is not ticked yet looks the same as a box that the owner does not agree with.` with `**For a Needs you box, only a comment counts as a "no".** A Needs you box that is not ticked yet looks the same as one that the owner does not agree with. A Decided by policy box is ticked by the run, so an unticked one is the owner's "no": list it with its comment, or as "unticked, no comment".`
14b. `templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml`, header comment: replace `# markers (format: .claude/skills/decision-sheet/SKILL.md). Each box is one` and the next line `# question that only a person can answer. A PR without the markers skips the` with `# markers (format: .claude/skills/decision-sheet/SKILL.md). An open box is a` / `# "Needs you" item, or a "Decided by policy" line the owner unticked; the run` / `# ticks the policy lines itself. A PR without the markers skips the`. Change no other line.
15. `references/contracts.md`, "Fixed names": add one row: name `.claude/decision-policy.md` (decision-sheet module), the sheet sections `## Needs you`, `## Decided by policy`, `## Checked by machines` (in that order, inside the markers), the 13 kind names (list them), the Timeline lines `policy: <kind>: A (<question title>)`, `policy: <kind>: <question title>`, `policy: decided in the plan: <question title>`, `policy: file missing (.claude/decision-policy.md)` and `needs you: <kind>: <question title>`, the plan line `- <question title>: option A (<choice>). Decided by policy: <kind>.` and the owner answer line `- <question title>: option <letter> (<choice>), from the owner's PR comment. Decided by the owner.`; where needed: the decision-sheet skill, `skill-auto-pipeline` Needs decision, `/pr-feedback` Step 5, the dashboard PR tab (`splitPrBody()` shows the first `##` section of the sheet); what breaks: the dashboard shows the wrong section, a policy question stops the run, a rebuild ticks a box the owner unticked.
16. `references/contracts.md`, "bootstrap.json": after the `git.tickets.board.{owner,number,status}` row, add two rows:
    - `policy.po.assignee` | string | no | The PO's GitHub login (for example `ana-po`). The decision policy names the PO for product questions. Empty = the question stays in the decision sheet.
    - `policy.backend.{repo,labels[],assignee,board,status}` | string / list / string / `{owner, number}` / string | no | Where a backend gap goes: `repo` is `self` or `owner/repo`; `labels`, `assignee`, `board` (default `git.tickets.board`) and `status` (`same-as-ticket` or a column name) need `repo`; `status` needs a board. Empty `repo` = the gap stays in the decision sheet. Only the decision-sheet module renders them (`.claude/decision-policy.md`).
17. `references/checklist.md`: in "Target state", change the decision-sheet row path cell to `` `.claude/skills/decision-sheet`, `.claude/decision-policy.md`, `.github/workflows/decision-sheet.yml` `` and its Notes cell to `The policy file comes from \`policy\` in bootstrap.json; a run reads it, never edits it`. In "Find these yourself", after the "Ticket evidence and board" row, add: `| The PO and where backend gaps go | \`policy.po.assignee\`, \`policy.backend.*\` | the person who answers product questions on the open issues (\`gh issue list\`, their comments) or in the old skills; a backend label from \`gh label list\` (for example \`backend\`); \`repo\` is \`self\` when backend issues stay in this repo; else leave it out. Show it in the summary for the owner's OK |`.
18. `references/bootstrap.example.json`: after `"git"`, add `"policy": { "po": { "assignee": "ana-po" }, "backend": { "repo": "self", "labels": ["backend"], "assignee": "", "status": "same-as-ticket" } }` (pretty-printed like the rest of the file).
18a. `templates/core/dot-claude/skills/skill-3-test/SKILL.md`, Step 2.5 (inside `@@IF HAS_BROWSER_TEST@@`):
    - Item 4, the sibling bullet: replace `otherwise list it with` followed by `` `file:line`. `` with `otherwise follow the bullet "Outside the plan, with one clear small fix" below.`
    - Item 4: replace the bullet `- **Outside the plan:** do not fix it. List it as a known limit.` with:
      ```text
      - **Outside the plan, with one clear small fix** in a file or on a screen that this branch changes (also an older defect, and a finding at 390 px): fix it now, as a finding inside the plan. A fix that makes another test fail is undone, and the finding stays open with the reason `no clear fix`.
      - **Any other finding outside the plan** stays open with one reason: `needs a PO decision`, `too large for this PR` or `no clear fix`.
      ```
    - Item 5: replace `Findings still open after round 3 go to the summary as open points.` with `Findings still open after round 3 go to the summary as open points, each with its reason from item 4 (or "still failing after 3 rounds").`
18b. `templates/core/dot-claude/skills/skill-4-verify/SKILL.md`. The same sentence goes into three places; in this step it is called FIX-NOW:
    ```text
    A finding with one clear small fix in a file that this branch changes is fixed now, also when the defect is older than this branch, and re-tested as item 2 says. A fix that makes another test fail is undone, and the finding is deferred with the reason "no clear fix". Each deferred finding names one reason: "needs a PO decision", "too large for this PR" or "no clear fix". A defect of another repo is never deferred: it follows the rule in ## Rules.
    ```
    - Codex-on Step 1 (`@@IF CODEX_IN_VERIFY@@`), item 3 (`**Record Claude's part:**`): add FIX-NOW after `re-test result.`, before `Number each finding`.
    - Same version, Codex sub-item 5: after `A VALID finding without one clear fix is deferred and goes under **Open items**.` add FIX-NOW.
    - Codex-off Step 1 (`@@IFNOT CODEX_IN_VERIFY@@`), item 3: after `Record the round: findings fixed, findings deferred, files touched, re-test result.` add FIX-NOW.
    - `## Rules`, the **Unattended** rule: replace `Fix rule violations that have one clear fix.` with `Fix rule violations and findings that have one clear fix (Step 1).`
    - An older-defect fix that changes production behaviour is a behaviour fix (When to stop, "No behaviour fix"), so round 2 reviews it. That is intended: the fix is new code in this PR.
19. `test/bootstrap-project.test.mjs`: add the tests in **Tests**.
20. `changelog.d/20261129-hands-off-decision-policy.yaml` (new, `/changelog-entry`): `kind: changed`, `audience: internal`, `scope: bootstrap-project`, a plain `summary` (the sheet now has Needs you and Decided by policy; the run applies the owner's standing answers from `.claude/decision-policy.md`; upgrade each project with `/bootstrap-project --upgrade`) and an `internal` note (the `policy` fields, the vars, the kind names).

## Tests

### Unit tests

`test/bootstrap-project.test.mjs`, with the example answers (`ana-po`, `acme-co`, label `backend`):

- **The policy file renders from the answers, and only with the module.** `bootstrapRepo()`: `.claude/decision-policy.md` exists; it contains `` `ana-po` ``, `this repo (\`self\`)`, `` `backend` ``, `` `acme-co` project 1 ``, `the same Status column as the plan's ticket`, each of the 13 kind names in backticks, and no `—` and no `@@`; the table rows come in the order of "Decisions taken for the owner" (`product choice` before `choice nobody planned`, every Needs you row before `deferred finding`, `no rule` last), checked by the index of each kind name. `bootstrapRepo((p) => { delete p.policy; return p; })`: the file contains `none (\`policy.po.assignee\` is empty)` and `none (\`policy.backend.repo\` is empty)`. `bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; })`: the file does not exist. Fails today: no template exists.
- **Render rejects bad policy values.** The `run(edit)` helper shape of the codexInVerify reject test (`--params answers.json`); each case sets the whole `p.policy` (so no example value leaks in) and exits 1 with its message in stderr: `p.policy = 'x'`, `null` and `[]` → `policy must be an object`; `{ po: [] }` → `policy.po must be an object`; `{ backend: null }` → `policy.backend must be an object` (and no crash: stderr has no `TypeError`); `{ po: { assignee: 'ana po' } }` → `policy.po.assignee must be a GitHub login`; `{ backend: { repo: 'acme' } }` → `policy.backend.repo must be "self" or "<owner>/<repo>"`; `{ backend: { repo: 'self', labels: ['a,b'] } }` → `policy.backend.labels must be a list of label names`; `{ backend: { labels: ['backend'] } }` → `need policy.backend.repo`; `{ backend: { repo: 'self', board: { owner: 'acme-co' } } }` → `policy.backend.board needs "owner" and a numeric "number"`; a status with a backtick (`{ backend: { repo: 'self', status: 'In ' + String.fromCharCode(96) + 'review' } }`) → `policy.backend.status must be "same-as-ticket" or a column name`; `{ backend: { repo: 'self', status: 'In review' } }` with `p.git.tickets = {}` → `policy.backend.status needs a board`. And one passing case: `p.policy = { backend: { repo: 'acme/api', labels: ['backend'], board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }` → exit 0. Fails today: no check exists (every case exits 0).
- **The sheet has two sections in the right order.** `skillOf(def.repo, 'decision-sheet')`: contains `.claude/decision-policy.md`, `## Step 3: Sort the items by the policy`, `**Example, step by step:**`, `(recommended)`, `**Why I recommend A:**`, `Decided in the plan: `, `Only the Needs you items count`, `Needs you: none.`, `keep the new line unticked`, `its body wins over the file`, `gh issue view <n>`, `is not a separate item`; the frontmatter `description:` lines contain no `: ` after the key (the file's frontmatter parses as `key: value` lines); does not contain `Your decisions`, `kind-6`, `kind 5`. In the fenced shape (`between(sheet, '<!-- decision-sheet:start v1 -->', '<!-- decision-sheet:end -->')`): the first line that starts with `## ` is `## Needs you` (what `splitPrBody()` shows), and `## Needs you` < `## Decided by policy` < `## Checked by machines`; every line that matches `/^- \[ \] \d+\./` is a Needs you line (it comes before `## Decided by policy`); every line in the Decided by policy part that starts with `- [` matches `/^- \[x\] \d+\./`; no indented line matches `/^\s+- \[[ x]\]/`. `between(sheet, '## Step 3:', '## Step 5:')` has no `—`. The existing assertions of "the decision sheet lists each fixed Codex finding" and "the reporting rules and the browser-test gate render into the skills that report" still pass (`A fixed finding is not a question`, `Browser test: <k> of <n> tickets`). Fails today: the sections and the policy text do not exist.
- **The pipeline applies the policy first, only with the module.** `skillOf(def.repo, 'skill-auto-pipeline')`: contains `**Decision policy.**`, `Apply the policy first.`, `policy: <kind>: A (<question title>)`, `Decided by policy: <kind>.`, `## Decisions taken for the owner`, `apply the policy now`, `policy: file missing`, `is the Needs you kind \`open decision\``, `BLOCKED: decision sheet (<reason>)`, `decision sheet: failed (`, `(the Needs you items)`, `needs you: <kind>`, `also when that is not option A`; `between(pipe, '1. **Apply the policy first.**', '2. **The questions that are left:**')` exists (item 1 before item 2) and has no `—` (the slice holds only the new lines; the existing Needs decision text keeps its own em dash). With the module off (`noSheet` of the "decision 3B" test shape): contains none of `decision-policy`, `Apply the policy first`, `policy: <kind>`, and still has `If it reports open questions, go to **Needs decision**.`; the existing "decision 3B" assertion that the off text has no `decision sheet` still passes. Fails today: the text does not exist.
- **`/pr-feedback` keeps an owner's untick of a policy line.** `skillOf(def.repo, 'pr-feedback')` contains `A Decided by policy item keeps the tick that the decision sheet gives it, except one that the owner unticked` and `an unticked one is the owner's "no"`, its Step 3 contains `Decided by the owner.` before `6. Commit by path`, and its Step 5 sheet call contains `--plan .plans/done/<plan-file>` (with and without the codex module). The rendered `.github/workflows/decision-sheet.yml` contains `"Decided by policy" line the owner unticked`. Fails today.
- **The CI check accepts the sheet shape.** Take the fenced sheet shape from the rendered decision-sheet skill, put it into a PR body text, and run the workflow's own grep logic in Node (the regexes `^- \[ \] [0-9]+\.` and `^- \[[xX]\] [0-9]+\.` of `decision-sheet.yml`, read from the rendered `.github/workflows/decision-sheet.yml` so the test fails when they change): one open box (the Needs you example) and three ticked boxes. Then tick the Needs you box: zero open. Fails today: the shape has two open boxes and no ticked boxes.
- **Clear fixes outside the plan are fixed in the loop.** With `const web = bootstrapRepo(webUi)` (the browser test renders only for a web UI): `skillOf(web.repo, 'skill-3-test')` contains `**Outside the plan, with one clear small fix**`, `too large for this PR` and `follow the bullet "Outside the plan, with one clear small fix" below`, and does not contain `do not fix it. List it as a known limit.` With `def` (Codex in verify on by default): `skillOf(def.repo, 'skill-4-verify')` contains `also when the defect is older than this branch` twice (Claude's item 3 and Codex item 5) and `findings that have one clear fix (Step 1)`. With `codexInVerify = false` (the `no` render of the "codex on by default" test): the same skill contains the sentence once. No render contains `"other repo"` among the deferral reasons.
- The existing tests pass unchanged, among them the first test (fresh render, verify green, which now also renders the policy file with the example answers) and `--unused`.

### End-to-end tests

- None. The project has no HTTP API for this change; it changes templates and the render script.

### Harness constraints

- No test runs a real headless session, so the sorting by kind, the plan edit of the Needs decision section and the sheet content of a real run are checked only as rendered text. The first "to PR" run after the owner's `/bootstrap-project --upgrade` proves them (Open items).
- The dashboard `splitPrBody()` is not run by this test file; the test checks the fact it depends on (the first `##` heading of the sheet shape). The dashboard tests do not change.

### AI output

None. No line limits text that an AI model writes; the sheet format is checked as template text.

## Browser test

None: the change has no screen. It changes template text, `render.mjs` and the reference docs; the dashboard PR tab reads the sheet as before.

## How to verify

```bash
node --test test/bootstrap-project.test.mjs
npm test
grep -n "Decided by policy" skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md
grep -n "Apply the policy first" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md
grep -n "policy.backend" skills/bootstrap-project/references/contracts.md
node .claude/scripts/changelog-validate.mjs --base origin/main
```

## Open items (owner, after the merge)

- Run `/bootstrap-project --upgrade` in this repo and in each project with the decision-sheet module, and fill `policy` in its `.claude/bootstrap.json` (the PO login, the backend repo and label) where the project has a PO or a separate backend. A headless run cannot write `.claude/`.
- The first "to PR" run after the upgrade: check that the sheet shows `## Needs you` first on the dashboard PR tab, that a policy question did not stop the run, and that the Timeline has its `policy: ` line.
