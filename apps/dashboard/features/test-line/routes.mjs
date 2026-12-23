// The route module of the 🧪 Test line: GET /api/test-line (the line of the machine) and POST /api/test-budget
// (the test core budget setting). It reads only the pool folder, so it stays fast under load.
// Guide: docs/plans-dashboard.md, "Test line".
import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { lineNow, machineCores, saveBudget } from '../../core/test-line.mjs';
import { redact } from '../../core/watch.mjs';
import { chatOf, lineRuns, parentsOf, whoOf } from './line-rows.mjs';
import { branchSuite } from './branch-suite.mjs';
import { liveRuns } from './live-runs.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const TEST_LINE_NEEDS = ['json', 'ENV', 'allProjects', 'tilde', 'holdsLock', 'fence', 'pipelineBase', 'worktreeOf', 'gitIn',
  'gitRaw', 'dashPushNow', 'longSprints', 'sprintsLoad', 'loadJson', 'notifyMac', 'CENTRAL', 'pidAlive', 'chatNow', 'addEvents', 'workersNow'];

/** Gives a Map pid → parent pid of all processes (`ps -A -o pid=,ppid=`), or an empty Map when ps fails or takes over 2 s. */
const psParents = () => new Promise((resolve) => {
  execFile('ps', ['-A', '-o', 'pid=,ppid='], { timeout: 2000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => resolve(e ? new Map() : parentsOf(out)));
});

/** Gives the real path of `p`, or `p` itself when it cannot be resolved (a deleted folder). */
const realOf = (p) => { try { return realpathSync(p); } catch { return p; } };

/**
 * Makes the test-line area of one server from the server context `ctx` (the keys of TEST_LINE_NEEDS).
 * Gives `{ routes }`:
 * - `GET /api/test-line` → `{ cores, budget, defaultBudget, saved, used, oldSlots, tickets, runs, waitingRuns }`; each
 *   ticket gets `project`, `slug` (whoOf) and `folder` (the root with ~, null with no root). Each run gets `chat`: the
 *   key of the open dashboard chat whose claude started it (chatOf over `parents()`, read only while a run and a chat
 *   exist), else null. An error gives 500.
 * - `GET /api/test-line/live` → `{ jobs, log }` of liveRuns(): the live status of each running part of this computer and
 *   the start and end log. Only the open drawer reads it (it runs `ps`). An error gives 500.
 * - `POST /api/test-budget` with `{"cores": n}` (a whole number from 1 to the cores) writes budget.json; `{"cores": null}`
 *   deletes it. Any other body gives 400; a write error gives 500.
 * - `GET /api/suite` → `{ branches }` (the rows of the branch suites, `suite.view()`; `mergeBack: true` on the row of
 *   an ended sprint branch that a merge-back run holds, which has no ▶ Run now). An error gives 500.
 * - `POST /api/suite/run` with `{"project": "<name>", "branch": "<branch>"}` → the code and body of `suite.runNow()`;
 *   a bad body gives 400.
 * `suite` is the branch suites of the server (branchSuite(ctx) by default; a test passes a fake). It is also given back,
 * so the watcher reaches it through `ctx.suiteNow()`. The branch suites read the test workers through `ctx.workersNow()`
 * (the worker book of the test-workers feature, or null), for the spill start of a project with test workers.
 */
export function testLineRoutes(ctx, { suite = branchSuite(ctx, {}), parents = psParents, live = liveRuns(ctx.ENV) } = {}) {
  const fail = (res, e) => {
    console.log('test line: ' + redact(e?.message || String(e)));
    return ctx.json(res, 500, { error: 'test line error' });
  };

  /** Gives `runs` with `chat` set on each run: the chat key of its claude process, else null. */
  const withChats = async (runs) => {
    const chatPids = new Map();
    for (const [key, ch] of ctx.chatNow().chats) if (ch?.child?.pid) chatPids.set(ch.child.pid, key);
    const tree = runs.length && chatPids.size ? await parents() : new Map();
    return runs.map((r) => ({ ...r, chat: chatOf(r.pid, tree, chatPids) }));
  };

  /** Gives `tickets` with `project`, `slug` and `folder` set on each ticket. */
  const withWho = (tickets) => {
    const projects = ctx.allProjects();
    // one realpath per path and request: whoOf compares each ticket with every project
    const reals = new Map();
    const real = (p) => { if (!reals.has(p)) reals.set(p, realOf(p)); return reals.get(p); };
    return tickets.map((t) => {
      const who = t.root ? whoOf(t.root, projects, real) : null;
      return { ...t, project: who?.project ?? null, slug: who?.slug ?? null, folder: t.root ? ctx.tilde(t.root) : null };
    });
  };

  const routes = [
    { method: 'GET', path: '/api/test-line', handler: async ({ res }) => {
      try {
        const line = lineNow(ctx.ENV, machineCores());
        const tickets = withWho(line.tickets);
        const runs = await withChats(lineRuns(tickets, Date.now()));
        return ctx.json(res, 200, { ...line, tickets, runs, waitingRuns: runs.filter((r) => r.waiting > 0).length });
      } catch (e) {
        return fail(res, e);
      }
    } },
    { method: 'GET', path: '/api/test-line/live', handler: async ({ res }) => {
      try {
        return ctx.json(res, 200, await live(withWho(lineNow(ctx.ENV, machineCores()).tickets)));
      } catch (e) {
        return fail(res, e);
      }
    } },
    { method: 'POST', path: '/api/test-budget', handler: async ({ res, b }) => {
      const cores = machineCores();
      const n = b && typeof b === 'object' && !Array.isArray(b) ? b.cores : undefined;
      if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= cores))
        return ctx.json(res, 400, { error: `cores must be a whole number from 1 to ${cores}, or null` });
      try {
        const { budget, saved } = saveBudget(ctx.ENV, cores, n);
        return ctx.json(res, 200, { ok: true, budget, saved });
      } catch (e) {
        return fail(res, e);
      }
    } },
    { method: 'GET', path: '/api/suite', handler: async ({ res }) => {
      try {
        return ctx.json(res, 200, { branches: suite.view(ctx.allProjects()) });
      } catch (e) {
        console.log('branch suite: ' + redact(e?.message || String(e)));
        return ctx.json(res, 500, { error: 'suite error' });
      }
    } },
    { method: 'POST', path: '/api/suite/run', handler: async ({ res, b }) => {
      const ok = b && typeof b === 'object' && !Array.isArray(b);
      const project = ok ? b.project : null, branch = ok ? b.branch : null;
      if (typeof project !== 'string' || !project || typeof branch !== 'string' || !branch)
        return ctx.json(res, 400, { ok: false, error: 'project and branch are needed' });
      try {
        const r = await suite.runNow(project, branch);
        return ctx.json(res, r.code, r.body);
      } catch (e) {
        console.log('branch suite: ' + redact(e?.message || String(e)));
        return ctx.json(res, 500, { ok: false, error: 'suite error' });
      }
    } },
  ];
  return { routes, suite };
}
