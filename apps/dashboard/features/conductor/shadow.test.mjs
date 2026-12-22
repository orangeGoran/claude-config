// The shadow conductor (shadow.mjs, shadow-run.mjs): the dash calls of both sides, their compare, the score, the Codex
// run with a fake codex and the routes. The dialog HTML: checklist/shadow-view.test.mjs.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, existsSync, mkdirSync, chmodSync, rmSync } from 'node:fs';
import path from 'node:path';
import { testTmpDir } from '../../../../test/test-tmp.mjs';
import { shellWords, dashCall, isWriteCall, dashActions, shadowActions, actionKey, compareActions, shadowScore, shadowIntro, shadowPrompt, leadsNamed, ranText } from './shadow.mjs';
import { shadowRunner, shadowRoutes, SHADOW_KEEP, turnUsage, leadsText, conductorShadow, mergeOrderText } from './shadow-run.mjs';

const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = testTmpDir('shadow-'); dirs.push(d); return d; };

test('shellWords: quotes and escapes as a shell', () => {
  assert.deepEqual(shellWords(`send acme-web --new "plan #41, then \\"ship\\""`), ['send', 'acme-web', '--new', 'plan #41, then "ship"']);
  assert.deepEqual(shellWords(`note acme 'a "b" c'`), ['note', 'acme', 'a "b" c']);
  assert.deepEqual(shellWords(`ask acme ""`), ['ask', 'acme', '']);
});

test('dashCall: the dash.mjs path or a leading dash, --port dropped, text quoted again', () => {
  assert.deepEqual(dashCall('node /x/apps/dashboard/dash.mjs --port 4899 send acme-web --new "plan #41"'),
    { verb: 'send', args: ['acme-web', '--new', 'plan #41'], text: 'dash send acme-web --new "plan #41"' });
  assert.equal(dashCall('dash note acme x').verb, 'note');
  // a typed \n in a quoted message stays as typed in the text
  assert.equal(dashCall('dash ask acme "line 1\\nline 2"').text, 'dash ask acme "line 1\\nline 2"');
  assert.equal(dashCall('echo dash note'), null);
  assert.equal(dashCall('git status'), null);
  assert.equal(dashCall('node dash.mjs --port 1'), null);
  // a command that only names the file runs no CLI; a pipe is no verb
  assert.equal(dashCall('grep -n merge-back apps/dashboard/dash.mjs'), null);
  assert.equal(dashCall('ls apps/dashboard/dash.mjs features/*/cli*.mjs'), null);
  assert.equal(dashCall('node apps/dashboard/dash.mjs | head -40'), null);
  assert.equal(dashCall('/usr/local/bin/node /x/dash.mjs note acme x').verb, 'note');
  assert.equal(dashCall('apps/dashboard/dash.mjs note acme x').verb, 'note');
});

test('isWriteCall and dashActions: reads are no actions', () => {
  const w = (l) => isWriteCall(dashCall(l));
  assert.equal(w('dash ledger acme'), false);
  assert.equal(w('dash lead acme-web 2'), false);
  assert.equal(w('dash board acme Todo'), false);
  assert.equal(w('dash board acme --set example/1'), true);
  assert.equal(w('dash notify --group acme list'), false);
  assert.equal(w('dash notify --group acme send hi'), true);
  assert.equal(w('dash note acme x'), true);
  const acts = dashActions(['node d/dash.mjs ledger acme', 'node d/dash.mjs note acme "x"\nnode d/dash.mjs launch acme-api s1', 'ls']);
  assert.deepEqual(acts.map((a) => a.verb), ['note', 'launch']);
});

test('shadowActions: the last dash block; no block is null, an empty block is []', () => {
  assert.equal(shadowActions('I would wait.'), null);
  assert.deepEqual(shadowActions('x\n```dash\n```'), []);
  const r = shadowActions('```dash\nnote acme old\n```\nbetter:\n```dash\n# comment\nsend acme-web --new "plan #41"\ndash ask acme "go 1?"\nledger acme\n```');
  assert.deepEqual(r.map((a) => a.text), ['dash send acme-web --new "plan #41"', 'dash ask acme "go 1?"']);
});

