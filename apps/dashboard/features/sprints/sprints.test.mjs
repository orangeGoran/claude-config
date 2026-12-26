// Unit tests of apps/dashboard/features/sprints/sprints.mjs, the pure helpers of the sprints.
//
//   node --test apps/dashboard/test/sprints.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  safeSprintName, parseSprintLine, parseTime, parseRef, parseSprint, sprintText, setSprintStatus, setSprintHeader, addSprintTicket,
  sprintView, checkpointChanges, slotOrder, sprintOverlaps, plansSprintTicket, sprintRefKey, sprintReport, sprintBrief,
  KINDS, sprintBranchName, sprintBaseProblem, parseEnginesLine, enginesLine, setSprintEngines, setSprintKind,
  mergeBackOrder, mergeBackPr, mergeBackDone, mergeDue, mergeNoted, mergeEvents, planBaseValues,
} from './sprints.mjs';
import { ENGINE_STEPS } from '../../engines.mjs';

test('mergeDue: no entry or another day is due; the same day is not', () => {
  assert.equal(mergeDue(undefined, '2026-12-14'), true);
  assert.equal(mergeDue(null, '2026-12-14'), true);
  assert.equal(mergeDue({ day: '2026-12-14', result: 'pushed' }, '2026-12-14'), false);
  assert.equal(mergeDue({ day: '2026-12-13' }, '2026-12-14'), true);
});

test('mergeNoted: the D5 key of a conflict or a stop; null for pushed and up-to-date', () => {
  assert.equal(mergeNoted({ result: 'pushed' }), null);
  assert.equal(mergeNoted({ result: 'up-to-date' }), null);
  assert.equal(mergeNoted(null), null);
  const a = mergeNoted({ result: 'conflicts', tip: 'abc123', files: ['src/i18n.ts', 'README.md'] });
  assert.equal(a, 'conflicts:abc123:README.md,src/i18n.ts');
  assert.equal(mergeNoted({ result: 'conflicts', tip: 'abc123', files: ['README.md', 'src/i18n.ts'] }), a);
  assert.notEqual(mergeNoted({ result: 'conflicts', tip: 'def456', files: ['README.md', 'src/i18n.ts'] }), a);
  assert.equal(mergeNoted({ result: 'stopped', reason: 'the merge script stopped' }), 'stopped:the merge script stopped');
});

test('mergeEvents: one event per distinct problem (D5)', () => {
  const wt = '~/Workspace/worktrees/acme-web/sprint-lang-demo';
  const conflict = { result: 'conflicts', tip: 't1', files: ['src/i18n.ts'] };
  const ev = mergeEvents('lang-demo', 'acme-web', 'main', wt, undefined, conflict);
  assert.deepEqual(ev, [{ type: 'sprint-merge-conflict', sprint: 'lang-demo', repo: 'acme-web', base: 'main', files: ['src/i18n.ts'], worktree: wt }]);
  // the same conflict again: none
  const saved = { noted: mergeNoted(conflict) };
  assert.deepEqual(mergeEvents('lang-demo', 'acme-web', 'main', wt, saved, conflict), []);
  // the owner fixed it: pushed clears the key, and no event; then a new conflict gives one event
  assert.deepEqual(mergeEvents('lang-demo', 'acme-web', 'main', wt, saved, { result: 'pushed' }), []);
  assert.equal(mergeEvents('lang-demo', 'acme-web', 'main', wt, { noted: null }, { result: 'conflicts', tip: 't2', files: ['src/i18n.ts'] }).length, 1);
  // a conflict in other files on the same day: one event
  assert.equal(mergeEvents('lang-demo', 'acme-web', 'main', wt, saved, { result: 'conflicts', tip: 't1', files: ['src/app.ts'] }).length, 1);
  // a stop
  const stop = { result: 'stopped', reason: 'origin/sprint/lang-demo is missing: run dash sprint-branch' };
  assert.deepEqual(mergeEvents('lang-demo', 'acme-api', 'develop', wt, undefined, stop), [{
    type: 'sprint-merge-stopped', sprint: 'lang-demo', repo: 'acme-api', base: 'develop', reason: stop.reason, worktree: wt }]);
  assert.deepEqual(mergeEvents('lang-demo', 'acme-api', 'develop', wt, { noted: mergeNoted(stop) }, stop), []);
});

test('planBaseValues: the Base header values, without backticks', () => {
  assert.deepEqual(planBaseValues('# P\n\n- **Base**: `sprint/demo`\n\n## Goal\n- **Base**: main\n'), ['sprint/demo']);
  assert.deepEqual(planBaseValues('# P\n\n## Goal\n'), []);
});

test('sprintBrief: counts the tickets and lists the projects of the tickets and of their plans', () => {
  const s = {
    name: 's7-checkout', status: 'active', priority: 1, deadline: 1797616800000, deadlineText: '2026-12-18 18:00',
    tickets: [
      { ref: '#41', projects: [], plans: [], done: true },
      { ref: '#42', projects: ['acme-web', 'acme-api'], plans: [], done: false },
      { ref: '#43', projects: [], plans: [{ project: 'acme-api', slug: 'p43' }], done: false },
      { ref: '#44', projects: [], plans: [], done: false },
    ],
  };
  const b = sprintBrief(s);
  assert.deepEqual(b, { name: 's7-checkout', status: 'active', priority: 1, deadline: 1797616800000, deadlineText: '2026-12-18 18:00',
    ticketsDone: 1, ticketsTotal: 4, projects: ['acme-api', 'acme-web'] });
  assert.equal('tickets' in b, false);
  // a plan project alone is listed too
  assert.deepEqual(sprintBrief({ ...s, tickets: [s.tickets[2]] }).projects, ['acme-api']);
  const empty = sprintBrief({ name: 'x', status: 'proposed', priority: 2, deadline: null, deadlineText: null, tickets: [] });
  assert.equal(empty.ticketsDone, 0);
  assert.equal(empty.ticketsTotal, 0);
  assert.deepEqual(empty.projects, []);
});

