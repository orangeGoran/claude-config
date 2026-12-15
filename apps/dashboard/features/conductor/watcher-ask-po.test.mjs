// dash ask-po and the watcher hold of a plan that waits for the PO (plan 4c-2: .plans/20261212-224014-po-blocking-questions.md).
import { test } from 'node:test';
import { assert, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, path, git, tmp, extraServers, envFor, startServer, stop, ticks, settle, quiet,
  register, unregister, ghData, ago, prRow, setPrs, makeRepo, argsOf, report, stateDir, watchJson, seen, notes, ghCalls, dashRun, freePort, home, port } from '../watcher/watcher-helpers.mjs';
import { parseMarker } from '../checklist/questions.mjs';

// the fake gh calls that FAKE_GH does not know: `issue create`, `issue edit` and `issue list`, one JSON line each in
// extra-calls.jsonl (a body has many lines, so calls.log cannot hold it). A file of the repo's gh folder steers it:
//   fail-create-q<n>  the create of question n fails with the file's text
//   delay-create      the create answers after that many milliseconds
//   fail-edit         the assignee edit fails
//   search.json       the answer of the search (default: [])
const EXTRA_GH = `const fs = require('fs'), path = require('path');
module.exports = ({ a, f, read, fail }) => {
  if (a[0] !== 'issue' || !['create', 'edit', 'list'].includes(a[1])) { process.stdout.write('{}'); return; }
  fs.appendFileSync(f('extra-calls.jsonl'), JSON.stringify(a) + '\\n');
  if (a[1] === 'create') {
    const m = String(a[a.indexOf('--title') + 1]).match(/-blocking-q(\\d+):/);
    if (m && fs.existsSync(f('fail-create-q' + m[1]))) fail('fail-create-q' + m[1]);
    if (fs.existsSync(f('delay-create'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, +read('delay-create', '0'));
    const n = +read('next-sub', '100');
    fs.writeFileSync(f('next-sub'), String(n + 1));
    process.stdout.write('https://github.com/example/' + path.basename(path.dirname(f('x'))) + '/issues/' + n + '\\n');
  } else if (a[1] === 'edit') {
    if (fs.existsSync(f('fail-edit'))) fail('fail-edit');
  } else process.stdout.write(read('search.json', '[]'));
};
`;
const Q = (n, what = 'Default sort of list ' + n) => '- **Q' + n + ':** ' + what + ' | Why: the ticket does not say | A (recommended): by date | B: by amount';
const Q3 = '- **Q1:** Which export format? | A (recommended): CSV | B: JSON | C: XLSX';
/** A plan text with the Tickets line `tickets` (none when empty) and the bullets `qs` under ## Questions for the PO. */
const poPlan = (qs, { tickets = '#31', waits = '', head = '' } = {}) => '# Plan: po\n\n' + head + '- **Base**: main\n' + (tickets ? '- **Tickets**: ' + tickets + '\n' : '')
  + (waits ? '- **Waits for**: ' + waits + '\n' : '') + '\n## Decisions taken for the owner\n\n- D1 one\n\n'
  + (qs.length ? '## Questions for the PO\n\n' + qs.join('\n') + '\n\n' : '') + '## Goal\n\nDo it.\n';
/**
 * A pipeline repo of group `<name>g` whose bare origin lives at `<tmp>/gh/github.com/example/<name>.git`: the server
 * reads `example/<name>` as its GitHub repo (issuesUrlFor()), and a push or a fetch stays on the disk.
 */
