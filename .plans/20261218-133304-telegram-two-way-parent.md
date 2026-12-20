> **Master plan.** This file holds no implementation steps.

# Parent plan: Telegram as a two-way channel (readable cards, then replies and buttons)

## Goal

The owner is often away from the Mac and reads the dashboard's Telegram messages on the phone. Today the messages are hard to read, and the owner cannot answer them. This parent plan makes Telegram the owner's mobile channel: first readable cards with a link to the dashboard, then answers from Telegram (buttons, a reply to a conductor, a status question). Owner request of 2026-12-18.

Example (2026-12-18, group of a client project): one blocked run of a web project gives two messages within a minute ("run blocked" from the watcher, then "the conductor asks you" from the group's conductor). The conductor text shows `**Blocked run:**` with its stars, is cut at 600 characters in the middle of a path, and ends with "Answer in the conductor chat.", which the owner cannot do from the phone.

## Findings (checked 2026-12-18)

- `sendTelegram()` in `apps/dashboard/features/telegram/telegram.mjs` sends plain text with no `parse_mode`, so Markdown shows as raw text.
- `onConductorAsk()` in `apps/dashboard/features/telegram/routes.mjs` cuts the conductor text to 600 characters and ends it with "Answer in the conductor chat.".
- The same block reaches the owner twice: `eventTexts()` in `features/telegram/rules.mjs` sends "run blocked" (rule `run-failed`), and the conductor gets the same `run-outcome` event (`conductor.mjs`, `case 'run-outcome'`), whose intro tells it to write to the owner at once about a blocked run; that owner message goes out again through the `conductor-asks` rule.
- No message has a link to the plan or the conductor. The page already opens links: `?sel=<project>/<slug>` and `?checklist=<group>` (`page/js/shell/router.js`, `readUrl()` and `linkActions()`), and the macOS notifications use them with `dashUrl()` and `selQuery()` of `features/watcher/watcher-notify.mjs`.
- The bot only sends: `getUpdates` runs once, in the setup command (`findChatId()`).

## Owner decisions (2026-12-18)

- **Channel: stay on Telegram and make it two-way** (decision 1A). Alternatives checked and not taken: ntfy (buttons only, no conversation), Pushover (one link, no reply), Gotify (Android only, no buttons), Claude Remote Control (a full chat, but no buttons and every conductor must run as a remote session).
- **Links: plain dashboard links, no remote access** (decision 2). A card links to the address that the macOS notifications open (`dashUrl()`: the Caddy domain, else `http://127.0.0.1:<port>`). It opens on the Mac; on the phone it fails, and that is accepted. No Tailscale, no tunnel.
- **A blocked or failed run of a group with a live conductor: the conductor reports it, the watcher is the safety net** (plan 1, question 1A). The watcher card waits; a conductor message of that group drops it; after 10 minutes with no conductor message, the watcher card goes out.

## Owner decisions (2026-12-20)

- **1B — buttons may start Resume, Status, Launch, and Allow / Deny of a permission ask.** The owner accepts the risk. The card shows the full command before Allow, each button acts once, only the saved `chatId` is accepted, and every button action goes through the same server function, holds and lock as the dashboard button.
- **2A — a reply to a run card goes to the group's conductor** as an owner message, with the plan name added.
- **3A — only the dashboard that holds the watcher lock reads `getUpdates`.** A second dashboard only sends.

## Child plans (in order)

1. **Readable cards** (#414) — `.plans/20261218-133305-telegram-readable-cards.md`: HTML cards (a bold title, bold labels, the conductor's Markdown bold and code), the full conductor text up to about 3500 characters (Telegram's limit is 4096; the rest is room for the link, and a longer text ends with `…`), an Open link per card (the plan for a run card, the group's checklist for a conductor card), and one card per blocked or failed run (the hold of decision 1A above). Sending only; no new endpoint.
2. **Two-way bot** (#415) — `.plans/20261220-022334-telegram-two-way-bot.md`
   Scope: the server reads the bot's updates with long polling (`getUpdates` with a timeout, Node built-ins only) while it holds the watcher lock (3A); it accepts only the saved `chatId`. The message id of each sent card and a store of message id → group or plan (`telegram-bot.json`). Buttons under a card (`inline_keyboard` with `callback_data`): Resume for a blocked or failed run (through `resumeRun()` of `features/launch/routes.mjs`, the function of the dashboard's ▶ Resume), Status for a group; each button acts once (1B). A reply to a conductor card goes into that group's conductor chat as an owner message; a reply to a run card goes there too, with the plan name added (2A); the conductor's next owner message comes back as a reply in the same thread. `/status <group>` gives the text of the group's checklist state (as `dash ledger` prints it, without the ledger file).
   Owner decisions: 1B (Resume and Status part), 2A, 3A.
3. **Launch and Allow / Deny from Telegram** (#437, #415 part 2) — `.plans/20261220-182321-telegram-launch-and-allow.md`
   Scope: the rest of decision 1B, on the bot of plan 2. A Launch button (through the same function as the dashboard's ▶ Launch: the `/api/launch` handler body moves into one function of `features/launch/routes.mjs` that both call, so the hold, the PR update lock and the launch line apply). A Telegram card for a chat permission ask that shows the full command (only an `ASK_BUTTONS` tool whose whole input shows unchanged, as `noteAsk()` of `features/watcher/watcher-notify.mjs` decides today), with Allow / Deny through `chatAnswer()` of `features/chat/chat-actions.mjs` (the function of the dashboard's Allow / Deny).
   Owner decisions: 1B.
   Open decisions (in the plan under Questions for the owner, Q1 and Q2): which card carries the Launch button (a go plan of the conductor, a plan that waits for its Launch, or both); whether a permission ask card needs its own Telegram rule (`asks`) or always goes out.

## Open decisions

- Plan 3: the open decisions listed under its item.
