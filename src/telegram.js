import { Telegraf } from 'telegraf';
import { config } from './config.js';
import { store } from './db.js';

export const bot = new Telegraf(config.telegram.botToken);

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeHandle(raw) {
  return raw.replace(/^@/, '').trim();
}

function parseHandles(text) {
  return text
    .split(/\s+/)
    .slice(1)
    .map(normalizeHandle)
    .filter((h) => /^[A-Za-z0-9_]{1,15}$/.test(h));
}

bot.command('start', (ctx) =>
  ctx.reply(
    [
      'Twitter CA listener — alerts you when tracked accounts post a token CA or talk about a launch.',
      '',
      '/add <handle> [handle ...] — track accounts (this chat)',
      '/remove <handle> [handle ...] — stop tracking',
      '/list — accounts this chat tracks',
      '/id — show this chat id',
    ].join('\n'),
  ),
);

bot.command('add', (ctx) => {
  const handles = parseHandles(ctx.message.text);
  if (handles.length === 0) return ctx.reply('Usage: /add <handle> [handle ...]');
  const added = handles.filter((h) => store.subscribe(ctx.chat.id, h));
  ctx.reply(
    added.length
      ? `Tracking in this chat: ${added.map((h) => '@' + h).join(', ')}`
      : 'Already tracking those.',
  );
});

bot.command('remove', (ctx) => {
  const handles = parseHandles(ctx.message.text);
  if (handles.length === 0) return ctx.reply('Usage: /remove <handle> [handle ...]');
  const removed = handles.filter((h) => store.unsubscribe(ctx.chat.id, h));
  ctx.reply(
    removed.length
      ? `Removed: ${removed.map((h) => '@' + h).join(', ')}`
      : 'No matching accounts in this chat.',
  );
});

bot.command('list', (ctx) => {
  const rows = store.listForChat(ctx.chat.id);
  if (rows.length === 0) return ctx.reply('No accounts tracked in this chat. Use /add <handle>.');
  ctx.reply(rows.map((h) => `• @${h}`).join('\n'));
});

bot.command('id', (ctx) => {
  ctx.reply(`chat id: <code>${ctx.chat.id}</code>\ntype: ${ctx.chat.type}`, { parse_mode: 'HTML' });
});

function headline({ addresses, launches }) {
  if (addresses.length > 0 && launches.length > 0) return 'CA + launch signal';
  if (addresses.length > 0) return 'CA posted';
  return 'launch signal';
}

function flag(tweet) {
  if (tweet.isRetweet) return ' (RT)';
  if (tweet.isQuote) return ' (quote)';
  return '';
}

function buildMessage({ tweet, addresses, launches }) {
  const lines = [
    `<b>@${escapeHtml(tweet.author)}</b>${flag(tweet)} — ${headline({ addresses, launches })}:`,
    '',
    escapeHtml(tweet.text),
  ];
  if (addresses.length > 0) {
    lines.push('');
    for (const a of addresses) {
      lines.push(`<b>${a.chain}</b>: <code>${escapeHtml(a.address)}</code>`);
    }
  }
  if (launches.length > 0) {
    lines.push('');
    lines.push(`Signals: ${launches.map((l) => `"${l.label}"`).join(', ')}`);
  }
  if (tweet.url) {
    lines.push('');
    lines.push(tweet.url);
  }
  return lines.join('\n');
}

// Returns 'sent' | 'dead' | 'error'.
// 'dead' means the chat permanently can't receive (kicked/blocked/deleted) —
// caller should purge subscriptions for it.
export async function sendAlertTo(chatId, payload) {
  const text = buildMessage(payload);
  try {
    await bot.telegram.sendMessage(chatId, text, {
      parse_mode: 'HTML',
      disable_web_page_preview: false,
    });
    return 'sent';
  } catch (err) {
    const code = err?.response?.error_code ?? err?.code;
    const desc = err?.response?.description ?? err?.message ?? '';
    const dead =
      code === 403 ||
      /chat not found/i.test(desc) ||
      /bot was kicked/i.test(desc) ||
      /bot was blocked/i.test(desc) ||
      /user is deactivated/i.test(desc) ||
      /group chat was upgraded/i.test(desc);
    if (dead) return 'dead';
    console.error(`[telegram] send to ${chatId} failed: ${desc}`);
    return 'error';
  }
}
