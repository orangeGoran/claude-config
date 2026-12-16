**Validation round:** 2

## Plan validation: 20261216-233010-branch-suite-install-key.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are correct. The worker key value stays the same: I measured the pinned sha1 again with the `origin/main` worker rule, and it is the value in the plan. I found no blocking issue. There are four small non-blocking items: a stale import, a stale head comment, one missing assert and the test file size.

Code was compared against `origin/main` (the main checkout has unrelated uncommitted changes).

### Blocking issues

None.

### Non-blocking concerns

1. [References] Step 2 does not say that the worker's import changes. `origin/main:apps/test-worker/worker.mjs:35` is `import { installKey, installStep } from '../dashboard/core/install-step.mjs';`. After step 2, `installKey` is no longer used in worker.mjs (its only call is `:587`, which step 2 replaces). Wiring says "only the imported names change", but step 2 does not name the import. Fix: in step 2, add "replace `installKey` with `installKeyOf` in the import at worker.mjs:35".
2. [Docs / comments] The head comment of `branch-suite-core.mjs` will say something that is no longer true. `origin/main:apps/dashboard/features/test-line/branch-suite-core.mjs:2` lists "the install key" as a part of the module. After step 5 removes the re-export (`:164-165`), the module has no install key. Fix: in step 5, also remove "the install key" from the head comment at line 2.
3. [Tests] The D4 test does not check the claim "the tip is due again". D4 says that a failed read keeps the tip due again. That is true because `jobBody()` saves `tip: r.result === 'stopped' ? old.tip ?? null : sha` (`origin/main:branch-suite.mjs:469`). But the failed-read test asserts only `stopped`, no `pnpm` call, no suite run and `installKey` null. Fix: in the failed-read case, also assert that `main(t).tip` keeps the value from before the failed run.
4. [Size rule] `apps/dashboard/AGENTS.md:18` says a file stays under about 800 lines. `branch-suite.test.mjs` has 677 lines on `origin/main` (measured with `git grep -c "" origin/main -- <file>`). The four new cases fit if they stay compact (about 120 lines or fewer). Fix: none needed now. If the cases take the file over about 800 lines, put them in a new `branch-suite-install.test.mjs` that uses `branch-suite-helpers.mjs`, as `branch-suite-merge-back.test.mjs` and `branch-suite-spill.test.mjs` do.

### Checks done (evidence)

- **Pinned worker key (D2).** `origin/main:apps/test-worker/worker.mjs:573-587` builds the list as `[String(installCmd).trim(), ...entries, subs]`. `subs` is each line with `/ \([^()]*\)\s*$/` removed and `trimEnd()`, empty lines dropped, joined with `\n`. I applied this rule with `node -e` to `'pnpm install  --frozen-lockfile'`, `['none:pnpm-lock.yaml']` and `' 1111…1111 libs/ui (v1)\n'`. The list is `["pnpm install  --frozen-lockfile","none:pnpm-lock.yaml"," 1111111111111111111111111111111111111111 libs/ui"]` and the sha1 is `c5a03cae533205cc9a0e5bd5fb6f41ad61412fce`, as in the plan. `installStep()` trims with `st.installCmd.trim()` (`core/install-step.mjs:16`), which gives the same string as the worker's `String(answers.stack.installCmd).trim()`. So `installKeyOf(step.line, entries, subs)` keeps the worker key.
- **`subLines()` example.** `' 3f2a… libs/ui (v1.2)\n+9c1d… libs/x\n\n'` gives `' 3f2a… libs/ui\n+9c1d… libs/x'` with the worker rule. This is correct.
- **D4 stop.** In `installIn()` (`branch-suite.mjs:333-347`), the result `{ key: null, stopped }` goes into `jobBody()` at `:455-457`. There, `key = inst.key` (null) and `r = inst.stopped`, so the suite does not run. The saved entry gets `installKey: null` (`:471`) and keeps the old tip (`:469`). On the next good read the key is not null, so the install runs. The two-failed-reads case therefore holds. `ctx.gitRaw` (`server.mjs:418-422`) always gives `{ ok, code, out, err }` with a 60 s default timeout, so `r.ok` is safe.
- **Order.** `ensureSuiteTree()` runs `submodules()` before `installIn()` (`branch-suite.mjs:289`, `:315`, `:449-455`). The status read therefore sees the commits of the tip.
- **Existing tests stay green.** The existing submodule test (`branch-suite.test.mjs:528-539`) uses `BOOT`, which has no `installCmd`. So `installIn()` returns before the new read (step 4 puts the read after the blob loop). The existing install test (`:464-486`) has no `.gitmodules`.
- **Harness fit.** `gitCall()` (`branch-suite-helpers.mjs:58-73`) records every gitRaw call in `calls.git`. Without step 3 it answers an unknown command with `ok()`, so the `o.subs` answer of step 3 is needed. A `git` override can answer `bad()` through a closure flag. `fill()` (`:49-55`) reads `o.boot` when it runs, so a changed `t.o.boot` and a call to `t.fill(t.wtOf('main'))` write the new bootstrap.json. The submodule update runs through `run` (`calls.run`), not through gitCall. So "no `submodule status` call in `t.calls.git`" can be checked.
- **Do the tests fail without the fix?**
  - Command change: the blob ids stay the same, so today's code does not install. The test fails today, as it should.
  - Submodule change: today's code never reads the submodule status. The test fails today.
  - Failed read: today's code never reads the status, so the run is not stopped. The test fails today.
  - No `.gitmodules`: this case is a regression guard and passes today. The plan says so.
  - Pin: it fails when the leading space or the inner double space is lost.
