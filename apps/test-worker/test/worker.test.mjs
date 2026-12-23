// test-worker: macos-only
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import {
  BACKOFF_MS, checkedLookup, cleanHome, main, openCommand, openInBrowser, parseOptions, POLL_TIMEOUT_MS, REFUSED, stamp, tailOf, takeLock, urlOk,
} from '../worker.mjs';
import { BENCH_V, writeScore } from '../bench.mjs';
import { normalizeOrigin } from '../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { coordinator, FAKE_INSTALL, FAKE_SUITE, fixture, TOKEN, WORKER } from './worker-helpers.mjs';

const fx = fixture();
const { tmp, git } = fx;
let origin; let seed; let commit; let key; const shas = {};

before(() => {
  ({ origin, seed, commit, key } = fx.repo('origin'));
  shas.main = commit('main');
  shas.red = commit('red', { exitCode: '1' });
  shas.oldWrapper = commit('old-wrapper', { wrapper: false });
  shas.gone = commit('gone', { files: { 'gone.txt': 'gone\n' } });
});

after(() => fx.cleanup());

/** Makes a worker of the fixture for the origin of this file (see worker() of worker-helpers.mjs). */
const worker = (c, { repos = [normalizeOrigin(origin)], ...over } = {}) => fx.worker(c, { repos, ...over });
const job = (sha, over = {}) => fx.job(origin, sha, over);
/** The numbered warm folders of the origin in `home`. */
const warm = (home) => (existsSync(path.join(home, 'trees', key)) ? readdirSync(path.join(home, 'trees', key)).filter((x) => /^\d+$/.test(x)) : []);

test('a job of an allowed origin runs at its sha and posts done with the code, the real job folder and no done line', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 1);
    const d = c.calls.done[0];
    assert.equal(d.id, j.id);
    assert.equal(d.code, 0);
    assert.equal(d.root, realpathSync(path.join(home, 'trees', key, '1')));
    assert.match(d.output, /shard 1\/3 part=- noremote=1 cwd=/, 'a worker job never spills again');
    assert.match(d.output, /shard 3\/3/);
    assert.doesNotMatch(d.output, /\[check-slot\] done: exit/);
    assert.ok(c.calls.beat.length >= 1, 'a beat at once');
    assert.equal(existsSync(path.join(home, 'trees', key, '1.busy')), false, 'the warm folder is free again');
    assert.deepEqual(readdirSync(path.join(home, 'jobs')), [], 'no output file stays');
    const red = job(shas.red);
    await w.runJob(red);
    assert.equal(c.calls.done[1].code, 1);
    assert.equal(c.calls.auth.every((a) => a === 'Bearer ' + TOKEN), true);
  } finally { await c.close(); }
});

test('CHECK_SLOT_PART=2/3 runs only shard 2 of a 3-shard suite, and the test command does not get CHECK_SLOT_PART', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job(shas.main, { part: 2, parts: 3 }));
    const out = c.calls.done[0].output;
    assert.match(out, /shard 2\/3 part=- /);
    assert.doesNotMatch(out, /shard 1\/3/);
  } finally { await c.close(); }
});

test('no --repo (an empty list) → the worker takes the origin that the dashboard sends and runs the part', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c, { repos: [] });
    await w.runJob(job(shas.main));
    assert.equal(c.calls.done.length, 1);
    assert.equal(c.calls.done[0].refused, undefined, 'no refusal');
    assert.equal(c.calls.done[0].code, 0);
  } finally { await c.close(); }
});

test('parseOptions: --repo is optional (no --repo: an empty list, every origin); a bad --repo is still an error', () => {
  const base = ['--url', 'https://mini.example.test', '--token-file', '/tmp/token'];
  assert.deepEqual(parseOptions(base).repos, []);
  assert.deepEqual(parseOptions([...base, '--repo', 'git@github.com:example/a.git']).repos, ['https://github.com/example/a.git']);
  assert.match(parseOptions([...base, '--repo', 'https://ana:sk-test-0000@github.com/example/a.git']).error, /--repo/);
  assert.match(parseOptions(['--url', 'https://mini.example.test']).error, /--url and --token-file are needed/);
});

test('an origin not in --repo → refused, no clone', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c, { repos: ['https://github.com/example/other.git'] });
    await w.runJob(job(shas.main));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.origin]);
    assert.equal(existsSync(path.join(home, 'repos')), false);
  } finally { await c.close(); }
});

test('an offer option that is not on the list → refused before the clone; a name pattern runs', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    await w.runJob(job(shas.main, { args: ['--import=data:text/javascript,process.exit(7)'] }));
    await w.runJob(job(shas.main, { args: ['../outside.test.mjs'] }));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.args, REFUSED.args]);
    assert.equal(existsSync(path.join(home, 'repos')), false, 'nothing was cloned');
    await w.runJob(job(shas.main, { args: ['--test-name-pattern=jobState'] }));
    assert.equal(c.calls.done[2].refused, undefined);
  } finally { await c.close(); }
});

test('on linux: a job with os darwin or with no os → needs macos before the clone; os any runs; on darwin os darwin runs', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c, { platform: 'linux' });
    await w.runJob(job(shas.main, { os: 'darwin' }));
    await w.runJob(job(shas.main));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.os, REFUSED.os]);
    assert.equal(REFUSED.os, 'needs macos');
    assert.equal(existsSync(path.join(home, 'repos')), false, 'nothing was cloned');
    await w.runJob(job(shas.main, { os: 'any' }));
    assert.equal(c.calls.done[2].refused, undefined);
    assert.equal(c.calls.done[2].code, 0);
    const mac = worker(c, { platform: 'darwin' });
    await mac.w.runJob(job(shas.main, { os: 'darwin' }));
    assert.equal(c.calls.done[3].refused, undefined);
    assert.equal(c.calls.done[3].code, 0);
  } finally { await c.close(); }
});

test('a sha that origin lacks, and a sha of a deleted branch that the warm clone still has → commit not on origin', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job('d'.repeat(40)));
    await w.runJob(job(shas.gone));
    assert.equal(c.calls.done[1].code, 0, 'the gone branch still exists here');
    git(seed, 'push', '-q', 'origin', '--delete', 'gone');
    await w.runJob(job(shas.gone));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.commit, undefined, REFUSED.commit]);
  } finally {
    git(seed, 'push', '-q', 'origin', 'gone');
    await c.close();
  }
});

test('an old wrapper is refused', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job(shas.oldWrapper));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.wrapper]);
  } finally { await c.close(); }
});

test('a fetch that fails → setup failed with the step, the exit code and the error text of git', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    await w.runJob(job(shas.oldWrapper));
    const repos = path.join(home, 'repos');
    git(path.join(repos, readdirSync(repos)[0]), 'remote', 'set-url', 'origin', path.join(tmp, 'gone.git'));
    await w.runJob(job(shas.oldWrapper));
    const d = c.calls.done[1];
    assert.equal(d.refused, REFUSED.setup);
    assert.deepEqual([d.detail.step, d.detail.code, d.detail.timedOut], ['fetch', 128, false]);
    assert.match(d.detail.text, /gone\.git/);
  } finally { await c.close(); }
});

// --- patch jobs (a run with uncommitted changes) ---

/** Gives the patch (a Buffer) of the changes that `edit(dir)` makes on a fresh clone at `sha` (git diff-index, as the wrapper). */
function makePatch(sha, edit) {
  const dir = mkdtempSync(path.join(tmp, 'patch-'));
  try {
    git(tmp, 'clone', '-q', origin, dir);
    git(dir, 'checkout', '-q', '--detach', sha);
    edit(dir);
    git(dir, 'add', '-A');
    return execFileSync('git', ['diff-index', '--cached', '-p', '--binary', '--full-index', sha, '--'], { cwd: dir, env: { ...process.env, ...fx.gitEnv } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
/** A coordinator option that serves `bytes` (or `serve`, when given) for the patch download. */
const serving = (bytes, serve = bytes) => ({ patch: () => ({ code: 200, bytes: serve }) });
const patchJob = (bytes, over = {}) => job(shas.main, { patch: { sha256: sha256(bytes), bytes: bytes.length }, ...over });

test('a patch job runs the suite on the patched tree (a changed tracked file and a new file) and posts done; the poll sends caps=patch,snapshot', async () => {
  const bytes = makePatch(shas.main, (d) => {
    writeFileSync(path.join(d, 'fake-suite.mjs'), "console.log('patched-value');\n" + FAKE_SUITE);
    writeFileSync(path.join(d, 'new.test.mjs'), 'export {};\n');
  });
  const c = await coordinator(serving(bytes));
  try {
    const lines = [];
    const { w, home } = worker(c, { log: (l) => lines.push(l) });
    const j = patchJob(bytes);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 1);
    assert.equal(c.calls.done[0].refused, undefined);
    assert.equal(c.calls.done[0].code, 0);
    assert.match(c.calls.done[0].output, /patched-value/);
    assert.match(lines[0], / full \(patch\)$/);
    assert.deepEqual(c.calls.patch, [{ id: j.id, name: 'mini' }]);
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false, 'the patch file is gone after done');
    // the poll
    const p = worker(c);
    const loop = p.w.loop();
    while (c.calls.next.length === 0) await new Promise((r) => setTimeout(r, 20));
    p.w.stop();
    await loop;
    assert.equal(c.calls.next[0].caps, 'patch,snapshot');
  } finally { await c.close(); }
});

test('a patch whose bytes do not match the sha256, one that does not apply, and a longer answer → patch failed, no test starts', async () => {
  const good = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  // made on red (exit-code 1), so its old line is not in main (exit-code 0)
  const noApply = makePatch(shas.red, (d) => writeFileSync(path.join(d, 'exit-code'), '7'));
  // a valid patch of the same length that applies too: only the sha256 check can refuse it
  const other = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'CHANGED\n'));
  assert.equal(other.length, good.length);
  assert.notDeepEqual(other, good);
  const cases = [
    { bytes: good, serve: Buffer.concat([good.subarray(0, -1), Buffer.from('x')]) },
    { bytes: good, serve: other },
    { bytes: noApply, serve: noApply },
    { bytes: good, serve: Buffer.concat([good, Buffer.from('more')]) },
  ];
  for (const [i, k] of cases.entries()) {
    const c = await coordinator(serving(k.bytes, k.serve));
    try {
      const log = path.join(tmp, `log-patch-${i}`);
      const { w } = worker(c, { env: { FAKE_LOG: log } });
      await w.runJob(patchJob(k.bytes));
      assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.patch]);
      assert.equal(REFUSED.patch, 'patch failed');
      assert.equal(existsSync(log), false, 'the suite never started');
    } finally { await c.close(); }
  }
});

