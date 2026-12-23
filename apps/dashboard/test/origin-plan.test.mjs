// Unit tests of apps/dashboard/core/origin-plan.mjs, with a fake gitRaw().
//
//   node --test apps/dashboard/test/origin-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchLine, fetchOrigin, pushHold, readOriginPlan } from '../core/origin-plan.mjs';

const OK = (out = '') => ({ ok: true, code: 0, out });
const FAIL = { ok: false, code: 128, out: '' };
const TIMEOUT = { ok: false, code: null, out: '' };

/** The io of one case: `answers` maps the git command (`show`, `ls-tree`, `remote`, `fetch`) to its result. */
const io = (answers, { dotGit = true } = {}) => {
  const calls = [];
  return {
    calls,
    gitRaw: async (root, args, limit) => {
      calls.push({ root, args, limit });
      assert.ok(answers[args[0]], 'the case must not call git ' + args[0]);
      return answers[args[0]];
    },
    existsSync: (f) => { assert.equal(f, '/work/demo/.git'); return dotGit; },
  };
};
const PLAN = { root: '/work/demo', base: 'main', rel: '.plans/orders.md' };
const REPO = { root: '/work/demo', base: 'main' };

test('readOriginPlan: the text of the plan on origin/<base>', async () => {
  const x = io({ show: OK('# Plan: orders\n') });
  assert.deepEqual(await readOriginPlan(x, PLAN), { state: 'text', text: '# Plan: orders\n' });
  assert.deepEqual(x.calls.map((c) => c.args), [['show', 'origin/main:.plans/orders.md']]);
});

for (const [name, answers, opts, state] of [
  ['a timeout (no exit code) is unreadable, with no more git calls', { show: TIMEOUT }, {}, 'unreadable'],
  ['a path that is not in the list is no copy', { show: FAIL, 'ls-tree': OK('') }, {}, 'none'],
  ['a listed path whose read failed is unreadable', { show: FAIL, 'ls-tree': OK('.plans/orders.md\n') }, {}, 'unreadable'],
  ['a missing ref with a remote named origin is unreadable', { show: FAIL, 'ls-tree': FAIL, remote: OK('fork\norigin\n') }, {}, 'unreadable'],
  ['no remote named origin is no copy', { show: FAIL, 'ls-tree': FAIL, remote: OK('origin2\n') }, {}, 'none'],
  ['no git repo is no copy', { show: FAIL, 'ls-tree': FAIL, remote: FAIL }, { dotGit: false }, 'none'],
  ['a failed git remote with a .git folder is unreadable', { show: FAIL, 'ls-tree': FAIL, remote: FAIL }, {}, 'unreadable'],
]) test('readOriginPlan: ' + name, async () => {
  assert.deepEqual(await readOriginPlan(io(answers, opts), PLAN), { state });
});

for (const [name, answers, same, want] of [
  ['no ref of the base is no hold', { 'rev-parse': FAIL }, null, null],
  ['a path that is not on origin waits for the push', { 'rev-parse': OK(), 'cat-file': FAIL }, null, 'waits for the push to origin/main'],
  ['other content on origin holds', { 'rev-parse': OK(), 'cat-file': OK() }, false,
    'the plan on origin/main differs from the local file: push or pull it'],
  ['the same content is no hold', { 'rev-parse': OK(), 'cat-file': OK() }, true, null],
]) test('pushHold: ' + name, async () => {
  const x = io(answers);
  const got = await pushHold({ gitRaw: x.gitRaw, same: async () => { assert.notEqual(same, null, 'no content check here'); return same; } }, PLAN);
  assert.equal(got, want);
  if (answers['cat-file']) assert.deepEqual(x.calls[1].args, ['cat-file', '-e', 'origin/main:.plans/orders.md']);
});

for (const [name, answers, opts, want] of [
  ['no remote named origin gives none, with no fetch', { remote: OK('fork\n') }, {}, 'none'],
  ['no git repo gives none, with no fetch', { remote: FAIL }, { dotGit: false }, 'none'],
  ['a failed git remote with a .git folder gives failed, with no fetch', { remote: FAIL }, {}, 'failed'],
  ['a failed fetch gives failed', { remote: OK('origin\n'), fetch: FAIL }, {}, 'failed'],
  ['a fetch that times out gives failed', { remote: OK('origin\n'), fetch: TIMEOUT }, {}, 'failed'],
  ['a good fetch gives ok', { remote: OK('origin\n'), fetch: OK() }, {}, 'ok'],
]) test('fetchOrigin: ' + name, async () => {
  assert.equal(await fetchOrigin(io(answers, opts), REPO), want);
});

/** Lets all promise callbacks that are ready run. */
const turn = () => new Promise((resolve) => setImmediate(resolve));

test('fetchLine: the work of one root runs one after the other, also after a throw; another root does not wait', async () => {
  const log = [];
  let end;
  const first = fetchLine('/work/demo', async () => { log.push('first'); await new Promise((r) => { end = r; }); throw new Error('no'); });
  const second = fetchLine('/work/demo', async () => { log.push('second'); return 2; });
  const other = fetchLine('/work/shop', async () => { log.push('other'); return 3; });
  assert.equal(await other, 3);
  await turn();
  assert.deepEqual(log, ['first', 'other'], 'the second work waits');
  end();
  await assert.rejects(first, /no/);
  assert.equal(await second, 2);
  assert.deepEqual(log, ['first', 'other', 'second']);
});

test('fetchLine: a third work waits for the second, also when it comes after the first ended', async () => {
  const log = [], end = {};
  // its own root: when this test fails, its open work does not block the line of the next tests
  const work = (name) => fetchLine('/work/three', () => { log.push(name); return new Promise((r) => { end[name] = r; }); });
  const first = work('first'), second = work('second');
  await turn();
  end.first();
  await first;
  await turn();
  assert.deepEqual(log, ['first', 'second']);
  const third = work('third');
  await turn();
  assert.deepEqual(log, ['first', 'second'], 'the third work waits for the second');
  end.second();
  await second;
  await turn();
  assert.deepEqual(log, ['first', 'second', 'third']);
  end.third();
  await third;
});

test('fetchOrigin: the fetch waits for the earlier git work of the same root', async () => {
  let end;
  const push = fetchLine('/work/demo', () => new Promise((r) => { end = r; }));
  const x = io({ remote: OK('origin\n'), fetch: OK() });
  const got = fetchOrigin(x, REPO);
  await turn();
  assert.deepEqual(x.calls.map((c) => c.args[0]), ['remote'], 'no fetch while the other work runs');
  end();
  await push;
  assert.equal(await got, 'ok');
  assert.deepEqual(x.calls.map((c) => c.args[0]), ['remote', 'fetch']);
});

test('fetchOrigin: writes the remote ref of the base, with the limit of DASH_ORIGIN_FETCH_MS (15000 when not set or 0)', async () => {
  const old = process.env.DASH_ORIGIN_FETCH_MS;
  try {
    for (const [value, limit] of [[undefined, 15000], ['0', 15000], ['60000', 60000], ['120001', 15000]]) {
      if (value === undefined) delete process.env.DASH_ORIGIN_FETCH_MS; else process.env.DASH_ORIGIN_FETCH_MS = value;
      const x = io({ remote: OK('origin\n'), fetch: OK() });
      await fetchOrigin(x, REPO);
      assert.deepEqual(x.calls[1], { root: '/work/demo',
        args: ['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'], limit }, String(value));
    }
  } finally {
    if (old === undefined) delete process.env.DASH_ORIGIN_FETCH_MS; else process.env.DASH_ORIGIN_FETCH_MS = old;
  }
});
