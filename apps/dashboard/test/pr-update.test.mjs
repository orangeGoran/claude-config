// Unit tests of apps/dashboard/core/pr-update.mjs, the pure helpers of the PR update after a merge.
//
//   node --test apps/dashboard/test/pr-update.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseVersion, stepKind, bumpVersion, targetVersion, versionFileOf, versionFields, versionSetupOf, conflictSides,
  classifyConflicts, setVersion, hasVersion, prsToUpdate, worktreeVerdict, updateMessage, stopHint, prUpdateView,
  movedReport, STACK_CLOSED_TEXT,
} from '../core/pr-update.mjs';

test('movedReport: the Base line gets the new base, the Stacked on line and every other line stay', () => {
  const text = '# Auto-pipeline run: st-b\n\n- **Plan**: .plans/st-b.md\n- **Base**: `auto/st-a`\n- **Final base**: `main`\n'
    + '- **Stacked on**: #40\n- **Mode**: pr\n\n## Status: PR OPEN — https://example.test/pr/41\n\n- **Base**: `auto/st-a` later\n';
  assert.equal(movedReport(text, 'auto/st-a', 'main'),
    '# Auto-pipeline run: st-b\n\n- **Plan**: .plans/st-b.md\n- **Base**: `main`\n- **Final base**: `main`\n'
    + '- **Stacked on**: #40\n- **Mode**: pr\n\n## Status: PR OPEN — https://example.test/pr/41\n\n- **Base**: `auto/st-a` later\n');
  assert.equal(movedReport('- **Base**: auto/st-a\n- **Stacked on**: #40', 'auto/st-a', 'main'), '- **Base**: `main`\n- **Stacked on**: #40', 'a bare value');
  assert.equal(movedReport('- **Base**: `auto/st-c`\n', 'auto/st-a', 'main'), null, 'another auto/ branch');
  assert.equal(movedReport('- **Base**: `main`\n', 'auto/st-a', 'main'), null, 'Base main');
  assert.equal(movedReport('- **Final base**: `main`\n- **Plan**: x\n', 'auto/st-a', 'main'), null, 'no Base line');
  assert.equal(movedReport('- **Plan**: x\r\n- **Base**: `auto/st-a`\r\n- **Stacked on**: #40\r\n- **Mode**: pr\r\n', 'auto/st-a', 'main'),
    '- **Plan**: x\r\n- **Base**: `main`\r\n- **Stacked on**: #40\r\n- **Mode**: pr\r\n', 'a CRLF report keeps its line ends');
  assert.equal(STACK_CLOSED_TEXT, 'The PR this one is stacked on was closed without a merge. Run the plan again from main, or move the PR by hand.');
});

test('pr-update.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../core/pr-update.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('parseVersion: x.y.z only', () => {
  assert.deepEqual(parseVersion('1.4.0'), [1, 4, 0]);
  assert.equal(parseVersion('1.4'), null);
  assert.equal(parseVersion('1.4.0-beta.1'), null);
  assert.equal(parseVersion(undefined), null);
});

test('stepKind: major, minor, patch, none, lower and bad input', () => {
  assert.equal(stepKind('1.4.0', '1.5.0'), 'minor');
  assert.equal(stepKind('1.4.0', '2.0.0'), 'major');
  assert.equal(stepKind('1.4.0', '1.4.1'), 'patch');
  assert.equal(stepKind('1.4.0', '1.4.0'), 'none');
  assert.equal(stepKind('1.5.0', '1.4.0'), null);
  assert.equal(stepKind('1.4', '1.5.0'), null);
  assert.equal(stepKind('1.4.0', '1.4.0-beta.1'), null);
});

test('bumpVersion: each kind, and bad input', () => {
  assert.equal(bumpVersion('1.5.0', 'minor'), '1.6.0');
  assert.equal(bumpVersion('1.5.0', 'major'), '2.0.0');
  assert.equal(bumpVersion('1.5.0', 'patch'), '1.5.1');
  assert.equal(bumpVersion('1.5', 'minor'), null);
  assert.equal(bumpVersion('1.5.0', 'none'), null);
});

