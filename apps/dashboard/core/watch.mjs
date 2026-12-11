// Pure helpers of the dashboard's event watcher (server.mjs, section "event watcher").
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Waits for and the event watcher".

const WAITS_RE = /^\s*[-*]\s*\*\*Waits for\*\*:\s*(.+?)\s*$/;
const PR_RE = /^(\S+) PR #(\d{1,7}) merged$/;
const PLAN_RE = /^(\S+) plan ([A-Za-z0-9_-][A-Za-z0-9._-]*) merged$/;
const SUB_RE = /^submodule (\S+) contains ([0-9a-f]{7,40})$/;
const FENCE_RE = /^\s*(```|~~~)/;

/**
 * Reads the `- **Waits for**: <condition>` lines of a plan header.
 * The header is the text before the first line that starts with `## `. Lines inside ``` or ~~~ fences do
 * not count; only a line with the mark that opened a fence closes it (as `fenceAfter()` of plan-tree.mjs).
 * Returns null when the header has no such line. Else returns one object per line:
 * `{ kind: 'pr', project, number, text }`, `{ kind: 'plan', project, slug, text }`,
 * `{ kind: 'submodule', path, sha, text }`, or `{ kind: 'bad', text }` for a condition it cannot read.
 */
export function parseWaitsFor(content) {
  const out = [];
  let fence = '';
  for (const line of String(content || '').split('\n')) {
    const f = line.match(FENCE_RE);
    if (f) { if (!fence) fence = f[1]; else if (fence === f[1]) fence = ''; continue; }
    if (fence) continue;   // a `## ` line inside an example block does not end the header
    if (line.startsWith('## ')) break;
    const m = line.match(WAITS_RE);
    if (!m) continue;
    const text = m[1].replace(/`/g, '').trim();
    let c;
    if ((c = text.match(PR_RE))) out.push({ kind: 'pr', project: c[1], number: +c[2], text });
    else if ((c = text.match(PLAN_RE)) && !c[2].includes('..')) out.push({ kind: 'plan', project: c[1], slug: c[2], text });
    else if ((c = text.match(SUB_RE)) && !c[1].includes('..') && !/^[/-]/.test(c[1]))
      out.push({ kind: 'submodule', path: c[1], sha: c[2], text });
    else out.push({ kind: 'bad', text });
  }
  return out.length ? out : null;
}

/**
 * Writes the PR rows of one watcher tick over the saved PR map.
 * Returns a copy of `prev` (or `{}`) where each row's number holds `{ state }`.
 * Numbers that are not in `rows` stay, so a PR that merges much later still makes one event only.
 */
export function prMap(rows, prev) {
  const out = { ...(prev || {}) };
  for (const r of rows || []) out[r.number] = { state: r.state };
  return out;
}

/**
 * Compares the saved PR map with this tick's rows and returns the PR events.
 * `prev === null` (the first tick of a project) gives no events.
 * A new number gives `pr-opened` (OPEN, created after `since`), `pr-merged` (MERGED, merged after `since`)
 * or `pr-closed` (CLOSED, closed after `since`).
 * A known number gives `pr-merged` or `pr-closed` when its state changed to MERGED or CLOSED.
 * Each event takes `number`, `title`, `url`, `branch` (head) and `base` from its row.
 */
export function prEvents(prev, rows, since) {
  if (prev == null) return [];
  const sinceMs = Date.parse(since);
  const after = (t) => !!t && Date.parse(t) > sinceMs;
  const out = [];
  for (const r of rows || []) {
    const old = prev[r.number];
    let type = null;
    if (!old) {
      if (r.state === 'OPEN' && after(r.createdAt)) type = 'pr-opened';
      else if (r.state === 'MERGED' && after(r.mergedAt)) type = 'pr-merged';
      else if (r.state === 'CLOSED' && after(r.closedAt)) type = 'pr-closed';
    } else if (old.state !== r.state) {
      if (r.state === 'MERGED') type = 'pr-merged';
      else if (r.state === 'CLOSED') type = 'pr-closed';
    }
    if (type) out.push({ type, number: r.number, title: r.title, url: r.url, branch: r.headRefName, base: r.baseRefName });
  }
  return out;
}

/**
 * Compares the saved run outcomes with the new ones and returns a `run-outcome` event
 * for each slug whose `outcome` or `status` changed. `prev === null` gives no events.
 * A slug that is new in `next` counts as changed from null.
 */
export function outcomeEvents(prev, next) {
  if (prev == null) return [];
  const out = [];
  for (const [slug, n] of Object.entries(next || {})) {
    const p = prev[slug];
    if (p && p.outcome === n.outcome && p.status === n.status) continue;
    out.push({ type: 'run-outcome', slug, outcome: n.outcome, status: n.status, previous: p ? p.outcome : null });
  }
  return out;
}

/**
 * Adds to each `run-outcome` event of `events` that leaves `running` the issues that its run opened and that no
 * earlier event named: `tickets: [<owner/repo#n>]`. `opened` maps each slug with a run now to its refs (openedTickets()
 * of its run report); `seen` maps each slug to the refs that an event named already, or is null on the first tick: then
 * every ref counts as seen and no event gets tickets, so an old run does not send its tickets again. Gives
 * `{ events, seen }`; the new `seen` keeps only the slugs of `opened`. Example: opened `{ a: ['x/y#1'] }`, seen `{}`,
 * an event a: running → needs-you → that event gets `tickets: ['x/y#1']`, and seen becomes `{ a: ['x/y#1'] }`.
 */
export function runTicketEvents(events, opened, seen) {
  const now = opened || {};
  if (seen == null) return { events, seen: Object.fromEntries(Object.entries(now).map(([s, r]) => [s, [...r]])) };
  const next = Object.fromEntries(Object.keys(now).map((s) => [s, [...(seen[s] || [])]]));
  const out = events.map((e) => {
    if (e.type !== 'run-outcome' || e.outcome === 'running' || !next[e.slug]) return e;
    const fresh = now[e.slug].filter((r) => !next[e.slug].includes(r));
    if (!fresh.length) return e;
    next[e.slug].push(...fresh);
    return { ...e, tickets: fresh };
  });
  return { events: out, seen: next };
}

/**
 * Counts the plans of a project that run now: live, starting, or with a fresh `running` report.
 * A report counts only when it is newer than `staleMs` and its status does not start with CLEANED or unknown.
 */
export function runningCount(plans, now, staleMs) {
  return (plans || []).filter((p) => p.live === true
    || (p.launch && p.launch.state === 'starting')
    || (p.run && p.run.outcome === 'running' && !/^(CLEANED|unknown)/.test(String(p.run.status || ''))
      && p.reportAt != null && now - p.reportAt < staleMs)).length;
}

/**
 * Tells if the watcher can start a plan now. True only when every condition of `waits` is met,
 * the watcher did not start the plan before, the plan has no run, no launch, no worktree,
 * no busy chat and no open permission question, its status is not parked or proposed,
 * the owner does not hold it (`plan.hold`), and fewer than `limit` plans of the project run.
 */
export function canAutoLaunch(plan, waits, launched, running, limit) {
  return Array.isArray(waits) && waits.length > 0 && waits.every((w) => w.met === true)
    && !(launched || {})[plan.slug]
    && plan.run == null && plan.live === false && plan.launch == null
    && plan.worktree === false && plan.chatting === false && (plan.chatWaits || 0) === 0
    && plan.status !== 'parked' && plan.status !== 'proposed' && !plan.hold
    && running < limit;
}

/**
 * Tells if two lists of conditions have the same texts in the same order.
 * Each item is a condition text, or an object with a `text` field.
 * Returns false when one of the two is not an array.
 */
export function sameConditions(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const textOf = (x) => (x && typeof x === 'object' ? x.text : x);
  return a.every((x, i) => textOf(x) === textOf(b[i]));
}

const UPGRADE_HASH = /^[0-9a-f]{16}$/;

/**
 * Tells if the open upgrade PR of a project is stale, and if that is new since the last tick.
 * `savedKey` is the last key (`<pr number>:<templates hash>`) or null. `run` is the upgrade run status
 * (with `prState` from the PR list) or null. `bs` is the bootstrap status, or null when it is not known.
 * Returns `{ key, event }`: the key to save, and the event fields `{ number, url, branch, prHash, hash }`
 * or null. A confirmed non-stale state clears the key. A fact that is not known keeps the saved key
 * and gives no event, so a later tick does not send the same event again.
 */
export function upgradeStale(savedKey, run, bs) {
  const isRun = run != null && typeof run === 'object';
  const bsHash = bs && UPGRADE_HASH.test(String(bs.hash)) ? bs.hash : null;
  // confirmed not stale: clear
  if (bs?.state === 'ok'
    || (isRun && run.state !== 'pr')
    || (isRun && (run.prState === 'MERGED' || run.prState === 'CLOSED'))
    || (isRun && bs?.state === 'outdated' && bsHash && run.hash === bsHash)) return { key: null, event: null };
  const number = run?.pr?.number;
  if (isRun && Number.isInteger(number) && run.prState === 'OPEN' && UPGRADE_HASH.test(String(run.hash))
    && bs?.state === 'outdated' && bsHash && run.hash !== bsHash) {
    const key = number + ':' + bsHash;
    return { key, event: key === savedKey ? null : { number, url: run.pr.url, branch: run.branch, prHash: run.hash, hash: bsHash } };
  }
  // a fact is not known: keep
  return { key: savedKey ?? null, event: null };
}

/** Returns the last `max` lines of `text`. A final line end stays. */
export function capLines(text, max) {
  const s = String(text || '');
  const end = s.endsWith('\n');
  const lines = (end ? s.slice(0, -1) : s).split('\n');
  if (lines.length <= max) return s;
  return lines.slice(-max).join('\n') + (end ? '\n' : '');
}

/**
 * Removes secrets from a text that a command printed: the user and password in a URL,
 * URL query strings, `Bearer <x>`, `<name>=<x>` for names with token, secret, password or key,
 * and GitHub or API tokens. Returns at most 500 characters.
 */
export function redact(text) {
  return String(text ?? '')
    .replace(/(https?:\/\/)[^\s/@?#]+@/g, '$1[redacted]@')
    .replace(/(https?:\/\/[^\s?#]*)\?[^\s#]*/g, '$1?[redacted]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/([A-Za-z0-9_.-]*(?:token|secret|password|key)[A-Za-z0-9_.-]*)=([^\s&]+)/gi, '$1=[redacted]')
    .replace(/\b(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|sk-)[A-Za-z0-9_-]+/g, '[redacted]')
    .slice(0, 500);
}

/** A file that changed this recently is never cached: it can change again with the same stat (git's "racy clean" rule). */
export const RACY_MS = 2000;

/**
 * Gives a cache for values that depend on files, as git's index does: `get(key, files, compute)` gives the saved
 * value of `key` while the stat (inode, size, change and modify time) of each of `files` stays the same, else it
 * calls `compute()` and saves its result. It never caches when none of `files` exists (nothing to watch), when one
 * of them changed less than RACY_MS ago, or when `compute()` gives null. The stats are read before `compute()`, so a
 * change during the computation shows at the next call. `io` is `{ stat(f) → { ino, size, mtimeMs, ctimeMs } | null,
 * now() → ms }`. At `max` entries the cache starts again empty.
 */
export function statMemo(io, { max = 500 } = {}) {
  const memo = new Map();
  return async (key, files, compute) => {
    const stats = files.map((f) => io.stat(f));
    if (!stats.some(Boolean)) return compute();
    const now = io.now();
    const sig = stats.map((s) => (s ? [s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':') : '-')).join('|');
    const racy = stats.some((s) => s && now - Math.max(s.mtimeMs, s.ctimeMs) < RACY_MS);
    const hit = memo.get(key);
    if (hit && hit.sig === sig && !racy) return hit.value;
    const value = await compute();
    if (racy || value == null) memo.delete(key);
    else {
      if (memo.size >= max) memo.clear();
      memo.set(key, { sig, value });
    }
    return value;
  };
}
