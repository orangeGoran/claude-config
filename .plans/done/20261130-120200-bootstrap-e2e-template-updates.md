# Plan: Template updates from the end-to-end test repo upgrade

- **Base**: main
- **Branch**: feat/bootstrap-e2e-template-updates
- **Parent**: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md

## Goal

The bootstrap-project templates get the 12 features that the 2026-11-29 upgrade of an end-to-end test repo found in that repo and that every project needs. New answer fields hold the values that the repo kept in its CONFIG blocks, so the next upgrade of that repo shows no CONFIG difference. A repo that sets none of the new fields renders as before, apart from the script fixes.

## Context

- Parent plan: "Fixes after the first runs (2026-11-30)". The upgrade run listed these features as template updates; the owner approved them (2026-11-30). The collector (`.plans/20261127-230103-template-updates-collector.md`) will do this by itself later.
- Owner decisions (2026-11-30, in the upgrade chat; the owner said to take the recommendations): new generic fields for the plan-lanes values (3A) and a separate field for the type check after each edit (2A).

## Steps

1. `changelog-validate.mjs`: `EXTRA_LISTS` from `changelog.extraLists`, and YAML lists (an item is a text or a map).
2. Explicit `node:process` and `node:console` imports in `changelog-validate.mjs`, `run-usage.mjs`, `run-usage.selftest.mjs` and `plan-lanes.mjs`.
3. `plan-lanes.mjs`: count `<base>-codex-<n>.md` as a Codex round; `layout.lanes.*` render into `SCOPE_SECTIONS`, `SKIP_SECTIONS`, `IGNORE_PATTERNS` and `LABEL_PATTERNS`.
4. `auto-pipeline.sh`: `--trust-worktree`, and a `--status` fallback to a landed check against `origin/<base>:.plans/done/<slug>.md`.
5. `post-edit-lint.sh`: run `TYPECHECK_CMD` (from `stack.postEditLint.typecheck`) after lint and format.
6. `run-skill.sh`: warn when the repo is not trusted. (The lock refusal of the model repo is left out: no template writes that lock, and a one-run lock would block parallel worktree runs.)
7. `plan-validator.md`, the Codex validate-plan skill and skill-1-plan: the Reference implementation, Wiring, Migrations and Endpoint-access checks follow `rules.planSections.*`.
8. `AGENTS.md.tmpl`: the test-data rule once; the changelog no-entry form from `changelog.noEntry` (`label` or `body`), also in the changelog files and skill-5-ship.
9. `skill-4-verify`: a Versions header from `pipeline.reposUnderTest`. `skill-3-test`: failures sorted by layer.
10. `render.mjs` `checkParams()` checks every new field (`changelog.noEntry: "body"` needs `changelog.validateCmd`); `bootstrap.example.json`, `contracts.md` and `checklist.md` document them.
11. Tests in `test/bootstrap-project.test.mjs`; `changelog.d/20261130-bootstrap-e2e-template-updates.yaml`.

## How to verify

- `node --test test/bootstrap-project.test.mjs`, then `npm test`.
- Render `references/bootstrap.example.json` with the old and the new templates: only the script fixes and the skill-3-test text differ.

## Follow-ups

- `apps/dashboard/server.mjs` (`VALIDATOR_REPORT`) and this repo's own `.claude/scripts/plan-lanes.mjs` still miss the `-codex-<n>` report name.
- `changelog-gate.yml` reads only the label; a repo with `changelog.noEntry: "body"` needs its own gate (`changelog.validateCmd`).
- skill-2-implement still names the Reference implementation section when `rules.planSections.reference` is `false`.
