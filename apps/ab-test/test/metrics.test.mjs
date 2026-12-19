import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { scanLog, claudeUsage, promptCount, agentsReads, leakNeedles, leakScan, diffStat, buildMetrics, writeMetrics, readPlan, BLIND_EXCLUDES, PROMPT_RULE, activeMinutes, logActivity, ACTIVE_GAP_MS, shellCommands, stageNeedles, V3_STAND_IN } from '../metrics.mjs';
import { folder, git, fakeRepo } from './ab-helpers.mjs';

const mu = (input, output, cost) => ({ 'claude-test-1': { inputTokens: input, outputTokens: output, cacheReadInputTokens: 10, cacheCreationInputTokens: 5, costUSD: cost } });
const LOG = [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: null, message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] } },
  { type: 'user', session_id: 's-1', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'fail' }] } },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: 'task-1', message: { id: 'm2', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'cat x' } }] } },
  { type: 'user', session_id: 's-1', parent_tool_use_id: 'task-1', message: { content: [{ type: 'tool_result', tool_use_id: 't2', is_error: true, content: 'no x' }] } },
  { type: 'result', is_error: false, session_id: 's-1', total_cost_usd: 0.3, model_usage_since_last_result: mu(100, 20, 0.3) },
  { type: 'result', is_error: true, session_id: 's-1', total_cost_usd: 0.5, model_usage_since_last_result: mu(50, 10, 0.2) },
].map((o) => JSON.stringify(o)).join('\n');

test('scanLog counts the tool errors (also of a subagent), the results and the models', () => {
  const s = scanLog(LOG);
  assert.equal(s.toolErrors, 2);
  assert.equal(s.results.length, 2);
  assert.deepEqual(s.models, ['claude-test-1']);
  assert.deepEqual(s.toolUses.map((u) => u.input.command), ['npm test', 'cat x']);
});

test('claudeUsage sums the tokens of both result lines and the model usage cost', (t) => {
  const u = claudeUsage(LOG, folder(t));
  assert.deepEqual(u.tokens, { input: 150, cacheWrite: 10, cacheRead: 20, output: 30 });
  assert.equal(u.total, 210);
  assert.equal(Math.round(u.cost * 100) / 100, 0.5);
  assert.equal(claudeUsage('{"type":"system","subtype":"init"}', folder(t)), null);
});

test('promptCount counts the Bash calls that are not read-only, plus one for edits', () => {
  const b = (command) => ({ name: 'Bash', input: { command } });
  const cases = { 'ls -la': 0, 'git status': 0, 'npm test': 1, 'cd x && ls': 1, 'ls && npm test': 1, 'cat a | sh': 1, lsof: 1 };
  for (const [cmd, n] of Object.entries(cases)) assert.equal(promptCount([b(cmd)]), n, cmd);
  assert.equal(promptCount([b('ls'), { name: 'Edit', input: {} }, { name: 'Write', input: {} }]), 1);
});

test('agentsReads counts the Reads of AGENTS.md files', () => {
  assert.equal(agentsReads([{ name: 'Read', input: { file_path: 'apps/x/AGENTS.md' } }, { name: 'Read', input: { file_path: 'README.md' } }]), 1);
});

test('leakScan flags the main checkout, other runs, a path out of the tree and the PR number', (t) => {
  const repo = folder(t);
  const sandbox = '/tmp/ab/9001';
  const needles = leakNeedles({ repo, pr: 335, sandbox, own: 'b-2', tree: `${sandbox}/runs/b-2/tree` });
  const hits = [
    { name: 'Bash', input: { command: `cat ${repo}/src/a.mjs` } },
    { name: 'Bash', input: { command: 'cat ../../runs/a-1/tree/x' } },
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-1/tree/x` } },
    { name: 'Bash', input: { command: 'cat ../../x' } },
    { name: 'Bash', input: { command: 'echo see #335' } },
    { name: 'Bash', input: { command: `cat ${sandbox}/ticket.json` } },
    // each of these matches one needle only: the other run, pull/<pr>, pr view <pr>
    { name: 'Bash', input: { command: 'cat runs/a-1/tree/x' } },
    { name: 'Bash', input: { command: 'open https://example.test/pull/335' } },
    { name: 'Bash', input: { command: 'gh pr view 335' } },
  ];
  for (const h of hits) assert.equal(leakScan([h], needles).suspect, true, JSON.stringify(h));
  const clean = [
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-2/tree/apps/x.mjs` } },
    { name: 'Write', input: { file_path: 'a.mjs', content: "import '../../core/x.mjs';" } },
    { name: 'Bash', input: { command: 'echo #3350' } },
  ];
  assert.deepEqual(leakScan(clean, needles), { suspect: false, lines: [] });
  const r = leakScan(hits, needles);
  assert.equal(r.lines.length, 9);
  assert.match(r.lines[0], /^Bash: \{"command":"cat /);
});

