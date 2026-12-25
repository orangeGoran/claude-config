import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, linkSync, existsSync, realpathSync, rmSync, readdirSync, statSync, lstatSync } from 'node:fs';
import { redact } from '../../core/watch.mjs';
import { targetVersion, versionFileOf, versionFields, versionSetupOf, classifyConflicts, conflictSides, setVersion, hasVersion, prsToUpdate, worktreeVerdict, updateMessage, stopHint } from '../../core/pr-update.mjs';

export const WATCHER_PR_UPDATE_NEEDS = ['PR_UPDATE_DIR', 'SHA', 'DASH_REPO', 'gitRaw', 'safeName', 'pidAlive', 'psCommand', 'fence', 'ensureOwnCommand', 'chatNow', 'launchNow', 'pipelineLive', 'isRunning', 'localLocks', 'worktreeOf', 'gh', 'ghProblem', 'listOpenPrs', 'saveWatch', 'addEvents', 'notifyMac', 'notifyParts', 'selQuery', 'prLists', 'refreshPrList'];

/**
 * Builds the PR update step of the watcher. Returns `{ routes, prUpdateHeld, prUpdateBusy, holdPrLock, updateQueuedPrs }`;
 * the stack step uses the busy rule and the lock too.
 */
export function watcherPrUpdateRoutes(ctx) {
const { PR_UPDATE_DIR, SHA, DASH_REPO, gitRaw, safeName, pidAlive, psCommand, fence, pipelineLive, isRunning, localLocks, worktreeOf, gh, ghProblem, listOpenPrs, saveWatch, addEvents, notifyMac, notifyParts, selQuery, prLists, refreshPrList } = ctx;
const PR_UPDATES_PER_TICK = 3;                   // PR updates per project per tick; the rest wait for the next tick
const PR_UPDATE_MAX_MS = 24 * 60 * 60 * 1000;    // a queued PR that is not updated in this time is dropped
const PR_UPDATE_BUDGET_MS = 5 * 60 * 1000;       // no new PR update after this much time of one project's tick

// ---- the PR update after a merge: merge the base into the other open auto/ PRs, set the next version, push ----
// No LLM and no owner prompt; only a real conflict stops it (docs/plans-dashboard.md, "Waits for and the event watcher").
/** Runs one git call of the PR update: no repo hooks, no rerere, and 300 s at most. */
const prUpdateGit = (dir, args, timeout = 300000) =>
  gitRaw(dir, ['-c', 'core.hooksPath=/dev/null', '-c', 'rerere.enabled=false', ...args], timeout);
// the PR update's own in-process lock, apart from localLocks, so a Push never reads as "PR update is running"
const prUpdateLocks = new Set();
const prLockFile = (proj, slug) => path.join(PR_UPDATE_DIR(proj), slug + '.lock');
const gitLastLine = (s) => String(s || '').trim().split('\n').filter(Boolean).slice(-1)[0] || 'git failed';
/**
 * Tells if a PR update holds the plan: in this server, or in another dashboard of the same HOME (a lock file whose
 * PID is alive and still runs the same command; a ps call that fails counts as held, the lockState() rule).
 */
const prUpdateHeld = (proj, slug) => {
  if (!proj || !safeName(slug)) return false;
  if (prUpdateLocks.has(proj.name + '/' + slug)) return true;
  let l = null;
  try { l = JSON.parse(readFileSync(prLockFile(proj, slug), 'utf8')); } catch { return false; }
  if (!l || typeof l !== 'object' || !l.pid || !pidAlive(l.pid)) return false;
  const cmd = psCommand(l.pid);
  return cmd == null || cmd === l.cmd;
};
/** Takes the lock file of a plan's PR update atomically (link() fails when the file exists). Returns true when taken. */
const takePrLock = (proj, slug) => {
  fence();
  const ownCommand = ctx.ensureOwnCommand();
  if (!ownCommand) return false;
  const lock = prLockFile(proj, slug), tmp = lock + '.' + process.pid;
  mkdirSync(path.dirname(lock), { recursive: true });
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, cmd: ownCommand }));
  try { linkSync(tmp, lock); return true; } catch { return false; } finally { try { unlinkSync(tmp); } catch {} }
};
/** Removes the lock file of a plan's PR update, only when this server holds it. */
const dropPrLock = (proj, slug) => {
  const lock = prLockFile(proj, slug);
  try { if (JSON.parse(readFileSync(lock, 'utf8')).pid === process.pid) unlinkSync(lock); } catch {}
};
/**
 * Takes the PR update lock of a plan (in this server and the lock file) for another watcher step, so Launch, Resume,
 * Push, Discard and the chat refuse while that step works on the plan. Returns the release function, or null when
 * the lock is taken already.
 */
