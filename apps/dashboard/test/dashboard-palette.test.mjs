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

test('the palette finds actions and plans, open tabs first, archived last, at most 50 plans', async () => {
  const page = await pageText();
  const match = new Function('const projLook = () => ({ short: "" });\n' +
    pageBlock(readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '').replaceAll('ctx.', ''), 'const squash =', 'function visiblePlans() {') +
    pageBlock(readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('export ', ''), '// --- command palette ---', '// --- end palette match ---') + 'return paletteMatch;')();
  const plan = (slug, more = {}) => ({ key: 'demo/' + slug, file: slug + '.md', title: 'Plan ' + slug, project: 'demo',
    client: 'Example Co', slug, tags: [], archived: false, ...more });
  const plans = [
    plan('20260101-000000-alpha'),
    plan('20260101-000001-beta', { pr: { number: 12, title: 'Fix login', url: 'https://github.com/example/demo/pull/12' } }),
    plan('20250101-000000-old-alpha', { archived: true }),
    plan('20250601-000000-newer-alpha', { archived: true }),
    plan('20260101-000002-gamma'),
    { key: 'demo/wt.side-fix', kind: 'wt', file: 'side-fix', title: 'side branch', project: 'demo', client: 'Example Co',
      slug: 'wt.side-fix', branch: 'claude/quick-patch', tags: [], pr: null },
  ];
  const actions = [{ id: 'board', label: 'Board' }, { id: 'scout', label: 'Scout' }, { id: 'theme', label: 'Theme light/dark' }];
  const keys = (rows) => rows.map((r) => r.kind === 'plan' ? r.key : '!' + r.id);

  assert.deepEqual(keys(match('boa', plans, actions, [])), ['!board']);
  assert.deepEqual(keys(match('gamma', plans, actions, [])), ['demo/20260101-000002-gamma']);
  assert.deepEqual(keys(match('#12', plans, actions, [])), ['demo/20260101-000001-beta']);
  // a typed PR number puts that PR first, before an open tab and before a file name with the same digits
  const nums = [plan('20260101-000012-twelve'), ...plans];
  assert.deepEqual(keys(match('12', nums, actions, ['demo/20260101-000012-twelve'])), ['demo/20260101-000001-beta', 'demo/20260101-000012-twelve']);
  assert.deepEqual(keys(match('pr 12', nums, actions, [])), ['demo/20260101-000001-beta']);
  // a ticket of the plan's Tickets line and its sprint find the plan, as the run strip shows them
  const tkts = [plan('20260101-000004-ticketed', { tickets: [{ repo: 'example/demo', number: 273 }], sprint: 'pipeline-diet-3b' }), ...plans];
  assert.deepEqual(keys(match('273', tkts, actions, [])), ['demo/20260101-000004-ticketed'], 'a ticket number finds its plan');
  assert.deepEqual(keys(match('demo#273', tkts, actions, [])), ['demo/20260101-000004-ticketed'], 'a ticket chip text finds its plan');
  assert.deepEqual(keys(match('diet 3b', tkts, actions, [])), ['demo/20260101-000004-ticketed'], 'the sprint finds its plan');
  // a pasted PR link finds exactly that PR: not #120, not the same number in another repo
  const more = [...plans, plan('20260101-000003-delta', { pr: { number: 120, title: 'Other', url: 'https://github.com/example/demo/pull/120' } })];
  assert.deepEqual(keys(match('https://github.com/example/demo/pull/12', more, actions, [])), ['demo/20260101-000001-beta']);
  assert.deepEqual(keys(match('https://github.com/example/demo/pull/12/files#diff-1', more, actions, [])), ['demo/20260101-000001-beta']);
  assert.deepEqual(keys(match('https://github.com/example/other/pull/12', more, actions, [])), []);
  // "demo" is only in the project name: every item matches, not archived first (list order), then archived newest first
  assert.deepEqual(keys(match('demo', plans, actions, [])), ['demo/20260101-000000-alpha', 'demo/20260101-000001-beta',
    'demo/20260101-000002-gamma', 'demo/wt.side-fix', 'demo/20250601-000000-newer-alpha', 'demo/20250101-000000-old-alpha'],
  'a plan matches by its project');
  assert.deepEqual(keys(match('side fix', plans, actions, [])), ['demo/wt.side-fix'], 'a worktree item matches by its file');
  assert.deepEqual(keys(match('quick patch', plans, actions, [])), ['demo/wt.side-fix'], 'a worktree item matches by its branch');
  // open tabs first, then not archived, then archived newest first
  assert.deepEqual(keys(match('alpha', plans, actions, ['demo/20250101-000000-old-alpha'])),
    ['demo/20250101-000000-old-alpha', 'demo/20260101-000000-alpha']
      .concat(['demo/20250601-000000-newer-alpha']));
  assert.deepEqual(keys(match('alpha', plans, actions, [])),
    ['demo/20260101-000000-alpha', 'demo/20250601-000000-newer-alpha', 'demo/20250101-000000-old-alpha']);
  // an empty query: the open tabs in tab order (a stale key is skipped), then every action
  assert.deepEqual(keys(match('', plans, actions, ['demo/20260101-000002-gamma', 'demo/gone', 'demo/20260101-000000-alpha'])),
    ['demo/20260101-000002-gamma', 'demo/20260101-000000-alpha', '!board', '!scout', '!theme']);
  const sixty = Array.from({ length: 60 }, (_, i) => plan('20260201-0000' + String(i).padStart(2, '0') + '-p'));
  const rows = match('', sixty, actions, sixty.map((p) => p.key));
  assert.equal(rows.filter((r) => r.kind === 'plan').length, 50);
  assert.equal(rows.filter((r) => r.kind === 'action').length, actions.length);
  const found = match('p', sixty, [{ id: 'prefs', label: 'Prefs' }], []);
  assert.equal(found.filter((r) => r.kind === 'plan').length, 50, 'the cap counts plan rows only');
  assert.equal(found.filter((r) => r.kind === 'action').length, 1);
});

