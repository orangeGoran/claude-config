// The shared helpers of the test/bootstrap-project*.test.mjs files: render a throwaway repo, run parts of its
// auto-pipeline.sh, run its plan-lanes.mjs, and the fake claude of the fresh-session chain tests.
// Each test/bootstrap-project*.test.mjs file imports what it uses. Not a test file: the npm test glob skips it.
// Made-up data only (acme-api, Ana Example). Nothing touches ~/.claude.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
export const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
export const node = (script, args, cwd) => spawnSync(process.execPath, [path.join(SKILL, 'scripts', script), ...args], { cwd, encoding: 'utf8' });
// file readers of a rendered repo; defined before the first test, so a --test-name-pattern run never reads them too early
export const readF = (r, f) => readFileSync(path.join(r, f), 'utf8');
export const skillOf = (r, s) => readF(r, `.claude/skills/${s}/SKILL.md`);
// the files of the pipeline skill: the core SKILL.md and the files it loads on demand,
// in the order their sections had in the old single SKILL.md
export const PIPELINE_FILES = ['SKILL.md', 'unit-suite.md', 'phase-implement-test.md', 'phase-verify.md', 'needs-decision.md', 'defects.md', 'phase-document-commit.md', 'phase-ship-finish.md', 'phase-fast.md'];
// the whole pipeline skill text: the core and its phase files, joined in the old order
export const pipelineOf = (r) => PIPELINE_FILES.map((f) => readF(r, `.claude/skills/skill-auto-pipeline/${f}`)).join('\n');

