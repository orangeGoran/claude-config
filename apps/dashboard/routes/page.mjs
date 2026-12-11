import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageCss } from '../page/styles.mjs';
import { LEAD_SLUG, EVENTS_HEAD } from '../conductor.mjs';

/** The server context keys used by the page module. */
export const PAGE_NEEDS = ['chat', 'shipyard', 'QA_PORT'];

/** Makes the page assets and handler from the server context. */
export function pageRoutes(ctx) {
const { chat, shipyard, QA_PORT } = ctx;
// ---------- page ----------

// The browser page lives in page/: page.html is the shell, and the CSS files of styles.mjs are inlined into it at startup. page/js/main.js (the
// entry module) and the section modules of page/js/ are browser modules, read once at startup and served at /js/main.js
// and /js/<file>. The server fills in the values the page needs from it: the icon and the QA port in the shell, the
// boot id, the rings, the chat modes and the lead slug in main.js.
const UI_DIR = fileURLToPath(new URL('../page/', import.meta.url));
const uiFile = (f) => readFileSync(path.join(UI_DIR, f), 'utf8');
const fill = (s, mark, value) => s.split(mark).join(value); // split/join: no $-patterns as in String.replace
// The Shipyard icon (page/icon.svg, also the Mac app icon) as a data: URI, cut to its square: the 100 px margin of
// the macOS icon grid would only make the 16 px tab icon smaller.
const ICON_URI = 'data:image/svg+xml,' + encodeURIComponent(uiFile('icon.svg').replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'));
const PAGE = fill(fill(fill(uiFile('page.html'),
  '<!--@CSS-->', pageCss()),
  '{{QA_PORT}}', String(QA_PORT)),
  '{{ICON}}', ICON_URI);
const APP_JS = fill(fill(fill(fill(fill(uiFile('js/main.js'),
  '/*@CHAT_MODES*/[]', JSON.stringify(chat.CHAT_MODES)),
  "/*@BOOT*/''", JSON.stringify(shipyard.BOOT)),
  '/*@RINGS*/{}', JSON.stringify(shipyard.RINGS)),
  // the slug of lead chat slot 1 (conductor.mjs LEAD_SLUG): the page opens it for a button with no data-slot
  "/*@LEAD_SLUG*/'lead'", JSON.stringify(LEAD_SLUG)),
  // the start of an event message (conductor.mjs EVENTS_HEAD): the page colours those messages in a conductor chat
  "/*@EVENTS_HEAD*/'Events since '", JSON.stringify(EVENTS_HEAD));
// Read plain module names at the root and one folder level below page/js/.
const PAGE_MODULES = new Map(readdirSync(path.join(UI_DIR, 'js'), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  .flatMap((entry) => {
    if (entry.isFile() && entry.name !== 'main.js' && /^[a-z0-9-]+\.js$/.test(entry.name)) return [[entry.name, uiFile(path.join('js', entry.name))]];
    if (!entry.isDirectory() || !/^[a-z0-9-]+$/.test(entry.name)) return [];
    return readdirSync(path.join(UI_DIR, 'js', entry.name), { withFileTypes: true })
      .filter((file) => file.isFile() && /^[a-z0-9-]+\.js$/.test(file.name)).sort((a, b) => a.name.localeCompare(b.name))
      .map((file) => [entry.name + '/' + file.name, uiFile(path.join('js', entry.name, file.name))]);
  }));
/**
 * Sends the text of a page module with status 200. A browser runs a module script only with a JavaScript MIME type;
 * `no-cache` makes the browser ask again after each restart, so an old main.js never runs against a new server.
 */
const sendJs = (res, text) => {
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(text);
};

// the page: one handler for its three paths (it does not read the path)
const pageRoute = async ({ res }) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  return res.end(PAGE);
};

return { PAGE, APP_JS, PAGE_MODULES, sendJs, pageRoute };
}
