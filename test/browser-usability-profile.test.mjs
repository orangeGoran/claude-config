// Tests for the browser-usability-test profile: missing() (which fields a project still
// needs; null means "this app has none" (api, db) or "single-tenant" (tenancy), and auth.none
// means "no login", so a no-login app such as the plans dashboard can pass the pipeline preflight),
// and the evidence mode (evidenceMode(), the schema field, `set-evidence` and `resolve`).
//   node --test test/browser-usability-profile.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// readAccounts() reads the store, so point it at an empty temp folder before the import
const store = mkdtempSync(path.join(os.tmpdir(), 'qa-profile-test-'));
process.env.QA_HOME = store;
const { missing, evidenceMode, readProject, listFlows } = await import('../skills/browser-usability-test/scripts/profile.mjs');
test.after(() => rmSync(store, { recursive: true, force: true }));

const SKILL = fileURLToPath(new URL('../skills/browser-usability-test/', import.meta.url));
const PROFILE = path.join(SKILL, 'scripts', 'profile.mjs');

const base = { name: 'demo-app', repos: [], app: { url: 'http://127.0.0.1:4911' } };
const fields = (project) => missing(project).map((g) => g.split(' ')[0]);

test('a profile with nothing answered lists every field', () => {
  assert.deepEqual(fields(base), ['api.url', 'db', 'tenancy', 'roles', 'accountSetup', 'accounts']);
});

test('null answers api, db and tenancy', () => {
  assert.deepEqual(fields({ ...base, api: null, db: null, tenancy: null }), ['roles', 'accountSetup', 'accounts']);
});

test('auth.none drops roles, account setup and accounts, so a no-login app has nothing missing', () => {
  assert.deepEqual(fields({ ...base, api: null, db: null, tenancy: null, auth: { none: true } }), []);
});

test('an api object without a url is still missing its url', () => {
  assert.deepEqual(fields({ ...base, api: {}, db: null, tenancy: null, auth: { none: true } }), ['api.url']);
});

// ── evidence mode ────────────────────────────────────────────────────────────

test('evidenceMode is "ask" unless the profile says "auto"', () => {
  assert.equal(evidenceMode({ name: 'blog' }), 'ask', 'no field');
  assert.equal(evidenceMode({ name: 'shop', evidence: 'ask' }), 'ask');
  assert.equal(evidenceMode({ name: 'shop', evidence: 'auto' }), 'auto');
});

// The schema check needs ajv, one of the skill's own packages (npm install --prefix <skill>).
// A fresh worktree does not have them: then the cases that read or write project.json are skipped.
const skillRequire = createRequire(path.join(SKILL, 'package.json'));
const hasAjv = (() => { try { return Boolean(skillRequire.resolve('ajv')); } catch { return false; } })();
const needsAjv = { skip: !hasAjv && 'the skill\'s packages are not installed' };

/** Writes a made-up project.json into the temp store and returns its path. */
function writeProfile(name, extra = {}) {
  const dir = path.join(store, name);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'project.json');
  writeFileSync(file, JSON.stringify({ repos: [{ role: 'frontend', path: '/tmp/acme-shop-web' }], ...extra }, null, 2) + '\n');
  return file;
}

/** Runs profile.mjs with the temp store; `env` adds variables (for example QA_PROJECT). */
const runProfile = (args, env = {}) =>
  spawnSync(process.execPath, [PROFILE, ...args], { encoding: 'utf8', cwd: store, env: { ...process.env, QA_HOME: store, ...env } });

const readEvidence = (file) => JSON.parse(readFileSync(file, 'utf8')).evidence;

test('the schema takes "evidence": "auto" and refuses another value with a message that names evidence', needsAjv, () => {
  writeProfile('schema-ok', { evidence: 'auto' });
  assert.equal(readProject('schema-ok').evidence, 'auto');
  writeProfile('schema-bad', { evidence: 'yes' });
  assert.throws(() => readProject('schema-bad'), /evidence must be one of auto, ask/);
});

test('set-evidence writes auto, then ask, through the schema check', needsAjv, () => {
  const file = writeProfile('shop');
  let r = runProfile(['set-evidence', 'shop', 'auto']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readEvidence(file), 'auto');
  assert.match(r.stdout, /set-evidence shop ask/, 'the output says how to undo it');
  r = runProfile(['set-evidence', 'shop', 'ask']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readEvidence(file), 'ask');
});

