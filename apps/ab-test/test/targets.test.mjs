import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readTargets, targetOf, targetsFile, checkTargets, SECRET_NAME, RESERVED_NAMES, DEFAULT_JUDGE } from '../targets.mjs';
import { TEST_PATH } from '../sandbox.mjs';
import { RUNNABLE_TEST } from '../judge.mjs';
import { folder, writeTargets } from './ab-helpers.mjs';

const ROOT = '/Users/ana/Workspace/shop-web';
const SLUG = '20260105-100000-ana-button';

/** Writes a targets file with the target `web` = `{ root: ROOT, ...web }` and gives the harness root. */
const withWeb = (t, web = {}) => {
  const root = folder(t);
  writeTargets(root, { web: { root: ROOT, ...web } });
  return root;
};

test('a missing file gives no targets, and a valid file gets its defaults filled', (t) => {
  const empty = folder(t);
  assert.deepEqual(readTargets(empty), { targets: {}, file: targetsFile(empty), missing: true });
  const root = withWeb(t, { tickets: [{ pr: 1220, slug: SLUG }] });
  const { targets, missing } = readTargets(root);
  assert.equal(missing, false);
  assert.deepEqual(targets.web, {
    key: 'web', root: ROOT, node: null, store: null, setup: [], setupMinutes: 15, testPattern: TEST_PATH.source,
    judge: DEFAULT_JUDGE, env: {}, envKeys: [], deny: [], probe: [['node', '-v']], tickets: [{ pr: 1220, slug: SLUG }], checks: [], rules: [],
  });
  assert.deepEqual(DEFAULT_JUDGE, [{ match: '\\.(test|selftest)\\.mjs$', suite: 'one', args: ['--test-reporter=tap'], format: 'tap' }]);
  // phase 1 runs only RUNNABLE_TEST files: a helper below test/ is a support file, not a test run
  assert.equal(DEFAULT_JUDGE[0].match, RUNNABLE_TEST.source);
});

test('each bad field throws with its key and field', (t) => {
  const cases = [
    [{ root: 'shop-web' }, /targets\.json: web\.root: must be an absolute path/],
    [{ testPattern: '([' }, /web\.testPattern: must be a regular expression/],
    [{ judge: [{ match: '.', suite: 'unit', format: 'tap' }] }, /web\.judge\[0\]\.suite: must be one of one, e2e, full/],
    [{ judge: [{ match: '(', suite: 'one', format: 'tap' }] }, /web\.judge\[0\]\.match/],
    [{ judge: [{ match: '.', suite: 'one', format: 'junit' }] }, /web\.judge\[0\]\.format/],
    [{ setup: [[]] }, /web\.setup\[0\]: must be a non-empty list of strings/],
    [{ probe: [['node', 3]] }, /web\.probe\[0\]/],
    [{ setupMinutes: 0 }, /web\.setupMinutes: must be a number above 0/],
    [{ setupMinutes: 40000 }, /web\.setupMinutes: must be a number above 0 and at most 35791/],
    [{ tickets: [{ pr: 1220, slug: 'ana-button' }] }, /web\.tickets\[0\]\.slug: must match/],
    [{ tickets: [{ pr: '1220', slug: SLUG }] }, /web\.tickets\[0\]\.pr/],
    [{ deny: ['~/x'] }, /web\.deny\[0\]: must be an absolute path/],
    [{ node: 'node20/bin' }, /web\.node: must be an absolute path/],
    [{ store: '~/pnpm-store' }, /web\.store: must be an absolute path/],
  ];
  for (const [web, re] of cases) {
    const root = withWeb(t, web);
    assert.throws(() => readTargets(root), re, JSON.stringify(web));
  }
  for (const key of ['report', 'judge', 'Web', '1web']) {
    const root = folder(t);
    writeTargets(root, { [key]: { root: ROOT } });
    assert.throws(() => readTargets(root), new RegExp(`targets\\.json: ${key}: the key must match`), key);
  }
  const bad = folder(t);
  writeTargets(bad, '{ not json');
  assert.throws(() => readTargets(bad), /targets\.json: not valid JSON/);
  writeTargets(bad, '{"targets": []}');
  assert.throws(() => readTargets(bad), /targets\.json: targets: must be an object/);
});

