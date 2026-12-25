import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { envMs } from '../../core/env.mjs';
import { redactFull } from '../../core/watch.mjs';
import { failedStartRetry } from '../../core/failed-start.mjs';
import { getUpdates, answerButton, setButtons } from './telegram.mjs';
import { statusText } from './status-text.mjs';
import { clearTries } from '../../core/resume-blocked.mjs';
import { HELP_TEXT, THREAD_TTL_MS, botIdOf, cardButtons, findButton, useButton, cardForReply, parseUpdate, startOffset, withOffset, sameConfig as sameCfg } from './bot.mjs';

const OLD_BUTTON = 'This button was used or is too old.';
const LOST_LOCK = 'The dashboard lost the watcher lock.';
const CHAT_BUSY = 'The plan\'s chat is working: try again later.';
const HELD = 'Held by you: press ▶ Release first.';
const SETUP_CHANGED = 'The Telegram setup changed.';
const RESUME_FAILED ='The resume failed. See server.log.';
const LAUNCH_FAILED = 'The launch failed. See server.log.';
const ANSWER_FAILED = 'The answer failed. See server.log.';
const CHAT_GONE = 'The chat is gone.';
const FAILED_START = 'The watcher start of this plan failed and the plan did not change since: launch it in the dashboard.';
const PLAN_GONE = 'The plan is gone.';
// the time limit of one git read of the origin copy of a plan
const ORIGIN_READ_MS = 15000;

/**
 * The two-way part of the Telegram bot. Only the dashboard that holds the watcher lock reads the bot's updates
 * (getUpdates, long polling); the poll follows the lock and never takes it. Only the saved chat id counts.
 * - A button tap: Resume (resumeRun() of the launch feature, with the checks of ▶ Resume and of conductorResume():
 *   a finished run, the plan's chat, ⏸ Hold, the usage hold, and a `before()` inside the resume lock), Launch
 *   (launchPlans() of the launch feature with the project's default mode, after the start guards of launchBlock()),
 *   Allow or Deny (chatAnswer() of the chat feature, a one-time answer; the first tap uses both buttons) or Status (the
 *   status card of the card's group). A button acts once and does nothing after 7 days.
 * - A reply to a conductor card or a run card: an owner message to the group's conductor (chatMessage()); a run card
 *   puts `About the plan <project>/<slug>: ` in front. The conductor's next card within 24 hours is a reply in that thread.
 * - `/status <group>`: the short status card of statusText() (owner questions, running plans, queue, done, settings), with an Open link. Other text: the help.
 * The update offset is saved before an update is handled, so each update acts at most once. Every action and state
 * change after an await checks the lock and telegram.json again (the same bot and chat); a lost lock or a new setup
 * stops the batch. A reply to the owner's own update (a toast or a note) still goes out after a lost lock: no other
 * dashboard answers it. A note goes only to the chat of today's telegram.json. Every sent text goes through redactFull(); a log line holds a
 * fixed text and a redacted error, never an update text.
 * `deps`: `config()` (telegram.json), `ready(c)`, `sendCard(c, card, { replyTo, full })`, `loadBot()`, `saveBot(bot)`.
 * Gives `{ pollTick, pollOnce, threadFor, endThread, launchBlock }`.
 * Example: the owner taps Resume on the card of `shop-api/20261215-101010-0413-export` → resumeRun() starts the run, the
 * toast says `Resume started`, the card keeps only Status, and a note `Resume 0413-export: Resume started` replies to it.
 */
