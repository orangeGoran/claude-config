// The Claude accounts of this computer: one Claude config folder per account, so each account keeps its own
// sign-in and a switch needs no new sign-in. Claude Code reads the folder of CLAUDE_CONFIG_DIR.
// `main` is the normal folder (~/.claude and ~/.claude.json, with no CLAUDE_CONFIG_DIR); each other account has
// ~/.claude-accounts/<key>/, with links to the shared parts of ~/.claude (settings, skills, transcripts).
// No sign-in is ever copied: each account signs in one time with `claude auth login` in its own folder.
// Guide: docs/plans-dashboard.md, "Claude accounts".
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

/** The key of the normal Claude folder. */
export const MAIN_ACCOUNT = 'main';
// the parts of ~/.claude that every account shares; the sign-in files (.claude.json, .credentials.json) are never in this list
const SHARED = ['CLAUDE.md', 'settings.json', 'keybindings.json', 'skills', 'agents', 'commands', 'rules', 'hooks', 'output-styles', 'plugins',
  'projects', 'plans', 'todos', 'tasks', 'file-history', 'paste-cache', 'history.jsonl', 'sessions'];
// the parts of a project entry of .claude.json that a new account needs: the trust and the MCP choices of the owner
const PROJECT_KEYS = ['hasTrustDialogAccepted', 'mcpServers', 'enabledMcpjsonServers', 'disabledMcpjsonServers'];
const KEY_RE = /^a\d{1,3}$/;

const readObject = (file) => {
  const o = JSON.parse(readFileSync(file, 'utf8'));
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not an object: ' + path.basename(file));
  return o;
};
const writeObject = (file, o) => {
  const tmp = file + '.' + process.pid + '.tmp';
  try { writeFileSync(tmp, JSON.stringify(o, null, 2), { mode: 0o600 }); renameSync(tmp, file); }
  catch (e) { try { unlinkSync(tmp); } catch {} throw e; }
};
const present = (file) => { try { lstatSync(file); return true; } catch { return false; } };

/**
 * Makes the account list of the home folder `HOME`. The picked account is saved in `<CENTRAL>/claude-account.json`,
 * and `ENV` (the environment of each process that the server starts) gets its CLAUDE_CONFIG_DIR, now and at each switch.
 * Gives `{ active, list, use, add, prepare, info, files, loginEnv }`.
 * Example: `use('a2')` → `ENV.CLAUDE_CONFIG_DIR` is `~/.claude-accounts/a2`; `use('main')` puts the first value back.
 */
