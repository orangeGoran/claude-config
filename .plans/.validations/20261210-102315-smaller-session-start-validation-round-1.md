# Validation round 1: 20261210-102315-smaller-session-start

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Other skills read moved sections of `skill-auto-pipeline/SKILL.md` (`skill-3-test` :159 :171, `skill-5-ship` :133 :138, `skill-6-finish` :22 :70 :101 :123 :129); the plan did not update them | VALID (grep confirmed) | Step 11 names each consumer and its new file; Affected files add `skill-3-test`, `skill-6-finish`; Breaking changes corrected; new test "Consumers read the new files" |
| F2 | Claude + Codex (blocking) | `wc -c`, `render.mjs`, the template `run-usage.mjs` have no allow rule in a headless run | VALID (`.claude/settings.json` has no such rule) | Step 1 copies the before numbers from the plan; step 16 reads the sizes from a `node --test` diagnostic; step 12 no longer runs `--start` on real logs; After merge measures before and after |
| F3 | Claude (blocking) | Core budget 14,000 bytes cannot be met: kept parts about 12,990 + Where you are about 1,500 | VALID | Budget 16,000 bytes; decision added; Goal says about 3.5–4k tokens |
| F4 | Codex | User skill with the same name as a project skill would be hidden by `skillOverrides` | VALID | Step 13 skips names that exist in `.claude/skills/`; decision and test "Name collision" |
| F5 | Codex | "six read-on-demand files" but seven listed | VALID | Fixed to seven |
| F6 | Claude | Test reads at lines 731, 764, 767, 776, 4589 (and 2440) missing from Breaking changes | VALID | Added; they move to `pipelineOf()` |
| F7 | Claude | Relative references ("below", "as above") break after the move | VALID | Step 8 rewrites them to file + section |
| F8 | Claude | "No text lost" anchors are not unique | VALID | Test asserts count ≥ old count, each old heading in exactly one file |
| F9 | Claude | `followUpRule()` needs text from AGENTS.md and `follow-ups.md` | VALID | Breaking changes says the helper returns both |
| F10 | Claude | New `CONTINUE_RULE` drops the step-skill re-read; quoted text is in the post fallback; hooks run from main for old worktrees | VALID | Step 9 keeps the old text and adds the core + Where you are when it exists |
| F11 | Claude | `usage()` prints a fixed line range | VALID | Step 13 moves the range |
| F12 | Claude | Parent items 13 and 15 may edit `write_run_settings()` | VALID | Breaking changes note |
| F13 | Claude | `.claude/code-conventions.md` cannot be written by a run; Docs step writes conventions to AGENTS.md; test and finish also write code | VALID | File moved to `docs/code-conventions.md`; skill-5-ship Docs step writes there; skill-3-test and skill-6-finish read it |
| F14 | Claude | Split the plan into 12a (lean start + `--start`) and 12b (split + AGENTS.md) | INVALID | Plan is below the plan-size limit of parent item 6 (about 40 KB / 40 files); ticket #116 names all three parts; decision recorded |
| F15 | Claude | `--start` should build on `parseLog()` | Already in step 12 ("reuse the usage reader of `parseLog()`") | No change |

Only Codex found F4 and F5. Only Claude found F3 and F6–F15.

## Validation response

Applied F1–F13. Rejected F14 with evidence (plan-size rule). F15 was already covered.

Accepted blocking fixes this round: yes → round 2.
