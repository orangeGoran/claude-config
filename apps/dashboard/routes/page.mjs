import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageCss } from '../page/styles.mjs';
import { fillIcons } from '../page/js/icons.js';
import { LEAD_SLUG, EVENTS_HEAD } from '../features/conductor/conductor.mjs';

/** The server context keys used by the page module. */
export const PAGE_NEEDS = ['chat', 'shipyard', 'QA_PORT'];

/** Reads valid JavaScript modules below a directory at any depth. */
export function readPageModules(dir) {
  const modules = new Map();
  function visit(folder, prefix = '') {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory() && /^[a-z0-9-]+$/.test(entry.name)) visit(path.join(folder, entry.name), prefix + entry.name + '/');
      else if (entry.isFile() && /^[a-z0-9-]+\.js$/.test(entry.name)) modules.set(prefix + entry.name, readFileSync(path.join(folder, entry.name), 'utf8'));
    }
  }
  visit(dir);
  return modules;
}

/** Makes the current and compatibility routes for page modules. */
export function pageModuleRoutes(modules, sendJs) {
  return [...modules].flatMap(([file, src]) => ['/page/js/', '/js/'].map((prefix) => ({ method: 'GET', path: prefix + file, handler: ({ res }) => sendJs(res, src) })));
}

/** Returns the names exported by a feature page source. */
export function featurePageExports(source) {
  const names = [];
  const exports = /\bexport\s+(?:(?:async\s+)?function\s*\*?\s*|class\s+)([$\w]+)|\bexport\s+(?:const|let|var)\s+|\bexport\s*\{([^}]*)\}/g;
  for (const match of source.matchAll(exports)) {
    if (match[1]) names.push(match[1]);
    else if (match[2] !== undefined) for (const item of match[2].split(',')) {
      const parts = item.trim().split(/\s+as\s+/);
      if (parts[0]) names.push(parts[1] || parts[0]);
    } else {
      const declaration = source.slice(match.index + match[0].length);
      let depth = 0, quote = '', escaped = false, part = '';
      for (let i = 0; i <= declaration.length; i++) {
        const ch = declaration[i];
        if (quote) {
          part += ch;
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'" || ch === '`') { quote = ch; part += ch; }
        else if ('([{'.includes(ch) && ch) { depth++; part += ch; }
        else if (')]}'.includes(ch) && ch) { depth--; part += ch; }
        else if (!depth && (ch === ',' || ch === ';' || ch === undefined || (ch === '\n' && part.trim() && !/[,=+*?:&|.\-]$/.test(part.trimEnd()) && !/^\s*,/.test(declaration.slice(i + 1))))) {
          const name = part.match(/^\s*([$\w]+)/);
          if (name) names.push(name[1]);
          part = '';
          if (ch !== ',') break;
        } else part += ch;
      }
    }
  }
  return names;
}

/** Returns duplicate export problems in feature page files. */
export function featurePageProblems(features, readFile) {
  const problems = [];
  for (const { name, page = [] } of features) {
    if (page.length < 2) continue;
    const seen = new Map();
    for (const file of page) {
      for (const key of new Set(featurePageExports(readFile(name, file)))) {
        for (const previous of seen.get(key) || []) problems.push(`${name}: duplicate export ${key} in ${previous} and ${file}`);
        seen.set(key, [...(seen.get(key) || []), file]);
      }
    }
  }
  return problems;
}

const readFeaturePage = (name, file) => readFileSync(new URL(`../features/${name}/${file}`, import.meta.url), 'utf8');

/** Builds the browser module for the listed feature page files. */
export function featurePagesModule(features) {
  const imports = [], entries = [];
  for (const { name, page = [] } of features) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const ids = [];
    for (const file of page) {
      if (typeof file !== 'string' || !/^[a-z0-9-]+\.js$/.test(file)) continue;
      const id = `feature${imports.length}`;
      imports.push(`import * as ${id} from '../../features/${name}/${file}';`);
      ids.push(id);
    }
    if (ids.length) entries.push({ name, ids });
  }
  return [...imports, `export const FEATURE_PAGES = { ${entries.map(({ name, ids }) => `${JSON.stringify(name)}: { ${ids.map((id) => '...' + id).join(', ')} }`).join(', ')} };`, ''].join('\n');
}

/** Makes routes for the JavaScript files listed by features. */
// The form of an old page module path below page/js/ that a feature entry names in oldPage (e.g. drawers/fleet.js).
export const OLD_PAGE_PATH = /^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.js$/;

export function featurePageRoutes(features, sendJs, dir = fileURLToPath(new URL('../features/', import.meta.url))) {
  return features.flatMap(({ name, page = [], oldPage = {} }) => {
    if (!/^[a-z0-9-]+$/.test(name)) return [];
    return page.filter((file) => typeof file === 'string' && /^[a-z0-9-]+\.js$/.test(file))
      .flatMap((file) => {
        const src = readFileSync(path.join(dir, name, file), 'utf8');
        const url = `/features/${name}/${file}`;
        const routes = [{ method: 'GET', path: url, handler: ({ res }) => sendJs(res, src) }];
        const old = oldPage[file];
        if (typeof old === 'string' && OLD_PAGE_PATH.test(old)) {
          const shim = `export * from '${url}';\n`;
          for (const prefix of ['/js/', '/page/js/']) routes.push({ method: 'GET', path: prefix + old, handler: ({ res }) => sendJs(res, shim) });
        }
        return routes;
      });
  });
}

/** Makes the page assets and handler from the server context. */
export function pageRoutes(ctx, features = []) {
const { chat, shipyard, QA_PORT } = ctx;
// ---------- page ----------

// The browser page lives in page/: page.html is the shell, and the CSS files of styles.mjs are inlined into it at startup. page/js/main.js (the
// entry module) and the section modules of page/js/ are browser modules, read once at startup and served at /page/js/main.js
// and /page/js/<file>. The server fills in the values the page needs from it: the icon, the QA port and the {{ico:<name>}} line icons (icons.js) in the shell, the
// boot id, the rings, the chat modes and the lead slug in main.js.
const UI_DIR = fileURLToPath(new URL('../page/', import.meta.url));
const uiFile = (f) => readFileSync(path.join(UI_DIR, f), 'utf8');
const fill = (s, mark, value) => s.split(mark).join(value); // split/join: no $-patterns as in String.replace
// The Shipyard icon (page/icon.svg, also the Mac app icon) as a data: URI, cut to its square: the 100 px margin of
// the macOS icon grid would only make the 16 px tab icon smaller.
const ICON_URI = 'data:image/svg+xml,' + encodeURIComponent(uiFile('icon.svg').replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'));
const PAGE = fillIcons(fill(fill(fill(uiFile('page.html'),
  '<!--@CSS-->', pageCss()),
  '{{QA_PORT}}', String(QA_PORT)),
  '{{ICON}}', ICON_URI));
const APP_JS = fill(fill(fill(fill(fill(uiFile('js/main.js'),
  '/*@CHAT_MODES*/[]', JSON.stringify(chat.CHAT_MODES)),
  "/*@BOOT*/''", JSON.stringify(shipyard.BOOT)),
  '/*@RINGS*/{}', JSON.stringify(shipyard.RINGS)),
  // the slug of lead chat slot 1 (conductor.mjs LEAD_SLUG): the page opens it for a button with no data-slot
  "/*@LEAD_SLUG*/'lead'", JSON.stringify(LEAD_SLUG)),
  // the start of an event message (conductor.mjs EVENTS_HEAD): the page colours those messages in a conductor chat
  "/*@EVENTS_HEAD*/'Events since '", JSON.stringify(EVENTS_HEAD));
// Read the page modules once at startup. The filled entry has its own route.
const PAGE_MODULES = readPageModules(path.join(UI_DIR, 'js'));
PAGE_MODULES.delete('main.js');
if (PAGE_MODULES.has('features.js')) throw new Error('page/js/features.js is reserved');
const featureProblems = featurePageProblems(features, readFeaturePage);
if (featureProblems.length) throw new Error(featureProblems.join('\n'));
const FEATURE_JS = featurePagesModule(features);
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

const shim = "import '/page/js/main.js';\n";
const routes = [
  ...['/app.js', '/js/main.js'].map((url) => ({ method: 'GET', path: url, handler: ({ res }) => sendJs(res, shim) })),
  { method: 'GET', path: '/page/js/main.js', handler: ({ res }) => sendJs(res, APP_JS) },
  { method: 'GET', path: '/page/js/features.js', handler: ({ res }) => sendJs(res, FEATURE_JS) },
  ...pageModuleRoutes(PAGE_MODULES, sendJs),
  ...featurePageRoutes(features, sendJs),
];
return { PAGE, APP_JS, PAGE_MODULES, sendJs, pageRoute, routes };
}
