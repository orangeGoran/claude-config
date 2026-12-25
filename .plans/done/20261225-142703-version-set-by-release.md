# Plan: a project can set its version at the release, not in each PR

- **Base**: main
- **Parent**: `.plans/20261225-142702-version-per-release-parent.md`
- **Lane**: full (R1 size: 8 files, limit 4)

## Goal

A new bootstrap answer, `changelog.versionBy`, says who raises the version of a project. `"pr"` (the default) keeps today's rule: each PR raises it by one step. With `"release"`, a PR adds only its `changelog.d/` entry, and a release commit sets the version. The rendered rule texts, `/merge-parent` and the PR update of the dashboard follow the answer.

Example, with `"release"`: `develop` is on `1.4.0`. An old PR raised it to `1.5.0`. A release commit then sets `develop` to `1.6.0`. The dashboard merges `develop` into the PR and takes `1.6.0`. Today it would write `1.7.0`, and the project's gate would refuse that.

The plan also removes one line of work from each project: a new parent plan no longer needs a link in the big-plan document (step 7).

## Context

- Parent plan sections: child plan 1 of the parent plan, and its decisions.
- Decisions taken for this plan:
  - **The answer is a word, not a switch** (`"pr"` or `"release"`), as `changelog.noEntry` is.
  - **`"release"` needs `changelog.versionFile` and `changelog.validateCmd`.** Reason: the rendered `changelog-validate.mjs` knows only the one-step rule and has no way to calculate a release version. A missing value is an error of the render. It gets no `OWNER_VALUES` entry: the owner sets the new answer by hand, so no template update can ask for it.
  - **`"release"` with the changelog module off is an error of the render.** Reason: without `changelog.d/` there is nothing to calculate a version from.
  - **In the release mode, the merge code reads both the mode and the version file from `.claude/bootstrap.json` of the parent branch.** Reason: a project with `validateCmd` has no `changelog-validate.mjs`, so the current code would guess the root `package.json`. In the default mode, the version file comes from `changelog-validate.mjs`, as today.
  - **A damaged answers file stops the merge.** Only a missing file or a missing field means `"pr"`. Reason: a wrong guess pushes an invented version.
  - **No link line for a parent plan (step 7).** Reason: the owner decided it on 25 Dec 2026; no script reads the list, and tools find parent plans by the file name. This repo's own `AGENTS.md`, `/skill-1-plan` and `docs/roadmap.md` keep the rule until the owner runs the next template upgrade here.
  - **When both sides moved the version, the parent's version wins, also on a sprint branch.** When only the branch moved it, the branch keeps it. Reason: a release branch must keep its new version when it takes in the parent.
- Open decisions this plan does not take: none.
- Old data: an answers file without the field means `"pr"`. An open PR that raised its version before the switch keeps the raise until the parent's version moves; the project's own gate accepts or refuses it, and its author then removes the raise.
- Known limit: the merges handle only a version file that is a `package.json`, as today. For another file, the PR update and `/merge-parent` stop with a message.
- Known limit: a release branch on `1.6.0` that takes in a parent with a hotfix `1.5.1` gets `1.5.1`. The release must then be prepared again. The code cannot see this case apart from a sprint branch with an old high version, where the parent must win.

## Hard rules

- **Restart after dashboard changes:** `apps/dashboard/core/pr-update.mjs` and `apps/dashboard/features/watcher/watcher-pr-update.mjs` change. The run report lists `npm run restart` under Open items.
- **No npm dependencies:** none added. `pr-update.mjs` keeps no imports (its test checks this).
- **Public repo: no private data:** only made-up versions and branch names.
- **Global rules affect every project:** `skills/merge-parent/` changes for each project, but a project with no `versionBy` gets the same result as today. Tests check this.
- **Never stop processes by name:** not touched.
- **Tests for logic changes:** see Tests.
- **Docs: current state only:** the docs describe the two values, with no history.

## Contracts

None.

## Reference implementation

