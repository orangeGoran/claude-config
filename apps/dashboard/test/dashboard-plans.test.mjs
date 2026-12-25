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

test('stores status and tags', async () => {
  assert.deepEqual(await post('/api/meta', { project: 'demo', slug: 'demo-plan', status: 'in review', tags: ['api', 'api'] }), { ok: true });
  const p = await onlyPlan();
  assert.equal(p.status, 'in review');
  assert.deepEqual(p.tags, ['api', 'api']);
});

test('the validated count is the number of rounds, with old and new report names', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const reports = ['demo-plan-validation-claude-1.md', 'demo-plan-validation-codex-1.md', 'demo-plan-validation-round-1.md',
    'demo-plan-validation-2.md', 'demo-plan-codex-raw-2.md', 'demo-plan-round-2.md', 'demo-plan-pre-round-3.md',
    'demo-plan-external-1.md',
    // rounds with one report form each (6, 7, 8), and round 9 with only a decision log
    'demo-plan-validation-claude-6.md', 'demo-plan-validation-codex-7.md', 'demo-plan-validation-8.md', 'demo-plan-validation-round-9.md',
    'demo-plan-validation-codex-raw-5.md'];
  const empties = ['demo-plan-validation-codex-10.md', 'demo-plan-validation-claude-11.md'];
  const secondPlan = path.join(plansDir, 'demo-plan-validation.md');
  const bySlug = async (slug) => (await state())[0].plans.find((p) => p.slug === slug);
  try {
    for (const f of reports.slice(0, -1)) writeFileSync(path.join(vdir, f), '# report\n');
    // empty reports (a Codex run that stopped early, or only blank lines) do not count
    writeFileSync(path.join(vdir, empties[0]), '');
    writeFileSync(path.join(vdir, empties[1]), '\n  \n');
    assert.equal((await bySlug('demo-plan')).validations, 5, 'rounds 1, 2, 6, 7 and 8; logs, snapshot, external and empty reports do not count');
    // one owner per name: -validation-codex-1 stays with demo-plan, -codex-raw-5 belongs to demo-plan-validation
    writeFileSync(secondPlan, '# Plan: Demo validation\n');
    writeFileSync(path.join(vdir, reports.at(-1)), '# report\n');
    assert.equal((await bySlug('demo-plan')).validations, 5);
    assert.equal((await bySlug('demo-plan-validation')).validations, 1);
    // the text check keys on each file's mtime and size, not on the folder: the folder mtime does not change here
    writeFileSync(path.join(vdir, 'demo-plan-validation-claude-6.md'), '');
    assert.equal((await bySlug('demo-plan')).validations, 4, 'a report that loses its text stops counting');
    writeFileSync(path.join(vdir, empties[0]), '# report\n');
    assert.equal((await bySlug('demo-plan')).validations, 5, 'a report that gets text counts again');
    // the folder index follows a deleted file
    rmSync(path.join(vdir, 'demo-plan-validation-8.md'));
    assert.equal((await bySlug('demo-plan')).validations, 4, 'a deleted report stops counting');
  } finally {
    for (const f of [...reports, ...empties]) rmSync(path.join(vdir, f), { force: true });
    rmSync(secondPlan, { force: true });
  }
});

test('/api/state gives each plan its parent and each parent its done/total count', async () => {
  const doneDir = path.join(plansDir, 'done');
  mkdirSync(doneDir, { recursive: true });
  const P = '20260101-000000-demo-parent';
  const files = [path.join(plansDir, P + '.md'), path.join(plansDir, '20260101-000001-demo-child-a.md'),
    path.join(doneDir, '20260101-000002-demo-child-b.md')];
  try {
    writeFileSync(files[0], '# Plan: Demo parent\n\n> **Master plan.**\n');
    writeFileSync(files[1], '# Plan: Child a\n\n- **Base**: main\n- **Parent**: `.plans/' + P + '.md`\n\n## Goal\n');
    writeFileSync(files[2], '# Plan: Child b\n\n- **Parent**: .plans/' + P + '.md (phase 2)\n\n## Goal\n');
    const rows = (await state())[0].plans;
    const row = (s) => rows.find((p) => p.slug === s);
    assert.deepEqual(row(P).kids, { done: 1, total: 2 });
    assert.equal(row(P).parent, null);
    assert.equal(row('20260101-000001-demo-child-a').parent, P);
    assert.equal(row('20260101-000002-demo-child-b').parent, P);
    assert.equal(row('20260101-000002-demo-child-b').archived, true);
    assert.equal(row('20260101-000001-demo-child-a').kids, undefined);
  } finally {
    for (const f of files) rmSync(f, { force: true });
  }
});