test('sprints.mjs imports only the pure engines module: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('./sprints.mjs', import.meta.url), 'utf8');
  const imports = src.match(/^\s*import\s.*$/gm) || [];
  assert.deepEqual(imports, ["import { ENGINE_STEPS, isEngineValue } from '../../engines.mjs';"]);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('safeSprintName: good and bad names', () => {
  for (const s of ['lang-demo', 's1', 'a'.repeat(40)]) assert.equal(safeSprintName(s), true, s);
  for (const s of ['-x', 'Lang', 'a_b', 'a'.repeat(41), '..', '', 7, null]) assert.equal(safeSprintName(s), false, String(s));
});

const plan = (...lines) => ['# Plan: x', '', '- **Base**: main', ...lines, '', '## Goal', '', 'Body.'].join('\n');

test('parseSprintLine: header line, fences, body, bad names, backticks, the first line', () => {
  assert.equal(parseSprintLine(plan('- **Sprint**: lang-demo')), 'lang-demo');
  assert.equal(parseSprintLine(plan('```', '- **Sprint**: lang-demo', '```')), null);
  assert.equal(parseSprintLine(plan() + '\n- **Sprint**: lang-demo'), null);
  assert.equal(parseSprintLine(plan('- **Sprint**: bad_name')), null);
  assert.equal(parseSprintLine(plan('- **Sprint**: `Lang-Demo`')), 'lang-demo');
  assert.equal(parseSprintLine(plan('- **Sprint**: one', '- **Sprint**: two')), 'one');
  assert.equal(parseSprintLine(''), null);
});

test('parseTime: the local time, and null for forms and dates that do not exist', () => {
  assert.equal(parseTime('2026-12-01 18:00'), new Date(2026, 11, 1, 18, 0).getTime());
  for (const s of ['2026-02-30 10:00', '2026-12-01 24:00', '2026-12-01T18:00', '', null]) assert.equal(parseTime(s), null, String(s));
});

test('parseRef: bare and full refs', () => {
  assert.deepEqual(parseRef('#41'), { ref: '#41', repo: null, number: 41 });
  assert.deepEqual(parseRef('example/acme-api#41'), { ref: 'example/acme-api#41', repo: 'example/acme-api', number: 41 });
  for (const s of ['owner/repo#x', '41', '#12345678', '']) assert.equal(parseRef(s), null, s);
});

// the sprint file of the Goal example (plan 3c)
const EXAMPLE = {
  name: 'lang-demo', goal: 'Language support demo', deadline: '2026-12-01 18:00', priority: 1,
  tickets: ['#41 Language support @acme-api @acme-web', '#42 Language picker', '#50 MUST bug', '#51 MUST bug'],
  checkpoints: ['2026-12-01 14:00 #41'],
  holds: ['Do not merge acme-web #41 before acme-api #41'],
  cut: 'If time runs out, #41 first; #42, #50 and #51 move to the next sprint',
};
const exampleText = () => sprintText(EXAMPLE);

test('parseSprint: the example file', () => {
  const s = parseSprint(exampleText());
  assert.deepEqual(s.errors, []);
  assert.equal(s.status, 'proposed');
  assert.equal(s.priority, 1);
  assert.equal(s.everythingElse, 'waits');
  assert.equal(s.goal, 'Language support demo');
  assert.deepEqual(s.tickets.map((t) => t.ref), ['#41', '#42', '#50', '#51']);
  assert.deepEqual(s.tickets[0].projects, ['acme-api', 'acme-web']);
  assert.equal(s.tickets[0].label, 'Language support');
  assert.equal(s.checkpoints.length, 2);
  assert.equal(s.checkpoints[0].id, '2026-12-01 14:00 #41');
  assert.equal(s.checkpoints[0].text, 'by 2026-12-01 14:00: #41');
  assert.equal(s.checkpoints[0].at, parseTime('2026-12-01 14:00'));
  assert.equal(s.checkpoints[1].id, 'deadline 2026-12-01 18:00');
  assert.deepEqual(s.checkpoints[1].refs, ['#41', '#42', '#50', '#51']);
  assert.deepEqual(s.holds, EXAMPLE.holds);
  assert.equal(s.cut, EXAMPLE.cut);
});

test('parseSprint: each error has its sentence', () => {
  const t = exampleText();
  const errs = (text) => parseSprint(text).errors;
  assert.deepEqual(errs(t.replace('- **Status**: proposed\n', '')), ['the Status line is missing or is not proposed, active, paused or ended']);
  assert.deepEqual(errs(t.replace('**Priority**: 1', '**Priority**: 0')), ['the Priority line is missing or is not a number from 1 to 99']);
  // a bad deadline: no deadline checkpoint and no "after the deadline" check
  assert.deepEqual(errs(t.replace('**Deadline**: 2026-12-01 18:00', '**Deadline**: tomorrow')), ['the Deadline line is missing or is not YYYY-MM-DD HH:MM']);
  assert.deepEqual(errs(t.replace('**Everything else**: waits', '**Everything else**: maybe')), ['the Everything else line is not waits or runs']);
  assert.deepEqual(errs(t.replace(/## Tickets\n\n(?:\d+\. .*\n)+/, '## Tickets\n\n').replace('- 2026-12-01 14:00 #41\n', '')), ['the sprint has no ticket']);
  assert.deepEqual(errs(t.replace('2. #42', '2. #41')), ['ticket #41 is listed twice']);
  assert.deepEqual(errs(t.replace('- 2026-12-01 14:00 #41', '- 2026-12-01 14:00 #99')), ['checkpoint 2026-12-01 14:00 #99: #99 is not a ticket of the sprint']);
  assert.deepEqual(errs(t.replace('- 2026-12-01 14:00 #41', '- 2026-12-01 19:00 #41')), ['checkpoint 2026-12-01 19:00 #41: the time is after the deadline']);
  assert.deepEqual(errs(t.replace('2. #42', '2. owner/repo#x')), ['ticket 2: owner/repo#x is not #n or owner/repo#n']);
  const many = sprintText({ ...EXAMPLE, tickets: Array.from({ length: 51 }, (_, i) => '#' + (i + 1) + ' T'), checkpoints: [] });
  assert.deepEqual(errs(many), ['the sprint has more than 50 tickets']);
  // a line that is no item of its list is an error, not a dropped ticket or checkpoint
  assert.deepEqual(errs(t.replace('2. #42', '2) #42')), ['the tickets line "2) #42 Language picker" is not "<n>. <ref> <label>"']);
  assert.deepEqual(errs(t.replace('- 2026-12-01 14:00 #41', '2026-12-01 14:00 #41')), ['the checkpoints line "2026-12-01 14:00 #41" is not "- <time> <ref>, <ref>"']);
  // a ## Tickets heading inside a fence does not count
  const fenced = t.replace(/## Tickets\n\n(?:\d+\. .*\n)+/, '```\n## Tickets\n1. #41 x\n```\n').replace('- 2026-12-01 14:00 #41\n', '');
  assert.deepEqual(errs(fenced), ['the sprint has no ticket']);
});

test('sprintText: round trip and bad fields', () => {
  const s = parseSprint(exampleText());
  const again = parseSprint(sprintText({ ...EXAMPLE }));
  assert.deepEqual(again.tickets, s.tickets);
  assert.deepEqual(again.checkpoints, s.checkpoints);
  assert.deepEqual(again.holds, EXAMPLE.holds);
  assert.equal(again.cut, EXAMPLE.cut);
  assert.deepEqual(sprintText({ ...EXAMPLE, goal: 'a\nb' }), { error: 'bad goal' });
  assert.deepEqual(sprintText({ ...EXAMPLE, goal: '## Tickets' }), { error: 'bad goal' });
  assert.deepEqual(sprintText({ ...EXAMPLE, tickets: ['#1 ' + 'x'.repeat(298)] }), { error: 'bad tickets' });
  assert.deepEqual(sprintText({ ...EXAMPLE, tickets: 'x' }), { error: 'bad tickets' });
  assert.deepEqual(sprintText({ ...EXAMPLE, tickets: [] }), { error: 'bad tickets' });
  assert.deepEqual(sprintText({ ...EXAMPLE, holds: ['```'] }), { error: 'bad holds' });
  assert.deepEqual(sprintText({ ...EXAMPLE, priority: 100 }), { error: 'bad priority' });
  assert.deepEqual(sprintText({ ...EXAMPLE, everythingElse: 'maybe' }), { error: 'bad everythingElse' });
  assert.equal(parseSprint(sprintText({ ...EXAMPLE, everythingElse: 'runs' })).everythingElse, 'runs');
});

// the example text with no Kind line and the status `status`: a sprint file of the old code
const noKind = (status) => exampleText().replace('- **Kind**: branch\n', '').replace('- **Status**: proposed', '- **Status**: ' + status);

test('parseSprint: the Kind line (branch and long give long, base and short give short, another value is an error)', () => {
  assert.deepEqual(KINDS, ['short', 'long']);
  const t = exampleText();
  const s = parseSprint(t);
  assert.equal(s.kind, 'long');
  assert.deepEqual(s.errors, []);
  const withKind = (v) => t.replace('- **Kind**: branch\n', '- **Kind**: ' + v + '\n');
  for (const v of ['branch', 'long', '`Long`', 'BRANCH']) {
    assert.equal(parseSprint(withKind(v)).kind, 'long', v);
    assert.deepEqual(parseSprint(withKind(v)).errors, [], v);
  }
  for (const v of ['base', 'short', '`Base`']) {
    assert.equal(parseSprint(withKind(v)).kind, 'short', v);
    assert.deepEqual(parseSprint(withKind(v)).errors, [], v);
  }
  for (const v of ['weird', 'constructor']) {
    assert.deepEqual(parseSprint(withKind(v)).errors, ['the Kind line is not branch or base'], v);
  }
});

test('parseSprint: no Kind line is a branch sprint while proposed, and a base sprint for every other status', () => {
  assert.equal(parseSprint(noKind('proposed')).kind, 'long');
  for (const st of ['active', 'paused', 'ended']) {
    const s = parseSprint(noKind(st));
    assert.equal(s.kind, 'short', st);
    assert.deepEqual(s.errors, [], st);
  }
});

test('sprintText: always writes the Kind branch line; short and base are refused with the branch text; another value is bad', () => {
  const f = { name: 'demo', goal: 'G', deadline: '2030-01-01 10:00', tickets: ['#41 a'], priority: 2 };
  const want = ['# Sprint: demo', '', '- **Status**: proposed', '- **Priority**: 2', '- **Deadline**: 2030-01-01 10:00',
    '- **Everything else**: waits', '- **Kind**: branch', '', '## Goal', '', 'G', '', '## Tickets', '', '1. #41 a', '', '## Checkpoints', '',
    '## Holds', '', '## Cut rule', ''].join('\n');
  assert.equal(sprintText(f), want);
  for (const k of ['', null, 'long', 'branch']) assert.equal(sprintText({ ...f, kind: k }), want, String(k));
  assert.equal(parseSprint(want).kind, 'long');
  for (const k of ['short', 'base']) {
    assert.deepEqual(sprintText({ ...f, kind: k }), { error: 'bad kind: every sprint runs on its branch sprint/demo' }, k);
  }
  assert.deepEqual(sprintText({ ...f, kind: 'x' }), { error: 'bad kind' });
  assert.deepEqual(sprintText({ ...f, kind: 'Long' }), { error: 'bad kind' });
});

test('setSprintKind: replace, add after the last header line, fences and the body do not count; no Status → null', () => {
  const t = exampleText();
  assert.equal(setSprintKind(t, 'base'), t.replace('- **Kind**: branch', '- **Kind**: base'));
  // no Kind line: added after the last header line (Everything else), and after the Engines line when there is one
  const bare = noKind('active');
  assert.equal(setSprintKind(bare, 'branch'), t.replace('- **Status**: proposed', '- **Status**: active'));
  const eng = bare.replace('- **Everything else**: waits\n', '- **Everything else**: waits\n- **Engines**: test codex\n');
  assert.ok(setSprintKind(eng, 'branch').includes('- **Engines**: test codex\n- **Kind**: branch\n\n## Goal'));
  // a Kind line in a fence of the header or after ## Goal stays as it is
  const fenced = bare.replace('- **Everything else**: waits\n', '- **Everything else**: waits\n```\n- **Kind**: long\n```\n') + '\n- **Kind**: long\n';
  const r = setSprintKind(fenced, 'base');
  assert.ok(r.includes('- **Everything else**: waits\n- **Kind**: base\n```\n- **Kind**: long\n```\n'));
  assert.ok(r.endsWith('\n- **Kind**: long\n'));
  assert.equal(parseSprint(r).kind, 'short');
  assert.equal(setSprintKind(t.replace('- **Status**: proposed\n', ''), 'branch'), null);
});

const ENGINES_ERR = 'the Engines line is not a list of <step> claude or codex (code-review also claude-lean; steps: ' + ENGINE_STEPS.join(', ') + '), each step once';
const withEngines = (t, ...vals) => t.replace('- **Kind**: branch\n', '- **Kind**: branch\n' + vals.map((v) => '- **Engines**: ' + v + '\n').join(''));

test('parseSprint: the Engines line (case-insensitive list, no line is {}, bad items are an error with the step list)', () => {
  const t = exampleText();
  assert.deepEqual(parseSprint(t).engines, {});
  const s = parseSprint(withEngines(t, 'test codex, Test-Review CODEX'));
  assert.deepEqual(s.engines, { test: 'codex', 'test-review': 'codex' });
  assert.deepEqual(s.errors, []);
  assert.ok(ENGINES_ERR.includes('steps: implement, test, code-review, test-review'));
  for (const v of ['test gpt', 'deploy codex', 'test codex, test claude', 'test']) {
    const bad = parseSprint(withEngines(t, v));
    assert.deepEqual(bad.engines, {}, v);
    assert.deepEqual(bad.errors, [ENGINES_ERR], v);
  }
  // an Engines line inside a fence or after ## Goal does not count
  assert.deepEqual(parseSprint(t + '\n- **Engines**: test codex\n').engines, {});
});

test('parseSprint: two Engines header lines give one error and engines {}', () => {
  const s = parseSprint(withEngines(exampleText(), 'test codex', 'implement codex'));
  assert.deepEqual(s.engines, {});
  assert.deepEqual(s.errors, ['the header has more than one Engines line']);
});

test('parseEnginesLine and enginesLine: the list form, in ENGINE_STEPS order', () => {
  assert.deepEqual(parseEnginesLine(''), { engines: {} });
  assert.deepEqual(parseEnginesLine(' `implement codex` '), { engines: { implement: 'codex' } });
  assert.deepEqual(parseEnginesLine('test codex,'), { error: ENGINES_ERR });
  assert.equal(enginesLine({ 'test-review': 'codex', test: 'codex' }), 'test codex, test-review codex');
  assert.equal(enginesLine({}), '');
  assert.equal(enginesLine(null), '');
  // claude-lean: code-review only
  assert.deepEqual(parseEnginesLine('code-review Claude-Lean, test codex'), { engines: { 'code-review': 'claude-lean', test: 'codex' } });
  for (const step of ['implement', 'test', 'test-review']) assert.deepEqual(parseEnginesLine(step + ' claude-lean'), { error: ENGINES_ERR }, step);
  assert.equal(enginesLine({ 'code-review': 'claude-lean', 'test-review': 'claude-lean' }), 'code-review claude-lean');
});

test('sprintText: engines writes the Engines line after the Kind place; {} and null write none; a bad map is refused', () => {
  const f = { name: 'demo', goal: 'G', deadline: '2030-01-01 10:00', tickets: ['#41 a'], priority: 2 };
  const plain = sprintText(f);
  assert.equal(sprintText({ ...f, engines: {} }), plain);
  assert.equal(sprintText({ ...f, engines: null }), plain);
  const withE = sprintText({ ...f, engines: { 'test-review': 'codex', test: 'codex' } });
  assert.ok(withE.includes('- **Kind**: branch\n- **Engines**: test codex, test-review codex\n\n## Goal'));
  assert.deepEqual(parseSprint(withE).engines, { test: 'codex', 'test-review': 'codex' });
  assert.deepEqual(parseSprint(withE).errors, []);
  for (const e of [{ test: 'gpt' }, { deploy: 'codex' }, ['codex'], 'test codex']) {
    assert.deepEqual(sprintText({ ...f, engines: e }), { error: 'bad engines' }, JSON.stringify(e));
  }
});

test('setSprintEngines: replace, add after the last header line, remove; fences and the body do not count; no Status → null', () => {
  const t = exampleText();
  const added = setSprintEngines(t, { test: 'codex' });
  assert.equal(added, withEngines(t, 'test codex'));
  const replaced = setSprintEngines(added, { implement: 'codex', test: 'claude' });
  assert.equal(replaced, withEngines(t, 'implement codex, test claude'));
  assert.equal(setSprintEngines(added, {}), t);
  assert.equal(setSprintEngines(t, {}), t);
  // a line inside a fence of the header, and one after ## Goal, stay as they are
  const fenced = t.replace('- **Kind**: branch\n', '- **Kind**: branch\n```\n- **Engines**: test codex\n```\n') + '\n- **Engines**: implement codex\n';
  const r = setSprintEngines(fenced, { 'code-review': 'codex' });
  assert.ok(r.includes('- **Kind**: branch\n- **Engines**: code-review codex\n```\n- **Engines**: test codex\n```\n'));
  assert.ok(r.endsWith('\n- **Engines**: implement codex\n'));
  assert.deepEqual(parseSprint(r).engines, { 'code-review': 'codex' });
  assert.equal(setSprintEngines(t.replace('- **Status**: proposed\n', ''), { test: 'codex' }), null);
});

test('setSprintEngines: two Engines lines leave exactly one (or none for {}), and the parse has no duplicate error', () => {
  const two = withEngines(exampleText(), 'test codex', 'implement codex');
  const one = setSprintEngines(two, { 'test-review': 'codex' });
  assert.equal(one.match(/\*\*Engines\*\*/g).length, 1);
  assert.deepEqual(parseSprint(one).engines, { 'test-review': 'codex' });
  assert.deepEqual(parseSprint(one).errors, []);
  const none = setSprintEngines(two, {});
  assert.equal(none, exampleText());
  assert.deepEqual(parseSprint(none).errors, []);
});

test('sprintBranchName: sprint/<name>', () => {
  assert.equal(sprintBranchName('lang-demo'), 'sprint/lang-demo');
});

test('mergeBackOrder: the backend first, the other repos by name, the frontend last (merge-back D2)', () => {
  const app = { project: 'app', role: null, subs: ['contracts'], contracts: false };
  const tools = { project: 'tools', role: 'e2e', subs: [], contracts: false };
  const svc = { project: 'svc', role: 'backend', subs: [], contracts: false };
  const ctr = { project: 'ctr', role: null, subs: [], contracts: true };
  const input = [app, tools, svc, ctr];
  const out = mergeBackOrder(input);
  assert.deepEqual(out.map((r) => r.project), ['svc', 'ctr', 'tools', 'app']);
  // the same objects, unchanged, in a new array
  assert.equal(out[1], ctr);
  assert.equal(ctr.contracts, true);
  assert.deepEqual(input.map((r) => r.project), ['app', 'tools', 'svc', 'ctr']);
  // a backend with a watched submodule is a frontend (rank 2); no role is rank 1
  const both = { project: 'aaa', role: 'backend', subs: ['contracts'] };
  const none = { project: 'zzz' };
  assert.deepEqual(mergeBackOrder([both, none, svc]).map((r) => r.project), ['svc', 'zzz', 'aaa']);
  assert.deepEqual(mergeBackOrder(undefined), []);
});

test('mergeBackPr: open first, then the newest merged that covers the sprint tip, then closed (merge-back D7, D9)', () => {
  const b = 'sprint/demo';
  const row = (number, state, over = {}) => ({ number, state, headRefName: b, baseRefName: 'main', headRefOid: 'h' + number, url: 'u' + number, ...over });
  const yes = () => true;
  const no = () => false;
  assert.deepEqual(mergeBackPr([row(5, 'OPEN')], b, 'main', 'tip', no), { state: 'open', pr: row(5, 'OPEN') });
  assert.equal(mergeBackPr([row(4, 'MERGED'), row(5, 'OPEN')], b, 'main', 'tip', yes).state, 'open');
  assert.deepEqual(mergeBackPr([row(4, 'MERGED')], b, 'main', 'tip', (sha) => sha === 'h4'), { state: 'merged', pr: row(4, 'MERGED') });
  assert.deepEqual(mergeBackPr([row(4, 'MERGED')], b, 'main', 'tip', no), { state: 'none', after: 4 });
  // the newest merged row (highest number) decides, in any input order
  const seen = [];
  assert.equal(mergeBackPr([row(3, 'MERGED'), row(7, 'MERGED')], b, 'main', 'tip', (sha) => { seen.push(sha); return true; }).pr.number, 7);
  assert.deepEqual(seen, ['h7']);
  assert.deepEqual(mergeBackPr([row(6, 'CLOSED'), row(2, 'CLOSED')], b, 'main', 'tip', yes), { state: 'closed', pr: row(6, 'CLOSED') });
  // a merged row wins over a newer closed one
  assert.equal(mergeBackPr([row(6, 'CLOSED'), row(4, 'MERGED')], b, 'main', 'tip', yes).state, 'merged');
  // a merged row that does not cover the tip: a newer closed row stops the walk (D3), an older one does not
  assert.deepEqual(mergeBackPr([row(6, 'CLOSED'), row(4, 'MERGED')], b, 'main', 'tip', no), { state: 'closed', pr: row(6, 'CLOSED') });
  assert.deepEqual(mergeBackPr([row(2, 'CLOSED'), row(4, 'MERGED')], b, 'main', 'tip', no), { state: 'none', after: 4 });
  // rows of another head or another base do not count
  assert.deepEqual(mergeBackPr([row(5, 'OPEN', { headRefName: 'auto/x' }), row(6, 'MERGED', { baseRefName: 'develop' })], b, 'main', 'tip', yes), { state: 'none' });
  assert.deepEqual(mergeBackPr([], b, 'main', 'tip', yes), { state: 'none' });
  assert.deepEqual(mergeBackPr(null, b, 'main', 'tip', yes), { state: 'none' });
});

test('mergeBackDone: merged, skipped and nothing to merge are done; open, held and waits for are not (merge-back D3)', () => {
  assert.equal(mergeBackDone([{ result: 'merged' }, { result: 'skipped' }, { result: 'nothing to merge' }]), true);
  for (const r of ['open', 'held', 'waits for', 'opened', 'closed', 'failed'])
    assert.equal(mergeBackDone([{ result: 'merged' }, { result: r }]), false, r);
});

test('sprintBaseProblem: the Sprint and Base lines must agree with the long sprints (D4)', () => {
  const sp = (name, kind, status) => ({ name, sprint: { kind, status } });
  const sprints = [sp('demo', 'long', 'active'), sp('old', 'long', 'ended'), sp('quick', 'short', 'active')];
  const head = (...lines) => ['# Plan: x', '', ...lines, '', '## Goal', '', 'Body.'].join('\n');
  const LONG = 'the plan is in the long sprint demo: its Base line must be sprint/demo';
  const baseText = (x) => 'Base sprint/' + x + ' needs a Sprint line that names ' + x + ', a long sprint that is proposed, active or paused';
  const ONE = "the plan's Base header line is not one good value";
  const p = (text) => sprintBaseProblem(sprints, text);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**: sprint/demo')), null);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**: `sprint/demo`')), null);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**: main')), LONG);
  assert.equal(p(head('- **Sprint**: demo')), LONG);
  assert.equal(p(head('- **Sprint**: quick', '- **Base**: main')), null);
  assert.equal(p(head('- **Sprint**: quick', '- **Base**: sprint/quick')), baseText('quick'));
  assert.equal(p(head('- **Sprint**: quick', '- **Base**: sprint/demo')), baseText('demo'));
  assert.equal(p(head('- **Sprint**: old', '- **Base**: sprint/old')), 'the long sprint old is ended: a plan with Base sprint/old runs only while it is proposed, active or paused');
  assert.equal(p(head('- **Sprint**: quick', '- **Base**: sprint/old')), baseText('old'));
  assert.equal(sprintBaseProblem([sp('bad', 'long', '')], head('- **Sprint**: bad', '- **Base**: sprint/bad')),
    'the long sprint bad is without a good Status line: a plan with Base sprint/bad runs only while it is proposed, active or paused');
  assert.equal(p(head('- **Base**: sprint/demo')), baseText('demo'));
  assert.equal(p(head('- **Base**: main')), null);
  assert.equal(p(head()), null);
  const paused = [sp('demo', 'long', 'paused')];
  assert.equal(sprintBaseProblem(paused, head('- **Sprint**: demo', '- **Base**: sprint/demo')), null);
  assert.equal(sprintBaseProblem([sp('demo', 'long', 'proposed')], head('- **Sprint**: demo', '- **Base**: main')), LONG);
  // only the header counts: a Base line in the body or in a fence of the header does not
  assert.equal(p(head('- **Sprint**: demo') + '\n- **Base**: sprint/demo'), LONG);
  assert.equal(p(head('- **Sprint**: demo', '```', '- **Base**: sprint/demo', '```')), LONG);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**: sprint/demo', '- **Base**: main')), ONE);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**:')), ONE);
  assert.equal(p(head('- **Sprint**: demo', '- **Base**: ``')), ONE);
  // a plan with no long sprint and no sprint base keeps today's behavior, also with two Base lines
  assert.equal(p(head('- **Base**: main', '- **Base**: develop')), null);
  assert.equal(sprintBaseProblem(null, head('- **Sprint**: demo', '- **Base**: main')), null);
});

