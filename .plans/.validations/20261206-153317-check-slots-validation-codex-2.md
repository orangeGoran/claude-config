## Plan validation (codex): 20261206-153317-check-slots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decisions] The plan selects the slot location and count and moves both questions out of the parent’s open decisions, although the parent still reserves them for the owner — `.plans/20261206-114057-parallel-runs-parent.md:36`, `.plans/20261206-153317-check-slots.md:40` — implementing those choices would take open decisions — retain the questions until the owner answers them, and make dependent steps conditional on those answers.
- [Concurrency] A slot records only the first shard’s process group. If the wrapper is killed and that group exits while another shard still runs, a caller can reclaim the slot and start another suite — `.plans/20261206-153317-check-slots.md:66`, `.plans/20261206-153317-check-slots.md:142` — persist and check every shard group, including across wrapper death, and test that failure.
- [Concurrency] A wrapper can die after spawning a child but before `setGroup` records its PID. The lock then has `pgid: null` and is eligible for reclamation while the child runs — `.plans/20261206-153317-check-slots.md:66`, `.plans/20261206-153317-check-slots.md:67`, `.plans/20261206-153317-check-slots.md:142` — define a launch protocol that closes this window and test termination during launch.
- [Concurrency] Stale reclaim-lock recovery renames a directory based on an earlier age check. Another caller can replace that directory before the rename, so the recovery can remove a fresh caller’s lock; the original holder can also remove a replacement in its `finally` — `.plans/20261206-153317-check-slots.md:68`, `.plans/20261206-153317-check-slots.md:141` — use an ownership-safe reclaim protocol and test competing stale recovery and replacement.
- [Dependencies] The plan assumes changes from both #54 and #55, but its only wait condition is for #55 — `.plans/20261206-153317-check-slots.md:7`, `.plans/20261206-153317-check-slots.md:33` — the dashboard can launch it before #54 lands, leaving the specified reference text and integration absent — add a wait for #54 or make the plan independently applicable without it.
- [Integration] The existing test skill’s scoped-test fallback runs the full row, but the plan’s background changes omit that fallback — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:72`, `.plans/20261206-153317-check-slots.md:148` — it can wait for a slot in a foreground call and hit the tool timeout — update that fallback and cover the rendered instruction in tests.

### Non-blocking concerns

- [Verification] The other project’s wrapper and the planned `scripts/test-cost.mjs` implementation were not verified in this review: the former is outside the repository and the latter is a future implementation — `.plans/20261206-153317-check-slots.md:78` — verify the process-group reference after its plan lands and keep the external wrapper’s behavior specified independently.
- [Fair share] A first suite retains its full core allocation when a second suite starts; the later suite receives half, so their combined allocation can exceed the core count — `.plans/20261206-153317-check-slots.md:23` — state this limitation and measure the resulting load.

### Edge cases the plan should address

- A wrapper dies during child launch or while any shard remains alive — a slot must not be reclaimed while its suite still runs.
- Two callers recover a stale reclaim lock while another acquires a replacement — only the current owner may remove it.
- A full-suite fallback waits longer than the foreground tool limit — the skill must wait for the background result.
- #55 merges before #54 — the plan must not launch against missing prerequisite changes.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-153317-check-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the parent’s slot-location and slot-count questions open until the owner answers them; make dependent implementation steps conditional on those answers, and do not move the questions to decisions yet. (evidence: .plans/20261206-114057-parallel-runs-parent.md:36; .plans/20261206-153317-check-slots.md:40)
2. Persist and check every shard process group across wrapper death, and test that a slot stays held while any shard group remains alive. (evidence: .plans/20261206-153317-check-slots.md:66, :142)
3. Define a child-launch protocol that prevents reclamation if the wrapper dies between spawn and recording the process group; add a test for that window. (evidence: .plans/20261206-153317-check-slots.md:66, :67, :142)
4. Make stale reclaim-lock recovery and release ownership-safe when a lock is replaced; test competing recovery and replacement. (evidence: .plans/20261206-153317-check-slots.md:68, :141)
5. Add a wait for the smart re-runs plan (#54), or remove the dependency on its changes so this plan can run when only #55 has merged. (evidence: .plans/20261206-153317-check-slots.md:7, :33)
6. Update skill-3-test’s scoped-test fallback to run the full row in the background and wait for its result; test the rendered instruction. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:72; .plans/20261206-153317-check-slots.md:148)

SHOULD FIX:
1. Verify the process-group reference after its prerequisite lands, and keep the external wrapper behavior specified without relying on access to that project. (evidence: .plans/20261206-153317-check-slots.md:78)
2. State that an already-running suite keeps its original worker allocation when another starts, and measure the resulting combined load. (evidence: .plans/20261206-153317-check-slots.md:23)

ADD THESE EDGE CASES:
- Wrapper death during child launch and while a non-first shard remains alive.
- Concurrent stale reclaim-lock recovery and acquisition of a replacement lock.
- A full-suite fallback waits beyond the foreground tool limit.
- #55 merges before #54.

Do not change anything the validation did not flag.
```