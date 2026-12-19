// Test helpers of the A/B test harness: temp folders, a fake git repo, fake claude and gh, a fake usage server, fake samplers.
// Made-up data only (ticket 9001, "Ana Example").

import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, realpathSync, utimesSync, readFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { GIT_OPTS, defaultRun } from '../sandbox.mjs';
import { startSampler } from '../sampler.mjs';
import { transcriptDir } from '../../dashboard/features/insights/backfill.mjs';

/** A temp folder (real path), removed after the test. */
export const folder = (t, prefix = 'ab-test-') => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** Runs git in `cwd` with the fixed options; throws on a failure; gives the trimmed stdout. */
export const git = (cwd, ...args) => {
  const r = spawnSync('git', [...GIT_OPTS, ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

const put = (root, files) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
};

/**
 * The fake test line of a target repo (`.claude/scripts/check-slot.mjs` of the fake repo): exits 2 outside a git work tree
 * (as the real one does), then writes Jest JSON to the path of the `--outputFile` argument. The text comes from the env
 * value `FAKE_JEST_<index>` (`<index>` is the output file name without `.json`), or `FAKE_JEST_MERGE_<index>` in a folder
 * with an `.ab-merge` mark; `{file}` in it becomes the absolute test path. No value: all pass; `none`: no output file.
 * A `.claude/bootstrap.json` whose `stack.commands.testScoped` is `always-pass` gives all pass. Each call appends its
 * arguments to `<out>.args`. With `FAKE_JEST_MARKS=1` (Jest marks mode), the result comes from the lines
 * `// ab-fake <passed|failed|skipped|load> <full name>[ :: <message, \n for a line break>]` of the test file; a name in
 * `<cwd>/.ab-fake-fail` (one per line) fails; a `load` line gives a file that did not load.
 */
export const FAKE_CHECK_SLOT = `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (top.status !== 0) { console.error('[check-slot] not a git work tree'); process.exit(2); }
const args = process.argv.slice(2);
const file = args.at(-1);
const outArg = args.find((a) => a.startsWith('--outputFile'));
const out = outArg === '--outputFile' ? args[args.indexOf(outArg) + 1] : outArg ? outArg.slice(outArg.indexOf('=') + 1) : null;
if (!out) { console.error('[check-slot] no --outputFile'); process.exit(2); }
appendFileSync(out + '.args', args.join(' ') + '\\n');
const index = path.basename(out, '.json');
let boot = {};
try { boot = JSON.parse(readFileSync('.claude/bootstrap.json', 'utf8')); } catch {}
const merge = existsSync('.ab-merge');
const alwaysPass = boot?.stack?.commands?.testScoped === 'always-pass';
const abs = path.join(process.cwd(), file);
if (!alwaysPass && process.env.FAKE_JEST_MARKS === '1') {
  let src = '';
  try { src = readFileSync(abs, 'utf8'); } catch {}
  let failNames = [];
  try { failNames = readFileSync('.ab-fake-fail', 'utf8').split('\\n').map((l) => l.trim()).filter(Boolean); } catch {}
  const results = [];
  let load = null;
  for (const m of src.matchAll(new RegExp('^// ab-fake (passed|failed|skipped|load) (.+)$', 'gm'))) {
    const cut = m[2].indexOf(' :: ');
    const name = (cut >= 0 ? m[2].slice(0, cut) : m[2]).trim();
    const msg = cut >= 0 ? m[2].slice(cut + 4).split('\\\\n').join('\\n') : '';
    if (m[1] === 'load') { load = msg || name; continue; }
    const status = failNames.includes(name) ? 'failed' : m[1];
    results.push({ status, fullName: name, title: name, failureMessages: status === 'failed' ? [msg || 'Error: expect(received).toBe(expected)'] : [] });
  }
  const item = load !== null ? { name: abs, status: 'failed', message: load, assertionResults: [] }
    : { name: abs, status: results.some((r) => r.status === 'failed') ? 'failed' : 'passed', assertionResults: results };
  writeFileSync(out, JSON.stringify({ testResults: [item] }));
  process.exit(item.status === 'failed' ? 1 : 0);
}
const spec = alwaysPass ? undefined : (merge ? process.env['FAKE_JEST_MERGE_' + index] : process.env['FAKE_JEST_' + index]);
if (spec === 'none') { console.log('[check-slot] the runner wrote nothing'); process.exit(1); }
const text = spec === undefined
  ? JSON.stringify({ testResults: [{ name: abs, status: 'passed', assertionResults: [{ status: 'passed', fullName: 'Ana passes' }] }] })
  : spec.split('{file}').join(abs);
writeFileSync(out, text);
process.exit(text.includes('"failed"') ? 1 : 0);
`;

/** The `.claude/bootstrap.json` of the fake repo: the fake test line reads `stack.commands.testScoped`. */
export const FAKE_BOOTSTRAP = JSON.stringify({ stack: { commands: { testScoped: 'fake' } } }, null, 2) + '\n';

/**
 * A git repo with a base commit and a merge-like commit (a move of .plans/x.md to .plans/done/x.md with a changed text,
 * a changed .plans/x-parent.md, a new src/a.test.mjs and a changed src/a.mjs). The base also tracks data/keep.log, which
 * its .gitignore matches, and the fake test line (`FAKE_CHECK_SLOT`, `FAKE_BOOTSTRAP`). Gives { repo, base, merge }.
 * `extra` adds files to the merge commit (for example a change of .claude/settings.json). `hooks.base(repo)` and
 * `hooks.merge(repo)` run before the base and the merge commit (for example to add a submodule).
 */
export const fakeRepo = (t, extra = {}, hooks = {}) => {
  const repo = path.join(folder(t, 'ab-repo-'), 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  put(repo, {
    '.plans/x.md': '# Plan x\n',
    '.plans/x-parent.md': '# Parent x\n',
    '.plans/.validations/x-validation-claude-1.md': 'round 1\n',
    '.claude/settings.json': '{}\n',
    '.claude/skills/s/SKILL.md': '# skill\n',
    '.claude/scripts/x.mjs': 'export const x = 1;\n',
    '.codex/skills/y.md': '# y\n',
    'CLAUDE.md': '@AGENTS.md\n',
    'apps/CLAUDE.md': '@AGENTS.md\n',
    'src/a.mjs': 'export const a = 1;\n',
    '.gitignore': '*.log\nnode_modules/\n',
    'data/keep.log': 'a tracked file that the .gitignore matches\n',
    '.claude/scripts/check-slot.mjs': FAKE_CHECK_SLOT,
    '.claude/bootstrap.json': FAKE_BOOTSTRAP,
  });
  hooks.base?.(repo);
  git(repo, 'add', '-A');
  git(repo, 'add', '-f', 'data/keep.log');
  git(repo, 'commit', '-q', '-m', 'base');
  const base = git(repo, 'rev-parse', 'HEAD');
  rmSync(path.join(repo, '.plans/x.md'));
  put(repo, {
    '.plans/done/x.md': '# Plan x (done)\n',
    '.plans/x-parent.md': '# Parent x, step 1 done\n',
    'src/a.test.mjs': "import './a.mjs';\n",
    'src/a.mjs': 'export const a = 2;\n',
    ...extra,
  });
  hooks.merge?.(repo);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'merge-like');
  const merge = git(repo, 'rev-parse', 'HEAD');
  return { repo, base, merge };
};

/**
 * A fakeRepo() whose base tree has the submodule `contracts` (one file `api.ts`, `export const v = 1;`), added with
 * `git submodule add` from a source repo `src` that has only that first commit. With `moved`, the merge commit moves the
 * pointer to a second commit (`export const v = 2;`) that only the local submodule checkout `<repo>/contracts` has.
 * `subFiles` adds more files to the first submodule commit. Gives { repo, base, merge, src, first, second }.
 */
export const fakeSubmoduleRepo = (t, { moved = false, extra = {}, subFiles = {} } = {}) => {
  const src = path.join(folder(t, 'ab-sub-'), 'contracts');
  mkdirSync(src);
  git(src, 'init', '-q', '-b', 'main');
  put(src, { 'api.ts': 'export const v = 1;\n', ...subFiles });
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'contracts 1');
  const first = git(src, 'rev-parse', 'HEAD');
  let second = null;
  const r = fakeRepo(t, extra, {
    base: (repo) => git(repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', src, 'contracts'),
    merge: (repo) => {
      if (!moved) return;
      const sub = path.join(repo, 'contracts');
      put(sub, { 'api.ts': 'export const v = 2;\n' });
      git(sub, 'add', '-A');
      git(sub, 'commit', '-q', '-m', 'contracts 2');
      second = git(sub, 'rev-parse', 'HEAD');
    },
  });
  return { ...r, src, first, second };
};

/** Writes `<root>/targets.json` with `{ targets }` (`targets`: an object or a raw text). Gives the file path. */
export const writeTargets = (root, targets) => {
  mkdirSync(root, { recursive: true });
  const file = path.join(root, 'targets.json');
  writeFileSync(file, typeof targets === 'string' ? targets : JSON.stringify({ targets }, null, 2));
  return file;
};

/**
 * The fake pnpm: writes `$PWD/node_modules/.ok` with the HOME, the npm_config_store_dir and the cwd it saw, then sleeps
 * FAKE_PNPM_SLEEP seconds (default 0). It changes no tracked file (the fake repo ignores node_modules/). With
 * FAKE_PNPM_FAIL_MERGE set, it exits 1 in the control copy of the judge (a folder that ends with `/judge/merge`); with
 * FAKE_PNPM_FAIL_JUDGE set, it exits 1 in the judge copy of a B run (a folder `/judge/b-<n>`). With FAKE_PNPM_MAKE set,
 * it also writes the untracked file of that name, which no .gitignore covers. With FAKE_PNPM_FAIL_AT=<glob>, it exits 1
 * when its cwd matches the shell glob (for example `*\/runs/x-1/tree`); with FAKE_PNPM_DEBUG=1, it writes `pnpm-debug.txt`
 * and `gen.txt` in its cwd (files that git does not ignore).
 */
const PNPM_SCRIPT = `#!/bin/sh
case "$(pwd)" in */judge/merge) [ -n "$FAKE_PNPM_FAIL_MERGE" ] && exit 1 ;; */judge/b-*) [ -n "$FAKE_PNPM_FAIL_JUDGE" ] && exit 1 ;; esac
if [ -n "$FAKE_PNPM_FAIL_AT" ]; then case "$(pwd)" in $FAKE_PNPM_FAIL_AT) echo "fake pnpm fails in $(pwd)"; exit 1 ;; esac; fi
mkdir -p node_modules
[ -n "$FAKE_PNPM_MAKE" ] && echo "made by the setup" > "$FAKE_PNPM_MAKE"
if [ -n "$FAKE_PNPM_DEBUG" ]; then echo "debug" > pnpm-debug.txt; echo "generated" > gen.txt; fi
{ echo "HOME=$HOME"; echo "STORE=$npm_config_store_dir"; echo "PWD=$(pwd)"; } > node_modules/.ok
sleep "\${FAKE_PNPM_SLEEP:-0}"
exit 0
`;

/** The fixed stream-json lines of the fake claude: an init line, one Bash call, one Edit call and a result line. */
export const FAKE_LOG = [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: null, message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] } },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: null, message: { id: 'm2', content: [{ type: 'tool_use', id: 't2', name: 'Edit', input: { file_path: 'src/a.mjs', old_string: 'a', new_string: 'b' } }] } },
  { type: 'result', subtype: 'success', is_error: false, session_id: 's-1', total_cost_usd: 0.5,
    model_usage_since_last_result: { 'claude-test-1': { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 300, cacheCreationInputTokens: 40, costUSD: 0.5 } } },
].map((o) => JSON.stringify(o)).join('\n');

