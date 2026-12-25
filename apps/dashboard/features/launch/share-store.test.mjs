// Unit tests of apps/dashboard/features/launch/share-store.mjs: group-shares.json and the two /api/group-shares rows.
//
//   node --test apps/dashboard/features/launch/share-store.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shareStore } from './share-store.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';

const proj = (group) => ({ name: 'p-' + (group || 'none'), group, hasPipeline: true });
/** Runs `fn(w)` with a store over a new folder. `w.get()` and `w.post(body)` give `{ code, obj }`; `w.max` is the limit. */
const withStore = async (groups, fn) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'share-store-'));
  const w = { file: path.join(dir, 'group-shares.json'), max: 10, projects: groups.map(proj) };
  w.ctx = {
    CENTRAL: dir, allProjects: () => w.projects, json: (res, code, obj) => ({ code, obj }),
    loadJson: (f, d = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => writeFileSync(f, JSON.stringify(o)),
  };
  w.store = shareStore(w.ctx, () => w.max);
  const row = (m) => w.store.routes.find((r) => r.method === m && r.path === '/api/group-shares').handler;
  w.get = () => row('GET')({ res: {} });
  w.post = (b) => row('POST')({ res: {}, b });
  w.saved = () => JSON.parse(readFileSync(w.file, 'utf8'));
  try { await fn(w); } finally { rmSync(dir, RM_RETRY); }
};
const g = (group, weight, slots) => ({ group, weight, ...(slots === undefined ? {} : { slots }) });

test('GET: the start values with no file, and the slots follow the limit', async () => {
  await withStore(['acme', 'beta', 'gamma'], async (w) => {
    assert.deepEqual(await w.get(), { code: 200, obj: { maxRuns: 10, groups: [g('acme', 6, 6), g('beta', 2, 2), g('gamma', 2, 2)] } });
    w.max = 5;
    assert.deepEqual((await w.get()).obj, { maxRuns: 5, groups: [g('acme', 6, 3), g('beta', 2, 1), g('gamma', 2, 1)] });
    assert.ok(!existsSync(w.file), 'a read writes no file');
  });
});

test('answer() gives the body of the GET route, also after a save', async () => {
  await withStore(['acme', undefined, 'beta'], async (w) => {
    assert.deepEqual(w.store.answer(), { maxRuns: 10, groups: [g('acme', 6, 8), g('beta', 2, 2), g('', 0, 0)] });
    assert.deepEqual(w.store.answer(), (await w.get()).obj);
    await w.post({ groups: [g('beta', 1), g('acme', 1), g('', 0)] });
    assert.deepEqual(w.store.answer().groups.map((x) => x.group), ['beta', 'acme', '']);
    assert.deepEqual(w.store.answer(), (await w.get()).obj);
  });
});

test('POST: saves the order and the weights, and answers with the GET shape; "no group" is saved last', async () => {
  await withStore(['acme', undefined, 'beta'], async (w) => {
    const r = await w.post({ groups: [g('', 1), { ...g('beta', 6), slots: 9 }, g('acme', 3)] });
    assert.deepEqual(r, { code: 200, obj: { ok: true, maxRuns: 10, groups: [g('beta', 6, 6), g('acme', 3, 3), g('', 1, 1)] } });
    assert.deepEqual(w.saved(), { groups: [g('beta', 6), g('acme', 3), g('', 1)] });
    assert.deepEqual((await w.get()).obj.groups, r.obj.groups);
    assert.deepEqual(w.store.list(w.projects), w.saved().groups);
  });
});

test('POST: a bad body gives its 400 and leaves the file as it is', async () => {
  await withStore(['acme', 'beta'], async (w) => {
    const good = { groups: [g('beta', 1), g('acme', 1)] };
    await w.post(good);
    const names = { code: 400, obj: { error: 'the groups changed: open Settings again' } };
    for (const b of [{}, { groups: 'x' }, { groups: [] }, { groups: [g('acme', 1)] }, { groups: [g('acme', 1), g('acme', 1)] },
      { groups: [g('acme', 1), g('beta', 1), g('gamma', 1)] }, { groups: [g('acme', 1), g('gamma', 1)] }, { groups: [null, g('acme', 1)] }])
      assert.deepEqual(await w.post(b), names, JSON.stringify(b));
    for (const bad of [-1, 101, 1.5, '3', null, undefined])
      assert.deepEqual(await w.post({ groups: [g('acme', 5), { group: 'beta', weight: bad }] }), { code: 400, obj: { error: 'weight must be 0 to 100' } }, String(bad));
    assert.deepEqual(w.saved(), good);
  });
});

test('a file that is not JSON, or has no list, gives the start values', async () => {
  await withStore(['acme', 'beta'], async (w) => {
    for (const text of ['{ broken', 'null', '5', '{"groups":"x"}']) {
      writeFileSync(w.file, text);
      assert.deepEqual((await w.get()).obj.groups.map((x) => x.weight), [6, 2], text);
    }
  });
});

test('an error gives 500 with one log line', async (t) => {
  await withStore(['acme'], async (w) => {
    const logs = [];
    t.mock.method(console, 'log', (l) => logs.push(l));
    w.ctx.writeJsonFile = () => { throw new Error('disk full'); };
    assert.deepEqual(await w.post({ groups: [g('acme', 1)] }), { code: 500, obj: { error: 'group shares error' } });
    w.ctx.allProjects = () => { throw new Error('no registry'); };
    assert.deepEqual(await w.get(), { code: 500, obj: { error: 'group shares error' } });
    assert.deepEqual(logs, ['group shares: disk full', 'group shares: no registry']);
  });
});