test('targetVersion: the owner chain, a patch after a minor, keeps and errors', () => {
  const t = (mergeBase, head, base) => targetVersion({ mergeBase, head, base });
  assert.deepEqual(t('1.4.0', '1.5.0', '1.5.0'), { version: '1.6.0', kind: 'minor' });
  assert.deepEqual(t('1.5.0', '1.6.0', '1.6.0'), { version: '1.7.0', kind: 'minor' });
  assert.deepEqual(t('1.4.0', '1.4.1', '1.5.0'), { version: '1.5.1', kind: 'patch' });
  assert.deepEqual(t('1.4.0', '1.5.0', '1.4.0'), { keep: true });
  assert.deepEqual(t('1.4.0', '1.4.0', '1.5.0'), { keep: true });
  assert.deepEqual(t('1.4.0', '1.6.0', '1.5.0'), { version: '1.6.0', kind: 'minor' });
  assert.deepEqual(t('1.4.0', undefined, '1.5.0'), { keep: true });
  assert.deepEqual(t(undefined, '1.0.0', undefined), { keep: true });
  assert.ok(t('1.4.0', '1.5.0', undefined).error);
  assert.match(t('1.4.0', null, '1.5.0').error, /does not parse/);
  assert.match(t(null, '1.5.0', '1.5.0').error, /does not parse/);
  assert.match(t('1.4.0', '1.5.0-beta.1', '1.5.0').error, /x\.y\.z/);
  assert.ok(t(undefined, '1.5.0', '1.6.0').error);
});

test('targetVersion by release: the base wins when both sides moved, a keep comes first, and a bad base is an error', () => {
  const t = (mergeBase, head, base) => targetVersion({ mergeBase, head, base, by: 'release' });
  assert.deepEqual(t('1.4.0', '1.5.0', '1.6.0'), { version: '1.6.0', kind: 'base' });
  assert.deepEqual(t('1.4.0', '1.9.0', '1.5.0'), { version: '1.5.0', kind: 'base' }, 'also a lower base');
  assert.deepEqual(t('1.4.0', '1.6.0', '1.6.0'), { version: '1.6.0', kind: 'base' });
  assert.deepEqual(t('1.4.0', '1.4.0', '1.6.0'), { keep: true }, 'only the base moved');
  assert.deepEqual(t('1.4.0', '1.5.0', '1.4.0'), { keep: true }, 'only the PR moved');
  assert.deepEqual(t('1.4.0', '1.4.0', '1.6'), { keep: true }, 'git takes the base, nothing is written');
  assert.equal(t('1.4.0', '1.5.0', undefined).error, 'the base has no version');
  assert.equal(t('1.4.0', '1.5.0', '1.6').error, 'version is not x.y.z: 1.6');
});

test('versionSetupOf: no file, no value and pr give pr; release gives its file; a damaged file gives an error', () => {
  const s = (changelog) => versionSetupOf(JSON.stringify({ project: { name: 'demo' }, changelog }));
  for (const [got, why] of [[versionSetupOf(null), 'no file'], [s(undefined), 'no changelog'], [s({}), 'no versionBy'], [s({ versionBy: 'pr' }), 'pr']])
    assert.deepEqual(got, { by: 'pr' }, why);
  for (const versionFile of ['package.json', 'apps/web/package.json'])
    assert.deepEqual(s({ versionBy: 'release', versionFile }), { by: 'release', file: versionFile });
  for (const text of ['', '{ nope', '[]', 'null', '"x"']) assert.match(versionSetupOf(text).error, /not a JSON object/, text);
  for (const cl of [null, [], 'x']) assert.match(s(cl).error, /changelog in .* is not an object/);
  for (const versionBy of ['tag', null, true]) assert.match(s({ versionBy, versionFile: 'package.json' }).error, /not "pr" or "release"/);
  for (const versionFile of [undefined, '', '../x/package.json', '/x/package.json', 'a b/package.json'])
    assert.match(s({ versionBy: 'release', versionFile }).error, /empty or not a safe path/, String(versionFile));
});

