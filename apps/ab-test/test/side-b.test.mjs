import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeArgs, DENY, envOf, setupEnv, makeHome, makeSetupHome, defaultModel, promptOf, planPromptOf, exitCodeOf, rescanRun, runB, KILL_WAIT_MS } from '../side-b.mjs';
import { KILL_WAIT_MS as SANDBOX_KILL_WAIT_MS } from '../sandbox.mjs';
import { folder, writeTargets } from './ab-helpers.mjs';

const repo = '/tmp/made-up/claude-config';
const sandbox = '/tmp/made-up/ab/9001';

test('claudeArgs holds the permission mode, no MCP, the deny list and no model by default', () => {
  const a = claudeArgs({ model: null, repo, sandbox });
  const text = a.join(' ');
  assert.ok(text.includes('--permission-mode acceptEdits'));
  assert.ok(a.includes('--strict-mcp-config'));
  // the expected rules are literals, so a rule removed from DENY() fails here
  const expected = [
    'Bash(git push*)', 'Bash(gh *)', 'Bash(curl *)', 'Bash(wget *)', 'Bash(ssh *)', 'Bash(scp *)', 'Bash(sudo *)',
    'Bash(pkill*)', 'Bash(killall*)', 'Bash(rm -rf /*)', 'Bash(rm -rf ~*)', 'WebFetch', 'WebSearch',
    'Read(//tmp/made-up/claude-config/**)', 'Glob(//tmp/made-up/claude-config/**)', 'Grep(//tmp/made-up/claude-config/**)',
    'Read(//tmp/made-up/ab/9001/runs/a-*/**)', 'Glob(//tmp/made-up/ab/9001/runs/a-*/**)', 'Grep(//tmp/made-up/ab/9001/runs/a-*/**)',
    'Read(//tmp/made-up/ab/9001/judge/**)', 'Glob(//tmp/made-up/ab/9001/judge/**)', 'Grep(//tmp/made-up/ab/9001/judge/**)',
    'Read(//tmp/made-up/ab/9001/ticket.json)',
  ];
  assert.deepEqual(DENY(repo, sandbox), expected);
  assert.deepEqual(a.slice(a.indexOf('--disallowedTools') + 1), expected);
  assert.ok(!a.includes('--model'));
  assert.ok(!text.includes('bypassPermissions'));
  assert.deepEqual(claudeArgs({ model: 'claude-test-1', repo, sandbox }).slice(4, 6), ['--model', 'claude-test-1']);
});

test('DENY and claudeArgs also deny the other worktrees of the main checkout', () => {
  const others = ['/tmp/made-up/worktrees/claude-config/x-slug'];
  const rules = ['Read(//tmp/made-up/worktrees/claude-config/x-slug/**)', 'Glob(//tmp/made-up/worktrees/claude-config/x-slug/**)', 'Grep(//tmp/made-up/worktrees/claude-config/x-slug/**)'];
  for (const r of rules) assert.ok(DENY(repo, sandbox, others).includes(r), r);
  const a = claudeArgs({ model: null, repo, sandbox, others });
  for (const r of rules) assert.ok(a.slice(a.indexOf('--disallowedTools') + 1).includes(r), r);
});

test('envOf keeps only the allowlist and sets the run values', () => {
  const env = { PATH: '/usr/bin', GH_TOKEN: 'gh-test-0000', CLAUDE_CONFIG_DIR: '/tmp/cfg', ANTHROPIC_API_KEY: 'sk-test-0000', CHECK_SLOT_DIR: '/tmp/x-pool', DASH_PORT: '4911' };
  const out = envOf({ env, home: '/tmp/h', mark: '9001-b-1' });
  assert.deepEqual(out, { PATH: '/usr/bin', HOME: '/tmp/h', AB_RUN: '9001-b-1', CHECK_SLOT_NO_REMOTE: '1', CHECK_SLOT_DIR: '/tmp/x-pool' });
});

/** A target object built by hand (past readTargets()), with harness names in `env` that envOf() must not let through. */
const TARGET = {
  key: 'web', node: '/opt/made-up/node20/bin', store: null, envKeys: ['FAKE_JEST_0'], deny: [],
  env: { PNPM_MADE_UP: 'yes', HOME: '/tmp/evil-home', AB_RUN: 'evil', CHECK_SLOT_NO_REMOTE: '0', CHECK_SLOT_DIR: '/tmp/evil-pool' },
};

