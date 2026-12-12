import http from 'node:http';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync, realpathSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { OTHER, inlineHtml, findIssues, readMeta } from '../../../../scripts/artifact-copies.mjs';
import { olderVersions } from '../../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../../skills/browser-usability-test/scripts/qa-icon.mjs';

// Copy file: the download is written to a temp folder and that file is put on the macOS clipboard
// the way Finder's Copy does (a file URL), so pasting attaches it. Teams reads it on paste, so it stays
const COPY_DIR = path.join(os.tmpdir(), 'qa-copy-file');
const CLIPBOARD_FILE_JXA = `function run(argv) { ObjC.import('AppKit'); const pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents; if (!pb.writeObjects($([$.NSURL.fileURLWithPath(argv[0])]))) throw new Error('clipboard refused'); }`;
// Copy image: the PNG file as an image on the clipboard, so a paste in a chat (Telegram) attaches a picture
const CLIPBOARD_IMAGE_JXA = `function run(argv) { ObjC.import('AppKit'); const pb = $.NSPasteboard.generalPasteboard;
  const img = $.NSImage.alloc.initWithContentsOfFile(argv[0]);
  pb.clearContents; if (!img || !pb.writeObjects($([img]))) throw new Error('clipboard refused'); }`;
/**
 * Gives the bytes of the PNG in the base64 text `b64` (POST /api/clipboard-image), or null when it is not a string,
 * is larger than about 7 MB or does not start with the PNG signature.
 */
const pngBytes = (b64) => {
  if (typeof b64 !== 'string' || !b64 || b64.length > 1e7) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? buf : null;
};

export { COPY_DIR, CLIPBOARD_IMAGE_JXA, pngBytes };

/** Starts the local QA report server. */
export function startQaReports({ QA_PORT, QA_REPORTS, CLAUDE_TMP, safeName, crossSiteReason }) {
// Report pages of the browser-usability-test skill, read-only, so a chat link can open
// them: http://localhost:4898/<project>/<file>.html, and the list of all of them at /. A separate port is a separate
// origin: a report runs its own scripts, and the dashboard's crossSiteReason refuses
// its calls, while localStorage and the clipboard (localhost is secure) still work.
const htmlText = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
// QA_ICON (the skill's qa-icon.svg, a clipboard with a check mark) is the tab icon of the list, and /favicon.ico
// gives it to reports written before they had an icon of their own.
const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// every report page, grouped by project, the project with the newest report first
// every project's report pages and artifacts (single-file pages, see scripts/artifact-copies.mjs),
// the project with the newest page first. What the list shows comes from <title> and the
// qa:* meta tags in the first KB: a page can be MBs of embedded screenshots.
const qaPages = (project, folder) => {
  const dir = path.join(QA_REPORTS, project, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.html') && safeName(f) && !f.startsWith('.')).map((f) => {
    const file = path.join(dir, f), st = statSync(file), meta = readMeta(file);
    const remote = !!meta['remote-only'];
    return { file: f, path: file, title: meta.title ? htmlText(meta.title) : f, size: remote ? 0 : st.size,
      mtime: meta.updated ? Date.parse(meta.updated) : st.mtimeMs, day: !!meta.updated,
      href: remote ? null : `/${encodeURIComponent(project)}/${folder === 'reports' ? '' : 'artifacts/'}${encodeURIComponent(f)}`,
      // a downloaded Claude artifact: its claude.ai link; Docs, Slides and Design open only there
      url: meta.source, live: !!meta.live, guessed: meta['project-from'] === 'content',
      versions: olderVersions(file).length + 1,
      issues: (meta.issues || '').split(/\s+/).filter(Boolean) };
  }).sort((a, b) => b.mtime - a.mtime);
};
const qaReports = () => (existsSync(QA_REPORTS) ? readdirSync(QA_REPORTS) : [])
  .filter((p) => safeName(p) && !p.startsWith('.'))
  .map((project) => ({ project, rows: qaPages(project, 'reports'), arts: qaPages(project, 'artifacts') }))
  .filter((g) => g.rows.length || g.arts.length)
  .sort((a, b) => (a.project === OTHER) - (b.project === OTHER)
    || Math.max(...[...b.rows, ...b.arts].map((r) => r.mtime)) - Math.max(...[...a.rows, ...a.arts].map((r) => r.mtime)));
