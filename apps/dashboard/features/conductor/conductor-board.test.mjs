import { test, beforeEach } from 'node:test';
import { assert, readFileSync, writeFileSync, existsSync, rmSync, readdirSync, statSync, path, at, ghDir, port, homes, killedSocks, until, call, groupDir, readJson, world, dash, two, tomorrow, sprintFileText, writeSprint, boardIssue, boardFixtures, boardLog, itemCalls, boardLines, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: dash board: set the board, the columns, one column with its sprint overlap, a repo outside the group and the skipped PR', async () => {
  const w = await world('cd-b1', { github: true });
  boardFixtures(w);
  let r = await dash('board', w.g, '--set', 'example/1');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'board: example/1\n');
  assert.equal(readJson(path.join(groupDir(w.g), 'conductor.json')).board, 'example/1');
  assert.match((await dash('ledger', w.g)).stdout, /\nvalidation rounds: ask\nboard: example\/1\n/);
  assert.equal((await w.cond()).board, 'example/1', 'GET /api/ledger conductor has board');
  r = await dash('board', w.g);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'board example/1 · columns: Backlog, Ready, Done\n');
  assert.deepEqual(boardLog(w)[0], ['project', 'field-list', '1', '--owner', 'example', '--format', 'json', '--limit', '100']);
  writeSprint(w.g, 'a', sprintFileText({ tickets: ['example/' + w.api + '#41 Language'] }));
  r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, ['board example/1 · column Ready · 3 tickets', ...boardLines(w, ' — also in sprint a (active)'),
    'skipped 1 items that are not open issues', ''].join('\n'));
  assert.deepEqual(itemCalls(w), [['project', 'item-list', '1', '--owner', 'example', '--format', 'json', '--limit', '201', '--query', 'status:"Ready" is:open']]);
  const api = await call(port, '/api/board?group=' + w.g + '&column=Ready');
  assert.equal(api.status, 200);
  assert.deepEqual(api.body.items[0], { ref: 'example/' + w.api + '#41', title: 'Language support', project: w.api, priority: 'P1', size: 'M',
    alsoIn: [{ name: 'a', status: 'active', maybe: false }] });
  assert.deepEqual([api.body.board, api.body.column, api.body.skipped, api.body.full], ['example/1', 'Ready', 1, false]);
});

test('e2e: dash board: a column matches without case and the query uses the board spelling; an unknown column lists the columns', async () => {
  const w = await world('cd-b2', { github: true });
  boardFixtures(w);
  await dash('board', w.g, '--set', 'example/1');
  let r = await dash('board', w.g, 'ready');
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.startsWith('board example/1 · column Ready · 3 tickets\n'), r.stdout);
  assert.equal(itemCalls(w).at(-1).at(-1), 'status:"Ready" is:open');
  r = await dash('board', w.g, 'Nope');
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'dash: 400 no column Nope: the columns are Backlog, Ready, Done\n');
  assert.equal(itemCalls(w).length, 1, 'an unknown column makes no item read');
});

test('e2e: dash board: the cache keeps the gh items for 60 s, and a sprint proposed meanwhile shows at once', async () => {
  const w = await world('cd-b3', { github: true });
  boardFixtures(w);
  await dash('board', w.g, '--set', 'example/1');
  const first = await dash('board', w.g, 'Ready');
  assert.equal(first.code, 0, first.stderr);
  assert.equal((await dash('board', w.g, 'Ready')).stdout, first.stdout);
  assert.equal(itemCalls(w).length, 1, 'two reads within 60 s make one gh call');
  assert.equal(boardLog(w).filter((a) => a[1] === 'field-list').length, 1, 'the columns are cached too');
  const p = await dash('propose-sprint', w.g, 'b', '--goal', 'Board demo', '--deadline', tomorrow(18), '--ticket', 'example/' + w.web + '#42 Picker @' + w.web);
  assert.equal(p.code, 0, p.stderr);
  const r = await dash('board', w.g, 'Ready');
  assert.ok(r.stdout.includes('  example/' + w.web + '#42 Language picker [P2] @' + w.web + ' — also in sprint b (proposed)\n'), r.stdout);
  assert.equal(itemCalls(w).length, 1, 'the overlap comes from the sprint files of now, not from the cache');
});

test('e2e: dash board: a sprint that names only the bare #42 gives may also be in', async () => {
  const w = await world('cd-b4', { github: true });
  boardFixtures(w);
  await dash('board', w.g, '--set', 'example/1');
  writeSprint(w.g, 'a', sprintFileText({ tickets: ['#42 Picker'] }));
  const r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes('  example/' + w.web + '#42 Language picker [P2] @' + w.web + ' — may also be in sprint a (active)\n'), r.stdout);
  assert.ok(r.stdout.includes('  example/' + w.api + '#41 Language support [P1 · M] @' + w.api + '\n'), 'a bare #42 does not touch #41');
  const api = await call(port, '/api/board?group=' + w.g + '&column=Ready');
  assert.deepEqual(api.body.items[1].alsoIn, [{ name: 'a', status: 'active', maybe: true }]);
  // outer spaces of the column do not count: " ready " is the column Ready
  const spaced = await call(port, '/api/board?group=' + w.g + '&column=' + encodeURIComponent(' ready '));
  assert.equal(spaced.status, 200, JSON.stringify(spaced.body));
  assert.equal(spaced.body.column, 'Ready');
});

