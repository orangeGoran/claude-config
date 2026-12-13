#!/usr/bin/env node
// test-line-guard.selftest.mjs — tests of test-line-guard.mjs, against temp repos with made-up files.
//
//   node --test .claude/scripts/test-line-guard.selftest.mjs
//
// Every fixture is made up (project acme-web). Each test makes a temp repo with a .claude/bootstrap.json
// and the test files src/a.test.mjs and src/orders.test.ts. The env of run() is built here, never
// process.env: the real session may set CLAUDE_PROJECT_DIR or CHECK_SLOT_GUARD.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { run, segments, rowsOf, findTestRun } from './test-line-guard.mjs';

const LINE = 'node .claude/scripts/check-slot.mjs';
const DEFAULT = { testScoped: 'pnpm exec vitest run <file>', test: 'pnpm test', testE2e: 'pnpm exec playwright test' };
const THIS_REPO = { testScoped: 'node --test <file>', test: 'npm test' };
const FILES = ['src/a.test.mjs', 'src/orders.test.ts', 'src/my orders.test.ts', 'src/a$b.test.ts', '.claude/scripts/orders.selftest.mjs', 'app/.keep', 'other/.keep'];

const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

/** Makes a temp repo with the answers stack.commands = commands (no file when commands is null) and the test files. */
function repo(commands = DEFAULT, { raw = null } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-line-guard-')));
  made.push(dir);
  for (const f of FILES) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), ''); }
  mkdirSync(path.join(dir, '.claude'), { recursive: true });
  if (raw !== null) writeFileSync(path.join(dir, '.claude/bootstrap.json'), raw);
  else if (commands) writeFileSync(path.join(dir, '.claude/bootstrap.json'), JSON.stringify({ project: { name: 'acme-web' }, stack: { commands } }));
  return dir;
}

/** Runs the hook on a Bash command in the repo. env: extra env values; cwd: the input cwd (default the root). */
function check(dir, command, { env = {}, cwd = dir, tool = 'Bash' } = {}) {
  const input = JSON.stringify({ tool_name: tool, tool_input: { command }, cwd });
  return run([], { input, env: { CLAUDE_PROJECT_DIR: dir, ...env }, cwd: dir });
}

const blocked = (r, msg) => { assert.equal(r.code, 2, msg); return r.stderr; };
const passes = (r, msg) => { assert.equal(r.code, 0, `${msg}: ${r.stderr}`); assert.equal(r.stderr, ''); };

const ROW_CASES = [
    ['pnpm test', 'full', null],
    ['pnpm exec vitest run src/orders.test.ts', 'one', 'src/orders.test.ts'],
    ['npx -y vitest run src/orders.test.ts', 'one', 'src/orders.test.ts'],
    ['./node_modules/.bin/vitest', 'one', null],
    ['vitest --reporter dot src/a.test.mjs', 'one', null],
    ['vitest -t "adds a note"', 'one', null],
    ['cd app && pnpm exec vitest run src/orders.test.ts', 'one', null],
    ['pnpm exec vitest run src/orders.test.ts 2>&1', 'one', 'src/orders.test.ts'],
    ['pnpm exec vitest run "src/orders.test.ts"', 'one', 'src/orders.test.ts'],
    ['for f in a b; do pnpm test; done', 'full', null],
    ['pnpm --filter web test', 'full', null],
    ['timeout 60 pnpm test', 'full', null],
    ['CI=1 pnpm test', 'full', null],
    ['CHECK_SLOT_GUARD=0 pnpm test', 'full', null],
    ['ls; pnpm test', 'full', null],
    ['bash -c "pnpm test"', 'full', null],
    ['echo "$(pnpm test)"', 'full', null],
    ['cat <<EOF | bash\npnpm test\nEOF', 'full', null],
    ['echo `pnpm test`', 'full', null],
    ['echo "`pnpm test`"', 'full', null],
    ['out=$(pnpm test)', 'full', null],
];

/** Returns the row of the first segment of the command that runs a test (findTestRun()), or undefined. */
function rowOfCommand(dir, command, answers) {
  const rows = rowsOf({ stack: { commands: answers } });
  for (const seg of segments(command)) {
    const hit = findTestRun(seg, rows, { root: dir, cwd: dir });
    if (hit) return hit.row;
  }
  return undefined;
}
const NO_ROW_CASES = ['npm test', '"npm" test', 'npm t', 'npm run test:unit', 'npm test check-slot.mjs', 'node --test src/a.test.mjs',
  'node --test .claude/scripts/check-slot.mjs src/a.test.mjs', 'node --test tools/check-slot.mjs', 'eval "node --test"', 'yarn test',
  'bun test', 'jest src/a.test.js', 'cargo test add_note', 'go test ./...', 'python3 -m pytest', 'pytest tests/test_a.py'];

