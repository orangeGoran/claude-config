// Tests of the save of the ✎ Edit dialog of a sprint (POST /api/sprint/text, sprint-edit.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sprintEdit, sprintEditCheck } from './sprint-edit.mjs';
import { parseSprint } from './sprints.mjs';

const TEXT = ['# Sprint: demo', '', '- **Status**: active', '- **Priority**: 2', '- **Deadline**: 2030-01-01 10:00',
  '- **Everything else**: waits', '', '## Goal', '', 'G', '', '## Tickets', '', '1. #41 a', '', '## Checkpoints', '',
  '## Holds', '', '## Cut rule', ''].join('\n');

/**
 * Gives a sprint folder with demo.md = `text`, the save handler on it, the file path and the count of guarded writes.
 * The fake guarded write writes only when the file still has the size and time of `stamp` (as writeIfUnchanged() of
 * the conductor); with `refuse` it always gives false and writes nothing.
 */
function world(text = TEXT, { refuse = false } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sprint-edit-'));
  const file = path.join(dir, 'demo.md');
  writeFileSync(file, text);
  const io = {
    write: (f, t) => writeFileSync(f, t),
    stat: (f) => { try { const s = statSync(f); return { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino }; } catch { return null; } },
  };
  const load = () => {
    const t = readFileSync(file, 'utf8'), sprint = parseSprint(t);
    sprint.errors.push(...(sprint.tickets.some((x) => x.projects.includes('nobody')) ? ['@nobody is not a project of the group'] : []));
    return [{ name: 'demo', file, text: t, stamp: io.stat(file), sprint }];
  };
  const ctx = { groupChatProj: (g) => (g === 'acme' ? 'acme-api' : null), ledgerNow: () => ({ CONDUCTOR_IO: io }) };
  const projectErrors = (g, tickets) => (tickets.some((x) => x.projects.includes('nobody')) ? ['@nobody is not a project of the group'] : []);
  const writes = { n: 0 };
  const write = (fio, f, stamp, t) => {
    writes.n++;
    const now = fio.stat(f);
    if (refuse || !now || !stamp || now.size !== stamp.size || now.mtimeMs !== stamp.mtimeMs) return false;
    fio.write(f, t);
    return true;
  };
  return { save: sprintEdit(ctx, { load, projectErrors, write }), file, writes, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('sprintEdit: a good edit replaces the file; the refusals keep it', () => {
  const w = world();
  try {
    const next = TEXT.replace('1. #41 a', '1. #41 a\n2. #42 b');
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: next, base: TEXT }), { code: 200, body: { ok: true } });
    assert.equal(readFileSync(w.file, 'utf8'), next);
    // the file changed since the dialog loaded it: refused, the newer text stays
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: TEXT, base: TEXT }), { code: 409, body: { error: 'sprint changed, try again' } });
    assert.equal(readFileSync(w.file, 'utf8'), next);
    // the Status line belongs to the buttons
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: next.replace('Status**: active', 'Status**: paused'), base: next }),
      { code: 409, body: { error: 'the Status line changes only with the buttons (Confirm, Pause, Resume, End)' } });
    // a new error is refused
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: next.replace('#42 b', '#42 b @nobody'), base: next }),
      { code: 409, body: { error: 'the sprint has errors: @nobody is not a project of the group' } });
    assert.equal(readFileSync(w.file, 'utf8'), next);
    // the bad requests
    assert.equal(w.save({ group: 'nobody', name: 'demo', text: next, base: next }).code, 400);
    assert.equal(w.save({ group: 'acme', name: 'Bad_Name', text: next, base: next }).code, 400);
    assert.equal(w.save({ group: 'acme', name: 'demo', text: '  ', base: next }).code, 400);
    assert.equal(w.save({ group: 'acme', name: 'demo', text: next }).code, 400);
    assert.equal(w.save({ group: 'acme', name: 'demo', text: 'x'.repeat(64 * 1024 + 1), base: next }).code, 400);
    assert.equal(w.save({ group: 'acme', name: 'nope', text: next, base: next }).code, 404);
    // a text with no last new line gets one
    assert.equal(w.save({ group: 'acme', name: 'demo', text: next.replace('G\n', 'G2\n').trimEnd(), base: next }).code, 200);
    assert.ok(readFileSync(w.file, 'utf8').endsWith('\n'));
    // a save with the same text answers 200 and calls no write
    const same = readFileSync(w.file, 'utf8'), before = w.writes.n;
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: same, base: same }), { code: 200, body: { ok: true } });
    assert.equal(w.writes.n, before);
  } finally { w.done(); }
});

test('sprintEdit: a write that the guard refuses gives 409 and keeps the file', () => {
  const w = world(TEXT, { refuse: true });
  try {
    const next = TEXT.replace('1. #41 a', '1. #41 a\n2. #42 b');
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: next, base: TEXT }), { code: 409, body: { error: 'sprint changed, try again' } });
    assert.equal(w.writes.n, 1);
    assert.equal(readFileSync(w.file, 'utf8'), TEXT);
  } finally { w.done(); }
});

test('sprintEdit: an error that the file already had does not block a save', () => {
  const broken = TEXT.replace('1. #41 a', '1. #41 a @nobody');
  const w = world(broken);
  try {
    const next = broken.replace('G\n', 'G2\n');
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: next, base: broken }), { code: 200, body: { ok: true } });
    // the fix of the error saves too
    assert.deepEqual(w.save({ group: 'acme', name: 'demo', text: TEXT, base: next }), { code: 200, body: { ok: true } });
    assert.equal(readFileSync(w.file, 'utf8'), TEXT);
  } finally { w.done(); }
});

test('sprintEditCheck: a file with no good Status line may get one', () => {
  assert.equal(sprintEditCheck({ status: null, errors: ['no Status'] }, { status: 'proposed', errors: [] }), null);
  assert.equal(sprintEditCheck({ status: 'proposed', errors: [] }, { status: null, errors: [] }),
    'the Status line changes only with the buttons (Confirm, Pause, Resume, End)');
});
