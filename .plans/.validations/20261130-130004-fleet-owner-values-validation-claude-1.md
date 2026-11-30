**Validation round:** 1

## Plan validation: 20261130-130004-fleet-owner-values.md

**Verdict:** APPROVE WITH CHANGES

The design holds against the code. `checkParams()` really stops every mode (`render.mjs:1135-1136`). The dashboard really maps that to `error` (`server.mjs:1085,1092`), and `bootstrapUpgrade()` really refuses it (`server.mjs:1188`). `renderAll()` already turns the parts off at render time (`HAS_REVIEW_GATE` `render.mjs:786`, the orphan rules `render.mjs:894-903`). So `partsOff()` plus a lenient `checkParams()` gives the fallback that the plan describes. There is one blocking item: `/pr-feedback` would run `--set` with a value from any PR comment. The other findings are precision fixes.

### Blocking issues

- [Security / unsafe work] D12 and Step 9 let `/pr-feedback` run `render.mjs . --set '<key>=<value>'` for **any** comment that has the form `<key>: <value>`. Today the skill collects every comment except bot comments and its own replies (`templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:42,51`). It does not check the author.
  - `changelog.validateCmd` becomes a command that the rendered Changelog Gate runs in CI (`CHANGELOG_VALIDATE`, `HAS_CHANGELOG_CMD`, `render.mjs:741-742`).
  - `checkParams()` refuses only shell operators, quotes and `$` (`render.mjs:145-149`). So `npx some-package` passes.
  - Example: on a public repo, any GitHub user can post `changelog.validateCmd: npx evil-pkg`. The skill sets the value, commits and pushes it to the PR branch. The PR's CI then runs that command before anyone reviews the commit.
  - **Fix:** in D12 and Step 9, take a value comment only from the PR author or from a user whose `author_association` is `OWNER`, `MEMBER` or `COLLABORATOR`. Show the exact `key=value` to the owner in chat and get a yes before `--set`. A value comment from anyone else is listed and not applied. Add one sentence about this to the 📝 intro (D7) and to `unattended.md`.

### Non-blocking concerns

- [Discrepancy] The Context says that the ends-clean worktree diff "changes only `upgrade-run.mjs` and `test/bootstrap-upgrade-run.test.mjs`". `git -C <wt> status --short` also shows `skills/bootstrap-project/references/contracts.md`, `docs/plans-dashboard.md` and a new `changelog.d/20261130-bootstrap-upgrade-repo-checks.yaml`. These are uncommitted edits. `git diff --stat origin/main` lists many unrelated files only because `origin/main` moved on. This plan edits the same two docs ("Upgrade run status" `step` line, and the `## Upgrade the scaffolding` PR paragraph). **Suggestion:** correct the Context, and in Step 0 name both docs as files to re-read after the merge.
- [Breaking changes / D2 "same errors"] Today the two `reviewStatus needs …` errors fire whenever `board.reviewStatus !== undefined`, also for `""` (`render.mjs:215-219`). The `when(p)` in Step 1 needs a non-empty text, so an empty `reviewStatus` loses those two errors and keeps only "must be a column name". It is also possible that `reviewStatus === status` while `git.staging` is empty. Then `partsOff()` removes `reviewStatus`, and the lenient modes hide the "must differ from status" error. The owner later runs `--set git.staging=…` and gets refused for a different reason. **Suggestion:** make `when(p)` also need `str(reviewStatus) !== str(status)`, and list the empty-`reviewStatus` text change under Breaking changes (or keep the old condition for the error and use `when` only for `off`).
- [Edge / robustness] `partsOff()` and `when()` get the raw file object. `JSON.parse('null')` or an array can reach them before `checkParams()` refuses it (`render.mjs:1134-1135`; `verify.mjs:57` gives `null` only for a parse error). **Suggestion:** write each `when` with `p?.…` and make `partsOff()` return its input as it is when it is not a plain object. Then `checkParams()` still gives the clean "params is not a JSON object" error, not a TypeError.
- [D8 is vague] "do not merge the part that is off" does not tell the Claude session what to do. Example: an `AGENTS.md` whose current text has the `Changelog: none — <reason>` rule, while the stage file has the label form. **Suggestion:** say "for the part that is off, take the stage text and name the change in `impact.changes`". That also keeps the later `--set` exact: the repo file then equals "before", and `--set` writes "after" with no hand merge.
- [D6 precision] Two cases send a file to `mergeByHand` even though it needs no merge:
  - The repo file already equals "after".
  - A path that is `orphan` in "before" (content `''`, `plan()` `render.mjs:1054`) and a file in "after". This is the case for `.claude/skills/staging-review/SKILL.md` when it is still in the repo.
  - **Suggestion:** a repo file that equals "after" counts as written (nothing to do). For orphan→file, compare the repo file with "after" only.