export function claudeAccounts({ HOME, CENTRAL, ENV }) {
  const ROOT = path.join(HOME, '.claude-accounts'), MAIN = path.join(HOME, '.claude'), MAIN_JSON = path.join(HOME, '.claude.json');
  const PICK = path.join(CENTRAL, 'claude-account.json');
  const firstDir = ENV.CLAUDE_CONFIG_DIR;
  const dirOf = (key) => path.join(ROOT, key);
  /** The sign-in files of an account, and the name of its macOS Keychain entry (the rule of Claude Code: a hash of the folder path). */
  const files = (key) => key === MAIN_ACCOUNT
    ? { json: MAIN_JSON, credentials: path.join(MAIN, '.credentials.json'), keychain: 'Claude Code-credentials' }
    : { json: path.join(dirOf(key), '.claude.json'), credentials: path.join(dirOf(key), '.credentials.json'),
      keychain: 'Claude Code-credentials-' + createHash('sha256').update(dirOf(key).normalize('NFC')).digest('hex').slice(0, 8) };
  /** The signed-in person of an account: `{ id, email, org, plan }`, or null when nobody is signed in. */
  const info = (key) => {
    try {
      const o = readObject(files(key).json).oauthAccount;
      if (!o?.emailAddress) return null;
      return { id: o.accountUuid || null, email: o.emailAddress, org: o.organizationName || null, plan: o.planDisplayName || null };
    } catch { return null; }
  };
  const keys = () => {
    let names = [];
    try { names = readdirSync(ROOT).filter((n) => KEY_RE.test(n)).sort((a, b) => a.slice(1) - b.slice(1)); } catch {}
    return [MAIN_ACCOUNT, ...names];
  };
  let picked = MAIN_ACCOUNT;
  try { const k = readObject(PICK).key; if (KEY_RE.test(k) && existsSync(dirOf(k))) picked = k; } catch {}
  const setEnv = () => {
    if (picked !== MAIN_ACCOUNT) ENV.CLAUDE_CONFIG_DIR = dirOf(picked);
    else if (firstDir === undefined) delete ENV.CLAUDE_CONFIG_DIR;
    else ENV.CLAUDE_CONFIG_DIR = firstDir;
  };
  const active = () => picked;
  /** The signed-in accounts: `[{ key, id, email, org, plan, active }]`. One person in one organization shows one time (the active entry first). */
  const list = () => {
    const seen = new Set(), order = keys().sort((a, b) => (b === picked) - (a === picked));
    const kept = order.map((key) => ({ key, ...info(key), active: key === picked })).filter((a) => {
      if (!a.email) return false;
      const who = JSON.stringify([a.id || a.email, a.org]);
      return !seen.has(who) && !!seen.add(who);
    });
    return keys().map((key) => kept.find((a) => a.key === key)).filter(Boolean);
  };
  /**
   * Links the shared parts of ~/.claude into the folder of `key`, and gives its .claude.json the trusted projects and
   * the MCP choices of ~/.claude.json that it does not have yet. Never replaces a file or a value that is there.
   */
  const prepare = (key = picked) => {
    if (key === MAIN_ACCOUNT) return;
    const dir = dirOf(key);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    mkdirSync(path.join(MAIN, 'projects'), { recursive: true });
    for (const name of SHARED) if (existsSync(path.join(MAIN, name)) && !present(path.join(dir, name))) symlinkSync(path.join(MAIN, name), path.join(dir, name));
    let main;
    try { main = readObject(MAIN_JSON); } catch { return; }
    const file = files(key).json;
    // a file that exists but cannot be read throws: a write would drop the sign-in of the account
    const own = existsSync(file) ? readObject(file) : {}, before = JSON.stringify(own);
    if (main.hasCompletedOnboarding && own.hasCompletedOnboarding === undefined) own.hasCompletedOnboarding = true;
    if (main.mcpServers && own.mcpServers === undefined) own.mcpServers = main.mcpServers;
    for (const [root, p] of Object.entries(main.projects || {})) for (const k of PROJECT_KEYS) {
      if (p?.[k] === undefined || p[k] === false) continue;
      const to = ((own.projects ||= {})[root] ||= {});
      if (to[k] === undefined || to[k] === false) to[k] = p[k];
    }
    if (JSON.stringify(own) !== before) writeObject(file, own);
  };
  /** Makes `key` the account of each Claude process that starts from now on. Throws when nobody is signed in there. */
  const use = (key) => {
    if (!keys().includes(key) || !info(key)) throw new Error('This account is not signed in on this computer.');
    prepare(key);
    mkdirSync(CENTRAL, { recursive: true });
    writeObject(PICK, { key });
    picked = key;
    setEnv();
  };
  /** Gives the key of a prepared folder for a new sign-in: a folder with no sign-in first (a sign-in that did not finish), else a new one. */
  const add = () => {
    const all = keys().slice(1);
    let key = all.find((k) => k !== picked && !info(k));
    for (let n = 2; !key; n++) if (!all.includes('a' + n)) key = 'a' + n;
    prepare(key);
    return key;
  };
  /** The shell words before a `claude` command that must use the folder of `key` (`''` for the normal folder). */
  const loginEnv = (key) => key === MAIN_ACCOUNT ? '' : "CLAUDE_CONFIG_DIR='" + dirOf(key).replaceAll("'", "'\\''") + "' ";

  setEnv();
  try { prepare(); } catch {}
  return { active, list, use, add, prepare, info, files, loginEnv };
}
