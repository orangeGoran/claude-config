# Plan: Page modules — the markdown renderer

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md
- **Tickets**: orangegoran/claude-config#64
- **Sprint**: dashboard-split
- **Waits for**: claude-config plan 20261206-153220-dashboard-page-modules merged

## Goal

The tiny markdown renderer of the page (`inline()`, `prImgSrc()`, `md()`, `mdLive()`, the `// --- tiny markdown renderer …` block of `apps/dashboard/page/app.js`) moves into its own browser module `page/js/markdown.js`, with its own unit test file. The two mutable page values that it reads (`CUR_ISSUES`, `CUR_PR_IMG`) become the two fields of one exported state object (`mdState.issues`, `mdState.prImg`), because an importing module cannot assign an imported `let`. The two text helpers that it needs (`esc`, `BT`) move into a second small module `page/js/text.js`, because a module cannot import from `app.js` (`app.js` touches `document` at its top level, and the import would be circular).

This is plan 5 of the parent plan "Split the dashboard monolith" (the first group of the other page sections: the markdown renderer). The user sees no change. The later groups (plan 6 the drawers, plan 7 the chat panel, plan 8 the PR tabs, plan 9 settings and the setup guide, plan 10 the rename of `app.js`) are separate plans, listed in the parent plan as `not written yet`.

## Example, end to end

1. Today the owner opens a plan on `/dashboard`. `app.js` draws the plan text with `md(planCache[p.key])`, and `inline()` links `#62` to the issues address in `CUR_ISSUES`, a `let` at the top of `app.js`.
2. After this plan, `app.js` starts with `import { mdState, inline, md, mdLive } from './js/markdown.js';`. The browser loads `/js/markdown.js`, which loads `/js/text.js` (served by the `/js/<file>` rows of plan 4, no server change).
3. `renderDetail()` sets `mdState.issues = p.issuesUrl || ''` (the old `CUR_ISSUES = p.issuesUrl || ''`), and `inline()` in the module reads `mdState.issues`. The link `#62` is the same as before.
4. A unit test imports `md` from `page/js/markdown.js` and runs it in Node, with no text cut out of `app.js`.

## Context

- Parent plan sections: Goal, Decisions taken by the owner (1A: plain browser modules, no framework, no build step, no npm dependency; one area at a time), Plans in order (item 4, item 5 — this plan, items 6 to 10 — not written yet), Answered decisions (Plan 4: one request per module).
- Plan 4 (`.plans/20261206-153220-dashboard-page-modules.md`), which this plan builds on: the page loads `/app.js` as a module; the server serves each file of `page/js/` whose name matches `^[a-z0-9-]+\.js$` at `/js/<file>`, read once at startup; `test/dashboard.test.mjs` gets `pageText()` (the shell plus `/app.js`) and `import * as insM from '../page/js/insights-math.js'`; `apps/dashboard/AGENTS.md` gets the rules "A page section is a module in `page/js/`" and "A harness that cuts code out of `app.js` declares every global it reads".
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: UI library (after the page split, plans 5 to 10); the order of plans 6 to 10.

## Decisions taken for the owner