test('actionKey and compareActions: same target is the same action, also with another text', () => {
  const c = (l) => dashCall(l);
  assert.equal(actionKey(c('dash send acme-web --new "x"')), 'send acme-web');
  assert.equal(actionKey(c('dash send --lead 2 acme-web "x"')), 'send acme-web');
  assert.equal(actionKey(c('dash launch acme-api s1 --after p')), 'launch acme-api s1');
  assert.equal(actionKey(c('dash sprint-note acme lang #41 "x"')), 'sprint-note acme lang');
  assert.equal(actionKey(c('dash sprint-merge-session acme lang acme-web')), 'sprint-merge-session acme lang acme-web');
  assert.equal(actionKey(c('dash note acme "x"')), 'note');
  const r = compareActions(
    [c('dash send acme-web --new "plan the frontend"'), c('dash note acme a'), c('dash resume acme-web t')],
    [c('dash send acme-web --new "plan frontend #41"'), c('dash note acme b'), c('dash ask acme "go?"')]);
  assert.equal(r.same, 2);
  assert.equal(r.total, 4);
  assert.deepEqual(r.rows.map((x) => x.match), ['same', 'same', 'claude', 'codex']);
  assert.equal(r.rows[3].codex, 'dash ask acme go?'.replace('go?', '"go?"'));
});

test('shadowScore: match share, picks, medians and the verbs that differ', () => {
  const row = (key, match) => ({ key, match, claude: match === 'codex' ? null : 'c', codex: match === 'claude' ? null : 'x' });
  const cmp = (rows) => ({ rows });
  const s = shadowScore([
    { claude: { ms: 40000 }, codex: { ms: 60000 }, compare: cmp([row('send a', 'same'), row('push a p', 'same'), row('resume a b', 'claude'), row('ask', 'codex')]), pick: { pick: 'claude' } },
    { claude: { ms: 50000 }, codex: { ms: 70000 }, compare: cmp([]), pick: { pick: 'same' } },
    { claude: { ms: 30000 }, codex: null, compare: null },
  ]);
  assert.equal(s.batches, 3);
  assert.equal(s.compared, 2);
  assert.equal(s.matchPct, 60);
  assert.deepEqual(s.picks, { claude: 1, codex: 0, same: 1, wrong: 0 });
  assert.deepEqual(s.medianMs, { claude: 40000, codex: 65000 });
  assert.deepEqual(s.diffs.map((d) => d.verb).sort(), ['ask', 'resume']);
  assert.equal(shadowScore([]).matchPct, null);
  // a note is bookkeeping: it stays out of the share and the diffs, and only counts per side
  const n = shadowScore([{ compare: cmp([row('send a', 'same'), row('note', 'claude'), row('note', 'claude'), row('note', 'same')]) }]);
  assert.equal(n.matchPct, 100);
  assert.deepEqual(n.diffs, []);
  assert.deepEqual(n.notes, { claude: 3, codex: 1 });
  // a turn with only notes counts as one match
  assert.equal(shadowScore([{ compare: cmp([row('note', 'claude')]) }]).matchPct, 100);
});

test('shadowPrompt: a batch as it is; an owner message after the conductor\'s last answer', () => {
  assert.equal(shadowPrompt('batch', 'Events since 14:00:'), 'Events since 14:00:');
  assert.equal(shadowPrompt('owner', 'go 1-3'), 'Message from the owner (the conductor got it too):\ngo 1-3');
  assert.equal(shadowPrompt('owner', 'go 1-3', '1. [conductor] push'),
    "The real conductor's last answer, which the owner answers:\n1. [conductor] push\n\nMessage from the owner (the conductor got it too):\ngo 1-3");
});

