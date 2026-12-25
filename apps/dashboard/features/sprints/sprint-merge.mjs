// The merge of the base branch into the branch sprint/<name> of a long sprint (conductor 3d-3a): once a day, at once
// for a sprint plan that waits for its plan file, and on POST /api/sprint/merge (dash sprint-merge). The server runs the
// fixed script skills/merge-parent/merge-parent.mjs in the sprint worktree <worktrees>/sprint-<name>, aborts a conflict
// and tells the group. Guide: docs/plans-dashboard.md, "Sprints".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync, linkSync, existsSync, statSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { mergeDue, mergeNoted, mergeEvents, sprintBranchName, parseSprintLine, planBaseValues } from './sprints.mjs';
import { redact } from '../../core/watch.mjs';
import { envMs } from '../../core/env.mjs';

/** The words of the last `RESULT:` line of merge-parent.mjs. */
const WORDS = ['pushed', 'up-to-date', 'conflicts', 'stopped'];
/** The largest script output that the runner keeps. */
const OUT_MAX = 16 * 1024 * 1024;
/** The time a script run gets before the server kills its process group. */
const RUN_MS = 10 * 60000;
/** The shortest time between two merges that a waiting plan starts for the same repo (D7). */
const PLAN_TRY_MS = 10 * 60000;
/** The most conflict file names that a result keeps (D6). */
const FILES_MAX = 20;
/** The shortest time between two behind counts of one sprint repo (each count fetches the base and the sprint branch). */
const SYNC_MS = envMs('DASH_SPRINT_SYNC_MS', 5 * 60000, 24 * 3600000);

/**
 * Makes the default script runner with the environment `env`. The runner `run(script, base, wt, timeoutMs, onSpawn)`
 * starts `node <script> <base>` in the folder `wt`, in its own process group (D8), keeps up to 16 MB of stdout and
 * drops stderr. It calls `onSpawn(pid)` (when given) with the PID of the child. On the timeout it kills the whole group
 * by its PID. It gives a promise of `{ stdout, timedOut }`, which resolves only on the child's `close` event, so no
 * git child of the script still runs.
 * Example: `childRunner(process.env)('/x/merge-parent.mjs', 'main', '/w/sprint-demo', 600000)`.
 */
