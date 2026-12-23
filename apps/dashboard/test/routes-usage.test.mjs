// Unit tests of the usage route with a temporary home and server context.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usageRoutes, USAGE_NEEDS } from '../routes/usage.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const SRC = readFileSync(new URL('../routes/usage.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-usage-'));
  dirs.push(dir);
  const calls = [];
  return { HOME: dir, CENTRAL: path.join(dir, 'central'), ENV: {}, calls, json: (...args) => calls.push(args),
    launchNow: () => ({ quotaHoldNow: () => null }) };
};

test('USAGE_NEEDS matches the context destructured by the module', () => {
  const keys = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual([...USAGE_NEEDS].sort(), keys.sort());
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, USAGE_NEEDS, 'usage'), []);
  const { json, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, USAGE_NEEDS, 'usage'), ['usage needs json']);
});

test('routes contains the usage method and path without duplicates', () => {
  const { routes } = usageRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => [r.method, r.path]), [['*', '/api/usage'], ['POST', '/api/usage/login'], ['POST', '/api/usage/account']]);
  assert.deepEqual(routeProblems(routes), []);
});

test('usage saves and merges Claude windows and resets expired windows', () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  usage.usageClaudeSave({ rateLimitType: 'five_hour', utilization: 0.456, resetsAt: 1 });
  usage.usageClaudeSave({ unifiedWindows: { seven_day: { utilization: 0.21, resetsAt: 0 } } });
  const saved = JSON.parse(readFileSync(path.join(ctx.CENTRAL, 'usage-claude.json'), 'utf8'));
  assert.equal(saved.windows.five_hour.pct, 46);
  assert.equal(saved.windows.seven_day.pct, 21);
  const windows = usage.usageState().claude.windows;
  assert.deepEqual(windows.map(({ name, pct, reset }) => ({ name, pct, reset })), [
    { name: 'five_hour', pct: 0, reset: true }, { name: 'seven_day', pct: 21, reset: undefined },
  ]);
});

test('usage reads Codex limits from a session file', () => {
  const ctx = fakeCtx(), dir = path.join(ctx.HOME, '.codex', 'sessions', '2026', '01', '02');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'session.jsonl'), JSON.stringify({ payload: { rate_limits: {
    limit_id: 'codex', plan_type: 'example', primary: { window_minutes: 300, used_percent: 12.6, resets_at: 0 },
    secondary: { window_minutes: 10080, used_percent: 34, resets_at: 0 },
  } } }) + '\n');
  const codex = usageRoutes(ctx).usageState().codex;
  assert.equal(codex.plan, 'example');
  assert.deepEqual(codex.windows.map(({ name, pct }) => ({ name, pct })), [
    { name: 'five_hour', pct: 13 }, { name: 'seven_day', pct: 34 },
  ]);
});

test('missing usage files give empty data and the route returns it', async () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  const expected = { claude: { windows: [], apiAt: null, account: null, accounts: [] }, codex: { windows: [], account: null }, hold: null, codexHold: null, quotaPct: null };
  assert.deepEqual(usage.usageState(), expected);
  await usage.usageClaudeRefresh();
  await usage.routes[0].handler({ res: 'response' });
  assert.deepEqual(ctx.calls, [['response', 200, expected]]);
});

test('usageState gives the holds of the launch feature, or null when the feature is missing', () => {
  const h = { engine: 'claude', window: 'seven_day', pct: 94 }, c = { engine: 'codex', window: 'five_hour', pct: 95 };
  const ctx = { ...fakeCtx(), launchNow: () => ({ quotaHoldNow: () => h, codexHoldNow: () => c }) };
  const s = usageRoutes(ctx).usageState();
  assert.deepEqual(s.hold, h);
  assert.deepEqual(s.codexHold, c);
  const none = usageRoutes({ ...fakeCtx(), launchNow: () => undefined }).usageState();
  assert.equal(none.hold, null);
  assert.equal(none.codexHold, null);
  assert.equal(none.quotaPct, null);
});

test('usageState gives the saved limit of the launch feature as quotaPct', () => {
  const ctx = { ...fakeCtx(), launchNow: () => ({ quotaHoldNow: () => null, codexHoldNow: () => null, loadQuotaPct: () => 80 }) };
  assert.equal(usageRoutes(ctx).usageState().quotaPct, 80);
});

