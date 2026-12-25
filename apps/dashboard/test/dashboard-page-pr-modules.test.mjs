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

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

import { ckSprintParts, sprintItem, sprintPage } from './dashboard-page-helpers.mjs';

// the PR body functions of the page, cut out and run with a fake localStorage and the renderer module
const prPage = (store = {}) => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'pr', 'body-sections.js'), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const selectedSrc = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'pr', 'selected-lines.js'), 'utf8');
  const pick = (re) => { const m = selectedSrc.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pageBlock(readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8'), 'let prSecOpen = {};', '} catch {}') + '} catch {}',
    pick(/^function splitPrBody\(body\) \{[\s\S]*?\n\}$/m),
    src.slice(src.indexOf('const savePrSec'), src.indexOf('// --- end pr body sections ---'))].join('\n');
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  return new Function('localStorage', 'inline', 'md', 'prImgSrc', 'mdState', body + '\nreturn { inline, md, prImgSrc, splitPrBody, prSections, checksTone, prTaskRender, prBodyHtml, prLabelNotes,' +
    ' prSecIsOpen, savePrSec, secs: () => prSecOpen, setPr: (v) => { mdState.prImg = v; }, setIssues: (v) => { mdState.issues = v; } };')(
    ls, mdM.inline, mdM.md, mdM.prImgSrc, mdM.mdState);
};
const PR_ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001';
const PR_ASSET = 'https://github.com/user-attachments/assets/' + PR_ID;
const FENCE3 = '`'.repeat(3);
// a body in the evidence-first order (made-up text)
const NEW_PR_BODY = [
  '## Summary', 'Adds a status filter to the list of acme/web.', '',
  '## Screens', '### 1. The list filters by status (#31)', '**Before:**', '![Before: the list has no filter](' + PR_ASSET + ')', '',
  '<!-- decision-sheet:start v1 -->', '## Needs you', 'Needs you: none.', '<!-- decision-sheet:end -->', '',
  '## Findings', 'None', '',
  '## Architecture', FENCE3 + 'text', 'apps/web/ (changed)', '## not a heading', FENCE3, '',
  '## After merge', 'Ask ana-po to check the list.', '',
  'Checks: 1 failed: unit tests', '',
  '<details>', '<summary>Checks and details</summary>', '',
  '### Plan', '`.plans/done/20261201-090000-invoice-filter.md`', '',
  '<!-- decision-sheet:start v1 part=2 -->', '## Decided by policy', '- [x] 1. Decided in the plan: filter resets on page change.',
  '<!-- decision-sheet:end -->', '', '</details>',
].join('\n');

