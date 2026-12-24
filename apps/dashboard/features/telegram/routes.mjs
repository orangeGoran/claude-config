import path from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { envMs } from '../../core/env.mjs';
import { runningCount, redact, redactFull } from '../../core/watch.mjs';
import { loadTelegram, telegramFile, sendTelegram, sendTelegramMsg, cardHtml, cardPlain } from './telegram.mjs';
import { readRules, checkRule, sameRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText } from './rules.mjs';
import { BOT_FILE, readBot, addCard, cardButtons, forBot, botIdOf, sameConfig, askShown } from './bot.mjs';
import { telegramBot } from './poll.mjs';

export const TELEGRAM_NEEDS = ['CENTRAL', 'json', 'loadJson', 'writeJsonFile', 'mutedNow', 'listPlans', 'STALE_RUN_MS', 'usageNow', 'sprintsNow', 'dashUrl', 'selQuery', 'ledgerNow',
  'holdsLock', 'launchNow', 'chatMessage', 'conductorNow', 'projByName', 'allProjects', 'safeName', 'PR_UPDATE_BUSY', 'ledgerText', 'CONDUCTOR_SLUG', 'pipelineRunInfo', 'chats', 'parkedWorking', 'loadMeta',
  'ASK_BUTTONS', 'pipelineModes', 'hasMasterMarker', 'parseWaitsFor', 'ownerQuestions', 'poQuestions', 'worktreeOf', 'prUpdateHeld', 'chatNow', 'queueOn', 'loadWatch',
  'gitRaw', 'gitIn', 'jumpPlanTrusted', 'planBase', 'pipelineBase', 'chatAnswer'];
const TEXT_MAX = 1000;
// a plan slug in a conductor card text: date, time and a kebab name (a longer file name gives a longer slug)
const SLUG_RX = /(?<![\w-])\d{8}-\d{6}-[a-z0-9]+(?:-[a-z0-9]+)*/g;
// the most slugs of a conductor card that are checked, and the most Launch buttons of one card
const LAUNCH_CHECKED = 5;
const LAUNCH_MAX = 3;
// the request ids of a chat whose ask card went out (the last ones only)
const TG_ASKED_KEPT = 20;
// the most run cards that wait for a conductor message; a new one sends the oldest at once
const HELD_MAX = 20;
// a `sending` mark of a held card this young belongs to a conductor card on its way
const SENDING_MS = 60000;

/**
 * The Telegram feature: messages to the owner for the rules the owner set (features/telegram/rules.mjs), and the
 * two-way bot (features/telegram/poll.mjs): while this dashboard holds the watcher lock, it reads the bot's updates
 * (long polling) — the Resume and Status buttons of a card, a reply to a conductor card or a run card (an owner message
 * to the group's conductor; the conductor's next card is a reply in that thread), and `/status <group>`. The sent cards,
 * their buttons, the update offset and the threads are in telegram-bot.json (bot.mjs).
 * Each message is a card (cardHtml() of telegram.mjs): a bold title, bold labels, and an Open link — a run card links to
 * its plan (`<dashUrl>/open?sel=…`), a PR card to its PR, a conductor card to the group's checklist (`/open?checklist=<group>`). /open hands the link to Shipyard when this Mac has it.
 * Quota and idle cards have no link. Each card text is redacted (redactFull()) before it is saved or sent.
 * The hold: a run card (failed or blocked) of a group whose conductor is on and live, while the conductor-asks rule is
 * active, waits in `state.held` (at most HELD_MAX) for the conductor's message. The next conductor message of the group
 * ends the hold (the conductor card is sent, the run card is not); a refused conductor card sends the run cards at once.
 * onTick() sends a held card after DASH_TELEGRAM_HOLD_MS (default 10 minutes), or when conductor-asks is off or the
 * conductor is not live any more. A muted project sends no run card.
 * A conductor card gets a Launch button for each plan it names that may start (launchActs(), at most 3), and a chat
 * permission ask gets its own card (onAsk()) with Allow and Deny when the whole input shows unchanged.
 * Gives `{ routes, onEvents, onTick, onConductorAsk, onAsk, onWorker, pollOnce, pollTick }` (pollOnce and pollTick for the tests):
 * - GET /api/notify: `{ ready, chatId, short, rules: [{ …rule, line }] }`; `ready` is true when telegram.json has a token
 *   and a chat id. The token never leaves the server.
 * - POST /api/notify: `{ action: 'add', rule }` (an equal rule gives the one that exists, `existing: true`),
 *   `{ action: 'update', id, rule }`, `{ action: 'pause', id, off }` (a paused rule sends nothing), `{ action: 'remove', id }`, `{ action: 'settings', short }` or
 *   `{ action: 'send', text }`. With `by` (a conductor's group), update and remove refuse a rule of another owner (409).
 * - `onEvents(proj, events)`: the watcher events of a project (plan-done, run-failed). addEvents() calls it.
 * - `onTick(projects)`: starts the bot's poll loop when it does not run, then the release of the held cards that are
 *   due, then the quota thresholds and the idle rule, once per watcher tick.
 * - `onConductorAsk(group, text, { open })`: a conductor message to the owner (conductor-asks). With `open` (the
 *   conductor changed its open message) it sends a card only when the card ends a hold. Gives a promise that never rejects.
 * Each step saves the rules file before it sends, so a crash loses a message and never repeats one.
 */
