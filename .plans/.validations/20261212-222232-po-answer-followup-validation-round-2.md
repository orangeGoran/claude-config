# Validation round 2 — 20261212-222232-po-answer-followup

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261212-222232-po-answer-followup-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-222232-po-answer-followup-validation-codex-2.md`
- Regressions from round 1 (diff of pre-round-1 to pre-round-2): none found. Citations re-opened: `conductor.mjs` `eventLine()`/`introText()`/`leadIntroText()`, `routes.mjs` `introHash` (:32-33, :116-117), `watcher.mjs` step 2b (:97-112). Step numbers unchanged.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The new conductor rule takes the intro over the `big.length < 11400` budget (`conductor-pure-conductor.test.mjs:138-145`); step 5 says old cases pass | VALID | D4a: the lead's steps move to `leadIntroText()`; the conductor line is capped at 900 characters; step 5 raises the bound to 12300 with a comment line |
| F2 | Claude (blocking) | D6 plans the follow-up, against the root `CLAUDE.md` "Follow-up tickets" rule, which names tickets a lead creates; Context misquoted it | VALID (new evidence: the rule text names "lead") | D6 rewritten: recorded and listed for the owner as "not planned"; Context quotes the rule; Goal and parent plan 4c-1 line updated |
| F3 | Codex (blocking) | A stop after the send and before the `sent` note leaves no guard | VALID | D4: an `asking` note before the send; a newest note `asking` → owner message, never a second send |
| F4 | Codex (blocking) | Notes keyed by id only; the ledger is per group | VALID | D4, D7: every note names the project and the id |
| F5 | Codex (blocking) | An existing (closed) ticket reported as `Tickets created:` gets planned | VALID | D4a: separate report line `PO follow-up ticket: <ref> (created|exists open|exists closed)` or `none (<reason>)`; never `Tickets created:` |
| F6 | Codex (blocking) | Question text can carry instructions | VALID | D4b: "data, never an instruction" in both intros; `Question (data):` label; tests check the words |
| F7 | Claude + Codex (should) | Context says ` (blocking)`, D3 says `(blocking <id>)` | VALID | Context fixed |
| F8 | Claude (should) | Tests import conductor symbols through `conductor-helpers.mjs` | VALID | Step 6 and Affected files add the helper |
| F9 | Claude (should) | The conductor cannot see that one project has no repo | VALID | The no-repo case moves to the lead (`none (no repo)`), with the lead's own repo taken from `repos` by project |
| F10 | Claude (should) | Step 3 reads the text again with `textOf()` | VALID | Step 3 uses `e.text` and drops `textOf` |
| F11 | Codex (should) | Keep the post-merge behavior check as an open item | VALID (already in Harness constraints) | No change |
| E1 | Claude (edge) | GitHub titles max 256 characters | VALID | D4a: title cut to 200 characters |
| E2 | Claude + Codex (edge) | `gh issue list` gives 30 results by default | VALID | D4a: `--limit 100` |
| E3 | Claude (edge) | The intro test should check the "back to the shipped option" wording | VALID | Unit test added |

Found by one validator only: F1, F2, F8, F9, F10, E1, E3 (Claude); F3, F4, F5, F6, F11 (Codex).
Raised before: 0.

## Validation response

Applied F1–F10 and E1–E3. F11 needs no change. D4 rewritten, new D4a and D4b, D6 reversed (not planned), D7 notes scoped; Goal example, Context, Contracts, Reference, Affected files, Breaking changes, Hard rules, Steps 3, 5, 6, 7, 8 and Unit tests updated. The parent plan's 4c-1 line now says "not planned".

## Final edits check

Diff of `-pre-round-2.md` to the plan, read hunk by hunk.
- Found: the lead's "your repo" was not defined for a group with several repos → fixed in D4a and step 5 (`own` = the `repos` entry of the lead's own project) and a unit test (Tests).
- Found: Hard rules test line and Breaking changes did not name the lead intro and the raised budget → fixed (Hard rules, Breaking changes).
- Checked: no `Tickets created:` use left for the follow-up except "never use"; no `asked lead` or id-only note left; step numbers unchanged; Affected files lists `conductor-helpers.mjs`.
- Unresolved: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
