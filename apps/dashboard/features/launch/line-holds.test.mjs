// Unit tests of apps/dashboard/features/launch/line-holds.mjs, the holds of a plan in the launch line that come after
// ▶ Launch, with a fake server context and made-up plans in a temporary folder.
//
//   node --test apps/dashboard/features/launch/line-holds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineHolds } from './line-holds.mjs';

const PAUSED = "the plan's sprint demo is paused";
const PAUSE = "the plan's sprint is paused";
const BASE_WHY = 'the plan is in the long sprint demo: its Base line must be sprint/demo';
const TEXT = '# Plan: orders\n\n- **Sprint**: demo\n';
const Q1 = 'Which columns?';
const Q2 = 'Which currency?';
const PULL = 'the plan on origin/main has a question for the PO: push or pull it';
const ask = (...qs) => TEXT + qs.map((q) => 'Q: ' + q + '\n').join('');

/**
 * Runs `fn(w)` with one plan `orders` of the project `demo` (group `shop`). `w.sprint` and `w.paused` are what the
 * conductor says, `w.merge` the merge wait, `w.origin` the text on origin (null: not there, false: unreadable),
 * `w.fetch` and `w.remote` tell if the fetch works and if there is a remote. `w.git`, `w.maps`, `w.logs` hold the calls.
 */
const world = async (fn) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'line-holds-'));
  const w = { sprint: null, paused: false, merge: null, origin: null, fetch: true, remote: true, git: [], maps: [], logs: [], sprintCalls: 0 };
  w.proj = { name: 'demo', group: 'shop', root: dir, plansDir: path.join(dir, '.plans') };
  w.write = (text, slug = 'orders') => writeFileSync(path.join(w.proj.plansDir, slug + '.md'), text);
  w.item = (holds, id = 'i1') => ({ id, project: 'demo', slug: 'orders', ...(holds ? { holds } : {}) });
  const bad = { ok: false, code: 128, out: '' };
  w.ctx = {
    GATE_FRESH_MS: 1000,
    poQuestions: (text) => [...text.matchAll(/^Q: (.*)$/gm)].map((m) => m[1]),
    pipelineBase: () => 'main',
    gitRaw: async (root, args) => {
      w.git.push(args[0]);
      if (args[0] === 'remote') return { ok: true, code: 0, out: w.remote ? 'origin\n' : '' };
      if (args[0] === 'fetch') return w.fetch ? { ok: true, code: 0, out: '' } : bad;
      if (args[0] === 'show') return typeof w.origin === 'string' ? { ok: true, code: 0, out: w.origin } : bad;
      if (args[0] === 'ls-tree') return w.remote ? { ok: true, code: 0, out: w.origin === false ? '.plans/orders.md\n' : '' } : bad;
      throw new Error('unexpected git ' + args[0]);
    },
    conductorNow: () => ({
      sprintHold: () => { w.sprintCalls++; if (w.sprint instanceof Error) throw w.sprint; return w.sprint; },
      sprintPaused: () => w.paused,
    }),
    sprintsNow: () => ({ mergeCheck: async (proj, slug, text, cache) => { w.maps.push(cache); if (w.merge instanceof Error) throw w.merge; return w.merge; } }),
  };
  w.holds = lineHolds(w.ctx);
  /** One full check of `item`: check(), then reasonNow(). */
  w.why = async (item) => w.holds.reasonNow(w.proj, item, await w.holds.check(w.proj, item, new Map()));
  const log = console.log;
  console.log = (...a) => { w.logs.push(a.join(' ')); };
  try {
    mkdirSync(w.proj.plansDir, { recursive: true });
    w.write(TEXT);
    await fn(w);
  } finally { console.log = log; rmSync(dir, { recursive: true, force: true }); }
};

test('atLaunch: the sprint reasons and the PO questions; a project with no group never asks the sprints', () => world((w) => {
  w.write(ask(Q1));
  w.sprint = PAUSED; w.paused = true;
  assert.deepEqual(w.holds.atLaunch(w.proj, 'orders'), { sprint: [PAUSED, PAUSE], po: [Q1] });
  assert.deepEqual(w.holds.atLaunch(w.proj, 'gone'), { sprint: [], po: [] }, 'no plan file');
  w.sprintCalls = 0;
  assert.deepEqual(w.holds.atLaunch({ ...w.proj, group: null }, 'orders'), { sprint: [], po: [Q1] });
  assert.equal(w.sprintCalls, 0);
}));

test('reasonNow: a sprint reason of the launch does not hold; another one, or an item with no holds, does', () => world(async (w) => {
  assert.equal(await w.why(w.item({ sprint: [], po: [] })), null);
  w.sprint = PAUSED;
  assert.equal(await w.why(w.item({ sprint: [PAUSED], po: [] })), null);
  assert.equal(await w.why(w.item({ sprint: [BASE_WHY], po: [] })), PAUSED);
  assert.equal(await w.why(w.item()), PAUSED);
}));

test('reasonNow: a pause holds a plan that had a Sprint and Base problem at the launch', () => world(async (w) => {
  w.sprint = BASE_WHY;
  const item = w.item(w.holds.atLaunch(w.proj, 'orders'));
  assert.equal(await w.why(item), null);
  w.paused = true;
  assert.equal(await w.why(item), PAUSE);
}));

