# Validation round 5 — 20261203-205827-conductor-go

New run (`--max-rounds 2`) after the owner added D17–D20 (intro refresh, `dash merge-parent`, queue filter, `pr-update` line) on 3 Dec.

- Claude: ON (`20261203-205827-conductor-go-validation-claude-5.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261203-205827-conductor-go-validation-codex-5.md`, NEEDS REWORK)
- Regressions: none (first round of this run)

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Context still lists `/merge-parent` from the conductor as not in scope | VALID | Context line vs D18 | removed from the list |
| F2 | Claude (blocking) | The `pr-update` line has no plan slug; the conductor would guess | VALID | event `branch` at `server.mjs` pr-update; `branch.slice(5)` | D20: `(plan <slug>)`; intro: slug from the line |
| F3 | Codex (blocking 1) | Committed blobs are not checked against the guarded content | VALID | guards run before async git commands | D5 content check with blob ids computed from the guarded bytes; test with a `pre-commit` hook |
| F4 | Codex (blocking 2) | `/merge-parent` on a cached PR list after a failed read | VALID | `refreshPrList()` keeps the last good list; `prOpenForGrant()` in `run-rules.mjs` | D18: `await refreshPrList()` then `prOpenNow()`; test with a failing `gh` |
| F5 | Codex (blocking 3) | Owner staging during a failed push is reset | PARTIALLY VALID | the refusal of D5 covers staging before the push; an isolated index would leave the owner's index without the committed files | D5: the remaining few-second window is written as a known limit |
| F6 | Codex (blocking 4) | The lead hash must be of the rendered `leadIntro(proj)` | VALID | `leadIntro()` in `server.mjs` | D17 names `leadIntro(proj)` and `groupRepos()`; test with `world(g, { github: true })` |
| F7 | Claude | `stopped` text wrong for a version stop | VALID | `pr-update.mjs` `stopHint()` | D20 by `kind` |
| F8 | Claude | D18 base should be the PR's own base | VALID | button sends `d.baseRefName`; list has `base` | D18 |
| F9 | Claude | D18: where `ch` comes from, busy check, live run with an open chat, `ownsConductors()` | VALID | `chatMessage()` checks `pipelineLive` only without a chat | D18 |
| F10 | Claude | Contracts and Wiring miss the new route; commands row | VALID | — | Contracts, Wiring |
| F11 | Claude | Tests miss the new intro lines and usage | VALID | — | Unit tests |
| F12 | Claude | Harness lacks a pipeline project, worktree and `auto/<slug>` PR; lead refresh needs GitHub repos; no running→running test exists | VALID | `conductor.test.mjs` fixtures | tests name the setup; `conductorSkips()` pure + unit test; Breaking changes line fixed |
| F13 | Claude | Batch room must subtract the refresh header | VALID | `conductorDeliverOnce()` room | D17 |
| F14 | Claude | "plan 3f" not in the parent plan; affected files/hard rules miss the tests | VALID | — | D17 wording; Affected files; Hard rules |
| F15 | Claude (edges) | registry change between room and send; allow rules fixed at chat start; refresh from another port; skipped with no reason | VALID | — | D17 sentences; D20 skipped without reason |
| F16 | Codex | Pull lock direction not tested | RAISED BEFORE (round 3) | Harness constraints already record it | none |
| F17 | Codex | Contracts jump docs contradict the conductor path | VALID | `docs/plans-dashboard.md` "Contracts jump" | docs step changes the existing sentences |

Only Claude found F1, F2, F7–F15. Only Codex found F3–F6, F17.

## Validation response

All blocking findings fixed; F5 kept as a documented few-second window. No owner decision is needed.
