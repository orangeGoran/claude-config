// page.mjs — the local web page of a test worker: a read-only HTTP server that shows the running jobs (the status text
// of each job, the no-output warning) and the last lines of the worker log.
//
// worker.mjs main() starts it with startWorkerPage() on the --page-bind address (127.0.0.1 by default, or ::1 or a
// Tailscale address of this computer) and the --page-port port (PAGE_PORT by default). The page reads GET /status.json
// every 2 s. The server answers only GET / and GET /status.json, checks the Host header (DNS rebinding) and refuses
// cross-site requests. No path of the worker home leaves the page (pageLine()).
// Guide: docs/plans-dashboard.md, "The worker page".
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

/** The default port of the worker page: 4896 (next to the worker port 4897 and the dashboard 4899). */
export const PAGE_PORT = 4896;

/** The time (ms) between two reads of /status.json by the page script. */
const REFRESH_MS = 2000;

/** Gives true for an address of the Tailscale ranges 100.64.0.0/10 and fd7a:115c:a1e0::/48. */
function tailscaleAddress(a) {
  const s = String(a || '').toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) return Number(v4[1]) === 100 && Number(v4[2]) >= 64 && Number(v4[2]) <= 127 && v4.slice(1).every((n) => Number(n) <= 255);
  return s.startsWith('fd7a:115c:a1e0:');
}

/**
 * Gives true when `bind` may carry the worker page: a loopback address (`127.0.0.1`, `::1`), or a Tailscale address
 * that a local network interface has (`nets()` gives the shape of `os.networkInterfaces()`).
 * A copy of bindOk() and tailscaleAddress() of apps/dashboard/features/test-workers/routes.mjs (the test worker does
 * not import a dashboard feature). Example: `0.0.0.0`, `::`, `192.168.1.10` and `127.0.0.2` give false.
 */
export function pageBindOk(bind, nets = os.networkInterfaces) {
  if (bind === '127.0.0.1' || bind === '::1') return true;
  if (!tailscaleAddress(bind)) return false;
  const want = String(bind).toLowerCase();
  return Object.values(nets() || {}).flat().some((n) => String(n?.address || '').toLowerCase() === want);
}

/** Gives `<address>:<port>`, with the address in brackets when it is IPv6. */
const hostText = (address, port) => (String(address).includes(':') ? `[${address}]:${port}` : `${address}:${port}`);

/**
 * Gives the URL of the worker page on `bind`:`port`, with an IPv6 bind in brackets (the `page on` line of worker.mjs).
 * Example: `('::1', 4896)` → `http://[::1]:4896/`; `('127.0.0.1', 4896)` → `http://127.0.0.1:4896/`.
 */
export const pageUrl = (bind, port) => `http://${hostText(bind, port)}/`;

/**
 * Checks the headers of one page request for the server on `bind`:`port` (`port` is the real listening port).
 * Gives null when the request is fine, else `[421, 'unknown host']` or `[403, 'cross-site request']`.
 * The Host must be `<bind>:<port>` (`[<bind>]:<port>` for IPv6), or, for a loopback bind, `localhost:<port>`,
 * `127.0.0.1:<port>` or `[::1]:<port>` (this blocks DNS rebinding); on port 80 the same hosts with no port are fine
 * too (a browser leaves out the default port). A `Sec-Fetch-Site` other than `same-origin` or
 * `none`, or an `Origin` whose host is not the Host, is a cross-site request (as crossSiteReason() of the dashboard).
 * Example: Host `127.0.0.1:4896` for bind 127.0.0.1 and port 4896 → null; Host `evil.example:4896` → 421.
 */
export function requestOk(headers, bind, port) {
  const host = String(headers?.host || '').toLowerCase();
  const addrs = [String(bind).toLowerCase()];
  if (bind === '127.0.0.1' || bind === '::1') addrs.push('localhost', '127.0.0.1', '::1');
  const allowed = new Set(addrs.map((a) => hostText(a, port)));
  // port 80 is the HTTP default: a browser sends the Host (and the Origin) with no port
  if (Number(port) === 80) for (const a of addrs) allowed.add(a.includes(':') ? `[${a}]` : a);
  if (!allowed.has(host)) return [421, 'unknown host'];
  const site = headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return [403, 'cross-site request'];
  const origin = headers.origin;
  if (origin !== undefined) {
    let oh = null;
    try { oh = new URL(origin).host.toLowerCase(); } catch { /* "null" or a bad origin */ }
    if (oh !== host) return [403, 'cross-site request'];
  }
  return null;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Gives `line` with no path of the worker home and no other absolute path: each of `homes` (the home as given and its
 * real path) becomes `<home>`, then each other word that starts with `/` and has a second `/` (at the line start or
 * after a space, a quote, `(`, `[` or `=`; up to a space, `,`, `·`, a quote, `)` or `]`) becomes its last part.
 * Example: `… now /Users/ana/private/x.test.mjs · last output 4 s ago` → `… now x.test.mjs · last output 4 s ago`.
 */
export function pageLine(line, homes = []) {
  let s = String(line ?? '');
  const list = [...new Set((homes || []).filter(Boolean).map(String))].sort((a, b) => b.length - a.length);
  for (const h of list) s = s.replace(new RegExp(`${escRe(h)}(?=$|[/\\s,·;:)'"])`, 'g'), '<home>');
  return s.replace(/(^|[\s'"(=[])(\/[^\s,·'")\]]*\/[^\s,·'")\]]*)/g, (_, pre, p) => `${pre}${path.posix.basename(p) || p}`);
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Gives the HTML text of the worker page of the worker `name`: inline CSS and script, no CDN. The script reads
 * `/status.json` every 2 s and draws with textContent and createElement only: one row per job (red when it warns),
 * "No job runs." with no job, and the last worker lines. A failed read shows "The worker does not answer.".
 */