test('a patch file that cannot be written → patch failed (not a lost job), no test starts, the link is gone', async () => {
  const bytes = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  const c = await coordinator(serving(bytes));
  try {
    const log = path.join(tmp, 'log-patch-nowrite');
    const { w, home } = worker(c, { env: { FAKE_LOG: log } });
    const j = patchJob(bytes);
    // the patch file path is a link into a folder that does not exist: the write fails with ENOENT
    const file = path.join(home, 'jobs', `${j.id}.patch`);
    mkdirSync(path.dirname(file), { recursive: true });
    symlinkSync(path.join(tmp, 'no-such-folder', 'x.patch'), file);
    await w.runJob(j);
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.patch]);
    assert.equal(existsSync(log), false, 'the suite never started');
    assert.throws(() => lstatSync(file), /ENOENT/);
  } finally { await c.close(); }
});

test('a 410 on the download → no test starts, no done, the warm folder and the patch file are gone', async () => {
  const bytes = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  const c = await coordinator({ patch: () => ({ code: 410 }) });
  try {
    const log = path.join(tmp, 'log-patch-410');
    const { w, home } = worker(c, { env: { FAKE_LOG: log } });
    const j = patchJob(bytes);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 0);
    assert.equal(existsSync(log), false);
    assert.deepEqual(warm(home), [], 'a stopped job drops its warm folder');
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false);
  } finally { await c.close(); }
});

test('a 410 with a JSON body on the download of a 0-byte patch → the job is gone (no patch failed done)', async () => {
  const bytes = Buffer.alloc(0);
  const c = await coordinator({ patch: () => ({ code: 410 }) });
  try {
    const log = path.join(tmp, 'log-patch-410-empty');
    const { w } = worker(c, { env: { FAKE_LOG: log } });
    await w.runJob(job(shas.main, { patch: { sha256: sha256(bytes), bytes: 0 } }));
    assert.equal(c.calls.patch.length, 1);
    assert.equal(c.calls.done.length, 0, 'the body of the 410 is more than 0 bytes, and the job still counts as gone');
    assert.equal(existsSync(log), false);
  } finally { await c.close(); }
});

test('the setup reads the patched tree: a patch that adds an install step → it installs before the suite runs', async () => {
  const install = makePatch(shas.main, (d) => {
    writeFileSync(path.join(d, '.claude', 'bootstrap.json'),
      JSON.stringify({ stack: { installCmd: 'node install.mjs', commands: { test: 'node fake-suite.mjs <shard> <shards>' } } }));
    writeFileSync(path.join(d, 'install.mjs'), FAKE_INSTALL);
    writeFileSync(path.join(d, 'package.json'), '{"name":"acme-web"}\n');
    writeFileSync(path.join(d, '.gitignore'), 'node_modules/\n');
  });
  const c2 = await coordinator(serving(install));
  try {
    const { w } = worker(c2);
    await w.runJob(patchJob(install));
    assert.equal(c2.calls.done[0].refused, undefined);
    assert.equal(c2.calls.done[0].code, 0);
    assert.match(c2.calls.done[0].output, /marker=yes/, 'the install of the patched tree ran before the suite');
  } finally { await c2.close(); }
});

test('a warm folder used by a patch job is back at the commit for the next job: the changed file is restored, the new file is gone', async () => {
  const bytes = makePatch(shas.main, (d) => {
    writeFileSync(path.join(d, 'README.md'), 'patched\n');
    writeFileSync(path.join(d, 'new.txt'), 'new\n');
  });
  const c = await coordinator(serving(bytes));
  try {
    const { w, home } = worker(c);
    await w.runJob(patchJob(bytes));
    assert.equal(c.calls.done[0].code, 0);
    const f = path.join(home, 'trees', key, '1');
    assert.equal(readFileSync(path.join(f, 'README.md'), 'utf8'), 'patched\n');
    await w.runJob(job(shas.main));
    assert.equal(c.calls.done[1].code, 0);
    assert.deepEqual(warm(home), ['1'], 'the second job used the same warm folder');
    assert.equal(readFileSync(path.join(f, 'README.md'), 'utf8'), 'made-up repo\n');
    assert.equal(existsSync(path.join(f, 'new.txt')), false);
  } finally { await c.close(); }
});

test('an empty patch (0 bytes) → no git apply, the suite runs at the base and done has its code', async () => {
  const bytes = Buffer.alloc(0);
  const c = await coordinator(serving(bytes));
  try {
    const { w, home } = worker(c);
    const j = job(shas.red, { patch: { sha256: sha256(bytes), bytes: 0 } });
    await w.runJob(j);
    assert.equal(c.calls.patch.length, 1);
    assert.equal(c.calls.done[0].refused, undefined);
    assert.equal(c.calls.done[0].code, 1);
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false);
  } finally { await c.close(); }
});

test('a beat 404 or 410 at the start → no test starts, no done, no warm folder stays', async () => {
  for (const code of [404, 410]) {
    const c = await coordinator({ beat: () => code });
    try {
      const log = path.join(tmp, `log-${code}`);
      const { w, home } = worker(c, { env: { FAKE_LOG: log } });
      const j = job(shas.main);
      await w.runJob(j);
      assert.equal(c.calls.done.length, 0);
      assert.equal(existsSync(log), false, 'the suite never started');
      assert.deepEqual(warm(home), [], 'the stopped job dropped its folder');
    } finally { await c.close(); }
  }
});

test('a 410 beat while the job runs stops the child group and sends no done', async () => {
  const log = path.join(tmp, 'log-running');
  const c = await coordinator({ beat: () => (existsSync(log) ? 410 : 200) });
  try {
    const { w } = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '20000' } });
    const t0 = Date.now();
    await w.runJob(job(shas.main, { part: 1, parts: 3 }));
    assert.ok(Date.now() - t0 < 15000, 'the child was stopped');
    assert.ok(existsSync(log));
    assert.equal(c.calls.done.length, 0);
    assert.ok(c.calls.beat.length >= 2, 'beats arrive while the job runs');
  } finally { await c.close(); }
});

test('a lost answer to the first done → done again, then the warm folder is kept', async () => {
  const c = await coordinator({ done: (i) => (i === 1 ? 0 : 200) });
  try {
    const { w, home } = worker(c);
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 2);
    assert.deepEqual(c.calls.done[0], c.calls.done[1]);
    assert.deepEqual(warm(home), ['1']);
    assert.equal(existsSync(path.join(home, 'trees', key, '1.busy')), false);
  } finally { await c.close(); }
});

test('a 410 or a 404 on done ends the done rule at once: one done, and the warm folder is kept', async () => {
  for (const status of [410, 404]) {
    const c = await coordinator({ done: () => status });
    try {
      const lines = [];
      const { w, home } = worker(c, { log: (l) => lines.push(l) });
      const j = job(shas.main);
      await w.runJob(j);
      assert.equal(c.calls.done.length, 1, String(status));
      assert.match(lines.at(-1), new RegExp(` job ${j.id} lost \\(the coordinator answered ${status}\\)$`), lines.join('\n'));
      assert.equal(lines.some((l) => / done exit /.test(l)), false, 'a done that did not count logs no done line');
      assert.deepEqual(warm(home), ['1'], String(status));
    } finally { await c.close(); }
  }
});

test('a done that the coordinator never accepts logs its line with not sent (status or no answer)', async () => {
  for (const [answer, why] of [[500, '500'], [0, 'no answer']]) {
    const c = await coordinator({ done: () => answer });
    try {
      const lines = [];
      // #379: a 3 s window, so a slow first done under load still leaves time for the retry (sendDone() retries only
      // when now + doneRetryMs is inside the window)
      const { w } = worker(c, { repos: ['https://github.com/example/other.git'], doneMaxMs: 3000, doneRetryMs: 50, log: (l) => lines.push(l) });
      const j = job(shas.main);
      await w.runJob(j);
      assert.ok(c.calls.done.length >= 2, 'the done rule tried again');
      assert.match(lines.at(-1), new RegExp(` job ${j.id} refused \\(${REFUSED.origin}\\); not sent \\(${why}\\)$`), lines.join('\n'));
    } finally { await c.close(); }
  }
});

