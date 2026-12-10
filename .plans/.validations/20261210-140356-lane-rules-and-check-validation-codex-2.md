## Plan validation (codex): 20261210-140356-lane-rules-and-check.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The version-file check does not implement the stated mode-change rule. Step 4 drops a version file when both entries are regular files with equal versionless content, but does not compare their modes. An executable-bit change can therefore be excluded from every rule and incorrectly pass as fast. The plan explicitly says mode-changed version files count — [.plans/20261210-140356-lane-rules-and-check.md:39](/Users/gorantubic/Workspace/claude-config/.plans/20261210-140356-lane-rules-and-check.md:39), [.plans/20261210-140356-lane-rules-and-check.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261210-140356-lane-rules-and-check.md:127) — compare the base and worktree modes before excluding the file, and test a mode-only change.
- [Contracts] The proposed glob conversion removes a leading `/` before deciding whether to add the any-depth prefix. Thus `/secret` becomes a basename glob and also matches `nested/secret`, contrary to the plan’s root-anchoring contract — [.plans/20261210-140356-lane-rules-and-check.md:43](/Users/gorantubic/Workspace/claude-config/.plans/20261210-140356-lane-rules-and-check.md:43), [.plans/20261210-140356-lane-rules-and-check.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261210-140356-lane-rules-and-check.md:125) — retain whether the glob was anchored and test a root-anchored basename.
- [Owner decision] The frontend defaults do not cover common API-client filenames such as `src/apiClient.ts`: the proposed API pattern matches only a path component named `api` or `api-client`. The parent requires the frontend defaults to cover the API client — [.plans/20261210-111918-fast-lane-parent.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111918-fast-lane-parent.md:26), [.plans/20261210-140356-lane-rules-and-check.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261210-140356-lane-rules-and-check.md:129) — include API-client filename forms and test them.

### Non-blocking concerns

- None identified.

### Edge cases the plan should address

- A version file whose content changes only in its version while its executable bit also changes — it must remain in the diff and fail R2 when it is a manifest.
- A root-anchored basename glob such as `/secret` — it must match `secret` but not `nested/secret`.
- API-client files named `apiClient.ts` and `api-client.ts` — the proposed frontend defaults should identify both as risky.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-140356-lane-rules-and-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Compare the base and worktree modes before excluding a version-only file; retain a mode-changed file for R2, and add a mode-change test. (evidence: .plans/20261210-140356-lane-rules-and-check.md:39 and :127)
2. Preserve root anchoring when converting protected-path globs: `/secret` must not receive the any-depth prefix. Add a test for a root-anchored basename. (evidence: .plans/20261210-140356-lane-rules-and-check.md:43 and :125)
3. Extend the frontend risky-path defaults to cover API-client filenames such as `apiClient.ts` and `api-client.ts`, and test them. (evidence: .plans/20261210-111918-fast-lane-parent.md:26; .plans/20261210-140356-lane-rules-and-check.md:129)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A version-only content change combined with an executable-bit change.
- `/secret` matches `secret` but not `nested/secret`.
- Frontend API-client filenames in camel case and kebab case.

Do not change anything the validation did not flag.
```