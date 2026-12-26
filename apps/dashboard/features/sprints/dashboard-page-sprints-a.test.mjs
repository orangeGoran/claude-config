import { pageCss } from '../../page/styles.mjs';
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
import { sameNameIn, writeVersioned } from '../../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from '../../test/dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from '../../test/dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

import { ckSprintParts, sprintItem, sprintPage } from '../../test/dashboard-page-helpers.mjs';
import { icon } from '../../page/js/icons.js';

test('the page: sprintShareText gives the sprint table as chat text, and the card has the copy buttons', () => {
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8');
  const m = src.match(/^function sprintShareText\(d\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has sprintShareText');
  const share = new Function(m[0] + '\nreturn sprintShareText;')();
  const d = { title: 'Sprint lang-demo', sub: '1/2 done · 3 h left', head: ['#', 'Item', 'Ticket', 'Repo', 'Plan', 'State', 'Waits for'], rows: [
    { cells: ['1', 'Picker', '#41', '@acme-web', 'picker', '✓ done', ''], bucket: 'done', next: false },
    { cells: ['10', 'Login', '#42', '@acme-api', 'no plan: @acme-api', 'needs plan', 'a plan from the acme-api lead'], bucket: 'plan', next: true }] };
  assert.equal(share(d), ['Sprint lang-demo — 1/2 done · 3 h left', '1. #41 Picker @acme-web — ✓ done', '   Plan: picker',
    '👉 10. #42 Login @acme-api — needs plan', '   Plan: no plan: @acme-api', '   Waits for: a plan from the acme-api lead'].join('\n'));
  assert.equal(share({ ...d, sub: '', rows: [] }), 'Sprint lang-demo');
  assert.equal(share({ ...d, rows: [], status: 'The sprint needs 1 more run.' }), 'Sprint lang-demo — 1/2 done · 3 h left\nThe sprint needs 1 more run.\n');
  // the buttons sit above the table of an active sprint
  const h = sprintPage().sprintBoxHtml([sprintItem()], +new Date(2026, 11, 1, 15, 0));
  assert.ok(h.includes('<div class="ck-tt-tools"><button class="mini" data-sprint-copy="img"') && h.includes('data-sprint-copy="text"'));
  assert.ok(h.indexOf('data-sprint-copy') < h.indexOf('<table class="ck-tt">'));
});

test('the page: a sprint with a label record gets the label button and the label error; a sprint with none gets neither', () => {
  const now = +new Date(2026, 11, 1, 15, 0);
  const url = 'https://github.com/search?type=issues&q=label%3A%22sprint%3Ademo%22';
  const h = sprintPage().sprintBoxHtml([sprintItem({ label: { name: 'sprint:demo', url, count: 2, error: 'HTTP 403: <Forbidden>' } })], now);
  assert.ok(h.includes('data-sprint-label="' + url.replace(/&/g, '&amp;') + '"'), 'the button has the search address');
  assert.ok(h.includes('title="Open the 2 tickets with the label sprint:demo on GitHub"'));
  assert.ok(h.includes('<span class="bad">label: HTTP 403: &lt;Forbidden&gt;</span>'), 'the error is escaped');
  assert.ok(h.indexOf('data-sprint-label') < h.indexOf('<table class="ck-tt">'));
  const none = sprintPage().sprintBoxHtml([sprintItem()], now);
  assert.ok(!none.includes('data-sprint-label') && !none.includes('label: '));
});

test('the page: sprintShareData takes the status sentence from the progress line, which the card does not show', () => {
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8');
  const m = src.match(/^function sprintShareData\(card\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'sprint-share.js has sprintShareData');
  const data = new Function('ckCellText', m[0] + '\nreturn sprintShareData;')(() => '');
  const el = (text, extra = {}) => ({ textContent: text, ...extra });
  const parts = { '.ck-sp-name': el('lang-demo'), '.ck-pills-r': el('0/4 done · 1 to merge'), '[data-sprint-status]': el('', { dataset: { sprintStatus: 'No more runs to start. 1 PR from finished runs is waiting for your merge.' } }) };
  const card = { querySelector: (sel) => parts[sel] || null, querySelectorAll: () => [] };
  const d = data(card);
  assert.equal(d.status, 'No more runs to start. 1 PR from finished runs is waiting for your merge.');
  assert.equal(d.sub, '0/4 done · 1 to merge');
  delete parts['[data-sprint-status]'];
  assert.equal(data(card).status, '', 'a card with no tickets has no sentence');
});

test('the page: the Ticket cell of a sprint row links to the GitHub issue and shows only #n', () => {
  const t = sprintPage();
  t.setState([{ name: 'acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' }]);
  const tickets = [
    { ref: 'example/acme-api#41', label: 'Full ref', projects: ['acme-api'], done: false, alsoIn: [], plans: [] },
    { ref: '#42', label: 'Bare ref of a known repo', projects: ['acme-web'], done: false, alsoIn: [], plans: [] },
    { ref: '#50', label: 'Bare ref, no repo', projects: [], done: false, alsoIn: [], plans: [] },
  ];
  const h = t.sprintBoxHtml([sprintItem({ tickets, checkpoints: [] })], +new Date(2026, 11, 1, 15, 0));
  assert.ok(h.includes('<td class="ck-tk-ref"><a href="https://github.com/example/acme-api/issues/41" target="_blank" rel="noopener" title="example/acme-api#41">#41</a></td>'), 'a full ref links by its own repo');
  assert.ok(h.includes('<td class="ck-tk-ref"><a href="https://github.com/example/acme-web/issues/42" target="_blank" rel="noopener" title="#42">#42</a></td>'), 'a bare ref links by its project');
  assert.ok(h.includes('<td class="ck-tk-ref">#50</td>'), 'no address: plain text');
});

test('the page: an active sprint card has Pause; a paused one has Resume, its Next card, and End in the ⋯ menu', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  const h = t.sprintBoxHtml([sprintItem()], now);
  assert.ok(h.includes('<button class="mini" data-sprint-act="paused" data-sprint="lang-demo">' + icon('pause') + 'Pause</button>'));
  const p = t.sprintBoxHtml([sprintItem({ status: 'paused' })], now);
  assert.ok(p.includes('<span class="chip warn">paused</span>'));
  assert.ok(!p.includes('data-sprint-act="paused"'), 'no Pause on a paused sprint');
  assert.ok(p.includes('<button class="mini primary" data-sprint-act="active" data-sprint="lang-demo">' + icon('play') + 'Resume</button>'));
  assert.ok(p.includes('<div class="ck-nx-say">Paused: its plans do not start and the conductor gives it no new work.'), 'the Next card says what the pause does');
  assert.ok(p.includes('<table class="ck-tt">'), 'the ticket table stays');
  assert.ok(p.includes('data-sprint-act="ended" data-sprint="lang-demo">End sprint…</button>'));
  assert.equal(t.sprintBoxHtml([sprintItem({ status: 'ended' })], now), '', 'an ended sprint gets no card');
});

test('the page: sprintBoxHtml shows a sprint card: header, pills, progress, time line, Next card, ticket table, footer, escaped', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);   // after the missed 14:00 checkpoint, 3 h before the deadline
  const h = t.sprintBoxHtml([sprintItem()], now);
  // one sprint: no count and no state heading; the card is always open (no fold)
  assert.ok(h.startsWith('<div class="ck-sprints" id="ckSprints"><h3 class="ck-vh">Sprints</h3><div class="ck-box ck-sprint ck-spf"><div class="ck-sp-top"><div class="ck-sp-head">'), h.slice(0, 300));
  assert.ok(!h.includes('data-ckfold="sp:') && !h.includes('ck-sp-brief'), 'no fold and no brief line');
  // the header: name (a click copies it) with its status dot, status, priority and time left, the missed checkpoint, ✎ Edit and the ⋯ menu
  assert.ok(h.includes('<span class="ck-sp-name" role="button" tabindex="0" data-sprint-name="lang-demo" title="Click to copy the sprint name"><i class="ck-sdot ok" aria-hidden="true"></i><span class="ck-sp-nm">lang-demo</span></span><span class="chip ok">active</span><span class="ck-sp-meta">priority 1 · 3 h left</span>'));
  assert.ok(h.includes('<span class="ck-sp-meta bad">#41 missed</span>'));
  assert.ok(h.includes('data-sprint-act="open"'));
  assert.match(h, /<details class="ck-menu"><summary class="mini" title="More actions" aria-label="More actions for sprint lang-demo"><svg class="ico solo"[^>]*>[\s\S]*?<\/svg><\/summary><div class="ck-menu-pop"><button class="mini ck-danger" data-sprint-act="ended" data-sprint="lang-demo">End sprint…<\/button>/);
  assert.ok(!h.includes('data-sprint-act="confirm"'), 'no Confirm on an active sprint');
  assert.ok(!h.includes('data-sprint-act="discard"'), 'no Discard on an active sprint');
  // a proposed sprint: the ⋯ menu discards it instead of ending it
  const ph = t.sprintBoxHtml([sprintItem({ status: 'proposed' })], now);
  assert.ok(ph.includes('<div class="ck-menu-pop"><button class="mini ck-danger" data-sprint-act="discard" data-sprint="lang-demo">Discard proposal…</button></div>'));
  assert.ok(!ph.includes('data-sprint-act="ended"'), 'no End on a proposed sprint');
  // the pills: All and one per section that has tickets, with the done count on the right
  assert.ok(h.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-sprint-tab="all" data-sprint="lang-demo">All (4)</button>'));
  assert.ok(h.includes('data-sprint-tab="you" data-sprint="lang-demo">Needs you (1)</button>') && h.includes('data-sprint-tab="plan" data-sprint="lang-demo">Needs plan (2)</button>') &&
    h.includes('data-sprint-tab="done" data-sprint="lang-demo">Done (1)</button>') && !h.includes('data-sprint-tab="going"'), 'no pill for an empty section');
  // no open PR and no run to start (the tickets with no plan name no repo): only the done count
  assert.ok(h.includes('<span class="ck-pills-r">1/4 done</span>'));
  // progress: 1 of 4 done (25 %), #42 has a plan that is not done (25 % in progress)
  assert.ok(h.includes('aria-valuemax="4" aria-valuenow="1"'));
  assert.ok(h.includes('<i class="ck-bar-done" style="width:25.0%"></i><i class="ck-bar-go" style="left:25.0%;width:25.0%"></i>'));
  // the time line: ✗ for the missed checkpoint, ○/◎/! for the ones ahead, and the now mark
  assert.ok(h.includes('<div class="ck-now"'));
  assert.ok(h.includes('<span class="ck-dot bad" aria-hidden="true">' + icon('x', 'solo') + '</span><span class="ck-mk-t" title="#41">#41 · 14:00</span><span class="ck-mk-s bad">missed 14:01</span>'));
  assert.ok(h.includes('<span class="ck-mk-t" title="#41, #42, #50, #51">deadline · 18:00</span><span class="ck-mk-s">in 3 h</span>'), 'the deadline is 3 h ahead: ◎, not "soon"');
  // a checkpoint of many tickets: short refs (#n), at most 3 and "+n", the full list in the title
  const refs = ['example/acme-web#1126', 'example/acme-web#519', 'example/acme-web#200', 'example/acme-web#129', '#7'];
  const many = t.sprintBoxHtml([sprintItem({ checkpoints: [{ ...sprintItem().checkpoints[0], refs }, sprintItem().checkpoints[1]] })], now);
  assert.ok(many.includes('<span class="ck-mk-t" title="' + refs.join(', ') + '">#1126, #519, #200 +2 · 14:00</span>'), 'a long checkpoint label is short');
  assert.ok(!h.includes('✗ deadline'), 'a checkpoint ahead is never shown as failed');
  const soon = t.sprintBoxHtml([sprintItem()], +new Date(2026, 11, 1, 16, 30));
  assert.ok(soon.includes('<span class="ck-dot warn" aria-hidden="true">!</span><span class="ck-mk-t" title="#41, #42, #50, #51">deadline · 18:00</span><span class="ck-mk-s warn">in 1 h 30 min</span>'));
  // the Next card (#42 needs you) comes before the table, and its row is marked
  assert.ok(h.includes('<div class="ck-nx ck-nx-t"><div class="ck-nx-top"><span class="ck-nx-tag">Next · item 2</span>' +
    '<span class="ck-tk-ref">#42</span><b class="ck-nx-l">Language picker</b><span class="ck-nx-who warn">you</span></div><div class="ck-nx-say">Plan “a42” needs you.</div>'));
  assert.ok(h.indexOf('class="ck-nx ck-nx-t"') < h.indexOf('<table class="ck-tt">'));
  assert.ok(h.includes('<thead><tr><th>#</th><th>Item</th><th>Ticket</th><th>Repo</th><th>Plan</th><th>State</th><th>Waits for</th></tr></thead>'));
  // one row per ticket in the sprint's order, not grouped by state
  const at = (x) => h.indexOf(x);
  assert.ok(at('<td class="ck-tk-ref">#41</td>') < at('<td class="ck-tk-ref">#42</td>') && at('<td class="ck-tk-ref">#42</td>') < at('<td class="ck-tk-ref">#50</td>'));
  assert.ok(h.includes('<tr class="ck-tr ck-tr-you ck-tr-next"><td class="ck-tk-n">2</td>'), 'the Next ticket row is marked');
  // #41 is done: its plans are done, so the Plan cell gives their count, State ✓ done, no Waits for
  assert.ok(h.includes('<tr class="ck-tr ck-tr-done"><td class="ck-tk-n">1</td><td class="ck-tk-l">Language support</td><td class="ck-tk-ref">#41</td>' +
    '<td class="ck-tk-repo"><span class="ppill">acme-api</span><span class="ppill">acme-web</span></td><td class="ck-tk-plan"><span class="dim">1 done plan</span></td>' +
    '<td class="ck-tk-st"><span class="chip ok">✓ done</span></td><td class="ck-tk-w"></td></tr>'));
  // #50 has no plan: needs plan, and Waits for says who writes it
  assert.ok(h.includes('<td class="ck-tk-ref">#50</td><td class="ck-tk-repo"></td><td class="ck-tk-plan"><span class="dim">no plan yet</span></td><td class="ck-tk-st"><span class="chip warn">needs plan</span></td>' +
    '<td class="ck-tk-w"><span class="dim">a plan from its lead</span> <button class="mini" data-sprint-done="1"'), 'a ticket with no @project names no repo; a live sprint offers Mark done');
  assert.ok(h.includes('data-sopen="acme-api/a42" title="a42">a42</a>'), 'a plan with no title shows its slug');
  const titled = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[1], plans: [{ project: 'acme-api', slug: '20261204-115508-picker-ui-42', title: 'Picker <b>UI</b>', step: 'running', pr: { number: 7, url: 'https://example.test/pull/7' } }] }] })], now);
  assert.ok(titled.includes('data-sopen="acme-api/20261204-115508-picker-ui-42" title="Picker &lt;b&gt;UI&lt;/b&gt;">picker-ui-42</a> <a class="dim" href="https://example.test/pull/7" target="_blank" rel="noopener">#7</a>'),
    'the plan shows its short name (no time stamp), the title as tooltip, and links its PR');
  assert.ok(titled.includes('<td class="ck-tk-st"><span class="chip warn">running</span></td>'), 'in progress names the step');
  // #41 of two repos with only an api plan that is not done yet: needs a plan, and the Plan cell names the repo with no plan
  const half = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[0], done: false, plans: [{ project: 'acme-api', slug: 'a41', step: 'planned', pr: null }] }] })], now);
  assert.ok(half.includes('<span class="ck-tk-p dim">no plan: <span class="ppill">acme-web</span></span>'));
  assert.ok(half.includes('<td class="ck-tk-w"><span class="dim">a plan from the acme-web lead</span> <button class="mini" data-sprint-done="1"'));
  // plans all done, ticket not done: waits for merge; done plans with PRs show the merged PR links
  const merged = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[1], plans: [{ project: 'acme-api', slug: 'a42', step: 'done', pr: { number: 9, url: 'https://example.test/pull/9' } }] }] })], now);
  assert.ok(merged.includes('<span class="dim">merged:</span> <a href="https://example.test/pull/9" target="_blank" rel="noopener">#9</a>') && merged.includes('<span class="chip warn">waits for merge</span>'));
  // the conductor's note fills Waits for, with its time; escaped
  const noted = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[2], note: { text: 'merge after <b>#41</b>', at: new Date(2026, 11, 1, 13, 5).toISOString() } }] })], now);
  assert.ok(noted.includes('<td class="ck-tk-w">merge after &lt;b&gt;#41&lt;/b&gt; <span class="dim">· 13:05</span> <button class="mini" data-sprint-done="1"'));
  // a filter shows the rows of one state; a filter whose state has no ticket shows all
  t.ckSprintTab.set('lang-demo', 'plan');
  const f = t.sprintBoxHtml([sprintItem()], now);
  assert.ok(f.includes('<td class="ck-tk-ref">#50</td>') && !f.includes('<td class="ck-tk-ref">#42</td>') && !f.includes('<td class="ck-tk-ref">#41</td>') && f.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-sprint-tab="plan"'));
  t.ckSprintTab.set('lang-demo', 'failed');
  assert.ok(t.sprintBoxHtml([sprintItem()], now).includes('<td class="ck-tk-ref">#42</td>'), 'an empty state filter shows all');
  t.ckSprintTab.clear();
  // the footer: holds and cut rule, the deadline and "everything else"
  assert.ok(h.includes('<div class="ck-sp-foot"><details><summary>Holds (1) and cut rule</summary>') && h.includes('Do not merge acme-web #41 before acme-api #41'));
  assert.ok(h.includes('<span class="ck-sp-dl">deadline 2026-12-01 18:00 · everything else waits · on the base branch</span></div></div>'), 'a live sprint with no branch says so');
  // Confirm only before the first checkpoint time (the server refuses it later): 10:00, before the 14:00 checkpoint
  const early = +new Date(2026, 11, 1, 10, 0);
  const p = t.sprintBoxHtml([sprintItem({ status: 'proposed' })], early);
  assert.ok(!t.sprintBoxHtml([sprintItem({ status: 'proposed' })], now).includes('data-sprint-act="confirm"'), 'no Confirm after a checkpoint time');
  assert.ok(p.includes('chip warn">proposed') && p.includes('<button class="mini primary" data-sprint-act="confirm" data-sprint="lang-demo" title="Start the sprint: makes sprint/lang-demo in each repo of the group, then the conductor begins work.">Confirm</button>'));
  // a proposed sprint says in one line what Confirm does: its ticket count, whether other plans wait, and the branch
  assert.ok(p.includes('Confirm</button> <button class="mini" data-sprint-act="discard" data-sprint="lang-demo">Discard…</button></div><div class="ck-confirm" role="note"><span class="ck-i" aria-hidden="true">' + icon('info', 'solo') + '</span> Confirm starts the sprint: the conductor begins work on these 4 tickets in this order, and their plans start before other plans, which wait until the sprint ends. You push the plans and merge the PRs; each step that needs you shows in Needs you now. The dashboard makes the branch sprint/lang-demo in each repo of the group; the plans run and open PRs there, and the base branch stays clean until the merge-back.</div></div>'), 'Confirm and its info line are in the Next card');
  assert.equal(p.split('data-sprint-act="confirm"').length, 2, 'one Confirm button');
  assert.ok(!p.includes('on the base branch'), 'a proposed sprint does not say base branch: Confirm makes its branch');
  assert.ok(!p.includes('Waiting for Confirm'), 'no waiting plans: no such group');
  const runs = t.sprintBoxHtml([sprintItem({ status: 'proposed', everythingElse: 'runs',
    others: [{ project: 'acme-web', slug: 'w1', title: 'Web one' }, { project: 'acme-web', slug: 'w2', title: '' }] })], early);
  assert.ok(runs.includes('and their plans start before any other plans. You push the plans and merge the PRs;'));
  // the plans that name a proposed sprint wait for its Confirm: one heading, no "not active" warning per plan
  assert.ok(runs.includes('<div class="ck-other-h"><b>Waiting for Confirm (2)</b> <span class="dim">these plans name this sprint but no ticket of it; they can launch after Confirm</span></div>'));
  // a waiting plan that already shows under its ticket is not listed again
  const dup = t.sprintBoxHtml([sprintItem({ status: 'proposed', others: [{ project: 'acme-api', slug: 'a42', title: '' }] })], now);
  assert.ok(!dup.includes('Waiting for Confirm') && dup.split('data-sopen="acme-api/a42"').length === 2);
  assert.ok(runs.includes('<div class="ck-row ck-other ck-wait"><span class="ppill">acme-web</span><a href="#" data-sopen="acme-web/w1">Web one</a></div>') && !runs.includes('which is not active'));
  assert.ok(!t.sprintBoxHtml([sprintItem()], now).includes('ck-confirm'), 'an active sprint has no Confirm list');
  assert.ok(!p.includes('ck-nx ck-nx-t') && p.includes('<div class="ck-nx">'), 'a proposed sprint marks no ticket as next');
  const e = t.sprintBoxHtml([sprintItem({ status: 'proposed', errors: ['checkpoint #99: <b>x</b>'] })], now);
  assert.ok(!e.includes('data-sprint-act="confirm"'), 'no Confirm with errors');
  assert.ok(e.includes('<div class="bad">checkpoint #99: &lt;b&gt;x&lt;/b&gt;</div>'));
  const bad = '<b>x</b>';
  const x = t.sprintBoxHtml([sprintItem({ name: bad, goal: bad, cut: bad, holds: [bad], tickets: [{ ...sprintItem().tickets[2], label: bad }] })], now);
  assert.ok(!x.includes('<b>x</b>') && x.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.equal(t.sprintBoxHtml([], now), '');
  assert.equal(t.sprintBoxHtml([sprintItem({ status: 'ended' })], now), '', 'an ended sprint is only in the history');
  // the go plans that the sprint holds
  const go = [{ project: 'acme-web', slug: 'footer', held: 'sprint lang-demo is active and everything else waits: put the plan in a sprint, or start it by hand' },
    { project: 'acme-web', slug: 'other', held: 'parked' }];
  const held = t.sprintBoxHtml([sprintItem()], now, go);
  assert.ok(held.includes('<summary>Held by this sprint (1 plan)</summary>') && held.includes('data-sopen="acme-web/footer"') && !held.includes('acme-web/other'));
  // a plan that names a missing sprint shows its warning (its title) with no active or proposed sprint
  const miss = t.sprintBoxHtml([{ name: 'gone', status: 'missing', others: [{ project: 'acme-api', slug: 'p1', title: 'Plan one' }] }], now);
  assert.ok(miss.includes('>Sprints</h3>') && miss.includes('<span class="chip bad">missing</span>') && miss.includes('data-sopen="acme-api/p1">Plan one</a> <span class="dim">names sprint gone, which has no file: the plan gets no sprint priority. Fix its Sprint line.</span>'));
  const endedOther = t.sprintBoxHtml([sprintItem({ status: 'ended', others: [{ project: 'acme-api', slug: 'p2', title: '' }] })], now);
  // the warning says what the Sprint line of an ended sprint costs and what to do
  assert.ok(endedOther.includes('names the ended sprint lang-demo: the plan gets no sprint priority. Move it to an active sprint or remove its Sprint line.'));
  // an ended sprint with a live plan: the warning, then a closed fold with its table and the copy buttons, but no Next card and no End or Edit
  const [endedHead, endedFold = ''] = endedOther.split('<details class="ck-sp-more"');
  assert.ok(endedHead.includes('data-sopen="acme-api/p2">p2</a>') && !endedHead.includes('ck-bar') && !endedHead.includes('ck-tt'), 'the warning comes first, the table only in the fold');
  assert.ok(endedFold.startsWith(' data-ckfold="sprint:lang-demo"><summary>Show the sprint (4 tickets)</summary>'), 'the fold is closed by default and counts the tickets');
  assert.ok(endedFold.includes('class="ck-bar"') && endedFold.includes('<table class="ck-tt">') && endedFold.includes('data-sprint-copy="img"') && endedFold.includes('data-sprint-copy="text"'));
  assert.ok(!endedOther.includes('ck-tr-next') && !endedOther.includes('ck-nx') && !endedOther.includes('data-sprint-act'), 'no Next card, no End and no Edit on an ended sprint');
  const endedEmpty = t.sprintBoxHtml([sprintItem({ status: 'ended', tickets: [], others: [{ project: 'acme-api', slug: 'p2', title: '' }] })], now);
  assert.ok(endedEmpty.includes('data-sopen="acme-api/p2"') && !endedEmpty.includes('ck-sp-more'), 'no tickets: no fold');
  const also = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[2], alsoIn: [{ name: 'a', status: 'active' }] }] })], now);
  assert.ok(also.includes('<span class="chip warn">also in a</span>'));
  // no checkpoint with a time, or only the deadline (the header names it): no time line
  assert.equal(t.sprintLineHtml(sprintItem({ checkpoints: [] }), now), '');
  assert.equal(t.sprintLineHtml(sprintItem({ checkpoints: sprintItem().checkpoints.filter((c) => String(c.id).startsWith('deadline ')) }), now), '');
});

