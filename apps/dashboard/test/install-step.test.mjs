import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installKey, installKeyOf, installStep, subLines } from '../core/install-step.mjs';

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
    line: 'pnpm install  --frozen-lockfile', cmd: 'pnpm', args: ['install', '--frozen-lockfile'], manifest: 'package.json', files: ['package.json'],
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

test('installKey(): the same list gives the same key, one changed entry another key; the pinned value stays', () => {
  const list = ['a1b2c3', 'none:pnpm-lock.yaml'];
  assert.equal(installKey(list), installKey([...list]));
  assert.notEqual(installKey(list), installKey(['a1b2c3', 'd4e5f6']));
  // the pinned sha1 of "a1b2c3\nnone:pnpm-lock.yaml": the hash rule itself does not change
  assert.equal(installKey(list), 'bec0942694b94caff8c3c489a323c5dd9a68ea31');
});

test('installStep(): line is the command with trimmed ends; the inner spaces stay', () => {
  assert.equal(installStep({ stack: { installCmd: '\tuv  sync \n' } }).line, 'uv  sync');
});

test('subLines(): the describe part and empty lines go; the leading space and + stay', () => {
  assert.equal(subLines(' 3f2a libs/ui (v1.2)\n+9c1d libs/x\n\n'), ' 3f2a libs/ui\n+9c1d libs/x');
  assert.equal(subLines('-0000 libs/new  \nU7777 libs/conflict (heads/main)'), '-0000 libs/new\nU7777 libs/conflict');
  assert.equal(subLines(''), '');
  assert.equal(subLines(undefined), '');
});

test('subLines(): on an uninitialised line a ( ) at the end is part of the path and stays', () => {
  assert.equal(subLines('-0000 libs/kit (old)\n'), '-0000 libs/kit (old)');
  assert.equal(subLines('+9c1d libs/x (v2)'), '+9c1d libs/x', 'a + line still loses its describe part');
  assert.notEqual(installKeyOf('pnpm install', [], '-0000 libs/kit (old)\n'), installKeyOf('pnpm install', [], '-0000 libs/kit\n'));
});

test('installKeyOf(): the key of the worker rule stays the same (warm worker folders keep their key)', () => {
  // the sha1 that the origin/main worker rule gave for
  // ['pnpm install  --frozen-lockfile', 'none:pnpm-lock.yaml', ' 1111111111111111111111111111111111111111 libs/ui']
  const k = installKeyOf('pnpm install  --frozen-lockfile', ['none:pnpm-lock.yaml'], ' 1111111111111111111111111111111111111111 libs/ui (v1)\n');
  assert.equal(k, 'c5a03cae533205cc9a0e5bd5fb6f41ad61412fce');
  assert.equal(k, installKey(['pnpm install  --frozen-lockfile', 'none:pnpm-lock.yaml', ' 1111111111111111111111111111111111111111 libs/ui']));
});

test('installKeyOf(): another command, entry or submodule commit gives another key; another describe part the same key', () => {
  const subs = ' 3f2a000000000000000000000000000000000000 libs/ui (v1)\n';
  const k = installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'], subs);
  assert.notEqual(installKeyOf('pnpm install --frozen-lockfile', ['a1b2c3', 'none:pnpm-lock.yaml'], subs), k, 'command');
  assert.notEqual(installKeyOf('pnpm install', ['d4e5f6', 'none:pnpm-lock.yaml'], subs), k, 'file entry');
  assert.notEqual(installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'], ' 9c1d000000000000000000000000000000000000 libs/ui (v1)\n'), k, 'submodule commit');
  assert.notEqual(installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'], '+3f2a000000000000000000000000000000000000 libs/ui (v1)\n'), k, 'status character');
  assert.notEqual(installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'], ''), k, 'no submodules');
  assert.equal(installKeyOf('pnpm install', ['a1b2c3', 'none:pnpm-lock.yaml'], ' 3f2a000000000000000000000000000000000000 libs/ui (v2)\n'), k, 'describe part only');
});
