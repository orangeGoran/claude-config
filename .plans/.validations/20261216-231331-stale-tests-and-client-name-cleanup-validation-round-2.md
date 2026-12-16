# Validation round 2 — 20261216-231331-stale-tests-and-client-name-cleanup

- Claude: ON (APPROVE WITH CHANGES, 0 blocking) — `-validation-claude-2.md`
- Codex: ON (APPROVE WITH CHANGES, 1 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (Claude confirmed the sealed env, the 3-test pattern and the guard checks against the repo)
- Raised before: 0
- Lane: unchanged, `full (R1 size: 8 files, limit 4)` (lane-check output; Claude counted 9 Affected files, the script counts 8 — the line is the script's, never written by hand)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Step 5 cases inherit the machine's GIT_CONFIG_ keys; an inherited core.excludesFile can mask case B | VALID | Each case starts from a base env with every GIT_CONFIG_ key deleted; case B also sets GIT_CONFIG_GLOBAL=/dev/null and GIT_CONFIG_NOSYSTEM=1, so the XDG ignore file is the one git reads. |
| F2 | Claude | Step 6 check with git diff --no-index --stat prints a line even for identical files | VALID | Step 6 uses cmp (silent, exit 0). |
| F3 | Claude | Step 5 test must remove its temp folder in a finally | VALID | Added. |
| F4 | Claude | Lane line says 8 files, Affected files lists 9 | NO CHANGE | The lane line is the output of lane-check.mjs (run again this round: same output); the skill forbids a hand-written lane. |
| F5 | Claude (optional) | Say why the block can stay after the imports | VALID | One sentence in Step 4. |

Only Codex: F1. Only Claude: F2–F5.

## Validation response

All valid findings applied. No owner decision needed.

## Final edits check

Diff `-pre-round-2.md` → plan, hunk by hunk:

- Step 5: both cases now start from a cleaned base; the "Without Step 4 …" sentence still holds (case A injects through GIT_CONFIG_COUNT, which Step 4 deletes in the child; case B fails without the core.excludesFile keys of Step 4).
- Step 6 and the Decisions line about the repo copy: consistent (cmp for the check; the git diff line is only the evidence of today's state).
- Propagation problem found: the Decisions bullet "A guard test for the example file" still listed only client and paths. Fixed in this check: it now names the non-empty array and the group check, as Tests does.
- Step numbers: unchanged (1–10); "Step 5", "Step 6", "Step 8" references still point at the right steps.

Fixes made in this check: the Decisions bullet of the guard test (section ## Decisions taken for the owner). Unresolved problems: none.
