import path from 'node:path';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runningCount, redact } from '../../core/watch.mjs';
import { loadTelegram, telegramFile, sendTelegram } from './telegram.mjs';
import { readRules, checkRule, sameRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText } from './rules.mjs';

export const TELEGRAM_NEEDS = ['CENTRAL', 'json', 'loadJson', 'writeJsonFile', 'mutedNow', 'listPlans', 'STALE_RUN_MS', 'usageNow', 'sprintsNow'];
const TEXT_MAX = 1000;

/**
 * The Telegram feature: one-way messages to the owner for the rules the owner set (features/telegram/rules.mjs).
 * Gives `{ routes, onEvents, onTick, onConductorAsk }`:
 * - GET /api/notify: `{ ready, chatId, short, rules: [{ …rule, line }] }`; `ready` is true when telegram.json has a token
 *   and a chat id. The token never leaves the server.
 * - POST /api/notify: `{ action: 'add', rule }` (an equal rule gives the one that exists, `existing: true`),
 *   `{ action: 'update', id, rule }`, `{ action: 'pause', id, off }` (a paused rule sends nothing), `{ action: 'remove', id }`, `{ action: 'settings', short }` or
 *   `{ action: 'send', text }`. With `by` (a conductor's group), update and remove refuse a rule of another owner (409).
 * - `onEvents(proj, events)`: the watcher events of a project (plan-done, run-failed). addEvents() calls it.
 * - `onTick(projects)`: the quota thresholds and the idle rule, once per watcher tick.
 * - `onConductorAsk(group, text)`: a conductor question to the owner (conductor-asks).
 * Each step saves the rules file before it sends, so a crash loses a message and never repeats one.
 */
export function telegramRoutes(ctx) {
  const rulesFile = () => path.join(ctx.CENTRAL, 'telegram-rules.json');
  const config = () => loadTelegram(telegramFile(ctx.CENTRAL));
  const ready = (c) => !!(c && c.chatId != null);
  const load = () => readRules(ctx.loadJson(rulesFile(), null));
  const save = (rules, state) => ctx.writeJsonFile(rulesFile(), { rules, state });
  // short mode (telegram.json `short`) sends only the first line of each message
  const send = (c, texts) => { for (const t of texts) sendTelegram(c, (c.short ? t.split('\n')[0] : t).slice(0, 4000)); };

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
    const r = eventTexts(rules.filter((x) => !x.off), proj, events, { urgency: (slug) => urgencyOf(proj, slug) });
    const after = new Map(r.rules.map((x) => [x.id, x]));
    const merged = rules.filter((x) => x.off || after.has(x.id)).map((x) => (x.off ? x : after.get(x.id)));
    // a muted project sends no failure; its plan-done rules still count (the owner named those plans)
    const texts = ctx.mutedNow(proj.name) ? r.texts.filter((t) => !t.includes(' · run failed · ')) : r.texts;
    if (r.changed) save(merged, state);
    send(c, texts);
  };

  const onTick = async (projects) => {
    const c = config();
    if (!ready(c)) return;
    const all = load();
    const { state } = all;
    const rules = all.rules.filter((x) => !x.off);
    const texts = [];
    let next = { ...state };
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
    if (JSON.stringify(next) !== JSON.stringify(state)) save(all.rules, next);
    send(c, texts);
  };

  const onConductorAsk = (group, text) => {
    const c = config();
    if (!ready(c) || !load().rules.some((r) => r.kind === 'conductor-asks' && !r.off)) return;
    send(c, [group + ' · the conductor asks you\n' + redact(String(text)).slice(0, 600) + '\nAnswer in the conductor chat.']);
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
