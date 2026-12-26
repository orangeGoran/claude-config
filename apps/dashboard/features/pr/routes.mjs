// The route module of the GitHub rows: the PR panel (the PR, its diff, pictures and files, the PR actions), the local
// changes of a plan's worktree with Push and Discard, the read of a group's GitHub Projects board and the trusted PO
// logins. The server gives its functions and paths in through the context (`server.mjs`, `CTX`); the PR list cache, `gh`
// and `gitRaw` stay in the server.
// Pure helpers: ../../core/board.mjs, ./pr-images.mjs, ../checklist/questions.mjs. Guide: docs/plans-dashboard.md
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { counted, ghName } from '../../core/request-log.mjs';
import { createHash } from 'node:crypto';
import { repoOf } from '../../core/groups.mjs';
import { checkLogins } from '../checklist/questions.mjs';
import { parseRef, sprintOverlaps, SPRINT_NAME_RE } from '../sprints/sprints.mjs';
import { boardArgs, boardColumns, boardItems, BOARD_ITEMS_MAX } from '../../core/board.mjs';
import { prImageTarget, attachmentUrl, imageType, readImage, imageCache, PR_IMAGE_MAX, PR_IMAGE_CACHE_MAX } from './pr-images.mjs';
import { stackedOnOf, finalBaseOf, bodyStackedOn, stackHoldText, baseMergeText, STACK_PR_JQ, STACK_HEAD_JQ, STACK_COMPARE_JQ } from './stack-hold.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const GITHUB_NEEDS = ['json', 'planPost', 'safeName', 'allProjects', 'tilde', 'ENV', 'prLists', 'groupChatProj', 'gh', 'ghProblem', 'PR_TTL', 'refreshPrList', 'prsFor', 'issuesUrlFor', 'buttonMerged', 'pullRoot', 'loadConductor', 'sprintsLoad', 'saveQuestionSettings', 'gitRaw', 'localLocks', 'launchNow', 'extWorktree', 'worktreeOf', 'pipelineBase', 'planBase', 'chats', 'parkedWorking', 'pipelineLive', 'prUpdateHeld', 'listOpenPrs', 'historyNow', 'chatNow', 'PROJECT_CHAT', 'chatCommitOffer'];

