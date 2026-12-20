#!/usr/bin/env node
// Regenerates the images and the demo video in docs/.
//
//   node scripts/docs-media.mjs           every screenshot, in a light and a dark version
//   node scripts/docs-media.mjs --video   docs/demo.mp4 (dark, about 75 s, with a voice): the problem first (babysitting
//                                         one terminal, jumping between windows), the Shipyard card, then a first-person story
//                                         with one caption per beat: two repos of one product, 100 open tickets, the conductor
//                                         plans a sprint, I confirm and the agents work, next morning three PRs wait for me,
//                                         the Shipyard end card. Each caption (or card text) is exactly its spoken line (LINES).
//                                         The voice is the clock: each line starts 0.4 s after the last one ends, and the
//                                         picture changes just after its line starts (a J-cut); server waits are cut out.
//   DEMO_VOICE=<name> DEMO_RATE=<words/min> DEMO_TEMPO=<factor>  the macOS `say` voice (default Samantha), its rate
//                                         (default 175; Premium voices such as "Jamie (Premium)" ignore it) and a tempo
//                                         change of each clip without a pitch change (ffmpeg atempo, default 1, e.g. 0.92);
//                                         without `say` (not macOS) the video has no voice
//   DEMO_SNAPS=<dir> with --video         also saves a PNG of each caption, to check the scenes without the video
//
// The video needs ffmpeg with H.264 (brew install ffmpeg). GitHub does not play a video
// stored in the repo: after recording, drag docs/demo.mp4 into the README on github.com
// and use the link GitHub gives back.
//
// Runs throwaway copies of the dashboard against a fake HOME filled with demo
// repositories, so no real project ever shows up in an image. The video puts a fake claude and a fake gh
// on PATH (canned answers, made-up PRs) and fake test-worker machines that poll the dashboard. Drives Chrome over
// the DevTools protocol with Node's built-in WebSocket: no npm dependencies.
// Needs Node 22+ and Chrome; set CHROME=/path/to/chrome if it is not in /Applications.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, realpathSync,
  existsSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(REPO, 'docs');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1600, H = 910;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// true when this file runs as a command; false when a test imports it for copyDashboard()
// realpath: a run through a symlinked folder must still count as a run
const IS_MAIN = (() => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (IS_MAIN && !existsSync(CHROME)) { console.error(`Chrome not found at ${CHROME} — set CHROME=/path/to/chrome`); process.exit(1); }
if (IS_MAIN && typeof WebSocket === 'undefined') { console.error('Needs Node 22+ (built-in WebSocket).'); process.exit(1); }

const children = [];
const cleanup = [];
if (IS_MAIN) process.on('exit', () => { children.forEach((c) => { try { c.kill('SIGKILL'); } catch {} }); cleanup.forEach((f) => { try { f(); } catch { /* a temp folder that Chrome still writes to: the OS removes it later */ } }); });

// ---------- demo worlds ----------

const put = (p, s) => { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, s); };
const repoDir = (p, files) => {
  mkdirSync(path.join(p, '.git'), { recursive: true });
  for (const [f, s] of Object.entries(files)) put(path.join(p, f), s);
};
/**
 * Copies the files the dashboard needs to run (apps/, scripts/, skills/, docs/ and
 * .claude/scripts/run-usage.mjs, which the insights ledger of the server imports) from this
 * checkout into dest. It skips the test folders of the apps (apps/<app>/test/) and every
 * node_modules/ folder. Gives the path of the copied server.
 */
export function copyDashboard(dest) {
  const apps = path.join(REPO, 'apps');
  const filter = (src) => {
    if (path.basename(src) === 'node_modules') return false;
    return !(path.basename(src) === 'test' && path.dirname(path.dirname(src)) === apps);
  };
  for (const dir of ['apps', 'scripts', 'skills', 'docs'])
    cpSync(path.join(REPO, dir), path.join(dest, dir), { recursive: true, filter });
  const usage = path.join('.claude', 'scripts', 'run-usage.mjs');
  mkdirSync(path.join(dest, path.dirname(usage)), { recursive: true });
  cpSync(path.join(REPO, usage), path.join(dest, usage));
  return path.join(dest, 'apps', 'dashboard', 'server.mjs');
}

// realpath: on macOS /var and /private/var both name the temp dir, and a mismatch
// lists every repo twice
const newHome = () => {
  const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'dash-shots-')));
  cleanup.push(() => rmSync(home, { recursive: true, force: true }));
  // the dashboard scans the folder its own repo sits in, so the copy lives in the fake ~/Workspace
  const script = copyDashboard(path.join(home, 'Workspace', 'claude-config'));
  mkdirSync(path.join(home, '.claude'), { recursive: true });
  return { home, ws: path.join(home, 'Workspace'), script };
};
const ALLOW = JSON.stringify({ permissions: { allow: ['Bash(npm test)'] } });
const SKILL = (n) => `---\nname: ${n}\n---\n`;

// Stands in for a headless Claude run: prints what Claude would do and exits 0. Like a real
// stream-json run it leaves a session id in the log and a transcript where claude keeps them,
// so the plan's session panel fills in. rate-limit-login finishes in seconds, the rest keep going.
const FAKE_RUN = `#!/usr/bin/env bash
case "$(basename "$2")" in rate-limit-login.md) d=0.5 ;; *) d=6 ;; esac
say() { printf '%s\\n' "$1"; sleep "$d"; }
id=$(uuidgen | tr 'A-Z' 'a-z')
dir="$HOME/.claude/projects/$(pwd | sed 's/[^a-zA-Z0-9]/-/g')"
mkdir -p "$dir" && echo '{}' > "$dir/$id.jsonl"
say "session  \\"session_id\\": \\"$id\\""
say "reading the plan  .plans/$(basename "$2")"
say "edit    src/auth/login.controller.ts"
say "create  src/auth/rate-limit.guard.ts"
say "create  test/auth/rate-limit.spec.ts"
say "run     npm test   48 passed, 0 failed"
say "review  no findings"
echo "done: ready for your review"
`;
const SUMMARIES = {
  'rate-limit-login': 'Anyone can try passwords on the login page as fast as they like, which makes guessing attacks cheap. This work allows five attempts per minute from one address and answers the sixth with a clear \u201ctoo many attempts\u201d error. It matters because it closes an easy way into customer accounts without bothering normal users.',
};