test('a beat and a done that both get 410 log the lost line once, and no stopped line', async () => {
  const c = await coordinator({ beat: () => 410, done: () => 410 });
  try {
    const lines = [];
    const { w } = worker(c, { repos: ['https://github.com/example/other.git'], log: (l) => lines.push(l) });
    const j = job(shas.main);
    await w.runJob(j);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(c.calls.beat.length >= 1 && c.calls.done.length, 1, 'the beat and the done were both sent');
    assert.equal(lines.filter((l) => / lost \(the coordinator answered 410\)$/.test(l)).length, 1, lines.join('\n'));
    assert.equal(lines.some((l) => / stopped$/.test(l)), false);
  } finally { await c.close(); }
});

test('a 413 on done → one more done with at most 1 MB of output', async () => {
  const c = await coordinator({ done: (i) => (i === 1 ? 413 : 200) });
  try {
    const { w } = worker(c, { env: { FAKE_BIG: '1' } });
    await w.runJob(job(shas.main, { part: 1, parts: 3 }));
    assert.equal(c.calls.done.length, 2);
    assert.ok(Buffer.byteLength(c.calls.done[0].output) > 1024 * 1024);
    assert.ok(Buffer.byteLength(c.calls.done[1].output) <= 1024 * 1024);
    assert.ok(c.calls.done[1].cut > 0);
  } finally { await c.close(); }
});

test('two jobs of one origin at the same time both run (one clone, serial git work)', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    await Promise.all([w.runJob(job(shas.main, { part: 1, parts: 3 })), w.runJob(job(shas.red, { part: 2, parts: 3 }))]);
    assert.deepEqual(c.calls.done.map((d) => d.code).sort(), [0, 1]);
    assert.equal(readdirSync(path.join(home, 'repos')).length, 1);
  } finally { await c.close(); }
});

test('the poll sends the budget of budget.json, and a changed budget.json at the next poll; a job from next runs', async () => {
  let pool;
  let w;
  const c = await coordinator({
    next: (i) => {
      if (i === 1) writeFileSync(path.join(pool, 'budget.json'), JSON.stringify({ cores: 2 }));
      if (i === 2) return job(shas.main, { part: 3, parts: 3 });
      // stop only after the job sent its done: stop() also stops running jobs
      if (i >= 3 && c.calls.done.length) setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    const made = worker(c);
    w = made.w;
    pool = made.pool;
    writeFileSync(path.join(pool, 'budget.json'), JSON.stringify({ cores: 1 }));
    await w.loop();
    assert.equal(c.calls.next[0].budget, '1');
    assert.equal(c.calls.next[1].budget, '2');
    assert.equal(c.calls.next[0].name, 'mini');
    assert.equal(c.calls.next[0].os, process.platform);
    for (let i = 0; i < 100 && !c.calls.done.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(c.calls.done[0]?.output || '', /shard 3\/3/);
  } finally { await c.close(); }
});

test('the poll sends worker=<id> when the worker has an id, and no worker key when it has none', async () => {
  for (const id of ['11111111-1111-4111-8111-111111111111', undefined]) {
    let w;
    const c = await coordinator({ next: () => { setTimeout(() => w.stop(), 0); return null; } });
    try {
      w = worker(c, { id }).w;
      await w.loop();
      assert.equal(c.calls.next[0].worker, id);
      assert.equal('worker' in c.calls.next[0], id !== undefined);
    } finally { await c.close(); }
  }
});

test('409 (the name is in use): the worker asks again after each one and logs one line per row; only a 200 or 204 ends the row', async () => {
  const answers = ['taken', 'taken', 'taken', 'redirect', 'taken', null, 'taken'];
  const said = [];
  let w;
  const c = await coordinator({
    next: (i) => {
      if (i <= answers.length) return answers[i - 1];
      setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    w = worker(c, { id: '11111111-1111-4111-8111-111111111111', log: (l) => said.push(l) }).w;
    await w.loop();
    assert.ok(c.calls.next.length > answers.length, 'the worker polled again after each answer');
    const line = 'test worker mini: another worker uses the name mini; stop it, or start this one with another --name';
    assert.deepEqual(said, [line, line]);
  } finally { await c.close(); }
});

test('a stop during the wait after a 409 ends the loop at once', async () => {
  const c = await coordinator({ next: () => 'taken' });
  try {
    let w;
    // the 409 line comes just before the wait
    w = worker(c, { backoffMs: [20000, 20000], log: () => setTimeout(() => w.stop(), 50) }).w;
    const t0 = Date.now();
    await w.loop();
    assert.ok(Date.now() - t0 < 10000, 'the loop did not wait the 20 s');
    assert.equal(c.calls.next.length, 1);
  } finally { await c.close(); }
});

test('a coordinator that answers with a redirect → the request fails and the target gets no request', async () => {
  const target = await coordinator();
  const c = await coordinator({ next: () => 'redirect' });
  try {
    const { w } = worker(c);
    await assert.rejects(w.request('GET', '/worker/next?name=mini&budget=1'), /redirect/);
    assert.equal(target.calls.next.length + target.calls.other.length, 0);
  } finally { await c.close(); await target.close(); }
});

test('a lookup that answers 192.168.1.10 at request time → the request fails and the fake gets no token', async () => {
  const c = await coordinator();
  try {
    const port = new URL(c.url).port;
    const resolve = (host, opts, cb) => cb(null, [{ address: '192.168.1.10', family: 4 }]);
    const { w } = worker({ url: `http://coordinator.test:${port}` }, { resolve });
    await assert.rejects(w.request('GET', '/worker/next?name=mini&budget=1'), /not a Tailscale or loopback/);
    assert.equal(c.calls.auth.length, 0);
  } finally { await c.close(); }
});

test('checkedLookup: a list with options.all, else one address; one non-Tailscale answer fails', async () => {
  const good = (h, o, cb) => cb(null, [{ address: '100.64.0.10', family: 4 }, { address: 'fd7a:115c:a1e0::10', family: 6 }]);
  const mixed = (h, o, cb) => cb(null, [{ address: '100.64.0.10', family: 4 }, { address: '192.168.1.10', family: 4 }]);
  const all = await new Promise((r) => checkedLookup(good)('mini', { all: true }, (e, l) => r([e, l])));
  assert.equal(all[0], null);
  assert.equal(all[1].length, 2);
  const one = await new Promise((r) => checkedLookup(good)('mini', {}, (e, a, f) => r([e, a, f])));
  assert.deepEqual(one, [null, '100.64.0.10', 4]);
  const bad = await new Promise((r) => checkedLookup(mixed)('mini', { all: true }, (e) => r(e)));
  assert.equal(bad.code, 'EADDRNOTALLOWED');
  assert.equal(await urlOk('http://192.168.1.10:4897', dnsFake('192.168.1.10')), false);
  assert.equal(await urlOk('http://mini:4897', dnsFake('100.64.0.10')), true);
  assert.equal(await urlOk('https://example.test'), true);
  assert.equal(await urlOk('ftp://example.test'), false);
});

/** A fake dns.lookup that always answers `addr`. */
function dnsFake(addr) { return (h, o, cb) => cb(null, [{ address: addr, family: addr.includes(':') ? 6 : 4 }]); }

test('--url http://192.168.1.10:4897 → exit 2 before the token file is read', async () => {
  const lines = [];
  const code = await main(['--url', 'http://192.168.1.10:4897', '--token-file', path.join(tmp, 'missing-token'), '--repo', origin,
    '--home', path.join(tmp, 'home-url')], process.env, { log: (l) => lines.push(l) });
  assert.equal(code, 2);
  assert.match(lines[0], /--url must be https/);
  assert.equal(existsSync(path.join(tmp, 'home-url')), false, 'no lock was taken');
});

test('a second worker with the same --home → exit 2, and the first worker job folder stays', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-busy-'));
  mkdirSync(path.join(home, 'jobs', '1-1-1'), { recursive: true });
  // a live lock: this test process
  assert.equal(takeLock(home), true);
  try {
    const lines = [];
    const code = await main(['--url', 'http://127.0.0.1:9', '--token-file', path.join(tmp, 'missing-token'), '--repo', origin, '--home', home],
      process.env, { log: (l) => lines.push(l) });
    assert.equal(code, 2);
    assert.match(lines[0], /another worker uses/);
    assert.equal(existsSync(path.join(home, 'jobs', '1-1-1')), true);
    // a line before the lock stays on the terminal only
    assert.equal(existsSync(path.join(home, 'logs', 'worker.log')), false);
  } finally { rmSync(path.join(home, 'worker.lock'), { force: true }); }
});

test('a lock of a dead pid is replaced; a left job folder is deleted at start', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-stale-'));
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(path.join(home, 'worker.lock'), JSON.stringify({ pid: dead, start: null }));
  assert.equal(takeLock(home), true);
  assert.equal(JSON.parse(readFileSync(path.join(home, 'worker.lock'), 'utf8')).pid, process.pid);
  assert.ok(existsSync(path.join(home, `worker.lock.old-${dead}`)));
  mkdirSync(path.join(home, 'jobs', '9-9-9'), { recursive: true });
  await cleanHome(home);
  assert.equal(existsSync(path.join(home, 'jobs')), false);
});

test('two workers that start on one stale lock → exactly one takes it', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-race-'));
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(path.join(home, 'worker.lock'), JSON.stringify({ pid: dead, start: null }));
  const script = `const { takeLock } = await import(${JSON.stringify(WORKER)});
console.log(takeLock(${JSON.stringify(home)}) ? 'took' : 'busy');
process.stdin.resume();
await new Promise((r) => process.stdin.on('end', r));`;
  // #379: each child holds the lock until the test ends its stdin, not for a fixed time, so the two children
  // always overlap: a second child that starts after the first exited would see a dead pid and also take the lock
  const run = () => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['pipe', 'pipe', 'inherit'] });
    const res = { child, out: '' };
    child.stdout.on('data', (d) => { res.out += d; });
    res.exit = new Promise((resolve) => child.on('exit', resolve));
    return res;
  };
  const kids = [run(), run()];
  try {
    assert.ok(await until(() => kids.every((k) => k.out.includes('\n')), 15000), 'both children printed a line: ' + kids.map((k) => k.out).join('|'));
    assert.deepEqual(kids.map((k) => k.out.trim()).sort(), ['busy', 'took']);
  } finally {
    for (const k of kids) {
      k.child.stdin.end();
      const t = setTimeout(() => k.child.kill('SIGKILL'), 2000);
      await k.exit;
      clearTimeout(t);
    }
  }
});