test('sprintBaseProblem: a proposed sprint file with no Kind line holds a Base main plan; an old active one does not', () => {
  const file = (status) => ({ name: 'demo', sprint: parseSprint(noKind(status)) });
  const plan = ['# Plan: x', '', '- **Sprint**: demo', '- **Base**: main', '', '## Goal', ''].join('\n');
  assert.equal(sprintBaseProblem([file('proposed')], plan), 'the plan is in the long sprint demo: its Base line must be sprint/demo');
  assert.equal(sprintBaseProblem([file('active')], plan), null);
});

test('setSprintStatus: changes only the Status line', () => {
  const t = exampleText();
  const out = setSprintStatus(t, 'active');
  assert.equal(out, t.replace('- **Status**: proposed', '- **Status**: active'));
  assert.equal(parseSprint(out).status, 'active');
  assert.equal(setSprintStatus('# x\n\n## Goal\n', 'active'), null);
});

test('setSprintHeader: changes only the first header line of the key, never a line in a section or a fence', () => {
  const t = exampleText();
  const out = setSprintHeader(t, 'Deadline', '2030-01-02 20:00');
  assert.equal(out.split('\n').filter((l, i) => l !== t.split('\n')[i]).length, 1, 'one line changed');
  assert.equal(parseSprint(out).deadlineText, '2030-01-02 20:00');
  assert.equal(setSprintHeader(out, 'Everything else', 'runs').includes('- **Everything else**: runs'), true);
  // a Deadline line under a section or inside a fence is no header line
  assert.equal(setSprintHeader('# x\n\n```\n- **Deadline**: 2030-01-01 10:00\n```\n## Goal\n- **Deadline**: 2030-01-01 10:00\n', 'Deadline', 'y'), null);
});

