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

test('session tabs: open, close, number, step, prune, load and the closed stack', async () => {
  const page = readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('export ', '');
  const t = new Function(pageBlock(page, '// --- session tabs ---', '// --- end session tabs ---') +
    'return { tabsOpen, tabsPreview, tabsClose, tabAt, tabStep, tabsPrune, tabsShown, tabsLoad, closedPush, tabsMove, mruTouch, tabsByUse, switchStart, viewsLoad };')();
  // a dragged tab goes before or after the tab it is dropped on
  const abcd = ['a', 'b', 'c', 'd'];
  assert.deepEqual(t.tabsMove(abcd, 'd', 'a', false), ['d', 'a', 'b', 'c'], 'tab 4 to the first place');
  assert.deepEqual(t.tabsMove(abcd, 'a', 'c', true), ['b', 'c', 'a', 'd']);
  assert.deepEqual(t.tabsMove(abcd, 'a', 'c', false), ['b', 'a', 'c', 'd']);
  assert.deepEqual(t.tabsMove(abcd, 'b', 'd', true), ['a', 'c', 'd', 'b'], 'to the end');
  assert.equal(t.tabsMove(abcd, 'b', 'b', true), abcd, 'onto itself: no change');
  assert.equal(t.tabsMove(abcd, 'x', 'a', false), abcd, 'unknown key: no change');

  const ab = ['a', 'b'];
  // browsing the list reuses one preview tab; a kept tab or an open key changes nothing
  assert.deepEqual(t.tabsPreview(ab, null, 'c'), { tabs: ['a', 'b', 'c'], preview: 'c' });
  assert.deepEqual(t.tabsPreview(['a', 'c', 'b'], 'c', 'd'), { tabs: ['a', 'd', 'b'], preview: 'd' }, 'the next look takes the preview place');
  const same = t.tabsPreview(ab, 'b', 'a');
  assert.equal(same.tabs, ab, 'a key in the list keeps the same list');
  assert.equal(same.preview, 'b');
  assert.deepEqual(t.tabsPreview(ab, 'gone', 'c'), { tabs: ['a', 'b', 'c'], preview: 'c' }, 'a closed preview: the key goes at the end');
  assert.deepEqual(t.tabsOpen(ab, 'c'), ['a', 'b', 'c']);
  assert.equal(t.tabsOpen(ab, 'a'), ab, 'a key in the list keeps the same list');
  assert.deepEqual(t.tabsOpen(['b', 'a'], 'b'), ['b', 'a'], 'no reorder');

  assert.deepEqual(t.tabsClose(['a', 'b', 'c'], 'b'), { tabs: ['a', 'c'], next: 'c' });
  assert.deepEqual(t.tabsClose(['a', 'b', 'c'], 'c'), { tabs: ['a', 'b'], next: 'b' });
  assert.deepEqual(t.tabsClose(['a'], 'a'), { tabs: [], next: null });
  assert.deepEqual(t.tabsClose(ab, 'x'), { tabs: ab, next: null });

  assert.equal(t.tabAt(['a', 'b', 'c'], 2), 'b');
  assert.equal(t.tabAt(['a', 'b', 'c'], 9), 'c');
  assert.equal(t.tabAt(ab, 5), null);
  assert.equal(t.tabAt([], 1), null);
  assert.equal(t.tabAt([], 9), null);

  assert.equal(t.tabStep(['a', 'b', 'c'], 'c', 1), 'a');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'a', -1), 'c');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'a', 1), 'b');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'gone', 1), 'a');
  assert.equal(t.tabStep([], 'a', 1), null);

  const known = new Set(['demo/a', 'demo/b']);
  assert.deepEqual(t.tabsPrune(['demo/gone', 'old/x', 'demo/a'], (k) => known.has(k), ['demo']), ['old/x', 'demo/a']);

  const shown = t.tabsShown(['old/x', 'demo/a', 'demo/b'], (k) => known.has(k));
  assert.deepEqual(shown, ['demo/a', 'demo/b']);
  assert.equal(t.tabAt(shown, 1), 'demo/a', 'a hidden key gets no number');
  assert.equal(t.tabsClose(shown, 'demo/a').next, 'demo/b');

  assert.deepEqual(t.closedPush(['a', 'b'], 'a'), ['b', 'a']);
  const many = Array.from({ length: 12 }, (_, i) => 'k' + i).reduce(t.closedPush, []);
  assert.deepEqual(many, Array.from({ length: 10 }, (_, i) => 'k' + (i + 2)), 'the newest 10 keys');

  assert.deepEqual(t.tabsLoad('["a","b","a",3]'), ['a', 'b']);
  for (const bad of ['{"a":1}', 'nope', null]) assert.deepEqual(t.tabsLoad(bad), [], String(bad));
});

