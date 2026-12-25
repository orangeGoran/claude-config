// The merge session of a sprint worktree: when the merge of the base branch into sprint/<name> stops on a conflict
// (./sprint-merge.mjs), the conductor starts a Claude session there that runs /merge-parent <base> (POST
// /api/sprint/merge-session, dash sprint-merge-session). It is a project chat whose folder is the sprint worktree, not a
// lead chat, so no hook limits its edits. Guide: docs/plans-dashboard.md, "Sprints".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import path from 'node:path';
import { sprintBranchName } from './sprints.mjs';
import { redact } from '../../core/watch.mjs';

/** The states of a session that still owns its worktree: no second session and no server merge starts there. */
const OPEN = ['working', 'asks'];

/**
 * Gives the extra `claude` arguments of a merge session: `{ args, allow, deny }`. The deny rules refuse each `git push`
 * of the session: only merge-parent.mjs pushes, and it never forces. `skillsDir` is the folder of the global skills.
 * Example: `mergeSessionArgs({ sprint: 'demo', base: 'main' }, '/Users/ana/.claude/skills')`.
 */
export function mergeSessionArgs({ sprint, base }, skillsDir) {
  const text = 'The dashboard started this session in the worktree of ' + sprintBranchName(sprint) + ' to solve the conflict of the merge of ' + base + '. '
    + 'Only merge-parent.mjs pushes. Never run git push yourself, never force-push in any way, and never rebase, reset, stash or abort the merge. '
    + 'When a conflict needs a product decision (the two sides want different behavior, a different contract or different data), do not choose: '
    + 'leave the merge open, ask in a chat message (the facts, one example with real values, the options, your recommendation) and end your turn. '
    + 'The owner answers in this chat; then go on and finish the merge.';
  return {
    args: ['--append-system-prompt', text],
    allow: ['Bash(node ' + path.join(skillsDir, 'merge-parent', 'merge-parent.mjs') + ':*)', 'Bash(git add:*)'],
    deny: ['Bash(git push)', 'Bash(git push *)', 'Bash(git -C * push*)', 'Bash(git -c * push*)', 'Bash(git --* push*)'],
  };
}

/**
 * Makes the merge sessions of one server from the server context `ctx` and `merge` (sprintMerge()). The record of the
 * last session of a repo is `session` in its entry of `sprint-merge.json`: `{ slug, state, base, baseTip, port, at }`.
 * `state` is `working`, `asks` (the turn ended and the merge is still open), `merged` or `stopped`.
 * Gives `{ start, tick, holds }`:
 * - `start(group, name, proj)`: starts the session; gives a promise of `{ code, body }`.
 * - `tick(group)`: the watcher step; sends one `sprint-merge-session` event when the work of a session ended.
 * - `holds(group, name, project)`: true while a session owns the sprint worktree.
 */
