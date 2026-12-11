// Pure helpers of the PR pictures, features/pr/routes.mjs `/api/pr-image`. No imports.
// The page has a twin of the allow rule, prImgSrc() in page/js/markdown.js; one test runs both over the same cases.
// Guide: docs/plans-dashboard.md, "Pull requests".

/** The largest picture the server downloads or sends: 10 MB. */
export const PR_IMAGE_MAX = 10 * 1024 * 1024;
/** The largest sum of all kept pictures: 64 MB. */
export const PR_IMAGE_CACHE_MAX = 64 * 1024 * 1024;

const ASSET_ID_RE = /^[0-9a-f-]{36}$/;
const SEGMENT_RE = /^[\w.-]+$/;

/**
 * Splits the path text of a picture address into decoded segments.
 * Gives null for an empty segment, a bad escape, or a decoded segment that is not `[\w.-]+` or is `.` or `..`.
 */
function pathSegments(pathText) {
  if (!pathText.startsWith('/')) return null;
  const out = [];
  for (const raw of pathText.slice(1).split('/')) {
    if (!raw) return null;
    let s;
    try { s = decodeURIComponent(raw); } catch { return null; }
    if (!SEGMENT_RE.test(s) || s === '.' || s === '..') return null;
    out.push(s);
  }
  return out;
}

/**
 * Tells which picture an address names, by the allow rule of the PR tab.
 * `src` is the address from the PR body; `repo` is `'<owner>/<repo>'` of the project's `origin`, or `''`.
 * Gives `{ kind: 'attachment', id }` for `https://github.com/user-attachments/assets/<id>`,
 * `{ kind: 'repo', owner, repo, ref, segments }` for a file of the project's own repo
 * (`https://github.com/<owner>/<repo>/(raw|blob)/<ref>/<path>` with an optional `?raw=true`, or
 * `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>`), and null for every other address.
 * The path comes from the original text, not from `URL.pathname`, because `new URL()` resolves `..` first.
 */