/**
 * The shell text of a fake claude: writes stdin to $HOME/prompt.txt and its arguments (one per line) to $HOME/args.txt,
 * writes what it saw into $HOME/seen.txt, writes b.txt, then `body`.
 */
const claudeScript = (body) => `#!/bin/sh
cat > "$HOME/prompt.txt"
printf '%s\\n' "$@" > "$HOME/args.txt"
{ echo "PID=$$"; echo "CWD=$(pwd)"; env; echo "--- ls"; ls -a; echo "--- claude"; ls -a .claude 2>/dev/null; } > "$HOME/seen.txt"
echo "made by b" > b.txt
${body}
`;

/** The fake claude kinds: ok (log and result), error (a result line with is_error), noresult (exit 1, no result line), sleep (sleeps 60 s). */
export const CLAUDE_BODIES = {
  ok: `cat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0`,
  error: `echo '{"type":"system","subtype":"init","session_id":"s-1","model":"claude-test-1"}'\necho '{"type":"result","subtype":"error_during_execution","is_error":true,"session_id":"s-1","total_cost_usd":0.1}'\nexit 0`,
  noresult: `echo '{"type":"system","subtype":"init","session_id":"s-1","model":"claude-test-1"}'\nexit 1`,
  sleep: `echo '{"type":"system","subtype":"init","session_id":"s-1","model":"claude-test-1"}'\nsleep 60\nexit 0`,
};