test('addSprintTicket: puts the ticket after a ref or last, numbers the tickets again, and refuses a duplicate', () => {
  const t = sprintText({ name: 'demo', goal: 'G', deadline: '2030-01-01 10:00', tickets: ['#41 a', '#58 b @acme-web'], checkpoints: ['#58'], priority: 1 });
  const mid = addSprintTicket(t, '#73 c @acme-web', '#41');
  assert.deepEqual(parseSprint(mid).tickets.map((x) => x.ref), ['#41', '#73', '#58']);
  assert.ok(mid.includes('1. #41 a\n2. #73 c @acme-web\n3. #58 b @acme-web\n'));
  assert.deepEqual(parseSprint(mid).errors, []);
  // only the Tickets section changes
  assert.equal(mid.replace('2. #73 c @acme-web\n3. #58', '2. #58'), t);
  assert.deepEqual(parseSprint(addSprintTicket(t, '#73 c')).tickets.map((x) => x.ref), ['#41', '#58', '#73']);
  assert.deepEqual(parseSprint(addSprintTicket(t, 'example/acme-web#73 c', 'example/acme-web#58')).tickets.map((x) => x.ref), ['#41', '#58', 'example/acme-web#73']);
  assert.deepEqual(addSprintTicket(t, 'example/acme-web#41 again'), { error: 'already in the sprint' });
  assert.deepEqual(addSprintTicket(t, '#73 c', '#99'), { error: 'after: #99 is not a ticket of the sprint' });
  assert.deepEqual(addSprintTicket(t, 'c #73'), { error: 'bad ticket' });
  assert.deepEqual(addSprintTicket(t, '#73 a\nb'), { error: 'bad ticket' });
  assert.deepEqual(addSprintTicket('# x\n\n## Goal\n\nG\n', '#73 c'), { error: 'the sprint has no Tickets section' });
  // a numbered line in a fence or another section keeps its number
  const fenced = t.replace('## Holds\n', '## Holds\n\n```\n1. #9 not a ticket\n```\n');
  assert.ok(addSprintTicket(fenced, '#73 c', '#41').includes('```\n1. #9 not a ticket\n```'));
  // an empty Tickets section gets its first ticket under the empty line
  const empty = t.replace('1. #41 a\n2. #58 b @acme-web\n', '').replace('- #58\n', '');
  assert.ok(addSprintTicket(empty, '#73 c').includes('## Tickets\n\n1. #73 c\n'));
});