const poRepo = (name, plans, { bootstrap = null } = {}) => {
  const root = makeRepo(name, { plans });
  const origin = path.join(tmp, 'gh', 'github.com', 'example', name + '.git');
  mkdirSync(path.dirname(origin), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'config', 'user.name', 'Ana Example');
  git(root, 'config', 'user.email', 'ana@example.test');
  if (bootstrap) writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(bootstrap));
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  git(root, 'push', '-q', '-u', 'origin', 'main');
  setPrs(name, []);
  writeFileSync(path.join(ghData(name), 'extra-gh.cjs'), EXTRA_GH);
  register([{ name, root, group: name + 'g' }]);
  const d = ghData(name);
  return {
    root,
    gh: (file, text = '') => writeFileSync(path.join(d, file), text),
    ungh: (file) => rmSync(path.join(d, file), { force: true }),
    calls: () => (existsSync(path.join(d, 'extra-calls.jsonl')) ? readFileSync(path.join(d, 'extra-calls.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
    creates: function () { return this.calls().filter((a) => a[1] === 'create'); },
    pending: (slug) => JSON.parse(readFileSync(path.join(stateDir(name), 'ask-po-' + slug + '.json'), 'utf8')),
    pendingPath: (slug) => path.join(stateDir(name), 'ask-po-' + slug + '.json'),
    // a member sub-issue of #31 whose body has the marker of question `n` of plan `slug`
    sub: (slug, ns) => writeFileSync(path.join(d, 'subs-31.json'), JSON.stringify(ns.map((n) => ({
      number: 100 + n, repo: 'example/' + name, body: 'x\n<!-- po-q id=' + slug + '-blocking-q' + n + ' plan=' + slug + ' kind=blocking -->', user: 'pq-bot',
      association: 'MEMBER', createdAt: ago(60000), updatedAt: ago(60000), state: 'open', comments: 0, url: 'https://github.com/example/' + name + '/issues/' + (100 + n) })))),
    edit: (slug, text) => writeFileSync(path.join(root, '.plans', slug + '.md'), text),
    push: (...slugs) => { git(root, 'add', ...slugs.map((s) => '.plans/' + s + '.md')); git(root, 'commit', '-qm', 'plans'); git(root, 'push', '-q'); },
  };
};
const askPo = async (project, slug, extra = {}, { p = port, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${p}/api/conductor/ask-po`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ project, slug, ...extra }) });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch { body = t; }
  return { status: r.status, body };
};
const flag = (a, f) => a[a.indexOf(f) + 1];
const poNotes = (name) => notes().filter((l) => l.includes(name + ' · PO question · #31'));

test('dash ask-po: posts each question as a sub-issue of the ticket with the marker, the PO as assignee and a notification; never twice', async () => {
  const name = 'apo1';
  const r = poRepo(name, { plan: poPlan([Q(1), Q(2)]) }, { bootstrap: { policy: { po: { assignee: 'ana-po' } } } });
  try {
    await seen(name);
    const d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'posted: q1 https://github.com/example/' + name + '/issues/100\nposted: q2 https://github.com/example/' + name + '/issues/101\n');
    const log = ghCalls(name).split('\n');
    const subRead = log.findIndex((l) => l.includes('repos/example/' + name + '/issues/31/sub_issues'));
    assert.ok(subRead >= 0, 'a sub-issue read of #31');
    const creates = r.creates();
    assert.equal(creates.length, 2);
    for (const [i, a] of creates.entries()) {
      const n = i + 1;
      assert.deepEqual([flag(a, '--repo'), flag(a, '--parent')], ['example/' + name, '31']);
      assert.equal(flag(a, '--title'), 'PO question plan-blocking-q' + n + ': Default sort of list ' + n);
      const body = flag(a, '--body');
      assert.match(body, new RegExp('^\\*\\*What:\\*\\* Default sort of list ' + n + '\\n\\*\\*Why:\\*\\* the ticket does not say\\n\\*\\*A \\(recommended\\):\\*\\* by date\\n\\*\\*B:\\*\\* by amount\\n'));
      assert.ok(body.includes('This question blocks plan plan until you answer. Reply with ' + n + 'A or ' + n + 'B (for example ' + n + 'A), then close this issue.'));
      assert.ok(body.endsWith('<!-- po-q id=plan-blocking-q' + n + ' plan=plan kind=blocking -->'));
      const mk = parseMarker(body);
      assert.deepEqual([mk?.id, mk?.plan, mk?.kind], ['plan-blocking-q' + n, 'plan', 'blocking']);
    }
    assert.deepEqual(r.calls().filter((a) => a[1] === 'edit').map((a) => [a[2], flag(a, '--repo'), flag(a, '--add-assignee')]),
      [['100', 'example/' + name, 'ana-po'], ['101', 'example/' + name, 'ana-po']]);
    await settle(() => poNotes(name).length === 2, 'two notifications');
    // the notifier runs in the background: the two lines can come in any order
    for (const n of [100, 101]) assert.ok(poNotes(name).some((l) => l.includes('-message blocks plan plan until the PO answers -open https://github.com/example/' + name + '/issues/' + n)), poNotes(name).join('\n'));
    // Q1 is a member sub-issue now; Q2 has a record with its url and no sub-issue: the second call posts nothing
    r.sub('plan', [1, 2]);
    const again = await askPo(name, 'plan');
    assert.equal(again.status, 200);
    assert.deepEqual(again.body, { ok: true, ticket: 'example/' + name + '#31', posted: [],
      exists: [{ n: 1, id: 'plan-blocking-q1', url: 'https://github.com/example/' + name + '/issues/101' }, { n: 2, id: 'plan-blocking-q2', url: 'https://github.com/example/' + name + '/issues/102' }] });
    assert.deepEqual(r.pending('plan'), {}, 'a found sub-issue removes its record');
    assert.equal(r.creates().length, 2, 'no create');
  } finally { unregister([name]); }
});

test('dash ask-po: a question that exists is skipped; no assignee; a failed edit; three options', async () => {
  const name = 'apo2';
  const r = poRepo(name, { plan: poPlan([Q(1), Q(2)]), three: poPlan([Q3]) });
  try {
    await seen(name);
    r.sub('plan', [1]);
    let d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'exists: q1 https://github.com/example/' + name + '/issues/101\nposted: q2 https://github.com/example/' + name + '/issues/100\n');
    assert.equal(r.creates().length, 1, 'one create');
    assert.equal(r.calls().filter((a) => a[1] === 'edit').length, 0, 'no bootstrap.json: no assignee edit');
    await settle(() => poNotes(name).length === 1, 'one notification');
    // a PO login, but the edit fails
    writeFileSync(path.join(r.root, '.claude', 'bootstrap.json'), JSON.stringify({ policy: { po: { assignee: 'ana-po' } } }));
    r.gh('fail-edit', 'HTTP 422');
    d = dashRun('ask-po', name, 'three');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'posted: q1 https://github.com/example/' + name + '/issues/101 (assignee failed)\n');
    const body = flag(r.creates()[1], '--body');
    assert.ok(body.includes('**C:** XLSX'), body);
    assert.ok(body.includes('Reply with 1A, 1B or 1C (for example 1A)'), body);
  } finally { unregister([name]); }
});

test('dash ask-po: the refusals make no create call', async () => {
  const name = 'apo3';
  const r = poRepo(name, {
    none: poPlan([]), bad: poPlan(['- **Q1:** no options']), twice: poPlan([Q(1), Q(1, 'again')]),
    many: poPlan(Array.from({ length: 21 }, (_, i) => Q(i + 1))), noticket: poPlan([Q(1)], { tickets: '' }), ok: poPlan([Q(1)]),
    parent: poPlan([Q(1)], { head: '> **Master plan.** No steps.\n\n' }),
  });
  try {
    await seen(name);
    const want = [
      ['none', 409, 'the plan has no questions for the PO'],
      ['bad', 409, 'bad question for the PO: 1'],
      ['twice', 409, 'two questions for the PO have number 1'],
      ['many', 409, 'more than 20 questions for the PO'],
      ['noticket', 409, 'the plan has no GitHub ticket'],
      ['parent', 409, 'a parent plan has no questions for the PO'],
      ['nope', 404, 'plan not found'],
    ];
    for (const [slug, status, error] of want) assert.deepEqual(await askPo(name, slug), { status, body: { error } }, slug);
    assert.deepEqual(await askPo('nobody', 'ok'), { status: 400, body: { error: 'bad project' } });
    r.gh('fail-subs-31', 'HTTP 502: Bad Gateway');
    assert.deepEqual(await askPo(name, 'ok'), { status: 409, body: { error: 'cannot read the sub-issues of example/' + name + '#31: HTTP 502: Bad Gateway' } });
    r.ungh('fail-subs-31');
    const d = dashRun('ask-po', name, 'none');
    assert.equal(d.code, 1);
    assert.equal(d.stderr, 'dash: 409 the plan has no questions for the PO\n');
    assert.equal((await askPo(name, 'ok', {}, { headers: { Origin: 'https://evil.example' } })).status, 403);
    // a second dashboard with the same HOME does not own the conductors
    const p2 = await freePort(), q2 = await freePort();
    const second = await startServer(envFor(home, p2, q2));
    extraServers.push(second);
    try {
      assert.deepEqual(await askPo(name, 'ok', {}, { p: p2 }), { status: 200, body: { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' } });
    } finally { await stop(second); }
    assert.deepEqual(r.creates(), [], 'no create call');
  } finally { unregister([name]); }
});

test('dash ask-po: two calls for one plan at once post once; two plans at once each keep their own records', async () => {
  const name = 'apo4';
  const r = poRepo(name, { a: poPlan([Q(1)]), b: poPlan([Q(1)]) });
  try {
    await seen(name);
    r.gh('delay-create', '1000');
    const both = await Promise.all([askPo(name, 'a'), askPo(name, 'a')]);
    assert.deepEqual(both.map((x) => x.body.ok).sort(), [false, true], JSON.stringify(both));
    assert.equal(both.find((x) => !x.body.ok).body.output, 'an ask-po call of a runs now: try again');
    assert.equal(r.creates().length, 1);
    r.ungh('delay-create');
    rmSync(r.pendingPath('a'));
    r.gh('subs-31.json', '[]');
    const two = await Promise.all([askPo(name, 'a'), askPo(name, 'b')]);
    assert.deepEqual(two.map((x) => x.body.ok), [true, true], JSON.stringify(two));
    assert.deepEqual(Object.keys(r.pending('a')), ['a-blocking-q1']);
    assert.deepEqual(Object.keys(r.pending('b')), ['b-blocking-q1']);
  } finally { unregister([name]); }
});

test('dash ask-po: a failed create stops; the result is not known until --forget; a created issue that is not linked stops too', async () => {
  const name = 'apo5';
  const r = poRepo(name, { plan: poPlan([Q(1), Q(2)]), solo: poPlan([Q(1)]) });
  const u = (n) => 'https://github.com/example/' + name + '/issues/' + n;
  try {
    await seen(name);
    r.gh('fail-create-q2', 'HTTP 502: Bad Gateway');
    let d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 1);
    assert.equal(d.stderr, 'dash: q2: the create failed: HTTP 502: Bad Gateway\nposted: q1 ' + u(100) + '\n');
    let rec = r.pending('plan');
    assert.equal(rec['plan-blocking-q1'].url, u(100));
    assert.equal(rec['plan-blocking-q2'].url, undefined);
    assert.equal(rec['plan-blocking-q2'].ticket, 'example/' + name + '#31');
    r.ungh('fail-create-q2');
    r.sub('plan', [1]);
    // no search hit: the create result of Q2 is not known, and nothing is created
    d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 1);
    assert.match(d.stderr, new RegExp('^dash: q2: the create result is not known: look for an issue titled PO question plan-blocking-q2 on example/' + name + '; link it, or when there is none run dash ask-po ' + name + ' plan --forget q2\n'));
    assert.equal(r.creates().length, 2, 'q1, and the failed q2');
    // no retry by time: the record is a day old
    rec = r.pending('plan');
    rec['plan-blocking-q2'].at = ago(86400000);
    writeFileSync(r.pendingPath('plan'), JSON.stringify(rec));
    assert.match((await askPo(name, 'plan')).body.output, /^q2: the create result is not known/);
    // a search answer that is not an array is no hit
    r.gh('search.json', '{}');
    assert.match((await askPo(name, 'plan')).body.output, /^q2: the create result is not known/);
    // a search hit: the not-linked stop with that url
    r.gh('search.json', JSON.stringify([{ number: 77, title: 'PO question plan-blocking-q2: Default sort of list 2', url: u(77) }]));
    assert.match((await askPo(name, 'plan')).body.output, new RegExp('^q2: ' + u(77) + ' is not a sub-issue of example/' + name + '#31: link it to the ticket, or delete it and run dash ask-po ' + name + ' plan --forget q2'));
    const searches = r.calls().filter((a) => a[1] === 'list');
    assert.deepEqual([flag(searches[0], '--repo'), flag(searches[0], '--search')], ['example/' + name, 'plan-blocking-q2 in:title']);
    assert.equal(r.creates().length, 2, 'no create');
    r.gh('search.json', '[]');
    d = dashRun('ask-po', name, 'plan', '--forget', 'q2');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'forgot: plan-blocking-q2\n');
    d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'exists: q1 ' + u(101) + '\nposted: q2 ' + u(101) + '\n');
    assert.equal(r.creates().length, 3, 'q2 once more');
    // created but not linked: the record has the url, the sub-issue list does not have it
    r.gh('subs-31.json', '[]');
    d = dashRun('ask-po', name, 'solo');
    assert.equal(d.code, 0, d.stderr);
    assert.match((await askPo(name, 'solo')).body.output, new RegExp('^q1: ' + u(102) + ' is not a sub-issue of example/' + name + '#31: '));
    assert.equal(r.creates().length, 4, 'no second create');
    assert.equal(dashRun('ask-po', name, 'solo', '--forget', 'q1').code, 0);
    assert.equal(dashRun('ask-po', name, 'solo').code, 0);
    assert.equal(r.creates().length, 5, 'created again after --forget');
  } finally { unregister([name]); }
});

test('dash ask-po: a bad pending file, --forget with no record, and the failures that made no request leave no record', async () => {
  const name = 'apo6';
  const r = poRepo(name, { plan: poPlan([Q(1)]) });
  try {
    await seen(name);
    mkdirSync(stateDir(name), { recursive: true });
    writeFileSync(r.pendingPath('plan'), 'not json');
    assert.deepEqual(await askPo(name, 'plan'), { status: 409, body: { error: 'the ask-po state file of plan is bad: ' + r.pendingPath('plan') } });
    rmSync(r.pendingPath('plan'));
    const d = dashRun('ask-po', name, 'plan', '--forget', 'q1');
    assert.equal(d.code, 1);
    assert.equal(d.stderr, 'dash: 409 no pending record for q1\n');
    assert.deepEqual(r.creates(), [], 'no create');
    r.gh('fail-create-q1', 'unknown flag: --parent');
    assert.deepEqual(await askPo(name, 'plan'), { status: 409, body: { error: 'gh is too old for sub-issues: update gh' } });
    assert.deepEqual(r.pending('plan'), {}, 'no record');
    r.gh('fail-create-q1', 'To get started with GitHub CLI, please run:  gh auth login');
    const out = await askPo(name, 'plan');
    assert.equal(out.status, 200);
    assert.equal(out.body.output, 'q1: gh is not logged in');
    assert.deepEqual(r.pending('plan'), {}, 'no record');
  } finally { unregister([name]); }
});

// ---- the questions of a run that stopped with NEEDS DECISION (plan 4c-3: .plans/20261212-230310-po-run-questions-resume.md, D4) ----
/** The run report of `slug` with the Status line `status`, the PO bullets `qs` and, when given, the `## Questions` text `owner`. */
const runReport = (root, slug, status, qs, owner = '') => report(root, slug, status, '\n## Questions for the PO\n\n' + qs.join('\n') + '\n'
  + (owner ? '\n## Questions\n\n' + owner + '\n' : ''));
/** Writes the plan `slug` of the run's worktree (`<tmp>/worktrees/<name>/<slug>`, worktreeOf()) with the text `text`. */
const worktreePlan = (name, slug, text) => {
  const dir = path.join(tmp, 'worktrees', name, slug, '.plans');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, slug + '.md'), text);
};
/** An applied PO answer line of the question id `id`, as dash resume writes it. */
const applied = (id) => '- **PO (https://github.com/example/x/issues/9#issuecomment-1):** ' + id + ' (Q1: x): A — by date. Decided by the owner.';

test('dash ask-po: the questions of a stopped run are posted with the run id; the counts; an applied question is not asked again; --forget', async () => {
  const name = 'apo9';
  const r = poRepo(name, { plan: poPlan([]), fg: poPlan([]) });
  const u = (n) => 'https://github.com/example/' + name + '/issues/' + n;
  try {
    await seen(name);
    runReport(r.root, 'plan', 'NEEDS DECISION — 1 questions', [Q(1)]);
    let d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'posted: q1 ' + u(100) + '\nowner questions: 0, open PO questions: 1\n');
    let creates = r.creates();
    assert.equal(creates.length, 1);
    assert.equal(flag(creates[0], '--title'), 'PO question plan-run-q1: Default sort of list 1');
    const body = flag(creates[0], '--body');
    assert.ok(body.includes('This question blocks the run of plan plan until you answer.'), body);
    assert.ok(body.endsWith('<!-- po-q id=plan-run-q1 plan=plan kind=blocking -->'), body);
    assert.deepEqual([parseMarker(body)?.id, parseMarker(body)?.kind], ['plan-run-q1', 'blocking']);
    // a run that did not stop: the plan is the source, and it has no section
    runReport(r.root, 'plan', 'RUNNING', [Q(1)]);
    assert.deepEqual(await askPo(name, 'plan'), { status: 409, body: { error: 'the plan has no questions for the PO' } });
    // a later stop: Q1 has its answer line in the worktree plan, Q2 is new
    worktreePlan(name, 'plan', poPlan([]).replace('- D1 one', '- D1 one\n' + applied('plan-run-q1')));
    runReport(r.root, 'plan', 'NEEDS DECISION — 2 questions', [Q(1), Q(2)]);
    d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'posted: q2 ' + u(101) + '\nowner questions: 0, open PO questions: 1\n');
    creates = r.creates();
    assert.equal(creates.length, 2, 'one create, for Q2');
    assert.equal(flag(creates[1], '--title'), 'PO question plan-run-q2: Default sort of list 2');
    // only the applied question, and a question for the owner
    runReport(r.root, 'plan', 'NEEDS DECISION — 2 questions', [Q(1)], '### Question 1: Which tax rate?');
    assert.deepEqual(await askPo(name, 'plan'), { status: 200,
      body: { ok: true, ticket: 'example/' + name + '#31', posted: [], exists: [], open: 0, ownerQuestions: 1 } });
    d = dashRun('ask-po', name, 'plan');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'owner questions: 1, open PO questions: 0\n');
    assert.equal(r.creates().length, 2, 'no create');
    // --forget of a run question: a pending record with no url
    runReport(r.root, 'fg', 'NEEDS DECISION — 1 questions', [Q(1)]);
    mkdirSync(stateDir(name), { recursive: true });
    writeFileSync(r.pendingPath('fg'), JSON.stringify({ 'fg-run-q1': { at: ago(1000), ticket: 'example/' + name + '#31' } }));
    d = dashRun('ask-po', name, 'fg', '--forget', 'q1');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'forgot: fg-run-q1\n');
    assert.deepEqual(r.pending('fg'), {});
    // the run resumed (RUNNING) after the record was made: --forget still finds the run id
    runReport(r.root, 'fg', 'RUNNING', [Q(1)]);
    writeFileSync(r.pendingPath('fg'), JSON.stringify({ 'fg-run-q1': { at: ago(1000), ticket: 'example/' + name + '#31' } }));
    d = dashRun('ask-po', name, 'fg', '--forget', 'q1');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'forgot: fg-run-q1\n');
    assert.deepEqual(r.pending('fg'), {});
    // 50 PO bullets in the run report reach the reader's limit: a later one would be lost, so nothing is posted
    runReport(r.root, 'plan', 'NEEDS DECISION — 1 questions', Array.from({ length: 50 }, (_, i) => Q(i + 1)));
    assert.deepEqual(await askPo(name, 'plan'), { status: 409,
      body: { error: 'the run has 50 or more questions for the PO: answer them in the plan, then resume by hand' } });
    assert.equal(r.creates().length, 2, 'no create');
  } finally { unregister([name]); }
});