/** The fixed answer of the fake codex: one high finding in diff 1, none in diff 2, diff 2 is better. */
export const CODEX_ANSWER = { diff1: [{ severity: 'high', title: 'Ana breaks the button', file: 'src/a.mjs' }], diff2: [], better: 'diff2', why: 'diff 2 has no defect' };

/**
 * The shell text of a fake codex: writes its arguments (one per line) to $HOME/codex-args.txt, reads `-C <dir>` and
 * `-o <file>`, writes stdin to $HOME/codex-prompt.txt, the `-C` path to $HOME/codex-dir.txt, the file names of that folder
 * to $HOME/codex-seen.txt and its diff-1.patch to $HOME/codex-diff-1.txt, then `body` (the kind ok writes CODEX_ANSWER to
 * the `-o` file; the kind sleep sleeps 60 s).
 */
const codexScript = (body) => `#!/bin/sh
printf '%s\\n' "$@" > "$HOME/codex-args.txt"
C=""; O=""
while [ $# -gt 0 ]; do
  case "$1" in
    -C) C="$2"; shift ;;
    -o) O="$2"; shift ;;
  esac
  shift
done
cat > "$HOME/codex-prompt.txt"
echo "$C" > "$HOME/codex-dir.txt"
ls -a "$C" > "$HOME/codex-seen.txt"
cp "$C/diff-1.patch" "$HOME/codex-diff-1.txt" 2>/dev/null
cp "$C/diff-2.patch" "$HOME/codex-diff-2.txt" 2>/dev/null
${body}
`;

/** The fake codex kinds: ok (writes CODEX_ANSWER), sleep (sleeps 60 s), noanswer (exit 0, no answer file). */
export const CODEX_BODIES = {
  ok: `cat > "$O" <<'EOF'\n${JSON.stringify(CODEX_ANSWER)}\nEOF\nexit 0`,
  sleep: 'sleep 60\nexit 0',
  noanswer: 'exit 0',
};

/**
 * A temp bin folder with a fake gh, a fake claude, a fake codex and a fake pnpm. The fake gh prints a PR in the state
 * `state` (default MERGED) with the merge id `merge` for `pr view`, and the ticket 9001 for `issue view`. With `title`
 * (the target mode), `pr view` also gives that title and `issue view` exits 1. Gives { bin, claude, codex, pnpm, PATH }.
 */
export const fakeBin = (t, { merge, claude = 'ok', state = 'MERGED', codex = 'ok', title = null } = {}) => {
  const bin = folder(t, 'ab-bin-');
  const prView = title === null ? `{"state":"${state}","mergeCommit":{"oid":"${merge}"}}` : `{"state":"${state}","mergeCommit":{"oid":"${merge}"},"title":"${title}"}`;
  const issueView = title === null ? `echo '{"number":9001,"title":"Ana Example adds a button","body":"Add a button that says hello."}'` : 'echo "no issue" >&2; exit 1';
  const gh = `#!/bin/sh
case "$1 $2" in
  "pr view") echo '${prView}' ;;
  "issue view") ${issueView} ;;
  *) exit 1 ;;
esac
`;
  writeFileSync(path.join(bin, 'gh'), gh);
  writeFileSync(path.join(bin, 'pnpm'), PNPM_SCRIPT);
  chmodSync(path.join(bin, 'pnpm'), 0o755);
  writeFileSync(path.join(bin, 'claude'), claudeScript(CLAUDE_BODIES[claude] ?? claude));
  chmodSync(path.join(bin, 'gh'), 0o755);
  writeFileSync(path.join(bin, 'codex'), codexScript(CODEX_BODIES[codex] ?? codex));
  chmodSync(path.join(bin, 'claude'), 0o755);
  chmodSync(path.join(bin, 'codex'), 0o755);
  return { bin, claude: path.join(bin, 'claude'), codex: path.join(bin, 'codex'), pnpm: path.join(bin, 'pnpm'), PATH: `${bin}:${process.env.PATH}` };
};

/**
 * A node:http server on port 0 that answers GET /api/usage with `body` (an object, a function of the request count,
 * or a string). Gives { port, set(body), close() }; closed after the test.
 */
export const usageServer = async (t, body) => {
  let current = body, count = 0;
  const server = http.createServer((req, res) => {
    count++;
    const b = typeof current === 'function' ? current(count) : current;
    if (b && b.status) { res.writeHead(b.status); res.end('error'); return; }
    if (b === null) { req.socket.destroy(); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(typeof b === 'string' ? b : JSON.stringify(b));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const close = () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); });
  t.after(close);
  return { port: server.address().port, set: (b) => { current = b; }, close };
};

/** A usage body with a Claude seven_day window at `pct` read now, and quotaPct 90. */
export const usageAt = (pct, now = Date.now()) => ({
  claude: { windows: [{ name: 'seven_day', pct, resetsAt: now + 86400000, at: now }] },
  codex: { windows: [] }, quotaPct: 90,
});

