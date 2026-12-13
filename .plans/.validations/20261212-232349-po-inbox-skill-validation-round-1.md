# Validation round 1 — 20261212-232349-po-inbox-skill

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261212-232349-po-inbox-skill-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-232349-po-inbox-skill-validation-codex-1.md`
- Regressions: none (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | A search with no `repo:`/`org:` covers all public GitHub; the skill does not check the question author | VALID | New D1a: the PO names repos, an org or tickets, else the skill asks; D2: question only from OWNER, MEMBER, COLLABORATOR; tests |
| F2 | Codex (blocking) / Claude (should) | First-line-only answer test; no trust, unclear or ambiguity rules | VALID | D2: answer lines as the reader reads them (not quoted, not fenced, before `<!--`, no marker), unclear and may-not-count shown, never hidden |
| F3 | Codex (blocking) | Comment questions and for-information items searched only with a repo | VALID | D2: both transports in every flow (the scope is always there after D1a); named tickets read directly |
| F4 | Codex (blocking) / Claude (should) | A closed sub-issue with no answer is hidden | VALID | D2, D5: "Closed with no answer" group, answered the same way, no reopen |
| F5 | Codex (blocking) / Claude (should) | No trust check of the poster; no re-read; close after an unconfirmed post | VALID | New D3a: permission check and PO-logins warning; D4: re-read before each post, close only after a confirmed comment |
| F6 | Codex (blocking) | Unknown post outcome can double; failed close path | VALID | D4: read-back after an unclear post, never twice; failed-close line |
| F7 | Claude (should) | The PO's note can break the answer (`<!--`, "4K screens") | VALID | D3: note lines quoted with `> `, `<!--` refused |
| F8 | Claude (should) | "my open questions" is too generic a trigger | VALID | D6: triggers changed; test |
| F9 | Claude (should) | The in:comments search finds PRs | VALID | D2: `is:issue` on both searches |
| F10 | Claude (should) | Search may not index HTML comments | VALID | D2: direct read of named tickets as fallback; Harness constraints |
| F11 | Claude (should) | merge-parent is not a text-only skill | VALID | Reference: only its test is the pattern |
| F12 | Codex (should) | One grep for two files | VALID | How to verify: one grep per file |
| F13 | Codex (should) | Plan and Why promised but not shown | VALID | D5 and the Goal example show both |
| F14 | Codex (should) | Post-merge check should cover trust and recovery | VALID | Harness constraints |
| E1 | Codex (edge) | The same id on two transports or sub-issues | VALID | D2: one item, the lowest sub-issue |
| E2 | Codex (edge) | Incomplete reads and the cap | VALID | D2: "may be incomplete" line |

Found by one validator only: F1, F7–F11 (Claude); F3, F6, F12–F14, E1, E2 (Codex).

## Validation response

Applied every finding (D1a and D3a new; D2, D3, D4, D5, D6 rewritten; Goal; Context; Reference; Steps 1 and 3; Tests; Harness constraints; How to verify).
