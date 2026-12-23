// Tests of the GitHub reads of the epics (epics-read.mjs), with a fake gh that counts its calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { epicsReader } from './epics-read.mjs';
import { redact } from '../../core/watch.mjs';

const WEB = 'example/acme-web', API = 'example/acme-api';
const PROJECTS = [
  { name: 'acme-web', group: 'acme', root: '/r/web', issuesUrl: 'https://github.com/Example/acme-web/issues/' },
  { name: 'acme-api', group: 'acme', root: '/r/api', issuesUrl: 'https://github.com/example/acme-api/issues/' },
];
const HOUR = 3600000;
const issue = (number, o = {}) => ({ number, title: 'Issue ' + number, html_url: 'https://github.com/x/' + number, body: 'secret body text',
  sub_issues_summary: { total: 0, completed: 0 }, updated_at: '2026-12-20T10:00:00Z', ...o });
const parent = (number, total = 1, completed = 0) => issue(number, { sub_issues_summary: { total, completed } });
const pr = (number) => ({ number, title: 'PR ' + number, html_url: 'u', body: '', pull_request: { url: 'u' }, updated_at: 'u' });
const range = (from, n, make = issue) => Array.from({ length: n }, (_, i) => make(from + i));

/**
 * Makes a reader on a throwaway folder. `lists` is repo -> raw rows, `fail` is repo -> gh output of a failed list, and
 * `failSubs` is parent key -> the output of a failed sub-issue read; a test changes them between two refreshes.
 */
function harness(t, lists, o = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'epics-read-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'epics.json');
  const h = { file, lists, fail: {}, failSubs: {}, subs: {}, args: [], listCalls: [], subCalls: [], lock: true, onSub: () => {} };
  const ctx = {
    CENTRAL: dir, redact, ghProblem: (out) => out.split('\n')[0].slice(0, 160), holdsLock: () => h.lock, allProjects: () => o.projects || PROJECTS,
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, v) => writeFileSync(f, JSON.stringify(v)),
    gh: async (proj, args) => {
      h.args.push(args);
      const m = /^repos\/(.+)\/issues\?.*per_page=100&page=(\d+)$/.exec(args[1]);
      h.listCalls.push(m[1] + ' ' + m[2]);
      if (h.fail[m[1]]) return { ok: false, output: h.fail[m[1]] };
      return { ok: true, out: JSON.stringify(h.lists[m[1]].slice((m[2] - 1) * 100, m[2] * 100)) };
    },
    listSubIssues: async (proj, { repo, number }) => {
      const key = repo + '#' + number;
      h.subCalls.push(key);
      h.onSub(key);
      if (h.failSubs[key]) return { ok: false, output: h.failSubs[key] };
      return { ok: true, rows: h.subs[key] || [{ number: number + 1000, repo: 'Example/Acme-Web', title: 'Sub', body: 'secret body text', state: 'closed',
        url: 'u', closedAt: '2026-12-21T09:00:00Z', stateReason: 'completed' }] };
    },
    ...o.ctx,
  };
  h.reader = epicsReader(ctx);
  h.saved = () => JSON.parse(readFileSync(file, 'utf8'));
  h.edit = (fn) => { const c = h.saved(); fn(c); writeFileSync(file, JSON.stringify(c)); };
  /** Runs one refresh and gives the calls it made: [list calls, sub-issue calls]. */
  h.go = async () => { h.listCalls = []; h.subCalls = []; await h.reader.refresh(PROJECTS); return [h.listCalls.length, h.subCalls.length]; };
  return h;
}
/** Captures console.log during `fn`. */
const logged = async (t, fn) => { const m = t.mock.method(console, 'log', () => {}); try { await fn(); return m.mock.calls.map((c) => c.arguments.join(' ')); } finally { m.mock.restore(); } };