test('versionFileOf: the rendered line, empty, missing, other files and unsafe paths', () => {
  assert.equal(versionFileOf("const VERSION_FILE = 'apps/web/package.json';\n"), 'apps/web/package.json');
  assert.equal(versionFileOf("x\nconst VERSION_FILE = '';\n"), '');
  assert.equal(versionFileOf(null), 'package.json');
  assert.equal(versionFileOf('// no such line\n'), 'package.json');
  assert.equal(versionFileOf("const VERSION_FILE = 'pyproject.toml';"), 'pyproject.toml');
  assert.equal(versionFileOf("const VERSION_FILE = '../x/package.json';"), null);
  assert.equal(versionFileOf("const VERSION_FILE = '/etc/package.json';"), null);
  assert.equal(versionFileOf("const VERSION_FILE = 'a b/package.json';"), null);
});

test('versionFields: none, root, workspace, not a package.json, bad path', () => {
  assert.deepEqual(versionFields(''), { none: true });
  assert.deepEqual(versionFields('package.json'), { file: 'package.json', lock: 'package-lock.json', lockKeys: [[], ['packages', '']] });
  assert.deepEqual(versionFields('apps/web/package.json'),
    { file: 'apps/web/package.json', lock: 'package-lock.json', lockKeys: [['packages', 'apps/web']] });
  for (const other of ['./apps/web/package.json', 'apps/./web/package.json', 'apps//web/package.json'])
    assert.deepEqual(versionFields(other), versionFields('apps/web/package.json'), other);
  assert.equal(versionFields('pyproject.toml'), null);
  assert.equal(versionFields(null), null);
});

const block = (a, b) => '<<<<<<< HEAD\n' + a + '=======\n' + b + '>>>>>>> origin/main\n';

test('conflictSides: one block, two blocks, outside text kept byte for byte', () => {
  const one = 'a\n' + block('b1\n', 'b2\n') + 'c\n';
  assert.deepEqual(conflictSides(one), { ours: 'a\nb1\nc\n', theirs: 'a\nb2\nc\n', blocks: 1 });
  const two = '  x  \n' + block('1\n', '2\n') + '\tmid\n' + block('3\n', '4\n') + 'end';
  assert.deepEqual(conflictSides(two), { ours: '  x  \n1\n\tmid\n3\nend', theirs: '  x  \n2\n\tmid\n4\nend', blocks: 2 });
  assert.deepEqual(conflictSides('plain\n'), { ours: 'plain\n', theirs: 'plain\n', blocks: 0 });
});

test('conflictSides: diff3, unclosed and nested give null', () => {
  assert.equal(conflictSides('<<<<<<< HEAD\na\n||||||| base\nz\n=======\nb\n>>>>>>> x\n'), null);
  assert.equal(conflictSides('<<<<<<< HEAD\na\n=======\nb\n'), null);
  assert.equal(conflictSides('<<<<<<< HEAD\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n'), null);
});

const pkg = (v, extra = '') => '{\n  "name": "web",\n  "version": "' + v + '",' + extra + '\n  "private": true\n}\n';
const PKG_FIELDS = versionFields('package.json');

test('classifyConflicts: version lines only give version', () => {
  const t = '{\n  "name": "web",\n' + block('  "version": "1.4.1",\n', '  "version": "1.5.0",\n') + '  "private": true\n}\n';
  assert.equal(classifyConflicts([{ path: 'package.json', text: t }], PKG_FIELDS), 'version');
  const lock = '{\n  "name": "web",\n' + block('  "version": "1.4.1",\n', '  "version": "1.5.0",\n')
    + '  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "web",\n'
    + block('      "version": "1.4.1"\n', '      "version": "1.5.0"\n') + '    }\n  }\n}\n';
  assert.equal(classifyConflicts([{ path: 'package.json', text: t }, { path: 'package-lock.json', text: lock }], PKG_FIELDS), 'version');
});

