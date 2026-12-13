**Validation round:** 4

## Plan validation: 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

TLDR: All round-3 fixes landed (the plan is byte-equal to `-pre-round-4.md`; the diff against `-pre-round-3.md` carries H1 to H16). The script part is sound. Two new blocking gaps are in the chat steps that round 3 added after the apply: (1) the put-back and the undo after the apply re-apply files with no yes, and one of those files is `.claude/settings.json` (the test commands become allow rules); (2) an undo of `stack.commands.test` while `pipeline.shards.full` > 1 leaves an answers file that `checkParams()` and `check-slot.mjs` refuse, so every later "Test (full)" stops with exit 2. Both are small text fixes in step 13b/13c, but they give broken work as written.

Commands that touched a service or the database: none (file reads, grep, find, ls, git diff --no-index only).

### Round-3 fixes: landed?

- H1 (load after a run): step 7 `lineFree(..., { ticketsOnly })`, 13c checks the load only before a timed run, `--tickets-only` after. Landed. Parent "machine is free" item updated.
- H2 (proof after the apply): 13b runs the proof after Step 2.3. Landed. It creates the new blocking issue 1 below (re-apply after the reply).
- H3, H4, H5, H7, H8, H9, H10, H11, H12, H13, H14, H15: landed as the round-3 log says (steps 3, 7, 10, 11, 13a-c; CLI setup commits with `-c user.name=Ana`; `testScoped` set; shell-character reason uses the `render.mjs:188` class; `liveOldSlots` in step 7 and the wiring row; `waitFree`; `gaps` in contracts.md; "one mode per call").
- H6 (Markdown): step 5 now leaves out `*.md` only when no tracked test file holds `.md`. Landed, but the scan is too narrow (should fix 3).
- H16 nits: `ls-files -z`, kept `pnpm exec`, `npx`/`cross-env`, error fields, put-back keys, `TEST_FILE_RE` used. Landed.

### Blocking issues

- [Hard rule of the skill / unsafe write] The second render after the proof applies files with no owner yes, and it can be a file the owner chose to keep, or `.claude/settings.json`. — Plan step 13b (line 139): "Then run `render.mjs <repo> --upgrade` again: a file that changed only by the proved values is applied with its diff in the final message"; 13a (line 138) for a put-back. `SKILL.md:20`: "**Never** replace an existing file without showing its diff and getting a yes for that file." `render.mjs:695-696,724`: every `stack.commands.*` value becomes an allow rule (`Bash(<command up to the first <mark>>*)`) in the rendered `.claude/settings.json`, so a put-back of `stack.commands.test` changes `settings.json`; `SKILL.md:50` says the session may be refused that write ("Self-Modification"). Also, a file the owner answered "keep" in the reply shows `changed` in every later render, and the plan gives the chat no way to tell it from a file "changed only by the proved values" (`--take` makes no before/after render, unlike `setValues()` at `render.mjs:1532-1557`). — Result: the chat can overwrite a kept file, or stop on a refused `settings.json` write. — Fix: in 13b (and 13a), after a put-back, list the files whose render changed between the applied answers and the put-back answers (render `--upgrade` and compare only the paths that were applied in Step 2.3; never a path the owner kept), show their diff and ask once ("reply yes to put the files back"); for `.claude/settings.json` print the `--apply .claude/settings.json` command for the owner to run with `!` (as `SKILL.md:50`). Or add one generic exception line to `SKILL.md` Rules for "a file the owner already approved, changed only by a put-back", and name `settings.json` as owner-run. With no put-back, say plainly that no file is applied (the shard value renders into no file: `render.mjs:204-213` is its only use).