// a new repo with a package.json and the example answers, rendered with --apply new
export function bootstrapRepo(edit = (p) => p) {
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

// a web UI with the browser test on and one preflight command
export const webUi = (p) => {
  p.registry = { ...p.registry, browserTest: true, role: 'frontend', appUrl: 'http://localhost:3000' };
  p.pipeline.preflight = ['pnpm theme:generate'];
  return p;
};
// an empty HOME for the bash tests: write_run_settings reads ~/.claude/skills/ (lean start)
export const EMPTY_HOME = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-home-'));
process.on('exit', () => rmSync(EMPTY_HOME, { recursive: true, force: true }));
// runs bash with the CONFIG block and the named functions of the rendered auto-pipeline.sh;
// with write_run_settings, HOME is an empty temp folder unless env sets it
export function pipelineBash(repo, fns, body, env = {}) {
  const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const defs = fns.map((f) => src.match(new RegExp(`^${f}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0]).join('\n');
  const home = fns.includes('write_run_settings') ? { HOME: EMPTY_HOME } : {};
  return spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${defs}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...home, ...env } });
}

export const HAS_JQ = spawnSync('bash', ['-c', 'command -v jq'], { encoding: 'utf8' }).status === 0;
export const NO_JQ = HAS_JQ ? false : 'jq is not on PATH (auto-pipeline.sh needs it)';

export const render = await import(path.join(SKILL, 'scripts/render.mjs'));

// write plans and validation reports into a rendered repo, then run its plan-lanes.mjs
export function lanesWith({ dir, repo }, plans, reports, json = true) {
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
export function writePlans(repo, plans) {
  mkdirSync(path.join(repo, '.plans'), { recursive: true });
  for (const [slug, text] of Object.entries(plans)) writeFileSync(path.join(repo, '.plans', slug + '.md'), text);
}

// run the rendered plan-lanes.mjs with HOME = c.dir; the parsed JSON, or the text
export function runLanes(c, json = true) {
  const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', ...(json ? ['--json'] : [])],
    { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
  assert.equal(r.status, 0, r.stderr);
  return json ? JSON.parse(r.stdout) : r.stdout;
}

export const civOn = (p) => { p.pipeline.codexInVerify = true; return p; };
export const between = (text, from, to) => {
  const a = text.indexOf(from);
  assert.ok(a >= 0, `missing ${from}`);
  const b = text.indexOf(to, a + from.length);
  assert.ok(b > a, `missing ${to} after ${from}`);
  return text.slice(a, b);
};

// every rendered file of a repo (relative paths), without .git
export const renderedFiles = (repo, rel = '') => readdirSync(path.join(repo, rel), { withFileTypes: true })
  .filter((d) => d.name !== '.git')
  .flatMap((d) => (d.isDirectory() ? renderedFiles(repo, path.join(rel, d.name)) : [path.join(rel, d.name)]));

export const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// with the pid: the fake claude has this slug in its command line, and the dashboard's live check (pipelineLive()) reads
// the processes of the whole computer
export const CHAIN_SLUG = `20261210-090000-order-notes-p${process.pid}`;
export const chainReport = (mode = 'pr', status = 'RUNNING', timeline = []) => [`# Auto-pipeline run: ${CHAIN_SLUG}`, '',
  `- **Plan**: .plans/${CHAIN_SLUG}.md`, `- **Mode**: ${mode} (made-up label)`, '- **Outcome**: running', '',
  `## Status: ${status}`, '', '## Timeline', '', '- 09:00:00 — preflight passed', ...timeline, ''].join('\n');
export const CHAIN_FNS = ['now', 'sed_i', 'report_status', 'report_mode', 'set_report_line', 'is_final_status', 'sync_report_outcome', 'mark_ended_if_unfinished',
  'add_dir_args', 'deny_args', 'compact_instructions', 'session_dir', 'run_session_id', 'cut_lines', 'new_cut_line', 'phase_rank', 'next_fresh_phase', 'fresh_flag',
  'compact_window', 'lean_start', 'context_tokens', 'compact_skip', 'compact_session', 'codex_phase_for', 'codex_step', 'start_session'];
export const COMPACTION_LINE = /compaction skipped:|session compacted|compaction failed/;

// A fake claude on a temp PATH. It records each prompt, prints an init line with a new session id,
// and for each kind of prompt does what FAKE_FIRST, FAKE_TEST, FAKE_VERIFY, FAKE_DOCUMENT or
// FAKE_FINISH say:
// "<status>;<1 = write the handoff file>;<Test|Verify|Document|Finish = add the cut line>;<test|verify|document|finish = add the suite cut line>",
// with no wait. The suite cut line is the line of an old skill copy; it goes at the end of the file.
// A /compact prompt records the --resume id and "ENDED <AUTO_PIPELINE_RUN_ENDED or unset>".
// Each other prompt also records "WINDOW <CLAUDE_CODE_AUTO_COMPACT_WINDOW or unset>". With FAKE_PIDFILE, each other
// prompt waits up to 5 s for that file, then records "PIDFILE <pid> alive|dead" of it. With FAKE_TRANSCRIPT_DIR it
// writes a transcript. With FAKE_AUTO_COMPACT=<n>, session n compacts itself: after its init line it prints a
// compact_boundary line (trigger auto) and a second init line with the same session id, and adds the boundary
// to its transcript. Each call records "STRICT <prompt|compact> <yes|no>": yes when it got --strict-mcp-config,
// and "DENY <prompt|compact> <the values after --disallowedTools, joined by |, up to the next --flag>".
export const fakeClaude = (rec, report, handoff) => `#!/usr/bin/env bash
strict=no deny="" in_deny=0
for a in "$@"; do
  [ "$a" != --strict-mcp-config ] || strict=yes
  case "$a" in
    --disallowedTools) in_deny=1; continue ;;
    --*) in_deny=0 ;;
  esac
  [ "$in_deny" = 0 ] || deny="\${deny:+$deny|}$a"
done
if [ "\${2#/compact}" != "$2" ]; then
  echo "STRICT compact $strict" >> "${rec}"
  echo "DENY compact $deny" >> "${rec}"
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
echo "DENY prompt $deny" >> "${rec}"
if [ -n "\${FAKE_PIDFILE:-}" ]; then
  # the launcher writes the file right after it starts the chain; on a busy machine a session can start first
  i=0; while [ ! -s "$FAKE_PIDFILE" ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
  pid="$(cat "$FAKE_PIDFILE" 2>/dev/null || echo none)"
  if [ "$pid" != none ] && kill -0 "$pid" 2>/dev/null; then echo "PIDFILE $pid alive" >> "${rec}"; else echo "PIDFILE $pid dead" >> "${rec}"; fi
fi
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
  gate="final unit-suite run"
  [ "$suite" != finish ] || gate="finish final run"
  echo "- $(date +%H:%M:%S) — handoff: written; suite full runs between sessions; then $suite continues (gate: $gate)" >> "${report}"
fi
exit 0
`;

// The fake core scripts of the worktree: check-slot.mjs records "SLOT <argv>", suite-mark.mjs records
// "MARK <argv>". The launcher's Codex test step calls both (the gate: scope full, then the scoped run);
// a Claude-only chain calls neither, so it expects no record of them. suite-mark.mjs answers scope full
// with two scoped files and exits 0. check-slot.mjs prints node:test counts and exits with FAKE_SLOT_EXIT
// (default 0); with a non-zero exit it also prints a failing summary of test/a.test.mjs.
export const fakeCheckSlot = (rec) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(rec)}, 'SLOT ' + process.argv.slice(2).join(' ') + '\\n');
const code = Number(process.env.FAKE_SLOT_EXIT || 0);
console.log('ℹ tests 14');
console.log('ℹ pass 14');
if (code) console.log('✖ failing tests:\\n\\ntest at test/a.test.mjs:3:1\\n✖ a fails');
process.exitCode = code;
`;
export const fakeSuiteMark = (rec) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(rec)}, 'MARK ' + process.argv.slice(2).join(' ') + '\\n');
if (process.argv[2] === 'scope' && process.argv[3] === 'full') {
  console.log('scoped: 2 test files (1 changed files)\\nno test: none\\ntest/a.test.mjs\\ntest/b.test.mjs');
}
`;

// a test identity for the commits of the tests (made-up)
export const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test'];

/** Runs git with the given arguments in cwd (and env, when given), and returns its trimmed stdout. */
export const runGit = (cwd, args, env) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...(env ? { env } : {}) }).trim();

