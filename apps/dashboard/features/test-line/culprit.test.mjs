// Unit tests of the culprit search and the follow-up ticket of a red branch suite (culprit-core.mjs, culprit.mjs).
// All data is made up; gh and git are fakes, so no test reaches GitHub.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoOf } from '../../core/groups.mjs';
import { CHECK_SLOT } from './branch-suite-core.mjs';
import { bisectNext, prOfSubject, noPaths, ticketTitle, ticketBody, markerOf, suiteEvent } from './culprit-core.mjs';
import { culpritSearch, suiteTicket, findTicket, CULPRIT_MS } from './culprit.mjs';

const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

/** The rule of ghProblem() in routes/gh-lists.mjs. */
const ghProblem = (out) => /ENOENT/.test(out) ? 'gh is not installed'
  : /auth login|not logged/i.test(out) ? 'gh is not logged in' : out.split('\n')[0].slice(0, 160);

const GREEN = 'a'.repeat(40);
const sha = (i) => String(i).repeat(40).slice(0, 40).replace(/^./, 'c');
const PROJ = { name: 'acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' };
const REPO = 'example/acme-web';
const FILE = 'test/a.test.mjs';

/** Makes a worktree folder with the test files `files` and check-slot.mjs. */
function tree(files = [FILE, 'test/b.test.mjs', 'test/c.test.mjs', 'test/d.test.mjs'], slot = true) {
  const wt = mkdtempSync(path.join(os.tmpdir(), 'culprit-'));
  DIRS.push(wt);
  for (const f of files) { mkdirSync(path.dirname(path.join(wt, f)), { recursive: true }); writeFileSync(path.join(wt, f), '// test\n'); }
  if (slot) { mkdirSync(path.dirname(path.join(wt, CHECK_SLOT)), { recursive: true }); writeFileSync(path.join(wt, CHECK_SLOT), '// slot\n'); }
  return wt;
}

/**
 * Gives the search arguments and the call record for a history of `n` commits after GREEN. `broken(i, file)` tells if
 * `file` fails at commit index i (1…n). Options: `subjects` (index → subject), `gh` (the fake gh answer), `missing`
 * (index → file that does not exist there), `noSlot` (index with no check-slot.mjs), `exit` (index → exit code),
 * `stopAt` (index whose checkout stops), `parent` (the answer of C1^1), `list` (the rev-list answer).
 */
function world(n, broken, o = {}) {
  const shas = Array.from({ length: n }, (_, i) => sha(i + 1));
  const C = [GREEN, ...shas];
  const wt = tree();
  const calls = { runs: [], gh: [], checkouts: [] };
  let head = n;
  const ctx = {
    gitRaw: async (_wt, args) => {
      if (args[0] === 'rev-list') return o.list ?? { ok: true, out: shas.join('\n') + '\n' };
      if (args[0] === 'rev-parse') return o.parent ?? { ok: true, out: GREEN + '\n' };
      if (args[0] === 'log') return { ok: true, out: (o.subjects?.[C.indexOf(args[3])] ?? 'fix: no number') + '\n' };
      return { ok: false, out: '' };
    },
    gh: async (_p, args) => { calls.gh.push(args); return o.gh ? o.gh(args) : { ok: true, out: '7\n' }; },
  };
  const checkout = async (s) => {
    calls.checkouts.push(s);
    head = C.indexOf(s);
    if (o.stopAt === head) return { reason: 'checkout failed: see out' };
    // the files of this commit
    for (const f of [FILE, 'test/b.test.mjs', 'test/c.test.mjs', 'test/d.test.mjs']) {
      const p = path.join(wt, f);
      if (o.missing?.[head] === f) rmSync(p, { force: true }); else writeFileSync(p, '// test\n');
    }
    if (o.noSlot === head) rmSync(path.join(wt, CHECK_SLOT), { force: true });
    else { mkdirSync(path.dirname(path.join(wt, CHECK_SLOT)), { recursive: true }); writeFileSync(path.join(wt, CHECK_SLOT), '// slot\n'); }
    return null;
  };
  const child = async (phase, _node, args, cwd, _out, ms) => {
    assert.equal(phase, 'culprit');
    assert.equal(cwd, wt);
    assert.ok(ms > 0);
    calls.runs.push({ i: head, file: args[2] });
    if (o.exit?.[head] != null) return { code: o.exit[head] };
    return { code: broken(head, args[2]) ? 1 : 0 };
  };
  const args = { ctx, proj: PROJ, repo: REPO, branch: 'main', wt, child, checkout, install: async () => null, green: GREEN,
    tip: shas.at(-1), failed: [{ file: FILE, line: 12 }], flakyOut: (i) => path.join(wt, 'flaky-' + i + '.log') };
  return { args, calls, C, shas };
}