export function childRunner(env) {
  return (script, base, wt, timeoutMs, onSpawn) => new Promise((resolve) => {
    let stdout = '', timedOut = false, timer = null;
    let child;
    try {
      child = spawn(process.execPath, [script, base], { cwd: wt, env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { resolve({ stdout: '', timedOut: false }); return; }
    if (onSpawn && Number.isInteger(child.pid)) { try { onSpawn(child.pid); } catch {} }
    child.stdout.on('data', (d) => { if (stdout.length < OUT_MAX) stdout += String(d); });
    child.on('error', () => {});
    timer = setTimeout(() => {
      timedOut = true;
      // the group: the script and every git child that it started (by PID, never by name)
      try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    }, timeoutMs);
    child.on('close', () => { clearTimeout(timer); resolve({ stdout, timedOut }); });
  });
}

/** Gives the local date of `now` as `YYYY-MM-DD`. */
const localDay = (now = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate());
};

/**
 * Makes the sprint merge of one server from the server context `ctx` and `load(group, cache)` (sprintsOnce() of
 * features/sprints/routes.mjs). `run` is the script runner (childRunner() by default; the tests pass a fake).
 * `held(group, name, project)` tells if a merge session owns the sprint worktree (./sprint-session.mjs): then no merge starts there.
 * Gives `{ mergeTick, mergeSprint, mergeRepo, fileWait, mergeWait, lastOf, syncOf, basesOf }` and, for the merge session, `stateOf`,
 * `save`, `running`, `worktree` and `prepare`:
 * - `mergeTick(group, cache)`: the watcher step; starts the daily merge of each due repo of each active long sprint,
 *   then the behind count of each repo (at most once in DASH_SPRINT_SYNC_MS, default 5 minutes).
 * - `mergeSprint(group, name, why)`: starts the merge of every pipeline repo of the sprint; gives `{ started, running, sessions }` at once.
 * - `mergeRepo(group, name, proj, why, after)`: one repo merge (a running merge of the same repo is reused).
 * - `fileWait(proj, slug, text, cache)`: the merge hold reason of a plan, or null (D9).
 * - `mergeWait(project, slug)`: the saved hold reason of fileWait(), or null.
 * - `lastOf(group, name)`: the saved repo entries of the sprint.
 * - `syncOf(group, name)`: per pipeline repo, how many base commits the sprint branch lacks, the running merge and the last result.
 * - `basesOf(group)`: the base branches of the pipeline repos, each once.
 * Example: sprint lang-demo of group acme with repo acme-api (base develop): the first tick of 2026-12-14 runs the
 * script in <worktrees>/sprint-lang-demo, and `sprint-merge.json` gets `{ "lang-demo": { "acme-api": { "day":
 * "2026-12-14", "result": "pushed", … } } }`.
 */
export function sprintMerge(ctx, { load, held = () => false, run = childRunner({ ...ctx.ENV, GIT_TERMINAL_PROMPT: '0' }) }) {
  /** The running repo merges: `<group>/<name>/<project>` → promise (checked and set with no await between). */
  const mergeBusy = new Map();
  /** The write chain of `sprint-merge.json` per group (D8). */
  const stateChain = new Map();
  /** The plan hold reasons: `<project>/<slug>` → `{ reason, group, tick }` (D9). */
  const waits = new Map();
  /** The last queued merge of each repo root: two merges of one repo (two sprints, a daily, a plan and a command merge) never fetch the same refs at once. */
  const repoChain = new Map();
  /** The behind counts: `<group>/<name>/<project>` → `{ behind, base, at }` or `{ busy: true, at }` while a count runs. */
  const behindMap = new Map();
  let tickSeq = 0;

  /** Gives the id of the watcher tick of `cache` (one id per tick, set on first use; a new id with no cache). */
  const tickId = (cache) => {
    if (!cache) return ++tickSeq;
    if (!cache.has('sprint-merge:tick')) cache.set('sprint-merge:tick', ++tickSeq);
    return cache.get('sprint-merge:tick');
  };
  const busyKey = (group, name, project) => group + '/' + name + '/' + project;
  /** Gives the path of the merge state of `group`. */
  const stateFile = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, 'sprint-merge.json');
  /** Gives the saved merge state of `group` (an object; a missing or bad file gives {}). */
  const loadState = (group) => {
    const s = ctx.loadJson(stateFile(group), {});
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  };
  /** Changes the entry of `project` in the sprint `name` of the state `all` with `patch`, and keeps its other keys. */
  const patchRepo = (all, name, project, patch) => {
    const sprint = all[name] && typeof all[name] === 'object' ? { ...all[name] } : {};
    const old = sprint[project] && typeof sprint[project] === 'object' ? sprint[project] : {};
    sprint[project] = { ...old, ...patch };
    all[name] = sprint;
  };
  /**
   * Chains `fn(state)` on the write chain of `group`: it reads the state file again, applies `fn`, and writes it with a
   * temporary file and a rename, only in the dashboard that holds the watcher lock (fence() right before the write).
   * Gives a promise of true when it wrote.
   */
  const updateState = (group, fn) => {
    const prev = stateChain.get(group) || Promise.resolve();
    const next = prev.then(() => {
      if (!ctx.holdsLock()) return false;
      const all = loadState(group);
      fn(all);
      const f = stateFile(group), tmp = f + '.tmp.' + process.pid;
      mkdirSync(path.dirname(f), { recursive: true });
      ctx.fence();
      writeFileSync(tmp, JSON.stringify(all, null, 2) + '\n');
      renameSync(tmp, f);
      return true;
    }).catch((e) => { console.log('sprint merge ' + group + ': state not written (' + redact(String((e && e.message) || e)) + ')'); return false; });
    stateChain.set(group, next);
    return next;
  };

  /** Gives the sprint worktree of `proj`: `<worktrees>/sprint-<name>`. */
  const wtOf = (proj, name) => ctx.worktreeOf(proj, 'sprint-' + name);
  const lockOf = (wt) => wt + '.merge-lock';
  /**
   * Takes the lock file `<wt>.merge-lock` (D8). A lock of a process that is gone is removed and taken again; an
   * unreadable lock younger than 60 s counts as held. A lock whose script child (`child`) still runs counts as held
   * too: the child is in its own process group, so it outlives a dashboard restart. The stale lock is first moved
   * aside with a rename: when the moved file is not the one that was read (another dashboard took the lock in
   * between), it is put back and the lock counts as held. Gives true when this process holds it now.
   */
  const takeWtLock = (wt) => {
    const f = lockOf(wt);
    mkdirSync(path.dirname(f), { recursive: true });
    const body = JSON.stringify({ pid: process.pid, at: new Date().toISOString() });
    for (let i = 0; i < 2; i++) {
      try { writeFileSync(f, body, { flag: 'wx' }); return true; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
      let raw = null, held = null;
      try { raw = readFileSync(f, 'utf8'); held = JSON.parse(raw); } catch {}
      if (held && [held.pid, held.child].some((pid) => Number.isInteger(pid) && ctx.pidAlive(pid))) return false;
      if (!held) { try { if (Date.now() - statSync(f).mtimeMs < 60000) return false; } catch {} }
      const aside = f + '.stale.' + process.pid;
      try { renameSync(f, aside); } catch { continue; }
      let moved = null;
      try { moved = readFileSync(aside, 'utf8'); } catch {}
      if (raw !== null && moved !== raw) {
        // not the stale lock that was read: put the other dashboard's lock back
        try { linkSync(aside, f); } catch {}
        try { unlinkSync(aside); } catch {}
        return false;
      }
      try { unlinkSync(aside); } catch {}
    }
    return false;
  };
  /** Removes the lock file of `wt` when this process holds it. */
  const dropWtLock = (wt) => {
    const f = lockOf(wt);
    try { if (JSON.parse(readFileSync(f, 'utf8')).pid === process.pid) unlinkSync(f); } catch {}
  };
  /** Writes the PID of the script child into the lock file of `wt` that this process holds (temporary file and rename). */
  const noteChild = (wt, child) => {
    const f = lockOf(wt), tmp = f + '.tmp.' + process.pid;
    try {
      if (JSON.parse(readFileSync(f, 'utf8')).pid !== process.pid) return;
      writeFileSync(tmp, JSON.stringify({ pid: process.pid, child, at: new Date().toISOString() }));
      renameSync(tmp, f);
    } catch { try { unlinkSync(tmp); } catch {} }
  };
  const stopped = (reason) => ({ result: 'stopped', reason });
  const realOf = (p) => { try { return realpathSync(p); } catch { return p; } };

  /**
   * Makes sure the sprint worktree `wt` of `proj` exists on the branch sprint/<name> (D3). Gives null when it is
   * ready, `{ busy: true }` when the root lock is busy (no result), or a `stopped` result with a fixed text. A missing
   * origin/sprint/<name> gives a stopped result with `quiet: true`: it is saved, but it sends no event.
   */
  const ensureWorktree = async (proj, name, wt) => {
    const root = proj.root, branch = sprintBranchName(name);
    const look = await ctx.gitRaw(root, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/' + branch]);
    // a long sprint that was just confirmed has no branch yet: a normal state, so the stop is quiet (no event)
    if (look.code === 2) return { ...stopped('origin/' + branch + ' is missing: run dash sprint-branch'), quiet: true };
    if (look.code !== 0) return stopped('cannot read origin of ' + proj.name);
    if (existsSync(wt)) {
      const notOurs = stopped(ctx.tilde(wt) + ' is not the sprint worktree of ' + proj.name);
      const cur = await ctx.gitRaw(wt, ['branch', '--show-current']);
      if (!cur.ok || cur.out.trim() !== branch) return notOurs;
      const mine = await ctx.gitRaw(wt, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
      const theirs = await ctx.gitRaw(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
      if (!mine.ok || !theirs.ok || realOf(mine.out.trim()) !== realOf(theirs.out.trim())) return notOurs;
      return null;
    }
    // the root lock of dash push: checked and taken with no await between
    const push = ctx.dashPushNow();
    const held = push.busyOf(root);
    if (held.push || held.pulls > 0) return { busy: true };
    push.busySet(root, { ...held, push: true });
    try {
      await ctx.gitIn(root, ['worktree', 'prune']);
      const originRef = 'refs/remotes/origin/' + branch;
      if (!(await ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':' + originRef])).ok) return stopped('cannot fetch origin/' + branch + ' of ' + proj.name);
      // -B only resets a local branch that has nothing of its own: unpushed work is never reset
      if ((await ctx.gitRaw(root, ['rev-parse', '-q', '--verify', 'refs/heads/' + branch])).code === 0
        && (await ctx.gitRaw(root, ['merge-base', '--is-ancestor', 'refs/heads/' + branch, originRef])).code !== 0) {
        return stopped('the local branch ' + branch + ' of ' + proj.name + ' has commits that are not on origin');
      }
      mkdirSync(path.dirname(wt), { recursive: true });
      if (!(await ctx.gitIn(root, ['worktree', 'add', '-B', branch, wt, originRef])).ok) return stopped('cannot make the sprint worktree ' + ctx.tilde(wt));
      if (!(await ctx.gitIn(wt, ['branch', '--set-upstream-to=origin/' + branch])).ok) return stopped('cannot set the upstream of ' + branch + ' in ' + ctx.tilde(wt));
      return null;
    } finally {
      push.busySet(root, { ...push.busyOf(root), push: false });
    }
  };

  /**
   * Runs merge-parent.mjs `base` in the sprint worktree `wt` of `proj` (D2, D4) and leaves the worktree clean. Gives
   * `{ result, baseTip?, files?, tip?, reason? }`; `result` is `pushed`, `up-to-date`, `conflicts` or `stopped`.
   * The script output goes nowhere (D6).
   */
  const runScript = async (proj, name, base, wt) => {
    const branch = sprintBranchName(name), root = proj.root, tw = ctx.tilde(wt);
    if ((await ctx.gitRaw(wt, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0) {
      return stopped('a merge is open in ' + tw + ': finish it with /merge-parent --finish or git merge --abort, then run dash sprint-merge');
    }
    // a run that the timeout killed can leave index.lock: name it, not the vague "the merge script stopped"
    const lock = await ctx.gitRaw(wt, ['rev-parse', '--git-path', 'index.lock']);
    if (lock.code === 0 && lock.out.trim() && existsSync(path.resolve(wt, lock.out.trim()))) {
      return stopped(tw + ' has a left index.lock (a killed git run): remove it when no git runs there, then run dash sprint-merge');
    }
    // edited files inside a submodule do not block the merge: the same check as start() of merge-parent.mjs
    const st = await ctx.gitRaw(wt, ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=dirty']);
    if (!st.ok) return stopped('cannot read the state of ' + tw);
    if (st.out.trim()) return stopped(tw + ' has changes: commit or drop them, then run dash sprint-merge');
    const ahead = await ctx.gitRaw(wt, ['rev-list', '--count', 'refs/remotes/origin/' + branch + '..HEAD']);
    if (!ahead.ok) return stopped('cannot read the state of ' + tw);
    if (+ahead.out.trim() > 0) return stopped(tw + ' has commits that are not on origin/' + branch + ': push them or drop them, then run dash sprint-merge');
    const { stdout, timedOut } = await run(path.join(ctx.DASH_REPO, 'skills/merge-parent/merge-parent.mjs'), base, wt, RUN_MS, (pid) => noteChild(wt, pid));
    const lines = [...String(stdout || '').matchAll(/^RESULT: (\S+)\s*$/gm)];
    const last = lines.length ? lines[lines.length - 1][1] : null;
    const word = !timedOut && WORDS.includes(last) ? last : 'stopped';
    const tipOf = async (ref) => { const r = await ctx.gitRaw(root, ['rev-parse', ref]); return r.code === 0 ? r.out.trim() : null; };
    const baseTip = await tipOf('refs/remotes/origin/' + base);
    const keep = (r) => (baseTip ? { ...r, baseTip } : r);
    let files = [];
    if ((await ctx.gitRaw(wt, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0) {
      const d = await ctx.gitRaw(wt, ['diff', '--name-only', '--diff-filter=U']);
      files = d.out.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, FILES_MAX);
      if (!(await ctx.gitIn(wt, ['merge', '--abort'])).ok) return keep(stopped(tw + ' is not clean: the merge abort failed'));
    }
    // the base tip counts as merged only when the sprint branch holds it: a fetch or dash push in the main checkout can
    // move origin/<base> after the script merged an older tip, and that newer tip must not give the `differs` reason
    if (word === 'pushed' || word === 'up-to-date') {
      const merged = baseTip && (await ctx.gitRaw(wt, ['merge-base', '--is-ancestor', baseTip, 'HEAD'])).code === 0;
      return merged ? keep({ result: word }) : { result: word };
    }
    if (word === 'conflicts' && files.length) return keep({ result: 'conflicts', files, tip: (await tipOf('refs/remotes/origin/' + branch)) || '' });
    return keep(stopped('the merge script stopped; run /merge-parent ' + base + ' in ' + tw + ' to see why'));
  };

  /** Sends the events of one repo result to the group, then one notification per event (the voice rule of sprintTick()). */
  const tell = (group, events) => {
    if (!events.length) return;
    ctx.addEvents(ctx.groupChatProj(group), events);
    const voice = ctx.canNotify() ? ctx.allProjects().find((p) => p.group === group && !ctx.mutedNow(p.name)) : null;
    for (const e of events)
      ctx.notifyMac(voice, { title: group + ' · sprint ' + e.sprint, subtitle: e.repo,
        message: e.type === 'sprint-merge-conflict' ? 'Merge conflict in ' + e.files.join(', ') + '.' : 'The merge stopped: ' + e.reason },
      '?checklist=' + encodeURIComponent(group) + '&sprint=' + encodeURIComponent(e.sprint));
  };

  /**
   * One repo merge (mergeRepo() without the busy set). Gives the result, `{ busy: true }`, or `{ ended: true }` when
   * the sprint is no longer a long sprint that is active or paused (no state write, no event).
   */
  const oneMerge = async (group, name, proj, why) => {
    // a merge never starts for an ended sprint (D7): a run that waited in a chain reads the sprint files again
    const s = load(group).find((x) => x.name === name);
    if (!s || s.sprint.kind !== 'long' || !['active', 'paused'].includes(s.sprint.status)) return { ended: true };
    // a merge session works in the sprint worktree: never merge or abort under it
    if (held(group, name, proj.name)) return { busy: true };
    const base = ctx.pipelineBase(proj);
    const wt = wtOf(proj, name);
    if (!takeWtLock(wt)) return { busy: true };
    let r;
    try {
      r = await ensureWorktree(proj, name, wt);
      if (r && r.busy) return r;
      // the run starts: its day (and the plan try) is saved first (D7)
      await updateState(group, (all) => patchRepo(all, name, proj.name, why === 'plan' ? { day: localDay(), planTry: Date.now() } : { day: localDay() }));
      if (!r) r = await runScript(proj, name, base, wt);
    } finally {
      dropWtLock(wt);
    }
    let events = [];
    const wrote = await updateState(group, (all) => {
      const old = (all[name] || {})[proj.name];
      // a quiet stop sends no event and keeps the saved problem key
      events = r.quiet ? [] : mergeEvents(name, proj.name, base, ctx.tilde(wt), old, r);
      const noted = r.quiet ? (old || {}).noted : mergeNoted(r) || undefined;
      patchRepo(all, name, proj.name, { result: r.result, at: new Date().toISOString(), baseTip: r.baseTip, files: r.files, reason: r.reason, noted });
    });
    if (wrote) tell(group, events);
    // the script fetched the base and pushed the sprint branch: count again from the refs it left (no fetch)
    await countBehind(group, name, proj, false);
    return r;
  };

  /**
   * Merges origin/<base> into sprint/<name> in the repo `proj` of `group` (D2 to D8); `why` is `daily`, `plan` or
   * `command`. A running merge of the same repo is reused. With `after` (a promise), the merge waits for it first; it
   * also waits for the last queued merge of the same repo root (another sprint, another chain).
   * Gives a promise of the result (`{ result, … }`, `{ busy: true }` for a busy lock, or `{ ended: true }` for a
   * sprint that ended before the run started); it never rejects.
   */
  const mergeRepo = (group, name, proj, why, after = null) => {
    const key = busyKey(group, name, proj.name);
    const running = mergeBusy.get(key);
    if (running) return running;
    const before = repoChain.get(proj.root) || null;
    const p = Promise.all([after, before])
      .then(() => oneMerge(group, name, proj, why))
      .catch(async (e) => {
        console.log('sprint merge ' + group + '/' + name + ': failed (' + redact(String((e && e.message) || e)) + ')');
        // the day counts: a merge that throws is not tried again on every watcher tick
        await updateState(group, (all) => patchRepo(all, name, proj.name, why === 'plan' ? { day: localDay(), planTry: Date.now() } : { day: localDay() }));
        return { failed: true };
      })
      .finally(() => { mergeBusy.delete(key); if (repoChain.get(proj.root) === p) repoChain.delete(proj.root); });
    mergeBusy.set(key, p);
    repoChain.set(proj.root, p);
    return p;
  };

  /**
   * Counts the commits of origin/<base> that origin/sprint/<name> does not have in the repo `proj`, and saves the count
   * for syncOf(). With `fetch`, it fetches both refs first (once per watcher tick and repo, shared with fileWait() through
   * `cache`). A failed fetch or count, or a missing sprint branch, keeps the last count. It never rejects.
   */
  const countBehind = async (group, name, proj, fetch, cache = null) => {
    const key = busyKey(group, name, proj.name);
    const old = behindMap.get(key) || {};
    const base = ctx.pipelineBase(proj), branch = sprintBranchName(name), root = proj.root;
    const baseRef = 'refs/remotes/origin/' + base, sprintRef = 'refs/remotes/origin/' + branch;
    try {
      if (fetch) {
        const fk = 'sprint-merge:fetch:' + proj.name + ':' + name;
        let fetched = cache ? cache.get(fk) : null;
        if (!fetched) {
          fetched = ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + base + ':' + baseRef, '+refs/heads/' + branch + ':' + sprintRef]);
          if (cache) cache.set(fk, fetched);
        }
        if (!(await fetched).ok) { behindMap.set(key, { ...old, busy: false, at: Date.now() }); return; }
      }
      const r = await ctx.gitRaw(root, ['rev-list', '--count', sprintRef + '..' + baseRef]);
      const n = r.code === 0 ? Number(r.out.trim()) : NaN;
      behindMap.set(key, Number.isInteger(n) ? { behind: n, base, at: Date.now() } : { ...old, busy: false, at: Date.now() });
    } catch {
      behindMap.set(key, { ...old, busy: false, at: Date.now() });
    }
  };

  /**
   * Starts the behind count of each pipeline repo of each active or paused long sprint of `group` with no errors, at most
   * once in SYNC_MS per repo, and not while its merge runs. The counts run in the background.
   */
  const syncTick = (group, cache) => {
    const now = Date.now();
    for (const s of load(group, cache)) {
      if (s.sprint.kind !== 'long' || s.sprint.errors.length || !['active', 'paused'].includes(s.sprint.status)) continue;
      for (const p of pipelineRepos(group)) {
        const key = busyKey(group, s.name, p.name), old = behindMap.get(key);
        if (mergeBusy.has(key) || (old && (old.busy || now - old.at < SYNC_MS))) continue;
        behindMap.set(key, { ...(old || {}), busy: true, at: now });
        countBehind(group, s.name, p, true, cache);
      }
    }
  };

  /**
   * Gives the sync state of the sprint `name` of `group`, one entry per pipeline repo: `{ project, base, behind,
   * checkedAt, running, result, at, files?, reason? }`. `behind` is the count of base commits that the sprint branch does
   * not have (null when not counted yet); `running` is true while a merge of the repo runs; `result` and `at` are the
   * last merge (null when none).
   * Example: `[{ project: 'acme-web', base: 'develop', behind: 3, checkedAt: '2026-12-14T09:00:00.000Z', running: false,
   * result: 'pushed', at: '2026-12-14T07:47:01.774Z' }]`.
   */
  const syncOf = (group, name) => {
    const last = lastOf(group, name);
    return pipelineRepos(group).map((p) => {
      const key = busyKey(group, name, p.name), b = behindMap.get(key) || {}, e = last[p.name] || {};
      return {
        project: p.name, base: b.base || ctx.pipelineBase(p), behind: Number.isInteger(b.behind) ? b.behind : null,
        checkedAt: Number.isInteger(b.behind) && b.at ? new Date(b.at).toISOString() : null, running: mergeBusy.has(key),
        result: e.result || null, at: e.at || null, ...(e.files ? { files: e.files } : {}), ...(e.reason ? { reason: e.reason } : {}),
      };
    });
  };

  /** Gives the pipeline projects of `group`. */
  const pipelineRepos = (group) => ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);

  /** Gives the base branches of the pipeline repos of `group`, each once. Example: `['develop']`. */
  const basesOf = (group) => [...new Set(pipelineRepos(group).map((p) => ctx.pipelineBase(p)))];

  /**
   * Starts the merge of every pipeline repo of the sprint `name` of `group`, one after the other in the background.
   * Gives `{ started, running, sessions }` (project names) at once: `running` are the repos whose merge ran already,
   * `sessions` the repos whose worktree a merge session holds (no merge starts there).
   */
  const mergeSprint = (group, name, why) => {
    const started = [], running = [], sessions = [];
    let prev = null;
    for (const p of pipelineRepos(group)) {
      if (mergeBusy.has(busyKey(group, name, p.name))) { running.push(p.name); continue; }
      if (held(group, name, p.name)) { sessions.push(p.name); continue; }
      started.push(p.name);
      prev = mergeRepo(group, name, p, why, prev);
    }
    return { started, running, sessions };
  };

  /**
   * The watcher step of `group` (it runs after all project checks of the tick): drops the plan hold reasons of the
   * group that this tick did not write, then starts the daily merge of each repo of each active long sprint with no
   * errors whose mergeDue() is true and that has no running merge.
   */
  const mergeTick = (group, cache) => {
    const tick = tickId(cache);
    for (const [k, v] of waits) if (v.group === group && v.tick !== tick) waits.delete(k);
    const day = localDay();
    const state = loadState(group);
    // one chain for all sprints of the group: two sprint worktrees of one repo never fetch the same refs at once
    let prev = null;
    for (const s of load(group, cache)) {
      if (s.sprint.status !== 'active' || s.sprint.errors.length || s.sprint.kind !== 'long') continue;
      for (const p of pipelineRepos(group)) {
        if (!mergeDue((state[s.name] || {})[p.name], day) || mergeBusy.has(busyKey(group, s.name, p.name))) continue;
        prev = mergeRepo(group, s.name, p, 'daily', prev);
      }
    }
    syncTick(group, cache);
  };

  /**
   * Gives the merge hold reason of the plan `slug` of `proj` with the text `text`, or null (D9). A plan of a long
   * sprint `<x>` (active or paused) with `Base: sprint/<x>` waits while its file on origin/sprint/<x> is missing or has
   * another blob than on origin/<base>; a done entry on the sprint ref ends the wait. A waiting plan starts the merge
   * of its repo (at most once per 10 minutes), unless the last merge already merged the current base tip: then the
   * reason is the `differs` text. A failed fetch or ls-tree keeps the merge wait reason and starts nothing. The result
   * is saved for mergeWait(). `cache` is the watcher tick's Map: the fetch runs once per tick per repo.
   */
  const fileWait = async (proj, slug, text, cache) => {
    const k = proj.name + '/' + slug;
    const tick = tickId(cache);
    const set = (reason) => { if (reason) waits.set(k, { reason, group: proj.group, tick }); else waits.delete(k); return reason; };
    if (!proj.group) return set(null);
    const name = parseSprintLine(text);
    if (!name) return set(null);
    const branch = sprintBranchName(name);
    const values = planBaseValues(text);
    if (!values.length || values.some((v) => v !== branch)) return set(null);
    const s = load(proj.group, cache).find((x) => x.name === name);
    if (!s || s.sprint.kind !== 'long' || s.sprint.errors.length || !['active', 'paused'].includes(s.sprint.status)) return set(null);
    const root = proj.root, base = ctx.pipelineBase(proj);
    const wait = 'waits for the merge of origin/' + base + ' into ' + branch;
    const baseRef = 'refs/remotes/origin/' + base, sprintRef = 'refs/remotes/origin/' + branch;
    const fk = 'sprint-merge:fetch:' + proj.name + ':' + name;
    let fetched = cache ? cache.get(fk) : null;
    if (!fetched) {
      fetched = ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + base + ':' + baseRef, '+refs/heads/' + branch + ':' + sprintRef]);
      if (cache) cache.set(fk, fetched);
    }
    if (!(await fetched).ok) return set(wait);
    const file = slug + '.md';
    const entry = async (ref, p) => {
      const r = await ctx.gitRaw(root, ['ls-tree', ref, '--', p]);
      if (!r.ok) return { error: true };
      const m = r.out.match(/^\d+ blob ([0-9a-f]+)\t/m);
      return { blob: m ? m[1] : null };
    };
    const onBase = await entry(baseRef, '.plans/' + file);
    const onSprint = await entry(sprintRef, '.plans/' + file);
    const done = await entry(sprintRef, '.plans/done/' + file);
    if (onBase.error || onSprint.error || done.error) return set(wait);
    if (!onBase.blob || done.blob || onSprint.blob === onBase.blob) return set(null);
    const last = (loadState(proj.group)[name] || {})[proj.name];
    const tip = await ctx.gitRaw(root, ['rev-parse', baseRef]);
    if (tip.code === 0 && last && (last.result === 'pushed' || last.result === 'up-to-date') && last.baseTip && last.baseTip === tip.out.trim()) {
      return set('the plan file on origin/' + branch + ' differs from origin/' + base + ': make them the same');
    }
    if (!mergeBusy.has(busyKey(proj.group, name, proj.name)) && (!last || !last.planTry || Date.now() - last.planTry > PLAN_TRY_MS)) {
      mergeRepo(proj.group, name, proj, 'plan');
    }
    return set(wait);
  };

  /** Gives the saved merge hold reason of the plan `slug` of `project`, or null. */
  const mergeWait = (project, slug) => (waits.get(project + '/' + slug) || {}).reason || null;
  /** Gives the saved repo entries of the sprint `name` of `group`: `{ <project>: { day, result, at, … } }`. */
  const lastOf = (group, name) => {
    const s = loadState(group)[name];
    return s && typeof s === 'object' ? s : {};
  };

  /** Changes the entry of the repo `project` in the sprint `name` with `patch`; gives a promise of true when it wrote. */
  const save = (group, name, project, patch) => updateState(group, (all) => patchRepo(all, name, project, patch));
  /** Tells if a server merge of the repo `project` runs or waits in the chain. */
  const running = (group, name, project) => mergeBusy.has(busyKey(group, name, project));
  /** Makes sure the sprint worktree is there, under its lock. Gives null, `{ busy: true }` or a `stopped` result (ensureWorktree()). */
  const prepare = async (proj, name) => {
    const wt = wtOf(proj, name);
    if (!takeWtLock(wt)) return { busy: true };
    try { return await ensureWorktree(proj, name, wt); } finally { dropWtLock(wt); }
  };

  return { mergeTick, mergeSprint, mergeRepo, fileWait, mergeWait, lastOf, syncOf, basesOf, stateOf: loadState, save, running, worktree: wtOf, prepare };
}