/**
 * Writes one commit with the given files (path -> text) on top of `parent` (or none) and points `ref` at it.
 * It uses a temp index, so the working tree and the real index stay as they are. Returns the commit hash.
 */
export function commitTo(repo, ref, files, parent = null) {
  const idx = path.join(os.tmpdir(), `run-base-index-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const env = { ...process.env, GIT_INDEX_FILE: idx };
  const g = (args, input) => execFileSync('git', args, { cwd: repo, env, input, encoding: 'utf8' }).trim();
  try {
    if (parent) g(['read-tree', parent]);
    for (const [p, text] of Object.entries(files)) {
      const h = g(['hash-object', '-w', '--stdin'], text);
      g(['update-index', '--add', '--cacheinfo', `100644,${h},${p}`]);
    }
    const tree = g(['write-tree']);
    const c = g([...GIT_ID, 'commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `files on ${ref}`]);
    g(['update-ref', ref, c]);
    return c;
  } finally { rmSync(idx, { force: true }); }
}

/** Returns the text of a made-up plan with the given title and header lines, and one step. */
export const testPlan = (title, header = []) => [`# Plan: ${title}`, '', ...header, '', '## Steps', '', '1. Write the notes.', ''].join('\n');

/**
 * Returns the text of a made-up run report of `slug`. `base` null writes no Base line. `extraLines` are written
 * right after the Base line (for example the Final base and Stacked on lines of a stacked run).
 */
export const testReport = (slug, base, mode = 'pr (to PR)', extraLines = []) => [`# Auto-pipeline run: ${slug}`, '', `- **Plan**: .plans/${slug}.md`, `- **Branch**: \`auto/${slug}\``,
  ...(base === null ? [] : [`- **Base**: \`${base}\``]), ...extraLines, `- **Mode**: ${mode}`, '- **Outcome**: running', '', '## Status: PR OPEN — https://github.com/acme/acme-api/pull/7', '', '## Timeline', '', '- 09:00:00 — worktree created', ''].join('\n');

/**
 * Makes a rendered repo committed on develop, a local bare origin with develop, and a fake claude on PATH that
 * records its prompt (one line per session). With `gh` set, it also writes `bin/gh` with that script text.
 * With `codex: true`, it also writes the fake codex to `bin/codex`; `codexRec` is the file with its calls.
 * run() calls the launcher with HOME = the temp folder. Returns the repo, its helpers and the run folder.
 */
export function launchRepo(plans, { gh, codex = false } = {}) {
  const git = runGit;
  const c = bootstrapRepo((p) => { p.stack.installCmd = ''; p.registry.browserTest = false; return p; });
  const { dir, repo } = c;
  git(repo, ['symbolic-ref', 'HEAD', 'refs/heads/develop']);
  writePlans(repo, plans);
  git(repo, ['add', '-A']);
  git(repo, [...GIT_ID, 'commit', '-q', '-m', 'init']);
  const origin = path.join(dir, 'origin.git');
  git(dir, ['init', '-q', '--bare', origin]);
  git(repo, ['remote', 'add', 'origin', origin]);
  git(repo, ['push', '-q', 'origin', 'develop']);
  const bin = path.join(dir, 'bin'), rec = path.join(dir, 'claude-rec');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), `#!/usr/bin/env bash\nprintf '%s\\n' "$2" >> "${rec}"\nexit 0\n`, { mode: 0o755 });
  if (gh !== undefined) writeFileSync(path.join(bin, 'gh'), gh, { mode: 0o755 });
  const codexRec = path.join(dir, 'codex-rec');
  if (codex) writeFileSync(path.join(bin, 'codex'), fakeCodex(codexRec), { mode: 0o755 });
  const runs = path.join(repo, '.plans/auto-runs');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('AUTO_PIPELINE_') && k !== 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'));
  const run = (args, more = {}) => spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', ...args], { cwd: repo, encoding: 'utf8',
    env: { ...env, HOME: dir, PATH: `${bin}:${process.env.PATH}`, DASH_LOCAL_REPOS: '', AUTO_PIPELINE_FRESH_SESSIONS: '0', AUTO_PIPELINE_COMPACT_MIN_TOKENS: '0', ...more } });
  const prompts = () => (existsSync(rec) ? readFileSync(rec, 'utf8').split('\n').filter(Boolean) : []);
  // waits until the fake claude ran n times (max 20 s), then until no session chain is left (max 20 s)
  const waitSessions = (n) => {
    for (let i = 0; i < 200 && prompts().length < n; i++) sleepMs(100);
    assert.equal(prompts().length, n, `sessions\n${prompts().join('\n')}`);
    const live = () => (existsSync(runs) ? readdirSync(runs).filter((f) => f.endsWith('-chain.pid')) : []);
    for (let i = 0; i < 200 && live().length; i++) sleepMs(100);
    assert.deepEqual(live(), [], 'the session chains ended');
  };
  const wtOf = (slug) => path.join(dir, 'worktrees/acme-api', slug);
  const settings = (slug) => JSON.parse(readFileSync(path.join(runs, `${slug}-settings.json`), 'utf8')).permissions.allow;
  const noRun = (slug) => {
    assert.ok(!existsSync(wtOf(slug)), `no worktree for ${slug}`);
    assert.equal(git(repo, ['branch', '--list', `auto/${slug}`]), '', `no branch for ${slug}`);
  };
  // a commit on sprint/demo only (one file more than develop), pushed; no local sprint/demo is left
  const pushSprint = (files = {}) => {
    git(repo, ['checkout', '-q', '-b', 'sprint/demo']);
    for (const [p, text] of Object.entries({ 'sprint.txt': 'sprint work of Ana Example\n', ...files })) {
      mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
      writeFileSync(path.join(repo, p), text);
    }
    git(repo, ['add', '-A']);
    git(repo, [...GIT_ID, 'commit', '-q', '-m', 'sprint work']);
    git(repo, ['push', '-q', 'origin', 'sprint/demo']);
    git(repo, ['checkout', '-q', 'develop']);
    git(repo, ['branch', '-q', '-D', 'sprint/demo']);
  };
  const commitPlans = (more) => {
    writePlans(repo, more);
    git(repo, ['add', '-A']);
    git(repo, [...GIT_ID, 'commit', '-q', '-m', 'more plans']);
    git(repo, ['push', '-q', 'origin', 'develop']);
  };
  return { ...c, run, prompts, waitSessions, wtOf, settings, noRun, pushSprint, commitPlans, runs, codexRec };
}

