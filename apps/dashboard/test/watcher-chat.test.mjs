import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../features/watcher/watcher-helpers.mjs';

test('the chat of an open "to PR" run in its worktree gets the run rules; a merged PR and an older script get none', async () => {
  const slug = 'cr-plan';
  // a launcher with the --chat-rules case: it prints the exact push rule of the slug and a PR rule
  const rulesScript = `case "$1" in\n  --describe) echo '${JSON.stringify(MODES)}'; exit 0 ;;\n`
    + `  --chat-rules) printf '%s\\n' "$(printf '%s' "$DASH_LOCAL_REPOS" | tr '\\n' '|')" >> "$(dirname "$0")/chat-local.log"; echo "Bash(git push -u origin auto/$2)"; echo "Bash(gh pr edit*)"; exit 0 ;;\nesac\n`
    + `echo "$*" >> "$(dirname "$0")/args.log"\n`;
  // cr-root: an open PR and the rules script, but a root chat (no worktree folder): it gets no run rules
  const names = ['cr-open', 'cr-merged', 'cr-old', 'cr-root'];
  const roots = {};
  for (const name of names) {
    const root = roots[name] = makeRepo(name, { plans: { [slug]: planText([]) }, script: name === 'cr-old' ? PIPE_SCRIPT : rulesScript });
    // the run worktree (the path worktreeOf() gives) and an old session transcript of it; the root chat's is in the root
    const wt = path.join(path.dirname(root), 'worktrees', name, slug);
    if (name === 'cr-root') {
      mkdirSync(path.join(stateDir(name), 'ask'), { recursive: true });
      const id = 'ses-' + name;
      writeFileSync(path.join(stateDir(name), 'ask', slug + '.json'), JSON.stringify({ root: true, own: [id], current: { id, base: id, copy: false } }));
    } else mkdirSync(wt, { recursive: true });
    const tdir = path.join(home, '.claude', 'projects', (name === 'cr-root' ? root : wt).replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(tdir, { recursive: true });
    const t = path.join(tdir, 'ses-' + name + '.jsonl');
    writeFileSync(t, '{}\n');
    // older than the "a chat is active here" window, so the plan does not look busy
    const old = new Date(Date.now() - 3600000);
    utimesSync(t, old, old);
    setPrs(name, [prRow(1, name === 'cr-merged' ? 'MERGED' : 'OPEN', { headRefName: 'auto/' + slug })]);
  }
  // a deny rule of the repo's settings goes to the chat as --disallowedTools
  writeFileSync(path.join(roots['cr-open'], '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: ['Bash(git *--ext*)'] } }));
  const calls = () => { const f = path.join(ghDir, 'claude-calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : []; };
  const spawnOf = (name) => calls().find((l) => l.includes('--resume ses-' + name));
  try {
    // cr-open and cr-merged are one group: the --chat-rules call of cr-open gets the root of cr-merged
    register(names.map((name) => ({ name, root: roots[name], autoUpdatePrs: false, ...(name === 'cr-open' || name === 'cr-merged' ? { group: 'crg' } : {}) })));
    for (const name of names)
      await settle(async () => (await plan(name, slug))?.pr?.state === (name === 'cr-merged' ? 'MERGED' : 'OPEN'), 'the PR of ' + name);
    for (const name of names) {
      assert.deepEqual(await post('/api/chat/send', { project: name, slug, text: 'fix F3' }), { ok: true }, name);
      await until(() => spawnOf(name), 'the chat of ' + name);
    }
    const open = spawnOf('cr-open');
    assert.ok(open.includes('--disallowedTools Bash(git *--ext*) --allowedTools'), open);
    assert.ok(open.indexOf('--allowedTools') > 0 && open.indexOf('Bash(gh pr edit*)') > open.indexOf('--allowedTools'), open);
    assert.ok(open.includes(`Bash(git push -u origin auto/${slug})`), open);
    // the --chat-rules call gets the other roots of the group as DASH_LOCAL_REPOS, so its git -C rules match the run's
    const chatLocal = readFileSync(path.join(roots['cr-open'], '.claude', 'scripts', 'chat-local.log'), 'utf8').trim().split('\n');
    assert.deepEqual(chatLocal, [roots['cr-merged'].replace(/\/+$/, '')]);
    assert.ok(!spawnOf('cr-merged').includes('Bash(gh pr edit*)'), spawnOf('cr-merged'));
    assert.ok(!spawnOf('cr-root').includes('Bash(gh pr edit*)'), 'a root chat gets no run rules: ' + spawnOf('cr-root'));
    assert.ok(!argsOf(roots['cr-old']).some((l) => l.includes('--chat-rules')), 'an older script is never called with --chat-rules');
  } finally {
    for (const name of names) await post('/api/chat/stop', { project: name, slug });
    unregister(names);
  }
});
