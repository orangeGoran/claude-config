import { pageCss } from '../page/styles.mjs';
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

test('/api/insights: the runs and the plan counts, a cache that a run-log change or a POST clears, the access rules and the page routes', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-insights-')));
  let child;
  try {
    const insHome = path.join(box, 'home'), insRepo = path.join(box, 'repo'), insPlans = path.join(insRepo, '.plans');
    mkdirSync(path.join(insHome, '.claude'), { recursive: true });
    mkdirSync(path.join(insPlans, 'done'), { recursive: true });
    writeFileSync(path.join(insPlans, 'a.md'), '# Plan: A\n\n- **Parent**: .plans/b-parent.md\n\n## Goal\n');
    writeFileSync(path.join(insPlans, 'b-parent.md'), '# Demo work\n\n> **Master plan.** No steps.\n\n## Plans\n');
    writeFileSync(path.join(insPlans, 'done', '20261120-101500-c.md'), '# Plan: C\n');
    writeFileSync(path.join(insHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'insights-demo', client: 'Test', root: insRepo, plansDir: insPlans, launchers: [] }],
    }));
    mkdirSync(path.join(box, 'gh'));
    const insPort = await freePort(), insQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: insHome, DASH_PORT: String(insPort), QA_REPORTS_PORT: String(insQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1',
             PATH: path.join(ghDir, 'bin') + ':' + process.env.PATH, FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p, init) => fetch(`http://127.0.0.1:${insPort}${p}`, init);
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the insights server answers: ' + err);
    const read = async () => {
      const r = await at('/api/insights');
      assert.equal(r.status, 200);
      const text = await r.text();
      return { text, ...JSON.parse(text) };
    };

    // an empty run log: no runs, the plan counts of the registry entry, no local paths
    const empty = await read();
    assert.deepEqual(empty.runs, []);
    // created: the stamps of the plan file names; prs: [] (the demo repo has no GitHub remote)
    assert.deepEqual(empty.projects, [{ name: 'insights-demo', group: null, plans: { open: 2, parent: 1, done: 1 }, created: ['20261120-101500'], prs: [] }]);
    assert.ok(Number.isInteger(empty.build));
    assert.doesNotMatch(empty.text, /plansDir|"src"/);
    assert.ok(!empty.text.includes(insHome) && !empty.text.includes(box), 'the body has no local path');

    // runs: the last line of a pair, a project that is only in the run log, an unparsable line skipped
    const logFile = path.join(insHome, '.claude', 'pipeline-dashboard', 'insights.jsonl');
    mkdirSync(path.dirname(logFile), { recursive: true });
    const src = { logSize: 10, logMtimeMs: 1, reportSize: 5, reportMtimeMs: 1 };
    const line = (project, slug, cost, day) => JSON.stringify({ v: 1, project, slug, src, launched: `2026-11-${day}T10:00:00.000Z`,
      ended: `2026-11-${day}T11:00:00.000Z`, mode: 'pr', outcome: 'needs-you', status: 'PR OPEN', pr: null, results: 1, cost,
      costSource: 'total', tokens: null, phases: {}, minutes: 20 }) + '\n';
    writeFileSync(logFile, line('insights-demo', 'run-one', 1, 20) + line('insights-demo', 'run-one', 2, 20)
      + line('gone-demo', 'run-two', 3, 22) + '{ not json\n');
    const full = await read();
    assert.equal(full.runs.length, 2);
    assert.equal(full.runs.find((r) => r.slug === 'run-one').cost, 2, 'the last line of the pair');
    assert.ok(full.runs.some((r) => r.project === 'gone-demo'));
    assert.ok(full.build > empty.build, 'a new build');
    assert.doesNotMatch(full.text, /"src"|"costSource"|"status"/);

    // the cache: a new plan file does not show; a new run-log line clears it
    writeFileSync(path.join(insPlans, 'd.md'), '# Plan: D\n');
    const cached = await read();
    assert.equal(cached.build, full.build);
    assert.equal(cached.projects[0].plans.open, 2);
    appendFileSync(logFile, line('insights-demo', 'run-three', 4, 24));
    const grown = await read();
    assert.ok(grown.build > full.build);
    assert.equal(grown.projects[0].plans.open, 3);
    assert.equal(grown.runs.length, 3);

    // a v: 2 line passes its quality fields; a v: 1 line has them as null
    appendFileSync(logFile, JSON.stringify({ ...JSON.parse(line('insights-demo', 'run-four', 5, 25)), v: 2, rounds: 2,
      findings: { fixed: 1, deferred: 0, decided: 0, other: 0 }, revert: { killed: 3, survived: 0, invalid: 0 } }) + '\n');
    const q = await read();
    assert.equal(q.runs.length, 4);
    const four = q.runs.find((r) => r.slug === 'run-four');
    assert.equal(four.rounds, 2);
    assert.deepEqual(four.findings, { fixed: 1, deferred: 0, decided: 0, other: 0 });
    assert.deepEqual(four.revert, { killed: 3, survived: 0, invalid: 0 });
    const one = q.runs.find((r) => r.slug === 'run-one');
    for (const k of ['rounds', 'findings', 'revert']) assert.equal(one[k], null, 'a v: 1 run has no ' + k);

    // a request that is not a GET clears it
    writeFileSync(path.join(insPlans, 'e.md'), '# Plan: E\n');
    const meta = await at('/api/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'insights-demo', slug: 'a', status: 'ready' }) });
    assert.equal(meta.status, 200);
    const posted = await read();
    assert.ok(posted.build > grown.build);
    assert.equal(posted.projects[0].plans.open, 4);
    // the chat usage log: its entries come as chats, and a change of it makes a new body (also a cache key)
    assert.deepEqual(empty.chats, []);
    writeFileSync(path.join(insHome, '.claude', 'pipeline-dashboard', 'insights-chats.jsonl'), JSON.stringify({ v: 1, at: '2026-11-21T10:00:00.000Z',
      key: 'res-demo', project: 'insights-demo', group: null, kind: 'project', slug: 'chat-20261121-100000', session: 'sess-demo', cost: 0.5,
      tokens: { input: 1, cacheWrite: 2, cacheRead: 3, output: 4 } }) + '\n');
    const withChat = await read();
    assert.ok(withChat.build > posted.build);
    assert.deepEqual(withChat.chats.map((c) => [c.kind, c.project, c.turns, c.cost]), [['project', 'insights-demo', 1, 0.5]]);

    // access (13A): the same checks as every other route
    const self = `127.0.0.1:${insPort}`;
    assert.equal(await raw('GET', '/api/insights', { Host: self, 'Sec-Fetch-Site': 'cross-site' }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: `evil.example:${insPort}` }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: self, Origin: 'https://evil.example' }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: self, 'Sec-Fetch-Site': 'same-origin' }, undefined, insPort), 200);

    // a read error: a folder in place of the run log gives no runs or a clean 500, and the server keeps answering
    rmSync(logFile);
    mkdirSync(logFile);
    const bad = await at('/api/insights');
    const badText = await bad.text();
    if (bad.status === 200) assert.deepEqual(JSON.parse(badText).runs, []);
    else {
      assert.equal(bad.status, 500);
      assert.equal(badText, '{"error":"Cannot read the run log or the plan files. See the server log."}');
    }
    assert.equal((await at('/api/state')).status, 200);
    rmSync(logFile, { recursive: true, force: true });

    // the page routes
    const rootPage = await (await at('/')).text();
    for (const p of ['/insights', '/dashboard']) {
      const r = await at(p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers.get('content-type'), /^text\/html/);
      assert.equal(await r.text(), rootPage, p + ' serves the page');
    }
    assert.equal((await at('/insightsx')).status, 404);
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

