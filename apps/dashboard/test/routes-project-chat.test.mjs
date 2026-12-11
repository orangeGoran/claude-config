import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../router.mjs';
import { projectChatRoutes, PROJECT_CHAT_NEEDS } from '../routes/project-chat.mjs';

const src = readFileSync(new URL('../routes/project-chat.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const never = (key) => () => { throw new Error('unexpected context call: ' + key); };
const base = (needs, over = {}) => ({ ...Object.fromEntries(needs.map((key) => [key, never(key)])), ...over });

test('PROJECT_CHAT_NEEDS names every context key and detects a missing key', () => {
  const destructured = src.match(/const \{([^}]+)\} = ctx;/)?.[1].split(',').map((s) => s.trim()) || [];
  const read = new Set([...destructured, ...[...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1])]);
  assert.deepEqual([...read].sort(), [...PROJECT_CHAT_NEEDS].sort());
  const ctx = base(PROJECT_CHAT_NEEDS);
  assert.deepEqual(contextProblems(ctx, PROJECT_CHAT_NEEDS, 'route'), []);
  delete ctx[PROJECT_CHAT_NEEDS[0]];
  assert.deepEqual(contextProblems(ctx, PROJECT_CHAT_NEEDS, 'route'), ['route needs ' + PROJECT_CHAT_NEEDS[0]]);
});

const setup = () => {
  const dir = temp(), replies = [], sent = [];
  const proj = { name: 'example', root: dir, stateDir: dir };
  const file = (p, slug) => path.join(p.stateDir, 'ask', slug + '.json');
  const chat = { chats: new Map(), parkedWorking: () => false, chatFile: file,
    loadChat: (p, slug) => { try { return JSON.parse(readFileSync(file(p, slug), 'utf8')); } catch { return {}; } },
    saveChat: (p, slug, data) => writeFileSync(file(p, slug), JSON.stringify(data)) };
  const ctx = base(PROJECT_CHAT_NEEDS, { chatNow: () => chat, transcriptDirFor: () => path.join(dir, 'transcripts'),
    chatMessage: async (p, slug, body) => { sent.push(body); return { ok: true }; }, json: (res, code, body) => replies.push({ code, body }), pngBytes: () => null });
  return { dir, proj, replies, sent, project: projectChatRoutes(ctx) };
};
test('project chat route rows have the expected methods and paths', () => {
  const { project } = setup();
  assert.deepEqual(project.routes.map((r) => r.method + ' ' + r.path), ['POST /api/project-chat', 'POST /api/project-chat/archive', 'POST /api/clipboard-image']);
  assert.deepEqual(routeProblems(project.routes), []);
});
test('start, list and archive a project chat in a temporary project', async () => {
  const { proj, project, sent } = setup();
  assert.deepEqual(project.projectChatsOf(proj), []);
  const r = await project.projectChatStart(proj, { type: 'ask', text: 'Ana Example' });
  assert.equal(r.ok, true); assert.equal(sent[0].text, 'Ana Example');
  assert.equal(project.projectChatsOf(proj)[0].title, 'Ana Example');
  assert.deepEqual(project.projectChatArchive(proj, r.slug, true), { ok: true });
  assert.equal(project.projectChatsOf(proj)[0].archived, true);
  assert.equal(project.projectChatArchive(proj, 'chat-20000101-000000', true), null);
});
test('empty messages, missing plan skill and invalid route inputs are rejected', async () => {
  const { proj, project, replies } = setup();
  assert.equal((await project.projectChatStart(proj, { type: 'ask', text: '' })).ok, false);
  assert.equal(project.hasPlanSkill(proj), false);
  assert.equal((await project.projectChatStart(proj, { type: 'plan', text: 'Ana Example' })).ok, false);
  await project.routes[0].handler({ b: { type: 'bad' }, proj });
  await project.routes[1].handler({ b: { slug: 'bad', archived: true }, proj });
  await project.routes[2].handler({ b: { png: '' } });
  assert.deepEqual(replies.map((r) => r.code), [400, 400, 400]);
});