test('envOf with a target puts its node folder first on PATH, copies envKeys, sets env and keeps the harness values', () => {
  const env = { PATH: '/usr/bin', GH_TOKEN: 'gh-test-0000', FAKE_JEST_0: '{"testResults":[]}', CHECK_SLOT_DIR: '/tmp/x-pool' };
  const out = envOf({ env, home: '/tmp/h', mark: '9001-b-1', target: TARGET });
  assert.equal(out.PATH, '/opt/made-up/node20/bin:/usr/bin');
  assert.equal(out.FAKE_JEST_0, '{"testResults":[]}');
  assert.equal(out.PNPM_MADE_UP, 'yes');
  assert.equal('GH_TOKEN' in out, false);
  assert.equal(out.HOME, '/tmp/h');
  assert.equal(out.AB_RUN, '9001-b-1');
  assert.equal(out.CHECK_SLOT_NO_REMOTE, '1');
  assert.equal(out.CHECK_SLOT_DIR, '/tmp/x-pool');
  assert.equal('npm_config_store_dir' in out, false);
});

test('envOf with a target store gives B the same pnpm store as the setup', () => {
  const out = envOf({ env: { PATH: '/usr/bin' }, home: '/tmp/h', mark: 'm', target: { ...TARGET, store: '/opt/made-up/pnpm-store', env: { npm_config_store_dir: '/tmp/evil' } } });
  assert.equal(out.npm_config_store_dir, '/opt/made-up/pnpm-store');
});

test('setupEnv has the isolated home, the store and the same allowlist', () => {
  const env = { PATH: '/usr/bin', LANG: 'en_US.UTF-8', GH_TOKEN: 'gh-test-0000', CHECK_SLOT_DIR: '/tmp/x-pool' };
  const out = setupEnv({ env, target: { ...TARGET, store: '/opt/made-up/pnpm-store' }, home: '/tmp/ab/runs/b-1/setup-home' });
  assert.equal(out.HOME, '/tmp/ab/runs/b-1/setup-home');
  assert.notEqual(out.HOME, os.homedir());
  assert.equal(out.AB_RUN, 'setup');
  assert.equal(out.npm_config_store_dir, '/opt/made-up/pnpm-store');
  assert.equal(out.LANG, 'en_US.UTF-8');
  assert.equal('GH_TOKEN' in out, false);
});

test('DENY and claudeArgs deny the extra paths of a target', () => {
  const extra = ['/tmp/made-up/shop-api'];
  const rules = ['Read(//tmp/made-up/shop-api/**)', 'Glob(//tmp/made-up/shop-api/**)', 'Grep(//tmp/made-up/shop-api/**)'];
  for (const r of rules) assert.ok(DENY(repo, sandbox, [], extra).includes(r), r);
  const a = claudeArgs({ model: null, repo, sandbox, extra });
  for (const r of rules) assert.ok(a.slice(a.indexOf('--disallowedTools') + 1).includes(r), r);
  assert.ok(!DENY(repo, sandbox).some((r) => r.includes('shop-api')));
});

test('KILL_WAIT_MS of side-b.mjs is the one of sandbox.mjs', () => {
  assert.equal(KILL_WAIT_MS, SANDBOX_KILL_WAIT_MS);
  assert.equal(KILL_WAIT_MS, 10000);
});

test('makeSetupHome makes an empty folder with no keychain link', (t) => {
  const dir = folder(t);
  const home = makeSetupHome(dir);
  assert.equal(home, path.join(dir, 'setup-home'));
  assert.deepEqual(readdirSync(home), []);
});

test('envOf with no CHECK_SLOT_DIR gives the pool of the real home', () => {
  const out = envOf({ env: { PATH: '/usr/bin' }, home: '/tmp/h', mark: 'm' });
  assert.equal(out.CHECK_SLOT_DIR, path.join(os.homedir(), '.cache', 'claude-check-slots'));
});

test('makeHome makes only the keychain symlink', (t) => {
  const dir = folder(t);
  const realHome = folder(t);
  const home = makeHome(dir, realHome);
  assert.deepEqual(readdirSync(home), ['Library']);
  assert.deepEqual(readdirSync(path.join(home, 'Library')), ['Keychains']);
  assert.ok(lstatSync(path.join(home, 'Library', 'Keychains')).isSymbolicLink());
  assert.equal(readlinkSync(path.join(home, 'Library', 'Keychains')), path.join(realHome, 'Library', 'Keychains'));
});

test('defaultModel reads the model key and gives null without one', (t) => {
  const home = folder(t);
  assert.equal(defaultModel(home), null);
  mkdirSync(path.join(home, '.claude'));
  writeFileSync(path.join(home, '.claude', 'settings.json'), '{"theme":"dark"}');
  assert.equal(defaultModel(home), null);
  writeFileSync(path.join(home, '.claude', 'settings.json'), '{"model":"claude-test-1"}');
  assert.equal(defaultModel(home), 'claude-test-1');
});

