# Validation round 3: 20261130-140001-global-skills-version-and-evidence

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-3.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-3.md`
- Step a (diff of round 2 edits): Claude confirmed the round 2 edits agree across sections. Regressions: R1 below (the round 2 dry run case `c` could not pass)

## Regressions

- R1 (Claude blocking 2): case `c` expected "both description changes kept" for one JSON key changed on both sides; a correct skill stops there. Fixed: `c` makes a patch step and adds a new key; main adds another key at the same place; expected `1.5.1`.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Step 3 per-file loop runs the install before `package.json` is resolved; Step 3a per file | VALID (`skills/merge-parent/SKILL.md:50`) | Step 3 in four passes; Step 3a once |
| F2 | Codex (blocking) | Version file resolved specially before it is known; empty `VERSION_FILE` found too late | VALID | New Step 2a finds the version file before any conflict |
| F3 | Codex (blocking) | Keep case can write a missing value; first version; field added or removed | VALID | Keep writes only an existing value; never adds or deletes a field; first version kept |
| F4 | Codex (blocking) | Key from the first after picture only | VALID | Key from `body.md` (without marker) and every picture, in order |
| F5 | Claude | Re-run pushes a stopped merge commit without the check | VALID (`SKILL.md:44`) | Check before every push |
| F6 | Claude | Failures the merge did not cause block the push | VALID | Step 4 item 3 pattern: also fails on `HEAD^1` → report and push |
| F7 | Claude | `references/profile.md` last line names a real client project | VALID (AGENTS.md "Public repo") | Replace with a generic sentence; Affected files, Hard rules |
| F8 | Claude | Dry run does not cover the changelog check | VALID | Stated; order in the text test |
| F9 | Claude | Case `d` is a conflict-path stop only | VALID | Stated |
| F10 | Claude edge | Retaken pictures change the key after a resume | VALID | Resume reuses the saved files; named accepted limit |
| F11 | Claude edge | `--ff-only` retry fails after a local merge commit | VALID | Step 5 item 3: stop and show both commit lists |
| F12 | Codex edge | Matching comment whose read-back fails | VALID | Report the link and the failed check; no second post |
| F13 | Codex edge | `git show` of the parent's script fails for another reason | VALID | Only "does not exist" falls back; other errors stop |
| F14 | Codex | Plan 4 not built | RAISED BEFORE (round 1, F19) | None |
| F15 | Codex | Ajv skips hide tests | RAISED BEFORE (round 2, F13) | None |

Only Claude: F1, F5 to F11, R1. Only Codex: F2 to F4, F12, F13.

## Validation response

Accepted 13 findings and 1 regression, all applied. 2 raised before. No owner decision needed.
