// Unit tests of apps/dashboard/page/js/slot-wait.js, the run-strip group "Ready, waiting for a run slot"
// (a browser module that page/js/main.js imports), with made-up plan rows.
//
//   node --test apps/dashboard/features/launch/slot-wait.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as slotM from '../../page/js/slot-wait.js';

const { slotWaiting, slotReason, slotLabel } = slotM;
const MOD_FILE = new URL('../../page/js/slot-wait.js', import.meta.url);
const APP_FILE = new URL('../../page/js/main.js', import.meta.url);
const HOLD = '2026-12-07T12:00:00Z';
const GATE = 'all run slots are in use (run slots 3/3)';

// a fresh plan row of a pipeline project: no run, no launch, no Waits for line
const row = (o) => ({ key: 'hold-web/held-plan', project: 'hold-web', slug: 'held-plan', hasPipeline: true, archived: false, live: false,
  launch: null, run: null, worktree: false, go: null, waits: null, status: null, hold: null, slotWhy: null, chatting: false, chatWaits: 0,
  startAfter: null, ...o });
const met = [{ text: 'hold-api PR #7 merged', met: true, error: null }];
const unmet = [{ text: 'hold-api PR #7 merged', met: false, error: null }];
const queued = (o) => ({ state: 'queued', at: HOLD, position: 1, reason: null, ...o });

// the import statement of the module in main.js: { names, rest } (rest: main.js without that statement)
const appImport = () => {
  const app = readFileSync(APP_FILE, 'utf8');
  const re = /import \{([^}]*)\} from '\.\/slot-wait\.js';/;
  const m = re.exec(app);
  assert.ok(m, "main.js imports './slot-wait.js'");
  return { names: m[1].split(',').map((s) => s.trim()).filter(Boolean), rest: app.replace(re, '') };
};

