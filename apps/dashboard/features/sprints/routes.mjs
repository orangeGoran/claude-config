// The route module of the sprints of a group: the sprint files, the "Waits for" notes, the checkpoint state, the fifteen
// /api/sprint… rows, the engines of a sprint plan (enginesFor()) and the watcher sprint step.
// The server gives its functions and paths in through the context (`server.mjs`, `CTX`).
// Guide: docs/plans-dashboard.md, "Sprints". Pure helpers: ./sprints.mjs
// The conductor proposes (POST /api/sprint), the owner confirms, discards and ends in the checklist
// (POST /api/sprint/status, ./sprint-status.mjs, /discard), the conductor moves the deadline (POST /api/sprint/deadline);
// the watcher checks the checkpoints (sprintTick); Confirm makes the branches of a sprint, and the conductor repairs a
// missing one (POST /api/sprint/branch, ./sprint-branch.mjs);
// the watcher and the conductor merge the base branch into them (POST /api/sprint/merge, ./sprint-merge.mjs);
// the conductor brings an ended long sprint back to the base branches (POST /api/sprint/merge-back, ./merge-back.mjs).
// The watcher sprint step also keeps one GitHub issue per sprint current (./issue-sync.mjs), and asks the trusted
// PO logins for a review of each finished sprint PR (./po-review-sync.mjs), and merges its ready PRs (./auto-merge-sync.mjs).
import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, unlinkSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  safeSprintName, parseTime, parseSprint, sprintText, setSprintHeader, addSprintTicket, sprintView,
  checkpointChanges, sprintOverlaps, sprintRefKey, sprintReport, SPRINT_NOTE_MAX, LIVE_STATUSES, sprintBranchName,
  parseSprintLine, setSprintEngines, ENGINES_TWICE,
} from './sprints.mjs';
import { sprintBranch } from './sprint-branch.mjs';
import { sprintStatusRoute } from './sprint-status.mjs';
import { sprintIssueSync } from './issue-sync.mjs';
import { sprintLabelSync } from './label-sync.mjs';
import { poReviewSync } from './po-review-sync.mjs';
import { autoMergeSync, SAVE_FAILED } from './auto-merge-sync.mjs';
import { sprintMerge } from './sprint-merge.mjs';
import { sprintSession, mergeSessionArgs } from './sprint-session.mjs';
import { mergeBack } from './merge-back.mjs';
import { mergeBackState, MERGING } from './merge-back-state.mjs';
import { sprintEdit } from './sprint-edit.mjs';
import { followUpReader, sprintFollowUps } from './follow-ups.mjs';
import { ENGINE_STEPS, ENGINE_GLOBAL, engineChoices, isEngineValue } from '../../engines.mjs';
import { planUsage, runMinutes } from '../../insights.mjs';
import { safeGroup, planRows } from '../../core/groups.mjs';
import { noteRecover, writeIfUnchanged } from '../conductor/conductor.mjs';
import { redact } from '../../core/watch.mjs';
import { envMs } from '../../core/env.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const SPRINTS_NEEDS = ['json', 'allProjects', 'loadJson', 'tilde', 'ledgerNow', 'groupChatProj', 'groupProjects', 'groupState', 'STALE_RUN_MS', 'holdsLock', 'fence', 'addEvents', 'conductorSoon', 'fileState', 'canNotify', 'mutedNow', 'notifyMac', 'eventsFile', 'gitIn', 'gitRaw', 'pipelineBase', 'dashPushNow', 'conductorNow',
  'DASH_REPO', 'ENV', 'worktreeOf', 'pidAlive', 'chats', 'parkedWorking', 'chatEnd', 'pipelineLive', 'projectChatNow', 'CLAUDE_DIR',
  'gh', 'ghProblem', 'questionsState', 'LOST_LOCK', 'prLists', 'questionLists', 'ticketsToRead', 'QUESTION_KEEP_MS', 'QUESTION_TICKETS_MAX',
  'PR_JQ', 'listOpenPrs', 'repoOf', 'refreshPrList', 'PORT', 'suiteNow', 'enginesNow',
  'prNow', 'prUpdateNow', 'launchNow', 'ownerQuestions', 'poQuestions', 'refreshQuestions'];

/**
 * Makes the sprints area of one server from the server context `ctx` (the keys of SPRINTS_NEEDS).
 * Gives an object with these keys:
 * - `routes`: the fifteen rows of /api/sprint… for `ROUTES`.
 * - `load(group)`: every sprint file of the group (loadSprints()).
 * - `enginesFor(group, planText)`: the engines of the plan's proposed, active or paused sprint (`{ name, engines }`), or null.
 * - `active(group, cache)`: the active sprints with no errors, read once per watcher tick with `cache`.
 * - `longSprints(group, cache)`: the long sprints that are not ended, `[{ name, branch, active }]`.
 * - `sprintGone(group, name)`: true when the sprint is conclusively over (ended, or no file and no `.note-old`).
 * - `state(group, st, opts)`: the `sprints` field of GET /api/ledger.
 * - `tick(group, st, cache)`: the watcher sprint step (the PO review requests, the sprint issue and label syncs, then the checkpoints).
 * - `needsState(group, cache)`: tells if the watcher must build the plan state for the group: an active or paused
 *   sprint with no errors, or an ended sprint whose issue still needs its close.
 * - `propose`, `deadline`, `setEngines`, `addTicket`, `discard`, `note`, `done`, `open`: the handlers of the POST rows; each
 *   takes the request body and gives `{ code, body }`.
 * - `setStatus`: the async handler of POST /api/sprint/status (./sprint-status.mjs); it gives a promise of `{ code, body }`.
 * - `branch`: the async handler of POST /api/sprint/branch (sprintBranch()); it gives a promise of `{ code, body }`.
 * - `merge`: the handler of POST /api/sprint/merge; it takes the request body and gives `{ code, body }`.
 * - `mergeSession`: the async handler of POST /api/sprint/merge-session (./sprint-session.mjs); `sessionArgs(m)`: the claude
 *   arguments of a merge session chat (mergeSessionArgs()).
 * - `mergeCheck(proj, slug, text, cache)`: the async merge hold reason of a plan (./sprint-merge.mjs fileWait()).
 * - `mergeWait(project, slug)`: the saved merge hold reason of a plan, or null.
 * - `mergeBack`: the async handler of POST /api/sprint/merge-back (mergeBack()); it gives a promise of `{ code, body }`.
 */
