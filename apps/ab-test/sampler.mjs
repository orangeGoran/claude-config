// sampler.mjs — the load sampler of one A/B test run: every 5 s it reads the CPU time of the processes with the run's
// AB_RUN mark (`ps -A -E`, macOS) and the check-slot tickets whose root is in the sandbox. The numbers are lower bounds:
// a process or a ticket that lives less than one sample can be missed. Guide: docs/ab-test.md.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { poolDirOf } from '../../.claude/scripts/check-slot.mjs';

/** Gives the seconds of a ps CPU time `[[H:]MM:]SS[.ss]`, or null. Example: `1:02:03` → 3723. */
export function parseCpuTime(text) {
  const m = String(text ?? '').trim().match(/^(?:(?:(\d+):)?(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3].replace(',', '.'));
}

/**
 * Reads the lines of `ps -A -E -o pid=,time=,command=` and gives `[{ pid, cpuSec }]` for each line whose command text holds the
 * token `AB_RUN=<mark>` (followed by a space or the end). Example: mark `t1` matches `AB_RUN=t1 x`, not `AB_RUN=t10`.
 */
export function parsePs(text, mark) {
  const re = new RegExp(`(^|\\s)AB_RUN=${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
  const out = [];
  for (const line of String(text ?? '').split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\S+)\s+(.*)$/);
    if (!m || !re.test(m[3])) continue;
    const cpuSec = parseCpuTime(m[2]);
    if (cpuSec !== null) out.push({ pid: Number(m[1]), cpuSec });
  }
  return out;
}

const defaultPs = () => {
  const r = spawnSync('ps', ['-A', '-E', '-o', 'pid=,time=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`ps failed: ${r.error?.code || r.status}`);
  return r.stdout;
};

const realOr = (p) => { try { return realpathSync(p); } catch { return p; } };
const inside = (dir, p) => {
  const rel = path.relative(dir, p);
  return !rel.startsWith('..') && !path.isAbsolute(rel);
};

/**
 * Starts the sampler of one run. Every `everyMs` it runs `ps` (keeps the highest CPU time per pid with the `mark`) and reads
 * the `ticket-*.lock` files of `poolDir`: a ticket whose root is `sandbox` or below it is recorded by number with its cores,
 * and adds `cores × everyMs / 1000` to `ticketCoreSec` while its state is `run`. A failed ps or pool read counts in `missed`.
 * `sandbox` is a real path. Gives `{ stop() }`; stop() gives `{ cpuSec, samples, missed, tickets, ticketCoreSec, workerJobs }`.
 */
export function startSampler({ mark, sandbox, poolDir = poolDirOf(process.env), everyMs = 5000, ps = defaultPs }) {
  const perPid = new Map(), tickets = new Map();
  let samples = 0, missed = 0, ticketCoreSec = 0;
  const sample = () => {
    samples++;
    try {
      for (const p of parsePs(ps(), mark)) perPid.set(p.pid, Math.max(perPid.get(p.pid) ?? 0, p.cpuSec));
    } catch { missed++; }
    try {
      for (const name of readdirSync(poolDir)) {
        const m = name.match(/^ticket-(\d+)\.lock$/);
        if (!m) continue;
        let info;
        try { info = JSON.parse(readFileSync(path.join(poolDir, name), 'utf8')); } catch { continue; }
        if (typeof info?.root !== 'string' || !inside(sandbox, realOr(info.root))) continue;
        const number = Number(m[1]);
        const cores = Number.isFinite(info.cores) ? info.cores : 0;
        tickets.set(number, Math.max(tickets.get(number) ?? 0, cores));
        if (info.state === 'run') ticketCoreSec += (cores * everyMs) / 1000;
      }
    } catch (e) { if (e.code !== 'ENOENT') missed++; }
  };
  const timer = setInterval(sample, everyMs);
  timer.unref?.();
  return {
    stop() {
      clearInterval(timer);
      const cpuSec = Math.round([...perPid.values()].reduce((a, b) => a + b, 0) * 10) / 10;
      return { cpuSec, samples, missed, tickets: [...tickets].map(([number, cores]) => ({ number, cores })), ticketCoreSec, workerJobs: 0 };
    },
  };
}
