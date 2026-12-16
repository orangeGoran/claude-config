import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import {
  argvOf, askConfig, checkConfig, commandOf, expandHome, lineAsker, loadConfig, parseStartOptions, saveConfig,
} from '../start.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'start-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const GOOD = {
  url: 'http://laptop:4897', tokenFile: '~/.config/claude-test-worker/token',
  repos: ['https://github.com/example/claude-config.git'], name: 'mini', budget: 6, ghLogin: false, bench: 'on',
};

/** Gives an ask function that answers the lines in order, and the questions it got. */
function answers(lines) {
  const asked = [];
  return { asked, ask: async (q) => { asked.push(q); return lines[asked.length - 1] ?? ''; } };
}

test('expandHome changes a leading ~ only', () => {
  assert.equal(expandHome('~/a/b', '/home/ana'), '/home/ana/a/b');
  assert.equal(expandHome('~', '/home/ana'), '/home/ana');
  assert.equal(expandHome('/x/~/y', '/home/ana'), '/x/~/y');
});

test('argvOf builds the worker command line', () => {
  assert.deepEqual(argvOf({ ...GOOD, ghLogin: true, bench: 'off', repos: [...GOOD.repos, 'https://github.com/example/acme-web.git'] }, '/home/ana'), [
    '--url', 'http://laptop:4897', '--token-file', '/home/ana/.config/claude-test-worker/token',
    '--repo', 'https://github.com/example/claude-config.git', '--repo', 'https://github.com/example/acme-web.git',
    '--name', 'mini', '--budget', '6', '--gh-login', '--bench', 'off',
  ]);
  assert.deepEqual(argvOf({ ...GOOD, budget: null, name: '' }, '/h'), [
    '--url', 'http://laptop:4897', '--token-file', '/h/.config/claude-test-worker/token', '--repo', 'https://github.com/example/claude-config.git',
  ]);
});

test('checkConfig uses the worker option check', () => {
  assert.equal(checkConfig(GOOD), null);
  assert.match(checkConfig({ ...GOOD, repos: [] }), /needed/);
  assert.match(checkConfig({ ...GOOD, budget: 99 }), /budget/);
});

test('saveConfig and loadConfig keep the settings; a broken file gives null', () => {
  const f = path.join(tmp, 'sub', 'start.json');
  saveConfig(f, GOOD);
  assert.deepEqual(loadConfig(f), GOOD);
  const bad = path.join(tmp, 'bad.json');
  writeFileSync(bad, '{nope');
  assert.equal(loadConfig(bad), null);
  assert.equal(loadConfig(path.join(tmp, 'missing.json')), null);
});

test('askConfig takes the typed answers', async () => {
  const { ask } = answers(['http://laptop:4897', '', 'https://github.com/example/a.git, https://github.com/example/b.git', 'pc', '6', 'y', 'n']);
  const c = await askConfig(ask, {}, { hostName: 'host', log: () => {} });
  assert.deepEqual(c, {
    url: 'http://laptop:4897', tokenFile: '~/.config/claude-test-worker/token',
    repos: ['https://github.com/example/a.git', 'https://github.com/example/b.git'], name: 'pc', budget: 6, ghLogin: true, bench: 'off',
  });
});

test('askConfig keeps the saved values on Enter and shows them as defaults', async () => {
  const { ask, asked } = answers([]);
  const c = await askConfig(ask, GOOD, { hostName: 'host', log: () => {} });
  assert.deepEqual(c, GOOD);
  assert.ok(asked[0].includes('[http://laptop:4897]'));
  assert.ok(asked[3].includes('[mini]'));
});

test('askConfig asks again after a bad answer', async () => {
  const logs = [];
  const { ask, asked } = answers(['http://laptop:4897', '', '', '', '-', '', '', /* again: */ '', '', 'https://github.com/example/a.git', '', '', '', '']);
  const c = await askConfig(ask, {}, { hostName: 'host', log: (l) => logs.push(l) });
  assert.equal(asked.length, 14);
  assert.match(logs[0], /needed/);
  assert.deepEqual(c.repos, ['https://github.com/example/a.git']);
  assert.equal(c.budget, null);
  assert.equal(c.name, 'host');
});

test('commandOf wraps the worker in caffeinate -i on macOS only', () => {
  const [cmd, args] = commandOf(['--url', 'u'], { platform: 'darwin', hasCaffeinate: true });
  assert.equal(cmd, 'caffeinate');
  assert.equal(args[0], '-i');
  assert.ok(args[2].endsWith(path.join('test-worker', 'worker.mjs')));
  assert.deepEqual(args.slice(3), ['--url', 'u']);
  const [cmd2, args2] = commandOf(['--url', 'u'], { platform: 'linux' });
  assert.equal(cmd2, process.execPath);
  assert.deepEqual(args2.slice(1), ['--url', 'u']);
});

test('parseStartOptions', () => {
  assert.equal(parseStartOptions(['--ask']).ask, true);
  assert.equal(parseStartOptions(['--yes']).yes, true);
  assert.equal(parseStartOptions(['--config', 'x.json']).config, path.resolve('x.json'));
  assert.match(parseStartOptions(['--ask', '--yes']).error, /together/);
  assert.match(parseStartOptions(['--nope']).error, /unknown/);
});

test('lineAsker keeps lines that come before the question, and gives "" after the end', async () => {
  const rl = new EventEmitter();
  const out = { text: '', write(s) { this.text += s; } };
  const ask = lineAsker(rl, out);
  rl.emit('line', 'one');
  rl.emit('line', 'two');
  assert.equal(await ask('A? '), 'one');
  assert.equal(await ask('B? '), 'two');
  const third = ask('C? ');
  rl.emit('line', 'three');
  assert.equal(await third, 'three');
  const fourth = ask('D? ');
  rl.emit('close');
  assert.equal(await fourth, '');
  assert.equal(await ask('E? '), '');
  assert.equal(out.text, 'A? B? C? D? E? ');
});
