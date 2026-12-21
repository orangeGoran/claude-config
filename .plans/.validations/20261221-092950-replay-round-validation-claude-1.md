**Validation round:** 1

## Plan validation: 20261221-092950-replay-round.md

**Verdict:** APPROVE WITH CHANGES

All named files, sections, test names and quoted sentences exist as the plan states. `replay.mjs` as designed works with `run.mjs` (fake scripts in `testTmpDir()` are inside `os.tmpdir()`, run.mjs needs no Playwright). The lib.mjs re-export has no cycle, because replay.mjs imports nothing of lib.mjs. The headless allow rules of render.mjs cover the new commands. Three design gaps give wrong or broken work and must be fixed before the run.

### Blocking issues

- [Discrepancy / edge case] The plan says that an old skill folder without `replay.mjs` gives exit 2, and the callers use "exit not 0 or 1" (Breaking changes) or "Exit 2 (no list, an old skill folder without `replay.mjs`)" (Step 8, and a test string in Tests) as "no replay set". This is wrong: `node <missing file>.mjs` ("Cannot find module") exits with code 1, and an uncaught throw inside replay.mjs (for example a JSON parse error of `--items`) also exits 1. — plan lines 81, 110, 140; run.mjs:13-16 shows the existing convention that only the script's own `fail()` exits 2 — A caller reads exit 1 as "replay ran and found problems", finds no `fixed`/`broken` lines and no summary line, and takes no defined path (no agent round, no `fixed, not retested`). — Make the callers key on the summary line: "no `replay:` summary line in the output, or exit 2 → no replay set, the agent round as before". Also catch every error in the `run` command (bad items.json, write failure) and exit 2 with a `replay:` message. Change the template text and the test string from "Exit 2 (no list, an old skill folder without `replay.mjs`)" to the summary-line rule.