test('blocked with a row text (default answers)', () => {
  const d = repo();
  for (const [cmd, row, files] of ROW_CASES) {
    const err = blocked(check(d, cmd), cmd);
    assert.match(err, /runs tests outside the machine-wide test line/, cmd);
    if (files) assert.ok(err.includes(`Run the "Test (one file)" row with the same files: ${LINE} one ${files}.`), `${cmd}: ${err}`);
    else assert.ok(err.includes(`${LINE} one <file> …`), `${cmd}: ${err}`);
    assert.ok(err.includes(`For the whole suite: ${LINE} full.`), `${cmd}: ${err}`);
    assert.ok(!err.includes(`${LINE} e2e`), `${cmd}: ${err}`);
    assert.equal(rowOfCommand(d, cmd, DEFAULT), row, cmd);
  }
  // the e2e row only
  const e2e = blocked(check(d, 'npx playwright test'));
  assert.ok(e2e.includes(`Run the "Test (end to end)" row: ${LINE} e2e.`), e2e);
  assert.ok(!e2e.includes(`${LINE} one`) && !e2e.includes(`${LINE} full`), e2e);
  // a project command as the test command
  const make = repo({ test: 'make check-all' });
  const m = blocked(check(make, 'make check-all'));
  assert.ok(m.includes(`Run the "Test (full)" row: ${LINE} full.`), m);
});

test('blocked with the "no row" text (default answers)', () => {
  const d = repo();
  for (const cmd of NO_ROW_CASES) {
    const err = blocked(check(d, cmd), cmd);
    assert.ok(err.includes('no test row of this project runs'), `${cmd}: ${err}`);
    assert.ok(err.includes('Ask the owner to add a row'), `${cmd}: ${err}`);
    assert.ok(err.includes(`${LINE} one <file>, ${LINE} full, ${LINE} e2e`), `${cmd}: ${err}`);
    assert.ok(!err.includes('with the same files'), `${cmd}: ${err}`);
  }
});

test('the text names only the rows that exist', () => {
  const scoped = blocked(check(repo({ testScoped: DEFAULT.testScoped }), 'npm test'));
  assert.ok(!scoped.includes(`${LINE} full`), scoped);
  const full = blocked(check(repo({ test: 'pnpm test' }), 'pnpm test src/a.test.mjs'));
  assert.ok(full.includes(`Run the "Test (full)" row: ${LINE} full.`) && !full.includes(`${LINE} one`), full);
  const noE2e = blocked(check(repo({ testScoped: DEFAULT.testScoped, test: DEFAULT.test }), 'npx playwright test'));
  assert.ok(noE2e.includes('no test row of this project runs'), noE2e);
  const pw = blocked(check(repo({ testScoped: 'pnpm exec playwright test <file>' }), 'npx playwright test src/a.test.mjs'));
  assert.ok(pw.includes(`${LINE} one src/a.test.mjs.`), pw);
  const e2eOnly = repo({ testE2e: DEFAULT.testE2e });
  const e = blocked(check(e2eOnly, 'pnpm exec playwright test'));
  assert.ok(e.includes(`Run the "Test (end to end)" row: ${LINE} e2e.`), e);
  assert.ok(blocked(check(e2eOnly, 'npm test')).includes('no test row of this project runs'));
});

test('this repo answers: node --test rows', () => {
  const d = repo(THIS_REPO);
  const npm = blocked(check(d, 'npm test'));
  assert.ok(npm.includes(`For the whole suite: ${LINE} full.`) && npm.includes(`${LINE} one <file> …`), npm);
  passes(check(d, 'node --test .claude/scripts/run-usage.selftest.mjs'), 'self-test row');
  const one = `${LINE} one src/a.test.mjs.`;
  assert.ok(blocked(check(d, 'node --test src/a.test.mjs')).includes(one));
  assert.ok(blocked(check(d, 'node --test "src/a.test.mjs"')).includes(one));
  assert.ok(blocked(check(d, 'node --test src/a.test.mjs 2>&1')).includes(one));
  assert.ok(blocked(check(d, 'node --test')).includes(`${LINE} one <file> …`));
  assert.ok(blocked(check(d, 'cd src && node --test a.test.mjs')).includes(`${LINE} one <file> …`));
  assert.ok(blocked(check(d, 'node --test .claude/scripts/orders.selftest.mjs')).includes(`${LINE} one .claude/scripts/orders.selftest.mjs.`));
});

