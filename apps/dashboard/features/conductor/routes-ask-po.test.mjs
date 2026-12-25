import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { askPoRoutes, ASK_PO_NEEDS, poTitle, poBody } from './ask-po.mjs';
import { parsePoQuestion } from './conductor.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const loadJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
const fakeCtx = () => {
  const dir = temp();
  const ctx = Object.fromEntries(ASK_PO_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  return Object.assign(ctx, { dir, conductorNow: () => ({ ownsConductors: () => true, NOT_OWNER: 'not the owner' }), safeName: (s) => /^[a-z0-9-]+$/.test(s) });
};

const SRC = readFileSync(new URL('./ask-po.mjs', import.meta.url), 'utf8');
test('ASK_PO_NEEDS covers every context read and reports a missing key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, ASK_PO_NEEDS, 'ask-po'), []);
  for (const key of ASK_PO_NEEDS) {
    const copy = { ...ctx }; delete copy[key];
    assert.deepEqual(contextProblems(copy, ASK_PO_NEEDS, 'ask-po'), ['ask-po needs ' + key]);
  }
  const destructured = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  const direct = [...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...direct])].filter((k) => !ASK_PO_NEEDS.includes(k)), []);
  // the keys of dash resume (plan 4c-3): each one is read, and none is listed but unused
  for (const k of ['launchNow', 'questionsFor', 'loadMeta', 'worktreeOf', 'ledgerNow', 'chats', 'parkedWorking', 'PR_UPDATE_BUSY', 'sprintsNow']) {
    assert.ok(ASK_PO_NEEDS.includes(k) && destructured.includes(k), k);
  }
  assert.deepEqual(ASK_PO_NEEDS.filter((k) => !destructured.includes(k) && !direct.includes(k)), []);
});

test('poBody of a run question: the id <slug>-run-q<n> and the run line (plan 4c-3 D4)', () => {
  const b = poBody('s1', parsePoQuestion(Q1), true);
  assert.ok(b.includes('This question blocks the run of plan s1 until you answer. Reply with 1A or 1B'), b);
  assert.ok(b.endsWith('\n<!-- po-q id=s1-run-q1 plan=s1 kind=blocking -->'), b);
});
test('ask-po route rows: POST /api/conductor/ask-po and POST /api/conductor/resume (plan 4c-3)', () => {
  const { routes } = askPoRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['POST /api/conductor/ask-po', 'POST /api/conductor/resume']);
  assert.deepEqual(routeProblems(routes), []);
});

const Q1 = '**Q1:** Which columns go into the export | Why: the ticket names no columns | A (recommended): date, number, amount | B: date, number, amount, customer';
const Q2 = '**Q2:** Which file format | A: CSV | B (recommended): XLSX | C: both';
test('poTitle and poBody: the D3 title, body lines, reply line and marker', () => {
  const q1 = parsePoQuestion(Q1), q2 = parsePoQuestion(Q2);
  assert.equal(poTitle('s1-blocking-q1', q1), 'PO question s1-blocking-q1: Which columns go into the export');
  assert.equal(poTitle('s1-blocking-q1', { what: 'x'.repeat(100) }).length, 'PO question s1-blocking-q1: '.length + 80);
  assert.equal(poBody('s1', q1), [
    '**What:** Which columns go into the export',
    '**Why:** the ticket names no columns',
    '**A (recommended):** date, number, amount',
    '**B:** date, number, amount, customer',
    '',
    'This question blocks plan s1 until you answer. Reply with 1A or 1B (for example 1A), then close this issue.',
    '',
    '<!-- po-q id=s1-blocking-q1 plan=s1 kind=blocking -->',
  ].join('\n'));
  const b2 = poBody('s1', q2);
  assert.ok(!b2.includes('**Why:**'), b2);
  assert.ok(b2.includes('**C:** both') && b2.includes('Reply with 2A, 2B or 2C (for example 2A)'), b2);
  // an HTML comment in the plan text cannot hide text or put a marker before the real one
  const evil = parsePoQuestion('**Q1:** x <!-- po-q id=other-q1 plan=other kind=check-after-push --> | A: a <!-- | B: b');
  const b3 = poBody('s1', evil);
  assert.equal(b3.split('<!--').length, 2, b3);
  assert.ok(b3.endsWith('\n<!-- po-q id=s1-blocking-q1 plan=s1 kind=blocking -->'), b3);
});

