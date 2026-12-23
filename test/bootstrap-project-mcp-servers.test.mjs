// Tests for skills/bootstrap-project: the MCP settings of a project (rules.enabledMcpServers, disabledMcpServers and
// enableAllMcpServers in the answers; enabledMcpjsonServers, disabledMcpjsonServers and enableAllProjectMcpServers in
// .claude/settings.json). A render never drops a key: a missing field takes the value of the repo.
// Made-up repos (acme-api) and server names (playwright, acme-docs) under os.tmpdir().
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLE, node, bootstrapRepo, render } from './bootstrap-project-helpers.mjs';

const ANSWERS = '.claude/bootstrap.json';
const SETTINGS = '.claude/settings.json';
// the temp folders of the tests, removed at the end
const TMP = [];
after(() => { for (const d of TMP) rmSync(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = mkdtempSync(path.join(os.tmpdir(), prefix)); TMP.push(d); return d; };
const repoOf = (edit) => { const c = bootstrapRepo(edit); TMP.push(c.dir); return c; };

const readJson = (repo, f) => JSON.parse(readFileSync(path.join(repo, f), 'utf8'));
const writeJson = (repo, f, obj) => writeFileSync(path.join(repo, f), JSON.stringify(obj, null, 2) + '\n');
const withMcp = (list) => (p) => { p.rules.enabledMcpServers = list; return p; };
// removes the field from the repo's bootstrap.json (the state of a project set up before the field existed)
const dropField = (repo) => {
  const a = readJson(repo, ANSWERS);
  delete a.rules.enabledMcpServers;
  writeJson(repo, ANSWERS, a);
};
// sets the enabledMcpjsonServers value of the repo's settings.json (undefined removes the key)
const setRepoList = (repo, value) => {
  const s = readJson(repo, SETTINGS);
  if (value === undefined) delete s.enabledMcpjsonServers;
  else s.enabledMcpjsonServers = value;
  writeJson(repo, SETTINGS, s);
};
// sets keys of the repo's settings.json
const setRepoKeys = (repo, keys) => writeJson(repo, SETTINGS, { ...readJson(repo, SETTINGS), ...keys });
// runs render.mjs --upgrade --json into a new stage: the parsed output and the stage settings.json
const upgrade = (c) => {
  const stage = path.join(c.dir, `stage-up-${Math.random().toString(36).slice(2)}`);
  const r = node('render.mjs', ['.', '--upgrade', '--json', '--stage', stage], c.repo);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  return { out, settings: readJson(stage, SETTINGS), row: out.files.find((f) => f.path === SETTINGS) };
};

test('the answers field renders the enabledMcpjsonServers key', () => {
  const { repo } = repoOf(withMcp(['playwright', 'acme-docs']));
  assert.deepEqual(readJson(repo, SETTINGS).enabledMcpjsonServers, ['playwright', 'acme-docs']);
});

test('a missing or empty field renders no key (the settings.json of other projects does not change)', () => {
  for (const edit of [undefined, withMcp([])]) {
    const { repo } = repoOf(edit);
    assert.ok(!Object.hasOwn(readJson(repo, SETTINGS), 'enabledMcpjsonServers'), String(edit));
    // the @@IF block leaves no trace: no empty line and no marker where the key would be
    const text = readFileSync(path.join(repo, SETTINGS), 'utf8');
    assert.ok(!/\n[ \t]*\n/.test(text), 'no empty line');
    assert.ok(!text.includes('@@'), 'no marker');
  }
});

test('--set saves the repo list into the missing field', () => {
  const c = repoOf(withMcp(['playwright']));
  dropField(c.repo);
  // an owner value that the upgrade asks for, so --set has a value to write (as in bootstrap-project-owner-values.test.mjs)
  const a = readJson(c.repo, ANSWERS);
  a.changelog.noEntry = 'body';
  delete a.changelog.validateCmd;
  writeJson(c.repo, ANSWERS, a);
  const r = node('render.mjs', ['.', '--set', 'changelog.validateCmd=node --version'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
});

test('adopt keeps the repo list: the stage has it, the repo file keeps it, --apply saves the field', () => {
  const dir = tmpDir('mcp-adopt-');
  const repo = path.join(dir, 'acme-api');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'acme-api', private: true, scripts: { test: 'node --test' } }));
  writeJson(repo, SETTINGS, { permissions: { allow: [] }, enabledMcpjsonServers: ['playwright'] });
  const example = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  assert.equal(example.rules.enabledMcpServers, undefined, 'the example has no field');
  assert.ok(example.firstPlanTs, 'the example has firstPlanTs, so only the --apply write runs');
  writeJson(repo, ANSWERS, example);
  const stage = path.join(dir, 'stage');
  const r = node('render.mjs', ['.', '--stage', stage, '--apply', 'new'], repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(stage, SETTINGS).enabledMcpjsonServers, ['playwright']);
  assert.deepEqual(readJson(repo, SETTINGS).enabledMcpjsonServers, ['playwright']);
  assert.deepEqual(readJson(repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
});

test('--rehash saves the repo list into the missing field', () => {
  const c = repoOf(withMcp(['playwright']));
  dropField(c.repo);
  const r = node('render.mjs', ['.', '--rehash'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
});

test('a repo value that is not a list stops the render', () => {
  const c = repoOf();
  for (const value of ['playwright', null, { playwright: true }]) {
    setRepoList(c.repo, value);
    const r = node('render.mjs', ['.', '--upgrade'], c.repo);
    assert.equal(r.status, 1, JSON.stringify(value));
    assert.match(r.stderr, /enabledMcpjsonServers must be a list/, JSON.stringify(value));
  }
});

test('upgrade keeps the repo list when the field is missing (the bug)', () => {
  const c = repoOf(withMcp(['playwright']));
  dropField(c.repo);
  const { settings, row } = upgrade(c);
  assert.deepEqual(settings.enabledMcpjsonServers, ['playwright']);
  assert.equal(row.status, 'same');
});

test('--upgrade --apply of settings.json saves the field and keeps the repo list', () => {
  const c = repoOf(withMcp(['playwright']));
  dropField(c.repo);
  const r = node('render.mjs', ['.', '--upgrade', '--stage', path.join(c.dir, 'stage-apply'), '--apply', SETTINGS], c.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
  assert.deepEqual(readJson(c.repo, SETTINGS).enabledMcpjsonServers, ['playwright']);
});

test('the answers win over the repo list (the fallback runs only for a missing field)', () => {
  const c = repoOf(withMcp(['acme-docs']));
  setRepoList(c.repo, ['playwright']);
  assert.deepEqual(upgrade(c).settings.enabledMcpjsonServers, ['acme-docs']);
});

test('--status gives the same hash for the repo list as for the same list in the field', () => {
  const c = repoOf(withMcp(['playwright']));
  const status = () => {
    const r = node('render.mjs', ['.', '--status'], c.repo);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).hash;
  };
  const withField = status();
  dropField(c.repo);
  assert.equal(status(), withField);
  // the list is part of the hash: no list gives another hash
  setRepoList(c.repo, undefined);
  assert.notEqual(status(), withField);
});

test('a bad server name in the repo list stops the render and names settings.json and the field', () => {
  const c = repoOf();
  for (const value of [['bad name'], ['playwright', 1]]) {
    setRepoList(c.repo, value);
    const r = node('render.mjs', ['.', '--upgrade'], c.repo);
    assert.equal(r.status, 1, JSON.stringify(value));
    assert.match(r.stderr, /^render: \.claude\/settings\.json: enabledMcpjsonServers has a name that is not an MCP server name/m);
    assert.match(r.stderr, /rules\.enabledMcpServers/);
    // the name came from settings.json, not from the answers file
    assert.ok(!r.stderr.includes('the answers file has problems'), r.stderr);
  }
});

test('a bad server name in the answers field names the answers file', () => {
  const c = repoOf();
  const a = readJson(c.repo, ANSWERS);
  a.rules.enabledMcpServers = ['bad name'];
  writeJson(c.repo, ANSWERS, a);
  const r = node('render.mjs', ['.', '--upgrade'], c.repo);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the answers file has problems/);
  assert.match(r.stderr, /rules\.enabledMcpServers must be a list/);
});

test('checkParams: the field must be a list of server names', () => {
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  for (const ok of [undefined, [], ['playwright', 'acme-docs', 'a.b_c-1'], ['x'.repeat(64)]]) {
    p.rules.enabledMcpServers = ok;
    assert.deepEqual(render.checkParams(p).filter((e) => e.includes('enabledMcpServers')), [], JSON.stringify(ok));
  }
  for (const bad of ['playwright', null, [1], ['bad name'], ['x'.repeat(65)], ['']]) {
    p.rules.enabledMcpServers = bad;
    assert.ok(render.checkParams(p).some((e) => e.startsWith('rules.enabledMcpServers must be a list')), JSON.stringify(bad));
  }
});

test('a broken settings.json stops the render and shows no file text', () => {
  const c = repoOf();
  writeFileSync(path.join(c.repo, SETTINGS), '{ "token": "sk-test-0000", not json');
  const r = node('render.mjs', ['.', '--upgrade'], c.repo);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot read \.claude\/settings\.json: it is not valid JSON/);
  assert.ok(!r.stderr.includes('sk-test-0000'), r.stderr);
});

test('a settings.json whose top level is not an object stops the render', () => {
  const c = repoOf();
  for (const text of ['null', '[]']) {
    writeFileSync(path.join(c.repo, SETTINGS), text);
    const r = node('render.mjs', ['.', '--upgrade'], c.repo);
    assert.equal(r.status, 1, text);
    assert.match(r.stderr, /cannot read \.claude\/settings\.json: it is not a JSON object/, text);
  }
});

test('mcpSettingsFromRepo: no file, no key, each key, a value of the wrong kind', () => {
  const repo = tmpDir('mcp-read-');
  assert.deepEqual(render.mcpSettingsFromRepo(repo), {});
  mkdirSync(path.join(repo, '.claude'));
  writeJson(repo, SETTINGS, { permissions: {} });
  assert.deepEqual(render.mcpSettingsFromRepo(repo), {});
  const cases = [
    ['enabledMcpServers', 'enabledMcpjsonServers', ['playwright', 'acme-docs'], 'playwright', 'a list of server names'],
    ['disabledMcpServers', 'disabledMcpjsonServers', ['acme-docs'], { playwright: true }, 'a list of server names'],
    ['enableAllMcpServers', 'enableAllProjectMcpServers', false, 'yes', 'true or false'],
  ];
  for (const [field, key, good, bad, kind] of cases) {
    writeJson(repo, SETTINGS, { [key]: good });
    assert.deepEqual(render.mcpSettingsFromRepo(repo), { [field]: good });
    writeJson(repo, SETTINGS, { [key]: bad });
    assert.throws(() => render.mcpSettingsFromRepo(repo), { message: `.claude/settings.json: ${key} must be ${kind}` });
    // a key whose field is answered is not checked
    assert.deepEqual(render.mcpSettingsFromRepo(repo, { [field]: good }), {});
  }
});

test('mcpSettingsFromRepo: with all three fields it does not read the file', () => {
  const repo = tmpDir('mcp-all-');
  mkdirSync(path.join(repo, '.claude'));
  writeFileSync(path.join(repo, SETTINGS), 'not json');
  assert.deepEqual(render.mcpSettingsFromRepo(repo, { enabledMcpServers: [], disabledMcpServers: [], enableAllMcpServers: false }), {});
  assert.throws(() => render.mcpSettingsFromRepo(repo, { enabledMcpServers: [], disabledMcpServers: [] }), /it is not valid JSON/);
});

test('mcpSettingsFromRepo: a file it cannot read throws with the error code only',
  { skip: process.getuid?.() === 0 ? 'root reads a file with mode 000' : false }, () => {
    const repo = tmpDir('mcp-perm-');
    mkdirSync(path.join(repo, '.claude'));
    const file = path.join(repo, SETTINGS);
    writeJson(repo, SETTINGS, { enabledMcpjsonServers: ['playwright'] });
    chmodSync(file, 0o000);
    try {
      assert.throws(() => render.mcpSettingsFromRepo(repo), /^Error: cannot read \.claude\/settings\.json: EACCES$/);
    } finally { chmodSync(file, 0o644); }
  });

test('duplicate names are kept as they are', () => {
  const c = repoOf();
  setRepoList(c.repo, ['playwright', 'playwright']);
  assert.deepEqual(upgrade(c).settings.enabledMcpjsonServers, ['playwright', 'playwright']);
  const r = node('render.mjs', ['.', '--rehash'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright', 'playwright']);
});

test('an empty repo list is "answered: none": --rehash saves [] and the render has no key', () => {
  const c = repoOf();
  setRepoList(c.repo, []);
  const r = node('render.mjs', ['.', '--rehash'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, []);
  assert.ok(!Object.hasOwn(upgrade(c).settings, 'enabledMcpjsonServers'));
});

test('the suggest modes save the field: --take and --decline', () => {
  const c = repoOf();
  // a jest repo with 3 test files, so stack.commands.test and testScoped are gaps with a suggestion
  writeFileSync(path.join(c.repo, 'package.json'), JSON.stringify({ name: 'acme-api', scripts: { test: 'jest' } }));
  writeFileSync(path.join(c.repo, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  mkdirSync(path.join(c.repo, 'src'));
  for (const f of ['a1', 'a2', 'a3']) writeFileSync(path.join(c.repo, 'src', `${f}.test.ts`), '');
  const a = readJson(c.repo, ANSWERS);
  a.stack.commands.test = 'pnpm test';
  a.stack.commands.testScoped = 'pnpm exec jest <file>';
  writeJson(c.repo, ANSWERS, a);
  setRepoList(c.repo, ['playwright']);
  const take = node('render.mjs', ['.', '--take', 'stack.commands.test,stack.commands.testScoped'], c.repo);
  assert.equal(take.status, 0, take.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
  dropField(c.repo);
  const decline = node('render.mjs', ['.', '--decline', 'pipeline.shards.full'], c.repo);
  assert.equal(decline.status, 0, decline.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
  // a decline of a key that is declined already changes no key, and still saves the field
  dropField(c.repo);
  const again = node('render.mjs', ['.', '--decline', 'pipeline.shards.full'], c.repo);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(readJson(c.repo, ANSWERS).rules.enabledMcpServers, ['playwright']);
});

test('upgrade keeps disabledMcpjsonServers and enableAllProjectMcpServers, true and false (the bug of #371)', () => {
  for (const all of [true, false]) {
    const c = repoOf();
    setRepoKeys(c.repo, { disabledMcpjsonServers: ['acme-docs'], enableAllProjectMcpServers: all });
    const first = upgrade(c);
    assert.deepEqual(first.settings.disabledMcpjsonServers, ['acme-docs']);
    assert.equal(first.settings.enableAllProjectMcpServers, all);
    // the first apply writes the keys at the place of the template and saves the fields
    const r = node('render.mjs', ['.', '--upgrade', '--stage', path.join(c.dir, 'stage-apply'), '--apply', SETTINGS], c.repo);
    assert.equal(r.status, 0, r.stderr);
    const { rules } = readJson(c.repo, ANSWERS);
    assert.deepEqual(rules.disabledMcpServers, ['acme-docs']);
    assert.equal(rules.enableAllMcpServers, all);
    assert.ok(!Object.hasOwn(rules, 'enabledMcpServers'), 'a key that the repo does not have gives no field');
    const next = upgrade(c);
    assert.equal(next.row.status, 'same');
    assert.equal(readJson(c.repo, SETTINGS).enableAllProjectMcpServers, all);
  }
});

test('answers with only rules.enabledMcpServers still take the other two keys from the repo', () => {
  const c = repoOf(withMcp(['playwright']));
  setRepoKeys(c.repo, { disabledMcpjsonServers: ['acme-docs'], enableAllProjectMcpServers: true });
  const { settings } = upgrade(c);
  assert.deepEqual(settings.enabledMcpjsonServers, ['playwright']);
  assert.deepEqual(settings.disabledMcpjsonServers, ['acme-docs']);
  assert.equal(settings.enableAllProjectMcpServers, true);
});

test('--rehash saves the two fields; an empty disabled list is saved as [] and renders no key', () => {
  const c = repoOf();
  setRepoKeys(c.repo, { disabledMcpjsonServers: [], enableAllProjectMcpServers: true });
  const r = node('render.mjs', ['.', '--rehash'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  const { rules } = readJson(c.repo, ANSWERS);
  assert.deepEqual(rules.disabledMcpServers, []);
  assert.equal(rules.enableAllMcpServers, true);
  const { settings } = upgrade(c);
  assert.ok(!Object.hasOwn(settings, 'disabledMcpjsonServers'));
  assert.equal(settings.enableAllProjectMcpServers, true);
});

test('the answers win over the two repo keys', () => {
  const c = repoOf((p) => { p.rules.enableAllMcpServers = false; p.rules.disabledMcpServers = ['playwright']; return p; });
  setRepoKeys(c.repo, { disabledMcpjsonServers: ['acme-docs'], enableAllProjectMcpServers: true });
  const { settings } = upgrade(c);
  assert.equal(settings.enableAllProjectMcpServers, false);
  assert.deepEqual(settings.disabledMcpjsonServers, ['playwright']);
});

test('a repo with none of the keys renders none of them', () => {
  const { repo } = repoOf();
  const text = readFileSync(path.join(repo, SETTINGS), 'utf8');
  for (const key of ['enabledMcpjsonServers', 'disabledMcpjsonServers', 'enableAllProjectMcpServers']) assert.ok(!text.includes(key), key);
  assert.ok(!/\n[ \t]*\n/.test(text), 'no empty line');
  assert.ok(!text.includes('@@'), 'no marker');
});

test('a bad value of the two repo keys stops the render and names the key', () => {
  const cases = [
    [{ enableAllProjectMcpServers: 'yes' }, /enableAllProjectMcpServers must be true or false/],
    [{ disabledMcpjsonServers: 'playwright' }, /disabledMcpjsonServers must be a list/],
    [{ disabledMcpjsonServers: ['bad name'] }, /disabledMcpjsonServers has a name that is not an MCP server name.*rules\.disabledMcpServers/],
  ];
  for (const [keys, message] of cases) {
    const c = repoOf();
    setRepoKeys(c.repo, keys);
    const r = node('render.mjs', ['.', '--upgrade'], c.repo);
    assert.equal(r.status, 1, JSON.stringify(keys));
    assert.match(r.stderr, message);
    assert.ok(!r.stderr.includes('the answers file has problems'), r.stderr);
  }
});

test('checkParams: rules.disabledMcpServers is a list of names, rules.enableAllMcpServers a boolean', () => {
  const errors = (field, value) => {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.rules[field] = value;
    return render.checkParams(p).filter((e) => e.startsWith(`rules.${field} `));
  };
  for (const ok of [undefined, [], ['playwright', 'a.b_c-1']]) assert.deepEqual(errors('disabledMcpServers', ok), [], JSON.stringify(ok));
  for (const bad of ['playwright', null, [1], ['bad name'], ['x'.repeat(65)], ['']]) {
    assert.match(errors('disabledMcpServers', bad).join(), /must be a list of MCP server names/, JSON.stringify(bad));
  }
  for (const ok of [undefined, true, false]) assert.deepEqual(errors('enableAllMcpServers', ok), [], String(ok));
  for (const bad of ['true', 1, null]) assert.deepEqual(errors('enableAllMcpServers', bad), ['rules.enableAllMcpServers must be true or false']);
});

test('a matching hash keeps the list with no write (the known limit): nothing is dropped', () => {
  const c = repoOf(withMcp(['playwright']));
  assert.equal(node('render.mjs', ['.', '--rehash'], c.repo).status, 0);
  dropField(c.repo);
  const r = node('render.mjs', ['.', '--status'], c.repo);
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.hash, s.saved);
  const { settings, row } = upgrade(c);
  assert.equal(row.status, 'same');
  assert.deepEqual(settings.enabledMcpjsonServers, ['playwright']);
});
