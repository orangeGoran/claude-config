// The git work of POST /api/sprint/branch (dash sprint-branch): makes the branch sprint/<name> of a long sprint on
// origin of every pipeline repo of the group, from origin/<base>. Guide: docs/plans-dashboard.md, "Sprints".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { safeSprintName, sprintBranchName } from './sprints.mjs';

/**
 * Reads the `.claude/bootstrap.json` of the repo `root`. Gives `{ ok: true, json }` with the parsed object, or with
 * `json: null` when the file is missing (ENOENT); gives `{ ok: false }` when the file cannot be read (any other error,
 * for example a `.claude` folder with no access), is not JSON, or is not a JSON object.
 * Example: a repo with `{ "registry": { "role": "backend" } }` gives `{ ok: true, json: { registry: { role: 'backend' } } }`.
 */
export function readBootstrap(root) {
  const f = path.join(root, '.claude', 'bootstrap.json');
  let text;
  // read the file directly: existsSync() also says false when a folder cannot be opened, and that is not "no file"
  try { text = readFileSync(f, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? { ok: true, json: null } : { ok: false }; }
  let cfg;
  try { cfg = JSON.parse(text); } catch { return { ok: false }; }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return { ok: false };
  return { ok: true, json: cfg };
}

/**
 * Gives the deploy-branch check of the repo `root` for the branch `branch` (D3): `null` when the branch is no deploy
 * branch, `'deploy'` when `git.prod` or `git.staging` of its `.claude/bootstrap.json` names it (lower case, a leading
 * `refs/heads/` taken off), `'unread'` when the file cannot be read (readBootstrap() fails) or its `git` value is not an
 * object. A missing file, a missing or null `git` key and an empty value mean no deploy branch.
 */
const deployCheck = (root, branch) => {
  const read = readBootstrap(root);
  if (!read.ok) return 'unread';
  if (!read.json) return null;
  const git = read.json.git;
  if (git == null) return null;
  if (typeof git !== 'object' || Array.isArray(git)) return 'unread';
  const norm = (v) => String(v).trim().replace(/^refs\/heads\//i, '').toLowerCase();
  const want = norm(branch);
  return ['prod', 'staging'].some((k) => typeof git[k] === 'string' && git[k].trim() && norm(git[k]) === want) ? 'deploy' : null;
};

/**
 * Makes the handler of POST /api/sprint/branch from the server context `ctx` and `load` (loadSprints() of
 * features/sprints/routes.mjs). The handler takes the body `{ group, name }` and gives `{ code, body }`.
 * It works only for an active or paused long sprint with no errors, in a group with a pipeline repo, in the dashboard
 * that owns the conductors. For each pipeline repo of the group, one after the other, it fetches origin/<base> and
 * pushes it as sprint/<name> with a create-only push (an existing branch is never moved). Each repo gives
 * `{ project, base, result }` with `result` `made`, `exists` or `failed` (then `cause`, a fixed text: no git output).
 * The body is `{ ok, branch, repos }`; `ok` is false when a repo failed. Running it again is safe.
 * Example: group acme, active long sprint lang-demo → `acme-api: made sprint/lang-demo from origin/develop`,
 * `acme-web: made sprint/lang-demo from origin/main`; the second call gives `exists` for both.
 */
export function sprintBranch(ctx, { load }) {
  return async (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String((b && b.group) || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const s = load(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const st = s.sprint.status;
    if (st !== 'active' && st !== 'paused') return no(409, 'sprint ' + name + ' is ' + (st || 'without a good Status line') + ': only an active or paused sprint gets its branches');
    // the errors first: a bad Kind line reads as short, and its error names the real cause
    if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
    if (s.sprint.kind !== 'long') return no(409, 'sprint ' + name + ' is short: only a long sprint gets a branch');
    const projects = ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);
    if (!projects.length) return no(409, 'the group has no pipeline repo');
    // the live feature objects: the conductor feature is built after the sprints feature
    const conductor = ctx.conductorNow();
    if (!conductor.ownsConductors()) return { code: 200, body: { ok: false, output: conductor.NOT_OWNER } };
    const push = ctx.dashPushNow();
    const branch = sprintBranchName(name);
    const repos = [];
    for (const p of projects) repos.push(await oneRepo(ctx, push, p, branch));
    return { code: 200, body: { ok: repos.every((r) => r.result !== 'failed'), branch, repos } };
  };
}

/**
 * Makes `branch` on origin of the project `p` from origin/<base> (D2, D3), under the root lock of dash push (`push`:
 * `busyOf`, `busySet`, `pushCause`). Gives `{ project, base, result, cause? }`.
 */
async function oneRepo(ctx, push, p, branch) {
  const base = ctx.pipelineBase(p);
  const root = p.root;
  const out = (result, cause) => (cause ? { project: p.name, base, result, cause } : { project: p.name, base, result });
  const log = (step, cause) => console.log('sprint branch ' + p.name + ': ' + step + ' failed (' + cause + ')');
  const deploy = deployCheck(root, branch);
  if (deploy === 'deploy') return out('failed', branch + ' is a deploy branch of ' + p.name);
  if (deploy === 'unread') return out('failed', 'cannot read .claude/bootstrap.json of ' + p.name);
  // the root lock of dash push: checked and taken with no await between
  const held = push.busyOf(root);
  if (held.push || held.pulls > 0) return out('failed', 'a git step of ' + p.name + ' runs: try again');
  push.busySet(root, { ...held, push: true });
  try {
    const originRef = 'refs/remotes/origin/' + base;
    if (!(await ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + base + ':' + originRef])).ok) {
      log('fetch', 'git fetch failed');
      return out('failed', 'cannot fetch origin/' + base);
    }
    const look = () => ctx.gitRaw(root, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/' + branch]);
    const fetchBranch = () => ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':refs/remotes/origin/' + branch]);
    const first = await look();
    if (first.code === 0) { await fetchBranch(); return out('exists'); }
    if (first.code !== 2) { log('ls-remote', 'cannot read origin'); return out('failed', 'cannot read origin'); }
    const sha = await ctx.gitIn(root, ['rev-parse', originRef]);
    if (!sha.ok || !sha.out) { log('rev-parse', 'no origin/' + base); return out('failed', 'cannot fetch origin/' + base); }
    // create-only (D2): an empty expected value fails the push when the branch is on origin already
    const pushed = await ctx.gitIn(root, ['push', '--force-with-lease=refs/heads/' + branch + ':', 'origin', sha.out + ':refs/heads/' + branch]);
    if (!pushed.ok) {
      // another client can have made the branch between the read and the push
      if ((await look()).code === 0) { await fetchBranch(); return out('exists'); }
      const cause = push.pushCause(pushed.err, branch);
      log('push', cause);
      return out('failed', cause);
    }
    await fetchBranch();
    return out('made');
  } finally {
    push.busySet(root, { ...push.busyOf(root), push: false });
  }
}
