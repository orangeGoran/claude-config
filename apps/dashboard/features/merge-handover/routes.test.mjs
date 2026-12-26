// Tests of routes.mjs, the server part of "Finish and merge", with a stub ctx (gh and the merge action answer from fake PRs)
// and no server.
//
//   node --test apps/dashboard/features/merge-handover/routes.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mergeHandoverRoutes, MERGE_HANDOVER_NEEDS } from './routes.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40), D = 'd'.repeat(40), G = 'acme', REPO = 'example/acme-web';
const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });
const CHECK = { __typename: 'CheckRun', name: 'test', workflowName: 'CI', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-24T08:00:00Z' };
const view = (n, over = {}) => ({ number: n, url: 'https://github.com/' + REPO + '/pull/' + n, title: 'Part ' + n, body: 'Text.', state: 'OPEN', isDraft: false, isCrossRepository: false,
  baseRefName: 'develop', headRefName: 'auto/w' + n, headRefOid: A, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '', statusCheckRollup: [CHECK], ...over });

/** Makes a stub ctx with the open PRs `ns`, all with the queue status `ready`, and the module on it. */
const setup = (ns = [7]) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'handover-'));
  dirs.push(dir);
  const proj = { name: 'acme-web', group: G, root: '/x/acme-web', hasPipeline: true, issuesUrl: 'https://github.com/' + REPO + '/issues/' };
  const t = { dir, merges: [], asks: [], edits: [], ready: [], notes: [], cards: [], events: [], pause: null, busy: false, chat: { ok: true }, commits: [], ahead: '0', files: [], locks: 0,
    prs: Object.fromEntries(ns.map((n) => [n, view(n)])), rows: ns.map((n) => ({ project: proj.name, slug: 'w' + n, number: n, status: 'ready', why: 'why', head: A, red: [], after: null })) };
  const list = { at: 1, byBranch: Object.fromEntries(ns.map((n) => ['auto/w' + n, { number: n, state: 'OPEN', base: 'develop' }])) };
  const known = {
    allProjects: () => [proj], groupChatProj: (g) => (g === G ? 'chat-' + g : null), prLists: { [proj.root]: list }, refreshPrList: async () => {},
    ledgerNow: () => ({ LEDGER_DIR: dir, mergeQueuesOf: () => [{ project: proj.name, base: 'develop', prs: t.rows }] }),
    launchNow: () => ({ pause: { reason: () => t.pause } }), holdsLock: () => true, fence: () => {}, ghProblem: (x) => x, canNotify: () => true, mutedNow: () => false,
    gh: async (p, a, input) => {
      const url = a.find((x) => x.startsWith('repos/')) || '';
      if (a[1] === 'view') return { ok: true, out: JSON.stringify(t.prs[a[2]]) };
      if (a[1] === 'edit') { t.edits.push(input); t.prs[a[2]].body = input; return { ok: true, out: '' }; }
      if (a[1] === 'ready') { t.ready.push(+a[2]); t.prs[a[2]].isDraft = false; return { ok: true, out: '' }; }
      if (/\/commits\?/.test(url)) return { ok: true, out: t.commits.map((c) => JSON.stringify(c)).join('\n') };
      if (/\/compare\//.test(url)) return { ok: true, out: t.ahead + '\n' };
      if (/\/commits\//.test(url)) return { ok: true, out: JSON.stringify(t.files) };
      return { ok: false, output: 'no answer for ' + a.join(' ') };
    },
    dashPushNow: () => ({ planPrChat: async (b, textOf) => { t.asks.push(b.slug + ': ' + textOf('develop')); return { code: 200, body: t.chat }; } }),
    prNow: () => ({ mergeSettings: async () => ({ methods: ['merge', 'squash'], default: 'squash' }), runPrAction: async (p, b) => { t.merges.push(b); t.onMerge?.(); return t.refuse ? { ok: false, output: t.refuse } : { ok: true }; } }),
    prUpdateNow: () => ({ holdPrLock: () => { t.locks++; return () => { t.locks--; }; }, prUpdateBusy: async () => t.busy }),
    notifyMac: (p, parts) => t.notes.push(parts), telegramNow: () => ({ onWorker: (x) => t.cards.push(x) }), addEvents: (p, l) => t.events.push(...l), json: () => {},
  };
  assert.deepEqual(MERGE_HANDOVER_NEEDS.filter((k) => !(k in known)), []);
  const m = mergeHandoverRoutes(known);
  const post = (route, b, headers = { origin: 'http://127.0.0.1' }) => {
    let out;
    known.json = (res, code, body) => { out = { code, body }; };
    // the handler reads ctx.json at call time
    return m.routes.find((r) => r.path === route).handler({ req: { headers }, res: null, b }).then(() => out);
  };
  const file = path.join(dir, G, 'merge-handover.json');
  return Object.assign(t, { m, file, list, saved: () => JSON.parse(readFileSync(file, 'utf8')), tick: () => m.tick(G, [{ name: proj.name, plans: [] }]), of: (n = 7) => m.viewOf(G)['acme-web#' + n],
    give: (pick = ns, over = {}, headers) => post('/api/merge/hand-over', { group: G, method: 'merge', prs: pick.map((n) => ({ project: proj.name, slug: 'w' + n, number: n, head: A })), ...over }, headers),
    take: (n) => post('/api/merge/take-back', { group: G, project: proj.name, number: n }) });
};
/** Moves the saved times of the file into the past, so the settle time is over. */
const later = (t) => { const d = t.saved(); d.settle = {}; for (const e of Object.values(d.prs)) if (e.askedAt) e.askedAt = 1; writeFileSync(t.file, JSON.stringify(d)); };

test('nothing merges before the owner hands it over, and only the picked PR merges', async () => {
  const t = setup([7, 8]);
  await t.tick();
  assert.equal(t.m.active(G), false);
  assert.deepEqual(await t.give([8]), { code: 200, body: { ok: true, count: 1 } });
  await t.tick();
  assert.deepEqual(t.merges, [{ action: 'merge', number: 8, method: 'merge', head: A, deleteBranch: true }]);
  assert.equal(t.locks, 0);
  assert.deepEqual(t.cards, ['acme · Finish and merge: 1 merged, 0 need you\nMerged: acme-web #8']);
  assert.equal(t.m.active(G), false, 'the summary removes the merged PR');
  await t.tick();
  assert.equal(t.cards.length, 1);
});

test('the route refuses a call with no Origin, a bad group, no PR, a PR that is not open and an unknown commit', async () => {
  const t = setup();
  assert.equal((await t.give([7], {}, {})).code, 403);
  assert.equal((await t.give([7], { group: 'other' })).code, 400);
  assert.equal((await t.give([])).code, 400);
  assert.equal((await t.give([7], { prs: [{ project: 'acme-web', slug: 'w9', number: 9, head: A }] })).code, 409);
  assert.equal((await t.give([7], { prs: [{ project: 'acme-web', slug: 'w7', number: 7, head: null }] })).code, 409);
  assert.equal(t.m.active(G), false);
});

test('two PRs of one queue: the second waits for the PR update after the first merge', async () => {
  const t = setup([7, 8]);
  await t.give();
  await t.tick();
  assert.deepEqual(t.merges.map((x) => x.number), [7]);
  assert.match(t.of(8).why, /PR update after the last merge/);
  assert.equal(t.cards.length, 0, 'no summary while one can go on');
  later(t);
  await t.tick();
  assert.deepEqual(t.merges.map((x) => x.number), [7, 8]);
});

test('a conflict goes to the chat of the plan, and the merge of the target branch then merges', async () => {
  const t = setup();
  await t.give();
  t.rows[0].status = 'conflict';
  await t.tick();
  await t.tick();
  assert.deepEqual(t.asks, ['w7: /merge-parent develop'], 'one request');
  Object.assign(t.rows[0], { status: 'ready', head: B });
  t.prs[7].headRefOid = B;
  t.commits = [{ sha: A, parents: ['0'] }, { sha: B, parents: [A, D] }];
  await t.tick();
  assert.equal(t.merges[0].head, B);
});

test('a busy chat is asked again; an error gives the PR back', async () => {
  const t = setup();
  await t.give();
  t.rows[0].status = 'conflict';
  t.chat = { ok: false, output: 'busy' };
  await t.tick();
  assert.deepEqual(t.of(), { state: 'on', why: 'busy', owner: false });
  t.chat = { error: 'the plan has no worktree' };
  await t.tick();
  assert.equal(t.of().state, 'returned');
  assert.deepEqual(t.cards, ['acme · Finish and merge: 0 merged, 1 need you\nNeeds you: acme-web #7: the plan has no worktree']);
});

test('code that came after the check never merges: a code commit, another branch, a rebase', async () => {
  const cases = {
    'commit bbbbbbb changed code after your check: look at it again': (t) => { t.commits = [{ sha: B, parents: [A] }]; t.files = [{ filename: 'src/a.ts', patch: '+x' }]; },
    'a branch other than develop was merged in after your check: look at it again': (t) => { t.commits = [{ sha: B, parents: [A, D] }]; t.ahead = '3'; },
    'its commits changed after your check: look at it again': (t) => { t.commits = [{ sha: B, parents: ['0'] }]; },
  };
  for (const [why, change] of Object.entries(cases)) {
    const t = setup();
    await t.give();
    t.prs[7].headRefOid = B;
    change(t);
    await t.tick();
    assert.deepEqual([t.merges.length, t.of().state, t.of().why], [0, 'returned', why]);
  }
  const ok = setup();
  await ok.give();
  ok.prs[7].headRefOid = B;
  ok.commits = [{ sha: B, parents: [A] }];
  ok.files = [{ filename: 'changelog.d/x.yaml', patch: '+a' }];
  await ok.tick();
  assert.equal(ok.merges.length, 1, 'a changelog repair is fine');
});

test('an open box, a red check, a running check, a changed target and a busy plan never merge', async () => {
  const cases = [[{ body: '- [ ] 1. Keep it?' }, 'on', true], [{ statusCheckRollup: [{ ...CHECK, conclusion: 'FAILURE' }] }, 'on', true],
    [{ statusCheckRollup: [{ ...CHECK, status: 'IN_PROGRESS', conclusion: '' }] }, 'on', false], [{ mergeable: 'UNKNOWN' }, 'on', false],
    [{ mergeStateStatus: 'BLOCKED' }, 'on', false], [{ reviewDecision: 'CHANGES_REQUESTED' }, 'on', true], [{ baseRefName: 'main' }, 'returned', false], [{ isCrossRepository: true }, 'returned', false]];
  for (const [over, state, owner] of cases) {
    const t = setup();
    await t.give();
    Object.assign(t.prs[7], over);
    await t.tick();
    assert.deepEqual([t.merges.length, t.of().state, t.of().owner], [0, state, owner], JSON.stringify(over));
  }
  const t = setup();
  await t.give();
  t.busy = true;
  await t.tick();
  assert.equal(t.merges.length, 0);
});

test('the hand-over answers the decision sheet with the recommended options, then the PR merges', async () => {
  const sheet = (q, policy = 'x') => '<!-- decision-sheet:start v1 -->\n## Needs you\n- [' + q + '] 1. Keep it?\n## Decided by policy\n- [' + policy + '] 2. Rule.\n<!-- decision-sheet:end -->';
  const t = setup();
  await t.give();
  t.prs[7].body = sheet(' ');
  Object.assign(t.rows[0], { status: 'answer', sheet: true });
  await t.tick();
  await t.tick();
  assert.deepEqual([t.edits, t.merges.length, t.of().owner, t.cards.length], [[sheet('x')], 0, false, 0], 'one edit, and no message to the owner');
  Object.assign(t.rows[0], { status: 'ready', sheet: false });
  await t.tick();
  assert.equal(t.merges.length, 1);

  const no = setup();
  await no.give();
  no.prs[7].body = sheet('x', ' ');
  Object.assign(no.rows[0], { status: 'answer', sheet: true });
  await no.tick();
  assert.deepEqual([no.edits.length, no.merges.length, no.of().owner], [0, 0, true], 'a policy line that the owner unticked waits');

  const red = setup();
  await red.give();
  red.prs[7].body = sheet('x');
  Object.assign(red.rows[0], { status: 'answer', sheet: true });
  await red.tick();
  assert.deepEqual([red.merges.length, red.of().owner], [0, true], 'the sheet step never merges');

  const code = setup();
  await code.give();
  Object.assign(code.prs[7], { body: sheet(' '), headRefOid: B });
  Object.assign(code.rows[0], { status: 'answer', sheet: true });
  code.commits = [{ sha: B, parents: [A] }];
  code.files = [{ filename: 'src/a.ts', patch: '+x' }];
  await code.tick();
  assert.deepEqual([code.edits.length, code.of().state], [0, 'returned'], 'new code is not answered');
});

test('a draft is marked ready one time, and merges at the next check', async () => {
  const t = setup();
  await t.give();
  t.prs[7].isDraft = true;
  await t.tick();
  assert.deepEqual([t.ready, t.merges.length], [[7], 0]);
  await t.tick();
  assert.equal(t.merges.length, 1);
});

test('take back, Pause all and a refused merge', async () => {
  const t = setup();
  await t.give();
  t.pause = 'paused';
  await t.tick();
  assert.equal(t.merges.length, 0);
  t.pause = null;
  await t.take(7);
  await t.tick();
  assert.deepEqual([t.merges.length, t.of()], [0, undefined]);
  await t.give();
  t.refuse = 'HTTP 405: not allowed';
  await t.tick();
  assert.deepEqual([t.of().state, t.of().why], ['returned', 'the merge failed: HTTP 405: not allowed']);
  await t.tick();
  assert.equal(t.merges.length, 1, 'no second try');
});

test('a file that cannot be read stops the step and is never replaced', async () => {
  const t = setup();
  mkdirSync(path.dirname(t.file), { recursive: true });
  writeFileSync(t.file, '{broken');
  assert.equal((await t.give()).code, 500);
  assert.equal(readFileSync(t.file, 'utf8'), '{broken');
  await t.tick();
  assert.equal(t.merges.length, 0);
});
