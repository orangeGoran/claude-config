# Validation round 2 — 20261212-224014-po-blocking-questions

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261212-224014-po-blocking-questions-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-224014-po-blocking-questions-validation-codex-2.md`
- Regressions from round 1 (diff pre-round-1 → pre-round-2): one, raised by Claude as its blocking item: the "A failed create" test contradicted D4a rule 2 (REGRESSION, fixed below as F5). Step numbers: step 7a was added; no `step <n>` reference points at a moved step.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) / Claude (should) | `ask-po.json` is shared by all plans of a project; two calls can overwrite each other | VALID | D4a: one file per plan, `ask-po-<slug>.json`; the per-plan busy set serializes its writes; test with two plans at once |
| F2 | Codex (blocking) | After the owner deletes a not-linked issue, the record stays and the plan is stuck | VALID | D4a: `dash ask-po … --forget q<n>` (owner-approved) removes one record; tests |
| F3 | Codex (blocking) | A bad pending file reads as empty | VALID | D4a: unreadable or not an object → 409 (fail closed); test |
| F4 | Codex (blocking) | The 10-minute retry after no search hit can duplicate | VALID | D4a: no retry by time; no hit → stop and owner; test with a one-day-old record |
| F5 | Claude (blocking, REGRESSION) | The "A failed create" case cannot pass: Q1 has a url and no hit | VALID | The test writes the Q1 sub-issue row after the first call; uses `--forget q2` |
| F6 | Claude (should) | D6a passes a plan on any git failure | VALID | Only "path not on origin" counts as no questions; other failures hold |
| F7 | Claude (should) | gh not installed / not logged in keep a record | VALID | D4a: no-request failures drop the record; test |
| F8 | Claude (should) | Search output not defined; extra-gh must print `{}` by default | VALID | D4a: not a JSON array → failed search; test harness note |
| F9 | Claude (should) | Missing `poQuestions` import in the conductor test | VALID | Step 2 |
| F10 | Claude (should) | "One sub-issue read" fragile; multi-line body breaks `calls.log` | VALID | "At least one read before the first create"; bodies from `extra-calls.jsonl` |
| F11 | Claude (should) | No NEEDS check for `ASK_PO_NEEDS` | VALID | New `routes-ask-po.test.mjs` mirrors `routes-dash-push.test.mjs` |
| F12 | Claude (should) | `routes-watcher.test.mjs` checks `WATCHER_NEEDS`; not run | VALID | Step 7 and How to verify |
| F13 | Claude (should) | `wc -l` has no allow rule | VALID | Step 9 no longer runs it |
| F14 | Claude (should) | The conductor question line still sends PO facts to the owner | VALID | D9 and step 2: "only the owner knows"; test |
| F15 | Codex (should) | 4b/4c-1 symbols not in the tree | RAISED BEFORE (round 1, F14) | No change |

Found by one validator only: F2, F3, F4 (Codex); F5–F14 (Claude).
Raised before: 1.

## Validation response

Applied F1–F14 (D4a rewritten, D6a, D9; Contracts; Affected files; Steps 2, 4, 7, 8, 9; Tests; How to verify).

## Final edits check

Diff of `-pre-round-2.md` to the plan, read hunk by hunk.
- Checked: no `ask-po.json` (shared name) or 10-minute rule left; every stop text in Contracts matches D4a; `--forget` is in D4a, D9, Contracts, step 4, step 8 and Tests; `gitRaw()` fields checked in `server.mjs` (`{ ok, code, out, err }`) and written into step 7; Affected files lists `routes-ask-po.test.mjs`; How to verify runs `routes-watcher.test.mjs` and `routes-ask-po.test.mjs`.
- Fixed in this check: the "Posts the questions" test still said "one sub-issue read" (Tests); the D10 line count now says how it was measured (D10).
- Unresolved: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