- **Consumers.** Search: `git grep "installKey\|installStep" origin/main`.
  - The users of the re-export are only `branch-suite.mjs:11` and `branch-suite-core.test.mjs:6-7,128-132`.
  - `installStep` is used by `branch-suite.mjs:334`, `worker.mjs:570` and `install-step.test.mjs`. Only `install-step.test.mjs:17` deep-equals the whole result, and the plan lists it.
  - No other test file imports `installKey`.
- **Docs.** The sentence of step 7 is at `docs/plans-dashboard.md:485`, word for word. The grep in How to verify (`submodule commit changed`) does not match `:242` today, so it fails when the doc step is missing.
- **How to verify, allow rules.** The commands match these rules in `.claude/settings.json`: `Bash(node .claude/scripts/check-slot.mjs *)` (line 38), `Bash(node .claude/scripts/changelog-validate.mjs*)` (line 49) and `Bash(grep *)` (line 25). No deny rule matches. Every test runs through `check-slot.mjs`, and `changelog-validate.mjs` supports `--base` (`:206`) and prints `PASS` (`:254`).
- **Rules.** Restart and worker restart are under Open items. No npm dependency. The test data is made up. No `skills/` or root CLAUDE.md change. No process is stopped. `core/` imports no feature (`apps/dashboard/AGENTS.md:14`). Roadmap: no open decision is taken (`docs/roadmap.md:46`). `apps/test-worker/` has no nested AGENTS.md.
- **Not verified.** Follow-up ticket #356 exists on GitHub. The round-1 log says it was created. `gh issue view 356` would prove it.
- **Round-1 F11 (lane header).** Not raised again, because there is no new evidence.

### Edge cases the plan should address

- A failed status read keeps the old tip (see item 3). Without an assert, a later change that saves the new tip on a stopped install would go unnoticed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (the import swap in worker.mjs is implicit only: item 1)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint: not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (stale head comment: item 2)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261216-233010-branch-suite-install-key.md. A validation found the issues below. None of them is blocking. Fix the SHOULD FIX items and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 2, say that the import at apps/test-worker/worker.mjs:35 changes from installKey to installKeyOf (otherwise installKey stays as an unused import). (evidence: origin/main apps/test-worker/worker.mjs:35, :587)
2. In step 5, also remove "the install key" from the head comment of branch-suite-core.mjs. (evidence: origin/main apps/dashboard/features/test-line/branch-suite-core.mjs:2)
3. In the failed-read test case, also assert that main(t).tip keeps the value from before the failed run (D4: "the tip is due again"). (evidence: origin/main apps/dashboard/features/test-line/branch-suite.mjs:469)
4. Optional: if the new cases take branch-suite.test.mjs over about 800 lines (it has 677 now), put them in a new branch-suite-install.test.mjs that uses branch-suite-helpers.mjs. (evidence: apps/dashboard/AGENTS.md:18)

ADD THESE EDGE CASES:
- A failed submodule status read keeps the old tip, so the branch is due again.

Do not change anything the validation did not flag.
```
