// Test helpers of the A/B test harness: temp folders, a fake git repo, fake claude and gh, a fake usage server, fake samplers.
// Made-up data only (ticket 9001, "Ana Example").

import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, realpathSync } from 'node:fs';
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
 * A git repo with a base commit and a merge-like commit (a move of .plans/x.md to .plans/done/x.md with a changed text,
 * a changed .plans/x-parent.md, a new src/a.test.mjs and a changed src/a.mjs). The base also tracks data/keep.log, which
 * its .gitignore matches. Gives { repo, base, merge }.
 * `extra` adds files to the merge commit (for example a change of .claude/settings.json).
 */
export const fakeRepo = (t, extra = {}) => {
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
    '.gitignore': '*.log\n',
    'data/keep.log': 'a tracked file that the .gitignore matches\n',
  });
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
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'merge-like');
  const merge = git(repo, 'rev-parse', 'HEAD');
  return { repo, base, merge };
};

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

/**
 * A temp bin folder with a fake gh and a fake claude. The fake gh prints a PR in the state `state` (default MERGED)
 * with the merge id `merge` for `pr view`, and the ticket 9001 for `issue view`. Gives { bin, claude, PATH }.
 */
export const fakeBin = (t, { merge, claude = 'ok', state = 'MERGED' } = {}) => {
  const bin = folder(t, 'ab-bin-');
  const gh = `#!/bin/sh
case "$1 $2" in
  "pr view") echo '{"state":"${state}","mergeCommit":{"oid":"${merge}"}}' ;;
  "issue view") echo '{"number":9001,"title":"Ana Example adds a button","body":"Add a button that says hello."}' ;;
  *) exit 1 ;;
esac
`;
  writeFileSync(path.join(bin, 'gh'), gh);
  writeFileSync(path.join(bin, 'claude'), claudeScript(CLAUDE_BODIES[claude] ?? claude));
  chmodSync(path.join(bin, 'gh'), 0o755);
  chmodSync(path.join(bin, 'claude'), 0o755);
  return { bin, claude: path.join(bin, 'claude'), PATH: `${bin}:${process.env.PATH}` };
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

/** A fake sampler: no ps; stop() gives fixed load numbers. */
export const fakeSampler = () => () => ({ stop: () => ({ cpuSec: 12.5, samples: 3, missed: 0, tickets: [], ticketCoreSec: 0, workerJobs: 0 }) });

/** A sampler whose every ps call fails: missed grows, stop() still gives numbers. */
export const failingSampler = () => (opts) => startSampler({ ...opts, everyMs: 20, ps: () => { throw new Error('ps failed'); } });
