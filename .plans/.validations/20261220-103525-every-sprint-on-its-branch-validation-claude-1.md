**Validation round:** 1

## Plan validation: 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** NEEDS REWORK

The design is right. The parse rule implements 1A correctly, the reuse of `sprintBranch()` / `oneRepo()` is sound, and `#boarddlg` is in `keysOwned()`. The problem is the test plan. The new parse rule, the `sprintText()` change and the Confirm route's pipeline-repo and owner checks break several existing tests (unit and e2e), and the plan does not list them or say how to fix them. Some of these files are not in Affected files. Others are listed, but the plan's fix covers only part of what breaks. A run that follows the plan as written ends with a red suite, or edits files outside its own scope.

### Blocking issues

- [Tests / e2e harness] Every e2e Confirm in a `world()` group now gets 409 `the group has no pipeline repo`, and the plan has no fix for `conductor-sprints-a`. Evidence: `apps/dashboard/features/conductor/conductor-helpers.mjs:430-444`. `world()` makes the two repos as plain folders. They have no `.claude/scripts/auto-pipeline.sh`, so `hasPipeline` is false (`routes/registry.mjs:52` `hasPipeline: existsSync(launcherScript)`). With no `github` flag they have no git repo and no origin. Step 6 returns the non-200 code of `makeSprintBranches()`, and its first check is `projects.length` (`sprint-branch.mjs:68-69`). Failing tests:
  - `conductor-sprints-a.test.mjs:27` expects `{ ok: true, status: 'active' }`. So do lines 101 and 116.
  - `conductor-sprints-b.test.mjs:143`, the second dashboard. Its new expected NOT_OWNER answer also never comes: the pipeline check runs before the owner check (`sprint-branch.mjs:69-72`).

  For `conductor-sprints-a` the plan lists only "the propose calls with --kind". The `conductor-sprints-b` item says "a local bare origin". That is not enough: the repos also need `git init`, a pipeline launcher (`auto-pipeline.sh` with `BASE_BRANCH`) and a pushed base branch. Fix: name the world builder for both files. Use a pipeline repo with a bare origin, as `goRepo` does in `features/watcher/watcher-helpers.mjs:537-553`, or extend `world()` with a `pipeline` option. Say that every Confirm in `conductor-sprints-a` (lines 27, 101, 116) runs against that world. Then state what the test checks after Confirm: the branch exists on each origin, and the daily merge and the sync of the now-branch sprint do not add events or notifications that break the counts at lines 40-51.

- [Tests not in Affected files] `features/sprints/watcher-sprints.test.mjs:55-56` breaks. It writes a proposed sprint `s9` with no Kind line and expects `dash launch` to answer `the plan's sprint s9 is proposed`. The plan is `Base: main` + `Sprint: s9` (`watcher-sprints.test.mjs:49`, `watcher-helpers.mjs:758-759`). Under the new rule the proposed sprint is `long`, and `sprintHold()` checks `sprintBaseHold()` first (`features/conductor/routes.mjs:580-581`). The answer becomes `the plan is in the long sprint s9: its Base line must be sprint/s9`. Fix: add the file to Affected files and update the case. Either expect the base reason, or write `Kind: base` and keep the old case.

- [Tests not in Affected files] `features/watcher/watcher-dash-launch.test.mjs:189` and `:229` break. They write the proposed sprint `mlprop` with no Kind line, and the met plan `propd` has `Base: main` + `Sprint: mlprop` (`:169`, `:183`). The test expects 200 `queued`. Under the new rule `sprintBaseHold()` (`conductor/routes.mjs:705-706`) answers 409. Fix: add the file to Affected files and update the case.

- [Tests not in Affected files] `features/sprints/routes-sprint-engines.test.mjs:80` and `:101` break. `writeSprint()` (`:63-67`) uses `sprintText()` with no kind, so the file now has `- **Kind**: branch` after the Everything else line. `setSprintEngines()` adds the new line after the last header line (`sprints.mjs:226`, `:239`), which is now the Kind line. `addLines()` (`:69`) puts it before Kind, so `assert.equal(t, addLines(...)(before))` fails. Fix: add the file to Affected files and update `addLines` or the expectations.

