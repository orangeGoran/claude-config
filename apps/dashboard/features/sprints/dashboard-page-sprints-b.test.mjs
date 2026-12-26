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
import { engineChoices, ENGINE_STEPS } from '../../engines.mjs';
import { icon } from '../../page/js/icons.js';
import { mergeBackText } from './sprint-share.js';
import { autoMergeHtml, bindAutoMerge } from './sprint-auto-merge.js';

test('the page: checklistHtml shows the status row, a proposed sprint in Needs you now, the sprint chip, the Sprints box and the history', () => {
  const t = sprintPage();
  const base = (over = {}) => ({ group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, ...over });
  const day = 864e5, at = (ms) => ({ at: Date.now() + ms });
  const future = (over = {}) => sprintItem({ deadline: Date.now() + 2 * day, deadlineText: '2099-01-01 18:00',
    checkpoints: [{ ...sprintItem().checkpoints[0], ...at(day), missed: false, missedAt: null }, { ...sprintItem().checkpoints[1], ...at(2 * day) }], ...over });
  const h = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })] }));
  const you = h.indexOf('Needs you now');
  assert.ok(you >= 0 && h.indexOf('Sprint <b>lang-demo</b> waits for your confirm<span class="dim"> · deadline 2099-01-01 18:00</span>') > you);
  assert.ok(h.includes('<button class="mini primary" data-sprint-act="confirm" data-sprint="lang-demo">Confirm</button>'));
  assert.ok(!h.includes('also in other sprints'));
  const one = t.checklistHtml(base({ sprints: [future({ status: 'proposed', tickets: [{ ...sprintItem().tickets[2], alsoIn: [{ name: 'a', status: 'active' }] }] })] }));
  assert.ok(one.includes('also in other sprints: 1 tickets'));
  const err = t.checklistHtml(base({ sprints: [future({ status: 'proposed', errors: ['x', 'y'] })] }));
  assert.ok(err.includes('<span class="bad">· 2 errors: fix the file first</span>') && !err.includes('data-sprint-act="confirm"'));
  // a proposed branch sprint names its branch in the Confirm row, with no word long
  const long = t.checklistHtml(base({ sprints: [future({ status: 'proposed', kind: 'long' })] }));
  assert.ok(long.includes('Sprint <b>lang-demo</b> waits for your confirm<span class="dim"> · deadline 2099-01-01 18:00 · sprint/lang-demo</span>'));
  // the card footer of the branch sprint names the branch; a live base sprint says on the base branch
  const card = (x) => x.slice(x.indexOf('<span class="ck-sp-dl">'), x.indexOf('</span>', x.indexOf('<span class="ck-sp-dl">')));
  assert.equal(card(long), '<span class="ck-sp-dl">deadline 2099-01-01 18:00 · everything else waits · sprint/lang-demo');
  assert.equal(card(t.checklistHtml(base({ sprints: [future({ kind: 'short' })] }))), '<span class="ck-sp-dl">deadline 2099-01-01 18:00 · everything else waits · on the base branch');
  // the Confirm row says what Confirm does, as the Next card does, with the branch sentence for every sprint; none with errors
  const you1 = (x) => x.slice(x.indexOf('Needs you now'), x.indexOf('<div class="ck-view" data-ckv="sprint"'));
  assert.ok(you1(h).includes('<div class="ck-confirm" role="note"><span class="ck-i" aria-hidden="true">' + icon('info', 'solo') + '</span> Confirm starts the sprint: the conductor begins work on these 4 tickets'));
  for (const x of [h, long]) assert.ok(you1(x).includes('The dashboard makes the branch sprint/lang-demo in each repo of the group; the plans run and open PRs there, and the base branch stays clean until the merge-back.'));
  // both Confirm buttons are 44 px high on touch (#270)
  assert.match(pageCss(), /@media \(pointer: coarse\) \{ \[data-sprint-act="confirm"\] \{ min-height:44px; \} \}/);
  assert.ok(!you1(err).includes('ck-confirm'), 'a sprint with errors gets no Confirm info');
  assert.match(pageCss(), /\.ck-sprint-ask \.ck-confirm \{ grid-column:1 \/ -1; margin:2px 0 0; \}/);
  // the parts: 'now' (the conductor dock) holds only Needs you now; 'sprint' (the checklist tab) holds the head, the pills and the sprints
  const now = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })] }), null, 'now');
  assert.ok(now.includes('Needs you now') && now.includes('data-ckv="now"'));
  assert.ok(!now.includes('id="ckq"') && !now.includes('ck-sppills') && !now.includes('data-ckv="sprint"') && !now.includes('id="ckEdit"'), 'no search, pills, sprints or goals in the dock');
  const spr = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })] }), null, 'sprint');
  assert.ok(spr.includes('id="ckq"') && spr.includes('ck-sppills') && spr.includes('data-ckv="sprint"') && spr.includes('id="ckEdit"'));
  assert.ok(!spr.includes('id="ckYou"') && !spr.includes('data-ckv="now"'), 'no Needs you now in the tab: it is in the dock');
  // the Confirm row has two columns (text, buttons); at 600 px or less the buttons go under the text, so none is cut off at 390 px
  const css = pageCss();
  assert.match(css, /\.ck-sprint-ask \{ grid-template-columns:minmax\(0, 1fr\) auto; \}/);
  assert.match(css, /@media \(max-width: 600px\) \{ \.ck-sprint-ask \{ grid-template-columns:minmax\(0, 1fr\); \} \.ck-sprint-ask \.ck-ybtns \{ flex-wrap:wrap; \} \}/);
  // the top row: one pill per live sprint (a proposed sprint waits for Confirm); no view tabs under it
  assert.ok(h.indexOf('<div class="ck-strip ck-sppills" role="list" aria-label="Sprints">') < you, 'the sprint pills come first');
  assert.ok(h.includes('<button class="ck-spp cur" role="listitem" data-ckspr="lang-demo" title="Show sprint lang-demo"><span class="ck-spp-h"><i class="ck-sdot warn" aria-hidden="true"></i><b>lang-demo</b><span class="chip warn">proposed</span></span>'));
  assert.ok(h.includes('<span>1/4 done</span><span class="ck-spp-tag hot">2 need you</span>'), 'the needs-you plan and the Confirm');
  assert.ok(!h.includes('ck-stat'), 'no status cards');
  assert.ok(!h.includes('ck-views') && !h.includes('data-ckview'), 'no Now and Sprint tabs');
  // an active sprint: its done count and a checkpoint that is due soon; a missed one wins
  const a = t.checklistHtml(base({ sprints: [future({ checkpoints: [{ ...sprintItem().checkpoints[0], ...at(3600e3), missed: false, missedAt: null }] })] }));
  assert.ok(a.includes('<i class="ck-sdot ok" aria-hidden="true"></i><b>lang-demo</b><span class="chip ok">active</span>'));
  assert.ok(a.includes('<span>1/4 done</span><span class="ck-spp-tag hot">1 needs you</span><span class="ck-spp-tag ck-soon">#41 in '), a.slice(a.indexOf('ck-sppills'), a.indexOf('ck-sppills') + 1200));
  const late = t.checklistHtml(base({ sprints: [sprintItem()] }));
  assert.ok(late.includes('<span class="ck-spp-tag bad">#41 missed</span>'));
  // the order: active, paused, proposed; an ended sprint gets no pill
  const ord = t.checklistHtml(base({ sprints: [future({ name: 'p1', status: 'proposed' }), future({ name: 'z', status: 'paused' }), future({ name: 'a1' }), future({ name: 'old', status: 'ended' })] }));
  const pos = (n) => ord.indexOf('data-ckspr="' + n + '" title');
  assert.ok(pos('a1') >= 0 && pos('a1') < pos('z') && pos('z') < pos('p1') && pos('old') === -1, 'pill order');
  // the sprint part shows only the selected sprint: the first pill by default, else the owner's pick while it is live
  assert.ok(ord.includes('<button class="ck-spp cur" role="listitem" data-ckspr="a1"'), 'the first pill is selected');
  assert.ok(ord.includes('data-sprint-name="a1"') && !ord.includes('data-sprint-name="z"') && !ord.includes('data-sprint-name="p1"'), 'only the card of a1');
  assert.ok(!ord.includes('ck-sp-grp') && !ord.includes('ck-sp-count'), 'no group headings and no count line');
  t.setPick('z');
  const picked = t.checklistHtml(base({ sprints: [future({ name: 'z', status: 'paused' }), future({ name: 'a1' })] }));
  assert.ok(picked.includes('<button class="ck-spp cur" role="listitem" data-ckspr="z"') && picked.includes('data-sprint-name="z"') && !picked.includes('data-sprint-name="a1"'),
    'a picked paused sprint shows alone');
  t.setPick('gone');
  assert.ok(t.checklistHtml(base({ sprints: [future({ name: 'a1' })] })).includes('data-sprint-name="a1"'), 'a pick that is not live falls back to the first pill');
  t.setPick('');
  // no sprints field: no Sprints box and no history, but the sprint part (goals) shows
  const c = t.checklistHtml(base());
  assert.ok(!c.includes('>Sprints</h3>') && !c.includes('Sprint history'), 'no sprints field, no Sprints box');
  assert.ok(!c.includes('ck-sppills'), 'no sprint, no pills');
  assert.ok(c.includes('<div class="ck-view" data-ckv="sprint">') && c.indexOf('<div class="ck-view" data-ckv="sprint">') < c.indexOf('Goals &amp; rules'), 'the goals are in the sprint part');
  // the history is in the sprint part, after the sprint cards
  const hist = t.checklistHtml(base({ sprints: [future(), sprintItem({ name: 'old', status: 'ended' })] }));
  assert.ok(hist.indexOf('>Sprints</h3>') < hist.indexOf('Sprint history') && hist.indexOf('Sprint history') < hist.indexOf('Goals &amp; rules'));
  // one page: the now part (Needs you now), then the sprint part (the sprints, the history and the goals); both show
  const order = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })], conductor: { on: true, leads: [], go: [] } }));
  const at2 = (x) => order.indexOf(x);
  assert.ok(at2('<div class="ck-view" data-ckv="now">') < at2('Needs you now') && at2('Needs you now') < at2('<div class="ck-view" data-ckv="sprint">') &&
    at2('<div class="ck-view" data-ckv="sprint">') < at2('>Sprints</h3>') && at2('>Sprints</h3>') < at2('Goals &amp; rules') && at2('<h3>Questions') === -1,
    'the parts in order');
  assert.ok(!order.includes('data-ckv="tickets"') && !order.includes('<h3>Tickets</h3>'), 'no Tickets view');
  // no one-line sprint summary above the sprint card: the card itself shows right under Needs you now
  const nowLine = t.checklistHtml(base({ sprints: [future()] }));
  assert.ok(!nowLine.includes('ck-nowsp') && !nowLine.includes('Open sprint</button>'), 'no sprint line in the now part');
});