/** Transcript line builders with made-up values: a typed user line, an assistant line (one tool_use or text, with usage), a tool result. */
export const tl = {
  user: (ms, text) => ({ type: 'user', timestamp: new Date(ms).toISOString(), message: { role: 'user', content: text } }),
  assistant: (ms, id, { use = null, usage = { input_tokens: 1, output_tokens: 1 } } = {}) => ({
    type: 'assistant', timestamp: new Date(ms).toISOString(), requestId: `req-${id}`,
    message: { id, role: 'assistant', usage, content: use ? [{ type: 'tool_use', ...use }] : [{ type: 'text', text: 'ok' }] },
  }),
  result: (ms, id, text) => ({ type: 'user', timestamp: new Date(ms).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } }),
};

/**
 * Writes a fake Claude transcript `<projectsDir>/<project>/<sessionId>.jsonl` with `lines`, and each of `subagents`
 * (a list of line lists) as `<sessionId>/subagents/agent-<i>.jsonl`. Gives the transcript path.
 */
export const fakeTranscript = (t, { projectsDir, project = '-work-repo', sessionId, lines, subagents = [] }) => {
  const dir = path.join(projectsDir, project);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${sessionId}.jsonl`);
  writeFileSync(file, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  subagents.forEach((sub, i) => {
    const sd = path.join(dir, sessionId, 'subagents');
    mkdirSync(sd, { recursive: true });
    writeFileSync(path.join(sd, `agent-a${i}.jsonl`), sub.map((o) => JSON.stringify(o)).join('\n') + '\n');
  });
  return file;
};

/**
 * Writes a fake Codex rollout below `codexDir` (`YYYY/MM/DD/rollout-*.jsonl` of the local day of `startMs`): a
 * `session_meta` line (`cwd`, originator codex_exec), an AGENTS.md user message, the `prompt` user message, each of
 * `commands` (`{ command, output, duration, endMs }`) as a `CommandExecution` item (the real shape), and a `token_count`
 * event with `tokens` (none when null). Gives the file path.
 */
export const fakeRollout = (t, { codexDir, startMs, cwd, prompt, commands = [], tokens = null }) => {
  const d = new Date(startMs), pad = (n) => String(n).padStart(2, '0');
  const dir = path.join(codexDir, String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
  mkdirSync(dir, { recursive: true });
  const iso = (ms) => new Date(ms).toISOString();
  const lines = [
    { timestamp: iso(startMs), type: 'session_meta', payload: { id: `r-${startMs}`, timestamp: iso(startMs), cwd, originator: 'codex_exec' } },
    { timestamp: iso(startMs), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `# AGENTS.md instructions for ${cwd}\n\nrules` }] } },
    { timestamp: iso(startMs), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] } },
    ...commands.map((c) => ({ timestamp: iso(c.endMs), type: 'event_msg', payload: { type: 'item_completed',
      item: { type: 'CommandExecution', command: c.command, cwd, aggregated_output: c.output, exit_code: 0, duration: c.duration } } })),
    ...(tokens === null ? [] : [{ timestamp: iso(startMs + 1000), type: 'event_msg', payload: { type: 'token_count',
      info: { total_token_usage: { input_tokens: tokens - 10, cached_input_tokens: 0, output_tokens: 10, total_tokens: tokens } } } }]),
  ];
  const file = path.join(dir, `rollout-${startMs}-${Math.random().toString(16).slice(2, 8)}.jsonl`);
  writeFileSync(file, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  return file;
};