// No ajv needed: the mode is checked before the profile is read.
test('set-evidence with a bad value exits 1 and leaves the file as it was', () => {
  const file = writeProfile('shop-bad-value', { evidence: 'auto' });
  const before = readFileSync(file, 'utf8');
  const r = runProfile(['set-evidence', 'shop-bad-value', 'always']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /auto, ask/);
  assert.equal(readFileSync(file, 'utf8'), before);
});

// No ajv needed: the project file check comes before the schema check.
test('set-evidence on an unknown project exits 1', () => {
  const r = runProfile(['set-evidence', 'no-such-project', 'auto']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /No project no-such-project\./);
});

test('set-evidence on a profile that already breaks the schema exits 1 with the schema lines', needsAjv, () => {
  const file = writeProfile('shop-broken', { app: { link: 'http://localhost:5173' } });
  const before = readFileSync(file, 'utf8');
  const r = runProfile(['set-evidence', 'shop-broken', 'auto']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not match/);
  assert.match(r.stderr, /app\.link is not allowed/);
  assert.equal(readFileSync(file, 'utf8'), before);
});

test('resolve prints the evidence mode, "ask" without the field and "auto" with it', needsAjv, () => {
  writeProfile('blog', { app: { url: 'http://localhost:5173' } });
  let r = runProfile(['resolve'], { QA_PROJECT: 'blog' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).evidence, 'ask');
  writeProfile('shop-auto', { app: { url: 'http://localhost:5173' }, evidence: 'auto' });
  r = runProfile(['resolve'], { QA_PROJECT: 'shop-auto' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).evidence, 'auto');
});

// ── flow library ─────────────────────────────────────────────────────────────

const flowsPath = path.join(store, 'shop-flows', 'flows');

test('listFlows: no flows/ folder gives no index and no scripts', () => {
  const r = listFlows('shop-flows-none');
  assert.equal(r.index, null);
  assert.deepEqual(r.scripts, []);
  assert.equal(r.error, undefined);
});

test('listFlows: a folder that cannot be read gives no scripts and an error code, and throws nothing', {
  skip: process.getuid?.() === 0 && 'root can read every folder',
}, () => {
  const dir = path.join(store, 'shop-flows-locked', 'flows');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'a.mjs'), '// a\n');
  chmodSync(dir, 0o000);
  try {
    const r = listFlows('shop-flows-locked');
    assert.deepEqual(r.scripts, []);
    assert.equal(r.index, null);
    assert.equal(r.error, 'EACCES');
  } finally {
    chmodSync(dir, 0o755);
  }
});

/** Makes the made-up flow library of shop-flows (files, a folder, a good and a broken symlink). */
function writeFlows() {
  rmSync(flowsPath, { recursive: true, force: true });
  mkdirSync(path.join(flowsPath, 'old.mjs'), { recursive: true });
  writeFileSync(path.join(flowsPath, 'INDEX.md'), '# flows\n- seed-order.mjs — makes one paid order\n');
  writeFileSync(path.join(flowsPath, 'seed-order.mjs'), '// makes one paid order\nexport {};\n');
  writeFileSync(path.join(flowsPath, 'plain.mjs'), 'import x from "y";\n');
  writeFileSync(path.join(flowsPath, 'notes.txt'), 'not a script\n');
  symlinkSync('seed-order.mjs', path.join(flowsPath, 'linked.mjs'));
  symlinkSync('missing-target.mjs', path.join(flowsPath, 'gone.mjs'));
}

const expectedFlows = () => ({
  dir: flowsPath,
  index: path.join(flowsPath, 'INDEX.md'),
  scripts: [
    { file: 'linked.mjs', path: path.join(flowsPath, 'linked.mjs'), about: 'makes one paid order' },
    { file: 'plain.mjs', path: path.join(flowsPath, 'plain.mjs'), about: '' },
    { file: 'seed-order.mjs', path: path.join(flowsPath, 'seed-order.mjs'), about: 'makes one paid order' },
  ],
});

test('listFlows: lists .mjs files and symlinks to files, sorted, with the first comment line; skips other files, folders and broken links', () => {
  writeFlows();
  assert.deepEqual(listFlows('shop-flows'), expectedFlows());
});

test('resolve prints the flow library under "flows"', needsAjv, () => {
  writeProfile('shop-flows', { app: { url: 'http://localhost:5173' } });
  writeFlows();
  const r = runProfile(['resolve'], { QA_PROJECT: 'shop-flows' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).flows, expectedFlows());
});

