// dash resume: the PO answers of a stopped run go into its worktree plan, then the run resumes
// (plan 4c-3: .plans/20261212-230310-po-run-questions-resume.md, D6–D9).
import { test } from 'node:test';
import { assert, spawn, mkdirSync, writeFileSync, readFileSync, rmSync, path, tmp, register, unregister, ghData, setPrs, makeRepo, gitRemote, argsOf,
  report, stateDir, settle, quiet, cAt, setComments, poReply, baseline, ledgerQ, holdOf, dashRun, writeSprint, home, port } from '../watcher/watcher-helpers.mjs';
import { poBody } from './ask-po.mjs';
import { parsePoQuestion } from './conductor.mjs';

const Q1 = '- **Q1:** Which invoices go into the export | Why: the ticket does not say | A (recommended): the invoices of the chosen month | B: all invoices';
const Q10 = '- **Q10:** Which file name | A (recommended): invoices-<month>.csv | B: export.csv';
/** The plan text of the main checkout and of the worktree: the ticket #31 and, unless `decisions` is false, the decisions section. */
const runPlan = (slug, { decisions = true, more = '' } = {}) => '# Plan: ' + slug + '\n\n- **Base**: main\n- **Tickets**: #31\n\n'
  + (decisions ? '## Decisions taken for the owner\n\n- D1 one\n' + more + '\n' : '') + '## Goal\n\nDo it.\n';
/** The run report of `slug`: the launcher's Mode line, the Status line `status`, the PO bullets `qs` and the owner text `owner`. */
const runReport = (root, slug, { status = 'NEEDS DECISION — 1 questions', qs = [Q1], owner = '' } = {}) =>
  report(root, slug, status, '- **Mode**: pr (to PR)\n' + (qs.length ? '\n## Questions for the PO\n\n' + qs.join('\n') + '\n' : '')
    + (owner ? '\n## Questions\n\n' + owner + '\n' : ''));
const wtFile = (name, slug) => path.join(tmp, 'worktrees', name, slug, '.plans', slug + '.md');
/** Writes the plan `slug` of the run's worktree (`<tmp>/worktrees/<name>/<slug>`, worktreeOf()). */
const wtPlan = (name, slug, text) => { mkdirSync(path.dirname(wtFile(name, slug)), { recursive: true }); writeFileSync(wtFile(name, slug), text); };
const wtText = (name, slug) => readFileSync(wtFile(name, slug), 'utf8');
/** Writes the sub-issue rows of issue n (the SUB_JQ shape) for the fake gh of repo `name`. */
const setSubs = (name, n, rows) => writeFileSync(path.join(ghData(name), 'subs-' + n + '.json'), JSON.stringify(rows));
/** The sub-issue `number` of the run question `bullet` of plan `slug`, as dash ask-po posts it: open, with no comment. */
const runSub = (name, number, slug, bullet = Q1, extra = {}) => {
  const at = cAt();
  return { number, repo: 'example/' + name, body: poBody(slug, parsePoQuestion(bullet.replace(/^- /, '')), true), user: 'pq-bot', association: 'MEMBER',
    createdAt: at, updatedAt: at, state: 'open', comments: 0, url: 'https://github.com/example/' + name + '/issues/' + number, ...extra };
};
/** A pipeline repo of group `<name>g` with the GitHub repo example/<name> and the plans `slugs` (each with a run report and a worktree plan). */
const resumeRepo = (name, slugs) => {
  const root = makeRepo(name, { plans: Object.fromEntries(slugs.map((s) => [s, runPlan(s)])) });
  gitRemote(root, name);
  setPrs(name, []);
  for (const s of slugs) { runReport(root, s); wtPlan(name, s, runPlan(s)); }
  register([{ name, root, group: name + 'g' }]);
  return root;
};
const call = async (p, data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
  const t = await r.text();
  try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; }
};
const resume = (project, slug, headers) => call('/api/conductor/resume', { project, slug }, headers);
const item = async (group, id) => ((await ledgerQ(group))?.items || []).find((q) => q.id === id);
const answered = (group, id, choice) => settle(async () => { const q = await item(group, id); return q?.state === 'answered' && q.answer?.choice === choice && q; }, id + ' answered ' + choice);
/** The PO replies `body` on the sub-issue `sub`: the comments first, the changed list row last (as the watcher tests do). */
const reply = (name, sub, body) => { const a = poReply(sub.number, body); setComments(name, sub.number, [a]); return a; };
const resumes = (root, slug) => argsOf(root).filter((l) => l === '--resume ' + slug + ' --to-pr');

