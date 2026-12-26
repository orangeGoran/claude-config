// The route module of the epics: GET /api/epics, GET /api/all-groups, /api/epic-link, and the timer that reads the epics
// from GitHub. The server gives its functions in through the context (`server.mjs`, `CTX`). Guide: docs/plans-dashboard.md, "Epics".
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoOf } from '../../core/groups.mjs';
import { staleOk } from '../../core/router.mjs';
import { parseWaitsFor } from '../../core/watch.mjs';
import { MERGE_ORDER_FILE, readMergeOrder } from '../conductor/merge-order.mjs';
import { epicLink } from './epic-link.mjs';
import { epicsReader } from './epics-read.mjs';
import { epicsView, poPlans } from './epics.mjs';
import { allGroupsView } from './all-groups.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const EPICS_NEEDS = ['json', 'CENTRAL', 'loadJson', 'writeJsonFile', 'allProjects', 'fullState', 'pipelineRunInfo',
  'prLists', 'refreshPrList', 'gh', 'ghProblem', 'listSubIssues', 'questionsState', 'groupProjects', 'poQuestions',
  'holdsLock', 'redact', 'WATCH_MS', 'TEST_TICK', 'STALE_RUN_MS',
  'buildStateBody', 'staleStateBody', 'needFreshState', 'sprintsState', 'sprintBrief', 'launchNow', 'ledgerNow'];

// the timer looks each minute if a refresh is due (DASH_EPICS_MS), and one time soon after the start
const CHECK_MS = 60000;
const FIRST_CHECK_MS = 10000;

// a ticket key, `owner/repo#n`
const KEY_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+#[1-9]\d{0,9}$/;

const errText = (e) => String((e && e.message) || e);

/**
 * Makes the epics area from the server context `ctx` (the keys of EPICS_NEEDS). Gives `{ routes, reader }`:
 * - `routes`: the row `GET /api/epics`: the epicsView() of the saved reads and of the plans now, plus `everyMs`; and the
 *   row `GET /api/all-groups`: the allGroupsView() of one state build, with the same epics. They never read issues from
 *   GitHub; they wait only for the first PR list of a project. An error gives 500. The two rows `/api/epic-link` are the
 *   proposed link of a ticket and an epic: GET gives view() of epicLink() from the saved reads, and POST gives make(),
 *   the owner's click, which reads GitHub again and writes there.
 * - `reader`: the epicsReader(). Its timer runs only with the watcher on, and not with DASH_TEST_TICK=1.
 */
