**Validation round:** 1

## Plan validation: 20261216-235202-chat-find-text-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

1. [Scope / dependency] The plan builds on plan 0, and plan 0 is not on `origin/main`. A pipeline run starts its worktree from `origin/main`, so step 1 has no file to edit. — Evidence: `git ls-tree --name-only origin/main apps/dashboard/features/chat/` lists no `chat-titles.mjs`, and git status shows it as untracked (`?? apps/dashboard/features/chat/chat-titles.mjs`). The `aiTitle` and `asked` work in `project-chat.mjs:5,14,45-47` and `chats-side.js:93-95` is uncommitted (`git diff --stat`: project-chat.mjs +20/-5, chats-side.js +10/-4). Plan Context line 17 and Step 1 (line 50) edit `chatGist()`/`textOf()` in that file. — Why it breaks: in the run, `textOf` and `chatGist` do not exist, `projectChatsOf()` has no `asked` field, and step 1 fails or creates a different file. — Fix: plan 0 must land on `main` before this plan runs. Add a `- **Waits for**:` line, or a Context line that says plan 0 must be merged first. Then either name the plan 0 files as already on `main` or list them under Affected files.

2. [Edge case / wrong data] The match rule gives too many hits on a whole chat text. The plan says a chat is a hit when every word of `q` occurs anywhere in up to 400 KB of text, with the `hitRegex()` rule (plan lines 22-24, step 2). On text this long, short common words such as `did`, `not` and `start` occur in nearly every chat. `hitRegex()` also allows non-letters between letters (`plan-rows.js:121`), so `not` matches `cannot` and `no-t…`. — Evidence: `plan-rows.js:90-94` (`matchesFields` checks each word in a squashed field with `includes`, which was made for short fields such as file names and titles) and `plan-rows.js:118-122`. — Why it breaks: the Goal example (line 10) says the search for `did not start` finds the one stacked-plans chat. With this rule, up to 50 unrelated chats come back (newest first, line 46), and the snippet of each one shows the first `not`. The parent goal ("find an old chat again") is not met. — Fix: choose a rule that keeps a hit near the words. For example, the words must all be in one record (one question or answer block, which step 1 already gives) or one line, and a match of the whole phrase in order ranks first. Make the snippet show that place. Add a unit test where the words appear in different records of a chat, and that chat must not be a hit (or must rank below a phrase hit).

3. [References / signatures] `markHits()` cannot mark `rowHtml()`'s output. Step 4 (line 53) says `rowHtml()` marks the words with `markHits()` of `plan-rows.js`. `markHits(root, q)` walks DOM text nodes with `document.createTreeWalker` (`plan-rows.js:124-147`). `rowHtml()` builds an HTML string (`chats-side.js:193-212`), and `renderChatSide()` compares that string with `lastHtml` before it sets `innerHTML` (`chats-side.js:241-249`). `chats-side.test.mjs` runs in Node, where there is no `document`. — Why it breaks: a `markHits` call inside `rowHtml()` does not work and fails in the unit test. A call after `innerHTML` runs on every paint and is not part of the `lastHtml` compare. The snippet is transcript text and can hold `<`, `&` or HTML: `rowHtml()` writes `esc(r.sub)` today (`chats-side.js:210`), so marks added to a raw string would open an injection path. — Fix: add a pure string helper (for example `markHtml(text, q)` that escapes each part with `esc()` and puts each hit of `hitRegex(q)` into `<mark class="qhit">`). Use it in `rowHtml()` for a `textHit` row, and test it in `chats-side.test.mjs` with a snippet that holds `<b>&`.

4. [Template gaps] Many sections of the `/skill-1-plan` template are missing (`.claude/skills/skill-1-plan/SKILL.md:135-241`). The plan has no `- **Lane**:` header line, and no Reference implementation, Affected files, Wiring & registration, Breaking changes, Tests (Unit, End-to-end, Harness constraints, AI output), Browser test or How to verify sections. It has a free-form "Verification" section (line 56) in their place. Context has no "Open decisions this plan does not take" line. — Evidence: plan lines 1-63, compared with `.plans/20261216-233010-branch-suite-install-key.md`, which has all of these sections. — Why it breaks: the validator and the run cannot check wiring and consumers, and the lane check has no Affected files list. This plan changes a screen (a new row kind with a snippet and marks), and it has no Browser test section. The pipeline's test step then skips the browser check of the side view. — Fix: add every missing section. Use the content of findings 5 to 8 below and the Affected files list in the copy-paste block.