export function telegramBot(ctx, { config, ready, sendCard, loadBot, saveBot }) {
  let looping = false;
  const log = (what, e) => console.log('telegram: ' + what + ' (' + redactFull(String(e?.message || e)) + ')');
  // the fence of every action and state change after an await: this dashboard still holds the watcher lock, and
  // telegram.json still has the bot and the chat `c` that the update came from
  const fence = (c) => ctx.holdsLock() && sameCfg(c, config());
  // a note goes only to the chat of today's telegram.json (after a new setup, nothing more goes to the old chat)
  const note = async (c, text, replyTo) => (sameCfg(c, config()) ? sendCard(c, { text: redactFull(String(text)), kind: 'note' }, { replyTo, full: true }) : false);
  const groupsOf = () => [...new Set(ctx.allProjects().map((p) => p.group).filter(Boolean))].sort();
  const short = (slug) => String(slug).replace(/^\d{8}-\d{6}-/, '');

  /** Sends the status card of `group` as a reply to `replyTo`: the dash ledger lines with no ledger file, and Open. */
  const statusCard = async (c, group, replyTo) => {
    const d = await ctx.ledgerNow().ledgerState(group);
    if (!d) return note(c, 'No group ' + group + '.', replyTo);
    if (d.failed) return note(c, 'The state cannot be built now. See server.log.', replyTo);
    if (!fence(c)) return;
    const text = redactFull(statusText(JSON.parse(JSON.stringify(d))));
    return sendCard(c, { text, link: ctx.dashUrl() + '/open?checklist=' + encodeURIComponent(group), kind: 'status', group }, { replyTo, full: true });
  };

  /** Gives the refusal text of a resume of `card`, or null when it can go (the checks of ▶ Resume and conductorResume()). */
  const resumeBlock = (card) => {
    const proj = card.project ? ctx.projByName(card.project) : null;
    if (!proj || !proj.hasPipeline || !card.slug || !ctx.safeName(card.slug) || !existsSync(path.join(proj.plansDir, card.slug + '.md'))) return { text: 'The plan is gone.' };
    const run = ctx.pipelineRunInfo(proj, card.slug);
    if (!run) return { text: 'The plan has no run to resume.' };
    if (run.outcome === 'needs-you' && !String(run.status || '').startsWith('NEEDS DECISION')) return { text: 'The run is done: nothing to resume.' };
    const key = proj.name + '/' + card.slug;
    const working = () => { const ch = ctx.chats.get(key); return !!(ch && (ch.busy || ch.waits?.size || ch.bg?.size)) || !!ctx.parkedWorking(key); };
    // the checks that also run inside the resume lock (before())
    const again = () => {
      if (working()) return CHAT_BUSY;
      if (ctx.loadMeta(proj)[card.slug]?.hold) return HELD;
      const quota = ctx.launchNow()?.quotaHoldNow?.() ?? null;
      if (quota) return 'The Claude usage hold is on: ' + quota.reason + '.';
      return null;
    };
    const why = again();
    if (why) return { text: why };
    return { proj, again };
  };

  const onResume = async (c, p, card) => {
    const b = resumeBlock(card);
    let text;
    if (b.text) text = b.text;
    else {
      if (!fence(c)) return;
      const before = () => (!ctx.holdsLock() ? LOST_LOCK : !sameCfg(c, config()) ? SETUP_CHANGED : b.again());
      const r = await ctx.launchNow().resumeRun(b.proj, card.slug, undefined, before);
      if (r.ok) clearTries(b.proj, card.slug);   // the owner resumed it: the conductor can try again
      text = r.ok ? 'Resume started' : r.busy === 'pr-update' ? ctx.PR_UPDATE_BUSY.output : (ctx.launchNow().RESUME_BUSY[r.busy] || r.output);
    }
    text = redactFull(String(text));
    await answerButton(c, p.queryId, text);
    await note(c, 'Resume ' + short(card.slug) + ': ' + text, card.msg ?? p.msg);
  };

  /**
   * Gives `{ text }` (why the plan `slug` of the project `project` must not start from a Telegram Launch tap) or
   * `{ proj, again }` when it can start. The checks of a new start path of a group plan, in this order: the plan is gone,
   * a parent plan, no validation log (unless a trusted jump plan), Waits for lines, questions for the owner or the PO, a
   * run, ⏸ Hold, parked or proposed, a PR update, a working chat of the plan (only when the launch line is off: the
   * launcher ends the chat), already in the launch line or starting, a failed watcher start of a
   * plan that did not change since, a watcher start record, the sprint holds, the merge wait and the usage hold. Then one
   * read of the origin copy (`git show origin/<base>:<path>`, one fetch and a second read when the first fails): a copy
   * that cannot be read or differs from the local text, or has questions for the PO, refuses. `again()` gives the refusal
   * text of the synchronous checks, run once more just before the start, or null. `live` (optional) is checked after
   * each await: when it gives false (the lock or the setup changed, or the caller stopped waiting), the check stops with
   * `{ text, stale: true }` and starts no more git work.
   * Example: a plan with `hold: true` in plan-meta.json → `{ text: 'Held by you: press ▶ Release first.' }`.
   */
  const launchBlock = async (project, slug, live = () => true) => {
    const stale = { text: LOST_LOCK, stale: true };
    const proj = project ? ctx.projByName(project) : null;
    const file = proj && slug && ctx.safeName(slug) ? path.join(proj.plansDir, slug + '.md') : null;
    if (!proj || !proj.hasPipeline || !proj.group || !file || !existsSync(file)) return { text: PLAN_GONE };
    let text;
    try { text = readFileSync(file, 'utf8'); } catch { return { text: PLAN_GONE }; }
    if (ctx.hasMasterMarker(text)) return { text: 'A parent plan is never launched: launch its child plans.' };
    if (!ctx.conductorNow().hasRoundLog(proj, slug) && !ctx.jumpPlanTrusted(proj, slug, text)) return { text: 'Validate the plan first.' };
    if (ctx.parseWaitsFor(text)) return { text: 'The plan waits for its Waits for lines: the watcher starts it when they are met.' };
    if (ctx.ownerQuestions(text).length) return { text: 'The plan has questions for the owner.' };
    if (ctx.poQuestions(text).length) return { text: 'The plan waits for the PO.' };
    const rel = path.relative(proj.root, file);
    // the record of a failed watcher start that may go again (the plan changed since): only that record lets it start
    let retryRec = null;
    const sync = () => {
      let now;
      try { now = readFileSync(file, 'utf8'); } catch { return PLAN_GONE; }
      if (now !== text) return 'The plan changed: tap Launch on a new card.';
      if (existsSync(path.join(proj.autoRunsDir, slug + '.md')) || existsSync(ctx.worktreeOf(proj, slug))) return 'The plan has a run already.';
      const meta = ctx.loadMeta(proj)[slug] || {};
      if (meta.hold) return HELD;
      if (meta.status === 'parked' || meta.status === 'proposed') return 'The plan is ' + meta.status + '.';
      if (ctx.prUpdateHeld(proj, slug)) return ctx.PR_UPDATE_BUSY.output;
      // the launch line off: the start is at once, and the launcher ends the plan's chat (chatEnd()); the line waits for it
      if (!ctx.queueOn()) {
        const ch = ctx.chats.get(proj.name + '/' + slug);
        if ((ch && (ch.busy || ch.waits?.size || ch.bg?.size)) || ctx.parkedWorking(proj.name + '/' + slug)) return CHAT_BUSY;
      }
      const l = ctx.launchNow();
      if (l.launches.get(proj.name + '/' + slug)?.state === 'starting'
        || l.readQueue().some((q) => q.project === proj.name && q.slug === slug)) return 'The plan is already in the launch line or starting.';
      const rec = ctx.loadWatch(proj).launched?.[slug];
      // the failed record that may go again stays allowed only while it is the same record (the same `at`)
      if (rec && !(retryRec && rec.state === 'failed' && rec.at === retryRec.at)) {
        return rec.state === 'failed' ? FAILED_START : 'The watcher started this plan already (' + (rec.state || 'unknown') + ').';
      }
      const sprintWhy = ctx.conductorNow().sprintHold(proj.group, text, proj.name);
      if (sprintWhy) return 'Sprint hold: ' + sprintWhy + '.';
      const mergeWhy = ctx.sprintsNow().mergeWait(proj.name, slug);
      if (mergeWhy) return 'Merge wait: ' + mergeWhy + '.';
      const quota = l.quotaHoldNow?.() ?? null;
      if (quota) return 'The Claude usage hold is on: ' + quota.reason + '.';
      return null;
    };
    // a failed watcher start goes again only when the plan changed since (as conductorLaunch() reads it)
    const rec = ctx.loadWatch(proj).launched?.[slug];
    if (rec?.state === 'failed') {
      const cm = rec.hash == null ? await ctx.gitIn(proj.root, ['log', '-1', '--format=%ct', '--', rel]) : null;
      if (!live()) return stale;
      const commitAt = cm?.ok && /^\d+$/.test(String(cm.out || '').trim()) ? Number(String(cm.out).trim()) * 1000 : null;
      if (!failedStartRetry({ rec, text, commitAt }).content) return { text: FAILED_START };
      retryRec = rec;
    }
    const why = sync();
    if (why) return { text: why };
    // the origin copy: the run starts from it, so it must be the text that the owner sees, with no PO question
    const base = ctx.planBase(text) || ctx.pipelineBase(proj);
    const show = () => ctx.gitRaw(proj.root, ['show', 'origin/' + base + ':' + rel], ORIGIN_READ_MS);
    let r = await show();
    if (!live()) return stale;
    if (!r.ok) {
      await ctx.gitRaw(proj.root, ['fetch', '-q', 'origin', base], ORIGIN_READ_MS);
      if (!live()) return stale;
      r = await show();
      if (!live()) return stale;
    }
    if (!r.ok) return { text: 'The plan is not readable on origin/' + base + ': push it first, or try again.' };
    if (r.out !== text) return { text: 'The plan on origin/' + base + ' differs from your local copy: push it first.' };
    if (ctx.poQuestions(r.out).length) return { text: 'The plan waits for the PO.' };
    return { proj, again: sync };
  };

  // the project's default mode (the entry with default: true, else the first), as the page picks it for a plan with no run
  const defaultMode = (proj) => {
    const modes = ctx.pipelineModes(proj) || [];
    return (modes.find((m) => m && m.default) || modes[0] || {}).id;
  };

  const onLaunch = async (c, p, card, button) => {
    const b = await launchBlock(button.project, button.slug, () => fence(c));
    if (b.stale) return;
    let text;
    if (b.text) text = b.text;
    else {
      if (!fence(c)) return;
      // no await between the last check and the call
      const why = b.again();
      if (why) text = why;
      else {
        const r = await ctx.launchNow().launchPlans(b.proj, [{ slug: button.slug, mode: defaultMode(b.proj) }]);
        text = r.code === 200 ? (ctx.queueOn() ? 'Launch: in the launch line' : 'Launch: started') : (r.body?.output || r.body?.error || LAUNCH_FAILED);
      }
    }
    text = redactFull(String(text));
    await answerButton(c, p.queryId, text);
    await note(c, 'Launch ' + short(button.slug) + ': ' + text, card.msg ?? p.msg);
  };

  const onAnswer = async (c, p, card, allow) => {
    const proj = card.project && card.slug && card.ask ? ctx.projByName(card.project) : null;
    let text;
    if (!proj) text = CHAT_GONE;
    else {
      if (!fence(c)) return;
      const r = await ctx.chatAnswer(proj, card.slug, { id: card.ask, allow });
      text = r && r.ok ? (allow ? 'Allowed' : 'Denied') : String((r && r.output) || CHAT_GONE);
    }
    await answerButton(c, p.queryId, redactFull(text));
  };

  const onButton = async (c, p) => {
    const f = findButton(loadBot(), p.token, Date.now());
    if (!f) return answerButton(c, p.queryId, OLD_BUTTON);
    // the used mark: checked again on a fresh load and saved with no await in between
    if (!fence(c)) return;
    const fresh = loadBot();
    const now = Date.now();
    const g = findButton(fresh, p.token, now);
    if (!g) return answerButton(c, p.queryId, OLD_BUTTON);
    // a card with msg null (the lock moved during its send) gets the message id of the tap
    let after = useButton(fresh, p.token, p.msg);
    // Allow and Deny of an ask card act once together: the first tap uses both
    const answer = g.button.a === 'allow' || g.button.a === 'deny';
    if (answer) {
      after = { ...after, cards: after.cards.map((x) => ((x.buttons || []).some((y) => y.t === p.token)
        ? { ...x, buttons: x.buttons.map((y) => (y.a === 'allow' || y.a === 'deny' ? { ...y, used: true } : y)) } : x)) };
    }
    saveBot(after);
    const card = after.cards.find((x) => (x.buttons || []).some((y) => y.t === p.token));
    await setButtons(c, p.msg, cardButtons(card, now));
    if (!fence(c)) return;
    if (g.button.a === 'launch') {
      // a failed check or launch still answers the tap (the button is used: the dashboard's ▶ Launch stays)
      try { return await onLaunch(c, p, g.card, g.button); } catch (e) {
        log('launch failed', e);
        if (ctx.holdsLock()) await answerButton(c, p.queryId, LAUNCH_FAILED);
        return;
      }
    }
    if (answer) {
      try { return await onAnswer(c, p, g.card, g.button.a === 'allow'); } catch (e) {
        log('answer failed', e);
        if (ctx.holdsLock()) await answerButton(c, p.queryId, ANSWER_FAILED);
        return;
      }
    }
    if (g.button.a === 'resume') {
      // a failed check or resume still answers the tap (the button is used: the dashboard's ▶ Resume stays)
      try { return await onResume(c, p, g.card); } catch (e) {
        log('resume failed', e);
        if (ctx.holdsLock()) await answerButton(c, p.queryId, RESUME_FAILED);
        return;
      }
    }
    await answerButton(c, p.queryId, '');
    if (!fence(c)) return;
    if (!g.card.group) return note(c, HELP_TEXT, g.card.msg ?? p.msg);
    return statusCard(c, g.card.group, g.card.msg ?? p.msg);
  };

  const onReply = async (c, p) => {
    // a card with msg null (the lock moved during its send) is found by the button tokens of the replied message
    const card = cardForReply(loadBot(), p);
    if (!card || !card.group || card.kind === 'status' || card.kind === 'note' || !p.text.trim()) return note(c, HELP_TEXT, p.msg);
    // a run card of an old held entry has no slug: it names only the project
    const about = card.slug ? 'About the plan ' + card.project + '/' + card.slug : 'About the project ' + card.project;
    const text = card.kind === 'run' ? about + ': ' + p.text : p.text;
    const cn = ctx.conductorNow();
    if (!cn.ownsConductors()) return note(c, cn.NOT_OWNER, p.msg);
    const gp = ctx.ledgerNow().groupChatProj(card.group);
    if (!gp) return note(c, 'No group ' + card.group + '.', p.msg);
    if (!fence(c)) return;
    const r = await ctx.chatMessage(gp, ctx.CONDUCTOR_SLUG, { text });
    if (!r || !r.ok) return note(c, String((r && r.output) || 'The conductor did not take the message.'), p.msg);
    if (!fence(c)) return;
    const bot = loadBot();
    saveBot({ ...bot, threads: { ...bot.threads, [card.group]: { msg: p.msg, at: Date.now() } } });
    return note(c, 'Sent to the ' + card.group + ' conductor.', p.msg);
  };

  const onCommand = async (c, p) => {
    if (p.name !== 'status') return note(c, HELP_TEXT, p.msg);
    const groups = groupsOf();
    const arg = p.arg.toLowerCase();
    if (!arg) {
      if (!groups.length) return note(c, 'No project has a group.', p.msg);
      if (groups.length > 1) return note(c, 'Send /status <group>. Groups: ' + groups.join(', ') + '.', p.msg);
      return statusCard(c, groups[0], p.msg);
    }
    if (!groups.includes(arg)) return note(c, 'No group ' + arg + '. Groups: ' + (groups.join(', ') || 'none') + '.', p.msg);
    return statusCard(c, arg, p.msg);
  };

  const handle = async (c, u) => {
    const p = parseUpdate(u, c.chatId);
    if (!p) return;
    if (p.kind === 'other') return answerButton(c, p.queryId, OLD_BUTTON);
    if (p.kind === 'button') return onButton(c, p);
    if (p.kind === 'reply') return onReply(c, p);
    if (p.kind === 'command') return onCommand(c, p);
    return note(c, HELP_TEXT, p.msg);
  };

  /**
   * Reads one batch of updates and handles them in order. Gives `{ wait }` (ms before the next read) and `count`.
   * It reads nothing when Telegram is not set up or this dashboard does not hold the watcher lock.
   */
  const pollOnce = async () => {
    const c = config();
    if (!ready(c) || !ctx.holdsLock()) return { wait: 0 };
    const id = botIdOf(c.token);
    const waitS = Math.floor(envMs('DASH_TELEGRAM_POLL_MS', 50000, 50000) / 1000);
    const r = await getUpdates(c, startOffset(loadBot(), id, Date.now()), { waitS });
    if (!r.ok) return { wait: [401, 403, 404].includes(r.status) ? 300000 : r.status === 409 ? 30000 : 5000 };
    // the lock moved, or the owner ran the setup again during the read: the new state reads these updates (3A)
    if (!ctx.holdsLock() || !sameCfg(c, config())) return { wait: 0, count: 0 };
    let count = 0;
    for (const u of [...r.updates].filter((x) => x && Number.isInteger(x.update_id)).sort((a, b) => a.update_id - b.update_id)) {
      // the lock moved, or the owner ran the setup again during the last update: stop the batch
      if (!fence(c)) break;
      const bot = loadBot();
      if (u.update_id < startOffset(bot, id, Date.now())) continue;
      saveBot(withOffset(bot, id, u.update_id + 1, Date.now()));
      count++;
      try { await handle(c, u); } catch (e) { log('update failed', e); }
    }
    return { wait: 0, count };
  };

  /** Starts the poll loop when Telegram is ready, this dashboard holds the lock and no loop runs. Never rejects. */
  const pollTick = () => {
    if (looping || !ready(config()) || !ctx.holdsLock()) return;
    looping = true;
    (async () => {
      try {
        while (ready(config()) && ctx.holdsLock()) {
          const t0 = Date.now();
          let r;
          try { r = await pollOnce(); } catch (e) { log('poll failed', e); r = { wait: 5000 }; }
          let wait = r.wait || 0;
          // no fast loop when Telegram answers at once with nothing
          if (Date.now() - t0 < 1000 && !r.count) wait += 1000;
          if (wait) await new Promise((res) => setTimeout(res, wait));
        }
      } finally { looping = false; }
    })().catch((e) => log('poll stopped', e));
  };

  /** Gives the message id of the owner's last reply to the conductor of `group` when it is THREAD_TTL_MS young, else null. */
  const threadFor = (group) => {
    const t = loadBot().threads[group];
    return t && Date.now() - t.at < THREAD_TTL_MS ? t.msg : null;
  };

  /**
   * Ends the thread of `group` when it is still the reply `msg` (a newer reply keeps its thread) and telegram.json still
   * has the bot and chat of the config `c` that sent the card (a thread of a new setup stays).
   */
  const endThread = (c, group, msg) => {
    if (!fence(c)) return;
    const bot = loadBot();
    if (!bot.threads[group] || bot.threads[group].msg !== msg) return;
    const threads = { ...bot.threads };
    delete threads[group];
    saveBot({ ...bot, threads });
  };

  return { pollTick, pollOnce, threadFor, endThread, launchBlock };
}
