# Validation round 1: 20261212-222204-po-review-handoff

- Claude: ON (APPROVE WITH CHANGES, 1 blocking, 16 non-blocking)
- Codex: ON (NEEDS REWORK, 2 blocking, 3 non-blocking)
- Regressions: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | One non-collaborator login makes GitHub refuse the whole multi-login request (422) | VALID (docs/plans-dashboard.md "Groups and the checklist": trusted logins cover CONTRIBUTOR/NONE) | D5 + step 5: split into one POST per login after a 4xx; unit test; docs line |
| X-B1 | Codex | `requested_reviewers` does not prove no request was sent (review completed, lost answer, broken file) | VALID (GitHub drops a login after its review) | D4 rewritten: pending `posting` mark saved before the POST, an unanswered mark counts as sent (`unconfirmed`); broken file stops the step; tests |
| X-B2 | Codex | PR read failure / bad JSON path not defined (`ctx.gh()` gives `{ok,out}` / `{ok:false,output}`, routes/gh-lists.mjs `gh`) | VALID | `parsePrRead()`; error + retryAfter + event, no POST; tests |
| C-N1 | Claude | Broken file as "no records" weak | VALID (same as X-B1) | Deviation removed; stop as 3h-1 D11 |
| C-N2 | Claude | Error records outlive the PR | VALID | `prClosed` in step 5 (b) and on PR read state; hidden in `reviewsOf()` |
| C-N3 | Claude | No-PO record saved at each tick | VALID | save only on change; test checks the mtime |
| C-N4 | Claude | 4xx retried every 10 min forever | VALID | 4xx retried only when trusted logins change (`trusted`) |
| C-N5 | Claude | PR_READ_JQ lacks state | VALID | `state` added; not open → `prClosed`, no POST |
| C-N6 / X-N2 | both | Import cycle po-review ↔ sprint-issue | VALID | issue-sync calls `reviewSection()`, passes `reviewText` |
| C-N7 | Claude | New sprintIssueSync option has no default | VALID | `recordsOf` default `() => []`; 3h-1 tests listed in Breaking changes and How to verify |
| C-N8 | Claude | recordsOf / reviewsOf naming loose | VALID | both named in step 5 |
| C-N9 | Claude | `requested` described two ways | VALID | contract reworded |
| C-N10 | Claude | writeRunReport duplicates `report()` (watcher-helpers.mjs) | VALID | `report()` gets an optional extra text |
| C-N11 | Claude | Test overwrites pr-7.json used by other fake readers | VALID | merge keys into the file |
| C-N12 | Claude | `ck-sp-rv` has no CSS rule | VALID | use the existing `bad` class only |
| C-N13 | Claude | Event table exists (docs/plans-dashboard.md, event watcher section) | VALID | step 13 adds the row |
| C-N14 / X-N3 | both | Parent line says decided and open | VALID | parent line fixed (Open decisions: none) |
| C-N15 | Claude | sprintsState reads the file per sprint | VALID | read once per call (`load`) |
| C-N16 | Claude | Name 4b in Context | VALID | Context bullet |
| X-N1 | Codex | 3h-1 interfaces not verifiable before merge | VALID, no change | step 1 already checks each 3h-1 symbol and stops BLOCKED |

Only one validator: C-B1 and C-N2..N5, N7..N13, N15, N16 (Claude); X-B2 (Codex).

## Validation response

All 3 blocking findings accepted and applied to the plan. 17 non-blocking accepted (one with no change). 0 rejected. Parent plan line cleaned up (outside the plan file, the lead's own parent item).