test('the page: sprintStatus says the runs left, the plans to write and the PRs to merge', () => {
  const t = sprintPage();
  const p = (step, project = 'acme-api', pr = null) => ({ project, slug: 's-' + step, step, pr });
  const open = { number: 86, state: 'OPEN', url: '#' };
  const s = sprintItem({ tickets: [
    { ref: '#1', projects: ['acme-api', 'acme-web'], done: false, plans: [p('planned'), p('waiting', 'acme-web')] },
    { ref: '#2', projects: ['acme-api', 'acme-web'], done: false, plans: [{ ...p('planned'), slug: 's-planned-2' }] },
    { ref: '#3', projects: ['acme-web'], done: false, plans: [] },
    { ref: '#4', projects: ['acme-api'], done: false, plans: [p('needs-you', 'acme-api', open)] },
    { ref: '#5', projects: ['acme-api'], done: false, plans: [p('running')] },
    { ref: '#6', projects: ['acme-api'], done: true, plans: [p('planned')] },
  ] });
  assert.equal(t.sprintStatus(s), 'The sprint needs 5 more runs. 3 plans are already written, and 2 still have to be written. 1 run is going now. 1 PR from finished runs is also waiting for your merge.');
  const html = t.sprintBoxHtml([s], +new Date(2026, 11, 1, 12, 0));
  // the card shows short counts in the pill row; the sentence stays on the progress line for Copy image and Copy text
  assert.ok(!html.includes('ck-sprint-status'), 'no sentence on the card');
  assert.ok(html.includes('<span class="ck-pills-r">1/6 done · <b class="ck-c-warn">1 to merge</b> · 5 runs to start · 1 running</span>'), html.slice(html.indexOf('ck-pills-r'), html.indexOf('ck-pills-r') + 200));
  assert.ok(html.includes(' data-sprint-status="The sprint needs 5 more runs.'), 'the sentence for Copy image');
  assert.equal(t.sprintCountsHtml(sprintItem({ tickets: [{ ref: '#1', projects: [], done: true, plans: [] }] })), '', 'all done: no counts');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#3', projects: ['acme-web'], done: false, plans: [] }] })),
    'The sprint needs 1 more run. 1 plan still has to be written.');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#4', projects: ['acme-api'], done: false, plans: [p('needs-you', 'acme-api', open), p('needs-you', 'acme-web', open)] }] })),
    'No more runs to start. 2 PRs from finished runs are waiting for your merge.');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#1', projects: [], done: true, plans: [] }] })), 'All tickets are done.');
  // one plan under 3 tickets counts once, a parent plan is no run, and a two-repo ticket whose only plan is done needs no plan
  const shared = p('planned'), master = { ...p('planned'), slug: 'parent', parent: true };
  const twoRepo = { ref: '#9', projects: ['acme-api', 'acme-web'], done: false, plans: [p('done')] };
  const dedup = sprintItem({ tickets: [
    { ref: '#6', projects: ['acme-api'], done: false, plans: [shared, master] },
    { ref: '#7', projects: ['acme-api'], done: false, plans: [shared, master] },
    { ref: '#8', projects: ['acme-api'], done: false, plans: [shared] },
    twoRepo,
  ] });
  assert.equal(t.sprintStatus(dedup), 'The sprint needs 1 more run. 1 plan is already written.');
  assert.deepEqual(t.sprintNeed(twoRepo), [], 'a done plan: the other repo needs no plan');
  assert.deepEqual(t.sprintNeed({ ...twoRepo, plans: [{ ...p('done'), parent: true }] }), ['acme-web'], 'a done parent plan does not count');
  assert.deepEqual(t.sprintNeed({ ...twoRepo, plans: [p('running')] }), ['acme-web'], 'no done plan yet: the other repo still needs one');
  assert.notEqual(t.sprintBucket({ ...twoRepo, done: false }), 'plan', 'not "needs plan" once a plan is done');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [] })), '');
});

