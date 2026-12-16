import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installKey, installStep } from '../core/install-step.mjs';

test('installStep(): no stack, an empty, blank or non-text installCmd → null', () => {
  assert.equal(installStep(undefined), null);
  assert.equal(installStep(null), null);
  assert.equal(installStep({}), null);
  assert.equal(installStep({ stack: {} }), null);
  assert.equal(installStep({ stack: { installCmd: '' } }), null);
  assert.equal(installStep({ stack: { installCmd: '   ' } }), null);
  assert.equal(installStep({ stack: { installCmd: 42 } }), null);
  assert.equal(installStep({ stack: { installCmd: ['pnpm', 'install'] } }), null);
});

test('installStep(): the command splits on white space; manifest default package.json; files with no lockfiles', () => {
  assert.deepEqual(installStep({ stack: { installCmd: '  pnpm install  --frozen-lockfile ' } }), {
    cmd: 'pnpm', args: ['install', '--frozen-lockfile'], manifest: 'package.json', files: ['package.json'],
  });
});

test('installStep(): a set manifest and lockfiles go into files, as text', () => {
  const s = installStep({ stack: { installCmd: 'uv sync', manifest: ' pyproject.toml ', lockfiles: ['uv.lock', 7] } });
  assert.equal(s.cmd, 'uv');
  assert.deepEqual(s.args, ['sync']);
  assert.equal(s.manifest, 'pyproject.toml');
  assert.deepEqual(s.files, ['pyproject.toml', 'uv.lock', '7']);
  assert.deepEqual(installStep({ stack: { installCmd: 'npm ci', lockfiles: 'package-lock.json' } }).files, ['package.json'], 'lockfiles that is not a list is not read');
});

test('installKey(): the same list gives the same key, one changed entry another key; the value of the old branch-suite key stays', () => {
  const list = ['a1b2c3', 'none:pnpm-lock.yaml'];
  assert.equal(installKey(list), installKey([...list]));
  assert.notEqual(installKey(list), installKey(['a1b2c3', 'd4e5f6']));
  // the pinned sha1 of "a1b2c3\nnone:pnpm-lock.yaml": the saved keys of the branch suites stay valid
  assert.equal(installKey(list), 'bec0942694b94caff8c3c489a323c5dd9a68ea31');
});
