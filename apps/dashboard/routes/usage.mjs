import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { rememberAccount } from '../core/accounts.mjs';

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
  // The signed-in account of each tool, or null when there is none.
  // Claude Code keeps it in ~/.claude.json (oauthAccount); an API key login has no oauthAccount.
  const claudeAccount = () => {
    try {
      const o = JSON.parse(readFileSync(path.join(HOME, '.claude.json'), 'utf8')).oauthAccount;
      if (!o?.emailAddress) return null;
      return { id: o.accountUuid || null, email: o.emailAddress, org: o.organizationName || null, plan: o.planDisplayName || null };
    } catch { return null; }
  };
  // Codex keeps it in ~/.codex/auth.json: a ChatGPT login has the email in its id_token; an API key login has none.
  const codexAccount = () => {
    try {
      const j = JSON.parse(readFileSync(path.join(HOME, '.codex', 'auth.json'), 'utf8'));
      const tok = j.tokens?.id_token;
      if (!tok) return j.OPENAI_API_KEY ? { email: null, apiKey: true } : null;
      const p = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8'));
      return p.email ? { email: p.email, org: null, plan: p['https://api.openai.com/auth']?.chatgpt_plan_type || null } : null;
    } catch { return null; }
  };
  // The command that signs in to each tool. It runs in a Terminal window: the sign-in opens the browser and
  // writes its progress to the terminal. DASH_LOGIN_OPEN=off (tests, or no macOS) opens nothing and gives the command.
  const LOGIN_CMD = { claude: 'claude auth login', codex: 'codex login' };
  const loginOpen = async (tool) => {
    const command = LOGIN_CMD[tool];
    if (process.env.DASH_LOGIN_OPEN === 'off' || process.platform !== 'darwin') return { ok: false, command };
    // a .command file opens in the default terminal app and needs no Automation permission (osascript does)
    const file = path.join(CENTRAL, 'login-' + tool + '.command');
    mkdirSync(CENTRAL, { recursive: true });
    writeFileSync(file, '#!/bin/zsh -l\n' + command + '\n', { mode: 0o755 });
    const err = await new Promise((ok) => execFile('open', [file], { timeout: 10000 }, ok));
    return err ? { ok: false, command } : { ok: true, command };
  };
  // hold / codexHold: the quota holds of the launch feature (null when the feature is missing);
  // the Codex hold gets this Codex reading, so one answer reads the Codex session files once.
  // quotaPct: the saved limit (%) of the launch feature, so the header pills turn red at it (null when the feature is missing)
  const usageState = () => {
    const codex = { ...usageCodex(), account: codexAccount() };
    const account = claudeAccount();
    // the Insights page names an account by the email it had when the dashboard saw it signed in
    if (account?.id) try { rememberAccount(path.join(CENTRAL, 'claude-accounts.json'), account); } catch {}
    return {
      claude: { ...usageClaude(), account }, codex,
      hold: launchNow()?.quotaHoldNow?.() ?? null,
      codexHold: launchNow()?.codexHoldNow?.(codex) ?? null,
      quotaPct: launchNow()?.loadQuotaPct?.() ?? null,
    };
  };

  const routes = [
    { method: '*', path: '/api/usage', handler: async ({ res }) => { await usageClaudeRefresh(); return json(res, 200, usageState()); } },
    // opens a Terminal window that signs in to another account: { tool: 'claude' | 'codex' } → { ok, command }
    { method: 'POST', path: '/api/usage/login', handler: async ({ res, b }) => {
      if (!Object.hasOwn(LOGIN_CMD, b?.tool)) return json(res, 400, { error: 'tool must be claude or codex' });
      // the next /api/usage reads the usage API again, so the new account's numbers come with it
      usageApiAt = 0;
      return json(res, 200, await loginOpen(b.tool));
    } },
  ];
  return { routes, usageClaudeSave, usageClaudeRefresh, usageState, usageCodex, usageClaude };
}