test('promptOf starts with the fixed sentence and holds the ticket', () => {
  const p = promptOf({ number: 9001, title: 'Ana Example adds a button', body: 'Add a button that says hello.' });
  assert.ok(p.startsWith('Implement this ticket in the repository in the current folder. Do not commit.'));
  assert.ok(p.includes('Ticket #9001: Ana Example adds a button'));
  assert.ok(p.includes('Add a button that says hello.'));
});

test('planPromptOf starts with the fixed plan line, holds the plan text and no ticket title', () => {
  const p = planPromptOf({ path: '.plans/x.md', text: '# Plan x\n\n1. Add the button.\n', sha: 'f00' });
  assert.ok(p.startsWith('Implement this plan in the repository in the current folder. Do not commit.\n\n'));
  assert.ok(p.includes('# Plan x\n\n1. Add the button.\n'));
  assert.ok(!p.includes('Ticket #'));
  assert.ok(!p.includes('Ana Example adds a button'));
});

const MIN = 60000;
const at = (m) => new Date(Date.UTC(2026, 11, 1, 10, 0, 0) + m * MIN).toISOString();
// a B log: one Bash call per entry of `calls` ({ m, command }), each with its result at the same minute
const bLog = (calls) => [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  ...calls.flatMap(({ m, command }, i) => [
    { type: 'assistant', timestamp: at(m), message: { id: `m${i}`, content: [{ type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command } }] } },
    { type: 'user', timestamp: at(m), message: { content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: 'ok' }] } },
  ]),
  { type: 'result', is_error: false, session_id: 's-1' },
].map((o) => JSON.stringify(o)).join('\n') + '\n';

const OLD_LEAK = { suspect: true, lines: ['Bash: cd apps/web; ls ../..'] };
const OLD_METRICS = { v: 1, ticket: 9001, pr: 42, side: 'b', n: 1, status: 'done', wallMin: 40, tokens: { input: 100, output: 20 }, costUsd: 0.5, leak: OLD_LEAK };

/** A sandbox with ticket.json and runs/b-1 (its tree, log.jsonl and an old metrics.json with a suspected leak). */
function rescanSandbox(t, { log = bLog([{ m: 0, command: 'npm test' }, { m: 40, command: 'cd apps/web; ls ../..' }]), metrics = OLD_METRICS } = {}) {
  const dir = folder(t);
  const runDir = path.join(dir, 'runs', 'b-1');
  mkdirSync(path.join(runDir, 'tree', 'apps', 'web'), { recursive: true });
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify({ number: 9001, pr: 42, title: 'Ana Example adds a button' }));
  if (log !== null) writeFileSync(path.join(runDir, 'log.jsonl'), log);
  if (metrics !== null) writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  return { dir, file: path.join(runDir, 'metrics.json') };
}
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

test('rescanRun rewrites activeMin, leak and leakBefore and keeps every other key', (t) => {
  const { dir, file } = rescanSandbox(t);
  const out = rescanRun({ dir, n: 1, repo: null });
  // 2 Bash calls 40 min apart with no open call between them: the gap counts 10
  assert.deepEqual(out, { n: 1, activeMin: 10, leak: { suspect: false, lines: [] }, leakBefore: OLD_LEAK });
  const m = readJson(file);
  assert.equal(m.activeMin, 10);
  assert.deepEqual(m.leak, { suspect: false, lines: [] });
  assert.deepEqual(m.leakBefore, OLD_LEAK);
  const { activeMin, leak, leakBefore, ...rest } = m;
  const { leak: oldLeak, ...oldRest } = OLD_METRICS;
  assert.deepEqual(rest, oldRest);
  // activeMin goes after wallMin, as buildMetrics() writes it
  assert.equal(Object.keys(m).indexOf('activeMin'), Object.keys(m).indexOf('wallMin') + 1);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  // a second rescan keeps the first old value
  rescanRun({ dir, n: 1, repo: null });
  assert.deepEqual(readJson(file).leakBefore, OLD_LEAK);
});

test('rescanRun reads the deny paths of the ticket target through root', (t) => {
  const deny = '/tmp/made-up/shop-api';
  const { dir, file } = rescanSandbox(t, { log: bLog([{ m: 0, command: `cat ${deny}/README.md` }, { m: 1, command: 'ls' }]) });
  const ticket = readJson(path.join(dir, 'ticket.json'));
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify({ ...ticket, target: 'web' }));
  const root = folder(t);
  writeTargets(root, { web: { root: '/tmp/made-up/shop-web', deny: [deny] } });
  const out = rescanRun({ dir, n: 1, repo: null, root });
  assert.equal(out.leak.suspect, true);
  assert.ok(readJson(file).leak.lines[0].includes(deny));
});

