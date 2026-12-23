// The route module of the epics: GET /api/epics, and the timer that reads the epics from GitHub. The server gives its
// functions in through the context (`server.mjs`, `CTX`). Guide: docs/plans-dashboard.md, "Epics".
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoOf } from '../../core/groups.mjs';
import { epicsReader } from './epics-read.mjs';
import { epicsView } from './epics.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const EPICS_NEEDS = ['json', 'CENTRAL', 'loadJson', 'writeJsonFile', 'allProjects', 'fullState', 'pipelineRunInfo',
  'prLists', 'refreshPrList', 'gh', 'ghProblem', 'listSubIssues', 'questionsState', 'groupProjects', 'poQuestions',
  'holdsLock', 'redact', 'WATCH_MS', 'TEST_TICK', 'STALE_RUN_MS'];

// the timer looks each minute if a refresh is due (DASH_EPICS_MS), and one time soon after the start
const CHECK_MS = 60000;
const FIRST_CHECK_MS = 10000;

/**
 * Makes the epics area from the server context `ctx` (the keys of EPICS_NEEDS). Gives `{ routes, reader }`:
 * - `routes`: the row `GET /api/epics`: the epicsView() of the saved reads and of the plans now, plus `everyMs`. It never
 *   reads issues from GitHub; it waits only for the first PR list of a project. An error gives 500.
 * - `reader`: the epicsReader(). Its timer runs only with the watcher on, and not with DASH_TEST_TICK=1.
 */
export function epicsRoutes(ctx) {
  const reader = epicsReader(ctx);

  const body = async () => {
    const cache = reader.load(), projects = ctx.allProjects();
    // after a restart the PR lists are empty, and a plan with an open PR would show as "not started"
    await Promise.all(projects.filter((p) => repoOf(p.issuesUrl) && !ctx.prLists[p.root]?.at).map((p) => ctx.refreshPrList(p)));
    const state = await ctx.fullState();
    const groups = [...new Set(projects.map((p) => p.group).filter(Boolean))];
    const byName = new Map(projects.map((p) => [p.name, p]));
    const view = epicsView({
      cache, projects, state,
      questions: groups.flatMap((g) => ctx.questionsState(g, ctx.groupProjects(g, state)).items),
      // the run report stays in the main checkout after the plan is archived
      runStart: (project, slug) => {
        const proj = byName.get(project);
        return (proj && proj.hasPipeline && ctx.pipelineRunInfo(proj, slug)?.startedAt) || null;
      },
      poHold: (project, slug) => {
        const proj = byName.get(project);
        if (!proj) return false;
        try { return ctx.poQuestions(readFileSync(path.join(proj.plansDir, slug + '.md'), 'utf8')).length > 0; } catch { return false; }
      },
      now: Date.now(), staleMs: ctx.STALE_RUN_MS,
    });
    return { ...view, everyMs: reader.everyMs };
  };

  const routes = [
    { method: 'GET', path: '/api/epics', handler: async ({ res }) => {
      let out;
      try { out = await body(); } catch (e) {
        console.log('epics: ' + ctx.redact(String((e && e.message) || e)));
        return ctx.json(res, 500, { error: 'epics error' });
      }
      return ctx.json(res, 200, out);
    } },
  ];

  if (ctx.WATCH_MS > 0 && !ctx.TEST_TICK && reader.everyMs > 0) {
    setInterval(reader.check, CHECK_MS).unref();
    setTimeout(reader.check, FIRST_CHECK_MS).unref();
  }
  return { routes, reader };
}
