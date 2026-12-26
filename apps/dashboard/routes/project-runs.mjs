import { counted, REQUESTS } from '../core/request-log.mjs';
import path from 'node:path';
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { prUpdateView } from '../core/pr-update.mjs';
import { parseTickets } from '../core/groups.mjs';
import { planParent, planTodo, kidCounts, hasMasterMarker } from '../core/plan-tree.mjs';
import { parseSprintLine } from '../features/sprints/sprints.mjs';
import { planLane } from '../features/fast-lane/fast-lane.mjs';
import { gateText } from '../core/launch-gate.mjs';
import { rankOf, firstBlocker } from '../core/start-order.mjs';
import { planUsage, liveRunUsage } from '../insights.mjs';
import { sessionPid, blockedOf, LOST_GRACE_MS, LOST_OLD_MS } from '../core/blocked.mjs';
import { redact } from '../core/watch.mjs';
import { settled, fileStamp, folderNames, rowMemory } from '../core/row-memory.mjs';
import { timeSlices } from '../core/pace.mjs';

export const PROJECT_RUNS_NEEDS = ['chatNow', 'loadJson', 'parseReport', 'outcomeOf', 'HOME', 'loadSummaries', 'loadMeta', 'prsFor', 'prLists', 'ownBranch', 'watchFile', 'queueOn', 'loadWatch', 'prUpdateHeld', 'loadOrder', 'planFiles', 'planBranch', 'planBase', 'pipelineBase', 'pipelineRunInfo', 'planWaits', 'planTitle', 'validationRounds', 'doneFiles', 'GATE_FRESH_MS', 'ROW_RECHECK_MS', 'projectPlansNow', 'launchNow', 'conductorNow', 'sprintsNow', 'summarizingNow', 'summaryQueue', 'startReadyNow'];

/**
 * Builds the run and plan row functions of the dashboard. The two times are options for the tests: `lsofMs` is how long
 * one `lsof` can run, `cwdsMs` is how long its result is used.
 */
export function projectRunsRoutes(ctx, { lsofMs = 10000, cwdsMs = 4000 } = {}) {
// An interactive claude chat (VS Code, terminal) can continue a run inside the
// worktree after the headless pipeline exits. pgrep does not see that chat, so the
// card showed the report's frozen status. A chat counts as live when a claude
// process has the worktree as its cwd and its transcript changed in the last
// CHAT_ACTIVE_MS. The time check skips a chat that is open but idle.
const CHAT_ACTIVE_MS = 10 * 60 * 1000;
// One `lsof` read: the working folders of all claude processes, or null when they are not known (the time or the buffer
// limit stopped it). lsof exits 1 when it cannot read one process; a computer with no lsof has no known folder.
const readCwds = () => new Promise((resolve) => {
  const end = REQUESTS.timed('run', 'lsof');
  const done = (err, out) => {
    const stopped = !!err && typeof err.code !== 'number' && err.code !== 'ENOENT';
    end(stopped ? 'stopped' : 'ok', stopped);   // not counted(): exit 1 is normal here
    if (stopped) return resolve(null);
    resolve(new Set(String(out || '').split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1))));
  };
  try { execFile('lsof', ['-a', '-c', 'claude', '-d', 'cwd', '-Fn'], { timeout: lsofMs, maxBuffer: 16 * 1024 * 1024 }, done); }
  catch (e) { done(e, ''); }
});
let cwdsRead = null;
let cwdsLast = { at: -Infinity, set: new Set() };
/**
 * Gives a promise of the Set of the folders in which a claude process works, or of null when they are not known. The calls
 * that come while a read runs share it, and each result (null too) is used for `cwdsMs` from its end, so a slow `lsof`
 * does not start again for each call. The promise never rejects. The caller must not change the Set.
 */
