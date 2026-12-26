// The server part of the merge setting of a sprint (docs/plans-dashboard.md, "The merge setting of a sprint"): the
// setting groups/<group>/auto-merge/<sprint>.json, the record file groups/<group>/auto-merge-prs.json, the handler of
// POST /api/sprint/auto-merge, and the watcher step that marks a finished PR ready and merges it into sprint/<name>.
// The merge call names the branch (POST /repos/<repo>/merges), so a PR that moves to another base is never merged there.
// Pure rules: ./auto-merge.mjs
import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, unlinkSync, statSync } from 'node:fs';
import path from 'node:path';
import { sprintOk, mergeCandidates, localHold, questionUrls, questionHold, parsePrView, prHold, PR_VIEW_FIELDS } from './auto-merge.mjs';
import { RETRY_MS } from './po-review.mjs';
import { prsKnown } from './sprint-issue.mjs';
import { safeSprintName, sprintBranchName } from './sprints.mjs';
import { taskLines } from '../pr/routes.mjs';
import { readMergeOrder, MERGE_ORDER_FILE } from '../conductor/merge-order.mjs';
import { hasOwnerQuestions } from '../conductor/ask-po.mjs';
import { reportLane } from '../fast-lane/fast-lane.mjs';
import { repoOf, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { redact } from '../../core/watch.mjs';

/** The error of the `autoMerge` field while the record file cannot be read. */
export const BROKEN = 'the record file of the automatic merge cannot be read';
/** The fixed text of a setting that cannot be written. */
export const SAVE_FAILED = 'cannot save the merge setting';
/** The most PRs that one step reads. */
export const READ_MAX = 3;
const CANNOT_READ = 'cannot read the PR';
const NOT_READY = 'could not mark it ready: mark it ready yourself';
const DRAFT_AGAIN = 'it is a draft again: mark it ready or merge it yourself';
const MARKED = 'marked ready, checked again before the merge';
const STILL_OPEN = 'merged, GitHub has not closed the PR yet';
/** The reasons that tell what the dashboard did: they ask nothing of the owner. */
const DONE_TEXTS = [MARKED, STILL_OPEN];

const iso = (ms) => new Date(ms).toISOString();
const lower = (s) => String(s ?? '').toLowerCase();
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const readText = (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };

/**
 * Makes the merge part of the sprints area from the server context `ctx` (SPRINTS_NEEDS of ./routes.mjs). `dir(group)`
 * gives the group folder, `load(group)` the loadSprints() list, `gone(group, name)` tells if a sprint is over, and
 * `recheckMs` is the least time between two reads of one PR. Gives `{ isOn, drop, set, step, tick, viewOf }`.
 * Example: the setting of the active sprint `try-out` is on and the draft PR `example/acme-api#7` has green checks → one
 * step runs `gh pr ready 7`, and a later step merges its commit into `sprint/try-out`.
 */
export function autoMergeSync(ctx, { dir, load, gone, recheckMs }) {
  const settingDir = (group) => path.join(dir(group), 'auto-merge');
  /** Gives the path of the setting of sprint `name`; a bad name throws, so it never gets into a path. */
  const settingFile = (group, name) => {
    if (!safeSprintName(name)) throw new Error('bad sprint name');
    return path.join(settingDir(group), name + '.json');
  };
  /**
   * Gives the projects whose PRs the setting of sprint `name` merges: a list of names, 'all' for a file with no
   * `projects` list, or null when the setting is off. Every failure gives null.
   */
  const picked = (group, name) => {
    try {
      const v = JSON.parse(readFileSync(settingFile(group, name), 'utf8'));
      if (!isObject(v)) return null;
      if (v.projects === undefined) return 'all';
      return Array.isArray(v.projects) && v.projects.length ? v.projects.map(String) : null;
    } catch { return null; }
  };
  /** Tells if the setting of sprint `name` is on for `project`; with no `project`, for at least one project. */
  const isOn = (group, name, project) => {
    const p = picked(group, name);
    return !!p && (p === 'all' || project === undefined || p.includes(project));
  };
  /** Saves the setting of sprint `name` for `projects`: a list of names, or 'all'. */
  const turnOn = (group, name, projects) => {
    const f = settingFile(group, name), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify({ at: iso(Date.now()), ...(projects === 'all' ? {} : { projects }) }) + '\n');
    renameSync(tmp, f);
  };
  /** Gives the names of the projects of `group` that a sprint can have PRs of: its pipeline projects. */
  const projectNames = (group) => ctx.allProjects().filter((p) => p.group === group && p.hasPipeline).map((p) => p.name);
  /** Removes the setting of sprint `name`; a missing file is fine, any other failure throws. */
  const drop = (group, name) => {
    try { unlinkSync(settingFile(group, name)); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
  };
  /** Gives the sprint names that have a setting file, sorted. */
  const settingNames = (group) => {
    let names = [];
    try { names = readdirSync(settingDir(group)); } catch {}
    return names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).filter((n) => safeSprintName(n)).sort();
  };

  /**
   * The handler of POST /api/sprint/auto-merge: the body `b` is `{ group, name, on, project }`; with no
   * `project` the setting changes for all projects. It refuses a request with no
   * `Origin` header (a browser always sends it with a POST). `on: true` needs an active or paused sprint with a branch
   * and no errors; `on: false` works for every sprint. It sends no event: this dashboard can run with no watcher lock,
   * and the watcher step reports the change. Gives `{ code, body }`.
   */
  const set = (req, b) => {
    const no = (code, error) => ({ code, body: { error } });
    if (!req || !req.headers || !req.headers.origin) return no(403, 'only the dashboard page can change the merge setting');
    const group = String((b && b.group) || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const { name, on, project } = b;
    if (!safeSprintName(name)) return no(400, 'bad name');
    if (typeof on !== 'boolean') return no(400, 'bad on: true or false');
    if (project !== undefined && !projectNames(group).includes(project)) return no(400, 'bad project');
    const s = load(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    if (on) {
      const st = s.sprint.status;
      if (st !== 'active' && st !== 'paused') return no(409, 'sprint ' + name + ' is ' + (st || 'without a good Status line') + ': only an active or paused sprint can have the automatic merge');
      // the errors first: a bad Kind line reads as no branch, and its error names the real cause
      if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
      const bases = ctx.allProjects().filter((p) => p.group === group).map((p) => ctx.pipelineBase(p));
      if (s.sprint.kind !== 'long' || bases.includes(sprintBranchName(name)))
        return no(409, 'sprint ' + name + ' runs on the base branch: the dashboard never merges into the base branch');
    }
    try {
      const now = picked(group, name);
      // one project: the others keep their state. A project that joins the group later is off until the owner ticks it
      const next = project === undefined ? (on ? 'all' : [])
        : projectNames(group).filter((n) => (n === project ? on : now === 'all' || (now || []).includes(n)));
      if (next.length) turnOn(group, name, next); else drop(group, name);
    }
    catch (e) {
      console.log('auto merge setting ' + group + '/' + name + ': ' + redact(String((e && e.message) || e)));
      return no(500, SAVE_FAILED);
    }
    return { code: 200, body: { ok: true, on } };
  };

  const recordFile = (group) => path.join(dir(group), 'auto-merge-prs.json');
  /** The groups whose broken record file was logged (one log line until the file is good again). */
  const brokenLogged = new Set();
  /** Reads `{ prs, reported }` of `group`. A missing file gives empty records; a bad file gives null. */
  const loadRecords = (group) => {
    let text;
    try { text = readFileSync(recordFile(group), 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? { prs: {}, reported: {} } : null; }
    try {
      const v = JSON.parse(text);
      return isObject(v) && isObject(v.prs) && isObject(v.reported) && Object.values(v.prs).every(isObject) ? v : null;
    } catch { return null; }
  };
  /** Writes the records when their text differs from the file: first ctx.fence() (it throws LOST_LOCK), then a temp file and a rename. */
  const saveRecords = (group, data) => {
    const f = recordFile(group), text = JSON.stringify(data, null, 2) + '\n';
    const old = readText(f);
    // a group that never used the setting gets no file
    if (old === text || (old === null && !Object.keys(data.prs).length && !Object.keys(data.reported).length)) return;
    ctx.fence();
    const tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, text);
    renameSync(tmp, f);
  };

  /** Saves each setting that changed since the last report, then sends one event and one Mac notification for it. */
  const reportSettings = (group, data) => {
    const on = settingNames(group).filter((n) => isOn(group, n));
    // `true` stands for all projects, else the names in one text
    const mark = (n) => { const p = picked(group, n); return p === 'all' ? true : p.join(', '); };
    const changed = [...on.filter((n) => data.reported[n] !== mark(n)).map((sprint) => ({ sprint, result: 'on', ...(mark(sprint) === true ? {} : { projects: mark(sprint) }) })),
      ...Object.keys(data.reported).filter((n) => !on.includes(n)).map((sprint) => ({ sprint, result: 'off' }))];
    if (!changed.length) return;
    data.reported = Object.fromEntries(on.map((n) => [n, mark(n)]));
    saveRecords(group, data);
    ctx.addEvents(ctx.groupChatProj(group), changed.map((c) => ({ type: 'sprint-auto-merge', ...c })));
    // the notification rings while one project of the group is not muted, as in checkpointStep() of ./routes.mjs
    const voice = ctx.canNotify() ? ctx.allProjects().find((p) => p.group === group && !ctx.mutedNow(p.name)) : null;
    for (const c of changed)
      ctx.notifyMac(voice, { title: group + ' · sprint ' + c.sprint, subtitle: 'Automatic merge is ' + c.result,
        message: c.result === 'on' ? 'The dashboard merges ready PRs ' + (c.projects ? 'of ' + c.projects + ' ' : '') + 'into ' + sprintBranchName(c.sprint) + '.' : 'You merge the PRs of this sprint.' },
        '?checklist=' + encodeURIComponent(group) + '&sprint=' + encodeURIComponent(c.sprint));
  };

  const paused = () => !!ctx.launchNow()?.pause?.reason();
  /**
   * Tells if the dashboard may write to a PR of sprint `name` now: the setting, the sprint file, Pause all and the
   * watcher lock (a lost lock throws). It has no `await`, and no `await` may come between it and the gh call.
   */
  const mayAct = (group, name, proj) => {
    if (!isOn(group, name, proj.name) || paused()) return false;
    if (!sprintOk(load(group).find((s) => s.name === name), ctx.pipelineBase(proj))) return false;
    ctx.fence();
    return true;
  };

  /**
   * The watcher step of `group`; `st` is the /api/state project list or null, `list` the loadSprints() result. It does
   * nothing with no watcher lock. It removes the setting of a sprint that is over and reports the changed settings.
   * Then, with a known state, it goes through the candidate PRs, the longest wait for a read first and then in the saved
   * merge order: the holds of the local files and the questions first (no gh call), then at most READ_MAX PR reads,
   * `gh pr ready` one time per draft, and at most one merge per repo. A gh failure never throws; a lost watcher lock throws ctx.LOST_LOCK.
   */
  const step = async (group, st, list) => {
    if (!ctx.holdsLock()) return;
    const reg = ctx.allProjects().filter((p) => p.group === group);
    if (!reg.length) return;
    for (const name of settingNames(group)) if (gone(group, name)) { ctx.fence(); drop(group, name); }
    const data = loadRecords(group);
    if (!data) {
      if (!brokenLogged.has(group)) { brokenLogged.add(group); console.log('auto merge ' + group + ': ' + BROKEN); }
      return;
    }
    brokenLogged.delete(group);
    reportSettings(group, data);
    if (!st || paused() || !prsKnown(reg, ctx.prLists)) return;

    const stp = ctx.groupProjects(group, st);
    /** The state of each PR that the lists know, by lower-case `<repo>#<n>`; the PR lists are newer than `st`. */
    const prStates = new Map();
    const keyOf = (repo, n) => lower(repo) + '#' + n;
    for (const p of stp) for (const plan of p.plans || [])
      if (plan.pr && plan.pr.number && repoOf(p.issuesUrl)) prStates.set(keyOf(repoOf(p.issuesUrl), plan.pr.number), plan.pr.state);
    for (const p of reg) {
      const c = ctx.prLists[p.root] || {}, repo = repoOf(p.issuesUrl);
      if (repo) for (const pr of Object.values({ ...c.allByBranch, ...c.byBranch })) prStates.set(keyOf(repo, pr.number), pr.state);
    }
    const over = (key) => ['MERGED', 'CLOSED'].includes(prStates.get(lower(key)));

    const candidates = mergeCandidates(stp, list, repoOf, (p) => {
      const proj = reg.find((x) => x.name === p.name);
      return proj ? ctx.pipelineBase(proj) : null;
    }).filter((it) => isOn(group, it.sprint, it.project) && !over(it.key));
    // a PR that is no candidate now shows no old reason; what the step did to it (readied, merged) stays, also for a
    // closed PR: the owner can open it again, and `gh pr ready` runs one time per PR
    const now0 = new Set(candidates.map((it) => it.key));
    for (const key of Object.keys(data.prs)) {
      if (prStates.get(lower(key)) === 'MERGED') delete data.prs[key];
      else if (!now0.has(key) && data.prs[key].reason) data.prs[key] = { ...data.prs[key], reason: null };
    }
    saveRecords(group, data);
    if (!candidates.length) return;

    /** Reads the saved merge order: `[]` with no file, null when the file cannot be read or has a bad entry. */
    const readOrder = () => {
      try {
        const text = readFileSync(path.join(dir(group), MERGE_ORDER_FILE), 'utf8'), saved = JSON.parse(text)?.prs;
        const order = readMergeOrder(text);
        return Array.isArray(saved) && saved.length === order.length ? order : null;
      } catch (e) { return e && e.code === 'ENOENT' ? [] : null; }
    };
    const placeOf = (order, it) => order.findIndex((o) => o.project === it.project && o.pr === it.number);
    const order0 = readOrder() || [];
    const rank = (it) => { const i = placeOf(order0, it); return i < 0 ? order0.length : i; };
    candidates.sort((a, b) => rank(a) - rank(b) || a.number - b.number || (a.key < b.key ? -1 : 1));

    /** Merges `patch` into the record of `it` and saves the file; `at` moves only when another field changed. */
    const save = (it, patch) => {
      const old = data.prs[it.key] || {};
      const { at, ...rest } = { ...old, sprint: it.sprint, project: it.project, plan: it.plan, url: it.url, ...patch };
      const { at: oldAt, ...oldRest } = old;
      const same = oldAt && JSON.stringify(rest) === JSON.stringify(oldRest);
      data.prs[it.key] = { ...rest, at: same ? oldAt : iso(Date.now()) };
      saveRecords(group, data);
    };
    const event = (it, fields) => ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-auto-merge', sprint: it.sprint, pull: it.key, ...fields }]);
    /** Reads the PR list again; a read that runs already can be older than the change, so it ends first. */
    const refreshList = async (proj) => { await ctx.prLists[proj.root]?.loading; await ctx.refreshPrList(proj); };

    /**
     * Gives `{ reason, reportAsks }` for `it` from fresh files, the cached questions and the merge order. `since` is the
     * least time of a good question read (default: the file time of the run report).
     */
    const holdsNow = (it, proj, since = null) => {
      const file = path.join(proj.autoRunsDir, it.plan + '.md');
      const report = readText(file);
      const planText = readText(path.join(proj.plansDir, it.plan + '.md')) ?? readText(path.join(proj.doneDir, it.plan + '.md'));
      // the rule of pipelineRunInfo() in features/plans/project-plans.mjs, on the fresh text
      const finishDone = /^- 20\d\d[^\n]*\bfinish part 4: done\b/m.test(report || '');
      // a run that left the fast lane has a finish step, also while its Lane line still says fast
      const fast = reportLane(report)?.value === 'fast' && !/lane: fast → full/.test(report);
      let reason = localHold({ finishDone, fast, report, planText, readers: { ownerQuestions: ctx.ownerQuestions, poQuestions: ctx.poQuestions } });
      if (!reason) {
        let at = since;
        if (at == null) { try { at = statSync(file).mtimeMs; } catch { return { reason: 'the run report cannot be read' }; } }
        reason = questionHold({ project: it.project, plan: it.plan, state: ctx.questionsState(group, stp), reads: readsOf(it), limit: ctx.QUESTION_TICKETS_MAX,
          lists: ctx.questionLists, urls: questionUrls(report), since: at });
      }
      if (!reason) {
        const order = readOrder();
        if (!order) return { reason: 'the merge order cannot be read' };
        const first = order.slice(0, Math.max(0, placeOf(order, it))).find((o) => {
          const p = reg.find((x) => x.name === o.project), repo = repoOf(p && p.issuesUrl);
          return !repo || !over(keyOf(repo, o.pr));
        });
        if (first) reason = first.project + '#' + first.pr + ' comes first in the merge order';
      }
      return { reason, reportAsks: !!report && hasOwnerQuestions(report) };
    };
    /** Gives all tickets of the project of `it`, in the order that questionsState() reads them. */
    const readsOf = (it) => {
      const p = stp.find((x) => x.name === it.project);
      return ctx.ticketsToRead(p.name, p.issuesUrl, p.plans || [], Date.now(), ctx.QUESTION_KEEP_MS);
    };
    /** Reads the PR of `it` from GitHub: the parsePrView() object, or null. */
    const readPr = async (it, proj) => {
      const r = await ctx.gh(proj, ['pr', 'view', String(it.number), '--json', PR_VIEW_FIELDS]);
      const pr = r.ok ? parsePrView(r.out, it.repo) : null;
      return pr && pr.number === it.number ? pr : null;
    };
    const holdOf = (it, proj, pr, reportAsks) => prHold(pr, { sprint: it.sprint, plan: it.plan, base: ctx.pipelineBase(proj), boxes: taskLines(pr.body), reportAsks });
    const later = (ms) => iso(Date.now() + ms);

    /**
     * Marks the draft of `it` ready, one time per PR: `readied` is saved before the call, so a lost answer never repeats
     * it. `readyFailed` keeps a failed call, because another hold can replace the reason.
     */
    const makeReady = async (it, proj) => {
      const rec = data.prs[it.key] || {};
      if (rec.readied) return save(it, { reason: rec.readyFailed ? NOT_READY : DRAFT_AGAIN, nextAt: later(recheckMs) });
      if (!mayAct(group, it.sprint, proj)) return;
      save(it, { readied: iso(Date.now()), reason: null, nextAt: later(recheckMs) });
      const r = await ctx.gh(proj, ['pr', 'ready', String(it.number)]);
      if (!r.ok) return save(it, { reason: NOT_READY, readyFailed: true });
      save(it, { reason: MARKED });
      await refreshList(proj);
    };
    /** Merges the PR of `it`, read as `pr`, after the last checks. Gives true when the merge call was sent. */
    const merge = async (it, proj, pr) => {
      const wait = (reason, ms = recheckMs) => { save(it, { reason, nextAt: later(ms) }); return false; };
      const stack = await ctx.prNow().stackHold(proj, it.number, pr.headRefOid);
      if (stack) return wait(stack);
      const since = Date.now();
      for (const t of readsOf(it).filter((x) => x.slugs.includes(it.plan))) {
        // a read that runs already started before `since`
        await ctx.questionLists[t.key]?.loading;
        await ctx.refreshQuestions(proj, t);
      }
      const local = holdsNow(it, proj, since);
      if (local.reason) return wait(local.reason);
      const again = await readPr(it, proj);
      if (!again) return wait(CANNOT_READ, RETRY_MS);
      const hold = holdOf(it, proj, again, local.reportAsks) || (again.isDraft ? DRAFT_AGAIN : null)
        || (again.headRefOid !== pr.headRefOid ? 'a new commit came: the checks start again' : null);
      if (hold) return wait(hold);
      if (!mayAct(group, it.sprint, proj)) return false;
      const r = await ctx.gh(proj, ['api', '-X', 'POST', 'repos/' + it.repo + '/merges', '--input', '-'], JSON.stringify({
        base: sprintBranchName(it.sprint), head: again.headRefOid,
        commit_message: 'Merge pull request #' + it.number + ' from ' + again.headRefName + '\n\n' + again.title }));
      if (r.ok) {
        save(it, { merged: iso(Date.now()), reason: STILL_OPEN, failed: undefined });
        event(it, { result: 'merged' });
        await refreshList(proj);
        return true;
      }
      const reason = 'the merge failed: ' + redact(ctx.ghProblem(String(r.output || '')));
      const known = data.prs[it.key]?.failed === reason;
      save(it, { reason, failed: reason, nextAt: later(RETRY_MS) });
      if (!known) event(it, { result: 'failed', reason });
      return true;
    };

    // the PR that waits longest for its read comes first, so READ_MAX held PRs never keep a later PR from its read; the
    // sort keeps the merge order for PRs with the same time, and holdsNow() holds a PR behind an open one of that order
    const dueAt = (it) => Date.parse(data.prs[it.key]?.nextAt) || 0;
    candidates.sort((a, b) => dueAt(a) - dueAt(b));
    let reads = 0;
    const mergedRepos = new Set();
    for (const it of candidates) {
      const proj = reg.find((p) => p.name === it.project);
      const rec = data.prs[it.key] || {};
      if (rec.merged) { save(it, { reason: STILL_OPEN }); continue; }
      const local = holdsNow(it, proj);
      if (local.reason) { save(it, { reason: local.reason }); continue; }
      if (rec.nextAt && Date.parse(rec.nextAt) > Date.now()) continue;
      if (reads >= READ_MAX || mergedRepos.has(lower(it.repo))) continue;
      const release = ctx.prUpdateNow().holdPrLock(proj, it.plan);
      if (!release) continue;
      try {
        const row = stp.find((p) => p.name === it.project).plans.find((p) => p.slug === it.plan);
        if (await ctx.prUpdateNow().prUpdateBusy(proj, it.plan, row, Date.now())) { save(it, { reason: 'work on this plan runs' }); continue; }
        reads++;
        const pr = await readPr(it, proj);
        if (!pr) { save(it, { reason: CANNOT_READ, nextAt: later(RETRY_MS) }); continue; }
        // the PR text decides about the open questions, so its author needs write access
        const a = await ctx.gh(proj, ['api', 'repos/' + it.repo + '/pulls/' + it.number, '--jq', '.author_association']);
        if (!a.ok) { save(it, { reason: 'cannot read the author of the PR', nextAt: later(RETRY_MS) }); continue; }
        const hold = MEMBER_ASSOCIATIONS.includes(String(a.out).trim()) ? holdOf(it, proj, pr, local.reportAsks)
          : 'the PR author has no write access: merge it yourself';
        if (hold) save(it, { reason: hold, nextAt: later(recheckMs) });
        else if (pr.isDraft) await makeReady(it, proj);
        else if (await merge(it, proj, pr)) mergedRepos.add(lower(it.repo));
      } finally { release(); }
    }
  };

  /** The last logged error line of each group, so a lasting error does not write the same server.log line each tick. */
  const errors = new Map();
  /** Runs step() for the watcher: a lost watcher lock is thrown again, any other failure gives one log line per text. */
  const tick = async (group, st, list) => {
    try {
      await step(group, st, list);
      errors.delete(group);
    } catch (e) {
      if (e === ctx.LOST_LOCK) throw e;
      const line = 'auto merge ' + group + ': ' + redact(String((e && e.message) || e));
      if (errors.get(group) !== line) { errors.set(group, line); console.log(line); }
    }
  };

  /**
   * Gives the `autoMerge` field of the sprint `s` (a loadSprints() item) for GET /api/ledger: `{ on, able, waiting:
   * [{ pull, url, reason, done }], projects: [{ name, on }], error }`. `able` tells if the setting can be switched on; `waiting` is empty while it is
   * off. `done: true` marks a reason that tells what the dashboard did; other items have no `done`.
   */
  const viewOf = (group, s) => {
    const on = isOn(group, s.name), data = loadRecords(group);
    const able = (s.sprint.status === 'active' || s.sprint.status === 'paused') && !s.sprint.errors.length && s.sprint.kind === 'long';
    const waiting = !on || !data ? [] : Object.entries(data.prs).filter(([, r]) => r.sprint === s.name && r.reason && isOn(group, s.name, r.project))
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([pull, r]) => ({ pull, url: r.url || null, reason: r.reason, ...(DONE_TEXTS.includes(r.reason) ? { done: true } : {}) }));
    return { on, able, waiting, projects: projectNames(group).map((name) => ({ name, on: isOn(group, s.name, name) })), error: data ? null : BROKEN };
  };

  return { isOn, drop, set, step, tick, viewOf };
}
