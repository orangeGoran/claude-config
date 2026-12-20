import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { bootstrapRepo, pipelineBash, pipelineOf, readF, renderedFiles, skillOf, SKILL, NO_JQ } from './bootstrap-project-helpers.mjs';

const rules = ['Bash(node .claude/scripts/ship.mjs preflight *)', 'Bash(node .claude/scripts/ship.mjs case *)'];
const rows = [
  '| Ship: git facts, tree mark, commit, merge and stacked base (pipeline runs) | `node .claude/scripts/ship.mjs <preflight or case or commit or merge or base> --report <report .md>` |',
  '| Test ship.mjs | `node --test .claude/scripts/ship.selftest.mjs` |',
];

test('ship script renders with its self-test, rows and read permissions', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['ship.mjs', 'ship.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '.claude/scripts/ship.selftest.mjs'], { cwd: repo, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /^# fail 0$/m);
    assert.ok(Number(result.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0);
    for (const f of ['AGENTS.md', 'README.md']) for (const row of rows) {
      assert.ok(readF(repo, f).includes(row), `${f}: ${row}`);
      assert.equal(row.split('|').length, 4);
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    for (const rule of [...rules, 'Bash(node --test .claude/scripts/ship.selftest.mjs)']) assert.ok(allow.includes(rule), rule);
    assert.ok(!allow.some((r) => /ship\.mjs (commit|merge)/.test(r)));
    const line = readF(repo, '.claude/scripts/auto-pipeline.sh').split('\n').find((l) => l.startsWith('RUN_EXTRA_ALLOW=('));
    for (const rule of rules) assert.ok(line.includes(rule), rule);
    assert.doesNotMatch(line, /ship\.mjs (commit|merge)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("ship self-test ignores the machine's global git ignore file", () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const ignore = '.env*\n.claude/settings.local.json\n';
    writeFileSync(path.join(dir, 'excludes'), ignore);
    mkdirSync(path.join(dir, 'xdg/git'), { recursive: true });
    writeFileSync(path.join(dir, 'xdg/git/ignore'), ignore);
    const base = { ...process.env }; delete base.NODE_TEST_CONTEXT;
    for (const k of Object.keys(base)) if (k.startsWith('GIT_CONFIG_')) delete base[k];
    const cases = {
      'a config names an ignore file': { ...base, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: path.join(dir, 'excludes') },
      'the default ignore file': { ...base, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: path.join(dir, 'xdg') },
    };
    for (const [name, env] of Object.entries(cases)) {
      const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern', 'left out|staged env', '.claude/scripts/ship.selftest.mjs'], { cwd: repo, env, encoding: 'utf8' });
      assert.equal(result.status, 0, name + ': ' + result.stdout + result.stderr);
      assert.match(result.stdout, /^# fail 0$/m, name);
      assert.ok(Number(result.stdout.match(/^# pass (\d+)$/m)?.[1]) >= 3, name);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship run permissions follow the mode and pin the merge base', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo((p) => { p.git.base = 'main'; return p; });
  try {
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings', 'run_commands'];
    const out = path.join(dir, 'settings.json');
    let pr;
    for (const mode of ['verify', 'commit', 'pr']) {
      const r = pipelineBash(repo, fns, `REPO="$TEST_REPO"; write_run_settings "$OUT" ${mode} "$REPO" x; run_commands`, { TEST_REPO: repo, OUT: out, DASH_LOCAL_REPOS: '' });
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('node .claude/scripts/ship.mjs case --report x.md --base x'));
      assert.ok(!r.stdout.includes('node .claude/scripts/ship.mjs commit'));
      const allow = JSON.parse(readFileSync(out, 'utf8')).permissions.allow;
      assert.ok(allow.includes('Bash(node .claude/scripts/ship.mjs commit --report *)'));
      const merges = allow.filter((s) => s.includes('ship.mjs merge'));
      assert.deepEqual(merges, mode === 'pr' ? ['Bash(node .claude/scripts/ship.mjs merge --report * --base main)'] : []);
      assert.equal(allow.includes('Bash(node .claude/scripts/ship.mjs base --report *)'), mode === 'pr');
      if (mode === 'pr') pr = merges;
    }
    const match = (cmd) => pipelineBash(repo, ['rule_matches'], 'rule_matches "$CMD" "$RULE"', { CMD: cmd, RULE: pr[0] }).status;
    const prefix = 'node .claude/scripts/ship.mjs merge --report /x/.plans/auto-runs/s.md';
    assert.equal(match(`${prefix} --base main`), 0);
    assert.equal(match(`${prefix} --base other`), 1);
    assert.equal(match(`${prefix} --base other --base main`), 0);
    const duplicate = spawnSync(process.execPath, ['.claude/scripts/ship.mjs', 'merge', '--report', '/x/.plans/auto-runs/s.md', '--base', 'other', '--base', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(duplicate.status, 2);
    assert.match(duplicate.stderr, /base/i);
    const verify = readFileSync(path.join(SKILL, 'scripts/verify.mjs'), 'utf8');
    for (const cmd of ['ship.mjs commit --report x.md --plan x.md --mark x --message x', 'ship.mjs merge --report x.md --base ${base}']) assert.ok(verify.includes(cmd), cmd);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship scripts import their globals explicitly', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const [file, names] of [['ship.mjs', ['process', 'console']], ['ship.selftest.mjs', ['process']]]) {
      const text = readF(repo, `.claude/scripts/${file}`);
      for (const name of names) assert.match(text, new RegExp(`^import ${name} from 'node:${name}';$`, 'm'));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('rendered ship instructions cover both optional modules', () => {
  // a render directive is @@NAME@@, @@IF NAME@@, @@IFNOT NAME@@ or @@END@@: the same pattern as the leftover checks of
  // skills/bootstrap-project/scripts/render.mjs (end of renderText()), verify.mjs and upgrade-run.mjs (a change there changes this one);
  // a plain @@ (a diff hunk in test data) is no directive
  const LEFTOVER = /@@[A-Z][A-Z0-9_ ]*@@/;
  assert.ok(LEFTOVER.test('@@END@@') && LEFTOVER.test('@@IF HAS_TICKETS@@') && !LEFTOVER.test('@@ -0,0 +1 @@') && LEFTOVER.test('@@ -0,0 +1 @@\n@@END@@'));
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; p.modules.changelog = false; return p; });
  try {
    const pipeline = pipelineOf(on.repo);
    const start = pipeline.indexOf('ship.mjs case --report <report> --base <base>');
    assert.ok(start >= 0 && start < pipeline.indexOf('git status --porcelain --untracked-files=all'));
    for (const repo of [on.repo, off.repo]) {
      const doc = readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
      const commit = doc.slice(doc.indexOf('6. **Commit**'));
      for (const text of ['ship.mjs commit --report <report> --plan <plan-file> --mark <mark>', 'tree changed']) assert.ok(commit.includes(text), text);
      const ship = skillOf(repo, 'skill-5-ship');
      for (const text of ['ship.mjs preflight', 'ship.mjs merge', 'merge commit:', 'both changed:', 'The push and `gh pr create` stay your own calls.']) assert.ok(ship.includes(text), text);
      assert.ok(readF(repo, 'AGENTS.md').includes('the ship rows'));
      for (const f of renderedFiles(repo)) assert.ok(!LEFTOVER.test(readF(repo, f)), f);
    }
    assert.ok(!skillOf(off.repo, 'skill-5-ship').includes('changelog entry:'));
  } finally { rmSync(on.dir, { recursive: true, force: true }); rmSync(off.dir, { recursive: true, force: true }); }
});