// The main checkout and worktree of chainSetup({ git: true }): <dir>/main is a git repo with one commit
// (a made-up file, the plan, and the two Codex pipeline skills), origin/develop points at it, and <dir>/wt is
// its worktree on auto/<slug>. The run folder is <dir>/main/.plans/auto-runs: run-report.mjs accepts a
// report only in the .plans/auto-runs folder of the repo of its cwd (the worktree, or its main checkout).
function gitChain(dir) {
  const main = path.join(dir, 'main'), wt = path.join(dir, 'wt');
  const git = (args, cwd = main) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  mkdirSync(main);
  git(['init', '-q', '-b', 'main']);
  writeFileSync(path.join(main, 'notes.txt'), 'order notes for Ana Example\n');
  mkdirSync(path.join(main, '.plans'));
  writeFileSync(path.join(main, '.plans', `${CHAIN_SLUG}.md`), '# Plan: order notes\n\n## Steps\n\n1. Change `notes.txt`.\n\n## Browser test\n\nNone — no page.\n');
  for (const p of ['implement', 'test']) {
    mkdirSync(path.join(main, '.codex/skills', `pipeline-${p}`), { recursive: true });
    writeFileSync(path.join(main, '.codex/skills', `pipeline-${p}`, 'SKILL.md'), `---\nname: pipeline-${p}\n---\n`);
  }
  git(['add', '.']);
  git([...GIT_ID, 'commit', '-q', '-m', 'init']);
  // the base of the example answers is develop (BASE_BRANCH of the rendered launcher)
  git(['update-ref', 'refs/remotes/origin/develop', 'HEAD']);
  git(['worktree', 'add', '-q', wt, '-b', `auto/${CHAIN_SLUG}`]);
  const runs = path.join(main, '.plans/auto-runs');
  mkdirSync(runs);
  return { main, wt, runs };
}

