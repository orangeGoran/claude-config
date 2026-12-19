// Tests for skills/bootstrap-project: run-command allow rules and permission gaps.
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync, readdirSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SKILL, EXAMPLE, node, pipelineOf, bootstrapRepo, webUi, pipelineBash, NO_JQ, render } from './bootstrap-project-helpers.mjs';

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
    // only the Codex test review of Step 2.5 stays (--test-review-engine, plan 20261209-132913-codex-review-steps):
    // its subsection and the first line of Step 2.5 (the earlier-Codex-run check for any engine)
    const from = v.indexOf('### Test review on Codex'), to = v.indexOf('\n## ', from);
    assert.ok(from > 0 && to > from, 'the Codex test-review subsection');
    const f0 = v.indexOf('**First, with any engine**'), f1 = v.indexOf('\n\n', f0);
    assert.ok(f0 > 0 && f1 > f0 && f1 < from, 'the first line of Step 2.5');
    assert.doesNotMatch(v.slice(0, f0) + v.slice(f1, from) + v.slice(to), /Codex/);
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
    assert.match(v, /validate-implementation skill .*Base: <base>\./);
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
  const { CHAT_RULES_RE } = await import('../apps/dashboard/core/run-rules.mjs');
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
    const body = 'DENY_RULES=("Bash(rm -rf*)" "Bash(git *--ext*)"); deny_args; printf "%s\\n" "${DENY_ARGS[@]}"; DENY_RULES=(); deny_args; echo "N=${#DENY_ARGS[@]}"';
    let r = pipelineBash(repo, ['lean_start', 'deny_args'], body, { AUTO_PIPELINE_LEAN_START: '0' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n'), ['--disallowedTools', 'Bash(rm -rf*)', 'Bash(git *--ext*)', 'N=0']);
    // lean start on: the tools of LEAN_OFF_TOOLS follow the deny rules, also with no deny rule
    r = pipelineBash(repo, ['lean_start', 'deny_args'], body, { AUTO_PIPELINE_LEAN_START: '' });
    assert.equal(r.status, 0, r.stderr);
    const out = r.stdout.trim().split('\n');
    assert.deepEqual(out.slice(0, 5), ['--disallowedTools', 'Bash(rm -rf*)', 'Bash(git *--ext*)', 'CronCreate', 'CronDelete']);
    for (const t of ['Workflow', 'ScheduleWakeup', 'ReportFindings', 'WebSearch', 'ListAgents']) assert.ok(out.includes(t), t);
    for (const t of ['TaskStop', 'Monitor', 'ToolSearch', 'SendMessage', 'Skill', 'Agent']) assert.ok(!out.includes(t), t);
    assert.equal(out.at(-1), 'N=16', 'the flag and the 15 tools');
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
