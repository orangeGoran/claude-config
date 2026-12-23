// The id of a test worker: a random UUID in its home folder. The dashboard gives work to one id per worker name.
// Guide: docs/plans-dashboard.md, "Test workers".
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Gives the id of the worker home `home`: the text of `<home>/worker-id` when it is a lower-case UUID, else a new random
 * one, which it writes to that file. So a restart keeps the id. A file that cannot be written is no error: the id then
 * lives for this process only.
 * Example: the first start with a new home → `3f0c…`, the file holds it; the next start → the same `3f0c…`.
 */
export function workerId(home) {
  const file = path.join(home, 'worker-id');
  try {
    const old = readFileSync(file, 'utf8').trim();
    if (UUID_RE.test(old)) return old;
  } catch { /* no id yet */ }
  const id = randomUUID();
  try { writeFileSync(file, id + '\n'); } catch { /* the id lives for this process only */ }
  return id;
}
