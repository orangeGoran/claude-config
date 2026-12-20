// Unit tests of apps/dashboard/core/failed-start.mjs, the pure helpers of a failed watcher start (#395).
//
//   node --test apps/dashboard/test/failed-start.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planHash, startRecord, failedStartRetry, dropFailedLaunch } from '../core/failed-start.mjs';

test('dropFailedLaunch: removes only a failed launch record; a starting launcher of the owner stays', () => {
  const launches = new Map([['acme-web/a', { state: 'failed', at: 1 }], ['acme-web/b', { state: 'starting', at: 2 }]]);
  assert.equal(dropFailedLaunch(launches, 'acme-web/a'), true);
  assert.equal(dropFailedLaunch(launches, 'acme-web/b'), false);
  assert.equal(dropFailedLaunch(launches, 'acme-web/c'), false);
  assert.deepEqual([...launches.keys()], ['acme-web/b']);
});

const TEXT = '# Plan: order notes\n\n- **Waits for**: api PR #1 merged\n\n## Goal\n\nAna Example adds notes.\n';
const conds = (...texts) => texts.map((text) => ({ text }));
const AT = '2026-12-20T12:00:00.500Z';
const failed = (extra = {}) => ({ at: AT, mode: 'pr', state: 'failed', ...extra });

test('planHash: 16 hex characters, another text gives another hash', () => {
  assert.match(planHash(TEXT), /^[0-9a-f]{16}$/);
  assert.equal(planHash(TEXT), planHash(TEXT));
  assert.notEqual(planHash(TEXT), planHash(TEXT + 'x'));
});

test('startRecord: keeps the condition texts and the hash; null waits for a go plan', () => {
  assert.deepEqual(startRecord({ at: AT, mode: 'pr', text: TEXT, conds: conds('api PR #1 merged') }),
    { at: AT, mode: 'pr', state: 'pending', hash: planHash(TEXT), waits: ['api PR #1 merged'] });
  assert.deepEqual(startRecord({ at: AT, mode: 'full', text: TEXT, conds: null }),
    { at: AT, mode: 'full', state: 'pending', hash: planHash(TEXT), waits: null });
});

test('failedStartRetry lines: (a) other lines → true; (b) the same lines → false', () => {
  assert.equal(failedStartRetry({ rec: failed({ waits: ['x merged'] }), text: TEXT, conds: conds('y merged') }).lines, true);
  assert.equal(failedStartRetry({ rec: failed({ waits: ['x merged'] }), text: TEXT, conds: conds('x merged') }).lines, false);
});

test('failedStartRetry lines: (c) an old record with no waits key reads savedWaits; (d) no old lines at all → false', () => {
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, savedWaits: [{ text: 'x merged', met: true }], conds: conds('y merged') }).lines, true);
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, savedWaits: [{ text: 'y merged', met: true }], conds: conds('y merged') }).lines, false);
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, conds: conds('y merged') }).lines, false);
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, savedWaits: 'bad', conds: conds('y merged') }).lines, false);
});

test('failedStartRetry lines: (e) a go plan (waits null) that has lines now → true; no lines now → false', () => {
  assert.equal(failedStartRetry({ rec: failed({ waits: null }), text: TEXT, conds: conds('y merged') }).lines, true);
  assert.equal(failedStartRetry({ rec: failed({ waits: null }), text: TEXT, conds: null }).lines, false);
  assert.equal(failedStartRetry({ rec: failed({ waits: null }), text: TEXT, conds: [] }).lines, false);
});

test('failedStartRetry: (f) a pending or started record → both false', () => {
  for (const state of ['pending', 'started'])
    assert.deepEqual(failedStartRetry({ rec: { at: AT, mode: 'pr', state, waits: ['x merged'], hash: 'ffffffffffffffff' }, text: TEXT,
      commitAt: Date.parse(AT) + 5000, conds: conds('y merged') }), { lines: false, content: false }, state);
  assert.deepEqual(failedStartRetry({ rec: null, text: TEXT }), { lines: false, content: false });
});

test('failedStartRetry content: (g) the hash of the text now → false, another text → true', () => {
  assert.equal(failedStartRetry({ rec: failed({ hash: planHash(TEXT) }), text: TEXT }).content, false);
  assert.equal(failedStartRetry({ rec: failed({ hash: planHash(TEXT) }), text: TEXT + 'more' }).content, true);
  // a record with a hash never reads the commit time
  assert.equal(failedStartRetry({ rec: failed({ hash: planHash(TEXT) }), text: TEXT, commitAt: Date.parse(AT) + 60000 }).content, false);
});

test('failedStartRetry content: (h) no hash: a commit a second later → true; the same second, before, or null → false', () => {
  const sec = Date.parse('2026-12-20T12:00:00.000Z');
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, commitAt: sec + 1000 }).content, true);
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, commitAt: sec }).content, false, 'the same second');
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, commitAt: sec - 1000 }).content, false, 'before');
  assert.equal(failedStartRetry({ rec: failed(), text: TEXT, commitAt: null }).content, false, 'no commit time');
});
