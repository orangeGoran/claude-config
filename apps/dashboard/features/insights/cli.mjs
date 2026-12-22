import { LEDGER, CHAT_LEDGER, registryProjects, syncLedger } from './ledger.mjs';
import { backfillChats, backfillSources } from './backfill.mjs';

// ---------- command ----------
const USAGE = 'usage: node apps/dashboard/insights.mjs --migrate [--dry-run] | --backfill-chats [--dry-run]';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const main = async (argv) => {
  let migrate = false, backfill = false, dryRun = false;
  for (const a of argv) {
    if (a === '--migrate') migrate = true;
    else if (a === '--backfill-chats') backfill = true;
    else if (a === '--dry-run') dryRun = true;
    else { console.error(`insights: unknown option ${a}\n${USAGE}`); return 1; }
  }
  if (migrate === backfill) { console.error(USAGE); return 1; }
  if (backfill) {
    const r = backfillChats({ sources: backfillSources(), dryRun });
    console.log(`${dryRun ? 'would add' : 'added'}: ${r.lines} lines (${r.sessions} sessions, ${r.tokens} tokens)`);
    console.log(`chat log: ${CHAT_LEDGER}${dryRun ? ' (dry run: nothing written)' : ''}`);
    return 0;
  }
  const projects = registryProjects();
  const deadline = Date.now() + 60000;
  let r;
  for (;;) {
    r = await syncLedger({ projects, dryRun });
    if (!r.busy) break;
    if (r.reason !== 'busy') { console.error('Cannot take the ledger lock: ps gave no command line'); return 1; }
    if (Date.now() >= deadline) { console.error('The dashboard is writing the ledger. Try again later.'); return 1; }
    await sleep(2000);
  }
  console.log(`${dryRun ? 'would add' : 'added'}: ${r.added}`);
  console.log(`${dryRun ? 'would upgrade' : 'upgraded'}: ${r.upgraded}`);
  for (const k of ['unchanged', 'live', 'changing', 'deferred', 'missing']) console.log(`${k}: ${r[k]}`);
  console.log(`errors: ${r.errors.length}`);
  for (const p of r.errors) console.log(`error: cannot read ${p}`);
  if (r.sessionsWarning) console.log(`warning: session accounts: ${r.sessionsWarning}`);
  console.log(`ledger: ${LEDGER}${dryRun ? ' (dry run: nothing written)' : ''}`);
  return r.errors.length ? 1 : 0;
};