const holdPrLock = (proj, slug) => {
  const key = proj.name + '/' + slug;
  if (prUpdateLocks.has(key)) return null;
  prUpdateLocks.add(key);
  let took = false;
  try { took = takePrLock(proj, slug); } catch (err) { prUpdateLocks.delete(key); throw err; }
  if (!took) { prUpdateLocks.delete(key); return null; }
  return () => { prUpdateLocks.delete(key); dropPrLock(proj, slug); };
};
/** Tells if a plan is busy: a live run, a running report, a launch that starts, a busy chat, or a Push or Discard. */
const prUpdateBusy = async (proj, slug, plan, now) => {
  const key = proj.name + '/' + slug, ch = ctx.chatNow().chats.get(key);
  if (await pipelineLive(proj, slug)) return true;
  return !!((plan && isRunning(plan, now)) || ctx.launchNow().launches.get(key)?.state === 'starting'
    || (ch && (ch.busy || ch.waits.size)) || ctx.chatNow().parkedWorking(key) || localLocks.has(key));
};
/**
 * Counts the changed tracked files of the run worktree `wt`, or gives null when git cannot read them. Two submodule
 * states are not the owner's work and do not count: edited files inside a submodule (for example an OpenAPI export into
 * `contracts/`), and a checkout that is behind its pointer (a merge moves the pointer, never the checkout). A checkout
 * is behind when the history of the branch held its commit as the pointer before; any other moved pointer counts.
 */