const statsSource = () => ['page', 'panel-kit', 'weeks', 'phases', 'projects'].map((name) => readFileSync(new URL('../page/js/stats/' + name + '.js', import.meta.url), 'utf8')).join('\n');

// a fixed local "now" and made-up runs for the insights tests that also read the page (the others are in test/insights-math.test.mjs)
const INS_NOW = new Date(2026, 10, 26, 23, 59).getTime();
const insRun = (o) => ({ project: 'demo-api', slug: 'run', launched: null, ended: null, mode: 'pr', outcome: 'needs-you',
  pr: null, results: 1, cost: 1, phases: {}, minutes: 10, ...o });

test('the page: insWeekStart and insBuckets give local days, Monday weeks and months, empty ones too', async () => {
  const m = insM;
  const page = statsSource();
  assert.equal(m.insWeekStart(new Date(2026, 10, 22, 18, 0).getTime()), new Date(2026, 10, 16, 0, 0).getTime(), 'a Sunday');
  assert.equal(m.insWeekStart(new Date(2026, 10, 16, 0, 30).getTime()), new Date(2026, 10, 16, 0, 0).getTime(), 'a Monday 00:30');
  // across the daylight-saving change of late October (in time zones that have one)
  const long = m.insBuckets([insRun({ launched: new Date(2026, 9, 14, 12).toISOString() })], 'week', null, INS_NOW);
  assert.ok(long.length >= 7);
  for (const w of long) {
    const d = new Date(w.start);
    assert.equal(d.getDay(), 1, d.toString());
    assert.equal(d.getHours(), 0, d.toString());
    assert.equal(d.getMinutes(), 0, d.toString());
  }
  const weeks = m.insBuckets([
    insRun({ launched: new Date(2026, 10, 4, 12).toISOString(), cost: 1 }),
    insRun({ launched: new Date(2026, 10, 17, 12).toISOString(), cost: 2 }),
    insRun({ project: 'demo-web', launched: new Date(2026, 10, 19, 12).toISOString(), cost: 0.5 }),
    insRun({ project: 'demo-web', launched: new Date(2026, 10, 20, 12).toISOString(), cost: null }),
  ], 'week', null, INS_NOW);
  assert.deepEqual(weeks.map((w) => w.start), [2, 9, 16, 23].map((d) => new Date(2026, 10, d).getTime()));
  assert.equal(weeks[1].runs, 0, 'the empty week 2026-11-09');
  assert.deepEqual(weeks[2].by, { 'demo-api': 2, 'demo-web': 0.5 });
  assert.equal(weeks[2].total, 2.5);
  assert.equal(weeks[2].runs, 3);
  assert.equal(weeks[3].runs, 0, 'the week of now');
  assert.deepEqual(m.insBuckets([], 'week', null, INS_NOW), []);
  // days: every day of the period, empty ones too, across the daylight-saving change
  const days = m.insBuckets([insRun({ launched: new Date(2026, 10, 24, 9).toISOString(), cost: 3 })], 'day', new Date(2026, 9, 20).getTime(), INS_NOW);
  assert.equal(days.length, 38, '20 Oct to 26 Nov');
  assert.ok(days.every((d) => new Date(d.start).getHours() === 0));
  assert.deepEqual(days.filter((d) => d.runs).map((d) => [d.start, d.total]), [[new Date(2026, 10, 24).getTime(), 3]]);
  // months
  const months = m.insBuckets([insRun({ launched: new Date(2026, 0, 31, 23).toISOString() })], 'month', null, INS_NOW);
  assert.deepEqual(months.map((x) => new Date(x.start).getMonth()), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(months[0].runs, 1);
  assert.equal(m.insStep(new Date(2026, 0, 31).getTime(), 'month', 1), new Date(2026, 1, 1).getTime(), 'the month after 31 Jan is February');
  // the step follows the length of the period
  assert.equal(m.insUnit(7), 'day');
  assert.equal(m.insUnit(31), 'day');
  assert.equal(m.insUnit(32), 'week');
  assert.equal(m.insUnit(183), 'week');
  assert.equal(m.insUnit(184), 'month');
  assert.match(page, /const unit = insUnit\(Math\.round\(\(end - \(span \? span\.from : firstRun\)\) \/ INS_DAY\)\);/, 'whole days: October (31 days and 1 hour) is per day');
});

test('the page: a project that is only in the run log gets a hue that no registered project has (insFreeHue, insLook)', async () => {
  const m = insM;
  const page = await pageText();
  const projHues = JSON.parse(/const PROJ_HUES = (\[[^\]]*\])/.exec(page)[1]);
  assert.deepEqual(m.INS_EXTRA_HUES.slice(0, projHues.length), projHues, 'the list starts with the six project hues');
  assert.equal(new Set(m.INS_EXTRA_HUES).size, m.INS_EXTRA_HUES.length, 'no hue twice');
  // 2 registered projects: the first run-log-only project takes the third project hue
  assert.equal(m.insFreeHue([205, 320], 0), 25);
  // 7 registered projects use all six hues (the 7th repeats 205): the run-log-only ones get hues between them
  const six = projHues;
  assert.equal(m.insFreeHue([...six, 205], 0), 185);
  assert.equal(m.insFreeHue([...six, 205], 1), 235);
  for (let k = 0; k < 8; k++) assert.ok(!six.includes(m.insFreeHue(six, k)), 'run-log-only project ' + k + ' has a hue of its own');
  // every hue in use: it starts the list again
  assert.equal(m.insFreeHue(m.INS_EXTRA_HUES, 0), 205);
  // the page uses it for the run-log-only projects
  const look = pageBlock(readFileSync(new URL('../page/js/stats/filters.js', import.meta.url), 'utf8'), 'function insLook(', '\n}\n');
  assert.match(look, /insFreeHue\(used, i - reg\)/);
  assert.doesNotMatch(look, /PROJ_HUES\[i %/);
});

test('the page: the quality panels draw their bars, the note and the empty texts', async () => {
  const page = readFileSync(new URL('../page/js/stats/quality.js', import.meta.url), 'utf8');
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n') + '\n}\n';
  // the panel functions read the math of page/js/insights-math.js: it comes in as parameters
  const p = new Function('insRounds', 'insFindings', 'insReverts', 'insHave',
    "const esc = (x) => String(x ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);" +
    "const insEmpty = '<p class=\"dim insnone\">No runs in this period.</p>';" +
    pageBlock(page, 'const insQBar = ', ';\n') + ';\n' +
    fn('insQualityNone') + fn('insRoundPanel') + fn('insFindPanel') + fn('insRevertPanel') +
    'return { insRounds, insFindings, insReverts, insRoundPanel, insFindPanel, insRevertPanel };')(insM.insRounds, insM.insFindings, insM.insReverts, insM.insHave);
  // no run, then runs with no data
  for (const [panel, sum] of [['insRoundPanel', 'insRounds'], ['insFindPanel', 'insFindings'], ['insRevertPanel', 'insReverts']]) {
    assert.match(p[panel](p[sum]([])), /No runs in this period\./, panel);
    assert.match(p[panel](p[sum]([insRun({})])), /No run in this period has this data\./, panel);
  }
  const r = p.insRoundPanel(p.insRounds([insRun({ rounds: 1 }), insRun({ rounds: 2 }), insRun({ rounds: 2 })]));
  assert.match(r, /1 round<\/span>.*width:50\.0%.*1 run<\/span>/);
  assert.match(r, /2 rounds<\/span>.*width:100\.0%.*2 runs<\/span>/);
  const f = p.insFindPanel(p.insFindings([insRun({ findings: { fixed: 3, deferred: 1, decided: 0, other: 0 } })]));
  assert.match(f, /Fixed<\/span>.*3 · 75%/);
  assert.match(f, /class="inshb warn"><span class="n">Deferred<\/span>.*1 · 25%/);
  assert.match(f, /Invalid or other<\/span>.*0 · 0%/);
  const z = p.insFindPanel(p.insFindings([insRun({ findings: { fixed: 0, deferred: 0, decided: 0, other: 0 } })]));
  assert.doesNotMatch(z, /NaN|%<\/span>/, 'all zero: no share, no NaN');
  assert.match(z, /width:0\.0%/);
  const v = p.insRevertPanel(p.insReverts([insRun({ revert: { killed: 4, survived: 1, invalid: 0 } })]));
  assert.match(v, /class="inshb bad"><span class="n">Survived<\/span>/);
  assert.match(v, /80% of the valid checks killed \(4 of 5\)/);
  assert.doesNotMatch(p.insRevertPanel(p.insReverts([insRun({ revert: { killed: 0, survived: 0, invalid: 2 } })])), /valid checks killed/, 'no note when nothing is valid');
});