5. [Steps / changelog] No step adds the `changelog.d/` entry. — Evidence: `AGENTS.md` Workflow says "Every PR adds one, or carries the `no-changelog` label". The `changelog.d/` folder has one YAML per change (for example `20261211-dashboard-chats-side-view.yaml`). The skill template line 202 says "The last code step adds the release note". — Fix: add a last code step that runs `/changelog-entry`, and add `changelog.d/<date>-chat-text-search.yaml` to Affected files.

### Non-blocking concerns

1. [Wiring] The plan does not say how `chats-side.js` sends the GET. Its `ctx` has `post` but no GET helper (`main.js:534` `initChatsSide({ byId, escA, …, find, post, … })`). — Suggestion: name the fetch path. Either add a `get` operation to the `initChatsSide` call in `page/js/main.js:534` (then list `main.js` as modified), or use `fetch` in the module and inject it for the test. Write the Wiring row for `GET /api/chat-search`: declared in `features/chat/project-chat.mjs` `routes`, built in `features/chat/index.mjs:10`, spread through `FEATURES` in `server.mjs:677`, with `allProjects` from `CTX` (`server.mjs:517`, already a key) added to `PROJECT_CHAT_NEEDS` (`project-chat.mjs:8`).
2. [Breaking changes] Consumers that the plan should list: `routes-project-chat.test.mjs:39` asserts the exact route list, and `routes-project-chat.test.mjs:16-19` asserts that `PROJECT_CHAT_NEEDS` equals the `ctx.` keys that `project-chat.mjs` reads. `features/chat/index.mjs:6` joins the NEEDS. `chatsModel()` gets a new option, and `modelNow()` (`chats-side.js:151`) and `drawChatsBtn()` (`chats-side.js:162`) call it. The 💬 count must not change because of a text hit. Step 3 names the route test, but the plan has no Breaking changes section.
3. [Reference implementation] `wordsRe(q)` copies `hitRegex()` by hand on the server (step 2), so the two rules can drift. `hitRegex()` is in a page module that imports `chat-archive.js`, `icons.js` and `slot-wait.js` (`plan-rows.js:1-5`). — Suggestion: name this deviation and its reason, and add a test that runs the same inputs through both and compares them. Note that `hitRegex()` is one alternation regex with the `g` flag (`plan-rows.js:121`). An AND check needs one regex per word, and a `g` regex used with `.test()` keeps `lastIndex` between calls.
4. [Edge case / performance] A cold search reads every own transcript of every project chat. The plan says a transcript "can be several MB" (line 16) and the folders hold "24 GB" (line 23). If the reads use `readFileSync`, the first search blocks the server's event loop (`/api/state`, chat streams) while all chats are read. — Suggestion: say whether the build is sync or async. Read the files with a size cap from the end (the newest 400 KB of text is what the cap keeps anyway), and cache the lower-case text so each search does not scan about 50 MB again. Not verified: the real transcript sizes. Measure them, for example with `du`, and write the command into the plan.
5. [Estimates vs measurements] "about 130 chats", "a few hundred KB of text each" and "24 GB in the transcript folders" (lines 22-23) have no command that measured them. The parent gives 131 chats (2026-12-16), also with no command.
6. [Edge case] Old chats with no `own` list. `a.own` is written only by `chat-session.mjs:212` (root chats, after that code existed). `projectChatsOf()` falls back to `a.current?.base || id` (`project-chat.mjs:45`). — Suggestion: use the same fallback (`own`, else `current.base` and `current.id`), and test a chat file with no `own`. Forked copies (`a.copies`, `chat-session.mjs:205`) repeat the history of their base, so the text and the 400 KB cap can count the same messages twice. Remove duplicate records, or note that this is accepted.
7. [Wiring] Step 2 says "for each project chat" but does not say which list. `projectChatsOf()` (`project-chat.mjs:28`) is the existing lister. It also puts chats into the title queue (`project-chat.mjs:46`) and stats each transcript. — Suggestion: say whether `search()` reuses `projectChatsOf()` or reads `ask/` with `PROJECT_CHAT` itself. Use one rule for the stamp: `projectChatsOf()` stats only the current session (`project-chat.mjs:40-42`), and the plan wants the newest mtime of all own sessions.
8. [Restart rule] "Open items: None" (line 63). A run in a worktree does not restart the service, so the run report must list `npm run restart` under Open items (`AGENTS.md` Hard rules). The Hard rules line (line 31) says "after the merge". That is correct, but say there that the run report lists it.
9. [Test data] The by-hand check (line 59) uses a real chat ("the stacked-plans chat") and a real slug in the Goal example (`chat-20261216-230938`, line 10). The Browser test must use a test dashboard with made-up transcripts (for example `Ana Example`). Start that dashboard on a free port, stop it by its PID, and check that its projects are its own (`apps/dashboard/AGENTS.md` lines 37-39). Not verified: whether that slug is a real private chat. It holds no private data, but a made-up slug is safer in a public repo.
10. [Edge case] The 3-character limit: say whether it counts the trimmed `q` or the squashed `q`. `q = "a b c"` has 5 characters but 3 one-letter words, and each word matches almost every chat. Apply the same limit on the server (line 46 counts `q` with fewer than 3 characters), and test `"  ab "`.
11. [UI] A text-hit row puts the snippet in place of `sub`, which today shows the project (`chats-side.js:95`). In an "All projects" pick, the owner then does not see which project the row belongs to. — Suggestion: keep the project in front of the snippet, or say that it is dropped on purpose.
12. [Edge case] When the server answer for `q` arrives after the owner typed more, the Map must not apply to the new `q`. The plan covers this ("a newer answer wins", "with the q it belongs to"). Also say what the list shows while a request is in flight. When `q` falls under 3 characters, the old hits must clear, and a 500 answer or a network error must not leave old hits on screen.