// no projects registered: three repos to find, one per readiness level
function onboardingWorld() {
  const w = newHome();
  const ready = path.join(w.ws, 'acme', 'storefront-api');
  repoDir(ready, {
    '.plans/checkout-idempotency-keys.md': '# Plan: Idempotency keys for checkout\n\nA retried checkout must not create a second order.\n\n## Steps\n\n1. Add the `idempotency_keys` table.\n2. Wrap the checkout handler in a lookup-or-create.\n3. Test that a repeat request returns the first order.\n',
    '.plans/split-inventory-reads.md': '# Plan: Split inventory reads\n\nMove stock reads to the replica.\n',
    '.plans/rate-limit-login.md': '# Plan: Rate-limit the login endpoint\n\nFive attempts per minute per IP address, then `429 Too Many Requests`.\n\n## Steps\n\n1. Add a rate-limit guard in `src/auth/`.\n2. Apply it to `POST /login`.\n3. Test that the sixth attempt in a minute fails.\n',
    '.plans/webhook-retry-backoff.md': '# Plan: Exponential backoff for webhook retries\n\nStop retrying failed webhooks every second.\n',
    '.claude/settings.json': ALLOW,
    '.claude/scripts/run-skill.sh': FAKE_RUN,
    '.claude/skills/implement/SKILL.md': SKILL('implement'),
    'CLAUDE.md': '# Rules\n',
  });
  repoDir(path.join(w.ws, 'acme', 'billing-service'), {
    '.plans/proration-on-plan-change.md': '# Plan: Proration on plan change\n',
    '.claude/settings.json': ALLOW,
    '.claude/scripts/run-skill.sh': '#!/usr/bin/env bash\n',
  });
  const bare = path.join(w.ws, 'legacy-admin');
  repoDir(bare, {});
  put(path.join(w.home, '.claude/pipeline-dashboard/state/storefront-api/plan-summaries.json'), JSON.stringify(SUMMARIES));
  return { ...w, ready, bare };
}

const CHECKOUT_PLAN = `# Plan: Idempotency keys for checkout

Repeated checkout submissions currently create duplicate orders when a client retries after a timeout. This plan adds an idempotency key to the checkout endpoint so a retry returns the original order instead of creating a new one.

## Scope

- Accept an \`Idempotency-Key\` header on \`POST /checkout\`.
- Persist the key with the resulting order id for 24 hours.
- Replay the stored response when the same key arrives again.

## Steps

1. Add the \`idempotency_keys\` table and its migration.
2. Wrap the checkout handler in a lookup-or-create around that table.
3. Return \`409\` when the same key is reused with a different request body.
4. Test a retried request, a reused key with a new body, and an expired key.
`;

// a working set: one pipeline project and one generic project, in every run state
function busyWorld() {
  const w = newHome();
  const store = path.join(w.ws, 'acme', 'storefront-api');
  const ts = (h, m) => `2026-08-25 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const report = (status, events) => `# Run report\n\n## Status: ${status}\n\n## Timeline\n\n` +
    events.map((e) => `- ${e}\n`).join('');
  repoDir(store, {
    '.claude/scripts/auto-pipeline.sh': '#!/usr/bin/env bash\n',
    '.claude/settings.json': ALLOW,
    'CLAUDE.md': '# Rules\n',
    '.plans/checkout-idempotency-keys.md': CHECKOUT_PLAN,
    '.plans/retire-legacy-cart-endpoint.md': '# Plan: Retire the legacy cart endpoint\n\nRemove `/v1/cart` after the last client moved to `/v2/cart`.\n',
    '.plans/split-inventory-reads.md': '# Plan: Split inventory reads\n\nMove stock reads to the read replica.\n',
    '.plans/webhook-retry-backoff.md': '# Plan: Exponential backoff for webhook retries\n\nStop retrying failed webhooks every second.\n',
    '.plans/auto-runs/checkout-idempotency-keys.md': report('IMPLEMENTING',
      [`${ts(9, 2)} worktree created`, `${ts(9, 31)} migration added, checkout handler rewritten`]),
    '.plans/auto-runs/retire-legacy-cart-endpoint.md': report('IMPLEMENTING', [`${ts(10, 4)} worktree created`]),
    '.plans/auto-runs/split-inventory-reads.md': report('VERIFIED', [`${ts(8, 15)} tests pass, review clean`]),
    '.plans/auto-runs/plan-summaries.json': JSON.stringify({
      'checkout-idempotency-keys': 'Right now, if a shopper’s connection drops while they are paying and their phone quietly sends the order a second time, they get charged twice. This work gives every checkout attempt a unique ticket number so a repeat attempt returns the original order instead of creating a new one. It matters because duplicate orders cost us refunds, support time and customer trust.',
    }),
    '.plans/.validations/checkout-idempotency-keys-validation-claude-1.md': '',
    '.plans/.validations/split-inventory-reads-validation-claude-1.md': '',
    '.plans/.validations/split-inventory-reads-validation-codex-1.md': '',
    '.plans/done/archive-old-coupons.md': '# Plan: Archive old coupons\n',
  });
  put(path.join(w.home, '.claude/pipeline-dashboard/state/storefront-api/plan-meta.json'), JSON.stringify({
    'checkout-idempotency-keys': { status: 'in-refinement', tags: ['db-migration', 'risky'] },
    'retire-legacy-cart-endpoint': { status: 'ready', tags: ['small', 'tech-debt'] },
    'split-inventory-reads': { status: 'ready', tags: ['big'] },
    'webhook-retry-backoff': { status: 'in-refinement', tags: [] },
  }));
  for (const s of ['checkout-idempotency-keys', 'retire-legacy-cart-endpoint', 'split-inventory-reads'])
    mkdirSync(path.join(w.ws, 'acme', 'worktrees', s), { recursive: true });

  const billing = path.join(w.ws, 'acme', 'billing-service');
  repoDir(billing, {
    '.claude/settings.json': ALLOW,
    '.claude/scripts/run-skill.sh': '#!/usr/bin/env bash\n',
    '.claude/skills/implement/SKILL.md': SKILL('implement'),
    '.claude/skills/review/SKILL.md': SKILL('review'),
    'CLAUDE.md': '# Rules\n',
    '.plans/proration-on-plan-change.md': '# Plan: Proration on plan change\n\nCharge the difference when a customer upgrades mid-cycle.\n',
    '.plans/invoice-pdf-localization.md': '# Plan: Localize invoice PDFs\n\nRender invoices in the customer’s language.\n',
    '.plans/dunning-email-schedule.md': '# Plan: Dunning email schedule\n\nRemind customers about failed payments on day 1, 3 and 7.\n',
  });

  // live runs: the dashboard checks a pipeline run with `pgrep -f "skill-auto-pipeline <slug>.md"`
  // and a generic run by its recorded pid, so park a sleeping process for each
  const idle = (...argv) => {
    const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 6e5)', ...argv], { stdio: 'ignore' });
    children.push(c);
    return c.pid;
  };
  idle('skill-auto-pipeline retire-legacy-cart-endpoint.md');
  const state = path.join(w.home, '.claude', 'pipeline-dashboard', 'state', 'billing-service');
  put(path.join(state, 'runs.json'), JSON.stringify({
    'proration-on-plan-change': { pid: idle(), label: 'Implement', startedAt: '2026-08-25T10:12:00.000Z', exitCode: null },
    'invoice-pdf-localization': { pid: 1, label: 'Implement', startedAt: '2026-08-25T07:40:00.000Z',
      exitCode: 0, finishedAt: '2026-08-25T08:02:00.000Z' },
  }));

  put(path.join(w.home, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [
    { name: 'storefront-api', client: 'Acme', root: store },
    { name: 'billing-service', client: 'Acme', root: billing, launchers: [
      { label: 'Implement', cmd: 'bash .claude/scripts/run-skill.sh implement {plan}' },
      { label: 'Parallel: worktree → implement → review',
        cmd: 'bash ~/Workspace/claude-config/scripts/worktree-run.sh --repo {root} --plan {plan} --prompt "/implement %PLAN%"' },
    ] },
  ] }));
  return w;
}

// ---------- the video world ----------

