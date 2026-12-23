**Validation round:** 1 — Claude: ON, Codex: ON
**Target:** .plans/20261223-023554-bootstrap-and-resume-settings-defects.md

| F# | Raised by | Severity | Finding | Verdict | Action taken |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | A direct Codex resume skips the service and submodule checks of the pipeline skill | PARTIALLY VALID | Submodules: a missing or empty submodule folder keeps Claude (Step 8). A `BLOCKED` stop state keeps Claude. No new service check: a launch that starts with Codex has none today either (Context, out of scope) |
| F2 | Codex, Claude | Blocking (Codex), should fix (Claude) | Open `codex hook checks: lint errors` lines are not seen, and a retry deletes the lint file | VALID | New reason in Step 8, with tests |
| F3 | Codex, Claude | Blocking (Codex), should fix (Claude) | D5 says that Codex gave no result after a quota error, but it can have changed files | PARTIALLY VALID | D5 corrected. The retry stays: `openWork()` runs the full step after a quota fallback, so no partial result is lost, and the new prompt sentence makes Codex read the diff first. New test with a changed file |
| F4 | Codex | Blocking | The changelog check has no `--base origin/main` | VALID | How to verify changed (`changelog.d/AGENTS.md`) |
| F5 | Claude | Blocking | An old Claude limit stop counts again after a Codex-only resume that fails, and the watcher resumes the run by itself | VALID | Checked in `lastSession()` and `limitResumeDue()`. New Step 12, tests, Context, hard rule on the restart, Affected files, Breaking changes |
| F6 | Claude | Should fix | A chain that runs only Codex can compact an old session of the log | VALID | Step 11 and a test |
| F7 | Codex, Claude | Should fix | The end-to-end resume needs `AUTO_PIPELINE_FRESH_SESSIONS: '1'` | VALID | Tests changed, with the expected session count |
| F8 | Claude | Should fix | `BLOCKED` and `FAILED` statuses are not decided | VALID | New reason in Step 8 |
| F9 | Claude | Should fix | `usage()` prints a fixed range of header lines | VALID | Step 9 keeps the number of lines; the test file is in How to verify |
| F10 | Claude | Should fix | The engine row of `contracts.md` does not name the new function | VALID | Step 13 |
| F11 | Claude | Should fix | The commit in Context is old | PARTIALLY VALID | `origin/sprint/night-1223` is `26987a12`; the local branch is `44c252fc` with the same code. Both are named |
| F12 | Claude | Should fix | Steps 7 and 9 are too long | VALID | Split into Steps 7 to 12 |
| F13 | Codex | Should fix | A resumed Implement with nothing left to do falls back as `no change` | VALID | A test proves the fallback to one Claude session |
| F14 | Claude | Edge case | An empty chain writes a misleading reason line | VALID | Step 9: no call and no line with an empty chain |
| F15 | Claude | Edge case | An old hook-check failure of Implement keeps a later Test resume on Claude | VALID | On purpose: D7 |
| F16 | Claude | Edge case | The section check must match the whole heading line | VALID | Step 8 and a test |

Found by one validator only: F1, F4, F13 (Codex); F5, F6, F8 to F12, F14 to F16 (Claude).

Regressions from the previous round: none (first round).

```
## Validation response — 20261223-023554-bootstrap-and-resume-settings-defects.md

Accepted and fixed:
- F2: open lint errors of Codex keep the resume on Claude (Step 8, Tests)
- F4: changelog check with --base origin/main (How to verify)
- F5: lastSession() drops a Claude session when a Codex step started after it (Step 12, Tests)
- F6: log_offset and start_mark are set before the loop (Step 11, Tests)
- F7: fresh sessions on for the end-to-end resume (Tests)
- F8: FAILED and BLOCKED stop states keep Claude, except BLOCKED: preflight (Step 8)
- F9, F10, F12, F13, F14, F15, F16: see the table

Partially accepted:
- F1: the submodule check is added; no service check, because a launch that starts with Codex has none today and a BLOCKED run resumes on Claude
- F3: the reason of D5 is corrected; the retry stays, because the full test step runs after a quota fallback anyway
- F11: both commits are named; their code is the same

Status: all blocking items resolved; plan ready for another validation
```
