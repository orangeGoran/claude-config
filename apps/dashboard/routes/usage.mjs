import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

/** The server context keys used by the usage module. */
export const USAGE_NEEDS = ['HOME', 'CENTRAL', 'json', 'launchNow'];

/** Makes the usage route and chat usage recorder from the server context. */
export function usageRoutes(ctx) {
  const { HOME, CENTRAL, json, launchNow } = ctx;
  // ---- plan usage (Claude and Codex) ----
  // How much of each plan limit is used. Claude has no file for it: every claude request
  // streams a rate_limit_event, so the chats' newest one is kept in USAGE_FILE (a restart
  // keeps it). Codex writes its limits into each session file under ~/.codex/sessions.
  // A window: { name: 'five_hour' | 'seven_day' | …, pct: 0–100, resetsAt: ms }.
  // The file also keeps apiAt (ms): the time of the last OK usage API read, which replaces
  // both windows; a chat reading merges only its own window and keeps apiAt.
  const USAGE_FILE = path.join(CENTRAL, 'usage-claude.json');
  const usageClaudeSave = (info, { replace } = {}) => {
    const wins = info?.unifiedWindows || (info?.rateLimitType && { [info.rateLimitType]: info });
    if (!wins) return;
    let saved = {};
    try { saved = JSON.parse(readFileSync(USAGE_FILE, 'utf8')) || {}; } catch {}
    const old = { ...(saved.windows || {}) };
    // an API answer replaces both windows: a window it does not carry is removed (an old account's value)
    if (replace) { delete old.five_hour; delete old.seven_day; }
    const at = Date.now();
    for (const [name, w] of Object.entries(wins))
      if (typeof w?.utilization === 'number') old[name] = { pct: Math.round(w.utilization * 100), resetsAt: (w.resetsAt || 0) * 1000, at };
    const apiAt = replace ? at : saved.apiAt;
    const out = typeof apiAt === 'number' ? { windows: old, apiAt } : { windows: old };
    try { mkdirSync(CENTRAL, { recursive: true }); writeFileSync(USAGE_FILE, JSON.stringify(out)); } catch {}
  };
  const usageWindows = (wins) => Object.entries(wins).map(([name, w]) => ({ name, ...w,
    // past its reset the number is old: the window starts again from 0
    ...(w.resetsAt && w.resetsAt < Date.now() ? { pct: 0, reset: true } : {}) }));
  const usageClaude = () => {
    try {
      const j = JSON.parse(readFileSync(USAGE_FILE, 'utf8'));
      return { windows: usageWindows(j.windows || {}), apiAt: typeof j.apiAt === 'number' ? j.apiAt : null };
    } catch { return { windows: [], apiAt: null }; }
  };
  // the newest session files first: sessions/YYYY/MM/DD/*.jsonl, newest days first
  const codexSessionFiles = (max) => {
    const root = path.join(HOME, '.codex', 'sessions'), out = [];
    const desc = (d) => { try { return readdirSync(d).sort().reverse(); } catch { return []; } };
    for (const y of desc(root)) for (const m of desc(path.join(root, y))) for (const d of desc(path.join(root, y, m))) {
      const dir = path.join(root, y, m, d);
      out.push(...desc(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f))
        .map((f) => ({ f, t: statSync(f).mtimeMs })).sort((a, b) => b.t - a.t));
      if (out.length >= max) return out.slice(0, max);
    }
    return out;
  };
  const codexWinName = (min) => min === 300 ? 'five_hour' : min === 10080 ? 'seven_day' : min + '_minutes';
  const usageCodex = () => {
    for (const { f, t } of codexSessionFiles(5)) {
      // the limits are in the token_count events; read the end of the file only
      let text = '';
      try {
        const fd = openSync(f, 'r'), size = statSync(f).size, len = Math.min(size, 512 * 1024), buf = Buffer.alloc(len);
        readSync(fd, buf, 0, len, size - len); closeSync(fd);
        text = buf.toString('utf8');
      } catch { continue; }
      const lines = text.split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('"rate_limits"')) continue;
        let r;
        try { const j = JSON.parse(lines[i]); r = j.payload?.rate_limits || j.rate_limits; } catch { continue; }
        if (!r || (r.limit_id && r.limit_id !== 'codex') || !(r.primary || r.secondary)) continue;
        const wins = {};
        for (const w of [r.primary, r.secondary]) if (w && typeof w.used_percent === 'number')
          wins[codexWinName(w.window_minutes)] = { pct: Math.round(w.used_percent), resetsAt: (w.resets_at || 0) * 1000, at: t };
        return { windows: usageWindows(wins), plan: r.plan_type || null };
      }
    }
    return { windows: [] };
  };
  // The chats give a reading only on a chat turn, so work in other Claude Code sessions did not
  // show. The usage API of the Claude login (the one /usage and the claude.ai settings page read)
  // gives all of it; it is a status request, not a model request, so it costs no tokens.
  // DASH_USAGE_URL sets another address (tests), DASH_USAGE_URL=off stops the call;
  // DASH_USAGE_API_MS sets the least time between two calls.
  const USAGE_API = process.env.DASH_USAGE_URL || 'https://api.anthropic.com/api/oauth/usage';
  const USAGE_API_MS = process.env.DASH_USAGE_API_MS != null ? +process.env.DASH_USAGE_API_MS : 50 * 1000;
  let usageApiAt = 0, usageApiRun = null;
  // The login token: ~/.claude/.credentials.json (Linux), else the macOS Keychain. The Keychain
  // belongs to the real user, so a server with another HOME (a test) never reads it.
  const claudeLoginToken = async () => {
    let raw = '';
    try { raw = readFileSync(path.join(HOME, '.claude', '.credentials.json'), 'utf8'); } catch {}
    if (!raw && process.platform === 'darwin' && HOME === os.userInfo().homedir)
      raw = await new Promise((ok) => execFile('security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'],
        { timeout: 5000 }, (e, out) => ok(e ? '' : out)));
    try {
      const o = JSON.parse(raw).claudeAiOauth;
      // an old token is not renewed here: Claude Code renews it on its next request
      return o?.accessToken && !(o.expiresAt && o.expiresAt < Date.now()) ? o.accessToken : null;
    } catch { return null; }
  };
  // Reads the usage API at most once per USAGE_API_MS and saves its windows to USAGE_FILE.
  // A failure keeps the last reading (from the API or from a chat).
  const usageClaudeRefresh = () => {
    if (USAGE_API === 'off' || Date.now() - usageApiAt < USAGE_API_MS) return usageApiRun || Promise.resolve();
    usageApiAt = Date.now();
    usageApiRun = (async () => {
      const token = await claudeLoginToken();
      if (!token) return;
      const r = await fetch(USAGE_API, { headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20' },
        signal: AbortSignal.timeout(5000) });
      if (!r.ok) return;
      const j = await r.json(), wins = {};
      for (const name of ['five_hour', 'seven_day']) {
        const w = j[name];
        // the API gives utilization in percent (46.0); usageClaudeSave takes a fraction (0.46)
        if (typeof w?.utilization === 'number')
          wins[name] = { utilization: w.utilization / 100, resetsAt: w.resets_at ? Date.parse(w.resets_at) / 1000 : 0 };
      }
      // an OK answer with neither window changes nothing
      if (Object.keys(wins).length) usageClaudeSave({ unifiedWindows: wins }, { replace: true });
    })().catch(() => {}).finally(() => { usageApiRun = null; });
    return usageApiRun;
  };
  // hold / codexHold: the quota holds of the launch feature (null when the feature is missing);
  // the Codex hold gets this Codex reading, so one answer reads the Codex session files once.
  // quotaPct: the saved limit (%) of the launch feature, so the header pills turn red at it (null when the feature is missing)
  const usageState = () => {
    const codex = usageCodex();
    return {
      claude: usageClaude(), codex,
      hold: launchNow()?.quotaHoldNow?.() ?? null,
      codexHold: launchNow()?.codexHoldNow?.(codex) ?? null,
      quotaPct: launchNow()?.loadQuotaPct?.() ?? null,
    };
  };

  const routes = [
    { method: '*', path: '/api/usage', handler: async ({ res }) => { await usageClaudeRefresh(); return json(res, 200, usageState()); } },
  ];
  return { routes, usageClaudeSave, usageClaudeRefresh, usageState, usageCodex, usageClaude };
}
