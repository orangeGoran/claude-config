import { test } from 'node:test';
import { assert, readFileSync, writeFileSync, existsSync, unlinkSync, path, at, merged, port, call, groupDir, world, dash, two } from './conductor-helpers.mjs';

test('e2e: dash.mjs reads the checklist, the events and a plan, and adds a note', async () => {
  const slug = '20261129-100000-invoice-export';
  const w = await world('cd-dash', { plans: { [slug]: '# Plan: Invoice export\n\n- **Base**: main\n- **Tickets**: #41\n\n## Goal\n\nx\n' } });
  await w.on(true);
  await w.merge(25);
  let r = await dash('ledger', w.g);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(w.api) && r.stdout.includes(w.web));
  assert.match(r.stdout, /ticket cd-dash-api#41/);
  assert.match(r.stdout, /conductor: on/);
  r = await dash('ledger', w.g, '--json');
  assert.equal(JSON.parse(r.stdout).group, w.g);
  r = await dash('events', w.g, '--limit', '1');
  assert.equal(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /PR #25 merged/);
  r = await dash('plan', w.api, slug);
  assert.match(r.stdout, /^# Plan: Invoice export/);
  r = await dash('plan', w.api, 'nope');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /dash: plan not found/);
  r = await dash('ledger', 'nobody');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /dash: 400 bad group/);
  r = await dash('note', w.g, 'Ticket', '41', 'waits', 'for', 'the', 'API');
  assert.equal(r.stdout.trim(), 'noted');
  assert.match(readFileSync(path.join(groupDir(w.g), 'ledger.md'), 'utf8'), /## Notes\n- \d{4}-\d\d-\d\d \d\d:\d\d Ticket 41 waits for the API\n$/);
  // a --port after the command is a word of the note, not the port
  r = await dash('note', w.g, 'use', '--port', '1', 'here');
  assert.equal(r.stdout.trim(), 'noted', r.stderr);
  assert.match(readFileSync(path.join(groupDir(w.g), 'ledger.md'), 'utf8'), / use --port 1 here\n$/);
  r = await dash();
  assert.equal(r.code, 2);
  assert.match(r.stderr, /usage:/);
  // a name of Object.prototype is no command
  for (const cmd of ['toString', '__proto__', 'constructor']) {
    r = await dash(cmd);
    assert.equal(r.code, 2, cmd);
    assert.match(r.stderr, /usage:/);
  }
});

test('e2e: POST /api/ledger/note: the template, the Notes section, a missing heading, two at once, and bad input', async () => {
  const w = await world('cd-note');
  const note = (text, extra = {}) => call(port, '/api/ledger/note', { method: 'POST', body: { group: w.g, text }, ...extra });
  const f = path.join(groupDir(w.g), 'ledger.md');
  assert.equal(existsSync(f), false);
  let r = await note('first');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.match(readFileSync(f, 'utf8'), /^# Ledger: cd-note\n[\s\S]*## Notes\n- \S+ \S+ first\n$/);
  writeFileSync(f, readFileSync(f, 'utf8') + '\n## Later\n\ny\n');
  r = await note('second\nline');
  assert.equal(r.status, 200);
  assert.match(readFileSync(f, 'utf8'), /- \S+ \S+ first\n- \S+ \S+ second line\n\n## Later\n/);
  writeFileSync(f, '# L\n\n## Goals\n\nz\n');
  await note('third');
  assert.match(readFileSync(f, 'utf8'), /## Goals\n\nz\n\n## Notes\n\n- \S+ \S+ third\n$/);
  writeFileSync(f, '# L\n\n## Notes\n');
  await Promise.all([note('a1'), note('a2')]);
  const t = readFileSync(f, 'utf8');
  assert.ok(t.includes(' a1\n') && t.includes(' a2\n'), 'both notes are in the file');
  assert.deepEqual((await note('')).body, { error: 'bad text' });
  assert.deepEqual((await note('x'.repeat(4001))).body, { error: 'bad text' });
  assert.deepEqual((await call(port, '/api/ledger/note', { method: 'POST', body: { group: 'nobody', text: 'x' } })).body, { error: 'bad group' });
  assert.equal((await call(port, '/api/ledger/note', { method: 'POST', body: { group: w.g, text: 'x' }, headers: { Origin: 'https://evil.example' } })).status, 403);
  unlinkSync(f);
});
