// Tests for skills/bootstrap-project: render a throwaway repo, verify it, upgrade it.
// Everything runs in a temp folder; nothing touches ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SKILL, EXAMPLE, node, readF, skillOf, PIPELINE_FILES, pipelineOf, bootstrapRepo, webUi, pipelineBash, NO_JQ, between, renderedFiles, CHAIN_SLUG, SPLIT_FIXTURES, LANE_RULE, chainSetup } from './bootstrap-project-helpers.mjs';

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

// ---- cross-repo tickets: DASH_RELATED_REPOS, the "to PR" ticket rules, the rendered skill text ----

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
    for (const l of starts) assert.ok(l.includes('--base=$run_base$related_arg'), l);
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

// ---- smaller session start (plan 20261210-102315-smaller-session-start) ----
// the count of each anchor in the old single SKILL.md, rendered once before the split
const ANCHOR_COUNTS = {
  all: { '`RUNNING`': 9, '`IMPLEMENTED`': 3, '`TESTED`': 4, '`VERIFIED`': 5, '`DOCUMENTED`': 3, '`COMMITTED — READY TO PUSH`': 3, '`PR OPEN': 10, '`FAILED: ': 12, '`BLOCKED': 11,
    '`NEEDS DECISION': 7, '`VERIFIED — AWAITING REVIEW`': 2, 'Test starts': 2, 'Verify starts': 2, 'Document starts': 2, 'Finish starts': 2, 'suite full runs between sessions; then': 0,
    'item 5.2': 4, 'item 7.6': 6, '## Unit-suite runs': 9, '## Needs decision': 1, '## Defects in other repos': 4 },
  noSheet: { '`RUNNING`': 4, '`IMPLEMENTED`': 3, '`TESTED`': 4, '`VERIFIED`': 5, '`DOCUMENTED`': 2, '`COMMITTED — READY TO PUSH`': 2, '`PR OPEN': 5, '`FAILED: ': 10, '`BLOCKED': 10,
    '`NEEDS DECISION': 7, '`VERIFIED — AWAITING REVIEW`': 2, 'Test starts': 2, 'Verify starts': 2, 'Document starts': 2, 'Finish starts': 0, 'suite full runs between sessions; then': 0,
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
    // user skills, and synced claude.ai skills in ~/.claude/skills/synced/<id>/<name>/
    for (const s of ['browser-usability-test', 'merge-parent', 'hand-review', 'skill-3-test', 'synced/bucket-1/pdf', 'synced/bucket-2/pdf', 'synced/bucket-2/docx']) {
      mkdirSync(path.join(home, '.claude/skills', s), { recursive: true });
      writeFileSync(path.join(home, '.claude/skills', s, 'SKILL.md'), `---\nname: ${path.basename(s)}\n---\n`);
    }
    // a folder with no SKILL.md is no skill
    mkdirSync(path.join(home, '.claude/skills/synced/bucket-1/notes'), { recursive: true });
    // the worktree has its own skill named like a built-in skill: it stays on
    mkdirSync(path.join(repo, '.claude/skills/verify'), { recursive: true });
    const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    const builtIn = src.match(/^LEAN_OFF_SKILLS=\(([^)]*)\)/m)[1].trim().split(/\s+/);
    for (const keep of ['code-review', 'browser-usability-test']) assert.ok(!builtIn.includes(keep), keep);
    const repoOnly = src.match(/^LEAN_OFF_REPO_SKILLS=\(([^)]*)\)/m)[1].trim().split(/\s+/);
    const offMap = (names) => Object.fromEntries(names.map((n) => [n, 'off']));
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
    assert.deepEqual(on.skillOverrides, offMap(['merge-parent', 'hand-review', 'pdf', 'docx', ...builtIn.filter((n) => n !== 'verify'), ...repoOnly]));
    assert.deepEqual(on.claudeMdExcludes, [path.join(home, '.claude/CLAUDE.md')]);
    assert.deepEqual(on.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1' });
    assert.ok(on.hooks.PreCompact, 'the compaction hooks stay');
    // no worktree: the main checkout ($REPO, here with no .claude/skills/) decides, so skill-3-test is off too
    const main = settings('main.json', 'pr');
    assert.deepEqual(main.skillOverrides, offMap(['merge-parent', 'hand-review', 'skill-3-test', 'pdf', 'docx', ...builtIn, ...repoOnly]));
    const off = settings('off.json', `pr "${repo}" ${CHAIN_SLUG}`, { AUTO_PIPELINE_LEAN_START: '0' });
    for (const k of ['disableClaudeAiConnectors', 'skillOverrides', 'claudeMdExcludes']) assert.ok(!(k in off), k);
    assert.deepEqual(off.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }, 'the compaction keys as before');
    assert.deepEqual(off.permissions, on.permissions);
    const none = settings('none.json', 'pr', { HOME: path.join(dir, 'no-home') });
    assert.deepEqual(none.skillOverrides, offMap([...builtIn, ...repoOnly]), 'no skills folder: the built-in and the repo-only skills');
    assert.equal(none.disableClaudeAiConnectors, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('write_run_settings: the skills that a pipeline run calls stay on', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const home = path.join(dir, 'home');
    for (const s of ['browser-usability-test', 'merge-parent', 'skill-3-test']) {
      mkdirSync(path.join(home, '.claude/skills', s), { recursive: true });
      writeFileSync(path.join(home, '.claude/skills', s, 'SKILL.md'), `---\nname: ${s}\n---\n`);
    }
    const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    const repoOnly = src.match(/^LEAN_OFF_REPO_SKILLS=\(([^)]*)\)/m)[1].trim().split(/\s+/);
    // the template skill folders, and the Skill-tool calls in the files of the skills that a run uses
    const roots = [path.join(SKILL, 'templates/core/dot-claude/skills'),
      ...readdirSync(path.join(SKILL, 'templates/modules')).map((m) => path.join(SKILL, 'templates/modules', m, 'dot-claude/skills')).filter((d) => existsSync(d))];
    const folders = roots.flatMap((r) => readdirSync(r, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => ({ name: e.name, dir: path.join(r, e.name) })));
    const runSkills = folders.filter((f) => !repoOnly.includes(f.name));
    const called = new Set();
    for (const f of runSkills) {
      for (const file of readdirSync(f.dir, { recursive: true })) {
        if (!String(file).endsWith('.md')) continue;
        for (const m of readFileSync(path.join(f.dir, String(file)), 'utf8').matchAll(/skill: "([^"]+)"/g)) called.add(m[1]);
      }
    }
    assert.ok(called.size > 0, 'the search finds the Skill-tool calls of the template skills');
    const kept = [...new Set([...runSkills.map((f) => f.name), ...called, 'browser-usability-test'])];
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings'];
    const settings = (name, env = {}) => {
      const out = path.join(dir, name);
      const r = pipelineBash(repo, fns, `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${out}" pr "${repo}" ${CHAIN_SLUG}`,
        { HOME: home, DASH_LOCAL_REPOS: '', AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_LEAN_START: '', ...env });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(out, 'utf8'));
    };
    const on = settings('on.json');
    for (const k of kept) assert.ok(!(k in on.skillOverrides), `${k} stays on`);
    for (const k of ['merge-parent', ...repoOnly]) assert.equal(on.skillOverrides[k], 'off', k);
    // the 8 names of the plan, typed here so a name dropped from an array fails the test
    const planned = ['init', 'keybindings-help', 'security-review', 'plans-parallel', 'skill-1-plan', 'skill-auto-validate-plan', 'skill-validate-plan', 'staging-review'];
    for (const k of planned) assert.equal(on.skillOverrides[k], 'off', k);
    assert.ok(!('skillOverrides' in settings('off.json', { AUTO_PIPELINE_LEAN_START: '0' })));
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

