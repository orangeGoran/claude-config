// The install step of a project: the rule that the branch suite (features/test-line/branch-suite.mjs) and the test
// worker (apps/test-worker/worker.mjs) share. auto-pipeline.sh (template) runs the same command the same way.
import { createHash } from 'node:crypto';

/**
 * Gives the install step of the bootstrap answers `answers` (`.claude/bootstrap.json`), or null when
 * `stack.installCmd` is not a non-empty string. The step is `{ cmd, args, manifest, files }`: `cmd` and `args` come
 * from the command split on white space (no shell); `manifest` is `stack.manifest` or `package.json`; `files` is the
 * manifest, then each entry of `stack.lockfiles` (when it is a list), as text. The caller runs the command only when
 * the manifest exists.
 * Example: `{ stack: { installCmd: 'pnpm install --frozen-lockfile', lockfiles: ['pnpm-lock.yaml'] } }` →
 * `{ cmd: 'pnpm', args: ['install', '--frozen-lockfile'], manifest: 'package.json', files: ['package.json', 'pnpm-lock.yaml'] }`.
 */
export function installStep(answers) {
  const st = answers && typeof answers === 'object' ? answers.stack : null;
  const line = st && typeof st === 'object' && typeof st.installCmd === 'string' ? st.installCmd.trim() : '';
  if (!line) return null;
  const [cmd, ...args] = line.split(/\s+/);
  const manifest = (typeof st.manifest === 'string' ? st.manifest.trim() : '') || 'package.json';
  const files = [manifest, ...(Array.isArray(st.lockfiles) ? st.lockfiles.map(String) : [])];
  return { cmd, args, manifest, files };
}

/**
 * Gives the install key of the list `list` (for example the blob ids of the manifest and the lock files): the sha1 hex
 * of the entries joined with new lines. The same list gives the same key.
 */
export function installKey(list) {
  return createHash('sha1').update(String(list.join('\n'))).digest('hex');
}