test('the page: sprintBucket puts each ticket in one section', () => {
  const t = sprintPage();
  const tk = (over) => ({ ref: '#1', projects: [], done: false, plans: [], ...over });
  const p = (step, project = 'acme-api') => ({ project, slug: 's-' + step, step });
  assert.equal(t.sprintBucket(tk({ done: true, plans: [p('needs-you')] })), 'done');
  assert.equal(t.sprintBucket(tk({ plans: [p('running'), p('needs-you', 'acme-web')] })), 'you', 'needs you wins');
  assert.equal(t.sprintBucket(tk({ plans: [p('closed')] })), 'failed');
  const pr = (state, project = 'acme-api') => ({ ...p('needs-you', project), pr: { number: 86, state, url: '#' } });
  assert.equal(t.sprintBucket(tk({ plans: [pr('OPEN')] })), 'review', 'an open PR waits for the owner review');
  assert.equal(t.sprintBucket(tk({ plans: [pr('OPEN'), p('needs-you', 'acme-web')] })), 'you', 'a plan with no PR still needs you');
  const row = t.sprintRowHtml(tk({ projects: ['acme-api'], plans: [pr('OPEN')] }), 1, Date.now(), false);
  assert.ok(row.includes('ck-tr-review') && row.includes('review PR') && row.includes('review and merge PR #86'), row);
  assert.equal(t.sprintBucket(tk()), 'plan');
  assert.equal(t.sprintBucket(tk({ projects: ['acme-api', 'acme-web'], plans: [p('running')] })), 'plan', 'a repo with no plan');
  assert.equal(t.sprintBucket(tk({ plans: [p('planned'), p('waiting', 'acme-web')] })), 'going');
  assert.equal(t.sprintBucket(tk({ plans: [p('planned'), p('done', 'acme-web')] })), 'planned');
  assert.equal(t.sprintBucket(tk({ plans: [p('done')] })), 'going', 'its plans are done, it waits for its last merge');
});

