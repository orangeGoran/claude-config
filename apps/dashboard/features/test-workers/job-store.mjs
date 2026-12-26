// The files of the test worker jobs: one JSON file per job, so that a dashboard restart does not lose a running job or
// a result that its run did not read yet. book.mjs decides what is saved; this module only reads and writes.
// Guide: docs/plans-dashboard.md, "Test workers".
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isAlive } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';

/** The folder name of the job files in `ctx.CENTRAL`. */
export const JOBS_DIR = 'test-worker-jobs';
const FILE_RE = /^([0-9]+)-[0-9]+-[0-9]+\.json$/;

/**
 * Makes the job files in the folder `dir`. `alive(pid)` tells if a wrapper process runs. Gives:
 * - `load()` → the saved records. It deletes each file that is of no use: a bad file, a left temp file, or a job whose
 *   wrapper (the first number of the job id) is gone, because nobody reads its result.
 * - `save(record)` writes `<dir>/<record.id>.json` (mode 0600, a temp file and a rename); it throws on a write error.
 * - `drop(id)` deletes the file of the job; no file is no error.
 * Example: `save({ id: '812-3-1', state: 'run', … })` writes `812-3-1.json`; `load()` gives it while pid 812 runs.
 */
export function makeJobStore(dir, { alive = isAlive } = {}) {
  const fileOf = (id) => path.join(dir, `${id}.json`);
  return {
    load() {
      let names;
      try { names = readdirSync(dir); } catch { return []; }
      const out = [];
      for (const name of names) {
        const file = path.join(dir, name);
        const pid = Number(FILE_RE.exec(name)?.[1]);
        let r = null;
        if (pid > 0 && alive(pid)) {
          try { r = JSON.parse(readFileSync(file, 'utf8')); } catch { /* a bad file */ }
        }
        if (r && typeof r === 'object' && `${r.id}.json` === name) out.push(r);
        else try { rmSync(file, { force: true }); } catch { /* the next start tries again */ }
      }
      return out;
    },
    save(record) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = path.join(dir, `.tmp-${process.pid}-${record.id}`);
      try {
        writeFileSync(tmp, JSON.stringify(record), { mode: 0o600 });
        renameSync(tmp, fileOf(record.id));
      } catch (e) {
        rmSync(tmp, { force: true });
        throw e;
      }
    },
    drop(id) { rmSync(fileOf(id), { force: true }); },
  };
}
