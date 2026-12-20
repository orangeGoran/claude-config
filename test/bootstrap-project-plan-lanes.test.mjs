// Tests for skills/bootstrap-project: plan-lanes.mjs (Waits for lines, the watcher state, validation rounds, lanes).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootstrapRepo, lanesWith, writePlans, runLanes } from './bootstrap-project-helpers.mjs';

// write one file of the dashboard's central state for the project <name>, under HOME = dir
function writeState(dir, name, file, data) {
  const d = path.join(dir, '.claude/pipeline-dashboard/state', name);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, file), JSON.stringify(data));
}
// a plan text with optional header lines and the code files it changes
const waitPlan = (slug, { header = [], files = [`src/${slug}.ts`], body = '' } = {}) =>
  `# Plan: ${slug}\n\n${header.map((h) => h + '\n').join('')}\n## Steps\n\n1. Change ${files.map((f) => '`' + f + '`').join(', ')}.\n${body}`;
const WAITS_PR12 = '- **Waits for**: acme-web PR #12 merged';
const inBatch = (out, slug) => out.recommendedBatch.some((p) => p.slug === slug);
const planOf = (out, slug) => out.plans.find((p) => p.slug === slug);

test('plan-lanes takes a title with "parent plan" as a parent plan, and a title word such as /merge-parent not', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, {
      'ana-plan': '# Plan: /merge-parent gives the version its next step\n\n- **Parent**: .plans/demo-parent.md\n\n## Steps\n\n1. Change `src/ana-plan.ts`.\n',
      'demo-parent': '# Plan: Demo work — parent plan\n\n## Plans\n\n1. ana-plan.\n',
    });
    const out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'), JSON.stringify(out.excluded));
    assert.match(out.excluded.find((x) => x.slug === 'demo-parent').reason, /roadmap\/parent plan/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes keeps a plan with an unmet Waits for line out of the batch', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    // no watcher state at all
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'), JSON.stringify(out.recommendedBatch));
    assert.ok(inBatch(out, 'bea-plan'));
    assert.equal(out.waitingCount, 1);
    assert.equal(out.waiting.length, 1);
    const [w] = out.waiting;
    assert.equal(w.slug, 'ana-plan');
    assert.deepEqual(w.conditions, ['acme-web PR #12 merged']);
    assert.ok(!('met' in w));
    assert.equal(w.file, '.plans/ana-plan.md');
    assert.equal(w.checkedAt, null);
    assert.match(w.note, /no watcher state/);
    assert.ok(out.lanes.some((l) => l.members.includes('ana-plan')), 'a waiting plan stays in its lane');
    assert.equal(planOf(out, 'bea-plan').waits, null);
    const text = runLanes(c, false);
    assert.match(text, /\nWAITING /);
    assert.match(text, /ana-plan — acme-web PR #12 merged\n {6}no watcher state/);
    assert.match(text, /ana-plan {2}files=.*⏳WAITING/);
    assert.match(text, /waiting: 1/);

    // a watch.json that holds null reads as no watcher state, with no crash
    writeState(c.dir, 'acme-api', 'watch.json', null);
    const nul = runLanes(c);
    assert.ok(!inBatch(nul, 'ana-plan'));
    assert.match(nul.waiting[0].note, /no watcher state/);
    // a plan-meta.json, runs.json or plan-summaries.json that holds null does not crash either
    for (const f of ['plan-meta.json', 'runs.json', 'plan-summaries.json']) writeState(c.dir, 'acme-api', f, null);
    assert.ok(inBatch(runLanes(c), 'bea-plan'));
    rmSync(path.join(c.dir, '.claude/pipeline-dashboard/state/acme-api/runs.json'));
    rmSync(path.join(c.dir, '.claude/pipeline-dashboard/state/acme-api/plan-summaries.json'));

    // a parked waiting plan says that the watcher does not start it
    writeState(c.dir, 'acme-api', 'plan-meta.json', { 'ana-plan': { status: 'parked' } });
    const parked = runLanes(c);
    assert.match(parked.waiting.find((x) => x.slug === 'ana-plan').note, /status parked: the watcher does not start it by itself/);
    // a proposed waiting plan says the same
    writeState(c.dir, 'acme-api', 'plan-meta.json', { 'ana-plan': { status: 'proposed' } });
    assert.match(runLanes(c).waiting.find((x) => x.slug === 'ana-plan').note, /status proposed: the watcher does not start it by itself/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes reads met and checkedAt of the watcher: met is met at any age, else the age is in the note', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    const now = new Date().toISOString();
    const ago = (ms) => new Date(Date.now() - ms).toISOString();
    const watchWith = (data) => { writeState(c.dir, 'acme-api', 'watch.json', data); return runLanes(c); };

    // met by the watcher, fresh check → ready
    let out = watchWith({ met: { 'ana-plan': true }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.deepEqual(out.waiting, []);
    assert.deepEqual(planOf(out, 'ana-plan').waits, { conditions: ['acme-web PR #12 merged'], met: true, checkedAt: now, stale: false, note: null, results: null });

    // met stays met when the check is old or missing (1A+)
    for (const data of [{ met: { 'ana-plan': true }, checkedAt: ago(2 * 3600e3) }, { met: { 'ana-plan': true } }]) {
      out = watchWith(data);
      assert.ok(inBatch(out, 'ana-plan'), JSON.stringify(data));
      const w = planOf(out, 'ana-plan').waits;
      assert.equal(w.met, true);
      assert.equal(w.stale, true);
      assert.equal(w.note, null);
    }

    // not met: the note tells the age of the last check
    const cases = [
      [{ met: {}, checkedAt: ago(2 * 3600e3) }, true, /last checked 120 min ago/],
      [{ met: {} }, true, /last checked never/],
      [{ met: {}, checkedAt: 'not a time' }, true, /at an unknown time/],
      [{ met: {}, checkedAt: new Date(Date.now() + 3600e3).toISOString() }, true, /at an unknown time/],
      [{ met: {}, checkedAt: now }, false, null],
      // the 10-minute limit: 5 min is fresh, 11 min is stale
      [{ met: {}, checkedAt: ago(5 * 60e3) }, false, null],
      [{ met: {}, checkedAt: ago(11 * 60e3) }, true, /last checked 11 min ago/],
      // the blank state of the watcher's first tick (loadWatch)
      [{ prs: null, outcomes: null, launched: {}, met: {}, errors: {}, since: now, checkedAt: null }, true, /last checked never/],
    ];
    for (const [data, stale, note] of cases) {
      out = watchWith(data);
      const msg = JSON.stringify(data);
      assert.ok(!inBatch(out, 'ana-plan'), msg);
      const w = out.waiting.find((x) => x.slug === 'ana-plan');
      assert.equal(w.stale, stale, msg);
      assert.equal(w.checkedAt, typeof data.checkedAt === 'string' ? data.checkedAt : null, msg);
      if (note) { assert.match(w.note, note, msg); assert.doesNotMatch(w.note, /NaN|no watcher state/, msg); }
      else assert.equal(w.note, null, msg);
    }
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test("plan-lanes reads the watcher's result per condition: changed lines are not met, errors are in the note", () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }), 'bea-plan': waitPlan('bea-plan') });
    const now = new Date().toISOString();
    const watchWith = (data) => { writeState(c.dir, 'acme-api', 'watch.json', data); return runLanes(c); };

    // the same texts and met → in the batch, results = the saved list
    const saved = [{ text: 'acme-web PR #12 merged', met: true, error: null }];
    let out = watchWith({ met: { 'ana-plan': true }, waits: { 'ana-plan': saved }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.deepEqual(planOf(out, 'ana-plan').waits.results, saved);

    // other texts and met → the owner changed the lines: not met, the changed-lines note, no results
    out = watchWith({ met: { 'ana-plan': true }, waits: { 'ana-plan': [{ text: 'acme-web PR #11 merged', met: true, error: null }] }, checkedAt: now });
    assert.ok(!inBatch(out, 'ana-plan'));
    const w = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.ok(w);
    assert.equal(planOf(out, 'ana-plan').waits.met, false);
    assert.equal(w.note, "the Waits for lines changed after the watcher's last check: it checks them again on its next tick");
    assert.equal(w.results, null);

    // other texts on a plan the watcher started before (a failed start): the watcher checks them again only when that start
    // failed and it knows the old lines, so the note names both cases
    out = watchWith({ met: { 'ana-plan': true }, launched: { 'ana-plan': { at: now, mode: 'pr', state: 'failed' } },
      waits: { 'ana-plan': [{ text: 'acme-web PR #11 merged', met: true, error: null }] }, checkedAt: now });
    assert.ok(!inBatch(out, 'ana-plan'));
    assert.equal(out.waiting.find((x) => x.slug === 'ana-plan').note,
      'the Waits for lines changed after the watcher started the plan: the watcher checks them again only when that start failed and it knows the old lines; else launch it by hand when the condition is met');

    // not met, a fresh check, a saved error → the error is in the note
    out = watchWith({ met: {}, waits: { 'ana-plan': [{ text: 'acme-web PR #12 merged', met: false, error: 'unknown project' }] }, checkedAt: now });
    const e = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.equal(e.note, 'cannot check: acme-web PR #12 merged (unknown project)');
    assert.deepEqual(e.results, [{ text: 'acme-web PR #12 merged', met: false, error: 'unknown project' }]);

    // a watch.json from before (no waits key) and met → in the batch, no results
    out = watchWith({ met: { 'ana-plan': true }, checkedAt: now });
    assert.ok(inBatch(out, 'ana-plan'));
    assert.equal(planOf(out, 'ana-plan').waits.results, null);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes does not list a running plan as waiting', () => {
  const c = bootstrapRepo();
  try {
    const shared = ['src/shared-a.ts', 'src/shared-b.ts', 'src/shared-c.ts'];
    writePlans(c.repo, {
      'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12], files: shared }),
      'bea-plan': waitPlan('bea-plan', { files: shared }),
    });
    // the test process is alive, so the dashboard run of ana-plan counts as live
    writeState(c.dir, 'acme-api', 'runs.json', { 'ana-plan': { pid: process.pid, exitCode: null } });
    const out = runLanes(c);
    assert.ok(out.inFlight.some((r) => r.slug === 'ana-plan'));
    assert.ok(!out.waiting.some((w) => w.slug === 'ana-plan'));
    const bea = out.recommendedBatch.find((p) => p.slug === 'bea-plan');
    assert.ok(bea, JSON.stringify(out.recommendedBatch));
    assert.deepEqual(bea.sharesWithWaiting, []);
    assert.ok(bea.blockedByActiveRun.some((b) => b.slug === 'ana-plan'));
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes finds its state folder by the registry name, not the folder name', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    mkdirSync(path.join(c.dir, '.claude'), { recursive: true });
    const registry = (root) => writeFileSync(path.join(c.dir, '.claude/pipeline-projects.json'),
      JSON.stringify({ projects: [null, { name: 'acme-backend', root }] }));
    writeState(c.dir, 'acme-backend', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    writeState(c.dir, 'acme-backend', 'plan-summaries.json', { 'ana-plan': 'Ana summary' });

    registry(c.repo);
    let out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'), 'the state came from state/acme-backend/');
    assert.equal(planOf(out, 'ana-plan').summary, 'Ana summary');

    // a root written with ~ (HOME is c.dir)
    registry('~/' + path.relative(c.dir, c.repo));
    out = runLanes(c);
    assert.ok(inBatch(out, 'ana-plan'));
    assert.equal(planOf(out, 'ana-plan').summary, 'Ana summary');

    // another root: the folder name acme-api is used, which has no watcher state
    registry(path.join(c.dir, 'other-repo'));
    out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'));
    assert.match(out.waiting[0].note, /no watcher state/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes in a linked worktree reads the state folder of its main checkout', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...args], { cwd: c.repo });
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    const wt = path.join(c.dir, 'worktrees', 'acme-api', 'ana-plan');
    git('worktree', 'add', '-q', '-b', 'auto/ana-plan', wt);
    writeState(c.dir, 'acme-backend', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    mkdirSync(path.join(c.dir, '.claude'), { recursive: true });
    writeFileSync(path.join(c.dir, '.claude/pipeline-projects.json'), JSON.stringify({ projects: [{ name: 'acme-backend', root: c.repo }] }));
    const met = planOf(runLanes({ ...c, repo: wt }), 'ana-plan').waits;
    assert.equal(met.met, true, 'registry match through the main checkout');

    // no registry entry: the folder name of the main checkout (acme-api), not of the worktree (ana-plan)
    rmSync(path.join(c.dir, '.claude/pipeline-projects.json'));
    writeState(c.dir, 'acme-api', 'watch.json', { met: { 'ana-plan': true }, checkedAt: new Date().toISOString() });
    assert.equal(planOf(runLanes({ ...c, repo: wt }), 'ana-plan').waits.met, true);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes says that the watcher does not start a waiting plan with a run report', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, { 'ana-plan': waitPlan('ana-plan', { header: [WAITS_PR12] }) });
    mkdirSync(path.join(c.repo, '.plans/auto-runs'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/auto-runs/ana-plan.md'), '# Run\n\n## Status: FAILED\n');
    writeState(c.dir, 'acme-api', 'watch.json', { met: {}, checkedAt: new Date().toISOString() });
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'ana-plan'));
    const w = out.waiting.find((x) => x.slug === 'ana-plan');
    assert.ok(w, JSON.stringify(out.waiting));
    assert.match(w.note, /run report \.plans\/auto-runs\/ana-plan\.md exists: the watcher does not check or start it/);
    // the live PR body and the ticket bodies of a run are side files, not run reports
    for (const f of ['ana-plan-pr-body-live.md', 'ana-plan-ticket-D1.md', 'ana-plan-ticket-D12.md'])
      writeFileSync(path.join(c.repo, '.plans/auto-runs', f), '# side file\n');
    const side = runLanes(c).staleReports.map((r) => r.slug);
    for (const s of ['ana-plan-pr-body-live', 'ana-plan-ticket-D1', 'ana-plan-ticket-D12']) assert.ok(!side.includes(s), s + ' is no run');

    // a plan named like an Object.prototype key has no run report
    writePlans(c.repo, { constructor: waitPlan('constructor', { header: [WAITS_PR12] }) });
    const proto = runLanes(c).waiting.find((x) => x.slug === 'constructor');
    assert.ok(proto, 'constructor waits');
    assert.equal(proto.note, null);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes reads only Waits for lines of the header, outside fences, without backticks', () => {
  const c = bootstrapRepo();
  try {
    writePlans(c.repo, {
      'ana-plan': waitPlan('ana-plan', { header: ['- **Waits for**: `acme-web PR #12 merged`', '- **Waits for**: submodule contracts contains 1a2b3c4'] }),
      'cid-plan': waitPlan('cid-plan', { body: '\n- **Waits for**: acme-web PR #4 merged\n' }),
      'dan-plan': waitPlan('dan-plan', { header: ['```', '- **Waits for**: acme-web PR #3 merged', '## Example', '```'] }),
      'gus-plan': waitPlan('gus-plan', { header: ['```', '## Example', '```', WAITS_PR12] }),
    });
    const out = runLanes(c);
    assert.deepEqual(planOf(out, 'ana-plan').waits.conditions, ['acme-web PR #12 merged', 'submodule contracts contains 1a2b3c4']);
    for (const slug of ['cid-plan', 'dan-plan']) {
      assert.ok(inBatch(out, slug), slug);
      assert.equal(planOf(out, slug).waits, null, slug);
    }
    assert.ok(!inBatch(out, 'gus-plan'));
    assert.deepEqual(out.waiting.find((w) => w.slug === 'gus-plan').conditions, ['acme-web PR #12 merged']);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes warns on a batch plan that shares files with a waiting plan', () => {
  const c = bootstrapRepo();
  try {
    const shared = ['src/shared-a.ts', 'src/shared-b.ts', 'src/shared-c.ts'];
    writePlans(c.repo, {
      'eva-plan': waitPlan('eva-plan', { header: [WAITS_PR12], files: shared }),
      'fay-plan': waitPlan('fay-plan', { files: shared }),
    });
    const out = runLanes(c);
    assert.ok(!inBatch(out, 'eva-plan'));
    const fay = out.recommendedBatch.find((p) => p.slug === 'fay-plan');
    assert.ok(fay, JSON.stringify(out.recommendedBatch));
    assert.deepEqual(fay.sharesWithWaiting, [{ slug: 'eva-plan', conditions: ['acme-web PR #12 merged'], files: shared }]);
    assert.match(runLanes(c, false), /!! shares 3 file\(s\) with waiting plan eva-plan \(acme-web PR #12 merged\), which can start by itself when met/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('plan-lanes counts Claude and Codex rounds with old and new names', () => {
  const a = bootstrapRepo();
  const b = bootstrapRepo();
  try {
    const reports = ['ana-plan-validation-claude-1.md', 'ana-plan-validation-codex-1.md', 'ana-plan-validation-round-1.md',
      'ana-plan-validation-2.md', 'ana-plan-codex-raw-2.md', 'ana-plan-validation-codex-2.md', 'ana-plan-round-2.md',
      'ana-plan-external-1.md', 'ana-plan-validation-claude-4.md', 'ana-plan-codex-raw-5.md'];
    const out = JSON.parse(lanesWith(a, { 'ana-plan': 'Ana plan', 'bea-plan': 'Bea plan' }, reports));
    const ana = out.plans.find((p) => p.slug === 'ana-plan');
    // -codex-raw-2 and -validation-codex-2 are one round; the rounds are 1, 2, 4 and 5
    assert.deepEqual(ana.validation, { claude: 3, codex: 3, rounds: 4 });
    // a plan with no reports has all three counts, at 0
    assert.deepEqual(out.plans.find((p) => p.slug === 'bea-plan').validation, { claude: 0, codex: 0, rounds: 0 });
    const text = lanesWith(a, {}, [], false);
    assert.ok(out.recommendedBatch.some((p) => p.slug === 'ana-plan'), JSON.stringify(out.excluded));
    assert.match(text, /validation=3c\/3x\/4r/);
    // an empty report (a Codex run that stopped early) and a report of blank lines count for no validator and no round
    const bdir = path.join(b.repo, '.plans/.validations');
    mkdirSync(bdir, { recursive: true });
    writeFileSync(path.join(bdir, 'ana-plan-validation-claude-1.md'), '');
    writeFileSync(path.join(bdir, 'ana-plan-validation-codex-3.md'), '');
    writeFileSync(path.join(bdir, 'ana-plan-validation-claude-4.md'), '\n  \n');
    // one owner per name: -validation-codex-1 is ana-plan's new Codex report, -validation-codex-raw-1 is ana-plan-validation's old one
    const two =JSON.parse(lanesWith(b, { 'ana-plan': 'Ana plan', 'ana-plan-validation': 'Ana validation' },
      // a report name that is also an Object.prototype key must not crash the script
      ['ana-plan-validation-codex-1.md', 'ana-plan-validation-codex-raw-1.md', 'constructor-validation-1.md']));
    const by = (slug) => two.plans.find((p) => p.slug === slug).validation;
    assert.deepEqual(by('ana-plan'), { claude: 0, codex: 1, rounds: 1 });
    assert.deepEqual(by('ana-plan-validation'), { claude: 0, codex: 1, rounds: 1 });
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('plan-lanes ranks a lane by validation rounds, not by report files', () => {
  const c = bootstrapRepo();
  try {
    // both plans change the same three files (a hard overlap: more than 2), so they share one lane
    // and the batch takes one of them.
    // ana-plan: 3 rounds, Claude only (3 files). bea-plan: 2 rounds, both validators (4 files).
    const vdir = path.join(c.repo, '.plans/.validations');
    mkdirSync(vdir, { recursive: true });
    for (const slug of ['ana-plan', 'bea-plan'])
      writeFileSync(path.join(c.repo, '.plans', slug + '.md'),
        `# Plan: ${slug}\n\n## Steps\n\n1. Change \`src/shared-a.ts\`, \`src/shared-b.ts\` and \`src/shared-c.ts\`.\n`);
    for (const f of ['ana-plan-validation-claude-1.md', 'ana-plan-validation-claude-2.md', 'ana-plan-validation-claude-3.md',
      'bea-plan-validation-claude-1.md', 'bea-plan-validation-codex-1.md', 'bea-plan-validation-claude-2.md', 'bea-plan-validation-codex-2.md'])
      writeFileSync(path.join(vdir, f), '# report\n');
    const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'],
      { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const picked = out.recommendedBatch.map((p) => p.slug).filter((s) => s === 'ana-plan' || s === 'bea-plan');
    assert.deepEqual(picked, ['ana-plan'], 'more rounds wins, though bea-plan has more report files');
  } finally {
    rmSync(c.dir, { recursive: true, force: true });
  }
});

test('plan-lanes treats a soft folder entry as soft for every file under it', () => {
  const c = bootstrapRepo((p) => { p.layout.softFiles = [...(p.layout.softFiles || []), 'src/locales/']; return p; });
  try {
    // before the fix, a folder entry matched no file, so every translation file was hard
    for (const slug of ['ana-texts', 'bea-texts'])
      writeFileSync(path.join(c.repo, '.plans', slug + '.md'),
        `# Plan: ${slug}\n\n## Steps\n\n1. Change \`src/locales/en/a.json\`, \`src/locales/de/a.json\` and \`src/locales/sl/a.json\`.\n`);
    const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'],
      { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stderr);
    const ana = JSON.parse(r.stdout).plans.find((p) => p.slug === 'ana-texts');
    assert.equal(ana.hardFileCount, 0, 'files under a soft folder are not hard');
    assert.deepEqual(ana.softFiles, ['src/locales/de/a.json', 'src/locales/en/a.json', 'src/locales/sl/a.json']);
  } finally {
    rmSync(c.dir, { recursive: true, force: true });
  }
});

// This test reads the files of this repo, not of a rendered sample repo: the defect of #376 was a missing value here.
test("this repo's plan-lanes roots cover every app folder", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const line = readFileSync(path.join(root, '.claude/scripts/plan-lanes.mjs'), 'utf8').match(/^const FOOTPRINT_ROOTS = (.*);$/m);
  assert.ok(line, 'plan-lanes.mjs has a FOOTPRINT_ROOTS line');
  const roots = JSON.parse(line[1].replace(/'/g, '"'));
  const appFolders = [...new Set(execFileSync('git', ['ls-files', 'apps'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean).map((f) => f.split('/').slice(0, 2).join('/') + '/'))].sort();
  assert.ok(appFolders.length > 0, 'git ls-files apps finds the app folders');
  const missing = appFolders.filter((a) => !roots.some((r) => a.startsWith(r)));
  assert.deepEqual(missing, [], `app folders with no FOOTPRINT_ROOTS entry: ${missing.join(', ')}`);
  // the render rule of render.mjs: layout.folders (cleaned), then docs/, scripts/, .github/, with no duplicates
  const folders = JSON.parse(readFileSync(path.join(root, '.claude/bootstrap.json'), 'utf8')).layout.folders;
  const rendered = [...new Set([...folders.map((f) => f.path.replace(/^\.\//, '').replace(/\/?$/, '/')), 'docs/', 'scripts/', '.github/'])];
  assert.deepEqual(roots, rendered, 'FOOTPRINT_ROOTS equals the render of layout.folders in .claude/bootstrap.json');
});

test('plan-lanes counts new and tracked files under a layout folder as hard', () => {
  const withWorker = (p) => { p.layout.folders = [...p.layout.folders, { path: 'apps/test-worker/', what: 'Test worker' }]; return p; };
  const a = bootstrapRepo(withWorker);
  const b = bootstrapRepo();
  const plans = {
    'ana-worker-page': '# Plan: ana-worker-page\n\n## Affected files\n\n- `apps/test-worker/page.mjs` — new\n',
    'bea-worker-fix': '# Plan: bea-worker-fix\n\n## Affected files\n\n- `apps/test-worker/worker.mjs` — modified\n',
  };
  try {
    for (const c of [a, b]) {
      mkdirSync(path.join(c.repo, 'apps/test-worker'), { recursive: true });
      writeFileSync(path.join(c.repo, 'apps/test-worker/worker.mjs'), '// worker\n');
      const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...args], { cwd: c.repo });
      git('add', 'apps/test-worker/worker.mjs');
      git('commit', '-q', '-m', 'worker');
      writePlans(c.repo, plans);
    }
    const out = runLanes(a);
    for (const slug of ['ana-worker-page', 'bea-worker-fix'])
      assert.ok(!out.excluded.some((x) => x.slug === slug), `${slug} is placed: ${JSON.stringify(out.excluded)}`);
    const ana = planOf(out, 'ana-worker-page');
    assert.deepEqual(ana.hardFiles, ['apps/test-worker/page.mjs']);
    assert.equal(ana.hardFileCount, 1);
    assert.deepEqual(ana.unresolvedNames, []);
    assert.deepEqual(planOf(out, 'bea-worker-fix').hardFiles, ['apps/test-worker/worker.mjs']);

    // no layout entry for the folder: the defect shape of #376
    const ex = runLanes(b).excluded.find((x) => x.slug === 'ana-worker-page');
    assert.ok(ex, 'ana-worker-page is excluded without the layout folder');
    assert.deepEqual(ex.unresolvedNames, ['apps/test-worker/page.mjs']);
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});