- Closest existing pattern: `changelog.noEntry` in `skills/bootstrap-project/scripts/render.mjs` (a word with a list of allowed values, a check in `checkParams()`, and flags for the templates), and `versionFileOf()` in `apps/dashboard/core/pr-update.mjs` (a pure reader of a file text at a git ref).
- Files read: `skills/merge-parent/merge-parent.mjs`, `apps/dashboard/core/pr-update.mjs`, `updateOnePr()` and `readBase()` in `apps/dashboard/features/watcher/watcher-pr-update.mjs`, the changelog parts of `render.mjs`, each template block with `HAS_VERSION_BUMP`, `test/merge-parent-script.test.mjs`.
- Mirror: `CHANGELOG_NO_ENTRY` → `CHANGELOG_VERSION_BY`; `versionFileOf(scriptText)` → `versionSetupOf(answersText)`.
- Deviations: `versionSetupOf()` reads `.claude/bootstrap.json`, not the validator script, because a project with its own validator has no such script.

## Affected files

- `skills/bootstrap-project/scripts/render.mjs` — modified: the allowed values, the checks and the template flags
- `skills/bootstrap-project/references/bootstrap.example.json` — modified: the new answer with its default
- `skills/bootstrap-project/references/contracts.md` — modified: the row of the new answer, and the row of the version file
- `skills/bootstrap-project/references/checklist.md` — modified: the changelog module row and the interview row
- `skills/bootstrap-project/templates/core/AGENTS.md.tmpl` — modified: no link line for each parent plan
- `skills/bootstrap-project/templates/core/parent-plan.md` — modified: no link under Phases for a parent plan
- `skills/bootstrap-project/templates/core/dot-claude/agents/plan-validator.md` — modified: the release note check
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md` — modified: the release note texts, and no link line for a parent plan
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: the flag of the suite mark lines
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: the rule for a conflict in the release number
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md` — modified: the flag of the suite mark line
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` — modified: the flag of the scope line
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md` — modified: the paths of the commit check
- `skills/bootstrap-project/templates/modules/changelog/changelog.d/AGENTS.md.tmpl` — modified: the rule of the mode
- `skills/bootstrap-project/templates/modules/changelog/changelog.d/README.md` — modified: the rule of the mode
- `skills/bootstrap-project/templates/modules/changelog/dot-claude/skills/changelog-entry/SKILL.md` — modified: no raise in the release mode
- `skills/bootstrap-project/templates/modules/changelog/dot-github/workflows/changelog-gate.yml` — modified: the header comment
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md` — modified: the release note check
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-plan/SKILL.md` — modified: the release note check
- `apps/dashboard/core/pr-update.mjs` — modified: the reader of the answer, and the rule of the release mode
- `apps/dashboard/features/watcher/watcher-pr-update.mjs` — modified: reads the answer at the base commit
- `skills/merge-parent/merge-parent.mjs` — modified: reads the answer at the parent ref
- `skills/merge-parent/SKILL.md` — modified: the text of the two modes
- `docs/plans-dashboard.md` — modified: the paragraph about the PR update
- `apps/dashboard/test/pr-update.test.mjs` — modified: tests of the pure rules
- `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs` — modified: tests of the PR update
- `apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs` — modified: the git stub answers the read of the answers file as a missing file, and a test of a failed read
- `test/merge-parent-script.test.mjs` — modified: tests of the merge
- `test/bootstrap-project-render-options.test.mjs` — modified: tests of the rendered texts
- `test/bootstrap-project-pipeline-skill.test.mjs` — modified: rows of the wrong answers
- `changelog.d/<YYYYMMDD>-version-set-by-release.yaml` — new: the entry

## Wiring & registration

No new module. `versionSetupOf()` is a new export of `apps/dashboard/core/pr-update.mjs`. Add it to the named import of `skills/merge-parent/merge-parent.mjs` and of `apps/dashboard/features/watcher/watcher-pr-update.mjs`.

## Breaking changes

| Changed | Consumers | Effect |
| --- | --- | --- |
| `targetVersion()` | `versionPlan()` in `merge-parent.mjs`, `updateOnePr()` | One new optional input, `by`. Without it, the result is the same |
| `/merge-parent` reads the answers file of the parent in each run | each project | A damaged answers file stops the run, also with nothing to merge. A project with a good file, or with none, sees no change |
| The PR update reads one more file at the base commit | the git stub in `routes-watcher-pr-update.test.mjs`, which answers each call with an empty text | An empty answers file is damaged, so the stub must answer that read as a missing file |
| `HAS_VERSION_BUMP` | the template blocks | False in the release mode. The three files that only need the version file get `HAS_VERSION_FILE` |
| The link line of a parent plan | new parent plans of each project | The templates no longer ask for it. Tools find parent plans by `.plans/*-parent.md` and the `> **Master plan.**` line |