test('the page: checklistHtml groups Needs you now by action, shows the merge queues, and folds the goals and questions', () => {
  const t = sprintPage();
  const pr = (n) => ({ number: n, state: 'OPEN', url: 'https://example.test/pull/' + n });
  const r = (slug, over = {}) => ({ project: 'acme-web', slug, title: 'T ' + slug, step: 'needs-you', pr: null, waits: null, archived: false, ...over });
  const m9 = r('m9', { pr: pr(9) }), m3 = r('m3', { pr: pr(3) }), m5 = r('m5', { pr: pr(5) }), rv = r('rv');
  const done = r('old', { step: 'done', pr: { number: 2, state: 'MERGED', url: 'https://example.test/pull/2' } });
  const parent = r('par', { step: 'planned', parent: true });
  // m9 is item 1 of the active sprint, m5 item 2; m3 is in no sprint
  const sprint = sprintItem({ deadline: Date.now() + 864e5, checkpoints: [], tickets: [
    { ref: '#41', label: 'A', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-web', slug: 'm9', step: 'needs-you', pr: null, archived: false }] },
    { ref: '#42', label: 'B', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-web', slug: 'm5', step: 'needs-you', pr: null, archived: false }] },
  ] });
  const d = { group: 'acme', projects: [{ name: 'acme-web' }], ledger: { path: '~/x', exists: false, text: '' }, questions: { items: [] }, sprints: [sprint],
    chain: { tickets: [{ key: 'x/y#41', url: null, done: false, plans: [parent, m9, done] }], untracked: [m3, m5, rv] } };
  const h = t.checklistHtml(d);
  const you = h.slice(h.indexOf('Needs you now'), h.indexOf('>Sprints</h3>'));
  // the title with its count and where the items come from; one pill and one section per action
  assert.ok(you.startsWith('Needs you now <span class="ck-cnt">4</span></h3><span class="ck-you-scope">lang-demo + backlog</span>'));
  assert.ok(you.includes('data-ck-you-tab="all">All (4)</button>') && you.includes('data-ck-you-tab="merge">Merge (3)</button>') && you.includes('data-ck-you-tab="review">Review plan (1)</button>'));
  assert.ok(you.includes('<div class="ck-sec ck-ysec-merge"><div class="ck-sec-h"><b>Merge (3)</b><span class="ck-sec-hint">one queue per target branch · none is ready now</span></div>'));
  assert.ok(you.includes('<div class="ck-sec ck-ysec-review"><div class="ck-sec-h"><b>Review a plan (1)</b>'));
  assert.ok(!you.includes('ck-ask') && !you.includes('ck-ysec-confirm') && !you.includes('ck-ysec-triage') && !you.includes('data-ck-you-tab="answer"'), 'an empty kind does not show');
  // the merges: sprint items first in ticket order, then by PR number; each row is numbered and links its PR
  const order = ['m9', 'm5', 'm3'].map((x) => you.indexOf('data-sopen="acme-web/' + x + '"'));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], 'the merge order: ' + order);
  // the server's queues give the order, the status chips and the PR to merge next; a PR in no queue comes last
  const x = (number, slug, label, cls, why) => ({ project: 'acme-web', slug, number, status: 'x', label, cls, why });
  const told = t.checklistHtml({ ...d, merge: [
    { project: 'acme-web', base: 'main', next: 3, answer: null, prs: [x(9, 'm9', 'Conflict', 'bad', 'conflicts with main'), x(3, 'm3', 'Ready', 'ok', 'a "good" one'), x(404, 'gone', 'Ready', 'ok', '')] },
    { project: 'acme-web', base: 'sprint/none', next: null, answer: null, prs: [x(405, 'gone2', 'Ready', 'ok', '')] }] });
  const tYou = told.slice(told.indexOf('Needs you now'), told.indexOf('>Sprints</h3>'));
  const tOrder = ['m9', 'm3', 'm5'].map((y) => tYou.indexOf('data-sopen="acme-web/' + y + '"'));
  assert.ok(tOrder[0] > 0 && tOrder[0] < tOrder[1] && tOrder[1] < tOrder[2], 'the queue order: ' + tOrder);
  assert.ok(tYou.includes('<div class="ck-msp">acme-web → <b>main</b> <span class="dim">· 2</span> · <b class="ck-mnext">merge next: #3</b></div>'));
  assert.ok(tYou.includes('<span class="chip bad" title="conflicts with main">Conflict</span></div>') && tYou.includes('title="a &quot;good&quot; one">Ready</span>'));
  assert.ok(tYou.indexOf('<div class="ck-msp">acme-web <span class="dim">· 1</span></div>') > tOrder[1], 'the PR in no queue has its own line');
  assert.ok(!tYou.includes('sprint/none') && !tYou.includes('gone'), 'a queue PR with no row does not show');
  assert.ok(tYou.includes('<b>Merge (3)</b><span class="ck-sec-hint">one queue per target branch</span>'));
  const ans = t.checklistHtml({ ...d, merge: [{ project: 'acme-web', base: 'main', next: null, answer: 9, prs: [x(9, 'm9', 'Your answer', 'warn', '')] }] });
  assert.ok(ans.includes(' · answer next: #9</div>'));
  // a Merge row: the project, the PR, its ticket numbers (from the chain), then the title; no sprint chip per row
  // every part opens inside the dashboard: the PR number opens the Plan tab, the ticket opens its sprint
  assert.ok(you.includes('<div class="ck-yrow ck-mrow"><span class="ppill">acme-web</span><a class="ck-pr" href="#" data-sopen="acme-web/m9" data-ptab="plan" title="Open the plan of PR #9">PR #9</a>' +
    '<span class="ck-mtks"><a class="ck-mtk" href="#" data-ck-tk-sprint="lang-demo" title="x/y#41 · open sprint lang-demo">#41</a></span><a class="ck-yt" href="#" data-sopen="acme-web/m9" title="T m9">T m9</a></div>'));
  const mergeSec = you.slice(you.indexOf('ck-ysec-merge'), you.indexOf('ck-ysec-review'));
  assert.ok(!mergeSec.includes('target="_blank"') && !mergeSec.includes('example.test/pull'), 'no GitHub link in the Merge rows');
  assert.ok(you.includes('data-sopen="acme-web/m3"') && you.includes('<span class="ck-mtks"></span><a class="ck-yt" href="#" data-sopen="acme-web/m3"'), 'a PR with no ticket has no number');
  // with no queues yet, all rows sit under one line of their project
  assert.ok(you.includes('<div class="ck-msp">acme-web <span class="dim">· 3</span></div>'));
  assert.ok(!you.slice(you.indexOf('ck-ysec-merge'), you.indexOf('ck-ysec-review')).includes('class="chip"'), 'no sprint chip in a Merge row');
  // the plan with no open PR is in Review a plan, with a Review button and no PR link
  assert.ok(you.includes('data-sopen="acme-web/rv" title="T rv">T rv</a><span class="ck-ytag"></span><button class="mini ck-review" data-sopen="acme-web/rv">Review</button></div>'));
  // a pill shows one kind; a pill of a kind with no items shows all
  t.setYouTab('review');
  const onlyRv = t.checklistHtml(d);
  assert.ok(onlyRv.includes('ck-ysec-review') && !onlyRv.includes('ck-ysec-merge') && onlyRv.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-ck-you-tab="review">'));
  t.setYouTab('confirm');
  assert.ok(t.checklistHtml(d).includes('ck-ysec-merge'), 'an empty kind shows all');
  t.setYouTab('all');
  // a planned (parent) plan and a done plan are in no list: the checklist has no Tickets box
  assert.ok(!h.includes('acme-web/par') && !h.includes('acme-web/old'));
  // the reference parts fold: closed by default, open after the owner opens them (ckOpenAttr reads ckFolds)
  assert.ok(h.includes('<details class="ck-box ck-fold" data-ckfold="goals"><summary><h3>Goals &amp; rules'));
  assert.ok(!h.includes('data-ckfold="questions"'), 'no Questions box');
});

test('the page: ckOpenAttr keeps the owner\'s fold, and ckChatTabsHtml shows one dock tab per lead with its state', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const t = new Function('projPill', [TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m), pick(/^const ckFolds = .*$/m), pick(/^const ckOpenAttr = .*$/m),
    pick(/^const ckLeadState = .*$/m), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function ckChatTabsHtml\(K, ckChat\) \{[\s\S]*?\n\}$/m),
    'return { ckFolds, ckOpenAttr, ckChatTabsHtml };'].join('\n'))((name) => '<span class="ppill">' + name + '</span>');
  assert.equal(t.ckOpenAttr('goals', false), '');
  assert.equal(t.ckOpenAttr('you-merge', true), ' open');
  t.ckFolds.set('goals', true); t.ckFolds.set('you-merge', false);
  assert.equal(t.ckOpenAttr('goals', false), ' open', 'the owner opened it');
  assert.equal(t.ckOpenAttr('you-merge', true), '', 'the owner closed it');
  // acme-api has no lead field (an older server): slot lead
  const K = { live: true, busy: false, asks: false, leads: [
    { project: 'acme-api', live: false, busy: false, asks: false }, { project: 'acme-web', lead: 'lead', live: true, busy: true, asks: false },
    { project: 'acme-e2e', lead: 'lead', live: true, busy: false, asks: true }] };
  // the lead tabs of the dock row: plan-style tabs (.stab sub), no Conductor tab (the group tab shows the conductor)
  const h = t.ckChatTabsHtml(K, null);
  assert.ok(!h.includes('Conductor') && !h.includes('data-lead=""'), 'no Conductor tab: the group tab of the dock is the conductor');
  assert.ok(!h.includes('data-lead="acme-api"'), 'a closed lead that is not open has no tab');
  assert.ok(h.includes('<div class="stab sub" role="presentation"><button class="stabgo" data-lead="acme-web" data-slot="lead" title="The lead acme-web lead: working"><span class="ppill">acme-web</span><span class="stabn">lead</span><span class="dot stabdot live"></span><span class="srt">working</span></button></div>'), 'a working lead: blue dot');
  assert.ok(h.includes('data-lead="acme-e2e" data-slot="lead" title="The lead acme-e2e lead: asks you"><span class="ppill">acme-e2e</span><span class="stabn">lead</span><span class="dot stabdot bad"></span>'), 'an asking lead: red dot');
  const w = t.ckChatTabsHtml(K, { project: 'acme-web', slug: 'lead' });
  assert.ok(w.includes('<div class="stab sub on" role="presentation"><button class="stabgo" data-lead="acme-web" data-slot="lead" aria-current="true"'), 'the lead tab is the open one');
  assert.equal((w.match(/ on"/g) || []).length, 1, 'only one open tab');
  // plan 3f D6: one tab per slot of a repo, each with its slot; only the shown slot is the open one
  const K2 = { live: true, leads: [{ project: 'acme-web', lead: 'lead', live: true }, { project: 'acme-web', lead: 'lead-2', live: true, asks: true }] };
  const w2 = t.ckChatTabsHtml(K2, { project: 'acme-web', slug: 'lead-2' });
  assert.ok(!w2.includes('data-slot="lead"'), 'an idle lead that is not open has no tab');
  assert.ok(w2.includes('<div class="stab sub on" role="presentation"><button class="stabgo" data-lead="acme-web" data-slot="lead-2" aria-current="true"'));
  assert.ok(!t.ckChatTabsHtml({ leads: [{ project: 'x', lead: '<b>', live: true, busy: true }] }, null).includes('<b>'), 'the slot is escaped');
  assert.equal(t.ckChatTabsHtml({ asks: true, leads: [] }, null), '', 'no lead, no tabs');
  assert.equal(t.ckChatTabsHtml(null, null), '', 'no conductor field, no tabs');
  assert.ok(!t.ckChatTabsHtml({ leads: [{ project: '<b>x</b>', live: true, busy: true }] }, null).includes('data-lead="<b>'), 'the project is escaped in the attribute');
  // only the open tab of an idle or closed lead shows, with ✕ (back to the conductor); a working or asking lead has no ✕
  const o = t.ckChatTabsHtml(K, { project: 'acme-api', slug: 'lead' });
  assert.ok(o.includes('<div class="stab sub on" role="presentation"><button class="stabgo" data-lead="acme-api" data-slot="lead" aria-current="true" title="The lead acme-api lead: closed"><span class="ppill">acme-api</span><span class="stabn">lead</span><span class="dot stabdot "></span><span class="srt">closed</span></button><button type="button" class="stabx" data-closelead="1" aria-label="Close the tab of acme-api lead"'), 'the open closed lead has ✕');
  assert.equal((o.match(/data-closelead/g) || []).length, 1, 'only the open quiet tab has ✕: a working or asking lead has none');
});

test('the page: ledgerBody, groupNameFor and the group bar', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const leftMenu = readFileSync(new URL('../../features/plans/left-menu.js', import.meta.url), 'utf8').replaceAll('export ', '');
  const pickMenu = (re) => { const m = leftMenu.match(re); assert.ok(m, 'left-menu.js has ' + re); return m[0]; };
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const t = new Function([TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m), pick(/^const groupNameFor = [\s\S]*?;$/m),
    pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m), pickMenu(/^const groupFold = [\s\S]*?;$/m),
    pickMenu(/^function groupFoldNext\(g, names, closed\) \{[\s\S]*?\n\}$/m), pickMenu(/^const FOLD_SVG = [\s\S]*?;$/m), pickMenu(/^const GROUP_FOLD = \{[\s\S]*?\n\};$/m),
    pickMenu(/^function groupBarHtml\(group, info, on, fold = 'open', repos = 0\) \{[\s\S]*?\n\}$/m),
    'return { ledgerBody, groupNameFor, groupBarHtml, groupFold, groupFoldNext };'].join('\n'))();
  assert.equal(t.ledgerBody(''), '');
  assert.equal(t.ledgerBody('# Ledger: g\n\nGoals, holds and notes of this group. The dashboard computes the tickets, plans and PRs by itself.\n\n## Goals\n\n## Holds\n\n## Notes\n'), '');
  assert.equal(t.ledgerBody('# Ledger: g\r\n\r\n## Goals\r\n\r\n- Ship\r\n\r\n## Holds\r\n\r\n## Notes\r\n\r\nA note\r\n'), '## Goals\n\n- Ship\n\n## Notes\n\nA note');
  assert.equal(t.ledgerBody('Intro text\n\n## Goals\n\n- Ship\n'), 'Intro text\n\n## Goals\n\n- Ship', 'own text before the first section stays');

  assert.equal(t.groupNameFor('Acme'), 'acme');
  assert.equal(t.groupNameFor('Acme Corp / EU'), 'acme-corp-eu');
  assert.equal(t.groupNameFor('..'), 'group');
  assert.equal(t.groupNameFor(''), 'group');
  assert.equal(t.groupNameFor('x'.repeat(60)).length, 40);

  const on = t.groupBarHtml('acme-product', { tickets: 2, needsYou: 1 }, true);
  assert.ok(on.includes('data-ckgroup="acme-product"') && on.includes('class="grpbar on"') && on.includes('aria-pressed="true"'));
  assert.ok(on.includes(icon('checklist') + 'acme-product') && on.includes('2 tickets') && on.includes('1 needs you'));
  const off = t.groupBarHtml('a"b', { tickets: 1, needsYou: 0 }, false);
  assert.ok(off.includes('1 ticket<') && !off.includes('needs you</span>') && off.includes('data-ckgroup="a&quot;b"') && off.includes('aria-pressed="false"'));
  assert.ok(t.groupBarHtml('g', undefined, false).includes('0 tickets'), 'a state from an older server has no groupInfo');
  // the fold button is its own button beside the checklist button (a button in a button is not valid HTML)
  assert.ok(on.includes('<button class="grpfold" data-grpfold="acme-product"') && on.includes('data-fold="open"') && on.includes('</svg></button><button class="grpopen"'));
  assert.ok(!/<button[^>]*>[^<]*<button/.test(on));
  const hidden = t.groupBarHtml('acme-product', { tickets: 2, needsYou: 0 }, false, 'hide', 3);
  assert.ok(hidden.includes('data-fold="hide"') && hidden.includes('M8.5 3.5 13 8') && hidden.includes('2 tickets · 3 repos hidden'));
  assert.ok(t.groupBarHtml('g', null, false, 'min', 1).includes('data-fold="min"'));
  assert.ok(!on.includes('repos hidden'), 'an open group says nothing about hidden repos');

  // one click folds the plans, the next hides the projects, the next shows all again
  const names = ['acme-api', 'acme-web'];
  const closed = new Set(['other']);
  assert.equal(t.groupFold('acme-product', names, closed), 'open');
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'min');
  assert.deepEqual([...closed].sort(), ['acme-api', 'acme-web', 'other']);
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'hide');
  assert.ok(closed.has('grp:acme-product'));
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'open');
  assert.deepEqual([...closed], ['other'], 'the folds of other projects stay');
  // a project folded by hand: the group is still open until all of its projects are folded
  assert.equal(t.groupFold('acme-product', names, new Set(['acme-api'])), 'open');
  assert.equal(t.groupFold('acme-product', [], new Set()), 'open');
});