test('env wrappers', () => {
  const d = repo();
  assert.ok(blocked(check(d, 'env CI=1 npm test')).includes('"env CI=1 npm test" runs a test runner that no test row'));
  assert.ok(blocked(check(d, 'env -i CI=1 FOO=2 pnpm test')).includes(`For the whole suite: ${LINE} full.`));
  for (const cmd of ['env -u HOME npm test', 'env -C app npm test', 'env -S "npm test"']) {
    assert.ok(blocked(check(d, cmd), cmd).includes('no test row of this project runs'), cmd);
  }
});

test('unsafe paths give the placeholder', () => {
  const d = repo();
  for (const cmd of ['pnpm exec vitest run "src/my orders.test.ts"', "pnpm exec vitest run 'src/a$b.test.ts'"]) {
    const err = blocked(check(d, cmd), cmd);
    assert.ok(err.includes(`${LINE} one <file> …`), err);
    assert.ok(!err.includes(`${LINE} one src/`), err);
  }
});

test('a non-test row passes, unless a longer test prefix matches', () => {
  const d = repo({ ...DEFAULT, typecheck: 'pnpm run test:types' });
  passes(check(d, 'pnpm run test:types'), 'type check row');
  blocked(check(d, 'npm run test:unit'));
  const o = repo({ build: 'npm run', test: 'npm run test' });
  assert.ok(blocked(check(o, 'npm run test')).includes(`Run the "Test (full)" row: ${LINE} full.`));
  passes(check(o, 'npm run build'), 'build row');
});

test('files from a sub-folder, and a path outside the root', () => {
  const d = repo(THIS_REPO);
  assert.ok(blocked(check(d, 'node --test a.test.mjs', { cwd: path.join(d, 'src') })).includes(`${LINE} one src/a.test.mjs.`));
  const outside = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-line-guard-out-')));
  made.push(outside);
  writeFileSync(path.join(outside, 'b.test.mjs'), '');
  assert.ok(blocked(check(d, `node --test ${path.join(outside, 'b.test.mjs')}`)).includes(`${LINE} one <file> …`));
});

test('a wrapped project command hits the full row', () => {
  const d = repo({ test: 'make check-all' });
  for (const cmd of ['timeout 60 make check-all', 'env CI=1 make check-all']) {
    assert.ok(blocked(check(d, cmd), cmd).includes(`Run the "Test (full)" row: ${LINE} full.`), cmd);
  }
});

test('a row word that holds a mark ends the prefix', () => {
  const make = blocked(check(repo({ test: 'make test JOBS=<workers>' }), 'make test'));
  assert.ok(make.includes(`Run the "Test (full)" row: ${LINE} full.`), make);
  const e2e = blocked(check(repo({ testE2e: 'npm run e2e -- --workers=<workers> --shard=<shard>/<shards>' }), 'npm run e2e'));
  assert.ok(e2e.includes(`Run the "Test (end to end)" row: ${LINE} e2e.`), e2e);
});

test('node options with a value before --test', () => {
  const tsx = repo({ testScoped: 'node --import tsx --test <file>', test: 'npm test' });
  assert.ok(blocked(check(tsx, 'node --test src/a.test.mjs')).includes(`${LINE} one src/a.test.mjs.`));
  const plain = repo(THIS_REPO);
  assert.ok(blocked(check(plain, 'node --import tsx --test src/a.test.mjs')).includes(`${LINE} one src/a.test.mjs.`));
  assert.ok(blocked(check(plain, 'node -r ts-node/register --test src/a.test.mjs')).includes(`${LINE} one src/a.test.mjs.`));
});

test('"--" before the files keeps the files', () => {
  const err = blocked(check(repo(), 'pnpm test -- src/a.test.mjs'));
  assert.ok(err.includes(`${LINE} one src/a.test.mjs.`), err);
});

test('a << inside quotes is no heredoc', () => {
  blocked(check(repo(), 'git commit -m "a << b"\npnpm test'));
  passes(check(repo(), "git commit -m \"$(cat <<'EOF'\npnpm test\nEOF\n)\""), 'a commit message heredoc');
});

