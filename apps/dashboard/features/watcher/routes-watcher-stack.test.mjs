import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { STACK_CLOSED_TEXT } from '../../core/pr-update.mjs';
import { watcherStackRoutes, WATCHER_STACK_NEEDS } from './watcher-stack.mjs';

const src = readFileSync(new URL('./watcher-stack.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'watcher-stack-unit-')); dirs.push(dir); return dir; };
const never = (name) => () => { throw new Error('unexpected ' + name); };
const fill = (ctx) => { for (const key of WATCHER_STACK_NEEDS) if (!(key in ctx)) ctx[key] = never(key); return ctx; };
const HELPERS = { prUpdateBusy: async () => false, prUpdateHeld: () => false, holdPrLock: () => () => {} };

test('context contract names every ctx read and exposes no routes', () => {
  const read = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const match of src.matchAll(/const \{([^}]+)\} = ctx;/g))
    for (const key of match[1].split(',')) read.add(key.trim());
  assert.deepEqual([...read].sort(), [...WATCHER_STACK_NEEDS].sort());
  const ctx = fill({});
  assert.deepEqual(contextProblems(ctx, WATCHER_STACK_NEEDS, 'watcher'), []);
  const missing = { ...ctx }; delete missing[WATCHER_STACK_NEEDS[0]];
  assert.deepEqual(contextProblems(missing, WATCHER_STACK_NEEDS, 'watcher'), ['watcher needs ' + WATCHER_STACK_NEEDS[0]]);
  const api = watcherStackRoutes(ctx, HELPERS);
  assert.deepEqual(api.routes, []);
  assert.equal(typeof api.followStacks, 'function');
});

const REPO = 'example/demo';
const row = (number, head, base, extra = {}) => ({ number, headRefName: head, baseRefName: base, state: 'OPEN',
  headRefOid: String(number).repeat(40).slice(0, 40), headRepo: REPO, baseRepo: REPO, ...extra });
const REPORT = (base) => ['# Run', '', '- **Base**: `' + base + '`', '- **Final base**: `main`', '- **Stacked on**: #40', '', 'text', ''].join('\n');

/** A fake world: `open` per base, `prs` per number (the jq answers), and the logs of every call. */
const setup = ({ open = {}, prs = {}, failPatch = false, busy = () => false, autoUpdatePrs = true, lockFree = () => true } = {}) => {
  const dir = temp(), calls = [], events = [], notes = [], saves = [];
  // the fake PR update lock logs 'lock <slug>' and 'unlock <slug>' in calls, so a test sees the PATCH between them
  const holdPrLock = (proj, slug) => {
    if (!lockFree(slug)) return null;
    calls.push('lock ' + slug);
    return () => calls.push('unlock ' + slug);
  };
  const ctx = fill({
    gh: async (proj, args) => {
      calls.push(args.join(' '));
      if (args[1] === '-X' && args[2] === 'PATCH') {
        if (failPatch) return { ok: false, output: 'patch refused' };
        const n = +args[3].split('/').pop(), base = args[5].slice(5);
        prs[n] = { ...prs[n], baseRefName: base };
        for (const rows of Object.values(open)) for (const r of rows) if (r.number === n) r.baseRefName = base;
        return { ok: true, out: '{}' };
      }
      if (args[1] === '-X' && args[2] === 'POST') return { ok: true, out: '{}' };
      const n = +args[1].split('/').pop();
      return prs[n] ? { ok: true, out: JSON.stringify(prs[n]) } : { ok: false, output: 'not found' };
    },
    ghProblem: (o) => String(o), safeName: (s) => /^[a-z0-9-]+$/.test(s), fence: () => {},
    listOpenPrs: async (proj, base) => ({ ok: true, prs: Object.values(open).flat().filter((r) => r.baseRefName === base) }),
    saveWatch: (proj, next) => saves.push(JSON.parse(JSON.stringify(next))),
    addEvents: (proj, evs) => events.push(...evs),
    notifyParts: (proj, slug, plan, what, detail) => ({ slug, what, detail }),
    notifyMac: (proj, parts) => notes.push(parts), selQuery: (proj, slug) => '?sel=' + slug,
  });
  const api = watcherStackRoutes(ctx, { prUpdateBusy: async (proj, slug) => busy(slug), prUpdateHeld: () => false, holdPrLock });
  return { dir, calls, events, notes, saves, api, proj: { name: 'demo', root: dir, autoRunsDir: dir, autoUpdatePrs } };
};
const entry = (kind, over = {}) => ({ kind, number: 40, base: 'main', at: new Date().toISOString(), done: {}, ...over });
const parent = (over = {}) => ({ merged_at: '2026-12-16T16:00:00Z', state: 'closed', baseRefName: 'main', headRefName: 'auto/st-a',
  headRepo: REPO, baseRepo: REPO, ...over });
