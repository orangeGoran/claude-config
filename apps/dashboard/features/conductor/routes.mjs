// The conductor and lead chat routes.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { redact, statMemo, parseWaitsFor, sameConditions, LIMIT_RETRY_MS, LIMIT_SLACK_MS } from '../../core/watch.mjs';
import { parseTickets, repoOf } from '../../core/groups.mjs';
import { parseSprintLine, plansSprintTicket, sprintBaseProblem } from '../sprints/sprints.mjs';
import { hasMasterMarker } from '../../core/plan-tree.mjs';
import { CONDUCTOR_SLUG, MESSAGE_MAX, FAILS_TO_PAUSE, SAVE_NOTES_TEXT, LEAD_SLUG, LEAD_SLUGS, conductorSettings, needsFresh, batchText, introText, readLines, moveLines, leadIntroText, ownerDecisions, ownerQuestions, poQuestions, validRounds, validBoard, originRefs, heldDue, offKeeps } from './conductor.mjs';
import { envMs } from '../../core/env.mjs';
import { gateText } from '../../core/launch-gate.mjs';
import { failedStartRetry } from '../../core/failed-start.mjs';
import { SHADOW_ENGINES } from './shadow.mjs';
import { conductorShadow } from './shadow-run.mjs';
import { handleRoutine } from './routine.mjs';
import { restartHold, triesOf, addTry, RESTART } from '../../core/resume-blocked.mjs';

/** The server context keys used by these routes. */
export const CONDUCTOR_NEEDS = ['DASH_REPO', 'ENV', 'usageCodex', 'PORT', 'addEvents', 'allProjects', 'applyModeModel', 'chatContextRefresh', 'chatEmitState', 'chatFile', 'chatMessage', 'chatRestart', 'chats', 'conductorPush', 'fence', 'gitCommonDir', 'gitIn', 'holdsLock', 'jumpPlanTrusted', 'loadChat', 'loadJson', 'loadMeta', 'loadWatch', 'notifyMac', 'ownsWatcher', 'pipelineBase', 'projByName', 'safeName', 'saveChat', 'savedModeModel', 'worktreeOf', 'ledgerNow', 'sprintsNow', 'json', 'telegramNow', 'launchNow', 'GATE_FRESH_MS', 'listPlans', 'refreshPrList', 'prLists', 'pipelineLive'];

/** Gives the conductor and lead chat routes. */
export function conductorRoutes(ctx) {
  const { DASH_REPO, PORT, addEvents, allProjects, applyModeModel, chatContextRefresh, chatEmitState, chatFile, chatMessage, chatRestart, chats, conductorPush, fence, gitCommonDir, gitIn, holdsLock, jumpPlanTrusted, loadChat, loadJson, loadMeta, loadWatch, notifyMac, ownsWatcher, pipelineBase, projByName, safeName, saveChat, savedModeModel, worktreeOf, ledgerNow, sprintsNow, json } = ctx;
  const ledger = ledgerNow(), sprints = sprintsNow();
  // the shadow conductor (shadow-run.mjs): Codex gets each batch and owner message too, read-only, and only advises
  const shadow = conductorShadow({ ledger, dashRepo: DASH_REPO, port: PORT, env: ctx.ENV, usageCodex: () => ctx.usageCodex(), json, holdsLock,
    intro: (g) => conductorIntro(g), slug: CONDUCTOR_SLUG, loadChat, claudeHeld: () => !!ctx.launchNow()?.quotaHoldNow?.() });
// ---------- conductor: one group chat that gets the watcher events of its group ----------
// Guide: docs/plans-dashboard.md, "The conductor". Pure helpers: conductor.mjs. The plan's decisions D1–D12
// are in .plans/done/20261129-172837-conductor-chat-and-events.md.

/**
 * Tells if this dashboard owns the conductors: it holds the watcher lock, or no live process holds it
 * (a test dashboard alone with DASH_WATCH_MS=0). Only the owner may write a conductor's chat state (D7).
 */
const ownsConductors = () => ownsWatcher();
/**
 * Tells if the chat `ch` is idle: not busy, no permission wait, no background task, not closing, and no
 * conversation line from claude for 3 seconds (D12).
 */
const chatIdleNow = (ch) => !ch.busy && !ch.closing && !ch.waits.size && !ch.bg.size && Date.now() - (ch.lastLineAt || 0) >= 3000;
/** Gives a short hash of an intro text: the chat state keeps it, so a changed intro reaches a running session once. */
const introHash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);
/** The line before the intro that a running conductor or lead session gets when the dashboard changed its rules. */
const INTRO_CHANGED = 'The dashboard changed your rules. These rules replace the rules you got before; follow them from now on:';
/** Gives the intro of a new conductor session of `group` (D9). */
const conductorIntro = (group) => introText({
  group, projects: allProjects().filter((p) => p.group === group).map((p) => p.name),
  dashCmd: 'node ' + DASH_REPO + '/apps/dashboard/dash.mjs --port ' + PORT,
});
const conductorRunning = new Set();   // the groups whose delivery runs now
const conductorTimers = new Map();    // group -> the timer of conductorSoon()
const conductorSendError = new Map(); // group -> the send error logged last (logged once until a send works)
const conductorSmallLogged = new Map(); // group -> the session whose "limit below a new session" is logged

/**
 * Delivers the queued events of `group` to its conductor chat: one batch message when the chat is idle, a notes turn
 * and a fresh session when the context is at the limit, and nothing when the conductor is off, paused or busy.
 * An off of OFF_KEEP_MS or more deletes the queue and the sent batch; a shorter off keeps them (offKeeps()).
 * Only the dashboard that holds the watcher lock delivers; one delivery per group runs at a time.
 */