- [Broken state] An undo of `stack.commands.test` does not undo `pipeline.shards.full`, so the answers become invalid. — Plan step 13b (line 139): "An undo in the reply: write the `before` value back into `bootstrap.json` by hand ... then render again"; 13c (line 144) keeps a shard value of 4 after a faster parts run. `render.mjs:211`: `pipeline.shards.${suite} is ${n}, but stack.commands.${key} has no <shard> mark` (the render then dies at `render.mjs:1626`); template `check-slot.mjs:823` returns the same error, exit 2, for every "Test (full)" run of every pipeline run. Also, an undo of the command in the reply (before the proof) makes the later `--take pipeline.shards.full` exit 1 ("needs stack.commands.test in the same --take", step 9), which 13c step 2 does not expect. — Fix: in 13b write "An undo of `stack.commands.test` also deletes `pipeline.shards.full` when the take set it (and sets nothing when it was set before the upgrade)"; in 13c step 2 write "skip the parts step when `stack.commands.test` was undone or put back; the shards gap stays for the next upgrade". Add one CLI case: answers with `pipeline.shards.full: 4` and a test command with no `<shard>` → `--gaps` exits 1 with the checkParams message (proves the undo rule matters), or a unit case for the undo text in SKILL.md if the lead prefers a text check.

### Should fix

1. [Wiring / would not run] `render.mjs` needs `waitFree`, but step 8 imports only `findGaps`, `SUGGEST_FIELDS` and `lineState`, and the Wiring row (line 87) does not list `waitFree`. Step 10 says `--line-free` "prints the result of `waitFree()`". — Add `waitFree` to the step 8 import and to the Wiring row (the test file imports it too); `lineState` is then used only inside `suggest.mjs`. Also say that `main()` becomes async (or `sleep` is sync with `Atomics.wait`), since the real wait is up to 900 s.

2. [Test feasibility] The `waitFree()` test uses "a `lineState` stand-in" (Tests, line 167), but the signature `waitFree(env, { waitS, ticketsOnly, pollS = 30, now, sleep })` (step 7, line 128) has no way to pass one: an ES module cannot replace its own internal call. — Add a `read = lineState` option to `waitFree` and use it in the test. Also define "poll": with busy, busy, free and `pollS` 30 there are 3 reads and 2 sleeps (`waitedS` 60); say "after 2 sleeps" or "after 3 reads", and the same for the `waitS: 30` case.

3. [Edge case / wrong data] The Markdown check scans only tracked test files (step 5, line 113). Production code that reads Markdown (prompt templates `prompts/*.md`, mail templates, docs pages) with tests that never write `.md` gets a pattern that skips the Final unit run after a change to those files: a needed run skipped, the case step 5 itself calls the costly one. — Scan every tracked code file (`TEST_EXT_RE`) outside the scaffolding folders `.claude/` and `.codex/` (they hold `.md` text and no unit suite tests them), plus the test files; any hit → no suggestion. Add a unit case: `src/mail.ts` holds `welcome.md`, test files do not → no `unitPaths` suggestion.

4. [Measurement] 13c (line 141-144) says "read its test count and wall time from the output", but `check-slot.mjs` prints no total wall time (only `started after Ns`, template line 1038), and with shards each part prints only its own runner time; the fourth part waits in the line (Goal step 8). The time compare is the core of decision 3C. — Name how the wall time is measured, the same way for both runs: for example `date +%s` right before the start and at the end notification, or the line-check timestamps of `--line-free` (`waitedS` is not a timestamp). State that the one-piece time and the parts time include the line wait the same way.

5. [Skill text consistency] Step 12 changes only the row "Stack and the real commands". `checklist.md:84` (row "The paths the unit suite covers") still tells the chat to list the runner folders, config and lockfiles by hand, which disagrees with the one exclude-Markdown pattern of `--gaps`; `checklist.md:106-108` ("The summary ... Before the render, show what you found") disagrees with 13a (the summary moves after the save and the `--take`). — In step 12, add to row 84 "`render.mjs <repo> --gaps` gives the suggestion; save it with `--take`", and update the summary section to say it lists the saved values (old and new).

6. [Test quality] The CLI case "`--take pipeline.shards.e2e` (no suggestion)" (line 180) runs on the CLI repo, whose `testE2e` is empty (`bootstrap.example.json:25`), so the `shards.e2e` gap does not exist and the call fails with "not a gap", not with the "no suggestion" refusal of step 9. — Set `testE2e` (for example `pnpm exec playwright test`) for that case, and assert the stderr text of each refusal ("not a gap", "no suggestion", "needs").

