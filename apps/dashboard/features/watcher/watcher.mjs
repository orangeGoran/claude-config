import { runningCount } from '../../core/watch.mjs';
import { sessionPid } from '../../core/blocked.mjs';
import { limitStopKey, limitResumeDue, limitResumeRecords, resumeHeldNext, pruneHolds } from './limit-resume.mjs';
import { gateText } from '../../core/launch-gate.mjs';
import { startRecord, failedStartRetry, dropFailedLaunch } from '../../core/failed-start.mjs';
import { goAfterCheck, stackPick } from './go-after.mjs';
import { fetchOrigin, pushHold, readOriginPlan } from '../../core/origin-plan.mjs';
import { restartWaits } from '../../core/resume-blocked.mjs';
import { startReadyReader } from './start-ready.mjs';

export const WATCHER_NEEDS = ['WATCH_MS', 'TEST_TICK', 'QUEUE_MS', 'STALE_RUN_MS', 'QUESTION_KEEP_MS', 'QUESTION_TICKETS_MAX', 'WATCH_LOCK', 'PENDING_MS', 'waitStatus', 'launchedNow', 'buttonMerged', 'loadWatch', 'readUpdatedPrs', 'prEvents', 'headMoves', 'prMap', 'saveWatch', 'ownRepo', 'fence', 'redact', 'pullRoot', 'addEvents', 'repoOf', 'triageReader', 'triageLists', 'triageEvents', 'canNotify', 'mutedNow', 'notifyMac', 'listPlans', 'ticketsToRead', 'questionLists', 'pickStale', 'refreshQuestions', 'planQuestions', 'questionsFor', 'answerEvents', 'runTicketEvents', 'outcomeEvents', 'existsSync', 'path', 'readFileSync', 'parseWaitsFor', 'pipelineBase', 'once', 'gitIn', 'GO_CONDITION', 'sameConditions', 'checkCondition', 'checkWatchedSubs', 'checkUpgradeStale', 'prUpdateHeld', 'hasMasterMarker', 'ownerQuestions', 'poQuestions', 'gitRaw', 'planBase', 'loadMeta', 'worktreeOf', 'ticketKey', 'byOrder', 'slotOrder', 'loadOrder', 'canAutoLaunch', 'firstBlocker', 'pipelineLive', 'autoMode', 'notifyParts', 'selQuery', 'updateQueuedPrs', 'followStacks', 'holdsLock', 'lockState', 'takeLock', 'allProjects', 'tickPicks', 'prLists', 'refreshPrList', 'refreshTriage', 'syncLedger', 'LOST_LOCK', 'fullState', 'watchFile', 'loadJson', 'unlinkSync', 'chatNow', 'conductorNow', 'launchNow', 'ledgerNow', 'sprintsNow', 'fleetNow', 'suiteNow', 'startReady', 'afterMergeNow', 'telegramNow', 'handoverNow', 'usageNow', 'gh'];

