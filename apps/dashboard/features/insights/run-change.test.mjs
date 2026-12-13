// Tests of the change size of a run (features/insights/run-change.mjs), with a fake gh and made-up PR numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prNumberOf, readPrChange, cachedRunChange } from './run-change.mjs';

const REPORT = '# Run\n- **Branch**: `auto/x`\n- **Link**: Open PR | https://github.com/example/acme/pull/254\n';
const PROJ = { name: 'example-app', root: '/tmp/example-app' };

test('prNumberOf reads the PR number of the Link line, and null without one', () => {
  assert.equal(prNumberOf(REPORT), 254);
  assert.equal(prNumberOf('# Run\n- **Branch**: `auto/x`\n'), null);
  assert.equal(prNumberOf(null), null);
});

test('readPrChange reads additions, deletions and files through the REST API', async () => {
  const calls = [];
  const gh = async (proj, args) => { calls.push(args); return { ok: true, out: JSON.stringify({ additions: 120, deletions: 30, changed_files: 4 }) }; };
  assert.deepEqual(await readPrChange(gh, PROJ, 254), { pr: 254, additions: 120, deletions: 30, files: 4 });
  assert.deepEqual(calls, [['api', 'repos/{owner}/{repo}/pulls/254']]);
  const bad = await readPrChange(async () => ({ ok: false, output: 'HTTP 404' }), PROJ, 7);
  assert.deepEqual(bad, { pr: 7, error: 'cannot read PR #7' });
});

test('cachedRunChange reads once, shares a running read, keeps a good value and retries a failed one', async () => {
  let n = 0;
  const gh = async () => { n++; return { ok: true, out: '{"additions":5,"deletions":1,"changed_files":1}' }; };
  const cache = new Map();
  const [a, b] = await Promise.all([cachedRunChange(cache, 'k', { gh, proj: PROJ, reportText: REPORT }),
    cachedRunChange(cache, 'k', { gh, proj: PROJ, reportText: REPORT })]);
  assert.equal(n, 1);
  assert.deepEqual(a, b);
  await cachedRunChange(cache, 'k', { gh, proj: PROJ, reportText: REPORT });
  assert.equal(n, 1, 'a fresh value is kept');
  await cachedRunChange(cache, 'k', { gh, proj: PROJ, reportText: REPORT, now: Date.now() + 400000 });
  assert.equal(n, 2, 'an old value is read again');
  assert.equal(await cachedRunChange(cache, 'none', { gh, proj: PROJ, reportText: '# no link' }), null);
  let f = 0;
  const fail = async () => { f++; return { ok: false, output: 'x' }; };
  const fc = new Map();
  assert.ok((await cachedRunChange(fc, 'k', { gh: fail, proj: PROJ, reportText: REPORT })).error);
  await cachedRunChange(fc, 'k', { gh: fail, proj: PROJ, reportText: REPORT });
  assert.equal(f, 2, 'a failed read is not kept');
});