test('classifyConflicts: a dependency version line, a dependencies line, README, unreadable and bad sides give other', () => {
  const dep = '{\n  "version": "1.4.0",\n  "packages": {\n    "": { "version": "1.4.0" },\n    "node_modules/x": {\n'
    + block('      "version": "1.0.0"\n', '      "version": "2.0.0"\n') + '    }\n  }\n}\n';
  assert.equal(classifyConflicts([{ path: 'package-lock.json', text: dep }], PKG_FIELDS), 'other');
  const withDeps = '{\n' + block('  "version": "1.4.1",\n  "dependencies": { "x": "1.0.0" },\n',
    '  "version": "1.5.0",\n  "dependencies": { "x": "2.0.0" },\n') + '  "private": true\n}\n';
  assert.equal(classifyConflicts([{ path: 'package.json', text: withDeps }], PKG_FIELDS), 'other');
  assert.equal(classifyConflicts([{ path: 'README.md', text: block('a\n', 'b\n') }], PKG_FIELDS), 'other');
  assert.equal(classifyConflicts([{ path: 'package.json', text: null }], PKG_FIELDS), 'other');
  assert.equal(classifyConflicts([{ path: 'package.json', text: '{\n' + block('  "version": "1",\n', '  "version": \n') + '}\n' }], PKG_FIELDS), 'other');
  assert.equal(classifyConflicts([{ path: 'package.json', text: '{}' }], PKG_FIELDS), 'other');
  const t = '{\n' + block('  "version": "1.4.1"\n', '  "version": "1.5.0"\n') + '}\n';
  assert.equal(classifyConflicts([{ path: 'package.json', text: t }], null), 'other');
  assert.equal(classifyConflicts([{ path: 'package.json', text: t }], { none: true }), 'other');
  assert.equal(classifyConflicts([], PKG_FIELDS), 'none');
});

test('classifyConflicts: a workspace version follows its own fields', () => {
  const lock = '{\n  "version": "9.9.9",\n  "packages": {\n    "apps/web": {\n'
    + block('      "version": "1.4.1"\n', '      "version": "1.5.0"\n') + '    }\n  }\n}\n';
  const files = [{ path: 'package-lock.json', text: lock }];
  assert.equal(classifyConflicts(files, versionFields('apps/web/package.json')), 'version');
  assert.equal(classifyConflicts(files, PKG_FIELDS), 'other');
});

test('setVersion: only the version changes, byte for byte, in each format', () => {
  const two = pkg('1.4.0');
  assert.equal(setVersion(two, '1.6.0', [[]]), two.replace('1.4.0', '1.6.0'));
  const tabs = '{\n\t"name": "web",\n\t"version": "1.4.0"\n}\n';
  assert.equal(setVersion(tabs, '1.6.0', [[]]), tabs.replace('1.4.0', '1.6.0'));
  const noNl = '{"name":"web","version" : "1.4.0"}';
  assert.equal(setVersion(noNl, '1.6.0', [[]]), '{"name":"web","version" : "1.6.0"}');
  const prettier = '{\n  "name": "web",\n  "files": ["dist", "bin"],\n  "version": "1.4.0"\n}\n';
  assert.equal(setVersion(prettier, '1.6.0', [[]]), prettier.replace('1.4.0', '1.6.0'));
});

test('setVersion: the lock file fields, a workspace key, and a dependency with the same text first', () => {
  const lock = JSON.stringify({ name: 'web', version: '1.4.0', lockfileVersion: 3, packages: { '': { name: 'web', version: '1.4.0' },
    'apps/web': { version: '1.4.0' } } }, null, 2) + '\n';
  const out = JSON.parse(setVersion(lock, '1.6.0', [[], ['packages', '']]));
  assert.equal(out.version, '1.6.0');
  assert.equal(out.packages[''].version, '1.6.0');
  assert.equal(out.packages['apps/web'].version, '1.4.0');
  const ws = JSON.parse(setVersion(lock, '2.0.0', [['packages', 'apps/web']]));
  assert.equal(ws.version, '1.4.0');
  assert.equal(ws.packages[''].version, '1.4.0');
  assert.equal(ws.packages['apps/web'].version, '2.0.0');
  const dep = '{\n  "dependencies": { "x": { "version": "1.4.0" } },\n  "version": "1.4.0"\n}\n';
  assert.equal(setVersion(dep, '1.6.0', [[]]), '{\n  "dependencies": { "x": { "version": "1.4.0" } },\n  "version": "1.6.0"\n}\n');
});

