import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, mkdirSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeArgs, DENY, envOf, makeHome, defaultModel, promptOf, planPromptOf, exitCodeOf } from '../side-b.mjs';
import { folder } from './ab-helpers.mjs';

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

test('exitCodeOf maps the statuses', () => {
  assert.equal(exitCodeOf('done'), 0);
  assert.equal(exitCodeOf('failed: result error'), 1);
  assert.equal(exitCodeOf('stopped: time'), 1);
  assert.equal(exitCodeOf('stopped: quota'), 3);
  assert.equal(exitCodeOf('stopped: signal', 'SIGINT'), 130);
  assert.equal(exitCodeOf('stopped: signal', 'SIGTERM'), 143);
  assert.equal(exitCodeOf('stopped: signal', 'SIGHUP'), 129);
});
