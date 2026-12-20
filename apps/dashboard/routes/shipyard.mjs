import { readFileSync, statSync, openSync, fstatSync, readSync, closeSync, mkdirSync, renameSync, linkSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { shellHash, appDest, LINK_SCHEME } from '../../plans-mac/build.mjs';

/** The server context keys used by Shipyard and VS Code routes. */
export const SHIPYARD_NEEDS = ['canNotify', 'WATCH_MS', 'CENTRAL', 'DASH_REPO', 'ENV', 'pidGone', 'psCommand', 'redact', 'json', 'planPost', 'openFolderInVsCode', 'openInVsCode'];

/** Makes the Shipyard functions and routes from the server context. */
export function shipyardRoutes(ctx) {
  const { canNotify, WATCH_MS, CENTRAL, DASH_REPO, ENV, psCommand, redact, json, planPost } = ctx;
  // ---------- Shipyard: the boot id, the source hash and Build and install ----------

  // the boot id of this server start: the page carries it (PAGE_BOOT), and Shipyard reloads the page when it differs
  const BOOT = process.pid + '-' + Date.now();
  // the events this server rings on the Mac, so the page skips its own notification of them (serverRings in main.js);
  // found on the first read, because canNotify comes from the watcher feature, which the server builds later
  let rings;
  const ringsNow = () => {
    if (!rings) { const asks = canNotify(); rings = { asks, runs: asks && WATCH_MS > 0 }; }
    return rings;
  };
  // the files of the one Shipyard build: its start, its output, its exit code and its lock (the build's shell holds it)
  const APP_BUILD = {
    json: path.join(CENTRAL, 'app-build.json'),
    log: path.join(CENTRAL, 'app-build.log'),
    exit: path.join(CENTRAL, 'app-build.exit'),
    lock: path.join(CENTRAL, 'app-build.lock'),
  };
  // the name the build's shell has in ps (argv0), so a reused PID is not taken for a build
  const APP_BUILD_NAME = 'app-build';
  const APP_BUILD_EMPTY_MS = 60000;

  /**
   * Reads the build lock. Gives { exists, live, pid, text, mtimeMs }. The lock is not live when its PID is gone,
   * when ps names another program for that PID (a reused PID), or when it is empty and older than 60 s (the shell
   * never started). A ps call that fails says nothing: the lock stays live.
   */
  const appBuildLock = () => {
    let text, mtimeMs;
    try { text = readFileSync(APP_BUILD.lock, 'utf8').trim(); mtimeMs = statSync(APP_BUILD.lock).mtimeMs; }
    catch { return { exists: false, live: false, pid: null, text: null, mtimeMs: null }; }
    const pid = /^\d+$/.test(text) ? Number(text) : null;
    let live;
    if (!pid) live = Date.now() - mtimeMs <= APP_BUILD_EMPTY_MS;
    else if (ctx.pidGone(pid)) live = false;
    else {
      const cmd = psCommand(pid);
      live = cmd == null || cmd.startsWith(APP_BUILD_NAME);
    }
    return { exists: true, live, pid, text, mtimeMs };
  };

  // the end of the build log that GET /api/app reads: enough for the 4000 characters it gives, also after redact()
  const APP_BUILD_LOG_TAIL = 64 * 1024;
  /** Gives the last 64 KB of the build log as text (the whole log when it is smaller), or '' when it cannot be read. */
  const appBuildLogTail = () => {
    let fd = null;
    try {
      fd = openSync(APP_BUILD.log, 'r');
      const size = fstatSync(fd).size, len = Math.min(size, APP_BUILD_LOG_TAIL);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const text = buf.toString('utf8');
      // a cut log starts in the middle of a line: drop that part line
      return len < size ? text.slice(text.indexOf('\n') + 1) : text;
    } catch { return ''; } finally { if (fd != null) try { closeSync(fd); } catch {} }
  };

  /**
   * Gives the state of the last Shipyard build: null with no app-build.json and no lock; else { state, startedAt,
   * endedAt, hash, output }. `state` is running while a live lock exists, else done (exit code 0) or failed (another
   * code, or no exit file: "The build stopped."). `output` is the log, redact() on each line, its last 4000 characters.
   */
  const appBuildInfo = () => {
    const lock = appBuildLock();
    let j = null;
    try { j = JSON.parse(readFileSync(APP_BUILD.json, 'utf8')); } catch {}
    if (!j || typeof j !== 'object') j = null;
    if (!j && !lock.exists) return null;
    let output = appBuildLogTail().split('\n').map((l) => redact(l)).join('\n').slice(-4000);
    let state, endedAt = null;
    if (lock.live) state = 'running';
    else {
      let code = null;
      try {
        const raw = readFileSync(APP_BUILD.exit, 'utf8').trim();
        code = raw === '' ? null : Number(raw);
        endedAt = new Date(statSync(APP_BUILD.exit).mtimeMs).toISOString();
      } catch {}
      if (code === 0) state = 'done';
      else {
        state = 'failed';
        if (code == null) output = (output ? output.replace(/\n?$/, '\n') : '') + 'The build stopped.';
      }
    }
    return { state, startedAt: j && typeof j.startedAt === 'string' ? j.startedAt : null, endedAt,
      hash: j && typeof j.hash === 'string' ? j.hash : null, output };
  };

  /** Gives what Shipyard reads at GET /api/app: the boot id, the hash of the shell source on disk, and the last build. */
  const appState = () => ({ boot: BOOT, shellHash: shellHash(path.join(DASH_REPO, 'apps', 'plans-mac')), build: appBuildInfo() });

  /**
   * Moves a build lock that appBuildLock() judged stale (`old`: its text and mtime) away, as takeLock() does: only one
   * server can rename it; when the moved file is not the one judged stale (another server put a new lock in place in
   * between), it goes back. Gives true when the stale lock is gone, false when the caller must refuse ("busy").
   */
  const moveStaleBuildLock = (old) => {
    const moved = APP_BUILD.lock + '.stale.' + process.pid;
    // the others get ENOENT and stop
    try { renameSync(APP_BUILD.lock, moved); } catch { return false; }
    let text = null, mtimeMs = null;
    try { text = readFileSync(moved, 'utf8').trim(); mtimeMs = statSync(moved).mtimeMs; } catch {}
    if (text !== old.text || mtimeMs !== old.mtimeMs) {
      // a new lock: put it back (linkSync fails when an even newer lock is there; the moved copy goes then)
      try { linkSync(moved, APP_BUILD.lock); } catch {}
      try { unlinkSync(moved); } catch {}
      return false;
    }
    try { unlinkSync(moved); } catch {}
    return true;
  };

  /**
   * Starts one Shipyard build (`npm run build-app`, or the DASH_BUILD_APP program) detached, as a generic launcher
   * run starts. The lock app-build.lock is taken with an exclusive create first; the build's shell writes its PID
   * into it, and its EXIT trap writes the exit code and removes the lock, so the build holds the lock, also across
   * a server restart. A stale lock is moved away as takeLock() does. Gives { ok: true } or { ok: false, output }.
   * The server never stops the build.
   */
  const appBuildStart = () => {
    if (process.platform !== 'darwin' && !process.env.DASH_BUILD_APP) return { ok: false, output: 'Shipyard builds only on macOS.' };
    const busy = { ok: false, output: 'A build is already running.' };
    mkdirSync(CENTRAL, { recursive: true });
    const old = appBuildLock();
    if (old.exists && old.live) return busy;
    if (old.exists && !moveStaleBuildLock(old)) return busy;
    try { closeSync(openSync(APP_BUILD.lock, 'wx')); }
    catch (e) { return e.code === 'EEXIST' ? busy : { ok: false, output: 'The build could not start: ' + e.message }; }
    const dropLock = () => { try { unlinkSync(APP_BUILD.lock); } catch {} };
    let fd = null;
    try {
      try { unlinkSync(APP_BUILD.exit); } catch {}
      writeFileSync(APP_BUILD.json, JSON.stringify({ startedAt: new Date().toISOString(), hash: shellHash(path.join(DASH_REPO, 'apps', 'plans-mac')) }));
      fd = openSync(APP_BUILD.log, 'w');
      const cmd = process.env.DASH_BUILD_APP ? [process.env.DASH_BUILD_APP] : [process.execPath, path.join(DASH_REPO, 'apps', 'plans-mac', 'build.mjs')];
      // the values go as "$@", never into the script text; the shell's own PID is the lock's text
      const script = 'printf %s "$$" > "$DASH_BUILD_LOCK"\ntrap \'printf %s $? > "$DASH_EXIT_FILE"; rm -f "$DASH_BUILD_LOCK"\' EXIT\n"$@"';
      const child = spawn('bash', ['-lc', script, APP_BUILD_NAME, ...cmd], {
        env: { ...ENV, DASH_EXIT_FILE: APP_BUILD.exit, DASH_BUILD_LOCK: APP_BUILD.lock }, argv0: APP_BUILD_NAME,
        cwd: DASH_REPO, detached: true, stdio: ['ignore', fd, fd],
      });
      child.on('error', (e) => { console.error('Shipyard build: ' + e.message); dropLock(); });
      if (!child.pid) { dropLock(); return { ok: false, output: 'The build could not start.' }; }
      child.unref();
    } catch (e) {
      dropLock();
      return { ok: false, output: 'The build could not start: ' + e.message };
    } finally {
      // the child holds its own copy; a spawn that throws must not leak it
      if (fd != null) try { closeSync(fd); } catch {}
    }
    return { ok: true };
  };

  // ---------- the /open page: a link that opens Shipyard when this Mac has it ----------

  /** True when the installed Shipyard (DASH_APP_PATH, else ~/Applications/Shipyard.app) registers the shipyard:// link type. */
  const appTakesLinks = () => {
    try { return readFileSync(path.join(ENV.DASH_APP_PATH || appDest(), 'Contents', 'Info.plist'), 'utf8').includes('<string>' + LINK_SCHEME + '</string>'); }
    catch { return false; }
  };

  /**
   * Answers GET /open?<query> (the Open link of a Telegram card). A Mac browser, on a Mac where Shipyard takes
   * shipyard:// links, gets a short page that sends shipyard://open/?<query>, so the app shows the page; that page also
   * has a link that opens the dashboard page in the browser. Any other browser (a phone, a Mac with no app) goes to
   * /?<query> at once (302).
   */
  const openPage = ({ req, res, url }) => {
    const page = '/' + url.search;
    if (!/Macintosh/.test(req.headers['user-agent'] || '') || !appTakesLinks()) {
      res.writeHead(302, { Location: page, 'Cache-Control': 'no-store' });
      return res.end();
    }
    const link = LINK_SCHEME + '://open/' + url.search;
    const attr = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
      + '<title>Shipyard</title><body style="font:15px -apple-system,sans-serif;margin:3em;color:#444">'
      + '<p>Opened in Shipyard. You can close this tab.</p>'
      + '<p><a href="' + attr(page) + '">Open it here instead</a></p>'
      + '<script>location.href = ' + JSON.stringify(link).replaceAll('<', '\\u003c') + ';</script>');
  };

  const routes = [
  { method: 'GET', path: '/api/app', handler: async ({ res }) => json(res, 200, appState()) },
  // Build and install in Shipyard's update bar: one build at a time, also across a restart
  { method: 'POST', path: '/api/app/build', handler: async ({ res }) => json(res, 200, appBuildStart()) },

  // the Code button in the page header: this dashboard's own repo
  { method: 'POST', path: '/api/vscode-dash', handler: async ({ res }) => json(res, 200, { ok: true, target: ctx.openFolderInVsCode(DASH_REPO) }) },

  // the VS Code button on a project header: the main checkout, not a plan's worktree
  { method: 'POST', path: '/api/vscode-project', handler: async ({ res, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, { ok: true, target: ctx.openInVsCode(proj) });
  } },

  { method: 'POST', path: '/api/vscode', handler: planPost(async ({ res, b, proj }) => json(res, 200, { ok: true, target: ctx.openInVsCode(proj, b.slug) })) },

  // the Open link of a Telegram card: Shipyard when this Mac has it, else the dashboard page
  { method: 'GET', path: '/open', handler: async (args) => openPage(args) },
  ];
  return { routes, BOOT, get RINGS() { return ringsNow(); } };
}
