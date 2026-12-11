// Unit tests of the pure project scope and mute helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as scope from '../page/js/shell/scope.js';

const projects = [
  { name: 'demo-api', client: 'Ana Example', group: 'demo', mute: true },
  { name: 'demo-web', client: 'Ana Example', group: 'demo' },
];

test('scopeHas checks empty lists and exact group names', () => {
  assert.equal(scope.scopeHas('group:demo', 'demo-api', []), false);
  assert.equal(scope.scopeHas('group:dem', 'demo-api', projects), false);
  assert.equal(scope.scopeHas('demo-api', 'demo-api', []), true);
});

test('scopeFor switches from a group to a project outside it', () => {
  assert.equal(scope.scopeFor('group:other', 'demo-web', projects), 'demo-web');
  assert.equal(scope.scopeFor('demo-api', 'demo-api', projects), 'demo-api');
});

test('scopeRecentAdd preserves all-project picks and respects a custom limit', () => {
  const recent = ['demo-api', 'demo-web'];
  assert.strictEqual(scope.scopeRecentAdd(recent, ''), recent);
  assert.deepEqual(scope.scopeRecentAdd(recent, 'demo-web', 1), ['demo-web']);
  assert.deepEqual(scope.scopeRecentAdd(recent, 'group:demo', 0), []);
  assert.deepEqual(recent, ['demo-api', 'demo-web']);
});

test('scopeRecentShown filters before applying the limit', () => {
  assert.deepEqual(scope.scopeRecentShown(['', 'gone', 'demo-web', 'demo-api', 'group:demo'], 'demo-web', projects, 1), ['demo-api']);
  assert.deepEqual(scope.scopeRecentShown(['demo-api'], '', projects, 0), []);
});

test('scopeValid checks group membership and empty project lists', () => {
  assert.equal(scope.scopeValid('group:dem', projects), '');
  assert.equal(scope.scopeValid('demo-api', []), '');
});

test('scopeMenu groups interleaved projects and counts a group across clients', () => {
  assert.deepEqual(scope.scopeMenu([]), [{ kind: 'all', value: '' }]);
  assert.deepEqual(scope.scopeMenu([
    projects[0], { name: 'demo-tools', client: 'Ana Example' }, projects[1],
    { name: 'demo-docs', client: 'Example Client', group: 'demo' },
  ]), [
    { kind: 'all', value: '' },
    { kind: 'client', label: 'Ana Example' },
    { kind: 'group', value: 'group:demo', label: 'demo', repos: 3 },
    { kind: 'project', value: 'demo-api', label: 'demo-api', indent: true },
    { kind: 'project', value: 'demo-web', label: 'demo-web', indent: true },
    { kind: 'project', value: 'demo-tools', label: 'demo-tools', indent: false },
    { kind: 'client', label: 'Example Client' },
    { kind: 'group', value: 'group:demo', label: 'demo', repos: 3 },
    { kind: 'project', value: 'demo-docs', label: 'demo-docs', indent: true },
  ]);
});

test('scopeFromUrl keeps an explicitly empty value and group picks', () => {
  assert.equal(scope.scopeFromUrl('', 'demo-api', true), '');
  assert.equal(scope.scopeFromUrl('group:demo', '', false), 'group:demo');
});

test('scopeToUrl maps a missing pick to the all-projects marker', () => {
  assert.equal(scope.scopeToUrl(null), '*');
  assert.equal(scope.scopeToUrl(undefined), '*');
});

test('scopeOpenSwitch changes an outside group only for a new key', () => {
  assert.equal(scope.scopeOpenSwitch('group:other', null, 'demo-api/plan', 'demo-api', projects), 'demo-api');
  assert.equal(scope.scopeOpenSwitch('group:other', null, null, 'demo-api', projects), null);
});

test('muteNames handles unknown groups and retains project order', () => {
  assert.deepEqual(scope.muteNames('group:missing', projects), []);
  assert.deepEqual(scope.muteNames('group:demo', [...projects].reverse()), ['demo-web', 'demo-api']);
});

test('scopeMuted requires a strict true mute flag and a nonempty group', () => {
  assert.equal(scope.scopeMuted('group:missing', projects), false);
  assert.equal(scope.scopeMuted('demo-api', [{ name: 'demo-api', mute: 1 }]), false);
});

test('alertMuted prefers the item project and handles missing or malformed keys', () => {
  assert.equal(scope.alertMuted({ project: 'demo-web' }, 'demo-api/plan', projects), false);
  assert.equal(scope.alertMuted(null, 'demo-api', projects), true);
  assert.equal(scope.alertMuted(null, '/plan', projects), false);
  assert.equal(scope.alertMuted(null, null, projects), false);
});

test('applyMuteLocal retains pending saves at the expiry boundary and removes stale or confirmed saves', () => {
  const state = [{ name: 'demo-api' }, { name: 'demo-web', mute: true }, { name: 'demo-tools', mute: true }];
  const local = {
    'demo-api': { on: true, at: 1000 },
    'demo-web': { on: false, at: 1000 },
    'demo-tools': { on: true, at: 1000 },
    gone: { on: true, at: 1000 },
  };
  scope.applyMuteLocal(state, local, 16000);
  assert.deepEqual(state, [{ name: 'demo-api', mute: true }, { name: 'demo-web' }, { name: 'demo-tools', mute: true }]);
  assert.deepEqual(Object.keys(local), ['demo-api', 'demo-web']);
  scope.applyMuteLocal(state, local, 16001);
  assert.deepEqual(local, {});
});