test('reasonNow: only a question that was not there at the launch holds, in the local file and in the origin copy', () => world(async (w) => {
  w.write(ask(Q1)); w.origin = ask(Q1);
  assert.equal(await w.why(w.item({ sprint: [], po: [Q1] })), null);
  assert.equal(await w.why(w.item()), 'waits for the PO');
  w.write(ask(Q1, Q2));
  assert.equal(await w.why(w.item({ sprint: [], po: [Q1] })), 'waits for the PO');
  w.write(ask(Q1)); w.origin = ask(Q1, Q2);
  assert.equal(await w.why(w.item({ sprint: [], po: [Q1] })), PULL);
  w.write(TEXT); w.origin = ask(Q2);
  assert.equal(await w.why(w.item({ sprint: [], po: [] })), PULL);
}));

test('reasonNow: a plan text or a sprint that changed after check() holds for one check; a throw holds', () => world(async (w) => {
  const item = w.item({ sprint: [PAUSED], po: [] });
  let seen = await w.holds.check(w.proj, item, new Map());
  w.write(TEXT + 'more\n');
  assert.equal(w.holds.reasonNow(w.proj, item, seen), 'the plan changed: checked again at the next check');
  seen = await w.holds.check(w.proj, item, new Map());
  assert.equal(w.holds.reasonNow(w.proj, item, seen), null);
  w.sprint = PAUSED;   // a reason of the launch, but check() did not see it
  assert.equal(w.holds.reasonNow(w.proj, item, seen), 'the sprint changed: checked again at the next check');
  w.sprint = new Error('bad sprint file');
  assert.equal(w.holds.reasonNow(w.proj, item, seen), 'a hold check failed');
  assert.equal(w.logs.length, 1);
}));

test('gone: a sprint reason that ended leaves the saved holds, so the same pause holds again', () => world(async (w) => {
  w.sprint = PAUSED;
  const item = w.item({ sprint: [PAUSED], po: [Q1] });
  assert.equal(w.holds.gone(w.proj, item), null, 'still there');
  w.sprint = null;
  const left = w.holds.gone(w.proj, item);
  assert.deepEqual(left, { sprint: [], po: [Q1] });
  w.sprint = PAUSED;
  assert.equal(w.holds.gone(w.proj, w.item(left)), null);
  assert.equal(await w.why(w.item(left)), PAUSED);
  assert.equal(w.holds.gone(w.proj, w.item()), null, 'an item with no holds');
}));

test('gone and atLaunch: a throw gives null and empty lists, each with one log line', () => world((w) => {
  w.sprint = new Error('bad sprint file');
  assert.equal(w.holds.gone(w.proj, w.item({ sprint: [PAUSED], po: [] })), null);
  assert.equal(w.logs.length, 1);
  assert.deepEqual(w.holds.atLaunch(w.proj, 'orders'), { sprint: [], po: [] });
  assert.equal(w.logs.length, 2);
}));

test('check: the merge wait holds, also when it was there at the launch', () => world(async (w) => {
  w.merge = 'waits for the merge of origin/main into sprint/demo';
  assert.equal((await w.holds.check(w.proj, w.item(), new Map())).merge, w.merge);
  assert.equal(await w.why(w.item({ sprint: [], po: [] })), w.merge);
  w.maps = [];
  assert.equal((await w.holds.check({ ...w.proj, group: null }, w.item(), new Map())).merge, null);
  assert.equal(w.maps.length, 0, 'a project with no group asks for no merge');
}));

test('check: one fetch for two plans of one repo, and a new Map for each mergeCheck()', () => world(async (w) => {
  w.write(TEXT, 'stock');
  const cache = new Map();
  await w.holds.check(w.proj, w.item(), cache);
  await w.holds.check(w.proj, { ...w.item(), slug: 'stock' }, cache);
  assert.equal(w.git.filter((c) => c === 'fetch').length, 1);
  assert.equal(w.maps.length, 2);
  assert.notEqual(w.maps[0], w.maps[1]);
  assert.ok(!w.maps.includes(cache));
}));

test('check: a failed fetch and an unreadable copy hold; no remote named origin holds nothing', () => world(async (w) => {
  w.fetch = false;
  assert.equal(await w.why(w.item()), 'cannot fetch origin/main: tried again at the next check');
  assert.deepEqual(w.git, ['remote', 'fetch'], 'no more git work after a failed fetch');
  assert.equal(w.maps.length, 0);
  w.fetch = true; w.origin = false;
  assert.equal(await w.why(w.item()), 'cannot read the plan on origin/main');
  w.remote = false; w.git = [];
  assert.equal(await w.why(w.item()), null);
  assert.ok(!w.git.includes('fetch'));
}));

test('check: a plan file that is gone and a mergeCheck() that throws give an error and no throw', () => world(async (w) => {
  w.merge = new Error('git broke');
  assert.equal(await w.why(w.item()), 'a hold check failed');
  assert.equal(w.logs.length, 1);
  assert.equal(await w.why({ ...w.item(), slug: 'gone' }), 'cannot read the plan file');
}));

test('reasonOf: the noted reason while it is fresh and the id is the same', async () => {
  await world(async (w) => {
    w.ctx.GATE_FRESH_MS = 40;
    const item = w.item();
    assert.equal(w.holds.reasonOf(item), null);
    w.ctx.GATE_FRESH_MS = 60000;
    w.holds.note(item, PAUSED);
    assert.equal(w.holds.reasonOf(item), PAUSED);
    assert.equal(w.holds.reasonOf(w.item(null, 'i2')), null, 'another item of the same plan');
    w.ctx.GATE_FRESH_MS = 5;
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(w.holds.reasonOf(item), null, 'too old');
    w.ctx.GATE_FRESH_MS = 60000;
    w.holds.note(item, null);
    assert.equal(w.holds.reasonOf(item), null, 'removed');
  });
});
