import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { bootstrapRepo, readF } from './bootstrap-project-helpers.mjs';

const rows = [
  '| Codex step: mark, check, stays, finish, sort and open (pipeline runs) | `node .claude/scripts/codex-step.mjs <mark or check or stays or finish or sort or open>` |',
  '| Test codex-step.mjs | `node --test .claude/scripts/codex-step.selftest.mjs` |',
];
// the sort and open calls of the Claude test sessions: in the shared allow list of every repo
const sessionRules = ['Bash(node .claude/scripts/codex-step.mjs sort *)', 'Bash(node .claude/scripts/codex-step.mjs open *)'];

test('codex-step script renders with its self-test, rows and allow rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['codex-step.mjs', 'codex-step.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '.claude/scripts/codex-step.selftest.mjs'], { cwd: repo, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /^# fail 0$/m);
    assert.ok(Number(result.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0);
    const agents = readF(repo, 'AGENTS.md');
    for (const row of rows) {
      assert.ok(agents.includes(row), row);
      assert.equal(row.split('|').length, 4);
    }
    assert.ok(agents.includes('the codex-step rows'));
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes('Bash(node --test .claude/scripts/codex-step.selftest.mjs)'));
    for (const rule of sessionRules) assert.ok(allow.includes(rule), rule);
    for (const [file, names] of [['codex-step.mjs', ['process', 'console']], ['codex-step.selftest.mjs', ['process']]]) {
      const text = readF(repo, `.claude/scripts/${file}`);
      for (const name of names) assert.match(text, new RegExp(`^import ${name} from 'node:${name}';$`, 'm'));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('codex module off: the sort and open rules stay in .claude/settings.json; auto-pipeline.sh names no codex-step.mjs', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    for (const rule of sessionRules) assert.ok(allow.includes(rule), rule);
    assert.doesNotMatch(readF(repo, '.claude/scripts/auto-pipeline.sh'), /codex-step\.mjs/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
