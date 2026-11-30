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
// runs bash with the CONFIG block and the named functions of the rendered auto-pipeline.sh
function pipelineBash(repo, fns, body, env = {}) {
  const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const defs = fns.map((f) => src.match(new RegExp(`^${f}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0]).join('\n');
  return spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${defs}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...env } });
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
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr; write_run_settings "${v}" verify`);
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
    const auto = sk('skill-auto-pipeline');
    for (const s of ['## Defects in other repos', '--related=', 'gh issue create --repo', 'from-pipeline', 'needs-triage', 'Would open a ticket in',
      'ticket creating: D<n>', '<!-- defects-other-repos:start -->', '<redacted>', 'the writes of item 7.5',
      // a successful empty recovery read lets a line that an earlier resume left at failed (recovery) be created
      'set the line to `ticket: open` (also a line that an earlier resume left at `failed (recovery: …)`)'])
      assert.ok(auto.includes(s), 'skill-auto-pipeline has ' + s);
    assert.ok(sk('skill-4-verify').includes('other repo ('));
    assert.ok(sk('skill-1-plan').includes('gh issue list --label from-pipeline'));
    assert.ok(sk('decision-sheet').includes('Defects in other repos'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const no = bootstrapRepo((p) => { delete p.git.tickets; return p; });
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

test('a browser-test run adds the /tmp/claude-<uid> folder, so the session can write its click script', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const r = pipelineBash(repo, ['add_dir_args'], 'add_dir_args; printf "%s\\n" "${ADD_DIR_ARGS[@]}"; BROWSER_TEST_PROJECT=; add_dir_args; echo "N=${#ADD_DIR_ARGS[@]}"');
    assert.equal(r.status, 0, r.stderr);
    const tmp = realpathSync('/tmp');
    assert.ok(r.stdout.startsWith(`--add-dir\n${tmp}/claude-${process.getuid()}\n`), r.stdout);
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

test('the reporting rules and the browser-test gate render into the skills that report', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const skill = (r, s) => readFileSync(path.join(r, '.claude/skills', s, 'SKILL.md'), 'utf8');
    for (const s of ['skill-3-test', 'skill-4-verify', 'skill-5-ship', 'decision-sheet', 'pr-feedback']) {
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
    writeFileSync(path.join(bin, 'claude'), `#!/usr/bin/env bash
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
      assert.match(read(r, '.claude/skills/skill-auto-pipeline/SKILL.md'), /codex-report/);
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
    assert.match(read(on.repo, '.claude/skills/skill-auto-pipeline/SKILL.md'), /--codex-report <path>` with the Codex report that row 1 names \(`\.plans\/\.code-reviews\/<branch-with-slashes-as-dashes>-codex\.md`/);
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
    assert.doesNotMatch(read(off.repo, '.claude/skills/skill-auto-pipeline/SKILL.md'), /codex-report/);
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
    assert.deepEqual(planOf(out, 'ana-plan').waits, { conditions: ['acme-web PR #12 merged'], met: true, checkedAt: now, stale: false, note: null });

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
    assert.match(stopRule(auto), /`k` < `<max>` → run round `k\+1`/);
    assert.match(read(on.repo, '.claude/agents/plan-validator.md'), /-validation-claude-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/skill-validate-plan/SKILL.md'), /-validation-claude-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/apply-validation/SKILL.md'), /-validation-round-<n>\.md/);
    assert.match(read(on.repo, '.claude/skills/plans-parallel/SKILL.md'), /<r>r/);
    assert.match(read(on.repo, 'AGENTS.md'), /-validation-round-<n>\.md/);
    const autoOff = read(off.repo, '.claude/skills/skill-auto-validate-plan/SKILL.md');
    assert.match(autoOff, /-validation-claude-<n>\.md/);
    assert.match(autoOff, /-validation-round-<n>\.md/);
    assert.match(stopRule(autoOff), /`k` < `<max>` → run round `k\+1`/);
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
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, modules: { ...p.modules, codex: false }, registry: { ...p.registry, browserTest: false }, git: { ...p.git, tickets: {} } }));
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
const readF = (r, f) => readFileSync(path.join(r, f), 'utf8');
const skillOf = (r, s) => readF(r, `.claude/skills/${s}/SKILL.md`);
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
    assert.match(t2, /argument-hint: "<plan file> \[--unattended\]"/);
    assert.ok(skillOf(def.repo, 'test-review').includes('(Step 3), when one exists'));
    const pipe = skillOf(def.repo, 'skill-auto-pipeline');
    assert.ok(pipe.includes('this run counts for it'));
    // the regression gate comes before "Run every command", which skips a "Test (full)" the gate ran
    const gate = pipe.indexOf('If its review loop (with the lint run after it) or its test review changed a file');
    const runAll = pipe.indexOf('Run every command in the plan');
    assert.ok(gate >= 0 && runAll > gate, `${gate} ${runAll}`);
    assert.ok(pipe.includes('(except a "Test (full)" command that the regression gate already ran on the same tree)'));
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
    for (const s of ['skill-5-ship', 'decision-sheet', 'pr-feedback']) assert.match(skillOf(repo, s), /When the evidence changes after the PR opened/, s);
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
    const pipe = skillOf(def.repo, 'skill-auto-pipeline');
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
    assert.match(readF(def.repo, 'AGENTS.md'), /`\/decision-sheet` \("to PR" mode\) → one commit for the whole plan/);
    assert.ok(readF(def.repo, 'AGENTS.md').includes('In "to PR" mode the pipeline runs it before the commit'));
    // codex off: the sheet runs without --fix
    assert.ok(!between(skillOf(noCodex.repo, 'skill-auto-pipeline'), '**Before the commit.**', '**No change**').includes('--fix'));
    // decision sheet off: no sheet text, the numbers stay
    const off = skillOf(noSheet.repo, 'skill-auto-pipeline');
    for (const bad of ['Decision sheet', 'decision sheet: done', "decision sheet's fixes", 'decision sheet']) assert.ok(!off.includes(bad), bad);
    assert.ok(off.includes('6. **Commit**'));
    assert.ok(off.includes('7. **Ship**'));
  } finally {
    for (const r of [def, noCodex, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the skill-5-ship browser-test rebuild of the sheet runs no second Codex review', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    assert.match(skillOf(repo, 'skill-5-ship'), /build the sheet again first: read `\.claude\/skills\/decision-sheet\/SKILL\.md` and follow it with the same `--out` and `--no-codex`, and copy the Codex line and the Codex questions from the old sheet into the new one/);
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
        '`k` < `<max>` → run round `k+1`. Do not set a status']) {
        assert.ok(stepD.includes(want), `${r}: step d: ${want}`);
      }
      assert.doesNotMatch(v, /@@/);
      assert.doesNotMatch(v, /max 2 round/i);
      assert.doesNotMatch(v, /third round/);
      assert.ok(!v.includes('`k` < 2'));
      assert.ok(skillOf(r, 'skill-1-plan').includes('all rounds (max 4; most plans stop earlier)'));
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
      ['run-usage.selftest.mjs', ['process']], ['changelog-validate.mjs', ['process', 'console']], ['vscode-session-copy.mjs', ['process', 'console']]]) {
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
    writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho "fake claude $2"\n', { mode: 0o755 });
    writeFileSync(path.join(c.repo, '.plans/ana-plan.md'), '# Plan: Ana\n');
    const env = { ...process.env, HOME: c.dir, PATH: `${bin}:${process.env.PATH}` };
    const run = () => spawnSync('bash', ['.claude/scripts/run-skill.sh', 'skill-2-implement', '.plans/ana-plan.md'], { cwd: c.repo, encoding: 'utf8', env });
    assert.ok(!readF(c.repo, '.claude/scripts/run-skill.sh').includes('.auto-run.lock'), 'no lock check: no template writes the lock');
    const ran = run();
    assert.equal(ran.status, 0, ran.stderr);
    assert.match(ran.stdout, /fake claude \/skill-2-implement \.plans\/ana-plan\.md/);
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
const answersOf = (repo) => JSON.parse(readFileSync(path.join(repo, ANSWERS), 'utf8'));
const editAnswers = (repo, fn) => {
  const p = answersOf(repo);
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
  editAnswers(r.repo, edit);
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
    editAnswers(repo, noEntryBody);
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
    const a = answersOf(repo);
    assert.equal(a.changelog.noEntry, 'body');
    assert.equal(a.changelog.validateCmd, undefined);
    assert.match(a.renderHash, /^[0-9a-f]{16}$/);
    const st = statusOf(repo);
    assert.deepEqual(st.pending, ['changelog.validateCmd']);
    assert.equal(st.hash, st.saved);
    const rh = node('render.mjs', ['.', '--rehash'], repo);
    assert.equal(rh.status, 0, rh.stderr);
    assert.equal(answersOf(repo).changelog.noEntry, 'body');

    // a first render with no --apply records firstPlanTs and no hash
    editAnswers(fresh.repo, (p) => { delete p.renderHash; delete p.firstPlanTs; });
    const fr = node('render.mjs', ['.', '--stage', fresh.stage], fresh.repo);
    assert.equal(fr.status, 0, fr.stderr);
    const fa = answersOf(fresh.repo);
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
    const a = answersOf(repo);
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
    assert.equal(answersOf(repo).changelog.validateCmd, 'pnpm changelog:validate');
    let st = statusOf(repo);
    assert.notEqual(st.hash, st.saved);
    // the hand merge: the new text plus the owner line, then --rehash
    writeFileSync(f, after + '\nAna Example keeps this line.\n');
    assert.equal(node('render.mjs', ['.', '--rehash'], repo).status, 0);
    st = statusOf(repo);
    assert.equal(st.hash, st.saved);
    rmSync(out.before, { recursive: true, force: true });
    rmSync(out.after, { recursive: true, force: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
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
    editAnswers(repo, (p) => { p.renderHash = '0000000000000000'; });
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.written.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(answersOf(repo).renderHash, '0000000000000000');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // an old hash and a hand merge: no --rehash (it would hide the open template update)
  const two = pendingRepo(noEntryBody);
  try {
    editAnswers(two.repo, (p) => { p.renderHash = '0000000000000000'; });
    writeFileSync(path.join(two.repo, 'AGENTS.md'), readFileSync(path.join(two.repo, 'AGENTS.md'), 'utf8') + '\nAna Example keeps this line.\n');
    const out = JSON.parse(setValue(two.repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.ok(out.mergeByHand.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(out.rehash, false);
    assert.equal(answersOf(two.repo).renderHash, '0000000000000000');
    rmSync(out.before, { recursive: true, force: true });
    rmSync(out.after, { recursive: true, force: true });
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

test('the pr-feedback skill renders the bootstrap upgrade value step', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const t = readFileSync(path.join(repo, '.claude/skills/pr-feedback/SKILL.md'), 'utf8');
    assert.ok(t.includes('bootstrap-upgrade:value'));
    assert.ok(t.includes("render.mjs . --set '<key>=<value>'"));
    assert.ok(t.includes('author_association'));
    assert.ok(!t.includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
