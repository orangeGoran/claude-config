// The update of a worker from origin/main: pullCode() on made-up checkouts, and the real command that starts itself again.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pullCode, SUPERVISED, versionOf } from '../update.mjs';
import { UPDATE_STEPS } from '../../dashboard/features/test-workers/worker-port.mjs';
import { coordinator, fixture, TOKEN } from './worker-helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fx = fixture('test-worker-update-');
const { tmp, git } = fx;
after(() => fx.cleanup());
const env = { ...process.env, ...fx.gitEnv };
delete env[SUPERVISED];
delete env.CHECK_SLOT_HELD;
const WORKER_FILE = 'apps/test-worker/worker.mjs';
let n = 0;

/** Makes an origin with the real worker code on main, a seed clone and a worker checkout. `push(file, text)` adds text to a file on origin/main and gives the commit. */
function setup() {
  const dir = mkdtempSync(path.join(tmp, `co-${++n}-`));
  const [origin, seed, checkout] = ['origin.git', 'seed', 'worker'].map((x) => path.join(dir, x));
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'init', '-q', '-b', 'main', seed);
  for (const f of ['apps/test-worker', 'apps/dashboard/core/install-step.mjs', 'skills/bootstrap-project/templates/core/dot-claude/scripts']) {
    mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    cpSync(path.join(ROOT, f), path.join(seed, f), { recursive: true, filter: (x) => path.basename(x) !== 'test' });
  }
  git(seed, 'remote', 'add', 'origin', origin);
  const push = (file, text) => {
    appendFileSync(path.join(seed, file), text);
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'change');
    git(seed, 'push', '-q', 'origin', 'main');
    return git(seed, 'rev-parse', 'HEAD');
  };
  const first = push('README.md', 'made-up\n');
  git(dir, 'clone', '-q', origin, checkout);
  return { checkout, first, push };
}

test('pullCode(): brings the checkout to origin/main; each failed step has its name and keeps the commit', async () => {
  const { checkout, first, push } = setup();
  const said = [];
  const pull = () => pullCode(checkout, { env, log: (l) => said.push(l) });
  assert.equal(await versionOf(checkout, env), first);
  const second = push(WORKER_FILE, '// new\n');
  assert.equal(await pull(), null);
  assert.equal(await versionOf(checkout, env), second);
  assert.equal(await pull(), null, 'up to date is good too');

  push('README.md', 'more\n');
  writeFileSync(path.join(checkout, 'README.md'), 'a local change\n');
  assert.equal(await pull(), 'merge');
  assert.equal(readFileSync(path.join(checkout, 'README.md'), 'utf8'), 'a local change\n', 'local work stays');
  git(checkout, 'checkout', '-q', '--', 'README.md');
  git(checkout, 'checkout', '-q', '-b', 'other');
  assert.equal(await pull(), 'branch');
  git(checkout, 'checkout', '-q', 'main');
  assert.equal(await versionOf(checkout, env), second);
  push(WORKER_FILE, 'this is no code(\n');
  assert.equal(await pull(), 'check');
  git(checkout, 'remote', 'set-url', 'origin', path.join(tmp, 'gone.git'));
  assert.equal(await pull(), 'fetch');
  assert.equal(said.length, 4);
  assert.deepEqual(['branch', 'fetch', 'merge', 'check'], [...UPDATE_STEPS]);
});

test('makeWorker: a failed update goes out with the next poll, and the worker asks for work again', async () => {
  const c = await coordinator({ next: (i) => (i === 1 ? { update: true } : null) });
  const { w } = fx.worker(c, { version: 'a'.repeat(40), pull: async () => 'merge' });
  const loop = w.loop();
  try {
    for (let i = 0; i < 200 && c.calls.next.length < 3; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual([c.calls.next[0].caps, c.calls.next[0].ver, c.calls.next[0].updateError], ['patch,snapshot,update', 'a'.repeat(40), undefined]);
    assert.equal(c.calls.next[1].updateError, 'merge');
  } finally { w.stop(); assert.equal(await loop, undefined); await c.close(); }
});

test('the command: two updates in a row start the worker again with the new code under the same process; SIGTERM ends it with exit 0', async () => {
  const { checkout, first, push } = setup();
  const shas = [first];
  let asked = 0;
  // the update is asked at the first poll of each commit; a new commit is on origin before it
  const c = await coordinator({ next: () => {
    const ver = c.calls.next.at(-1).ver;
    if (asked >= 2 || ver !== shas.at(-1)) return null;
    asked++;
    shas.push(push(WORKER_FILE, `// update ${asked}\n`));
    return { update: true };
  } });
  const tokenFile = path.join(checkout, '..', 'token');
  writeFileSync(tokenFile, TOKEN + '\n');
  const child = spawn(process.execPath, [WORKER_FILE, '--url', c.url, '--token-file', tokenFile, '--home', path.join(checkout, '..', 'home'), '--bench', 'off', '--page', 'off'],
    { cwd: checkout, env: { ...env, CHECK_SLOT_DIR: path.join(checkout, '..', 'pool') }, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const ended = new Promise((r) => child.on('exit', r));
  try {
    for (let i = 0; i < 600 && !(shas.length === 3 && c.calls.next.at(-1).ver === shas[2]); i++) await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual([...new Set(c.calls.next.map((x) => x.ver))], shas, err);
    assert.equal(child.exitCode, null, 'the first process is still there');
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 0, err);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    await c.close();
  }
});