const claudeProcessCwds = () => {
  if (cwdsRead) return cwdsRead;
  if (Date.now() - cwdsLast.at < cwdsMs) return Promise.resolve(cwdsLast.set);
  return (cwdsRead = (async () => {
    const set = await readCwds();
    cwdsLast = { at: Date.now(), set };
    cwdsRead = null;
    return set;
  })());
};
// `cwds` is the result of claudeProcessCwds(). With null (not known) the transcript alone decides: the live check guards
// Discard, which resets a worktree, so "not known" never means "not live".
const chatActiveIn = (cwds, wtPath) => {
  if (cwds && !cwds.has(wtPath)) return false;
  const dir = transcriptDirFor(wtPath);
  try {
    return readdirSync(dir).some((f) => f.endsWith('.jsonl')
      && Date.now() - statSync(path.join(dir, f)).mtimeMs < CHAT_ACTIVE_MS);
  } catch { return false; }
};
// a run's worktree: the per-project folder, or the flat folder older runs still live in
const worktreeOf = (proj, slug) => {
  const wt = path.join(proj.worktrees, slug), legacy = path.join(proj.legacyWorktrees, slug);
  return !existsSync(wt) && existsSync(legacy) ? legacy : wt;
};
// One `ps` read: the command lines of all processes, or null when ps fails or does not start.
const readProcesses = () => new Promise((resolve) => {
  try {
    execFile('ps', ['-axww', '-o', 'command='], { maxBuffer: 64 * 1024 * 1024 },
      counted('ps', (err, out) => resolve(err ? null : String(out).split('\n'))));
  } catch { resolve(null); }
});
// The command lines of all processes. A failed read is tried again once, then the result is null. The calls that come
// while a read runs share it (also its second try), so a state build with 100 plans starts one process, not one per plan.
let psRead = null;
const processLines = () => psRead || (psRead = (async () => {
  const lines = await readProcesses() ?? await readProcesses();
  psRead = null;
  return lines;
})());
const markedRun = (lines, slug) => !!lines?.some((l) => l.includes('skill-auto-pipeline ' + slug + '.md'));
const chatOpen = (proj, slug) => {
  const chat = ctx.chatNow(), key = proj.name + '/' + slug;
  return chat.chats.has(key) || chat.parked.has(key);
};
/**
 * Gives true when a headless run of the plan works now: one of the process lines `lines` (processLines(), or null) has
 * `skill-auto-pipeline <slug>.md`, or an interactive claude chat works in the plan's worktree (chatActiveIn() with
 * `cwds`, the result of claudeProcessCwds()).
 */
const liveIn = (lines, cwds, proj, slug) => markedRun(lines, slug)
  // the chat panel's own claude runs there too, and chatting is not running the plan
  || (!chatOpen(proj, slug) && chatActiveIn(cwds, worktreeOf(proj, slug)));
/** Gives liveIn() of one plan with the processes of now. It asks `lsof` only when the answer depends on it. */
const pipelineLive = async (proj, slug) => {
  const lines = await processLines();
  if (markedRun(lines, slug)) return true;
  if (chatOpen(proj, slug)) return false;
  return liveIn(lines, await claudeProcessCwds(), proj, slug);
};

// generic flavor: runs tracked by this dashboard in <stateDir>/runs.json
const loadRuns = (proj) => ctx.loadJson(proj.runsFile);
const saveRuns = (proj, r) => {
  mkdirSync(proj.stateDir, { recursive: true });
  writeFileSync(proj.runsFile, JSON.stringify(r, null, 2));
};
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// Each run also records its own exit code to <stateDir>/<slug>.exit (see launchGeneric).
// The in-memory 'exit' listener is lost whenever this server restarts — under launchd
// it restarts on every edit of this file — so the file is the durable source of truth,
// and it is also immune to the pid having been recycled by an unrelated process.
const runExitFile = (proj, slug) => path.join(proj.stateDir, slug + '.exit');
// A launcher may write the same report lines as a pipeline run to $PLAN_REPORT
// (see launchGeneric). Without them, the exit code decides, as it always has.
const runReportFile = (proj, slug) => path.join(proj.stateDir, slug + '.report.md');
const readExit = (proj, slug) => {
  try {
    const f = runExitFile(proj, slug);
    const raw = readFileSync(f, 'utf8').trim();
    if (!raw) return null;
    const code = Number(raw);
    return { code: Number.isFinite(code) ? code : -1, at: new Date(statSync(f).mtimeMs).toISOString() };
  } catch { return null; }
};
const genericRunInfo = (proj, slug) => {
  const { parseReport, outcomeOf } = ctx;
  const r = loadRuns(proj)[slug];
  if (!r) return { run: null, live: false };
  const onDisk = r.exitCode == null ? readExit(proj, slug) : null;
  const code = r.exitCode != null ? r.exitCode : onDisk ? onDisk.code : null;
  const finishedAt = r.finishedAt || (onDisk ? onDisk.at : null);
  const live = code == null && pidAlive(r.pid);
  let status;
  if (live) status = 'RUNNING — ' + (r.label || 'launcher');
  else if (code === 0) status = 'FINISHED — review the result';
  else if (code != null) status = 'FAILED: exit ' + code;
  else status = 'ENDED — process is gone and recorded no exit code';
  let rep = { links: [] };
  try { rep = parseReport(readFileSync(runReportFile(proj, slug), 'utf8')); } catch {}
  // a report's needs-you or failed wins once the process is gone; its "running" does
  // not, or a launcher that dies mid-run would stay in progress for ever
  const told = !live && (rep.outcome === 'needs-you' || rep.outcome === 'failed');
  return {
    run: { status: told && rep.status || status, outcome: told ? rep.outcome : outcomeOf(status),
      links: rep.links, startedAt: r.startedAt || null,
      lastEvent: (finishedAt ? 'finished ' + finishedAt : 'started ' + r.startedAt) || '' },
    live,
  };
};

