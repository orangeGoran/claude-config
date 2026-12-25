// End-to-end tests of the chat for all groups: a real server, a fake claude and two groups. The fake claude runs no hook,
// so the hook command that the server gives is run here as a shell command. Guide: docs/plans-dashboard.md, "The chat for all groups".
import { test, before } from 'node:test';
import { spawnSync } from 'node:child_process';
import {
  assert, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, realpathSync, execFileSync, http, path, bin, claudeDir, home, port,
  DASH_REPO, DASH_RULE, GIT_ENV, REFRESH, freePort, envFor, startServer, stop, until, quiet, restartMain, register, call, groupDir, readJson,
  relaySocks, killRelay, world, dash, tmp,
} from '../conductor/conductor-helpers.mjs';
import { ownerCommitFile } from '../chat/owner-commit.mjs';
import { GLOBAL_NAME, GLOBAL_SLUG, READ_COMMANDS, dashPrefix, globalIntroText } from './global-chat.mjs';

// the result lines of this file's fake claude carry a usage (the chat usage log skips a turn with none) and a uuid that
// no other session has (the log writes each uuid once)
before(() => {
  const f = path.join(bin, 'claude'), old = readFileSync(f, 'utf8');
  const next = old.replaceAll('total_cost_usd: 0,', 'total_cost_usd: 0, usage: { input_tokens: 3, output_tokens: 2 },').replaceAll("uuid: 'r-'", "uuid: 'r-' + process.pid + '-'");
  assert.ok(next.includes('usage: {') && next.includes("'r-' + process.pid"), 'the fake claude has the two texts');
  writeFileSync(f, next, { mode: 0o755 });
});

const WHO = { all: 1, slug: GLOBAL_SLUG };
const dir = () => path.join(home, '.claude', 'pipeline-dashboard', 'all-groups');
const stateFile = () => path.join(dir(), 'ask', GLOBAL_SLUG + '.json');
const cdir = () => path.join(claudeDir, 'all-groups');
const log = () => (existsSync(path.join(cdir(), 'log.jsonl')) ? readFileSync(path.join(cdir(), 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const starts = () => log().filter((x) => x.start);
const users = () => log().filter((x) => x.user != null).map((x) => x.user);
const post = (what, body, p = port) => call(p, '/api/chat/' + what, { method: 'POST', body });
const chat = async () => (await call(port, '/api/chat?all=1&slug=' + GLOBAL_SLUG)).body;
const idle = () => until(async () => { const c = await chat(); return c.live && !c.busy; }, 'an idle open chat for all groups');
/** Sends a message to the chat and waits until its turn ended. Gives the texts that the fake claude got so far. */
const send = async (text) => {
  const n = users().length, r = await post('send', { ...WHO, text });
  assert.deepEqual([r.status, r.body.ok], [200, true], JSON.stringify(r.body));
  await until(() => users().length === n + 1, 'the message ' + text);
  await idle();
  return users();
};
const introOf = (...groups) => globalIntroText({ dashCmd: dashPrefix(DASH_REPO, port), groups: groups.map(([group, ...projects]) => ({ group, projects })) });
const introFor = (...ws) => introOf(...ws.map((w) => [w.g, w.api, w.web]));
/** One request with its status only: fetch() cannot set each header, and the events path never ends its answer. */
const status = (method, pathname, body, headers = {}) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, method, path: pathname, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => { resolve(res.statusCode); res.destroy(); });
  r.on('error', reject);
  r.end(body ? JSON.stringify(body) : undefined);
});
/**
 * Runs `fn` with two groups, then ends the chat through its relay socket (cleanupTest() knows only the chats of projects
 * and groups) and removes its folders in the test HOME, so each test starts with a new session.
 */
const withGroups = async (name, fn) => {
  const a = await world(name + '-a'), b = await world(name + '-b');
  try { await fn(a, b); } finally {
    await until(async () => {
      for (const s of relaySocks(home, port, null, GLOBAL_NAME)) await killRelay(s);
      return !(await chat()).live;
    }, 'the end of the chat for all groups');
    rmSync(dir(), { recursive: true, force: true });
    rmSync(cdir(), { recursive: true, force: true });
  }
};