// HTML pages Claude wrote to a session scratchpad and never published. macOS empties
// /private/tmp now and then, so these can disappear.
const DRAFT_SKIP = new Set(['node_modules', 'artifact-files', '.git']);
const draftFile = (rel) => {
  try {
    // checked after .. and symlinks are resolved: only <project>/<session>/scratchpad/…/*.html
    const root = realpathSync(CLAUDE_TMP), f = realpathSync(path.resolve(root, decodeURIComponent(rel)));
    return /^[^/]+\/[^/]+\/scratchpad\/.+\.html$/.test(path.relative(root, f)) ? f : null;
  } catch { return null; }
};
const draftRows = () => {
  if (!CLAUDE_TMP || !existsSync(CLAUDE_TMP)) return [];
  const walk = (dir, depth) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith('.') || DRAFT_SKIP.has(d.name)) return [];
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return depth < 4 ? walk(p, depth + 1) : [];
    return d.name.endsWith('.html') ? [p] : [];
  });
  const rows = [];
  for (const proj of readdirSync(CLAUDE_TMP, { withFileTypes: true })) for (const sess of proj.isDirectory() ? readdirSync(path.join(CLAUDE_TMP, proj.name)) : []) {
    const sp = path.join(CLAUDE_TMP, proj.name, sess, 'scratchpad');
    if (!existsSync(sp)) continue;
    for (const f of walk(sp, 0)) {
      const st = statSync(f), rel = path.relative(CLAUDE_TMP, f);
      const text = st.size < 4194304 ? readFileSync(f, 'utf8') : '';
      const title = text.match(/<title>([^<]*)<\/title>/i)?.[1];
      rows.push({ title: title ? htmlText(title) : path.basename(f), file: `${proj.name.replace(/^-Users-[^-]+-(Workspace-)?/, '')} · ${path.relative(sp, f)}`,
        path: f, size: st.size, mtime: st.mtimeMs, href: `/drafts/${rel.split(path.sep).map(encodeURIComponent).join('/')}`,
        download: path.basename(f), issues: findIssues(text) });
    }
  }
  return rows.sort((a, b) => b.mtime - a.mtime);
};
const qaListPage = () => {
  const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  // "https://github.com/o/r/issues/435" → "r#435"
  const issueLabel = (i) => { const m = i.match(/github\.com\/[^/]+\/([^/]+)\/(?:issues|pull)\/(\d+)/); return m ? `${m[1]}#${m[2]}` : i; };
  const issueChip = (i) => (/^https?:/.test(i) ? `<a class="tk" href="${escH(i)}" target="_blank" rel="noopener">${escH(issueLabel(i))}</a>` : `<span class="tk">${escH(i)}</span>`);
  const row = (r) => {
    const search = [r.title, r.file, r.project, ...r.issues.map(issueLabel)].join(' ').toLowerCase();
    const open = r.href ? `<a href="${r.href}" target="_blank" rel="noopener">${escH(r.title)}</a>`
      : `<a href="${escH(r.url)}" target="_blank" rel="noopener">${escH(r.title)} ↗</a>`;
    const sub = [...r.issues.map(issueChip), r.file && `<span>${escH(r.file)}</span>`,
      r.versions > 1 && `<span class="tk">${r.versions} versions</span>`,
      r.url && r.href && `<a class="tk" href="${escH(r.url)}" target="_blank" rel="noopener">claude.ai ↗</a>`,
      r.live && '<span class="warn">saved data and comments work only on claude.ai</span>',
      !r.href && '<span>Docs, Slides or Design: opens on claude.ai only</span>',
      r.guessed && '<span>project guessed from the page text</span>'].filter(Boolean).join(' ');
    const dl = r.download || r.file;
    return `<tr data-search="${escH(search)}"><td>${open}<div class="file">${sub}</div></td><td>${r.day ? day(r.mtime) : when(r.mtime)}</td><td>${r.size ? size(r.size) : ''}</td>
<td><div class="act">${r.href ? `<a class="btn" href="${r.href}?download" download="${escH(dl)}" aria-label="Download ${escH(dl)}">Download</a><button class="btn" type="button" data-path="${escH(r.path)}" aria-label="Copy the path of ${escH(dl)}">Copy path</button><button class="btn" type="button" data-reveal="${r.href}" aria-label="Show ${escH(dl)} in Finder">Show in Finder</button>` : `<button class="btn" type="button" data-path="${escH(r.url)}" aria-label="Copy the link of ${escH(r.title)}">Copy link</button>`}</div></td></tr>`;
  };
  const section = (name, rows, note = '') => `<section><h2>${escH(name)} <span>${rows.length}</span></h2>${note}
<table><thead><tr><th>Page</th><th>Updated</th><th>Size</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map(row).join('\n')}
</tbody></table></section>`;
  const groups = qaReports(), drafts = draftRows();
  const artNote = `<p class="dim">Pages as single files, images included, in ${escH(QA_REPORTS)}/&lt;project&gt;/artifacts/. Claude artifacts downloaded from claude.ai link back there.</p>`;
  // one fold per project; which ones are closed is remembered in this browser (script below)
  const fold = (key, name, n, inner) => `<details class="proj" data-key="${escH(key)}" open><summary>${escH(name)} <span>${n} page${n === 1 ? '' : 's'}</span></summary>${inner}</details>`;
  const reports = groups.map(({ project, rows, arts }) => fold(project, project === OTHER ? 'Other' : project, rows.length + arts.length, [
    rows.length && section('Reports', rows),
    arts.length && section('Artifacts', arts.map((r) => ({ ...r, project })), artNote),
  ].filter(Boolean).join('\n'))).join('\n')
    || `<p class="dim">No reports yet. The browser-usability-test skill writes them to ${escH(QA_REPORTS)}/&lt;project&gt;/reports/.</p>`;
  const body = `${reports}
${drafts.length ? fold('drafts', 'Unpublished drafts', drafts.length, section('Drafts', drafts, `<p class="dim">HTML that Claude wrote to a session scratchpad in ${escH(CLAUDE_TMP)}. macOS empties that folder now and then. Download gives one file with the images inside; Copy path gives the raw file.</p>`)) : ''}
<p class="dim" id="none" hidden>Nothing matches.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QA reports</title><link rel="icon" href="${QA_ICON_URI}"><style>
:root { --bg:#f4f5f8; --panel:#fff; --line:#d9dde6; --fg:#1d2433; --dim:#5f6b81; --link:#1d4ed8; color-scheme:light; }
@media (prefers-color-scheme: dark) { :root { --bg:#292e39; --panel:#2e3440; --line:#434c5e; --fg:#eceff4; --dim:#a3abbd; --link:#88c0d0; color-scheme:dark; } }
body { margin:0; background:var(--bg); color:var(--fg); font:14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; }
main { max-width:1100px; margin:0 auto; padding:28px 16px 64px; }
h1 { font-size:20px; margin:0 0 4px; } .dim, h2 span, .file, th { color:var(--dim); }
h2 { font-size:16px; margin:28px 0 8px; } h2 span { font-weight:400; font-size:13px; }
table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:8px; overflow:hidden; }
th, td { text-align:left; vertical-align:top; padding:9px 12px; border-bottom:1px solid var(--line); }
th { font-size:12px; font-weight:500; } tr:last-child td { border-bottom:0; }
td:nth-child(n+2) { white-space:nowrap; } a { color:var(--link); text-decoration:none; font-weight:500; } a:hover { text-decoration:underline; }
.file { font:12px ui-monospace, Menlo, monospace; overflow-wrap:anywhere; }
.act { display:flex; gap:6px; justify-content:flex-end; }
.btn { font:inherit; font-size:12.5px; font-weight:400; color:var(--fg); background:var(--bg); border:1px solid var(--line); border-radius:6px; padding:4px 10px; cursor:pointer; white-space:nowrap; }
.btn:hover { border-color:var(--link); text-decoration:none; } .btn:focus-visible, a:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
.tk { font:12px ui-monospace, Menlo, monospace; margin-right:8px; } .warn { color:#d08770; }
.search { width:100%; box-sizing:border-box; font:inherit; padding:8px 12px; border:1px solid var(--line); border-radius:8px; background:var(--panel); color:var(--fg); margin:14px 0 0; }
.proj { margin-top:22px; } .proj > summary { font-size:17px; font-weight:600; cursor:pointer; padding:4px 0; }
.proj > summary span { color:var(--dim); font-weight:400; font-size:13px; } .proj > summary:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
.proj h2 { margin-top:12px; } .folds { display:flex; gap:6px; margin-top:10px; }
.sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); }
@media (max-width:600px) { th:nth-child(3), td:nth-child(3) { display:none; } .act { flex-direction:column; } th, td { padding:9px 8px; } td:nth-child(2) { white-space:normal; } }
</style></head><body><main><h1>QA reports</h1>
<p class="dim">Report pages of the browser-usability-test skill, newest first. Saved in ${escH(QA_REPORTS)}.</p>
<input class="search" type="search" placeholder="Search by ticket number or title, e.g. 435" aria-label="Search by ticket number or title" autofocus>
<div class="folds"><button class="btn" type="button" id="fold-all">Collapse all</button><button class="btn" type="button" id="open-all">Expand all</button></div>
${body}
<p class="dim">Download saves the file to your Downloads folder, ready to drag into a chat or an issue. Copy path copies where it is saved, for a file picker (⌘⇧G) or Finder (Go → Go to Folder). Show in Finder opens its folder with the file selected.</p></main>
<script>
const q = document.querySelector('.search');
const folds = document.querySelectorAll('details.proj');
let closed = new Set();
try { closed = new Set(JSON.parse(localStorage.getItem('qa-closed') || '[]')); } catch {}
const saveFolds = () => { try { localStorage.setItem('qa-closed', JSON.stringify([...closed])); } catch {} };
folds.forEach((d) => {
  if (closed.has(d.dataset.key)) d.open = false;
  d.addEventListener('toggle', () => { if (q.value.trim()) return; d.open ? closed.delete(d.dataset.key) : closed.add(d.dataset.key); saveFolds(); });
});
const setAll = (open) => { folds.forEach((d) => { d.open = open; open ? closed.delete(d.dataset.key) : closed.add(d.dataset.key); }); saveFolds(); };
document.getElementById('fold-all').addEventListener('click', () => setAll(false));
document.getElementById('open-all').addEventListener('click', () => setAll(true));
q.addEventListener('input', () => {
  const words = q.value.toLowerCase().replace(/#/g, ' ').split(/\\s+/).filter(Boolean);
  let any = false;
  document.querySelectorAll('section').forEach((s) => {
    let n = 0;
    s.querySelectorAll('tbody tr').forEach((tr) => { const hit = words.every((w) => tr.dataset.search.includes(w)); tr.hidden = !hit; n += hit; });
    s.hidden = !n; any ||= n > 0;
  });
  // while searching, show every project with a hit opened; after, back to the saved folds
  folds.forEach((d) => {
    d.hidden = !!words.length && !d.querySelector('section:not([hidden])');
    d.open = words.length ? true : !closed.has(d.dataset.key);
  });
  document.getElementById('none').hidden = any || !words.length;
});
document.querySelectorAll('[data-path]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.path); b.textContent = 'Copied'; }
  catch { window.prompt('Copy the path:', b.dataset.path); }
  setTimeout(() => { b.textContent = label; }, 1500);
}));
document.querySelectorAll('[data-reveal]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.textContent;
  const r = await fetch('/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: b.dataset.reveal }) }).catch(() => null);
  b.textContent = r && r.ok ? 'Opened' : 'Not found';
  setTimeout(() => { b.textContent = label; }, 1500);
}));
</script></body></html>`;
};
// a bar at the top right of every page served here: Copy HTML, Copy file, Download, and a version menu
// on a page with older versions (scripts/page-versions.mjs). ?download gives the file as saved, without
// the bar; Copy HTML puts that same file on the clipboard as text (for a Claude chat), Copy file puts
// the file itself there (POST /copy-file), so Cmd+V attaches it in a chat that limits pasted text (Teams)
const QA_BAR_ITEM = 'all:initial;display:block;box-sizing:border-box;font:500 12.5px system-ui,-apple-system,sans-serif;color:#eceff4;background:rgb(46,52,64);border:1px solid #4c566a;border-radius:6px;padding:5px 11px;cursor:pointer;white-space:nowrap';
const QA_BAR_STYLE = `<style>#qa-bar{all:initial;position:fixed;top:10px;right:10px;z-index:2147483647;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;max-width:calc(100vw - 20px)}
#qa-dl,#qa-cp,#qa-cf,#qa-old,#qa-ver>summary,#qa-ver a{${QA_BAR_ITEM}}#qa-dl,#qa-cp,#qa-cf,#qa-ver>summary{opacity:.75}
#qa-old{background:#b35c00;color:#fff;border-color:#b35c00;text-decoration:underline}
#qa-ver{all:initial;display:block;position:relative;z-index:1}#qa-ver>div{all:initial;display:block;position:absolute;top:calc(100% + 4px);right:0;max-height:60vh;overflow:auto}
#qa-ver a{border-radius:0;margin-top:-1px}#qa-ver a[aria-current]{background:#434c5e;font-weight:700}
#qa-dl:hover,#qa-dl:focus-visible,#qa-cp:hover,#qa-cp:focus-visible,#qa-cf:hover,#qa-cf:focus-visible,#qa-ver>summary:hover,#qa-ver>summary:focus-visible,#qa-ver[open]>summary{opacity:1}
#qa-dl:hover,#qa-dl:focus-visible,#qa-cp:hover,#qa-cp:focus-visible,#qa-cf:hover,#qa-cf:focus-visible,#qa-old:focus-visible,#qa-ver>summary:focus-visible,#qa-ver a:hover,#qa-ver a:focus-visible{outline:2px solid #88c0d0;outline-offset:-2px}@media print{#qa-bar{display:none}}</style>`;
// versions: [{ n, mtime, latest, href, current }], newest first; one entry means no menu
const qaBar = (versions) => {
  const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const current = versions.find((v) => v.current), latest = versions[0];
  const old = current && !current.latest;
  const menu = versions.length > 1 ? `<details id="qa-ver"><summary aria-label="Versions of this page">v${current.n}${current.latest ? ' (latest)' : ''} ▾</summary><div>
${versions.map((v) => `<a href="${escH(v.href)}"${v.current ? ' aria-current="page"' : ''}>v${v.n}${v.latest ? ' (latest)' : ''} · ${escH(when(v.mtime))}</a>`).join('\n')}</div></details>` : '';
  return `${QA_BAR_STYLE}<div id="qa-bar">${old ? `<a id="qa-old" href="${escH(latest.href)}">Old version from ${escH(when(current.mtime))}. Go to latest</a>` : ''}${menu}
<button id="qa-cp" type="button" title="Copy this page's HTML as text, to paste into a Claude chat">⧉ Copy HTML</button>
<button id="qa-cf" type="button" title="Copy this page as a file, to paste as an attachment (Teams, Slack, email)">📎 Copy file</button>
<a id="qa-dl" href="?${old ? `v=${current.n}&amp;` : ''}download" download title="Download this page as one HTML file">⬇ Download</a></div>
<script>(() => {
  const b = document.getElementById('qa-cp'), f = document.getElementById('qa-cf'), src = document.getElementById('qa-dl').href;
  [b, f].forEach((el) => { el.dataset.label = el.textContent; });
  const show = (t, el = b) => { el.textContent = t; setTimeout(() => { el.textContent = el.dataset.label; }, 1500); };
  f.addEventListener('click', async () => {
    const r = await fetch('/copy-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: src }) }).catch(() => null);
    show(r && r.ok ? 'Copied, paste with ⌘V' : 'Copy failed', f);
  });
  b.addEventListener('click', async () => {
    const text = () => fetch(src, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
    try {
      // a ClipboardItem holding a promise keeps the click's permission while the file loads (Safari needs this)
      if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text().then((t) => new Blob([t], { type: 'text/plain' })) })]);
      else await navigator.clipboard.writeText(await text());
      show('Copied');
    } catch { show('Copy failed'); }
  });
})();</script>`;
};
const sendPage = (req, res, html, name, versions = []) => {
  const dl = new URL(req.url, 'http://x').searchParams.has('download');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    ...(dl && { 'Content-Disposition': `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, '_')}"` }) });
  if (dl) return res.end(html);
  const s = String(html), at = s.lastIndexOf('</body>'), bar = qaBar(versions);
  res.end(at < 0 ? s + bar : s.slice(0, at) + bar + s.slice(at));
};
// what ?download gives for a page link (with ?v=<n>, that older version): { html, name } or null
const pageDownload = (pathname, v) => {
  const pg = qaPageFile(pathname);
  if (!pg || !existsSync(pg.file)) return null;
  // a draft's images sit next to it: packed in, so a download is one file
  if (pg.kind === 'draft') return { html: inlineHtml(readFileSync(pg.file, 'utf8'), path.dirname(pg.file), { page: pg.file }), name: path.basename(pg.file) };
  if (!v) return { html: readFileSync(pg.file), name: pg.name };
  const old = olderVersions(pg.file).find((o) => String(o.n) === v);
  return old ? { html: readFileSync(old.path), name: pg.name.replace(/\.html$/, `-v${old.n}.html`) } : null;
};
// a saved page, or with ?v=<n> one of its older versions, downloaded as <name>-v<n>.html
const sendSaved = (req, res, file, name) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  const older = olderVersions(file), v = searchParams.get('v');
  const old = v && older.find((o) => String(o.n) === v);
  if (v && !old) { res.writeHead(404); return res.end('version not found'); }
  const versions = [...older.map((o) => ({ n: o.n, mtime: o.mtime, href: `${pathname}?v=${o.n}`, current: o === old })),
    { n: (older.at(-1)?.n || 0) + 1, mtime: statSync(file).mtimeMs, href: pathname, current: !old, latest: true }].reverse();
  sendPage(req, res, readFileSync(old ? old.path : file), old ? name.replace(/\.html$/, `-v${old.n}.html`) : name, versions);
};
// the file behind a page link of the list: an artifact, a scratchpad draft or a report
const qaPageFile = (pathname) => {
  const art = pathname.match(/^\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/artifacts\/([A-Za-z0-9_-][A-Za-z0-9._-]*\.html)$/);
  if (art) return { kind: 'artifact', file: path.join(QA_REPORTS, art[1], 'artifacts', art[2]), name: art[2] };
  const draft = pathname.startsWith('/drafts/') && draftFile(pathname.slice(8));
  if (draft) return { kind: 'draft', file: draft };
  const m = pathname.match(/^\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/([A-Za-z0-9_-][A-Za-z0-9._-]*\.html)$/);
  return m ? { kind: 'report', file: path.join(QA_REPORTS, m[1], 'reports', m[2]), name: m[2] } : null;
};
const reportServer = http.createServer((req, res) => {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  // a rebound public name must not read the reports (they hold test data)
  if (!['localhost', '127.0.0.1'].includes(host)) { res.writeHead(403); return res.end('local access only'); }
  const pathname = new URL(req.url, 'http://x').pathname;
  if (pathname === '/favicon.ico' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
    return res.end(QA_ICON);
  }
  if (pathname === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(qaListPage());
  }
  // Show in Finder: only for a page this server lists, and only from its own list page
  if (pathname === '/reveal' && req.method === 'POST') {
    const why = crossSiteReason(req);
    if (why) { res.writeHead(403); return res.end(why); }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    return req.on('end', () => {
      let href = '';
      try { href = new URL(JSON.parse(body).href, 'http://x').pathname; } catch {}
      const pg = qaPageFile(href);
      if (!pg || !existsSync(pg.file)) { res.writeHead(404); return res.end('page not found'); }
      execFile('open', ['-R', pg.file], (err) => { res.writeHead(err ? 500 : 204); res.end(); });
    });
  }
  // Copy file: from a page's own bar, for a page this server lists
  if (pathname === '/copy-file' && req.method === 'POST') {
    const why = crossSiteReason(req);
    if (why) { res.writeHead(403); return res.end(why); }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    return req.on('end', () => {
      let dl = null;
      try { const u = new URL(JSON.parse(body).href, 'http://x'); dl = pageDownload(u.pathname, u.searchParams.get('v')); } catch {}
      if (!dl) { res.writeHead(404); return res.end('page not found'); }
      const file = path.join(COPY_DIR, dl.name.replace(/[^A-Za-z0-9._-]/g, '_'));
      try { mkdirSync(COPY_DIR, { recursive: true }); writeFileSync(file, dl.html); }
      catch { res.writeHead(500); return res.end('could not write the file'); }
      execFile('osascript', ['-l', 'JavaScript', '-e', CLIPBOARD_FILE_JXA, file], (err) => { res.writeHead(err ? 500 : 204); res.end(); });
    });
  }
  const pg = req.method === 'GET' && qaPageFile(pathname);
  if (!pg || !existsSync(pg.file)) { res.writeHead(404); return res.end('page not found'); }
  if (pg.kind === 'draft')
    // a draft's images sit next to it: packed in, so a download is one file
    return sendPage(req, res, inlineHtml(readFileSync(pg.file, 'utf8'), path.dirname(pg.file), { page: pg.file }), path.basename(pg.file));
  sendSaved(req, res, pg.file, pg.name);
});
reportServer.on('error', (e) => console.error(`QA reports server on port ${QA_PORT}: ${e.code || e}`));
reportServer.listen(QA_PORT, '127.0.0.1');
return reportServer;
}
