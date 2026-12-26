import crypto from 'node:crypto';

export interface TelegramInitUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface ValidatedInitData {
  user: TelegramInitUser;
  authDate: number;
  startParam: string | null;
  queryId: string | null;
}

export class InitDataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InitDataValidationError';
  }
}

/**
 * Validates Telegram Mini App `initData` using HMAC-SHA256 per official docs:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 * secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
 * computed_hash = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
 * Never trust initDataUnsafe on the server!
 */
export function validateTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86_400,
  nowSeconds = Math.floor(Date.now() / 1000),
): ValidatedInitData {
  if (!initData || typeof initData !== 'string') {
    throw new InitDataValidationError('Missing initData');
  }
  if (!botToken) {
    throw new InitDataValidationError('Server Telegram bot token is not configured');
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    throw new InitDataValidationError('Missing or malformed hash');
  }

  const entries: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    entries.push(`${key}=${value}`);
  }
  entries.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new InitDataValidationError('Invalid initData signature');
  }

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number(authDateRaw) : NaN;
  if (!Number.isFinite(authDate) || authDate <= 0) {
    throw new InitDataValidationError('Invalid auth_date');
  }
  if (nowSeconds - authDate > maxAgeSeconds) {
    throw new InitDataValidationError('initData expired');
  }
  if (authDate - nowSeconds > 300) {
    throw new InitDataValidationError('auth_date is in the future');
  }

  const userJson = params.get('user');
  if (!userJson) {
    throw new InitDataValidationError('Missing user payload in initData');
  }

  let user: TelegramInitUser;
  try {
    user = JSON.parse(userJson) as TelegramInitUser;
  } catch {
    throw new InitDataValidationError('Malformed user JSON in initData');
  }

  if (!user || typeof user.id !== 'number' || !Number.isInteger(user.id) || user.id <= 0) {
    throw new InitDataValidationError('Invalid user.id in initData');
  }
  if (!user.first_name || typeof user.first_name !== 'string') {
    throw new InitDataValidationError('Invalid user.first_name in initData');
  }

  return {
    user,
    authDate,
    startParam: params.get('start_param'),
    queryId: params.get('query_id'),
  };
}

/**
 * Helper for tests: signs arbitrary payload with the official Telegram WebAppData scheme.
 */
export function signTelegramInitData(
  paramsObj: Record<string, string>,
  botToken: string,
): string {
  const params = new URLSearchParams(paramsObj);
  const entries: string[] = [];
  for (const [k, v] of params.entries()) {
    entries.push(`${k}=${v}`);
  }
  entries.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}