7. [Test setup] The fresh-setup CLI case (line 185) does not say that the new repo's files are added to git. `git ls-files` is then empty, the `unitPaths` gap has no suggestion (step 5, line 116), and `--take stack.commands.test,pipeline.unitPaths` exits 1. — Say "then `git add -A` (no commit)"; the before/after `git status --porcelain --untracked-files=all` compare still works.

8. [Signature] Step 3 checks "the file that `--config <file>` or `-c <file>` names", but `runnerCall(cmd, facts)` gets no repo path and `repoFacts(repo)` (step 2) reads only the root config files that a runner names, before any command is known. — Let `repoFacts(repo, commands)` also read the files that `--config`/`-c`/`--config=` name in the resolved bodies, or pass `repo` to `runnerCall`. Cover `--config=jest.ci.js` too.

### Nits

- [Parent consistency] Parent decision 3C (parent line 24) still says the load is "read right before and right after each timed run"; the parent's lead-chat item (line 29) and the plan read the load only before. Not a challenge to 3C: add "(the load only before; after: tickets only, see 'machine is free')" to the 3C line, so the two parent lines agree.
- [Breaking changes] `checkParams()` gets a new rule; its other consumers `skills/bootstrap-project/scripts/register.mjs:19` and `verify.mjs:21` are not named. Harmless (an optional field), but list them.
- [Test harness] `node()` of `test/bootstrap-project-helpers.mjs:14` takes no `env`; the `--line-free --tickets-only` case with `CHECK_SLOT_DIR` needs its own `spawnSync` with `env`. Say so.
- [Proof cost] 13c step 1 runs the full suite also when only `pipeline.unitPaths` was taken (no command or shard change). Skip the one-piece run when no command and no shard value changed.
- [Option check] Refuse `--wait` and `--tickets-only` without `--line-free`, and a `--wait` outside 0–900, with a test.
- [Shards gap with a wrapper] Step 6 says the shards gap needs "the runner has a shard flag"; with a wrapper script (no runner) say that no shards gap is listed and the `test` gap carries the reason.

### Edge cases the plan should address

- A put-back after the apply that changes `.claude/settings.json` (the allow rule of the test command) — the session can be refused the write (blocking 1).
- An undo of the test command after the shard value was kept, and an undo before the parts step (blocking 2).
- Production code that reads `.md` files while no test file names `.md` (should fix 3).
- A suite that is already red with the old command: the one-piece proof fails and the new command is put back although the flags are fine. Report "the suite fails; the value is not proven" and say that the old command was not tried.
- An end-to-end proof that fails because a service of `pipeline.services` is not running: check the services first, or report "not proven: service down" with the value put back.
- An old runner version that does not know a flag (Jest before 28 has no `--shard`; Vitest before 1 has no `--maxWorkers`; Node before 20.10 has no `--test-concurrency`): the proof catches it by the put-back; name it in the report reason.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated — all exist (`render.mjs` 1721 lines, `checkParams` 133, `ownerValues` 422, `partsOff` 431, `setValues` 1506, `main` 1591, `lenient` 1623, `firstPlanTs` 1661; template `check-slot.mjs` `DEFAULT_STALE_MS` 109, `poolDirOf` 121, `needOf` 234, `liveOldSlots` 547, `lineTickets` 564; `core/test-line.mjs` 7-20, 79; `suite-mark.mjs` `TEST_FILE_RE` 69, `TEST_EXT_RE` 71, exit 2 at 604; `checklist.md` items 6 and 9 at 152 and 157; `contracts.md` 232, 270, 272, 273, 286; roadmap "Test line" 42); but `waitFree` is missing from the step 8 import
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `checkParams` consumers `register.mjs`, `verify.mjs` not named (nit); `--json` consumers right (`upgrade-run.mjs:832-835`)
- [ ] Wiring & registration matches the code — `waitFree` missing
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — no HTTP API; CLI success and refusal cases present (two need fixes: should fix 6, 7)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — `Bash(node .claude/scripts/check-slot.mjs *)` (settings.json:38), `Bash(grep *)` (25), `Bash(node .claude/scripts/changelog-validate.mjs*)` (49); no deny rule matches; no test runner outside the test line