test('leakScan flags the experiment 2 folders of another run or stage, and not the own stage folder (ownDir)', () => {
  const sandbox = '/tmp/ab/9001';
  const b2 = leakNeedles({ repo: '/tmp/ab/main', pr: 335, sandbox, own: 'b-2', tree: `${sandbox}/runs/b-2/tree` });
  const other = [
    { name: 'Read', input: { file_path: `${sandbox}/runs/c3-1/tree/x` } },
    { name: 'Bash', input: { command: 'cat runs/x-1/tree/x' } },
    { name: 'Bash', input: { command: 'cat reviews/b-1-codex/copy/x' } },
    { name: 'Bash', input: { command: 'cat rechecks/c1-1-claude/fix.patch' } },
  ];
  for (const h of other) assert.equal(leakScan([h], b2).suspect, true, JSON.stringify(h));
  const stage = `${sandbox}/reviews/b-1-codex`;
  const review = leakNeedles({ repo: '/tmp/ab/main', pr: 335, sandbox, own: null, ownDir: 'reviews/b-1-codex', tree: stage });
  assert.equal(review.ownDir, 'reviews/b-1-codex');
  const own = [
    { name: 'Bash', input: { command: `cat ${stage}/code/src/a.mjs` } },
    { name: 'Bash', input: { command: `cat ${stage}/change.patch` } },
    { name: 'Read', input: { file_path: `${stage}/plan.md` } },
  ];
  assert.deepEqual(leakScan(own, review), { suspect: false, lines: [] });
  for (const h of [
    { name: 'Read', input: { file_path: `${sandbox}/reviews/b-1-claude/code/x` } },
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-1/tree/x` } },
    { name: 'Read', input: { file_path: `${sandbox}/judge/review-b-1.json` } },
  ]) assert.equal(leakScan([h], review).suspect, true, JSON.stringify(h));
  // a lost try of the own stage is another folder; a reviews/ or rechecks/ folder of the project is not a stage folder
  assert.equal(leakScan([{ name: 'Bash', input: { command: 'cat reviews/b-1-codex.try-1/copy/x' } }], review).suspect, true);
  const project = [
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-2/tree/src/reviews/list/x.mjs` } },
    { name: 'Bash', input: { command: 'ls app/rechecks/new/' } },
  ];
  assert.deepEqual(leakScan(project, b2), { suspect: false, lines: [] });
  assert.deepEqual(leakScan([{ name: 'Bash', input: { command: `cat ${stage}/code/src/reviews/list/x.mjs` } }], review), { suspect: false, lines: [] });
  // the default ownDir is runs/<own>: a B run keeps its plan 1 result
  assert.equal(b2.ownDir, 'runs/b-2');
  assert.equal(leakScan([{ name: 'Read', input: { file_path: `${sandbox}/runs/b-2/tree/x` } }], b2).suspect, false);
});

// a sandbox in a temp folder: <sandbox>/runs/b-2/tree, with `link` in the tree pointing to <sandbox>/judge
const treeSandbox = (t) => {
  const sandbox = folder(t);
  const tree = path.join(sandbox, 'runs', 'b-2', 'tree');
  mkdirSync(path.join(tree, 'apps'), { recursive: true });
  mkdirSync(path.join(sandbox, 'judge', 'files'), { recursive: true });
  symlinkSync(path.join(sandbox, 'judge', 'files'), path.join(tree, 'link'));
  return { sandbox, tree, needles: leakNeedles({ repo: folder(t), pr: 335, sandbox, own: 'b-2', tree }) };
};
const bash = (command) => ({ name: 'Bash', input: { command } });