const conductorDeliver = async (group) => {
  if (conductorRunning.has(group)) return;
  conductorRunning.add(group);
  try { await conductorDeliverOnce(group); } finally { conductorRunning.delete(group); }
};
const conductorDeliverOnce = async (group) => {
  if (!holdsLock()) return;
  let s = ledger.loadConductor(group);
  const gp = ledger.groupChatProj(group);
  if (!gp) return;
  const key = gp.name + '/' + CONDUCTOR_SLUG, qf = ledger.conductorQueueFile(group), sf = ledger.conductorSendingFile(group);
  let ch = chats.get(key);
  if (!s.on) {
    // a short off (off and on ends a pause) keeps the queue, the sent batch and its carrier: the result of the old
    // batch acks nothing (its gen is old), so the batch goes out again after the switch is on (at least once, D5)
    if (offKeeps(s, Date.now())) return;
    // a longer off: nothing waits and nothing is carried; an old result then acks nothing
    fence();
    ledger.CONDUCTOR_IO.remove(qf);
    ledger.CONDUCTOR_IO.remove(sf);
    // a Stop of the dropped batch must not pause the next one
    if (ch) { ch.carrying = null; ch.stoppedByOwner = false; }
    return;
  }
  let a = loadChat(gp, CONDUCTOR_SLUG);
  // the switch went off and on (maybe in another dashboard): the owner resets the pause (D7)
  if (a.gen !== s.gen) { a = { ...a, gen: s.gen, paused: false, fails: 0, limitUntil: null }; saveChat(gp, CONDUCTOR_SLUG, a); }
  // a batch that no live chat carries (a restart, a replaced chat) goes back to the front of the queue (D5)
  if (readLines(ledger.CONDUCTOR_IO, sf).length && !(ch && ch.carrying)) {
    fence();
    moveLines(ledger.CONDUCTOR_IO, sf, qf, Infinity, { front: true });
  }
  if (a.paused || limitWaits(a) || (ch && ch.carrying) || (fence(), !handleRoutine(ledger.CONDUCTOR_IO, qf, path.join(ledger.LEDGER_DIR, group))) || (ch && !chatIdleNow(ch))) return;

  // the fresh session: measure the context first (the answer is no conversation line, D12)
  const gen = s.gen;
  if (ch) await chatContextRefresh(ch);
  ch = chats.get(key);
  if (ch && (!chatIdleNow(ch) || ch.carrying)) return;
  s = ledger.loadConductor(group);
  if (!s.on || s.gen !== gen) return;
  a = loadChat(gp, CONDUCTOR_SLUG);
  if (a.paused) return;
  const used = ch?.context?.used ?? (a.context && a.current && a.context.session === a.current.id ? a.context.used : undefined);
  if (a.baseUsed == null && Number.isFinite(used)) { a = { ...a, baseUsed: used }; saveChat(gp, CONDUCTOR_SLUG, a); }
  let kind = 'batch';
  if (a.current && needsFresh(used, s.freshAtTokens, a.baseUsed)) {
    if (a.notes !== 'done') kind = 'notes';
    else {
      if (ch) { chats.delete(key); ch.child.kill(); ch = null; }
      a = { ...a, root: true, current: null, fork: false, own: [], context: null, baseUsed: null, notes: null, notesFails: 0 };
      saveChat(gp, CONDUCTOR_SLUG, a);
      console.log('conductor ' + group + ': a fresh session starts');
    }
  } else {
    // the context fell again (for example after /compact): the next limit needs a new notes turn
    if (a.notes === 'done') { a = { ...a, notes: null }; saveChat(gp, CONDUCTOR_SLUG, a); }
    const sid = a.current && a.current.id;
    if (Number.isFinite(used) && used >= s.freshAtTokens && conductorSmallLogged.get(group) !== sid) {
      conductorSmallLogged.set(group, sid);
      console.log('conductor ' + group + ': the limit is below the size of a new session');
    }
  }

  // the send: no await between the idle check above and chatSend() in chatMessage()
  let text = SAVE_NOTES_TEXT;
  if (kind === 'batch') {
    const events = readLines(ledger.CONDUCTOR_IO, qf);
    const intro = conductorIntro(group);
    const room = a.current && !a.introOwed && a.introHash === introHash(intro) ? 0 : INTRO_CHANGED.length + intro.length + 3;
    const r = batchText(events, { room: MESSAGE_MAX - room });
    if (!r.sent) return;
    fence();
    moveLines(ledger.CONDUCTOR_IO, qf, sf, r.sent);
    text = r.text;
  }
  // an open chat keeps the owner's mode and model (D3); a closed one gets them back from its record
  const { mode, model } = savedModeModel(ch, a);
  const shadowId = kind === 'batch' && s.shadow ? shadow.newId() : null;
  let r;
  try { r = await chatMessage(gp, CONDUCTOR_SLUG, { text, mode, model }, { fromConductor: true, carry: kind, gen: s.gen, shadow: shadowId }); } catch (e) {
    // a throw after the send: the live chat carries the batch, and its result acks it
    if (chats.get(key)?.carrying) throw e;
    // a throw before the send (for example the chat start) is one failed delivery, as a refused send is
    r = { ok: false, output: String((e && e.message) || e) };
  }
  if (r.ok) { conductorSendError.delete(group); if (shadowId) shadow.started(group, shadowId, text, 'batch', false); return; }
  // no send was made, so nothing carries the batch: it goes back, and the failure counts
  if (conductorSendError.get(group) !== r.output) {
    conductorSendError.set(group, r.output);
    console.log('conductor ' + group + ': cannot send (' + redact(String(r.output || '')) + ')');
  }
  if (kind === 'batch') { fence(); moveLines(ledger.CONDUCTOR_IO, sf, qf, Infinity, { front: true }); }
  conductorFailed(gp, kind);
};
// tells if the conductor chat state `a` waits for a Claude usage limit: until its reset time plus the slack
const limitWaits = (a) => Number.isFinite(a.limitUntil) && Date.now() < a.limitUntil + LIMIT_SLACK_MS;
// a turn that a Claude usage limit stopped is no failed delivery: the delivery waits for the reset (or LIMIT_RETRY_MS)
const conductorLimited = (gp, limit) => {
  const until = limit.resetsAt || Date.now() + LIMIT_RETRY_MS;
  console.log('conductor ' + gp.group + ': stopped by a Claude usage limit, the delivery waits until ' + new Date(until).toISOString());
  saveChat(gp, CONDUCTOR_SLUG, { ...loadChat(gp, CONDUCTOR_SLUG), limitUntil: until });
};
// counts one failed delivery of `kind` in the chat state: 3 failed batches pause; 2 failed notes turns give up the notes
const conductorFailed = (gp, kind, stopped = false) => {
  const a = loadChat(gp, CONDUCTOR_SLUG);
  if (kind === 'notes') {
    const n = (a.notesFails || 0) + 1;
    if (n >= 2) console.log('conductor ' + gp.group + ': the notes turn failed twice, a fresh session starts without notes');
    saveChat(gp, CONDUCTOR_SLUG, { ...a, notesFails: n, ...(n >= 2 ? { notes: 'done' } : {}) });
    return;
  }
  const fails = (a.fails || 0) + 1;
  saveChat(gp, CONDUCTOR_SLUG, { ...a, fails, ...(fails >= FAILS_TO_PAUSE || stopped ? { paused: true } : {}) });
};
/**
 * Acks the batch or the notes turn that the chat `ch` carries, at its first result (`ok`) or at its end (`ok` false).
 * `why` is the result subtype or the reason. A good end deletes the `sending` file; any other end puts the batch
 * back at the front of the queue and counts a failure. A chat that was replaced, a lost lock or a changed settings
 * generation only drops the carrier (D5). Gives true when it put a batch back.
 */
const conductorAck = (ch, ok, why, limit = null) => {
  if (!ch.carrying) { ch.stoppedByOwner = false; return false; }
  const carrying = ch.carrying, stopped = !!ch.stoppedByOwner;
  ch.carrying = null;
  ch.stoppedByOwner = false;
  const group = ch.proj.group;
  if (!holdsLock() || chats.get(ch.key) !== ch || carrying.gen !== ledger.loadConductor(group).gen) return false;
  const good = ok && !stopped;
  if (carrying.kind === 'notes') {
    if (good) saveChat(ch.proj, CONDUCTOR_SLUG, { ...loadChat(ch.proj, CONDUCTOR_SLUG), notes: 'done' });
    // a Stop of the notes turn pauses as a Stop of a batch does (D11); it is no failed notes turn
    else if (stopped) {
      console.log('conductor ' + group + ': the notes turn was stopped by the owner, the delivery pauses');
      saveChat(ch.proj, CONDUCTOR_SLUG, { ...loadChat(ch.proj, CONDUCTOR_SLUG), paused: true });
    } else if (limit) conductorLimited(ch.proj, limit);
    else conductorFailed(ch.proj, 'notes');
    return false;
  }
  fence();
  if (good) {
    ledger.CONDUCTOR_IO.remove(ledger.conductorSendingFile(group));
    const a = loadChat(ch.proj, CONDUCTOR_SLUG);
    if (a.fails || a.limitUntil) saveChat(ch.proj, CONDUCTOR_SLUG, { ...a, fails: 0, limitUntil: null });
    return false;
  }
  moveLines(ledger.CONDUCTOR_IO, ledger.conductorSendingFile(group), ledger.conductorQueueFile(group), Infinity, { front: true });
  if (limit && !stopped) { conductorLimited(ch.proj, limit); return true; }
  console.log('conductor ' + group + ': delivery failed (' + (stopped ? 'stopped by the owner' : redact(String(why || 'unknown'))) + ')');
  conductorFailed(ch.proj, 'batch', stopped);
  return true;
};
/** Tries a delivery of `group` 3.5 seconds from now (one timer per group): after a turn of the conductor ends well. */
const conductorSoon = (group) => {
  clearTimeout(conductorTimers.get(group));
  conductorTimers.set(group, setTimeout(() => {
    conductorTimers.delete(group);
    conductorDeliver(group).catch((e) => console.log('conductor ' + group + ': ' + redact(String(e.message || e))));
  }, 3500));
};