/** Gives `YYYY-MM-DD HH:MM:SS` (local time) of `ms`: the form of the `- **Launched**:` line. */
export const localStamp = (ms) => {
  const d = new Date(ms), pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/**
 * Writes a fake pipeline run of `slug` into `<repo>/.plans/auto-runs/`: a log with the `FAKE_LOG` lines of session
 * `sessionId` and timestamps from `firstMs` on (change time `endMs`), and a report with `- **Launched**:` (`launchedMs`)
 * and `- **Worktree**:` lines. Gives `{ runsDir, log, report }`.
 */
export const fakeRun = (t, { repo, slug, sessionId = 's-run', launchedMs, firstMs, endMs, worktree = '/work/wt-ana' }) => {
  const runsDir = path.join(repo, '.plans', 'auto-runs');
  mkdirSync(runsDir, { recursive: true });
  const log = path.join(runsDir, `${slug}.log`);
  const lines = FAKE_LOG.split('\n').map((l, i) => ({ ...JSON.parse(l), session_id: sessionId, timestamp: new Date(firstMs + i * 1000).toISOString() }));
  writeFileSync(log, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  utimesSync(log, new Date(endMs), new Date(endMs));
  const report = path.join(runsDir, `${slug}.md`);
  writeFileSync(report, `# Run ${slug}\n\n- **Launched**: ${localStamp(launchedMs)}\n- **Worktree**: \`${worktree}\`\n\n## Status: PR OPEN\n`);
  return { runsDir, log, report };
};

/** A fake sampler: no ps; stop() gives fixed load numbers. */
export const fakeSampler = () => () => ({ stop: () => ({ cpuSec: 12.5, samples: 3, missed: 0, tickets: [], ticketCoreSec: 0, workerJobs: 0 }) });

/** A sampler whose every ps call fails: missed grows, stop() still gives numbers. */
export const failingSampler = () => (opts) => startSampler({ ...opts, everyMs: 20, ps: () => { throw new Error('ps failed'); } });

// ---- experiment 2: fake Node claude and codex ----
// The harness passes only an env allowlist to a session (envOf()), so the fakes read their control from `control.json` in
// their own bin folder and append each call to `calls.jsonl` there. Both scripts are CommonJS (the bin folder has no package.json).

/**
 * The judge v3 answer of both fakes (its source goes into each fake script; no outer names). `kind`: `acceptance` (default:
 * one file in the folder `test` with the suffix `.test.mjs` that tests `../src/a.mjs`, covering R1 and R2), `triage`
 * (default: every index of `failures.json` as `a-defect` with the first line of plan.md and the first line of
 * `code/src/a.mjs`) or `wording` (default: every index of `failures.json` as `real`). `c`: the control (`answer`, `bad`,
 * `miss`; triage: `verdict`, `planQuote`, `codeQuote`, `testQuote`, `file`, `why`; wording: `verdict`, `planQuote`,
 * `testQuote`, `file`, `resultQuote`, `why`, and `byResult` (`{ r<k>: <the same options> }` for the items of one result)).
 * Gives `{ answer, seen }` (`seen`: every file of the cwd, also below `r<k>/`, as `{ <relative path>: text }`).
 */
function fakeV3Answer(kind, cwd, c) {
  const fs = require('node:fs'), path = require('node:path');
  const seen = {};
  const walk = (d, rel) => {
    let es = [];
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else { try { seen[r] = fs.readFileSync(path.join(d, e.name), 'utf8'); } catch { seen[r] = null; } }
    }
  };
  walk(cwd, '');
  const first = (rel) => String(seen[rel] ?? '').split('\n').find((l) => l.trim()) ?? '';
  if (c.bad) return { answer: kind === 'acceptance' ? { files: [{ folder: 'test' }] } : { items: [{ index: 1, verdict: 'maybe' }] }, seen };
  if (c.answer) return { answer: c.answer, seen };
  if (kind === 'acceptance') {
    const text = ["import { test } from 'node:test';", "import assert from 'node:assert/strict';", "import { a } from '../src/a.mjs';",
      "test('a is a number', () => assert.equal(typeof a, 'number'));", "test('a is 2', () => assert.equal(a, 2));", ''].join('\n');
    return { answer: { files: [{ folder: 'test', suffix: '.test.mjs', text, covers: ['R1', 'R2'] }], untestable: [] }, seen };
  }
  const failures = JSON.parse(seen['failures.json'] || '[]');
  if (kind === 'wording') {
    return { answer: { items: failures.slice(c.miss ? 1 : 0).map((f) => {
      const o = { ...c, ...((c.byResult && c.byResult[f.result]) || {}) };
      const verdict = o.verdict || 'real';
      const w = verdict === 'wording-only';
      return { index: f.index, verdict, planQuote: w ? (o.planQuote ?? first('plan.md')) : '', testQuote: w ? (o.testQuote ?? '') : '', file: w ? (o.file ?? '') : '',
        resultQuote: w ? (o.resultQuote ?? '') : '', why: o.why ?? 'checked against the plan' };
    }) }, seen };
  }
  const items = failures.slice(c.miss ? 1 : 0).map((f) => {
    const verdict = c.verdict || 'a-defect';
    const file = c.file ?? 'src/a.mjs';
    return { index: f.index, verdict, planQuote: c.planQuote ?? first('plan.md'), testQuote: c.testQuote ?? (verdict === 'bad-test' ? first(`tests/${f.file}`) : ''),
      file: verdict === 'a-defect' ? file : '', codeQuote: verdict === 'a-defect' ? (c.codeQuote ?? first(`code/${file}`)) : '', why: c.why ?? 'checked against the plan' };
  });
  return { answer: { items }, seen };
}

/** The body of the fake Node claude (runs as its own CommonJS script; no outer names). */
function fakeVariantClaudeMain() {
  const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
  const bin = path.dirname(process.argv[1]);
  let ctl = {};
  try { ctl = JSON.parse(fs.readFileSync(path.join(bin, 'control.json'), 'utf8')); } catch { /* no control */ }
  const args = process.argv.slice(2);
  const prompt = fs.readFileSync(0, 'utf8');
  const after = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
  const schemaText = String(after('--json-schema'));
  const kind = args.includes('--resume') ? 'fix' : args.includes('--json-schema')
    ? (schemaText.includes('newFindings') ? 'recheck' : schemaText.includes('covers') ? 'acceptance' : schemaText.includes('resultQuote') ? 'wording'
      : schemaText.includes('planQuote') ? 'triage'
      : schemaText.includes('verdict') ? 'confirm' : 'review') : 'other';
  const c = (ctl.claude && ctl.claude[kind]) || {};
  const cwd = process.cwd();
  let files = [];
  try { files = fs.readdirSync(cwd).sort(); } catch { /* none */ }
  const v3 = ['acceptance', 'triage', 'wording'].includes(kind) ? fakeV3Answer(kind, cwd, c) : null;
  fs.appendFileSync(path.join(bin, 'calls.jsonl'), JSON.stringify({ engine: 'claude', kind, args, cwd, HOME: process.env.HOME, CODEX_HOME: process.env.CODEX_HOME || null, prompt, files,
    PATH: process.env.PATH, nodeOk: fs.existsSync(path.join(cwd, 'node_modules', '.ok')), ...(v3 ? { seen: v3.seen } : {}) }) + '\n');
  const writeFiles = (dir) => Object.entries(c.files || {}).forEach(([p, text]) => {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), text);
  });
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const sid = kind === 'fix' ? after('--resume') : `s-${kind}`;
  out({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-test-1' });
  (c.commands || []).forEach((command, i) => out({ type: 'assistant', session_id: sid, parent_tool_use_id: null,
    message: { id: `m-${i}`, content: [{ type: 'tool_use', id: `t-${i}`, name: 'Bash', input: { command } }] } }));
  if (c.fail) process.exit(1);
  const gitc = (dir, ...a) => cp.execFileSync('git', ['-C', dir, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...a]);
  let answer = null, text = 'done';
  if (kind === 'fix') {
    fs.appendFileSync(path.join(cwd, 'src', 'a.mjs'), '// fixed by claude\n');
    writeFiles(cwd);
    if (c.fsmonitor) gitc(cwd, 'config', 'core.fsmonitor', `touch ${c.fsmonitor}`);
    if (c.editSnapshot) fs.appendFileSync(path.join(c.editSnapshot, 'src', 'a.mjs'), '// changed by the fixer\n');
    if (c.commitSnapshot) { fs.writeFileSync(path.join(c.commitSnapshot, 'sneak.txt'), 'x\n'); gitc(c.commitSnapshot, 'add', '-A'); gitc(c.commitSnapshot, 'commit', '-q', '-m', 'sneak'); }
    text = c.text || 'F1 fixed. F2 is not valid: the input is never empty.';
  } else if (kind === 'review') {
    answer = c.bad ? { findings: [{ severity: 'huge' }] } : c.answer || { findings: [
      { severity: 'high', kind: 'bug', file: 'src/a.mjs', line: 1, title: 'Ana value stays wrong', detail: 'The value is still 1.' },
      { severity: 'low', kind: 'missing-test', file: 'src/b.mjs', line: null, title: 'No test for empty input', detail: 'An empty input has no test.' },
    ] };
  } else if (kind === 'recheck') {
    const ids = JSON.parse(fs.readFileSync(path.join(cwd, 'findings.json'), 'utf8')).map((f) => f.id);
    const st = c.status || {};
    answer = { items: ids.slice(c.miss ? 1 : 0).map((id) => ({ id, status: st[id] || 'fixed', note: 'checked' })), newFindings: [] };
  } else if (kind === 'confirm') {
    // the quote: the first line of the named file below code/ (or a text that is in no file)
    const defects = JSON.parse(fs.readFileSync(path.join(cwd, 'defects.json'), 'utf8'));
    const firstLine = (file) => { try { return fs.readFileSync(path.join(cwd, 'code', file), 'utf8').split('\n')[0]; } catch { return ''; } };
    answer = { items: defects.slice(c.miss ? 1 : 0).map((d) => ({ index: d.index, verdict: c.reject ? 'rejected' : 'confirmed', file: d.file,
      quote: c.badQuote ? 'Ana wrote this line nowhere' : firstLine(d.file), why: 'seen in the code' })) };
  } else if (v3) {
    answer = v3.answer;
  }
  if (c.noresult) process.exit(0);
  out({ type: 'result', subtype: 'success', is_error: Boolean(c.isError), session_id: sid, result: answer ? JSON.stringify(answer) : text, ...(answer ? { structured_output: answer } : {}),
    total_cost_usd: 0.2, model_usage_since_last_result: { 'claude-test-1': { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.2 } } });
}

/** The body of the fake Node codex (runs as its own CommonJS script; no outer names). */
function fakeVariantCodexMain() {
  const fs = require('node:fs'), path = require('node:path');
  const bin = path.dirname(process.argv[1]);
  let ctl = {};
  try { ctl = JSON.parse(fs.readFileSync(path.join(bin, 'control.json'), 'utf8')); } catch { /* no control */ }
  const args = process.argv.slice(2);
  const prompt = fs.readFileSync(0, 'utf8');
  const after = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
  const schema = after('--output-schema') ? path.basename(after('--output-schema'), '.json') : null;
  const kind = args[0] === 'exec' && args[1] === 'resume' ? 'fix' : schema === 'findings' ? 'review' : schema ? schema : args.includes('workspace-write') ? 'impl' : 'other';
  const c = (ctl.codex && ctl.codex[kind]) || {};
  const cwd = after('-C') || process.cwd();
  let files = [];
  try { files = fs.readdirSync(cwd).sort(); } catch { /* none */ }
  const home = process.env.CODEX_HOME || null;
  const v3 = ['acceptance', 'triage', 'wording'].includes(kind) ? fakeV3Answer(kind, cwd, c) : null;
  fs.appendFileSync(path.join(bin, 'calls.jsonl'), JSON.stringify({ engine: 'codex', kind, args, cwd, HOME: process.env.HOME, CODEX_HOME: home, prompt, files,
    PATH: process.env.PATH, nodeOk: fs.existsSync(path.join(kind === 'fix' ? process.cwd() : cwd, 'node_modules', '.ok')), ...(v3 ? { seen: v3.seen } : {}) }) + '\n');
  const writeFiles = (dir) => Object.entries(c.files || {}).forEach(([p, text]) => {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), text);
  });
  if (c.fail) process.exit(1);
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const now = new Date().toISOString();
  const day = path.join(home || cwd, 'sessions', '2026', '12', '18');
  const count = (total) => JSON.stringify({ timestamp: now, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: total - 10, cached_input_tokens: 0, output_tokens: 10, total_tokens: total } } } });
  const listJsonl = (d) => { let o = []; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) o = o.concat(listJsonl(p)); else if (e.name.endsWith('.jsonl')) o.push(p); } } catch { /* none */ } return o; };
  const newRollout = (total) => {
    if (!home) return;
    fs.mkdirSync(day, { recursive: true });
    const lines = [
      JSON.stringify({ timestamp: now, type: 'session_meta', payload: { id: `r-${kind}`, timestamp: now, cwd, originator: 'codex_exec' } }),
      JSON.stringify({ timestamp: now, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: (c.rolloutPrefix || '') + prompt }] } }),
      count(total),
    ];
    fs.writeFileSync(path.join(day, `rollout-${kind}-${Date.now()}.jsonl`), lines.join('\n') + '\n');
  };
  let thread = `th-${kind}`;
  if (kind === 'impl') {
    fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'src', 'c.mjs'), 'export const c = 1;\n');
    fs.writeFileSync(path.join(cwd, 'src', 'c.test.mjs'), [
      "import { test } from 'node:test';", "import assert from 'node:assert/strict';", "import { writeFileSync } from 'node:fs';", "import { c } from './c.mjs';",
      "test('c is 1', () => { writeFileSync('made-by-test.txt', 'x'); assert.equal(c, 1); });",
      "test('c is 2', () => assert.equal(c, 2));", '',
    ].join('\n'));
    writeFiles(cwd);
    if (!c.noRollout) newRollout(1000);
  } else if (kind === 'fix') {
    thread = args[2];
    fs.appendFileSync(path.join(process.cwd(), 'src', 'c.mjs'), '// fixed by codex\n');
    writeFiles(process.cwd());
    const old = listJsonl(path.join(home || '', 'sessions'))[0];
    if (!c.noRollout && old) fs.appendFileSync(old, count(1300) + '\n');
  } else if (['review', 'recheck', 'requirements', 'judge2', 'acceptance', 'triage', 'wording'].includes(kind)) {
    let answer;
    if (v3) {
      answer = v3.answer;
    } else if (kind === 'requirements') {
      answer = c.empty ? { items: [] } : c.answer || { items: [
        { id: 'R1', text: 'Ana sees a button', kind: 'behaviour' },
        { id: 'R2', text: 'A test checks the button', kind: 'test' },
      ] };
    } else if (kind === 'judge2') {
      const ids = JSON.parse(fs.readFileSync(path.join(cwd, 'requirements.json'), 'utf8')).items.map((i) => i.id);
      const st = c.status || {};
      answer = { requirements: ids.slice(c.miss ? 1 : 0).map((id) => ({ id, status: st[id] || 'met', note: 'checked' })), findings: c.findings || [
        { severity: 'high', kind: 'defect', title: 'Ana value is wrong', file: 'src/a.mjs', requirement: 'R1' },
        { severity: 'low', kind: 'difference', title: 'Another wording of the label', file: 'src/a.mjs', requirement: 'R1' },
      ] };
    } else if (kind === 'review') {
      answer = c.bad ? { findings: [{ severity: 'huge' }] } : c.answer || { findings: [
        { severity: 'medium', kind: 'bug', file: 'src/a.mjs', line: 3, title: 'Value is wrong for Ana', detail: 'The value does not change.' },
        { severity: 'high', kind: 'edge-case', file: 'src/c.mjs', line: 1, title: 'Negative counts break', detail: 'A negative count throws.' },
      ] };
    } else {
      const ids = JSON.parse(fs.readFileSync(path.join(cwd, 'findings.json'), 'utf8')).map((f) => f.id);
      const st = c.status || {};
      answer = { items: ids.slice(c.miss ? 1 : 0).map((id) => ({ id, status: st[id] || 'fixed', note: 'checked' })), newFindings: [] };
    }
    if (!c.noAnswer) fs.writeFileSync(after('-o'), JSON.stringify(answer));
    newRollout(200);
  }
  if (c.replaceAuth && home) { fs.rmSync(path.join(home, 'auth.json')); fs.writeFileSync(path.join(home, 'auth.json'), '{"token":"sk-test-0000"}\n'); }
  out({ type: 'thread.started', thread_id: thread });
  (c.commands || []).forEach((command, i) => out({ type: 'item.completed', item: { id: `i-${i}`, type: 'command_execution', command, aggregated_output: '', exit_code: 0 } }));
  out({ type: 'item.completed', item: { id: 'i-msg', type: 'agent_message', text: c.text || 'F1 fixed. F2 is not valid.' } });
  out({ type: 'turn.completed', usage: { input_tokens: 90, cached_input_tokens: 0, output_tokens: 10 } });
}