test('the palette tells chats from plans: chat words, the 💬 Chats list and the sections', async () => {
  const page = await pageText();
  const [match, sections] = new Function('const projLook = () => ({ short: "" });\n' +
    pageBlock(readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '').replaceAll('ctx.', ''), 'const squash =', 'function visiblePlans() {') +
    pageBlock(readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('export ', ''), '// --- command palette ---', '// --- end palette match ---') + 'return [paletteMatch, paletteSections];')();
  const plan = (slug, more = {}) => ({ key: 'demo/' + slug, file: slug + '.md', title: 'Plan ' + slug, project: 'demo',
    client: 'Example Co', slug, tags: [], archived: false, ...more });
  const chat = (stamp, more = {}) => ({ key: 'demo/chat-' + stamp, kind: 'chat', file: 'chat-' + stamp, slug: 'chat-' + stamp,
    title: 'Where do the invoice fonts come from?', type: 'ask', project: 'demo', client: 'Example Co', tags: [], archived: false, ...more });
  const items = [plan('20260101-000000-invoice-fonts'), chat('20260102-000000'), chat('20260101-000000', { type: 'plan', title: 'Plan the invoice export' }),
    chat('20251201-000000', { archived: true, title: 'Old question' }),
    { key: 'demo/wt.side-fix', kind: 'wt', file: 'side-fix', title: 'side branch', project: 'demo', client: 'Example Co', slug: 'wt.side-fix', tags: [], pr: null }];
  const keys = (rows) => rows.map((r) => r.kind === 'plan' ? r.key : '!' + r.id);
  const actions = [{ id: 'board', label: 'Board' }];
  // a chat matches the word "chat" and its type; a plan does not
  assert.deepEqual(keys(match('chat', items, actions, [])), ['demo/chat-20260102-000000', 'demo/chat-20260101-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('question', items, actions, [])), ['demo/chat-20260102-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('new plan', items, actions, [])), ['demo/chat-20260101-000000']);
  // the 💬 Chats list: an empty query gives every chat, not archived first, and no actions
  const chats = items.filter((p) => p.kind === 'chat');
  assert.deepEqual(keys(match('', chats, [], [], 'chat')), ['demo/chat-20260102-000000', 'demo/chat-20260101-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('', chats, [], [])), [], 'without the chat mode an empty query lists only open tabs and actions');
  // the 💬 Chats list puts the latest active chat first, also when it started earlier
  const active = [chat('20260102-000000', { lastActive: '2026-01-02T10:00:00Z' }), chat('20260101-000000', { lastActive: '2026-01-05T10:00:00Z' }),
    chat('20251230-000000', { createdAt: '2026-01-03T10:00:00Z' }), chat('20251201-000000', { archived: true, lastActive: '2026-02-01T10:00:00Z' })];
  assert.deepEqual(keys(match('', active, [], [], 'chat')),
    ['demo/chat-20260101-000000', 'demo/chat-20251230-000000', 'demo/chat-20260102-000000', 'demo/chat-20251201-000000'], 'archived stays last');
  // sections: a typed query groups the rows by kind, archived last, the actions first
  const byKey = new Map(items.map((p) => [p.key, p]));
  const secs = (q, tabs) => sections(match(q, items, actions, tabs), byKey, tabs, q).map((x) => [x.title, keys(x.rows)]);
  assert.deepEqual(secs('o', ['demo/chat-20260101-000000']), [
    ['Actions', ['!board']],
    ['Open tabs', ['demo/chat-20260101-000000']],
    ['Plans', ['demo/20260101-000000-invoice-fonts']],
    ['Chats', ['demo/chat-20260102-000000']],
    ['Worktrees', ['demo/wt.side-fix']],
    ['Archived', ['demo/chat-20251201-000000']],
  ]);
  assert.deepEqual(secs('side', []), [['Worktrees', ['demo/wt.side-fix']]]);
  // an empty query: the open tabs, then the actions
  assert.deepEqual(secs('', ['demo/20260101-000000-invoice-fonts']), [['Open tabs', ['demo/20260101-000000-invoice-fonts']], ['Actions', ['!board']]]);
  // the New chat row: first in the 💬 Chats list, last after a typed query
  const withNew = (q, mode) => sections([...match(q, mode ? chats : items, mode ? [] : actions, [], mode), { kind: 'new' }], byKey, [], q).map((x) => x.title);
  assert.deepEqual(withNew('', 'chat'), ['New chat', 'Chats', 'Archived']);
  assert.deepEqual(withNew('side'), ['Worktrees', 'New chat']);
  assert.deepEqual(withNew('zzz'), ['New chat'], 'no match leaves only the New chat row');
});