export function sprintSession(ctx, { merge }) {
  /** The starts that run now: `<group>/<name>/<project>` (checked and set with no await between). */
  const starting = new Set();
  /** The sessions with no live turn at the last tick, when this process saw no result of them (a reconnect can be late). */
  const quietOnce = new Set();
  const keyOf = (group, name, project) => group + '/' + name + '/' + project;
  /** Gives the session record of the entry `e` when this dashboard (by its port) runs that chat, else null. */
  const recordOf = (e) => (e && e.session && e.session.port === ctx.PORT ? e.session : null);
  const chatOf = (proj, rec) => ctx.chats.get(proj.name + '/' + rec.slug);
  /** Tells if the chat of the record `rec` works: a turn, a permission ask or a background task. */
  const working = (proj, rec) => {
    const ch = chatOf(proj, rec);
    return !!(ch && (ch.busy || ch.waits.size || ch.bg.size)) || ctx.parkedWorking(proj.name + '/' + rec.slug);
  };
  const mergeOpen = async (wt) => (await ctx.gitRaw(wt, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0;

  const holds = (group, name, project) => {
    if (starting.has(keyOf(group, name, project))) return true;
    const rec = recordOf(merge.lastOf(group, name)[project]);
    return !!rec && OPEN.includes(rec.state);
  };

  /** Refuses with an answer that the conductor can read (`ok: false`). */
  const refuse = (output) => ({ code: 200, body: { ok: false, output } });

  const start = async (group, name, proj) => {
    const last = merge.lastOf(group, name)[proj.name] || {}, rec = recordOf(last), key = keyOf(group, name, proj.name);
    if (starting.has(key)) return refuse('a merge session of ' + proj.name + ' starts now');
    if (rec && (OPEN.includes(rec.state) || working(proj, rec)))
      return refuse('a merge session is open in this sprint worktree: chat ' + rec.slug + ' of ' + proj.name + (rec.state === 'asks' ? ' waits for the owner' : ''));
    if (merge.running(group, name, proj.name)) return refuse('a merge of ' + proj.name + ' runs now: try again');
    if (last.result !== 'conflicts') return { code: 409, body: { error: 'the last merge of ' + proj.name + ' has no conflict: run dash sprint-merge first' } };
    starting.add(key);
    try {
      const wt = merge.worktree(proj, name), base = ctx.pipelineBase(proj);
      const bad = await merge.prepare(proj, name);
      if (bad) return refuse(bad.busy ? 'git work of ' + proj.name + ' runs now: try again' : bad.reason);
      if (await mergeOpen(wt)) return refuse('a merge is open in ' + ctx.tilde(wt) + ': finish it by hand first');
      // the last session of this worktree is idle: it closes. Any other Claude that works there keeps the worktree
      if (rec && chatOf(proj, rec)) ctx.chatEnd(proj, rec.slug);
      else if (await ctx.pipelineLive(proj, 'sprint-' + name)) return refuse('another Claude session works in ' + ctx.tilde(wt));
      const baseTip = last.baseTip || (await ctx.gitRaw(proj.root, ['rev-parse', 'refs/remotes/origin/' + base])).out.trim();
      const title = 'Merge ' + base + ' into ' + sprintBranchName(name);
      // Auto: nobody watches this chat, so a permission card would stop the merge; the deny rules of mergeSessionArgs() still apply
      const r = await ctx.projectChatNow().projectChatStart(proj, { type: 'ask', text: '/merge-parent ' + base, mode: 'auto' },
        { title, aiTitle: title, dir: wt, mergeSession: { sprint: name, base } });
      if (!r.ok) return refuse(r.output);
      const saved = await merge.save(group, name, proj.name, { session: { slug: r.slug, state: 'working', base, baseTip, port: ctx.PORT, at: new Date().toISOString() } });
      // a session with no record could get a twin: it does not go on
      if (!saved) { ctx.chatEnd(proj, r.slug); return refuse('the session could not be saved: see the server log'); }
      return { code: 200, body: { ok: true, project: proj.name, base, chat: r.slug } };
    } finally { starting.delete(key); }
  };

  /** Gives how the work of the session `rec` ended: `asks`, `merged` (origin/sprint/<name> holds the base tip) or `stopped`. */
  const outcome = async (proj, name, rec) => {
    if (await mergeOpen(merge.worktree(proj, name))) return 'asks';
    const has = await ctx.gitRaw(proj.root, ['merge-base', '--is-ancestor', rec.baseTip, 'refs/remotes/origin/' + sprintBranchName(name)]);
    return has.code === 0 ? 'merged' : 'stopped';
  };

  /** One session of tick(). */
  const check = async (group, name, proj, rec) => {
    const key = keyOf(group, name, proj.name);
    const to = (state) => merge.save(group, name, proj.name, { session: { ...rec, state } });
    if (working(proj, rec)) {
      quietOnce.delete(key);
      if (rec.state !== 'working') await to('working');   // the owner wrote in the chat: its next end is a new event
      return;
    }
    if (rec.state === 'merged' || rec.state === 'stopped') return;
    if (rec.state === 'working' && !chatOf(proj, rec)?.turnsEnded && !quietOnce.has(key)) { quietOnce.add(key); return; }
    quietOnce.delete(key);
    const state = await outcome(proj, name, rec);
    if (state === rec.state || working(proj, rec) || !(await to(state))) return;
    ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-merge-session', sprint: name, repo: proj.name, base: rec.base, state, chat: rec.slug }]);
    // the normal merge run saves the new result, counts the behind commits again and frees the waiting plans
    if (state === 'merged') merge.mergeRepo(group, name, proj, 'command');
    else if (ctx.canNotify()) ctx.notifyMac(proj, { title: group + ' · sprint ' + name, subtitle: proj.name,
      message: state === 'asks' ? 'The merge session waits for your answer.' : 'The merge session ended with no merge.' },
    '?sel=' + encodeURIComponent(proj.name + '/' + rec.slug));
  };

  const tick = async (group) => {
    for (const [name, repos] of Object.entries(merge.stateOf(group)))
      for (const [project, e] of Object.entries(repos || {})) {
        const rec = recordOf(e);
        const proj = rec && !starting.has(keyOf(group, name, project)) && ctx.allProjects().find((p) => p.name === project && p.group === group);
        if (!proj) continue;
        try { await check(group, name, proj, rec); } catch (err) {
          if (err === ctx.LOST_LOCK) throw err;
          console.log('merge session ' + group + '/' + name + ': ' + redact(String((err && err.message) || err)));
        }
      }
  };

  return { start, tick, holds };
}