const row = (project, slug, keys, step, sprint, archived = false) => ({ project, slug, keys, step, sprint, archived, pr: null });

test('sprintView: a parent plan does not keep a sprint ticket open', () => {
  const s = parseSprint(exampleText());
  const at = parseTime('2026-12-01 14:00');
  const parent = { ...row('acme-api', 'p41', ['example/acme-api#41'], 'planned', 'lang-demo'), parent: true };
  const rows = [parent, row('acme-api', 'a41', ['example/acme-api#41'], 'done', 'lang-demo', true), row('acme-web', 'w41', ['example/acme-api#41'], 'done', 'lang-demo')];
  const v = sprintView('lang-demo', s, rows, null, at - 1);
  assert.equal(v.tickets[0].done, true, 'the done child plans count, the parent plan does not');
  assert.equal(v.tickets[0].plans.length, 3, 'the parent plan still shows under its ticket');
  assert.equal(sprintView('lang-demo', s, [parent], null, at - 1).tickets[0].done, false, 'a ticket with only a parent plan follows it');
});

test('sprintView: a ticket marked done by hand is done with no plan, and reaches its checkpoint', () => {
  const s = parseSprint(exampleText());
  const at = parseTime('2026-12-01 14:00');
  const before = sprintView('lang-demo', s, [], null, at - 1);
  assert.equal(before.tickets[0].done, false, 'no plan: not done');
  assert.equal(before.tickets[0].doneByHand, null);
  assert.equal(before.checkpoints[0].reached, false);
  const v = sprintView('lang-demo', s, [], null, at - 1, { '#41': { at: '2026-12-01T10:00:00.000Z' } });
  assert.equal(v.tickets[0].done, true, 'the mark makes the ticket done');
  assert.equal(v.tickets[0].doneByHand, '2026-12-01T10:00:00.000Z');
  assert.equal(v.checkpoints[0].reached, true, 'the checkpoint of #41 is reached');
  assert.equal(v.tickets[1].done, false, 'a ticket with no mark stays open');
  assert.equal(sprintView('lang-demo', s, [], null, at - 1, { '#41': {} }).tickets[0].done, false, 'a mark with no time does not count');
});