// claude stores headless transcripts under ~/.claude/projects/<encoded-cwd>/
const transcriptDirFor = (cwd) =>
  path.join(ctx.HOME, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
// Every generic run of every plan shares one transcript dir — the repo root's —
// so listing it whole attributed all 92 sessions ever run in that repo, the
// interactive ones included, to each individual plan, and pointed the "reopen
// the latest session" command at whatever the user happened to do there last.
// A plan's own captured log names the sessions that really belong to it: claude
// stamps session_id on every stream-json event, and the log is appended across
// runs, so a second run adds to the list rather than replacing it.
// Cached on the log's size+mtime — /api/state is polled every 5s per plan.
const sessionIdCache = {};
const sessionIdsInLog = (proj, slug) => {
  const f = path.join(proj.logsDir, slug + '.log');
  try {
    const st = statSync(f);
    const key = st.mtimeMs + ':' + st.size;
    const hit = sessionIdCache[f];
    if (hit && hit.key === key) return hit.ids;
    const ids = new Set(
      [...readFileSync(f, 'utf8').matchAll(/"session_id"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
    );
    sessionIdCache[f] = { key, ids };
    return ids;
  } catch { return new Set(); }
};
// transcript folder -> { mtime, ids }: the session ids of the folder, read again only when the folder mtime changes
const sessionDirs = new Map();
/**
 * Gives the session ids (the `.jsonl` file names without the extension) in the transcript folder `dir`, or [] when
 * the folder is missing. It reads the folder again only when its mtime changes: an add, a remove or a rename of a
 * file changes it. A state build calls it for each plan, also for each archived plan whose folder is gone.
 */
const sessionIds = (dir) => {
  const st = statSync(dir, { throwIfNoEntry: false });
  if (!st || !st.isDirectory()) { sessionDirs.delete(dir); return []; }
  const hit = sessionDirs.get(dir);
  if (hit && hit.mtime === st.mtimeMs) return hit.ids;
  const ids = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => f.replace(/\.jsonl$/, ''));
  if (settled(st.mtimeMs)) sessionDirs.set(dir, { mtime: st.mtimeMs, ids });
  else sessionDirs.delete(dir);
  return ids;
};
// `only` limits the listing to those ids. Omitted for the auto-pipeline flavor,
// whose transcript dir is the plan's own worktree and so is already per-plan.
// The mtime and size of each session come from a new stat on each call: a live session grows.
const sessionsIn = (dir, only) => {
  try {
    return sessionIds(dir)
      .filter((id) => !only || only.has(id))
      .flatMap((id) => {
        // a session removed after the folder read is skipped
        const st = statSync(path.join(dir, id + '.jsonl'), { throwIfNoEntry: false });
        return st ? [{ id, mtime: st.mtimeMs, size: st.size }] : [];
      }).sort((a, b) => a.mtime - b.mtime);
  } catch { return []; }
};

// plan file path -> { key, text, facts }: the parsed header lines of a plan file
const planCache = new Map();
/**
 * Gives the parsed lines of the plan file `file` as `{ text, facts }`, or null when the file is missing. `facts` holds
 * `title, branch, tickets, parent, todo, sprint, lane, master`. `text` is the file text when `keepText` is true, else null.
 * It reads and parses the file again only when its mtime, size or inode changes (and only after the mtime is
 * settled), so a state build does not parse every archived plan again. The caller must not change `facts`.
 * Example: planFacts('/repo/.plans/done/a.md', false) gives { text: null, facts: { title: 'A', tickets: [], ... } }.
 */
const planFacts = (file, keepText) => {
  const { planTitle, planBranch, planBase } = ctx;
  const st = statSync(file, { throwIfNoEntry: false });
  if (!st) { planCache.delete(file); return null; }
  const key = st.mtimeMs + ':' + st.size + ':' + st.ino;
  const hit = planCache.get(file);
  if (hit && hit.key === key && (!keepText || hit.text != null)) return hit;
  const text = readFileSync(file, 'utf8');
  const facts = { title: planTitle(text), branch: planBranch(text), base: planBase(text), tickets: parseTickets(text), parent: planParent(text),
    todo: planTodo(text), sprint: parseSprintLine(text), lane: planLane(text), master: hasMasterMarker(text) };
  const entry = { key, text: keepText ? text : null, facts };
  if (settled(st.mtimeMs)) planCache.set(file, entry);
  else planCache.delete(file);
  return entry;
};
/** Removes the planCache entries of the folders `dirs` whose file is not in `seen` (a removed or moved plan). */
const prunePlanCache = (dirs, seen) => {
  for (const f of planCache.keys()) if (dirs.has(path.dirname(f)) && !seen.has(f)) planCache.delete(f);
};
/** Gives a copy of the tickets of `facts`, so a row never shares its ticket objects with planCache. */
const ticketsOf = (facts) => facts.tickets.map((t) => ({ ...t }));

/**
 * Sets `run.blocked` of a pipeline run that does not run now (blockedOf() of core/blocked.mjs), or leaves it out when
 * the run is not blocked. The run is lost only when its report's own Outcome line and its outcome say `running`, no
 * launch of this server starts it, no chat works on it, its report did not change for LOST_GRACE_MS, and the PID of the
 * last `pipeline session started` line is dead. A lost run gets the status `BLOCKED: lost session — …` and the outcome
 * `failed` (the report file does not change), and `blocked.old` when its report is older than LOST_OLD_MS. Each reason
 * goes through redact(). `launches` maps a plan key to its launch entry (the copy of listPlans()).
 * A run that would be lost but a chat works on it keeps `running` and gets the hidden field `lostChat` (not enumerable,
 * so `/api/state` does not send it): the watcher marks its `running` event, and the conductor skips that event.
 * Example: a `RUNNING` report of 2 minutes ago whose session PID 22 is dead → status `BLOCKED: lost session — the run
 * process (pid 22) is gone; Resume`, outcome `failed`, blocked `{ kind: 'lost', pid: 22, … }`.
 */
const markBlocked = (run, key, reportAt, launches, chat) => {
  const ch = chat.chats.get(key);
  const pid = sessionPid(run.content);
  const dead = run.outcome === 'running' && run.reportOutcome === 'running'
    && launches.get(key)?.state !== 'starting'
    && reportAt != null && Date.now() - reportAt >= LOST_GRACE_MS
    && pid != null && !pidAlive(pid);
  const chatting = !!(ch?.busy || ch?.bg.size || chat.parkedWorking(key));
  if (dead && chatting) Object.defineProperty(run, 'lostChat', { value: true, enumerable: false, writable: true, configurable: true });
  const gone = dead && !chatting;
  const denial = run.denial && /^BLOCKED/.test(String(run.status || '')) ? redact(run.denial) : null;
  const blocked = blockedOf({ status: run.status, outcome: run.outcome, content: run.content, gone, pid, denial, limitStop: run.limitStop });
  if (!blocked) return;
  blocked.reason = redact(blocked.reason);
  run.blocked = blocked;
  if (blocked.kind !== 'lost') return;
  run.status = 'BLOCKED: lost session — the run process (pid ' + pid + ') is gone; Resume';
  run.outcome = 'failed';
  if (Date.now() - reportAt > LOST_OLD_MS) blocked.old = true;
};

const rowsKept = rowMemory();
const namesPass = folderNames();
/**
 * Reads the part of a plan row that comes from many small files: the validation rounds, the worktree, the chat file and the
 * sessions. A new row field that comes from a file goes here, and its source goes into `sig` of diskOf().
 */
const readDisk = (proj, slug) => {
  const chat = ctx.chatNow();
  return { validations: ctx.validationRounds(proj, slug), worktree: !!proj.hasPipeline && existsSync(worktreeOf(proj, slug)),
    asked: existsSync(chat.chatFile(proj, slug)), ...chat.planSessions(proj, slug) };
};
// a copy with new session objects, so a row never shares an object with the memory (the rule of ticketsOf())
const diskCopy = (disk) => ({ ...disk, ...(disk.sessions ? { sessions: disk.sessions.map((s) => ({ ...s })) } : {}) });
/**
 * Gives readDisk() of a plan from memory, and reads it again only when one of its sources changed or its time ended
 * (ROW_RECHECK_MS; 0 turns the memory off). `names` is the folder lookup of this pass (folderNames()), `reports` is
 * validationIndex() of the project, `cwds` is the result of claudeProcessCwds(), and `live` tells if the plan's run works
 * now. A row on which something works now (a run, a chat, a claude process, a validator) is not kept: its files change
 * with no sign in the checked sources.
 * It is synchronous, and it must stay so: with an `await` between the read and set(), two builds that overlap could keep an
 * old value.
 * Example: a new session file in the plan's transcript folder changes the folder mtime, so the next build reads the row
 * again and shows the session.
 */
const diskOf = (proj, slug, { names, reports, cwds, live }) => {
  const keepMs = ctx.ROW_RECHECK_MS;
  if (!(keepMs > 0)) return readDisk(proj, slug);
  let wtPath = null, wtThere = false;
  if (proj.hasPipeline) {
    // the rule of worktreeOf(), with the folder lists of this pass
    const legacy = !names(proj.worktrees).has(slug) && names(proj.legacyWorktrees).has(slug);
    wtPath = path.join(legacy ? proj.legacyWorktrees : proj.worktrees, slug);
    wtThere = legacy || names(proj.worktrees).has(slug);
  }
  if (live || !cwds || cwds.has(wtPath) || chatOpen(proj, slug)) {
    rowsKept.drop(proj.name, slug);
    return readDisk(proj, slug);
  }
  const chatFile = ctx.chatNow().chatFile(proj, slug);
  const chatAt = names(path.dirname(chatFile)).has(path.basename(chatFile)) ? fileStamp(chatFile) : null;
  // a project with no pipeline finds the plan's session ids in its run log, and Clear run deletes that log
  const logAt = proj.hasPipeline ? null : fileStamp(path.join(proj.logsDir, slug + '.log'));
  const sig = JSON.stringify([proj.root, proj.hasPipeline, wtPath, wtThere, chatAt?.key, logAt?.key,
    (reports.get(slug) || []).map((r) => r.file)]);
  const hit = rowsKept.get(proj.name, slug, sig);
  if (hit) return diskCopy(hit);
  const disk = readDisk(proj, slug);
  const recent = (at) => at != null && Date.now() - at < CHAT_ACTIVE_MS;
  const keep = [chatAt, logAt].every((st) => !st || settled(st.mtimeMs))
    // the worktree came or went after the folder lists of this pass
    && disk.worktree === wtThere
    && !disk.sessions?.some((s) => recent(s.mtime))
    && !recent(ctx.projectPlansNow().emptyReportAt(proj, slug))
    // an upgrade chat: its folder comes from another file
    && !disk.addDirs;
  if (keep) rowsKept.set(proj.name, slug, sig, diskCopy(disk), keepMs);
  return disk;
};

// how long listPlans() works before it gives the event loop to other requests
const SLICE_MS = 20;
// project root -> the pass (indexPass) that set its shared branch map
const branchPass = new Map();
/**
 * Gives the plan rows of a project for GET /api/state: the active plans, then the archived ones. It gives the event
 * loop free between two rows (timeSlices), so a build of many plans does not stop the other requests.
 * It fills `branches` with slug → the branch that the plan names: a build filters its worktrees with this map, not with
 * the shared one of a later build. An active plan whose file moves away during the build has no row.
 */
const listPlans = async (proj, branches = {}) => {
  const { loadSummaries, loadMeta, prsFor, prLists, ownBranch, loadJson, watchFile, queueOn, loadWatch, prUpdateHeld, loadOrder, planFiles, pipelineRunInfo, planWaits, doneFiles, GATE_FRESH_MS } = ctx;
  const projectPlans = ctx.projectPlansNow(), launch = ctx.launchNow(), conductor = ctx.conductorNow(), sprints = ctx.sprintsNow(), chat = ctx.chatNow();
  const pass = ++projectPlans.indexPass;
  const turn = timeSlices(SLICE_MS);
  const summaries = loadSummaries(proj);
  const meta = loadMeta(proj);
  const prs = prsFor(proj);
  const allPrs = (prLists[proj.root] || {}).allByBranch || {};
  const prOf = (slug) => { const b = ownBranch(proj, slug, branches); return (b ? allPrs[b] : prs['auto/' + slug]) || null; };
  // the watcher's saved waits, read once (a dashboard without the watcher lock shows them too)
  const w = loadJson(watchFile(proj), null);
  const savedWaits = w && typeof w === 'object' ? w.waits : null;
  // the launch line of the whole computer: a plan in line shows as launch { state: 'queued' }
  let queue = [];
  if (queueOn()) try { queue = launch.readQueue(); } catch {}
  // the PR update of each plan for the chat's status line (queue and last stop from watch.json)
  const watchNow = proj.hasPipeline && proj.autoUpdatePrs ? loadWatch(proj) : null;
  const prUpdateOf = (slug, pr) => {
    const branch = 'auto/' + slug;
    if (!watchNow || !pr || pr.state !== 'OPEN') return null;
    return prUpdateView({ pr, held: prUpdateHeld(proj, slug), queued: watchNow.prUpdates[branch], stop: watchNow.prStops[branch] });
  };
  // the dash launch go records the watcher has not started: the row shows that the plan waits for its start
  const goBy = new Map();
  if (proj.group && proj.hasPipeline) try { for (const g of await conductor.goList(proj)) goBy.set(g.slug, { at: g.at, held: g.held }); } catch {}
  // the paused sprints of the group: the watcher does not start their plans by Waits for lines (conductor.sprintPaused())
  let pausedSprints = new Set();
  // the proposed sprints with a branch: the watcher starts their plans only after Confirm (conductor.sprintUnconfirmed())
  let unconfirmedSprints = new Set();
  // the group's sprint files, read once for the Sprint and Base check of each plan (conductor.sprintBaseHold())
  let sprintList = null;
  if (proj.group) try {
    sprintList = sprints.load(proj.group);
    pausedSprints = new Set(sprintList.filter((x) => x.sprint.status === 'paused').map((x) => x.name));
    unconfirmedSprints = new Set(sprintList.filter((x) => x.sprint.status === 'proposed' && x.sprint.kind === 'long').map((x) => x.name));
  } catch {}
  // the owner's start order: the place of a waiting plan, and the plan above it that it waits for
  const order = loadOrder();
  // the parent branch of a plan with no Base line: the base of the project's runs (a project with no pipeline has none)
  const runBase = proj.hasPipeline ? ctx.pipelineBase(proj) : null;
  // the plan files read in this pass: planCache drops the entries of the other files of these folders
  const seenFiles = new Set();
  // The launch entries of this build are copies: a launcher that exits while the build reads the reports or the processes
  // still shows as starting, so its plan is not a row with no run and no launch (the launch gate counts the rows).
  const copyOf = (entries) => entries.map(([key, l]) => [key, { ...l }]);
  const launches = new Map(copyOf([...launch.launches].filter(([, l]) => l.state === 'starting')));
  // first loop: all that is read before the live check
  const found = [];
  for (const f of planFiles(proj)) {
    await turn();
    const slug = f.replace(/\.md$/, ''), file = path.join(proj.plansDir, f);
    let pf = null;
    try { pf = planFacts(file, true); } catch (e) { if (existsSync(file)) throw e; }
    // archived or deleted since the folder was read
    if (!pf) continue;
    seenFiles.add(file);
    branches[slug] = pf.facts.branch;
    found.push({ f, slug, content: pf.text, facts: pf.facts,
      ...(proj.hasPipeline ? { run: pipelineRunInfo(proj, slug) } : genericRunInfo(proj, slug)) });
  }
  // one process read for all rows, then the launch entries of the same moment
  const cwdsNow = proj.hasPipeline ? claudeProcessCwds() : new Set();
  const lines = proj.hasPipeline && found.length ? await processLines() : null;
  for (const [key, l] of copyOf([...launch.launches])) launches.set(key, l);
  const cwds = await cwdsNow;
  // what diskOf() checks, looked at after the live check, so the worktree of a row is not older than its live check
  const sourcesNow = () => ({ names: namesPass(), reports: projectPlans.validationIndex(proj), cwds });
  let sources = sourcesNow();
  const active = [];
  for (const { f, slug, content, facts, run, live: genericLive } of found) {
      await turn();
      const key = proj.name + '/' + slug;
      const live = proj.hasPipeline ? liveIn(lines, cwds, proj, slug) : genericLive;
      // a run that runs now has no run log line yet: its tokens come from its growing .log
      if (proj.hasPipeline && run && live) run.usage = planUsage(key, { run: liveRunUsage(path.join(proj.autoRunsDir, slug + '.log')) });
      let reportAt = null;
      try { reportAt = statSync(proj.hasPipeline ? path.join(proj.autoRunsDir, slug + '.md') : runReportFile(proj, slug)).mtimeMs; } catch {}
      if (proj.hasPipeline && run && !live) markBlocked(run, key, reportAt, launches, chat);
      // the group that goes first, from the last gate check of this server, only while it is fresh (GATE_FRESH_MS)
      const gate = live ? null : launch.lastGate();
      const shareWait = gate && Date.now() - gate.at <= GATE_FRESH_MS ? launch.shareWait(gate, proj.group, key, order) : null;
      active.push({
        reportAt, waits: planWaits(key, slug, content, savedWaits),
        tickets: ticketsOf(facts), parent: facts.parent, todo: facts.todo, sprint: facts.sprint, baseBranch: facts.base || runBase,
        // the plan's lane line and the owner's "full" pick of the fast-lane switch (features/fast-lane/fast-lane.mjs)
        planLane: facts.lane, fastLanePick: meta[slug]?.lane === 'full' ? 'full' : null,
        master: facts.master,
        slug, file: f, key,
        title: facts.title || slug,
        summary: summaries[slug] || null,
        summarizing: ctx.summarizingNow() === key || ctx.summaryQueue.some((q) => q.key === key),
        // a launch starting now wins; a plan in line wins over an old "didn't start" of this server,
        // so a re-launch through another dashboard on the same HOME shows in line here too
        launch: live ? null : launches.get(key)?.state === 'starting' ? launches.get(key)
          : launch.queuedLaunch(queue, key) || launches.get(key) || null,
        run, live,
        ...diskOf(proj, slug, { ...sources, live }),
        status: meta[slug]?.status || null,
        // the owner holds the plan (⏸ Hold): nothing starts it until ▶ Release
        hold: meta[slug]?.hold || null,
        // the plan's Sprint line names a paused sprint: the watcher does not start it by its Waits for lines
        sprintPaused: pausedSprints.has(facts.sprint),
        // the plan's Sprint line names a proposed sprint with a branch: the watcher starts it only after Confirm
        sprintUnconfirmed: unconfirmedSprints.has(facts.sprint),
        // the plan's Sprint and Base lines do not agree with a long sprint: dash push, dash launch and the watcher hold it
        sprintBaseHold: proj.group && sprintList ? conductor.sprintBaseHold(proj.group, content, sprintList) : null,
        // the plan file is not on origin/sprint/<x> yet: the watcher waits for the merge of the base branch (sprint-merge.mjs, D9)
        sprintMergeWait: proj.group ? sprints.mergeWait(proj.name, slug) : null,
        // why the watcher holds a met plan: its file is not on origin/<base> yet or differs there, or the fetch before
        // the start failed (watch.json pushWaits, #313, #315)
        pushWait: (w && typeof w === 'object' && w.pushWaits && typeof w.pushWaits[slug] === 'string') ? w.pushWaits[slug] : null,
        // the watcher has a start record of the plan (watch.json launched): it does not start it by its waits again
        autoStarted: !!(w && typeof w === 'object' && w.launched?.[slug]),
        // why the auto-resume after a usage limit does not start now (watch.json resumeHolds, #394 D8), or why a run that
        // Pause all stopped waits for its resume (the slot shares)
        resumeHeld: (!live && w && typeof w === 'object' && w.resumeHolds && typeof w.resumeHolds === 'object'
          && typeof w.resumeHolds[slug]?.reason === 'string') ? w.resumeHolds[slug].reason
          : gate?.share?.paused.has(key) ? shareWait : null,
        // the plan waits for a group that goes first (docs/plans-dashboard.md, "Slot shares of the groups")
        shareWait,
        // the full text of the last closed gate check of this server, only while it is fresh (GATE_FRESH_MS)
        slotWhy: live || !launch.lastGate() || Date.now() - launch.lastGate().at > GATE_FRESH_MS ? null : gateText(launch.lastGate()),
        tags: meta[slug]?.tags || [],
        chatting: !!(chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key)),
        chatWaits: chat.chats.get(key)?.waits.size || 0,
        pr: prOf(slug),
        prUpdate: prUpdateOf(slug, prOf(slug)),
        go: live ? null : goBy.get(slug) || null,
        startRank: live || rankOf(order, key) === Infinity ? null : rankOf(order, key),
        startAfter: live ? null : firstBlocker(order, ctx.startReadyNow(), key),
      });
  }
  // archived plans (doneDir): read-only rows — no run state, no summarizer cost
  const activeSlugs = new Set(active.map((p) => p.slug));
  const archived = [];
  sources = sourcesNow();
  for (const f of doneFiles(proj)) {
      const slug = f.replace(/\.md$/, '');
      if (activeSlugs.has(slug)) continue;
      await turn();
      let title = slug;
      let tickets = [];
      let parent = null;
      let todo = 0;
      let sprint = null;
      let master = false;
      let lane = null;
      let baseBranch = runBase;
      try {
        const file = path.join(proj.doneDir, slug + '.md');
        seenFiles.add(file);
        const facts = planFacts(file, false)?.facts;
        if (facts) {
          ({ master, lane, parent, todo, sprint } = facts);
          title = facts.title || slug;
          baseBranch = facts.base || runBase;
          tickets = ticketsOf(facts);
          branches[slug] = facts.branch;
        }
      } catch {}
      const key = proj.name + '/' + slug;
      archived.push({
        slug, file: slug + '.md', key, title, tickets, parent, todo, sprint, baseBranch, master, planLane: lane, fastLanePick: null,
        summary: summaries[slug] || null, summarizing: false,
        ...diskOf(proj, slug, { ...sources, live: false }),
        run: null, live: false, archived: true, reportAt: null, waits: null,
        status: meta[slug]?.status || null, tags: meta[slug]?.tags || [],
        chatting: !!(chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key)),
        chatWaits: chat.chats.get(key)?.waits.size || 0,
        pr: prOf(slug),
      });
  }
  prunePlanCache(new Set([proj.plansDir, proj.doneDir]), seenFiles);
  rowsKept.prune(proj.name, new Set([...active, ...archived].map((p) => p.slug)));
  // a build that ends after a later one of the same project does not put its older map back
  if (pass > (branchPass.get(proj.root) || 0)) {
    branchPass.set(proj.root, pass);
    projectPlans.planBranches[proj.root] = branches;
  }
  return kidCounts([...active, ...archived]);
};


  return { routes: [], CHAT_ACTIVE_MS, sessionIdCache, claudeProcessCwds, chatActiveIn, worktreeOf, processLines, pipelineLive, loadRuns, saveRuns, pidAlive, runExitFile, runReportFile, readExit, genericRunInfo, transcriptDirFor, sessionIdsInLog, sessionsIn, listPlans, planFacts, planCache, sessionDirs, get psRead() { return psRead; }, set psRead(value) { psRead = value; } };
}