export function pageHtml(name) {
  const n = escHtml(name);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Test worker ${n}</title>
<style>
body { font: 14px/1.4 -apple-system, system-ui, sans-serif; margin: 16px; color: #1d1d1f; background: #fff; }
h1 { font-size: 18px; margin: 0 0 8px; }
h2 { font-size: 15px; margin: 16px 0 6px; }
#state { color: #6e6e73; margin: 0 0 8px; }
.job { padding: 6px 8px; border: 1px solid #d2d2d7; border-radius: 6px; margin: 0 0 6px; overflow-wrap: anywhere; }
.job.warn { color: #b00020; border-color: #b00020; font-weight: 600; }
pre { background: #f5f5f7; padding: 8px; border-radius: 6px; overflow-x: auto; font-size: 12px; margin: 0; }
@media (prefers-color-scheme: dark) {
  body { color: #f5f5f7; background: #1d1d1f; }
  .job { border-color: #424245; }
  .job.warn { color: #ff6b6b; border-color: #ff6b6b; }
  pre { background: #2c2c2e; }
  #state { color: #a1a1a6; }
}
</style>
</head>
<body>
<h1>Test worker ${n}</h1>
<p id="state">Loading…</p>
<h2>Jobs</h2>
<div id="jobs"></div>
<h2>Worker log</h2>
<pre id="lines"></pre>
<script>
(function () {
  var jobsEl = document.getElementById('jobs');
  var linesEl = document.getElementById('lines');
  var stateEl = document.getElementById('state');
  function draw(s) {
    jobsEl.replaceChildren();
    var jobs = Array.isArray(s.jobs) ? s.jobs : [];
    if (!jobs.length) {
      var none = document.createElement('p');
      none.textContent = 'No job runs.';
      jobsEl.appendChild(none);
    }
    jobs.forEach(function (j) {
      var row = document.createElement('div');
      row.className = j.warn ? 'job warn' : 'job';
      row.textContent = j.id + ' · ' + j.repo + ' ' + j.suite + ' ' + j.part + '/' + j.parts + ' · ' + (j.text === null ? 'starting' : j.text);
      jobsEl.appendChild(row);
    });
    linesEl.textContent = (Array.isArray(s.lines) ? s.lines : []).join('\\n');
    stateEl.textContent = 'Updated ' + new Date(s.at).toLocaleTimeString() + '.';
  }
  function read() {
    fetch('/status.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(draw)
      .catch(function () { stateEl.textContent = 'The worker does not answer.'; })
      .then(function () { setTimeout(read, ${REFRESH_MS}); });
  }
  read();
})();
</script>
</body>
</html>
`;
}

/** The headers of every page answer. */
const HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
};

/**
 * Starts the worker page on `bind`:`port` (`port` 0: a free port). `state()` gives the page state
 * (`{ name, at, jobs, lines }`). Per request: requestOk() with the real port (else 421 or 403), a method other than
 * GET → 405, `/` → 200 pageHtml(), `/status.json` → 200 the state as JSON, another path → 404, a state() that throws
 * → 500 with no text. Every answer has the headers of HEADERS. Logs nothing.
 * Gives `{ ready, close(), port() }`: `ready` resolves on `listening` and rejects on a listen error; `port()` gives the
 * real port; `close()` gives a promise that resolves when the server closed. As startWorkerPort() of the dashboard.
 */
export function startWorkerPage({ bind, port = PAGE_PORT, state }) {
  const server = http.createServer((req, res) => {
    req.resume();
    const send = (code, body = '', type = null) => {
      if (res.headersSent || res.destroyed) return;
      res.writeHead(code, type ? { ...HEADERS, 'content-type': type } : HEADERS);
      res.end(body);
    };
    const bad = requestOk(req.headers, bind, server.address()?.port);
    if (bad) return send(bad[0], bad[1], 'text/plain; charset=utf-8');
    if (req.method !== 'GET') return send(405, 'method not allowed', 'text/plain; charset=utf-8');
    const pathname = String(req.url || '').split('?')[0];
    if (pathname !== '/' && pathname !== '/status.json') return send(404, 'not found', 'text/plain; charset=utf-8');
    let s;
    try { s = state(); } catch { return send(500); }
    if (pathname === '/') return send(200, pageHtml(s?.name ?? ''), 'text/html; charset=utf-8');
    return send(200, JSON.stringify(s), 'application/json');
  });
  const ready = new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  ready.catch(() => {});
  server.listen(port, bind);
  const close = () => new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
  return { ready, close, port: () => server.address()?.port ?? null };
}
