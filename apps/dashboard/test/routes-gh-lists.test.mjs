import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ghListsRoutes } from '../routes/gh-lists.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'gh-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const bin = path.join(dir, 'bin'); mkdirSync(bin);
writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\ncat "$FAKE_GH_DATA"\n', { mode: 0o755 });
const data = path.join(dir, 'data');
const api = ghListsRoutes({ ENV: { PATH: bin + ':/usr/bin:/bin', FAKE_GH_DATA: data }, WATCH_MS: 0 });
const proj = { root: dir, name: 'example', group: 'demo', issuesUrl: 'https://github.com/example/demo/issues/' };

test('PR refresh reads fake gh data and keeps the newest branch entry', async () => {
  assert.deepEqual(api.routes, []);
  writeFileSync(data, JSON.stringify([{ number: 12, title: 'Ana Example', headRefName: 'auto/one', state: 'OPEN' },
    { number: 11, headRefName: 'auto/one', state: 'CLOSED' }]));
  await api.refreshPrList(proj);
  assert.equal(api.prsFor(proj)['auto/one'].number, 12);
  assert.equal(api.prLists[dir].flow.length, 2);
  assert.equal((await api.listOpenPrs(proj, 'main')).prs.length, 2);
});
test('cached triage and questions, empty data and gh errors', async () => {
  assert.equal(api.ghProblem('spawn gh ENOENT'), 'gh is not installed');
  assert.equal(api.ghProblem('not logged in'), 'gh is not logged in');
  assert.equal(api.ghProblem('first\nsecond'), 'first');
  writeFileSync(data, JSON.stringify({ items: [{ number: 1, title: 'Ana Example' }], full: false }));
  await api.refreshTriage(proj);
  assert.equal(api.triageFor(proj).items[0].number, 1);
  assert.deepEqual(api.triageFor({}).items, []);
  assert.equal(api.triageReader(proj, [proj]), true);
  const ticket = { key: 'example/demo#1', repo: 'example/demo', number: 1, url: 'https://example.test/1' };
  writeFileSync(data, '');
  await api.refreshQuestions(proj, ticket);
  assert.deepEqual(api.questionsFor(ticket, []).items, []);
  assert.deepEqual(api.questionsFor({ key: 'missing' }, []).items, []);
  const missing = ghListsRoutes({ ENV: { PATH: path.join(dir, 'missing') } });
  await missing.refreshPrList(proj);
  assert.equal(missing.prLists[dir].error, 'gh is not installed');
});