export function epicsRoutes(ctx) {
  const reader = epicsReader(ctx);

  /** Loads the PR lists that are missing: after a restart they are empty, and a plan with an open PR would show as "not started". */
  const ready = () => Promise.all(ctx.allProjects().filter((p) => repoOf(p.issuesUrl) && !ctx.prLists[p.root]?.at).map((p) => ctx.refreshPrList(p)));

  /** Gives the text of a plan file, or null when it is gone. */
  const planText = (proj, slug) => {
    if (!proj) return null;
    try { return readFileSync(path.join(proj.plansDir, slug + '.md'), 'utf8'); } catch { return null; }
  };

  /** Gives the facts next to the state that the views need: the projects, the PO questions, the run starts and the PO bullets. */
  const facts = (state) => {
    const projects = ctx.allProjects();
    const groups = [...new Set(projects.map((p) => p.group).filter(Boolean))];
    const byName = new Map(projects.map((p) => [p.name, p]));
    return {
      projects, groups, byName,
      questions: groups.flatMap((g) => ctx.questionsState(g, ctx.groupProjects(g, state)).items),
      // the run report stays in the main checkout after the plan is archived
      runStart: (project, slug) => {
        const proj = byName.get(project);
        return (proj && proj.hasPipeline && ctx.pipelineRunInfo(proj, slug)?.startedAt) || null;
      },
      poHold: (project, slug) => {
        const text = planText(byName.get(project), slug);
        return text !== null && ctx.poQuestions(text).length > 0;
      },
      now: Date.now(), staleMs: ctx.STALE_RUN_MS,
    };
  };

  const epicsBody = (state, { projects, questions, runStart, poHold, now, staleMs }) => (
    { ...epicsView({ cache: reader.load(), projects, state, questions, runStart, poHold, now, staleMs }), everyMs: reader.everyMs });

  // group → the last logged error of its sprints: the page asks again and again
  const sprintErrors = new Map();
  /** Gives the sprints of a group, or null when they cannot be read. */
  const sprintsOf = (group, state) => {
    try {
      const list = ctx.sprintsState(group, state, { liveOnly: true });
      sprintErrors.delete(group);
      return list;
    } catch (e) {
      const text = ctx.redact(errText(e));
      if (sprintErrors.get(group) !== text) console.log('all groups: sprints ' + group + ': ' + text);
      sprintErrors.set(group, text);
      return null;
    }
  };

  /** Gives the saved merge order of a group; a file that cannot be read gives []. */
  const orderOf = (group) => {
    const { LEDGER_DIR, CONDUCTOR_IO } = ctx.ledgerNow();
    try { return readMergeOrder(CONDUCTOR_IO.read(path.join(LEDGER_DIR, group, MERGE_ORDER_FILE))); } catch { return []; }
  };

  // the project roots whose first PR list is in the shared state build
  const listed = new Set();
  /**
   * Marks the shared state build as old one time for each project that got its first PR list. GET /api/state can start
   * a build before that list is there, and buildStateBody() gives this build again for STATE_CACHE_MS. needFreshState()
   * also keeps that build from going out as an old answer (staleStateBody).
   */
  const freshLists = () => {
    const roots = ctx.allProjects().map((p) => p.root).filter((root) => ctx.prLists[root]?.at && !listed.has(root));
    for (const root of roots) listed.add(root);
    if (roots.length) ctx.needFreshState();
  };

  /**
   * Puts the report text back into the runs of the plans that a PO question names: the JSON of the state has no
   * `run.content`, and planState() needs it to tell a question for the PO from a question for the owner.
   */
  const addReports = (state, { byName, questions }) => {
    const asked = poPlans(questions);
    for (const { name, hasPipeline, plans } of state) for (const p of plans || []) {
      if (!p.run || !hasPipeline || !asked.has(name + '/' + p.slug) || !byName.has(name)) continue;
      const info = ctx.pipelineRunInfo(byName.get(name), p.slug);
      if (info) p.run.content = info.content;
    }
  };

  const allGroupsBody = async (url) => {
    await ready();
    freshLists();
    const state = JSON.parse((await (staleOk(url) ? ctx.staleStateBody() : ctx.buildStateBody())).body);
    const f = facts(state);
    addReports(state, f);
    const prsOf = (project) => ctx.prLists[f.byName.get(project)?.root]?.allByBranch || {};
    return allGroupsView({
      projects: f.projects, state, epics: epicsBody(state, f), shares: ctx.launchNow().groupShares(),
      sprints: new Map(f.groups.map((g) => [g, sprintsOf(g, state)])), brief: ctx.sprintBrief,
      orders: new Map(f.groups.map((g) => [g, orderOf(g)])),
      waitsOf: (project, slug) => {
        const text = planText(f.byName.get(project), slug);
        return text === null ? null : parseWaitsFor(text);
      },
      prOfBranch: (project, branch) => { const prs = prsOf(project); return Object.hasOwn(prs, branch) ? prs[branch] : null; },
      branchOf: (project, number) => (Object.entries(prsOf(project)).find(([, pr]) => pr.number === number) || [null])[0],
      questions: f.questions, poHold: f.poHold, now: f.now, staleMs: f.staleMs,
    });
  };

  /** Makes a GET handler that answers `body(url)`, or 500 with `<name> error` and a log line. */
  const answer = (name, body) => async ({ res, url }) => {
    let out;
    try { out = await body(url); } catch (e) {
      console.log(name + ': ' + ctx.redact(errText(e)));
      return ctx.json(res, 500, { error: name + ' error' });
    }
    return ctx.json(res, 200, out);
  };

  const link = epicLink(ctx, reader);
  /**
   * Makes the handler of a row of /api/epic-link: it answers `fn(ticket, epic)` with the two keys in lower case, or 400
   * when one of them is not `owner/repo#n`. `keysOf` gives `{ ticket, epic }` of the request.
   */
  const linkRow = (keysOf, fn) => (req) => {
    const keys = keysOf(req) || {};
    // a list with one key passes a regular expression, so the type counts too
    for (const name of ['ticket', 'epic'])
      if (typeof keys[name] !== 'string' || !KEY_RE.test(keys[name])) return ctx.json(req.res, 400, { error: 'bad ' + name });
    return answer('epic link', () => fn(keys.ticket.toLowerCase(), keys.epic.toLowerCase()))(req);
  };

  const routes = [
    { method: 'GET', path: '/api/epics', handler: answer('epics', async () => {
      await ready();
      const state = await ctx.fullState();
      return epicsBody(state, facts(state));
    }) },
    { method: 'GET', path: '/api/all-groups', handler: answer('all groups', allGroupsBody) },
    { method: 'GET', path: '/api/epic-link', handler: linkRow(({ url }) => ({ ticket: url.searchParams.get('ticket'), epic: url.searchParams.get('epic') }), link.view) },
    { method: 'POST', path: '/api/epic-link', handler: linkRow(({ b }) => b, link.make) },
  ];

  if (ctx.WATCH_MS > 0 && !ctx.TEST_TICK && reader.everyMs > 0) {
    setInterval(reader.check, CHECK_MS).unref();
    setTimeout(reader.check, FIRST_CHECK_MS).unref();
  }
  return { routes, reader };
}
