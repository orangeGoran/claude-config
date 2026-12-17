import { readFileSync, readdirSync, mkdirSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { CHAT_LEDGER, defaultProjectsDir, expandHome, localDay } from './ledger.mjs';
import { claudeDir } from '../../core/env.mjs';

// ---------- the chat backfill: the chat turns before the chat usage log, from the session transcripts ----------

/** Gives the transcript folder of a working folder `cwd` (the folder name rule of claude, transcriptDirFor() in server.mjs). */
export const transcriptDir = (projectsDir, cwd) => path.join(projectsDir, String(cwd).replace(/[^a-zA-Z0-9]/g, '-'));

// a user line that the owner or the dashboard typed (a prompt), not a tool result and not a meta line
const isPrompt = (o) => o.type === 'user' && !o.isMeta && !o.isSidechain && (typeof o.message?.content === 'string'
  || (Array.isArray(o.message?.content) && o.message.content.some((b) => b && b.type === 'text')));
// the JSON lines of a file; a missing file gives []
const readLines = (file) => {
  const out = [];
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.split('\n')) { if (!raw.startsWith('{')) continue; try { out.push(JSON.parse(raw)); } catch {} }
  return out;
};
const msgTokens = (u) => {
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) };
};

/**
 * Reads the assistant messages of one session: its main transcript `<dir>/<session>.jsonl` and its subagent transcripts
 * `<dir>/<session>/subagents/agent-*.jsonl`. Gives `{ messages: [{ id, at, tokens }], prompts: [ms] }`: one message per
 * message id (the tokens of its last line, as claude writes one line per content block; the time of its first line), and
 * the times of the prompts of the main transcript, oldest first. A message id in `seen` is skipped (a fork or a copy
 * repeats the messages of its base session); the ids of this session are added to `seen`.
 */
export function sessionMessages(dir, session, seen = new Set()) {
  const prompts = [], by = new Map();
  const files = [path.join(dir, session + '.jsonl')];
  try { for (const n of readdirSync(path.join(dir, session, 'subagents')).sort()) if (/^agent-.*\.jsonl$/.test(n)) files.push(path.join(dir, session, 'subagents', n)); } catch {}
  files.forEach((f, i) => {
    for (const o of readLines(f)) {
      const t = Date.parse(o.timestamp);
      if (Number.isNaN(t)) continue;
      if (i === 0 && isPrompt(o)) prompts.push(t);
      if (o.type !== 'assistant' || !o.message?.usage || typeof o.message.id !== 'string' || seen.has(o.message.id)) continue;
      const prev = by.get(o.message.id);
      by.set(o.message.id, { id: o.message.id, at: prev ? prev.at : t, tokens: msgTokens(o.message.usage) });
    }
  });
  for (const id of by.keys()) seen.add(id);
  return { messages: [...by.values()], prompts: prompts.sort((a, b) => a - b) };
}

/**
 * Gives the chats that the backfill can read exactly: `[{ project, group, kind, slug, dir, sessions }]`. A conductor of
 * each group of the registry (`sessions: null`: every transcript of its folder, which holds only conductor sessions), and
 * each project chat (`chat-*` in `<central>/state/<project>/ask`, kind 'planning' for a "New plan" chat, else 'project')
 * with the sessions that its record names (`own`, `current`, `copies`). Plan chats and lead chats are left out: a plan chat
 * shares the sessions of its pipeline run, and a lead chat's record does not keep its older sessions.
 * A missing registry gives []; a registry that is not JSON throws.
 */
