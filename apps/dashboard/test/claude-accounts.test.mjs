// Unit tests of core/claude-accounts.mjs with a temporary home folder.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeAccounts } from '../core/claude-accounts.mjs';

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const person = (email) => ({ oauthAccount: { accountUuid: 'id-' + email, emailAddress: email, organizationName: 'Example Org' } });
const home = () => {
  const HOME = mkdtempSync(path.join(os.tmpdir(), 'claude-accounts-'));
  dirs.push(HOME);
  mkdirSync(path.join(HOME, '.claude', 'skills'), { recursive: true });
  writeFileSync(path.join(HOME, '.claude', 'settings.json'), '{}');
  writeFileSync(path.join(HOME, '.claude', '.credentials.json'), '{"fake":"sk-test-0000"}');
  writeFileSync(path.join(HOME, '.claude.json'), JSON.stringify({ ...person('ana@example.test'), hasCompletedOnboarding: true,
    projects: { '/repo/a': { hasTrustDialogAccepted: true, lastCost: 3 }, '/repo/b': { hasTrustDialogAccepted: false } } }));
  return { HOME, CENTRAL: path.join(HOME, 'central'), ENV: {} };
};

test('add: a private folder with links to the shared parts, and no part of the sign-in', () => {
  const o = home(), acc = claudeAccounts(o), key = acc.add(), dir = path.join(o.HOME, '.claude-accounts', key);
  assert.equal(key, 'a2');
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  for (const name of ['skills', 'settings.json', 'projects']) assert.equal(readlinkSync(path.join(dir, name)), path.join(o.HOME, '.claude', name));
  assert.equal(existsSync(path.join(dir, '.credentials.json')), false);
  assert.deepEqual(json(path.join(dir, '.claude.json')), { hasCompletedOnboarding: true, projects: { '/repo/a': { hasTrustDialogAccepted: true } } });
  assert.equal(lstatSync(path.join(dir, '.claude.json')).isSymbolicLink(), false);
  assert.equal(acc.add(), 'a2', 'a sign-in that did not finish: the same folder again');
  assert.deepEqual(acc.list().map((a) => a.key), ['main']);
});

test('use: sets the folder for new processes, keeps it over a restart, and main gives the first value back', () => {
  const o = home(), acc = claudeAccounts(o), dir = path.join(o.HOME, '.claude-accounts', acc.add());
  assert.throws(() => acc.use('a2'), /not signed in/);
  assert.throws(() => acc.use('a9'), /not signed in/);
  const file = path.join(dir, '.claude.json');
  writeFileSync(file, JSON.stringify({ ...json(file), ...person('ben@example.test') }));
  acc.use('a2');
  assert.equal(o.ENV.CLAUDE_CONFIG_DIR, dir);
  assert.deepEqual(acc.list().map((a) => [a.key, a.email, a.active]), [['main', 'ana@example.test', false], ['a2', 'ben@example.test', true]]);
  const ENV = { CLAUDE_CONFIG_DIR: '/first' }, again = claudeAccounts({ ...o, ENV });
  assert.equal(again.active(), 'a2');
  assert.equal(ENV.CLAUDE_CONFIG_DIR, dir);
  again.use('main');
  assert.equal(ENV.CLAUDE_CONFIG_DIR, '/first');
});

test('prepare: adds new trusted projects and keeps the sign-in; a broken file is never written over', () => {
  const o = home(), acc = claudeAccounts(o), key = acc.add(), file = acc.files(key).json;
  writeFileSync(file, JSON.stringify(person('ben@example.test')));
  acc.prepare(key);
  assert.equal(json(file).oauthAccount.emailAddress, 'ben@example.test');
  assert.equal(json(file).projects['/repo/a'].hasTrustDialogAccepted, true);
  writeFileSync(file, '{ half');
  assert.throws(() => acc.prepare(key));
  assert.equal(readFileSync(file, 'utf8'), '{ half');
});

test('list: the same person in two folders shows one time, the account in use first', () => {
  const o = home(), acc = claudeAccounts(o), key = acc.add();
  writeFileSync(acc.files(key).json, JSON.stringify(person('ana@example.test')));
  assert.deepEqual(acc.list().map((a) => a.key), ['main']);
  acc.use(key);
  assert.deepEqual(acc.list().map((a) => a.key), [key]);
});
