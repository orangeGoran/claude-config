# Plan: Codex per step follow-up — protected paths and move checks in the reviews

- **Base**: main
- **Parent**: .plans/20261209-132913-codex-per-step-parent.md (item 3)
- **Tickets**: orangeGoran/claude-config#205
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Item 3 of the parent plan, ticket #205 (follow-up of #112 and PR #201). Two gaps stay after PR #201:

1. The check after a Codex step (`codex-step.mjs check`, function checkCommand) refuses only a commit and edits under `.claude/`, `.vscode/` and `.codex/`. The Claude sessions also may not edit the project's `rules.protectedPaths` (render.mjs writes `Edit(<glob>)` and `Write(<glob>)` deny rules for them). PR #201 Decision Sheet item 1 (finding F9) moved this to a follow-up. After this plan, the check also refuses a changed path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`.
2. The last #112 comment (2026-12-12, lessons of the dashboard split 17d–17f) says that two of the move risks were found only by the review. The Codex implement skill already names them (pipeline-implement "A move must also keep the runtime behaviour"), but the review prompts do not. After this plan, the code review (Claude part and Codex part) and the test review check them by name: `export let` behind a copy (export a getter; a live ES re-export is fine), an object spread that drops get/set, `ctx` read at module level, a fallback of a missing export with the wrong kind of value, and stale old paths after a move.

## Context

