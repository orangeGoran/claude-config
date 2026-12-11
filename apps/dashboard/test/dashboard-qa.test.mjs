// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';
import { planStamp } from '../contracts-jump.mjs';
import { LEAD_SLUG, EVENTS_HEAD, batchText } from '../conductor.mjs';
import { SCOUT_NEEDS } from '../routes/scout.mjs';
import { FLEET_NEEDS } from '../routes/fleet.mjs';
import { SPRINTS_NEEDS } from '../routes/sprints.mjs';
import { taskLines, GITHUB_NEEDS } from '../routes/github.mjs';
import { LAUNCH_NEEDS } from '../routes/launch.mjs';
import { FAST_LANE_NEEDS } from '../routes/fast-lane.mjs';
import * as insM from '../page/js/insights-math.js';
import * as textM from '../page/js/text.js';
import * as mdM from '../page/js/markdown.js';
import { slotWaiting } from '../page/js/slot-wait.js';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('serves browser-usability-test reports read-only on their own port, with a list', async () => {
  const dir = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver');
  mkdirSync(path.join(dir, 'reports'), { recursive: true });
  writeFileSync(path.join(dir, 'reports', '2026-11-01-cases-report.html'), '<!doctype html><title>D4 &#34;Confirmed by&#34; works</title><p>report</p>');
  writeFileSync(path.join(dir, 'accounts.json'), '{"secret":true}');
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);

  const list = await (await qa('/')).text();
  assert.match(list, /href="\/solver\/2026-11-01-cases-report\.html"[^>]*>D4 &quot;Confirmed by&quot; works</, 'the list links each report by its title');
  assert.match(list, /href="\/solver\/2026-11-01-cases-report\.html\?download" download="2026-11-01-cases-report\.html"/, 'each report has a Download button');
  assert.ok(list.includes(`data-path="${path.join(dir, 'reports', '2026-11-01-cases-report.html')}"`), 'each report has Copy path with its full path');
  assert.ok(list.includes(`<link rel="icon" href="${QA_ICON_URI}">`), 'the list has the QA reports icon (the skill\'s qa-icon.svg)');
  const icon = await qa('/favicon.ico');
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml', 'older reports without an icon of their own get one');
  const iconSvg = await icon.text();
  assert.equal(iconSvg, QA_ICON, '/favicon.ico gives the QA reports icon');
  assert.match(iconSvg, /viewBox="100 100 824 824"/, 'cut to its square, as the Shipyard tab icon');
  const page = await qa('/solver/2026-11-01-cases-report.html');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store', 'an updated report shows at once');
  for (const p of ['/solver/accounts.json', '/solver/reports/2026-11-01-cases-report.html', '/solver/..%2Faccounts.json', '/.x/a.html', '/solver/nope.html'])
    assert.equal((await qa(p)).status, 404, p);
  // fetch drops a Host header, so this one goes through http.request
  const rebound = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: qaPort, path: '/', headers: { Host: 'evil.example' } },
    (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(rebound, 403, 'a rebound public name is refused');
  assert.equal((await get('/solver/2026-11-01-cases-report.html')).status, 404, 'the dashboard port does not serve reports');
  assert.match(await pageText(), new RegExp(`href="http://localhost:${qaPort}/"`), 'the header links the list');
});

test('a saved page keeps its link across days and serves its older versions', async () => {
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);
  const reports = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver', 'reports');
  const first = path.join(reports, '2026-11-01-d4-report.html');
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, '2026-11-01-other-d4-report.html'), '<!doctype html><title>Other</title>');
  assert.equal(writeVersioned(first, '<!doctype html><title>D4</title><body>morning</body>'), 1);
  assert.equal(writeVersioned(first, '<!doctype html><title>D4</title><body>morning</body>'), 1, 'the same bytes add no version');
  const once = await (await qa('/solver/2026-11-01-d4-report.html')).text();
  assert.doesNotMatch(once, /id="qa-ver"/, 'a page with one version has no menu');
  assert.match(once, /id="qa-dl"/, 'and still has Download');

  const next = path.join(reports, sameNameIn(reports, '2026-11-02-d4-report.html'));
  assert.equal(next, first, 'a later day on the same route updates the same file');
  assert.equal(sameNameIn(reports, '2026-11-02-new-report.html'), '2026-11-02-new-report.html', 'a new route starts its own file');
  assert.equal(writeVersioned(next, '<!doctype html><title>D4</title><body>evening</body>'), 2);

  const latest = await (await qa('/solver/2026-11-01-d4-report.html')).text();
  assert.match(latest, /evening/, 'the link shows the newest version');
  assert.match(latest, /v2 \(latest\) ▾/, 'the menu names the version shown');
  assert.match(latest, /href="\/solver\/2026-11-01-d4-report\.html\?v=1"/, 'the menu links the older version');
  assert.doesNotMatch(latest, /id="qa-old"/, 'the newest version has no old-version notice');

  const old = await (await qa('/solver/2026-11-01-d4-report.html?v=1')).text();
  assert.match(old, /morning/, '?v=1 shows the page as it was');
  assert.match(old, /id="qa-old" href="\/solver\/2026-11-01-d4-report\.html"/, 'an old version links back to the latest');
  assert.match(old, /href="\?v=1&amp;download"/, 'Download on an old version gives that version');

  const dl = await qa('/solver/2026-11-01-d4-report.html?v=1&download');
  assert.match(dl.headers.get('content-disposition'), /2026-11-01-d4-report-v1\.html/, 'the download names its version');
  assert.doesNotMatch(await dl.text(), /qa-bar/, 'a download is the file as saved');
  for (const v of ['2', '9', '../v1', '1.html', ''])
    assert.equal((await qa(`/solver/2026-11-01-d4-report.html?v=${encodeURIComponent(v)}`)).status, v ? 404 : 200, `v=${v}`);
  assert.equal((await qa('/solver/.versions/2026-11-01-d4-report/v1.html')).status, 404, 'version files have no route of their own');

  const list = await (await qa('/')).text();
  assert.match(list, /2026-11-01-d4-report\.html<\/span> <span class="tk">2 versions</, 'the list has one row with its version count');
  assert.doesNotMatch(list, /v1\.html/, 'older versions have no rows');
});