test('the page: the board form shows the board, saves the trimmed text or null, and shows a refused save', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<dialog id="boarddlg" aria-labelledby="boarddlgt"><\/dialog>/);
  const m = src.match(/^function openBoardForm\(group, current, save\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has openBoardForm');
  const el = () => ({ on: {}, hidden: true, textContent: '', value: '', addEventListener(type, fn) { this.on[type] = fn; }, select() { this.selected = true; } });
  const make = () => {
    const D = { innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    const els = { boarddlg: D, boardcancel: el(), boardform: el(), boardval: el(), boarderr: el() };
    return { D, els };
  };
  const run = (w, group, current, save) => new Function('byId', 'esc', 'escA', 'group', 'current', 'save',
    m[0] + '\nopenBoardForm(group, current, save);')((id) => w.els[id], (x) => String(x).replace(/</g, '&lt;'), (x) => String(x).replace(/"/g, '&quot;'), group, current, save);
  const submit = (w) => w.els.boardform.on.submit({ preventDefault() {} });
  // the form opens with the escaped group and board, and the field is selected
  const saves = [];
  let w = make();
  run(w, 'acme<b>', 'example/1"x', async (b) => { saves.push(b); return ''; });
  assert.equal(w.D.open, true);
  assert.ok(w.D.innerHTML.includes('GitHub board of acme&lt;b>') && w.D.innerHTML.includes('value="example/1&quot;x"'), w.D.innerHTML);
  assert.equal(w.els.boardval.selected, true);
  // Save gives the trimmed text and closes; an empty field gives null
  w.els.boardval.value = '  example/2 ';
  await submit(w);
  assert.deepEqual(saves, ['example/2']);
  assert.equal(w.D.open, false);
  w = make();
  run(w, 'acme', 'example/2', async (b) => { saves.push(b); return ''; });
  w.els.boardval.value = '   ';
  await submit(w);
  assert.deepEqual(saves, ['example/2', null]);
  // a refused save keeps the form open and shows the error
  w = make();
  run(w, 'acme', '', async () => 'bad board');
  w.els.boardval.value = 'a/b/1';
  await submit(w);
  assert.equal(w.D.open, true);
  assert.deepEqual([w.els.boarderr.hidden, w.els.boarderr.textContent], [false, 'bad board']);
  // Cancel closes and saves nothing
  w = make();
  run(w, 'acme', 'example/1', async (b) => { saves.push(b); return ''; });
  w.els.boardcancel.on.click();
  assert.equal(w.D.open, false);
  assert.equal(saves.length, 2);
});

test('the page: the PO logins form splits the logins, saves an empty list, and shows a refused save', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function openTrustedForm\(group, current, save\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has openTrustedForm');
  const el = () => ({ on: {}, hidden: true, textContent: '', value: '', addEventListener(type, fn) { this.on[type] = fn; }, select() { this.selected = true; } });
  const make = () => {
    const D = { innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    return { D, els: { boarddlg: D, trustcancel: el(), trustform: el(), trustval: el(), trusterr: el() } };
  };
  const run = (w, group, current, save) => new Function('byId', 'esc', 'escA', 'group', 'current', 'save',
    m[0] + '\nopenTrustedForm(group, current, save);')((id) => w.els[id], (x) => String(x).replace(/</g, '&lt;'), (x) => String(x).replace(/"/g, '&quot;'), group, current, save);
  const submit = (w) => w.els.trustform.on.submit({ preventDefault() {} });
  const saves = [];
  let w = make();
  run(w, 'acme<b>', 'ana-po"x', async (b) => { saves.push(b); return ''; });
  assert.equal(w.D.open, true);
  assert.ok(w.D.innerHTML.includes('PO logins of acme&lt;b>') && w.D.innerHTML.includes('value="ana-po&quot;x"'), w.D.innerHTML);
  assert.equal(w.els.trustval.selected, true);
  // spaces, commas and semicolons split the logins; an empty field saves an empty list
  w.els.trustval.value = ' ana-po, bea-po;cid-po  ';
  await submit(w);
  w = make();
  run(w, 'acme', '', async (b) => { saves.push(b); return ''; });
  w.els.trustval.value = '  ';
  await submit(w);
  assert.deepEqual(saves, [['ana-po', 'bea-po', 'cid-po'], []]);
  assert.equal(w.D.open, false);
  // a refused save keeps the form open and shows the error
  w = make();
  run(w, 'acme', '', async () => 'bad login: a b');
  w.els.trustval.value = 'x';
  await submit(w);
  assert.equal(w.D.open, true);
  assert.deepEqual([w.els.trusterr.hidden, w.els.trusterr.textContent], [false, 'bad login: a b']);
  // Cancel closes and saves nothing
  w = make();
  run(w, 'acme', 'ana-po', async (b) => { saves.push(b); return ''; });
  w.els.trustcancel.on.click();
  assert.equal(w.D.open, false);
  assert.equal(saves.length, 2);
  // the conductor settings open it and post to /api/questions/trusted
  assert.match(src, /openTrustedForm\(pick, trustBtn\.dataset\.trusted \|\| '', async \(logins\) => \{\n\s*try \{\n\s*const r = await post\('\/api\/questions\/trusted', \{ group: pick, trustedLogins: logins \}\);/);
});

test('the page: the group form, the group bar and the ⋯ Checklist all show the checklist in the right area', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<dialog id="grpdlg" aria-labelledby="grpdlgt"><\/dialog>/);
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /querySelectorAll\('\[data-ckgroup\]'\)\.forEach\(\(el\) =>\s*el\.addEventListener\('click', \(\) => \{\s*const g = el\.dataset\.ckgroup;\s*groupFoldToggle\(g, state\.filter\(\(s\) => s\.group === g\)\.map\(\(s\) => s\.name\), collapsedProjects\);\s*saveCollapsed\(\); showChecklist\(g\); renderList\(\);/, 'a click on the group bar opens or closes the group and shows its checklist');
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /querySelectorAll\('\[data-grpadd\]'\)\.forEach\(\(el\) =>\s*el\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); openGroupForm\(el\.dataset\.grpadd\); \}\)\);/);
  assert.match(src, /byId\('checkBtn'\)\.addEventListener\('click', \(\) => showChecklist\(\)\);/);
  // the fold button moves the group one fold on and keeps it in the folds the page remembers
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /groupFoldNext\(g, state\.filter\(\(s\) => s\.group === g\)\.map\(\(s\) => s\.name\), collapsedProjects\);\s*saveCollapsed\(\); renderList\(\);/);
  // a hidden group shows its cards for a search, and a plan opened from a tab or the palette shows the group again
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /const cards = fold === 'hide' && !filtering \? '' :/);
  assert.match(readFileSync(new URL('../plans/left-menu.js', import.meta.url), 'utf8'), /if \(g\) folds\.push\('grp:' \+ g\);/);
  // the form saves through the Settings save, and a shortcut does nothing while it is open
  assert.match(readFileSync(new URL('../plans/left-menu.js', import.meta.url), 'utf8'), /for \(const entry of reg\) if \(names\.includes\(entry\.name\)\) entry\.group = group;/);
  assert.match(readFileSync(new URL('../../page/js/shell/keys.js', import.meta.url), 'utf8'), /byId\('seldlg'\)\.open \|\| byId\('grpdlg'\)\.open[ ;]/);
  // ⚙ Settings suggests the existing groups
  const settings = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'settings', 'panel.js'), 'utf8');
  assert.match(settings, /list="grplist"/);
  assert.match(settings, /'<datalist id="grplist">'/);
});

test('the page: drag a project onto a group box to join it, or onto a client name to leave its group', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const css = pageCss();
  const leftMenu = readFileSync(new URL('../plans/left-menu.js', import.meta.url), 'utf8').replaceAll('export ', '');
  const pickMenu = (re) => { const m = leftMenu.match(re); assert.ok(m, 'left-menu.js has ' + re); return m[0]; };
  const t = new Function([pickMenu(/^const groupOffer = .*$/m), pickMenu(/^function projDropGroup\(el, proj\) \{[\s\S]*?\n\}$/m),
    pickMenu(/^const FOLD_SVG = [\s\S]*?;$/m), pickMenu(/^const GROUP_FOLD = \{[\s\S]*?\n\};$/m),
    'return { groupOffer, projDropGroup, GROUP_FOLD };'].join('\n'))();
  // a fake element: closest() finds the first ancestor that the selector names
  const node = (chain) => ({ closest: (sel) => chain.find((n) => sel.split(',').some((s) => n.is(s.trim()))) || null });
  const box = (g) => ({ is: (s) => s === '[data-grp]', dataset: { grp: g } });
  const head = { is: (s) => s === '.ghead[data-client]', dataset: { client: 'Acme' } };
  const plain = { is: () => false };
  const api = { name: 'acme-api', group: 'acme-product' }, e2e = { name: 'acme-e2e', group: '' };
  assert.equal(t.projDropGroup(node([plain, box('acme-product')]), e2e), 'acme-product', 'a project without a group joins the box');
  assert.equal(t.projDropGroup(node([box('beta')]), api), 'beta', 'a project moves to another group');
  assert.equal(t.projDropGroup(node([box('acme-product')]), api), null, 'its own group: nothing changes');
  assert.equal(t.projDropGroup(node([head]), api), '', 'a client name takes the project out of its group');
  assert.equal(t.projDropGroup(node([head]), e2e), null, 'a project without a group: the client name changes nothing');
  assert.equal(t.projDropGroup(node([plain]), e2e), null);
  assert.equal(t.projDropGroup(null, e2e), null);
  assert.equal(t.projDropGroup(node([box('g')]), null), null, 'no drag on its way');

  const st = [{ client: 'Acme', group: '' }, { client: 'Acme', group: '' }, { client: 'Beta', group: '' }, { client: 'Beta', group: 'b' }];
  assert.equal(t.groupOffer('Acme', st), true, 'two projects without a group: the link shows');
  assert.equal(t.groupOffer('Beta', st), false, 'one project without a group: no link');

  // the three fold drawings share one 16 × 16 box, so each sits in the middle of its button
  for (const [svg] of Object.values(t.GROUP_FOLD)) assert.match(svg, /^<svg viewBox="0 0 16 16"/);
  assert.match(css, /\.grpfold \{[^}]*display:inline-flex; align-items:center; justify-content:center;[^}]*padding:0;/);

  // the project header is the handle; the form and the drop save the same way
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /data-toggle="' \+ escA\(pr\) \+ '" draggable="true" data-drag-proj="'/);
  assert.match(src, /const r = await saveGroups\(picked, name\);/);
  assert.match(leftMenu, /const r = await saveGroups\(\[proj\.name\], g\);/);
  assert.match(readFileSync(new URL('../../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /'<div class="grpbox' \+ \(cards \? '' : ' folded'\) \+ '" data-grp="' \+ escA\(g\) \+ '">'/);
});

test('the page: a clicked button that starts a request shows a spinner and takes no more clicks until it answers', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function trackButtonFetches\(doc, realFetch, later\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has trackButtonFetches');
  assert.match(src, /window\.fetch = trackButtonFetches\(document,/, 'the page wraps its fetch');
  const io = src.match(/^function iconOnly\(b\) \{[\s\S]*?\n\}$/m);
  assert.ok(io, 'main.js has iconOnly');
  const track = new Function(io[0] + '\n' + m[0] + '\nreturn trackButtonFetches;')();
  const makeBtn = (childNodes = [{ nodeName: '#text', textContent: 'Save' }]) => {
    const cls = new Set(), attrs = {};
    const b = { classList: { add: (c) => cls.add(c), remove: (...cs) => cs.forEach((c) => cls.delete(c)), has: (c) => cls.has(c),
      toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) },
      setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs, childNodes };
    b.closest = (sel) => (sel === 'button' ? b : null);
    return b;
  };
  let capture = null, laters = [], answers = [], fails = [], handlerRuns = 0;
  const doc = { addEventListener: (type, fn, cap) => { if (type === 'click' && cap) capture = fn; } };
  const realFetch = () => new Promise((res, rej) => { answers.push(res); fails.push(rej); });
  const f = track(doc, realFetch, (fn) => laters.push(fn));
  const click = (target) => {
    const e = { target, stopped: false, preventDefault() {}, stopImmediatePropagation() { this.stopped = true; } };
    capture(e);
    if (!e.stopped) { handlerRuns++; return true; }
    return false;
  };
  const tick = () => { laters.splice(0).forEach((fn) => fn()); };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  const b = makeBtn();
  assert.equal(click(b), true);
  const r1 = f('/api/x'), r2 = f('/api/y');
  tick();
  assert.ok(b.classList.has('loading'), 'the button shows the spinner');
  assert.equal(b.attrs['aria-busy'], 'true');
  assert.equal(click(b), false, 'a second click is blocked');
  answers[0]('one'); await flush();
  assert.ok(b.classList.has('loading'), 'it waits for every request it started');
  answers[1]('two'); await flush();
  assert.equal(await r1, 'one'); assert.equal(await r2, 'two');
  assert.ok(!b.classList.has('loading'), 'the spinner goes away when the requests answer');
  assert.equal(b.attrs['aria-busy'], undefined);
  assert.equal(click(b), true, 'the button takes clicks again');
  tick();

  // a request after the click turn (a poll) holds no button
  const c = makeBtn();
  click(c); tick(); f('/api/state');
  assert.ok(!c.classList.has('loading'));
  // a failed request frees the button too
  const d = makeBtn();
  click(d); const rd = f('/api/z'); tick();
  assert.ok(d.classList.has('loading'));
  fails[fails.length - 1](new Error('offline'));
  await assert.rejects(rd, /offline/, 'the caller still sees the error');
  await flush();
  assert.ok(!d.classList.has('loading'), 'a failed request frees the button');
  assert.equal(click(d), true);
  tick();
  assert.ok(!b.classList.has('iconload'), 'a button with a label keeps its spinner after the label');

  // a button with only an icon: the spinner takes the icon's place, and leaves with the request
  const ic = makeBtn([{ nodeName: '#text', textContent: ' ' }, { nodeName: 'svg', textContent: '' }]);
  click(ic); f('/api/pr-refresh'); tick();
  assert.ok(ic.classList.has('loading') && ic.classList.has('iconload'));
  answers[answers.length - 1]('ok'); await flush();
  assert.ok(!ic.classList.has('loading') && !ic.classList.has('iconload'));
  const css = pageCss();
  assert.match(css, /button\.loading\.iconload > svg \{ visibility:hidden; \}/);
  assert.match(css, /button\.loading\.iconload::after \{ position:absolute; inset:0; margin:auto; \}/);
});

test('the page: only a plan link of a sprint table row opens the peek (data-peek-sprint)', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const a42 = sprintItem().tickets[1].plans[0];
  const base = { group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [{ ref: '#42', plans: [a42] }], untracked: [] }, questions: { items: [] } };
  const h = t.checklistHtml({ ...base, sprints: [sprintItem()] });
  assert.ok(h.includes('<a href="#" data-peek-sprint="lang-demo" data-sopen="acme-api/a42"'), 'the sprint row link');
  assert.ok(h.includes('<a class="ck-yt" href="#" data-sopen="acme-api/a42"'), 'the Needs you now link opens the full page');
  assert.equal(h.split('data-peek-sprint=').length - 1, 1, 'only the table row has the attribute');
  // an ended sprint with a plan that names it: the warning card's table opens the full page, the history opens the peek
  const ended = sprintItem({ status: 'ended', others: [{ project: 'acme-api', slug: 'a99', title: 'Old plan' }] });
  const box = t.sprintBoxHtml([ended], now);
  assert.ok(box.includes('<a href="#" data-sopen="acme-api/a42"') && !box.includes('data-peek-sprint'), box);
  assert.ok(t.sprintHistoryHtml([ended], now).includes('<a href="#" data-peek-sprint="lang-demo" data-sopen="acme-api/a42"'));
});