test('dash resume: writes the PO answer into the worktree plan and resumes once; Q1 and Q10; a plan question with the same number; a new section; the first answer stays', async () => {
  const name = 'rr1', group = 'rr1g';
  const root = resumeRepo(name, ['inv', 'ten', 'same', 'new', 'col']);
  const subs = { inv: runSub(name, 45, 'inv'), same: runSub(name, 46, 'same'), new: runSub(name, 47, 'new'), ten: runSub(name, 48, 'ten'), col: runSub(name, 49, 'col') };
  // col: a quoted example of the heading in a fence, and the real section with another case and a colon
  const colPlan = (more) => '# Plan: col\n\n- **Tickets**: #31\n\n## Context\n\n```md\n## Decisions taken for the owner\n\n- example\n```\n\n'
    + '## Decisions Taken for the Owner:\n\n- D1 one\n' + more + '\n## Goal\n\nDo it.\n';
  wtPlan(name, 'col', colPlan(''));
  setSubs(name, 31, Object.values(subs));
  // ten: the run asked Q1 and Q10; the worktree plan holds only the answer line of Q10
  runReport(root, 'ten', { qs: [Q1, Q10] });
  wtPlan(name, 'ten', runPlan('ten', { more: '- **PO (https://github.com/example/rr1/issues/9#issuecomment-1):** ten-run-q10 (Q10: Which file name): A — x. Decided by the owner.\n' }));
  // same: a 4c-2 answer line of the plan question Q1 is there
  const plan42 = '- **PO (https://github.com/example/rr1/issues/42#issuecomment-2):** Q1 B — by amount. Decided by the owner.';
  wtPlan(name, 'same', runPlan('same', { more: plan42 + '\n' }));
  // new: the worktree plan has no decisions section
  wtPlan(name, 'new', runPlan('new', { decisions: false }));
  try {
    await baseline(name, ['example/' + name + '#31']);
    const a = {};
    for (const s of ['inv', 'same', 'new', 'col']) a[s] = reply(name, subs[s], '1A');
    setSubs(name, 31, [...['inv', 'same', 'new', 'col'].map((s) => ({ ...subs[s], comments: 1, updatedAt: cAt() })), subs.ten]);
    for (const s of ['inv', 'same', 'new', 'col']) await answered(group, s + '-run-q1', 'A');
    const line = (s) => '- **PO (' + a[s].url + '):** ' + s + '-run-q1 (Q1: Which invoices go into the export): A — the invoices of the chosen month. Decided by the owner.';

    let d = dashRun('resume', name, 'inv');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'resumed: inv (1 PO answer written)\n');
    assert.equal(wtText(name, 'inv'), runPlan('inv', { more: line('inv') + '\n' }));
    await settle(() => resumes(root, 'inv').length === 1, 'the resume of inv');

    // Q1 and Q10: the id token is matched whole
    assert.deepEqual(await resume(name, 'ten'), { status: 409, body: { error: 'no PO answer yet: q1' } });
    wtPlan(name, 'ten', runPlan('ten', { more: '- **PO (https://github.com/example/rr1/issues/48#issuecomment-3):** ten-run-q1 (Q1: x): A — x. Decided by the owner.\n' }));
    assert.deepEqual(await resume(name, 'ten'), { status: 409, body: { error: 'no PO answer yet: q10' } });

    // the plan question Q1 of 4c-2 is another id: the run line is still written
    assert.deepEqual(await resume(name, 'same'), { status: 200, body: { ok: true, slug: 'same', written: 1 } });
    assert.equal(wtText(name, 'same'), runPlan('same', { more: plan42 + '\n' + line('same') + '\n' }));

    // no decisions section: it is made at the end of the file
    assert.deepEqual(await resume(name, 'new'), { status: 200, body: { ok: true, slug: 'new', written: 1 } });
    assert.equal(wtText(name, 'new'), runPlan('new', { decisions: false }) + '\n## Decisions taken for the owner\n\n' + line('new') + '\n');

    // the real section takes the line: not the fenced example, and no second section
    assert.deepEqual(await resume(name, 'col'), { status: 200, body: { ok: true, slug: 'col', written: 1 } });
    assert.equal(wtText(name, 'col'), colPlan(line('col') + '\n'));

    // a second resume after the PO changed the answer to B: the applied question is not read again, the A line stays once
    await quiet();
    reply(name, subs.inv, '1B');
    setSubs(name, 31, [{ ...subs.inv, comments: 1, updatedAt: cAt() }, subs.same, subs.new, subs.ten, subs.col]);
    await answered(group, 'inv-run-q1', 'B');
    runReport(root, 'inv');
    d = dashRun('resume', name, 'inv');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'resumed: inv (0 PO answers written)\n');
    assert.equal(wtText(name, 'inv'), runPlan('inv', { more: line('inv') + '\n' }));
    await settle(() => resumes(root, 'inv').length === 2, 'the second resume of inv');
    assert.equal(resumes(root, 'ten').length, 0, 'a refused resume starts nothing');
  } finally { unregister([name]); }
});