test('the page: a held plan has a held chip in the Plan cell of its sprint row, a plan that is not held has none', () => {
  const t = sprintPage();
  t.setState([]);
  const row = (hold) => t.sprintRowHtml({ ref: '#42', projects: ['acme-web'], done: false, plans: [{ project: 'acme-web', slug: '20261201-100000-picker', step: 'planned', pr: null, hold }] }, 1, Date.now(), false);
  const cell = (h) => h.match(/<td class="ck-tk-plan">([\s\S]*?)<\/td>/)[1];
  assert.match(cell(row(true)), /picker<\/a> <span class="chip warn" title="Held: [^"]*">[\s\S]*held<\/span>/);
  assert.doesNotMatch(cell(row(false)), /held/i);
});

test('the page: a needs-plan row of a live sprint gets Mark done; a ticket marked by hand is done and gets Undo', () => {
  const t = sprintPage();
  t.setState([]);
  const tk = (over) => ({ ref: '#1120', projects: ['acme-web'], done: false, doneByHand: null, plans: [], ...over });
  const open = t.sprintRowHtml(tk(), 12, Date.now(), false, 'demo');
  assert.ok(open.includes('needs plan') && open.includes('data-sprint-done="1"') && open.includes('data-sprint="demo"') && open.includes('data-ref="#1120"'), open);
  assert.ok(!t.sprintRowHtml(tk(), 12, Date.now(), false, '').includes('data-sprint-done'), 'no button in an ended sprint');
  assert.ok(!t.sprintRowHtml(tk({ plans: [{ project: 'acme-web', slug: 's', step: 'running' }] }), 1, Date.now(), false, 'demo').includes('data-sprint-done'), 'no button while a plan runs');
  const marked = t.sprintRowHtml(tk({ done: true, doneByHand: new Date().toISOString() }), 12, Date.now(), false, 'demo');
  assert.ok(marked.includes('ck-tr-done') && marked.includes('done by hand') && marked.includes('data-sprint-done="0"') && !marked.includes('no plan yet'), marked);
});

test('the page: a sprint ticket that a lead plans now says planning, not waiting', () => {
  const t = sprintPage();
  const tk = { ref: '#516', projects: ['acme-web', 'acme-api'], done: false, plans: [{ project: 'acme-web', slug: 's-w', step: 'waiting' }, { project: 'acme-api', slug: 's-a', step: 'planned' }] };
  const st = (row) => row.match(/class="ck-tk-st"><span class="[^"]*">([^<]*)</)[1];
  const proj = (name, planning) => ({ name, issuesUrl: 'https://github.com/example/' + name + '/issues/', planning });
  t.setState([proj('acme-web', []), proj('acme-api', [])]);
  assert.equal(st(t.sprintRowHtml(tk, 1, Date.now(), false)), 'waiting', 'no lead plans it');
  // the acme-api lead plans example/acme-web#516: the same issue as the bare #516 of acme-web
  t.setState([proj('acme-web', []), proj('acme-api', [{ lead: 'lead', tickets: [{ repo: 'example/acme-web', number: 516 }] }])]);
  assert.equal(st(t.sprintRowHtml(tk, 1, Date.now(), false)), 'planning');
  // another ticket number, or a running plan: no change
  assert.equal(st(t.sprintRowHtml({ ...tk, ref: '#530' }, 1, Date.now(), false)), 'waiting');
  assert.equal(st(t.sprintRowHtml({ ...tk, plans: [{ ...tk.plans[0], step: 'running' }, tk.plans[1]] }, 1, Date.now(), false)), 'running');
  // a ticket with no plan yet: planning, not needs plan
  assert.equal(st(t.sprintRowHtml({ ...tk, plans: [] }, 1, Date.now(), false)), 'planning');
  t.setState([]);
});

