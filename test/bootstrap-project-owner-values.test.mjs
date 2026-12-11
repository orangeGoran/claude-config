// Tests for skills/bootstrap-project: owner values (a part that needs a value the answers lack stays off in an upgrade).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { EXAMPLE, node, bootstrapRepo, render } from './bootstrap-project-helpers.mjs';

// ---------------------------------------------------------------------------
// owner values: a part that needs a value the answers lack stays off in an upgrade
// ---------------------------------------------------------------------------

const ANSWERS = '.claude/bootstrap.json';
const readAnswers = (repo) => JSON.parse(readFileSync(path.join(repo, ANSWERS), 'utf8'));
const changeAnswers = (repo, fn) => {
  const p = readAnswers(repo);
  fn(p);
  writeFileSync(path.join(repo, ANSWERS), JSON.stringify(p, null, 2) + '\n');
};
const statusOf = (repo) => {
  const r = node('render.mjs', ['.', '--status'], repo);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const setValue = (repo, ...pairs) => node('render.mjs', ['.', ...pairs.flatMap((p) => ['--set', p])], repo);
const noEntryBody = (p) => { p.changelog.noEntry = 'body'; delete p.changelog.validateCmd; };
const reviewGate = (p) => {
  p.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' };
  p.git.staging = '';
  delete p.project.remote;
};
// a repo set up with the example answers, then given answers with a missing owner value and upgraded
function pendingRepo(edit) {
  const r = bootstrapRepo();
  changeAnswers(r.repo, edit);
  const a = node('render.mjs', ['.', '--upgrade', '--stage', r.stage, '--apply', 'all'], r.repo);
  assert.equal(a.status, 0, a.stderr);
  return r;
}

test('ownerValues and partsOff: a missing owner value turns its part off in a copy, and checkParams keeps its errors', () => {
  const example = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  assert.deepEqual(render.ownerValues(example), []);
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  noEntryBody(p);
  const copy = structuredClone(p);
  assert.deepEqual(render.ownerValues(p).map((v) => v.key), ['changelog.validateCmd']);
  for (const f of ['part', 'question', 'example']) assert.ok(render.ownerValues(p)[0][f], f);
  assert.deepEqual(render.checkParams(render.partsOff(p)), []);
  assert.equal(render.partsOff(p).changelog.noEntry, 'label');
  assert.deepEqual(p, copy, 'partsOff does not change its input');
  assert.ok(render.checkParams(p).some((e) => e.startsWith('changelog.noEntry "body" needs changelog.validateCmd')));

  const g = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  reviewGate(g);
  assert.deepEqual(render.ownerValues(g).map((v) => v.key), ['git.staging', 'project.remote']);
  assert.equal(render.partsOff(g).git.tickets.board.reviewStatus, undefined);
  assert.deepEqual(render.checkParams(render.partsOff(g)), []);
  const errs = render.checkParams(g);
  assert.ok(errs.some((e) => /reviewStatus needs git\.staging/.test(e)) && errs.some((e) => /reviewStatus needs project\.remote/.test(e)));

  // a reviewStatus equal to status is not asked for: it stays the hard error
  const same = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  same.git.tickets.board = { owner: 'acme-co', number: 1, status: 'In review', reviewStatus: 'In review' };
  same.git.staging = '';
  assert.deepEqual(render.ownerValues(same), []);
  assert.ok(render.checkParams(render.partsOff(same)).some((e) => /must differ from "status"/.test(e)));

  // an empty reviewStatus is not asked for: only "must be a column name", no "needs …" error
  const empty = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  empty.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: '' };
  empty.git.staging = '';
  delete empty.project.remote;
  assert.deepEqual(render.ownerValues(empty), []);
  assert.deepEqual(render.checkParams(empty).filter((e) => /reviewStatus/.test(e)), ['git.tickets.board.reviewStatus must be a column name, for example "In review"']);

  assert.deepEqual(render.ownerValues(null), []);
  assert.deepEqual(render.ownerValues([]), []);
  assert.equal(render.partsOff(null), null);
  assert.deepEqual(render.partsOff([1]), [1]);

  // every owner value key refuses a quote and a shell operator in checkParams()
  const all = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  all.changelog.noEntry = 'body';
  all.changelog.validateCmd = 'pnpm changelog:validate';
  all.git.tickets.board = { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' };
  all.git.staging = 'staging';
  all.project.remote = 'acme-co/acme-api';
  assert.deepEqual(render.checkParams(all), []);
  for (const e of render.OWNER_VALUES) {
    assert.ok(e.asked(all), e.key);
    for (const bad of ["x'y", 'x;y']) {
      const q = structuredClone(all);
      const ks = e.key.split('.');
      ks.slice(0, -1).reduce((o, k) => o[k], q)[ks.at(-1)] = bad;
      assert.ok(render.checkParams(q).length > 0, `${e.key}=${bad}`);
    }
  }
});

test('the upgrade modes render with a missing owner value; a fresh render still stops', () => {
  const { dir, repo, stage } = bootstrapRepo();
  const fresh = bootstrapRepo();
  try {
    changeAnswers(repo, noEntryBody);
    const plain = node('render.mjs', ['.', '--stage', stage], repo);
    assert.equal(plain.status, 1);
    assert.match(plain.stderr, /needs changelog\.validateCmd/);

    const up = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--json'], repo);
    assert.equal(up.status, 0, up.stderr);
    const out = JSON.parse(up.stdout);
    assert.equal(out.pending[0].key, 'changelog.validateCmd');
    const agents = readFileSync(path.join(stage, 'AGENTS.md'), 'utf8');
    assert.ok(agents.includes('carries the `no-changelog` label'));
    assert.ok(!agents.includes('Changelog: none'));
    const text = node('render.mjs', ['.', '--upgrade', '--stage', stage], repo);
    assert.match(text.stdout, /^owner value missing: changelog\.validateCmd: .*--set 'changelog\.validateCmd=<value>'\)$/m);

    const ap = node('render.mjs', ['.', '--upgrade', '--stage', stage, '--apply', 'all'], repo);
    assert.equal(ap.status, 0, ap.stderr);
    const a = readAnswers(repo);
    assert.equal(a.changelog.noEntry, 'body');
    assert.equal(a.changelog.validateCmd, undefined);
    assert.match(a.renderHash, /^[0-9a-f]{16}$/);
    const st = statusOf(repo);
    assert.deepEqual(st.pending, ['changelog.validateCmd']);
    assert.equal(st.hash, st.saved);
    const rh = node('render.mjs', ['.', '--rehash'], repo);
    assert.equal(rh.status, 0, rh.stderr);
    assert.equal(readAnswers(repo).changelog.noEntry, 'body');

    // a first render with no --apply records firstPlanTs and no hash
    changeAnswers(fresh.repo, (p) => { delete p.renderHash; delete p.firstPlanTs; });
    const fr = node('render.mjs', ['.', '--stage', fresh.stage], fresh.repo);
    assert.equal(fr.status, 0, fr.stderr);
    const fa = readAnswers(fresh.repo);
    assert.match(fa.firstPlanTs, /^\d{8}-\d{6}$/);
    assert.equal(fa.renderHash, undefined);
    assert.equal(statusOf(fresh.repo).saved, null);
    assert.deepEqual(statusOf(fresh.repo).pending, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(fresh.dir, { recursive: true, force: true });
  }
});

test('--set writes the value and the files it changes, and a retry finds them done', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  try {
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.set, ['changelog.validateCmd']);
    assert.ok(out.written.includes('AGENTS.md'), r.stdout);
    assert.deepEqual(out.mergeByHand, []);
    assert.ok(readFileSync(path.join(repo, 'AGENTS.md'), 'utf8').includes('says `Changelog: none — <reason>` in the PR body'));
    assert.ok(out.orphans.includes('.claude/scripts/changelog-validate.mjs'));
    assert.ok(existsSync(path.join(repo, '.claude/scripts/changelog-validate.mjs')), 'an orphan is never deleted');
    assert.equal(out.rehash, false);
    assert.equal(out.outdated, false);
    assert.equal(out.before, null);
    const a = readAnswers(repo);
    assert.equal(a.changelog.validateCmd, 'pnpm changelog:validate');
    assert.equal(a.changelog.noEntry, 'body');
    let st = statusOf(repo);
    assert.deepEqual(st.pending, []);
    assert.equal(st.hash, st.saved);

    // a retry after a stop: every file is done, and the hash stays current
    const again = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(again.written, []);
    assert.ok(again.done.includes('AGENTS.md'));
    assert.equal(again.outdated, false);
    st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--set with a new value for a key that has one writes the files from the old value and keeps the hash current', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const gate = path.join(repo, '.github/workflows/changelog-gate.yml');
  try {
    assert.equal(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').status, 0);
    assert.ok(readFileSync(gate, 'utf8').includes('run: pnpm changelog:validate'));
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:check');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.written.includes('.github/workflows/changelog-gate.yml'), r.stdout);
    assert.deepEqual(out.mergeByHand, []);
    assert.equal(out.outdated, false);
    assert.equal(out.rehash, false);
    assert.ok(readFileSync(gate, 'utf8').includes('run: pnpm changelog:check'));
    const st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--set lists a file with owner text for a hand merge, and keeps the hash until --rehash', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const root = render.setStageRoot(repo);
  try {
    const f = path.join(repo, 'AGENTS.md');
    const owned = readFileSync(f, 'utf8') + '\nAna Example keeps this line.\n';
    writeFileSync(f, owned);
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.mergeByHand.includes('AGENTS.md'), r.stdout);
    assert.ok(!out.written.includes('AGENTS.md'));
    assert.equal(readFileSync(f, 'utf8'), owned, 'a file with owner text is not written');
    assert.equal(out.rehash, true);
    const before = readFileSync(path.join(out.before, 'AGENTS.md'), 'utf8'), after = readFileSync(path.join(out.after, 'AGENTS.md'), 'utf8');
    assert.notEqual(before, after);
    assert.equal(readAnswers(repo).changelog.validateCmd, 'pnpm changelog:validate');
    let st = statusOf(repo);
    assert.notEqual(st.hash, st.saved);
    // the hand merge: the new text plus the owner line, then --rehash
    writeFileSync(f, after + '\nAna Example keeps this line.\n');
    assert.equal(node('render.mjs', ['.', '--rehash'], repo).status, 0);
    st = statusOf(repo);
    assert.equal(st.hash, st.saved);
    // the stages live in one folder per repo, and the next --set clears it
    assert.equal(out.before, path.join(root, 'before'));
    assert.equal(out.after, path.join(root, 'after'));
    // a retry while AGENTS.md still has owner text: the same folder again, with no old file in it
    writeFileSync(path.join(root, 'old-file'), 'x');
    const retry = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(retry.mergeByHand, ['AGENTS.md']);
    assert.equal(retry.before, path.join(root, 'before'));
    assert.ok(!existsSync(path.join(root, 'old-file')), 'each --set clears the folder of the last one');
    // AGENTS.md now has the new text only: nothing to merge, and the folder is gone
    writeFileSync(f, after);
    const again = JSON.parse(setValue(repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.deepEqual(again.mergeByHand, []);
    assert.equal(again.before, null);
    assert.ok(!existsSync(root), 'a --set with no hand merge leaves no stage folder');
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--set refuses to write through a symlink: a repo file or the answers file', () => {
  const one = pendingRepo(noEntryBody), two = pendingRepo(noEntryBody);
  try {
    // AGENTS.md is a link to a file outside the repo
    const outside = path.join(one.dir, 'AGENTS-outside.md');
    writeFileSync(outside, readFileSync(path.join(one.repo, 'AGENTS.md')));
    rmSync(path.join(one.repo, 'AGENTS.md'));
    symlinkSync(outside, path.join(one.repo, 'AGENTS.md'));
    const target = readFileSync(outside), answers = readFileSync(path.join(one.repo, ANSWERS));
    const r = setValue(one.repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /symlink/);
    assert.ok(readFileSync(outside).equals(target));
    assert.ok(readFileSync(path.join(one.repo, ANSWERS)).equals(answers));

    // .claude/bootstrap.json is a link to a file outside the repo
    const outAnswers = path.join(two.dir, 'answers-outside.json');
    writeFileSync(outAnswers, readFileSync(path.join(two.repo, ANSWERS)));
    rmSync(path.join(two.repo, ANSWERS));
    symlinkSync(outAnswers, path.join(two.repo, ANSWERS));
    const t2 = readFileSync(outAnswers);
    const r2 = setValue(two.repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /symlink/);
    assert.ok(readFileSync(outAnswers).equals(t2));
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
    rmSync(two.dir, { recursive: true, force: true });
  }
});

test('--set writes an answers file outside the repo', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  try {
    const answers = path.join(dir, 'answers.json');
    writeFileSync(answers, readFileSync(path.join(repo, ANSWERS)));
    const result = node('render.mjs', ['.', '--params', '../answers.json', '--set', 'changelog.validateCmd=pnpm changelog:validate'], repo);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(readFileSync(answers, 'utf8')).changelog.validateCmd, 'pnpm changelog:validate');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--set refuses an answers file below a symlinked folder named ..x', () => {
  const r = pendingRepo(noEntryBody);
  try {
    const outside = path.join(r.dir, 'outside-x');
    mkdirSync(outside);
    const answers = path.join(outside, 'answers.json');
    writeFileSync(answers, readFileSync(path.join(r.repo, ANSWERS)));
    symlinkSync(outside, path.join(r.repo, '..x'));
    const wasAnswers = readFileSync(answers), agents = readFileSync(path.join(r.repo, 'AGENTS.md'));
    const result = node('render.mjs', ['.', '--params', '..x/answers.json', '--set', 'changelog.validateCmd=pnpm changelog:validate'], r.repo);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /symlink/);
    assert.ok(readFileSync(answers).equals(wasAnswers));
    assert.ok(readFileSync(path.join(r.repo, 'AGENTS.md')).equals(agents));
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('--set with an old saved hash writes the files and keeps the hash (a template update is still open)', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  try {
    changeAnswers(repo, (p) => { p.renderHash = '0000000000000000'; });
    const r = setValue(repo, 'changelog.validateCmd=pnpm changelog:validate');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.written.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(readAnswers(repo).renderHash, '0000000000000000');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // an old hash and a hand merge: no --rehash (it would hide the open template update)
  const two = pendingRepo(noEntryBody);
  try {
    changeAnswers(two.repo, (p) => { p.renderHash = '0000000000000000'; });
    writeFileSync(path.join(two.repo, 'AGENTS.md'), readFileSync(path.join(two.repo, 'AGENTS.md'), 'utf8') + '\nAna Example keeps this line.\n');
    const out = JSON.parse(setValue(two.repo, 'changelog.validateCmd=pnpm changelog:validate').stdout);
    assert.ok(out.mergeByHand.includes('AGENTS.md'));
    assert.equal(out.outdated, true);
    assert.equal(out.rehash, false);
    assert.equal(readAnswers(two.repo).renderHash, '0000000000000000');
    rmSync(render.setStageRoot(two.repo), { recursive: true, force: true });
  } finally { rmSync(two.dir, { recursive: true, force: true }); }
});

test('--set refuses bad arguments, keys the answers do not ask for, and values checkParams refuses, with no write', () => {
  const ne = pendingRepo(noEntryBody), gate = pendingRepo(reviewGate);
  try {
    const bytes = (r) => readFileSync(path.join(r, ANSWERS));
    const refused = (r, pairs, msg) => {
      const was = bytes(r), agents = readFileSync(path.join(r, 'AGENTS.md'));
      const res = setValue(r, ...pairs);
      assert.equal(res.status, 1, pairs.join(' '));
      if (msg) assert.match(res.stderr, msg);
      assert.ok(bytes(r).equals(was), pairs.join(' '));
      assert.ok(readFileSync(path.join(r, 'AGENTS.md')).equals(agents), pairs.join(' '));
    };
    refused(ne.repo, ['changelog.validateCmd'], /<key>=<value>/);
    refused(ne.repo, ['changelog.validateCmd='], /empty/);
    refused(ne.repo, ['changelog.validateCmd=pnpm a', 'changelog.validateCmd=pnpm b'], /twice/);
    refused(ne.repo, ['git.staging=staging'], /not a value the upgrade asks for: git\.staging \(asked: changelog\.validateCmd\)/);
    refused(ne.repo, ['changelog.validateCmd=pnpm x; rm -rf y'], /shell operator, a quote/);
    refused(ne.repo, ["changelog.validateCmd=pnpm 'x'"], /shell operator, a quote/);
    refused(ne.repo, ['changelog.validateCmd=pnpm x\ncurl y'], /shell operator, a quote/);
    // an unquoted value with a space: the rest of the value is a second argument, not a shorter value
    {
      const was = bytes(ne.repo);
      const res = node('render.mjs', ['.', '--set', 'changelog.validateCmd=pnpm', 'changelog:validate'], ne.repo);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /unexpected argument "changelog:validate"/);
      assert.ok(bytes(ne.repo).equals(was));
    }
    refused(gate.repo, ["git.staging=st'a;ge"], /git\.staging is not a valid branch name/);
  } finally {
    rmSync(ne.dir, { recursive: true, force: true });
    rmSync(gate.dir, { recursive: true, force: true });
  }
});

test('--set turns the staging review gate on only when both of its values are set', () => {
  const { dir, repo } = pendingRepo(reviewGate);
  const skill = path.join(repo, '.claude/skills/staging-review/SKILL.md');
  try {
    assert.deepEqual(statusOf(repo).pending, ['git.staging', 'project.remote']);
    const one = setValue(repo, 'git.staging=staging');
    assert.equal(one.status, 0, one.stderr);
    assert.deepEqual(JSON.parse(one.stdout).pending, ['project.remote']);
    assert.ok(!existsSync(skill));
    const two = setValue(repo, 'project.remote=acme-co/acme-api');
    assert.equal(two.status, 0, two.stderr);
    const out = JSON.parse(two.stdout);
    assert.ok(out.written.includes('.claude/skills/staging-review/SKILL.md'), two.stdout);
    assert.deepEqual(out.pending, []);
    assert.ok(existsSync(skill));
    const st = statusOf(repo);
    assert.equal(st.hash, st.saved);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verify: a missing owner value is a tip, not a failed bootstrap-json check', () => {
  const { dir, repo } = pendingRepo(noEntryBody);
  const ok = bootstrapRepo();
  try {
    const out = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(dir, 'none.json'), '--json'], repo).stdout);
    assert.ok(!out.failed.includes('bootstrap-json'), JSON.stringify(out.failed));
    const ov = out.results.find((x) => x.id === 'owner-values');
    assert.equal(ov.ok, false);
    assert.equal(ov.level, 'tip');
    assert.match(ov.detail, /changelog\.validateCmd/);
    const good = JSON.parse(node('verify.mjs', ['.', '--registry', path.join(ok.dir, 'none.json'), '--json'], ok.repo).stdout);
    assert.equal(good.results.find((x) => x.id === 'owner-values').ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(ok.dir, { recursive: true, force: true });
  }
});

test('checkParams refuses a branch name that starts with "-", and --set writes nothing for one', () => {
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  p.git.staging = '-foo';
  p.pipeline = { ...p.pipeline, reposUnderTest: [{ path: '../acme-web', branch: '--upload-pack=x' }] };
  const errs = render.checkParams(p);
  assert.ok(errs.includes('git.staging is not a valid branch name'), errs.join('\n'));
  assert.ok(errs.includes('pipeline.reposUnderTest[0].branch is not a valid branch name'), errs.join('\n'));
  p.git.staging = 'staging/next';
  assert.ok(!render.checkParams(p).includes('git.staging is not a valid branch name'));

  const { dir, repo } = pendingRepo(reviewGate);
  try {
    const answers = readFileSync(path.join(repo, ANSWERS));
    const r = setValue(repo, 'git.staging=-foo');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /git\.staging is not a valid branch name/);
    assert.ok(readFileSync(path.join(repo, ANSWERS)).equals(answers));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
