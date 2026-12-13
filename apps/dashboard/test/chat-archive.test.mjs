// Tests of the shared archive action and icon of a project chat (page/js/chat-archive.js), with made-up chats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_ICON, setChatArchived } from '../page/js/chat-archive.js';

const CHAT = { kind: 'chat', key: 'example-app/chat-1', project: 'example-app', slug: 'chat-1' };
const deps = (answer) => {
  const log = [];
  return { log, post: async (url, data) => { log.push(['post', url, data]); return answer; },
    closeSession: (key) => log.push(['close', key]), refresh: async () => { log.push(['refresh']); } };
};

test('setChatArchived archives: posts, closes the tab, refreshes', async () => {
  const d = deps({ ok: true });
  assert.equal(await setChatArchived(CHAT, true, d), true);
  assert.deepEqual(d.log, [['post', '/api/project-chat/archive', { project: 'example-app', slug: 'chat-1', archived: true }],
    ['close', 'example-app/chat-1'], ['refresh']]);
});

test('setChatArchived unarchives without closing the tab, and stops on a refused answer or a non-chat', async () => {
  const d = deps({ ok: true });
  assert.equal(await setChatArchived(CHAT, false, d), true);
  assert.deepEqual(d.log.map((x) => x[0]), ['post', 'refresh']);
  const no = deps({ ok: false, output: 'the agent works' });
  assert.equal(await setChatArchived(CHAT, true, no), false);
  assert.deepEqual(no.log.map((x) => x[0]), ['post']);
  const plan = deps({ ok: true });
  assert.equal(await setChatArchived({ kind: 'plan', key: 'example-app/p' }, true, plan), false);
  assert.deepEqual(plan.log, []);
});

test('the archive icon is a line drawing without an emoji', () => {
  assert.match(ARCHIVE_ICON, /^<svg class="arcico"[^>]*aria-hidden="true">/);
  assert.doesNotMatch(ARCHIVE_ICON, /📦/);
});
