# Plan: /merge-parent gives the version its next step, and the browser test can post evidence without asking

- **Base**: main
- **Parent**: .plans/20261127-233245-hands-off-pipeline-parent.md

## Goal

Two global skills stop asking the owner for things a written rule can decide.

1. `/merge-parent` (`skills/merge-parent/SKILL.md`): when the parent branch moved the project's version, the merge commit gets the parent's version plus this branch's own step (patch, minor or major). It then runs the project's changelog check. It never asks the owner about the version. The rule gives the same result as the watcher's PR update of hands-off plan 4 (`.plans/20261129-085804-keep-auto-prs-updated.md`, `targetVersion()`).
2. `browser-usability-test` (`skills/browser-usability-test/`): a new project profile field `evidence` (`"auto"` or `"ask"`, default `"ask"`). With `"auto"`, section 9 posts the before/after pictures on the ticket without the question "Upload evidence to …?". A project without the field works as today.

Example 1, end to end (made-up values):

1. `develop` of `acme/shop-web` has `package.json` version `1.4.0`. The owner has three open PRs; each set `1.5.0` (a minor step from `1.4.0`).
2. PR A merges. `develop` is now `1.5.0`.
3. The owner runs `/merge-parent` on PR B (branch `auto/20261201-091000-export-csv`). Both sides set `1.5.0`, so git merges with no conflict.
4. The skill reads the versions: merge base `1.4.0`, branch `1.5.0` (a minor step), parent `1.5.0`. The parent moved, so the result is `1.5.0` + minor = `1.6.0`. It writes `1.6.0` into `package.json` and into the two root version fields of `package-lock.json`.
5. It commits the merge (one commit, with the version in it), runs `node .claude/scripts/changelog-validate.mjs --base origin/develop` (`package.json: 1.5.0 -> 1.6.0`, PASS) and pushes. The report says `version 1.5.0 -> 1.6.0 (this branch's minor step on top of develop)`. No question.
6. Later PR C merges (`develop` is `1.6.0`), and the owner runs `/merge-parent` on B again. Merge base `1.5.0`, branch `1.6.0` (minor), parent `1.6.0` → `1.7.0`.

Example 2, end to end (made-up values):

1. The profile `shop` (`~/.claude/browser-usability-test/projects/shop/project.json`) has `"evidence": "auto"`. The owner set it once with `node profile.mjs set-evidence shop auto`.
2. In a chat, the owner asks for a browser test of the change for ticket `acme/shop-web#31` (the only entry of `issues`).
3. The run tests the change. Section 9 takes 2 before/after pairs, opens each picture and checks it for secrets and real data, posts one comment on `#31` with `gh issue comment … --attach`, reads it back, and gives the owner the comment link. It asks nothing.
4. In the profile `blog`, which has no `evidence` field, the same run ends with the question "Upload evidence to acme/blog-web#7?", as today.

## Context