// ---- engine per step (plan 20261209-132913-codex-review-steps) ----
// pipelineBash passes process.env through, and a pipeline run of this plan can have them set
const NO_ENGINE = { AUTO_PIPELINE_ENGINE_IMPLEMENT: '', AUTO_PIPELINE_ENGINE_TEST: '', AUTO_PIPELINE_ENGINE_CODE_REVIEW: '', AUTO_PIPELINE_ENGINE_TEST_REVIEW: '', AUTO_PIPELINE_ENGINE_NOTE: '' };

test('engine_args: codex only for the exact value codex, in the order code-review, test-review', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const args = (env) => {
      const r = pipelineBash(repo, ['engine_args'], `printf '[%s]' "$(engine_args)"; echo "|rc=$?"`, { ...NO_ENGINE, ...env });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    assert.equal(args({}), '[]|rc=0');
    assert.equal(args({ AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex' }), '[ --test-review-engine=codex]|rc=0');
    assert.equal(args({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex' }),
      '[ --code-review-engine=codex --test-review-engine=codex]|rc=0');
    assert.equal(args({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'CODEX', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'claude' }), '[]|rc=0');
    // claude-lean: a value of the code-review step only
    assert.equal(args({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-lean', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex' }),
      '[ --code-review-engine=claude-lean --test-review-engine=codex]|rc=0');
    assert.equal(args({ AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'claude-lean' }), '[]|rc=0');
    assert.equal(args({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-leaner' }), '[]|rc=0');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('engine_line: the engines requested, a bad value named and cleaned, and the dashboard note on one line', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const report = path.join(dir, 'report.md');
    const line = (env) => {
      writeFileSync(report, '');
      const r = pipelineBash(repo, ['now', 'engine_line'], `engine_line "${report}"; echo "rc=$?"`, { ...NO_ENGINE, ...env });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), 'rc=0');
      const lines = readFileSync(report, 'utf8').split('\n').filter(Boolean);
      assert.equal(lines.length, 1, lines.join('\n'));
      assert.match(lines[0], /^- \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} — engines requested: /);
      return lines[0].slice(lines[0].indexOf('engines requested'));
    };
    const all = 'engines requested: implement claude, test claude, code-review claude, test-review claude';
    assert.equal(line({}), all);
    assert.equal(line({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'codex near its limit: seven_day 93%' }),
      'engines requested: implement claude, test claude, code-review codex, test-review claude (codex near its limit: seven_day 93%)');
    assert.equal(line({ AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex' }),
      'engines requested: implement codex, test codex, code-review claude, test-review claude');
    assert.ok(line({ AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'gpt;rm' })
      .endsWith('; AUTO_PIPELINE_ENGINE_TEST_REVIEW=gptrm is not claude or codex'));
    assert.equal(line({ AUTO_PIPELINE_ENGINE_TEST: 'gpt!' }), `${all}; AUTO_PIPELINE_ENGINE_TEST=gpt is not claude or codex`);
    assert.equal(line({ AUTO_PIPELINE_ENGINE_NOTE: 'first\nsecond' }), `${all} (first second)`);
    // claude-lean: a known value of code-review, a bad value of every other step
    assert.equal(line({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-lean' }),
      'engines requested: implement claude, test claude, code-review claude-lean, test-review claude');
    assert.equal(line({ AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'claude-lean' }), `${all}; AUTO_PIPELINE_ENGINE_TEST_REVIEW=claude-lean is not claude or codex`);
    assert.equal(line({ AUTO_PIPELINE_ENGINE_IMPLEMENT: 'x=codex' }), `${all}; AUTO_PIPELINE_ENGINE_IMPLEMENT=xcodex is not claude or codex`);
    // the length limits: a bad value keeps 40 characters, the note 160
    assert.equal(line({ AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'a'.repeat(60) }),
      `${all}; AUTO_PIPELINE_ENGINE_CODE_REVIEW=${'a'.repeat(40)} is not claude or codex`);
    assert.equal(line({ AUTO_PIPELINE_ENGINE_NOTE: 'n'.repeat(200) }), `${all} (${'n'.repeat(160)})`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launch and the resume pass $engine_arg after the fresh-sessions part and write the engine line', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const resume = src.slice(src.indexOf('# --- subcommand: resume'), src.indexOf('# --- launch'));
    const launch = src.slice(src.indexOf('# --- launch'));
    const starts = src.split('\n').filter((l) => l.includes('start_session "$wt" "/skill-auto-pipeline $plan_base'));
    assert.equal(starts.length, 2);
    for (const l of starts) assert.ok(l.includes('$related_arg$fresh_arg$engine_arg'), l);
    assert.ok(launch.includes('engine_arg="$(engine_args)"'));
    assert.ok(launch.includes('--base=$run_base$related_arg$fresh_arg$engine_arg"\n'), 'the launch chain prompt');
    assert.ok(launch.indexOf('engine_line "$report"') > 0 && launch.indexOf('engine_line "$report"') < launch.indexOf('start_session "$wt"'),
      'the launch writes the engine line before start_session');
    assert.ok(resume.includes('engine_arg="$(engine_args)"'));
    assert.ok(resume.includes('--base=$run_base$related_arg$(fresh_flag)$engine_arg"'), 'the resume chain prompt');
    const req = resume.indexOf('— resume requested (mode: $STOP_AFTER)');
    assert.ok(req > 0 && resume.indexOf('engine_line "$report"') > req, 'the resume writes the engine line after the resume requested line');
    const usage = spawnSync('bash', [f, '--help'], { cwd: repo, encoding: 'utf8' });
    assert.match(usage.stdout, /AUTO_PIPELINE_ENGINE_NOTE: why the dashboard set a step back to claude\./);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a fresh-sessions chain keeps the engine option in each prompt', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const opt = ' --test-review-engine=codex';
  const r = s.run({ prompt: s.base + opt, chain: s.base + opt,
    env: { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  for (const p of r.prompts) assert.ok(p.includes(opt), p);
  assert.ok(r.prompts[1].startsWith(s.base + opt + ' --start-at=verify'), r.prompts[1]);
});

test('skill-4-verify: the code-review and test-review engines render with the codex, codexInVerify and test-review answers', () => {
  const def = bootstrapRepo();
  const noCiv = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  const noTr = bootstrapRepo((p) => { p.modules['test-review'] = false; return p; });
  try {
    const hints = (s) => s.split('\n').filter((l) => l.startsWith('argument-hint:'));
    const v = skillOf(def.repo, 'skill-4-verify');
    for (const x of ['-codex-started.txt', 'ended', 'BLOCKED: test-review (an earlier Codex run did not end)',
      '-c sandbox_workspace_write.network_access=false', '--code-review-engine=codex', 'Claude: fallback (Codex OFF: <reason>)',
      'an earlier round set it OFF for the rest of the run', '-before-codex.md', 'git status --porcelain --ignored --untracked-files=all -- .claude .vscode .codex',
      'test-review engine: codex → claude (<reason in a few words>)', 'timeout: 3600000', '</dev/null', 'INVALID (sandbox: …)',
      'a path under `.claude/`, `.vscode/` or `.codex/` is never allowed', 'git rev-parse HEAD', 'git hash-object', '--test-review-engine=codex']) {
      assert.ok(v.includes(x), `default: ${x}`);
    }
    assert.deepEqual(hints(v), ['argument-hint: "[plan file | files] [--unattended] [--no-codex] [--base <ref>] [--code-review-engine=claude|codex|claude-lean] [--test-review-engine=claude|codex]"']);
    assert.ok(v.indexOf('After it returns, write `test-review engine: codex → claude') > v.indexOf('then run the Claude test review'),
      'the engine line is written after the Claude fallback returns');
    const s25 = v.indexOf('## Step 2.5');
    const first = v.indexOf('**First, with any engine**', s25);
    assert.ok(s25 >= 0 && first > s25 && first < v.indexOf('Invoke `Skill(skill: "test-review"', s25),
      'the earlier-Codex-run check comes before the Claude test review, for any engine');
    const firstPara = v.slice(first, v.indexOf('\n\n', first));
    assert.ok(firstPara.includes('with `--test-review-engine=codex`, go to "Test review on Codex" below and do not invoke the `Skill` call'),
      'the codex engine skips the Claude test review before it (no double review)');
    assert.doesNotMatch(v, /@@/);

    const c = skillOf(noCiv.repo, 'skill-4-verify');
    assert.ok(!c.includes('--code-review-engine=codex'), 'codexInVerify false: no codex code-review engine');
    assert.ok(c.includes('--code-review-engine=claude-lean'), 'codexInVerify false: the lean reviewer stays');
    assert.ok(c.includes('--test-review-engine=codex') && c.includes('-before-codex.md') && c.includes('-codex-started.txt'));
    assert.deepEqual(hints(c), ['argument-hint: "[plan file | files] [--unattended] [--base <ref>] [--code-review-engine=claude|claude-lean] [--test-review-engine=claude|codex]"']);

    const n = skillOf(noCodex.repo, 'skill-4-verify');
    assert.doesNotMatch(n, /engine=codex|test-review-engine/, 'the codex module off: no Codex engine text');
    assert.deepEqual(hints(n), ['argument-hint: "[plan file | files] [--unattended] [--base <ref>] [--code-review-engine=claude|claude-lean]"']);
    assert.ok(!existsSync(path.join(noCodex.repo, '.codex/skills/test-review/SKILL.md')), 'the codex module off: no Codex test-review skill');

    const tr = skillOf(noTr.repo, 'skill-4-verify');
    assert.ok(!tr.includes('--test-review-engine'));
    assert.ok(tr.includes('--code-review-engine=codex'));
    assert.equal(hints(tr).length, 1);
    assert.ok(!existsSync(path.join(noTr.repo, '.codex/skills/test-review/SKILL.md')));
  } finally {
    for (const x of [def, noCiv, noCodex, noTr]) rmSync(x.dir, { recursive: true, force: true });
  }
});

// ---- the lean reviewer of verify (--code-review-engine=claude-lean) ----
const REVIEW_PATCH_ROWS = [
  '| Review patch (lean reviewer of verify) | `node .claude/scripts/review-patch.mjs --base <ref> --out <.plans/ file>` |',
  '| Test review-patch.mjs | `node --test .claude/scripts/review-patch.selftest.mjs` |'];
const REVIEW_PATCH_RULE = 'Bash(node .claude/scripts/review-patch.mjs *)';

test('the lean reviewer renders: a read-only agent, review-patch.mjs with its rows and rules, and the lean steps of verify', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    const { repo } = def;
    const agent = readF(repo, '.claude/agents/lean-reviewer.md');
    assert.match(agent, /^name: lean-reviewer$/m);
    assert.match(agent, /^tools: Read, Grep, Glob$/m, 'read-only: no Bash, Edit or Write');
    for (const x of ['the patch file', 'bug | missing-test | edge-case | failure-path', '"severity"', '"kind"', '"file"', '"line"', '"title"', '"detail"',
      'A change that breaks a hard rule']) assert.ok(agent.includes(x), `agent: ${x}`);
    assert.doesNotMatch(agent, /@@/);
    for (const f of ['review-patch.mjs', 'review-patch.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/review-patch.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    for (const row of REVIEW_PATCH_ROWS) assert.ok(readF(repo, 'AGENTS.md').includes(row), row);
    assert.ok(readF(repo, 'AGENTS.md').includes('the review-patch rows'));
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(REVIEW_PATCH_RULE) && allow.includes('Bash(node --test .claude/scripts/review-patch.selftest.mjs)'));
    const r = pipelineBash(repo, [], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.split('\n').includes(REVIEW_PATCH_RULE), r.stdout);
    assert.ok(readF(repo, '.gitignore').split('\n').includes('.plans/.code-reviews/'));
    for (const v of [skillOf(repo, 'skill-4-verify'), skillOf(noCodex.repo, 'skill-4-verify')]) {
      const lean = v.slice(v.indexOf('### Lean reviewer (`--code-review-engine=claude-lean`)'));
      assert.ok(v.indexOf('### Lean reviewer') > v.indexOf('## Step 1') && v.indexOf('### Lean reviewer') < v.indexOf('## Step 2'), 'inside Step 1');
      for (const x of ['node .claude/scripts/review-patch.mjs --base <base> --out .plans/.code-reviews/<branch>-lean-<n>.patch',
        'subagent_type: "lean-reviewer"', 'the `## Hard rules` section of `AGENTS.md` word for word', 'Do not read the patch yourself',
        'Round <n>, Claude (lean reviewer): <f> findings, <k> fixed, <d> deferred, <r> rejected',
        'Claude: fallback (lean reviewer: <reason>)', '`-lean-2.patch`']) assert.ok(lean.includes(x), x);
      assert.ok(v.includes('With `--code-review-engine=claude-lean`, run the **Lean reviewer** below in place of this call.'));
      assert.doesNotMatch(v, /@@/);
    }
    const phase = readF(repo, '.claude/skills/skill-auto-pipeline/phase-verify.md');
    assert.ok(phase.includes('(`--code-review-engine=codex` or `--code-review-engine=claude-lean`, `--test-review-engine=codex`)'));
    assert.ok(phase.includes('Copy each of its `Round <n>, Claude (lean reviewer): …` lines word for word under `## Code review`.'));
  } finally {
    for (const x of [def, noCodex]) rmSync(x.dir, { recursive: true, force: true });
  }
});

test('the browser tester renders: a Sonnet agent with a lean start, no tool-call cap, the not-tested list and no tree edits', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    assert.ok(existsSync(path.join(repo, '.claude/agents/browser-tester.md')), 'the agent file is rendered');
    const agent = readF(repo, '.claude/agents/browser-tester.md');
    assert.match(agent, /^name: browser-tester$/m);
    assert.match(agent, /^model: sonnet$/m);
    assert.match(agent, /^tools: Bash, Read, Write, Edit, Glob, Grep$/m);
    assert.doesNotMatch(agent, /maxTurns/, 'owner decision 1B: no hard stop, no maxTurns');
    assert.doesNotMatch(agent, /about 60 tool calls|not tested \(budget\)/, 'owner decision 2026-12-21: no cap on tool calls');
    for (const x of ['no cap on tool calls', 'not tested', 'read the skill once and `notes.md` once', 'changed files',
      'never edit a file of the repo tree', "the project's `flows/` folder", 'Run each script in the foreground', '`timeout: 600000`', 'compare mode',
      'Same in every place', 'A not-tested item is not a finding', '`notTested` list', 'never skipped',
      'keep the check as it is and report it', 'the After shot only', 'the version files',
      'with its reason',
      'test only the findings and the untested items of the brief, and the screens that their fixes changed, at the widths of the finding',
      'remove an item from `notTested` when the round tests it', 'Save `items.json` after each route',
      // the replay set (plan 2 of the browser test diet)
      'check(cond, message)', '## Replay set', 'replay.mjs pack', '--to <QA_DIR>/replay/<plan slug>', 'replay: none (<first error>)',
      'A repair round', 'in a repair round: the replay path', 'Leave out the scripts of the old code',
      'copy each named broken script from the replay folder to the scratchpad']) assert.ok(agent.includes(x), `agent: ${x}`);
    assert.doesNotMatch(agent, /@@/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the Codex test-review skill renders with the test-review module and names the files, the sandbox rules and its limits', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const s = readF(repo, '.codex/skills/test-review/SKILL.md');
    for (const x of ['.claude/skills/test-review/SKILL.md', '.claude/agents/test-reviewer.md', 'Baseline first', 'INVALID (sandbox: network)',
      'INVALID (sandbox: baseline failed)', 'NOT RUN (full suite)', 'waits in the test line first', '`no line (pool: …)`', 'Test review: OFF', 'git commit', 'bare']) {
      assert.ok(s.includes(x), x);
    }
    assert.match(s, /^name: test-review$/m);
    const base = s.indexOf('**Baseline first**');
    assert.ok(s.indexOf('`INVALID (command)`, and the script does not run it', base) > base &&
      s.indexOf('`INVALID (command)`, and the script does not run it', base) < s.indexOf('Else the script runs each check', base),
      'the command check comes before the baseline run');
    // the old Codex label is gone (built from two parts, so a grep for it does not find this test)
    assert.ok(!s.includes('sandbox: ' + 'check slot'));
    // NOT RUN is decided first: before Step 2's other checks, the --max-checks choice and the baseline
    const notRun = s.indexOf('**NOT RUN first**');
    assert.ok(notRun >= 0 && notRun < base, 'NOT RUN first comes before Baseline first');
    const notRunText = s.slice(notRun, base);
    assert.ok(notRunText.includes('before the `--max-checks` choice'), 'NOT RUN before --max-checks');
    assert.ok(notRunText.includes('This holds also when the Claude files are older'), 'NOT RUN holds with old Claude files');
    for (const x of ['starts with `not run:`', 'no baseline, no revert edit', 'under `Open for a human`']) assert.ok(notRunText.includes(x), x);
    // --fix runs no full suite for a new test
    const fix = s.slice(s.indexOf('**Step 4 (`--fix`).**'), s.indexOf('**"Run Bash in this session'));
    assert.ok(fix.includes('never with "Test (full)"') && fix.includes('not run (no Test (end to end) row)'), fix);
    assert.doesNotMatch(s, /@@/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('render --vars lists VERIFY_ENGINE_HINT', () => {
  const r = node('render.mjs', ['--vars']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\bVERIFY_ENGINE_HINT\b/);
});

test('skill-auto-pipeline takes both engine options and its Verify phase passes them to /skill-4-verify', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const core = skillOf(repo, 'skill-auto-pipeline');
    const hint = core.split('\n').find((l) => l.startsWith('argument-hint:'));
    assert.ok(hint.includes('[--code-review-engine=claude|codex|claude-lean] [--test-review-engine=claude|codex]'), hint);
    assert.ok(core.includes('and the engine options (default `claude`; `phase-verify.md`)'));
    const verify = readF(repo, '.claude/skills/skill-auto-pipeline/phase-verify.md');
    assert.ok(verify.includes('invoke `/skill-4-verify <plan-file> --unattended --base origin/<base>`, plus each engine option that the run got'));
    assert.ok(verify.includes('With `--code-review-engine=codex`, each round is one Codex review only'));
    assert.ok(verify.includes('copy the `test-review engine:` line of its Tests row under `## Test review` too'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
