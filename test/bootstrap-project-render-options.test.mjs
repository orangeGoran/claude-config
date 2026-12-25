// Tests for skills/bootstrap-project: render options (report names, install prewarm, --status, --rehash, --unused, placeholder checks, the staging gate, rules.planSections, the step gate).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLE, node, bootstrapRepo, pipelineBash } from './bootstrap-project-helpers.mjs';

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

/** Every rendered file of a repo (path → text), without .git and the answers file. */
const renderedFiles = (repo) => new Map(readdirSync(repo, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(repo, path.join(e.parentPath ?? e.path, e.name)))
  .filter((f) => !f.startsWith('.git' + path.sep) && f !== path.join('.claude', 'bootstrap.json'))
  .sort()
  .map((f) => [f, readFileSync(path.join(repo, f), 'utf8')]));
const versionBy = (by) => (p) => {
  Object.assign(p.changelog, { versionFile: 'package.json', validateCmd: 'pnpm changelog:validate' });
  if (by) p.changelog.versionBy = by; else delete p.changelog.versionBy;
  return p;
};

test('changelog.versionBy "release": no rendered text asks a PR for a version raise, and the suite marks keep the version file', () => {
  const rel = bootstrapRepo(versionBy('release')), pr = bootstrapRepo(versionBy('pr'));
  try {
    const raise = /raises `version`|Raise the version|the version raise|one-step SemVer raise|version raise\)|raise the version by one step/i;
    const asks = (files) => [...files].filter(([f, t]) => /\.(md|yml)$/.test(f) && raise.test(t)).map(([f]) => f);
    const files = renderedFiles(rel.repo), prFiles = renderedFiles(pr.repo);
    assert.deepEqual(asks(files), []);
    assert.ok(asks(prFiles).length > 3, 'the same search finds the raise texts of the default mode: ' + asks(prFiles).join(', '));
    for (const [f, t] of files) assert.doesNotMatch(t, /@@[A-Z]/, f);

    const rules = files.get('changelog.d/AGENTS.md'), entry = files.get('.claude/skills/changelog-entry/SKILL.md');
    assert.match(rules, /A normal PR does not change `version` in `package\.json`\. The release sets it/);
    assert.match(rules, /The one exception is a release PR: it changes only the version/);
    assert.match(rules, /starts its `internal` note with `BREAKING:`, at each version/);
    assert.match(entry, /^## Step 3b — Leave the version alone$/m);
    assert.match(entry, /The one exception is a release PR: it changes only the version/);
    assert.match(entry, /^If this is a release PR .*It needs no entry\. Tell the owner to put the label `no-changelog` on the PR\./m);
    assert.match(files.get('.claude/skills/skill-5-ship/SKILL.md'), /^- When the skill wrote a new file, commit it: `git add changelog\.d\/<file>`/m);
    const readme = files.get('changelog.d/README.md');
    assert.match(readme, /Do not change `version` in `package\.json`: the release sets it from the entries/);
    assert.match(readme, /The one exception is a release PR: it changes only the version/);
    assert.match(readme, /starts its `internal` note with `BREAKING:`, at each version, not only while it is `0\.x`\. The release command reads this word/);

    const planner = files.get('.claude/skills/skill-1-plan/SKILL.md');
    assert.match(planner, /No step changes `version` in `package\.json`: the release sets it\. The one exception is a plan for a release PR that changes only the version/);
    assert.match(planner, /No step changes `version` in `package\.json`, except in a plan for a release PR that changes only the version/);
    assert.match(planner, /A plan does not change the version file for its version: the release does/);
    for (const f of ['.claude/agents/plan-validator.md', '.codex/skills/validate-plan/SKILL.md']) {
      assert.match(files.get(f), /a step that changes `version` in `package\.json`.*The one exception is a plan for a release PR that changes only the version/, f);
    }
    assert.match(files.get('.codex/skills/validate-implementation/SKILL.md'), /A changed `version` in `package\.json`.*Two exceptions: a change that came in with a merge of the base, and a release PR that changes only the version/);
    assert.match(files.get('.claude/skills/skill-5-ship/SKILL.md'), /Take the base's value and make no step: the release sets the version/);

    const marks = (m) => [...m].flatMap(([f, t]) => /\.md$/.test(f) ? t.split('\n').filter((l) => l.includes('--version-file package.json')).map((l) => f + ': ' + l) : []);
    assert.ok(marks(files).length > 0);
    assert.deepEqual(marks(files), marks(prFiles));
  } finally {
    rmSync(rel.dir, { recursive: true, force: true });
    rmSync(pr.dir, { recursive: true, force: true });
  }
});

test('changelog.noEntry: the rendered changelog README names the no-entry form of the project', () => {
  const label = bootstrapRepo(versionBy(null)), body = bootstrapRepo((p) => { versionBy(null)(p).changelog.noEntry = 'body'; return p; });
  try {
    const readme = ({ repo }) => readFileSync(path.join(repo, 'changelog.d/README.md'), 'utf8');
    assert.match(readme(label), /adds no file here, unless the PR carries the `no-changelog` label\./);
    assert.match(readme(label), /needs no entry\. Put the label `no-changelog` on the PR\./);
    assert.doesNotMatch(readme(label), /Changelog: none/);
    assert.match(readme(body), /adds no file here, unless the PR says `Changelog: none — <reason>` in the PR body\./);
    assert.match(readme(body), /needs no entry\. Write the line `Changelog: none — <reason>` in the PR body\./);
    assert.doesNotMatch(readme(body), /no-changelog/);
  } finally { for (const r of [label, body]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('no changelog.versionBy renders the same files as "pr", and no text asks for a link line for a parent plan', () => {
  const none = bootstrapRepo(versionBy(null)), pr = bootstrapRepo(versionBy('pr')), rel = bootstrapRepo(versionBy('release'));
  try {
    assert.deepEqual(renderedFiles(none.repo), renderedFiles(pr.repo));
    for (const { repo } of [pr, rel]) {
      const files = renderedFiles(repo);
      assert.ok([...files.values()].some((t) => t.includes('This is the parent plan. Each change gets its own child plan')), 'the parent plan skeleton is rendered');
      for (const [f, t] of files) if (f.endsWith('.md')) assert.doesNotMatch(t, /links each parent plan|line that links it to|`\*-parent\.md`, linked from|linked under Phases/, f);
    }
  } finally {
    for (const r of [none, pr, rel]) rmSync(r.dir, { recursive: true, force: true });
  }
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
