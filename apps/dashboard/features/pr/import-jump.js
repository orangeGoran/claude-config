// Cmd+click (Ctrl+click off a Mac) in the diff: find the file of the import under the pointer.
// Pure functions: no Monaco and no DOM, so a test imports them.

const IMPORT_RE = /\bimport\s+(?:type\s+)?([^'\";]*?)\s+from\s+(['"])([^'"\n]+)\2/g;
const DIRECT_RE = /(?:\bimport\s*\(|\brequire\s*\(|\bimport\s+|\bfrom\s+)\s*(['"])([^'"\n]+)\1/g;
const EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json', '.vue', '.svelte'];

/** Gives the folder part of a repo path ('a/b/c.ts' gives 'a/b'). */
function dirOf(path) {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

/** Joins a relative import to a folder and removes '.' and '..' parts. Gives null when it goes above the repo root. */
export function joinPath(dir, spec) {
  const out = dir ? dir.split('/') : [];
  for (const part of spec.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') { if (!out.length) return null; out.pop(); }
    else out.push(part);
  }
  return out.join('/');
}

/** Gives the import text (the part in quotes) at a character offset of the text, or null. */
function specAt(text, offset) {
  for (const m of text.matchAll(DIRECT_RE)) {
    const q = m.index + m[0].length - m[2].length - 1;   // the first character in the quotes
    if (offset >= q - 1 && offset <= q + m[2].length) return m[2];
  }
  return null;
}

/** Gives the word (an identifier) at a character offset of the text, or ''. */
function wordAt(text, offset) {
  let a = offset, b = offset;
  while (a > 0 && /[\w$]/.test(text[a - 1])) a--;
  while (b < text.length && /[\w$]/.test(text[b])) b++;
  return text.slice(a, b);
}

/** Gives the import text of the import statement that brings the name in, or null. */
function specOfName(text, name) {
  if (!name || /^\d/.test(name)) return null;
  for (const m of text.matchAll(IMPORT_RE)) {
    // 'A, { B as C, type D }' and '* as E': the local names are the last word of each part
    const names = m[1].replace(/[{}*]/g, ',').split(',')
      .map((s) => s.trim().split(/\s+/).pop()).filter(Boolean);
    if (names.includes(name)) return m[3];
  }
  return null;
}

/**
 * Finds the changed file that the import at the pointer names.
 * text: the file text. offset: the character offset of the click. fromPath: the repo path of the file.
 * paths: the repo paths of the files the diff can show.
 * Gives the repo path of the file, or null (no relative import there, or the file is not in the list).
 */
export function importTarget(text, offset, fromPath, paths) {
  const spec = specAt(text, offset) || specOfName(text, wordAt(text, offset));
  if (!spec || !spec.startsWith('.')) return null;   // a package import has no file in the repo
  const base = joinPath(dirOf(fromPath), spec);
  if (base == null) return null;
  const have = new Set(paths);
  // TypeScript ESM writes './x.js' for the file x.ts: try the name without its extension too
  const stem = base.replace(/\.(?:m|c)?jsx?$/, '');
  const tries = [base];
  for (const s of stem === base ? [base] : [base, stem]) {
    for (const e of EXTS) tries.push(s + e);
    for (const e of EXTS) tries.push(s + '/index' + e);
  }
  return tries.find((t) => have.has(t)) || null;
}