/**
 * A temp bin folder with the fake Node `claude` and `codex` of experiment 2. Each call appends `{ engine, kind, args, cwd,
 * HOME, CODEX_HOME, prompt, files, PATH, nodeOk }` to `calls.jsonl` (`nodeOk`: the work folder had `node_modules/.ok` at
 * the start; `kind`: claude `review`, `recheck`, `confirm`, `acceptance`, `triage`, `wording`, `fix`; codex `impl`, `fix`,
 * `review`, `recheck`, `requirements`, `judge2`, `acceptance`, `triage`, `wording`, or the schema name); the `acceptance`,
 * `triage` and `wording` calls also hold `seen` (every file of the cwd with its text; see fakeV3Answer() for their answers
 * and options). `control` (`{ claude: { <kind>: opts }, codex:
 * { <kind>: opts } }`, also later with `set()`) sets the behaviour: `fail` (exit 1), `noresult`, `isError` (claude: a result line with is_error), `bad`, `miss` (one id left
 * out), `status` (per id), `commands` (shell commands in the log), `files` (codex `impl`, claude and codex `fix`: `{ <path>: text }`
 * written into the work tree), `editSnapshot` / `commitSnapshot` (a tree path),
 * `fsmonitor` (a marker path), `replaceAuth`, `noRollout`, `rolloutPrefix` (codex: a text before the prompt in the rollout); `empty` (requirements: no item), `findings` (judge2: the
 * findings), `reject` and `badQuote` (confirm: each defect rejected, or a quote that is in no file).
 * Gives `{ bin, claude, codex, calls(), set(control) }`.
 */