- [Idempotency] After a successful `--set`, the key is no longer in `ownerValues()`, so a second `--set` for that key exits 1. Example: `/pr-feedback` stops after the `--set` but before it posts the `pr-feedback:done` reply (for example, the push fails). On a re-run, the same comment is collected again and `--set` fails. **Suggestion:** in D12, a key that the answers already hold, or whose box is ticked, is skipped and answered in Step 6, not run again.
- [Steps precision] Step 4 uses `mkdtempSync()`, which `render.mjs` does not import (`render.mjs:50`). Name the import change in Step 4 and in Affected files.
- [Steps precision] D7 writes `<n> value(s) for you to give below.`, while the test expects `1 value for you to give below.` Spell out the singular and plural rule in Step 7. Also say whether the sentence goes into the TLDR line itself or into its own paragraph after the ends-clean `**A check … fails**` line.
- [Docs target] Step 11 says "in 'Template syntax' or the render modes text". `contracts.md` has no render-modes section: its headings are at lines 5, 25, 41, 56, 69, 83, 87, 141, 159 and 168. The `render.mjs` modes are documented only in its header comment. **Suggestion:** name one concrete place, for example the `renderHash` row at `contracts.md:139` plus a new paragraph under the "bootstrap.json" table. The `task.json` shape line (`contracts.md:163`) also lacks the `repo` and `status` fields that exist today (`upgrade-run.mjs:482`). Add `pending` there and fix that drift in the same line.
- [Parent plan wording] Decision 3A in the parent says "asks in the PR (decision sheet)" (`.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:24`). D7 uses its own section on purpose, and gives a reason. **Suggestion:** say explicitly in D7 that this deviates from the parent's "(decision sheet)" wording.
- [Docs: current state] `docs/roadmap.md:33` still says "phases 4–5 are not written yet". The plan does not update it. Add a one-phrase update (phase 4 planned, with this file) to Affected files.
- [Verify can pass on a missing file] `node .claude/scripts/changelog-validate.mjs changelog.d/<file>.yaml` ignores the path argument: `main()` reads only `--base` and `--skip-required` (`.claude/scripts/changelog-validate.mjs:149-151`). It checks every entry, so it passes when the new entry is missing. Use `node .claude/scripts/changelog-validate.mjs --base origin/main` (the command that `changelog.d/AGENTS.md` names), which fails when the branch adds no entry.
- [Test strength] The test "a missing value does not stop the run" asserts that the committed `AGENTS.md` has ``carries the `no-changelog` label``. `setup()` renders the example answers (`noEntry: "label"`, `bootstrap.example.json:153`), so `AGENTS.md` had the label form before the run. The assertion cannot fail. **Suggestion:** give the test repo an `AGENTS.md` with the body-form line before the run, or assert on the stage/decision instead.

### Edge cases the plan should address

