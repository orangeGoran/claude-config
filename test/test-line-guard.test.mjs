// Tests for the test-line-guard.mjs core script of skills/bootstrap-project and its wiring: the list of
// core self-tests, the render (hook entry, Commands row, allow rule, AGENTS.md text), the rendered hook
// end to end, and the test line texts of the Claude and Codex skills.
// Everything runs in a temp folder with made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { SKILL, bootstrapRepo, readF } from './bootstrap-project-helpers.mjs';

const CORE = path.join(SKILL, 'templates/core/dot-claude/scripts');
const { CORE_SELFTESTS } = await import(path.join(CORE, 'test-line-guard.mjs'));
const { parseResult } = await import(path.join(CORE, 'codex-step.mjs'));

const ROW = '| Test test-line-guard.mjs | `node --test .claude/scripts/test-line-guard.selftest.mjs` |';
const RULE = 'Bash(node --test .claude/scripts/test-line-guard.selftest.mjs)';
const TEST_LINE_HOOK = 'node "$CLAUDE_PROJECT_DIR/.claude/scripts/test-line-guard.mjs"';
const WRITABLE = '-c "sandbox_workspace_write.writable_roots=[\\"$HOME/.cache/claude-check-slots\\"]"';
const VALIDATOR = 'is a blocking finding: the test-line hook blocks it in a run.';
const RETEST = 'Never run a test runner bare (`node --test`, `npm test`, `vitest`): every test run goes through the test line.';
const LIMITS = 'Run tests only through the test rows of AGENTS.md, Commands (`check-slot.mjs`); never a bare test runner.';
const OWN_SENTENCES = ['validate-plan', 'validate-implementation', 'pipeline-implement', 'pipeline-test'];

/** The env of a child node: no test runner context, no hook switch of the real session. */
function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  delete env.CHECK_SLOT_GUARD;
  return env;
}

/** Returns the lines of a text that hold a part. */
const linesWith = (text, part) => text.split('\n').filter((l) => l.includes(part));

test('CORE_SELFTESTS names every core self-test of the template folder', () => {
  const names = readdirSync(CORE).filter((f) => f.endsWith('.selftest.mjs')).map((f) => f.replace(/\.selftest\.mjs$/, '')).sort();
  assert.deepEqual([...CORE_SELFTESTS].sort(), names);
});