// lib.mjs loads the profile and Playwright when imported, so this case needs the skill's packages.
const hasPlaywright = (() => { try { return Boolean(skillRequire.resolve('playwright-core')); } catch { return false; } })();
const needsPackages = { skip: !(hasAjv && hasPlaywright) && 'the skill\'s packages are not installed' };

test('lib.mjs still exports the log helpers that run scripts import', needsPackages, () => {
  writeProfile('shop-lib', { app: { url: 'http://localhost:5173' } });
  const lib = path.join(SKILL, 'scripts', 'lib.mjs');
  const code = `const m = await import(${JSON.stringify(pathToFileURL(lib).href)});` +
    `console.log(JSON.stringify(['collectLog','newLog','markStep','settleLog','summarizeLog','logLine'].map((k) => typeof m[k])));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8', cwd: store, env: { ...process.env, QA_HOME: store, QA_PROJECT: 'shop-lib', QA_DIR: path.join(store, 'qa-dir') },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), Array(6).fill('function'));
});

// A real Chromium run: needs the skill's packages and the Chromium of playwright-core.
// (headless runs use the headless shell, not executablePath(): start it once to know)
const hasChromium = hasPlaywright && await skillRequire('playwright-core').chromium.launch()
  .then((b) => b.close().then(() => true), () => false);
const needsChromium = { skip: !(hasAjv && hasChromium) && 'the skill\'s packages or Chromium are not installed' };

test('launch({ signIn: false }) opens a signed-out page, and close() saves its log and keeps the saved session', needsChromium, async () => {
  // a made-up app: the login page writes one console error and asks for a missing file (404)
  const server = http.createServer((req, res) => {
    if (req.url === '/missing') { res.writeHead(404); return res.end('no'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><title>Sign in</title><h1>Sign in</h1>' +
      '<script>console.error("boom"); fetch("/missing");</script>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    writeProfile('shop-signed-out', { app: { url } });
    const qaDir = path.join(store, 'qa-signed-out');
    mkdirSync(qaDir, { recursive: true });
    const saved = '{"cookies":[{"name":"kept"}],"origins":[]}';
    writeFileSync(path.join(qaDir, 'session-state.json'), saved);
    const flow = path.join(store, 'signed-out-flow.mjs');
    writeFileSync(flow, `import { launch } from ${JSON.stringify(pathToFileURL(path.join(SKILL, 'scripts', 'lib.mjs')).href)};\n` +
      'const { page, close } = await launch({ path: "/login", signIn: false });\n' +
      'await page.waitForLoadState("networkidle");\n' +
      'console.log(JSON.stringify({ path: new URL(page.url()).pathname, h1: await page.locator("h1").innerText() }));\n' +
      'await close();\n');
    const child = spawn(process.execPath, [flow], {
      cwd: store, env: { ...process.env, QA_HOME: store, QA_PROJECT: 'shop-signed-out', QA_DIR: qaDir },
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const code = await new Promise((ok) => child.on('close', ok));
    assert.equal(code, 0, err);
    assert.deepEqual(JSON.parse(out), { path: '/login', h1: 'Sign in' }, 'no sign-in redirect');
    // Chromium adds a "Failed to load resource" console error for the 404
    assert.match(err, /log: [1-9]\d* console errors?, .*1 HTTP ≥ 400 \(1 × 404;.*→ /, err);
    const logs = readdirSync(qaDir).filter((f) => /^log-signed-out-flow-.*\.json$/.test(f));
    assert.equal(logs.length, 1, readdirSync(qaDir).join(', '));
    assert.equal(readFileSync(path.join(qaDir, 'session-state.json'), 'utf8'), saved, 'the saved session stays');
  } finally {
    server.close();
  }
});

test('publish() links a report in a store project folder named ..cache, and still no report one folder above the store', async () => {
  const oldPort = process.env.QA_REPORTS_PORT;
  const server = http.createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((ok) => server.listen(0, ok));
  try {
    const port = server.address().port;
    process.env.QA_REPORTS_PORT = String(port);
    const { publish } = await import('../skills/browser-usability-test/scripts/publish.mjs');
    const file = path.join(store, '..cache', 'reports', 'r.html');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, 'report');
    assert.deepEqual(await publish(file), { url: `http://localhost:${port}/..cache/r.html`, file, served: true });
    assert.equal((await publish(path.join(path.dirname(store), 'reports', 'r.html'))).url, null);
  } finally {
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    if (oldPort === undefined) delete process.env.QA_REPORTS_PORT;
    else process.env.QA_REPORTS_PORT = oldPort;
  }
});

