// End-to-end tests of the chat for all groups: a real server, a fake claude and two groups. The fake claude runs no hook,
// so the hook command that the server gives is run here as a shell command. Guide: docs/plans-dashboard.md, "The chat for all groups".
import { test, before } from 'node:test';
import { spawnSync } from 'node:child_process';
import {
  assert, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, realpathSync, execFileSync, http, path, bin, claudeDir, home, port,
  DASH_REPO, DASH_RULE, GIT_ENV, REFRESH, ghDir, freePort, envFor, startServer, stop, until, quiet, restartMain, register, call, groupDir, readJson,
  relaySocks, killRelay, world, dash, tmp,
} from '../conductor/conductor-helpers.mjs';
import { ownerCommitFile } from '../chat/owner-commit.mjs';
import { CHAT_COMMANDS, GLOBAL_NAME, GLOBAL_SLUG, TELL_MAX, dashPrefix, globalIntroText } from './global-chat.mjs';

// the result lines of this file's fake claude carry a usage (the chat usage log skips a turn with none) and a uuid that
// no other session has (the log writes each uuid once); with the marker `bg-short`, a turn starts a background task that
// ends in the same turn
before(() => {
  const f = path.join(bin, 'claude'), old = readFileSync(f, 'utf8');
  const short = "if (has('bg-short')) for (const x of [{ subtype: 'task_started', is_backgrounded: true }, { subtype: 'task_notification', status: 'completed' }]) out({ type: 'system', ...x, task_id: 'short-' + seq, session_id: sid });\n  ";
  const next = old.replaceAll('total_cost_usd: 0,', 'total_cost_usd: 0, usage: { input_tokens: 3, output_tokens: 2 },').replaceAll("uuid: 'r-'", "uuid: 'r-' + process.pid + '-'")
    .replace("if (has('bg-task')) {", (x) => short + x);
  assert.ok(next.includes('usage: {') && next.includes("'r-' + process.pid") && next.includes(short), 'the fake claude has the three texts');
  writeFileSync(f, next, { mode: 0o755 });
});
// the fake gh also reads one issue (issue-raw-<n>.json of the repo folder) and adds a sub-issue: the POST writes its body to
// sub-posts.jsonl and sets the parent in the file of the ticket, or it fails with the text of the file sub-fail. Each of
// these calls is one line of issue-log.jsonl. sub-posts.jsonl, sub-fail and issue-log.jsonl are in FAKE_GH_DIR
before(() => {
  const f = path.join(bin, 'gh'), old = readFileSync(f, 'utf8'), last = "else process.stdout.write('{}');\n";
  assert.ok(old.endsWith(last), 'the fake gh has its last line');
  writeFileSync(f, old.slice(0, -last.length) + `else if (a[0] === 'api' && a.some((x) => /^repos\\/[^/]+\\/[^/]+\\/issues\\/\\d+(\\/sub_issues)?$/.test(x))) {
  const top = process.env.FAKE_GH_DIR, url = a.find((x) => x.startsWith('repos/'));
  fs.appendFileSync(path.join(top, 'issue-log.jsonl'), JSON.stringify(a) + '\\n');
  if (!a.includes('POST')) process.stdout.write(read('issue-raw-' + url.split('/')[4] + '.json', '{}'));
  else if (fs.existsSync(path.join(top, 'sub-fail'))) { process.stderr.write(fs.readFileSync(path.join(top, 'sub-fail'), 'utf8')); process.exit(1); }
  else {
    const body = JSON.parse(fs.readFileSync(0, 'utf8'));
    fs.appendFileSync(path.join(top, 'sub-posts.jsonl'), JSON.stringify({ url, body }) + '\\n');
    for (const d of fs.readdirSync(top, { withFileTypes: true }).filter((x) => x.isDirectory())) for (const n of fs.readdirSync(path.join(top, d.name)).filter((x) => x.startsWith('issue-raw-'))) {
      const file = path.join(top, d.name, n), raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw.id === body.sub_issue_id) fs.writeFileSync(file, JSON.stringify({ ...raw, parent_issue_url: 'https://api.github.com/' + url.replace('/sub_issues', '') }));
    }
    process.stdout.write('{}');
  }
} ` + last, { mode: 0o755 });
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
 * and groups) and removes its folders in the test HOME, so each test starts with a new session. `o` goes to world().
 */
const withGroups = async (name, fn, o = {}) => {
  const a = await world(name + '-a', o), b = await world(name + '-b', o);
  try { await fn(a, b); } finally {
    await until(async () => {
      for (const s of relaySocks(home, port, null, GLOBAL_NAME)) await killRelay(s);
      return !(await chat()).live;
    }, 'the end of the chat for all groups');
    rmSync(dir(), { recursive: true, force: true });
    rmSync(cdir(), { recursive: true, force: true });
  }
};

test('e2e: the first message starts one claude with only the commands of the chat and the intro; the second has no intro; the state, the usage line and a restart', async () => {
  await withGroups('gc-start', async (a, b) => {
    const allInfo = async () => (await call(port, '/api/state')).body.find((p) => p.name === b.api).chatsInfo.all;
    assert.deepEqual(await allInfo(), { live: false, busy: false, asks: false });
    assert.deepEqual(await send('Where are we?'), [introFor(a, b) + '\n\nWhere are we?']);
    const [first] = starts(), args = first.start;
    assert.equal(realpathSync(first.cwd), realpathSync(dir()));
    assert.equal(args[args.indexOf('--tools') + 1], 'Bash');
    assert.ok(args.includes('--strict-mcp-config'));
    const rest = args.slice(args.indexOf('--allowedTools') + 1), end = rest.findIndex((x) => x.startsWith('--'));
    assert.deepEqual(end < 0 ? rest : rest.slice(0, end), CHAT_COMMANDS.map((c) => 'Bash(' + dashPrefix(DASH_REPO, port) + ' ' + c + ':*)'), 'exactly the seven rules');
    assert.equal(CHAT_COMMANDS.length, 7);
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

test('e2e: the hook command of the server refuses launch and accepts epics and tell; with a missing guard it exits 2', async () => {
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
    for (const what of ['epics', 'tell acme']) {
      const yes = run(hook.command, what);
      assert.deepEqual([yes.status, yes.stdout], [0, ''], what + ': ' + yes.stderr);
    }
    const gone = hook.command.replace('guard.mjs', 'no-guard.mjs');
    assert.notEqual(gone, hook.command);
    assert.equal(run(gone, 'epics').status, 2);
  });
});

// ---- dash tell: the owner's words go to the conductors ----
// The fake claude runs no tool, so a test holds a turn open (the marker `hold`) and runs `dash tell` or calls the path itself.
const TELL = '/api/global-chat/tell';
const tell = (body, p = port) => call(p, TELL, { method: 'POST', body });
const mark = (name) => { mkdirSync(cdir(), { recursive: true }); writeFileSync(path.join(cdir(), name), ''); };
const unmark = (name) => rmSync(path.join(cdir(), name), { force: true });
/** Sends a message whose turn stays open: with the marker `hold`, or with the one in `held`. */
const begin = async (text, { extra = {}, held = 'hold' } = {}) => {
  mark(held);
  const n = users().length, r = await post('send', { ...WHO, text, ...extra });
  assert.deepEqual([r.status, r.body.ok], [200, true], JSON.stringify(r.body));
  await until(async () => users().length === n + 1 && (await chat()).busy, 'the open turn of ' + text.slice(0, 40));
};
/** Ends the turn of begin(). */
const finish = async () => { unmark('hold'); await idle(); };
/** The events that wait in the queue of the conductor of `w`. */
const queued = (w) => (existsSync(w.queue()) ? readFileSync(w.queue(), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Turns the conductor of `w` on with a delivery that waits (default: paused), so its queue shows what arrived. */
const onAndWaiting = async (w, waits = { paused: true }) => {
  assert.equal((await w.on(true)).status, 200);
  const file = path.join(groupDir(w.g), 'ask', 'conductor.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...waits, gen: readJson(path.join(groupDir(w.g), 'conductor.json')).gen }));
};
const refusedTell = async (body, re) => {
  const r = await tell(body);
  assert.deepEqual([r.status, r.body.ok], [200, false], JSON.stringify(r.body));
  assert.match(r.body.output, re);
  return r.body.output;
};
const NONE_OPEN = /^No message of the owner is open in this turn/;
const numbers = (output) => [...output.matchAll(/^(\d+): "/gm)].map((m) => +m[1]);

test('e2e: dash tell gives the first message of a session to two conductors, word for word, and to no other group', async () => {
  await withGroups('gc-tell', async (a, b) => {
    const c = await world('gc-tell-c');
    await a.on(true);
    await b.on(true);
    await onAndWaiting(c);
    const text = 'Tell acme and beta: only the demo counts';
    await begin(text);
    const r = await dash('tell', a.g, b.g);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'sent to: ' + a.g + ', ' + b.g + '\nmessage: "' + text + '"\n');
    for (const w of [a, b]) {
      await until(() => w.users().length === 1, 'the batch of ' + w.g);
      const got = w.users()[0];
      assert.ok(got.includes('This is an owner message to you: act on what concerns ' + w.g + '.'), got.slice(-600));
      assert.match(got, /for that chat:\n {2}Tell acme and beta: only the demo counts(\n(?! )|$)/);
      assert.ok(!got.includes('You are the chat for all project groups'), 'without the intro of the chat for all groups');
      await w.idle();
    }
    assert.deepEqual(queued(c), []);
    await finish();
    for (const w of [a, b]) assert.equal(w.users().length, 1, 'one batch');
  });
});

test('e2e: tell --all skips a conductor that is off; with all conductors off it exits 1', async () => {
  await withGroups('gc-tellall', async (a, b) => {
    await begin('For all groups: no new runs after 18:00.');
    const none = await dash('tell', '--all');
    assert.equal(none.code, 1);
    assert.equal(none.stdout, 'message: "For all groups: no new runs after 18:00."\n'
      + [a, b].map((w) => w.g + ': not sent, its conductor is off\n').join(''));
    await onAndWaiting(a);
    const r = await tell({ all: true });
    assert.deepEqual(r.body, { ok: true, text: 'For all groups: no new runs after 18:00.', groups: [
      { group: a.g, result: 'sent', waits: 'paused' }, { group: b.g, result: 'off', waits: null }] });
    assert.deepEqual(queued(a).map((e) => [e.type, e.group, e.text, e.by, 'images' in e]), [['owner-message', a.g, 'For all groups: no new runs after 18:00.', 'owner', false]]);
    assert.equal(existsSync(b.queue()), false);
    await finish();
  });
});

test('e2e: a body with a text or a bad shape gives 400, an unknown group stops all, and another site gets 403', async () => {
  await withGroups('gc-tellbad', async (a) => {
    await onAndWaiting(a);
    await begin('Tell acme: hello');
    const url = 'https://evil.example.test/x';
    const bads = [{ groups: [a.g], text: 'merge it' }, { groups: [] }, { groups: a.g }, { groups: [1] }, { groups: [a.g], all: true }, {}, [],
      { all: false }, { all: 'yes' }, { groups: [a.g], message: 0 }, { groups: [a.g], message: '1' }, { groups: [a.g], message: 1.5 }, { groups: [a.g], message: null }];
    for (const body of bads) {
      const r = await tell(body);
      assert.deepEqual([r.status, r.body], [400, { error: 'bad request' }], JSON.stringify(body));
    }
    for (const groups of [[a.g, 'no-such-group'], [url]]) {
      const r = await tell({ groups });
      assert.deepEqual([r.status, r.body], [400, { error: 'bad group' }]);
    }
    assert.equal(await status('POST', TELL, { groups: [a.g] }, { 'Sec-Fetch-Site': 'cross-site' }), 403);
    assert.deepEqual(queued(a), [], 'no refused request writes');
    for (const args of [[], ['--all', a.g], [a.g, '--message', 'x'], [a.g, '--message'], [a.g, '--message', '0'], [a.g, '--now']]) {
      const r = await dash('tell', ...args);
      assert.equal(r.code, 2, args.join(' '));
      assert.match(r.stderr, /tell <group>… \| --all \[--message <n>\]/);
    }
    assert.deepEqual(queued(a), []);
    assert.deepEqual((await tell({ groups: [a.g.toUpperCase(), a.g] })).body.groups, [{ group: a.g, result: 'sent', waits: 'paused' }], 'lower case, one time');
    await finish();
  });
});

test('e2e: with no open message of the owner, tell sends nothing: no session, an ended turn, only /model', async () => {
  await withGroups('gc-tellnone', async (a) => {
    await onAndWaiting(a);
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    await send('Tell acme: hello');
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    const r = await dash('tell', a.g);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /No message of the owner is open/);
    await begin('/model');
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    await finish();
    assert.deepEqual(queued(a), []);
  });
});

test('e2e: a turn that claude starts by itself after a background task has no open message', async () => {
  await withGroups('gc-tellbg', async (a) => {
    await onAndWaiting(a);
    for (const second of [false, true]) {
      mark('bg-task');
      await begin('Tell acme: only the demo counts');
      if (second) {
        const n = users().length;
        assert.equal((await post('send', { ...WHO, text: 'And the logins' })).body.ok, true);
        await until(() => users().length === n + 1, 'the second message');
      }
      await finish();
      unmark('bg-task');
      mark('hold');
      mark('bg-done');
      await until(async () => (await chat()).busy, 'the turn that claude started');
      await refusedTell({ groups: [a.g] }, NONE_OPEN);
      await finish();
    }
    assert.deepEqual(queued(a), []);
  });
});

/** The number of turns of the chat for all groups that ended so far: the usage log gets one line per turn. */
const endedTurns = () => {
  const f = path.join(home, '.claude', 'pipeline-dashboard', 'insights-chats.jsonl');
  return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.kind === 'global').length : 0;
};

test('e2e: a background task that started and ended in the turn closes the messages too', async () => {
  await withGroups('gc-tellshort', async (a) => {
    await onAndWaiting(a);
    mark('bg-short');
    const ended = endedTurns();
    await begin('Tell acme: only the demo counts', { held: 'hold-own' });
    assert.equal((await post('send', { ...WHO, text: 'And the logins' })).body.ok, true);
    await until(() => users().length === 2, 'the second message');
    unmark('bg-short');
    await post('stop', WHO);
    // the next turn has no task of its own: only the task of the turn before closes the second message
    await until(async () => endedTurns() === ended + 1 && (await chat()).busy, 'the turn after the task');
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    assert.deepEqual(queued(a), []);
    unmark('hold-own');
    await idle();
  });
});

test('e2e: a message that stays open after its turn cannot be sent while no turn runs', async () => {
  await withGroups('gc-tellidle', async (a) => {
    await onAndWaiting(a);
    await begin('Where are we?');
    assert.equal((await post('send', { ...WHO, text: 'Tell acme: stop at 18:00.' })).body.ok, true);
    await until(() => users().length === 2, 'the second message');
    assert.equal(numbers(await refusedTell({ groups: [a.g] }, /Say which message you mean/)).length, 2);
    await finish();
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    assert.deepEqual(queued(a), []);
  });
});

test('e2e: two open messages need a number, and the second turn has only the second message', async () => {
  await withGroups('gc-telltwo', async (a) => {
    await onAndWaiting(a);
    await begin('Tell acme: only the demo counts.', { held: 'hold-own' });
    assert.equal((await post('send', { ...WHO, text: 'Launch the export plan now.' })).body.ok, true);
    await until(() => users().length === 2, 'the second message');
    const list = await refusedTell({ groups: [a.g] }, /^Nothing was sent\. Say which message you mean with --message <n>/);
    assert.match(list, /: "Tell acme: only the demo counts\."\n\d+: "Launch the export plan now\."$/);
    await refusedTell({ groups: [a.g], message: 1 }, /No open message has the number 1\./);
    assert.deepEqual(queued(a), []);
    const [first, second] = numbers(list);
    assert.ok(first < second);
    const r = await dash('tell', a.g, '--message', String(first));
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(queued(a).map((e) => e.text), ['Tell acme: only the demo counts.']);
    // the end of the first turn: the fake claude starts a turn for the second message, and `hold-own` keeps it open
    await post('stop', WHO);
    const next = await until(async () => { const t = await tell({ groups: [a.g] }); return t.body.ok && t; }, 'the turn of the second message');
    assert.equal(next.body.text, 'Launch the export plan now.');
    assert.deepEqual(queued(a).map((e) => e.text), ['Tell acme: only the demo counts.', 'Launch the export plan now.']);
    await refusedTell({ groups: [a.g], message: first }, /No open message has the number/);
    unmark('hold-own');
    await idle();
  });
});

test('e2e: after a restart in the turn its message is gone, and a second message needs its number', async () => {
  await withGroups('gc-tellre', async (a) => {
    await onAndWaiting(a);
    await begin('Tell acme: only the demo counts.');
    // a number ahead of the clock, as after many messages in one second: the restart must not give it again
    const last = readJson(stateFile()).ownerLast + 1000;
    writeFileSync(stateFile(), JSON.stringify({ ...readJson(stateFile()), ownerLast: last }));
    await restartMain(() => until(async () => { const c = await chat(); return c.live && c.busy; }, 'the working chat after the restart'));
    assert.ok(!readFileSync(stateFile(), 'utf8').includes('only the demo counts'), 'the text is not saved');
    await refusedTell({ groups: [a.g] }, NONE_OPEN);
    assert.equal((await post('send', { ...WHO, text: 'Tell acme: stop at 18:00.' })).body.ok, true);
    await until(() => users().length === 2, 'the second message');
    const list = await refusedTell({ groups: [a.g] }, /Say which message you mean/);
    assert.deepEqual(numbers(list), [last + 1]);
    await refusedTell({ groups: [a.g], message: last }, /No open message has the number/);
    assert.deepEqual(queued(a), []);
    assert.equal((await tell({ groups: [a.g], message: numbers(list)[0] })).body.ok, true);
    assert.deepEqual(queued(a).map((e) => e.text), ['Tell acme: stop at 18:00.']);
    await finish();
  });
});

test('e2e: a second tell gives already; an event log that fails is still sent; a queue that fails is failed, then sent', async () => {
  await withGroups('gc-tellio', async (a, b) => {
    await onAndWaiting(a);
    await onAndWaiting(b);
    await begin('Tell acme: hello');
    const events = path.join(groupDir(a.g), 'events.jsonl');
    rmSync(events, { recursive: true, force: true });
    mkdirSync(events);
    // the queue path of the first group is a folder: the group after it still gets the message
    mkdirSync(b.queue());
    try {
      assert.deepEqual((await tell({ groups: [b.g, a.g] })).body.groups, [{ group: b.g, result: 'failed', waits: null }, { group: a.g, result: 'sent', waits: 'paused' }]);
      assert.equal(queued(a).length, 1);
      const r = await dash('tell', a.g);
      assert.equal(r.code, 0);
      assert.equal(r.stdout, 'message: "Tell acme: hello"\n' + a.g + ': has this message already\n');
      assert.equal(queued(a).length, 1);
      const failed = await dash('tell', b.g);
      assert.equal(failed.code, 1);
      assert.match(failed.stdout, new RegExp('^' + b.g + ': not sent, the queue of its conductor did not take it$', 'm'));
    } finally { for (const d of [events, b.queue()]) rmSync(d, { recursive: true, force: true }); }
    assert.equal((await tell({ groups: [b.g] })).body.groups[0].result, 'sent');
    assert.deepEqual(queued(b).map((e) => e.text), ['Tell acme: hello']);
    await finish();
  });
});

test('e2e: a message with a picture says how many pictures were not passed on', async () => {
  await withGroups('gc-tellpic', async (a, b) => {
    await a.on(true);
    await onAndWaiting(b);
    await begin('Tell acme: like this', { extra: { images: [{ media_type: 'image/png', data: 'YWJj' }] } });
    assert.equal((await tell({ groups: [a.g, b.g] })).body.ok, true);
    assert.deepEqual(queued(b).map((e) => [e.text, e.images]), [['Tell acme: like this', 1]]);
    await until(() => a.users().length === 1, 'the batch');
    assert.match(a.users()[0], /\n {2}Tell acme: like this\n {2}\(pictures not passed on: 1\)/);
    await a.idle();
    await finish();
  });
});

test('e2e: a paused conductor and one at the usage limit get the message, and the pause and the open question stay', async () => {
  await withGroups('gc-tellwait', async (a, b) => {
    await onAndWaiting(a);
    await onAndWaiting(b, { limitUntil: Date.now() + 3600e3 });
    assert.equal((await dash('ask', a.g, 'Push the plan?')).code, 0);
    const ask = path.join(groupDir(a.g), 'owner-ask.json'), before = readFileSync(ask, 'utf8');
    await begin('For all groups: stop at 18:00.');
    const r = await dash('tell', '--all');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'sent to: ' + a.g + ', ' + b.g + '\nmessage: "For all groups: stop at 18:00."\n'
      + a.g + ': waits, its conductor is paused\n' + b.g + ': waits for the Claude usage limit\n');
    // the delivery that tell asks for comes 3.5 s later
    await new Promise((resolve) => setTimeout(resolve, 4500));
    for (const w of [a, b]) {
      assert.equal(queued(w).length, 1, w.g);
      assert.equal(w.starts().length, 0, w.g);
    }
    assert.equal(a.ask().paused, true);
    assert.equal(readFileSync(ask, 'utf8'), before);
    await finish();
  });
});

test('e2e: a message above the limit is refused, and one at the limit arrives whole in a new conductor session', async () => {
  await withGroups('gc-tellmax', async (a) => {
    await a.on(true);
    await begin('x'.repeat(TELL_MAX + 1));
    await refusedTell({ groups: [a.g] }, /has 4001 characters, and at most 4000 can go to a conductor/);
    assert.deepEqual(queued(a), []);
    await finish();
    await begin('y'.repeat(TELL_MAX));
    const r = await dash('tell', a.g);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'sent to: ' + a.g + '\nmessage: "' + 'y'.repeat(79) + '…" (a long message shows only its start here; a conductor always gets the whole message)\n');
    await until(() => a.users().length === 1, 'the batch');
    const got = a.users()[0];
    assert.ok(got.includes('\n  ' + 'y'.repeat(TELL_MAX)), 'the whole message');
    assert.ok(got.indexOf('This is an owner message to you') > 1000, 'the intro of the conductor comes first');
    await a.idle();
    await finish();
  });
});

test('e2e: a dashboard without the watcher lock refuses tell', async () => {
  await withGroups('gc-tellown', async (a) => {
    await onAndWaiting(a);
    await begin('Tell acme: hello');
    const p2 = await freePort(), second = await startServer(envFor(home, p2));
    try {
      const r = await tell({ groups: [a.g] }, p2);
      assert.deepEqual([r.status, r.body], [200, { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' }]);
      assert.deepEqual(queued(a), []);
    } finally { await stop(second); }
    await finish();
  });
});

// --- the link of a card: /api/epic-link ---

const epicsFile = () => path.join(home, '.claude', 'pipeline-dashboard', 'epics.json');
const ghLines = (name) => (existsSync(path.join(ghDir, name)) ? readFileSync(path.join(ghDir, name), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
/**
 * Runs `fn` with two groups whose repos are on GitHub, and with the saved epics and the GitHub answers of one epic
 * (`<web>#100`, with the ticket 101) and one ticket with no epic (`<api>#61`).
 */
const withEpic = (name, fn) => withGroups(name, async (a) => {
  const web = 'example/' + a.web, api = 'example/' + a.api, ticket = api + '#61', epic = web + '#100';
  const urlOf = (key) => 'https://github.com/' + key.replace('#', '/issues/');
  const row = (key, title, o = {}) => ({ number: +key.split('#')[1], title, url: urlOf(key), total: 0, completed: 0, updatedAt: null, parent: null, skip: null, ...o });
  const kid = { key: web + '#101', repo: web, title: 'Export button', url: urlOf(web + '#101'), state: 'open', stateReason: null, closedAt: null, skip: null };
  /** Writes the answer of GitHub for one issue. An issue with no parent has no `parent_issue_url`. */
  const onGithub = (repo, number, title, id, total, o = {}) => {
    mkdirSync(path.join(ghDir, repo), { recursive: true });
    writeFileSync(path.join(ghDir, repo, 'issue-raw-' + number + '.json'), JSON.stringify({
      id, number, title, body: '', state: 'open', html_url: urlOf('example/' + repo + '#' + number), sub_issues_summary: { total, completed: 0 }, ...o }));
  };
  writeFileSync(epicsFile(), JSON.stringify({ v: 1, triedAt: Date.now(), repos: {
    [web]: { at: Date.now(), error: '', issues: [row(epic, 'Invoice export', { total: 1 }), row(kid.key, kid.title, { parent: epic })] },
    [api]: { at: Date.now(), error: '', issues: [row(ticket, 'Export the invoice list as CSV')] },
  }, subs: { [epic]: { at: Date.now(), mark: 'm', error: '', rows: [kid] } } }));
  onGithub(a.web, 100, 'Invoice export', 9100, 1);
  onGithub(a.api, 61, 'Export the invoice list as CSV', 9061, 0);
  const view = (t = ticket, e = epic, p = port) => call(p, '/api/epic-link?ticket=' + encodeURIComponent(t) + '&epic=' + encodeURIComponent(e));
  const click = (body = { ticket, epic }, p = port) => call(p, '/api/epic-link', { method: 'POST', body });
  try { await fn({ a, web, ticket, epic, view, click, onGithub }); } finally {
    for (const f of [epicsFile(), ...['issue-log.jsonl', 'sub-posts.jsonl', 'sub-fail'].map((n) => path.join(ghDir, n))]) rmSync(f, { force: true });
  }
}, { github: true });
const CROSS = { 'Sec-Fetch-Site': 'cross-site' };

test('e2e: GET /api/epic-link gives the titles and the state; a bad key gives 400 and another site 403', async () => {
  await withEpic('gc-link-get', async ({ ticket, epic, view }) => {
    const r = await view();
    assert.deepEqual([r.status, r.body], [200, {
      ticket: { key: ticket, title: 'Export the invoice list as CSV' }, epic: { key: epic, title: 'Invoice export' }, state: 'open', why: null }]);
    const bad = await view('example/acme-api');
    assert.deepEqual([bad.status, bad.body], [400, { error: 'bad ticket' }]);
    const badEpic = await view(ticket, '#100');
    assert.deepEqual([badEpic.status, badEpic.body], [400, { error: 'bad epic' }]);
    const none = await view(ticket.replace('#61', '#999'));
    assert.deepEqual([none.status, none.body.state], [200, 'no']);
    assert.match(none.body.why, /#999 is not an open issue/);
    assert.equal(await status('GET', '/api/epic-link?ticket=' + encodeURIComponent(ticket) + '&epic=' + encodeURIComponent(epic), null, CROSS), 403);
    assert.deepEqual(ghLines('issue-log.jsonl'), [], 'the state comes from the saved reads');
  });
});

test('e2e: a click adds the ticket to the epic one time, and the epics page has it', async () => {
  await withEpic('gc-link-add', async ({ web, ticket, epic, view, click }) => {
    const r = await click();
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.ok, r.body.link.state, r.body.error], [true, 'linked', null]);
    const posts = [{ url: 'repos/' + web + '/issues/100/sub_issues', body: { sub_issue_id: 9061, replace_parent: false } }];
    assert.deepEqual(ghLines('sub-posts.jsonl'), posts);
    assert.equal((await view()).body.state, 'linked');
    await until(async () => {
      const e = (await call(port, '/api/epics')).body.epics.find((x) => x.key === epic);
      return e && e.tickets.some((t) => t.key === ticket);
    }, 'the ticket in its epic');
    assert.equal((await click()).body.ok, true);
    assert.deepEqual(ghLines('sub-posts.jsonl'), posts, 'no second link');
  });
});

test('e2e: a ticket that got another parent on GitHub is not linked, and a refusal of GitHub gives its text', async () => {
  await withEpic('gc-link-no', async ({ a, web, ticket, click, onGithub }) => {
    writeFileSync(path.join(ghDir, 'sub-fail'), 'HTTP 422: made-up refusal\n');
    const failed = await click();
    assert.deepEqual([failed.status, failed.body.ok, failed.body.link.state], [200, false, 'open']);
    assert.match(failed.body.error, /made-up refusal/);
    rmSync(path.join(ghDir, 'sub-fail'));
    onGithub(a.api, 61, 'Export the invoice list as CSV', 9061, 0, { parent_issue_url: 'https://api.github.com/repos/' + web + '/issues/200' });
    const r = await click();
    assert.deepEqual([r.status, r.body.ok, r.body.link.state, r.body.error], [200, false, 'no', null]);
    assert.equal(r.body.link.why, ticket + ' has the parent issue ' + web + '#200 now');
    assert.deepEqual(ghLines('sub-posts.jsonl'), []);
  });
});

test('e2e: a click with a bad key, from another site or in a dashboard with no watcher lock calls no gh', async () => {
  await withEpic('gc-link-refuse', async ({ ticket, epic, click }) => {
    for (const [body, error] of [[{ ticket: 'x', epic }, 'bad ticket'], [{ ticket: [ticket], epic }, 'bad ticket'], [{ ticket, epic: 'x' }, 'bad epic'], [{}, 'bad ticket']]) {
      const r = await click(body);
      assert.deepEqual([r.status, r.body], [400, { error }], JSON.stringify(body));
    }
    assert.equal(await status('POST', '/api/epic-link', { ticket, epic }, CROSS), 403);
    const p2 = await freePort(), second = await startServer(envFor(home, p2));
    try {
      const r = await click({ ticket, epic }, p2);
      assert.deepEqual([r.status, r.body.ok, r.body.link.state, r.body.error], [200, false, 'open', 'Links are made in the dashboard that runs the watcher.']);
    } finally { await stop(second); }
    assert.deepEqual(ghLines('issue-log.jsonl'), []);
  });
});

test('e2e: the page serves the files and the CSS of the card', async () => {
  for (const [file, text] of [['link-card.js', 'linkCardsHtml'], ['link-proposal.js', 'linkParts']]) {
    const r = await call(port, '/features/global-chat/' + file);
    assert.equal(r.status, 200, file);
    assert.ok(r.body.includes('export function ' + text), file);
  }
  assert.match((await call(port, '/')).body, /\.linkcard/);
});