test('the page: the sprint card shows the sprint issue link and its error in the deadline line', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const dl = (h) => (h.match(/<span class="ck-sp-dl">([\s\S]*?)<\/span><\/div><\/div>/) || [])[1] || '';
  const link = dl(t.sprintBoxHtml([sprintItem({ issue: { url: 'https://github.com/example/acme-api/issues/88', number: 88, error: null } })], now));
  assert.ok(link.includes(' · <a href="https://github.com/example/acme-api/issues/88" target="_blank" rel="noopener">issue #88</a>'), link);
  assert.ok(!link.includes('issue:'), link);
  // the URL is an attribute value: a quote and an ampersand are escaped, so the URL cannot end the attribute
  const odd = dl(t.sprintBoxHtml([sprintItem({ issue: { url: 'https://github.com/example/acme-api/issues/88?a=1&b="x"', number: 88, error: null } })], now));
  assert.ok(odd.includes('<a href="https://github.com/example/acme-api/issues/88?a=1&amp;b=&quot;x&quot;" target="_blank"'), odd);
  const bad = dl(t.sprintBoxHtml([sprintItem({ issue: { url: null, number: null, error: 'cannot read the issues of <example/acme-api>' } })], now));
  assert.ok(bad.includes(' · <span class="bad">issue: cannot read the issues of &lt;example/acme-api&gt;</span>'), bad);
  assert.ok(!bad.includes('<a '), bad);
  const none = dl(t.sprintBoxHtml([sprintItem({ issue: null })], now));
  assert.ok(none.startsWith('deadline ') && !none.includes('issue'), none);
});

