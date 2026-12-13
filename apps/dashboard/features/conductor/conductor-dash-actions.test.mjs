import { test } from 'node:test';
import { assert, readFileSync, mkdirSync, writeFileSync, existsSync, rmSync, watch, http, path, at, freePort, tmp, ghDir, claudeDir, home, port, envFor, startServer, stop, until, tick, settle, register, prRow, setPrs, call, readJson, dashAt, dash, mpRepo, two } from './conductor-helpers.mjs';

test('e2e: dash merge-parent sends /merge-parent <base> to the plan chat once; the refusals', async () => {
  const name = 'cd-mp-api', g = 'cd-mp';
  const r = mpRepo(name, ['mp-alpha', 'mp-nopr', 'mp-nowt']);
  r.wt('mp-alpha');
  // the PR's own base (release) differs from the repo's base branch (main): the message names the PR's base
  setPrs(name, [{ ...prRow(5, 'OPEN'), headRefName: 'auto/mp-alpha', baseRefName: 'release' }, { ...prRow(6, 'OPEN'), headRefName: 'auto/mp-nowt' }]);
  register([{ name, root: r.root, group: g }]);
  await settle(() => readJson(path.join(home, '.claude', 'pipeline-dashboard', 'state', name, 'watch.json'))?.prs, 'the first tick of ' + name);
  const cdir = path.join(claudeDir, 'mp-alpha');
  mkdirSync(cdir, { recursive: true });
  const users = () => (existsSync(path.join(cdir, 'log.jsonl')) ? readFileSync(path.join(cdir, 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)) : [])
    .filter((x) => x.user != null).map((x) => x.user);
  const mp = (project, slug, headers = {}) => call(port, '/api/conductor/merge-parent', { method: 'POST', body: { project, slug }, headers });
  // two requests at the same time, while the turn holds: one sends, the other is refused
  writeFileSync(path.join(cdir, 'hold'), '');
  const both = await Promise.all([dash('merge-parent', name, 'mp-alpha'), dash('merge-parent', name, 'mp-alpha')]);
  const ok = both.filter((x) => x.code === 0), no = both.filter((x) => x.code !== 0);
  assert.equal(ok.length, 1, JSON.stringify(both));
  assert.equal(ok[0].stdout, 'sent: /merge-parent release to the chat of mp-alpha\n');
  assert.equal(no[0].stderr, "dash: the plan's chat or run is working: try again later\n");
  await until(() => users().length === 1, 'the message in the plan chat');
  assert.deepEqual(users(), ['/merge-parent release'], 'a closed chat starts and gets the message once');
  rmSync(path.join(cdir, 'hold'), { force: true });
  await until(async () => { const c = (await call(port, '/api/chat?project=' + name + '&slug=mp-alpha')).body; return c.live && !c.busy; }, 'the idle plan chat');
  assert.deepEqual(users(), ['/merge-parent release']);
  // a second dashboard with the same HOME does not own the conductors
  const p2 = await freePort();
  const second = await startServer(envFor(home, p2));
  try {
    assert.deepEqual(await call(p2, '/api/conductor/merge-parent', { method: 'POST', body: { project: name, slug: 'mp-alpha' } }),
      { status: 200, body: { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' } });
  } finally { await stop(second); }
  // the refusals
  assert.deepEqual(await mp(name, 'mp-nopr'), { status: 409, body: { error: 'the plan has no open PR, or the PR list cannot be read now' } });
  assert.deepEqual(await mp(name, 'mp-nowt'), { status: 409, body: { error: 'the plan has no worktree: run /merge-parent by hand' } });
  assert.deepEqual(await mp('nobody', 'mp-alpha'), { status: 400, body: { error: 'bad project' } });
  // a repo of the group with no auto-pipeline.sh
  const plain = path.join(tmp, 'repos', 'cd-mp-plain');
  mkdirSync(path.join(plain, '.plans'), { recursive: true });
  writeFileSync(path.join(plain, '.plans', 'mp-alpha.md'), '# Plan: x\n');
  register([{ name: 'cd-mp-plain', root: plain, group: g }]);
  assert.deepEqual(await mp('cd-mp-plain', 'mp-alpha'), { status: 400, body: { error: 'not a pipeline project' } });
  assert.deepEqual(await mp(name, 'nope'), { status: 404, body: { error: 'plan not found' } });
  assert.equal((await mp(name, 'mp-alpha', { Origin: 'https://evil.example' })).status, 403);
  // the last read of the PR list failed: a cached list never counts as open
  writeFileSync(path.join(ghDir, name, 'fail-list'), '');
  try {
    assert.deepEqual(await mp(name, 'mp-alpha'), { status: 409, body: { error: 'the plan has no open PR, or the PR list cannot be read now' } });
  } finally { rmSync(path.join(ghDir, name, 'fail-list'), { force: true }); }
  assert.deepEqual(users(), ['/merge-parent release'], 'no refusal sent a message');
});

test('dash upgrade prints the start line when the route starts the run (a stub route: a real start runs the bootstrap upgrade)', async () => {
  const seenBodies = [];
  const stub = http.createServer((req, res) => {
    let t = '';
    req.on('data', (c) => (t += c));
    req.on('end', () => { seenBodies.push([req.method, req.url, t]); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  try {
    const r = await dashAt(stub.address().port, 'upgrade', 'acme-web');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'started: the upgrade run of acme-web opens a draft PR\n');
    assert.deepEqual(seenBodies, [['POST', '/api/bootstrap-upgrade', '{"project":"acme-web"}']]);
  } finally { await new Promise((r) => stub.close(r)); }
});

test('e2e: dash push, upgrade, jump and merge-parent with bad arguments print the usage and exit 2', async () => {
  for (const args of [['push'], ['push', 'p'], ['push', 'p', '--x'], ['upgrade'], ['upgrade', 'p', 'q'], ['jump', 'p'], ['jump', 'p', 'x', '--pr', 'y'],
    ['jump', 'p', 'x', '--pr'], ['jump', 'p', 'x', '--pr', '5', '--pr'], ['jump', 'p', 'x', 'z'], ['merge-parent', 'p'], ['merge-parent', 'p', 's', 't'],
    // --sprint needs a value and comes at most once
    ['jump', 'p', 'x', '--sprint'], ['jump', 'p', 'x', '--sprint', '--pr', '5'], ['jump', 'p', 'x', '--sprint', 'demo', '--sprint', 'beta']]) {
    const r = await dash(...args);
    assert.equal(r.code, 2, args.join(' '));
    assert.match(r.stderr, /usage:[\s\S]*push <project> <slug>…[\s\S]*upgrade <project>[\s\S]*jump <project> <path> \[--pr <n>\]… \[--sprint <name>\][\s\S]*merge-parent <project> <slug>/);
  }
});

test('dash jump sends --sprint as sprint, and no sprint without it (a stub route)', async () => {
  const seenBodies = [];
  const stub = http.createServer((req, res) => {
    let t = '';
    req.on('data', (c) => (t += c));
    req.on('end', () => { seenBodies.push(t); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true,"slug":"s1","output":"Wrote it."}'); });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  try {
    const a = await dashAt(stub.address().port, 'jump', 'acme-web', 'contracts', '--sprint', 'demo', '--pr', '5');
    assert.equal(a.code, 0, a.stderr);
    assert.equal(a.stdout, 'wrote: s1\nWrote it.\n');
    const b = await dashAt(stub.address().port, 'jump', 'acme-web', 'contracts');
    assert.equal(b.code, 0, b.stderr);
    assert.deepEqual(seenBodies.map((t) => JSON.parse(t)), [
      { project: 'acme-web', path: 'contracts', prs: [5], sprint: 'demo' },
      { project: 'acme-web', path: 'contracts', prs: [] },
    ]);
  } finally { await new Promise((r) => stub.close(r)); }
});