## Steps

1. **Answer.** In `render.mjs`, next to `CHANGELOG_NO_ENTRY`: `export const CHANGELOG_VERSION_BY = ['pr', 'release'];`. In `checkParams()`: a value outside the list is an error that lists the values; `"release"` with no `versionFile`, or with no `validateCmd`, is an error that names the missing field; `"release"` with a `versionFile` that has `..` or starts with `/` is an error, as in the merge code; `"release"` with `modules.changelog: false` is an error.
2. **Flags.** In `render.mjs`: `HAS_VERSION_FILE: Boolean(clVersionFile)`, `VERSION_BY_RELEASE` (a version file and `versionBy === 'release'`), and `HAS_VERSION_BUMP` becomes "a version file and not `VERSION_BY_RELEASE`". So each `@@IFNOT HAS_VERSION_BUMP@@` text also serves the release mode.
3. **Suite marks.** In `skill-3-test/SKILL.md`, `phase-verify.md` and `unit-suite.md`, replace `HAS_VERSION_BUMP` with `HAS_VERSION_FILE`, in both the `IF` and the `IFNOT` line. The version file still changes when the parent comes in, so the marks must still ignore it.
4. **Changelog texts.** Add an `@@IF VERSION_BY_RELEASE@@` block to:
   - `changelog.d/AGENTS.md.tmpl` and `changelog.d/README.md`: a normal PR does not change `version` in the version file; the release sets it from the entries. The one exception is a release PR: it changes only the version, to the number that the project's release command gives, and it needs no entry. A breaking change starts its `internal` note with `BREAKING:` at each version, not only while it is `0.x`. The `contracts.md` row says that the release command of the project must read this word.
   - `changelog-entry/SKILL.md`: the same rule, in place of Step 3b, with the heading "Step 3b — Leave the version alone".
   - `changelog-gate.yml`: make the header comment follow the mode.
5. **Plan and review texts.** `@@IF@@` works only on whole lines, so a part of a line needs a text value of `buildVars()`, as `CHANGELOG_NO_ENTRY_SHORT` is. With `VERSION_BY_RELEASE`:
   - `skill-1-plan/SKILL.md` (the note under Steps, and the self-check), `plan-validator.md` and the Codex `validate-plan/SKILL.md`: a step that raises the version is a finding, except in a plan for a release PR that changes only the version.
   - the Codex `validate-implementation/SKILL.md`: a changed `version` is a finding, except a change that came in with a merge of the base, and except a release PR that changes only the version.
   - `skill-1-plan/SKILL.md`, the note under Affected files: the last sentence (the version file item) becomes the text value `VERSION_FILE_ITEM_NOTE`: today's sentence, or in the release mode "A plan does not change the version file for its version: the release does."
   - `phase-document-commit.md` (both lines): " (with its version raise)" becomes the text value `WITH_VERSION_RAISE`, which is empty in the release mode. A project with no version file keeps today's text.
6. **Ship text.** In `skill-5-ship/SKILL.md`, "A version field that both sides changed": with `VERSION_BY_RELEASE`, take the value of the base and make no step. Else keep today's text. In Step 1.6, the words ", and a version file changes on every PR" (with the comma) become a text value that is empty in the release mode.
7. **Parent plan link.** In `AGENTS.md.tmpl`, delete the sentence that says the big-plan document links each parent plan. In `skill-1-plan/SKILL.md`, delete the sentence "Add one line that links it to …", and in Step 0 change "(`*-parent.md`, linked from …)" to "(`*-parent.md`)". In `templates/core/parent-plan.md`, delete ", linked under Phases".
8. **Pure rules.** In `pr-update.mjs`:
   - Move the safe-path check of `versionFileOf()` into a helper that both readers use.
   - `versionSetupOf(answersText)` returns `{ by: 'pr' }` for null (no file), for an object with no `changelog` or no `changelog.versionBy`, and for the value `'pr'`. It returns `{ by: 'release', file }` for `'release'` with a safe `changelog.versionFile`. It returns `{ error }` for a text that is not a JSON object, for a `changelog` that is there but is not an object (null, a list, a text), for any other value, and for `'release'` with an empty or unsafe path.
   - `targetVersion({ mergeBase, head, base, by = 'pr' })`: after the "base has no version" check, `by === 'release'` returns `{ version: base, kind: 'base' }` when `parseVersion(base)` accepts it, else the error "version is not x.y.z". The keep rules above it stay first: when only one side moved the version, git's own merge gives the right value and the code writes nothing, so there is no check of the parent's version.
