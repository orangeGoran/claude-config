import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import process from 'node:process';
import { parseResult, staysReason, changedPaths, isProtected, setSection, takeMark, failingTests, openItems, sortFailures, openWork, scopedGate, failurePlaces, gateCommand, gateLimitMs } from './codex-step.mjs';
import { globToRegExp } from './lane-check.mjs';

const SCRIPT = path.join(path.dirname(new URL(import.meta.url).pathname), 'codex-step.mjs');
const SLUG = '20261210-090000-order-notes';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const HANDOFF = `.plans/auto-runs/${SLUG}-handoff.md`;
const OUT = `.plans/auto-runs/${SLUG}-codex-implement.txt`;
const MARK = `.plans/auto-runs/${SLUG}-codex-mark.json`;
const REPORT_TEXT = '# Run — order notes\n\n## Status: RUNNING\n\n## Timeline\n\n- 09:00:00 — pipeline session started\n';

const IMPLEMENT_DONE = [
  '## Result: done', '', '## Summary', '', '- src/notes.js: the order note field.', '',
  '## Steps', '', '- Step 1: done — note field in the order', '- Step 2: done — note test', '',
  '## Open questions', '', 'none', '', '## Lint', '', 'not available yet', '',
].join('\n');

/** Runs a case in its own temp repo on an auto/ branch, with a report under .plans/auto-runs/. */
function repoTest(name, fn) {
  test(name, () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'codex-step-'));
    const root = path.join(dir, 'acme-web');
    const env = { ...process.env, GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
    const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const file = (p, text) => { mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); writeFileSync(path.join(root, p), text); };
    const read = (p) => readFileSync(path.join(root, p), 'utf8');
    const step = (cmd, args) => spawnSync(process.execPath, [SCRIPT, cmd, ...args], { cwd: root, env, encoding: 'utf8' });
    const mark = () => step('mark', ['--worktree', root, '--out', path.join(root, MARK)]);
    const check = () => step('check', ['--worktree', root, '--mark', path.join(root, MARK), '--report', REPORT, '--phase', 'implement']);
    const finish = (phase, text, extra = []) => {
      file(OUT, text);
      return step('finish', ['--phase', phase, '--report', REPORT, '--out', path.join(root, OUT), '--handoff', path.join(root, HANDOFF),
        '--plan', `.plans/${SLUG}.md`, '--base', 'main', '--worktree', root, ...extra]);
    };
    try {
      mkdirSync(root);
      git('init', '-q', '-b', 'main');
      git('config', 'core.hooksPath', '/dev/null');
      file('.gitignore', '.plans/auto-runs/\n.claude/settings.local.json\n');
      file('src/notes.js', 'export const note = 1;\n');
      file(`.plans/${SLUG}.md`, '# Plan\n\n## Browser test\n\nNone — no page.\n');
      git('add', '.'); git('commit', '-qm', 'initial');
      git('checkout', '-qb', `auto/${SLUG}`);
      file(REPORT, REPORT_TEXT);
      fn({ root, git, file, read, step, mark, check, finish });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

repoTest('mark and check with no change: exit 0 and no paths', ({ mark, check, read }) => {
  assert.equal(mark().status, 0);
  const r = check();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.equal(read(REPORT), REPORT_TEXT);
});

repoTest('check prints a changed and a new file', ({ mark, check, file }) => {
  file('src/old.js', 'old\n');
  assert.equal(mark().status, 0);
  file('src/notes.js', 'export const note = 2;\n');
  file('src/old.js', 'changed\n');
  file('src/new.js', 'new\n');
  const r = check();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['src/new.js', 'src/notes.js', 'src/old.js']);
});

repoTest('check refuses a changed .codex file', ({ mark, check, file, read }) => {
  assert.equal(mark().status, 0);
  file('.codex/x', 'x\n');
  const r = check();
  assert.equal(r.status, 1);
  const report = read(REPORT);
  assert.match(report, /^## Status: FAILED: implement$/m);
  assert.match(report, /## Diagnosis\n\n- codex changed \.codex\/x\.\n- Codex runs no Claude hooks; check the change by hand, then Resume\./);
  assert.match(report, /— codex hook checks: failed \(codex changed \.codex\/x\)$/m);
});

repoTest('check refuses an ignored .claude/settings.local.json', ({ mark, check, file, read }) => {
  file('.claude/settings.local.json', '{}\n');
  assert.equal(mark().status, 0);
  file('.claude/settings.local.json', '{"permissions":{}}\n');
  assert.equal(check().status, 1);
  assert.match(read(REPORT), /codex changed \.claude\/settings\.local\.json/);
});

repoTest('check refuses a commit', ({ mark, check, file, git, read }) => {
  assert.equal(mark().status, 0);
  file('src/notes.js', 'export const note = 3;\n');
  git('commit', '-qam', 'feat: note');
  assert.equal(check().status, 1);
  assert.match(read(REPORT), /- codex made a commit \(HEAD \w{7} → \w{7}\)\./);
});

/** Commits .claude/bootstrap.json with the text (a fixture of the project's answers). */
function commitAnswers({ file, git }, text) {
  file('.claude/bootstrap.json', text);
  git('add', '.claude/bootstrap.json');
  git('commit', '-qm', 'chore: answers');
}

const GENERATED = '{"rules":{"protectedPaths":["src/generated/**"]}}\n';

repoTest('check refuses a path of rules.protectedPaths', (t) => {
  commitAnswers(t, GENERATED);
  assert.equal(t.mark().status, 0);
  t.file('src/generated/api.js', 'export const api = 1;\n');
  const r = t.check();
  assert.equal(r.status, 1, r.stderr);
  const report = t.read(REPORT);
  assert.match(report, /^## Status: FAILED: implement$/m);
  assert.match(report, /## Diagnosis\n\n- codex changed src\/generated\/api\.js\.\n/);
  assert.match(report, /— codex hook checks: failed \(codex changed src\/generated\/api\.js\)$/m);
});

repoTest('check allows a path outside the globs', (t) => {
  commitAnswers(t, GENERATED);
  assert.equal(t.mark().status, 0);
  t.file('src/notes.js', 'export const note = 2;\n');
  const r = t.check();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'src/notes.js\n');
  assert.equal(t.read(REPORT), REPORT_TEXT);
});

repoTest('check with no bootstrap.json works as before', ({ mark, check, file, read }) => {
  assert.equal(mark().status, 0);
  file('src/generated/api.js', 'export const api = 1;\n');
  const r = check();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(REPORT), REPORT_TEXT);
});

repoTest('check with a bootstrap.json of null gives no globs', (t) => {
  commitAnswers(t, 'null\n');
  assert.equal(t.mark().status, 0);
  t.file('src/generated/api.js', 'export const api = 1;\n');
  const r = t.check();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
});

repoTest('mark with a bad bootstrap.json exits 2 and writes no mark', (t) => {
  commitAnswers(t, '{\n');
  const r = t.mark();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^codex-step mark: .*bad JSON/);
  assert.equal(existsSync(path.join(t.root, MARK)), false);
});

repoTest('check with a bad bootstrap.json exits 2', (t) => {
  commitAnswers(t, '{\n');
  // a mark of the same tree, taken without the JSON check of the mark command
  writeFileSync(path.join(t.root, MARK), `${JSON.stringify(takeMark(t.root))}\n`);
  t.file('src/generated/api.js', 'export const api = 1;\n');
  const r = t.check();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^codex-step check: /);
  assert.match(r.stderr, /bad JSON/);
  assert.equal(t.read(REPORT), REPORT_TEXT);
});

repoTest('a bootstrap.json that codex breaks is a protected change, not a bad call', (t) => {
  commitAnswers(t, GENERATED);
  assert.equal(t.mark().status, 0);
  t.file('.claude/bootstrap.json', '{\n');
  t.file('src/generated/api.js', 'export const api = 1;\n');
  const r = t.check();
  assert.equal(r.status, 1, r.stderr);
  // the committed globs still name the other protected path
  assert.match(t.read(REPORT), /- codex changed \.claude\/bootstrap\.json, src\/generated\/api\.js\./);
});