- [Tests in a listed file, not planned] `routes-sprints.test.mjs` has more breakage than the Tests section covers. Fix: list each of these and say how a test writes a legacy base sprint (for example, take the Kind line out of the `sprintText()` output):
  - `writeLong(ctx, …, 'short')` at `:279`, `:470`, `:1174` and `:1224` now fails `assert.equal(typeof text, 'string')` (`:255`), because `sprintText()` refuses `short`. This hits `branch: the refusals`, the merge-back refusals, `longSprints` (`writeFive`) and the test at `:1224`.
  - `:291` and `:476` expect the old error `the Kind line is not short or long`.
  - `propose: kind long …` (`:207-221`) expects `bad kind` for `x` and expects `short` to work.
  - `setStatus with no watcher lock …` (`:853-865`) calls `s.setStatus` synchronously and confirms with `fakeCtx()`, whose projects have no `hasPipeline` and whose git keys throw. The plan's list at Tests line 128 leaves it out.
  - The helper `writeSprint()` at `:97-102` now writes branch sprints. Any test that needs a legacy base sprint must remove the line.

- [Contract gap] Step 2 does not say what `sprintText()` gives for a kind that is not `null`, `''`, `long`, `branch`, `short` or `base`, for example `x` or `Long`. Today that is `bad kind` (`sprints.mjs:392-393`). The Contracts section names only `short` and `base`, and the Tests section only says the old `Long` test is replaced. The implementer has to guess the answer of `POST /api/sprint` and the test at `routes-sprints.test.mjs:212`. Fix: say that every other value gives 400 `bad kind`, or the same text as `short` and `base`, and add the case to the tests.

### Non-blocking concerns

- [Breaking changes, wrong claim] Breaking changes says a conductor chat with the old intro "gets the 400 text, which names the fix". But step 9 takes `--kind` out of `SPRINT_FLAGS`, so `dash propose-sprint … --kind short` exits 2 with the usage text before any POST (`bin/dash.mjs:430`). The intro hash refresh fixes the conductor anyway. Correct the sentence.
- [Event shape] The confirm event takes its kind from `s.sprint.kind`, read before the write (`routes.mjs:436`). A proposed file with a hand-written `- **Kind**: base` (legal under the new parse) gets branches and `Kind: branch` at Confirm, but its event would have no `kind: 'long'`. Say that the confirm event always carries `kind: 'long'` and `branch`. Also say what the `sprint-confirmed` event line shows for an old queued event with `kind: 'long'` and no `branch` (`conductor.mjs:198-199`).
- [Test detail] Tests line 126 says "a second Confirm with a good git gives exists for acme-api". The `goodGit()` fake always answers code 2 on `ls-remote` (`routes-sprints.test.mjs:263`), so it gives `made` twice. Say that the test uses a fake that remembers the pushed branch.
- [File size] `features/sprints/routes.mjs` has 797 lines and `features/conductor/conductor.mjs` has 797 (`wc -l`). `features/sprints/sprints.js` has 802 already. `apps/dashboard/AGENTS.md` asks a change that takes a file over about 800 lines to split it first, or to name the split as an open item. The confirm path adds lines to `routes.mjs`. Name the open item, or keep the new route code in `sprint-branch.mjs`.
- [Parent plan] The plan has no `- **Parent**:` header line. The conductor parent plan still records "Sprint branches: chosen per sprint, default on the base branch" (`.plans/20261129-172836-conductor-parent.md:29`). The owner reversed that on 2026-12-20. Add the Parent line, and a step that updates the parent's decision line and lists this plan under 3d.
- [Docs scope] Step 14 names "Sprints", "The sprint file" and the dash rows. The long and short text also sits in these places, and they need the same update:
  - `docs/plans-dashboard.md:1302`, the Confirm example.
  - `:1363`, "Only the Status line changes".
  - `:1448`, "You change the kind with ✎ Edit" and "long · sprint/<name>".
  - `:1450`, "the conductor runs it after Confirm".
  - `:1452`, "a sprint file with `- **Kind**: long`" and "When you change a sprint from long to short".
  - `:1247` and `:1264`, "long (sprint/<name>)".
  - `:1239`, the conductor's sprint rules.