test('e2e: the first message starts one claude with only the read commands and the intro; the second has no intro; the state, the usage line and a restart', async () => {
  await withGroups('gc-start', async (a, b) => {
    const allInfo = async () => (await call(port, '/api/state')).body.find((p) => p.name === b.api).chatsInfo.all;
    assert.deepEqual(await allInfo(), { live: false, busy: false, asks: false });
    assert.deepEqual(await send('Where are we?'), [introFor(a, b) + '\n\nWhere are we?']);
    const [first] = starts(), args = first.start;
    assert.equal(realpathSync(first.cwd), realpathSync(dir()));
    assert.equal(args[args.indexOf('--tools') + 1], 'Bash');
    assert.ok(args.includes('--strict-mcp-config'));
    const rest = args.slice(args.indexOf('--allowedTools') + 1), end = rest.findIndex((x) => x.startsWith('--'));
    assert.deepEqual(end < 0 ? rest : rest.slice(0, end), READ_COMMANDS.map((c) => 'Bash(' + dashPrefix(DASH_REPO, port) + ' ' + c + ':*)'), 'exactly the six read rules');
    assert.equal(READ_COMMANDS.length, 6);
    assert.ok(!args.includes(DASH_RULE), 'not the rule for all of dash');
    assert.equal((await send('And the logins?'))[1], 'And the logins?');
    const st = (await call(port, '/api/chat?all=1&slug=' + GLOBAL_SLUG));
    assert.deepEqual([st.status, st.body.live, st.body.busy], [200, true, false]);
    assert.deepEqual(await allInfo(), { live: true, busy: false, asks: false });
    const usage = readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'insights-chats.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.kind === 'global');
    assert.deepEqual(usage.map((l) => [l.project, l.group, l.slug]), [[null, null, GLOBAL_SLUG], [null, null, GLOBAL_SLUG]], 'one line per turn');
    await restartMain(() => until(async () => (await chat()).live, 'the chat after the restart'));
    assert.equal((await send('Still there?'))[2], 'Still there?', 'the same session: no intro');
    assert.equal(starts().length, 1, 'no second claude');
  });
});