test('setVersion: lockfile v1, target already set, bad JSON and no version', () => {
  const v1 = '{\n  "name": "web",\n  "version": "1.4.0",\n  "lockfileVersion": 1\n}\n';
  assert.equal(setVersion(v1, '1.6.0', [[], ['packages', '']]), v1.replace('1.4.0', '1.6.0'));
  const done = '{\n  "version": "1.6.0",\n  "packages": { "": { "version": "1.6.0" } }\n}\n';
  assert.equal(setVersion(done, '1.6.0', [[], ['packages', '']]), done);
  assert.equal(setVersion('{ nope', '1.6.0', [[]]), null);
  assert.equal(setVersion('{\n  "name": "web"\n}\n', '1.6.0', [[]]), null);
});

test('hasVersion: a version at one key, none at the keys (another package), and bad JSON', () => {
  const lock = '{\n  "version": "1.4.0",\n  "packages": { "": { "version": "1.4.0" }, "apps/api": { "version": "2.0.0" } }\n}\n';
  assert.equal(hasVersion(lock, [[], ['packages', '']]), true);
  assert.equal(hasVersion(lock, [['packages', 'apps/web']]), false);
  assert.equal(hasVersion('{ "lockfileVersion": 1 }', [['packages', 'apps/web']]), false);
  assert.equal(hasVersion('{ nope', [[]]), null);
});

test('prsToUpdate: only open same-repo auto/ PRs on the base, sorted, with their head', () => {
  const row = (number, o) => ({ number, headRefName: 'auto/x' + number, headRefOid: 'h' + number, baseRefName: 'main',
    state: 'OPEN', headRepo: 'acme/web', baseRepo: 'acme/web', ...o });
  const rows = [
    row(42, { headRepo: 'Acme/web' }),
    row(40, { headRefName: 'auto/pr-a' }),
    row(44, { baseRefName: 'develop' }),
    row(45, { headRefName: 'feature/x' }),
    row(46, { state: 'CLOSED' }),
    row(47, { headRepo: 'someone/web' }),
    row(48, { headRepo: null }),
    row(49, { headRepo: undefined, baseRepo: undefined }),
    row(41),
  ];
  assert.deepEqual(prsToUpdate(rows, { number: 40, branch: 'auto/pr-a', base: 'main' }), [
    { branch: 'auto/x41', number: 41, base: 'main', head: 'h41' },
    { branch: 'auto/x42', number: 42, base: 'main', head: 'h42' },
  ]);
});

test('stopHint: each kind, and the git text for an unknown kind', () => {
  assert.match(stopHint('conflict'), /\/merge-parent/);
  assert.match(stopHint('version'), /Set the version by hand/);
  assert.match(stopHint('git'), /next merge tries again/);
  assert.equal(stopHint('other'), stopHint('git'));
});

test('worktreeVerdict: each skip reason, use, and no worktree', () => {
  const base = { exists: true, isDashRepo: false, branch: 'auto/x', wanted: 'auto/x', dirty: 0, ahead: 0 };
  assert.deepEqual(worktreeVerdict(base), { use: true });
  assert.deepEqual(worktreeVerdict({ ...base, exists: false }), { use: false });
  assert.match(worktreeVerdict({ ...base, isDashRepo: true }).skip, /dashboard runs/);
  assert.match(worktreeVerdict({ ...base, branch: 'main' }).skip, /is on main/);
  assert.equal(worktreeVerdict({ ...base, dirty: 1 }).skip, 'the run worktree has 1 changed files');
  assert.match(worktreeVerdict({ ...base, ahead: 2 }).skip, /2 commits that are not pushed/);
});

test('updateMessage: with and without a version', () => {
  assert.equal(updateMessage('main', 'auto/pr-b', '1.6.0'), 'chore: merge main into auto/pr-b, version 1.6.0');
  assert.equal(updateMessage('main', 'auto/pr-b'), 'chore: merge main into auto/pr-b');
});

