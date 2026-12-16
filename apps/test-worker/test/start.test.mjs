import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import {
  argvOf, askConfig, checkConfig, commandOf, expandHome, INPUT_ENDED, lineAsker, loadConfig, parseStartOptions, saveConfig, urlError,
} from '../start.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'start-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const GOOD = {
  url: 'http://laptop:4897', tokenFile: '~/.config/claude-test-worker/token',
  repos: ['https://github.com/example/claude-config.git'], name: 'mini', budget: 6, ghLogin: false, bench: 'on',
};

/** Gives an ask function that answers the lines in order (null after the last), and the questions it got. */
function answers(lines) {
  const asked = [];
  return { asked, ask: async (q) => { asked.push(q); return asked.length <= lines.length ? lines[asked.length - 1] : null; } };
}
const quiet = { log: () => {}, hostName: 'host', tokenExists: () => true };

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

test('askConfig: the first start asks 4 questions; Enter takes the origin repo, the host name and "-"', async () => {
  const { ask, asked } = answers(['http://laptop:4897', '', '', '']);
  const c = await askConfig(ask, {}, { ...quiet, originRepo: 'https://github.com/example/claude-config.git' });
  assert.equal(asked.length, 4);
  assert.deepEqual(c, {
    url: 'http://laptop:4897', repos: ['https://github.com/example/claude-config.git'], name: 'host', budget: null,
    tokenFile: '~/.config/claude-test-worker/token', ghLogin: false, bench: 'on',
  });
  assert.equal(checkConfig(c), null);
});

test('askConfig asks only the bad question again, with the reason', async () => {
  const logs = [];
  const { ask, asked } = answers(['', 'laptop:4897', 'http://laptop:4897', '', 'git@github.com:example/a.git', 'my mini', 'mini', '99', '6']);
  const c = await askConfig(ask, {}, { ...quiet, log: (l) => logs.push(l) });
  assert.equal(asked.length, 9);
  assert.deepEqual([asked[0], asked[1], asked[2]].map((q) => q.split(' [')[0].split(':')[0]), ['Dashboard URL', 'Dashboard URL', 'Dashboard URL']);
  assert.ok(logs.some((l) => /no default/.test(l)));
  assert.deepEqual(c.repos, ['https://github.com/example/a.git']);
  assert.equal(c.name, 'mini');
  assert.equal(c.budget, 6);
});

test('askConfig asks the token file only when it is missing, or with all', async () => {
  const one = answers(['http://laptop:4897', 'https://github.com/example/a.git', '', '', '/tmp/tok']);
  const c = await askConfig(one.ask, {}, { ...quiet, tokenExists: (f) => f === '/tmp/tok' });
  assert.equal(one.asked.length, 5);
  assert.equal(c.tokenFile, '/tmp/tok');
  const two = answers(['', '', '', '', '', 'y', 'n']);
  const d = await askConfig(two.ask, GOOD, { ...quiet, all: true });
  assert.equal(two.asked.length, 7);
  assert.ok(two.asked[0].includes('[http://laptop:4897]'));
  assert.deepEqual(d, { ...GOOD, ghLogin: true, bench: 'off' });
});

test('askConfig keeps the saved gh login and speed measure when it does not ask them', async () => {
  const { ask } = answers(['', '', '', '']);
  const c = await askConfig(ask, { ...GOOD, ghLogin: true, bench: 'off' }, quiet);
  assert.equal(c.ghLogin, true);
  assert.equal(c.bench, 'off');
});

test('askConfig throws INPUT_ENDED at the end of the input, and does not loop', async () => {
  const { ask } = answers([]);
  await assert.rejects(askConfig(ask, {}, quiet), { message: INPUT_ENDED });
});

test('urlError', () => {
  assert.equal(urlError('http://laptop:4897'), null);
  assert.match(urlError('laptop:4897'), /http/);
  assert.match(urlError('ftp://x'), /http/);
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

test('lineAsker keeps lines that come before the question, and gives null after the end', async () => {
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
  assert.equal(await fourth, null);
  assert.equal(await ask('E? '), null);
  assert.equal(out.text, 'A? B? C? D? E? ');
});