```
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 13b (and the put-back line of 13a), stop applying files after the proof with no owner yes. After a put-back, render --upgrade, take only the paths that Step 2.3 applied (never a file the owner kept), show their diff and ask once; for .claude/settings.json print the --apply .claude/settings.json command for the owner to run with "!". A put-back of a test command changes settings.json, because every stack.commands value becomes an allow rule. With no put-back, say that no file is applied (the shard value renders into no file). Or add one generic exception line to SKILL.md Rules and name settings.json as owner-run. (evidence: SKILL.md:20, SKILL.md:50, render.mjs:695-696 and 724, plan line 139)
2. In step 13b, make an undo of stack.commands.test also delete pipeline.shards.full when the take set it; in 13c step 2, skip the parts step when stack.commands.test was undone or put back. Else the answers fail checkParams ("pipeline.shards.full is 4, but stack.commands.test has no <shard> mark") and check-slot.mjs exits 2 on every Test (full). Add one CLI case for that invalid state. (evidence: render.mjs:211, templates/core/dot-claude/scripts/check-slot.mjs:823, plan lines 139 and 144)

SHOULD FIX:
1. Add waitFree to the render.mjs import of step 8 and to the Wiring row; say main() becomes async or sleep is sync. (evidence: plan lines 87, 129, 134)
2. Give waitFree a read = lineState option so the test can pass a stand-in; define "poll" (sleeps or reads) in the two waitFree cases. (evidence: plan lines 128, 167)
3. In step 5, scan every tracked code file (TEST_EXT_RE) outside .claude/ and .codex/ for ".md", not only test files; add a unit case where src/mail.ts holds welcome.md and no test does → no unitPaths suggestion. (evidence: plan line 113)
4. In 13c, name how the wall time of each timed run is measured (the same way for one piece and parts, including the line wait); check-slot.mjs prints no total time. (evidence: templates/core/dot-claude/scripts/check-slot.mjs:1038, plan lines 141-144)
5. In step 12, update checklist.md row "The paths the unit suite covers" to point to --gaps/--take, and the section "The summary" to list the saved values after the save. (evidence: references/checklist.md:84, 106-108)
6. Set testE2e in the "--take pipeline.shards.e2e (no suggestion)" CLI case, and assert the stderr text of each refusal. (evidence: references/bootstrap.example.json:25, plan line 180)
7. In the fresh-setup CLI case, git add -A the new repo files (no commit) so git ls-files sees them. (evidence: plan lines 116, 185)
8. Let repoFacts read the file that --config / -c / --config= names (pass the commands, or pass repo to runnerCall). (evidence: plan lines 102, 110)

ADD THESE EDGE CASES:
- A put-back after the apply that changes .claude/settings.json.
- An undo of the test command after the shard value was kept, and before the parts step.
- Production code that reads .md files while no test file names .md.
- A suite that is already red with the old command (the new command is put back with no fault of its own): say so in the report.
- An end-to-end proof that fails because a pipeline.services service is down.
- An old runner version that does not know a flag (Jest < 28 --shard, Vitest < 1 --maxWorkers, Node < 20.10 --test-concurrency): name it in the put-back reason.

NITS (optional):
- Make the parent's 3C line say the load is read only before a timed run, as its "machine is free" item says.
- Name register.mjs and verify.mjs as checkParams consumers in Breaking changes.
- The --line-free CLI case needs its own spawnSync with env (node() of the helpers takes no env).
- Skip the one-piece run when no command and no shard value changed.
- Refuse --wait / --tickets-only without --line-free, and --wait outside 0-900.
- With a wrapper script, say that no shards gap is listed.

Do not change anything the validation did not flag.
```

.plans/.validations/20261213-002653-bootstrap-suggest-values-validation-claude-4.md
