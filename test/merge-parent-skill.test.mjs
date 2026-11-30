// Text checks of skills/merge-parent/SKILL.md: the version rule (the same cases and examples as
// the watcher's PR update, targetVersion() of hands-off plan 4), the pass order of Step 3, and the
// changelog and PR-state checks before every push. The skill is text, so these checks guard it.
//   node --test test/merge-parent-skill.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const TEXT = readFileSync(new URL('../skills/merge-parent/SKILL.md', import.meta.url), 'utf8');

/** The text from the heading that starts with `start` up to the next `## ` heading. */
function section(start) {
  const from = TEXT.indexOf(`\n## ${start}`);
  assert.ok(from >= 0, `heading "## ${start}" exists`);
  const next = TEXT.indexOf('\n## ', from + 1);
  return TEXT.slice(from, next < 0 ? undefined : next);
}

test('Step 2 merges with --no-commit, so the version edit is part of the merge commit', () => {
  assert.match(section('Step 2: fetch and merge'), /git merge --no-ff --no-commit origin\/<parent>/);
  assert.doesNotMatch(TEXT, /--no-edit origin\/<parent>/, 'the old merge command that commits at once is gone');
});

test('allowed-tools lets the changelog check run without a permission prompt', () => {
  const front = TEXT.split('\n---\n')[0];
  assert.match(front, /^allowed-tools:.*Bash\(node \.claude\/scripts\/changelog-validate\.mjs\*\)/m);
});

test('Step 1 reads the PR labels (for --skip-required)', () => {
  assert.match(section('Step 1'), /gh pr view --json number,baseRefName,headRefName,url,labels/);
});

test('the text has the three examples of plan 4', () => {
  const step3a = section('Step 3a');
  for (const [base, branch, parent, result] of [
    ['1.4.0', '1.5.0', '1.5.0', '1.6.0'],
    ['1.5.0', '1.6.0', '1.6.0', '1.7.0'],
    ['1.4.0', '1.4.1', '1.5.0', '1.5.1'],
  ]) {
    const line = new RegExp(`\`${base}\` / \`${branch}\` / \`${parent}\` → \`${result}\``.replace(/\./g, '\\.'));
    assert.match(step3a, line, `${base}/${branch}/${parent} → ${result}`);
  }
});

test('the text names VERSION_FILE, the lock fields and --skip-required (only with the no-changelog label)', () => {
  assert.match(TEXT, /VERSION_FILE/);
  assert.match(TEXT, /packages\[""\]/);
  assert.match(section('Step 5'), /Add `--skip-required` only when the PR has the `no-changelog` label/);
});

test('Step 3a lists the cases in plan 4\'s order: stop, stop, keep, stop, stop, step', () => {
  const step3a = section('Step 3a');
  const cases = [...step3a.matchAll(/^ {3}\d\. (Stop|Keep|Step):/gm)].map((m) => m[1]);
  assert.deepEqual(cases, ['Stop', 'Stop', 'Keep', 'Stop', 'Stop', 'Step']);
  assert.match(step3a, /`1\.4\.0` \/ `1\.3\.0` \/ `1\.4\.0` → keep by case 3/, 'the order example: a keep before the "lowered" stop');
});

test('a Step 3a stop leaves the merge uncommitted, and a keep never invents, adds or deletes a value', () => {
  const step3a = section('Step 3a');
  assert.match(step3a, /\*\*Stop: a report, not a question\.\*\* Leave the merge uncommitted/);
  assert.match(step3a, /never invent a value/);
  assert.match(step3a, /never add or delete a field/);
  assert.match(step3a, /When it is none[^\n]*write nothing/);
});

test('a "Step 2a" heading comes before "Step 3", and Step 3 runs the lockfile pass after the other files', () => {
  const step2a = TEXT.indexOf('\n## Step 2a');
  const step3 = TEXT.indexOf('\n## Step 3:');
  assert.ok(step2a > 0 && step3 > step2a, 'Step 2a before Step 3');
  const s3 = section('Step 3:');
  const others = s3.indexOf('**Pass 1: every conflict file except the lockfiles.**');
  const locks = s3.indexOf('**Pass 2: the lockfiles**');
  const version = s3.indexOf('**Pass 3: Step 3a**');
  const markers = s3.indexOf('**Pass 4: the marker check.**');
  assert.ok(others > 0 && locks > others && version > locks && markers > version, 'pass 1, 2, 3, 4 in this order');
});

test('in Step 5 the PR-state check and the changelog check come before the first git push', () => {
  const s5 = section('Step 5');
  const push = s5.search(/`git push`/);
  assert.ok(push > 0, 'Step 5 has a git push');
  const changelog = s5.indexOf('node .claude/scripts/changelog-validate.mjs --base origin/<parent>');
  const state = s5.indexOf('gh pr view --json state');
  assert.ok(changelog > 0 && changelog < push, 'changelog check before the push');
  assert.ok(state > 0 && state < push, 'PR state check before the push');
  assert.match(s5, /\bMERGED\b/);
  assert.match(s5, /\bCLOSED\b/);
});

test('the "Already up to date" path goes to Step 5 item 2, so the PR-state check also runs before its push', () => {
  assert.match(section('Step 2: fetch and merge'), /Already up to date with <parent>" and skip to Step 5 item 2\b/);
});

test('the lock file is the root package-lock.json, also for a version file in a folder (packages["<dir>"])', () => {
  const step2a = section('Step 2a');
  assert.match(step2a, /The lock file is `package-lock\.json` at the repo root/);
  assert.match(step2a, /`packages\["<dir>"\]\.version` for `<dir>\/package\.json`/);
});

test('the changelog check blocks the push when it did not run, and an earlier step-case merge is not pushed on a rerun', () => {
  const s5 = section('Step 5');
  assert.match(s5, /prints neither `PASS` nor an `x` line[^\n]*do not push/);
  assert.match(s5, /git log --merges --format=%H HEAD --not --remotes=origin/);
  assert.match(s5, /A step case: do not push, the version of that merge is still wrong/);
  assert.match(s5, /Read every `x` line[^\n]*also next to a missing-entry line/);
});

test('Step 3a never asks the owner', () => {
  const step3a = section('Step 3a');
  assert.match(step3a, /\bNever ask the owner\b/);
  const questions = step3a.split('\n').filter((l) => /\?\s*$/.test(l));
  assert.deepEqual(questions, [], 'no line of Step 3a ends with a question mark');
  assert.doesNotMatch(step3a, /\bask (the )?(user|owner) (which|what|whether)\b/i);
});