test('the first refresh reads each list and each parent, the next one only the lists', async (t) => {
  const h = harness(t, { [WEB]: [parent(1), parent(2), parent(3), ...range(4, 147)], [API]: [parent(1), issue(2), issue(3)] });
  assert.deepEqual(await h.go(), [3, 4]);
  assert.deepEqual(h.listCalls, [WEB + ' 1', WEB + ' 2', API + ' 1']);
  assert.deepEqual(await h.go(), [3, 0]);
  const c = h.saved();
  assert.deepEqual([c.v, c.repos[WEB].issues.length, c.repos[WEB].error], [1, 150, '']);
  assert.deepEqual(c.repos[WEB].issues[0], { number: 1, title: 'Issue 1', url: 'https://github.com/x/1', total: 1, completed: 0, updatedAt: '2026-12-20T10:00:00Z', parent: null, skip: null });
  assert.deepEqual(c.subs[WEB + '#1'].rows, [{ key: WEB + '#1001', repo: WEB, title: 'Sub', url: 'u', state: 'closed', stateReason: 'completed', closedAt: '2026-12-21T09:00:00Z', skip: null }]);
});

test('a parent is read again when its mark changed or its rows are older than 6 hours', async (t) => {
  const h = harness(t, { [WEB]: [parent(1, 2), parent(2, 2)], [API]: [] });
  await h.go();
  h.lists[WEB] = [parent(1, 2), parent(2, 2, 1)];
  await h.go();
  assert.deepEqual(h.subCalls, [WEB + '#2']);
  h.edit((c) => { c.subs[WEB + '#1'].at -= 6 * HOUR; c.subs[WEB + '#2'].at -= 5 * HOUR; });
  await h.go();
  assert.deepEqual(h.subCalls, [WEB + '#1']);
});

test('PRs are no issues but count for the page stop, and a number that comes twice counts once', async (t) => {
  const h = harness(t, { [WEB]: [...range(1, 60), ...range(61, 40, pr), issue(60), issue(101)], [API]: [] });
  await h.go();
  assert.deepEqual(h.listCalls, [WEB + ' 1', WEB + ' 2', API + ' 1']);
  assert.equal(h.saved().repos[WEB].issues.length, 61);
});

test('a repo with more than 20 full pages is an error', async (t) => {
  const h = harness(t, { [WEB]: range(1, 2000), [API]: [] });
  assert.deepEqual(await h.go(), [21, 0]);
  assert.match(h.saved().repos[WEB].error, /more than 2000/);
});

test('a PO question and a sprint issue keep their kind, and a skipped parent is not read', async (t) => {
  const h = harness(t, { [WEB]: [{ ...parent(1), body: '<!-- /shipyard-sprint -->' }, parent(2)], [API]: [] });
  h.subs[WEB + '#2'] = [{ number: 5, repo: WEB, title: 'PO question a-blocking-q1: x', body: '', state: 'open', url: 'u' }];
  await h.go();
  assert.deepEqual(h.subCalls, [WEB + '#2']);
  const c = h.saved();
  assert.deepEqual([c.repos[WEB].issues[0].skip, c.subs[WEB + '#2'].rows[0].skip], ['sprint', 'po']);
});

test('a failed list keeps the old issues and their time, and the parents stay', async (t) => {
  const h = harness(t, { [WEB]: [parent(1)], [API]: [] });
  await h.go();
  h.edit((c) => { c.repos[WEB].at = Date.now() - HOUR; });
  const before = h.saved();
  h.fail[WEB] = 'gh: HTTP 502\nmore text';
  await h.go();
  const c = h.saved();
  assert.deepEqual(c.repos[WEB], { ...before.repos[WEB], error: 'gh: HTTP 502' });
  assert.deepEqual(c.subs, before.subs);
  h.fail = {};
  await h.go();
  assert.equal(h.saved().repos[WEB].error, '');
});

test('a failed sub-issue read is tried again until it is good', async (t) => {
  const h = harness(t, { [WEB]: [parent(1, 2)], [API]: [] }), key = WEB + '#1';
  h.failSubs[key] = 'gh: HTTP 502';
  await h.go();
  assert.deepEqual(h.saved().subs[key], { at: null, mark: null, rows: null, error: 'gh: HTTP 502' });
  h.failSubs = {};
  assert.deepEqual(await h.go(), [2, 1]);
  const good = h.saved().subs[key];
  assert.equal(good.error, '');
  // the mark changes, the read fails, and the mark goes back to its saved value: the error still asks for a new read
  h.lists[WEB] = [parent(1, 2, 1)];
  h.failSubs[key] = 'gh: HTTP 502';
  await h.go();
  assert.deepEqual(h.saved().subs[key], { ...good, error: 'gh: HTTP 502' });
  h.lists[WEB] = [parent(1, 2)];
  h.failSubs = {};
  assert.deepEqual(await h.go(), [2, 1]);
  assert.equal(h.saved().subs[key].error, '');
});