test('shadowPrompt and ranText: what the real conductor ran comes first; the lead replies file comes last', () => {
  assert.equal(ranText(null), '');
  assert.equal(ranText([]), 'The real conductor ran no dash command that changes something in its last turn.');
  assert.equal(ranText(['dash push acme-web s1', 'dash launch acme-web s1']), 'The real conductor ran in its last turn:\n- dash push acme-web s1\n- dash launch acme-web s1');
  assert.equal(shadowPrompt('batch', 'Events since 14:00:', '', { ran: ['dash push acme-web s1'], leads: '/g/shadow/leads.txt' }),
    'The real conductor ran in its last turn:\n- dash push acme-web s1\n\nEvents since 14:00:\n\nThe full last replies of the lead chats of this batch are new in /g/shadow/leads.txt.');
  assert.match(shadowPrompt('owner', 'go 1', 'answer', { ran: [] }), /^The real conductor ran no dash command[^\n]*\n\nThe real conductor's last answer/);
});

test('leadsNamed and leadsText: the lead chats of a batch, once each, and their replies in the dash lead form', () => {
  const text = 'Events since 14:00:\n- 14:00 acme-web lead chat done: plan ready\n- 14:01 acme-api lead-2 chat failed (error_max_turns): x\n- 14:02 acme-web lead chat done: again\n- 14:03 acme-web PR #7 opened: lead chat done';
  assert.deepEqual(leadsNamed(text), [{ project: 'acme-web', slot: 'lead' }, { project: 'acme-api', slot: 'lead-2' }]);
  assert.deepEqual(leadsNamed('- 14:00 acme-web lead chat asks you: Bash'), []);
  assert.equal(leadsText([{ project: 'acme-web', slot: 'lead', reply: { at: '2026-11-29T14:00:00Z', ok: true, text: 'FULL REPLY' } }, { project: 'acme-api', slot: 'lead-2', reply: null }]),
    'lead acme-web:\nlast reply 2026-11-29T14:00:00Z (done):\nFULL REPLY\n\nlead-2 acme-api:\n(no reply yet)\n');
});

test('shadowScore: the match share per kind', () => {
  const s = shadowScore([
    { kind: 'batch', compare: { rows: [{ key: 'send a', match: 'same' }] } },
    { kind: 'owner', compare: { rows: [{ key: 'send a', match: 'same' }, { key: 'ask', match: 'codex' }, { key: 'launch a b', match: 'claude' }, { key: 'push a b', match: 'claude' }] } },
    { compare: { rows: [] } },
  ]);
  assert.deepEqual(s.byKind, { batch: 100, owner: 25 });
  assert.equal(s.matchPct, 50);
});

test('shadowIntro: names the snapshot files and the dash block, then the conductor rules', () => {
  const t = shadowIntro({ group: 'acme', intro: 'RULES OF THE CONDUCTOR', files: { dir: '/g', ledger: '/g/shadow/ledger.txt', events: '/g/shadow/events.txt' } });
  assert.match(t, /never act/);
  assert.match(t, /\/g\/shadow\/ledger\.txt/);
  assert.match(t, /```dash/);
  assert.ok(t.endsWith('RULES OF THE CONDUCTOR'));
  const g = shadowIntro({ group: 'acme', intro: 'RULES OF THE CONDUCTOR', rules: 'GLOBAL RULES\n', files: { dir: '/g', ledger: '/g/l', events: '/g/e', leads: '/g/shadow/leads.txt' } });
  assert.match(g, /\/g\/shadow\/leads\.txt — the output of dash lead/);
  assert.ok(g.endsWith("RULES OF THE CONDUCTOR\n\nThe owner's global rules follow (the real conductor has them too, as its CLAUDE.md):\n\nGLOBAL RULES"));
});

// a fake codex: records its arguments and stdin, then prints the JSON lines of one turn
const fakeCodex = (dir) => {
  const f = path.join(dir, 'codex');
  writeFileSync(f, `#!/usr/bin/env node
const fs = require('fs');
let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  fs.appendFileSync(${JSON.stringify(path.join(dir, 'calls.jsonl'))}, JSON.stringify({ args: process.argv.slice(2), input, cwd: process.cwd() }) + '\\n');
  const out = (j) => process.stdout.write(JSON.stringify(j) + '\\n');
  out({ type: 'thread.started', thread_id: 'thread-1' });
  out({ type: 'item.completed', item: { type: 'command_execution', command: 'node dash.mjs ledger acme' } });
  out({ type: 'item.completed', item: { type: 'agent_message', text: 'I would plan the frontend.\\n\`\`\`dash\\nsend acme-web --new "plan #41"\\nask acme "lang-toggle failed: go 1 = resume"\\n\`\`\`' } });
  // the session total grows by 10 per call, as codex reports the total of the whole session
  const n = fs.readFileSync(${JSON.stringify(path.join(dir, 'calls.jsonl'))}, 'utf8').trim().split('\\n').length;
  out({ type: 'turn.completed', usage: { input_tokens: 10 * n } });
});
`);
  chmodSync(f, 0o755);
  return f;
};
const fakeDash = (dir) => { const f = path.join(dir, 'dash.cjs'); writeFileSync(f, 'process.stdout.write("DASH " + process.argv.slice(2).join(" "))'); return f; };
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout'); };

test('shadowRunner: a batch runs codex read-only, then resumes its session; both sides compare', async () => {
  const dir = temp(), group = path.join(dir, 'groups', 'acme');
  mkdirSync(group, { recursive: true });
  writeFileSync(path.join(dir, 'CLAUDE.md'), 'OWNER RULES');
  const leadReply = (project, slot) => (project === 'acme-web' && slot === 'lead' ? { at: 't', ok: true, text: 'THE WHOLE LEAD REPLY' } : null);
  const r = shadowRunner({ dirOf: () => group, dashArgs: [fakeDash(dir)], codexCmd: fakeCodex(dir), env: process.env, usageCodex: () => null, leadReply, rulesFile: path.join(dir, 'CLAUDE.md') });
  const id1 = r.newId();
  r.start('acme', id1, 'pr-merged acme-api #7', 'RULES');
  r.claudeDone('acme', id1, { ok: true, reply: 'done', ms: 4000, commands: ['node /x/dash.mjs ledger acme', 'node /x/dash.mjs send acme-web --new "plan the frontend"', 'node /x/dash.mjs resume acme-web t'] });
  const rec = await until(() => { const x = r.list('acme').records[0]; return x?.codex?.status === 'done' && x; });
  assert.equal(rec.text, 'pr-merged acme-api #7');
  assert.deepEqual(rec.compare.rows.map((x) => x.match), ['same', 'claude', 'codex']);
  assert.deepEqual(rec.codex.commands, ['node dash.mjs ledger acme']);
  // the snapshot files come from the dash CLI of this dashboard
  assert.equal(readFileSync(path.join(group, 'shadow', 'ledger.txt'), 'utf8'), 'DASH ledger acme\n' + 'Merge order saved with dash merge-order (first one first): none\n');
  assert.equal(readFileSync(path.join(group, 'shadow', 'events.txt'), 'utf8'), 'DASH events acme --limit 40');
  const calls = () => readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const first = calls()[0];
  assert.deepEqual(first.args.slice(0, 1), ['exec']);
  assert.ok(first.args.includes('sandbox_mode="read-only"'));
  assert.match(first.input, /never act/);
  assert.match(first.input, /RULES\n\nThe owner's global rules follow[^\n]*\n\nOWNER RULES\n\npr-merged acme-api #7$/);
  assert.equal(existsSync(path.join(group, 'shadow', 'leads.txt')), false, 'no lead in the batch, no lead file');
  // the next batch with the same intro resumes the session, without the intro
  const id2 = r.newId();
  r.start('acme', id2, 'Events since 14:00:\n- 14:00 acme-web lead chat done: plan rea', 'RULES');
  await until(() => calls().length === 2 && r.list('acme').records[0].codex?.status === 'done');
  const second = calls()[1];
  // the conductor's commands of the turn before, and the full lead reply of the batch
  assert.equal(second.input, 'The real conductor ran in its last turn:\n- dash send acme-web --new "plan the frontend"\n- dash resume acme-web t\n\nEvents since 14:00:\n- 14:00 acme-web lead chat done: plan rea\n\nThe full last replies of the lead chats of this batch are new in '
    + path.join(group, 'shadow', 'leads.txt') + '.\n\nThe ledger and events files are new. End with your dash block (an empty block for nothing to do).');
  assert.equal(readFileSync(path.join(group, 'shadow', 'leads.txt'), 'utf8'), 'lead acme-web:\nlast reply t (done):\nTHE WHOLE LEAD REPLY\n');
  assert.deepEqual(second.args.slice(0, 2), ['exec', 'resume']);
  assert.ok(second.args.includes('thread-1'));
  // the usage of a turn is its own, not the session total: 10 for the new session, then 20 − 10 for the resume
  assert.deepEqual(r.list('acme').records.map((x) => x.codex.usage), [{ input_tokens: 10 }, { input_tokens: 10 }]);
  assert.doesNotMatch(second.input, /never act/);
  // a changed intro starts a new session
  r.start('acme', r.newId(), 'x', 'NEW RULES');
  await until(() => calls().length === 3);
  assert.deepEqual(calls()[2].args.slice(0, 2), ['exec', '--json']);
  await until(() => r.list('acme').records[0].codex?.status === 'done');
});

test('shadowRunner: a Codex window at its limit skips the run; picks are saved and checked', async () => {
  const dir = temp(), group = path.join(dir, 'g');
  mkdirSync(group, { recursive: true });
  const usage = { windows: [{ name: 'five_hour', pct: 95, resetsAt: Date.now() + 3600000, at: Date.now() }] };
  const r = shadowRunner({ dirOf: () => group, dashArgs: [fakeDash(dir)], codexCmd: fakeCodex(dir), env: process.env, usageCodex: () => usage });
  const id = r.newId();
  r.start('acme', id, 'events', 'RULES');
  const rec = await until(() => { const x = r.list('acme').records[0]; return x?.codex?.status === 'skipped' && x; });
  assert.match(rec.codex.why, /five_hour/);
  assert.equal(existsSync(path.join(dir, 'calls.jsonl')), false);
  assert.equal(r.pick('acme', id, 'codex', 'asks first'), null);
  assert.deepEqual({ ...r.list('acme').records[0].pick, at: 0 }, { pick: 'codex', why: 'asks first', at: 0 });
  assert.equal(r.pick('acme', id, 'gpt'), 'bad pick');
  assert.equal(r.pick('acme', '../x', 'codex'), 'bad id');
  assert.equal(r.pick('acme', '1700000000000-abcd', 'codex'), 'bad id');
});

test('shadowRunner: an owner message gets the conductor\'s last answer; a busy conductor gives no compare', async () => {
  const dir = temp(), group = path.join(dir, 'g');
  mkdirSync(group, { recursive: true });
  const r = shadowRunner({ dirOf: () => group, dashArgs: [fakeDash(dir)], codexCmd: fakeCodex(dir), env: process.env, usageCodex: () => null });
  const b = r.newId();
  r.start('acme', b, 'Events since 14:00:', 'RULES');
  r.claudeDone('acme', b, { ok: true, reply: '1. [conductor] push acme-api p1', ms: 1000, commands: [] });
  await until(() => r.list('acme').records[0]?.codex?.status === 'done');
  await new Promise((res) => setTimeout(res, 5));
  const o = r.newId();
  r.start('acme', o, 'go 1', 'RULES', 'owner');
  r.claudeSkip('acme', o, 'sent while the conductor was working');
  const rec = await until(() => { const x = r.list('acme').records.find((y) => y.id === o); return x?.codex?.status === 'done' && x; });
  assert.equal(rec.kind, 'owner');
  assert.equal(rec.claude.status, 'skipped');
  assert.equal(rec.compare, null);
  const last = readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).pop();
  assert.match(last.input, /^The real conductor ran no dash command that changes something in its last turn\.\n\nThe real conductor's last answer, which the owner answers:\n1\. \[conductor\] push acme-api p1\n\nMessage from the owner/);
  // a bad kind is a batch
  const x = r.newId();
  r.start('acme', x, 'y', 'RULES', 'other');
  assert.equal(r.list('acme').records.find((y) => y.id === x).kind, 'batch');
  await until(() => r.list('acme').records.every((y) => !['waiting', 'running'].includes(y.codex?.status)));
});

test('turnUsage: the growth of the session total; a new session is its total', () => {
  assert.deepEqual(turnUsage({ input_tokens: 900, cached_input_tokens: 850, x: 'y' }, { input_tokens: 600, cached_input_tokens: 590 }), { input_tokens: 300, cached_input_tokens: 260 });
  assert.deepEqual(turnUsage({ input_tokens: 900 }, null), { input_tokens: 900 });
  assert.equal(turnUsage(null, null), null);
});

test('shadowRunner: a run that this process does not know shows as lost', () => {
  const dir = temp(), group = path.join(dir, 'g'), sd = path.join(group, 'shadow');
  mkdirSync(sd, { recursive: true });
  writeFileSync(path.join(sd, 'batch-1700000000000-abcd.json'), JSON.stringify({ id: '1700000000000-abcd', at: 1, text: 'x' }));
  writeFileSync(path.join(sd, 'codex-1700000000000-abcd.json'), JSON.stringify({ status: 'running', startedAt: 1 }));
  const r = shadowRunner({ dirOf: () => group, dashArgs: [fakeDash(dir)], codexCmd: fakeCodex(dir), env: process.env, usageCodex: () => null });
  const rec = r.list('acme').records[0];
  assert.equal(rec.codex.status, 'lost');
  assert.match(rec.codex.why, /restarted/);
});

test('shadowRunner: keeps only the newest SHADOW_KEEP batches', () => {
  const dir = temp(), group = path.join(dir, 'g'), sd = path.join(group, 'shadow');
  mkdirSync(sd, { recursive: true });
  for (let i = 0; i < SHADOW_KEEP + 3; i++) writeFileSync(path.join(sd, 'batch-' + (1700000000000 + i) + '-0000.json'), '{}');
  writeFileSync(path.join(sd, 'pick-1700000000000-0000.json'), '{}');
  const r = shadowRunner({ dirOf: () => group, dashArgs: [fakeDash(dir)], codexCmd: path.join(dir, 'no-codex'), env: process.env, usageCodex: () => null });
  r.start('acme', r.newId(), 'x', 'RULES');
  const batches = readdirSync(sd).filter((n) => n.startsWith('batch-'));
  assert.equal(batches.length, SHADOW_KEEP);
  assert.equal(existsSync(path.join(sd, 'pick-1700000000000-0000.json')), false);
});

test('shadowRoutes: a bad group or a bad pick is a 400', async () => {
  const calls = [];
  const json = (res, code, body) => calls.push({ code, body });
  const runner = { list: () => ({ records: [], score: {} }), pick: (g, id, p) => (p === 'claude' ? null : 'bad pick') };
  const [get, post] = shadowRoutes(runner, { json, validGroup: (g) => g === 'acme' });
  await get.handler({ res: 0, url: new URL('http://x/api/conductor/shadow?group=other') });
  await get.handler({ res: 0, url: new URL('http://x/api/conductor/shadow?group=ACME') });
  await post.handler({ res: 0, b: { group: 'acme', id: 'x', pick: 'gpt' } });
  await post.handler({ res: 0, b: { group: 'acme', id: 'x', pick: 'claude' } });
  assert.deepEqual(calls.map((c) => c.code), [400, 200, 400, 200]);
});

test('conductorShadow: a batch reads the lead reply from the chat file (no read mark) and writes it to leads.txt', async () => {
  const dir = temp(), seen = [];
  const old = process.env.DASH_CODEX_BIN;
  process.env.DASH_CODEX_BIN = path.join(dir, 'no-codex');
  try {
    const ledger = { conductorQueueFile: (g) => path.join(dir, g, 'conductor-queue.jsonl'), leadChatProj: (n) => (n === 'acme-web' ? { name: 'acme-web-lead' } : null), groupChatProj: () => ({}), loadConductor: () => ({ shadow: 'codex' }) };
    // loadChat only: the shadow gets no saveChat, so it cannot mark the reply as read
    const loadChat = (lp, slot) => { seen.push(lp.name + ' ' + slot); return { lastReply: { at: 't', ok: true, text: 'FULL LEAD REPLY' } }; };
    const sh = conductorShadow({ ledger, dashRepo: dir, port: 1, env: process.env, usageCodex: () => null, json: () => {}, holdsLock: () => true, intro: () => 'RULES', slug: 'conductor', loadChat });
    sh.started('acme', sh.newId(), 'Events since 14:00:\n- 14:00 acme-web lead-2 chat done: plan rea\n- 14:01 other lead chat done: x', 'batch', false);
    assert.deepEqual(seen, ['acme-web-lead lead-2']);
    const f = path.join(dir, 'acme', 'shadow', 'leads.txt');
    await until(() => existsSync(f));
    assert.equal(readFileSync(f, 'utf8'), 'lead-2 acme-web:\nlast reply t (done):\nFULL LEAD REPLY\n\nlead other:\n(no reply yet)\n');
    await until(() => { const c = readdirSync(path.join(dir, 'acme', 'shadow')).find((n) => n.startsWith('codex-')); return c && JSON.parse(readFileSync(path.join(dir, 'acme', 'shadow', c), 'utf8')).status === 'failed'; });
  } finally { if (old === undefined) delete process.env.DASH_CODEX_BIN; else process.env.DASH_CODEX_BIN = old; }
});

test('mergeOrderText: the saved merge order in the snapshot, or none', () => {
  const dir = temp();
  assert.equal(mergeOrderText(dir), 'Merge order saved with dash merge-order (first one first): none\n');
  writeFileSync(path.join(dir, 'merge-order.json'), JSON.stringify({ at: 'x', prs: [{ project: 'acme-api', pr: 7 }, { project: 'acme-web', pr: 9 }] }));
  assert.equal(mergeOrderText(dir), 'Merge order saved with dash merge-order (first one first): acme-api#7, acme-web#9\n');
});
