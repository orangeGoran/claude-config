// Tests of the revert-checks.mjs script of the test-review module, in temp git repos with a stub
// test line (a check-slot.mjs that runs `node <file>`). All data is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '../skills/bootstrap-project/templates/modules/test-review/dot-claude/scripts/revert-checks.mjs');
const { slotArgs, classify, problemOf } = await import(SCRIPT);

const STUB = `import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const [, file] = process.argv.slice(2);
appendFileSync('runs.txt', file + '\\n');
const r = spawnSync(process.execPath, [file], { encoding: 'utf8' });
process.stdout.write(r.stdout + r.stderr);
console.log('[check-slot] done: exit ' + r.status);
process.exit(r.status ?? 1);
`;
const SRC = 'export const add = (a, b) => a + b;\nexport const label = "Ana Example";\n';
const TESTS = {
  'test/add.check.mjs': "import { add } from '../src/add.mjs';\nif (add(1, 2) !== 3) { console.log('✖ add sums two numbers'); process.exit(1); }\nconsole.log('ℹ tests 1');\n",
  'test/loose.check.mjs': "import { add } from '../src/add.mjs';\nadd(1, 2);\nconsole.log('ℹ tests 1');\n",
  'test/slow.check.mjs': "import '../src/add.mjs';\nsetTimeout(() => console.log('ℹ tests 1'), 30000);\n",
  'test/edits.check.mjs': "import { writeFileSync } from 'node:fs';\nwriteFileSync('src/add.mjs', 'broken by the test');\nconsole.log('ℹ tests 1');\n",
};
const REPORT_HEAD = '# Test review\n\n## Reviewer report\n\nmade-up review text\n';

function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'revert-checks-test-'));
  const put = (f, t) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), t); };
  put('.claude/scripts/check-slot.mjs', STUB);
  mkdirSync(path.join(dir, '.claude/scripts'), { recursive: true });
  copyFileSync(SCRIPT, path.join(dir, '.claude/scripts/revert-checks.mjs'));
  put('src/add.mjs', SRC);
  for (const [f, t] of Object.entries(TESTS)) put(f, t);
  put('.plans/.test-review/work.md', REPORT_HEAD);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
  return { dir, put, read: (f) => readFileSync(path.join(dir, f), 'utf8') };
}
const check = (id, find, replace, testFile, extra = {}) => ({ id, file: 'src/add.mjs', find, replace, command: `node .claude/scripts/check-slot.mjs one ${testFile}`, ...extra });
const args = ['.claude/scripts/revert-checks.mjs', '--checks', 'checks.json', '--report', '.plans/.test-review/work.md'];
function run(r, checks, extra = []) {
  r.put('checks.json', JSON.stringify(checks));
  return spawnSync(process.execPath, [...args, ...extra], { cwd: r.dir, encoding: 'utf8' });
}
const runs = (r) => (existsSync(path.join(r.dir, 'runs.txt')) ? r.read('runs.txt').trim().split('\n') : []);