test('usageState gives its Codex reading to codexHoldNow, so one answer reads the Codex session files once', () => {
  const seen = [];
  const ctx = { ...fakeCtx(), launchNow: () => ({ quotaHoldNow: () => null, codexHoldNow: (reading) => { seen.push(reading); return null; } }) };
  const dir = path.join(ctx.HOME, '.codex', 'sessions', '2026', '01', '02');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'session.jsonl'), JSON.stringify({ payload: { rate_limits: {
    limit_id: 'codex', primary: { window_minutes: 10080, used_percent: 93, resets_at: 0 } } } }) + '\n');
  const s = usageRoutes(ctx).usageState();
  assert.equal(seen.length, 1);
  assert.equal(seen[0], s.codex, 'the same object as the answer, not a second read');
  assert.deepEqual(seen[0].windows.map(({ name, pct }) => ({ name, pct })), [{ name: 'seven_day', pct: 93 }]);
});

// A local fake of the usage API: each test sets the answer it gives.
const withApi = async (answer, fn) => {
  const http = await import('node:http');
  const server = http.createServer((req, res) => { res.writeHead(answer.status); res.end(JSON.stringify(answer.body)); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const oldUrl = process.env.DASH_USAGE_URL, oldMs = process.env.DASH_USAGE_API_MS;
  process.env.DASH_USAGE_URL = `http://127.0.0.1:${server.address().port}/usage`;
  process.env.DASH_USAGE_API_MS = '0';
  try {
    const ctx = fakeCtx();
    mkdirSync(path.join(ctx.HOME, '.claude'), { recursive: true });
    writeFileSync(path.join(ctx.HOME, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'sk-test-0000' } }));
    mkdirSync(ctx.CENTRAL, { recursive: true });
    const file = path.join(ctx.CENTRAL, 'usage-claude.json');
    const future = Date.now() + 3600 * 1000, old = Date.now() - 60000;
    writeFileSync(file, JSON.stringify({ windows: {
      five_hour: { pct: 97, resetsAt: future, at: old }, seven_day: { pct: 40, resetsAt: future, at: old },
    }, apiAt: 1000 }));
    const usage = usageRoutes(ctx);
    await fn({ usage, file, read: () => JSON.parse(readFileSync(file, 'utf8')) });
  } finally {
    if (oldUrl == null) delete process.env.DASH_USAGE_URL; else process.env.DASH_USAGE_URL = oldUrl;
    if (oldMs == null) delete process.env.DASH_USAGE_API_MS; else process.env.DASH_USAGE_API_MS = oldMs;
    await new Promise((ok) => server.close(ok));
  }
};

test('usage API: a partial OK answer replaces both windows and writes apiAt', async () => {
  await withApi({ status: 200, body: { seven_day: { utilization: 10 } } }, async ({ usage, read }) => {
    await usage.usageClaudeRefresh();
    const saved = read();
    assert.deepEqual(Object.keys(saved.windows), ['seven_day']);
    assert.equal(saved.windows.seven_day.pct, 10);
    assert.equal(typeof saved.apiAt, 'number');
    assert.ok(saved.apiAt > 1000);
    assert.equal(usage.usageClaude().apiAt, saved.apiAt);
  });
});

test('usage API: an OK answer with no window and a failed answer change nothing', async () => {
  for (const answer of [{ status: 200, body: {} }, { status: 500, body: { error: 'x' } }]) {
    await withApi(answer, async ({ usage, file }) => {
      const before = readFileSync(file, 'utf8');
      await usage.usageClaudeRefresh();
      assert.equal(readFileSync(file, 'utf8'), before);
    });
  }
});

test('usage: a chat reading merges one window and keeps apiAt', async () => {
  await withApi({ status: 500, body: {} }, async ({ usage, read }) => {
    usage.usageClaudeSave({ rateLimitType: 'five_hour', utilization: 0.5, resetsAt: 0 });
    const saved = read();
    assert.equal(saved.windows.five_hour.pct, 50);
    assert.equal(saved.windows.seven_day.pct, 40);
    assert.equal(saved.apiAt, 1000);
  });
});

test('usage gives the signed-in Claude and Codex accounts, and null when there is none', () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  assert.equal(usage.usageState().claude.account, null);
  assert.equal(usage.usageState().codex.account, null);
  writeFileSync(path.join(ctx.HOME, '.claude.json'), JSON.stringify({ oauthAccount: {
    emailAddress: 'ana@example.test', organizationName: 'Example Org', planDisplayName: 'Max' } }));
  mkdirSync(path.join(ctx.HOME, '.codex'), { recursive: true });
  const claims = { email: 'ana@example.test', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } };
  const idToken = ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.');
  writeFileSync(path.join(ctx.HOME, '.codex', 'auth.json'), JSON.stringify({ tokens: { id_token: idToken } }));
  const state = usage.usageState();
  assert.deepEqual(state.claude.account, { id: null, email: 'ana@example.test', org: 'Example Org', plan: 'Max' });
  // an account with no id is not saved in the names file
  assert.equal(existsSync(path.join(ctx.CENTRAL, 'claude-accounts.json')), false);
  assert.deepEqual(state.codex.account, { email: 'ana@example.test', org: null, plan: 'plus' });
  // an API key login of Codex has no email
  writeFileSync(path.join(ctx.HOME, '.codex', 'auth.json'), JSON.stringify({ OPENAI_API_KEY: 'sk-test-0000', tokens: null }));
  assert.deepEqual(usage.usageState().codex.account, { email: null, apiKey: true });
});