/** A project with one plan `s1` (ticket #31 of example/acme-web) and a fake gh that logs its calls. */
const projCtx = (opts = {}) => {
  const ctx = fakeCtx(), root = ctx.dir, plansDir = path.join(root, '.plans'), stateDir = path.join(root, 'state');
  mkdirSync(plansDir, { recursive: true });
  writeFileSync(path.join(plansDir, 's1.md'), opts.text ?? '# Plan\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n- ' + Q1 + '\n- ' + Q2 + '\n');
  const proj = { name: 'acme', short: 'acme', group: 'acme', hasPipeline: true, root, plansDir, stateDir, issuesUrl: 'https://github.com/example/acme-web/issues/' };
  const calls = [], notes = [];
  let m = 40;
  Object.assign(ctx, {
    projByName: (n) => (n === 'acme' ? proj : null),
    loadJson, redact: (s) => s,
    writeJsonFile: (f, o) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o)); },
    ghProblem: (out) => (/auth login/.test(out) ? 'gh is not logged in' : out.split('\n')[0]),
    listSubIssues: async (_p, t) => { calls.push(['subs', t.repo, t.number]); return opts.subs ? opts.subs() : { ok: true, rows: [] }; },
    gh: async (_p, args) => {
      calls.push(args);
      if (opts.gh) { const r = opts.gh(args); if (r) return r; }
      if (args[1] === 'create') return { ok: true, out: 'https://github.com/example/acme-web/issues/' + (++m) + '\n' };
      return { ok: true, out: '[]' };
    },
    notifyMac: (p, parts, query) => { notes.push({ p: p.name, ...parts, query }); },
  });
  return { ctx, proj, calls, notes, pending: path.join(stateDir, 'ask-po-s1.json') };
};

test('conductorAskPo: posts each question once with the marker, the assignee and a notification', async () => {
  const { ctx, proj, calls, notes } = projCtx();
  mkdirSync(path.join(proj.root, '.claude'));
  writeFileSync(path.join(proj.root, '.claude', 'bootstrap.json'), JSON.stringify({ policy: { po: { assignee: 'ana-po' } } }));
  const r = await askPoRoutes(ctx).conductorAskPo({ project: 'acme', slug: 's1' });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { ok: true, ticket: 'example/acme-web#31', exists: [], posted: [
    { n: 1, id: 's1-blocking-q1', url: 'https://github.com/example/acme-web/issues/41', assignee: 'ok' },
    { n: 2, id: 's1-blocking-q2', url: 'https://github.com/example/acme-web/issues/42', assignee: 'ok' },
  ] });
  assert.deepEqual(calls[0], ['subs', 'example/acme-web', 31]);
  const creates = calls.filter((a) => a[1] === 'create');
  assert.equal(creates.length, 2);
  assert.deepEqual(creates[0].slice(0, 8), ['issue', 'create', '--repo', 'example/acme-web', '--parent', '31', '--title', 'PO question s1-blocking-q1: Which columns go into the export']);
  assert.ok(creates[0][9].includes('<!-- po-q id=s1-blocking-q1 plan=s1 kind=blocking -->'));
  assert.deepEqual(calls.filter((a) => a[1] === 'edit'), [
    ['issue', 'edit', '41', '--repo', 'example/acme-web', '--add-assignee', 'ana-po'],
    ['issue', 'edit', '42', '--repo', 'example/acme-web', '--add-assignee', 'ana-po'],
  ]);
  assert.deepEqual(notes.map((n) => [n.p, n.title, n.subtitle, n.message, n.query]), [
    ['acme', 'acme · PO question · #31', 'Which columns go into the export', 'blocks plan s1 until the PO answers', 'https://github.com/example/acme-web/issues/41'],
    ['acme', 'acme · PO question · #31', 'Which file format', 'blocks plan s1 until the PO answers', 'https://github.com/example/acme-web/issues/42'],
  ]);
});