test('a plain HTTP 403 and a row with no count fail only their own repo', async (t) => {
  const h = harness(t, { [WEB]: [parent(1)], [API]: [parent(2)] });
  h.fail[WEB] = 'gh: Resource not accessible (HTTP 403)';
  assert.deepEqual(await h.go(), [2, 1]);
  h.fail = {};
  h.lists[WEB] = [parent(1), { ...issue(2), sub_issues_summary: undefined }];
  await h.go();
  assert.equal(h.saved().repos[WEB].error, 'gh gave a bad issue list');
  assert.equal(h.saved().repos[API].error, '');
  h.lists[WEB] = [parent(1)];
  h.failSubs[WEB + '#1'] = 'gh: Forbidden (HTTP 403)';
  h.lists[API] = [parent(2, 3)];
  assert.deepEqual(await h.go(), [2, 2]);
});

test('a parent that is missing from a list of two pages stays one more refresh', async (t) => {
  const h = harness(t, { [WEB]: [parent(1), ...range(2, 120)], [API]: [] }), key = WEB + '#1';
  await h.go();
  h.lists[WEB] = range(2, 120);
  assert.deepEqual(await h.go(), [3, 0]);
  let c = h.saved();
  assert.deepEqual([c.repos[WEB].issues.at(-1).number, c.repos[WEB].issues.at(-1).gone, !!c.subs[key]], [1, true, true]);
  await h.go();
  c = h.saved();
  assert.deepEqual([c.repos[WEB].issues.length, !!c.subs[key]], [120, false]);
});

test('with one page a missing parent goes at once, and so do the rows of an issue with no sub-issues left', async (t) => {
  const h = harness(t, { [WEB]: [parent(1), parent(2)], [API]: [] });
  await h.go();
  h.lists[WEB] = [issue(2)];
  await h.go();
  const c = h.saved();
  assert.deepEqual([c.repos[WEB].issues.map((i) => i.number), c.subs], [[2], {}]);
});

test('a rate limit stops the refresh and keeps what was read', async (t) => {
  for (const output of ['gh: API rate limit exceeded for user (HTTP 403)', 'You have exceeded a secondary Rate Limit', 'gh: HTTP 429']) {
    const h = harness(t, { [WEB]: [parent(1), parent(2), parent(3)], [API]: [parent(4)] });
    h.failSubs[WEB + '#2'] = output;
    assert.deepEqual(await h.go(), [2, 2], output);
    assert.deepEqual(Object.keys(h.saved().subs), [WEB + '#1', WEB + '#2']);
    const first = harness(t, { [WEB]: [], [API]: [parent(4)] });
    first.fail[WEB] = output;
    assert.deepEqual(await first.go(), [1, 0], output);
    assert.ok(first.saved().triedAt > 0);
  }
});

test('without the lock nothing is written', async (t) => {
  const h = harness(t, { [WEB]: [parent(1)], [API]: [] });
  h.onSub = () => { h.lock = false; };
  await h.go();
  assert.deepEqual(h.saved().subs, {});
  const none = harness(t, { [WEB]: [], [API]: [] });
  none.lock = false;
  await none.go();
  assert.equal(existsSync(none.file), false);
});

test('a repo that no group project has goes away', async (t) => {
  const h = harness(t, { [WEB]: [parent(1)], [API]: [parent(2)] });
  await h.go();
  await h.reader.refresh([PROJECTS[0], { ...PROJECTS[1], group: '' }]);
  assert.deepEqual([Object.keys(h.saved().repos), Object.keys(h.saved().subs)], [[WEB], [WEB + '#1']]);
});