9. **PR update.** Add one helper in `watcher-pr-update.mjs` that takes a commit, reads both files there and returns `{ by, fields }`, `{ stop }` or `{ retry }`. In the release mode, `fields` is `versionFields(file)` with the file of the answers; else it comes from `changelog-validate.mjs`, as today. `updateOnePr()` and `readBase()` both use it.
   - A missing answers file is `by: 'pr'`. Any other failed `git show` of it is a retry (`readBase()`: `{ failed: true }`). Tell them apart as `readOriginPlan()` in `apps/dashboard/core/origin-plan.mjs` does: a failed `git show` with an exit code, and then a `git ls-tree --name-only <commit> -- .claude/bootstrap.json` that works and lists nothing, is a missing file. Never read git's message text (`apps/dashboard/AGENTS.md`).
   - `{ error }`, or a version file that is not a `package.json`, is the version stop that exists today, with its reason.
   - `updateOnePr()` passes `by` to `targetVersion()`.
10. **`/merge-parent`.**
    - Add `setupAt(ref)`: it reads only `.claude/bootstrap.json` at `ref` and returns the result of `versionSetupOf()`. An `{ error }`, or a failed read of a file that exists, stops the run. It finds a missing file with `git ls-tree`, as step 9 does. It never looks at `changelog-validate.mjs` or at the kind of the version file.
    - `start()` calls `setupAt('origin/' + parent)` right after the fetch, before the "Already up to date" path, and `finish()` calls it before it commits. So a damaged answers file stops each push. Both give the result to `publish()` and `changelogCommand()` as `setup`.
    - `fieldsAt(ref)` calls `setupAt(ref)` first and returns the fields with `by`. In the release mode, the version file comes from the answers, and a file that is not a `package.json` stops the run, as today.
    - `versionPlan()` passes `fields.by` to `targetVersion()`. `unpushedMergeCase()` gets its fields from the parent commit of each merge, so it uses the mode of that merge. In `versionPlan()`, `skip` prevents the version decision only when `by` is `'pr'`. So in the release mode a sprint branch, or a branch with no PR, can also stop on a version that does not parse. That is intended. The `why` text for the release mode says "the parent's version: the release sets it".
    - In `publish()`, when the changelog check has a version line and `setup.by` is `'release'`, stop with "the changelog check refuses the version: no push". This comes before the look at `versionCase`, so it also covers a second run with an unpushed merge. The default mode does not change. A project's own validator with other words gives an "other" line, and that stops the push already today. In the release mode, when a PR needs the check and `changelogCommand()` finds no command, stop with "no changelog command: no push"; the default mode still says "not available" and pushes. In the release mode, `PASS` counts only when the command also exits with 0; else stop with the command's output.
    - `changelogCommand()` skips `.claude/scripts/changelog-validate.mjs` in the release mode and takes the project command. Reason: the render leaves an unused old script for the owner to delete, and that script asks for a raise.
11. **Docs.** Update `skills/merge-parent/SKILL.md` ("What the script does"), the PR update paragraph of `docs/plans-dashboard.md`, the field table of `contracts.md` (the new row, and the `changelog.versionFile` row, which says that each PR raises it, and gets the limit that the merges handle only a `package.json`), both rows of `checklist.md` (the `changelog.d/` module row and the interview row "Changelog languages, version file, …"), and add `"versionBy": "pr"` to `bootstrap.example.json`.
12. **Tests**, then the release note (`/changelog-entry`). This repo has no version file, so there is no raise.