export function watcherRoutes(ctx) {
const QUESTION_TTL = 5 * ctx.WATCH_MS;                     // a ticket's comments are read again after 5 watcher ticks
const QUESTION_POOL = 5;                               // comment reads at the same time
const QUESTION_TICK_READS = 20;                        // comment reads per watcher tick over all projects
let questionReadsLeft = 0;                             // the reads left in this tick for a project with no list yet; watchTick() sets it
const questionReadsOf = new Map();                     // project name -> its ticket list of the last tick (ticketsToRead)
let questionPicked = new Set();                        // the ticket keys this tick reads: the oldest caches over all projects
const HELD_404_ERROR = 'the sub-issue list gave HTTP 404; the saved answers are kept';
const BUTTON_MARK_MS = 60 * 60 * 1000;
const OWN_REPO_NOTE = "Not pulled: this is the dashboard's own repo. Pull and restart by hand (AGENTS.md).";
const ledgerFailed = new Map();   // "project/slug" -> { src, at, log } of a run the insights ledger could not read
const ledgerLogged = new Set();   // the log paths whose ledger error is logged already
let sessionsLogged = null;   // the session cache warning that is logged already (null after a tick with no warning)
// the start of the launcher line of .claude/scripts/auto-pipeline.sh (and its template copy) for a plan that is not on
// origin/<base>: `SKIP: plan not on $BASE_REF: .plans/$plan_base — push it first`. A push fixes it, so the watcher
// checks the plan again (#313); every other SKIP stays failed
const NOT_ON_ORIGIN_SKIP = 'SKIP: plan not on ';
// "project/slug" -> the launcher skips `SKIP: plan not on …` in a row that the watcher tried again. After
// PUSH_RETRY_MAX of them the start stays failed: a push check that does not agree with the launcher (for example
// another base branch) must not start the launcher at each tick
const pushRetries = new Map();
const PUSH_RETRY_MAX = 3;
const { refreshOrder, goUnfetched } = startReadyReader(ctx);

/** One watcher tick for one project: PR events, run outcomes, waits and auto-starts. */
const watchProject = async (proj, projects, cache) => {
  const { QUESTION_KEEP_MS, QUESTION_TICKETS_MAX, PENDING_MS, STALE_RUN_MS, LOST_LOCK, usageNow, waitStatus, launchedNow, buttonMerged, loadWatch, readUpdatedPrs, prEvents, headMoves, prMap, saveWatch, ownRepo, fence, redact, pullRoot, addEvents, repoOf, triageReader, triageLists, triageEvents, canNotify, mutedNow, notifyMac, listPlans, ticketsToRead, questionLists, pickStale, refreshQuestions, planQuestions, questionsFor, answerEvents, runTicketEvents, outcomeEvents, existsSync, path, readFileSync, parseWaitsFor, pipelineBase, once, gitIn, GO_CONDITION, sameConditions, checkCondition, checkWatchedSubs, checkUpgradeStale, prUpdateHeld, hasMasterMarker, ownerQuestions, poQuestions, gitRaw, planBase, loadMeta, worktreeOf, ticketKey, byOrder, slotOrder, loadOrder, canAutoLaunch, firstBlocker, pipelineLive, autoMode, notifyParts, selQuery, updateQueuedPrs, followStacks, chatNow, conductorNow, launchNow, ledgerNow, sprintsNow } = ctx;
  const [chat, conductor, launch, ledger, sprints] = [chatNow(), conductorNow(), launchNow(), ledgerNow(), sprintsNow()];
  const tickAt = new Date().toISOString();
  const saved = loadWatch(proj);
  const next = { ...saved, launched: { ...saved.launched }, met: { ...saved.met }, waits: { ...saved.waits }, errors: { ...saved.errors },
    prBases: { ...saved.prBases }, prUpdates: { ...saved.prUpdates }, prStops: { ...saved.prStops }, pushWaits: { ...saved.pushWaits }, stacks: { ...saved.stacks },
    lostRung: { ...(saved.lostRung || {}) }, resumeHolds: { ...(saved.resumeHolds && typeof saved.resumeHolds === 'object' ? saved.resumeHolds : {}) } };
  const events = [];
  // 1. PRs: saved before any pull, so a crash never pulls twice
  const rows = await readUpdatedPrs(proj, saved);
  if (rows) {
    const prEv = prEvents(saved.prs, rows, saved.since);
    const moves = headMoves(saved.prs, rows);
    next.prs = prMap(rows, saved.prs);
    next.checkedAt = tickAt;
    // a merge queues its base for the PR update (step 8) in the same save as the PR state: a merge that is saved
    // as seen never loses its queue; a later merge to the same base replaces the record, so `at` is the newest merge.
    // A new head of an open auto/ PR queues its branch as one more base: the PRs stacked on it get the new head.
    if (proj.hasPipeline && proj.autoUpdatePrs) {
      for (const e of prEv) if (e.type === 'pr-merged' && e.base) next.prBases[e.base] = { after: e.number, branch: e.branch, at: tickAt };
      for (const m of moves) next.prBases[m.branch] = { after: m.number, branch: m.branch, at: tickAt };
    }
    // a merged or closed auto/ parent queues the stack step (8a): its stacked PRs move or get a comment. Only a PR of
    // the project repo queues: a fork PR with the same branch name must not replace a pending entry
    const ownRow = (n) => rows.some((r) => r.number === n && r.headRepo && r.baseRepo && String(r.headRepo).toLowerCase() === String(r.baseRepo).toLowerCase());
    if (proj.hasPipeline)
      for (const e of prEv) if ((e.type === 'pr-merged' || e.type === 'pr-closed') && typeof e.branch === 'string' && e.branch.startsWith('auto/') && ownRow(e.number))
        next.stacks[e.branch] = { kind: e.type === 'pr-merged' ? 'merged' : 'closed', number: e.number, base: e.base || null, at: tickAt, done: {} };
    saveWatch(proj, next);
    for (const e of prEv) {
      if (e.type === 'pr-merged') {
        const mark = proj.root + '#' + e.number;
        if (buttonMerged.has(mark)) { buttonMerged.delete(mark); e.pull = 'Pull left to the merge button.'; }
        else if (ownRepo(proj)) e.pull = OWN_REPO_NOTE;
        else { fence(); e.pull = redact(await pullRoot(proj, e.base)); }
        // the after-merge card: the steps of the PR body's After merge box; an error never stops the tick
        try { await ctx.afterMergeNow().onMerged(proj, e); } catch (err) { console.log('after-merge ' + proj.name + ' #' + e.number + ': ' + redact(String(err.message || err))); }
      }
      events.push(e);
    }
    // written now: the PR state is saved already, so an error in a later step must not lose them
    addEvents(proj, events.splice(0));
  }
  // 1b. needs-triage issues: one reader per repo; the first good read is a baseline with no event
  const triRepo = repoOf(proj.issuesUrl);
  // no group, no repo, or another entry reads the repo: a later turn as reader starts with a new baseline,
  // so the issues that the other reader notified do not notify again
  if (!proj.group || !triRepo || !triageReader(proj, projects)) next.triage = null;
  else {
    const tc = triageLists[triRepo.toLowerCase()];
    if (tc && !tc.loading && !tc.error) {
      const tEv = triageEvents(saved.triage, tc.items);
      const nums = tc.items.map((i) => i.number);
      // a full page can drop an issue that comes back later: keep the old numbers too, so it does not notify again
      next.triage = tc.full && Array.isArray(saved.triage)
        ? [...new Set([...nums, ...saved.triage])].sort((a, b) => b - a).slice(0, 1000) : nums;
      // state, then events, then notifications (the step 7 rule): a crash can lose an event, never repeat one
      saveWatch(proj, next);
      addEvents(proj, tEv);
      // the repo belongs to every grouped entry on it: the notification goes out (through the first unmuted one, with
      // its label) unless every one of them is muted; then `proj`, which is muted, sends nothing. Only a tick with
      // new issues looks for it, so a quiet tick reads no registry file
      const voice = tEv.length && canNotify() && projects.find((p) => p.group
        && (repoOf(p.issuesUrl) || '').toLowerCase() === triRepo.toLowerCase() && !mutedNow(p.name)) || proj;
      for (const e of tEv)
        notifyMac(voice, { title: [voice.short || voice.name, 'needs triage', '#' + e.number].join(' · '),
          subtitle: redact(String(e.title).replace(/\s*https?:\/\/\S+/g, '').trim()),
          message: 'A run could not tell which repo has the defect.' },
        '?checklist=' + encodeURIComponent(proj.group) + '&issue=' + e.number);
    }
  }
  // 2. plans, 3. run outcomes
  const allPlans = await listPlans(proj);
  const plans = allPlans.filter((p) => !p.archived);
  const bySlug = new Map(plans.map((p) => [p.slug, p]));
  // 2b. PO questions on the tickets of the plans (only with a group): the ticket comments and the sub-issues of each
  // ticket; the first good read of a ticket is a baseline; `questions.subIds` keeps the ids that came from a sub-issue
  if (!proj.group) { next.questions = null; questionReadsOf.delete(proj.name); }
  else {
    const reads = ticketsToRead(proj.name, proj.issuesUrl, allPlans, Date.now(), QUESTION_KEEP_MS).slice(0, QUESTION_TICKETS_MAX);
    const atOf = (k) => questionLists[k]?.at ?? null;
    // a project with a list of the last tick reads only what watchTick() picked over all projects (a ticket that
    // another project of this tick read already is fresh now); a new project gets the reads that are left
    const known = questionReadsOf.has(proj.name);
    const stale = known
      ? pickStale(reads.filter((t) => questionPicked.has(t.key)), atOf, Date.now(), QUESTION_TTL, QUESTION_TICK_READS)
      : pickStale(reads, atOf, Date.now(), QUESTION_TTL, questionReadsLeft);
    if (!known) questionReadsLeft -= stale.length;
    questionReadsOf.set(proj.name, reads);
    for (let i = 0; i < stale.length; i += QUESTION_POOL)
      await Promise.all(stale.slice(i, i + QUESTION_POOL).map((t) => {
        const c = questionLists[t.key];
        return c && c.loading ? c.loading : refreshQuestions(proj, t);
      }));
    const trusted = ledger.loadQuestionSettings(proj.group).trustedLogins;
    // the rows of a failed read are the last good ones: only a changed trusted list can change their states (D10, D19, D24)
    const savedSubIds = saved.questions?.subIds && typeof saved.questions.subIds === 'object' ? saved.questions.subIds : {};
    const itemsOf = new Map();
    const okReads = reads.filter((t) => {
      const c = questionLists[t.key];
      if (!Array.isArray(c?.rows)) return false;
      const its = planQuestions(questionsFor(t, trusted).items, t, proj.name);
      // a sub-issue list with HTTP 404 after a restart (empty cache): a saved sub-issue id of a plan still on the ticket
      // that this read does not have as a sub-issue item means the 404 is not "no sub-issues here"; keep the saved
      // states (4b D9). A comment question with the same id does not count: it would replace the sub-issue answer.
      // `c.held` (per project: [{ id, state }], the saved state of each held id) gives the ledger the held questions,
      // so it shows them with their saved states and does not show such a comment item in their place
      if (c.noSubs) {
        const have = new Set(its.filter((q) => q.via === 'sub-issue').map((q) => q.id));
        const slugs = new Set(t.slugs || []);
        const lost = (Array.isArray(savedSubIds[t.key]) ? savedSubIds[t.key] : [])
          .filter((id) => typeof id === 'string' && (slugs.has(id.replace(/-q\d{1,3}$/, '')) || slugs.has(id.replace(/-(?:blocking|run)-q\d{1,3}$/, ''))) && !have.has(id));
        const savedStates = saved.questions?.states?.[t.key] || {};
        const held = { ...(c.held || {}) };
        if (lost.length) held[proj.name] = lost.map((id) => ({ id, state: typeof savedStates[id] === 'string' ? savedStates[id] : 'open' }));
        else delete held[proj.name];
        c.held = Object.keys(held).length ? held : null;
        if (c.held) c.error = HELD_404_ERROR;
        else if (c.error === HELD_404_ERROR) c.error = '';
        if (lost.length) return false;
      }
      itemsOf.set(t.key, its);
      return true;
    });
    const items = okReads.flatMap((t) => itemsOf.get(t.key));
    const { next: nq, events: qEv } = answerEvents(saved.questions ?? null, okReads.map((t) => t.key), items);
    // subIds: the ids that came from a sub-issue, per ticket; a ticket with no good read keeps its saved entry
    const okKeys = new Set(okReads.map((t) => t.key));
    const subIds = {};
    for (const k of nq.tickets) {
      if (okKeys.has(k)) {
        const ids = itemsOf.get(k).filter((q) => q.via === 'sub-issue').map((q) => q.id);
        if (ids.length) subIds[k] = ids;
      } else if (Array.isArray(savedSubIds[k])) subIds[k] = savedSubIds[k];
    }
    next.questions = { ...nq, subIds };
    // state, then events, then notifications: a crash can lose an event, never repeat one
    saveWatch(proj, next);
    // the event log and the notification hold the same cleaned question text (no links, redacted)
    for (const e of qEv) e.text = redact(String(e.text || '').replace(/\s*https?:\/\/\S+/g, '').trim());
    addEvents(proj, qEv);
    for (const e of qEv)
      notifyMac(proj, { title: [proj.short || proj.name, 'PO answered', '#' + e.ticket.slice(e.ticket.lastIndexOf('#') + 1)].join(' · '),
        subtitle: e.text,
        message: 'q' + e.n + ': ' + e.choice + (e.shipped && e.shipped !== e.choice ? ' (not the shipped ' + e.shipped + ')' : '') + ' by ' + e.by },
      // the click opens the PO's answer on GitHub; with no answer link, the group's checklist
      (items.find((q) => q.id === e.id) || {}).answer?.url || '?checklist=' + encodeURIComponent(proj.group));
  }
  if (proj.hasPipeline) {
    next.outcomes = Object.fromEntries(plans.filter((p) => p.run).map((p) => [p.slug, { outcome: p.run.outcome, status: p.run.status, limit: p.run.limit || null,
      ...(p.run.blocked ? { blocked: p.run.blocked } : {}) }]));
    // a run that opened issues names them in its next event that leaves running, once each
    const opened = Object.fromEntries(plans.filter((p) => p.run).map((p) => [p.slug, p.run.opened || []]));
    const ot = runTicketEvents(outcomeEvents(saved.outcomes ?? null, next.outcomes), opened, saved.runTickets ?? null);
    next.runTickets = ot.seen;
    // the opened issues are follow-ups: their origin is the Tickets and Sprint lines of the run's plan (#242 D6)
    events.push(...ot.events.map((e) => {
      if (!e.tickets) return e;
      const plan = bySlug.get(e.slug);
      return { ...e, ...conductor.groupTickets(proj.group, e.tickets, plan && plan.tickets, plan && plan.sprint, proj.name) };
    }));
    // a lost session rings once per session PID, also after a flip back to running and after a restart: the mark goes
    // into watch.json with the next state save, before the events and the notifications of step 7
    for (const e of events) {
      // a busy chat in the worktree of a lost run makes it `running` again (markBlocked() of routes/project-runs.mjs):
      // no resume, so the event gets `lostChat` and the conductor skips it
      if (e.type === 'run-outcome' && e.outcome === 'running' && bySlug.get(e.slug)?.run?.lostChat) e.lostChat = true;
      if (e.type !== 'run-outcome' || e.blocked?.kind !== 'lost') continue;
      if ((saved.lostRung || {})[e.slug] === e.blocked.pid) e.blocked = { ...e.blocked, repeat: true };
      next.lostRung[e.slug] = e.blocked.pid;
    }
    // a mark goes when the plan has no run, or when a new session (another PID) started: a later lost session that
    // gets the old PID again (PID reuse) is then a new one
    for (const slug of Object.keys(next.lostRung)) {
      const r = bySlug.get(slug)?.run;
      if (!r || sessionPid(r.content) !== next.lostRung[slug]) delete next.lostRung[slug];
    }
    // 3b. what became of the auto-resumes after a usage limit (step 6a): a record stays while the plan has a run report
    const lr = limitResumeRecords({ saved: saved.limitResumes, bySlug, launches: launch.launches, projName: proj.name, now: Date.now(), pendingMs: PENDING_MS, redact });
    next.limitResumes = lr.records;
    events.push(...lr.events);
    for (const k of lr.drop) launch.launches.delete(k);
  }
  // 4. what became of the plans the watcher started. A failed start stays failed (the watcher starts a plan only
  // once), except a launcher skip because the plan is not on origin/<base>: the record goes, so the next tick checks
  // the plan again and starts it after the push (#313). A dash launch of the changed plan (a go record with `retry`, the
  // `at` of the failed start) drops the failed record too: the go plan starts with its own guards (#395 D2)
  const go = proj.group ? conductor.loadGo(proj) : {};
  for (const [slug, rec] of Object.entries(next.launched)) {
    const inPlans = existsSync(path.join(proj.plansDir, slug + '.md')), inDone = existsSync(path.join(proj.doneDir, slug + '.md'));
    const rk = proj.name + '/' + slug;
    if (!inPlans && !inDone) { delete next.launched[slug]; pushRetries.delete(rk); continue; }
    if (rec.state === 'failed' && go[slug] && go[slug].retry === rec.at) {
      delete next.launched[slug];
      dropFailedLaunch(launch.launches, rk);
      events.push({ type: 'auto-launch-reset', slug, by: 'conductor' });
      continue;
    }
    if (rec.state !== 'pending') { pushRetries.delete(rk); continue; }
    const p = bySlug.get(slug);
    if (!p) { if (inDone) next.launched[slug] = { ...rec, state: 'started' }; continue; }
    if (p.run || p.live) next.launched[slug] = { ...rec, state: 'started' };
    else if (p.launch && p.launch.state === 'failed' && String(p.launch.output || '').startsWith(NOT_ON_ORIGIN_SKIP)
      && (pushRetries.get(rk) || 0) < PUSH_RETRY_MAX) {
      pushRetries.set(rk, (pushRetries.get(rk) || 0) + 1);
      delete next.launched[slug];
      launch.launches.delete(proj.name + '/' + slug);
      events.push({ type: 'auto-launch-failed', slug, output: redact(p.launch.output), retry: true });
    } else if (p.launch && p.launch.state === 'failed') {
      next.launched[slug] = { ...rec, state: 'failed' };
      events.push({ type: 'auto-launch-failed', slug, output: redact(p.launch.output || 'the launcher failed') });
    } else if (!p.launch && Date.now() - Date.parse(rec.at) > PENDING_MS) {
      next.launched[slug] = { ...rec, state: 'failed' };
      events.push({ type: 'auto-launch-failed', slug, output: 'no run started' });
    }
  }
  for (const slug of Object.keys(next.met)) if (!bySlug.has(slug)) delete next.met[slug];
  for (const slug of Object.keys(next.waits)) if (!bySlug.has(slug)) delete next.waits[slug];
  // 5. waits; a plan of a dash launch (a go record, plan 3b D4) has the one met condition GO_CONDITION, in memory only
  const waitsOf = new Map(), errorsNow = new Set(), newErrors = [];
  // a go plan with a parent (dash launch --after): the stacked base of its start, or why it waits (watch.json stackWaits)
  const stackOf = new Map();
  next.stackWaits = {};
  const afterIo = { gh: ctx.gh, gitRaw, once, pipelineLive, rel: (f) => path.relative(proj.root, path.join(proj.plansDir, f)) };
  for (const p of plans) {
    const key = proj.name + '/' + p.slug;
    let text = '';
    try { text = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { continue; }
    const conds = parseWaitsFor(text);
    // no Waits for line any more: the plan waits no more (no event)
    if (!conds) {
      waitStatus.delete(key); delete next.met[p.slug]; delete next.waits[p.slug];
      if (go[p.slug] && !next.launched[p.slug] && !p.run) {
        // a go plan that waits for the owner's push: one fetch of origin/<base> per tick, so a push from any clone counts
        const base = pipelineBase(proj);
        if (go[p.slug].push && (await conductor.goBlob(proj, path.relative(proj.root, path.join(proj.plansDir, p.file)))) !== go[p.slug].blob)
          await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]));
        const after = go[p.slug].after;
        if (typeof after === 'string' && after) {
          const v = await goAfterCheck(afterIo, proj, after, p.file, planBase(text) || pipelineBase(proj), ctx.prLists[proj.root], cache);
          if (v.wait) { next.stackWaits[p.slug] = v.wait; continue; }
          if (v.start === 'stack') stackOf.set(p.slug, { branch: v.branch, number: v.number });
        }
        waitsOf.set(p.slug, [{ text: GO_CONDITION, met: true, error: null }]);
      }
      // a go plan that started (by the watcher or by hand) is done with its go: a later Discard must not start it again
      else if (go[p.slug]) { fence(); conductor.dropGo(proj, p.slug); }
      continue;
    }
    // a failed start whose Waits for lines changed since (no run report, no worktree): the record goes, the new lines
    // are checked now (#395 D1)
    const fr = next.launched[p.slug];
    if (fr?.state === 'failed' && !p.run && !existsSync(worktreeOf(proj, p.slug))
      && failedStartRetry({ rec: fr, text, savedWaits: saved.waits?.[p.slug], conds }).lines) {
      const was = fr.waits === null ? [] : Array.isArray(fr.waits) ? fr.waits : saved.waits[p.slug].map((w) => (w && typeof w === 'object' ? w.text : w));
      delete next.launched[p.slug]; delete next.met[p.slug];
      dropFailedLaunch(launch.launches, key);
      events.push({ type: 'auto-launch-reset', slug: p.slug, was, conditions: conds.map((c) => c.text) });
    }
    // started: not checked again, except a stopped plan that dash launch can start again after a change of its lines
    const again = !!(next.launched[p.slug] || p.run);
    if (again && !restartWaits({ row: p, rec: next.launched[p.slug], conds, saved: saved.waits?.[p.slug] })) continue;
    // the owner changed the lines of a met plan: met goes, and the new lines are checked now
    if (next.met[p.slug] && Array.isArray(saved.waits?.[p.slug]) && !sameConditions(saved.waits[p.slug], conds)) {
      delete next.met[p.slug];
      events.push({ type: 'wait-reset', slug: p.slug, was: saved.waits[p.slug].map((w) => (w && typeof w === 'object' ? w.text : null)), conditions: conds.map((c) => c.text) });
    }
    const waits = [];
    for (const c of conds) {
      const r = proj.hasPipeline ? await checkCondition(proj, text, c, cache, projects)
        : { met: false, error: 'auto-start needs .claude/scripts/auto-pipeline.sh', fix: true };
      waits.push({ text: c.text, met: !r.error && !!r.met, error: r.error || null });
      if (!r.error) continue;
      const ek = p.slug + '\n' + c.text;
      errorsNow.add(ek);
      if (next.errors[ek]) continue;
      next.errors[ek] = { reason: r.error, fix: !!r.fix };
      events.push({ type: 'wait-error', slug: p.slug, text: c.text, reason: r.error });
      if (r.fix) newErrors.push({ slug: p.slug, reason: r.error });
    }
    // the last open line waits for a plan of this repo: its open PR counts, and the plan starts stacked on it (as --after)
    // (a second start is never stacked: it waits for the merge)
    const si = proj.hasPipeline && !again ? stackPick(conds, waits, proj, projects) : -1;
    if (si >= 0) {
      const v = await goAfterCheck(afterIo, proj, conds[si].slug, p.file, planBase(text) || pipelineBase(proj), ctx.prLists[proj.root], cache);
      if (v.start === 'stack') { waits[si] = { ...waits[si], met: true, stackedOn: v.number }; stackOf.set(p.slug, { branch: v.branch, number: v.number }); }
      // the reason it does not start on that PR yet shows on the plan row, for example `run dash merge-parent api <slug>`
      else if (v.wait) waits[si] = { ...waits[si], stack: v.wait };
    }
    waitStatus.set(key, waits);
    next.waits[p.slug] = waits;
    if (!again) waitsOf.set(p.slug, waits);   // the watcher starts a plan only once
    if (waits.every((w) => w.met) && !next.met[p.slug]) {
      next.met[p.slug] = true;
      events.push({ type: 'wait-met', slug: p.slug, conditions: waits.map((w) => w.text), ...(again ? { again: true } : {}) });
    }
  }
  for (const ek of Object.keys(next.errors)) if (!errorsNow.has(ek)) delete next.errors[ek];
  // 5b. watched submodules (registry watchSubmodules): one fetch per path, one event per new upstream tip
  await checkWatchedSubs(proj, saved, next, events, cache, projects, tickAt);
  // 5c. a stale upgrade PR: one event per new PR and templates hash
  checkUpgradeStale(proj, saved, next, events);
  // 6. auto-starts, when the launch gate is open (one per tick)
  if (proj.hasPipeline) {
    const now = Date.now(), startedNow = new Set();
    // a go plan: the blob id that both the local file and origin/<base> still have, checked by goCheck() before notNow()
    const isGo = (slug) => { const w = waitsOf.get(slug); return !!w && w.length === 1 && w[0].text === GO_CONDITION; };
    const goSeen = new Map();
    const goCheck = async (p) => {
      if (!isGo(p.slug)) return;
      const rec = conductor.loadGo(proj)[p.slug];
      goSeen.set(p.slug, rec && (await conductor.goSame(proj, path.join(proj.plansDir, p.file), rec.blob)) ? rec.blob : null);
    };
    // the origin copy of a plan has questions for the PO: a run starts from origin, so it holds too (plan 4c-2 D6a);
    // no origin copy counts as no questions; a copy that git cannot read (a missing ref) is fetched once per tick and
    // read again, and holds the plan for this tick when git still cannot read it
    const poOrigin = new Map();
    const poCheck = async (p) => {
      let text;
      try { text = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { poOrigin.set(p.slug, true); return; }
      const at = { root: proj.root, base: planBase(text) || pipelineBase(proj), rel: path.relative(proj.root, path.join(proj.plansDir, p.file)) };
      let copy = await readOriginPlan({ gitRaw, existsSync }, at);
      if (copy.state === 'unreadable' && await once(cache, 'po-fetch ' + at.root + ' ' + at.base, () => fetchOrigin({ gitRaw, existsSync }, at)) === 'ok') copy = await readOriginPlan({ gitRaw, existsSync }, at);
      poOrigin.set(p.slug, copy.state === 'text' ? poQuestions(copy.text).length > 0 : copy.state === 'unreadable');
    };
    // a plan of a long sprint whose file is not on its sprint branch yet: the merge hold reason, checked before notNow() (3d-3a, D9)
    const mergeSeen = new Map();
    const mergeCheck = async (p) => {
      if (!proj.group) return;
      let text;
      try { text = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { mergeSeen.delete(p.slug); return; }
      mergeSeen.set(p.slug, await sprints.mergeCheck(proj, p.slug, text, cache));
    };
    // a met Waits for plan whose file is not on origin/<base> yet, or differs from the copy there: the push hold reason,
    // checked before notNow() (#313, #315, #426). No origin ref, a go plan or a plans folder that is not <root>/.plans:
    // no hold. One fetch per tick, only while there is a reason, so a push from any clone counts
    const pushSeen = new Map();
    const pushCheck = async (p) => {
      let reason = null;
      if (!isGo(p.slug) && path.resolve(proj.plansDir) === path.resolve(proj.root, '.plans')) {
        const base = pipelineBase(proj);
        const file = path.join(proj.plansDir, p.file), rel = path.relative(proj.root, file);
        const same = async () => { const blob = await conductor.goBlob(proj, rel); return !!blob && conductor.goSame(proj, file, blob); };
        const why = () => pushHold({ gitRaw, same }, { root: proj.root, base, rel });
        if (await why()) {
          await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]));
          reason = await why();
        }
      }
      pushSeen.set(p.slug, reason);
      if (reason) next.pushWaits[p.slug] = reason;
      else delete next.pushWaits[p.slug];
    };
    // a launch record of this server, a chat that works or waits, a parked chat that works, or a PR update holds the plan
    const startBusy = (p) => {
      const key = proj.name + '/' + p.slug, ch = chat.chats.get(key);
      return !!(launch.launches.get(key) || (ch && (ch.busy || ch.waits.size)) || chat.parkedWorking(key) || prUpdateHeld(proj, p.slug));
    };
    // the synchronous checks of a start: true when the plan must not start now
    const notNow = (p) => {
      if (startBusy(p)) return true;
      // the owner may have parked the plan or changed its Waits for lines during the awaits
      let nowText;
      try { nowText = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { return true; }
      // a parent plan never starts by itself: dash push takes it with no validation log (#75)
      if (hasMasterMarker(nowText)) return true;
      // a plan with questions for the PO, in the local file or in the origin copy, waits for the answers (plan 4c-2 D6, D6a)
      if (poQuestions(nowText).length || poOrigin.get(p.slug)) return true;
      const nowConds = parseWaitsFor(nowText), checked = waitsOf.get(p.slug);
      if (isGo(p.slug)) {
        // a go plan still has no Waits for line and no owner question, its go record is there, and its content is the go's (D4)
        const rec = conductor.loadGo(proj)[p.slug];
        if (nowConds || ownerQuestions(nowText).length || !rec || !goSeen.get(p.slug) || goSeen.get(p.slug) !== rec.blob) return true;
        // the sprint rules of dash launch hold the go plan too: a sprint confirmed after the launch counts (D12)
        if (proj.group && conductor.sprintHold(proj.group, nowText, proj.name)) return true;
        // its file is not on origin/sprint/<x> yet: the merge of the base branch comes first (D9)
        if (mergeSeen.get(p.slug)) return true;
      } else if (!nowConds || !sameConditions(nowConds, checked)) return true;
      // a Waits for plan of a paused sprint waits too: the owner paused that work (docs/plans-dashboard.md, "Sprints")
      else if (proj.group && conductor.sprintPaused(proj.group, nowText)) return true;
      // a Waits for plan of a proposed sprint with a branch waits for Confirm: Confirm makes sprint/<name>
      else if (proj.group && conductor.sprintUnconfirmed(proj.group, nowText)) return true;
      // a Waits for plan whose Sprint and Base lines do not agree with a long sprint waits too (long sprint plan, D4)
      else if (proj.group && conductor.sprintBaseHold(proj.group, nowText)) return true;
      // a Waits for plan whose file is not on origin/sprint/<x> yet waits for the merge of the base branch (D9)
      else if (mergeSeen.get(p.slug)) return true;
      // a met plan whose file is not on origin/<base>, or differs there, waits for the push (#313, #315)
      else if (pushSeen.get(p.slug)) return true;
      // the owner may also have held the plan (⏸ Hold) during the awaits
      const m = loadMeta(proj)[p.slug];
      if (['parked', 'proposed'].includes(m?.status) || m?.hold) return true;
      if (!existsSync(path.join(proj.plansDir, p.file))) return true;
      return existsSync(path.join(proj.autoRunsDir, p.slug + '.md')) || existsSync(worktreeOf(proj, p.slug))
        || existsSync(launch.itemFile(proj.name, p.slug));   // in the launch line: the line owns it (D10)
    };
    // the run slots go to the plans of the active sprints of the group first (D11), then to the rest in today's order
    const sprintsNow = proj.group ? sprints.active(proj.group, cache).map((s) => ({ name: s.name, priority: s.sprint.priority, tickets: s.sprint.tickets })) : [];
    const keysOf = (p) => (p.tickets || []).map((t) => ticketKey(t, proj.issuesUrl, proj.name).key);
    // the owner's start order wins over the sprints (docs/plans-dashboard.md, "Start order")
    const order = loadOrder();
    const shareClosed = 'share-closed:' + (proj.group || '');   // the cache key: the share text of this group in this tick
    // the push hold reason is fresh for every met plan, also one behind another plan in the start order or after the
    // loop's break; the reasons of plans that cannot start by their Waits for lines go. A busy chat only delays the
    // start (notNow), so a plan that chats keeps its push reason: the row shows it before "waits for its chat"
    const pushable = (p) => !isGo(p.slug) && canAutoLaunch({ ...p, chatting: false, chatWaits: 0 }, waitsOf.get(p.slug), next.launched, 0, 1);
    for (const slug of Object.keys(next.pushWaits)) {
      const p = bySlug.get(slug);
      if (!p || next.launched[slug] || !pushable(p)) delete next.pushWaits[slug];
    }
    for (const p of plans) if (pushable(p)) await pushCheck(p);
    // a mark of an origin copy that held a plan is checked again also when the loop below does not reach the plan (a closed
    // gate, a waiting group, a start before it): an old mark would keep its group from its turn
    for (const p of plans) {
      const planKey = proj.name + '/' + p.slug;
      if (!launch.isOriginHeld(planKey)) continue;
      await poCheck(p);
      launch.noteOriginHeld(planKey, poOrigin.get(p.slug));
    }
    // 6a. a run that a Claude usage limit stopped resumes by itself when the limit opens (docs/plans-dashboard.md,
    // "Launch queue"): through the gate and the start lock, once per stop, before a new auto-start of the project
    let resumed = null;
    // a due resume that does not start: its record of watch.json resumeHolds, and one event per stop and kind (#394 D4)
    const touched = new Set();
    const held = (p, kind, reason) => {
      const stop = p.run.limitStop;
      const r = resumeHeldNext(next.resumeHolds[p.slug], { key: limitStopKey(stop), kind, reason, now: Date.now() });
      next.resumeHolds[p.slug] = r.rec;
      touched.add(p.slug);
      if (r.event) events.push({ type: 'run-auto-resume-held', slug: p.slug, kind, reason, ...(stop.resetsAt ? { resetsAt: stop.resetsAt } : {}) });
    };
    // the holds of an auto-resume: the reason, or null. Checked before the gate (the gate reads every project, so a
    // held plan must not cost a gate check each tick) and again inside resumeRun()
    const resumeHold = (p) => {
      const pk = proj.name + '/' + p.slug, m = loadMeta(proj)[p.slug];
      if (m?.hold) return 'held by you';
      // the owner parked the plan (or set it back to proposed): no automatic start, as notNow() of the auto-start
      if (['parked', 'proposed'].includes(m?.status)) return 'the plan is ' + m.status;
      const ch = chat.chats.get(pk);
      if ((ch && (ch.busy || ch.waits.size || ch.bg.size)) || chat.parkedWorking(pk)) return 'the plan\'s chat is working';
      let text;
      try { text = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { return 'the plan file is gone'; }
      if (poQuestions(text).length) return 'the plan waits for the PO';
      if (proj.group && (conductor.sprintPaused(proj.group, text) || conductor.sprintBaseHold(proj.group, text)
        || sprints.mergeWait(proj.name, p.slug))) return 'a sprint hold holds the plan';
      return null;
    };
    // the owner's start order first (docs/plans-dashboard.md, "Start order"), then the rest in today's order
    for (const p of byOrder(plans, (x) => proj.name + '/' + x.slug, order)) {
      const planKey = proj.name + '/' + p.slug;
      const stop = p.run?.outcome === 'failed' ? p.run.limitStop : null;
      // the gate counts a due resume with no hold as a ready plan of its group (features/launch/group-share.js)
      if (!stop || p.live) { launch.noteDue(planKey, false); continue; }
      const others = runningCount(plans.filter((x) => x.slug !== p.slug), Date.now(), STALE_RUN_MS);
      if (!limitResumeDue({ stop, saved: next.limitResumes[p.slug], now: Date.now(), windows: usageNow().usageClaude().windows,
        limitPct: launch.loadQuotaPct(), hold: launch.quotaHoldNow(), maxAgeMs: launch.QUOTA_EVENT_AGE_MS, othersRunning: others })) { launch.noteDue(planKey, false); continue; }
      // the owner's own reason first, then the gate; a closed gate holds every later due plan too (D5)
      if (startBusy(p)) { launch.noteDue(planKey, false); held(p, 'busy', 'the plan\'s start or chat works now'); continue; }
      const hw = resumeHold(p);
      if (hw) { launch.noteDue(planKey, false); held(p, 'hold', hw); continue; }
      if (await pipelineLive(proj, p.slug)) { launch.noteDue(planKey, false); held(p, 'live', launch.RESUME_BUSY.live); continue; }
      launch.noteDue(planKey, true);
      if (cache.get('launch-gate-closed')) { held(p, 'gate', gateText(cache.get('launch-gate-closed'))); continue; }
      // the group waits for another group in this tick already: no second gate check, but a plan of the start order asks
      if (!order.includes(planKey) && cache.get(shareClosed)) { held(p, 'gate', cache.get(shareClosed)); continue; }
      const key = limitStopKey(stop);
      let lost = null;
      const r = await launch.withStartLock(async () => {
        const gate = await launch.gateNow(projects);
        if (!gate.open) { cache.set('launch-gate-closed', gate); return { closed: true, gate }; }
        const share = launch.shareWait(gate, proj.group, planKey);
        if (share) return { share };
        await launch.testGateDelay();
        // runs inside resumeRun() after its live check, with no await until the launcher starts
        const before = () => {
          if (launch.loadLast() !== gate.lastStartAt) return 'a start in another server came first';
          const why = resumeHold(p);
          if (why) return why;
          try { fence(); } catch (e) { if (e === LOST_LOCK) { lost = e; return 'the watcher lock is lost'; } throw e; }
          const old = next.limitResumes[p.slug];
          next.limitResumes[p.slug] = { key, tries: old && old.key === key ? old.tries || 0 : 0, state: 'pending', at: Date.now() };
          // saved before the launcher starts: a crash never resumes one stop twice. A failed save starts nothing, so the
          // pending record goes again: the save of step 7 must not count a try for a launcher that never started
          try { saveWatch(proj, next); } catch {
            if (old) next.limitResumes[p.slug] = old; else delete next.limitResumes[p.slug];
            return 'watch.json could not be written';
          }
          return null;
        };
        return launch.resumeRun(proj, p.slug, undefined, before);
      });
      if (lost) throw lost;
      if (r.closed) { held(p, 'gate', gateText(r.gate)); continue; }
      if (r.share) { cache.set(shareClosed, r.share); held(p, 'gate', r.share); continue; }
      if (r.ok) {
        launch.noteDue(planKey, false);
        events.push({ type: 'run-auto-resume', slug: p.slug, limit: p.run.limit || null, ...(stop.resetsAt ? { resetsAt: stop.resetsAt } : {}) });
        resumed = p.slug;
        break;
      }
      const why = r.busy === 'resume' || r.busy === 'live' ? launch.RESUME_BUSY[r.busy]
        : r.busy === 'pr-update' ? 'a PR update holds the plan'
        // resumeRun() gives a throw of before() a worktree text; here it is a hold check that threw
        : r.busy === 'write' ? 'a hold check of the auto-resume failed' : r.output;
      console.log('watcher: ' + proj.name + ' ' + p.slug + ': auto-resume held: ' + why);
      held(p, 'refused', redact(why));
    }
    next.resumeHolds = pruneHolds(next.resumeHolds, { stopKeyOf: (s) => { const x = bySlug.get(s); return x?.run?.outcome === 'failed' ? limitStopKey(x.run.limitStop) : null; },
      live: (s) => !!bySlug.get(s)?.live, touched, resumed });
    // one start per tick: an auto-resume ends the auto-starts of the project too (D5)
    if (!resumed) for (const p of byOrder(slotOrder(plans, sprintsNow, keysOf), (x) => proj.name + '/' + x.slug, order)) {
      const planKey = proj.name + '/' + p.slug;
      // the cap of runs is in the gate now (gateNow), so canAutoLaunch gets no count of its own
      if (!canAutoLaunch(p, waitsOf.get(p.slug), next.launched, 0, 1)) { launch.noteOriginHeld(planKey, false); continue; }
      // a plan before it in the start order can start: that plan goes first
      if (firstBlocker(order, ctx.startReady, proj.name + '/' + p.slug)) continue;
      // the merge hold first: a closed gate must not hide the reason or delay the merge that the plan waits for (D9)
      await mergeCheck(p);
      // the cheap checks first: the gate reads every project, so it runs only for a plan that can start.
      // A gate found closed in this tick stays closed for the rest of the tick (cache is per tick).
      if (cache.get('launch-gate-closed')) continue;
      if (!order.includes(planKey) && cache.get(shareClosed)) continue;   // the same for a group that waits for another group
      await goCheck(p);
      await poCheck(p);
      // the gate must not count this plan as ready: the row does not show a hold of the origin copy
      launch.noteOriginHeld(planKey, poOrigin.get(p.slug));
      if (notNow(p) || await pipelineLive(proj, p.slug)) continue;
      // the gate check and the start run in the start lock that the launch queue uses too (D8);
      // 'skip' goes on with the next plan, 'stop' and 'started' end the auto-starts of this tick
      const r = await launch.withStartLock(async () => {
        const gate = await launch.gateNow(projects);
        if (!gate.open) { cache.set('launch-gate-closed', gate); return 'stop'; }
        const share = launch.shareWait(gate, proj.group, planKey);
        if (share) { cache.set(shareClosed, share); return 'skip'; }
        await launch.testGateDelay();
        if (await pipelineLive(proj, p.slug)) return 'skip';
        // the checks below read the newest origin copy; its own cache key: the fetch of pushCheck() can be older than the
        // wait for the start lock. After a failed fetch the launcher could bring a copy that no check saw
        const base = pipelineBase(proj);
        const got = await once(cache, 'start-fetch ' + proj.root + ' ' + base, () => fetchOrigin({ gitRaw, existsSync }, { root: proj.root, base }));
        if (got === 'failed') {
          if (isGo(p.slug)) { goUnfetched.set(proj.name + '/' + p.slug, Date.now()); ctx.startReady.delete(proj.name + '/' + p.slug); }
          else next.pushWaits[p.slug] = 'cannot fetch origin/' + base + ': tried again at the next check';
          return 'skip';
        }
        goUnfetched.delete(proj.name + '/' + p.slug);
        await goCheck(p);
        await poCheck(p);
        launch.noteOriginHeld(planKey, poOrigin.get(p.slug));
        await mergeCheck(p);
        await pushCheck(p);
        // from here to the launch no await: no request handler can start the plan in between
        fence();
        if (notNow(p)) return 'skip';
        // the owner paused, or the usage limit closed the gate, during the git work
        if (launch.pause.reason() || launch.quotaHoldNow()) return 'stop';
        // the record keeps the lines and the hash of this start: a failed start starts again only after a change (#395)
        let nowText;
        try { nowText = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { return 'skip'; }
        if (launch.loadLast() !== gate.lastStartAt) return 'stop';           // a start in any server during the awaits
        const mode = autoMode(proj);
        next.launched[p.slug] = startRecord({ at: new Date().toISOString(), mode, text: nowText, conds: isGo(p.slug) ? null : parseWaitsFor(nowText) });
        saveWatch(proj, next);   // saved before the launch: a crash never starts a plan twice
        launch.noteStart();
        const stack = stackOf.get(p.slug);
        launch.launchPipeline(proj, [{ slug: p.slug, mode, ...(stack ? { stackOn: stack.branch } : {}) }]);
        ctx.startReady.delete(proj.name + '/' + p.slug);
        events.push({ type: 'auto-launch', slug: p.slug, mode, ...(isGo(p.slug) ? { by: 'conductor' } : {}),
          ...(stack ? { stackedOn: stack.number, branch: stack.branch } : {}) });
        startedNow.add(p.slug);
        return 'started';
      });
      if (r === 'skip') continue;
      break;
    }
  }
  // no auto-pipeline.sh any more: no plan starts by itself, so no push wait stays in watch.json
  else { next.pushWaits = {}; next.resumeHolds = {}; }
  // 7. state, then events, then notifications: a crash can lose an event, never repeat one
  saveWatch(proj, next);
  for (const k of [...launchedNow.keys()]) if (k.startsWith(proj.name + '/')) launchedNow.delete(k);
  for (const [slug, rec] of Object.entries(next.launched)) launchedNow.set(proj.name + '/' + slug, rec);
  addEvents(proj, events);
  const note = (slug, what, detail) => notifyMac(proj, notifyParts(proj, slug, bySlug.get(slug), what, detail), selQuery(proj, slug));
  for (const e of events) {
    if (e.type === 'auto-launch') note(e.slug, 'started', e.by === 'conductor' ? 'Started for the conductor' : 'Started by the plans watcher');
    else if (e.type === 'auto-launch-failed') note(e.slug, 'did not start', e.retry ? e.output + ' — starts again after the push' : e.output);
    else if (e.type === 'run-auto-resume') note(e.slug, 'resumed', 'Resumed after the usage limit' + (e.limit ? ': ' + e.limit : ''));
    else if (e.type === 'run-auto-resume-failed') note(e.slug, 'did not resume', e.output);
    else if (e.type === 'run-outcome' && (e.outcome === 'needs-you' || e.outcome === 'failed')) {
      const was = (saved.outcomes || {})[e.slug];
      const prOpen = (s) => /^PR OPEN/i.test(String(s || ''));
      // a new block rings also when the outcome was failed already: a lost event that is not a repeat names a new session
      // PID (a resumed launcher died before the watcher saw it running), and another block rings when the saved entry
      // was not blocked (FAILED to BLOCKED keeps the outcome failed)
      const newBlock = !!e.blocked && (e.blocked.kind === 'lost' ? !e.blocked.repeat : !e.previousBlocked);
      if (!(e.previous !== e.outcome || newBlock || (prOpen(e.status) && !prOpen(was && was.status)))) continue;
      // a blocked run names its reason and next step; an old lost run and a repeat of the same lost session ring nothing
      if (e.outcome === 'failed' && e.blocked) {
        if (!e.blocked.old && !e.blocked.repeat) note(e.slug, 'run blocked', e.blocked.reason + '. Next: ' + e.blocked.next);
      } else note(e.slug, e.outcome === 'failed' ? 'run failed' : 'your turn', e.status);
    }
  }
  for (const n of newErrors) note(n.slug, 'cannot start by itself', n.reason);
  // a click opens the checklist of the project's group, where the Contracts jump card is
  for (const e of events) if (e.type === 'submodule-behind')
    notifyMac(proj, { title: [proj.short || proj.name, 'submodule behind'].join(' · '), subtitle: e.path + (e.sprint ? ' · sprint ' + e.sprint : ''),
      message: e.path + ' pin ' + e.pin.slice(0, 7) + ' is behind origin/' + e.branch + ' ' + e.tip.slice(0, 7) },
    // `sub` only makes the notifier's group key unique per path (and per sprint branch for a sprint record), so a
    // second path, or the base and the sprint notification of one path, do not replace each other
    '?checklist=' + encodeURIComponent(proj.group || '') + '&sub=' + encodeURIComponent(proj.name + '/' + e.path + (e.sprint ? '@sprint/' + e.sprint : '')));
  // a click opens the dashboard picked to this project, where the run strip shows the STALE row;
  // the query also makes the notifier's group key unique per project
  for (const e of events) if (e.type === 'upgrade-stale')
    notifyMac(proj, { title: [proj.short || proj.name, 'upgrade PR stale'].join(' · '), subtitle: 'PR #' + e.number,
      message: 'The templates or the answers changed since PR #' + e.number + '. Click Start upgrade in the dashboard alert when the templates are done.' },
    '?proj=' + encodeURIComponent(proj.name));
  // 8. the PR update after a merge, last: the state, events and notifications of steps 1 to 7 are out already
  // 8a. first the stacked PRs of a merged or closed parent: a move queues the PR update of this same tick
  // an error of the stack step never stops the PR update of this tick
  if (proj.hasPipeline && Object.keys(next.stacks).length) {
    try { await followStacks(proj, next, bySlug); }
    catch (err) { if (err === LOST_LOCK) throw err; console.log('watcher: ' + proj.name + ': stack step: ' + redact(String(err.message || err))); }
  } else if (!proj.hasPipeline && Object.keys(next.stacks).length) { next.stacks = {}; saveWatch(proj, next); }
  const queued = Object.keys(next.prBases).length || Object.keys(next.prUpdates).length;
  // off, or no auto-pipeline.sh any more: the queue is cleared, so it does not stay in watch.json for ever
  if (!proj.autoUpdatePrs || !proj.hasPipeline) {
    if (queued || Object.keys(next.prStops).length) { next.prBases = {}; next.prUpdates = {}; next.prStops = {}; saveWatch(proj, next); }
  } else if (queued) await updateQueuedPrs(proj, next, bySlug);
};
let watching = false, lockNoted = false;
/** One watcher tick over every project. Only the server that holds watcher.lock does the work. */
const watchTick = async () => {
  const { STALE_RUN_MS, buttonMerged, fence, redact, repoOf, triageReader, triageLists, questionLists, once, pipelineLive, holdsLock, takeLock, allProjects, tickPicks, prLists, refreshPrList, refreshTriage, syncLedger, LOST_LOCK, fullState, chatNow, conductorNow, ledgerNow, sprintsNow, fleetNow, launchNow } = ctx;
  const [chat, conductor, ledger, sprints, fleet, launch] = [chatNow(), conductorNow(), ledgerNow(), sprintsNow(), fleetNow(), launchNow()];
  if (watching) return;
  watching = true;
  try {
    if (!holdsLock() && !takeLock()) {
      if (!lockNoted) console.log('watcher: another dashboard runs the watcher');
      lockNoted = true;
      return;
    }
    lockNoted = false;
    conductor.leadFlush();
    for (const [k, at] of buttonMerged) if (Date.now() - at > BUTTON_MARK_MS) buttonMerged.delete(k);
    const projects = allProjects();
    // the PO question reads of this tick, over all projects (D8): the oldest caches of the ticket lists of the last tick
    // first, whatever the order of the projects; a project with no list yet gets the reads that are left
    questionPicked = tickPicks(projects.filter((p) => p.group && questionReadsOf.has(p.name)).map((p) => questionReadsOf.get(p.name)),
      (k) => questionLists[k]?.at ?? null, Date.now(), QUESTION_TTL, QUESTION_TICK_READS);
    questionReadsLeft = QUESTION_TICK_READS - questionPicked.size;
    // every PR list is read after the tick started, so no condition reads an old one
    await Promise.all(projects.map(async (p) => {
      const c = prLists[p.root];
      if (c && c.loading) await c.loading;
      await refreshPrList(p);
      // the triage issues of each repo once, through its first grouped project
      if (triageReader(p, projects)) {
        const t = triageLists[repoOf(p.issuesUrl).toLowerCase()];
        if (t && t.loading) await t.loading;
        await refreshTriage(p);
      }
    }));
    const cache = new Map();
    // the projects with the first plans of the start order go first: one start per tick goes to the first plan
    const order = await refreshOrder(projects);
    // the usage holds: one quota-hold or quota-open event per crossing (docs/plans-dashboard.md, "Launch queue")
    try { await launch.quotaWatch(projects); } catch (e) { if (e === LOST_LOCK) throw e; console.log('watcher: quota: ' + redact(e.message || e)); }
    // the owner's Telegram rules that need no event: the usage thresholds and the idle time
    try { await ctx.telegramNow()?.onTick(projects); } catch (e) { console.log('watcher: telegram: ' + redact(e.message || e)); }
    const firstOf = (p) => order.findIndex((k) => k.startsWith(p.name + '/'));
    const rankP = (p) => (firstOf(p) < 0 ? projects.length + order.length : firstOf(p));
    // then the group order of the slot shares, then the registry order
    const ranks = launch.groupRanks(projects), rankG = (p) => ranks.get(p.group || '') ?? ranks.size;
    for (const p of projects.map((x, i) => ({ x, i })).sort((a, b) => rankP(a.x) - rankP(b.x) || rankG(a.x) - rankG(b.x) || a.i - b.i).map((o) => o.x)) {
      try { await watchProject(p, projects, cache); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`watcher: ${p.name}: ${redact(e.message || e)}`); }
    }
    // the comment cache keeps only the tickets that a registered project of a group reads: the rows of a ticket
    // that no list names any more (an old plan, a removed project) leave memory
    for (const n of questionReadsOf.keys()) if (!projects.some((p) => p.group && p.name === n)) questionReadsOf.delete(n);
    const qLive = new Set([...questionReadsOf.values()].flatMap((l) => l.map((t) => t.key)));
    for (const k of Object.keys(questionLists)) if (!qLive.has(k) && !questionLists[k].loading) delete questionLists[k];
    // the fleet waves: a new templates hash upgrades the projects, canary first (docs/plans-dashboard.md, "Fleet waves")
    try { fleet.tick(projects); } catch (e) { if (e === LOST_LOCK) throw e; console.log('watcher: fleet: ' + redact(e.message || e)); }
    // the branch suites: the full suite on each changed base and sprint branch (docs/plans-dashboard.md, "Branch suites")
    try { await ctx.suiteNow().suiteTick(projects, cache); } catch (e) { if (e === LOST_LOCK) throw e; console.log('watcher: suite: ' + redact(e.message || e)); }
    // the insights run log: one line per finished run (docs/plans-dashboard.md, "Insights run log")
    try {
      const r = await syncLedger({
        projects: projects.filter((p) => p.hasPipeline), limit: 20, maxBytes: 40e6, staleMs: STALE_RUN_MS,
        isLive: (p, slug) => pipelineLive(projects.find((x) => x.name === p) || p, slug),
        beforeWrite: fence, failed: ledgerFailed,
      });
      if (!r.busy) {   // busy: a --migrate holds the ledger lock; the next tick tries again
        if (r.added > 0) console.log(`watcher: insights: ${r.added} new runs`);
        if (r.upgraded > 0) console.log(`watcher: insights: ${r.upgraded} runs upgraded to the new line format`);
        for (const f of r.errors) {
          if (ledgerLogged.has(f)) continue;
          ledgerLogged.add(f);
          console.log(`watcher: insights: cannot read ${redact(f)}`);
        }
        // a run that is read now leaves `failed`: when it fails again later, the log says so again
        const stillFailing = new Set([...ledgerFailed.values()].map((f) => f.log));
        for (const f of ledgerLogged) if (!stillFailing.has(f)) ledgerLogged.delete(f);
        if (r.sessionsWarning && r.sessionsWarning !== sessionsLogged) console.log(`watcher: insights: session accounts: ${redact(r.sessionsWarning)}`);
        sessionsLogged = r.sessionsWarning || null;
      }
    } catch (e) { if (e === LOST_LOCK) throw e; console.log(`watcher: insights: ${redact(e.message || e)}`); }
    // the sprints: the plan state once per tick, only when a group has an active or paused sprint, or an ended sprint
    // whose GitHub issue still needs its close (D17, sprints.needsState()). fullState(), not buildStateBody(): the shared
    // /api/state build also queues plan summaries, which a page request does, not the watcher
    const groups = new Set(projects.map((p) => p.group).filter(Boolean));
    let st = null;
    if ([...groups].some((g) => sprints.needsState(g, cache) || ctx.handoverNow().active(g))) {
      try { st = await fullState(); } catch (e) { console.log(`watcher: sprints: ${redact(e.message || e)}`); }
    }
    // the conductors: the queued events of each group go out when its chat is idle (docs/plans-dashboard.md, "The conductor")
    for (const g of groups) {
      try { await sprints.tick(g, st, cache); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`sprints ${g}: ${redact(e.message || e)}`); }
      // the PRs that the owner handed over (docs/plans-dashboard.md, "Finish and merge")
      try { if (st) await ctx.handoverNow().tick(g, st); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`merge handover ${g}: ${redact(e.message || e)}`); }
      try { await conductor.conductorDeliver(g); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`conductor ${g}: ${redact(e.message || e)}`); }
    }
  } catch (e) {
    console.log(e === LOST_LOCK ? 'watcher: lost the lock, tick stopped' : `watcher: ${redact(e.message || e)}`);
  } finally { watching = false; }
};
/**
 * Starts the watcher: a first tick after 2 s, then one every WATCH_MS. DASH_WATCH_MS=0 turns it off.
 * DASH_TEST_TICK=1 keeps it on with no timer: POST /api/test/tick runs each tick.
 */
