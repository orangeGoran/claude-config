**Validation round:** 1

## Plan validation: 20261216-233010-branch-suite-install-key.md

**Verdict:** APPROVE WITH CHANGES

Code compared against `origin/main` (the main checkout has unrelated uncommitted work).

### Blocking issues

1. [Discrepancy / D2 broken] The `subLines()` unit test expects the leading space to be dropped, but the worker keeps it. Plan line 98: `' 3f2a… libs/ui (v1.2)\n+9c1d… libs/x\n\n'` → `'3f2a… libs/ui\n+9c1d… libs/x'`. The worker on origin/main (`apps/test-worker/worker.mjs` `installIn()`, the `subs = s.out.split('\n').map((l) => l.replace(/ \([^()]*\)\s*$/, '').trimEnd()).filter(Boolean).join('\n')` line) trims only the line end, so it gives `' 3f2a… libs/ui\n+9c1d… libs/x'`. Real `git submodule status` starts every up-to-date submodule line with a space (the status mark), so this is the normal case. If the implementer makes the test pass as written, every worker key with a submodule changes and every warm folder installs again, which breaks D2 (plan line 27). The plan's own D1 (line 26) says "trim the line end" and line 98 says "the leading status mark stays", so the plan contradicts itself. — Fix: change the expected value to `' 3f2a… libs/ui\n+9c1d… libs/x'` (the leading space stays), and say in D1 that the start of a line is not trimmed.

2. [Tests / D2 not proven] Nothing pins the worker key value across the refactor. The proposed test (plan line 99) checks `installKeyOf('npm ci', ['a','b'], 'x (v1)') === installKey(['npm ci','a','b','x'])`: it is built from the same new helper, and it would still pass if `subLines()` changed the line form (finding 1). The warm-folders tests (`apps/test-worker/test/warm-folders.test.mjs`: 'a moved submodule commit changes the install key…' and 'a moved submodule tag does not install again') compare a new key with a new key in the same run, so they also pass when the value changes. No test writes an old-form `.install-key` and checks that no install runs (the only pre-written key file is `'old\n'`, warm-folders.test.mjs line 321). So "A unit test pins it" (plan line 27) is not true as written. — Fix: add one literal pin in `apps/dashboard/test/install-step.test.mjs`. Example: `installKeyOf('pnpm install  --frozen-lockfile', ['<sha1 a>', 'none:pnpm-lock.yaml'], ' 3f2a libs/ui (v1)\n')` equals the sha1 hex of `'pnpm install  --frozen-lockfile\n<sha1 a>\nnone:pnpm-lock.yaml\n 3f2a libs/ui'`, computed once with the origin/main worker code and written into the test as a 40-character literal, as the existing `bec09…` pin does. Include the leading-space submodule line and the inner double space.

### Non-blocking concerns

1. [Tests] The command-change test (plan line 102) says that `.claude/bootstrap.json` is "written again", but does not name the call. `fill()` writes `o.boot` only on `worktree add` (`branch-suite-helpers.mjs` `gitCall()` → `fill(args[3])`). An existing worktree is not filled again, so changing `t.o.boot` alone does nothing. — Name the call: `t.fill(t.wtOf('main'))` after the change to `t.o.boot.stack.installCmd`, or a `writeFileSync` of `.claude/bootstrap.json` in `t.wtOf('main')`.
2. [Tests] The submodule-change test needs `boot` with an `installCmd` and the `.gitmodules` override at the same time. The existing submodule test (`branch-suite.test.mjs`, 'worktree: a .gitmodules file runs the submodule update…') uses the default `BOOT`, which has no `installCmd`, so `installIn()` returns before any key is built. — Say that the new case uses `setup({ boot: <install boot of the 'install: runs on a new worktree…' test>, git: <the .gitmodules override> })`.
3. [Tests] The case "No `.gitmodules`: no `submodule status` call" (plan line 104) passes without the fix, because today there is no such call either. That is acceptable as a guard against a regression. Mark it as a guard, not as a test that proves the fix.
4. [Sibling defect] D4 gives `none:submodules` when the read fails, but only in the branch suite. When the worker's `git submodule status` fails, it still uses `s.out` (the `git()` helper in `worker.mjs` gives `{ ok, out }` and never throws). The key can then match the "no submodules" key, and a needed install is skipped. The Goal says "so the two keys cannot drift apart again". — Put the failed-read rule in the shared helper and use it in the worker too. Example: the caller passes `null` for a failed read, and `installKeyOf()` maps it to `none:submodules`. A good read gives the same value as before, so D2 still holds. Or list this as a follow-up under Open items.
5. [Docs / stale comment] The pinned `installKey()` test in `apps/dashboard/test/install-step.test.mjs` is named "…the value of the old branch-suite key stays". Its comment says "the saved keys of the branch suites stay valid". After this plan, both texts are false (D5). — Add a step that rewords the test name and the comment, for example "the value stays stable". The value itself stays, as the plan says.
6. [Docs] The `installIn()` doc comment of `worker.mjs` and the head comment of `core/install-step.mjs` describe the key rule. Step 2 says "keep the doc comment true", which is good. Also check the `installStep()` JSDoc example in `core/install-step.mjs`: it shows the full result object, so it must get `line: 'pnpm install --frozen-lockfile'`.
7. [Reference] D1 cites the AGENTS.md rule "Reuse a sibling". No such text exists in `AGENTS.md` or `apps/dashboard/AGENTS.md`. The closest rules are "Follow the existing pattern" and "search sibling code" (root `AGENTS.md`, Code rules). — Cite the real rule.
8. [Goal example] Plan line 12 shows `+3f2a… libs/ui` as the status after the update. After `git submodule update --init --recursive`, an up-to-date submodule shows a leading space, not `+`. — Use `' 3f2a… libs/ui'`, to match finding 1.
9. [Header] The Lane line says "9 files", but Affected files lists 10 (the changelog entry included). This is a cosmetic difference.