test('the command: --budget 6 writes {"cores": 6} into the pool budget.json; SIGTERM ends it and drops the lock', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-cli-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-cli-'));
  const tokenFile = path.join(tmp, 'token-cli');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--budget', '6', '--name', 'mini', '--bench', 'off', '--page', 'off'],
    { env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 100 && !c.calls.next.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(JSON.parse(readFileSync(path.join(pool, 'budget.json'), 'utf8')), { cores: 6 });
    assert.ok(c.calls.next.length >= 1);
    assert.equal(c.calls.next[0].worker, readFileSync(path.join(home, 'worker-id'), 'utf8').trim(), 'the poll sends the id of the home');
    const ended = new Promise((r) => child.on('exit', r));
    process.kill(child.pid, 'SIGTERM');
    await ended;
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

test('the command: a second SIGTERM during a git call that hangs exits at once with 143 and drops the lock', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-hang-'));
  mkdirSync(path.join(home, 'repos', 'abc'), { recursive: true });
  const bin = mkdtempSync(path.join(tmp, 'bin-hang-'));
  const mark = path.join(bin, 'git.pid');
  // a git that writes its pid and then hangs: the start cleanup (git worktree prune) waits on it
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho $$ > "${mark}"\nexec sleep 30\n`, { mode: 0o755 });
  const tokenFile = path.join(tmp, 'token-hang');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', 'http://127.0.0.1:9', '--token-file', tokenFile, '--repo', origin, '--home', home, '--bench', 'off', '--page', 'off'],
    { env, stdio: 'ignore' });
  const ended = new Promise((r) => child.on('exit', (code) => r(code)));
  try {
    for (let i = 0; i < 100 && !existsSync(mark); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(existsSync(mark), 'the worker calls git');
    process.kill(child.pid, 'SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(child.exitCode, null, 'the first signal waits for the git call');
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 143);
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    try { process.kill(Number(readFileSync(mark, 'utf8').trim()), 'SIGKILL'); } catch { /* gone */ }
  }
});

test('the command: one SIGTERM during the start cleanup → exit 0, no poll, and the lock is gone', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-start-'));
  mkdirSync(path.join(home, 'repos', 'abc'), { recursive: true });
  const bin = mkdtempSync(path.join(tmp, 'bin-start-'));
  const mark = path.join(bin, 'git.pid');
  // a git that writes its pid and ends after 1 s: the start cleanup (git worktree prune) waits on it
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho $$ > "${mark}"\nsleep 1\n`, { mode: 0o755 });
  const tokenFile = path.join(tmp, 'token-start');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--bench', 'off', '--page', 'off'],
    { env, stdio: 'ignore' });
  const ended = new Promise((r) => child.on('exit', (code) => r(code)));
  try {
    for (let i = 0; i < 100 && !existsSync(mark); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(existsSync(mark), 'the worker calls git');
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 0);
    assert.equal(c.calls.next.length, 0, 'a stop during the start asks for no work');
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

test('tailOf(): reads only the last bytes of a big output file, at a character start, and counts the bytes before', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tw-tail-'));
  try {
    const file = path.join(dir, 'out');
    writeFileSync(file, 'a'.repeat(100) + 'é' + 'z'.repeat(10));
    const t = tailOf(file, 11);
    assert.equal(t.text, 'z'.repeat(10), 'the cut inside é moves to the next character start');
    assert.equal(t.cut, 102);
    const small = tailOf(file, 1000);
    assert.equal(small.cut, 0);
    assert.equal(small.text.length, 111);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- the job lines (#316) ---

const STAMP = String.raw`\d{4}-\d\d-\d\d \d\d:\d\d:\d\d`;

test('a job of an allowed origin logs got job and done exit; a refused origin logs refused', async () => {
  const c = await coordinator();
  try {
    const lines = [];
    const { w } = worker(c, { log: (l) => lines.push(l) });
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(lines.length, 2, lines.join('\n'));
    assert.match(lines[0], new RegExp(`^test worker mini: ${STAMP} job ${j.id} got job origin ${shas.main.slice(0, 7)} full \\(git\\)$`));
    assert.match(lines[1], new RegExp(`^test worker mini: ${STAMP} job ${j.id} done exit 0 in \\d+ s$`));

    const part = job(shas.main, { part: 2, parts: 3 });
    await w.runJob(part);
    assert.match(lines[2], new RegExp(`job ${part.id} got job origin ${shas.main.slice(0, 7)} full part 2/3 \\(git\\)$`));

    const other = worker(c, { repos: ['https://github.com/example/other.git'], log: (l) => lines.push(l) });
    const r = job(shas.main);
    await other.w.runJob(r);
    assert.match(lines.at(-1), new RegExp(`^test worker mini: ${STAMP} job ${r.id} refused \\(origin not allowed\\)$`));
  } finally { await c.close(); }
});

test('a 410 or a 404 beat while the job runs logs only the lost line; stop() of a running job logs stopped', async () => {
  for (const status of [410, 404]) {
    const log = path.join(tmp, `log-lost-line-${status}`);
    const c = await coordinator({ beat: () => (existsSync(log) ? status : 200) });
    try {
      const lines = [];
      const { w } = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '20000' }, log: (l) => lines.push(l) });
      await w.runJob(job(shas.main, { part: 1, parts: 3 }));
      assert.equal(lines.filter((l) => l.endsWith(` lost (the coordinator answered ${status})`)).length, 1, lines.join('\n'));
      assert.equal(lines.some((l) => / stopped$/.test(l)), false);
    } finally { await c.close(); }
  }

  const startLog = path.join(tmp, 'log-stopped-line');
  const c2 = await coordinator();
  try {
    const lines = [];
    const { w } = worker(c2, { env: { FAKE_LOG: startLog, FAKE_SLEEP: '20000' }, log: (l) => lines.push(l) });
    const run = w.runJob(job(shas.main, { part: 1, parts: 3 }));
    for (let i = 0; i < 200 && !existsSync(startLog); i++) await new Promise((r) => setTimeout(r, 50));
    w.stop();
    await run;
    assert.match(lines.at(-1), new RegExp(`^test worker mini: ${STAMP} job \\S+ stopped$`));
    assert.equal(lines.some((l) => / lost /.test(l)), false);
  } finally { await c2.close(); }
});

test('the same job id from two polls while the first runs → one run, one done, one again line', async () => {
  const log = path.join(tmp, 'log-twice');
  let w;
  const twice = job(shas.main, { part: 1, parts: 3 });
  const c = await coordinator({
    next: (i) => {
      if (i <= 2) return twice;
      if (c.calls.done.length) setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    const lines = [];
    const made = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '500' }, log: (l) => lines.push(l) });
    w = made.w;
    await w.loop();
    assert.equal(readFileSync(log, 'utf8').split('\n').filter(Boolean).length, 1, 'one run');
    assert.equal(c.calls.done.length, 1);
    assert.equal(lines.filter((l) => l.endsWith(`job ${twice.id} again; already running`)).length, 1, lines.join('\n'));
  } finally { await c.close(); }
});

test('the poll timeout and the back-off defaults: 55000 and 5000', () => {
  assert.equal(POLL_TIMEOUT_MS, 55000);
  assert.equal(BACKOFF_MS[0], 5000);
  assert.match(stamp(new Date(2026, 11, 15, 9, 5, 7)), /^2026-12-15 09:05:07$/);
});

test('makeWorker with no pollTimeoutMs sends its poll with the request timeout POLL_TIMEOUT_MS (55 s)', async (t) => {
  let w;
  const c = await coordinator({ next: () => { setTimeout(() => w.stop(), 0); return null; } });
  try {
    const spy = t.mock.method(http, 'request');
    w = worker(c, { pollTimeoutMs: undefined }).w;
    await w.loop();
    const polls = spy.mock.calls.map((x) => x.arguments[0]).filter((o) => String(o?.path).startsWith('/worker/next'));
    assert.ok(polls.length >= 1, 'the worker polled');
    assert.deepEqual([...new Set(polls.map((o) => o.timeout))], [55000]);
  } finally { await c.close(); }
});

test('a poll that the coordinator never answers ends after pollTimeoutMs, and the worker asks again', async () => {
  let w;
  const c = await coordinator({
    next: (i) => {
      if (i === 1) return 'hold';
      setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    w = worker(c, { pollTimeoutMs: 300 }).w;
    const t0 = Date.now();
    await w.loop();
    assert.ok(c.calls.next.length >= 2, 'the next poll arrived');
    assert.ok(Date.now() - t0 < 5000);
  } finally { await c.close(); }
});

const HOUR = 60 * 60 * 1000;
/** A made-up good score measured at `at`. */
const scoreAt = (at) => ({ v: BENCH_V, ms: 40000, runs: [40000, 40000, 40000], at });

test('bench on, no speed.json: one measure before the first poll, speed.json holds the score, and the poll sends it', async () => {
  let w;
  const at = Date.now();
  const seen = [];
  const c = await coordinator({ next: () => { setTimeout(() => w.stop(), 0); return null; } });
  try {
    const home = mkdtempSync(path.join(tmp, 'home-bench-'));
    const measure = async () => { seen.push(c.calls.next.length); return { ok: true, score: scoreAt(at) }; };
    const lines = [];
    w = worker(c, { home, bench: true, benchOpts: { measure }, log: (l) => lines.push(l) }).w;
    await w.loop();
    assert.deepEqual(seen, [0], 'one measure, before the first poll');
    assert.deepEqual(JSON.parse(readFileSync(path.join(home, 'speed.json'), 'utf8')), scoreAt(at));
    assert.equal(c.calls.next[0].speed, '40000');
    assert.equal(c.calls.next[0].speedAt, String(at));
    assert.equal(c.calls.next[0].speedV, String(BENCH_V));
    assert.ok(lines.includes('test worker mini: measures its speed'), lines.join('\n'));
    assert.ok(lines.includes('test worker mini: speed 40 s (3 runs)'), lines.join('\n'));
  } finally { await c.close(); }
});

test('bench on and a fresh speed.json: no measure, the poll sends the score; bench off: no measure and no speed key', async () => {
  let w;
  const c = await coordinator({ next: () => { setTimeout(() => w.stop(), 0); return null; } });
  try {
    let calls = 0;
    const measure = async () => { calls++; return { ok: true, score: scoreAt(Date.now()) }; };
    const home = mkdtempSync(path.join(tmp, 'home-fresh-'));
    const at = Date.now() - HOUR;
    writeScore(path.join(home, 'speed.json'), scoreAt(at));
    w = worker(c, { home, bench: true, benchOpts: { measure } }).w;
    await w.loop();
    assert.equal(calls, 0);
    assert.equal(c.calls.next[0].speedAt, String(at));
    w = worker(c, { bench: false, benchOpts: { measure } }).w;
    await w.loop();
    assert.equal(calls, 0, 'bench off never measures');
    assert.equal(c.calls.next.length, 2);
    assert.equal('speed' in c.calls.next[1], false);
    assert.equal('speedAt' in c.calls.next[1], false);
  } finally { await c.close(); }
});

test('a stale score while a job runs: no measure until the job is done, then one measure before the next poll', async () => {
  let w;
  let t = Date.now();
  const seen = [];
  let afterMeasure = -1;
  const c = await coordinator({
    next: (i) => {
      // the first poll gets a job; then the score gets stale
      if (i === 1) { t += 25 * HOUR; return job(shas.main, { part: 1, parts: 3 }); }
      if (afterMeasure >= 0 && i > afterMeasure) setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    const home = mkdtempSync(path.join(tmp, 'home-stale-job-'));
    writeScore(path.join(home, 'speed.json'), scoreAt(t));
    const measure = async () => {
      seen.push({ jobs: w.jobs.size, done: c.calls.done.length });
      afterMeasure = c.calls.next.length;
      return { ok: true, score: scoreAt(t) };
    };
    w = worker(c, { home, env: { FAKE_SLEEP: '500' }, bench: true, benchOpts: { measure, now: () => t } }).w;
    await w.loop();
    assert.equal(seen.length, 1, 'one measure');
    assert.deepEqual(seen[0], { jobs: 0, done: 1 }, 'the measure came after the job was done');
    assert.ok(afterMeasure > 1, 'polls came while the job ran');
    assert.ok(c.calls.next.length > afterMeasure, 'a poll follows the measure');
    assert.equal(c.calls.next.at(-1).speedAt, String(t));
  } finally { await c.close(); }
});

test('busy, failed and a score that cannot be saved: the log line, no file, and no new measure for one hour', async () => {
  const blocker = path.join(tmp, 'speed-blocker');
  writeFileSync(blocker, 'a file, not a folder\n');
  const cases = [
    [{ ok: false, why: 'busy' }, 'test worker mini: speed not measured (busy)', undefined],
    [{ ok: false, why: 'failed' }, 'test worker mini: speed not measured (failed)', undefined],
    [{ ok: true, score: null }, 'test worker mini: speed not saved', path.join(blocker, 'speed.json')],
  ];
  for (const [result, line, speedFile] of cases) {
    let w;
    let t = Date.now();
    let calls = 0;
    const atPoll = [];
    const c = await coordinator({
      next: (i) => {
        atPoll.push(calls);
        if (i === 1) t += 30 * 60 * 1000;
        if (i === 2) t += 31 * 60 * 1000;
        if (i === 3) setTimeout(() => w.stop(), 0);
        return null;
      },
    });
    try {
      const home = mkdtempSync(path.join(tmp, 'home-wait-'));
      const measure = async () => { calls++; return result.ok ? { ok: true, score: scoreAt(t) } : result; };
      const lines = [];
      w = worker(c, { home, bench: true, benchOpts: { measure, now: () => t, ...(speedFile ? { speedFile } : {}) }, log: (l) => lines.push(l) }).w;
      await w.loop();
      assert.deepEqual(atPoll, [1, 1, 2], `${line}: 30 min later no measure, 61 min later one`);
      assert.equal(lines.filter((l) => l === line).length, 2, lines.join('\n'));
      assert.equal(existsSync(path.join(home, 'speed.json')), false);
      assert.equal('speed' in c.calls.next[0], false);
    } finally { await c.close(); }
  }
});

test('stop() during a measure: loop() ends within 1 s, the measure saw the abort, and no poll follows', async () => {
  const c = await coordinator();
  try {
    let sig = null;
    const measure = ({ signal }) => new Promise((resolve) => {
      sig = signal;
      signal.addEventListener('abort', () => resolve({ ok: false, why: 'stopped' }));
    });
    const lines = [];
    const { w } = worker(c, { bench: true, benchOpts: { measure }, log: (l) => lines.push(l) });
    const loop = w.loop();
    for (let i = 0; i < 100 && !sig; i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(sig, 'the measure started');
    const t0 = Date.now();
    w.stop();
    await loop;
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(sig.aborted, true);
    assert.equal(c.calls.next.length, 0);
    assert.equal(lines.some((l) => /speed not/.test(l)), false, 'a stop logs no failure');
  } finally { await c.close(); }
});

test('parseOptions: --bench maybe → an error; no --bench → on; --bench off → off', () => {
  const base = ['--url', 'https://mini.example.test', '--token-file', '/tmp/token', '--repo', 'https://github.com/example/repo.git'];
  assert.deepEqual(parseOptions([...base, '--bench', 'maybe']), { error: '--bench must be on or off' });
  assert.equal(parseOptions(base).bench, 'on');
  assert.equal(parseOptions([...base, '--bench', 'off']).bench, 'off');
});

test('normalizeOrigin(): SSH, trailing slash, a login → null', () => {
  assert.equal(normalizeOrigin('git@github.com:example/claude-config.git'), 'https://github.com/example/claude-config.git');
  assert.equal(normalizeOrigin('https://GitHub.com/example/claude-config/'), 'https://github.com/example/claude-config');
  assert.equal(normalizeOrigin('https://ana:sk-test-0000@github.com/example/claude-config.git'), null);
});

// --- the status, step and summary lines (#344) ---

const S = String.raw`\d+\.\d s`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a running job: the job lines stay the same; step lines before the done line, status lines with counts and the warning, the summary last', async () => {
  const c = await coordinator();
  // #379: the fake suite prints until the test writes `quiet`, then stays silent until `end`; no real ps, so a slow ps
  // under load cannot make every test-phase line a WARNING line
  const gate = mkdtempSync(path.join(tmp, 'gate-'));
  let pending;
  try {
    const said = [];
    const all = [];
    const { w } = worker(c, {
      env: { FAKE_TESTS: '1', FAKE_GATE_DIR: gate }, statusMs: 100, silentWarnMs: 300, ps: async () => '',
      log: (l) => { said.push(l); all.push(l); }, progress: (l) => all.push(l),
    });
    const j = job(shas.red, { part: 1, parts: 3 });
    pending = w.runJob(j);
    const lastOutput = new RegExp(` job ${j.id} status test \\d+ s · .* · tests 3 passed, 1 failed( · .*)? · last output \\d+ s ago$`);
    assert.ok(await until(() => all.some((l) => lastOutput.test(l))), 'a status line with the counts and the last output time:\n' + all.join('\n'));
    writeFileSync(path.join(gate, 'quiet'), '');
    const warning = new RegExp(` job ${j.id} status test \\d+ s · .* · WARNING: no output for \\d+ s$`);
    assert.ok(await until(() => all.some((l) => warning.test(l))), 'the WARNING line:\n' + all.join('\n'));
    writeFileSync(path.join(gate, 'end'), '');
    await pending;
    assert.equal(said.length, 2, said.join('\n'));
    assert.match(said[0], new RegExp(`job ${j.id} got job origin ${shas.red.slice(0, 7)} full part 1/3 \\(git\\)$`));
    assert.match(said[1], new RegExp(`job ${j.id} done exit 1 in \\d+ s$`));
    const at = (re) => all.findIndex((l) => re.test(l));
    const fetch = at(new RegExp(` job ${j.id} step fetch ${S}$`));
    const checkout = at(new RegExp(` job ${j.id} step checkout ${S}$`));
    const run = at(new RegExp(` job ${j.id} step test ${S}$`));
    const done = all.indexOf(said[1]);
    assert.ok(fetch >= 0 && fetch < checkout && checkout < run && run < done, all.join('\n'));
    assert.ok(all.some((l) => new RegExp(`^test worker mini: ${STAMP} job ${j.id} status test \\d+ s · .* · tests 3 passed, 1 failed( ·|$)`).test(l)), all.join('\n'));
    // before silentWarnMs a test-phase status line names the time since the last output; after it, the warning
    assert.ok(all.some((l) => new RegExp(` job ${j.id} status test \\d+ s · .* · last output \\d+ s ago$`).test(l)), all.join('\n'));
    assert.ok(all.some((l) => new RegExp(` job ${j.id} status test \\d+ s · .* · WARNING: no output for \\d+ s$`).test(l)), all.join('\n'));
    assert.match(all.at(-1), new RegExp(`^test worker mini: ${STAMP} job ${j.id} summary done exit 1 in \\d+ s · steps fetch ${S}, checkout ${S}, test ${S} · tests 3 passed, 1 failed, 0 skipped`));
  } finally {
    writeFileSync(path.join(gate, 'end'), '');
    await pending?.catch(() => {});
    await c.close();
  }
});

test('a ps hook gives the CPU, the memory, the processes and the test file of the job child; the summary has the peak', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const j = job(shas.main, { part: 1, parts: 3 });
    let w;
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_TESTS: '1', FAKE_SLEEP: '800' }, statusMs: 100, silentWarnMs: 60000, ps, progress: (l) => all.push(l) }).w;
    await w.runJob(j);
    assert.ok(all.some((l) => / status test \d+ s · cpu 250% · mem 200 MB · 1 procs · tests 3 passed, 1 failed · now \/x\/apps\/a\/test\/x\.test\.mjs · last output/.test(l)), all.join('\n'));
    assert.match(all.at(-1), / summary done exit 0 in \d+ s · .* · peak cpu 250%, mem 200 MB$/);
  } finally { await c.close(); }
});

