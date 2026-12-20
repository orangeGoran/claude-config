import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { envMs } from '../../core/env.mjs';
import { runningCount, redact, redactFull } from '../../core/watch.mjs';
import { loadTelegram, telegramFile, sendTelegram, cardHtml, cardPlain } from './telegram.mjs';
import { readRules, checkRule, sameRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText } from './rules.mjs';

export const TELEGRAM_NEEDS = ['CENTRAL', 'json', 'loadJson', 'writeJsonFile', 'mutedNow', 'listPlans', 'STALE_RUN_MS', 'usageNow', 'sprintsNow', 'dashUrl', 'selQuery', 'ledgerNow'];
const TEXT_MAX = 1000;
// the most run cards that wait for a conductor message; a new one sends the oldest at once
const HELD_MAX = 20;
// a `sending` mark of a held card this young belongs to a conductor card on its way
const SENDING_MS = 60000;

/**
 * The Telegram feature: one-way messages to the owner for the rules the owner set (features/telegram/rules.mjs).
 * Each message is a card (cardHtml() of telegram.mjs): a bold title, bold labels, and an Open link — a run card links to
 * its plan (`<dashUrl>/open?sel=…`), a PR card to its PR, a conductor card to the group's checklist (`/open?checklist=<group>`). /open hands the link to Shipyard when this Mac has it.
 * Quota and idle cards have no link. Each card text is redacted (redactFull()) before it is saved or sent.
 * The hold: a run card (failed or blocked) of a group whose conductor is on and live, while the conductor-asks rule is
 * active, waits in `state.held` (at most HELD_MAX) for the conductor's message. The next conductor message of the group
 * ends the hold (the conductor card is sent, the run card is not); a refused conductor card sends the run cards at once.
 * onTick() sends a held card after DASH_TELEGRAM_HOLD_MS (default 10 minutes), or when conductor-asks is off or the
 * conductor is not live any more. A muted project sends no run card.
 * Gives `{ routes, onEvents, onTick, onConductorAsk }`:
 * - GET /api/notify: `{ ready, chatId, short, rules: [{ …rule, line }] }`; `ready` is true when telegram.json has a token
 *   and a chat id. The token never leaves the server.
 * - POST /api/notify: `{ action: 'add', rule }` (an equal rule gives the one that exists, `existing: true`),
 *   `{ action: 'update', id, rule }`, `{ action: 'pause', id, off }` (a paused rule sends nothing), `{ action: 'remove', id }`, `{ action: 'settings', short }` or
 *   `{ action: 'send', text }`. With `by` (a conductor's group), update and remove refuse a rule of another owner (409).
 * - `onEvents(proj, events)`: the watcher events of a project (plan-done, run-failed). addEvents() calls it.
 * - `onTick(projects)`: the release of the held cards that are due, then the quota thresholds and the idle rule, once
 *   per watcher tick.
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
  // short mode (telegram.json `short`) sends only the first line and the link of each card
  const sendCard = (c, card) => sendTelegram(c, cardPlain(card, { short: c.short }), { html: cardHtml(card, { short: c.short }) });
  // a string item is a card with no link (the quota and idle texts)
  const send = (c, cards) => { for (const item of cards) sendCard(c, typeof item === 'string' ? { text: item } : item); };

  const holdMs = () => envMs('DASH_TELEGRAM_HOLD_MS', 10 * 60000, 24 * 3600000);
  const asksOn = (rules) => rules.some((r) => r.kind === 'conductor-asks' && !r.off);
  const conductorLive = (group) => {
    try { const c = ctx.ledgerNow().groupChats(group).conductor; return !!(c && c.on && c.live); } catch { return false; }
  };
  const heldOf = (state) => (Array.isArray(state.held) ? state.held : []);
  const marked = (e, now) => e.sending != null && now - e.sending < SENDING_MS;
  // the run cards of held entries, without the cards of a project that is muted now
  const runCards = (entries) => entries.filter((e) => !ctx.mutedNow(e.project)).map((e) => ({ text: e.text, link: e.link }));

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
    const cards = r.cards.filter((k) => !(muted && k.run)).map((k) => ({ ...k, text: redactFull(k.text) }));
    // a run card of a group with a live conductor waits for the conductor's message (onConductorAsk(), onTick())
    const hold = !!proj.group && asksOn(rules) && conductorLive(proj.group);
    const now = Date.now(), out = [];
    let held = heldOf(state), holds = false;
    for (const k of cards) {
      if (!k.run || !hold) { out.push(k); continue; }
      held = [...held, { id: randomUUID(), at: now, project: proj.name, group: proj.group, text: k.text, link: k.link }];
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

  const onConductorAsk = async (group, text, { open = false } = {}) => {
    try {
      // part 1: claim the held cards of the group (no await between the load and the save)
      const c = config();
      if (!ready(c)) return;
      const { rules, state } = load();
      // conductor-asks off: nothing is sent, and the held cards go out at the next tick
      if (!asksOn(rules)) return;
      const now = Date.now();
      const held = heldOf(state);
      const claimed = new Set(held.filter((e) => e.group === group && !marked(e, now)).map((e) => e.id));
      if (claimed.size) save(rules, { ...state, held: held.map((e) => (claimed.has(e.id) ? { ...e, sending: now } : e)) });
      // a changed open message sends a card only when it ends a hold
      if (open && !claimed.size) return;
      // part 2: the conductor card
      const ok = await sendCard(c, { text: group + ' · the conductor asks you\n' + redactFull(String(text)),
        link: ctx.dashUrl() + '/open?checklist=' + encodeURIComponent(group) });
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
    } catch (e) { console.log('telegram: conductor card failed (' + redact(String(e?.message || e)) + ')'); }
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

  return { routes, onEvents, onTick, onConductorAsk };
}