### Edge cases the plan should address

- The words of the search are in different records of one chat: no hit, or a lower rank than a phrase hit. Without this, most chats match.
- The snippet holds HTML characters (`<script>`, `&amp;`): it is escaped, and only the `<mark>` tags are HTML.
- A chat file with no `own` (older chats), and a chat whose transcript file is missing or empty.
- A forked or copied session that repeats the history of its base.
- Two searches at the same time while the cache builds: the same entry must not be built twice, or must not give a half-built text.
- A project in the registry with no `ask/` folder, or whose state folder cannot be read: no 500 answer.
- More than 50 hits: the cut keeps the newest chats, and the page still shows the rows that pass the title filter.
- `q` with only punctuation (`---`): `squash` gives no words, and the answer is `{ hits: [] }`.
- The project pick: the server gives hits of every project, and the page shows only the projects in the pick (`chatsModel` `inPick`).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`chat-titles.mjs`/`textOf`/`chatGist` exist only in the uncommitted main checkout, not on `origin/main`)
- [ ] Reference implementation mirrored, deviations justified (no section; `wordsRe` copies `hitRegex` with no stated deviation)
- [ ] Breaking changes for changed symbols listed (consumer search done) (no section)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) (no section; the page has no GET path)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent plan has no open decisions)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the dashboard has no auth; the route test covers the shape and a short `q`; no test of the origin refusal, which is server-wide in `crossSiteReason`, `server.mjs:216-226`)
- [ ] Restart after dashboard changes respected (named in Hard rules; missing from Open items)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (real chat slug and real chat used in the Goal example and the by-hand check)
- [x] Global rules affect every project respected (not touched)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`docs/plans-dashboard.md:630` Chats side view)
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node .claude/scripts/check-slot.mjs one …` is allowed by `.claude/settings.json:38`; the section has the wrong name and no fenced command list, and the by-hand step cannot run headless)

```
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the plan wait for plan 0 (model titles) on main. chat-titles.mjs is untracked, and the aiTitle/asked changes in project-chat.mjs and chats-side.js are uncommitted, so a run from origin/main has no textOf/chatGist. Add a "- **Waits for**:" line or a Context line that plan 0 must be merged first. (evidence: git ls-tree origin/main apps/dashboard/features/chat/ has no chat-titles.mjs; project-chat.mjs:5,45-47)
2. Change the match rule so that it does not hit nearly every chat. Today the AND of words anywhere in 400 KB matches common words (did, not, start) in most chats, and hitRegex also matches across non-letters ("cannot"). Require all words in one record or one line, rank a match of the whole phrase in order first, make the snippet show that place, and add a unit test where the words are spread over different records. (evidence: apps/dashboard/page/js/ship/plan-rows.js:90-94,118-122; plan lines 10, 24)
3. Replace "rowHtml() marks the words with markHits()" with a pure string helper that escapes each part with esc() and wraps each hitRegex hit in <mark class="qhit">. markHits() walks DOM nodes with document.createTreeWalker, while rowHtml() builds a string that renderChatSide compares with lastHtml, and the tests run in Node. Test it with a snippet that holds "<b>&". (evidence: plan-rows.js:124-147; chats-side.js:193-212,241-249)
4. Add the missing template sections: the "- **Lane**:" header line (from lane-check), Reference implementation, Affected files, Wiring & registration, Breaking changes, Tests (Unit tests, End-to-end tests, Harness constraints, AI output), Browser test (a test dashboard on a free port with made-up transcripts, widths 1440 px and 390 px, stopped by its PID), and a "How to verify" section with a fenced command list. Add "Open decisions this plan does not take: None" to Context. (evidence: .claude/skills/skill-1-plan/SKILL.md:135-241)
5. Add a last code step that runs /changelog-entry, and list the changelog.d entry in Affected files. (evidence: AGENTS.md Workflow "/changelog-entry"; SKILL.md:202)

