import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';

/** The longest title that the summary model can give. A longer answer is cut at a word. */
export const TITLE_MAX = 60;
/** The most characters of the question and of the answer that go into the title prompt. */
const ASK_MAX = 2000, ANSWER_MAX = 3000;

/** Gives the text blocks of a transcript message content (a string or a list of blocks). */
export const textOf = (content) => typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n') : '';

/** The start of a user text that a machine wrote: a background task's notice, a command's output, a stop mark, a subagent's report. */
const MACHINE_TEXT = /^\s*(?:<task-notification>|<local-command-(?:caveat|stdout|stderr)>|\[Request interrupted by user|(?:Another Claude session sent a message:\n)?<agent-message from="[^"]*">\n\[Subagent hand-back\])/;

/**
 * Gives the words that the owner typed in one text block of a user message, or '' for a text that a machine wrote. The
 * rules follow userItems() of routes/history.mjs: a slash command gives its name and its arguments with no tags, and the
 * editor's note of an open file or a selection is removed. Example: `<command-name>/plan</command-name>\n<command-args>the
 * login page</command-args>` gives `/plan the login page`.
 */
const typedText = (s) => {
  if (MACHINE_TEXT.test(s)) return '';
  if (/^\s*<command-(?:name|message)>/.test(s)) {
    const tag = (name) => ((new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>').exec(s) || [])[1] || '').trim();
    return (tag('command-name') + ' ' + tag('command-args')).trim();
  }
  return s.replace(/^\s*<(ide_selection|ide_opened_file)>[\s\S]*?<\/\1>/, '');
};

/**
 * Gives the trimmed text of one parsed transcript record, for the chat search, or '' for a record that does not count.
 * Only user and assistant records count, and a message sent while the agent worked: Claude Code writes it as an attachment
 * record of the type `queued_command` (transcriptLine() of routes/history.mjs reads it too), with its text in `prompt`.
 * Meta records, side chains, compaction summaries (`isCompactSummary`), tool calls, tool results, thinking and a user text
 * from a machine, queued or not (typedText()), give ''. `seen` is a Set of record `uuid`s: a record whose
 * `uuid` is in it gives '', and a record with a `uuid` adds it. A record with no `uuid` always counts. Example:
 * `{ type: 'assistant', uuid: 'u1', message: { content: [{ type: 'text', text: ' Done. ' }] } }` gives `Done.` once, and
 * '' the second time with the same Set.
 */
export function recordText(record, seen) {
  const j = record;
  const queued = j && j.type === 'attachment' && j.attachment && j.attachment.type === 'queued_command' ? j.attachment : null;
  if (!j || (j.type !== 'user' && j.type !== 'assistant' && !queued) || j.isMeta || j.isSidechain || j.isCompactSummary) return '';
  const id = typeof j.uuid === 'string' && j.uuid ? j.uuid : '';
  if (id && seen) {
    if (seen.has(id)) return '';
    seen.add(id);
  }
  const content = queued ? queued.prompt : j.message && j.message.content;
  if (j.type === 'assistant') return textOf(content).trim();
  // block by block: the editor's notes are blocks of their own beside the question
  return (Array.isArray(content) ? content : [content]).map((b) => typedText(textOf(typeof b === 'string' ? b : [b])).trim()).filter(Boolean).join('\n');
}

/**
 * Gives the first question and the first answer of a chat transcript (JSONL text): `{ ask, answer }`.
 * The question is the text of the first user record that is not a meta record and has text. The answer is the text of
 * the assistant records after it, up to the next question. Tool calls, tool results and thinking do not count.
 * Example: a user "why do plans not start?", then an assistant tool call and an assistant text "The Waits-for check …"
 * give `{ ask: 'why do plans not start?', answer: 'The Waits-for check …' }`.
 */
export function chatGist(jsonl) {
  let ask = '', answer = '';
  for (const line of String(jsonl || '').split('\n')) {
    if (!line) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if (j.type === 'user' && !j.isMeta) {
      const t = textOf(j.message && j.message.content).trim();
      if (!t) continue;
      if (ask) break;
      ask = t.slice(0, ASK_MAX);
    } else if (j.type === 'assistant' && ask) {
      const t = textOf(j.message && j.message.content).trim();
      if (t) answer = (answer ? answer + '\n' : '') + t;
      if (answer.length >= ANSWER_MAX) break;
    }
  }
  return { ask, answer: answer.slice(0, ANSWER_MAX) };
}

/** Gives the prompt that asks the summary model for a chat title. */
export const titlePrompt = ({ ask, answer }) =>
  'Write a title for this chat, so that its owner can find it again in a list of chats weeks later. ' +
  'Name the topic and the result, not the question form. Use 3 to 8 plain words and at most ' + TITLE_MAX + ' characters, sentence case, no quotes, ' +
  'no full stop at the end, no emoji. Reply with the title only.\n\n<question>\n' + ask + '\n</question>\n\n<answer>\n' + answer + '\n</answer>';

/**
 * Gives a clean title from the answer of the summary model, or '' when the answer has no usable title.
 * Takes the first line, removes a "Title:" label, quotes, Markdown marks and a full stop at the end, and cuts at a word
 * at TITLE_MAX characters. Example: `"Title: **Stacked plans do not start.**"` gives `Stacked plans do not start`.
 */
export function cleanTitle(out) {
  let t = String(out || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  t = t.replace(/^title\s*:\s*/i, '').replace(/[*_`#]/g, '').replace(/^["'“‘]+|["'”’]+$/g, '').replace(/\.+$/, '').trim();
  if (t.length > TITLE_MAX) t = t.slice(0, TITLE_MAX).replace(/\s+\S*$/, '');
  return t;
}

/**
 * Makes the title queue of the project chats. Once the first answer of a chat is complete, the summary model writes
 * a short title for it, and the chat file keeps it as `aiTitle`. Only one title is made at a time.
 * `chatNow` gives the chat module (loadChat, saveChat); `transcriptDirFor`, `SUMMARY_MODEL` and `ENV` come from the server.
 * `run(prompt)` is for tests only: it replaces the call of the summary model and gives a Promise of its text.
 * Gives `{ want(proj, slug, sessionId, stamp), busy() }`: `want` puts a chat in the queue. `stamp` is the time of the last
 * write to the transcript: a chat whose try failed waits for a new stamp.
 */
export function makeTitleQueue({ chatNow, transcriptDirFor, SUMMARY_MODEL, ENV, run }) {
  const queue = [];
  // key -> the transcript time of the failed try: a later write to the transcript (a new answer) tries again
  const failed = new Map();
  let current = null;
  const ask = run || ((prompt) => new Promise((resolve, reject) => {
    execFile('claude', ['-p', prompt, '--model', SUMMARY_MODEL, '--no-session-persistence'],
      { env: ENV, timeout: 120000, maxBuffer: 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  }));
  const make = async (job) => {
    const gist = chatGist(readFileSync(path.join(transcriptDirFor(job.proj.root), job.session + '.jsonl'), 'utf8'));
    if (!gist.ask || !gist.answer) throw new Error('no answer yet');
    const title = cleanTitle(await ask(titlePrompt(gist)));
    if (!title) throw new Error('empty title');
    // read the chat file again: it can have changed while the model worked (load and save run with no await between)
    const a = chatNow().loadChat(job.proj, job.slug);
    if (!a.chat) return;
    chatNow().saveChat(job.proj, job.slug, { ...a, aiTitle: title });
  };
  const pump = () => {
    if (current || !queue.length) return;
    const job = queue.shift();
    current = job.key;
    make(job)
      .catch((e) => { failed.set(job.key, job.stamp); console.log('chat title failed: ' + job.key + ' (' + (e.code || e.message || e) + ')'); })
      .finally(() => { current = null; setTimeout(pump, 500); });
  };
  const want = (proj, slug, session, stamp) => {
    const key = proj.name + '/' + slug;
    if (!session || failed.get(key) === stamp || current === key || queue.some((q) => q.key === key)) return;
    queue.push({ key, proj, slug, session, stamp });
    pump();
  };
  return { want, busy: () => !!current || queue.length > 0 };
}
