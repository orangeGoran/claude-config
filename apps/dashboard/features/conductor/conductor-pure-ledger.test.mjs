import { test } from 'node:test';
import { assert, ownerDecisions, ownerQuestions, poQuestions, readLines, moveLines, noteEdit, writeIfUnchanged, addNote, noteRecover, at, memIo, jl, tmp, two } from './conductor-helpers.mjs';

test('ownerDecisions and ownerQuestions: bullets, joined lines, fences, section ends, cuts', () => {
  const plan = [
    '# Plan: x', '', '## Decisions taken for the owner', '',
    '- D1 first', '- D2 second', '  continues here', '- D3 third', '',
    '```', '## Questions for the owner', '- fenced, not a question', '```', '',
    '## Questions for the owner', '', '- Q1 one?', '- Q2 two?', '', '## Steps', '', '- not a decision',
  ].join('\n');
  assert.deepEqual(ownerDecisions(plan), ['D1 first', 'D2 second continues here', 'D3 third']);
  assert.deepEqual(ownerQuestions(plan), ['Q1 one?', 'Q2 two?']);
  assert.deepEqual(ownerDecisions('# Plan\n\n## Steps\n\n- a\n'), []);
  assert.deepEqual(ownerQuestions(''), []);
  assert.deepEqual(ownerDecisions('```\n## Decisions taken for the owner\n- x\n```\n'), [], 'a fenced heading does not count');
  const long = ownerDecisions('## Decisions taken for the owner\n\n- ' + 'z'.repeat(400) + '\n');
  assert.equal(long[0].length, 300);
  const many = ownerDecisions('## Decisions taken for the owner\n\n' + Array.from({ length: 60 }, (_, i) => '- d' + i).join('\n') + '\n');
  assert.equal(many.length, 50);
  assert.equal(many[49], 'd49');
  // a question in another list style still holds the plan; bold text and a "None." sentence are no bullet
  assert.deepEqual(ownerQuestions('## Questions for the owner\n\n* Q1 star?\n+ Q2 plus?\n1. Q3 number?\n2) Q4 paren?\n**not a bullet**\n'),
    ['Q1 star?', 'Q2 plus?', 'Q3 number?', 'Q4 paren?']);
  assert.deepEqual(ownerQuestions('## Questions for the owner\n\nNone.\n'), []);
  // a "none" bullet is no question; a heading in another case or with a colon still holds the plan
  assert.deepEqual(ownerQuestions('## Questions for the owner\n\n- None\n- n/a.\n'), []);
  assert.deepEqual(ownerQuestions('## Questions for the Owner:\n\n- Q1 drop the old table?\n- None of the rows move?\n'),
    ['Q1 drop the old table?', 'None of the rows move?']);
  assert.deepEqual(ownerDecisions('## decisions taken for the owner\n\n- D1 none\n'), ['D1 none']);
});

test('poQuestions: its own section, none bullets, fences, and its own cut (plan 4c-2 D2)', () => {
  const plan = [
    '# Plan: x', '', '## Questions for the owner', '', '- owner question, not for the PO', '',
    '```', '## Questions for the PO', '- **Q9:** fenced, not a question | A: a | B: b', '```', '',
    '## Questions for the PO', '', '- **Q1:** one | A: a | B: b', '- **Q2:** two | A: a | B: b', '', '## Steps', '', '- not a question',
  ].join('\n');
  assert.deepEqual(poQuestions(plan), ['**Q1:** one | A: a | B: b', '**Q2:** two | A: a | B: b']);
  assert.deepEqual(poQuestions('## Questions for the PO\n\n- None\n'), []);
  assert.deepEqual(poQuestions('# Plan\n\n## Steps\n\n- a\n'), []);
  assert.deepEqual(poQuestions('## Questions for the owner\n\n- Q1 only for the owner?\n'), [], 'the owner section is not read');
  assert.deepEqual(ownerQuestions(plan), ['owner question, not for the PO'], 'the owner reader does not read the PO section');
  // the PO cut is 2000; ownerQuestions keeps the default cut of 300
  const long = '**Q1:** ' + 'w'.repeat(500) + ' | A: a | B: ' + 'z'.repeat(400);
  assert.equal(poQuestions('## Questions for the PO\n\n- ' + long + '\n')[0], long);
  assert.equal(ownerQuestions('## Questions for the owner\n\n- ' + long + '\n')[0].length, 300);
});

test('noteEdit: append, insert before the next heading, fences, and a missing heading', () => {
  const line = '- 2026-11-29 14:00 Ticket 41 waits';
  assert.deepEqual(noteEdit('# Ledger: acme\n\n## Goals\n\n## Holds\n\n## Notes\n', line), { append: true });
  const mid = noteEdit('# L\n\n## Notes\n\n- old\n\n## Later\n\nx\n', line);
  assert.equal(mid.append, false);
  assert.equal(mid.text, '# L\n\n## Notes\n\n- old\n' + line + '\n\n## Later\n\nx\n');
  const empty = noteEdit('## Notes\n## Later\n', line);
  assert.equal(empty.text, '## Notes\n\n' + line + '\n\n## Later\n');
  assert.deepEqual(noteEdit('## Notes\n\n```\n## Later\n```\n', line), { append: true });
  const none = noteEdit('# L\n\n## Goals\n\nx', line);
  assert.equal(none.text, '# L\n\n## Goals\n\nx\n\n## Notes\n\n' + line + '\n');
});