test('a valid acceptance field is kept, a missing one stays missing, and each bad acceptance field throws', (t) => {
  const acceptance = { framework: 'Jest 30 with ts-jest', suffixes: ['.spec.ts', '.e2e-spec.ts'] };
  assert.deepEqual(readTargets(withWeb(t, { acceptance })).targets.web.acceptance, acceptance);
  assert.equal('acceptance' in readTargets(withWeb(t)).targets.web, false);
  const cases = [
    ['x', /targets\.json: web\.acceptance: must be an object/],
    [{ suffixes: ['.spec.ts'] }, /web\.acceptance\.framework: must be a text of 1 to 300/],
    [{ framework: 'J'.repeat(301), suffixes: ['.spec.ts'] }, /web\.acceptance\.framework: must be a text of 1 to 300/],
    [{ framework: 'Jest', suffixes: [] }, /web\.acceptance\.suffixes: must be a non-empty list/],
    [{ framework: 'Jest', suffixes: ['spec.ts'] }, /web\.acceptance\.suffixes\[0\]: must start with "\."/],
    [{ framework: 'Jest', suffixes: ['.spec.ts', './a.ts'] }, /web\.acceptance\.suffixes\[1\]/],
    [{ framework: 'Jest', suffixes: [`.${'a'.repeat(20)}`] }, /web\.acceptance\.suffixes\[0\]/],
  ];
  for (const [a, re] of cases) assert.throws(() => readTargets(withWeb(t, { acceptance: a })), re, JSON.stringify(a));
  // 20 characters is the most
  assert.equal(readTargets(withWeb(t, { acceptance: { framework: 'Jest', suffixes: [`.${'a'.repeat(19)}`] } })).targets.web.acceptance.suffixes[0].length, 20);
});

test('valid checks and rules are kept with the defaults filled, and each bad checks or rules field throws', (t) => {
  const checks = [
    { label: 'lint', command: ['pnpm', 'lint:check'] },
    { label: 'migrations', command: ['pnpm', 'migration:check'], paths: ['\\.entity\\.ts$', '^src/migrations/'], needs: ['node', 'db-up.mjs'] },
  ];
  const rules = ['Every query is scoped to the tenant of Ana.'];
  const web = readTargets(withWeb(t, { checks, rules })).targets.web;
  assert.deepEqual(web.checks, [
    { label: 'lint', command: ['pnpm', 'lint:check'], paths: [], needs: null },
    { label: 'migrations', command: ['pnpm', 'migration:check'], paths: ['\\.entity\\.ts$', '^src/migrations/'], needs: ['node', 'db-up.mjs'] },
  ]);
  assert.deepEqual(web.rules, rules);
  const cases = [
    [{ checks: 'pnpm lint' }, /targets\.json: web\.checks: must be a list of checks/],
    [{ checks: [['pnpm', 'lint']] }, /web\.checks\[0\]: must be an object/],
    [{ checks: [{ command: ['pnpm', 'lint'] }] }, /web\.checks\[0\]\.label: must be a text of 1 to 40/],
    [{ checks: [{ label: 'l'.repeat(41), command: ['pnpm'] }] }, /web\.checks\[0\]\.label/],
    [{ checks: [{ label: 'lint', command: ['a'] }, { label: 'lint', command: ['b'] }] }, /web\.checks\[1\]\.label: lint is used twice/],
    [{ checks: [{ label: 'lint', command: [] }] }, /web\.checks\[0\]\.command: must be a non-empty list of strings/],
    [{ checks: [{ label: 'lint', command: 'pnpm lint' }] }, /web\.checks\[0\]\.command/],
    [{ checks: [{ label: 'lint', command: ['pnpm'], paths: ['('] }] }, /web\.checks\[0\]\.paths: must be a list of regular expression texts/],
    [{ checks: [{ label: 'lint', command: ['pnpm'], needs: [] }] }, /web\.checks\[0\]\.needs: must be a non-empty list of strings or null/],
    [{ rules: 'one rule' }, /web\.rules: must be a list of texts of 1 to 500/],
    [{ rules: ['  '] }, /web\.rules: must be a list of texts/],
    [{ rules: ['r'.repeat(501)] }, /web\.rules: must be a list of texts/],
  ];
  for (const [w, re] of cases) assert.throws(() => readTargets(withWeb(t, w)), re, JSON.stringify(w));
});

