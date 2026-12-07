# Plan: test-cost.mjs prints the names of the failing tests

- **Base**: main
- **Tickets**: #74

## Goal

When a test file has failing tests, `scripts/test-cost.mjs` prints the name, the kind and the `file:line` of each failing test below the row of that file. The table stays as it is. An optional `--fail-log <file>` writes the full failure text of each failing test to a new file. Reason (#74): on 2026-12-07 the #69 "after" run of `node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs` gave 119 passed and 2 failed. The script prints only totals, so nobody could name the 2 tests, and a plain rerun passed 121/121. The 2 flaky tests are now unknown.

## Context

- Parent plan sections: none. This is a small, standalone test-tooling change. The script came from `.plans/done/20261206-114058-tick-on-demand.md` (plan 1 of `.plans/20261206-114057-parallel-runs-parent.md`). The open plans `.plans/20261207-093229-conductor-test-cleanup-per-test.md` and `.plans/20261206-151431-server-tests-on-ticks.md` only run the script and read its row (wall s, CPU s, cores, pass, fail, why). This plan keeps that row, so it has no Waits-for line.
- The script already runs each file as `node --test --test-timeout=600000 --test-reporter=tap <file>` and keeps the full stdout in `runFile()`. `parseCounts()` reads only `# pass` and `# fail`. The names are in the same output, in the `not ok` lines, and their YAML blocks give `location:` and `failureType:`.
- Node v24 TAP facts (checked by the round-1 validator with a real run): 4 spaces of indent per nesting level; the YAML block is at indent + 2, from `---` to `...`; names escape `#` as `\#` and `\` as `\\` (also `\n`, `\t`, `\r`); `location: '<path>:<line>:<col>'`. A test that times out (`failureType: 'testTimeoutFailure'`) and a test cancelled by its parent (`'cancelledByParent'`) count under `# cancelled`, not `# fail`. A `describe` whose `before` hook fails (`'hookFailed'`) is not counted in `# fail`. So the list of failing tests can be longer than the `fail` column.
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **Approach: read the failures from the TAP output that the script already keeps** (no second reporter, no rerun). — Reason: the data is already in `stdout`, so there is no new process, file or reporter. A rerun cannot find flaky failures.
- **Only leaf failures are listed:** a `not ok` whose YAML has `failureType: 'subtestsFailed'` is left out, because its child is listed. A name is the path of its parents and itself, joined with ` > ` (for example `group > inner bad`). — Reason: one line per real failure, and the path makes a name inside a `describe` unique.
- **Every `not ok` that is not a TODO and not `subtestsFailed` is listed, with its kind when it is not a plain test failure** (`timeout`, `hook failed`, `cancelled`, else the raw `failureType`). The list prints when it is not empty, also when the `fail` column is 0. — Reason: a timeout or a hook failure is the same kind of unknown failure that #74 is about; the `fail` count alone hides them.
- **The full failure text is the optional flag `--fail-log <file>`**, and not a JSON field. — Reason: the issue makes it optional, and error stacks would make the `--json` output too big.
- **`--fail-log` only makes a new file:** a path that exists (a file, a folder or a test file of the same run) is a bad argument (exit 2, before any test runs), and the write uses the flag `wx`. — Reason: the log is written after a run of up to 20 minutes; it must never replace a test file or another file. Each run names a new log.
- **`--json` rows get a `failures` key** (an array of `{ name, location, kind }`, empty when there is no failure). — Reason: a JSON reader sees the same data as the table. No code reads the JSON today (see Breaking changes).
- **A location, and a name that is an absolute path (a crashed file), are shown like the file column**: relative to the repo root or the current folder, else the file name only (`shown()`), with `:line` and no column. — Reason: the same rule as the table, so the table, the `--json` rows and the `##` headings of the log never hold a home folder path. The failure text in the `--fail-log` file is the raw YAML of the runner (stack lines can hold absolute paths); it is a local diagnostic file, and the script header says so.

## Hard rules

- Restart after dashboard changes: not touched. No change to `apps/dashboard/`.
- No npm dependencies: kept. Only Node built-ins (`writeFileSync` from the `node:fs` import that is already there).
- Public repo: no private data: kept. The test fixtures are tiny temp test files with made-up names. The table, the `--json` rows and the log headings show paths through `shown()`, never a home folder. The raw failure text of a `--fail-log` file can hold stack paths; it is a local file that the run does not commit, and the header comment says so.
- Global rules affect every project: not touched. No change to the root `CLAUDE.md` or `skills/`.
- Never stop processes by name: kept. The process code does not change, and the tests use the existing PID-based helpers.
- Tests for logic changes: kept. New cases in `test/test-cost.test.mjs` (root `test/`, part of `npm test`).
- Docs: current state only: kept. The header comment of the script, the AGENTS.md Commands row and the changelog entry describe the current behavior in simple English.

## Contracts

The `--json` output of `scripts/test-cost.mjs` gets one new key per row: `failures: [{ name: string, location: string | null, kind: string | null }]`. No shared contract source exists.

## Reference implementation

- Closest existing pattern: `parseCounts()` and `rowOf()` in `scripts/test-cost.mjs` (pure exported parsers of the captured child output), with their unit tests and the end-to-end script runs in `test/test-cost.test.mjs` (the `folder()` temp files, `FAIL`, `CRASH`, `SLOW`, `run()`).
- Files read end to end: `scripts/test-cost.mjs`, `test/test-cost.test.mjs`, `changelog.d/20261206-tick-on-demand.yaml`.
- Mirror: `parseCounts(tap)` → `parseFailures(tap, short)`; the `why` field of `rowOf()` → a new `failures` field of `rowOf()`; `printTable()` row loop → the same loop with indented failure lines after a row; the `--busy` branch of `parseArgs()` → a `--fail-log` branch.
- Deviations: `rowOf()` gets an optional third argument `short` (default `(p) => p`) — reason: `shown()` lives in the main part and is not exported, and `rowOf()` must stay a pure function for its unit test.

## Affected files

- `scripts/test-cost.mjs` — modified: `parseFailures()`, `failLogText()`, `failures` in `rowOf()`, failure lines in `printTable()`, `--fail-log <file>`, header comment and `USAGE`.
- `test/test-cost.test.mjs` — modified: new cases, the JSON key list gets `failures`, the bad-arguments loop gets the `--fail-log` cases.
- `AGENTS.md` — modified: the "Test cost per file (one at a time)" row of **Commands** names `--fail-log FILE`.
- `.claude/bootstrap.json` — modified (owner, by hand): the `note` of the "Test cost per file (one at a time)" entry of `stack.extraCommands` names `--fail-log FILE`, so a later `/bootstrap-project --upgrade` keeps the AGENTS.md row.
- `changelog.d/20261207-test-cost-failing-test-names.yaml` — new: the changelog entry (`kind: changed`, `audience: internal`, `scope: scripts`).

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The allow rule `Bash(node scripts/test-cost.mjs*)` in `.claude/settings.json` already covers the new flag.

## Breaking changes

- `rowOf(file, r)` gets an optional third argument and a new field `failures`. Consumers: `scripts/test-cost.mjs` `main()` and `test/test-cost.test.mjs` (the `deepEqual` of the clean row and the JSON key list are updated in this plan). Checked with `grep -rn "test-cost" --include=*.mjs .`: no other code imports the script.
- The `--json` rows get the key `failures`. No code reads that JSON (the same grep). The plans read only the table row, which does not change.

## Steps

1. In `scripts/test-cost.mjs`, add the exported pure function `parseFailures(tap, short = (p) => p)` after `parseCounts()`, with a doc comment that says the list can be longer than the `# fail` count (timeouts, cancelled tests and suite hook failures). It gives an array of `{ name, location, kind, text }`:
   - It reads `String(tap ?? '')` (so `null` and `undefined` give `[]`), walks the lines, and skips the lines inside a YAML block (from a `---` line to the next `...` line with the same indent; deeper `---` or `...` lines inside the error text do not end it), so error text that holds TAP lines makes no false entry.
   - A `^( *)# Subtest: (.*)$` line sets `stack[depth] = unescape(name)` (depth = indent / 4) and cuts the stack after depth.
   - A `^( *)not ok \d+ - (.*)$` line at depth d is a failure, except when it has a `TODO` directive (a TODO does not count as fail). Find the directive with one left-to-right scan of the rest: a `\` skips the next character (so `\\` is one literal backslash and `\#` one literal `#`), and the first ` #` that the scan reaches unskipped starts the directive; the directive is a TODO when it matches `/^ # TODO\b/i`. This counts the backslashes by parity, so `a\\ # TODO` (a name that ends in a literal backslash) is a TODO, and `a \# TODO` is a name. The own name is the text before the directive (or all of it), unescaped. `unescape` turns `\#` → `#`, `\n` → newline, `\t` → tab, `\r` → CR and `\\` → `\`, in one left-to-right pass. An own name that is an absolute path (a crashed file) becomes `short(name)`. The name is `[...stack.slice(0, d), own].join(' > ')`.
   - Its YAML block is the next line `---` at indent + 2 up to the line `...` at the same indent. In the block, `location: '<path>:<line>:<col>'` (a `file://` prefix removed) becomes `short(path) + ':' + line` (regex `/^(.*):(\d+):(\d+)$/`; no match or no `location:` → `null`). `failureType:` gives `kind`: `'subtestsFailed'` drops the entry, `'testCodeFailure'` → `null`, `'testTimeoutFailure'` → `'timeout'`, `'hookFailed'` → `'hook failed'`, `'cancelledByParent'` → `'cancelled'`, any other value → that value. `text` is the lines between `---` and `...` (those two lines not included), with the block indent removed.
   - Text with no failure gives `[]`.
2. In `rowOf(file, r, short = (p) => p)`, add `failures: parseFailures(r.stdout, short).map(({ name, location, kind }) => ({ name, location, kind }))` to the row (after `fail`, before `ok`). Keep `text` out of the row. Update the doc comment.
3. In `parseArgs()`, add `--fail-log <file>`: the value must be there and not start with `-`; it resolves against the current folder (`path.resolve(process.cwd(), v)`); its parent must be an existing folder (`existsSync(dir) && statSync(dir).isDirectory()`) and the path itself must not exist (`existsSync`), else `bad('--fail-log needs a new file in an existing folder')`. This also refuses a test file of the same run. Return it as `failLog` (absolute path or `null`).
4. In `main()`, call `rowOf(shown(abs), result, shown)`. When `failLog` is set, also keep for each file `{ file: shown(abs), why: row.why, failures: parseFailures(result.stdout, shown) }` (the full entries with `text`).
5. In `main()`, after the line `process.exitCode = sorted.every((r) => r.ok) ? 0 : 1;` (so after a SIGINT or SIGTERM no log is written, because `main()` returned before), when `failLog` is set, write it with `writeFileSync(failLog, failLogText(files), { flag: 'wx' })`. `failLogText(files)` is a new exported pure function (after `costRows()`, with a doc comment) that gives the text from the list of step 4. The text: for each failing test one block `## <file> > <name> (<location or "no location">)[ [<kind>]]`, an empty line, the `text`, an empty line. For each row that is not ok and has no entry, one block `## <file>: <why> (no test names in the TAP output)`. Only when every row is ok and no row has an entry: the line `no failing tests`. A write error prints `test-cost: cannot write --fail-log: <code>` to stderr and sets `process.exitCode = 2` (it wins over 0 and 1).
6. In `printTable()`, after each row with `r.failures.length > 0`, print one line per entry: `  not ok  <name>  (<location>)` (without the parentheses part when `location` is `null`), plus `  [<kind>]` when `kind` is not `null`. When `r.fail > 0` and `r.failures` is empty, print `  not ok  (no test names in the TAP output)`. Do not change the header, the row, the total, the busy line or the cores line.
7. Update the header comment and `USAGE` of `scripts/test-cost.mjs`: `[--json] [--busy <n>] [--fail-log <file>] [<test file> ...]`, the failure lines below a row, the `failures` key of `--json`, what `--fail-log` writes, that it only makes a new file, that its failure text is the raw runner text (it can hold absolute paths), and that a failed write exits 2.
8. In `test/test-cost.test.mjs`, add the tests of the **Tests** section and update the existing assertions (the `deepEqual` of the clean row gets `failures: []`; the JSON key list gets `'failures'`; the bad-arguments loop gets the `--fail-log` cases).
9. In `AGENTS.md`, **Commands** row "Test cost per file (one at a time)": the options become `--json, --busy N, --fail-log FILE, test files`.
10. (owner, by hand) In `.claude/bootstrap.json`, the `note` of the "Test cost per file (one at a time)" entry becomes `(options: --json, --busy N, --fail-log FILE, test files; default: the npm test files)`. A headless run cannot write `.claude/`, so the run report lists this under Open items.
11. Add `changelog.d/20261207-test-cost-failing-test-names.yaml` with `/changelog-entry` (`kind: changed`, `audience: internal`, `scope: scripts`, the kebab-case area of `changelog.d/README.md`), and check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `parseFailures` on a hand-written TAP text with: a top-level `not ok` with a location, a `not ok` inside a `# Subtest:` parent (the parent has `failureType: 'subtestsFailed'`), an `ok` test, a `not ok … # TODO` test, a `not ok` named `a \# b`, and a YAML `error: |-` block whose text holds a line `not ok 9 - fake`. It gives exactly three entries: `top bad`, `group > inner bad` and `a # b`, each with `file:line` (no column) and a `text` that holds the `error:` line and not the `---` or `...` line; no entry for `fake`, the TODO test or the parent.
- `parseFailures` directive parity: `not ok 1 - a\\ # TODO later` (a name that ends in a literal backslash, then a TODO) gives no entry; `not ok 2 - b \# TODO` gives one entry named `b # TODO`. An error block that holds deeper `---` and `...` lines does not end the block early (a `not ok` line after the inner `...` gives no entry).
- `parseFailures(undefined)` gives `[]`.
- `parseFailures` maps `failureType` to `kind`: `testTimeoutFailure` → `timeout`, `hookFailed` → `hook failed`, `cancelledByParent` → `cancelled`, `testCodeFailure` → `null`.
- `parseFailures` with a `short` function maps the path of `location` (for example `/tmp/x/a.test.mjs:4:1` and `file:///tmp/x/a.test.mjs:4:1` → `a.test.mjs:4`), maps an own name that is an absolute path, and gives `location: null` for a block with no `location:` line.
- `parseFailures(null)` and a TAP text with no `not ok` give `[]`.
- `rowOf` of a clean result gives `failures: []`; `rowOf` of a result whose stdout holds one `not ok` block gives that one entry `{ name, location, kind }`, with no `text` key.

### End-to-end tests

- The existing table test with `pass.test.mjs`, `fail.test.mjs` and `crash.test.mjs`: the line after the `fail.test.mjs` row matches `/^  not ok  bad  \(fail\.test\.mjs:3\)$/` (the `FAIL` fixture has `test('bad', …)` on line 3; a temp-folder path is shown as the file name); the `pass.test.mjs` row has no `not ok` line after it; the `total`, `busy` and `cores available` lines are unchanged. The crash row has one `not ok` line after it, and that line holds no `/` before the file name (no absolute path).
- A new fixture with a `describe('group', …)` that holds one passing and one failing test: the table shows `  not ok  group > inner bad  (…:<line>)` and no line for `group` itself.
- A new fixture with one test with `{ timeout: 50 }` that waits 1 s: the row has `fail` 0 and `why` `exit 1`, and the line after it ends in `[timeout]`.
- `--json` on `fail.test.mjs`: `rows[0].failures` is `[{ name: 'bad', location: 'fail.test.mjs:3', kind: null }]`; on `pass.test.mjs`: `[]`.
- `--fail-log <dir>/fail.log` on `fail.test.mjs`: exit 1; the file holds `## fail.test.mjs > bad (fail.test.mjs:3)`, an `error:` line and `1 == 2` (the `FAIL` fixture uses the loose `assert.equal(1, 2)`). On `pass.test.mjs` with a new log path: exit 0, the file holds `no failing tests`.
- A failed file with no test names (bad or cut TAP output) cannot be made reliably with a real test file, so it is a unit case: `failLogText(files)` (step 5) gives `## x.test.mjs: no test counts (no test names in the TAP output)` for `{ file: 'x.test.mjs', why: 'no test counts', failures: [] }`, and `no failing tests` only for a list where every `why` is `null` and every `failures` is empty.
- A failed write: make an empty subfolder `<dir>/ro` of the `folder()` folder, make only that subfolder read-only (`chmodSync(ro, 0o555)`), and run `--fail-log <dir>/ro/log` on `pass.test.mjs` inside `try { … } finally { chmodSync(ro, 0o755); }` in the test body (a `t.after` restore would run after the `rmSync` of `folder()`, because `t.after` hooks run first in, first out): exit 2 and stderr holds `cannot write --fail-log`. Skip this case when the test runs as root (`process.getuid?.() === 0`), because root can write a read-only folder.
- Bad arguments: `--fail-log` with no value, `--fail-log --json`, `--fail-log /no/such/folder/x.log`, `--fail-log <an existing file>/x.log` (a parent that is a file), `--fail-log <an existing file>` and `--fail-log <the same test file as the run>` each exit 2, print the usage, run no test, and leave the existing file byte for byte as it was (added to the existing bad-arguments loop and one new test for the two existing-file cases).

### Harness constraints

None. The tests run the real script on real temp test files, as the existing tests do. The exact path in `location` depends on the temp folder, so the end-to-end asserts use the file name part and the line (`fail.test.mjs:3`).

### AI output

None.

> For each test: without the feature there is no `parseFailures`, no `failLogText`, no `not ok` line, no `failures` key and no `--fail-log`, so every new test fails.

## Browser test

None — no screen changes. The change is a command-line test tool.

## How to verify

```bash
node --test test/test-cost.test.mjs
node scripts/test-cost.mjs test/test-cost.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
