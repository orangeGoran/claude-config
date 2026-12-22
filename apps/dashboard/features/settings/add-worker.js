// The "Add a test worker" dialog of the settings card: one command to paste on the other computer, a button that copies
// the token, and a line that says when the worker connects. Data: GET /api/workers/join and GET /api/workers.
// Guide: docs/plans-dashboard.md, "Add a test worker computer".
import { copyText } from '../../page/js/shell/copy.js';

/** How often the dialog looks for the new worker (ms). */
const LOOK_MS = 2000;

/**
 * Gives the command for the other computer: it gets claude-config (a clone, or a pull of the clone that is there) and
 * starts the worker with the URL of this dashboard. The token is not in it, so it does not stay in the shell history.
 * Example: `{ repo: 'https://github.com/example/claude-config.git', url: 'http://100.64.0.10:4897' }` →
 * `[ -d ~/claude-config ] || git clone https://… ~/claude-config; cd ~/claude-config && git pull && npm run worker -- --url http://100.64.0.10:4897`.
 */
export function joinCommand({ repo, url }) {
  return '[ -d ~/claude-config ] || git clone ' + repo + ' ~/claude-config; cd ~/claude-config && git pull && npm run worker -- --url ' + url;
}

/** Gives the name of a worker of `list` that polls now and did not poll in `before` (the names at the open), or null. */
export function joinedWorker(before, list) {
  return (list || []).find((x) => x.polling && !before.includes(x.name))?.name ?? null;
}

/** Gives the HTML of the dialog from the answer `j` of GET /api/workers/join. With no `url` it says how to turn the worker port on. */
export function addWorkerHtml(j, esc) {
  const end = '<div class="grpf-acts"><button type="button" id="awclose">Close</button></div></div>';
  const head = '<div class="grpform"><h3 id="boarddlgt">Add a test worker</h3>';
  if (!j || j.error || !j.url || !j.repo) {
    return head + '<p>' + esc(j?.error || 'Other computers cannot reach this dashboard yet.') + '</p>' +
      '<p class="dim">Do steps 2 to 4 of docs/plans-dashboard.md, "Add a test worker computer", then open this dialog again.</p>' + end;
  }
  return head +
    '<p class="dim">The other computer (a Mac or a Linux PC) needs Tailscale in the same network, Node 20.11+, git and jq.</p>' +
    '<p>1. Run this in a terminal on the other computer:</p>' +
    '<pre class="aw-cmd" id="awcmd">' + esc(joinCommand(j)) + '</pre><button type="button" id="awcopy">Copy command</button>' +
    '<p>2. It asks for the token. Copy it here and paste it there:</p>' +
    '<button type="button" id="awtoken">Copy token</button>' +
    '<p class="dim">The token lets a computer get your code as test work. Do not put it in a chat or a ticket.</p>' +
    '<p id="awstate" role="status">Waiting for the worker…</p>' + end;
}

/**
 * Opens the dialog (#boarddlg, shared with the board form). `onJoined` runs at the close when a new worker connected.
 * `page` gives `byId` and `esc`.
 */
export async function openAddWorker({ byId, esc }, onJoined) {
  const D = byId('boarddlg');
  const get = (url) => fetch(url).then((r) => r.json());
  let j, before = [];
  try {
    const [a, w] = await Promise.all([get('/api/workers/join'), get('/api/workers')]);
    j = a;
    before = (w.workers || []).filter((x) => x.polling).map((x) => x.name);
  } catch { j = { error: 'Cannot read the worker settings from the dashboard.' }; }
  if (D.open) return;
  D.innerHTML = addWorkerHtml(j, esc);
  D.classList.add('addworker');
  let joined = null, timer = null;
  D.onclick = (e) => { if (e.target === D) D.close(); };
  D.onclose = () => {
    clearInterval(timer);
    D.classList.remove('addworker');
    D.onclick = D.onclose = null;
    D.innerHTML = '';   // the dialog is shared: nothing of this one stays
    if (joined) onJoined?.();
  };
  byId('awclose').addEventListener('click', () => D.close());
  if (j.url && j.repo) {
    const bindCopy = (id, text) => byId(id).addEventListener('click', async (e) => {
      const b = e.currentTarget, label = b.textContent;
      if (b.disabled) return;
      b.disabled = true;
      b.textContent = (await copyText(text)) ? 'Copied' : 'Copy failed';
      setTimeout(() => { b.textContent = label; b.disabled = false; }, 1400);
    });
    bindCopy('awcopy', joinCommand(j));
    bindCopy('awtoken', j.token);
    timer = setInterval(async () => {
      let w;
      try { w = await get('/api/workers'); } catch { return; }
      if (joined || !D.open) return;
      joined = joinedWorker(before, w.workers);
      if (!joined) return;
      clearInterval(timer);
      byId('awstate').textContent = '✓ ' + joined + ' is connected. It gets work from the projects with the box "send waiting test runs to test workers".';
    }, LOOK_MS);
  }
  D.showModal();
}