// ---------- lead chats and conductor actions (plan 3b: .plans/done/20261130-130001-conductor-lead-chats.md, D1–D18) ----------

/** The answer of a conductor or lead chat write in a dashboard that does not own the conductors (3a D7, D14). */
const NOT_OWNER = 'The conductor runs in the dashboard that runs the watcher.';
/** The longest text of the conductor's owner message (D11). */
const ASK_MAX = 8000;
/** Gives the intro of a new lead chat session of the lead chat project `proj` in the slot `slug` (D9; plan 3f D7, D12). */
const leadIntro = (proj, slug = LEAD_SLUG) => leadIntroText({ project: proj.project, group: proj.group, lead: slug, repos: groupRepos(proj.group) });
/**
 * Gives `{ tickets: [{ ref, project }], origin, sprint }` for the ticket refs `refs` (`owner/repo#n`, lower case;
 * `project`: the project of `group` with that repo, else null), or `{}` when there are none. The created tickets are
 * follow-ups (#242): `origin` is originRefs() of `originTickets` (the tickets of the work that made them,
 * `[{ repo, number }]`) with the GitHub repo of the project `originProject`, only when it is not empty; `sprint` is
 * the sprint of that work, only when it is a non-empty string.
 */
const groupTickets = (group, refs, originTickets, sprint, originProject) => {
  if (!refs.length) return {};
  const repos = group ? groupRepos(group) : [];
  const own = originProject ? repos.find((r) => r.project === originProject) : null;
  const origin = originRefs(originTickets || [], own ? own.repo : undefined);
  return { tickets: refs.map((ref) => {
    const repo = ref.slice(0, ref.lastIndexOf('#'));
    return { ref, project: (repos.find((r) => r.repo.toLowerCase() === repo) || {}).project || null };
  }), ...(origin.length ? { origin } : {}), ...(typeof sprint === 'string' && sprint ? { sprint } : {}) };
};
/** Gives the GitHub repos of the projects of `group`: `[{ project, repo }]` (`repo` as `owner/repo`), in registry order. */
const groupRepos = (group) => allProjects().filter((p) => p.group === group)
  .map((p) => ({ project: p.name, repo: repoOf(p.issuesUrl) })).filter((r) => r.repo);
/**
 * Gives the extra `claude` arguments of a lead chat: the `--settings` hook that refuses each file edit outside
 * `<repo root>/.plans/` (lead-guard.mjs; the repo's own rules, for example `Edit(./**)`, still load), and the allow
 * rules to create a ticket in each GitHub repo of the group (`gh issue create --repo <owner/repo> …`).
 */
