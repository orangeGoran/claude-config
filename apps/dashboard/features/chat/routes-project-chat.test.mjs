import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { projectChatRoutes, PROJECT_CHAT_NEEDS } from './project-chat.mjs';

const src = readFileSync(new URL('./project-chat.mjs', import.meta.url), 'utf8');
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

const setup = (over = {}) => {
  const dir = temp(), replies = [], sent = [];
  const proj = { name: 'example', root: dir, stateDir: dir };
  const file = (p, slug) => path.join(p.stateDir, 'ask', slug + '.json');
  const chat = { chats: new Map(), parkedWorking: () => false, chatFile: file,
    loadChat: (p, slug) => { try { return JSON.parse(readFileSync(file(p, slug), 'utf8')); } catch { return {}; } },
    saveChat: (p, slug, data) => writeFileSync(file(p, slug), JSON.stringify(data)) };
  const ctx = base(PROJECT_CHAT_NEEDS, { chatNow: () => chat, transcriptDirFor: () => path.join(dir, 'transcripts'),
    chatMessage: async (p, slug, body) => { sent.push(body); return { ok: true }; }, json: (res, code, body) => replies.push({ code, body }), pngBytes: () => null, allProjects: () => [proj], redact: (s) => s, ...over });
  return { dir, proj, replies, sent, project: projectChatRoutes(ctx) };
};
test('project chat route rows have the expected methods and paths', () => {
  const { project } = setup();
  assert.deepEqual(project.routes.map((r) => r.method + ' ' + r.path), ['POST /api/project-chat', 'POST /api/project-chat/archive', 'POST /api/project-chat/pin', 'POST /api/clipboard-image', 'GET /api/chat-search']);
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
test('pin and unpin a project chat: the pin is in its own file and stays when the chat file is saved again', async () => {
  const { proj, project, replies } = setup();
  const r = await project.projectChatStart(proj, { type: 'ask', text: 'Ana Example' });
  assert.equal(project.projectChatsOf(proj)[0].pinned, false);
  // ids: the session ids of the chat file for the search, without repeats or empty values
  const file0 = path.join(proj.stateDir, 'ask', r.slug + '.json');
  writeFileSync(file0, JSON.stringify({ ...JSON.parse(readFileSync(file0, 'utf8')), own: ['s-1', 's-2'], current: { id: 's-2', base: 's-1' } }));
  assert.deepEqual(project.projectChatsOf(proj)[0].ids, ['s-1', 's-2']);
  await project.routes[2].handler({ res: null, b: { slug: r.slug, pinned: true }, proj });
  assert.deepEqual(replies.at(-1), { code: 200, body: { ok: true } });
  assert.equal(project.projectChatsOf(proj)[0].pinned, true);
  // a turn saves the chat file from a copy it read before the pin: the pin stays
  const file = path.join(proj.stateDir, 'ask', r.slug + '.json');
  writeFileSync(file, readFileSync(file, 'utf8'));
  assert.equal(project.projectChatsOf(proj)[0].pinned, true);
  assert.deepEqual(project.projectChatPin(proj, r.slug, false), { ok: true });
  assert.equal(project.projectChatsOf(proj)[0].pinned, false);
  await project.routes[2].handler({ b: { slug: 'chat-20000101-000000', pinned: true }, proj });
  assert.equal(replies.at(-1).code, 404, 'a missing chat is not pinned');
});

test('GET /api/chat-search: the hits of the picked projects; a short search or an empty pick gives none', async () => {
  const { dir, proj, project, replies } = setup();
  const slug = 'chat-20261210-101500';
  mkdirSync(path.join(dir, 'ask'), { recursive: true });
  writeFileSync(path.join(dir, 'ask', slug + '.json'), JSON.stringify({ chat: 'ask', title: 'Login page layout', own: ['s-1'] }));
  mkdirSync(path.join(dir, 'transcripts'), { recursive: true });
  writeFileSync(path.join(dir, 'transcripts', 's-1.jsonl'), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'The plan did not start.' }] } }) + '\n');
  const route = project.routes.find((r) => r.path === '/api/chat-search');
  const ask = (query) => route.handler({ res: null, url: new URL('http://localhost/api/chat-search' + query), proj });
  await ask('?q=did%20not%20start&projects=' + proj.name);
  assert.deepEqual(replies.at(-1), { code: 200, body: { hits: [{ project: 'example', slug, snippet: 'The plan did not start.' }] } });
  await ask('?q=did%20not%20start');
  assert.equal(replies.at(-1).body.hits.length, 1, 'no projects parameter: every project');
  await ask('?q=did%20not%20start&projects=');
  assert.deepEqual(replies.at(-1), { code: 200, body: { hits: [] } });
  await ask('?q=ab');
  assert.deepEqual(replies.at(-1), { code: 200, body: { hits: [] } });
});

test('GET /api/chat-search: an error gives 500 with a fixed text and no path', async () => {
  const { project, replies } = setup({ allProjects: () => { throw new Error('/tmp/example/x.jsonl'); } });
  const route = project.routes.find((r) => r.path === '/api/chat-search');
  await route.handler({ res: null, url: new URL('http://localhost/api/chat-search?q=alpha') });
  assert.deepEqual(replies.at(-1), { code: 500, body: { error: 'The chat search failed.' } });
  assert.ok(!JSON.stringify(replies.at(-1)).includes('/tmp/example'));
});

test('empty messages, missing plan skill and invalid route inputs are rejected', async () => {
  const { proj, project, replies } = setup();
  assert.equal((await project.projectChatStart(proj, { type: 'ask', text: '' })).ok, false);
  assert.equal(project.hasPlanSkill(proj), false);
  assert.equal((await project.projectChatStart(proj, { type: 'plan', text: 'Ana Example' })).ok, false);
  await project.routes[0].handler({ b: { type: 'bad' }, proj });
  await project.routes[1].handler({ b: { slug: 'bad', archived: true }, proj });
  await project.routes[2].handler({ b: { slug: 'chat-20000101-000000', pinned: 'yes' }, proj });
  await project.routes[3].handler({ b: { png: '' } });
  assert.deepEqual(replies.map((r) => r.code), [400, 400, 400, 400]);
});
