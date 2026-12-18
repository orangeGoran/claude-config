// Test helpers of the A/B test harness: temp folders, a fake git repo, fake claude and gh, a fake usage server, fake samplers.
// Made-up data only (ticket 9001, "Ana Example").

import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, realpathSync, utimesSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { GIT_OPTS } from '../sandbox.mjs';
import { startSampler } from '../sampler.mjs';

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
 * arguments to `<out>.args`.
 */
export const FAKE_CHECK_SLOT = `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (top.status !== 0) { console.error('[check-slot] not a git work tree'); process.exit(2); }
const args = process.argv.slice(2);
const file = args.at(-1);
const outArg = args.find((a) => a.startsWith('--outputFile'));
const out = outArg ? outArg.slice(outArg.indexOf('=') + 1) : null;
if (!out) { console.error('[check-slot] no --outputFile'); process.exit(2); }
appendFileSync(out + '.args', args.join(' ') + '\\n');
const index = path.basename(out, '.json');
let boot = {};
try { boot = JSON.parse(readFileSync('.claude/bootstrap.json', 'utf8')); } catch {}
const merge = existsSync('.ab-merge');
const spec = boot?.stack?.commands?.testScoped === 'always-pass' ? undefined
  : (merge ? process.env['FAKE_JEST_MERGE_' + index] : process.env['FAKE_JEST_' + index]);
if (spec === 'none') { console.log('[check-slot] the runner wrote nothing'); process.exit(1); }
const abs = path.join(process.cwd(), file);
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
 * Gives { repo, base, merge, src, first, second }.
 */
export const fakeSubmoduleRepo = (t, { moved = false, extra = {} } = {}) => {
  const src = path.join(folder(t, 'ab-sub-'), 'contracts');
  mkdirSync(src);
  git(src, 'init', '-q', '-b', 'main');
  put(src, { 'api.ts': 'export const v = 1;\n' });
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
 * it also writes the untracked file of that name, which no .gitignore covers.
 */
const PNPM_SCRIPT = `#!/bin/sh
case "$(pwd)" in */judge/merge) [ -n "$FAKE_PNPM_FAIL_MERGE" ] && exit 1 ;; */judge/b-*) [ -n "$FAKE_PNPM_FAIL_JUDGE" ] && exit 1 ;; esac
mkdir -p node_modules
[ -n "$FAKE_PNPM_MAKE" ] && echo "made by the setup" > "$FAKE_PNPM_MAKE"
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