test('the page: prSections splits the evidence-first body, and an older body keeps the old layout', () => {
  const t = prPage();
  const items = t.prSections(NEW_PR_BODY);
  const real = items.filter((i) => i.kind !== 'text');
  assert.deepEqual(real.map((i) => i.kind), ['sec', 'sec', 'sec', 'sec', 'sec', 'sec', 'checks', 'fold']);
  assert.deepEqual(real.filter((i) => i.kind === 'sec').map((i) => i.title), ['Summary', 'Screens', 'Needs you', 'Findings', 'Architecture', 'After merge']);
  assert.deepEqual(real.filter((i) => i.dec).map((i) => i.title), ['Needs you']);
  const fold = real.find((i) => i.kind === 'fold');
  assert.equal(fold.title, 'Checks and details');
  assert.doesNotMatch(fold.src, /<details|<summary|<\/details>/);
  assert.match(fold.src, /## Decided by policy/);
  assert.match(real[4].src, /## not a heading/);
  for (const s of real.filter((i) => i.kind === 'sec')) assert.ok(!s.src.includes('## ' + s.title), s.title);
  assert.equal(real[6].text, 'Checks: 1 failed: unit tests');
  // a section after the fold is one more section
  const more = t.prSections(NEW_PR_BODY + '\n\n## Defects in other repos\n- D1 open.').filter((i) => i.kind !== 'text');
  assert.deepEqual(more.map((i) => i.kind).slice(-2), ['fold', 'sec']);
  assert.equal(more.at(-1).title, 'Defects in other repos');
  // CRLF line ends give the same parts
  const crlf = t.prSections(NEW_PR_BODY.replace(/\n/g, '\r\n'));
  assert.deepEqual(crlf.map((i) => [i.kind, i.title]), items.map((i) => [i.kind, i.title]));
  // older bodies: null, and splitPrBody still finds the decision box
  const old = ['## Summary', 'x', '## Plan', 'p', '## Verification', 'v', '## Browser test', 'b', '',
    '<!-- decision-sheet:start v1 -->', '## Your decisions', '- [ ] 1. Ok?', '<!-- decision-sheet:end -->', '## Open points', 'none'].join('\n');
  assert.equal(t.prSections(old), null);
  assert.ok(t.splitPrBody(old).dec.startsWith('<!-- decision-sheet:start v1 -->\n## Your decisions'));
  assert.equal(t.prSections('## Summary\n' + FENCE3 + '\n<details>\n<summary>Checks and details</summary>\n</details>\n' + FENCE3), null);
});

test('the page: prSections keeps indented fences and survives broken <details> tags', () => {
  const t = prPage();
  const fenced = NEW_PR_BODY.replace('## After merge', '  ' + FENCE3 + '\n## not a heading\n- [ ] 9. inside\n  ' + FENCE3 + '\n\n## After merge');
  const items = t.prSections(fenced).filter((i) => i.kind === 'sec');
  assert.equal(items.length, 6);
  const r = t.prTaskRender(true);
  t.prBodyHtml(t.prSections(fenced), r.render, (x, def) => def);
  assert.equal(r.count(), 1, 'the fenced box is code');
  // an opener with no match is text; the sections after it still split
  const broken = t.prSections('## Summary\nx\n<details>\n<summary>Old</summary>\n## Findings\nf\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>');
  const kinds = broken.map((i) => i.kind + ':' + (i.title || ''));
  assert.ok(kinds.includes('sec:Findings'), kinds.join(','));
  assert.ok(kinds.includes('fold:Checks and details'), kinds.join(','));
  // a stray </details> before the first heading is text, and the later fold still parses
  const stray = t.prSections('</details>\n## Summary\nx\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>');
  assert.equal(stray[0].kind, 'text');
  assert.match(stray[0].src, /<\/details>/);
  assert.equal(stray.at(-1).kind, 'fold');
  // a multi-line HTML comment never splits: its heading, Checks: line, fold and box stay hidden, as taskLines() skips them
  const hidden = ['## Summary', 'x', '<!--', '## Notes for reviewers', '- [ ] 9. hidden', 'Checks: all passed',
    '<details>', '<summary>Old</summary>', '</details>', '-->', '## Findings', '- [ ] 0. shown', 'Checks: all passed',
    '<details>', '<summary>Checks and details</summary>', '', 'z', '</details>'].join('\n');
  const parts = t.prSections(hidden);
  assert.deepEqual(parts.map((i) => i.kind + ':' + (i.title || '')), ['sec:Summary', 'sec:Findings', 'checks:', 'fold:Checks and details']);
  assert.match(parts[0].src, /Notes for reviewers/);
  const hr = t.prTaskRender(true);
  const out = t.prBodyHtml(parts, hr.render, (x, def) => true);
  assert.equal(hr.count(), 1, 'the box in the comment is not drawn');
  assert.doesNotMatch(out, /Notes for reviewers|hidden|&lt;!--/);
  assert.equal(t.prSections('## Summary\n<!--\n<details>\n<summary>Checks and details</summary>\n</details>\n-->'), null,
    'a Checks and details block inside a comment is not the evidence-first body');
  // a heading line that opens a comment, and a line that closes one comment and opens the next, never split;
  // a one-line comment in a title or the Checks: line is hidden
  const tail = '\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>';
  const opened = t.prSections('## Summary <!-- a\n## Hidden\n- [ ] 9. hidden\n--> x <!-- b\n## Hidden too\n-->\n## Findings <!-- c -->\nCheckS\nChecks: all passed <!-- d -->' + tail);
  assert.deepEqual(opened.map((i) => i.kind + ':' + (i.title || i.text || '')),
    ['text:', 'sec:Findings', 'checks:Checks: all passed', 'fold:Checks and details']);
  const or = t.prTaskRender(true);
  const oh = t.prBodyHtml(opened, or.render, () => true);
  assert.equal(or.count(), 0);
  assert.doesNotMatch(oh, /Hidden|&lt;!--/);
  assert.match(oh, /<h2[^>]*>Summary\s+x\s*</);
});

test('the page: a Needs you question keeps its indented "Why" fold in its section, and md draws it as a fold', () => {
  const t = prPage();
  const q = (n) => ['- [ ] ' + n + '. No rule: the run keeps D0 out. Keep it?', '', '  ✔ Tick = keep option A. Nothing else to do.', '',
    '  <details><summary>Why, with an example</summary>', '', '  **The facts.** Ana <img src=x onerror=alert(1)> opens D8.', '', '  1. Ana opens D8.', '', '  </details>', ''];
  const body = NEW_PR_BODY.replace('Needs you: none.', ['Status: 🔴 2 questions, then merge', '', 'Your path to merge:', '1. Answer the 2 questions below.', '',
    ...q(1), ...q(2)].join('\n'));
  const items = t.prSections(body);
  const need = items.find((i) => i.kind === 'sec' && i.title === 'Needs you');
  assert.ok(need && need.dec, 'Needs you is the decisions section');
  assert.equal((need.src.match(/^- \[ \]/gm) || []).length, 2, 'both questions stay in Needs you');
  assert.ok(!items.some((i) => i.kind === 'fold' && i.title === 'Why, with an example'), 'an indented fold is not a body fold');
  assert.ok(items.some((i) => i.kind === 'fold' && i.title === 'Checks and details'), 'the top-level fold still splits');
  const r = t.prTaskRender(true);
  const html = t.prBodyHtml(items, r.render, () => true);
  assert.equal(r.count(), 3, 'two questions and the policy box');
  assert.equal((html.match(/<details class="mdfold"><summary>Why, with an example<\/summary>/g) || []).length, 2);
  assert.equal((html.match(/<\/details>/g) || []).length, (html.match(/<details\b/g) || []).length, 'every fold is closed');
  assert.ok(!html.includes('<img src=x'), 'the text in a fold is still escaped');
  // md without breaks (chat text) keeps the tag as text; an unclosed fold is closed at the end
  assert.ok(!t.md('<details><summary>x</summary>\nhi').includes('<details'));
  assert.match(t.md('<details><summary>x</summary>\nhi', true), /<\/details>$/);
  // a stray </details> with no open fold stays text
  assert.ok(!t.md('</details>', true).includes('</details>'));
});

test('the page: an open "Why" fold of the PR text stays open after a repaint', async () => {
  // two folds with the same title get their own keys, so each one keeps its state
  assert.deepEqual(mdM.foldKeys(['Why', 'Why', 'More']), ['Why\n1', 'Why\n2', 'More\n1']);
  assert.deepEqual(mdM.foldKeys([]), []);
  // drawPr opens the remembered folds again and records each toggle
  const app = (await (await get('/features/pr/view.js')).text());
  const draw = app.slice(app.indexOf('function drawPr('), app.indexOf('\n}\n', app.indexOf('function drawPr(')));
  assert.match(draw, /querySelectorAll\('details\.mdfold'\)/);
  assert.match(draw, /foldKeys\(/);
  assert.match(draw, /if \(prMdOpen\[key\]\) el\.open = true/);
  assert.match(draw, /prMdOpen\[key\] = el\.open/);
});

test('the page: checksTone colors the Checks: line', () => {
  const t = prPage();
  assert.equal(t.checksTone('Checks: all passed'), 'ok');
  assert.equal(t.checksTone('Checks: 5 passed, 1 skipped: Codex review'), 'warn');
  assert.equal(t.checksTone('Checks: 1 failed: unit tests'), 'bad');
  assert.equal(t.checksTone('Checks: 1 failed: unit tests; 1 skipped: Codex review'), 'bad');
  assert.equal(t.checksTone('Checks: unknown'), 'dim');
});

// the harnesses cut out one block each, so a name declared twice across the file passes them; the browser then runs no script at all
test('the page: main.js parses as a whole', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  // main.js and each section module of page/js/ (package.json "type": "module": node --check parses them as modules)
  const files = [path.join(dir, 'js/main.js'), ...readdirSync(path.join(dir, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, 'js', f))];
  assert.ok(files.length >= 2, 'main.js and at least one module of page/js/');
  // and each page file of features/ (an import plus a let of one name stops the whole page)
  const feat = path.join(path.dirname(SCRIPT), 'features');
  const featFiles = readdirSync(feat, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join(feat, f));
  assert.ok(featFiles.some((f) => f.endsWith(path.join('chat', 'panel.js'))), 'features/chat/panel.js is checked');
  files.push(...featFiles);
  for (const file of files) assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), file);
});

