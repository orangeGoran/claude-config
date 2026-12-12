// Tests of the pure board helpers of apps/dashboard/board.mjs (a column of a group's GitHub Projects board).
//
//   node --test apps/dashboard/test/board.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardArgs, boardColumns, boardItems, boardLine, BOARD_ITEMS_MAX } from '../../core/board.mjs';

const PROJECTS = [{ name: 'acme-api', repo: 'example/acme-api' }, { name: 'acme-web', repo: 'example/acme-web' }];
const issue = (repo, number, title, extra = {}) => ({ id: 'I' + number, title, ...extra, content: { type: 'Issue', number, repository: repo, title, url: 'https://github.com/' + repo + '/issues/' + number, body: '' } });
const pr = (n) => ({ id: 'P' + n, title: 'PR ' + n, content: { type: 'PullRequest', number: n, repository: 'example/acme-api', title: 'PR ' + n } });
const draft = (n) => ({ id: 'D' + n, title: 'Draft ' + n, content: { type: 'DraftIssue', title: 'Draft ' + n, body: '' } });

test('board.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../../core/board.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('boardArgs: the item-list read of one column, and the field-list read of the columns', () => {
  assert.deepEqual(boardArgs('example/1', 'Ready'),
    ['project', 'item-list', '1', '--owner', 'example', '--format', 'json', '--limit', '201', '--query', 'status:"Ready" is:open']);
  assert.deepEqual(boardArgs('example/1'),
    ['project', 'field-list', '1', '--owner', 'example', '--format', 'json', '--limit', '100']);
  assert.deepEqual(boardArgs('my-org/123456', 'In progress').slice(1, 5), ['item-list', '123456', '--owner', 'my-org']);
  assert.equal(boardArgs('my-org/123456', 'In progress').at(-1), 'status:"In progress" is:open');
  assert.deepEqual(boardArgs('ana_acme/3', 'Ready').slice(1, 5), ['item-list', '3', '--owner', 'ana_acme']);
});

test('boardColumns: the options of the Status field in order; no Status field is an error', () => {
  const json = { fields: [
    { id: 'F1', name: 'Title', type: 'ProjectV2Field' },
    { id: 'F2', name: 'Priority', type: 'ProjectV2SingleSelectField', options: [{ id: 'a', name: 'P0' }] },
    { id: 'F3', name: 'Status', type: 'ProjectV2SingleSelectField', options: [{ id: 'b', name: 'Backlog' }, { id: 'r', name: 'Ready' }, { id: 'd', name: 'Done' }] },
  ], totalCount: 3 };
  assert.deepEqual(boardColumns(json), ['Backlog', 'Ready', 'Done']);
  const none = { error: 'the board has no Status field' };
  assert.deepEqual(boardColumns({ fields: [json.fields[0], json.fields[1]] }), none);
  assert.deepEqual(boardColumns({ fields: [{ name: 'status', options: [{ name: 'x' }] }] }), none, 'the name is Status, with that case');
  assert.deepEqual(boardColumns(null), none);
  assert.deepEqual(boardColumns({}), none);
});

test('boardItems: refs, projects, priority and size, skipped items, titles and alsoIn', () => {
  const overlaps = (ref) => (ref === 'example/acme-api#41' ? [{ name: 'a', status: 'active', maybe: false }] : []);
  const r = boardItems({ items: [
    issue('example/acme-api', 41, 'Language support', { status: 'Ready', priority: 'P1', size: 'M' }),
    issue('Example/Acme-Web', 42, 'Language picker'),
    issue('example/other-lib', 7, 'Parser fix'),
    draft(1),
    pr(43),
    issue('example/acme-web', 44, 'a\nb'.padEnd(300, 'x')),
  ], totalCount: 6 }, PROJECTS, overlaps);
  assert.equal(r.skipped, 2);
  assert.equal(r.full, false);
  assert.deepEqual(r.items[0], { ref: 'example/acme-api#41', title: 'Language support', project: 'acme-api', priority: 'P1', size: 'M', alsoIn: [{ name: 'a', status: 'active', maybe: false }] });
  assert.deepEqual(r.items[1], { ref: 'example/acme-web#42', title: 'Language picker', project: 'acme-web', priority: null, size: null, alsoIn: [] });
  assert.equal(r.items[2].ref, 'example/other-lib#7');
  assert.equal(r.items[2].project, null);
  assert.equal(r.items[3].title.length, 200);
  assert.doesNotMatch(r.items[3].title, /[\r\n]/);
  assert.ok(r.items[3].title.startsWith('a b'));
  assert.deepEqual(r.items.map((x) => x.ref), ['example/acme-api#41', 'example/acme-web#42', 'example/other-lib#7', 'example/acme-web#44'], 'the gh order');
});