- [Siblings that show "long" to the owner] The plan keeps `sprintBaseProblem()` reasons on purpose. It does not mention two other places the owner reads: the merge-back PR body `Merge-back of the long sprint <name>` (`features/sprints/merge-back.mjs:352`) and the refusal texts `… is short: only a long sprint …` (`sprint-branch.mjs:67`, `routes.mjs:747`, `merge-back.mjs:74`). Add them to the "Not in this plan" line.
- [Old-data count] Context says "4 active or paused files", and later "the five live sprints". No command is shown for either number. Make the number agree with the measurement, or drop it.
- [Browser test data] The test dashboard group needs pipeline repos (`.claude/scripts/auto-pipeline.sh`), not only a bare origin, or Confirm answers 409 `the group has no pipeline repo`.
- [Page tests] The listed page test files also assert the old Confirm markup and texts: `data-sprint-act="active"` at `dashboard-page-sprints-a.test.mjs:184-188` and `:202`, `longSentence` at `:408-420`, and the `bindSprintBox` harness at `:514`, whose button list includes `btn('active', …)` for Confirm. `dashboard-page-sprints-b.test.mjs:47` checks `· long ·`. List them in Tests so the run updates them on purpose.

### Edge cases the plan should address

- A proposed sprint whose plans the conductor already wrote with `Base: main`. After the restart the sprint reads as a branch sprint. Those plans then get the `sprintBaseHold` reason in `dash push`, the go list and the plan row until their Base line changes. Name this in Breaking changes and in the owner note.
- A group with no pipeline repo can no longer confirm any sprint (409 `the group has no pipeline repo`). Say that this is intended.
- A reused sprint name. The dashboard never deletes `sprint/<name>` (`merge-back.mjs:360`), and the push is create-only. So a new sprint with the name of an earlier sprint gets `exists` and runs on the old branch, which can be behind its base until the next daily merge. `conductor-sprints-a.test.mjs:113-116` already confirms a second `demo`. Say what happens, or refuse it.
- Discard or a replace during the git work. The file changes, the write gets 409 `sprint changed, try again`, and `sprint/<name>` stays on origin with no live sprint. Name the cleanup, or accept it.
- Esc during the post. `#boarddlg` closes natively on Esc while `Making branches…` runs. A later `{ error }` then goes into a closed dialog and the owner never sees it. Show it with `alert()` when the dialog is closed, or block Esc while the post runs.
- Two Confirm clicks from two pages or tabs. The second one finds the root lock busy (`sprint-branch.mjs:94-95`) and shows `a git step of <project> runs: try again`, while the first one succeeds. Say that the dialog then shows that error, and that the next paint shows the sprint as active.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated. The symbols exist as stated. The gaps are the Kind error text, the `writeLong`/`writeSprint` helpers and `world()`, whose repos have no git and no pipeline.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done). Missing: the tests in `watcher-sprints`, `watcher-dash-launch` and `routes-sprint-engines`, and the conductor `--kind` claim.
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently. The parent plan's decision line is not updated.
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint. The cases are named, but the e2e harness cannot reach success as planned.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected. Tests are planned, but they leave existing tests red.
- [ ] Docs: current state only respected. The docs step misses several paragraphs.
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json`; no deny rule matches). They do not run the broken files `watcher-sprints`, `watcher-dash-launch` and `routes-sprint-engines`.

```
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the e2e Confirm tests a world whose repos are pipeline repos (git init, .claude/scripts/auto-pipeline.sh with BASE_BRANCH, a pushed base branch, a local bare origin; pattern: goRepo in features/watcher/watcher-helpers.mjs:537-553, or a new pipeline option of world() in features/conductor/conductor-helpers.mjs:430). Say that every Confirm in conductor-sprints-a.test.mjs (lines 27, 101, 116) and conductor-sprints-b.test.mjs (line 143) uses it. Say what the tests check after Confirm (branch on each origin), and that the daily merge and sync of the new branch sprint do not break the event and notification counts at conductor-sprints-a.test.mjs:40-51. (evidence: conductor-helpers.mjs:430-444, routes/registry.mjs:52, sprint-branch.mjs:68-72)
2. Add features/sprints/watcher-sprints.test.mjs to Affected files and Tests. The case at :55-56 (proposed s9 with no Kind line, plan Base main) now gets the sprintBaseHold reason first. Either expect that reason, or write Kind: base. (evidence: watcher-sprints.test.mjs:49-56, features/conductor/routes.mjs:580-581)
3. Add features/watcher/watcher-dash-launch.test.mjs to Affected files and Tests. The met plan propd of the proposed sprint mlprop now gets 409 from sprintBaseHold, but :229 expects 200. (evidence: watcher-dash-launch.test.mjs:169,183,189,229; features/conductor/routes.mjs:705-706)
4. Add features/sprints/routes-sprint-engines.test.mjs to Affected files and Tests. With the Kind: branch line, setSprintEngines() adds the Engines line after Kind, so the addLines() expectations at :80 and :101 fail. (evidence: routes-sprint-engines.test.mjs:63-69,80,101; sprints.mjs:226,239)
5. In Tests, list every routes-sprints.test.mjs case that breaks and how it changes: writeLong(…, 'short') at :279, :470, :1174, :1224 (sprintText() refuses short); the old error text at :291 and :476; propose kind tests :207-221; the sync confirm test :853-865 (fakeCtx has no pipeline repos and no git). Say how a test writes a legacy base sprint, for example by taking the Kind line out of the sprintText() output. Say what the writeSprint() helper at :97 writes now. (evidence: routes-sprints.test.mjs:97-102,253-258,279,291,470,476,853-865,1174,1224)
6. In Step 2 and Contracts, say what sprintText() and POST /api/sprint give for any other kind value (for example x or Long), and add that case to the tests. (evidence: sprints.mjs:392-393, routes-sprints.test.mjs:212)

