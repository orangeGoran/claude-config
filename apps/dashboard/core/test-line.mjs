// The machine-wide test line, read for the dashboard: the pool folder, the core budget and its setting, the tickets.
// The budget rule, the stale rule and the ticket reader come from the template check-slot.mjs (one source).
// Guide: docs/plans-dashboard.md, "Test line"; the ticket file: skills/bootstrap-project/references/contracts.md, "Test line".
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  budgetOf, lineTickets, liveOldSlots, DEFAULT_STALE_MS, poolDirOf,
} from '../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';

/** The age (ms) after which a ticket of a gone owner is stale (CHECK_SLOT_STALE_MS default of check-slot.mjs). */
export const STALE_MS = DEFAULT_STALE_MS;

/** Gives the pool folder: CHECK_SLOT_DIR of `env`, else ~/.cache/claude-check-slots (poolDirOf of check-slot.mjs). */
export const poolDir = poolDirOf;

/** Gives the core count of the machine: os.availableParallelism(), else the CPU count (as check-slot.mjs). */
export function machineCores() {
  return Math.max(1, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length);
}

/** Reads the saved budget of the pool: the whole `cores` ≥ 1 of budget.json, else null (missing or bad file). */
function savedBudget(dir) {
  try {
    const j = JSON.parse(readFileSync(path.join(dir, 'budget.json'), 'utf8'));
    return Number.isInteger(j?.cores) && j.cores >= 1 ? j.cores : null;
  } catch {
    return null;
  }
}

/**
 * Gives the budget of the machine with `cores` cores: `{ budget, defaultBudget, saved }`.
 * `budget` is the one the wrappers use (budget.json, cut to the cores); `defaultBudget` the one with no file;
 * `saved` the value of budget.json, or null. CHECK_SLOT_BUDGET is not read (a test hook of the script only).
 * Example: 14 cores, budget.json {"cores": 20} → `{ budget: 14, defaultBudget: 10, saved: 20 }`.
 */
export function budgetNow(env, cores) {
  const dir = poolDir(env);
  return { budget: budgetOf({}, cores, dir), defaultBudget: budgetOf({}, cores, null), saved: savedBudget(dir) };
}

/**
 * Saves the budget: `n` null deletes budget.json (the default applies); else it writes {"cores": n} through the temp
 * file `.tmp-<pid>-budget` and a rename, so a wrapper never reads a half file. The caller checks `n`.
 * Gives `budgetNow(env, cores)` after the write. Throws on a write error.
 */
export function saveBudget(env, cores, n) {
  const dir = poolDir(env);
  const file = path.join(dir, 'budget.json');
  if (n === null) {
    rmSync(file, { force: true });
  } else {
    mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.tmp-${process.pid}-budget`);
    let moved = false;
    try {
      writeFileSync(tmp, JSON.stringify({ cores: n }) + '\n');
      renameSync(tmp, file);
      moved = true;
    } finally {
      if (!moved) rmSync(tmp, { force: true });
    }
  }
  return budgetNow(env, cores);
}

/**
 * Reads the line now: `{ cores, budget, defaultBudget, saved, used, oldSlots, tickets }`. `used` is the cores in use
 * (running tickets and live old slot files), `oldSlots` the count of live old slot files, `tickets` the live tickets
 * in number order (lineTickets of check-slot.mjs). `used` is counted from the same read of the tickets, by the rule of
 * coresInUse of check-slot.mjs, so the head line and the rows agree. A missing pool folder gives zeros and no tickets.
 */
export function lineNow(env, cores) {
  const dir = poolDir(env);
  const b = budgetNow(env, cores);
  if (!existsSync(dir)) return { cores, ...b, used: 0, oldSlots: 0, tickets: [] };
  const tickets = lineTickets(dir, STALE_MS);
  const oldSlots = liveOldSlots(dir, STALE_MS);
  let used = oldSlots * Math.ceil(b.budget / 2);
  for (const t of tickets) {
    if (t.state === 'run') used += Number.isInteger(t.cores) && t.cores > 0 ? t.cores : 1;
  }
  return { cores, ...b, used, oldSlots, tickets };
}