const startWatcher = () => {
  const { WATCH_MS, TEST_TICK, QUEUE_MS, WATCH_LOCK, launchedNow, holdsLock, allProjects, watchFile, loadJson, unlinkSync, launchNow } = ctx;
  const [launch] = [launchNow()];
  for (const p of allProjects()) {
    const w = loadJson(watchFile(p), null);
    for (const [slug, rec] of Object.entries((w && w.launched) || {})) launchedNow.set(p.name + '/' + slug, rec);
  }
  if (!(WATCH_MS > 0)) return;
  process.on('exit', () => { if (holdsLock()) try { unlinkSync(WATCH_LOCK); } catch {} });
  if (TEST_TICK) return;
  if (QUEUE_MS > 0) setInterval(launch.queueTick, QUEUE_MS).unref();
  setTimeout(() => { watchTick(); setInterval(watchTick, WATCH_MS).unref(); }, 2000).unref();
};

/**
 * Tells if this dashboard owns the watcher's work: it holds the watcher lock, or no live process holds it (a test
 * dashboard alone with DASH_WATCH_MS=0). The fleet actions and the conductors act only there.
 */
const ownsWatcher = () => {
  const { holdsLock, lockState } = ctx;
  if (holdsLock()) return true;
  const s = lockState();
  return !!(s.gone || s.stale);
};

return { routes: [], refreshOrder, watchTick, startWatcher, ownsWatcher, get watching() { return watching; } };
}
