import { icon, setIconText } from '../../page/js/icons.js';
let ctx;
let setBack, byId, esc, post, refresh, dropLogForm, closeLog, renderDetail;
/** Wires the launcher setup to the page operations. */
export function initLauncher(operations) { ctx = operations; ({ setBack, byId, esc, post, refresh, dropLogForm, closeLog, renderDetail } = operations); }
// --- launcher setup dialog (generic projects): pick a skill/script or write a command ---
// back: where ‹ Back and a save return to (the settings panel, the setup guide), or null
export async function openLauncherSetup(projName, back) {
  ctx.logKey = null;
  setBack(back || null);
  setIconText(byId('logtitle'), 'settings', 'launchers — ' + projName);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">scanning ' + esc(projName) + ' .claude folder…</div>';
  const d = await (await fetch('/api/discover?project=' + projName)).json();
  const proj = ctx.state.find((s) => s.name === projName) || { launchers: [] };
  const HEADLESS = ' --permission-mode acceptEdits --verbose --output-format stream-json';
  const tplSkill = (s) => 'claude -p "/' + s + ' {plan}"' + HEADLESS;
  const tplScript = (s) => s === 'run-skill.sh' ? 'bash .claude/scripts/run-skill.sh implement {plan}'
    : (s.endsWith('.sh') ? 'bash' : 'node') + ' .claude/scripts/' + s + ' {plan}';
  const tplGeneric = 'claude -p "Read the plan at {plan} and implement it in this repository. '
    + 'Follow the repo conventions and existing patterns. Run the relevant tests. '
    + 'Do not push, do not create PRs." ' + HEADLESS.trim();
  let h = '<div class="setup">';
  h += '<p class="hint"><b>What is a launcher?</b> The exact shell command the ▶ Launch button runs ' +
    'for a plan of this project — nothing runs until you launch a plan. Picking an option below only ' +
    '<b>pre-fills the command box</b> at the bottom; review or edit it there, give it a label, then save. ' +
    'You can save several (e.g. “Implement only”, “Implement + test”) and choose one per plan at launch time.</p>';
  if (d.hasPipeline)
    h += '<p style="border:1px solid var(--warn);border-radius:9px;padding:8px 12px;color:var(--warn)">' +
      icon('bolt') + '<b>This project has auto-pipeline.sh</b> — its plans launch through the pipeline ' +
      '(in the modes the script offers), and launchers here are <b>ignored</b>. ' +
      'You only need launchers for projects without the pipeline.</p>';
  h += '<p style="margin-top:10px"><b>Existing launchers</b> — what ▶ Launch currently offers (✕ deletes immediately):</p>';
  h += (proj.launchers || []).length
    ? (proj.launchers || []).map((l, i) =>
        '<div class="lrow"><span class="chip x" data-dl="' + i + '" role="button" aria-label="Delete">' + icon('x', 'solo') + '</span><b>' +
        esc(l.label || 'launcher ' + (i + 1)) + '</b> — ' + esc(l.cmd) + '</div>').join('')
    : '<p class="dim">none yet — plans of this project cannot be launched until one is saved</p>';
  h += '<p style="margin-top:14px"><b>Add a launcher</b> — pick a starting point, then edit the command:</p>';
  const opt = (val, lab, desc) => '<div class="opt"><input type="radio" name="tpl" value="' +
    esc(val).replace(/"/g, '&quot;') + '" id="o' + (oid++) + '"><label for="o' + (oid - 1) + '">' + lab +
    (desc ? '<br><span class="dim" style="font-size:11px">' + desc + '</span>' : '') + '</label></div>';
  let oid = 0;
  if ((d.skills || []).length) {
    h += '<p class="dim">Skills in this repo — each runs headless as <code>claude -p "/skill {plan}"</code>:</p>';
    for (const s of d.skills) h += opt(tplSkill(s.name), '<code>/' + esc(s.name) + '</code>', esc(s.desc));
  }
  if ((d.scripts || []).length) {
    h += '<p class="dim">Scripts in this repo — run directly with the plan path as argument:</p>';
    for (const s of d.scripts) h += opt(tplScript(s.name), '<code>' + esc(s.name) + '</code>', esc(s.desc));
  }
  h += '<p class="dim">Or, for a repo with no skills at all:</p>';
  h += opt(tplGeneric, 'Generic headless Claude',
    'Plain claude session: reads the plan, implements it following repo conventions, runs tests, never pushes.');
  h += '<p style="margin-top:10px" class="dim">Command ({plan} = absolute plan path, {root} = repo root, {slug} = plan name):</p>';
  h += '<textarea id="lcmd"></textarea>';
  h += '<p style="margin-top:8px"><input type="text" id="llabel" placeholder="label, e.g. Implement headless" size="30"> ';
  h += '<button class="primary" id="lsave">' + icon('save') + 'Save launcher</button></p>';
  h += '</div>';
  byId('logbody').innerHTML = h;
  byId('logbody').querySelectorAll('input[name=tpl]').forEach((el) =>
    el.addEventListener('change', () => { byId('lcmd').value = el.value; }));
  byId('logbody').querySelectorAll('[data-dl]').forEach((el) =>
    el.addEventListener('click', async () => {
      const ls = (proj.launchers || []).filter((_, i) => i !== +el.dataset.dl);
      await post('/api/launchers', { project: projName, launchers: ls });
      await refresh(); openLauncherSetup(projName, back);
    }));
  byId('lsave').addEventListener('click', async () => {
    const cmd = byId('lcmd').value.trim();
    if (!cmd) return alert('Pick a template or write a command first.');
    const ls = [...(proj.launchers || []),
      { label: byId('llabel').value.trim() || 'launcher', cmd }];
    await post('/api/launchers', { project: projName, launchers: ls });
    await refresh();
    if (back) back();
    else { dropLogForm(); closeLog(); renderDetail(false); }
  });
}
