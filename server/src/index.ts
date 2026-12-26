import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  TimeControl,
} from '@shatranj/shared';
import { env } from './env.js';
import { initDatabase, closeDatabase } from './db/pool.js';
import { createRepository } from './db/repo.js';
import { authenticateRawCredentials } from './auth/middleware.js';
import { createHttpRateLimiter, SlidingWindowLimiter } from './rateLimit.js';
import { GameManager, userToPlayerSummary } from './game/GameManager.js';
import { Matchmaker } from './game/Matchmaker.js';
import { createApiRouter } from './routes/api.js';
import { initTelegramBot, sendTurnNotification } from './bot/bot.js';

const VALID_TC = new Set<TimeControl['id']>(['1+0', '3+2', '5+0', '10+0']);

async function bootstrap() {
  const usePg = await initDatabase();
  createRepository(usePg);

  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  app.use(cors({
    origin: env.isProd ? env.corsOrigins : true,
    credentials: true,
  }));
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', createHttpRateLimiter(env.rateLimitWindowMs, env.rateLimitMaxRequests));

  const server = http.createServer(app);
  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: {
      origin: env.isProd ? env.corsOrigins : true,
      credentials: true,
    },
    pingTimeout: 20_000,
    pingInterval: 10_000,
  });

  const matchmaker = new Matchmaker();
  const socketActionLimiter = new SlidingWindowLimiter(10_000, 35);

  const gameManager = new GameManager({
    onStateChange: (game, state) => {
      // Chain .to() calls so Socket.IO deduplicates sockets present in multiple rooms
      let emitter = io.to(`game:${game.id}`);
      if (game.white) emitter = emitter.to(`user:${game.white.id}`);
      if (game.black) emitter = emitter.to(`user:${game.black.id}`);
      emitter.emit('game:state', state);
    },
    onRematchReady: (oldGameId, newGame) => {
      const payload = { oldGameId, newGameId: newGame.id, roomCode: newGame.roomCode };
      if (newGame.white) io.to(`user:${newGame.white.id}`).emit('game:rematch_ready', payload);
      if (newGame.black) io.to(`user:${newGame.black.id}`).emit('game:rematch_ready', payload);
    },
    onTurnNotify: (tgId, oppName, roomCode, lastSan) => {
      void sendTurnNotification(tgId, oppName, roomCode, lastSan);
    },
  });

  app.use('/api', createApiRouter(gameManager));

  // Initialize grammY bot (webhook or long polling if TELEGRAM_BOT_TOKEN provided)
  const bot = await initTelegramBot(app);

  // Serve built React SPA in production
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const webDist = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist, { maxAge: '1h' }));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  // Socket.IO authentication middleware (HMAC-verified initData, never trusting initDataUnsafe)
  io.use(async (socket, next) => {
    try {
      const auth = socket.handshake.auth as { initData?: string; devUserId?: string; devName?: string };
      const { user } = await authenticateRawCredentials({
        initData: auth?.initData || null,
        devUserId: auth?.devUserId || null,
        devName: auth?.devName || null,
      });
      socket.data.user = user;
      next();
    } catch (err) {
      next(new Error((err as Error)?.message || 'Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);

    const activeGameId = gameManager.getActiveGameIdForUser(user.id);
    if (activeGameId) {
      socket.join(`game:${activeGameId}`);
      gameManager.setConnectionStatus(user.id, true);
    }

    socket.emit('session:ready', { user, activeGameId });

    const guard = (eventName: string, fn: () => Promise<void> | void) => {
      const check = socketActionLimiter.allow(`${user.id}:${eventName}`);
      if (!check.ok) {
        socket.emit('game:error', { code: 'RATE_LIMIT', message: 'Slow down — too many actions.' });
        return;
      }
      Promise.resolve(fn()).catch((err: Error) => {
        socket.emit('game:error', { code: 'ACTION_FAILED', message: err.message || 'Action failed' });
      });
    };

    socket.on('queue:join', ({ timeControlId }) =>
      guard('queue', async () => {
        if (!VALID_TC.has(timeControlId)) throw new Error('Invalid time control');
        const activeId = gameManager.getActiveGameIdForUser(user.id);
        if (activeId) {
          const g = gameManager.getGame(activeId);
          if (g) socket.emit('game:state', gameManager.serialize(g));
          return;
        }
        const pair = matchmaker.enqueue({
          player: userToPlayerSummary(user),
          timeControlId,
          joinedAt: Date.now(),
        });
        if (pair) {
          const [p1, p2] = pair;
          const game = await gameManager.createMatchedGame(p1.player, p2.player, timeControlId);
          io.to(`user:${p1.player.id}`).socketsJoin(`game:${game.id}`);
          io.to(`user:${p2.player.id}`).socketsJoin(`game:${game.id}`);
          io.to(`user:${p1.player.id}`).emit('queue:status', { searching: false });
          io.to(`user:${p2.player.id}`).emit('queue:status', { searching: false });
        } else {
          socket.emit('queue:status', {
            searching: true,
            timeControlId,
            playersWaiting: matchmaker.getWaitingCount(timeControlId),
          });
        }
      }),
    );

    socket.on('queue:leave', () =>
      guard('queue', () => {
        matchmaker.removeByUserId(user.id);
        socket.emit('queue:status', { searching: false });
      }),
    );

    socket.on('room:create', ({ timeControlId, colorPreference }, ack) => {
      const check = socketActionLimiter.allow(`${user.id}:room`);
      if (!check.ok) {
        const msg = 'Slow down — too many actions.';
        ack?.({ ok: false, error: msg });
        socket.emit('game:error', { code: 'RATE_LIMIT', message: msg });
        return;
      }
      if (!VALID_TC.has(timeControlId)) {
        const msg = 'Invalid time control';
        ack?.({ ok: false, error: msg });
        socket.emit('game:error', { code: 'ACTION_FAILED', message: msg });
        return;
      }
      matchmaker.removeByUserId(user.id);
      gameManager
        .createFriendRoom(userToPlayerSummary(user), timeControlId, colorPreference ?? 'random')
        .then((game) => {
          socket.join(`game:${game.id}`);
          ack?.({ ok: true, game: gameManager.serialize(game) });
        })
        .catch((err: Error) => {
          const msg = err.message || 'Could not create room';
          ack?.({ ok: false, error: msg });
          socket.emit('game:error', { code: 'ACTION_FAILED', message: msg });
        });
    });

    socket.on('room:join', ({ roomCode }, ack) => {
      const check = socketActionLimiter.allow(`${user.id}:room`);
      if (!check.ok) {
        const msg = 'Slow down — too many actions.';
        ack?.({ ok: false, error: msg });
        socket.emit('game:error', { code: 'RATE_LIMIT', message: msg });
        return;
      }
      if (!roomCode || typeof roomCode !== 'string') {
        const msg = 'Missing room code';
        ack?.({ ok: false, error: msg });
        socket.emit('game:error', { code: 'ACTION_FAILED', message: msg });
        return;
      }
      matchmaker.removeByUserId(user.id);
      gameManager
        .joinFriendRoom(roomCode, userToPlayerSummary(user))
        .then((game) => {
          socket.join(`game:${game.id}`);
          ack?.({ ok: true, game: gameManager.serialize(game) });
        })
        .catch((err: Error) => {
          const msg = err.message || 'Could not join room';
          ack?.({ ok: false, error: msg });
          socket.emit('game:error', { code: 'ACTION_FAILED', message: msg });
        });
    });

    socket.on('room:cancel', ({ gameId }) =>
      guard('room', () => {
        gameManager.cancelWaitingRoom(gameId, user.id);
      }),
    );

    socket.on('game:sync', ({ gameId }) =>
      guard('sync', () => {
        const game = gameManager.getGame(gameId);
        if (!game) throw new Error('Game not found');
        socket.join(`game:${game.id}`);
        socket.emit('game:state', gameManager.serialize(game));
      }),
    );

    socket.on('game:move', ({ gameId, from, to, promotion }) =>
      guard('move', async () => {
        if (typeof from !== 'string' || typeof to !== 'string') throw new Error('Invalid move squares');
        await gameManager.makeMove(gameId, user.id, from, to, promotion);
      }),
    );

    socket.on('game:resign', ({ gameId }) =>
      guard('resign', async () => {
        await gameManager.resign(gameId, user.id);
      }),
    );

    socket.on('game:draw_offer', ({ gameId }) =>
      guard('draw', () => {
        gameManager.offerDraw(gameId, user.id);
      }),
    );

    socket.on('game:draw_respond', ({ gameId, accept }) =>
      guard('draw', async () => {
        await gameManager.respondDraw(gameId, user.id, Boolean(accept));
      }),
    );

    socket.on('game:rematch', ({ gameId }) =>
      guard('rematch', async () => {
        await gameManager.requestRematch(gameId, user.id);
      }),
    );

    socket.on('disconnect', () => {
      matchmaker.removeByUserId(user.id);
      gameManager.setConnectionStatus(user.id, false);
    });
  });

  server.listen(env.port, () => {
    console.log(`[server] Shatranj Arena listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('[server] Shutting down...');
    gameManager.stop();
    if (bot) await bot.stop().catch(() => {});
    server.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