test('plan tree: children nest under a folded parent, the open plan and what a fold hides show', async () => {
  const page = await pageText();
  const { planRows, kidChips, treeGuides } = await import('../features/plans/plan-tree.js');
  const it = (slug, parent, more = {}) => ({ slug, key: 'demo/' + slug, parent: parent || null, ...more });
  const items = [it('top'), it('mid', 'top'), it('c2', 'mid', { live: true }), it('c1', 'mid', { chatWaits: 1 }),
    it('d', 'top'), it('orphan', 'gone'), it('x', 'y'), it('y', 'x'), it('self', 'self')];
  const view = (rows) => rows.map((r) => r.p.slug + ':' + r.depth);
  const none = new Set();
  const all = new Set(['demo/top', 'demo/mid']);
  // folded: the top rows only; cycle and self rows stay as top rows, nothing disappears
  const folded = planRows(items, all, null, false, new Set(['demo/d']));
  assert.deepEqual(view(folded), ['top:0', 'orphan:0', 'x:0', 'y:0', 'self:0']);
  assert.equal(folded[0].shown, 2);
  assert.deepEqual(folded[0].hidden, { running: 1, asks: 1, queued: 1 }, 'grandchildren and the queue count');
  // open top only: its children in slug order, mid stays folded
  const one = planRows(items, new Set(['demo/mid']), null, false, none);
  assert.deepEqual(view(one), ['top:0', 'd:1', 'mid:1', 'orphan:0', 'x:0', 'y:0', 'self:0']);
  assert.equal(one[0].hidden, null);
  assert.deepEqual(one[2].hidden, { running: 1, asks: 1, queued: 0 });
  // both open: grandchildren at depth 2, with the guide lines of each level (├ = true, └ = false)
  // open is the default: nothing folded shows every row
  const both = planRows(items, none, null, false, none);
  assert.deepEqual(view(both).slice(0, 5), ['top:0', 'd:1', 'mid:1', 'c1:2', 'c2:2']);
  assert.deepEqual(both.slice(0, 5).map((r) => r.rails), [[], [true], [false], [false, true], [false, false]]);
  assert.deepEqual(both.slice(0, 5).map((r) => r.drawn), [2, 0, 2, 0, 0]);
  assert.equal(treeGuides(both[0]), '');
  assert.match(treeGuides(both[1]), /^<span class="tree" aria-hidden="true"><i class="tg-t" style="--lv:0"><\/i><\/span>$/);
  assert.match(treeGuides(both[3]), /class="tg-n" style="--lv:0".*class="tg-t" style="--lv:1"/);
  assert.match(treeGuides(both[4]), /class="tg-l" style="--lv:1"/);
  // the open plan shows under folded parents, with its parents; it is not counted as hidden
  const sel = planRows(items, all, 'demo/c1', false, none);
  assert.deepEqual(view(sel).slice(0, 3), ['top:0', 'mid:1', 'c1:2']);
  assert.deepEqual(sel[1].hidden, { running: 1, asks: 0, queued: 0 });
  // a search: flat, in list order
  assert.deepEqual(view(planRows(items, none, null, true, none)), items.map((p) => p.slug + ':0'));
  // chips
  const p = { key: 'demo/top', kids: { done: 3, total: 7 } };
  const closed = kidChips(p, { shown: 2, hidden: { running: 1, asks: 1, queued: 2 } }, false);
  assert.match(closed, /data-kidfold="demo\/top" aria-expanded="false" aria-label="Show the child plans"><svg class="ico solo"[^>]*><path d="M9\.5 6l6 6-6 6"/);
  assert.match(closed, /width:43%/);
  assert.match(closed, /3\/7 done/);
  assert.match(closed, /<svg class="ico"[^>]*>[\s\S]*?<\/svg>1 running/);
  assert.match(closed, /<svg class="ico"[^>]*>[\s\S]*?<\/svg>asks you/);
  assert.match(closed, /<svg class="ico"[^>]*>[\s\S]*?<\/svg>2 queued/);
  const opened = kidChips(p, { shown: 2, hidden: null }, true);
  assert.match(opened, /aria-label="Hide the child plans"><svg class="ico solo"[^>]*><path d="M6 9\.5l6 6 6-6"/);
  assert.doesNotMatch(opened, /running|asks you|queued/);
  // all children done (none drawn): the chip and no button
  const allDone = kidChips({ key: 'demo/top', kids: { done: 3, total: 3 } }, { shown: 0, hidden: null }, false);
  assert.match(allDone, /3\/3 done/);
  assert.doesNotMatch(allDone, /kidfold/);
  assert.equal(kidChips({ key: 'demo/a' }, { shown: 0, hidden: null }, false), '');
  // wiring: the fold state is kept per browser, and the fold click does not open the parent plan
  assert.match(readFileSync(new URL('../features/plans/left-menu.js', import.meta.url), 'utf8'), /localStorage\.getItem\('dash-folded-parents'/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /querySelectorAll\('\[data-kidfold\]'\)[^]{0,120}e\.stopPropagation\(\)[^]{0,200}saveFoldedParents\(\)/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /planRows\(items, foldedParents, selected, !!filtering, picked, filtering \? projPlans : null\)/);
});

test('an archived plan counts its validation rounds from the same index', async () => {
  const vdir = path.join(plansDir, '.validations'), doneDir = path.join(plansDir, 'done');
  const files = [path.join(doneDir, 'arch-plan.md'),
    path.join(vdir, 'arch-plan-validation-claude-1.md'), path.join(vdir, 'arch-plan-validation-codex-2.md')];
  mkdirSync(vdir, { recursive: true });
  mkdirSync(doneDir, { recursive: true });
  try {
    writeFileSync(files[0], '# Plan: Archived plan\n\n- **Lane**: fast\n');
    writeFileSync(files[1], '# report\n');
    writeFileSync(files[2], '# report\n');
    const row = (await state())[0].plans.find((p) => p.slug === 'arch-plan');
    assert.equal(row.archived, true);
    assert.equal(row.validations, 2);
    // an archived row reads the lane line of its plan in done/, with no owner pick
    assert.deepEqual([row.planLane, row.fastLanePick], [{ value: 'fast', why: null, text: 'fast' }, null]);
  } finally {
    for (const f of files) rmSync(f, { force: true });
  }
});

test('two changes with the same mtime both show: a cache keeps only an mtime that is 2 s old or more', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const one = path.join(vdir, 'demo-plan-validation-claude-1.md'), two = path.join(vdir, 'demo-plan-validation-codex-2.md');
  const count = async () => (await state())[0].plans.find((p) => p.slug === 'demo-plan').validations;
  // a file system with a coarse clock gives the same mtime to two changes close in time: utimesSync makes that here
  const tick = new Date();
  try {
    writeFileSync(one, '# report\n');
    utimesSync(vdir, tick, tick);
    assert.equal(await count(), 1);
    writeFileSync(two, '# report\n');
    utimesSync(vdir, tick, tick);
    assert.equal(await count(), 2, 'a new report in the same folder mtime counts');
    // the same size and the same mtime: only a new read of the file sees the change
    writeFileSync(two, '#\n');
    utimesSync(two, tick, tick);
    assert.equal(await count(), 2);
    writeFileSync(two, '\n\n');
    utimesSync(two, tick, tick);
    assert.equal(await count(), 1, 'a report that loses its text in the same mtime and size stops counting');
  } finally {
    for (const f of [one, two]) rmSync(f, { force: true });
  }
});