const fresh = (n, head, base, over = {}) => ({ state: 'open', baseRefName: base, headRefName: head, headRepo: REPO, baseRepo: REPO, ...over });

test('followStacks: a merged parent moves its stacked PR, rewrites the report and queues the PR update', async () => {
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.ok(w.calls.includes('api -X PATCH repos/{owner}/{repo}/pulls/41 -f base=main'));
  const readAt = w.calls.findIndex((c) => c.startsWith('api repos/{owner}/{repo}/pulls/41 --jq'));
  assert.ok(readAt >= 0 && readAt < w.calls.indexOf('api -X PATCH repos/{owner}/{repo}/pulls/41 -f base=main'), 'the fresh read comes before the PATCH');
  assert.deepEqual(w.events, [{ type: 'stack-moved', number: 41, branch: 'auto/st-b', from: 'auto/st-a', to: 'main', parent: 40,
    result: 'moved', report: 'rewritten', update: 'queued' }]);
  const text = readFileSync(path.join(w.dir, 'st-b.md'), 'utf8');
  assert.match(text, /- \*\*Base\*\*: `main`/);
  assert.match(text, /- \*\*Final base\*\*: `main`/);
  assert.match(text, /^- \*\*Stacked on\*\*: #40$/m, 'the Stacked on line stays for the Merge guard');
  assert.deepEqual(readdirSync(w.dir), ['st-b.md'], 'no temp file is left');
  assert.equal(next.prUpdates['auto/st-b'].base, 'main');
  assert.equal(next.prUpdates['auto/st-b'].after, 40);
  assert.deepEqual(next.stacks, {});
  // the done keys are saved before the event: a save holds '#41' moved before the report key
  assert.ok(w.saves.some((s) => s.stacks['auto/st-a']?.done['#41'] === 'moved' && !s.stacks['auto/st-a'].done['report:st-b']));
});

test('followStacks: autoUpdatePrs off moves the PR with no queued update', async () => {
  const w = setup({ autoUpdatePrs: false, open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(w.events[0].update, 'off');
  assert.deepEqual(next.prUpdates, {});
});

test('followStacks: a final base that is not the parent base fails with one event and one notification', async () => {
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  const before = REPORT('auto/st-a').replace('- **Final base**: `main`', '- **Final base**: `sprint/demo`');
  writeFileSync(path.join(w.dir, 'st-b.md'), before);
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(w.calls.filter((c) => c.includes('PATCH')).length, 0);
  assert.deepEqual(w.events.map((e) => [e.result, e.reason]), [['failed', 'final base sprint/demo is not main']]);
  assert.equal(w.notes.length, 1);
  assert.equal(readFileSync(path.join(w.dir, 'st-b.md'), 'utf8'), before);
  assert.deepEqual(next.stacks, {});
});

test('followStacks: a busy plan waits, a failed PATCH keeps the entry, both with no event', async () => {
  let isBusy = true;
  const w = setup({ busy: () => isBusy, open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(next.stacks['auto/st-a'].lastReason, 'busy');
  assert.deepEqual(w.events, []);
  isBusy = false;
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(w.events.length, 1);
  assert.deepEqual(next.stacks, {});
  const f = setup({ failPatch: true, open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(f.dir, 'st-b.md'), REPORT('auto/st-a'));
  const n2 = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await f.api.followStacks(f.proj, n2, new Map());
  assert.match(n2.stacks['auto/st-a'].lastReason, /cannot move PR #41: patch refused/);
  assert.deepEqual(f.events, []);
});

test('followStacks: a missing run report fails with one event and one notification, and no PATCH', async () => {
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(w.calls.filter((c) => c.includes('PATCH')).length, 0);
  assert.deepEqual(w.events.map((e) => [e.result, e.reason]), [['failed', 'no run report']]);
  assert.equal(w.notes.length, 1);
  assert.deepEqual(next.prUpdates, {});
  assert.deepEqual(next.stacks, {});
});

test('followStacks: a failed read of the parent or of the stacked PR keeps the entry with no event', async () => {
  for (const [prs, reason] of [[{ 41: fresh(41, 'auto/st-b', 'auto/st-a') }, /cannot read PR #40/], [{ 40: parent() }, /cannot read PR #41/]]) {
    const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs });
    writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
    const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
    await w.api.followStacks(w.proj, next, new Map());
    assert.match(next.stacks['auto/st-a'].lastReason, reason);
    assert.equal(w.calls.filter((c) => c.includes('PATCH')).length, 0);
    assert.deepEqual(w.events, []);
    assert.deepEqual(next.prUpdates, {});
    assert.equal(readFileSync(path.join(w.dir, 'st-b.md'), 'utf8'), REPORT('auto/st-a'));
  }
});

test('followStacks: the move holds the PR update lock from the fresh read to the report write, a held lock waits', async () => {
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  await w.api.followStacks(w.proj, { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} }, new Map());
  const at = (c) => w.calls.indexOf(c);
  assert.ok(at('lock st-b') >= 0 && at('lock st-b') < w.calls.findIndex((c) => c.startsWith('api repos/{owner}/{repo}/pulls/41 --jq')));
  assert.ok(at('api -X PATCH repos/{owner}/{repo}/pulls/41 -f base=main') < at('unlock st-b'));
  const h = setup({ lockFree: () => false, open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(h.dir, 'st-b.md'), REPORT('auto/st-a'));
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await h.api.followStacks(h.proj, next, new Map());
  assert.equal(next.stacks['auto/st-a'].lastReason, 'busy');
  assert.equal(h.calls.filter((c) => c.includes('PATCH')).length, 0);
  assert.deepEqual(h.events, []);
});

test('followStacks: a busy run with no PR yet keeps its report key open, and the later PR moves', async () => {
  let isBusy = true;
  const open = { a: [] };
  const w = setup({ busy: () => isBusy, open, prs: { 40: parent(), 41: fresh(41, 'auto/st-b', 'auto/st-a') } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  const next = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(next.stacks['auto/st-a'].done['report:st-b'], undefined, 'the report key stays open while the run works');
  assert.equal(next.stacks['auto/st-a'].lastReason, 'busy');
  // the run ends and opens its PR on the parent branch
  isBusy = false;
  open.a.push(row(41, 'auto/st-b', 'auto/st-a'));
  await w.api.followStacks(w.proj, next, new Map());
  assert.deepEqual(w.events.map((e) => [e.number, e.result, e.report]), [[41, 'moved', 'rewritten']]);
  assert.match(readFileSync(path.join(w.dir, 'st-b.md'), 'utf8'), /- \*\*Base\*\*: `main`/);
  assert.deepEqual(next.stacks, {});
});

test('followStacks: a PR on the parent base already gets its report rewritten (already-moved) once', async () => {
  const w = setup({ open: { m: [row(41, 'auto/st-b', 'main')] }, prs: { 40: parent() } });
  writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
  const queued = { number: 41, base: 'main', after: 40, at: '2026-12-16T16:00:00.000Z', head: 'x' };
  const next = { stacks: { 'auto/st-a': entry('merged', { done: { '#41': 'moved' } }) }, prUpdates: { 'auto/st-b': queued } };
  await w.api.followStacks(w.proj, next, new Map());
  assert.equal(w.calls.filter((c) => c.includes('PATCH')).length, 0);
  assert.deepEqual(w.events.map((e) => [e.number, e.result, e.report]), [[41, 'already-moved', 'rewritten']]);
  assert.match(readFileSync(path.join(w.dir, 'st-b.md'), 'utf8'), /- \*\*Base\*\*: `main`/);
  assert.deepEqual(next.prUpdates, { 'auto/st-b': queued }, 'the queued update stays as it is');
  assert.deepEqual(next.stacks, {});
});

test('followStacks: a fork parent, a reopened parent and an owner change act on nothing', async () => {
  for (const [p41, p40] of [[fresh(41, 'auto/st-b', 'auto/st-a'), parent({ headRepo: 'other/fork' })],
    [fresh(41, 'auto/st-b', 'auto/st-a'), parent({ merged_at: null, state: 'open' })],
    [fresh(41, 'auto/st-b', 'auto/st-a', { state: 'closed' }), parent()]]) {
    const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] }, prs: { 40: p40, 41: p41 } });
    writeFileSync(path.join(w.dir, 'st-b.md'), REPORT('auto/st-a'));
    // the parent merged 3 minutes ago: past the lag wait of the open-PR list, so the entry ends
    const next = { stacks: { 'auto/st-a': entry('merged', { at: new Date(Date.now() - 3 * 60 * 1000).toISOString() }) }, prUpdates: {} };
    await w.api.followStacks(w.proj, next, new Map());
    assert.equal(w.calls.filter((c) => c.includes('-X')).length, 0);
    assert.deepEqual(w.events, []);
    assert.deepEqual(next.stacks, {});
    assert.equal(readFileSync(path.join(w.dir, 'st-b.md'), 'utf8'), REPORT('auto/st-a'));
  }
});

test('followStacks: a closed parent posts one comment per stacked PR, a bad slug fails a move', async () => {
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a'), row(42, 'auto/st-c', 'auto/st-a')] },
    prs: { 40: parent({ merged_at: null }) } });
  const next = { stacks: { 'auto/st-a': entry('closed') }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.deepEqual(w.calls.filter((c) => c.includes('comments')), [41, 42].map((n) =>
    'api -X POST repos/{owner}/{repo}/issues/' + n + '/comments -f body=' + STACK_CLOSED_TEXT));
  assert.deepEqual(w.events.map((e) => [e.type, e.number, e.parent, e.from, e.comment]),
    [['stack-parent-closed', 41, 40, 'auto/st-a', 'posted'], ['stack-parent-closed', 42, 40, 'auto/st-a', 'posted']]);
  assert.deepEqual(w.notes.map((n) => n.what), ['parent PR closed', 'parent PR closed']);
  assert.deepEqual(next.stacks, {});
  const b = setup({ open: { a: [row(43, 'auto/team/x', 'auto/st-a')] }, prs: { 40: parent() } });
  const n2 = { stacks: { 'auto/st-a': entry('merged') }, prUpdates: {} };
  await b.api.followStacks(b.proj, n2, new Map());
  assert.deepEqual(b.events.map((e) => [e.result, e.reason]), [['failed', 'not a plan branch']]);
  assert.equal(b.calls.filter((c) => c.includes('-X')).length, 0);
});

test('followStacks: an expired entry ends with one event per open stacked PR, or none when the list fails', async () => {
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  const w = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] } });
  const next = { stacks: { 'auto/st-a': entry('merged', { at: old }), 'auto/st-z': { ...entry('closed', { at: old }), number: 50 } }, prUpdates: {} };
  await w.api.followStacks(w.proj, next, new Map());
  assert.deepEqual(w.events.map((e) => [e.type, e.number, e.result || e.comment]),
    [['stack-moved', 41, 'failed']]);
  assert.equal(w.notes.length, 1);
  assert.deepEqual(next.stacks, {});
  const c = setup({ open: { a: [row(41, 'auto/st-b', 'auto/st-a')] } });
  const n2 = { stacks: { 'auto/st-a': entry('closed', { at: old }) }, prUpdates: {} };
  await c.api.followStacks(c.proj, n2, new Map());
  assert.deepEqual(c.events.map((e) => [e.type, e.comment]), [['stack-parent-closed', 'failed: not posted for 24 hours']]);
  assert.equal(c.calls.filter((x) => x.includes('comments')).length, 0);
  const f = setup();
  f.api = watcherStackRoutes(fill({ listOpenPrs: async () => ({ ok: false, output: 'down' }), saveWatch: () => {}, addEvents: never('addEvents') }), HELPERS);
  const n3 = { stacks: { 'auto/st-a': entry('merged', { at: old }) }, prUpdates: {} };
  await f.api.followStacks(f.proj, n3, new Map());
  assert.deepEqual(n3.stacks, {});
});