- Hands-off parent plan, "Findings": the owner ran `/merge-parent` by hand for each version conflict; "Owner decisions on Q1 to Q3 (2026-11-29)", Q2: the version becomes "the base version plus the same kind of step the PR made". Plan 4 does this for open `auto/*` PRs with a script, after each merge. This plan gives the same rule to `/merge-parent`, which the owner runs in a chat, and which plan 4's stop notification points to ("Click Fix conflicts in the chat", the **Fix conflicts** button runs `/merge-parent <base>`).
- The rule already exists for the ship step: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md`, Step 2, "A version field that both sides changed": "Start from the base's version and make this branch's step again". `/merge-parent` has only the lockfile rule (Step 3 item 3).
- Plan 4's `targetVersion({ mergeBase, head, base })` (its Steps, item 1): keep when the branch has no version, or made no step (`head === mergeBase`), or the parent did not move (`base === mergeBase`); stop when the parent has no version but the merge base has one, or a value is not `x.y.z`, or the branch lowered it; else `bump(base, stepKind(mergeBase, head))`. Examples: `1.4.0/1.5.0/1.5.0 → 1.6.0`, `1.5.0/1.6.0/1.6.0 → 1.7.0`, `1.4.0/1.4.1/1.5.0 → 1.5.1`. This plan uses the same cases, in the same order, and the same three examples.
- Plan 4's version file (planned, not built yet; compare with `apps/dashboard/pr-update.mjs` when it lands): `const VERSION_FILE = '<path>'` in `.claude/scripts/changelog-validate.mjs` on `origin/<base>` (rendered from `changelog.versionFile`); an empty value means "the project raises no version"; no script or no line means `package.json` at the root; a value with `..`, a leading `/` or characters outside `A-Z a-z 0-9 . _ / -` stops. The lock fields: top-level `version` and `packages[""].version` of `package-lock.json` for a root `package.json`, `packages["<dir>"].version` for `<dir>/package.json`. Plan 4 stops for a version file that is not a `package.json`; `/merge-parent` stops the same way (no safe generic edit for other formats).
- The changelog check: `changelog-validate.mjs --base <ref>` checks one step from the base version (`stepProblem()`, `.claude/scripts/changelog-validate.mjs:140-145`); a branch that has not raised its version yet fails with "the version is still <v>". `--skip-required` is the `no-changelog` label case (it skips the entry and version checks). In a bootstrapped project the command is named in `changelog.d/AGENTS.md` ("must print `PASS`"), not in the root Commands table.
- The evidence question is asked in three places of the browser-test skill: `SKILL.md:132` (section 7, "Then ask whether to upload evidence to GitHub"), `SKILL.md:161` (section 9) and `references/report.md:57-59` (the report's "Upload evidence to GitHub" block). All three follow `evidence`.
- Section 9 of `skills/browser-usability-test/SKILL.md` today: "end the chat report with one question: 'Upload evidence to <repo>#<number>?' … Don't post without it." A transcript review of 22 to 30 Nov showed the owner answering "Why are you asking me that??" and "you do not need to ask" to this question.
- The profile: `project.json`, checked against `references/profile.schema.json` (`additionalProperties: false`) on every read and write by `scripts/profile.mjs` (`check()`, ajv). `profile.mjs resolve` prints the whole profile (`...project`). Fields are documented in `references/profile.md`.
- The pipeline's own browser test (`skill-3-test` Step 2.5 template) answers the section 9 question with "No, not here: `/skill-5-ship` does it". That table answer still wins in a pipeline run; `evidence` only changes what happens when nobody answers for the skill (a chat, a follow-up turn).
- No waiting plan edits these files: `grep` of `.plans/*.md` for `skills/merge-parent/` and `skills/browser-usability-test/` finds only reads. Hands-off plan 5 (`20261129-085805-pipeline-permission-gaps.md`) says "No change to … `skills/merge-parent/`" and keeps its bare `git push`; this plan does not change the push either. So this plan needs no `Waits for` line.

## Decisions taken for the owner

- **The version step runs in the merge commit.** Step 2 merges with `--no-commit` (also a clean merge), so the version edit and the merge are one commit. Reason: the owner asked for one merge commit per `/merge-parent`; a second "version" commit is what the transcripts show the owner disliked ("this extra commit goes beyond it").
- **The version is always checked, also after a clean merge.** Reason: two branches that set the same version merge with no conflict and would ship the parent's version again (Example 1, step 3).
- **Plan 4's cases, written as an ordered list in the skill (one named difference: a keep case with a conflict, below).** No shared code: plan 4's helpers live in `apps/dashboard/pr-update.mjs` (not written yet), and a global skill cannot import from the dashboard. The skill text names the three examples of plan 4 and a test checks that they stay in the text.
- **The cases, in plan 4's order; the first match wins.** (1) Stop: a `VERSION_FILE` path that fails the path rule, or a version file that is not a `package.json`. (2) Stop: the version file does not parse as JSON on any side. (3) Keep: the branch has no version, or made no step (`head === mergeBase`), or the parent did not move (`base === mergeBase`; both may be missing). (4) Stop: the parent has no version while the merge base has one. (5) Stop: a value that is not `x.y.z` (also a merge base with no version while both sides have one), or the branch lowered the version. (6) Step: the parent's version plus the branch's step kind. Example of the order: `1.4.0/1.3.0/1.4.0` is a keep by (3), as in plan 4.
- **A stop case is a report, not a question.** The skill leaves the merge uncommitted (as for a conflict it cannot resolve), says what it found and the one edit that sets the version by hand. Reason: no rule can decide these; they are rare.
- **A keep case takes the side that moved, also with a conflict, and never invents a value.** Branch with no version or no step: the parent's value. Parent did not move: the branch's value. When that value exists, Step 3a writes it into the version file and into the lock fields that exist, also when they had a conflict. When it is missing (the parent removed the field, or both sides have none), Step 3a writes nothing: the merge result stays as git made it, and the skill never adds or deletes a field. A branch that adds the first version (merge base and parent have none) keeps it. This is one named difference from plan 4, which stops on a version conflict in a keep case (its Steps, the `t.keep` line): plan 4 is an unattended script that may only write a computed target; `/merge-parent` runs with a person in the chat, and the kept value is the one a clean merge gives.
- **The version file is known before any conflict is touched (new Step 2a, after the merge command).** `git show origin/<parent>:.claude/scripts/changelog-validate.mjs` and its `const VERSION_FILE = '<path>'` line. An empty value → no version file (normal conflict rules everywhere, no Step 3a). A `git show` error that says the path is not in the parent's tree ("does not exist" or "exists on disk, but not in"), or no such line → `package.json` at the root. Any other `git show` error → stop and report. The path rule and the "`package.json` only" rule apply here (stop cases (1)). Reason: Step 3 must know whether a conflicted file is the version file before it resolves it.
- **Step 3 runs in passes over all conflict files, not one file at a time.** Pass 1: every conflict file except the lockfiles; in the version file, the version line takes the parent's value for the moment, and every other change, also one in the same conflict hunk as the version line, follows the normal rules (both changes kept). When the file is one line (minified JSON) or the two sides cannot be separated, stop and report (a real conflict). Pass 2: the lockfiles, as Step 3 item 3 says today (take the parent's whole file, then the install), now that `package.json` has no markers. Pass 3: Step 3a, once. Pass 4: the marker check on every conflict file. Then Step 4. A clean merge goes from Step 2a to Step 3a and then to Step 4. Reason: `git diff --name-only` lists `package-lock.json` before `package.json`, so a per-file loop would run the install on a file with markers, and Step 3a must run once and have the last word on the version.
- **The changelog check.** When `.claude/scripts/changelog-validate.mjs` exists, the command is `node .claude/scripts/changelog-validate.mjs --base origin/<parent>` (the parent of this merge, not the base that bootstrap wrote into `changelog.d/AGENTS.md`), with `--skip-required` only when the PR has the `no-changelog` label (Step 1 reads `labels`; no PR → no labels → never added). Else the command that `changelog.d/AGENTS.md` names (its "must print PASS" line), else the root AGENTS.md **Commands** row whose name has "changelog", as written. No command → the report says "changelog check: not available". It runs in Step 5 after the merge commit and before every push, also the push of the "Already up to date" path (Step 2 item 3). Reason: during the uncommitted merge the script counts the parent's staged entries as the branch's (`git diff --cached`, `changelog-validate.mjs:165`), so the "adds no entry" check could pass falsely; and a run that stopped before a push must not push the next time without the check. A failure is judged by its `x` lines, not by the exit code, and needs no second run: (a) "The branch adds no file under changelog.d/" is the branch's own gap, not the merge's: report it and push. (b) A version line ("the version is still <v>", "is not one step", "has no version"): in a keep case it is expected (the branch has not raised its version yet; its own ship step does that): report it and push; in a step case Step 3a wrote the value, so the line means a wrong value: do not push. (c) Any other `x` line (for example an entry file of the parent that does not parse): do not push, report it with the output and the one fix (the merge commit stays local; a re-run stops at the same line until it is fixed). This rule replaces Step 4 item 3 for the changelog check only. The skill never invents a step and never amends the commit.
- **`allowed-tools` gets `Bash(node .claude/scripts/changelog-validate.mjs*)`.** Reason: the check runs in chats; without the rule it asks for a permission each time.
- **`evidence` lives in the browser-test profile, not in `bootstrap.json`.** Reason: the skill is global and also runs in projects without a bootstrap; the profile is per project and already holds the project's run settings.
- **Default `"ask"`.** Reason: posting on GitHub is outward-facing; a project opts in once.
- **A caller's answer wins over `"auto"`.** When the caller already answered the post question (the pipeline's skill-3-test table: "No, not here: `/skill-5-ship` does it", or "No. This project posts no ticket evidence"), or the owner said not to post in this chat, the skill does not post. `"auto"` only replaces the question when nobody answered it. Reason: in a pipeline run `/skill-5-ship` posts the evidence; a second post would be a double public comment.
- **`"auto"` keeps every other check of section 9.** The picture check (secrets, tokens, real customer data) stays, and a failed check is not posted. `"auto"` posts only on one ticket that came from the user's request, the PR's closing issues or the branch name. When `issues` holds a PR and one issue, the issue wins. A ticket found only in a commit message, no ticket, or more than one issue → the skill asks which ticket. A finding still open in a view it would post → it asks, as today ("later" is then possible). Reason: a wrong or early public comment cannot be taken back cleanly.
- **No double post.** The comment body ends with a hidden line `<!-- browser-usability-test evidence <key> -->`. `<key>`: write `body.md` without the marker, run `shasum -a 256 body.md 1-before.png 1-after.png …` (every picture, in the posted order), and join the first 12 hex characters of each line with `-`. Save the key in `key.txt` in the same folder, then add the marker line to `body.md`; a resumed session reads `key.txt` and does not hash the marked `body.md` again. The same text and pictures give the same key; a changed caption or any changed picture gives a new key. Before a post, the skill reads the ticket's comments (`gh api repos/<org>/<repo>/issues/<n>/comments --paginate --jq '.[] | select(.body | contains("<!-- browser-usability-test evidence <key> -->")) | .id'`, the full marker with ` -->`, so the match is exact). A match means it was posted: run item 7 (read back and check) on that comment and do not post again; when that check fails, give the user the comment link and the failed check, and do not post again. A lookup that fails (non-zero exit, an error text) → do not post; with `"auto"` ask the user, with `"ask"` report it. A resumed session reuses the saved pictures and `body.md` of the scratchpad folder, and retakes them only when the code changed. Accepted limits: retaken pictures are not byte for byte the same, so a retake after a resume can post the same view again; two chats that post the same evidence on one ticket at the same second can both post.
- **A CLI command sets the field:** `profile.mjs set-evidence <project> <auto|ask>`, written through `writeProject()` (schema check). The skill runs it when the owner says to post without asking ("post, never ask"), then says in one line that it is saved for the project and how to undo it (`profile.mjs set-evidence <project> ask`). Reason: the owner never edits `project.json` by hand, and the setting outlives the chat.

## Hard rules

- **No npm dependencies.** The browser-test skill keeps its own `package.json` (ajv, playwright-core); this plan adds no package.
- **Public repo: no private data.** Tests and examples use made-up names (`acme/shop-web`, `shop`, `blog`). `references/profile.md` ends with a line that names a real client project's profile path; this plan replaces it with a generic sentence.
- **Global rules affect every project.** Both skills are symlinked into `~/.claude/skills/`; the change is generic (no project name, label or version file is hardcoded).
- **Tests for logic changes.** `evidenceMode()` and `set-evidence` get tests in `test/browser-usability-profile.test.mjs`. The `/merge-parent` change is skill text only; a text test guards the version rule.
- **Docs: current state only.** `references/profile.md` gets the field; `SKILL.md` files describe the current behaviour, with no change history. ASD-STE100, no em dash in skill text.

## Contracts

None. The project has no shared contract source. The version file rule follows `changelog-validate.mjs` (`VERSION_FILE`) of the bootstrap template, read from the repo at run time.

## Reference implementation

- `skill-5-ship` Step 2, "A version field that both sides changed" (template): the same rule in the ship step.
- `.plans/20261129-085804-keep-auto-prs-updated.md`, Steps item 1 (`targetVersion()`, `versionFileOf()`, `versionFields()`): the cases and the lock fields.
- `profile.mjs` `missing()` and the `add-repo` CLI branch: a pure helper next to the profile code, and a CLI command that writes through `writeProject()`.

## Affected files

- `skills/merge-parent/SKILL.md`
- `skills/browser-usability-test/SKILL.md` (sections 7, 8 item 5 and 9)
- `skills/browser-usability-test/scripts/profile.mjs`
- `skills/browser-usability-test/references/profile.schema.json`
- `skills/browser-usability-test/references/profile.md` (also: its last line names a real client project path; replace it with a generic `<project>` sentence, public-repo rule)
- `skills/browser-usability-test/references/report.md` (the "Upload evidence to GitHub" block)
- `skills/browser-usability-test/README.md` (the introduction and the `scripts/profile.mjs` row)
- `test/browser-usability-profile.test.mjs`
- `test/merge-parent-skill.test.mjs` (new)
- `changelog.d/20261130-global-skills-version-and-evidence.yaml` (new)

## Wiring & registration

- `evidence` in `profile.schema.json` `properties`: `{ "enum": ["auto", "ask"], "description": "…" }`.
- `evidenceMode(project)`: exported from `profile.mjs`; `resolve` prints `evidence: evidenceMode(project)` after `...project`, so the default shows.
- `set-evidence`: a new branch in `cli()` of `profile.mjs` and one line in its usage header (the header lines that `cli()` prints on a bad command: widen its `slice(4, 13)` to cover the new line).
- `test/merge-parent-skill.test.mjs` runs with `npm test` (the root `test/` glob); check `package.json` `test` script picks it up.

## Breaking changes

- `/merge-parent` Step 2 uses `git merge --no-ff --no-commit`: a clean merge no longer commits at once; Step 5 commits it. A user who stops the skill between the two steps has a merge in progress (`git merge --abort` undoes it).
- `/merge-parent` runs the changelog check after the merge commit and before every push; a failure line that blocks (a wrong version in a step case, or any line other than a missing entry or a keep-case version line) keeps the commit local (no push).
- `/merge-parent` Step 3 runs in passes over all conflict files, not one file at a time.
- `/merge-parent` Step 1 reads `labels` too (`gh pr view --json number,baseRefName,headRefName,url,labels`).
- None for the browser test: a profile without `evidence` behaves as today.

## Steps

1. `skills/merge-parent/SKILL.md`:
   - Frontmatter `allowed-tools`: add `Bash(node .claude/scripts/changelog-validate.mjs*)`.
   - Step 1: add `labels` to the `gh pr view --json` fields.
   - Step 2 item 4: `git merge --no-ff --no-commit origin/<parent>`. Item 5: "Run Step 2a. No conflicts: go to Step 3a. Conflicts: Step 3."
   - New **Step 2a: the version file** (the decision "The version file is known before any conflict is touched").
   - Step 3: rewrite the per-file loop as the four passes of the decision "Step 3 runs in passes". Items 1 and 2 (read both sides, keep both intents) apply in pass 1; item 3 (lockfiles) is pass 2; Step 3a is pass 3; item 4 (the marker check) is pass 4. The "Stop and ask" paragraph stays for real conflicts (for example both sides changed the same key to different values).
   - New **Step 3a: the version** (pass 3 of Step 3, or after Step 2a for a clean merge; skipped when Step 2a found no version file). Read the version at the merge base (`git merge-base HEAD MERGE_HEAD`, then `git show <hash>:<file>`), at this branch before the merge (`git show HEAD:<file>`) and at the parent (`git show MERGE_HEAD:<file>`); a missing file or field is "none", a file that does not parse is a stop. Then the ordered cases of the decision "The cases, in plan 4's order" (first match wins), and the keep rule of the decision "A keep case … never invents a value". The three examples of plan 4. Write the version with Edit (only the quoted value changes; the rest of the file stays byte for byte); for the lock file `package-lock.json`, set only the version fields that exist (top-level `version` and `packages[""].version` for the root file, `packages["<dir>"].version` for `<dir>/package.json`); never add or delete a field. Never ask the owner in the keep and step cases. Exit: after a clean merge go to Step 4; after a conflict merge go to pass 4 (the marker check), then Step 4.
   - Step 4 item 1: drop "(or `HEAD...origin/<parent>` after a clean merge)": with `--no-commit`, `HEAD...MERGE_HEAD` works in both cases.
   - Step 5 item 1: `git add` also names the version file and the lock file when Step 3a changed them. A new item between the commit and the push: run the changelog check (the decision "The changelog check"), before every push of the skill; its `x`-line rule decides between push and stop. Item 3 (a refused push): after this change the branch has a local merge commit, so the `--ff-only` retry of Step 2 item 2 fails; the skill stops and tells the user that the remote branch moved, with the two commit lists (`git log --oneline origin/<branch>..HEAD` and `HEAD..origin/<branch>`), as Step 2 item 2 already does.
   - Step 5, right before each `git push`: `gh pr view --json state --jq .state` (when the branch has a PR). `MERGED` or `CLOSED` → do not push; say that the PR is merged or closed and that a push would make the deleted branch again. No PR, or `OPEN` → push. Reason: cause P10 of the follow-up report (a push after the merge made the deleted branch again); plan 20261130-140002 adds the same check to the follow-up rule.
   - Report: one line `version <before> -> <after> (<why>)`, or `version: kept <v>`, or `version: none on either side`, or the stop reason; and the changelog check result.
2. `skills/browser-usability-test/references/profile.schema.json`: the `evidence` property.
3. `skills/browser-usability-test/scripts/profile.mjs`: `export function evidenceMode(project)` → `"auto"` when `project.evidence === "auto"`, else `"ask"`; `resolve` adds `evidence: evidenceMode(project)`; the `set-evidence <project> <auto|ask>` CLI branch (unknown value → error with the two values; unknown project → `No project <name>.`, as `add-account`); the usage header line, and `slice(4, 14)` in `cli()`.
4. `skills/browser-usability-test/references/profile.md`: one table row for `evidence` (`"auto"` posts section 9 evidence without asking, unless the caller answered; `"ask"` (default) asks first; set with `profile.mjs set-evidence`; used by sections 7 and 9). `skills/browser-usability-test/README.md`: the `scripts/profile.mjs` row names `set-evidence`, and the introduction says that evidence posts after a yes, or without a question when the profile has `evidence: auto`.
5. `skills/browser-usability-test/SKILL.md`:
   - Section 9, first paragraph: read `evidence` from the `resolve` output. A caller's answer wins (the decision "A caller's answer wins"). `"ask"`: today's text. `"auto"`: no question, with the limits of the decision "`"auto"` keeps every other check" (ticket source, open findings, picture check). The hidden marker line and the read before a post (the decision "No double post"), for both modes. When the owner says to post without asking: run `profile.mjs set-evidence <project> auto` and say in one line that it is saved and how to undo it.
   - Item 5 (the comment format): the hidden marker line at the end of `body.md`, with the key rule.
   - Section 7 (line 132, "Then ask whether to upload evidence to GitHub"): "as section 9 says (it may post without asking)".
   - Section 8 item 5 ("Only section 9 sends pictures out, and only after the user's yes"): "or with `evidence: auto`".
6. `skills/browser-usability-test/references/report.md`, "Upload evidence to GitHub": with `evidence: auto` the block says what was posted (the comment link) in place of the question.
7. Tests (see Tests).
8. The changelog entry: run `/changelog-entry` (it writes `changelog.d/20261130-global-skills-version-and-evidence.yaml`), then `node .claude/scripts/changelog-validate.mjs --base origin/main` must print `PASS` (`changelog.d/AGENTS.md`).

## Tests

- `test/browser-usability-profile.test.mjs`:
  - `evidenceMode()` (no ajv needed): no field → `"ask"`; `"ask"` → `"ask"`; `"auto"` → `"auto"`.
  - Cases that read or write `project.json` (schema, `resolve`, `set-evidence`) run only when ajv resolves from the skill: the `createRequire` check of `test/browser-usability-qa-icon.test.mjs:32-33` (with `ajv` in place of its package), and `{ skip: !hasAjv && 'the skill\'s packages are not installed' }`. Reason: `check()` throws without ajv, and the skill's `node_modules` is not in a fresh worktree. The test's `project.json` has `repos` with one item (the schema needs `minItems: 1`), for example `{ "role": "frontend", "path": "/tmp/acme-shop-web" }`. Every child process gets `QA_HOME` = the temp store.
  - Schema: a profile with `"evidence": "auto"` passes `readProject()`; `"evidence": "yes"` fails with a message that names `evidence`.
  - `set-evidence` (CLI run with `node` on `profile.mjs`, a made-up project `shop` made with a `project.json` written by the test): `auto` writes `"evidence": "auto"`; `ask` after it writes `"ask"`; a bad value exits 1 and leaves the file as it was; an unknown project exits 1; a profile that already fails the schema exits 1 with the schema lines.
  - `resolve` (CLI, `QA_HOME` and `QA_PROJECT=shop`): prints `"evidence": "ask"` without the field and `"evidence": "auto"` with it.
- `test/merge-parent-skill.test.mjs` (text checks of `skills/merge-parent/SKILL.md`): Step 2 uses `--no-commit`; the text has the three examples `1.4.0`/`1.5.0`/`1.5.0` → `1.6.0`, `1.5.0`/`1.6.0`/`1.6.0` → `1.7.0`, `1.4.0`/`1.4.1`/`1.5.0` → `1.5.1`; it names `VERSION_FILE`, `packages[""]` and `--skip-required`; `allowed-tools` has the changelog rule; a "Step 2a" heading comes before "Step 3", and Step 3 names the lockfile pass after the other files; in Step 5 the changelog check comes before the first `git push`; in Step 5 `gh pr view --json state` comes before the first `git push`, and the text names `MERGED` and `CLOSED`; the Step 3a text has "Never ask the owner" and no line that ends with `?` (word-bounded regexes, so "task" or "asked" do not count).

## Harness constraints

- Run shell commands bare, one per call.
- The profile tests use a temp `QA_HOME`; they never read the real `~/.claude/browser-usability-test/`.
- No real git merge runs in the tests (the skill text is checked; the isolated dry run is in How to verify).

## Browser test

None: no page changes.

## How to verify

- `node --test test/browser-usability-profile.test.mjs test/merge-parent-skill.test.mjs`, then `npm test`.
- With the skill's packages installed (`skills/browser-usability-test/node_modules` present), the profile file runs with no skip. When they are missing, the run report lists the skipped cases as not measured.
- Isolated dry run of the edited `/merge-parent` (manual, in the scratchpad only). The session reads the edited `SKILL.md` of this tree by its path and follows it (`~/.claude/skills/merge-parent` still links to the main checkout until the merge). Setup: `git init --bare origin.git`; a clone `acme` with `package.json` and `package-lock.json` (both root fields) at `1.4.0` on `main`; branches `a` and `b` that each set `1.5.0`, a branch `c` (see its case), and a branch `d` with version `1.4.0-beta`. All pushed to `origin.git`, the only remote (no GitHub: Step 1 finds no PR, the argument `main` names the parent). Merge `a` into `main`, then commit on `main` the new key `"license"` right after `"description"` in `package.json`, and push. Cases and checks (each a bare command):
  - Clean case, `b`: `git log --merges --oneline main..b` shows 1 merge commit; `git show b:package.json` has `"version": "1.6.0"`; `git show b:package-lock.json` has `1.6.0` in the top-level `version` and in `packages[""].version`; `git rev-parse b` equals `git rev-parse origin/b` (pushed).
  - Conflict case, `c`: `c` sets the version to `1.4.1` (a patch step) and adds a new key `"homepage"` right after `"description"`; on `main`, the commit after the merge of `a` adds `"license"` at the same place. Expected: one merge commit, version `1.5.1` (plan 4's third example), both new keys kept, no conflict marker (`git grep -n "^<<<<<<<" c` finds nothing), `package-lock.json` root fields `1.5.1`.
  - Stop case, `d` (a conflict path: both sides changed the version line): no merge commit, `git rev-parse -q --verify MERGE_HEAD` prints a hash, the report names "not x.y.z", nothing pushed (`git ls-remote origin refs/heads/d` prints the hash that was pushed before the run). Then `git merge --abort`. The stop on a clean merge is not run here; the text test covers the case list.
  - The fixture has no `changelog-validate.mjs`, so the dry run does not cover the changelog check; that script has its own behaviour and the check order is in the text test.
  - Delete the scratchpad folder after.

## Out of scope

- The watcher's automatic PR update (hands-off plan 4).
- The push rule of `/merge-parent` (hands-off plan 5 keeps it).
- Ticket evidence in pipeline runs (`skill-5-ship`, `git.tickets.evidence` in `bootstrap.json`).
- A version file other than `package.json` in plan 4's script.