test('a settled cache follows a change: a new size of a report, a new folder mtime for a new report', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const one = path.join(vdir, 'demo-plan-validation-claude-1.md'), two = path.join(vdir, 'demo-plan-validation-codex-2.md');
  const count = async () => (await state())[0].plans.find((p) => p.slug === 'demo-plan').validations;
  // mtimes 10 s and 5 s in the past: the caches keep these entries (they are settled)
  const old = new Date(Date.now() - 10000), later = new Date(Date.now() - 5000);
  try {
    writeFileSync(one, '# report\n');
    utimesSync(one, old, old);
    utimesSync(vdir, old, old);
    assert.equal(await count(), 1);
    assert.equal(await count(), 1, 'the second read comes from the caches');
    // the same mtime, a new size: the text cache reads the file again
    writeFileSync(one, '\n');
    utimesSync(one, old, old);
    assert.equal(await count(), 0, 'a report that loses its text stops counting, though its mtime is the same');
    // a new report changes the folder mtime: the folder index reads the folder again
    writeFileSync(two, '# report\n');
    utimesSync(two, old, old);
    utimesSync(vdir, later, later);
    assert.equal(await count(), 1, 'a new report counts when the folder mtime changes');
  } finally {
    for (const f of [one, two]) rmSync(f, { force: true });
  }
});

