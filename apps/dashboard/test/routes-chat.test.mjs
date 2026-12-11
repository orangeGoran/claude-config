import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../core/router.mjs';
import { chatRoutes, CHAT_NEEDS } from '../routes/chat.mjs';

const src = readFileSync(new URL('../routes/chat.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const never = (key) => () => { throw new Error('unexpected context call: ' + key); };
const base = (needs, over = {}) => ({ ...Object.fromEntries(needs.map((key) => [key, never(key)])), ...over });

test('CHAT_NEEDS names every context key and detects a missing key', () => {
  const destructured = src.match(/const \{([^}]+)\} = ctx;/)?.[1].split(',').map((s) => s.trim()) || [];
  const read = new Set([...destructured, ...[...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1])]);
  assert.deepEqual([...read].sort(), [...CHAT_NEEDS].sort());
  const ctx = base(CHAT_NEEDS);
  assert.deepEqual(contextProblems(ctx, CHAT_NEEDS, 'route'), []);
  delete ctx[CHAT_NEEDS[0]];
  assert.deepEqual(contextProblems(ctx, CHAT_NEEDS, 'route'), ['route needs ' + CHAT_NEEDS[0]]);
});

const setup = () => {
  const dir = temp();
  const proj = { name: 'example', root: dir, stateDir: dir, plansDir: path.join(dir, 'plans'), doneDir: path.join(dir, 'done') };
  const ctx = base(CHAT_NEEDS, { CENTRAL: dir, PORT: 1234, ENV: {}, upgradeSession: () => null,
    transcriptDirFor: () => path.join(dir, 'transcripts'), sessionsIn: () => [], sessionIdsInLog: () => [], worktreeOf: () => dir });
  return { dir, proj, chat: chatRoutes(ctx) };
};
test('chat has no route rows and persists a chat record', () => {
  const { proj, chat } = setup();
  assert.deepEqual(chat.routes, []); assert.deepEqual(routeProblems(chat.routes), []);
  assert.deepEqual(chat.loadChat(proj, 'demo'), {});
  chat.saveChat(proj, 'demo', { title: 'Ana Example' });
  assert.deepEqual(chat.loadChat(proj, 'demo'), { title: 'Ana Example' });
  assert.equal(chat.planPathOf(proj, 'demo'), path.join(proj.doneDir, 'demo.md'));
});
test('sessions and settings handle empty and populated data', () => {
  const { dir, proj, chat } = setup();
  assert.equal(chat.defaultSession(chat.planSessions(proj, 'demo')), null);
  mkdirSync(path.join(dir, '.claude'), { recursive: true });
  writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Read', 'Read', 'Write'] } }));
  assert.deepEqual(chat.repoAllowRules([dir, dir]), ['Read', 'Write']);
  const bg = new Set();
  assert.equal(chat.bgTrack(bg, { type: 'system', subtype: 'task_started', is_backgrounded: true, task_id: 'a' }), true);
  assert.equal(chat.bgTrack(bg, { type: 'system', subtype: 'task_notification', task_id: 'a' }), true);
  assert.equal(bg.size, 0);
});
