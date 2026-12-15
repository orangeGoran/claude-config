#!/usr/bin/env node
// Sets up the Telegram notifications of the dashboard. It reads the bot token from
// ~/.claude/pipeline-dashboard/telegram.json, finds the chat id of the owner (who pressed Start in the bot's chat),
// saves it in the same file (mode 600) and sends one test message.
import os from 'node:os';
import path from 'node:path';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { loadTelegram, telegramFile, findChatId, sendTelegram } from './telegram.mjs';

const file = telegramFile(path.join(os.homedir(), '.claude', 'pipeline-dashboard'));
const cfg = loadTelegram(file);
if (!cfg) {
  console.error('No token in ' + file + '. Write {"token": "<the BotFather token>"} into it, then run this again.');
  process.exit(1);
}
let chatId = cfg.chatId;
if (chatId == null) {
  try { chatId = await findChatId(cfg.token); } catch (e) { console.error(e.message); process.exit(1); }
  if (chatId == null) {
    console.error('The bot has no message from you yet. Open the bot in Telegram, press Start, then run this again.');
    process.exit(1);
  }
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...raw, chatId }, null, 2) + '\n');
  console.log('Saved chat id ' + chatId + '.');
}
chmodSync(file, 0o600);
const ok = await sendTelegram({ ...cfg, chatId }, 'Shipyard is connected. Dashboard notifications come here now.');
console.log(ok ? 'Test message sent. Check Telegram.' : 'The test message failed. Check the token and the chat id in ' + file + '.');
process.exit(ok ? 0 : 1);