test('the page: sprintNextHtml says what happens next and who acts, with at most one main button', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 10, 0);   // before the 14:00 checkpoint
  const on = { on: true }, off = { on: false };
  const fresh = (over = {}) => sprintItem({ checkpoints: sprintItem().checkpoints.map((c) => ({ ...c, missed: false, missedAt: null })), ...over });
  const tk = (over) => ({ ref: '#41', label: 'L', projects: [], done: false, alsoIn: [], plans: [], ...over });
  const next = (s, cond = on) => t.sprintNextHtml(s, now, cond);
  const mains = (h) => (h.match(/class="mini primary[ "]/g) || []).length;
  // proposed: confirm (the Confirm button is in the card), or fix the errors first
  assert.ok(next(fresh({ status: 'proposed' })).includes('Check the 4 tickets and the deadline (2026-12-01 18:00), then click Confirm.'));
  // a proposal you do not want: Discard beside Confirm, not a second main button
  const disc = '<button class="mini" data-sprint-act="discard" data-sprint="lang-demo">Discard…</button>';
  assert.ok(next(fresh({ status: 'proposed' })).includes(disc));
  assert.equal(mains(next(fresh({ status: 'proposed' }))), 1);
  // a proposed sprint whose deadline or checkpoint time has passed: the server would refuse Confirm, so the line says ✎ Edit first
  const lateDl = next(fresh({ status: 'proposed', deadline: now - 1 }));
  assert.ok(lateDl.includes('The deadline has passed, so Confirm is refused. Change the time in the file first.') && lateDl.includes('data-sprint-act="open"'));
  const lateCp = next(fresh({ status: 'proposed', checkpoints: [{ ...sprintItem().checkpoints[0], at: now - 1 }, sprintItem().checkpoints[1]] }));
  assert.ok(lateCp.includes('A checkpoint time has passed, so Confirm is refused.'));
  assert.ok(next(fresh({ status: 'proposed', errors: ['x'] })).includes('data-sprint-act="open"'));
  assert.ok(lateDl.includes(disc) && next(fresh({ status: 'proposed', errors: ['x'] })).includes(disc), 'Discard also when Confirm is refused');
  assert.equal(next(fresh({ status: 'ended' })), '');
  // active with errors: ✎ Edit
  assert.ok(next(fresh({ errors: ['x'] })).includes('Fix the errors in the file') && next(fresh({ errors: ['x'] })).includes('data-sprint-act="open"'));
  // every ticket done: End sprint is the main button
  const done = next(fresh({ tickets: [tk({ done: true })] }));
  assert.ok(done.includes('All 1 tickets are done') && done.includes('<button class="mini primary" data-sprint-act="ended" data-sprint="lang-demo">End sprint…</button>'));
  // the conductor is off: turn it on (before any plan rule); no conductor field: the rule is skipped
  const o = next(fresh({ tickets: [tk()] }), off);
  assert.ok(o.includes('Nobody works on this sprint: the conductor is off.') && o.includes('<button class="mini primary" data-ck-cond-on="1">Turn on the conductor</button>'));
  assert.ok(!next(fresh({ tickets: [tk()] }), null).includes('data-ck-cond-on'));
  // a plan that needs you, in any ticket: Open plan
  const you = next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a1', title: 'Run <b>it</b>', step: 'running' }] }),
    tk({ ref: '#42', plans: [{ project: 'acme-web', slug: 'w2', title: 'Picker', step: 'needs-you' }] })] }));
  assert.ok(you.includes('<span class="ck-nx-tag">Next · item 2</span><span class="ck-tk-ref">#42</span>') && you.includes('Plan “Picker” needs you.') && you.includes('<button class="mini primary" data-sopen="acme-web/w2">Open plan</button>'));
  // a missed checkpoint: the cut rule, the answer is in the conductor chat
  const late = t.sprintNextHtml(sprintItem({ tickets: [tk()] }), +new Date(2026, 11, 1, 15, 0), on);
  assert.ok(late.includes('#41 missed — cut rule: If time runs out, #41 first. The conductor proposes the cut'));
  // the first open ticket has no plan for a project: the card says what the leads and the conductor do now
  const needT = { tickets: [tk({ done: true }), tk({ ref: '#42', projects: ['acme-api', 'acme-web'], plans: [{ project: 'acme-api', slug: 'a2', step: 'running' }] })] };
  const lead = (st) => ({ on: true, live: true, busy: false, leads: [{ project: 'acme-web', live: st !== 'closed', busy: st === 'working', asks: st === 'asks' }] });
  // nobody works on it: you act; Ask the conductor is the main button and carries the plan request, the lead button stays
  const need = next(fresh(needT), lead('idle'));
  assert.ok(need.includes('<span class="ck-tk-ref">#42</span>') && need.includes('<span class="ck-nx-who warn">you</span>') &&
    need.includes('Nobody asked the acme-web lead for a plan yet, and the conductor is idle. Click Ask the conductor: it sends the plan request to the lead and takes it from there.'));
  const askMsg = 'Sprint ticket #42 (L) has no plan yet for acme-web. Ask the acme-web lead for the plan now and take it from there.';
  assert.ok(need.includes('<button class="mini primary ck-wide" data-ck-cond-plan="' + askMsg + '" title="' + askMsg + '">Ask the conductor to plan #42</button>'));
  assert.ok(need.includes('<button class="mini ck-wide ck-lead-btn" data-lead="acme-web"><span class="ppill">acme-web</span>Open acme-web lead</button>') && !need.includes('data-lead="acme-api"') && mains(need) === 1);
  assert.ok(next(fresh(needT), { ...lead('closed'), live: false }).includes('and the conductor chat is closed.'));
  // the lead writes the plan: nothing to do
  const w = next(fresh(needT), lead('working'));
  assert.ok(w.includes('<span class="ck-nx-who run">lead</span>') && w.includes('The acme-web lead writes the plan for #42 now. Nothing to do: the plan shows here when it is saved.') && mains(w) === 0);
  // the conductor sends the request now: nothing to do
  assert.ok(next(fresh(needT), { ...lead('idle'), busy: true }).includes('The conductor is working: it sends the plan request to the acme-web lead.'));
  // the lead waits for your answer
  assert.ok(next(fresh(needT), lead('asks')).includes('The acme-web lead waits for your answer in its chat. Open it and answer, so the plan for #42 can go on.'));
  // no lead data: only who must write the plan
  assert.ok(next(fresh(needT)).includes('No plan yet for #42: the acme-web lead must write one.'));
  assert.ok(next(fresh({ tickets: [tk()] })).includes('No plan yet for #41: the lead of its repo must write one.'));
  // a card about one ticket; its buttons go on their own row under the text
  assert.ok(need.startsWith('<div class="ck-nx ck-nx-t">'));
  const two = next(fresh({ tickets: [tk({ ref: '#43', projects: ['acme-api', 'acme-web'], plans: [] })] }));
  assert.ok(two.includes('<div class="ck-nx-btns"><button class="mini ck-wide ck-lead-btn" data-lead="acme-api">') && two.includes('data-lead="acme-web"'));
  // plans on their way: the steps, no button
  const way = next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a', step: 'waiting' }, { project: 'acme-web', slug: 'w', step: 'running' }] })] }));
  assert.ok(way.includes('On its way: acme-web running, acme-api waiting.') && way.includes('<span class="ck-nx-who run">on its way</span>') && mains(way) === 0);
  assert.ok(next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a', step: 'done' }] })] })).includes('Its plans are done'));
  for (const h of [done, o, you, late, need, way]) assert.ok(mains(h) <= 1, 'at most one main button: ' + h);
  // a card about the whole sprint comes after the goal and the progress line, and the checklist passes its conductor
  const card = t.sprintBoxHtml([fresh({ tickets: [tk()] })], now, [], off);
  assert.ok(card.indexOf('Language support demo') < card.indexOf('<div class="ck-bar"') && card.indexOf('<div class="ck-bar"') < card.indexOf('<div class="ck-nx"><div class="ck-nx-top"><span class="ck-nx-tag">Next</span><span class="ck-nx-who warn">you</span>'));
  const base = { group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' }, chain: { tickets: [], untracked: [] }, questions: { items: [] } };
  const live = sprintItem({ deadline: Date.now() + 864e5, checkpoints: [], tickets: [tk()] });
  assert.ok(t.checklistHtml({ ...base, sprints: [live], conductor: { on: false, leads: [], go: [] } }).includes('data-ck-cond-on="1"'));
  assert.ok(!t.checklistHtml({ ...base, sprints: [live], conductor: { on: true, leads: [], go: [] } }).includes('data-ck-cond-on'));
  // escaped
  assert.ok(!next(fresh({ tickets: [tk({ ref: '<b>x</b>' })] })).includes('<b>x</b>'));
});