- [Edge case: wrong account] The replay set holds one `QA_DIR` for all scripts, and `run` only sets `QA_ACCOUNT=<account>` per entry. lib.mjs keeps the saved session in `<QA_DIR>/session-state.json` (lib.mjs:59) and `launch()` restores it with no account check (lib.mjs:183-184, 212-222). The skill puts each account in its own QA_DIR (SKILL.md:46 "one per account"; compare.mjs header `"dirs": ["<other account's QA_DIR>"]`). — lib.mjs:52-59, 183-222; SKILL.md:46 — A replay set with scripts of two accounts (an isolation check, a Viewer check) runs the second account's script with the first account's session: the check passes or fails for the wrong user, and the result goes into items.json as `fixed`. — Add a per-entry `qaDir` (absolute, inside the allowed roots) to `replay.json`, and let `run` set `QA_DIR=<qaDir>` per entry (default: the caller's QA_DIR). Add a `validateList()` case and a unit test (two entries, two accounts, the fake script prints `QA_DIR` and `QA_ACCOUNT`).

- [Edge case: time limit] The templates run the whole replay in the foreground with Bash `timeout: 600000` (Step 8, item 5), but the default per-script limit is `--timeout-s 600`, and `run` runs all scripts one after the other. The agent file allows scripts of up to 10 minutes each (browser-tester.md:29, real AI answers). — plan lines 98, 110; browser-tester.md:29 — A set of 3 scripts of 4 minutes each passes the Bash limit: the Bash tool kills `replay.mjs`, the child and its Chromium can stay, no `result.json` and no summary line exist, and items.json is not updated. — Give `run` a total budget below the Bash limit (for example `--budget-s 540`, default 540): an entry that cannot start inside the budget gets `broken <script> › <step> (not run: time budget)` lines, and a script that runs over the remaining budget is stopped. Make the per-script default smaller than the budget. Add a unit test (two never-ending fake scripts, `--budget-s 2`). Alternative: one `run` call per entry (`--only <script>`), and the templates loop.

### Non-blocking concerns

- [Edge case: Step 2.5 round 2 coverage] Round 2 with a clean replay (exit 0, no `not tested (budget):` item) runs no agent, so a screen that a fix of item 4 changed, but that no replay entry covers, is not retested. Today item 7 of the agent file tests "the screens that their fixes changed" (browser-tester.md:31). The follow-ups bullet of the plan (step 11) already has this rule ("the screens of this turn that no replay entry covers (its route)"). — Add the same rule to Step 2.5 item 5: the agent also runs for a changed screen whose route no replay entry covers.
- [Edge case: finish coverage] Step 10: replay exit 0 → no agent round in the finish. When the run report has an `incomplete: <k> items not tested` line, today the finish round tests those items with the full scope; with the plan, they are never tested in the finish. — Add "or the report has an `incomplete` line" to the agent condition of step 10, with only those items (as Step 2.5 item 5 does for round 2).
- [Cleanup in the finish] Step 10, exit 0 path: the merged tree is started "as Step 2.5 item 2 says", but the text does not say to stop it and run `cleanup.mjs` (Step 2.5 item 6). A temporary `vite.qa.config.*` file that the notes add can stay in the worktree, and Part 4 then commits and pushes the tree. — skill-6-finish/SKILL.md:136 (today the full Step 2.5 includes item 6) — Add "then stop the server and clean up as Step 2.5 item 6 says" to each replay-only path of step 10.
- [Report page] Step 8 (round 2 replay with no agent) and step 10 update items.json, but the text does not say to run `compare.mjs` again (with `QA_RUN_SLUG`), and does not say who adds a `new failure` line to items.json as a new finding. The Goal says "so `compare.mjs` shows it with no AI step". — Add to Step 2.5 item 5: "Add each `new failure` line to items.json as a finding, then run `compare.mjs <items.json>` with `QA_RUN_SLUG=<plan slug>`, as section 8 says."
- [noReplay scope] `noReplay()` lists every open item with no replay step, also findings classed "another repo" or "needs a PO decision" that no fix touched. Each such item gives exit 1 and starts an agent round in round 2, in the finish and in each follow-up. — Let `--items` count only items that a caller asks to retest (for example a `--retest <id,…>` option), or have the templates say that a `no replay` line of an open, not-fixed item outside the plan starts no agent.
- [Main guard] The plan quotes the profile.mjs guard as `realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)`, but profile.mjs:424 has `process.argv[1] && realpathSync(…)`. Since lib.mjs re-exports from replay.mjs, a process with no `argv[1]` (`node -e`, a REPL import of lib.mjs) throws in `realpathSync(undefined)`. — Copy the guard with `process.argv[1] &&`.
- [Pack source paths] `validateList(…, { packed: false })` accepts any absolute `.mjs` path. Pack then copies it into an allowed root, so `run.mjs`'s rule "never a repo file" (run.mjs:5) can be bypassed. — Accept only source scripts inside the same allowed roots as run.mjs.
- [Hung child] `child.kill()` sends SIGTERM to `node run.mjs`. When the script or Playwright does not exit on SIGTERM, `run` waits for `close` forever. — Send SIGKILL after a short grace period (for example 5 s); keep it by the child handle (PID), never by name.
- [Sibling text] The handoff rule of auto-pipeline.sh (template line 841, root .claude/scripts/auto-pipeline.sh:839) still says "retake that finding's shots with QA_PHASE=after". It sends the chat to section 8 of SKILL.md, which the plan updates, so the chain works; say so in the plan (consistency sweep) or name it.
- [Resume duplicates] phase-implement-test.md:15 and phase-fast.md:18 remove the earlier `incomplete` lines on a resume. The new replay line has no such rule, so a resume can leave two `replay:` lines and the finish and follow-ups read an unclear one. — Add "replace the earlier replay line" to steps 9's text.
- [Estimates] Header "R1 size: 16 files" but Affected files lists 14 files; no command output is given. — Give the `lane-check.mjs plan` output or correct the number.
- [Parent plan] The parent plan's Child plans item 2 still says "not written yet" (`.plans/20261220-130143-browser-test-diet-parent.md:35`). The plan author should set its file path there (not a step of the run).

### Edge cases the plan should address

- A script that created test data in round 1 (a new order) runs again in each replay — duplicates or a unique-name conflict can make a step FAIL as `broken` or `new failure`.
- `finding` id types: items.json ids are strings ("1"); a numeric `finding: 1` never matches. Compare with `String()` or reject a non-string `finding` in `validateList()`.
- An entry with no account (an app with `auth.none`, or a run that used `QA_EMAIL`/`QA_PASSWORD` of a new test account): `validateList()` rejects a non-string `account`, and a replay with only `QA_ACCOUNT` cannot sign in a `QA_EMAIL` account. Say which case packs and which gives `replay: none`.
- A run with a separate API of the new code (`QA_API_URL`): the entry stores no URL, and the caller passes only `QA_APP_URL`.
- A script that imports a sibling file by a relative path (`./helpers.mjs`): the copy in `<QA_DIR>/replay/` breaks the import; replay shows `broken` every time.
- A repair round re-packs a script whose source is already the copy in `<QA_DIR>/replay/` (source = destination): say which file the agent edits, and make pack skip the copy when the paths are the same.
- A multi-line FAIL error (Playwright errors have a "Call log" part): only the first line matches `parseStepLines()`; state that this is enough, and test it.
- Two pipeline runs that share one QA_DIR (not expected, but no guard): `result.json` and items.json are written by the last one.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (main guard misses `process.argv[1] &&`)
- [x] Breaking changes for changed symbols listed (consumer search done; no test checks the replaced sentences)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint; not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261221-092950-replay-round.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the "exit 2 = no replay set" rule. A missing replay.mjs ("Cannot find module") and an uncaught throw exit 1 in node, not 2. Make every caller (Step 2.5 item 5, the replay after the last fix, skill-6-finish item 6, follow-ups.md, SKILL.md section 8) treat "no `replay:` summary line in the output, or exit 2" as "no replay set". Make the run command catch all its own errors (bad items.json, write failure) and exit 2 with a `replay:` message. Update Breaking changes and change the test string `Exit 2 (no list, an old skill folder without \`replay.mjs\`)` to the new rule. (evidence: plan lines 81, 110, 140; run.mjs:13-16)
2. Store the QA_DIR per entry. Add a `qaDir` field (absolute, inside the allowed roots) to replay.json, and let `run` set QA_DIR=<qaDir> per entry (default: the caller's QA_DIR), because lib.mjs keeps one saved session per QA_DIR and restores it with no account check, and the skill uses one QA_DIR per account. Add the validateList case and a unit test with two accounts. (evidence: lib.mjs:52-59, lib.mjs:183-222, SKILL.md:46)
3. Keep the replay inside the Bash foreground limit. Add a total budget to `run` (for example `--budget-s`, default 540): entries that cannot start in time give `broken … (not run: time budget)` lines, a running script is stopped at the budget, the summary line and result.json are always written. Make the per-script default smaller than the budget. Add a unit test with two never-ending fake scripts. (evidence: plan lines 98 and 110; browser-tester.md:29)

SHOULD FIX:
1. In Step 2.5 item 5, run the agent also for a screen that a fix changed and that no replay entry covers (its route), as step 11 does for follow-ups. (evidence: browser-tester.md:31)
2. In step 10 (finish), run the agent round also for the items of an `incomplete: <k> items not tested` line of the report, with only those items. (evidence: decision-sheet/SKILL.md:225, skill-6-finish/SKILL.md:136)
3. In step 10, after each replay-only path, stop the merged tree and run cleanup.mjs as Step 2.5 item 6 says, so no temporary config file is committed in Part 4. (evidence: skill-6-finish/SKILL.md:136)
4. In Step 2.5 item 5, say that each `new failure` line is added to items.json as a finding, and that `compare.mjs <items.json>` runs again with QA_RUN_SLUG after the replay. (evidence: SKILL.md:143, 152)
5. Limit `no replay` lines to items that need a retest (for example a `--retest <ids>` option), or say in the templates that an open finding outside the plan with no replay step starts no agent.
6. Copy the profile.mjs main guard with `process.argv[1] &&`. (evidence: profile.mjs:424)
7. Accept only source scripts inside the allowed roots of run.mjs in `pack`. (evidence: run.mjs:5, 21-26)
8. Send SIGKILL to the child after a short grace period when SIGTERM does not end it.
9. In step 9, replace an earlier replay line on a resume, as the `incomplete` lines do. (evidence: phase-implement-test.md:15, phase-fast.md:18)
10. Give the lane-check output for "R1 size: 16 files" or correct it (Affected files lists 14).

ADD THESE EDGE CASES:
- A script that creates test data runs again in each replay (duplicates, unique-name conflicts).
- A numeric `finding` id against string items.json ids: compare with String() or reject it.
- An entry with no account (auth.none) or with QA_EMAIL/QA_PASSWORD credentials.
- A new-code API URL (QA_API_URL) that the entry does not store.
- A script that imports a sibling file by a relative path breaks in the replay copy.
- A repair round that re-packs a script from the replay folder itself (source = destination).
- A multi-line FAIL error: only the first line is read.

Do not change anything the validation did not flag.
```
