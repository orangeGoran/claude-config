// Compatibility entry for the Insights commands and existing imports.
export * from './features/insights/ledger.mjs';
export * from './features/insights/backfill.mjs';
export * from './features/insights/accounts.mjs';
import { main } from './features/insights/cli.mjs';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const isMain = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isMain()) main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error('insights: ' + (e.message || e)); process.exitCode = 1; });