const leadArgs = (proj) => {
  const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";
  const hook = { type: 'command', command: q(process.execPath) + ' ' + q(path.join(DASH_REPO, 'apps/dashboard/lead-guard.mjs')) + ' ' + q(proj.root) };
  return {
    settings: ['--settings', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit', hooks: [hook] }] } })],
    allow: groupRepos(proj.group).map((r) => 'Bash(gh issue create --repo ' + r.repo + ' *)'),
  };
};
/**
 * Sets the permission mode `mode` (a value of CHAT_MODES) in each open lead chat of the projects of `group`, with the
 * same model. The chat record keeps it, so a closed chat starts again in it.
 */
const leadChatsSetMode = (group, mode) => {
  for (const p of allProjects().filter((x) => x.group === group))
    for (const slug of LEAD_SLUGS) {
      const ch = chats.get('lead:' + p.name + '/' + slug);
      if (ch) { applyModeModel(ch, { mode, model: ch.model }, false); chatEmitState(ch.proj, slug); }
      else {
        const lp = ledger.leadChatProj(p.name);
        if (lp && existsSync(chatFile(lp, slug))) saveChat(lp, slug, { ...loadChat(lp, slug), mode });
      }
    }
};
/** Gives the path of the open owner message of `group` (D11). */
const askFile = (group) => path.join(ledger.LEDGER_DIR, group, 'owner-ask.json');

/** The most lead chat events that wait in the lead chat state for the watcher lock (its `pending` list). */
const LEAD_PENDING_MAX = 100;
/**
 * Gives the `pending` list of the lead chat state `a` with the lead chat event `e` (`lead-reply` or `lead-asks`) added
 * at its end, with the time now. The list keeps its newest LEAD_PENDING_MAX events. chatOnLine() saves it in the same
 * write as the key that makes the event happen once (`lastResultKey`, `lastAskId`), so a restart or a failed event
 * write never loses an event (D10). An in-between lead reply (`between: true`) is added too: addEvents() keeps it in
 * events.jsonl and out of the conductor queue (#241).
 */
const leadPendingAdd = (a, e) => [...(Array.isArray(a.pending) ? a.pending : []), { at: new Date().toISOString(), ...e }].slice(-LEAD_PENDING_MAX);
/** The quiet time after which a held in-between lead reply is delivered late (#241 D3; DASH_LEAD_LATE_MS, ms). */
const LEAD_LATE_MS = envMs('DASH_LEAD_LATE_MS', 30000, 600000);
/** The age at which a held lead reply is delivered late also while a background task id stays open (#241 D3). */
const LEAD_HOLD_MAX_MS = envMs('DASH_LEAD_HOLD_MAX_MS', 1800000, 86400000);
/**
 * Moves the waiting events of each lead chat slot (LEAD_SLUGS) of the lead chat project `lp` to its project's events
 * (and so to the conductor queue when the conductor is on), then tries a delivery. Only in the dashboard that holds the
 * watcher lock; else they wait for the next watcher tick (leadFlush). Each slot's list is read and shortened by itself:
 * the events go first and the list is shortened second, so a crash in between repeats an event and never loses one
 * (at least once, as the conductor queue). Then, for every slot, a held in-between reply (`heldReply` of the chat
 * file) that is due (heldDue()) goes to the events as a `lead-reply` with `late: true`, and the chat file loses it:
 * the event first, the clear second, also at least once (#241 D3). It never throws: an error in one slot is logged,
 * its events stay for the next try, and the loop goes on to the next slot.
 */
const leadFlushOne = (lp) => {
  if (!lp) return;
  let real = null;
  try {
    if (!holdsLock()) return;
    real = projByName(lp.project);
  } catch (err) { console.log('lead ' + lp.project + ': cannot add the event (' + redact(String(err.message || err)) + ')'); return; }
  if (!real) return;
  let moved = false;
  for (const slug of LEAD_SLUGS) {
    try {
      const list = loadChat(lp, slug).pending;
      if (Array.isArray(list) && list.length) {
        addEvents(real, list);
        moved = true;
        const now = loadChat(lp, slug);
        saveChat(lp, slug, { ...now, pending: (Array.isArray(now.pending) ? now.pending : []).slice(list.length) });
      }
    } catch (err) { console.log('lead ' + lp.project + ' ' + slug + ': cannot add the event (' + redact(String(err.message || err)) + ')'); }
    try {
      const a = loadChat(lp, slug);
      const h = a.heldReply;
      const ch = chats.get(lp.name + '/' + slug);
      if (!h || typeof h !== 'object' || !heldDue(h, ch, Date.now(), { lateMs: LEAD_LATE_MS, maxMs: LEAD_HOLD_MAX_MS, working: leadWorking(ch) })) continue;
      const { between: _b, heldAt: _h, ...e } = h;
      addEvents(real, [{ ...e, late: true }]);
      moved = true;
      const { heldReply: _x, ...rest } = loadChat(lp, slug);
      saveChat(lp, slug, rest);
    } catch (err) { console.log('lead ' + lp.project + ' ' + slug + ': cannot add the late reply (' + redact(String(err.message || err)) + ')'); }
  }
  if (moved) try { conductorSoon(real.group); } catch (err) { console.log('lead ' + lp.project + ': ' + redact(String(err.message || err))); }
};
/** Moves the waiting events of every lead chat (leadFlushOne). Called by each watcher tick that holds the lock. */
const leadFlush = () => {
  for (const p of allProjects()) if (p.group) leadFlushOne(ledger.leadChatProj(p.name));
};

/**
 * The lead chat slots that a POST /api/lead/send holds from its pick until chatMessage() returns (`<chat project
 * name>/<slug>`, plan 3f D2): chatMessage() can wait for a closing chat, so the free test alone does not stop two
 * requests from taking one slot.
 */
const leadSlotBusy = new Set();
// a lead chat that works: a turn, a permission card, or a background task (agent or shell) that still runs (bgTrack)
const leadWorking = (ch) => !!(ch && !ch.closing && (ch.busy || ch.waits.size || ch.bg.size));
/**
 * Gives the lead chats of the project `proj` that write a plan now: each slot that is working and whose last
 * /skill-1-plan request (`planReq` of its chat file, leadPlanRequest()) is still its work. Each item is
 * `{ lead, text, tickets, at, asks }` (`asks`: it waits for a permission answer). A project with no group gives [].
 */
const leadPlanning = (proj) => {
  const lp = proj.group ? ledger.leadChatProj(proj.name) : null;
  if (!lp) return [];
  return LEAD_SLUGS.flatMap((slug) => {
    const ch = chats.get(lp.name + '/' + slug);
    if (!leadWorking(ch)) return [];
    const r = loadChat(lp, slug).planReq;
    return r && typeof r === 'object' ? [{ lead: slug, text: String(r.text || ''), tickets: Array.isArray(r.tickets) ? r.tickets : [],
      at: r.at || null, asks: ch.waits.size > 0 }] : [];
  });
};
/**
 * Tells why the lead chat slot `slug` of the lead chat project `lp` is not free for new work (plan 3f D2): `starting`
 * (a send holds it), `closing`, `working`, `unread` (its last reply has no `readAt`: `dash lead` did not read it; this
 * includes a reply saved before the slots, as plan 3f D2 says), or null when it is free. No await: the caller reserves
 * the slot right after.
 */
const leadSlotWhy = (lp, slug) => {
  const key = lp.name + '/' + slug;
  if (leadSlotBusy.has(key)) return 'starting';
  const ch = chats.get(key);
  if (ch && ch.closing) return 'closing';
  if (leadWorking(ch)) return 'working';
  const r = loadChat(lp, slug).lastReply;
  return r && typeof r === 'object' && !r.readAt ? 'unread' : null;
};

/**
 * Sends the conductor's text `b.text` to a lead chat of the project `b.project` (POST /api/lead/send, D8; plan 3f D2).
 * `b.lead` (optional, a slug of LEAD_SLUGS, else 400 `bad lead`) names the slot. With `b.fresh === true` it starts a
 * new session first, as New chat does: with no `b.lead` in the first free slot (no reservation, not closing, not
 * working, its last reply read), with `b.lead` in that slot only when it is free. With no `b.fresh` it sends into the
 * open session of `b.lead` (default `lead`), and refuses only a reserved or a working slot. The slot is reserved until
 * chatMessage() returns. Returns `{ code, body }` of the HTTP answer; a sent message answers `{ ok: true, lead }`.
 */
const leadSend = async (b) => {
  const lp = ledger.leadChatProj(String(b.project || ''));
  if (!lp) return { code: 400, body: { error: 'bad project' } };
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text || text.length > MESSAGE_MAX) return { code: 400, body: { error: 'bad text' } };
  if (b.lead != null && !LEAD_SLUGS.includes(b.lead)) return { code: 400, body: { error: 'bad lead' } };
  if (!ownsConductors()) return { code: 200, body: { ok: false, output: NOT_OWNER } };
  const fresh = b.fresh === true;
  const no = (output) => ({ code: 200, body: { ok: false, output } });
  const num = (s) => LEAD_SLUGS.indexOf(s) + 1;
  let slug = b.lead == null ? null : b.lead;
  if (fresh && !slug) {
    // --new with no slot: the first free slot; none free names each slot and why
    const why = LEAD_SLUGS.map((s) => [s, leadSlotWhy(lp, s)]);
    const free = why.find(([, w]) => !w);
    if (!free) return no('no free lead chat in ' + lp.project + ': ' + why.map(([s, w]) => s + ' '
      + (w === 'unread' ? 'has an unread reply (dash lead ' + lp.project + ' ' + num(s) + ')' : w)).join(', '));
    slug = free[0];
  } else {
    const named = slug != null;
    slug = slug || LEAD_SLUG;
    const key = lp.name + '/' + slug;
    if (leadSlotBusy.has(key)) return no(slug + ' of ' + lp.project + ' is starting: try again');
    if (leadWorking(chats.get(key)))
      return no(named ? slug + ' of ' + lp.project + ' is working. Wait for its lead-reply event.'
        : 'The lead chat of ' + lp.project + ' is working. Wait for its lead-reply event.');
    if (fresh) {
      // a new session in a named slot: the slot must be free too, so a reply that was not read is never overwritten
      const w = leadSlotWhy(lp, slug);
      if (w === 'unread') return no(slug + ' of ' + lp.project + ' has a reply you did not read: run dash lead ' + lp.project + ' ' + num(slug) + ' first');
      if (w) return no(slug + ' of ' + lp.project + ' is ' + w + ': try again');
    }
  }
  const key = lp.name + '/' + slug;
  // checked above and reserved here with no await in between: a second request sees the slot as starting
  leadSlotBusy.add(key);
  try {
    let ch = chats.get(key);
    if (fresh) {
      const r = chatRestart(lp, slug, false);
      if (!r.ok) return { code: 200, body: r };
      ch = null;
    }
    // the group's "Auto for lead chats" switch gives the mode Auto; else the mode that was picked last
    const mm = savedModeModel(ch, loadChat(lp, slug));
    const r = await chatMessage(lp, slug, { text, ...mm, ...(ledger.loadConductor(lp.group).leadAuto ? { mode: 'auto' } : {}) });
    return { code: 200, body: { ...r, lead: slug } };
  } finally { leadSlotBusy.delete(key); }
};