test('the QA list shows ticket numbers, saved Claude artifacts and scratchpad drafts', async () => {
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);
  const reports = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver', 'reports');
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, '2026-11-01-fs2-report.html'),
    '<!doctype html><title>FS2 works</title><meta name="qa:issues" content="https://github.com/acme/SolveR/issues/435"><p>r</p>');
  const projects = path.join(home, '.claude', 'browser-usability-test', 'projects');
  mkdirSync(path.join(projects, 'solver', 'artifacts'), { recursive: true });
  mkdirSync(path.join(projects, '_other', 'artifacts'), { recursive: true });
  writeFileSync(path.join(projects, 'solver', 'artifacts', '2026-10-29-fs2.html'), '<!doctype html><meta name="qa:title" content="FS2 Before and After">\n'
    + '<meta name="qa:updated" content="2026-10-29">\n<meta name="qa:source" content="https://claude.ai/artifact/abc">\n<meta name="qa:issues" content="#435">\n<p>page');
  writeFileSync(path.join(projects, '_other', 'artifacts', '2026-10-25-sow.html'), '<!doctype html><meta name="qa:title" content="Statement of Work">\n'
    + '<meta name="qa:updated" content="2026-10-25">\n<meta name="qa:source" content="https://claude.ai/artifact/doc">\n<meta name="qa:remote-only" content="1">\n<p>stub');
  const sp = path.join(tmp, 'claude-tmp', '-Users-me-Workspace-shop', 'sess-1', 'scratchpad', 'ba');
  mkdirSync(path.join(sp, 'img'), { recursive: true });
  writeFileSync(path.join(sp, 'img', 'a.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  writeFileSync(path.join(sp, 'page.html'), '<title>Draft for #440</title><img src="img/a.png">');
  writeFileSync(path.join(tmp, 'claude-tmp', 'outside.html'), 'secret');

  const list = await (await qa('/')).text();
  assert.match(list, /class="tk" href="https:\/\/github\.com\/acme\/SolveR\/issues\/435"[^>]*>SolveR#435</, 'a report shows its ticket as a link');
  assert.match(list, /data-search="[^"]*solver#435/i, 'the ticket number is searchable');
  assert.match(list, /href="\/solver\/artifacts\/2026-10-29-fs2\.html"[^>]*>FS2 Before and After</, 'a saved artifact opens locally');
  assert.match(list, /href="https:\/\/claude\.ai\/artifact\/doc"[^>]*>Statement of Work ↗</, 'a Docs artifact links to claude.ai');
  const solver = list.indexOf('data-key="solver"'), other = list.indexOf('data-key="_other"');
  const solverArts = list.indexOf('<h2>Artifacts ', solver);
  assert.ok(solver >= 0 && list.indexOf('<h2>Reports ', solver) < solverArts && solverArts < other,
    "a project's artifacts come right after its reports, inside its fold; the rest at the end");
  assert.match(list, /href="\/drafts\/-Users-me-Workspace-shop\/sess-1\/scratchpad\/ba\/page\.html"[^>]*>Draft for #440</, 'a scratchpad draft is listed');
  assert.equal((await qa('/solver/artifacts/2026-10-29-fs2.html')).status, 200);
  const draft = await (await qa('/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/ba/page.html')).text();
  assert.match(draft, /src="data:image\/png;base64,/, 'a draft comes back as one file with its images inside');
  for (const p of ['/drafts/outside.html', '/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/..%2F..%2F..%2Foutside.html',
    '/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/ba/img/a.png', '/solver/artifacts/..%2Freports%2Fx.html', '/solver/artifacts/nope.html'])
    assert.equal((await qa(p)).status, 404, p);
});