export function prImageTarget(src, repo) {
  if (typeof src !== 'string' || src.length > 2048 || src.includes('\\')) return null;
  let u;
  try { u = new URL(src); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const m = src.match(/^https:\/\/[^/?#]+(\/[^?#]*)?([?#][\s\S]*)?$/i);
  if (!m || !m[1]) return null;
  const rest = m[2] || '';
  const segs = pathSegments(m[1]);
  if (!segs) return null;
  const host = u.hostname;
  if (host === 'github.com' && segs[0] === 'user-attachments') {
    if (segs.length !== 3 || segs[1] !== 'assets' || !ASSET_ID_RE.test(segs[2]) || rest) return null;
    return { kind: 'attachment', id: segs[2] };
  }
  const own = typeof repo === 'string' ? repo.split('/') : [];
  if (own.length !== 2 || !own[0] || !own[1]) return null;
  const sameRepo = segs.length >= 2 && segs[0].toLowerCase() === own[0].toLowerCase() && segs[1].toLowerCase() === own[1].toLowerCase();
  if (host === 'github.com') {
    if (!sameRepo || segs.length < 5 || (segs[2] !== 'raw' && segs[2] !== 'blob')) return null;
    if (rest && rest !== '?raw=true') return null;
    return { kind: 'repo', owner: own[0], repo: own[1], ref: segs[3], segments: segs.slice(4) };
  }
  if (host === 'raw.githubusercontent.com') {
    if (!sameRepo || segs.length < 4 || rest) return null;
    return { kind: 'repo', owner: own[0], repo: own[1], ref: segs[2], segments: segs.slice(3) };
  }
  return null;
}

/** Gives the URL when `s` parses as `https:` with no user and no port, else null. */
function httpsUrl(s) {
  let u;
  try { u = new URL(s); } catch { return null; }
  return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null;
}

/**
 * Finds the address that GitHub shows for the picture `id` in the PR's `body_html`.
 * Only the `src` of an `<img>` tag counts: a `private-user-images.githubusercontent.com` address whose last
 * path segment is `<digits>-<id>.<ext>` (a private repo), or exactly `https://github.com/user-attachments/assets/<id>`
 * (a public repo). Gives the address with `&amp;` turned into `&`, or null.
 */
export function attachmentUrl(html, id) {
  if (typeof html !== 'string' || typeof id !== 'string' || !ASSET_ID_RE.test(id)) return null;
  const last = new RegExp('^\\d+-' + id + '\\.[a-z0-9]+$', 'i');
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const m = tag.match(/\ssrc="([^"]*)"/i);
    if (!m) continue;
    const addr = m[1].replace(/&amp;/g, '&');
    const u = httpsUrl(addr);
    if (!u) continue;
    if (u.hostname === 'private-user-images.githubusercontent.com' && last.test(u.pathname.split('/').pop())) return addr;
    if (u.hostname === 'github.com' && u.pathname === '/user-attachments/assets/' + id && !u.search && !u.hash
      && !addr.includes('?')) return addr;
  }
  return null;
}

/**
 * Tells the picture type from the first bytes: `'image/png'`, `'image/jpeg'`, `'image/gif'` or `'image/webp'`.
 * Gives null for every other content (SVG and HTML too): the type that the far side sends is not trusted.
 */
export function imageType(buf) {
  if (!buf || buf.length < 3) return null;
  const at = (i, bytes) => bytes.every((b, k) => buf[i + k] === b);
  const ascii = (i, s) => at(i, [...s].map((c) => c.charCodeAt(0)));
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'image/gif';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
  return null;
}

/**
 * Makes a small picture store of at most `maxEntries` entries and `maxBytes` bytes in all.
 * `set(key, im)` (im is `{ type, data }`) does not keep a picture larger than `maxBytes`; else it deletes the
 * oldest entries until the new one fits, then adds it. `get(key)` gives the kept picture or undefined.
 */
export function imageCache(maxEntries, maxBytes) {
  const map = new Map();
  let bytes = 0;
  const drop = (key) => { const old = map.get(key); if (old) { bytes -= old.data.length; map.delete(key); } };
  return {
    get: (key) => map.get(key),
    set(key, im) {
      const size = im.data.length;
      if (size > maxBytes) return;
      drop(key);
      while (map.size && (map.size >= maxEntries || bytes + size > maxBytes)) drop(map.keys().next().value);
      map.set(key, im);
      bytes += size;
    },
  };
}

/** The GitHub hosts that serve PR pictures, and their redirects. */
export const IMAGE_HOSTS = new Set(['github.com', 'private-user-images.githubusercontent.com',
  'user-images.githubusercontent.com', 'objects.githubusercontent.com']);
const S3_HOST_RE = /^github-production-user-asset-[a-z0-9]+\.s3\.amazonaws\.com$/;

/** Tells if `url` is an `https:` address with no user and no port on a GitHub picture host. */
export function imageHostOk(url) {
  const u = httpsUrl(String(url));
  return !!u && (IMAGE_HOSTS.has(u.hostname) || S3_HOST_RE.test(u.hostname));
}

/**
 * Downloads one picture from a GitHub picture host and gives `{ type, data }`, or null.
 * It follows at most 3 redirects itself, and checks each address with imageHostOk() before the request.
 * It reads at most `max` bytes, whatever `content-length` says, and keeps only bytes that imageType() knows.
 * `fetchImpl` is the global `fetch`; the tests give a fake.
 */
export async function readImage(url, fetchImpl = globalThis.fetch, max = PR_IMAGE_MAX) {
  let address = String(url);
  const cancel = (r) => { try { r && r.body && r.body.cancel && r.body.cancel().catch?.(() => {}); } catch {} };
  for (let hop = 0; hop < 4; hop++) {
    if (!imageHostOk(address)) return null;
    let r;
    try { r = await fetchImpl(address, { redirect: 'manual', signal: AbortSignal.timeout(20000) }); } catch { return null; }
    const loc = r.headers && r.headers.get && r.headers.get('location');
    if ([301, 302, 303, 307, 308].includes(r.status) && loc) {
      cancel(r);
      try { address = new URL(loc, address).href; } catch { return null; }
      continue;
    }
    if (!r.ok) { cancel(r); return null; }
    const len = +((r.headers && r.headers.get && r.headers.get('content-length')) || 0);
    if (len > max) { cancel(r); return null; }
    if (!r.body || !r.body.getReader) return null;
    const chunks = []; let total = 0;
    try {
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > max) { try { await reader.cancel(); } catch {} return null; }
        chunks.push(value);
      }
    } catch { return null; }
    const data = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const type = imageType(data);
    return type ? { type, data } : null;
  }
  return null;
}