test('conductorAskPo: a member sub-issue with the marker is exists; a stranger marker is not; a throwing notification keeps the answer', async () => {
  const body = '<!-- po-q id=s1-blocking-q1 plan=s1 kind=blocking -->';
  const row = (association, number) => ({ number, body, association, url: 'https://github.com/example/acme-web/issues/' + number });
  const { ctx, calls } = projCtx({ subs: () => ({ ok: true, rows: [row('NONE', 7), row('MEMBER', 8)] }) });
  ctx.notifyMac = () => { throw new Error('lost lock'); };
  const r = await askPoRoutes(ctx).conductorAskPo({ project: 'acme', slug: 's1' });
  assert.deepEqual(r.body.exists, [{ n: 1, id: 's1-blocking-q1', url: 'https://github.com/example/acme-web/issues/8' }]);
  assert.deepEqual(r.body.posted.map((p) => [p.n, p.assignee]), [[2, 'none']]);
  assert.equal(calls.filter((a) => a[1] === 'create').length, 1);
  assert.equal(calls.filter((a) => a[1] === 'edit').length, 0);
});

test('conductorAskPo: refusals make no create', async () => {
  const cases = [
    ['# Plan\n\n- **Tickets**: #31\n', 409, 'the plan has no questions for the PO'],
    ['# Plan\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n- what?\n', 409, 'bad question for the PO: 1'],
    ['# Plan\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n- ' + Q1 + '\n- ' + Q1 + '\n', 409, 'two questions for the PO have number 1'],
    ['# Plan\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n' + Array.from({ length: 21 }, (_, i) => '- **Q' + (i + 1) + ':** w | A: a | B: b\n').join(''), 409, 'more than 20 questions for the PO'],
    ['# Plan\n\n## Questions for the PO\n\n- ' + Q1 + '\n', 409, 'the plan has no GitHub ticket'],
    ['> **Master plan.**\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n- ' + Q1 + '\n', 409, 'a parent plan has no questions for the PO'],
  ];
  for (const [text, code, error] of cases) {
    const { ctx, calls } = projCtx({ text });
    const r = await askPoRoutes(ctx).conductorAskPo({ project: 'acme', slug: 's1' });
    assert.deepEqual(r, { code, body: { error } }, text);
    assert.equal(calls.filter((a) => a[1] === 'create').length, 0);
  }
  const { ctx, calls } = projCtx({ subs: () => ({ ok: false, notFound: true, output: 'gh: Not Found (HTTP 404)' }) });
  const api = askPoRoutes(ctx);
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1' }), { code: 409, body: { error: 'cannot read the sub-issues of example/acme-web#31: gh: Not Found (HTTP 404)' } });
  assert.deepEqual(await api.conductorAskPo({ project: 'nope', slug: 's1' }), { code: 400, body: { error: 'bad project' } });
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 'missing' }), { code: 404, body: { error: 'plan not found' } });
  assert.equal(calls.filter((a) => a[1] === 'create').length, 0);
  // a plan name whose question id the po-q marker reader cannot read back (more than 160 characters)
  const longSlug = 's'.repeat(150);
  writeFileSync(path.join(ctx.dir, '.plans', longSlug + '.md'), '# Plan\n\n- **Tickets**: #31\n\n## Questions for the PO\n\n- ' + Q1 + '\n');
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: longSlug }), { code: 409, body: { error: 'the plan name is too long for a PO question id' } });
  assert.equal(calls.filter((a) => a[1] === 'create').length, 0);
  ctx.conductorNow =() => ({ ownsConductors: () => false, NOT_OWNER: 'not the owner' });
  assert.deepEqual(await askPoRoutes(ctx).conductorAskPo({ project: 'acme', slug: 's1' }), { code: 200, body: { ok: false, output: 'not the owner' } });
});

