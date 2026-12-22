import { createReadStream, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { recordText } from './chat-titles.mjs';
import { chatWords, chatRecordHit, chatSnippet } from './chat-words.js';

// --- The text search of the project chats (GET /api/chat-search): every word of the search in one question or answer.
// Guide: docs/plans-dashboard.md, "Chats side view".

/** The most characters of message text kept per chat; the newest text wins. */
export const CHAT_TEXT_MAX = 400000;
/** The most hits of one search. */
export const CHAT_HITS_MAX = 50;
/** A transcript line with more bytes than this is skipped (a big tool output). */
const LINE_MAX = 1024 * 1024;

/**
 * Gives the text without its first n characters. A cut inside a word also removes the rest of that word, so the rest is
 * not read as a word of its own. Example: `cannot go` with n 3 gives ` go`, not `not go`.
 */
const cutFront = (text, n) => {
  const rest = text.slice(n);
  return /[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, n - 2), n)) ? rest.replace(/^[\p{L}\p{N}]+/u, '') : rest;
};

/**
 * Gives the lines of one file as an async iterator, read over a read stream: the file is never read into memory whole.
 * Only `\n` ends a line. It is not node:readline, which also splits at U+2028 and U+2029: JSON text can hold these two
 * raw, so a record with one would break in two parts that do not parse. A stream error (a missing file, a folder) ends
 * the lines and is thrown, so the caller sees a read failure; it never stops the server.
 */
export async function* readFileLines(file) {
  let rest = '';
  // the loop throws the stream error, and closes the stream when the caller stops early
  for await (const chunk of createReadStream(file, { encoding: 'utf8' })) {
    let from = 0;
    for (let nl = chunk.indexOf('\n'); nl >= 0; nl = chunk.indexOf('\n', from)) {
      yield rest + chunk.slice(from, nl);
      rest = '';
      from = nl + 1;
    }
    rest += chunk.slice(from);
  }
  if (rest) yield rest;
}

/**
 * Gives true for the chat file of a past lead session that was only opened to read (Lead history): no message was sent in
 * it, so it has no session of its own, and the Chats list shows no row for it. Example: `{ fromLead: { session: 's-1' } }`
 * gives true; with `own: ['s-2']` it gives false.
 */
export const isLeadRead = (a) => !!(a.fromLead && a.fromLead.session) && !(Array.isArray(a.own) && a.own.length);

/**
 * Gives the session ids of a chat file, oldest first, for its text: `own`, else (an old chat file) `current.base`; then
 * `current.id` when it is another session (followVscodeCopy() of routes.mjs moves it to a VS Code copy that is not in
 * `own`). Example: `{ current: { id: 's-2', base: 's-1' } }` gives `['s-1', 's-2']`.
 */
const sessionsOf = (a) => {
  const ok = (x) => typeof x === 'string' && x;
  const own = Array.isArray(a.own) ? a.own.filter(ok) : [];
  return [...new Set([...(own.length ? own : [a.current && a.current.base]), a.current && a.current.id].filter(ok))];
};

/**
 * Makes the chat text search. `chatNow` gives the chat module (loadChat); `transcriptDirFor(root)` gives the transcript
 * folder of a repo; `allProjects()` gives the registered projects; `PROJECT_CHAT` is the slug pattern of a project chat.
 * `readLines(file)` gives the lines of one transcript as an async iterator (default readFileLines; tests count the reads).
 * The text of each chat is kept in a cache in memory, key `<project>/<slug>`, value `{ sig, records }`: `sig` names each
 * session with the size and the mtime of its transcript, so a write, a new session or a removed session builds it again.
 * Gives `{ search(q, projectNames), cacheKeys(), cacheEntry(key) }` (the last two for tests).
 */