test('sprintView: done tickets, the sprint filter, @project, ref matches and checkpoints', () => {
  const s = parseSprint(exampleText());
  const rows = [
    row('acme-api', 'a41', ['example/acme-api#41'], 'done', 'lang-demo', true),
    row('acme-web', 'w41', ['example/acme-api#41'], 'done', 'lang-demo'),
    row('acme-api', 'a42', ['example/acme-api#42'], 'needs-you', 'lang-demo'),
    row('acme-api', 'a50', ['example/acme-api#50'], 'done', 'old'),
  ];
  const at = parseTime('2026-12-01 14:00');
  const v = sprintView('lang-demo', s, rows, null, at - 1);
  const by = (ref) => v.tickets.find((t) => t.ref === ref);
  assert.equal(by('#41').done, true);
  assert.equal(by('#41').plans.length, 2);
  assert.equal(by('#42').done, false);
  assert.equal(by('#50').done, false);
  assert.deepEqual(by('#50').plans, []);
  assert.deepEqual(by('#42').plans, [{ project: 'acme-api', slug: 'a42', title: '', step: 'needs-you', pr: null, archived: false, parent: false, hold: false }], 'a plan with no title gives an empty title');
  assert.equal(sprintView('lang-demo', s, [{ ...rows[2], hold: true }], null, at - 1).tickets[1].plans[0].hold, true, 'a held plan stays marked in the view');
  assert.equal(sprintView('lang-demo', s, [{ ...rows[2], title: 'Language picker' }], null, at - 1).tickets[1].plans[0].title, 'Language picker');
  assert.equal(v.checkpoints[0].reached, true);
  assert.equal(v.checkpoints[0].reachedAt, null);
  assert.equal(v.done, false);
  // #41 with @acme-web and only a done acme-api row: done (tickets often name both repos when only one needs work)
  const v2 = sprintView('lang-demo', s, rows.filter((r) => r.slug !== 'w41'), null, at - 1);
  assert.equal(v2.tickets[0].done, true);
  // #41 with an acme-web plan that is not done: not done
  const open41 = rows.map((r) => (r.slug === 'w41' ? { ...r, step: 'running' } : r));
  const v4 = sprintView('lang-demo', s, open41, null, at - 1);
  assert.equal(v4.tickets[0].done, false);
  assert.equal(v4.checkpoints[0].reached, false);
  assert.equal(v4.checkpoints[0].missed, false);
  // after the time, not reached → missed; the saved times come through
  const saved = { reached: {}, missed: { '2026-12-01 14:00 #41': '2026-12-01T13:01:00.000Z' } };
  const v3 = sprintView('lang-demo', s, open41, saved, at + 1);
  assert.equal(v3.checkpoints[0].missed, true);
  assert.equal(v3.checkpoints[0].missedAt, '2026-12-01T13:01:00.000Z');
  // a bare #41 matches a full key and a project key; a full ref only its own key
  const bare = parseSprint(sprintText({ ...EXAMPLE, tickets: ['#41 x'], checkpoints: [] }));
  for (const k of ['example/acme-api#41', 'acme-web#41'])
    assert.equal(sprintView('lang-demo', bare, [row('acme-api', 'p', [k], 'done', 'lang-demo')], null, 0).tickets[0].done, true, k);
  const full = parseSprint(sprintText({ ...EXAMPLE, tickets: ['example/acme-web#41 x'], checkpoints: [] }));
  assert.equal(sprintView('lang-demo', full, [row('acme-web', 'p', ['example/acme-web#41'], 'done', 'lang-demo')], null, 0).tickets[0].done, true);
  assert.equal(sprintView('lang-demo', full, [row('acme-api', 'p', ['example/acme-api#41'], 'done', 'lang-demo')], null, 0).tickets[0].done, false);
});

