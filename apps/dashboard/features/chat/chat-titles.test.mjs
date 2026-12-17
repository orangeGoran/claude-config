// Tests of the chat titles (features/chat/chat-titles.mjs): the first question and answer, the clean title and the queue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chatGist, cleanTitle, titlePrompt, makeTitleQueue, TITLE_MAX } from './chat-titles.mjs';

const rec = (type, content, over = {}) => JSON.stringify({ type, message: { role: type, content }, ...over });
const TRANSCRIPT = [
  JSON.stringify({ type: 'queue-operation' }),
  rec('user', [{ type: 'image' }, { type: 'text', text: 'Why do the stacked plans not start?' }]),
  rec('user', [{ type: 'text', text: '[Image: source: /tmp/a.png]' }], { isMeta: true }),
  rec('assistant', [{ type: 'thinking', thinking: 'hidden' }]),
  rec('assistant', [{ type: 'tool_use', name: 'Bash' }]),
  rec('user', [{ type: 'tool_result', content: 'out' }]),
  rec('assistant', [{ type: 'text', text: 'The Waits-for check reads an old state.' }]),
  'not json',
  rec('assistant', [{ type: 'text', text: 'Fix: read it again.' }]),
  rec('user', 'second question'),
  rec('assistant', [{ type: 'text', text: 'second answer' }]),
].join('\n');

test('chatGist: the first question and the answer texts up to the next question; meta, tools and thinking do not count', () => {
  assert.deepEqual(chatGist(TRANSCRIPT), { ask: 'Why do the stacked plans not start?', answer: 'The Waits-for check reads an old state.\nFix: read it again.' });
  assert.deepEqual(chatGist(''), { ask: '', answer: '' });
  assert.deepEqual(chatGist(rec('user', 'only a question')), { ask: 'only a question', answer: '' }, 'a chat with no answer yet has no answer');
});

test('chatGist: cuts a long question and a long answer', () => {
  const g = chatGist([rec('user', 'q'.repeat(5000)), rec('assistant', [{ type: 'text', text: 'a'.repeat(9000) }])].join('\n'));
  assert.deepEqual([g.ask.length, g.answer.length], [2000, 3000]);
});

test('cleanTitle: the first line with no label, quotes, Markdown marks or full stop, cut at a word', () => {
  assert.equal(cleanTitle('Title: **Stacked plans do not start.**\nmore'), 'Stacked plans do not start');
  assert.equal(cleanTitle('\n  "Chat search with summaries"  '), 'Chat search with summaries');
  assert.equal(cleanTitle(''), '');
  const long = cleanTitle('word '.repeat(30));
  assert.ok(long.length <= TITLE_MAX && !long.endsWith(' '), long);
});

test('titlePrompt: holds the question and the answer', () => {
  const p = titlePrompt({ ask: 'Q-text', answer: 'A-text' });
  assert.match(p, /<question>\nQ-text\n<\/question>/);
  assert.match(p, /<answer>\nA-text\n<\/answer>/);
});

/** Makes a queue over a throwaway transcript folder and an in-memory chat file store. */
function setup(run) {
  const dir = mkdtempSync(path.join(tmpdir(), 'chat-titles-'));
  const files = new Map([['demo/chat-1', { chat: 'ask', title: 'why do the stacked plans not' }]]);
  const chatNow = () => ({
    loadChat: (proj, slug) => ({ ...(files.get(proj.name + '/' + slug) || {}) }),
    saveChat: (proj, slug, a) => files.set(proj.name + '/' + slug, a),
  });
  const q = makeTitleQueue({ chatNow, transcriptDirFor: () => dir, SUMMARY_MODEL: 'haiku', ENV: {}, run });
  return { dir, files, q, proj: { name: 'demo', root: '/repo' } };
}
const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 20)); };

test('makeTitleQueue: writes aiTitle into the chat file and keeps the other keys', async () => {
  const prompts = [];
  const s = setup(async (p) => { prompts.push(p); return 'Stacked plans do not start.'; });
  try {
    writeFileSync(path.join(s.dir, 'sess-1.jsonl'), TRANSCRIPT);
    s.q.want(s.proj, 'chat-1', 'sess-1', 't1');
    s.q.want(s.proj, 'chat-1', 'sess-1', 't1');
    await until(() => !s.q.busy());
    assert.deepEqual(s.files.get('demo/chat-1'), { chat: 'ask', title: 'why do the stacked plans not', aiTitle: 'Stacked plans do not start' });
    assert.equal(prompts.length, 1, 'a chat in the queue goes in once');
    assert.match(prompts[0], /Why do the stacked plans not start\?/);
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('makeTitleQueue: a chat with no answer waits for a new transcript stamp', async () => {
  let calls = 0;
  const s = setup(async () => { calls++; return 'Stacked plans do not start'; });
  try {
    writeFileSync(path.join(s.dir, 'sess-1.jsonl'), rec('user', 'a question'));
    s.q.want(s.proj, 'chat-1', 'sess-1', 't1');
    await until(() => !s.q.busy());
    s.q.want(s.proj, 'chat-1', 'sess-1', 't1');
    await until(() => !s.q.busy());
    assert.equal(s.files.get('demo/chat-1').aiTitle, undefined);
    assert.equal(calls, 0, 'no model call without an answer, and no second try with the same stamp');
    writeFileSync(path.join(s.dir, 'sess-1.jsonl'), TRANSCRIPT);
    s.q.want(s.proj, 'chat-1', 'sess-1', 't2');
    await until(() => !s.q.busy());
    assert.equal(s.files.get('demo/chat-1').aiTitle, 'Stacked plans do not start');
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('makeTitleQueue: an empty model answer writes nothing; no session id queues nothing', async () => {
  const s = setup(async () => '  \n');
  try {
    writeFileSync(path.join(s.dir, 'sess-1.jsonl'), TRANSCRIPT);
    s.q.want(s.proj, 'chat-1', 'sess-1', 't1');
    await until(() => !s.q.busy());
    assert.equal(s.files.get('demo/chat-1').aiTitle, undefined);
    s.q.want(s.proj, 'chat-1', '', 't9');
    assert.equal(s.q.busy(), false, 'no session id: nothing to read');
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});