test('e2e: dash board: a new board within 60 s reads the new board, not the cache of the old one', async () => {
  const w = await world('cd-b5', { github: true });
  boardFixtures(w);
  await dash('board', w.g, '--set', 'example/1');
  assert.equal((await dash('board', w.g, 'Ready')).code, 0);
  assert.equal((await dash('board', w.g, '--set', 'example/2')).stdout, 'board: example/2\n');
  const r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.startsWith('board example/2 · column Ready · 3 tickets\n'), r.stdout);
  assert.deepEqual(itemCalls(w).map((a) => [a[2], a[4]]), [['1', 'example'], ['2', 'example']]);
});

test('e2e: dash board: no board, a bad board, no Status field, a missing gh scope (not cached) and the board removed', async () => {
  const w = await world('cd-b6', { github: true });
  const conf = path.join(groupDir(w.g), 'conductor.json');
  let r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'dash: 409 no board for cd-b6: set it in the conductor bar or with dash board cd-b6 --set <owner>/<number>\n');
  const before = existsSync(conf) ? readFileSync(conf, 'utf8') : null;
  for (const bad of [['--set', 'bad'], ['--set', 'a/b/1'], ['--set'], ['--set', 'example/1', 'x']]) {
    r = await dash('board', w.g, ...bad);
    assert.equal(r.code, 2, bad.join(' '));
    assert.match(r.stderr, /^usage:/);
  }
  assert.equal(existsSync(conf) ? readFileSync(conf, 'utf8') : null, before, 'a bad value sends no request');
  for (const board of ['a/b/1', 'example/0', 7, '']) {
    assert.deepEqual(await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, board } }), { status: 400, body: { error: 'bad board' } }, String(board));
    assert.equal(existsSync(conf) ? readFileSync(conf, 'utf8') : null, before, 'nothing saved for ' + board);
  }
  // a board with no Status field: 502, and nothing kept, so the next read sees the fixed board
  boardFixtures(w, { fields: [{ name: 'Title', type: 'ProjectV2Field' }] });
  await dash('board', w.g, '--set', 'example/1');
  r = await dash('board', w.g);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'dash: 502 the board has no Status field\n');
  boardFixtures(w);
  writeFileSync(path.join(ghDir, w.api, 'fail'), 'GraphQL: Your token has not been granted the required scopes to execute this query. The \'projectV2\' field requires one of the following scopes: [\'read:project\'], but your token has only been granted the: [\'repo\'] scopes.');
  r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'dash: 502 gh needs the project scope: run gh auth refresh -s read:project\n');
  // an old gh without item-list --query: the update hint, not the bare flag error
  writeFileSync(path.join(ghDir, w.api, 'fail'), 'unknown flag: --query\n\nUsage:  gh project item-list [<number>] [flags]');
  r = await dash('board', w.g, 'Ready');
  assert.equal(r.stderr, 'dash: 502 gh is too old for board columns: update gh (it needs project item-list --query)\n');
  writeFileSync(path.join(ghDir, w.api, 'fail'), 'HTTP 502: server error');
  r = await dash('board', w.g, 'Ready');
  assert.equal(r.stderr, 'dash: 502 HTTP 502: server error\n', 'another failure gives the gh text');
  rmSync(path.join(ghDir, w.api, 'fail'));
  r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 0, 'a failed read is not cached: ' + r.stderr);
  assert.ok(r.stdout.startsWith('board example/1 · column Ready · 3 tickets\n'));
  // an empty answer in the conductor bar (null) and --set none remove the board
  assert.deepEqual((await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, board: null } })).body.conductor.board, null);
  await dash('board', w.g, '--set', 'example/1');
  assert.equal((await dash('board', w.g, '--set', 'none')).stdout, 'board: none\n');
  assert.match((await dash('ledger', w.g)).stdout, /\nboard: none\n/);
  assert.equal(readJson(conf).board, null);
});