test('a rendered repo has the hook and its self-test, the self-test passes, the row, the allow rule and the AGENTS.md text', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['test-line-guard.mjs', 'test-line-guard.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/test-line-guard.selftest.mjs')], { encoding: 'utf8', env: childEnv() });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(ROW), f);
    assert.ok(JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow.includes(RULE));
    const agents = readF(repo, 'AGENTS.md');
    assert.ok(agents.includes('A Claude hook (`.claude/scripts/test-line-guard.mjs`) blocks a test runner command outside the line'), 'hook sentence');
    assert.match(agents, /A pipeline run may use a project row of this table \([^)]*the test-line-guard row and the compact-hooks row\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('settings.json: one PreToolUse Bash entry, the test-line hook first and workflow-guard.sh second; step-gate off holds only the test-line hook', () => {
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['step-gate'] = false; return p; });
  try {
    const pre = JSON.parse(readF(on.repo, '.claude/settings.json')).hooks.PreToolUse;
    assert.equal(pre.length, 1);
    assert.equal(pre[0].matcher, 'Bash');
    assert.deepEqual(pre[0].hooks.map((h) => h.type), ['command', 'command']);
    assert.equal(pre[0].hooks[0].command, TEST_LINE_HOOK);
    assert.match(pre[0].hooks[1].command, /workflow-guard\.sh/);
    const preOff = JSON.parse(readF(off.repo, '.claude/settings.json')).hooks.PreToolUse;
    assert.deepEqual(preOff, [{ matcher: 'Bash', hooks: [{ type: 'command', command: TEST_LINE_HOOK }] }]);
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('end to end: the rendered hook blocks a bare vitest run with the one row and its file, and lets the line call run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    mkdirSync(path.join(repo, 'src'), { recursive: true });
    writeFileSync(path.join(repo, 'src/orders.test.ts'), 'export {};\n');
    const hook = (command) => spawnSync(process.execPath, [path.join(repo, '.claude/scripts/test-line-guard.mjs')], {
      cwd: repo, encoding: 'utf8', env: childEnv({ CLAUDE_PROJECT_DIR: repo }),
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: repo }),
    });
    const blocked = hook('pnpm exec vitest run src/orders.test.ts');
    assert.equal(blocked.status, 2, blocked.stderr);
    assert.ok(blocked.stderr.includes('check-slot.mjs one src/orders.test.ts'), blocked.stderr);
    const line = hook('node .claude/scripts/check-slot.mjs one src/orders.test.ts');
    assert.equal(line.status, 0, line.stderr);
    assert.equal(line.stderr, '');
    // #413: the core self-test row "Test review-patch.mjs" passes the hook
    const selftest = hook('node --test .claude/scripts/review-patch.selftest.mjs');
    assert.equal(selftest.status, 0, selftest.stderr);
    assert.equal(selftest.stderr, '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('validator and Codex review texts: plan-validator, validate-plan, validate-implementation, the Limits sentence of each other Codex skill with the one row, and the checklist row', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    assert.ok(readF(repo, '.claude/agents/plan-validator.md').includes(VALIDATOR), 'plan-validator');
    assert.ok(readF(repo, '.codex/skills/validate-plan/SKILL.md').includes(VALIDATOR), 'validate-plan');
    const vi = readF(repo, '.codex/skills/validate-implementation/SKILL.md');
    assert.ok(vi.includes('run lint and the "Test (one file)" row for the touched files') && vi.includes(RETEST), 'validate-implementation');
    const others = readdirSync(path.join(repo, '.codex/skills')).filter((s) => !OWN_SENTENCES.includes(s))
      .filter((s) => existsSync(path.join(repo, '.codex/skills', s, 'SKILL.md')))
      .filter((s) => readF(repo, `.codex/skills/${s}/SKILL.md`).includes('Test (one file)'));
    assert.ok(others.includes('test-review'), others.join(', '));
    for (const s of others) assert.ok(readF(repo, `.codex/skills/${s}/SKILL.md`).includes(LIMITS), s);
    const checklist = readF(SKILL, 'references/checklist.md');
    assert.ok(checklist.includes('| `.claude/scripts/test-line-guard.mjs`, `test-line-guard.selftest.mjs` | core | The Bash hook of every session'));
    assert.ok(checklist.includes('hooks (the core test-line hook, then modules)') && checklist.includes('the `test-line-guard` row'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Codex line texts: pipeline-implement and pipeline-test run the one row and wait in the line; the test review gets one writable root; read-only calls stay read-only', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const s of ['pipeline-implement', 'pipeline-test']) {
      const text = readF(repo, `.codex/skills/${s}/SKILL.md`);
      for (const part of ['check-slot.mjs one', '**Test commands.**', '`~/.cache/claude-check-slots/`', 'Never run it: the plans dashboard runs the full suite as a batch after the merge.',
        'test line wait', 'never write a `- failed:` line for it']) assert.ok(text.includes(part), `${s}: ${part}`);
      assert.ok(!text.includes('the Claude test session runs the full suite'), s);
      assert.match(text, /^description: .*limited to the worktree and the test line folder/m, s);
      assert.ok(!text.includes('`check-slot.mjs` writes outside the worktree'), s);
    }
    // pipeline-test: the "where you are" bullet names the batch, not the pipeline
    const pt = readF(repo, '.codex/skills/pipeline-test/SKILL.md');
    assert.ok(pt.includes('**Do not run the full suite to see where you are.** The plans dashboard runs it as a batch after the merge.'), 'pipeline-test: where you are');
    assert.ok(!pt.includes('The pipeline runs it.'), 'pipeline-test: no old sentence');
    const verify = readF(repo, '.claude/skills/skill-4-verify/SKILL.md');
    const review = linesWith(verify, 'exec --sandbox workspace-write');
    assert.equal(review.length, 1, review.join('\n'));
    assert.ok(review[0].includes('-c sandbox_workspace_write.network_access=false'), review[0]);
    assert.equal(review[0].split(WRITABLE).length - 1, 1, review[0]);
    assert.equal(review[0].split('writable_roots').length - 1, 1, review[0]);
    // validate-implementation runs no full suite: with no "Test (one file)" it runs no test
    const vi = readF(repo, '.codex/skills/validate-implementation/SKILL.md');
    assert.ok(vi.includes('run no test and name that in the report'), 'validate-implementation');
    assert.ok(!vi.includes('the "Test (full)" row'), 'validate-implementation: no Test (full) row');
    const tr = readF(repo, '.codex/skills/test-review/SKILL.md');
    assert.ok(tr.includes('waits in the test line first') && tr.includes('NOT RUN (full suite)'), 'test-review');
    for (const f of ['.claude/skills/skill-4-verify/SKILL.md', '.claude/skills/decision-sheet/SKILL.md']) {
      const calls = linesWith(readF(repo, f), 'validate-implementation').filter((l) => l.includes(' exec '));
      assert.ok(calls.length > 0, f);
      for (const l of calls) {
        assert.ok(l.includes('--sandbox read-only'), `${f}: ${l}`);
        assert.ok(!l.includes('writable_roots'), `${f}: ${l}`);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('codex-step.mjs reads a test line wait line as a sandbox line: the test step goes back to Claude', () => {
  const block = '## Result: done\n\n## Summary\n\n- one test added\n\n## Test runs\n\n- scoped: 1 test files, 3 pass, 0 fail\n- sandbox: src/a.test.mjs — test line wait\n\n## Lint\n\nnot available yet\n';
  assert.deepEqual(parseResult(block, 'test'), { ok: false, reason: 'sandbox: src/a.test.mjs' });
});
