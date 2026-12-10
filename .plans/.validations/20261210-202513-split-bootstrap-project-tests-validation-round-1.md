# Validation round 1: 20261210-202513-split-bootstrap-project-tests

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, APPROVE WITH CHANGES)
- Regressions: none (round 1 of this run, no diff)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | `node -e`, `wc -l`, `node --check` have no headless allow rule (`.claude/settings.json` allows `grep *`, `node --test*`) | Claude B1, Codex B1 | VALID | Steps 1, 5 and How to verify use `grep -c` and `node --test` only; expected values written next to the commands |
| F2 | `git rm -q --` with an empty list exits 128 in a pipeline worktree (new files not committed yet) | Claude B2 | VALID | Step 8: `git rm` only when the list is not empty |
| F3 | The failing-second-file run case commits after the bare origin is made; `collect-run.mjs` builds the worktree from `origin/<base>` | Claude B3, Codex B2 | VALID | `setup({ extra })` writes and commits extra files before the bare clone; exact error regex |
| F4 | Pure-move check records only a count, not titles or bodies | Codex B3 | PARTIALLY VALID | No allowed tool can sort or diff two title lists without a script; step 6 adds a side-by-side read against `git show HEAD:…`, the Tests section names what counts cannot see (the `/code-review` of verify also reads it) |
| F5 | fresh-sessions (~860) and plan-lanes (~805) stay over the 800-line rule | Claude NB, Codex NB | VALID | Both sections split in two at a test boundary: new files `bootstrap-project-render-options` and `bootstrap-project-suite-cut`; size check ≤ 800; decision bullet |
| F6 | `chainReport` is used in one area only; "runLanes and its helpers" vague | Claude NB | VALID | Step 2 list corrected; fresh-session fakes named as shared after the split |
| F7 | The "prompt sentence" is the `## Verify` line of `collectBody()` | Claude NB | VALID | Wording fixed in Affected files and step 7 |
| F8 | Comments of `test/bootstrap-collect-run.test.mjs` (header, above `VERIFY_STUB`) go stale | Claude NB | VALID | Added to step 8 and Affected files |
| F9 | The doc `grep` passes when only one of two files has the text | Claude NB, Codex NB | VALID | Two `grep -n` lines |
| F10 | Empty file list or missing `test/` → bare `node --test` runs everything | Claude edge, Codex edge | VALID | `bootstrapTestFiles()` throws; new unit case |
| F11 | Parallel files may make the fresh-session chain tests flaky | Claude edge | PARTIALLY VALID | Named as a risk in Harness constraints; no test change in a pure move |
| F12 | Ranking and missing log not verified by the reviewer | Codex NB | INVALID | Measured in this session (`ls ~/.claude/pipeline-dashboard/`, run-log count 72); the commands are in the plan |

Only one validator: F2, F6, F7, F8, F11 (Claude); F4 (Codex).

## Validation response

Accepted fixes F1–F3, F5–F10; partial F4, F11; rejected F12 (evidence in the table). No owner decision needed.