### Edge cases the plan should address

- A leading-space status line (the normal up-to-date submodule) must keep its space. This is the core of D2 (blocking item 1).
- Whitespace in the install command: `step.line` is `st.installCmd.trim()`, and the worker uses `String(answers.stack.installCmd).trim()`. Both give the same text for every string that `installStep()` accepts, so D2 holds for the command part (checked: `installStep()` returns null for a non-string). A change that only touches inner spaces gives a new key and one more install. That is harmless, but say so.
- A failed `submodule status` read in the worker (non-blocking item 4).
- Old saved suite keys: they mismatch once and cause one install (D5). This is correct. The keys are only compared, never parsed, so no crash path exists (`branch-suite.mjs` `installIn()`: `key === last.installKey`).
- No `.gitmodules`: the empty string in both sides. This is covered.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated. Note: they exist, but the `subLines()` expectation contradicts the worker code.
- [x] Reference implementation mirrored, deviations justified (gitRaw vs the worker's own git; blob ids, D3)
- [x] Breaking changes for changed symbols listed (consumer search done: `installKey` is used only in core/install-step.mjs, branch-suite.mjs, branch-suite-core.mjs(+test), worker.mjs, install-step.test.mjs; `installStep` deep-equal only in install-step.test.mjs)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap has no entry on this)
- [x] Tests cover the endpoint cases: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (Open items, step 9)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: there are tests, but D2 is not pinned (blocking item 2)
- [x] Docs: current state only respected (`docs/plans-dashboard.md:485` sentence exists verbatim)
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(grep *)` are in `.claude/settings.json` permissions.allow; no deny rule matches; the test runners go through check-slot.mjs only; `.claude/scripts/changelog-validate.mjs` exists

```
Update the plan at .plans/20261216-233010-branch-suite-install-key.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests → install-step.test.mjs, change the subLines() expectation to keep the leading space: ' 3f2a… libs/ui (v1.2)\n+9c1d… libs/x\n\n' → ' 3f2a… libs/ui\n+9c1d… libs/x'. In D1, state that only the line end is trimmed (the start of the line, the status mark, stays). The worker on origin/main uses .trimEnd() only (apps/test-worker/worker.mjs installIn(), the "subs = s.out.split" line). A trimmed start would change every worker key and break D2.
2. Add a literal pin for D2 in apps/dashboard/test/install-step.test.mjs: installKeyOf() of a list with a command with an inner double space, a sha1 entry, a none:<file> entry and a ' <sha> libs/ui (v1)' submodule line equals a 40-character sha1, computed once from the origin/main worker code. The planned installKeyOf-vs-installKey check and the warm-folders tests compare new keys with new keys, so they pass even when the worker key value changes (evidence: warm-folders.test.mjs pre-writes only 'old\n', line 321).

SHOULD FIX:
1. In the command-change test, name how the bootstrap file is written again: t.fill(t.wtOf('main')) after t.o.boot.stack.installCmd changes (fill() runs only on worktree add, branch-suite-helpers.mjs gitCall()).
2. State that the submodule-change test combines setup({ boot }) with an installCmd and the .gitmodules git override (the existing submodule test uses BOOT with no installCmd, so installIn() returns early).
3. Mark the "No .gitmodules" case as a regression guard (it passes without the fix).
4. Use the failed-read rule (none:submodules) in the worker too, through the shared helper (for example installKeyOf() maps a null subStatus to 'none:submodules'), or list the worker gap as a follow-up under Open items. The worker's git() never throws and gives s.out on failure.
5. Add a step to reword the name and the comment of the pinned installKey() test in install-step.test.mjs ("the value of the old branch-suite key stays" / "the saved keys of the branch suites stay valid"), because after D5 they are false.
6. In step 1, update the installStep() JSDoc example result with the new line field.
7. In D1, cite the real AGENTS.md rule ("Follow the existing pattern" / "search sibling code"), not "Reuse a sibling".
8. In the Goal example, show the status line as ' 3f2a… libs/ui' (a leading space after the update), not '+3f2a… libs/ui'.

ADD THESE EDGE CASES:
- A normal up-to-date submodule line starts with a space; the key keeps it.
- A failed submodule status read in the worker.
- A change that only touches the inner spaces of the install command gives a new key (one more install).

Do not change anything the validation did not flag.
```