test('more wrappers and package manager options', () => {
  const d = repo();
  for (const cmd of ['nohup pnpm test', 'exec pnpm test', 'stdbuf -oL pnpm test', 'pnpm -r test', 'pnpm --recursive test',
    'bash -o pipefail -c "pnpm test"', 'env CI=1 bash -c "pnpm test"', 'nohup sh -c "pnpm test"', 'timeout 60 eval "pnpm test"']) {
    assert.ok(blocked(check(d, cmd), cmd).includes(`For the whole suite: ${LINE} full.`), cmd);
  }
  for (const cmd of ['npm -w web test', 'npm --workspace=web test', 'npm -s test', 'yarn workspace web test']) {
    assert.ok(blocked(check(d, cmd), cmd).includes('no test row of this project runs'), cmd);
  }
});

test('pnpm and yarn run a runner binary by its name', () => {
  const d = repo();
  assert.ok(blocked(check(d, 'pnpm vitest run src/orders.test.ts')).includes(`${LINE} one src/orders.test.ts.`));
  for (const cmd of ['yarn vitest', 'pnpm jest src/a.test.mjs']) blocked(check(d, cmd), cmd);
  passes(check(d, 'pnpm install'), 'pnpm install');
});

test('npm run test, npm run-script test and npm t get the row of npm test', () => {
  const d = repo(THIS_REPO);
  for (const cmd of ['npm run test', 'npm run-script test', 'npm t', 'npm run -s test', 'npm run --silent test', 'npm -C app test']) {
    const err = blocked(check(d, cmd), cmd);
    assert.ok(err.includes(`For the whole suite: ${LINE} full.`) && !err.includes('no test row'), `${cmd}: ${err}`);
  }
  assert.ok(blocked(check(d, 'npm run test -- src/a.test.mjs')).includes(`${LINE} one src/a.test.mjs.`));
  assert.ok(blocked(check(d, 'npm run test:unit')).includes('no test row of this project runs'));
  // two test:* scripts: the unit rows never stand in for the e2e script
  const unit = repo({ testScoped: 'npm run test:unit <file>', test: 'npm run test:unit' });
  const e2e = blocked(check(unit, 'npm run test:e2e'));
  assert.ok(e2e.includes('no test row of this project runs') && !e2e.includes('For the whole suite'), e2e);
  assert.ok(blocked(check(unit, 'npm run test:unit')).includes(`For the whole suite: ${LINE} full.`));
});

test('node test options with a value before --test', () => {
  const d = repo(THIS_REPO);
  for (const cmd of ['node --test-reporter spec --test src/a.test.mjs', 'node --test-name-pattern adds --test src/a.test.mjs', 'node --test-concurrency 1 --test src/a.test.mjs']) {
    blocked(check(d, cmd), cmd);
  }
});

test('command -v only looks a name up', () => {
  const d = repo();
  for (const cmd of ['command -v vitest', 'command -V jest', 'command -pv vitest']) passes(check(d, cmd), cmd);
  blocked(check(d, 'command pnpm test'));
});

test('the self-test exemption needs the root', () => {
  const d = repo(THIS_REPO);
  blocked(check(d, 'cd other && node --test .claude/scripts/check-slot.selftest.mjs'));
  blocked(check(d, 'node --test .claude/scripts/check-slot.selftest.mjs', { cwd: path.join(d, 'src') }));
  passes(check(d, `node --test ${d}/.claude/scripts/check-slot.selftest.mjs`, { cwd: path.join(d, 'src') }), 'absolute form');
});

test('passes', () => {
  const d = repo();
  const cases = [
    `${LINE} one src/a.test.mjs`, `${LINE} full`, 'node --test .claude/scripts/check-slot.selftest.mjs',
    'git commit -m "fix: npm test flake"', 'grep -rn "node --test" docs', 'grep -rn node --test docs',
    'cat > notes.md <<EOF\nnpm test\nEOF', 'npm install', 'npm run build', 'node scripts/build.mjs', 'node script.mjs --test',
  ];
  for (const cmd of cases) passes(check(d, cmd), cmd);
});

test('CHECK_SLOT_GUARD=0 in the env turns the hook off', () => {
  const d = repo();
  const all = [...ROW_CASES.map(([cmd]) => cmd), ...NO_ROW_CASES, 'npx playwright test', 'env CI=1 npm test', 'env -u HOME npm test', 'env -S "npm test"'];
  for (const cmd of all) {
    blocked(check(d, cmd), `without the switch: ${cmd}`);
    passes(check(d, cmd, { env: { CHECK_SLOT_GUARD: '0' } }), cmd);
  }
  const make = repo({ test: 'make check-all' });
  passes(check(make, 'make check-all', { env: { CHECK_SLOT_GUARD: '0' } }), 'make check-all');
});

test('no row, and a missing or bad bootstrap.json, fail open', () => {
  passes(check(repo({ test: '', testScoped: '', testE2e: '' }), 'npm test'), 'no row');
  passes(check(repo(null), 'npm test'), 'no bootstrap.json');
  passes(check(repo(null, { raw: '{ not json' }), 'npm test'), 'bad bootstrap.json');
});

