import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import process from 'node:process';
import { parseResult, staysReason, changedPaths, isProtected, setSection, takeMark } from './codex-step.mjs';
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
});
