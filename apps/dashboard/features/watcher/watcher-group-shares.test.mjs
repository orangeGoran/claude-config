// Server tests of the slot shares of the groups (docs/plans-dashboard.md, "Slot shares of the groups"): which group gets
// the next free run slot, in the launch line and in the watcher. The shares divide the whole run limit, so the file has
// its own server with its own HOME, and each test registers its own repos in the groups acme and beta.
//
//   node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-group-shares.test.mjs
import { test } from 'node:test';
import { assert, mkdirSync, writeFileSync, existsSync, rmSync, path, tmp, git, RUNNING_SCRIPT, makeRepo, goRepo, goPlan, register, unregister,
  argsOf, report, AHEAD, fakeRun, settle,until, tick, ticks, quiet, events, ofType, postTo, setPrs, prRow, planText, plan, setCap, setLoad, CALM, HIGH, queueDir,
  queuePlans, launchIn, launchGo, inLineWith, itemPath, runningNow, holdAt, tickServer } from './watcher-helpers.mjs';

const waitsFor = (group, used = 0, slots = 1) => `waits for ${group}: ${used} of its ${slots} slots are in use (slot shares)`;
const MET = 'gs-api PR #1 merged';
const ASKS = '\n## Questions for the PO\n\n- Which columns does the order list show?\n';
// a launcher that gives each started and each resumed plan a RUNNING report before its arguments line, so it counts as a run
const SCRIPT = RUNNING_SCRIPT.replace('echo "$*"', () =>
  `if [ "$1" = "--resume" ]; then printf '# Auto-run: x\\n\\n## Status: RUNNING\\n' > ".plans/auto-runs/$2.md"; touch -t ${AHEAD} ".plans/auto-runs/$2.md"; fi\necho "$*"`);

// a gate check stays fresh for a minute: with the short test intervals the text of a row could go before the test reads it
const FRESH = { DASH_GATE_FRESH_MS: '60000' };
let shared = null;
const ownServer = async () => (shared ??= await tickServer('gs', [], FRESH));

/**
 * Runs `fn(w)` on the server `on` (default: the shared one of this file) with the repos `repos` (id -> `{ group, plans, go }`,
 * registered as `<prefix>-<id>`), the run limit `cap` and the weight 1 for each group (0 for no group); then cleans up.
 * `go` makes a repo with an origin, for `dash launch`. The gate is closed when `fn` starts. `w` has the helpers of one test.
 */
const scene = async (prefix, repos, { cap = 2, on = ownServer } = {}, fn) => {
  const { p, h } = await on();
  const roots = {}, name = (id) => prefix + '-' + id, central = path.join(h, '.claude', 'pipeline-dashboard');
  const api = makeRepo('gs-api', { pipeline: false });
  setPrs('gs-api', [prRow(1, 'MERGED')]);
  const w = {
    p, h, name, roots,
    launch: (id, ...slugs) => launchIn(name(id), slugs, 'pr', p),
    inLine: (id, slug, position) => inLineWith(name(id), slug, (l) => l.position === position, p),
    row: (id, slug) => plan(name(id), slug, p),
    /** Asks for ticks until the row of a waiting plan shows the share text `why`. */
    waits: (id, slug, why) => settle(async () => (await plan(name(id), slug, p)).shareWait === why, `${id}/${slug}: ${why}`, undefined, p),
    met: (id, slug) => settle(async () => { const x = (await plan(name(id), slug, p)).waits; return x?.length && x.every((c) => c.met); }, slug + ' met', undefined, p),
    /** Waits until the launcher of `id` had `n` calls; gives the calls after two more ticks. */
    starts: async (id, n) => {
      await settle(() => argsOf(roots[id]).length >= n, `${n} launcher calls of ${id}`, undefined, p);
      await ticks(2, p);
      await quiet();
      return argsOf(roots[id]);
    },
    running: (id, slug) => fakeRun(roots[id], slug),
    ends: (id, slug) => report(roots[id], slug, 'PR OPEN — https://example.test/pr/1'),
    order: async (...keys) => assert.equal((await postTo(p, '/api/start-order', { order: keys })).ok, true),
  };
  try {
    setLoad(HIGH);
    const entries = [{ name: 'gs-api', root: api }];
    for (const [id, { group, plans, go }] of Object.entries(repos)) {
      if (go) {
        const r = goRepo(name(id), group, plans);
        unregister([name(id)]);   // goRepo() registers in the HOME of the main test server
        writeFileSync(path.join(r.root, '.claude', 'scripts', 'auto-pipeline.sh'), SCRIPT);
        r.push(...Object.keys(plans)); r.validate(...Object.keys(plans));
        roots[id] = r.root;
      } else roots[id] = makeRepo(name(id), { plans, script: SCRIPT });
      entries.push({ name: name(id), root: roots[id], ...(group ? { group } : {}) });
    }
    register(entries, h);
    await setCap(cap, p);
    const groups = [...new Set(Object.values(repos).map((r) => r.group || ''))].map((group) => ({ group, weight: group ? 1 : 0 }));
    assert.equal((await postTo(p, '/api/group-shares', { groups })).ok, true);
    await fn(w);
  } finally {
    unregister(['gs-api', ...Object.keys(repos).map(name)], h);
    rmSync(queueDir(h), { recursive: true, force: true });
    rmSync(path.join(central, 'group-shares.json'), { force: true });
    await postTo(p, '/api/start-order', { order: [] });
    setLoad(CALM);
    await setCap(6, p);
  }
};

