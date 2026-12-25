**Validation round:** 4 — Claude: ON, Codex: ON
**Target:** .plans/20261225-153000-pr-skill-release-start.md

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | VALID | `gh pr create` gets the title and the body, with a test |
| F2 | Codex | Blocking | VALID | The tip on origin is compared before `not-active` |
| F3 | Codex | Blocking | VALID | The skill looks at the source again just before the promotion PR, and names the moment that is left |
| F4 | Codex | Blocking | VALID | The state and the tip of the PR are also read when no commit is necessary |
| F5 | Codex | Blocking | VALID | SIGKILL goes to the whole process group, also when its first process ended |
| F6 | Claude | Concern | VALID | SIGHUP; `ssh://` URLs and the whole output in the redaction; blob ids; unsigned commits as a known limit; the text for a missing `RESULT:` line |
| F7 | Claude | Concern | INVALID | Steps 5 and 6 stay long: they are one script, and their text is specific |

Regressions: none.

Self-check of the edits of this round (no round is left): the diff against the pre-round-4 snapshot has only the edits of F1 to F6. The lane line did not change.

## Validation response — .plans/20261225-153000-pr-skill-release-start.md

Accepted and fixed: F1 to F6.

Rejected:
- F7: a split of the steps does not make the work smaller.

Status: READY (round 4 edits self-checked).