repoTest('a folder glob with no slash protects the files below it', (t) => {
  commitAnswers(t, '{"rules":{"protectedPaths":["src/generated"]}}\n');
  assert.equal(t.mark().status, 0);
  t.file('src/generated/api.js', 'export const api = 1;\n');
  assert.equal(t.check().status, 1);
  assert.match(t.read(REPORT), /- codex changed src\/generated\/api\.js\./);
});

repoTest('a base-name glob matches at any depth', (t) => {
  commitAnswers(t, '{"rules":{"protectedPaths":["*.lock.json"]}}\n');
  assert.equal(t.mark().status, 0);
  t.file('pkg/a.lock.json', '{}\n');
  assert.equal(t.check().status, 1);
  assert.match(t.read(REPORT), /- codex changed pkg\/a\.lock\.json\./);
});

repoTest('an absolute glob is dropped; the other globs still count', (t) => {
  commitAnswers(t, '{"rules":{"protectedPaths":["~/secrets/**","//etc/example/**","src/generated/**"]}}\n');
  assert.equal(t.mark().status, 0);
  t.file('src/notes.js', 'export const note = 2;\n');
  t.file('src/generated/a.js', 'export const a = 1;\n');
  const r = t.check();
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stderr, '');
  assert.match(t.read(REPORT), /## Diagnosis\n\n- codex changed src\/generated\/a\.js\.\n/);
});

repoTest('items of protectedPaths that are not strings or are empty are ignored', (t) => {
  commitAnswers(t, '{"rules":{"protectedPaths":[5,"",null,"src/generated/**"]}}\n');
  assert.equal(t.mark().status, 0);
  t.file('5', 'five\n');
  t.file('src/generated/a.js', 'export const a = 1;\n');
  const r = t.check();
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stderr, '');
  assert.match(t.read(REPORT), /## Diagnosis\n\n- codex changed src\/generated\/a\.js\.\n/);
});

repoTest('check with a missing mark file is a bad call', ({ check, read }) => {
  assert.equal(check().status, 2);
  assert.equal(read(REPORT), REPORT_TEXT);
});

test('stays: Browser test None stays off, a real one and a handoff question stay on; an AI output check goes to Codex', () => {
  assert.equal(staysReason('## Browser test\n\nNone — no page.\n'), null);
  assert.equal(staysReason('## Browser test\n\n- None: the plan changes a script.\n'), null);
  assert.equal(staysReason('## Browser test\n\n- Routes: `/orders`.\n'), 'browser test in the plan');
  assert.equal(staysReason('## Tests\n\n### AI output\n\nThe summary names the order.\n\n## Browser test\n\nNone.\n'), null);
  assert.equal(staysReason('## Tests\n\n### AI output\n\nNone: no AI text.\n'), null);
  assert.equal(staysReason('# Plan\n', '## Open owner questions\n\nNone.\n'), null);
  assert.equal(staysReason('# Plan\n', '## Open owner questions\n\n## Question 1: the note length\n'), 'open owner question in the handoff file');
});

repoTest('stays command: exit codes and the reason line', ({ step, file }) => {
  const none = step('stays', ['--plan', `.plans/${SLUG}.md`]);
  assert.equal(none.status, 1);
  assert.equal(none.stdout, 'codex\n');
  file('.plans/browser.md', '# Plan\n\n## Browser test\n\n- Routes: `/orders`.\n');
  const real = step('stays', ['--plan', '.plans/browser.md']);
  assert.equal(real.status, 0);
  assert.equal(real.stdout, 'browser test in the plan\n');
  file(HANDOFF, '# Handoff\n\n## Open owner questions\n\nShould the note allow 500 characters?\n');
  const q = step('stays', ['--plan', `.plans/${SLUG}.md`, '--handoff', HANDOFF]);
  assert.equal(q.status, 0);
  assert.equal(q.stdout, 'open owner question in the handoff file\n');
  assert.equal(step('stays', ['--plan', '.plans/missing.md']).status, 2);
});