test('conductorAskPo: a failed create keeps its record; the next call stops until --forget', async () => {
  let failQ2 = true;
  const { ctx, calls, pending } = projCtx({ gh: (a) => (a[1] === 'create' && failQ2 && a[7].includes('-q2:') ? { ok: false, output: 'HTTP 502: Bad Gateway' } : null) });
  const api = askPoRoutes(ctx);
  const r1 = await api.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.equal(r1.body.ok, false);
  assert.equal(r1.body.output, 'q2: the create failed: HTTP 502: Bad Gateway\nposted: q1 https://github.com/example/acme-web/issues/41');
  const rec = JSON.parse(readFileSync(pending, 'utf8'));
  assert.equal(rec['s1-blocking-q1'].url, 'https://github.com/example/acme-web/issues/41');
  assert.equal(rec['s1-blocking-q2'].url, undefined);
  assert.equal(rec['s1-blocking-q2'].ticket, 'example/acme-web#31');
  // q1 has a url but no sub-issue: the not-linked stop, no create
  const before = calls.filter((a) => a[1] === 'create').length;
  const r2 = await api.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.match(r2.body.output, /^q1: https:\/\/github\.com\/example\/acme-web\/issues\/41 is not a sub-issue of example\/acme-web#31: link it to the ticket, or delete it and run dash ask-po acme s1 --forget q1$/);
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1', forget: 1 }), { code: 200, body: { ok: true, forgot: 's1-blocking-q1' } });
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1', forget: 1 }), { code: 409, body: { error: 'no pending record for q1' } });
  // q1 posts again; q2 has a record with no url and no search hit: the result is not known
  const r3 = await api.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.match(r3.body.output, /^q2: the create result is not known: look for an issue titled PO question s1-blocking-q2 on example\/acme-web; link it, or when there is none run dash ask-po acme s1 --forget q2\nposted: q1 /);
  assert.ok(calls.some((a) => a[1] === 'list' && a.includes('s1-blocking-q2 in:title')));
  assert.equal(calls.filter((a) => a[1] === 'create').length, before + 1);
  // a search hit gives the not-linked stop with its url
  ctx.gh = async (_p, a) => { calls.push(a); return a[1] === 'list' ? { ok: true, out: JSON.stringify([{ number: 50, title: 'PO question s1-blocking-q2: Which file format', url: 'https://github.com/example/acme-web/issues/50' }]) } : { ok: true, out: 'https://github.com/example/acme-web/issues/60\n' }; };
  ctx.listSubIssues = async () => ({ ok: true, rows: [{ number: 41, body: '<!-- po-q id=s1-blocking-q1 plan=s1 kind=blocking -->', association: 'OWNER', url: 'https://github.com/example/acme-web/issues/41' }] });
  const api2 = askPoRoutes(ctx);
  const r4 = await api2.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.match(r4.body.output, /^q2: https:\/\/github\.com\/example\/acme-web\/issues\/50 is not a sub-issue/);
  assert.equal(JSON.parse(readFileSync(pending, 'utf8'))['s1-blocking-q1'], undefined, 'the exists hit removes the q1 record');
  failQ2 = false;
});

test('conductorAskPo: a bad pending file and the no-request failures', async () => {
  const { ctx, pending } = projCtx();
  mkdirSync(path.dirname(pending), { recursive: true });
  writeFileSync(pending, 'not json');
  const api = askPoRoutes(ctx);
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1' }), { code: 409, body: { error: 'the ask-po state file of s1 is bad: ' + pending } });
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1', forget: 1 }), { code: 409, body: { error: 'the ask-po state file of s1 is bad: ' + pending } });
  assert.deepEqual(await api.conductorAskPo({ project: 'acme', slug: 's1', forget: 0 }), { code: 400, body: { error: 'bad forget' } });
  for (const [output, want] of [['unknown flag: --parent', { code: 409, body: { error: 'gh is too old for sub-issues: update gh' } }], ['To get started with GitHub CLI, please run:  gh auth login', null]]) {
    const p = projCtx({ gh: (a) => (a[1] === 'create' ? { ok: false, output } : null) });
    const r = await askPoRoutes(p.ctx).conductorAskPo({ project: 'acme', slug: 's1' });
    if (want) assert.deepEqual(r, want);
    else assert.deepEqual(r.body.output, 'q1: gh is not logged in');
    assert.deepEqual(JSON.parse(readFileSync(p.pending, 'utf8')), {}, 'no pending record is left');
  }
  assert.ok(existsSync(pending));
});

test('conductorAskPo: two calls for the same plan at once: one posts, the other is busy', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { ctx, calls } = projCtx({ subs: async () => { await gate; return { ok: true, rows: [] }; } });
  const api = askPoRoutes(ctx);
  const a = api.conductorAskPo({ project: 'acme', slug: 's1' });
  const b = await api.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.deepEqual(b, { code: 200, body: { ok: false, output: 'an ask-po call of s1 runs now: try again' } });
  release();
  assert.equal((await a).body.ok, true);
  assert.equal(calls.filter((x) => x[1] === 'create').length, 2);
});