test('writeIfUnchanged: writes only with the same stamp', () => {
  const io = memIo({ f: 'old' });
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'new'), true);
  assert.equal(io.files.f, 'new');
  assert.equal(writeIfUnchanged(io, 'f', { size: 9, mtimeMs: 1 }, 'other'), false);
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 2 }, 'other'), false);
  assert.equal(io.files.f, 'new');
  assert.deepEqual(Object.keys(io.files), ['f'], 'no temporary file is left');
});

test('writeIfUnchanged: an edit made while the temporary file is written is kept', () => {
  const io = memIo({ f: 'old' });
  const write = io.write;
  // another writer changes f right after the temporary file is written, before the rename
  io.write = (file, t) => { write(file, t); if (file !== 'f') io.files.f = 'edited by the owner'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'edited by the owner');
  assert.deepEqual(Object.keys(io.files), ['f'], 'the temporary file is removed');
});

test('addNote: appends under a last Notes heading, inserts before the next heading, and gives 409 for an edit made at the same time', () => {
  const io = memIo({ f: '# Ledger\n\n## Notes\n' });
  assert.deepEqual(addNote(io, 'f', '- one'), { code: 200 });
  assert.equal(io.files.f, '# Ledger\n\n## Notes\n- one\n');
  io.files.f = '## Notes\n\n- one\n\n## Rules\n\n- r\n';
  assert.deepEqual(addNote(io, 'f', '- two'), { code: 200 });
  assert.equal(io.files.f, '## Notes\n\n- one\n- two\n\n## Rules\n\n- r\n');
  // the owner saves the ledger while the note is written: the route answers 409, and the owner's edit stays
  const write = io.write;
  io.write = (file, t) => { write(file, t); if (file !== 'f') io.files.f = 'saved by the owner'; };
  assert.deepEqual(addNote(io, 'f', '- three'), { code: 409, error: 'ledger changed, try again' });
  assert.equal(io.files.f, 'saved by the owner');
  assert.deepEqual(Object.keys(io.files), ['f']);
});

test('writeIfUnchanged: a new file that an editor saves while the old one is moved aside stays', () => {
  const io = memIo({ f: 'old' });
  const rename = io.rename;
  // the editor saves (a new f) right after the old file is moved aside
  io.rename = (from, to) => { rename(from, to); if (from === 'f') io.files.f = 'saved by the editor'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'saved by the editor');
  assert.deepEqual(Object.keys(io.files), ['f'], 'no temporary or moved file is left');
});

test('writeIfUnchanged: a write into the moved file after the first check wins over the note', () => {
  const io = memIo({ f: 'old' });
  const link = io.link;
  // an editor that keeps the file open writes into it while the new file is put in place
  io.link = (from, to) => { link(from, to); if (from === 'f.note-tmp') io.files['f.note-old'] = 'kept open, saved'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'kept open, saved');
  assert.deepEqual(Object.keys(io.files), ['f']);
});

test('writeIfUnchanged: an inode change with the same size and time counts as a change', () => {
  const io = memIo({ f: 'old' });
  io.stat = (f) => (f in io.files ? { size: io.files[f].length, mtimeMs: 1, ino: 2 } : null);
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1, ino: 1 }, 'new'), false);
  assert.equal(io.files.f, 'old');
});

test('noteRecover: a ledger moved aside by a write that never ended comes back', () => {
  const io = memIo({ 'f.note-old': 'the ledger' });
  noteRecover(io, 'f');
  assert.deepEqual(io.files, { f: 'the ledger' });
  const io2 = memIo({ f: 'newer', 'f.note-old': 'older' });
  noteRecover(io2, 'f');
  assert.equal(io2.files.f, 'newer', 'an existing ledger is never replaced');
});

test('readLines and moveLines: moves, front, all, bad lines', () => {
  const io = memIo({ q: jl({ n: 1 }, { n: 2 }, { n: 3 }) });
  assert.equal(moveLines(io, 'q', 's', 2), 2);
  assert.deepEqual(readLines(io, 's'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(io, 'q'), [{ n: 3 }]);
  assert.equal(moveLines(io, 's', 'q', Infinity, { front: true }), 2);
  assert.deepEqual(readLines(io, 'q'), [{ n: 1 }, { n: 2 }, { n: 3 }]);
  assert.equal('s' in io.files, false);
  assert.equal(moveLines(io, 's', 'q', Infinity), 0);
  io.files.b = '{"n":1}\nnot json\n\n{"n":2}\n';
  assert.deepEqual(readLines(io, 'b'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(io, 'missing'), []);
});

test('moveLines: a crash between the two writes repeats lines and never loses one', () => {
  const second = memIo({ q: jl({ n: 1 }, { n: 2 }, { n: 3 }) }, 2);
  assert.throws(() => moveLines(second, 'q', 's', 2), /crash/);
  assert.deepEqual(readLines(second, 's'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(second, 'q'), [{ n: 1 }, { n: 2 }, { n: 3 }]);
  const first = memIo({ q: jl({ n: 1 }), s: jl({ n: 0 }) }, 1);
  assert.throws(() => moveLines(first, 'q', 's', 1), /crash/);
  assert.deepEqual(readLines(first, 's'), [{ n: 0 }]);
  assert.deepEqual(readLines(first, 'q'), [{ n: 1 }]);
});