repoTest('finish implement: the section, the lines in order, IMPLEMENTED and the cut line last', ({ finish, read, file }) => {
  file('src/notes.js', 'export const note = 2;\n');
  const r = finish('implement', `\`\`\`\n${IMPLEMENT_DONE}\`\`\`\n`);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const report = read(REPORT);
  assert.match(report, /^## Status: IMPLEMENTED$/m);
  const impl = report.indexOf('## Implementation'), tl = report.indexOf('## Timeline');
  assert.ok(impl > 0 && impl < tl, 'Implementation before Timeline');
  assert.match(report, /Engine: Codex \(pipeline-implement\)\.\n\n- src\/notes\.js: the order note field\./);
  const lines = report.slice(tl).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.replace(/^- \d\d:\d\d:\d\d — /, ''));
  assert.deepEqual(lines, ['pipeline session started', 'Step 1: done — note field in the order', 'Step 2: done — note test',
    'implement engine: codex', 'handoff: written; Test starts in a new session']);
  const handoff = read(HANDOFF);
  assert.match(handoff, /^# Handoff — 20261210-090000-order-notes$/m);
  assert.match(handoff, /- \*\*Branch\*\*: auto\/20261210-090000-order-notes/);
  assert.match(handoff, /## git diff --stat main\n\n```\n.*src\/notes\.js/);
  assert.match(handoff, /## Review findings\n\nNone yet\./);
  assert.match(handoff, /## Open owner questions\n\nNone\./);
});

repoTest('finish implement keeps the old Decisions and adds the question word for word', ({ finish, read, file }) => {
  file(HANDOFF, '# Handoff — old\n\n## Decisions\n\n- The note is plain text (the plan).\n\n## Open owner questions\n\nNone.\n');
  const question = '## Question 1: the note length\n\n**The facts.** The plan gives no limit.';
  const r = finish('implement', IMPLEMENT_DONE.replace('## Open questions\n\nnone', `## Open questions\n\n${question}`));
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const handoff = read(HANDOFF);
  assert.match(handoff, /## Decisions\n\n- The note is plain text \(the plan\)\.\n/);
  assert.ok(handoff.includes(`## Open owner questions\n\n${question}\n`), handoff);
  assert.ok(read(REPORT).includes(`### Open questions\n\n##${question}\n`));
});

repoTest('finish test: TESTED, the scoped line and the Verify cut', ({ finish, read }) => {
  const r = finish('test', '## Result: done\n\n## Summary\n\n- one test added\n\n## Test runs\n\n- scoped: 2 test files, 14 pass, 0 fail\n\n## Lint\n\nnot available yet\n');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const report = read(REPORT);
  assert.match(report, /^## Status: TESTED$/m);
  assert.match(report, /## Tests\n\nEngine: Codex \(pipeline-test\)\./);
  assert.match(report, /— codex scoped: 2 test files, 14 pass, 0 fail\n- \d\d:\d\d:\d\d — test engine: codex\n- \d\d:\d\d:\d\d — handoff: written; Verify starts in a new session\n$/);
  assert.match(read(HANDOFF), /## Test commands and results\n\n- scoped: 2 test files/);
});

repoTest('finish test: an owner-gate AI output line is done and stays word for word under ## Tests', ({ finish, read }) => {
  const gate = '- owner gate: AI output — a headless run cannot call Bedrock; the owner runs A/B/C';
  const r = finish('test', `## Result: done\n\n## Summary\n\n- one test added\n${gate}\n\n## Test runs\n\n- scoped: 2 test files, 14 pass, 0 fail\n\n## Lint\n\nnot available yet\n`);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(r.stdout.trim(), 'test engine: codex');
  const report = read(REPORT);
  assert.match(report, /^## Status: TESTED$/m);
  assert.ok(report.includes(`Engine: Codex (pipeline-test).\n\n- one test added\n${gate}\n`), report);
  assert.equal(parseResult(`## Result: done\n## Summary\n${gate}\n## Test runs\n- scoped: 1 test files, 3 pass, 0 fail\n## Lint\nnone\n`, 'test').summary[0], gate);
});

repoTest('finish test keeps an open owner question of the old handoff word for word',({ finish, read, file }) => {
  file(HANDOFF, '# Handoff — old\n\n## Open owner questions\n\nShould the note allow 500 characters?\n');
  const r = finish('test', '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- scoped: 1 test files, 3 pass, 0 fail\n\n## Lint\n\nnone\n');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(read(HANDOFF).includes('## Open owner questions\n\nShould the note allow 500 characters?\n'), read(HANDOFF));
});

repoTest('finish with --lint adds the lint section to the handoff', ({ finish, read, file }) => {
  file('.plans/auto-runs/lint.txt', 'src/notes.js:1 no-unused-vars\n');
  assert.equal(finish('implement', IMPLEMENT_DONE, ['--lint', path.join('.plans/auto-runs/lint.txt')]).status, 0);
  assert.match(read(HANDOFF), /## Lint after Codex\n\nsrc\/notes\.js:1 no-unused-vars\n/);
});

repoTest('finish with a handoff write that fails leaves the report unchanged', ({ finish, root }) => {
  // the handoff path is a folder, so its write fails before the report is written
  mkdirSync(path.join(root, HANDOFF), { recursive: true });
  const before = readFileSync(path.join(root, REPORT));
  const r = finish('implement', IMPLEMENT_DONE);
  assert.notEqual(r.status, 0);
  assert.deepEqual(readFileSync(path.join(root, REPORT)), before);
});

repoTest('finish test: a base failure and a flaky line are no fallback; they go to ## Tests, its Open items and the handoff', ({ finish, read }) => {
  const runs = [
    '- scoped: 184 test files, 2209 pass, 3 fail',
    '- base failure: apps/insights.test.mjs:370 — the Ship / Stats switch',
    '- flaky: apps/app-build.test.mjs — passed alone',
  ];
  const r = finish('test', `## Result: done\n\n## Summary\n\n- no test added\n\n## Test runs\n\n${runs.join('\n')}\n\n## Lint\n\nnot available yet\n`);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const report = read(REPORT);
  assert.match(report, /^## Status: TESTED$/m);
  assert.ok(report.includes(`### Test runs\n\n${runs.join('\n')}\n\n**Open items:**\n${runs[1]} (not from this change)\n${runs[2]} (not from this change)\n\n### Lint`), report);
  assert.ok(read(HANDOFF).includes(`## Test commands and results\n\n${runs.join('\n')}\n`), read(HANDOFF));
});

repoTest('finish test: with no base failure or flaky line, ## Tests has no Open items', ({ finish, read }) => {
  assert.equal(finish('test', '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- scoped: 1 test files, 3 pass, 0 fail\n\n## Lint\n\nnone\n').status, 0);
  assert.doesNotMatch(read(REPORT), /Open items/);
});

test('openItems: only the base failure and flaky lines, marked as not from this change', () => {
  assert.deepEqual(openItems(['- scoped: 3 test files', '- base failure: a.test.mjs:3 — x', '- flaky: b.test.mjs — passed alone', '- flaky:', '- failed: c.test.mjs — y']),
    ['- base failure: a.test.mjs:3 — x (not from this change)', '- flaky: b.test.mjs — passed alone (not from this change)']);
});

test('failingTests: the pairs of the node:test summary with their place, else the ✖ and not ok names', () => {
  const node = ['✖ grp (0.2ms)', '  ✖ inner (0.1ms)', '✖ failing tests:', '', 'test at test/alpha.test.mjs:3:1', '✖ bad two (0.3ms)', '  AssertionError: 1 !== 2',
    'test at file:///tmp/x/test/alpha.test.mjs:4:31', '✖ inner (0.1ms)'].join('\n');
  assert.deepEqual(failingTests(node), [{ name: 'bad two', at: 'test/alpha.test.mjs:3' }, { name: 'inner', at: '/tmp/x/test/alpha.test.mjs:4' }]);
  assert.deepEqual(failingTests('ok 1 - a\nnot ok 2 - broken one\n✖ other (5ms)\n'), [{ name: 'broken one', at: '' }, { name: 'other', at: '' }]);
  assert.deepEqual(failingTests('✔ fine\n'), []);
});

test('failingTests: the failure summary lines of Vitest, Jest and pytest, else their ✕ and × lines', () => {
  const vitest = [' ❯ src/sum.test.ts (2 tests | 1 failed) 5ms', '   × adds 1 + 2 3ms', '     → expected 3 to be 4',
    '⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯', '', ' FAIL  src/sum.test.ts > math > adds 1 + 2', 'AssertionError: expected 3 to be 4', ' FAIL  src/broken.test.ts [ src/broken.test.ts ]'].join('\n');
  assert.deepEqual(failingTests(vitest), [{ name: 'math > adds 1 + 2', at: '' }]);
  const jest = ['FAIL src/sum.test.js', '  math', '    ✕ adds (5 ms)', '    ✓ subtracts (1 ms)', '', '  ● math › adds', '', '    expect(received).toBe(expected)',
    '  ● Console', '  ● Test suite failed to run', '● Validation Warning:'].join('\n');
  assert.deepEqual(failingTests(jest), [{ name: 'math › adds', at: '' }]);
  const pytest = ['=== short test summary info ===', 'FAILED tests/test_sum.py::test_add - assert 3 == 4', 'FAILED tests/test_sum.py::TestMath::test_sub', '=== 2 failed, 1 passed in 0.12s ==='].join('\n');
  assert.deepEqual(failingTests(pytest), [{ name: 'test_add', at: '' }, { name: 'TestMath::test_sub', at: '' }]);
  // no summary lines: the ✕ (Jest) and × (Vitest) lines, with no run time
  assert.deepEqual(failingTests('  ✕ adds (5 ms)\n   × waits 12ms\n   ✓ fine 1ms\n'), [{ name: 'adds', at: '' }, { name: 'waits', at: '' }]);
  // only a × line loses a bare run time: a ✖ or ✕ name that ends in a time-like word keeps it
  assert.deepEqual(failingTests('✖ waits 12ms\n✕ sleeps 5s\n'), [{ name: 'waits 12ms', at: '' }, { name: 'sleeps 5s', at: '' }]);
  // a file that cannot start gives no name
  assert.deepEqual(failingTests('FAIL src/x.test.js\n  ● Test suite failed to run\n\n    SyntaxError: bad\n'), []);
});

repoTest('sortFailures: a base failure of a Jest file (the names of its ● lines on both sides)', (t) => {
  sortRepo(t);
  const jest = (names) => ['FAIL test/beta.test.mjs', ...names.map((n) => `  ● beta › ${n}`)].join('\n');
  const run = (branch, onBase) => sortFailures({ root: t.root, base: 'main', files: ['test/beta.test.mjs'], runOne: (cwd) => ({ code: 1, out: cwd === t.root ? branch : onBase }) });
  assert.deepEqual(run(jest(['old bug']), jest(['old bug'])), ['- base failure: test/beta.test.mjs — beta › old bug']);
  assert.deepEqual(run(jest(['old bug', 'new bug']), jest(['old bug'])), ['- failed: test/beta.test.mjs — fails on the branch, not on main: beta › new bug']);
});

/**
 * Puts the test files on main (so they are no part of the change), then takes the branch to it and changes
 * notes.test.mjs and src/notes.js on the branch. test/importer.test.mjs imports src/notes.js (a scoped test of the change).
 */
function sortRepo({ git, file }, extra = {}) {
  git('checkout', '-q', 'main');
  for (const f of ['alpha', 'beta', 'gamma', 'delta', 'notes']) file(`test/${f}.test.mjs`, `// ${f}\n`);
  file('test/importer.test.mjs', "import '../src/notes.js';\n");
  for (const [p, text] of Object.entries(extra)) file(p, text);
  git('add', '.'); git('commit', '-qm', 'tests');
  git('checkout', '-q', `auto/${SLUG}`);
  git('merge', '-q', '--ff-only', 'main');
  file('test/notes.test.mjs', '// notes, changed\n');
  file('src/notes.js', 'export const note = 2;\n');
}

const FAIL = (pairs) => ['✖ failing tests:', ...pairs.flatMap(([at, name]) => ['', `test at ${at}:1`, `✖ ${name} (1ms)`, '  AssertionError: no'])].join('\n');

repoTest('sortFailures: in the change, flaky, base failure, branch-only failure, and another failing test of the same file', (t) => {
  sortRepo(t);
  const calls = [];
  const branchOut = {
    'test/beta.test.mjs': FAIL([['test/beta.test.mjs:12', 'old bug']]),
    'test/gamma.test.mjs': FAIL([['test/gamma.test.mjs:5', 'new bug']]),
    'test/delta.test.mjs': FAIL([['test/delta.test.mjs:7', 'old one'], ['test/delta.test.mjs:9', 'new one']]),
  };
  const baseOut = { 'test/beta.test.mjs': branchOut['test/beta.test.mjs'], 'test/delta.test.mjs': FAIL([['test/delta.test.mjs:7', 'old one']]) };
  let tree = null;
  const runOne = (cwd, f) => {
    const onBase = cwd !== t.root;
    calls.push(`${onBase ? 'base' : 'branch'} ${f}`);
    if (onBase) {
      tree = cwd;
      // the temporary worktree has the base content, not the branch change
      assert.equal(readFileSync(path.join(cwd, 'src/notes.js'), 'utf8'), 'export const note = 1;\n');
      return { code: baseOut[f] ? 1 : 0, out: baseOut[f] || '✔ fine' };
    }
    if (f === 'test/alpha.test.mjs') return { code: 0, out: '✔ fine' };
    return { code: 1, out: branchOut[f] };
  };
  const lines = sortFailures({ root: t.root, base: 'main', files: ['test/notes.test.mjs', 'test/alpha.test.mjs', 'test/beta.test.mjs', 'test/gamma.test.mjs', 'test/delta.test.mjs', 'test/beta.test.mjs'], runOne });
  assert.deepEqual(lines, [
    '- failed: test/notes.test.mjs — in the change',
    '- flaky: test/alpha.test.mjs — passed alone',
    '- base failure: test/beta.test.mjs:12 — old bug',
    '- failed: test/gamma.test.mjs — fails on the branch, not on main: new bug',
    '- failed: test/delta.test.mjs — fails on the branch, not on main: new one',
  ]);
  // a file of the change and a flaky file never run on the base; each file runs once
  assert.deepEqual(calls, ['branch test/alpha.test.mjs', 'branch test/beta.test.mjs', 'base test/beta.test.mjs', 'branch test/gamma.test.mjs', 'base test/gamma.test.mjs', 'branch test/delta.test.mjs', 'base test/delta.test.mjs']);
  // the temporary worktree is gone, and git no longer lists it; the main checkout keeps its branch and its change
  assert.ok(tree && !existsSync(tree));
  assert.equal(t.git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
  assert.equal(t.git('branch', '--show-current'), `auto/${SLUG}`);
  assert.equal(t.read('src/notes.js'), 'export const note = 2;\n');
});

repoTest('sortFailures: no failing test names on either side → failed, with no names to compare and the last line of the branch run', (t) => {
  sortRepo(t);
  const lines = sortFailures({ root: t.root, base: 'main', files: ['test/beta.test.mjs'], runOne: () => ({ code: 1, out: 'SyntaxError: bad\n[check-slot] done: exit 1\n' }) });
  assert.deepEqual(lines, ['- failed: test/beta.test.mjs — fails on the branch with no test names to compare: SyntaxError: bad']);
});

repoTest('sortFailures: a scoped test that is not in the diff runs alone: flaky, base failure or branch-only failure', (t) => {
  sortRepo(t);
  const calls = [];
  const sort = (runOne) => sortFailures({ root: t.root, base: 'main', files: ['test/notes.test.mjs', 'test/importer.test.mjs'], runOne: (cwd, f) => { calls.push(`${cwd === t.root ? 'branch' : 'base'} ${f}`); return runOne(cwd, f); } });
  assert.deepEqual(sort(() => ({ code: 0, out: '✔ fine' })), ['- failed: test/notes.test.mjs — in the change', '- flaky: test/importer.test.mjs — passed alone']);
  const same = FAIL([['test/importer.test.mjs:4', 'notes load']]);
  assert.deepEqual(sort(() => ({ code: 1, out: same })), ['- failed: test/notes.test.mjs — in the change', '- base failure: test/importer.test.mjs:4 — notes load']);
  assert.deepEqual(sort((cwd) => (cwd === t.root ? { code: 1, out: same } : { code: 0, out: '✔ fine' })),
    ['- failed: test/notes.test.mjs — in the change', '- failed: test/importer.test.mjs — fails on the branch, not on main: notes load']);
  // the file of the change (an uncommitted edit of a tracked test file) never runs
  assert.ok(calls.length && calls.every((c) => c.endsWith('test/importer.test.mjs')), calls.join(', '));
});

repoTest('sortFailures: a base failure needs test names on both sides', (t) => {
  sortRepo(t);
  const named = FAIL([['test/beta.test.mjs:2', 'beta breaks']]);
  const run = (branch, onBase) => sortFailures({ root: t.root, base: 'main', files: ['test/beta.test.mjs'], runOne: (cwd) => (cwd === t.root ? branch : onBase) });
  assert.deepEqual(run({ code: 1, out: named }, { code: 1, out: 'Error: cannot start\n[check-slot] done: exit 1\n' }),
    ['- failed: test/beta.test.mjs — fails on the branch; the base run gives no test names: Error: cannot start']);
  assert.deepEqual(run({ code: 1, out: 'TypeError: x is undefined\n' }, { code: 1, out: named }),
    ['- failed: test/beta.test.mjs — fails on the branch with no test names to compare: TypeError: x is undefined']);
  assert.deepEqual(run({ code: 1, out: named }, { code: 1, out: FAIL([['test/beta.test.mjs:9', 'other test']]) }),
    ['- failed: test/beta.test.mjs — fails on the branch, not on main: beta breaks']);
});

/** The run report after a Codex test step that fell back to Claude (one Codex test step). */
const fellBack = (reason, extra = []) => [REPORT_TEXT.trimEnd(), '- 09:10:00 — codex test: started', ...extra, `- 09:40:00 — test engine: codex → claude (${reason})`, ''].join('\n');

/** A Codex test result block of the live-run shape: failed, sandbox, base failure and flaky lines. */
const LIVE_BLOCK = ['```', '## Result: failed — tests failing', '', '## Summary', '', '- the tests of the change', '',
  '## Test runs', '', '- scoped: 223 test files, 900 pass, 3 fail', '- sandbox: test/api.test.mjs — EPERM listen', '- sandbox: test/ws.test.mjs — EPERM listen',
  '- failed: test/b.test.mjs — fails on the branch, not on main: y', '- base failure: test/a.test.mjs:3 — x', '- flaky: test/c.test.mjs — passed alone', '',
  '## Lint', '', 'none', '```', ''].join('\n');

test('openWork: the open files of a fallback with test work, else the reason of the full step', () => {
  assert.deepEqual(openWork(LIVE_BLOCK, fellBack('tests failing')), {
    scoped: 'scoped: 223 test files, 900 pass, 3 fail', attempt: 1, failed: ['test/b.test.mjs'], sandbox: ['test/api.test.mjs', 'test/ws.test.mjs'],
    notChange: ['- base failure: test/a.test.mjs:3 — x', '- flaky: test/c.test.mjs — passed alone'],
  });
  const doneSandbox = '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- scoped: 4 test files, 9 pass\n- sandbox: test/api.test.mjs — EPERM\n\n## Lint\n\nnone\n';
  assert.deepEqual(openWork(doneSandbox, fellBack('sandbox: test/api.test.mjs')).sandbox, ['test/api.test.mjs']);
  assert.deepEqual(openWork(LIVE_BLOCK, fellBack('tests failed: test/b.test.mjs')).failed, ['test/b.test.mjs']);
  const full = (text, report) => openWork(text, report).full;
  for (const reason of ['timeout', 'codex exit 1', 'finish exit 2', 'tests incomplete']) assert.equal(full(LIVE_BLOCK, fellBack(reason)), `fallback: ${reason}`);
  assert.equal(full(LIVE_BLOCK, REPORT_TEXT), 'no fallback line');
  assert.equal(full(LIVE_BLOCK, `${fellBack('tests failing')}- 10:00:00 — codex test: started\n`), 'stale fallback line');
  assert.equal(full(LIVE_BLOCK, fellBack('tests failing', ['- 09:39:00 — codex hook checks: lint errors in 1 files (/tmp/x/r-codex-test-lint.txt)'])), 'lint errors after codex');
  // the lint errors of the implement step are no reason: the session fixes them as its own change
  assert.equal(openWork(LIVE_BLOCK, fellBack('tests failing', ['- 09:05:00 — codex hook checks: lint errors in 1 files (/tmp/x/r-codex-implement-lint.txt)'])).full, undefined);
  // the lint errors of an earlier Codex test step do not refuse a later clean step
  const lintBefore = [REPORT_TEXT.trimEnd(), '- 08:10:00 — codex test: started', '- 08:39:00 — codex hook checks: lint errors in 1 files (/tmp/x/r-codex-test-lint.txt)',
    '- 09:10:00 — codex test: started', '- 09:40:00 — test engine: codex → claude (tests failing)', ''].join('\n');
  assert.equal(openWork(LIVE_BLOCK, lintBefore).full, undefined);
  assert.equal(openWork(LIVE_BLOCK, lintBefore).attempt, 2);
  assert.equal(full(LIVE_BLOCK, `${fellBack('tests failing')}- 09:50:00 — after codex: partial 1\n`), 'partial step ran before');
  // a newer Codex test step (two started lines) is a new result: the old partial line does not refuse it
  const second = [REPORT_TEXT.trimEnd(), '- 09:10:00 — codex test: started', '- 09:50:00 — after codex: partial 1', '- 10:00:00 — codex test: started', '- 10:30:00 — test engine: codex → claude (tests failing)', ''].join('\n');
  assert.equal(openWork(LIVE_BLOCK, second).attempt, 2);
  const both = LIVE_BLOCK.replace('- flaky:', '- sandbox: test/b.test.mjs — EPERM\n- flaky:');
  assert.deepEqual(openWork(both, fellBack('tests failing')).failed, ['test/b.test.mjs']);
  assert.deepEqual(openWork(both, fellBack('tests failing')).sandbox, ['test/api.test.mjs', 'test/ws.test.mjs']);
  assert.equal(full(LIVE_BLOCK.replace('tests failing', 'tests incomplete'), fellBack('tests failing')), 'result: failed — tests incomplete');
  assert.equal(full(doneSandbox.replace(/## Lint[\s\S]*/, ''), fellBack('tests failing')), 'incomplete result: ## Lint');
  assert.equal(full(LIVE_BLOCK.replace(/## Summary\n\n- the tests of the change\n/, '## Summary\n\n'), fellBack('tests failing')), 'incomplete result: ## Summary');
  assert.equal(full(LIVE_BLOCK.replace(/- scoped: .*\n/, ''), fellBack('tests failing')), 'no - scoped: line');
  assert.equal(full('', fellBack('tests failing')), 'no result block');
  assert.equal(full(LIVE_BLOCK.replace(/- (sandbox|failed): .*\n/g, ''), fellBack('tests failing')), 'nothing open');
});

test('open command: prints the open files (exit 0), the full-step reason (exit 1) or a usage error (exit 2)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'codex-step-open-'));
  try {
    const report = path.join(dir, 'r.md');
    const open = (r = report) => spawnSync(process.execPath, [SCRIPT, 'open', '--report', r], { encoding: 'utf8' });
    writeFileSync(report, fellBack('tests failing'));
    let r = open();
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, 'full: no result block\n');
    writeFileSync(path.join(dir, 'r-codex-test.txt'), LIVE_BLOCK);
    r = open();
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trimEnd().split('\n'), [
      'open: 3 files (1 failed, 2 sandbox)', 'codex scoped: 223 test files, 900 pass, 3 fail', 'attempt: 1',
      'failed test/b.test.mjs', 'sandbox test/api.test.mjs', 'sandbox test/ws.test.mjs',
      '- base failure: test/a.test.mjs:3 — x', '- flaky: test/c.test.mjs — passed alone',
    ]);
    writeFileSync(report, fellBack('timeout'));
    r = open();
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, 'full: fallback: timeout\n');
    assert.equal(open(path.join(dir, 'r.txt')).status, 2);
    assert.equal(open(path.join(dir, 'missing.md')).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

repoTest('sort command: the real test line and a real base worktree; a base failure and a flaky file exit 0, a failed line exits 1', (t) => {
  // the scoped command runs the file with node: alpha passes, beta fails on the branch and on main
  const failing = `console.log(${JSON.stringify(FAIL([['test/beta.test.mjs:1', 'beta breaks']]))}); process.exit(1);\n`;
  sortRepo(t, { '.claude/bootstrap.json': JSON.stringify({ stack: { commands: { testScoped: `"${process.execPath}" <file>` } } }), 'test/beta.test.mjs': failing });
  const pool = mkdtempSync(path.join(tmpdir(), 'codex-step-pool-'));
  try {
    const env = { ...process.env, CHECK_SLOT_DIR: pool, CHECK_SLOT_CORES: '2' };
    const sort = (...files) => spawnSync(process.execPath, [SCRIPT, 'sort', '--worktree', t.root, '--base', 'main', ...files.flatMap((f) => ['--file', f])], { cwd: t.root, env, encoding: 'utf8' });
    let r = sort('test/alpha.test.mjs', 'test/beta.test.mjs');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(r.stdout, '- flaky: test/alpha.test.mjs — passed alone\n- base failure: test/beta.test.mjs:1 — beta breaks\n');
    r = sort('test/notes.test.mjs', 'src/notes.js');
    assert.equal(r.status, 1, r.stderr + r.stdout);
    assert.equal(r.stdout, '- failed: test/notes.test.mjs — in the change\n- failed: src/notes.js — not a test file: src/notes.js\n');
    assert.equal(t.git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
  } finally { rmSync(pool, { recursive: true, force: true }); }
});

/** Runs finish with a fallback result and checks exit 1, the reason and the unchanged report bytes. */
function fallback(name, phase, text, reason) {
  repoTest(name, ({ finish, root }) => {
    const before = readFileSync(path.join(root, REPORT));
    const r = finish(phase, text);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, `${reason}\n`);
    assert.deepEqual(readFileSync(path.join(root, REPORT)), before);
    assert.equal(existsSync(path.join(root, HANDOFF)), false);
  });
}

fallback('finish test with a sandbox line falls back', 'test',
  '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- scoped: 1 test files, 3 pass\n- sandbox: test/api.test.mjs — EPERM\n- failed: test/b.test.mjs — 1 fail\n\n## Lint\n\nnone\n', 'sandbox: test/api.test.mjs');
fallback('finish test with a base failure, a flaky and a failed line falls back on the failed line', 'test',
  '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- scoped: 4 test files, 9 pass, 3 fail\n- base failure: test/a.test.mjs:3 — x\n- flaky: test/c.test.mjs — passed alone\n- failed: test/b.test.mjs — fails on the branch, not on main: y\n\n## Lint\n\nnone\n', 'tests failed: test/b.test.mjs');
fallback('finish test with a failed line falls back', 'test',
  '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- failed: test/b.test.mjs — 1 fail\n\n## Lint\n\nnone\n', 'tests failed: test/b.test.mjs');
fallback('finish with Result failed falls back with its reason', 'implement', '## Result: failed — x\n', 'x');
fallback('finish implement with no Steps falls back', 'implement', IMPLEMENT_DONE.replace(/## Steps[\s\S]*?(?=## Open)/, ''), 'incomplete result: ## Steps');
fallback('finish implement with no Open questions falls back', 'implement', IMPLEMENT_DONE.replace('## Open questions\n\nnone\n\n', ''), 'incomplete result: ## Open questions');
fallback('finish test with no Test runs falls back', 'test', '## Result: done\n\n## Summary\n\n- x\n\n## Lint\n\nnone\n', 'incomplete result: ## Test runs');
fallback('finish test with Test runs but no scoped line falls back', 'test',
  '## Result: done\n\n## Summary\n\n- x\n\n## Test runs\n\n- tests were not run\n\n## Lint\n\nnone\n', 'incomplete result: - scoped: line');
fallback('finish implement with no Lint falls back', 'implement', IMPLEMENT_DONE.replace(/## Lint[\s\S]*/, ''), 'incomplete result: ## Lint');
fallback('finish with Result donex falls back', 'implement', IMPLEMENT_DONE.replace('## Result: done', '## Result: donex'), 'incomplete result: ## Result: done');
fallback('finish with an empty file falls back', 'implement', '', 'no result block');

test('parseResult: a Steps section with no step line is incomplete', () => {
  assert.deepEqual(parseResult(IMPLEMENT_DONE.replace(/- Step \d.*\n/g, ''), 'implement'), { ok: false, reason: 'incomplete result: ## Steps' });
  assert.equal(parseResult(IMPLEMENT_DONE, 'implement').ok, true);
});

test('changedPaths and isProtected', () => {
  assert.deepEqual(changedPaths({ paths: { a: '?? 1', b: ' M 2' } }, { paths: { a: 'A  1', c: '?? 3' } }), ['a', 'b', 'c']);
  assert.equal(isProtected('.codex/x'), true);
  assert.equal(isProtected('.claude/settings.json'), true);
  assert.equal(isProtected('.vscode/settings.json'), true);
  assert.equal(isProtected('.claudex/x'), false);
});

test('isProtected with rules.protectedPaths patterns', () => {
  const patterns = [globToRegExp('src/generated/**')];
  assert.equal(isProtected('src/generated/a.js', patterns), true);
  assert.equal(isProtected('src/generatedx/a.js', patterns), false);
  assert.equal(isProtected('.codex/x', patterns), true);
  assert.equal(isProtected('src/generated/a.js'), false);
  const folder = [globToRegExp('generated')];
  assert.equal(isProtected('src/generated/a.js', folder), true);
  assert.equal(isProtected('src/generatedx/a.js', folder), false);
});

test('setSection replaces an existing section', () => {
  const text = '## Status: RUNNING\n\n## Tests\n\nold\n\n## Timeline\n\n- a\n';
  assert.equal(setSection(text, 'Tests', ['new']), '## Status: RUNNING\n\n## Tests\n\nnew\n\n## Timeline\n\n- a\n');
});

repoTest('bad calls exit 2', ({ step }) => {
  assert.equal(step('nope', []).status, 2);
  assert.equal(step('stays', []).status, 2);
  assert.equal(step('check', ['--worktree', '.', '--mark', 'm', '--report', REPORT, '--phase', 'verify']).status, 2);
  assert.equal(step('finish', ['--phase', 'test']).status, 2);
  assert.equal(step('sort', ['--worktree', '.', '--base', 'main']).status, 2);
  assert.equal(step('sort', ['--worktree', '.', '--base', '-x', '--file', 'a.test.mjs']).status, 2);
  assert.equal(step('gate', ['--worktree', '.', '--base', 'main', '--out', 'o.txt']).status, 2);
});

// ---- gate: the scoped gate after a Codex test session ----

/** The answer of `suite-mark.mjs scope full` for these test files. */
const SCOPE = (files) => ({ code: 0, out: [`scoped: ${files.length} test files (2 changed files)`, files.length ? 'no test: none' : 'no test: README.md', ...files, ''].join('\n') });
/** A check-slot part line, as printParts() of check-slot.mjs writes it. */
const SHARD = (i, n, c) => `[check-slot] shard ${i}/${n} exit ${c}`;
/** A scoped run result of runFiles. */
const RAN = (code, out) => () => ({ code, out, timedOut: false });
/** Runs scopedGate with the hooks, and records the files that the sort ran. */
function gate(root, { scope = () => SCOPE(['test/notes.test.mjs', 'test/beta.test.mjs']), runFiles, runOne = () => ({ code: 0, out: '✔ fine' }), limitMs = 60000 }) {
  return scopedGate({ root, base: 'main', log: path.join(root, 'gate.out'), limitMs, scope, runFiles, runOne });
}

test('scopedGate: scope exit 1, 0 files, cannot run, and the counts summed over parts', () => {
  const root = tmpdir();
  let ran = 0;
  const runFiles = () => { ran++; return { code: 0, out: '', timedOut: false }; };
  assert.deepEqual(gate(root, { scope: () => ({ code: 1, out: 'unknown submodule: sub\n' }), runFiles }), { lines: [], noRun: 'scope full exit 1: unknown submodule: sub', unplaced: null });
  assert.deepEqual(gate(root, { scope: () => SCOPE([]), runFiles }), { lines: ['- scoped: 0 test files — no scoped tests; no test: README.md'], noRun: null, unplaced: null });
  assert.equal(ran, 0);
  assert.deepEqual(gate(root, { runFiles: RAN(2, '[check-slot] cannot run: no Test (one file) row\n[check-slot] done: exit 2\n') }).noRun, '[check-slot] cannot run: no Test (one file) row');
  const two = [SHARD(1, 2, 0), 'ℹ tests 5', 'ℹ pass 5', 'ℹ fail 0', SHARD(2, 2, 0), 'ℹ tests 5', 'ℹ pass 5', 'ℹ fail 0', '[check-slot] done: exit 0'].join('\n');
  assert.deepEqual(gate(root, { runFiles: RAN(0, two) }), { lines: ['- scoped: 2 test files, exit 0, 10 tests, 10 pass, 0 fail'], noRun: null, unplaced: null });
  assert.equal(gate(root, { runFiles: RAN(0, 'ℹ tests 3\nℹ pass 2\nℹ fail 0\nℹ skipped 1\n') }).lines[0], '- scoped: 2 test files, exit 0, 3 tests, 2 pass, 0 fail, 1 skipped');
  assert.equal(gate(root, { runFiles: RAN(0, 'all good\n') }).lines[0], '- scoped: 2 test files, exit 0');
});

repoTest('scopedGate: a place as a path, an absolute path or a file URL goes to the sort; in the change and a base failure', (t) => {
  sortRepo(t);
  for (const at of ['test/notes.test.mjs', path.join(t.root, 'test/notes.test.mjs'), `file://${path.join(t.root, 'test/notes.test.mjs')}`]) {
    const r = gate(t.root, { runFiles: RAN(1, `${FAIL([[`${at}:3`, 'note saves']])}\nℹ tests 4\nℹ pass 3\nℹ fail 1\n`) });
    assert.deepEqual(r, { lines: ['- scoped: 2 test files, exit 1, 4 tests, 3 pass, 1 fail', '- failed: test/notes.test.mjs — in the change'], noRun: null, unplaced: null }, at);
  }
  // beta fails on the branch and on main with the same test: a base failure, and no failed line
  const beta = FAIL([['test/beta.test.mjs:2', 'beta breaks']]);
  const r = gate(t.root, { runFiles: RAN(1, beta), runOne: () => ({ code: 1, out: beta }) });
  assert.deepEqual(r.lines, ['- scoped: 2 test files, exit 1', '- base failure: test/beta.test.mjs:2 — beta breaks']);
  assert.equal(r.unplaced, null);
});

test('failurePlaces: every place of a part with no dedup by name; TAP locations; a failure with no place is unplaced', () => {
  const spec = FAIL([['test/a.test.mjs:3', 'adds'], ['test/c.test.mjs:9', 'adds']]);
  assert.deepEqual(failurePlaces(spec), { places: ['test/a.test.mjs:3:1', 'test/c.test.mjs:9:1'], unplaced: 0 });
  // failingTests() keys by name: it finds one of the two
  assert.equal(failingTests(spec).length, 1);
  const tap = ['TAP version 13', 'not ok 1 - adds', '  ---', "  location: '/w/test/a.test.mjs:3:1'", '  ...', 'not ok 2 - subtracts', '  ---', "  location: '/w/test/a.test.mjs:8:1'", '  ...', 'not ok 3 - boom', '  ---', '  error: x', '  ...', 'ok 4 - fine'].join('\n');
  assert.deepEqual(failurePlaces(tap), { places: ['/w/test/a.test.mjs:3:1', '/w/test/a.test.mjs:8:1'], unplaced: 1 });
  assert.deepEqual(failurePlaces('✖ failing tests:\n\n✖ boom (1ms)\n'), { places: [], unplaced: 1 });
  // a place with a space in its file name is placed, and failingTests() keeps its place too
  const spaced = FAIL([['test/my file.test.mjs:3', 'adds']]);
  assert.deepEqual(failurePlaces(spaced), { places: ['test/my file.test.mjs:3:1'], unplaced: 0 });
  assert.deepEqual(failingTests(spaced), [{ name: 'adds', at: 'test/my file.test.mjs:3' }]);
});

repoTest('scopedGate: two failed parts each give their files; a part with an unplaced failure fails closed', (t) => {
  sortRepo(t);
  const sorted = [];
  const runOne = (cwd, f) => { if (cwd === t.root) sorted.push(f); return { code: 0, out: '✔ fine' }; };
  const out = [SHARD(1, 3, 1), FAIL([['test/alpha.test.mjs:1', 'a']]), SHARD(2, 3, 0), 'ℹ pass 1', SHARD(3, 3, 1), FAIL([['test/gamma.test.mjs:1', 'g']]),
    '[check-slot] failing in part 1/3 (exit 1):', '✖ a', '[check-slot] done: exit 1'].join('\n');
  const scope = () => SCOPE(['test/alpha.test.mjs', 'test/gamma.test.mjs']);
  // failingTests() on the whole text finds only the last summary (gamma)
  assert.deepEqual(failingTests(out.split('[check-slot] failing in part')[0]).map((x) => x.name), ['g']);
  let r = gate(t.root, { scope, runFiles: RAN(1, out), runOne });
  assert.deepEqual(r.lines.slice(1), ['- flaky: test/alpha.test.mjs — passed alone', '- flaky: test/gamma.test.mjs — passed alone']);
  assert.deepEqual(sorted, ['test/alpha.test.mjs', 'test/gamma.test.mjs']);
  // part 3 has only ✖ boom: no failed line, also when part 1 sorts as a base failure
  const boom = out.replace(FAIL([['test/gamma.test.mjs:1', 'g']]), '✖ failing tests:\n\n✖ boom (1ms)');
  sorted.length = 0;
  r = gate(t.root, { scope, runFiles: RAN(1, boom), runOne: (cwd, f) => { sorted.push(f); return { code: 1, out: FAIL([['test/alpha.test.mjs:1', 'a']]) }; } });
  assert.equal(r.unplaced, 'scoped run part 3/3: 1 failing tests not placed');
  assert.ok(!r.lines.some((l) => /^- (failed|base failure): /.test(l)), r.lines.join('\n'));
  assert.deepEqual(sorted, []);
  // a place that maps to no scoped file is unplaced too
  r = gate(t.root, { scope, runFiles: RAN(1, FAIL([['/elsewhere/test/x.test.mjs:1', 'x']])) });
  assert.equal(r.unplaced, 'scoped run part 1/1: 1 failing tests not placed');
});

test('scopedGate: exit 1 with no failing test, and the time limit of scope, run and sort', () => {
  const root = tmpdir();
  assert.deepEqual(gate(root, { runFiles: RAN(1, 'Error: cannot load\n') }), { lines: ['- scoped: 2 test files, exit 1'], noRun: null, unplaced: 'scoped run part 1/1: 1 failing tests not placed' });
  let ran = 0;
  const runFiles = () => { ran++; return { code: 1, out: '', timedOut: true }; };
  assert.deepEqual(gate(root, { runFiles, limitMs: 1000 }), { lines: [], noRun: 'gate timeout after 1 s', unplaced: null });
  assert.equal(ran, 1);
  assert.equal(gate(root, { scope: () => ({ code: 1, out: '', timedOut: true }), runFiles, limitMs: 1000 }).noRun, 'gate timeout after 1 s');
  assert.equal(ran, 1);
});

repoTest('scopedGate: a runOne of the sort with no time left gives the timeout and removes the base worktree', (t) => {
  sortRepo(t);
  const beta = FAIL([['test/beta.test.mjs:2', 'beta breaks']]);
  const runOne = (cwd) => {
    if (cwd === t.root) return { code: 1, out: beta };
    throw Object.assign(new Error('gate timeout'), { code: 'GATE_TIMEOUT' });
  };
  assert.deepEqual(gate(t.root, { runFiles: RAN(1, beta), runOne, limitMs: 1000 }), { lines: [], noRun: 'gate timeout after 1 s', unplaced: null });
  assert.equal(t.git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
});

repoTest('scopedGate: a post-checkout hook of the base worktree that hangs ends at the time limit; the base worktree goes', (t) => {
  sortRepo(t);
  const hooks = path.join(path.dirname(t.root), 'hooks');
  mkdirSync(hooks);
  writeFileSync(path.join(hooks, 'post-checkout'), '#!/bin/sh\nsleep 20\n', { mode: 0o755 });
  t.git('config', 'core.hooksPath', hooks);
  const beta = FAIL([['test/beta.test.mjs:2', 'beta breaks']]);
  const ran = [];
  const runOne = (cwd) => { ran.push(cwd === t.root ? 'branch' : 'base'); return { code: 1, out: beta }; };
  const start = Date.now();
  assert.deepEqual(gate(t.root, { runFiles: RAN(1, beta), runOne, limitMs: 2000 }), { lines: [], noRun: 'gate timeout after 2 s', unplaced: null });
  assert.ok(Date.now() - start < 30000, `took ${Date.now() - start} ms`);
  assert.deepEqual(ran, ['branch']);
  assert.equal(t.git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
  // no time left before the base worktree: GATE_TIMEOUT, and git makes no worktree
  assert.throws(() => sortFailures({ root: t.root, base: 'main', files: ['test/beta.test.mjs'], runOne, deadline: Date.now() - 1 }), (e) => e.code === 'GATE_TIMEOUT');
  assert.equal(t.git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
});

repoTest('sortFailures: with a deadline, a git error that is no timeout gives no base check, not the gate timeout', (t) => {
  sortRepo(t);
  // a post-checkout hook that fails at once: git worktree add exits 1 with no timeout
  const hooks = path.join(path.dirname(t.root), 'hooks');
  mkdirSync(hooks);
  writeFileSync(path.join(hooks, 'post-checkout'), '#!/bin/sh\necho hook says no >&2\nexit 1\n', { mode: 0o755 });
  t.git('config', 'core.hooksPath', hooks);
  const beta = FAIL([['test/beta.test.mjs:2', 'beta breaks']]);
  const ran = [];
  const runOne = (cwd) => { ran.push(cwd === t.root ? 'branch' : 'base'); return { code: 1, out: beta }; };
  const lines = sortFailures({ root: t.root, base: 'main', files: ['test/beta.test.mjs'], runOne, deadline: Date.now() + 60000 });
  assert.deepEqual(lines, ['- failed: test/beta.test.mjs — fails alone; no base check (hook says no)']);
  assert.deepEqual(ran, ['branch']);
});

test('scopedGate: the default scope run reads the file list from stdout only; a stderr warning is no test file', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'codex-gate-scope-'));
  try {
    mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(root, '.claude', 'scripts', 'suite-mark.mjs'), [
      "console.log('scoped: 1 test files (1 changed files)\\nno test: none\\ntest/a.test.mjs');",
      "console.error('(node:1) Warning: a made-up warning');",
    ].join('\n'));
    let got = null;
    const runFiles = (r, files) => { got = files; return { code: 0, out: 'ℹ tests 1\nℹ pass 1\nℹ fail 0\n', timedOut: false }; };
    const r = scopedGate({ root, base: 'main', log: path.join(root, 'gate.out'), limitMs: 60000, runFiles });
    assert.deepEqual(got, ['test/a.test.mjs']);
    assert.equal(r.lines[0], '- scoped: 1 test files, exit 0, 1 tests, 1 pass, 0 fail');
    // a scope that fails with its reason only on stderr names that reason
    writeFileSync(path.join(root, '.claude', 'scripts', 'suite-mark.mjs'), "console.error('no unit-suite paths'); process.exitCode = 2;\n");
    assert.equal(scopedGate({ root, base: 'main', log: path.join(root, 'gate.out'), limitMs: 60000, runFiles }).noRun, 'scope full exit 2: no unit-suite paths');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('gateLimitMs: a positive whole number of seconds, else 5400 s', () => {
  for (const v of ['', '0', '-1', 'abc', undefined, '1.5']) assert.equal(gateLimitMs(v), 5400000, String(v));
  assert.equal(gateLimitMs('7'), 7000);
});

const TEST_DONE_BLOCK = ['## Result: done', '', '## Summary', '', '- the tests of the change', '', '## Test runs', '', '- plan tests: 1 test files, 3 pass', '- scoped: 1 test files, 3 pass', '', '## Lint', '', 'none', ''].join('\n');

/** Runs gateCommand on a temp result file with injected hooks. Returns { code, text, stdout, calls }. */
function gateOn(text, { scope = () => SCOPE(['test/a.test.mjs']), runFiles = RAN(0, 'ℹ tests 3\nℹ pass 3\nℹ fail 0\n'), runOne = () => ({ code: 0, out: '' }), runOpen, env = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'codex-gate-'));
  const out = path.join(dir, 'codex-test.txt');
  writeFileSync(out, text);
  // an empty git repo: the sort finds no repo file, so a failing file sorts as "not a test file"
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  const calls = [];
  const logs = [];
  const log = console.log;
  console.log = (l) => logs.push(l);
  try {
    const code = gateCommand({ worktree: dir, base: 'main', out, log: path.join(dir, 'gate.out') },
      { scope: (...a) => { calls.push('scope'); return scope(...a); }, runFiles, runOne, runOpen, env });
    return { code, text: readFileSync(out, 'utf8'), stdout: logs.join('\n'), calls, log: path.join(dir, 'gate.out') };
  } finally { console.log = log; rmSync(dir, { recursive: true, force: true }); }
}

test('gate command: the Codex scoped line is replaced; a fenced block and a block with no Test runs get the section', () => {
  let r = gateOn(TEST_DONE_BLOCK);
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '- scoped: 1 test files, exit 0, 3 tests, 3 pass, 0 fail');
  assert.match(r.text, /## Test runs\n\n- plan tests: 1 test files, 3 pass\n- scoped: 1 test files, exit 0, 3 tests, 3 pass, 0 fail\n\n## Lint\n/);
  assert.ok(!r.text.includes('- scoped: 1 test files, 3 pass'));
  assert.equal(parseResult(r.text, 'test').ok, true);
  r = gateOn(`\`\`\`\n${TEST_DONE_BLOCK}\`\`\`\n`);
  assert.match(r.text, /## Test runs\n\n- plan tests: 1 test files, 3 pass\n- scoped: 1 test files, exit 0/);
  assert.ok(!r.text.includes('```'));
  r = gateOn(TEST_DONE_BLOCK.replace(/## Test runs[\s\S]*?(?=## Lint)/, ''));
  assert.match(r.text, /## Summary\n\n- the tests of the change\n\n## Test runs\n\n- scoped: 1 test files, exit 0, 3 tests, 3 pass, 0 fail\n\n## Lint\n/);
  assert.equal(parseResult(r.text, 'test').ok, true);
});

test('gate command: a failed block of another reason stays byte for byte; an open line that names no file stays, and the scope runs', () => {
  const failed = TEST_DONE_BLOCK.replace('## Result: done', '## Result: failed — no scoped run (no row)');
  let r = gateOn(failed);
  assert.deepEqual([r.code, r.text, r.stdout, r.calls], [0, failed, 'gate: skipped (result not done)', []]);
  // test/api.test.mjs is no file of the gate folder: the line stays open, the scoped run still runs
  const sandbox = TEST_DONE_BLOCK.replace('- plan tests:', '- sandbox: test/api.test.mjs — EPERM\n- plan tests:');
  r = gateOn(sandbox, { runOpen: () => assert.fail('no file to run') });
  assert.equal(r.code, 1);
  assert.deepEqual(r.calls, ['scope']);
  assert.match(r.text, /^- sandbox: test\/api\.test\.mjs — EPERM$/m);
  assert.match(r.text, /^- scoped: 1 test files, exit 0/m);
  assert.deepEqual(parseResult(r.text, 'test'), { ok: false, reason: 'sandbox: test/api.test.mjs' });
  const withFailure = TEST_DONE_BLOCK.replace('## Result: done', '## Result: failed — tests failing').replace('- plan tests:', '- failed: test/api.test.mjs — in the change\n- plan tests:');
  r = gateOn(withFailure, { runOpen: () => assert.fail('no file to run') });
  assert.equal(r.code, 1);
  assert.match(r.text, /^## Result: failed — tests failing$/m);
  assert.match(r.text, /^- scoped: 1 test files, exit 0/m);
});

test('gate command: unplaced → tests incomplete; noRun → no scoped run; a failed line keeps done and exits 1', () => {
  const unplaced = [SHARD(1, 3, 1), FAIL([['test/a.test.mjs:1', 'a']]), SHARD(2, 3, 0), SHARD(3, 3, 1), '✖ failing tests:', '', '✖ boom (1ms)'].join('\n');
  let r = gateOn(TEST_DONE_BLOCK, { runFiles: RAN(1, unplaced) });
  assert.equal(r.code, 1);
  const reason = `tests incomplete (scoped run part 3/3: 1 failing tests not placed; ${r.log})`;
  assert.match(r.text, new RegExp(`^## Result: failed — ${reason.replace(/[()/.]/g, '\\$&')}$`, 'm'));
  assert.deepEqual(parseResult(r.text, 'test'), { ok: false, reason });
  assert.equal(r.stdout, 'gate: tests incomplete (scoped run part 3/3: 1 failing tests not placed)');
  r = gateOn(TEST_DONE_BLOCK, { scope: () => ({ code: 2, out: 'not a git repo\n' }) });
  assert.equal(r.code, 1);
  assert.match(r.text, /^## Result: failed — no scoped run \(scope full exit 2: not a git repo\)$/m);
  assert.equal(r.stdout, 'gate: no scoped run (scope full exit 2: not a git repo)');
  r = gateOn(TEST_DONE_BLOCK, { runFiles: RAN(1, FAIL([['test/a.test.mjs:1', 'a']])) });
  assert.equal(r.code, 1);
  assert.match(r.text, /^## Result: done$/m);
  assert.match(r.text, /^- failed: test\/a\.test\.mjs — not a test file: test\/a\.test\.mjs$/m);
  assert.deepEqual(parseResult(r.text, 'test'), { ok: false, reason: 'tests failed: test/a.test.mjs' });
});

test('gate command as a process: the time limit stops a hanging scoped run by its PID', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'codex-gate-real-'));
  const scripts = path.join(dir, '.claude', 'scripts');
  const pidFile = path.join(dir, 'slot.pid');
  const out = path.join(dir, 'codex-test.txt');
  try {
    mkdirSync(scripts, { recursive: true });
    writeFileSync(path.join(scripts, 'suite-mark.mjs'), "console.log('scoped: 1 test files (1 changed files)\\nno test: none\\ntest/a.test.mjs');\n");
    writeFileSync(path.join(scripts, 'check-slot.mjs'), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nsetTimeout(() => {}, 30000);\n`);
    writeFileSync(out, TEST_DONE_BLOCK);
    const start = Date.now();
    // 2 s and not 1 s: the fake scope must end inside the limit also on a busy computer, so that the run starts
    const r = spawnSync(process.execPath, [SCRIPT, 'gate', '--worktree', dir, '--base', 'main', '--out', out, '--log', path.join(dir, 'gate.out')],
      { env: { ...process.env, CODEX_GATE_TIMEOUT: '2' }, encoding: 'utf8' });
    assert.ok(Date.now() - start < 10000, `the gate took ${Date.now() - start} ms`);
    assert.equal(r.status, 1, r.stderr + r.stdout);
    assert.match(readFileSync(out, 'utf8'), /^## Result: failed — no scoped run \(gate timeout after 2 s\)$/m);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.throws(() => process.kill(pid, 0));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
