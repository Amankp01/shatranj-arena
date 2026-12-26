import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  port: Number(process.env.PORT ?? 3001),
  webAppUrl: (process.env.WEB_APP_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
  telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME?.trim() || 'ShatranjArenaBot',
  telegramMiniAppShortName: process.env.TELEGRAM_MINI_APP_SHORT_NAME?.trim() || '',
  telegramWebhookUrl: process.env.TELEGRAM_WEBHOOK_URL?.trim() || '',
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '',
  initDataMaxAgeSeconds: Number(process.env.INIT_DATA_MAX_AGE_SECONDS ?? 86400),
  allowDevAuth: nodeEnv !== 'production' && (process.env.ALLOW_DEV_AUTH ?? 'true').toLowerCase() !== 'false',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 120),
};
