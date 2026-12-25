// Unit tests of features/sprints/sprint-session.mjs, the Claude session that solves a merge conflict in a sprint worktree.
// A fake server context and a fake sprintMerge(): no git, no claude, no files.
//
//   node --test apps/dashboard/features/sprints/sprint-session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sprintSession, mergeSessionArgs } from './sprint-session.mjs';

const PROJ = { name: 'acme-web', group: 'acme', hasPipeline: true, root: '/repo/acme-web' };
const KEY = 'acme-web/chat-20261214-090000';

/** One long sprint `demo` whose last merge of acme-web stopped on a conflict. `git` holds the answers: an open merge, a merged base tip. */
const setup = (entry = { result: 'conflicts', baseTip: 'b1' }) => {
  const s = { state: { demo: { 'acme-web': entry } }, git: { open: false, merged: false }, events: [], notes: [], started: [], ended: [], merges: [], running: false, bad: null, live: false, saves: true };
  const chats = new Map();
  const ctx = {
    PORT: 4911, chats, parkedWorking: () => false, pipelineBase: () => 'main', tilde: (p) => p, LOST_LOCK: new Error('lost'),
    allProjects: () => [PROJ], groupChatProj: (g) => ({ name: 'group:' + g }), canNotify: () => true,
    addEvents: (p, list) => s.events.push(...list), notifyMac: (p, parts, query) => s.notes.push({ project: p.name, message: parts.message, query }),
    chatEnd: (p, slug) => { s.ended.push(slug); chats.delete(p.name + '/' + slug); },
    pipelineLive: async () => s.live,
    gitRaw: async (at, args) => ({ code: (args.includes('MERGE_HEAD') ? s.git.open : s.git.merged) ? 0 : 1, out: '' }),
    projectChatNow: () => ({ projectChatStart: async (p, b, own) => {
      s.started.push({ b, own });
      chats.set(KEY, { busy: true, waits: new Map(), bg: new Set(), turnsEnded: 0 });
      return { ok: true, slug: KEY.split('/')[1] };
    } }),
  };
  const merge = {
    lastOf: (g, name) => s.state[name] || {}, stateOf: () => s.state, running: () => s.running, worktree: () => '/wt/sprint-demo',
    prepare: async () => s.bad, mergeRepo: (...a) => s.merges.push(a),
    save: async (g, name, project, patch) => { if (s.saves) Object.assign(s.state[name][project], patch); return s.saves; },
  };
  const endTurn = () => { const c = chats.get(KEY); c.busy = false; c.turnsEnded++; };
  return { ...s, s, chats, endTurn, session: sprintSession(ctx, { merge }), start: function () { return this.session.start('acme', 'demo', PROJ); } };
};
const stateOf = (t) => t.s.state.demo['acme-web'].session?.state;

test('start: a project chat in the sprint worktree gets /merge-parent <base>', async () => {
  const t = setup();
  assert.deepEqual(await t.start(), { code: 200, body: { ok: true, project: 'acme-web', base: 'main', chat: 'chat-20261214-090000' } });
  assert.equal(t.started[0].b.text, '/merge-parent main');
  assert.equal(t.started[0].b.mode, 'auto', 'no permission card stops the merge');
  assert.equal(t.started[0].own.dir, '/wt/sprint-demo');
  assert.deepEqual(t.started[0].own.mergeSession, { sprint: 'demo', base: 'main' });
  assert.equal(stateOf(t), 'working');
  assert.equal(t.session.holds('acme', 'demo', 'acme-web'), true);
});

test('start: only one session per sprint worktree, also for two starts at the same time and while it waits for the owner', async () => {
  const t = setup();
  const [a, b] = await Promise.all([t.start(), t.start()]);
  assert.equal(a.body.ok, true);
  assert.match(b.body.output, /starts now/);
  assert.match((await t.start()).body.output, /a merge session is open in this sprint worktree: chat chat-20261214-090000/);
  t.s.git.open = true;
  t.endTurn();
  await t.session.tick('acme');
  assert.match((await t.start()).body.output, /waits for the owner/);
  assert.equal(t.started.length, 1);
});

test('start: refuses with no conflict, a running merge, a bad worktree, an open merge and another Claude there', async () => {
  const none = setup({ result: 'pushed' });
  assert.equal((await none.start()).code, 409);
  for (const [change, want] of [[(s) => { s.running = true; }, /runs now: try again/], [(s) => { s.bad = { reason: 'not ours' }; }, /^not ours$/],
    [(s) => { s.git.open = true; }, /a merge is open in/], [(s) => { s.live = true; }, /another Claude session works/]]) {
    const t = setup();
    change(t.s);
    const r = await t.start();
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, want);
    assert.equal(t.started.length, 0);
    assert.equal(t.session.holds('acme', 'demo', 'acme-web'), false, 'a refused start frees the worktree');
  }
});

test('start: a session that cannot be saved is ended', async () => {
  const t = setup();
  t.s.saves = false;
  assert.equal((await t.start()).body.ok, false);
  assert.deepEqual(t.ended, ['chat-20261214-090000']);
});

test('tick: an open merge is one asks event; the answer of the owner and the merge give one merged event and a merge run', async () => {
  const t = setup();
  await t.start();
  await t.session.tick('acme');
  assert.deepEqual(t.events, [], 'it works: no event');
  t.s.git.open = true;
  t.endTurn();
  await t.session.tick('acme');
  await t.session.tick('acme');
  assert.deepEqual(t.events, [{ type: 'sprint-merge-session', sprint: 'demo', repo: 'acme-web', base: 'main', state: 'asks', chat: 'chat-20261214-090000' }]);
  assert.deepEqual(t.notes, [{ project: 'acme-web', message: 'The merge session waits for your answer.', query: '?sel=acme-web%2Fchat-20261214-090000' }]);
  // the owner answers
  t.chats.get(KEY).busy = true;
  await t.session.tick('acme');
  assert.equal(stateOf(t), 'working');
  t.s.git.open = false; t.s.git.merged = true;
  t.endTurn();
  await t.session.tick('acme');
  await t.session.tick('acme');
  assert.deepEqual(t.events.map((e) => e.state), ['asks', 'merged']);
  assert.deepEqual(t.merges, [['acme', 'demo', PROJ, 'command']]);
  assert.equal(t.session.holds('acme', 'demo', 'acme-web'), false);
});

test('tick: a session whose claude is gone ends as stopped at the second tick, and a new one can start', async () => {
  const t = setup();
  await t.start();
  t.chats.clear();
  await t.session.tick('acme');
  assert.deepEqual(t.events, [], 'a chat can still reconnect after a restart');
  await t.session.tick('acme');
  assert.deepEqual(t.events.map((e) => e.state), ['stopped']);
  assert.equal(t.notes.length, 1);
  assert.equal((await t.start()).body.ok, true);
});

test('mergeSessionArgs: every git push of the session is denied, and the rules say to ask at a product decision', () => {
  const a = mergeSessionArgs({ sprint: 'demo', base: 'main' }, '/h/.claude/skills');
  for (const r of ['Bash(git push)', 'Bash(git push *)', 'Bash(git -C * push*)']) assert.ok(a.deny.includes(r), r);
  assert.ok(!a.allow.some((r) => r.includes('push')));
  assert.ok(a.allow.includes('Bash(node /h/.claude/skills/merge-parent/merge-parent.mjs:*)'));
  assert.equal(a.args[0], '--append-system-prompt');
  assert.match(a.args[1], /product decision/);
  assert.match(a.args[1], /never force-push/);
});