- Parent plan sections: Plans (items 1 and 2 are merged: PR #185, PR #201), Later (the `engines` field of the Insights run log stays there).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- The repo's own `.claude/` and `.codex/` copies come from the templates. A headless run cannot write `.claude/` or `.codex/`, so this plan changes only the templates under `skills/bootstrap-project/`. The repo gets the change with `/bootstrap-project --upgrade` after the merge (owner, by hand), as in 8a and 8b.
- Claude's code review is the built-in `/code-review` skill (`Skill(skill: "code-review", args: "high --fix")` in skill-4-verify Step 1). Its prompt is not in this repo, so the Claude part of the move checks is a new pass of skill-4-verify: a subagent with Grep and Read only, the same pattern as the Secrets scan and the Security pass of Step 2.
- No old data: the change reads `.claude/bootstrap.json` when the check runs and stores nothing.

## Decisions taken for the owner

- **Glob rules from lane-check.mjs.** codex-step.mjs imports globToRegExp from lane-check.mjs (core script, it ships in every bootstrapped repo next to codex-step.mjs) and does not copy it — one glob rule for the lane check (R3) and the Codex check.
- **No bootstrap.json → only the fixed folders; bad JSON → exit 2 (fail closed).** A repo with no `.claude/bootstrap.json` has no protected globs. Valid JSON whose root is not an object (`null`, a list, a number) also gives no globs, the same rule as fastLaneOf of lane-check.mjs (`if (!answers || typeof answers !== 'object') return { off: true };`). A file that is not valid JSON makes `check` exit 2, so the launcher sets `FAILED: <phase>` ("the hook check after Codex could not run"), as for every other exit 2 today — an unchecked tree never goes on.
- **The globs are read when `check` runs (after Codex).** This is safe: an edit of `.claude/bootstrap.json` is itself a `.claude/` path, so a Codex step that removes a glob is refused anyway.
- **The second check after the post-edit lint refuses a lint rewrite of a protected path too.** Its Diagnosis line says `codex changed <path>` as today for a `.claude/` path that the lint wrote; the plan keeps that text (one Diagnosis form; the Timeline line `codex hook checks: lint errors …` before it shows that the lint ran).
- **Gitignored files under a protected glob are not seen.** The mark lists the git status of the tree plus the ignored files of the three fixed folders only. A gitignored file that matches a glob (for example a generated file in `.gitignore`) is not in the mark. The Codex skill Limits now name `rules.protectedPaths`, so Codex is told; the check does not scan ignored files of every glob (a `git status --ignored` of the whole tree lists `node_modules/`).
- **Claude part of the move checks: a Grep/Read subagent in skill-4-verify Step 1, round 1, any engine.** The built-in `/code-review` prompt cannot change. The verify session does not review its own code inline, so a subagent does it, as the Secrets scan does. It runs only when the diff moves code; its findings get `F<n>` numbers and the fix rules of Step 1 item 3.
- **Move gate (committed and uncommitted work).** In a pipeline run, verify runs before the one commit of the plan, so the gate reads the work tree against the merge base, as skill-4-verify Step 0 and validate-implementation already do: `git merge-base @@BASE_BRANCH@@ HEAD` (record it as `<merge-base>`), then `git diff --find-renames --name-status <merge-base>` (committed, staged and unstaged work), `git diff --numstat <merge-base>` and `git ls-files --others --exclude-standard` (untracked new files). The change may move code when the name-status lists an `R` or a `D` line, or when a new file (an `A` line or an untracked file) comes with a changed file that has 10 or more removed lines in the numstat. A tracked delete and an untracked new file count as a candidate. The gate only picks the candidates: the subagent gets the candidate sources (the `R`/`D` old paths and the files with removed lines) and the candidate targets (the new paths), first checks that removed code reappears in a target, and reports `no move` when it does not. Not covered: code moved between two files that both existed before (no new file); the validators and the Codex review still read that diff. The merge base uses the local base branch, as Step 0 does.
- **Absolute globs stay out.** globToRegExp returns null for a `//…` or `~/…` glob (lane-check.mjs doc comment: "it never matches a repo path"). Such a glob names a path outside the repo; the mark lists only repo paths, so no glob form could refuse it. Dropping it changes nothing; the Claude deny rule for it stays as render.mjs writes it. One rule, written once in skill-4-verify and named by the other texts (validate-implementation uses its own base argument `<base>` in place of `@@BASE_BRANCH@@`).
- **`export let` risk: a copy, not a live re-export.** An ES module re-export (`export { x } from './a.js'`, `export * from`) keeps the live binding. The risk of #112 is a copy: a generated object or a spread that reads the value once (`const api = { x }`, `{ ...mod }`), or a `const y = x` at module level. The review texts name the copy and say that a live re-export is fine.
- **A move-check fix is a behaviour fix.** It changes runtime behaviour, so it allows round 2 of Step 1 as any other behaviour fix. The move check itself runs in round 1 only.
- **No word "Codex" in the non-Codex variant.** `test/bootstrap-project-run-rules.test.mjs` forbids it in the rendered skill-4-verify without the codex module; the move check text of that variant does not use it.
- **Test review: the test-reviewer agent gets the move behaviors; the Codex test-review skill follows it.** The Codex test-review skill reads `.claude/agents/test-reviewer.md` and follows it, so one edit of the agent template covers both engines.
- **The Codex test-review hook check (skill-4-verify Step 2.5 item 5) names the globs too.** Its allow list is already narrow (test paths and `.plans/.test-review/`); a test path that matches a `rules.protectedPaths` glob is refused as well. Consistency sweep of the same defect.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file under `apps/dashboard/` changes.
- **No npm dependencies.** Kept: codex-step.mjs uses only Node built-ins and an import of the core script lane-check.mjs.
- **Public repo: no private data.** Kept: the templates stay generic; the tests use made-up globs (`src/generated/**`) and names (`Ana Example`, `ana@example.test`).
- **Global rules affect every project.** The plan changes `skills/bootstrap-project/` templates. Every project gets the stricter check and the review texts with its next `/bootstrap-project --upgrade`. A project with no `rules.protectedPaths` sees no change in the check. The root `CLAUDE.md` is not changed.
- **Never stop processes by name.** Not touched: no step starts or stops a process.
- **Tests for logic changes.** codex-step.mjs gets cases in its selftest (run by `test/codex-step-script.test.mjs` on the rendered copy) and rendering checks in `test/bootstrap-project-codex-steps.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` and `skills/bootstrap-project/references/contracts.md` get one changed sentence each, in the current state.

## Contracts

- `codex-step.mjs check` (caller: the `codex_step()` function of the `auto-pipeline.sh` template): same options and exit codes; exit 1 now also for a changed path that matches a `rules.protectedPaths` glob; exit 2 also for a `.claude/bootstrap.json` that is not valid JSON (exit 1 when that file is itself one of the changed paths: Codex broke it, so it is a protected change). The Diagnosis line keeps the form `- codex changed <paths>.`
- `codex-step.mjs mark`: exit 2 and no mark file for a `.claude/bootstrap.json` that is not valid JSON, so the launcher falls back to Claude (`mark failed`) before Codex runs.
- `rules.protectedPaths` of `.claude/bootstrap.json` (reference: `skills/bootstrap-project/references/contracts.md`): a new reader, no change of the format.
- `isProtected()` of codex-step.mjs: a new optional second argument (the RegExp list); a call with one argument works as today.

## Reference implementation

- Closest existing pattern: R3 of lane-check.mjs (reads `rules.protectedPaths` and matches repo paths), and the fixed-folder check of codex-step.mjs; for the review pass, the Secrets scan subagent of skill-4-verify Step 2.
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs`, `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs` (harness and check cases), `skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs` (head, globToRegExp, fastLaneOf), `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md`, `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md` (Do the work, Limits), `test/codex-step-script.test.mjs`.
- Mirror:
  - lane-check.mjs fastLaneOf → `protected: strs(answers.rules?.protectedPaths).map(globToRegExp).filter(Boolean)` → codex-step.mjs protectedPatterns(root) (the same expression, the same ENOENT rule).
  - codex-step.selftest.mjs case "check refuses a changed .codex file" → a new case "check refuses a path of rules.protectedPaths".
  - skill-4-verify "### Secrets scan (subagent, Grep and Read only)" → "### Move check (subagent, Grep and Read only)" in Step 1.
  - pipeline-implement "A move must also keep the runtime behaviour" list → the same five items in validate-implementation, the move check prompt and test-reviewer.md.
- Deviations: protectedPatterns does not need `pipeline.fastLane` (fastLaneOf returns `{off: true}` without it, so it cannot be reused as it is) — that is why it reads the answers file itself.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs` — modified: protectedPatterns, isProtected with globs, checkCommand uses them, head comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs` — modified: new check cases and isProtected cases.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md` — modified: the move check pass in both Step 1 variants, a row-1 evidence note, the glob rule in the Codex test-review hook check.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md` — modified: a "Moves" hunt section and a checklist line.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md` — modified: the Limits line names rules.protectedPaths; the export let move-keeps item names a copy, not a live re-export.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md` — modified: the Limits line names rules.protectedPaths.
- `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md` — modified: the Limits line names rules.protectedPaths.
- `skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md` — modified: the move behaviors and two WEAK examples.
- `skills/bootstrap-project/references/contracts.md` — modified: the rules.protectedPaths row names the Codex check.
- `docs/plans-dashboard.md` — modified: the Codex step paragraph names the protected paths.
- `docs/roadmap.md` — modified: the Pipeline diet 3 item names plan 8c.
- `test/bootstrap-project-codex-steps.test.mjs` — modified: rendering checks of the new texts.
- `changelog.d/20261212-codex-protected-paths-move-review.yaml` — new: the release note.
- `.plans/20261209-132913-codex-per-step-parent.md` — modified: item 3 (written by the plan step, not by the run).

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. codex-step.mjs gets one new import of the core script lane-check.mjs (both are rendered into `.claude/scripts/` of every repo: references/checklist.md core rows).

## Breaking changes

- `codex-step.mjs check`: consumers — the `auto-pipeline.sh` template (`codex_step()`), `codex-step.selftest.mjs`, `test/bootstrap-project-codex-steps.test.mjs` (chain cases). Exit codes and output form stay; only more paths are refused. No consumer change.
- `isProtected()`: consumers — codex-step.mjs checkCommand and codex-step.selftest.mjs. The second argument is optional. No consumer change.

## Steps

1. `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs`: add `import { globToRegExp } from './lane-check.mjs';`. Add the exported function protectedPatterns(root) with a doc comment: read `<root>/.claude/bootstrap.json`; ENOENT → `[]`; other read errors throw; JSON.parse failure → throw `Error('<file>: bad JSON (<message>)')`; a root that is not an object (`!answers || typeof answers !== 'object'`, as in fastLaneOf) → `[]`; else return the string items (non-empty) of `answers.rules?.protectedPaths` (no array → `[]`) mapped with globToRegExp, nulls removed. Change isProtected(p) to isProtected(p, patterns = []): true for the fixed folders as today, or when a pattern tests true on p. Update its doc comment.
2. Same file, checkCommand: compute `const patterns = protectedPatterns(root);` before takeMark, and use `changed.filter((p) => isProtected(p, patterns))`. Update the head comment of `check` (line "HEAD moved, or a changed path under .claude/, .vscode/ or .codex/") to add "or a path that matches a rules.protectedPaths glob of .claude/bootstrap.json", and the PROTECTED doc comment to say the globs come on top.
3. `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs`: add `import { globToRegExp } from './lane-check.mjs';` next to the codex-step.mjs import, and add the cases of the Tests section (check with globs, isProtected with patterns, a null root).
4. `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md` and `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md`: after the Limits line ``Never edit a file under `.claude/`, `.vscode/` or `.codex/`.`` add the line ``- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the launcher refuses it.`` `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md`: after the same Limits line add ``- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the verify step refuses it.`` (keep the old line word for word in all three: a test checks it). In pipeline-implement, the move-keeps item "A value that changes after load (`export let`) does not survive a copy or a re-export: export a getter function." becomes "A value that changes after load (`export let`) does not survive a copy (a generated object, a spread, a `const` that reads it once): export a getter function. A live ES re-export keeps the binding."
5. `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md`, in both Step 1 variants (`@@IF CODEX_IN_VERIFY@@` and `@@IFNOT CODEX_IN_VERIFY@@`): add the subsection `### Move check (subagent, Grep and Read only)`. Codex variant: after the "### One round" items, before "### When to stop". Other variant: after the round items, before the paragraph that starts with "**Stop the loop**". Text: in round 1 only, with any engine, after the reviewers of the round: run the move gate (Decisions: `git merge-base @@BASE_BRANCH@@ HEAD`, then `git diff --find-renames --name-status <merge-base>`, `git diff --numstat <merge-base>` and `git ls-files --others --exclude-standard`, each command alone; a candidate is an `R` or `D` line, or a new or untracked file next to a file with 10 or more removed lines); no candidate, or a subagent reply `no move` → row 1 says `move check: no move`. A candidate → start a subagent with Grep and Read only and this prompt: "Candidate sources (renamed, deleted or lost lines): <paths>. Candidate targets (new files): <paths>. First check that removed code reappears in a target; when none does, reply `no move` and stop. Else check by name, and report each hit with file:line and the failure: (1) an `export let` (a value that changes after load) that a consumer reaches through a copy — a generated object, a spread or a `const` that reads the value once — it keeps its first value; fix: export a getter function. A live ES re-export (`export { x } from`, `export * from`) keeps the binding and is no hit; (2) an object spread of a module or an object with `get`/`set` (`{ ...mod }`) — the spread reads each getter once and keeps a plain value, and a setter is lost; a hit only when a consumer needs the live value or the setter (an intended snapshot is no hit); (3) a context value read at module level (`const { x } = ctx` outside a handler) — keys filled later are undefined; (4) a fallback for a missing or removed export that returns another kind of value than the real export (a string, a Set, an object with methods); (5) an old path (each old path, and its base name without the extension) that a test, an import, a doc or a config still names. Say "clean" per item when there is no hit." Its hits are findings `F<n>` (mark them `(move check)`), fixed or deferred with the rules of Step 1 item 3, and re-tested as item 2 says. A fix of a hit is a behaviour fix (it allows round 2). Row 1 evidence names `move check: <n> hits, <n> fixed` or `move check: no move`. Update the row-1 How text of the Step 3 table (both variants) with that note. The text of the non-Codex variant (Step 1 and its row 1) does not use the word "Codex" (`test/bootstrap-project-run-rules.test.mjs` forbids it there).
6. Same file, Step 2.5 "Test review on Codex" item 5: after "a path under `.claude/`, `.vscode/` or `.codex/` is never allowed" add ", and neither is a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json` (read the list; the glob form is the one of the Claude path rules)".
7. `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md`: add `### Moves (code moved, split or renamed)` under "What to hunt for", after "### Discrepancies": the move gate in one line over the same diff that the Input section reads (committed, staged, unstaged and untracked work: run `git merge-base <base> HEAD`, then `git diff --find-renames --name-status <merge-base>` and `git diff --numstat <merge-base>`, each alone; take the untracked files from the `git ls-files --others --exclude-standard` of the Input section; a candidate is an `R` or `D` line, or a new or untracked file next to a file with 10 or more removed lines; a move is a candidate whose removed code reappears in a new file), then the five items of step 5 as bullets, each with its fix (item 1 with the live re-export exception). Add to the Output Checklist: `- [ ] Moves: export let behind a copy (not a live re-export), object spread of get/set, ctx at module level, fallback kind, old paths (or no move)`.
8. `skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md`: in "How to work" item 1, after "Ignore renames, doc comments, formatting and docs." add: "Exception: when code moved (the diff renames or deletes a file, or code leaves one file and reappears in a new file), these are behaviors too: a value that changes after load is seen by its consumers, a fallback of a removed feature returns the right kind of value, and no test still points at an old path." In item 4 add two WEAK examples: "a test of moved code that imports the new module directly, while the app reads it through a copy (a generated object or a spread), so it cannot see a stale `export let`"; "a test file that still names an old path of a move and passes because it is skipped or not in the run".
9. `skills/bootstrap-project/references/contracts.md`: the `rules.protectedPaths[]`, `rules.extraAllow[]` row → "Deny `Edit`/`Write` paths (`codex-step.mjs check` also refuses a Codex change of a tracked or untracked path of them; a gitignored file is not seen); extra allow rules (never push/PR)". `docs/plans-dashboard.md`: in the Codex step paragraph, "refuse a commit and an edit under `.claude/`, `.vscode/` or `.codex/`" → "refuse a commit, an edit under `.claude/`, `.vscode/` or `.codex/`, and an edit of a path of the project's `rules.protectedPaths` (a gitignored file there is not seen)". `docs/roadmap.md`, Pipeline diet 3 item: after "plan 8b (…) is built" add "; plan 8c (protected paths and move checks in the reviews, `.plans/done/20261212-004636-codex-step-protected-paths-move-review.md`, #205) is built".
10. `test/bootstrap-project-codex-steps.test.mjs`: add the rendering checks of the Tests section.
11. Release note: `/changelog-entry` writes `changelog.d/20261212-codex-protected-paths-move-review.yaml` (pattern of `changelog.d/20261209-codex-review-steps.yaml`); run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

In `codex-step.selftest.mjs` (the root test runs it on the rendered copy):

- "check refuses a path of rules.protectedPaths": the repo has `.claude/bootstrap.json` with `{"rules":{"protectedPaths":["src/generated/**"]}}` committed; mark; write `src/generated/api.js`; check → exit 1, the report has `## Status: FAILED: implement`, `- codex changed src/generated/api.js.` under `## Diagnosis`, and the Timeline line `codex hook checks: failed (codex changed src/generated/api.js)`. Fails without step 2 (exit 0 today).
- "check allows a path outside the globs": same file; write `src/notes.js` → exit 0 and stdout `src/notes.js`.
- "check with no bootstrap.json works as before": no file; write `src/generated/api.js` → exit 0.
- "check with a bootstrap.json of null gives no globs": the file is `null`; write `src/generated/api.js` → exit 0 (no TypeError).
- "check with a bad bootstrap.json exits 2": the file is `{` → exit 2, stderr starts with `codex-step check:` and names `bad JSON`; the report status is unchanged.
- "a base-name glob matches at any depth": globs `["*.lock.json"]`, write `pkg/a.lock.json` → exit 1.
- isProtected unit: `isProtected('src/generated/a.js', [globToRegExp('src/generated/**')])` true; `isProtected('src/generatedx/a.js', …)` false; `isProtected('.codex/x')` still true with no second argument.

### End-to-end tests

- `test/bootstrap-project-codex-steps.test.mjs`, rendering with the codex and test-review modules on: the rendered `.codex/skills/pipeline-implement/SKILL.md`, `pipeline-test/SKILL.md` and `test-review/SKILL.md` hold the line ``Never edit a path that matches a `rules.protectedPaths` glob``; the rendered `.codex/skills/validate-implementation/SKILL.md` holds `### Moves` and each of the words `export let`, `get`/`set`, `ctx`, `fallback`, `old path`; the rendered `.claude/skills/skill-4-verify/SKILL.md` holds `### Move check (subagent, Grep and Read only)`, `rules.protectedPaths`, the gate commands `git merge-base develop HEAD` (the fixture base) and `git ls-files --others --exclude-standard`, and the words `live ES re-export` (also in the rendered pipeline-implement, which no longer holds `a copy or a re-export`) and `10 or more removed lines`; with the codex module off the skill still holds the move check section and the gate commands (and the existing no-"Codex" assertion stays green); the rendered `.claude/agents/test-reviewer.md` holds `old path` and `Exception: when code moved`. The rendered validate-implementation holds `git merge-base <base> HEAD` and not `<base>...HEAD` in its Moves section. No `@@` left in each file.
- The existing chain case "a commit or a .codex change by Codex → FAILED: implement" stays green (the launcher path is unchanged).

### Harness constraints

The tests do not run the real Codex CLI or a real review model: the prompt texts are checked by rendering, not by a review run. The first real Codex run after the bootstrap upgrade shows the move check in use; the run report lists that under Open items.

### AI output

None.

## Browser test

None — no screen changes; the change is in a launcher script and skill texts.

## How to verify

```bash
node --test test/codex-step-script.test.mjs
node --test test/bootstrap-project-codex-steps.test.mjs
node --test test/bootstrap-project-pipeline-skill.test.mjs
node --test test/bootstrap-project-run-rules.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