test('a home behind a symlink: the test file under the real folder path shows relative to the folder', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const real = mkdtempSync(path.join(tmp, 'home-real-'));
    const link = path.join(tmp, `home-link-${path.basename(real)}`);
    symlinkSync(real, link);
    const j = job(shas.main, { part: 1, parts: 3 });
    let w;
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      if (!pid) return '';
      const trees = path.join(realpathSync(real), 'trees');
      const key = readdirSync(trees)[0];
      return `${pid} 1 1.0 1024 node ${path.join(trees, key, '1', 'apps', 'a', 'test', 'x.test.mjs')}\n`;
    };
    w = worker(c, { home: link, env: { FAKE_SLEEP: '800' }, statusMs: 100, silentWarnMs: 60000, ps, progress: (l) => all.push(l) }).w;
    await w.runJob(j);
    assert.ok(all.some((l) => / status test \d+ s · .* · now apps\/a\/test\/x\.test\.mjs · last output/.test(l)), all.join('\n'));
  } finally { await c.close(); }
});

test('a tick that waits for ps when the job ends prints no status line after the summary', async () => {
  const c = await coordinator();
  try {
    const all = [];
    let release;
    const gate = new Promise((r) => { release = r; });
    let asked = 0;
    const ps = async () => { asked++; await gate; return ''; };
    const { w } = worker(c, { env: { FAKE_SLEEP: '300' }, statusMs: 50, ps, progress: (l) => all.push(l) });
    await w.runJob(job(shas.main, { part: 1, parts: 3 }));
    release();
    await sleep(200);
    assert.ok(asked >= 1, 'a tick waited for ps');
    assert.match(all.at(-1), / summary done exit 0 in \d+ s/, all.join('\n'));
    assert.equal(all.filter((l) => / summary /.test(l)).length, 1);
  } finally { await c.close(); }
});