test('the page: the sprint card shows a PO review line for each review request with an error', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const url = 'https://github.com/example/acme-api/pull/7';
  const rv = (over) => ({ pull: 'example/acme-api#7', url, requested: [], unconfirmed: [], error: null, ...over });
  const noPo = t.sprintBoxHtml([sprintItem({ reviews: [rv({ error: 'no PO is set: add a <trusted> PO login to the group' })] })], now);
  assert.ok(noPo.includes('<div class="bad">PO review: <a href="' + url + '" target="_blank" rel="noopener">#7</a> no PO is set: add a &lt;trusted&gt; PO login to the group</div>'), noPo);
  // the line comes after the footer with the deadline, inside the card
  assert.ok(noPo.indexOf('class="ck-sp-dl"') < noPo.indexOf('PO review:'), noPo);
  const unconf = t.sprintBoxHtml([sprintItem({ reviews: [rv({ unconfirmed: ['ana-po'], error: 'request not confirmed for ana-po: check the reviewers of the PR on GitHub' })] })], now);
  assert.ok(unconf.includes('#7</a> request not confirmed for ana-po: check the reviewers of the PR on GitHub</div>'), unconf);
  const odd = t.sprintBoxHtml([sprintItem({ reviews: [rv({ url: url + '?a=1&b="x"', error: 'x' })] })], now);
  assert.ok(odd.includes('<a href="' + url + '?a=1&amp;b=&quot;x&quot;" target="_blank"'), odd);
  // the broken record file: no PR, no link
  const broken = t.sprintBoxHtml([sprintItem({ reviews: [{ pull: null, url: null, requested: [], unconfirmed: [], error: 'the record file cannot be read' }] })], now);
  assert.ok(broken.includes('<div class="bad">PO review: the record file cannot be read</div>'), broken);
  assert.ok(!t.sprintBoxHtml([sprintItem({ reviews: [rv({ requested: ['ana-po'] })] })], now).includes('PO review'));
  assert.ok(!t.sprintBoxHtml([sprintItem({ reviews: [] })], now).includes('PO review'));
  assert.ok(!t.sprintBoxHtml([sprintItem()], now).includes('PO review'));
});

