// The beat bodies of a running job carry the status of the job (statusOf() of job-status.mjs), #344.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdirSync, realpathSync } from 'node:fs';
import { normalizeOrigin } from '../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { answersOf, coordinator, fixture, FAKE_INSTALL } from './worker-helpers.mjs';

const fx = fixture('test-worker-beat-');
let origin; let commit; const shas = {};

before(() => {
  ({ origin, commit } = fx.repo('origin'));
  shas.main = commit('main');
});

after(() => fx.cleanup());

const worker = (c, over = {}) => fx.worker(c, { repos: [normalizeOrigin(origin)], beatMs: 100, statusMs: 100, ...over });
const job = (sha, over = {}) => fx.job(origin, sha, over);
/** The status objects of the beat bodies of job `id`, in the order the coordinator got them. */
const statuses = (c, id) => c.calls.beat.filter((b) => b && b.id === id).map((b) => b.status);

test('the beats of a running job carry the status: phase, cpu, memory, file name, counts, whole ms, a rising seq', async () => {
  const c = await coordinator();
  try {
    const j = job(shas.main, { part: 1, parts: 3 });
    let w;
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      return pid ? `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs\n` : '';
    };
    w = worker(c, { env: { FAKE_TESTS: '1', FAKE_SLEEP: '800' }, silentWarnMs: 60000, ps }).w;
    await w.runJob(j);
    const all = statuses(c, j.id);
    assert.ok(all.length >= 3, JSON.stringify(all));
    for (const b of c.calls.beat.filter((x) => x && x.id === j.id)) assert.ok('status' in b, 'every beat body has the status key');
    assert.notEqual(all[0], null, 'the first beat has a status');
    assert.equal(typeof all[0].phase, 'string');
    assert.equal(all[0].cpu, null, 'no process sample before the first tick');
    const live = all.filter(Boolean);
    const sampled = live.find((s) => s.phase === 'test' && s.cpu === 250);
    assert.ok(sampled, JSON.stringify(live));
    assert.equal(sampled.rssKb, 204800);
    assert.equal(sampled.procs, 1);
    assert.deepEqual(sampled.files, ['x.test.mjs'], 'a file outside the job folder goes by its name only');
    assert.equal(sampled.fileCount, 1);
    assert.ok(live.some((s) => s.phase === 'test' && s.pass === 3), JSON.stringify(live));
    for (const s of live) assert.ok(Number.isInteger(s.silentMs) && Number.isInteger(s.elapsedMs), JSON.stringify(s));
    for (let i = 1; i < live.length; i++) assert.ok(live[i].seq > live[i - 1].seq, `seq goes up: ${live.map((s) => s.seq)}`);
  } finally { await c.close(); }
});

test('a test file inside the job folder goes by its path relative to the folder', async () => {
  const c = await coordinator();
  try {
    const j = job(shas.main, { part: 1, parts: 3 });
    let w; let home;
    const ps = async () => {
      const pid = w.jobs.get(j.id)?.child?.pid;
      if (!pid) return '';
      const trees = path.join(realpathSync(home), 'trees');
      const key = readdirSync(trees)[0];
      return `${pid} 1 1.0 1024 node ${path.join(trees, key, '1', 'apps', 'a', 'test', 'x.test.mjs')}\n`;
    };
    ({ w, home } = worker(c, { env: { FAKE_SLEEP: '800' }, silentWarnMs: 60000, ps }));
    await w.runJob(j);
    const live = statuses(c, j.id).filter(Boolean);
    assert.ok(live.some((s) => s.phase === 'test' && s.files.length === 1 && s.files[0] === 'apps/a/test/x.test.mjs'), JSON.stringify(live));
  } finally { await c.close(); }
});

test('a test phase with no output for silentWarnMs gives a beat with warn true', async () => {
  const c = await coordinator();
  try {
    const j = job(shas.main, { part: 1, parts: 3 });
    const { w } = worker(c, { env: { FAKE_SLEEP: '1500' }, silentWarnMs: 300 });
    await w.runJob(j);
    const live = statuses(c, j.id).filter(Boolean);
    assert.ok(live.some((s) => s.phase === 'test' && s.warn === true), JSON.stringify(live));
    assert.ok(live.filter((s) => s.phase !== 'test' && s.phase !== 'install' && s.phase !== 'submodules').every((s) => s.warn === false));
  } finally { await c.close(); }
});

test('the counts are only in the test phase: the done beats have pass, fail and skip null', async () => {
  // the first done call gets 500, so the done phase beats while the worker sends the done again
  const c = await coordinator({ done: (n) => (n === 1 ? 500 : 200) });
  try {
    const j = job(shas.main, { part: 1, parts: 3 });
    const { w } = worker(c, { env: { FAKE_TESTS: '1', FAKE_SLEEP: '300' }, silentWarnMs: 60000, doneRetryMs: 400 });
    await w.runJob(j);
    const live = statuses(c, j.id).filter(Boolean);
    assert.ok(live.some((s) => s.phase === 'test' && s.pass === 3), JSON.stringify(live));
    const done = live.filter((s) => s.phase === 'done');
    assert.ok(done.length >= 1, JSON.stringify(live));
    for (const s of done) assert.deepEqual([s.pass, s.fail, s.skip], [null, null, null], JSON.stringify(s));
  } finally { await c.close(); }
});

test('a new phase drops the process sample of the old phase: the first test beats have cpu null, never the install cpu', async () => {
  const c = await coordinator();
  try {
    const sha = commit('with-install', {
      answers: answersOf({ install: 'node install.mjs', shards: 3 }),
      files: { '.gitignore': 'node_modules/\n', 'install.mjs': FAKE_INSTALL, 'package.json': '{"name":"acme-web"}\n' },
    });
    const j = job(sha, { part: 1, parts: 3 });
    let w;
    // the install child gets cpu 777; a test child gets no answer for 3 s, so no test tick sets a new sample
    const ps = async () => {
      const child = w.jobs.get(j.id)?.child;
      if (!child?.pid) return '';
      if (child.spawnargs.join(' ').includes('install.mjs')) return `${child.pid} 1 777.0 1024 node install.mjs\n`;
      return new Promise((res) => { setTimeout(() => res(''), 3000).unref(); });
    };
    w = worker(c, { env: { FAKE_INSTALL_SLEEP: '800', FAKE_SLEEP: '500' }, silentWarnMs: 60000, ps }).w;
    await w.runJob(j);
    const live = statuses(c, j.id).filter(Boolean);
    assert.ok(live.some((s) => s.phase === 'install' && s.cpu === 777), JSON.stringify(live));
    const tests = live.filter((s) => s.phase === 'test');
    assert.ok(tests.length >= 1, JSON.stringify(live));
    for (const s of tests) assert.equal(s.cpu, null, JSON.stringify(s));
  } finally { await c.close(); }
});
