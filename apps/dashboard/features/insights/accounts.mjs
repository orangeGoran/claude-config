// The Claude account of each part of the usage: a timeline per session from the `session-owner` lines of
// the session transcripts (`{"type":"session-owner","accountUuid":…}`), the split of a pipeline run per account,
// and the session cache of the chat sessions (~/.claude/pipeline-dashboard/session-accounts.json).
// Guide: docs/plans-dashboard.md, "Insights run log" and "Chat usage log".
import {
  readFileSync, readdirSync, statSync, writeFileSync, renameSync, unlinkSync, mkdirSync, openSync, readSync, closeSync,
} from 'node:fs';
import path from 'node:path';
import { claudeDir } from '../../core/env.mjs';
import { weightOf } from '../../../../.claude/scripts/run-usage.mjs';

/** The path of the session cache file. */
export const SESSION_ACCOUNTS = path.join(claudeDir(), 'pipeline-dashboard', 'session-accounts.json');

// a session with no transcript is looked up again after this time (the FAILED_RETRY_MS value of ledger.mjs)
const MISSING_RETRY_MS = 10 * 60 * 1000;
// the least byte budget of one syncSessionAccounts() call, so the cache goes on while the run upgrade takes the rest
const MIN_BUDGET = 8e6;
// the size of one read of a transcript
const PIECE = 1024 * 1024;
const UNITS = 10000;

const tsOf = (o) => {
  if (typeof o?.timestamp !== 'string') return null;
  const t = Date.parse(o.timestamp);
  return Number.isNaN(t) ? null : t;
};
const newState = () => ({ segs: [], current: null, pending: null, lastTs: null });

// applies one parsed transcript line to a timeline state (changes `st`)
const stepLine = (st, o) => {
  if (o?.type === 'session-owner' && typeof o.accountUuid === 'string' && o.accountUuid) {
    st.current = o.accountUuid;
    const last = st.segs.at(-1);
    // a switch waits for the next line with a time stamp; a switch back before it cancels it
    st.pending = last && last.account === o.accountUuid ? null : o.accountUuid;
  }
  const t = tsOf(o);
  if (t === null) return;
  if (st.pending !== null) {
    st.segs.push({ account: st.pending, from: st.segs.length ? t : null });
    st.pending = null;
  } else if (!st.segs.length) {
    // a line with a time stamp before the first session-owner line: that part has no known account
    st.segs.push({ account: null, from: null });
  }
  st.lastTs = st.lastTs === null ? t : Math.max(st.lastTs, t);
};

const parseLine = (raw) => {
  const t = raw.trim();
  if (!t.startsWith('{')) return null;
  try { return JSON.parse(t); } catch { return null; }
};

/**
 * Reads the text of a session transcript (or the next part of it) and gives the new timeline state
 * `{ segs: [{ account, from }], current, pending, lastTs }`. A `session-owner` line sets `current`; when its account
 * differs from the account of the last segment, the switch waits in `pending` until the next line with a `timestamp`,
 * and the new segment starts at that time. The first segment starts at null (the session start). A line with a time
 * stamp before the first `session-owner` line gives a first segment `{ account: null, from: null }`. `lastTs` is the
 * last time stamp read (ms). Give the state of the last read as `state` to go on from it.
 */
export function sessionTimeline(text, state = null) {
  const st = state ? { ...newState(), ...state, segs: [...(state.segs || [])] } : newState();
  for (const raw of String(text ?? '').split('\n')) {
    const o = parseLine(raw);
    if (o) stepLine(st, o);
  }
  return st;
}

/** Gives the account at the time `t` (ms): the account of the last segment whose `from` is null or ≤ t; no segment gives null. */
export function accountAt(segs, t) {
  let acc = null;
  for (const s of segs || []) if (s.from === null || s.from <= t) acc = s.account;
  return acc;
}

/**
 * Gives the account of one chat usage line `line` from the cache entry `entry` of its session (`{ state: { segs }, covered }`).
 * No entry gives null. A turn line counts for the account at its `at` time, or null when `at` is after `covered`. A backfill
 * line (one session and one local day) counts for the account at its `at` time when no segment starts inside that local
 * day, else null; it is null too when the end of its day (the next local 00:00) is after `covered`.
 */
export function chatAccount(entry, line) {
  if (!entry || !line) return null;
  const at = Date.parse(line.at);
  const covered = typeof entry.covered === 'number' ? entry.covered : null;
  if (Number.isNaN(at) || covered === null) return null;
  const segs = entry.state?.segs || [];
  if (!line.backfill) return at > covered ? null : accountAt(segs, at);
  const d = new Date(at);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  if (end > covered) return null;
  if (segs.some((s) => s.from !== null && s.from >= start && s.from < end)) return null;
  return accountAt(segs, at);
}