test('the page: the sprint card lists its follow-ups with a link, the origin and a planned chip; none in a search', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const fu = [
    { ref: 'example/acme-web#225', url: 'https://github.com/example/acme-web/issues/225?a=1&b="x"', project: 'acme-web', origin: ['#202'], from: 'run lang', at: '2026-12-01T10:00:00.000Z', planned: false },
    { ref: '#<226>', url: null, project: 'acme-web', origin: [], from: 'lead-1', at: '2026-12-01T09:00:00.000Z', planned: true },
  ];
  const h = t.sprintBoxHtml([sprintItem({ followUps: fu })], now);
  assert.ok(h.includes('<div class="ck-other-h"><b>Follow-ups (2)</b> <span class="dim">tickets made by this work; planned only when something is broken</span></div>'), h);
  assert.ok(h.includes('<div class="ck-row ck-fu"><a href="https://github.com/example/acme-web/issues/225?a=1&amp;b=&quot;x&quot;" target="_blank" rel="noopener">example/acme-web#225</a>' +
    ' <span class="dim">from #202</span> <span class="chip">not planned</span></div>'), h);
  assert.ok(h.includes('<div class="ck-row ck-fu">#&lt;226&gt; <span class="chip">planned</span></div>'), 'no url: no link; the ref is escaped');
  // the list comes after the ticket table
  assert.ok(h.indexOf('</table>') < h.indexOf('Follow-ups ('), h);
  assert.ok(!t.sprintBoxHtml([sprintItem()], now).includes('ck-fu'), 'no follow-ups: no list');
  assert.ok(!t.sprintBoxHtml([sprintItem({ followUps: [] })], now).includes('Follow-ups'));
  assert.ok(!t.sprintBoxHtml([sprintItem({ followUps: fu })], now, [], null, null, 'picker').includes('ck-fu'), 'a search draws no list');
  // an ended sprint shows its follow-up in the history fold
  const hist = t.sprintHistoryHtml([sprintItem({ status: 'ended', followUps: [fu[0]] })], now);
  assert.ok(hist.includes('<b>Follow-ups (1)</b>') && hist.includes('example/acme-web#225</a>'), hist);
});

test('the page: an ended long sprint has Force merge-back…; mergeBackText gives one line per repo (.plans/20261213-224917-merge-back-suite-hold.md)', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const long = t.sprintHistoryHtml([sprintItem({ status: 'ended', kind: 'long' })], now);
  assert.ok(long.includes('<button class="mini" data-sprint-force="lang-demo" title="Open the next merge-back PR even when the full suite of sprint/lang-demo is red or has not run.">' + icon('warn') + 'Force merge-back…</button>'), long);
  // the button comes after ✎ Edit, in the head of the row's summary (before its line of numbers)
  assert.ok(long.indexOf('data-sprint-act="open"') < long.indexOf('data-sprint-force') && long.indexOf('data-sprint-force') < long.indexOf('<span class="ck-hnums">'), long);
  assert.ok(!t.sprintHistoryHtml([sprintItem({ status: 'ended', kind: 'short' })], now).includes('data-sprint-force'), 'a short sprint');
  assert.ok(!t.sprintHistoryHtml([sprintItem({ status: 'ended' })], now).includes('data-sprint-force'), 'no kind');
  assert.ok(t.sprintHistoryHtml([sprintItem({ status: 'ended', kind: 'long', name: 'a"b' })], now).includes('data-sprint-force="a&quot;b"'), 'the name is escaped');
  assert.equal(mergeBackText({ ok: true, branch: 'sprint/lang-demo', done: false, forced: true, repos: [
    { project: 'acme-api', base: 'main', result: 'merged', number: 30 },
    { project: 'acme-web', base: 'main', result: 'opened', number: 31, forced: 'the full suite of sprint/lang-demo is red' },
  ] }), 'acme-api: merged #30\nacme-web: opened #31 (forced)');
  assert.equal(mergeBackText({ ok: true, done: false, repos: [{ project: 'acme-web', result: 'held', cause: 'the full suite runs now' }] }),
    'acme-web: held: the full suite runs now');
  assert.equal(mergeBackText({ ok: true, done: true, repos: [{ project: 'acme-api', result: 'merged', number: 30 }] }),
    'acme-api: merged #30\ndone: every repo is merged');
  assert.equal(mergeBackText({ ok: false, output: 'a merge-back of acme runs: try again' }), 'a merge-back of acme runs: try again');
});

