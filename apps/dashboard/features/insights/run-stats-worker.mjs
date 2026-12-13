// run-stats-worker.mjs — builds the usage text of one run (runStatsText()) in a worker thread, so a big run log and
// the Codex session files are read and parsed off the server's request path. Started by runStatsTextOffThread().
import { parentPort, workerData } from 'node:worker_threads';
import { runStatsText } from './run-stats.mjs';

try {
  parentPort.postMessage({ text: runStatsText(workerData) });
} catch (e) {
  parentPort.postMessage({ error: String(e?.message || e), code: e?.code ?? null });
}