test('check: starts a refresh only when it is time', async (t) => {
  const h = harness(t, { [WEB]: [], [API]: [] });
  await Promise.all([h.reader.check(), h.reader.check()]);
  assert.equal(h.listCalls.length, 2);
  await h.reader.check(); // the file has a young triedAt, as after a restart
  assert.equal(h.listCalls.length, 2);
  h.edit((c) => { c.triedAt -= h.reader.everyMs; });
  h.lock = false;
  await h.reader.check();
  assert.equal(h.listCalls.length, 2);
  h.lock = true;
  await h.reader.check();
  assert.equal(h.listCalls.length, 4);
});

test('check: off with DASH_EPICS_MS=0, and nothing to read with no group project', async (t) => {
  const old = process.env.DASH_EPICS_MS;
  process.env.DASH_EPICS_MS = '0';
  try {
    const h = harness(t, { [WEB]: [], [API]: [] });
    await h.reader.check();
    assert.deepEqual([h.reader.everyMs, h.listCalls], [0, []]);
  } finally { if (old === undefined) delete process.env.DASH_EPICS_MS; else process.env.DASH_EPICS_MS = old; }
  const h = harness(t, { [WEB]: [], [API]: [] }, { projects: PROJECTS.map((p) => ({ ...p, group: '' })) });
  await h.reader.check();
  assert.deepEqual([h.reader.everyMs, h.listCalls, existsSync(h.file)], [600000, [], false]);
});

test('a file of another version counts as missing', async (t) => {
  const h = harness(t, { [WEB]: [], [API]: [] });
  assert.deepEqual(h.reader.load(), { v: 1, triedAt: null, repos: {}, subs: {} });
  writeFileSync(h.file, JSON.stringify({ v: 2, triedAt: 5, repos: { a: 1 }, subs: {} }));
  assert.deepEqual(h.reader.load(), { v: 1, triedAt: null, repos: {}, subs: {} });
});

test('no issue body and no token is saved or logged', async (t) => {
  const token = 'ghp_' + 'abcdEFGHijklMNOPqrstUVWXyz0123456789';
  const h = harness(t, { [WEB]: [parent(1)], [API]: [] });
  h.fail[API] = 'gh: bad token ' + token;
  h.failSubs[WEB + '#1'] = 'gh: bad token ' + token;
  await h.go();
  h.failSubs = {};
  h.lists[WEB].push(parent(2));
  await h.go();
  const text = readFileSync(h.file, 'utf8');
  assert.match(h.saved().repos[API].error, /^gh: bad token /);
  assert.equal(text.includes('ghp_'), false);
  assert.equal(text.includes('secret body text'), false);
  const bad = harness(t, {}, { ctx: { gh: async () => { throw new Error('spawn failed ' + token); } } });
  const lines = await logged(t, () => bad.reader.check());
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^epics: spawn failed /);
  assert.equal(lines[0].includes('ghp_'), false);
});

test('the reads write nothing to GitHub', async (t) => {
  const h = harness(t, { [WEB]: [parent(1)], [API]: [] });
  await h.go();
  assert.ok(h.args.length);
  for (const args of h.args) {
    assert.equal(args[0], 'api');
    assert.equal(args.some((a) => ['-X', '--method', '-f', '-F', '--field', '--raw-field', '--input'].includes(a)), false);
  }
});

test('SUB_JQ of gh-lists.mjs gives the title, the closing time and the closing reason', (t) => {
  if (spawnSync('jq', ['--version']).error) return t.skip('jq is not installed');
  const src = readFileSync(new URL('../../routes/gh-lists.mjs', import.meta.url), 'utf8');
  const filter = src.match(/^const SUB_JQ = '(.*)';$/m)[1];
  const raw = [{ number: 101, repository_url: 'https://api.github.com/repos/example/acme-web', body: null, user: { login: 'ana-example' }, author_association: 'MEMBER',
    created_at: 'c', updated_at: 'u', state: 'closed', comments: 0, html_url: 'h', title: 'Export button', closed_at: '2026-12-21T09:00:00Z', state_reason: 'not_planned' }];
  const r = spawnSync('jq', ['-c', filter], { input: JSON.stringify(raw), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const row = JSON.parse(r.stdout);
  assert.deepEqual([row.number, row.repo, row.title, row.closedAt, row.stateReason], [101, WEB, 'Export button', '2026-12-21T09:00:00Z', 'not_planned']);
});
