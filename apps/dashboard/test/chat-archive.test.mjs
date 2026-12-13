// Tests of the shared archive action and icon of a project chat (page/js/chat-archive.js), with made-up chats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_ICON, setChatArchived, applyArchiveLocal, archiveLocal, clearArchiveLocal } from '../page/js/chat-archive.js';

const chat = () => ({ kind: 'chat', key: 'example-app/chat-1', project: 'example-app', slug: 'chat-1' });
const CHAT = chat();
const deps = (answer) => {
  const log = [];
  return { log, post: async (url, data) => { log.push(['post', url, data]); return answer; },
    closeSession: (key) => log.push(['close', key]), refresh: async () => { log.push(['refresh']); }, paint: () => log.push(['paint']) };
};

test('setChatArchived archives: moves the row and closes the tab before the post, then refreshes', async () => {
  clearArchiveLocal();
  const d = deps({ ok: true });
  const p = chat();
  assert.equal(await setChatArchived(p, true, d), true);
  assert.deepEqual(d.log, [['paint'], ['close', 'example-app/chat-1'],
    ['post', '/api/project-chat/archive', { project: 'example-app', slug: 'chat-1', archived: true }], ['refresh']]);
  assert.equal(p.archived, true);
  assert.equal(archiveLocal['example-app/chat-1'].on, true);
});

test('setChatArchived unarchives without closing the tab; a refused answer puts the row back; a non-chat does nothing', async () => {
  clearArchiveLocal();
  const d = deps({ ok: true });
  const p = { ...chat(), archived: true };
  assert.equal(await setChatArchived(p, false, d), true);
  assert.deepEqual(d.log.map((x) => x[0]), ['paint', 'post', 'refresh']);
  assert.equal(p.archived, undefined);
  const no = deps({ ok: false, output: 'the agent works' });
  const q = chat();
  assert.equal(await setChatArchived(q, true, no), false);
  assert.deepEqual(no.log.map((x) => x[0]), ['paint', 'close', 'post', 'paint']);
  assert.equal(q.archived, undefined);
  assert.equal(archiveLocal['example-app/chat-1'], undefined);
  const plan = deps({ ok: true });
  assert.equal(await setChatArchived({ kind: 'plan', key: 'example-app/p' }, true, plan), false);
  assert.deepEqual(plan.log, []);
});

test('applyArchiveLocal keeps a fresh pick over an old state answer and drops it when the server agrees or it is old', () => {
  const local = { 'example-app/chat-1': { on: true, at: 1000 }, 'example-app/gone': { on: true, at: 1000 } };
  const old = [{ name: 'example-app', chats: [{ slug: 'chat-1' }, { slug: 'chat-2' }] }];
  applyArchiveLocal(old, local, 2000);
  assert.equal(old[0].chats[0].archived, true);
  assert.equal(old[0].chats[1].archived, undefined);
  assert.deepEqual(Object.keys(local), ['example-app/chat-1']);
  applyArchiveLocal([{ name: 'example-app', chats: [{ slug: 'chat-1', archived: true }] }], local, 3000);
  assert.deepEqual(local, {});
  const late = { 'example-app/chat-1': { on: true, at: 1000 } };
  const stale = [{ name: 'example-app', chats: [{ slug: 'chat-1' }] }];
  applyArchiveLocal(stale, late, 17000);
  assert.equal(stale[0].chats[0].archived, undefined);
  assert.deepEqual(late, {});
});

test('the archive icon is a line drawing without an emoji', () => {
  assert.match(ARCHIVE_ICON, /^<svg class="ico"[^>]*aria-hidden="true">/);
  assert.doesNotMatch(ARCHIVE_ICON, /📦/);
});