test('bisectNext: the middle index, null when done', () => {
  assert.equal(bisectNext(0, 3), 1);
  assert.equal(bisectNext(1, 3), 2);
  assert.equal(bisectNext(0, 1), null);
});

test('prOfSubject: a merge commit and a squash merge, else null', () => {
  assert.equal(prOfSubject('Merge pull request #289 from example-org/auto/x'), 289);
  assert.equal(prOfSubject('Invoice filter (#41)'), 41);
  assert.equal(prOfSubject('fix: no number'), null);
});

test('noPaths: a home folder and a /Users or /home prefix become ~/', () => {
  assert.equal(noPaths('/Users/ana/x'), '~/x');
  assert.equal(noPaths('/home/ana/x'), '~/x');
  assert.equal(noPaths('/srv/ana-home/x', '/srv/ana-home'), '~/x');
  assert.equal(noPaths('at /srv/ana-homes/x', '/srv/ana-home'), 'at /srv/ana-homes/x');
  assert.equal(noPaths('see `/Users/ana/x`'), 'see `~/x`');
  // a relative path with a home or Users folder in it is a repo file, not a local path
  assert.equal(noPaths('src/pages/home/menu/panel.test.tsx'), 'src/pages/home/menu/panel.test.tsx');
  assert.equal(noPaths('app/Users/list/view.test.mjs'), 'app/Users/list/view.test.mjs');
  assert.equal(noPaths('web/srv/ana-home/x', '/srv/ana-home'), 'web/srv/ana-home/x');
});

test('ticketTitle: the example, a long file cut to 200, no failed file', () => {
  assert.equal(ticketTitle('acme-web', 'main', 'e4f5a6b7c8', [{ file: 'test/panel-narrow.test.mjs', line: 35 }]),
    'Suite red: acme-web main at e4f5a6b: test/panel-narrow.test.mjs');
  assert.equal(ticketTitle('acme-web', 'main', 'e4f5a6b7c8', [{ file: 'x'.repeat(300) }]).length, 200);
  assert.equal(ticketTitle('acme-web', 'main', 'e4f5a6b7c8', []), 'Suite red: acme-web main at e4f5a6b: the suite failed');
});

test('markerOf: the exact line; a home path and a fake secret in the branch are not in it, and it stays the same per input', () => {
  assert.equal(markerOf('acme-web', 'main', 'e4f5a6b7c8'), '<!-- from-pipeline suite-red project=acme-web branch=main tip=e4f5a6b7c8 -->');
  const m = markerOf('acme-web', 'sprint//Users/ana/x-sk-test-0000aaaaaaaaaaaaaaaaaaaa', 'e4f5a6b7c8');
  assert.ok(!m.includes('/Users/ana'), m);
  assert.ok(!m.includes('sk-test-0000'), m);
  assert.equal(markerOf('acme-web', 'sprint//Users/ana/x-sk-test-0000aaaaaaaaaaaaaaaaaaaa', 'e4f5a6b7c8'), m);
});