test('slot-wait.js is pure: no import, no document, no window, no localStorage in its code', () => {
  const code = readFileSync(MOD_FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /^\s*import\b|\bimport\s*\(/m);
  for (const word of ['document', 'window', 'localStorage']) assert.doesNotMatch(code, new RegExp('\\b' + word + '\\b'), word);
});

test('main.js imports each export of slot-wait.js that it uses, and only exports', () => {
  const { names, rest } = appImport();
  const exported = Object.keys(slotM);
  for (const n of names) assert.ok(exported.includes(n), n + ' is imported but not exported (the browser stops at a missing export)');
  for (const n of exported) {
    if (new RegExp('(^|[^\\w$.])' + n + '\\b').test(rest)) assert.ok(names.includes(n), n + ' is used in main.js but not imported');
  }
});

test('main.js declares no name that slot-wait.js exports (a second declaration is a SyntaxError in a module)', () => {
  const { rest } = appImport();
  for (const n of Object.keys(slotM)) assert.doesNotMatch(rest, new RegExp('\\b(function\\*?|const|let|var|class)\\s+' + n + '\\b'), n);
});

test('slotWaiting: true for each way a plan waits for a run slot', () => {
  const yes = {
    held: row({ hold: HOLD }),
    'held with unmet waits': row({ hold: HOLD, waits: unmet }),
    'in line': row({ launch: queued() }),
    'conductor go': row({ go: { at: HOLD, held: null } }),
    'waits met': row({ waits: met }),
    'waits met, status next': row({ waits: met, status: 'next' }),
  };
  for (const [why, p] of Object.entries(yes)) assert.equal(slotWaiting(p), true, why);
});

test('slotWaiting: false for a plan that does not wait for a run slot', () => {
  const no = {
    fresh: row(),
    live: row({ live: true, waits: met }),
    'live held': row({ live: true, hold: HOLD }),
    starting: row({ launch: { state: 'starting' }, waits: met }),
    failed: row({ launch: { state: 'failed' }, hold: HOLD }),
    archived: row({ archived: true, hold: HOLD }),
    'no pipeline': row({ hasPipeline: false, waits: met }),
    'no pipeline in line': row({ hasPipeline: false, launch: queued() }),
    'proposed waits met': row({ waits: met, status: 'proposed' }),
    'parked waits met': row({ waits: met, status: 'parked' }),
    'waits met with a run': row({ waits: met, run: { outcome: 'needs-you' } }),
    'waits met with a worktree': row({ waits: met, worktree: true }),
    'unmet waits': row({ waits: unmet }),
    'empty waits': row({ waits: [] }),
    'held with a run': row({ hold: HOLD, run: { outcome: 'needs-you' } }),
    'held with a worktree': row({ hold: HOLD, worktree: true }),
    'go with a run': row({ go: { at: HOLD, held: null }, run: { outcome: 'running' } }),
    null: null,
  };
  for (const [why, p] of Object.entries(no)) assert.equal(slotWaiting(p), false, why);
});

test('slotReason: a held plan is held by you before every other reason', () => {
  assert.equal(slotReason(row({ hold: HOLD })), 'held by you');
  assert.equal(slotReason(row({ hold: HOLD, launch: queued({ reason: 'waits for its chat' }), slotWhy: GATE })), 'held by you');
  assert.equal(slotReason(row({ hold: HOLD, go: { at: HOLD, held: 'held by you' } })), 'held by you');
  assert.equal(slotReason(row({ hold: HOLD, waits: met, chatting: true })), 'held by you');
});

test('slotReason: in line — start order, chat, last check, launch.reason, fallback', () => {
  assert.equal(slotReason(row({ launch: queued({ reason: 'waits for its chat' }), slotWhy: GATE, startAfter: 'hold-web/first-plan' })),
    'waits for first-plan (start order)');
  // the busy chat comes from the row's chat fields, not from the text of launch.reason
  assert.equal(slotReason(row({ launch: queued({ reason: 'runs 3/3' }), chatting: true, slotWhy: GATE })), 'waits for its chat');
  assert.equal(slotReason(row({ launch: queued({ reason: 'runs 3/3' }), chatWaits: 2, slotWhy: GATE })), 'waits for its chat');
  assert.equal(slotReason(row({ launch: queued({ reason: 'runs 3/3' }), slotWhy: GATE })), 'last check: ' + GATE);
  assert.equal(slotReason(row({ launch: queued({ reason: 'runs 3/3' }) })), 'runs 3/3');
  assert.equal(slotReason(row({ launch: queued() })), 'starts at the next check');
});

test('slotReason: in line — the hold of the last check comes after held by you and before every other reason (#441)', () => {
  const held = "the plan's sprint demo is paused";
  const p = { launch: queued({ held, reason: 'runs 3/3' }), startAfter: 'hold-web/first-plan', chatting: true, slotWhy: GATE };
  assert.equal(slotReason(row(p)), held);
  assert.equal(slotReason(row({ ...p, hold: HOLD })), 'held by you');
  assert.equal(slotLabel(row(p)), "in line #1 — the plan's sprint demo is paused");
  assert.equal(slotReason(row({ launch: queued({ held: null, reason: 'runs 3/3' }) })), 'runs 3/3');
});

test('slotReason: go plan — go.held, start order, chat, last check, fallback', () => {
  const go = (held) => ({ at: HOLD, held });
  assert.equal(slotReason(row({ go: go('parked'), slotWhy: GATE, chatting: true })), 'parked');
  assert.equal(slotReason(row({ go: go(null), startAfter: 'hold-web/first-plan', slotWhy: GATE })), 'waits for first-plan (start order)');
  assert.equal(slotReason(row({ go: go(null), chatWaits: 1, slotWhy: GATE })), 'waits for its chat');
  assert.equal(slotReason(row({ go: go(null), slotWhy: GATE })), 'last check: ' + GATE);
  assert.equal(slotReason(row({ go: go(null) })), 'starts at the next watcher check');
});

test('slotReason: Waits for met — paused sprint, chat, last check, fallback', () => {
  // the watcher does not start a plan of a paused sprint by its Waits for lines (notNow(), sprintPaused())
  assert.equal(slotReason(row({ waits: met, sprint: 'lang-demo', sprintPaused: true, chatting: true, slotWhy: GATE })), 'sprint lang-demo is paused');
  assert.equal(slotReason(row({ waits: met, sprint: 'lang-demo', sprintPaused: true, hold: HOLD })), 'held by you');
  // nor a plan of a proposed sprint with a branch: Confirm makes sprint/<name> first (notNow(), sprintUnconfirmed())
  assert.equal(slotReason(row({ waits: met, sprint: 'lang-demo', sprintUnconfirmed: true, chatting: true, slotWhy: GATE })), 'sprint lang-demo waits for Confirm');
  assert.equal(slotReason(row({ waits: met, sprint: 'lang-demo', sprintUnconfirmed: true, hold: HOLD })), 'held by you');
  assert.equal(slotReason(row({ waits: met, chatting: true, slotWhy: GATE })), 'waits for its chat');
  assert.equal(slotReason(row({ waits: met, slotWhy: GATE })), 'last check: ' + GATE);
  assert.equal(slotReason(row({ waits: met })), 'starts at the next watcher check');
});

test('slotReason: Waits for met — the Sprint and Base problem of a long sprint, after the owner hold', () => {
  // the watcher does not start a Waits-for plan whose Sprint and Base lines do not agree (sprintBaseHold())
  const why = 'the plan is in the long sprint demo: its Base line must be sprint/demo';
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintBaseHold: why, chatting: true, slotWhy: GATE })), why);
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintBaseHold: why, sprintPaused: true })), why);
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintBaseHold: why, hold: HOLD })), 'held by you');
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintBaseHold: null })), 'starts at the next watcher check');
});