/**
 * Gives the answer of GET /api/lead for the project `name` and the lead chat slot `slug` (default `lead`):
 * `{ project, lead, live, busy, asks, lastReply }`, or null for a bad project. In the dashboard that owns the
 * conductors, it marks the returned reply as read (`readAt`, plan 3f D2): the load and the save have no await in
 * between, so a newer reply is never marked or overwritten. Another dashboard answers but marks nothing.
 */
const leadState = (name, slug = LEAD_SLUG) => {
  const lp = ledger.leadChatProj(name);
  if (!lp) return null;
  const ch = chats.get(lp.name + '/' + slug), a = loadChat(lp, slug);
  const r = a.lastReply && typeof a.lastReply === 'object' ? a.lastReply : null;
  if (r && !r.readAt && ownsConductors()) {
    try { saveChat(lp, slug, { ...a, lastReply: { ...r, readAt: new Date().toISOString() } }); }
    catch (e) { console.log('lead ' + lp.project + ' ' + slug + ': cannot mark the reply as read (' + redact(String(e.message || e)) + ')'); }
  }
  // busy: a turn or a background task still runs (#381); a permission card is `asks`
  return { project: lp.project, lead: slug, live: !!ch, busy: !!(ch && !ch.closing && (ch.busy || ch.bg.size > 0)), asks: !!(ch && ch.waits.size > 0), lastReply: r };
};

/**
 * Writes or clears the conductor's one open owner message of `b.group` (POST /api/conductor/ask, D11). A macOS
 * notification goes out only when no message was open before. The Telegram card goes out for each message (see
 * onConductorAsk() of features/telegram/routes.mjs). Returns `{ code, body }` of the HTTP answer.
 */
const conductorAsk = (b) => {
  const group = String(b.group || '').toLowerCase();
  const proj = ledger.groupChatProj(group);
  if (!proj) return { code: 400, body: { error: 'bad group' } };
  if (!ownsConductors()) return { code: 200, body: { ok: false, output: NOT_OWNER } };
  const f = askFile(group);
  if (b.clear === true) { ledger.CONDUCTOR_IO.remove(f); return { code: 200, body: { ok: true } }; }
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text || text.length > ASK_MAX) return { code: 400, body: { error: 'bad text' } };
  const open = !!loadJson(f, null);
  ledger.CONDUCTOR_IO.write(f, JSON.stringify({ at: new Date().toISOString(), text }) + '\n');
  let notified = false;
  if (!open && holdsLock() && !process.env.DASH_NO_NOTIFY) {
    try {
      // proj is the group's chat project: a group is never muted (as noteAsk() for a conductor's ask)
      notifyMac(proj, { title: group + ' · the conductor asks you', subtitle: text.split('\n')[0].slice(0, 80),
        message: 'Answer in the conductor chat.' }, '?checklist=' + encodeURIComponent(group));
      notified = true;
    } catch (e) { console.log('conductor ' + group + ': cannot notify (' + redact(String(e.message || e)) + ')'); }
  }
  // the owner's conductor-asks rule on Telegram (features/telegram/): also for a changed open message, because the
  // message can end the hold of a run card; DASH_NO_NOTIFY turns off only the macOS notification
  if (holdsLock()) {
    try { ctx.telegramNow()?.onConductorAsk(group, text, { open }); } catch (e) { console.log('conductor ' + group + ': telegram (' + redact(String(e.message || e)) + ')'); }
  }
  return { code: 200, body: { ok: true, notified } };
};

/** Gives the folder of the go records of the project `proj` (D3). */
const goDir = (proj) => path.join(proj.stateDir, 'conductor-go');
/** Gives the go records of `proj`: slug → `{ at, blob, decisions, push, after }`. A bad file is skipped; no folder gives {}. */
const loadGo = (proj) => {
  const out = {};
  let names = [];
  try { names = readdirSync(goDir(proj)); } catch { return out; }
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    const slug = n.slice(0, -5);
    if (!safeName(slug)) continue;
    const r = loadJson(path.join(goDir(proj), n), null);
    if (r && typeof r === 'object' && typeof r.blob === 'string') out[slug] = r;
  }
  return out;
};
/** Saves the go record `rec` of the plan `slug` of `proj`: a temporary file of this process, then a rename (D3). */
const saveGo = (proj, slug, rec) => {
  const f = path.join(goDir(proj), slug + '.json'), tmp = f + '.tmp.' + process.pid;
  mkdirSync(goDir(proj), { recursive: true });
  writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n');
  renameSync(tmp, f);
};
/** Removes the go record of the plan `slug` of `proj`. */
const dropGo = (proj, slug) => ledger.CONDUCTOR_IO.remove(path.join(goDir(proj), slug + '.json'));
/** Gives the blob id of the file `rel` (relative to the repo root) on `origin/<base>` as the local ref knows it, or null. */
const goBlob = async (proj, rel) => {
  const r = await gitIn(proj.root, ['rev-parse', 'origin/' + pipelineBase(proj) + ':' + rel]);
  return r.ok && r.out ? r.out : null;
};
/** Gives the blob id of the local file `rel` (relative to the repo root), or null. */
const localBlob = async (proj, rel) => {
  const r = await gitIn(proj.root, ['hash-object', rel]);
  return r.ok && r.out ? r.out : null;
};
// The checklist reads the go list every 5 s per open tab. Its two git calls per go plan run again only when their
// inputs change (statMemo): the local blob when the plan file or the root .gitattributes changes, the origin blob when
// the loose ref or packed-refs of origin/<base> changes (each fetch, pull or push rewrites one). A repo with neither
// file (for example the reftable format) is not cached. The watcher's start and dash launch never use the cache.
const goMemo = statMemo({ stat: (f) => { try { return statSync(f); } catch { return null; } }, now: () => Date.now() });
/** The git common folder of each repo root, once found (null is not kept, so a later git init counts). */
const commonDirs = new Map();
const commonDirOf = (root) => {
  if (!commonDirs.has(root)) { const c = gitCommonDir(root); if (!c) return null; commonDirs.set(root, c); }
  return commonDirs.get(root);
};
/**
 * Tells if the plan file `file` of `proj` is still the content of the go record: local and origin/<base> have `blob`.
 * With `cached`, the git answers come from goMemo while their files did not change (the checklist only).
 */
const goSame = async (proj, file, blob, opts) => {
  if (!blob) return false;
  const { origin, local } = await goBlobs(proj, file, opts);
  return origin === blob && local === blob;
};
/**
 * Gives the blob ids `{ origin, local }` of the plan file `file` of `proj` on origin/<base> and in the checkout.
 * With `cached`, the git answers come from goMemo while their files did not change (the checklist only).
 */