// Canned answers of the fake claude below: the first key the message holds picks the answer.
const CHAT_REPLIES = [
  ['most urgent', 'I read the 100 open tickets. The 3 most urgent, as sprint **checkout-week** (deadline Friday 18:00):\n\n' +
    '1. #41 Idempotent checkout (acme-api)\n2. #42 Rate-limit the login (acme-api)\n3. #43 Block a double click on Pay (acme-web)\n\n' +
    'Confirm it and I start the work.'],
  ['events since', 'Good morning. 3 PRs wait for you: #128, #129 and #57.'],
];
// Stands in for `claude -p` in stream-json mode (the conductor chat): answers the start-up
// question, then streams a canned answer word by word and writes the transcript where claude keeps it.
// It ends when the docs-media process ends (FAKE_OWNER_PID): the chat relays are detached.
const FAKE_CLAUDE = `#!/usr/bin/env node
if (process.env.FAKE_OWNER_PID) setInterval(() => { try { process.kill(+process.env.FAKE_OWNER_PID, 0); } catch { process.exit(0); } }, 2000).unref();
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), r = a.indexOf('--resume');
const id = r < 0 ? require('crypto').randomUUID() : a[r + 1];
const dir = path.join(process.env.HOME, '.claude', 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const log = (o) => { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, id + '.jsonl'), JSON.stringify(o) + '\\n'); };
const REPLIES = ${JSON.stringify(CHAT_REPLIES)};
const ev = (event) => out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event });
// the video decides when an answer starts: it waits for the file <DEMO_GH_DIR>/go, so the answer streams under its own caption
const answer = (q, c) => {
  const text = (REPLIES.find(([k]) => q.toLowerCase().includes(k)) || ['', 'Done.'])[1];
  out({ type: 'system', subtype: 'init', session_id: id, permissionMode: 'default' });
  // the conductor's first message starts with its long instructions (with temp paths): the transcript keeps the owner's words
  const own = q.startsWith('You are the conductor') ? [{ type: 'text', text: q.trim().split('\\n\\n').pop() }] : c;
  log({ type: 'user', message: { role: 'user', content: own }, timestamp: new Date().toISOString() });
  stream(text);
};
const stream = (text) => {
  if (process.env.DEMO_GH_DIR && !fs.existsSync(path.join(process.env.DEMO_GH_DIR, 'go'))) return setTimeout(() => stream(text), 100);
  ev({ type: 'message_start' });
  const words = text.split(/(?<= )/);
  let i = 0;
  const tick = setInterval(() => {
    if (i < words.length) return ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: words.slice(i, i += 3).join('') } });
    clearInterval(tick);
    log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }],
      usage: { input_tokens: 2, cache_creation_input_tokens: 8, cache_read_input_tokens: 24000, output_tokens: 400 } } });
    out({ type: 'assistant', session_id: id, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    out({ type: 'result', subtype: 'success', is_error: false, session_id: id, total_cost_usd: 0.01 });
  }, 70);
};
const handle = (j) => {
  if (j.type === 'control_request' && j.request.subtype === 'initialize')
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id, response: {
      commands: [], models: [{ value: 'default', displayName: 'Default' }] } } });
  if (j.type === 'control_request')
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id,
      response: j.request.subtype === 'get_context_usage' ? { totalTokens: 24000, maxTokens: 200000 } : {} } });
  if (j.type === 'user') { const c = j.message.content; answer(String(c[c.length - 1].text || ''), c); }
};
let buf = '';
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) handle(JSON.parse(l)); }
});
process.stdin.on('end', () => process.exit(0));
`;
// Stands in for the gh CLI: the PR list of a repo is <DEMO_GH_DIR>/<repo folder>.json (already in
// the shape of the dashboard's --jq filter), and every other call gets an empty list.
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const f = path.join(process.env.DEMO_GH_DIR, path.basename(process.cwd()) + '.json');
process.stdout.write(a[0] === 'api' && /\\/pulls\\?/.test(a[1] || '') && fs.existsSync(f) ? fs.readFileSync(f) : '[]');
`;

const SPRINT = 'checkout-week';
// the sprint's plans: slug -> [project, ticket, PR number, PR title]
const SPRINT_PLANS = {
  'checkout-idempotency-keys': ['acme-api', '#41', 128, 'Idempotency keys for checkout'],
  'rate-limit-login': ['acme-api', '#42', 129, 'Rate-limit the login endpoint'],
  'checkout-double-click': ['acme-web', '#43', 57, 'Block a double click on Pay'],
};

// one product (Acme): a backend (acme-api) and a frontend (acme-web), plus one bare repo, nothing registered
// yet; fake claude and gh on PATH
function videoWorld() {
  const w = newHome();
  const PIPE = '#!/usr/bin/env bash\n';
  const api = path.join(w.ws, 'acme', 'acme-api');
  repoDir(api, {
    '.plans/checkout-idempotency-keys.md': CHECKOUT_PLAN,
    '.plans/rate-limit-login.md': '# Plan: Rate-limit the login endpoint\n\nFive attempts per minute per IP address, then `429 Too Many Requests`.\n',
    '.plans/webhook-retry-backoff.md': '# Plan: Exponential backoff for webhook retries\n\nStop retrying failed webhooks every second.\n',
    '.plans/split-inventory-reads.md': '# Plan: Split inventory reads\n\nMove stock reads to the read replica.\n',
    '.claude/scripts/auto-pipeline.sh': PIPE,
    '.claude/settings.json': ALLOW,
    'CLAUDE.md': '# Rules\n',
  });
  const web = path.join(w.ws, 'acme', 'acme-web');
  repoDir(web, {
    '.plans/checkout-double-click.md': '# Plan: Block a double click on Pay\n\nDisable the Pay button while the checkout request runs.\n',
    '.plans/order-status-page.md': '# Plan: Order status page\n\nShow the order state and the delivery date.\n',
    '.plans/dark-mode.md': '# Plan: Dark mode\n\nFollow the system color scheme.\n',
    '.claude/scripts/auto-pipeline.sh': PIPE,
    '.claude/settings.json': ALLOW,
    'CLAUDE.md': '# Rules\n',
  });
  const bare = path.join(w.ws, 'legacy-admin');
  repoDir(bare, {});

  const bin = path.join(w.home, 'demo-bin'), gh = path.join(w.home, 'demo-gh');
  put(path.join(bin, 'claude'), FAKE_CLAUDE);
  put(path.join(bin, 'gh'), FAKE_GH);
  execFileSync('chmod', ['755', path.join(bin, 'claude'), path.join(bin, 'gh')]);
  mkdirSync(gh, { recursive: true });

  // the test line of the copy: a throwaway pool, never the real ~/.cache/claude-check-slots
  const pool = path.join(w.home, 'check-slots');
  return { ...w, api, web, bare, gh,
    env: { PATH: bin + ':' + process.env.PATH, DEMO_GH_DIR: gh, FAKE_OWNER_PID: String(process.pid),
           CHECK_SLOT_DIR: pool, DASH_STATE_CACHE_MS: '0' } };
}

// ---------- dashboard + Chrome ----------

let nextPort = 4970;
async function startDashboard(world) {
  const port = nextPort++;
  const c = spawn(process.execPath, [world.script], {
    // DASH_USAGE_URL=off: the usage pill reads the login from the macOS Keychain, so a fake HOME would still show the real account
    env: { ...process.env, HOME: world.home, DASH_PORT: String(port), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1',
           DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_USAGE_URL: 'off', ...(world.env || {}) },
    stdio: 'ignore',
  });
  children.push(c);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(base + '/api/state')).ok) return { base, stop: () => c.kill('SIGKILL') }; } catch {}
    await sleep(100);
  }
  throw new Error('dashboard did not start');
}

async function openChrome() {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'dash-shots-chrome-'));
  cleanup.push(() => rmSync(profile, { recursive: true, force: true }));
  const c = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  children.push(c);
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    try { port = readFileSync(portFile, 'utf8').split('\n')[0]; } catch { await sleep(100); }
  }
  if (!port) throw new Error('Chrome did not open its DevTools port');
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const listeners = {};
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method) return listeners[m.method]?.(m.params);
    if (!pending.has(m.id)) return;
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(expr + '\n' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const until = async (expr, what = expr) => {
    for (let i = 0; i < 100; i++) { if (await js(expr)) return; await sleep(100); }
    throw new Error('timed out waiting for ' + what);
  };
  const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
  return {
    async open(url, theme) {
      // with nothing saved in localStorage, the dashboard follows the system color scheme
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      await send('Page.navigate', { url });
      await until(`document.readyState === 'complete' && document.documentElement.dataset.theme === '${theme}'`,
        theme + ' page load');
    },
    js, until, send,
    on: (method, fn) => { listeners[method] = fn; },
    waitFor: (sel) => until(`!!${q(sel)}`, sel),
    click: (sel) => js(`${q(sel)}.click()`),
    async shot(file, sel) {
      await sleep(500);   // let transitions settle
      let clip;
      if (sel) clip = { ...(await js(`(() => { const b = ${q(sel)}.getBoundingClientRect();
        return { x: b.x, y: b.y, width: b.width, height: b.height }; })()`)), scale: 1 };
      const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
      writeFileSync(path.join(DOCS, file), Buffer.from(data, 'base64'));
      console.log('  docs/' + file);
    },
  };
}

// ---------- shots ----------

async function onboardingShots(b, theme) {
  const w = onboardingWorld();
  const d = await startDashboard(w);
  const f = (n) => `add-project-${n}-${theme}.png`;
  await b.open(d.base + '/dashboard', theme);
  await b.waitFor('#onb.open');
  await b.shot(f('1-guide'));

  await b.click('#onbnext');
  await b.waitFor('.prow');
  await b.shot(f('2-repos'), '.onb-box');

  const row = `.prow-head[data-card="${w.bare}"]`;
  await b.click(row);
  await b.waitFor('.prow-body');
  await b.js(`document.querySelector(${JSON.stringify(row)}).scrollIntoView({ block: 'start' })`);
  await b.shot(f('3-fixes'), '.onb-box');
  await b.click(row);

  await b.click(`[data-add="${w.ready}"]`);
  await b.until(`[...document.querySelectorAll('#onbbody h3')].some((h) => h.textContent === 'Added')`, 'Added list');
  await b.js(`document.getElementById('onbbody').scrollTo(0, 0)`);
  await b.shot(f('4-added'), '.onb-box');

  await b.click('#onbnext');
  await b.waitFor('#tournext');
  await b.shot(f('5-tour'));
  d.stop();
}

async function dashboardShots(b, theme) {
  const w = busyWorld();
  const d = await startDashboard(w);
  await b.open(d.base + '/dashboard', theme);
  await b.waitFor('[data-go="storefront-api/checkout-idempotency-keys"]');
  await b.click('[data-go="storefront-api/checkout-idempotency-keys"]');
  await b.waitFor('#detail .summary');
  await b.shot(`plans-dashboard-${theme}.png`);

  // a page function is not a global of the module page: open the launcher drawer as a user does (⚙ Settings, then ⚙ Edit launchers)
  await b.click('#settingsbtn');
  await b.waitFor('#logbody [data-lset="billing-service"]');
  await b.click('#logbody [data-lset="billing-service"]');
  await b.until(`document.body.innerText.includes('Parallel: worktree')`, 'launcher drawer');
  await b.shot(`plans-dashboard-launchers-${theme}.png`);
  d.stop();
}

// ---------- video ----------

// Headless Chrome draws no pointer, captions or title cards, so the page gets them.
// They hang off <html>, not <body>: the zoom scales <body>, and the overlay must not scale with it.
const OVERLAY = `(() => {
  if (document.getElementById('demo-cursor')) return;
  const st = document.createElement('style');
  st.textContent =
    'body{transform-origin:0 0;transition:transform .9s cubic-bezier(.45,0,.2,1)}' +
    '#demo-cursor{position:fixed;left:800px;top:600px;width:26px;height:26px;margin:-13px 0 0 -13px;' +
    'border-radius:50%;background:rgba(139,92,246,.35);border:2px solid #8b5cf6;z-index:2147483644;pointer-events:none;' +
    'transition:left .8s ease-in-out,top .8s ease-in-out,transform .15s}' +
    '#demo-cursor.down{transform:scale(.7);background:rgba(139,92,246,.7)}' +
    // bottom left, as one place for every beat: the dock (the conductor, Confirm, Merge) is on the right
    // above the cards too: the "meet" line is a caption over the logo card
    '#demo-cap{position:fixed;left:60px;bottom:50px;max-width:1000px;z-index:2147483647;pointer-events:none;' +
    'background:rgba(15,15,25,.92);color:#fff;font:600 22px/1.35 system-ui,sans-serif;padding:14px 24px;border-radius:14px;' +
    'box-shadow:0 8px 30px rgba(0,0,0,.4);transition:opacity .3s;opacity:0}' +
    '#demo-card{position:fixed;inset:0;z-index:2147483645;display:flex;flex-direction:column;align-items:center;' +
    'justify-content:center;gap:18px;background:#0d0d14;color:#fff;font-family:system-ui,sans-serif;' +
    'transition:opacity .6s;opacity:0;pointer-events:none}' +
    '#demo-card>div{display:flex;flex-direction:column;align-items:center;gap:18px;transition:opacity .6s}' +
    '#demo-card h1{margin:0;font-size:64px;letter-spacing:-1px}#demo-card p{margin:0;max-width:1000px;font-size:28px;line-height:1.35;color:#b8b8cc}' +
    '#demo-card small{font-size:18px;color:#8b5cf6;font-weight:600;letter-spacing:2px;text-transform:uppercase}' +
    '#demo-card small.bad{color:#f87171}' +
    '#demo-card img.logo{width:120px;height:120px}#demo-card .url{color:#fff;font-weight:600}#demo-card p.fs{font-size:18px;color:#8b8ba0}' +
    '.demo-term{width:860px;background:#16161f;border:1px solid #2a2a3a;border-radius:12px;overflow:hidden;' +
    'box-shadow:0 20px 60px rgba(0,0,0,.5);text-align:left}' +
    '.demo-term .bar{padding:10px 14px;background:#1e1e2a;color:#77778a;font:13px ui-monospace,monospace}' +
    '.demo-term pre{margin:0;padding:18px 22px;height:250px;font:17px/1.6 ui-monospace,monospace;color:#d8d8e8;white-space:pre-wrap}' +
    '.demo-term .ask{color:#fbbf24}.demo-term .dim{color:#77778a}' +
    '.demo-repos{display:flex;gap:22px}.demo-repo{width:300px;background:#16161f;border:1px solid #2a2a3a;border-radius:12px;' +
    'padding:16px 18px;text-align:left;font:15px/2 ui-monospace,monospace;color:#d8d8e8}' +
    '.demo-repo b{display:block;font:600 16px system-ui,sans-serif;color:#fff;margin-bottom:6px}' +
    '.demo-repo i{float:right;font-style:normal;color:#f87171;font-weight:700}' +
    // the demo repos were never set up with /bootstrap-project: its chip would only distract
    // the window desk of the problem scene: one window lights up at a time, as when a person switches
    '.demo-desk{display:grid;grid-template-columns:repeat(3,330px);gap:20px}' +
    '.demo-win{background:#16161f;border:1px solid #2a2a3a;border-radius:10px;overflow:hidden;text-align:left;opacity:.35;' +
    'transform:scale(.96);transition:opacity .15s,transform .15s,border-color .15s,box-shadow .15s}' +
    '.demo-win.on{opacity:1;transform:scale(1.04);border-color:#8b5cf6;box-shadow:0 0 0 2px rgba(139,92,246,.5),0 16px 40px rgba(0,0,0,.6)}' +
    '.demo-win .bar{padding:8px 12px;background:#1e1e2a;color:#b8b8cc;font:600 13px system-ui,sans-serif;white-space:nowrap}' +
    '.demo-win .bar i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#3a3a4a;margin-right:5px}' +
    '.demo-win.code .bar{background:#1f2a3a}.demo-win.gh .bar{background:#22272e}' +
    '.demo-win pre{margin:0;padding:12px 14px;height:62px;font:14px/1.6 ui-monospace,monospace;color:#d8d8e8;white-space:pre-wrap}' +
    '.demo-win .ask{color:#fbbf24}.demo-win .dim{color:#77778a}' +
    '.chip.warn[data-bscopy]{display:none!important}' +
    // the "Run needs you" alerts would cover the checklist
    '#toastList,#toastPill{display:none!important}';
  document.head.appendChild(st);
  for (const id of ['demo-cursor', 'demo-cap', 'demo-card']) {
    const d = document.createElement('div'); d.id = id; document.documentElement.appendChild(d);
  }
})()`;

async function demoVideo(b) {
  const ffmpeg = process.env.FFMPEG || 'ffmpeg';
  try { execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { stdio: 'pipe' }).toString().includes('libx264') || (() => { throw 0; })(); }
  catch { console.error('The video needs ffmpeg with libx264: brew install ffmpeg (or set FFMPEG=/path/to/ffmpeg)'); process.exit(1); }

  const frames = mkdtempSync(path.join(os.tmpdir(), 'dash-video-'));
  cleanup.push(() => rmSync(frames, { recursive: true, force: true }));

  // frames arrive only when the screen changes; each is held until the next one arrives
  const shots = [];
  let clockOff = Infinity;
  b.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    b.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const f = path.join(frames, String(shots.length).padStart(5, '0') + '.jpg');
    writeFileSync(f, Buffer.from(data, 'base64'));
    if (cutNext && shots.length) { shots.at(-1).cut = cutAt; cutNext = false; }
    shots.push({ f, t: metadata.timestamp });
    // the frame clock (Chrome) and this process's clock can differ: the smallest gap is the offset (plus a few ms of delivery)
    clockOff = Math.min(clockOff, Date.now() / 1000 - metadata.timestamp);
  });
  const record = () => b.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H });

  const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
  const cap = (text) => b.js(`(() => { const c = document.getElementById('demo-cap');
    if (${JSON.stringify(text)}) c.textContent = ${JSON.stringify(text)}; c.style.opacity = ${text ? 1 : 0}; })()`);
  const card = (small, title, sub) => b.js(`(() => { const c = document.getElementById('demo-card');
    c.innerHTML = '<small>${small}</small><h1>${title}</h1><p>${sub}</p>'; c.style.opacity = 1; })()`);
  const uncard = () => b.js(`document.getElementById('demo-card').style.opacity = 0`);
  // change the full-screen card's content: the dark background stays, only the content fades,
  // so the page underneath never shows between scenes
  const scene = async (html) => {
    await b.js(`(() => { const c = document.getElementById('demo-card'); c.style.opacity = 1;
      if (c.firstChild) c.firstChild.style.opacity = 0; })()`);
    await sleep(650);
    await b.js(`(() => { const c = document.getElementById('demo-card');
      c.innerHTML = '<div style="opacity:0">' + ${JSON.stringify(html)} + '</div>';
      requestAnimationFrame(() => requestAnimationFrame(() => { c.firstChild.style.opacity = 1; })); })()`);
    await sleep(650);
  };
  // ---- the voice: macOS `say`, one clip per line; each caption is exactly its spoken line ----
  const LINES = {
    hook: 'Coding agents are fast. But you babysit them.',
    babysit: 'They keep asking obvious questions and waiting for your approval.',
    windows: "A frontend, a backend, six different windows. And you're the one keeping everything together.",
    meet: "That's why we built Shipyard. One place for all your projects, with a conductor coordinating your agents.",
    repos: "Let me show you how it works. I've got a project with two repositories, one for the frontend and one for the backend.",
    group: 'I add them both to a group, so Shipyard can treat them as one product.',
    tickets: "Across both repositories, we've got a hundred open tickets on GitHub.",
    ask: "Now, instead of going through them one by one, I'll just ask the conductor to pick the three most urgent and plan this week's sprint.",
    answer: 'It goes through the tickets, picks the priorities, and puts together a sprint.',
    confirm: "Once I'm happy with the plan, I hit confirm. The agents start working in parallel, each in its own worktree. And I can walk away.",
    morning: 'When I come back the next morning...',
    prs: "I've got three pull requests waiting for me. Instead of managing agents all night, I can simply review their work and merge.",
    end: "And that's Shipyard. You can get it up and running with just three commands. Or simply ask your AI to compare your current workflow with what's in this repository.",
    thanks: 'Thanks for watching!',
  };


  // DEMO_TEMPO slows or speeds a clip without a pitch change (ffmpeg atempo): Premium voices ignore `say -r`
  const VOICE = process.env.DEMO_VOICE || 'Samantha', RATE = String(process.env.DEMO_RATE || 175), TEMPO = +(process.env.DEMO_TEMPO || 1);
  const FFPROBE = process.env.FFPROBE || 'ffprobe';
  const clips = {};
  let hasSay = false;
  try { execFileSync('say', ['-v', '?'], { stdio: 'pipe' }); hasSay = true; } catch {}
  if (!hasSay) console.log('  no macOS say: the video has no voice');
  else for (const [k, text] of Object.entries(LINES)) {
    const f = path.join(frames, 'line-' + k + '.aiff');
    try { execFileSync('say', ['-v', VOICE, '-r', RATE, '-o', f, text], { stdio: 'pipe' }); }
    catch (e) { console.error(`say could not use the voice "${VOICE}": ${String(e.stderr || e.message).trim()}`); process.exit(1); }
    if (TEMPO !== 1) {
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', f, '-filter:a', `atempo=${TEMPO}`, f.replace(/\.aiff$/, '-t.aiff')]);
      cpSync(f.replace(/\.aiff$/, '-t.aiff'), f);
    }
    const sec = +execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim();
    clips[k] = { f, ms: Math.round(sec * 1000) };
  }
  // the clips in the order they play, with their start in wall time (seconds, the clock of the screencast frames)
  const spoken = [];
  /** Starts the clip of line k now; gives its length in ms (0 with no voice). */
  const voice = (k) => { const c = clips[k]; if (!c) return 0; spoken.push({ k, f: c.f, at: Date.now() / 1000, vn: videoNow() }); return c.ms; };
  // a time of this process in the frame clock
  const frameTime = (at) => at - (Number.isFinite(clockOff) ? clockOff : 0);
  // the time the recording was paused: a hold counts video time, not the cut-out waits
  let pausedMs = 0, pausedAt = 0;
  const videoNow = () => Date.now() - pausedMs;
  // the Shipyard logo for the cards (apps/dashboard/page/icon.svg), inline
  const LOGO = '<img class="logo" alt="" src="data:image/svg+xml;base64,' +
    readFileSync(path.join(REPO, 'apps', 'dashboard', 'page', 'icon.svg')).toString('base64') + '">';

  const termLine = (html) => b.js(`document.getElementById('demo-tty').insertAdjacentHTML('beforeend', ${JSON.stringify(html + '\n')})`);

  // camera: scale <body> so everything matching sel fills the screen (up to max), centred,
  // never past the page edge
  let cam = { s: 1, tx: 0, ty: 0 };
  // fillH: the share of the screen height the target may fill (a tall target needs more than the default)
  const zoom = async (sel, max = 1.8, fillH = 0.8) => {
    await b.waitFor(sel);
    const r = await b.js(`(() => {
      const rs = [...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.getBoundingClientRect());
      const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top));
      return [l, t, Math.max(...rs.map((r) => r.right)) - l, Math.max(...rs.map((r) => r.bottom)) - t]; })()`);
    const [x, y, w, h] = [(r[0] - cam.tx) / cam.s, (r[1] - cam.ty) / cam.s, r[2] / cam.s, r[3] / cam.s];
    const s = Math.max(1, Math.min(max, (W * 0.9) / w, (H * fillH) / h));
    const clamp = (v, lo) => Math.min(0, Math.max(lo, v));
    cam = { s, tx: clamp(W / 2 - (x + w / 2) * s, W - W * s), ty: clamp(H / 2 - (y + h / 2) * s, H - H * s) };
    await b.js(`document.body.style.transform = 'translate(${cam.tx}px, ${cam.ty}px) scale(${s})'`);
    await sleep(1000);
  };
  const unzoom = async () => {
    cam = { s: 1, tx: 0, ty: 0 };
    await b.js(`document.body.style.transform = ''`);
    await sleep(1000);
  };
  const point = async (sel) => {
    await b.waitFor(sel);
    await b.js(`${q(sel)}.scrollIntoView({ block: 'nearest' })`);
    await b.js(`(() => { const r = ${q(sel)}.getBoundingClientRect(), c = document.getElementById('demo-cursor');
      c.style.left = (r.left + Math.min(r.width / 2, 120)) + 'px'; c.style.top = (r.top + r.height / 2) + 'px'; })()`);
    await sleep(950);
  };
  const click = async (sel) => {
    await point(sel);
    await b.js(`document.getElementById('demo-cursor').classList.add('down')`);
    await sleep(150);
    await b.js(`document.getElementById('demo-cursor').classList.remove('down'); ${q(sel)}.click()`);
  };
  // a pause cuts the waiting out of the video: the frame before the cut is held for a moment only
  let cutNext = false;
  // the frame before a cut holds until the pause itself (in the frame clock), so video time matches videoNow()
  let cutAt = 0;
  const pause = () => { pausedAt = Date.now(); cutAt = frameTime(pausedAt / 1000); return b.send('Page.stopScreencast'); };
  const resume = () => { pausedMs += Date.now() - pausedAt; pausedAt = 0; cutNext = true; return record(); };
  // runs fn with the recording paused: the server's work (an add, a poll, a chat start) never shows as a wait
  const cut = async (fn) => { await pause(); await fn(); await resume(); };
  // DEMO_SNAPS=<dir>: a PNG of each caption, to check the scenes without the video
  let snapN = 0;
  const snap = async (name) => {
    if (!process.env.DEMO_SNAPS) return;
    await sleep(300);
    const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(process.env.DEMO_SNAPS, String(++snapN).padStart(2, '0') + '-' + name + '.png'), Buffer.from(data, 'base64'));
  };
  const say = async (text, name) => { await cap(text); if (name) await snap(name); };
  const type = async (sel, text) => {
    await point(sel);
    // calm, about 25 characters a second: 2 characters per step, each step 80 ms with the page's own time
    const start = Date.now();
    for (let i = 2; i <= text.length + 1; i += 2) {
      await b.js(`(() => { const t = ${q(sel)}; t.focus(); t.value = ${JSON.stringify(text)}.slice(0, ${i}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(Math.max(0, start + i * 40 - Date.now()));
    }
    await b.js(`(() => { const t = ${q(sel)}; t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  };
  const api = (route, body) => fetch(vd.base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body) }).then((r) => r.json());

  // ---- add projects, group them, a sprint from the conductor, the morning message, the PRs ----
  const vw = videoWorld();
  const vd = await startDashboard(vw);

  await b.open(vd.base + '/dashboard', 'dark');
  await b.waitFor('#onb.open');
  await b.js(OVERLAY);
  await b.js(`(() => { const c = document.getElementById('demo-card'); c.style.transition = 'none'; c.style.opacity = 1;
    c.offsetHeight; c.style.transition = ''; })()`);
  await record();

  // ---- the timeline: the voice is the clock ----
  // Each line starts GAP ms (video time) after the last one ends, never during a cut, with its caption. The actions of a
  // beat start LEAD ms after its line (a J-cut: the voice leads the picture) and after the actions of the beat before, and
  // run in the background, so a slow action delays only its picture, never the next line. Server waits inside an action
  // are cut out; video time (videoNow) leaves them out too, so the voice stays in step with the picture.
  const GAP = 400, LEAD = 350;
  let voiceEnd = 0, lineAt = 0, pending = Promise.resolve();
  /** Starts line k `gap` ms after the last line ends, with its caption (or none on a card that shows the text). */
  const line = async (k, caption = true, gap = GAP) => {
    while (pausedAt || videoNow() < voiceEnd + gap) await sleep(15);
    await cap(caption ? LINES[k] : '');
    lineAt = videoNow();
    const ms = voice(k);
    voiceEnd = lineAt + (ms || 2500 + 300 * LINES[k].split(/\s+/).length);
  };
  /** One story beat: line k, then its actions in the background, LEAD ms later and after the actions before. */
  const beat = async (k, name, action, caption = true) => {
    await line(k, caption);
    const before = pending, at = lineAt;
    pending = (async () => {
      await before;
      await sleep(Math.max(0, at + LEAD - videoNow()));
      if (name) await snap(name);
      if (action) await action(at);
    })();
  };

  // ---- the problem: the hook from the first second ----
  const hookScene = scene('<small class="bad">The problem</small><h1>You babysit it</h1>' +
    '<div class="demo-term"><div class="bar">claude — acme-api</div><pre id="demo-tty"></pre></div>' +
    '<p id="demo-sub" style="opacity:0;transition:opacity .5s">' + LINES.babysit + '</p>');
  await sleep(300);
  // the terminal lines start under the hook and run on under the next line
  await beat('hook', null, async () => {
    await hookScene;
    for (const l of [
      '<span class="dim">&gt;</span> Implement .plans/rate-limit-login.md',
      '⏺ Edit src/auth/login.controller.ts',
      '  <span class="ask">Allow this edit? (y/n)</span> y',
      '⏺ Bash(npm test)',
      '  <span class="ask">Allow this command? (y/n)</span> █',
    ]) { await termLine(l); await sleep(750); }
  }, false);
  await line('babysit', false);
  // the subtitle is the spoken line: it comes with the voice, while the lines still appear
  await b.js(`document.getElementById('demo-sub').style.opacity = 1`);

  const win = (kind, title, body) => '<div class="demo-win ' + kind + '"><div class="bar"><i></i><i></i><i></i>' + title + '</div><pre>' + body + '</pre></div>';
  await beat('windows', null, async () => {
  await scene('<small class="bad">The problem</small><h1>You jump between windows</h1><div class="demo-desk">' +
    win('term', 'terminal — acme-api', '⏺ Edit checkout.controller.ts\n<span class="ask">Allow this edit? (y/n)</span>') +
    win('code', 'VS Code — acme-api', '<span class="dim">42</span> async checkout(req) {\n<span class="dim">43</span>   const order = …') +
    win('gh', 'github.com — PR #128', 'Review requested\n<span class="ask">2 checks failing</span>') +
    win('term', 'terminal — acme-web', '⏺ Bash(npm run build)\n<span class="ask">Allow this command? (y/n)</span>') +
    win('code', 'VS Code — acme-web', '<span class="dim">17</span> function PayButton() {\n<span class="dim">18</span>   const [busy, …') +
    win('term', 'terminal — npm test', '46 passed\n<span class="ask">2 failed</span>') +
    '</div><p>' + LINES.windows + '</p>');
  // a calm switch under the line: one window after another
  for (const i of [0, 2, 4]) {
    await b.js(`document.querySelectorAll('.demo-win').forEach((w, n) => w.classList.toggle('on', n === ${i}))`);
    await sleep(1100);
  }
  }, false);

  // ---- the turn: the logo card comes in under "That's why we built Shipyard" ----
  await beat('meet', 'meet', async () => {
    await scene(LOGO + '<h1>Shipyard</h1>');
    // the repo list opens behind the card, so the guide's first page never shows
    await b.click('#onbnext');
    await cut(() => b.waitFor('.prow'));
  });

  // ---- the story ----
  await beat('repos', 'repos', async () => {
    await uncard();
    await zoom('#onbbody', 1.5);
    await b.js(`document.getElementById('onbbody').scrollTo(0, 0)`);
    for (const [n, root] of [vw.web, vw.api].entries()) {
      await click(`[data-add="${root}"]`);
      // each added repo gets a lowercase "added" mark in the Added list
      await cut(() => b.until(`(document.getElementById('onbbody').innerText.match(/\\badded\\b/g) || []).length >= ${n + 1}`, 'Added list'));
      await sleep(400);
    }
  });

  await beat('group', 'group', async () => {
    // the zoom-out runs while the cursor moves to the group button
    cam = { s: 1, tx: 0, ty: 0 };
    await b.js(`document.body.style.transform = ''`);
    await b.click('#onbskip');
    await click('.grpadd[data-grpadd="Acme"]');
    await b.waitFor('#grpdlg[open]');
    await sleep(400);
    await click('#grpform button[type=submit]');
    await cut(async () => {
      await b.until(`!document.querySelector('#grpdlg[open]')`, 'group dialog closed');
      await b.waitFor('#ckdock .dchat [data-c="cin"]');
      // the dock and the checklist draw after the save: go on when both are ready
      await b.waitFor('#ckCond');
      await b.until(`!/loading…/.test(document.body.innerText)`, 'checklist loaded');
    });
  });

  await beat('tickets', 'tickets', null);

  await beat('ask', 'ask', async () => {
    await click('#ckCond');
    await cut(() => sleep(1200));
    await type('#ckdock .dchat [data-c="cin"]', 'Pick the 3 most urgent tickets and plan a sprint for this week.');
    await click('#ckdock .dchat [data-c="cgo"]');
    // the message lands in the chat once the session has started and written it (up to 30 s on a busy machine);
    // the answer waits for its own line
    await cut(async () => {
      for (let i = 0; i < 300 && !(await b.js(`(document.querySelector('#ckdock .dchat')?.innerText || '').includes('plan a sprint for this week')`)); i++) await sleep(100);
    });
  });

  const confirmSel = `#ckdock [data-sprint-act="active"][data-sprint="${SPRINT}"]`;
  await beat('answer', 'answer', async () => {
    writeFileSync(path.join(vw.gh, 'go'), '');
    await b.until(`(document.querySelector('#ckdock .dchat')?.innerText || '').includes('I start the work')`, 'conductor answer');
    // what the conductor's `dash propose-sprint` would save
    const deadline = new Date(Date.now() + 3 * 864e5);
    const p2 = (n) => String(n).padStart(2, '0');
    const sp = await api('/api/sprint', { group: 'acme', name: SPRINT, goal: 'Checkout is safe to retry and to click twice; logins cannot be guessed fast',
      deadline: `${deadline.getFullYear()}-${p2(deadline.getMonth() + 1)}-${p2(deadline.getDate())} 18:00`,
      tickets: Object.values(SPRINT_PLANS).map(([proj, ticket, , title]) => `${ticket} ${title} @${proj}`) });
    if (!sp.ok) throw new Error('sprint: ' + JSON.stringify(sp));
    for (const [slug, [proj, ticket]] of Object.entries(SPRINT_PLANS)) {
      const f = path.join(proj === 'acme-api' ? vw.api : vw.web, '.plans', slug + '.md');
      const [title, ...rest] = readFileSync(f, 'utf8').split('\n');
      writeFileSync(f, [title, '', `- **Tickets**: ${ticket}`, `- **Sprint**: ${SPRINT}`, ...rest].join('\n'));
    }
    await cut(() => b.until(`!!document.querySelector(${JSON.stringify(confirmSel)})`, 'confirm button'));
  });

  const runs = {};
  await beat('confirm', 'confirm', async (at) => {
    await zoom('#ckdock .dck', 1.6);
    await point(confirmSel);
    // the click lands on "I hit confirm" (about 2.3 s into the line)
    await sleep(Math.max(0, at + 2300 - videoNow()));
    await click(confirmSel);
    // each plan runs the pipeline in its own worktree: a live process per run, as the dashboard checks it
    const ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
    for (const [slug, [proj]] of Object.entries(SPRINT_PLANS)) {
      const root = proj === 'acme-api' ? vw.api : vw.web;
      put(path.join(root, '.plans', 'auto-runs', slug + '.md'), `# Run report\n\n## Status: IMPLEMENTING\n\n## Timeline\n\n- ${ts} worktree created\n`);
      mkdirSync(path.join(vw.ws, 'acme', 'worktrees', slug), { recursive: true });
      const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 6e5)', `skill-auto-pipeline ${slug}.md`], { stdio: 'ignore' });
      children.push(c);
      runs[slug] = c;
    }
    await cut(() => b.until(`document.querySelectorAll('#runstrip .rp').length >= 3`, 'runs in the running strip'));
    await unzoom();
    await zoom('#runstrip', 1.6);
    await snap('running');
  });

  // ---- the next morning: a deliberate short pause before it ----
  await line('morning', false, 800);
  await pending;
  await b.js(`document.getElementById('demo-card').innerHTML = ''`);
  // the card text is the spoken line
  const morningCard = scene('<h1>' + LINES.morning.replace('...', '…') + '</h1>');
  await sleep(600);
  await unzoom();
  await morningCard;
  // overnight, behind the card: each run ends with a PR (the PR list is read once a minute, so the wait is cut out),
  // and the dashboard's events reach the conductor, which answers with the morning message
  await pause();
  const ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const now = new Date().toISOString();
  const prs = {};
  for (const [slug, [proj, ticket, number, title]] of Object.entries(SPRINT_PLANS)) {
    runs[slug].kill('SIGKILL');
    (prs[proj] = prs[proj] || []).push({ number, title: `${title} (${ticket})`, url: `https://github.com/acme/${proj}/pull/${number}`,
      isDraft: true, headRefName: 'auto/' + slug, headRefOid: 'a1b2c3' + number, baseRefName: 'main', baseRefOid: 'f0e1d2',
      state: 'OPEN', mergedAt: null, createdAt: now, closedAt: null });
    const root = proj === 'acme-api' ? vw.api : vw.web;
    put(path.join(root, '.plans', 'auto-runs', slug + '.md'), `# Run report\n\n## Status: SHIPPED\n\n- **Outcome**: needs-you\n\n## Timeline\n\n- ${ts} worktree created\n- ${ts} draft PR opened\n`);
  }
  for (const [proj, list] of Object.entries(prs)) writeFileSync(path.join(vw.gh, proj + '.json'), JSON.stringify(list));
  for (let i = 0; i < 90 && !(await b.js(`['#128', '#129', '#57'].every((n) => (document.body.innerText || '').includes('PR ' + n))`)); i++) await sleep(1000);
  // the events message as the dashboard sends it (EVENTS_HEAD of features/conductor/conductor.mjs): the chat tags it "event"
  const events = 'Events since 18:00\n' + Object.entries(SPRINT_PLANS).map(([slug, [proj, , number]]) => `- ${proj}: PR #${number} opened (${slug})`).join('\n');
  await b.js(`(() => { const t = document.querySelector('#ckdock .dchat [data-c="cin"]');
    t.value = ${JSON.stringify(events)}; t.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#ckdock .dchat [data-c="cgo"]').click(); })()`);
  for (let i = 0; i < 30 && !(await b.js(`(document.querySelector('#ckdock .dchat')?.innerText || '').includes('3 PRs wait for you')`)); i++) await sleep(500);
  await b.js(`document.querySelector('.grpopen[data-ckgroup="acme"]').click()`);
  await sleep(2500);
  await b.js(`(() => { const a = [...document.querySelectorAll('#ckdock .dchat .amsg.agent')].pop(); if (a) a.id = 'demo-last'; })()`);
  await resume();

  await beat('prs', null, async () => {
    await uncard();
    await zoom('#ckdock .dck, #demo-last', 1.6, 0.98);
    await snap('prs');
  });

  // ---- the end card comes in under "And that's Shipyard" ----
  await beat('end', null, async () => {
    await b.js(`document.getElementById('demo-card').innerHTML = ''`);
    const endCard = scene(LOGO + '<h1>Shipyard</h1><p>Up and running in three commands</p><p class="url">github.com/orangeGoran/claude-config</p>' +
      '<p class="fs">Or ask your AI to compare it with your workflow</p><p class="fs">Fair Source: free to read, use and change</p>');
    await sleep(600);
    await unzoom();
    await endCard;
    await snap('end');
  }, false);
  await line('thanks', false);
  await pending;
  await sleep(Math.max(0, voiceEnd + 1500 - videoNow()));
  // the last frame holds until here: a still end card sends no new frames
  const endAt = frameTime(Date.now() / 1000);
  await b.send('Page.stopScreencast');
  vd.stop();

  // a frame from before a pause can arrive after it: never a negative or zero duration (ffmpeg refuses the list)
  const durs = shots.map((s, i) => (s.cut ? Math.max(0.04, s.cut - s.t) : Math.max(0.001, (shots[i + 1]?.t ?? Math.max(endAt, s.t + 0.1)) - s.t)));
  const list = shots.map((s, i) => `file '${s.f}'\nduration ${durs[i].toFixed(3)}`);
  const listFile = path.join(frames, 'frames.txt');
  writeFileSync(listFile, list.join('\n') + `\nfile '${shots.at(-1).f}'\n`);
  const out = path.join(DOCS, 'demo.mp4');
  const silent = spoken.length ? path.join(frames, 'silent.mp4') : out;
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
    '-vf', `fps=30,scale=${W}:${H},format=yuv420p`, '-c:v', 'libx264', '-crf', '22', '-preset', 'slow',
    // the concat demuxer plays the repeated last entry for the last duration again: cut at the real length
    '-t', durs.reduce((a, d) => a + d, 0).toFixed(3), '-movflags', '+faststart', silent], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (spoken.length) {
    // the start of each clip in video time: the same frame durations as the list above, so the cut-out waits match
    const starts = [];
    durs.reduce((acc, d) => (starts.push(acc), acc + d), 0);
    const videoTime = (wall) => {
      const at = frameTime(wall);
      const i = shots.findLastIndex((s) => s.t <= at);
      return i < 0 ? 0 : starts[i] + Math.min(at - shots[i].t, durs[i]);
    };
    const inputs = spoken.flatMap((c) => ['-i', c.f]);
    const delays = spoken.map((c, n) => `[${n + 1}:a]adelay=${Math.round(videoTime(c.at) * 1000)}:all=1[a${n}]`);
    const mix = spoken.map((_, n) => `[a${n}]`).join('') + `amix=inputs=${spoken.length}:normalize=0[aout]`;
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', silent, ...inputs, '-filter_complex', [...delays, mix].join(';'),
      '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out],
      { stdio: ['ignore', 'ignore', 'inherit'] });
    let prevEnd = null;
    for (const c of spoken) {
      const st = videoTime(c.at), en = st + clips[c.k].ms / 1000;
      console.log(`  ${st.toFixed(2).padStart(6)} – ${en.toFixed(2).padStart(6)} s  gap ${prevEnd == null ? '   – ' : (st - prevEnd).toFixed(2)}  ${c.k}` +
        (process.env.DEMO_SNAPS ? `  (clock ${((c.vn - spoken[0].vn) / 1000 + videoTime(spoken[0].at)).toFixed(2)})` : ''));
      prevEnd = en;
    }
    console.log(`  voice: ${VOICE}, rate ${RATE}, tempo ${TEMPO}`);
  }
  console.log(`  docs/demo.mp4 (${(statSync(out).size / 1e6).toFixed(1)} MB, ${shots.length} frames)`);
}

if (IS_MAIN) {
  const b = await openChrome();
  if (process.argv.includes('--video')) await demoVideo(b);
  else for (const theme of ['light', 'dark']) {
    console.log(theme);
    await onboardingShots(b, theme);
    await dashboardShots(b, theme);
  }
  process.exit(0);
}
