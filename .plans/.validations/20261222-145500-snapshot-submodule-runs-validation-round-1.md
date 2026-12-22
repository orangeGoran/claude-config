# Validation round 1 — 20261222-145500-snapshot-submodule-runs

Validators: Claude ON (APPROVE WITH CHANGES), Codex ON (NEEDS REWORK).

| F# | Raised by | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | Tree mismatch, `error` and `other` keep the run local with no reason | VALID | Steps 13, 15, 17 and tests: offer again, or `no answer` |
| F2 | Codex, Claude (concern) | Blocking | `reserve()` needs `spec.snapshot`, so `snapshotOnly` alone could become a patch job | VALID | Step 5: `capsFit()` needs both keys; test |
| F3 | Claude | Should fix | Case `submodules` keeps a 2500 ms timer | VALID | Step 21, Unit tests |
| F4 | Claude | Should fix | Other assertions and the title of that test change | VALID | Unit tests |
| F5 | Claude | Should fix | `build()` and `offerUntil()` harness changes | VALID | Step 10 |
| F6 | Claude | Should fix | `no snapshot worker` covers more cases | VALID | Step 25 |
| F7 | Claude | Should fix | Stale text in contracts.md and checklist.md | VALID | Step 23, Affected files |
| F8 | Claude | Should fix | Steps too large | VALID | Steps split (20 to 27) |
| F9 | Codex | Should fix | New `subs` lines can pass the 1 MB limit | PARTIALLY VALID | One line of a fixed size for all submodules; a list over the limit is refused and the run stays local, never old code |
| F10 | Codex | Should fix | Parent item stays "written" | VALID | Step 26, Affected files |
| F11 | Claude | Edge case | Lost offer answer, then a submodule edit | VALID | Step 16, test |
| F12 | Claude | Edge case | Third end-to-end job needs its own pid | VALID | End-to-end tests |
| F13 | Claude | Edge case | Submodule path gone or a symlink | VALID | Unit tests |

Found by one validator only: F1, F3 to F8, F11 to F13 (Claude); F9, F10 (Codex).

Regressions from step a: none (first round).

## Validation response

Accepted and fixed: F1 to F8, F10 to F13.
Partially accepted: F9 (one fixed-size line in place of one line per submodule; no change of the limit).
Status: all blocking items resolved; ready for round 2.