test('e2e: GET /api/board and POST /api/conductor board: bad group, bad column, and a cross-site request', async () => {
  const w = await world('cd-b7', { github: true });
  boardFixtures(w);
  assert.deepEqual(await call(port, '/api/board?group=nobody'), { status: 400, body: { error: 'bad group' } });
  assert.deepEqual(await call(port, '/api/board'), { status: 400, body: { error: 'bad group' } });
  // a line end at either end counts too: the column is checked before its outer spaces go
  for (const c of ['a"b', 'To\\Do', 'Ready\\', '', 'x'.repeat(61), 'a\nb', 'a\rb', '\nReady', 'Ready\n', '\r\nReady', '   '])
    assert.deepEqual(await call(port, '/api/board?group=' + w.g + '&column=' + encodeURIComponent(c)), { status: 400, body: { error: 'bad column' } }, JSON.stringify(c));
  assert.equal(boardLog(w).length, 0, 'a bad column is refused before any gh call');
  const evil = { Origin: 'https://evil.example' };
  assert.equal((await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, board: 'example/1' }, headers: evil })).status, 403);
  assert.equal(readJson(path.join(groupDir(w.g), 'conductor.json'))?.board ?? null, null, 'the cross-site request saved nothing');
  const ok = await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, board: 'example/1' } });
  assert.deepEqual(ok, { status: 200, body: { ok: true, conductor: { on: false, freshAtTokens: 200000, maxRounds: null, board: 'example/1', leadAuto: false, shadow: null } } });
  assert.deepEqual((await call(port, '/api/board?group=' + w.g.toUpperCase())).body, { board: 'example/1', columns: [{ name: 'Backlog' }, { name: 'Ready' }, { name: 'Done' }] });
});

test('e2e: dash board: a group with no GitHub repo gives 409 and runs no gh', async () => {
  const w = await world('cd-b8');
  await dash('board', w.g, '--set', 'example/1');
  const r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'dash: 409 no GitHub repo in cd-b8\n');
  assert.equal(boardLog(w).length, 0);
});

test('e2e: dash board: a board column with outer spaces matches the trimmed name, and the query keeps the board spelling', async () => {
  const w = await world('cd-b9', { github: true });
  boardFixtures(w, { fields: [{ id: 'F2', name: 'Status', type: 'ProjectV2SingleSelectField', options: [{ id: 'r', name: 'Ready ' }] }], totalCount: 1 });
  await dash('board', w.g, '--set', 'example/1');
  const r = await dash('board', w.g, 'Ready');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(itemCalls(w).at(-1).at(-1), 'status:"Ready " is:open');
});

test('e2e: dash board: two reads at the same time share one gh call; a column of 201 items shows 200 and the limit line', async () => {
  const w = await world('cd-b10', { github: true });
  boardFixtures(w);
  const items = Array.from({ length: 201 }, (_, i) => boardIssue('example/' + w.api, i + 1, 'Ticket ' + (i + 1)));
  writeFileSync(path.join(ghDir, w.api, 'item-list.json'), JSON.stringify({ items, totalCount: 201 }));
  await dash('board', w.g, '--set', 'example/1');
  // one read at a time per key (D5): both requests start before the first gh call ends
  const [a, b] = await Promise.all([dash('board', w.g, 'Ready'), dash('board', w.g, 'Ready')]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.stdout, a.stdout);
  assert.equal(itemCalls(w).length, 1, 'two reads during one gh read share it');
  assert.equal(boardLog(w).filter((x) => x[1] === 'field-list').length, 1, 'the column read shares it too');
  const lines = a.stdout.trimEnd().split('\n');
  assert.equal(lines[0], 'board example/1 · column Ready · 200 tickets');
  assert.equal(lines.length, 202, 'the head line, 200 tickets and the limit line');
  assert.equal(lines.at(-1), 'the column has more than 200 open items: only the first 200 are read');
  assert.ok(!a.stdout.includes('#201 '), 'the 201st item is not shown');
  assert.equal((await call(port, '/api/board?group=' + w.g + '&column=Ready')).body.full, true);
});

test('every HOME holds no project and no live chat relay at the end: each test removes what it registers', async () => {
  for (const h of homes) {
    // no fallback: a missing or broken registry fails here
    const projects = JSON.parse(readFileSync(path.join(h, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
    assert.ok(Array.isArray(projects), 'the registry of ' + path.basename(h) + ' is a list');
    assert.deepEqual(projects.map((e) => e.name), [], 'a test left these projects in ' + path.basename(h));
  }
  await until(() => {
    const live = [];
    for (const h of homes) {
      const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
      for (const p of existsSync(d) ? readdirSync(d) : []) {
        const pd = path.join(d, p);
        try { if (!statSync(pd).isDirectory()) continue; } catch { continue; }
        for (const f of readdirSync(pd)) {
          const m = readJson(path.join(pd, f));
          if (m && m.sock && existsSync(m.sock)) live.push(m.project || m.sock);
        }
      }
    }
    // also a relay whose meta file a server restart removed before the relay ended (chatReattach())
    for (const sock of killedSocks) if (existsSync(sock) && !live.includes(sock)) live.push(sock);
    if (live.length) throw new Error('live relays: ' + live.join(', '));
    return true;
  }, 'the relays of every HOME end', 10000);
});
