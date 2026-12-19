// lead-history.mjs — the past lead chat sessions of a group (docs/plans-dashboard.md, "The conductor dock", Lead history).
// Each lead slot keeps the ids of all its sessions (`own` of state/<project>/lead/ask/<slot>.json); Claude keeps each
// transcript in the transcript folder of the repo root. A row reads only the start and the end of a transcript, and the
// rows are kept by file size and time, so a list of hundreds of big transcripts stays fast.
import path from 'node:path';
import { statSync, openSync, readSync, closeSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';

/** The bytes read from the start and from the end of a transcript. */
export const LH_HEAD = 256 * 1024, LH_TAIL = 256 * 1024;
/** The most characters of the request and the reply line of a row. */
export const LH_TEXT_MAX = 300;
/** The first words of the lead intro (leadIntroText() of conductor.mjs): a message that starts so holds the intro first. */
const INTRO_START = 'You are the lead chat of the project ';
/** Gives the stamp `YYYYMMDD-HHMMSS` of the date `d` (local time), as the slug of a project chat has it. */
const stamp = (d) => { const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
/** A session id: the name of a transcript file. */
const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Tells if `id` has the form of a Claude session id. */
export const isSessionId = (id) => typeof id === 'string' && SESSION_RE.test(id);

/** Gives the text of a user or assistant message `m` (a string, or the text parts of a content list joined). */
function textOf(m) {
  const c = m && m.content;
  if (typeof c === 'string') return c;
  return Array.isArray(c) ? c.filter((p) => p && p.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n') : '';
}

/**
 * Gives the request of a first lead message `text`: the text after the lead intro. The intro is one block of single
 * lines, and the dashboard puts one empty line between the intro and the request (chat-actions.mjs). A message with no
 * intro gives the whole text. Example: 'You are the lead chat of the project acme …\nEnd each turn …\n\nPlan #41' → 'Plan #41'.
 */
export function leadRequest(text) {
  const t = String(text || '');
  if (!t.startsWith(INTRO_START)) return t.trim();
  const i = t.indexOf('\n\n');
  return i < 0 ? '' : t.slice(i + 2).trim();
}

/** Gives the first line of `t` that has text, cut to LH_TEXT_MAX characters, or ''. */
export const firstLine = (t) => (String(t || '').split('\n').find((l) => l.trim()) || '').trim().slice(0, LH_TEXT_MAX);

/** Gives the JSON objects of the full lines of `text`; `cutStart` drops the first line (a line cut by the read). */
function lines(text, cutStart) {
  const ls = text.split('\n');
  if (cutStart) ls.shift();
  const out = [];
  for (const l of ls) { if (!l) continue; try { out.push(JSON.parse(l)); } catch {} }
  return out;
}

/**
 * Gives the facts of the transcript lines `head` (from the start) and `tail` (from the end): `{ startedAt, request, reply }`.
 * `request` is the first line of the first user text that is not a tool result or a task notification, with the lead
 * intro taken out; `reply` is the first line of the last assistant text. A missing part is ''; startedAt is null.
 */
export function sessionFacts(head, tail) {
  let startedAt = null, request = '', reply = '';
  for (const j of head) {
    if (!startedAt && j && typeof j.timestamp === 'string') startedAt = j.timestamp;
    if (request || !j || j.type !== 'user' || !j.message) continue;
    const t = textOf(j.message);
    if (!t.trim() || t.startsWith('<task-notification>')) continue;
    request = firstLine(leadRequest(t));
  }
  for (let i = tail.length - 1; i >= 0 && !reply; i--) {
    const j = tail[i];
    if (j && j.type === 'assistant' && j.message) reply = firstLine(textOf(j.message));
  }
  return { startedAt, request, reply };
}

/** Reads `len` bytes of the open file `fd` from `pos` as text. */
function readPart(fd, pos, len) {
  const buf = Buffer.alloc(len);
  const n = readSync(fd, buf, 0, len, pos);
  return buf.subarray(0, n).toString('utf8');
}

/** The facts of each transcript, by its path: `{ size, mtimeMs, facts }`. A changed file is read again. */
const cache = new Map();

/**
 * Gives the facts of the transcript `file`: `{ startedAt, endedAt, request, reply }` (`endedAt`: the last write), or null
 * when the file is missing. It reads LH_HEAD bytes from the start and LH_TAIL bytes from the end.
 */
export function transcriptFacts(file) {
  let st;
  try { st = statSync(file); } catch { return null; }
  const c = cache.get(file);
  if (c && c.size === st.size && c.mtimeMs === st.mtimeMs) return c.facts;
  let fd;
  try {
    fd = openSync(file, 'r');
    const head = readPart(fd, 0, Math.min(LH_HEAD, st.size));
    const from = Math.max(0, st.size - LH_TAIL);
    const tail = from === 0 ? head : readPart(fd, from, st.size - from);
    const facts = { ...sessionFacts(lines(head, false), lines(tail, from > 0)), endedAt: st.mtime.toISOString() };
    cache.set(file, { size: st.size, mtimeMs: st.mtimeMs, facts });
    return facts;
  } catch { return null; } finally { if (fd !== undefined) try { closeSync(fd); } catch {} }
}

/**
 * Makes the lead history functions. deps: `LEAD_SLUGS` (the lead slots), `allProjects()`, `leadChatProj(name)` (the lead chat project of a project),
 * `loadChat(proj, slug)`, `chatFile(proj, slug)`, `transcriptDirFor(root)`, `projByName(name)`, `PROJECT_CHAT` (the
 * slug form of a project chat).
 */
export function makeLeadHistory(deps) {
  /**
   * Gives every past lead session of the projects of `group`, newest first: `{ project, lead, session, startedAt,
   * endedAt, request, reply, missing }`. `missing` is true when the transcript is gone (the row cannot open).
   */
  const list = (group) => {
    const rows = [];
    for (const p of deps.allProjects().filter((x) => x.group === group)) {
      const lp = deps.leadChatProj(p.name);
      if (!lp) continue;
      const dir = deps.transcriptDirFor(p.root);
      for (const lead of deps.LEAD_SLUGS) {
        const own = deps.loadChat(lp, lead).own;
        for (const session of Array.isArray(own) ? own : []) {
          if (!isSessionId(session)) continue;
          const f = transcriptFacts(path.join(dir, session + '.jsonl'));
          rows.push({ project: p.name, lead, session, ...(f || { startedAt: null, endedAt: null, request: '', reply: '' }), missing: !f });
        }
      }
    }
    const at = (r) => r.endedAt || r.startedAt || '';
    return rows.sort((x, y) => (at(x) < at(y) ? 1 : at(x) > at(y) ? -1 : 0));
  };

  /**
   * Opens the past lead session `session` of the project `project` as a project chat (docs/plans-dashboard.md, Lead
   * history): a chat of kind `ask` whose current session is the lead session, with `fork` on, so the first message
   * continues a copy and the lead session stays as it was. A second open of the same session gives the chat made
   * before. Gives `{ code, body }`: 200 `{ ok: true, slug }`, 400 for a bad project or session, 404 when the session
   * is not a session of a lead slot of the project or its transcript is gone.
   */
  const open = (project, session) => {
    const proj = typeof project === 'string' ? deps.projByName(project) : null;
    if (!proj || !proj.group || !isSessionId(session)) return { code: 400, body: { error: 'bad request' } };
    const lp = deps.leadChatProj(proj.name);
    const lead = lp && deps.LEAD_SLUGS.find((s) => (deps.loadChat(lp, s).own || []).includes(session));
    if (!lead) return { code: 404, body: { error: 'not a lead session of ' + proj.name } };
    const f = transcriptFacts(path.join(deps.transcriptDirFor(proj.root), session + '.jsonl'));
    if (!f) return { code: 404, body: { error: 'the transcript of this session is gone' } };
    // the chat made by an earlier open of this session
    let names = [];
    try { names = readdirSync(path.dirname(deps.chatFile(proj, 'x'))); } catch {}
    for (const n of names) {
      const slug = n.endsWith('.json') ? n.slice(0, -5) : '';
      if (!deps.PROJECT_CHAT.test(slug)) continue;
      const a = deps.loadChat(proj, slug);
      if (a.fromLead && a.fromLead.session === session) return { code: 200, body: { ok: true, slug } };
    }
    const title = (lead + ': ' + (f.request || 'lead session ' + session.slice(0, 8))).slice(0, 80);
    const file = deps.chatFile(proj, 'chat-' + stamp(new Date()));
    const slug = path.basename(file, '.json');
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      // aiTitle: the title is known, so the summary model makes none
      writeFileSync(file, JSON.stringify({ root: true, current: { id: session, base: session, copy: false }, fork: true, chat: 'ask',
        title, aiTitle: title, createdAt: new Date().toISOString(), fromLead: { lead, session } }, null, 2), { flag: 'wx' });
    } catch (e) {
      if (e && e.code === 'EEXIST') return { code: 200, body: { ok: false, output: 'A chat with this name exists. Try again in one second.' } };
      return { code: 500, body: { error: 'cannot write the chat file (' + ((e && e.code) || 'error') + ')' } };
    }
    return { code: 200, body: { ok: true, slug } };
  };
  return { list, open };
}
