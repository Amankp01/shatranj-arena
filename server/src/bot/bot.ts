import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import type { Express } from 'express';
import { SHOP_ITEMS } from '@shatranj/shared';
import { env } from '../env.js';
import { getRepo } from '../db/repo.js';

let botInstance: Bot | null = null;

function buildStartAppUrl(startParam?: string): string {
  if (env.telegramMiniAppShortName && startParam) {
    return `https://t.me/${env.telegramBotUsername}/${env.telegramMiniAppShortName}?startapp=${encodeURIComponent(startParam)}`;
  }
  const url = new URL(env.webAppUrl);
  if (startParam) {
    url.searchParams.set('tgWebAppStartParam', startParam);
  }
  return url.toString();
}

export function getBot(): Bot | null {
  return botInstance;
}

export async function initTelegramBot(app: Express): Promise<Bot | null> {
  if (!env.telegramBotToken) {
    console.warn('[bot] TELEGRAM_BOT_TOKEN not set — bot disabled (Mini App still works in local mode).');
    return null;
  }

  const bot = new Bot(env.telegramBotToken);
  botInstance = bot;

  // Register native Telegram bot menu commands
  await bot.api.setMyCommands([
    { command: 'start', description: 'Open Shatranj Arena' },
    { command: 'play', description: 'Start a chess match' },
    { command: 'leaderboard', description: 'View top players' },
  ]).catch((err) => console.warn('[bot] setMyCommands warning:', err?.message));

  bot.command('start', async (ctx) => {
    const payload = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    const isInvite = payload.startsWith('room_');
    const roomCode = isInvite ? payload.slice(5) : null;
    const keyboard = new InlineKeyboard().webApp(
      roomCode ? `⚔️ Join Room ${roomCode}` : '♟️ Play Shatranj Arena',
      buildStartAppUrl(roomCode ? `room_${roomCode}` : undefined),
    );

    const text = roomCode
      ? `👑 *Shatranj Arena*\n\nYou’ve been challenged to a chess duel!\nRoom code: \`${roomCode}\`\n\nTap below to enter the board.`
      : `👑 *Welcome to Shatranj Arena*\n\n• Play vs Stockfish AI (Easy → Master)\n• Online 1v1 rated matchmaking\n• Challenge friends with instant room links\n• Daily tactical puzzles & streaks\n• Post-game blunder & mistake review`;

    await ctx.reply(text, {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  });

  bot.command('play', async (ctx) => {
    const keyboard = new InlineKeyboard()
      .webApp('⚔️ Play Now', buildStartAppUrl())
      .row()
      .webApp('🧩 Daily Puzzle', buildStartAppUrl('puzzle'));

    await ctx.reply('Choose your battlefield in *Shatranj Arena*:', {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  });

  bot.command('leaderboard', async (ctx) => {
    const top = await getRepo().getLeaderboard('global', '', 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.length
      ? top.map((p, idx) => `${medals[idx] ?? `${idx + 1}.`} *${escapeMd(p.displayName)}* — \`${p.rating}\` (${p.wins}W/${p.losses}L)`)
      : ['No ranked players yet. Be the first!'];

    const keyboard = new InlineKeyboard().webApp('🏆 Open Full Leaderboard', buildStartAppUrl('leaderboard'));
    await ctx.reply(`👑 *Shatranj Arena — Top Players*\n\n${lines.join('\n')}`, {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  });

  // -------------------------------------------------------------------------
  // Telegram Stars Digital Goods Payments (XTR) — Cosmetics only, no pay-to-win
  // -------------------------------------------------------------------------
  bot.on('pre_checkout_query', async (ctx) => {
    try {
      const payload = JSON.parse(ctx.preCheckoutQuery.invoice_payload) as {
        userId: string;
        itemId: string;
      };
      const item = SHOP_ITEMS.find((i) => i.id === payload.itemId);
      if (!item || item.starPrice !== ctx.preCheckoutQuery.total_amount || ctx.preCheckoutQuery.currency !== 'XTR') {
        await ctx.answerPreCheckoutQuery(false, {
          error_message: 'Invalid item or price mismatch. Please reopen the Shop.',
        });
        return;
      }
      await ctx.answerPreCheckoutQuery(true);
    } catch {
      await ctx.answerPreCheckoutQuery(false, { error_message: 'Could not verify order.' });
    }
  });

  bot.on('message:successful_payment', async (ctx) => {
    const payment = ctx.message.successful_payment;
    if (payment.currency !== 'XTR') return;
    try {
      const payload = JSON.parse(payment.invoice_payload) as {
        userId: string;
        itemId: string;
      };
      const item = SHOP_ITEMS.find((i) => i.id === payload.itemId);
      if (!item) return;

      await getRepo().unlockItemWithPurchase({
        userId: payload.userId,
        itemId: item.id,
        starAmount: payment.total_amount,
        chargeId: payment.telegram_payment_charge_id,
        invoicePayload: payment.invoice_payload,
      });

      await ctx.reply(
        `✨ Thank you! Your cosmetic item *${escapeMd(item.refId)}* is now unlocked in Shatranj Arena!`,
        {
          parse_mode: 'Markdown',
          reply_markup: new InlineKeyboard().webApp('Equip in Arena', buildStartAppUrl('shop')),
        },
      );
    } catch (err) {
      console.error('[bot] Error fulfilling Stars payment:', err);
    }
  });

  bot.catch((err) => {
    console.error('[bot] grammY error:', err.error);
  });

  // Use webhook in production when configured, otherwise long polling
  if (env.telegramWebhookUrl) {
    const webhookPath = '/api/telegram/webhook';
    app.post(
      webhookPath,
      webhookCallback(bot, 'express', {
        secretToken: env.telegramWebhookSecret || undefined,
      }),
    );
    await bot.api.setWebhook(`${env.telegramWebhookUrl.replace(/\/$/, '')}${webhookPath}`, {
      secret_token: env.telegramWebhookSecret || undefined,
      allowed_updates: ['message', 'pre_checkout_query'],
    });
    console.log('[bot] Telegram webhook registered.');
  } else {
    void bot.start({
      allowed_updates: ['message', 'pre_checkout_query'],
      onStart: (info) => console.log(`[bot] Running as @${info.username} (long polling)`),
    });
  }

  return bot;
}

export async function createStarsInvoiceLink(params: {
  userId: string;
  itemId: string;
  title: string;
  description: string;
  starPrice: number;
}): Promise<string> {
  if (!botInstance) {
    throw new Error('Telegram bot is not configured on this server.');
  }
  const payload = JSON.stringify({
    userId: params.userId,
    itemId: params.itemId,
    ts: Date.now(),
  });
  // For Telegram Stars digital goods: currency is "XTR" and provider_token MUST be "" (empty string)
  return botInstance.api.createInvoiceLink(
    params.title,
    params.description,
    payload,
    '',
    'XTR',
    [{ label: params.title, amount: params.starPrice }],
  );
}

export async function sendTurnNotification(
  telegramId: number,
  opponentName: string,
  roomCode: string,
  lastMoveSan: string,
): Promise<void> {
  if (!botInstance) return;
  try {
    await botInstance.api.sendMessage(
      telegramId,
      `♟️ *Your turn!* ${escapeMd(opponentName)} played \`${lastMoveSan}\`.`,
      {
        parse_mode: 'Markdown',
        reply_markup: new InlineKeyboard().webApp('↩️ Return to Game', buildStartAppUrl(`room_${roomCode}`)),
      },
    );
  } catch (err) {
    // User may have blocked the bot — log quietly
    console.warn('[bot] Failed to send turn notification:', (err as Error)?.message);
  }
}

function escapeMd(s: string): string {
  return s.replace(/([_*[\]()~`>#+\-=|{}.!])/g, '\\$1');
}