test('e2e: New chat, a fork and a switch are refused while the chat works, and the same claude goes on', async () => {
  await withGroups('gc-busy', async () => {
    mkdirSync(cdir(), { recursive: true });
    writeFileSync(path.join(cdir(), 'hold'), '');
    assert.equal((await post('send', { ...WHO, text: 'long work' })).body.ok, true);
    await until(async () => users().length === 1 && (await chat()).busy, 'a working chat for all groups');
    for (const [name, extra] of Object.entries({ new: {}, fork: {}, switch: { id: 'none' } })) {
      const r = await post(name, { ...WHO, ...extra });
      assert.deepEqual([r.status, r.body], [200, { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' }], name);
    }
    const c = await chat();
    assert.deepEqual([c.live, c.busy], [true, true], 'the turn still runs');
    rmSync(path.join(cdir(), 'hold'));
    await idle();
    await send('next');
    assert.equal(starts().length, 1, 'the same claude');
  });
});

test('e2e: a restart after the last group is gone ends the chat', async () => {
  await withGroups('gc-last', async () => {
    await send('hello');
    const socks = relaySocks(home, port, null, GLOBAL_NAME);
    assert.equal(socks.length, 1);
    assert.ok(existsSync(socks[0]), 'the relay runs');
    const registry = path.join(home, '.claude', 'pipeline-projects.json'), old = readFileSync(registry, 'utf8');
    writeFileSync(registry, JSON.stringify({ projects: [] }));
    try {
      await restartMain();
      await until(() => !existsSync(socks[0]), 'the end of the relay');
      assert.deepEqual(relaySocks(home, port, null, GLOBAL_NAME), [], 'the chat file is removed');
    } finally { writeFileSync(registry, old); }
    assert.equal((await chat()).live, false, 'no chat came back');
    assert.equal(starts().length, 1, 'no new claude');
  });
});

test('e2e: a first /model goes alone and the next message has the intro; a new group gives the changed rules one time', async () => {
  await withGroups('gc-intro', async (a, b) => {
    assert.deepEqual(await send('/model'), ['/model']);
    assert.equal((await send('one'))[1], introFor(a, b) + '\n\none');
    assert.equal((await send('two'))[2], 'two');
    const root = path.join(tmp, 'repos', 'gc-intro-c-api');
    mkdirSync(path.join(root, '.plans'), { recursive: true });
    register([{ name: 'gc-intro-c-api', root, group: 'gc-intro-c' }]);
    const intro = introOf([a.g, a.api, a.web], [b.g, b.api, b.web], ['gc-intro-c', 'gc-intro-c-api']);
    assert.equal((await send('three'))[3], REFRESH + intro + '\n\nthree');
    assert.equal((await send('four'))[4], 'four');
  });
});

test('e2e: a paused conductor with a new session: the first owner message has the intro and ends the pause, the second has no intro', async () => {
  const w = await world('gc-pause'), file = path.join(groupDir(w.g), 'ask', 'conductor.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ paused: true, fails: 3 }));
  assert.equal((await w.send('first')).body.ok, true);
  await until(() => w.users().length === 1, 'the first message');
  await w.idle();
  assert.match(w.users()[0], /^(?!The dashboard changed)[\s\S]+\n\nfirst$/);
  assert.deepEqual([w.ask().paused, w.ask().fails], [false, 0]);
  assert.ok(w.ask().introHash, 'the state of the intro is kept');
  assert.equal((await w.send('second')).body.ok, true);
  await until(() => w.users().length === 2, 'the second message');
  assert.equal(w.users()[1], 'second');
  await w.idle();
  await w.end();
});

test('e2e: a commit click is refused with no grant file, and an event of a group does not reach the chat', async () => {
  await withGroups('gc-quiet', async (a) => {
    mkdirSync(dir(), { recursive: true });
    execFileSync('git', ['init', '-q', dir()], { env: GIT_ENV });
    const grant = ownerCommitFile(dir());
    assert.ok(grant, 'the chat folder is in a git repo, so a grant could be written');
    const r = await post('send', { ...WHO, text: 'Commit it', commitAdd: 'git add a.js', commitMsg: 'feat: a' });
    assert.deepEqual([r.status, r.body.ok], [200, false]);
    assert.match(r.body.output, /commits nothing/);
    assert.equal(existsSync(grant), false);
    assert.equal(starts().length, 0, 'no claude starts');
    await send('hello');
    await a.on(true);
    await a.merge(3);
    await until(() => a.batches(3).length === 1, 'the event in the conductor chat');
    await quiet();
    assert.equal(users().length, 1, 'the chat for all groups gets no event');
    await a.on(false);
    await a.idle();
    await a.end();
  });
});

test('e2e: a dashboard that does not own the conductors refuses the chat', async () => {
  await withGroups('gc-owner', async () => {
    const p2 = await freePort(), second = await startServer(envFor(home, p2));
    try {
      const r = await post('send', { ...WHO, text: 'hello' }, p2);
      assert.deepEqual([r.status, r.body], [200, { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' }]);
      assert.equal(starts().length, 0);
    } finally { await stop(second); }
  });
});

test('e2e: the 14 chat paths refuse a bad chat and another site, and answer for this chat as for a conductor', async () => {
  await withGroups('gc-paths', async (a) => {
    const GETS = ['', '/history', '/meta', '/image', '/events'];
    const POSTS = { answer: { id: 'none' }, stop: {}, background: { id: 'none' }, mode: { mode: 'default' }, switch: { id: 'none' }, 'close-tab': { id: 'none' }, send: { text: 'again' }, fork: {}, new: {} };
    assert.equal(GETS.length + Object.keys(POSTS).length, 14);
    const qs = '?all=1&slug=' + GLOBAL_SLUG;
    const cross = { 'Sec-Fetch-Site': 'cross-site' };
    for (const g of GETS) {
      const p = '/api/chat' + g;
      assert.equal(await status('GET', p + '?all=1&slug=x'), 400, p + ' with a bad slug');
      assert.equal(await status('GET', p + qs + '&group=' + a.g), 400, p + ' with a group too');
      assert.equal(await status('GET', p + qs, null, cross), 403, p + ' from another site');
    }
    for (const [name, extra] of Object.entries(POSTS)) {
      const p = '/api/chat/' + name;
      assert.equal(await status('POST', p, { all: 1, slug: 'x', ...extra }), 400, p + ' with a bad slug');
      assert.equal(await status('POST', p, { ...WHO, group: a.g, ...extra }), 400, p + ' with a group too');
      assert.equal(await status('POST', p, { ...WHO, ...extra }, cross), 403, p + ' from another site');
    }
    assert.equal(starts().length, 0, 'no refused request starts a claude');
    // both chats are idle and open after one turn
    await send('hello');
    assert.equal((await a.send('hello')).body.ok, true);
    await until(() => a.users().length === 1, 'the message of the conductor');
    await a.idle();
    for (const g of ['', '/history', '/meta', '/events']) assert.equal(await status('GET', '/api/chat' + g + qs), 200, g);
    assert.equal(await status('GET', '/api/chat/image' + qs + '&uuid=none&n=0'), 404);
    for (const [name, extra] of Object.entries(POSTS)) {
      const mine = await post(name, { ...WHO, ...extra }), other = await post(name, { group: a.g, slug: 'conductor', ...extra });
      assert.equal(mine.status, 200, name);
      assert.deepEqual(mine, other, name + ' answers as for a conductor');
      if (name === 'send') { await until(() => users().length === 2 && a.users().length === 2, 'the second messages'); await idle(); await a.idle(); }
    }
    assert.equal((await chat()).live, false, 'New chat closed the session');
  });
});

test('e2e: dash groups prints the state of all groups; an argument prints the usage and exits 2', async () => {
  const a = await world('gc-dash-a'), b = await world('gc-dash-b');
  const r = await dash('groups');
  assert.equal(r.code, 0, r.stderr);
  for (const w of [a, b]) assert.match(r.stdout, new RegExp('^' + w.g + ': ', 'm'));
  assert.deepEqual(JSON.parse((await dash('groups', '--json')).stdout).groups.map((g) => g.group).filter((g) => g).sort(), [a.g, b.g]);
  const bad = await dash('groups', 'x');
  assert.equal(bad.code, 2);
  assert.match(bad.stderr + bad.stdout, /groups \[--json\]/);
});

test('e2e: the hook command of the server refuses launch and accepts epics; with a missing guard it exits 2', async () => {
  await withGroups('gc-hook', async () => {
    await send('hello');
    const args = starts()[0].start, settings = JSON.parse(args[args.indexOf('--settings') + 1]);
    assert.equal(settings.disableAllHooks, false);
    assert.equal(settings.hooks.PreToolUse.length, 1);
    const [{ matcher, hooks: [hook] }] = settings.hooks.PreToolUse;
    assert.equal(matcher, '*');
    const run = (command, what) => spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8', input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: dashPrefix(DASH_REPO, port) + ' ' + what } }) });
    const no = run(hook.command, 'launch acme-web some-plan');
    assert.equal(no.status, 0, no.stderr);
    assert.equal(JSON.parse(no.stdout).hookSpecificOutput.permissionDecision, 'deny');
    const yes = run(hook.command, 'epics');
    assert.deepEqual([yes.status, yes.stdout], [0, ''], yes.stderr);
    const gone = hook.command.replace('guard.mjs', 'no-guard.mjs');
    assert.notEqual(gone, hook.command);
    assert.equal(run(gone, 'epics').status, 2);
  });
});