test('sprintView: a plan with no Sprint line counts for a ticket of its repo; a plan of another sprint never does', () => {
  const s = parseSprint(sprintText({ ...EXAMPLE, tickets: ['#41 x @acme-web', '#42 y'], checkpoints: [] }));
  const v = sprintView('lang-demo', s, [
    row('acme-web', 'w41', ['example/acme-web#41'], 'running', null),
    row('acme-api', 'a41', ['example/acme-api#41'], 'running', null),
    row('acme-api', 'a42', ['example/acme-api#42'], 'done', null, true),
    row('acme-web', 'w42', ['example/acme-web#42'], 'running', 'other'),
  ], null, 0);
  assert.deepEqual(v.tickets[0].plans.map((p) => p.slug), ['w41'], 'only the repo of @acme-web');
  assert.deepEqual(v.tickets[1].plans.map((p) => p.slug), ['a42'], 'no @project: every repo, but not a plan of another sprint');
  assert.equal(v.tickets[1].done, true, 'a done plan in done/ with no Sprint line makes the ticket done');
  assert.equal(sprintView('lang-demo', s, [row('acme-api', 'a41', ['example/acme-api#41'], 'running', 'lang-demo')], null, 0).tickets[0].plans.length, 1,
    'a plan with the Sprint line counts in any repo, as before');
});

test('plansSprintTicket and sprintRefKey', () => {
  const t = parseSprint(sprintText({ ...EXAMPLE, tickets: ['#737 x @acme-web', 'example/acme-api#9 y'], checkpoints: [] })).tickets;
  assert.equal(plansSprintTicket(t, [{ repo: null, number: 737 }], 'acme-web'), true);
  assert.equal(plansSprintTicket(t, [{ repo: null, number: 737 }], 'acme-api'), false, 'not a repo of the ticket');
  assert.equal(plansSprintTicket(t, [{ repo: 'example/acme-api', number: 9 }], 'acme-web'), true, 'no @project: any repo');
  assert.equal(plansSprintTicket(t, [{ repo: 'example/other', number: 9 }], 'acme-web'), false, 'another repo');
  assert.equal(plansSprintTicket(t, [], 'acme-web'), false);
  assert.equal(sprintRefKey('Example/Acme-Web#41'), 'example/acme-web#41');
  assert.equal(sprintRefKey('#41'), '#41');
  assert.equal(sprintRefKey('41'), null);
});

test('sprintOverlaps: other proposed and active sprints, case, repos, and none', () => {
  const tk = (...refs) => refs.map((r) => parseRef(r));
  const others = [
    { name: 'a', status: 'active', tickets: tk('example/acme-api#41') },
    { name: 'c', status: 'proposed', tickets: tk('#42') },
    { name: 'old', status: 'ended', tickets: tk('example/acme-api#41') },
    { name: 'b', status: 'proposed', tickets: tk('example/acme-api#41', '#42') },
  ];
  assert.deepEqual(sprintOverlaps('b', tk('example/acme-api#41', '#42'), others), [
    { ref: 'example/acme-api#41', sprints: [{ name: 'a', status: 'active' }] },
    { ref: '#42', sprints: [{ name: 'c', status: 'proposed' }] },
  ]);
  assert.deepEqual(sprintOverlaps('b', tk('EXAMPLE/acme-api#41'), others), [{ ref: 'EXAMPLE/acme-api#41', sprints: [{ name: 'a', status: 'active' }] }]);
  assert.deepEqual(sprintOverlaps('b', tk('example/acme-web#41'), others), []);
  assert.deepEqual(sprintOverlaps('b', tk('#41'), others), [{ ref: '#41', sprints: [{ name: 'a', status: 'active', may: true }] }]);
  assert.deepEqual(sprintOverlaps('b', tk('#77'), others), []);
});