test('usageState gives the Claude account id and saves the account in claude-accounts.json', () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  writeFileSync(path.join(ctx.HOME, '.claude.json'), JSON.stringify({ oauthAccount: {
    accountUuid: 'acct-demo-1', emailAddress: 'ana@example.test', organizationName: 'Example Org', planDisplayName: 'Max' } }));
  const state = usage.usageState();
  assert.deepEqual(state.claude.account, { id: 'acct-demo-1', email: 'ana@example.test', org: 'Example Org', plan: 'Max' });
  const saved = JSON.parse(readFileSync(path.join(ctx.CENTRAL, 'claude-accounts.json'), 'utf8'));
  assert.deepEqual(Object.keys(saved), ['acct-demo-1']);
  const { seen, ...entry } = saved['acct-demo-1'];
  assert.deepEqual(entry, { email: 'ana@example.test', org: 'Example Org', plan: 'Max' });
  assert.ok(!Number.isNaN(Date.parse(seen)));
});

test('usageState still gives the Claude account when the names file cannot be read or saved', () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  const names = path.join(ctx.CENTRAL, 'claude-accounts.json');
  mkdirSync(names, { recursive: true });   // a folder in place of the file
  writeFileSync(path.join(ctx.HOME, '.claude.json'), JSON.stringify({ oauthAccount: {
    accountUuid: 'acct-demo-1', emailAddress: 'ana@example.test', organizationName: 'Example Org', planDisplayName: 'Max' } }));
  assert.deepEqual(usage.usageState().claude.account, { id: 'acct-demo-1', email: 'ana@example.test', org: 'Example Org', plan: 'Max' });
});

test('POST /api/usage/login gives the sign-in command of the tool and refuses another tool', async () => {
  const before = process.env.DASH_LOGIN_OPEN;
  process.env.DASH_LOGIN_OPEN = 'off';
  try {
    const ctx = fakeCtx(), { routes } = usageRoutes(ctx);
    const login = routes.find((r) => r.path === '/api/usage/login').handler;
    await login({ res: 'r1', b: { tool: 'claude' } });
    await login({ res: 'r2', b: { tool: 'codex' } });
    await login({ res: 'r3', b: { tool: 'rm -rf /' } });
    assert.deepEqual(ctx.calls, [
      ['r1', 200, { ok: false, command: 'claude auth login' }],
      ['r2', 200, { ok: false, command: 'codex login' }],
      ['r3', 400, { error: 'tool must be claude or codex' }],
    ]);
  } finally {
    if (before === undefined) delete process.env.DASH_LOGIN_OPEN; else process.env.DASH_LOGIN_OPEN = before;
  }
});

const signIn = (file, email) => writeFileSync(file, JSON.stringify({ oauthAccount: { accountUuid: 'acct-' + email, emailAddress: email, organizationName: 'Example Org', planDisplayName: 'Max' } }));

