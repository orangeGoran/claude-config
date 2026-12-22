// The learned names of the Claude accounts: one entry per account id, saved when the dashboard
// sees the account signed in (usageState() in routes/usage.mjs). The Insights page shows the email
// of an account it knows, else a short id.
// Guide: docs/plans-dashboard.md, "Insights run log".
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { claudeDir } from './env.mjs';

/** The path of the learned account names file. */
export const ACCOUNTS_FILE = path.join(claudeDir(), 'pipeline-dashboard', 'claude-accounts.json');

// the names that rememberAccount() changes and saves: a file that exists but cannot be read now
// throws, or the save drops the names of the other accounts
const loadNames = (file) => {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  try {
    const o = JSON.parse(text);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch { return {}; }
};

/**
 * Reads the learned account names: `{ <account id>: { email, org, plan, seen } }`.
 * A missing file, a file that cannot be read, a file that is not JSON or a file that is not an
 * object gives `{}`: use it only to read.
 */
export function readAccountNames(file = ACCOUNTS_FILE) {
  try { return loadNames(file); } catch { return {}; }
}

/**
 * Saves one account `{ id, email, org, plan }` in the names file `file`. Does nothing when the
 * account has no id. Writes only when the entry is new or its email, org or plan changed; keeps
 * the other entries, and sets `seen` (an ISO time). Writes a temp file and renames it, so a reader
 * never sees a half-written file. A names file that exists but cannot be read throws, and the
 * file stays as it is. Gives true when it wrote the file.
 */
export function rememberAccount(file, account) {
  if (!account || !account.id) return false;
  const names = loadNames(file);
  const was = names[account.id];
  const entry = { email: account.email ?? null, org: account.org ?? null, plan: account.plan ?? null };
  if (was && was.email === entry.email && was.org === entry.org && was.plan === entry.plan) return false;
  names[account.id] = { ...entry, seen: new Date().toISOString() };
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    writeFileSync(tmp, JSON.stringify(names, null, 2));
    renameSync(tmp, file);
  } catch (e) {
    try { unlinkSync(tmp); } catch {}
    throw e;
  }
  return true;
}

/**
 * Gives the label of an account id: `Unknown` for null, `<email> (<plan>)` (or `<email>` with no
 * plan) for an id with a known email in `names`, else `Account <first 8 characters of the id>`.
 */
export function accountLabel(id, names = {}) {
  if (id == null) return 'Unknown';
  const n = names && names[id];
  if (n && n.email) return n.plan ? n.email + ' (' + n.plan + ')' : n.email;
  return 'Account ' + String(id).slice(0, 8);
}
