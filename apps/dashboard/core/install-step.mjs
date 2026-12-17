// The install step of a project and its install key: the rules that the branch suite
// (features/test-line/branch-suite.mjs) and the test worker (apps/test-worker/worker.mjs) share, so their keys cannot
// drift apart. auto-pipeline.sh (template) runs the same command the same way.
import { createHash } from 'node:crypto';

/**
 * Gives the install step of the bootstrap answers `answers` (`.claude/bootstrap.json`), or null when
 * `stack.installCmd` is not a non-empty string. The step is `{ line, cmd, args, manifest, files }`: `line` is the
 * command with its ends trimmed (inner spaces stay); `cmd` and `args` come from the command split on white space (no
 * shell); `manifest` is `stack.manifest` or `package.json`; `files` is the manifest, then each entry of
 * `stack.lockfiles` (when it is a list), as text. The caller runs the command only when the manifest exists.
 * Example: `{ stack: { installCmd: 'pnpm install --frozen-lockfile', lockfiles: ['pnpm-lock.yaml'] } }` →
 * `{ line: 'pnpm install --frozen-lockfile', cmd: 'pnpm', args: ['install', '--frozen-lockfile'],
 * manifest: 'package.json', files: ['package.json', 'pnpm-lock.yaml'] }`.
 */
export function installStep(answers) {
  const st = answers && typeof answers === 'object' ? answers.stack : null;
  const line = st && typeof st === 'object' && typeof st.installCmd === 'string' ? st.installCmd.trim() : '';
  if (!line) return null;
  const [cmd, ...args] = line.split(/\s+/);
  const manifest = (typeof st.manifest === 'string' ? st.manifest.trim() : '') || 'package.json';
  const files = [manifest, ...(Array.isArray(st.lockfiles) ? st.lockfiles.map(String) : [])];
  return { line, cmd, args, manifest, files };
}

/**
 * Gives the install key of the list `list`: the sha1 hex of the entries joined with new lines. The same list gives the
 * same key.
 */
export function installKey(list) {
  return createHash('sha1').update(String(list.join('\n'))).digest('hex');
}

/**
 * Gives the submodule part of an install key from the output `text` of `git submodule status --recursive`: each line
 * without its ` (describe)` part and without white space at its end, empty lines removed, joined with new lines. The
 * status character at the start of a line (space, `+`, `-`, `U`) stays. A moved tag changes only the describe part, so
 * it does not change the result. A line of an uninitialised submodule (`-` at the start) has no describe part, so a
 * ` (...)` at its end is part of the path and stays.
 * Example: `' 3f2a… libs/ui (v1.2)\n+9c1d… libs/x\n\n'` → `' 3f2a… libs/ui\n+9c1d… libs/x'`;
 * `'-0000… libs/kit (old)'` → `'-0000… libs/kit (old)'`; `''` → `''`.
 */
export function subLines(text) {
  return String(text || '').split('\n')
    .map((l) => (l.startsWith('-') ? l : l.replace(/ \([^()]*\)\s*$/, '')).trimEnd())
    .filter(Boolean).join('\n');
}

/**
 * Gives the install key of an install step: installKey() of the command line `line` (installStep().line), the file
 * entries `entries` (for example the blob id or the sha1 of each manifest and lock file, `none:<file>` when missing)
 * and subLines() of the submodule status `subStatus` (`''` when the folder has no submodules). Another command, file
 * or submodule commit gives another key; another describe part of a submodule gives the same key.
 * Example (made-up repo `acme-web`): `installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'],
 * ' 3f2a… libs/ui (v1)\n')` is the key of `['pnpm install', 'a1b2c3', 'none:pnpm-lock.yaml', ' 3f2a… libs/ui']`; when
 * a PR moves `libs/ui` to `9c1d…`, the key changes and the install runs again.
 */
export function installKeyOf(line, entries, subStatus) {
  return installKey([String(line), ...entries, subLines(subStatus)]);
}
