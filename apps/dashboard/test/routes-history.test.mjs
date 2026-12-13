// Unit tests of history readers with a temporary transcript and fake context.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, statSync, utimesSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { historyRoutes, HISTORY_NEEDS } from '../routes/history.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const SRC = readFileSync(new URL('../routes/history.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-history-'));
  dirs.push(dir);
  return {
    dir, planSessions: () => ({ wtPath: dir, transcriptDir: dir }),
    followVscodeCopy: (_proj, _slug, chat) => chat, loadChat: () => ({ current: { id: 'session' } }),
    chats: new Map(), defaultSession: () => null, chatLandSeq: () => 7,
    chatLanded: (chat, items) => { chat.landed = items.length; }, CHAT_IMG_TYPES: new Set(['image/png']),
    // as sessionsIn() of routes/project-runs.mjs: the transcripts of a folder, oldest first
    sessionsIn: (d) => readdirSync(d).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6))
      .map((id) => ({ id, mtime: statSync(path.join(d, id + '.jsonl')).mtimeMs })).sort((a, b) => a.mtime - b.mtime),
  };
};
const line = (value) => JSON.stringify(value) + '\n';

test('HISTORY_NEEDS matches the context destructured by the module', () => {
  const keys = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual([...HISTORY_NEEDS].sort(), keys.sort());
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, HISTORY_NEEDS, 'history'), []);
  const { chats, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, HISTORY_NEEDS, 'history'), ['history needs chats']);
});

test('history exposes no route rows', () => {
  const { routes } = historyRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => [r.method, r.path]), []);
  assert.deepEqual(routeProblems(routes), []);
});

test('history reads and updates transcript items and pages', () => {
  const ctx = fakeCtx(), file = path.join(ctx.dir, 'session.jsonl'), history = historyRoutes(ctx);
  const proj = { name: 'example' };
  ctx.chats.set('example/demo', { session: 'session' });
  writeFileSync(file, line({ type: 'user', message: { content: 'Hello from Ana Example' }, timestamp: 't1' }));
  assert.equal(history.chatTranscript(proj, 'demo').file, file);
  assert.equal(history.chatHistory(proj, 'demo', {}).items[0].text, 'Hello from Ana Example');
  appendFileSync(file, line({ type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: 'Hello Ana' }] }, timestamp: 't2' }));
  const page = history.chatHistory(proj, 'demo', { limit: 1 });
  assert.equal(page.total, 2);
  assert.equal(page.first, 1);
  assert.equal(page.landed, 2);
  assert.equal(page.items[0].text, 'Hello Ana');
  assert.deepEqual(history.itemsPage(page.items, { from: 1 }).items, []);
});

test('history joins a tool result and extracts a transcript image', () => {
  const ctx = fakeCtx(), file = path.join(ctx.dir, 'session.jsonl'), history = historyRoutes(ctx);
  const uuid = '01234567-89ab-cdef-0123-456789abcdef';
  writeFileSync(file, line({ type: 'assistant', message: { id: 'm1', content: [
    { type: 'tool_use', id: 'tool1', name: 'Bash', input: { command: 'echo example' } },
  ] } }) + line({ type: 'user', uuid, message: { content: [
    { type: 'tool_result', tool_use_id: 'tool1', content: 'done' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'YWJj' } },
  ] } }));
  const proj = { name: 'example' }, items = history.chatHistory(proj, 'demo', {}).items;
  assert.equal(items[0].sum, 'echo example');
  assert.equal(items[0].out, 'done');
  assert.equal(items[0].done, true);
  assert.deepEqual(history.chatImage(proj, 'demo', uuid, '0'), { type: 'image/png', data: Buffer.from('abc') });
  assert.equal(history.chatImage(proj, 'demo', 'bad', '0'), null);
});

test('history keeps the plain description of a tool call', () => {
  const ctx = fakeCtx(), file = path.join(ctx.dir, 'session.jsonl'), history = historyRoutes(ctx);
  writeFileSync(file, line({ type: 'assistant', message: { id: 'm1', content: [
    { type: 'tool_use', id: 'tool1', name: 'Bash', input: { command: 'ls -la', description: '  List the\n repo files ' } },
    { type: 'tool_use', id: 'tool2', name: 'Read', input: { file_path: path.join(ctx.dir, 'a.md') } },
  ] } }));
  const items = history.chatHistory({ name: 'example' }, 'demo', {}).items;
  assert.equal(items[0].desc, 'List the repo files');
  assert.equal(items[0].sum, 'ls -la');
  assert.equal('desc' in items[1], false);
});