test('POST /api/usage/account switches the account; each account keeps its own usage reading', async () => {
  const before = process.env.DASH_LOGIN_OPEN;
  process.env.DASH_LOGIN_OPEN = 'off';
  try {
    const ctx = fakeCtx(), usage = usageRoutes(ctx);
    const at = (p) => usage.routes.find((r) => r.path === p).handler, last = () => ctx.calls.at(-1);
    signIn(path.join(ctx.HOME, '.claude.json'), 'ana@example.test');
    const dir = path.join(ctx.HOME, '.claude-accounts', 'a2');
    await at('/api/usage/login')({ res: 'r', b: { tool: 'claude', add: true } });
    assert.deepEqual(last(), ['r', 200, { ok: false, command: `CLAUDE_CONFIG_DIR='${dir}' claude auth login` }]);
    await at('/api/usage/account')({ res: 'r', b: { key: 'a2' } });
    assert.equal(last()[1], 400, 'an account that did not finish its sign-in');
    await at('/api/usage/account')({ res: 'r', b: { key: '../x' } });
    assert.equal(last()[1], 400);
    signIn(path.join(dir, '.claude.json'), 'ben@example.test');

    usage.usageClaudeSave({ rateLimitType: 'seven_day', utilization: 0.94, resetsAt: 0 });
    await at('/api/usage/account')({ res: 'r', b: { key: 'a2' } });
    assert.deepEqual(last(), ['r', 200, { ok: true }]);
    assert.equal(ctx.ENV.CLAUDE_CONFIG_DIR, dir);
    assert.deepEqual(usage.usageClaude().windows, [], 'the 94 % of the old account does not hold the new one');
    // a chat that still runs on the old account changes only the reading of that account
    usage.usageClaudeSave({ rateLimitType: 'seven_day', utilization: 0.95, resetsAt: 0 }, { account: 'main' });
    usage.usageClaudeSave({ rateLimitType: 'seven_day', utilization: 0.1, resetsAt: 0 }, { account: 'a2' });
    const c = usage.usageState().claude;
    assert.equal(c.account.email, 'ben@example.test');
    assert.deepEqual(c.windows.map((w) => w.pct), [10]);
    assert.deepEqual(c.accounts.map((a) => [a.key, a.email, a.active, a.windows.map((w) => w.pct)]),
      [['main', 'ana@example.test', false, [95]], ['a2', 'ben@example.test', true, [10]]]);

    await at('/api/usage/account')({ res: 'r', b: { key: 'main' } });
    assert.equal('CLAUDE_CONFIG_DIR' in ctx.ENV, false);
    assert.deepEqual(usage.usageClaude().windows.map((w) => w.pct), [95]);
  } finally {
    if (before === undefined) delete process.env.DASH_LOGIN_OPEN; else process.env.DASH_LOGIN_OPEN = before;
  }
});

test('usage API: each signed-in account is read with its own sign-in; a failure of one keeps its last reading', async () => {
  const http = await import('node:http');
  const pct = { 'Bearer sk-test-main': 20, 'Bearer sk-test-a2': 40 };
  const server = http.createServer((req, res) => {
    const p = pct[req.headers.authorization];
    res.writeHead(p === undefined ? 401 : 200);
    res.end(JSON.stringify(p === undefined ? {} : { seven_day: { utilization: p } }));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const old = { url: process.env.DASH_USAGE_URL, ms: process.env.DASH_USAGE_API_MS };
  process.env.DASH_USAGE_URL = `http://127.0.0.1:${server.address().port}/usage`;
  process.env.DASH_USAGE_API_MS = '0';
  try {
    const ctx = fakeCtx(), dir = path.join(ctx.HOME, '.claude-accounts', 'a2');
    const token = (folder, t) => { mkdirSync(folder, { recursive: true }); writeFileSync(path.join(folder, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: t } })); };
    token(path.join(ctx.HOME, '.claude'), 'sk-test-main');
    token(dir, 'sk-test-a2');
    signIn(path.join(ctx.HOME, '.claude.json'), 'ana@example.test');
    signIn(path.join(dir, '.claude.json'), 'ben@example.test');
    const usage = usageRoutes(ctx), read = () => usage.usageState().claude.accounts.map((a) => a.windows.map((w) => w.pct));
    await usage.usageClaudeRefresh();
    assert.deepEqual(read(), [[20], [40]]);
    delete pct['Bearer sk-test-a2'];
    pct['Bearer sk-test-main'] = 25;
    await usage.usageClaudeRefresh();
    assert.deepEqual(read(), [[25], [40]]);
    // with a real wait between reads, the account that is not in use waits longer than the one in use
    pct['Bearer sk-test-a2'] = 60;
    process.env.DASH_USAGE_API_MS = '300';
    const slow = usageRoutes(ctx), others = () => slow.usageState().claude.accounts[1].windows[0].pct;
    await slow.usageClaudeRefresh();
    assert.equal(others(), 60);
    pct['Bearer sk-test-a2'] = 70;
    pct['Bearer sk-test-main'] = 30;
    process.env.DASH_USAGE_API_MS = '0';
    await new Promise((ok) => setTimeout(ok, 320));
    await slow.usageClaudeRefresh();
    assert.equal(slow.usageState().claude.windows[0].pct, 30);
    assert.equal(others(), 60, 'not due yet');
    await new Promise((ok) => setTimeout(ok, 1500));
    await slow.usageClaudeRefresh();
    assert.equal(others(), 70);
  } finally {
    if (old.url == null) delete process.env.DASH_USAGE_URL; else process.env.DASH_USAGE_URL = old.url;
    if (old.ms == null) delete process.env.DASH_USAGE_API_MS; else process.env.DASH_USAGE_API_MS = old.ms;
    await new Promise((ok) => server.close(ok));
  }
});
