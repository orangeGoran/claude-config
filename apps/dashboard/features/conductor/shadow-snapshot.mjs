// The files that the shadow conductor reads (docs/plans-dashboard.md, "The shadow conductor"): a copy of the group's
// state from the moment that the conductor got the record, in `groups/<group>/shadow-view/`. The real conductor writes
// the live files while the shadow works, so a shadow that reads them sees the answer of the real one.
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { MERGE_ORDER_FILE, readMergeOrder } from './merge-order.mjs';

/** The folder of the copy, in the folder of a group. */
export const SHADOW_VIEW = 'shadow-view';
/** The files of the group folder that the copy holds; the sprint files (`sprints/*.md`) come too. */
const COPIED = /^(ledger\.md|owner-ask\.json|sprint-[a-z]+\.json)$/;

const readOr = (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };
const names = (dir) => { try { return readdirSync(dir); } catch { return []; } };

/**
 * Gives the snapshot text of the saved merge order of the group folder `dir` (dash merge-order, MERGE_ORDER_FILE): the
 * PRs in order, or 'none'. dash ledger does not print it, so the shadow would not see it and would propose it again.
 */
export function mergeOrderText(dir) {
  const order = readMergeOrder(readOr(path.join(dir, MERGE_ORDER_FILE)) || '');
  return 'Merge order saved with dash merge-order (first one first): ' + (order.length ? order.map((x) => x.project + '#' + x.pr).join(', ') : 'none') + '\n';
}

/**
 * Gives the lead replies file text of the lead chats `leads` (`[{ project, slot, reply }]`, `reply` the lastReply of the
 * chat file or null), in the form of dash lead: a head line, the reply line and the full text, a blank line between two.
 */
export function leadsText(leads) {
  return leads.map(({ project, slot, reply: r }) => [slot + ' ' + project + ':',
    ...(r ? ['last reply ' + (r.at || '?') + ' (' + (r.ok ? 'done' : 'failed: ' + (r.subtype || '?')) + '):', String(r.text || '')] : ['(no reply yet)'])].join('\n')).join('\n\n') + '\n';
}

/**
 * Takes the snapshot of `group` (its folder `dir`) now: it reads the files at once and starts the two dash read
 * commands with `dashOut(args)`. `leads` are the lead chats that the record names. Gives a promise of
 * `{ <file name>: text }` for writeSnapshot().
 */
export async function takeSnapshot({ dir, group, dashOut, leads = [] }) {
  const files = {};
  for (const n of names(dir)) if (COPIED.test(n)) files[n] = readOr(path.join(dir, n));
  for (const n of names(path.join(dir, 'sprints'))) if (n.endsWith('.md')) files['sprints/' + n] = readOr(path.join(dir, 'sprints', n));
  if (leads.length) files['leads.txt'] = leadsText(leads);
  const order = mergeOrderText(dir);
  const [ledger, events] = await Promise.all([dashOut(['ledger', group]), dashOut(['events', group, '--limit', '40'])]);
  return { ...files, 'ledger.txt': ledger + '\n' + order, 'events.txt': events };
}

/** Writes the snapshot `files` into the folder `view` in place of the last one; a file that the group no longer has goes away. */
export function writeSnapshot(view, files) {
  mkdirSync(path.join(view, 'sprints'), { recursive: true });
  for (const n of [...names(view), ...names(path.join(view, 'sprints')).map((x) => 'sprints/' + x)])
    if ((COPIED.test(n) || n === 'leads.txt' || n.startsWith('sprints/')) && files[n] == null) rmSync(path.join(view, n), { force: true });
  for (const [n, text] of Object.entries(files)) if (text != null) writeFileSync(path.join(view, n), text);
}

/**
 * Tells if the shell command `cmd` of a shadow run reads the dashboard's live files (`central`, the pipeline-dashboard
 * folder, outside the copy `view`), a parent folder of the copy, or a Claude session file: such a run can see what the
 * real conductor did, so its record is not judged.
 */
export function readsLive(cmd, { central, view }) {
  const s = String(cmd || '').split(view).join('');
  return s.includes(central) || /pipeline-dashboard|\.claude\/projects/.test(s) || /(^|[\s'"=])\.\.(\/|[\s'"]|$)/.test(s);
}
