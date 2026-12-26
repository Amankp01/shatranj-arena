import type { Request, Response, NextFunction } from 'express';
import type { UserProfile } from '@shatranj/shared';
import { env } from '../env.js';
import { getRepo } from '../db/repo.js';
import { InitDataValidationError, validateTelegramInitData, type TelegramInitUser } from './telegramAuth.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: UserProfile;
      startParam?: string | null;
    }
  }
}

export async function authenticateRawCredentials(params: {
  initData?: string | null;
  devUserId?: string | null;
  devName?: string | null;
}): Promise<{ user: UserProfile; startParam: string | null }> {
  const { initData, devUserId, devName } = params;

  if (initData && env.telegramBotToken) {
    const validated = validateTelegramInitData(initData, env.telegramBotToken, env.initDataMaxAgeSeconds);
    const user = await getRepo().upsertTelegramUser(validated.user);
    return { user, startParam: validated.startParam };
  }

  // In development (when NOT in production and ALLOW_DEV_AUTH=true), allow local browser preview sessions
  if (env.allowDevAuth) {
    const numericId = devUserId && /^\d{1,12}$/.test(devUserId) ? Number(devUserId) : 900_000_001;
    const safeName = (devName || 'Arena Player').trim().slice(0, 32) || 'Arena Player';
    const tgUser: TelegramInitUser = {
      id: numericId,
      first_name: safeName,
      username: `guest_${numericId % 10000}`,
      language_code: 'en',
    };
    const user = await getRepo().upsertTelegramUser(tgUser);
    return { user, startParam: null };
  }

  if (!env.telegramBotToken) {
    throw new InitDataValidationError('Telegram bot token not configured on server');
  }
  throw new InitDataValidationError('Missing Telegram initData');
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const initData = req.header('x-telegram-init-data') || null;
    const devUserId = req.header('x-dev-user-id') || null;
    const devName = req.header('x-dev-user-name') || null;
    const result = await authenticateRawCredentials({ initData, devUserId, devName });
    req.authUser = result.user;
    req.startParam = result.startParam;
    next();
  } catch (err) {
    const msg = err instanceof InitDataValidationError ? err.message : 'Unauthorized';
    res.status(401).json({ error: msg });
  }
}
