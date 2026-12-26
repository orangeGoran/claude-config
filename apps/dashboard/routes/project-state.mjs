import { readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fastLaunchOf } from '../features/fast-lane/fast-lane.mjs';
import { groupSummary, buildChain } from '../core/groups.mjs';
import { LEDGER, CHAT_LEDGER, readLedger, insightsRuns, insightsChats, planCounts, planStamps,
  SESSION_ACCOUNTS, readSessionAccounts, chatAccount } from '../insights.mjs';
import { ACCOUNTS_FILE, readAccountNames } from '../core/accounts.mjs';
import { redact } from '../core/watch.mjs';

/** The server context keys used by project state. */
export const PROJECT_STATE_NEEDS = ['loadRegistry', 'resolveProject', 'onboardingNow', 'pipelineModes', 'prLists', 'projectChatNow', 'conductorNow', 'listPlans', 'worktreesFor', 'groupProjects', 'STALE_RUN_MS', 'STATE_CACHE_MS', 'STATE_STALE_MS', 'prsFor', 'allProjects', 'SUMMARY_MODEL', 'ENV', 'loadSummaries', 'saveSummaries', 'loadSummaryStyles', 'projByName', 'NO_SUMMARY', 'planFiles', 'ledgerNow', 'sprintsState', 'sprintBrief', 'afterMergeNow'];

// The texts of the chatsInfo errors that were logged once: a file that keeps failing does not log on every state build.
const logged = new Set();
/** Logs `text` once per server run. */
const logOnce = (text) => { if (!logged.has(text)) { logged.add(text); console.log(text); } };