test('boardItems: a title with a tab, a terminal colour code or a Unicode line end becomes one line of plain text', () => {
  const r = boardItems({ items: [issue('example/acme-api', 1, 'a\tb\u001b[31mc\u2028\u2029d\u007fe')] }, PROJECTS);
  assert.equal(r.items[0].title, 'a b [31mc d e');
  // the Priority and Size values are one line too
  const f = boardItems({ items: [issue('example/acme-api', 3, 't', { priority: 'P1\nrun x', size: 'M‮' })] }, PROJECTS).items[0];
  assert.deepEqual([f.priority, f.size], ['P1 run x', 'M ']);
  // a bidi control cannot show the title in another order
  assert.equal(boardItems({ items: [issue('example/acme-api', 2, 'fix ‮gnirts‬ done ⁦x⁩')] }, PROJECTS).items[0].title, 'fix  gnirts  done  x ');
});

test('boardItems: priority and size only as strings; no overlapsOf gives no alsoIn', () => {
  const r = boardItems({ items: [issue('example/acme-api', 1, 'x', { priority: 1, size: { name: 'M' } })] }, PROJECTS);
  assert.equal(r.items[0].priority, null);
  assert.equal(r.items[0].size, null);
  assert.deepEqual(r.items[0].alsoIn, []);
});

test('boardItems: the limit of 200 gh items and full', () => {
  const many = (n, from = 1) => Array.from({ length: n }, (_, i) => issue('example/acme-api', from + i, 'T' + (from + i)));
  const a = boardItems({ items: many(201) }, PROJECTS);
  assert.equal(a.items.length, 200);
  assert.equal(a.full, true);
  assert.equal(a.skipped, 0);
  assert.equal(BOARD_ITEMS_MAX, 200);
  const b = boardItems({ items: [...many(198), pr(1000), pr(1001)] }, PROJECTS);
  assert.deepEqual([b.items.length, b.skipped, b.full], [198, 2, false]);
  const prs = Array.from({ length: 10 }, (_, i) => pr(2000 + i));
  const c = boardItems({ items: [...prs, ...many(191)] }, PROJECTS);
  assert.deepEqual([c.items.length, c.skipped, c.full], [190, 10, true]);
});

test('boardItems: two projects with the same repo give the first name; bad content is skipped', () => {
  const two = [{ name: 'first', repo: 'example/acme-api' }, { name: 'second', repo: 'example/acme-api' }];
  assert.equal(boardItems({ items: [issue('example/acme-api', 5, 'x')] }, two).items[0].project, 'first');
  const bad = boardItems({ items: [null, {}, { content: { type: 'Issue', number: 0, repository: 'example/a' } },
    { content: { type: 'Issue', number: 3, repository: 'not a repo' } }, { content: { type: 'Issue', number: '3', repository: 'example/a' } }] }, two);
  assert.deepEqual([bad.items.length, bad.skipped], [0, 5]);
  assert.deepEqual(boardItems(null, two), { items: [], skipped: 0, full: false });
});

test('boardItems: an owner with `_` (a managed user login) is read; `_` first is not an owner', () => {
  const emu = [{ name: 'api', repo: 'ana_acme/api' }];
  const r = boardItems({ items: [issue('ana_acme/api', 5, 'Login'), issue('_ana/api', 6, 'x')] }, emu);
  assert.deepEqual(r.items.map((i) => [i.ref, i.project]), [['ana_acme/api#5', 'api']]);
  assert.equal(r.skipped, 1);
});

test('boardLine: the three lines of the plan example, byte for byte, and a may-be overlap', () => {
  assert.equal(boardLine({ ref: 'example/acme-api#41', title: 'Language support', project: 'acme-api', priority: 'P1', size: 'M', alsoIn: [{ name: 'a', status: 'active', maybe: false }] }),
    '  example/acme-api#41 Language support [P1 · M] @acme-api — also in sprint a (active)');
  assert.equal(boardLine({ ref: 'example/acme-web#42', title: 'Language picker', project: 'acme-web', priority: 'P2', size: null, alsoIn: [] }),
    '  example/acme-web#42 Language picker [P2] @acme-web');
  assert.equal(boardLine({ ref: 'example/other-lib#7', title: 'Parser fix', project: null, priority: null, size: null, alsoIn: [] }),
    '  example/other-lib#7 Parser fix — not a repo of this group');
  assert.equal(boardLine({ ref: 'example/acme-web#42', title: 'Language picker', project: 'acme-web', priority: null, size: null, alsoIn: [{ name: 'a', status: 'active', maybe: true }] }),
    '  example/acme-web#42 Language picker @acme-web — may also be in sprint a (active)');
  assert.equal(boardLine({ ref: 'example/acme-web#42', title: 'x', project: 'acme-web', alsoIn: [{ name: 'a', status: 'active', maybe: false }, { name: 'b', status: 'proposed', maybe: true }] }),
    '  example/acme-web#42 x @acme-web — also in sprint a (active); may also be in sprint b (proposed)');
});
