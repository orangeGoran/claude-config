import * as scopeModule from '../page/js/shell/scope.js';
// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('project scope: the pick holds projects and groups, follows the URL and switches to an opened plan', async () => {
  const page = readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8') + '\n' + await pageText();
  const s = scopeModule;
  const projects = [{ name: 'acme-web', group: 'acme-product', client: 'Example Co' }, { name: 'demo', client: 'Example Co' },
    { name: 'acme-api', group: 'acme-product', client: 'Example Co' }];

  for (const p of ['acme-web', 'demo', 'acme-api']) assert.equal(s.scopeHas('', p, projects), true, 'all projects has ' + p);
  assert.equal(s.scopeHas('acme-web', 'acme-web', projects), true);
  assert.equal(s.scopeHas('acme-web', 'acme-api', projects), false);
  assert.equal(s.scopeHas('group:acme-product', 'acme-web', projects), true);
  assert.equal(s.scopeHas('group:acme-product', 'acme-api', projects), true);
  assert.equal(s.scopeHas('group:acme-product', 'demo', projects), false);
  assert.equal(s.scopeHas('group:acme-product', 'unknown', projects), false, 'an unknown project is in no group');

  assert.equal(s.scopeFor('group:acme-product', 'acme-api', projects), 'group:acme-product', 'the group keeps its repo');
  assert.equal(s.scopeFor('acme-web', 'demo', projects), 'demo');
  assert.equal(s.scopeFor('', 'demo', projects), '');

  assert.equal(s.scopeValid('gone', projects), '', 'a removed project');
  assert.equal(s.scopeValid('group:gone', projects), '', 'a removed group');
  assert.equal(s.scopeValid('demo', projects), 'demo');
  assert.equal(s.scopeValid('group:acme-product', projects), 'group:acme-product');
  assert.equal(s.scopeValid('', projects), '');

  // sidebar order: the group row at the place of its first project, then its repos; not the registry order
  assert.deepEqual(s.scopeMenu(projects), [
    { kind: 'all', value: '' },
    { kind: 'client', label: 'Example Co' },
    { kind: 'group', value: 'group:acme-product', label: 'acme-product', repos: 2 },
    { kind: 'project', value: 'acme-web', label: 'acme-web', indent: true },
    { kind: 'project', value: 'acme-api', label: 'acme-api', indent: true },
    { kind: 'project', value: 'demo', label: 'demo', indent: false },
  ]);

  assert.equal(s.scopeFromUrl('demo', 'acme-web', false), 'demo');
  assert.equal(s.scopeFromUrl('*', 'acme-web', true), '', 'a reload of an explicit "All projects" entry ignores the stored pick');
  assert.equal(s.scopeFromUrl(null, 'acme-web', true), 'acme-web', 'page start with no proj: the stored pick');
  assert.equal(s.scopeFromUrl(null, 'acme-web', false), '', 'Back to an old entry with no proj: all projects');

  assert.equal(s.scopeToUrl(''), '*');
  assert.equal(s.scopeToUrl('group:acme-product'), 'group:acme-product');
  assert.equal(s.scopeToUrl('demo'), 'demo');

  for (const sc of ['', 'demo', 'group:acme-product'])
    assert.equal(s.scopeOpenSwitch(sc, 'acme-web/p1', 'acme-web/p1', 'acme-web', projects), null, 'the same key never switches: ' + sc);
  assert.equal(s.scopeOpenSwitch('acme-web', 'acme-web/p1', 'demo/p2', 'demo', projects), 'demo');
  assert.equal(s.scopeOpenSwitch('group:acme-product', null, 'acme-api/p3', 'acme-api', projects), null);
  assert.equal(s.scopeOpenSwitch('', null, 'demo/p2', 'demo', projects), null);

  // recent picks: newest first, no doubles, no "all projects", at most 5
  let r = [];
  for (const v of ['demo', 'group:acme-product', '', 'demo', 'acme-web', 'acme-api', 'group:acme-product']) r = s.scopeRecentAdd(r, v);
  assert.deepEqual(r, ['group:acme-product', 'acme-api', 'acme-web', 'demo']);
  assert.deepEqual(s.scopeRecentAdd(s.scopeRecentAdd(r, 'fifth'), 'sixth'), ['sixth', 'fifth', 'group:acme-product', 'acme-api', 'acme-web']);
  // the chips: not the current pick, not a gone project or group, at most 4; the first is the Ctrl+` target
  assert.deepEqual(s.scopeRecentShown(['demo', 'acme-web', 'acme-api', 'group:acme-product', 'fifth'], '', [...projects, { name: 'fifth' }]),
    ['demo', 'acme-web', 'acme-api', 'group:acme-product']);
  assert.deepEqual(s.scopeRecentShown(['group:acme-product', 'gone', 'demo', 'acme-web'], 'group:acme-product', projects), ['demo', 'acme-web']);
  assert.deepEqual(s.scopeRecentShown(['demo', 'group:acme-product'], 'group:acme-product', projects, 1), ['demo'], 'swap back to the previous pick');
  assert.deepEqual(s.scopeRecentShown(['demo'], '', projects), ['demo'], 'from all projects, the last pick');
  assert.deepEqual(s.scopeRecentShown([], 'demo', projects), []);
});