test('history counts the lines of a file change', () => {
  const ctx = fakeCtx(), file = path.join(ctx.dir, 'session.jsonl'), history = historyRoutes(ctx);
  writeFileSync(file, line({ type: 'assistant', message: { id: 'm1', content: [
    { type: 'tool_use', id: 't1', name: 'Write', input: { file_path: path.join(ctx.dir, 'a.md'), content: 'one\ntwo\nthree' } },
    { type: 'tool_use', id: 't2', name: 'Edit', input: { file_path: path.join(ctx.dir, 'a.md'), old_string: 'two', new_string: 'two\n2b' } },
    { type: 'tool_use', id: 't3', name: 'Bash', input: { command: 'ls' } },
  ] } }));
  const items = history.chatHistory({ name: 'example' }, 'demo', {}).items;
  assert.deepEqual([items[0].add, items[0].del], [3, undefined]);
  assert.deepEqual([items[1].add, items[1].del], [2, 1]);
  assert.equal('add' in items[2], false);
});

test('history shows a home-folder path outside the project with ~', () => {
  const ctx = fakeCtx(), file = path.join(ctx.dir, 'session.jsonl'), history = historyRoutes(ctx);
  writeFileSync(file, line({ type: 'assistant', message: { id: 'm1', content: [
    { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: path.join(os.homedir(), 'example-notes', 'todo.md') } },
    { type: 'tool_use', id: 't2', name: 'Read', input: { file_path: path.join(ctx.dir, 'in-project.md') } },
  ] } }));
  const items = history.chatHistory({ name: 'example' }, 'demo', {}).items;
  assert.equal(items[0].sum, '~/example-notes/todo.md');
  assert.equal(items[1].sum, 'in-project.md');
});

test('missing transcript gives empty history and no image', () => {
  const ctx = fakeCtx(), history = historyRoutes(ctx), proj = { name: 'example' };
  assert.deepEqual(history.readTranscript(path.join(ctx.dir, 'missing'), ctx.dir), { items: [] });
  assert.deepEqual(history.chatHistory(proj, 'demo', {}), { session: null, total: 0, first: 0, items: [], landed: 7 });
  assert.equal(history.chatImage(proj, 'demo', '01234567-89ab-cdef-0123-456789abcdef', '0'), null);
});

test('a conductor chat lists its earlier sessions and shows one read-only', () => {
  const ctx = fakeCtx(), history = historyRoutes(ctx);
  const group = { name: 'group:example', isGroup: true, root: ctx.dir };
  // three sessions: two that a renewal ended, and the live one (loadChat names it: 'session')
  const write = (id, text, sec) => {
    const f = path.join(ctx.dir, id + '.jsonl');
    writeFileSync(f, line({ type: 'user', message: { content: text }, timestamp: 't' + sec }));
    utimesSync(f, sec, sec);
  };
  write('aaaa1111-0000-0000-0000-000000000000', 'Oldest note for Ana Example', 1000);
  write('bbbb2222-0000-0000-0000-000000000000', 'Ticket 404 is ready', 2000);
  write('session', 'Live event', 3000);
  const list = history.earlierSessions(group, 'conductor');
  assert.deepEqual(list.map((s) => s.id), ['bbbb2222-0000-0000-0000-000000000000', 'aaaa1111-0000-0000-0000-000000000000']);
  assert.equal(list[0].at, 2000 * 1000);
  const page = history.chatHistory(group, 'conductor', { view: 'bbbb2222-0000-0000-0000-000000000000' });
  assert.equal(page.view, true);
  assert.equal(page.session, 'bbbb2222-0000-0000-0000-000000000000');
  assert.equal(page.items[0].text, 'Ticket 404 is ready');
  // the live session is shown without view; it is not an earlier session
  assert.equal(history.chatHistory(group, 'conductor', {}).items[0].text, 'Live event');
  assert.deepEqual(history.chatHistory(group, 'conductor', { view: 'session' }).items, []);
  // no path out of the folder, and no earlier sessions for a plan or lead chat
  assert.deepEqual(history.chatHistory(group, 'conductor', { view: '../session' }).items, []);
  assert.deepEqual(history.earlierSessions({ name: 'example', root: ctx.dir }, 'demo'), []);
  assert.deepEqual(history.chatHistory({ name: 'example', root: ctx.dir }, 'demo', { view: 'bbbb2222-0000-0000-0000-000000000000' }).items, []);
});