/**
 * Lists the session transcripts below `projectsDir`: each folder is listed once. Gives a Map of session id → the folders
 * that hold `<session id>.jsonl`. A missing `projectsDir` gives an empty Map; a `projectsDir` that cannot be read throws,
 * so a run is not saved as Unknown when its transcripts are there. When one folder in it cannot be read, the Map has
 * `unread: true`: a session that is not in the Map can have its transcript in that folder.
 */
export function sessionIndex(projectsDir) {
  const index = new Map();
  let dirs;
  try { dirs = readdirSync(projectsDir, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return index; throw e; }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const dir = path.join(projectsDir, d.name);
    let names;
    try { names = readdirSync(dir); } catch (e) { if (e.code !== 'ENOENT') index.unread = true; continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl')) continue;
      const sid = n.slice(0, -'.jsonl'.length);
      const list = index.get(sid);
      if (list) list.push(dir); else index.set(sid, [dir]);
    }
  }
  return index;
}

/** Gives a Map of session id → `<folder>/<session id>.jsonl` for the ids of `sids` that `index` has. When two folders have the file, the larger file wins. A file whose size cannot be read counts as size 0, so its reader gets the error; a file that is gone is left out. */
export function sessionFiles(sids, index) {
  const out = new Map();
  for (const sid of sids) {
    const dirs = index?.get(sid);
    if (!dirs || !dirs.length) continue;
    let best = null, bestSize = -1;
    for (const dir of dirs) {
      const f = path.join(dir, sid + '.jsonl');
      let size = -1;
      try { size = statSync(f).size; } catch (e) { if (e.code !== 'ENOENT') size = 0; }
      if (size > bestSize) { best = f; bestSize = size; }
    }
    if (best) out.set(sid, best);
  }
  return out;
}

const idOrder = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

// splits UNITS in whole units over the values of `parts` (Map account → value): the floor of each exact part, the rest
// to the largest part (equal largest parts: the first account id in sort order, null last)
const toUnits = (parts) => {
  const total = [...parts.values()].reduce((a, b) => a + b, 0);
  const out = new Map();
  if (!(total > 0)) return out;
  let used = 0, big = null;
  for (const [acc, v] of parts) {
    const u = Math.floor((v / total) * UNITS);
    out.set(acc, u);
    used += u;
    if (big === null || v > parts.get(big.acc) || (v === parts.get(big.acc) && idOrder(acc, big.acc) < 0)) big = { acc };
  }
  out.set(big.acc, out.get(big.acc) + (UNITS - used));
  return out;
};

const plainTokens = (u) => (u.input || 0) + (u.cacheWrite || 0) + (u.cacheRead || 0) + (u.output || 0);

/**
 * Splits one pipeline run over the Claude accounts. `parsed` is the parseLog() result of the run log, `index` a
 * sessionIndex(). Each assistant message of the log counts once (its last event) and gets the account of its line in
 * its session transcript. `share` weighs a message with weightOf() (for the cost), `tokenShare` with its plain token
 * count (for the tokens). A message that the transcript does not have, and a session with no transcript, count for
 * the account null (Unknown). Gives `{ accounts: [{ account, share, tokenShare }], bytes }` (largest share first; the
 * units of each split add up to 10000; `bytes` the transcript bytes read), or `{ retry: true, bytes }` when a
 * transcript exists but cannot be read, or is not found while a folder of the index could not be read. No weight at all gives `[{ account: null, share: 1, tokenShare: 1 }]`.
 */
