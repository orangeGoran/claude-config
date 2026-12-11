/** The server context keys used by Insights. */
export const INSIGHTS_NEEDS = ['insightsBody', 'redact', 'json'];

/** Builds the Insights route. */
export function insightsRoutes(ctx) {
  const { insightsBody, redact, json } = ctx;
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
  ];
  return { routes };
}
