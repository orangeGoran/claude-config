import path from 'node:path';
import { openSync, readSync, closeSync, readdirSync, statSync, existsSync, realpathSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { limiter } from '../core/pace.mjs';
import { counted, gitName } from '../core/request-log.mjs';

export const WORKTREES_NEEDS = ['transcriptDirFor', 'gitRaw', 'PR_UPDATE_DIR', 'tilde', 'prLists', 'ownBranch', 'ENV', 'dashPushNow'];

export function worktreesRoutes(ctx) {
// ---------- worktrees outside the plan pipeline ----------
// A Claude Code session can make its own worktree (EnterWorktree, claude --worktree), work
// there and open a PR on any branch. No plan names it, so the plan list never showed it. This
// lists every worktree of the repo except the main checkout and the pipeline's auto/ runs (those
// are plans already), with its PR and the sessions that worked in it. Such a session usually
// runs with the repo root as its cwd and only moves into the worktree, so its transcript is in
// the root's transcript dir: every event carries the cwd, and a session belongs to each
// worktree it had as its cwd. Served from a cache like the PR list: the 5s poll never waits for git.
const WT_TTL = 30000;
// a worktree with no work since its last read is read again only after this time: a hand edit shows by then
const WT_IDLE_MS = 5 * 60 * 1000;
const wtFacts = new Map();   // root -> worktree path -> { at, head, subject, committedAt, dirty }
// the git calls of all refreshes together: at most 4 at a time, so many projects with many worktrees do not load the machine
const gitPlace = limiter(4);
const WT_SESSION_DAYS = 14;        // older transcripts are not read
const WT_WORKING_MS = 2 * 60 * 1000;   // a transcript written this recently: the agent is working
const wtLists = {};   // root -> { at, list, loading }
const wtSlug = (name) => 'wt.' + name;
// the cwds a transcript had, read on from where the last read stopped (a live one grows each second)
const transcriptCwds = {};   // file -> { size, cwds: Set, rest }
const cwdsOf = (file, size) => {
  const t = transcriptCwds[file] = transcriptCwds[file] && transcriptCwds[file].size <= size
    ? transcriptCwds[file] : { size: 0, cwds: new Set(), rest: '' };
  if (t.size === size) return t.cwds;
  let fd;
  try {
    fd = openSync(file, 'r');
    const buf = Buffer.alloc(size - t.size);
    readSync(fd, buf, 0, buf.length, t.size);
    const text = t.rest + buf.toString('utf8');
    const cut = text.lastIndexOf('\n') + 1;   // a half-written last line is read next time
    for (const m of text.slice(0, cut).matchAll(/"cwd":"((?:[^"\\]|\\.)*)"/g)) t.cwds.add(JSON.parse('"' + m[1] + '"'));
    t.rest = text.slice(cut);
    t.size = size;
  } catch {} finally { if (fd != null) try { closeSync(fd); } catch {} }
  return t.cwds;
};
// session id -> { id, mtime, dir (where claude --resume finds it) } for each worktree path
const worktreeSessions = (root, paths) => {
  const { transcriptDirFor } = ctx;
  const out = Object.fromEntries(paths.map((p) => [p, []]));
  const since = Date.now() - WT_SESSION_DAYS * 86400000;
  for (const cwd of [root, ...paths]) {
    const dir = transcriptDirFor(cwd);
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
    for (const f of files) {
      let st;
      try { st = statSync(path.join(dir, f)); } catch { continue; }
      if (st.mtimeMs < since) continue;
      const cwds = cwdsOf(path.join(dir, f), st.size);
      for (const p of paths)
        if ([...cwds].some((c) => c === p || c.startsWith(p + path.sep)))
          out[p].push({ id: f.replace(/\.jsonl$/, ''), mtime: st.mtimeMs, dir: cwd });
    }
  }
  for (const p of paths) out[p].sort((a, b) => a.mtime - b.mtime);
  return out;
};
const parseWorktrees = (out) => out.split('\n\n').map((block) => {
  const w = {};
  for (const line of block.split('\n')) {
    const [k, ...v] = line.split(' ');
    if (k) w[k] = v.join(' ') || true;
  }
  return w;
}).filter((w) => w.worktree);
// a plan's run worktree whose branch is no longer auto/<slug>: the plan's card shows it already
const planRunWorktree = (proj, wtPath) => {
  const name = path.basename(wtPath);
  return [proj.worktrees, proj.legacyWorktrees].includes(path.dirname(wtPath))
    && [proj.plansDir, proj.doneDir].some((d) => existsSync(path.join(d, name + '.md')));
};
const refreshWorktrees = (proj) => {
  const { gitRaw, PR_UPDATE_DIR, tilde } = ctx;
  const c = wtLists[proj.root] = wtLists[proj.root] || { at: 0, list: [] };
  if (c.loading) return c.loading;
  return c.loading = (async () => {
    const r = await gitPlace(() => gitRaw(proj.root, ['worktree', 'list', '--porcelain']));
    if (!r.ok) return Object.assign(c, { at: Date.now(), loading: null });
    // git can print another form of the path than proj.stateDir (a symlink in it): compare real paths
    const realpathOr = (p) => { try { return realpathSync(p); } catch { return p; } };
    const updDir = realpathOr(PR_UPDATE_DIR(proj)) + path.sep;
    const wts = parseWorktrees(r.out).slice(1)   // the first one is the main checkout
      .map((w) => ({ path: w.worktree, head: w.HEAD || '', branch: typeof w.branch === 'string' ? w.branch.replace(/^refs\/heads\//, '') : '' }))
      .filter((w) => !w.branch.startsWith('auto/') && existsSync(w.path) && !planRunWorktree(proj, w.path)
        // the temporary worktrees of the PR update after a merge
        && !realpathOr(w.path).startsWith(updDir));
    const sessions = worktreeSessions(proj.root, wts.map((w) => w.path));
    const known = wtFacts.get(proj.root) || new Map(), facts = new Map();
    const list = await Promise.all(wts.map((w) => gitPlace(async () => {
      const ss = sessions[w.path];
      const last = ss.at(-1);
      let f = known.get(w.path);
      // a new commit, a session that wrote since the last read, or the idle time: ask git again
      if (!f || f.head !== w.head || (last && last.mtime >= f.at) || Date.now() - f.at > WT_IDLE_MS) {
        const at = Date.now();
        const log = await gitRaw(w.path, ['log', '-1', '--format=%s%x00%cI']);
        const st = await gitRaw(w.path, ['status', '--porcelain']);
        const [subject = '', committedAt = ''] = log.ok ? log.out.trim().split('\0') : [];
        f = { at, head: w.head, subject, committedAt, dirty: st.ok ? st.out.split('\n').filter(Boolean).length : 0 };
        // a failed read is not kept: the next refresh tries again
        if (!log.ok || !st.ok) f.at = 0;
      }
      facts.set(w.path, f);
      return { name: path.basename(w.path), path: w.path, branch: w.branch, head: w.head, subject: f.subject, committedAt: f.committedAt,
        dirty: f.dirty,
        sessions: ss.map((s) => ({ ...s, dir: tilde(s.dir) })),
        agent: !last ? null : Date.now() - last.mtime < WT_WORKING_MS ? 'working' : 'idle',
        lastActive: last ? new Date(last.mtime).toISOString() : null };
    })));
    wtFacts.set(proj.root, facts);
    Object.assign(c, { at: Date.now(), list, loading: null });
  })();
};
const worktreesFor = (proj) => {
  const { prLists } = ctx;
  const c = wtLists[proj.root];
  if (!c || Date.now() - c.at > WT_TTL) refreshWorktrees(proj);
  const prs = (prLists[proj.root] || {}).allByBranch || {};
  return ((c && c.list) || []).map((w) => ({ ...w, slug: wtSlug(w.name), pr: (w.branch && prs[w.branch]) || null }));
};
// a worktree item's slug ("wt.<name>") -> that worktree; a plan that names its own branch ->
// the worktree on that branch, so its PR tab, push and chat work in it; else null
const extWorktree = (proj, slug) => {
  const { ownBranch } = ctx;
  const s = String(slug || '');
  if (s.startsWith('wt.')) return worktreesFor(proj).find((w) => w.slug === s) || null;
  const b = ownBranch(proj, s);
  return b ? worktreesFor(proj).find((w) => w.branch === b) || null : null;
};
// After a merge, bring the main checkout (never a worktree) up to date, so the merged plan
// shows in done/ and the local code matches. Fast-forward only, and only on the base branch.
const gitIn = (root, args) => {
  const { ENV } = ctx;
  return new Promise((resolve) => execFile('git', ['-C', root, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0' }, timeout: 120000 }, counted(gitName(args), (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || '').trim(), err: String(stderr || (err && err.message) || '').trim() }))));
};
const pullRoot = async (proj, base) => {
  const { tilde, dashPushNow } = ctx;
  const dashPush = dashPushNow();
  const where = tilde(proj.root);
  // a dash push holds the root (plan 3e D8): no git call; the next push fast-forwards local <base> itself
  const held = dashPush.busyOf(proj.root);
  if (held.push) return 'Not pulled: a plan push runs in ' + where + '. Pull by hand.';
  dashPush.busySet(proj.root, { ...held, pulls: held.pulls + 1 });
  try { return await pullRootNow(proj, base, where); } finally {
    const now = dashPush.busyOf(proj.root);
    dashPush.busySet(proj.root, { ...now, pulls: Math.max(0, now.pulls - 1) });
  }
};
// the git part of pullRoot(), while the root counts this pull
const pullRootNow = async (proj, base, where) => {
  const br = await gitIn(proj.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!br.ok) return 'Not pulled: ' + where + ' is not a git repository.';
  if (!base || br.out !== base)
    return 'Not pulled: ' + where + ' is on ' + br.out + ', not ' + (base || 'the base branch') + '. Pull by hand.';
  const r = await gitIn(proj.root, ['pull', '--ff-only']);
  if (!r.ok) {
    // stderr also holds fetch progress and hints: keep git's own reason
    const lines = r.err.split('\n'), why = lines.filter((l) => /^(fatal|error):/.test(l));
    return 'Not pulled: git pull --ff-only failed in ' + where + ': ' + (why.length ? why : lines.slice(-1)).join(' ') + ' Pull by hand.';
  }
  return 'Pulled ' + base + ' in ' + where + (/Already up to date/i.test(r.out) ? ' (it was already up to date).' : '.');
};

  return { routes: [], worktreesFor, extWorktree, gitIn, pullRoot };
}