// A fake codex on a temp PATH. "login status" exits FAKE_CODEX_LOGIN (default 0). "exec" records its argv
// (one ARG line per argument) and the command line of its parent process (PARENT), then, in its cwd (the
// worktree): FAKE_CODEX_EDIT=<file> writes that file, FAKE_CODEX_PROTECTED=1 writes .codex/x,
// FAKE_CODEX_COMMIT=1 makes a commit, FAKE_CODEX_RM_MARK=<file> deletes that file, FAKE_CODEX_HANG=1 starts
// a child "sleep 30", records "PIDS <own pid> <child pid>" and waits for it. It writes the -o file from
// FAKE_CODEX_IMPLEMENT or FAKE_CODEX_TEST (by the skill name in the prompt), prints FAKE_CODEX_SAY and exits FAKE_CODEX_EXIT.
export const fakeCodex = (rec) => `#!/usr/bin/env bash
if [ "$1" = login ]; then exit "\${FAKE_CODEX_LOGIN:-0}"; fi
echo "CODEX" >> "${rec}"
for a in "$@"; do printf 'ARG %s\\n' "$a" >> "${rec}"; done
echo "PARENT $(ps -o command= -p "$PPID")" >> "${rec}"
out=""; prev=""; prompt=""
for a in "$@"; do [ "$prev" != -o ] || out="$a"; prev="$a"; prompt="$a"; done
[ -z "\${FAKE_CODEX_EDIT:-}" ] || echo "changed by codex" > "$FAKE_CODEX_EDIT"
if [ -n "\${FAKE_CODEX_PROTECTED:-}" ]; then mkdir -p .codex; echo x > .codex/x; fi
if [ -n "\${FAKE_CODEX_COMMIT:-}" ]; then git -c user.name='Ana Example' -c user.email=ana@example.test commit -q --allow-empty -m 'codex commit'; fi
[ -z "\${FAKE_CODEX_RM_MARK:-}" ] || rm -f "$FAKE_CODEX_RM_MARK"
if [ -n "\${FAKE_CODEX_HANG:-}" ]; then
  sleep 30 &
  echo "PIDS $$ $!" >> "${rec}"
  wait
fi
case "$prompt" in
  *pipeline-test*) res="\${FAKE_CODEX_TEST:-}" ;;
  *) res="\${FAKE_CODEX_IMPLEMENT:-}" ;;
esac
[ -z "$out" ] || [ -z "$res" ] || printf '%s\\n' "$res" > "$out"
[ -z "\${FAKE_CODEX_SAY:-}" ] || printf '%s\\n' "$FAKE_CODEX_SAY"
exit "\${FAKE_CODEX_EXIT:-0}"
`;