test('slotReason: the merge wait of a long sprint plan — after go.held, before the start order and the paused sprint', () => {
  // the watcher does not start a plan whose file is not on origin/sprint/<x> yet (sprint-merge.mjs fileWait(), 3d-3a)
  const why = 'waits for the merge of origin/main into sprint/demo';
  const go = (held) => ({ at: HOLD, held });
  assert.equal(slotReason(row({ go: go('parked'), sprintMergeWait: why })), 'parked');
  assert.equal(slotReason(row({ go: go(null), sprintMergeWait: why, startAfter: 'hold-web/first-plan', slotWhy: GATE })), why);
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintMergeWait: why, sprintPaused: true, chatting: true, slotWhy: GATE })), why);
  assert.equal(slotReason(row({ waits: met, sprint: 'demo', sprintMergeWait: why, sprintBaseHold: 'base problem' })), 'base problem');
  assert.equal(slotReason(row({ waits: met, sprintMergeWait: why, hold: HOLD })), 'held by you');
  assert.equal(slotReason(row({ go: go(null), sprintMergeWait: why, hold: HOLD })), 'held by you');
});

test('slotReason: the push wait of a met plan — after the hold, the Sprint and Base problem and the merge wait, before the chat (#313)', () => {
  // the watcher does not start a met plan whose file is not on origin/<base> yet (watcher.mjs pushCheck())
  const why = 'waits for the push to origin/main';
  assert.equal(slotReason(row({ waits: met, pushWait: why })), why);
  assert.equal(slotReason(row({ waits: met, pushWait: why, sprintBaseHold: 'base problem' })), 'base problem');
  assert.equal(slotReason(row({ waits: met, pushWait: why, sprintMergeWait: 'waits for the merge of origin/main into sprint/demo' })),
    'waits for the merge of origin/main into sprint/demo');
  assert.equal(slotReason(row({ waits: met, pushWait: why, hold: HOLD })), 'held by you');
  assert.equal(slotReason(row({ waits: met, pushWait: why, chatting: true, slotWhy: GATE })), why);
  assert.equal(slotLabel(row({ waits: met, pushWait: why })), 'Waits for met — ' + why);
});

test('slotReason: the share text — alone, with a closed gate, and after the start order and the chat', () => {
  const shareWait = 'waits for beta: 0 of its 2 slots are in use (slot shares)';
  const ways = { 'in line': { launch: queued({ reason: 'runs 3/3' }) }, go: { go: { at: HOLD, held: null } }, 'waits met': { waits: met } };
  for (const [why, way] of Object.entries(ways)) {
    assert.equal(slotReason(row({ ...way, shareWait })), shareWait, why);
    assert.equal(slotReason(row({ ...way, shareWait, slotWhy: GATE })), 'last check: ' + GATE + '; ' + shareWait, why);
    assert.equal(slotReason(row({ ...way, shareWait, chatting: true })), 'waits for its chat', why);
    // a met plan is not in the start order, so its row has no such reason
    if (why !== 'waits met') assert.equal(slotReason(row({ ...way, shareWait, startAfter: 'hold-web/first-plan' })), 'waits for first-plan (start order)', why);
  }
});

test('the reason of a waiting row wraps on every screen, so the share text at its end shows', () => {
  const css = readFileSync(new URL('../plans/plan-tree.css', import.meta.url), 'utf8');
  // outside a media query: a rule inside one has 4 spaces before it
  const rule = /^ {2}\.runstrip \.sgrp\.wc \.rp \.rst \{([^}]*)\}/m.exec(css);
  assert.ok(rule, 'the waiting group has its own rule for the reason');
  assert.match(rule[1], /white-space:normal/);
  assert.match(rule[1], /-webkit-line-clamp:6/);
});

test('slotLabel: the way the plan waits, then its reason', () => {
  assert.equal(slotLabel(row({ launch: queued({ position: 2 }), slotWhy: GATE })), 'in line #2 — last check: ' + GATE);
  assert.equal(slotLabel(row({ launch: queued({ position: null }) })), 'in line #? — starts at the next check');
  assert.equal(slotLabel(row({ go: { at: HOLD, held: null } })), 'queued by the conductor — starts at the next watcher check');
  assert.equal(slotLabel(row({ waits: met, slotWhy: GATE })), 'Waits for met — last check: ' + GATE);
  assert.equal(slotLabel(row({ waits: met, hold: HOLD })), 'Waits for met — held by you');
  assert.equal(slotLabel(row({ hold: HOLD })), 'held by you');
  assert.equal(slotLabel(row({ hold: HOLD, waits: unmet })), 'held by you');
});