test('cleanup.mjs removes every untracked vite.qa.config.* (also vite.qa.config.build.mts) and the .vite-qa-* caches', () => {
  const repo = mkdtempSync(path.join(os.tmpdir(), 'qa-cleanup-test-'));
  try {
    const git = (...a) => spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8' });
    git('init', '-q');
    for (const f of ['vite.qa.config.ts', 'vite.qa.config.build.mts', 'vite.qa.config.tracked.ts', 'vite.config.ts'])
      writeFileSync(path.join(repo, f), 'export default {}\n');
    git('add', 'vite.qa.config.tracked.ts', 'vite.config.ts');
    git('-c', 'user.email=ana@example.test', '-c', 'user.name=Ana Example', 'commit', '-qm', 'init');
    mkdirSync(path.join(repo, 'node_modules', '.vite-qa-3061'), { recursive: true });
    const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'cleanup.mjs'), repo], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout).removed.sort(),
      ['node_modules/.vite-qa-3061', 'vite.qa.config.build.mts', 'vite.qa.config.ts']);
    assert.ok(!existsSync(path.join(repo, 'vite.qa.config.build.mts')));
    assert.ok(existsSync(path.join(repo, 'vite.qa.config.tracked.ts')), 'a tracked file stays');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('the skill docs name no real project profile: every projects/<name>/ path is the <project> placeholder', () => {
  for (const file of ['references/profile.md', 'SKILL.md', 'README.md']) {
    const doc = readFileSync(path.join(SKILL, file), 'utf8');
    const names = [...doc.matchAll(/browser-usability-test\/projects\/([^/`\s]+)\//g)].map((m) => m[1]);
    assert.ok(names.length > 0, `${file} names the store path`);
    assert.deepEqual([...new Set(names)], ['<project>'], file);
  }
});

// ── section 9 of SKILL.md and the report template (skill text) ───────────────

const SKILL_TEXT = readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
const section9 = SKILL_TEXT.slice(SKILL_TEXT.indexOf('\n## 9.'));

test('section 9: a caller\'s answer wins before the "auto" rule, and auto keeps the ticket and picture limits', () => {
  const caller = section9.indexOf('**A caller\'s answer wins.**');
  const auto = section9.indexOf('**`"auto"`.**');
  assert.ok(caller > 0 && auto > caller, 'the caller rule comes before the auto rule');
  const autoRule = section9.slice(auto, section9.indexOf('\n', auto));
  assert.match(autoRule, /a picture that fails item 4 is not posted/);
  assert.match(autoRule, /Ask as in `"ask"` when the ticket comes only from a commit message/);
  assert.match(section9, /profile\.mjs set-evidence <project> auto/);
});

test('section 9: the hidden marker and the comment lookup come before item 6 posts', () => {
  const marker = '<!-- browser-usability-test evidence <key> -->';
  assert.ok(section9.includes(marker), 'the marker line');
  const lookup = section9.indexOf('gh api repos/<org>/<repo>/issues/<n>/comments --paginate');
  const post = section9.indexOf('6. **Post it**');
  assert.ok(lookup > 0 && post > lookup, 'the lookup comes before the post');
  assert.match(section9.slice(post, post + 200), /after the comment lookup of "No double post" found no match/);
});

test('report.md: the posted block is used only after the read-back check, else the question or a reason', () => {
  const report = readFileSync(path.join(SKILL, 'references', 'report.md'), 'utf8');
  assert.match(report, /### Evidence on GitHub\n\nPosted on <repo>#<number>: <comment link>/);
  assert.match(report, /only after the post[^\n]*passed the read-back check of section 9 item 7/);
  assert.match(report, /When section 9 did not post[^\n]*use the question block above/);
});

test('profile.md documents the evidence field and set-evidence', () => {
  const doc = readFileSync(path.join(SKILL, 'references', 'profile.md'), 'utf8');
  assert.match(doc, /^\| `evidence` \|.*"auto".*"ask".*set-evidence/m);
});

test('a bad command prints the usage header with the set-evidence line', () => {
  const r = runProfile(['no-such-command']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /set-evidence <project> <auto\|ask>/);
  assert.match(r.stderr, /^\/\/ Usage:/);
});
