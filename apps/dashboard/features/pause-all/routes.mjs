// The route module of ⏸ Pause all and ▶ Resume all: one switch for the pipeline runs of all projects.
// The server gives its functions in through the context (`server.mjs`, `CTX`). The switch and the list of stopped runs
// live in ../launch/pause-store.mjs, because the launch gate reads them. Guide: docs/plans-dashboard.md, "Pause all runs".
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { psRows } from '../stop-run/stop-run.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const PAUSE_ALL_NEEDS = ['json', 'allProjects', 'launchNow', 'stopRunNow', 'queueOn', 'invalidateState', 'loadMeta'];

/**
 * Gives the live pipeline runs `[{ proj, slug }]` of `projects` from the process rows `rows` (psRows()). A run is live
 * when a command line holds `skill-auto-pipeline <slug>.md`, or when the pid of `<slug>-chain.pid` is a live
 * auto-pipeline.sh. The command is checked too: after a reboot, an old pid file can name a process that is no run.
 * Example: a report `a.md` and the process `claude -p /skill-auto-pipeline a.md …` → one run with the slug `a`.
 */
export function liveRuns(projects, rows) {
  const cmdOf = new Map(rows.map((r) => [r.pid, r.cmd]));
  const out = [];
  for (const proj of projects) {
    if (!proj.hasPipeline) continue;
    let files;
    try { files = readdirSync(proj.autoRunsDir); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.md')) continue;
      const slug = f.slice(0, -3);
      let pid = NaN;
      try { pid = parseInt(readFileSync(path.join(proj.autoRunsDir, slug + '-chain.pid'), 'utf8'), 10); } catch {}
      if ((cmdOf.get(pid) || '').includes('auto-pipeline')
        || rows.some((r) => r.cmd.includes('skill-auto-pipeline ' + slug + '.md'))) out.push({ proj, slug });
    }
  }
  return out;
}

/**
 * Makes the pause area of one server from the server context `ctx` (the keys of PAUSE_ALL_NEEDS). `opts` is for a test:
 * `ps` (psRows()), `everyMs` and `maxMs` (the wait for launchers that set up now, and for held plans). Gives `{ routes, pauseAll, resumeAll }`:
 * - `pauseAll()`: closes the launch gate first, then stops each live pipeline run (stopRun() of the Stop action) and
 *   keeps it in the list. A run whose launcher sets up now is stopped when its session started, in the background.
 *   A run that you start by hand while the pause is on is never stopped.
 * - `resumeAll()`: opens the gate. The launch line resumes the stopped runs through the gate, before new plans; with
 *   the launch line off, they resume at once, and a run whose plan a Push, Discard or PR update holds is tried again
 *   in the background until the plan is free (at most `maxMs`).
 * Example: 5 runs live → `pauseAll()` gives `{ ok: true, stopped: 5, starting: 0, failed: [] }`.
 */
export function pauseAllRoutes(ctx, { ps = psRows, everyMs = 2000, maxMs = 10 * 60 * 1000 } = {}) {
  const store = () => ctx.launchNow().pause;
  // kept in the list before the stop: a dashboard that ends during the stop does not lose the run
  const stopOne = async (proj, slug) => {
    store().add(proj.name, slug);
    const [code, body] = await ctx.stopRunNow()(proj, slug);
    if (code !== 200) store().forget(proj.name, slug);
    return { code, name: proj.name + '/' + slug, output: body.output };
  };
  const stopStarted = async (keys) => {
    const end = Date.now() + maxMs;
    while (keys.size && Date.now() < end) {
      await new Promise((r) => setTimeout(r, everyMs).unref());
      if (!store().load().paused) return;
      for (const key of [...keys]) {
        if (ctx.launchNow().launches.get(key)?.state === 'starting') continue;
        keys.delete(key);
        const cut = key.indexOf('/');
        const proj = ctx.allProjects().find((p) => p.name === key.slice(0, cut));
        if (proj?.hasPipeline) await stopOne(proj, key.slice(cut + 1));
      }
    }
  };
  const pauseAll = async () => {
    const launch = ctx.launchNow();
    // in the start lock: no start is between its gate check and its launcher when the switch goes on
    const starting = await launch.withStartLock(() => {
      launch.pause.set(true);
      return new Set([...launch.launches].filter(([, l]) => l.state === 'starting').map(([k]) => k));
    });
    const rows = await ps();
    if (!rows) return { ok: false, output: 'New runs are paused, but the process list could not be read, so no live run was stopped.' };
    const live = liveRuns(ctx.allProjects(), rows).filter((r) => !starting.has(r.proj.name + '/' + r.slug));
    const done = await Promise.all(live.map((r) => stopOne(r.proj, r.slug)));
    if (starting.size) stopStarted(new Set(starting)).catch((e) => console.log('pause all: ' + e.message));
    ctx.invalidateState();
    // 409: the run ended by itself in the meantime
    return { ok: true, stopped: done.filter((d) => d.code === 200).length, starting: starting.size,
      failed: done.filter((d) => d.code !== 200 && d.code !== 409).map((d) => d.name + ': ' + d.output) };
  };
  // resumes the run `r`; true when a Push, Discard or PR update holds its plan, which ends by itself
  const resumeRefused = async (r) => {
    const proj = ctx.allProjects().find((p) => p.name === r.project);
    if (!proj?.hasPipeline) return false;
    return ['stop', 'pr-update'].includes((await ctx.launchNow().resumeRun(proj, r.slug)).busy);
  };
  // the launch line is off, so nothing else tries the refused runs `later` again
  const resumeLater = async (later) => {
    const end = Date.now() + maxMs;
    while (later.length && Date.now() < end) {
      await new Promise((r) => setTimeout(r, everyMs).unref());
      for (const r of [...later]) {
        const { paused, runs } = store().load();
        if (paused) return;
        const proj = ctx.allProjects().find((p) => p.name === r.project);
        // the owner pressed Hold in the meantime: wait for Release
        if (proj && ctx.loadMeta(proj)[r.slug]?.hold) continue;
        // not in the list any more: it was resumed by hand
        const listed = runs.some((x) => x.project === r.project && x.slug === r.slug);
        if (!listed || !await resumeRefused(r)) later.splice(later.indexOf(r), 1);
      }
    }
  };
  const resumeAll = async () => {
    const launch = ctx.launchNow(), { runs } = launch.pause.load();
    launch.pause.set(false);
    if (ctx.queueOn()) launch.queueTick();
    else {
      const later = [];
      for (const r of runs) if (await resumeRefused(r)) later.push(r);
      if (later.length) resumeLater(later).catch((e) => console.log('resume all: ' + e.message));
    }
    ctx.invalidateState();
    return { ok: true, resuming: runs.length };
  };
  const view = () => { const { paused, at, runs } = store().load(); return { paused, at, runs }; };

  const routes = [
    { method: 'GET', path: '/api/pause-all', handler: async ({ res }) => ctx.json(res, 200, view()) },
    { method: 'POST', path: '/api/pause-all', handler: async ({ res, b }) => {
      if (typeof b.paused !== 'boolean') return ctx.json(res, 400, { error: 'paused must be true or false' });
      const r = b.paused ? await pauseAll() : await resumeAll();
      return ctx.json(res, r.ok ? 200 : 500, { ...r, ...view() });
    } },
  ];
  return { routes, pauseAll, resumeAll };
}
