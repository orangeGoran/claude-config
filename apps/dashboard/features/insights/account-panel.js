import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insFreeHue, insFmt } from './insights-math.js';
import { insState } from './filters.js';

// The Accounts panel of Insights and the Account cell of "Most expensive runs".
// Guide: docs/plans-dashboard.md, "Insights run log".

/**
 * Gives the label of an account id: `Unknown` for null, `<email> (<plan>)` (or `<email>` with no plan) for an id
 * with a known email in `names`, else `Account <first 8 characters of the id>`. A page copy of accountLabel()
 * of core/accounts.mjs (a page module imports no server file); a test checks that both agree.
 */
export function insAccountLabel(id, names = {}) {
  if (id == null) return 'Unknown';
  const n = names && names[id];
  if (n && n.email) return n.plan ? n.email + ' (' + n.plan + ')' : n.email;
  return 'Account ' + String(id).slice(0, 8);
}

/**
 * Gives one map of account id → style for the rows of insAccounts(): `--ph:<hue>` in the order of the rows
 * (insFreeHue([], index)), and `--pc:var(--dot)` for Unknown (the key `null`). The panel and the cell both use it,
 * so one account has the same colour in both.
 */
export function insAccountLooks(rows) {
  const looks = {};
  let k = 0;
  for (const r of rows || []) looks[r.account] = r.account == null ? '--pc:var(--dot)' : '--ph:' + insFreeHue([], k++);
  return looks;
}

const lookOf = (looks, account) => (looks && looks[account]) || '--pc:var(--dot)';

/**
 * Draws the Accounts panel: one bar per row of insAccounts() with its value and share; the tooltip gives the full
 * label (a long label is cut on the row), the runs, the chats and the short account id. The rows are in one
 * `.insacctp` box, which gives the label a wider column. Ends with a note that a run that switched accounts counts
 * an estimated part.
 */
export function insAccountPanel(rows, names, looks) {
  if (!rows.length) return '<p class="dim insnone">No usage in this period.</p>';
  const fmt = insFmt(insState.insMetric), max = Math.max(...rows.map((r) => r.value)) || 1;
  return '<div class="insacctp">' + rows.map((r) => {
    const label = insAccountLabel(r.account, names), look = lookOf(looks, r.account);
    const tip = label + '\nruns ' + r.runs + ' · chats ' + r.chats + (r.account == null ? '' : '\nAccount id ' + String(r.account).slice(0, 8) + '…');
    return '<div class="inshb" data-tip="' + escA(tip) + '"><span class="n"><span class="pcx insdot" style="' + escA(look) + '"></span>' +
      esc(label) + '</span><span class="bar pcx" style="' + escA(look) + '"><i style="width:' +
      (Math.max(0, r.value / max) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(fmt(r.value)) + ' · ' +
      esc(String(Math.round(r.share * 100))) + '%</span></div>';
  }).join('') + '</div>' +
    '<p class="dim insnote">Runs and chats together. A run that switched accounts counts an estimated part for each account.</p>';
}

/**
 * Draws the Account cell of one run: one dot per account of `accounts` (with the account label as its title), and a
 * split bar (`.insacct`) when the run has two or more accounts. No `accounts` gives an empty text.
 */
export function insAccountCell(accounts, names, looks) {
  if (!Array.isArray(accounts) || !accounts.length) return '';
  const dots = accounts.map((a) => '<span class="pcx insdot" style="' + escA(lookOf(looks, a.account)) + '" title="' +
    escA(insAccountLabel(a.account, names)) + '"></span>').join('');
  if (accounts.length < 2) return dots;
  return dots + '<span class="insacct">' + accounts.map((a) => '<i class="pcx" style="' + escA(lookOf(looks, a.account)) +
    ';width:' + (Math.max(0, a.share || 0) * 100).toFixed(1) + '%"></i>').join('') + '</span>';
}
