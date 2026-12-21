# Validation round 5: 20261214-122554-compaction-restore-and-skill-list.md

- Claude: ON (`-validation-claude-5.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`-validation-codex-5.md`, NEEDS REWORK, 1 blocking)
- Before this round (outside the loop): the lead chat checked the plan against origin/main (main = origin/main) and rewrote part 2, because commit ddc8ff92 already added `LEAN_OFF_SKILLS` (16 of the 19 names, plus `plugin-authoring` and the synced claude.ai skills). Part 2 now adds only `init`, `keybindings-help`, `security-review` and the 5 person-only repo skills (`LEAN_OFF_REPO_SKILLS`). The parent plan item 16 text was updated to match. Both validators confirmed the part 1 and part 2 references against main.
- Regressions: none (k = 1, no previous round of this run).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The owner-mark note allows `done` before the scoped run passed, and the owner part can be lost | VALID | Step 5 note: the normal loop (code, unit test, scoped run), `done` only after the scoped run passed, the owner part under Open items. Test bullet "Owner note" checks `scoped run` and `Open items`. Evidence: `skill-2-implement/SKILL.md:34` (Step line after the scoped run). |
| F2 | Codex (should fix) | PLAN_RULE gives one step; tell the session to read each next step | VALID | Step 6 PLAN_RULE: "After this step, read each next step of the plan (in its steps section) before you do it." Test of the PLAN_RULE text checks it. |
| F3 | Codex (should fix) | A compaction in preflight also has `implementing` true | PARTIALLY VALID | Step 6 PLAN_RULE: when **Where you are** shows the Implement phase did not start, finish that part first. No code test (a preflight compaction is a text-only case; the PLAN_RULE test checks `preflight`). |
| F4 | Codex (edge) | A range over 200 lines in a plan over 800 lines is refused by the big-file hook | PARTIALLY VALID | Known-gap line in Context: the refusal advises smaller ranges (`big-file-guard.mjs` `MAX_RANGE` 200, `ADVISED` 150); no hook change. |
| F5 | Codex (edge) | Compaction during a mixed step before its scoped run passes | VALID (same as F1) | Covered by the F1 fix. |
| F6 | Codex (concern) | Hiding the skills and range reading are not proven by tests | INVALID (already in plan) | The plan's **Harness constraints** names the owner measurement. |
| C1 | Claude | Reference implementation says `planLines(facts, root)`, step 5 says `planLines(root, facts, room)` | VALID | Reference implementation fixed. |
| C2 | Claude | contracts.md has no "row of compact-hooks.mjs" | VALID | Step 13 names the compaction-hooks bullet (`compact-hooks.mjs post --report`) and the `AUTO_PIPELINE_LEAN_START` bullet. |
| C3 | Claude | Step 12 parenthesis reads as if `code-review`/`test-review` were person-only | VALID | Reworded. |
| C4 | Claude | The `none` case message "only the built-in skills" goes wrong | VALID | Step 12 changes the message. |
| C5 | Claude | Deviations: `stepsHeading()` gives the default on bad JSON, unlike `pathsOf()` | VALID | Added to Deviations. |
| C6 | Claude | Changelog file name uses the plan date | INVALID | Entries take the plan date, for example `changelog.d/20261213-bootstrap-keep-mcp-servers.yaml` for plan `20261213-205033-bootstrap-keep-mcp-servers`. |
| C7 | Claude (edge) | Codex implement step that falls back to Claude: `implementing` stays true; `### ` sub-headings in the steps section | INVALID (no change needed) | A fallback is still the Implement phase, so true is right; `planParts()` counts only `## ` lines and column-0 `<n>. ` items, so `### ` lines stay inside the step text. |

Only Codex found F1–F5; only Claude found C1–C7.

## Validation response

- Accepted: F1, F2, F3 (partly), F4 (partly), F5, C1, C2, C3, C4, C5.
- Rejected: F6, C6, C7 with the evidence above.
- Owner decisions: none.