test('a refused job: one summary line with the refusal and no step line', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const { w } = worker(c, { repos: ['https://github.com/example/other.git'], progress: (l) => all.push(l) });
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(all.length, 1, all.join('\n'));
    assert.match(all[0], new RegExp(`^test worker mini: ${STAMP} job ${j.id} summary refused \\(origin not allowed\\) in \\d+ s$`));
  } finally { await c.close(); }
});

test('a done answered 410 → the summary says lost; a done never accepted → the summary says not sent', async () => {
  const c = await coordinator({ done: () => 410 });
  try {
    const all = [];
    const { w } = worker(c, { progress: (l) => all.push(l) });
    await w.runJob(job(shas.main));
    assert.match(all.at(-1), / summary lost in \d+ s · steps /, all.join('\n'));
  } finally { await c.close(); }
  // #379: the first done answer is held until a status line of phase done shows (at most 10 s), then it is 500; with
  // doneMaxMs 100 the done rule then gives up, so the phase done lasts as long as the test needs, not a fixed 400 ms
  const all = [];
  const statusDone = / status done \d+ s · cpu - · mem - · last output \d+ s ago$/;
  let released = false;
  const hold = async () => { await until(() => released || all.some((l) => statusDone.test(l)), 10000); return 500; };
  const c2 = await coordinator({ done: (n) => (n === 1 ? hold() : 500) });
  try {
    // status lines also show in phase done; phase done reads no output, so it never warns
    const { w } = worker(c2, { doneMaxMs: 100, doneRetryMs: 100, statusMs: 50, silentWarnMs: 1, ps: async () => '', progress: (l) => all.push(l) });
    await w.runJob(job(shas.main));
    assert.ok(all.some((l) => statusDone.test(l)), all.join('\n'));
    assert.ok(!all.some((l) => / status (wait|fetch|checkout|patch|done) .*WARNING/.test(l)), all.join('\n'));
    assert.match(all.at(-1), / summary done exit 0; not sent \(500\) in \d+ s · steps /, all.join('\n'));
  } finally {
    released = true;
    await c2.close();
  }
});

test('a stopped job: the summary says stopped and has the counts of its output', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const { w, home } = worker(c, { env: { FAKE_TESTS: '1', FAKE_SLEEP: '20000' }, statusMs: 60000, progress: (l) => all.push(l) });
    const j = job(shas.main, { part: 1, parts: 3 });
    const run = w.runJob(j);
    const out = path.join(home, 'jobs', `${j.id}.out`);
    const printed = () => { try { return readFileSync(out, 'utf8').includes('ℹ skipped 0'); } catch { return false; } };
    for (let i = 0; i < 400 && !printed(); i++) await sleep(25);
    assert.ok(printed(), 'the fake suite printed its test lines');
    w.stop();
    await run;
    assert.match(all.at(-1), / summary stopped in \d+ s · .*· tests 3 passed, 1 failed, 0 skipped/, all.join('\n'));
  } finally { await c.close(); }
});

test('the real ps: a status line of the test phase has the CPU and the memory', async () => {
  const c = await coordinator();
  // #379: the fake suite runs until a status line with the real ps facts showed, not for a fixed 600 ms
  const gate = mkdtempSync(path.join(tmp, 'gate-'));
  let run;
  try {
    const all = [];
    const { w } = worker(c, { env: { FAKE_GATE_DIR: gate }, statusMs: 100, progress: (l) => all.push(l) });
    run = w.runJob(job(shas.main, { part: 1, parts: 3 }));
    const real = / status test \d+ s · cpu \d+% · mem \d+(\.\d)? [MG]B · \d+ procs/;
    const seen = await until(() => all.some((l) => real.test(l)), 30000);
    writeFileSync(path.join(gate, 'end'), '');
    await run;
    assert.ok(seen, all.join('\n'));
  } finally {
    writeFileSync(path.join(gate, 'end'), '');
    await run?.catch(() => {});
    await c.close();
  }
});