// task-list boxes ("- [ ] …") in order, skipping fenced code and HTML comments — the same ones the page draws
// The page drops each comment (`<!--` … `-->`, also over several lines) before it draws, so the text before an
// open `<!--` and the text after its `-->` join into one visible line. That joined line is a box when it starts
// like one.
// Each answer is { line, at }: the line and the column of the visible box's `[`, so a tick never changes a
// bracket inside a comment on the same line.
export const taskLines = (body) => {
  const out = []; let fence = false, comment = null;   // comment: the visible characters before an open <!--
  body.split('\n').forEach((line, i) => {
    let from = 0, head = [];
    if (comment) {
      const end = line.indexOf('-->');
      if (end < 0) return;
      head = comment; from = end + 3; comment = null;
    } else {
      if (/^\s*```/.test(line)) { fence = !fence; return; }
      if (fence) return;
    }
    // the characters of the line outside comments, each with its line and column
    const chars = [...head];
    let k = from, open = false;
    while (k < line.length) {
      if (line.startsWith('<!--', k)) {
        const e = line.indexOf('-->', k + 4);
        if (e < 0) { open = true; break; }
        k = e + 3; continue;
      }
      chars.push({ line: i, at: k, c: line[k] }); k++;
    }
    if (open) { comment = chars; return; }
    const m = chars.map((x) => x.c).join('').match(/^(\s*(?:[-*]|\d+[.)])\s+)\[[ xX]\]/);
    if (m) out.push({ line: chars[m[1].length].line, at: chars[m[1].length].at });
  });
  return out;
};

/**
 * Makes the GitHub area of one server from the server context `ctx` (the keys of GITHUB_NEEDS).
 * Gives an object with these keys:
 * - `routes`: the twelve rows of the PR panel, the local changes, the board and the trusted PO logins for `ROUTES`.
 * - `prDetail(proj, number)`: the PR of the PR tab, with its checks, merge methods and `behindBy`.
 * - `prImage(proj, n, src)`: one picture of a PR body, as `{ code, im }`.
 * - `prAction(proj, b)`: one PR action, then a fresh read of the PR list.
 * - `runPrAction(proj, b)`: one PR action, with no read of the PR list.
 * - `stackHold(proj, n, head)`: the text that holds the merge of a stacked PR at the commit `head`, or null.
 * - `readBoard(group, column)`: the columns of the group's board, or the items of one column, as `{ code, body }`.
 * - `localFor(proj, slug, since)`: the local changes of a plan's worktree, or the files that a project chat changed.
 * - `localFile(proj, slug, file)`: one worktree file as it is on disk.
 * - `localPush(proj, slug, b)`, `localDiscard(proj, slug, b)`: Push and Discard of the local changes.
 */
export function githubRoutes(ctx) {
  // a full commit sha
  const SHA = /^[0-9a-f]{40}$/;

  // ---------- pull requests ----------
  /** Runs `gh` like gh(), but keeps the answer as bytes (a Buffer), for pictures. */
  const ghBytes = (proj, args) =>
    new Promise((resolve) => {
      execFile('gh', args, { cwd: proj.root, env: ctx.ENV, timeout: 30000, maxBuffer: PR_IMAGE_MAX + 1024 * 1024, encoding: 'buffer' },
        counted(ghName(args), (err, stdout, stderr) => resolve(err
          ? { ok: false, output: String(stderr || err.message).trim() || 'gh failed' }
          : { ok: true, out: stdout })));
    });
  // GitHub refuses the whole-PR diff above 300 files (HTTP 406). The files list goes up to 3000
  // files, each with its own patch (none for binary or very large files), so the page gets the
  // same unified diff text, put together file by file.
  async function prDiffFromFiles(proj, n) {
    const r = await ctx.gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/pulls/' + n + '/files?per_page=100',
      '--jq', '.[] | {filename, previous_filename, status, patch, changes}']);
    if (!r.ok) return r;
    const out = [];
    for (const line of r.out.split('\n')) {
      if (!line.trim()) continue;
      const f = JSON.parse(line), old = f.previous_filename || f.filename;
      out.push('diff --git a/' + old + ' b/' + f.filename);
      if (f.status === 'added') out.push('new file mode 100644');
      else if (f.status === 'removed') out.push('deleted file mode 100644');
      else if (f.status === 'renamed') out.push('rename from ' + old, 'rename to ' + f.filename);
      if (f.patch) out.push('--- a/' + old, '+++ b/' + f.filename, f.patch);
      else if (f.changes) out.push('GitHub sends no patch for this file');
    }
    return { ok: true, diff: out.join('\n') + '\n' };
  }

  // ---------- board: a column of a group's GitHub Projects board (gh CLI) ----------
  // The conductor reads one column with dash board to propose a sprint from it. The board is read only when someone asks
  // (never on a timer); the checklist never reads it. Pure helpers: board.mjs. Guide: docs/plans-dashboard.md, "Sprints".

  /**
   * The cache of the board reads: `<group>|<board>|<column lower case>` (or `<group>|<board>|` for the columns) ->
   * `{ at, value, loading }`. It holds only the parsed gh result (the columns, or the gh items), for PR_TTL.
   */
  const boardCache = {};
  /** The column of a board read: 1 to 60 characters, no `"`, no `\` and no line end (it goes into the gh query). */
  const BOARD_COLUMN_RE = /^[^"\\\r\n]{1,60}$/;
  /**
   * Gives the error text of a failed board read: the update hint when gh does not know `--query` (an old gh), the scope
   * hint when gh names the project scope, else ghProblem().
   */
  const boardProblem = (out) => (/unknown flag: --query/i.test(out) ? 'gh is too old for board columns: update gh (it needs project item-list --query)'
    : /read:project/i.test(out) || (/\bproject\b/i.test(out) && /scope/i.test(out))
      ? 'gh needs the project scope: run gh auth refresh -s read:project' : ctx.ghProblem(out));
  /**
   * Reads the board with `gh <args>` in the folder of `proj`, once at a time per cache `key` (two calls during a read
   * share its promise), and gives `{ ok: true, value }` or `{ ok: false, error }`. `parse` turns the gh JSON into the
   * value to keep, or `{ error }`. A good value is kept for PR_TTL; a failed read is not kept.
   */
  const boardRead = (key, proj, args, parse) => {
    const now = Date.now();
    for (const k of Object.keys(boardCache)) if (!boardCache[k].loading && now - boardCache[k].at > ctx.PR_TTL) delete boardCache[k];
    const c = boardCache[key];
    if (c && c.loading) return c.loading;
    if (c) return Promise.resolve({ ok: true, value: c.value });
    const e = boardCache[key] = { at: 0, value: null, loading: null };
    const drop = (error) => { if (boardCache[key] === e) delete boardCache[key]; return { ok: false, error }; };
    return e.loading = ctx.gh(proj, args).catch((x) => ({ ok: false, output: String(x.message) })).then((r) => {
      e.loading = null;
      if (!r.ok) return drop(boardProblem(r.output));
      let v = null;
      try { v = parse(JSON.parse(r.out)); } catch {}
      if (!v || v.error) return drop((v && v.error) || 'gh gave no board data');
      e.at = Date.now();
      e.value = v;
      return { ok: true, value: v };
    });
  };
  /**
   * Reads the GitHub Projects board of `group` (GET /api/board, plan 3c-2). With no `column` (null): `{ board, columns }`.
   * With a column: `{ board, column, items, skipped, full }` (boardItems()), where `project` and `alsoIn` come from the
   * registry and the sprint files of now, also when the gh items come from the cache. The column is checked as sent
   * (a line end anywhere gives 400 `bad column`), then used without its outer spaces. Returns `{ code, body }`.
   */
  const readBoard = async (group, column) => {
    const no = (code, error) => ({ code, body: { error } });
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    if (column != null && (!BOARD_COLUMN_RE.test(column) || !column.trim())) return no(400, 'bad column');
    if (column != null) column = column.trim();
    const board = ctx.loadConductor(group).board;
    if (!board) return no(409, 'no board for ' + group + ': set it in the conductor bar or with dash board ' + group + ' --set <owner>/<number>');
    // the registry members of the group, as conductorState() reads them; gh runs in the folder of the first GitHub repo
    const members = ctx.allProjects().filter((p) => p.group === group && repoOf(p.issuesUrl));
    if (!members.length) return no(409, 'no GitHub repo in ' + group);
    const proj = members[0];
    const cols = await boardRead(group + '|' + board + '|', proj, boardArgs(board), boardColumns);
    if (!cols.ok) return no(502, cols.error);
    if (column == null) return { code: 200, body: { board, columns: cols.value.map((name) => ({ name })) } };
    // the board's own spelling of the column: it matches the checked column without case and without outer spaces (the
    // route trims the asked column), so it has no `"` either
    const name = cols.value.find((c) => c.trim().toLowerCase() === column.toLowerCase());
    if (!name) return no(400, 'no column ' + column + ': the columns are ' + cols.value.join(', '));
    // the cache keeps only the fields that boardItems() reads, not the issue bodies
    const slim = (it) => (it && typeof it === 'object' ? {
      title: it.title, priority: it.priority, size: it.size,
      content: it.content && typeof it.content === 'object'
        ? { type: it.content.type, repository: it.content.repository, number: it.content.number, title: it.content.title } : null,
    } : null);
    const read = await boardRead(group + '|' + board + '|' + name.toLowerCase(), proj, boardArgs(board, name),
      (v) => (v && Array.isArray(v.items) ? { items: v.items.slice(0, BOARD_ITEMS_MAX + 1).map(slim) } : { error: 'gh gave no item list' }));
    if (!read.ok) return no(502, read.error);
    const projects = members.map((p) => ({ name: p.name, repo: repoOf(p.issuesUrl).toLowerCase() }));
    const others = ctx.sprintsLoad(group).map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
    // the proposed and active sprints that hold the ticket; `maybe` when a sprint names only the bare #<n> (3c D18)
    const overlapsOf = (ref) => {
      const t = parseRef(ref);
      if (!t) return [];
      return ((sprintOverlaps('', [t], others)[0] || {}).sprints || []).map((s) => ({ name: s.name, status: s.status, maybe: !!s.may }));
    };
    return { code: 200, body: { board, column: name, ...boardItems(read.value, projects, overlapsOf) } };
  };

  // ---------- the PR tab ----------
  // the merge methods a repo allows and the viewer's default, read once per server run
  const repoMerge = {};
  const mergeSettings = async (proj) => {
    if (!repoMerge[proj.root]) {
      const r = await ctx.gh(proj, ['repo', 'view', '--json',
        'mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed,viewerDefaultMergeMethod,viewerPermission']);
      if (!r.ok) return { methods: ['merge'], default: 'merge' };
      const m = JSON.parse(r.out);
      repoMerge[proj.root] = {
        methods: [m.mergeCommitAllowed && 'merge', m.squashMergeAllowed && 'squash', m.rebaseMergeAllowed && 'rebase'].filter(Boolean),
        default: String(m.viewerDefaultMergeMethod || 'MERGE').toLowerCase(),
        admin: m.viewerPermission === 'ADMIN',   // may merge past the branch rules (--admin)
      };
    }
    return repoMerge[proj.root];
  };
  // The same fields as `gh pr view --json`, read with the REST API. Used when GitHub refuses
  // GraphQL (its rate limit is shared with other tools and agents), so the PR tab still opens.
  // REST has no "review required": reviewDecision is only APPROVED, CHANGES_REQUESTED or null.
  const prViewRest = async (proj, n) => {
    const p = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n]);
    if (!p.ok) return p;
    const d = JSON.parse(p.out), sha = d.head.sha;
    const [runs, status, reviews] = await Promise.all([
      ctx.gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/commits/' + sha + '/check-runs?per_page=100',
        '--jq', '.check_runs[] | {__typename: "CheckRun", name, status: (.status | ascii_upcase), conclusion: ((.conclusion // "") | ascii_upcase)}']),
      ctx.gh(proj, ['api', 'repos/{owner}/{repo}/commits/' + sha + '/status',
        '--jq', '.statuses[] | {__typename: "StatusContext", context, state: (.state | ascii_upcase)}']),
      ctx.gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/pulls/' + n + '/reviews?per_page=100', '--jq', '.[] | {user: .user.login, state}'])]);
    const rows = (r) => r.ok ? r.out.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
    const last = {};   // each reviewer's newest approve or change request counts, as on GitHub
    for (const v of rows(reviews)) if (v.state === 'APPROVED' || v.state === 'CHANGES_REQUESTED') last[v.user] = v.state;
    const votes = Object.values(last);
    return { ok: true, pr: {
      number: d.number, title: d.title, body: d.body || '', url: d.html_url, isDraft: d.draft,
      state: d.merged_at ? 'MERGED' : d.state === 'open' ? 'OPEN' : 'CLOSED',
      baseRefName: d.base.ref, headRefName: d.head.ref, headRefOid: sha,
      mergeable: d.mergeable === true ? 'MERGEABLE' : d.mergeable === false ? 'CONFLICTING' : 'UNKNOWN',
      mergeStateStatus: String(d.mergeable_state || 'unknown').toUpperCase(),
      additions: d.additions, deletions: d.deletions, changedFiles: d.changed_files, commits: d.commits,
      reviewDecision: votes.includes('CHANGES_REQUESTED') ? 'CHANGES_REQUESTED' : votes.includes('APPROVED') ? 'APPROVED' : null,
      statusCheckRollup: [...rows(runs), ...rows(status)] } };
  };
  const prDetail = async (proj, number) => {
    const r = await ctx.gh(proj, ['pr', 'view', String(number), '--json',
      'number,title,body,state,isDraft,url,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,additions,deletions,changedFiles,commits,reviewDecision,statusCheckRollup']);
    let pr;
    if (r.ok) pr = JSON.parse(r.out);
    else {
      const rest = await prViewRest(proj, String(number));
      if (!rest.ok) return r;
      pr = rest.pr;
    }
    const checks = { passed: 0, failed: [], running: 0 };
    for (const c of pr.statusCheckRollup || []) {
      const st = c.__typename === 'StatusContext'
        ? (c.state === 'SUCCESS' ? 'passed' : /PENDING|EXPECTED/.test(c.state) ? 'running' : 'failed')
        : (c.status !== 'COMPLETED' ? 'running' : /SUCCESS|NEUTRAL|SKIPPED/.test(c.conclusion) ? 'passed' : 'failed');
      if (st === 'failed') checks.failed.push(c.name || c.context);
      else checks[st]++;
    }
    const { statusCheckRollup, commits, ...rest } = pr;
    // commits on the base that the PR does not have yet: the "Merge <base> in" button shows when > 0
    const [merge, behind] = await Promise.all([mergeSettings(proj), pr.state !== 'OPEN' ? null
      : ctx.gh(proj, ['api', 'repos/{owner}/{repo}/compare/' + pr.headRefOid + '...' + pr.baseRefName, '--jq', '.ahead_by'])]);
    const behindBy = behind && behind.ok ? (parseInt(behind.out, 10) || 0) : null;
    return { ok: true, pr: { ...rest, commits: typeof commits === 'number' ? commits : (commits || []).length, checks, merge, behindBy } };
  };
  // PR pictures (/api/pr-image): the PR's body_html names the signed address of each user-attachments
  // picture. One read per PR for 60 s; a failed read is not kept.
  const prHtmlCache = new Map();   // proj.root + '#' + n -> { at, p }
  /** Gives the `body_html` of PR `n` (a string), or null when gh fails. Kept for 60 s. */
  const prHtml = (proj, n) => {
    const key = proj.root + '#' + n, hit = prHtmlCache.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.p;
    // drop the old reads, so the store does not keep each PR's body_html for the life of the process
    for (const [k, v] of prHtmlCache) if (Date.now() - v.at >= 60000) prHtmlCache.delete(k);
    const p = ctx.gh(proj, ['api', '-H', 'Accept: application/vnd.github.html+json', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '.body_html // ""'])
      .then((r) => {
        if (r.ok) return r.out;
        if (prHtmlCache.get(key)?.p === p) prHtmlCache.delete(key);
        return null;
      });
    prHtmlCache.set(key, { at: Date.now(), p });
    return p;
  };
  // the downloaded user-attachments pictures, for the life of the process (a signed address lives ~5 minutes)
  const prImageCache = imageCache(100, PR_IMAGE_CACHE_MAX);   // proj.root + '#' + n + '#' + id -> { type, data }
  /**
   * Gives one picture of PR `n`: `{ code: 200, im: { type, data } }`, `{ code: 400 }` for an address outside the
   * allow rule, or `{ code: 404 }`. A user-attachments picture must be an <img> of that PR's body_html, also when
   * it is kept already; an own-repo picture comes from the repo that the rule checked.
   */
  const prImage = async (proj, n, src) => {
    const t = prImageTarget(src, (ctx.issuesUrlFor(proj.root).match(/github\.com\/([^/]+\/[^/]+)\/issues\/$/) || [])[1] || '');
    if (!t) return { code: 400 };
    if (t.kind === 'attachment') {
      const html = await prHtml(proj, n);
      const url = html && attachmentUrl(html, t.id);
      if (!url) return { code: 404 };
      const key = proj.root + '#' + n + '#' + t.id;
      const kept = prImageCache.get(key);
      if (kept) return { code: 200, im: kept };
      const im = await readImage(url);
      if (!im) return { code: 404 };
      prImageCache.set(key, im);
      return { code: 200, im };
    }
    // one lookup: the first segment after raw|blob is the ref (plan decision). A ref with '/' (auto/x) is read as
    // ref "auto" and path "x/..."; when that file does not exist the picture shows as a link
    const r = await ghBytes(proj, ['api', '-H', 'Accept: application/vnd.github.raw',
      'repos/' + t.owner + '/' + t.repo + '/contents/' + t.segments.map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(t.ref)]);
    if (!r.ok || r.out.length > PR_IMAGE_MAX) return { code: 404 };
    const type = imageType(r.out);
    return type ? { code: 200, im: { type, data: r.out } } : { code: 404 };
  };
  // After an action the PR list is read again before the answer goes back, so the next poll
  // already has the new state. The old list stays meanwhile: deleting it left every plan of the
  // repo without its PR for a few seconds, and an open PR tab jumped to the plan and back.
  const prAction = async (proj, b) => {
    const r = await runPrAction(proj, b);
    const c = ctx.prLists[proj.root];
    if (c && c.loading) await c.loading;   // a read that started before the action is stale
    await ctx.refreshPrList(proj);
    return r;
  };
  /**
   * Gives the slug of a live run whose run report names `head` as its Base (a stacked run that has no PR yet), or null.
   * Such a run opens its PR on `head` later, so the branch must stay.
   */
  const liveStackedRun = async (proj, head) => {
    let names = [];
    try { names = readdirSync(proj.autoRunsDir); } catch { return null; }
    for (const n of names) {
      if (!n.endsWith('.md')) continue;
      const slug = n.slice(0, -3);
      if (!ctx.safeName(slug) || 'auto/' + slug === head) continue;
      let text = '';
      try { text = readFileSync(path.join(proj.autoRunsDir, n), 'utf8'); } catch { continue; }
      if (ctx.planBase(text) === head && await ctx.pipelineLive(proj, slug)) return slug;
    }
    return null;
  };
  /**
   * Tells if a branch must stay on GitHub because an open PR uses it as its base (GitHub closes such a PR when the
   * branch goes), or a live stacked run with no PR yet names it as its Base. Returns the note to show when the branch
   * stays, or null when it can go. A failed read keeps it.
   */
  const keepNote = async (proj, head) => {
    if (!head) return 'Kept the branch on GitHub: cannot read the PRs that use it as their base.';
    const r = await ctx.listOpenPrs(proj, head);
    if (!r.ok) return 'Kept the branch on GitHub: cannot read the PRs that use it as their base.';
    const on = r.prs.find((x) => x && x.state === 'OPEN' && x.baseRefName === head);
    if (on) return 'Kept the branch on GitHub: PR #' + on.number + ' uses it as its base.';
    const live = await liveStackedRun(proj, head);
    return live ? 'Kept the branch on GitHub: the live run of plan ' + live + ' uses it as its base.' : null;
  };
  /**
   * The Merge guard of a stacked PR. Reads PR #`n` of `proj` fresh from GitHub and gives the refusal text when it is
   * stacked on a parent PR that is not merged, or that merged but whose merge commit is not in the reviewed head `head`
   * (40 hex). Gives null when the PR is not stacked: a head that is not `auto/<slug>`, a fork head, or an old stacked
   * PR whose base is an `auto/` branch (its merge goes into the parent branch). The parent numbers come from the
   * `- **Stacked on**:` line of the run report and the Stacked on paragraph of the PR body; each number can only add a hold.
   */
  const stackHold = async (proj, n, head) => {
    const cannot = 'Cannot read PR #' + n + ': try the merge again.';
    const r = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', STACK_HEAD_JQ]);
    let pr = null;
    try { pr = r.ok ? JSON.parse(r.out) : null; } catch {}
    if (!pr || typeof pr !== 'object' || typeof pr.headRefName !== 'string') return cannot;
    const s = /^auto\/(.+)$/.exec(pr.headRefName);
    if (!s || !ctx.safeName(s[1])) return null;
    const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
    if (!same(pr.headRepo, pr.baseRepo)) return null;   // a fork (or no repo fields): no hold
    if (typeof pr.baseRefName === 'string' && pr.baseRefName.startsWith('auto/')) return null;   // an old stacked PR (before D15)
    let text = '';
    try { text = readFileSync(path.join(proj.autoRunsDir, s[1] + '.md'), 'utf8'); } catch {}
    const parents = [...new Set([stackedOnOf(text), bodyStackedOn(pr.body)].filter((x) => x !== null))];
    for (const m of parents) {
      const p = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + m, '--jq', STACK_PR_JQ]);
      let parent = null;
      try { parent = p.ok ? JSON.parse(p.out) : null; } catch {}
      const hold = stackHoldText(m, parent, finalBaseOf(text));
      if (hold) return hold;
      const sha = String(parent.merge_commit_sha ?? '');
      if (!/^[0-9a-f]{40}$/.test(sha)) return baseMergeText(m, {});
      const c = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/compare/' + sha + '...' + head, '--jq', STACK_COMPARE_JQ]);
      let compare = null;
      try { compare = c.ok ? JSON.parse(c.out) : null; } catch {}
      const late = baseMergeText(m, compare);
      if (late) return late;
    }
    return null;
  };
  const runPrAction = async (proj, b) => {
    const n = String(b.number);
    if (!/^\d{1,7}$/.test(n)) return { ok: false, output: 'Bad PR number.' };
    if (b.action === 'ready') return ctx.gh(proj, ['pr', 'ready', n]);
    if (b.action === 'draft') return ctx.gh(proj, ['pr', 'ready', n, '--undo']);
    if (b.action === 'close') {
      let note = null;
      if (b.deleteBranch) {
        const v = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{headRefName: .head.ref}']);
        let head = null;
        try { head = v.ok ? JSON.parse(v.out).headRefName : null; } catch {}
        note = await keepNote(proj, typeof head === 'string' ? head : null);
      }
      const c = await ctx.gh(proj, ['pr', 'close', n, ...(b.deleteBranch && !note ? ['--delete-branch'] : [])]);
      return c.ok && note ? { ...c, notes: [note] } : c;
    }
    if (b.action === 'merge') {
      if (!['merge', 'squash', 'rebase'].includes(b.method)) return { ok: false, output: 'Unknown merge method.' };
      if (!/^[0-9a-f]{40}$/.test(String(b.head))) return { ok: false, output: 'Bad head commit.' };
      // a stacked PR waits for its parent PR and for the parent's merge commit (stack-hold.mjs)
      const hold = await stackHold(proj, n, b.head);
      if (hold) return { ok: false, output: hold };
      // GitHub refuses when someone pushed after the page loaded, so what you reviewed is what merges
      // marked before the merge: the watcher then leaves the pull to this button (no two pulls at once)
      const mark = proj.root + '#' + n;
      ctx.buttonMerged.set(mark, Date.now());
      const m = await ctx.gh(proj, ['pr', 'merge', n, '--' + b.method, '--match-head-commit', b.head, ...(b.admin ? ['--admin'] : [])]);
      if (!m.ok) { ctx.buttonMerged.delete(mark); return m; }
      const v = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{baseRefName: .base.ref, headRefName: .head.ref}']);
      // the merge is done: a bad answer here gives notes, never an error
      let read = {};
      try { read = v.ok ? JSON.parse(v.out) || {} : {}; } catch {}
      const base = read.baseRefName;
      const head = typeof read.headRefName === 'string' ? read.headRefName : null;
      const notes = [];
      // not `gh pr merge --delete-branch`: it also deletes the local branch, which the run's worktree has checked out
      const keep = b.deleteBranch ? await keepNote(proj, head) : null;
      if (keep) notes.push(keep);
      else if (b.deleteBranch && head) {
        const d = await ctx.gh(proj, ['api', '-X', 'DELETE',
          'repos/{owner}/{repo}/git/refs/heads/' + head.split('/').map(encodeURIComponent).join('/')]);
        notes.push(d.ok ? 'Deleted the branch on GitHub.' : 'Could not delete the branch on GitHub: ' + d.output);
      }
      notes.push(await ctx.pullRoot(proj, base));
      return { ok: true, notes };
    }
    if (b.action === 'task') {
      // read the body fresh, so a tick never overwrites an edit made on GitHub since the page loaded
      const r = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{body: (.body // "")}']);
      if (!r.ok) return r;
      const lines = JSON.parse(r.out).body.split('\n');
      const tasks = taskLines(lines.join('\n'));
      const t = tasks[+b.index];
      if (tasks.length !== +b.count || t == null || /[xX]/.test(lines[t.line][t.at + 1]) !== !!b.was)
        return { ok: false, output: 'The PR description changed on GitHub since this page loaded it. It is reloaded now — tick the box again.' };
      lines[t.line] = lines[t.line].slice(0, t.at) + (b.was ? '[ ]' : '[x]') + lines[t.line].slice(t.at + 3);
      return ctx.gh(proj, ['pr', 'edit', n, '--body-file', '-'], lines.join('\n'));
    }
    return { ok: false, output: 'Unknown action.' };
  };

  // ---------- local changes: what the worktree has that the PR on GitHub does not ----------
  // The chat's agent edits, commits and merges in the plan's worktree, and Files changed read
  // only the PR from GitHub, so none of it showed until a push. This is the worktree (uncommitted
  // and untracked files too) against the PR's head commit, and against the base for the
  // whole-branch view.
  // Files changed from the local repo: the PR's commits are usually here already (the pipeline
  // made them), and git answers in milliseconds where the GitHub diff took seconds. null when a
  // commit is missing here: the caller asks GitHub. For an open PR the base is the newer of GitHub's
  // base commit and origin/<base> (merge-base of all three), so a base merged into the branch since
  // adds nothing. A merged or closed PR uses only GitHub's base commit: after a merge commit
  // origin/<base> holds the PR's head, and the diff came out empty.
  const hasCommit = async (root, sha) => SHA.test(sha || '') && (await ctx.gitRaw(root, ['cat-file', '-e', sha + '^{commit}'])).ok;
  // a PR made elsewhere is not here yet: fetch it in the background (GitHub answers this time,
  // git every time after), at most once a minute per PR head so an offline Mac does not retry each poll
  const prFetchAt = new Map();
  const fetchPr = (proj, pr) => {
    const k = proj.root + ' ' + pr.head;
    if (Date.now() - (prFetchAt.get(k) || 0) < 60000) return;
    prFetchAt.set(k, Date.now());
    ctx.gitRaw(proj.root, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', 'origin',
      'refs/pull/' + pr.number + '/head', pr.base]);
  };
  const localPrDiff = async (proj, n) => {
    const pr = Object.values((ctx.prLists[proj.root] || {}).allByBranch || {}).find((x) => String(x.number) === n);
    if (!pr) return null;
    if (!(await hasCommit(proj.root, pr.head)) || !(await hasCommit(proj.root, pr.baseSha))) { fetchPr(proj, pr); return null; }
    const tip = pr.state === 'OPEN' ? await ctx.gitRaw(proj.root, ['rev-parse', '--verify', '--quiet', 'origin/' + pr.base + '^{commit}']) : { ok: false };
    const mb = await ctx.gitRaw(proj.root, ['merge-base', pr.head, pr.baseSha, ...(tip.ok ? [tip.out.trim()] : [])]);
    if (!mb.ok) return null;
    const d = await ctx.gitRaw(proj.root, ['diff', '--no-color', '--no-ext-diff', '-M', mb.out.trim(), pr.head]);
    return d.ok ? { ok: true, diff: d.out, local: true } : null;
  };
  const localPrFile = async (proj, sha, file) => {
    if (!(await hasCommit(proj.root, sha))) return null;
    const r = await ctx.gitRaw(proj.root, ['show', sha + ':' + file]);
    return r.ok ? { ok: true, text: r.out, local: true } : null;
  };
  const UNTRACKED_MAX = 100, UNTRACKED_AT_ONCE = 8;
  const localFetchAt = new Map();   // worktree -> when it last fetched the PR's head
  /**
   * Gives the base of a pipeline run: the Base line of its report `<autoRunsDir>/<slug>.md` when the
   * value is the launcher's base or sprint/<name> (SPRINT_NAME_RE), else the launcher's base.
   * A stacked run (--stack-on) gives its Base auto/<parent slug> when that name is a good branch
   * name (not the run's own branch) and its `- **Final base**:` line is the launcher's base or
   * sprint/<name>. A missing report or a report with no Base line (an old run) gives the launcher's base.
   */
  const runBase = (proj, slug) => {
    const fallback = ctx.pipelineBase(proj);
    let text = '';
    try { text = readFileSync(path.join(proj.autoRunsDir, slug + '.md'), 'utf8'); } catch { return fallback; }
    const isBase = (b) => {
      if (b === fallback) return true;
      const m = /^sprint\/(.+)$/.exec(b || '');
      return !!(m && SPRINT_NAME_RE.test(m[1]));
    };
    const b = ctx.planBase(text);
    if (isBase(b)) return b;
    const s = /^auto\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,199})$/.exec(b || '');
    if (!s || s[1].includes('..') || s[1].endsWith('.lock') || s[1] === slug) return fallback;
    // [ \t] and not \s: the value must stand on the Final base line itself, never on the next line
    const fb = /^- \*\*Final base\*\*:[ \t]*`?([^`\s]+)`?[ \t]*\r?$/m.exec(text);
    return fb && isBase(fb[1]) ? b : fallback;
  };
  const localTarget = (proj, slug) => {
    // a project chat of the ⌘N sheet works in the repo root: Files shows the files it changed there
    if (ctx.PROJECT_CHAT.test(slug)) return { chat: true, wt: proj.root, slug };
    const ext = ctx.extWorktree(proj, slug);
    if (ext) {   // a worktree from the worktrees section: its own branch and its PR
      if (!ext.pr || ext.pr.state !== 'OPEN' || !/^[0-9a-f]{40}$/.test(ext.pr.head || '')) return null;
      return { pr: ext.pr, wt: ext.path, branch: ext.branch };
    }
    const branch = 'auto/' + slug, pr = ctx.prsFor(proj)[branch];
    const wt = proj.hasPipeline ? ctx.worktreeOf(proj, slug) : null;
    if (!wt || !existsSync(wt)) return null;
    // a run with no PR yet: only what the worktree changed against its base, nothing to push.
    // The base is the `- **Base**:` line of the run report (auto-pipeline.sh writes the base the
    // worktree started from) when it is the launcher's base or sprint/<name>; else the launcher's base.
    if (!pr) return { pr: null, wt, branch, base: runBase(proj, slug) };
    if (pr.state !== 'OPEN' || !/^[0-9a-f]{40}$/.test(pr.head || '')) return null;
    return { pr, wt, branch };
  };
  /**
   * Gives the files of the project chat `slug` of `proj`, as paths relative to the repo root, in the order the chat named
   * them: each file it changed with Edit, Write, MultiEdit or NotebookEdit, and each path of the `git add` line of a
   * commit offer in its answers (the "Do it" button), which also names the files it changed with a shell command.
   * A file outside the repo root is left out.
   */
  const chatFiles = (proj, slug) => {
    const h = ctx.historyNow(), tr = h.chatTranscript(proj, slug);
    if (!tr) return [];
    const root = proj.root.replace(/\/+$/, '') + '/', out = new Set();
    const add = (f) => {
      const rel = f.startsWith(root) ? f.slice(root.length) : f.startsWith('/') ? '' : f.replace(/^\.\//, '');
      if (rel && !rel.split('/').some((s) => !s || s === '..' || s === '.')) out.add(rel);
    };
    for (const it of h.readTranscript(tr.file, tr.wtPath).items) {
      if (it.k === 'tool' && typeof it.file === 'string') add(it.file);
      else if (it.k === 'agent' && it.text.includes('git add')) {
        const offer = ctx.chatCommitOffer(it.text);
        if (offer) for (const w of offer.add.split(/\s+/).slice(2)) if (w !== '--') add(w);
      }
    }
    return [...out].slice(0, UNTRACKED_MAX);
  };
  /**
   * The Files view of a project chat (read only): the files that the chat changed, compared with the last commit of the
   * repo root from before the chat started. So a change stays in the view after the chat commits it.
   */
  const localChat = async (proj, t) => {
    const { wt } = t;
    const files = chatFiles(proj, t.slug);
    const created = ctx.chatNow().loadChat(proj, t.slug).createdAt;
    const [br, head, at] = await Promise.all([ctx.gitRaw(wt, ['rev-parse', '--abbrev-ref', 'HEAD']), ctx.gitRaw(wt, ['rev-parse', 'HEAD']),
      created ? ctx.gitRaw(wt, ['rev-list', '-1', '--before=' + created, 'HEAD']) : { ok: false, out: '' }]);
    if (!head.ok) return { ok: false, output: 'The repo root has no commit to compare with.' };
    const from = (at.ok && at.out.trim()) || head.out.trim();
    const branch = br.out.trim(), ch = ctx.chats.get(proj.name + '/' + t.slug);
    const base = { ok: true, noPr: true, chat: true, agentBusy: !!(ch && ch.busy), branch, wanted: branch, base: from.slice(0, 7), head: head.out.trim(), ahead: 0, dirty: 0, vsPr: '', vsBase: '' };
    if (!files.length) return base;
    // :(literal) — a file name is never a pattern
    const spec = ['--', ...files.map((f) => ':(literal)' + f)];
    const [d, st, un] = await Promise.all([ctx.gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', '-M', from, ...spec]),
      ctx.gitRaw(wt, ['status', '--porcelain', ...spec]), ctx.gitRaw(wt, ['ls-files', '--others', '--exclude-standard', '-z', ...spec])]);
    if (!d.ok) return { ok: false, output: 'git diff against ' + from.slice(0, 7) + ' failed.' };
    return { ...base, dirty: st.out.split('\n').filter(Boolean).length, vsBase: d.out + await untrackedDiff(wt, un) };
  };
  // the worktree of a run with no PR: its commits and edits against the base, read only
  const localNoPr = async (t) => {
    const { wt } = t;
    const [br, head, st, un, mb] = await Promise.all([
      ctx.gitRaw(wt, ['rev-parse', '--abbrev-ref', 'HEAD']), ctx.gitRaw(wt, ['rev-parse', 'HEAD']),
      ctx.gitRaw(wt, ['status', '--porcelain']), ctx.gitRaw(wt, ['ls-files', '--others', '--exclude-standard', '-z']),
      ctx.gitRaw(wt, ['merge-base', 'origin/' + t.base, 'HEAD'])]);
    if (!mb.ok) return { ok: false, output: 'The worktree has no origin/' + t.base + ' to compare with.' };
    const from = mb.out.trim();
    const [ahead, d] = await Promise.all([ctx.gitRaw(wt, ['rev-list', '--count', from + '..HEAD']),
      ctx.gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', from])]);
    if (!d.ok) return { ok: false, output: 'git diff against ' + t.base + ' failed.' };
    return { ok: true, noPr: true, branch: br.out.trim(), wanted: t.branch, base: t.base, head: head.out.trim(),
      ahead: +ahead.out || 0, dirty: st.out.split('\n').filter(Boolean).length, vsPr: '', vsBase: d.out + await untrackedDiff(wt, un) };
  };
  // git diff leaves out untracked files: each one is a diff against /dev/null (exit 1 = they differ)
  const untrackedDiff = async (wt, un) => {
    const news = un.out.split('\0').filter(Boolean).slice(0, UNTRACKED_MAX), parts = [];
    for (let i = 0; i < news.length; i += UNTRACKED_AT_ONCE)
      parts.push(...await Promise.all(news.slice(i, i + UNTRACKED_AT_ONCE).map((f) =>
        ctx.gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', '--no-index', '--', '/dev/null', f]).then((r) => r.out))));
    return parts.join('');
  };
  const localState = async (proj, slug, t) => {
    if (!t) return { ok: true, none: true };
    if (t.chat) return localChat(proj, t);
    if (!t.pr) return localNoPr(t);
    const { pr, wt } = t;
    // pushed from elsewhere (GitHub, another Mac): the PR's head is not here yet. At most one
    // fetch a minute, so a fetch that fails (offline) is not tried again at every poll.
    if (!(await ctx.gitRaw(wt, ['cat-file', '-e', pr.head + '^{commit}'])).ok && Date.now() - (localFetchAt.get(wt) || 0) > 60000) {
      localFetchAt.set(wt, Date.now());
      await ctx.gitRaw(wt, ['fetch', '--quiet', 'origin', t.branch]);
    }
    const [br, head, ahead, behind, st, un, mb] = await Promise.all([
      ctx.gitRaw(wt, ['rev-parse', '--abbrev-ref', 'HEAD']), ctx.gitRaw(wt, ['rev-parse', 'HEAD']),
      ctx.gitRaw(wt, ['rev-list', '--count', pr.head + '..HEAD']), ctx.gitRaw(wt, ['rev-list', '--count', 'HEAD..' + pr.head]),
      ctx.gitRaw(wt, ['status', '--porcelain']), ctx.gitRaw(wt, ['ls-files', '--others', '--exclude-standard', '-z']),
      ctx.gitRaw(wt, ['merge-base', 'origin/' + pr.base, 'HEAD'])]);
    if (!ahead.ok) return { ok: false, output: 'The PR head ' + pr.head.slice(0, 7) + ' is not in ' + ctx.tilde(wt) + '.' };
    const untracked = await untrackedDiff(wt, un);
    const diff = async (from) => {
      const d = await ctx.gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', from]);
      return d.ok ? d.out + untracked : null;
    };
    const [vsPr, vsBase] = await Promise.all([diff(pr.head), mb.ok ? diff(mb.out.trim()) : null]);
    const ch = ctx.chats.get(proj.name + '/' + slug);
    return { ok: true, branch: br.out.trim(), wanted: t.branch, head: head.out.trim(), prHead: pr.head, number: pr.number,
      ahead: +ahead.out || 0, behind: +behind.out || 0, dirty: st.out.split('\n').filter(Boolean).length,
      agentBusy: !!(ch && ch.busy), vsPr: vsPr ?? '', vsBase: vsBase ?? '',
      baseError: !mb.ok ? 'The worktree has no origin/' + pr.base + ' to compare with.' : vsBase == null ? 'git diff against ' + pr.base + ' failed.' : '' };
  };
  const localSeen = new Map();   // plan key -> { mark, sig } of its last answer
  /**
   * Gives a short text that changes when the answer of localState() for the worktree `t` can change: the branch, the
   * commits, the changed files with their size and times, the base and the PR. It costs 2 git calls, the diffs cost
   * more than 10. Null when the mark cannot say it (git failed, or a submodule has changes): then the diffs are read.
   */
  const localMark = async (t, key) => {
    const { wt, pr } = t;
    const [st, base] = await Promise.all([
      ctx.gitRaw(wt, ['status', '--porcelain=v2', '--branch', '--untracked-files=all', '-z']),
      ctx.gitRaw(wt, ['rev-parse', 'origin/' + (pr ? pr.base : t.base)])]);
    if (!st.ok) return null;
    const files = [], rows = st.out.split('\0');
    for (let i = 0; i < rows.length; i++) {
      const kind = rows[i][0];
      // the number of fields before the path (git status, "Porcelain Format Version 2")
      const skip = { 1: 8, 2: 9, u: 10, '?': 1 }[kind];
      if (!skip) continue;
      const f = rows[i].split(' ');
      if (kind !== '?' && f[2].startsWith('S')) return null;
      files.push(f.slice(skip).join(' '));
      if (kind === '2') i++;   // the next field is the old path of the rename
    }
    const stamps = files.map((f) => { try { const s = lstatSync(path.join(wt, f)); return [s.size, s.mtimeMs, s.ctimeMs, s.mode]; } catch { return 0; } });
    const ch = ctx.chats.get(key);
    return JSON.stringify([wt, st.out, base.out, stamps, t.branch, t.base, pr && [pr.number, pr.head, pr.base], !!(ch && ch.busy)]);
  };
  // the page asks every few seconds; an unchanged answer is one line, not the whole diff again
  const localFor = async (proj, slug, since) => {
    const t = localTarget(proj, slug), key = proj.name + '/' + slug;
    // the mark is read before the diffs: an edit that lands between the two gives another mark at the next poll
    const mark = t && !t.chat ? await localMark(t, key) : null;
    const seen = localSeen.get(key);
    if (since && mark && seen && seen.sig === since && seen.mark === mark) return { ok: true, same: true, sig: since };
    const r = await localState(proj, slug, t);
    const sig = createHash('sha1').update(JSON.stringify(r)).digest('hex');
    if (mark && r.ok) localSeen.set(key, { mark, sig });
    else localSeen.delete(key);
    return sig === since ? { ok: true, same: true, sig } : { ...r, sig };
  };
  // Push and Discard act only on what the page showed: a commit or an edit made since stops them
  const localGuard = async (proj, slug, b) => {
    const t = localTarget(proj, slug);
    if (!t || !t.pr) return { error: 'This plan has no worktree with an open PR.' };
    if ((await localFor(proj, slug, '')).sig !== b.sig)
      return { error: 'The worktree changed since the page showed it. Look at the new changes first, then try again.' };
    const ch = ctx.chats.get(proj.name + '/' + slug);
    if ((ch && ch.busy) || ctx.parkedWorking(proj.name + '/' + slug)) return { error: 'The agent is working. Try again when it has stopped.' };
    if (await ctx.pipelineLive(proj, slug)) return { error: 'A run is working in this plan. Try again when it has stopped.' };
    const [br, head] = await Promise.all([ctx.gitRaw(t.wt, ['rev-parse', '--abbrev-ref', 'HEAD']), ctx.gitRaw(t.wt, ['rev-parse', 'HEAD'])]);
    if (br.out.trim() !== t.branch) return { error: 'The worktree is on ' + br.out.trim() + ', not ' + t.branch + '.' };
    if (head.out.trim() !== b.head) return { error: 'The worktree has a new commit since the page showed it. Look at it first, then try again.' };
    if (b.prHead && b.prHead !== t.pr.head) return { error: 'The PR changed on GitHub since the page loaded it. Reload, then try again.' };
    return t;
  };
  // the lock is taken before the checks: a chat message in between waits for the answer
  const localLocked = async (proj, slug, b, act) => {
    const key = proj.name + '/' + slug;
    if (ctx.localLocks.has(key) || ctx.prUpdateHeld(proj, slug)) return { ok: false, output: 'A Push, Discard or PR update is running in this plan already.' };
    // a run that starts now has no process with the run mark yet, so the live check of localGuard() cannot see it;
    // a resume that checks now sees the lock (resumeRun() of features/launch/routes.mjs)
    if (ctx.launchNow()?.launches.get(key)?.state === 'starting') return { ok: false, output: 'A run is starting in this plan. Try again when it has stopped.' };
    ctx.localLocks.add(key);
    try {
      const t = await localGuard(proj, slug, b);
      return t.error ? { ok: false, output: t.error } : await act(t);
    } finally { ctx.localLocks.delete(key); }
  };
  const localPush = (proj, slug, b) => localLocked(proj, slug, b, async (t) => {
    // the commit that was on screen, not whatever HEAD is by now; no force: GitHub refuses a non-fast-forward
    const r = await ctx.gitRaw(t.wt, ['push', 'origin', b.head + ':refs/heads/' + t.branch], 300000);
    const c = ctx.prLists[proj.root];
    if (c && c.loading) await c.loading;
    await ctx.refreshPrList(proj);
    return r.ok ? { ok: true } : { ok: false, output: 'git push failed: ' + r.err.split('\n').slice(-4).join(' ') };
  });
  const localDiscard = (proj, slug, b) => localLocked(proj, slug, b, async (t) => {
    // back to the PR's head: unpushed commits, edits and new files go; ignored files (.env, node_modules) stay
    const r = await ctx.gitRaw(t.wt, ['reset', '--hard', t.pr.head]);
    if (!r.ok) return { ok: false, output: 'git reset failed: ' + r.err };
    const c = await ctx.gitRaw(t.wt, ['clean', '-fd']);
    return c.ok ? { ok: true } : { ok: false, output: 'git clean failed: ' + c.err };
  });
  // one worktree file as it is on disk: the whole-file view of a local change
  const localFile = (proj, slug, file) => {
    const t = localTarget(proj, slug);
    if (!t) return { ok: false, output: 'This plan has no worktree.' };
    try {
      const root = realpathSync(t.wt), f = realpathSync(path.join(t.wt, file));
      if (!f.startsWith(root + path.sep)) return { ok: false, output: 'outside the worktree' };
      if (statSync(f).size > 8 * 1024 * 1024) return { ok: false, output: 'file too large' };
      return { ok: true, text: readFileSync(f, 'utf8') };
    } catch (e) { return { ok: false, output: e.code === 'ENOENT' ? 'not in the worktree' : e.message }; }
  };

  const routes = [
    // the columns of the group's GitHub Projects board, or the open tickets of one column (dash board, plan 3c-2)
    { method: 'GET', path: '/api/board', handler: async ({ res, url }) => {
      // readBoard() checks the column as sent, then reads it without its outer spaces
      const r = await readBoard((url.searchParams.get('group') || '').toLowerCase(), url.searchParams.has('column') ? url.searchParams.get('column') : null);
      return ctx.json(res, r.code, r.body);
    } },
    { method: '*', path: '/api/pr', handler: async ({ res, url, getProj }) => {
      const proj = getProj();
      const n = url.searchParams.get('number') || '';
      if (!proj || !/^\d{1,7}$/.test(n)) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, await prDetail(proj, n));
    } },
    { method: '*', path: '/api/pr-diff', handler: async ({ res, url, getProj }) => {
      const proj = getProj();
      const n = url.searchParams.get('number') || '';
      if (!proj || !/^\d{1,7}$/.test(n)) return ctx.json(res, 400, { error: 'bad request' });
      const local = await localPrDiff(proj, n);
      if (local) return ctx.json(res, 200, local);
      const r = await ctx.gh(proj, ['api', '-H', 'Accept: application/vnd.github.diff', 'repos/{owner}/{repo}/pulls/' + n]);
      if (r.ok || !/HTTP 406|maximum number of files|too_large/i.test(r.output)) return ctx.json(res, 200, r.ok ? { ok: true, diff: r.out } : r);
      return ctx.json(res, 200, await prDiffFromFiles(proj, n));
    } },
    { method: '*', path: '/api/pr-image', handler: async ({ res, url, getProj }) => {
      // one picture of a PR body: user-attachments of that PR, or a file of the project's own repo
      const proj = getProj();
      const n = url.searchParams.get('number') || '', src = url.searchParams.get('src') || '';
      if (!proj || !/^\d{1,7}$/.test(n)) return ctx.json(res, 400, { error: 'bad request' });
      const r = await prImage(proj, n, src);
      if (r.code !== 200) return ctx.json(res, r.code, { error: r.code === 400 ? 'bad request' : 'image not found' });
      res.writeHead(200, { 'Content-Type': r.im.type, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
      return res.end(r.im.data);
    } },
    { method: '*', path: '/api/local', handler: async ({ res, url, slug, getProj }) => {
      const proj = getProj();
      if (!proj || !ctx.safeName(slug)) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, await localFor(proj, slug, url.searchParams.get('since') || ''));
    } },
    { method: '*', path: '/api/local-file', handler: async ({ res, url, slug, getProj }) => {
      const proj = getProj(), file = url.searchParams.get('path') || '';
      if (!proj || !ctx.safeName(slug)) return ctx.json(res, 400, { error: 'bad request' });
      if (!file || file.split('/').some((s) => !s || s === '..' || s === '.')) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, localFile(proj, slug, file));
    } },
    { method: '*', path: '/api/pr-file', handler: async ({ res, url, getProj }) => {
      // one file at the PR's head commit: the whole-file view fills the lines between hunks from it
      const proj = getProj();
      const sha = url.searchParams.get('sha') || '', file = url.searchParams.get('path') || '';
      if (!proj || !/^[0-9a-f]{40}$/.test(sha) || !file || file.split('/').some((s) => !s || s === '..' || s === '.'))
        return ctx.json(res, 400, { error: 'bad request' });
      const local = await localPrFile(proj, sha, file);
      if (local) return ctx.json(res, 200, local);
      const r = await ctx.gh(proj, ['api', '-H', 'Accept: application/vnd.github.raw',
        'repos/{owner}/{repo}/contents/' + file.split('/').map(encodeURIComponent).join('/') + '?ref=' + sha]);
      return ctx.json(res, 200, r.ok ? { ok: true, text: r.out } : r);
    } },
    // the trusted PO logins of a group: writes only questions.json (docs/plans-dashboard.md, "Groups and the checklist")
    { method: 'POST', path: '/api/questions/trusted', handler: async ({ res, b }) => {
      const group = String(b.group || '').toLowerCase();
      if (!ctx.groupChatProj(group)) return ctx.json(res, 400, { error: 'bad group' });
      const r = checkLogins(b.trustedLogins);
      if (!r.ok) return ctx.json(res, 400, { error: r.error });
      ctx.saveQuestionSettings(group, { trustedLogins: r.logins });
      return ctx.json(res, 200, { ok: true, trustedLogins: r.logins });
    } },
    // ⟳ in the PR bar: read the PR list now, not at the next minute (a push changes the head)
    { method: 'POST', path: '/api/pr-refresh', handler: ctx.planPost(async ({ res, proj }) => { await ctx.refreshPrList(proj); return ctx.json(res, 200, { ok: true }); }) },
    { method: 'POST', path: '/api/local-push', handler: ctx.planPost(async ({ res, b, proj }) => {
      if (!/^[0-9a-f]{40}$/.test(String(b.head)) || !/^[0-9a-f]{40}$/.test(String(b.sig))) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, await localPush(proj, b.slug, b));
    }) },
    { method: 'POST', path: '/api/local-discard', handler: ctx.planPost(async ({ res, b, proj }) => {
      if (!/^[0-9a-f]{40}$/.test(String(b.head)) || !/^[0-9a-f]{40}$/.test(String(b.sig))) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, await localDiscard(proj, b.slug, b));
    }) },
    { method: 'POST', path: '/api/pr-action', handler: ctx.planPost(async ({ res, b, proj }) => {
      const r = await prAction(proj, b);
      return ctx.json(res, 200, r.ok ? { ok: true, notes: r.notes } : r);
    }) },
  ];
  return { routes, prDetail, prImage, prAction, runPrAction, mergeSettings, stackHold, readBoard, localFor, localFile, localPush, localDiscard };
}