test('mute: the picker bell, the alert guard and the server callers', async () => {
  const page = readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8') + '\n' + await pageText();
  const m = scopeModule;
  const projects = [{ name: 'acme-web', group: 'acme-product', client: 'Example Co', mute: true }, { name: 'demo', client: 'Example Co' },
    { name: 'acme-api', group: 'acme-product', client: 'Example Co' }];
  assert.deepEqual(m.muteNames('', projects), [], 'All projects has no bell');
  assert.deepEqual(m.muteNames('group:acme-product', projects), ['acme-web', 'acme-api']);
  assert.deepEqual(m.muteNames('demo', projects), ['demo']);
  assert.deepEqual(m.muteNames('gone', projects), []);
  assert.equal(m.scopeMuted('acme-web', projects), true);
  assert.equal(m.scopeMuted('demo', projects), false);
  assert.equal(m.scopeMuted('group:acme-product', projects), false, 'one repo of the group is not muted');
  const allMuted = projects.map((p) => (p.name === 'acme-api' ? { ...p, mute: true } : p));
  assert.equal(m.scopeMuted('group:acme-product', allMuted), true);
  assert.equal(m.scopeMuted('', allMuted), false);
  assert.equal(m.scopeMuted('gone', allMuted), false);

  // the alert guard: the item's project, or the project in the key when the item left the lists
  assert.equal(m.alertMuted({ project: 'acme-web' }, 'acme-web/p1', projects), true);
  assert.equal(m.alertMuted({ project: 'demo' }, 'demo/p2', projects), false);
  assert.equal(m.alertMuted(null, 'acme-web/p1', projects), true, 'a gone item: the project from the key');
  assert.equal(m.alertMuted(null, 'demo/p2', projects), false);
  assert.equal(m.alertMuted(null, 'nokey', projects), false);
  // the alertUser() guard comes right after the await, so a mute that lands while it waits counts
  assert.match(pageBlock(readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), 'async function alertUser(', '\n}\n'),
    /if \(!await ringsHere\(key\)\) return false;\n\s*(\/\/[^\n]*\n\s*)*if \(alertMuted\(find\(key\), key, state\)\) return true;/);

  // a state answer that started before a bell save does not bring back the old value, for 15 s at most
  const fresh = () => [{ name: 'acme-web', mute: true }, { name: 'demo' }, { name: 'acme-api' }];
  let st = fresh(), local = { 'acme-web': { on: false, at: 1000 }, demo: { on: true, at: 1000 } };
  m.applyMuteLocal(st, local, 5000);
  assert.equal('mute' in st[0], false, 'the unmute of acme-web wins over the old answer');
  assert.equal(st[1].mute, true, 'the mute of demo wins over the old answer');
  assert.deepEqual(Object.keys(local).sort(), ['acme-web', 'demo'], 'kept while the server does not agree');
  st = [{ name: 'acme-web' }, { name: 'demo', mute: true }, { name: 'acme-api' }];
  m.applyMuteLocal(st, local, 6000);
  assert.deepEqual(local, {}, 'dropped once the server agrees');
  st = fresh(); local = { 'acme-web': { on: false, at: 1000 }, gone: { on: true, at: 1000 } };
  m.applyMuteLocal(st, local, 16001);
  assert.equal(st[0].mute, true, 'after 15 s the server value stays');
  assert.deepEqual(local, {}, 'an old save and a gone project are dropped');
  const ro = pageBlock(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), 'async function refreshOnce(', '\n}\n');
  assert.match(ro, /state = next;\n\s*(\/\/[^\n]*\n\s*)*applyMuteLocal\(state, muteLocal, Date\.now\(\)\);/);

  // the 🔕 of a muted project's sidebar header unmutes it, and its click does not fold the card
  const side = pageBlock(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), 'function renderList(', '\n}\n');
  assert.match(side, /sp\.mute \? '<button class="pbtn" data-unmute="/);
  assert.match(side, /querySelectorAll\('\[data-unmute\]'\)\.forEach\(\(el\) =>\n\s*el\.addEventListener\('click', \(e\) => \{\n\s*e\.stopPropagation\(\);\n\s*muteSave\(\[el\.dataset\.unmute\], false\);/);

  // muteSave(): one save at a time, the bells disabled while it runs, parts of MUTE_MAX, the state at once, an error alert
  const save = (fetchImpl) => {
    const btns = [{ disabled: false, dataset: { mute: 'group:g' }, focus() {} }, { disabled: false, dataset: { unmute: 'p0' }, focus() {} }];
    const calls = { posts: [], disabledDuring: [], alerts: [], renders: 0, timers: 0 };
    const st = Array.from({ length: 250 }, (_, i) => ({ name: 'p' + i, group: 'g' }));
    const doc = { activeElement: null, querySelectorAll: () => btns };
    const fetchStub = async (url, o) => {
      calls.disabledDuring.push(btns.every((b) => b.disabled));
      calls.posts.push(JSON.parse(o.body));
      return fetchImpl(calls.posts.length);
    };
    const f = new Function('document', 'fetch', 'answer', 'state', 'ctx', 'selectionLive', 'renderList', 'byId', 'drawScopeMenu', 'alert', 'refresh', 'setTimeout',
      pageBlock(page, 'const MUTE_MAX = ', '\nexport {') + 'return { muteSave, local: () => muteLocal };')(
      doc, fetchStub, async (r) => r, st, { state: st }, () => false, () => { calls.renders++; }, () => ({ matches: () => false }), () => {},
      (t) => calls.alerts.push(t), () => {}, () => { calls.timers++; });
    return { f, calls, btns, st };
  };
  const ok = save(async () => ({ ok: true }));
  const first = ok.f.muteSave(ok.st.map((s) => s.name), true);
  await ok.f.muteSave(['p0'], false);   // a second click while the first save runs does nothing
  await first;
  assert.deepEqual(ok.calls.posts.map((b) => [b.projects.length, b.mute]), [[100, true], [100, true], [50, true]], 'parts of 100, one save only');
  assert.deepEqual(ok.calls.disabledDuring, [true, true, true], 'every bell and 🔕 is disabled while it saves');
  assert.ok(ok.btns.every((b) => !b.disabled), 'enabled again after the save');
  assert.ok(ok.st.every((s) => s.mute === true), 'the page state changes at once');
  assert.equal(Object.keys(ok.f.local()).length, 250);
  assert.equal(ok.calls.renders, 1);
  assert.equal(ok.calls.timers, 1, 'a refresh is asked for');
  assert.deepEqual(ok.calls.alerts, []);
  const bad = save(async (n) => { if (n === 2) throw new Error('Failed to fetch'); return { ok: true }; });
  await bad.f.muteSave(bad.st.map((s) => s.name), true);
  assert.equal(bad.calls.posts.length, 2, 'no part after a failed part');
  assert.deepEqual(bad.calls.alerts, ['⚠️ Cannot save the mute: Failed to fetch']);
  assert.equal(bad.st.filter((s) => s.mute === true).length, 100, 'only the saved part shows as muted');
  assert.ok(bad.btns.every((b) => !b.disabled), 'enabled again after an error');
  const refused = save(async () => ({ error: 'bad mute' }));
  await refused.f.muteSave(['p0'], true);
  assert.deepEqual(refused.calls.alerts, ['⚠️ bad mute']);
  assert.equal(refused.st[0].mute, undefined, 'a refused save changes nothing');
  // the bell of each row, and its click branch before the row pick
  const menu = readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const dm = pageBlock(menu, 'function drawScopeMenu(', '\n}\n');
  assert.ok(dm.includes('data-mute=') && dm.includes('scopeMuted(r.value, state)'));
  const click = pageBlock(menu, "byId('scopemenu').addEventListener('click'", '\n});');
  const bell = click.indexOf("closest('[data-mute]')"), row = click.indexOf("closest('[data-scope]')");
  assert.ok(bell >= 0 && row > bell, 'the bell branch comes first');
  // the arrow keys from a focused bell start at the bell's own row, not at the top of the list
  const keys = pageBlock(menu, "byId('scopemenu').addEventListener('keydown'", '\n});');
  assert.match(keys, /rows\.indexOf\(act && act\.matches\('\[data-mute\]'\) \? act\.closest\('\.scopeline'\)\?\.querySelector\('\[data-scope\]'\) : act\)/);

  // every server notification passes the project, so the mute guard sees it
  const server = readFileSync(SCRIPT, 'utf8');
  const registry = readFileSync(path.join(path.dirname(SCRIPT), 'routes/registry.mjs'), 'utf8');
  // a group larger than the server limit is saved in parts of the same size
  assert.match(registry, /names\.length <= MUTE_MAX/, 'the /api/mute handler uses MUTE_MAX');
  const limit = /const MUTE_MAX = (\d+);/.exec(registry);
  assert.ok(limit, 'the server names its /api/mute limit');
  assert.match(page, new RegExp('const MUTE_MAX = ' + limit[1] + ';'), 'the page batch size is the server limit');
  assert.match(pageBlock(page, 'async function muteSave(', '\n}\n'), /names\.slice\(i, i \+ MUTE_MAX\)/);
  // the modules of routes/ and features/ send notifications too (the fleet notice, the watcher): the guard reads them with the server
  const appDir = path.dirname(SCRIPT);
  const moduleFiles = ['routes', ...readdirSync(path.join(appDir, 'features')).map((d) => path.join('features', d))]
    .filter((d) => statSync(path.join(appDir, d)).isDirectory())
    .flatMap((d) => readdirSync(path.join(appDir, d)).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs')).map((f) => path.join(appDir, d, f)));
  const callers = [server, ...moduleFiles.map((f) => readFileSync(f, 'utf8'))].join('\n');
  assert.ok(callers.match(/notifyMac\(/g).length >= 3);
  assert.doesNotMatch(callers, /notifyMac\((?!proj, |voice, )/);
  assert.ok(registry.includes('const mutedNow = (name) =>'));
});

