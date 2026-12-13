import path from 'node:path';
import { readFileSync } from 'node:fs';
import { cachedRunStatsText } from './run-stats.mjs';
import { cachedRunChange } from './run-change.mjs';

/** The server context keys used by Insights. */
export const INSIGHTS_NEEDS = ['insightsBody', 'redact', 'json', 'text', 'safeName', 'gh'];

/** Builds the Insights routes: the Insights page data and the usage of one run (📊 Usage). */
export function insightsRoutes(ctx) {
  const { insightsBody, redact, json, text, safeName, gh } = ctx;
  // project + slug -> { stamp, at, text } or a running build: a big log is parsed once per change, in a worker thread (cachedRunStatsText())
  const runUsageCache = new Map();
  // project + slug -> the size of the run's PR (run-change.mjs), so the 5 s reload of the pane asks GitHub at most every 5 minutes
  const runChangeCache = new Map();
  const routes = [
  { method: 'GET', path: '/api/insights', handler: async ({ res }) => {
    // the body is built before the headers, so a read error gives a clean 500; its message can hold a path, so it stays in the log
    let body;
    try { body = insightsBody(); } catch (e) {
      console.log('insights: ' + redact(String(e.message || e)));
      return json(res, 500, { error: 'Cannot read the run log or the plan files. See the server log.' });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(body);
  } },
  { method: 'GET', path: '/api/run-usage', handler: async ({ res, url, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    // ?format=json gives { stats, notes } for the page view; the default stays Markdown
    const format = url?.searchParams.get('format') === 'json' ? 'json' : 'md';
    let body;
    const reportFile = path.join(proj.autoRunsDir, slug + '.md');
    try {
      body = await cachedRunStatsText(runUsageCache, proj.name + '/' + slug + '#' + format, {
        logFile: path.join(proj.autoRunsDir, slug + '.log'), reportFile, format,
      });
    } catch (e) {
      console.log('run-usage: ' + redact(String(e.message || e)));
      return json(res, 500, { error: 'Cannot read the run log. See the server log.' });
    }
    // the JSON view also gets the size of the run's PR ({ change }); a missing PR or a failed read only leaves it out
    if (format === 'json') body = await withChange(body, proj, slug, reportFile);
    return text(res, body);
  } },
  ];
  async function withChange(body, proj, slug, reportFile) {
    let data, reportText;
    try { data = JSON.parse(body); reportText = readFileSync(reportFile, 'utf8'); } catch { return body; }
    if (!data || !data.stats) return body;
    const change = await cachedRunChange(runChangeCache, proj.name + '/' + slug, { gh, proj, reportText });
    return change ? JSON.stringify({ ...data, change }) : body;
  }
  return { routes };
}