SHOULD FIX:
1. Correct Breaking changes. With --kind out of SPRINT_FLAGS, an old conductor call `dash propose-sprint … --kind short` exits 2 with the usage text before any POST, not with the 400 text. (evidence: bin/dash.mjs:430)
2. Say that the confirm event always has kind 'long' and branch, also for a proposed file with a hand-written Kind: base. Say what the sprint-confirmed event line shows for an old event with kind long and no branch. (evidence: routes.mjs:436, conductor.mjs:198-199)
3. Say that the second-Confirm test uses a git fake that remembers the pushed branch, because goodGit() always answers ls-remote code 2. (evidence: routes-sprints.test.mjs:263)
4. routes.mjs and conductor.mjs have 797 lines and sprints.js has 802. Name the split as an open item, or keep the new code in sprint-branch.mjs. (evidence: apps/dashboard/AGENTS.md file size rule; wc -l)
5. Add `- **Parent**: .plans/20261129-172836-conductor-parent.md` to the header. Add a step that updates the parent's decision "Sprint branches: chosen per sprint, default on the base branch" and lists this plan under 3d. (evidence: .plans/20261129-172836-conductor-parent.md:29)
6. Extend Step 14 to docs/plans-dashboard.md lines 1239, 1247, 1264, 1302, 1363, 1448, 1450 and 1452. They say "long", "Only the Status line changes", "the conductor runs it after Confirm" and "Kind: long".
7. Add the merge-back PR body "Merge-back of the long sprint" (merge-back.mjs:352) and the "is short: only a long sprint …" refusals (sprint-branch.mjs:67, routes.mjs:747, merge-back.mjs:74) to "Not in this plan".
8. Make the old-data count agree ("4 active or paused files" against "the five live sprints"), or give the command that measured it.
9. In the Browser test, make the acme repos pipeline repos (auto-pipeline.sh), not only repos with a bare origin.
10. In Tests, name the old page assertions that change: dashboard-page-sprints-a.test.mjs:184-188, :202, :408-420, the bindSprintBox harness at :514 with btn('active', …) for Confirm; dashboard-page-sprints-b.test.mjs:47.

ADD THESE EDGE CASES:
- A proposed sprint that already has plans with Base: main: after the restart they are held by sprintBaseHold until their Base line changes.
- A group with no pipeline repo can no longer confirm a sprint (409 the group has no pipeline repo): intended?
- A reused sprint name gets "exists" on an old, never-deleted sprint/<name> (merge-back.mjs:360).
- Discard or a replace during the git work: 409 sprint changed, and an orphan sprint/<name> on origin.
- Esc closes #boarddlg during "Making branches…": a later error must still reach the owner (alert when the dialog is closed, or block Esc while the post runs).
- Two Confirms at the same time: the second gets "a git step of <project> runs: try again" while the first succeeds.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
