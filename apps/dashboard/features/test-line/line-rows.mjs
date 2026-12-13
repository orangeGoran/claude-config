// Pure helpers of the 🧪 Test line: which project a ticket belongs to, and the runs of the line.
// No file reads: the resolver of real paths is given in. Guide: docs/plans-dashboard.md, "Test line".
import path from 'node:path';

/**
 * Tells which registry project a ticket root belongs to. Gives `{ project, slug }` or null.
 * `projects` are registry projects (`{ name, root, worktrees, legacyWorktrees }`); `real(p)` gives the real path of p
 * (realpathSync with a fallback to p, so a deleted folder is compared as it is).
 * The order: the root of a project → `{ project, slug: null }`; a folder in the worktree folder of a project →
 * `{ project, slug: <folder name> }`; then a folder in the legacy worktree folder, only when exactly one project has
 * that legacy folder (projects with the same parent folder share it).
 * Example: root `/x/worktrees/acme-web/20261212-000000-demo` → `{ project: 'acme-web', slug: '20261212-000000-demo' }`.
 */
export function whoOf(root, projects, real) {
  if (!root) return null;
  const r = real(root);
  const parent = path.dirname(r);
  const slug = path.basename(r);
  for (const p of projects) if (p.root && real(p.root) === r) return { project: p.name, slug: null };
  for (const p of projects) if (p.worktrees && real(p.worktrees) === parent) return { project: p.name, slug };
  const legacy = projects.filter((p) => p.legacyWorktrees && real(p.legacyWorktrees) === parent);
  return legacy.length === 1 ? { project: legacy[0].name, slug } : null;
}

/**
 * Groups the tickets of the line into runs: the tickets with the same `pid` and `root` are one run, in the order of
 * its lowest ticket number. The tickets come from GET /api/test-line, already filled with `project`, `slug` and
 * `folder`. Each run is `{ place, project, slug, folder, suite, pid, parts, running, waiting, cores, need, inLineMs }`:
 * `parts` is the total part count that its tickets name (a part that ended gave its ticket back), at least the count of
 * its live tickets; `cores` is the sum of the cores of its running tickets; `need` the need of its first waiting ticket (null when none
 * waits); `inLineMs` is `now` − its lowest join time `at`, only when no part runs and no part ended (else null; null
 * with no `at`).
 * Example: 12 tickets of one run, 4 running with 2 cores → `{ place: 1, parts: 12, running: 4, waiting: 8, cores: 8, … }`.
 */
export function lineRuns(tickets, now) {
  const runs = new Map();
  const sorted = [...(tickets || [])].sort((a, b) => a.number - b.number);
  for (const t of sorted) {
    const key = t.pid + '\0' + (t.root ?? '');
    let run = runs.get(key);
    if (!run) {
      run = { project: t.project ?? null, slug: t.slug ?? null, folder: t.folder ?? null, suite: t.suite ?? null, pid: t.pid,
        live: 0, total: 0, running: 0, waiting: 0, cores: 0, need: null, at: null };
      runs.set(key, run);
    }
    // A part that ended gave its ticket back, so the count of live tickets can be lower than the total.
    run.live++;
    if (Number.isInteger(t.parts) && t.parts > run.total) run.total = t.parts;
    if (t.state === 'run') {
      run.running++;
      run.cores += Number.isInteger(t.cores) && t.cores > 0 ? t.cores : 1;
    } else {
      run.waiting++;
      if (run.need === null) run.need = Number.isInteger(t.need) && t.need > 0 ? t.need : 1;
    }
    if (typeof t.at === 'number' && (run.at === null || t.at < run.at)) run.at = t.at;
  }
  // The join time `at` is the time of the first join, so a run that already ran parts (fewer live tickets than its
  // total) shows no wait time: `now - at` would also count the time when its parts ran.
  return [...runs.values()].map(({ at, live, total, ...run }, i) => ({
    place: i + 1, ...run, parts: Math.max(live, total),
    inLineMs: run.running === 0 && live >= total && at !== null ? Math.max(0, now - at) : null,
  }));
}

/**
 * Gives the key of the dashboard chat that started a test run, or null. It walks up from the run's `pid` through
 * `parents` (a Map pid → parent pid) and stops at the first pid of `chatPids` (a Map claude pid → chat key), at pid 1,
 * at an unknown pid, or after 64 steps.
 * Example: run 900 → zsh 800 → claude 700, with `chatPids` 700 → 'acme-web/chat-20261213-120000' → that key.
 */
export function chatOf(pid, parents, chatPids) {
  let p = Number(pid);
  for (let i = 0; i < 64 && p && p > 1; i++) {
    if (chatPids.has(p)) return chatPids.get(p);
    p = parents.get(p);
  }
  return null;
}

/**
 * Reads `ps -A -o pid=,ppid=` output `out` into a Map pid → parent pid. Lines that are not two numbers are skipped.
 * Example: "  700     1\n  800   700\n" → Map { 700 → 1, 800 → 700 }.
 */
export function parentsOf(out) {
  const m = new Map();
  for (const line of String(out || '').split('\n')) {
    const [a, b] = line.trim().split(/\s+/).map(Number);
    if (Number.isInteger(a) && Number.isInteger(b) && a > 0) m.set(a, b);
  }
  return m;
}