- **The state of the renderer is one exported object, `mdState = { issues: '', prImg: null }`.** The parent plan asks for "a state object for `CUR_ISSUES` and `CUR_PR_IMG`". An imported binding is read-only in the importer, so `app.js` writes `mdState.issues` and `mdState.prImg`. The keep-and-restore pattern of `app.js` (`const keep = CUR_ISSUES; CUR_ISSUES = …; try { … } finally { CUR_ISSUES = keep; }`) stays the same in shape, with `mdState.issues` in place of `CUR_ISSUES`, so no behaviour changes. Not chosen: setter functions (`setIssues()`, `withIssues(v, fn)`): more new code and a new pattern for the same result.
- **`esc` and `BT` move to `page/js/text.js`; `escA` stays in `app.js`.** The renderer needs `esc` and `BT`, and a module cannot import from `app.js`. `escA` (`const escA = (x) => esc(x).replace(…)`, in the `// --- settings panel` area) is not used by the renderer; it stays, so the harnesses that pick `^const escA = ` from `app.js` keep working with no change. A later plan can move `escA` next to `esc`.
- **The harnesses take `esc` and `BT` from the import, as source text.** Test harnesses build a `new Function` from lines cut out of `app.js`: in `test/dashboard.test.mjs`, 15 lines with a `pick(/^const esc = .*$/m)` or `pick(/^const BT = .*$/m)`, plus three other forms (the `line('const BT =')` / `line('const esc =')` of "an answer still arriving…", `pageBlock(page, 'const esc = ', '\n')` of "the Fleet drawer…", `src.match(/^const esc = .*$/m)` of "the chat's session tabs"); in `test/watch.test.mjs`, 2 (`grep -nE "const (esc|BT) = |'const (esc|BT) ='" apps/dashboard/test/dashboard.test.mjs apps/dashboard/test/watch.test.mjs`, then drop the lines that declare a local stub). They get the same text from the module: `'const esc = ' + textM.esc + ';'` (a function's `toString()` is its source) and `'const BT = ' + JSON.stringify(textM.BT) + ';'`. So each harness still runs the real `esc` of the page, with one line changed. This works only while `esc` reads no other name of its module; the unit tests check that.
- **The pure renderer tests move to `test/markdown.test.mjs`; the tests of other sections that use the renderer stay.** As plan 4 did for the insights math: a test that reads no other text of `app.js` moves and imports the module; a test that cuts other functions out of `app.js` (chat issues, checklist, sprint card, PR body sections) stays in `test/dashboard.test.mjs` and gets `inline`, `md` and `mdState` from the import as parameters of its `new Function`.
- **The module state is reset by each test that uses it.** `mdState` is one object per Node process. Each test or harness that reads or writes it sets `mdState.issues = ''` and `mdState.prImg = null` at its start; a test that writes `mdState` itself also puts both back in a `finally` (page functions that change it put it back themselves). So a failed assert never leaks a value into a later test, and the order of the tests does not change a result.
- **The module files keep the text of the block unchanged**, apart from `export`, the state field names, the header comment and one ASD-STE100 doc comment above each exported function that has none today (`inline`, `md`, `mdLive`; `prImgSrc` has one), as the root `AGENTS.md` code rules ask for public functions. The comment "four backslashes: this page is a template literal" in `md()` is not true today; it changes to say that the regex is built from a string, so `\\s` gives `\s`. No regex changes.

## Hard rules

- **Restart after dashboard changes:** the plan changes `page/app.js` and adds `page/js/markdown.js` and `page/js/text.js`. The run works in a worktree, so it does not restart; the run report lists under Open items: "after the merge and `git pull`: run `pgrep -fl chat-relay.mjs`; run `npm run restart` only when it shows that the live chats run under the relay; then reload the page". The changelog entry says the same.
- **No npm dependencies:** plain browser modules (`import`/`export`) only; no bundler, no build step; `package.json` does not change.
- **Public repo: no private data:** the new files hold code and made-up test values only (`acme-web`, `example/acme-api`, as the existing tests use).
- **Global rules affect every project:** not touched; no change to the root `CLAUDE.md`, `skills/` or the bootstrap templates.
- **Never stop processes by name:** the tests use the existing `start()` / `stop()` helpers of `test/dashboard.test.mjs`; the browser test stops its test dashboards by their PID.
- **Tests for logic changes:** new `apps/dashboard/test/markdown.test.mjs` (the moved renderer tests, now importing the module, and checks of the module shape); the harnesses of `test/dashboard.test.mjs` and `test/watch.test.mjs` that read `esc`, `BT` or the renderer take them from the import.
- **Docs: current state only:** `apps/dashboard/AGENTS.md` (the harness rule example), the header comments of `apps/dashboard/pr-images.mjs` and `apps/dashboard/test/pr-image-cases.mjs` that name the page twin, `docs/roadmap.md` (the parent plan line), in ASD-STE100, current state only.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/js/markdown.js`, `/js/text.js` | GET | No new row and no new code: plan 4's `/js/<file>` rows serve each file of `page/js/` at startup, with plan 4's access (local only, same-origin only, as `/`). |

## Contracts

None. The project has no shared contract source. The `window.dashboard` hooks (`apps/plans-mac/AGENTS.md`) do not change. No endpoint changes: the new files are served by the `/js/<file>` rows that plan 4 builds from the folder at startup.

## Reference implementation

- Closest existing pattern: plan 4, `.plans/20261206-153220-dashboard-page-modules.md` (the insights math block of `app.js` → `page/js/insights-math.js`, with `test/insights-math.test.mjs`). That plan is not merged yet; this plan waits for it, and step 1 opens the merged files and mirrors them.
- Files read end to end: the `// --- tiny markdown renderer` block of `apps/dashboard/page/app.js` (from `function inline(` to `// --- rendering ---`); the top of `app.js` (lines 1–80: `BT`, `CUR_ISSUES`, `CUR_PR_IMG`, `esc`); every line of `app.js` that names `CUR_ISSUES` or `CUR_PR_IMG` (`grep -nE "CUR_ISSUES|CUR_PR_IMG" apps/dashboard/page/app.js`); plan 4; the tests "an answer still arriving shows as Markdown…", "a link in Markdown cannot leave its href…", "a bare #123 in the conductor chat…", the `prPage()` helper and the three tests after it ("the PR picture allow rule…", "inline() shows PR pictures…", "a fence or a kept part never lands in an attribute…"), and the harness of "checklistHtml shows what needs you first… and keeps CUR_ISSUES" in `test/dashboard.test.mjs`; the harnesses of `test/watch.test.mjs` (`autoChips()`, `laneRowHtml()`); the header of `test/plan-tree.test.mjs`; `apps/dashboard/pr-images.mjs` (header).
- Mirror:
  - the insights math block → `page/js/insights-math.js` (plan 4) → the renderer block → `page/js/markdown.js`.
  - `import { … } from './js/insights-math.js';` at the top of `app.js` → `import { BT, esc } from './js/text.js';` and `import { mdState, inline, md, mdLive } from './js/markdown.js';`.
  - `test/insights-math.test.mjs` (`import * as insM`) → `test/markdown.test.mjs` (`import * as mdM from '../page/js/markdown.js'`).
  - plan 4's "the names that `app.js` uses are in its import line" unit test → the same test for `markdown.js` and `text.js`.
- Deviations:
  - A second module, `text.js` — the renderer needs `esc` and `BT`, and a module cannot import from `app.js`.
  - `markdown.js` has an `import` (of `./text.js`); plan 4's `insights-math.js` has none — the purity check of this plan allows that one relative import and no other.
  - Mutable state through an exported object — plan 4 moved only pure code; the parent plan asks for a state object here.

## Affected files

- `apps/dashboard/page/js/text.js` — new: `export const BT = …` and `export const esc = …`, the two lines of `app.js` unchanged apart from `export`, with a header comment.
- `apps/dashboard/page/js/markdown.js` — new: `import { BT, esc } from './text.js';`, `export const mdState = { issues: '', prImg: null };`, and the renderer block of `app.js` with `export` before `function inline`, `function prImgSrc`, `function md` and `function mdLive`; `CUR_ISSUES` → `mdState.issues`, `CUR_PR_IMG` → `mdState.prImg`.
- `apps/dashboard/page/app.js` — modified: the renderer block, `const BT = …`, `const esc = …`, `let CUR_ISSUES = …` and `let CUR_PR_IMG = …` are gone; two `import` lines at the top; each `CUR_ISSUES` → `mdState.issues` and each `CUR_PR_IMG` → `mdState.prImg` (code and comments).
- `apps/dashboard/pr-images.mjs` — modified: the header comment names `prImgSrc()` in `page/js/markdown.js`.
- `apps/dashboard/test/pr-image-cases.mjs` — modified: the header comment names `prImgSrc()` in `page/js/markdown.js` and `markdown.test.mjs` as the test that compares the page rule.
- `apps/dashboard/test/markdown.test.mjs` — new: the moved renderer tests and the module checks.
- `apps/dashboard/test/dashboard.test.mjs` — modified: the five moved tests are gone, and the `prImageTarget` and `PR_IMAGE_CASES` imports with them (no other user); the escA attribute test also scans `page/js/*.js`; `import * as textM from '../page/js/text.js';` and `import * as mdM from '../page/js/markdown.js';` at the top; the harnesses that read `esc`, `BT`, `inline`, `md`, `CUR_ISSUES` or `CUR_PR_IMG` take them from the imports; the source assert of "a bare #123 in the conductor chat…" names `mdState.issues`.
- `apps/dashboard/test/watch.test.mjs` — modified: the two harnesses that pick `^const esc = ` take it from `import * as textM from '../page/js/text.js';`.
- `apps/dashboard/AGENTS.md` — modified: the example of the rule "A harness that cuts code out of `app.js` declares every global it reads" (written by plan 4) names `mdState`, not `let CUR_PR_IMG = null;`.
- `docs/roadmap.md` — modified: the "Split the dashboard monolith" line names this plan.
- `changelog.d/20261206-dashboard-page-markdown.yaml` — new: internal entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `BT`, `esc` | `apps/dashboard/page/js/text.js` | named exports | `page/js/markdown.js` (`./text.js`), `page/app.js` (`./js/text.js`), `test/markdown.test.mjs`, `test/dashboard.test.mjs` and `test/watch.test.mjs` (`import * as textM from '../page/js/text.js'`) | none: the `/js/<file>` rows of plan 4 serve each file of `page/js/` at startup |
| `mdState`, `inline`, `prImgSrc`, `md`, `mdLive` | `apps/dashboard/page/js/markdown.js` | named exports | `page/app.js` (`mdState`, `inline`, `md`, `mdLive`; `prImgSrc` is used only inside the module), `test/markdown.test.mjs` and `test/dashboard.test.mjs` (`import * as mdM`) | none, as above |

The browser resolves `./text.js` in `/js/markdown.js` to `/js/text.js`; plan 4's end-to-end case "every relative import of `app.js` and of each `page/js/*.js` file resolves to a path that the server answers with 200" covers it with no new code.

## Breaking changes

- **The text of `app.js`** loses the renderer block and the `BT`, `esc`, `CUR_ISSUES` and `CUR_PR_IMG` lines. Consumers (found with `grep -rnE "function inline|function md|CUR_ISSUES|CUR_PR_IMG|const (esc|BT) ?=" apps/dashboard/test apps/plans-mac/test test`; `const (esc|BT) ?=` also finds the `line('const BT =')` form; `function md` with no paren also finds the escaped `function md\(src, breaks\)` pick of "checklistHtml shows the owner ask…"): the harnesses of `test/dashboard.test.mjs` and `test/watch.test.mjs` listed in steps 6–8. `test/pr-update.test.mjs` and `apps/plans-mac/test/build.test.mjs` do not read these names (same grep, no hit).
- **`esc` and `BT` are no longer top-level names of `app.js`**; the import line declares them, so every use in `app.js` keeps working.
- No server, endpoint or Shipyard change.

## Steps

1. Open the merged state of plan 4 on the base branch: the top of `apps/dashboard/page/app.js` (its `import` line), `apps/dashboard/page/js/insights-math.js`, `apps/dashboard/test/insights-math.test.mjs`, the top of `apps/dashboard/test/dashboard.test.mjs` (`insM`, `pageText()`) and the two rules plan 4 wrote in `apps/dashboard/AGENTS.md`. Mirror their form (header comment, import style, test file header). Also open plan 4's end-to-end case "every relative import … resolves": it must resolve an import of a file in `page/js/` relative to that file (`./text.js` in `/js/markdown.js` → `/js/text.js`), not relative to `/`. When it does not, step 7 changes that case so it does. Run `node --test apps/dashboard/test/insights-math.test.mjs` to see the base pass.
2. Create `apps/dashboard/page/js/text.js`: a header comment ("Text helpers of the page: `BT` (a backtick) and `esc()` (escapes `&`, `<`, `>` for HTML text). `page/app.js`, `page/js/markdown.js` and the tests import them."), then the `const BT = …` and `const esc = …` lines of `app.js`, each with `export` in front and otherwise unchanged, except the comment of `BT`: "backtick, kept out of this template literal" is not true today and becomes "a backtick, so a regex of the renderer can name it inside a string". Run `node --check apps/dashboard/page/js/text.js`.
3. Create `apps/dashboard/page/js/markdown.js`: a header comment (the tiny markdown renderer of the page: headings, lists, tables, fences, links, `#issues`, PR pictures; `mdState.issues` is the issues address or a function `(number, text before it)`, `mdState.prImg` is `{ project, number, repo }` while a PR body is drawn; a caller that changes a field puts the old value back), then `import { BT, esc } from './text.js';`, then `export const mdState = { issues: '', prImg: null };`, then the text of `app.js` from `function inline(s) {` up to the line before `// --- rendering ---`, with `export ` before `function inline`, `function prImgSrc`, `function md` and `function mdLive`. Above `inline`, `md` and `mdLive` add a `/** … */` doc comment in ASD-STE100 (what it gives, what it reads: `inline(s)` gives the HTML of one line and reads `mdState`; `md(src, breaks)` gives the HTML of a Markdown text, `breaks` true keeps single line breaks and the `<details>` folds; `mdLive(src)` gives the HTML of an answer that is still arriving, with its open marks closed); the line comments above `md` and `mdLive` go into those doc comments. In that text, change each `CUR_ISSUES` to `mdState.issues` and each `CUR_PR_IMG` to `mdState.prImg` (code and comments), and change the comment "four backslashes: this page is a template literal, and the regex needs \s, not s" to "the regex is built from a string: '\\s' gives \s". Run `node --check apps/dashboard/page/js/markdown.js`.
4. In `apps/dashboard/page/app.js`:
   - Delete the lines from `// --- tiny markdown renderer (headings, lists, tables, fences, links, #issues) ---` to the line before `// --- rendering ---`.
   - Delete the lines `const BT = String.fromCharCode(96); …`, `let CUR_ISSUES = '';`, `let CUR_PR_IMG = null; …` and `const esc = (x) => …`.
   - Below plan 4's `import … from './js/insights-math.js';` line, add `import { BT, esc } from './js/text.js';` and `import { mdState, inline, md, mdLive } from './js/markdown.js';`.
   - Change each remaining `CUR_ISSUES` to `mdState.issues` and each `CUR_PR_IMG` to `mdState.prImg`, in code and comments (`grep -nE "CUR_ISSUES|CUR_PR_IMG" apps/dashboard/page/app.js` gives no line after this step). A line `const keep = CUR_ISSUES; CUR_ISSUES = x;` becomes `const keep = mdState.issues; mdState.issues = x;`.
   Run `node --check apps/dashboard/page/app.js`.
5. In `apps/dashboard/pr-images.mjs`, change the header comment "The page has a twin of the allow rule, prImgSrc() in page/app.js" to name `page/js/markdown.js`. In `apps/dashboard/test/pr-image-cases.mjs`, change the header lines "the page twin prImgSrc() (page/app.js)" to `page/js/markdown.js` and "dashboard.test.mjs checks that the page rule gives the same answer" to `markdown.test.mjs`.
6. Create `apps/dashboard/test/markdown.test.mjs` (header comment and run command in the form of `test/insights-math.test.mjs`), with `import * as mdM from '../page/js/markdown.js';`, `import { prImageTarget } from '../pr-images.mjs';` and `import { CASES as PR_IMAGE_CASES } from './pr-image-cases.mjs';`. Move into it from `test/dashboard.test.mjs`, unchanged in their asserts:
   - "an answer still arriving shows as Markdown, with no raw marks": `render` is `mdM.mdLive` (no page fetch).
   - "the page: a link in Markdown cannot leave its href…": `inline` is `mdM.inline`.
   - "the page: the PR picture allow rule is the same as the server rule…", "the page: inline() shows PR pictures…" and "the page: a fence or a kept part never lands in an attribute…": `t` is a small helper of this file, `{ inline: mdM.inline, md: mdM.md, prImgSrc: mdM.prImgSrc, setPr: (v) => { mdM.mdState.prImg = v; }, setIssues: (v) => { mdM.mdState.issues = v; } }`, with the `PR_ID`, `PR_ASSET` and `FENCE3` values they use (copy them; they stay in `dashboard.test.mjs` while a test there uses them).
   Each moved test that uses `mdState` sets `issues = ''` and `prImg = null` at its start and puts both back in a `finally`. Add the unit tests of **Tests → Unit tests**. Run `node --test apps/dashboard/test/markdown.test.mjs`.
7. In `apps/dashboard/test/dashboard.test.mjs`:
   - Add at the top `import * as textM from '../page/js/text.js';` and `import * as mdM from '../page/js/markdown.js';`, and next to `pageBlock()` a helper with a comment: `const TEXT_SRC = { BT: 'const BT = ' + JSON.stringify(textM.BT) + ';', esc: 'const esc = ' + textM.esc + ';' };` (the real `BT` and `esc` of the page, as source text for a harness).
   - Delete the five tests that step 6 moved, and the imports `prImageTarget` (`../pr-images.mjs`) and `PR_IMAGE_CASES` (`./pr-image-cases.mjs`), which only the moved allow-rule test used (`grep -nE "prImageTarget|PR_IMAGE_CASES" apps/dashboard/test/dashboard.test.mjs` gives no line after this step).
   - In "the page: a value in an attribute is escaped with escA()…", scan `app.js` and each `page/js/*.js` file (the renderer now lives outside `app.js`), and name the file in each bad line (`<file>:<line>`).
   - In each harness, change `pick(/^const BT = .*$/m)` to `TEXT_SRC.BT` and `pick(/^const esc = .*$/m)` to `TEXT_SRC.esc`; change `src.match(/^const esc = .*$/m)` in "the page: the chat's session tabs" to the same text (`e[0]` → `TEXT_SRC.esc`, and the assert message names only `chatTabsHtml` and `escA`); change `pageBlock(page, 'const esc = ', '\n')` in "the Fleet drawer: …" to `TEXT_SRC.esc`. The `pick(/^const escA = .*$/m)` picks stay (`escA` stays in `app.js`). After this step, `grep -nE "const (esc|BT) = \.\*\$/m|pageBlock\(page, 'const esc = '" apps/dashboard/test/dashboard.test.mjs` gives no line.
   - In "a bare #123 in the conductor chat…": remove `inlineFn`, `"let CUR_ISSUES = '';"` and `'let CUR_PR_IMG = null;'` from the body; give the `new Function` two more parameters `inline` and `mdState` with the values `mdM.inline` and `mdM.mdState`; `set: (v) => { mdState.issues = v; }`; set `mdM.mdState.issues = ''` and `mdM.mdState.prImg = null` at the start and again in a `finally`; the source assert becomes `/function chatItemHtml\(it, c\) \{\n  const keep = mdState\.issues; mdState\.issues = chatIssues\(c && c\.p\);/`.
   - In `prPage()`: keep `TEXT_SRC.BT` and `TEXT_SRC.esc` in the body (`prSections()` reads `BT` and `prBodyHtml()` reads `esc`); replace the two `let CUR_…` lines and `pageBlock(src, 'function inline(', '// --- rendering ---')` with parameters `inline`, `md`, `prImgSrc`, `mdState` of the `new Function` (values from `mdM`); `setPr` and `setIssues` write `mdState.prImg` and `mdState.issues`; at its start `prPage()` sets `mdM.mdState.issues = ''` and `mdM.mdState.prImg = null`. Each test that calls `prPage()` and then `setPr` or `setIssues` puts both fields back in a `finally`.
   - In "checklistHtml shows the owner ask, the lead chats, the rounds picker and the go list": remove `inlineFn`, the two `let CUR_…` lines and `pick(/^function md\(src, breaks\) \{[\s\S]*?\n\}$/m)` (after step 4 `md()` is not in `app.js`, and that pick fails); pass `inline`, `md` and `mdState` as parameters (`mdM.inline`, `mdM.md`, `mdM.mdState`), with no `const md` in the body (a parameter and a `const` of the same name are a SyntaxError).
   - In the harnesses of "ckCondBarHtml shows the conductor bar…", "checklistHtml shows what needs you first… and keeps CUR_ISSUES" and `sprintPage()`: remove `inlineFn` and the two `let CUR_…` lines; pass `inline` and `mdState` as parameters (`mdM.inline`, `mdM.mdState`). Each of the four checklist and sprint harnesses (and `sprintPage()`) sets both `mdState` fields to their start values when it builds; only a test that writes `mdState` itself gets a `finally` (the page functions that change `mdState.issues`, such as `checklistHtml()`, put it back themselves). In "… and keeps CUR_ISSUES" (rename the test to "… and keeps mdState.issues"): set `mdM.mdState.issues = OTHER` before the calls, the stub is `const md = (s) => { seenIssues.push(mdState.issues); return '<div class="md">' + inline(s) + '</div>'; };`, `cur: () => mdState.issues`, rename the assert message "CUR_ISSUES is back after each call" and the comment "the CUR_ISSUES check above counts those calls" to `mdState.issues`, and the test sets `mdM.mdState.issues = ''` in a `finally`. After this step, `grep -nE "CUR_ISSUES|CUR_PR_IMG" apps/dashboard/test/dashboard.test.mjs` gives no line.
   - When step 1 found that plan 4's "every relative import … resolves" case resolves `page/js/` imports relative to `/`, change it to resolve each import relative to the file that holds it.
   - Find any other harness that the grep of **Breaking changes** still shows and change it the same way.
   Run `node --test apps/dashboard/test/dashboard.test.mjs` alone (`apps/dashboard/AGENTS.md`).
8. In `apps/dashboard/test/watch.test.mjs`, add `import * as textM from '../page/js/text.js';` and change `pick(/^const esc = .*$/m)` in the `autoChips()` and `laneRowHtml()` harnesses to `'const esc = ' + textM.esc + ';'`. Run `node --test apps/dashboard/test/watch.test.mjs`.
9. In `apps/dashboard/AGENTS.md`, in the rule "A harness that cuts code out of `app.js` declares every global it reads" (written by plan 4), change the example to: "Example: the `checklistHtml` harness in `test/dashboard.test.mjs` gets `inline` and `mdState` from `page/js/markdown.js` as parameters, and `esc` as `TEXT_SRC.esc`." When plan 4 wrote that rule in another form, change only its example in the same way.
10. In `docs/roadmap.md`, Parent plans → **Split the dashboard monolith**: the parent plan now has ten plans (items 1 to 10 of its "Plans, in order"), so change the count of plans in that line to ten; add, in the form of the other plan entries of that line, that plan 5 (the markdown renderer, `.plans/20261206-155653-dashboard-page-markdown.md`) is planned; and name plans 6 to 10 as not written yet (with the other plans that still have no file, as the merged text names them). The UI-library sentence says "after the page split" in place of "after plan 5", as the parent plan says.
11. Add the release note with `/changelog-entry`: `changelog.d/20261206-dashboard-page-markdown.yaml`, `kind: changed`, `audience: internal`, `scope: dashboard`. The summary says that nothing changes for the user, that the markdown renderer of the page is now the module `page/js/markdown.js`, and that after the pull the owner runs `pgrep -fl chat-relay.mjs`, restarts with `npm run restart` only when the live chats run under the relay, and reloads the page.

## Tests

### Unit tests

In `apps/dashboard/test/markdown.test.mjs` (`node:test`, `node:assert/strict`):

- The five moved tests, unchanged in their asserts, against the imported module (they fail when an export is missing: `mdM.<name>` is `undefined`).
- The source of `markdown.js` declares `export const mdState = { issues: '', prImg: null };` (a text check, so it does not depend on the order of the tests).
- `textM.esc` runs alone: `new Function('return ' + textM.esc)()('<a&b>')` gives `&lt;a&amp;b&gt;`, so the source text that the harnesses copy reads no other name.
- With `mdState.issues = ''` (set at the start of the test): `inline('#62')` gives `#62` with no link; with `mdState.issues = 'https://github.com/example/acme-api/issues/'` it gives the link to `…/issues/62`; with a function `(n, before) => …` it gives the address of that function. This proves that the module reads the shared object at call time, and not a copy taken at import. The test puts `mdState.issues` back in a `finally`.
- `md('see #62')` follows `mdState.issues` in the same way (`md()` calls the module's own `inline()`).
- `markdown.js` and `text.js` are pure: read each file as text, remove the `/* … */` and `//` comments, then the rest has no `\bdocument\b`, `\bwindow\b` or `\blocalStorage\b`; `text.js` has no `import`; `markdown.js` has exactly one `import` line, `import { BT, esc } from './text.js';`.
- Each export of `markdown.js` and `text.js` that `app.js` uses after its import lines is in the import line of its module (read the files as text; a name of `Object.keys(mdM)` or `Object.keys(textM)` that matches `\b<name>\b` in `app.js` after the last `import` line must be in that module's import list). Without this, a missing import fails only in the browser.
- `app.js` declares none of the names that `markdown.js` and `text.js` export (`^(const|let|function) <name>\b` gives no hit; a second declaration is a SyntaxError in a module), and has no `CUR_ISSUES` or `CUR_PR_IMG` left.

### End-to-end tests

- The whole existing `test/dashboard.test.mjs` and `test/watch.test.mjs` pass, with the harnesses of steps 7 and 8 on the imports. They prove that the code that stays in `app.js` (chat issues, checklist, sprint card, PR body sections, lane rows) works with the module renderer and the module `esc`.
- Plan 4's case "every relative import of `app.js` and of each `page/js/*.js` file resolves to a path that the server answers with 200" now covers `./js/text.js`, `./js/markdown.js` and `./text.js` (inside `markdown.js`). Plan 4's case "app.js parses as a whole" runs `node --check` on the two new files.
- One new case in `test/dashboard.test.mjs`, `test('page modules: the markdown and text modules are served', …)`: `GET /js/markdown.js` and `GET /js/text.js` → 200, `content-type` `text/javascript; charset=utf-8`, and each body is the text of its file on disk.

### Harness constraints

- `node --test` has no browser: it cannot prove that the module graph runs in the page (a name that `app.js` uses but does not import gives a ReferenceError only in the browser). The import test of the unit tests covers the names of the two new modules; the browser test covers the rest (no console error).
- `app.js` touches `document` at its top level, so a Node test cannot import it; the harnesses read it as text, as they do today.
- Shipyard (`WKWebView`) is not in the harness; it loads the same page, and `apps/plans-mac/test/build.test.mjs` keeps checking the `window.dashboard` hooks.

### AI output

None. No line is about text an AI model writes.

## Browser test

- Routes: `/dashboard`: open a plan (its plan text draws as Markdown: headings, a table, a code fence, a `#123` link to the project's issues), its chat (an agent message with Markdown, the live answer while it arrives when a chat runs), its PR tab when a PR exists (the PR body sections, a picture through `/api/pr-image` when the fixture has one), the side pane log (`logmd`); the ☑ Checklist drawer (a ticket link, a ledger text); `/insights` loads with no console error.
- Siblings: every caller of `md()` or `inline()` that sets `mdState.issues` for a moment (the chat items of a conductor chat: `#123` links to the repo named before it; the checklist: a bare `#41` is not linked to the open plan's repo); the plan titles in the sidebar and the tab strip (`inline(p.title)`).
- Same in every place: None. No line says that one behavior holds in several places.
- Widths: 1440 px and 390 px with touch for `/dashboard`.
- Account and data: follow `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (no accounts, no login). Run the new code as a test dashboard on a free port with a made-up HOME and one made-up project with a plan whose text has a heading, a table, a fence and `#12` (`DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0`, free `DASH_PORT` and `QA_REPORTS_PORT`); the project has the origin remote `https://github.com/example/acme-web.git` (`git remote add origin …`), so the server gives it an issues address and `#12` is a link (with no remote, `issuesUrlFor()` in `server.mjs` gives `''` and the link check proves nothing). Before any click or POST, read the test dashboard's `/api/state` and check that every project root is in the test's own folder; stop when it is not (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"; a port taken by another dashboard then never gets a click). Block `POST /api/launch*` and `POST /api/registry` with `page.route`. Stop it by its PID.
- What to compare: old code (a `git worktree` of `origin/main`, with plan 4 merged) against this worktree, each on its own copy of the same fixture and its own free ports, as plan 4 does. The HTML of the plan text, the checklist and the chat must be the same, character for character, on both (`innerHTML` of `.mdc`). On the new one, the network log has `/js/markdown.js` and `/js/text.js` with status 200 and type `text/javascript`, and the console has no error (no `ReferenceError`, no "Failed to load module script"). The real app on `http://127.0.0.1:4899` gets only one read-only look, as the visual baseline. Nothing on the screen must differ.

## How to verify

```bash
node --check apps/dashboard/page/js/text.js
node --check apps/dashboard/page/js/markdown.js
node --check apps/dashboard/page/app.js
node --test apps/dashboard/test/markdown.test.mjs
node --test apps/dashboard/test/insights-math.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/watch.test.mjs
node --test apps/dashboard/test/pr-update.test.mjs
node --test apps/plans-mac/test/build.test.mjs
grep -c "from './js/markdown.js'" apps/dashboard/page/app.js
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
