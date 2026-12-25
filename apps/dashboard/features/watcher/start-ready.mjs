export const START_READY_NEEDS = ['ORDER_FILE', 'GATE_FRESH_MS', 'loadMeta', 'loadOrder', 'queueOn', 'pruneOrder', 'writeJsonFile', 'chatNow', 'conductorNow', 'launchNow', 'startReady'];

/**
 * The read of the owner's start order for the watcher. Returns `refreshOrder(projects)` and the map `goUnfetched`,
 * which the watcher writes when the fetch before a start fails.
 */
export function startReadyReader(ctx) {
const goUnfetched = new Map();   // <project>/<slug> of a go plan → when its start fetch failed: it holds no later plan for GATE_FRESH_MS
/**
 * Reads the start order, drops the keys of plans that no longer wait to start (they started, or left the line or
 * their go), and sets ctx.startReady. A list that cannot be read keeps the order as it is. Returns the order.
 */
const refreshOrder = async (projects) => {
  const { ORDER_FILE, loadMeta, loadOrder, queueOn, pruneOrder, writeJsonFile, chatNow, conductorNow, launchNow } = ctx;
  const [chat, conductor, launch] = [chatNow(), conductorNow(), launchNow()];
  const order = loadOrder();
  const waiting = new Set(), ready = new Set();
  if (!order.length) { ctx.startReady = ready; return order; }
  try {
    for (const q of queueOn() ? launch.readQueue() : []) {
      const key = q.project + '/' + q.slug, ch = chat.chats.get(key);
      waiting.add(key);
      // a plan that the owner holds (⏸ Hold) cannot start: it does not hold the plans after it
      const qp = projects.find((p) => p.name === q.project);
      if (qp && loadMeta(qp)[q.slug]?.hold) continue;
      // nor does a plan that the last check of the line held (a sprint, the PO, the merge, origin)
      if (launch.lineHeld(q)) continue;
      if (!(ch && (ch.busy || ch.bg.size || ch.waits.size)) && !chat.parkedWorking(key)) ready.add(key);
    }
    for (const proj of projects) {
      if (!proj.group || !proj.hasPipeline) continue;
      for (const g of await conductor.goList(proj)) {
        waiting.add(proj.name + '/' + g.slug);
        if (!g.held && !(Date.now() - goUnfetched.get(proj.name + '/' + g.slug) <= ctx.GATE_FRESH_MS)) ready.add(proj.name + '/' + g.slug);
      }
    }
  } catch { return order; }
  // read again with no await before the write: an order that the owner saved during the reads is kept
  const now = loadOrder(), kept = pruneOrder(now, waiting);
  if (kept.length !== now.length) try { writeJsonFile(ORDER_FILE, { order: kept }); } catch {}
  ctx.startReady = new Set(kept.filter((k) => ready.has(k)));
  return kept;
};
return { refreshOrder, goUnfetched };
}
