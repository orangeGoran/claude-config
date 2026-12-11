// Tests for skills/bootstrap-project: render a throwaway repo, verify it, upgrade it.
// Everything runs in a temp folder; nothing touches ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync, statSync, readdirSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const node = (script, args, cwd) => spawnSync(process.execPath, [path.join(SKILL, 'scripts', script), ...args], { cwd, encoding: 'utf8' });
// file readers of a rendered repo; defined before the first test, so a --test-name-pattern run never reads them too early
const readF = (r, f) => readFileSync(path.join(r, f), 'utf8');
const skillOf = (r, s) => readF(r, `.claude/skills/${s}/SKILL.md`);
// the files of the pipeline skill: the core SKILL.md and the files it loads on demand,
// in the order their sections had in the old single SKILL.md
const PIPELINE_FILES = ['SKILL.md', 'unit-suite.md', 'phase-implement-test.md', 'phase-verify.md', 'needs-decision.md', 'defects.md', 'phase-document-commit.md', 'phase-ship-finish.md', 'phase-fast.md'];
// the whole pipeline skill text: the core and its phase files, joined in the old order
const pipelineOf = (r) => PIPELINE_FILES.map((f) => readF(r, `.claude/skills/skill-auto-pipeline/${f}`)).join('\n');

// a new repo with a package.json and the example answers, rendered with --apply new
function bootstrapRepo(edit = (p) => p) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  const repo = path.join(dir, 'acme-api');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'acme-api', private: true, scripts: { test: 'node --test', lint: 'node --check package.json' } }));
  writeFileSync(path.join(repo, '.claude/bootstrap.json'), JSON.stringify(edit(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), null, 2));
  const r = node('render.mjs', ['.', '--stage', path.join(dir, 'stage'), '--apply', 'new'], repo);
  assert.equal(r.status, 0, r.stderr);
  return { dir, repo, stage: path.join(dir, 'stage') };
}

test('a fresh render passes every required verify check and the dashboard is green', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const v = node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo);
    const out = JSON.parse(v.stdout);
    assert.deepEqual(out.failed, [], v.stdout);
    assert.match(out.dashboard, /^green/);
    assert.equal(v.status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an upgrade with no changes reports every file as same and skips the first plan', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const r = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    const files = JSON.parse(r.stdout).files;
    assert.deepEqual(files.filter((f) => f.status !== 'same').map((f) => f.path), []);
    assert.ok(!files.some((f) => f.kind === 'first-plan'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an upgrade keeps a hand-tuned CONFIG line and lists the answer that differs', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const lint = path.join(repo, '.claude/scripts/post-edit-lint.sh');
    writeFileSync(lint, readFileSync(lint, 'utf8').replace('LINT_FIX_FILE_CMD="npx oxlint --fix"', 'LINT_FIX_FILE_CMD="npx oxlint --fix --quiet"'));
    const answers = path.join(repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(answers, 'utf8'));
    p.git.base = 'main';
    p.modules.codex = false;
    writeFileSync(answers, JSON.stringify(p, null, 2));
    const files = JSON.parse(node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo).stdout).files;
    const by = (f) => files.find((x) => x.path === f);
    assert.equal(by('.claude/scripts/post-edit-lint.sh').status, 'config');
    assert.ok(by('.claude/scripts/post-edit-lint.sh').diff.includes('- LINT_FIX_FILE_CMD="npx oxlint --fix --quiet"'));
    assert.ok(by('.claude/scripts/auto-pipeline.sh').diff.includes('+ BASE_BRANCH="main"'));
    assert.equal(by('.codex/skills/validate-plan/SKILL.md').status, 'orphan');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('render rejects compound commands and unknown modules', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.stack.installCmd = 'npm ci && npm run build';
    p.modules.nope = true;
    writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
    const r = node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /npm ci && npm run build/);
    assert.match(r.stderr, /modules\.nope/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify fails on a deny rule that blocks the "to PR" overlay', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/settings.json');
    const s = JSON.parse(readFileSync(f, 'utf8'));
    s.permissions.deny.push('Bash(git push*)');
    writeFileSync(f, JSON.stringify(s));
    const out = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(out.failed.includes('deny-overlay'));
    assert.ok(existsSync(path.join(repo, '.claude/scripts/auto-pipeline.sh')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify accepts the read-only PR rules and fails on a PR write rule in the shared allow list', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/settings.json');
    const verify = () => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(!verify().failed.includes('push-allow'));
    for (const rule of ['Bash(gh pr create*)', 'Bash(gh pr *)', 'Bash(git push*)']) {
      const s = JSON.parse(readFileSync(f, 'utf8'));
      s.permissions.allow = s.permissions.allow.filter((a) => !/^Bash\((gh pr (create|\*)|git push)/.test(a)).concat(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verify().failed.includes('push-allow'), rule);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// a web UI with the browser test on and one preflight command
const webUi = (p) => {
  p.registry = { ...p.registry, browserTest: true, role: 'frontend', appUrl: 'http://localhost:3000' };
  p.pipeline.preflight = ['pnpm theme:generate'];
  return p;
};
// an empty HOME for the bash tests: write_run_settings reads ~/.claude/skills/ (lean start)
const EMPTY_HOME = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-home-'));
process.on('exit', () => rmSync(EMPTY_HOME, { recursive: true, force: true }));
// runs bash with the CONFIG block and the named functions of the rendered auto-pipeline.sh;
// with write_run_settings, HOME is an empty temp folder unless env sets it
function pipelineBash(repo, fns, body, env = {}) {
  const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const defs = fns.map((f) => src.match(new RegExp(`^${f}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0]).join('\n');
  const home = fns.includes('write_run_settings') ? { HOME: EMPTY_HOME } : {};
  return spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${defs}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...home, ...env } });
}

// ---- cross-repo tickets: DASH_RELATED_REPOS, the "to PR" ticket rules, the rendered skill text ----
const HAS_JQ = spawnSync('bash', ['-c', 'command -v jq'], { encoding: 'utf8' }).status === 0;
const NO_JQ = HAS_JQ ? false : 'jq is not on PATH (auto-pipeline.sh needs it)';

test('write_related writes a valid list, keeps it on a hand resume, and removes it otherwise', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const out = path.join(dir, 'x-related.json');
    const rep = path.join(dir, 'x.md');
    const run = (body, env) => pipelineBash(repo, ['now', 'write_related'], body, env);
    const valid = JSON.stringify({ group: 'acme-product', self: 'acme/web', related: [{ repo: 'acme/api', project: 'acme-api', short: 'api' }] });
    writeFileSync(rep, '# report\n');
    let r = run(`write_related "${out}" "${rep}"; jq -r '.related[0].repo' "${out}"`, { DASH_RELATED_REPOS: valid });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'acme/api');
    // unset: a resume keeps the file of the launch, a launch removes an old one
    r = run(`unset DASH_RELATED_REPOS; write_related "${out}" "${rep}" resume; test -f "${out}" && echo KEPT`);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /KEPT/);
    r = run(`unset DASH_RELATED_REPOS; write_related "${out}" "${rep}"; test -f "${out}" || echo GONE`);
    assert.match(r.stdout, /GONE/);
    // empty: removed, no report line
    writeFileSync(out, valid);
    r = run(`write_related "${out}" "${rep}" resume; test -f "${out}" || echo GONE`, { DASH_RELATED_REPOS: '' });
    assert.match(r.stdout, /GONE/);
    assert.doesNotMatch(readFileSync(rep, 'utf8'), /related repos ignored/);
    // bad values: removed, with one report line each
    const bad = [{ self: 'acme/web', related: [{ repo: 'acme/api; rm -rf x' }] }, { self: 'acme/web --repo x', related: [{ repo: 'acme/api' }] }];
    for (const b of bad) {
      writeFileSync(out, valid);
      writeFileSync(rep, '# report\n');
      r = run(`write_related "${out}" "${rep}"; test -f "${out}" || echo GONE`, { DASH_RELATED_REPOS: JSON.stringify(b) });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /GONE/, JSON.stringify(b));
      assert.match(readFileSync(rep, 'utf8'), /related repos ignored: DASH_RELATED_REPOS is not valid/);
    }
    writeFileSync(out, valid);
    r = run(`write_related "${out}" "${rep}"; test -f "${out}" || echo GONE`, { DASH_RELATED_REPOS: JSON.stringify({ self: 'acme/web', related: [] }) });
    assert.match(r.stdout, /GONE/, 'an empty related list');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the ticket rules are only in the "to PR" overlay', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pr = path.join(dir, 'out-pr.json'), v = path.join(dir, 'out-v.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr; write_run_settings "${v}" verify`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const rules = ['Bash(gh issue create*)', 'Bash(gh label create*)', 'Bash(gh api repos/*/issues -X GET -f labels=from-pipeline*)'];
    const prAllow = JSON.parse(readFileSync(pr, 'utf8')).permissions.allow;
    const vAllow = JSON.parse(readFileSync(v, 'utf8')).permissions.allow;
    for (const rule of rules) {
      assert.ok(prAllow.includes(rule), 'pr overlay has ' + rule);
      assert.ok(!vAllow.includes(rule), 'verify overlay has no ' + rule);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launch and resume prompts get --related, and cleanup removes the run files', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const starts = src.split('\n').filter((l) => l.includes('start_session "$wt" "/skill-auto-pipeline $plan_base'));
    assert.equal(starts.length, 2);
    for (const l of starts) assert.ok(l.includes('--base=$BASE_BRANCH$related_arg'), l);
    const cleanup = src.slice(src.indexOf('--cleanup'), src.indexOf('# --- subcommand: resume'));
    assert.ok(cleanup.includes('rm -f "$RUNS_DIR/$slug-related.json"'));
    assert.ok(cleanup.includes('-ticket-D*.md'));
    assert.match(src.match(/^write_related\(\) \{[\s\S]*?^\}/m)[0], /return 0\n\}$/);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the rendered skills hold the cross-repo ticket text, with and without the tickets answers', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const sk = (s) => readFileSync(path.join(repo, '.claude/skills', s, 'SKILL.md'), 'utf8');
    const auto = pipelineOf(repo);
    for (const s of ['## Defects in other repos', '--related=', 'gh issue create --repo', 'from-pipeline', 'needs-triage', 'Would open a ticket in',
      'ticket creating: D<n>', '<!-- defects-other-repos:start -->', '<redacted>', 'the writes of item 7.5',
      // a successful empty recovery read lets a line that an earlier resume left at failed (recovery) be created
      'set the line to `ticket: open` (also a line that an earlier resume left at `failed (recovery: …)`)'])
      assert.ok(auto.includes(s), 'skill-auto-pipeline has ' + s);
    assert.ok(sk('skill-4-verify').includes('other repo ('));
    assert.ok(sk('skill-1-plan').includes('gh issue list --label from-pipeline'));
    assert.ok(sk('decision-sheet').includes('Defects in other repos'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // policy.backend.status needs a board: it goes with the tickets answers
  const no = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    const plan = readFileSync(path.join(no.repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    assert.ok(plan.includes('gh issue list --label from-pipeline'));
    assert.ok(plan.includes('- **Tickets**: <the from-pipeline issues this plan works on'));
  } finally { rmSync(no.dir, { recursive: true, force: true }); }
});

test('the shared allow list reads issues only, and verify fails on an issue or label write rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/settings.json');
    const allow = JSON.parse(readFileSync(f, 'utf8')).permissions.allow;
    assert.ok(allow.includes('Bash(gh issue list*)'));
    assert.ok(!allow.some((a) => /^Bash\(gh (issue create|label create)/.test(a)));
    const verify = () => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(!verify().failed.includes('issue-allow'));
    // read-only rules pass
    {
      const s = JSON.parse(readFileSync(f, 'utf8'));
      s.permissions.allow = allow.concat('Bash(gh label list*)', 'Bash(gh issue status*)');
      writeFileSync(f, JSON.stringify(s));
      assert.ok(!verify().failed.includes('issue-allow'), 'gh label list and gh issue status read only');
    }
    for (const rule of ['Bash(gh issue create*)', 'Bash(gh issue *)', 'Bash(gh label create*)']) {
      const s = JSON.parse(readFileSync(f, 'utf8'));
      s.permissions.allow = allow.concat(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verify().failed.includes('issue-allow'), rule);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a browser-test project gets the full-path, QA_* and curl run rules, with $HOME expanded by bash', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const r = pipelineBash(repo, [], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo "P=${PREFLIGHT_CMDS[*]} B=$BROWSER_TEST_PROJECT"', { HOME: '/home/ana' });
    assert.equal(r.status, 0, r.stderr);
    const rules = r.stdout.split('\n');
    for (const want of ['Bash(node /home/ana/.claude/skills/browser-usability-test/scripts/*)',
      'Bash(QA_*=* node /home/ana/.claude/skills/browser-usability-test/scripts/*)',
      'Bash(node ~/.claude/skills/browser-usability-test/scripts/*)', 'Bash(curl -s -o /dev/null -w *)', 'Bash(pnpm theme:generate)']) {
      assert.ok(rules.includes(want), `missing ${want}\n${r.stdout}`);
    }
    assert.match(r.stdout, /P=pnpm theme:generate B=acme-api/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a browser-test run adds the /tmp/claude-<uid> folder and the project flow library, so the session can write its click script and save a reusable one', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  // a temp HOME: add_dir_args makes the flows folder, and a test never writes into the real store
  const home = path.join(dir, 'home');
  try {
    const r = pipelineBash(repo, ['add_dir_args'], 'add_dir_args; printf "%s\\n" "${ADD_DIR_ARGS[@]}"; BROWSER_TEST_PROJECT=; add_dir_args; echo "N=${#ADD_DIR_ARGS[@]}"', { HOME: home });
    assert.equal(r.status, 0, r.stderr);
    const tmp = realpathSync('/tmp');
    const flows = path.join(home, '.claude/browser-usability-test/projects/acme-api/flows');
    assert.ok(r.stdout.startsWith(`--add-dir\n${tmp}/claude-${process.getuid()}\n--add-dir\n${flows}\n`), r.stdout);
    assert.ok(existsSync(flows), 'the flows folder exists, so --add-dir points at a real folder');
    assert.match(r.stdout, /N=0/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launch preflight refuses a command that no allow rule matches, and passes when all match', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const ok = pipelineBash(repo, fns, 'ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}"); DENY_RULES=(); check_run_permissions; echo PASSED', { HOME: '/home/ana' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /PASSED/);
    const noTheme = pipelineBash(repo, fns, 'ALLOW_RULES=(); for r in "${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "Bash(pnpm theme:generate)" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions', { HOME: '/home/ana' });
    assert.equal(noTheme.status, 1);
    assert.match(noTheme.stdout, /FATAL: preflight[\s\S]*pnpm theme:generate/);
    const denied = pipelineBash(repo, fns, 'ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}"); DENY_RULES=("Bash(curl*)"); check_run_permissions', { HOME: '/home/ana' });
    assert.equal(denied.status, 1);
    assert.match(denied.stdout, /curl .*a deny rule matches/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an upgrade adds a CONFIG setting that the kept block lacks', () => {
  const { dir, repo, stage } = bootstrapRepo(webUi);
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    // an older script: no PREFLIGHT_CMDS / BROWSER_TEST_PROJECT, and a hand-tuned mode
    const old = readFileSync(f, 'utf8').replace(/^# EDIT 6:[\s\S]*?^BROWSER_TEST_PROJECT=.*\n/m, '').replace('DEFAULT_MODE="pr"', 'DEFAULT_MODE="verify"');
    assert.doesNotMatch(old, /^PREFLIGHT_CMDS=\(/m);
    writeFileSync(f, old);
    const files = JSON.parse(node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo).stdout).files;
    const ap = files.find((x) => x.path === '.claude/scripts/auto-pipeline.sh');
    assert.equal(ap.status, 'changed');
    const staged = readFileSync(path.join(stage, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.match(staged, /^PREFLIGHT_CMDS=\('pnpm theme:generate'\)$/m);
    assert.match(staged, /^BROWSER_TEST_PROJECT="acme-api"$/m);
    assert.match(staged, /^DEFAULT_MODE="verify"$/m, 'the hand-tuned value stays');
    assert.equal(spawnSync('bash', ['-n', path.join(stage, '.claude/scripts/auto-pipeline.sh')]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an upgrade of plan-lanes.mjs gives each kept CONFIG block one areaOf, and LABEL_PATTERNS only when areaOf reads it', async () => {
  const { keepConfig } = await import('../skills/bootstrap-project/scripts/render.mjs');
  const START = '// ============================ CONFIG (acme-api) ============================';
  const END = '// ============================================================================';
  const LP = 'const LABEL_PATTERNS = [/^(apps\\/[^/]+)/];';
  const AREA = ['const areaOf = (f) => {', '  for (const re of LABEL_PATTERNS) {', '    const m = f.match(re);', '    if (m) return m[1] ?? m[0];', '  }', '  return f;', '};'];
  const OWN = ['const areaOf = (f) => f.split(\'/\')[0];'];
  // the template: LABEL_PATTERNS and areaOf in the block, the generic code calls areaOf
  const rendered = ['import x from "y";', START, "const BASE = 'main';", '// lane labels', LP, ...AREA, END, 'const areas = files.map(areaOf);', ''].join('\n');
  const file = (block, after = []) => ['import x from "y";', START, "const BASE = 'develop';", ...block, END, ...after, 'const areas = files.map(areaOf);', ''].join('\n');
  const count = (s, re) => (s.match(re) || []).length;
  // the shapes that exist: both in the block; LABEL_PATTERNS in the block and areaOf after it (a hand repair);
  // a hand-written areaOf with no LABEL_PATTERNS; an old block with neither
  const cases = [
    { name: 'both in the block', cur: file([LP, ...AREA]), lp: 1 },
    { name: 'areaOf after the block', cur: file([LP], AREA), lp: 1 },
    { name: 'own areaOf', cur: file(OWN), lp: 0 },
    { name: 'neither', cur: file([]), lp: 1 },
  ];
  for (const c of cases) {
    const out = keepConfig(c.cur, rendered);
    assert.equal(count(out, /^const areaOf =/gm), 1, c.name + ': one areaOf\n' + out);
    assert.equal(count(out, /^const LABEL_PATTERNS =/gm), c.lp, c.name + ': LABEL_PATTERNS only when areaOf reads it\n' + out);
    assert.match(out, /^const BASE = 'develop';$/m, c.name + ': the kept value stays');
    assert.ok(out.indexOf('const areaOf') < out.indexOf('const areas ='), c.name + ': areaOf comes before the generic code');
    // a carried multi-line helper is whole: its body and its closing line
    if (c.name === 'neither') assert.ok(out.includes(AREA.join('\n')), out);
  }
});

// ---- run-command allow rules: a repo Commands row with "run": true ----
const RUN_ROW = { label: 'Run the app', cmd: 'pnpm start:dev --port 3999', run: true };
const RESTART_ROW = { label: 'Restart the service', cmd: 'pnpm restart:service' };
const withRows = (...rows) => (p) => { p.stack.extraCommands = rows; return p; };
const RUN_FNS = ['rule_matches', 'run_commands', 'check_run_permissions'];
const ALLOW_ALL = 'ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}"); DENY_RULES=(); check_run_permissions; echo PASSED';
const answersOf = (repo) => path.join(repo, '.claude/bootstrap.json');
const editAnswers = (repo, edit) => writeFileSync(answersOf(repo), JSON.stringify(edit(JSON.parse(readFileSync(answersOf(repo), 'utf8'))), null, 2));

test('a run row gets a run rule and a preflight entry; a row without run gets neither', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo(withRows(RUN_ROW, RESTART_ROW, { label: 'Off', cmd: 'pnpm off:row', run: false }));
  try {
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: repo });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes('Bash(pnpm start:dev --port 3999*)'), rules);
    assert.doesNotMatch(rules, /restart:service/);
    assert.doesNotMatch(rules, /off:row/, 'run: false is valid and gets no rule');
    assert.ok(listed.split('\n').includes('pnpm start:dev --port 3999'), listed);
    assert.doesNotMatch(listed, /restart:service/);
    assert.doesNotMatch(listed, /off:row/);
    const allow = JSON.parse(readFileSync(path.join(repo, '.claude/settings.json'), 'utf8')).permissions.allow;
    assert.ok(!allow.some((a) => a.includes('start:dev')), 'the run rule is only in the run overlay');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launch preflight refuses a run row with no rule, and a deny rule wins over its rule', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo(withRows(RUN_ROW, RESTART_ROW));
  try {
    const ok = pipelineBash(repo, RUN_FNS, ALLOW_ALL, { REPO: repo });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /PASSED/);
    const noRule = pipelineBash(repo, RUN_FNS, 'ALLOW_RULES=(); for r in "${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "Bash(pnpm start:dev --port 3999*)" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions', { REPO: repo });
    assert.equal(noRule.status, 1);
    assert.match(noRule.stdout, /FATAL: preflight[\s\S]*pnpm start:dev --port 3999/);
    const denied = pipelineBash(repo, RUN_FNS, 'ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}"); DENY_RULES=("Bash(pnpm start:dev*)"); check_run_permissions', { REPO: repo });
    assert.equal(denied.status, 1);
    assert.match(denied.stdout, /pnpm start:dev --port 3999 .*a deny rule matches/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('worktree_problem runs only PREFLIGHT_CMDS, never a run row', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo(withRows(RUN_ROW, { label: 'Make marker', cmd: 'touch run-row-ran', run: true }));
  try {
    const r = pipelineBash(repo, ['worktree_problem'], 'PREFLIGHT_CMDS=("touch preflight-ran"); worktree_problem "$T_REPO" "$T_REPO/preflight.log"; echo DONE', { T_REPO: repo, REPO: repo });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /DONE/);
    assert.ok(existsSync(path.join(repo, 'preflight-ran')), 'positive control: the function runs its own list');
    assert.ok(!existsSync(path.join(repo, 'run-row-ran')), 'a run row is never run');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('render checks run rows: run must be a boolean, a run command is one bare line with no placeholder', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const renderWith = (rows) => {
      const p = withRows(...rows)(JSON.parse(readFileSync(EXAMPLE, 'utf8')));
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      return node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    };
    const bad = [
      [{ ...RUN_ROW, run: 'yes' }, /stack\.extraCommands must be a list of \{label, cmd, note\?, run\?\}/],
      [{ label: 'Both', cmd: 'pnpm build && pnpm start', run: true }, /has a shell operator/],
      [{ label: 'Port', cmd: 'pnpm start:dev --port <port>', run: true }, /has a placeholder/],
      [{ label: 'One file', cmd: 'node --test {file}', run: true }, /has a placeholder/],
      [{ label: 'One file upper', cmd: 'node --test {TEST_FILE}', run: true }, /has a placeholder/],
      [{ label: 'Two lines', cmd: 'pnpm start:dev\n--port 3999', run: true }, /must be one line/],
      [{ label: 'Star', cmd: 'pnpm *:dev', run: true }, /has a "\*"/],
    ];
    for (const [row, want] of bad) {
      const r = renderWith([row]);
      assert.equal(r.status, 1, JSON.stringify(row));
      assert.match(r.stderr, want);
    }
    // a display row (no run) may hold any text, as before
    const display = renderWith([{ label: 'Both', cmd: 'pnpm build && pnpm start' }, { label: 'Port', cmd: 'pnpm start:dev --port <port>' }]);
    assert.equal(display.status, 0, display.stderr);
    // a "*" is fine in a display row
    assert.equal(renderWith([{ label: 'Star', cmd: 'pnpm *:dev' }]).status, 0);
    // an env prefix has no shell operator
    const env = renderWith([{ label: 'Test dashboard', cmd: 'DASH_PORT=4911 node apps/dashboard/server.mjs', run: true }]);
    assert.equal(env.status, 0, env.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a run rule is a prefix rule: extra arguments match, a different command does not', () => {
  const { dir, repo } = bootstrapRepo(withRows({ label: 'Test dashboard', cmd: 'DASH_PORT=4911 node apps/dashboard/server.mjs', run: true }, RUN_ROW,
    { label: 'Filtered', cmd: 'node scripts/serve.mjs --only=[a]?', run: true }));
  try {
    const m = (cmd) => pipelineBash(repo, ['rule_matches'], 'rule_matches "$CMD" "${RUN_EXTRA_ALLOW[@]}"', { CMD: cmd }).status;
    // only "*" is a wildcard: "[", "]" and "?" in a rule are plain text, as in Claude Code
    assert.equal(m('node scripts/serve.mjs --only=[a]?'), 0);
    assert.equal(m('node scripts/serve.mjs --only=ab'), 1);
    assert.equal(m('node scripts/serve.mjs --only=[a]x'), 1, 'a "?" in a rule is not one any character');
    assert.equal(m('DASH_PORT=4911 node apps/dashboard/server.mjs'), 0);
    assert.equal(m('DASH_PORT=4911 node apps/dashboard/server.mjs --verbose'), 0);
    assert.equal(m('DASH_PORT=4912 node apps/dashboard/server.mjs'), 1);
    assert.equal(m('pnpm start:dev --port 3999'), 0);
    assert.equal(m('pnpm start:prod'), 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a kept CONFIG block: an added or changed run row fails the preflight, a removed one shows in the diff', { skip: NO_JQ }, () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const upgrade = (...extra) => {
      const r = node('render.mjs', ['.', '--upgrade', '--stage', stage, ...extra], repo);
      assert.equal(r.status, 0, r.stderr);
      return r;
    };
    const apFile = () => JSON.parse(upgrade('--json').stdout).files.find((x) => x.path === '.claude/scripts/auto-pipeline.sh');
    const check = () => pipelineBash(repo, RUN_FNS, ALLOW_ALL, { REPO: repo });
    // added
    editAnswers(repo, (p) => { p.stack.extraCommands.push(RUN_ROW); return p; });
    const added = apFile();
    assert.equal(added.status, 'config');
    assert.ok(added.diff.some((l) => l.startsWith('+ RUN_EXTRA_ALLOW=') && l.includes("'Bash(pnpm start:dev --port 3999*)'")), added.diff.join('\n'));
    const kept = check();
    assert.equal(kept.status, 1, 'the fresh read finds the new row although the block is old');
    assert.match(kept.stdout, /FATAL: preflight[\s\S]*pnpm start:dev --port 3999/);
    upgrade('--reset-config', '--apply', '.claude/scripts/auto-pipeline.sh');
    const taken = check();
    assert.equal(taken.status, 0, taken.stdout + taken.stderr);
    // changed
    editAnswers(repo, (p) => { p.stack.extraCommands.find((x) => x.run).cmd = 'pnpm start:dev --port 4000'; return p; });
    const changed = check();
    assert.equal(changed.status, 1);
    assert.match(changed.stdout, /FATAL: preflight[\s\S]*pnpm start:dev --port 4000/);
    // removed
    editAnswers(repo, (p) => { p.stack.extraCommands = p.stack.extraCommands.filter((x) => !x.run); return p; });
    const listed = pipelineBash(repo, ['run_commands'], 'run_commands', { REPO: repo });
    assert.equal(listed.status, 0, listed.stderr);
    assert.doesNotMatch(listed.stdout, /start:dev/);
    const removed = apFile();
    assert.ok(removed.diff.some((l) => l.startsWith('- RUN_EXTRA_ALLOW=') && l.includes("'Bash(pnpm start:dev --port 3999*)'")), removed.diff.join('\n'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run_commands: no bootstrap.json or no REPO adds nothing, a broken one fails closed, spaces are trimmed', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo(withRows({ ...RUN_ROW, cmd: ' pnpm start:dev --port 3999 ' }));
  try {
    const listed = pipelineBash(repo, ['run_commands'], 'run_commands', { REPO: repo });
    assert.equal(listed.status, 0, listed.stderr);
    assert.ok(listed.stdout.split('\n').includes('pnpm start:dev --port 3999'), JSON.stringify(listed.stdout));
    const ok = pipelineBash(repo, RUN_FNS, ALLOW_ALL, { REPO: repo });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    writeFileSync(answersOf(repo), '{ not json');
    const broken = pipelineBash(repo, RUN_FNS, ALLOW_ALL, { REPO: repo });
    assert.equal(broken.status, 1);
    assert.match(broken.stdout, /FATAL: preflight[\s\S]*\.claude\/bootstrap\.json cannot be read/);
    // a wide allow rule does not hide the read error
    const wide = pipelineBash(repo, RUN_FNS, 'ALLOW_RULES=("Bash(*)"); DENY_RULES=(); check_run_permissions; echo PASSED', { REPO: repo });
    assert.equal(wide.status, 1, wide.stdout);
    assert.match(wide.stdout, /FATAL: preflight[\s\S]*\.claude\/bootstrap\.json cannot be read/);
    rmSync(answersOf(repo));
    // REPO: undefined removes a REPO of the caller's shell from the child env
    for (const env of [{ REPO: repo }, { REPO: undefined }]) {
      const r = pipelineBash(repo, ['run_commands'], 'run_commands; echo OK', env);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /OK/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('need_tools: a missing jq stops a launch and a resume with "jq not found", before the preflight', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    // a PATH with bash and a fake claude, but no jq
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    symlinkSync('/bin/bash', path.join(bin, 'bash'));
    writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\n', { mode: 0o755 });
    const noJq = pipelineBash(repo, ['need_tools'], 'need_tools; echo PASSED', { PATH: bin });
    assert.equal(noJq.status, 1, noJq.stdout + noJq.stderr);
    assert.equal(noJq.stdout.trim(), 'jq not found');
    rmSync(path.join(bin, 'claude'));
    const noClaude = pipelineBash(repo, ['need_tools'], 'need_tools; echo PASSED', { PATH: bin });
    assert.equal(noClaude.stdout.trim(), 'claude CLI not found');
    // the resume and the launch both check the tools before the permission preflight
    const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    const resume = src.slice(src.indexOf('if [ "${1:-}" = "--resume" ]'), src.indexOf('# --- launch ---'));
    const launch = src.slice(src.indexOf('# --- launch ---'));
    for (const [name, part] of [['resume', resume], ['launch', launch]]) {
      const tools = part.search(/^\s*need_tools$/m);
      assert.ok(tools > 0, `${name} calls need_tools`);
      assert.ok(tools < part.indexOf('check_run_permissions'), `${name} checks the tools before the preflight`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the validators, skill-1-plan and AGENTS.md name the allow rule of a headless run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const read = (f) => readFileSync(path.join(repo, f), 'utf8');
    assert.match(read('.claude/agents/plan-validator.md'), /has an allow rule for a headless run/);
    assert.match(read('.codex/skills/validate-plan/SKILL.md'), /has an allow rule for a headless run/);
    assert.match(read('.claude/skills/skill-1-plan/SKILL.md'), /"run": true/);
    assert.match(read('AGENTS.md'), /has `"run": true`/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the reporting rules and the browser-test gate render into the skills that report', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const skill = (r, s) => readFileSync(path.join(r, '.claude/skills', s, 'SKILL.md'), 'utf8');
    for (const s of ['skill-3-test', 'skill-4-verify', 'skill-5-ship', 'decision-sheet', 'skill-6-finish']) {
      assert.match(skill(repo, s), /^## Reporting rules$/m, s);
      assert.match(skill(repo, s), /6 of 10 tickets have pictures/, s);
    }
    assert.match(skill(repo, 'skill-5-ship'), /## Step 5\.5 — Browser-test gate/);
    assert.match(skill(repo, 'skill-5-ship'), /BLOCKED — browser test \(<reason>\)/);
    assert.match(skill(repo, 'skill-auto-pipeline'), /Never end your turn between two phases/);
    assert.match(skill(repo, 'decision-sheet'), /Browser test: <k> of <n> tickets/);
    assert.doesNotMatch(skill(plain.repo, 'skill-5-ship'), /Browser-test gate/);
    assert.match(skill(plain.repo, 'skill-auto-pipeline'), /Never end your turn between two phases/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
});

test('verify shows layout paths that do not exist and CONFIG blocks that differ from the answers', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const lanes = path.join(repo, '.claude/scripts/plan-lanes.mjs');
    writeFileSync(lanes, readFileSync(lanes, 'utf8').replace(/^const FOOTPRINT_ROOTS = .*$/m, "const FOOTPRINT_ROOTS = ['frontend/'];"));
    const out = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    const by = (id) => out.results.find((r) => r.id === id);
    assert.equal(by('layout-paths').ok, false);
    assert.match(by('layout-paths').detail, /src\//);
    assert.equal(by('config-drift').ok, false);
    assert.match(by('config-drift').detail, /plan-lanes\.mjs/);
    assert.deepEqual(out.failed, [], 'tips never fail the run');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('after a run, compaction picks the session from this run, compacts above the threshold, and never fails the run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const home = path.join(dir, 'home'), wt = path.join(dir, 'wt'), bin = path.join(dir, 'bin');
    const sdir = path.join(home, '.claude/projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(sdir, { recursive: true }); mkdirSync(wt); mkdirSync(bin);
    const usage = (n) => JSON.stringify({ type: 'assistant', isSidechain: false, message: { usage: { input_tokens: 10, cache_read_input_tokens: n - 10, cache_creation_input_tokens: 0 } } });
    const head = JSON.stringify({ type: 'user', entrypoint: 'sdk-cli', message: { content: '/skill-auto-pipeline x.md' } });
    writeFileSync(path.join(sdir, 'old.jsonl'), [head, usage(300000)].join('\n') + '\n');
    writeFileSync(path.join(sdir, 'new.jsonl'), [head, usage(200000)].join('\n') + '\n');
    // the log of a resumed run: the older session's init event comes before this session's offset
    const before = JSON.stringify({ type: 'system', subtype: 'init', session_id: 'old' }) + '\n';
    const log = path.join(dir, 'x.log'), report = path.join(dir, 'x.md');
    writeFileSync(log, before + 'not json\n' + JSON.stringify({ type: 'system', subtype: 'init', session_id: 'new' }) + '\n');
    // a fake claude: appends a compact_boundary to the --resume session, or fails when FAIL is set
    const endedRec = path.join(dir, 'ended');
    writeFileSync(path.join(bin, 'claude'), `#!/usr/bin/env bash
echo "ENDED \${AUTO_PIPELINE_RUN_ENDED:-unset}" >> "${endedRec}"
[ -z "\${FAIL:-}" ] || exit 3
while [ $# -gt 0 ]; do [ "$1" = --resume ] && id="$2"; shift; done
echo '{"type":"system","subtype":"compact_boundary","compactMetadata":{"preTokens":200000,"postTokens":81234}}' >> "${sdir}/$id.jsonl"
`, { mode: 0o755 });
    const fns = ['now', 'compact_instructions', 'session_dir', 'run_session_id', 'context_tokens', 'compact_skip', 'compact_session'];
    const run = (env) => {
      writeFileSync(report, '## Timeline\n\n');
      const r = pipelineBash(repo, fns, `COMPACT_MIN_TOKENS="\${AUTO_PIPELINE_COMPACT_MIN_TOKENS:-150000}"; mark="$(mktemp)"; touch -t 200001010000 "$mark"
        compact_session "${wt}" "${report}" "${log}" /dev/null ${Buffer.byteLength(before)} "$mark" || true; echo DONE`,
      { HOME: home, PATH: `${bin}:${process.env.PATH}`, ...env });
      assert.match(r.stdout, /DONE/, r.stderr);
      return readFileSync(report, 'utf8');
    };
    assert.match(run({ AUTO_PIPELINE_COMPACT_MIN_TOKENS: '0' }), /compaction skipped: turned off/);
    assert.match(run({ AUTO_PIPELINE_COMPACT_MIN_TOKENS: '250000' }), /compaction skipped: context 200k is under the 250k threshold \(session new\)/);
    assert.match(run({ FAIL: '1' }), /compaction failed \(exit code 3\): session new keeps its full context/);
    assert.match(run({}), /compacting session new \(200k\)[\s\S]*session compacted 200k -> 81k \(session new\)/);
    // the end-of-run /compact runs with AUTO_PIPELINE_RUN_ENDED=1 (the SessionStart hook reads it)
    assert.deepEqual([...new Set(readFileSync(endedRec, 'utf8').trim().split('\n'))], ['ENDED 1']);
    assert.doesNotMatch(readFileSync(path.join(sdir, 'old.jsonl'), 'utf8'), /compact_boundary/, 'the older session is never compacted');
    // compacted already: the size is the one after the compaction, so it is not compacted again
    assert.match(run({}), /compaction skipped: context 81k is under the 150k threshold/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const render = await import(path.join(SKILL, 'scripts/render.mjs'));

test('templatesHash is 16 hex, the same twice, and changes when one byte of a template changes', () => {
  const h = render.templatesHash();
  assert.match(h, /^[0-9a-f]{16}$/);
  assert.equal(render.templatesHash(), h);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'templates-hash-'));
  try {
    const copy = path.join(dir, 'templates');
    execFileSync('cp', ['-R', path.join(SKILL, 'templates'), copy]);
    assert.equal(render.templatesHash(copy), h, 'a copy has the same hash');
    const f = path.join(copy, 'core', 'AGENTS.md.tmpl');
    const text = readFileSync(f, 'utf8');
    writeFileSync(f, text.slice(0, -1) + (text.endsWith('x') ? 'y' : 'x'));
    assert.notEqual(render.templatesHash(copy), h, 'one changed byte changes the hash');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('dedupeRules drops exact duplicates and rules that a broader prefix rule covers', () => {
  assert.deepEqual(render.dedupeRules(['Bash(pnpm format:check*)', 'Bash(pnpm format:check)', 'Bash(pnpm lint*)', 'Bash(pnpm lint:check)',
    'Bash(npx oxlint)', 'Bash(npx oxlint *)', 'Read(./**)', 'Read(./**)', 'Bash(git hash-object*)', 'Bash(git hash-object*)']),
  ['Bash(pnpm format:check*)', 'Bash(pnpm lint*)', 'Bash(npx oxlint)', 'Bash(npx oxlint *)', 'Read(./**)', 'Bash(git hash-object*)']);
});

test('settings.json: deny holds only destructive rules (force push yes, plain push no), and the shared allow list has no PR write rule', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.rules.extraAllow = ['Bash(pnpm lint:check)', 'Bash(git hash-object*)']; return p; });
  try {
    const s = JSON.parse(readFileSync(path.join(repo, '.claude/settings.json'), 'utf8'));
    // a plain push is never denied (lesson 1); a force push and a new repo are
    assert.ok(!s.permissions.deny.some((d) => /^Bash\(git push(\*)?\)$/.test(d)), s.permissions.deny.join(', '));
    for (const d of ['Bash(git push --force*)', 'Bash(git push -f*)', 'Bash(gh repo create*)']) assert.ok(s.permissions.deny.includes(d), d);
    // read-only PR and git commands are allowed, so a chat that continues a run does not ask; no PR write rule
    for (const a of ['Bash(gh pr view*)', 'Bash(gh pr diff*)', 'Bash(gh pr list*)', 'Bash(git fetch*)', 'Bash(git ls-tree*)', 'Bash(git rev-parse*)', 'Bash(git cat-file*)']) assert.ok(s.permissions.allow.includes(a), a);
    assert.deepEqual(s.permissions.allow.filter((a) => /^Bash\((git push|gh pr )/.test(a) && !/^Bash\(gh pr (view|diff|list)\*\)$/.test(a)), []);
    assert.equal(s.permissions.allow.filter((a) => a.startsWith('Bash(git hash-object')).length, 1);
    assert.ok(!s.permissions.allow.includes('Bash(pnpm lint:check)'), 'covered by Bash(pnpm lint*)');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a validator prints one list: the generic lines with the new project limits appended', () => {
  const tmpl = '@@IFNOT HAS_VALIDATOR_LIMITS@@\n- **Never:** sign in, open a browser, or change a database row or a file.\n- **Never read or print secrets:** no password, token or key from `.env` files.\n@@END@@\n';
  assert.deepEqual(render.mergeLimits(['open a browser', 'change a database row'], tmpl), [], 'all covered: the generic lines stay as they are');
  assert.deepEqual(render.mergeLimits(['load a page', 'load a page', 'read an OAuth client secret'], tmpl), [
    '- **Never:** sign in, open a browser, or change a database row or a file. Also never: load a page.',
    '- **Never read or print secrets:** no password, token or key from `.env` files. Also never: read an OAuth client secret.']);
  const { dir, repo } = bootstrapRepo((p) => { p.rules.validatorLimits = ['load a page']; return p; });
  try {
    const v = readFileSync(path.join(repo, '.claude/agents/plan-validator.md'), 'utf8');
    assert.equal((v.match(/^- \*\*Never:\*\*/gm) || []).length, 1, v);
    assert.match(v, /Also never: load a page\./);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the verify audit skips the generic Secrets row when a hard rule covers secrets, and its lint row is check-only', () => {
  const { dir, repo } = bootstrapRepo((p) => {
    p.rules.hard.push({ title: 'Config and secrets', rule: 'Code reads config only through the config service.' });
    return p;
  });
  try {
    const v = readFileSync(path.join(repo, '.claude/skills/skill-4-verify/SKILL.md'), 'utf8');
    assert.doesNotMatch(v, /^\| \d+ \| Secrets \|/m);
    assert.match(v, /^\| \d+ \| Config and secrets \|/m);
    assert.match(v, /^\| 2 \| Lint and format \| `pnpm lint:check`.*Never a `--fix` command/m);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('changelog.validateCmd replaces the rendered validator in the gate, the docs and the allow list', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.changelog.validateCmd = 'pnpm changelog:validate'; return p; });
  try {
    assert.ok(!existsSync(path.join(repo, '.claude/scripts/changelog-validate.mjs')));
    const gate = readFileSync(path.join(repo, '.github/workflows/changelog-gate.yml'), 'utf8');
    assert.match(gate, /run: pnpm changelog:validate$/m);
    assert.match(gate, /CHANGELOG_SKIP: .*no-changelog/);
    assert.match(gate, /pnpm install --frozen-lockfile/);
    for (const f of ['changelog.d/README.md', 'changelog.d/AGENTS.md', '.claude/skills/changelog-entry/SKILL.md']) {
      const t = readFileSync(path.join(repo, f), 'utf8');
      assert.match(t, /`pnpm changelog:validate`/, f);
      assert.doesNotMatch(t, /changelog-validate\.mjs/, f);
    }
    const allow = JSON.parse(readFileSync(path.join(repo, '.claude/settings.json'), 'utf8')).permissions.allow;
    assert.ok(allow.includes('Bash(pnpm changelog:validate)'));
    assert.ok(!allow.some((a) => a.includes('changelog-validate.mjs')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('registry.browserTestProject names the browser-test profile in auto-pipeline.sh and register.mjs', () => {
  const { dir, repo } = bootstrapRepo((p) => { webUi(p); p.registry.browserTestProject = 'acme'; return p; });
  try {
    assert.match(readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8'), /^BROWSER_TEST_PROJECT="acme"$/m);
    const r = node('register.mjs', ['.', '--registry', path.join(dir, 'reg.json'), '--qa-home', path.join(dir, 'qa')], repo);
    assert.equal(r.status, 0, r.stderr);
    if (!/skipped: .* is missing/.test(r.stdout)) assert.match(r.stdout, /profile\.mjs' (init|add-repo) 'acme'/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('codex on by default: Codex checks the plan and runs in each verify round', () => {
  const read = (r, f) => readFileSync(path.join(r, f), 'utf8');
  const def = bootstrapRepo();
  const civ = bootstrapRepo((p) => { p.pipeline.codexInVerify = true; return p; });
  const no = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  try {
    // unset (the example answers) and an explicit true render the same Codex-in-verify texts
    for (const r of [def.repo, civ.repo]) {
      const v = read(r, '.claude/skills/skill-4-verify/SKILL.md');
      assert.match(v, /^## Step 1 — Bug hunt \(max 2 rounds; each round is one Claude review, then one Codex review\)$/m);
      assert.doesNotMatch(v, /@@/);
      assert.match(pipelineOf(r), /codex-report/);
      assert.match(read(r, '.claude/skills/decision-sheet/SKILL.md'), /Verify already ran Codex/);
      const agents = read(r, 'AGENTS.md');
      assert.match(agents, /--no-codex/);
      assert.ok(agents.includes('round 2 only after a behaviour fix'));
    }
    // an explicit false keeps Codex out of verify; it still checks the plan and runs in the decision sheet
    const v = read(no.repo, '.claude/skills/skill-4-verify/SKILL.md');
    assert.match(v, /^## Step 1 — Bug hunt \(code-review loop, max 2 rounds\)$/m);
    assert.doesNotMatch(v, /Codex/);
    const sheet = read(no.repo, '.claude/skills/decision-sheet/SKILL.md');
    assert.match(sheet, /^## Step 2 — Codex review/m);
    assert.doesNotMatch(sheet, /--codex-report/);
    assert.match(read(no.repo, '.claude/skills/skill-auto-validate-plan/SKILL.md'), /Codex/);
    assert.doesNotMatch(read(no.repo, 'AGENTS.md'), /--no-codex/);
  } finally {
    for (const r of [def, civ, no]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('codexInVerify: verify runs the Codex code review, the sheet reuses it, and the code-reviews folder is ignored; codex off: none of it', () => {
  const read = (r, f) => readFileSync(path.join(r, f), 'utf8');
  const on = bootstrapRepo((p) => { p.pipeline.codexInVerify = true; return p; });
  const off = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    const v = read(on.repo, '.claude/skills/skill-4-verify/SKILL.md');
    assert.match(v, /^## Step 1 — Bug hunt \(max 2 rounds; each round is one Claude review, then one Codex review\)$/m);
    assert.doesNotMatch(v, /^## Step 1 — Bug hunt \(code-review loop/m);
    assert.match(v, /validate-implementation skill .*Base: develop\./);
    assert.match(v, /argument-hint: .*--no-codex/);
    assert.doesNotMatch(v, /@@/);
    // one report per branch, overwritten each round: ship, plan-lanes and the dashboard read only this name
    assert.match(v, /-o "\.plans\/\.code-reviews\/<branch-with-slashes-as-dashes>-codex\.md"/);
    assert.match(pipelineOf(on.repo), /--codex-report <path>` with the Codex report that row 1 names \(`\.plans\/\.code-reviews\/<branch-with-slashes-as-dashes>-codex\.md`/);
    assert.match(read(on.repo, '.claude/skills/decision-sheet/SKILL.md'), /`\.plans\/\.code-reviews\/<branch-with-slashes-as-dashes>-codex\.md`, which each round overwrites/);
    assert.match(read(on.repo, '.claude/scripts/plan-lanes.mjs'), /'-codex\.md'/);
    for (const f of ['.claude/skills/skill-4-verify/SKILL.md', '.claude/skills/skill-auto-pipeline/SKILL.md', '.claude/skills/decision-sheet/SKILL.md', '.claude/skills/skill-5-ship/SKILL.md']) {
      assert.doesNotMatch(read(on.repo, f), /codex-round/, f);
    }
    assert.match(read(on.repo, '.claude/skills/decision-sheet/SKILL.md'), /Verify already ran Codex/);
    assert.match(read(on.repo, '.gitignore'), /^\.plans\/\.code-reviews\/$/m);
    const offV = read(off.repo, '.claude/skills/skill-4-verify/SKILL.md');
    assert.match(offV, /^## Step 1 — Bug hunt \(code-review loop, max 2 rounds\)$/m);
    assert.doesNotMatch(offV, /Codex/);
    assert.doesNotMatch(offV, /@@/);
    assert.doesNotMatch(pipelineOf(off.repo), /codex-report/);
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

// write plans and validation reports into a rendered repo, then run its plan-lanes.mjs
function lanesWith({ dir, repo }, plans, reports, json = true) {
  const vdir = path.join(repo, '.plans/.validations');
  mkdirSync(vdir, { recursive: true });
  for (const [slug, title] of Object.entries(plans)) writeFileSync(path.join(repo, '.plans', slug + '.md'), `# Plan: ${title}\n\n## Steps\n\n1. Change \`src/${slug}.ts\`.\n`);
  for (const f of reports) writeFileSync(path.join(vdir, f), '# report\n');
  const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', ...(json ? ['--json'] : [])],
    { cwd: repo, encoding: 'utf8', env: { ...process.env, HOME: dir } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

// write full plan texts (slug -> text) into a rendered repo's .plans/
function writePlans(repo, plans) {
  mkdirSync(path.join(repo, '.plans'), { recursive: true });
  for (const [slug, text] of Object.entries(plans)) writeFileSync(path.join(repo, '.plans', slug + '.md'), text);
}
// write one file of the dashboard's central state for the project <name>, under HOME = dir
function writeState(dir, name, file, data) {
  const d = path.join(dir, '.claude/pipeline-dashboard/state', name);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, file), JSON.stringify(data));
}
// run the rendered plan-lanes.mjs with HOME = c.dir; the parsed JSON, or the text
function runLanes(c, json = true) {
  const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', ...(json ? ['--json'] : [])],
    { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
  assert.equal(r.status, 0, r.stderr);
  return json ? JSON.parse(r.stdout) : r.stdout;
}
// a plan text with optional header lines and the code files it changes
const waitPlan = (slug, { header = [], files = [`src/${slug}.ts`], body = '' } = {}) =>
  `# Plan: ${slug}\n\n${header.map((h) => h + '\n').join('')}\n## Steps\n\n1. Change ${files.map((f) => '`' + f + '`').join(', ')}.\n${body}`;
const WAITS_PR12 = '- **Waits for**: acme-web PR #12 merged';
const inBatch = (out, slug) => out.recommendedBatch.some((p) => p.slug === slug);
const planOf = (out, slug) => out.plans.find((p) => p.slug === slug);

test('plan-lanes takes a title with "parent plan" as a parent plan, and a title word such as /merge-parent not', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, {
      'ana-plan': '# Plan: /merge-parent gives the version its next step\n\n- **Parent**: .plans/demo-parent.md\n\n## Steps\n\n1. Change `src/ana-plan.ts`.\n',
      'demo-parent': '# Plan: Demo work — parent plan\n\n## Plans\n\n1. ana-plan.\n',
    });
    const out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'), JSON.stringify(out.excluded));
    assert.match(out.excluded.find((x) => x.slug === 'demo-parent').reason, /roadmap\/parent plan/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes keeps a plan with an unmet Waits for line out of the batch', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    // no watcher state at all
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'), JSON.stringify(out.recommendedBatch));
    assert.ok(inBatch(out, 'bea-plan'));
    assert.equal(out.waitingCount, 1);
    assert.equal(out.waiting.length, 1);
    const [w] = out.waiting;
    assert.equal(w.slug, 'ana-plan');
    assert.deepEqual(w.conditions, ['acme-web PR #12 merged']);
    assert.ok(!('met' in w));
    assert.equal(w.file, '.plans/ana-plan.md');
    assert.equal(w.checkedAt, null);
    assert.match(w.note, /no watcher state/);
    assert.ok(out.lanes.some((l) => l.members.includes('ana-plan')), 'a waiting plan stays in its lane');
    assert.equal(planOf(out, 'bea-plan').waits, null);
    const text = runLanes(c, false);
    assert.match(text, /\nWAITING /);
    assert.match(text, /ana-plan — acme-web PR #12 merged\n {6}no watcher state/);
    assert.match(text, /ana-plan {2}files=.*⏳WAITING/);
    assert.match(text, /waiting: 1/);

    // a watch.json that holds null reads as no watcher state, with no crash
    writeState(c.dir, 'acme-api', 'watch.json', null);
    const nul = runLanes(c);
    assert.ok(!inBatch(nul, 'ana-plan'));
    assert.match(nul.waiting[0].note, /no watcher state/);
    // a plan-meta.json, runs.json or plan-summaries.json that holds null does not crash either
    for (const f of ['plan-meta.json', 'runs.json', 'plan-summaries.json']) writeState(c.dir, 'acme-api', f, null);
    assert.ok(inBatch(runLanes(c), 'bea-plan'));
    rmSync(path.join(c.dir, '.claude/pipeline-dashboard/state/acme-api/runs.json'));
    rmSync(path.join(c.dir, '.claude/pipeline-dashboard/state/acme-api/plan-summaries.json'));

    // a parked waiting plan says that the watcher does not start it
    writeState(c.dir, 'acme-api', 'plan-meta.json', { 'ana-plan': { status: 'parked' } });
    const parked = runLanes(c);
    assert.match(parked.waiting.find((x) => x.slug === 'ana-plan').note, /status parked: the watcher does not start it by itself/);
    // a proposed waiting plan says the same
    writeState(c.dir, 'acme-api', 'plan-meta.json', { 'ana-plan': { status: 'proposed' } });
    assert.match(runLanes(c).waiting.find((x) => x.slug === 'ana-plan').note, /status proposed: the watcher does not start it by itself/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes reads met and checkedAt of the watcher: met is met at any age, else the age is in the note', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    const now = new Date().toISOString();
    const ago = (ms) => new Date(Date.now() - ms).toISOString();
    const watchWith = (data) => { writeState(c.dir, 'acme-api', 'watch.json', data); return runLanes(c); };

    // met by the watcher, fresh check → ready
    let out = watchWith({ met: { 'ana-plan': true }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.deepEqual(out.waiting, []);
    assert.deepEqual(planOf(out, 'ana-plan').waits, { conditions: ['acme-web PR #12 merged'], met: true, checkedAt: now, stale: false, note: null, results: null });

    // met stays met when the check is old or missing (1A+)
    for (const data of [{ met: { 'ana-plan': true }, checkedAt: ago(2 * 3600e3) }, { met: { 'ana-plan': true } }]) {
      out = watchWith(data);
      assert.ok(inBatch(out, 'ana-plan'), JSON.stringify(data));
      const w = planOf(out, 'ana-plan').waits;
      assert.equal(w.met, true);
      assert.equal(w.stale, true);
      assert.equal(w.note, null);
    }

    // not met: the note tells the age of the last check
    const cases = [
      [{ met: {}, checkedAt: ago(2 * 3600e3) }, true, /last checked 120 min ago/],
      [{ met: {} }, true, /last checked never/],
      [{ met: {}, checkedAt: 'not a time' }, true, /at an unknown time/],
      [{ met: {}, checkedAt: new Date(Date.now() + 3600e3).toISOString() }, true, /at an unknown time/],
      [{ met: {}, checkedAt: now }, false, null],
      // the 10-minute limit: 5 min is fresh, 11 min is stale
      [{ met: {}, checkedAt: ago(5 * 60e3) }, false, null],
      [{ met: {}, checkedAt: ago(11 * 60e3) }, true, /last checked 11 min ago/],
      // the blank state of the watcher's first tick (loadWatch)
      [{ prs: null, outcomes: null, launched: {}, met: {}, errors: {}, since: now, checkedAt: null }, true, /last checked never/],
    ];
    for (const [data, stale, note] of cases) {
      out = watchWith(data);
      const msg = JSON.stringify(data);
      assert.ok(!inBatch(out, 'ana-plan'), msg);
      const w = out.waiting.find((x) => x.slug === 'ana-plan');
      assert.equal(w.stale, stale, msg);
      assert.equal(w.checkedAt, typeof data.checkedAt === 'string' ? data.checkedAt : null, msg);
      if (note) { assert.match(w.note, note, msg); assert.doesNotMatch(w.note, /NaN|no watcher state/, msg); }
      else assert.equal(w.note, null, msg);
    }
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test("plan-lanes reads the watcher's result per condition: changed lines are not met, errors are in the note", () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    const now = new Date().toISOString();
    const watchWith = (data) => { writeState(c.dir, 'acme-api', 'watch.json', data); return runLanes(c); };

    // the same texts and met → in the batch, results = the saved list
    const saved = [{ text: 'acme-web PR #12 merged', met: true, error: null }];
    let out = watchWith({ met: { 'ana-plan': true }, waits: { 'ana-plan': saved }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.deepEqual(planOf(out, 'ana-plan').waits.results, saved);

    // other texts and met → the owner changed the lines: not met, the changed-lines note, no results
    out = watchWith({ met: { 'ana-plan': true }, waits: { 'ana-plan': [{ text: 'acme-web PR #11 merged', met: true, error: null }] }, checkedAt: now });
    assert.ok(!inBatch(out, 'ana-plan'));
    const w = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.ok(w);
    assert.equal(planOf(out, 'ana-plan').waits.met, false);
    assert.equal(w.note, "the Waits for lines changed after the watcher's last check: it checks them again on its next tick");
    assert.equal(w.results, null);

    // other texts on a plan the watcher started before (a failed start): the watcher never checks it again, so the note says to launch by hand
    out = watchWith({ met: { 'ana-plan': true }, launched: { 'ana-plan': { at: now, mode: 'pr', state: 'failed' } },
      waits: { 'ana-plan': [{ text: 'acme-web PR #11 merged', met: true, error: null }] }, checkedAt: now });
    assert.ok(!inBatch(out, 'ana-plan'));
    assert.equal(out.waiting.find((x) => x.slug === 'ana-plan').note,
      'the Waits for lines changed after the watcher started the plan: it does not check or start it again; launch it by hand when the condition is met');

    // not met, a fresh check, a saved error → the error is in the note
    out = watchWith({ met: {}, waits: { 'ana-plan': [{ text: 'acme-web PR #12 merged', met: false, error: 'unknown project' }] }, checkedAt: now });
    const e = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.equal(e.note, 'cannot check: acme-web PR #12 merged (unknown project)');
    assert.deepEqual(e.results, [{ text: 'acme-web PR #12 merged', met: false, error: 'unknown project' }]);

    // a watch.json from before (no waits key) and met → in the batch, no results
    out = watchWith({ met: { 'ana-plan': true }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.equal(planOf(out, 'ana-plan').waits.results, null);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes does not list a running plan as waiting', () => {
  const c = bootstrapRepo();
  try {
    const shared = ['src/shared-a.ts', 'src/shared-b.ts', 'src/shared-c.ts'];
    writePlans(c.repo, {
      'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12], files: shared }),
      'bea-plan': waitPlan('bea-plan', { files: shared }),
    });
    // the test process is alive, so the dashboard run of ana-plan counts as live
    writeState(c.dir, 'acme-api', 'runs.json', { 'ana-plan': { pid: process.pid, exitCode: null } });
    const out = runLanes(c);
    assert.ok(out.inFlight.some((r) => r.slug === 'ana-plan'));
    assert.ok(!out.waiting.some((w) => w.slug === 'ana-plan'));
    const bea = out.recommendedBatch.find((p) => p.slug === 'bea-plan');
    assert.ok(bea, JSON.stringify(out.recommendedBatch));
    assert.deepEqual(bea.sharesWithWaiting, []);
    assert.ok(bea.blockedByActiveRun.some((b) => b.slug === 'ana-plan'));
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes finds its state folder by the registry name, not the folder name', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    mkdirSync(path.join(c.dir, '.claude'), { recursive: true });
    const registry = (root) => writeFileSync(path.join(c.dir, '.claude/pipeline-projects.json'),
      JSON.stringify({ projects: [null, { name: 'acme-backend', root }] }));
    writeState(c.dir, 'acme-backend', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    writeState(c.dir, 'acme-backend', 'plan-summaries.json', { 'ana-plan': 'Ana summary' });

    registry(c.repo);
    let out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'), 'the state came from state/acme-backend/');
    assert.equal(planOf(out, 'ana-plan').summary, 'Ana summary');

    // a root written with ~ (HOME is c.dir)
    registry('~/' + path.relative(c.dir, c.repo));
    out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'));
    assert.equal(planOf(out, 'ana-plan').summary, 'Ana summary');

    // another root: the folder name acme-api is used, which has no watcher state
    registry(path.join(c.dir, 'other-repo'));
    out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'));
    assert.match(out.waiting[0].note, /no watcher state/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes in a linked worktree reads the state folder of its main checkout', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...args], { cwd: c.repo });
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    const wt = path.join(c.dir, 'worktrees', 'acme-api', 'ana-plan');
    git('worktree', 'add', '-q', '-b', 'auto/ana-plan', wt);
    writeState(c.dir, 'acme-backend', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    mkdirSync(path.join(c.dir, '.claude'), { recursive: true });
    writeFileSync(path.join(c.dir, '.claude/pipeline-projects.json'), JSON.stringify({ projects: [{ name: 'acme-backend', root: c.repo }] }));
    const met = planOf(runLanes({ ...c, repo: wt }), 'ana-plan').waits;
    assert.equal(met.met, true, 'registry match through the main checkout');

    // no registry entry: the folder name of the main checkout (acme-api), not of the worktree (ana-plan)
    rmSync(path.join(c.dir, '.claude/pipeline-projects.json'));
    writeState(c.dir, 'acme-api', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    assert.equal(planOf(runLanes({ ...c, repo: wt }), 'ana-plan').waits.met, true);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes says that the watcher does not start a waiting plan with a run report', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    mkdirSync(path.join(c.repo, '.plans/auto-runs'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/auto-runs/ana-plan.md'), '# Run\n\n## Status: FAILED\n');
    writeState(c.dir, 'acme-api', 'watch.json', { met: {}, checkedAt: new Date().toISOString() });
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'));
    const w = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.ok(w, JSON.stringify(out.waiting));
    assert.match(w.note, /run report \.plans\/auto-runs\/ana-plan\.md exists: the watcher does not check or start it/);
    // the live PR body and the ticket bodies of a run are side files, not run reports
    for (const f of ['ana-plan-pr-body-live.md', 'ana-plan-ticket-D1.md', 'ana-plan-ticket-D12.md'])
      writeFileSync(path.join(c.repo, '.plans/auto-runs', f), '# side file\n');
    const side = runLanes(c).staleReports.map((r) => r.slug);
    for (const s of ['ana-plan-pr-body-live', 'ana-plan-ticket-D1', 'ana-plan-ticket-D12']) assert.ok(!side.includes(s), s + ' is no run');

    // a plan named like an Object.prototype key has no run report
    writePlans(c.repo, { constructor: waitPlan('constructor', { header: [WAITS_PR12] }) });
    const proto = runLanes(c).waiting.find((x) => x.slug === 'constructor');
    assert.ok(proto, 'constructor waits');
    assert.equal(proto.note, null);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes reads only Waits for lines of the header, outside fences, without backticks', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, {
      'ana-plan': waitPlan('ana-plan', { header: ['- **Waits for**: `acme-web PR #12 merged`', '- **Waits for**: submodule contracts contains 1a2b3c4'] }),
      'cid-plan': waitPlan('cid-plan', { body: '\n- **Waits for**: acme-web PR #4 merged\n' }),
      'dan-plan': waitPlan('dan-plan', { header: ['```', '- **Waits for**: acme-web PR #3 merged', '## Example', '```'] }),
      'gus-plan': waitPlan('gus-plan', { header: ['```', '## Example', '```', WAITS_PR12] }),
    });
    const out = runLanes(c);
    assert.deepEqual(planOf(out, 'ana-plan').waits.conditions, ['acme-web PR #12 merged', 'submodule contracts contains 1a2b3c4']);
    for (const slug of ['cid-plan', 'dan-plan']) {
      assert.ok(inBatch(out, slug), slug);
      assert.equal(planOf(out, slug).waits, null, slug);
    }
    assert.ok(!inBatch(out, 'gus-plan'));
    assert.deepEqual(out.waiting.find((w) => w.slug === 'gus-plan').conditions, ['acme-web PR #12 merged']);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes warns on a batch plan that shares files with a waiting plan', () => {
  const c = bootstrapRepo();
  try {
    const shared = ['src/shared-a.ts', 'src/shared-b.ts', 'src/shared-c.ts'];
    writePlans(c.repo, {
      'eva-plan': waitPlan('eva-plan', { header: [WAITS_PR12], files: shared }),
      'fay-plan': waitPlan('fay-plan', { files: shared }),
    });
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'eva-plan'));
    const fay = out.recommendedBatch.find((p) => p.slug === 'fay-plan');
    assert.ok(fay, JSON.stringify(out.recommendedBatch));
    assert.deepEqual(fay.sharesWithWaiting, [{ slug: 'eva-plan', conditions: ['acme-web PR #12 merged'], files: shared }]);
    assert.match(runLanes(c, false), /!! shares 3 file\(s\) with waiting plan eva-plan \(acme-web PR #12 merged\), which can start by itself when met/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes counts Claude and Codex rounds with old and new names', () => {
  const a = bootstrapRepo();
  const b = bootstrapRepo();
  try {
    const reports = ['ana-plan-validation-claude-1.md', 'ana-plan-validation-codex-1.md', 'ana-plan-validation-round-1.md',
      'ana-plan-validation-2.md', 'ana-plan-codex-raw-2.md', 'ana-plan-validation-codex-2.md', 'ana-plan-round-2.md',
      'ana-plan-external-1.md', 'ana-plan-validation-claude-4.md', 'ana-plan-codex-raw-5.md'];
    const out = JSON.parse(lanesWith(a, { 'ana-plan': 'Ana plan', 'bea-plan': 'Bea plan' }, reports));
    const ana = out.plans.find((p) => p.slug === 'ana-plan');
    // -codex-raw-2 and -validation-codex-2 are one round; the rounds are 1, 2, 4 and 5
    assert.deepEqual(ana.validation, { claude: 3, codex: 3, rounds: 4 });
    // a plan with no reports has all three counts, at 0
    assert.deepEqual(out.plans.find((p) => p.slug === 'bea-plan').validation, { claude: 0, codex: 0, rounds: 0 });
    const text = lanesWith(a, {}, [], false);
    assert.ok(out.recommendedBatch.some((p) => p.slug === 'ana-plan'), JSON.stringify(out.excluded));
    assert.match(text, /validation=3c\/3x\/4r/);
    // an empty report (a Codex run that stopped early) and a report of blank lines count for no validator and no round
    const bdir = path.join(b.repo, '.plans/.validations');
    mkdirSync(bdir, { recursive: true });
    writeFileSync(path.join(bdir, 'ana-plan-validation-claude-1.md'), '');
    writeFileSync(path.join(bdir, 'ana-plan-validation-codex-3.md'), '');
    writeFileSync(path.join(bdir, 'ana-plan-validation-claude-4.md'), '\n  \n');
    // one owner per name: -validation-codex-1 is ana-plan's new Codex report, -validation-codex-raw-1 is ana-plan-validation's old one
    const two =JSON.parse(lanesWith(b, { 'ana-plan': 'Ana plan', 'ana-plan-validation': 'Ana validation' },
      // a report name that is also an Object.prototype key must not crash the script
      ['ana-plan-validation-codex-1.md', 'ana-plan-validation-codex-raw-1.md', 'constructor-validation-1.md']));
    const by = (slug) => two.plans.find((p) => p.slug === slug).validation;
    assert.deepEqual(by('ana-plan'), { claude: 0, codex: 1, rounds: 1 });
    assert.deepEqual(by('ana-plan-validation'), { claude: 0, codex: 1, rounds: 1 });
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('plan-lanes ranks a lane by validation rounds, not by report files', () => {
  const c = bootstrapRepo();
  try {
    // both plans change the same three files (a hard overlap: more than 2), so they share one lane
    // and the batch takes one of them.
    // ana-plan: 3 rounds, Claude only (3 files). bea-plan: 2 rounds, both validators (4 files).
    const vdir = path.join(c.repo, '.plans/.validations');
    mkdirSync(vdir, { recursive: true });
    for (const slug of ['ana-plan', 'bea-plan'])
      writeFileSync(path.join(c.repo, '.plans', slug + '.md'),
        `# Plan: ${slug}\n\n## Steps\n\n1. Change \`src/shared-a.ts\`, \`src/shared-b.ts\` and \`src/shared-c.ts\`.\n`);
    for (const f of ['ana-plan-validation-claude-1.md', 'ana-plan-validation-claude-2.md', 'ana-plan-validation-claude-3.md',
      'bea-plan-validation-claude-1.md', 'bea-plan-validation-codex-1.md', 'bea-plan-validation-claude-2.md', 'bea-plan-validation-codex-2.md'])
      writeFileSync(path.join(vdir, f), '# report\n');
    const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'],
      { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const picked = out.recommendedBatch.map((p) => p.slug).filter((s) => s === 'ana-plan' || s === 'bea-plan');
    assert.deepEqual(picked, ['ana-plan'], 'more rounds wins, though bea-plan has more report files');
  } finally {
    rmSync(c.dir, { recursive: true, force: true });
  }
});

test('plan-lanes treats a soft folder entry as soft for every file under it', () => {
  const c = bootstrapRepo((p) => { p.layout.softFiles = [...(p.layout.softFiles || []), 'src/locales/']; return p; });
  try {
    // before the fix, a folder entry matched no file, so every translation file was hard
    for (const slug of ['ana-texts', 'bea-texts'])
      writeFileSync(path.join(c.repo, '.plans', slug + '.md'),
        `# Plan: ${slug}\n\n## Steps\n\n1. Change \`src/locales/en/a.json\`, \`src/locales/de/a.json\` and \`src/locales/sl/a.json\`.\n`);
    const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'],
      { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stderr);
    const ana = JSON.parse(r.stdout).plans.find((p) => p.slug === 'ana-texts');
    assert.equal(ana.hardFileCount, 0, 'files under a soft folder are not hard');
    assert.deepEqual(ana.softFiles, ['src/locales/de/a.json', 'src/locales/en/a.json', 'src/locales/sl/a.json']);
  } finally {
    rmSync(c.dir, { recursive: true, force: true });
  }
});

test('the validation skills write the report names of their author', () => {
  const read = (r, f) => readFileSync(path.join(r, f), 'utf8');
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    const auto = read(on.repo, '.claude/skills/skill-auto-validate-plan/SKILL.md');
    const outArg = auto.match(/-o "([^"]+)"/)?.[1];
    assert.equal(outArg, '.plans/.validations/<plan-base>-validation-codex-<n>.md');
    assert.match(auto, /^- \*\*Claude\*\*:.*<plan-base>-validation-claude-<n>\.md/m);
    const logLines = (s) => s.split('\n').filter((l) => /^Write one decision log/.test(l));
    assert.ok(logLines(auto).length > 0);
    for (const l of logLines(auto)) {
      assert.match(l, /<plan-base>-validation-round-<n>\.md/);
      assert.doesNotMatch(l, /<plan-base>-round-<n>\.md/);
    }
    assert.doesNotMatch(outArg, /codex-raw/);
    const stopRule = (s) => s.split('\n').find((l) => l.includes('**Continue.**'));
    assert.match(stopRule(auto), /`k` < `<max>` → first do part 4 \(Lane check\) on the edits of this round, then run round `k\+1`/);
    assert.match(read(on.repo, '.claude/agents/plan-validator.md'), /-validation-claude-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/skill-validate-plan/SKILL.md'), /-validation-claude-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/apply-validation/SKILL.md'), /-validation-round-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/plans-parallel/SKILL.md'), /<r>r/);
    assert.match(read(on.repo, 'AGENTS.md'), /-validation-round-<n>\.md/);
    const autoOff = read(off.repo, '.claude/skills/skill-auto-validate-plan/SKILL.md');
    assert.match(autoOff, /-validation-claude-<n>\.md/);
    assert.match(autoOff, /-validation-round-<n>\.md/);
    assert.match(stopRule(autoOff), /`k` < `<max>` → first do part 4 \(Lane check\) on the edits of this round, then run round `k\+1`/);
    assert.match(read(off.repo, 'AGENTS.md'), /<plan-basename>-validation-claude-<n>\.md/);
    // one round number rule in the skill and the agent, so a new run never overwrites an earlier round
    const rule = /`<n>` is 1 plus the highest number at the end of any validator report or decision log of this plan in `\.plans\/\.validations\/` \(.*-codex-raw-<n>\.md`.*\), or 1 when there is none\./;
    for (const r of [on.repo, off.repo]) {
      assert.match(read(r, '.claude/skills/skill-auto-validate-plan/SKILL.md'), rule, r);
      // the agent still sees the old reports when it takes the next round number
      assert.match(read(r, '.claude/agents/plan-validator.md'), rule, r);
      // a file of a longer plan name (ana-plan-validation) is not a round of ana-plan, and no writer takes a name that exists
      for (const f of ['.claude/skills/skill-auto-validate-plan/SKILL.md', '.claude/agents/plan-validator.md']) {
        assert.ok(read(r, f).includes('or 1 when there is none. A file of a longer plan name does not count'), `${r} ${f}`);
        assert.ok(read(r, f).includes('Never write over a file that exists: when the name is taken, take the next free number.'), `${r} ${f}`);
      }
    }
    // the skill gives the agent its round number in the briefing
    assert.match(auto, /^- \*\*Claude\*\*: dispatch the `plan-validator` agent .*, plus the round number `<n>`\./m);
    assert.match(autoOff, /^Dispatch the `plan-validator` agent .*, plus the round number `<n>`\./m);
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('the install prewarm: pnpm gets `pnpm --version` and a hint, npm gets none, and a failed prewarm stops the launch with the hint', () => {
  const pnpm = bootstrapRepo();
  const npm = bootstrapRepo((p) => ({ ...p, stack: { ...p.stack, packageManager: 'npm', installCmd: 'npm ci' } }));
  try {
    const src = readFileSync(path.join(pnpm.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.match(src, /^INSTALL_PREWARM_CMD="pnpm --version"$/m);
    assert.match(src, /^INSTALL_PREWARM_FIX="remove the \*_tmp_\* folders .*then run pnpm --version"$/m);
    assert.doesNotMatch(src, /if \[ "\$tool" = pnpm \]/, 'no hard-coded pnpm check in the generic code');
    const npmSrc = readFileSync(path.join(npm.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.match(npmSrc, /^INSTALL_PREWARM_CMD=""$/m);
    assert.match(npmSrc, /^INSTALL_PREWARM_FIX=""$/m);
    // the install tool is `bash` here, so the test does not need pnpm on PATH
    const run = (prewarm, fix) => pipelineBash(pnpm.repo, ['check_install_tool'],
      `REPO='${pnpm.repo}'; INSTALL_CMD='bash -c true'; INSTALL_PREWARM_CMD='${prewarm}'; INSTALL_PREWARM_FIX='${fix}'; check_install_tool; echo PASSED`);
    const failed = run('false', 'run the fix');
    assert.equal(failed.status, 1, failed.stdout + failed.stderr);
    assert.match(failed.stdout, /FATAL: `false` failed in the main checkout \(INSTALL_PREWARM_CMD in the CONFIG block\)\.\n\s+Try: run the fix/);
    const noHint = run('false', '');
    assert.equal(noHint.status, 1);
    assert.doesNotMatch(noHint.stdout, /Try:/);
    for (const ok of [run('true', ''), run('', '')]) {
      assert.equal(ok.status, 0, ok.stdout + ok.stderr);
      assert.match(ok.stdout, /PASSED/);
    }
  } finally {
    rmSync(pnpm.dir, { recursive: true, force: true });
    rmSync(npm.dir, { recursive: true, force: true });
  }
});

test('an upgrade adds INSTALL_PREWARM_* to an older kept CONFIG block, and the older block still runs', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const old = readFileSync(f, 'utf8').replace(/^# EDIT 2b:[\s\S]*?^INSTALL_PREWARM_FIX=.*\n/m, '');
    assert.doesNotMatch(old, /^INSTALL_PREWARM_CMD="pnpm/m);
    writeFileSync(f, old);
    // the script body gives an older block an empty default, so `set -u` does not stop it
    const r = pipelineBash(repo, ['check_install_tool'], `REPO='${repo}'; INSTALL_CMD='bash -c true'; check_install_tool; echo "PASSED [$INSTALL_PREWARM_CMD]"`);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /PASSED \[\]/);
    node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    const staged = readFileSync(path.join(stage, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.match(staged, /^INSTALL_PREWARM_CMD="pnpm --version"$/m);
    assert.match(staged, /^INSTALL_PREWARM_FIX="remove /m);
    assert.equal(spawnSync('bash', ['-n', path.join(stage, '.claude/scripts/auto-pipeline.sh')]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('existing_worktree falls back to the older flat worktree folder only when the current one does not exist', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const root = path.join(dir, 'worktrees');
    const r = pipelineBash(repo, ['worktree_of_branch', 'existing_worktree'], [
      `REPO='${repo}'; WORKTREES_ROOT='${root}'; WORKTREES_DIR="$WORKTREES_ROOT/acme-api"`,
      'mkdir -p "$WORKTREES_ROOT/old-slug"',
      'echo "A=$(existing_worktree old-slug)"', 'echo "B=$(existing_worktree new-slug)"',
      'mkdir -p "$WORKTREES_DIR/old-slug"', 'echo "C=$(existing_worktree old-slug)"'].join('\n'));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^A=${root}/old-slug$`, 'm'));
    assert.match(r.stdout, new RegExp(`^B=${root}/acme-api/new-slug$`, 'm'));
    assert.match(r.stdout, new RegExp(`^C=${root}/acme-api/old-slug$`, 'm'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the verify audit has a Security row and names the rows that may be N/A by number', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const v = readFileSync(path.join(repo, '.claude/skills/skill-4-verify/SKILL.md'), 'utf8');
    const row = (name) => Number(v.match(new RegExp(`^\\| (\\d+) \\| ${name} \\|`, 'm'))?.[1]);
    const sec = row('Security'), scope = row('Plan scope'), tests = row('Tests'), secrets = row('Secrets');
    assert.ok(sec > 2 && scope === sec + 1, `Security ${sec}, Plan scope ${scope}`);
    assert.match(v, new RegExp(`These rows may be N/A: rows 3–\\d+ \\(the hard rules\\), only when the scope has nothing the rule checks`));
    assert.match(v, new RegExp(`row ${sec} \\(Security\\), only when no changed path matches the table of the security pass`));
    assert.match(v, new RegExp(`row ${scope} \\(Plan scope\\), only when there is no plan file`));
    assert.match(v, new RegExp(`Rows 1 \\(Code review\\), 2 \\(Lint and format\\), \\d+ \\(JSDoc\\), ${tests} \\(Tests\\), ${secrets} \\(Secrets\\) are never N/A\\.`));
    assert.match(v, new RegExp(`rows 1–${scope} are Pass or N/A`));
    assert.match(v, /security-checklist\.md/);
    assert.ok(existsSync(path.join(repo, '.claude/skills/skill-4-verify/security-checklist.md')));
    assert.match(v, /### Secrets scan \(subagent, Grep and Read only\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('after the ship, follow-ups on an open PR are committed and pushed without asking', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /\*\*Follow-ups on an open PR: commit and push without asking\.\*\*/);
    assert.match(agents, /never `git add -A`/);
    assert.match(readFileSync(path.join(repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8'), /^## After the ship$/m);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--apply saves renderHash; --status ignores an owner edit but reports changed answers', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const status = () => { const r = node('render.mjs', ['.', '--status'], repo); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
    const answersFile = path.join(repo, '.claude/bootstrap.json');
    const answers = JSON.parse(readFileSync(answersFile, 'utf8'));
    assert.match(answers.renderHash, /^[0-9a-f]{16}$/);
    let s = status();
    assert.equal(s.saved, s.hash);
    // the owner edits a rendered skill on purpose: the file differs, the fingerprint does not
    const skill = path.join(repo, '.claude/skills/skill-3-test/SKILL.md');
    writeFileSync(skill, readFileSync(skill, 'utf8') + '\nA rule only this repo has.\n');
    s = status();
    assert.equal(s.saved, s.hash);
    assert.equal(s.counts.changed, 1);
    // a changed answer is not applied yet: the fingerprint differs
    writeFileSync(answersFile, JSON.stringify({ ...answers, project: { ...answers.project, summary: 'Another summary.' } }, null, 2));
    s = status();
    assert.notEqual(s.saved, s.hash);
    // --status writes nothing
    assert.equal(JSON.parse(readFileSync(answersFile, 'utf8')).renderHash, answers.renderHash);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--rehash stores the hash of a hand-edited answers file and writes no other file', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const status = () => { const r = node('render.mjs', ['.', '--status'], repo); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
    const answersFile = path.join(repo, '.claude/bootstrap.json');
    const answers = JSON.parse(readFileSync(answersFile, 'utf8'));
    const settings = path.join(repo, '.claude/settings.json');
    const before = readFileSync(settings, 'utf8');
    // a hand edit of the answers whose effect the owner already put into the repo files by hand
    writeFileSync(answersFile, JSON.stringify({ ...answers, project: { ...answers.project, summary: 'Another summary.' } }, null, 2));
    const want = status().hash;
    assert.notEqual(status().saved, want);
    const r = node('render.mjs', ['.', '--rehash'], repo);
    assert.equal(r.status, 0, r.stderr);
    const s = status();
    assert.equal(s.saved, want);
    assert.equal(s.hash, want);
    const after = JSON.parse(readFileSync(answersFile, 'utf8'));
    assert.equal(after.project.summary, 'Another summary.', 'the hand edit stays');
    assert.equal(readFileSync(settings, 'utf8'), before, 'no rendered file is written');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--unused lists the modules, registrations, commands and settings the answers leave out, and skips what the repo has', () => {
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, modules: { ...p.modules, codex: false }, registry: { ...p.registry, browserTest: false }, git: { ...p.git, tickets: {} },
    policy: { ...p.policy, backend: { ...p.policy.backend, status: undefined } } }));
  try {
    mkdirSync(path.join(repo, '.github/workflows'), { recursive: true });
    writeFileSync(path.join(repo, '.github/workflows/ci.yml'), 'on: push\n');
    writeFileSync(path.join(repo, '.nvmrc'), '24\n');
    const r = node('render.mjs', ['.', '--unused', '--json'], repo);
    assert.equal(r.status, 0, r.stderr);
    const keys = JSON.parse(r.stdout).map((i) => `${i.group}:${i.key}`);
    for (const k of ['module:codex', 'registration:browserTest', 'command:testE2e', 'command:format', 'setting:tickets.evidence', 'setting:tickets.board', 'plan:dependabot']) assert.ok(keys.includes(k), `${k} missing in ${keys}`);
    for (const k of ['module:changelog', 'registration:dashboard', 'command:test', 'setting:services', 'plan:ci', 'plan:node-version']) assert.ok(!keys.includes(k), `${k} should not be listed`);
    const text = node('render.mjs', ['.', '--unused'], repo).stdout;
    assert.match(text, /^Modules that are off:\n {2}1\. codex: /);
    assert.match(text, /to turn on: modules\["codex"\] = true/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a root CLAUDE.md with another job stays: .claude/CLAUDE.md loads AGENTS.md, and verify accepts it', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const globalRules = '# Global instructions (all projects)\n\n- TLDR first.\n';
    writeFileSync(path.join(repo, 'CLAUDE.md'), globalRules);
    // without the .claude/ shim the root file is a change, and verify fails
    let r = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    assert.equal(JSON.parse(r.stdout).files.find((f) => f.path === 'CLAUDE.md').status, 'changed');
    let v = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(v.failed.some((f) => /instructions/.test(JSON.stringify(f))), JSON.stringify(v.failed));
    // with it, the render leaves the root file out, and verify passes
    writeFileSync(path.join(repo, '.claude/CLAUDE.md'), '@../AGENTS.md\n');
    r = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    assert.ok(!JSON.parse(r.stdout).files.some((f) => f.path === 'CLAUDE.md'));
    v = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.deepEqual(v.failed, []);
    assert.equal(readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), globalRules);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the placeholder check skips changelog entries, but still checks the changelog docs', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const verify = () => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    // an entry about the templates names a placeholder on purpose: it is history, not a leftover
    writeFileSync(path.join(repo, 'changelog.d/20260101-templates.yaml'), 'kind: changed\naudience: internal\nsummary: x\ninternal: fills @@PLAN_GOAL@@\n');
    assert.ok(!verify().failed.some((f) => /placeholders/.test(JSON.stringify(f))));
    // a leftover in a doc the bootstrap writes still fails
    writeFileSync(path.join(repo, 'changelog.d/README.md'), '# Changelog\n\n@@PROJECT_NAME@@\n');
    assert.ok(verify().failed.some((f) => /placeholders/.test(JSON.stringify(f))));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the placeholder check skips a plan the owner wrote, but still checks the first plan', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const verify = () => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    // a plan about the templates names a placeholder on purpose: it is not a leftover
    writeFileSync(path.join(repo, '.plans/20260102-100000-template-work.md'), '# Plan: x\n\n- A merged file with `@@LINT_CMD@@` fails.\n');
    assert.ok(!verify().failed.some((f) => /placeholders/.test(JSON.stringify(f))));
    // a leftover in the first plan, which the bootstrap writes, still fails
    const first = readdirSync(path.join(repo, '.plans')).find((f) => f.endsWith('-check-the-pipeline-end-to-end.md'));
    assert.ok(first, 'the bootstrap wrote the first plan');
    writeFileSync(path.join(repo, '.plans', first), '# Plan: Check the pipeline end to end\n\n@@PLAN_GOAL@@\n');
    assert.ok(verify().failed.some((f) => /placeholders/.test(JSON.stringify(f))));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('one branch for base and production is named once, and a repo with no install asks before adding a package', () => {
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, git: { ...p.git, base: 'main', prod: 'main' }, stack: { ...p.stack, installCmd: '' } }));
  try {
    const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /^- Branches: main only\./m);
    assert.doesNotMatch(agents, /`main` or `main`/);
    assert.doesNotMatch(readFileSync(path.join(repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8'), /`main` or `main`/);
    assert.match(agents, /^- Add a package only with the owner's yes\./m);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const two = bootstrapRepo();
  try {
    const agents = readFileSync(path.join(two.repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /^- Branches: develop → main\./m);
    assert.match(agents, /Never push `develop` or `main`/);
    assert.match(agents, /^- Use the latest package versions/m);
  } finally { rmSync(two.dir, { recursive: true, force: true }); }
});

test('skill-1-plan writes a split into the parent plan before the first plan', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const skill = readFileSync(path.join(repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    assert.match(skill, /split it into ordered plans without asking/);
    assert.match(skill, /Before that plan, write the split into a new parent plan/);
    assert.match(skill, /later plans start from the parent plan and not from the chat/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('skill-1-plan validates before it reports, and gates the report on a round log', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const skill = readFileSync(path.join(repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    const step6 = skill.indexOf('## Step 6'), step7 = skill.indexOf('## Step 7');
    assert.ok(step6 > 0 && step7 > step6);
    assert.match(skill.slice(step6, step7), /your next tool call after the save is the Skill call/);
    const report = skill.slice(step7);
    assert.match(report, /\*\*Gate\.\*\* Before you write this report, list `\.plans\/\.validations\/`/);
    assert.match(report, /`<plan-base>-validation-round-<n>\.md` that this session wrote/);
    assert.match(report, /go back to Step 6 now/);
    assert.ok(report.indexOf('**Gate.**') < report.indexOf('Show the validation status'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the rendered AGENTS.md names the dash push exception of the conductor next to the protected-branch rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /from an automated run\. The exception is `dash push` of the plans dashboard's conductor: one commit with only files below `\.plans\/`, of a validated plan, or a parent plan, with no questions for the owner\./);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a split gets its own dated parent plan in .plans/, and child plans name it', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const read = (f) => readFileSync(path.join(repo, f), 'utf8');
    assert.match(read('AGENTS.md'), /`\.plans\/YYYYMMDD-HHMMSS-<slug>-parent\.md`, which starts with `> \*\*Master plan\.\*\*`/);
    const plan = read('.claude/skills/skill-1-plan/SKILL.md');
    assert.match(plan, /write the split into a new parent plan `\.plans\/<YYYYMMDD-HHMMSS>-<slug>-parent\.md`/);
    assert.match(plan, /^- \*\*Parent\*\*: /m);
    assert.match(read('.claude/agents/plan-validator.md'), /`- \*\*Parent\*\*: <file>`, read that parent plan too/);
    assert.match(read('.claude/skills/skill-2-implement/SKILL.md'), /the parent plan named in its `- \*\*Parent\*\*:` line/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a board with reviewStatus and a staging branch gets the staging gate and /staging-review', () => {
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, git: { ...p.git, staging: 'staging', tickets: { ...p.git.tickets, board: { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' } } } }));
  try {
    const read = (f) => readFileSync(path.join(repo, f), 'utf8');
    const review = read('.claude/skills/staging-review/SKILL.md');
    assert.match(review, /^name: staging-review$/m);
    assert.match(review, /Status "Next review"/);
    assert.match(review, /compare\/staging\.\.\./);
    const ship = read('.claude/skills/skill-5-ship/SKILL.md');
    assert.match(ship, /Never set "In review" here/);
    assert.match(ship, /`Refs #<n>` tickets: do not change the Status/);
    assert.doesNotMatch(ship, /both the `To be closed after staging QA: #<n>` and the `Refs #<n>` lines/);
    assert.match(read('AGENTS.md'), /`\/staging-review` moves each ticket/);
    const v = node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo);
    assert.deepEqual(JSON.parse(v.stdout).failed, [], v.stdout);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a board without reviewStatus keeps the old ship step and gets no /staging-review', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    assert.ok(!existsSync(path.join(repo, '.claude/skills/staging-review/SKILL.md')));
    const ship = readFileSync(path.join(repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8');
    assert.match(ship, /both the `To be closed after staging QA: #<n>` and the `Refs #<n>` lines/);
    assert.doesNotMatch(readFileSync(path.join(repo, 'AGENTS.md'), 'utf8'), /staging-review/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('render rejects a reviewStatus without a staging branch or equal to status', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    for (const [board, staging, msg] of [
      [{ owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' }, '', /needs git\.staging/],
      [{ owner: 'acme-co', number: 1, status: 'In review', reviewStatus: 'In review' }, 'staging', /must differ from "status"/],
    ]) {
      const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
      p.git.staging = staging;
      p.git.tickets.board = board;
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      const r = node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
      assert.equal(r.status, 1);
      assert.match(r.stderr, msg);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('rules.planSections renames the plan headings in the plan template, the skills, the validators and plan-lanes', () => {
  const names = { goal: 'Requirement', steps: 'Implementation steps', tests: 'Tests to write', verify: 'Final verification' };
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, rules: { ...p.rules, planSections: names } }));
  try {
    const read = (f) => readFileSync(path.join(repo, f), 'utf8');
    const plan = read('.claude/skills/skill-1-plan/SKILL.md');
    for (const h of ['Requirement', 'Context', 'Implementation steps', 'Tests to write', 'Final verification']) assert.match(plan, new RegExp(`^## ${h}$`, 'm'));
    assert.doesNotMatch(plan, /^## (Goal|Steps|Tests|How to verify)$/m);
    assert.match(read('.claude/skills/skill-2-implement/SKILL.md'), /plan's \*\*Implementation steps\*\*/);
    assert.match(read('.claude/skills/skill-3-test/SKILL.md'), /\*\*Final verification\*\* section/);
    assert.match(read('.claude/agents/plan-validator.md'), /empty Requirement, Context,/);
    const lanes = read('.claude/scripts/plan-lanes.mjs');
    assert.match(lanes, /SKIP_SECTIONS = \[[^\]]*'final verification'/);
    assert.doesNotMatch(lanes, /'how to verify'/);
    // the hard-rule titles keep their case
    assert.doesNotMatch(read('.claude/skills/skill-3-test/SKILL.md'), /\(tenant scoping/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const bad = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: bad });
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.rules.planSections = { goal: 'Requirement', done: 'Done' };
    writeFileSync(path.join(bad, 'answers.json'), JSON.stringify(p));
    const r = node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(bad, 'stage')], bad);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /rules\.planSections\.done is unknown/);
  } finally { rmSync(bad, { recursive: true, force: true }); }
});

test('the step gate checks only its own repo: a git -C commit in another repo passes, one into its own repo is checked', () => {
  const { dir, repo } = bootstrapRepo();
  const other = path.join(dir, 'other repo');
  try {
    mkdirSync(other);
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: other });
    for (const r of [repo, other]) {
      writeFileSync(path.join(r, 'feature.js'), 'export const x = 1;\n');
      execFileSync('git', ['add', 'feature.js'], { cwd: r });
    }
    const guard = (command, cwd) => spawnSync('bash', [path.join(repo, '.claude/scripts/workflow-guard.sh')],
      { cwd, input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' });
    // a plain commit in the guard's repo without a finished plan is blocked
    assert.equal(guard('git commit -m "feat: x"', repo).status, 2);
    // a commit in another repo passes, also with a quoted path that has a space
    assert.equal(guard(`git -C "${other}" commit -m "feat: x"`, repo).status, 0);
    // a commit into the guard's repo from another folder is still checked
    const into = guard(`git -C ${repo} commit -m "feat: x"`, other);
    assert.equal(into.status, 2, into.stderr);
    assert.match(into.stderr, /BLOCKED: This commit does not finish a plan/);
    // not a commit: always passes
    assert.equal(guard(`git -C "${other}" status`, repo).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// pipeline diet: fewer repeated checks on the same tree; Codex in verify unless codexInVerify is false
// ---------------------------------------------------------------------------
const civOn = (p) => { p.pipeline.codexInVerify = true; return p; };
const between = (text, from, to) => {
  const a = text.indexOf(from);
  assert.ok(a >= 0, `missing ${from}`);
  const b = text.indexOf(to, a + from.length);
  assert.ok(b > a, `missing ${to} after ${from}`);
  return text.slice(a, b);
};

test('render rejects a codexInVerify that is not a boolean, or that is on while the codex module is off', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const run = (edit) => {
      const p = edit(JSON.parse(readFileSync(EXAMPLE, 'utf8')));
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      return node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    };
    const notBool = run((p) => { p.pipeline.codexInVerify = 'yes'; return p; });
    assert.equal(notBool.status, 1);
    assert.match(notBool.stderr, /pipeline\.codexInVerify must be true or false/);
    const noModule = run((p) => { p.pipeline.codexInVerify = true; p.modules.codex = false; return p; });
    assert.equal(noModule.status, 1);
    assert.match(noModule.stderr, /pipeline\.codexInVerify needs modules\.codex/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the diet texts: one lint and drift check after the loop, a third stop rule, no re-read of nested AGENTS.md, one full run per tree', () => {
  const def = bootstrapRepo();
  const civ = bootstrapRepo(civOn);
  try {
    const v = skillOf(def.repo, 'skill-4-verify');
    for (const want of ['--max-checks 3', '**No behaviour fix:**', 'do not read it again', 'no behaviour fix, hit the cap']) assert.ok(v.includes(want), want);
    const step1 = between(v, '## Step 1', '## Step 2');
    assert.doesNotMatch(step1, /check-only lint/);
    assert.doesNotMatch(step1, /migration drift check/);
    assert.match(v, /^\| \d+ \| Migration drift \|/m);
    for (const s of ['skill-2-implement', 'skill-3-test', 'skill-4-verify']) {
      const t = skillOf(def.repo, s);
      for (const bad of ['Read every nested', 'Read the nested', 'Read `test/AGENTS.md`']) assert.ok(!t.includes(bad), `${s}: ${bad}`);
    }
    const t3 = skillOf(def.repo, 'skill-3-test');
    for (const want of ['once per tree state', 'ECONNREFUSED', 'SIGSEGV', 'retried alone', 'lists end-to-end tests', 'only infra failures that item 2a cleared']) assert.ok(t3.includes(want), want);
    const t2 = skillOf(def.repo, 'skill-2-implement');
    assert.ok(t2.includes('skip the full "Test (full)"'));
    assert.ok(t2.includes('With `--unattended`'));
    assert.match(t2, /argument-hint: "<plan file> \[--unattended\] \[--report=<abs-path>\]"/);
    assert.ok(skillOf(def.repo, 'test-review').includes('(Step 3), when one exists'));
    const pipe = pipelineOf(def.repo);
    // one full unit-suite run per run: the plan's "Test (full)" is met by the final run
    assert.ok(pipe.includes('Timeline line `Test (full): met by the final unit-suite run`'));
    assert.ok(!pipe.includes('this run counts for it'));
    // the regression gate comes before "Run every command", which leaves "Test (full)" to the final run
    const gate = pipe.indexOf('If its review loop (with the lint run after it) or its test review changed a file');
    const runAll = pipe.indexOf('Run every command in the plan');
    assert.ok(gate >= 0 && runAll > gate, `${gate} ${runAll}`);
    assert.ok(pipe.includes('as bare commands, except "Test (full)": the Final run of `## Unit-suite runs`'));
    assert.ok(!pipe.includes('the regression gate already ran on the same tree'));
    // the verify audit lint row uses the lint run after the loop; the test red flag; the hand-off text
    assert.ok(v.includes('use the output of the lint run after the Step 1 loop'));
    assert.ok(t3.includes('A partial run reported as the full run'));
    assert.ok(pipe.includes('/skill-2-implement <plan-file> --unattended'));
    assert.match(readF(def.repo, 'AGENTS.md'), /round 2 only after a behaviour fix/);
    // decision 2A: the Codex variant has the same stop rule
    const cv = skillOf(civ.repo, 'skill-4-verify');
    assert.match(cv, /^## Step 1 — Bug hunt \(max 2 rounds; each round is one Claude review, then one Codex review\)$/m);
    assert.ok(cv.includes('**No behaviour fix:**'));
    assert.ok(cv.includes('no behaviour fix, hit the cap'));
    assert.doesNotMatch(between(cv, '## Step 1', '## Step 2'), /check-only lint/);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(civ.dir, { recursive: true, force: true });
  }
});

test('the "after the PR opened" rule renders only into the skills that run after a PR opened', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const s of ['skill-3-test', 'skill-4-verify']) assert.doesNotMatch(skillOf(repo, s), /after the PR opened/, s);
    for (const s of ['skill-5-ship', 'decision-sheet', 'skill-6-finish']) assert.match(skillOf(repo, s), /When the evidence changes after the PR opened/, s);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a check-only lint, verify runs the fixing lint once after the loop; the audit lint row stays', () => {
  const noCheck = bootstrapRepo((p) => { p.stack.commands.lintCheck = ''; return p; });
  const def = bootstrapRepo();
  try {
    assert.ok(skillOf(noCheck.repo, 'skill-4-verify').includes('**After the loop:**'));
    assert.ok(!skillOf(def.repo, 'skill-4-verify').includes('**After the loop:**'));
    for (const r of [noCheck.repo, def.repo]) assert.match(skillOf(r, 'skill-4-verify'), /^\| 2 \| Lint and format \|/m);
  } finally {
    rmSync(noCheck.dir, { recursive: true, force: true });
    rmSync(def.dir, { recursive: true, force: true });
  }
});

test('render --vars lists CODEX_IN_VERIFY and REPORTING_RULES_AFTER_PR', () => {
  const r = node('render.mjs', ['--vars']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\bCODEX_IN_VERIFY\b/);
  assert.match(r.stdout, /\bREPORTING_RULES_AFTER_PR\b/);
});

test('the decision sheet lists each fixed Codex finding; "ran in verify" unless codexInVerify is false', () => {
  const def = bootstrapRepo();
  const civ = bootstrapRepo(civOn);
  const no = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    assert.match(sheet, /ran in verify/);
    assert.ok(sheet.includes('A fixed finding is not a question'));
    assert.ok(sheet.includes('findings fixed (<file:line> — <one-line gist>, …)'));
    assert.match(skillOf(civ.repo, 'decision-sheet'), /ran in verify/);
    assert.doesNotMatch(skillOf(no.repo, 'decision-sheet'), /ran in verify/);
  } finally {
    for (const r of [def, civ, no]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('decision 3B: in "to PR" mode the decision sheet runs before the one commit, with --fix and a test gate', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const pipe = pipelineOf(def.repo);
    const i5 = pipe.indexOf('5. **Decision sheet**'), i6 = pipe.indexOf('6. **Commit**');
    assert.ok(i5 >= 0 && i6 >= 0 && i5 < i6, `${i5} ${i6}`);
    const item5 = pipe.slice(i5, i6);
    for (const want of ['--fix', 'decision sheet: done', 'tree: <mark>', 'decision sheet: gate failed', 'FAILED: decision sheet', 'do not commit',
      'git log --format=%s <base>..HEAD', '**After the commit**', 'without `--fix`', 'DOCUMENTED', 'COMMITTED — READY TO PUSH', '- HH:MM:SS — ']) {
      assert.ok(item5.includes(want), want);
    }
    const commit = between(pipe, '6. **Commit**', '**commit mode:**');
    assert.ok(commit.includes('do item 5.2 (Which case)'));
    // a resume after the commit skips a sheet that is done; the sub-items never read as the Commit or Ship item
    assert.match(item5, /lists the plan's commit, and a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` → done; go to the Ship item/);
    for (const want of ['item 5.6 (After the commit)', 'item 5.7 (After a failed gate)', 'item 5.5 (Test gate)', 'the sheet names no file that its fixes touched', 'take the tree mark again']) {
      assert.ok(item5.includes(want), want);
    }
    assert.doesNotMatch(item5, /→ item [367] \(/);
    // the tree mark follows file contents (an edit inside an untracked file changes it), not only line counts
    assert.ok(item5.includes('git hash-object -- <path> <path> …'));
    // a new folder lists each file, so an edit inside it changes the mark
    assert.ok(item5.includes('git status --porcelain --untracked-files=all'));
    assert.ok(item5.includes('git hash-object <report dir>/<slug>-tree.txt'));
    assert.doesNotMatch(item5, /shortstat/);
    assert.ok(commit.includes("the decision sheet's fixes"));
    assert.ok(between(pipe, '**Resume:**', '## Report protocol').includes('Which case → After the commit'));
    assert.ok(readF(def.repo, '.codex/skills/validate-implementation/SKILL.md').includes('git ls-files --others --exclude-standard'));
    // the macOS sandbox noise of git (xcrun cache) does not stop a Codex review
    for (const s of ['validate-implementation', 'validate-plan']) assert.match(readF(def.repo, `.codex/skills/${s}/SKILL.md`), /xcrun_db-.*harmless noise/);
    assert.match(readF(def.repo, 'AGENTS.md'), /`\/decision-sheet` \("to PR" mode\) → one commit for the whole plan/);
    assert.ok(readF(def.repo, 'AGENTS.md').includes('In "to PR" mode the pipeline runs it before the commit'));
    // codex off: the sheet runs without --fix
    assert.ok(!between(pipelineOf(noCodex.repo), '**Before the commit.**', '**No change**').includes('--fix'));
    // decision sheet off: no sheet text, the numbers stay
    const off = pipelineOf(noSheet.repo);
    for (const bad of ['Decision sheet', 'decision sheet: done', "decision sheet's fixes", 'decision sheet']) assert.ok(!off.includes(bad), bad);
    assert.ok(off.includes('6. **Commit**'));
    assert.ok(off.includes('7. **Ship**'));
  } finally {
    for (const r of [def, noCodex, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// hands-off plan 1: the decision policy and the two-section decision sheet
// ---------------------------------------------------------------------------
const POLICY_KINDS = ['open decision', 'ticket against plan', 'decided in the plan', 'access or security', 'production data', 'oscillating loop',
  'deferred finding', 'product choice', 'backend gap', 'older defect', 'release coupling', 'choice nobody planned', 'no rule'];
const sheetShape = (sheet) => between(between(sheet, '## Step 5:', 'Then tell the owner'), '<!-- decision-sheet:start v1 -->', '<!-- decision-sheet:end -->');

test('the policy file renders from the answers, and only with the decision-sheet module', () => {
  const def = bootstrapRepo();
  const noPolicy = bootstrapRepo((p) => { delete p.policy; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  const ownBoard = bootstrapRepo((p) => { p.policy = { backend: { repo: 'acme/api', labels: ['backend'], board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const pol = readF(def.repo, '.claude/decision-policy.md');
    for (const want of ['`ana-po`', 'this repo (`self`)', '`backend`', '`acme-co` project 1', "the same Status column as the plan's ticket"]) assert.ok(pol.includes(want), want);
    for (const k of POLICY_KINDS) assert.ok(pol.includes('`' + k + '`'), k);
    assert.ok(!pol.includes('—'), 'no em dash');
    assert.ok(!pol.includes('@@'), 'no placeholder left');
    // the table rows come in the order of the plan: the first matching row decides
    const rows = POLICY_KINDS.map((k) => pol.indexOf('| `' + k + '` |'));
    rows.forEach((at, i) => assert.ok(at >= 0, `row ${POLICY_KINDS[i]}`));
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1] < rows[i], `${POLICY_KINDS[i - 1]} before ${POLICY_KINDS[i]}`);
    // the section cell of each row: the risky kinds reach the owner, the others are ticked (owner decision Q1)
    const NEEDS_YOU = ['open decision', 'ticket against plan', 'access or security', 'production data', 'oscillating loop', 'no rule'];
    for (const k of POLICY_KINDS) {
      const at = pol.indexOf('| `' + k + '` |');
      const row = pol.slice(at, pol.indexOf('\n', at));
      if (NEEDS_YOU.includes(k)) assert.match(row, /\| Needs you \|$/, k);
      else assert.match(row, /\| Decided by policy[^|]*\|$/, k);
    }
    // an unplanned breaking change or changed default must reach the owner, not the earlier product choice row (codex F15)
    const productRow = pol.slice(rows[POLICY_KINDS.indexOf('product choice')], rows[POLICY_KINDS.indexOf('backend gap')]);
    assert.ok(productRow.includes('Not a breaking change for a customer'), productRow);
    assert.ok(productRow.includes('a changed default that the plan does not name: those are `no rule`'), productRow);
    const none = readF(noPolicy.repo, '.claude/decision-policy.md');
    assert.ok(none.includes('none (`policy.po.assignee` is empty)'));
    assert.ok(none.includes('none (`policy.backend.repo` is empty)'));
    assert.ok(!existsSync(path.join(noSheet.repo, '.claude/decision-policy.md')));
    // a backend board of its own wins over git.tickets.board, and a column name shows as a code span
    const own = readF(ownBoard.repo, '.claude/decision-policy.md');
    for (const want of ['`acme/api`', '`acme-co` project 2', 'Status column `Todo`']) assert.ok(own.includes(want), want);
  } finally {
    for (const r of [def, noPolicy, noSheet, ownBoard]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('render rejects bad policy values', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const run = (edit) => {
      const p = edit(JSON.parse(readFileSync(EXAMPLE, 'utf8')));
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      return node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    };
    const bad = (policy, re, edit = (p) => p) => {
      const r = run((p) => { p.policy = policy; return edit(p); });
      assert.equal(r.status, 1, JSON.stringify(policy));
      assert.match(r.stderr, re);
      assert.doesNotMatch(r.stderr, /TypeError/);
    };
    for (const v of ['x', null, []]) bad(v, /policy must be an object/);
    bad({ po: [] }, /policy\.po must be an object/);
    bad({ backend: null }, /policy\.backend must be an object/);
    bad({ po: { assignee: 'ana po' } }, /policy\.po\.assignee must be a GitHub login/);
    bad({ backend: { repo: 'self', assignee: 'ana po' } }, /policy\.backend\.assignee must be a GitHub login/);
    bad({ backend: { repo: 'acme' } }, /policy\.backend\.repo must be "self" or "<owner>\/<repo>"/);
    bad({ backend: { repo: 'self', labels: ['a,b'] } }, /policy\.backend\.labels must be a list of label names/);
    bad({ backend: { labels: ['backend'] } }, /need policy\.backend\.repo/);
    bad({ backend: { repo: 'self', board: { owner: 'acme-co' } } }, /policy\.backend\.board needs "owner" and a numeric "number"/);
    bad({ backend: { repo: 'self', status: 'In ' + String.fromCharCode(96) + 'review' } }, /policy\.backend\.status must be "same-as-ticket" or a column name/);
    bad({ backend: { repo: 'self', status: 'In review' } }, /policy\.backend\.status needs a board/, (p) => { p.git.tickets = {}; return p; });
    bad({ backend: { repo: 'self', board: { owner: 'acme-co', number: 2 }, status: 'same-as-ticket' } }, /"same-as-ticket" needs git\.tickets\.board/, (p) => { p.git.tickets = {}; return p; });
    const ok = run((p) => { p.policy = { backend: { repo: 'acme/api', labels: ['backend'], board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
    assert.equal(ok.status, 0, ok.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the decision sheet has Needs you first, then Decided by policy, then Checked by machines', () => {
  const def = bootstrapRepo();
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    for (const want of ['.claude/decision-policy.md', '## Step 3: Sort the items by the policy', '**Example, step by step:**', '(recommended)', '**Why I recommend A:**',
      'Decided in the plan: ', 'Only the Needs you items count', 'Needs you: none.', 'keep the new line unticked', 'its body wins over the file', 'gh issue view <n>',
      'is not a separate item']) {
      assert.ok(sheet.includes(want), want);
    }
    for (const bad of ['Your decisions', 'kind-6', 'kind 5']) assert.ok(!sheet.includes(bad), bad);
    // the status: only Needs you items, or a policy line the owner unticked, make it red
    const status = between(sheet, '## Step 4: Status', '## Step 5:');
    assert.ok(status.includes('🔴 one or more Needs you items'));
    assert.ok(status.includes('a Decided by policy line that the owner unticked'));
    // the frontmatter is plain key: value lines; a second ": " in a description would break the YAML
    const front = between(sheet, '---\n', '\n---');
    for (const line of front.split('\n').filter((l) => l.startsWith('description:'))) {
      assert.ok(!line.slice('description: '.length).includes(': '), line);
    }
    const shape = sheetShape(sheet);
    const lines = shape.split('\n');
    assert.equal(lines.find((l) => l.startsWith('## ')), '## Needs you');
    // GitHub shows each part of a Needs you item as its own paragraph: a blank line, then 2 spaces.
    // No blank line joins the lines into one paragraph; 6 spaces after a blank line is a code block.
    // the owner sees the question and the two actions; the explanation is folded inside the item, at 2 spaces
    assert.ok(shape.includes('Keep it?\n\n  ✔ Tick = keep option A. Nothing else to do.\n\n  ✘ Disagree = For option B, answer in the plan chat (💬): `1B`.'), 'the two action lines, each its own paragraph');
    assert.ok(shape.includes('\n\n  <details><summary>Why, with an example</summary>\n\n  **The facts.**'), 'a blank line, then the fold, then the facts at 2 spaces');
    assert.ok(shape.includes('(src/…:88)\n\n  </details>'), 'the fold closes inside the item');
    assert.ok(!shape.includes('Tick a box to keep option A'), 'the path to merge replaces the old last line');
    // the path to merge: a status that says what is left, then numbered steps, never a checkbox (the CI check counts boxes)
    const need = shape.slice(shape.indexOf('## Needs you'), shape.indexOf('- [ ] 1.'));
    assert.ok(need.includes('Status: 🔴 1 question, then merge'));
    assert.ok(need.includes('Your path to merge:\n1. Answer the 1 question below.'));
    assert.ok(need.includes('2. The "Decision Sheet" check turns green by itself after your last tick.'));
    assert.ok(need.includes('3. Merge. After merge: see "After merge" below.'));
    assert.ok(status.includes('`Status: 🟢 nothing to answer, ready to merge`'));
    assert.ok(status.includes('never a checkbox: the CI check counts each box'));
    assert.ok(shape.includes('\n\n  **Option A: '), 'option A is its own paragraph');
    assert.ok(!/^ {6}\S/m.test(shape), 'no line of the shape is indented 6 spaces');
    const iNeed = shape.indexOf('## Needs you'), iPolicy = shape.indexOf('## Decided by policy'), iMachines = shape.indexOf('## Checked by machines');
    assert.ok(iNeed >= 0 && iNeed < iPolicy && iPolicy < iMachines, `${iNeed} ${iPolicy} ${iMachines}`);
    const before = shape.slice(0, iPolicy);
    for (const l of lines.filter((x) => /^- \[ \] \d+\./.test(x))) assert.ok(before.includes(l), l);
    for (const l of shape.slice(iPolicy, iMachines).split('\n').filter((x) => x.startsWith('- ['))) assert.match(l, /^- \[x\] \d+\./);
    for (const l of lines) assert.doesNotMatch(l, /^\s+- \[[ x]\]/);
    assert.ok(!between(sheet, '## Step 3:', '## Step 5:').includes('—'), 'no em dash in Steps 3 and 4');
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

test('the CI check counts one open box in the sheet shape, and none after the owner ticks it', () => {
  const def = bootstrapRepo();
  try {
    const yml = readF(def.repo, '.github/workflows/decision-sheet.yml');
    const openRe = /grep -E '([^']+)'/.exec(yml)?.[1];
    const doneRe = /grep -cE '([^']+)'/.exec(yml)?.[1];
    assert.ok(openRe && doneRe, 'the workflow greps');
    const count = (body, re) => body.split('\n').filter((l) => new RegExp(re).test(l)).length;
    const body = 'Summary\n\n' + sheetShape(skillOf(def.repo, 'decision-sheet')) + '<!-- decision-sheet:end -->\n';
    assert.equal(count(body, openRe), 1);
    assert.equal(count(body, doneRe), 3);
    const ticked = body.replace(/^- \[ \] 1\./m, '- [x] 1.');
    assert.equal(count(ticked, openRe), 0);
    assert.equal(count(ticked, doneRe), 4);
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

test('the decision sheet is written through a temp file and the report keeps its Timeline lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pipe = pipelineOf(repo);
    const doc = readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
    const check = doc.slice(doc.indexOf('The **sheet check**'), doc.indexOf('A resume finds no `decision sheet: done` entry'));
    for (const want of ['a `decision sheet: written` line after the newest `decision sheet: start` line', 'write the Timeline line `decision sheet: start` with `node .claude/scripts/run-report.mjs timeline`',
      'never write the `--out` file empty', '`decision sheet: written — <file>`']) assert.ok(check.includes(want), want);
    assert.ok(!pipe.includes('write the `--out` file empty with the Write tool'));
    const protocol = readF(repo, '.claude/skills/skill-auto-pipeline/SKILL.md');
    const section = protocol.slice(protocol.indexOf('## Report protocol'), protocol.indexOf('\n## ', protocol.indexOf('## Report protocol') + 3));
    assert.ok(section.includes('Never remove or rewrite a Timeline line'), section);
    const sheet = readF(repo, '.claude/skills/decision-sheet/SKILL.md');
    assert.ok(sheet.includes('run-report.mjs sheet --from <out>.tmp --out <out>'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pipeline applies the policy first, only with the decision-sheet module', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const pipe = pipelineOf(def.repo);
    for (const want of ['**Decision policy.**', 'Apply the policy first.', 'policy: <kind>: A (<question title>)', 'Decided by policy: <kind>.', '## Decisions taken for the owner',
      'apply the policy now', 'policy: file missing', 'is the Needs you kind `open decision`', 'BLOCKED: decision sheet (<reason>)', 'decision sheet: failed (',
      '(the Needs you items)', 'needs you: <kind>', 'also when that is not option A',
      // an old sheet file never passes the sheet check (codex F6)
      'write the Timeline line `decision sheet: start`']) {
      assert.ok(pipe.includes(want), want);
    }
    assert.ok(!pipe.includes('A sheet failure without a changed file never blocks the run'));
    const item1 = between(pipe, '1. **Apply the policy first.**', '2. **The questions that are left:**');
    assert.ok(!item1.includes('—'), 'no em dash in the new item');
    const off = pipelineOf(noSheet.repo);
    for (const bad of ['decision-policy', 'Apply the policy first', 'policy: <kind>', 'applies the policy']) assert.ok(!off.includes(bad), bad);
    assert.ok(off.includes('If it reports open questions, go to **Needs decision** (`needs-decision.md`).'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the sheet text points to the plan chat, and the Codex line has no "add it later" part', () => {
  const def = bootstrapRepo();
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    assert.ok(sheet.includes('For option B, answer in the plan chat (💬)'));
    assert.ok(sheet.includes('Untick a line that you do not agree with, and say why in the plan chat (💬).'));
    assert.ok(sheet.includes('⏭ Codex: skipped (<reason>).\n'), 'the Codex line ends at the reason');
    assert.ok(!sheet.includes('add it later'));
    // the pipeline's final report and the finish step's rebuild rule replace the old /pr-feedback steps
    assert.ok(pipelineOf(def.repo).includes('Disagree with something? Answer in the plan chat (💬): the follow-up ships the change to this PR.'));
    assert.ok(skillOf(def.repo, 'skill-6-finish').includes('Keep the owner\'s ticks and unticks by box text: a box whose text did not change keeps its state from the live PR body, and a Decided by policy line that the owner unticked stays unticked.'));
    const yml = readF(def.repo, '.github/workflows/decision-sheet.yml');
    assert.ok(yml.includes('Tick each box you agree with, or answer in the plan chat.'));
    assert.ok(yml.includes('"Decided by policy" line the owner unticked'));
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

// every rendered file of a repo (relative paths), without .git
const renderedFiles = (repo, rel = '') => readdirSync(path.join(repo, rel), { withFileTypes: true })
  .filter((d) => d.name !== '.git')
  .flatMap((d) => (d.isDirectory() ? renderedFiles(repo, path.join(rel, d.name)) : [path.join(rel, d.name)]));

test('no rendered file names pr-feedback, with every module on and with the sheet module off', () => {
  const all = bootstrapRepo((p) => { p.modules['contracts-jump'] = true; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [all, noSheet]) {
      assert.ok(!existsSync(path.join(r.repo, '.claude/skills/pr-feedback/SKILL.md')));
      // every file, the answers file too (the example has no pr-feedback key any more)
      for (const f of renderedFiles(r.repo)) assert.ok(!readFileSync(path.join(r.repo, f), 'utf8').includes('pr-feedback'), f);
    }
  } finally {
    for (const r of [all, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('a retired module name is accepted: true or false, and an unknown name still fails', () => {
  assert.deepEqual(render.RETIRED_MODULES, { 'pr-feedback': ['.claude/skills/pr-feedback/SKILL.md'] });
  assert.ok(!render.MODULES.includes('pr-feedback'));
  for (const v of [true, false]) {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.modules['pr-feedback'] = v;
    assert.deepEqual(render.checkParams(p), [], String(v));
  }
  const bad = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  bad.modules.nope = true;
  assert.ok(render.checkParams(bad).some((e) => /modules\.nope is not a known module/.test(e)));
});

test('the render hash ignores a retired module key', () => {
  const off = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  off.modules['pr-feedback'] = false;
  const none = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  delete none.modules['pr-feedback'];
  assert.equal(render.renderHash(off, null), render.renderHash(none, null));
});

test('a retired file is a retired orphan; --apply keeps the file and drops the retired key', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const answers = path.join(repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(answers, 'utf8'));
    p.modules['pr-feedback'] = true;
    writeFileSync(answers, JSON.stringify(p, null, 2) + '\n');
    assert.equal(JSON.parse(readFileSync(answers, 'utf8')).modules['pr-feedback'], true);
    const rel = '.claude/skills/pr-feedback/SKILL.md';
    const file = path.join(repo, rel);
    const rowOf = () => {
      const r = node('render.mjs', ['.', '--upgrade', '--json', '--stage', stage], repo);
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout).files.find((f) => f.path === rel);
    };
    assert.equal(rowOf(), undefined, 'no row without the file');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, 'an old skill of Ana Example\n');
    const row = rowOf();
    assert.equal(row.status, 'orphan');
    assert.equal(row.retired, true);
    assert.equal(row.note, 'the pr-feedback module was removed from the templates; the upgrade deletes this file');
    // a dangling symlink in place of the file: the row is there, and its note says delete it by hand
    rmSync(file);
    symlinkSync('/nonexistent-target', file);
    const linked = rowOf();
    assert.equal(linked.retired, true);
    assert.match(linked.note, /is a symlink or lies under one: delete it by hand/);
    rmSync(file);
    writeFileSync(file, 'an old skill of Ana Example\n');
    const a = node('render.mjs', ['.', '--upgrade', '--apply', 'new', '--stage', stage], repo);
    assert.equal(a.status, 0, a.stderr);
    assert.ok(existsSync(file), 'render never deletes a file');
    const after = JSON.parse(readFileSync(answers, 'utf8'));
    assert.ok(!Object.hasOwn(after.modules, 'pr-feedback'));
    assert.equal(after.modules.codex, true, 'the other module keys stay');
    assert.equal(after.modules['contracts-jump'], false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the follow-up rule writes the owner answer into the plan and ships it, only with the sheet module', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const want = ["from the owner's answer in the plan chat. Decided by the owner.", 'under `## Decisions taken for the owner`',
      'replace it, so the newest answer wins', 'goes back to the option the PR ships after an earlier', 'Such a turn is not an answer-only turn'];
    const rule = (r) => readF(r.repo, '.claude/skills/skill-5-ship/follow-ups.md');
    const on = rule(def);
    for (const w of want) assert.ok(on.includes(w), w);
    const line = on.split('\n').find((l) => l.includes('Decided by the owner.'));
    assert.ok(line.startsWith('- An answer that picks another option'), line);
    assert.ok(on.indexOf('Decided by the owner.') < on.indexOf('\n- Commit by path.'), 'the answer line comes before the commit step');
    const off = rule(noSheet);
    for (const w of want) assert.ok(!off.includes(w), w);
    assert.ok(!pipelineOf(noSheet.repo).includes('Disagree with something?'), 'no sheet, no Disagree line');
    for (const r of [on, off]) assert.ok(!r.includes('pr-feedback'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('clear fixes outside the plan are fixed in the loop, also older defects', () => {
  const web = bootstrapRepo(webUi);
  const def = bootstrapRepo();
  const no = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  try {
    const t = skillOf(web.repo, 'skill-3-test');
    for (const want of ['**Outside the plan, with one clear small fix**', 'too large for this PR', 'follow the bullet "Outside the plan, with one clear small fix" below']) assert.ok(t.includes(want), want);
    assert.ok(!t.includes('do not fix it. List it as a known limit.'));
    const SENT = 'also when the defect is older than this branch';
    const times = (s) => s.split(SENT).length - 1;
    const v = skillOf(def.repo, 'skill-4-verify');
    assert.equal(times(v), 2);
    assert.ok(v.includes('findings that have one clear fix (Step 1)'));
    assert.equal(times(skillOf(no.repo, 'skill-4-verify')), 1);
    // an old test that checks the wrong behavior is changed, not a reason to undo a right fix
    const EXC = 'Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix.';
    for (const s of [t, v, skillOf(no.repo, 'skill-4-verify')]) {
      assert.ok(s.includes(EXC), 'the exception is there');
      assert.equal(s.split('is undone').length, s.split(EXC).length, 'every undo rule has the exception');
    }
    assert.ok(v.includes('Fix a failure before the Codex part, or undo the fix as item 3 says.'));
    assert.ok(skillOf(no.repo, 'skill-4-verify').includes('Fix a failure before the next round, or undo the fix as item 3 says.'));
    for (const r of [web, def, no]) for (const s of ['skill-3-test', 'skill-4-verify']) assert.ok(!skillOf(r.repo, s).includes('"other repo"'), s);
  } finally {
    for (const r of [web, def, no]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the skill-5-ship browser-test rebuild of the sheet runs no second Codex review', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    assert.match(ship, /build the sheet again first: read `\.claude\/skills\/decision-sheet\/SKILL\.md` and follow it with the rebuild arguments of Step 2 \(`--base`, `--plan`, `--report`, the same `--out` and `--no-codex`\), and copy the Codex line and the Codex questions from the old sheet into the new one/);
    // the merge rebuild passes the plan and the report, so the policy sorts a merge side; it is not always a question
    const merge = between(ship, '## Step 2', '## Step 3');
    assert.ok(merge.includes('`--plan .plans/done/<plan-file>` (when the branch has a plan), `--report <path>` (unattended)'), 'the merge rebuild passes --plan and --report');
    assert.ok(merge.includes('the policy table gives it its kind (`choice nobody planned`, or `no rule` when the side does not match the plan)'));
    assert.ok(!merge.includes('becomes a question ("choice nobody planned")'), 'the old rule is gone');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run-usage.mjs ships as a core script: executable, its self-test passes, a Commands row and allow rules', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['run-usage.mjs', 'run-usage.selftest.mjs']) {
      const p = path.join(repo, '.claude/scripts', f);
      assert.ok(existsSync(p), f);
      assert.ok(statSync(p).mode & 0o100, `${f} is not executable`);
    }
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/run-usage.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) {
      assert.ok(readF(repo, f).includes('| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |'), f);
      assert.ok(readF(repo, f).includes('| Test run-usage.mjs | `node --test .claude/scripts/run-usage.selftest.mjs` |'), f);
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes('Bash(node .claude/scripts/run-usage.mjs *)'));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/run-usage.selftest.mjs)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// pipeline diet 2, plan 1: suite marks
// ---------------------------------------------------------------------------
const SUITE_MARK_ROWS = [
  '| Suite mark: start (pipeline runs) | `node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref>` |',
  '| Suite mark: record (pipeline runs) | `node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>` |',
  '| Suite mark: check (pipeline runs) | `node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>` |',
  '| Suite mark: covers e2e (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>` |',
  '| Suite mark: covers full (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>` |',
  '| Suite mark: scope (pipeline runs) | `node .claude/scripts/suite-mark.mjs scope full --base <ref>` |',
  '| Suite mark: flaky (pipeline runs) | `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` |',
  '| Test suite-mark.mjs | `node --test .claude/scripts/suite-mark.selftest.mjs` |',
];
const SUITE_MARK_RULE = 'Bash(node .claude/scripts/suite-mark.mjs *)';

test('suite-mark.mjs ships as a core script: its self-test passes, Commands rows and allow rules', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['suite-mark.mjs', 'suite-mark.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/suite-mark.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) {
      for (const row of SUITE_MARK_ROWS) {
        assert.ok(readF(repo, f).includes(row), `${f}: ${row}`);
        // exactly two cells: no "|" inside a cell
        assert.equal(row.split('|').length, 4, row);
      }
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(SUITE_MARK_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/suite-mark.selftest.mjs)'));
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(SUITE_MARK_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/suite-mark.mjs check full --report x.md'), listed);
    // the launch preflight refuses a run whose rules lack the suite-mark rule
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${SUITE_MARK_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*suite-mark\.mjs check full/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// parallel runs, plan 4: check slots
// ---------------------------------------------------------------------------
const CHECK_SLOT_ROW = '| Test check-slot.mjs | `node --test .claude/scripts/check-slot.selftest.mjs` |';
const CHECK_SLOT_RULE = 'Bash(node .claude/scripts/check-slot.mjs *)';
const SLOT_WAIT = 'the row can wait for a check slot first';

test('check-slot.mjs ships as a core script: its self-test passes, Commands row, allow rules and the launch preflight', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['check-slot.mjs', 'check-slot.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    // the self-test clears CHECK_SLOT_HELD and CI itself, so it passes inside a slot or in CI
    const env = { ...process.env, CHECK_SLOT_HELD: '1', CI: '1' };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/check-slot.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(CHECK_SLOT_ROW), f);
    assert.equal(CHECK_SLOT_ROW.split('|').length, 4);
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(CHECK_SLOT_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/check-slot.selftest.mjs)'));
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(CHECK_SLOT_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/check-slot.mjs full'), listed);
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${CHECK_SLOT_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*check-slot\.mjs full/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the "Test (full)" and "Test (end to end)" rows run through check-slot.mjs, with the real command as a note', () => {
  const a = bootstrapRepo();
  const b = bootstrapRepo((p) => { p.stack.commands.testE2e = 'pnpm test:e2e'; return p; });
  try {
    for (const f of ['AGENTS.md', 'README.md']) {
      assert.ok(readF(a.repo, f).includes('| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `pnpm test` in a check slot) |'), f);
      assert.ok(readF(a.repo, f).includes('| Test (end to end) | not available yet |'), f);
      assert.ok(readF(b.repo, f).includes('| Test (end to end) | `node .claude/scripts/check-slot.mjs e2e` (runs `pnpm test:e2e` in a check slot) |'), f);
    }
    // the raw command keeps its rule, so a person can still run it
    assert.ok(JSON.parse(readF(a.repo, '.claude/settings.json')).permissions.allow.includes('Bash(pnpm test*)'));
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('checkParams: pipeline.shards and the check-slot marks', () => {
  const errsOf = (edit) => { const p = JSON.parse(readFileSync(EXAMPLE, 'utf8')); edit(p); return render.checkParams(p); };
  const has = (edit, re) => { const e = errsOf(edit); assert.ok(e.some((x) => re.test(x)), `${re}: ${e.join('; ')}`); };
  has((p) => { p.pipeline.shards = { full: 2 }; }, /^pipeline\.shards\.full is 2, but stack\.commands\.test has no <shard> mark$/);
  assert.deepEqual(errsOf((p) => { p.pipeline.shards = { full: 2 }; p.stack.commands.test = 'pnpm test --shard=<shard>/<shards>'; }), []);
  for (const v of [0, 17, 1.5]) has((p) => { p.pipeline.shards = { full: v }; }, /^pipeline\.shards\.full must be a whole number from 1 to 16$/);
  has((p) => { p.pipeline.shards = { unit: 2 }; }, /^pipeline\.shards\.unit is not a suite \(full, e2e\)$/);
  has((p) => { p.pipeline.shards = 3; }, /^pipeline\.shards must be an object$/);
  has((p) => { p.stack.commands.testE2e = 'pnpm test:e2e <file>'; }, /^stack\.commands\.testE2e may use only the marks <workers>, <shard>, <shards>$/);
  has((p) => { p.stack.commands.lint = 'pnpm lint --workers=<workers>'; }, /^stack\.commands\.lint may not use <workers>, <shard> or <shards> \(only test and testE2e\)$/);
  has((p) => { p.stack.commands.test = 'node .claude/scripts/check-slot.mjs full'; }, /^stack\.commands\.test may not call check-slot\.mjs$/);
  assert.deepEqual(errsOf((p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; }), []);
});

test('the skill texts start an unfiltered suite row in the background, because it can wait for a check slot', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const t3 = skillOf(repo, 'skill-3-test');
    assert.ok(t3.includes('[check-slot] all <n> check slots are in use'));
    assert.ok(t3.includes('add the counts of each shard'));
    assert.match(between(t3, 'If that row is "not available yet", run "Test (full)" once', 'say so in the summary'), /run_in_background: true/);
    const agents = readF(repo, 'AGENTS.md');
    for (const s of ['the check-slot row', '.claude/scripts/check-slot.mjs', 'start it in the background (Bash `run_in_background: true`, `timeout: 7200000`)']) assert.ok(agents.includes(s), s);
    // a count per skill: skill-2-implement (Step 3 item 3, Step 4 item 4) and skill-auto-pipeline (the Final run of ## Unit-suite runs, Phase 3) have it twice
    const want = { 'skill-2-implement': 2, 'skill-auto-pipeline': 2, 'skill-5-ship': 1, 'skill-6-finish': 1 };
    for (const [s, n] of Object.entries(want)) assert.equal((s === 'skill-auto-pipeline' ? pipelineOf(repo) : skillOf(repo, s)).split(SLOT_WAIT).length - 1, n, s);
    assert.ok(readF(repo, '.claude/agents/test-reviewer.md').includes('the caller runs that command in the background'));
    assert.match(between(skillOf(repo, 'test-review'), 'Run `command` exactly as given.', 'A command that is not bare'), /run_in_background: true/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('drop_suite_marks deletes the marks of exactly one slug; a fresh launch and --cleanup call it, --resume does not', () => {
  const { dir, repo } = bootstrapRepo();
  const runs = path.join(dir, 'runs');
  mkdirSync(runs);
  try {
    const slug = '20261201-090000-demo';
    // a killed record leaves <mark>.tmp-<pid>: it goes too
    const drop = [`${slug}-suite-full.json`, `${slug}-suite-e2e.json`, `${slug}-suite-full.pending.json`, `${slug}-suite-full.json.tmp-48211`, `${slug}-suite-full.pending.json.tmp-7`];
    const keep = [`20261201-090001-other-suite-full.json`, `${slug}-suite-other-suite-full.json`, `${slug}.md`, `${slug}-suite-full.json.tmp-x`, `${slug}-suite-full.json.bak`, `20261201-090001-other-suite-full.json.tmp-1`];
    for (const f of [...drop, ...keep]) writeFileSync(path.join(runs, f), '{}');
    const r = pipelineBash(repo, ['drop_suite_marks'], `RUNS_DIR="$T_RUNS"; drop_suite_marks ${slug}; echo DONE`, { T_RUNS: runs });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /DONE/);
    assert.deepEqual(readdirSync(runs).sort(), [...keep].sort());
    // no matching file: exit 0
    const none = pipelineBash(repo, ['drop_suite_marks'], 'RUNS_DIR="$T_RUNS"; drop_suite_marks 20261201-090002-none; echo DONE', { T_RUNS: runs });
    assert.equal(none.status, 0, none.stderr);
    assert.match(none.stdout, /DONE/);
    const src = readF(repo, '.claude/scripts/auto-pipeline.sh');
    assert.ok(src.includes('  echo "== $slug =="\n  drop_suite_marks "$slug"\n'), 'the fresh launch drops the marks first');
    const cleanup = src.slice(src.indexOf('if [ "${1:-}" = "--cleanup" ]'), src.indexOf('# --- subcommand: resume'));
    assert.ok(cleanup.includes('rm -f "$RUNS_DIR/$slug-settings.json"\n  drop_suite_marks "$slug"\n'), 'cleanup drops the marks');
    const resume = src.slice(src.indexOf('# --- subcommand: resume'), src.indexOf('# --- launch'));
    assert.ok(!resume.includes('drop_suite_marks'), 'a resume keeps the marks');
    const n = spawnSync('bash', ['-n', path.join(repo, '.claude/scripts/auto-pipeline.sh')], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the suite-mark start lines take --version-file only with a version bump; no leftover @@', () => {
  const def = bootstrapRepo();
  const noBump = bootstrapRepo((p) => { p.changelog.versionFile = ''; return p; });
  try {
    // the command lines only (with their --base), not the prose that names the command
    const textOf = (r, s) => (s === 'skill-auto-pipeline' ? pipelineOf(r) : skillOf(r, s));
    const startOf = (r, s) => textOf(r, s).split('\n').filter((l) => /suite-mark\.mjs start \S+ --report/.test(l));
    for (const s of ['skill-3-test', 'skill-auto-pipeline']) {
      const withBump = startOf(def.repo, s);
      const without = startOf(noBump.repo, s);
      assert.ok(withBump.length >= 1 && withBump.length === without.length, `${s}: ${withBump.length} ${without.length}`);
      for (const l of withBump) assert.ok(l.includes('--base origin/<base> --version-file package.json`'), l);
      for (const l of without) assert.ok(l.includes('--base origin/<base>`') && !l.includes('--version-file'), l);
      for (const r of [def.repo, noBump.repo]) assert.ok(!textOf(r, s).includes('@@'), `${s} has a leftover @@`);
    }
    // one start full line (the Final run of ## Unit-suite runs) and one start e2e line (the plan's verify commands)
    for (const r of [def.repo, noBump.repo]) {
      const lines = startOf(r, 'skill-auto-pipeline');
      assert.equal(lines.length, 2, lines.join('\n'));
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start full')).length, 1);
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start e2e')).length, 1);
      // scope and flaky take the version file only with a version bump
      const scoped = pipelineOf(r).split('\n').filter((l) => /suite-mark\.mjs (scope|flaky) full/.test(l) && l.trim().startsWith('`'));
      assert.equal(scoped.length, 2, scoped.join('\n'));
      for (const l of scoped) assert.equal(l.includes('--version-file package.json'), r === def.repo, l);
      // the Covers bullet of the Final run: one covers full line, with the version file only with a version bump
      const final = between(between(pipelineOf(r), '\n## Unit-suite runs\n', '\n## Phases\n'), '- **Final run**', '- **Flaky rule**');
      const coversLines = final.split('\n').filter((l) => l.includes('suite-mark.mjs covers full') && l.trim().startsWith('`'));
      assert.equal(coversLines.length, 1, coversLines.join('\n'));
      const want = r === def.repo ? '`node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base> --version-file package.json`' : '`node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base>`';
      assert.equal(coversLines[0].trim(), want);
    }
  } finally {
    for (const r of [def, noBump]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the pipeline checks a suite mark before each full run: test step, regression gate, verify commands, test gate', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [def.repo, noSheet.repo]) {
      const pipe = pipelineOf(r);
      assert.ok(pipe.includes('invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`'));
      assert.ok(pipe.includes('its `suite mark` lines into the Timeline'));
    }
    const pipe = pipelineOf(def.repo);
    // the regression gate is the Scoped gate of ## Unit-suite runs; it has no start or record line of its own
    const gate = between(pipe, 'run the regression gate', 'Run every command in the plan');
    assert.ok(gate.includes('the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `regression gate`'), gate);
    for (const bad of ['suite-mark.mjs start full', 'suite-mark.mjs record full']) assert.ok(!gate.includes(bad), bad);
    // the Scoped gate: check full first, then scope full, then "Test (one file)", then the fallback to the Final run
    const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
    const scoped = between(units, '- **Scoped gate**', '- **Final run**');
    let at = -1;
    for (const want of ['`node .claude/scripts/suite-mark.mjs check full --report <report>`', 'Exit 0 → no run; Timeline `<gate>: skipped — <its output>`',
      '`node .claude/scripts/suite-mark.mjs scope full --base origin/<base>', 'run "Test (one file)" with the printed test files',
      'Exit 1 or 2 of `scope full`, or "Test (one file)" "not available yet" → the full run of the **Final run** below']) {
      const i = scoped.indexOf(want);
      assert.ok(i > at, `out of order or missing: ${want}`);
      at = i;
    }
    // the plan-verification bullet runs over several lines (the start e2e line has its version-file variants)
    const runAll = between(pipe, 'Run every command in the plan', '\n   - Copy its review order');
    for (const want of ['`node .claude/scripts/suite-mark.mjs check e2e --report <report>`', 'does not exit 0', 'wrapped in suite marks',
      '`node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>', '`node .claude/scripts/suite-mark.mjs record e2e --report <report>`',
      'no `check full`, no `record full` and no Flaky rule for the end-to-end suite']) {
      assert.ok(runAll.includes(want), want);
    }
    assert.ok(!runAll.includes('suite-mark.mjs check full'), 'the plan-verification bullet leaves "Test (full)" to the final run');
    assert.ok(!runAll.includes('as in the regression gate'), runAll);
    // after check e2e exits 1, covers e2e decides
    const coversAt = runAll.indexOf('When `check e2e` exits 1, run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`');
    assert.ok(coversAt > runAll.indexOf('check e2e --report <report>`'), runAll);
    for (const want of ['Timeline line `Test (end to end): covers e2e exit <code> — <its output>`', 'Exit 0 → do not run "Test (end to end)" (the line ends with `— skipped`)',
      'Exit 1 or 2 → run it, wrapped in `start` and `record` (suite `e2e`)']) {
      assert.ok(runAll.slice(coversAt).includes(want), want);
    }
    const item55 = between(pipe, '5. **Test gate.**', '6. **After the commit**');
    assert.ok(item55.includes('the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `test gate`'), item55);
    for (const bad of ['suite-mark.mjs start full', 'suite-mark.mjs record full']) assert.ok(!item55.includes(bad), bad);
    // the Final run: check full, start full, record full, in that order
    const final = between(units, '- **Final run**', '- **Flaky rule**');
    assert.ok(final.indexOf('check full') < final.indexOf('start full') && final.indexOf('start full') < final.indexOf('record full'), final);
    // without the sheet module there is no item 5.5
    assert.ok(!pipelineOf(noSheet.repo).includes('Test gate'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('one full unit-suite run per pipeline run: the Unit-suite runs section, its callers, and finish merges only on a conflict', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [def.repo, noSheet.repo]) {
      const pipe = pipelineOf(r);
      // the section appears once, before ## Phases
      assert.equal(pipe.split('\n## Unit-suite runs\n').length, 2);
      assert.ok(pipe.indexOf('\n## Unit-suite runs\n') < pipe.indexOf('\n## Phases\n'));
      assert.ok(!pipe.includes('one full run as evidence'), 'Phases item 2 names the scoped gate');
      assert.ok(pipe.includes('runs the scoped fix loop and the scoped gate of `## Unit-suite runs` (`unit-suite.md`) as evidence (a full run only when that gate falls back to it)'));
      const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
      const scoped = between(units, '- **Scoped gate**', '- **Final run**');
      for (const want of ['when fewer files ran than were given, run one call per file', '(the final run covers them)', 'a scoped run records no mark']) assert.ok(scoped.includes(want), want);
      // a path with no test gets no run in the gate: only exit 1 or 2 of scope full falls back to the full run
      assert.ok(scoped.includes('they get no run here'));
      const flaky = between(units, '- **Flaky rule**', '- **Fix round**');
      let at = -1;
      for (const want of ['the failed-test count of the summary', 'SIGSEGV', 'suite-mark.mjs flaky full --base origin/<base>', '--file <f1> --file <f2>', 'Timeline line `flaky: <file>`', 'suite-mark.mjs record full']) {
        const i = flaky.indexOf(want);
        assert.ok(i > at, `out of order or missing: ${want}`);
        at = i;
      }
      assert.ok(flaky.includes('`/skill-3-test` Step 3 item 2a decides, as today (its pass records nothing)'));
      // the Flaky rule writes the fix-round line before it hands the run over
      const failedLine = flaky.indexOf('first write the Timeline line `<gate>: full run failed — fix round`');
      assert.ok(failedLine >= 0, flaky);
      assert.ok(failedLine < flaky.indexOf('The run failed, as today'), 'before "The run failed, as today"');
      assert.ok(failedLine < flaky.indexOf('`/skill-3-test` Step 3 item 2a decides'), 'before "item 2a decides"');
      // the Final run: Suite result → Covers → Suite cut
      const final = between(units, '- **Final run**', '- **Flaky rule**');
      const [resAt, covAt, cutAt] = ['- **Suite result**', '- **Covers**', '- **Suite cut**'].map((x) => final.indexOf(x));
      assert.ok(resAt >= 0 && resAt < covAt && covAt < cutAt, final);
      const coversBullet = between(final, '- **Covers**', '- **Suite cut**');
      for (const want of ['covers full --report <report> --base origin/<base>', 'Timeline line `<gate>: covers full exit <code> — <its output',
        'the line ends with `— skipped`', '`Test (full): skipped — <its output> (suite-mark covers)`', 'full run failed — fix round',
        '`suite full between sessions: exit` line, if any, is not `exit 1`', 'Exit 1 or 2 → the next bullet.']) {
        assert.ok(coversBullet.includes(want), want);
      }
      assert.ok(final.includes('Any other case (no file,') && between(final, '- **Suite result**', '- **Covers**').includes('→ the next bullet.'), 'an unusable result goes to Covers');
      assert.ok(between(final, '- **Suite cut**', 'The ordinary path').includes('**Covers** did not skip'));
      assert.ok(!units.includes('@@'), 'no leftover @@');
      const fix = units.slice(units.indexOf('- **Fix round**'));
      assert.ok(fix.includes('without the **Covers** bullet'));
      for (const want of ['the type check and the check-only lint (or "Lint") for the touched files', '`fix(<scope>): fix the final unit-suite run`', 'Still failing → the stop state of the caller']) {
        assert.ok(fix.includes(want), want);
      }
      // the stop-at-verify mode and the commit mode run the Final run; item 6 runs it before git status --porcelain
      assert.ok(between(pipe, '## If `--stop-after=verify`', '## If `--stop-after=commit`').includes('First, do the Final run of `## Unit-suite runs`'));
      const item6 = between(pipe, '6. **Commit**', '**commit mode:**');
      assert.ok(item6.indexOf('do the Final run of `## Unit-suite runs`') >= 0 && item6.indexOf('do the Final run') < item6.indexOf('1. `git status --porcelain`'), item6);
      assert.ok(item6.includes('In `--stop-after=commit` mode only'));
      // the commit rules name the final-run fix commit
      assert.ok(pipe.includes('except the merge commit when `<base>` moved and one fix commit of the Final run'));
    }
    const pipe = pipelineOf(def.repo);
    assert.ok(pipe.includes('(the test step, the regression gate, the decision-sheet test gate, finish Part 1)'));
    assert.ok(pipe.includes('item 7.6 can add one fix commit, one merge commit and one checks commit, and one fix commit of the Final run'));
    assert.ok(pipe.includes('In finish Part 4, the same commit comes before the body.'));
    const plain = pipelineOf(noSheet.repo);
    assert.ok(plain.includes('- **Scoped gate** (the test step, the regression gate):'));
    for (const bad of ['finish Part', 'Test gate']) assert.ok(!plain.includes(bad), bad);
    // skill-2-implement names the final run for "Test (full)"
    const t2 = skillOf(def.repo, 'skill-2-implement');
    assert.ok(t2.includes('skip that run too: the pipeline\'s final unit-suite run runs "Test (full)")'));
    assert.ok(t2.includes('the pipeline\'s final unit-suite run runs "Test (full)" on the final tree, and `/skill-3-test` Step 3 runs "Test (end to end)"'));
    assert.ok(!/`\/skill-3-test` Step 3 runs (it|them)\b/.test(t2), 'no sentence says that skill-3-test Step 3 runs "Test (full)"');
    // skill-6-finish: Merge only on conflict before the merge item; the Final run before the body; the scoped gate in Part 1
    const fin = skillOf(def.repo, 'skill-6-finish');
    const part3 = between(fin, '## Part 3: Merge the base', '## Part 4');
    assert.equal(fin.split('**Merge only on conflict**').length, 2);
    let pos = -1;
    for (const want of ['**Merge only on conflict**', '`gh pr view <PR#> --json mergeable --jq .mergeable`', '`CONFLICTING`', '`MERGEABLE`', 'finish part 3: done (not merged: mergeable', '`UNKNOWN`', '1. Read `.claude/skills/skill-5-ship/SKILL.md`']) {
      const i = part3.indexOf(want);
      assert.ok(i > pos, `out of order or missing: ${want}`);
      pos = i;
    }
    // what each answer does, not only the order of the words
    assert.ok(part3.includes('`CONFLICTING` → items 1 to 7 below.'), 'CONFLICTING merges');
    assert.ok(part3.includes('`MERGEABLE` → no merge and no checks: write `- base: not merged (mergeable)`'), 'MERGEABLE does not merge');
    assert.ok(part3.includes('Any other answer (`UNKNOWN`, empty) or a failed call → items 1 to 7 below'), 'UNKNOWN or a failed call merges');
    const part4 = fin.slice(fin.indexOf('## Part 4'));
    const finalAt = part4.indexOf('**The final run.**');
    assert.ok(finalAt >= 0 && finalAt < part4.indexOf('--body-file'), 'the Final run comes before the body');
    assert.ok(part4.indexOf('--json state') < part4.indexOf('git push'));
    for (const want of ['with its Fix round', 'finish part 4: committed', 'fix the final unit-suite run']) assert.ok(part4.includes(want), want);
    assert.ok(part4.includes('`covers full` exits 0 and nothing runs'), 'Part 4 names the covers full skip');
    // the Fix round writes edit lines before each edit, and Step 0 puts those files back on a resume
    const fixEdits = part4.indexOf('`finish part 4: edit <path> <hash>`');
    assert.ok(part4.indexOf('`finish part 4: started`') >= 0 && fixEdits > part4.indexOf('`finish part 4: started`'), 'started line before the edit lines');
    assert.ok(fixEdits < part4.indexOf('finish part 4: committed'), 'edit lines before the commit');
    const step0 = between(fin, '## Step 0', '## Resume');
    assert.ok(step0.includes('no `finish part 4: committed`, and every file is named by a `finish part 4: edit` line'), 'Step 0 knows the Part 4 edit lines');
    assert.ok(step0.includes('Part 4 does the final run again.'), 'Step 0 resumes the final run');
    assert.ok(between(fin, '## Part 1', '## Part 2').includes('run the Scoped gate of `.claude/skills/skill-auto-pipeline/unit-suite.md`, section `## Unit-suite runs`'));
    const descLine = fin.split('\n').find((l) => l.startsWith('description: '));
    assert.ok(descLine.includes('merges the base branch when the PR has a conflict'));
    assert.doesNotMatch(fin, /—/);
    assert.match(readF(def.repo, 'AGENTS.md'), /merges `[^`]+` when the PR has a conflict, tests again and pushes/);
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('skill-3-test wraps each full command in start and record, and records nothing after a failure or a retry', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const t = skillOf(repo, 'skill-3-test');
    assert.match(t, /argument-hint: "\[plan file \| pattern \| all\] \[--unattended\] \[--report <report \.md> --base <base>\]"/);
    const step3 = between(t, '## Step 3', '## Step 4');
    for (const want of ['Right before the full command, run `node .claude/scripts/suite-mark.mjs start <suite>', 'Do not edit a file while a full command runs.',
      'run `node .claude/scripts/suite-mark.mjs record <suite> --report <report>`', 'suite mark: <suite> recorded (<n> files)',
      'passed through a retry', 'never run `record` after them', 'only when `--report` is given']) {
      assert.ok(step3.includes(want), want);
    }
    assert.ok(step3.indexOf('suite-mark.mjs start') < step3.indexOf('suite-mark.mjs record'));
    assert.ok(t.includes('Without `--report`, run no `suite-mark` command.'));
    // with --report, the unit suite runs the Scoped gate of the pipeline; without it, "Test (full)" as before
    for (const want of ['run its Scoped gate with `<gate>` = `test step`, in place of "Test (full)"', 'section `## Unit-suite runs`',
      'test step: no scoped tests — <line 1>; no test: <list> (the final run covers them)', '"Test (end to end)", and a run without `--report`, stay as written in this item.']) {
      assert.ok(step3.includes(want), want);
    }
    assert.ok(step3.includes('Run each full test command once per tree state, not scoped (AGENTS.md, **Commands**, "Test (full)"'));
    // item 2: the node --test failure markers; item 2a: the Flaky rule first
    assert.ok(step3.includes('`not ok` lines and the `# fail <n>` line (`node --test`)'));
    assert.ok(step3.includes('2a. With `--report`, the Flaky rule of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`## Unit-suite runs`) runs first'));
    assert.ok(t.includes('a rerun alone under the Flaky rule, is not a partial run'));
    assert.ok(t.includes('Step 3 runs the evidence gate.') && !t.includes('Step 3 runs the full suites.'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: "Test (full)" is the Final run after both merge outcomes and in a retry; suite-mark check exits 0 reuses it; lint and the type check still run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const step3 = between(skillOf(repo, 'skill-5-ship'), '## Step 3 — Checks', '## Step 3.5');
    assert.ok(step3.includes('One exception: unattended with `--report`, "Test (full)" is the Final run of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`## Unit-suite runs`): it reuses a green run that `suite-mark.mjs check full` reports unchanged, or skips a suite that `suite-mark.mjs covers full` reports not covered, after either merge outcome and in a retry, and reruns flaky files alone (below).'));
    const reuse = between(step3, '**Reuse of a green suite.**', '\n\n');
    for (const want of ['after both merge outcomes and in a retry, "Test (full)" is the Final run', 'do its Final run (with its Flaky rule and its Fix round)',
      'Else the Final run\'s **Covers** bullet can skip it: the PR-body Verification row is then `Test (full): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line.',
      '`node .claude/scripts/suite-mark.mjs check full --report <report>`',
      '`node .claude/scripts/suite-mark.mjs check e2e --report <report>`', 'reused — green run at <HH:MM from the check output>, no counted file changed (suite-mark)',
      'The lint and the type check still run.']) {
      assert.ok(reuse.includes(want), want);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: one end-to-end flow (check e2e, then covers e2e) for both merge outcomes; the skipped row counts as skipped', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const step3 = between(ship, '## Step 3 — Checks', '## Step 3.5');
    const first = 'and reruns flaky files alone (below).';
    const second = 'A second: an end-to-end suite that `suite-mark.mjs check e2e` reports unchanged or `suite-mark.mjs covers e2e` reports not covered, after either merge outcome (below).';
    assert.ok(step3.includes(`${first} ${second}`), 'the second exception follows the first');
    const reuse = between(step3, '**Reuse of a green suite.**', '\n\n');
    for (const want of ['after both merge outcomes', 'Exit 1 → run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`',
      '`Test (end to end): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line', 'Any other exit → run it.',
      'Any other case (interactive, or an exit the flow above does not skip) → run the suite as above; after a merge that brought commits, "Test (full)" is the Final run too.']) {
      assert.ok(reuse.includes(want), want);
    }
    // one rule for "Test (full)": the Final run, also in a retry
    for (const gone of ['"Test (full)" always runs', 'a retry never reuses "Test (full)"', 'the "Test (full)" reuse of the paragraph above does not apply']) {
      assert.ok(!step3.includes(gone), gone);
    }
    // the flaky pass exception follows the flaky rule; the stop rules name the Fix round
    assert.ok(step3.includes('A "flaky" test is a failure that you report, not a pass. Unattended with `--report`, a test file that the Flaky rule of the Final run ran again alone and that passed counts as a pass; name it in the Verification row.'));
    assert.ok(step3.includes('A failing check → stop, except a failed Final run (unattended with `--report`), which gets its Fix round and its fix commit (`fix the final unit-suite run`) before the push.'));
    assert.ok(step3.includes('Each failure is a stop, as above, except a failed Final run (unattended with `--report`), which gets its Fix round and its fix commit before the push.'));
    assert.ok(between(ship, '### Verification', '### Code review').includes('the `Test (full)` row may end with `(flaky: <file>, …)`'));
    // the BLOCKED stop for a changed file is only for "Already up to date" without a retry
    assert.ok(step3.includes('- Unattended, after "Already up to date" with no `<merge>` (no retry): stop with `BLOCKED: a check changed <file> on an unchanged tree`'), step3);
    // a merge that brought commits is no longer a reason to run the end-to-end suite
    assert.ok(!reuse.includes('a merge that brought commits, exit 1 or 2'), reuse);
    assert.ok(reuse.indexOf('check e2e --report') < reuse.indexOf('covers e2e --report'));
    // the Verification table and the Checks: line rule
    // inside the body block without the em dash (the block has none): the row is named by its end
    assert.ok(between(ship, '### Verification', '### Code review').includes('`(suite-mark covers)`'));
    assert.ok(ship.includes('A `Test (full)` or `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too.'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: after a merge that brought commits, the checks run in order from the merge commit, also on a retry', () => {
  const withRefresh = bootstrapRepo((p) => { p.stack.commands.refresh = 'pnpm build:shared'; return p; });
  const without = bootstrapRepo();
  try {
    const after = (r) => between(between(skillOf(r, 'skill-5-ship'), '## Step 3 — Checks', '## Step 3.5'), '**After a merge that brought commits**', 'When a check changes a tracked file');
    const a = after(withRefresh.repo);
    assert.ok(!a.includes('<sha>'), 'no pinned base of a pilot run');
    for (const want of ['`git rev-list --merges origin/<base>..HEAD`', 'newest first', '`git merge-base --is-ancestor <m>^2 origin/<base>`',
      'The first one that exits 0 merged the base: note its hash as `<merge>`', 'A merge whose second parent is not on the base (a merge of another branch) is not `<merge>`',
      'Step 2 printed "Already up to date" and `<merge>` exists', 'so the retry runs them again; a check that changes a tracked file is handled as after a merge',
      'gets its follow-up commit only after the last check passed']) {
      assert.ok(a.includes(want), want);
    }
    const order = ['The "Refresh (after a merge)" command', '"Type check", then the check-only lint', '"Test (one file)" for each file that both sides changed',
      '`git merge-base <merge>^1 <merge>^2`', '`git diff --name-only <mb> <merge>^1`', '`git diff --name-only <mb> <merge>^2`', '- The Final run (unattended with `--report`), else "Test (full)".', '- "Test (end to end)", when the plan\'s checks include it: the end-to-end flow'];
    let at = -1;
    for (const want of order) {
      const i = a.indexOf(want);
      assert.ok(i > at, `out of order or missing: ${want}`);
      at = i;
    }
    // without the answer: no refresh bullet, the rest stays
    const b = after(without.repo);
    assert.ok(!b.includes('Refresh (after a merge)'), b);
    assert.ok(b.includes('"Type check", then the check-only lint'));
    for (const r of [withRefresh.repo, without.repo]) assert.ok(!skillOf(r, 'skill-5-ship').includes('@@'), 'leftover @@');
  } finally {
    for (const r of [withRefresh, without]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('ship: the merge recipe picks the newest merge of the base, not a later merge of another branch', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ship-merge-test-'));
  const g = (...args) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
    { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  const commit = (f, text, msg) => { put(f, text); g('add', f); g('commit', '-q', '-m', msg); };
  // the two commands of skill-5-ship Step 3, "After a merge that brought commits", taken from the template text, with main as the base
  const after = between(readFileSync(path.join(SKILL, 'templates/core/dot-claude/skills/skill-5-ship/SKILL.md'), 'utf8'), '**After a merge that brought commits**', '\n\n');
  const cmds = [...after.matchAll(/`(git (?:rev-list|merge-base) [^`]*)`/g)].map((x) => x[1]);
  const list = cmds.find((c) => c.startsWith('git rev-list --merges'));
  const isBase = cmds.find((c) => c.startsWith('git merge-base --is-ancestor'));
  assert.equal(list, 'git rev-list --merges origin/<base>..HEAD', cmds.join('\n'));
  assert.equal(isBase, 'git merge-base --is-ancestor <m>^2 origin/<base>', cmds.join('\n'));
  const argv = (c, m) => c.replaceAll('origin/<base>', 'main').replaceAll('<m>', m ?? '').split(' ').slice(1);
  const findMerge = () => {
    for (const m of g(...argv(list)).split('\n').filter(Boolean)) {
      if (spawnSync('git', argv(isBase, m), { cwd: dir }).status === 0) return m;
    }
    return null;
  };
  try {
    g('init', '-q', '-b', 'main');
    commit('src/app.js', 'export const app = 1;\n', 'base');
    g('checkout', '-q', '-b', 'work');
    commit('src/work.js', 'export const work = 1;\n', 'work');
    assert.equal(findMerge(), null, 'no merge yet');
    g('checkout', '-q', 'main');
    commit('src/orders.controller.js', 'export const orders = 1;\n', 'base moves');
    g('checkout', '-q', 'work');
    g('merge', '-q', '--no-edit', 'main');
    const baseMerge = g('rev-parse', 'HEAD');
    // a later merge of another branch (not on the base)
    g('checkout', '-q', '-b', 'side', 'main~1');
    commit('src/side.js', 'export const side = 1;\n', 'side');
    g('checkout', '-q', 'work');
    g('merge', '-q', '--no-edit', 'side');
    assert.notEqual(g('rev-parse', 'HEAD'), baseMerge);
    assert.equal(g('rev-list', '--merges', '--max-count=1', 'main..HEAD'), g('rev-parse', 'HEAD'), 'the newest merge alone would be the side merge');
    assert.equal(findMerge(), baseMerge);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('stack.commands.refresh: a Commands row after Install, an allow rule, and "not available yet" when empty', () => {
  const withRefresh = bootstrapRepo((p) => { p.stack.commands.refresh = 'pnpm build:shared'; return p; });
  const without = bootstrapRepo();
  try {
    for (const f of ['AGENTS.md', 'README.md']) {
      const lines = readF(withRefresh.repo, f).split('\n');
      const i = lines.indexOf('| Refresh (after a merge) | `pnpm build:shared` |');
      assert.ok(i > 0, f);
      assert.match(lines[i - 1], /^\| Install \|/, f);
      assert.ok(readF(without.repo, f).includes('| Refresh (after a merge) | not available yet |'), f);
    }
    // the example's `pnpm build` rule already covers `pnpm build:shared` (dedupeRules), so a refresh with no such neighbour shows its own rule
    const allowOf = (r) => JSON.parse(readF(r, '.claude/settings.json')).permissions.allow;
    assert.ok(allowOf(withRefresh.repo).includes('Bash(pnpm build*)'));
    const own = bootstrapRepo((p) => { p.stack.commands.refresh = 'git submodule update --init --recursive'; return p; });
    try {
      assert.ok(allowOf(own.repo).includes('Bash(git submodule update --init --recursive*)'), allowOf(own.repo).join('\n'));
    } finally { rmSync(own.dir, { recursive: true, force: true }); }
    assert.ok(!allowOf(without.repo).some((x) => x.includes('submodule update --init --recursive')));
  } finally {
    for (const r of [withRefresh, without]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('checkParams: pipeline.e2ePaths is a list of valid, non-empty regular expressions; refresh is one bare command', () => {
  const errsOf = (edit) => {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    edit(p);
    return render.checkParams(p);
  };
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = 'x'; }).includes('pipeline.e2ePaths must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = ['(']; }).includes('pipeline.e2ePaths: "(" is not a valid regular expression'));
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = ['']; }).includes('pipeline.e2ePaths: an empty pattern matches every path'));
  assert.deepEqual(errsOf((p) => { p.pipeline.e2ePaths = ['^src/']; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.e2ePaths; }), []);
  // pipeline.unitPaths has the same rule (suite-mark.mjs covers full reads it)
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = 'x'; }).includes('pipeline.unitPaths must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = ['(']; }).includes('pipeline.unitPaths: "(" is not a valid regular expression'));
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = ['']; }).includes('pipeline.unitPaths: an empty pattern matches every path'));
  assert.deepEqual(errsOf((p) => { p.pipeline.unitPaths = ['^src/']; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.unitPaths; }), []);
  assert.ok(errsOf((p) => { p.stack.commands.refresh = 'pnpm build && rm x'; }).some((e) => /command "pnpm build && rm x" has a shell operator/.test(e)));
  assert.deepEqual(errsOf((p) => { p.stack.commands.refresh = 'pnpm build:shared'; }), []);
});

test('plan validation runs max 4 rounds with an early stop, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const v = skillOf(r, 'skill-auto-validate-plan');
      assert.match(v, /^## Rounds \(max `<max>`, default 4\)$/m);
      for (const want of ['Never run a fifth round', 'RAISED BEFORE (round <m>, F<id>)', '### e. Final edits check', 'READY (round <max> edits self-checked)',
        '**Accepted fix.**', '**Continue.**', 'Do not set a status', 'Raised before:', 'The first rule that matches wins', 'must not break what was correct',
        'step e does not end the loop', 'do not try a third time', 'one the owner deferred or answered with no plan change',
        // a blocking finding counts as an accepted fix only when its fix reached the plan
        'VALID or PARTIALLY VALID and you applied its fix to the plan',
        // after a rollback, the round snapshot is taken again, so the next diff does not show the rollback
        'Then take this round\'s snapshot again (`cp <plan-file> .plans/.validations/<plan-base>-pre-round-<n>.md`)',
        // the step a rollback restores the snapshot taken before the previous round's edits
        'cp .plans/.validations/<plan-base>-pre-round-<n-1>.md <plan-file>']) {
        assert.ok(v.includes(want), `${r}: ${want}`);
      }
      // the stop rules live in step d itself, not only in the final report
      const stepD = between(v, '### d. Continue or stop', '### e. Final edits check');
      for (const want of ['`k` = `<max>`, round `<max>` had an accepted fix, and step e ran → `READY (round <max> edits self-checked)`',
        '`k` < `<max>` → first do part 4 (Lane check) on the edits of this round, then run round `k+1`. Do not set a status']) {
        assert.ok(stepD.includes(want), `${r}: step d: ${want}`);
      }
      assert.doesNotMatch(v, /@@/);
      assert.doesNotMatch(v, /max 2 round/i);
      assert.doesNotMatch(v, /third round/);
      assert.ok(!v.includes('`k` < 2'));
      assert.ok(skillOf(r, 'skill-1-plan').includes('all rounds (max 4; most plans stop earlier)'));
      // the conductor's --max-rounds <n> goes on to the validation (conductor plan 3b, D13)
      assert.ok(skillOf(r, 'skill-1-plan').includes('`--max-rounds <n>`'));
      assert.ok(skillOf(r, 'skill-1-plan').includes('.plans/<plan-file>.md --max-rounds <n>'));
      const agents = readF(r, 'AGENTS.md');
      assert.ok(agents.includes('(max 4 rounds, or `--max-rounds <1-4>`; it stops after a round with no accepted fix and no open regression)'));
      assert.ok(!agents.includes('(max 2 rounds)'));
    }
    // only the Codex variant names an OFF validator in a READY status
    assert.ok(skillOf(def.repo, 'skill-auto-validate-plan').includes('READY (round <max> edits self-checked; <Codex|Claude> OFF)'));
    assert.ok(!skillOf(noCodex.repo, 'skill-auto-validate-plan').includes('<Codex|Claude> OFF'));
    const offRule = ['Never a plain `READY` then', 'Do not run one more round only to retry the OFF validator'];
    const defD = between(skillOf(def.repo, 'skill-auto-validate-plan'), '### d. Continue or stop', '### e. Final edits check');
    const noD = between(skillOf(noCodex.repo, 'skill-auto-validate-plan'), '### d. Continue or stop', '### e. Final edits check');
    for (const want of offRule) {
      assert.ok(defD.includes(want), want);
      assert.ok(!noD.includes(want), want);
    }
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(noCodex.dir, { recursive: true, force: true });
  }
});

test('unusedParts offers codexInVerify only while the codex module is on and the setting is false', async () => {
  const { unusedParts } = await import('../skills/bootstrap-project/scripts/render.mjs');
  const base = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const keys = (p) => unusedParts(p).map((i) => `${i.group}:${i.key}`);
  assert.equal(base().pipeline.codexInVerify, undefined);
  assert.ok(!keys(base()).includes('setting:codexInVerify'));
  const no = base();
  no.pipeline.codexInVerify = false;
  assert.ok(keys(no).includes('setting:codexInVerify'));
  const noCodex = base();
  noCodex.modules.codex = false;
  assert.match(unusedParts(noCodex).find((i) => i.key === 'codex').what, /the finished code in each verify round/);
  assert.ok(!keys(civOn(base())).includes('setting:codexInVerify'));
  const off = base();
  off.modules.codex = false;
  assert.ok(!keys(off).includes('setting:codexInVerify'));
});

test('a repo with submodules gets git -C <submodule> rules, and the checkout rule takes a plain sha and --detach', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-sub-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    writeFileSync(path.join(dir, '.gitmodules'), '[submodule "contracts"]\n\tpath = contracts\n\turl = https://example.test/contracts.git\n'
      + '[submodule "bad"]\n\tpath = has space\n\turl = https://example.test/bad.git\n');
    assert.deepEqual(render.submodulePaths(dir), ['contracts']);
    const params = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    const allowOf = (repo) => JSON.parse(render.renderAll(params, { repo }).find((f) => f.path === '.claude/settings.json').content).permissions.allow;
    const allow = allowOf(dir);
    for (const v of ['fetch', 'status', 'rev-parse', 'log', 'merge-base', 'checkout', 'switch --detach']) assert.ok(allow.includes(`Bash(git -C contracts ${v}*)`), v);
    const matches = (cmd) => allow.some((a) => { const m = /^Bash\((.*)\*\)$/.exec(a); return m && cmd.startsWith(m[1]); });
    assert.ok(matches('git -C contracts checkout 52adfb603fdf948be14b7897cc6799a3df152e3f'));
    assert.ok(matches('git -C contracts checkout --detach 52adfb603fdf948be14b7897cc6799a3df152e3f'));
    assert.ok(!allow.some((a) => a.includes('has space')));
    // no grep: git grep -O starts a program
    assert.ok(!allow.includes('Bash(git -C contracts grep*)'));
    rmSync(path.join(dir, '.gitmodules'));
    assert.ok(!allowOf(dir).some((a) => a.startsWith('Bash(git -C ')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the contracts-jump module is off by default; turned on, it renders its skill and its AGENTS.md line and verify passes', () => {
  const def = bootstrapRepo();
  const on = bootstrapRepo((p) => { p.modules['contracts-jump'] = true; return p; });
  try {
    assert.equal(existsSync(path.join(def.repo, '.claude/skills/contracts-jump/SKILL.md')), false);
    assert.ok(!readF(def.repo, 'AGENTS.md').includes('/contracts-jump'));
    const u = node('render.mjs', ['.', '--unused', '--json'], def.repo);
    assert.equal(u.status, 0, u.stderr);
    const item = JSON.parse(u.stdout).find((i) => i.group === 'module' && i.key === 'contracts-jump');
    assert.ok(item, 'listed as an unused module');
    assert.equal(item.turnOn, 'modules["contracts-jump"] = true');

    const skill = readF(on.repo, '.claude/skills/contracts-jump/SKILL.md');
    assert.doesNotMatch(skill, /@@/);
    assert.match(skill, /^name: contracts-jump$/m);
    assert.match(skill, /origin\/develop/, 'the base branch of the example answers is rendered');
    assert.ok(readF(on.repo, 'AGENTS.md').includes('- `/contracts-jump` holds the rules of a contracts jump plan.'));
    const v = node('verify.mjs', ['.', '--registry', path.join(on.dir, 'none.json'), '--json'], on.repo);
    assert.deepEqual(JSON.parse(v.stdout).failed, [], v.stdout);

    assert.equal(render.moduleOn({ modules: {} }, 'contracts-jump'), false);
    assert.equal(render.moduleOn({ modules: { 'contracts-jump': true } }, 'contracts-jump'), true);
    assert.equal(render.moduleOn({ modules: {} }, 'codex'), true);
    assert.deepEqual(render.DEFAULT_OFF, ['contracts-jump']);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(on.dir, { recursive: true, force: true });
  }
});

test('the step gate reads the worktree the commit runs in, and blocks a commit whose folder it cannot tell', () => {
  const { dir, repo } = bootstrapRepo();
  const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...a], { cwd, stdio: 'pipe' });
  const wt = path.join(dir, 'wt'), wt2 = path.join(dir, 'wt2');
  const other = path.join(dir, 'other repo'), other2 = path.join(dir, 'other2'), qa = path.join(dir, 'QA-tool');
  try {
    g(repo, 'add', '-A');
    g(repo, 'commit', '-qm', 'init');
    g(repo, 'worktree', 'add', '-q', '-b', 'auto/x', wt);
    g(repo, 'worktree', 'add', '-q', '-b', 'feat/y', wt2);
    for (const r of [other, other2, qa]) { mkdirSync(r); g(r, 'init', '-q', '-b', 'main'); }
    for (const r of [wt, wt2, other, other2, qa]) {
      writeFileSync(path.join(r, 'feature.js'), 'export const x = 1;\n');
      g(r, 'add', 'feature.js');
    }
    const script = path.join(repo, '.claude/scripts/workflow-guard.sh');
    const guard = (command, cwd, jsonCwd, env) => spawnSync('bash', [script], {
      cwd, encoding: 'utf8', env: { ...process.env, ...(env || {}) },
      input: JSON.stringify({ tool_input: { command }, ...(jsonCwd ? { cwd: jsonCwd } : {}) }),
    });
    const blocked = (r, re = /BLOCKED/) => { assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, re); };
    // a cd into the auto/* worktree reads that worktree (before: the hook's folder, main → blocked)
    assert.equal(guard(`cd ${wt} && git commit -m "feat: x"`, repo).status, 0);
    // a -C into a linked worktree of the same repo is checked (before: taken for another repo → passed)
    blocked(guard(`git -C ${wt2} commit -m "feat: x"`, repo));
    // a plain commit in a linked worktree, with the main checkout's guard
    blocked(guard('git commit -m "feat: x"', wt2));
    assert.equal(guard('git commit -m "feat: x"', wt).status, 0);
    // the folder of the hook input wins over the hook process's own folder
    assert.equal(guard('git commit -m "feat: x"', repo, wt).status, 0);
    blocked(guard('git commit -m "feat: x"', repo, wt2));
    // another repo still passes, also through cd with a quoted path that has a space
    assert.equal(guard(`cd "${other}" && git commit -m x`, repo).status, 0);
    // shell order: two relative cd's, two -C's
    assert.equal(guard(`cd ${dir} && cd wt && git commit -m x`, repo).status, 0);
    blocked(guard(`git -C ${dir} -C wt2 commit -m x`, repo));
    // a separator inside quotes does not split the command
    blocked(guard(`git commit -m "a; cd ${wt}"`, wt2));
    // a folder the guard cannot read is blocked, never let through by the auto/* exemption of the folder it runs in
    blocked(guard('cd $WT && git commit -m x', wt), /cannot tell which worktree/);
    // two commits in two folders in one command
    blocked(guard(`cd ${wt} && git commit -m a; cd ${wt2} && git commit -m b`, repo), /cannot tell which worktree/);
    // a cd inside a subshell or a backtick ends with it: the commit runs in the folder before it
    blocked(guard(`(cd ${wt} && git status); git commit -m x`, repo));
    blocked(guard(`echo \`cd ${wt}\`; git commit -m x`, repo));
    assert.equal(guard(`cd ${wt} && (cd ${wt2}) && git commit -m x`, repo).status, 0);
    // pushd and popd: the guard cannot tell the folder
    blocked(guard(`pushd ${wt} && git commit -m x`, repo), /cannot tell which worktree/);
    // an escaped quote outside quotes opens no quoted text, so the commit after it is seen (here: in the feat/y worktree)
    blocked(guard("echo \\' ; git commit -m x ; echo \\'", wt2));
    blocked(guard('echo \\" ; git commit -m x ; echo \\"', wt2));
    // a folder that does not exist, ~- and a symlink with .. are never taken for the folder of the hook (auto/x here)
    blocked(guard(`cd ${repo}; cd /nope-cj-test; git commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard('cd ~- && git commit -m x', wt), /cannot tell which worktree/);
    symlinkSync(path.join(repo, '.claude'), path.join(wt, 'lnk'));
    blocked(guard('git -C lnk/.. commit -m x', wt));
    // a real folder that is no git repo is never checked against the folder of the hook
    blocked(guard(`git -C ${dir} commit -m x`, wt), /not a worktree of a git repo/);
    // --git-dir, --work-tree and GIT_DIR-style variables move the commit: the folder is unknown
    blocked(guard(`git --git-dir=${repo}/.git --work-tree=${repo} commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard(`GIT_DIR=${repo}/.git GIT_WORK_TREE=${repo} git commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard(`export GIT_WORK_TREE=${repo}; git commit -m x`, wt), /cannot tell which worktree/);
    // a cd that may not run makes the folder unknown: after a keyword, after ||, or after && with a ; before the commit
    blocked(guard(`if false; then cd ${wt}; fi; git commit -m x`, wt2), /cannot tell which worktree/);
    blocked(guard(`true || cd ${wt} && git commit -m x`, wt2), /cannot tell which worktree/);
    blocked(guard(`false && cd ${wt}; git commit -m x`, wt2), /cannot tell which worktree/);
    assert.equal(guard(`git status && cd ${wt} && git commit -m x`, wt2).status, 0, 'a cd in the && chain of the commit counts');
    // a cd in a pipeline part or a background part runs in a subshell: the folder does not move
    blocked(guard(`cd ${wt} | cat; git commit -m x`, repo));
    blocked(guard(`cd ${wt} & git commit -m x`, repo));
    // a cd after a background part runs in this shell; a redirection with & is no background part
    blocked(guard(`true & cd ${wt2} && git commit -m x`, wt, wt));
    blocked(guard(`cd ${wt2} >/dev/null 2>&1 && git commit -m x`, wt, wt), /cannot tell which worktree/);
    // a cd or a commit after a shell word (then, do, !) runs in this shell too
    blocked(guard(`if true; then cd ${wt2}; fi; git commit -m x`, wt, wt));
    blocked(guard('if true; then git commit -m x; fi', wt2, wt2));
    blocked(guard(`sudo cd ${wt2}; git commit -m x`, wt, wt), /cannot tell which worktree/);
    // a nested commit runs in the hook input's folder; one that can move the folder is blocked
    assert.equal(guard('bash -c "git commit -m x"', repo, wt).status, 0);
    blocked(guard('bash -c "git commit -m x"', repo, wt2));
    blocked(guard(`bash -c "git -C ${wt2} commit -m x"`, wt, wt), /cannot tell which worktree/);
    blocked(guard(`bash -c "cd ${wt2} && git commit -m x"`, wt, wt), /cannot tell which worktree/);
    // heredoc text is data: a "git commit" in a note or a script body is no commit (here in the feat/y worktree)
    assert.equal(guard("cat > notes.md <<'EOF'\nRun git commit -m x after the review.\nEOF", wt2, wt2).status, 0);
    assert.equal(guard("python3 - <<'PY'\nprint(\"don't git commit yet\")\nPY\necho done", wt2, wt2).status, 0);
    assert.equal(guard('cat <<-END > a.txt\n\tgit commit -m x\n\tEND', wt2, wt2).status, 0);
    // a commit after the end word, on the heredoc line, or in text that a shell runs is still a commit
    blocked(guard("cat > notes.md <<'EOF'\nit's text\nEOF\ngit commit -m x", wt2, wt2));
    blocked(guard("git commit -F - <<'EOF'\nfeat: x\nEOF", wt2, wt2));
    blocked(guard('bash <<EOF\ngit commit -m x\nEOF', wt2, wt2));
    blocked(guard('cat <<EOF | sh\ngit commit -m x\nEOF', wt2, wt2));
    // a heredoc in another folder does not hide the cd before it
    assert.equal(guard(`cd ${wt}\ncat > n.md <<EOF\nx\nEOF\ngit commit -m x`, repo).status, 0);
    // a ~ folder of -C is HOME
    assert.equal(guard('git -C ~/other2 commit -m x', repo, null, { HOME: dir }).status, 0);
    // a folder name with a Q resolves to that folder (another repo here)
    assert.equal(guard('cd QA-tool && git commit -m x', dir, dir).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--max-rounds: the auto-validate skill takes 1-4 rounds, default 4, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const v = skillOf(r, 'skill-auto-validate-plan');
      for (const want of ['argument-hint: "[plan file] [--max-rounds <1-4>]"', '--max-rounds <value> is not 1-4 — using 4',
        '`k` = 1 … `<max>`', 'Never run more than `<max>` rounds. Never run a fifth round.', 'Max 4 rounds (`--max-rounds` sets fewer)'])
        assert.ok(v.includes(want), `${r}: ${want}`);
      assert.ok(!v.includes('`k` < 4'), r);
      assert.ok(!v.includes('`k` = 4'), r);
      assert.ok(readF(r, 'AGENTS.md').includes('or `--max-rounds <1-4>`'), r);
    }
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(noCodex.dir, { recursive: true, force: true });
  }
});

// ---- template updates from an upgraded repo: lanes fields, changelog lists, hook type check, run-skill lock ----

test('layout.lanes fills the plan-lanes lists and label patterns; empty lists keep the defaults', () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => {
    p.layout.lanes = { scopeSections: ['Fixtures and page objects', 'Steps'], skipSections: ['Context', 'Expected results'],
      ignorePatterns: ['^src/gen/'], labelPatterns: ['^(src/[^/]+)/'] };
    return p;
  });
  try {
    const d = readF(def.repo, '.claude/scripts/plan-lanes.mjs');
    assert.ok(d.includes("const SCOPE_SECTIONS = ['implementation steps', 'steps'];"));
    assert.ok(d.includes("const SKIP_SECTIONS = ['context', 'reference implementation', 'out of scope', 'follow-ups', 'how to verify', 'open questions'];"));
    assert.ok(d.includes('const IGNORE_PATTERNS = [/(^|\\/)(dist|build|coverage|node_modules|\\.build)\\//];'));
    assert.ok(d.includes('const LABEL_PATTERNS = [/^((?:apps|packages|services|libs|native|src\\/domains|src\\/modules)\\/[^/]+)/, /^([^/]+)\\//];'));
    const o = readF(own.repo, '.claude/scripts/plan-lanes.mjs');
    assert.ok(o.includes("const SCOPE_SECTIONS = ['fixtures and page objects', 'steps'];"));
    assert.ok(o.includes("const SKIP_SECTIONS = ['context', 'expected results'];"));
    assert.ok(o.includes('const IGNORE_PATTERNS = [/^src\\/gen\\//];'));
    assert.ok(o.includes('const LABEL_PATTERNS = [/^(src\\/[^/]+)\\//];'));
    // the lists work: an ignored path is no footprint, the label is the capture group, a skipped section names no file
    const text = '# Plan: ana\n\n## Context\n\nReads `src/billing/read-only.ts`.\n\n## Fixtures and page objects\n\n1. Change `src/orders/a.ts`, `src/orders/b.ts` and `src/gen/types.ts`.\n';
    for (const c of [def, own]) writePlans(c.repo, { ana: text });
    const run = (c) => {
      const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout).plans.find((p) => p.slug === 'ana');
    };
    const ana = run(own);
    assert.deepEqual(ana.hardFiles, ['src/orders/a.ts', 'src/orders/b.ts']);
    assert.deepEqual(ana.areas, ['src/orders']);
    // the default: no scope heading matches, so the whole plan minus "Context" counts; the label is the top folder
    const dana = run(def);
    assert.ok(dana.hardFiles.includes('src/gen/types.ts'));
    assert.deepEqual(dana.areas, ['src']);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

test('render rejects bad layout.lanes, changelog, planSections and reposUnderTest values', () => {
  const bad = [
    [(p) => { p.layout.lanes = { ignorePatterns: ['(['] }; }, /layout\.lanes\.ignorePatterns: "\(\[" is not a valid regular expression/],
    [(p) => { p.layout.lanes = { labelPatterns: ['^src/'] }; }, /labelPatterns: "\^src\/" needs a capture group/],
    [(p) => { p.layout.lanes = { scopes: [] }; }, /layout\.lanes\.scopes is unknown/],
    [(p) => { p.changelog.extraLists = ['summary']; }, /changelog\.extraLists must be a list of field names/],
    [(p) => { p.changelog.noEntry = 'none'; }, /changelog\.noEntry must be one of label, body/],
    [(p) => { p.changelog.noEntry = 'body'; }, /changelog\.noEntry "body" needs changelog\.validateCmd/],
    [(p) => { p.rules.planSections = { wiring: 'No' }; }, /rules\.planSections\.wiring must be true or false/],
    [(p) => { p.pipeline.reposUnderTest = [{ name: 'Web app' }]; }, /pipeline\.reposUnderTest\[0\] needs "name" and "path"/],
    [(p) => { p.pipeline.reposUnderTest = [{ name: 'Web app', path: '../web', branchEnv: 'web-branch' }]; }, /branchEnv must be an env variable name/],
    [(p) => { p.stack.postEditLint.typecheck = 'tsc && echo ok'; }, /has a shell operator/],
  ];
  for (const [edit, want] of bad) {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    edit(p);
    assert.ok(render.checkParams(p).some((e) => want.test(e)), `${want}: ${render.checkParams(p).join('; ')}`);
  }
  assert.deepEqual(render.checkParams(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), []);
  const body = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  body.changelog.noEntry = 'body';
  body.changelog.validateCmd = 'pnpm changelog:validate';
  assert.deepEqual(render.checkParams(body), []);
});

test('changelog.extraLists: the validator reads YAML lists of texts and maps, and a list field that is not a list is an error', async () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => { p.changelog.extraLists = ['specs', 'defects']; return p; });
  try {
    assert.ok(readF(def.repo, '.claude/scripts/changelog-validate.mjs').includes('const EXTRA_LISTS = [];'));
    const v = await import(path.join(own.repo, '.claude/scripts/changelog-validate.mjs'));
    const src = ['kind: added', 'audience: internal', 'scope: orders', 'summary: Ana can export orders.', 'internal: |', '  The export endpoint.',
      'specs:', '  - specs/orders.md', '  # a comment', '  - specs/export.md', 'defects:', '  - repo: web', '    issue: 12', '  - repo: api', '    issue: 7', ''].join('\n');
    const e = v.parseEntry(src);
    assert.equal(e.error, undefined, e.error);
    assert.deepEqual(e.value.specs, ['specs/orders.md', 'specs/export.md']);
    assert.deepEqual(e.value.defects, [{ repo: 'web', issue: 12 }, { repo: 'api', issue: 7 }]);
    assert.equal(e.value.internal, 'The export endpoint.\n');
    assert.deepEqual(v.checkEntry(e.value, 'a.yaml'), []);
    // a list field written as one text is not a list
    const flat = v.parseEntry(src.replace('specs:\n  - specs/orders.md\n  # a comment\n  - specs/export.md', 'specs: specs/orders.md'));
    assert.match(v.checkEntry(flat.value, 'a.yaml').join('\n'), /"specs" must be a list of "- item" lines/);
    // comment and blank lines inside a map item are skipped; a key may have digits
    const commented = v.parseEntry('defects:\n  - repo: api\n    # the server\n\n    branch: main\n    v2: x\n  - repo: web\n');
    assert.equal(commented.error, undefined, commented.error);
    assert.deepEqual(commented.value.defects, [{ repo: 'api', branch: 'main', v2: 'x' }, { repo: 'web' }]);
    // an empty list: `[]`, or the field with no lines under it
    assert.deepEqual(v.parseEntry('specs: []\n').value.specs, []);
    assert.deepEqual(v.parseEntry('specs:\ninternal: x\n').value.specs, []);
    assert.deepEqual(v.parseEntry('specs:\n').value.specs, []);
    assert.deepEqual(v.checkEntry(v.parseEntry(src.replace('specs:\n  - specs/orders.md\n  # a comment\n  - specs/export.md', 'specs: []')).value, 'a.yaml'), []);
    // a nested value in an item is an error, not a flat value
    assert.match(v.parseEntry('defects:\n  - repo: api\n    links:\n      - a\n').error, /"links" in an item of "defects:" has a nested value/);
    assert.match(v.parseEntry('defects:\n  - repo:\n      name: api\n').error, /"repo" in an item of "defects:" has a nested value/);
    // a bad line in a map item is a parse error
    assert.match(v.parseEntry('defects:\n  - repo: web\n    not a pair\n').error, /expected "key: value" in an item of "defects:"/);
    // without the setting, the field is unknown
    const d = await import(path.join(def.repo, '.claude/scripts/changelog-validate.mjs'));
    assert.match(d.checkEntry(d.parseEntry(src).value, 'a.yaml').join('\n'), /unknown field "specs"/);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

test('plan-lanes counts the older -codex-<n> report name as a Codex round', () => {
  const c = bootstrapRepo();
  try {
    const out = JSON.parse(lanesWith(c, { 'ana-plan': 'Ana plan' }, ['ana-plan-validation-claude-1.md', 'ana-plan-codex-1.md', 'ana-plan-codex-2.md']));
    assert.deepEqual(out.plans.find((p) => p.slug === 'ana-plan').validation, { claude: 1, codex: 2, rounds: 2 });
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('the core scripts and the changelog validator import process and console explicitly', () => {
  const c = bootstrapRepo();
  try {
    for (const [f, names] of [['plan-lanes.mjs', ['process', 'console']], ['run-usage.mjs', ['process', 'console']],
      ['run-usage.selftest.mjs', ['process']], ['changelog-validate.mjs', ['process', 'console']], ['vscode-session-copy.mjs', ['process', 'console']],
      ['suite-mark.mjs', ['process', 'console']], ['suite-mark.selftest.mjs', ['process']],
      ['check-slot.mjs', ['process', 'console']], ['check-slot.selftest.mjs', ['process']],
      ['lane-check.mjs', ['process', 'console']], ['lane-check.selftest.mjs', ['process']]]) {
      const t = readF(c.repo, `.claude/scripts/${f}`);
      for (const n of names) assert.ok(t.includes(`import ${n} from 'node:${n}';`), `${f}: ${n}`);
    }
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('post-edit-lint runs stack.postEditLint.typecheck after an edit; empty keeps the hook without a type check', () => {
  const tc = bootstrapRepo((p) => { p.stack.postEditLint = { fix: '', format: '', typecheck: 'node check-types.mjs', extensions: ['ts'] }; return p; });
  const none = bootstrapRepo((p) => { p.stack.postEditLint = { fix: '', format: '', extensions: ['ts'] }; return p; });
  try {
    assert.match(readF(none.repo, '.claude/scripts/post-edit-lint.sh'), /^TYPECHECK_CMD=""$/m);
    assert.match(readF(tc.repo, '.claude/scripts/post-edit-lint.sh'), /^TYPECHECK_CMD="node check-types.mjs"$/m);
    const hook = (c) => {
      mkdirSync(path.join(c.repo, 'src'), { recursive: true });
      writeFileSync(path.join(c.repo, 'src/a.ts'), 'export const a = 1;\n');
      return spawnSync('bash', ['.claude/scripts/post-edit-lint.sh'], { cwd: c.repo, encoding: 'utf8',
        input: JSON.stringify({ tool_input: { file_path: path.join(c.repo, 'src/a.ts') } }) });
    };
    writeFileSync(path.join(tc.repo, 'check-types.mjs'), "console.error('src/a.ts(1,1): type error TS0000'); process.exit(1);\n");
    const fail = hook(tc);
    assert.equal(fail.status, 2, fail.stderr);
    assert.match(fail.stderr, /The type check found errors/);
    assert.match(fail.stderr, /type error TS0000/);
    writeFileSync(path.join(tc.repo, 'check-types.mjs'), 'process.exit(0);\n');
    assert.equal(hook(tc).status, 0);
    // no lint, format or type check command: the hook stops at once
    const off = hook(none);
    assert.equal(off.status, 0, off.stderr);
    assert.equal(off.stderr, '');
  } finally {
    rmSync(tc.dir, { recursive: true, force: true });
    rmSync(none.dir, { recursive: true, force: true });
  }
});

test('run-skill.sh warns when the repo is not trusted, and runs either way', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const bin = path.join(c.dir, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho "fake claude $2"\necho "args: $*"\n', { mode: 0o755 });
    writeFileSync(path.join(c.repo, '.plans/ana-plan.md'), '# Plan: Ana\n');
    const env = { ...process.env, HOME: c.dir, PATH: `${bin}:${process.env.PATH}` };
    const run = () => spawnSync('bash', ['.claude/scripts/run-skill.sh', 'skill-2-implement', '.plans/ana-plan.md'], { cwd: c.repo, encoding: 'utf8', env });
    assert.ok(!readF(c.repo, '.claude/scripts/run-skill.sh').includes('.auto-run.lock'), 'no lock check: no template writes the lock');
    const ran = run();
    assert.equal(ran.status, 0, ran.stderr);
    assert.match(ran.stdout, /fake claude \/skill-2-implement \.plans\/ana-plan\.md/);
    // the deny rules of settings.json go along as --disallowedTools, before --allowedTools
    const args = ran.stdout.split('\n').find((l) => l.startsWith('args: ')) || '';
    const d = args.indexOf('--disallowedTools'), dr = args.indexOf('Bash(git reset --hard*)');
    assert.ok(d > 0 && d < dr && dr < args.indexOf('--allowedTools'), args);
    assert.match(ran.stderr, /WARNING: .* is not trusted in ~\/\.claude\.json/);
    // the script names the repo by its physical path (macOS: /private/var, not /var)
    writeFileSync(path.join(c.dir, '.claude.json'), JSON.stringify({ projects: { [realpathSync(c.repo)]: { hasTrustDialogAccepted: true } } }));
    const trusted = run();
    assert.equal(trusted.status, 0, trusted.stderr);
    assert.doesNotMatch(trusted.stderr, /not trusted/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('auto-pipeline.sh: --trust-worktree skips the trust question, and --status without plan-lanes reads landed runs from origin/<base>', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const src = readF(c.repo, '.claude/scripts/auto-pipeline.sh');
    assert.match(src, /--trust-worktree\) TRUST_WT="yes" ;;/);
    assert.match(src, /if \[ "\$TRUST_WT" = "ask" \]; then\n  if \[ -t 0 \]; then/);
    assert.match(src, /^#   --trust-worktree /m);
    // the usage text covers the whole header, also the new line
    const usage = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--help'], { cwd: c.repo, encoding: 'utf8' });
    assert.match(usage.stdout, /--trust-worktree  mark each new worktree trusted/);
    assert.match(usage.stdout, /A failure stops the launch/);
    // --status: plan-lanes gives nothing, ana-run landed on origin/develop, bea-run did not
    const git = (...a) => execFileSync('git', a, { cwd: c.repo, encoding: 'utf8' });
    mkdirSync(path.join(c.repo, '.plans/done'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/done/ana-run.md'), '# Plan: Ana\n');
    git('add', '.plans/done/ana-run.md');
    git('-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'docs: ana-run done');
    git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    const hash = git('rev-parse', '--short', 'HEAD').trim();
    mkdirSync(path.join(c.repo, '.plans/auto-runs'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/auto-runs/ana-run.md'), '# Auto-pipeline run: ana-run\n\n## Status: PR OPEN — https://example.test/pr/1\n');
    writeFileSync(path.join(c.repo, '.plans/auto-runs/bea-run.md'), '# Auto-pipeline run: bea-run\n\n## Status: BLOCKED — tests\n');
    rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
    const st = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.match(st.stdout, /State from the reports and origin\/develop/);
    assert.match(st.stdout, new RegExp(`ana-run +landed in ${hash}\\n`));
    assert.match(st.stdout, /bea-run +BLOCKED — tests/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('planSections switches, the Test data rule once, the no-entry form and reposUnderTest render; defaults keep today\'s text', () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => {
    p.rules.planSections = { reference: false, wiring: false, migrations: false, endpointAccess: false };
    p.rules.hard.push({ title: 'Test data', rule: 'Tests make their own data in the test tenants only.' });
    p.changelog.noEntry = 'body';
    p.changelog.validateCmd = 'pnpm changelog:validate';
    p.pipeline.reposUnderTest = [{ name: 'Web app', path: '~/code/acme-web', branchEnv: 'WEB_BRANCH' }, { name: 'API', path: '../acme-api', branch: 'develop' }];
    return p;
  });
  try {
    // plan sections: on by default, off with false (plan template, self-check, both validators)
    const dv = readF(def.repo, '.claude/agents/plan-validator.md'), ov = readF(own.repo, '.claude/agents/plan-validator.md');
    const dc = readF(def.repo, '.codex/skills/validate-plan/SKILL.md'), oc = readF(own.repo, '.codex/skills/validate-plan/SKILL.md');
    const dp = skillOf(def.repo, 'skill-1-plan'), op = skillOf(own.repo, 'skill-1-plan');
    for (const t of [dv, dc]) for (const want of ['**Reference implementation:**', 'Wiring & registration', '**Schema:**', 'an Endpoint access row']) assert.ok(t.includes(want), want);
    for (const t of [ov, oc]) for (const bad of ['Reference implementation', 'Wiring & registration', '**Schema:**', 'Migrations section', 'Endpoint access']) assert.ok(!t.includes(bad), bad);
    assert.ok(ov.includes('Hard rules, Contracts, Affected files, Breaking changes,'));
    assert.ok(oc.includes('- **Signatures:** each call has the right argument count'));
    for (const h of ['## Reference implementation', '## Wiring & registration', '## Migrations', '## Endpoint access', '## Step 1.25']) {
      assert.ok(dp.includes(h), h);
      assert.ok(!op.includes(h), h);
    }
    assert.ok(dp.includes('fail only at run time. Write the result in **Wiring & registration**.'));
    assert.ok(op.includes('fail only at run time.\n'));
    // the Test data rule: printed once, from the hard rule
    const da = readF(def.repo, 'AGENTS.md'), oa = readF(own.repo, 'AGENTS.md');
    assert.equal((da.match(/^- \*\*Test data\.\*\*/gm) || []).length, 1);
    assert.equal((oa.match(/^- \*\*Test data\.\*\*/gm) || []).length, 1);
    assert.ok(oa.includes('- **Test data.** Tests make their own data in the test tenants only.'));
    // the no-entry form: the label by default, the PR body line with noEntry "body"
    assert.ok(da.includes('Every PR adds one, or carries the `no-changelog` label.'));
    assert.ok(oa.includes('Every PR adds one, or says `Changelog: none — <reason>` in the PR body.'));
    for (const f of ['changelog.d/AGENTS.md', '.claude/skills/changelog-entry/SKILL.md', '.claude/skills/skill-5-ship/SKILL.md']) {
      assert.ok(readF(def.repo, f).includes('no-changelog'), f);
      const t = readF(own.repo, f);
      assert.ok(t.includes('`Changelog: none — <reason>`'), f);
      assert.ok(!t.includes('no-changelog'), f);
    }
    // repos under test: a Versions header in skill-4-verify and read-only allow rules
    const dvf = skillOf(def.repo, 'skill-4-verify'), ovf = skillOf(own.repo, 'skill-4-verify');
    assert.ok(!dvf.includes('**Versions**'));
    assert.ok(ovf.includes('> **Versions**: Web app `<branch>` `<hash>` + <n> uncommitted files; API `<branch>` `<hash>` + <n> uncommitted files.'));
    for (const cmd of ['git -C ~/code/acme-web branch --show-current', 'git -C ~/code/acme-web rev-parse --short HEAD', 'git -C ../acme-api status --short']) assert.ok(ovf.includes(cmd), cmd);
    assert.ok(ovf.includes('Web app (`~/code/acme-web`): the branch in `WEB_BRANCH` of `.env`'));
    assert.ok(ovf.includes('API (`../acme-api`): expected branch `develop`'));
    const allow = JSON.parse(readF(own.repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes('Bash(git -C ~/code/acme-web status --short)'));
    assert.ok(readF(own.repo, '.claude/scripts/auto-pipeline.sh').includes('"Bash(git -C $HOME/code/acme-web status --short)"'));
    // skill-3-test sorts each failure by layer, with a regression rule
    const t3 = skillOf(def.repo, 'skill-3-test');
    for (const want of ['### Sort each failure by layer', '| Test data |', '| Frontend |', '| Backend |', '| Environment |', 'is a regression from this change until you show otherwise', '**Failures by layer:**']) assert.ok(t3.includes(want), want);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// owner values: a part that needs a value the answers lack stays off in an upgrade
// ---------------------------------------------------------------------------

const ANSWERS = '.claude/bootstrap.json';
const readAnswers = (repo) => JSON.parse(readFileSync(path.join(repo, ANSWERS), 'utf8'));
const changeAnswers = (repo, fn) => {
  const p = readAnswers(repo);
  fn(p);
  writeFileSync(path.join(repo, ANSWERS), JSON.stringify(p, null, 2) + '\n');
};
const statusOf = (repo) => {
  const r = node('render.mjs', ['.', '--status'], repo);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const setValue = (repo, ...pairs) => node('render.mjs', ['.', ...pairs.flatMap((p) => ['--set', p])], repo);
const noEntryBody = (p) => { p.changelog.noEntry = 'body'; delete p.changelog.validateCmd; };
const reviewGate = (p) => {
  p.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' };
  p.git.staging = '';
  delete p.project.remote;
};
// a repo set up with the example answers, then given answers with a missing owner value and upgraded
function pendingRepo(edit) {
  const r = bootstrapRepo();
  changeAnswers(r.repo, edit);
  const a = node('render.mjs', ['.', '--upgrade', '--stage', r.stage, '--apply', 'all'], r.repo);
  assert.equal(a.status, 0, a.stderr);
  return r;
}

test('ownerValues and partsOff: a missing owner value turns its part off in a copy, and checkParams keeps its errors', () => {
  const example = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  assert.deepEqual(render.ownerValues(example), []);
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  noEntryBody(p);
  const copy = structuredClone(p);
  assert.deepEqual(render.ownerValues(p).map((v) => v.key), ['changelog.validateCmd']);
  for (const f of ['part', 'question', 'example']) assert.ok(render.ownerValues(p)[0][f], f);
  assert.deepEqual(render.checkParams(render.partsOff(p)), []);
  assert.equal(render.partsOff(p).changelog.noEntry, 'label');
  assert.deepEqual(p, copy, 'partsOff does not change its input');
  assert.ok(render.checkParams(p).some((e) => e.startsWith('changelog.noEntry "body" needs changelog.validateCmd')));

  const g = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  reviewGate(g);
  assert.deepEqual(render.ownerValues(g).map((v) => v.key), ['git.staging', 'project.remote']);
  assert.equal(render.partsOff(g).git.tickets.board.reviewStatus, undefined);
  assert.deepEqual(render.checkParams(render.partsOff(g)), []);
  const errs = render.checkParams(g);
  assert.ok(errs.some((e) => /reviewStatus needs git\.staging/.test(e)) && errs.some((e) => /reviewStatus needs project\.remote/.test(e)));

  // a reviewStatus equal to status is not asked for: it stays the hard error
  const same = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  same.git.tickets.board = { owner: 'acme-co', number: 1, status: 'In review', reviewStatus: 'In review' };
  same.git.staging = '';
  assert.deepEqual(render.ownerValues(same), []);
  assert.ok(render.checkParams(render.partsOff(same)).some((e) => /must differ from "status"/.test(e)));

  // an empty reviewStatus is not asked for: only "must be a column name", no "needs …" error
  const empty = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  empty.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: '' };
  empty.git.staging = '';
  delete empty.project.remote;
  assert.deepEqual(render.ownerValues(empty), []);
  assert.deepEqual(render.checkParams(empty).filter((e) => /reviewStatus/.test(e)), ['git.tickets.board.reviewStatus must be a column name, for example "In review"']);

  assert.deepEqual(render.ownerValues(null), []);
  assert.deepEqual(render.ownerValues([]), []);
  assert.equal(render.partsOff(null), null);
  assert.deepEqual(render.partsOff([1]), [1]);

  // every owner value key refuses a quote and a shell operator in checkParams()
  const all = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  all.changelog.noEntry = 'body';
  all.changelog.validateCmd = 'pnpm changelog:validate';
  all.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' };
  all.git.staging = 'staging';
  all.project.remote = 'acme-co/acme-api';
  assert.deepEqual(render.checkParams(all), []);
  for (const e of render.OWNER_VALUES) {
    assert.ok(e.asked(all), e.key);
    for (const bad of ["x'y", 'x;y']) {
      const q = structuredClone(all);
      const ks = e.key.split('.');
      ks.slice(0, -1).reduce((o, k) => o[k], q)[ks.at(-1)] = bad;
      assert.ok(render.checkParams(q).length > 0, `${e.key}=${bad}`);
    }
  }
});

test('the upgrade modes render with a missing owner value; a fresh render still stops', () => {
  const { dir, repo, stage } = bootstrapRepo();
  const fresh = bootstrapRepo();
  try {
    changeAnswers(repo, noEntryBody);
    const plain = node('render.mjs', ['.', '--stage', stage], repo);
    assert.equal(plain.status, 1);
    assert.match(plain.stderr, /needs changelog\.validateCmd/);

    const up = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    assert.equal(up.status, 0, up.stderr);
    const out = JSON.parse(up.stdout);
    assert.equal(out.pending[0].key, 'changelog.validateCmd');
    const agents = readFileSync(path.join(stage, 'AGENTS.md'), 'utf8');
    assert.ok(agents.includes('carries the `no-changelog` label'));
    assert.ok(!agents.includes('Changelog: none'));
    const text = node('render.mjs', ['.', '--upgrade', '--stage', stage], repo);
    assert.match(text.stdout, /^owner value missing: changelog\.validateCmd: .*--set 'changelog\.validateCmd=<value>'\)$/m);

    const ap = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--apply', 'all'], repo);
    assert.equal(ap.status, 0, ap.stderr);
    const a = readAnswers(repo);
    assert.equal(a.changelog.noEntry, 'body');
    assert.equal(a.changelog.validateCmd, undefined);
    assert.match(a.renderHash, /^[0-9a-f]{16}$/);
    const st = statusOf(repo);
    assert.deepEqual(st.pending, ['changelog.validateCmd']);
    assert.equal(st.hash, st.saved);
    const rh = node('render.mjs', ['.', '--rehash'], repo);
    assert.equal(rh.status, 0, rh.stderr);
    assert.equal(readAnswers(repo).changelog.noEntry, 'body');

    // a first render with no --apply records firstPlanTs and no hash
    changeAnswers(fresh.repo, (p) => { delete p.renderHash; delete p.firstPlanTs; });
    const fr = node('render.mjs', ['.', '--stage', fresh.stage], fresh.repo);
    assert.equal(fr.status, 0, fr.stderr);
    const fa = readAnswers(fresh.repo);
    assert.match(fa.firstPlanTs, /^\d{8}-\d{6}$/);
    assert.equal(fa.renderHash, undefined);
    assert.equal(statusOf(fresh.repo).saved, null);
    assert.deepEqual(statusOf(fresh.repo).pending, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(fresh.dir, { recursive: true, force: true });
  }
});

test('--set writes the value and the files it changes, and a retry finds them done', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  try {
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.set, ['changelog.validateCmd']);
    assert.ok(out.written.includes('AGENTS.md'), r.stdout);
    assert.deepEqual(out.mergeByHand, []);
    assert.ok(readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('says `Changelog: none — <reason>` in the PR body'));
    assert.ok(out.orphans.includes('.claude/scripts/changelog-validate.mjs'));
    assert.ok(existsSync(path.join(repo, '.claude/scripts/changelog-validate.mjs')), 'an orphan is never deleted');
    assert.equal(out.rehash, false);
    assert.equal(out.outdated, false);
    assert.equal(out.before, null);
    const a = readAnswers(repo);
    assert.equal(a.changelog.validateCmd, 'pnpm changelog:validate');
    assert.equal(a.changelog.noEntry, 'body');
    let st = statusOf(repo);
    assert.deepEqual(st.pending, []);
    assert.equal(st.hash, st.saved);

    // a retry after a stop: every file is done, and the hash stays current
    const again = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(again.written, []);
    assert.ok(again.done.includes('AGENTS.md'));
    assert.equal(again.outdated, false);
    st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--set with a new value for a key that has one writes the files from the old value and keeps the hash current', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const gate = path.join(repo, '.github/workflows/changelog-gate.yml');
  try {
    assert.equal(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').status, 0);
    assert.ok(readFileSync(gate, 'utf8').includes('run: pnpm changelog:validate'));
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:check');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.written.includes('.github/workflows/changelog-gate.yml'), r.stdout);
    assert.deepEqual(out.mergeByHand, []);
    assert.equal(out.outdated, false);
    assert.equal(out.rehash, false);
    assert.ok(readFileSync(gate, 'utf8').includes('run: pnpm changelog:check'));
    const st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--set lists a file with owner text for a hand merge, and keeps the hash until --rehash', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const root = render.setStageRoot(repo);
  try {
    const f = path.join(repo, 'AGENTS.md');
    const owned = readFileSync(f, 'utf8') + '\nAna Example keeps this line.\n';
    writeFileSync(f, owned);
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.mergeByHand.includes('AGENTS.md'), r.stdout);
    assert.ok(!out.written.includes('AGENTS.md'));
    assert.equal(readFileSync(f, 'utf8'), owned, 'a file with owner text is not written');
    assert.equal(out.rehash, true);
    const before = readFileSync(path.join(out.before, 'AGENTS.md'), 'utf8'), after = readFileSync(path.join(out.after, 'AGENTS.md'), 'utf8');
    assert.notEqual(before, after);
    assert.equal(readAnswers(repo).changelog.validateCmd, 'pnpm changelog:validate');
    let st = statusOf(repo);
    assert.notEqual(st.hash, st.saved);
    // the hand merge: the new text plus the owner line, then --rehash
    writeFileSync(f, after + '\nAna Example keeps this line.\n');
    assert.equal(node('render.mjs', ['.', '--rehash'], repo).status, 0);
    st = statusOf(repo);
    assert.equal(st.hash, st.saved);
    // the stages live in one folder per repo, and the next --set clears it
    assert.equal(out.before, path.join(root, 'before'));
    assert.equal(out.after, path.join(root, 'after'));
    // a retry while AGENTS.md still has owner text: the same folder again, with no old file in it
    writeFileSync(path.join(root, 'old-file'), 'x');
    const retry = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(retry.mergeByHand, ['AGENTS.md']);
    assert.equal(retry.before, path.join(root, 'before'));
    assert.ok(!existsSync(path.join(root, 'old-file')), 'each --set clears the folder of the last one');
    // AGENTS.md now has the new text only: nothing to merge, and the folder is gone
    writeFileSync(f, after);
    const again = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(again.mergeByHand, []);
    assert.equal(again.before, null);
    assert.ok(!existsSync(root), 'a --set with no hand merge leaves no stage folder');
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--set refuses to write through a symlink: a repo file or the answers file', () => {
  const one = pendingRepo(noEntryBody), two = pendingRepo(noEntryBody);
  try {
    // AGENTS.md is a link to a file outside the repo
    const outside = path.join(one.dir, 'AGENTS-outside.md');
    writeFileSync(outside, readFileSync(path.join(one.repo, 'AGENTS.md')));
    rmSync(path.join(one.repo, 'AGENTS.md'));
    symlinkSync(outside, path.join(one.repo, 'AGENTS.md'));
    const target = readFileSync(outside), answers = readFileSync(path.join(one.repo, ANSWERS));
    const r = setValue(one.repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /symlink/);
    assert.ok(readFileSync(outside).equals(target));
    assert.ok(readFileSync(path.join(one.repo, ANSWERS)).equals(answers));

    // .claude/bootstrap.json is a link to a file outside the repo
    const outAnswers = path.join(two.dir, 'answers-outside.json');
    writeFileSync(outAnswers, readFileSync(path.join(two.repo, ANSWERS)));
    rmSync(path.join(two.repo, ANSWERS));
    symlinkSync(outAnswers, path.join(two.repo, ANSWERS));
    const t2 = readFileSync(outAnswers);
    const r2 = setValue(two.repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /symlink/);
    assert.ok(readFileSync(outAnswers).equals(t2));
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
    rmSync(two.dir, { recursive: true, force: true });
  }
});

test('--set with an old saved hash writes the files and keeps the hash (a template update is still open)', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  try {
    changeAnswers(repo, (p) => { p.renderHash = '0000000000000000'; });
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.written.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(readAnswers(repo).renderHash, '0000000000000000');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // an old hash and a hand merge: no --rehash (it would hide the open template update)
  const two = pendingRepo(noEntryBody);
  try {
    changeAnswers(two.repo, (p) => { p.renderHash = '0000000000000000'; });
    writeFileSync(path.join(two.repo, 'AGENTS.md'), readFileSync(path.join(two.repo, 'AGENTS.md'), 'utf8') + '\nAna Example keeps this line.\n');
    const out = JSON.parse(setValue(two.repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.ok(out.mergeByHand.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(out.rehash, false);
    assert.equal(readAnswers(two.repo).renderHash, '0000000000000000');
    rmSync(render.setStageRoot(two.repo), { recursive: true, force: true });
  } finally { rmSync(two.dir, { recursive: true, force: true }); }
});

test('--set refuses bad arguments, keys the answers do not ask for, and values checkParams refuses, with no write', () => {
  const ne = pendingRepo(noEntryBody), gate = pendingRepo(reviewGate);
  try {
    const bytes = (r) => readFileSync(path.join(r, ANSWERS));
    const refused = (r, pairs, msg) => {
      const was = bytes(r), agents = readFileSync(path.join(r, 'AGENTS.md'));
      const res = setValue(r, ...pairs);
      assert.equal(res.status, 1, pairs.join(' '));
      if (msg) assert.match(res.stderr, msg);
      assert.ok(bytes(r).equals(was), pairs.join(' '));
      assert.ok(readFileSync(path.join(r, 'AGENTS.md')).equals(agents), pairs.join(' '));
    };
    refused(ne.repo, ['changelog.validateCmd'], /<key>=<value>/);
    refused(ne.repo, ['changelog.validateCmd='], /empty/);
    refused(ne.repo, ['changelog.validateCmd=pnpm a', 'changelog.validateCmd=pnpm b'], /twice/);
    refused(ne.repo, ['git.staging=staging'], /not a value the upgrade asks for: git\.staging \(asked: changelog\.validateCmd\)/);
    refused(ne.repo, ['changelog.validateCmd=pnpm x; rm -rf y'], /shell operator, a quote/);
    refused(ne.repo, ["changelog.validateCmd=pnpm 'x'"], /shell operator, a quote/);
    refused(ne.repo, ['changelog.validateCmd=pnpm x\ncurl y'], /shell operator, a quote/);
    // an unquoted value with a space: the rest of the value is a second argument, not a shorter value
    {
      const was = bytes(ne.repo);
      const res = node('render.mjs', ['.', '--set', 'changelog.validateCmd=pnpm', 'changelog:validate'], ne.repo);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /unexpected argument "changelog:validate"/);
      assert.ok(bytes(ne.repo).equals(was));
    }
    refused(gate.repo, ["git.staging=st'a;ge"], /git\.staging is not a valid branch name/);
  } finally {
    rmSync(ne.dir, { recursive: true, force: true });
    rmSync(gate.dir, { recursive: true, force: true });
  }
});

test('--set turns the staging review gate on only when both of its values are set', () => {
  const { dir, repo } = pendingRepo(reviewGate);
  const skill = path.join(repo, '.claude/skills/staging-review/SKILL.md');
  try {
    assert.deepEqual(statusOf(repo).pending, ['git.staging', 'project.remote']);
    const one = setValue(repo, 'git.staging=staging');
    assert.equal(one.status, 0, one.stderr);
    assert.deepEqual(JSON.parse(one.stdout).pending, ['project.remote']);
    assert.ok(!existsSync(skill));
    const two = setValue(repo, 'project.remote=acme-co/acme-api');
    assert.equal(two.status, 0, two.stderr);
    const out = JSON.parse(two.stdout);
    assert.ok(out.written.includes('.claude/skills/staging-review/SKILL.md'), two.stdout);
    assert.deepEqual(out.pending, []);
    assert.ok(existsSync(skill));
    const st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify: a missing owner value is a tip, not a failed bootstrap-json check', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const ok = bootstrapRepo();
  try {
    const out = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(!out.failed.includes('bootstrap-json'), JSON.stringify(out.failed));
    const ov = out.results.find((x) => x.id === 'owner-values');
    assert.equal(ov.ok, false);
    assert.equal(ov.level, 'tip');
    assert.match(ov.detail, /changelog\.validateCmd/);
    const good = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(ok.dir, 'none.json'), '--json'], ok.repo).stdout);
    assert.equal(good.results.find((x) => x.id === 'owner-values').ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(ok.dir, { recursive: true, force: true });
  }
});

test('checkParams refuses a branch name that starts with "-", and --set writes nothing for one', () => {
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  p.git.staging = '-foo';
  p.pipeline = { ...p.pipeline, reposUnderTest: [{ path: '../acme-web', branch: '--upload-pack=x' }] };
  const errs = render.checkParams(p);
  assert.ok(errs.includes('git.staging is not a valid branch name'), errs.join('\n'));
  assert.ok(errs.includes('pipeline.reposUnderTest[0].branch is not a valid branch name'), errs.join('\n'));
  p.git.staging = 'staging/next';
  assert.ok(!render.checkParams(p).includes('git.staging is not a valid branch name'));

  const { dir, repo } = pendingRepo(reviewGate);
  try {
    const answers = readFileSync(path.join(repo, ANSWERS));
    const r = setValue(repo, 'git.staging=-foo');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /git\.staging is not a valid branch name/);
    assert.ok(readFileSync(path.join(repo, ANSWERS)).equals(answers));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- permission gaps: shared read rules, option deny rules, exact-path git -C rules, --chat-rules ----
// exit code of rule_matches (0 = a rule matches) for one command and a list of rules
const ruleMatch = (repo, cmd, rules) => pipelineBash(repo, ['rule_matches'],
  'R=(); while IFS= read -r l; do [ -n "$l" ] && R+=("$l"); done <<< "$RULES"; rule_matches "$CMD" ${R[@]+"${R[@]}"}',
  { CMD: cmd, RULES: rules.join('\n') }).status;
// a temp folder whose path passes the path filter of local_git_rules (os.tmpdir() may not)
const plainTmp = () => {
  const d = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'perm-')));
  if (/^[\w./-]+$/.test(d)) return d;
  rmSync(d, { recursive: true, force: true });
  return mkdtempSync('/tmp/perm-');
};
// <dir>/work: acme-web (with a contracts submodule), acme-api, acme-other, "has space", a run worktree
function permWork() {
  const dir = plainTmp();
  const w = path.join(dir, 'work');
  for (const r of ['acme-web', 'acme-api', 'acme-other', 'has space']) {
    mkdirSync(path.join(w, r), { recursive: true });
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: path.join(w, r) });
  }
  writeFileSync(path.join(w, 'acme-web/.gitmodules'), '[submodule "contracts"]\n\tpath = contracts\n\turl = https://example.test/contracts.git\n');
  mkdirSync(path.join(w, 'worktrees/acme-web/x'), { recursive: true });
  return { dir, w, web: path.join(w, 'acme-web'), api: path.join(w, 'acme-api'), wt: path.join(w, 'worktrees/acme-web/x') };
}

test('the shared lists: git remote get-url and rev-list allowed, no git grep, and the option deny rules refuse writes and programs', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const { allow, deny } = JSON.parse(readFileSync(path.join(repo, '.claude/settings.json'), 'utf8')).permissions;
    for (const a of ['Bash(git remote get-url*)', 'Bash(git rev-list*)']) assert.ok(allow.includes(a), a);
    assert.ok(!allow.some((a) => /git/.test(a) && a.includes('grep*)')), 'no git grep rule');
    assert.ok(!allow.some((a) => a.startsWith('Bash(git -C /')), 'no absolute git -C rule in the shared list');
    assert.ok(!allow.some((a) => a.includes('git push')), 'no push rule in the shared list');
    for (const d of ['Bash(git *log*--ou*)', 'Bash(git *diff*--ou*)', 'Bash(git *show*--ou*)', 'Bash(git *rev-list*--ou*)', 'Bash(git *--ext*)', 'Bash(git *difftool*)', 'Bash(git *--upl*)'])
      assert.ok(deny.includes(d), d);
    // git rev-list --output=<file> creates or empties the file, and git rev-list* is allowed
    for (const c of ['git rev-list --output=/tmp/x HEAD', 'git -C /p rev-list --out=/tmp/x HEAD'])
      assert.equal(ruleMatch(repo, c, deny), 0, 'denied: ' + c);
    assert.equal(ruleMatch(repo, 'git rev-list --count HEAD..origin/main', deny), 1, 'a plain rev-list is not denied');
    for (const c of ['git log --output=/tmp/x', 'git log --out=/tmp/x', 'git -C /p diff --output=/tmp/x', 'git show --ext-diff HEAD',
      'git -C /p diff --ext HEAD', 'git difftool -x cat HEAD', 'git fetch --upload-pack=cat origin', 'git -C /p fetch --upl=cat'])
      assert.equal(ruleMatch(repo, c, deny), 0, 'denied: ' + c);
    // the git samples of the verify.mjs overlay list, and plain reads
    for (const c of ['git log --oneline -3', 'git diff --stat', 'git commit -m "feat(x): add a filter"', 'git push -u origin auto/x',
      'git fetch origin develop', 'git merge --no-edit origin/develop', 'git push origin auto/x', 'git add x', 'git commit -m x', 'git mv a b',
      'git merge --ff-only origin/auto/x'])
      assert.equal(ruleMatch(repo, c, deny), 1, 'not denied: ' + c);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('local_git_rules gives exact-path rules: ref verbs for the checkouts and siblings, content verbs and rev-list only for the run worktree', () => {
  const { dir: bdir, repo } = bootstrapRepo();
  const { dir, w, web, api, wt } = permWork();
  try {
    const run = (env, repoVal = web) => pipelineBash(repo, ['local_git_rules'], `REPO="${repoVal}"; local_git_rules "${wt}"`, env);
    const r = run({ DASH_LOCAL_REPOS: `${api}/\n${w}/has space\n${w}/missing` });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split('\n');
    for (const want of [`Bash(git -C ${api} merge-base*)`, `Bash(git -C ${api} branch --show-current)`, `Bash(git -C ${web} rev-parse*)`,
      `Bash(git -C ${wt}/contracts rev-list*)`, `Bash(git -C ${wt} rev-list*)`, `Bash(git -C ${wt} log*)`, `Bash(git -C ${wt} diff*)`, `Bash(git -C ${wt} show*)`,
      `Bash(git -C ${wt} status*)`, `Bash(git -C ${wt}/contracts cat-file*)`]) assert.ok(lines.includes(want), want);
    for (const root of [web, `${web}/contracts`, api])
      for (const v of ['rev-list', 'log', 'show', 'cat-file', 'status', 'diff', 'ls-files'])
        assert.ok(!lines.includes(`Bash(git -C ${root} ${v}*)`), `no ${v} for ${root}`);
    assert.ok(!lines.some((l) => /acme-other|has space|missing/.test(l)), r.stdout);
    assert.ok(!lines.some((l) => /grep|fetch|checkout|switch|commit|push|merge /.test(l)), r.stdout);
    // no group: no sibling rules
    assert.ok(!run({ DASH_LOCAL_REPOS: '' }).stdout.includes(api));
    // no REPO: nothing, exit 0
    const e = run({ DASH_LOCAL_REPOS: '' }, '');
    assert.equal(e.status, 0, e.stderr);
    assert.equal(e.stdout, '');
    // the rules match the reads, and not the writes or the owner's files
    for (const c of [`git -C ${api} merge-base --is-ancestor 1a2b3c4 HEAD`, `git -C ${api} branch --show-current`])
      assert.equal(ruleMatch(repo, c, lines), 0, 'allowed: ' + c);
    for (const c of [`git -C ${api} log -p --all`, `git -C ${web} log --reflog -p`, `git -C ${api} diff`, `git -C ${api} show :src/a.ts`,
      `git -C ${web} cat-file -p :src/a.ts`, `git -C ${api} checkout develop`, `git -C ${api} push origin main`,
      `git -C ${api} commit -m "fix log"`, `git -C ${api} rev-list --format=%B --all`, `git -C ${api} grep -O vim x`, `git -C ${w}/acme-other log`])
      assert.equal(ruleMatch(repo, c, lines), 1, 'refused: ' + c);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(bdir, { recursive: true, force: true });
  }
});

test('the run overlay: exact push rules of the slug, worktree rules, and lsof only with a browser test', { skip: NO_JQ }, () => {
  const slug = '20261201-090000-invoice-filter';
  const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings'];
  const web = bootstrapRepo(webUi), plain = bootstrapRepo();
  const pw = permWork();
  try {
    const out = (n) => path.join(pw.dir, n);
    const allowOf = (n) => JSON.parse(readFileSync(out(n), 'utf8')).permissions.allow;
    const r = pipelineBash(web.repo, fns, `REPO="${pw.web}"; write_run_settings "${out('out-pr.json')}" pr "${pw.wt}" ${slug}; `
      + `write_run_settings "${out('out-v.json')}" verify; write_run_settings "${out('out-pre.json')}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const pr = allowOf('out-pr.json'), v = allowOf('out-v.json'), pre = allowOf('out-pre.json');
    for (const want of [`Bash(git push -u origin auto/${slug})`, `Bash(git push origin auto/${slug})`, `Bash(git merge --ff-only origin/auto/${slug})`,
      'Bash(lsof -i*)', 'Bash(lsof -nP -i*)', `Bash(git -C ${pw.wt} diff*)`]) assert.ok(pr.includes(want), want);
    assert.ok(!pr.some((a) => a.includes('auto/*')), 'no auto/* prefix rule');
    assert.ok(!v.some((a) => a.includes('git push') || a.includes('git merge --ff-only') || a.includes(pw.wt)), v.join(', '));
    assert.ok(!pre.some((a) => a.includes('git push') || a.includes(pw.wt)), pre.join(', '));
    for (const c of [`git push -u origin auto/${slug}`, `git push origin auto/${slug}`]) assert.equal(ruleMatch(web.repo, c, pr), 0, c);
    for (const c of [`git push origin auto/${slug}:main`, `git push origin auto/${slug} main`, `git push -u origin auto/${slug} --force`,
      `git push origin +auto/${slug}`, 'git push origin auto/20261201-091000-export-csv']) assert.equal(ruleMatch(web.repo, c, pr), 1, c);
    // no browser test: no lsof rule
    const p = pipelineBash(plain.repo, fns, `REPO="${pw.web}"; write_run_settings "${out('out-plain.json')}" pr "${pw.wt}" ${slug}`, { DASH_LOCAL_REPOS: '' });
    assert.equal(p.status, 0, p.stderr);
    assert.ok(!allowOf('out-plain.json').some((a) => a.startsWith('Bash(lsof')));
    // a kept CONFIG block (an older, empty RUN_EXTRA_ALLOW) still gets the lsof rules: generic code
    const script = path.join(web.repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(script, 'utf8');
    assert.match(src, /^RUN_EXTRA_ALLOW=\(.*\)$/m);
    writeFileSync(script, src.replace(/^RUN_EXTRA_ALLOW=\(.*\)$/m, 'RUN_EXTRA_ALLOW=()'));
    const k = pipelineBash(web.repo, fns, `REPO="${pw.web}"; write_run_settings "${out('out-kept.json')}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(k.status, 0, k.stderr);
    assert.ok(allowOf('out-kept.json').includes('Bash(lsof -i*)'));
  } finally {
    for (const d of [web.dir, plain.dir, pw.dir]) rmSync(d, { recursive: true, force: true });
  }
});

test('--chat-rules prints the overlay of a run for its mode, and nothing for a bad slug or a missing report', { skip: NO_JQ }, async () => {
  const { CHAT_RULES_RE } = await import('../apps/dashboard/run-rules.mjs');
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    assert.match(readFileSync(script, 'utf8'), CHAT_RULES_RE);
    const slug = '20261201-090000-invoice-filter';
    const runs = path.join(repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    const tmp = path.join(dir, 'tmp');
    mkdirSync(tmp);
    const call = (s) => spawnSync('bash', [script, '--chat-rules', s], { cwd: repo, encoding: 'utf8', env: { ...process.env, DASH_LOCAL_REPOS: '', TMPDIR: tmp } });
    writeFileSync(path.join(runs, slug + '.md'), '# run\n\n- **Mode**: pr (to PR)\n');
    let r = call(slug);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes(`Bash(git push -u origin auto/${slug})`), r.stdout);
    assert.ok(lines.includes('Bash(git commit*)'), r.stdout);
    assert.deepEqual(readdirSync(tmp), [], 'the temp file is removed');
    // the run worktree that exists (existing_worktree) gets its content rules
    const wt = path.join(path.dirname(repo), 'worktrees', path.basename(repo), slug);
    mkdirSync(wt, { recursive: true });
    r = call(slug);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.split('\n').includes(`Bash(git -C ${realpathSync(wt)} log*)`) || r.stdout.split('\n').includes(`Bash(git -C ${wt} log*)`), r.stdout);
    writeFileSync(path.join(runs, slug + '.md'), '# run\n\n- **Mode**: verify (stop at verify)\n');
    r = call(slug);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!r.stdout.includes('git push'), r.stdout);
    // a report that a traversal slug reaches: the slug pattern, not a missing file, refuses it
    writeFileSync(path.join(repo, '.plans', 'x.md'), '# run\n\n- **Mode**: pr (to PR)\n');
    for (const bad of ['../x', '..', '20261201-000000-none', 'a b']) {
      r = call(bad);
      assert.equal(r.status, 1, bad);
      assert.equal(r.stdout, '', bad);
      assert.deepEqual(readdirSync(tmp), [], bad);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('deny_args passes the deny rules as --disallowedTools, and nothing when there are none', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const r = pipelineBash(repo, ['deny_args'], 'DENY_RULES=("Bash(rm -rf*)" "Bash(git *--ext*)"); deny_args; printf "%s\\n" "${DENY_ARGS[@]}"; DENY_RULES=(); deny_args; echo "N=${#DENY_ARGS[@]}"');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n'), ['--disallowedTools', 'Bash(rm -rf*)', 'Bash(git *--ext*)', 'N=0']);
    const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    const start = src.match(/^start_session\(\) \{[\s\S]*?^\}/m)[0];
    const d = start.indexOf('${DENY_ARGS[@]+"${DENY_ARGS[@]}"}');
    assert.ok(d > 0 && d < start.indexOf('--allowedTools'), 'DENY_ARGS before --allowedTools');
    // start_session() fills DENY_ARGS itself, before the claude line (else a run gets no --disallowedTools)
    const call = start.search(/^\s*deny_args\s*$/m);
    assert.ok(call > 0 && call < start.indexOf('nohup'), 'start_session() calls deny_args before nohup');
    // the launch and the resume give the overlay the run worktree and the slug (else a "to PR" run has no push rule)
    assert.equal(src.split('write_run_settings "$run_settings" "$STOP_AFTER" "$wt" "$slug"').length - 1, 2, 'launch and resume');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify fails deny-overlay when a deny rule blocks the fast-forward of the run branch', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const verify = () => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(!verify().failed.includes('deny-overlay'));
    const f = path.join(repo, '.claude/settings.json');
    const s = JSON.parse(readFileSync(f, 'utf8'));
    s.permissions.deny.push('Bash(git merge --ff-only*)');
    writeFileSync(f, JSON.stringify(s));
    assert.ok(verify().failed.includes('deny-overlay'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- a follow-up turn on an open PR ends clean ----
// the "Follow-ups on an open PR" rule of the rendered AGENTS.md, up to the next Git bullet,
// followed by its closing steps in .claude/skills/skill-5-ship/follow-ups.md
const followUpRule = (repo) => {
  const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
  const start = agents.indexOf('- **Follow-ups on an open PR');
  assert.ok(start >= 0, 'the follow-up rule is missing');
  return agents.slice(start, agents.indexOf('\n- Merge style', start)) + '\n'
    + readFileSync(path.join(repo, '.claude/skills/skill-5-ship/follow-ups.md'), 'utf8');
};

test('follow-up rule: a web project with tickets and the sheet gets every closing step, in order', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const rule = followUpRule(repo);
    const want = [
      'and `git push origin <branch>`, in the order of the steps of `.claude/skills/skill-5-ship/follow-ups.md`',
      'Before the first such turn, read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its steps, in order.',
      '--body-file <file>',
      'This rule overrides',
      'it still runs the state check before its PR body edit',
      'two tabs',
      'no browser test: no screen changed',
      '`/skill-3-test` Step 2.5',
      "also when the plan's Browser test section is `None` or names other screens",
      'the siblings are the other screens that use the same changed component',
      '`gh pr view <number> --json state --jq .state`',
      'Not `OPEN`, or the command fails: push nothing, post nothing, edit no PR body',
      'A failed push, post or body edit stops the remote steps after it',
      '`follow-up pending: <short sha>',
      'reuses that commit',
      'writes `no commit` in place of the sha',
      'is a code change: build and check that option first, then tick its box',
      "each ticket of the plan's **Tickets** line",
      "the way `/skill-5-ship` Step 4 does, also when the plan's Browser test section is `None`",
      'answers an open question of the PR (for example a decision box)',
      'No Tickets line',
      '<!-- follow-up-evidence plan=',
      'Before a retry',
      'when the read fails, post nothing, stop the remote steps after it and keep the pending line',
      'runs this state check again before its first remote write',
      'keep every other line and every tick',
      'put back a tick',
      'cannot be seen',
      'Never untick',
      '(append `fixed in <short sha>`)',
      '(append `answered: <the answer>`)',
      'Change no other box.',
      'never tick a box that still needs the owner',
      'Update the run report',
      '`Done:`', '`Open:`', '`Who acts:`',
    ];
    for (const w of want) assert.ok(rule.includes(w), w);
    // AGENTS.md keeps the trigger and the pointer; the steps are only in follow-ups.md
    const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    for (const w of ['Commit by path.', 'Update the run report', 'End with one short block']) assert.ok(!agents.includes(w), `AGENTS.md has no ${w}`);
    assert.ok(!readFileSync(path.join(repo, '.claude/skills/skill-5-ship/follow-ups.md'), 'utf8').includes('@@'));
    assert.ok(rule.includes('the routes, the siblings and the findings follow this step, not the table or items 4 and 5'));
    // the steps are in the fixed order
    const order = ['ends with these steps, in this order', '`/skill-3-test` Step 2.5', 'Commit by path.', '--jq .state', '- Push: `git push origin <branch>`', "each ticket of the plan's **Tickets** line", 'Read the live PR body', 'In that edit, tick', 'Update the run report', 'End with one short block'];
    const idx = order.map((o) => rule.indexOf(o));
    for (let i = 0; i < idx.length; i++) assert.ok(idx[i] >= 0, order[i]);
    for (let i = 1; i < idx.length; i++) assert.ok(idx[i - 1] < idx[i], `${order[i - 1]} before ${order[i]}`);
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: no browser test, no tickets and no sheet keep only the generic steps', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; p.modules['decision-sheet'] = false; return p; });
  try {
    const rule = followUpRule(repo);
    for (const w of ['Run the scoped tests and the check-only lint for the touched files (the `AGENTS.md` rule **Follow-ups on an open PR**).', '--jq .state', '- Push: `git push origin <branch>`', 'Read the live PR body', 'Update the run report', '`Who acts:`']) assert.ok(rule.includes(w), w);
    for (const w of ['Step 2.5', 'follow-up-evidence', 'In that edit, tick']) assert.ok(!rule.includes(w), w);
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: the compaction text names the closing steps and the script still parses', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    for (const { repo } of [web, plain]) {
      const file = path.join(repo, '.claude/scripts/auto-pipeline.sh');
      const src = readFileSync(file, 'utf8');
      assert.ok(src.includes('A later turn that changes code or answers an open question of the PR ends with the steps of .claude/skills/skill-5-ship/follow-ups.md (read it first).'));
      assert.ok(!src.includes('"Follow-ups on an open PR"'), 'the compaction text no longer names the AGENTS.md section');
      assert.ok(!src.includes('@@IF'));
      const r = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    }
    // the browser-test line only for a project with a browser test
    const read = (repo) => readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.ok(read(web.repo).includes('A code-review fix that changes a screen gets a new browser test'));
    assert.ok(!read(plain.repo).includes('A code-review fix that changes a screen gets a new browser test'));
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
});

test('follow-up rule: tickets and the sheet without a browser test drop the browser and ticket steps and keep the tick step', () => {
  // the default example: tickets.evidence true, the sheet module on, appUrl empty (no browser test)
  const { dir, repo } = bootstrapRepo();
  try {
    const rule = followUpRule(repo);
    assert.ok(!rule.includes('Step 2.5'));
    assert.ok(!rule.includes('follow-up-evidence'));
    assert.ok(rule.includes('In that edit, tick'));
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: a browser test without tickets keeps the browser step and drops the ticket step', () => {
  const { dir, repo } = bootstrapRepo((p) => { p = webUi(p); p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; return p; });
  try {
    const rule = followUpRule(repo);
    assert.ok(rule.includes('`/skill-3-test` Step 2.5'));
    assert.ok(!rule.includes('follow-up-evidence'));
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: skill-5-ship and the after-PR rule keep ticked boxes and update the run report', () => {
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const ship = readFileSync(path.join(on.repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8');
    const after = ship.slice(ship.indexOf('## After the ship'));
    assert.ok(after.includes('Read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its closing steps.'));
    assert.ok(ship.includes('update the PR body and the run report'));
    assert.ok(ship.includes('A rebuild keeps each box that a chat follow-up ticked'));
    assert.ok(ship.includes('read those boxes from the live PR body (`gh pr view <number> --json body --jq .body`), not from the sheet file'));
    const shipOff = readFileSync(path.join(off.repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8');
    assert.ok(shipOff.includes('so they show the current state'));
    assert.ok(!shipOff.includes('A rebuild keeps each box'));
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('follow-up rule: skill-1-plan checks a sibling, live data and old data', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const read = (repo) => readFileSync(path.join(repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    for (const s of [read(web.repo), read(plain.repo)]) {
      for (const w of ['**Reuse a sibling.**', '**Live data.**', '**Old data.**', 'ask the owner in the Question queue', 'rewrites no data',
        '- [ ] A sibling that already solves this is made shared, not copied',
        '- [ ] Data with events on a changed screen has a listener step',
        '- [ ] Each fix-up for old data has evidence that production has such data, and an unknown is an owner question']) assert.ok(s.includes(w), w);
      assert.equal(s.split('**Live data.**').length, 2, 'one Live data bullet');
    }
    assert.ok(read(web.repo).includes('checks the update in a second tab'));
    assert.ok(!read(plain.repo).includes('checks the update in a second tab'));
    assert.ok(read(plain.repo).includes("say why in the plan's **Context** section"));
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
  // a renamed Context section is named in the Old data bullet
  const renamed = bootstrapRepo((p) => ({ ...p, rules: { ...p.rules, planSections: { context: 'Background' } } }));
  try {
    const s = readFileSync(path.join(renamed.repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    assert.ok(s.includes("say why in the plan's **Background** section"));
  } finally { rmSync(renamed.dir, { recursive: true, force: true }); }
});

test('a browser-test project: Step 2.5 runs each round in a new Sonnet subagent, reads the flow library and has the fallback', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const t3 = skillOf(repo, 'skill-3-test');
    const step = between(t3, '## Step 2.5', '## Step 3');
    for (const want of [
      '**Run the test in a Sonnet subagent.**',
      '`model: "sonnet"`',
      'one per round',
      'browser-usability-test/projects/acme-api/flows/',
      'the `flows` list that `profile.mjs resolve` prints',
      'When the subagent reports a refused command, run that round yourself',
      'It saves a script that another run can use into `flows/` and updates `flows/INDEX.md`',
      "the next round's subagent retests that screen",
    ]) assert.ok(step.includes(want), want);
    assert.ok(!step.includes('and retest that screen'), 'the session no longer retests the screen itself');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// the PR body leads with the evidence: Summary with its links line, Needs you, Findings, Architecture, After merge, Checks
// ---------------------------------------------------------------------------
// the Step 5 body block of skill-5-ship: from "Sections:" to the next step (Step 5.5 only with a browser test)
const bodyBlock = (ship) => between(ship, 'Sections:', ship.includes('## Step 5.5') ? '## Step 5.5' : '## Step 6');
const BODY_ORDER = [/^## Summary$/m, /^Tickets: #<n>, #<m> · Report page: /m, /^## Needs you$/m, /^## Findings$/m, /^## Architecture$/m, /^## After merge$/m, /^Checks: all passed$/m, /<summary>Checks and details<\/summary>/];

test('the PR body has the owner order, with the sheet in two parts and the old sections in the details block', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    const at = BODY_ORDER.map((re) => block.search(re));
    for (let i = 0; i < at.length; i++) assert.ok(at[i] >= 0, `missing ${BODY_ORDER[i]}`);
    for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] < at[i], `${BODY_ORDER[i - 1]} before ${BODY_ORDER[i]}`);
    // no Screens section: one links line (tickets + report page), and the Done when results with their Evidence links in the details block
    assert.doesNotMatch(block, /^## Screens$/m);
    assert.ok(!block.includes('### <k>.'), 'no Done when block outside the details block');
    const links = between(block, 'Tickets: #<n>, #<m>', '## Needs you');
    assert.ok(links.includes('Report page:'), 'the links line links the report page');
    assert.ok(!links.includes('!['), 'no image line');
    assert.ok(!links.includes('user-attachments'), 'no uploaded picture URL');
    assert.ok(links.includes('Never copy an image line into the PR body'));
    const doneWhen = between(block, '### Done when', '</details>');
    assert.ok(doneWhen.includes('Evidence: <comment link from Step 4>'), 'each Done when line links the ticket comment');
    assert.ok(block.indexOf('### Done when') > block.indexOf('<summary>Checks and details'), 'Done when is in the details block');
    // part 1 gets the real After merge steps in the last step of the path
    assert.ok(block.includes('Change only the last step of the path'));
    const part1 = block.indexOf('<!-- decision-sheet:start v1 -->');
    const part2 = block.indexOf('<!-- decision-sheet:start v1 part=2 -->');
    assert.ok(part1 >= 0 && part1 < block.search(/^## Findings$/m), 'part 1 before Findings');
    assert.ok(part2 > block.indexOf('<summary>Checks and details'), 'part 2 inside the details block');
    // part 2 ends before the block closes, so the policy items stay folded (test review B3)
    const end2 = block.indexOf('<!-- decision-sheet:end -->', part2);
    assert.ok(end2 > part2 && end2 < block.indexOf('</details>'), 'part 2 ends inside the details block');
    // the visible Checks line names failures and skips; a failure is never hidden in the block (test review B5)
    assert.ok(block.includes('`Checks: <n> failed: <names>`'));
    assert.ok(block.includes('A failure is never only inside the block below'));
    // the ticket lines are under After merge, before the Checks line (test review B17)
    const tickets = block.indexOf('To be closed after staging QA: #<n>');
    assert.ok(tickets > block.search(/^## After merge$/m) && tickets < block.search(/^Checks: all passed$/m), 'ticket lines under After merge');
    // Architecture comes from the diff; Findings lines have a fixed shape (test review B18)
    assert.ok(between(block, '## Architecture', '## After merge').includes('git diff --name-status origin/<base>...HEAD'));
    assert.ok(between(block, '## Findings', '## Architecture').includes('`- F<n> fixed in <short sha>: <gist> (<file:line>)`'));
    assert.doesNotMatch(block, /^## (Verification|Changes|Code review|Open points|Browser test)$/m);
    // the dashboard PR tab takes the first ## heading inside the first marked part as its decisions box
    const fromPart1 = block.slice(part1);
    const needs = fromPart1.search(/^## Needs you$/m);
    assert.ok(needs > 0, 'the Needs you heading is after the start marker');
    assert.doesNotMatch(fromPart1.slice(0, needs), /^## /m, 'no other heading between the marker and Needs you');
    // a plan without a browser test still gets its Done when results, in the details block
    assert.match(block, /^### Done when$/m, 'the heading has no condition text in it');
    assert.ok(!block.includes('Write this section only when'), 'Done when is always written');
    assert.ok(!block.includes('—'), 'no em dash in the new body text');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the PR body Summary is the changelog entry; without the changelog module it is 2 sentences', () => {
  const def = bootstrapRepo();
  const noLog = bootstrapRepo((p) => { p.modules.changelog = false; return p; });
  try {
    const block = bodyBlock(skillOf(def.repo, 'skill-5-ship'));
    for (const want of ['<!-- changelog-entry: changelog.d/<file> -->', '**Developer note:**', '**Customer note (<locale>):**', 'No changelog entry: <the reason of Step 3.5>']) {
      assert.ok(block.includes(want), want);
    }
    assert.ok(!block.includes('at most 2 sentences: what changed'));
    // CHANGELOG_SUMMARY on (the default): the entry's summary text comes first, before the developer note (test review B9)
    const sumAt = block.indexOf('<the `summary` text of the entry');
    assert.ok(sumAt >= 0 && sumAt < block.indexOf('**Developer note:**'), 'summary text before the developer note');
    assert.ok(!bodyBlock(skillOf(def.repo, 'skill-5-ship')).includes('@@'), 'no switch is left in the output');
    const off = bodyBlock(skillOf(noLog.repo, 'skill-5-ship'));
    assert.ok(off.includes('at most 2 sentences'));
    assert.ok(!off.includes('changelog-entry:'));
    // noEntry "body": the Summary and the commit-mode body keep the line the gate reads
    const bodyEntry = bootstrapRepo((p) => { p.changelog.noEntry = 'body'; p.changelog.validateCmd = 'pnpm changelog:validate'; return p; });
    try {
      assert.ok(bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('the line `Changelog: none — <the reason of Step 3.5>`'));
      assert.ok(!bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('No changelog entry: <the reason of Step 3.5>'));
      assert.ok(between(pipelineOf(bodyEntry.repo), '**commit mode:**', '**pr mode:**').includes('`Changelog: none — <the reason'));
      // a validateCmd turns CHANGELOG_SUMMARY off: the entry has no summary key, so the body copies none (test review B9)
      assert.ok(!bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('<the `summary` text of the entry'));
    } finally { rmSync(bodyEntry.dir, { recursive: true, force: true }); }
  } finally {
    for (const r of [def, noLog]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('without a browser test, the links line names only the tickets and the Done when results go into the details block', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    assert.doesNotMatch(block, /^## Screens$/m);
    assert.ok(!block.includes('Report page:'), 'no report page without a browser test');
    assert.ok(block.indexOf('### Done when') > block.indexOf('<summary>Checks and details'), 'Done when is in the details block');
    assert.ok(!block.includes('### <k>. <the Done when line'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without the sheet module, the body has a plain Needs you section', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    assert.match(block, /^## Needs you$/m);
    assert.ok(!block.includes('decision-sheet:start'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('skill-5-ship Step 6.5 (board) does not edit the PR body', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const board = between(skillOf(repo, 'skill-5-ship'), '## Step 6.5', '## Step 7');
    assert.ok(board.includes('Step 6.5 does not edit the PR body'));
    // the only gh pr edit is in the reason sentence: no step of 6.5 runs it
    assert.equal(board.replace('(`gh pr edit` replaces the whole body)', '').includes('gh pr edit'), false);
    assert.ok(!board.includes('under Open points'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('commit mode never claims a sheet and writes the body in the skill-5-ship order', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const commit = between(pipelineOf(repo), '**commit mode:**', '**pr mode:**');
    assert.ok(commit.includes('never write that a sheet checked it'));
    assert.ok(commit.includes('in the order of `skill-5-ship` Step 5'));
    let last = -1;
    assert.ok(!commit.includes('`## Screens`'), 'commit mode writes no Screens section');
    assert.ok(commit.includes('Your path to merge:'), 'commit mode guides the owner too');
    for (const name of ['## Summary', 'The links line', '## Needs you', '## Findings', '## Architecture', '## After merge', 'Checks and details']) {
      const i = commit.indexOf(name, last + 1);
      assert.ok(i > last, `${name} in order`);
      last = i;
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the CI check reads both sheet parts: an open box in either part fails, a box outside the parts does not', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const yml = readF(repo, '.github/workflows/decision-sheet.yml');
    const script = yml.slice(yml.indexOf('run: |') + 'run: |'.length).split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
    const run = (body) => spawnSync('bash', ['-c', script], { env: { ...process.env, BODY: body }, encoding: 'utf8' });
    const body = (a, b, outside = '') => ['## Summary', 'acme/web filters invoices by status.', '', '<!-- decision-sheet:start v1 -->', '## Needs you', 'Status: 🟢', '',
      `- ${a} 1. Product choice: the filter keeps its value after a page change. OK?`, '<!-- decision-sheet:end -->', '', '## Findings', 'None', outside, '',
      '<details>', '<summary>Checks and details</summary>', '', '<!-- decision-sheet:start v1 part=2 -->', '## Decided by policy',
      `- ${b} 2. Decided in the plan: ana-po owns the ticket.`, '## Checked by machines', '✅ Local gates: 12 passed', '<!-- decision-sheet:end -->', '', '</details>'].join('\n');
    const all = run(body('[x]', '[x]'));
    assert.equal(all.status, 0, all.stdout + all.stderr);
    assert.ok(all.stdout.includes('All 2 decision(s) ticked.'), all.stdout);
    assert.equal(run(body('[ ]', '[x]')).status, 1, 'an open box in part 1 fails');
    assert.equal(run(body('[x]', '[ ]')).status, 1, 'an unticked policy line in part 2 fails');
    const outside = run(body('[x]', '[x]', '- [ ] 3. A line outside the sheet.'));
    assert.equal(outside.status, 0, outside.stdout + outside.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the gate rows, the decision sheet and AGENTS.md read the links line and the Done when lines', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const gate = between(ship, '## Step 5.5', '## Step 6');
    assert.ok(gate.includes('The `### Done when` section of the details block has a line for each row'));
    assert.ok(gate.includes('The links line (the last line of `## Summary`) names each ticket and links the report page'));
    assert.ok(!gate.includes("PR body's **Browser test** section"));
    // row c: each line has its result and the ticket's comment link, and the body has no image line and no Screens (1A)
    assert.ok(gate.includes("with its result and its ticket's comment link, and the PR body has no image line (`![`) and no `## Screens` section"));
    assert.ok(!gate.includes('picture lines of each pair'));
    assert.ok(!gate.includes('Other screens'));
    // a check that is "not available yet" is skipped on the visible Checks line, never hidden behind "all passed" (codex F8)
    assert.ok(bodyBlock(ship).includes('a ⏭ line and a `not available yet` row count as skipped'));
    // an owner's untick in the folded part 2 shows in the visible part 1, as a line the CI check does not count (F15)
    assert.ok(bodyBlock(ship).includes('one line `Unticked by you: <n>.'));
    assert.ok(bodyBlock(ship).includes('Never start that line with `- [`.'));
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes("the PR body's links line and `### Done when` section"));
    assert.ok(!sheet.includes("PR body's **Browser test** section"));
    assert.ok(sheet.includes('read every part between a'));
    assert.ok(!ship.includes('becomes a question ("choice nobody planned")'));
    assert.ok(readF(repo, 'AGENTS.md').includes('(Summary with its links line, Needs you, Findings, Architecture, After merge'));
    // Step 4 keeps the comment link and the row results for the PR body, and no picture line (1A)
    const step4 = between(ship, '## Step 4', '## Step 5');
    assert.ok(step4.includes('Keep, for each ticket, the comment link and the result of each **Done when** row'));
    assert.ok(step4.includes('it copies no picture'));
    assert.ok(!step4.includes('Step 5 copies them into the PR body'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// hands-off plan 3: the finish step of a "to PR" run (skill-6-finish)
// ---------------------------------------------------------------------------
const verifyOf = (dir, repo) => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);

test('the finish skill renders with the decision-sheet module, with its parts, markers and crash lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const text = skillOf(repo, 'skill-6-finish');
    for (const want of ['name: skill-6-finish', 'disable-model-invocation: true', 'bare', '## Reporting rules', 'When the evidence changes after the PR opened',
      '## Part 1: Deferred findings', '## Part 2: Policy actions', '## Part 3: Merge the base', '## Part 4: Rebuild and push',
      '<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->', '--add-assignee', 'MERGE_HEAD', 'finish part 1: started', '--no-codex', '--force',
      'Decided in the plan', 'finish part <n>: done', 'comment posting:', 'comment posted:', 'failed (recovery:', 'finish part 1: edit',
      'finish part 1: committed', 'fix the deferred review findings', 'PR body not written', 'finish part 1: fixed <id>', 'older-<file>:<line>',
      'finish part 3: merged', 'board added: D<n>', '(item: <sheet item text>)', 'no policy action', '| open', 'except Part 2', '--json state',
      'copy the links line (the last line of `## Summary`) and `### Done when` from the live body', 'A live body with an old `## Screens` section: drop it', '<short merge hash>', '<n>A or <n>B', 'they ask you to commit and push']) {
      assert.ok(text.includes(want), want);
    }
    assert.doesNotMatch(text, /—/);
    // the YAML front matter stays valid: no ": " inside the description value
    const descLine = text.split('\n').find((l) => l.startsWith('description: '));
    assert.doesNotMatch(descLine.slice('description: '.length), /: /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify manual-only fails when skill-6-finish loses disable-model-invocation', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    assert.ok(!verifyOf(dir, repo).failed.includes('manual-only'));
    const f = path.join(repo, '.claude/skills/skill-6-finish/SKILL.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace(/^disable-model-invocation: true\n/m, ''));
    assert.ok(verifyOf(dir, repo).failed.includes('manual-only'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('module off: no finish step in the skills or AGENTS.md', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    assert.ok(!existsSync(path.join(repo, '.claude/skills/skill-6-finish/SKILL.md')));
    const pipe = pipelineOf(repo);
    for (const bad of ['skill-6-finish', '**Finish**', 'item 7.6', 'finish: started', 'Duplicate check', 'gh project item-add', 'Needs you: <n> items', 'skips item 5.2 and item 7']) {
      assert.ok(!pipe.includes(bad), bad);
    }
    assert.ok(pipe.includes('("Files changed" shows the whole change, in one commit)'));
    assert.ok(!readF(repo, 'AGENTS.md').includes('skill-6-finish'));
    assert.ok(!skillOf(repo, 'skill-1-plan').includes('policy.backend.labels'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('tickets off: no PO comment file, the question goes into the PR body, and the overlay keeps gh issue comment', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    const text = skillOf(repo, 'skill-6-finish');
    assert.ok(!text.includes('<slug>-po-q<n>.md'));
    assert.ok(text.includes('in the PR body (no ticket)'));
    const pr = path.join(dir, 'out-pr.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(JSON.parse(readFileSync(pr, 'utf8')).permissions.allow.includes('Bash(gh issue comment*)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('browser test on: the finish step tests the merged tree again and gates the new body; off: none of it', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const on = skillOf(web.repo, 'skill-6-finish'), off = skillOf(plain.repo, 'skill-6-finish');
    for (const s of ['Evidence again after merging', 'browser test on the merged tree did not run', 'Step 5.5']) {
      assert.ok(on.includes(s), 'on has ' + s);
      assert.ok(!off.includes(s), 'off has no ' + s);
    }
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
});

test('the pipeline runs item 7.6 Finish after item 7.5, with the policy routing and the permissions in the text', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pipe = pipelineOf(repo);
    const i75 = pipe.indexOf('7.5. **Tickets**'), i76 = pipe.indexOf('7.6. **Finish**'), i8 = pipe.indexOf('8. On');
    assert.ok(i75 >= 0 && i76 > i75 && i8 > i76, `${i75} ${i76} ${i8}`);
    assert.ok(between(pipe, '**Authorization', '**One commit per plan').includes('item 7.6'));
    const resume = between(pipe, '**Resume:**', '## Report protocol');
    for (const s of ['then item 7.6', 'skips item 5.2 and item 7', 'Without a `PR: <url>` line']) assert.ok(resume.includes(s), s);
    const item75 = pipe.slice(i75, i76);
    for (const s of ['finish: started', 'RUNNING', 'Duplicate check', 'gh issue list --repo <repo> --state open --search', '(existing)',
      'failed (duplicate check:', 'gh project item-add', '--format json', 'gh project field-list <number> --owner <owner>', 'board added: D<n>',
      'Write the search text without `"`, `\'`, backticks, `$` or `\\`']) {
      assert.ok(item75.includes(s), s);
    }
    assert.ok(pipe.slice(i76, i8).includes('.claude/skills/skill-6-finish/SKILL.md'));
    const next = pipe.slice(pipe.indexOf('## Next — your part'));
    assert.ok(next.includes('Needs you: <n> items'));
    assert.ok(!next.includes('in one commit'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the three finish write rules are only in the "to PR" overlay', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pr = path.join(dir, 'out-pr.json'), v = path.join(dir, 'out-v.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr; write_run_settings "${v}" verify`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const prAllow = JSON.parse(readFileSync(pr, 'utf8')).permissions.allow;
    const vAllow = JSON.parse(readFileSync(v, 'utf8')).permissions.allow;
    for (const rule of ['Bash(gh issue comment*)', 'Bash(gh issue edit*)', 'Bash(gh project item-add*)']) assert.ok(prAllow.includes(rule), 'pr overlay has ' + rule);
    // gh issue comment is also a run rule of every mode when the project has tickets (render.mjs runExtra), so only the two new writes are pr-only
    for (const rule of ['Bash(gh issue edit*)', 'Bash(gh project item-add*)']) assert.ok(!vAllow.includes(rule), 'verify overlay has no ' + rule);
    // gh issue edit is only for --add-assignee: the pr overlay refuses its other options, the verify overlay has no deny list
    const prDeny = JSON.parse(readFileSync(pr, 'utf8')).permissions.deny;
    assert.deepEqual(JSON.parse(readFileSync(v, 'utf8')).permissions.deny, []);
    const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
    const denies = (cmd) => pipelineBash(repo, ['rule_matches'], `rule_matches ${q(cmd)} ${prDeny.map(q).join(' ')} && echo DENY || echo OK`).stdout.trim();
    assert.equal(denies('gh issue edit 31 --repo acme/web-t --add-assignee ana-po'), 'OK');
    assert.equal(denies('gh issue edit 31 --add-assignee ana-po'), 'OK');
    for (const bad of ['gh issue edit 5 --repo acme/api --add-assignee ana-po --title x', 'gh issue edit 5 --body y', 'gh issue edit 5 -b y',
      'gh issue edit 5 --body-file f', 'gh issue edit 5 --remove-assignee ana-po', 'gh issue edit 5 --add-label done', 'gh issue edit 5 -t x']) {
      assert.equal(denies(bad), 'DENY', bad);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the shared list stays free of the finish writes, and verify fails on them', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/settings.json');
    const orig = readFileSync(f, 'utf8');
    const allow = JSON.parse(orig).permissions.allow;
    assert.ok(!allow.some((a) => /^Bash\(gh (issue edit|project item-add)/.test(a)));
    for (const rule of ['Bash(gh project item-add*)', 'Bash(gh issue edit*)']) {
      const s = JSON.parse(orig);
      s.permissions.allow = allow.concat(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verifyOf(dir, repo).failed.includes('issue-allow'), rule);
    }
    // a deny rule on any of the three finish writes blocks the "to PR" overlay
    for (const rule of ['Bash(gh issue edit*)', 'Bash(gh issue comment*)', 'Bash(gh project item-add*)']) {
      const s = JSON.parse(orig);
      s.permissions.deny.push(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verifyOf(dir, repo).failed.includes('deny-overlay'), rule);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('no backend route: item 7.5.5b skips the board; module off: a policy board adds no board write rule', { skip: NO_JQ }, () => {
  const noRoute = bootstrapRepo((p) => { p.git.tickets = {}; p.policy = {}; return p; });
  const off = bootstrapRepo((p) => { p.git.tickets = {}; p.modules['decision-sheet'] = false; p.policy = { backend: { repo: 'acme/api', board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const board = between(pipelineOf(noRoute.repo), '5b. **Board**', '6. **PR body.**');
    assert.ok(board.includes('board skipped: no board rules'));
    assert.ok(!board.includes('gh project item-add <number>'));
    for (const r of [noRoute, off]) {
      const pr = path.join(r.dir, 'out-pr.json');
      const run = pipelineBash(r.repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
        `REPO="${path.join(r.dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
      assert.equal(run.status, 0, run.stderr);
      assert.ok(!JSON.parse(readFileSync(pr, 'utf8')).permissions.allow.includes('Bash(gh project item-edit*)'), r.repo);
    }
  } finally {
    rmSync(noRoute.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('the hard rule on network writes and the status flow name the finish step, only with the module', () => {
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  const noTickets = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    const hard = (r) => between(pipelineOf(r), '**Hard rules:**', '**Run commands bare.**');
    for (const s of ['`gh issue edit --add-assignee`', '`gh project item-add`', '`git push origin auto/<slug>`']) {
      assert.ok(hard(on.repo).includes(s), s);
      assert.ok(!hard(off.repo).includes(s), 'off: ' + s);
    }
    const flow = 'In pr mode the status goes `PR OPEN` → `RUNNING` (items 7.5 and 7.6) → `PR OPEN` again.';
    assert.ok(pipelineOf(on.repo).includes(flow));
    assert.ok(!pipelineOf(off.repo).includes(flow));
    // the IFNOT HAS_TICKETS fallback renders only without tickets
    assert.ok(skillOf(noTickets.repo, 'skill-6-finish').includes('This project has no tickets.'));
    assert.ok(!skillOf(on.repo, 'skill-6-finish').includes('This project has no tickets.'));
  } finally {
    for (const r of [on, off, noTickets]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('AGENTS.md, the sheet, the plan step and the checklist name the finish step', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const agents = readF(repo, 'AGENTS.md');
    assert.ok(agents.includes('`/skill-5-ship` (draft PR) → `/skill-6-finish`'));
    assert.ok(agents.includes('`/skill-6-finish <PR#>` finishes a "to PR" run'));
    assert.match(agents, /`\/decision-sheet` \("to PR" mode\) → one commit for the whole plan/);
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes('## Finish'));
    assert.ok(sheet.includes('✅ Finish:'));
    assert.ok(skillOf(repo, 'skill-1-plan').includes('policy.backend.labels'));
    const row = readFileSync(path.join(SKILL, 'references/checklist.md'), 'utf8').split('\n').find((l) => l.includes('.claude/skills/decision-sheet'));
    assert.ok(row.includes('.claude/skills/skill-6-finish'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a policy board without a project board: item 7.5.5b adds the backend issue to it, with the board rules in the overlay', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo((p) => { p.git.tickets = {}; p.policy = { backend: { repo: 'acme/api', board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const pipe = pipelineOf(repo);
    const board = between(pipe, '5b. **Board**', '6. **PR body.**');
    assert.ok(board.includes('gh project item-add <number>'));
    assert.ok(!board.includes('board skipped: no board rules'));
    assert.ok(!board.includes('same-as-ticket'));
    assert.ok(!between(pipe, '**Resume:**', '## Report protocol').includes('Step 6.5'));
    const pr = path.join(dir, 'out-pr.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const allow = JSON.parse(readFileSync(pr, 'utf8')).permissions.allow;
    for (const rule of ['Bash(gh project field-list*)', 'Bash(gh project view*)', 'Bash(gh project item-edit*)']) assert.ok(allow.includes(rule), rule);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a resume with a PR line does the board step of the ship again when the project has a board', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const resume = between(pipelineOf(repo), '**Resume:**', '## Report protocol');
    assert.ok(resume.includes('does `skill-5-ship` Step 6.5 again'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- fresh sessions (plan 20261206-151536-handoff-default) ----
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const CHAIN_SLUG = '20261210-090000-order-notes';
const chainReport = (mode = 'pr', status = 'RUNNING', timeline = []) => [`# Auto-pipeline run: ${CHAIN_SLUG}`, '',
  `- **Plan**: .plans/${CHAIN_SLUG}.md`, `- **Mode**: ${mode} (made-up label)`, '- **Outcome**: running', '',
  `## Status: ${status}`, '', '## Timeline', '', '- 09:00:00 — preflight passed', ...timeline, ''].join('\n');
const CHAIN_FNS = ['now', 'sed_i', 'report_status', 'report_mode', 'set_report_line', 'is_final_status', 'sync_report_outcome', 'mark_ended_if_unfinished',
  'add_dir_args', 'deny_args', 'compact_instructions', 'session_dir', 'run_session_id', 'cut_lines', 'new_cut_line', 'phase_rank', 'next_fresh_phase', 'fresh_flag',
  'compact_window', 'lean_start', 'context_tokens', 'compact_skip', 'compact_session', 'run_suite_between', 'suite_cut_unfollowed', 'start_session'];
const COMPACTION_LINE = /compaction skipped:|session compacted|compaction failed/;

// A fake claude on a temp PATH. It records each prompt, prints an init line with a new session id,
// and for each kind of prompt does what FAKE_FIRST, FAKE_TEST, FAKE_VERIFY, FAKE_DOCUMENT or
// FAKE_FINISH say (a prompt with --suite-result= uses FAKE_AFTER_SUITE):
// "<status>;<1 = write the handoff file>;<Test|Verify|Document|Finish = add the cut line>;<test|verify|document|finish = add the suite cut line>",
// with no wait. With FAKE_INSERT_ABOVE=<heading line>, the suite cut line goes before that heading line
// (as run-report.mjs timeline puts it inside ## Timeline), else at the end of the file. A /compact prompt records the --resume id and "ENDED <AUTO_PIPELINE_RUN_ENDED or unset>".
// Each other prompt also records "WINDOW <CLAUDE_CODE_AUTO_COMPACT_WINDOW or unset>". With FAKE_TRANSCRIPT_DIR it
// writes a transcript. With FAKE_AUTO_COMPACT=<n>, session n compacts itself: after its init line it prints a
// compact_boundary line (trigger auto) and a second init line with the same session id, and adds the boundary
// to its transcript. Each call records "STRICT <prompt|compact> <yes|no>": yes when it got --strict-mcp-config.
const fakeClaude = (rec, report, handoff) => `#!/usr/bin/env bash
strict=no
for a in "$@"; do [ "$a" != --strict-mcp-config ] || strict=yes; done
if [ "\${2#/compact}" != "$2" ]; then
  echo "STRICT compact $strict" >> "${rec}"
  echo "ENDED \${AUTO_PIPELINE_RUN_ENDED:-unset}" >> "${rec}"
  while [ $# -gt 0 ]; do
    if [ "$1" = --resume ]; then
      echo "COMPACT $2" >> "${rec}"
      [ -z "\${FAKE_TRANSCRIPT_DIR:-}" ] || echo '{"type":"system","subtype":"compact_boundary","compactMetadata":{"postTokens":1000}}' >> "$FAKE_TRANSCRIPT_DIR/$2.jsonl"
    fi
    shift
  done
  exit 0
fi
printf 'PROMPT %s\\n' "$2" >> "${rec}"
printf 'WINDOW %s\\n' "\${CLAUDE_CODE_AUTO_COMPACT_WINDOW:-unset}" >> "${rec}"
echo "STRICT prompt $strict" >> "${rec}"
n="$(grep -c '^PROMPT ' "${rec}")"
id="sess-$n"
boundary='{"type":"system","subtype":"compact_boundary","compactMetadata":{"trigger":"auto","preTokens":200000,"postTokens":30000}}'
echo "{\\"type\\":\\"system\\",\\"subtype\\":\\"init\\",\\"session_id\\":\\"$id\\"}"
if [ "\${FAKE_AUTO_COMPACT:-}" = "$n" ]; then
  echo "$boundary"
  echo "{\\"type\\":\\"system\\",\\"subtype\\":\\"init\\",\\"session_id\\":\\"$id\\"}"
fi
if [ -n "\${FAKE_TRANSCRIPT_DIR:-}" ]; then
  mkdir -p "$FAKE_TRANSCRIPT_DIR"
  printf '%s\\n' "{\\"type\\":\\"user\\",\\"entrypoint\\":\\"sdk-cli\\",\\"message\\":{\\"content\\":\\"$2\\"}}" \\
    '{"type":"assistant","isSidechain":false,"message":{"usage":{"input_tokens":10,"cache_read_input_tokens":5000,"cache_creation_input_tokens":0}}}' > "$FAKE_TRANSCRIPT_DIR/$id.jsonl"
  [ "\${FAKE_AUTO_COMPACT:-}" != "$n" ] || echo "$boundary" >> "$FAKE_TRANSCRIPT_DIR/$id.jsonl"
fi
case "$2" in
  *--suite-result=*) act="\${FAKE_AFTER_SUITE:-}" ;;
  *--start-at=test*) act="\${FAKE_TEST:-}" ;;
  *--start-at=verify*) act="\${FAKE_VERIFY:-}" ;;
  *--start-at=document*) act="\${FAKE_DOCUMENT:-}" ;;
  *--start-at=finish*) act="\${FAKE_FINISH:-}" ;;
  *) act="\${FAKE_FIRST:-}" ;;
esac
[ -n "$act" ] || exit 0
IFS=';' read -r st file cut suite <<< "$act"
if [ -n "$st" ]; then sed -i.bak "s|^## Status: .*|## Status: $st|" "${report}"; rm -f "${report}.bak"; fi
if [ "$file" = 1 ]; then echo "# Handoff of session $n" > "${handoff}"; fi
if [ -n "$cut" ]; then echo "- $(date +%H:%M:%S) — handoff: written; $cut starts in a new session" >> "${report}"; fi
if [ -n "$suite" ]; then
  line="- $(date +%H:%M:%S) — handoff: written; suite full runs between sessions; then $suite continues (gate: final unit-suite run)"
  if [ -n "\${FAKE_INSERT_ABOVE:-}" ]; then
    FAKE_LINE="$line" awk -v h="$FAKE_INSERT_ABOVE" '$0 == h { print ENVIRON["FAKE_LINE"]; print ""; } { print }' "${report}" > "${report}.ins"
    mv "${report}.ins" "${report}"
  else
    echo "$line" >> "${report}"
  fi
fi
exit 0
`;

// The fake core scripts of the worktree: check-slot.mjs records its argv and the command line of
// its parent process, waits FAKE_SUITE_MS and exits FAKE_SUITE_EXIT; suite-mark.mjs records each
// call, "start" exits FAKE_START_EXIT, "record" prints "recorded 3 files" and exits FAKE_RECORD_EXIT.
// With FAKE_SUITE_COMMIT, check-slot.mjs makes an empty commit in the worktree while it runs.
// With FAKE_PIDFILE, check-slot.mjs records "PIDFILE <pid> alive|dead" of that file.
const fakeCheckSlot = (rec) => `import { appendFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
let parent = '';
try { parent = execFileSync('ps', ['-o', 'command=', '-p', String(process.ppid)], { encoding: 'utf8' }).trim(); } catch {}
appendFileSync(${JSON.stringify(rec)}, 'SLOT ' + process.argv.slice(2).join(' ') + '\\nPARENT ' + parent + '\\n');
if (process.env.FAKE_PIDFILE) {
  let pid = 'none', alive = false;
  try { pid = readFileSync(process.env.FAKE_PIDFILE, 'utf8').trim(); process.kill(Number(pid), 0); alive = true; } catch {}
  appendFileSync(${JSON.stringify(rec)}, 'PIDFILE ' + pid + ' ' + (alive ? 'alive' : 'dead') + '\\n');
}
console.log('fake suite');
if (process.env.FAKE_SUITE_COMMIT) execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '--allow-empty', '-m', 'during the suite']);
const ms = Number(process.env.FAKE_SUITE_MS || 0);
if (ms) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
process.exit(Number(process.env.FAKE_SUITE_EXIT || 0));
`;
const fakeSuiteMark = (rec) => `import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2);
let parent = '';
try { parent = execFileSync('ps', ['-o', 'command=', '-p', String(process.ppid)], { encoding: 'utf8' }).trim(); } catch {}
appendFileSync(${JSON.stringify(rec)}, 'MARK ' + args.join(' ') + '\\nMARKPARENT ' + parent + '\\n');
if (args[0] === 'start') process.exit(Number(process.env.FAKE_START_EXIT || 0));
if (args[0] === 'record') { console.log('recorded 3 files'); process.exit(Number(process.env.FAKE_RECORD_EXIT || 0)); }
`;

// a rendered repo, a worktree, a run folder and the fake claude; run() calls start_session and
// waits for the background block (its compaction line)
function chainSetup() {
  const c = bootstrapRepo();
  const home = path.join(c.dir, 'home'), bin = path.join(c.dir, 'bin'), wt = path.join(c.dir, 'wt'), runs = path.join(c.dir, 'runs');
  for (const d of [home, bin, wt, runs]) mkdirSync(d);
  const report = path.join(runs, `${CHAIN_SLUG}.md`), log = path.join(runs, `${CHAIN_SLUG}.log`);
  const handoff = path.join(runs, `${CHAIN_SLUG}-handoff.md`), rec = path.join(c.dir, 'rec'), suiteRec = path.join(c.dir, 'suite-rec');
  const result = path.join(runs, `${CHAIN_SLUG}-suite-result.txt`), suiteOut = path.join(runs, `${CHAIN_SLUG}-suite-full.out`);
  const tdir = path.join(home, '.claude/projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
  writeFileSync(path.join(bin, 'claude'), fakeClaude(rec, report, handoff), { mode: 0o755 });
  mkdirSync(path.join(wt, '.claude/scripts'), { recursive: true });
  writeFileSync(path.join(wt, '.claude/scripts/check-slot.mjs'), fakeCheckSlot(suiteRec));
  writeFileSync(path.join(wt, '.claude/scripts/suite-mark.mjs'), fakeSuiteMark(suiteRec));
  const base = `/skill-auto-pipeline ${CHAIN_SLUG}.md --report=${report} --stop-after=pr --base=main --fresh-sessions`;
  // pre: bash text that runs before start_session (for example a stub of next_fresh_phase)
  const run = ({ mode = 'pr', timeline = [], env = {}, prompt = base, chain = base, compact = 0, pre = '' } = {}) => {
    writeFileSync(report, chainReport(mode, 'RUNNING', timeline));
    writeFileSync(log, '');
    for (const f of [rec, handoff, suiteRec, result, suiteOut]) rmSync(f, { force: true });
    // the prompts and the report path go in through the environment, not the bash -c text: no
    // ancestor command line of the suite may hold "skill-auto-pipeline <slug>.md"
    const chainArg = chain === null ? '' : ' "$CHAIN_CHAIN"';
    const r = pipelineBash(c.repo, CHAIN_FNS,
      `REPO="${c.repo}"; COMPACT_MIN_TOKENS=${compact}; ALLOW_RULES=(); DENY_RULES=(); ${pre}\nstart_session "${wt}" "$CHAIN_PROMPT" "$CHAIN_REPORT" "$CHAIN_LOG" /dev/null${chainArg}`,
      { HOME: home, PATH: `${bin}:${process.env.PATH}`, CHAIN_PROMPT: prompt, CHAIN_CHAIN: chain ?? '', CHAIN_REPORT: report, CHAIN_LOG: log, ...env });
    assert.equal(r.status, 0, r.stderr);
    for (let i = 0; i < 150 && !COMPACTION_LINE.test(readFileSync(report, 'utf8')); i++) sleepMs(100);
    const out = readFileSync(report, 'utf8');
    assert.match(out, COMPACTION_LINE, `the background block ended\n${readFileSync(log, 'utf8')}`);
    const lines = existsSync(rec) ? readFileSync(rec, 'utf8').split('\n') : [];
    const suite = existsSync(suiteRec) ? readFileSync(suiteRec, 'utf8').split('\n') : [];
    return {
      out,
      prompts: lines.filter((l) => l.startsWith('PROMPT ')).map((l) => l.slice(7)),
      compacts: lines.filter((l) => l.startsWith('COMPACT ')).map((l) => l.slice(8)),
      // CLAUDE_CODE_AUTO_COMPACT_WINDOW of each prompt, AUTO_PIPELINE_RUN_ENDED of each /compact call
      windows: lines.filter((l) => l.startsWith('WINDOW ')).map((l) => l.slice(7)),
      ended: lines.filter((l) => l.startsWith('ENDED ')).map((l) => l.slice(6)),
      // "<prompt|compact> <yes|no>" of each claude call: yes when it got --strict-mcp-config
      strict: lines.filter((l) => l.startsWith('STRICT ')).map((l) => l.slice(7)),
      log: readFileSync(log, 'utf8'),
      // the calls of the fake core scripts, in order: "SLOT <argv>", "MARK <argv>"
      suite: suite.filter((l) => l.startsWith('SLOT ') || l.startsWith('MARK ')),
      pidfile: suite.filter((l) => l.startsWith('PIDFILE ')).map((l) => l.slice(8)),
      parents: suite.filter((l) => l.startsWith('PARENT ')).map((l) => l.slice(7)),
      // the parent command lines of the suite-mark calls (start, record)
      markParents: suite.filter((l) => l.startsWith('MARKPARENT ')).map((l) => l.slice(11)),
      result: existsSync(result) ? readFileSync(result, 'utf8') : null,
    };
  };
  return { ...c, run, base, handoff, report, result, suiteOut, suiteRec, wt, tdir, runs };
}
const PR_FAKE = { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' };
const freshLines = (out) => out.split('\n').filter((l) => / — fresh session for (verify|document) started$/.test(l));

test('fresh sessions, mode pr: three sessions in order (verify, then document), and the run ends at PR OPEN, not ENDED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: PR_FAKE });
  assert.deepEqual(r.prompts, [s.base, `${s.base} --start-at=verify --handoff=${s.handoff}`, `${s.base} --start-at=document --handoff=${s.handoff}`]);
  assert.equal(freshLines(r.out).length, 2, r.out);
  assert.ok(r.out.indexOf('fresh session for verify started') < r.out.indexOf('fresh session for document started'));
  assert.match(r.out, /^## Status: PR OPEN — https:\/\/github\.com\/acme\/acme-api\/pull\/812$/m);
  assert.doesNotMatch(r.out, /ENDED/);
  // the fake writes its cut line in the same second as the session start: the cut does not depend on a file time
});

test('fresh sessions, mode verify: two sessions, no document session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ mode: 'verify', env: { ...PR_FAKE, FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].endsWith(`--start-at=verify --handoff=${s.handoff}`));
  assert.ok(!r.prompts.some((p) => p.includes('--start-at=document')));
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  assert.doesNotMatch(r.out, /ENDED/);
});

test('fresh sessions: an early exit (a cut line but status RUNNING) starts no third session and ends ENDED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...PR_FAKE, FAKE_VERIFY: 'RUNNING;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED — session exited before finishing; Resume$/m);
});

test('fresh sessions: the first session with no earlier cut line still starts the verify session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { FAKE_FIRST: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].includes('--start-at=verify'));
});

test('fresh sessions: no new cut line, no handoff file, or no chain prompt → one session only', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // an old cut line of an earlier session stays in the report; this session adds none
  let r = s.run({ timeline: ['- 08:00:00 — handoff: written; Verify starts in a new session'], env: { FAKE_FIRST: 'TESTED;1;' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED — session exited before finishing; Resume$/m);
  // a cut line but no handoff file
  r = s.run({ env: { FAKE_FIRST: 'TESTED;0;Verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  // five arguments (AUTO_PIPELINE_FRESH_SESSIONS=0): set -u does not stop the block
  r = s.run({ chain: null, env: { FAKE_FIRST: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.equal(freshLines(r.out).length, 0);
});

test('fresh sessions go only forward: verify once, and document never twice', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let r = s.run({ env: { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // a resume after Verify: the first session ends at VERIFIED, the document session ends at VERIFIED again
  r = s.run({ prompt: `${s.base} --resume — RESUME MODE`, env: { FAKE_FIRST: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'VERIFIED;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].endsWith(`--start-at=document --handoff=${s.handoff}`));
  assert.match(r.out, /^## Status: ENDED/m);
});

test('fresh sessions: only the last session of the chain is compacted', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(r.compacts, ['sess-3']);
  assert.match(r.out, /session compacted 5k -> 1k \(session sess-3\)/);
});

test('lean start in the launcher: --strict-mcp-config on each claude -p call and the /compact call, one Timeline line; AUTO_PIPELINE_LEAN_START=0 drops both', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const leanLines = (out) => out.split('\n').filter((l) => / — lean start: /.test(l)).map((l) => l.replace(/^.* — /, ''));
  let r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir, AUTO_PIPELINE_LEAN_START: '' } });
  assert.deepEqual(r.strict, ['prompt yes', 'prompt yes', 'prompt yes', 'compact yes']);
  assert.deepEqual(leanLines(r.out), ['lean start: on']);
  r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir, AUTO_PIPELINE_LEAN_START: '0' } });
  assert.deepEqual(r.strict, ['prompt no', 'prompt no', 'prompt no', 'compact no']);
  assert.deepEqual(leanLines(r.out), ['lean start: off (AUTO_PIPELINE_LEAN_START=0)']);
});

const windowLines = (out) => out.split('\n').filter((l) => / — compaction window: /.test(l));

test('compaction window: every session gets 200000 by default, and one Timeline line per launch; 0 turns it off', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const off = { AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '' };
  let r = s.run({ env: { ...PR_FAKE, ...off } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(r.windows, ['200000', '200000', '200000']);
  assert.deepEqual(windowLines(r.out).map((l) => l.replace(/^.* — /, '')), ['compaction window: 200k (AUTO_PIPELINE_COMPACT_WINDOW)']);
  // the window line comes before "pipeline session started", not in a race with it
  assert.ok(r.out.indexOf('compaction window: ') < r.out.indexOf('pipeline session started'), r.out);
  // off: no env var, also when the caller's shell has one
  r = s.run({ env: { ...PR_FAKE, ...off, AUTO_PIPELINE_COMPACT_WINDOW: '0', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000' } });
  assert.deepEqual(r.windows, ['unset', 'unset', 'unset']);
  assert.deepEqual(windowLines(r.out).map((l) => l.replace(/^.* — /, '')), ['compaction window: off (AUTO_PIPELINE_COMPACT_WINDOW=0)']);
});

test('big-file rule: one Timeline line per launch, on by default and off with AUTO_PIPELINE_BIG_FILE_RULE=0', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const ruleLines = (out) => out.split('\n').filter((l) => / — big-file rule: /.test(l)).map((l) => l.replace(/^.* — /, ''));
  const clean = { AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_BIG_FILE_RULE: '' };
  let r = s.run({ env: { ...PR_FAKE, ...clean } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(ruleLines(r.out), ['big-file rule: on (over 800 lines, max 200-line ranges)']);
  assert.ok(r.out.indexOf('big-file rule: ') < r.out.indexOf('pipeline session started'), r.out);
  r = s.run({ env: { ...PR_FAKE, ...clean, AUTO_PIPELINE_BIG_FILE_RULE: '0' } });
  assert.deepEqual(ruleLines(r.out), ['big-file rule: off (AUTO_PIPELINE_BIG_FILE_RULE=0)']);
});

test('an automatic compaction inside a session keeps its id: the end-of-run compaction resumes it, with AUTO_PIPELINE_RUN_ENDED=1', { skip: NO_JQ }, (t) => {
  // regression guards: they pass on the code before the compaction window, and fail when the id
  // logic reads the compact_boundary or the second init line as a new session
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let r = s.run({ compact: 1, env: { FAKE_AUTO_COMPACT: '1', FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.match(r.log, /"subtype":"compact_boundary"/);
  assert.deepEqual(r.compacts, ['sess-1']);
  assert.deepEqual(r.ended, ['1']);
  // a chain of two sessions: the first one compacts itself, the end-of-run compaction resumes the second
  r = s.run({ mode: 'verify', compact: 1, env: { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;1;', FAKE_AUTO_COMPACT: '1', FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.deepEqual(r.compacts, ['sess-2']);
});

test('the rendered skills: skill-2-implement writes Step lines with --report, and skill-auto-pipeline passes --report to it', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const impl = readFileSync(path.join(repo, '.claude/skills/skill-2-implement/SKILL.md'), 'utf8');
    for (const want of ['--report=<abs-path>', "run-report.mjs timeline --report <report> --line 'Step <n>: done", "--line 'Step <n>: skipped"]) assert.ok(impl.includes(want), want);
    const pipe = pipelineOf(repo);
    assert.ok(pipe.includes('/skill-2-implement <plan-file> --unattended --report=<report>'));
    assert.ok(pipe.includes('A compaction is no cut'));
    // the decided-in-the-plan steps of the policy also write their Step lines
    assert.ok(pipe.includes('write the `Step <n>: done` line of each such step'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('next_fresh_phase, fresh_args, cut_lines and new_cut_line alone', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const cut = (p) => `- 09:30:00 — handoff: written; ${p} starts in a new session`;
  // before: the cut lines before the session (written to the copy file); text: the whole report in place of chainReport
  const copy = path.join(s.dir, 'cuts-before.txt');
  const phase = (mode, status, timeline, { before = [], started = '', file = true, text = null } = {}) => {
    writeFileSync(s.report, text ?? chainReport(mode, status, timeline));
    writeFileSync(copy, before.map((l) => `${l}\n`).join(''));
    if (file) writeFileSync(s.handoff, '# Handoff\n'); else rmSync(s.handoff, { force: true });
    const r = pipelineBash(s.repo, ['report_status', 'report_mode', 'cut_lines', 'new_cut_line', 'phase_rank', 'next_fresh_phase'],
      `next_fresh_phase "${s.report}" "${s.handoff}" "${copy}" "${started}"; echo "|rc=$?"`);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  assert.equal(phase('pr', 'TESTED', [cut('Verify')]), 'verify\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { started: 'verify' }), '|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { started: 'document' }), '|rc=0');
  assert.equal(phase('commit', 'VERIFIED', [cut('Document')]), 'document\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document')], { started: 'verify' }), 'document\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document')], { started: 'verify document' }), '|rc=0');
  assert.equal(phase('verify', 'VERIFIED', [cut('Document')]), '|rc=0');
  assert.equal(phase('pr', 'VERIFIED — AWAITING REVIEW', [cut('Document')]), '|rc=0');
  assert.equal(phase('pr', 'BLOCKED: x', [cut('Verify')]), '|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { before: [cut('Verify')] }), '|rc=0', 'no new cut line');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { file: false }), '|rc=0', 'no handoff file');
  // the cuts of every step and the suite cut
  const suiteCut = (p) => `- 09:40:00 — handoff: written; suite full runs between sessions; then ${p} continues (gate: final unit-suite run)`;
  assert.equal(phase('pr', 'IMPLEMENTED', [cut('Test')]), 'test\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Test')]), '|rc=0', 'Test starts with status TESTED');
  assert.equal(phase('pr', 'PR OPEN — https://github.com/acme/acme-api/pull/812', [cut('Finish')], { started: 'test verify document' }), 'finish\n|rc=0');
  assert.equal(phase('commit', 'PR OPEN — x', [cut('Finish')]), '|rc=0', 'Finish starts in mode commit');
  assert.equal(phase('pr', 'RUNNING', [cut('Finish')]), '|rc=0', 'Finish starts with a status that is not PR OPEN');
  assert.equal(phase('verify', 'VERIFIED', [cut('Document')]), '|rc=0', 'Document starts in mode verify');
  assert.equal(phase('verify', 'RUNNING', [suiteCut('verify')], { started: 'test verify' }), 'suite:verify\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [suiteCut('document')], { started: 'test verify document' }), 'suite:document\n|rc=0');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { started: 'document suite:document' }), '|rc=0', 'one suite cut per chain');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('test')], { started: 'document' }), '|rc=0', 'a suite cut never goes back');
  for (const st of ['FAILED: test', 'BLOCKED: x', 'NEEDS DECISION — 1 questions', 'ENDED — session exited before finishing; Resume']) {
    assert.equal(phase('pr', st, [suiteCut('document')]), '|rc=0', st);
  }
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { before: [suiteCut('document')] }), '|rc=0', 'suite cut: no new cut line');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { file: false }), '|rc=0', 'suite cut: no handoff file');
  // the newest cut line wins over an older line of another kind
  assert.equal(phase('pr', 'VERIFIED', [cut('Verify'), cut('Document')], { started: 'verify' }), 'document\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify'), cut('Document')]), '|rc=0', 'the newest line is Document starts, the status is TESTED');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document'), suiteCut('document')], { started: 'document' }), 'suite:document\n|rc=0');
  // a step after a suite re-entry of an earlier phase goes on forward
  assert.equal(phase('pr', 'PR OPEN — x', [cut('Finish')], { started: 'document suite:document' }), 'finish\n|rc=0');
  // (a) the web report shape: run-report.mjs timeline puts the suite cut inside ## Timeline, above the
  // older cut lines that a launcher or an Edit appended after ## Implementation
  const web = (status) => [chainReport('pr', status, [suiteCut('document')]).trimEnd(), '', '## Implementation', '', '- files: 2 changed',
    cut('Verify'), cut('Document'), ''].join('\n');
  const older = [cut('Verify'), cut('Document')];
  assert.equal(phase('pr', '', [], { text: web('DOCUMENTED'), before: older, started: 'test verify document' }), 'suite:document\n|rc=0', 'the cut line the session added');
  // (b) the same report with an empty copy: the last cut line of the file (Document starts) and DOCUMENTED → nothing
  assert.equal(phase('pr', '', [], { text: web('DOCUMENTED'), before: [], started: 'test verify document' }), '|rc=0');
  const newCut = (copyArg) => {
    const r = pipelineBash(s.repo, ['cut_lines', 'new_cut_line'], `new_cut_line "${s.report}" "${copyArg}"; echo "|rc=$?"`);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  // (d) a missing and an empty copy file: the last cut line of the file
  writeFileSync(s.report, web('DOCUMENTED'));
  assert.equal(newCut(path.join(s.dir, 'no-copy.txt')), `${cut('Document')}\n|rc=0`);
  writeFileSync(copy, '');
  assert.equal(newCut(copy), `${cut('Document')}\n|rc=0`);
  // (e) the same text twice (the same second), the copy holds it once: the second copy is new
  writeFileSync(s.report, chainReport('pr', 'TESTED', [cut('Verify'), cut('Verify')]));
  writeFileSync(copy, `${cut('Verify')}\n`);
  assert.equal(newCut(copy), `${cut('Verify')}\n|rc=0`);
  // (f) the copy holds every cut line: nothing
  writeFileSync(copy, `${cut('Verify')}\n${cut('Verify')}\n`);
  assert.equal(newCut(copy), '|rc=0');

  // an empty value counts as unset (${...:-1}), so the caller's environment cannot change the default
  const fresh = (args, env = {}) => {
    const r = pipelineBash(s.repo, ['fresh_flag', 'fresh_args'], `printf '[%s]' "$(fresh_args ${args})"`, { AUTO_PIPELINE_FRESH_SESSIONS: '', ...env });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  writeFileSync(s.handoff, '# Handoff\n');
  const gone = path.join(s.dir, 'none-handoff.md');
  const unset = { ...process.env };
  delete unset.AUTO_PIPELINE_FRESH_SESSIONS;
  assert.equal(fresh(`"${s.handoff}"`), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}" resume`), `[ --fresh-sessions=all --handoff=${s.handoff}]`);
  assert.equal(fresh(`"${gone}" resume`), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}" resume`, { AUTO_PIPELINE_FRESH_SESSIONS: '0' }), '[]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '0' }), '[]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: 'yes' }), '[ --fresh-sessions=all]', 'any other value keeps the default');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '1' }), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '3' }), '[ --fresh-sessions]', '3 = the three-session chain');
  assert.equal(fresh(`"${s.handoff}" resume`, { AUTO_PIPELINE_FRESH_SESSIONS: '3' }), `[ --fresh-sessions --handoff=${s.handoff}]`);
  // no old suite result on a resume: only the chain's next session gets --suite-result
  writeFileSync(s.result, 'exit: 1\n');
  assert.doesNotMatch(fresh(`"${s.handoff}" resume`), /--suite-result/);
  // the variable unset and one argument only: no unbound variable under set -u
  const src = readFileSync(path.join(s.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const fn = (name) => src.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0];
  const r = spawnSync('bash', ['-c', `set -euo pipefail\n${fn('fresh_flag')}\n${fn('fresh_args')}\nprintf '[%s]' "$(fresh_args "${s.handoff}")"`],
    { encoding: 'utf8', env: unset });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '[ --fresh-sessions=all]');
  const flag = (v) => {
    const f = pipelineBash(s.repo, ['fresh_flag'], `printf '[%s]' "$(fresh_flag)"; echo "|rc=$?"`, { AUTO_PIPELINE_FRESH_SESSIONS: v });
    assert.equal(f.status, 0, f.stderr);
    return f.stdout.trim();
  };
  assert.equal(flag(''), '[ --fresh-sessions=all]|rc=0');
  assert.equal(flag('1'), '[ --fresh-sessions=all]|rc=0');
  assert.equal(flag('3'), '[ --fresh-sessions]|rc=0');
  assert.equal(flag('0'), '[]|rc=0');

  const cuts = (timeline) => {
    writeFileSync(s.report, chainReport('pr', 'TESTED', timeline));
    const c = pipelineBash(s.repo, ['cut_lines'], `cut_lines "${s.report}"; echo "|rc=$?"`);
    assert.equal(c.status, 0, c.stderr);
    return c.stdout.trim();
  };
  assert.equal(cuts([]), '|rc=0');
  assert.equal(cuts([cut('Verify'), cut('Document')]), `${cut('Verify')}\n${cut('Document')}\n|rc=0`);
  // a Timeline line with other text before the cut text counts too
  const mixed = '- 09:30:00 — status TESTED; handoff: written; Verify starts in a new session';
  assert.equal(cuts([mixed]), `${mixed}\n|rc=0`);
  // (c) a missing report: nothing, exit 0
  const missing = pipelineBash(s.repo, ['cut_lines'], `cut_lines "${path.join(s.dir, 'no-report.md')}"; echo "|rc=$?"`);
  assert.equal(missing.stdout.trim(), '|rc=0', missing.stderr);
});

test('the launch and resume lines pass --fresh-sessions, the launch drops an old handoff file, and the script parses', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const starts = src.split('\n').filter((l) => l.includes('start_session "$wt" "/skill-auto-pipeline $plan_base'));
    assert.equal(starts.length, 2, 'the two start_session prompt lines stay two');
    for (const l of starts) assert.ok(l.includes('$related_arg$fresh_arg'), l);
    const resume = src.slice(src.indexOf('# --- subcommand: resume'), src.indexOf('# --- launch'));
    const launch = src.slice(src.indexOf('# --- launch'));
    assert.ok(resume.includes('fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md" resume)"'));
    assert.ok(launch.includes('fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md")"'));
    assert.ok(launch.includes('  drop_suite_marks "$slug"\n  # a run never reads the handoff file of an earlier run\n  rm -f "$RUNS_DIR/$slug-handoff.md"\n'));
    assert.ok(launch.includes('  rm -f "$RUNS_DIR/$slug-handoff.md"\n  rm -f "$RUNS_DIR/$slug-suite-full.out" "$RUNS_DIR/$slug-suite-result.txt"\n'), 'the launch drops an old suite result');
    const cleanup = src.slice(src.indexOf('# --- subcommand: cleanup'), src.indexOf('# --- subcommand: resume'));
    assert.ok(cleanup.includes('rm -f "$RUNS_DIR/$slug-suite-full.out" "$RUNS_DIR/$slug-suite-result.txt"'));
    for (const part of [resume, launch]) assert.match(part, /"\$report" "\$log" "\$run_settings" "\$chain"/);
    // the launch chain prompt is the launch prompt itself, set only when fresh sessions are on
    assert.ok(launch.includes('  [ -z "$fresh_arg" ] || chain="/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$BASE_BRANCH$related_arg$fresh_arg"\n'));
    assert.ok(resume.includes('--base=$BASE_BRANCH$related_arg$(fresh_flag)"'), 'the resume chain prompt has no --resume and no --handoff');
    // the resume guard sees a live session and a live suite between two sessions
    assert.ok(resume.includes('pgrep -f "claude -p /skill-auto-pipeline $plan_base"'));
    assert.ok(resume.includes('pgrep -f "auto-pipeline suite: /skill-auto-pipeline $plan_base"'));
    assert.ok(resume.includes('A suite run between two sessions of $slug is still running.'));
    // the suite keeps sh (and its mark) in ps
    const suiteFn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
    assert.ok(suiteFn.includes(`local tag="auto-pipeline suite: /skill-auto-pipeline $(basename "$2")"`));
    assert.ok(suiteFn.includes(`sh -c 'node .claude/scripts/check-slot.mjs full; exit $?' "$tag"`));
    // the rendered answers have a version file: the start line carries it, and no @@ is left
    assert.ok(suiteFn.includes('node .claude/scripts/suite-mark.mjs start full --report "$2" --base "origin/$BASE_BRANCH" --version-file "package.json"'));
    assert.doesNotMatch(src, /@@/);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a version bump the suite-mark start line of run_suite_between has no --version-file', () => {
  const { dir, repo } = bootstrapRepo((p) => { delete p.changelog.versionFile; return p; });
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const suiteFn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
    assert.ok(suiteFn.includes('node .claude/scripts/suite-mark.mjs start full --report "$2" --base "origin/$BASE_BRANCH" )'), suiteFn);
    assert.doesNotMatch(suiteFn, /--version-file/);
    assert.doesNotMatch(src, /@@/);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pilot parts are gone: no pilot text in the rendered files, no pilot script, and the usage names AUTO_PIPELINE_FRESH_SESSIONS', () => {
  const on = bootstrapRepo(webUi), noLog = bootstrapRepo((p) => { p.modules.changelog = false; return p; });
  try {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const bad = [/\bpilot\b/i, /PILOT_GH_READONLY_TOKEN/, /before-verify/, /before-ship/, /ship-checked/, /ship: checks done/, /<sha>\.\.HEAD/, /pinned base/i];
    for (const r of [on.repo, noLog.repo]) {
      const files = walk(path.join(r, '.claude'));
      assert.ok(files.length > 20, 'positive control: the rendered files are read');
      for (const file of files) {
        const text = readFileSync(file, 'utf8');
        for (const re of bad) assert.doesNotMatch(text, re, `${file}: ${re}`);
      }
      // the base-merge search of the ship step stays
      const merged = between(skillOf(r, 'skill-5-ship'), '**After a merge that brought commits**', 'When a check changes a tracked file');
      for (const s of ['`git rev-list --merges origin/<base>..HEAD`', '`git merge-base --is-ancestor <m>^2 origin/<base>`']) assert.ok(merged.includes(s), s);
    }
    const root = path.resolve(SKILL, '../..');
    assert.doesNotMatch(readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /handoff-pilot/);
    assert.ok(!existsSync(path.join(root, 'scripts/handoff-pilot.mjs')));
    const usage = spawnSync('bash', [path.join(on.repo, '.claude/scripts/auto-pipeline.sh'), '--help'], { cwd: on.repo, encoding: 'utf8' });
    assert.match(usage.stdout, /AUTO_PIPELINE_FRESH_SESSIONS: unset or 1 \(default\) = every step starts in a fresh session/);
    assert.match(usage.stdout, /; 3 = three sessions \(verify and ship fresh, the suite in the session\);/);
    assert.match(usage.stdout, /^0 = one session for the whole run\.$/m);
    const last = usage.stdout.trimEnd().split('\n').pop();
    assert.equal(last, 'A failure stops the launch with the reason, before the headless session starts.', 'the sed range ends at the last header line');
  } finally { for (const d of [on.dir, noLog.dir]) rmSync(d, { recursive: true, force: true }); }
});

test('the rendered skill-auto-pipeline has the Fresh sessions section, its options and both cut lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const sap = pipelineOf(repo);
    const hint = sap.match(/^argument-hint: .*$/m)[0];
    for (const o of ['[--fresh-sessions[=all]]', '[--start-at=test|verify|document|finish]', '[--handoff=<abs-path>]', '[--suite-result=<abs-path>]']) assert.ok(hint.includes(o), o);
    const step0 = between(sap, '## Step 0', '**Resume:**');
    for (const o of ['see **Fresh sessions** in this file', '`--fresh-sessions` or `--fresh-sessions=all`', '`--start-at=test|verify|document|finish`', '`--handoff=<path>`', '`--suite-result=<path>`', 'skipped with `--resume` and with `--start-at`']) assert.ok(step0.includes(o), o);
    assert.ok(sap.includes('nobody is there to say "continue". Only exception: the cuts of **Fresh sessions** (also the suite cut).'));
    assert.ok(sap.includes('`--suite-result` means a resume: apply these rules, then see **Fresh sessions** in this file and `unit-suite.md`, `## Suite cut entry (fresh sessions)`.'));
    assert.ok(sap.includes('With `--handoff`, read the handoff file first, then the report. Take `git diff --stat` and the state of the findings from the tree and the report, not from the handoff file'));
    assert.ok(sap.includes('a cut comes only after a phase that ran in this session'));
    // each cut rule is in the file of the phase where the cut happens
    const part = (f) => readF(repo, `.claude/skills/skill-auto-pipeline/${f}`);
    assert.ok(part('phase-implement-test.md').includes('`handoff: written; Verify starts in a new session`'));
    for (const s of ['`handoff: written; Document starts in a new session`', 'In `--stop-after=commit` or `pr`, after the Verify phase',
      'In `--stop-after=verify`, after the Verify phase: rewrite the handoff file']) assert.ok(part('phase-verify.md').includes(s), s);
    const fresh = between(sap, '## Fresh sessions', '## Report protocol');
    for (const s of [
      'the report wins', 'AUTO_PIPELINE_FRESH_SESSIONS=0', 'A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut',
      'An open owner question of the Implement phase in the handoff file counts as reported by `/skill-2-implement`', 'it sets `NEEDS DECISION`, not cut (b)', '<report dir>/<slug>-handoff.md', 'the browser-retest scope', 'each rewrite replaces the whole file']) assert.ok(fresh.includes(s), s);
    assert.ok(sap.includes('After the last session of the run, the launcher compacts it'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the rendered skill-auto-pipeline has the cuts of every step, the suite cut and the suite result', () => {
  const on = bootstrapRepo(), off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const sap = pipelineOf(on.repo);
    const fresh = between(sap, '## Fresh sessions', '## Report protocol');
    for (const s of ['`--fresh-sessions=all`', 'AUTO_PIPELINE_FRESH_SESSIONS=3', '`- **Suite gate**: <gate>`',
      '`--start-at=test` skips the Implement phase', '`--start-at=finish` skips items 1–7 and starts at item 7.5',
      'With `--suite-result`, the entry point of cut (e) (`unit-suite.md`) wins over "run from that phase".',
      'A session with plain `--fresh-sessions` writes no cut (0), (d) or (e) line']) assert.ok(fresh.includes(s), s);
    // the cut lines are in the file of the phase where the cut happens; the suite cut entry is in unit-suite.md
    const part = (f) => readF(on.repo, `.claude/skills/skill-auto-pipeline/${f}`);
    for (const s of ['`handoff: written; Test starts in a new session`', '`handoff: written; Verify starts in a new session`']) assert.ok(part('phase-implement-test.md').includes(s), s);
    assert.ok(part('phase-verify.md').includes('`handoff: written; Document starts in a new session`'));
    assert.ok(part('phase-ship-finish.md').includes('`handoff: written; Finish starts in a new session`'));
    const units = part('unit-suite.md');
    assert.ok(units.includes('\n## Suite cut entry (fresh sessions)\n'));
    const entry = units.slice(units.indexOf('\n## Suite cut entry (fresh sessions)\n'));
    for (const s of ['to the section **If `--stop-after=verify`** of `phase-verify.md`', 'to item 6 (Commit) of `phase-document-commit.md`', 'to item 5.2 (Which case) of `phase-document-commit.md`']) assert.ok(entry.includes(s), s);
    const final = between(sap, '- **Final run**', '- **Flaky rule**');
    const suiteResult = final.indexOf('**Suite result**'), suiteCut = final.indexOf('**Suite cut**'), before = final.indexOf('Right before it, run:');
    assert.ok(suiteResult > 0 && suiteCut > suiteResult && before > suiteCut, 'both paragraphs come before "Right before it, run:"');
    for (const s of ['`suite result read: exit 1`', 'its `exit:` is exactly 1', 'its `head:` equals `git rev-parse HEAD`',
      '`git status --porcelain` lists no file that ships (a clean tree', 'a result already read',
      'the suite is green only when that `record` exits 0',
      'the gate is `final unit-suite run`', 'the report has no line with `suite full runs between sessions` yet',
      'the command of the AGENTS.md "Test (full)" row is `node .claude/scripts/check-slot.mjs full`',
      'in `--stop-after=pr`, `git status --porcelain` lists no file that ships',
      'do not run `suite-mark.mjs start` or "Test (full)" yourself',
      '`handoff: written; suite full runs between sessions; then <phase> continues (gate: <gate>)`']) assert.ok(final.includes(s), s);
    // without the decision-sheet module: no finish cut, and the pr entry point is the Ship item
    const sapOff = pipelineOf(off.repo);
    assert.doesNotMatch(sapOff, /Finish starts/);
    assert.doesNotMatch(sapOff, /--start-at=finish` skips/);
    assert.ok(sapOff.includes('in `--stop-after=pr`, to item 7 (Ship)'));
    for (const t of [sap, sapOff]) assert.doesNotMatch(t, /@@/);
  } finally { for (const d of [on.dir, off.dir]) rmSync(d, { recursive: true, force: true }); }
});

const STEP_FAKE = {
  FAKE_FIRST: 'IMPLEMENTED;1;Test', FAKE_TEST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document',
  FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;1;Finish', FAKE_FINISH: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;',
};
// the document session ends at the suite cut; the session after the suite opens the PR and cuts to finish
const SUITE_FAKE = { ...STEP_FAKE, FAKE_DOCUMENT: 'VERIFIED;1;;document', FAKE_AFTER_SUITE: 'PR OPEN — https://github.com/acme/acme-api/pull/812;1;Finish' };
const ALL = (s) => s.base.replace(/--fresh-sessions$/, '--fresh-sessions=all');

test('fresh sessions=all, mode pr: five sessions in order (test, verify, document, finish), and the run ends at PR OPEN', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const b = ALL(s);
  const r = s.run({ prompt: b, chain: b, env: STEP_FAKE });
  assert.deepEqual(r.prompts, [b, ...['test', 'verify', 'document', 'finish'].map((p) => `${b} --start-at=${p} --handoff=${s.handoff}`)]);
  assert.deepEqual(r.out.split('\n').filter((l) => / — fresh session for \w+ started$/.test(l)).map((l) => l.replace(/.* for (\w+) started$/, '$1')), ['test', 'verify', 'document', 'finish']);
  assert.match(r.out, /^## Status: PR OPEN — https:\/\/github\.com\/acme\/acme-api\/pull\/812$/m);
  assert.doesNotMatch(r.out, /ENDED/);
  assert.deepEqual(r.suite, [], 'no suite cut, no suite run');
});

test('suite cut, green: the launcher wraps check-slot.mjs full in suite-mark start and record, then re-enters document with --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const answers = JSON.parse(readFileSync(path.join(s.repo, '.claude/bootstrap.json'), 'utf8'));
  const r = s.run({ env: SUITE_FAKE });
  const vf = answers.changelog?.versionFile ? ` --version-file ${answers.changelog.versionFile}` : '';
  assert.deepEqual(r.suite, [`MARK start full --report ${s.report} --base origin/${answers.git.base}${vf}`, 'SLOT full', `MARK record full --report ${s.report}`]);
  for (const l of ['suite full between sessions: started', 'suite mark: full recorded (recorded 3 files)', `suite full between sessions: exit 0 — ${s.result}`, 'fresh session for document started (suite result)']) {
    assert.ok(r.out.includes(l), l);
  }
  assert.match(r.result, /^exit: 0$/m);
  assert.ok(r.result.includes(`output: ${s.suiteOut}\n`));
  assert.match(r.result, /^mark: recorded 3 files$/m);
  assert.match(r.result, /^head: /m);
  assert.match(r.result, /^fake suite$/m, 'the last output lines');
  assert.equal(r.prompts.length, 6, r.prompts.join('\n'));
  assert.equal(r.prompts[4], `${s.base} --start-at=document --handoff=${s.handoff} --suite-result=${s.result}`);
  assert.equal(r.prompts[5], `${s.base} --start-at=finish --handoff=${s.handoff}`);
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite cut, red: no record call, the result says exit 1, and the next session still gets --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_EXIT: '1' } });
  assert.ok(!r.suite.some((l) => l.startsWith('MARK record')), r.suite.join('\n'));
  assert.ok(r.suite.includes('SLOT full'));
  assert.match(r.result, /^exit: 1$/m);
  assert.match(r.result, /^mark: none \(failed run\)$/m);
  assert.ok(r.out.includes(`suite full between sessions: exit 1 — ${s.result}`));
  assert.ok(r.prompts[4].endsWith(`--suite-result=${s.result}`));
});

test('suite cut: the result names the commit the suite started on, not a commit made while it ran', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...a], { cwd: s.wt, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'before the suite');
  const before = git('rev-parse', 'HEAD');
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_EXIT: '1', FAKE_SUITE_COMMIT: '1' } });
  const after = git('rev-parse', 'HEAD');
  assert.notEqual(after, before, 'the fake suite made a commit');
  assert.ok(r.result.includes(`head: ${before}\n`), r.result);
});

test('suite cut: the suite between sessions runs under caffeinate -i, so the Mac stays awake', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const caff = path.join(s.dir, 'caff-rec');
  // a fake caffeinate first on PATH: it records its arguments and runs the command after -i
  writeFileSync(path.join(s.dir, 'bin', 'caffeinate'), `#!/bin/bash\necho "CAFF $*" >> "${caff}"\nshift\nexec "$@"\n`, { mode: 0o755 });
  const r = s.run({ env: SUITE_FAKE });
  assert.ok(r.suite.includes('SLOT full'), r.suite.join('\n'));
  const calls = readFileSync(caff, 'utf8').split('\n');
  assert.ok(calls.some((l) => l.startsWith('CAFF -i sh -c node .claude/scripts/check-slot.mjs full; exit $?')), calls.join('\n'));
});

test('suite cut: a failed suite-mark start runs no suite, and the chain goes on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_START_EXIT: '2' } });
  assert.ok(!r.suite.some((l) => l.startsWith('SLOT')), r.suite.join('\n'));
  assert.match(r.result, /^exit: not run \(suite-mark start exit 2\)$/m);
  assert.match(r.result, /^mark: none \(start failed\)$/m);
  assert.ok(r.out.includes(`suite full between sessions: exit not run — ${s.result}`));
  assert.ok(r.prompts[4].endsWith(`--suite-result=${s.result}`));
  assert.ok(r.prompts[5].includes('--start-at=finish'), 'the background block did not stop under set -e');
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite cut: a failed record writes "not recorded", and the chain goes on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_RECORD_EXIT: '2' } });
  assert.ok(r.out.includes('suite mark: full not recorded (recorded 3 files)'));
  assert.match(r.result, /^exit: 0$/m);
  assert.match(r.result, /^mark: none \(record exit 2\)$/m);
  assert.ok(r.prompts[5].includes('--start-at=finish'));
});

test('the suite between sessions is live for the dashboard: its parent sh carries the pipelineLive() mark', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const mark = `skill-auto-pipeline ${CHAIN_SLUG}.md`;
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_MS: '500' } });
  assert.equal(r.parents.length, 1, r.suite.join('\n'));
  assert.match(r.parents[0], /^sh -c /);
  assert.ok(r.parents[0].includes(`auto-pipeline suite: /${mark}`), r.parents[0]);
  // suite-mark start and record run under the same mark, so no gap shows the run as stopped
  assert.equal(r.markParents.length, 2, r.suite.join('\n'));
  for (const p of r.markParents) assert.ok(p.includes(`auto-pipeline suite: /${mark}`), p);
  // negative control: without "; exit $?" sh replaces itself with node, and the mark is gone
  const src = readFileSync(path.join(s.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const fn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
  const broken = fn.replace("check-slot.mjs full; exit $?'", "check-slot.mjs full'");
  assert.notEqual(broken, fn, 'the copy changed');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const now = src.match(/^now\(\) \{.*\}$/m)[0];
  writeFileSync(s.report, chainReport('pr', 'RUNNING'));
  rmSync(s.suiteRec, { force: true });
  const n = spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${now}\n${broken}\nrun_suite_between "$CHAIN_WT" "$CHAIN_REPORT"`],
    { encoding: 'utf8', env: { ...process.env, CHAIN_WT: s.wt, CHAIN_REPORT: s.report } });
  assert.equal(n.status, 0, n.stderr);
  const parents = readFileSync(s.suiteRec, 'utf8').split('\n').filter((l) => l.startsWith('PARENT ')).map((l) => l.slice(7));
  assert.equal(parents.length, 1);
  assert.ok(!parents[0].includes(mark), parents[0]);
});

test('fresh sessions=all: one suite cut per chain, and the chain goes only forward', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // the re-entry writes the suite line again: no second suite run, no further session
  let r = s.run({ env: { ...SUITE_FAKE, FAKE_AFTER_SUITE: 'VERIFIED;1;;document' } });
  assert.equal(r.suite.filter((l) => l === 'SLOT full').length, 1, r.suite.join('\n'));
  assert.equal(r.prompts.length, 5, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // Verify starts again after the verify session: no second verify session
  r = s.run({ env: { ...STEP_FAKE, FAKE_VERIFY: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // a suite line that names test after a document session: no session, no suite run
  r = s.run({ prompt: `${s.base} --resume — RESUME MODE`, env: { FAKE_FIRST: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'VERIFIED;1;;test' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
});

test('fresh sessions=all: a stop state with a suite line runs no suite and starts no session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const act of ['FAILED: test;1;;test', 'BLOCKED: x;1;;document', 'NEEDS DECISION — 1 questions;1;;verify']) {
    const r = s.run({ env: { FAKE_FIRST: act } });
    assert.equal(r.prompts.length, 1, act);
    assert.deepEqual(r.suite, [], act);
    // the stop state stays: the unfollowed suite cut does not turn it into ENDED
    assert.ok(r.out.includes(`\n## Status: ${act.split(';')[0]}\n`), r.out);
    assert.doesNotMatch(r.out, /suite cut that no suite run followed/);
  }
});

test('the chain pid file: written while the chain runs (also during the suite between sessions), removed at its end', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pidFile = path.join(s.runs, `${CHAIN_SLUG}-chain.pid`);
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_PIDFILE: pidFile } });
  const started = r.out.match(/pipeline session started \(pid (\d+)\)/);
  assert.ok(started, r.out);
  // between two sessions no claude -p runs, but the pid file names the live background block
  assert.deepEqual(r.pidfile, [`${started[1]} alive`]);
  for (let i = 0; i < 50 && existsSync(pidFile); i++) sleepMs(100);
  assert.ok(!existsSync(pidFile), 'the block removes its pid file at its end');
});

test('the resume guard refuses a live chain: a live suite or a live chain pid; a dead pid passes', { skip: NO_JQ }, (t) => {
  const { dir, repo } = bootstrapRepo();
  // The guard looks for live processes of the slug on the whole machine (pgrep -f). A slug of its own
  // per test run, so a second run of this file at the same time (another worktree) cannot block this one.
  const slug = `${CHAIN_SLUG}-p${process.pid}-${Date.now()}`;
  const kids = [];
  const stop = (pid) => { try { process.kill(pid); } catch {} };
  t.after(() => { for (const pid of kids) stop(pid); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
  const runs = path.join(repo, '.plans/auto-runs');
  mkdirSync(runs, { recursive: true });
  mkdirSync(path.join(dir, 'worktrees', 'acme-api', slug), { recursive: true });
  writeFileSync(path.join(runs, `${slug}.md`), chainReport('pr', 'ENDED — session exited before finishing; Resume').replaceAll(CHAIN_SLUG, slug));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  // no mode flag and no terminal: a resume that passes the guard stops at the mode question
  const resume = () => spawnSync('bash', [script, '--resume', slug], { cwd: repo, encoding: 'utf8', timeout: 30000, input: '', env: { ...process.env, HOME: dir, PATH: `${bin}:${process.env.PATH}` } });
  // an orphan process, as the launcher's background block is after the launcher exits (no zombie
  // after a kill: launchd or init reaps it); its own pid is printed
  const live = (cmd) => {
    const pid = Number(spawnSync('sh', ['-c', `${cmd} >/dev/null 2>&1 & echo $!`], { encoding: 'utf8' }).stdout.trim());
    kids.push(pid);
    sleepMs(300);
    return pid;
  };
  const PASSED = /No terminal to ask for mode/;
  // positive control: nothing live → the guard passes
  let r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, PASSED, r.stdout + r.stderr);
  // a live suite between two sessions (its sh carries the mark)
  let pid = live(`sh -c 'sleep 30; exit $?' 'auto-pipeline suite: /skill-auto-pipeline ${slug}.md'`);
  r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /A suite run between two sessions of .* is still running\./, r.stdout + r.stderr);
  stop(pid);
  // a live chain between two sessions: no claude -p and no suite, only the pid file of the block
  pid = live('sleep 30');
  const pidFile = path.join(runs, `${slug}-chain.pid`);
  writeFileSync(pidFile, `${pid}\n`);
  r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /The session chain of .* is still running \(pid \d+/, r.stdout + r.stderr);
  // the chain ended: a pid file with a dead pid does not block the resume
  stop(pid);
  for (let i = 0; i < 50 && spawnSync('kill', ['-0', String(pid)]).status === 0; i++) sleepMs(100);
  r = resume();
  assert.match(r.stdout, PASSED, r.stdout + r.stderr);
});

test('stop at verify: a suite cut that no suite run follows ends ENDED, not VERIFIED; a followed one keeps VERIFIED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // no handoff file: the launcher does not follow the suite cut
  let r = s.run({ mode: 'verify', env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;0;;verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
  assert.match(r.out, /^## Status: ENDED — session ended at a suite cut that no suite run followed; Resume$/m);
  assert.match(r.out, /^- \*\*Outcome\*\*: failed$/m);
  // the web report shape: the suite cut inside ## Timeline, an older cut line after ## Implementation
  const later = ['', '## Implementation', '', '- files: 2 changed', '- 09:20:00 — handoff: written; Document starts in a new session'];
  r = s.run({ mode: 'verify', timeline: later, env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;0;;verify', FAKE_INSERT_ABOVE: '## Implementation' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
  assert.match(r.out, /^## Status: ENDED — session ended at a suite cut that no suite run followed; Resume$/m, r.out);
  // positive control: the suite runs, the session after it ends at VERIFIED — AWAITING REVIEW
  r = s.run({ mode: 'verify', env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;1;;verify', FAKE_AFTER_SUITE: 'VERIFIED — AWAITING REVIEW;;' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.suite.includes('SLOT full'));
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  assert.doesNotMatch(r.out, /ENDED/);
});

test('fresh sessions: a suite cut above a later section still runs the suite', { skip: NO_JQ }, (t) => {
  // the web report shape: run-report.mjs timeline puts the suite cut inside ## Timeline, and an older
  // "Document starts" cut line stands after ## Implementation, so it is the last cut line of the file
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const later = ['', '## Implementation', '', '- files: 2 changed', '- 09:20:00 — handoff: written; Document starts in a new session'];
  const r = s.run({ timeline: later, env: { FAKE_FIRST: 'DOCUMENTED;1;;document', FAKE_INSERT_ABOVE: '## Implementation', FAKE_AFTER_SUITE: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' } });
  const cutAt = r.out.indexOf('suite full runs between sessions; then document continues');
  assert.ok(cutAt > 0 && cutAt < r.out.indexOf('## Implementation'), r.out);
  assert.ok(r.suite.includes('SLOT full'), r.suite.join('\n'));
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].includes('--suite-result='), r.prompts[1]);
  assert.doesNotMatch(r.out, /headless session exited/);
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite_cut_unfollowed reads the cut lines of the Timeline, not a launcher line at the end of the file', { skip: NO_JQ }, (t) => {
  const { dir, repo } = bootstrapRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const report = path.join(dir, 'r.md');
  const cut = (time) => `- ${time} — handoff: written; suite full runs between sessions; then document continues (gate: final unit-suite run)`;
  // the real layout: the skill writes its cut lines in the Timeline; the launcher appends its lines at the end
  const layout = (timeline) => chainReport('pr', 'PR OPEN — https://github.com/acme/acme-api/pull/812', timeline)
    + '\n## Questions\n\n- none\n- 2026-12-10 10:05:00 — suite full between sessions: started\n';
  const check = (timeline, before) => {
    writeFileSync(report, layout(timeline));
    // the copy of the cut lines before the last session: the first <before> cut lines of the report
    const r = pipelineBash(repo, ['cut_lines', 'new_cut_line', 'suite_cut_unfollowed'], `cut_lines "$R" | head -n ${before} > "$C"; if suite_cut_unfollowed "$R" "$C"; then echo UNFOLLOWED; else echo OK; fi`, { R: report, C: path.join(dir, 'cuts-before.txt') });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  // the last session wrote a second suite cut (newer than the old started line at the file end): unfollowed
  assert.equal(check([cut('10:00:00'), '- 10:20:00 — Document done', cut('10:30:00')], 1), 'UNFOLLOWED');
  // the same report, but the last session wrote no cut line: the newest suite cut was followed
  assert.equal(check([cut('10:00:00'), '- 10:20:00 — Document done', cut('10:30:00')], 2), 'OK');
  // a later step cut after the followed suite cut: not a suite cut
  assert.equal(check([cut('10:00:00'), '- 10:40:00 — handoff: written; Finish starts in a new session'], 1), 'OK');
});

test('the session cap: a chain stops after 12 sessions, also when every cut would go on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const count = path.join(s.dir, 'cap-count');
  // a stub that always asks for one more session (it gives up after 20, so a broken cap cannot loop forever)
  const pre = `next_fresh_phase() { echo x >> "$CAP_COUNT"; [ "$(wc -l < "$CAP_COUNT")" -le 20 ] && echo test; return 0; }`;
  const r = s.run({ pre, env: { CAP_COUNT: count } });
  assert.equal(r.prompts.length, 12, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
});

test('cleanup removes the handoff file and the suite output and result', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const runs = path.join(repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    writeFileSync(path.join(runs, `${CHAIN_SLUG}.md`), chainReport('pr', 'TESTED'));
    const gone = ['-handoff.md', '-suite-full.out', '-suite-result.txt', '-chain.pid'].map((e) => path.join(runs, `${CHAIN_SLUG}${e}`));
    for (const f of gone) writeFileSync(f, 'x\n');
    const r = spawnSync('bash', [script, '--cleanup', CHAIN_SLUG], { cwd: repo, encoding: 'utf8', env: { ...process.env, HOME: dir } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const f of gone) assert.ok(!existsSync(f), f);
    assert.ok(existsSync(path.join(runs, `${CHAIN_SLUG}.md`)), 'positive control: the report stays');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the handoff file is not a run: --status without plan-lanes and plan-lanes skip <slug>-handoff.md', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const runs = path.join(c.repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    writeFileSync(path.join(runs, 'ana-run.md'), '# Auto-pipeline run: ana-run\n\n## Status: TESTED\n');
    writeFileSync(path.join(runs, 'ana-run-handoff.md'), '# Handoff\n\n## Status: none\n');
    const lanes = JSON.stringify(runLanes(c));
    assert.match(lanes, /"ana-run"/, 'positive control: the run report is read');
    assert.doesNotMatch(lanes, /ana-run-handoff/);
    rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
    const st = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.match(st.stdout, /ana-run +TESTED/);
    assert.doesNotMatch(st.stdout, /ana-run-handoff/);
    assert.match(readFileSync(path.join(c.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8'), /\*-ticket-D\[0-9\]\*\.md\|\*-handoff\.md\) continue ;;/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

// ---- smaller session start (plan 20261210-102315-smaller-session-start) ----
// the three fixtures of the split: every module on, no decision sheet, no browser test (the example)
const SPLIT_FIXTURES = {
  all: (p) => civOn(webUi(p)),
  noSheet: (p) => { p = webUi(p); p.modules['decision-sheet'] = false; return p; },
  noBrowser: (p) => p,
};
// the count of each anchor in the old single SKILL.md, rendered once before the split
const ANCHOR_COUNTS = {
  all: { '`RUNNING`': 9, '`IMPLEMENTED`': 3, '`TESTED`': 4, '`VERIFIED`': 5, '`DOCUMENTED`': 3, '`COMMITTED — READY TO PUSH`': 3, '`PR OPEN': 10, '`FAILED: ': 12, '`BLOCKED': 11,
    '`NEEDS DECISION': 7, '`VERIFIED — AWAITING REVIEW`': 2, 'Test starts': 2, 'Verify starts': 2, 'Document starts': 2, 'Finish starts': 2, 'suite full runs between sessions; then': 2,
    'item 5.2': 4, 'item 7.6': 6, '## Unit-suite runs': 9, '## Needs decision': 1, '## Defects in other repos': 4 },
  noSheet: { '`RUNNING`': 4, '`IMPLEMENTED`': 3, '`TESTED`': 4, '`VERIFIED`': 5, '`DOCUMENTED`': 2, '`COMMITTED — READY TO PUSH`': 2, '`PR OPEN': 5, '`FAILED: ': 10, '`BLOCKED': 10,
    '`NEEDS DECISION': 7, '`VERIFIED — AWAITING REVIEW`': 2, 'Test starts': 2, 'Verify starts': 2, 'Document starts': 2, 'Finish starts': 0, 'suite full runs between sessions; then': 2,
    'item 5.2': 0, 'item 7.6': 0, '## Unit-suite runs': 8, '## Needs decision': 1, '## Defects in other repos': 4 },
};
ANCHOR_COUNTS.noBrowser = { ...ANCHOR_COUNTS.all, '`BLOCKED': 9 };
// the ## headings of the old single SKILL.md
const OLD_HEADINGS = ['Operating context — read first', 'Step 0 — Parse arguments and preflight', 'Fresh sessions', 'Report protocol', 'Unit-suite runs', 'Phases', 'Needs decision',
  'Defects in other repos', 'If `--stop-after=verify`', 'Take over', 'If `--stop-after=commit` or `pr` — document', 'Hand-off', 'Next — your part'];
const countOf = (text, s) => text.split(s).length - 1;
const pipelineFiles = (repo) => Object.fromEntries(PIPELINE_FILES.map((f) => [f, readF(repo, `.claude/skills/skill-auto-pipeline/${f}`)]));

test('the pipeline skill: a core of at most 16,000 bytes, the phase files, no text lost, and each old heading in one file', (t) => {
  const repos = Object.fromEntries(Object.entries(SPLIT_FIXTURES).map(([k, e]) => [k, bootstrapRepo(e)]));
  try {
    for (const [name, r] of Object.entries(repos)) {
      const files = pipelineFiles(r.repo);
      const core = files['SKILL.md'];
      // the sizes for the owner's before/after table (step 16 of the plan reads them)
      for (const [f, c] of Object.entries(files)) t.diagnostic(`${name}: ${f} ${Buffer.byteLength(c)} bytes`);
      t.diagnostic(`${name}: AGENTS.md ${Buffer.byteLength(readF(r.repo, 'AGENTS.md'))} bytes`);
      t.diagnostic(`${name}: follow-ups.md ${Buffer.byteLength(readF(r.repo, '.claude/skills/skill-5-ship/follow-ups.md'))} bytes`);
      assert.ok(Buffer.byteLength(core) <= 16000, `${name}: the core is ${Buffer.byteLength(core)} bytes`);
      const text = pipelineOf(r.repo);
      for (const [a, n] of Object.entries(ANCHOR_COUNTS[name])) assert.ok(countOf(text, a) >= n, `${name}: ${a} ${countOf(text, a)} < ${n}`);
      for (const h of OLD_HEADINGS) {
        const inFiles = PIPELINE_FILES.filter((f) => files[f].split('\n').includes(`## ${h}`));
        assert.equal(inFiles.length, h === 'Phases' ? 2 : 1, `${name}: ## ${h} in ${inFiles.join(', ') || 'no file'}`);
      }
    }
  } finally { for (const r of Object.values(repos)) rmSync(r.dir, { recursive: true, force: true }); }
});
test('the pipeline core names each file in Where you are; each file starts with the core line; no @@ marker is left', () => {
  const repos = Object.entries(SPLIT_FIXTURES).map(([k, e]) => ({ k, ...bootstrapRepo(e) }));
  try {
    for (const r of repos) {
      const files = pipelineFiles(r.repo);
      const core = files['SKILL.md'];
      assert.ok(core.includes('\n## Where you are\n'), 'the core has Where you are');
      // the section can be the last one of the core: read up to the next heading or the end
      const from = core.indexOf('\n## Where you are\n'), next = core.indexOf('\n## ', from + 1);
      const where = core.slice(from, next < 0 ? undefined : next);
      assert.ok(where.includes('Read its file in this folder (`.claude/skills/skill-auto-pipeline/<file>`) with the Read tool, whole. Never run a phase from memory.'), `${r.k}: the Read-whole rule`);
      // each run state goes to its own file: a row that names the wrong file fails here
      const rows = where.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| The run') && !l.startsWith('| ---'));
      const sheet = [
        '| The plan\'s commit is on the branch and the report has no `PR:` line | `phase-document-commit.md` (item 5.2 decides) |',
        '| A `PR: <url>` line, or `--start-at=finish` | `phase-ship-finish.md` |',
      ];
      const noSheet = ['| The plan\'s commit is on the branch (with or without a `PR:` line) | `phase-ship-finish.md` (item 7) |'];
      assert.deepEqual(rows, [
        '| `--fast` and the lane line `fast`, or a `lane: fast → full` line | `phase-fast.md` (first) |',
        '| No finished phase | `phase-implement-test.md` |',
        '| Implement done, or `--start-at=test` | `phase-implement-test.md` (item 2) |',
        '| Test done, or `--start-at=verify` | `phase-verify.md` |',
        '| Verify done, or `--start-at=document` | `phase-document-commit.md` |',
        ...(r.k === 'noSheet' ? noSheet : sheet),
        '| `--suite-result` | `unit-suite.md`, then the file of the phase that the suite cut names |',
        '| A resume after `NEEDS DECISION` | `needs-decision.md`, then the file of the first unfinished phase |',
      ], `${r.k}: the rows of Where you are`);
      for (const f of PIPELINE_FILES.slice(1)) {
        assert.ok(where.includes(`\`${f}\``), `Where you are names ${f}`);
        assert.ok(files[f].startsWith('Part of /skill-auto-pipeline. Read SKILL.md (the core) first.'), `${f} starts with the core line`);
      }
      for (const [f, c] of Object.entries(files)) assert.ok(!c.includes('@@'), `${f} has no @@ marker`);
    }
  } finally { for (const r of repos) rmSync(r.dir, { recursive: true, force: true }); }
});

test('the module blocks of the split files: no decision sheet, no item 7.6 and no item 5 (sheet)', () => {
  const on = bootstrapRepo(), off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const ship = (r) => readF(r.repo, '.claude/skills/skill-auto-pipeline/phase-ship-finish.md');
    const doc = (r) => readF(r.repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
    assert.match(ship(on), /^7\.6\. \*\*Finish\*\*/m, 'positive control: item 7.6 with the sheet');
    assert.ok(!ship(off).includes('item 7.6'));
    assert.doesNotMatch(ship(off), /^7\.6\. /m);
    assert.match(doc(on), /^5\. \*\*Decision sheet\*\*/m, 'positive control: item 5 with the sheet');
    assert.doesNotMatch(doc(off), /^5\. /m);
  } finally { for (const r of [on, off]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('the consumers read the new pipeline files, and every code skill names docs/code-conventions.md', () => {
  const r = bootstrapRepo(SPLIT_FIXTURES.all);
  try {
    for (const s of ['skill-3-test', 'skill-5-ship', 'skill-6-finish']) assert.ok(skillOf(r.repo, s).includes('skill-auto-pipeline/unit-suite.md'), `${s} names unit-suite.md`);
    const fin = skillOf(r.repo, 'skill-6-finish');
    assert.ok(fin.includes('item 7.5 of `.claude/skills/skill-auto-pipeline/phase-ship-finish.md`'));
    assert.ok(fin.includes('the redaction rule of `.claude/skills/skill-auto-pipeline/defects.md`'));
    const conv = { 'AGENTS.md': readF(r.repo, 'AGENTS.md'), 'follow-ups.md': readF(r.repo, '.claude/skills/skill-5-ship/follow-ups.md') };
    for (const s of ['skill-2-implement', 'skill-3-test', 'skill-4-verify', 'skill-5-ship', 'skill-6-finish']) conv[s] = skillOf(r.repo, s);
    for (const [k, v] of Object.entries(conv)) assert.ok(v.includes('docs/code-conventions.md'), `${k} names docs/code-conventions.md`);
    assert.ok(between(conv['AGENTS.md'], '## Code rules', '\n## ').includes('docs/code-conventions.md'), 'the Code rules pointer');
    // each skill reads the file at the point where it starts to write or check code
    for (const [s, a, b, words] of [
      ['skill-2-implement', '## Step 1: Read the rules', '\n## Step 2:', 'read it before the first code edit'],
      ['skill-3-test', '## Step 1 — Write the missing tests', '\n## Step 2 — ', 'read it before you write a test'],
      ['skill-4-verify', '## Step 2 — Rule audit', '\n## Step 2.5 — ', 'read it and check the changed code against it too'],
      ['skill-5-ship', '## Step 1.5 — Docs', '\n## Step 1.6 — ', 'A new code convention (how to write code, for the whole repo) goes to `docs/code-conventions.md`'],
      ['skill-6-finish', '## Part 1: Deferred findings', '\n## Part 2: ', 'Before the first edit: when `docs/code-conventions.md` exists, read it'],
    ]) assert.ok(between(conv[s], a, b).includes(words), `${s}: the code-conventions rule in ${a}`);
    for (const f of renderedFiles(r.repo)) {
      const text = readF(r.repo, f);
      assert.ok(!text.includes('.claude/code-conventions.md'), `${f} names .claude/code-conventions.md`);
      if (f.startsWith(path.join('.claude', 'skills', 'skill-auto-pipeline'))) continue;
      assert.ok(!text.includes('SKILL.md`, section `## Unit-suite runs'), `${f} points at the old section`);
      assert.ok(!text.includes('item 7.5 of `.claude/skills/skill-auto-pipeline/SKILL.md'), `${f} points at the old item 7.5`);
    }
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('the pointers to follow-ups.md and defects.md, and the upgrade references for a code-only AGENTS.md section', () => {
  const r = bootstrapRepo(SPLIT_FIXTURES.all);
  try {
    // the after-PR reporting rule (in skill-5-ship, decision-sheet and skill-6-finish) and the Decided-by-the-owner bullet
    const tick = 'A chat follow-up ticks boxes as `.claude/skills/skill-5-ship/follow-ups.md` says; it does not rebuild the sheet.';
    for (const s of ['skill-5-ship', 'decision-sheet', 'skill-6-finish']) assert.ok(skillOf(r.repo, s).includes(tick), `${s}: the after-PR rule names follow-ups.md`);
    const sheet = skillOf(r.repo, 'decision-sheet');
    assert.ok(sheet.includes('A plan line that ends with `Decided by the owner.` (written by a follow-up turn, `.claude/skills/skill-5-ship/follow-ups.md`)'));
    // a defect of another repo: each skill sends it to defects.md
    const ticket = '`.claude/skills/skill-auto-pipeline/defects.md` ("Defects in other repos") makes it a ticket.';
    assert.ok(between(skillOf(r.repo, 'skill-4-verify'), '## Rules', '\n## ').includes(`In a pipeline run, ${ticket}`), 'skill-4-verify Rules');
    assert.ok(between(skillOf(r.repo, 'skill-3-test'), '## Step 2.5 — ', '\n## Step 3 — ').includes(`In a pipeline run, ${ticket}`), 'skill-3-test defect line');
    assert.ok(sheet.includes('write it under `## Defects in other repos` of the report (when `--report` is given) as `.claude/skills/skill-auto-pipeline/defects.md` says'), 'decision-sheet Codex item 4');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
  // the upgrade: an interactive upgrade moves a code-only section; an unattended one only flags it
  const checklist = readFileSync(path.join(SKILL, 'references/checklist.md'), 'utf8');
  assert.ok(checklist.includes('A project section of `AGENTS.md` that is only about how to write code (for example \'Frontend conventions\') moves word for word into `docs/code-conventions.md`; `AGENTS.md` keeps the Code rules pointer.'));
  const unattended = readFileSync(path.join(SKILL, 'references/unattended.md'), 'utf8');
  assert.ok(unattended.includes('Add an `impact.changes` line that names the section and says "move it to `docs/code-conventions.md` in the continued session".'));
});

test('lean_start: on by default and for any value but 0; exits 0 under set -euo pipefail', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const run = (v) => pipelineBash(repo, ['lean_start'], 'lean_start; echo "|rc=$?"', { AUTO_PIPELINE_LEAN_START: v });
    for (const [v, want] of [['', 'on'], ['1', 'on'], ['yes', 'on'], ['0', 'off: AUTO_PIPELINE_LEAN_START=0']]) {
      const r = run(v);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), `${want}\n|rc=0`, v);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('write_run_settings: the lean start keys, off with AUTO_PIPELINE_LEAN_START=0, a repo skill keeps its name, no skills folder', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const home = path.join(dir, 'home');
    for (const s of ['browser-usability-test', 'merge-parent', 'hand-review', 'skill-3-test']) {
      mkdirSync(path.join(home, '.claude/skills', s), { recursive: true });
      writeFileSync(path.join(home, '.claude/skills', s, 'SKILL.md'), `---\nname: ${s}\n---\n`);
    }
    // a folder with no SKILL.md is no skill
    mkdirSync(path.join(home, '.claude/skills/synced'), { recursive: true });
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings'];
    const settings = (name, args, env = {}) => {
      const out = path.join(dir, name);
      const r = pipelineBash(repo, fns, `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${out}" ${args}`,
        { HOME: home, DASH_LOCAL_REPOS: '', AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_LEAN_START: '', ...env });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(out, 'utf8'));
    };
    // the worktree ($3) has .claude/skills/skill-3-test: that user skill stays on
    const on = settings('on.json', `pr "${repo}" ${CHAIN_SLUG}`);
    assert.equal(on.disableClaudeAiConnectors, true);
    assert.deepEqual(on.skillOverrides, { 'merge-parent': 'off', 'hand-review': 'off' });
    assert.deepEqual(on.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1' });
    assert.ok(on.hooks.PreCompact, 'the compaction hooks stay');
    // no worktree: the main checkout ($REPO, here with no .claude/skills/) decides, so skill-3-test is off too
    const main = settings('main.json', 'pr');
    assert.deepEqual(main.skillOverrides, { 'merge-parent': 'off', 'hand-review': 'off', 'skill-3-test': 'off' });
    const off = settings('off.json', `pr "${repo}" ${CHAIN_SLUG}`, { AUTO_PIPELINE_LEAN_START: '0' });
    for (const k of ['disableClaudeAiConnectors', 'skillOverrides']) assert.ok(!(k in off), k);
    assert.deepEqual(off.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }, 'the compaction keys as before');
    assert.deepEqual(off.permissions, on.permissions);
    const none = settings('none.json', 'pr', { HOME: path.join(dir, 'no-home') });
    assert.deepEqual(none.skillOverrides, {});
    assert.equal(none.disableClaudeAiConnectors, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launcher: --strict-mcp-config in both claude -p calls only with lean start, the lean start line, the header and bash -n', () => {
  const { dir, repo } = bootstrapRepo(SPLIT_FIXTURES.all);
  try {
    const file = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(file, 'utf8');
    const fn = (name) => src.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0];
    for (const name of ['start_session', 'compact_session']) {
      const body = fn(name);
      assert.ok(body.includes('lean_args=(--strict-mcp-config)'), `${name} sets the flag`);
      assert.match(body, /lean_start\)/, `${name} sets it only when lean_start says on`);
      const call = body.slice(body.indexOf('claude -p'));
      assert.ok(call.includes('${lean_args[@]+"${lean_args[@]}"}'), `${name} passes the flag to claude -p`);
    }
    const start = fn('start_session');
    assert.ok(start.includes('— lean start: on"') && start.includes('— lean start: off (AUTO_PIPELINE_LEAN_START=0)"'));
    assert.ok(start.indexOf('compaction window:') < start.indexOf('lean start: on'), 'next to the compaction window line');
    const r = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const usage = spawnSync('bash', [file, '--help'], { cwd: repo, encoding: 'utf8' });
    assert.match(usage.stdout, /AUTO_PIPELINE_LEAN_START: unset or 1 \(default\) = each session starts lean/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// fast lane, plan 2: lane rules and lane-check.mjs
// ---------------------------------------------------------------------------
const LANE_ROWS = [
  '| Lane check: plan | `node .claude/scripts/lane-check.mjs plan <plan .md>` |',
  '| Lane check: diff (pipeline runs) | `node .claude/scripts/lane-check.mjs diff --base <ref>` |',
  '| Test lane-check.mjs | `node --test .claude/scripts/lane-check.selftest.mjs` |'];
const LANE_RULE = 'Bash(node .claude/scripts/lane-check.mjs *)';

test('lane-check.mjs ships as a core script: its self-test passes, three Commands rows, allow rules, in the run overlay', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['lane-check.mjs', 'lane-check.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/lane-check.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const row of LANE_ROWS) {
      assert.equal(row.split('|').length, 4, row);
      for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(row), `${f}: ${row}`);
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(LANE_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/lane-check.selftest.mjs)'));
    const r = pipelineBash(repo, [], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    // the fast run's guard (phase-fast.md) runs lane-check.mjs diff headless
    assert.ok(r.stdout.split('\n').includes(LANE_RULE), r.stdout);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- the fast run (plan 20261210-142534-fast-run) ----
const fastOf = (r) => readF(r, '.claude/skills/skill-auto-pipeline/phase-fast.md');
// asserts that each text is in `text`, in the given order
const inOrder = (text, parts, msg) => {
  let at = -1;
  for (const p of parts) {
    const i = text.indexOf(p, at + 1);
    assert.ok(i > at, `${msg}: ${p} missing or out of order`);
    at = i;
  }
};

test('phase-fast.md (every module on): the chain in order, the fall back, the last guard and the resume rules', () => {
  const { dir, repo } = bootstrapRepo(SPLIT_FIXTURES.all);
  try {
    const f = fastOf(repo);
    inOrder(f, ['`phase-implement-test.md`', 'lane-check.mjs diff --base origin/<base>', 'fast guard (implement)', 'fast test gate',
      'code-review", args: "medium --fix"', 'regression gate', 'fast guard (review)', 'fast guard (final)'], 'the fast chain');
    for (const s of ['lane: fast → full (', '- **Lane**: full (guard: ', 'go on at item 2 (Test)', 'fast: implement done', 'fast: checks done', 'fast: review done',
      'only when the run goes on', 'also when the review changed nothing', 'ticket: none (fast run)', 'ticket: open', '--no-codex', 'not cut (d) and not item 7.6',
      'Do not run item 7.5', 'pre-existing, fast run (no ticket)', 'BLOCKED: fast guard (final)', 'Launch the plan again without `--fast`', 'never items 7.5 or 7.6',
      'the next free numbers', '390 px', 'no "old" shot', '- Round 1: code review medium']) assert.ok(f.includes(s), s);
    assert.ok(between(f, '**Resume:**', 'PR: <url>').includes('`needs-decision.md`'), 'Resume names needs-decision.md');
    // a session that stopped inside the fall back: Resume finishes the Lane line and the D<n> tickets first
    assert.ok(between(f, '**Resume:**', 'PR: <url>').includes('first do **Fall back** items 2 and 3 again when they are not done'), 'Resume finishes an interrupted fall back');
    // the intro sends a fallen-back report to Resume before item 1
    const intro = f.slice(0, f.indexOf('\n1. '));
    assert.ok(intro.includes('`lane: fast → full`') && intro.includes('go to **Resume** first'), intro);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('phase-fast.md: the step-gate marks come before their done lines, and go with the module', () => {
  const on = bootstrapRepo(), off = bootstrapRepo((p) => { p.modules['step-gate'] = false; return p; });
  try {
    const f = fastOf(on.repo);
    const at = (s) => { const i = f.indexOf(s); assert.ok(i >= 0, s); return i; };
    assert.ok(at('workflow-complete-step.sh <plan-basename> test') < at('Write the Timeline line `fast: checks done`'));
    assert.ok(at('workflow-complete-step.sh <plan-basename> verify') < at('Write the Timeline line `fast: review done`'));
    assert.ok(!fastOf(off.repo).includes('workflow-complete-step.sh'));
  } finally { for (const r of [on, off]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('phase-fast.md module blocks: no sheet, no codex, no browser test', () => {
  const noSheet = bootstrapRepo(SPLIT_FIXTURES.noSheet), noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; }), noBrowser = bootstrapRepo(SPLIT_FIXTURES.noBrowser);
  try {
    const s = fastOf(noSheet.repo);
    for (const x of ['--no-codex', 'item 7.6', 'cut (d)']) assert.ok(!s.includes(x), `noSheet: ${x}`);
    assert.ok(s.includes('Do not run item 7.5') && s.includes('never item 7.5'), 'noSheet keeps the item 7.5 rule');
    const c = fastOf(noCodex.repo);
    assert.ok(!c.includes('--no-codex') && c.includes('item 5, item 6'), 'codex off: item 5 with no --no-codex');
    const b = fastOf(noBrowser.repo);
    for (const x of ['390 px', 'Browser test']) assert.ok(!b.includes(x), `noBrowser: ${x}`);
  } finally { for (const r of [noSheet, noCodex, noBrowser]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('launch_lane and report_lane: only an exact "fast" plan header line makes a fast run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const file = (name, text) => { const p = path.join(dir, name); writeFileSync(p, text); return p; };
    const lane = (asked, text) => {
      const r = pipelineBash(repo, ['launch_lane'], 'launch_lane "$ASKED" "$PLAN"', { ASKED: asked, PLAN: file('plan.md', text) });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.replace(/\n$/, '');
    };
    assert.equal(lane('yes', '# P\n\n- **Lane**: fast\n\n## Goal\n'), 'fast');
    assert.equal(lane('no', '# P\n\n- **Lane**: fast\n\n## Goal\n'), 'full');
    assert.equal(lane('yes', '# P\n- **Lane**: full (R6 risky path: src/auth/token.ts)\n## Goal\n'), 'full (plan lane: full (R6 risky path: src/auth/token.ts))');
    assert.equal(lane('yes', '# P\n\n## Goal\n'), 'full (plan lane: none)');
    assert.equal(lane('yes', '# P\n\n## Goal\n- **Lane**: fast\n'), 'full (plan lane: none)');
    assert.equal(lane('yes', '# P\n- **Lane**: fast (x)\n## Goal\n'), 'full (plan lane: fast (x))');
    assert.equal(lane('yes', '# P\r\n- **Lane**: fast  \r\n## Goal\r\n'), 'fast');
    const rep = (text) => {
      const r = pipelineBash(repo, ['report_lane'], 'report_lane "$REP"', { REP: file('report.md', text) });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.replace(/\n$/, '');
    };
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n- **Lane**: fast\n'), 'fast');
    assert.equal(rep('# Run\n- **Lane**: full (guard: R6 risky path: src/auth/token.ts)\n'), 'full (guard: R6 risky path: src/auth/token.ts)');
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n'), 'none');
    // a Lane line below the header (a copied plan header, for example) does not count
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n\n## Status: RUNNING\n\n## Implementation\n- **Lane**: fast\n'), 'none');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launcher text: --fast parse, the Lane line, the fast arg on launch and resume, the usage', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(script, 'utf8');
    assert.ok(src.includes('    --fast) FAST="yes" ;;'));
    const launch = between(src, 'git -C "$REPO" worktree add', 'start_session "$wt" "/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$BASE_BRANCH$related_arg$fresh_arg$fast_arg"');
    assert.ok(launch.includes('run_lane="$(launch_lane "$FAST" "$wt/.plans/$plan_base")"'));
    // fast_arg is reset in each pass of the plan loop, so a fast plan does not make the next plan fast
    assert.ok(launch.includes('  fast_arg=""\n  if [ "$run_lane" = fast ]; then\n'), 'launch: fast_arg reset before the lane branch');
    const fastBranch = between(launch, 'if [ "$run_lane" = fast ]; then', 'elif');
    assert.ok(fastBranch.includes('fresh_arg=""') && fastBranch.includes('fast_arg=" --fast"'), fastBranch);
    assert.ok(launch.indexOf('fresh_arg=""') < launch.indexOf('[ -z "$fresh_arg" ] || chain='));
    assert.ok(launch.includes('- **Mode**: $STOP_AFTER ($(mode_label "$STOP_AFTER"))\n- **Lane**: $run_lane\n'));
    assert.ok(launch.includes('echo "NOTE: $slug: the plan\'s lane line is not fast (${lane_value%)}): full run"'));
    const resume = between(src, 'report_lane "$report"', '--resume — RESUME MODE');
    assert.ok(resume.includes('fresh_arg=""') && resume.includes('$fresh_arg$fast_arg'), resume);
    // the resume is fast only when the report line is exactly "fast" (a run that fell back stays full)
    assert.ok(src.includes('  fast_arg=""\n  if [ "$(report_lane "$report")" = fast ]; then\n    fast_arg=" --fast"\n    fresh_arg=""\n  fi\n'), 'resume: exact fast condition');
    // the NOTE line, run through bash with a plan lane that has its own parentheses
    const noteSrc = launch.split('\n').filter((l) => l.includes('lane_value=') || l.includes('echo "NOTE: $slug')).map((l) => l.trim());
    assert.equal(noteSrc.length, 2, noteSrc.join('\n'));
    const note = spawnSync('bash', ['-c', `slug=s; run_lane="$RL"; ${noteSrc.join('; ')}`], { encoding: 'utf8', env: { ...process.env, RL: 'full (plan lane: full (R6 risky path: src/auth/token.ts))' } });
    assert.equal(note.stdout, "NOTE: s: the plan's lane line is not fast (full (R6 risky path: src/auth/token.ts)): full run\n", note.stderr);
    const noneNote = spawnSync('bash', ['-c', `slug=s; run_lane="$RL"; ${noteSrc.join('; ')}`], { encoding: 'utf8', env: { ...process.env, RL: 'full (plan lane: none)' } });
    assert.equal(noneNote.stdout, "NOTE: s: the plan's lane line is not fast (none): full run\n", noneNote.stderr);
    const h = spawnSync('bash', [script, '-h'], { encoding: 'utf8' });
    assert.match(h.stdout, /--fast/);
    assert.doesNotMatch(h.stdout, /set -euo/);
    // the usage range ends at the last header line: a shorter range loses it
    assert.match(h.stdout, /A failure stops the launch with the reason, before the headless session starts\.\n$/);
    assert.equal(spawnSync('bash', ['-n', script]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run overlay: the fast guard is a run command, and the launch preflight needs the lane-check rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(LANE_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/lane-check.mjs diff --base origin/x'), listed);
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${LANE_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*lane-check\.mjs diff/);
    assert.ok(readF(repo, 'AGENTS.md').includes('the lane-check rows'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the fast run in the other skills: ship, finish, core, decision sheet and defects', () => {
  const web = bootstrapRepo(SPLIT_FIXTURES.all), plain = bootstrapRepo(SPLIT_FIXTURES.noBrowser);
  try {
    const ship = skillOf(web.repo, 'skill-5-ship');
    assert.ok(between(ship, '## Step 4 ', '## Step 5 ').includes('has After shots only'));
    assert.ok(between(ship, '## Step 5.5 ', '## Step 6 ').includes('row b needs one After picture per ticket'));
    const step6 = between(ship, '## Step 6 ', '## Step 6.5 ');
    inOrder(step6, ['lane-check.mjs diff --base origin/<base>', 'fast guard (final)', 'git push -u origin'], 'Step 6');
    const plainShip = skillOf(plain.repo, 'skill-5-ship');
    for (const s of ['has After shots only', 'row b needs one After picture per ticket']) assert.ok(!plainShip.includes(s), `no browser test: ${s}`);
    assert.ok(readF(web.repo, '.claude/skills/skill-auto-pipeline/phase-ship-finish.md').includes('(not in a fast run'));
    const core = skillOf(web.repo, 'skill-auto-pipeline');
    assert.ok(core.includes('(a fast run: item 8 only'));
    assert.match(core, /^argument-hint: ".*\[--fast\]"$/m);
    const sheet = skillOf(web.repo, 'decision-sheet');
    for (const s of ['⏭ Test review: not run (fast run)', '⏭ Finish: not run (fast run)', 'open (fast run: listed under Findings, no finish step)',
      '`<n> (listed under Findings, no ticket: fast run)`']) assert.ok(sheet.includes(s), s);
    // the After-only browser line goes with the browser test module
    assert.ok(sheet.includes('says `After pictures` in place of `before/after pictures`'), 'browser test: After pictures');
    assert.ok(!skillOf(plain.repo, 'decision-sheet').includes('`After pictures`'), 'no browser test: no After pictures line');
    assert.ok(readF(web.repo, '.claude/skills/skill-auto-pipeline/defects.md').includes('ticket: none (fast run)'));
  } finally { for (const r of [web, plain]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('checkParams: pipeline.fastLane needs risky paths and whole-number limits; null is the same as missing', () => {
  const errsOf = (edit) => { const p = JSON.parse(readFileSync(EXAMPLE, 'utf8')); edit(p); return render.checkParams(p); };
  const has = (fastLane, msg) => { const e = errsOf((p) => { p.pipeline.fastLane = fastLane; }); assert.ok(e.includes(msg), `${msg}: ${e.join('; ')}`); };
  has('x', 'pipeline.fastLane must be an object');
  has({}, 'pipeline.fastLane.riskyPaths must be a list of one or more texts');
  has({ riskyPaths: [] }, 'pipeline.fastLane.riskyPaths must be a list of one or more texts');
  has({ riskyPaths: [''] }, 'pipeline.fastLane.riskyPaths: an empty pattern matches every path');
  has({ riskyPaths: ['('] }, 'pipeline.fastLane.riskyPaths: "(" is not a valid regular expression');
  has({ riskyPaths: ['^a/'], maxFiles: 0 }, 'pipeline.fastLane.maxFiles must be a whole number from 1 to 50');
  has({ riskyPaths: ['^a/'], maxFiles: 51 }, 'pipeline.fastLane.maxFiles must be a whole number from 1 to 50');
  has({ riskyPaths: ['^a/'], maxLines: 1.5 }, 'pipeline.fastLane.maxLines must be a whole number from 1 to 5000');
  has({ riskyPaths: ['^a/'], extra: 1 }, 'pipeline.fastLane.extra is unknown (use riskyPaths, maxFiles, maxLines)');
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = { riskyPaths: ['^a/'] }; }), []);
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = { riskyPaths: ['^a/'], maxFiles: null }; }), []);
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = null; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.fastLane; }), []);
});

test('FAST_LANE_DEFAULTS: each role list is valid and matches the risky paths of its role', () => {
  const d = render.FAST_LANE_DEFAULTS;
  assert.deepEqual(Object.keys(d).sort(), ['backend', 'e2e', 'frontend']);
  for (const [role, list] of Object.entries(d)) {
    for (const s of list) new RegExp(s);
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.pipeline.fastLane = { riskyPaths: list };
    assert.deepEqual(render.checkParams(p), [], role);
  }
  const hit = (role, f) => d[role].some((s) => new RegExp(s).test(f));
  for (const f of ['src/cases/case.controller.ts', 'apps/api/src/auth/jwt.ts', 'src/orders/order.entity.ts', '.env.example']) assert.ok(hit('backend', f), f);
  assert.ok(!hit('backend', 'scripts/stress/x.ts'));
  for (const f of ['src/router/index.ts', 'src/order.route.ts', 'src/route.ts', 'src/app.routes.ts', 'src/api/client.ts', 'src/apiClient.ts', 'src/api-client.ts', 'src/lib/ApiClient.tsx']) assert.ok(hit('frontend', f), f);
  for (const f of ['src/components/Button.tsx', 'src/routeHelper.ts', 'src/clientApi.ts']) assert.ok(!hit('frontend', f), f);
  for (const f of ['tests/fixtures/users.ts', 'playwright.config.ts', 'tests/global-setup.ts']) assert.ok(hit('e2e', f), f);
  assert.ok(!hit('e2e', 'tests/cases/list.spec.ts'));
  // the example answers carry the backend list
  assert.deepEqual(JSON.parse(readFileSync(EXAMPLE, 'utf8')).pipeline.fastLane, { riskyPaths: d.backend, maxFiles: 4, maxLines: 150 });
});

test('skill-1-plan writes the lane line in Step 5.5 and shows it in Step 7, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const s = skillOf(r, 'skill-1-plan');
      assert.ok(between(s, '````markdown', '## Step 5 ').includes('- **Lane**: <fast'), 'header template');
      const s5 = s.indexOf('## Step 5 '), s55 = s.indexOf('## Step 5.5 — Lane'), s6 = s.indexOf('## Step 6 ');
      assert.ok(s5 >= 0 && s5 < s55 && s55 < s6, 'Step 5.5 sits between Step 5 and Step 6');
      const lane = s.slice(s55, s6);
      for (const x of ['lane-check.mjs plan', '- **Lane**: fast', 'lane check error']) assert.ok(lane.includes(x), x);
      const note = between(s, '## Affected files', '## Breaking changes');
      for (const x of ['One path per item', 'the version raise']) assert.ok(note.includes(x), x);
      assert.ok(s.slice(s.indexOf('## Step 7')).includes('Show the lane line'), 'Step 7');
      assert.ok(!s.includes('@@'), 'leftover @@');
    }
  } finally {
    for (const r of [def, noCodex]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('skill-auto-validate-plan: a fast plan gets one Claude round, and a lane change to full starts a full round', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const [r, codex] of [[def.repo, true], [noCodex.repo, false]]) {
      const s = skillOf(r, 'skill-auto-validate-plan');
      const step0 = between(s, '## Step 0', '## Rounds');
      const said = step0.indexOf('Say which plan you resolved'), laneAt = step0.indexOf('- **Lane**: fast');
      assert.ok(said >= 0 && said < laneAt, 'lane bullet after "Say which plan you resolved"');
      assert.ok(step0.includes('`<max>` is 1'));
      const d = between(s, '### d. Continue or stop', '### e. Final edits check');
      const fe = d.indexOf('**Final edits check.**'), lc = d.indexOf('**Lane check.**'), st = d.indexOf('**Status.**');
      assert.ok(fe >= 0 && fe < lc && lc < st, 'Lane check between Final edits check and Status');
      for (const x of ['lane-check.mjs plan', 'lane: fast → full', 'counts as an accepted fix', 'Never set a `READY` status before one full round ran after the change']) assert.ok(d.includes(x), x);
      // the lane check runs after the edits of every round: also when the loop goes on (part 2)
      const cont = d.slice(d.indexOf('**Continue.**'), d.indexOf('**Final edits check.**'));
      assert.ok(cont.includes('first do part 4 (Lane check) on the edits of this round, then run round `k+1`'), 'Continue runs the lane check first');
      assert.ok(d.includes('It runs after the last edit of every round'));
      // a fast plan whose Claude validator fails gets the full round limit back
      assert.equal(s.includes('`<max>` becomes the `--max-rounds` value or 4, and this round is round `k` = 1 of it'), codex);
      assert.equal(s.includes('Codex skipped (fast plan)'), codex);
      assert.equal(s.includes('Codex skipped: fast plan'), codex);
      assert.equal(s.includes('Claude is OFF on a fast plan'), codex);
      assert.equal(d.includes('Run the Codex preflight of Step 0 before that round'), codex);
      assert.ok(!s.includes('@@'), 'leftover @@');
    }
  } finally {
    for (const r of [def, noCodex]) rmSync(r.dir, { recursive: true, force: true });
  }
});