test('Ctrl+Tab switcher and tab menu: order of last use, start row, saved views, close others in the pick', async () => {
  const page = readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('export ', '');
  const t = new Function(pageBlock(page, '// --- session tabs ---', '// --- end session tabs ---') +
    'return { mruTouch, tabsByUse, switchStart, viewsLoad, tabsCloseMany, tabsPinFirst };')();
  // the last opened tab goes first, an older copy goes away, the list keeps 50 keys
  assert.deepEqual(t.mruTouch(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
  const same = ['a', 'b'];
  assert.equal(t.mruTouch(same, 'a'), same, 'the first key keeps the same list, so nothing is saved');
  const fifty = Array.from({ length: 60 }, (_, i) => 'k' + i).reduce(t.mruTouch, []);
  assert.equal(fifty.length, 50);
  assert.equal(fifty[0], 'k59');

  // the strip is a, b, c, d; you opened c, then a: Ctrl+Tab lists a, c, then the never-opened b, d
  const list = t.tabsByUse(['a', 'b', 'c', 'd'], ['a', 'c', 'gone']);
  assert.deepEqual(list, ['a', 'c', 'b', 'd'], 'a closed tab in the recent list does not show');
  assert.equal(t.switchStart(list, 'a', false), 1, 'one Ctrl+Tab goes back to the tab you had before');
  assert.equal(t.switchStart(list, 'a', true), 3, 'Ctrl+Shift+Tab starts at the oldest tab');
  assert.equal(t.switchStart(list, null, false), 0, 'with no tab open, the newest tab');
  assert.equal(t.switchStart(['a'], 'a', false), 0, 'one tab: it stays');
  assert.equal(t.switchStart([], 'a', false), -1);

  // each tab keeps its Plan or Files view and its open file; closed tabs and bad entries go away
  const raw = JSON.stringify({ 'demo/a': { tab: 'files', file: 'src/app.js' }, 'demo/b': { tab: 'plan', file: 7 },
    'demo/gone': { tab: 'files', file: 'x' }, 'demo/c': { file: 'y' } });
  assert.deepEqual(t.viewsLoad(raw, ['demo/a', 'demo/b', 'demo/c']),
    { 'demo/a': { tab: 'files', file: 'src/app.js' }, 'demo/b': { tab: 'plan', file: null } });
  for (const bad of ['nope', '[1]', 'null', null]) assert.deepEqual(t.viewsLoad(bad, ['demo/a']), {}, String(bad));

  // right-click > Close others: only the tabs of the project pick close; the "+N other" tabs (old/x) stay
  const all = ['demo/a', 'old/x', 'demo/b', 'demo/c'], pick = ['demo/a', 'demo/b', 'demo/c'];
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/b', 'others'), { tabs: ['old/x', 'demo/b'], closed: ['demo/a', 'demo/c'] });
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/a', 'right'), { tabs: ['demo/a', 'old/x'], closed: ['demo/b', 'demo/c'] });
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/c', 'right').closed, [], 'the last tab has nothing to its right');
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/a', 'all').tabs, ['old/x']);
  assert.deepEqual(t.tabsCloseMany(all, pick, 'old/x', 'others'), { tabs: all, closed: [] }, 'a hidden tab closes nothing');

  // the checklist tab (ck:<group>) is pinned: it goes first and no bulk close takes it
  const pin = (k) => k.startsWith('ck:');
  assert.deepEqual(t.tabsPinFirst(['demo/a', 'ck:shop', 'demo/b'], pin), ['ck:shop', 'demo/a', 'demo/b']);
  assert.deepEqual(t.tabsPinFirst(['ck:shop', 'demo/a', 'ck:blog'], pin), ['ck:blog', 'ck:shop', 'demo/a'], 'pins by name: every pane the same order');
  const first = ['ck:shop', 'demo/a'];
  assert.equal(t.tabsPinFirst(first, pin), first, 'already first: the same list');
  const withCk = ['ck:shop', 'demo/a', 'demo/b'];
  assert.deepEqual(t.tabsCloseMany(withCk, withCk, 'demo/b', 'others', pin), { tabs: ['ck:shop', 'demo/b'], closed: ['demo/a'] });
  assert.deepEqual(t.tabsCloseMany(withCk, withCk, 'ck:shop', 'all', pin), { tabs: ['ck:shop'], closed: ['demo/a', 'demo/b'] });
  assert.deepEqual(t.tabsCloseMany(withCk, withCk, 'demo/a', 'all', () => false).closed, withCk, 'no pin rule: all close');
});

test('the page: revealInSide opens the folds and clears a search that hide a plan or a worktree item', () => {
  const src = readFileSync(new URL('../features/plans/left-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const m = src.match(/^function revealInSide\(key\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has revealInSide');
  const plan = { key: 'acme/20260101-000000-demo', project: 'acme', title: 'Demo' };
  const wt = { key: 'acme/wt.fix', kind: 'wt', project: 'acme', name: 'fix' };
  const make = (q, folds = ['acme', 'wt:acme', 'other'], group = '') => {
    const env = { collapsedProjects: new Set(folds), saved: 0, box: { value: q } };
    const reveal = new Function('find', 'collapsedProjects', 'saveCollapsed', 'byId', 'matchesQ', 'visibleWts', 'state',
      m[0] + '\nreturn revealInSide;')(
      (k) => [plan, wt].find((x) => x.key === k), env.collapsedProjects, () => env.saved++, () => env.box,
      (p, s) => p.title.toLowerCase().includes(s), () => (env.box.value ? [] : [wt]), [{ name: 'acme', group }]);
    return { env, reveal };
  };
  let { env, reveal } = make('');
  reveal(plan.key);
  assert.deepEqual([...env.collapsedProjects], ['wt:acme', 'other'], 'a plan opens its project only');
  assert.equal(env.saved, 1);
  ({ env, reveal } = make('nomatch'));
  reveal(wt.key);
  assert.deepEqual([...env.collapsedProjects], ['other'], 'a worktree item opens the project and its Worktrees fold');
  assert.equal(env.box.value, '', 'a search that hides the worktree item is cleared');
  ({ env, reveal } = make('demo'));
  reveal(plan.key);
  assert.equal(env.box.value, 'demo', 'a search that shows the plan stays');
  reveal('acme/unknown');
  assert.equal(env.saved, 1, 'an unknown key changes nothing');
  // a plan in a hidden group: the group shows its projects again, and the project opens
  ({ env, reveal } = make('', ['acme', 'grp:acme-product', 'grp:other'], 'acme-product'));
  reveal(plan.key);
  assert.deepEqual([...env.collapsedProjects], ['grp:other'], 'the hidden group and its folded project open');
});

test('the page: the Ctrl+Tab list marks each row as a chat or a plan', () => {
  const src = readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('function tabSwKind('), src.indexOf('function tabSwDraw('));
  const kindName = (p) => p.kind === 'ck' ? 'Checklist' : p.kind === 'wt' ? 'Worktree' : p.kind === 'chat' ? 'Chat' : 'Plan';
  const tabSwKind = new Function('icon', 'kindName', fn + 'return tabSwKind;')((n) => '<i ' + n + '>', kindName);
  assert.equal(tabSwKind({ kind: 'chat' }), '<span class="tabswk chat"><i chat>Chat</span>');
  assert.equal(tabSwKind({ kind: 'plan' }), '<span class="tabswk"><i log>Plan</span>');
  assert.equal(tabSwKind({ kind: 'wt' }), '<span class="tabswk"><i log>Worktree</span>');
  assert.equal(tabSwKind({ kind: 'ck' }), '<span class="tabswk">Checklist</span>', 'the checklist label has its own icon');
});

test('the page: a tab shows a readable title and a status word', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = [pick(/^function tabStatus\(p\) \{[\s\S]*?\n\}$/m), pick(/^const tabTitle = .*$/m)].join('\n');
  const answered = new Set(['acme/b']);
  const { tabStatus, tabTitle } = new Function('starting', 'inLine', 'notStarted', 'outOf', 'chatAnswered', body + '\nreturn { tabStatus, tabTitle };')(
    (p) => !!p.starting, (p) => !!p.inLine, (p) => !!p.failedLaunch, (p) => (p.run ? p.run.outcome : null), answered);
  const word = (p) => tabStatus({ key: 'acme/a', ...p })[1];
  assert.equal(word({ chatWaits: 1, live: true }), 'asks you', 'a question beats a live run');
  assert.equal(word({ chatting: true }), 'working');
  assert.equal(word({ inLine: true }), 'working', 'a plan in the launch line counts as working, as a starting one does');
  assert.equal(word({ run: { outcome: 'running' } }), 'working');
  assert.equal(word({ failedLaunch: true }), 'failed');
  assert.equal(word({ run: { outcome: 'needs-you' } }), 'your turn');
  assert.equal(word({ key: 'acme/b' }), 'answered');
  assert.equal(word({ pr: { state: 'MERGED' } }), 'merged');
  assert.equal(word({}), 'idle');
  assert.equal(word({ kind: 'wt', agent: 'working' }), 'working');
  assert.equal(word({ kind: 'wt', agent: 'idle' }), 'idle');
  assert.equal(tabTitle({ title: 'Contracts: cancelled D3 state', slug: '20261123-120428-contracts' }), 'Contracts: cancelled D3 state');
  assert.equal(tabTitle({ title: '20261123-120428-contracts', slug: '20261123-120428-contracts' }), 'contracts', 'no title: the slug without its date');
});


test('the page: a double-click on a sidebar row keeps its tab and does not queue the plan', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function sideDoubleClick\(last, key, now\) \{.*\}$/m);
  assert.ok(m, 'main.js has sideDoubleClick');
  const dbl = new Function(m[0] + '\nreturn sideDoubleClick;')();
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/a', 1300), true);
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/a', 1400), false, '400 ms or more: two clicks');
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/b', 1100), false, 'another row');
  assert.equal(dbl({}, 'acme/a', 1100), false);
  const handler = readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '').match(/if \(sideDoubleClick\(lastItemClick, key, now\)\) \{[\s\S]*?return;\n\s*\}/);
  assert.ok(handler, 'the row click handler uses sideDoubleClick');
  assert.match(handler[0], /keepTab\(key\)/);
  assert.ok(!/picked/.test(handler[0]), 'only the box queues a plan');
});