const goBlobs = async (proj, file, { cached = false } = {}) => {
  const rel = path.relative(proj.root, file);
  if (!cached) {
    const [origin, local] = await Promise.all([goBlob(proj, rel), localBlob(proj, rel)]);
    return { origin, local };
  }
  const base = pipelineBase(proj), common = commonDirOf(proj.root);
  const refFiles = common ? [path.join(common, 'refs', 'remotes', 'origin', base), path.join(common, 'packed-refs')] : [];
  const [origin, local] = await Promise.all([
    goMemo('origin\0' + proj.root + '\0' + base + '\0' + rel, refFiles, () => goBlob(proj, rel)),
    goMemo('local\0' + proj.root + '\0' + rel, [file, path.join(proj.root, '.gitattributes')], () => localBlob(proj, rel)),
  ]);
  return { origin, local };
};
/**
 * Gives why the content check holds the go record `rec` of the plan file `file`, or null when local and origin/<base>
 * both have its blob. A record of a plan that was not on origin at the launch (`rec.push`), whose local file is still
 * the launched one, waits for the owner's push; any other difference is a change after the launch.
 */
const goContentHold = async (proj, file, rec, opts) => {
  const { origin, local } = await goBlobs(proj, file, opts);
  if (rec.blob && origin === rec.blob && local === rec.blob) return null;
  return rec.push && local === rec.blob ? 'waits for the push to origin/' + pipelineBase(proj) : 'changed after dash launch';
};
/**
 * Gives why the sprint rules of the conductor (D12) hold the plan text `text` of a project of `group`, or null when they
 * do not: a plan whose `Sprint:` line names a sprint that is not active (`the plan's sprint <name> is <why>`), or a plan
 * with no sprint while an active sprint with no errors and a deadline in the future says "everything else waits", unless
 * the plan of `project` works on a ticket of an active sprint (plansSprintTicket()).
 * `dash launch` refuses with it, and the watcher holds a go plan with it, so a sprint confirmed after the launch counts too.
 * A plan whose Sprint and Base lines do not agree with the long sprints (sprintBaseHold()) is held first with that reason.
 */
const sprintHold = (group, text, project) => {
  // the sprint files are read once for both checks
  const list = sprints.load(group);
  const baseWhy = sprintBaseHold(group, text, list);
  if (baseWhy) return baseWhy;
  const sp = parseSprintLine(text);
  if (sp) {
    const s = list.find((x) => x.name === sp);
    const why = !s ? 'missing' : s.sprint.status !== 'active' ? (s.sprint.status || 'missing a Status line')
      : s.sprint.errors.length ? 'active with errors' : null;
    return why ? "the plan's sprint " + sp + ' is ' + why : null;
  }
  const now = Date.now();
  const block = list.filter((x) => x.sprint.status === 'active' && !x.sprint.errors.length
    && x.sprint.everythingElse === 'waits' && x.sprint.deadline > now)
    .sort((a, c) => a.sprint.priority - c.sprint.priority || (a.name < c.name ? -1 : 1))[0];
  // a plan for a ticket of an active sprint is sprint work, also with no Sprint line (sprintView() counts it too)
  if (block && list.some((x) => x.sprint.status === 'active' && !x.sprint.errors.length
    && plansSprintTicket(x.sprint.tickets, parseTickets(text), project))) return null;
  return block ? 'sprint ' + block.name + ' is active and everything else waits: put the plan in a sprint, or start it by hand' : null;
};
/**
 * Gives why the `Sprint:` and `Base:` header lines of the plan text `text` of a project of `group` do not agree with the
 * long sprints of the group (sprintBaseProblem(), long sprint plan D4), or null. A parent plan (hasMasterMarker()) gives
 * null: it never runs. `list` is the group's loadSprints() list, for a caller that reads many plans (else it is read now).
 * `dash push` refuses with it; `dash launch`, the watcher's go check and its Waits-for start hold the plan with it.
 * Example: `Sprint: demo` (an active long sprint) and `Base: main` gives `the plan is in the long sprint demo: its Base line must be sprint/demo`.
 */
const sprintBaseHold = (group, text, list) => {
  if (hasMasterMarker(text)) return null;
  return sprintBaseProblem(list || sprints.load(group), text);
};
/**
 * Tells if the `Sprint:` line of the plan text `text` names a paused sprint of `group`. The watcher then does not start
 * the plan by its Waits for lines. Example: a plan with `- **Sprint**: lang-demo` while lang-demo is paused gives true.
 */
const sprintPaused = (group, text) => {
  const sp = parseSprintLine(text);
  return !!sp && sprints.load(group).some((x) => x.name === sp && x.sprint.status === 'paused');
};
/**
 * Tells if the `Sprint:` line of the plan text `text` names a proposed sprint of `group` with a branch. Its branch
 * `sprint/<name>` comes only at Confirm, so the watcher does not start the plan by its Waits for lines before that.
 * `list` is the group's loadSprints() list, for a caller that reads many plans (else it is read now).
 * Example: a plan with `- **Sprint**: lang-demo` while lang-demo is proposed (Kind branch) gives true.
 */
const sprintUnconfirmed = (group, text, list) => {
  const sp = parseSprintLine(text);
  return !!sp && (list || sprints.load(group)).some((x) => x.name === sp && x.sprint.status === 'proposed' && x.sprint.kind === 'long');
};
/** Tells if the go record `r` is the dash launch retry of the failed watcher start `rec` (D2). Example: `{ retry: rec.at }` → true. */
const goRetry = (rec, r) => rec?.state === 'failed' && typeof r?.retry === 'string' && r.retry === rec.at;
/**
 * Gives the go records of `proj` that the watcher has not started, for the checklist: `{ project, slug, at,
 * decisions, held }`. `held` is null when the plan starts at the next check, else why it does not.
 */
const goList = async (proj) => {
  const w = loadWatch(proj), recs = loadGo(proj), launched = w.launched || {}, stackWaits = w.stackWaits || {}, meta = loadMeta(proj), out = [];
  for (const [slug, r] of Object.entries(recs)) {
    const file = path.join(proj.plansDir, slug + '.md');
    if ((launched[slug] && !goRetry(launched[slug], r)) || !existsSync(file)) continue;
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    const st = meta[slug]?.status;
    // the owner's ⏸ Hold wins over every other reason: only ▶ Release lets the plan start
    const held = meta[slug]?.hold ? 'held by you'
      // the watcher starts no parent plan (notNow, #75): a go record of one never starts
      : hasMasterMarker(text) ? 'a parent plan: launch its child plans'
      : st === 'parked' || st === 'proposed' ? st
      // the watcher starts no plan with a run report or a worktree (notNow, canAutoLaunch)
      : existsSync(path.join(proj.autoRunsDir, slug + '.md')) || existsSync(worktreeOf(proj, slug)) ? 'has a run or a worktree'
      : parseWaitsFor(text) ? 'has Waits for lines'
        : ownerQuestions(text).length ? 'has questions for the owner'
        : poQuestions(text).length ? 'waits for the PO'
          : sprintHold(proj.group, text, proj.name) || sprints.mergeWait(proj.name, slug) || (await goContentHold(proj, file, r, { cached: true }))
            // a plan of dash launch --after: why the watcher does not start it on its parent yet (watch.json stackWaits)
            || (typeof stackWaits[slug] === 'string' ? stackWaits[slug] : null);
    out.push({ project: proj.name, slug, at: r.at || null, decisions: Array.isArray(r.decisions) ? r.decisions.map(String) : [], held,
      ...(typeof r.after === 'string' ? { after: r.after } : {}) });
  }
  return out;
};

