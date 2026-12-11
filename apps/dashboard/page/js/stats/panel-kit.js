import { INS_MON } from '../insights-math.js';
import { insState } from './filters.js';

export const insEmpty = '<p class="dim insnone">No runs in this period.</p>';
export const insDay = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// the bar name of a step: "24 Nov" for a day and a week (its Monday), "Nov" for a month ("Nov 2025" in another year)
export const insStepName = (t, unit, now) => unit !== 'month' ? insDay(t)
  : INS_MON[new Date(t).getMonth()] + (new Date(t).getFullYear() === new Date(now).getFullYear() ? '' : ' ' + new Date(t).getFullYear());
/** Gives the name of the main chart of the view: Spend, Tokens or Plans created. */
export const insChartName = () => (insState.insMetric === 'tokens' ? 'Tokens' : insState.insMetric === 'plans' ? 'Plans created' : 'Spend');
