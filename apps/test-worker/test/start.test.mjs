import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import {
  argvOf, askConfig, checkConfig, commandOf, expandHome, findDashboards, INPUT_ENDED, peersOf, tailscaleBin, lineAsker, loadConfig, parseStartOptions, saveConfig, saveToken, urlError,
} from '../start.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'start-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const GOOD = {
  url: 'http://laptop:4897', tokenFile: '~/.config/claude-test-worker/token',
  name: 'mini', budget: 6, ghLogin: false, bench: 'on',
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

test('argvOf builds the worker command line with no --repo, also from an old saved repo list (the worker takes every repo)', () => {
  assert.deepEqual(argvOf({ ...GOOD, ghLogin: true, bench: 'off', repos: ['https://github.com/example/claude-config.git'] }, '/home/ana'), [
    '--url', 'http://laptop:4897', '--token-file', '/home/ana/.config/claude-test-worker/token',
    '--name', 'mini', '--budget', '6', '--gh-login', '--bench', 'off', '--open', 'on',
  ]);
  assert.deepEqual(argvOf({ ...GOOD, budget: null, name: '' }, '/h'), [
    '--url', 'http://laptop:4897', '--token-file', '/h/.config/claude-test-worker/token', '--open', 'on',
  ]);
});

test('checkConfig uses the worker option check', () => {
  assert.equal(checkConfig(GOOD), null);
  assert.match(checkConfig({ ...GOOD, url: '' }), /needed/);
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

test('askConfig: the first start asks 3 questions (no repo list); Enter takes the host name and "-"', async () => {
  const { ask, asked } = answers(['http://laptop:4897', '', '']);
  const c = await askConfig(ask, {}, quiet);
  assert.equal(asked.length, 3);
  assert.deepEqual(c, {
    url: 'http://laptop:4897', name: 'host', budget: null,
    tokenFile: '~/.config/claude-test-worker/token', ghLogin: false, bench: 'on',
  });
  assert.equal(checkConfig(c), null);
});

test('askConfig asks only the bad question again, with the reason', async () => {
  const logs = [];
  const { ask, asked } = answers(['', 'laptop:4897', 'http://laptop:4897', 'my mini', 'mini', '99', '6']);
  const c = await askConfig(ask, {}, { ...quiet, log: (l) => logs.push(l) });
  assert.equal(asked.length, 7);
  assert.deepEqual([asked[0], asked[1], asked[2]].map((q) => q.split(' [')[0].split(':')[0]), ['Dashboard URL', 'Dashboard URL', 'Dashboard URL']);
  assert.ok(logs.some((l) => /Type it, for example/.test(l)));
  assert.equal(c.name, 'mini');
  assert.equal(c.budget, 6);
});

test('askConfig asks the token file only when it is missing, or with all', async () => {
  const one = answers(['http://laptop:4897', '', '', '/tmp/tok']);
  const c = await askConfig(one.ask, {}, { ...quiet, tokenExists: (f) => f === '/tmp/tok' });
  assert.equal(one.asked.length, 4);
  assert.equal(c.tokenFile, '/tmp/tok');
  const two = answers(['', '', '', '', 'y', 'n']);
  const d = await askConfig(two.ask, { ...GOOD, repos: ['https://github.com/example/a.git'] }, { ...quiet, all: true });
  assert.equal(two.asked.length, 6);
  assert.ok(two.asked[0].includes('[http://laptop:4897]'));
  assert.deepEqual(d, { ...GOOD, ghLogin: true, bench: 'off' }, 'an old saved repo list is dropped');
});

test('askConfig with a URL asks only the token, and writes a pasted token to the default file', async () => {
  const token = 'a1'.repeat(32), wrote = [];
  const { ask, asked } = answers(['not a token', token]);
  const c = await askConfig(ask, {}, { ...quiet, url: 'http://100.64.0.10:4897', check: async () => 401, tokenExists: () => false, writeToken: (...a) => wrote.push(a) });
  assert.equal(asked.length, 2, 'a bad token asks again; no other question');
  assert.deepEqual(wrote, [['~/.config/claude-test-worker/token', token]]);
  assert.equal(c.url, 'http://100.64.0.10:4897');
  assert.equal(c.name, 'host');
  assert.ok(!JSON.stringify(c).includes(token), 'the settings hold only the file');
  // a token file that is there: Enter keeps it
  const keep = answers(['']);
  const d = await askConfig(keep.ask, GOOD, { ...quiet, url: 'http://100.64.0.11:4897', check: async () => 401, writeToken: () => assert.fail('no write') });
  assert.deepEqual(d, { ...GOOD, url: 'http://100.64.0.11:4897' });
});

test('askConfig with a URL that does not answer asks for the URL', async () => {
  const { ask, asked } = answers(['n', 'http://laptop:4897', '']);
  const c = await askConfig(ask, {}, { ...quiet, url: 'http://100.64.0.10:4897', check: async (u) => (u.includes('laptop') ? 401 : null) });
  assert.match(asked[1], /^Dashboard URL/);
  assert.equal(c.url, 'http://laptop:4897');
});

test('saveToken: only the user can read the file, also when it was there with another mode', () => {
  const f = path.join(tmp, 'sub', 'token');
  saveToken(f, 'x');
  writeFileSync(path.join(tmp, 'open'), 'old', { mode: 0o644 });
  saveToken(path.join(tmp, 'open'), 'new');
  assert.equal(readFileSync(f, 'utf8'), 'x\n');
  for (const p of [f, path.join(tmp, 'open')]) assert.equal(statSync(p).mode & 0o777, 0o600);
});

test('askConfig keeps the saved gh login and speed measure when it does not ask them', async () => {
  const { ask } = answers(['', '', '']);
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
  assert.equal(parseStartOptions(['--url', 'http://100.64.0.10:4897']).url, 'http://100.64.0.10:4897');
  assert.match(parseStartOptions(['--url', 'laptop']).error, /--url/);
  assert.match(parseStartOptions(['--url', 'http://laptop:4897', '--yes']).error, /together/);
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

test('askConfig takes the found dashboard as the URL default and explains the URL', async () => {
  const logs = [];
  const { ask, asked } = answers(['', '', '']);
  const c = await askConfig(ask, {}, { ...quiet, log: (l) => logs.push(l), dashboards: [{ name: 'laptop', url: 'http://100.64.0.10:4897' }] });
  assert.equal(c.url, 'http://100.64.0.10:4897');
  assert.ok(asked[0].includes('[http://100.64.0.10:4897]'));
  assert.ok(logs.some((l) => /gives test runs to this worker/.test(l) && /Found: laptop \(http:\/\/100\.64\.0\.10:4897\)/.test(l)));
});

test('askConfig checks the URL: 401 passes; no answer asks "Use it anyway"', async () => {
  const codes = { 'http://a:4897': null, 'http://b:4897': 401 };
  const logs = [];
  const { ask, asked } = answers(['http://a:4897', 'n', 'http://b:4897', '', '']);
  const c = await askConfig(ask, {}, { ...quiet, log: (l) => logs.push(l), check: async (u) => codes[u] });
  assert.equal(c.url, 'http://b:4897');
  assert.ok(asked[1].startsWith('Use it anyway'));
  assert.ok(logs.some((l) => /Nothing answers at http:\/\/a:4897/.test(l)));
  assert.ok(logs.some((l) => /OK: the dashboard answers/.test(l)));
  const two = answers(['http://a:4897', 'y', '', '']);
  assert.equal((await askConfig(two.ask, {}, { ...quiet, check: async () => 404 })).url, 'http://a:4897');
});

test('peersOf keeps the online peers with an IPv4 address', () => {
  const j = { Peer: {
    a: { DNSName: 'laptop.tail0000.ts.net.', Online: true, TailscaleIPs: ['100.64.0.10', 'fd7a:115c:a1e0::1'] },
    b: { HostName: 'pc', Online: false, TailscaleIPs: ['100.64.0.30'] },
    c: { HostName: 'phone', Online: true, TailscaleIPs: ['fd7a:115c:a1e0::2'] },
  } };
  assert.deepEqual(peersOf(j), [{ name: 'laptop', ip: '100.64.0.10' }]);
  assert.deepEqual(peersOf(null), []);
});

test('findDashboards keeps the peers whose worker port answers 401', async () => {
  const bin = path.join(tmp, 'fake-tailscale');
  writeFileSync(bin, `#!/bin/sh\necho '${JSON.stringify({ Peer: {
    a: { DNSName: 'laptop.x.', Online: true, TailscaleIPs: ['100.64.0.10'] }, b: { DNSName: 'pc.x.', Online: true, TailscaleIPs: ['100.64.0.30'] },
  } })}'\n`, { mode: 0o755 });
  const found = await findDashboards({ bin, port: 4897, check: async (u) => (u === 'http://100.64.0.10:4897' ? 401 : null) });
  assert.deepEqual(found, [{ name: 'laptop', url: 'http://100.64.0.10:4897' }]);
  assert.deepEqual(await findDashboards({ bin: null }), []);
});

test('tailscaleBin: PATH first, then the Mac app, else null', () => {
  assert.equal(tailscaleBin({ which: () => true, exists: () => false }), 'tailscale');
  assert.match(tailscaleBin({ which: () => false, exists: () => true }), /Tailscale\.app/);
  assert.equal(tailscaleBin({ which: () => false, exists: () => false }), null);
});