test('dash resume: the owner and the conductor at once start one launcher; the refusals change no plan and start nothing', async () => {
  const name = 'rr2', group = 'rr2g';
  // the plan that runs live, with the pid: the live check reads the processes of the whole computer
  const LIV = 'liv-' + process.pid;
  const slugs = ['two', 'opn', 'bad', LIV, 'run', 'own', 'ownc', 'prose', 'na', 'nopo', 'nowt', 'hld', 'cht', 'fenc', 'ppo', 'many', 'fown', 'qst', 'spr'];
  const root = resumeRepo(name, slugs);
  // spr: the plan of the main checkout names the long sprint demo but keeps Base main (the sprint base hold)
  writeFileSync(path.join(root, '.plans', 'spr.md'), runPlan('spr').replace('- **Base**: main', '- **Sprint**: demo\n- **Base**: main'));
  // fenc: an answer line of fenc-run-q1 only in a fenced example of another section is no answer
  wtPlan(name, 'fenc', runPlan('fenc') + '\n## Example\n\n```md\n## Decisions taken for the owner\n\n- **PO (https://github.com/example/rr2/issues/9#issuecomment-1):** fenc-run-q1 (Q1: x): A — x. Decided by the owner.\n```\n');
  // ppo: the plan of the main checkout has its own question for the PO: the start hold of a plan with PO questions
  writeFileSync(path.join(root, '.plans', 'ppo.md'), runPlan('ppo') + '\n## Questions for the PO\n\n' + Q10 + '\n');
  // many: 50 PO bullets reach the reader's limit: a later one would be lost
  runReport(root, 'many', { qs: Array.from({ length: 50 }, (_, i) => '- **Q' + (i + 1) + ':** Which one ' + (i + 1) + ' | A (recommended): x | B: y') });
  const subs = { two: runSub(name, 50, 'two'), opn: runSub(name, 51, 'opn'), bad: runSub(name, 52, 'bad'), [LIV]: runSub(name, 53, LIV) };
  setSubs(name, 31, Object.values(subs));
  runReport(root, 'run', { status: 'RUNNING' });
  runReport(root, 'own', { owner: '### Question 1: Which tax rate?\n\n- **A (recommended):** 20 %' });
  // another form of the owner heading still holds an owner question
  report(root, 'ownc', 'NEEDS DECISION — 2 questions', '- **Mode**: pr (to PR)\n\n## Questions for the PO\n\n' + Q1 + '\n\n## Questions for the owner:\n\n### Question 1: Which tax rate?\n');
  runReport(root, 'prose', { owner: 'The plan does not say which tax rate applies.' });
  // `- N/A` is no owner question: the check goes on to the PO answers (none for na)
  runReport(root, 'na', { owner: '- N/A' });
  runReport(root, 'nopo', { qs: [] });
  // fown: an owner heading only in a fenced example is no owner question (the check goes on to the PO answers)
  report(root, 'fown', 'NEEDS DECISION — 1 questions', '- **Mode**: pr (to PR)\n\n## Questions for the PO\n\n' + Q1 + '\n\n## Notes\n\n```md\n## Questions\n\n### Question 1: an example\n```\n');
  // qst: the first Status line says RUNNING; a quoted NEEDS DECISION status line later in the report does not count
  report(root, 'qst', 'RUNNING', '- **Mode**: pr (to PR)\n\n## Questions for the PO\n\n' + Q1 + '\n\n## Timeline\n\n```md\n## Status: NEEDS DECISION — 1 questions\n```\n');
  // the run of nowt has no worktree
  rmSync(path.join(tmp, 'worktrees', name, 'nowt'), { recursive: true, force: true });
  let live = null;
  try {
    await baseline(name, ['example/' + name + '#31']);
    for (const s of ['two', 'bad', LIV]) reply(name, subs[s], s === 'bad' ? '1C' : '1A');
    setSubs(name, 31, [...['two', 'bad', LIV].map((s) => ({ ...subs[s], comments: 1, updatedAt: cAt() })), subs.opn]);
    for (const s of ['two', LIV]) await answered(group, s + '-run-q1', 'A');

    // the owner's ▶ Resume and dash resume at the same time: one launcher
    const both = await Promise.all([call('/api/resume', { project: name, slug: 'two' }), resume(name, 'two')]);
    const oks = both.filter((r) => r.body.ok === true);
    assert.equal(oks.length, 1, JSON.stringify(both));
    const other = both.find((r) => r.body.ok !== true).body.output;
    assert.ok(['a resume of this plan runs now', 'the run is live'].includes(other), other);
    await settle(() => resumes(root, 'two').length === 1, 'one resume of two');
    await quiet();
    assert.equal(resumes(root, 'two').length, 1, 'one launcher');

    // the refusals that read the answers
    const before = Object.fromEntries(slugs.map((s) => [s, s === 'nowt' ? null : wtText(name, s)]));
    assert.deepEqual(await resume(name, 'opn'), { status: 409, body: { error: 'no PO answer yet: q1' } });
    assert.deepEqual(await resume(name, 'bad'), { status: 409, body: { error: 'no PO answer yet: q1' } }, '1C is not an option');
    assert.deepEqual(await resume(name, 'na'), { status: 409, body: { error: 'no PO answer yet: q1' } }, '- N/A is no owner question');
    assert.deepEqual(await resume(name, 'fenc'), { status: 409, body: { error: 'no PO answer yet: q1' } }, 'a fenced example line is no answer');
    assert.deepEqual(await resume(name, 'fown'), { status: 409, body: { error: 'no PO answer yet: q1' } }, 'a fenced owner heading is no owner question');
    // the Claude usage hold: dash resume starts outside the launch gate, so it checks the hold itself
    const usageFile = path.join(home, '.claude', 'pipeline-dashboard', 'usage-claude.json');
    mkdirSync(path.dirname(usageFile), { recursive: true });
    writeFileSync(usageFile, JSON.stringify({ windows: { five_hour: { pct: 99, resetsAt: Date.now() + 3 * 24 * 3600 * 1000, at: Date.now() } } }));
    try {
      const held = await resume(name, LIV);
      assert.equal(held.status, 200);
      assert.equal(held.body.ok, false);
      assert.match(held.body.output, /^the Claude usage hold is on: /);
    } finally { rmSync(usageFile, { force: true }); }
    // the run is live: a process with the run's mark in its command line
    live = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + LIV + '.md'], { stdio: 'ignore' });
    await new Promise((resolve) => live.once('spawn', resolve));
    assert.deepEqual(await resume(name, LIV), { status: 200, body: { ok: false, output: 'the run is live' } });
    live.kill();
    live = null;
    // the refusals before the answers
    const want = [
      ['run', 409, 'the run did not stop with NEEDS DECISION'],
      ['qst', 409, 'the run did not stop with NEEDS DECISION'],
      ['own', 409, 'the run has questions for the owner: answer them in the plan, then resume by hand'],
      ['ownc', 409, 'the run has questions for the owner: answer them in the plan, then resume by hand'],
      ['prose', 409, 'the run has questions for the owner: answer them in the plan, then resume by hand'],
      ['nopo', 409, 'the run has no questions for the PO'],
      ['nowt', 409, 'the run has no worktree'],
      ['ppo', 409, 'the plan waits for the PO: 1 question'],
      ['many', 409, 'the run has 50 or more questions for the PO: answer them in the plan, then resume by hand'],
      ['gone', 404, 'plan not found'],
    ];
    for (const [slug, status, error] of want) assert.deepEqual(await resume(name, slug), { status, body: { error } }, slug);
    // the long sprint demo of the group: a plan of it with Base main does not start (sprintBaseHold)
    writeSprint(group, 'demo', { kind: 'long', tickets: ['#77 Other'] });
    try {
      assert.deepEqual(await resume(name, 'spr'), { status: 409, body: { error: 'the plan is in the long sprint demo: its Base line must be sprint/demo' } });
    } finally { rmSync(path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'sprints', 'demo.md'), { force: true }); }
    assert.deepEqual(await resume('nobody', 'two'), { status: 400, body: { error: 'bad project' } });
    assert.equal((await resume(name, LIV, { Origin: 'https://evil.example' })).status, 403);
    // the owner's hold
    assert.equal((await holdOf(name, 'hld', true)).status, 200);
    assert.deepEqual(await resume(name, 'hld'), { status: 409, body: { error: 'held by you' } });
    // a failed ticket read after a good one: old rows and an error never start a run
    writeFileSync(path.join(ghData(name), 'fail-subs-31'), 'HTTP 502: Bad Gateway');
    await settle(async () => ((await ledgerQ(group))?.errors || []).length > 0, 'the read error');
    const failed = await resume(name, LIV);
    assert.equal(failed.status, 409);
    assert.match(failed.body.error, /^the PO answers cannot be read now: HTTP 502/);
    // the plan's chat works: the launcher would end it. A root chat with no session starts only while the run has no
    // worktree (rootChat()); the chat check comes before the worktree check
    rmSync(path.join(tmp, 'worktrees', name, 'cht'), { recursive: true, force: true });
    mkdirSync(path.join(stateDir(name), 'ask'), { recursive: true });
    writeFileSync(path.join(stateDir(name), 'ask', 'cht.json'), JSON.stringify({ root: true }));
    assert.deepEqual(await call('/api/chat/send', { project: name, slug: 'cht', text: 'hello' }), { status: 200, body: { ok: true } });
    assert.deepEqual(await resume(name, 'cht'), { status: 200, body: { ok: false, output: 'the plan\'s chat is working: try again later' } });
    await call('/api/chat/stop', { project: name, slug: 'cht' });

    for (const s of slugs) if (s !== 'nowt' && s !== 'cht') assert.equal(wtText(name, s), before[s], s + ': no plan change');
    await quiet();
    assert.deepEqual(argsOf(root).filter((l) => l.startsWith('--resume ') && !l.startsWith('--resume two ')), [], 'no launcher call');
  } finally {
    if (live) live.kill();
    unregister([name]);
  }
});
