## Plan validation (codex): 20261206-153220-dashboard-page-modules.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The proposed filename filter uses `/^[a-z0-9-]+\\.js$/` as a JavaScript regex literal. It does not match `insights-math.js`, so the server registers no route for the imported module and the page cannot start. — `.plans/20261206-153220-dashboard-page-modules.md:106`, `.plans/20261206-153220-dashboard-page-modules.md:110` — Use `\.` in the regex literal and retain the HTTP test for the module.
- [Tests] The plan moves all 15 `insMath()` tests into the new standalone test file, but some also fetch the page and inspect page code. The hue test uses `get()` and `pageBlock()`, which the new file is not instructed to provide; it also needs the served JavaScript rather than the HTML shell. — `.plans/20261206-153220-dashboard-page-modules.md:113`, `apps/dashboard/test/dashboard.test.mjs:3952` — Split page integration assertions into the dashboard test and move only the pure assertions, or explicitly provide and update their harness.
- [Tests] The prescribed text test forbids `document` and `localStorage`, while the prescribed module header itself contains both words and the copied block has a `localStorage` documentation comment. The test therefore fails even for the intended pure implementation. — `.plans/20261206-153220-dashboard-page-modules.md:102`, `.plans/20261206-153220-dashboard-page-modules.md:133`, `apps/dashboard/page/app.js:6549` — Check executable references rather than raw words, or otherwise exclude comments.

### Non-blocking concerns

- [References] The route table and router do not yet exist in this checkout. Their integration matches the prerequisite plan’s proposed handler shape, but it cannot be verified against the merged implementation until that plan lands. — `.plans/20261205-210714-dashboard-route-table.md:91` — Recheck the merged route table before implementation.

### Edge cases the plan should address

- A copied math test that also inspects the page must keep its integration assertions and use the correct served source.
- Comments naming browser globals must not make a pure module fail its purity check.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-153220-dashboard-page-modules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the PAGE_MODULES JavaScript regex literal to use \. for the filename dot, so insights-math.js is registered and served. Keep the HTTP test that proves the import is served. (evidence: .plans/20261206-153220-dashboard-page-modules.md:106 and :110)
2. Split the tests that call insMath() but also inspect page source: keep their page integration assertions in dashboard.test.mjs and move the pure assertions, or explicitly provide and update their harness in the new test file. Ensure page-code assertions read /app.js. (evidence: .plans/20261206-153220-dashboard-page-modules.md:113; apps/dashboard/test/dashboard.test.mjs:3952)
3. Change the purity test to check executable references or exclude comments, since the specified header and copied documentation contain the words document and localStorage. (evidence: .plans/20261206-153220-dashboard-page-modules.md:102 and :133; apps/dashboard/page/app.js:6549)

SHOULD FIX:
1. Require a recheck of the merged route-table implementation before adding module routes, since it is not present in the current checkout. (evidence: .plans/20261205-210714-dashboard-route-table.md:91)

ADD THESE EDGE CASES:
- Preserve page integration assertions in math tests that also inspect page source.
- Do not reject comments that name browser globals in a pure module.

Do not change anything the validation did not flag.
```