## Tests

### Unit tests

- `versionSetupOf`: null, no field and `pr` give `pr`; `release` with `package.json` and with `apps/web/package.json` gives the file; an empty text, broken JSON, a JSON list, `"changelog": null`, `"changelog": []`, an unknown word, an empty path and `../x/package.json` give an error.
- `targetVersion` with `by: 'release'`: `1.4.0`, `1.5.0`, `1.6.0` (merge base, branch, parent) give `1.6.0`; only the parent moved: keep; only the branch moved: keep; both sides on `1.6.0` give `1.6.0`; both sides moved and the parent has no version, or has `1.6`: error; only the parent moved and has `1.6`: keep. The current test stays as it is, so the default is proven the same.
- All release-mode merge tests use a repo as that mode makes it: no `changelog-validate.mjs`, and a `.claude/bootstrap.json` with `versionBy`, `versionFile` and `validateCmd`. For a PR, the check command comes from `changelog.d/AGENTS.md`, as in the last test of `test/merge-parent-script.test.mjs`.
- `/merge-parent`, release mode, with a PR: both sides moved, so the version lines conflict. The script solves it alone, writes the parent's version and pushes.
- `/merge-parent`, release mode, on `sprint/demo`: merge base `1.4.0`, sprint `1.9.0`, parent `1.5.0` gives `1.5.0`. The same case in the default mode gives `1.9.0`.
- `/merge-parent`, release mode, on a release branch: only the branch moved the version, and it stays.
- `/merge-parent`, release mode, with `apps/web/package.json` as the version file and another version in the root `package.json`: only the first one changes.
- `/merge-parent`, release mode: a version line of the check stops the push, also in a second run with the merge not pushed. A line with other words stops it too.
- `/merge-parent`, release mode, with an old `changelog-validate.mjs` left in the repo: the project command runs, not the old script.
- `/merge-parent` with a broken answers file, and with `"changelog": null`: it stops and pushes nothing, also with no incoming commits on a sprint branch.
- `/merge-parent`, release mode, with a PR and no changelog command in `changelog.d/AGENTS.md` or `AGENTS.md`: it stops and pushes nothing. The same for a command that prints `PASS` and exits with 1.
- `/merge-parent`, default mode, with `VERSION_FILE = 'pyproject.toml'` and nothing incoming: it pushes the branch commits, as today.
- PR update of the dashboard, release mode: the PR gets the parent's version, and the commit message names it. The same with a nested version file. A broken answers file gives a version stop and no push. A failed read of the answers file (`git show` fails and `git ls-tree` lists the path, or `git ls-tree` fails) keeps the queue entry and pushes nothing; a path that `git ls-tree` does not list is the default mode.
- Render with `"release"`: no rendered `.md` or `.yml` file asks for a raise ("raises `version`", "Raise the version", "the version raise", "one-step SemVer raise"); scripts are left out, because the comments of `lane-check.mjs` hold such words; `changelog.d/AGENTS.md` and `/changelog-entry` have the new rule and the exception for a release PR; the suite mark lines still have `--version-file`; no `@@` is left.
- Render with no `versionBy` and with `"pr"`: both outputs are equal, except `.claude/bootstrap.json` itself.
- Render, both modes: no rendered `.md` file asks for a link line for a parent plan, the parent plan skeleton included.
- Wrong answers: an unknown word, `"release"` with no `versionFile`, `"release"` with no `validateCmd`, `"release"` with `../x/package.json` and with `/x/package.json`, and `"release"` with the changelog module off.

### End-to-end tests

None: no HTTP endpoint changes. The merge tests run on temporary git repos with a fake `gh`.

### Harness constraints

The sprint merge-back (`apps/dashboard/features/sprints/merge-back.mjs`) has no version code, so it gets no test. The sprint case of `/merge-parent` covers the version.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/pr-update.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs
node .claude/scripts/check-slot.mjs one test/merge-parent-script.test.mjs
node .claude/scripts/check-slot.mjs one test/merge-parent-skill.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-render-options.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-pipeline-skill.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-check-slots.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
