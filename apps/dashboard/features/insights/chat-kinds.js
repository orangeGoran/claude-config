import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insDate, insStep, INS_CHAT_KINDS, insFmt } from './insights-math.js';
import { insState } from './filters.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// the start (local 00:00) of the first day of the chat usage log, or Infinity when it has no turn: the Chats panels start there
export const insChatFrom = () => { const t = Math.min(...(insState.insData.chats || []).map(insDate).filter((x) => !Number.isNaN(x)));
  return Number.isFinite(t) ? insStep(t, 'day') : Infinity; };
// the first day of the chat usage log with a cost (local 00:00): the backfilled days before it have tokens only
export const insChatCostFrom = () => { const t = Math.min(...(insState.insData.chats || []).filter((c) => c.cost != null).map(insDate).filter((x) => !Number.isNaN(x)));
  return Number.isFinite(t) ? insStep(t, 'day') : Date.now(); };
// the colour of a chat kind in the Chats panels (the hue of INS_CHAT_KINDS); `n` is the kind's name
export const insChatLook = (n) => '--ph:' + ((INS_CHAT_KINDS.find(([, name]) => name === n) || [])[2] ?? 210);
// Chats by kind: one bar per chat kind with its spend or tokens, turns and share; then the chats and the pipeline runs
// of the same days (`since`: the first day that the chat usage log covers in the period)
export function insChatKindPanel(rows, chatTotal, runTotal, since, noCost) {
  if (!rows.length) return '<p class="dim insnone">No chat turns in this period.</p>';
  const fmt = insFmt(insState.insMetric), max = Math.max(...rows.map((r) => r.value)) || 1, all = chatTotal + runTotal;
  return rows.map((r) => '<div class="inshb" data-tip="' + escA(r.turns + (r.turns === 1 ? ' turn' : ' turns')) + '"><span class="n"><span class="pcx insdot" style="' +
    escA(insChatLook(r.name)) + '"></span>' + esc(r.name) + '</span><span class="bar pcx" style="' + escA(insChatLook(r.name)) + '"><i style="width:' +
    (Math.max(0, r.value / max) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(fmt(r.value)) + ' · ' + esc(String(Math.round(r.share * 100))) +
    '%</span></div>').join('') +
    '<p class="dim insnote">Since ' + esc(insDay(since)) + ': chats ' + esc(fmt(chatTotal)) + ' · pipeline runs ' + esc(fmt(runTotal)) +
    (all ? ' · chats are ' + esc(String(Math.round((chatTotal / all) * 100))) + '% of all' : '') + '</p>' +
    (noCost && insState.insMetric === 'usd' ? '<p class="dim insnote">The chat days before ' + esc(insDay(noCost)) +
      ' have tokens only (the transcripts keep no cost): switch to Tokens to see them.</p>' : '');
}