test('the docs demo writes validation reports with the new names, one round for split-inventory-reads', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'docs-media.mjs'), 'utf8');
  const reports = [...src.matchAll(/'\.plans\/\.validations\/([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(reports, ['checkout-idempotency-keys-validation-claude-1.md',
    'split-inventory-reads-validation-claude-1.md', 'split-inventory-reads-validation-codex-1.md']);
});

test('the page: a NEEDS DECISION run shows Resume in its waiting-on-you buttons', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8');
  const m = src.match(/^const waitsForAnswer = .*$/m);
  assert.ok(m, 'main.js has waitsForAnswer(p)');
  const waits = new Function(m[0] + '\nreturn waitsForAnswer;')();
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'NEEDS DECISION — 1 questions' } }), true);
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'PR OPEN — https://example.test/pr/1' } }), false);
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'COMMITTED — READY TO PUSH' } }), false);
  assert.equal(waits({ run: null }), false);
  const detail = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const review = detail.slice(detail.indexOf("} else if (stt === 'review') {"), detail.indexOf("} else if (stt === 'stuck') {"));
  assert.match(review, /if \(waitsForAnswer\(p\)\) resumeBtn\('primary'\);/);
});

test('the page: a stopped plan shows Resume with a worktree or a PR, else Launch; a held one shows no Launch', () => {
  const detail = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const stuck = detail.slice(detail.indexOf("} else if (stt === 'stuck') {"), detail.indexOf('} else { // fresh: launch'));
  assert.match(stuck, /\n      resumeBtn\(\);\n/);
  const code = detail.slice(detail.indexOf('  const launchBtn = '), detail.indexOf('  if (notStarted(p)) btn('));
  const labels = (p) => {
    const out = [];
    new Function('p', 'btn', 'ib', code + '\nresumeBtn();')(p, (label) => out.push(label), (_icon, text) => text);
    return out;
  };
  assert.deepEqual(labels({ worktree: true, pr: null }), ['Resume']);
  assert.deepEqual(labels({ worktree: false, pr: { number: 3 } }), ['Resume']);
  assert.deepEqual(labels({ worktree: false, pr: null }), ['Launch']);
  assert.deepEqual(labels({ worktree: false, pr: null, hold: true }), []);
});


