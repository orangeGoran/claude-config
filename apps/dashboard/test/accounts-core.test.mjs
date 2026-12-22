// Unit tests of the learned Claude account names (core/accounts.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync, lstatSync, symlinkSync, existsSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAccountNames, rememberAccount, accountLabel } from '../core/accounts.mjs';

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmpFile = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'accounts-core-'));
  dirs.push(d);
  return path.join(d, 'sub', 'claude-accounts.json');
};

test('rememberAccount saves an account and readAccountNames reads it back', () => {
  const file = tmpFile();
  assert.deepEqual(readAccountNames(file), {});
  assert.equal(rememberAccount(file, { id: 'acct-demo-1', email: 'ana@example.test', org: 'Example Org', plan: 'Max' }), true);
  const names = readAccountNames(file);
  assert.deepEqual(Object.keys(names), ['acct-demo-1']);
  assert.equal(names['acct-demo-1'].email, 'ana@example.test');
  assert.equal(names['acct-demo-1'].org, 'Example Org');
  assert.equal(names['acct-demo-1'].plan, 'Max');
  assert.ok(!Number.isNaN(Date.parse(names['acct-demo-1'].seen)));
});

test('a second account keeps the first one', () => {
  const file = tmpFile();
  rememberAccount(file, { id: 'acct-demo-1', email: 'ana@example.test', org: null, plan: 'Max' });
  rememberAccount(file, { id: 'acct-demo-2', email: 'ben@example.test', org: null, plan: null });
  assert.deepEqual(Object.keys(readAccountNames(file)).sort(), ['acct-demo-1', 'acct-demo-2']);
});

test('an unchanged account does not write the file again; a changed field does', () => {
  const file = tmpFile();
  const acct = { id: 'acct-demo-1', email: 'ana@example.test', org: 'Example Org', plan: 'Max' };
  rememberAccount(file, acct);
  const old = new Date('2026-01-01T00:00:00Z');
  utimesSync(file, old, old);
  assert.equal(rememberAccount(file, { ...acct }), false);
  assert.equal(statSync(file).mtimeMs, old.getTime());
  assert.equal(rememberAccount(file, { ...acct, plan: 'Pro' }), true);
  assert.equal(readAccountNames(file)['acct-demo-1'].plan, 'Pro');
});

test('an account with no id writes nothing', () => {
  const file = tmpFile();
  assert.equal(rememberAccount(file, { id: null, email: 'ana@example.test' }), false);
  assert.equal(rememberAccount(file, null), false);
  assert.equal(existsSync(file), false);
});

test('a bad names file reads as empty', () => {
  const file = tmpFile();
  rememberAccount(file, { id: 'acct-demo-1', email: 'ana@example.test' });
  assert.equal(JSON.parse(readFileSync(file, 'utf8'))['acct-demo-1'].email, 'ana@example.test');
  assert.deepEqual(readAccountNames(path.join(path.dirname(file), 'missing.json')), {});
  writeFileSync(file, '{invalid json');
  assert.deepEqual(readAccountNames(file), {});
  writeFileSync(file, '[]');
  assert.deepEqual(readAccountNames(file), {});
});

test('rememberAccount does not replace a names file that exists but cannot be read', () => {
  const file = tmpFile();
  mkdirSync(path.dirname(file), { recursive: true });
  symlinkSync(file, file);   // a link to itself: each read fails with ELOOP, and a rename would replace it
  assert.throws(() => rememberAccount(file, { id: 'acct-demo-2', email: 'ben@example.test' }), { code: 'ELOOP' });
  assert.ok(lstatSync(file).isSymbolicLink(), 'the file is not replaced');
  assert.deepEqual(readAccountNames(file), {});
});

test('accountLabel gives Unknown, the short id or the email with the plan', () => {
  const names = { 'acct-demo-1': { email: 'ana@example.test', plan: 'Max' }, 'acct-demo-3': { email: 'cy@example.test', plan: null } };
  assert.equal(accountLabel(null, names), 'Unknown');
  assert.equal(accountLabel('acct-demo-2', names), 'Account acct-dem');
  assert.equal(accountLabel('acct-demo-1', names), 'ana@example.test (Max)');
  assert.equal(accountLabel('acct-demo-3', names), 'cy@example.test');
});
