// The pure rules of the slot shares: the group order, the share of each group, the ready plans, the turn of a free slot,
// the hold time and the texts (docs/plans-dashboard.md, "Slot shares of the groups").
// No imports and no browser global: the server (gate.mjs, share-store.mjs) and the Settings card (shares-card.js) use it.
// A group name can be `constructor` or `__proto__`, so each object with group names as keys has no prototype.
// The group `''` holds the projects with no group.

/** The weights of the first groups of the registry before the first save; each later group starts with 0. */
export const START_WEIGHTS = [6, 2, 2];

/** Tells if `w` is a good weight: a whole number from 0 to 100. */
export const goodWeight = (w) => Number.isInteger(w) && w >= 0 && w <= 100;

/**
 * Gives the groups in their order with their weights: `[{ group, weight }]`. `saved` is the `groups` list of
 * group-shares.json, or null; `projects` are the projects of the registry, and only those with `hasPipeline` count.
 * The saved groups come first, then the other groups in registry order. With no saved list a group gets its start
 * weight, else 0. A saved group with no project is left out. `''` is there only when a project has no group, and it is last.
 * Example: null and projects of `acme`, `beta` → `[{ group: 'acme', weight: 6 }, { group: 'beta', weight: 2 }]`.
 */
export function groupList(saved, projects) {
  const names = new Set((projects || []).filter((p) => p.hasPipeline).map((p) => p.group || ''));
  const list = Array.isArray(saved) ? saved : null;
  const weights = new Map();
  for (const s of list || [])
    if (s && typeof s.group === 'string' && names.has(s.group) && !weights.has(s.group)) weights.set(s.group, goodWeight(s.weight) ? s.weight : 0);
  let i = 0;
  for (const g of names) if (g && !weights.has(g)) weights.set(g, list ? 0 : START_WEIGHTS[i++] ?? 0);
  const out = [...weights].filter(([g]) => g).map(([group, weight]) => ({ group, weight }));
  if (names.has('')) out.push({ group: '', weight: weights.get('') ?? 0 });
  return out;
}

/**
 * Divides `maxRuns` slots by the weights of `groups` with the largest-remainder method: `{ <group>: slots }`.
 * A tie goes to the earlier group. The slots add up to `maxRuns`, or are all 0 when all weights are 0.
 * Example: weights 6, 2, 2 and 5 slots → 3, 1, 1.
 */
export function shareSlots(groups, maxRuns) {
  const slots = Object.create(null);
  const sum = groups.reduce((n, g) => n + g.weight, 0);
  for (const g of groups) slots[g.group] = sum ? Math.floor(maxRuns * g.weight / sum) : 0;
  if (!sum) return slots;
  let left = maxRuns - groups.reduce((n, g) => n + slots[g.group], 0);
  // whole numbers, so two equal remainders are a real tie
  const byRest = groups.map((g, i) => ({ g, i, rest: (maxRuns * g.weight) % sum })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { g } of byRest) if (left > 0) { slots[g.group] += 1; left -= 1; }
  return slots;
}

/**
 * Tells if the plan of one row of listPlans() can start or resume now, as far as its row shows it. `paused` is the set
 * of plan keys that ⏸ Pause all stopped, `due` the set of plan keys with a due auto-resume, `originHeld` the set of plan
 * keys that the watcher does not start because of their origin copy (a question for the PO, or git cannot read it).
 * A run that Pause all stopped counts also when its plan is in done/; a due auto-resume does not.
 */
export function rowReady(row, { paused, due, originHeld }) {
  const state = row.launch?.state;
  if (row.live || row.hold || row.chatting || row.chatWaits || state === 'starting') return false;
  if (paused.has(row.key) && row.worktree) return true;
  if (row.archived || row.master) return false;
  if (due.has(row.key) && row.worktree) return true;
  if (state === 'queued') return !row.launch.held;
  if (state === 'failed' || row.run || row.worktree || originHeld.has(row.key)) return false;
  if (row.go && !row.go.held && !row.sprintMergeWait) return true;
  return !!row.waits?.length && row.waits.every((w) => w.met) && !['parked', 'proposed'].includes(row.status)
    && !row.autoStarted && !row.sprintPaused && !row.sprintUnconfirmed && !row.sprintBaseHold && !row.sprintMergeWait && !row.pushWait;
}

/**
 * Gives the group that gets the next free slot, or null when no group is ready. `share` is
 * `{ groups, slots, running, ready, skip }`; the groups in `skip` get no turn.
 * The first ready group below its share wins; when there is none, the first ready group (lending).
 * The group with no name is `''`, so compare the result with `=== null`.
 */
export function shareTurn(share, skip = share.skip || []) {
  const ready = share.groups.map((g) => g.group).filter((g) => share.ready[g]?.length && !skip.includes(g));
  return ready.find((g) => (share.running[g] || 0) < share.slots[g]) ?? ready[0] ?? null;
}

/**
 * Tells why a plan of `group` must not start now: null when it can start, else `{ group, used, slots, lent }` of the
 * group that goes first. A group that asks counts as ready and is never skipped. An unknown group gives null.
 * `lent` is true when no ready group is below its share, so only the group order decided.
 */
export function shareBlock(share, group) {
  if (!share.groups.some((g) => g.group === group)) return null;
  const ready = Object.assign(Object.create(null), share.ready);
  if (!ready[group]?.length) ready[group] = [group];
  const turn = shareTurn({ ...share, ready }, (share.skip || []).filter((g) => g !== group));
  if (turn === null || turn === group) return null;
  const used = share.running[turn] || 0, slots = share.slots[turn];
  return { group: turn, used, slots, lent: used >= slots };
}

/** Gives the text of a `shareBlock()` result. Example: `waits for beta: 0 of its 2 slots are in use (slot shares)`. */
export function shareText(block) {
  const name = block.group || 'projects with no group';
  return block.lent ? `waits for ${name}: it is before this group in the group order (slot shares)`
    : `waits for ${name}: ${block.used} of its ${block.slots} slots are in use (slot shares)`;
}

/**
 * Keeps the time that each group has its turn with no start, so a group whose plans look ready but do not start holds
 * the others for `holdMs` only. `holds` is a Map of group → `{ since, ready, running }` (or null at the first check),
 * where `ready` is the sorted ready keys as one string. Gives the new `{ holds, skip }`; `skip` are the groups that
 * had their time. A start or a changed ready list drops the record of a group. A closed gate starts the time again,
 * but keeps a record that is old already.
 */
export function nextHolds(holds, share, { open, now, holdMs }) {
  const next = new Map();
  const readyText = (g) => [...(share.ready[g] || [])].sort().join('\n');
  const old = (rec) => now - rec.since >= holdMs;
  for (const [g, rec] of holds || []) {
    const running = share.running[g] || 0;
    if (rec.ready !== readyText(g) || running > rec.running) continue;
    next.set(g, { ...rec, running });
  }
  const turns = [];
  if (open) {
    for (let g = shareTurn(share, turns); g !== null; g = shareTurn(share, turns)) {
      if (!next.has(g)) next.set(g, { since: now, ready: readyText(g), running: share.running[g] || 0 });
      turns.push(g);
      if (!old(next.get(g))) break;
    }
  }
  for (const [g, rec] of next) if (!old(rec) && !turns.includes(g)) next.delete(g);
  return { holds: next, skip: [...next].filter(([, rec]) => old(rec)).map(([g]) => g) };
}