test('ticketBody: one line per file, the flaky files, the counts, the report-only sentence, scrubbed values, the marker last', () => {
  const tip = 'e4f5a6b7c8d9';
  const body = ticketBody({ project: 'acme-web', branch: 'main', tip,
    failed: [{ file: 'test/panel-narrow.test.mjs', line: 35 }, { file: 'test/b.test.mjs', line: 3 }],
    flaky: ['test/c.test.mjs'], counts: { tests: 40, pass: 38, fail: 2, skipped: 0 },
    culprit: [{ file: 'test/panel-narrow.test.mjs', sha: 'c3d4e5f6a7', pr: 41, title: 'Invoice filter /Users/ana/x sk-test-0000aaaaaaaaaaaaaaaaaaaa (#41)' },
      { file: 'test/b.test.mjs', reason: 'the run of test/b.test.mjs at b2c3d4e timed out' }],
    culpritReason: null, reason: 'filler '.repeat(100) });
  assert.ok(body.includes('- `test/panel-narrow.test.mjs:35` — likely PR #41 (c3d4e5f: Invoice filter ~/x'), body);
  assert.ok(body.includes('- `test/b.test.mjs:3` — likely PR: unknown (the run of test/b.test.mjs at b2c3d4e timed out)'));
  assert.ok(body.includes('Flaky files (passed alone): `test/c.test.mjs`'));
  assert.ok(body.includes('Counts: 40 tests, 38 pass, 2 fail, 0 skipped'));
  assert.ok(body.includes('The dashboard reports this only: it plans, fixes and launches nothing. The owner decides.'));
  assert.ok(!body.includes('/Users/ana'));
  assert.ok(!body.includes('sk-test-0000'));
  assert.ok(body.length > 500);
  assert.equal(body.split('\n').at(-1), markerOf('acme-web', 'main', tip));
  // a culprit with a sha and no PR
  const b2 = ticketBody({ project: 'acme-web', branch: 'main', tip, failed: [{ file: FILE, line: 1 }],
    culprit: [{ file: FILE, sha: 'c3d4e5f6a7', pr: null, title: 'fix: x' }] });
  assert.ok(b2.includes('likely PR: unknown (commit c3d4e5f: fix: x)'));
});

test('suiteEvent: the red and green shapes; failed cut to 5; no url; another change gives null', () => {
  const entry = { tip: 'e4f5a6b', failed: Array.from({ length: 7 }, (_, i) => ({ file: 't' + i, line: i })),
    culprit: [{ file: 't0', sha: 'c3', pr: 41, title: 'x', url: 'https://github.com/example/acme-web/pull/41' }],
    ticket: { tip: 'e4f5a6b', state: 'made', ref: 'example/acme-web#52', url: 'u' }, reason: null, culpritReason: 'r' };
  const red = suiteEvent('red', 'main', entry);
  assert.deepEqual(Object.keys(red).sort(), ['branch', 'culprit', 'failed', 'reason', 'ticket', 'tip', 'type']);
  assert.equal(red.type, 'suite-red');
  assert.equal(red.failed.length, 5);
  assert.deepEqual(red.culprit, [{ file: 't0', sha: 'c3', pr: 41, title: 'x' }]);
  assert.equal(red.ticket, 'example/acme-web#52');
  assert.equal(red.reason, 'r');
  // the culprit items of the files after the fifth stay out of the event
  const many = { ...entry, culprit: entry.failed.map((f) => ({ file: f.file, reason: 'not searched' })) };
  assert.deepEqual(suiteEvent('red', 'main', many).culprit.map((c) => c.file), ['t0', 't1', 't2', 't3', 't4']);
  assert.deepEqual(suiteEvent('green', 'main', { ...entry, ticket: { state: 'todo' } }), { type: 'suite-green', branch: 'main', tip: 'e4f5a6b', ticket: null });
  assert.equal(suiteEvent(null, 'main', entry), null);
});

test('culpritSearch: 8 merges, C6 broken → runs at C4, C6, C5, culprit C6', async () => {
  const { args, calls, shas } = world(8, (i) => i >= 6);
  const r = await culpritSearch(args);
  assert.deepEqual(calls.runs.map((x) => x.i), [4, 6, 5]);
  assert.equal(r.culpritReason, null);
  assert.equal(r.culprit.length, 1);
  assert.equal(r.culprit[0].sha, shas[5]);
  assert.equal(r.culprit[0].file, FILE);
});

test('culpritSearch: 3 merges, C2 is Invoice filter (#41) → pr 41 from the subject, no gh call', async () => {
  const { args, calls, shas } = world(3, (i) => i >= 2, { subjects: { 2: 'Invoice filter (#41)' } });
  const r = await culpritSearch(args);
  assert.deepEqual(r.culprit, [{ file: FILE, sha: shas[1], pr: 41, title: 'Invoice filter (#41)' }]);
  assert.equal(calls.gh.length, 0);
});

test('culpritSearch: one merge since green → that merge, no run', async () => {
  const { args, calls, shas } = world(1, () => true, { subjects: { 1: 'Merge pull request #7 from example/x' } });
  const r = await culpritSearch(args);
  assert.equal(calls.runs.length, 0);
  assert.equal(r.culprit[0].sha, shas[0]);
  assert.equal(r.culprit[0].pr, 7);
});