test('prUpdateView: running, then queued, then a stop at the same head; no open PR or a new head gives null', () => {
  const pr = { state: 'OPEN', head: 'aaa' };
  const stop = { at: '2026-12-02T10:00:00Z', head: 'aaa', kind: 'conflict', reason: 'merge conflict in README.md', files: ['README.md'] };
  const queued = { at: '2026-12-02T09:59:00Z', lastReason: 'busy' };
  assert.deepEqual(prUpdateView({ pr, held: true, queued, stop }), { state: 'running' });
  assert.deepEqual(prUpdateView({ pr, held: false, queued, stop }), { state: 'queued', at: queued.at, reason: 'busy' });
  assert.deepEqual(prUpdateView({ pr, held: false, queued: { at: queued.at }, stop: null }), { state: 'queued', at: queued.at, reason: null });
  assert.deepEqual(prUpdateView({ pr, held: false, queued: null, stop }),
    { state: 'stopped', at: stop.at, kind: 'conflict', reason: 'merge conflict in README.md', files: ['README.md'] });
  assert.equal(prUpdateView({ pr: { ...pr, head: 'bbb' }, held: false, queued: null, stop }), null, 'a push hides the stop');
  assert.equal(prUpdateView({ pr, held: false, queued: null, stop: { ...stop, head: null } }), null, 'a stop with no head');
  assert.equal(prUpdateView({ pr: { ...pr, state: 'MERGED' }, held: true, queued, stop }), null, 'a merged PR');
  assert.equal(prUpdateView({ pr: null, held: true, queued, stop }), null, 'no PR');
  assert.equal(prUpdateView({ pr, held: false, queued: null, stop: null }), null, 'nothing to show');
  const many = Array.from({ length: 30 }, (_, i) => 'f' + i);
  assert.equal(prUpdateView({ pr, held: false, queued: null, stop: { ...stop, files: many } }).files.length, 20, 'at most 20 files');
});

// the page's syncView() from main.js: what the status line under the chat header shows
const syncView = (() => {
  const src = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function syncView\(u, d, base\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has syncView()');
  return new Function(m[0] + '\nreturn syncView;')();
})();

test('the chat status line: the PR update states, behind and conflicts, and nothing when up to date', () => {
  const open = { state: 'OPEN', mergeable: 'MERGEABLE', behindBy: 0 };
  const run = syncView({ state: 'running' }, open, 'main');
  assert.equal(run.text, 'Updating from main…');
  assert.equal(run.button, false);
  assert.equal(run.cls, 'live');
  assert.equal(syncView({ state: 'queued', reason: 'busy' }, open, 'main').text, 'Update from main queued · waits until the run, the chat or a Push ends');
  assert.equal(syncView({ state: 'queued', reason: 'held' }, open, 'main').text, 'Update from main queued · waits for another update');
  assert.equal(syncView({ state: 'queued', reason: null }, undefined, 'main').text, 'Update from main queued', 'no PR loaded yet');
  const stop = syncView({ state: 'stopped', reason: 'merge conflict in README.md' }, { ...open, mergeable: 'CONFLICTING' }, 'main');
  assert.deepEqual([stop.cls, stop.ic, stop.text, stop.button], ['bad', 'x', 'The auto-update stopped: merge conflict in README.md', true]);
  const behind = syncView(null, { ...open, behindBy: 21 }, 'main');
  assert.deepEqual([behind.cls, behind.text, behind.button], ['warn', 'Not up to date with main · 21 commits behind', true]);
  assert.match(behind.title, /main has 21 commits this branch does not have/);
  assert.equal(syncView(null, { ...open, behindBy: 1 }, 'main').text, 'Not up to date with main · 1 commit behind');
  const both = syncView(null, { ...open, behindBy: 3, mergeable: 'CONFLICTING' }, 'develop');
  assert.deepEqual([both.cls, both.text], ['bad', 'Not up to date with develop · 3 commits behind · conflicts']);
  assert.equal(syncView(null, open, 'main'), null, 'up to date');
  assert.equal(syncView(null, { ...open, behindBy: null }, 'main'), null, 'the compare call failed and no conflict');
  assert.equal(syncView(null, { ...open, behindBy: 5, state: 'MERGED' }, 'main'), null, 'merged');
  assert.equal(syncView(null, { error: 'gh is not logged in' }, 'main'), null, 'a PR that did not load');
  assert.equal(syncView(null, undefined, 'main'), null, 'not loaded yet');
});