// ---- page modules: the page shell loads /page/js/main.js, and main.js imports the section modules of page/js/ ----
const PAGE_DIR = path.join(path.dirname(SCRIPT), 'page');

test('page modules: the page shell loads /page/js/main.js as a module and holds no script of its own', async () => {
  for (const p of ['/', '/insights', '/groups', '/dashboard']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    const html = await r.text();
    assert.ok(html.includes('<script type="module" src="/page/js/main.js"></script>'), p + ' loads /page/js/main.js');
    assert.ok(!html.includes('<!--@JS-->') && !html.includes('<!--@CSS-->'), p + ': every mark is filled or gone');
    assert.ok(!html.includes('window.dashboard ='), p + ': the page script is not inline');
  }
});

test('page modules: /page/js/main.js is the filled page script, sent as JavaScript with no-cache', async () => {
  const r = await get('/page/js/main.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  const js = await r.text();
  assert.ok((await (await get('/page/js/shell/keys.js')).text()).includes('window.dashboard = {'));
  for (const mark of ["/*@BOOT*/''", '/*@RINGS*/{}', '/*@LEAD_SLUG*/', '/*@EVENTS_HEAD*/', '/*@CHAT_MODES*/[]']) assert.ok(!js.includes(mark), mark + ' is filled');
  assert.match(js, /const PAGE_BOOT = "\d+-\d+";/);
  // the chat modes are the list of features/chat/routes.mjs, not an empty or other list
  const src = /^\s*const CHAT_MODES = (\[[^\]]*\]);$/m.exec(readFileSync(path.join(path.dirname(SCRIPT), 'features/chat/routes.mjs'), 'utf8'));
  assert.ok(src, 'features/chat/routes.mjs has CHAT_MODES');
  const modes = JSON.parse(src[1].replace(/'/g, '"'));
  assert.ok(modes.length > 0);
  assert.ok(js.includes('const CHAT_MODES = ' + JSON.stringify(modes) + '.map('), 'main.js gets the chat modes of the server');
});

test('page modules: the ✕ close button of the side pane is bound with a listener that closes the log', () => {
  const html = readFileSync(path.join(PAGE_DIR, 'page.html'), 'utf8'), js = readFileSync(path.join(PAGE_DIR, '../features/chat/log.js'), 'utf8');
  assert.match(html, /<div id="logpane"[\s\S]*<button id="logClose">\{\{ico:x\}\}close<\/button>/, 'the side pane has the ✕ button with its id');
  assert.ok(js.includes("byId('logClose').addEventListener('click', () => closeLog());"), 'main.js binds it to closeLog()');
});

test('page modules: /page/js/insights-math.js is the file on disk, sent as JavaScript with no-cache', async () => {
  const r = await get('/page/js/insights-math.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.equal(await r.text(), "export * from '/features/insights/insights-math.js';\n");
});

test('page modules: one folder level is served with the same headers', async () => {
  const r = await get('/page/js/shell/router.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.equal(await r.text(), readFileSync(path.join(PAGE_DIR, 'js', 'shell', 'router.js'), 'utf8'));
  for (const url of ['/page/js/Shell/router.js', '/page/js/shell/deep/router.js', '/page/js/../shell/router.js'])
    assert.equal(await raw('GET', url, { Host: `127.0.0.1:${port}` }), 404, url);
});

test('page modules: the markdown and text modules are served', async () => {
  for (const f of ['markdown.js', 'text.js']) {
    const r = await get('/page/js/' + f);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8', f);
    assert.equal(await r.text(), readFileSync(path.join(PAGE_DIR, 'js', f), 'utf8'), f + ' is the file on disk');
  }
  // main.js imports both, and the served markdown.js imports text.js relative to itself (/page/js/text.js)
  const app = await (await get('/page/js/main.js')).text();
  assert.ok(app.includes("from './text.js';") && app.includes("from './markdown.js';"), 'main.js imports both modules');
  const served = await (await get('/page/js/markdown.js')).text();
  assert.ok(served.includes("from './text.js';"), 'markdown.js imports ./text.js');
});

test('page modules: every relative import of main.js and of page/js/ is served', async () => {
  const mods = [['/page/js/main.js', path.join(PAGE_DIR, 'js/main.js')],
    ...readdirSync(path.join(PAGE_DIR, 'js')).filter((f) => f.endsWith('.js')).map((f) => ['/page/js/' + f, path.join(PAGE_DIR, 'js', f)])];
  let n = 0;
  for (const [url, file] of mods) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/\bfrom '(\.\.?\/[^']+)'/g)) {
      const target = new URL(spec, 'http://x' + url).pathname;
      assert.equal((await get(target)).status, 200, url + ' imports ' + spec + ' (' + target + ')');
      n++;
    }
  }
  assert.ok(n >= 1, 'main.js imports at least one module');
});

