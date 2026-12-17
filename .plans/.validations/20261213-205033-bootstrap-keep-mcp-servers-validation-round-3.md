# Validation round 3: 20261213-205033-bootstrap-keep-mcp-servers.md

- Run round: 1 of 2 (`--max-rounds 2`)
- Claude (plan-validator): ON — `-validation-claude-3.md`, APPROVE WITH CHANGES (no blocking item)
- Codex (validate-plan): ON — `-validation-codex-3.md`, NEEDS REWORK
- Reason for this run: the plan is from 2026-12-13; main changed (bootstrap upgrades, `render.mjs`). Headers set before the run: `- **Sprint**: night-1217`, `- **Waits for**: claude-config plan 20261213-002653-bootstrap-suggest-values merged` (owner request).

## Regressions

None (first round of this run).

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | The unattended upgrade can end "nothing to upgrade" without saving the recovered list when the saved hash already matches (`renderHash()` hashes rendered files; `upgrade-run.mjs:845`, `:899`) | PARTIALLY VALID | True for a field saved once and later removed by hand, and for an empty recovered list. Not true for P1's first upgrade (the saved hash was made with no key). Nothing is dropped in either case (each render reads the list again). Decision "Unattended upgrade paths need no code change" rewritten with the real reason and the known limit; test "A matching hash keeps the list without a write". No runner change (decision taken) |
| F2 | Codex NB1 | "a non-object `rules` is left to checkParams" is not exact | VALID | Step 5 now says checkParams refuses it with `rules.hard needs at least one rule` (`render.mjs:149-151`) |
| F3 | Codex NB2 | No tests for an unreadable file, duplicates, an empty recovered list | VALID | Three test cases added (EACCES case skipped for root) |
| F4 | Claude NB1 | The modes of the suggest-values plan (`--gaps`, `--take`, `--decline`, `--line-free`) get the fallback too | VALID | Fallback decision names them; the run checks after the merge of that plan |
| F5 | Claude NB2 | Consumers are not "render.mjs only": `verify.mjs:21` and `register.mjs:19` use `checkParams()` / `renderAll()` | VALID | Contracts and Breaking changes list them (checked by grep) |
| F6 | Claude edge | A list in `settings.local.json` is not read | VALID | Context, Not in scope |
| F7 | Claude edge | A key in another place gives a `changed` row | VALID | Context bullet |
| F8 | Claude edge | A bad `.mcp.json` name stops `--status` and the upgrade | VALID (no change) | Already the decision "The fallback copies the list as it is" and the test "Bad name stops the render" |
| F9 | Claude | Overlap with the suggest-values plan: merge order only, no shared mechanism | VALID | Context bullet "Dependency" |
| F10 | Codex edge | An empty list in settings, field missing | VALID | Breaking changes (the empty key goes at the next upgrade) and the new test |

Only Codex found: F1, F2, F3, F10. Only Claude found: F4-F9.

## Owner decisions

None needed. Decision taken: no `upgrade-run.mjs` change for the matching-hash case (nothing is dropped; the request is "never drop").

## Validation response

Codex blocking item 1 is partially valid: documented as a known limit with a test, no runner code. All non-blocking items of both validators are applied.
