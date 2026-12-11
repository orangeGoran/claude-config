**Validation round:** 1

## Plan validation: 20261211-202116-test-line.md

**Verdict:** NEEDS REWORK

TLDR: The plan names real files, functions and sections, and the overall design (ticket files + the existing reclaim lock + stale rules) fits the code. But four items would give wrong or stuck work: a budget change can stall the whole machine line forever, the need rules contradict the owner's "at most 2 per ticket", the Step 13 suite command drops a test folder, and two "How to verify" commands cannot show the result they claim.

### Blocking issues

- [Edge case / deadlock] A ticket whose need is larger than the current budget never starts, and because no ticket passes an earlier one, every test run on the machine then waits for ever. The need is computed once at enqueue (`needOf({ ..., budget })`, plan Step 2, Context "The need of a ticket"), but the budget is read again "at each check of the line" from `<pool>/budget.json` (plan line 24), and each process can also have its own `CHECK_SLOT_BUDGET`. Example: an unsharded suite enqueues with need 10 (budget 10); plan 3's Shipyard setting then writes `{"cores": 4}`; `startHead` compares 10 ≤ 4 − in use → never true; the head blocks all later tickets until its owner dies. The same happens when two processes have different `CHECK_SLOT_BUDGET` values and only the smaller-budget processes are left polling. — plan lines 24–25, Step 3 (`startHead(dir, staleMs, budget)`: "when the first one's need ≤ budget − in use") — Fix: in `startHead`, compare `min(need, budget)` with the free cores (or start the head ticket whenever the cores in use are 0), and pass the clamped value as `<workers>`; add a self-test case "need 4 enqueued with budget 4, then budget.json says 2 → the ticket starts when the line is empty".

- [Owner decision / parent plan] The need rules contradict the owner decision "one core per test file, at most 2" per ticket (`.plans/20261211-202116-test-line-parent.md:13`, confirmed by the caller as decided). The plan gives a shard `min(budget, max(2, ceil(budget ÷ n)))` (2 shards → 5 each) and an unsharded full suite need = the whole budget (plan line 25), and files this under "Decisions taken for the owner (details the owner decisions leave open)". The owner decision does not leave it open. — plan lines 22–25; parent line 13 — Fix: cap every need at 2 (an unsharded suite: one ticket with need 2), or write the question into the parent plan's Open decisions and keep the owner's rule until the owner answers. Update the `needOf` unit cases (plan line 115: "2 shards → 5; 1 shard → 10").

- [Wrong data] Step 13 tells the owner to set `stack.commands.test` to `node --test --test-timeout=600000 --test-concurrency=<workers> --test-shard=<shard>/<shards> apps/*/test/*.test.mjs test/*.test.mjs`. The real `npm test` also runs `apps/dashboard/features/*/*.test.mjs` (`package.json:9`; for example `apps/dashboard/features/fleet/watcher-fleet.test.mjs` exists). With the plan's command the full suite silently skips the feature tests and still reports green. — plan line 103; `package.json:9` — Fix: take the file list from `package.json` `scripts.test` (add `apps/dashboard/features/*/*.test.mjs`), and say so in Step 13.

- [How to verify can't fail / can't pass] (a) `node .claude/scripts/changelog-validate.mjs changelog.d/20261211-test-line.yaml`: the script ignores a file argument (`.claude/scripts/changelog-validate.mjs:205-233` reads only `--base` and `--skip-required`, then checks every file in `changelog.d/`). Without `--base` it passes when the new entry is missing. (b) `grep -n "check-slot.mjs one" skills/bootstrap-project/scripts/render.mjs`: `cell()` builds the text from the map (`render.mjs:681-684`, `` `node .claude/scripts/check-slot.mjs ${slotSuite[k]}` ``); Step 6 adds `'Test (one file)': 'one'` to that map, so a correct change can have no literal `check-slot.mjs one` in render.mjs and the grep fails. — Fix: (a) run `node .claude/scripts/changelog-validate.mjs --base origin/main` (allowed by `Bash(node .claude/scripts/changelog-validate.mjs*)`, `.claude/settings.json:49`); (b) drop the grep, the render test in `test/bootstrap-project-check-slots.test.mjs` already proves the row.

### Non-blocking concerns (should fix)

