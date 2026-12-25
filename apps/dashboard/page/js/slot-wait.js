// The plans that are ready to run but wait for a run slot: the run-strip group "🚦 Ready, waiting for a run slot"
// and its reason text (docs/plans-dashboard.md, "Launch queue"). Pure: page/js/main.js imports it, test/slot-wait.test.mjs tests it.

// all `Waits for:` lines of the plan are met (a non-empty list)
const waitsMet = (p) => Array.isArray(p.waits) && p.waits.length > 0 && p.waits.every((w) => w.met);
const inLine = (p) => !!p.launch && p.launch.state === 'queued';
const goWaits = (p) => !!p.go && !p.launch && !p.run;
const chatBusy = (p) => !!(p.chatting || p.chatWaits);
// a plan that waits for a plan before it in the owner's start order says so first
const orderWhy = (p) => p.startAfter ? 'waits for ' + String(p.startAfter).split('/').pop().replace(/\.md$/, '') + ' (start order)' : '';
const lastCheck = (p) => p.slotWhy ? 'last check: ' + p.slotWhy : '';
// a plan whose group waits for another group (the slot shares) names that group
const shareWhy = (p) => p.shareWait || '';
const waitWhy = (p) => [lastCheck(p), shareWhy(p)].filter(Boolean).join('; ');

/**
 * Tells if a plan row belongs in the group "🚦 Ready, waiting for a run slot".
 * False for a plan that is archived, live, starting, failed to start, or of a project with no pipeline.
 * Else true for a held plan with no run and no worktree, a plan in the launch line, a conductor go plan
 * that has not started, and a plan whose `Waits for:` lines are all met, that has not started, and that is not proposed or parked.
 */
export function slotWaiting(p) {
  if (!p || p.archived || p.live || !p.hasPipeline) return false;
  const st = p.launch && p.launch.state;
  if (st === 'starting' || st === 'failed') return false;
  if (p.hold && !p.run && !p.worktree) return true;
  if (inLine(p) || goWaits(p)) return true;
  return waitsMet(p) && !p.run && !p.launch && !p.worktree && !p.go && p.status !== 'proposed' && p.status !== 'parked';
}

/**
 * Gives the reason why a waiting plan has not started.
 * A held plan: "held by you". A plan in line: the hold of the last check of the line (`launch.held`: its sprint, the PO,
 * the merge, origin), its start order, its busy chat, the last gate check ("last check: <slotWhy>"), its `launch.reason`, else "starts at the next check".
 * A go plan: its `go.held`, its merge wait (`sprintMergeWait`), its start order, its busy chat, the last gate check,
 * else "starts at the next watcher check".
 * A plan with met `Waits for:` lines: its Sprint and Base problem (`sprintBaseHold`), its merge wait, its push wait
 * (`pushWait`: the plan file is not on origin/<base> yet or differs there, or the fetch failed), its paused sprint
 * ("sprint <name> is paused"), its proposed sprint with a branch ("sprint <name> waits for Confirm"), its busy chat, the last gate check,
 * else "starts at the next watcher check".
 * The last gate check is the closed gate ("last check: <slotWhy>"), the group that goes first (`shareWait`), or the two joined with "; ".
 */
export function slotReason(p) {
  if (p.hold) return 'held by you';
  if (inLine(p)) {
    // the chat fields of the row (chatting, chatWaits) are the same facts that the line reads for its 'wait'
    return p.launch.held || orderWhy(p) || (chatBusy(p) ? 'waits for its chat' : '') || waitWhy(p) || p.launch.reason || 'starts at the next check';
  }
  if (goWaits(p)) return (p.go && p.go.held) || p.sprintMergeWait || orderWhy(p) || (chatBusy(p) ? 'waits for its chat' : '') || waitWhy(p) || 'starts at the next watcher check';
  // the watcher does not start a plan whose Sprint and Base lines do not agree with a long sprint (D4)
  if (p.sprintBaseHold) return p.sprintBaseHold;
  // the watcher does not start a plan whose file is not on its sprint branch yet: the merge comes first (3d-3a, D9)
  if (p.sprintMergeWait) return p.sprintMergeWait;
  // the watcher does not start a met plan whose file is not on origin/<base> yet or differs there, or that it could not
  // fetch: the push or the pull comes first (#313, #315)
  if (p.pushWait) return p.pushWait;
  // the watcher does not start a plan of a paused sprint by its Waits for lines (docs/plans-dashboard.md, "Sprints")
  if (p.sprintPaused) return 'sprint ' + p.sprint + ' is paused';
  // nor a plan of a proposed sprint with a branch: Confirm makes the branch sprint/<name> first
  if (p.sprintUnconfirmed) return 'sprint ' + p.sprint + ' waits for Confirm';
  return (chatBusy(p) ? 'waits for its chat' : '') || waitWhy(p) || 'starts at the next watcher check';
}

/**
 * Gives the row text of a waiting plan: the way it waits, then its reason.
 * Example: a plan in line at place 1 → "in line #1 — last check: all run slots are in use (run slots 3/3)".
 * A held plan that waits in no other way gives "held by you".
 */
export function slotLabel(p) {
  const why = slotReason(p);
  if (inLine(p)) return 'in line #' + (p.launch.position || '?') + ' — ' + why;
  if (goWaits(p)) return 'queued by the conductor — ' + why;
  if (waitsMet(p)) return 'Waits for met — ' + why;
  return why;
}
