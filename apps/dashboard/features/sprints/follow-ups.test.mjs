// Unit tests of apps/dashboard/features/sprints/follow-ups.mjs, the follow-ups of a sprint read from the events.
//
//   node --test apps/dashboard/features/sprints/follow-ups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followUpsOf, sprintFollowUps, followUpReader } from './follow-ups.mjs';

const leadEv = {
  at: '2026-12-14T08:00:00.000Z', project: 'acme-web', type: 'lead-reply', lead: 'lead-2', ok: true,
  tickets: [{ ref: 'example/acme-web#12', project: 'acme-web' }, { ref: 'example/acme-api#30', project: 'acme-api' }],
  origin: ['#202'],
};
const runEv = {
  at: '2026-12-14T09:00:00.000Z', project: 'acme-api', type: 'run-outcome', slug: '20261214-000000-lang', outcome: 'pr-open',
  tickets: [{ ref: 'example/acme-api#31', project: 'acme-api' }], origin: ['example/acme-api#202'], sprint: 'lang-demo',
};

test('followUpsOf: one item per ticket, run and lead origins, other events give nothing, the first event wins', () => {
  const items = followUpsOf([
    leadEv, runEv,
    { at: '2026-12-14T09:30:00.000Z', project: 'acme-web', type: 'lead-reply', lead: 'lead-1', ok: true, text: 'no tickets' },
    { at: '2026-12-14T09:40:00.000Z', project: 'acme-web', type: 'pr-merged', tickets: [{ ref: 'example/acme-web#99', project: 'acme-web' }] },
    { at: '2026-12-14T10:00:00.000Z', project: 'acme-web', type: 'lead-reply', lead: 'lead-1', tickets: [{ ref: 'example/acme-web#12', project: 'acme-web' }] },
  ]);
  assert.deepEqual(items, [
    { ref: 'example/acme-web#12', project: 'acme-web', originProject: 'acme-web', origin: ['#202'], sprint: null, from: 'lead-2', at: leadEv.at },
    { ref: 'example/acme-api#30', project: 'acme-api', originProject: 'acme-web', origin: ['#202'], sprint: null, from: 'lead-2', at: leadEv.at },
    { ref: 'example/acme-api#31', project: 'acme-api', originProject: 'acme-api', origin: ['example/acme-api#202'], sprint: 'lang-demo', from: 'run 20261214-000000-lang', at: runEv.at },
  ]);
  assert.deepEqual(followUpsOf(null), []);
  assert.equal(followUpsOf([{ ...leadEv, lead: undefined }])[0].from, 'lead');
});

const ticket = (ref, number, repo, projects) => ({ ref, repo, number, label: '', projects });
const item = (over) => ({ ref: 'example/acme-web#12', project: 'acme-web', originProject: 'acme-web', origin: [], sprint: null, from: 'lead-1', at: '2026-12-14T08:00:00.000Z', ...over });
const names = (list) => list.map((f) => f.ref);

test('sprintFollowUps: an item of a named sprint shows only in that sprint', () => {
  const it = item({ sprint: 'lang-demo' });
  assert.deepEqual(names(sprintFollowUps('lang-demo', { tickets: [] }, [it], [])), ['example/acme-web#12']);
  assert.deepEqual(sprintFollowUps('other', { tickets: [ticket('#12', 12, null, [])] }, [it], []), []);
});

test('sprintFollowUps: a bare origin matches by number and the @project rule', () => {
  const it = item({ origin: ['#202'] });
  assert.equal(sprintFollowUps('s', { tickets: [ticket('#202', 202, null, ['acme-web'])] }, [it], []).length, 1);
  assert.equal(sprintFollowUps('s', { tickets: [ticket('#202', 202, null, ['acme-api'])] }, [it], []).length, 0, 'the same number in another project');
  assert.equal(sprintFollowUps('s', { tickets: [ticket('#202', 202, null, [])] }, [it], []).length, 1, 'a ticket with no @project');
  assert.equal(sprintFollowUps('s', { tickets: [ticket('example/acme-web#202', 202, 'example/acme-web', [])] }, [it], []).length, 0,
    'only the sprint ticket names a repo');
  assert.equal(sprintFollowUps('s', { tickets: [ticket('#203', 203, null, [])] }, [it], []).length, 0);
});

test('sprintFollowUps: an origin with a repo matches the same repo, or a bare ticket of its project', () => {
  const it = item({ origin: ['example/acme-web#202'] });
  assert.equal(sprintFollowUps('s', { tickets: [ticket('#202', 202, null, ['acme-web'])] }, [it], []).length, 1);
  assert.equal(sprintFollowUps('s', { tickets: [ticket('Example/Acme-Web#202', 202, 'Example/Acme-Web', [])] }, [it], []).length, 1);
  const other = item({ origin: ['other/lib#202'] });
  assert.equal(sprintFollowUps('s', { tickets: [ticket('example/acme-web#202', 202, 'example/acme-web', [])] }, [other], []).length, 0);
});

test('sprintFollowUps: url, planned and newest first', () => {
  const old = item({ ref: 'example/acme-web#12', sprint: 's', at: '2026-12-14T08:00:00.000Z', origin: ['#202'] });
  const neu = item({ ref: '#13', sprint: 's', at: '2026-12-14T09:00:00.000Z' });
  const rows = [{ keys: ['example/acme-web#12'] }, { keys: ['#99'] }];
  const out = sprintFollowUps('s', { tickets: [] }, [old, neu], rows);
  assert.deepEqual(out, [
    { ref: '#13', url: null, project: 'acme-web', origin: [], from: 'lead-1', at: neu.at, planned: false },
    { ref: 'example/acme-web#12', url: 'https://github.com/example/acme-web/issues/12', project: 'acme-web', origin: ['#202'], from: 'lead-1', at: old.at, planned: true },
  ]);
});

test('followUpReader: caches a file by its size and modify time; a missing file and a bad line give nothing', () => {
  const files = {
    'a.jsonl': JSON.stringify(leadEv) + '\n{"tickets": bad line\n' + JSON.stringify({ type: 'pr-merged', at: 'x' }) + '\n',
    'b.jsonl': JSON.stringify(runEv) + '\n',
  };
  const stats = { 'a.jsonl': { size: 10, mtimeMs: 1 }, 'b.jsonl': { size: 20, mtimeMs: 1 } };
  const reads = [];
  const r = followUpReader({ read: (f) => { reads.push(f); return files[f] || ''; }, stat: (f) => stats[f] || null });
  assert.deepEqual(names(r.items(['b.jsonl', 'a.jsonl', 'missing.jsonl'])), ['example/acme-web#12', 'example/acme-api#30', 'example/acme-api#31'],
    'sorted by the time of the event');
  assert.deepEqual(reads, ['b.jsonl', 'a.jsonl']);
  r.items(['a.jsonl', 'b.jsonl']);
  assert.deepEqual(reads, ['b.jsonl', 'a.jsonl'], 'an unchanged file is not read again');
  stats['a.jsonl'] = { size: 11, mtimeMs: 1 };
  r.items(['a.jsonl', 'b.jsonl']);
  assert.deepEqual(reads, ['b.jsonl', 'a.jsonl', 'a.jsonl'], 'a changed size reads the file again');
});
