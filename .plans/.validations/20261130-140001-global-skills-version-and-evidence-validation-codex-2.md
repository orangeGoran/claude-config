## Plan validation (codex): 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The proposed marker identifies uncommitted evidence only as `working tree`, and identifies committed evidence only by a short hash. Distinct runs or changes on the same ticket can therefore match an earlier comment and silently skip new evidence. The lookup also uses `contains`, so a short hash can match a longer marker. The plan does not say to stop if the comment lookup fails. — [.plans/20261130-140001-global-skills-version-and-evidence.md:56](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:56), [skills/browser-usability-test/SKILL.md:161](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/SKILL.md:161) — Define an exact, stable identifier for the evidence being posted, including uncommitted changes, use an exact marker match, and stop posting when the lookup cannot be completed. Specify how concurrent runs avoid posting twice.
- [Integration shape] The plan directs a clean merge to Step 3a, but places Step 3a before Step 3’s conflict-marker check. It does not say how the clean path continues without running conflict-only instructions, or how a conflict path resumes after Step 3a. — [.plans/20261130-140001-global-skills-version-and-evidence.md:108](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:108), [skills/merge-parent/SKILL.md:48](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/SKILL.md:48) — Specify the complete control flow for clean merges and conflict merges through the marker check and Step 4.
- [Verification] The only behavioral merge check invokes the live `/merge-parent` skill, whose existing final step pushes, and expects the agent to construct and use a scratch repository. The plan supplies no executable harness or assertions, while its automated merge tests check only text and examples. They cannot detect a wrong version edit, a damaged lockfile, or an incorrect merge flow. — [.plans/20261130-140001-global-skills-version-and-evidence.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:129), [skills/merge-parent/SKILL.md:71](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/SKILL.md:71) — Add a reproducible isolated verification with explicit, failing assertions for the merge commit, version and lock fields, and cover a real conflict and a stop case. Keep its remote local.

### Non-blocking concerns

- [Docs] The README introduction still says the skill asks before every upload, but the plan updates only its scripts table. — [skills/browser-usability-test/README.md:3](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/README.md:3) — Update the introduction to describe the opt-in automatic behavior.
- [Reference] The plan treats the watcher implementation as a reference, but it is itself a plan and has not landed. Its behavior cannot yet be verified against implementation. — [.plans/20261130-140001-global-skills-version-and-evidence.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:34) — Identify it as a planned reference and reconcile the two implementations when it lands.
- [Verification] The profile read/write tests are skipped when Ajv is absent, so a fresh worktree can report a passing suite without exercising the schema or CLI changes. — [.plans/20261130-140001-global-skills-version-and-evidence.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:125) — Require one verification run with the existing skill dependencies installed and report any skips.

### Edge cases the plan should address

- Two runs posting evidence for the same ticket at the same time — a read-before-post alone does not prevent both from posting.
- A failed or incomplete paginated comment lookup — treating it as no match can duplicate a public comment.
- Two different uncommitted changes, or two evidence sets for the same commit and ticket — they must not suppress each other.
- A clean merge and a conflict merge — both must reach the checks and commit exactly once.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define an exact, stable evidence identifier that distinguishes different evidence sets, including uncommitted changes. Match the complete marker, stop if the paginated comment lookup fails, and specify how concurrent runs avoid duplicate posts. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:56; skills/browser-usability-test/SKILL.md:161)
2. Specify the complete control flow from both clean and conflicted merges through Step 3a, the applicable marker checks, and Step 4. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:108; skills/merge-parent/SKILL.md:48)
3. Add reproducible isolated merge verification with explicit failing assertions for the merge commit, package version and lock fields, including a real conflict and a stop case. Keep its remote local. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:129; skills/merge-parent/SKILL.md:71)

SHOULD FIX:
1. Update the browser-test README introduction to describe the opt-in automatic upload behavior. (evidence: skills/browser-usability-test/README.md:3)
2. Identify the watcher as a planned reference and require reconciliation when its implementation lands. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:34)
3. Require a verification run with the skill's existing dependencies installed and report any skipped profile tests. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:125)

ADD THESE EDGE CASES:
- Concurrent evidence posts to the same ticket.
- Failed or incomplete paginated comment lookup.
- Different uncommitted changes or evidence sets for the same commit and ticket.
- Clean and conflict merges both reaching checks and committing exactly once.

Do not change anything the validation did not flag.
```