/** Makes the project state and summary functions from the server context. */
export function projectStateRoutes(ctx) {
/** Gives the project list of GET /api/state. With `keep`, only the projects for which keep(proj) is true. */
const fullState = async (keep = () => true) => {
  const { loadRegistry, resolveProject, onboardingNow, pipelineModes, prLists, projectChatNow, conductorNow, listPlans, worktreesFor, groupProjects, STALE_RUN_MS } = ctx;
  const onboarding = onboardingNow(), projectChat = projectChatNow(), conductor = conductorNow();
  const out = [];
  for (const entry of loadRegistry()) {
    const proj = resolveProject(entry);
    if (!keep(proj)) continue;
    const health = onboarding.projectHealth(proj.root, entry);
    const boot = health.checks.find((c) => c.id === 'bootstrap');
    // slug → branch of the rows of this build, filled by listPlans()
    const branches = {};
    out.push({
      name: proj.name, client: proj.client, group: proj.group, mute: proj.mute, root: proj.root, plansDir: proj.plansDir,
      color: proj.color, short: proj.short,
      hasPipeline: proj.hasPipeline, hasLanes: proj.hasLanes,
      modes: pipelineModes(proj).map(({ flag, ...m }) => m),
      // the project's auto-pipeline.sh knows --fast: the plan view shows the fast-lane switch
      fastLaunch: !!proj.hasPipeline && fastLaunchOf(proj.launcherScript),
      launchers: proj.launchers, issuesUrl: proj.issuesUrl,
      // only a repo on GitHub can have PRs, so only there is a gh failure worth saying
      prError: proj.issuesUrl ? (prLists[proj.root] || {}).error || '' : '',
      setupLevel: health.level,
      bootstrap: boot && !boot.ok ? boot.state : '',
      // the chip copies this prompt on click, the same text the setup guide shows
      bootstrapPrompt: boot && !boot.ok ? boot.fixPrompt : '',
      // the unattended upgrade run (upgrade-run.mjs) and the hash the templates make now
      bootstrapRun: onboarding.bootstrapRunLive(proj.root),
      bootstrapHash: onboarding.bootstrapStatus(proj.root)?.hash ?? null,
      // the chat of the last upgrade run's Claude session (💬 on the project row)
      upgradeChat: onboarding.upgradeChatOf(proj),
      // the project chats of the ⌘N sheet (archived ones too) and whether "New plan" can run here
      chats: projectChat.projectChatsOf(proj),
      hasPlanSkill: projectChat.hasPlanSkill(proj),
      // the lead chats that write a plan now (the "Planning now" group of the run strip)
      planning: conductor.leadPlanning(proj),
      // the template updates collector: only on the card of the collector repo
      bootstrapCollect: onboarding.isCollectRepo(proj.root) ? (() => {
        const run = onboarding.bootstrapCollectRunOf(proj.root);
        // resume: the last run left a branch with no `collected` line; a start publishes or finishes it
        return { wave: onboarding.cachedPendingWaves()[0] || null, run, resume: run?.state !== 'running' && onboarding.collectNeedsResume(run) };
      })() : null,
      plans: await listPlans(proj, branches),
      // the open after-merge steps of merged PRs (the after-merge card)
      afterMerge: ctx.afterMergeNow().openOf(proj),
      // a worktree on a branch that a plan names shows as that plan, not twice
      worktrees: proj.issuesUrl ? worktreesFor(proj)
        .filter((w) => !Object.values(branches).includes(w.branch)) : [],
    });
  }
  // the group bar in the sidebar shows the counts of its group's chain (the same chain as GET /api/ledger);
  // the Chats side view shows the conductor, the lead chats and the live sprints of each group (chatsInfo, one object per group)
  const now = Date.now();
  for (const g of new Set(out.map((p) => p.group).filter(Boolean))) {
    const sum = groupSummary(buildChain(groupProjects(g, out), now, STALE_RUN_MS));
    let chats = { conductor: null, leads: [] };
    try { chats = ctx.ledgerNow().groupChats(g); } catch (e) { logOnce('chats ' + g + ': ' + redact(String(e.message || e))); }
    let sprints = [];
    try { sprints = ctx.sprintsState(g, out, { liveOnly: true }).map(ctx.sprintBrief); } catch (e) { logOnce('sprints ' + g + ': ' + redact(String(e.message || e))); }
    const chatsInfo = { group: g, ...chats, sprints };
    for (const p of out) if (p.group === g) { p.groupInfo = sum; p.chatsInfo = chatsInfo; }
  }
  return out;
};

// One shared /api/state build: stateGen goes up on each change request, stateBuilds counts the builds.
// stateRunning is the number of builds that run now: a newer build can end before an older one.
let stateGen = 0, stateBuilds = 0, stateBuild = null, stateRunning = 0;
// The last finished build as { n, gen, at, body } (gen and at from its start). A build with a gen below freshFrom is never an old answer.
let lastState = null, freshFrom = 0, refreshTimer = null;
const REFRESH_WAIT_MS = 50;
/** Marks the shared /api/state build as old. The next fresh request starts a new build; staleStateBody() can still give the last one. */
const invalidateState = () => { stateGen++; };
/** Marks the shared /api/state build as old, also for staleStateBody(): after a click on the page, the next answer comes from a new build. */
const needFreshState = () => { freshFrom = ++stateGen; };
/** Gives the last finished build when it can go out as an old answer, else null. */
const usableLast = () => {
  const { STATE_CACHE_MS, STATE_STALE_MS } = ctx;
  return STATE_CACHE_MS > 0 && lastState && lastState.gen >= freshFrom && performance.now() - lastState.at < STATE_STALE_MS ? lastState : null;
};
// True when a background build has no use: a build runs, or the last one is of now.
const refreshIdle = () => stateRunning > 0
  || !!(lastState && lastState.gen === stateGen && performance.now() - lastState.at < ctx.STATE_CACHE_MS);
/** Starts one background build after 50 ms, when one is necessary. The wait lets the old answer go out first. */
const refreshSoon = () => {
  if (refreshTimer || refreshIdle()) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    // a fresh request can have started a build in between
    if (refreshIdle()) return;
    buildStateBody().catch((e) => logOnce('state build: ' + redact(String(e.message || e))));
  }, REFRESH_WAIT_MS);
  refreshTimer.unref();
};
/**
 * Gives a fresh answer of GET /api/state as { n, body }: n is the build number, body is the JSON text.
 * All requests share one build while it is less than STATE_CACHE_MS old, from the start of the build,
 * while it runs and after it ended. The window starts at the start because the build reads the files from that time on.
 * A request that is not a GET clears the shared build (invalidateState, needFreshState). A failed build is not kept.
 * A newer build (after a clear) is never replaced by an older one (the check stateBuild === b, and n for lastState).
 * A caller that decides on the state uses this function; the page takes staleStateBody().
 */