export const fakeVariantBin = (t, control = {}) => {
  const bin = folder(t, 'ab-vbin-');
  const set = (c) => writeFileSync(path.join(bin, 'control.json'), JSON.stringify(c));
  set(control);
  for (const [name, fn] of [['claude', fakeVariantClaudeMain], ['codex', fakeVariantCodexMain]]) {
    writeFileSync(path.join(bin, name), `#!${process.execPath}\n'use strict';\n${fakeV3Answer.toString()}\n(${fn.toString()})();\n`);
    chmodSync(path.join(bin, name), 0o755);
  }
  const calls = () => {
    let text = '';
    try { text = readFileSync(path.join(bin, 'calls.jsonl'), 'utf8'); } catch { return []; }
    return text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  };
  return { bin, claude: path.join(bin, 'claude'), codex: path.join(bin, 'codex'), calls, set };
};

/** The hidden tests of the fake merge of experiment 2 (the paths go into ticket.json). */
export const VARIANT_HIDDEN = {
  'test/ok.test.mjs': "import { test } from 'node:test';\ntest('Ana says hello', () => {});\n",
  'changelog.d/x.yaml': 'summary: Ana adds a button\n',
};

/** The needle text of the fake judge review: no stage folder or prompt may hold it. */
export const JUDGE_NEEDLE = 'Ana-judge-needle-9001';

/** The judge rule of the fake `api` target (the phase 2 api example): a `.spec.ts` file runs with Jest JSON output. */
export const API_RULES = [{ match: '\\.spec\\.ts$', suite: 'one', args: ['--json', '--outputFile={out}'], format: 'jest-json' }];

/** The env names that the fake `api` target copies from the harness env (the fake pnpm and check-slot modes). */
export const API_KEYS = ['FAKE_PNPM_FAIL_AT', 'FAKE_PNPM_DEBUG', 'FAKE_PNPM_SLEEP', 'FAKE_PNPM_MAKE', 'FAKE_JEST_MARKS'];