test('watcher: a met Waits for plan with a question for the PO does not start, also when only the origin copy has it', async () => {
  const name = 'apo7', api = 'apo7-api';
  const apiRoot = makeRepo(api, { pipeline: false });
  setPrs(api, [prRow(1, 'MERGED')]);
  register([{ name: api, root: apiRoot }]);
  const r = poRepo(name, { met: poPlan([Q(1)], { waits: api + ' PR #1 merged' }) });
  try {
    r.push('met');
    await seen(api);
    await seen(name);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'a question for the PO holds the plan');
    // the answer is in the local file only: the run starts from origin, so the plan still waits
    r.edit('met', poPlan([], { waits: api + ' PR #1 merged' }));
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the origin copy still has the question');
    r.push('met');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the push'), ['--to-pr met.md']);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr met.md'], 'started once');
  } finally { unregister([name, api]); }
});

test('watcher: a met Waits for plan whose origin copy cannot be read (an origin remote, a missing ref) does not start; a plan that is not on origin waits for the push; a project with no git repo starts it', async () => {
  const name = 'apo8', api = 'apo8-api', bare = 'apo8-bare';
  const apiRoot = makeRepo(api, { pipeline: false });
  setPrs(api, [prRow(1, 'MERGED')]);
  register([{ name: api, root: apiRoot }]);
  // no question for the PO, but the Base branch `nope` is not on origin: the origin read fails with a missing ref.
  // The plan `loc` is never pushed: its path is not on origin/main (the ref is there), so the push check holds it (#313)
  const r = poRepo(name, { met: poPlan([], { waits: api + ' PR #1 merged' }).replace('- **Base**: main', '- **Base**: nope'),
    loc: poPlan([], { waits: api + ' PR #1 merged' }) });
  // the same plan in a folder that is not a git repo: there is no origin copy, so nothing holds it; there, the plan
  // `bq` has its question for the PO only in the local file, and the local copy holds it
  const bareRoot = makeRepo(bare, { plans: { met: poPlan([], { waits: api + ' PR #1 merged' }), bq: poPlan([Q(1)], { waits: api + ' PR #1 merged' }) } });
  setPrs(bare, []);
  register([{ name: bare, root: bareRoot }]);
  try {
    r.push('met');
    await seen(api);
    await seen(name);
    await seen(bare);
    const started = await settle(() => argsOf(bareRoot).length && argsOf(bareRoot), 'the start of the plan with no origin');
    assert.equal(started.length, 1);
    assert.match(started[0], /met\.md$/);
    assert.equal(await settle(() => watchJson(name)?.pushWaits?.loc, 'the push wait of the plan that is not on origin'), 'waits for the push to origin/main');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'a missing origin ref holds the plan met; a plan path that is not on origin waits for the push');
    assert.equal(argsOf(bareRoot).length, 1, 'a question for the PO in the local file only holds the plan');
    assert.match(argsOf(bareRoot)[0], /met\.md$/);
  } finally { unregister([name, api, bare]); }
});
