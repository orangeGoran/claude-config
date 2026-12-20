// The route module of the Stop action: POST /api/stop-run stops the live run of a plan.
// The server gives its functions in through the context (`server.mjs`, `CTX`).
// Pure helpers: ./stop-run.mjs. Guide: docs/plans-dashboard.md, "Stop a run".
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stopProcesses, stoppedReport } from './stop-run.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const STOP_RUN_NEEDS = ['json', 'planPost', 'loadRuns', 'invalidateState'];

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/**
 * Makes the stop area of one server from the server context `ctx` (the keys of STOP_RUN_NEEDS).
 * Gives `{ routes, stopRun }`. `stopRun(proj, slug, opts)` gives `[code, body]`:
 * - A pipeline plan: stops the session chain of `<autoRunsDir>/<slug>-chain.pid`, each process with
 *   `skill-auto-pipeline <slug>.md` in its command line, and their child processes; then marks the run report with
 *   stoppedReport() and removes the chain pid file. ▶ Resume continues the run in its worktree.
 * - A generic plan: stops the launcher pid of runs.json and its child processes.
 * - 409 when no process of the run lives; 500 when the process list cannot be read.
 * `opts` goes to stopProcesses() (a test gives `graceMs`).
 */
export function stopRunRoutes(ctx) {
  const stopRun = async (proj, slug, opts = {}) => {
    let roots = [], mark = '';
    const pidFile = proj.hasPipeline ? path.join(proj.autoRunsDir, slug + '-chain.pid') : null;
    if (proj.hasPipeline) {
      const pid = parseInt(existsSync(pidFile) ? readFileSync(pidFile, 'utf8') : '', 10);
      if (pid > 1) roots = [pid];
      mark = 'skill-auto-pipeline ' + slug + '.md';
    } else {
      const r = ctx.loadRuns(proj)[slug];
      if (r && r.pid > 1 && r.exitCode == null) roots = [r.pid];
    }
    const stopped = await stopProcesses({ roots, mark, ...opts });
    if (!stopped) return [500, { ok: false, output: 'The process list could not be read, so nothing was stopped.' }];
    if (!stopped.length) return [409, { ok: false, output: 'No live process of this run was found: the run is not running.' }];
    if (proj.hasPipeline) {
      const report = path.join(proj.autoRunsDir, slug + '.md');
      try { writeFileSync(report, stoppedReport(readFileSync(report, 'utf8'), stamp())); } catch {}
      try { unlinkSync(pidFile); } catch {}
    }
    ctx.invalidateState(proj);
    return [200, { ok: true, stopped: stopped.length }];
  };

  const routes = [
    { method: 'POST', path: '/api/stop-run', handler: ctx.planPost(async ({ res, b, proj }) => {
      const [code, body] = await stopRun(proj, b.slug);
      return ctx.json(res, code, body);
    }) },
  ];
  return { routes, stopRun };
}