test('the page: Force merge-back… drawn again by a state tick while its walk runs stays disabled (F11, .plans/20261213-224917-merge-back-suite-hold.md)', async () => {
  const src = readFileSync(new URL('./sprint-share.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function bindSprintBox\(body, group\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'sprint-share.js has bindSprintBox');
  const forceBusy = new Set(), posts = [], alerts = [];
  let paints = 0, answer, fail;
  const t = new Function('post', 'confirm', 'alert', 'renderChecklist', 'mergeBackText', 'forceBusy', 'bindAutoMerge', 'ctx', m[0] + '\nreturn { bindSprintBox };')(
    (url, data) => { posts.push([url, data]); return new Promise((r, j) => { answer = r; fail = j; }); },
    () => true, (x) => alerts.push(x), () => { paints++; }, mergeBackText, forceBusy, () => {}, {});
  const draw = (name = 'lang-demo', group = 'acme', dataset = { sprintForce: name }) => {
    const b = { dataset, disabled: false, on: null, addEventListener: (ev, fn) => { b.on = fn; } };
    t.bindSprintBox({ _ck: 'x', querySelectorAll: (sel) => (sel === '[data-sprint-force], [data-sprint-back]' ? [b] : []) }, group);
    return b;
  };
  const first = draw();
  assert.equal(first.disabled, false);
  const walk = first.on({ preventDefault() {} });
  assert.deepEqual(posts, [['/api/sprint/merge-back', { group: 'acme', name: 'lang-demo', force: true }]]);
  const again = draw();
  assert.equal(again.disabled, true, 'the button of the tick is disabled while the POST runs');
  assert.equal(draw('other-demo').disabled, false, 'another sprint of the group is not busy');
  assert.equal(draw('lang-demo', 'beta').disabled, false, 'the same sprint name in another group is not busy');
  // not awaited: a second walk would wait for an answer that never comes; the POST would be sent at once
  const second = again.on({ preventDefault() {} });
  assert.equal(posts.length, 1, 'a click on the drawn-again button posts nothing');
  await second;
  answer({ ok: true, done: false, repos: [{ project: 'acme-web', result: 'opened', number: 90, forced: 'red' }] });
  await walk;
  assert.deepEqual(alerts, ['acme-web: opened #90 (forced)']);
  assert.equal(paints, 1);
  assert.equal(draw().disabled, false, 'after the answer the button is enabled again');
  // a failed POST also ends the busy state
  const failed = draw().on({ preventDefault() {} });
  assert.equal(draw().disabled, true);
  fail(new Error('network down'));
  await failed;
  assert.equal(alerts.pop(), '⚠️ Cannot run the merge-back: network down');
  assert.equal(draw().disabled, false, 'after a failed POST the button is enabled again');
  // the button of a merging sprint's Next card: the same walk with no force
  const back = draw('lang-demo', 'acme', { sprintBack: 'lang-demo' }).on({ preventDefault() {} });
  assert.deepEqual(posts.at(-1), ['/api/sprint/merge-back', { group: 'acme', name: 'lang-demo' }]);
  answer({ ok: true, done: true, repos: [] });
  await back;
});

test('the page: the search shows every live sprint with a match, only the matching rows, open and not saved', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const other = sprintItem({ name: 'other', tickets: [{ ref: '#60', label: 'Codex steps', projects: [], done: false, alsoIn: [], plans: [] }] });
  const list = [sprintItem(), other];
  const h = t.sprintBoxHtml(list, now, [], null, 'lang-demo', 'picker');
  assert.ok(h.includes('lang-demo') && !h.includes('>other<'), 'only the card with a hit');
  // the card head can name #41 (its missed checkpoint): the rows are checked by their labels
  assert.ok(h.includes('Language picker') && !h.includes('MUST bug') && !h.includes('Language support'), 'only the matching row');
  assert.ok(h.includes('<td class="ck-tk-n">2</td>'), 'the row keeps its number');
  assert.ok(!h.includes('ck-nx') && !h.includes('ck-pills'), 'no Next card, no filter pills');
  assert.ok(h.includes('<div class="ck-box ck-sprint ck-spf">') && !h.includes('data-ckfold="sp:lang-demo"'), 'an open card, no fold');
  const c = t.sprintBoxHtml(list, now, [], null, 'lang-demo', 'codex');
  assert.ok(c.includes('Codex steps') && !c.includes('Language picker'), 'the pick does not apply');
  assert.equal(t.sprintBoxHtml(list, now, [], null, 'lang-demo', '   '), t.sprintBoxHtml(list, now, [], null, 'lang-demo'), 'spaces are no query');
  // a search hides the warning cards, Held by this sprint, the errors and the footer
  const fix = sprintItem({ name: 'gone', status: 'ended', others: [{ project: 'acme-api', slug: 'a99', title: 'Old plan' }] });
  const noisy = sprintItem({ errors: ['Bad line 4'] });
  const go = [{ project: 'acme-api', slug: 'a77', held: 'waits for sprint lang-demo (priority)' }];
  const plain = t.sprintBoxHtml([noisy, fix], now, go, null, null);
  for (const s of ['ck-sp-fix', 'Held by this sprint', 'Bad line 4', 'ck-sp-foot']) assert.ok(plain.includes(s), 'without a query: ' + s);
  const found = t.sprintBoxHtml([noisy, fix], now, go, null, null, 'picker');
  for (const s of ['ck-sp-fix', 'Held by this sprint', 'Bad line 4', 'ck-sp-foot']) assert.ok(!found.includes(s), 'with a query: no ' + s);
  assert.equal(t.sprintBoxHtml([fix], now, go, null, null, 'picker'), '', 'only a warning card: nothing to show');
  // the history: open with a hit, '' without one
  const ended = sprintItem({ status: 'ended' });
  const hist = t.sprintHistoryHtml([ended], now, 'picker');
  assert.ok(hist.startsWith('<details class="ck-box ck-hist" open>') && !hist.includes('data-ckfold="hist"'), hist.slice(0, 200));
  assert.equal(t.sprintHistoryHtml([ended], now, 'codex'), '');
});

test('the page: checklistHtml with a query shows only the sprint part, the box with the query and the match line', () => {
  const t = sprintPage();
  const base = { group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, sprints: [sprintItem()] };
  try {
    t.setQuery('picker ');
    const h = t.checklistHtml(base);
    assert.ok(h.includes('<div class="ck-view" data-ckv="sprint">') && h.includes('<div class="ck-view" data-ckv="now" hidden>'), 'only the sprint part shows');
    assert.ok(h.includes('id="ckq"') && h.includes('value="picker "'), 'the box keeps the text as typed');
    assert.ok(h.includes('<div class="ck-q-n">1 ticket matches · Esc clears</div>'));
    t.setQuery('bug');
    assert.ok(t.checklistHtml(base).includes('2 tickets match'));
    t.setQuery('nothing-here');
    assert.ok(t.checklistHtml(base).includes('No ticket matches “nothing-here”.'));
    t.setQuery('');
    const n = t.checklistHtml(base);
    assert.ok(!n.includes('ck-q-n') && n.includes('<div class="ck-view" data-ckv="now">') && n.includes('<div class="ck-view" data-ckv="sprint">'), 'no query: both parts show');
  } finally { t.setQuery(''); }
});

test('the page: a live sprint card has one engine select per step, the sprint value or global picked; no select on an ended sprint, a search or an item with no choices', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const live = (over) => sprintItem({ engines: { test: 'codex' }, engineChoices: engineChoices(), ...over });
  const selects = (h) => [...h.matchAll(/<select class="mini" data-sprint-engine="([^"]+)" data-sprint="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)]
    .map((m) => ({ step: m[1], sprint: m[2], picked: (m[3].match(/<option value="([^"]+)" selected>/) || [])[1] }));
  for (const status of ['active', 'paused', 'proposed']) {
    const h = t.sprintBoxHtml([live({ status })], now);
    const s = selects(h);
    assert.deepEqual(s.map((x) => x.step), ENGINE_STEPS, status);
    assert.deepEqual(s.map((x) => x.picked), ENGINE_STEPS.map((x) => x === 'test' ? 'codex' : 'global'), status);
    assert.ok(s.every((x) => x.sprint === 'lang-demo'), status);
    for (const c of engineChoices()) assert.ok(h.includes('aria-label="' + c.label + ' engine for sprint lang-demo"'), 'the label of ' + c.step);
    // the row is in the footer
    assert.ok(h.indexOf('ck-sp-foot') < h.indexOf('data-sprint-engine'), status);
  }
  assert.equal(selects(t.sprintBoxHtml([live({ status: 'ended', others: [{ project: 'acme-api', slug: 'a99', title: 'Old plan' }] })], now)).length, 0, 'the warning card of an ended sprint');
  assert.equal(selects(t.sprintHistoryHtml([live({ status: 'ended' })], now)).length, 0, 'the history');
  assert.equal(selects(t.sprintBoxHtml([live()], now, [], null, null, 'picker')).length, 0, 'a search result');
  assert.equal(selects(t.sprintBoxHtml([sprintItem()], now)).length, 0, 'an item with no engineChoices');
  // a name with a quote stays one attribute
  assert.ok(t.sprintBoxHtml([live({ name: 'a"b' })], now).includes('data-sprint="a&quot;b"'));
});

test('the page: a live sprint with a branch has the merge setting box, off or on, with one escaped line per PR that waits', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const card = (autoMerge, over = {}) => t.sprintBoxHtml([sprintItem({ kind: 'long', autoMerge, ...over })], now);
  const off = { on: false, able: true, waiting: [], error: null }, on = { ...off, on: true };
  const boxOff = '<input type="checkbox" data-sprint-auto="lang-demo">', boxOn = '<input type="checkbox" data-sprint-auto="lang-demo" checked>';
  for (const status of ['active', 'paused']) {
    const h = card(off, { status });
    assert.ok(h.includes(boxOff + '<span>Merge ready PRs into sprint/lang-demo</span>'), status);
    assert.ok(h.indexOf('ck-sp-foot') < h.indexOf(boxOff), 'the box is in the footer');
    assert.ok(card(on, { status }).includes(boxOn), status);
  }
  const url = 'https://github.com/example/acme-api/pull/13';
  const w = card({ ...on, waiting: [{ pull: 'example/acme-api#13', url: url + '?a="b"', reason: 'the check <lint> is red' }] });
  assert.ok(w.includes('<a href="' + url + '?a=&quot;b&quot;" target="_blank" rel="noopener" title="example/acme-api#13">#13</a> waits for you: the check &lt;lint&gt; is red</div>'), w);
  const done = card({ ...on, waiting: [{ pull: 'example/acme-api#13', url, reason: 'marked ready, checked again before the merge', done: true }] });
  assert.ok(done.includes('>#13</a>: marked ready, checked again before the merge</div>'), done);
  assert.ok(card({ ...on, error: 'the record <file> is broken' }).includes('Automatic merge: the record &lt;file&gt; is broken'));
  assert.ok(!t.sprintBoxHtml([sprintItem({ kind: 'long', autoMerge: on })], now, [], null, null, 'picker').includes('data-sprint-auto'), 'a search result');
});