test('culpritSearch: no green, green equal to the tip, a failed or empty rev-list, not first-parent → reason, no run', async () => {
  let w = world(3, () => true);
  assert.deepEqual(await culpritSearch({ ...w.args, green: null }), { culprit: [], culpritReason: 'no green run of main before this one' });
  w = world(3, () => true);
  assert.deepEqual(await culpritSearch({ ...w.args, green: w.args.tip }),
    { culprit: [], culpritReason: 'the red tip is the last green tip ' + w.args.tip.slice(0, 7) + ': no merge to search' });
  for (const list of [{ ok: false, out: '' }, { ok: true, out: '\n' }]) {
    w = world(3, () => true, { list });
    assert.deepEqual(await culpritSearch(w.args), { culprit: [], culpritReason: 'cannot read the merges since aaaaaaa' });
    assert.equal(w.calls.runs.length, 0);
  }
  w = world(3, () => true, { parent: { ok: true, out: 'b'.repeat(40) + '\n' } });
  assert.deepEqual(await culpritSearch(w.args),
    { culprit: [], culpritReason: 'the last green tip aaaaaaa is not on the first-parent line of main' });
  assert.equal(w.calls.runs.length, 0);
});

test('culpritSearch: a missing file passes; exit 2 ends the file; a stopped checkout and a missing check-slot end it', async () => {
  // 4 merges: mid 2 has no test file → pass, then mid 3 fails → culprit C3
  let w = world(4, (i) => i >= 3, { missing: { 2: FILE } });
  let r = await culpritSearch(w.args);
  assert.deepEqual(w.calls.runs.map((x) => x.i), [3]);
  assert.equal(r.culprit[0].sha, w.shas[2]);
  // exit 2 at C2 ends the first file; the second file goes on
  w = world(4, (i) => i >= 3, { exit: { 2: 2 } });
  r = await culpritSearch({ ...w.args, failed: [{ file: FILE, line: 1 }, { file: 'test/b.test.mjs', line: 2 }], });
  assert.deepEqual(r.culprit[0], { file: FILE, reason: 'the run of ' + FILE + ' at ' + w.shas[1].slice(0, 7) + ' ended with exit 2' });
  assert.equal(r.culprit[1].file, 'test/b.test.mjs');
  assert.ok(r.culprit[1].reason);
  w = world(4, () => true, { stopAt: 2 });
  r = await culpritSearch(w.args);
  assert.deepEqual(r.culprit, [{ file: FILE, reason: 'checkout failed: see out' }]);
  w = world(4, () => true, { noSlot: 2 });
  r = await culpritSearch(w.args);
  assert.deepEqual(r.culprit, [{ file: FILE, reason: 'no check-slot.mjs at ' + w.shas[1].slice(0, 7) }]);
  assert.equal(w.calls.runs.length, 0);
});

test('culpritSearch: 4 failed files → 3 searched, the fourth not searched', async () => {
  const w = world(2, () => true);
  const files = [FILE, 'test/b.test.mjs', 'test/c.test.mjs', 'test/d.test.mjs'].map((file) => ({ file, line: 1 }));
  const r = await culpritSearch({ ...w.args, failed: files });
  assert.equal(r.culprit.length, 4);
  for (const c of r.culprit.slice(0, 3)) assert.equal(c.sha, w.shas[0]);
  assert.deepEqual(r.culprit[3], { file: 'test/d.test.mjs', reason: 'not searched (only the first 3 files are)' });
  assert.deepEqual([...new Set(w.calls.runs.map((x) => x.file))], [FILE, 'test/b.test.mjs', 'test/c.test.mjs']);
});

test('culpritSearch: a clock past 2 hours after the first run ends the search with the time reason', async () => {
  const w = world(8, (i) => i >= 6);
  let t = 0;
  const now = () => t;
  const child = w.args.child;
  const r = await culpritSearch({ ...w.args, now, child: async (...a) => { const x = await child(...a); t = CULPRIT_MS + 1; return x; },
    failed: [{ file: FILE, line: 1 }, { file: 'test/b.test.mjs', line: 1 }] });
  assert.equal(w.calls.runs.length, 1);
  assert.equal(r.culpritReason, 'the culprit search took more than 2 hours');
  assert.deepEqual(r.culprit, [{ file: FILE, reason: r.culpritReason }, { file: 'test/b.test.mjs', reason: r.culpritReason }]);
});

