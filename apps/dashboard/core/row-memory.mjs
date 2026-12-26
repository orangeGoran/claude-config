// Memory for values that come from files: the checks that tell if a file or a folder changed, and the kept disk part of
// the plan rows (routes/project-runs.mjs).
import { readdirSync, statSync } from 'node:fs';
import { RACY_MS } from './watch.mjs';

/**
 * Tells if a file or folder with the modify time `mtimeMs` is old enough to keep what was read from it. A file system can
 * keep the same mtime for two changes in a short time (1 s on HFS+, 2 s on FAT, a few ms on ext4), so a cache keeps a
 * result only when the mtime is RACY_MS or more in the past: a later change then gets a new mtime.
 */
export const settled = (mtimeMs) => Date.now() - mtimeMs >= RACY_MS;

/**
 * Gives `{ key, mtimeMs }` of `file`, or null when it is missing. `key` changes when the mtime, the size or the inode
 * changes. Example: `{ key: '1766700000000:120:991', mtimeMs: 1766700000000 }`.
 */
export const fileStamp = (file) => {
  const st = statSync(file, { throwIfNoEntry: false });
  return st ? { key: st.mtimeMs + ':' + st.size + ':' + st.ino, mtimeMs: st.mtimeMs } : null;
};

/**
 * Gives `pass()`. Each `pass()` gives a function `names(dir)` that returns the Set of the names in the folder `dir`, or an
 * empty Set when `dir` is missing or is no folder. One pass looks at each folder one time. Between two passes a folder is
 * read again only when its mtime changed, or when it was not settled at the last read. The caller must not change the Set.
 */
export const folderNames = () => {
  // folder path -> { mtimeMs, names }
  const kept = new Map();
  const look = (dir) => {
    try {
      const st = statSync(dir);
      const hit = kept.get(dir);
      if (hit && hit.mtimeMs === st.mtimeMs) return hit.names;
      const names = new Set(readdirSync(dir));
      if (settled(st.mtimeMs)) kept.set(dir, { mtimeMs: st.mtimeMs, names });
      else kept.delete(dir);
      return names;
    } catch {
      kept.delete(dir);
      return new Set();
    }
  };
  return () => {
    const seen = new Map();
    return (dir) => {
      if (!seen.has(dir)) seen.set(dir, look(dir));
      return seen.get(dir);
    };
  };
};

/**
 * Gives the memory of the plan rows: `{ get, set, drop, prune }`. `now` (ms) and `random` (0 to 1) are options for tests.
 * - `set(project, slug, sig, value, ms)` keeps `value` for `ms` to 2 × `ms` (a random part, so the values do not all end
 *   in one build), with the mtime of the folder `value.transcriptDir`. It keeps nothing when that folder is not settled.
 * - `get(project, slug, sig)` gives the value when `sig` and the folder mtime are the same and its time did not end; else
 *   it removes the value and gives null.
 * - `drop(project, slug)` removes one value; `prune(project, slugs)` removes those whose slug is not in the Set `slugs`.
 * It gives the kept object itself: the caller makes the copies.
 */
export const rowMemory = ({ now = Date.now, random = Math.random } = {}) => {
  // project -> Map(slug -> { sig, value, end, folderAt })
  const kept = new Map();
  const folderAt = (value) => (value.transcriptDir ? fileStamp(value.transcriptDir)?.mtimeMs ?? null : null);
  const drop = (project, slug) => { kept.get(project)?.delete(slug); };
  return {
    get(project, slug, sig) {
      const hit = kept.get(project)?.get(slug);
      if (!hit) return null;
      if (hit.sig === sig && now() < hit.end && folderAt(hit.value) === hit.folderAt) return hit.value;
      drop(project, slug);
      return null;
    },
    set(project, slug, sig, value, ms) {
      const at = folderAt(value);
      if (at != null && !settled(at)) return drop(project, slug);
      if (!kept.has(project)) kept.set(project, new Map());
      kept.get(project).set(slug, { sig, value, end: now() + ms * (1 + random()), folderAt: at });
    },
    drop,
    prune(project, slugs) {
      const rows = kept.get(project);
      if (rows) for (const slug of rows.keys()) if (!slugs.has(slug)) rows.delete(slug);
    },
  };
};
