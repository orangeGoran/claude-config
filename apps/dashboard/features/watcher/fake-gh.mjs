// The fake gh of the watcher tests: features/watcher/watcher-helpers.mjs writes FAKE_GH as the `gh` file of its bin folder.
// a stand-in for gh: answers per repo (the folder name of its cwd) from files in FAKE_GH_DIR/<repo>/
//   list.json      the PR list (also the sort=updated list when there is no updated.json)
//   updated.json   the sort=updated list, in pages of 100
//   pr-<n>.json    one PR (merged_at, baseRefName, headRefName)
//   fail-list, fail-pr-<n>, fail-merge   that call fails with the file's text
//   fail-open-list only the open-PR list (`pulls?state=open`) fails with the file's text
//   delay-pr-<n>   the single-PR call answers after that many milliseconds
//   issues.json    the needs-triage issue list, as the TRIAGE_JQ output { full, items } (default: none)
//   fail-issues    the issues call fails with the file's text
//   comments-<n>.json   the comment rows of issue n, in the QUESTION_JQ shape (one JSON line each; default: none)
//   raw-comments-<n>    the exact output of the comments call of issue n
//   fail-comments-<n>   the comments call of issue n fails with the file's text
//   subs-<n>.json  the sub-issue rows of issue n, in the SUB_JQ shape (one JSON line each; default: none)
//   fail-subs-<n>  the sub-issue call of issue n fails with the file's text
//   created.json, fail-create   the answer of the PR POST (default #90), or that POST fails with the file's text
//   no-pr          `gh pr view` fails with `no pull requests found`
//   extra-gh.cjs   a module ({ a, f, read, fail }) that answers any other call (a test writes it)
// the sprint issue (features/sprints/issue-sync.mjs):
//   issue-<n>.json the issue n { number, title, body, state, html_url, updated_at }; POST and PATCH set updated_at to now
//   next-issue     the number of the next created issue (default 1)
//   fail-create    the create (`-X POST repos/<o>/<r>/issues`) fails with the file's text (also the PR POST above)
//   lost-create    the create writes the issue and then fails (the answer is lost)
//   fail-patch     the edit (`-X PATCH repos/<o>/<r>/issues/<n>`) fails with the file's text
//   patches-<n>.log  written by the fake: the JSON input of each good edit of issue n, one line each
//   fail-recent    the recent issues read (`issues?state=all…`) fails with the file's text
//   pages-full     each page of the recent issues read is a full page of 100 unmarked rows
//   gone-<n>       the body read of issue n fails with `HTTP 404: Not Found`
// the PO review handoff (features/sprints/po-review-sync.mjs):
//   pr-<n>.json    also { author, state, head, requested }, the exact PR_READ_JQ output (the fake runs no jq)
//   fail-review-<n>  the review request (`-X POST repos/<o>/<r>/pulls/<n>/requested_reviewers`) fails with the file's text;
//                  else the fake adds the `reviewers` of the input to `requested` in pr-<n>.json and prints {}
// the stack step (features/watcher/watcher-stack.mjs):
//   fail-patch-pr-<n>  the base move (`-X PATCH repos/<o>/<r>/pulls/<n> -f base=<x>`) fails with the file's text;
//                  else the fake sets baseRefName of row n in list.json and in pr-<n>.json (when it exists) and prints {}
//   fail-comment-<n>   the comment POST (`-X POST repos/<o>/<r>/issues/<n>/comments`) fails with the file's text;
//                  else it prints {} (calls.log keeps the call)
export const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const dir = path.join(process.env.FAKE_GH_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
fs.appendFileSync(path.join(dir, 'calls.log'), a.join(' ') + '\\n');
const f = (n) => path.join(dir, n);
const read = (n, d) => fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8') : d;
const fail = (n) => { process.stderr.write(read(n, 'failed') + '\\n'); process.exit(1); };
const stdin = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; } };
if (a[0] === 'api' && a[1] === '-X' && a[2] === 'POST' && /^repos\\/[^/]+\\/[^/]+\\/pulls\\/\\d+\\/requested_reviewers$/.test(a[3])) {
  const n = a[3].match(/pulls\\/(\\d+)\\//)[1];
  if (fs.existsSync(f('fail-review-' + n))) fail('fail-review-' + n);
  const inp = stdin();
  const pr = JSON.parse(read('pr-' + n + '.json', '{}'));
  const have = Array.isArray(pr.requested) ? pr.requested : [];
  pr.requested = [...have, ...(inp.reviewers || []).filter((l) => !have.includes(l))];
  fs.writeFileSync(f('pr-' + n + '.json'), JSON.stringify(pr));
  process.stdout.write('{}');
} else if (a[0] === 'api' && /\\/pulls$/.test(a[1]) && a.includes('POST')) {
  if (fs.existsSync(f('fail-create'))) fail('fail-create');
  process.stdout.write(read('created.json', '{"number":90,"url":"https://example.test/pr/90"}'));
} else if (a[0] === 'api' && /\\/pulls\\?/.test(a[1])) {
  if (fs.existsSync(f('fail-list'))) fail('fail-list');
  if (/state=open/.test(a[1]) && fs.existsSync(f('fail-open-list'))) fail('fail-open-list');
  const upd = /sort=updated/.test(a[1]) && fs.existsSync(f('updated.json'));
  const rows = JSON.parse(read(upd ? 'updated.json' : 'list.json', '[]'));
  const page = +((a[1].match(/[?&]page=(\\d+)/) || [])[1] || 1);
  process.stdout.write(JSON.stringify(rows.slice((page - 1) * 100, page * 100)));
} else if (a[0] === 'api' && a[1] === '-X' && a[2] === 'PATCH' && /^repos\\/[^/]+\\/[^/]+\\/pulls\\/\\d+$/.test(a[3])) {
  const n = a[3].match(/(\\d+)$/)[1];
  if (fs.existsSync(f('fail-patch-pr-' + n))) fail('fail-patch-pr-' + n);
  const arg = a.find((x) => x.startsWith('base='));
  if (arg) {
    const base = arg.slice(5);
    const rows = JSON.parse(read('list.json', '[]'));
    for (const r of rows) if (String(r.number) === n) r.baseRefName = base;
    fs.writeFileSync(f('list.json'), JSON.stringify(rows));
    if (fs.existsSync(f('pr-' + n + '.json'))) {
      const pr = JSON.parse(read('pr-' + n + '.json', '{}'));
      pr.baseRefName = base;
      fs.writeFileSync(f('pr-' + n + '.json'), JSON.stringify(pr));
    }
  }
  process.stdout.write('{}');
} else if (a[0] === 'api' && a[1] === '-X' && a[2] === 'POST' && /^repos\\/[^/]+\\/[^/]+\\/issues\\/\\d+\\/comments$/.test(a[3])) {
  const n = a[3].match(/issues\\/(\\d+)\\//)[1];
  if (fs.existsSync(f('fail-comment-' + n))) fail('fail-comment-' + n);
  process.stdout.write('{}');
} else if (a[0] === 'api' && /\\/pulls\\/\\d+$/.test(a[1])) {
  const n = a[1].match(/(\\d+)$/)[1];
  if (fs.existsSync(f('fail-pr-' + n))) fail('fail-pr-' + n);
  if (fs.existsSync(f('delay-pr-' + n))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, +read('delay-pr-' + n, '0'));
  process.stdout.write(read('pr-' + n + '.json', JSON.stringify({ merged_at: null, baseRefName: 'main', headRefName: 'auto/x' })));
} else if (a[0] === 'pr' && a[1] === 'merge') {
  if (fs.existsSync(f('fail-merge'))) fail('fail-merge');
} else if (a[0] === 'api' && a[1] === '-X' && a[2] === 'POST' && /^repos\\/[^/]+\\/[^/]+\\/issues$/.test(a[3])) {
  if (fs.existsSync(f('fail-create'))) fail('fail-create');
  const url = 'https://github.com/' + a[3].split('/').slice(1, 3).join('/') + '/issues/';
  const n = +read('next-issue', '1');
  fs.writeFileSync(f('next-issue'), String(n + 1));
  const inp = stdin();
  fs.writeFileSync(f('issue-' + n + '.json'), JSON.stringify({ number: n, title: inp.title, body: inp.body, state: 'open', html_url: url + n, updated_at: new Date().toISOString() }));
  if (fs.existsSync(f('lost-create'))) fail('lost-create');
  process.stdout.write(JSON.stringify({ number: n, url: url + n }));
} else if (a[0] === 'api' && a[1] === '-X' && a[2] === 'PATCH' && /\\/issues\\/\\d+$/.test(a[3])) {
  if (fs.existsSync(f('fail-patch'))) fail('fail-patch');
  const n = a[3].match(/(\\d+)$/)[1];
  const cur = JSON.parse(read('issue-' + n + '.json', '{}'));
  const inp = stdin();
  fs.appendFileSync(f('patches-' + n + '.log'), JSON.stringify(inp) + '\\n');
  fs.writeFileSync(f('issue-' + n + '.json'), JSON.stringify({ ...cur, ...inp, updated_at: new Date().toISOString() }));
  process.stdout.write('{}');
} else if (a[0] === 'api' && /\\/issues\\?state=all/.test(a[1])) {
  if (fs.existsSync(f('fail-recent'))) fail('fail-recent');
  const page = +((a[1].match(/[?&]page=(\\d+)/) || [])[1] || 1);
  const since = (a[1].match(/[?&]since=([^&]+)/) || [])[1];
  let rows;
  if (fs.existsSync(f('pages-full'))) rows = Array.from({ length: 100 }, (_, i) => ({ number: 10000 + page * 100 + i, url: 'https://github.com/example/x/issues/' + (10000 + page * 100 + i), body: 'unmarked' }));
  else {
    rows = fs.readdirSync(dir).filter((x) => /^issue-\\d+\\.json$/.test(x)).map((x) => JSON.parse(fs.readFileSync(f(x), 'utf8')))
      .filter((i) => !since || Date.parse(i.updated_at) >= Date.parse(decodeURIComponent(since)))
      .sort((x, y) => Date.parse(y.updated_at) - Date.parse(x.updated_at) || y.number - x.number)
      .slice((page - 1) * 100, page * 100).map((i) => ({ number: i.number, url: i.html_url, body: i.body || '', association: 'OWNER' }));
  }
  process.stdout.write(JSON.stringify(rows));
} else if (a[0] === 'api' && /\\/issues\\/\\d+$/.test(a[1])) {
  const n = a[1].match(/(\\d+)$/)[1];
  if (fs.existsSync(f('gone-' + n))) { process.stderr.write('HTTP 404: Not Found\\n'); process.exit(1); }
  const cur = JSON.parse(read('issue-' + n + '.json', '{}'));
  process.stdout.write(JSON.stringify({ body: cur.body || '', state: cur.state || 'open' }));
} else if (a[0] === 'api' && /\\/issues\\?/.test(a[1])) {
  if (fs.existsSync(f('fail-issues'))) fail('fail-issues');
  process.stdout.write(read('issues.json', '{"full":false,"items":[]}'));
} else if (a[0] === 'api' && /\\/issues\\/\\d+\\/sub_issues\\?/.test(a[1])) {
  const n = a[1].match(/\\/issues\\/(\\d+)\\//)[1];
  if (fs.existsSync(f('fail-subs-' + n))) fail('fail-subs-' + n);
  process.stdout.write(JSON.parse(read('subs-' + n + '.json', '[]')).map((r) => JSON.stringify(r) + '\\n').join(''));
} else if (a[0] === 'api' && /\\/issues\\/\\d+\\/comments\\?/.test(a[1])) {
  const n = a[1].match(/\\/issues\\/(\\d+)\\//)[1];
  if (fs.existsSync(f('fail-comments-' + n))) fail('fail-comments-' + n);
  if (fs.existsSync(f('raw-comments-' + n))) process.stdout.write(read('raw-comments-' + n, ''));
  else process.stdout.write(JSON.parse(read('comments-' + n + '.json', '[]')).map((r) => JSON.stringify(r) + '\\n').join(''));
} else if (a[0] === 'pr' && a[1] === 'view' && fs.existsSync(f('no-pr'))) {
  process.stderr.write('no pull requests found'); process.exit(1);
} else if (fs.existsSync(f('extra-gh.cjs'))) {
  require(f('extra-gh.cjs'))({ a, f, read, fail });
} else process.stdout.write('{}');
`;
