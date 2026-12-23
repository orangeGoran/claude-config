// update.mjs — the version of the worker code, and its update from origin/main when the dashboard asks for it.
// The dashboard sends only "update": the worker takes the code from the origin of its own checkout, never from the dashboard.
// Guide: docs/plans-dashboard.md, "Test workers".
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The claude-config checkout that holds this worker. */
export const CHECKOUT = path.resolve(HERE, '../..');
/** The exit code of a supervised worker that wants a start with the new code. */
export const RESTART_CODE = 75;
/** The environment key of a supervised worker: its parent starts it again after RESTART_CODE. */
export const SUPERVISED = 'CLAUDE_TEST_WORKER_SUPERVISED';
/** The branch that a worker checkout must be on. */
const BRANCH = 'main';
const STEP_MS = 2 * 60 * 1000;

/** Runs `cmd args` in `cwd` (2 min). Gives `{ ok, out, err }`; never throws. */
const run = (cwd, cmd, args, env) => new Promise((resolve) => {
  execFile(cmd, args, { cwd, timeout: STEP_MS, encoding: 'utf8', env: { ...env, GIT_TERMINAL_PROMPT: '0' } },
    (e, out, err) => resolve({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '').trim() }));
});

/** Gives the commit of the checkout `dir` (40 hex), or null when it is no git checkout. Read it at the start: it then names the code that runs. */
export async function versionOf(dir = CHECKOUT, env = process.env) {
  const r = await run(dir, 'git', ['rev-parse', 'HEAD'], env);
  return r.ok && /^[0-9a-f]{40}$/.test(r.out) ? r.out : null;
}

/**
 * Brings the checkout `dir` to origin/main with a fast-forward, then loads the new worker.mjs once in a child, so code
 * that cannot start never replaces a worker that runs. Gives null when all is good, else the failed step: `branch` (the
 * checkout is not on main), `fetch`, `merge` (local commits or changes are in the way) or `check`. `log` gets the error text.
 */
export async function pullCode(dir = CHECKOUT, { env = process.env, log = () => {} } = {}) {
  const fail = (step, why) => { log(`test worker: update failed at ${step}: ${why}`); return step; };
  const b = await run(dir, 'git', ['symbolic-ref', '--short', 'HEAD'], env);
  if (b.out !== BRANCH) return fail('branch', `the checkout is on ${b.out || 'no branch'}, not on ${BRANCH}`);
  const f = await run(dir, 'git', ['fetch', '-q', 'origin', `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`], env);
  if (!f.ok) return fail('fetch', f.err);
  const m = await run(dir, 'git', ['merge', '-q', '--ff-only', `refs/remotes/origin/${BRANCH}`], env);
  if (!m.ok) return fail('merge', m.err);
  const c = await run(dir, process.execPath, ['--input-type=module', '-e', "await import('./apps/test-worker/worker.mjs')"], env);
  return c.ok ? null : fail('check', c.err);
}

/**
 * Starts `file` with `argv` in a child and starts it again each time it ends with RESTART_CODE. Gives its other exit code.
 * The process that calls it stays as the parent, so a terminal, `caffeinate` or systemd sees one process that never ends.
 */
export async function supervise(file, argv, env = process.env) {
  let child = null;
  let stopped = false;
  // Control-C goes to the whole process group: the worker stops itself, and this process waits for its exit
  const onInt = () => { stopped = true; };
  const onTerm = () => { stopped = true; child?.kill('SIGTERM'); };
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  try {
    for (;;) {
      const code = await new Promise((resolve) => {
        child = spawn(process.execPath, [file, ...argv], { stdio: 'inherit', env: { ...env, [SUPERVISED]: '1' } });
        child.on('error', () => resolve(1));
        child.on('exit', (c, sig) => resolve(c ?? (sig ? 1 : 0)));
      });
      if (code !== RESTART_CODE) return code;
      if (stopped) return 0;
    }
  } finally {
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
  }
}