test('the page: the merge setting shows no box where it cannot work: base branch, file errors (only while on), proposed, merging, no data', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 12, 0);
  const card = (on, over = {}) => t.sprintBoxHtml([sprintItem({ kind: 'long', autoMerge: { on, able: false, waiting: [], error: null }, ...over })], now);
  const base = card(false, { kind: 'normal' });
  assert.ok(base.includes('<span class="dim">Automatic merge: not possible, this sprint works on the base branch</span>'));
  assert.ok(!base.includes('data-sprint-auto'));
  const stopped = 'Automatic merge: stopped, the sprint file has errors';
  const errOff = card(false, { errors: ['Bad line 4'] }), errOn = card(true, { errors: ['Bad line 4'] });
  assert.ok(errOff.includes(stopped) && !errOff.includes('data-sprint-auto'), 'off: the owner cannot switch it on');
  assert.ok(errOn.includes(stopped) && errOn.includes('data-sprint-auto="lang-demo" checked'), 'on: the owner can switch it off');
  for (const status of ['proposed', 'merging']) {
    const h = card(true, { status });
    assert.ok(h.includes('ck-sp-foot') && !h.includes('ck-sp-am'), status);
  }
  // the box draws no card for an ended sprint, so this one asks the function itself
  const same = (x) => String(x), endedItem = sprintItem({ kind: 'long', status: 'ended', autoMerge: { on: true, able: false, waiting: [], error: null } });
  assert.equal(autoMergeHtml(endedItem, { esc: same, escA: same }), '', 'an ended sprint');
  assert.ok(!t.sprintBoxHtml([sprintItem({ kind: 'long', autoMerge: null })], now).includes('ck-sp-am'), 'no data');
});

test('the page: a group with two projects gets one merge box per project, and a click names the project', async () => {
  const s = sprintItem({ kind: 'long', autoMerge: { on: true, able: true, waiting: [], error: null, projects: [{ name: 'acme-api', on: false }, { name: 'acme-web', on: true }] } });
  const h = autoMergeHtml(s, { esc: String, escA: String });
  assert.ok(h.includes('<span>Merge ready PRs into sprint/lang-demo:</span>'));
  assert.ok(h.includes('data-project="acme-api"><span>acme-api</span>') && h.includes('data-project="acme-web" checked><span>acme-web</span>'));
  const old = { confirm: globalThis.confirm, document: globalThis.document }, posts = [], asked = [];
  globalThis.document = { body: null, activeElement: null };
  globalThis.confirm = (q) => { asked.push(q); return true; };
  try {
    const box = { dataset: { sprintAuto: 'lang-demo', project: 'acme-web' }, checked: true, focus() {}, addEventListener(ev, fn) { this[ev] = fn; } };
    bindAutoMerge({ querySelectorAll: () => [box] }, 'acme', { post: async (url, d) => { posts.push(d); return { ok: true }; }, renderChecklist: async () => {} });
    await box.change();
    assert.deepEqual(posts, [{ group: 'acme', name: 'lang-demo', on: true, project: 'acme-web' }]);
    assert.match(asked[0], /the PRs of acme-web in sprint lang-demo/);
  } finally { Object.assign(globalThis, old); }
});

test('the page: bindAutoMerge asks before it switches on, a cancel sends no POST, switching off asks nothing, an error shows', async () => {
  const old = { confirm: globalThis.confirm, alert: globalThis.alert, document: globalThis.document };
  const posts = [], asked = [], alerts = [], page = {};
  globalThis.document = { body: page, activeElement: page };
  let yes = false, paints = 0, answer = async () => ({ ok: true });
  globalThis.confirm = (q) => { asked.push(q); return yes; };
  globalThis.alert = (x) => { alerts.push(x); };
  try {
    const box = { dataset: { sprintAuto: 'lang-demo' }, checked: false, disabled: false, focused: 0, focus() { this.focused++; }, addEventListener(ev, fn) { this[ev] = fn; } };
    const body = { _ck: 'x', querySelectorAll: (sel) => (sel === '[data-sprint-auto]' ? [box] : []) };
    bindAutoMerge(body, 'acme', { post: (url, data) => { posts.push([url, data]); return answer(); }, renderChecklist: async () => { paints++; } });
    const click = (on) => { box.checked = on; return box.change(); };
    await click(true);
    assert.deepEqual(asked, ['Let the dashboard merge the PRs of sprint lang-demo into sprint/lang-demo? It merges only with green checks, no conflict and no open question. The PR to the base branch stays with you.']);
    assert.equal(box.checked, false, 'the cancel puts the box back');
    assert.deepEqual([posts.length, paints, body._ck], [0, 0, 'x']);
    yes = true;
    await click(true);
    assert.deepEqual(posts.pop(), ['/api/sprint/auto-merge', { group: 'acme', name: 'lang-demo', on: true }]);
    assert.deepEqual([paints, body._ck, box.focused], [1, null, 1]);
    asked.length = 0;
    await click(false);
    assert.deepEqual(posts.pop(), ['/api/sprint/auto-merge', { group: 'acme', name: 'lang-demo', on: false }]);
    assert.deepEqual([asked, alerts], [[], []]);
    answer = async () => ({ error: 'sprint not found' });
    await click(true);
    answer = async () => { throw new Error('network down'); };
    await click(true);
    assert.deepEqual(alerts, ['⚠️ sprint not found', '⚠️ Cannot save the merge setting: network down']);
    assert.equal(paints, 4, 'an error paints the saved setting again');
    // the owner clicked into another control while the POST ran: the box does not take the focus back
    const before = box.focused;
    answer = async () => { globalThis.document.activeElement = {}; return { ok: true }; };
    await click(true);
    assert.deepEqual([paints, box.focused], [5, before]);
  } finally { Object.assign(globalThis, old); }
});
