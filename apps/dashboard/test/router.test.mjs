// Unit tests of apps/dashboard/core/router.mjs, the pure helpers of the route table.
//
//   node --test apps/dashboard/test/router.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTE_METHODS, findRoute, routeProblems, contextProblems, staleOk } from '../core/router.mjs';

const h = () => {};
const row = (method, path) => ({ method, path, handler: h });

test('router.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../core/router.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('ROUTE_METHODS: GET, POST and *', () => {
  assert.deepEqual(ROUTE_METHODS, ['GET', 'POST', '*']);
});

test('findRoute: an exact GET match, and null for POST when the table has only a GET row', () => {
  const g = row('GET', '/api/scout');
  const t = [row('GET', '/api/other'), g];
  assert.equal(findRoute(t, 'GET', '/api/scout'), g);
  assert.equal(findRoute(t, 'POST', '/api/scout'), null);
});

test('findRoute: a * row matches GET, POST and HEAD', () => {
  const s = row('*', '/api/state');
  for (const m of ['GET', 'POST', 'HEAD']) assert.equal(findRoute([s], m, '/api/state'), s, m);
});

test('findRoute: one path with a GET row and a POST row gives the row of the method', () => {
  const g = row('GET', '/api/launch-gate'), p = row('POST', '/api/launch-gate');
  const t = [g, p];
  assert.equal(findRoute(t, 'GET', '/api/launch-gate'), g);
  assert.equal(findRoute(t, 'POST', '/api/launch-gate'), p);
});

test('findRoute: no prefix, longer path or trailing-slash match', () => {
  const t = [row('*', '/api/chat')];
  for (const p of ['/api/chatx', '/api/chat/nope', '/api/chat/', '/api']) assert.equal(findRoute(t, 'GET', p), null, p);
});

test('findRoute: null for an empty table', () => {
  assert.equal(findRoute([], 'GET', '/'), null);
});

test('staleOk: only stale=1 lets a caller take an old state answer', () => {
  const ok = (query) => staleOk(new URL('http://test/api/state' + query));
  assert.equal(ok('?stale=1'), true);
  assert.equal(ok('?group=acme&stale=1'), true);
  for (const q of ['', '?stale=0', '?stale=', '?stale']) assert.equal(ok(q), false, q);
});

test('routeProblems: [] for a good table', () => {
  assert.deepEqual(routeProblems([
    row('*', '/'), row('GET', '/api/launch-gate'), row('POST', '/api/launch-gate'), row('POST', '/api/archive'),
  ]), []);
});

test('routeProblems: one problem for each bad row', () => {
  const cases = {
    'method PUT': [row('PUT', '/api/x')],
    'path with no leading /': [row('GET', 'api/x')],
    'handler not a function': [{ method: 'GET', path: '/api/x', handler: 'nope' }],
    'two GET rows with the same path': [row('GET', '/api/x'), row('GET', '/api/x')],
    'a * row first, then a POST row': [row('*', '/api/x'), row('POST', '/api/x')],
    'a POST row first, then a * row': [row('POST', '/api/x'), row('*', '/api/x')],
  };
  for (const [name, t] of Object.entries(cases)) {
    const p = routeProblems(t);
    assert.equal(p.length, 1, name + ': ' + JSON.stringify(p));
    assert.equal(typeof p[0], 'string', name);
  }
});

test('routeProblems: a path that is not a string is a problem', () => {
  assert.equal(routeProblems([{ method: 'GET', path: 42, handler: h }]).length, 1);
});

test('contextProblems: [] when every key is present, and null counts as present', () => {
  assert.deepEqual(contextProblems({ a: 1, b: null }, ['a', 'b'], 'x'), []);
});

test('contextProblems: one text per missing key, in the order of needs', () => {
  assert.deepEqual(contextProblems({ a: 1 }, ['a', 'b', 'c'], 'scout'), ['scout needs b', 'scout needs c']);
});

test('contextProblems: a context that is not an object gives one text', () => {
  assert.deepEqual(contextProblems(null, ['a'], 'fleet'), ['fleet has no context']);
  assert.deepEqual(contextProblems(undefined, ['a'], 'fleet'), ['fleet has no context']);
});

test('contextProblems: a key that needs names twice gives one text', () => {
  assert.deepEqual(contextProblems({}, ['a', 'a'], 'x'), ['x needs a']);
});

test('contextProblems: 0 and empty text count as present', () => {
  assert.deepEqual(contextProblems({ a: 0, b: '' }, ['a', 'b'], 'x'), []);
});
