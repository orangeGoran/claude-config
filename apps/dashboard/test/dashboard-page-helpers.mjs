import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as insM from '../features/insights/insights-math.js';
import * as mdM from '../page/js/markdown.js';
import { SCRIPT, TEXT_SRC } from './dashboard-helpers.mjs';

// the sprint view parts of main.js that sprintBoxHtml() and checklistHtml() call, for the page harnesses
const sprintSrc = readFileSync(new URL('../features/sprints/sprints.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
// the pure functions of the small sprint modules, as text (a file of test/ imports no feature)
const sprintSmallSrc = ['sprint-merging.js', 'sprint-problems.js', 'sprint-auto-merge.js']
  .map((f) => readFileSync(new URL('../features/sprints/' + f, import.meta.url), 'utf8').replace(/^export /gm, '')).concat(readFileSync(new URL('../features/merge-handover/handover.js', import.meta.url), 'utf8').replace(/^export /gm, '')).join('\n')
  // the page context that sprintBoxHtml() passes to autoMergeHtml()
  + '\nconst ctx = { esc: (s) => esc(s), escA: (s) => escA(s) };';
const ckSprintParts = (appPick) => {
  const pick = (re) => { const m = sprintSrc.match(re); return m ? m[0] : appPick(re); };
  return [
  pick(/^const ckFolds = .*$/m), pick(/^const ckOpenAttr = .*$/m), pick(/^const ckLeadState = .*$/m),
  pick(/^const CK_ASK_SHORT = .*$/m), pick(/^function ckAskLines\(text\) \{[\s\S]*?\n\}$/m), pick(/^function ckAskHtml\(text, since\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintConfirmHtml\(s\) \{[\s\S]*?\n\}$/m), "let ckYouTab = 'all';", "let ckSprintPick = '';",
  pick(/^function sprintPillsHtml\(list, now, cur\) \{[\s\S]*?\n\}$/m),
  pick(/^const CK_SOON_MS = .*$/m), pick(/^function ckSpan\(ms\) \{[\s\S]*?\n\}$/m),
  pick(/^function ckWhen\(at, now\) \{[\s\S]*?\n\}$/m), pick(/^function sprintFacts\(s, now\) \{[\s\S]*?\n\}$/m), pick(/^const cpName = \(c, max = Infinity\) => \{[\s\S]*?\n\};$/m),
  pick(/^function sprintLineHtml\(s, now\) \{[\s\S]*?\n\}$/m), pick(/^const CK_STEP_RANK = .*$/m),
  pick(/^const CK_TK_BUCKETS = \[[\s\S]*?\n\];$/m), pick(/^const CK_STEP_BUCKET = .*$/m), pick(/^const ckSprintTab = .*$/m),
  'let state = [];', pick(/^function ticketUrl\(t, issuesUrl\) \{[\s\S]*?\n\}$/m), pick(/^function sprintRefHtml\(t\) \{[\s\S]*?\n\}$/m), pick(/^function sprintPlanning\(t\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNeed\(t\) \{[\s\S]*?\n\}$/m),   pick(/^function sprintBucket\(t\) \{[\s\S]*?\n\}$/m), pick(/^const CK_TK_STATE = \{[\s\S]*?\};$/m), pick(/^function sprintRowFacts\(t\) \{[\s\S]*?\n\}$/m), pick(/^function sprintRowHtml\(t, n, now, next, live, sname\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNext\(s, now, cond\) \{[\s\S]*?\n\}$/m), pick(/^function sprintNeedPlan\(t, i, need, cond\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNextHtml\(s, now, cond\) \{[\s\S]*?\n\}$/m),
  pick(/^function ckPillsHtml\(items, cur, attr, extra, right\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintStatus\(s\) \{[\s\S]*?\n\}$/m), pick(/^function sprintCountsHtml\(s\) \{[\s\S]*?\n\}$/m), pick(/^function sprintCounts\(s\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintTicketHit\(t, q\) \{[\s\S]*?\n\}$/m), pick(/^function sprintPeekKeys\(s\) \{[\s\S]*?\n\}$/m), pick(/^function ckMatchCount\(list, q\) \{[\s\S]*?\n\}$/m),
  "const ckSearch = { q: '' };",
  pick(/^function sprintGoalHtml\(s\) \{[\s\S]*?\n\}$/m), pick(/^const GOAL_GH = .*$/m), pick(/^function goalShortLinks\(html\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintDetailHtml\(s, now, nxI, next, q = '', peek = false\) \{[\s\S]*?\n\}$/m),
  pick(/^function followUpsHtml\(list\) \{[\s\S]*?\n\}$/m),
  pick(/^function reviewLinesHtml\(reviews\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintEnginesHtml\(s\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintSyncParts\(s\) \{[\s\S]*?\n\}$/m), pick(/^function sprintSyncNote\(s, now = Date.now\(\)\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintSyncHtml\(s, now = Date.now\(\)\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintBoxHtml\(list, now = Date\.now\(\), go = \[\], cond = null, pick = null, q = ''\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintHistoryHtml\(list, now = Date\.now\(\), q = ''\) \{[\s\S]*?\n\}$/m),
  // the number texts of the history come from features/insights/insights-math.js
  sprintSmallSrc, String(insM.insMin), String(insM.insTok), String(insM.insUsd),
  pick(/^function ckCondBarHtml\(K\) \{[\s\S]*?\n\}$/m),
].join('\n');
};
// a sprint of GET /api/ledger `sprints` (the Goal example of plan 3c)
const sprintItem = (over = {}) => ({
  name: 'lang-demo', path: '~/x/lang-demo.md', status: 'active', priority: 1, deadline: +new Date(2026, 11, 1, 18, 0), deadlineText: '2026-12-01 18:00', everythingElse: 'waits',
  goal: 'Language support demo',
  tickets: [
    { ref: '#41', label: 'Language support', projects: ['acme-api', 'acme-web'], done: true, alsoIn: [], plans: [{ project: 'acme-api', slug: 'a41', step: 'done', pr: null, archived: true }] },
    { ref: '#42', label: 'Language picker', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-api', slug: 'a42', step: 'needs-you', pr: null, archived: false }] },
    { ref: '#50', label: 'MUST bug', projects: [], done: false, alsoIn: [], plans: [] },
    { ref: '#51', label: 'MUST bug', projects: [], done: false, alsoIn: [], plans: [] },
  ],
  checkpoints: [
    { id: '2026-12-01 14:00 #41', at: +new Date(2026, 11, 1, 14, 0), text: 'by 2026-12-01 14:00: #41', refs: ['#41'], reached: false, missed: true, reachedAt: null, missedAt: new Date(2026, 11, 1, 14, 1).toISOString() },
    { id: 'deadline 2026-12-01 18:00', at: +new Date(2026, 11, 1, 18, 0), text: 'deadline 2026-12-01 18:00: all tickets', refs: ['#41', '#42', '#50', '#51'], reached: false, missed: false, reachedAt: null, missedAt: null },
  ],
  holds: ['Do not merge acme-web #41 before acme-api #41'], cut: 'If time runs out, #41 first', errors: [], done: false, others: [],
  ...over,
});
const sprintPage = () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/sprints/sprints.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m),
    'const md = (s) => inline(s);', pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function checklistHtml\(d, ckChat, part = 'all'\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  return new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, ckFolds, sprintBoxHtml, sprintHistoryHtml, sprintLineHtml, sprintNextHtml, sprintStatus, sprintCountsHtml, sprintSyncNote, sprintNeed, sprintBucket, sprintRowHtml, ckSprintTab, ckSpan, ckWhen, sprintTicketHit, setYouTab: (k) => { ckYouTab = k; }, setPick: (v) => { ckSprintPick = v; }, setState: (v) => { state = v; }, setQuery: (v) => { ckSearch.q = v; } };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
};


export { ckSprintParts, sprintItem, sprintPage };