export function telegramRoutes(ctx) {
  const rulesFile = () => path.join(ctx.CENTRAL, 'telegram-rules.json');
  const config = () => loadTelegram(telegramFile(ctx.CENTRAL));
  const ready = (c) => !!(c && c.chatId != null);
  const load = () => readRules(ctx.loadJson(rulesFile(), null));
  const save = (rules, state) => ctx.writeJsonFile(rulesFile(), { rules, state });
  const botFile = () => path.join(ctx.CENTRAL, BOT_FILE);
  // the store as it belongs to today's bot and chat (forBot()): records of another bot or chat never match
  const loadBot = () => {
    const raw = readBot(ctx.loadJson(botFile(), null));
    const c = config();
    return c && c.token && c.chatId != null ? forBot(raw, botIdOf(c.token), String(c.chatId)) : raw;
  };
  const saveBot = (bot) => ctx.writeJsonFile(botFile(), bot);
  const recordFailed = (e) => console.log('telegram: card record failed (' + redactFull(String(e?.message || e)) + ')');

  /**
   * Sends one card and records it in telegram-bot.json (only the lock holder writes the file). A `run` card of a
   * pipeline plan gets Resume, a `run` or `conductor` card of a group gets Status; buttons only in the dashboard that
   * holds the watcher lock (only it reads the taps). A card with buttons is recorded before the send (`msg: null`), so a
   * fast tap finds its button; after the answer its `msg` is set, or the record is removed when the send failed. A new
   * setup during the send (another bot or chat in telegram.json) writes nothing.
   * A card with its own `acts` (a list of `{ a, project?, slug? }`: a conductor card with Launch buttons, an ask card
   * with Allow and Deny) gets exactly those buttons, also only in the lock holder; a button keeps its `project` and `slug`,
   * an `ask` card record keeps its request id (`ask`).
   * A card with no `kind` is a `note`. Short mode (telegram.json `short`) sends only the first line and the link, unless
   * `full`. `replyTo` makes the card a reply. Gives the `ok` of the send; it never rejects.
   */
  const sendCard = async (c, card, { replyTo, full = false } = {}) => {
    const kind = card.kind || 'note';
    const lock = ctx.holdsLock();
    let acts = [];
    if (lock && Array.isArray(card.acts)) acts = card.acts;
    else {
      if (lock && kind === 'run' && card.slug && ctx.projByName(card.project)?.hasPipeline) acts.push({ a: 'resume' });
      if (lock && (kind === 'run' || kind === 'conductor') && card.group) acts.push({ a: 'status' });
    }
    const at = Date.now();
    const rec = { msg: null, at, kind, group: card.group || null, project: card.project || null, slug: card.slug || null,
      ...(kind === 'ask' ? { ask: card.ask || null } : {}),
      buttons: acts.map((x) => ({ t: randomBytes(6).toString('hex'), a: x.a,
        ...(x.project != null ? { project: x.project } : {}), ...(x.slug != null ? { slug: x.slug } : {}) })) };
    if (rec.buttons.length) { try { saveBot(addCard(loadBot(), rec)); } catch (e) { recordFailed(e); } }
    const short = !full && c.short;
    const r = await sendTelegramMsg(c, cardPlain(card, { short }), { html: cardHtml(card, { short }), buttons: cardButtons(rec, at), replyTo });
    try {
      // only the lock holder writes, and only while telegram.json still has the bot and chat of this send
      if (ctx.holdsLock() && sameConfig(c, config())) {
        const store = loadBot();
        if (rec.buttons.length) {
          const t = rec.buttons[0].t;
          const has = (x) => (x.buttons || []).some((b) => b.t === t);
          if (!r.ok) saveBot({ ...store, cards: store.cards.filter((x) => !has(x)) });
          else if (r.messageId != null) saveBot({ ...store, cards: store.cards.map((x) => (has(x) ? { ...x, msg: r.messageId } : x)) });
        } else if (r.ok && r.messageId != null) saveBot(addCard(store, { ...rec, msg: r.messageId }));
      }
    } catch (e) { recordFailed(e); }
    return r.ok;
  };
  // a string item is a card with no link (the quota and idle texts)
  const send = (c, cards) => { for (const item of cards) sendCard(c, typeof item === 'string' ? { text: item } : item); };
  const bot = telegramBot(ctx, { config, ready, sendCard, loadBot, saveBot });

  const holdMs = () => envMs('DASH_TELEGRAM_HOLD_MS', 10 * 60000, 24 * 3600000);
  const asksOn = (rules) => rules.some((r) => r.kind === 'conductor-asks' && !r.off);
  const conductorLive = (group) => {
    try { const c = ctx.ledgerNow().groupChats(group).conductor; return !!(c && c.on && c.live); } catch { return false; }
  };
  const heldOf = (state) => (Array.isArray(state.held) ? state.held : []);
  const marked = (e, now) => e.sending != null && now - e.sending < SENDING_MS;
  // the run cards of held entries, without the cards of a project that is muted now
  // (an entry with no slug, written before the two-way bot, gets no Resume button)
  const runCards = (entries) => entries.filter((e) => !ctx.mutedNow(e.project)).map((e) => ({ text: e.text, link: e.link, run: true,
    kind: 'run', project: e.project, group: e.group || null, slug: e.slug || null }));

  /** Gives the slugs of the open plans of `proj` that wait for `slug`, and the active sprint of its plan. */
  const urgencyOf = (proj, slug) => {
    const dir = path.join(proj.root, '.plans');
    let names = [];
    try { names = readdirSync(dir).filter((n) => n.endsWith('.md')); } catch {}
    const read = (n) => { try { return readFileSync(path.join(dir, n), 'utf8'); } catch { return ''; } };
    const waiting = [];
    for (const n of names) {
      const other = n.slice(0, -3);
      if (other === slug) continue;
      const line = (read(n).match(/^- \*\*Waits for\*\*:(.*)$/m) || [])[1] || '';
      if (line.includes(slug) || line.includes(slug.replace(/^\d{8}-\d{6}-/, ''))) waiting.push(other.replace(/^\d{8}-\d{6}-/, ''));
    }
    let sprint = null;
    const own = (read(slug + '.md').match(/^- \*\*Sprint\*\*:\s*(\S+)/m) || [])[1];
    if (own && proj.group) {
      try { if (ctx.sprintsNow().active(proj.group).some((s) => s.name === own)) sprint = own; } catch {}
    }
    return urgencyLine({ waiting, sprint });
  };

  const onEvents = (proj, events) => {
    const c = config();
    if (!ready(c) || !events.length) return;
    const { rules, state } = load();
    // a paused rule (off) sends nothing and keeps its place; the done marks of the active rules come back in place
    const r = eventTexts(rules.filter((x) => !x.off), proj, events, { urgency: (slug) => urgencyOf(proj, slug),
      link: (slug) => ctx.dashUrl() + '/open' + ctx.selQuery(proj, slug) });
    const after = new Map(r.rules.map((x) => [x.id, x]));
    const merged = rules.filter((x) => x.off || after.has(x.id)).map((x) => (x.off ? x : after.get(x.id)));
    // a muted project sends no run card (failed or blocked); its plan-done rules still count (the owner named those plans)
    const muted = ctx.mutedNow(proj.name);
    const cards = r.cards.filter((k) => !(muted && k.run)).map((k) => ({ ...k, text: redactFull(k.text),
      ...(k.run ? { kind: 'run', project: proj.name, group: proj.group || null } : {}) }));
    // a run card of a group with a live conductor waits for the conductor's message (onConductorAsk(), onTick())
    const hold = !!proj.group && asksOn(rules) && conductorLive(proj.group);
    const now = Date.now(), out = [];
    let held = heldOf(state), holds = false;
    for (const k of cards) {
      if (!k.run || !hold) { out.push(k); continue; }
      held = [...held, { id: randomUUID(), at: now, project: proj.name, group: proj.group, slug: k.slug, text: k.text, link: k.link }];
      holds = true;
      if (held.length <= HELD_MAX) continue;
      // the list is full: the oldest entry with no fresh sending mark goes out at once, so no card is lost
      const i = held.findIndex((e) => !marked(e, now));
      if (i < 0) continue;
      const [old] = held.splice(i, 1);
      out.push(...runCards([old]));
    }
    if (r.changed || holds) save(merged, holds ? { ...state, held } : state);
    send(c, out);
  };

  const onTick = async (projects) => {
    // the bot reads updates only in the dashboard that holds the watcher lock; the loop runs on its own
    try { bot.pollTick(); } catch (e) { console.log('telegram: poll (' + redactFull(String(e?.message || e)) + ')'); }
    const c = config();
    if (!ready(c)) return;
    {
      // (a) the held cards that are due: their hold time is over, conductor-asks is off, or the conductor is not live
      const { rules, state } = load();
      const held = heldOf(state);
      if (held.length) {
        const now = Date.now(), hm = holdMs(), asks = asksOn(rules);
        const live = new Map();
        const isLive = (g) => { if (!live.has(g)) live.set(g, conductorLive(g)); return live.get(g); };
        const due = held.filter((e) => !marked(e, now) && (now - e.at >= hm || !asks || !isLive(e.group)));
        if (due.length) {
          const ids = new Set(due.map((e) => e.id));
          save(rules, { ...state, held: held.filter((e) => !ids.has(e.id)) });
          send(c, runCards(due));
        }
      }
    }
    // (b) the quota thresholds and the idle rule
    const all = load();
    const { state } = all;
    const rules = all.rules.filter((x) => !x.off);
    const texts = [];
    const next = {};
    if (rules.some((r) => r.kind === 'quota')) {
      const u = ctx.usageNow();
      let claude = [], codex = [];
      try { claude = u.usageClaude().windows || []; } catch {}
      try { codex = u.usageCodex().windows || []; } catch {}
      const q = quotaTexts(rules, { claude, codex }, state.quota);
      next.quota = q.state;
      texts.push(...q.texts);
    }
    if (rules.some((r) => r.kind === 'idle')) {
      let running = 0;
      for (const p of projects) {
        try { running += runningCount((await ctx.listPlans(p)).filter((x) => !x.archived), Date.now(), ctx.STALE_RUN_MS); } catch { running++; }
      }
      const i = idleText(rules, running, state.idle);
      next.idle = i.state;
      if (i.text) texts.push(i.text);
    }
    // (c) a fresh read: a rule or a held card that changed during the await stays; only quota and idle change
    if (Object.keys(next).some((k) => JSON.stringify(next[k]) !== JSON.stringify(state[k]))) {
      const cur = load();
      save(cur.rules, { ...cur.state, ...next });
    }
    send(c, texts);
  };

  /**
   * Gives the Launch acts of a conductor card of `group` whose text is `cardText`: one `{ a: 'launch', project, slug }`
   * for each plan slug that the card shows (cardPlain() with the short mode and the text cut of `c`; a slug cut by `…`
   * does not count), that exactly one pipeline project of the group has as a plan file, and that launchBlock() lets
   * start. At most LAUNCH_CHECKED slugs are checked, in text order, and at most LAUNCH_MAX acts come back; a check that
   * throws drops only its slug, and the scan stops after DASH_TELEGRAM_SCAN_MS (default 20 s). Gives [] when this
   * dashboard does not hold the watcher lock, or the lock or telegram.json changed during the scan.
   * Example: the text "20261220-101010-0420-refunds is READY. Launch it?" → `[{ a: 'launch', project: 'shop-api', slug: '20261220-101010-0420-refunds' }]`.
   */
  const launchActs = async (c, group, cardText) => {
    if (!ctx.holdsLock()) return [];
    const shown = cardPlain({ text: cardText }, { short: !!c.short });
    const projs = ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);
    const found = [];
    for (const m of shown.matchAll(SLUG_RX)) {
      if (found.length >= LAUNCH_CHECKED) break;
      const slug = m[0];
      if (shown.startsWith('…', m.index + slug.length) || found.some((x) => x.slug === slug)) continue;
      const owners = projs.filter((p) => { try { return existsSync(path.join(p.plansDir, slug + '.md')); } catch { return false; } });
      if (owners.length === 1) found.push({ project: owners[0].name, slug });
    }
    if (!found.length) return [];
    const acts = [];
    let timer, over = false;
    // a plain object marks the time limit (a promise resolved with itself would reject, and the loop would go on)
    const LATE = {};
    const late = new Promise((res) => { timer = setTimeout(() => res(LATE), envMs('DASH_TELEGRAM_SCAN_MS', 20000, 120000)); });
    // a check still running after the scan ends (time limit) or after the lock or the setup changed starts no more git work
    const live = () => !over && ctx.holdsLock() && sameConfig(c, config());
    try {
      for (const x of found) {
        if (acts.length >= LAUNCH_MAX) break;
        let b;
        try { b = await Promise.race([bot.launchBlock(x.project, x.slug, live), late]); } catch { continue; }
        if (b === LATE || b?.stale) break;
        if (b && !b.text) acts.push({ a: 'launch', project: x.project, slug: x.slug });
      }
    } finally { over = true; clearTimeout(timer); }
    return ctx.holdsLock() && sameConfig(c, config()) ? acts : [];
  };

  // the last conductor card of each group that is before its send: a card claims and sends only after the card before
  // it, so a slow Launch scan does not change the order of the conductor's messages
  const askTurns = new Map();
  const onConductorAsk = async (group, text, { open = false } = {}) => {
    const prev = askTurns.get(group);
    let turnDone;
    const turn = new Promise((r) => { turnDone = r; });
    askTurns.set(group, turn);
    // a turn ends only after the turn before it (also on an early return), and leaves the map only when it ended, so a
    // later card always waits for every card before it
    const endTurn = () => { if (prev) prev.then(turnDone); else turnDone(); };
    turn.then(() => { if (askTurns.get(group) === turn) askTurns.delete(group); });
    try {
      let c = config();
      if (!ready(c)) return;
      const cardText = group + ' · the conductor asks you\n' + redactFull(String(text));
      // no scan (git reads) for a card that is not sent: conductor-asks off, or an open message that ends no hold.
      // Part 1 checks both again after the scan.
      const pre = load();
      if (!asksOn(pre.rules)) return;
      if (open && !heldOf(pre.state).some((e) => e.group === group && !marked(e, Date.now()))) return;
      // the Launch buttons: checked before part 1, so the claim below has no await between its load and its save
      let launch = [];
      try { launch = await launchActs(c, group, cardText); } catch (e) { console.log('telegram: launch scan failed (' + redactFull(String(e?.message || e)) + ')'); }
      // the card before this one (of the same group) claims and starts its send first
      if (prev) await prev;
      // part 1: claim the held cards of the group (no await between the load and the save). The setup can have changed
      // during the scan: the card and the held cards go to the chat of the current telegram.json (launchActs() then gave []).
      const scanned = c;
      c = config();
      if (!ready(c)) return;
      // the buttons were found for the text that the scan's setup shows: a new setup or short mode drops them
      if (!sameConfig(scanned, c) || !!scanned.short !== !!c.short || !ctx.holdsLock()) launch = [];
      const { rules, state } = load();
      // conductor-asks off: nothing is sent, and the held cards go out at the next tick
      if (!asksOn(rules)) return;
      const now = Date.now();
      const held = heldOf(state);
      const claimed = new Set(held.filter((e) => e.group === group && !marked(e, now)).map((e) => e.id));
      if (claimed.size) save(rules, { ...state, held: held.map((e) => (claimed.has(e.id) ? { ...e, sending: now } : e)) });
      // a changed open message sends a card only when it ends a hold
      if (open && !claimed.size) return;
      // part 2: the conductor card, as a reply in the thread of the owner's last reply to this conductor
      const to = bot.threadFor(group);
      const sending = sendCard(c, { text: cardText, link: ctx.dashUrl() + '/open?checklist=' + encodeURIComponent(group), kind: 'conductor', group,
        ...(launch.length ? { acts: [...launch, { a: 'status' }] } : {}) }, { replyTo: to ?? undefined });
      // the send started: the next card of the group may go on
      endTurn();
      const ok = await sending;
      // the next card starts a new thread, also after a failed send
      if (to != null) bot.endThread(c, group, to);
      if (!claimed.size) return;
      // part 3: only the claimed entries that still carry this call's mark (a tick can have released a stale one)
      const cur = load();
      const curHeld = heldOf(cur.state);
      const found = curHeld.filter((e) => claimed.has(e.id) && e.sending === now);
      if (!found.length) return;
      const ids = new Set(found.map((e) => e.id));
      save(cur.rules, { ...cur.state, held: curHeld.filter((e) => !ids.has(e.id)) });
      // a refused conductor card: the run cards go out at once
      if (!ok) send(c, runCards(found));
    } catch (e) { console.log('telegram: conductor card failed (' + redact(String(e?.message || e)) + ')'); } finally { endTurn(); }
  };

  /**
   * Sends the Telegram card of a chat permission ask (`id`: the request id, `request`: `{ tool_name, input }`), once per
   * id (the chat file's `tgAsked`, saved before the send). Only the dashboard that holds the watcher lock and owns the
   * chat sends it, only when Telegram is set up, and not for a conductor chat, a lead chat, the chat for all groups or a muted project. No rule
   * is needed. The card shows the title, the tool and the Open link; askShown() adds the whole input as a code block and
   * the buttons Allow and Deny only for an ASK_BUTTONS tool whose input shows in full and unchanged. It never throws.
   * Example: shop-api's plan chat asks to run `npm test` → "shop-api · 0420-refunds asks for permission", "Tool: Bash",
   * the block `command:` / `npm test`, Open, Allow and Deny.
   */
  const onAsk = async (ch, id, request) => {
    try {
      const c = config();
      const proj = ch?.proj;
      if (!ready(c) || !ctx.holdsLock() || !proj || proj.isGroup || proj.isLead || proj.isAll || ctx.mutedNow(proj.name) || id == null || id === '') return;
      const slug = ch.slug;
      // once per id, also across a restart: saved before the send, with no await between the load and the save
      const a = ctx.chatNow().loadChat(proj, slug);
      const asked = Array.isArray(a.tgAsked) ? a.tgAsked : [];
      if (asked.includes(id)) return;
      ctx.chatNow().saveChat(proj, slug, { ...a, tgAsked: [...asked, id].slice(-TG_ASKED_KEPT) });
      const title = proj.name + ' · ' + String(slug).replace(/^\d{8}-\d{6}-/, '') + ' asks for permission';
      const link = ctx.dashUrl() + '/open' + ctx.selQuery(proj, slug);
      const s = askShown(request, id, { tools: ctx.ASK_BUTTONS, title, link });
      await sendCard(c, { text: s.text, ...(s.ok ? { code: s.code } : {}), link, kind: 'ask', project: proj.name, slug,
        ask: s.ok ? id : null, acts: s.ok ? [{ a: 'allow' }, { a: 'deny' }] : [] }, { full: true });
    } catch (e) { console.log('telegram: ask card failed (' + redactFull(String(e?.message || e)) + ')'); }
  };

  /**
   * Sends the card `text` about a test worker that needs the owner, or that is OK again (features/test-workers/health.mjs,
   * which calls it once per problem). No rule is needed. It never throws.
   */
  const onWorker = async (text) => {
    try {
      const c = config();
      if (ready(c)) await sendCard(c, { text: redactFull(String(text)) }, { full: true });
    } catch (e) { console.log('telegram: worker card failed (' + redactFull(String(e?.message || e)) + ')'); }
  };

  const view = () => {
    const { rules } = load();
    const c = config();
    return { ready: ready(c), chatId: c ? c.chatId : null, short: !!(c && c.short), rules: rules.map((r) => ({ ...r, line: ruleLine(r) })) };
  };
  // a conductor (b.by) changes only its own rules; the page and the owner's dash calls send no by
  const notOwn = (rule, b) => b.by != null && String(b.by).toLowerCase() !== (rule.by || 'you');
  const ownerRefusal = (rule) => ({ ok: false, output: 'rule ' + rule.id + ' belongs to ' + (rule.by || 'you') + ': ask the owner' });

  const routes = [
    { method: 'GET', path: '/api/notify', handler: async ({ res }) => ctx.json(res, 200, view()) },
    { method: 'POST', path: '/api/notify', handler: async ({ res, b }) => {
      const { rules, state } = load();
      if (b.action === 'add') {
        const r = checkRule(b.rule);
        if (r.error) return ctx.json(res, 400, { error: r.error });
        // two conductors that ask for the same thing get one rule, so the owner gets one message
        const same = rules.find((x) => sameRule(x, r.rule));
        if (same) return ctx.json(res, 200, { ok: true, existing: true, line: ruleLine(same) });
        const rule = { id: nextId(rules), ...r.rule };
        save([...rules, rule], state);
        return ctx.json(res, 200, { ok: true, line: ruleLine(rule) });
      }
      const old = rules.find((r) => r.id === b.id);
      if (b.action === 'update' || b.action === 'remove' || b.action === 'pause') {
        if (!old) return ctx.json(res, 404, { error: 'no rule ' + String(b.id).slice(0, 20) });
        if (notOwn(old, b)) return ctx.json(res, 409, ownerRefusal(old));
      }
      if (b.action === 'update') {
        // the owner of a rule stays; a plan-done rule keeps the done marks of the plans that it still names
        const r = checkRule({ ...b.rule, by: old.by });
        if (r.error) return ctx.json(res, 400, { error: r.error });
        const rule = { ...r.rule, id: old.id, ...(old.off ? { off: true } : {}), ...(r.rule.kind === 'plan-done' ? { done: (old.done || []).filter((p) => r.rule.plans.includes(p)) } : {}) };
        save(rules.map((x) => (x.id === old.id ? rule : x)), state);
        return ctx.json(res, 200, { ok: true, line: ruleLine(rule) });
      }
      if (b.action === 'pause') {
        if (typeof b.off !== 'boolean') return ctx.json(res, 400, { error: 'off must be true or false' });
        const rule = { ...old };
        if (b.off) rule.off = true; else delete rule.off;
        save(rules.map((x) => (x.id === old.id ? rule : x)), state);
        return ctx.json(res, 200, { ok: true, line: ruleLine(rule) });
      }
      if (b.action === 'remove') {
        save(rules.filter((r) => r.id !== b.id), state);
        return ctx.json(res, 200, { ok: true });
      }
      if (b.action === 'settings') {
        if (typeof b.short !== 'boolean') return ctx.json(res, 400, { error: 'short must be true or false' });
        const f = telegramFile(ctx.CENTRAL);
        let raw;
        try { raw = JSON.parse(readFileSync(f, 'utf8')); } catch { raw = null; }
        if (!raw || typeof raw !== 'object') return ctx.json(res, 200, { ok: false, output: 'Telegram is not set up: run node apps/dashboard/features/telegram/setup.mjs' });
        // written in place with mode 600: the file holds the token
        writeFileSync(f, JSON.stringify({ ...raw, short: b.short }, null, 2) + '\n', { mode: 0o600 });
        return ctx.json(res, 200, { ok: true });
      }
      if (b.action === 'send') {
        const text = typeof b.text === 'string' ? b.text.trim() : '';
        if (!text || text.length > TEXT_MAX) return ctx.json(res, 400, { error: 'bad text' });
        const c = config();
        if (!ready(c)) return ctx.json(res, 200, { ok: false, output: 'Telegram is not set up: run node apps/dashboard/features/telegram/setup.mjs' });
        const sent = await sendTelegram(c, redact(text));
        return ctx.json(res, 200, sent ? { ok: true } : { ok: false, output: 'Telegram did not take the message' });
      }
      return ctx.json(res, 400, { error: 'bad action' });
    } },
  ];

  return { routes, onEvents, onTick, onConductorAsk, onAsk, onWorker, pollOnce: bot.pollOnce, pollTick: bot.pollTick };
}