test('the page: a branch sprint card names its branch, and the Confirm info says where the plans run; a base sprint says on the base branch', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 10, 0);
  const fresh = (over = {}) => sprintItem({ checkpoints: sprintItem().checkpoints.map((c) => ({ ...c, missed: false, missedAt: null })), ...over });
  const branchSentence = 'The dashboard makes the branch sprint/lang-demo in each repo of the group; the plans run and open PRs there, and the base branch stays clean until the merge-back.';
  // the footer of the card: the deadline line adds the branch, with no word long
  const lh = t.sprintBoxHtml([fresh({ kind: 'long' })], now);
  assert.ok(lh.includes('<span class="ck-sp-dl">deadline 2026-12-01 18:00 · everything else waits · sprint/lang-demo</span></div></div>'));
  assert.ok(!lh.includes('on the base branch'));
  // a long sprint with its sync state: the sync line under the head, with Merge <base> now; a short one has none
  const sync = [{ project: 'acme-web', base: 'develop', behind: 2, checkedAt: null, running: false, result: 'pushed', at: null }];
  const ls = t.sprintBoxHtml([fresh({ kind: 'long', sync })], now);
  assert.ok(ls.includes('<div class="ck-sp-sync warn">'));
  assert.ok(ls.includes('sprint/lang-demo lacks 2 commits of develop.'));
  assert.ok(ls.includes('data-sprint-act="merge" data-sprint="lang-demo"'));
  assert.ok(!lh.includes('ck-sp-sync'));
  // the Confirm info of a proposed sprint names the branch, for every kind (every sprint runs on its branch)
  assert.ok(t.sprintNextHtml(fresh({ status: 'proposed', kind: 'long' }), now, { on: true }).includes(branchSentence));
  const sn = t.sprintNextHtml(fresh({ status: 'proposed' }), now, { on: true });
  assert.ok(sn.includes('Confirm starts the sprint') && sn.includes(branchSentence));
  // a live sprint that started on the base branch: the footer says so, with no branch
  const sh = t.sprintBoxHtml([fresh({ kind: 'short' })], now);
  assert.ok(sh.includes('<span class="ck-sp-dl">deadline 2026-12-01 18:00 · everything else waits · on the base branch</span></div></div>'));
  assert.ok(!sh.includes('sprint/lang-demo'));
});

test('the page: ckSpan and ckWhen give short times', () => {
  const t = sprintPage();
  const m = 60000;
  assert.deepEqual([45 * m, 200 * m, 20 * 60 * m, 72 * 60 * m, 10].map(t.ckSpan), ['45 min', '3 h 20 min', '20 h', '3 days', '1 min']);
  const now = +new Date(2026, 11, 3, 15, 0);   // Thursday
  assert.equal(t.ckWhen(+new Date(2026, 11, 3, 9, 5), now), '09:05');
  assert.equal(t.ckWhen(+new Date(2026, 11, 4, 12, 0), now), 'Fri 12:00');
  assert.equal(t.ckWhen(+new Date(2026, 11, 24, 12, 0), now), '24 Dec 12:00');
  assert.equal(t.ckWhen('x', now), '');
});

test('the page: sprintBoxHtml groups many sprints by state, each an open card with a copyable name', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  const h = t.sprintBoxHtml([sprintItem({ name: 'live' }), sprintItem({ name: 'held', status: 'paused' }), sprintItem({ name: 'idea', status: 'proposed' }),
    sprintItem({ name: 'idea-2', status: 'proposed' }), { name: 'gone', status: 'missing', others: [{ project: 'acme-api', slug: 'p1', title: 'Plan one' }] }], now);
  // the heading counts the cards; each state has its heading, in the order active, paused, proposed, warnings
  assert.ok(h.includes('<h3 class="ck-vh">Sprints <span class="ck-sp-count dim">1 active · 1 paused · 2 proposed · 1 plans that name no live sprint</span></h3>'), h.slice(0, 300));
  const at = (x) => h.indexOf(x);
  const nm = (n) => 'data-sprint-name="' + n + '"';
  assert.ok(at('<div class="ck-sp-grp">Active <span class="dim">(1)</span></div>') < at(nm('live')) && at(nm('live')) < at('<div class="ck-sp-grp">Paused') &&
    at('<div class="ck-sp-grp">Paused') < at(nm('held')) && at(nm('held')) < at('<div class="ck-sp-grp">Proposed <span class="dim">(2)</span></div>') &&
    at(nm('idea-2')) < at('<div class="ck-sp-grp">Plans that name no live sprint') && at('<div class="ck-sp-grp">Plans that name no live sprint') < at('Plan one'));
  // under the mouse a card's whole border gets lighter, in one neutral colour for every state (no state colours)
  assert.ok(h.includes('<div class="ck-box ck-sprint ck-sp-fix">') && !h.includes('ck-spf-active'));
  const css = pageCss();
  assert.ok(css.includes('.ck-spf:hover, .ck-sp-fix:hover { border-color:var(--dim); box-shadow:0 0 0 1px var(--dim); }'));
  assert.ok(!/\.ck-spf-(active|paused|proposed)/.test(css), 'no state colour on the edge');
  assert.ok(css.includes('.ck-sp-name[data-sprint-name] { cursor:copy;'), 'the name shows the copy cursor');
  // no card is a fold: every state shows its full card, with no brief line
  assert.ok(!h.includes('data-ckfold="sp:') && !h.includes('<details class="ck-box') && !h.includes('ck-sp-brief'));
  assert.equal((h.match(/<div class="ck-sp-top">/g) || []).length, 4, 'one open head per live sprint');
  // every card name copies on click, also the warning card; the name is escaped
  assert.ok(h.includes('<span class="ck-sp-name" role="button" tabindex="0" data-sprint-name="gone" title="Click to copy the sprint name"><i class="ck-sdot bad" aria-hidden="true"></i><span class="ck-sp-nm">gone</span></span>'), 'the warning card name');
  const x = t.sprintBoxHtml([sprintItem({ name: '<b>x</b>' })], now);
  assert.ok(!x.includes('<b>x</b>') && x.includes('data-sprint-name="&lt;b&gt;x&lt;/b&gt;"'), x.slice(0, 400));
});