const buildStateBody = () => {
  const { STATE_CACHE_MS } = ctx;
  // performance.now() is monotonic: a clock set back cannot keep an old build for the length of the jump
  if (stateBuild && stateBuild.gen === stateGen && performance.now() - stateBuild.at < STATE_CACHE_MS) return stateBuild.promise;
  const b = { gen: stateGen, n: ++stateBuilds, at: performance.now() };
  stateBuild = b;
  stateRunning++;
  b.promise = (async () => {
    try {
      enqueueMissingSummaries();
      const body = JSON.stringify(await fullState());
      if (!lastState || b.n > lastState.n) lastState = { n: b.n, gen: b.gen, at: b.at, body };
      return { n: b.n, body };
    } catch (e) {
      if (stateBuild === b) stateBuild = null;
      throw e;
    } finally {
      stateRunning--;
    }
  })();
  return b.promise;
};
/**
 * Gives the last finished build as { n, body } at once, and starts a new build in the background when it is not of now.
 * With no usable last build (none yet, older than STATE_STALE_MS, or older than needFreshState()) it gives buildStateBody().
 * Only for the page: the answer can be old.
 */
const staleStateBody = async () => {
  const last = usableLast();
  if (!last) return buildStateBody();
  refreshSoon();
  return { n: last.n, body: last.body };
};
// One shared build per group, with the same rules as buildStateBody (stateGen, STATE_CACHE_MS, a failed build is not kept).
const groupBuilds = new Map();
/**
 * Gives the state of the projects of `group` only, as a new array for each call (the JSON form of /api/state).
 * GET /api/ledger and GET /api/sprint need one group: a build of all projects reads every plan of every project.
 * With `stale` it takes the group from the last finished /api/state build, with the rules of staleStateBody(), and starts no group build.
 */
const groupState = async (group, { stale = false } = {}) => {
  const { STATE_CACHE_MS } = ctx;
  const last = stale ? usableLast() : null;
  if (last) {
    refreshSoon();
    return JSON.parse(last.body).filter((p) => p.group === group);
  }
  let b = groupBuilds.get(group);
  if (!b || b.gen !== stateGen || performance.now() - b.at >= STATE_CACHE_MS) {
    const nb = { gen: stateGen, at: performance.now() };
    nb.promise = fullState((p) => p.group === group).then((st) => JSON.stringify(st), (e) => {
      if (groupBuilds.get(group) === nb) groupBuilds.delete(group);
      throw e;
    });
    groupBuilds.set(group, nb);
    b = nb;
  }
  return JSON.parse(await b.promise);
};

// One shared GET /api/insights body: insightsBuilds counts the builds; a request that is not a GET sets insightsCache to null.
const INSIGHTS_CACHE_MS = 10000;
/** Gives the PR flow rows of a project from its PR list, and loads the list when it is older than PR_TTL. */
const prFlowFor = (proj) => { const { prsFor, prLists } = ctx; prsFor(proj); return prLists[proj.root]?.flow || []; };
let insightsBuilds = 0, insightsCache = null;
/**
 * Gives the JSON text of GET /api/insights: `{ build, runs, chats, accountNames, projects }`. `runs` comes from the
 * run log (insightsRuns(readLedger())), `chats` from the chat usage log, each entry with its `account`
 * (chatAccount() of the session cache), `accountNames` holds only `email`, `org` and `plan` per account id,
 * `projects` holds per registry entry the name, the plan counts,
 * `created` (the time stamps of the plan file names, planStamps()) and `prs` (the state, open and close
 * times of the newest 200 PRs that the PR list holds; [] until the list loads), with no local paths. The body is kept while
 * the run log, the chat usage log, the session cache and the names file have the same size and
 * change time and the body is less than INSIGHTS_CACHE_MS old. A request that is not a GET clears it.
 * The function is synchronous, so two requests cannot build at the same time.
 */