test('culpritSearch: a subject with no number asks gh once; a failed gh gives null; no repo gives null with no call', async () => {
  let w = world(2, (i) => i >= 2);
  let r = await culpritSearch(w.args);
  assert.deepEqual(w.calls.gh, [['api', 'repos/example/acme-web/commits/' + w.shas[1] + '/pulls', '--jq', '.[0].number']]);
  assert.equal(r.culprit[0].pr, 7);
  w = world(2, (i) => i >= 2, { gh: () => ({ ok: false, output: 'HTTP 502' }) });
  r = await culpritSearch(w.args);
  assert.equal(r.culprit[0].pr, null);
  w = world(2, (i) => i >= 2);
  r = await culpritSearch({ ...w.args, repo: null });
  assert.equal(r.culprit[0].pr, null);
  assert.equal(w.calls.gh.length, 0);
});

test('culpritSearch: an error gives the log reason and never rejects', async () => {
  const w = world(2, () => true);
  const r = await culpritSearch({ ...w.args, ctx: { gitRaw: async () => { throw new Error('boom'); } } });
  assert.deepEqual(r, { culprit: [], culpritReason: 'the culprit search stopped with an error: see the dashboard log' });
  // an error in the second file keeps the culprit of the first file
  const w2 = world(2, () => true);
  let checkouts = 0;
  const throwing = async (s) => { if (++checkouts > 1) throw new Error('boom'); return w2.args.checkout(s); };
  const r2 = await culpritSearch({ ...w2.args, checkout: throwing, failed: [{ file: FILE, line: 1 }, { file: 'test/b.test.mjs', line: 2 }] });
  assert.equal(r2.culpritReason, 'the culprit search stopped with an error: see the dashboard log');
  assert.deepEqual(r2.culprit.map((c) => c.file), [FILE]);
  assert.equal(r2.culprit[0].sha, w2.shas[0]);
});

/** Gives a fake ticket context: `answers(args)` gives the gh answer; the calls are recorded. */
function ticketCtx(answers = () => null) {
  const calls = [];
  return {
    calls,
    ctx: {
      repoOf, ghProblem,
      gh: async (_p, args) => {
        calls.push(args);
        const a = answers(args);
        if (a) return a;
        if (args[0] === 'label') return { ok: true, out: '' };
        if (args[0] === 'issue') return { ok: true, out: 'https://github.com/example/acme-web/issues/52\n' };
        return { ok: true, out: '[]' };
      },
    },
  };
}
const TIP = 'e4f5a6b7c8d9';
const ENTRY = { tip: TIP, failed: [{ file: 'test/panel-narrow.test.mjs', line: 35 }], counts: { tests: 2, pass: 1, fail: 1, skipped: 0 },
  culprit: [], culpritReason: null, reason: null, ticket: { tip: TIP, state: 'todo' } };

test('suiteTicket: no GitHub repo → failed with no gh call', async () => {
  const { ctx, calls } = ticketCtx();
  const t = await suiteTicket(ctx, { name: 'acme-web', issuesUrl: null }, 'main', ENTRY, async () => true);
  assert.deepEqual(t, { tip: TIP, state: 'failed', error: 'no GitHub repo' });
  assert.equal(calls.length, 0);
});

