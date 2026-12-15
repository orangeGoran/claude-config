import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, unlinkSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { mergeOrderRoutes, MERGE_ORDER_NEEDS, MERGE_ORDER_FILE, MERGE_ORDER_MAX, parseMergeOrder, readMergeOrder } from './merge-order.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

// a group acme with the projects acme-api and acme-web; other-web is in another group
const GROUPS = { 'acme-api': 'acme', 'acme-web': 'acme', 'other-web': 'other' };
const fakeCtx = (owns = true) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'merge-order-')); dirs.push(dir);
  const IO = {
    write: (f, t) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f + '.tmp', t); renameSync(f + '.tmp', f); },
    remove: (f) => { try { unlinkSync(f); } catch {} },
  };
  const ledger = { LEDGER_DIR: dir, CONDUCTOR_IO: IO, groupChatProj: (g) => (Object.values(GROUPS).includes(g) ? { group: g } : null) };
  const ctx = {
    json: () => {}, projByName: (n) => (GROUPS[n] ? { name: n, group: GROUPS[n] } : null),
    conductorNow: () => ({ ownsConductors: () => owns, NOT_OWNER: 'not the owner' }), ledgerNow: () => ledger,
  };
  return { ctx, file: path.join(dir, 'acme', MERGE_ORDER_FILE) };
};

test('MERGE_ORDER_NEEDS covers every context read', () => {
  const { ctx } = fakeCtx();
  assert.deepEqual(contextProblems(ctx, MERGE_ORDER_NEEDS, 'merge-order'), []);
  const src = readFileSync(new URL('./merge-order.mjs', import.meta.url), 'utf8');
  const destructured = src.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual(destructured.filter((k) => !MERGE_ORDER_NEEDS.includes(k)), []);
});

test('parseMergeOrder: keeps the order and refuses a bad ref, a foreign project, a repeat and too many PRs', () => {
  const inAcme = (p) => GROUPS[p] === 'acme';
  assert.deepEqual(parseMergeOrder(['acme-web#1206', 'acme-api#453'], inAcme), [{ project: 'acme-web', pr: 1206 }, { project: 'acme-api', pr: 453 }]);
  assert.match(parseMergeOrder([], inAcme).error, /at least one PR/);
  assert.match(parseMergeOrder('acme-api#1', inAcme).error, /at least one PR/);
  assert.match(parseMergeOrder(['acme-api 453'], inAcme).error, /bad PR "acme-api 453"/);
  assert.match(parseMergeOrder(['acme-api#0'], inAcme).error, /bad PR/);
  assert.match(parseMergeOrder(['PR #453'], inAcme).error, /bad PR/);
  assert.match(parseMergeOrder(['other-web#5'], inAcme).error, /other-web is not a project of the group/);
  assert.match(parseMergeOrder(['acme-api#7', 'acme-api#7'], inAcme).error, /acme-api#7 is named twice/);
  const many = Array.from({ length: MERGE_ORDER_MAX + 1 }, (_, i) => 'acme-api#' + (i + 1));
  assert.match(parseMergeOrder(many, inAcme).error, /at most 50 PRs/);
  assert.equal(parseMergeOrder(many.slice(0, MERGE_ORDER_MAX), inAcme).length, MERGE_ORDER_MAX);
});

test('readMergeOrder: a bad or empty file gives [], bad rows are skipped', () => {
  assert.deepEqual(readMergeOrder(''), []);
  assert.deepEqual(readMergeOrder('{nope'), []);
  assert.deepEqual(readMergeOrder('{"prs":"x"}'), []);
  assert.deepEqual(readMergeOrder(JSON.stringify({ prs: [{ project: 'acme-api', pr: 4 }, { project: 'acme-web', pr: '5' }, null, { project: 'acme-web', pr: 6, x: 1 }] })),
    [{ project: 'acme-api', pr: 4 }, { project: 'acme-web', pr: 6 }]);
});

test('POST /api/conductor/merge-order: saves, refuses and clears the order of a group', () => {
  const { ctx, file } = fakeCtx();
  const { routes, conductorMergeOrder } = mergeOrderRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['POST /api/conductor/merge-order']);
  const r = conductorMergeOrder({ group: 'ACME', prs: ['acme-web#1206', 'acme-api#453'] });
  assert.deepEqual(r, { code: 200, body: { ok: true, count: 2 } });
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(saved.prs, [{ project: 'acme-web', pr: 1206 }, { project: 'acme-api', pr: 453 }]);
  assert.ok(!Number.isNaN(Date.parse(saved.at)));
  assert.deepEqual(readMergeOrder(readFileSync(file, 'utf8')), saved.prs, 'the checklist reads what the route wrote');
  // a bad list keeps the saved order
  assert.deepEqual(conductorMergeOrder({ group: 'acme', prs: ['other-web#5'] }), { code: 400, body: { error: 'other-web is not a project of the group' } });
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).prs.length, 2);
  assert.deepEqual(conductorMergeOrder({ group: 'nope', prs: ['acme-api#1'] }), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(conductorMergeOrder({ group: 'acme', clear: true }), { code: 200, body: { ok: true, cleared: true } });
  assert.ok(!existsSync(file));
  assert.deepEqual(conductorMergeOrder({ group: 'acme', clear: true }).code, 200, 'a second clear is fine');
});

test('POST /api/conductor/merge-order: a dashboard that does not own the conductors writes nothing', () => {
  const { ctx, file } = fakeCtx(false);
  const r = mergeOrderRoutes(ctx).conductorMergeOrder({ group: 'acme', prs: ['acme-api#1'] });
  assert.deepEqual(r, { code: 200, body: { ok: false, output: 'not the owner' } });
  assert.ok(!existsSync(file));
});
