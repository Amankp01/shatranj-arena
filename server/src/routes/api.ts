import { Router } from 'express';
import { Chess } from 'chess.js';
import { z } from 'zod';
import {
  BOARD_THEMES,
  PIECE_SETS,
  SHOP_ITEMS,
  getPuzzleForDate,
  getTodayUtcDate,
  uciToMove,
} from '@shatranj/shared';
import { requireAuth } from '../auth/middleware.js';
import { getRepo } from '../db/repo.js';
import { hasDatabase } from '../db/pool.js';
import { createStarsInvoiceLink, getBot } from '../bot/bot.js';
import { userToPlayerSummary, type GameManager } from '../game/GameManager.js';
import { env } from '../env.js';

export function createApiRouter(gameManager: GameManager) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'shatranj-arena',
      database: hasDatabase() ? 'postgres' : 'memory',
      botConfigured: Boolean(getBot()),
      mode: env.nodeEnv,
      timestamp: Date.now(),
    });
  });

  // Public shop metadata
  router.get('/shop', (_req, res) => {
    res.json({
      items: SHOP_ITEMS,
      boards: BOARD_THEMES,
      pieceSets: PIECE_SETS,
      starsEnabled: Boolean(getBot()),
    });
  });

  // Authenticated profile + active game check for seamless reconnect
  router.get('/me', requireAuth, async (req, res) => {
    const user = req.authUser!;
    const activeGameId = gameManager.getActiveGameIdForUser(user.id);
    const activeGame = activeGameId ? gameManager.getGame(activeGameId) : null;
    res.json({
      user,
      activeGame: activeGame ? gameManager.serialize(activeGame) : null,
      startParam: req.startParam ?? null,
    });
  });

  const prefSchema = z.object({
    language: z.enum(['en', 'hi']).optional(),
    boardTheme: z.enum(['royal-walnut', 'obsidian-gold', 'emerald-marble']).optional(),
    pieceSet: z.enum(['staunton', 'neo']).optional(),
    soundEnabled: z.boolean().optional(),
  });

  router.patch('/me/preferences', requireAuth, async (req, res) => {
    const parsed = prefSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preferences', details: parsed.error.flatten() });
      return;
    }
    const updated = await getRepo().updateUserPreferences(req.authUser!.id, parsed.data);
    res.json({ user: updated });
  });

  router.get('/leaderboard', requireAuth, async (req, res) => {
    const scope = req.query.scope === 'friends' ? 'friends' : 'global';
    const entries = await getRepo().getLeaderboard(scope, req.authUser!.id, 50);
    res.json({ scope, entries });
  });

  router.get('/me/games', requireAuth, async (req, res) => {
    const games = await getRepo().getRecentGamesForUser(req.authUser!.id, 25);
    res.json({ games });
  });

  // Friend room REST endpoints (reliable fallback + instant ack even while WebSocket upgrades)
  const createRoomSchema = z.object({
    timeControlId: z.enum(['1+0', '3+2', '5+0', '10+0']).default('3+2'),
    colorPreference: z.enum(['w', 'b', 'random']).default('random'),
  });

  router.post('/rooms', requireAuth, async (req, res) => {
    const parsed = createRoomSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room options' });
      return;
    }
    try {
      const game = await gameManager.createFriendRoom(
        userToPlayerSummary(req.authUser!),
        parsed.data.timeControlId,
        parsed.data.colorPreference,
      );
      res.status(201).json({ game: gameManager.serialize(game) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Could not create room' });
    }
  });

  const joinRoomSchema = z.object({
    roomCode: z.string().trim().min(4).max(10),
  });

  router.post('/rooms/join', requireAuth, async (req, res) => {
    const parsed = joinRoomSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid room code' });
      return;
    }
    try {
      const game = await gameManager.joinFriendRoom(
        parsed.data.roomCode.toUpperCase(),
        userToPlayerSummary(req.authUser!),
      );
      res.json({ game: gameManager.serialize(game) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Could not join room' });
    }
  });

  router.delete('/rooms/:gameId', requireAuth, (req, res) => {
    const ok = gameManager.cancelWaitingRoom(String(req.params.gameId), req.authUser!.id);
    if (!ok) {
      res.status(404).json({ error: 'Waiting room not found' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/games/:gameId', requireAuth, async (req, res) => {
    const gameId = String(req.params.gameId);
    const active = gameManager.getGame(gameId);
    if (active) {
      res.json({ game: gameManager.serialize(active) });
      return;
    }
    const stored = await getRepo().getGameDetail(gameId);
    if (!stored) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }
    res.json({ game: stored });
  });

  // Daily puzzle
  router.get('/puzzles/daily', requireAuth, async (req, res) => {
    const today = getTodayUtcDate();
    const puzzle = getPuzzleForDate(today);
    const solved = await getRepo().hasSolvedPuzzle(req.authUser!.id, today);
    const user = await getRepo().getUserById(req.authUser!.id);
    res.json({
      puzzle,
      solved,
      puzzleStreak: user?.puzzleStreak ?? 0,
      bestPuzzleStreak: user?.bestPuzzleStreak ?? 0,
    });
  });

  const puzzleSolveSchema = z.object({
    puzzleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    movesUci: z.array(z.string().min(4).max(5)).min(1),
  });

  router.post('/puzzles/solve', requireAuth, async (req, res) => {
    const parsed = puzzleSolveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid puzzle submission' });
      return;
    }
    const puzzle = getPuzzleForDate(parsed.data.puzzleDate);
    // Validate player solution line server-side
    const chess = new Chess(puzzle.fen);
    const expectedPlayerMoves = puzzle.solutionUci.filter((_, idx) => idx % 2 === 0);
    if (parsed.data.movesUci.length !== expectedPlayerMoves.length) {
      res.status(400).json({ error: 'Incomplete solution' });
      return;
    }
    for (let i = 0; i < puzzle.solutionUci.length; i++) {
      if (i % 2 === 0) {
        const submitted = parsed.data.movesUci[i / 2].toLowerCase();
        const expected = puzzle.solutionUci[i].toLowerCase();
        let mv;
        try {
          mv = chess.move(uciToMove(submitted));
        } catch {
          res.status(400).json({ error: 'Illegal move in solution' });
          return;
        }
        if (!mv) {
          res.status(400).json({ error: 'Illegal move in solution' });
          return;
        }
        // Accept exact solution OR an alternate immediate checkmate
        if (submitted !== expected && !chess.isCheckmate()) {
          res.status(400).json({ error: 'Incorrect move in solution' });
          return;
        }
      } else {
        if (chess.isCheckmate()) break;
        chess.move(uciToMove(puzzle.solutionUci[i]));
      }
    }

    const result = await getRepo().recordPuzzleSolve(req.authUser!.id, puzzle.id, parsed.data.puzzleDate);
    res.json({ ok: true, ...result });
  });

  // Telegram Stars invoice creation (cosmetics only)
  const invoiceSchema = z.object({
    itemId: z.string().min(1),
  });

  router.post('/stars/invoice', requireAuth, async (req, res) => {
    const parsed = invoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid itemId' });
      return;
    }
    const item = SHOP_ITEMS.find((i) => i.id === parsed.data.itemId);
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    const user = req.authUser!;
    if (user.unlockedItems.includes(item.id)) {
      res.json({ alreadyUnlocked: true, user });
      return;
    }

    if (!getBot()) {
      res.status(503).json({
        error: 'Telegram Stars payments require TELEGRAM_BOT_TOKEN to be configured.',
        starsEnabled: false,
      });
      return;
    }

    const title = item.kind === 'board'
      ? `Shatranj Board: ${item.refId}`
      : `Shatranj Pieces: ${item.refId}`;
    const description = `Permanent cosmetic unlock (${item.refId}) in Shatranj Arena. No gameplay advantage.`;

    const invoiceUrl = await createStarsInvoiceLink({
      userId: user.id,
      itemId: item.id,
      title,
      description,
      starPrice: item.starPrice,
    });
    res.json({ invoiceUrl, itemId: item.id, starPrice: item.starPrice });
  });

  return router;
}