test('the command: every line after the lock goes to the terminal and to <home>/logs/worker.log', async () => {
  const j = job(shas.main, { os: 'any' });
  const c = await coordinator({ next: (i) => (i === 1 ? j : null) });
  const home = mkdtempSync(path.join(tmp, 'home-log-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-log-'));
  const tokenFile = path.join(tmp, 'token-log');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, ...fx.gitEnv, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--budget', '4', '--name', 'mini', '--bench', 'off', '--page', 'off'],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const file = path.join(home, 'logs', 'worker.log');
  const text = () => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
  try {
    for (let i = 0; i < 200 && !/ summary /.test(text()); i++) await sleep(50);
    const ended = new Promise((r) => child.on('exit', r));
    process.kill(child.pid, 'SIGTERM');
    await ended;
    const logged = text();
    for (const re of [
      /^test worker mini: asks 127\.0\.0\.1:\d+ for work$/m,
      new RegExp(`^test worker mini: ${STAMP} job ${j.id} got job origin ${shas.main.slice(0, 7)} full \\(git\\)$`, 'm'),
      new RegExp(`job ${j.id} step fetch ${S}$`, 'm'),
      new RegExp(`job ${j.id} step test ${S}$`, 'm'),
      new RegExp(`job ${j.id} done exit 0 in \\d+ s$`, 'm'),
      new RegExp(`job ${j.id} summary done exit 0 in \\d+ s`, 'm'),
    ]) {
      assert.match(logged, re);
      assert.match(stderr, re);
    }
    // --page off: the worker starts no page (no page on and no page not started line)
    assert.doesNotMatch(stderr, /: page (on|not started)/);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

// --- the worker page: the options, the shared process sample, pageState() and the command (#344) ---

test('parseOptions: the page options and their defaults; a bad value is an error', () => {
  const base = ['--url', 'https://mini.example.test', '--token-file', '/tmp/token'];
  const o = parseOptions(base);
  assert.equal(o.page, 'on');
  assert.equal(o.pageBind, '127.0.0.1');
  assert.equal(o.pagePort, 4896);
  assert.deepEqual(parseOptions([...base, '--page', 'maybe']), { error: '--page must be on or off' });
  assert.equal(parseOptions([...base, '--page', 'off']).page, 'off');
  for (const p of ['0', '70000', '-1', 'x']) assert.deepEqual(parseOptions([...base, '--page-port', p]), { error: '--page-port must be a whole number from 1 to 65535' }, p);
  assert.equal(parseOptions([...base, '--page-port', '4900']).pagePort, 4900);
  assert.deepEqual(parseOptions([...base, '--page-bind', '192.168.1.10']), { error: '--page-bind must be 127.0.0.1, ::1 or a Tailscale address of this computer' });
  assert.equal(parseOptions([...base, '--page-bind', '::1']).pageBind, '::1');
});

test('parseOptions: --open is off by default, on or off, else an error', () => {
  const base = ['--url', 'https://mini.example.test', '--token-file', '/tmp/token'];
  assert.equal(parseOptions(base).open, 'off');
  assert.equal(parseOptions([...base, '--open', 'on']).open, 'on');
  assert.deepEqual(parseOptions([...base, '--open', 'yes']), { error: '--open must be on or off' });
});

test('openCommand() and openInBrowser(): the opener of each platform; a missing opener or a spawn error is no crash', () => {
  const url = 'http://127.0.0.1:4896/';
  assert.deepEqual(openCommand(url, 'darwin'), ['open', [url]]);
  assert.deepEqual(openCommand(url, 'linux'), ['xdg-open', [url]]);
  assert.deepEqual(openCommand(url, 'win32'), ['cmd', ['/c', 'start', '', url]]);
  assert.equal(openCommand(url, 'aix'), null);
  const calls = [];
  const fake = (cmd, args, opts) => { calls.push([cmd, args, opts.detached]); return { on() {}, unref() {} }; };
  assert.equal(openInBrowser(url, { platform: 'darwin', run: fake }), true);
  assert.deepEqual(calls, [['open', [url], true]]);
  assert.equal(openInBrowser(url, { platform: 'aix', run: fake }), false);
  assert.equal(openInBrowser(url, { platform: 'linux', run: () => { throw new Error('ENOENT'); } }), false);
});

/** Waits until `ok()` is true (every 10 ms, at most `ms`). */
const until = async (ok, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end && !ok();) await sleep(10);
  return ok();
};

test('pageState() during a running job: the job facts and its status text; two reads within sampleMs take at most one ps sample; after the job no job', async () => {
  const c = await coordinator();
  try {
    const j = job(shas.main, { part: 1, parts: 3 });
    let w;
    let calls = 0;
    const ps = async () => {
      calls++;
      const pid = w.jobs.get(j.id)?.child?.pid;
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_SLEEP: '2000' }, statusMs: 60000, sampleMs: 300, ps }).w;
    assert.deepEqual(w.pageState('mini').jobs, []);
    const run = w.runJob(j);
    let item = null;
    assert.ok(await until(() => {
      item = w.pageState('mini').jobs[0];
      return /^status test .* cpu 250% /.test(item?.text || '');
    }), JSON.stringify(item));
    assert.equal(item.id, j.id);
    assert.equal(item.repo, 'origin');
    assert.equal(item.sha, shas.main.slice(0, 7));
    assert.equal(item.suite, 'full');
    assert.equal(item.part, 1);
    assert.equal(item.parts, 3);
    assert.equal(typeof item.startedAt, 'number');
    assert.equal(item.warn, false);
    const s = w.pageState('mini');
    assert.equal(s.name, 'mini');
    assert.equal(typeof s.at, 'number');
    assert.deepEqual(s.lines, []);
    // the sample rule: a read starts at most one sample per sampleMs
    const before = calls;
    w.pageState('mini');
    await sleep(50);
    w.pageState('mini');
    assert.ok(calls - before <= 1, `${calls - before} ps calls`);
    await run;
    assert.deepEqual(w.pageState('mini').jobs, []);
  } finally { await c.close(); }
});

test('pageState() of a test phase with no output after silentWarnMs: warn true and the WARNING text', async () => {
  const c = await coordinator();
  try {
    const j = job(shas.main);
    const { w } = worker(c, { env: { FAKE_SLEEP: '1500' }, statusMs: 60000, silentWarnMs: 200, sampleMs: 60000 });
    const run = w.runJob(j);
    let item = null;
    assert.ok(await until(() => {
      item = w.pageState('mini').jobs[0];
      return item?.warn === true;
    }), JSON.stringify(item));
    assert.match(item.text, /WARNING: no output for/);
    await run;
  } finally { await c.close(); }
});

test('a tick within sampleMs of a page sample starts no ps call and still prints its status line', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const j = job(shas.main, { part: 1, parts: 3 });
    let w;
    const perPid = new Map();
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      if (pid) perPid.set(pid, (perPid.get(pid) || 0) + 1);
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_SLEEP: '800' }, statusMs: 100, sampleMs: 60000, ps, progress: (l) => all.push(l) }).w;
    const run = w.runJob(j);
    assert.ok(await until(() => !!w.jobs.get(j.id)?.child?.pid));
    w.pageState('mini');
    await run;
    assert.deepEqual([...perPid.values()], [1], 'one ps call for the test child');
    assert.ok(all.filter((l) => / status test \d+ s · cpu 250% · mem 200 MB · 1 procs/.test(l)).length >= 2, all.join('\n'));
  } finally { await c.close(); }
});

/** A commit with an install step (the fake install) before the fake suite. */
const installCommit = (branch) => commit(branch, {
  answers: { stack: { installCmd: 'node install.mjs', commands: { test: 'node fake-suite.mjs <shard> <shards>' } }, pipeline: { shards: { full: 3 } } },
  files: { 'install.mjs': FAKE_INSTALL, 'package.json': '{"name":"example-app"}\n', '.gitignore': 'node_modules/\n' },
});

test('a phase change right after a sample: the next read samples the new child at once (no sampleMs wait)', async () => {
  const sha = installCommit('page-install');
  const c = await coordinator();
  try {
    const j = job(sha, { part: 1, parts: 3 });
    let w;
    const perPid = new Map();
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      if (pid) perPid.set(pid, (perPid.get(pid) || 0) + 1);
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_SLEEP: '800', FAKE_INSTALL_SLEEP: '400' }, statusMs: 60000, sampleMs: 60000, ps }).w;
    const texts = [];
    const run = w.runJob(j);
    let ended = false;
    run.then(() => { ended = true; });
    while (!ended) {
      const t = w.pageState('mini').jobs[0]?.text;
      if (t) texts.push(t);
      await sleep(20);
    }
    assert.ok(texts.some((t) => /^status install .* cpu 250% /.test(t)), texts.join('\n'));
    assert.ok(texts.some((t) => /^status test .* cpu 250% /.test(t)), texts.join('\n'));
    assert.equal(perPid.size, 2, 'the install child and the test child');
    assert.deepEqual([...perPid.values()], [1, 1], 'one sample per child');
  } finally { await c.close(); }
});

