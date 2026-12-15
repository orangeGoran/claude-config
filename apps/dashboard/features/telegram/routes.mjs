import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { runningCount, redact } from '../../core/watch.mjs';
import { loadTelegram, telegramFile, sendTelegram } from './telegram.mjs';
import { readRules, checkRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText } from './rules.mjs';

export const TELEGRAM_NEEDS = ['CENTRAL', 'json', 'loadJson', 'writeJsonFile', 'mutedNow', 'listPlans', 'STALE_RUN_MS', 'usageNow', 'sprintsNow'];
const TEXT_MAX = 1000;

/**
 * The Telegram feature: one-way messages to the owner for the rules the owner set (features/telegram/rules.mjs).
 * Gives `{ routes, onEvents, onTick, onConductorAsk }`:
 * - GET /api/notify: `{ ready, rules: [{ …rule, line }] }`; `ready` is true when telegram.json has a token and a chat id.
 * - POST /api/notify: `{ action: 'add', rule }`, `{ action: 'remove', id }` or `{ action: 'send', text }`.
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
  const send = (c, texts) => { for (const t of texts) sendTelegram(c, t.slice(0, 4000)); };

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
    const r = eventTexts(rules, proj, events, { urgency: (slug) => urgencyOf(proj, slug) });
    // a muted project sends no failure; its plan-done rules still count (the owner named those plans)
    const texts = ctx.mutedNow(proj.name) ? r.texts.filter((t) => !t.includes(' · run failed · ')) : r.texts;
    if (r.changed) save(r.rules, state);
    send(c, texts);
  };

  const onTick = async (projects) => {
    const c = config();
    if (!ready(c)) return;
    const { rules, state } = load();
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
    if (JSON.stringify(next) !== JSON.stringify(state)) save(rules, next);
    send(c, texts);
  };

  const onConductorAsk = (group, text) => {
    const c = config();
    if (!ready(c) || !load().rules.some((r) => r.kind === 'conductor-asks')) return;
    send(c, [group + ' · the conductor asks you\n' + redact(String(text)).slice(0, 600) + '\nAnswer in the conductor chat.']);
  };

  const view = () => {
    const { rules } = load();
    return { ready: ready(config()), rules: rules.map((r) => ({ ...r, line: ruleLine(r) })) };
  };

  const routes = [
    { method: 'GET', path: '/api/notify', handler: async ({ res }) => ctx.json(res, 200, view()) },
    { method: 'POST', path: '/api/notify', handler: async ({ res, b }) => {
      const { rules, state } = load();
      if (b.action === 'add') {
        const r = checkRule(b.rule);
        if (r.error) return ctx.json(res, 400, { error: r.error });
        const rule = { id: nextId(rules), ...r.rule };
        save([...rules, rule], state);
        return ctx.json(res, 200, { ok: true, line: ruleLine(rule) });
      }
      if (b.action === 'remove') {
        if (!rules.some((r) => r.id === b.id)) return ctx.json(res, 404, { error: 'no rule ' + String(b.id).slice(0, 20) });
        save(rules.filter((r) => r.id !== b.id), state);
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
