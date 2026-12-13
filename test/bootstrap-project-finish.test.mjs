// Tests for skills/bootstrap-project: the finish step of a "to PR" run (skill-6-finish).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { SKILL, node, readF, skillOf, pipelineOf, bootstrapRepo, webUi, pipelineBash, NO_JQ, between } from './bootstrap-project-helpers.mjs';

// ---------------------------------------------------------------------------
// hands-off plan 3: the finish step of a "to PR" run (skill-6-finish)
// ---------------------------------------------------------------------------
const verifyOf = (dir, repo) => JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);

test('the finish skill renders with the decision-sheet module, with its parts, markers and crash lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const text = skillOf(repo, 'skill-6-finish');
    for (const want of ['name: skill-6-finish', 'disable-model-invocation: true', 'bare', '## Reporting rules', 'When the evidence changes after the PR opened',
      'it runs no suite and writes its batched Timeline line', '"Test (full)" does not run (the **Batched suite**)', '**The batched suite.**', '`<gate>` = `finish final run`',
      '## Part 1: Deferred findings', '## Part 2: Policy actions', '## Part 3: Merge the base', '## Part 4: Rebuild and push',
      '<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->', '--add-assignee', 'MERGE_HEAD', 'finish part 1: started', '--no-codex', '--force',
      'Decided in the plan', 'finish part <n>: done', 'comment posting:', 'comment posted:', 'failed (recovery:', 'finish part 1: edit',
      'finish part 1: committed', 'fix the deferred review findings', 'PR body not written', 'finish part 1: fixed <id>', 'older-<file>:<line>',
      'finish part 3: merged', 'board added: D<n>', '(item: <sheet item text>)', 'no policy action', '| open', 'except Part 2', '--json state',
      'copy the links line (the last line of `## Summary`) and `### Done when` from the live body', 'A live body with an old `## Screens` section: drop it', '<short merge hash>', '<n>A or <n>B', 'they ask you to commit and push',
      '--parent <n>', 'sub-issue posting:', 'sub-issue posted:', 'sub-issue not posted:', 'kind=for-information', 'then close this issue', 'sub-issue not linked',
      'unknown flag: --parent', 'Unknown JSON field', 'create result unknown', '<slug>-po-q<n>-comment.md', 'For information: no answer needed.',
      'Reply with <n>A or <n>B (for example <n>A). A QA ticket is the way to ask for B.']) {
      assert.ok(text.includes(want), want);
    }
    const part1 = text.slice(text.indexOf("## Part 1"), text.indexOf("## Part 2"));
    for (const want of ["Interactive (no `--report`): run `Test (full)` once", "also when only tests or docs changed, run the Scoped gate"]) assert.ok(part1.includes(want), want);
    const resume = between(text, '## Resume', '## Part 1');
    assert.ok(resume.includes('except Part 2: it runs again on each resume'), 'Part 2 runs again on each resume');
    for (const want of ['When the gate falls back (its item 3), it runs no suite and writes its batched Timeline line; Part 4 item 3 then adds the `Test (one file)` row that the gate names.',
      'A gate that fails on `scope full` exit 2 here is a setup error']) assert.ok(part1.includes(want), want);
    const part3 = between(text, '## Part 3', '## Part 4');
    for (const want of ['Unattended with `--report`, "Test (full)" does not run (the **Batched suite**).', 'Interactive: run "Test (full)" there as Step 3 says.']) assert.ok(part3.includes(want), want);
    const part4 = text.slice(text.indexOf('## Part 4'));
    assert.ok(part4.includes('apply the **Batched suite** of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`<gate>` = `finish final run`): no full run.'), 'Part 4 item 1');
    // item 3: an earlier fallback row keeps its reason; a passed Test (one file) row gives way to the Part 1 fallback row
    // item 3 names only a Part 1 commit (Part 4 makes none now)
    assert.ok(part4.includes('when Part 1 made a commit, update `### Code review`'), 'Part 4 item 3: Part 1 commit');
    assert.ok(!part4.includes('Part 1 or Part 4 made a commit'), 'Part 4 item 3: no Part 4 commit');
    assert.ok(part4.includes('unless the live body has a `Test (one file)` row that ends with `(batched)` already: an earlier fallback row keeps its reason, and a passed row is replaced'), 'Part 4 item 3 fallback row');
    // two Test (one file) rows with no exact name: the row names the first one in full (applyRows throws on two prefix hits)
    assert.ok(part4.includes('when two or more live rows start with `Test (one file)` and none is named exactly that, give the full name of the first such row as `<check>`'), 'Part 4 item 3 two rows');
    // the suite result, the suite cut and the Fix round of Part 4 are gone
    for (const gone of ['--suite-result', 'finish part 1: full run left to the finish final run', 'finish part 3: Test (full) left to the finish final run', 'then finish continues',
      'go straight to Part 4', 'Suite gate', 'finish part 4: committed', 'finish part 4: started', 'fix the final unit-suite run', 'Final run']) assert.ok(!text.includes(gone), gone);
    assert.doesNotMatch(text, /—/);
    // the YAML front matter stays valid: no ": " inside the description value
    const descLine = text.split('\n').find((l) => l.startsWith('description: '));
    assert.doesNotMatch(descLine.slice('description: '.length), /: /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify manual-only fails when skill-6-finish loses disable-model-invocation', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    assert.ok(!verifyOf(dir, repo).failed.includes('manual-only'));
    const f = path.join(repo, '.claude/skills/skill-6-finish/SKILL.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace(/^disable-model-invocation: true\n/m, ''));
    assert.ok(verifyOf(dir, repo).failed.includes('manual-only'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('module off: no finish step in the skills or AGENTS.md', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    assert.ok(!existsSync(path.join(repo, '.claude/skills/skill-6-finish/SKILL.md')));
    const pipe = pipelineOf(repo);
    for (const bad of ['skill-6-finish', '**Finish**', 'item 7.6', 'finish: started', 'Duplicate check', 'gh project item-add', 'Needs you: <n> items', 'skips item 5.2 and item 7']) {
      assert.ok(!pipe.includes(bad), bad);
    }
    assert.ok(pipe.includes('("Files changed" shows the whole change, in one commit)'));
    assert.ok(!readF(repo, 'AGENTS.md').includes('skill-6-finish'));
    assert.ok(!skillOf(repo, 'skill-1-plan').includes('policy.backend.labels'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('tickets off: no PO comment file, the question goes into the PR body, and the overlay keeps gh issue comment', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    const text = skillOf(repo, 'skill-6-finish');
    assert.ok(!text.includes('<slug>-po-q<n>.md'));
    assert.ok(text.includes('in the PR body (no ticket)'));
    // no sub-issue post and no for-information line without tickets
    for (const bad of ['--parent', 'kind=for-information']) assert.ok(!text.includes(bad), bad);
    const pr = path.join(dir, 'out-pr.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(JSON.parse(readFileSync(pr, 'utf8')).permissions.allow.includes('Bash(gh issue comment*)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('browser test on: the finish step tests the merged tree again and gates the new body; off: none of it', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const on = skillOf(web.repo, 'skill-6-finish'), off = skillOf(plain.repo, 'skill-6-finish');
    for (const s of ['Evidence again after merging', 'browser test on the merged tree did not run', 'Step 5.5']) {
      assert.ok(on.includes(s), 'on has ' + s);
      assert.ok(!off.includes(s), 'off has no ' + s);
    }
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
});

test('the pipeline runs item 7.6 Finish after item 7.5, with the policy routing and the permissions in the text', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pipe = pipelineOf(repo);
    const i75 = pipe.indexOf('7.5. **Tickets**'), i76 = pipe.indexOf('7.6. **Finish**'), i8 = pipe.indexOf('8. On');
    assert.ok(i75 >= 0 && i76 > i75 && i8 > i76, `${i75} ${i76} ${i8}`);
    assert.ok(between(pipe, '**Authorization', '**One commit per plan').includes('item 7.6'));
    const resume = between(pipe, '**Resume:**', '## Report protocol');
    for (const s of ['then item 7.6', 'skips item 5.2 and item 7', 'Without a `PR: <url>` line']) assert.ok(resume.includes(s), s);
    const item75 = pipe.slice(i75, i76);
    for (const s of ['finish: started', 'RUNNING', 'Duplicate check', 'gh issue list --repo <repo> --state open --search', '(existing)',
      'failed (duplicate check:', 'gh project item-add', '--format json', 'gh project field-list <number> --owner <owner>', 'board added: D<n>',
      'Write the search text without `"`, `\'`, backticks, `$` or `\\`']) {
      assert.ok(item75.includes(s), s);
    }
    assert.ok(pipe.slice(i76, i8).includes('.claude/skills/skill-6-finish/SKILL.md'));
    const next = pipe.slice(pipe.indexOf('## Next — your part'));
    assert.ok(next.includes('Needs you: <n> items'));
    assert.ok(!next.includes('in one commit'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the three finish write rules are only in the "to PR" overlay', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pr = path.join(dir, 'out-pr.json'), v = path.join(dir, 'out-v.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr; write_run_settings "${v}" verify`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const prAllow = JSON.parse(readFileSync(pr, 'utf8')).permissions.allow;
    const vAllow = JSON.parse(readFileSync(v, 'utf8')).permissions.allow;
    for (const rule of ['Bash(gh issue comment*)', 'Bash(gh issue edit*)', 'Bash(gh project item-add*)']) assert.ok(prAllow.includes(rule), 'pr overlay has ' + rule);
    // gh issue comment is also a run rule of every mode when the project has tickets (render.mjs runExtra), so only the two new writes are pr-only
    for (const rule of ['Bash(gh issue edit*)', 'Bash(gh project item-add*)']) assert.ok(!vAllow.includes(rule), 'verify overlay has no ' + rule);
    // gh issue edit is only for --add-assignee: the pr overlay refuses its other options, the verify overlay has no deny list
    const prDeny = JSON.parse(readFileSync(pr, 'utf8')).permissions.deny;
    assert.deepEqual(JSON.parse(readFileSync(v, 'utf8')).permissions.deny, []);
    const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
    const denies = (cmd) => pipelineBash(repo, ['rule_matches'], `rule_matches ${q(cmd)} ${prDeny.map(q).join(' ')} && echo DENY || echo OK`).stdout.trim();
    assert.equal(denies('gh issue edit 31 --repo acme/web-t --add-assignee ana-po'), 'OK');
    assert.equal(denies('gh issue edit 31 --add-assignee ana-po'), 'OK');
    for (const bad of ['gh issue edit 5 --repo acme/api --add-assignee ana-po --title x', 'gh issue edit 5 --body y', 'gh issue edit 5 -b y',
      'gh issue edit 5 --body-file f', 'gh issue edit 5 --remove-assignee ana-po', 'gh issue edit 5 --add-label done', 'gh issue edit 5 -t x']) {
      assert.equal(denies(bad), 'DENY', bad);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the shared list stays free of the finish writes, and verify fails on them', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/settings.json');
    const orig = readFileSync(f, 'utf8');
    const allow = JSON.parse(orig).permissions.allow;
    assert.ok(!allow.some((a) => /^Bash\(gh (issue edit|project item-add)/.test(a)));
    for (const rule of ['Bash(gh project item-add*)', 'Bash(gh issue edit*)']) {
      const s = JSON.parse(orig);
      s.permissions.allow = allow.concat(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verifyOf(dir, repo).failed.includes('issue-allow'), rule);
    }
    // a deny rule on any of the three finish writes blocks the "to PR" overlay
    for (const rule of ['Bash(gh issue edit*)', 'Bash(gh issue comment*)', 'Bash(gh project item-add*)']) {
      const s = JSON.parse(orig);
      s.permissions.deny.push(rule);
      writeFileSync(f, JSON.stringify(s));
      assert.ok(verifyOf(dir, repo).failed.includes('deny-overlay'), rule);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('no backend route: item 7.5.5b skips the board; module off: a policy board adds no board write rule', { skip: NO_JQ }, () => {
  const noRoute = bootstrapRepo((p) => { p.git.tickets = {}; p.policy = {}; return p; });
  const off = bootstrapRepo((p) => { p.git.tickets = {}; p.modules['decision-sheet'] = false; p.policy = { backend: { repo: 'acme/api', board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const board = between(pipelineOf(noRoute.repo), '5b. **Board**', '6. **PR body.**');
    assert.ok(board.includes('board skipped: no board rules'));
    assert.ok(!board.includes('gh project item-add <number>'));
    for (const r of [noRoute, off]) {
      const pr = path.join(r.dir, 'out-pr.json');
      const run = pipelineBash(r.repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
        `REPO="${path.join(r.dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
      assert.equal(run.status, 0, run.stderr);
      assert.ok(!JSON.parse(readFileSync(pr, 'utf8')).permissions.allow.includes('Bash(gh project item-edit*)'), r.repo);
    }
  } finally {
    rmSync(noRoute.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('the hard rule on network writes and the status flow name the finish step, only with the module', () => {
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  const noTickets = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    const hard = (r) => between(pipelineOf(r), '**Hard rules:**', '**Run commands bare.**');
    for (const s of ['`gh issue edit --add-assignee`', '`gh project item-add`', '`git push origin auto/<slug>`']) {
      assert.ok(hard(on.repo).includes(s), s);
      assert.ok(!hard(off.repo).includes(s), 'off: ' + s);
    }
    const flow = 'In pr mode the status goes `PR OPEN` → `RUNNING` (items 7.5 and 7.6) → `PR OPEN` again.';
    assert.ok(pipelineOf(on.repo).includes(flow));
    assert.ok(!pipelineOf(off.repo).includes(flow));
    // the IFNOT HAS_TICKETS fallback renders only without tickets
    assert.ok(skillOf(noTickets.repo, 'skill-6-finish').includes('This project has no tickets.'));
    assert.ok(!skillOf(on.repo, 'skill-6-finish').includes('This project has no tickets.'));
  } finally {
    for (const r of [on, off, noTickets]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('AGENTS.md, the sheet, the plan step and the checklist name the finish step', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const agents = readF(repo, 'AGENTS.md');
    assert.ok(agents.includes('`/skill-5-ship` (draft PR) → `/skill-6-finish`'));
    assert.ok(agents.includes('`/skill-6-finish <PR#>` finishes a "to PR" run'));
    assert.match(agents, /`\/decision-sheet` \("to PR" mode\) → one commit for the whole plan/);
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes('## Finish'));
    assert.ok(sheet.includes('✅ Finish:'));
    // the PO questions are sub-issues of the ticket (plan 4b): the sheet and the policy name them
    for (const want of ['<n> PO questions', 'action: done (no ticket; the release rule is under ## After merge)', 'action: open (sub-issue of #<n>)']) assert.ok(sheet.includes(want), want);
    const pol = readF(repo, '.claude/decision-policy.md');
    for (const want of ['as a sub-issue of the plan\'s ticket, with the PO as assignee', 'ask the PO in a sub-issue of the plan\'s ticket',
      'State the rule in the PR, and post one for-information line on the plan\'s ticket; do not ask']) assert.ok(pol.includes(want), want);
    assert.ok(skillOf(repo, 'skill-1-plan').includes('policy.backend.labels'));
    const row = readFileSync(path.join(SKILL, 'references/checklist.md'), 'utf8').split('\n').find((l) => l.includes('.claude/skills/decision-sheet'));
    assert.ok(row.includes('.claude/skills/skill-6-finish'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a policy board without a project board: item 7.5.5b adds the backend issue to it, with the board rules in the overlay', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo((p) => { p.git.tickets = {}; p.policy = { backend: { repo: 'acme/api', board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const pipe = pipelineOf(repo);
    const board = between(pipe, '5b. **Board**', '6. **PR body.**');
    assert.ok(board.includes('gh project item-add <number>'));
    assert.ok(!board.includes('board skipped: no board rules'));
    assert.ok(!board.includes('same-as-ticket'));
    assert.ok(!between(pipe, '**Resume:**', '## Report protocol').includes('Step 6.5'));
    const pr = path.join(dir, 'out-pr.json');
    const r = pipelineBash(repo, ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'lean_start', 'write_run_settings'],
      `REPO="${path.join(dir, 'repo-x')}"; write_run_settings "${pr}" pr`, { DASH_LOCAL_REPOS: '' });
    assert.equal(r.status, 0, r.stderr);
    const allow = JSON.parse(readFileSync(pr, 'utf8')).permissions.allow;
    for (const rule of ['Bash(gh project field-list*)', 'Bash(gh project view*)', 'Bash(gh project item-edit*)']) assert.ok(allow.includes(rule), rule);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a resume with a PR line does the board step of the ship again when the project has a board', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const resume = between(pipelineOf(repo), '**Resume:**', '## Report protocol');
    assert.ok(resume.includes('does `skill-5-ship` Step 6.5 again'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

 test('contracts name the batched finish lines', () => {
  const contracts = readFileSync('skills/bootstrap-project/references/contracts.md', 'utf8');
  for (const want of ['`finish part 1: batched — scope full exit 1: <first line>`', '`finish part 1: batched — no Test (one file) command`', '`finish final run: batched — <base>`']) assert.ok(contracts.includes(want), want);
  for (const gone of ['finish part 1: full run left to the finish final run', 'finish part 3: Test (full) left to the finish final run']) assert.ok(!contracts.includes(gone), gone);
  // the pipeline.unitPaths rows describe the batch, not the Final run
  assert.ok(contracts.includes('no pipeline step calls `covers full` now'), 'contracts: unitPaths row');
  const checklist = readFileSync('skills/bootstrap-project/references/checklist.md', 'utf8');
  assert.ok(checklist.includes('a pipeline run does not use it now (the full suite runs as a batch)'), 'checklist: unitPaths row');
  assert.ok(!checklist.includes('empty keeps the Final run'), 'checklist: no Final run');
});