test('rescanRun gives activeMin null for a log with fewer than 2 timestamps', (t) => {
  const { dir, file } = rescanSandbox(t, { log: bLog([]) });
  assert.equal(rescanRun({ dir, n: 1, repo: null }).activeMin, null);
  assert.equal(readJson(file).activeMin, null);
});

test('rescanRun with no log or no metrics throws and frees the lock', (t) => {
  const noLog = rescanSandbox(t, { log: null });
  assert.throws(() => rescanRun({ dir: noLog.dir, n: 1, repo: null }), (e) => e.message === 'b-1 has no log.jsonl' && e.refused === true && e.missing === true);
  assert.equal(existsSync(path.join(noLog.dir, '.lock')), false);
  assert.deepEqual(readJson(noLog.file), OLD_METRICS);
  const noMetrics = rescanSandbox(t, { metrics: null });
  assert.throws(() => rescanRun({ dir: noMetrics.dir, n: 1, repo: null }), (e) => e.message === 'b-1 has no metrics.json' && e.missing === true);
  assert.equal(existsSync(path.join(noMetrics.dir, '.lock')), false);
});

test('rescanRun refuses a sandbox that another live process holds and leaves metrics.json unchanged', (t) => {
  const { dir, file } = rescanSandbox(t);
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'b-9' });
  writeFileSync(path.join(dir, '.lock'), lock);
  const before = readFileSync(file, 'utf8');
  assert.throws(() => rescanRun({ dir, n: 1, repo: null }), (e) => e.refused === true && e.missing === false && /sandbox busy: b-9/.test(e.message));
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.equal(readFileSync(path.join(dir, '.lock'), 'utf8'), lock);
});

test('runB refuses a sandbox with judge v3 tests, starts no claude and frees the lock', async (t) => {
  const dir = folder(t);
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify({ number: 9001, pr: 42, base: 'b0', merge: 'm0' }));
  mkdirSync(path.join(dir, 'judge', 'v3', 'claude', 'tests'), { recursive: true });
  const marker = path.join(dir, 'claude-started');
  const claude = path.join(dir, 'fake-claude');
  writeFileSync(claude, `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
  await assert.rejects(
    runB({ dir, repo: '/tmp/made-up/claude-config', claude, quota: async () => ({ go: true }), deps: { otherWorktrees: () => [] } }),
    (e) => e.refused === true && e.message === 'judge v3 tests exist: the implementers must run before judge3',
  );
  assert.equal(existsSync(marker), false);
  assert.equal(existsSync(path.join(dir, 'runs')), false);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  // the check runs under the lock: with a live judge3 lock the busy lock answers first, and the lock stays
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'judge3' });
  writeFileSync(path.join(dir, '.lock'), lock);
  await assert.rejects(
    runB({ dir, repo: '/tmp/made-up/claude-config', claude, quota: async () => ({ go: true }), deps: { otherWorktrees: () => [] } }),
    (e) => /^sandbox busy: judge3/.test(e.message),
  );
  assert.equal(readFileSync(path.join(dir, '.lock'), 'utf8'), lock);
  assert.equal(existsSync(marker), false);
});

test('rescanRun checks the lock before reading any sandbox input', (t) => {
  for (const missing of ['ticket', 'log', 'metrics']) {
    const s = rescanSandbox(t, { log: missing === 'log' ? null : undefined, metrics: missing === 'metrics' ? null : undefined });
    if (missing === 'ticket') writeFileSync(path.join(s.dir, 'ticket.json'), '{');
    const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'b-9' });
    writeFileSync(path.join(s.dir, '.lock'), lock);
    assert.throws(() => rescanRun({ dir: s.dir, n: 1, repo: null }), (e) => e.refused === true && /sandbox busy: b-9/.test(e.message), missing);
    assert.equal(readFileSync(path.join(s.dir, '.lock'), 'utf8'), lock);
  }
});

test('exitCodeOf maps the statuses', () => {
  assert.equal(exitCodeOf('done'), 0);
  assert.equal(exitCodeOf('failed: result error'), 1);
  assert.equal(exitCodeOf('stopped: time'), 1);
  assert.equal(exitCodeOf('stopped: quota'), 3);
  assert.equal(exitCodeOf('stopped: signal', 'SIGINT'), 130);
  assert.equal(exitCodeOf('stopped: signal', 'SIGTERM'), 143);
  assert.equal(exitCodeOf('stopped: signal', 'SIGHUP'), 129);
});