SHOULD FIX:
1. Name how chats-side.js sends the GET: a new get operation in the initChatsSide call of page/js/main.js:534 (list main.js), or fetch injected for the test. Write the Wiring row: route in project-chat.mjs routes, built by features/chat/index.mjs:10, FEATURES spread at server.mjs:677, allProjects (already in CTX, server.mjs:517) added to PROJECT_CHAT_NEEDS (project-chat.mjs:8).
2. List the consumers in Breaking changes: routes-project-chat.test.mjs:39 (exact route list), routes-project-chat.test.mjs:16-19 (NEEDS equals the ctx keys read), features/chat/index.mjs:6, and the chatsModel callers modelNow and drawChatsBtn (chats-side.js:151,162). A text hit must not change the chats count.
3. Name the deviation of wordsRe from hitRegex (a server copy) and add a test that compares both on the same inputs. Use one regex per word for AND, and do not call .test() on a "g" regex. (evidence: plan-rows.js:121)
4. Say whether the cache build is sync or async. Read each transcript with a cap from the end, and cache the lower-case text. Add the command that measures the transcript sizes. (evidence: plan lines 16, 22-23)
5. Add the commands that measured "about 130 chats", "a few hundred KB" and "24 GB", or mark them as estimates.
6. Use the own list, else current.base and current.id (as project-chat.mjs:45 does), and test a chat file with no own. Say how forked copies that repeat the base history count toward the 400 KB cap. (evidence: chat-session.mjs:205,212)
7. Say which chat list search() uses: projectChatsOf() (which also queues titles, project-chat.mjs:46) or its own read of ask/ with PROJECT_CHAT. Define the stamp as the newest mtime of all own sessions.
8. Change "Open items: None" to list npm run restart after the merge (a worktree run does not restart the service).
9. Use a made-up slug in the Goal example, and replace the by-hand check of a real chat with the Browser test on made-up data.
10. Define the 3-character limit (trimmed or squashed q), apply it on the server and the page the same way, and test "  ab " and "a b c".
11. Keep the project name in a text-hit row's small line, or say that it is dropped on purpose (chats-side.js:95).
12. Say what the list shows while a request runs, and that an error answer or a q under 3 characters clears the old hits.

ADD THESE EDGE CASES:
- The words are in different records of one chat: no hit, or ranked below a phrase hit
- A snippet with HTML characters is escaped; only the <mark> tags are HTML
- A chat file with no own list; a missing or empty transcript file
- A forked or copied session that repeats the history of its base
- Two searches at the same time while the cache builds
- A registered project with no ask/ folder, or a state folder that cannot be read: no 500 answer
- More than 50 hits: the cut keeps the newest chats
- A q of only punctuation ("---") gives { hits: [] }
- The server gives hits of every project; the page shows only the projects in the pick

Do not change anything the validation did not flag.
```