test('the page: sprintHistoryHtml folds each ended sprint with its result, its times and its numbers', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  assert.equal(t.sprintHistoryHtml([sprintItem()], now), '', 'no ended sprint, no history');
  const ended = sprintItem({ status: 'ended', endedAt: new Date(2026, 11, 1, 12, 36).toISOString(),
    tickets: sprintItem().tickets.map((x) => ({ ...x, alsoIn: [{ name: 'try-me', status: 'active' }] })),
    checkpoints: [{ ...sprintItem().checkpoints[0], missed: false, reached: true, reachedAt: new Date(2026, 11, 1, 12, 30).toISOString() }, sprintItem().checkpoints[1]],
    report: { startedAt: new Date(2026, 10, 30, 9, 0).toISOString(), endedAt: null, plans: 2, merged: 1, minutes: 95, tokens: 31400000, cost: 38.5,
      top: [{ ref: '#41', label: 'Language support', tokens: 31400000, cost: 38.5 }] } });
  const h = t.sprintHistoryHtml([sprintItem(), ended], now);
  assert.ok(h.startsWith('<details class="ck-box ck-hist" data-ckfold="hist"><summary><b>Sprint history</b> <span class="dim">(1)</span></summary>'));
  // the summary: name, result, start → end with the span, ✎ Edit, and the numbers; the row is a closed fold
  assert.ok(h.includes('<details class="ck-hrow ck-sprint" data-ckfold="hist:lang-demo"><summary><span class="ck-hhead"><b class="ck-sp-name">lang-demo</b> <span class="chip warn">ended with 3 open</span>'), h);
  assert.ok(h.includes('<span class="dim">Mon 09:00 → 12:36 · 28 h</span>'), h);
  assert.ok(h.includes('<button class="mini" data-sprint-act="open" data-sprint="lang-demo">' + icon('edit') + 'Edit</button>'));
  assert.ok(h.includes('<span class="ck-hnums">1/4 tickets done · 2 plans · 1 PR merged · 1 h 35 min of runs · 31.4M tokens · $39</span>'), h);
  // the fold: checkpoints, the tickets with the most tokens, and the sprint table with its copy buttons
  assert.ok(h.includes('<b>Checkpoints:</b> #41 ✓ 12:30 · ended before the deadline'));
  assert.ok(h.includes('<b>Most tokens:</b> #41 Language support (31.4M tokens · $39)'));
  const longRef = t.sprintHistoryHtml([{ ...ended, report: { ...ended.report, top: [{ ref: 'example/acme-web#530', label: 'Long', tokens: 5, cost: null }] } }], now);
  assert.ok(longRef.includes('<b>Most tokens:</b> #530 Long (5 tokens)'), 'a long ref shows its number only');
  assert.ok(h.includes('<table class="ck-tt">') && h.includes('data-sprint-copy="img"'));
  assert.ok(!h.includes('also in'), 'an ended sprint has no overlap chips');
  // no report (an old server) and no end time: only the ticket count
  const bare = t.sprintHistoryHtml([sprintItem({ status: 'ended', endedAt: null })], now);
  assert.ok(bare.includes('<span class="ck-hnums">1/4 tickets done</span>') && !bare.includes(' → '));
  // the end with no start
  assert.ok(t.sprintHistoryHtml([sprintItem({ status: 'ended', endedAt: new Date(2026, 11, 1, 12, 36).toISOString() })], now).includes('<span class="dim">ended 12:36</span>'));
  // the result chip: deadline missed (red), all done on time (green)
  const missed = t.sprintHistoryHtml([sprintItem({ status: 'ended', checkpoints: [sprintItem().checkpoints[0], { ...sprintItem().checkpoints[1], missed: true }] })], now);
  assert.ok(missed.includes('<span class="chip bad">deadline missed</span>') && missed.includes('#41 missed · deadline missed'));
  const allDone = sprintItem({ status: 'ended', tickets: sprintItem().tickets.map((x) => ({ ...x, done: true })),
    checkpoints: [sprintItem().checkpoints[0], { ...sprintItem().checkpoints[1], reached: true }] });
  assert.ok(t.sprintHistoryHtml([allDone], now).includes('<span class="chip ok">done on time</span>'));
  assert.ok(!t.sprintHistoryHtml([sprintItem({ status: 'ended', name: '<b>x</b>' })], now).includes('<b>x</b>'));
  // a click on ✎ Edit in the summary does not open or close the fold
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8');
  assert.match(src, /querySelectorAll\('\[data-sprint-act\]'\)\.forEach\(\(b\) => b\.addEventListener\('click', async \(e\) => \{\n[^\n]*\n\s*if \(e\) e\.preventDefault\(\);/);
});

test('the page: bindSprintBox posts Confirm and End (after a yes), opens the ✎ Edit dialog, shows an error, and paints the checklist again', async () => {
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function bindSprintBox\(body, group\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has bindSprintBox');
  const posts = [], alerts = [], asked = [];
  let answer = { ok: true }, yes = true, paints = 0;
  const ckSprintTab = new Map(), opened = [], confirms = [];
  const t = new Function('post', 'confirm', 'alert', 'renderChecklist', 'ckSprintTab', 'openSprintEditor', 'openSprintConfirm', 'bindAutoMerge', 'ctx', m[0] + '\nreturn { bindSprintBox };')(
    async (url, data) => { posts.push([url, data]); return answer; },
    (q) => { asked.push(q); return yes; },
    (x) => alerts.push(x),
    () => { paints++; },
    ckSprintTab,
    (g, n) => { opened.push([g, n]); },
    (g, n, onDone) => { confirms.push([g, n, onDone]); },
    () => {}, {},
  );
  const btn = (act, name) => { const b = { dataset: { sprintAct: act, sprint: name }, on: null, addEventListener: (ev, fn) => { b.on = fn; } }; return b; };
  const buttons = [btn('active', 'lang-demo'), btn('ended', 'lang-demo'), btn('open', 'lang-demo'), btn('discard', 'idea'), btn('merge', 'lang-demo'), btn('confirm', 'lang-demo')];
  const condBtn = { dataset: { ckCondOn: '1' }, on: null, addEventListener: (ev, fn) => { condBtn.on = fn; } };
  const pill = { dataset: { sprintTab: 'plan', sprint: 'lang-demo' }, on: null, addEventListener: (ev, fn) => { pill.on = fn; } };
  const body = { _ck: 'x', querySelectorAll: (sel) => (sel === '[data-sprint-act]' ? buttons : sel === '[data-ck-cond-on]' ? [condBtn] : sel === '[data-sprint-tab]' ? [pill] : []) };
  t.bindSprintBox(body, 'acme');
  await buttons[0].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active' }]);
  assert.equal(body._ck, null);
  assert.equal(paints, 1);
  yes = false;
  await buttons[1].on();
  assert.deepEqual(asked, ['End sprint lang-demo?\nA sprint with its own branch stays in the list until its merge-back PRs are merged.']);
  assert.equal(posts.length, 0, 'End without a yes posts nothing');
  yes = true;
  await buttons[1].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'ended' }]);
  // ✎ Edit opens the edit dialog of the page: no post (no VS Code) and no paint
  await buttons[2].on();
  assert.deepEqual(opened, [['acme', 'lang-demo']]);
  assert.equal(posts.length, 0);
  assert.equal(paints, 2);
  // an error answer shows in an alert
  answer = { error: 'sprint changed, try again' };
  await buttons[0].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active' }]);
  assert.deepEqual(alerts, ['⚠️ sprint changed, try again']);
  assert.equal(paints, 3);
  // Discard asks first, then posts to /api/sprint/discard
  answer = { ok: true };
  yes = false;
  await buttons[3].on();
  assert.equal(asked.pop(), 'Discard the proposed sprint idea? Its file is removed; the conductor can propose it again.');
  assert.equal(posts.length, 0, 'Discard without a yes posts nothing');
  yes = true;
  await buttons[3].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/discard', { group: 'acme', name: 'idea' }]);
  assert.equal(paints, 4);
  // Turn on the conductor (the Next line of a sprint): the same post as the switch
  answer = { ok: true };
  await condBtn.on();
  assert.deepEqual(posts.pop(), ['/api/conductor', { group: 'acme', on: true }]);
  assert.equal(paints, 5);
  // a filter pill keeps its section for the sprint and paints again, with no post
  body._ck = 'x';
  pill.on();
  assert.equal(ckSprintTab.get('lang-demo'), 'plan');
  assert.equal(body._ck, null);
  assert.equal(paints, 6);
  assert.equal(posts.length, 0);
  // Merge <base> now of a long sprint: posts /api/sprint/merge with no question; another dashboard's answer is an alert
  const askedBefore = asked.length;
  await buttons[4].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/merge', { group: 'acme', name: 'lang-demo' }]);
  assert.equal(buttons[4].disabled, true);
  assert.equal(paints, 7);
  answer = { ok: false, output: 'this dashboard does not run the watcher' };
  await buttons[4].on();
  assert.deepEqual(alerts.pop(), '⚠️ this dashboard does not run the watcher');
  assert.equal(asked.length, askedBefore);
  // Confirm opens the dialog that makes the branches: no post and no paint until its onDone
  const paintsBefore = paints, postsBefore = posts.length;
  body._ck = 'x';
  await buttons[5].on();
  assert.equal(confirms.length, 1);
  assert.deepEqual(confirms[0].slice(0, 2), ['acme', 'lang-demo']);
  assert.equal(posts.length, postsBefore, 'Confirm posts nothing itself');
  assert.equal(paints, paintsBefore);
  assert.equal(body._ck, 'x');
  confirms[0][2]();
  assert.equal(body._ck, null, 'onDone clears the checklist cache');
  assert.equal(paints, paintsBefore + 1, 'onDone paints the checklist again');
});

/**
 * Cuts openSprintConfirm() out of sprint-share.js and runs it on a fake #boarddlg built on EventTarget (close() sends a
 * close event, so the AbortController really removes the listeners). `answer` is a function that gives the post's result.
 */
function confirmHarness() {
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8');
  const m = src.match(/^function openSprintConfirm\(group, name, onDone\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'sprint-share.js has openSprintConfirm');
  const el = (extra = {}) => Object.assign(new EventTarget(), { disabled: false, textContent: '', hidden: true, focus() {} }, extra);
  class Dialog extends EventTarget {
    constructor() { super(); this.open = false; this.html = ''; this.parts = {}; }
    set innerHTML(v) {
      this.html = v;
      if (this.parts.spconfirmform) this.parts.spconfirmform.isConnected = false;
      // the fake parses only the ids of the confirm form; the button text is the text in the HTML
      this.parts = v.includes('id="spconfirmform"') ? { spconfirmform: el({ isConnected: true }), spconfirmerr: el(), spconfirmcancel: el({ textContent: 'Cancel' }),
        spconfirmgo: el({ textContent: (v.match(/id="spconfirmgo">([^<]*)</) || [])[1] }),
        spconfirmtext: el({ textContent: (v.match(/id="spconfirmtext">([^<]*)</) || [])[1] }),
        spconfirmbase: el({ checked: /id="spconfirmbase"[^>]* checked/.test(v) }) } : {};
    }
    get innerHTML() { return this.html; }
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; this.dispatchEvent(new Event('close')); }
  }
  const D = new Dialog(), posts = [];
  let answer = () => ({ ok: true });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ctx = {
    byId: (id) => (id === 'boarddlg' ? D : D.parts[id]), esc, escA: esc,
    state: [{ name: 'acme-api', group: 'acme', hasPipeline: true }, { name: 'acme-docs', group: 'acme', hasPipeline: false },
      { name: 'acme-web', group: 'acme', hasPipeline: true }, { name: 'shop-api', group: 'shop', hasPipeline: true }],
    post: async (url, data) => { posts.push([url, data]); return answer(); },
  };
  const alerts = [];
  const open = new Function('ctx', 'alert', m[0] + '\nreturn openSprintConfirm;')(ctx, (x) => alerts.push(x));
  const flush = () => new Promise((r) => setImmediate(r));
  const submit = async () => { D.parts.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true })); await flush(); await flush(); };
  // a cancel event (Esc): gives true when a listener prevented it
  const esc2 = () => !D.dispatchEvent(new Event('cancel', { cancelable: true }));
  return { D, posts, alerts, open, submit, flush, esc: esc2, setAnswer: (f) => { answer = f; } };
}