test('checkpointChanges: reach once, miss once, a late reach, no time, the deadline', () => {
  const s = parseSprint(sprintText({ ...EXAMPLE, tickets: ['#41 x', '#42 y'], checkpoints: ['2026-12-01 14:00 #41', '#42'] }));
  const at = parseTime('2026-12-01 14:00'), dl = parseTime('2026-12-01 18:00');
  const done41 = [row('acme-api', 'a', ['example/acme-api#41'], 'done', 'lang-demo')];
  const both = [...done41, row('acme-api', 'b', ['example/acme-api#42'], 'done', 'lang-demo')];
  const step = (rows, saved, now) => checkpointChanges(sprintView('lang-demo', s, rows, saved, now), saved, now);
  // reached before the time
  let r = step(done41, null, at - 1);
  assert.deepEqual(r.events.map((e) => [e.type, e.id]), [['sprint-checkpoint', '2026-12-01 14:00 #41']]);
  assert.equal(r.events[0].sprint, 'lang-demo');
  assert.equal(r.events[0].checkpoint, 'by 2026-12-01 14:00: #41');
  assert.ok(r.state.reached['2026-12-01 14:00 #41']);
  assert.deepEqual(step(done41, r.state, at - 1).events, []);
  // missed after the time, once; the checkpoint with no time is never missed
  r = step([], null, at + 1);
  assert.deepEqual(r.events.map((e) => [e.type, e.id]), [['sprint-checkpoint-missed', '2026-12-01 14:00 #41']]);
  const missed = r.state;
  assert.deepEqual(step([], missed, at + 2).events, []);
  // then reached: one more event
  r = step(done41, missed, at + 3);
  assert.deepEqual(r.events.map((e) => [e.type, e.id]), [['sprint-checkpoint', '2026-12-01 14:00 #41']]);
  // the deadline: missed after it, then reached with all tickets
  r = step(done41, r.state, dl + 1);
  assert.deepEqual(r.events.map((e) => [e.type, e.id]), [['sprint-checkpoint-missed', 'deadline 2026-12-01 18:00']]);
  r = step(both, r.state, dl + 2);
  assert.deepEqual(r.events.map((e) => [e.type, e.id]), [['sprint-checkpoint', 'any #42'], ['sprint-checkpoint', 'deadline 2026-12-01 18:00']]);
  // reached on time, then a later plan of #41 that is not done: no miss after the time
  const early = step(done41, null, at - 1).state;
  const later = [...done41, row('acme-api', 'a2', ['example/acme-api#41'], 'planned', 'lang-demo')];
  assert.deepEqual(step(later, early, at + 1).events, []);
  assert.equal(sprintView('lang-demo', s, later, early, at + 1).checkpoints[0].missed, false);
});

test('parseSprint: a heading with the name of an Object key does not throw', () => {
  for (const h of ['constructor', 'toString', '__proto__']) {
    const p = parseSprint(sprintText(EXAMPLE) + '\n## ' + h + '\n\nx\n');
    assert.equal(p.status, 'proposed', h);
  }
});

test('slotOrder: sprint plans first by priority and ticket order, the rest in input order', () => {
  const p = (slug, sprint, keys) => ({ slug, sprint, keys });
  const plans = [p('a', null, []), p('b', 's2', ['x/y#42']), p('c', 's1', ['x/y#42']), p('d', 's1', ['x/y#41']), p('e', 'old', ['x/y#41'])];
  const before = plans.map((x) => x.slug);
  const sprints = [
    { name: 's2', priority: 2, tickets: [parseRef('#42')] },
    { name: 's1', priority: 1, tickets: [parseRef('#41'), parseRef('#42')] },
  ];
  const keysOf = (x) => x.keys;
  assert.deepEqual(slotOrder(plans, sprints, keysOf).map((x) => x.slug), ['d', 'c', 'b', 'a', 'e']);
  assert.deepEqual(slotOrder(plans, [], keysOf).map((x) => x.slug), before);
  // the priority wins over the name: zeta (priority 1) before alpha (priority 2)
  const named = [p('x', 'alpha', ['x/y#1']), p('y', 'zeta', ['x/y#1'])];
  const byPrio = [{ name: 'alpha', priority: 2, tickets: [parseRef('#1')] }, { name: 'zeta', priority: 1, tickets: [parseRef('#1')] }];
  assert.deepEqual(slotOrder(named, byPrio, keysOf).map((x) => x.slug), ['y', 'x']);
  assert.deepEqual(plans.map((x) => x.slug), before);
});

test('sprintReport: counts each plan once, skips parent plans, sums the known numbers and ranks the tickets by tokens', () => {
  const p = (project, slug, extra = {}) => ({ project, slug, parent: false, pr: null, ...extra });
  const view = { name: 'lang-demo', tickets: [
    { ref: '#41', label: 'Language support', plans: [p('acme-api', 'a41', { pr: { state: 'MERGED' } }), p('acme-web', 'w41'), p('acme-web', 'par', { parent: true })] },
    { ref: '#42', label: 'Language picker', plans: [p('acme-web', 'w41')] },
    { ref: '#50', label: 'MUST bug', plans: [] },
  ] };
  // a plan that names the sprint but no ticket counts too; a row of another sprint and a parent row do not
  const rows = [p('acme-api', 'extra', { sprint: 'lang-demo', pr: { state: 'OPEN' } }), p('acme-api', 'other', { sprint: 'x' }), p('acme-api', 'par2', { sprint: 'lang-demo', parent: true })];
  const usage = { 'acme-api/a41': { tokens: 1200, cost: 1.5 }, 'acme-web/w41': { tokens: 800, cost: null }, 'acme-api/extra': { tokens: 100, cost: 0.255 } };
  const minutes = { 'acme-api/a41': 30, 'acme-web/w41': 12.5 };
  const r = sprintReport(view, rows, { usage: (k) => usage[k] || null, minutes: (k) => minutes[k] ?? null,
    times: { confirmed: '2026-12-01T09:00:00.000Z', ended: '2026-12-02T18:00:00.000Z' } });
  assert.deepEqual(r, {
    startedAt: '2026-12-01T09:00:00.000Z', endedAt: '2026-12-02T18:00:00.000Z', plans: 3, merged: 1, minutes: 42.5, tokens: 2100, cost: 1.76,
    top: [{ ref: '#41', label: 'Language support', tokens: 2000, cost: 1.5 }, { ref: '#42', label: 'Language picker', tokens: 800, cost: null }],
  });
  // nothing known: null numbers, no top, no times
  assert.deepEqual(sprintReport({ name: 'x', tickets: [] }, [], { usage: () => null, minutes: () => null }),
    { startedAt: null, endedAt: null, plans: 0, merged: 0, minutes: null, tokens: null, cost: null, top: [] });
});
