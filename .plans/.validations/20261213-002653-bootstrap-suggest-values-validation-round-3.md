# Validation round 3 — 20261213-002653-bootstrap-suggest-values

Run after the owner decisions 1A, 2A, 3C, 4B, 5A (2026-12-13), which rewrote the plan (snapshot `-pre-round-3.md` is the rewritten plan). This run: `--max-rounds 2`, round k = 1.

- Claude: ON (`-validation-claude-3.md`, NEEDS REWORK; confirms the owner decisions are carried faithfully)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions: none (first round of this run)
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| H1 | The load check after a full-budget run always says busy, so shards are never kept | Claude | VALID (`needOf()` gives the whole budget with no shards; the 1-minute load lags) | load checked only before a timed run (with `--wait`); after: `--tickets-only`; parent "machine is free" item updated |
| H2 | Upgrade proof before the render uses the repo's old `check-slot.mjs` | Claude | VALID (the run-time read of the command came with commit 8312efc3) | 13b: proof after the Step 2.3 apply; parent "proof order" item |
| H3 | Fresh setup took the shard value before the one-piece run | both | VALID | 13a: shards taken only in the parts step; fresh-setup test no longer takes shards |
| H4 | Existing shard value >1 breaks the one-piece baseline | Codex | VALID | 13c: an existing shard value is run as set, not changed, not timed |
| H5 | Proof runs can overlap the timed runs | Codex | VALID | 13c: one test row at a time, numbered order |
| H6 | Markdown-only folder exclusion misses later code files; Markdown can be test input | Codex | VALID (this repo's tests read SKILL.md files) | step 5: exclude by file type, only when no test file names `.md`; else no suggestion; tests |
| H7 | Interrupted proof leaves an unproven shard value | Codex | PARTIALLY VALID | the shard value is saved right before its parts run; the skill never commits, so the owner sees it in the `bootstrap.json` diff (13b) |
| H8 | Summary order vs `SKILL.md` Step 1 | Claude | VALID | 13a says the summary moves after the save |
| H9 | `git status` test cannot pass on an uncommitted test repo | Claude | VALID (`bootstrapRepo()` does not commit) | setup commits with a made-up author |
| H10 | CLI setup lacks `testScoped` (example is Vitest) | Claude | VALID (`bootstrap.example.json`) | setup sets both commands |
| H11 | Shell-character reason must match the `checkParams()` rule | Claude | VALID | step 3 reason uses the same expression; test with `>` |
| H12 | `lineState()` must count old slots | Claude | VALID (`apps/dashboard/core/test-line.mjs`) | step 7; Wiring row |
| H13 | 15-minute wait before the parts run; how a chat waits | Claude | VALID | `waitFree()` and `--line-free --wait`, run in the background; test |
| H14 | `gaps` of `--json` not in contracts.md | Claude | VALID | step 11 |
| H15 | Refuse the new modes with `--apply`, `--upgrade`, `--json`, `--status` | Claude | VALID | step 10 "one mode per call"; tests |
| H16 | Nits: `ls-files -z`, kept `pnpm exec` without lockfile, `npx`/`cross-env`/`yarn <name>`, `fullyParallel`, error fields, which values go back, unused TEST_FILE_RE | Claude | VALID | steps 2–4, 7, 13c; TEST_FILE_RE now used by step 5 |
| H17 | Measurements of other repos not verifiable | Codex | RAISED BEFORE (round 2, G14) | no change |

## Validation response

All blocking findings are valid and fixed in the plan, and the parent plan's lead-chat items ("machine is free", new "proof order") were updated to match. The owner decisions were not changed. No new owner question.