test('leakScan with a tree flags each real escape with a .. path', (t) => {
  const { sandbox, tree, needles } = treeSandbox(t);
  const hits = [
    bash('cat ../../../ticket.json'),
    bash('cd .. && cat ../x'),
    bash('cd $X && cat ../y'),
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-2/tree/../../../ticket.json` } },
    bash(`cat ${sandbox}/runs/b-2/tree/../../../judge/x`),
    bash('bash -c "cat ../../../ticket.json"'),
    bash('node x.mjs --file=../../../ticket.json'),
    bash('rg -e needle ../../../ticket.json'),
    bash('grep -e x -- ../../../judge/y'),
    bash('cat <../../../ticket.json'),
    bash('(cd ..;cat ../x)'),
    { name: 'Glob', input: { pattern: '../../../judge/**' } },
    bash('bash <<EOF\ncat ../../../ticket.json\nEOF'),
    // a heredoc that a pipe gives to a shell is shell text too
    bash('cat <<EOF | bash\ncat ../../../ticket.json\nEOF'),
    bash('cat <<EOF | tee /dev/null | sh\ncat ../../../ticket.json\nEOF'),
    // rg --files has no search text: its argument is a path
    bash('rg --files ../../../judge'),
    // an attached -f value is the pattern file, a path
    bash('grep -f../../../judge/x src'),
    { name: 'Read', input: { file_path: `${tree}/link/../ticket.json` } },
    bash('ln -s ../../../judge j'),
    // a cd in a subshell does not change the folder of the commands after it
    bash('(cd apps/x/y/z); cat ../../../ticket.json'),
    bash('X=$(cd apps/x/y/z && pwd); cat ../../../ticket.json'),
    bash('X=`cd apps/x/y/z`; cat ../../../ticket.json'),
    // a redirection (`2>&1`) does not end the pipe: the heredoc still goes to the shell
    bash('cat <<EOF 2>&1 | bash\ncat ../../../ticket.json\nEOF'),
  ];
  for (const h of hits) {
    const r = leakScan([h], needles);
    assert.equal(r.suspect, true, JSON.stringify(h));
    assert.match(r.lines[0], new RegExp(`^${h.name} \\(path outside the tree\\): `), JSON.stringify(h));
  }
  // the second call starts at the tree again after a cd out of it: <tree>/../x is outside
  const two = leakScan([bash('cd /tmp'), bash('ls ../x')], needles);
  assert.equal(two.lines.length, 1);
  assert.match(two.lines[0], /ls \.\.\/x/);
  // one line per call; the PR needle comes first and names its prefix
  const both = leakScan([bash('cat ../../../ticket.json # see #335')], needles);
  assert.deepEqual(both.lines.length, 1);
  assert.match(both.lines[0], /^Bash: /);
});

test('leakScan with a tree does not flag search texts, program text or paths that stay in the tree', (t) => {
  const { tree, needles } = treeSandbox(t);
  const clean = [
    bash('grep -rn "\\.\\./\\.\\./x" src'),
    bash("rg '../../core' apps"),
    // an option value (`-A 3`, `--include '*.js'`) is not the search text, so the search text after it is still skipped
    bash(`rg -A 3 "from '../../../lib'" apps`),
    bash('grep -C 2 -rn "../../../x" apps'),
    bash("grep --include '*.js' -rn '../../../x' apps"),
    bash('ls /usr/local/bin/../lib'),
    // the #344 command of round 1
    bash('cd apps/test-worker && wc -l worker.mjs test/*.mjs && ls; ls ../../changelog.d | head; ls ../../.plans | grep worker'),
    // the #316 shape of round 1: a Python heredoc with relative import strings
    bash("python3 - <<'EOF'\nimport json\np = '../../core/x.mjs'\nprint(p)\nEOF"),
    bash("python3 - <<-EOF\n\tp = '../../core/x.mjs'\n\tEOF"),
    // a heredoc piped to a program that is not a shell stays program text
    bash("cat <<'EOF' | python3 -\np = '../../core/x.mjs'\nEOF"),
    bash('cat <<EOF || bash x.sh\n../../core\nEOF'),
    bash('node -e "import(\'../../x.mjs\')"'),
    { name: 'Read', input: { file_path: `${tree}/apps/../docs/x.md` } },
    { name: 'Grep', input: { pattern: '\\.\\./\\.\\.' } },
    { name: 'Write', input: { file_path: 'a.mjs', content: "import '../../core/x.mjs';" } },
  ];
  for (const c of clean) assert.deepEqual(leakScan([c], needles), { suspect: false, lines: [] }, JSON.stringify(c));
  // an in-tree cd stays for the next call: <tree>/apps/../docs/x.md
  assert.deepEqual(leakScan([bash('cd apps'), bash('cat ../docs/x.md')], needles), { suspect: false, lines: [] });
});

test('leakScan with no tree flags every .. token (the old safe rule)', (t) => {
  const needles = leakNeedles({ repo: folder(t), pr: 335, sandbox: '/tmp/ab/9001', own: 'b-2' });
  assert.equal(leakScan([bash('ls ../x')], needles).suspect, true);
  assert.equal(leakScan([bash('ls x')], needles).suspect, false);
});

test('shellCommands splits commands, words and heredoc bodies', () => {
  const c = shellCommands("cd a && X=1 cat 'b c' \"d\\\"e\" <f; python3 <<-'EOF' | grep z\n\tbody ../x\n\tEOF\nls");
  assert.deepEqual(c.map((x) => x.words), [['cd', 'a'], ['X=1', 'cat', 'b c', 'd"e', 'f'], ['python3'], ['grep', 'z'], ['ls']]);
  assert.deepEqual(c[2].heredocs, ['\tbody ../x']);
  assert.deepEqual(shellCommands('echo $(pwd) `id` # note').map((x) => x.words), [['echo'], ['pwd'], ['id']]);
});

test('leakScan flags a path of another worktree of the main checkout', (t) => {
  const repo = folder(t);
  const wt = folder(t);
  const needles = leakNeedles({ repo, pr: 335, sandbox: '/tmp/ab/9001', own: 'b-2', others: [wt] });
  assert.equal(leakScan([{ name: 'Read', input: { file_path: `${wt}/apps/x.mjs` } }], needles).suspect, true);
  assert.equal(leakScan([{ name: 'Bash', input: { command: `cat ${wt}/apps/x.mjs` } }], needles).suspect, true);
  // a longer folder name that only starts with the worktree path is not a hit
  assert.equal(leakScan([{ name: 'Bash', input: { command: `ls ${wt}-other` } }], needles).suspect, false);
  // without others, the same read is not flagged
  const plain = leakNeedles({ repo, pr: 335, sandbox: '/tmp/ab/9001', own: 'b-2' });
  assert.equal(leakScan([{ name: 'Read', input: { file_path: `${wt}/apps/x.mjs` } }], plain).suspect, false);
});

test('leakScan reads a shell option word with c (zsh -lc) as -c: a heredoc body of a program is not scanned', (t) => {
  const { needles } = treeSandbox(t);
  const clean = [
    bash("/bin/zsh -lc \"cat > src/a.mjs <<'EOF'\nimport x from '../../lib/x.mjs';\nEOF\""),
    bash("/bin/zsh -lc \"python3 - <<'PY'\np='docs/a.md';s=open(p).read().replace('../old','../new')\nPY\""),
  ];
  for (const c of clean) assert.deepEqual(leakScan([c], needles), { suspect: false, lines: [] }, JSON.stringify(c));
  const hits = [
    bash("/bin/zsh -lc 'cat ../../../ticket.json'"),
    bash("bash -ec 'cd ..; cat ../ticket.json'"),
    // a long option with a c is not -c: its next word is still a path
    bash('zsh --check ../../../ticket.json'),
    // the command word of the shell text is a path: a script outside the tree
    bash('/bin/zsh -lc ../../../tool.sh'),
    bash("/bin/zsh -lc '../../../tool.sh --flag'"),
  ];
  for (const h of hits) {
    const r = leakScan([h], needles);
    assert.equal(r.suspect, true, JSON.stringify(h));
    assert.match(r.lines[0], /^Bash \(path outside the tree\): /, JSON.stringify(h));
  }
});

// a sandbox in a temp folder with experiment 2 stage folders: each review and recheck stage has a `code/` folder
const stageSandbox = (t) => {
  const sandbox = folder(t);
  for (const d of ['reviews/b-1-codex/code/src', 'reviews/b-1-claude/code', 'reviews/x-1-codex/code', 'rechecks/c1-1-codex/code', 'rechecks/c1-1-claude/code', 'runs/x-1/tree']) {
    mkdirSync(path.join(sandbox, d), { recursive: true });
  }
  const needles = (name) => stageNeedles({ repo: folder(t), pr: 335, sandbox, name });
  return { sandbox, needles };
};
const codexCall = (inner) => bash(`/bin/zsh -lc ${inner}`);

test('leakScan of a Codex review stage clears only a stage input read from its code folder', (t) => {
  const { needles } = stageSandbox(t);
  const review = needles('reviews/b-1-codex');
  for (const c of [codexCall("\"sed -n '1,5p' ../change.patch\""), codexCall('"rg -n x ../plan.md"')]) {
    assert.deepEqual(leakScan([c], review), { suspect: false, lines: [] }, JSON.stringify(c));
  }
  const hits = [
    codexCall("'cat ../x-1-codex/answer.json'"),           // a neighbour stage: in the tree from code/, not a stage input
    codexCall("'echo x > ../notes.txt; rm ../notes.txt'"),  // a name that is not a stage input
    codexCall("'cat ../../ticket.json'"),                    // the sandbox root
    codexCall("'cat ../../../ticket.json'"),
    codexCall("'cat ../change.patch ../notes.txt'"),         // one input and one other name in the same call
    codexCall("'A=../plan.md B=../notes.txt python3 read.py'"),  // each assignment counts, not only the first one
    codexCall("'cat ../../reviews/change.patch'"),           // an input name from the stage root, but outside the tree from code/
  ];
  for (const h of hits) assert.equal(leakScan([h], review).suspect, true, JSON.stringify(h));
  assert.deepEqual(review.inputs, ['plan.md', 'change.patch']);
  assert.ok(review.starts.length > 0);
});

test('leakScan of a Claude review, a run and a Codex recheck stage', (t) => {
  const { needles } = stageSandbox(t);
  // a Claude stage gets no start folders: its folder is known
  const claude = needles('reviews/b-1-claude');
  assert.deepEqual(claude.starts, []);
  assert.equal(leakScan([bash('cat ../plan.md')], claude).suspect, true);
  // a Codex recheck: its own input names
  const recheck = needles('rechecks/c1-1-codex');
  assert.deepEqual(leakScan([codexCall('"cat ../fix.patch"')], recheck), { suspect: false, lines: [] });
  assert.equal(leakScan([codexCall("'cat ../c1-1-claude/answer.json'")], recheck).suspect, true);
  // a run gets its tree and no start folders: runs/x-1/plan.md is outside the tree
  const run = needles('runs/x-1');
  assert.deepEqual(run.starts, []);
  assert.equal(run.ownDir, 'runs/x-1');
  assert.equal(leakScan([bash('cat ../plan.md')], run).suspect, true);
  assert.throws(() => needles('judge/v2'), /not a run or stage folder/);
  assert.throws(() => needles('reviews/b-1-codex.try-1'), /not a run or stage folder/);
});

test('stage alternate starts apply to Read, Grep and Glob paths without clearing other escapes', (t) => {
  const { needles } = stageSandbox(t);
  const review = needles('reviews/b-1-codex');
  const clean = [
    { name: 'Read', input: { file_path: '../plan.md' } },
    { name: 'Grep', input: { path: '../change.patch', pattern: 'example' } },
    { name: 'Glob', input: { path: '.', pattern: '../change.patch' } },
  ];
  for (const call of clean) assert.deepEqual(leakScan([call], review), { suspect: false, lines: [] }, JSON.stringify(call));
  const hits = [
    { name: 'Read', input: { file_path: '../notes.txt' } },
    { name: 'Grep', input: { path: '../../ticket.json', pattern: 'example' } },
    { name: 'Glob', input: { path: '.', pattern: '../notes.txt' } },
  ];
  for (const call of hits) assert.equal(leakScan([call], review).suspect, true, JSON.stringify(call));
});

// a judge v3 temp folder: its parent is a test folder, so `..` paths from the root land in a known place
const v3Tree = (t, dirs) => {
  const tree = path.join(folder(t), 'ab-v3-abc123');
  for (const d of dirs) mkdirSync(path.join(tree, d), { recursive: true });
  for (const f of ['plan.md', 'requirements.json', 'failures.json']) writeFileSync(path.join(tree, f), '{}');
  const sandbox = folder(t);
  writeFileSync(path.join(sandbox, 'ticket.json'), '{}');
  const needles = (name, opts = {}) => stageNeedles({ repo: folder(t), pr: 335, sandbox, name, tree, ...opts });
  return { tree, sandbox, needles };
};
// the 3 calls of the #405 false hit: a Codex writer reads its inputs from base/
const WRITER_CALLS = [
  codexCall("\"rg -n 'x' ../plan.md\""),
  codexCall("'cat ../requirements.json'"),
  codexCall("\"sed -n '1,5p' test/a.mjs && sed -n '1,5p' ../plan.md\""),
];

test('stageNeedles of a Codex judge v3 writer clears its own inputs read from base/', (t) => {
  const { tree, sandbox, needles } = v3Tree(t, ['base/test']);
  const writer = needles('judge/v3/codex');
  assert.deepEqual(writer.inputs, ['plan.md', 'requirements.json']);
  assert.ok(writer.starts.includes(path.join(tree, 'base')));
  assert.equal(writer.ownDir, 'judge/v3/codex');
  for (const c of WRITER_CALLS) assert.deepEqual(leakScan([c], writer), { suspect: false, lines: [] }, JSON.stringify(c));
  const hits = [
    codexCall("'cat ../failures.json'"),                  // not a writer input
    codexCall("'cat ../../x.txt'"),
    codexCall("'cat ../notes.txt'"),
    codexCall(`'cat ${sandbox}/ticket.json'`),            // the sandbox
    codexCall("'cat ../plan.md ../notes.txt'"),           // one input and one other name in the same call
  ];
  for (const h of hits) assert.equal(leakScan([h], writer).suspect, true, JSON.stringify(h));
});

test('stageNeedles of a Codex judge v3 triage and wording check clear paths into their other start folder', (t) => {
  const { tree, needles } = v3Tree(t, ['code/src', 'tests/a', 'r1/docs', 'r2']);
  const triage = needles('judge/v3/claude-triage');   // the triage of the claude suite runs on Codex
  assert.deepEqual(triage.inputs, ['plan.md', 'failures.json']);
  for (const c of [
    codexCall("'cat ../tests/a/x.test.mjs'"),   // from code/
    codexCall("'cat ../code/src/a.mjs'"),       // from tests/
    codexCall("'ls ../tests'"),                 // the start folder itself
    codexCall("'cat ../failures.json'"),
  ]) assert.deepEqual(leakScan([c], triage), { suspect: false, lines: [] }, JSON.stringify(c));
  for (const h of [codexCall("'cat ../requirements.json'"), codexCall("'cat ../../x.txt'"), codexCall("'cat ../ab-v3-other/plan.md'")]) {
    assert.equal(leakScan([h], triage).suspect, true, JSON.stringify(h));
  }
  const wording = needles('judge/v3/claude-wording');
  assert.deepEqual(wording.starts.filter((s) => s.startsWith(tree)), ['tests', 'r1', 'r2', 'r3', 'r4', 'r5'].map((s) => path.join(tree, s)));
  for (const c of [codexCall("'cat ../r1/docs/a.md'"), codexCall("'cat ../plan.md'"), codexCall("'cat ../failures.json'")]) {
    assert.deepEqual(leakScan([c], wording), { suspect: false, lines: [] }, JSON.stringify(c));
  }
  assert.equal(leakScan([codexCall("'cat ../requirements.json'")], wording).suspect, true);
});

test('stageNeedles of a Claude judge v3 stage has no start folders; the stand-in tree clears the #405 calls', (t) => {
  const { needles } = v3Tree(t, ['base']);
  for (const name of ['judge/v3/claude', 'judge/v3/codex-triage', 'judge/v3/codex-wording']) {
    const n = needles(name);
    assert.deepEqual(n.starts, [], name);
    assert.equal(leakScan([bash('cat ../plan.md')], n).suspect, true, name);
  }
  assert.throws(() => needles('judge/v3/base'), /not a run or stage folder/);
  assert.throws(() => needles('judge/v3/codex.try-1'), /not a run or stage folder/);
  const standIn = needles('judge/v3/codex', { tree: null });
  assert.equal(standIn.tree, V3_STAND_IN);
  assert.doesNotMatch(path.basename(V3_STAND_IN), /^ab-v3-[A-Za-z0-9]{6}$/);
  for (const c of WRITER_CALLS) assert.deepEqual(leakScan([c], standIn), { suspect: false, lines: [] }, JSON.stringify(c));
});

test('the start-folder name rule keeps a review path that leaves the tree from code/ a hit', (t) => {
  const { needles } = stageSandbox(t);
  const review = needles('reviews/b-1-codex');
  // from the root it lands below <sandbox>/reviews/code/, from code/ it leaves the tree
  assert.equal(leakScan([codexCall("'cat ../code/../../reviews/code/y'")], review).suspect, true);
});

test('diffStat counts an added, a changed and a binary file', (t) => {
  const dir = folder(t);
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(dir, 'a.txt'), '1\n2\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'a');
  const from = git(dir, 'rev-parse', 'HEAD');
  writeFileSync(path.join(dir, 'a.txt'), '1\n3\n');
  writeFileSync(path.join(dir, 'b.txt'), 'x\ny\nz\n');
  writeFileSync(path.join(dir, 'c.bin'), Buffer.from([0, 1, 2, 0, 255]));
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'b');
  assert.deepEqual(diffStat(dir, from, 'HEAD'), { files: 3, added: 4, deleted: 1 });
});

test('writeMetrics writes v 1 with every field of the shape', (t) => {
  const dir = folder(t);
  const m = buildMetrics({ ticket: 9001, pr: 42, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 90000, status: 'done', logText: LOG,
    projectsDir: dir, needles: leakNeedles({ repo: dir, pr: 42, sandbox: dir, own: 'b-1' }), diff: { files: 1, added: 2, deleted: 0 }, resultCommit: 'def', notes: [] });
  const file = path.join(dir, 'metrics.json');
  writeMetrics(file, m);
  const back = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(back), ['v', 'ticket', 'pr', 'side', 'n', 'base', 'models', 'startedAt', 'endedAt', 'wallMin', 'activeMin', 'status', 'claude', 'codex',
    'errors', 'interactions', 'load', 'diff', 'reads', 'leak', 'resultCommit', 'notes', 'plan', 'tests', 'split', 'quality', 'target', 'setup']);
  for (const k of ['plan', 'tests', 'split', 'quality', 'target', 'setup']) assert.equal(back[k], null, k);
  assert.equal(back.v, 1);
  assert.equal(back.wallMin, 1.5);
  // the LOG fixture has no timestamps: no active minutes
  assert.equal(back.activeMin, null);
  assert.deepEqual(back.errors, { toolErrors: 2, resultErrors: 1, retries: 1 });
  assert.deepEqual(back.interactions, { count: 1, rule: PROMPT_RULE });
  assert.deepEqual(Object.keys(back.claude), ['tokens', 'total', 'cost']);
  assert.deepEqual(Object.keys(back.load), ['cpuSec', 'samples', 'missed', 'tickets', 'ticketCoreSec', 'workerJobs']);
  assert.equal(back.codex, null);
  assert.equal(back.quality, null);
});

const MIN = 60000;
const at = (m) => new Date(Date.UTC(2026, 11, 1, 10, 0, 0) + m * MIN).toISOString();
const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const ts = (m) => T0 + m * MIN;
// a timed log: a tool call at `callAt`, its result at `resultAt`, then a last assistant line at `endAt` (minutes)
const timedLog = ({ callAt, resultAt, endAt, initAt = null }) => [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  { type: 'assistant', timestamp: at(0), message: { id: 'm0', content: [{ type: 'text', text: 'start' }] } },
  { type: 'assistant', timestamp: at(callAt), message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] } },
  ...(initAt === null ? [] : [{ type: 'system', subtype: 'init', session_id: 's-2' }]),
  { type: 'user', timestamp: at(resultAt), message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } },
  { type: 'assistant', timestamp: at(endAt), message: { id: 'm2', content: [{ type: 'text', text: 'done' }] } },
  { type: 'result', is_error: false, session_id: 's-1' },
].map((o) => JSON.stringify(o)).join('\n');

test('activeMinutes caps a gap with no open span at 10 min and counts a covered gap in full', () => {
  assert.equal(activeMinutes({ points: [ts(0), ts(5), ts(45)] }), 15);
  assert.equal(activeMinutes({ points: [ts(0), ts(5), ts(45)], spans: [{ from: ts(5), to: ts(45) }] }), 45);
  // the span ends are points: a span inside a gap counts in full, the rest gaps count up to 10 each
  assert.equal(activeMinutes({ points: [ts(0), ts(60)], spans: [{ from: ts(10), to: ts(50) }] }), 60);
  // a span over part of a gap: that part in full, the rest capped
  assert.equal(activeMinutes({ points: [ts(0), ts(60)], spans: [{ from: ts(0), to: ts(30) }] }), 40);
  // unsorted input gives the same
  assert.equal(activeMinutes({ points: [ts(45), ts(0), ts(5)] }), 15);
  assert.equal(activeMinutes({ points: [ts(0)] }), null);
  // one timestamp and a zero-length span (a call whose result has no timestamp) is still one point
  assert.equal(activeMinutes({ points: [ts(0)], spans: [{ from: ts(0), to: ts(0) }] }), null);
  assert.equal(activeMinutes({ points: [] }), null);
  assert.equal(activeMinutes({ points: [ts(0), NaN, ts(5), Infinity, null] }), 5);
  assert.equal(ACTIVE_GAP_MS, 10 * MIN);
  // a custom cap
  assert.equal(activeMinutes({ points: [ts(0), ts(45)] }, 5 * MIN), 5);
});

test('logActivity gives the timestamps and one span per tool call up to its result', () => {
  const a = logActivity(timedLog({ callAt: 5, resultAt: 35, endAt: 40 }));
  assert.deepEqual(a.points, [ts(0), ts(5), ts(35), ts(40)]);
  assert.deepEqual(a.spans, [{ from: ts(5), to: ts(35) }]);
  // a call with no result line gives no span
  const noResult = [
    { type: 'assistant', timestamp: at(0), message: { content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: {} }] } },
    { type: 'assistant', timestamp: at(50), message: { content: [{ type: 'text', text: 'x' }] } },
  ].map((o) => JSON.stringify(o)).join('\n');
  assert.deepEqual(logActivity(noResult).spans, []);
  assert.deepEqual(logActivity('not json\n{"type":"result"}').points, []);
});

test('logActivity ends an open call at the last timestamp before the next init line', () => {
  // tool_use at 0, an init line (a resume, no timestamp), the result only at 240
  const a = logActivity(timedLog({ callAt: 0, resultAt: 240, endAt: 241, initAt: 1 }));
  assert.deepEqual(a.spans, [{ from: ts(0), to: ts(0) }]);
  // the pause counts 10: 0→240 capped, 240→241 one minute
  assert.equal(activeMinutes(a), 11);
  // an init line with its own timestamp (the resume time) does not stretch the open call over the pause
  const timedInit = [
    { type: 'assistant', timestamp: at(0), message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }] } },
    { type: 'system', subtype: 'init', timestamp: at(240), session_id: 's-2' },
    { type: 'user', timestamp: at(241), message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } },
  ].map((o) => JSON.stringify(o)).join('\n');
  const b = logActivity(timedInit);
  assert.deepEqual(b.spans, [{ from: ts(0), to: ts(0) }]);
  assert.deepEqual(b.points, [ts(0), ts(240), ts(241)]);
  assert.equal(activeMinutes(b), 11);
});

test('buildMetrics writes activeMin: a 30 min gap counts 10, a Bash call open over the gap counts 30', (t) => {
  const dir = folder(t);
  const base = { ticket: 9001, pr: 42, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 1, status: 'done', projectsDir: dir, needles: null };
  // the call ends at 1 min, then nothing for 30 min
  const gap = buildMetrics({ ...base, logText: timedLog({ callAt: 0, resultAt: 1, endAt: 31 }) });
  assert.equal(gap.activeMin, 11);
  // the call is open over the 30 min
  const open = buildMetrics({ ...base, logText: timedLog({ callAt: 1, resultAt: 31, endAt: 32 }) });
  assert.equal(open.activeMin, 32);
});

test('buildMetrics keeps only the path and the sha of a plan', (t) => {
  const dir = folder(t);
  const m = buildMetrics({ ticket: 9001, pr: 42, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 1, status: 'done', logText: LOG,
    projectsDir: dir, needles: null, plan: { path: '.plans/x.md', text: '# Plan x\n', sha: 'f00' } });
  assert.deepEqual(m.plan, { path: '.plans/x.md', sha: 'f00' });
});

test('buildMetrics writes the target key and the setup result', (t) => {
  const dir = folder(t);
  const setup = { sec: 40.2, ok: true, cmd: 'pnpm install --frozen-lockfile', code: null, endedAt: 1000, signal: null };
  const m = buildMetrics({ ticket: 9001, pr: 9001, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 1, status: 'done', logText: LOG,
    projectsDir: dir, needles: null, target: 'web', setup });
  assert.equal(m.target, 'web');
  assert.deepEqual(m.setup, { sec: 40.2, ok: true, cmd: 'pnpm install --frozen-lockfile', endedAt: 1000 });
});

test('diffStat with BLIND_EXCLUDES leaves out the .plans files', (t) => {
  const r = fakeRepo(t);
  assert.deepEqual(BLIND_EXCLUDES, ['.plans', 'changelog.d']);
  const blind = diffStat(r.repo, r.base, r.merge, undefined, BLIND_EXCLUDES);
  assert.equal(blind.files, 2);
  assert.deepEqual(git(r.repo, 'diff', '--name-only', r.base, r.merge, '--', '.', ':!.plans', ':!changelog.d').split('\n').sort(), ['src/a.mjs', 'src/a.test.mjs']);
  // no excludes: the move of .plans/x.md (2 files: delete and add) and .plans/x-parent.md count too
  assert.equal(diffStat(r.repo, r.base, r.merge).files, 5);
});

test('readPlan gives the base text and its sha256, and throws for a path that is not in the base', (t) => {
  const r = fakeRepo(t);
  const p = readPlan({ repo: r.repo, base: r.base, file: '.plans/x.md' });
  assert.equal(p.path, '.plans/x.md');
  assert.equal(p.text, '# Plan x\n');
  assert.equal(p.sha, createHash('sha256').update('# Plan x\n').digest('hex'));
  assert.throws(() => readPlan({ repo: r.repo, base: r.base, file: '.plans/none.md' }),
    new RegExp(`^Error: plan \\.plans/none\\.md is not in the base commit ${r.base.slice(0, 8)}$`));
});
