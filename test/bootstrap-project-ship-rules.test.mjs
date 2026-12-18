import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { bootstrapRepo, pipelineBash, node, NO_JQ } from './bootstrap-project-helpers.mjs';

test('ship commands render with the run permissions and deny checks', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const read = (file) => readFileSync(path.join(repo, file), 'utf8');
    const settings = JSON.parse(read('.claude/settings.json'));
    const rules = ['Bash(node .claude/scripts/ship.mjs preflight *)', 'Bash(node .claude/scripts/ship.mjs case *)'];
    for (const rule of [...rules, 'Bash(node --test .claude/scripts/ship.selftest.mjs)']) assert.ok(settings.permissions.allow.includes(rule), rule);
    assert.ok(!settings.permissions.allow.some((r) => /ship\.mjs (commit|merge)/.test(r)));
    for (const file of ['AGENTS.md', 'README.md']) {
      assert.match(read(file), /\| Ship: git facts, tree mark, commit, merge and stacked base \(pipeline runs\) \| `node .claude\/scripts\/ship\.mjs <preflight or case or commit or merge or base> --report <report .md>` \|/);
      assert.ok(read(file).includes('| Test ship.mjs | `node --test .claude/scripts/ship.selftest.mjs` |'));
    }
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings', 'run_commands'];
    const output = path.join(dir, 'overlay.json');
    for (const mode of ['verify', 'commit', 'pr']) {
      const result = pipelineBash(repo, fns, `REPO="$TEST_REPO"; write_run_settings "$OUT" ${mode} "$REPO" x; printf '%s\n' "${'${RUN_EXTRA_ALLOW[@]}'}"; run_commands`, { OUT: output, TEST_REPO: repo, DASH_LOCAL_REPOS: '' });
      assert.equal(result.status, 0, result.stderr);
      for (const rule of rules) assert.ok(result.stdout.includes(rule), rule);
      assert.ok(result.stdout.includes('node .claude/scripts/ship.mjs case --report x.md --base x'));
      assert.ok(!result.stdout.includes('node .claude/scripts/ship.mjs commit'));
      const allow = JSON.parse(readFileSync(output, 'utf8')).permissions.allow;
      assert.ok(allow.includes('Bash(node .claude/scripts/ship.mjs commit --report *)'));
      assert.equal(allow.includes('Bash(node .claude/scripts/ship.mjs merge --report * --base develop)'), mode === 'pr');
      assert.equal(allow.some((r) => r.includes('ship.mjs merge') && !r.endsWith('--base develop)')), false);
      assert.equal(allow.includes('Bash(node .claude/scripts/ship.mjs base --report *)'), mode === 'pr');
    }
    const file = path.join(repo, '.claude/settings.json');
    for (const command of ['commit', 'merge', 'base']) {
      const changed = structuredClone(settings);
      changed.permissions.deny.push(`Bash(node .claude/scripts/ship.mjs ${command} *)`);
      writeFileSync(file, JSON.stringify(changed));
      const result = node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo);
      assert.ok(JSON.parse(result.stdout).failed.includes('deny-overlay'), command);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