/** Tells if the plan `slug` of `proj` has a validation round log (`<slug>-validation-round-<n>.md` in `validDir`). */
const hasRoundLog = (proj, slug) => {
  let logs = [];
  try { logs = readdirSync(proj.validDir); } catch {}
  return logs.some((n) => n.startsWith(slug + '-validation-round-') && /^\d+\.md$/.test(n.slice(slug.length + '-validation-round-'.length)));
};

/**
 * Pushes the one plan `slug` of `proj` for dash launch, as dash push does (conductorPush). Gives `{ ok: true }` when
 * origin has the plan after it, else `{ ok: false, output }` with the refusal (an error of a 4xx answer, or the
 * `output` of a refused push).
 */
const pushPlan = async (proj, slug) => {
  const r = await conductorPush({ project: proj.name, slugs: [slug] });
  if (r.code !== 200) return { ok: false, output: r.body.error };
  return r.body.ok ? { ok: true } : { ok: false, output: r.body.output };
};

/**
 * Writes a go record for the plan `b.slug` of the project `b.project` (POST /api/conductor/launch, D1–D5): the
 * watcher starts the plan at its next check, with all its guards. With `b.after` (a parent plan slug), the record
 * keeps it, and the watcher starts the plan on the parent's open PR branch or after the parent PR merges (goAfterCheck()). Refuses with the 400/404/409 answers of D2; a parent
 * plan (hasMasterMarker()) is always refused first with `409 a parent plan is never launched: launch its child plans` (#75).
 * A plan with `Waits for:` lines is accepted only when the watcher saw the same lines met (watch.json `met` and `waits`):
 * it gets the watcher's sprint rules (paused sprint, Sprint and Base lines), is pushed when origin does not have it, and
 * gets no go record, because the watcher starts it by its Waits for lines (#313). When its push fails while
 * origin/<base> has another version, the answer is 409 `the plan on origin/<base> differs and the push failed: …`.
 * A failed watcher start goes again only when the plan changed since (failedStartRetry(), D2): the go record gets
 * `retry` (the `at` of the failed start) and the answer `retry: true`. A success answer has `slotWhy` while a fresh gate check is closed (D3).
 * A plan that started before starts again through the launch line (answer `again: true`) when its worktree is gone and
 * restartHold() finds nothing against it; else 409 with the reason.
 * Returns `{ code, body }` of the HTTP answer; on success the body has the plan's decisions taken for the owner.
 */