// a rendered repo, a worktree, a run folder and the fake claude; run() calls start_session and
// waits for the background block (its compaction line). With { git: true }, the worktree is a real
// git worktree (gitChain) with a fake codex on PATH (fakeCodex); run({ codexFirst: 'implement' }) passes
// the seventh argument of start_session.
export function chainSetup({ git = false } = {}) {
  const c = bootstrapRepo();
  const home = path.join(c.dir, 'home'), bin = path.join(c.dir, 'bin');
  let wt = path.join(c.dir, 'wt'), runs = path.join(c.dir, 'runs'), main = null;
  for (const d of [home, bin]) mkdirSync(d);
  if (git) ({ main, wt, runs } = gitChain(c.dir));
  else for (const d of [wt, runs]) mkdirSync(d);
  const codexRec = path.join(c.dir, 'codex-rec');
  if (git) writeFileSync(path.join(bin, 'codex'), fakeCodex(codexRec), { mode: 0o755 });
  const report = path.join(runs, `${CHAIN_SLUG}.md`), log = path.join(runs, `${CHAIN_SLUG}.log`);
  const handoff = path.join(runs, `${CHAIN_SLUG}-handoff.md`), rec = path.join(c.dir, 'rec'), suiteRec = path.join(c.dir, 'suite-rec');
  const tdir = path.join(home, '.claude/projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
  writeFileSync(path.join(bin, 'claude'), fakeClaude(rec, report, handoff), { mode: 0o755 });
  mkdirSync(path.join(wt, '.claude/scripts'), { recursive: true });
  writeFileSync(path.join(wt, '.claude/scripts/check-slot.mjs'), fakeCheckSlot(suiteRec));
  writeFileSync(path.join(wt, '.claude/scripts/suite-mark.mjs'), fakeSuiteMark(suiteRec));
  const base = `/skill-auto-pipeline ${CHAIN_SLUG}.md --report=${report} --stop-after=pr --base=main --fresh-sessions`;
  // pre: bash text that runs before start_session (for example a stub of next_fresh_phase);
  // logText and handoffText: the log and the handoff file of an earlier session (a resume)
  const run = ({ mode = 'pr', timeline = [], env = {}, prompt = base, chain = base, compact = 0, pre = '', codexFirst = '', logText = '', handoffText = null } = {}) => {
    writeFileSync(report, chainReport(mode, 'RUNNING', timeline));
    writeFileSync(log, logText);
    for (const f of [rec, handoff, suiteRec, codexRec]) rmSync(f, { force: true });
    if (handoffText !== null) writeFileSync(handoff, handoffText);
    // the prompts and the report path go in through the environment, not the bash -c text: no
    // ancestor command line of a child process may hold "skill-auto-pipeline <slug>.md"
    const chainArg = chain === null ? (codexFirst ? ' ""' : '') : ' "$CHAIN_CHAIN"';
    const codexArg = codexFirst ? ` "${codexFirst}"` : '';
    const r = pipelineBash(c.repo, CHAIN_FNS,
      `REPO="${c.repo}"; COMPACT_MIN_TOKENS=${compact}; ALLOW_RULES=(); DENY_RULES=(); ${pre}\nstart_session "${wt}" "$CHAIN_PROMPT" "$CHAIN_REPORT" "$CHAIN_LOG" /dev/null${chainArg}${codexArg}`,
      // the engine switches of the shell that runs npm test never reach a chain test
      { HOME: home, PATH: `${bin}:${process.env.PATH}`, CHAIN_PROMPT: prompt, CHAIN_CHAIN: chain ?? '', CHAIN_REPORT: report, CHAIN_LOG: log,
        AUTO_PIPELINE_ENGINE_IMPLEMENT: '', AUTO_PIPELINE_ENGINE_TEST: '', ...env });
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
      // "<prompt|compact> <rule|rule|...>" of each claude call: its --disallowedTools values
      deny: lines.filter((l) => l.startsWith('DENY ')).map((l) => l.slice(5)),
      log: readFileSync(log, 'utf8'),
      // the calls of the fake core scripts, in order: "SLOT <argv>", "MARK <argv>"
      suite: suite.filter((l) => l.startsWith('SLOT ') || l.startsWith('MARK ')),
      // "<pid> alive|dead" of the FAKE_PIDFILE file, one per prompt of the fake claude
      pidfile: lines.filter((l) => l.startsWith('PIDFILE ')).map((l) => l.slice(8)),
      // the fake codex: one "CODEX" line per exec call, its ARG lines, PARENT and PIDS lines
      codex: existsSync(codexRec) ? readFileSync(codexRec, 'utf8').split('\n') : [],
    };
  };
  return { ...c, run, base, handoff, report, suiteRec, wt, tdir, runs, main, bin, home, codexRec };
}

// the three fixtures of the split: every module on, no decision sheet, no browser test (the example)
export const SPLIT_FIXTURES = {
  all: (p) => civOn(webUi(p)),
  noSheet: (p) => { p = webUi(p); p.modules['decision-sheet'] = false; return p; },
  noBrowser: (p) => p,
};

export const LANE_RULE = 'Bash(node .claude/scripts/lane-check.mjs *)';