test('one call runs every check: KILLED, SURVIVED and a load error, and each file comes back byte for byte', () => {
  const r = repo();
  try {
    const res = run(r, [
      check('R1', 'a + b', 'a - b', 'test/add.check.mjs'),
      check('R2', 'a + b', 'a - b', 'test/loose.check.mjs'),
      check('R3', 'a + b', 'a +', 'test/add.check.mjs'),
    ]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^R1 KILLED · exit 1 · log \.plans\/\.test-review\/work-revert\/R1\.log$/m);
    assert.match(res.stdout, /^ {4}✖ add sums two numbers$/m);
    assert.match(res.stdout, /^R2 SURVIVED · exit 0/m);
    assert.match(res.stdout, /^R3 INVALID \(did not load: SyntaxError\)/m);
    assert.match(res.stdout, /^revert-checks: 1 killed, 1 survived, 1 invalid$/m);
    // no done line of the test line: check-slot wait must wait for the whole script
    assert.doesNotMatch(res.stdout, /^\[check-slot\] done: exit/m);
    assert.equal(r.read('src/add.mjs'), SRC);
    assert.equal(r.read('.plans/.test-review/work.md'), REPORT_HEAD);
    assert.match(r.read('.plans/.test-review/work-revert/R1.log'), /✖ add sums two numbers/);
    assert.equal(runs(r).length, 3);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a bad check runs nothing and leaves the file as it was', () => {
  const r = repo();
  try {
    const res = run(r, [
      check('R1', 'export const', 'const', 'test/add.check.mjs'),
      check('R2', 'a + b', 'a - b', 'test/add.check.mjs', { command: 'npm test; rm -rf src' }),
      check('R3', 'a + b', 'a - b', 'test/add.check.mjs', { file: '../outside.mjs' }),
      check('R4', 'a + b', 'a - b', 'test/add.check.mjs', { command: 'node .claude/scripts/check-slot.mjs full' }),
    ]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^R1 INVALID \(find not unique\)$/m);
    assert.match(res.stdout, /^R2 INVALID \(command\)$/m);
    assert.match(res.stdout, /^R3 INVALID \(file not found\)$/m);
    assert.match(res.stdout, /^R4 INVALID \(command\)$/m);
    assert.deepEqual(runs(r), []);
    assert.equal(r.read('src/add.mjs'), SRC);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('--baseline: a test that fails on the unchanged code is INVALID and the file is never changed', () => {
  const r = repo();
  try {
    r.put('test/add.check.mjs', "console.log('✖ fails anyway'); process.exit(1);\n");
    const res = run(r, [check('R1', 'a + b', 'a - b', 'test/add.check.mjs')], ['--baseline']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^R1 INVALID \(sandbox: baseline failed\) · exit 1$/m);
    assert.equal(runs(r).length, 1, 'only the baseline ran');
    const ok = run(r, [check('R2', 'a + b', 'a - b', 'test/loose.check.mjs')], ['--baseline']);
    assert.match(ok.stdout, /^R2 SURVIVED/m);
    assert.equal(runs(r).length, 3, 'a passing baseline, then the check');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a test that writes the production file still leaves the original bytes', () => {
  const r = repo();
  try {
    const res = run(r, [check('R1', 'a + b', 'a - b', 'test/edits.check.mjs')]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(r.read('src/add.mjs'), SRC);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('SIGTERM during a test puts the file back and removes the in-progress section', async () => {
  const r = repo();
  try {
    r.put('checks.json', JSON.stringify([check('R1', 'a + b', 'a - b', 'test/slow.check.mjs')]));
    const child = spawn(process.execPath, args, { cwd: r.dir, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    const done = new Promise((res) => child.on('close', (code) => res(code)));
    for (let i = 0; i < 200 && !r.read('.plans/.test-review/work.md').includes('## Revert check in progress'); i += 1) await new Promise((res) => setTimeout(res, 50));
    const during = r.read('.plans/.test-review/work.md');
    assert.match(during, /## Revert check in progress\nid: R1 · file: src\/add\.mjs · hash: [0-9a-f]{40}\n/);
    for (let i = 0; i < 200 && !runs(r).length; i += 1) await new Promise((res) => setTimeout(res, 50));
    assert.match(r.read('src/add.mjs'), /a - b/, 'the revert edit is applied while the test runs');
    child.kill('SIGTERM');
    assert.equal(await done, 143);
    assert.match(out, /stopped by SIGTERM; the file is back/);
    assert.equal(r.read('src/add.mjs'), SRC);
    assert.equal(r.read('.plans/.test-review/work.md'), REPORT_HEAD);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('slotArgs takes only the one and e2e test-line rows, with no shell characters', () => {
  assert.deepEqual(slotArgs('node .claude/scripts/check-slot.mjs one test/a.test.mjs'), ['one', 'test/a.test.mjs']);
  assert.deepEqual(slotArgs('node .claude/scripts/check-slot.mjs e2e'), ['e2e']);
  for (const bad of ['node .claude/scripts/check-slot.mjs one', 'node .claude/scripts/check-slot.mjs full', 'npm test',
    'node .claude/scripts/check-slot.mjs one a.mjs && rm x', 'node .claude/scripts/check-slot.mjs one $(id)', '']) assert.equal(slotArgs(bad), null, bad);
});

test('classify: an exit code and the output give KILLED, SURVIVED or INVALID', () => {
  assert.equal(classify(1, '✖ x\nℹ tests 3'), 'KILLED');
  assert.equal(classify(0, 'ℹ tests 3'), 'SURVIVED');
  assert.equal(classify(0, 'ℹ tests 0'), 'INVALID (0 tests ran)');
  assert.equal(classify(1, "Error: Cannot find module './x'"), 'INVALID (did not load: Cannot find module)');
  assert.equal(classify(2, '[check-slot] cannot run: pool EACCES'), 'INVALID (test line: cannot run)');
});

test('problemOf: a file must be in the repo and find must occur exactly once', () => {
  const r = repo();
  try {
    assert.equal(problemOf(check('R1', 'a + b', 'a - b', 'test/add.check.mjs'), r.dir), null);
    assert.equal(problemOf(check('R1', 'nothing like this', 'x', 'test/add.check.mjs'), r.dir), 'find not unique');
    assert.equal(problemOf(check('R1', 'a + b', 'a + b', 'test/add.check.mjs'), r.dir), 'replace is find');
    assert.equal(problemOf(check('R 1', 'a + b', 'a - b', 'test/add.check.mjs'), r.dir), 'id');
    assert.equal(problemOf(check('R1', 'a + b', 'a - b', 'test/add.check.mjs', { file: path.join(r.dir, 'src/add.mjs') }), r.dir), 'file');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('bootstrap: the test-review module ships revert-checks.mjs with its Commands row and allow rule; off, none of them', async () => {
  const { bootstrapRepo, readF } = await import('./bootstrap-project-helpers.mjs');
  const row = '| Revert checks (test review) | `node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report .md>` (option: --baseline) |';
  const rule = 'Bash(node .claude/scripts/revert-checks.mjs *)';
  const on = bootstrapRepo((p) => { p.modules['test-review'] = true; return p; });
  const off = bootstrapRepo((p) => { p.modules['test-review'] = false; return p; });
  try {
    assert.equal(readF(on.repo, '.claude/scripts/revert-checks.mjs'), readFileSync(SCRIPT, 'utf8'));
    assert.ok(readF(on.repo, 'AGENTS.md').split('\n').includes(row));
    assert.ok(JSON.parse(readF(on.repo, '.claude/settings.json')).permissions.allow.includes(rule));
    assert.match(readF(on.repo, '.claude/skills/test-review/SKILL.md'), /node \.claude\/scripts\/revert-checks\.mjs --checks <checks \.json> --report <report>/);
    assert.ok(!existsSync(path.join(off.repo, '.claude/scripts/revert-checks.mjs')));
    assert.ok(!readF(off.repo, 'AGENTS.md').includes('revert-checks.mjs'));
    assert.ok(!JSON.parse(readF(off.repo, '.claude/settings.json')).permissions.allow.includes(rule));
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(off.dir, { recursive: true, force: true });
  }
});

test('this repo carries the same revert-checks.mjs and test-review skills as the templates', () => {
  const T = path.join(HERE, '../skills/bootstrap-project/templates/modules/test-review');
  assert.equal(readFileSync(path.join(HERE, '../.claude/scripts/revert-checks.mjs'), 'utf8'), readFileSync(SCRIPT, 'utf8'));
  assert.equal(readFileSync(path.join(HERE, '../.codex/skills/test-review/SKILL.md'), 'utf8'), readFileSync(path.join(T, 'dot-codex/skills/test-review/SKILL.md'), 'utf8'));
});