const RUN_PLAN = '# Plan\n\n- **Tickets**: #31\n\n## Decisions taken for the owner\n\n- D1 one\n\n## Goal\n\nDo it.\n';
const ANSWER_URL = 'https://github.com/example/acme-web/issues/41#issuecomment-1';
/**
 * A project whose plan s1 has a run that stopped with NEEDS DECISION and the PO question Q1 (plan 4c-3), a worktree
 * plan, an answered s1-run-q1 in the question cache, and a fake resumeRun() that calls `before` as the real one does.
 * `opts.resumeRun(before)` replaces the fake; `opts.mergeWait` is the saved merge hold reason.
 */
const runCtx = (opts = {}) => {
  const p = projCtx({ ...opts, text: RUN_PLAN });
  const { ctx, proj } = p;
  proj.autoRunsDir = path.join(proj.root, 'auto-runs');
  mkdirSync(proj.autoRunsDir, { recursive: true });
  writeFileSync(path.join(proj.autoRunsDir, 's1.md'), '# Run\n\n## Status: NEEDS DECISION — 1 questions\n\n## Questions for the PO\n\n- ' + Q1 + '\n');
  const wtPlan = path.join(proj.root, 'wt', 's1', '.plans', 's1.md');
  mkdirSync(path.dirname(wtPlan), { recursive: true });
  writeFileSync(wtPlan, RUN_PLAN);
  const meta = {}, resumes = [];
  const fakeResume = async (_proj, slug, _mode, before) => { const stop = before(); if (stop) return { busy: 'stop', output: stop }; resumes.push(slug); return { ok: true }; };
  Object.assign(ctx, {
    conductorNow: () => ({ ownsConductors: () => true, NOT_OWNER: 'not the owner', sprintBaseHold: () => null }),
    worktreeOf: (_p, slug) => path.join(proj.root, 'wt', slug),
    chats: new Map(), parkedWorking: () => false,
    loadMeta: () => meta,
    launchNow: () => ({ quotaHoldNow: () => null, RESUME_BUSY: { resume: 'a resume of this plan runs now', live: 'the run is live' },
      resumeRun: opts.resumeRun ? (pr, s, m, b) => opts.resumeRun(b, () => fakeResume(pr, s, m, b)) : fakeResume }),
    sprintsNow: () => ({ mergeWait: (project, slug) => (project === 'acme' && slug === 's1' ? opts.mergeWait ?? null : null) }),
    questionsFor: () => ({ items: [{ id: 's1-run-q1', state: 'answered', answer: { choice: 'A', url: ANSWER_URL } }] }),
    ledgerNow: () => ({ loadQuestionSettings: () => ({ trustedLogins: [] }) }),
    PR_UPDATE_BUSY: { ok: false, output: 'a PR update runs now' },
    listPlans: async () => [{ slug: 's1', run: null }], queueOn: () => true,
  });
  return { ...p, meta, resumes, wtPlan, wtText: () => readFileSync(wtPlan, 'utf8') };
};

