# Validation round 2: 20261213-205033-bootstrap-keep-mcp-servers.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, one blocking issue (`-validation-codex-2.md`)
- Regressions from round 1 (diff of pre-round-1 → pre-round-2): none. Citations re-opened (render.mjs isAnswers, main(), setValues; upgrade-run.mjs upgradeInWorktree()); step numbers 1–9 consistent with the Tests references (steps 2–3, step 5, step 9); the dropped bootstrap.example.json step reached Affected files and step 5.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The JSON parse error message can quote settings.json text; the dashboard shows render stderr (`apps/dashboard/features/settings/routes.mjs` bootstrapStatus) | VALID | Step 4: fixed texts (`it is not valid JSON`, error code only); test with a fake `sk-test-0000` that must not be in stderr |
| F2 | Codex + Claude (non-blocking) | Valid JSON with a non-object top level (null, [], a number) is not specified | VALID | Step 4: `it is not a JSON object`; test for null and [] |
| F3 | Codex (non-blocking) | Dashboard status cache keys only on bootstrap.json and the skill | PARTIALLY VALID | Documented as a decision (up to 10 minutes for a settings-only change); no dashboard code change, out of scope |
| F4 | Codex (edge) | Empty list and duplicate names | RAISED BEFORE (round 1, F10) | No change |
| F5 | Claude (non-blocking) | contracts.md row should say how to change the list after it is saved | VALID | Step 6 row extended |
| F6 | Claude (non-blocking) | The bad-name error names a field the owner never wrote | VALID | Step 1 error text gets the hint |
| F7 | Claude (non-blocking) | The adopt test needs its own setup, not bootstrapRepo() | VALID | Test line says so |

Found by only one validator: F1, F3, F4 (Codex); F5, F6, F7 (Claude). Both: F2.

## Validation response

Accepted and applied: F1, F2, F5, F6, F7; partially: F3. Raised before: F4. No owner decision needed.

## Final edits check

- Read every hunk of the round-2 diff: each does what its finding asked.
- Propagation problem found: the Decisions bullet on an unusable settings.json still said `cannot read .claude/settings.json: <error>` (the parser text). Fixed (section "Decisions taken for the owner"): it now names the fixed `<reason>` texts of step 4.
- Cross-references: steps 1–9 unchanged in number; Tests still point at steps 2–3 and 5. No `:line` citation in the plan.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
- Unresolved problems: none.
