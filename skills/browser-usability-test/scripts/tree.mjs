// The screen tree of a project: one node per screen, with how to reach it, the case state it needs,
// its working selectors and its last test. A run reads it first and records a passing screen in it.
//   node tree.mjs check <flows/tree.json>        # prints the errors, exit 1 when there are any
//   node tree.mjs show <flows/tree.json> [id]    # prints the tree, or one node
// Node built-ins only. Only a passing run changes reach, needs and selectors (recordRun).

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ID = /^[a-z0-9][a-z0-9-]*$/;
const SECRET_KEY = /pass(word)?|token|secret|api[-_]?key/i;
const RESULTS = ['pass', 'fail'];

/** Returns a list of errors in a tree object. An empty list means the tree is valid. */
export function validateTree(tree) {
  const errors = [];
  if (!tree || typeof tree !== 'object' || Array.isArray(tree)) return ['tree: must be an object'];
  if (tree.version !== 1) errors.push('version: must be 1');
  if (typeof tree.project !== 'string' || !tree.project) errors.push('project: must be a non-empty string');
  if (!tree.nodes || typeof tree.nodes !== 'object' || Array.isArray(tree.nodes)) return [...errors, 'nodes: must be an object'];
  for (const [id, node] of Object.entries(tree.nodes)) {
    const at = `nodes.${id}`;
    if (!ID.test(id)) errors.push(`${at}: the id must be lower-case letters, digits and dashes`);
    if (!node || typeof node !== 'object') { errors.push(`${at}: must be an object`); continue; }
    if (typeof node.route !== 'string' || !node.route.startsWith('/')) errors.push(`${at}.route: must start with /`);
    if (typeof node.title !== 'string' || !node.title) errors.push(`${at}.title: must be a non-empty string`);
    if (!Array.isArray(node.reach) || node.reach.length === 0 || node.reach.some((s) => typeof s !== 'string' || !s))
      errors.push(`${at}.reach: must be a non-empty list of steps`);
    if (node.needs !== null && typeof node.needs !== 'string') errors.push(`${at}.needs: a text or null`);
    if (node.parent !== null && !(typeof node.parent === 'string' && tree.nodes[node.parent]))
      errors.push(`${at}.parent: must be null or the id of another node`);
    if (node.script !== undefined && node.script !== null && typeof node.script !== 'string')
      errors.push(`${at}.script: a path or null`);
    if (!node.selectors || typeof node.selectors !== 'object' || Array.isArray(node.selectors)) {
      errors.push(`${at}.selectors: must be an object`);
    } else {
      for (const [name, locator] of Object.entries(node.selectors)) {
        if (typeof locator !== 'string' || !locator) errors.push(`${at}.selectors.${name}: must be a non-empty text`);
        if (SECRET_KEY.test(name)) errors.push(`${at}.selectors.${name}: a secret name is not allowed`);
      }
    }
    const t = node.lastTested;
    if (!t || typeof t !== 'object') errors.push(`${at}.lastTested: must be an object`);
    else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) errors.push(`${at}.lastTested.date: must be YYYY-MM-DD`);
      if (typeof t.ref !== 'string' || !t.ref) errors.push(`${at}.lastTested.ref: must be a commit or a plan slug`);
      if (!RESULTS.includes(t.result)) errors.push(`${at}.lastTested.result: must be pass or fail`);
    }
  }
  return errors;
}

/**
 * Returns a new tree with one run recorded on a node. A failed run only sets lastTested.result to fail:
 * the reach, needs and selectors of the node stay as they were, so a broken run never overwrites a good path.
 * A new node (passed run, id not yet in the tree) is added with its parent.
 */
export function recordRun(tree, id, run) {
  const next = structuredClone(tree);
  const lastTested = { date: run.date, ref: run.ref, result: run.passed ? 'pass' : 'fail' };
  const old = next.nodes[id];
  if (!old) {
    if (!run.passed) throw new Error(`recordRun: ${id} is new and the run failed; a new screen is recorded only after a pass`);
    next.nodes[id] = {
      route: run.route, title: run.title || id, reach: run.reach, needs: run.needs ?? null,
      selectors: run.selectors || {}, script: run.script ?? null, parent: run.parent ?? null, lastTested,
    };
    return next;
  }
  old.lastTested = lastTested;
  if (run.passed) {
    if (run.reach) old.reach = run.reach;
    if (run.needs !== undefined) old.needs = run.needs;
    if (run.selectors) old.selectors = { ...old.selectors, ...run.selectors };
    if (run.script !== undefined) old.script = run.script;
  }
  return next;
}

function main(argv) {
  const [cmd, file, id] = argv;
  if (!cmd || !file || !['check', 'show'].includes(cmd)) {
    console.error('usage: node tree.mjs check <tree.json> | show <tree.json> [id]');
    return 2;
  }
  const tree = JSON.parse(readFileSync(file, 'utf8'));
  if (cmd === 'check') {
    const errors = validateTree(tree);
    if (errors.length) { for (const e of errors) console.error(e); return 1; }
    console.log(`ok: ${Object.keys(tree.nodes).length} screens`);
    return 0;
  }
  if (id) {
    if (!tree.nodes[id]) { console.error(`no node ${id}`); return 1; }
    console.log(JSON.stringify(tree.nodes[id], null, 2));
    return 0;
  }
  for (const [key, n] of Object.entries(tree.nodes)) console.log(`${key}  ${n.route}  ${n.lastTested.result} ${n.lastTested.date}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
