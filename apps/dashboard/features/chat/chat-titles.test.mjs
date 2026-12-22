// Tests of the chat titles (features/chat/chat-titles.mjs): the first question and answer, the clean title and the queue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chatGist, recordText, cleanTitle, titlePrompt, makeTitleQueue, TITLE_MAX } from './chat-titles.mjs';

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

test('recordText: user and assistant texts; meta, tools, thinking and compaction summaries give nothing', () => {
  const p = (line) => JSON.parse(line);
  assert.equal(recordText(p(rec('user', '  a question  '))), 'a question');
  assert.equal(recordText(p(rec('assistant', [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: 'an answer' }]))), 'an answer');
  assert.equal(recordText(p(rec('user', 'meta', { isMeta: true }))), '');
  assert.equal(recordText(p(rec('assistant', [{ type: 'tool_use', name: 'Bash' }]))), '');
  assert.equal(recordText(p(rec('user', [{ type: 'tool_result', content: 'out' }]))), '');
  assert.equal(recordText(p(rec('assistant', [{ type: 'thinking', thinking: 'hidden' }]))), '');
  assert.equal(recordText(p(rec('user', 'This session is being continued: every word', { isCompactSummary: true }))), '');
  assert.equal(recordText({ type: 'queue-operation' }), '');
  assert.equal(recordText(null), '');
});

test('recordText: a message sent while the agent worked (queued_command) counts; a queued machine prompt does not', () => {
  const queued = (prompt, type = 'queued_command') => ({ type: 'attachment', uuid: 'q-1', attachment: { type, prompt } });
  assert.equal(recordText(queued(' check the zephyr badge too ')), 'check the zephyr badge too');
  assert.equal(recordText(queued([{ type: 'image' }, { type: 'text', text: 'see this' }])), 'see this');
  assert.equal(recordText(queued('<task-notification>\n<status>completed</status>')), '');
  assert.equal(recordText(queued('<agent-message from="a13bf">\n[Subagent hand-back] The report follows:\n  done\n</agent-message>')), '');
  assert.equal(recordText(queued('a file', 'edited_text_file')), '');
  assert.equal(recordText({ type: 'attachment' }), '');
  assert.equal(recordText(queued('again'), new Set(['q-1'])), '', 'a uuid in seen');
});

test('recordText: a user record from a machine gives nothing; a slash command gives its name and arguments; editor notes are removed', () => {
  const user = (content, over) => recordText(JSON.parse(rec('user', content, over)));
  assert.equal(user('<task-notification>\n<status>completed</status>\n</task-notification>'), '');
  assert.equal(user([{ type: 'text', text: '<task-notification>\n<status>completed</status>' }]), '');
  assert.equal(user('<local-command-stdout>42k tokens</local-command-stdout>'), '');
  assert.equal(user('[Request interrupted by user]'), '');
  assert.equal(user('a side chain', { isSidechain: true }), '');
  assert.equal(user('<command-message>plan</command-message>\n<command-name>/plan</command-name>\n<command-args>the login page</command-args>'), '/plan the login page');
  assert.equal(user('<command-name>/compact</command-name>\n<command-args></command-args>'), '/compact');
  assert.equal(user([{ type: 'text', text: '<ide_selection>The user selected the lines 1 to 2 from a.js:\nlet x;\n</ide_selection>' }, { type: 'text', text: 'why let?' }]), 'why let?');
  assert.equal(user('what does <task-notification> mean?'), 'what does <task-notification> mean?', 'a typed question that names the tag');
  assert.equal(recordText(JSON.parse(rec('assistant', [{ type: 'text', text: '<task-notification> is a tag' }]))), '<task-notification> is a tag', 'an answer is never cut');
});

test('recordText: a uuid in seen gives nothing; records with no uuid both count', () => {
  const seen = new Set();
  const r = JSON.parse(rec('assistant', [{ type: 'text', text: 'once' }], { uuid: 'u-1' }));
  assert.equal(recordText(r, seen), 'once');
  assert.ok(seen.has('u-1'));
  assert.equal(recordText(r, seen), '', 'the same uuid again');
  const n = JSON.parse(rec('user', 'no id'));
  assert.equal(recordText(n, seen), 'no id');
  assert.equal(recordText(n, seen), 'no id');
  assert.equal(seen.size, 1);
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
