import { val } from './event-pr.mjs';
import { hhmm, runTimesText, openedText, upgradeLine, contractsLine, LEAD_SLUG } from './conductor.mjs';
import { ENGINE_STEPS, isEngineValue } from '../../engines.mjs';

/** The engines of a sprint as one line in ENGINE_STEPS order (`test codex, test-review codex`); '' for none. */
export const enginesText = (map) => ENGINE_STEPS.filter((s) => map && isEngineValue(s, map[s])).map((s) => s + ' ' + map[s]).join(', ');

/** Gives one plan row of the ledger text: project, slug, step, run times, PR and the opened time. */
const planRow = (r) => '  ' + r.project + ' ' + r.slug + ' ' + r.step + (r.blocked ? ', blocked (' + val(r.blocked.kind) + '): ' + val(r.blocked.reason) : '') + runTimesText(r.run) + (r.pr ? ' PR #' + r.pr.number + ' ' + r.pr.state : '')
  + openedText(r.opened);

/**
 * Gives the text of `dash ledger <group>` for the answer `d` of GET /api/ledger: the group line, the tickets with
 * their plan rows, the plans with no ticket, the conductor lines, the sprints, the merge queues, the upgrade and contracts lines, then the
 * `ledger:` line and the ledger file text. With `file: false`, the `ledger:` line and the ledger file text are not in it.
 * Example: `ledgerText({ group: 'shop', projects: [{ name: 'shop-api' }] }, { file: false })` → `group shop: shop-api`.
 */
export const ledgerText = (d, { file = true } = {}) => {
  const out = ['group ' + d.group + ': ' + (d.projects || []).map((p) => p.name).join(', ')];
  for (const t of d.chain?.tickets || []) {
    out.push('ticket ' + t.key + (t.done ? ' (done)' : ''));
    for (const r of t.plans) out.push(planRow(r));
  }
  if ((d.chain?.untracked || []).length) {
    out.push('no ticket:');
    for (const r of d.chain.untracked) out.push(planRow(r));
  }
  const c = d.conductor;
  if (c) {
    out.push('conductor: ' + (c.on ? 'on' : 'off') + ', ' + c.queued + ' queued' + (c.paused ? ', paused' : ''));
    out.push('validation rounds: ' + (c.maxRounds ?? 'ask'));
    out.push('board: ' + (c.board || 'none'));
    if (c.ask) out.push('owner ask open since ' + hhmm(c.ask.at));
    for (const l of c.leads || []) out.push((l.lead || LEAD_SLUG) + ' ' + l.project + ': ' + (!l.live ? 'closed' : l.asks ? 'asks you' : l.busy ? 'working' : 'idle'));
    for (const g of c.go || []) out.push('go ' + g.project + ' ' + g.slug + ' (' + (g.decisions || []).length + ' decisions)' + (g.held ? ', held: ' + g.held : ''));
  }
  for (const s of d.sprints || []) {
    if (s.status === 'missing') { out.push('sprint ' + s.name + ': missing (named by ' + (s.others || []).length + ' plans)'); continue; }
    const tk = s.tickets || [];
    const next = (s.checkpoints || []).find((x) => !x.reached);
    out.push('sprint ' + s.name + ': ' + (s.status || 'no good status') + ', priority ' + (s.priority ?? '?') + ', deadline ' + (s.deadlineText || '?')
      + (s.kind === 'long' ? ', branch sprint/' + s.name : ', on the base branch')
      + (enginesText(s.engines) ? ', engines ' + enginesText(s.engines) : '')
      + ', ' + tk.filter((t) => t.done).length + '/' + tk.length + ' tickets done'
      + (next ? ', next checkpoint ' + next.text : '') + ((s.errors || []).length ? ', ' + s.errors.length + ' errors' : ''));
  }
  // the merge queues of "Needs you now", so the conductor's owner message names the same PRs
  for (const q of d.merge || []) out.push('merge queue ' + q.project + ' -> ' + q.base + ': ' + (q.next ? 'next #' + q.next : 'none ready') +
    '; ' + q.prs.map((x) => '#' + x.number + ' ' + x.label + ' (' + x.why + ')').join(', '));
  // what dash upgrade and dash jump act on (plan 3e D10)
  for (const p of d.projects || []) { const l = upgradeLine(p); if (l) out.push(l); }
  for (const x of d.contracts || []) { const l = contractsLine(x); if (l) out.push(l); }
  if (file) {
    out.push('ledger: ' + (d.ledger?.path || '?') + (d.ledger?.exists ? '' : ' (no file yet)'));
    if (d.ledger?.text) out.push('', d.ledger.text.trimEnd());
  }
  return out.join('\n');
};
