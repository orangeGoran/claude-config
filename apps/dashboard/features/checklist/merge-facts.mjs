// The GitHub facts of the open PRs for the merge queues (merge-queue.mjs): conflicts, checks, review and changed files.
// One GraphQL call per project reads all its PRs (1 point of the limit of 5000 per hour; the REST API needs three
// calls per PR). When GitHub refuses GraphQL, the facts are "not known" and no PR is called ready.

/** The facts are read again after this time (ms), or after UNKNOWN_MS while GitHub still computes a conflict. */
export const FACTS_TTL = 60000;
const UNKNOWN_MS = 15000;
/** Facts older than this (ms) are not known any more: a failed read never keeps a PR "Ready". */
export const FACTS_OLD = 5 * 60000;
/** The most PRs in one call. */
const CALL_MAX = 30;

/** Gives the GraphQL query for the PR `numbers`. One answer has the first 100 files and checks of each PR. */
export function factsQuery(numbers) {
  return 'query($owner:String!,$name:String!){repository(owner:$owner,name:$name){' + numbers.map((n) => 'p' + n + ':pullRequest(number:' + n + '){...f}').join(' ') +
    '}} fragment f on PullRequest{number state isDraft isCrossRepository headRefOid baseRefName mergeable reviewDecision files(first:100){nodes{path}}' +
    ' commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{__typename ...on CheckRun{name status conclusion startedAt}' +
    ' ...on StatusContext{context state createdAt}}}}}}}}';
}

/**
 * Gives the facts of one `pullRequest` node: `{ number, state, draft, fork, head, base, mergeable, changesRequested,
 * files, checks, failed, running }`. `checks` counts the checks, `failed` has the names of the red ones, `running`
 * counts those that did not end. A check that ran again counts one time, by its newest run.
 */
export function factsOf(d) {
  const nodes = d.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes || [];
  const newest = new Map();
  for (const c of nodes) {
    const name = c.name || c.context, at = c.startedAt || c.createdAt || '';
    // a run that has not started has no time: it is the newest
    const old = newest.get(name);
    if (!old || !at || (old.at && at >= old.at)) newest.set(name, { c, at });
  }
  const failed = [];
  let running = 0;
  for (const [name, { c }] of newest) {
    if (c.__typename === 'StatusContext' ? /PENDING|EXPECTED/.test(c.state) : c.status !== 'COMPLETED') running++;
    else if (!/^(SUCCESS|NEUTRAL|SKIPPED)$/.test(c.__typename === 'StatusContext' ? c.state : c.conclusion)) failed.push(name);
  }
  return { number: d.number, state: d.state, draft: !!d.isDraft, fork: !!d.isCrossRepository, head: d.headRefOid, base: d.baseRefName,
    mergeable: d.mergeable, changesRequested: d.reviewDecision === 'CHANGES_REQUESTED', files: (d.files?.nodes || []).map((f) => f.path),
    checks: newest.size, failed, running };
}

/**
 * Builds the reader. `gh(proj, args)` and `ghProblem(text)` are the server functions, `now()` gives the time (ms).
 * Returns `{ factsFor(proj, repo, prs), settle() }`. factsFor() answers at once from memory, and starts a read when a
 * PR of `prs` (`[{ number, head }]`, `head` the commit of the PR list or null) is new, has a new head, or is due. It
 * gives `{ facts: Map number -> facts, error }`; a PR with no good, fresh facts for its head is not in the map.
 * settle() waits for the running reads (for tests).
 */
export function mergeFacts({ gh, ghProblem, now = Date.now }) {
  const cache = new Map();   // repo -> { at, facts, error, loading, asked }
  const read = async (proj, repo, numbers) => {
    const [owner, name] = repo.split('/');
    const facts = new Map();
    for (let i = 0; i < numbers.length; i += CALL_MAX) {
      const r = await gh(proj, ['api', 'graphql', '-f', 'owner=' + owner, '-f', 'name=' + name, '-f', 'query=' + factsQuery(numbers.slice(i, i + CALL_MAX))]);
      if (!r.ok) return { error: ghProblem(r.output) };
      let rows;
      try { rows = Object.values(JSON.parse(r.out).data.repository).filter(Boolean).map(factsOf); } catch { return { error: 'gh gave no PR data' }; }
      for (const f of rows) facts.set(f.number, f);
    }
    return { facts };
  };
  const factsFor = (proj, repo, prs) => {
    if (!repo || !prs.length) return { facts: new Map(), error: '' };
    const k = repo.toLowerCase();
    let c = cache.get(k);
    if (!c) cache.set(k, c = { at: 0, tried: 0, facts: new Map(), error: '', loading: null, asked: '' });
    const fits = (p) => { const f = c.facts.get(p.number); return !!f && (!p.head || f.head === p.head); };
    const asked = prs.map((p) => p.number + '@' + (p.head || '')).sort().join();
    const age = now() - c.tried;
    const wait = !c.error && prs.some((p) => (c.facts.get(p.number) || {}).mergeable === 'UNKNOWN') ? UNKNOWN_MS : FACTS_TTL;
    if (!c.loading && (asked !== c.asked || age >= wait)) {
      c.asked = asked;
      c.loading = read(proj, repo, prs.map((p) => p.number)).catch(() => ({ error: 'gh gave no PR data' })).then((r) => {
        c.tried = now();
        if (r.facts) Object.assign(c, { at: c.tried, facts: r.facts });
        Object.assign(c, { error: r.error || '', loading: null });
      });
    }
    const fresh = now() - c.at < FACTS_OLD;
    return { facts: new Map(fresh ? prs.filter(fits).map((p) => [p.number, c.facts.get(p.number)]) : []), error: c.error };
  };
  return { factsFor, settle: () => Promise.all([...cache.values()].map((c) => c.loading)) };
}