test('secret-like and reserved env names are refused, in env and in envKeys', (t) => {
  assert.ok(SECRET_NAME.test('GH_TOKEN') && SECRET_NAME.test('OPENAI_API_KEY') && SECRET_NAME.test('OPENAI_APIKEY'));
  for (const name of ['AWS_ACCESS_KEY_ID', 'STRIPE_KEY', 'NPM_AUTH', 'AUTH_HEADER', 'KEY']) assert.ok(SECRET_NAME.test(name), name);
  for (const name of ['NODE_ENV', 'FAKE_JEST_MERGE_0', 'MONKEY_MODE', 'AUTHOR_NAME']) assert.ok(!SECRET_NAME.test(name), name);
  assert.deepEqual(RESERVED_NAMES, ['HOME', 'PATH', 'AB_RUN', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'npm_config_store_dir']);
  const refused = [
    [{ env: { GH_TOKEN: 'gh-test-0000' } }, /web\.env\.GH_TOKEN: looks like a secret/],
    [{ envKeys: ['OPENAI_API_KEY'] }, /web\.envKeys\.OPENAI_API_KEY: looks like a secret/],
    ...['HOME', 'AB_RUN', 'CHECK_SLOT_NO_REMOTE', 'CHECK_SLOT_DIR', 'CHECK_SLOT_PART'].map((n) => [{ env: { [n]: 'x' } }, new RegExp(`web\\.env\\.${n}: is set by the harness`)]),
    ...['PATH', 'npm_config_store_dir'].map((n) => [{ envKeys: [n] }, new RegExp(`web\\.envKeys\\.${n}: is set by the harness`)]),
  ];
  for (const [web, re] of refused) {
    const root = withWeb(t, web);
    assert.throws(() => readTargets(root), re, JSON.stringify(web));
  }
  // a plain setting passes
  const ok = withWeb(t, { env: { npm_config_manage_package_manager_versions: 'false' }, envKeys: ['LANG_EXTRA'] });
  assert.deepEqual(readTargets(ok).targets.web.env, { npm_config_manage_package_manager_versions: 'false' });
});

test('targetOf gives the filled target, and an unknown key throws no target', (t) => {
  const root = withWeb(t);
  assert.equal(targetOf(root, 'web').key, 'web');
  assert.throws(() => targetOf(root, 'nope'), new RegExp(`no target nope in ${targetsFile(root).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.throws(() => targetOf(folder(t), 'web'), /no target web in/);
});

/** A runner: git rev-parse gives an id, `node -v` gives v20.20.2, `pnpm -v` fails. Records each call. */
const fakeRun = (calls) => (cmd, args, opts = {}) => {
  calls.push({ cmd, args, opts });
  if (cmd === 'git') return { status: 0, stdout: 'abcdef1234567890\n', stderr: '' };
  if (cmd === 'node') return { status: 0, stdout: 'v20.20.2\n', stderr: '' };
  return { status: 1, stdout: '', stderr: 'pnpm: made-up failure\n' };
};

test('checkTargets prints each item, runs the probes in the root with the B env, and fails on a failed probe', (t) => {
  const root = folder(t);
  const webRoot = folder(t, 'ab-web-');
  writeTargets(root, { web: { root: webRoot, tickets: [{ pr: 1220, slug: SLUG }] } });
  const calls = [], homes = [];
  const envFor = ({ env, home, mark, target }) => { homes.push(home); assert.equal(mark, 'probe'); assert.equal(target.key, 'web'); return { PATH: env.PATH, HOME: home }; };
  const good = checkTargets({ root, env: { PATH: '/bin', GH_TOKEN: 'gh-test-0000' }, run: fakeRun(calls), envFor });
  assert.equal(good.ok, true, good.lines.join('\n'));
  assert.deepEqual(good.lines, [`web: root ${webRoot} found`, 'web: origin/HEAD abcdef12', 'web: node -v → v20.20.2', 'web: 1 judge rule, 1 ticket, 0 checks, 0 hard rules']);
  const probe = calls.find((c) => c.cmd === 'node');
  assert.equal(probe.opts.cwd, webRoot);
  assert.deepEqual(probe.opts.env, { PATH: '/bin', HOME: homes[0] });
  assert.ok(calls.find((c) => c.cmd === 'git').args.includes('origin/HEAD'));
  // the temp home is removed after the check
  assert.equal(existsSync(homes[0]), false);

  writeTargets(root, { web: { root: webRoot, probe: [['node', '-v'], ['pnpm', '-v']] } });
  const bad = checkTargets({ root, env: { PATH: '/bin' }, run: fakeRun([]), envFor });
  assert.equal(bad.ok, false);
  assert.ok(bad.lines.includes('web: pnpm -v → pnpm: made-up failure  FAILED'), bad.lines.join('\n'));

  writeTargets(root, { web: { root: path.join(webRoot, 'gone') } });
  const gone = checkTargets({ root, env: {}, run: fakeRun([]), envFor });
  assert.equal(gone.ok, false);
  assert.match(gone.lines[0], /root .*gone not found {2}FAILED/);
});

test('checkTargets gives ok false for a missing file, a file with no targets and a bad file', (t) => {
  const envFor = () => ({});
  const root = folder(t);
  const missing = checkTargets({ root, env: {}, run: fakeRun([]), envFor });
  assert.equal(missing.ok, false);
  assert.match(missing.lines[0], /no targets file/);
  writeTargets(root, {});
  const none = checkTargets({ root, env: {}, run: fakeRun([]), envFor });
  assert.equal(none.ok, false);
  assert.match(none.lines[0], /no targets in/);
  writeTargets(root, { web: { root: 'rel' } });
  const bad = checkTargets({ root, env: {}, run: fakeRun([]), envFor });
  assert.equal(bad.ok, false);
  assert.match(bad.lines[0], /web\.root/);
});