- The owner answers "we have no staging branch". `--set` cannot remove `git.tickets.board.reviewStatus`. Say what the owner does instead: edit `bootstrap.json`, then `--rehash` (or `--set` refuses and names that path).
- The upgrade PR is merged with the 📝 box still open. `saved === hash`, so the dashboard shows `ok`, and D11 means no new PR asks again. Only the `owner-values` verify tip remains. State this outcome in the docs paragraph, so the owner knows that merging without an answer leaves the part off.
- Only one of `git.staging` and `project.remote` is given. The gate stays off, and the next `--set` needs the second value. The body and the `--set` JSON `pending` must show the key that is still missing.
- The same key appears twice in `--set`, or two comments give different values for one key. Decide: the last one wins, or refuse.
- A typo in a value that is already set: `--set` refuses (the key is not pending any more). Say how to change it (a hand edit plus `--rehash`).
- A value comment from someone who is not the owner (see the blocking item).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the worktree diff claim is incomplete; `contracts.md` has no "render modes" text)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `register.mjs`, `verify.mjs`, `upgrade-run.mjs`, `server.mjs` `bootstrapStatus()`, `apps/dashboard/test/dashboard.test.mjs:261-277` still gives `error` for `{"version":1}`). Exception: the empty-`reviewStatus` text change is not listed.
- [x] Wiring & registration matches the code (`verify.mjs:19` import line exists; `upgrade-run.mjs:40` imports `moduleOn`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's "decision sheet" wording should be named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change; phase 3 import case covered)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`docs/roadmap.md:33` is left stale)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the changelog line cannot fail on a missing entry)

```
Update the plan at .plans/20261130-130004-fleet-owner-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D12 and Step 9, take a value comment only from the PR author or a user with author_association OWNER, MEMBER or COLLABORATOR, and show the exact key=value to the owner in chat for a yes before running render.mjs --set. A value comment from anyone else is listed and not applied. Add one sentence about this to the D7 intro text and to unattended.md (Step 8). Reason: changelog.validateCmd becomes a CI command (render.mjs:741-742), checkParams only refuses shell operators (render.mjs:145-149), and pr-feedback collects every non-bot comment (pr-feedback SKILL.md:42,51).

SHOULD FIX:
1. Correct the Context: the ends-clean worktree also edits references/contracts.md, docs/plans-dashboard.md and adds a changelog entry (git -C <wt> status --short); name both docs in Step 0 as files to re-read after the merge.
2. Make the reviewStatus when(p) also need str(reviewStatus) !== str(status), and list under Breaking changes that an empty reviewStatus no longer gives the two "needs …" errors (render.mjs:215-219).
3. Write each when(p) with optional chaining and make partsOff() return a non-object input unchanged, so checkParams() still gives its clean error for null or an array (render.mjs:1134-1135, verify.mjs:57).
4. Spell out D8: for the part that is off, take the stage text and name the change in impact.changes.
5. In D6, count a repo file that already equals "after" as written (no-op), and for an orphan-to-file path compare the repo file with "after" only (render.mjs:1054).
6. In D12, skip a key that the answers already hold or whose box is ticked (answer it in Step 6), so a re-run of /pr-feedback does not fail on --set.
7. In Step 4, name the new mkdtempSync import of render.mjs (render.mjs:50).
8. In Step 7, give the exact singular and plural TLDR sentence and where it goes relative to the ends-clean check line.
9. In Step 11, name one concrete place in contracts.md for --set and the pending fields (for example the renderHash row at contracts.md:139); in the task.json line (contracts.md:163) add pending, and the existing repo and status fields.
10. In D7, say that the own section deviates on purpose from the parent's "(decision sheet)" wording (parent :24).
11. Add docs/roadmap.md:33 ("phases 4–5 are not written yet") to Affected files and update it.
12. In How to verify and Step 13, use node .claude/scripts/changelog-validate.mjs --base origin/main (the script ignores a file path, changelog-validate.mjs:149-151).
13. Make the upgrade-run test's AGENTS.md assertion able to fail: start from an AGENTS.md with the body-form line, because setup() renders noEntry "label" (bootstrap.example.json:153).

ADD THESE EDGE CASES:
- The owner has no staging branch: say how to drop reviewStatus (hand edit plus --rehash), since --set cannot remove it.
- The PR is merged with the value box open: the dashboard shows ok and no new PR asks again; only the owner-values tip remains. Say so in the docs paragraph.
- Only one of git.staging / project.remote is given: the --set JSON pending and the body show the key that is still missing.
- The same key twice in --set, or two comments with different values: last one wins, or refuse.
- A typo in a value that is already set: how to change it (hand edit plus --rehash).
- A value comment from a non-owner (see BLOCKING 1).

Do not change anything the validation did not flag.
```
