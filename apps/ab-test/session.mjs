// session.mjs — the shared runner of one CLI session of the A/B harness (codex or claude): its own process group, the
// quota check, the time cap, the harness signals and the stop by group id. Guide: docs/ab-test.md, "Experiment 2".

import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { KILL_WAIT_MS, groupGone } from './sandbox.mjs';
import { quotaCheck } from './quota.mjs';

/** The signals of the harness that stop the session (the SIGNALS of check-slot.mjs). */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
/** A quota answer with no reading: a note, not a stop. */
const MISSING_READING = /^no (quota reading|fresh Claude reading)/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs one CLI session: `cmd` with `args` in `cwd`, with the env `env`, in its own process group, with the text `stdin` on
 * its standard input. `stdout` is `'ignore'` or a file path (opened for write). The quota is checked before the start (a
 * missing reading is read again; no go → `stopped: quota`, nothing started) and every `quotaEveryMs` with one try
 * (`tries: 1`; a missing reading adds one note and does not stop). The
 * group is stopped (SIGTERM, then SIGKILL after `killWaitMs`) at a quota hold, at `maxMinutes` or on SIGINT, SIGTERM or
 * SIGHUP of the harness. After a normal exit, the processes that the session left in its group (a dev server, a watcher)
 * are stopped too, with the note `stopped the processes left in the run group`, so the caller commits a tree that nothing
 * changes any more. Gives `{ status, code, signal, notes, stderr }`: `status` is `done` (exit 0; the caller checks its own
 * output), `failed: spawn <code>`, `failed: exit <code>`, `stopped: quota`, `stopped: time` or `stopped: signal`; `signal`
 * is the harness signal of a signal stop; `stderr` is the last 4000 characters of the standard error.
 */
export async function runSession({ cmd, args = [], cwd, env = process.env, stdin = '', stdout = 'ignore', quota = quotaCheck,
  quotaEveryMs = 300000, maxMinutes, port = env?.DASH_PORT, killWaitMs = KILL_WAIT_MS }) {
  const notes = [];
  const first = await quota({ port });
  if (!first.go) return { status: 'stopped: quota', code: null, signal: null, notes: [`quota: ${first.reason}`], stderr: '' };
  let outFd = 'ignore';
  if (stdout !== 'ignore') outFd = openSync(stdout, 'w');
  let child;
  try {
    child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['pipe', outFd, 'pipe'] });
  } finally {
    if (outFd !== 'ignore') closeSync(outFd);
  }
  let stopReason = null, killTimer = null, ended = false, signal = null, stderr = '';
  child.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  const stop = (why) => {
    if (ended || stopReason || !child.pid) return;
    stopReason = why;
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* the group ended */ }
    killTimer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group ended */ } }, killWaitMs);
  };
  const onSignal = (sig) => { signal = sig; stop('signal'); };
  for (const s of SIGNALS) process.on(s, onSignal);
  const capTimer = setTimeout(() => stop('time'), maxMinutes * 60000);
  let checking = false;
  const quotaTimer = setInterval(async () => {
    if (checking || stopReason) return;
    checking = true;
    try {
      const q = await quota({ port, tries: 1 });
      if (ended || stopReason) return;
      if (!q.go && MISSING_READING.test(q.reason)) { if (!notes.includes(`quota: ${q.reason}`)) notes.push(`quota: ${q.reason}`); }
      else if (!q.go) { notes.push(`quota stop: ${q.reason}`); stop('quota'); }
    } catch (e) { notes.push(`quota: ${e.message}`); } finally { checking = false; }
  }, quotaEveryMs);
  child.stdin.on('error', () => { /* the session did not read its prompt: its exit tells */ });
  child.stdin.end(stdin ?? '');
  const exit = await new Promise((resolve) => {
    child.once('error', (e) => resolve({ error: e.code || e.message }));
    child.once('exit', (code, sig) => resolve({ code, sig }));
  });
  ended = true;
  clearTimeout(capTimer); clearInterval(quotaTimer);
  for (const s of SIGNALS) process.off(s, onSignal);
  if (stopReason && child.pid) {
    for (let i = 0; i < killWaitMs / 100 + 10 && !groupGone(child.pid); i++) await sleep(100);
  } else if (child.pid && !exit.error && !groupGone(child.pid)) {
    // the session ended, but processes that it started in the background still run in its group
    notes.push('stopped the processes left in the run group');
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* the group ended */ }
    for (let i = 0; i < killWaitMs / 100 && !groupGone(child.pid); i++) await sleep(100);
    if (!groupGone(child.pid)) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group ended */ } }
    for (let i = 0; i < 20 && !groupGone(child.pid); i++) await sleep(50);
  }
  clearTimeout(killTimer);
  const code = exit.code ?? null;
  if (stopReason) return { status: `stopped: ${stopReason}`, code, signal, notes, stderr };
  if (exit.error) return { status: `failed: spawn ${exit.error}`, code, signal, notes, stderr };
  if (exit.code !== 0) return { status: `failed: exit ${exit.code ?? exit.sig}`, code, signal, notes, stderr };
  return { status: 'done', code, signal, notes, stderr };
}