export async function runAccounts(parsed, index, { readFile = readFileSync } = {}) {
  const msgs = new Map();   // message id → { sid, w, tok }
  let anon = 0;
  for (const ev of parsed?.events || []) {
    if (ev.kind !== 'line' || ev.type !== 'assistant' || !ev.usage) continue;
    msgs.set(ev.msgId || '\u0000' + anon++, { sid: ev.sid, w: weightOf(ev.usage), tok: plainTokens(ev.usage), id: ev.msgId });
  }
  const bySid = new Map();
  for (const m of msgs.values()) {
    if (!bySid.has(m.sid)) bySid.set(m.sid, new Map());
    if (m.id) bySid.get(m.sid).set(m.id, null);
  }
  const files = sessionFiles([...bySid.keys()], index);
  let bytes = 0;
  for (const [sid, ids] of bySid) {
    const file = files.get(sid);
    if (!ids.size) continue;
    if (!file) {
      if (index?.unread) return { retry: true, bytes };
      continue;
    }
    await new Promise((r) => setImmediate(r));
    let text;
    try { text = readFile(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') continue;
      return { retry: true, bytes };
    }
    bytes += Buffer.byteLength(text);
    const st = newState();
    for (const raw of String(text).split('\n')) {
      const o = parseLine(raw);
      if (!o) continue;
      stepLine(st, o);
      const id = o.type === 'assistant' ? o.message?.id : null;
      if (typeof id === 'string' && ids.has(id) && !ids.get(id)?.seen) ids.set(id, { seen: true, account: st.segs.at(-1)?.account ?? null });
    }
  }
  const w = new Map(), tok = new Map();
  for (const m of msgs.values()) {
    const hit = m.id ? bySid.get(m.sid).get(m.id) : null;
    const acc = hit ? hit.account : null;
    w.set(acc, (w.get(acc) || 0) + m.w);
    tok.set(acc, (tok.get(acc) || 0) + m.tok);
  }
  const su = toUnits(w), tu = toUnits(tok);
  if (!su.size && !tu.size) return { accounts: [{ account: null, share: 1, tokenShare: 1 }], bytes };
  const accounts = [];
  for (const acc of new Set([...su.keys(), ...tu.keys()])) {
    const s = su.get(acc) || 0, t = tu.get(acc) || 0;
    if (s || t) accounts.push({ account: acc, share: s / UNITS, tokenShare: t / UNITS });
  }
  accounts.sort((a, b) => b.share - a.share || b.tokenShare - a.tokenShare || idOrder(a.account, b.account));
  return { accounts, bytes };
}

const emptyCache = () => ({ v: 1, sessions: {}, missing: {} });

// the cache of a file text; a bad text gives an empty cache
const parseCache = (text) => {
  try {
    const o = JSON.parse(text);
    if (!o || o.v !== 1 || !o.sessions || typeof o.sessions !== 'object') return emptyCache();
    return { v: 1, sessions: o.sessions, missing: o.missing && typeof o.missing === 'object' ? o.missing : {} };
  } catch { return emptyCache(); }
};

// the cache that a sync changes and saves: only a missing file is empty. A file that cannot be read now throws, or the
// save drops the timelines of the sessions whose transcripts are gone
const loadCache = (file) => {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return emptyCache(); throw e; }
  return parseCache(text);
};

/**
 * Reads the session cache: `{ v: 1, sessions: { [sid]: { file, size, offset, state, covered, readAt } }, missing: { [sid]: at } }`
 * (times in ms). A missing or bad file, or a file that cannot be read, gives an empty cache: use it only to read.
 */
export function readSessionAccounts(file = SESSION_ACCOUNTS) {
  try { return loadCache(file); } catch { return emptyCache(); }
}

// the session ids of the chat usage log, read again only when its size or change time changes
let chatSids = { stamp: null, sids: [] };
const chatSessions = (chatFile) => {
  let st;
  try { st = statSync(chatFile); } catch { return []; }
  const stamp = chatFile + ':' + st.size + ':' + st.mtimeMs;
  if (chatSids.stamp === stamp) return chatSids.sids;
  let text = '';
  try { text = readFileSync(chatFile, 'utf8'); } catch { return []; }
  const set = new Set();
  for (const raw of text.split('\n')) {
    const o = parseLine(raw);
    if (o && typeof o.session === 'string' && o.session) set.add(o.session);
  }
  chatSids = { stamp, sids: [...set] };
  return chatSids.sids;
};

// reads `len` bytes of `fd` at `pos`
const readAt = (fd, pos, len) => {
  const buf = Buffer.alloc(len);
  const n = readSync(fd, buf, 0, len, pos);
  return n < len ? buf.subarray(0, n) : buf;
};

/**
 * Brings the session cache `file` up to date for the sessions of the chat usage log `chatFile`. A session that is not in
 * the cache is looked up in `projectsDir` (through `index`, else one sessionIndex() when a lookup is needed); a session
 * with no transcript goes into `missing` and is looked up again after 10 minutes (a cached one keeps its segments). The
 * cached sessions are read oldest `readAt` first: a file that grew is read from its offset in pieces cut at line ends,
 * a shorter file is read again from 0, and an unchanged, fully read file with no pending switch moves `covered` to `now`.
 * After a read, `covered` is `now` when the whole file is read and no switch waits, else the last time stamp read.
 * One call reads at most `Math.max(maxBytes, 8e6)` bytes; the next call goes on. It saves only when the cache changed:
 * a temp file, `beforeWrite()`, then a rename (an error removes the temp file and goes up). A cache file that exists but
 * cannot be read throws, and the file stays as it is. With `dryRun` it writes nothing. Gives `{ read, sessions, deferred }` (bytes read, sessions read, sessions left for the next call).
 */