test('the page: the Confirm dialog names the branch and the repos, Cancel posts nothing, and Make branches and start posts the Confirm', async () => {
  const h = confirmHarness();
  let done = 0;
  h.open('acme', 'lang-demo', () => { done++; });
  assert.equal(h.D.open, true);
  assert.ok(h.D.innerHTML.includes('<h3 id="boarddlgt">Start sprint lang-demo</h3>'), 'the accessible name of #boarddlg comes from #boarddlgt');
  assert.ok(h.D.innerHTML.includes('Confirm makes the branch sprint/lang-demo in each repo of the group: acme-api, acme-web. The plans of this sprint run and open PRs on that branch. The base branch stays clean until the merge-back at the end of the sprint.'));
  assert.ok(!h.D.innerHTML.includes('acme-docs') && !h.D.innerHTML.includes('shop-api'), 'only the pipeline repos of the group');
  assert.ok(h.D.innerHTML.includes('<p class="bad" id="spconfirmerr" hidden></p>'));
  assert.ok(h.D.innerHTML.includes('<button class="primary" type="submit" id="spconfirmgo">Make branches and start</button>'));
  // Cancel closes it with no post
  h.D.parts.spconfirmcancel.dispatchEvent(new Event('click'));
  assert.equal(h.D.open, false);
  assert.deepEqual(h.posts, []);
  assert.equal(done, 0);
  // Make branches and start posts the Confirm; ok closes the dialog and calls onDone
  h.open('acme', 'lang-demo', () => { done++; });
  await h.submit();
  assert.deepEqual(h.posts, [['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active' }]]);
  assert.equal(h.D.open, false);
  assert.equal(done, 1);
  // escaped
  h.open('acme', '<b>x</b>', () => {});
  assert.ok(!h.D.innerHTML.includes('<b>x</b>') && h.D.innerHTML.includes('Start sprint &lt;b&gt;x&lt;/b&gt;'));
});

test('the page: the Confirm dialog has the base branch box, not ticked; ticked, it says Start and posts base: true', async () => {
  const h = confirmHarness();
  let done = 0;
  h.open('acme', 'lang-demo', () => { done++; });
  assert.ok(h.D.innerHTML.includes('<label class="spconfirm-base"><input type="checkbox" id="spconfirmbase"> Run on the base branch (no sprint branch)</label>'));
  const p = h.D.parts;
  assert.equal(p.spconfirmbase.checked, false, 'the box is not ticked');
  // tick: the text and the button say what Confirm then does
  p.spconfirmbase.checked = true;
  p.spconfirmbase.dispatchEvent(new Event('change'));
  assert.equal(p.spconfirmgo.textContent, 'Start');
  assert.equal(p.spconfirmtext.textContent, 'Confirm starts the sprint with no sprint branch in each repo of the group: acme-api, acme-web. The plans of this sprint run and open PRs on the base branch (develop or main). There is no merge-back.');
  // untick: back to the branch text and button
  p.spconfirmbase.checked = false;
  p.spconfirmbase.dispatchEvent(new Event('change'));
  assert.equal(p.spconfirmgo.textContent, 'Make branches and start');
  assert.ok(p.spconfirmtext.textContent.startsWith('Confirm makes the branch sprint/lang-demo in each repo of the group: acme-api, acme-web.'));
  // ticked again: the post has base: true; while it runs, the box is off and the button says Starting…
  p.spconfirmbase.checked = true;
  p.spconfirmbase.dispatchEvent(new Event('change'));
  let release;
  h.setAnswer(() => new Promise((r) => { release = r; }));
  p.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true }));
  await h.flush();
  assert.equal(p.spconfirmbase.disabled, true);
  assert.equal(p.spconfirmgo.textContent, 'Starting…');
  assert.equal(h.esc(), true, 'Esc is prevented while the post runs');
  release({ error: 'sprint changed, try again' });
  await h.flush(); await h.flush();
  assert.deepEqual(h.posts, [['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active', base: true }]]);
  assert.equal(p.spconfirmerr.textContent, 'sprint changed, try again');
  assert.equal(p.spconfirmgo.textContent, 'Start', 'a failure gives back the Start label');
  assert.equal(p.spconfirmbase.disabled, false);
  h.setAnswer(() => ({ ok: true, status: 'active' }));
  await h.submit();
  assert.equal(h.D.open, false);
  assert.equal(done, 1);
  // a new dialog starts with the box not ticked, and its post is as before
  h.open('acme', 'lang-demo', () => { done++; });
  assert.equal(h.D.parts.spconfirmbase.checked, false);
  await h.submit();
  assert.deepEqual(h.posts.at(-1), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active' }]);
});

test('the page: a failed Confirm shows its text in the dialog, which stays open; Esc does nothing while the post runs', async () => {
  const h = confirmHarness();
  let done = 0;
  const onDone = () => { done++; };
  for (const [answer, text] of [[() => ({ error: 'cannot make the sprint branches: acme-web: the push of sprint/lang-demo was refused. The sprint stays proposed: fix it, then Confirm again.' }), 'cannot make the sprint branches: acme-web: the push of sprint/lang-demo was refused. The sprint stays proposed: fix it, then Confirm again.'],
    [() => ({ ok: false, output: 'Bad Gateway' }), 'Bad Gateway'], [() => null, 'Cannot start the sprint.'], [() => ({ ok: false }), 'Cannot start the sprint.'],
    [() => { throw new Error('network down'); }, 'Cannot start the sprint: network down']]) {
    h.open('acme', 'lang-demo', onDone);
    h.setAnswer(answer);
    await h.submit();
    const p = h.D.parts;
    assert.equal(h.D.open, true, text + ': the dialog stays open');
    assert.equal(p.spconfirmerr.hidden, false);
    assert.equal(p.spconfirmerr.textContent, text);
    assert.equal(p.spconfirmgo.disabled, false, 'the buttons work again');
    assert.equal(p.spconfirmcancel.disabled, false);
    assert.equal(p.spconfirmgo.textContent, 'Make branches and start');
    h.D.close();
  }
  assert.equal(done, 0, 'no failure calls onDone');
  // while the post runs: the buttons are off, the submit says Making branches…, and Esc is prevented
  let release;
  h.setAnswer(() => new Promise((r) => { release = r; }));
  h.open('acme', 'lang-demo', onDone);
  const p = h.D.parts;
  p.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true }));
  await h.flush();
  assert.equal(p.spconfirmgo.disabled, true);
  assert.equal(p.spconfirmcancel.disabled, true);
  assert.equal(p.spconfirmgo.textContent, 'Making branches…');
  assert.equal(h.esc(), true, 'Esc is prevented while the post runs');
  release({ ok: true });
  await h.flush(); await h.flush();
  assert.equal(h.D.open, false);
  assert.equal(done, 1);
  // after the close the listener is gone: Esc on #boarddlg (now the Board form) is not prevented
  h.D.innerHTML = '<form id="boardform"></form>';
  h.D.showModal();
  assert.equal(h.esc(), false, 'the cancel listener left #boarddlg with the close');
});

test('the page: a late Confirm answer calls onDone and never closes a Board form that opened in #boarddlg', async () => {
  const h = confirmHarness();
  let done = 0, release;
  h.setAnswer(() => new Promise((r) => { release = r; }));
  // the dialog closed (a second Esc in Chromium can close it) before the answer came
  h.open('acme', 'lang-demo', () => { done++; });
  h.D.parts.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true }));
  await h.flush();
  h.D.close();
  release({ ok: true });
  await h.flush(); await h.flush();
  assert.equal(done, 1, 'a late ok still paints the checklist');
  assert.equal(h.D.open, false);
  // the Board form opened in #boarddlg before the late answer: the dialog stays open
  h.open('acme', 'lang-demo', () => { done++; });
  h.D.parts.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true }));
  await h.flush();
  h.D.close();
  h.D.innerHTML = '<form id="boardform"></form>';
  h.D.showModal();
  release({ ok: true });
  await h.flush(); await h.flush();
  assert.equal(done, 2);
  assert.equal(h.D.open, true, 'the Board form stays open');
  assert.equal(h.D.innerHTML, '<form id="boardform"></form>');
  assert.deepEqual(h.alerts, [], 'an ok answer shows no alert');
});

test('the page: a failed Confirm answer after the dialog closed shows nothing further', async () => {
  const h = confirmHarness();
  let done = 0, release;
  h.setAnswer(() => new Promise((r) => { release = r; }));
  h.open('acme', 'lang-demo', () => { done++; });
  h.D.parts.spconfirmform.dispatchEvent(new Event('submit', { cancelable: true }));
  await h.flush();
  const err = h.D.parts.spconfirmerr;
  h.D.close();
  release({ error: 'cannot make the sprint branches: acme-web: the remote refused it.' });
  await h.flush(); await h.flush();
  assert.deepEqual(h.alerts, [], 'a late failure shows no alert');
  assert.equal(err.hidden, true, 'the closed dialog gets no text');
  assert.equal(done, 0);
  // the same failure while the dialog is open shows in the dialog, with no alert
  h.setAnswer(() => ({ error: 'sprint changed, try again' }));
  h.open('acme', 'lang-demo', () => { done++; });
  await h.submit();
  assert.equal(h.D.parts.spconfirmerr.textContent, 'sprint changed, try again');
  assert.equal(h.alerts.length, 0);
});