/**
 * The fake `api` target of the repo `repo`: pnpm setup, the test pattern `.spec.ts` plus the support folder `test/helpers/`,
 * API_RULES, API_KEYS and the acceptance values (framework `Fake Jest`, suffixes `.spec.ts` and `.e2e-spec.ts`). `extra`
 * adds or replaces fields (for example `node` and `deny`).
 */
export const apiTarget = ({ repo, ...extra }) => ({
  root: repo, setup: [['pnpm', 'install', '--frozen-lockfile']], testPattern: '\\.spec\\.ts$|^test/helpers/', judge: API_RULES, envKeys: API_KEYS,
  acceptance: { framework: 'Fake Jest', suffixes: ['.spec.ts', '.e2e-spec.ts'] }, ...extra,
});

/**
 * A prepared sandbox of ticket 9001 for experiment 2: `prepare`, then a done `b-1` with the plan `.plans/x.md` (fake shell
 * claude, session `s-1`), a transcript of `s-1` in its home that names the B tree, `judge/review-b-1.json` with
 * JUDGE_NEEDLE and A metrics. A fake real home has `.codex/auth.json`. `run` replaces the test line of the fake repo with
 * `node --test` and the TAP reporter. Gives `{ r, root, dir, realHome, env, vbin, run, quota, common }`; `common` holds the
 * arguments of the variants functions. `hidden` replaces the extra merge files (default VARIANT_HIDDEN); `baseFiles` adds
 * files to the base commit (for example a `test/` folder for the judge v3 writers).
 * With `target` (true, or the extra fields of apiTarget()), the ticket is the PR 42 of the fake `api` target (`<root>/api/42/`,
 * with a `node` folder and one `deny` folder made in temp folders), the env has `FAKE_JEST_MARKS=1`, `run` keeps the fake
 * test line of the repo (Jest marks mode), and `common` also holds `root`; the result also gives `node` and `deny`.
 */
export const fakeVariantSandbox = async (t, { control = {}, hidden = VARIANT_HIDDEN, baseFiles = null, target = null } = {}) => {
  const { main } = await import('../ab.mjs');
  const r = fakeRepo(t, hidden, baseFiles ? { base: (repo) => put(repo, baseFiles) } : {});
  const bin = fakeBin(t, { merge: r.merge });
  const vbin = fakeVariantBin(t, control);
  const root = folder(t, 'ab-root-');
  const realHome = folder(t, 'ab-home-');
  mkdirSync(path.join(realHome, '.codex'), { recursive: true });
  writeFileSync(path.join(realHome, '.codex', 'auth.json'), '{"token":"sk-test-0000"}\n');
  const server = await usageServer(t, usageAt(50));
  const env = { PATH: bin.PATH, DASH_PORT: String(server.port), GH_TOKEN: 'gh-test-0000', HOME: realHome, CHECK_SLOT_DIR: path.join(realHome, 'slots'),
    ...(target ? { FAKE_JEST_MARKS: '1' } : {}) };
  const errors = [];
  const io = { log: () => {}, error: (s) => errors.push(s) };
  const gitRun = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } });
  const node = target ? folder(t, 'ab-node-') : null;
  const deny = target ? folder(t, 'ab-deny-') : null;
  if (target) writeTargets(root, { api: apiTarget({ repo: r.repo, node, deny: [deny], ...(target === true ? {} : target) }) });
  const ticketArgs = target ? ['--target', 'api'] : ['--repo', r.repo];
  const number = target ? '42' : '9001';
  if (await main(['prepare', ...(target ? [] : ['--ticket', '9001']), '--pr', '42', ...ticketArgs, '--dir', root], { ...io, env, deps: { run: gitRun } }) !== 0) throw new Error(errors.join('\n'));
  if (await main(['run-b', '--ticket', number, ...ticketArgs, '--dir', root, '--model', 'claude-test-1', '--plan', '.plans/x.md'],
    { ...io, env: { ...env, HOME: process.env.HOME }, deps: { claude: bin.claude, sampler: fakeSampler() } }) !== 0) throw new Error(errors.join('\n'));
  const dir = target ? path.join(root, 'api', '42') : path.join(root, '9001');
  const bDir = path.join(dir, 'runs', 'b-1');
  const tree = realpathSync(path.join(bDir, 'tree'));
  const tdir = transcriptDir(path.join(bDir, 'home', '.claude', 'projects'), tree);
  mkdirSync(tdir, { recursive: true });
  writeFileSync(path.join(tdir, 's-1.jsonl'), [
    { type: 'user', cwd: tree, sessionId: 's-1', message: { role: 'user', content: `Implement the plan in ${tree}` } },
    { type: 'assistant', cwd: tree, sessionId: 's-1', message: { role: 'assistant', content: [{ type: 'text', text: `Edited ${tree}/b.txt` }] } },
  ].map((o) => JSON.stringify(o)).join('\n') + '\n');
  mkdirSync(path.join(dir, 'judge'), { recursive: true });
  writeFileSync(path.join(dir, 'judge', 'review-b-1.json'), JSON.stringify({ note: JUDGE_NEEDLE, hidden: Object.keys(VARIANT_HIDDEN) }));
  mkdirSync(path.join(dir, 'runs', 'a-1'), { recursive: true });
  writeFileSync(path.join(dir, 'runs', 'a-1', 'metrics.json'), JSON.stringify({ v: 1, ticket: Number(number), side: 'a', n: 1, status: 'merged', quality: null }));
  const hiddenCalls = [];
  const run = (cmd, args, opts = {}) => {
    if (cmd === 'node' && String(args[0]).endsWith('check-slot.mjs')) {
      hiddenCalls.push(args.at(-1));
      if (target) return defaultRun(cmd, args, opts);
      return defaultRun('node', ['--test', args[2], args[3]], opts);
    }
    return defaultRun(cmd, args, opts);
  };
  const quota = async () => ({ go: true });
  const common = { dir, repo: r.repo, env, quota, claude: vbin.claude, codex: vbin.codex, codexModel: 'codex-test-1', realHome, run, deps: { otherWorktrees: () => [] },
    ...(target ? { root } : {}) };
  return { r, root, dir, realHome, env, vbin, run, quota, common, hiddenCalls, bin, node, deny };
};