test('a ps answer that comes after the phase changed is not kept; the next read samples again', async () => {
  const sha = installCommit('page-late');
  const c = await coordinator();
  try {
    const all = [];
    const j = job(sha, { part: 1, parts: 3 });
    let w;
    let first = true;
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      if (pid && first) {
        // the answer of the install child comes only after the install ended
        first = false;
        await until(() => w.jobs.get(j.id)?.child?.pid !== pid, 5000);
        return `${pid} 1 999.0 204800 node install.mjs\n`;
      }
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_SLEEP: '800', FAKE_INSTALL_SLEEP: '300' }, statusMs: 60000, sampleMs: 60000, ps, progress: (l) => all.push(l) }).w;
    const texts = [];
    const run = w.runJob(j);
    let ended = false;
    run.then(() => { ended = true; });
    while (!ended) {
      const t = w.pageState('mini').jobs[0]?.text;
      if (t) texts.push(t);
      await sleep(20);
    }
    assert.ok(!texts.some((t) => /cpu 999%/.test(t)), texts.join('\n'));
    assert.ok(texts.some((t) => /^status test .* cpu 250% /.test(t)), texts.join('\n'));
    assert.match(all.at(-1), / peak cpu 250%, mem 200 MB$/, 'the late answer is not in the peak');
  } finally { await c.close(); }
});

test('a ps hook that throws on every call: pageState() still answers, the job ends normally with cpu -, no unhandled rejection', async () => {
  const c = await coordinator();
  const rejections = [];
  const onRejection = (e) => rejections.push(e);
  process.on('unhandledRejection', onRejection);
  try {
    const all = [];
    let calls = 0;
    const ps = () => { calls++; throw new Error('no ps'); };
    const { w } = worker(c, { env: { FAKE_SLEEP: '600' }, statusMs: 100, sampleMs: 300, ps, progress: (l) => all.push(l) });
    const j = job(shas.main, { part: 1, parts: 3 });
    const run = w.runJob(j);
    let ended = false;
    run.then(() => { ended = true; });
    let reads = 0;
    while (!ended) {
      const s = w.pageState('mini');
      assert.equal(s.name, 'mini');
      reads++;
      await sleep(30);
    }
    await sleep(50);
    assert.ok(calls >= 1 && reads >= 1);
    assert.equal(c.calls.done[0].code, 0);
    assert.ok(all.some((l) => / status test \d+ s · cpu - · mem - /.test(l)), all.join('\n'));
    assert.deepEqual(rejections, []);
  } finally {
    process.off('unhandledRejection', onRejection);
    await c.close();
  }
});

/** Gives a port that was free a moment ago. */
const freePort = () => new Promise((resolve) => {
  const s = http.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** GET `route` on 127.0.0.1:`port` with the Host `127.0.0.1:<port>`. Gives `{ status, body }`. */
const pageGet = (port, route) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: route, headers: { host: `127.0.0.1:${port}` }, agent: false }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  req.on('error', reject);
  req.end();
});

test('the command: the page on --page-port serves the state with the worker lines; after SIGTERM the port is closed and the lock is gone', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-page-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-page-'));
  const tokenFile = path.join(tmp, 'token-page');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const port = await freePort();
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--name', 'mini', '--bench', 'off', '--page-port', String(port)],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  try {
    assert.ok(await until(() => /for work$/m.test(stderr)), stderr);
    assert.match(stderr, new RegExp(`^test worker mini: page on http://127\\.0\\.0\\.1:${port}/$`, 'm'));
    const r = await pageGet(port, '/status.json');
    assert.equal(r.status, 200);
    const s = JSON.parse(r.body);
    assert.equal(s.name, 'mini');
    assert.deepEqual(s.jobs, []);
    assert.ok(s.lines.some((l) => /^test worker mini: asks 127\.0\.0\.1:\d+ for work$/.test(l)), r.body);
    assert.ok(!r.body.includes(home), 'no home path on the page');
    const ended = new Promise((res) => child.on('exit', res));
    process.kill(child.pid, 'SIGTERM');
    await ended;
    await assert.rejects(pageGet(port, '/status.json'), (e) => e.code === 'ECONNREFUSED');
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

test('the command: --page-bind ::1 prints the page on line with the address in brackets', async (t) => {
  // a free port on the IPv6 loopback; a machine with no ::1 skips the test
  const probe = http.createServer();
  const port = await new Promise((res) => {
    probe.once('error', () => res(null));
    probe.listen(0, '::1', () => res(probe.address().port));
  });
  await new Promise((r) => (port === null ? r() : probe.close(r)));
  if (port === null) { t.skip('no IPv6 loopback'); return; }
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-page-v6-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-page-v6-'));
  const tokenFile = path.join(tmp, 'token-page-v6');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--name', 'mini', '--bench', 'off',
    '--page-bind', '::1', '--page-port', String(port)], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  try {
    assert.ok(await until(() => /for work$/m.test(stderr)), stderr);
    assert.match(stderr, new RegExp(`^test worker mini: page on http://\\[::1\\]:${port}/$`, 'm'));
  } finally {
    const ended = new Promise((resolve) => child.on('exit', resolve));
    if (child.exitCode === null) { process.kill(child.pid, 'SIGTERM'); await ended; }
    await c.close();
  }
});

test('the command: the page redacts the home in a real install failure line', async () => {
  const sha = commit('page-redaction', {
    answers: { stack: { installCmd: 'node install.mjs', commands: { test: 'node fake-suite.mjs <shard> <shards>' } } },
    files: { 'install.mjs': FAKE_INSTALL, 'package.json': '{"name":"example-app"}\n', 'install-exit': '1\n' },
  });
  const offered = job(sha, { os: 'any' });
  const c = await coordinator({ next: (n) => n === 1 ? offered : 'hold' });
  const home = mkdtempSync(path.join(tmp, 'home-page-redaction-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-page-redaction-'));
  const tokenFile = path.join(tmp, 'token-page-redaction');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, ...fx.gitEnv, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const port = await freePort();
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--name', 'mini', '--bench', 'off', '--page-port', String(port)],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  try {
    assert.ok(await until(() => stderr.includes(`see ${home}/logs/`), 30000), stderr);
    const state = JSON.parse((await pageGet(port, '/status.json')).body);
    assert.ok(state.lines.some((line) => line.includes('install failed') && line.includes('see <home>/logs/')), JSON.stringify(state.lines));
    assert.ok(state.lines.every((line) => !line.includes(home)), JSON.stringify(state.lines));
  } finally {
    const ended = new Promise((resolve) => child.on('exit', resolve));
    if (child.exitCode === null) { process.kill(child.pid, 'SIGTERM'); await ended; }
    await c.close();
  }
});

test('the command: the page keeps the last 100 worker lines in order', async () => {
  const offers = Array.from({ length: 110 }, () => job(shas.main, { os: 'any', args: ['../outside.test.mjs'] }));
  const c = await coordinator({ next: (n) => offers[n - 1] || 'hold' });
  const home = mkdtempSync(path.join(tmp, 'home-page-ring-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-page-ring-'));
  const tokenFile = path.join(tmp, 'token-page-ring');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, ...fx.gitEnv, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const port = await freePort();
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--name', 'mini', '--bench', 'off', '--page-port', String(port)],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  try {
    assert.ok(await until(() => c.calls.done.length === offers.length && (stderr.match(/ job \d+-\d+-\d+ summary /g) || []).length === offers.length, 30000), stderr);
    const expected = stderr.trimEnd().split('\n');
    assert.ok(expected.length > 100, String(expected.length));
    const state = JSON.parse((await pageGet(port, '/status.json')).body);
    assert.deepEqual(state.lines, expected.slice(-100));
  } finally {
    const ended = new Promise((resolve) => child.on('exit', resolve));
    if (child.exitCode === null) { process.kill(child.pid, 'SIGTERM'); await ended; }
    await c.close();
  }
});

test('the command: --page-bind 192.168.1.10 → exit 2 with the bind error, no lock and no logs folder', async () => {
  const home = path.join(tmp, 'home-page-bind');
  const said = [];
  const code = await main(['--url', 'http://127.0.0.1:9', '--token-file', path.join(tmp, 'missing-token'), '--repo', origin, '--home', home,
    '--page-bind', '192.168.1.10'], process.env, { log: (l) => said.push(l) });
  assert.equal(code, 2);
  assert.deepEqual(said, ['test worker: --page-bind must be 127.0.0.1, ::1 or a Tailscale address of this computer']);
  assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  assert.equal(existsSync(path.join(home, 'logs')), false);
});

test('the command: a page port that another server holds → one page not started (EADDRINUSE) line, and the worker still polls', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-page-busy-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-page-busy-'));
  const tokenFile = path.join(tmp, 'token-page-busy');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const holder = http.createServer((q, res) => res.end('other'));
  await new Promise((r) => holder.listen(0, '127.0.0.1', r));
  const port = holder.address().port;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--name', 'mini', '--bench', 'off', '--page-port', String(port)],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  try {
    assert.ok(await until(() => c.calls.next.length >= 1), stderr);
    assert.equal(stderr.match(/^test worker mini: page not started \(EADDRINUSE\)$/gm)?.length, 1, stderr);
    assert.doesNotMatch(stderr, /page on /);
    const ended = new Promise((res) => child.on('exit', res));
    process.kill(child.pid, 'SIGTERM');
    await ended;
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await new Promise((r) => holder.close(r));
    await c.close();
  }
});