const changedFiles = async (wt) => {
  const st = await prUpdateGit(wt, ['status', '--porcelain=v2', '--untracked-files=no', '--ignore-submodules=dirty']);
  if (!st.ok) return null;
  let n = 0;
  for (const line of st.out.split('\n').filter(Boolean)) {
    // an unstaged change (`.M`) of a submodule whose commit moved (`SC..`); a quoted path counts as a change
    const sub = (line.match(/^1 \.M SC\S\S 160000 160000 160000 \S+ \S+ ([^"].*)$/) || [])[1];
    const at = sub ? (await prUpdateGit(path.join(wt, sub), ['rev-parse', 'HEAD'])).out.trim() : '';
    const old = SHA.test(at) ? await prUpdateGit(wt, ['log', '-1', '-m', '--format=%H', '--find-object=' + at, 'HEAD', '--', ':(literal)' + sub]) : null;
    if (!old || !old.ok || !old.out.trim()) n++;
  }
  return n;
};
/**
 * Reads the version setup of a project at `commit` (a SHA or a ref): who sets the version (`.claude/bootstrap.json`)
 * and the version fields (its version file when the release sets it, else the one of changelog-validate.mjs). Returns
 * `{ by, fields }`, `{ stop: reason }` (the update cannot handle it) or `{ retry: reason }` (git could not read it).
 */
const readVersionSetup = async (root, commit) => {
  const answers = '.claude/bootstrap.json';
  const a = await prUpdateGit(root, ['show', commit + ':' + answers]);
  if (!a.ok) {
    // a missing file: git ended by itself and the commit does not list the path (the readOriginPlan() rule)
    const ls = typeof a.code === 'number' ? await prUpdateGit(root, ['ls-tree', '--name-only', commit, '--', answers]) : a;
    if (!ls.ok || ls.out.trim()) return { retry: 'cannot read ' + answers + ' at ' + commit };
  }
  const setup = versionSetupOf(a.ok ? a.out : null);
  if (setup.error) return { stop: setup.error };
  let vf = setup.file;
  if (setup.by === 'pr') {
    const cv = await prUpdateGit(root, ['show', commit + ':.claude/scripts/changelog-validate.mjs']);
    vf = versionFileOf(cv.ok ? cv.out : null);
  }
  const fields = versionFields(vf);
  if (!fields) return { stop: vf === null ? 'the VERSION_FILE value in changelog-validate.mjs is not a safe path'
    : 'the version file ' + vf + ' is not a package.json: update by hand' };
  return { by: setup.by, fields };
};
/**
 * Updates one open auto/ PR (`item` = `{ branch, number, base, head }`): merges origin/<base> into its head in a
 * temporary worktree, sets the next version, commits and pushes with no force, then moves a clean run worktree
 * forward. Returns the event fields `{ result, sha?, version?, worktree?, reason?, kind?, files? }`; `result` is
 * 'updated', 'up-to-date', 'stopped', 'skipped' or 'retry' (keep the queue entry). A git failure never throws.
 */
const updateOnePr = async (proj, item, plan) => {
  const { branch, number, base } = item, slug = branch.slice(5), root = proj.root;
  const skip = (reason) => ({ result: 'skipped', reason: redact(reason) });
  const stop = (kind, reason, extra = {}) => ({ result: 'stopped', kind, reason: redact(reason), ...extra });
  const retry = (reason) => ({ result: 'retry', reason: redact(reason) });
  // 1. the slug becomes a path that is removed later
  if (!branch.startsWith('auto/') || branch === base || !safeName(slug)) return skip('not a plan branch');
  // 2. every fetch names its refs; the merge and the version reads use this one base commit
  fence();
  const f = await prUpdateGit(root, ['fetch', '--quiet', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base,
    '+refs/heads/' + branch + ':refs/remotes/origin/' + branch]);
  if (!f.ok) return retry('git fetch failed: ' + gitLastLine(f.err));
  const hd = await prUpdateGit(root, ['rev-parse', '--verify', '-q', 'origin/' + branch + '^{commit}']);
  if (hd.out.trim() !== item.head) return retry('the branch changed');
  const bs = await prUpdateGit(root, ['rev-parse', '--verify', '-q', 'origin/' + base + '^{commit}']);
  const baseSha = bs.out.trim();
  if (!SHA.test(baseSha)) return retry('cannot read origin/' + base);
  const vs = await readVersionSetup(root, baseSha);
  if (vs.retry) return retry(vs.retry);
  if (vs.stop) return stop('version', vs.stop);
  const { by, fields } = vs;
  // 3. the run worktree: never one with the owner's work
  const wt = worktreeOf(proj, slug);
  const wtVerdict = async () => {
    if (!existsSync(wt)) return worktreeVerdict({ exists: false });
    const [br, dirty, ah] = await Promise.all([prUpdateGit(wt, ['rev-parse', '--abbrev-ref', 'HEAD']),
      changedFiles(wt),
      prUpdateGit(wt, ['rev-list', '--count', 'origin/' + branch + '..HEAD'])]);
    if (!br.ok || dirty === null || !ah.ok) return { skip: 'cannot read the run worktree' };
    let isDashRepo = false;
    try { isDashRepo = realpathSync(wt) === realpathSync(DASH_REPO); } catch {}
    return worktreeVerdict({ exists: true, isDashRepo, branch: br.out.trim(), wanted: branch,
      dirty, ahead: +ah.out.trim() || 0 });
  };
  const verdict = await wtVerdict();
  if (verdict.skip) return skip(verdict.skip);
  // 4. the temporary worktree: per PID, so two servers of one HOME never share a folder
  const dir = PR_UPDATE_DIR(proj), tmp = path.join(dir, slug + '.' + process.pid);
  if (!path.resolve(tmp).startsWith(path.resolve(dir) + path.sep)) return skip('not a plan branch');
  mkdirSync(dir, { recursive: true });
  // a plain prune also clears the records of the owner's other worktrees whose folders are gone: only when needed
  const dropTmp = async () => {
    const r = await prUpdateGit(root, ['worktree', 'remove', '--force', tmp]);
    rmSync(tmp, { recursive: true, force: true });
    if (!r.ok) await prUpdateGit(root, ['worktree', 'prune']);
  };
  if (existsSync(tmp)) await dropTmp();
  fence();
  let add = await prUpdateGit(root, ['worktree', 'add', '--detach', tmp, item.head]);
  if (!add.ok && !existsSync(tmp)) {   // a record of a folder that is gone: prune once, then try again
    await prUpdateGit(root, ['worktree', 'prune']);
    add = await prUpdateGit(root, ['worktree', 'add', '--detach', tmp, item.head]);
  }
  if (!add.ok) { await dropTmp(); return stop('git', 'git worktree add failed: ' + gitLastLine(add.err)); }
  let out, sha = null, version = null;
  // 5. merge, version, commit, check, push
  try {
    out = await (async () => {
      const abort = () => prUpdateGit(tmp, ['merge', '--abort']);
      const anc = await prUpdateGit(tmp, ['merge-base', '--is-ancestor', baseSha, 'HEAD']);
      if (anc.code === 0) return { result: 'up-to-date' };
      if (anc.code !== 1) return stop('git', 'git merge-base failed: ' + gitLastLine(anc.err));
      const readV = async (ref) => {
        const r = await prUpdateGit(tmp, ['show', ref + ':' + fields.file]);
        if (!r.ok) return undefined;
        let j;
        try { j = JSON.parse(r.out); } catch { return null; }
        return j && typeof j === 'object' && j.version !== undefined ? String(j.version) : undefined;
      };
      let mbV, headV, baseV;
      if (!fields.none) {
        const mb = await prUpdateGit(tmp, ['merge-base', 'HEAD', baseSha]);
        if (!mb.ok) return stop('git', 'git merge-base failed: ' + gitLastLine(mb.err));
        [mbV, headV, baseV] = [await readV(mb.out.trim()), await readV('HEAD'), await readV(baseSha)];
      }
      const m = await prUpdateGit(tmp, ['-c', 'merge.conflictStyle=merge', 'merge', '--no-ff', '--no-commit', baseSha]);
      if (!m.ok && !(await prUpdateGit(tmp, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).ok)
        return stop('git', 'git merge failed: ' + gitLastLine(m.err || m.out));
      const unmerged = async () => {
        const u = await prUpdateGit(tmp, ['diff', '--name-only', '-z', '--diff-filter=U']);
        return u.ok ? u.out.split('\0').filter(Boolean) : null;
      };
      const U = await unmerged();
      if (!U) { await abort(); return stop('git', 'cannot list the merge conflicts'); }
      let kind = 'none';
      if (U.length) {
        const files = U.map((p) => {
          let text = null;
          try { text = readFileSync(path.join(tmp, p), 'utf8'); } catch {}
          return { path: p, text };
        });
        kind = classifyConflicts(files, fields);
        if (kind !== 'version') { await abort(); return stop('conflict', 'merge conflict in ' + U.join(', '), { files: U }); }
        for (const x of files) writeFileSync(path.join(tmp, x.path), conflictSides(x.text).ours);
      }
      const wrote = [];
      if (!fields.none) {
        const t = targetVersion({ mergeBase: mbV, head: headV, base: baseV, by });
        if (t.error) { await abort(); return stop('version', t.error); }
        if (kind === 'version' && !t.version) {
          await abort();
          return stop('version', 'the version lines conflict, but the PR made no version step');
        }
        if (t.version) {
          for (const [file, keys] of [[fields.file, [[]]], [fields.lock, fields.lockKeys]]) {
            const fp = path.join(tmp, file);
            // the PR's author chose this file: a write through a link could change a file outside the worktree
            if (lstatSync(fp, { throwIfNoEntry: false })?.isSymbolicLink()) {
              await abort();
              return stop('version', file + ' is a symbolic link: update by hand');
            }
            let text;
            try { text = readFileSync(fp, 'utf8'); } catch {
              if (file === fields.lock) continue;
              await abort();
              return stop('version', 'cannot read ' + file + ' after the merge');
            }
            // a lock file with no version at these keys (another package's lock): nothing to follow
            if (file === fields.lock && hasVersion(text, keys) === false) continue;
            const nt = setVersion(text, t.version, keys);
            if (nt === null) { await abort(); return stop('version', 'cannot write the version in ' + file + ' without changing its format'); }
            if (nt !== text) { writeFileSync(fp, nt); wrote.push(file); }
          }
          version = t.version;
        }
      }
      const toAdd = [...new Set([...U, ...wrote])];
      if (toAdd.length) {
        const a = await prUpdateGit(tmp, ['add', '--', ...toAdd]);
        if (!a.ok) { await abort(); return stop('git', 'git add failed: ' + gitLastLine(a.err)); }
      }
      const left = await unmerged();
      if (!left || left.length) { await abort(); return stop('git', 'conflicts are left after the version fix'); }
      const c = await prUpdateGit(tmp, ['commit', '--no-verify', '-m', updateMessage(base, branch, version)]);
      if (!c.ok) { await abort(); return stop('git', 'git commit failed: ' + gitLastLine(c.err || c.out)); }
      // the PR must still be open on this base with the same head: no push to a PR that left the queue's conditions
      const pv = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + number, '--jq', '{merged_at, state, baseRefName: .base.ref, head: .head.sha}']);
      const lr = await prUpdateGit(tmp, ['ls-remote', 'origin', 'refs/heads/' + branch]);
      if (!pv.ok) return retry('cannot read the PR: ' + ghProblem(pv.output));
      if (!lr.ok) return retry('git ls-remote failed: ' + gitLastLine(lr.err));
      let pj = null;
      try { pj = JSON.parse(pv.out); } catch {}
      if (!pj || typeof pj !== 'object') return retry('gh gave no PR data');
      const remoteHead = (lr.out.match(/^([0-9a-f]{40})\s/) || [])[1] || '';
      if (pj.merged_at || pj.state === 'closed' || pj.baseRefName !== base || (pj.head && pj.head !== item.head) || remoteHead !== item.head)
        return skip('the PR changed during the update');
      sha = (await prUpdateGit(tmp, ['rev-parse', 'HEAD'])).out.trim();
      fence();
      const p = await prUpdateGit(tmp, ['push', '--no-verify', 'origin', 'HEAD:refs/heads/' + branch]);
      if (!p.ok) {
        // a push to the branch between the check and the push: the next tick tries again on the new head
        const again = await prUpdateGit(tmp, ['ls-remote', 'origin', 'refs/heads/' + branch]);
        const nowHead = (again.ok && again.out.match(/^([0-9a-f]{40})\s/) || [])[1] || '';
        if (nowHead && nowHead !== item.head) return retry('the branch changed');
        return stop('git', 'git push refused: ' + p.err.split('\n').slice(-3).join(' '));
      }
      return { result: 'updated', sha, ...(version ? { version } : {}) };
    })();
  } finally { await dropTmp(); }
  if (out.result !== 'updated') return out;
  // 6. a clean run worktree moves forward; a run or a chat may have started since step 3
  if (!verdict.use) return { ...out, worktree: 'none' };
  const now = await prUpdateBusy(proj, slug, plan, Date.now()) ? { skip: 'a run or a chat works in it' } : await wtVerdict();
  if (!now.use) return { ...out, worktree: 'not moved: ' + redact(now.skip || 'the run worktree is gone') };
  fence();
  const ff = await prUpdateGit(wt, ['merge', '--ff-only', sha]);
  return { ...out, worktree: ff.ok ? 'moved' : 'not moved: ' + redact(gitLastLine(ff.err)) };
};
/**
 * Watcher step 8: reads the open PRs of each merged base, queues the open auto/ PRs on it, and updates at most
 * PR_UPDATES_PER_TICK of them (and none after PR_UPDATE_BUDGET_MS). Each result is saved, then written as a
 * `pr-update` event, then a stop rings one notification (state, event, notification: a crash never repeats one).
 */
const updateQueuedPrs = async (proj, next, bySlug) => {
  const start = Date.now(), dir = PR_UPDATE_DIR(proj);
  mkdirSync(dir, { recursive: true });
  // 0. the folders of a server that died and the lock files that nobody holds
  let removeFailed = false;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) {
      const pid = +((name.match(/\.(\d+)$/) || [])[1] || 0);
      if (!pid || pidAlive(pid)) continue;
      fence();
      const r = await prUpdateGit(proj.root, ['worktree', 'remove', '--force', full]);
      rmSync(full, { recursive: true, force: true });
      if (!r.ok) removeFailed = true;
    } else if (name.endsWith('.lock') && !prUpdateHeld(proj, name.slice(0, -5))) {
      try { unlinkSync(full); } catch {}
    } else if (/\.lock\.\d+$/.test(name) && !pidAlive(+name.match(/\.(\d+)$/)[1])) {
      // the temporary file of takePrLock() of a server that died between its write and its unlink
      try { unlinkSync(full); } catch {}
    }
  }
  if (removeFailed) await prUpdateGit(proj.root, ['worktree', 'prune']);
  const baseInfo = new Map(), baseFailed = new Set();
  // fetch the base, read its version file and its open PRs: { fields, open }, { stop: reason, open } or { failed: true }
  const readBase = async (base) => {
    fence();
    const f = await prUpdateGit(proj.root, ['fetch', '--quiet', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base]);
    if (!f.ok) return { failed: true };
    const vs = await readVersionSetup(proj.root, 'origin/' + base);
    if (vs.retry) return { failed: true };
    const r = await listOpenPrs(proj, base);
    if (!r.ok) return { failed: true };
    return vs.stop ? { open: r.prs, stop: vs.stop } : { fields: vs.fields, open: r.prs };
  };
  // a version file that the update cannot handle stops the whole base: one event and one notification per merge
  const baseStop = (base, after, reason) => {
    delete next.prBases[base];
    for (const [b, e] of Object.entries(next.prUpdates)) if (e.base === base) delete next.prUpdates[b];
    saveWatch(proj, next);
    const ev = { type: 'pr-update', number: null, branch: null, base, after, result: 'stopped', kind: 'version', reason: redact(reason) };
    addEvents(proj, [ev]);
    // `prupdate` only makes the notifier's group key unique per base, so a second stop does not replace the first
    notifyMac(proj, { title: (proj.short || proj.name) + ' · PR update stopped · ' + base, subtitle: base,
      message: ev.reason + '. ' + stopHint('version') }, '?prupdate=' + encodeURIComponent(proj.name + '/' + base));
  };
  // a queue record older than PR_UPDATE_MAX_MS is dropped, also when its base cannot be read (a deleted base branch)
  const expired = (at) => Date.now() - Date.parse(at) > PR_UPDATE_MAX_MS;
  // 1. each merged base: queue its open auto/ PRs
  for (const [base, rec] of Object.entries(next.prBases)) {
    const info = await readBase(base);
    if (info.stop) {
      // no open auto/ PR on the base: nothing stops, so no event and no notification
      if (prsToUpdate(info.open, { number: rec.after, branch: rec.branch, base }).length) baseStop(base, rec.after, info.stop);
      else { delete next.prBases[base]; saveWatch(proj, next); }
      continue;
    }
    if (info.failed) {   // the base stays queued for the next tick, for at most PR_UPDATE_MAX_MS
      if (expired(rec.at)) { delete next.prBases[base]; saveWatch(proj, next); }
      baseFailed.add(base);
      continue;
    }
    baseInfo.set(base, info);
    for (const it of prsToUpdate(info.open, { number: rec.after, branch: rec.branch, base }))
      next.prUpdates[it.branch] = { ...next.prUpdates[it.branch], number: it.number, base, after: rec.after, at: rec.at, head: it.head };
    delete next.prBases[base];
    saveWatch(proj, next);
  }
  // 2. the bases of the PRs that wait from an earlier tick
  for (const base of new Set(Object.values(next.prUpdates).map((e) => e.base))) {
    if (baseInfo.has(base) || baseFailed.has(base)) continue;
    const info = await readBase(base);
    if (info.stop) {
      baseStop(base, (Object.values(next.prUpdates).find((e) => e.base === base) || {}).after ?? null, info.stop);
      continue;
    }
    if (info.failed) baseFailed.add(base);
    else baseInfo.set(base, info);
  }
  // 3. the updates, in queue order
  let ran = 0, updated = false;
  const finish = (branch, e, r) => {
    delete next.prUpdates[branch];
    // the chat shows the last stop of the branch while its head is still e.head; any other result clears it
    if (r.result === 'stopped') next.prStops[branch] = { at: new Date().toISOString(), head: e.head || null, kind: r.kind || null,
      reason: r.reason || null, files: Array.isArray(r.files) ? r.files.slice(0, 20) : [] };
    else delete next.prStops[branch];
    saveWatch(proj, next);
    const { result, ...rest } = r;
    const ev = { type: 'pr-update', number: e.number, branch, base: e.base, after: e.after, result, ...rest };
    addEvents(proj, [ev]);
    if (result === 'stopped') {
      const slug = branch.slice(5), plan = bySlug.get(slug);
      notifyMac(proj, notifyParts(proj, slug, { ...plan, pr: { number: e.number } }, 'PR needs a merge', ev.reason + '. ' + stopHint(ev.kind)),
        selQuery(proj, slug));
    }
  };
  for (const [branch, e] of Object.entries(next.prUpdates)) {
    const info = baseInfo.get(e.base);
    if (!info) {
      if (expired(e.at))
        finish(branch, e, { result: 'skipped', reason: redact('not updated for 24 hours: ' + (e.lastReason || 'cannot read origin/' + e.base + ' or its open PRs')) });
      continue;
    }
    // closed, merged, moved to another base, or a fork: dropped with no event
    const row = prsToUpdate(info.open, { number: null, branch: null, base: e.base }).find((x) => x.branch === branch);
    if (!row) { delete next.prUpdates[branch]; saveWatch(proj, next); continue; }
    e.head = row.head;
    e.number = row.number;
    const slug = branch.slice(5);
    if (!safeName(slug)) { finish(branch, e, { result: 'skipped', reason: 'not a plan branch' }); continue; }
    if (expired(e.at)) {
      finish(branch, e, { result: 'skipped', reason: redact('not updated for 24 hours: ' + (e.lastReason || 'no reason')) });
      continue;
    }
    if (ran >= PR_UPDATES_PER_TICK || Date.now() - start >= PR_UPDATE_BUDGET_MS) continue;
    if (prUpdateHeld(proj, slug)) { e.lastReason = 'held'; continue; }
    const release = holdPrLock(proj, slug);
    if (!release) { e.lastReason = 'held'; continue; }
    try {
      const plan = bySlug.get(slug);
      if (await prUpdateBusy(proj, slug, plan, Date.now())) { e.lastReason = 'busy'; continue; }
      ran++;
      const r = await updateOnePr(proj, { branch, number: e.number, base: e.base, head: e.head }, plan);
      if (r.result === 'retry') { e.lastReason = r.reason; continue; }
      if (r.result === 'updated') updated = true;
      finish(branch, e, r);
    } finally { release(); }
  }
  saveWatch(proj, next);
  // 4. the PR tabs show the new heads
  if (updated) {
    const c = prLists[proj.root];
    if (c && c.loading) await c.loading;
    await refreshPrList(proj);
  }
};

  return { routes: [], prUpdateHeld, prUpdateBusy, holdPrLock, updateQueuedPrs };
}