- [Breaking changes incomplete] The plan lists only filtered `full`/`e2e` callers as new waiters (plan line 86). The bigger change is that every "Test (one file)" call now waits in the line, and these templates run it in the foreground with no timeout rule: `skill-2-implement/SKILL.md:38`, `skill-4-verify/SKILL.md:58,93,111`, `skill-5-ship/SKILL.md:154`, `skill-auto-pipeline/unit-suite.md:21,58,59`, `skill-auto-pipeline/phase-document-commit.md:35`, `modules/decision-sheet/.../skill-6-finish/SKILL.md:68`, `modules/test-review/.../test-reviewer.md:48`. A scoped run behind 7 waiting parts can wait many minutes; the Bash default limit is 2 minutes. — Suggestion: list them in Breaking changes, and either name the wait/timeout rule in each skill text or rely on AGENTS.md explicitly and say why that is enough.
- [Timeout rule loses the place] Step 7: "run "Test (one file)" with `timeout: 600000`, and when that call times out, run it again in the background". The timed-out wrapper is killed: its ticket goes, and when it had started, its detached child group can keep running while the new call runs the same files again, from the back of the line. — Suggestion: run "Test (one file)" in the background with `timeout: 7200000` when the line is busy, or always; or say what to do with the first run.
- [Ticket order] The order is "the file name order" of `ticket-<ms 13 digits>-<pid>-<part>.lock` (plan line 47). With unpadded parts, `-10`, `-11`, `-12` sort before `-2`; parts enqueued over two milliseconds can let another process's ticket sit between them. — Suggestion: give all parts of one run the same arrival ms, pad pid and part to fixed width (for example 7 and 2 digits), and add a case with 12 parts that checks start order 1…12.
- [Race: startHead vs release] `startHead` in process B rewrites A's ticket with temp file + rename (Step 3). When A deletes its waiting ticket at the same time (signal), B's rename makes it again as a `run` ticket of A; it holds cores until the 30 s stale rule. — Suggestion: the owner deletes its ticket under the same lock, or `startHead` re-checks the file after the rename and deletes it when its owner is gone; add a test or name the 30 s cost in the contract.
- [Stale waiting tickets] A waiting ticket of a dead wrapper blocks the head of the line for up to `staleMs` (30 s), because `isStale` keeps a ticket with a dead PID when the file is younger than `staleMs` (`check-slot.mjs:137-143`). A waiting ticket has no process groups. — Suggestion: a `wait` ticket whose owner PID is dead is stale at once.
- [Docs: current state] Other texts still say "check slot" after the change: `references/contracts.md:202` (testScoped marks: "`test` and `testE2e` may hold `<workers>`…") and `:243` (shards "at the same time in one check slot"), `references/checklist.md:79` ("Put `<workers>` into `test` and `testE2e`"), `skill-2-implement/SKILL.md:38`, `skill-auto-pipeline/unit-suite.md:50`, `skill-6-finish/SKILL.md:72`, `render.mjs:533,680,752` comments. The plan touches only contracts.md "Check slots" and checklist rows 22/83. The count test `test/bootstrap-project-check-slots.test.mjs:87-88` counts `SLOT_WAIT` ('the row can wait for a check slot first') per skill; when the sweep changes the wording, that test changes too. — Suggestion: add these to Affected files and Steps.
- [unit-suite.md rule changes meaning] `unit-suite.md:21` passes all files in one call "when the row ends with that placeholder", else one call per file. The rendered row now always ends with `<file>` (`check-slot.mjs one <file>`), even when the real testScoped has `<file>` in the middle or takes only one file. — Suggestion: the rule reads the real command in the note, or the plan says that `one` is always multi-file safe (it is only when testScoped's runner takes several files).
- [checkParams tightening] Today testScoped may hold any `<…>` mark except the slot marks (`render.mjs:196-200`). Step 6 allows only `<workers>` and `<file>`. A repo with another mark in testScoped fails its next upgrade. — Suggestion: name this in Breaking changes (consumer: every bootstrapped repo's `.claude/bootstrap.json`).
- [Messages disagree] Goal step 1 prints `[check-slot] full: 12 parts, 5 started, 7 in line; 10/10 cores in use`; Contracts (plan line 46) defines `<suite>: <n> parts, <w> workers each, budget <budget>: <command>`; Step 13 expects `full: 12 parts, 2 workers each, budget 10`. Contracts says the wait line comes "once per ticket that waits" (7 lines for one run) while Goal step 2 shows one. — Suggestion: one format, used in Goal, Contracts and the tests.
- [Test fixture] `repo()` in the self-test writes only `test` and `testE2e` (`check-slot.selftest.mjs:61-66`); the `one` cases need a `testScoped` parameter. The kept case "killed wrapper with shards: every shard group is in the groups file and keeps the slot" (`check-slot.selftest.mjs:507`) assumes one groups file for all shards; with one ticket per part it changes. — Suggestion: name both in Step 5.

### Nits

- `one` with no extra arguments: need = "at least 1" runs testScoped with no file, which for `node --test` runs every test file with 1 worker. Suggest exit 2 (usage) for `one` with no arguments.
- `fillMarks` puts `"$@"` into the command, so the shown command in the stderr line reads `"$@"`; show the file list instead.
- Breaking changes line 84 cites a grep with a pipe-free form, fine, but gives no measured result; state the result list.
- `.tmp-` names that `startHead` writes for another owner's ticket must match the reclaim's dead-PID clean-up pattern `^\.tmp-(\d+)-\d+$` (`check-slot.mjs:314`).

### Edge cases the plan should address

- The budget shrinks (budget.json) or differs per process (`CHECK_SLOT_BUDGET`) while a ticket waits — the deadlock above.
- `one` with 0 arguments; with more than 20 arguments where one part fails (exit code of the first failed part, summary line wording for `one`).
- A wrapper killed with SIGKILL while 7 of its parts wait: the dead waiting tickets block the line until stale.
- A nested call that clears `CHECK_SLOT_HELD` but uses the real pool from inside a running part: it waits behind the rest of the line while its parent part holds cores (no deadlock while need ≤ budget − 2; a deadlock when need = budget, see the need rule).
- Codex sandbox cannot write `~/.cache/claude-check-slots`: the run falls back to "no line (pool: EPERM)" and takes all cores; say so for plan 2.
- Clock step back (NTP) between two enqueues: a later ticket sorts first; acceptable, name it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (check-slot.mjs functions, render.mjs `SLOT_MARKS`/`SLOT_KEYS`/`slotSuite`/`cell`/`CHECK_SLOT_RULE`, contracts.md "Check slots", checklist rows, AGENTS.md.tmpl:101, skill-3-test items 2a.1 and 3.1, roadmap "Test line")
- [ ] Reference implementation mirrored, deviations justified (the need rules deviate from the parent's owner decision)
- [ ] Breaking changes for changed symbols listed (the "Test (one file)" callers and the testScoped mark tightening are missing; apps/dashboard and scripts/test-cost.mjs do not read slot files: no consumer there)
- [x] Wiring & registration matches the code (`Bash(node .claude/scripts/check-slot.mjs *)` covers `one`)
- [ ] Scope stays inside the goal; no open decision is taken silently (need > 2 per ticket)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template change, upgrade path named)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (stale "check slot" texts left in contracts.md:202/243, checklist.md:79, three skills)
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all have allow rules: `Bash(node --test*)` settings.json:41, `Bash(grep *)`:25, `Bash(node .claude/scripts/changelog-validate.mjs*)`:49, no deny match; but the changelog command cannot fail on a missing entry and the grep can fail on correct work)

```
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent a permanent stall when a ticket's need is larger than the current budget: in startHead compare min(need, budget) with the free cores (or start the head when no cores are in use) and pass the clamped need as <workers>; add a self-test where budget.json drops below a waiting ticket's need. (evidence: plan lines 24-25 and Step 3; check-slot.mjs has no such case)
2. Make the need rules follow the owner decision "one core per test file, at most 2 per ticket": cap every need at 2 (an unsharded suite gets need 2), or move the question to the parent plan's Open decisions; update the needOf unit cases. (evidence: .plans/20261211-202116-test-line-parent.md:13; plan lines 25 and 115)
3. In Step 13, add apps/dashboard/features/*/*.test.mjs to the suggested stack.commands.test, so it runs the same files as npm test. (evidence: package.json:9; plan line 103)
4. Fix How to verify: run `node .claude/scripts/changelog-validate.mjs --base origin/main` (the script ignores a file argument), and remove the `grep -n "check-slot.mjs one" render.mjs` line (cell() builds the text from the slotSuite map). (evidence: .claude/scripts/changelog-validate.mjs:205-233; skills/bootstrap-project/scripts/render.mjs:681-684)

SHOULD FIX:
1. List every template that runs "Test (one file)" in Breaking changes and give each the wait/timeout rule (or say why AGENTS.md alone is enough): skill-2-implement:38, skill-4-verify:58,93,111, skill-5-ship:154, unit-suite.md:21,58,59, phase-document-commit.md:35, skill-6-finish:68, test-reviewer.md:48.
2. Replace "timeout 600000, then run it again in the background" with a rule that does not lose the place or run the files twice (for example always background with timeout 7200000). (evidence: plan Step 7)
3. Make the ticket order safe: one arrival ms for all parts of a run, pid and part padded to fixed width; add a 12-part start-order case. (evidence: plan line 47)
4. Close the startHead-rename vs owner-release race (delete under the lock, or re-check after the rename), or name its 30 s cost in the contract. (evidence: plan Step 3)
5. Treat a `wait` ticket of a dead PID as stale at once. (evidence: check-slot.mjs:137-143)
6. Add to Affected files and Steps the other stale "check slot" texts: references/contracts.md:202 and :243, references/checklist.md:79 (testScoped may hold <workers>), skill-2-implement/SKILL.md:38, skill-auto-pipeline/unit-suite.md:50, skill-6-finish/SKILL.md:72, render.mjs comments 533/680/752, and the SLOT_WAIT count test in test/bootstrap-project-check-slots.test.mjs:87-88.
7. Say how unit-suite.md:21 ("all files in one call when the row ends with the placeholder") works now that the rendered row always ends with <file>.
8. Name the checkParams tightening (testScoped may use only <workers> and <file>) as a breaking change for bootstrapped repos. (evidence: render.mjs:196-200)
9. Use one stderr format for the parts line and the wait line in Goal, Contracts, Step 13 and the tests. (evidence: plan lines 13, 46, 103)
10. In Step 5, add a testScoped parameter to repo() and rewrite the "killed wrapper with shards" case for one groups file per part. (evidence: check-slot.selftest.mjs:61-66, :507)

ADD THESE EDGE CASES:
- `one` with no arguments → exit 2 (usage).
- A SIGKILLed wrapper with waiting parts.
- A nested call on the real pool from inside a running part.
- Codex sandbox cannot write the pool → "no line (pool: ...)".
- Clock step back between enqueues.

Do not change anything the validation did not flag.
```