test('the page: the Ship | Stats switch, the Insights section and the page switch wiring', async () => {
  const filters = readFileSync(new URL('../page/js/stats/filters.js', import.meta.url), 'utf8').replace(/\binsState\./g, '').replace(/\bctx\./g, '');
  const page = ((await pageText()) + '\n' + statsSource() + '\n' + readFileSync(new URL('../page/js/checklist/panel.js', import.meta.url), 'utf8')).replace(/\binsState\./g, '').replace(/\bctx\./g, '') + '\n' + filters + '\n' + readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const server = readFileSync(SCRIPT, 'utf8');
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  // one click switches the page: two links side by side in the header, no dropdown
  const sw = pageBlock(page, '<h1 id="home" class="pagetabs">', '</h1>');
  assert.match(sw, /<a class="pagetab" id="pageDash" href="\/dashboard"[^>]*>Ship<\/a>/);
  assert.match(sw, /<a class="pagetab" id="pageIns" href="\/insights"[^>]*>Stats<\/a>/);
  assert.doesNotMatch(page, /pagemenu|popovertarget="pagemenu"/);
  assert.match(page, /<section id="insights" hidden/);
  const tools = pageBlock(page, '<div id="hdmenu"', '</div>');
  for (const id of ['boardBtn', 'scoutBtn', 'noteBtn', 'qaLink', 'guidebtn', 'settingsbtn', 'alertBtn', 'themeBtn'])
    assert.match(tools, new RegExp('id="' + id + '"'), id + ' stays in the ⋯ menu');

  const router = readFileSync(path.join(path.dirname(SCRIPT), 'page/js/shell/router.js'), 'utf8');
  const applyPage = pageBlock(router, 'function applyPage(', '\n}\n');
  assert.match(applyPage, /try \{ localStorage\.setItem\('dash-page', routerState\.pageNow\); \} catch \{\}/);
  assert.match(applyPage, /if \(ins\) ctx\.loadInsights\(\)/);
  const readUrl = fn('readUrl');
  assert.match(readUrl, /try \{ stored = localStorage\.getItem\('dash-page'\); \} catch \{\}/);
  assert.match(readUrl, /routerState\.dashSearch = location\.search;\n  const q/, 'a Dashboard path sets routerState\.dashSearch');
  const api = pageBlock(server, "path: '/api/insights'", 'return res.end(body)');
  assert.ok(api.indexOf('insightsBody()') >= 0 && api.indexOf('insightsBody()') < api.indexOf('res.writeHead'), 'the body is built before the headers');
  // the read error: the end-to-end test cannot force a throw (readLedger and planCounts catch their own), so the branch is checked here
  assert.match(api, /try \{ body = insightsBody\(\); \} catch \(e\) \{\n\s+console\.log\('insights: ' \+ redact\(String\(e\.message \|\| e\)\)\);\n\s+return json\(res, 500, \{ error: 'Cannot read the run log or the plan files\. See the server log\.' \}\);/,
    'a read error is a 500 with a fixed message; the message with a path stays in the server log');
  const render = fn('renderInsights');
  assert.match(render, /if \(!insData\) \{\n    el\.innerHTML = insErr \? '<div class="insmsg">Cannot load Insights: ' \+ esc\(insErr\) \+ '<\/div>' : '<div class="insmsg dim">loading…<\/div>';/);
  assert.match(render, /if \(focusSel\) el\.querySelector\(focusSel\)\?\.focus\(/, 'a redraw keeps the focus on the period, chip or Table button');
  const load = pageBlock(page, 'async function loadInsights(', '\n}\n');
  assert.match(load, /if \(routerState\.pageNow === 'insights' && !insData\) renderInsights\(\);/, 'a failed reload keeps the numbers that are on the page');
  assert.doesNotMatch(load, /byId\('insights'\)\.innerHTML/);
  assert.equal(load.split('if (n !== insReq) return;').length - 1, 2, 'an answer of an older request is dropped, on success and on error');
  assert.match(fn('insWeekPanel'), /for \(const f of top \? \[0, 0\.5, 1\] : \[0\]\)/, 'no spend: only the $0.00 line');
  assert.match(page, /\.pagetab:not\(\[aria-current="page"\]\) \{[^}]*transform:translate3d\(/, 'the other page floats behind the current one');
  assert.match(page, /\.pagetabs\.anim \.pagetab\[aria-current="page"\] \{ animation:pt-in /, 'the swap animates only after a click');
  // the period: one button that opens the popover of presets and the range calendar; the popover is outside #insights,
  // so the 60-second redraw does not close it
  assert.match(render, /<button id="insPerBtn" class="insperbtn" popovertarget="insperpop"/);
  assert.match(page, /<div id="insperpop" class="insperpop" popover/);
  assert.doesNotMatch(page, /type="date"|data-range=/, 'no native date fields');
  assert.match(page, /\.insd\.a, \.insd\.b \{[^}]*background:var\(--accent\);[^}]*color:var\(--accentfg\);/, 'the range ends take the primary colours');
  const pop = pageBlock(page, "byId('insperpop').addEventListener('click'", '\n});');
  assert.match(pop, /if \(insCal\.pending == null\) \{ insCal\.pending = insDayStart\(day\.dataset\.day\); renderInsPeriod\(\); return; \}/, 'the first click is the first day');
  assert.match(pop, /setInsPeriod\(\{ days: 'custom', from: first <= day\.dataset\.day \? first : day\.dataset\.day/, 'the second click applies the range, in order');
  assert.match(readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8'), /if \(byId\('insperpop'\)\.matches\(':popover-open'\)\) return;/, 'Esc closes only the popover');

  const detail = pageBlock(readFileSync(new URL('../page/js/ship/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), 'async function renderDetail(', 'syncUrl();');
  // the page switches before syncUrl(); the project scope check sits between them, so the URL holds the new pick
  assert.match(detail, /if \(selected && routerState\.pageNow !== 'dashboard'\) setPage\('dashboard'\);\n[\s\S]*if \(sw !== null\) scopeSet\(sw\);\s*$/);
  const show = pageBlock(router, 'function showInsights(', '\n}\n');
  assert.ok(show.indexOf('routerState.dashSearch = location.search') < show.indexOf('ctx.selected = null; ctx.boardOn = false'));
  assert.match(show, /if \(ctx\.logKey\) ctx\.closeLog\(\);/, 'the run log of the open plan closes with the plan');
  assert.match(readUrl, /selected = null; boardOn = false;\n    if \(logKey\) closeLog\(\);/, 'Back to /insights closes the run log too');
  assert.ok(show.indexOf("setPage('insights')") < show.indexOf('renderEmptyDetail()'));
  const sync = fn('syncUrl');
  assert.match(sync, /^function syncUrl\(\) \{\n  if \(routerState\.pageNow === 'insights'\) return;/);
  assert.match(sync, /location\.pathname === '\/dashboard'/);
  assert.match(sync, /const push = !here \|\|/, 'a new path (/insights?sel=x → /dashboard?sel=x) is a new history entry');
  assert.match(sync, /const url = '\/dashboard' \+/);
  assert.doesNotMatch(sync, /location\.pathname \+/);
  assert.match(pageBlock(readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8'), 'function openBoard(', '\n}\n'), /^function openBoard\(\) \{\n  setPage\('dashboard'\);/);
  // the checklist paints in the big right area of the Dashboard, which Insights hides
  assert.match(fn('showChecklist'), /setPage\('dashboard'\);[^\n]*\n  byId\('detail'\)\._ck = null;\n  renderEmptyDetail\(true\);/);
  // a state tick draws Insights again only when the project colours change, so the week tooltip stays
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('insState.', ''), /if \(routerState\.pageNow === 'insights'\) \{ projLook\(''\); if \(projLookKey !== insLookDrawn \|\| insPrKey\(\) !== insPrDrawn\) renderInsights\(\); \}/);
  assert.match(render, /projLook\(''\); insLookDrawn = projLookKey; insPrDrawn = insPrKey\(\);/);
  const tour = pageBlock(readFileSync(new URL('../page/js/setup/tour.js', import.meta.url), 'utf8'), 'function startTour(', '\n}\n');
  assert.match(tour, /^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);/);
  assert.ok(page.indexOf('initInsightsPage(') < page.indexOf('\nreadUrl(true);\ndrawScopeBtn();'), 'the drawing setup comes before the init lines');
  assert.ok(page.includes('\ninitInsightsFilters(') && page.indexOf('\ninitInsightsFilters(') < page.indexOf('\nreadUrl(true);\ndrawScopeBtn();'), 'the filter setup comes before the init lines');
  assert.match(pageBlock(page, "window.addEventListener('popstate'", '});'), /applyView\(\); applyPage\(\);/);
  assert.match(page, /body\.insightsview #note, body\.insightsview #notefab \{ display:none; \}/, 'Stats hides the sticky note');
  assert.match(page, /try \{ insF = insFilter\(localStorage\.getItem\('dash-insights'\)\); \} catch \{\}/);
  assert.match(page, /insF\.off = \[\.\.\.insOffOutside\(names\), \.\.\.insToggle\(insF\.off, names, c\.dataset\.proj\)\];/, 'a chip click uses the chip rules on the chips that show');
  assert.match(page, /insF\.off = \[\.\.\.insOffOutside\(names\), \.\.\.\(insGroupOn\(/, 'a group click keeps the hidden chips outside the pick');
  // a chip click inside a pick keeps the chips that the pick hides (and that still exist) hidden
  const outside = new Function('insF', 'insNames', 'return ' + /const insOffOutside = (\(names\) => \{[^\n]*\});/.exec(page)[1])(
    { off: ['demo-api', 'demo-web', 'gone'] }, () => ['demo-api', 'demo-web', 'demo-ops']);
  assert.deepEqual(outside(['demo-api', 'demo-ops']), ['demo-web']);
  assert.match(render, /const off = insOff\(insF\.off, names\);/);
  // the address: `/` becomes /insights or /dashboard + its query, so a reload and Back keep the page
  assert.match(readUrl, /if \(location\.pathname !== '\/insights'\) history\.replaceState\(null, '', '\/insights'\);/);
  assert.match(readUrl, /if \(location\.pathname !== '\/dashboard'\) history\.replaceState\(null, '', '\/dashboard' \+ location\.search\);/);
  // the empty states
  assert.match(render, /runs\.length \? '' : '<p class="insmsg">The run log is empty\. Run <code>node apps\/dashboard\/insights\.mjs --migrate<\/code> once to add the old runs\.<\/p>'/);
  assert.match(page, /const insEmpty = '<p class="dim insnone">No runs in this period\.<\/p>';/);
  for (const panel of ['insWeekPanel', 'insPhasePanel', 'insProjPanel']) assert.match(fn(panel), /return insEmpty;/, panel + ' says "No runs in this period."');
  // one click on either label goes to the other page
  const topMenu = readFileSync(path.join(path.dirname(SCRIPT), 'page/js/shell/top-menu.js'), 'utf8');
  const sw2 = pageBlock(topMenu, "byId('home').addEventListener('click'", '});');
  assert.doesNotMatch(sw2, /if \(!e\.target\.closest\('a'\) \|\| !plainClick/, 'a click on the box (the label behind lies behind it in 3D) switches too');
  assert.match(sw2, /open\(routerState\.pageNow === 'insights' \? '\/dashboard' : '\/insights', '_blank'\)/);
  assert.match(sw2, /byId\('home'\)\.classList\.add\('anim'\);\n\s+routerState\.pageNow === 'insights' \? showDashboard\(\) : showInsights\(\);/);
  assert.match(topMenu, /const plainClick = \(e\) => !\(e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.button\);/, '⌘, Ctrl or Shift opens the page in a new tab');
  assert.match(page, /const saveInsF = \(\) => \{ try \{ localStorage\.setItem\('dash-insights'/);
});

test('the page: the run panels of Insights, the project picker on Insights and the PR open time', async () => {
  const filters = readFileSync(new URL('../page/js/stats/filters.js', import.meta.url), 'utf8').replace(/\binsState\./g, '').replace(/\bctx\./g, '');
  const page = ((await pageText()) + '\n' + statsSource() + '\n' + readFileSync(new URL('../page/js/checklist/panel.js', import.meta.url), 'utf8')).replace(/\binsState\./g, '').replace(/\bctx\./g, '') + '\n' + filters + '\n' + readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const server = readFileSync(SCRIPT, 'utf8');
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  const render = fn('renderInsights');
  // the panels after the top row: Most expensive runs and Speed side by side, then the three quality panels
  assert.match(render, /panel\('w6', 'Most expensive runs'/);
  assert.match(render, /panel\('w6', 'Speed'/);
  for (const t of ['Plans pipeline', 'Run outcomes', 'Quota and forecast', 'Waiting for you', 'Scout']) assert.doesNotMatch(render, new RegExp("'" + t + "'"), t + ' is gone');
  const titles = ['Most expensive runs', 'Speed', 'Review rounds', 'Findings', 'Revert checks'];
  const at = titles.map((t) => render.indexOf("'" + t + "'"));
  assert.ok(at.every((i) => i > 0), 'every panel is drawn: ' + at.join(', '));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'in order');
  // the quality panels: their sub line is the insHave() text, and the bar colours exist
  assert.ok(render.includes('const qr = insRounds(rs), qf = insFindings(rs), qv = insReverts(rs);'), 'the quality sums count rs: the period, the chips and the picker');
  assert.match(readFileSync(new URL('../routes/watcher.mjs', import.meta.url), 'utf8'), /if \(r\.upgraded > 0\) console\.log\(`watcher: insights: \$\{r\.upgraded\} runs upgraded to the new line format`\);/);
  assert.match(render, /const sub = \(q\) => '<span class="dim">' \+ esc\(insHave\(q\.have, q\.of\)\) \+ '<\/span>';/);
  for (const [t, f, q] of [['Review rounds', 'insRoundPanel', 'qr'], ['Findings', 'insFindPanel', 'qf'], ['Revert checks', 'insRevertPanel', 'qv']])
    assert.ok(render.includes("panel('w4', '" + t + "', " + f + '(' + q + '), sub(' + q + '))'), t);
  const css = pageCss();
  assert.match(css, /\.inshb\.warn \.bar i \{ background:var\(--warn\); \}/);
  assert.match(css, /\.inshb\.bad \.bar i \{ background:var\(--bad\); \}/);
  // the header project picker: the chips are the names of the pick, and every sum leaves out the names outside it
  assert.match(page, /const insChipNames = \(\) => insNames\(\)\.filter\(\(n\) => scopeHas\(projScope, n, state\)\);/);
  assert.match(render, /const all = insNames\(\), names = insChipNames\(\);/);
  assert.match(render, /insHidden = \[\.\.\.off, \.\.\.all\.filter\(\(n\) => !names\.includes\(n\)\)\];/);
  assert.match(render, /insPick\(runs, \{ span, off: insHidden \}\)/);
  assert.match(render, /look = \(n\) => insLook\(n, all\)/);
  // the PR panels show only the projects that have a chip: a project that /api/state has before the next /api/insights answer is left out
  assert.match(render, /const pickPlans = plans\.filter\(\(p\) => names\.includes\(p\.project\)\);/);
  assert.match(render, /insPrToMerge\(pickPlans, \{ span, off: insHidden \}\)/);
  const click = pageBlock(page, "byId('insights').addEventListener('click'", '\n});');
  assert.equal(click.split('insChipNames()').length - 1, 2, 'both chip branches use the chips that show');
  assert.doesNotMatch(click, /insNames\(\)/);
  assert.match(readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8'), /if \(routerState\.pageNow === 'insights' && ctx\.insData\) ctx\.renderInsights\(\);/);
  // a PR that opens or merges, or a new pick, draws Insights again
  const key = pageBlock(page, 'const insPrKey = () =>', ';\n');
  for (const k of ['projScope', 'archived', 'isDraft', 'createdAt', 'mergedAt']) assert.match(key, new RegExp(k), 'insPrKey holds ' + k);
  // a project that joins or leaves the picked group changes the chips, so the group of each project is in the key too
  assert.match(key, /state\.map\(\(s\) => s\.name \+ ':' \+ \(s\.group \|\| ''\)\)/);
  // the server: the plan PR has the time it opened; PR_JQ reads it once, the watcher adds only the change time
  const ghLists = readFileSync(new URL('../routes/gh-lists.mjs', import.meta.url), 'utf8');
  assert.match(pageBlock(ghLists, 'const PR_JQ', 'const listPrs'), /createdAt: \.created_at/);
  assert.match(pageBlock(ghLists, 'const refreshPrList', 'const prsFor'), /createdAt: p\.createdAt \|\| null \};/);
  assert.doesNotMatch(/^const WATCH_PR_JQ = .*$/m.exec(readFileSync(new URL('../routes/watcher-conditions.mjs', import.meta.url), 'utf8'))[0], /createdAt/);
});

