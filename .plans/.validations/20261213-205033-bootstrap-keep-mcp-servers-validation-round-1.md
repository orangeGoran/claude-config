# Validation round 1: 20261213-205033-bootstrap-keep-mcp-servers.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Restart rule: dashboard features import render.mjs (`apps/dashboard/features/fleet/routes.mjs`, `apps/dashboard/features/watcher/watcher-helpers.mjs`) | VALID | Hard rules line rewritten: npm run restart after merge, Open item for the worktree run |
| F2 | Codex (blocking) | An empty list in the example answers stops the fallback in an adopt flow | VALID | The example gets no field (missing = not answered, empty = answered none); step 5, contracts and checklist rows say so; new adopt test |
| F3 | Codex (blocking) | A present non-array enabledMcpjsonServers is treated as absent and can be dropped | VALID | Step 4 throws a clear error; decision bullet; new test |
| F4 | Codex (blocking) | changelog-validate.mjs is not a Commands-table row | PARTIALLY VALID | The command has an allow rule, but the line is not needed: removed from How to verify; /changelog-entry in step 9 runs the validator. No Commands row added (out of scope) |
| F5 | Codex (non-blocking) | Unattended early exit and paramsWrites with the new field | VALID (analysis only) | Decision bullet: the status hash differs from the saved hash, so no early exit and paramsWrites is true; no code change |
| F6 | Codex (edge) | A settings file that exists but cannot be read | VALID | Step 4: any read error other than ENOENT stops the render |
| F7 | Claude (non-blocking) | `answers.rules = answers.rules || {}` throws when rules is not an object | VALID | Step 5 guards with isAnswers(answers.rules) |
| F8 | Claude (non-blocking) | --status exits 1 on a broken settings.json; --set says outdated | VALID | Both effects written in the Decisions section |
| F9 | Claude (non-blocking) | No test that --rehash / --set save the field | PARTIALLY VALID | Rehash test added; --set needs an OWNER_VALUES key and goes through the same in-memory answers, so no separate test |
| F10 | Claude (non-blocking) | Empty list and duplicate names copied as they are | VALID (documented) | Decision bullet says so |
| F11 | Claude (non-blocking) | Strict name regex | INVALID (no change) | A bad name stops the render with a clear error and drops nothing; the safe default |
| F12 | Claude (non-blocking) | Other MCP keys can be lost | INVALID for this plan | Out of scope by the request; already in Context |
| F13 | Claude (non-blocking) | Name the fleet-upgrade parent plan in Context | VALID | Context line added (context only) |

Found by only one validator: F2, F3, F4, F5, F6 (Codex); F7–F13 (Claude). Both: F1.

## Validation response

Accepted and applied: F1, F2, F3, F5, F6, F7, F8, F10, F13; partially: F4, F9. Rejected: F11, F12. No owner decision needed.