export function backfillSources({ regFile = path.join(claudeDir(), 'pipeline-projects.json'),
  central = path.dirname(CHAT_LEDGER), projectsDir = defaultProjectsDir() } = {}) {
  let text;
  try { text = readFileSync(regFile, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const reg = JSON.parse(text);
  const list = (reg && Array.isArray(reg.projects) ? reg.projects : []).filter((p) => p && p.name && p.root);
  const out = [];
  for (const g of [...new Set(list.map((p) => p.group).filter(Boolean))].sort())
    out.push({ project: null, group: g, kind: 'conductor', slug: 'conductor', dir: transcriptDir(projectsDir, path.join(central, 'groups', g)), sessions: null });
  for (const p of list) {
    const askDir = path.join(central, 'state', p.name, 'ask');
    let names = [];
    try { names = readdirSync(askDir).filter((n) => /^chat-\d{8}-\d{6}\.json$/.test(n)).sort(); } catch {}
    for (const n of names) {
      let a;
      try { a = JSON.parse(readFileSync(path.join(askDir, n), 'utf8')); } catch { continue; }
      if (!a || (a.chat !== 'ask' && a.chat !== 'plan')) continue;
      const sessions = [...new Set([...(a.own || []), a.current?.id, a.current?.base, ...(a.copies || [])].filter((s) => typeof s === 'string' && s))];
      if (!sessions.length) continue;
      out.push({ project: p.name, group: p.group || null, kind: a.chat === 'plan' ? 'planning' : 'project', slug: n.slice(0, -5),
        dir: transcriptDir(projectsDir, expandHome(String(p.root))), sessions });
    }
  }
  return out;
}

/**
 * Adds the chat turns from before the chat usage log to the log `file`, from the session transcripts of `sources`
 * (backfillSources()). Only the tokens: a transcript has no cost per message, so the lines have `cost: null`. One line per
 * session and local day, with `backfill: true` and the key `bf:<session>:<day>`; a key that the log has is not written
 * again, so a second call adds nothing. A message counts when it is before the cut of its session: for a session that
 * the log already has, the last prompt before its first line (the relay sends the last turn again at a restart, and that
 * turn is in the log); else the first line of the log (`now` when the log is empty). A session that two sources name
 * counts once. Gives `{ lines, sessions, tokens }`: the lines written (with `dryRun`: the lines it would write).
 */
export function backfillChats({ sources, file = CHAT_LEDGER, now = Date.now(), dryRun = false }) {
  const all = readLines(file), keys = new Set(all.map((o) => o && o.key).filter(Boolean));
  const first = new Map();
  let start = now;
  for (const o of all) {
    if (!o || o.v !== 1 || o.backfill) continue;
    const t = Date.parse(o.at);
    if (Number.isNaN(t)) continue;
    start = Math.min(start, t);
    if (o.session && !(first.get(o.session) <= t)) first.set(o.session, t);
  }
  const seen = new Set(), done = new Set(), out = { lines: 0, sessions: 0, tokens: 0 };
  for (const src of sources) {
    let sessions = src.sessions;
    if (!sessions) { try { sessions = readdirSync(src.dir).filter((n) => n.endsWith('.jsonl')).map((n) => n.slice(0, -6)).sort(); } catch { sessions = []; } }
    for (const session of sessions) {
      if (done.has(session)) continue;
      done.add(session);
      const { messages, prompts } = sessionMessages(src.dir, session, seen);
      const f = first.get(session);
      const cut = f === undefined ? start : (prompts.filter((t) => t <= f).at(-1) ?? f);
      const days = new Map();
      const turnsOn = (day) => prompts.filter((t) => t < cut && localDay(t) === day).length;
      for (const m of messages) {
        if (m.at >= cut) continue;
        const day = localDay(m.at);
        const d = days.get(day) || { at: m.at, tokens: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 } };
        d.at = Math.min(d.at, m.at);
        for (const k of Object.keys(d.tokens)) d.tokens[k] += m.tokens[k];
        days.set(day, d);
      }
      let wrote = false;
      for (const [day, d] of days) {
        const line = { v: 1, at: new Date(d.at).toISOString(), key: 'bf:' + session + ':' + day, project: src.project, group: src.group,
          kind: src.kind, slug: src.slug, session, turns: Math.max(1, turnsOn(day)), cost: null, tokens: d.tokens, backfill: true };
        if (keys.has(line.key)) continue;
        if (!dryRun) { mkdirSync(path.dirname(file), { recursive: true }); appendFileSync(file, JSON.stringify(line) + '\n'); }
        keys.add(line.key);
        wrote = true;
        out.lines++;
        out.tokens += d.tokens.input + d.tokens.cacheWrite + d.tokens.cacheRead + d.tokens.output;
      }
      if (wrote) out.sessions++;
    }
  }
  return out;
}