/** The failed run of plan `slug` that the Claude 5-hour limit stopped, with its worktree; the limit opens at `resetsAt` ms. */
const limitStop = (root, slug, resetsAt) => {
  report(root, slug, 'FAILED: implement', '\n- **Mode**: pr\n');
  mkdirSync(path.join(tmp, 'worktrees', path.basename(root), slug), { recursive: true });
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.log'), [
    { type: 'system', subtype: 'init', session_id: 's1' },
    { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: Math.floor(resetsAt / 1000) } },
    { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'stopped' },
  ].map((o) => JSON.stringify(o)).join('\n') + '\n');
};
const PAST = () => Date.now() - 2 * 60 * 1000;
const heldEvents = async (w, id) => ofType(await events(w.name(id), w.p), 'run-auto-resume-held');

test('the line: a group below its share goes before an earlier plan of a group at its share', async () => {
  await scene('gs1', { a: { group: 'acme', plans: queuePlans('r1', 'a1') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('a', 'a1');
    await w.launch('b', 'b1');
    await w.inLine('b', 'b1', 2);
    await w.waits('a', 'a1', waitsFor('beta'));
    assert.equal((await w.row('b', 'b1')).shareWait, null, 'the group whose turn it is does not wait');
    setLoad(CALM);
    assert.deepEqual(await w.starts('b', 1), ['--to-pr b1.md']);
    assert.deepEqual(argsOf(w.roots.a), [], 'the earlier plan of acme waits');
    w.ends('a', 'r1');
    assert.deepEqual(await w.starts('a', 1), ['--to-pr a1.md'], 'the next free slot is the one of acme');
  });
});

test('a held plan in line does not take the turn of its group', async () => {
  await scene('gs2', { a: { group: 'acme', plans: queuePlans('r1', 'a1') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('a', 'a1');
    await w.launch('b', 'b1');
    await w.waits('a', 'a1', waitsFor('beta'));
    writeFileSync(path.join(w.roots.b, '.plans', 'b1.md'), '# Plan: b1\n' + ASKS);
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--to-pr a1.md']);
    assert.deepEqual(argsOf(w.roots.b), []);
    assert.equal((await w.row('b', 'b1')).launch.held, 'waits for the PO');
  });
});

test('lending: a group alone in line fills the slots of the other group too', async () => {
  await scene('gs3', { a: { group: 'acme', plans: queuePlans('a1', 'a2') }, b: { group: 'beta', plans: {} } }, {}, async (w) => {
    await w.launch('a', 'a1', 'a2');
    await w.inLine('a', 'a2', 2);
    assert.equal((await w.row('a', 'a2')).shareWait, null);
    setLoad(CALM);
    assert.deepEqual((await w.starts('a', 2)).sort(), ['--to-pr a1.md', '--to-pr a2.md']);
  });
});

test('a lent slot stops no run, and its next free slot goes to the group below its share', async () => {
  await scene('gs4', { a: { group: 'acme', plans: queuePlans('r1', 'r2', 'a1') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1'); w.running('a', 'r2');
    setLoad(CALM);
    await w.launch('a', 'a1');
    await w.launch('b', 'b1');
    await w.waits('a', 'a1', waitsFor('beta'));
    await ticks(2, w.p);
    await quiet();
    assert.equal(await runningNow(w.p), 2, 'both runs of acme go on');
    assert.deepEqual([argsOf(w.roots.a), argsOf(w.roots.b)], [[], []]);
    w.ends('a', 'r1');
    assert.deepEqual(await w.starts('b', 1), ['--to-pr b1.md']);
    assert.deepEqual(argsOf(w.roots.a), [], 'the earlier plan of acme waits');
  });
});

test('a dash launch plan of the watcher goes before a plan in line of a group at its share', async () => {
  await scene('gs5', { a: { group: 'acme', plans: queuePlans('r1', 'a1') }, b: { group: 'beta', plans: { g1: goPlan() }, go: true } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('a', 'a1');
    assert.equal((await launchGo(w.name('b'), 'g1', w.p)).status, 200);
    await w.waits('a', 'a1', waitsFor('beta'));
    setLoad(CALM);
    assert.deepEqual(await w.starts('b', 1), ['--to-pr g1.md']);
    assert.deepEqual(argsOf(w.roots.a), []);
  });
});

test('a met plan of the watcher waits for a plan in line of a group below its share', async () => {
  await scene('gs6', { a: { group: 'acme', plans: { ...queuePlans('r1'), w1: planText([MET]) } }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('b', 'b1');
    await w.met('a', 'w1');
    await w.waits('a', 'w1', waitsFor('beta'));
    setLoad(CALM);
    assert.deepEqual(await w.starts('b', 1), ['--to-pr b1.md']);
    assert.deepEqual(argsOf(w.roots.a), []);
    w.ends('a', 'r1');
    assert.deepEqual(await w.starts('a', 1), ['--to-pr w1.md']);
  });
});

test('a plan of the start order does not wait for a share', async () => {
  await scene('gs7', { a: { group: 'acme', plans: queuePlans('r1', 'a1') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('b', 'b1');
    await w.launch('a', 'a1');
    await w.waits('a', 'a1', waitsFor('beta'));
    await w.order(w.name('a') + '/a1');
    await w.waits('a', 'a1', null);
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--to-pr a1.md']);
    assert.deepEqual(argsOf(w.roots.b), []);
  });
});

test('Start now skips the shares, and its run counts for its group', async () => {
  await scene('gs8', { a: { group: 'acme', plans: queuePlans('r1', 'a1', 'a2') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    w.running('a', 'r1');
    await w.launch('b', 'b1');
    await w.launch('a', 'a1', 'a2');
    await w.waits('a', 'a1', waitsFor('beta'));
    const r = await postTo(w.p, '/api/launch', { project: w.name('a'), items: [{ slug: 'a1', mode: 'pr' }], force: true });
    assert.equal(r.error, undefined);
    await until(() => argsOf(w.roots.a).length === 1, 'the start of a1 with no tick');
    await until(() => existsSync(path.join(w.roots.a, '.plans', 'auto-runs', 'a1.md')), 'the run report of a1');
    // only a1 runs now: with its run counted for acme, acme is at its share and a2 still waits
    w.ends('a', 'r1');
    await ticks(2, w.p);
    assert.equal(await runningNow(w.p), 1);
    assert.equal((await w.row('a', 'a2')).shareWait, waitsFor('beta'));
  });
});

test('a due auto-resume waits for the group below its share, with one held event, and resumes after it', async () => {
  await scene('gs9', { a: { group: 'acme', plans: queuePlans('s1') }, a2: { group: 'acme', plans: queuePlans('r1') }, b: { group: 'beta', plans: queuePlans('b1') } }, {}, async (w) => {
    limitStop(w.roots.a, 's1', Date.now() + 3600 * 1000);
    w.running('a2', 'r1');
    await w.launch('b', 'b1');
    await w.inLine('b', 'b1', 1);
    // due and open from the same tick on: the first held event of the kind gate has the share text
    limitStop(w.roots.a, 's1', PAST());
    setLoad(CALM);
    const ev = await settle(async () => { const e = await heldEvents(w, 'a'); return e.length && e; }, 'the held event', undefined, w.p);
    assert.deepEqual(ev.map((e) => [e.slug, e.kind, e.reason]), [['s1', 'gate', waitsFor('beta')]]);
    assert.deepEqual(await w.starts('b', 1), ['--to-pr b1.md']);
    assert.deepEqual(argsOf(w.roots.a), []);
    w.ends('a2', 'r1');
    assert.deepEqual(await w.starts('a', 1), ['--resume s1 --to-pr']);
    assert.equal((await heldEvents(w, 'a')).length, 1);
  });
});

test('a due auto-resume counts as ready only after ▶ Release', async () => {
  await scene('gs10', { a: { group: 'acme', plans: queuePlans('s1') }, b: { group: 'beta', plans: queuePlans('r1', 'b1') } }, {}, async (w) => {
    w.running('b', 'r1');
    limitStop(w.roots.a, 's1', PAST());
    assert.equal((await holdAt(w.p, w.name('a'), 's1', true)).status, 200);
    await w.launch('b', 'b1');
    await settle(async () => (await heldEvents(w, 'a')).some((e) => e.kind === 'hold'), 'the held event of the owner hold', undefined, w.p);
    await ticks(2, w.p);
    assert.equal((await w.row('b', 'b1')).shareWait, null, 'a held resume takes no turn');
    assert.equal((await holdAt(w.p, w.name('a'), 's1', false)).status, 200);
    await w.waits('b', 'b1', waitsFor('acme'));
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--resume s1 --to-pr']);
    assert.deepEqual(argsOf(w.roots.b), []);
  });
});

let off = null;
const offServer = async () => (off ??= await tickServer('gs-off', [], { ...FRESH, DASH_QUEUE_MS: '0' }));

test('with the launch line off there are no shares', async () => {
  await scene('gs11', { a: { group: 'acme', plans: { ...queuePlans('r1', 'r2'), w1: planText([MET]) } }, a2: { group: 'acme', plans: queuePlans('s1') },
    b: { group: 'beta', plans: { b1: planText([MET]) + ASKS } } }, { cap: 4, on: offServer }, async (w) => {
    w.running('a', 'r1'); w.running('a', 'r2');
    await w.met('b', 'b1');
    await w.met('a', 'w1');
    limitStop(w.roots.a2, 's1', PAST());
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--to-pr w1.md']);
    assert.deepEqual(await w.starts('a2', 1), ['--resume s1 --to-pr']);
    assert.deepEqual(argsOf(w.roots.b), [], 'the plan with a question looks ready and does not start');
    assert.deepEqual((await heldEvents(w, 'a2')).filter((e) => e.reason.includes('slot shares')), []);
  });
});

test('a plan of a project with no group waits for a ready group, and starts when no group is ready', async () => {
  await scene('gs12', { n: { plans: queuePlans('n1') }, a: { group: 'acme', plans: queuePlans('a1') } }, { cap: 1 }, async (w) => {
    await w.launch('n', 'n1');
    await w.launch('a', 'a1');
    await w.waits('n', 'n1', waitsFor('acme'));
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--to-pr a1.md']);
    assert.deepEqual(argsOf(w.roots.n), []);
    w.ends('a', 'a1');
    assert.deepEqual(await w.starts('n', 1), ['--to-pr n1.md']);
  });
});

test('no idle slot: a group whose ready plan does not start holds the others for the hold time only', async () => {
  const HOLD_MS = 1500;
  let short = null;
  const on = async () => (short ??= await tickServer('gs-hold', [], { ...FRESH, DASH_SHARE_HOLD_MS: String(HOLD_MS) }));
  await scene('gs13', { a: { group: 'acme', plans: queuePlans('r1', 'a1') }, b: { group: 'beta', plans: { b1: planText([MET]) + ASKS } } }, { on }, async (w) => {
    w.running('a', 'r1');
    await w.met('b', 'b1');
    await w.launch('a', 'a1');
    await w.waits('a', 'a1', waitsFor('beta'));
    const from = Date.now();
    setLoad(CALM);
    await until(async () => { await tick(w.p); return !existsSync(itemPath(w.name('a'), 'a1', w.h)); }, 'the start of a1');
    // the time of the turn starts at the first check with an open gate, so an earlier start breaks the share
    assert.ok(Date.now() - from >= HOLD_MS, 'a1 waits for the hold time first');
    assert.deepEqual(await w.starts('a', 1), ['--to-pr a1.md']);
    assert.deepEqual(argsOf(w.roots.b), []);
  });
});

test('a plan whose origin copy cannot be read takes no turn, and takes it again when the copy is there, also with a closed gate', async () => {
  const onLater = planText([MET]).replace('- **Base**: main', '- **Base**: later');
  await scene('gs15', { a: { group: 'acme', plans: { ...queuePlans('r1', 'a1'), w1: planText([MET]) } }, b: { group: 'beta', plans: { b1: onLater }, go: true } }, {}, async (w) => {
    w.running('a', 'r1');
    assert.equal((await holdAt(w.p, w.name('a'), 'w1', true)).status, 200);
    await w.launch('a', 'a1');
    await w.met('b', 'b1');
    await ticks(3, w.p);
    assert.equal((await w.row('a', 'a1')).shareWait, null, 'the held plan of beta takes no turn');
    // the met plan of acme finds the gate closed first in each tick, so the auto-start loop never reaches b1
    assert.equal((await holdAt(w.p, w.name('a'), 'w1', false)).status, 200);
    git(w.roots.b, 'push', '-q', 'origin', 'main:later');
    await w.waits('a', 'a1', waitsFor('beta'));
    setLoad(CALM);
    const [started] = await w.starts('b', 1);
    assert.match(started, /b1\.md/);
    assert.deepEqual(argsOf(w.roots.a), []);
  });
});

test('a tick handles the projects in the group order, not in the registry order', async () => {
  await scene('gs16', { a: { group: 'acme', plans: { w1: planText([MET]) } }, b: { group: 'beta', plans: { b1: planText([MET]) } } }, {}, async (w) => {
    const groups = [{ group: 'beta', weight: 1 }, { group: 'acme', weight: 1 }];
    assert.equal((await postTo(w.p, '/api/group-shares', { groups })).ok, true);
    await w.met('a', 'w1');
    await w.met('b', 'b1');
    setLoad(CALM);
    // beta goes first, then acme has no group before it: one tick starts both. In the registry order acme waits for the next tick
    await tick(w.p);
    await quiet();
    assert.deepEqual([argsOf(w.roots.b), argsOf(w.roots.a)], [['--to-pr b1.md'], ['--to-pr w1.md']]);
  });
});

test('with the launch line off, a tick handles the projects in the registry order', async () => {
  await scene('gs17', { a: { group: 'acme', plans: { w1: planText([MET]) } }, b: { group: 'beta', plans: { b1: planText([MET]) } } }, { cap: 1, on: offServer }, async (w) => {
    const groups = [{ group: 'beta', weight: 1 }, { group: 'acme', weight: 1 }];
    assert.equal((await postTo(w.p, '/api/group-shares', { groups })).ok, true);
    await w.met('a', 'w1');
    await w.met('b', 'b1');
    setLoad(CALM);
    assert.deepEqual(await w.starts('a', 1), ['--to-pr w1.md']);
    assert.deepEqual(argsOf(w.roots.b), [], 'the one slot goes to the first project of the registry');
  });
});

test('GET and POST /api/group-shares: the answers, the two refusals and the cross-site check', async () => {
  await scene('gs14', { a: { group: 'acme', plans: {} }, b: { group: 'beta', plans: {} } }, { cap: 10 }, async (w) => {
    const call = async (body, headers = {}) => {
      const r = await fetch(`http://127.0.0.1:${w.p}/api/group-shares`, body === undefined ? { headers }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
      const text = await r.text();
      try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
    };
    const groups = [{ group: 'beta', weight: 3 }, { group: 'acme', weight: 2 }];
    const saved = { maxRuns: 10, groups: [{ group: 'beta', weight: 3, slots: 6 }, { group: 'acme', weight: 2, slots: 4 }] };
    assert.deepEqual(await call({ groups }), { status: 200, body: { ok: true, ...saved } });
    assert.deepEqual(await call(), { status: 200, body: saved });
    assert.deepEqual(await call({ groups: [groups[0]] }), { status: 400, body: { error: 'the groups changed: open Settings again' } });
    assert.deepEqual(await call({ groups: [groups[0], { group: 'acme', weight: 101 }] }), { status: 400, body: { error: 'weight must be 0 to 100' } });
    const foreign = { Origin: 'https://other.example.test' };
    assert.equal((await call({ groups: [...groups].reverse() }, foreign)).status, 403);
    assert.equal((await call(undefined, foreign)).status, 403);
    assert.deepEqual(await call(), { status: 200, body: saved }, 'a refused body saves nothing');
  });
});
