// The "Add a test worker" dialog of the settings card: the setup steps for the other computer (Tailscale, the access
// rule, a connection check, the tools), one command that starts the worker, a button that copies the token, and a line
// that says when the worker connects. Data: GET /api/workers/join and GET /api/workers.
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

/**
 * Gives the command that checks from the other computer that it reaches the worker port of `url`.
 * Example: `http://100.64.0.10:4897` → `curl -s -o /dev/null -w '%{http_code}\n' --max-time 5 http://100.64.0.10:4897/worker/next`
 * (the answer 401 means "it reaches the port").
 */
export function checkCommand(url) {
  return "curl -s -o /dev/null -w '%{http_code}\\n' --max-time 5 " + url.replace(/\/+$/, '') + '/worker/next';
}

/** The commands of the setup steps that do not depend on this dashboard, keyed by the id of their copy button. */
export const SETUP_COMMANDS = Object.freeze({
  awts: 'curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up',
  awip: 'tailscale ip -4',
  awtools: 'sudo apt install -y git jq',
});

/** Gives the HTML of one command block with its copy button `id`. */
function cmdBlock(id, cmd, esc) {
  return '<pre class="aw-cmd">' + esc(cmd) + '</pre><button type="button" id="' + id + '">Copy</button>';
}

/** Gives the HTML of the dialog from the answer `j` of GET /api/workers/join. With no `url` it says how to turn the worker port on. */
export function addWorkerHtml(j, esc) {
  const end = '<div class="grpf-acts"><button type="button" id="awclose">Close</button></div></div>';
  const head = '<div class="grpform"><h3 id="boarddlgt">Add a test worker</h3>';
  if (!j || j.error || !j.url || !j.repo) {
    return head + '<p>' + esc(j?.error || 'Other computers cannot reach this dashboard yet.') + '</p>' +
      '<p class="dim">Do steps 2 to 4 of docs/plans-dashboard.md, "Add a test worker computer", then open this dialog again.</p>' + end;
  }
  const u = new URL(j.url);
  const port = u.port || '80';
  return head +
    '<p class="dim">Do these steps on the other computer (a Mac or a Linux PC). The commands are for Linux; the Mac notes are in each step.</p>' +
    '<p><b>1. Install Tailscale and sign in</b> with the same account as this computer:</p>' +
    cmdBlock('awts', SETUP_COMMANDS.awts, esc) +
    '<p class="dim">Mac: install the Tailscale app from tailscale.com/download and sign in.</p>' +
    '<p><b>2. Find its Tailscale address</b> (you need it in step 3):</p>' +
    cmdBlock('awip', SETUP_COMMANDS.awip, esc) +
    '<p><b>3. Let it reach this dashboard.</b> Open login.tailscale.com → Access controls → Add rule, and type:</p>' +
    '<p class="dim">Source: the address of step 2 · Destination: <b>' + esc(u.hostname) + '</b> · Port and protocol: remove "All ports and protocols", then type <b>tcp:' + esc(port) + '</b> · Save grant. ' +
    'Skip this step when your Tailscale still has the default rule that allows all.</p>' +
    '<p><b>4. Check the connection.</b> The answer must be <b>401</b>. 000 means step 3 is missing or wrong.</p>' +
    cmdBlock('awcheck', checkCommand(j.url), esc) +
    '<p><b>5. Install git, jq and Node 20.11 or newer:</b></p>' +
    cmdBlock('awtools', SETUP_COMMANDS.awtools, esc) +
    '<p class="dim">Node: nodejs.org/en/download (or nvm). Mac: brew install git jq node.</p>' +
    '<p><b>6. Get claude-config and start the worker:</b></p>' +
    '<pre class="aw-cmd" id="awcmd">' + esc(joinCommand(j)) + '</pre><button type="button" id="awcopy">Copy command</button>' +
    '<p><b>7. It asks for the token.</b> Copy it here and paste it there:</p>' +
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
    bindCopy('awcheck', checkCommand(j.url));
    for (const [id, cmd] of Object.entries(SETUP_COMMANDS)) bindCopy(id, cmd);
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