test('page modules: only the page files are served, only with GET, and never a path outside page/js/', async () => {
  assert.equal((await get('/page/js/nope.js')).status, 404);
  assert.equal((await get('/page.html')).status, 404);
  assert.equal((await rtSend('POST', '/app.js', '{}')).status, 404, 'a GET row');
  // fetch cleans up the path before it sends it; raw() sends it as written, and the server's URL parse steps up
  assert.equal(await raw('GET', '/features/example/../x.js', { Host: `127.0.0.1:${port}` }), 404);
  assert.equal(await raw('GET', '/page/js/../server.mjs', { Host: `127.0.0.1:${port}` }), 404);
  assert.equal(await raw('GET', '/page/js/%2e%2e/server.mjs', { Host: `127.0.0.1:${port}` }), 404);
  // the same-origin check of the page
  assert.equal(await raw('GET', '/app.js', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example' }), 403);
});

test('page modules: page.html and main.js have no inline on…= handler (a module function is not a global)', () => {
  const re = /[" ]on(click|input|change|keydown|keyup|submit|load|error|mouse[a-z]+|focus|blur)=/;
  for (const f of ['page.html', 'js/main.js']) assert.doesNotMatch(readFileSync(path.join(PAGE_DIR, f), 'utf8'), re, f);
});

test('docs media script calls no page function', () => {
  const text = readFileSync(path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'docs-media.mjs'), 'utf8');
  assert.ok(!text.includes('openLauncherSetup('), 'page functions are not globals of a module page');
  assert.ok(!text.includes('refresh('), 'page functions are not globals of a module page');
});

test('the page: a section puts each bold label on its own line and folds the other customer-note locales', () => {
  const t = prPage();
  const body = ['## Summary', 'Adds a status filter.', '', '**Developer note:** The filter reads `status`.', '',
    '**Customer note (en):** The list has a filter.', '', '**Customer note (de):** Die Liste hat einen Filter.', '',
    '**Customer note (hr):** Popis ima filtar.', '', 'Checks: all passed', '<details>', '<summary>Checks and details</summary>', '',
    '**Plan:** in the fold', '', '</details>'].join('\n');
  const h = t.prBodyHtml(t.prSections(body), t.prTaskRender(true).render, () => true);
  assert.match(h, /<p>Adds a status filter\.<\/p>/);
  assert.match(h, /<div class="prnote"><div class="prnote-k">Developer note<\/div><p>The filter reads <code>status<\/code>\.<\/p><\/div>/);
  assert.match(h, /<div class="prnote-k">Customer note \(en\)<\/div><p>The list has a filter\.<\/p><\/div>\n<details class="prlangs"><summary>Customer note in de, hr<\/summary>/);
  assert.equal((h.match(/class="prlangs"/g) || []).length, 1);
  assert.ok(h.indexOf('Customer note in de, hr') < h.indexOf('Die Liste') && h.indexOf('Die Liste') < h.indexOf('Popis ima'));
  // the "Checks and details" fold stays as it is
  assert.match(h, /<p><b>Plan:<\/b> in the fold<\/p>/);
  // one customer note: no fold
  assert.doesNotMatch(t.prLabelNotes('<p><b>Customer note (en):</b> x</p>'), /prlangs/);
});

test('the page: prBodyHtml opens the sections, folds the block, keeps the saved choice and numbers the boxes in body order', () => {
  const t = prPage();
  const items = t.prSections(NEW_PR_BODY);
  const html = (isOpen) => t.prBodyHtml(items, t.prTaskRender(true).render, isOpen);
  const h = html((x, def) => ({ Architecture: false })[x] ?? def);
  const secs = h.match(/<details class="prsec[^>]*>/g);
  assert.equal(secs.length, 6);
  assert.deepEqual(secs.filter((s) => !/ open>$/.test(s)), ['<details class="prsec" data-sec="Architecture">']);
  assert.match(h, /<details class="prfold" data-sec="Checks and details"><summary>/);
  assert.deepEqual(h.match(/<details class="prsec prdec[^>]*>/g), ['<details class="prsec prdec" data-sec="Needs you" open>']);
  assert.match(h, /<div class="prchecks bad">Checks: 1 failed: unit tests<\/div>/);
  const all = html((x, def) => def);
  assert.equal((all.match(/<details class="prsec[^>]* open>/g) || []).length, 6);
  assert.doesNotMatch(all, /class="prfold"[^>]* open/);
  // box numbers: comment box not counted, fenced box is code, the fold after the sections
  const body = ['<!-- - [ ] 0. hidden -->', '## Summary', 'x', '<!-- decision-sheet:start v1 -->', '## Needs you', '- [ ] 1. Ok?',
    '<!-- note', '- [ ] hidden', '--> - [ ] 1b. after the comment',
    '<!-- decision-sheet:end -->', '## Architecture', FENCE3, '- [ ] code', FENCE3, 'Checks: all passed', '<details>',
    '<summary>Checks and details</summary>', '', '- [x] 2. a', '- [ ] 3. b', '', '</details>'].join('\n');
  const r = t.prTaskRender(true);
  const out = t.prBodyHtml(t.prSections(body), r.render, (x, def) => true);
  assert.deepEqual([...out.matchAll(/data-task="(\d+)"/g)].map((m) => m[1]), ['0', '1', '2', '3']);
  assert.ok(out.indexOf('1. Ok?') < out.indexOf('1b. after') && out.indexOf('1b. after') < out.indexOf('2. a'));
  assert.ok(!out.includes('hidden'));
  assert.equal(r.count(), 4);
  // the server's own taskLines() (features/pr/routes.mjs) counts the same boxes, on the lines that hold them
  const lines = body.split('\n');
  assert.deepEqual(taskLines(body).map((t) => lines[t.line].slice(t.at)), ['[ ] 1. Ok?', '[ ] 1b. after the comment', '[x] 2. a', '[ ] 3. b']);
});

test('the page: the saved section choice loads only a plain object and counts only own keys', () => {
  for (const bad of ['"x"', '[]', 'not json']) assert.deepEqual(prPage({ 'dash-pr-sections': bad }).secs(), {}, bad);
  const t = prPage({ 'dash-pr-sections': '{"constructor":false}' });
  assert.equal(t.prSecIsOpen('toString'), true, 'nothing saved: open');
  assert.equal(t.prSecIsOpen('constructor'), false);
  const store = {};
  const s = prPage(store);
  s.secs().Architecture = false;
  s.savePrSec();
  assert.equal(store['dash-pr-sections'], '{"Architecture":false}');
  assert.equal(prPage(store).prSecIsOpen('Architecture'), false);
});


test('page entry and compatibility URL serve the expected modules', async () => {
  const entry = await get('/page/js/main.js'), shim = await get('/app.js');
  assert.equal(entry.status, 200);
  assert.doesNotMatch(await entry.text(), /\/\*@/);
  assert.equal(shim.status, 200);
  assert.equal(shim.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(shim.headers.get('cache-control'), 'no-cache');
  assert.equal(await shim.text(), "import '/page/js/main.js';\n");
  const oldEntry = await get('/js/main.js');
  assert.equal(oldEntry.status, 200);
  assert.equal(oldEntry.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(oldEntry.headers.get('cache-control'), 'no-cache');
  assert.equal(await oldEntry.text(), "import '/page/js/main.js';\n");
  const oldModule = await get('/js/text.js');
  assert.equal(oldModule.status, 200);
  assert.equal(await oldModule.text(), readFileSync(path.join(PAGE_DIR, 'js/text.js'), 'utf8'));
});