test('bad input exits 0', () => {
  const d = repo();
  const env = { CLAUDE_PROJECT_DIR: d };
  for (const input of ['', '{ bad', JSON.stringify({ tool_name: 'Read', tool_input: { command: 'npm test' } }), JSON.stringify({ tool_name: 'Bash', tool_input: {} })]) {
    passes(run([], { input, env, cwd: d }), input);
  }
});

test('the text', () => {
  const d = repo(THIS_REPO);
  const err = blocked(check(d, 'node --test "src/a.test.mjs"'));
  assert.ok(err.startsWith('Test line: "node --test src/a.test.mjs" runs tests'), err);
  assert.ok(!/[\u0001\u0002]/.test(err), err);
  assert.ok(err.includes('run_in_background: true') && err.includes('timeout: 7200000') && err.trim().endsWith('(AGENTS.md, Commands)'), err);
  assert.ok(err.includes(`Then wait with ${LINE} wait <its output file>.`), err);
  const two = blocked(check(repo(), 'pnpm exec vitest run src/orders.test.ts src/a.test.mjs'));
  assert.ok(two.includes(`${LINE} one src/orders.test.ts src/a.test.mjs.`), two);
  const long = blocked(check(d, `npm test ${'x'.repeat(200)}`));
  const quoted = /^Test line: "([^"]*)"/.exec(long)[1];
  assert.ok(quoted.length <= 120, quoted);
});

test('the root comes from CLAUDE_PROJECT_DIR', () => {
  const d = repo();
  const away = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-line-guard-away-')));
  made.push(away);
  blocked(check(d, 'pnpm test', { cwd: away }));
});

test('with no CLAUDE_PROJECT_DIR, the root is the git top folder of the input cwd', () => {
  const d = repo();
  execFileSync('git', ['init', '-q', d], { stdio: 'ignore' });
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'pnpm test' }, cwd: path.join(d, 'app') });
  const err = blocked(run([], { input, env: {}, cwd: d }), 'cwd in a sub-folder');
  assert.ok(err.includes(`For the whole suite: ${LINE} full.`), err);
});

test('a line call passes only as a real call of the line script, also when a row starts with node', () => {
  const d = repo({ testScoped: 'node <file>', test: 'npm test' });
  passes(check(d, `${LINE} one src/a.test.mjs`), 'the line call');
  passes(check(d, `node ${d}/.claude/scripts/check-slot.mjs one src/a.test.mjs`, { cwd: path.join(d, 'app') }), 'the absolute line call');
  blocked(check(d, `cd app && ${LINE} one src/a.test.mjs`), 'after cd');
  blocked(check(d, 'node tools/check-slot.mjs one src/a.test.mjs'), 'another check-slot.mjs');
  blocked(check(d, `${LINE} one src/a.test.mjs`, { cwd: path.join(d, 'app') }), 'relative form from a sub-folder');
});

test('segments keep shell word values and split outside quotes', () => {
  assert.deepEqual(segments('"npm" test; git commit -m "a; b"').map((s) => s.words), [['npm', 'test'], ['git', 'commit', '-m', 'a; b']]);
  assert.deepEqual(segments('cd x && ls').map((s) => s.afterCd), [false, true]);
});

test('a hand-made wait loop on a .output file is blocked and names the wait command; other loops pass', () => {
  const d = repo();
  const out = '/tmp/claude-1/x/tasks/b1.output';
  for (const cmd of [
    `until grep -qE "^# (pass|fail)" ${out}; do sleep 2; done`,
    `while ! grep -q "exited with code" ${out}; do sleep 5; done; tail -5 ${out}`,
    `for i in $(seq 60); do grep -q done ${out} && break; sleep 10; done`,
    `until [ -s ${out} ]; do sleep 5; done; cat ${out}`,
  ]) {
    const err = blocked(check(d, cmd), cmd);
    assert.ok(err.includes(`${LINE} wait <its output file>`) && err.includes('exit 124'), err);
  }
  for (const cmd of [
    `${LINE} wait ${out}`,
    `grep -E "ℹ (pass|fail)" ${out}`,
    'until curl -s localhost:4911 >/dev/null; do sleep 1; done',
    'sleep 2',
  ]) passes(check(d, cmd), cmd);
  passes(check(d, `until [ -s ${out} ]; do sleep 5; done`, { env: { CHECK_SLOT_GUARD: '0' } }), 'switch off');
});