export async function syncSessionAccounts({
  chatFile, file = SESSION_ACCOUNTS, projectsDir, index = null, maxBytes = 0, now = Date.now(), dryRun = false, beforeWrite = () => {},
}) {
  const cache = loadCache(file);
  let changed = false;
  const out = { read: 0, sessions: 0, deferred: 0 };
  // the lookup: new sessions, and cached ones whose file is gone, once their missing time is old enough
  const want = chatSessions(chatFile).filter((sid) => {
    const m = cache.missing[sid];
    if (m != null && now - m <= MISSING_RETRY_MS) return false;
    return !cache.sessions[sid] || m != null;
  });
  if (want.length) {
    index ??= sessionIndex(projectsDir);
    const found = sessionFiles(want, index);
    for (const sid of want) {
      const f = found.get(sid), e = cache.sessions[sid];
      if (!f) { cache.missing[sid] = now; changed = true; continue; }
      delete cache.missing[sid];
      if (!e) cache.sessions[sid] = { file: f, size: 0, offset: 0, state: null, covered: null, readAt: 0 };
      else if (e.file !== f) Object.assign(e, { file: f, size: 0, offset: 0, state: null });
      changed = true;
    }
  }
  const budget = Math.max(Number(maxBytes) || 0, MIN_BUDGET);
  const order = Object.entries(cache.sessions).filter(([sid]) => cache.missing[sid] == null)
    .sort((a, b) => (a[1].readAt || 0) - (b[1].readAt || 0));
  for (const [sid, e] of order) {
    let size;
    try { size = statSync(e.file).size; } catch (err) {
      if (err.code === 'ENOENT') { cache.missing[sid] = now; changed = true; }
      continue;
    }
    if (size === e.offset && !e.state?.pending) {
      if (e.covered !== now) { e.covered = now; changed = true; }
      continue;
    }
    if (size === e.offset) continue;   // a switch waits for its time stamp line
    if (out.read >= budget) { out.deferred++; continue; }
    if (size < e.offset) { e.offset = 0; e.state = null; changed = true; }
    let fd;
    try { fd = openSync(e.file, 'r'); } catch (err) {
      if (err.code === 'ENOENT') { cache.missing[sid] = now; changed = true; }
      continue;
    }
    let st = e.state;
    try {
      while (e.offset < size && out.read < budget) {
        await new Promise((r) => setImmediate(r));
        let buf = readAt(fd, e.offset, Math.min(size - e.offset, PIECE, Math.max(1, budget - out.read)));
        let cut = buf.lastIndexOf(0x0a);
        // a line longer than the piece: read on up to its line end, and join the pieces once
        if (cut < 0) {
          const parts = [buf];
          let len = buf.length;
          while (cut < 0 && e.offset + len < size) {
            await new Promise((r) => setImmediate(r));
            const more = readAt(fd, e.offset + len, Math.min(size - e.offset - len, PIECE));
            if (!more.length) break;
            const at = more.indexOf(0x0a);
            parts.push(at < 0 ? more : more.subarray(0, at + 1));
            len += parts.at(-1).length;
            if (at >= 0) cut = len - 1;
          }
          if (cut < 0) break;   // a half-written last line: the next call reads it
          buf = Buffer.concat(parts);
        }
        st = sessionTimeline(buf.subarray(0, cut + 1).toString('utf8'), st);
        e.offset += cut + 1;
        out.read += cut + 1;
      }
    } finally { closeSync(fd); }
    const covered = e.offset === size && !st?.pending ? now : (st?.lastTs ?? null);
    if (e.offset < size) out.deferred++;
    // nothing new read (only a half-written line) and the same cover: the cache does not change
    if (st === e.state && covered === e.covered && e.size === size) continue;
    e.state = st;
    e.size = size;
    e.readAt = now;
    e.covered = covered;
    out.sessions++;
    changed = true;
  }
  if (changed && !dryRun) {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    try {
      writeFileSync(tmp, JSON.stringify(cache));
      beforeWrite();
      renameSync(tmp, file);
    } catch (err) {
      try { unlinkSync(tmp); } catch {}
      throw err;
    }
  }
  return out;
}
