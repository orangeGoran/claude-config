// The shared maker of a throwaway test folder for the tests that run fake tools (a fake gh, claude, aws or pnpm)
// or other Node scripts as files: features/watcher/watcher-helpers.mjs, features/conductor/conductor-helpers.mjs,
// apps/dashboard/test/dashboard-helpers.mjs, apps/scout/test/scout.test.mjs and the bootstrap run tests.
// Not a test file: the npm test glob skips it.
import { existsSync, mkdtempSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARKERS = ['package.json', '.git'];

/**
 * Makes a new throwaway folder below root (default: the temp folder of the process) and gives its real path.
 * It refuses a root inside a project: when root or a folder above it has a package.json or a .git entry (a
 * folder, or the .git file of a git worktree), it throws before it makes a folder. A root that does not exist
 * throws its ENOENT.
 * Why (issue #322): a Codex test step set TMPDIR to a folder in the worktree. The worktree's package.json has
 * "type": "module", so Node loaded the fake gh (a CommonJS script with no extension) as an ES module; require
 * failed at line 2 of bin/gh, the watcher never read a PR list, and every first-tick wait ran for 60 s.
 * Example: testTmpDir('plans-watch-test-') gives /private/var/folders/xy/T/plans-watch-test-AbC123; with
 * TMPDIR=<worktree>/.pipeline-test-tmp it throws "test folders must be outside a project: the temp folder …
 * is inside <worktree> (it has package.json). …".
 */
export const testTmpDir = (prefix, root = os.tmpdir()) => {
  const real = realpathSync(root);
  for (let dir = real; ; dir = path.dirname(dir)) {
    const marker = MARKERS.find((m) => existsSync(path.join(dir, m)));
    if (marker) {
      throw new Error('test folders must be outside a project: the temp folder ' + root + ' is inside ' + dir +
        ' (it has ' + marker + '). Unset TMPDIR, or set it to a folder outside any project.');
    }
    if (path.dirname(dir) === dir) break;
  }
  return realpathSync(mkdtempSync(path.join(real, prefix)));
};