export function makeChatSearch({ chatNow, transcriptDirFor, allProjects, PROJECT_CHAT, readLines = readFileLines }) {
  /** key -> { project, sig, records } */
  const cache = new Map();
  /** key -> { sig, promise }: the build that runs now, shared by the searches with the same sig */
  const building = new Map();

  /** Gives `{ sig, at }`: the sig of the sessions, and the newest mtime (ms) of their transcripts (0 when none exists). */
  const sigOf = (dir, ids) => {
    let at = 0;
    const sig = ids.map((id) => {
      try {
        const st = statSync(path.join(dir, id + '.jsonl'));
        at = Math.max(at, st.mtimeMs);
        return id + ':' + st.size + ':' + st.mtimeMs;
      } catch (e) { return id + ':' + (e && e.code === 'ENOENT' ? 'missing' : 'error'); }
    }).join('|');
    return { sig, at };
  };

  /**
   * Reads the text records of the sessions, one line at a time, and keeps only the newest CHAT_TEXT_MAX characters.
   * A record whose uuid was seen in an earlier session replaces the earlier copy (it moves to the newest place).
   * Gives `{ records, keep }`: keep is false when a transcript that exists could not be read, or the sig changed.
   */
  const build = async (dir, ids, sig) => {
    const list = [];
    let head = 0, total = 0, ok = true;
    const byId = new Map();
    const drop = (node) => { if (!node.dead) { node.dead = true; total -= node.text.length; node.text = ''; } };
    const add = (text, uuid) => {
      if (text.length > CHAT_TEXT_MAX) text = cutFront(text, text.length - CHAT_TEXT_MAX);
      if (uuid) {
        const old = byId.get(uuid);
        if (old) drop(old);
      }
      const node = { text, dead: false };
      if (uuid) byId.set(uuid, node);
      list.push(node);
      total += text.length;
      while (total > CHAT_TEXT_MAX && head < list.length) {
        const old = list[head], over = total - CHAT_TEXT_MAX;
        // the oldest message keeps its newest part that still fits
        if (!old.dead && old.text.length > over) {
          total -= old.text.length;
          old.text = cutFront(old.text, over);
          total += old.text.length;
        } else { drop(old); head++; }
      }
      if (head > 1024 && head * 2 > list.length) { list.splice(0, head); head = 0; }
    };
    for (const id of ids) {
      try {
        for await (const line of readLines(path.join(dir, id + '.jsonl'))) {
          if (!line || line.length > LINE_MAX || Buffer.byteLength(line) > LINE_MAX) continue;
          let j;
          try { j = JSON.parse(line); } catch { continue; }
          const text = recordText(j);
          if (text) add(text, typeof j.uuid === 'string' && j.uuid ? j.uuid : '');
        }
      } catch (e) { if (!e || e.code !== 'ENOENT') ok = false; }
    }
    const records = list.slice(head).filter((n) => !n.dead).map((n) => n.text);
    return { records, keep: ok && sigOf(dir, ids).sig === sig };
  };

  /** Gives the records of one chat: from the cache when its sig is the same, else from a build (shared when one runs). */
  const recordsOf = async (proj, key, dir, ids, sig) => {
    const hit = cache.get(key);
    if (hit && hit.sig === sig) return hit.records;
    const run = building.get(key);
    if (run && run.sig === sig) return (await run.promise).records;
    const mine = { sig, promise: build(dir, ids, sig) };
    building.set(key, mine);
    try {
      const r = await mine.promise;
      if (r.keep) cache.set(key, { project: proj.name, sig, records: r.records });
      return r.records;
    } finally { if (building.get(key) === mine) building.delete(key); }
  };

  /** Gives the project chats of `proj` to search: `{ slug, a }` of each `ask` or `plan` chat file. It starts no title work. */
  const chatsToSearch = (proj) => {
    let names = [];
    try { names = readdirSync(path.join(proj.stateDir, 'ask')); } catch { return []; }
    const out = [];
    for (const n of names) {
      const slug = n.endsWith('.json') ? n.slice(0, -5) : '';
      if (!PROJECT_CHAT.test(slug)) continue;
      const a = chatNow().loadChat(proj, slug);
      // a chat with no row in the list must not take a place of the CHAT_HITS_MAX hits
      if (a && (a.chat === 'ask' || a.chat === 'plan') && !isLeadRead(a)) out.push({ slug, a });
    }
    return out;
  };

  /**
   * Gives the hits of the search q in the chats of the projects named in projectNames (null: every registered project):
   * `[{ project, slug, snippet }]`, the chats with the phrase in one message first, then the newest chat first, at most
   * CHAT_HITS_MAX. A chat is a hit when one of its messages holds every word (chatRecordHit()). Example: q `did not start`
   * and an answer "The second plan did not start because …" give `{ project: 'acme', slug: 'chat-20261210-101500',
   * snippet: 'The second plan did not start because …' }`.
   */
  const search = async (q, projectNames = null) => {
    const w = chatWords(q);
    const all = allProjects();
    const registered = new Set(all.map((p) => p.name));
    for (const [key, e] of cache) if (!registered.has(e.project)) cache.delete(key);
    if (!w.words.length) return [];
    const want = projectNames === null ? null : new Set(projectNames);
    const hits = [];
    for (const proj of all) {
      if (want && !want.has(proj.name)) continue;
      const rootDir = transcriptDirFor(proj.root);
      const listed = new Set();
      for (const { slug, a } of chatsToSearch(proj)) {
        const key = proj.name + '/' + slug;
        listed.add(key);
        const ids = sessionsOf(a);
        // a.dir: a chat with its own folder (the merge session of a sprint worktree)
        const dir = a.dir ? transcriptDirFor(a.dir) : rootDir;
        const { sig, at } = sigOf(dir, ids);
        const records = await recordsOf(proj, key, dir, ids, sig);
        let best = 0, text = '';
        for (const t of records) {
          const r = chatRecordHit(t, w);
          if (r && r >= best) { best = r; text = t; }
        }
        if (best) hits.push({ project: proj.name, slug, snippet: chatSnippet(text, w.words), rank: best, at: at || Date.parse(a.createdAt || '') || 0 });
        // one event loop turn per chat: a long search does not block the other requests
        await new Promise((r) => setImmediate(r));
      }
      for (const [key, e] of cache) if (e.project === proj.name && !listed.has(key)) cache.delete(key);
    }
    hits.sort((x, y) => y.rank - x.rank || y.at - x.at);
    return hits.slice(0, CHAT_HITS_MAX).map(({ project, slug, snippet }) => ({ project, slug, snippet }));
  };

  return { search, cacheKeys: () => [...cache.keys()], cacheEntry: (key) => cache.get(key) };
}