test('the page: the plan view draws the Lane switch, a pick saves, and the batch launch keeps the plans whose pick did not save', () => {
  const src = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(src, /\$\{p\.live \? '' : launcherModes\}\$\{pipelineModes\}\$\{fastLaneSwitch\(p\)\}/, 'the switch follows "Where to stop"');
  assert.match(src, /querySelectorAll\('input\[name=fl\]'\)\.forEach\(\(el\) =>\n\s+el\.addEventListener\('change', \(\) => laneSaves\.set\(p\.key, \{ project: p\.project, slug: p\.slug, lane: el\.value \}\)\)\);/,
    'a Lane pick posts through the save queue');
  const launchSrc = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'launch', 'launch-bar.js'), 'utf8');
  assert.match(launchSrc, /for \(const p of all\) if \(await laneSaved\(p\)\) items\.push\(p\); else unsaved\.add\(p\.key\);/, '#launchbtn skips a plan whose pick did not save');
  assert.match(launchSrc, /for \(const k of \[\.\.\.picked\]\) if \(!unsaved\.has\(k\)\) picked\.delete\(k\);/, 'such a plan stays ticked');
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8'), /hasPipeline: proj\.hasPipeline, fastLaunch: !!proj\.fastLaunch,/, 'the state mapping carries fastLaunch');
});


test('the page: the plan view of a held plan shows ▶ Release and no ▶ Launch; a waiting plan shows ⏸ Hold', () => {
  const src = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(src, /const launchBtn = \(\) => p\.hold \|\| btn\(ib\('play', 'Launch'\), async \(\) => \{\n\s+if \(!\(await laneSaved\(p\)\)\) return;/,
    'a held plan gets no ▶ Launch (the server answers 409); a launch waits for the saved lane pick');
  assert.match(src, /if \(p\.hold \|\| slotWaiting\(p\)\)\n\s+btn\(p\.hold \? ib\('play', 'Release'\) : ib\('pause', 'Hold'\), \(\) => \{\n\s+\/\/[^\n]*\n\s+if \(!p\.hold && picked\.delete\(p\.key\)\) renderBar\(\);\n\s+post\('\/api\/hold', \{ project: p\.project, slug: p\.slug, hold: !p\.hold \}, true\);/);
});


test('the page: the plan view shows the usage limit note of a run under its last step', () => {
  const src = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(src, /const limitLine = p\.run && p\.run\.limit \? '<div class="laststep">' \+ icon\('warn'\) \+ esc\(p\.run\.limit\) \+ '<\/div>' : '';/,
    'the limit note of a run is escaped');
  assert.match(src, /\$\{withPr \? badges \+ lastStep \+ limitLine \+ resumeLine : ''\}/, 'the limit line follows the last step (with a PR)');
  assert.match(src, /\$\{withPr \? '' : lastStep \+ limitLine \+ resumeLine\}/, 'the limit line follows the last step (no PR)');
});

test('the page: the plan view shows why the auto-resume waits, under the limit line, not for a live run (#394)', () => {
  const src = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(src, /const resumeLine = p\.resumeHeld && !p\.live \? '<div class="laststep">auto-resume waits: ' \+ esc\(p\.resumeHeld\) \+ '<\/div>' : '';/,
    'the held resume text is escaped');
});


test('the page: a held plan has no queue box (sidebar, board, lanes), and a Hold takes it out of the pick', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\$\{p\.live \|\| starting\(p\) \|\| inLine\(p\) \|\| p\.worktree \|\| p\.archived \|\| p\.hold \? 'disabled' : ''\}/, 'sidebar checkbox');
  assert.match(readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8'), /const noQueue = p\.live \|\| starting\(p\) \|\| inLine\(p\) \|\| p\.worktree \|\| p\.hold;/, 'board queue box');
  assert.match(readFileSync(new URL('../page/js/drawers/lanes.js', import.meta.url), 'utf8'), /if \(pl && !pl\.live && !pl\.worktree && !starting\(pl\) && !inLine\(pl\) && !pl\.hold\) picked\.add\(pl\.key\);/, 'lanes queue');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /if \(el\.dataset\.on === '1' && picked\.delete\(p\.key\)\) renderBar\(\);/, 'the run-strip Hold');
});