test('conductorResume: the control writes the answer line and resumes once', async () => {
  const { ctx, resumes, wtText } = runCtx();
  assert.deepEqual(await askPoRoutes(ctx).conductorResume({ project: 'acme', slug: 's1' }), { code: 200, body: { ok: true, slug: 's1', written: 1 } });
  assert.deepEqual(resumes, ['s1']);
  assert.ok(wtText().includes('- **PO (' + ANSWER_URL + '):** s1-run-q1 (Q1: Which columns go into the export): A — date, number, amount. Decided by the owner.'), wtText());
});

test('conductorResume: a saved merge wait refuses with its reason; nothing is written or started (B5)', async () => {
  const why = 'waits for the merge of origin/main into sprint/demo';
  const { ctx, resumes, wtText } = runCtx({ mergeWait: why });
  assert.deepEqual(await askPoRoutes(ctx).conductorResume({ project: 'acme', slug: 's1' }), { code: 409, body: { error: why } });
  assert.deepEqual(resumes, []);
  assert.equal(wtText(), RUN_PLAN);
});

test('conductorResume: the owner presses Hold while resumeRun() waits: before() stops it with held by you, no write, no launch (B4)', async () => {
  let meta;
  const r = runCtx({ resumeRun: async (before, real) => { meta.s1 = { hold: true }; return real(); } });
  meta = r.meta;
  assert.deepEqual(await askPoRoutes(r.ctx).conductorResume({ project: 'acme', slug: 's1' }), { code: 200, body: { ok: false, output: 'held by you' } });
  assert.deepEqual(r.resumes, []);
  assert.equal(r.wtText(), RUN_PLAN);
});

test('conductorAskPo: a run sub-issue that is there already is exists, not created again (B19)', async () => {
  const row = { number: 45, body: '<!-- po-q id=s1-run-q1 plan=s1 kind=blocking -->', association: 'MEMBER', url: 'https://github.com/example/acme-web/issues/45' };
  const { ctx, calls } = runCtx({ subs: () => ({ ok: true, rows: [row] }) });
  const r = await askPoRoutes(ctx).conductorAskPo({ project: 'acme', slug: 's1' });
  assert.deepEqual(r, { code: 200, body: { ok: true, ticket: 'example/acme-web#31', posted: [], exists: [{ n: 1, id: 's1-run-q1', url: 'https://github.com/example/acme-web/issues/45' }], open: 1, ownerQuestions: 0 } });
  assert.equal(calls.filter((a) => a[1] === 'create').length, 0);
});

test('ask-po and resume of one plan share one busy set (B21)', async () => {
  const BUSY = { code: 200, body: { ok: false, output: 'an ask-po call of s1 runs now: try again' } };
  // ask-po waits in its sub-issue read: a resume of the same plan is busy, and starts nothing
  let release;
  const gate = new Promise((res) => { release = res; });
  const a = runCtx({ subs: async () => { await gate; return { ok: true, rows: [] }; } });
  const api = askPoRoutes(a.ctx);
  const ask = api.conductorAskPo({ project: 'acme', slug: 's1' });
  assert.deepEqual(await api.conductorResume({ project: 'acme', slug: 's1' }), BUSY);
  assert.deepEqual(a.resumes, []);
  release();
  assert.equal((await ask).body.ok, true);
  // a resume waits in resumeRun(): an ask-po call of the same plan is busy, and creates nothing
  let release2;
  const gate2 = new Promise((res) => { release2 = res; });
  const b = runCtx({ resumeRun: async (before, real) => { await gate2; return real(); } });
  const api2 = askPoRoutes(b.ctx);
  const res = api2.conductorResume({ project: 'acme', slug: 's1' });
  assert.deepEqual(await api2.conductorAskPo({ project: 'acme', slug: 's1' }), BUSY);
  assert.equal(b.calls.filter((x) => x[1] === 'create').length, 0);
  release2();
  assert.deepEqual(await res, { code: 200, body: { ok: true, slug: 's1', written: 1 } });
});
