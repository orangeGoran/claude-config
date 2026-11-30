## Plan validation (codex): 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data integrity] A keep case can select a version that does not exist, but the plan says to write that value into the version file and lock fields. For example, when the branch and parent both have no version, the first keep rule selects the parent’s missing value. The plan also directs an edit of a quoted value even when the file or field is absent. — [.plans/20261130-140001-global-skills-version-and-evidence.md:47](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:47), [.plans/20261130-140001-global-skills-version-and-evidence.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:112) — This can create an invalid version or overwrite a valid merge result. Define absent-value and absent-file behavior explicitly, preserve deletions and additions, and add cases for both sides missing and a branch adding its first version.

- [Duplicate side effects] The deduplication key hashes only the first “after” picture, although a comment can contain up to three pairs. A changed second picture, a changed “before” picture, or changed captions can retain the same key. — [.plans/20261130-140001-global-skills-version-and-evidence.md:57](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:57), [skills/browser-usability-test/SKILL.md:163](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/SKILL.md:163) — The skill can treat new evidence as already posted and omit it. Derive a stable key from the complete ordered evidence set and relevant comment content, and specify what happens if a matching comment fails read-back verification.

- [Integration shape] The conflict instructions require the skill to identify and resolve the version file before Step 3a discovers which file is the version file. An empty `VERSION_FILE` is also discovered only after that special resolution. — [.plans/20261130-140001-global-skills-version-and-evidence.md:111](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:111), [.plans/20261130-140001-global-skills-version-and-evidence.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:112) — A conflict can be resolved with the special rule before the skill knows whether that rule applies. Discover and validate the version-file configuration before resolving conflicts; when it is empty, use the normal conflict rules.

### Non-blocking concerns

- [Verification] The reference watcher implementation is planned but not built, so parity with its final implementation is not verified. Compare it when it lands. — [.plans/20261130-140001-global-skills-version-and-evidence.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:34)
- [Verification] Schema and CLI tests can all skip when the skill’s packages are absent. Require a run with those packages available before claiming those behaviors were verified. — [.plans/20261130-140001-global-skills-version-and-evidence.md:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140001-global-skills-version-and-evidence.md:132)

### Edge cases the plan should address

- A matching evidence comment exists but its attachments are incomplete or its read-back fails — the skill needs a clear recovery path without silently claiming success or posting twice.
- Reading the parent’s changelog script fails for a reason other than the file being absent — distinguish an operational failure from the documented fallback to root `package.json`.
- The parent adds or deletes a version field while the branch has no version step — preserve the intended merge result without inventing a field.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how keep cases handle a missing version field or file. Preserve additions and deletions without writing a missing value, and add cases for both sides missing and a branch adding its first version. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:47 and :112)
2. Derive the evidence deduplication key from the complete ordered set of pictures and relevant comment content. Specify recovery when a matching comment fails read-back verification. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:57; skills/browser-usability-test/SKILL.md:163)
3. Discover and validate VERSION_FILE before conflict resolution. Apply normal conflict rules when VERSION_FILE is empty, and only apply the special version rule after identifying the configured file. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:111-112)

SHOULD FIX:
1. Compare the version behavior with the watcher implementation when it lands; it is currently only planned. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:34)
2. Require verification with the browser skill's packages available before claiming the schema and CLI cases passed. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:132)

ADD THESE EDGE CASES:
- A matching evidence comment exists but its attachments are incomplete or read-back fails.
- Reading the parent’s changelog script fails for a reason other than the file being absent.
- The parent adds or deletes a version field while the branch has no version step.

Do not change anything the validation did not flag.
```