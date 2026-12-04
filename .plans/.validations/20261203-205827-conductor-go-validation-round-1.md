# Validation round 1 — 20261203-205827-conductor-go

- Claude: ON (`20261203-205827-conductor-go-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261203-205827-conductor-go-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex (blocking 1) | The `<slug>-*` file list takes the gitignored `-pre-round-*` snapshots, so `git add` and `git commit --only` fail; it also takes files of a longer plan name | VALID | `.gitignore:21`, `skills/bootstrap-project/templates/core/gitignore.fragment:20`, `.claude/skills/skill-auto-validate-plan/SKILL.md` longer-name rule | D5: `git check-ignore` filter and the longer-name rule, one list for add, commit, skip check and count; test fixture with `.gitignore`, a snapshot and a longer-name file |
| F2 | Codex (blocking 2) | A round log does not prove READY | PARTIALLY VALID | 3b D18: the logs have no status line; changing that changes `/skill-auto-validate-plan` in every repo | New D4b: the server checks a log exists; READY is the conductor's rule from the lead report. No status signal added (out of scope, as 3b D18) |
| F3 | Codex (blocking 3), Claude (non-blocking) | Any plan with a `Contracts jump` line skips validation | VALID | `parseJumpLine()` in `contracts-jump.mjs` checks only the header | D6: sha256 record in `jump-plans.json` from `jumpConfirm()`, path in `watchSubmodules`; tests for an edited and a hand-written jump plan |
| F4 | Codex (blocking 4) | A jump plan with PRs has `Waits for:` lines and `dash launch` refuses it | VALID | `jumpPlanText()` writes `- **Waits for**:` per PR; `conductorLaunch()` 409 | New D6b; intro rule; test |
| F5 | Codex (blocking 5) | The raw git reason can hold secrets | VALID | `gitIn()` returns stderr | D7: `redact()` (imported from `watch.mjs`) and a 300-character cut; test with `sk-test-0000` in a hook |
| F6 | Codex (blocking 6) | `pullRoot()` runs `git pull --ff-only` on the configured upstream | VALID | `pullRoot()` in `server.mjs` | D4: `git merge --ff-only origin/<base>` after an ancestor check; test with another upstream |
| F7 | Codex (should fix) | The "Contracts jump" docs section still says only the manual push | VALID | `docs/plans-dashboard.md` "Contracts jump" | Step 14, Affected files |
| F8 | Claude | No git identity in `goRepo()` repos | VALID | `prWorld()` sets one | Step 12, Tests preamble |
| F9 | Claude | `go4` repo name is taken | VALID | `watcher.test.mjs` uses `go4` | Tests use `gp*` |
| F10 | Claude | Contracts ledger test planned in the wrong file | VALID | the watched-submodule fixture is in `watcher.test.mjs` | Step 13, Tests |
| F11 | Claude | `missing` upgrade lines the conductor cannot act on | VALID | `bootstrapUpgrade()` acts only on `outdated` | D10 |
| F12 | Claude | Intro `ask` line still asks for git add lines; `dash jump` prints push commands; no READY exception for jump plans; "in order" contradicts the example | VALID | `conductor.mjs` `ask` line; `jumpConfirm()` output | D9, D14, D15, step 10 |
| F13 | Claude | Pre-receive hook must be mode 0755 | VALID | git runs only an executable hook | Tests |
| F14 | Claude | Other projects' AGENTS template says never push protected branches from an automated run | VALID | `AGENTS.md.tmpl` Git rule | New D16, step 15, Affected files, Hard rules |
| F15 | Claude | Lock does not cover the watcher's pull; files stay staged after a failed commit | VALID | — | D8 note; D5 unstage with `git reset -q -- <paths>` |
| F16 | Claude | The docs grep cannot fail; step 3 too large | VALID | — | How to verify split per file; steps 3–5 split |
| F17 | Claude | The 4,714 measure command is not complete | VALID | — | D11 has the full command |
| F18 | Codex (edge) | Plan changed during the push; a hook changes files | PARTIALLY VALID | the `git diff --name-only` check catches an added file; the go record of `dash launch` binds the pushed blob (3b D2) | D5 sentence on hooks; no new mechanism |
| F19 | Codex (edge) | A selected PR closes without a merge | VALID | the plan never starts | D6b: the conductor reports it |

Only Claude found F8–F17. Only Codex found F2, F4–F6 and F7.

## Validation response

All blocking findings of both reports are fixed in the plan, except F2: the plan records it as a limit (D4b) instead of a new status signal, because 3b D18 already decided that the logs have no status line. No owner decision is needed.
