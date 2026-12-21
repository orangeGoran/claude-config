// Tests for skills/bootstrap-project: the decision policy and sheet, a follow-up turn on an open PR, and the PR body.
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLE, node, readF, skillOf, pipelineOf, bootstrapRepo, webUi, render, between, renderedFiles } from './bootstrap-project-helpers.mjs';

// ---------------------------------------------------------------------------
// hands-off plan 1: the decision policy and the two-section decision sheet
// ---------------------------------------------------------------------------
const POLICY_KINDS = ['open decision', 'ticket against plan', 'decided in the plan', 'access or security', 'production data', 'oscillating loop',
  'deferred finding', 'product choice', 'backend gap', 'older defect', 'release coupling', 'choice nobody planned', 'no rule'];
const sheetShape = (sheet) => between(between(sheet, '## Step 5:', 'Then tell the owner'), '<!-- decision-sheet:start v1 -->', '<!-- decision-sheet:end -->');

test('the policy file renders from the answers, and only with the decision-sheet module', () => {
  const def = bootstrapRepo();
  const noPolicy = bootstrapRepo((p) => { delete p.policy; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  const ownBoard = bootstrapRepo((p) => { p.policy = { backend: { repo: 'acme/api', labels: ['backend'], board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
  try {
    const pol = readF(def.repo, '.claude/decision-policy.md');
    for (const want of ['`ana-po`', 'this repo (`self`)', '`backend`', '`acme-co` project 1', "the same Status column as the plan's ticket"]) assert.ok(pol.includes(want), want);
    for (const k of POLICY_KINDS) assert.ok(pol.includes('`' + k + '`'), k);
    assert.ok(!pol.includes('—'), 'no em dash');
    assert.ok(!pol.includes('@@'), 'no placeholder left');
    // the table rows come in the order of the plan: the first matching row decides
    const rows = POLICY_KINDS.map((k) => pol.indexOf('| `' + k + '` |'));
    rows.forEach((at, i) => assert.ok(at >= 0, `row ${POLICY_KINDS[i]}`));
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1] < rows[i], `${POLICY_KINDS[i - 1]} before ${POLICY_KINDS[i]}`);
    // the section cell of each row: the risky kinds reach the owner, the others are ticked (owner decision Q1)
    const NEEDS_YOU = ['open decision', 'ticket against plan', 'access or security', 'production data', 'oscillating loop', 'no rule'];
    for (const k of POLICY_KINDS) {
      const at = pol.indexOf('| `' + k + '` |');
      const row = pol.slice(at, pol.indexOf('\n', at));
      if (NEEDS_YOU.includes(k)) assert.match(row, /\| Needs you \|$/, k);
      else assert.match(row, /\| Decided by policy[^|]*\|$/, k);
    }
    // an unplanned breaking change or changed default must reach the owner, not the earlier product choice row (codex F15)
    const productRow = pol.slice(rows[POLICY_KINDS.indexOf('product choice')], rows[POLICY_KINDS.indexOf('backend gap')]);
    assert.ok(productRow.includes('Not a breaking change for a customer'), productRow);
    assert.ok(productRow.includes('a changed default that the plan does not name: those are `no rule`'), productRow);
    const none = readF(noPolicy.repo, '.claude/decision-policy.md');
    assert.ok(none.includes('none (`policy.po.assignee` is empty)'));
    assert.ok(none.includes('none (`policy.backend.repo` is empty)'));
    assert.ok(!existsSync(path.join(noSheet.repo, '.claude/decision-policy.md')));
    // a backend board of its own wins over git.tickets.board, and a column name shows as a code span
    const own = readF(ownBoard.repo, '.claude/decision-policy.md');
    for (const want of ['`acme/api`', '`acme-co` project 2', 'Status column `Todo`']) assert.ok(own.includes(want), want);
  } finally {
    for (const r of [def, noPolicy, noSheet, ownBoard]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('render rejects bad policy values', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const run = (edit) => {
      const p = edit(JSON.parse(readFileSync(EXAMPLE, 'utf8')));
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      return node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    };
    const bad = (policy, re, edit = (p) => p) => {
      const r = run((p) => { p.policy = policy; return edit(p); });
      assert.equal(r.status, 1, JSON.stringify(policy));
      assert.match(r.stderr, re);
      assert.doesNotMatch(r.stderr, /TypeError/);
    };
    for (const v of ['x', null, []]) bad(v, /policy must be an object/);
    bad({ po: [] }, /policy\.po must be an object/);
    bad({ backend: null }, /policy\.backend must be an object/);
    bad({ po: { assignee: 'ana po' } }, /policy\.po\.assignee must be a GitHub login/);
    bad({ backend: { repo: 'self', assignee: 'ana po' } }, /policy\.backend\.assignee must be a GitHub login/);
    bad({ backend: { repo: 'acme' } }, /policy\.backend\.repo must be "self" or "<owner>\/<repo>"/);
    bad({ backend: { repo: 'self', labels: ['a,b'] } }, /policy\.backend\.labels must be a list of label names/);
    bad({ backend: { labels: ['backend'] } }, /need policy\.backend\.repo/);
    bad({ backend: { repo: 'self', board: { owner: 'acme-co' } } }, /policy\.backend\.board needs "owner" and a numeric "number"/);
    bad({ backend: { repo: 'self', status: 'In ' + String.fromCharCode(96) + 'review' } }, /policy\.backend\.status must be "same-as-ticket" or a column name/);
    bad({ backend: { repo: 'self', status: 'In review' } }, /policy\.backend\.status needs a board/, (p) => { p.git.tickets = {}; return p; });
    bad({ backend: { repo: 'self', board: { owner: 'acme-co', number: 2 }, status: 'same-as-ticket' } }, /"same-as-ticket" needs git\.tickets\.board/, (p) => { p.git.tickets = {}; return p; });
    const ok = run((p) => { p.policy = { backend: { repo: 'acme/api', labels: ['backend'], board: { owner: 'acme-co', number: 2 }, status: 'Todo' } }; return p; });
    assert.equal(ok.status, 0, ok.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the decision sheet has Needs you first, then Decided by policy, then Checked by machines', () => {
  const def = bootstrapRepo();
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    for (const want of ['.claude/decision-policy.md', '## Step 3: Sort the items by the policy', '**Example, step by step:**', '(recommended)', '**The options:**', '**Why A:**',
      'Decided in the plan: ', 'Only the Needs you items count', 'Needs you: none.', 'keep the new line unticked', 'its body wins over the file', 'gh issue view <n>',
      'is not a separate item']) {
      assert.ok(sheet.includes(want), want);
    }
    for (const bad of ['Your decisions', 'kind-6', 'kind 5']) assert.ok(!sheet.includes(bad), bad);
    // the status: only Needs you items, or a policy line the owner unticked, make it red
    const status = between(sheet, '## Step 4: Status', '## Step 5:');
    assert.ok(status.includes('🔴 one or more Needs you items'));
    assert.ok(status.includes('a Decided by policy line that the owner unticked'));
    // the frontmatter is plain key: value lines; a second ": " in a description would break the YAML
    const front = between(sheet, '---\n', '\n---');
    for (const line of front.split('\n').filter((l) => l.startsWith('description:'))) {
      assert.ok(!line.slice('description: '.length).includes(': '), line);
    }
    const shape = sheetShape(sheet);
    const lines = shape.split('\n');
    assert.equal(lines.find((l) => l.startsWith('## ')), '## Needs you');
    // GitHub shows each part of a Needs you item as its own paragraph: a blank line, then 2 spaces.
    // No blank line joins the lines into one paragraph; 6 spaces after a blank line is a code block.
    // the owner decides from one overview table and one answer line; each item is a short box with its explanation folded at 2 spaces
    assert.ok(shape.includes('\n\n| # | Question, in short | Option A (what the PR does now) | Option B |\n| --- | --- | --- | --- |\n| 1 |'), 'the overview table, after a blank line');
    assert.ok(shape.includes('\n\n✔ Tick a box = keep option A. Nothing else to do. ✘ Option B = write the number and B in the plan chat (💬), for example `1B`.'), 'one answer line for all items');
    assert.ok(shape.indexOf('| 1 |') < shape.indexOf('- [ ] 1.'), 'the table comes before the boxes');
    assert.ok(!shape.includes('  ✔ Tick'), 'no action lines repeated in each item');
    assert.ok(shape.includes('Keep it?\n\n  <details><summary>Why, with an example</summary>\n\n  **The facts.**'), 'a blank line, then the fold, then the facts at 2 spaces');
    assert.ok(shape.includes('(src/…:88)\n\n  </details>'), 'the fold closes inside the item');
    assert.ok(!shape.includes('Tick a box to keep option A'), 'the path to merge replaces the old last line');
    // the path to merge: a status that says what is left, then numbered steps, never a checkbox (the CI check counts boxes)
    const need = shape.slice(shape.indexOf('## Needs you'), shape.indexOf('- [ ] 1.'));
    assert.ok(need.includes('Status: 🔴 1 question, then merge'));
    assert.ok(need.includes('Your path to merge:\n1. Answer the 1 question below.'));
    assert.ok(need.includes('2. The "Decision Sheet" check turns green by itself after your last tick.'));
    assert.ok(need.includes('3. Merge. Then do the steps in the "After merge" box below.'));
    assert.ok(status.includes('`Status: 🟢 nothing to answer, ready to merge`'));
    assert.ok(status.includes('never a checkbox: the CI check counts each box'));
    assert.ok(shape.includes('\n\n  **The options:**\n  - **A: '), 'the options are a list after a blank line');
    assert.ok(!/^ {6}\S/m.test(shape), 'no line of the shape is indented 6 spaces');
    const iNeed = shape.indexOf('## Needs you'), iPolicy = shape.indexOf('## Decided by policy'), iMachines = shape.indexOf('## Checked by machines');
    assert.ok(iNeed >= 0 && iNeed < iPolicy && iPolicy < iMachines, `${iNeed} ${iPolicy} ${iMachines}`);
    const before = shape.slice(0, iPolicy);
    for (const l of lines.filter((x) => /^- \[ \] \d+\./.test(x))) assert.ok(before.includes(l), l);
    for (const l of shape.slice(iPolicy, iMachines).split('\n').filter((x) => x.startsWith('- ['))) assert.match(l, /^- \[x\] \d+\./);
    for (const l of lines) assert.doesNotMatch(l, /^\s+- \[[ x]\]/);
    assert.ok(!between(sheet, '## Step 3:', '## Step 5:').includes('—'), 'no em dash in Steps 3 and 4');
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

test('the CI check counts one open box in the sheet shape, and none after the owner ticks it', () => {
  const def = bootstrapRepo();
  try {
    const yml = readF(def.repo, '.github/workflows/decision-sheet.yml');
    const openRe = /grep -E '([^']+)'/.exec(yml)?.[1];
    const doneRe = /grep -cE '([^']+)'/.exec(yml)?.[1];
    assert.ok(openRe && doneRe, 'the workflow greps');
    const count = (body, re) => body.split('\n').filter((l) => new RegExp(re).test(l)).length;
    const body = 'Summary\n\n' + sheetShape(skillOf(def.repo, 'decision-sheet')) + '<!-- decision-sheet:end -->\n';
    assert.equal(count(body, openRe), 1);
    assert.equal(count(body, doneRe), 3);
    const ticked = body.replace(/^- \[ \] 1\./m, '- [x] 1.');
    assert.equal(count(ticked, openRe), 0);
    assert.equal(count(ticked, doneRe), 4);
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

test('the decision sheet is written through a temp file and the report keeps its Timeline lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const pipe = pipelineOf(repo);
    const doc = readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
    const check = doc.slice(doc.indexOf('The **sheet check**'), doc.indexOf('A resume finds no `decision sheet: done` entry'));
    for (const want of ['a `decision sheet: written` line after the newest `decision sheet: start` line', 'write the Timeline line `decision sheet: start` with `node .claude/scripts/run-report.mjs timeline`',
      'never write the `--out` file empty', '`decision sheet: written — <file>`']) assert.ok(check.includes(want), want);
    assert.ok(!pipe.includes('write the `--out` file empty with the Write tool'));
    const protocol = readF(repo, '.claude/skills/skill-auto-pipeline/SKILL.md');
    const section = protocol.slice(protocol.indexOf('## Report protocol'), protocol.indexOf('\n## ', protocol.indexOf('## Report protocol') + 3));
    assert.ok(section.includes('Never remove or rewrite a Timeline line'), section);
    const sheet = readF(repo, '.claude/skills/decision-sheet/SKILL.md');
    assert.ok(sheet.includes('run-report.mjs sheet --from <out>.tmp --out <out>'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pipeline applies the policy first, only with the decision-sheet module', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const pipe = pipelineOf(def.repo);
    for (const want of ['**Decision policy.**', 'Apply the policy first.', 'policy: <kind>: A (<question title>)', 'Decided by policy: <kind>.', '## Decisions taken for the owner',
      'apply the policy now', 'policy: file missing', 'is the Needs you kind `open decision`', 'BLOCKED: decision sheet (<reason>)', 'decision sheet: failed (',
      '(the Needs you items)', 'needs you: <kind>', 'also when that is not option A',
      // an old sheet file never passes the sheet check (codex F6)
      'write the Timeline line `decision sheet: start`']) {
      assert.ok(pipe.includes(want), want);
    }
    assert.ok(!pipe.includes('A sheet failure without a changed file never blocks the run'));
    const item1 = between(pipe, '1. **Apply the policy first.**', '2. **The questions that are left:**');
    assert.ok(!item1.includes('—'), 'no em dash in the new item');
    const off = pipelineOf(noSheet.repo);
    for (const bad of ['decision-policy', 'Apply the policy first', 'policy: <kind>', 'applies the policy']) assert.ok(!off.includes(bad), bad);
    assert.ok(off.includes('If it reports open questions, go to **Needs decision** (`needs-decision.md`).'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the sheet text points to the plan chat, and the Codex line has no "add it later" part', () => {
  const def = bootstrapRepo();
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    assert.ok(sheet.includes('Option B = write the number and B in the plan chat (💬)'));
    assert.ok(sheet.includes('Untick a line that you do not agree with, and say why in the plan chat (💬).'));
    assert.ok(sheet.includes('⏭ Codex: skipped (<reason>).\n'), 'the Codex line ends at the reason');
    assert.ok(!sheet.includes('add it later'));
    // the pipeline's final report and the finish step's rebuild rule replace the old /pr-feedback steps
    assert.ok(pipelineOf(def.repo).includes('Disagree with something? Answer in the plan chat (💬): the follow-up ships the change to this PR.'));
    assert.ok(skillOf(def.repo, 'skill-6-finish').includes('Keep the owner\'s ticks and unticks by box text: a box whose text did not change keeps its state from the live PR body, and a Decided by policy line that the owner unticked stays unticked.'));
    const yml = readF(def.repo, '.github/workflows/decision-sheet.yml');
    assert.ok(yml.includes('Tick each box you agree with, or answer in the plan chat.'));
    assert.ok(yml.includes('"Decided by policy" line the owner unticked'));
  } finally { rmSync(def.dir, { recursive: true, force: true }); }
});

test('no rendered file names pr-feedback, with every module on and with the sheet module off', () => {
  const all = bootstrapRepo((p) => { p.modules['contracts-jump'] = true; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [all, noSheet]) {
      assert.ok(!existsSync(path.join(r.repo, '.claude/skills/pr-feedback/SKILL.md')));
      // every file, the answers file too (the example has no pr-feedback key any more)
      for (const f of renderedFiles(r.repo)) assert.ok(!readFileSync(path.join(r.repo, f), 'utf8').includes('pr-feedback'), f);
    }
  } finally {
    for (const r of [all, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('a retired module name is accepted: true or false, and an unknown name still fails', () => {
  assert.deepEqual(render.RETIRED_MODULES, { 'pr-feedback': ['.claude/skills/pr-feedback/SKILL.md'] });
  assert.ok(!render.MODULES.includes('pr-feedback'));
  for (const v of [true, false]) {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.modules['pr-feedback'] = v;
    assert.deepEqual(render.checkParams(p), [], String(v));
  }
  const bad = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  bad.modules.nope = true;
  assert.ok(render.checkParams(bad).some((e) => /modules\.nope is not a known module/.test(e)));
});

test('the render hash ignores a retired module key', () => {
  const off = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  off.modules['pr-feedback'] = false;
  const none = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  delete none.modules['pr-feedback'];
  assert.equal(render.renderHash(off, null), render.renderHash(none, null));
});

test('a retired file is a retired orphan; --apply keeps the file and drops the retired key', () => {
  const { dir, repo, stage } = bootstrapRepo();
  try {
    const answers = path.join(repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(answers, 'utf8'));
    p.modules['pr-feedback'] = true;
    writeFileSync(answers, JSON.stringify(p, null, 2) + '\n');
    assert.equal(JSON.parse(readFileSync(answers, 'utf8')).modules['pr-feedback'], true);
    const rel = '.claude/skills/pr-feedback/SKILL.md';
    const file = path.join(repo, rel);
    const rowOf = () => {
      const r = node('render.mjs', ['.', '--upgrade', '--json', '--stage', stage], repo);
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout).files.find((f) => f.path === rel);
    };
    assert.equal(rowOf(), undefined, 'no row without the file');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, 'an old skill of Ana Example\n');
    const row = rowOf();
    assert.equal(row.status, 'orphan');
    assert.equal(row.retired, true);
    assert.equal(row.note, 'the pr-feedback module was removed from the templates; the upgrade deletes this file');
    // a dangling symlink in place of the file: the row is there, and its note says delete it by hand
    rmSync(file);
    symlinkSync('/nonexistent-target', file);
    const linked = rowOf();
    assert.equal(linked.retired, true);
    assert.match(linked.note, /is a symlink or lies under one: delete it by hand/);
    rmSync(file);
    writeFileSync(file, 'an old skill of Ana Example\n');
    const a = node('render.mjs', ['.', '--upgrade', '--apply', 'new', '--stage', stage], repo);
    assert.equal(a.status, 0, a.stderr);
    assert.ok(existsSync(file), 'render never deletes a file');
    const after = JSON.parse(readFileSync(answers, 'utf8'));
    assert.ok(!Object.hasOwn(after.modules, 'pr-feedback'));
    assert.equal(after.modules.codex, true, 'the other module keys stay');
    assert.equal(after.modules['contracts-jump'], false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the follow-up rule writes the owner answer into the plan and ships it, only with the sheet module', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const want = ["from the owner's answer in the plan chat. Decided by the owner.", 'under `## Decisions taken for the owner`',
      'replace it, so the newest answer wins', 'goes back to the option the PR ships after an earlier', 'Such a turn is not an answer-only turn'];
    const rule = (r) => readF(r.repo, '.claude/skills/skill-5-ship/follow-ups.md');
    const on = rule(def);
    for (const w of want) assert.ok(on.includes(w), w);
    const line = on.split('\n').find((l) => l.includes('Decided by the owner.'));
    assert.ok(line.startsWith('- An answer that picks another option'), line);
    assert.ok(on.indexOf('Decided by the owner.') < on.indexOf('\n- Commit by path.'), 'the answer line comes before the commit step');
    const off = rule(noSheet);
    for (const w of want) assert.ok(!off.includes(w), w);
    assert.ok(!pipelineOf(noSheet.repo).includes('Disagree with something?'), 'no sheet, no Disagree line');
    for (const r of [on, off]) assert.ok(!r.includes('pr-feedback'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('clear fixes outside the plan are fixed in the loop, also older defects', () => {
  const web = bootstrapRepo(webUi);
  const def = bootstrapRepo();
  const no = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  try {
    const t = skillOf(web.repo, 'skill-3-test');
    for (const want of ['**Outside the plan, with one clear small fix**', 'too large for this PR', 'follow the bullet "Outside the plan, with one clear small fix" below']) assert.ok(t.includes(want), want);
    assert.ok(!t.includes('do not fix it. List it as a known limit.'));
    const SENT = 'also when the defect is older than this branch';
    const times = (s) => s.split(SENT).length - 1;
    const v = skillOf(def.repo, 'skill-4-verify');
    assert.equal(times(v), 2);
    assert.ok(v.includes('findings that have one clear fix (Step 1)'));
    assert.equal(times(skillOf(no.repo, 'skill-4-verify')), 1);
    // an old test that checks the wrong behavior is changed, not a reason to undo a right fix
    const EXC = 'Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix.';
    for (const s of [t, v, skillOf(no.repo, 'skill-4-verify')]) {
      assert.ok(s.includes(EXC), 'the exception is there');
      assert.equal(s.split('is undone').length, s.split(EXC).length, 'every undo rule has the exception');
    }
    assert.ok(v.includes('Fix a failure before the Codex part, or undo the fix as item 3 says.'));
    assert.ok(skillOf(no.repo, 'skill-4-verify').includes('Fix a failure before the next round, or undo the fix as item 3 says.'));
    for (const r of [web, def, no]) for (const s of ['skill-3-test', 'skill-4-verify']) assert.ok(!skillOf(r.repo, s).includes('"other repo"'), s);
  } finally {
    for (const r of [web, def, no]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the skill-5-ship browser-test rebuild of the sheet runs no second Codex review', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    assert.match(ship, /build the sheet again first: read `\.claude\/skills\/decision-sheet\/SKILL\.md` and follow it with the rebuild arguments of Step 2 \(`--base`, `--plan`, `--report`, the same `--out` and `--no-codex`\), and copy the Codex line and the Codex questions from the old sheet into the new one/);
    // the merge rebuild passes the plan and the report, so the policy sorts a merge side; it is not always a question
    const merge = between(ship, '## Step 2', '## Step 3');
    assert.ok(merge.includes('`--plan .plans/done/<plan-file>` (when the branch has a plan), `--report <path>` (unattended)'), 'the merge rebuild passes --plan and --report');
    assert.ok(merge.includes('the policy table gives it its kind (`choice nobody planned`, or `no rule` when the side does not match the plan)'));
    assert.ok(!merge.includes('becomes a question ("choice nobody planned")'), 'the old rule is gone');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run-usage.mjs ships as a core script: executable, its self-test passes, a Commands row and allow rules', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['run-usage.mjs', 'run-usage.selftest.mjs']) {
      const p = path.join(repo, '.claude/scripts', f);
      assert.ok(existsSync(p), f);
      assert.ok(statSync(p).mode & 0o100, `${f} is not executable`);
    }
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/run-usage.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) {
      assert.ok(readF(repo, f).includes('| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |'), f);
      assert.ok(readF(repo, f).includes('| Test run-usage.mjs | `node --test .claude/scripts/run-usage.selftest.mjs` |'), f);
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes('Bash(node .claude/scripts/run-usage.mjs *)'));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/run-usage.selftest.mjs)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- a follow-up turn on an open PR ends clean ----
// the "Follow-ups on an open PR" rule of the rendered AGENTS.md, up to the next Git bullet,
// followed by its closing steps in .claude/skills/skill-5-ship/follow-ups.md
const followUpRule = (repo) => {
  const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
  const start = agents.indexOf('- **Follow-ups on an open PR');
  assert.ok(start >= 0, 'the follow-up rule is missing');
  return agents.slice(start, agents.indexOf('\n- Merge style', start)) + '\n'
    + readFileSync(path.join(repo, '.claude/skills/skill-5-ship/follow-ups.md'), 'utf8');
};

test('follow-up rule: a web project with tickets and the sheet gets every closing step, in order', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const rule = followUpRule(repo);
    const want = [
      'and `git push origin <branch>`, in the order of the steps of `.claude/skills/skill-5-ship/follow-ups.md`',
      'Before the first such turn, read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its steps, in order.',
      '--body-file <file>',
      'This rule overrides',
      'it still runs the state check before its PR body edit',
      'two tabs',
      'no browser test: no screen changed',
      '`/skill-3-test` Step 2.5',
      "also when the plan's Browser test section is `None` or names other screens",
      'the siblings are the other screens that use the same changed component',
      '`gh pr view <number> --json state --jq .state`',
      'Not `OPEN`, or the command fails: push nothing, post nothing, edit no PR body',
      'A failed push, post or body edit stops the remote steps after it',
      '`follow-up pending: <short sha>',
      'reuses that commit',
      'writes `no commit` in place of the sha',
      'is a code change: build and check that option first, then tick its box',
      "each ticket of the plan's **Tickets** line",
      "the way `/skill-5-ship` Step 4 does, also when the plan's Browser test section is `None`",
      'answers an open question of the PR (for example a decision box)',
      'No Tickets line',
      '<!-- follow-up-evidence plan=',
      'Before a retry',
      'when the read fails, post nothing, stop the remote steps after it and keep the pending line',
      'runs this state check again before its first remote write',
      'keep every other line and every tick',
      'put back a tick',
      'cannot be seen',
      'Never untick',
      '(append `fixed in <short sha>`)',
      '(append `answered: <the answer>`)',
      'Change no other box.',
      'never tick a box that still needs the owner',
      'Update the run report',
      '`Done:`', '`Open:`', '`Who acts:`',
    ];
    for (const w of want) assert.ok(rule.includes(w), w);
    // AGENTS.md keeps the trigger and the pointer; the steps are only in follow-ups.md
    const agents = readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    for (const w of ['Commit by path.', 'Update the run report', 'End with one short block']) assert.ok(!agents.includes(w), `AGENTS.md has no ${w}`);
    assert.ok(!readFileSync(path.join(repo, '.claude/skills/skill-5-ship/follow-ups.md'), 'utf8').includes('@@'));
    assert.ok(rule.includes('the routes, the siblings and the findings follow this step, not the table or items 4 and 5'));
    // the steps are in the fixed order
    const order = ['ends with these steps, in this order', '`/skill-3-test` Step 2.5', 'Commit by path.', '--jq .state', '- Push: `git push origin <branch>`', "each ticket of the plan's **Tickets** line", 'Read the live PR body', 'In that edit, tick', 'Update the run report', 'End with one short block'];
    const idx = order.map((o) => rule.indexOf(o));
    for (let i = 0; i < idx.length; i++) assert.ok(idx[i] >= 0, order[i]);
    for (let i = 1; i < idx.length; i++) assert.ok(idx[i - 1] < idx[i], `${order[i - 1]} before ${order[i]}`);
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: no browser test, no tickets and no sheet keep only the generic steps', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; p.modules['decision-sheet'] = false; return p; });
  try {
    const rule = followUpRule(repo);
    for (const w of ['Run the scoped tests and the check-only lint for the touched files (the `AGENTS.md` rule **Follow-ups on an open PR**).', '--jq .state', '- Push: `git push origin <branch>`', 'Read the live PR body', 'Update the run report', '`Who acts:`']) assert.ok(rule.includes(w), w);
    for (const w of ['Step 2.5', 'follow-up-evidence', 'In that edit, tick']) assert.ok(!rule.includes(w), w);
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: the compaction text names the closing steps and the script still parses', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    for (const { repo } of [web, plain]) {
      const file = path.join(repo, '.claude/scripts/auto-pipeline.sh');
      const src = readFileSync(file, 'utf8');
      assert.ok(src.includes('A later turn that changes code or answers an open question of the PR ends with the steps of .claude/skills/skill-5-ship/follow-ups.md (read it first).'));
      assert.ok(!src.includes('"Follow-ups on an open PR"'), 'the compaction text no longer names the AGENTS.md section');
      assert.ok(!src.includes('@@IF'));
      const r = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    }
    // the browser-test line only for a project with a browser test
    const read = (repo) => readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    assert.ok(read(web.repo).includes('A code-review fix that changes a screen gets a new browser test'));
    assert.ok(!read(plain.repo).includes('A code-review fix that changes a screen gets a new browser test'));
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
});

test('follow-up rule: tickets and the sheet without a browser test drop the browser and ticket steps and keep the tick step', () => {
  // the default example: tickets.evidence true, the sheet module on, appUrl empty (no browser test)
  const { dir, repo } = bootstrapRepo();
  try {
    const rule = followUpRule(repo);
    assert.ok(!rule.includes('Step 2.5'));
    assert.ok(!rule.includes('follow-up-evidence'));
    assert.ok(rule.includes('In that edit, tick'));
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: a browser test without tickets keeps the browser step and drops the ticket step', () => {
  const { dir, repo } = bootstrapRepo((p) => { p = webUi(p); p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; return p; });
  try {
    const rule = followUpRule(repo);
    assert.ok(rule.includes('`/skill-3-test` Step 2.5'));
    assert.ok(!rule.includes('follow-up-evidence'));
    assert.ok(!readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('@@'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('follow-up rule: skill-5-ship and the after-PR rule keep ticked boxes and update the run report', () => {
  const on = bootstrapRepo();
  const off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const ship = readFileSync(path.join(on.repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8');
    const after = ship.slice(ship.indexOf('## After the ship'));
    assert.ok(after.includes('Read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its closing steps.'));
    assert.ok(ship.includes('update the PR body and the run report'));
    assert.ok(ship.includes('A rebuild keeps each box that a chat follow-up ticked'));
    assert.ok(ship.includes('read those boxes from the live PR body (`gh pr view <number> --json body --jq .body`), not from the sheet file'));
    const shipOff = readFileSync(path.join(off.repo, '.claude/skills/skill-5-ship/SKILL.md'), 'utf8');
    assert.ok(shipOff.includes('so they show the current state'));
    assert.ok(!shipOff.includes('A rebuild keeps each box'));
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('follow-up rule: skill-1-plan checks a sibling, live data and old data', () => {
  const web = bootstrapRepo(webUi);
  const plain = bootstrapRepo();
  try {
    const read = (repo) => readFileSync(path.join(repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    for (const s of [read(web.repo), read(plain.repo)]) {
      for (const w of ['**Reuse a sibling.**', '**Live data.**', '**Old data.**', 'ask the owner in the Question queue', 'rewrites no data',
        '- [ ] A sibling that already solves this is made shared, not copied',
        '- [ ] Data with events on a changed screen has a listener step',
        '- [ ] Each fix-up for old data has evidence that production has such data, and an unknown is an owner question']) assert.ok(s.includes(w), w);
      assert.equal(s.split('**Live data.**').length, 2, 'one Live data bullet');
    }
    assert.ok(read(web.repo).includes('checks the update in a second tab'));
    assert.ok(!read(plain.repo).includes('checks the update in a second tab'));
    assert.ok(read(plain.repo).includes("say why in the plan's **Context** section"));
  } finally {
    rmSync(web.dir, { recursive: true, force: true });
    rmSync(plain.dir, { recursive: true, force: true });
  }
  // a renamed Context section is named in the Old data bullet
  const renamed = bootstrapRepo((p) => ({ ...p, rules: { ...p.rules, planSections: { context: 'Background' } } }));
  try {
    const s = readFileSync(path.join(renamed.repo, '.claude/skills/skill-1-plan/SKILL.md'), 'utf8');
    assert.ok(s.includes("say why in the plan's **Background** section"));
  } finally { rmSync(renamed.dir, { recursive: true, force: true }); }
});

// the `- **Browser test:**` bullet of Step 4 (Summary) of skill-3-test: Step 2.5 has the same strings, so read only this line
const summaryBrowserLine = (t3) => {
  const summary = t3.slice(t3.indexOf('## Step 4 — Summary'));
  const line = summary.split('\n').find((l) => l.startsWith('- **Browser test:**'));
  assert.ok(line, 'the Summary has a Browser test bullet');
  return line;
};

test('a browser-test project: Step 2.5 runs each round in a new browser-tester agent, reads the flow library and has the fallbacks', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const t3 = skillOf(repo, 'skill-3-test');
    const step = between(t3, '## Step 2.5', '## Step 3');
    for (const want of [
      '**Run the test in the browser-tester agent.**',
      '`subagent_type: "browser-tester"`',
      '`model: "sonnet"`',
      'one per round',
      'browser-usability-test/projects/acme-api/flows/',
      'the `flows` list that `profile.mjs resolve` prints',
      'When the subagent reports a refused command, run that round yourself',
      'It saves a script that another run can use into `flows/` and updates `flows/INDEX.md`',
      "the next round's subagent retests that screen",
      'at most 2 rounds',
      'still failing after 2 rounds',
      'does not count as a round',
      'try once more',
      'the results and findings of round 1 stay',
      'not retested (<reason>)',
      'not tested (budget)',
      'item 4 does not fix it',
      'incomplete: <k> items not tested',
      'fixed, not retested',
      '(in round 2, item 5 decides)',
      'general-purpose fallback, no budget',
      'git diff --name-status',
      'the scope of this call',
      'only when the compare mode has the old code',
      'has no item that starts with `not tested (budget):`',
      'the `not tested (budget):` items of round 1 also go to that line',
      'write no `not tested (budget):` items',
      'a round that you run yourself after a refused command',
      'that such a round 2 did not report as tested stays',
      'When the browser-tester agent is missing',
      // the replay round (plan 2 of the browser test diet)
      '**Round 2 starts with the replay.**',
      'scripts/replay.mjs run',
      '--items <items.json> --retest',
      'A browser-tester agent runs round 2 only when',
      'has no replay entry',
      'run the replay once more with `--retest <the findings of the repaired scripts>`',
      'The replay and its repair round are one round',
      'An output with no `replay:` summary line, or exit 2',
      'gets one more replay',
      'side effect of the last fix',
      'run `compare.mjs <items.json>` with `QA_RUN_SLUG=<plan slug>`',
      '`QA_DIR=<the QA_DIR of round 1>`',
      'its `broken`, `not decided` and `no replay` lines',
    ]) assert.ok(step.includes(want), want);
    assert.ok(!step.includes('and retest that screen'), 'the session no longer retests the screen itself');
    assert.ok(!step.includes('at most 3 rounds'), 'the cap is 2 rounds');
    assert.ok(!step.includes("the tester's `notTested` list is empty"), 'only the budget items start a round');
    const line = summaryBrowserLine(t3);
    for (const want of ['incomplete: <k> items not tested', 'fixed, not retested', 'the replay line of the last round that packed', '`items: <absolute path of items.json>`']) assert.ok(line.includes(want), `summary (tickets): ${want}`);
    const phase = readF(repo, '.claude/skills/skill-auto-pipeline/phase-implement-test.md');
    for (const want of ['after 2 rounds', 'incomplete: <k> items not tested', 'browser test incomplete: <item>',
      'the replay line and its `items:` line', 'first remove the earlier replay line and its `items:` line',
      'browser test not retested: <finding> (<reason>)', 'first remove the earlier',
      'the earlier `incomplete: <k> items not tested` line under `## Browser test`', 'none when this run tested every item',
      'never stop the run at `NEEDS DECISION`']) assert.ok(phase.includes(want), `phase-implement-test: ${want}`);
    assert.ok(!phase.includes('after 3 rounds'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an incomplete browser test reaches the owner: decision sheet, finish and follow-ups', () => {
  const tickets = bootstrapRepo(webUi);
  const noTickets = bootstrapRepo((p) => { p = webUi(p); p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; return p; });
  try {
    for (const { repo } of [tickets, noTickets]) {
      const sheet = skillOf(repo, 'decision-sheet');
      for (const want of [
        "the report's `## Browser test` section has no `incomplete: <k> items not tested` line",
        'is its own Needs you item, not a second one of this line',
        'items not tested (an `incomplete` line)',
        'and the `incomplete: <k> items not tested` line when there is one',
        'they are the one Needs you item of the Browser test line',
        // F8: a not-retested Open items line and its browser-test finding give one item, not two
        'each one is the item of its browser-test finding, so give that finding one item that names the reason, not a second item',
        'the finish rerun tested those items, so the `incomplete` line no longer counts',
      ]) assert.ok(sheet.includes(want), `decision-sheet: ${want}`);
      const finish = skillOf(repo, 'skill-6-finish');
      for (const want of ['browser test on the merged tree incomplete: <k> items not tested',
        '- browser: needs you (browser test on the merged tree incomplete:',
        '- browser: tested on the merged tree (no item not tested)',
        'it replaces the `- browser:` line of an earlier session',
        'When the round ran in the browser-tester agent',
        'write no `- browser:` line and keep the earlier one',
        // the finish rerun replays first
        'replay first', '--retest <the findings that the report marks fixed>', '--items <the items: path of that section>',
        'QA_APP_URL=<URL of the merged tree>', 'Open the after shots of each `look:` line',
        'Then run `compare.mjs <the items: path of that section>` again with `QA_RUN_SLUG=<plan slug>`',
        'node /Users/ana/.claude/skills/browser-usability-test/scripts/replay.mjs run <path> --items',
        '- browser-new: needs you (new findings on the merged tree:', 'also when no agent ran',
        'set its `result` in that `items.json` as section 8 of the skill says',
        '`QA_DIR=<the folder two levels above replay.json>`', '`--dir=<qaDir>` for each other `qaDir` of `replay.json`',
        '- browser-new: no new findings on the merged tree', 'replaces the `- browser-new:` line of an earlier finish',
        'no `- browser:` line is written (the earlier one stays)',
        'or the report has an `incomplete: <k> items not tested` line',
        'stop the server and clean up as Step 2.5 item 6 says']) assert.ok(finish.includes(want), `skill-6-finish: ${want}`);
      const followUps = readF(repo, '.claude/skills/skill-5-ship/follow-ups.md');
      for (const want of ['--retest <the fixed findings>', 'no agent runs', 'QA_APP_URL=<URL of this tree>', '--items <the items: path of the run report>', 'node /Users/ana/.claude/skills/browser-usability-test/scripts/replay.mjs run <path> --items', 'set each `result` in that `items.json`', '`QA_DIR=<the folder two levels above replay.json>`']) assert.ok(followUps.includes(want), `follow-ups: ${want}`);
      assert.ok(readF(repo, '.claude/skills/skill-auto-pipeline/phase-verify.md')
        .includes('lines of the Test phase are not such items'), 'phase-verify: the browser lines never go to needs-decision.md');
      assert.ok(bodyBlock(skillOf(repo, 'skill-5-ship')).includes('fixed in <short sha>, not retested:'), 'skill-5-ship: fixed, not retested');
      // with the sheet, the sheet item names the untested items: no second open line in Findings
      assert.ok(!bodyBlock(skillOf(repo, 'skill-5-ship')).includes('- Browser test incomplete: <item>'), 'skill-5-ship with the sheet');
      assert.ok(readF(repo, '.claude/skills/skill-5-ship/follow-ups.md').includes('browser test incomplete: <item>'), 'follow-ups');
      const fast = readF(repo, '.claude/skills/skill-auto-pipeline/phase-fast.md');
      for (const want of ['incomplete: <k> items not tested', 'browser test incomplete: <item>',
        'browser test not retested: <finding> (<reason>)', 'first remove the earlier',
        'the earlier `incomplete: <k> items not tested` line under `## Browser test`', 'none when this run tested every item',
        'never stop the run at `NEEDS DECISION`', 'with the replay line and its `items:` line', 'first remove the earlier replay line and its `items:` line'])
        assert.ok(fast.includes(want), `phase-fast: ${want}`);
      assert.doesNotMatch(sheet + finish + fast, /@@/);
    }
    const line = summaryBrowserLine(skillOf(noTickets.repo, 'skill-3-test'));
    assert.ok(!line.includes('before/after pairs'), 'the no-ticket bullet');
    for (const want of ['incomplete: <k> items not tested', 'fixed, not retested']) assert.ok(line.includes(want), `summary (no tickets): ${want}`);
  } finally {
    rmSync(tickets.dir, { recursive: true, force: true });
    rmSync(noTickets.dir, { recursive: true, force: true });
  }
});

test('without the sheet module, the PR body lists the untested browser items as open Findings lines', () => {
  const noSheet = bootstrapRepo((p) => { p = webUi(p); p.modules['decision-sheet'] = false; return p; });
  const noBrowser = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const block = bodyBlock(skillOf(noSheet.repo, 'skill-5-ship'));
    const findings = block.slice(block.indexOf('## Findings'), block.indexOf('## Architecture'));
    for (const want of ['- Browser test incomplete: <item>', '- Browser test not retested: <finding>. Why: <reason>',
      'they never go under `## Needs you`']) assert.ok(findings.includes(want), `Findings: ${want}`);
    assert.doesNotMatch(block, /@@/);
    assert.ok(!bodyBlock(skillOf(noBrowser.repo, 'skill-5-ship')).includes('Browser test incomplete'), 'no browser test, no line');
  } finally {
    rmSync(noSheet.dir, { recursive: true, force: true });
    rmSync(noBrowser.dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// the PR body leads with the evidence: Summary with its links line, Needs you, After merge, Findings, Architecture, Checks
// ---------------------------------------------------------------------------
// the Step 5 body block of skill-5-ship: from "Sections:" to the next step (Step 5.5 only with a browser test)
const bodyBlock = (ship) => between(ship, 'Sections:', ship.includes('## Step 5.5') ? '## Step 5.5' : '## Step 6');
const BODY_ORDER = [/^## Summary$/m, /^Tickets: #<n>, #<m> · Report page: /m, /^## Needs you$/m, /^## After merge$/m, /^## Findings$/m, /^## Architecture$/m, /^Checks: all passed$/m, /<summary>Checks and details<\/summary>/];

test('the PR body has the owner order, with the sheet in two parts and the old sections in the details block', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    const at = BODY_ORDER.map((re) => block.search(re));
    for (let i = 0; i < at.length; i++) assert.ok(at[i] >= 0, `missing ${BODY_ORDER[i]}`);
    for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] < at[i], `${BODY_ORDER[i - 1]} before ${BODY_ORDER[i]}`);
    // no Screens section: one links line (tickets + report page), and the Done when results with their Evidence links in the details block
    assert.doesNotMatch(block, /^## Screens$/m);
    assert.ok(!block.includes('### <k>.'), 'no Done when block outside the details block');
    const links = between(block, 'Tickets: #<n>, #<m>', '## Needs you');
    assert.ok(links.includes('Report page:'), 'the links line links the report page');
    assert.ok(!links.includes('!['), 'no image line');
    assert.ok(!links.includes('user-attachments'), 'no uploaded picture URL');
    assert.ok(links.includes('Never copy an image line into the PR body'));
    const doneWhen = between(block, '### Done when', '</details>');
    assert.ok(doneWhen.includes('Evidence: <comment link from Step 4>'), 'each Done when line links the ticket comment');
    assert.ok(block.indexOf('### Done when') > block.indexOf('<summary>Checks and details'), 'Done when is in the details block');
    // the last step of the path points to the After merge box; the steps are only in the box, a GitHub alert
    assert.ok(block.includes('Change only the last step of the path'));
    assert.ok(block.includes('`Merge, then do the <n> step(s) in the "After merge" box below.`'));
    assert.ok(block.includes('Never write the steps themselves into the path'));
    assert.ok(between(block, '## After merge', '## Findings').includes('> [!IMPORTANT]\n> Do these steps by hand after you merge:\n> - <step>'), 'the After merge box');
    const part1 = block.indexOf('<!-- decision-sheet:start v1 -->');
    const part2 = block.indexOf('<!-- decision-sheet:start v1 part=2 -->');
    assert.ok(part1 >= 0 && part1 < block.search(/^## Findings$/m), 'part 1 before Findings');
    assert.ok(part2 > block.indexOf('<summary>Checks and details'), 'part 2 inside the details block');
    // part 2 ends before the block closes, so the policy items stay folded (test review B3)
    const end2 = block.indexOf('<!-- decision-sheet:end -->', part2);
    assert.ok(end2 > part2 && end2 < block.indexOf('</details>'), 'part 2 ends inside the details block');
    // the visible Checks line names failures and skips; a failure is never hidden in the block (test review B5)
    assert.ok(block.includes('`Checks: <n> failed: <names>`'));
    assert.ok(block.includes('A failure is never only inside the block below'));
    // the ticket lines are under After merge, after its box and before Findings (test review B17)
    const tickets = block.indexOf('To be closed after staging QA: #<n>');
    assert.ok(tickets > block.indexOf('> - <step>') && tickets < block.search(/^## Findings$/m), 'ticket lines under After merge');
    // Architecture comes from the diff; Findings lines have a fixed shape (test review B18)
    assert.ok(between(block, '## Architecture', 'Checks: all passed').includes('git diff --name-status origin/<base>...HEAD'));
    assert.ok(between(block, '## Findings', '## Architecture').includes('`- F<n> fixed in <short sha>: <gist> (<file:line>)`'));
    assert.doesNotMatch(block, /^## (Verification|Changes|Code review|Open points|Browser test)$/m);
    // the dashboard PR tab takes the first ## heading inside the first marked part as its decisions box
    const fromPart1 = block.slice(part1);
    const needs = fromPart1.search(/^## Needs you$/m);
    assert.ok(needs > 0, 'the Needs you heading is after the start marker');
    assert.doesNotMatch(fromPart1.slice(0, needs), /^## /m, 'no other heading between the marker and Needs you');
    // a plan without a browser test still gets its Done when results, in the details block
    assert.match(block, /^### Done when$/m, 'the heading has no condition text in it');
    assert.ok(!block.includes('Write this section only when'), 'Done when is always written');
    assert.ok(!block.includes('—'), 'no em dash in the new body text');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the PR body Summary is the changelog entry; without the changelog module it is 2 sentences', () => {
  const def = bootstrapRepo();
  const noLog = bootstrapRepo((p) => { p.modules.changelog = false; return p; });
  try {
    const block = bodyBlock(skillOf(def.repo, 'skill-5-ship'));
    for (const want of ['<!-- changelog-entry: changelog.d/<file> -->', '**Developer note:**', '**Customer note (<locale>):**', 'No changelog entry: <the reason of Step 3.5>']) {
      assert.ok(block.includes(want), want);
    }
    assert.ok(!block.includes('at most 2 sentences: what changed'));
    // CHANGELOG_SUMMARY on (the default): the entry's summary text comes first, before the developer note (test review B9)
    const sumAt = block.indexOf('<the `summary` text of the entry');
    assert.ok(sumAt >= 0 && sumAt < block.indexOf('**Developer note:**'), 'summary text before the developer note');
    assert.ok(!bodyBlock(skillOf(def.repo, 'skill-5-ship')).includes('@@'), 'no switch is left in the output');
    const off = bodyBlock(skillOf(noLog.repo, 'skill-5-ship'));
    assert.ok(off.includes('at most 2 sentences'));
    assert.ok(!off.includes('changelog-entry:'));
    // noEntry "body": the Summary and the commit-mode body keep the line the gate reads
    const bodyEntry = bootstrapRepo((p) => { p.changelog.noEntry = 'body'; p.changelog.validateCmd = 'pnpm changelog:validate'; return p; });
    try {
      assert.ok(bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('the line `Changelog: none — <the reason of Step 3.5>`'));
      assert.ok(!bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('No changelog entry: <the reason of Step 3.5>'));
      assert.ok(between(pipelineOf(bodyEntry.repo), '**commit mode:**', '**pr mode:**').includes('`Changelog: none — <the reason'));
      // a validateCmd turns CHANGELOG_SUMMARY off: the entry has no summary key, so the body copies none (test review B9)
      assert.ok(!bodyBlock(skillOf(bodyEntry.repo, 'skill-5-ship')).includes('<the `summary` text of the entry'));
    } finally { rmSync(bodyEntry.dir, { recursive: true, force: true }); }
  } finally {
    for (const r of [def, noLog]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('without a browser test, the links line names only the tickets and the Done when results go into the details block', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    assert.doesNotMatch(block, /^## Screens$/m);
    assert.ok(!block.includes('Report page:'), 'no report page without a browser test');
    assert.ok(block.indexOf('### Done when') > block.indexOf('<summary>Checks and details'), 'Done when is in the details block');
    assert.ok(!block.includes('### <k>. <the Done when line'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without the sheet module, the body has a plain Needs you section', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const block = bodyBlock(skillOf(repo, 'skill-5-ship'));
    assert.match(block, /^## Needs you$/m);
    assert.ok(!block.includes('decision-sheet:start'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('skill-5-ship Step 6.5 (board) does not edit the PR body', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const board = between(skillOf(repo, 'skill-5-ship'), '## Step 6.5', '## Step 7');
    assert.ok(board.includes('Step 6.5 does not edit the PR body'));
    // the only gh pr edit is in the reason sentence: no step of 6.5 runs it
    assert.equal(board.replace('(`gh pr edit` replaces the whole body)', '').includes('gh pr edit'), false);
    assert.ok(!board.includes('under Open points'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('commit mode never claims a sheet and writes the body in the skill-5-ship order', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const commit = between(pipelineOf(repo), '**commit mode:**', '**pr mode:**');
    assert.ok(commit.includes('never write that a sheet checked it'));
    assert.ok(commit.includes('in the order of `skill-5-ship` Step 5'));
    let last = -1;
    assert.ok(!commit.includes('`## Screens`'), 'commit mode writes no Screens section');
    assert.ok(commit.includes('Your path to merge:'), 'commit mode guides the owner too');
    for (const name of ['## Summary', 'The links line', '## Needs you', '## After merge', '## Findings', '## Architecture', 'Checks and details']) {
      const i = commit.indexOf(name, last + 1);
      assert.ok(i > last, `${name} in order`);
      last = i;
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the CI check reads both sheet parts: an open box in either part fails, a box outside the parts does not', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const yml = readF(repo, '.github/workflows/decision-sheet.yml');
    const script = yml.slice(yml.indexOf('run: |') + 'run: |'.length).split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
    const run = (body) => spawnSync('bash', ['-c', script], { env: { ...process.env, BODY: body }, encoding: 'utf8' });
    const body = (a, b, outside = '') => ['## Summary', 'acme/web filters invoices by status.', '', '<!-- decision-sheet:start v1 -->', '## Needs you', 'Status: 🟢', '',
      `- ${a} 1. Product choice: the filter keeps its value after a page change. OK?`, '<!-- decision-sheet:end -->', '', '## Findings', 'None', outside, '',
      '<details>', '<summary>Checks and details</summary>', '', '<!-- decision-sheet:start v1 part=2 -->', '## Decided by policy',
      `- ${b} 2. Decided in the plan: ana-po owns the ticket.`, '## Checked by machines', '✅ Local gates: 12 passed', '<!-- decision-sheet:end -->', '', '</details>'].join('\n');
    const all = run(body('[x]', '[x]'));
    assert.equal(all.status, 0, all.stdout + all.stderr);
    assert.ok(all.stdout.includes('All 2 decision(s) ticked.'), all.stdout);
    assert.equal(run(body('[ ]', '[x]')).status, 1, 'an open box in part 1 fails');
    assert.equal(run(body('[x]', '[ ]')).status, 1, 'an unticked policy line in part 2 fails');
    const outside = run(body('[x]', '[x]', '- [ ] 3. A line outside the sheet.'));
    assert.equal(outside.status, 0, outside.stdout + outside.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the gate rows, the decision sheet and AGENTS.md read the links line and the Done when lines', () => {
  const { dir, repo } = bootstrapRepo(webUi);
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const gate = between(ship, '## Step 5.5', '## Step 6');
    assert.ok(gate.includes('The `### Done when` section of the details block has a line for each row'));
    assert.ok(gate.includes('The links line (the last line of `## Summary`) names each ticket and links the report page'));
    assert.ok(!gate.includes("PR body's **Browser test** section"));
    // row c: each line has its result and the ticket's comment link, and the body has no image line and no Screens (1A)
    assert.ok(gate.includes("with its result and its ticket's comment link, and the PR body has no image line (`![`) and no `## Screens` section"));
    assert.ok(!gate.includes('picture lines of each pair'));
    assert.ok(!gate.includes('Other screens'));
    // a check that is "not available yet" is skipped on the visible Checks line, never hidden behind "all passed" (codex F8)
    assert.ok(bodyBlock(ship).includes('a ⏭ line and a `not available yet` row count as skipped'));
    // an owner's untick in the folded part 2 shows in the visible part 1, as a line the CI check does not count (F15)
    assert.ok(bodyBlock(ship).includes('one line `Unticked by you: <n>.'));
    assert.ok(bodyBlock(ship).includes('Never start that line with `- [`.'));
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes("the PR body's links line and `### Done when` section"));
    assert.ok(!sheet.includes("PR body's **Browser test** section"));
    assert.ok(sheet.includes('read every part between a'));
    assert.ok(!ship.includes('becomes a question ("choice nobody planned")'));
    assert.ok(readF(repo, 'AGENTS.md').includes('(Summary with its links line, Needs you, After merge, Findings, Architecture'));
    // Step 4 keeps the comment link and the row results for the PR body, and no picture line (1A)
    const step4 = between(ship, '## Step 4', '## Step 5');
    assert.ok(step4.includes('Keep, for each ticket, the comment link and the result of each **Done when** row'));
    assert.ok(step4.includes('it copies no picture'));
    assert.ok(!step4.includes('Step 5 copies them into the PR body'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