const conductorLaunch = async (b) => {
  const no = (code, error) => ({ code, body: { error } });
  // why a start waits for a run slot now (D3): read before the git work, which can take longer than GATE_FRESH_MS
  const g = ctx.launchNow().lastGate(), slotWhy = g && Date.now() - g.at <= ctx.GATE_FRESH_MS ? gateText(g) : null;
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const slug = String(b.slug || '');
  const file = path.join(proj.plansDir, slug + '.md');
  if (!safeName(slug) || !existsSync(file)) return no(404, 'plan not found');
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return no(404, 'plan not found'); }
  if (hasMasterMarker(text)) return no(409, 'a parent plan is never launched: launch its child plans');
  // --after <parent-slug>: the watcher starts the plan on the parent's open PR branch (auto/<parent-slug>), or after its merge
  const after = b.after == null || b.after === '' ? null : String(b.after);
  if (after != null && (!safeName(after) || after === slug || after.includes('..'))) return no(400, 'bad after');
  // a plan with Waits for lines is accepted only when the watcher saw the same lines met: the watcher then starts it
  // by those lines, with no go record (#313)
  const conds = parseWaitsFor(text), w = loadWatch(proj);
  const metNow = !!conds && !!w.met?.[slug] && Array.isArray(w.waits?.[slug]) && sameConditions(w.waits[slug], conds)
    && w.waits[slug].every((x) => x && x.met === true);
  if (conds && after) return no(409, 'a plan with Waits for lines takes no --after: the watcher starts it by its lines');
  if (conds && w.launched?.[slug]?.state === 'failed') return no(409, 'the watcher start of this plan failed: change its Waits for lines (the watcher checks them again) or remove them and run dash launch again');
  if (conds && !metNow) return no(409, 'the plan waits for its Waits for lines: the watcher starts it when they are met');
  if (ownerQuestions(text).length) return no(409, 'the plan has questions for the owner');
  // a plan with questions for the PO waits for their answers (plan 4c-2 D6)
  const pq = poQuestions(text).length;
  if (pq) return no(409, 'the plan waits for the PO: ' + pq + (pq === 1 ? ' question' : ' questions'));
  if (conds) {
    // a met plan gets the sprint rules of the watcher's Waits-for start: a paused sprint, a proposed sprint with a
    // branch (Confirm makes the branch), and the Sprint and Base lines
    if (sprintPaused(proj.group, text)) return no(409, "the plan's sprint " + parseSprintLine(text) + ' is paused');
    if (sprintUnconfirmed(proj.group, text)) return no(409, "the plan's sprint " + parseSprintLine(text) + ' is proposed');
    const baseWhy = sprintBaseHold(proj.group, text);
    if (baseWhy) return no(409, baseWhy);
  } else {
    const sprintWhy = sprintHold(proj.group, text, proj.name);
    if (sprintWhy) return no(409, sprintWhy);
  }
  const st = loadMeta(proj)[slug]?.status;
  if (st === 'parked' || st === 'proposed') return no(409, 'the plan is ' + st);
  const launched = w.launched || {};
  const rel = path.relative(proj.root, file);
  // a failed start goes again only when the plan changed since (D2); a start that is pending or running needs nothing
  let retry = false;
  if (launched[slug]?.state === 'failed') {
    const c = launched[slug].hash == null ? await gitIn(proj.root, ['log', '-1', '--format=%ct', '--', rel]) : null;
    const commitAt = c?.ok && /^\d+$/.test(String(c.out || '').trim()) ? Number(String(c.out).trim()) * 1000 : null;
    retry = failedStartRetry({ rec: launched[slug], text, commitAt }).content;
    if (!retry) return no(409, 'the watcher start of this plan failed and the plan did not change since: fix the cause, change the plan, push it and run dash launch again');
  }
  if (existsSync(worktreeOf(proj, slug))) return no(409, 'the plan has a run already');
  if (launched[slug]?.state === 'pending') return no(409, 'the watcher started this plan already (pending)');
  // a plan that started before and whose worktree is gone starts again through the launch line, as with the owner's Launch
  let restart = null;
  if ((launched[slug] && !retry) || existsSync(path.join(proj.autoRunsDir, slug + '.md'))) {
    if (after) return no(409, 'a plan that started before takes no --after');
    if (await ctx.pipelineLive(proj, slug)) return no(409, 'the plan has a run already');
    const row = (await ctx.listPlans(proj)).find((p) => p.slug === slug) || null;
    await ctx.refreshPrList(proj);
    const list = ctx.prLists[proj.root];
    const why = restartHold({ row, slug, prs: list && !list.error ? list.allByBranch : null, waits: w.waits?.[slug], tries: triesOf(proj, slug) });
    if (why) return no(409, why);
    restart = { mode: row?.run?.mode || launched[slug]?.mode || 'pr' };
  }
  // a jump plan that the server wrote, unchanged, needs no validation log (plan 3e D6)
  if (!hasRoundLog(proj, slug) && !jumpPlanTrusted(proj, slug, text)) return no(409, 'validate the plan first');
  const base = pipelineBase(proj);
  await gitIn(proj.root, ['fetch', '-q', 'origin', base]);   // best effort: a failed fetch keeps the last known origin
  const local = await localBlob(proj, rel);
  if (!local) return no(404, 'plan not found');
  let pushWhy = null;
  if ((await goBlob(proj, rel)) !== local) {
    // the plan is not on origin or differs from it: push it, as dash push does
    const p = await pushPlan(proj, slug);
    if (!p.ok) pushWhy = p.output;
  }
  // a plan that is still not on origin waits for the owner's push: the watcher fetches origin and starts it then
  const waitsPush = (await goBlob(proj, rel)) !== local;
  const decisions = ownerDecisions(text);
  if (restart) {
    if (waitsPush) return no(409, 'the plan is not on origin/' + base + ': ' + (pushWhy || 'push it first'));
    // the awaits above can take seconds: a run or a try of another call wins
    if (existsSync(worktreeOf(proj, slug)) || ctx.launchNow().readQueue().some((q) => q.project === proj.name && q.slug === slug)) return no(409, 'the plan is in the launch line or runs already');
    const r = await ctx.launchNow().launchPlans(proj, [{ slug, mode: restart.mode }]);
    if (r.code !== 200) return no(r.code, r.body.error || r.body.output);
    addTry(proj, slug, RESTART);
    return { code: 200, body: { ok: true, queued: true, slug, decisions, again: true, ...(slotWhy ? { slotWhy } : {}) } };
  }
  if (conds) {
    // a met plan starts from its origin copy: an older version there, with a failed push, would run the old plan
    if (waitsPush && (await goBlob(proj, rel)) !== null) return no(409, 'the plan on origin/' + base + ' differs and the push failed: ' + (pushWhy || 'no reason'));
    // no go record: the watcher starts the plan by its Waits for lines (its push hold waits for a plan not on origin)
    return { code: 200, body: { ok: true, queued: true, slug, decisions, ...(slotWhy ? { slotWhy } : {}),
      ...(waitsPush ? { waitsForPush: true, why: pushWhy || 'origin/' + base + ' does not have the local plan' } : {}) } };
  }
  // the go files that the watcher will ignore: their plan started (not a retry of a failed start) or is gone
  const gos = loadGo(proj);
  for (const s of Object.keys(gos))
    if (s !== slug && ((launched[s] && !goRetry(launched[s], gos[s])) || !existsSync(path.join(proj.plansDir, s + '.md')))) dropGo(proj, s);
  saveGo(proj, slug, { at: new Date().toISOString(), blob: local, decisions, ...(waitsPush ? { push: true } : {}), ...(after ? { after } : {}), ...(retry ? { retry: launched[slug].at } : {}) });
  return { code: 200, body: { ok: true, queued: true, slug, decisions, ...(after ? { after } : {}), ...(retry ? { retry: true } : {}), ...(slotWhy ? { slotWhy } : {}),
    ...(waitsPush ? { waitsForPush: true, why: pushWhy || 'origin/' + base + ' does not have the local plan' } : {}) } };
};


  const routes = [
  // a lead chat slot of a project (`lead`, default slot 1): its state and its full last reply (dash lead)
  { method: 'GET', path: '/api/lead', handler: async ({ res, url, pname }) => {
    const ls = url.searchParams.get('lead');
    if (ls != null && !LEAD_SLUGS.includes(ls)) return json(res, 400, { error: 'bad lead' });
    const r = leadState(pname || '', ls == null ? LEAD_SLUG : ls);
    return r ? json(res, 200, r) : json(res, 400, { error: 'bad project' });
  } },
  // the conductor switch and its token limit: writes only conductor.json (docs/plans-dashboard.md, "The conductor")
  { method: 'POST', path: '/api/conductor', handler: async ({ res, b }) => {
    const group = String(b.group || '').toLowerCase();
    if (!ledger.groupChatProj(group)) return json(res, 400, { error: 'bad group' });
    const f = b.freshAtTokens;
    if (f !== undefined && conductorSettings({ freshAtTokens: f }).freshAtTokens !== f) return json(res, 400, { error: 'bad freshAtTokens' });
    // the validation rounds: an integer 1–4, or null (ask the owner); nothing is saved for a bad value (plan 3b D12)
    if (b.maxRounds !== undefined && b.maxRounds !== null && !validRounds(b.maxRounds)) return json(res, 400, { error: 'bad maxRounds' });
    // the GitHub Projects board of the group: `<owner>/<number>`, or null (no board) (plan 3c-2 D2)
    if (b.board !== undefined && b.board !== null && !validBoard(b.board)) return json(res, 400, { error: 'bad board' });
    if (b.leadAuto !== undefined && typeof b.leadAuto !== 'boolean') return json(res, 400, { error: 'bad leadAuto' });
    if (b.shadow !== undefined && b.shadow !== null && !SHADOW_ENGINES.includes(b.shadow)) return json(res, 400, { error: 'bad shadow' });
    const s = ledger.loadConductor(group);
    if (typeof b.on === 'boolean' && b.on !== s.on) { s.on = b.on; s.gen += 1; s.offAt = b.on ? null : Date.now(); }
    if (f !== undefined) s.freshAtTokens = f;
    if (b.maxRounds !== undefined) s.maxRounds = b.maxRounds;
    if (b.board !== undefined) s.board = b.board;
    const autoChanged = b.leadAuto !== undefined && b.leadAuto !== s.leadAuto;
    if (b.leadAuto !== undefined) s.leadAuto = b.leadAuto;
    if (b.shadow !== undefined) s.shadow = b.shadow;
    ledger.saveConductor(group, s);
    // the open lead chats of the group switch now: Auto when on, Ask before edits when off
    if (autoChanged) leadChatsSetMode(group, s.leadAuto ? 'auto' : 'default');
    return json(res, 200, { ok: true, conductor: { on: s.on, freshAtTokens: s.freshAtTokens, maxRounds: s.maxRounds, board: s.board, leadAuto: s.leadAuto, shadow: s.shadow } });
  } },
  // dash send: work for the lead chat of a project (plan 3b D8)
  { method: 'POST', path: '/api/lead/send', handler: async ({ res, b }) => {
    const r = await leadSend(b);
    return json(res, r.code, r.body);
  } },
  // dash launch: a go record that the watcher starts at its next check (plan 3b D1–D5)
  { method: 'POST', path: '/api/conductor/launch', handler: async ({ res, b }) => {
    const r = await conductorLaunch(b);
    return json(res, r.code, r.body);
  } },
  // dash ask: the conductor's one open message to the owner (plan 3b D11)
  { method: 'POST', path: '/api/conductor/ask', handler: async ({ res, b }) => {
    const r = conductorAsk(b);
    return json(res, r.code, r.body);
  } },
  ...shadow.routes,
  ];
  return { routes, shadow, groupTickets, ownsConductors, introHash, INTRO_CHANGED, conductorIntro, conductorDeliver, conductorAck, conductorSoon, NOT_OWNER, leadIntro, leadArgs, leadChatsSetMode, askFile, leadPendingAdd, leadFlushOne, leadFlush, leadPlanning, leadSend, leadState, conductorAsk, loadGo, saveGo, dropGo, goBlob, goSame, sprintHold, sprintBaseHold, sprintPaused, sprintUnconfirmed, goList, hasRoundLog, conductorLaunch };
}