export function sprintsRoutes(ctx) {
  /** The largest sprint file that the server reads. */
  const SPRINT_MAX = 64 * 1024;
  /** The number of ended sprints that the checklist shows (the newest). */
  const ENDED_SHOWN = 5;
  /** Gives the folder of the sprint files of `group`. */
  const sprintsDir = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, 'sprints');
  /** Gives the path of the sprint file `name` of `group`. */
  const sprintFile = (group, name) => path.join(sprintsDir(group), name + '.md');
  /** Gives the path of the checkpoint state of `group`: `{ <sprint>: { reached: { <id>: at }, missed: { <id>: at } } }`. */
  const sprintStateFile = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, 'sprint-state.json');

  /**
   * Gives one error per `@<project>` of the sprint `tickets` that is not in `members` (a Set of the group's project
   * names): `@<project> is not a project of the group`, each project once.
   */
  const sprintProjectErrors = (tickets, members) => {
    const bad = new Set();
    for (const t of tickets || []) for (const p of t.projects || []) if (!members.has(p)) bad.add(p);
    return [...bad].map((p) => '@' + p + ' is not a project of the group');
  };

  /**
   * Reads every sprint file of `group` (no count limit). First puts back each `<name>.md` that an interrupted
   * writeIfUnchanged() left as `<name>.md.note-old`. Gives `[{ name, path, file, text, stamp, sprint }]` sorted by name:
   * `stamp` is the stat taken before the read, `sprint` the parseSprint() result, plus one error per `@<project>` of a
   * ticket that is no project of the group. A file over 64 KB, or one that cannot be read, gives the empty parseSprint('')
   * shape with that one error.
   */
  const loadSprints = (group) => {
    if (!safeGroup(group)) return [];
    const dir = sprintsDir(group);
    let names = [];
    try { names = readdirSync(dir); } catch { return []; }
    for (const n of names) {
      if (!n.endsWith('.md.note-old')) continue;
      try { noteRecover(ctx.ledgerNow().CONDUCTOR_IO, path.join(dir, n.slice(0, -'.note-old'.length))); } catch {}
    }
    try { names = readdirSync(dir); } catch { return []; }
    const members = new Set(ctx.allProjects().filter((p) => p.group === group).map((p) => p.name));
    const out = [];
    for (const n of names.sort()) {
      if (!n.endsWith('.md') || !safeSprintName(n.slice(0, -3))) continue;
      const f = path.join(dir, n), name = n.slice(0, -3);
      const stamp = ctx.ledgerNow().CONDUCTOR_IO.stat(f);
      const broken = (err) => ({ ...parseSprint(''), errors: [err] });
      let text = '', sprint;
      if (!stamp) continue;
      if (stamp.size > SPRINT_MAX) sprint = broken('the sprint file is larger than 64 KB');
      else {
        try { text = readFileSync(f, 'utf8'); sprint = parseSprint(text); }
        catch (e) { sprint = broken('cannot read the sprint file: ' + ((e && e.code) || 'unknown')); }
        sprint.errors.push(...sprintProjectErrors(sprint.tickets, members));
      }
      out.push({ name, path: ctx.tilde(f), file: f, text, stamp, sprint });
    }
    return out;
  };
  /**
   * Gives loadSprints(`group`), read once per watcher tick: `cache` is the tick's Map (watchTick()); with no `cache`
   * it reads the files now.
   */
  const sprintsOnce = (group, cache) => {
    if (!cache) return loadSprints(group);
    const k = 'sprints:' + group;
    if (!cache.has(k)) cache.set(k, loadSprints(group));
    return cache.get(k);
  };
  /** Gives the sprints of `group` whose status is `active` and that have no errors (read once per tick with `cache`). */
  const activeSprints = (group, cache) => sprintsOnce(group, cache).filter((s) => s.sprint.status === 'active' && !s.sprint.errors.length);
  /**
   * Gives the long sprints of `group` that are not ended, sorted by name: `[{ name, branch, active }]`. `branch` is
   * sprintBranchName(); `active` is true for status `active` with no errors. A file with errors keeps the kind that
   * parseSprint() could read, so it stays in the list with `active: false`. Read once per tick with `cache`.
   */
  const longSprints = (group, cache) => sprintsOnce(group, cache)
    .filter((s) => s.sprint.kind === 'long' && s.sprint.status !== 'ended')
    .map((s) => ({ name: s.name, branch: sprintBranchName(s.name), active: s.sprint.status === 'active' && !s.sprint.errors.length }));
  /**
   * Tells if the sprint `name` of `group` is conclusively over (the rule of sprintTick()): its file was read with the
   * status `ended`, or the file and its `.note-old` recovery file are both absent. A file that is paused, cannot be read,
   * is over 64 KB or has errors gives false.
   */
  const sprintGone = (group, name) => {
    if (!safeSprintName(name)) return false;
    const s = loadSprints(group).find((x) => x.name === name);
    if (s) return s.sprint.status === 'ended';
    const f = sprintFile(group, name);
    return ctx.fileState(f) === 'none' && ctx.fileState(f + '.note-old') === 'none';
  };
  /** The merge of the base branch into the branches of the long sprints (./sprint-merge.mjs). */
  const merge = sprintMerge(ctx, { load: sprintsOnce, held: (...args) => session.holds(...args) });
  /** The Claude sessions that solve a merge conflict in a sprint worktree (./sprint-session.mjs). */
  const session = sprintSession(ctx, { merge });
  /** Gives the path of the "Waits for" notes of `group`: `{ <sprint>: { <ref key>: { text, at } } }` (sprintRefKey()). */
  const sprintNotesFile = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, 'sprint-notes.json');
  /** Gives the saved "Waits for" notes of `group` (an object; a missing or bad file gives {}). */
  const loadSprintNotes = (group) => {
    const s = ctx.loadJson(sprintNotesFile(group), {});
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  };
  /**
   * Sets the "Waits for" note of one ticket of a sprint (POST /api/sprint/note, dash sprint-note): the body is
   * `{ group, name, ref, text }`; an empty `text` removes the note. The sprint must be proposed or active and list the
   * ticket; the text is one line of at most SPRINT_NOTE_MAX characters. Gives `{ code, body }`.
   * Example: `{ group: 'acme', name: 'lang-demo', ref: '#42', text: 'merge after #41' }` shows "merge after #41" in the row of #42.
   */
  const sprintNote = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const key = sprintRefKey(b.ref);
    if (!key) return no(400, 'bad ref');
    const text = typeof b.text === 'string' ? b.text.trim() : null;
    if (text == null || text.length > SPRINT_NOTE_MAX || /[\r\n]/.test(text)) return no(400, 'bad text: one line of at most ' + SPRINT_NOTE_MAX + ' characters');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    if (!LIVE_STATUSES.includes(s.sprint.status)) return no(409, 'sprint ' + name + ' is ' + (s.sprint.status || 'without a good Status line'));
    if (!s.sprint.tickets.some((t) => sprintRefKey(t.ref) === key)) return no(404, b.ref + ' is not a ticket of sprint ' + name);
    const all = loadSprintNotes(group);
    const mine = { ...(all[name] || {}) };
    if (text) mine[key] = { text, at: new Date().toISOString() };
    else delete mine[key];
    const next = { ...all, [name]: mine };
    if (!Object.keys(mine).length) delete next[name];
    const f = sprintNotesFile(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    renameSync(tmp, f);
    return { code: 200, body: { ok: true, cleared: !text } };
  };
  /** Gives the path of the done-by-hand marks of `group`: `{ <sprint>: { <ref key>: { at } } }` (sprintRefKey()). */
  const sprintDoneFile = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, 'sprint-done.json');
  /** Gives the saved done-by-hand marks of `group` (an object; a missing or bad file gives {}). */
  const loadSprintDone = (group) => {
    const s = ctx.loadJson(sprintDoneFile(group), {});
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  };
  /** Writes the done-by-hand marks `next` of `group` (a temp file and a rename). */
  const saveSprintDone = (group, next) => {
    const f = sprintDoneFile(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    renameSync(tmp, f);
  };
  /**
   * Marks one ticket of a sprint done by hand, or removes the mark (POST /api/sprint/done, dash sprint-done, the ✓ Mark
   * done button of a sprint row): the body is `{ group, name, ref, done }` (`done` true or false). It is for work that
   * was done with no plan (a closed issue, a PR made by hand): sprintView() then counts the ticket as done. The sprint
   * must be proposed, active or paused and list the ticket. Gives `{ code, body }` with `{ ok, done }`.
   * Example: `{ group: 'acme', name: 'lang-demo', ref: '#42', done: true }` moves #42 from "needs plan" to "done".
   */
  const sprintDone = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const key = sprintRefKey(b.ref);
    if (!key) return no(400, 'bad ref');
    if (typeof b.done !== 'boolean') return no(400, 'bad done: true or false');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    if (!LIVE_STATUSES.includes(s.sprint.status)) return no(409, 'sprint ' + name + ' is ' + (s.sprint.status || 'without a good Status line'));
    if (!s.sprint.tickets.some((t) => sprintRefKey(t.ref) === key)) return no(404, b.ref + ' is not a ticket of sprint ' + name);
    const all = loadSprintDone(group);
    const mine = { ...(all[name] || {}) };
    if (b.done) mine[key] = { at: new Date().toISOString() };
    else delete mine[key];
    const next = { ...all, [name]: mine };
    if (!Object.keys(mine).length) delete next[name];
    saveSprintDone(group, next);
    return { code: 200, body: { ok: true, done: b.done } };
  };
  /** Gives the saved checkpoint state of `group` (an object; a missing or bad file gives {}). */
  const loadSprintState = (group) => {
    const s = ctx.loadJson(sprintStateFile(group), {});
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  };

  /**
   * Gives the times of the sprint events of `group` from its event log: Map(sprint name → `{ confirmed, ended }`), the ISO
   * times of the last `sprint-confirmed` and `sprint-ended` event of each sprint. A missing log gives an empty Map.
   */
  const sprintTimes = (group) => {
    const m = new Map();
    let t = '';
    try { t = readFileSync(ctx.eventsFile(ctx.groupChatProj(group)), 'utf8'); } catch {}
    for (const line of t.split('\n')) {
      if (!line.includes('"sprint-confirmed"') && !line.includes('"sprint-ended"')) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (!e || typeof e.sprint !== 'string' || typeof e.at !== 'string') continue;
      const x = m.get(e.sprint) || {};
      if (e.type === 'sprint-confirmed') x.confirmed = e.at;
      else if (e.type === 'sprint-ended') x.ended = e.at;
      m.set(e.sprint, x);
    }
    return m;
  };
  /** The ordered merge-back of an ended long sprint (./merge-back.mjs), and its saved state (./merge-back-state.mjs). */
  const backWalk = mergeBack(ctx, { load: loadSprints });
  const backState = mergeBackState(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g), look: backWalk.look });
  /** The handler of POST /api/sprint/merge-back: it saves the answer of the walk. */
  const back = async (b) => {
    const r = await backWalk.run(b);
    try { if (r.code === 200) backState.save(String(b.group).toLowerCase(), b.name, r.body); }
    catch (e) { console.log('merge-back state ' + b.group + '/' + b.name + ': ' + redact(String((e && e.message) || e))); }
    return r;
  };
  /** The PO review part (./po-review-sync.mjs): the record file, the step of the watcher and the `reviews` field. */
  const reviews = poReviewSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g) });
  /** The merge setting (./auto-merge-sync.mjs): its files, its POST handler, the merge step and the `autoMerge` field. */
  const autoMerge = autoMergeSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g), load: loadSprints, gone: sprintGone, recheckMs: envMs('DASH_AUTO_MERGE_RECHECK_MS', 60000) });
  /** The sprint issue part (./issue-sync.mjs): the record file, the sync of the watcher step and the `issue` field. */
  const issues = sprintIssueSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g), savedOf: loadSprintState, marksOf: loadSprintDone, timesOf: sprintTimes,
    recordsOf: (g, n) => reviews.recordsOf(g, n) });
  /** The sprint label part (./label-sync.mjs): the label `sprint:<name>` in the group repos and on the tickets. */
  const labels = sprintLabelSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g) });
  /** The follow-up reader (./follow-ups.mjs): the tickets that lead chats and runs created, from the events.jsonl files. */
  const followUps = followUpReader({ read: (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } },
    stat: (f) => { try { return statSync(f); } catch { return null; } } });

  /**
   * Gives the `sprints` field of GET /api/ledger for `group`; `st` is the parsed /api/state body. Each sprint is its
   * sprintView() (the group's planRows() and the saved checkpoint times) with `name`, `path`, `status`, `endedAt` (of an ended sprint: the time of its `sprint-ended` event, else its file time; else null), `report` (only an ended sprint: sprintReport()), `others` (the
   * plans that are not archived, not done and not parent plans, and whose Sprint line names it while it is not active: `{ project, slug, title }`) and, per ticket, `alsoIn` (sprintOverlaps())
   * and `note` (its "Waits for" note `{ text, at }`, sprintNote(), or null), and `issue` (its GitHub issue `{ repo, number,
   * url, closed, error }` of ./issue-sync.mjs, or null), and `reviews` (the PO review requests of its PRs `{ pull, url,
   * requested, unconfirmed, error }` of ./po-review-sync.mjs; a `missing` entry gives []), and `autoMerge` (the merge setting, viewOf()
   * of ./auto-merge-sync.mjs; a `missing` entry gives null), and `followUps` (the tickets that its work created, sprintFollowUps() of ./follow-ups.mjs; a `missing` entry gives []; none with `liveOnly`), and, for an active or paused long sprint, `sync` (syncOf() of ./sprint-merge.mjs: per pipeline repo the count of base commits that sprint/<name> lacks, the running merge and the last merge result).
   * A Sprint line of an active plan with no file gives one `status: 'missing'` entry. Sorted: active and then paused by
   * priority and name, proposed, the others (missing, no good status), then the ended ones (only the 5 newest, unless `all`).
   * An ended sprint with a branch has the status `merging` and `mergeBack` (`{ repos }`, the last walk) until its
   * merge-back is done (./merge-back-state.mjs); it has no report yet and is never cut.
   * With `liveOnly`, only the sprints with a status of LIVE_STATUSES (proposed, active, paused) or `merging`: no other ended sprint, no
   * `missing` entry, and no read of the sprint event log (sprintTimes()) and no report (sprintReport()). The Chats side view
   * of GET /api/state uses it.
   */
  const sprintsState = (group, st, { all = false, liveOnly = false } = {}) => {
    const now = Date.now();
    const rows = planRows(ctx.groupProjects(group, st), now, ctx.STALE_RUN_MS);
    const saved = loadSprintState(group), notes = loadSprintNotes(group), marks = loadSprintDone(group);
    // an ended sprint with a branch keeps its place in the list until its merge-back is done
    const backs = backState.load(group), isMerging = (s) => backState.isMerging(group, s, backs);
    const files = liveOnly ? loadSprints(group).filter((s) => LIVE_STATUSES.includes(s.sprint.status) || isMerging(s)) : loadSprints(group);
    const live = files.filter((s) => LIVE_STATUSES.includes(s.sprint.status))
      .map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
    // a done plan of an ended sprint is history, not a warning: only the plans that can still run count; a parent plan
    // never runs (its step never becomes done), so it never counts
    const open = (r) => !r.archived && !r.parent && r.step !== 'done';
    const othersOf = (name) => rows.filter((r) => r.sprint === name && open(r)).map((r) => ({ project: r.project, slug: r.slug, title: r.title }));
    const times = files.some((s) => s.sprint.status === 'ended' && !isMerging(s)) ? sprintTimes(group) : new Map();
    const recs = issues.loadIssues(group);
    const lrecs = labels.loadLabels(group);
    const rv = reviews.load(group);
    // the ⚙ engines, so the `global` option of each engine select names the engine it stands for
    const choices = engineChoices(ctx.enginesNow().load());
    const fu = liveOnly ? null : followUps.items(ctx.allProjects().filter((p) => p.group === group).map((p) => ctx.eventsFile(p)));
    const list = files.map((s) => {
      const v = sprintView(s.name, s.sprint, rows, saved[s.name], now, marks[s.name]);
      const merging = isMerging(s);
      const report = s.sprint.status === 'ended' && !merging ? sprintReport(v, rows, { usage: planUsage, minutes: runMinutes, times: times.get(s.name) }) : null;
      const overlaps = new Map(sprintOverlaps(s.name, s.sprint.tickets, live).map((o) => [o.ref, o.sprints]));
      return {
        ...v, name: s.name, path: s.path, status: merging ? MERGING : s.sprint.status, mtime: s.stamp ? s.stamp.mtimeMs : 0,
        engines: s.sprint.engines || {}, engineChoices: choices,
        tickets: v.tickets.map((t) => ({ ...t, alsoIn: overlaps.get(t.ref) || [], note: (notes[s.name] || {})[sprintRefKey(t.ref)] || null })),
        others: s.sprint.status === 'active' || s.sprint.status === 'paused' ? [] : othersOf(s.name),
        // End changes only the Status line, so the file time of an ended sprint is the time it ended (or was last edited)
        endedAt: s.sprint.status === 'ended' ? (report && report.endedAt) || (s.stamp ? new Date(s.stamp.mtimeMs).toISOString() : null) : null,
        ...(report ? { report } : {}),
        ...(merging ? { mergeBack: { repos: (backs[s.name] || {}).repos || [] } } : {}),
        issue: issues.issueOf(group, s.name, s.sprint.status, recs),
        label: labels.labelOf(group, s.name, lrecs),
        reviews: reviews.reviewsOf(group, s.name, rv),
        autoMerge: autoMerge.viewOf(group, s),
        // a live long sprint: how far each repo's sprint branch is behind its base, and the running or last merge
        ...(s.sprint.kind === 'long' && (s.sprint.status === 'active' || s.sprint.status === 'paused') ? { sync: merge.syncOf(group, s.name) } : {}),
        ...(s.sprint.kind !== 'long' && (s.sprint.status === 'active' || s.sprint.status === 'paused') ? { bases: merge.basesOf(group) } : {}),
        ...(fu ? { followUps: sprintFollowUps(s.name, s.sprint, fu, rows) } : {}),
      };
    });
    const have = new Set(files.map((s) => s.name));
    if (!liveOnly) for (const name of new Set(rows.filter((r) => r.sprint && open(r) && !have.has(r.sprint)).map((r) => r.sprint)))
      list.push({ name, path: null, status: 'missing', priority: null, deadline: null, deadlineText: null, everythingElse: null,
        goal: '', tickets: [], checkpoints: [], holds: [], cut: '', errors: [], done: false, mtime: 0, endedAt: null, others: othersOf(name), issue: null, reviews: [], autoMerge: null, followUps: [] });
    const RANK = { active: 0, paused: 1, [MERGING]: 1.5, proposed: 2, ended: 4 };
    const rank = (s) => RANK[s.status] ?? 3;
    const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 4 ? b.mtime - a.mtime : 0)
      || (rank(a) <= 1 ? (a.priority ?? 100) - (b.priority ?? 100) : 0) || byName(a, b));
    const ended = list.filter((s) => s.status === 'ended');
    const cut = all ? list : [...list.filter((s) => s.status !== 'ended'), ...ended.slice(0, ENDED_SHOWN)];
    return cut.map(({ mtime, ...s }) => s);
  };

  /**
   * Proposes the sprint of the body `b` of POST /api/sprint (D5, D6): builds the file with sprintText(), checks it with
   * parseSprint(), and writes it as a new file, or over a file whose status is `proposed` (writeIfUnchanged()). A replace
   * with no `priority` or no `engines` keeps the value of the old proposal; `kind` short or base is refused (sprintText()). An active or ended sprint is never changed. Returns `{ code, body }`; a good answer is `{ ok, path, priority, replaced, overlaps }`.
   */
  const sprintPropose = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const now = Date.now();
    const dl = typeof b.deadline === 'string' ? parseTime(b.deadline) : null;
    if (dl == null || dl <= now) return no(400, 'bad deadline');
    if (Array.isArray(b.checkpoints)) for (const c of b.checkpoints) {
      const m = typeof c === 'string' && c.trim().match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\b/);
      if (m && !(parseTime(m[1]) > now)) return no(400, 'bad checkpoints');
    }
    const f = sprintFile(group, name);
    mkdirSync(path.dirname(f), { recursive: true });
    noteRecover(ctx.ledgerNow().CONDUCTOR_IO, f);
    const others = loadSprints(group).filter((s) => s.name !== name);
    const stamp = ctx.ledgerNow().CONDUCTOR_IO.stat(f);
    let old = null;
    if (stamp) {
      old = parseSprint(ctx.ledgerNow().CONDUCTOR_IO.read(f));
      if (!old.status) return no(409, 'sprint ' + name + ' has no good Status line: the owner edits it with ✎ Edit');
      if (old.status !== 'proposed') return no(409, 'sprint ' + name + ' is ' + old.status + ': the owner edits it with ✎ Edit');
    }
    let priority = b.priority;
    if (priority == null) {
      if (old && old.priority) priority = old.priority;
      else {
        const ps = others.filter((s) => LIVE_STATUSES.includes(s.sprint.status)).map((s) => s.sprint.priority || 0);
        priority = ps.length ? Math.min(99, Math.max(...ps) + 1) : 1;
      }
    }
    const engines = b.engines == null && old ? old.engines : b.engines;
    // every sprint runs on its branch: sprintText() writes the Kind branch line and refuses short and base
    const text = sprintText({ ...b, name, priority, engines });
    if (typeof text !== 'string') return no(400, text.error);
    const parsed = parseSprint(text);
    // an @<project> of no project of the group is an error of the file too (loadSprints()): such a sprint cannot be confirmed
    parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(ctx.allProjects().filter((p) => p.group === group).map((p) => p.name))));
    if (parsed.errors.length) return no(400, parsed.errors[0]);
    // a new sprint never gets the merge setting of an old sprint with the same name
    try { autoMerge.drop(group, name); }
    catch (e) { console.log('auto merge setting ' + group + '/' + name + ': ' + redact(String((e && e.message) || e))); return no(500, SAVE_FAILED); }
    if (stamp) {
      if (!writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, f, stamp, text)) return no(409, 'sprint changed, try again');
    } else {
      try { writeFileSync(f, text, { flag: 'wx' }); }
      catch (e) { if (e && e.code === 'EEXIST') return no(409, 'sprint changed, try again'); throw e; }
    }
    const live = others.filter((s) => LIVE_STATUSES.includes(s.sprint.status))
      .map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
    return { code: 200, body: { ok: true, path: ctx.tilde(f), priority, replaced: !!stamp, overlaps: sprintOverlaps(name, parsed.tickets, live) } };
  };

  /** The async handler of POST /api/sprint/status: Confirm (with the branches), Pause, Resume and End (./sprint-status.mjs). */
  const sprintStatus = sprintStatusRoute(ctx, { load: loadSprints, writeIfUnchanged });

  /**
   * Moves the deadline of a proposed or active sprint (POST /api/sprint/deadline, dash sprint-deadline): the body is
   * `{ group, name, deadline }` with a future `YYYY-MM-DD HH:MM`. Only the Deadline line changes (writeIfUnchanged()); a
   * deadline before a checkpoint time is refused with that error of the file. The new deadline is a new checkpoint, so a
   * missed old deadline no longer counts. The event `sprint-deadline` goes to the group only in the dashboard that holds
   * the watcher lock. Returns `{ code, body }`; a good answer is `{ ok, from, to }`.
   * Example: `{ group: 'acme', name: 'demo', deadline: '2026-12-05 20:00' }` gives `{ ok: true, from: '2026-12-05 14:00', to: '2026-12-05 20:00' }`.
   */
  const sprintDeadline = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const to = typeof b.deadline === 'string' ? b.deadline.trim() : '';
    const at = parseTime(to);
    if (at == null) return no(400, 'bad deadline: YYYY-MM-DD HH:MM');
    if (!(at > Date.now())) return no(400, 'bad deadline: the time has passed');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const cur = s.sprint.status;
    if (!LIVE_STATUSES.includes(cur)) return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed, active or paused sprint gets a new deadline');
    const text = setSprintHeader(s.text, 'Deadline', to);
    if (text == null) return no(409, 'the sprint has no Deadline line: the owner edits it with ✎ Edit');
    const parsed = parseSprint(text);
    parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(ctx.allProjects().filter((p) => p.group === group).map((p) => p.name))));
    if (parsed.errors.length) return no(409, 'the sprint has errors: ' + parsed.errors[0]);
    if (!writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    const from = s.sprint.deadlineText;
    if (cur === 'active' && ctx.holdsLock()) {
      try {
        ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-deadline', sprint: name, from, to }]);
        ctx.conductorSoon(group);
      } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
    }
    return { code: 200, body: { ok: true, from, to } };
  };

  /**
   * Sets the engines of pipeline steps for the plans of one proposed, active or paused sprint (POST /api/sprint/engines,
   * dash sprint-engines, the engine row of the sprint card): the body is `{ group, name, engines }`, with `engines` an
   * object of steps (ENGINE_STEPS) with `claude`, `codex` or `global` (`global` removes the step, so it uses the ⚙
   * setting). Only the Engines header line changes (setSprintEngines(), writeIfUnchanged()). A file with two Engines lines
   * is refused (the owner fixes it with ✎ Edit); another error is refused only when the change adds it, so an error that
   * the file already had does not block an engine change. No event: the engines change no work order.
   * Returns `{ code, body }`; a good answer is `{ ok, engines }`.
   * Example: `{ group: 'acme', name: 'lang-demo', engines: { test: 'codex' } }` gives `{ ok: true, engines: { test: 'codex' } }`.
   */
  const sprintEngines = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const e = b.engines;
    if (!e || typeof e !== 'object' || Array.isArray(e) || !Object.keys(e).length
      || !Object.entries(e).every(([k, v]) => ENGINE_STEPS.includes(k) && (isEngineValue(k, v) || v === ENGINE_GLOBAL))) return no(400, 'bad engines');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const cur = s.sprint.status;
    if (!LIVE_STATUSES.includes(cur)) return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed, active or paused sprint gets new engines');
    if (s.sprint.errors.includes(ENGINES_TWICE)) return no(409, 'the sprint has errors: ' + ENGINES_TWICE);
    const next = { ...s.sprint.engines };
    for (const [k, v] of Object.entries(e)) { if (v === ENGINE_GLOBAL) delete next[k]; else next[k] = v; }
    const text = setSprintEngines(s.text, next);
    if (text == null) return no(409, 'the sprint has no Status line: the owner edits it with ✎ Edit');
    const parsed = parseSprint(text);
    parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(ctx.allProjects().filter((p) => p.group === group).map((p) => p.name))));
    const added = parsed.errors.find((x) => !s.sprint.errors.includes(x));
    if (added) return no(409, 'the sprint has errors: ' + added);
    if (!writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    return { code: 200, body: { ok: true, engines: parsed.engines } };
  };

  /**
   * Gives the engines of the sprint that the plan `planText` names (its `- **Sprint**:` line): `{ name, engines }` when
   * that sprint of `group` is proposed, active or paused and its Engines line names at least one step; else null (a bad
   * group, no Sprint line, no such sprint, an ended sprint, no or a bad Engines line). A throw of the sprint read gives
   * one log line and null, so a launch or a resume never fails on it and uses the global engines.
   * Example: a plan with `- **Sprint**: lang-demo` of an active sprint with `- **Engines**: test codex` gives
   * `{ name: 'lang-demo', engines: { test: 'codex' } }`.
   */
  const enginesFor = (group, planText) => {
    try {
      if (!group || !safeGroup(group)) return null;
      const name = parseSprintLine(planText);
      if (!name) return null;
      const s = loadSprints(group).find((x) => x.name === name);
      if (!s || !LIVE_STATUSES.includes(s.sprint.status)) return null;
      const engines = s.sprint.engines || {};
      return Object.keys(engines).length ? { name, engines: { ...engines } } : null;
    } catch (e) {
      console.log('sprint engines: ' + redact(String((e && e.message) || e)));
      return null;
    }
  };

  /**
   * Adds one ticket to a proposed or active sprint (POST /api/sprint/ticket, dash sprint-add): the body is
   * `{ group, name, ticket, after }`, with `ticket` as a ticket line (`#73 label @project`) and `after` an optional ref
   * of the sprint. Only the Tickets section changes (addSprintTicket(), writeIfUnchanged()). The owner keeps removing
   * and reordering tickets with ✎ Edit. The event `sprint-ticket` goes to the group only in the dashboard that holds the
   * watcher lock, for an active sprint. Returns `{ code, body }`; a good answer is `{ ok, ref, position }`.
   * Example: `{ group: 'acme', name: 'demo', ticket: '#73 Slots @acme-web', after: '#58' }` gives `{ ok: true, ref: '#73', position: 3 }`.
   */
  const sprintAddTicket = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    if (typeof b.ticket !== 'string') return no(400, 'bad ticket');
    if (b.after != null && typeof b.after !== 'string') return no(400, 'bad after');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const cur = s.sprint.status;
    if (!LIVE_STATUSES.includes(cur)) return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed, active or paused sprint gets a new ticket');
    const text = addSprintTicket(s.text, b.ticket, b.after || '');
    if (typeof text !== 'string') return no(text.error === 'bad ticket' ? 400 : 409, text.error);
    const parsed = parseSprint(text);
    parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(ctx.allProjects().filter((p) => p.group === group).map((p) => p.name))));
    if (parsed.errors.length) return no(409, 'the sprint has errors: ' + parsed.errors[0]);
    if (!writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    const ref = b.ticket.trim().split(/\s+/)[0];
    const position = parsed.tickets.findIndex((t) => t.ref === ref) + 1;
    if (cur === 'active' && ctx.holdsLock()) {
      try {
        ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-ticket', sprint: name, ref, position }]);
        ctx.conductorSoon(group);
      } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
    }
    return { code: 200, body: { ok: true, ref, position } };
  };

  /**
   * Removes the file of a proposed sprint for the owner's Discard in the checklist (POST /api/sprint/discard), with its
   * "Waits for" notes: the body is `{ group, name }`. An active or ended sprint is never removed (409: end it). A file that
   * changed after the read gives 409. The event `sprint-discarded` goes to the group only in the dashboard that holds the
   * watcher lock. Returns `{ code, body }`.
   */
  const sprintDiscard = (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    if (s.sprint.status !== 'proposed') return no(409, 'sprint ' + name + ' is ' + (s.sprint.status || 'without a good Status line') + ': only a proposed sprint can be discarded');
    const now = ctx.ledgerNow().CONDUCTOR_IO.stat(s.file);
    if (!now || !s.stamp || now.size !== s.stamp.size || now.mtimeMs !== s.stamp.mtimeMs) return no(409, 'sprint changed, try again');
    try { unlinkSync(s.file); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    const all = loadSprintNotes(group);
    if (all[name]) {
      const { [name]: _gone, ...next } = all;
      const f = sprintNotesFile(group), tmp = f + '.tmp.' + process.pid;
      writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
      renameSync(tmp, f);
    }
    const marks = loadSprintDone(group);
    if (marks[name]) {
      const { [name]: _gone, ...next } = marks;
      saveSprintDone(group, next);
    }
    if (ctx.holdsLock()) {
      try {
        ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-discarded', sprint: name }]);
        ctx.conductorSoon(group);
      } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
    }
    return { code: 200, body: { ok: true } };
  };

  /**
   * The checkpoint part of the watcher's sprint step for `group` (D9): drops the saved state of sprints whose file is
   * gone or ended (also with no active sprint; an ended sprint keeps it while its issue still needs the close,
   * issues.keepState()), then, when `st` (the parsed /api/state body) is set, gives each checkpoint of each active sprint
   * its first `sprint-checkpoint` (reached) and `sprint-checkpoint-missed` (time passed, not reached) event. The state is
   * saved first, then the events go to the group, then one notification per event (the step 7 rule). `cache` is the
   * tick's Map, so the sprint files are read once per tick.
   */
  const checkpointStep = async (group, st, cache) => {
    const saved = loadSprintState(group);
    const list = sprintsOnce(group, cache);
    const byName = new Map(list.map((s) => [s.name, s]));
    const next = { ...saved };
    let changed = false;
    for (const k of Object.keys(next)) {
      const s = byName.get(k);
      // a file that is only out of sight for a moment (a stat error, or a write of another dashboard between its
      // rename and its link) keeps its state: a drop would give its reached checkpoints a second event
      const gone = !s && safeSprintName(k) && ctx.fileState(sprintFile(group, k)) === 'none' && ctx.fileState(sprintFile(group, k) + '.note-old') === 'none';
      if (gone || !safeSprintName(k) || (s && s.sprint.status === 'ended' && !issues.keepState(group, k))) { delete next[k]; changed = true; }
    }
    const events = [];
    const act = list.filter((s) => s.sprint.status === 'active' && !s.sprint.errors.length);
    if (st && act.length) {
      const now = Date.now();
      const rows = planRows(ctx.groupProjects(group, st), now, ctx.STALE_RUN_MS), marks = loadSprintDone(group);
      for (const s of act) {
        const r = checkpointChanges(sprintView(s.name, s.sprint, rows, next[s.name], now, marks[s.name]), next[s.name] || { reached: {}, missed: {} }, now);
        if (r.events.length) { next[s.name] = r.state; events.push(...r.events); }
      }
    }
    if (!changed && !events.length) return;
    ctx.fence();
    const f = sprintStateFile(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    renameSync(tmp, f);
    if (!events.length) return;
    ctx.addEvents(ctx.groupChatProj(group), events);
    // the notification rings for the group while one of its projects is not muted (a group's 🔔 mutes all of them),
    // as the triage notification does; the event log and the conductor get the events either way
    const voice = ctx.canNotify() ? ctx.allProjects().find((p) => p.group === group && !ctx.mutedNow(p.name)) : null;
    for (const e of events)
      ctx.notifyMac(voice, { title: group + ' · sprint ' + e.sprint, subtitle: e.checkpoint,
        message: e.type === 'sprint-checkpoint' ? 'Checkpoint reached.' : 'Checkpoint missed: the conductor applies the cut rule.' },
      '?checklist=' + encodeURIComponent(group) + '&sprint=' + encodeURIComponent(e.sprint) + '&cp=' + encodeURIComponent(e.id));
  };
  /** The last logged sync error line of each group, so a lasting error does not write the same server.log line each tick. */
  const syncErrors = new Map();
  /** The last logged PO review step error line of each group, for the same reason. */
  const reviewErrors = new Map();
  /**
   * The watcher's sprint step for `group`: first the daily merge of the base branch into the sprint branches (it starts
   * in the background, only with the watcher lock); when `st` is set, the PO review step (reviews.step()) and then the
   * sprint issue sync (issues.sync()) and the sprint label sync (labels.sync()); a failure of any of them other than a lost watcher lock gives one log line, again only
   * when its text changes or after a run with no failure; then the merge step (autoMerge.tick()) and checkpointStep(). The PO review step runs before the sync,
   * so the issue body of this tick shows its new requests. The sync runs before checkpointStep(), so a closed issue of
   * this tick lets checkpointStep() drop the ended sprint's state in the same tick.
   */
  const sprintTick = async (group, st, cache) => {
    // the daily merge of the base branch into the sprint branches (it starts in the background)
    if (ctx.holdsLock()) { await session.tick(group); merge.mergeTick(group, cache); backState.tick(group, sprintsOnce(group, cache)); }
    if (st) {
      try {
        await reviews.step(group, st, sprintsOnce(group, cache));
        reviewErrors.delete(group);
      } catch (e) {
        if (e === ctx.LOST_LOCK) throw e;
        const line = 'po review ' + group + ': ' + redact(String((e && e.message) || e));
        if (reviewErrors.get(group) !== line) { reviewErrors.set(group, line); console.log(line); }
      }
      try {
        await issues.sync(group, st, sprintsOnce(group, cache));
        syncErrors.delete(group);
      } catch (e) {
        if (e === ctx.LOST_LOCK) throw e;
        const line = 'sprint issue ' + group + ': ' + redact(String((e && e.message) || e));
        if (syncErrors.get(group) !== line) { syncErrors.set(group, line); console.log(line); }
      }
      try { await labels.sync(group, sprintsOnce(group, cache)); syncErrors.delete('label:' + group); } catch (e) {
        if (e === ctx.LOST_LOCK) throw e;
        const line = 'sprint label ' + group + ': ' + redact(String((e && e.message) || e));
        if (syncErrors.get('label:' + group) !== line) { syncErrors.set('label:' + group, line); console.log(line); }
      }
    }
    // also with no state: a sprint that is over loses its merge setting
    await autoMerge.tick(group, st, sprintsOnce(group, cache));
    await checkpointStep(group, st, cache);
  };
  /** Tells if the watcher must build the plan state for `group`: an active or paused sprint with no errors, or an issue to close. */
  const needsState = (group, cache) => {
    const list = sprintsOnce(group, cache);
    return list.some((s) => (s.sprint.status === 'active' || s.sprint.status === 'paused') && !s.sprint.errors.length) || issues.anyOpen(group, list);
  };

  /** Gives the handler of a POST row: it runs `fn` on the request body and sends its `{ code, body }`. */
  const post = (fn) => async ({ res, b }) => {
    const r = await fn(b);
    return ctx.json(res, r.code, r.body);
  };
  /** The handler of POST /api/sprint/branch: the git work of the branches of a long sprint (./sprint-branch.mjs). */
  const branch = sprintBranch(ctx, { load: loadSprints });
  /** The handler of POST /api/sprint/text: the save of the ✎ Edit dialog (./sprint-edit.mjs). */
  const sprintSave = sprintEdit(ctx, { load: loadSprints, projectErrors: (g, t) => sprintProjectErrors(t, new Set(ctx.allProjects().filter((p) => p.group === g).map((p) => p.name))), write: writeIfUnchanged });
  /**
   * Checks the body `{ group, name }` of a merge of the base branch: an active or paused sprint with a branch, no errors,
   * a pipeline repo, and the watcher lock. Gives `{ group, name }`, or `{ no: { code, body } }`.
   */
  const mergeTarget = (b) => {
    const no = (code, error) => ({ no: { code, body: { error } } });
    const group = String((b && b.group) || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const s = loadSprints(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const st = s.sprint.status;
    if (st !== 'active' && st !== 'paused') return no(409, 'sprint ' + name + ' is ' + (st || 'without a good Status line') + ': only an active or paused sprint gets its merges');
    // the errors first: a bad Kind line reads as short, and its error names the real cause
    if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
    if (s.sprint.kind !== 'long') return no(409, 'sprint ' + name + ' runs on the base branch: only a sprint with a branch has one to merge');
    if (!ctx.allProjects().some((p) => p.group === group && p.hasPipeline)) return no(409, 'the group has no pipeline repo');
    if (!ctx.holdsLock()) return { no: { code: 200, body: { ok: false, output: 'this dashboard does not run the watcher' } } };
    return { group, name };
  };
  /**
   * Starts the merge of origin/<base> into sprint/<name> in every pipeline repo of the long sprint of the body
   * `{ group, name }` (POST /api/sprint/merge, dash sprint-merge). It answers at once (D10) with
   * `{ ok: true, sprint, started, running, last }`; `last` is the saved result of each repo. Only the dashboard that
   * holds the watcher lock merges. Returns `{ code, body }`.
   */
  const sprintMergeNow = (b) => {
    const { no, group, name } = mergeTarget(b);
    if (no) return no;
    const { started, running, sessions } = merge.mergeSprint(group, name, 'command');
    const last = {};
    for (const [project, e] of Object.entries(merge.lastOf(group, name))) {
      if (!e || typeof e !== 'object' || !e.result) continue;
      last[project] = { result: e.result, at: e.at, ...(e.files ? { files: e.files } : {}), ...(e.reason ? { reason: e.reason } : {}) };
    }
    return { code: 200, body: { ok: true, sprint: name, started, running, last, ...(sessions.length ? { sessions } : {}) } };
  };
  /**
   * Starts the Claude session that solves the merge conflict of one repo: the body is `{ group, name, project }` (POST
   * /api/sprint/merge-session, dash sprint-merge-session). It has the refusals of sprintMergeNow(). Gives a promise of `{ code, body }`.
   */
  const sprintMergeSession = async (b) => {
    const { no, group, name } = mergeTarget(b);
    if (no) return no;
    const proj = ctx.allProjects().find((p) => p.name === b.project && p.group === group && p.hasPipeline);
    return proj ? session.start(group, name, proj) : { code: 400, body: { error: 'bad project' } };
  };
  const routes = [
    // one sprint with its text and its view (dash sprint)
    { method: 'GET', path: '/api/sprint', handler: async ({ res, url }) => {
      const group = (url.searchParams.get('group') || '').toLowerCase(), name = url.searchParams.get('name') || '';
      if (!ctx.groupChatProj(group)) return ctx.json(res, 400, { error: 'bad group' });
      if (!safeSprintName(name)) return ctx.json(res, 400, { error: 'bad name' });
      let st;
      try { st = await ctx.groupState(group); } catch { return ctx.json(res, 500, { error: 'Cannot build the state. See server.log.' }); }
      const s = sprintsState(group, st, { all: true }).find((x) => x.name === name && x.status !== 'missing');
      if (!s) return ctx.json(res, 404, { error: 'sprint not found' });
      // a file over SPRINT_MAX gives no text, as loadSprints() reads none of it
      const size = ctx.ledgerNow().CONDUCTOR_IO.stat(sprintFile(group, name))?.size ?? 0;
      return ctx.json(res, 200, { name, path: s.path, text: size > SPRINT_MAX ? '' : ctx.ledgerNow().CONDUCTOR_IO.read(sprintFile(group, name)), sprint: s });
    } },
    // the sprints (docs/plans-dashboard.md, "Sprints"): dash propose-sprint, the checklist's Confirm / End and ✎ Edit
    { method: 'POST', path: '/api/sprint', handler: post(sprintPropose) },
    { method: 'POST', path: '/api/sprint/status', handler: post(sprintStatus) },
    { method: 'POST', path: '/api/sprint/deadline', handler: post(sprintDeadline) },
    { method: 'POST', path: '/api/sprint/engines', handler: post(sprintEngines) },
    { method: 'POST', path: '/api/sprint/ticket', handler: post(sprintAddTicket) },
    { method: 'POST', path: '/api/sprint/discard', handler: post(sprintDiscard) },
    { method: 'POST', path: '/api/sprint/note', handler: post(sprintNote) },
    { method: 'POST', path: '/api/sprint/done', handler: post(sprintDone) },
    { method: 'POST', path: '/api/sprint/text', handler: post(sprintSave) },
    // dash sprint-branch: the conductor makes sprint/<name> in every pipeline repo of the group (long sprint plan, D2)
    { method: 'POST', path: '/api/sprint/branch', handler: async ({ res, b }) => { const r = await branch(b); return ctx.json(res, r.code, r.body); } },
    // dash sprint-merge: the merge of the base branch into sprint/<name> in every pipeline repo (sprint merge plan, D10)
    { method: 'POST', path: '/api/sprint/merge', handler: post(sprintMergeNow) },
    // dash sprint-merge-session: a Claude session solves the merge conflict of one repo in the sprint worktree
    { method: 'POST', path: '/api/sprint/merge-session', handler: post(sprintMergeSession) },
    // dash merge-back: the conductor brings an ended long sprint back to the base branches, one PR at a time (3d-4)
    { method: 'POST', path: '/api/sprint/merge-back', handler: async ({ res, b }) => { const r = await back(b); return ctx.json(res, r.code, r.body); } },
    // the owner's merge setting of a sprint; the handler needs the request: it refuses one with no Origin header
    { method: 'POST', path: '/api/sprint/auto-merge', handler: async ({ req, res, b }) => { const r = autoMerge.set(req, b); return ctx.json(res, r.code, r.body); } },
  ];
  return {
    routes, load: loadSprints, active: activeSprints, longSprints, sprintGone, state: sprintsState, tick: sprintTick, needsState, enginesFor,
    propose: sprintPropose, setStatus: sprintStatus, deadline: sprintDeadline, setEngines: sprintEngines, addTicket: sprintAddTicket,
    discard: sprintDiscard, note: sprintNote, done: sprintDone, save: sprintSave, branch,
    mergeSession: sprintMergeSession, sessionArgs: (m) => mergeSessionArgs(m, path.join(ctx.CLAUDE_DIR, 'skills')),
    merge: sprintMergeNow, mergeCheck: merge.fileWait, mergeWait: merge.mergeWait, mergeBack: back,
  };
}
