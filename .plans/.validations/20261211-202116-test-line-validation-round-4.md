# Validation round 4: 20261211-202116-test-line.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-4.md`)
- Codex (validate-plan): ON — APPROVE WITH CHANGES (blocking: the Codex test-review replacement) (`-validation-codex-4.md`)

## Regressions (step a: the round 3 edits)

- R1: the round 3 hook tests (`afterSeq` for the pool error, `beforeGiveBack`) cannot reach a wrapper that runs as its own process, and `afterSeq` fires before the tickets exist (Claude B1, Codex SF2). Fixed this round (F1).
- R2: the round 3 "tickets ahead" rule (waiting tickets only) did not match the wait-line test with a held `run` ticket (Codex SF1). Fixed this round (F9).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex SF2 | Hook tests cannot be built (hooks are functions, the wrapper is a process; `afterSeq` is before the tickets) | VALID | Crash after the counter: `enqueue()` called directly; pool error: `chmod 0555` after the `in line:` line, no hook; give-back race: exported `giveBack()` called directly |
| F2 | Codex B1, Claude SF2 | The Codex test-review replacement (`dot-codex/skills/test-review/SKILL.md:13`) excludes only "Test (full)"; a "Test (one file)" check now calls `check-slot.mjs` | VALID | In the sandbox the pool cannot be written → `EPERM`/`EACCES`/`EROFS` is a pool error at once → the command runs with `no line (pool: …)`; Step 9 says so in that skill; Affected files, Breaking changes; `test/bootstrap-project.test.mjs` asserts it; the `INVALID (sandbox: check slot)` label stays (`test/bootstrap-project.test.mjs:689`) and the "no check slot" test leaves it out |
| F3 | Claude SF1 | Step 9 misses `phase-document-commit.md:35` and `skill-5-ship:154`; `:137` names only the suite rows | VALID | Step 9 and Affected files |
| F4 | Claude SF3 | `withLineLock` sync or async | VALID | `tryLineLock` synchronous (one try; `reclaim()` stays synchronous), `withLineLock` asynchronous with `await sleep(50)` |
| F5 | Claude SF4 | Line-order test must wait for each `in line:` line | VALID | Tests |
| F6 | Claude SF5 | Keep `hold()` for real slot files | VALID | Step 5 |
| F7 | Claude nit | `grep -c` vs the test's `split` count | VALID | Step 11 |
| F8 | Claude nit | The old wait-text assertion | VALID | Step 11 names it |
| F9 | Codex SF1 | "tickets ahead" vs the test with a running ticket | VALID | `<a>` counts waiting and running tickets of other runs |
| F10 | Claude nit | `sameProcess()` once per PID | VALID | Step 3 |
| F11 | Claude nit | The "retried alone" sentence names the filtered "Test (end to end)" too | VALID | Step 9 |
| F12 | Claude edge | A read-only pool must not wait 10 s | VALID | Context and Step 3; test |
| F13 | Claude edge | A folder counts as one path | VALID | Context |

## Final edits check

- Hunks read against their findings: each does what its finding asked.
- Citations: the new references (`dot-codex/skills/test-review/SKILL.md` "Baseline first", `phase-document-commit.md` item 5, `skill-5-ship` Step 3 and the after-merge item, `test/bootstrap-project.test.mjs` Codex test-review case) were opened this round.
- Cross-references: Steps 3, 5, 8, 9, 11 and 14 keep their numbers; the test name in Step 11 exists.
- Propagation: `giveBack` and `tryLineLock` are in the Wiring table; the read-only pool rule is in Context, Step 3 and Tests; the Codex sandbox rule is in Affected files, Breaking changes, Step 9 and Step 11.
- Fixes made by this check: none needed. Unresolved: none.

## Owner questions

None.

## Validation response

```text
Round 4 of .plans/20261211-202116-test-line.md: 13 findings applied, 2 regressions of round 3 fixed, 0 rejected. Main changes: the hook tests call enqueue() and giveBack() directly, a read-only pool is a pool error at once (so the Codex sandbox runs "Test (one file)" with no line), the two missed "Test (one file)" places get the background sentence, tryLineLock (sync) and withLineLock (async).
```