const insightsBody = () => {
  const { allProjects } = ctx;
  let key = 'none';
  try { const st = statSync(LEDGER); key = st.size + ':' + st.mtimeMs; } catch {}
  for (const f of [CHAT_LEDGER, SESSION_ACCOUNTS, ACCOUNTS_FILE]) {
    key += '|';
    try { const st = statSync(f); key += st.size + ':' + st.mtimeMs; } catch {}
  }
  if (insightsCache && insightsCache.key === key && performance.now() - insightsCache.at < INSIGHTS_CACHE_MS) return insightsCache.body;
  const cache = readSessionAccounts(SESSION_ACCOUNTS);
  const accountNames = {};
  for (const [id, n] of Object.entries(readAccountNames(ACCOUNTS_FILE))) {
    accountNames[id] = { email: n?.email ?? null, org: n?.org ?? null, plan: n?.plan ?? null };
  }
  const body = JSON.stringify({
    build: ++insightsBuilds,
    runs: insightsRuns(readLedger(LEDGER)),
    chats: insightsChats(CHAT_LEDGER, (line) => chatAccount(cache.sessions[line.session], line)),
    accountNames,
    projects: allProjects().map((p) => ({ name: p.name, group: p.group || null, plans: planCounts(p), created: planStamps(p), prs: prFlowFor(p) })),
  });
  insightsCache = { key, at: performance.now(), body };
  return body;
};

// ---------- background summarizer (auto, sequential, cached per project) ----------

let summarizing = null; // key = "<project>/<slug>"
const summaryQueue = [];
const summaryFailed = new Set();

// bump when the prompt below changes: every summary written with an older style is remade
const SUMMARY_STYLE = 2;
const explain = (proj, slug) =>
  new Promise((resolve, reject) => {
    const { SUMMARY_MODEL, ENV, loadSummaries, saveSummaries, loadSummaryStyles } = ctx;
    const content = readFileSync(path.join(proj.plansDir, slug + '.md'), 'utf8').slice(0, 24000);
    const prompt =
      'Summarize this implementation plan in 3-5 sentences for someone completely new to the project. ' +
      'Say WHAT will be built and WHY it matters. No jargon, no file paths.\n' +
      'Write in ASD-STE100 Simplified Technical English: ' +
      'one word for one meaning; simple, common words ("use", not "leverage"); no phrasal verbs ("remove", not "get rid of"); ' +
      'keep the articles; no noun clusters longer than three words; ' +
      'one topic per sentence, 25 words maximum; active voice; simple present, past or future tense only; ' +
      '"can" and "must", not "be able to" or "should be"; no contractions, no "basically", "simply" or "just". ' +
      'Reply with the summary only.\n\n' + content;
    execFile('claude', ['-p', prompt, '--model', SUMMARY_MODEL],
      { env: ENV, timeout: 180000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err);
        const s = loadSummaries(proj);
        s[slug] = stdout.trim();
        saveSummaries(proj, s);
        const v = loadSummaryStyles(proj);
        v[slug] = SUMMARY_STYLE;
        mkdirSync(path.dirname(proj.summaryStyleFile), { recursive: true });
        writeFileSync(proj.summaryStyleFile, JSON.stringify(v, null, 2));
        resolve(s[slug]);
      });
  });
const pumpSummaries = () => {
  const { projByName } = ctx;
  if (summarizing || !summaryQueue.length) return;
  const job = summaryQueue.shift();
  summarizing = job.key;
  console.log(`summarizing ${job.key} …`);
  const proj = projByName(job.project);
  (proj ? explain(proj, job.slug) : Promise.reject(new Error('project gone')))
    .then(() => console.log(`summary ready: ${job.key}`))
    .catch((e) => { summaryFailed.add(job.key); console.log(`summary failed: ${job.key} (${e.code || e})`); })
    .finally(() => { summarizing = null; setTimeout(pumpSummaries, 1000); });
};
const enqueueMissingSummaries = () => {
  const { NO_SUMMARY, allProjects, loadSummaries, loadSummaryStyles, planFiles } = ctx;
  if (NO_SUMMARY) return;
  for (const proj of allProjects()) {
    const s = loadSummaries(proj);
    const v = loadSummaryStyles(proj);
    for (const f of planFiles(proj)) {
      const slug = f.replace(/\.md$/, '');
      const key = proj.name + '/' + slug;
      if ((!s[slug] || v[slug] !== SUMMARY_STYLE) && !summaryFailed.has(key) && summarizing !== key
          && !summaryQueue.some((q) => q.key === key))
        summaryQueue.push({ key, project: proj.name, slug });
    }
  }
  pumpSummaries();
};

  return { routes: [], fullState, invalidateState, needFreshState, buildStateBody, staleStateBody, groupState, insightsBody, enqueueMissingSummaries, summaryQueue,
    get summarizing() { return summarizing; }, get insightsCache() { return insightsCache; }, set insightsCache(value) { insightsCache = value; } };
}