test('the page: the tab label takes a PR number that is a number', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m), pick(/^const tabTitle = .*$/m), pick(/^function tabLabelHtml\(p\) \{[\s\S]*?\n\}$/m)].join('\n');
  const label = new Function('projPill', 'tabStatus', body + '\nreturn tabLabelHtml;')(
    (name) => '<span class="ppill">' + name + '</span>', () => ['live', 'working']);
  const html = label({ project: 'acme', title: 'Fix <b> login', slug: '20260101-000000-fix', pr: { number: 873 } });
  assert.match(html, /<span class="stabpr">#873<\/span>/);
  // a tab with a PR shows its number, not its title, so more tabs fit in the header row
  assert.ok(!/stabn|login/.test(html), 'PR: no title');
  assert.match(html, /<span class="dot stabdot live" title="working"><\/span><span class="srt">working<\/span>/);
  const noPr = label({ project: 'acme', title: 'Fix <b> login', slug: '20260101-000000-fix' });
  assert.ok(!/stabpr/.test(noPr), 'no PR: no number');
  assert.match(noPr, /<span class="stabn">Fix &lt;b&gt; login<\/span>/, 'no PR: the title');
});


test('the page: the big PR number starts the palette, sidebar, run-strip and worktree rows', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const moduleSrc = readFileSync(new URL('../page/js/pr/tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const pick = (re) => { const m = (src + moduleSrc).match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const prStateWord = .*$/m), pick(/^const prNumChip = \(pr\) => \{[\s\S]*?\n\};$/m)].join('\n');
  const chip = new Function(body + '\nreturn prNumChip;')();
  assert.equal(chip({ number: 900, state: 'OPEN', isDraft: true }), '<span class="chip palpr">#900 <small>draft</small></span>');
  assert.equal(chip({ number: 7, state: 'OPEN' }), '<span class="chip palpr ok">#7 <small>open</small></span>');
  assert.equal(chip({ number: 182, state: 'MERGED' }), '<span class="chip palpr merged">#182 <small>merged</small></span>');
  // each row puts the number first and does not show the small PR chip again
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /<div class="name">\$\{p\.pr \? prNumChip\(p\.pr\) : ''\}/, 'sidebar plan row');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\$\{autoChips\(\{ \.\.\.p, pr: null \}\)/, 'sidebar plan row: no second PR chip');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /const stripName = \(p\) => \(p\.pr \? prNumChip\(p\.pr\) : ''\)/, 'run strip');
  assert.ok(!/const stripName = .*prChip\(/.test(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '')), 'run strip: no second PR chip');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /const stripName = .*\+ fastLaneChip\(p\);$/m, 'run strip: the lane chip, so a run that fell back to full shows it');
  // the run strip names the sprint of a plan (its Sprint line) after the tickets, escaped, and nothing without one
  const stripSrc = readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8');
  const sprintChip = new Function('ctx', 'icon', 'return ' + stripSrc.match(/const sprintChip = (\(p\) => .*);$/m)[1])({ esc: (s) => s.replaceAll('<', '&lt;'), escA: (s) => s.replaceAll('"', '&quot;') }, () => '');
  assert.equal(sprintChip({ sprint: 'lang-demo' }), '<span class="chip spr" title="Sprint lang-demo">lang-demo</span>');
  assert.equal(sprintChip({ sprint: null }), '');
  assert.match(stripSrc, /const stripName = .*ticketChips\(p\) \+ sprintChip\(p\)/, 'run strip: the sprint chip after the tickets');
  // the run strip ticket chips are plain (a click opens the plan); the plan preview links them under its title
  const ticketChips = new Function('ctx', 'return ' + stripSrc.match(/const ticketChips = (\(p\) => [\s\S]*?\}\)\.join\(''\));$/m)[1])({ esc: (s) => s, escA: (s) => s });
  assert.equal(ticketChips({ tickets: [{ repo: 'example/demo', number: 342 }], issuesUrl: 'https://github.com/example/demo/issues/' }),
    '<span class="chip tkt" title="Ticket example/demo#342">demo#342</span>', 'run strip: no link on the ticket chip');
  const detailSrc = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8');
  assert.match(detailSrc, /\$\{planFactsHtml\(p, tickets, esc, escA\)\}/, 'plan preview: the sprint and the tickets under the title');
  assert.match(detailSrc, /querySelectorAll\('\.dfacts \[data-tkt\]'\)\.forEach\(\(el\) => el\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); openRunLink\(p, el\.dataset\.tkt\); \}\)\)/, 'plan preview: a ticket chip click opens the ticket');
  // the run strip names the tickets of a plan and the time a finished run took
  const helpers = new Function(pick(/^function minutesText\(m\) \{[\s\S]*?\n\}$/m) + '\n' + pick(/^function ticketUrl\(t, issuesUrl\) \{[\s\S]*?\n\}$/m) +
    '\nreturn { minutesText, ticketUrl };')();
  assert.equal(helpers.minutesText(155.9), '2h 35m');
  assert.equal(helpers.minutesText(46.2), '46m');
  assert.equal(helpers.ticketUrl({ repo: null, number: 57 }, 'https://github.com/demo/app/issues/'), 'https://github.com/demo/app/issues/57');
  assert.equal(helpers.ticketUrl({ repo: 'demo/api', number: 9 }, ''), 'https://github.com/demo/api/issues/9');
  assert.equal(helpers.ticketUrl({ repo: null, number: 57 }, ''), '', 'no issues address: no link');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\+ p\.file \+ ticketChips\(p\) \+ sprintChip\(p\) \+ chatChip\(p\) \+ fastLaneChip\(p\);/, 'run strip: tickets after the name, then the sprint and the lane chip');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\.join\(''\) \+ repBtn\(p\) \+ tookChip\(p\)\);/, 'finished rows: the run time');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /<div class="name">\$\{w\.pr \? prNumChip\(w\.pr\) : ''\}/, 'worktree row');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\$\{wtChips\(w, true\)\}/, 'worktree row: no second PR chip');
  assert.match(src, /\(p\.pr \? prNumChip\(p\.pr\) : ''\) \+\n\s*projPill\(p\.project\)/, 'palette row');
});