test('suiteTicket: todo → creating saved before the create, then made with the ref; a failed label create still creates', async () => {
  const order = [];
  const { ctx, calls } = ticketCtx((args) => { order.push(args[0]); return args[0] === 'label' ? { ok: false, output: 'already exists' } : null; });
  const saved = [];
  const t = await suiteTicket(ctx, PROJ, 'main', ENTRY, async (x) => { order.push('save'); saved.push(x); return true; });
  assert.deepEqual(order, ['save', 'label', 'issue']);
  assert.equal(saved[0].state, 'creating');
  assert.equal(saved[0].tip, TIP);
  assert.deepEqual(t, { tip: TIP, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' });
  const create = calls.find((a) => a[0] === 'issue');
  assert.equal(create[create.indexOf('--label') + 1], 'from-pipeline');
  assert.equal(create[create.indexOf('--title') + 1], 'Suite red: acme-web main at e4f5a6b: test/panel-narrow.test.mjs');
  assert.ok(create[create.indexOf('--body') + 1].endsWith(markerOf('acme-web', 'main', TIP)));
  assert.equal(create[create.indexOf('--repo') + 1], REPO);
});

test('suiteTicket: a save that gives false calls no gh and keeps the ticket', async () => {
  const { ctx, calls } = ticketCtx();
  const t = await suiteTicket(ctx, PROJ, 'main', ENTRY, async () => false);
  assert.deepEqual(t, ENTRY.ticket);
  assert.equal(calls.length, 0);
});

test('suiteTicket failures: not logged in, a timeout, no URL, a scrubbed error', async () => {
  const run = async (answer) => suiteTicket(ticketCtx((a) => (a[0] === 'issue' ? answer : null)).ctx, PROJ, 'main', ENTRY, async () => true);
  assert.deepEqual(await run({ ok: false, output: 'To get started with GitHub CLI, please run:  gh auth login' }),
    { tip: TIP, state: 'failed', error: 'gh is not logged in' });
  assert.deepEqual(await run({ ok: false, output: 'spawn gh ENOENT' }), { tip: TIP, state: 'failed', error: 'gh is not installed' });
  let t = await run({ ok: false, output: 'timed out after 30000 ms' });
  assert.equal(t.state, 'creating');
  assert.equal(t.error, 'the create failed: timed out after 30000 ms');
  assert.ok(t.at);
  t = await run({ ok: true, out: 'something else\n' });
  assert.equal(t.state, 'creating');
  assert.equal(t.error, 'gh gave no issue URL');
  t = await run({ ok: false, output: 'cannot read /Users/ana/.config/gh/hosts.yml' });
  assert.equal(t.error, 'the create failed: cannot read ~/.config/gh/hosts.yml');
});

test('suiteTicket creating → findTicket: a member issue is made; a NONE author, a non-issue URL or no hit is not', async () => {
  const marker = markerOf('acme-web', 'main', TIP);
  const rows = (list) => (a) => (a[0] === 'api' ? { ok: true, out: JSON.stringify(list) } : null);
  const creating = { ...ENTRY, ticket: { tip: TIP, state: 'creating', at: 'x' } };
  let k = ticketCtx(rows([{ url: 'https://github.com/example/acme-web/issues/52', body: 'text\n' + marker, association: 'MEMBER' }]));
  let t = await suiteTicket(k.ctx, PROJ, 'main', creating, async () => true);
  assert.deepEqual(t, { tip: TIP, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' });
  assert.ok(!k.calls.some((a) => a[0] === 'issue'));
  const notKnown = 'the create result is not known: look for the marker ' + marker + ' on example/acme-web (only the newest 100 from-pipeline issues were read)';
  for (const list of [
    [{ url: 'https://github.com/example/acme-web/issues/52', body: marker, association: 'NONE' }],
    [{ url: 'https://github.com/example/acme-web/pull/52', body: marker, association: 'OWNER' }],
    [],
  ]) {
    k = ticketCtx(rows(list));
    t = await suiteTicket(k.ctx, PROJ, 'main', creating, async () => true);
    assert.deepEqual(t, { tip: TIP, state: 'failed', error: notKnown });
    assert.ok(!k.calls.some((a) => a[0] === 'issue' || a[0] === 'label'));
  }
  k = ticketCtx((a) => (a[0] === 'api' ? { ok: false, output: 'HTTP 502' } : null));
  t = await suiteTicket(k.ctx, PROJ, 'main', creating, async () => true);
  assert.equal(t.error, notKnown);
  // the error of the failed create stays in the failed ticket
  k = ticketCtx(rows([]));
  t = await suiteTicket(k.ctx, PROJ, 'main', { ...ENTRY, ticket: { tip: TIP, state: 'creating', at: 'x', error: 'the create failed: HTTP 422' } }, async () => true);
  assert.equal(t.error, notKnown + '; the create failed: HTTP 422');
});

test('findTicket: two branches of one project have two markers; sprint/lang-demo does not take the issue of main', async () => {
  const mMain = markerOf('acme-web', 'main', TIP), mSprint = markerOf('acme-web', 'sprint/lang-demo', TIP);
  assert.notEqual(mMain, mSprint);
  const { ctx } = ticketCtx((a) => (a[0] === 'api'
    ? { ok: true, out: JSON.stringify([{ url: 'https://github.com/example/acme-web/issues/52', body: mMain, association: 'OWNER' }]) } : null));
  assert.deepEqual(await findTicket(ctx, PROJ, REPO, mSprint), { ok: true, url: null });
  assert.deepEqual(await findTicket(ctx, PROJ, REPO, mMain), { ok: true, url: 'https://github.com/example/acme-web/issues/52' });
});
